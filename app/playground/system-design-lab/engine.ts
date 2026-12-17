// The simulator. Pure TypeScript, deterministic, no randomness at all.
// How it works, in four steps:
//  1. Routes: for every component and request class (read, write, media), where does a request go next, with what probability?
//     Cache hit rates, replica choice and so on are decided here.
//  2. Loads: walk the graph from the client and add up the requests per second on every component (and drop what does not fit).
//  3. Queueing: every component is an M/M/c queue (see queueing.ts). Utilisation, wait and percentiles come from Erlang C.
//  4. Outcomes: walk back from the client and combine success, latency and errors of everything a request touches.
// Percentiles are APPROXIMATE: each component's percentile is added up along the path, which makes the p99 a little pessimistic.

import {
    APP_THREADS, BACKOFF_SPREAD, BREAKER_OPEN_ABOVE, BREAKER_PROBE, CACHE_SIZE_PRICE_PER_K, CDN_SIZE_PRICE_PER_K, CLIENT_TIMEOUT_MS, DB_CONN_PER_TIER, EXTERNAL_PRICE_PER_MILLION_CALLS, KINDS, MEDIA_COST_ON_APP,
    NET_CROSS_REGION_MS, NET_SAME_REGION_MS, POISON_RATE, REDELIVERY_RATE, REGION_AVAIL, REPL_NET_MS, RHO_MAX, RYW_GAP_MS, SECONDS_PER_MONTH, SLOW_API_FACTOR, SPIKE_SEC, SPIKE_X, TIER_CAP, TIER_PRICE,
    WORKER_PRICE, WORKER_RATE, WRITE_COST, FAN_ITEM_MS, type Kind,
} from "./config";
import { cacheStats, popFor, type CachePolicy, type Eviction, type Pop } from "./dist";
import { clientOf, applyFailures, flag, nodeById, num, regionOf, str, succs, preds, topo, type Design, type Node, type Scenario } from "./graph";
import { mmc, pExceed, type Mmc } from "./queueing";
import { shardShares, movedOnAdd, type ShardKey } from "./shard";

export type Cls = "r" | "w" | "m";
const CLS: Cls[] = ["r", "w", "m"];
export type Flow = { r: number; w: number; m: number };
const zero = (): Flow => ({ r: 0, w: 0, m: 0 });
const total = (f: Flow) => f.r + f.w + f.m;
/** Variance of the wait in an M/M/c queue: with probability C the wait is exponential with rate theta. */
function waitVar(m: Mmc): number {
    if (!isFinite(m.thetaPerMs) || m.thetaPerMs <= 0) return 0;
    const t = m.thetaPerMs;
    return (2 * m.pWait) / (t * t) - Math.pow(m.pWait / t, 2);
}

// ---------- outcome summaries ----------
export type Summary = { ok: number; rej: number; deg: number; mean: number; vr: number };
const ID: Summary = { ok: 1, rej: 0, deg: 0, mean: 0, vr: 0 };
const FAIL: Summary = { ok: 0, rej: 0, deg: 0, mean: 0, vr: 0 };

/**
 * A percentile from a mean and a variance. The latency is treated as a gamma distribution with that mean and variance,
 * and the percentile comes from the Wilson-Hilferty approximation. One exponential gives 0.70 and 4.61 times its mean at p50 and p99
 * (the true values are 0.69 and 4.60). APPROXIMATE for sums of many parts and for mixtures.
 */
export function pct(mean: number, vr: number, q: number): number {
    if (!(mean > 0)) return 0;
    if (!(vr > 1e-12)) return mean;
    const k = (mean * mean) / vr;
    const z = q === 0.5 ? 0 : q === 0.99 ? 2.326347874 : zOf(q);
    const t = 1 - 1 / (9 * k) + z / (3 * Math.sqrt(k));
    return mean * Math.pow(Math.max(t, 0), 3);
}
function zOf(q: number): number {
    // inverse normal CDF by bisection on erf-based CDF (only used for unusual q)
    let lo = -8, hi = 8;
    for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        const c = 0.5 * (1 + erf(mid / Math.SQRT2));
        if (c < q) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}
function erf(x: number): number {
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x >= 0 ? y : -y;
}

export function seq(a: Summary, b: Summary): Summary {
    return { ok: a.ok * b.ok, rej: a.rej + a.ok * b.rej, deg: a.deg * b.ok + (a.ok - a.deg) * b.deg, mean: a.mean + b.mean, vr: a.vr + b.vr };
}
export function mix(items: { w: number; s: Summary }[]): Summary {
    let ok = 0, rej = 0, deg = 0, m1 = 0, m2 = 0;
    for (const { w, s } of items) {
        ok += w * s.ok;
        rej += w * s.rej;
        deg += w * s.deg;
        m1 += w * s.ok * s.mean;
        m2 += w * s.ok * (s.vr + s.mean * s.mean);
    }
    const mean = ok > 0 ? m1 / ok : 0;
    return { ok, rej, deg, mean, vr: ok > 0 ? Math.max(0, m2 / ok - mean * mean) : 0 };
}

// ---------- routes ----------
type Target = { id: string; w: number };
type ExtParams = { timeoutMs: number; retries: number; backoff: boolean; breaker: boolean };
type Call = { targets: Target[]; async?: boolean; drain?: boolean; mult?: number; ext?: ExtParams; part?: boolean };
type Branch = { p: number; calls: Call[] };

const cost = (kind: Kind, cls: Cls, selfServedMedia = true): number => {
    if (cls === "m") return kind === "app" ? (selfServedMedia ? MEDIA_COST_ON_APP : 1) : 1;
    if (cls === "r") return 1;
    if (kind === "db" || kind === "replica" || kind === "shard") return WRITE_COST.db;
    if (kind === "kv") return WRITE_COST.kv;
    return WRITE_COST.other;
};

// ---------- service stats ----------
type Svc = { lambda: number; units: number; holdMs: number; c: number; a: number; rho: number; drop: number; mm: Mmc; sBar: number; rej: number; refusal: number };
type Part = { sh: Flow; svc: Svc };

function mkSvc(lambda: number, units: number, holdMs: number, c: number): Svc {
    const ci = Math.max(1, Math.round(c));
    const a = (lambda * holdMs) / 1000;
    const rho = a / ci;
    let drop = 0;
    let lam = lambda;
    if (rho > RHO_MAX) {
        drop = 1 - RHO_MAX / rho;
        lam = lambda * (1 - drop);
    }
    const m = mmc(lam, Math.max(holdMs, 1e-6), ci);
    return { lambda, units, holdMs, c: ci, a, rho, drop, mm: m, sBar: holdMs, rej: 0, refusal: 0 };
}

export type NodeMetrics = {
    id: string;
    rps: number;
    util: number;
    meanMs: number;
    p99Ms: number;
    errorRate: number;
    status: "ok" | "warm" | "hot" | "down" | "idle";
    note: string;
    /** mean number in the system (a + lambda Wq) */
    inSystem: number;
    /** mean time a request spends in the component, waiting on its downstream included for app servers (ms) */
    timeInSystemMs: number;
    /** requests per second that were accepted (rps minus drops) */
    admittedRps: number;
};

export type Report = {
    valid: boolean;
    problems: string[];
    offeredRps: number;
    throughputRps: number;
    errorRate: number;
    rejectedRate: number;
    degradedRate: number;
    readOkRate: number;
    writeOkRate: number;
    meanMs: number;
    p50Ms: number;
    p99Ms: number;
    cacheHit: number | null;
    cdnHit: number | null;
    replicaLagMs: number | null;
    staleReadRate: number;
    rywViolationRate: number;
    availability: number;
    downtimeHoursPerYear: number;
    costMonthly: number;
    outageSec: number;
    dataLossWrites: number;
    retryAmplification: number;
    sessionLoss: number;
    sessionStore: boolean;
    duplicatesPerSec: number;
    poisonBlocked: boolean;
    persisted: boolean;
    /** jobs that fail after the queue took them */
    jobFailRate: number;
    queue: { inRate: number; drainRate: number; growthPerSec: number; depthAfter60s: number; drainSec: number } | null;
    maxUtil: number;
    maxShardUtil: number;
    shardImbalance: number;
    /** share of keys that move when one shard is added, for the first sharded store */
    reshardMoved: number | null;
    connRefusal: number;
    bandwidthMbps: number;
    nodes: Record<string, NodeMetrics>;
    edges: Record<string, number>;
    unbalanced: string[];
};

type ExtStat = { p: number; amp: number; lambdaE: number; rho: number; open: boolean; svc: Svc; sMs: number; okProb: number; /** mean time over all outcomes, success or not (this is how long a thread is held) */ mean: number; /** mean time of the calls that succeed */ meanOk: number; vr: number };

/** Third-party call with timeouts and retries. Fixed point: more failures mean more retries, which mean more load and more failures. */
export function extModel(c0: number, instancesCap: number, baseMs: number, slow: number, o: ExtParams): ExtStat {
    const sMs = baseMs * slow;
    const c = Math.max(1, Math.round((instancesCap * baseMs) / 1000));
    let p = 0;
    let svc = mkSvc(c0, c0, sMs, c);
    let amp = 1;
    for (let it = 0; it < 80; it++) {
        let A = 0;
        for (let i = 0; i <= o.retries; i++) A += Math.pow(p, i);
        amp = o.backoff ? 1 + (A - 1) / BACKOFF_SPREAD : A;
        svc = mkSvc(c0 * amp, c0 * amp, sMs, c);
        const pe = pExceed(svc.mm, sMs, o.timeoutMs);
        const np = 1 - (1 - svc.drop) * (1 - pe);
        if (Math.abs(np - p) < 1e-10) {
            p = np;
            break;
        }
        p = 0.5 * p + 0.5 * np;
    }
    const open = o.breaker && p > BREAKER_OPEN_ABOVE;
    const R = o.retries;
    const okProb = open ? 1 : 1 - Math.pow(p, R + 1);
    const succMean = Math.min(o.timeoutMs, sMs + svc.mm.wqMs);
    let mean = 0;
    let okTime = 0;
    let okMass = 0;
    let spent = 0; // time used by the attempts before this one (timeouts and waits)
    for (let i = 0; i <= R; i++) {
        const bo = o.backoff ? Math.min(100 * Math.pow(2, i), 2000) : 0;
        const reach = Math.pow(p, i);
        mean += reach * ((1 - p) * (spent + succMean) + p * (spent + o.timeoutMs));
        okTime += reach * (1 - p) * (spent + succMean);
        okMass += reach * (1 - p);
        spent += o.timeoutMs + bo;
    }
    const meanOk = okMass > 0 ? okTime / okMass : succMean;
    const lambdaE = open ? c0 * BREAKER_PROBE : c0 * amp;
    return { p, amp: open ? 1 : amp, lambdaE, rho: svc.rho, open, svc, sMs, okProb, mean: open ? 1 : mean, meanOk: open ? 1 : meanOk, vr: open ? 0 : meanOk * meanOk };
}

// ---------- the run ----------
class Run {
    d: Design;
    scn: Scenario;
    client: Node | undefined;
    pop: Pop;
    spike: number;
    problems: string[] = [];
    routes = new Map<string, Branch[]>();
    inflow = new Map<string, Flow>();
    edgeFlow = new Map<string, Flow>();
    svcs = new Map<string, Part[]>();
    ext = new Map<string, ExtStat>();
    extA = new Map<string, ExtStat>();
    hold = new Map<string, number>();
    cacheInfo = new Map<string, { hit: number; stale: number }>();
    cdnInfo = new Map<string, { hit: number; hitM: number }>();
    queueInfo = new Map<string, { inRate: number; drainRate: number }>();
    limiterRej = new Map<string, number>();
    memo = new Map<string, Summary>();
    refusals = new Map<string, number>();
    unbalanced: string[] = [];
    rywShare = 0;
    keys: number;
    skew: number;
    dist: string;

    constructor(d: Design, scn: Scenario) {
        this.d = d;
        this.scn = scn;
        this.client = clientOf(d);
        this.spike = scn.spike ?? 1;
        this.keys = this.client ? num(this.client, "keys") : 1000;
        this.dist = this.client ? str(this.client, "dist") : "uniform";
        this.skew = this.client ? num(this.client, "skew") : 1;
        this.pop = popFor(this.keys, this.dist, this.skew, scn.hotKey ?? 0);
        this.rywShare = this.client ? num(this.client, "rywPct") / 100 : 0;
    }

    // ----- helpers -----
    node(id: string) {
        return nodeById(this.d, id)!;
    }
    alive(n: Node) {
        return !n.down;
    }
    effInst(n: Node): number {
        const inst = n.kind === "app" ? num(n, "instances") : n.kind === "search" ? num(n, "instances") : n.kind === "lb" ? num(n, "instances") : 1;
        if (n.kind !== "app" || inst <= 1) return inst;
        return this.balanced(n.id) ? inst : 1;
    }
    balanced(id: string, seen = new Set<string>()): boolean {
        if (seen.has(id)) return false;
        seen.add(id);
        return preds(this.d, id).some((p) => (p.kind === "lb" || p.kind === "region" || p.kind === "dns") && !p.down) || preds(this.d, id).some((p) => p.kind === "limiter" && this.balanced(p.id, seen));
    }
    weight(n: Node) {
        return n.kind === "app" || n.kind === "lb" || n.kind === "search" ? this.effInst(n) : 1;
    }
    grp(nodes: Node[]): Target[] {
        const t = nodes.reduce((s, n) => s + this.weight(n), 0);
        return nodes.map((n) => ({ id: n.id, w: this.weight(n) / t }));
    }
    canServe(n: Node, cls: Cls, seen = new Set<string>()): boolean {
        if (n.down || seen.has(n.id)) return false;
        seen.add(n.id);
        switch (n.kind) {
            case "app": case "cdn": return true;
            case "objstore": return cls === "m";
            case "dns": case "lb": case "limiter": case "region": return succs(this.d, n.id).some((s) => this.canServe(s, cls, seen));
            default: return false;
        }
    }
    passTargets(n: Node, cls: Cls): Target[] {
        let c = succs(this.d, n.id).filter((s) => this.canServe(s, cls));
        if (cls === "m" && c.some((s) => s.kind === "objstore")) c = c.filter((s) => s.kind === "objstore");
        return c.length ? this.grp(c) : [];
    }
    hop(from: Node, to: Node) {
        const a = regionOf(from);
        const b = regionOf(to);
        return a !== "G" && b !== "G" && a !== b ? NET_CROSS_REGION_MS : NET_SAME_REGION_MS;
    }
    offeredIn(id: string): Flow {
        return this.prevFlows?.get(id) ?? this.baseFlow();
    }
    prevFlows: Map<string, Flow> | null = null;
    baseFlow(): Flow {
        const c = this.client;
        if (!c) return zero();
        const rps = num(c, "rps") * this.spike;
        const media = rps * (num(c, "mediaPct") / 100);
        const rest = rps - media;
        const r = rest * (num(c, "readPct") / 100);
        return { r, w: rest - r, m: media };
    }

    // ----- step 1: routes -----
    buildRoutes() {
        this.routes.clear();
        for (const n of this.d.nodes) {
            if (n.down || n.kind === "client" && false) continue;
            for (const cls of CLS) this.routes.set(`${n.id}|${cls}`, this.routeFor(n, cls));
        }
    }

    routeFor(n: Node, cls: Cls): Branch[] {
        const pass = (): Branch[] => [{ p: 1, calls: [{ targets: this.passTargets(n, cls) }] }];
        switch (n.kind) {
            case "client": case "dns": case "lb": case "limiter": case "region": return pass();
            case "cdn": {
                if (cls === "w") return pass();
                const items = num(n, "sizeK") * 1000;
                const inn = this.offeredIn(n.id);
                const readRps = cls === "r" ? inn.r : inn.m;
                const st = cacheStats(this.pop, { items, eviction: "lru", ttlSec: 3600, readRps, writeRps: 0, policy: "ttl-only" });
                const hit = Math.min(1, st.hit * (cls === "r" ? num(n, "cacheablePct") / 100 : 1));
                const info = this.cdnInfo.get(n.id) ?? { hit: 0, hitM: 0 };
                if (cls === "r") info.hit = hit;
                else info.hitM = hit;
                this.cdnInfo.set(n.id, info);
                return [{ p: hit, calls: [] }, { p: 1 - hit, calls: [{ targets: this.passTargets(n, cls) }] }];
            }
            case "app": return this.appRoute(n, cls);
            case "cache": return this.cacheRoute(n, cls);
            case "db": {
                if (cls !== "w") return [{ p: 1, calls: [] }];
                const calls: Call[] = [];
                for (const r of succs(this.d, n.id)) {
                    if (r.kind !== "replica") continue;
                    if (r.down) continue; // a sync replica that is gone is dropped from the write path after a timeout
                    calls.push({ targets: [{ id: r.id, w: 1 }], async: str(r, "mode") !== "sync" });
                }
                return [{ p: 1, calls }];
            }
            case "queue": {
                if (cls !== "w") return [{ p: 1, calls: [] }];
                const calls: Call[] = [];
                const stores = succs(this.d, n.id).filter((s) => ["db", "shard", "kv", "objstore"].includes(s.kind));
                let fan = 1;
                for (const a of preds(this.d, n.id)) if (a.kind === "app" && str(a, "fanout") === "write") fan = Math.max(fan, this.client ? num(this.client, "fanFactor") : 1);
                if (stores.length) calls.push({ targets: this.grp(stores.filter((s) => !s.down)), async: true, drain: true, mult: fan });
                for (const s of succs(this.d, n.id)) if (s.kind === "search") calls.push({ targets: s.down ? [] : [{ id: s.id, w: 1 }], async: true, drain: true });
                const exts = succs(this.d, n.id).filter((s) => s.kind === "external");
                if (exts.length) calls.push({ targets: this.grp(exts.filter((s) => !s.down)), async: true, drain: true, ext: { timeoutMs: 2000, retries: 3, backoff: true, breaker: false } });
                return [{ p: 1, calls }];
            }
            default: return [{ p: 1, calls: [] }];
        }
    }

    cacheRoute(n: Node, cls: Cls): Branch[] {
        const stores = succs(this.d, n.id).filter((s) => ["db", "shard", "kv", "replica"].includes(s.kind));
        if (cls === "m") return [{ p: 1, calls: [] }];
        if (!stores.length) return [{ p: 1, calls: [] }];
        if (cls === "w") return [{ p: 1, calls: [{ targets: this.grp(stores.filter((s) => ["db", "shard", "kv"].includes(s.kind) && !s.down)) }] }];
        const info = this.cacheModel([n]);
        const rt = this.readTargets(stores);
        const mult = this.scn.coldCache && flag(n, "coalesce") ? 0.25 : 1;
        return [{ p: info.hit, calls: [] }, { p: 1 - info.hit, calls: [{ targets: rt, mult }] }];
    }

    /** Hit rate of one or more cache nodes (a cache cluster) at the read rate they see. */
    cacheModel(nodes: Node[]): { hit: number; stale: number } {
        const first = nodes[0];
        const items = nodes.reduce((s, n) => s + num(n, "sizeK") * 1000 * num(n, "instances"), 0);
        const inn = nodes.reduce((s, n) => s + this.offeredIn(n.id).r, 0) || this.baseFlow().r;
        const base = this.baseFlow();
        const st = cacheStats(this.pop, { items, eviction: str(first, "eviction") as Eviction, ttlSec: num(first, "ttlSec"), readRps: inn, writeRps: base.w, policy: str(first, "writePolicy") as CachePolicy });
        const out = this.scn.coldCache ? { hit: 0, stale: 0 } : st;
        for (const n of nodes) this.cacheInfo.set(n.id, out);
        return out;
    }

    readTargets(stores: Node[]): Target[] {
        const out: Node[] = [];
        const add = (n: Node) => {
            if (!out.includes(n)) out.push(n);
        };
        for (const s of stores) {
            if (s.kind === "replica") {
                // a replica with no primary has nothing to copy, so it has no data
                if (preds(this.d, s.id).some((p) => p.kind === "db")) add(s);
                continue;
            }
            if (s.kind === "db") {
                const reps = succs(this.d, s.id).filter((r) => r.kind === "replica" && !r.down);
                if (reps.length) reps.forEach(add);
                else if (!s.down) add(s);
            } else if (!s.down) add(s);
        }
        return out.length ? this.grp(out) : [];
    }
    primaries(stores: Node[]): Node[] {
        return stores.filter((s) => ["db", "shard", "kv"].includes(s.kind) && !s.down);
    }

    appRoute(n: Node, cls: Cls): Branch[] {
        const all = succs(this.d, n.id);
        const kinds = (k: Kind[]) => all.filter((s) => k.includes(s.kind));
        const stores = kinds(["db", "replica", "shard", "kv"]);
        const caches = kinds(["cache"]);
        const aliveCaches = caches.filter((c) => !c.down);
        const queues = kinds(["queue"]);
        const objs = kinds(["objstore"]);
        const searches = kinds(["search"]);
        const exts = kinds(["external"]);
        const fan = str(n, "fanout");
        const F = this.client ? num(this.client, "fanFactor") : 1;
        let branches: Branch[];
        if (cls === "m") {
            branches = objs.length ? [{ p: 1, calls: [{ targets: this.grp(objs.filter((o) => !o.down)) }] }] : [{ p: 1, calls: [] }];
        } else if (cls === "w") {
            if (queues.length) branches = [{ p: 1, calls: [{ targets: this.grp(queues.filter((q) => !q.down)) }] }];
            else if (stores.length) branches = [{ p: 1, calls: [{ targets: this.grp(this.primaries(stores)), mult: fan === "write" ? F : 1 }] }];
            else if (caches.length && succs(this.d, caches[0].id).some((s) => ["db", "shard", "kv"].includes(s.kind))) branches = [{ p: 1, calls: [{ targets: this.grp(aliveCaches) }] }];
            else branches = [{ p: 1, calls: [] }];
        } else {
            const sp = searches.length ? Math.min(1, searches.reduce((s, x) => s + num(x, "sharePct") / 100, 0)) : 0;
            const cacheOwnsStores = caches.length > 0 && succs(this.d, caches[0].id).some((s) => ["db", "shard", "kv", "replica"].includes(s.kind));
            const mult = fan === "read" ? F : 1;
            const rt = this.readTargets(stores);
            let data: Branch[];
            if (!stores.length && !cacheOwnsStores) data = [{ p: 1, calls: [] }];
            else {
                let normal: Branch[];
                if (aliveCaches.length) {
                    if (cacheOwnsStores) normal = [{ p: 1, calls: [{ targets: this.grp(aliveCaches), mult }] }];
                    else {
                        const info = this.cacheModel(aliveCaches);
                        const cm = this.scn.coldCache && flag(aliveCaches[0], "coalesce") ? 0.25 : 1;
                        normal = [{ p: info.hit, calls: [{ targets: this.grp(aliveCaches), mult }] }, { p: 1 - info.hit, calls: [{ targets: this.grp(aliveCaches), mult }, { targets: rt, mult: cm * mult }] }];
                    }
                } else normal = [{ p: 1, calls: [{ targets: rt, mult }] }];
                if (flag(n, "ryw") && this.rywShare > 0) {
                    const prim = this.primaries(stores);
                    data = [{ p: this.rywShare, calls: [{ targets: prim.length ? this.grp(prim) : rt }] }, ...normal.map((b) => ({ ...b, p: b.p * (1 - this.rywShare) }))];
                } else data = normal;
            }
            branches = sp > 0 ? [{ p: sp, calls: [{ targets: this.grp(searches.filter((s) => !s.down)) }] }, ...data.map((b) => ({ ...b, p: b.p * (1 - sp) }))] : data;
        }
        const x = cls === "m" ? 0 : num(n, "externalPct") / 100;
        if (x > 0 && exts.length) {
            const call: Call = { targets: this.grp(exts.filter((e) => !e.down)), ext: { timeoutMs: num(n, "timeoutMs"), retries: num(n, "retries"), backoff: flag(n, "backoff"), breaker: flag(n, "breaker") } };
            branches = [...branches.map((b) => ({ ...b, p: b.p * (1 - x) })), ...branches.map((b) => ({ p: b.p * x, calls: [...b.calls, call] }))];
        }
        return branches;
    }

    // ----- step 2: loads -----
    capUnits(n: Node): number {
        const k = KINDS[n.kind];
        switch (n.kind) {
            case "app": return k.cap * this.effInst(n);
            case "cache": return k.cap * num(n, "instances");
            case "lb": case "search": return k.cap * num(n, "instances");
            case "db": case "replica": return k.cap * TIER_CAP[num(n, "tier") - 1];
            default: return k.cap;
        }
    }

    svcFor(n: Node, inn: Flow, drops: boolean): Part[] {
        const k = KINDS[n.kind];
        const mkPart = (sh: Flow, f: Flow, inst: number, capUnit: number, maxConc = Infinity): Part => {
            const lam = total(f);
            const units = cost(n.kind, "r") * f.r + cost(n.kind, "w") * f.w + cost(n.kind, "m", !this.appHasObj(n)) * f.m;
            const kk = lam > 0 ? units / lam : 1;
            const H = n.kind === "app" ? this.hold.get(n.id) ?? k.baseMs * kk : k.baseMs * kk;
            const cCpu = (inst * capUnit * H) / (1000 * Math.max(kk, 1e-9));
            const c = Math.max(1, Math.min(maxConc, cCpu));
            const svc = mkSvc(lam, units, H, c);
            if (!drops) {
                svc.drop = 0;
            }
            return { sh, svc };
        };
        const one: Flow = { r: 1, w: 1, m: 1 };
        switch (n.kind) {
            case "app": return [mkPart(one, inn, this.effInst(n), k.cap, this.effInst(n) * APP_THREADS)];
            case "cache": case "lb": case "search": return [mkPart(one, inn, num(n, "instances"), k.cap)];
            case "db": case "replica": return [mkPart(one, inn, 1, k.cap * TIER_CAP[num(n, "tier") - 1])];
            case "shard": case "kv": {
                const nShards = n.kind === "shard" ? num(n, "shards") : num(n, "nodes");
                const key = (n.kind === "shard" ? str(n, "key") : "user_id") as ShardKey;
                const hashing = n.kind === "shard" ? (str(n, "hashing") as "mod" | "consistent") : "consistent";
                const sh = shardShares(nShards, key, hashing, this.keys, this.dist === "uniform" ? 0 : this.skew, this.scn.hotKey ?? 0);
                const capUnit = n.kind === "shard" ? k.cap * TIER_CAP[num(n, "tier") - 1] : k.cap;
                const parts: Part[] = [];
                for (let i = 0; i < nShards; i++) {
                    const f: Flow = { r: inn.r * sh.read[i], w: inn.w * sh.write[i], m: inn.m / nShards };
                    parts.push(mkPart({ r: sh.read[i], w: sh.write[i], m: 1 / nShards }, f, 1, capUnit));
                }
                return parts;
            }
            case "limiter": {
                const part = mkPart(one, inn, 1, k.cap);
                const lam = total(inn);
                const lim = num(n, "limit");
                part.svc.rej = lam > lim ? 1 - lim / lam : 0;
                return [part];
            }
            case "external": return [mkPart(one, inn, 1, k.cap)];
            case "queue": return [mkPart(one, inn, 1, k.cap)];
            default: return [mkPart(one, inn, 1, k.cap)];
        }
    }
    appHasObj(n: Node) {
        return n.kind === "app" && succs(this.d, n.id).some((s) => s.kind === "objstore");
    }

    sweep(drops: boolean) {
        this.inflow = new Map();
        this.edgeFlow = new Map();
        this.svcs = new Map();
        this.ext = new Map();
        this.queueInfo = new Map();
        this.limiterRej = new Map();
        const order = topo(this.d);
        if (this.client) this.inflow.set(this.client.id, this.baseFlow());
        for (const n of order) {
            if (n.down) continue;
            const inn = this.inflow.get(n.id);
            if (!inn || total(inn) <= 0) {
                if (n.kind !== "client") continue;
            }
            const flow = inn ?? zero();
            let parts: Part[] = [];
            let adm: Flow;
            if (n.kind === "client") adm = flow;
            else {
                parts = this.svcFor(n, flow, drops);
                this.svcs.set(n.id, parts);
                adm = { r: 0, w: 0, m: 0 };
                for (const c of CLS) for (const p of parts) adm[c] += flow[c] * p.sh[c] * (1 - p.svc.drop);
                if (n.kind === "limiter") {
                    const rej = parts[0].svc.rej;
                    this.limiterRej.set(n.id, rej);
                    adm = { r: adm.r * (1 - rej), w: adm.w * (1 - rej), m: adm.m * (1 - rej) };
                }
            }
            let drain = 1;
            if (n.kind === "queue") {
                const D = num(n, "workers") * WORKER_RATE;
                const lam = adm.w;
                drain = lam > D ? D / lam : 1;
                this.queueInfo.set(n.id, { inRate: lam, drainRate: D });
            }
            for (const cls of CLS) {
                const rate0 = adm[cls];
                if (rate0 <= 0) continue;
                for (const b of this.routes.get(`${n.id}|${cls}`) ?? []) {
                    const rate = rate0 * b.p;
                    for (const call of b.calls) {
                        const r = call.drain ? rate * drain : rate;
                        const mult = call.mult ?? 1;
                        if (call.ext) {
                            const e = call.targets[0];
                            if (!e) continue;
                            const node = this.node(e.id);
                            const slow = this.scn.slowExternal ?? 1;
                            const st = extModel(r * e.w * mult, KINDS.external.cap, KINDS.external.baseMs, slow, call.ext);
                            this.ext.set(`${n.id}>${e.id}|${call.ext.timeoutMs}`, st);
                            this.ext.set(`${n.id}>${e.id}`, st);
                            this.addEdge(n.id, node.id, { r: 0, w: 0, m: 0, [cls]: st.lambdaE } as Flow);
                            // the external API sees the retry load; nothing flows further
                            continue;
                        }
                        for (const t of call.targets) this.addEdge(n.id, t.id, { r: 0, w: 0, m: 0, [cls]: r * mult * t.w } as Flow);
                    }
                }
            }
        }
    }
    addEdge(from: string, to: string, f: Flow) {
        const k = `${from}>${to}`;
        const e = this.edgeFlow.get(k) ?? zero();
        e.r += f.r; e.w += f.w; e.m += f.m;
        this.edgeFlow.set(k, e);
        const i = this.inflow.get(to) ?? zero();
        i.r += f.r; i.w += f.w; i.m += f.m;
        this.inflow.set(to, i);
    }

    // ----- step 3/4: outcomes -----
    ownSummary(n: Node, cls: Cls, hold: boolean, timeoutMs: number): Summary {
        const k = KINDS[n.kind];
        if (n.kind === "client") return ID;
        const base = k.baseMs * cost(n.kind, cls, !this.appHasObj(n));
        if (hold) return { ok: 1, rej: 0, deg: 0, mean: base, vr: base * base };
        const parts = this.svcs.get(n.id) ?? this.svcFor(n, zero(), true);
        const refusal = this.refusals.get(n.id) ?? 0;
        return mix(
            parts.map((p) => {
                const s = p.svc;
                const pe = s.lambda > 0 ? pExceed(s.mm, s.sBar, timeoutMs) : 0;
                const ok = (1 - s.drop) * (1 - refusal) * (1 - pe) * (1 - s.rej);
                return { w: p.sh[cls], s: { ok, rej: s.rej * (1 - s.drop), deg: 0, mean: base + s.mm.wqMs, vr: base * base + waitVar(s.mm) } };
            }),
        );
    }

    timeoutOf(n: Node) {
        return n.kind === "app" ? num(n, "timeoutMs") : CLIENT_TIMEOUT_MS;
    }

    callSummary(from: Node, call: Call, cls: Cls, hold: boolean): Summary {
        if (call.async) return ID;
        if (!call.targets.length) return FAIL;
        if (call.ext) {
            const e = call.targets[0];
            const st = (hold ? this.extA : this.ext).get(`${from.id}>${e.id}`);
            if (!st) return ID;
            const net = NET_SAME_REGION_MS;
            if (st.open) return { ok: 1, rej: 0, deg: hold ? 0 : 1, mean: 1, vr: 0 };
            if (hold) return { ok: 1, rej: 0, deg: 0, mean: st.mean + net, vr: 0 };
            return { ok: st.okProb, rej: 0, deg: 0, mean: st.meanOk + net, vr: st.vr };
        }
        const t = this.timeoutOf(from);
        return mix(
            call.targets.map((tg) => {
                const to = this.node(tg.id);
                const s = this.summ(to, cls, hold, t);
                const extra = (call.mult ?? 1) > 1 ? ((call.mult ?? 1) - 1) * FAN_ITEM_MS : 0;
                return { w: tg.w, s: seq({ ...ID, mean: this.hop(from, to) + extra }, s) };
            }),
        );
    }

    summ(n: Node, cls: Cls, hold: boolean, timeoutMs: number): Summary {
        if (n.down) return FAIL;
        const key = `${n.id}|${cls}|${hold ? "h" : "f"}|${timeoutMs}`;
        const m = this.memo.get(key);
        if (m) return m;
        const own = this.ownSummary(n, cls, hold, timeoutMs);
        const branches = this.routes.get(`${n.id}|${cls}`) ?? [{ p: 1, calls: [] }];
        const down = mix(
            branches.map((b) => {
                let s = ID;
                for (const c of b.calls) s = seq(s, this.callSummary(n, c, cls, hold));
                return { w: b.p, s };
            }),
        );
        const out = seq(own, down);
        this.memo.set(key, out);
        return out;
    }

    /** Share of queued jobs that fail downstream (store overloaded, third party failing). Users do not see it, but data is lost or late. */
    jobFailRate(n: Node): number {
        const b = this.routes.get(`${n.id}|w`)?.[0];
        if (!b) return 0;
        let ok = 1;
        for (const call of b.calls) ok *= this.callSummary(n, { ...call, async: false }, "w", false).ok;
        return 1 - ok;
    }

    // ----- availability of the structure (no load) -----
    pooled(n: Node, offered: Flow): number {
        if (n.down) return 0;
        let a = KINDS[n.kind].avail;
        if (n.kind === "replica") {
            // reads fall back to the primary when the replica is gone
            const prim = preds(this.d, n.id).find((p) => p.kind === "db" && !p.down);
            if (prim) a = 1 - (1 - a) * (1 - KINDS.db.avail);
        }
        if (n.kind === "db") {
            // a primary with replicas can fail over to one of them (the failover time itself is not counted)
            for (const r of succs(this.d, n.id)) if (r.kind === "replica" && !r.down) a = 1 - (1 - a) * (1 - KINDS.replica.avail);
        }
        let inst = 1;
        let need = 1;
        if (n.kind === "app") {
            inst = this.effInst(n);
            const svc = this.svcs.get(n.id)?.[0]?.svc;
            need = svc ? Math.min(inst, Math.max(1, Math.ceil(Math.min(svc.rho, 1) * inst - 1e-9))) : 1;
        } else if (n.kind === "lb" || n.kind === "search" || n.kind === "cache") inst = num(n, "instances");
        else if (n.kind === "queue") inst = 1;
        void offered;
        return atLeast(inst, need, a);
    }
    availNode(n: Node, cls: Cls, seen: Map<string, number>): number {
        const key = `${n.id}|${cls}`;
        const c = seen.get(key);
        if (c !== undefined) return c;
        const a0 = this.pooled(n, zero());
        if (a0 === 0) {
            seen.set(key, 0);
            return 0;
        }
        const branches = this.routes.get(`${n.id}|${cls}`) ?? [{ p: 1, calls: [] }];
        let sum = 0;
        for (const b of branches) {
            let prod = 1;
            for (const call of b.calls) {
                if (call.async) continue;
                if (call.ext) {
                    if (call.ext.breaker) continue;
                    const e = call.targets[0];
                    prod *= e ? this.availNode(this.node(e.id), cls, seen) ** 1 : 0;
                    continue;
                }
                if (!call.targets.length) {
                    prod = 0;
                    break;
                }
                const as = call.targets.map((t) => this.availNode(this.node(t.id), cls, seen));
                const isPart = call.targets.length === 1 && ["shard", "kv"].includes(this.node(call.targets[0].id).kind);
                prod *= isPart ? as[0] : 1 - as.reduce((s, x) => s * (1 - x), 1);
            }
            sum += b.p * prod;
        }
        const v = a0 * sum;
        seen.set(key, v);
        return v;
    }
    availability(): number {
        if (!this.client) return 0;
        const base = this.baseFlow();
        const tot = total(base);
        if (tot <= 0) return 0;
        const seen = new Map<string, number>();
        let av = 0;
        for (const c of CLS) av += (base[c] / tot) * this.availNode(this.client, c, seen);
        return av;
    }
}

/** P(at least `need` of `n` independent instances are up), each with availability a. */
export function atLeast(n: number, need: number, a: number): number {
    let s = 0;
    for (let k = need; k <= n; k++) s += choose(n, k) * Math.pow(a, k) * Math.pow(1 - a, n - k);
    return s;
}
function choose(n: number, k: number) {
    let r = 1;
    for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
    return r;
}

type Core = { run: Run; summary: Summary; per: Record<Cls, Summary>; flows: Flow; outageSec: number; promoted: { primary: string; replica: string }[]; unrecovered: boolean };

function core(design: Design, scn: Scenario): Core {
    const f = applyFailures(design, scn);
    const run = new Run(f.design, scn);
    // refusals from connection limits (they depend on how many app instances there are, not on the load)
    run.buildRoutes();
    run.sweep(false);
    for (let i = 0; i < 2; i++) {
        run.prevFlows = new Map(run.inflow);
        run.buildRoutes();
        run.sweep(false);
    }
    run.extA = new Map(run.ext);
    // connection limits
    for (const n of run.d.nodes) {
        if ((n.kind !== "db" && n.kind !== "replica") || n.down) continue;
        let demand = 0;
        for (const e of run.d.edges) {
            if (e.to !== n.id) continue;
            const f0 = run.node(e.from);
            if (f0.kind === "app") demand += run.effInst(f0) * num(f0, "poolSize");
            else if (f0.kind === "cache") demand += num(f0, "instances") * 10;
            else if (f0.kind === "db") demand += 5;
        }
        // apps that reach the store only through a cache pool nothing; apps with a replica group connect to every replica
        const limit = DB_CONN_PER_TIER * TIER_CAP[num(n, "tier") - 1];
        run.refusals.set(n.id, demand > limit ? 1 - limit / demand : 0);
    }
    // hold times of app servers: own work plus everything they wait for
    run.memo.clear();
    for (const n of run.d.nodes) {
        if (n.kind !== "app" || n.down) continue;
        const fl = run.inflow.get(n.id) ?? zero();
        const t = total(fl);
        if (t <= 0) continue;
        let h = 0;
        for (const c of CLS) if (fl[c] > 0) h += (fl[c] / t) * run.summ(n, c, true, 1e9).mean;
        run.hold.set(n.id, Math.max(h, KINDS.app.baseMs));
    }
    run.memo.clear();
    run.sweep(true);
    run.memo.clear();
    const per = { r: FAIL, w: FAIL, m: FAIL } as Record<Cls, Summary>;
    const base = run.baseFlow();
    const tot = total(base);
    const items: { w: number; s: Summary }[] = [];
    if (run.client) {
        for (const c of CLS) {
            per[c] = run.summ(run.client, c, false, CLIENT_TIMEOUT_MS);
            if (base[c] > 0) items.push({ w: base[c] / tot, s: per[c] });
        }
    }
    return { run, summary: items.length ? mix(items) : FAIL, per, flows: base, outageSec: f.outageSec, promoted: f.promoted, unrecovered: f.unrecovered };
}

function costOf(design: Design, run: Run): number {
    let c = 0;
    for (const n of design.nodes) {
        const k = KINDS[n.kind];
        switch (n.kind) {
            case "app": case "lb": case "search": c += k.price * num(n, "instances"); break;
            case "cache": c += (k.price + CACHE_SIZE_PRICE_PER_K * num(n, "sizeK")) * num(n, "instances"); break;
            case "cdn": c += k.price + CDN_SIZE_PRICE_PER_K * num(n, "sizeK"); break;
            case "db": case "replica": c += k.price * TIER_PRICE[num(n, "tier") - 1]; break;
            case "shard": c += k.price * TIER_PRICE[num(n, "tier") - 1] * num(n, "shards"); break;
            case "kv": c += k.price * num(n, "nodes"); break;
            case "queue": c += k.price + WORKER_PRICE * num(n, "workers"); break;
            case "external": {
                let calls = 0;
                for (const [key, f] of run.edgeFlow) if (key.endsWith(`>${n.id}`)) calls += total(f);
                c += ((calls / run.spike) * SECONDS_PER_MONTH * EXTERNAL_PRICE_PER_MILLION_CALLS) / 1e6;
                break;
            }
            default: c += k.price;
        }
    }
    return c;
}

const uniqueRegions = (d: Design) => [...new Set(d.nodes.map(regionOf).filter((r): r is "A" | "B" => r !== "G"))];

function availabilityOf(design: Design): number {
    const regions = uniqueRegions(design);
    const a0 = core(design, {}).run.availability();
    if (regions.length === 0) return a0;
    const r = REGION_AVAIL;
    let av = Math.pow(r, regions.length) * a0;
    if (regions.length === 1) return av;
    for (const reg of regions) av += (1 - r) * Math.pow(r, regions.length - 1) * core(design, { regionDown: reg }).run.availability();
    return av;
}

export function nodeStatus(util: number, down: boolean, rps: number): NodeMetrics["status"] {
    if (down) return "down";
    if (rps <= 0) return "idle";
    return util >= 0.95 ? "hot" : util >= 0.7 ? "warm" : "ok";
}

export function simulate(design: Design, scn: Scenario = {}): Report {
    const c = core(design, scn);
    const run = c.run;
    const problems: string[] = [];
    const client = run.client;
    if (!client) problems.push("There is no client. Add one, it is the source of the traffic.");
    else if (succs(run.d, client.id).length === 0) problems.push("The client is not connected to anything. Draw an arrow from the client to your first component.");
    for (const n of run.d.nodes) {
        if (n.kind === "app" && num(n, "instances") > 1 && !run.balanced(n.id)) {
            run.unbalanced.push(n.id);
            problems.push(`The app server has ${num(n, "instances")} instances but nothing balances traffic across them. Only one is used. Put a load balancer in front.`);
        }
        if (n.kind === "replica" && preds(run.d, n.id).filter((p) => p.kind === "db").length === 0 && !c.promoted.length) problems.push("A read replica needs an arrow from the SQL primary, or it has nothing to copy.");
    }
    const base = c.flows;
    const spike = run.spike;
    // replica lag and stale reads
    let lag: number | null = null;
    let asyncReadShare = 0;
    const readTotal = base.r || 1;
    for (const n of run.d.nodes) {
        if (n.kind !== "replica" || n.down) continue;
        const prim = preds(run.d, n.id).find((p) => p.kind === "db");
        const s = run.svcs.get(n.id)?.[0]?.svc;
        const readsHere = run.inflow.get(n.id)?.r ?? 0;
        if (str(n, "mode") === "sync") continue;
        const cross = prim && regionOf(prim) !== regionOf(n) && regionOf(prim) !== "G" ? NET_CROSS_REGION_MS : 0;
        const l = REPL_NET_MS + cross + (s ? s.mm.wMs : 0);
        lag = Math.max(lag ?? 0, l);
        asyncReadShare += readsHere / (readTotal || 1);
    }
    const writeRate = base.w;
    let replicaStale = 0;
    if (lag !== null && asyncReadShare > 0) {
        let sum = 0;
        for (let i = 0; i < run.pop.p.length; i++) sum += run.pop.w[i] * run.pop.p[i] * (1 - Math.exp(-(writeRate * run.pop.p[i] * lag) / 1000));
        replicaStale = Math.min(1, sum) * Math.min(1, asyncReadShare);
    }
    let rywViol = 0;
    if (lag !== null) {
        for (const n of run.d.nodes) {
            if (n.kind !== "app" || n.down) continue;
            const readsHere = run.inflow.get(n.id)?.r ?? 0;
            if (readsHere <= 0) continue;
            const rywReads = flag(n, "ryw") ? 0 : run.rywShare;
            rywViol += (readsHere / readTotal) * rywReads * Math.min(1, asyncReadShare) * Math.exp(-RYW_GAP_MS / Math.max(lag, 1e-9));
        }
    }
    let cacheStale = 0;
    let cacheHit: number | null = null;
    let cdnHit: number | null = null;
    for (const [id, info] of run.cacheInfo) {
        const n = run.node(id);
        if (n.down) continue;
        cacheHit = Math.max(cacheHit ?? 0, info.hit);
        const reads = run.inflow.get(id)?.r ?? 0;
        cacheStale += (reads / readTotal) * info.stale;
    }
    for (const [, info] of run.cdnInfo) cdnHit = Math.max(cdnHit ?? 0, info.hit, info.hitM);
    // retries and amplification
    let amp = 1;
    for (const st of run.ext.values()) amp = Math.max(amp, st.amp);
    // sessions
    let sessionLoss = 0;
    let sessionStore = false;
    for (const n of run.d.nodes) {
        if (n.kind !== "app") continue;
        const eff = run.effInst(n);
        if (str(n, "sessions") === "memory" && eff > 1) {
            const sticky = preds(run.d, n.id).some((p) => p.kind === "lb" && flag(p, "sticky"));
            sessionLoss = Math.max(sessionLoss, sticky ? 0 : (eff - 1) / eff);
        }
        if (str(n, "sessions") === "shared" && succs(run.d, n.id).some((s) => ["cache", "kv", "db", "shard"].includes(s.kind))) sessionStore = true;
    }
    // queues
    let queue: Report["queue"] = null;
    let dup = 0;
    let poison = false;
    for (const n of run.d.nodes) {
        if (n.kind !== "queue" || n.down) continue;
        const qi = run.queueInfo.get(n.id);
        if (!qi) continue;
        const growth = Math.max(0, qi.inRate - qi.drainRate);
        const normal = spike > 1 ? qi.inRate / spike : qi.inRate;
        const backlog = growth * (spike > 1 ? SPIKE_SEC : 60);
        const drainSec = growth <= 0 ? 0 : spike > 1 && qi.drainRate > normal ? backlog / (qi.drainRate - normal) : Infinity;
        queue = { inRate: qi.inRate, drainRate: qi.drainRate, growthPerSec: growth, depthAfter60s: growth * 60, drainSec };
        if (!flag(n, "idempotent")) dup += Math.min(qi.inRate, qi.drainRate) * REDELIVERY_RATE;
        if (!flag(n, "dlq") && POISON_RATE > 0) poison = true;
    }
    // persistence of writes
    let persisted = false;
    if (client) {
        const hasStore = (n: Node, seen = new Set<string>()): boolean => {
            if (seen.has(n.id)) return false;
            seen.add(n.id);
            return ["db", "shard", "kv"].includes(n.kind) || succs(run.d, n.id).some((s) => hasStore(s, seen));
        };
        persisted = succs(run.d, client.id).some((s) => hasStore(s));
    }
    // per node metrics
    const nodes: Record<string, NodeMetrics> = {};
    let maxUtil = 0;
    let maxShardUtil = 0;
    let shardImb = 1;
    for (const n of run.d.nodes) {
        const parts = run.svcs.get(n.id);
        const inn = run.inflow.get(n.id) ?? zero();
        if (n.kind === "client") {
            nodes[n.id] = { id: n.id, rps: total(base), util: 0, meanMs: 0, p99Ms: 0, errorRate: 0, status: "ok", note: `${Math.round(total(base)).toLocaleString("en-US")} req/s`, inSystem: 0, timeInSystemMs: 0, admittedRps: total(base) };
            continue;
        }
        if (n.down) {
            nodes[n.id] = { id: n.id, rps: 0, util: 0, meanMs: 0, p99Ms: 0, errorRate: 1, status: "down", note: "down", inSystem: 0, timeInSystemMs: 0, admittedRps: 0 };
            continue;
        }
        const util = parts ? Math.max(...parts.map((p) => p.svc.rho)) : 0;
        const s = run.ownSummary(n, "r", false, CLIENT_TIMEOUT_MS);
        const sw = run.ownSummary(n, "w", false, CLIENT_TIMEOUT_MS);
        const lam = total(inn);
        const wMean = parts ? parts.reduce((t, p) => t + p.svc.mm.wqMs * (p.svc.lambda / (lam || 1)), 0) + KINDS[n.kind].baseMs : KINDS[n.kind].baseMs;
        const inSys = parts ? parts.reduce((t, p) => t + p.svc.mm.inSystem, 0) : 0;
        const lamAdm = parts ? parts.reduce((t, p) => t + p.svc.lambda * (1 - p.svc.drop), 0) : 0;
        const tis = parts && lamAdm > 0 ? parts.reduce((t, p) => t + p.svc.lambda * (1 - p.svc.drop) * (p.svc.holdMs + p.svc.mm.wqMs), 0) / lamAdm : 0;
        let note = "";
        if (n.kind === "cache") note = `hit ${Math.round((run.cacheInfo.get(n.id)?.hit ?? 0) * 100)}%`;
        if (n.kind === "cdn") note = `hit ${Math.round((run.cdnInfo.get(n.id)?.hit ?? 0) * 100)}%`;
        if (n.kind === "replica" && str(n, "mode") === "async" && lag !== null) note = `lag ${lag.toFixed(0)} ms`;
        if (n.kind === "queue" && queue) note = queue.growthPerSec > 0 ? `+${Math.round(queue.growthPerSec)}/s backlog` : "keeps up";
        if (n.kind === "limiter") note = `${Math.round((run.limiterRej.get(n.id) ?? 0) * 100)}% rejected`;
        if (n.kind === "external") {
            const st = [...run.ext.entries()].find(([k]) => k.endsWith(`>${n.id}`))?.[1];
            if (st) note = st.open ? "breaker open" : st.p > 0.05 ? `${Math.round(st.p * 100)}% attempts fail` : "";
        }
        if ((n.kind === "shard" || n.kind === "kv") && parts) {
            const mx = Math.max(...parts.map((p) => (inn.r * p.sh.r + inn.w * p.sh.w) / Math.max(total(inn), 1e-9)));
            const imb = mx * parts.length;
            if (parts.length > 1) note = `hottest ${imb.toFixed(1)}× average`;
            maxShardUtil = Math.max(maxShardUtil, util);
            shardImb = Math.max(shardImb, imb);
        }
        const ok = mix([{ w: inn.r || 0.0001, s }, { w: inn.w, s: sw }]).ok;
        const rps = lam;
        maxUtil = Math.max(maxUtil, util);
        nodes[n.id] = { id: n.id, rps, util, meanMs: wMean, p99Ms: Math.max(pct(s.mean, s.vr, 0.99), pct(sw.mean, sw.vr, 0.99)), errorRate: Math.max(0, 1 - ok - (run.limiterRej.get(n.id) ?? 0)), status: nodeStatus(util, false, rps), note, inSystem: inSys, timeInSystemMs: tis, admittedRps: lamAdm };
    }
    const edges: Record<string, number> = {};
    for (const [k, f] of run.edgeFlow) edges[k] = total(f);
    for (const e of run.d.edges) if (client && e.from === client.id) edges[`${e.from}>${e.to}`] = run.edgeFlow.has(`${e.from}>${e.to}`) ? total(run.edgeFlow.get(`${e.from}>${e.to}`)!) : 0;
    // connection refusals
    let connRef = 0;
    for (const v of run.refusals.values()) connRef = Math.max(connRef, v);
    // failure side effects
    let dataLoss = 0;
    if (scn.dbFail && c.promoted.length) {
        const pre = core(design, { ...scn, dbFail: false });
        let l = 0;
        for (const p of c.promoted) {
            const rep = nodeById(design, p.replica);
            if (rep && str(rep, "mode") === "async") {
                const r = pre.run.svcs.get(p.replica)?.[0]?.svc;
                const lagMs = REPL_NET_MS + (r ? r.mm.wMs : 0);
                l = Math.max(l, lagMs);
            }
        }
        dataLoss = (base.w * l) / 1000;
    }
    const s = c.summary;
    const offered = total(base);
    const avail = availabilityOf(design);
    const payload = client ? num(client, "payloadKb") : 0;
    const rep: Report = {
        valid: problems.length === 0,
        problems,
        offeredRps: offered,
        throughputRps: offered * s.ok,
        errorRate: Math.max(0, 1 - s.ok - s.rej),
        rejectedRate: s.rej,
        degradedRate: s.deg,
        readOkRate: base.r > 0 ? c.per.r.ok : 1,
        writeOkRate: base.w > 0 ? c.per.w.ok : 1,
        meanMs: s.ok > 0 ? s.mean : Infinity,
        p50Ms: s.ok > 0 ? pct(s.mean, s.vr, 0.5) : Infinity,
        p99Ms: s.ok > 0 ? pct(s.mean, s.vr, 0.99) : Infinity,
        cacheHit,
        cdnHit,
        replicaLagMs: lag,
        staleReadRate: replicaStale + cacheStale,
        rywViolationRate: rywViol,
        availability: avail,
        downtimeHoursPerYear: (1 - avail) * 365 * 24,
        costMonthly: costOf(design, run),
        outageSec: c.outageSec,
        dataLossWrites: dataLoss,
        retryAmplification: amp,
        sessionLoss,
        sessionStore,
        duplicatesPerSec: dup,
        poisonBlocked: poison,
        persisted,
        jobFailRate: run.d.nodes.filter((n) => n.kind === "queue" && !n.down).reduce((m, n) => Math.max(m, run.jobFailRate(n)), 0),
        queue,
        maxUtil,
        maxShardUtil,
        shardImbalance: shardImb,
        reshardMoved: (() => {
            const sh = run.d.nodes.find((n) => n.kind === "shard");
            return sh ? movedOnAdd(num(sh, "shards"), str(sh, "hashing") as "mod" | "consistent") : null;
        })(),
        connRefusal: connRef,
        bandwidthMbps: (offered * s.ok * payload * 8) / 1000,
        nodes,
        edges,
        unbalanced: run.unbalanced,
    };
    void SLOW_API_FACTOR;
    void SPIKE_X;
    return rep;
}
