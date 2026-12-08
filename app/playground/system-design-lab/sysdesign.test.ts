// Checks System Design Lab: the queueing model against textbook formulas and a seeded event simulation, Little's law, availability
// maths, the LRU hit rate against brute force, replication lag and stale reads, queues, sharding, retry storms, cost sums,
// back-of-the-envelope checkers, and every mission (solvable, not solved at the start, wrong designs rejected).
// Run with: npm run test:sysdesign
import { change, mk } from "./build";
import { KINDS, NET_CROSS_REGION_MS, TIER_PRICE, WORKER_PRICE } from "./config";
import { cacheStats, hitRate, mulberry32, popFor, rankProbs, sampler, zipfPop } from "./dist";
import { NINES, downtimeSecondsPerYear, parallel, series } from "./avail";
import { extModel, mix, pct, seq, simulate } from "./engine";
import { bandwidthMbps, estimateScore, interviewScore, parseGuess, qpsFromPerMonth, storageGbPerYear, withinTolerance } from "./estimate";
import { applyFailures, canConnect, connect, topo } from "./graph";
import { missions, WORLDS, type Mission } from "./missions";
import { atLeast } from "./engine";
import { erlangB, erlangC, mmc, serviceQuantileMs, waitQuantileMs } from "./queueing";
import { movedOnAdd, shardOfMod, shardShares } from "./shard";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const yes = (name: string, cond: boolean, msg = "was false") => {
    if (!cond) fail(name, msg);
};
let checks = 0;
const tally = <T extends (...a: never[]) => unknown>(f: T) => ((...a: Parameters<T>) => {
    checks++;
    return f(...a);
}) as T;
const Eq = tally(eq);
const Near = tally(near);
const Yes = tally(yes);

// ---------- queueing against textbook formulas ----------
const factorial = (n: number): number => (n <= 1 ? 1 : n * factorial(n - 1));
/** Erlang C straight from the textbook sum, to compare with the recursive version in the code */
function erlangCText(c: number, a: number) {
    let sum = 0;
    for (let k = 0; k < c; k++) sum += Math.pow(a, k) / factorial(k);
    const top = (Math.pow(a, c) / factorial(c)) * (c / (c - a));
    return top / (sum + top);
}
{
    // M/M/1: mean time in the system is 1/(mu - lambda)
    for (const [lambda, sMs] of [[10, 50], [50, 10], [90, 10], [5, 100]] as const) {
        const mu = 1000 / sMs;
        Near(`M/M/1 mean time ${lambda}/s with ${sMs} ms`, mmc(lambda, sMs, 1).wMs, 1000 / (mu - lambda), 1e-9);
    }
    // worked example: c=2, a=1.5 gives C = 4.5/7 and Wq = C/(c mu - lambda)
    Near("Erlang C c=2 a=1.5 by hand", erlangC(2, 1.5), 4.5 / 7, 1e-12);
    Near("M/M/2 wait by hand", mmc(3, 500, 2).wqMs, (4.5 / 7 / (4 - 3)) * 1000, 1e-9);
    for (const c of [1, 2, 3, 5, 10, 20]) for (const rho of [0.1, 0.5, 0.8, 0.95]) Near(`Erlang C c=${c} rho=${rho} against the textbook sum`, erlangC(c, rho * c), erlangCText(c, rho * c), 1e-9);
    Near("Erlang B c=1", erlangB(1, 2), 2 / 3, 1e-12);
    // M/M/c: more servers at the same utilisation wait less
    Yes("pooling: 10 servers at 90% make fewer requests wait than 1 server at 90%", erlangC(10, 9) < erlangC(1, 0.9));
    // the wait tail P(Wq > t) = C e^(-theta t), checked by quantile
    const m = mmc(3, 500, 2);
    Near("p99 wait: P(Wq > t) = 1%", m.pWait * Math.exp(-m.thetaPerMs * waitQuantileMs(m, 0.99)), 0.01, 1e-9);
    Eq("a wait quantile is 0 when few jobs wait", waitQuantileMs(mmc(1, 100, 4), 0.5), 0);
    Near("exponential service p99", serviceQuantileMs(20, 0.99), 20 * Math.log(100), 1e-9);
    // latency rises sharply near capacity
    const w = [0.5, 0.8, 0.9, 0.95, 0.99].map((r) => mmc(r * 100, 10, 1).wMs);
    Yes("latency rises with utilisation", w.every((x, i) => i === 0 || x > w[i - 1]));
    Yes("latency near capacity is more than 10x the idle service time", w[4] > 100 * 0.99, `${w[4]}`);
    // approximation of percentiles from mean and variance
    Near("one exponential: p50 is 0.693 of the mean", pct(100, 100 * 100, 0.5) / 100, Math.log(2), 0.012);
    Near("one exponential: p99 is 4.605 of the mean", pct(100, 100 * 100, 0.99) / 100, Math.log(100), 0.02);
    // sum of 3 exponentials is Erlang(3): p99 of a gamma(3, 1) is 8.406
    Near("Erlang-3 p99 (gamma 3,1 is 8.406)", pct(3, 3, 0.99), 8.406, 0.08);
    Near("a fixed delay has p99 equal to its mean", pct(5, 0, 0.99), 5, 1e-9);
    // mixture and sequence of summaries
    const a = { ok: 1, rej: 0, deg: 0, mean: 10, vr: 4 };
    const b = { ok: 0.5, rej: 0.1, deg: 0, mean: 20, vr: 9 };
    const s = seq(a, b);
    Eq("seq adds means and variances, multiplies ok", [s.ok, s.mean, s.vr, s.rej], [0.5, 30, 13, 0.1]);
    const mm = mix([{ w: 0.9, s: { ...a, vr: 0 } }, { w: 0.1, s: { ...a, mean: 110, vr: 0 } }]);
    Near("mixture mean", mm.mean, 0.9 * 10 + 0.1 * 110, 1e-9);
    Near("mixture variance = between-group variance", mm.vr, 0.9 * 100 + 0.1 * 110 * 110 - 20 * 20, 1e-6);
}

// ---------- a seeded event simulation of an M/M/c queue ----------
function simulateQueue(lambda: number, mu: number, c: number, jobs: number, seed: number) {
    const rnd = mulberry32(seed);
    const exp = (rate: number) => -Math.log(1 - rnd()) / rate;
    const free = new Array<number>(c).fill(0);
    let t = 0;
    const waits: number[] = [];
    const sojourn: number[] = [];
    const events: [number, number][] = [];
    for (let i = 0; i < jobs; i++) {
        t += exp(lambda);
        let k = 0;
        for (let j = 1; j < c; j++) if (free[j] < free[k]) k = j;
        const start = Math.max(t, free[k]);
        const end = start + exp(mu);
        free[k] = end;
        waits.push(start - t);
        sojourn.push(end - t);
        events.push([t, 1], [end, -1]);
    }
    // time average number in the system, from the events (not from the sojourns)
    events.sort((x, y) => x[0] - y[0]);
    let n = 0;
    let last = events[0][0];
    let area = 0;
    for (const [at, d] of events) {
        area += n * (at - last);
        n += d;
        last = at;
    }
    const skip = Math.floor(jobs * 0.05);
    const w = waits.slice(skip);
    const so = sojourn.slice(skip);
    const meanSoj = so.reduce((x, y) => x + y, 0) / so.length;
    return { meanSoj, L: area / (events[events.length - 1][0] - events[0][0]), waits: w, lambdaHat: jobs / t };
}
{
    for (const [c, lambda, mu] of [[1, 8, 10], [2, 15, 10], [4, 30, 10]] as const) {
        const sim = simulateQueue(lambda, mu, c, 300000, 7 + c);
        const model = mmc(lambda, 1000 / mu, c);
        Near(`event simulation c=${c}: mean time in system matches the formula`, sim.meanSoj * 1000, model.wMs, model.wMs * 0.05);
        // Little's law, measured in the simulation: L = lambda W
        Near(`Little's law in the simulation c=${c}: L = lambda W`, sim.L, sim.lambdaHat * sim.meanSoj, sim.L * 0.03);
        Near(`event simulation c=${c}: L matches the model`, sim.L, model.inSystem, model.inSystem * 0.05);
        const sorted = [...sim.waits].sort((x, y) => x - y);
        const p99 = sorted[Math.floor(sorted.length * 0.99)] * 1000;
        Near(`event simulation c=${c}: p99 wait matches the formula`, p99, waitQuantileMs(model, 0.99), 4 + waitQuantileMs(model, 0.99) * 0.1);
        const exceed = sim.waits.filter((x) => x * 1000 > 200).length / sim.waits.length;
        Near(`event simulation c=${c}: P(wait > 200 ms)`, exceed, model.pWait * Math.exp(-model.thetaPerMs * 200), 0.01);
    }
    // the simulator's own metrics obey Little's law: L = lambda * W, for every component of several designs
    const probes = [
        mk([["client", "client", 0, 0, { rps: 600 }], ["lb", "lb", 0, 0], ["app", "app", 0, 0, { instances: 2 }], ["db", "db", 0, 0]], [["client", "lb"], ["lb", "app"], ["app", "db"]]),
        missions.find((m) => m.id === "cache-aside")!.solution,
        missions.find((m) => m.id === "read-replicas")!.solution,
    ];
    let probed = 0;
    for (const d of probes) {
        const r = simulate(d);
        for (const n of Object.values(r.nodes)) {
            if (n.admittedRps <= 0 || n.util >= 0.99) continue;
            Near(`Little's law on ${n.id}: L = lambda W`, n.inSystem, (n.admittedRps * n.timeInSystemMs) / 1000, 1e-6 + n.inSystem * 1e-9);
            probed++;
        }
    }
    Yes("Little's law was checked on several components", probed >= 10, `${probed}`);
}

// ---------- availability ----------
{
    Near("series of 99.9% and 99.9%", series(0.999, 0.999), 0.998001, 1e-12);
    Near("two 99% in parallel", parallel(0.99, 0.99), 0.9999, 1e-12);
    Near("three 90% in parallel", parallel(0.9, 0.9, 0.9), 0.999, 1e-12);
    Near("series of 3 services of 99.9%", series(0.999, 0.999, 0.999), 0.997002999, 1e-9);
    Near("2 of 3 servers at 99%", atLeast(3, 2, 0.99), 3 * 0.99 * 0.99 * 0.01 + 0.99 ** 3, 1e-12);
    Near("1 of 2 equals the parallel formula", atLeast(2, 1, 0.995), parallel(0.995, 0.995), 1e-12);
    Near("all 3 of 3 equals the series formula", atLeast(3, 3, 0.9), 0.729, 1e-12);
    Near("99.9% is about 8.76 hours a year", downtimeSecondsPerYear(0.999) / 3600, 8.76, 1e-9);
    Near("99.99% is about 52.56 minutes a year", downtimeSecondsPerYear(0.9999) / 60, 52.56, 1e-9);
    Near("99.999% is about 5.26 minutes a year", downtimeSecondsPerYear(0.99999) / 60, 5.256, 1e-9);
    Near("99% is about 3.65 days a year", downtimeSecondsPerYear(0.99) / 86400, 3.65, 1e-9);
    Eq("the nines table has the usual rows", NINES.map((n) => n.label), ["99.0%", "99.9%", "99.95%", "99.99%", "99.999%"]);
    // the simulator composes the same way: client > lb > app(1) > db, no region factor beyond the single region
    const chain = mk([["client", "client", 0, 0, { rps: 100 }], ["lb", "lb", 0, 0], ["app", "app", 0, 0], ["db", "db", 0, 0]], [["client", "lb"], ["lb", "app"], ["app", "db"]]);
    const r = simulate(chain);
    Near("a chain of single components multiplies availabilities (reads and writes)", r.availability, 0.9995 * KINDS.lb.avail * KINDS.app.avail * KINDS.db.avail, 1e-9);
    const twoApps = change(chain, { set: { lb: { instances: 2 }, app: { instances: 2 } } });
    Near("two app servers behind two balancers, in parallel", simulate(twoApps).availability, 0.9995 * parallel(KINDS.lb.avail, KINDS.lb.avail) * parallel(KINDS.app.avail, KINDS.app.avail) * KINDS.db.avail, 1e-9);
    // a region failure takes down everything in it: one region can not beat the region's own availability
    const best = mk([["client", "client", 0, 0, { rps: 100 }], ["lb", "lb", 0, 0, { instances: 4 }], ["app", "app", 0, 0, { instances: 8 }], ["db", "db", 0, 0], ["rep", "replica", 0, 0, { mode: "sync" }]], [["client", "lb"], ["lb", "app"], ["app", "db"], ["db", "rep"]]);
    Yes("everything in one region stays under the region's own 99.95%", simulate(best).availability < 0.9995);
    const down = simulate(best, { regionDown: "A" });
    Eq("when region A is down nothing works", [down.throughputRps, down.errorRate], [0, 1]);
    const geo = missions.find((m) => m.id === "multi-region")!.solution;
    Yes("two regions with a sync replica beat 99.99%", simulate(geo).availability >= 0.9999, `${simulate(geo).availability}`);
    const geoNoRep = missions.find((m) => m.id === "multi-region")!.start;
    Yes("one region can not reach 99.99%", simulate(geoNoRep).availability < 0.9999);
}

// ---------- LRU hit rate under Zipf against brute force ----------
function lruSim(probs: number[], c: number, requests: number, seed: number, policy: "lru" | "random") {
    const rnd = mulberry32(seed);
    const draw = sampler(probs, rnd);
    const cache = new Map<number, true>();
    const list: number[] = [];
    let hits = 0;
    let counted = 0;
    const warm = Math.floor(requests * 0.3);
    for (let i = 0; i < requests; i++) {
        const k = draw();
        const present = cache.has(k);
        if (i >= warm) {
            counted++;
            if (present) hits++;
        }
        if (policy === "lru") {
            if (present) cache.delete(k);
            cache.set(k, true);
            if (cache.size > c) cache.delete(cache.keys().next().value as number);
        } else if (!present) {
            if (list.length >= c) {
                const j = Math.floor(rnd() * list.length);
                cache.delete(list[j]);
                list[j] = k;
            } else list.push(k);
            cache.set(k, true);
        }
    }
    return hits / counted;
}
{
    const cases: [number, number, number][] = [[1000, 0.8, 50], [1000, 1.0, 100], [1000, 1.0, 20], [1000, 1.2, 100], [1000, 0, 300], [1000, 0.6, 400]];
    for (const [n, s, c] of cases) {
        const pop = zipfPop(n, s);
        const probs = rankProbs(pop);
        const sim = lruSim(probs, c, 600000, 11 + c, "lru");
        Near(`LRU Che formula vs brute-force simulation (n=${n}, s=${s}, cache=${c})`, hitRate(pop, c, "lru"), sim, 0.012);
        const simR = lruSim(probs, c, 600000, 31 + c, "random");
        Near(`random eviction formula vs simulation (n=${n}, s=${s}, cache=${c})`, hitRate(pop, c, "random"), simR, 0.015);
        // a perfect LFU keeps the c most popular keys
        const top = [...probs].sort((x, y) => y - x).slice(0, c).reduce((x, y) => x + y, 0);
        Near(`LFU hit rate is the sum of the top ${c} probabilities (s=${s})`, hitRate(pop, c, "lfu"), top, 1e-9);
        Yes(`LFU is at least LRU (s=${s}, cache=${c})`, hitRate(pop, c, "lfu") >= hitRate(pop, c, "lru") - 1e-9);
    }
    // a bigger sample of keys, where the tail is bucketed: still close to the exact sum for uniform
    Near("uniform keys: hit rate is cache / keys", hitRate(zipfPop(200000, 0), 50000, "lru"), 0.25, 1e-6);
    Near("cache as big as the key space always hits", hitRate(zipfPop(5000, 1), 5000), 1, 1e-12);
    Near("a zero size cache never hits", hitRate(zipfPop(5000, 1), 0), 0, 1e-12);
    const pop = zipfPop(100000, 1);
    const hits = [1000, 5000, 20000, 60000].map((c) => hitRate(pop, c));
    Yes("the hit rate grows with size", hits.every((h, i) => i === 0 || h > hits[i - 1]));
    Yes("diminishing returns: the second 30,000 items add less than the first 30,000", hitRate(pop, 60000) - hitRate(pop, 30000) < hitRate(pop, 30000) - hitRate(pop, 0));
    const pops = zipfPop(1000, 1);
    Near("probabilities add up to 1", Array.from(pops.p).reduce((x, y, i) => x + y * pops.w[i], 0), 1, 1e-9);
    Near("with a hot key the hottest key gets that extra share", zipfPop(1000, 1, 0.3).p[0] - zipfPop(1000, 1, 0).p[0] * 0.7, 0.3, 1e-9);
    // TTL: simulated with real time stamps
    function ttlSim(n: number, s: number, c: number, ttl: number, rps: number) {
        const probs = rankProbs(zipfPop(n, s));
        const rnd = mulberry32(5);
        const draw = sampler(probs, rnd);
        const cache = new Map<number, number>();
        let t = 0;
        let hits = 0;
        let counted = 0;
        for (let i = 0; i < 500000; i++) {
            t += -Math.log(1 - rnd()) / rps;
            const k = draw();
            const ins = cache.get(k);
            const fresh = ins !== undefined && t - ins < ttl;
            if (i > 150000) {
                counted++;
                if (fresh) hits++;
            }
            if (ins !== undefined) cache.delete(k);
            if (!fresh) cache.set(k, t);
            else cache.set(k, ins);
            if (cache.size > c) cache.delete(cache.keys().next().value as number);
        }
        return hits / counted;
    }
    for (const [ttl, rps] of [[2, 200], [10, 200], [60, 100]] as const) {
        const model = cacheStats(zipfPop(1000, 1), { items: 200, eviction: "lru", ttlSec: ttl, readRps: rps, writeRps: 0, policy: "ttl-only" }).hit;
        Near(`TTL ${ttl}s at ${rps}/s: model vs simulation`, model, ttlSim(1000, 1, 200, ttl, rps), 0.05);
    }
    const noTtl = cacheStats(pop, { items: 20000, eviction: "lru", ttlSec: 1e9, readRps: 5000, writeRps: 0, policy: "ttl-only" }).hit;
    Near("a very long TTL leaves only the size limit", noTtl, hitRate(pop, 20000), 0.005);
    const shortTtl = cacheStats(pop, { items: 20000, eviction: "lru", ttlSec: 5, readRps: 5000, writeRps: 0, policy: "ttl-only" }).hit;
    Yes("a short TTL lowers the hit rate", shortTtl < noTtl - 0.1);
    const stale = (policy: "ttl-only" | "invalidate", w: number) => cacheStats(pop, { items: 20000, eviction: "lru", ttlSec: 3600, readRps: 5000, writeRps: w, policy }).stale;
    Yes("ttl-only serves stale data, invalidate almost never", stale("ttl-only", 500) > 0.05 && stale("invalidate", 500) < 0.001);
    Yes("more writes means more stale reads with ttl-only", stale("ttl-only", 1000) > stale("ttl-only", 100));
    Near("no writes, no stale data", stale("ttl-only", 0), 0, 1e-12);
}

// ---------- replication lag, stale reads, failover ----------
const rep = (o: { mode?: string; region?: string; ryw?: boolean; readPct?: number; rps?: number; rywPct?: number } = {}) =>
    mk(
        [["client", "client", 0, 0, { rps: o.rps ?? 1500, readPct: o.readPct ?? 85, rywPct: o.rywPct ?? 20, dist: "uniform" }], ["lb", "lb", 0, 0], ["app", "app", 0, 0, { instances: 3, ryw: o.ryw ?? false }], ["db", "db", 0, 0], ["rep", "replica", 0, 0, { mode: o.mode ?? "async", region: o.region ?? "A" }]],
        [["client", "lb"], ["lb", "app"], ["app", "db"], ["db", "rep"]],
    );
{
    const near1 = simulate(rep({ region: "A" }));
    const far = simulate(rep({ region: "B" }));
    Yes("an async replica has some lag", near1.replicaLagMs !== null && near1.replicaLagMs > 0);
    Yes("a replica in another region lags by at least the cross-region time", far.replicaLagMs! >= NET_CROSS_REGION_MS);
    Yes("more lag, more stale reads", far.staleReadRate > near1.staleReadRate);
    Near("read-your-writes violations = share of own-write reads × P(lag > 100 ms)", far.rywViolationRate, 0.2 * Math.exp(-100 / far.replicaLagMs!), 1e-9);
    const fixed = simulate(rep({ region: "B", ryw: true }));
    Eq("read-your-writes routing removes the violations", fixed.rywViolationRate, 0);
    const sync = simulate(rep({ mode: "sync", region: "B" }));
    Eq("a sync replica has no lag", [sync.replicaLagMs, sync.rywViolationRate, sync.staleReadRate], [null, 0, 0]);
    const writeMs = (r: ReturnType<typeof simulate>) => r.meanMs;
    Yes("a far sync replica makes writes wait for the other region (slower on average)", writeMs(sync) > writeMs(simulate(rep({ mode: "sync", region: "A" }))) + 0.1 * NET_CROSS_REGION_MS * 0.5);
    const busy = simulate(rep({ readPct: 40, rps: 3000 }));
    const calm = simulate(rep({ readPct: 95, rps: 3000 }));
    Yes("more writes make the replica fall further behind", busy.replicaLagMs! > calm.replicaLagMs!);
    Yes("with the same reads, writes mean stale data", busy.staleReadRate > calm.staleReadRate);
    // failover: promote a replica
    const fo = (mode: string) => simulate(rep({ mode, region: "A" }), { dbFail: true });
    const asyncFo = fo("async");
    const syncFo = fo("sync");
    Eq("failover to a replica takes about 30 s", [asyncFo.outageSec, syncFo.outageSec], [30, 30]);
    Yes("async failover loses the writes still in flight", asyncFo.dataLossWrites > 0);
    Near("data loss = write rate × lag", asyncFo.dataLossWrites, (1500 * 0.15 * asyncFo.dataLossWrites) / (1500 * 0.15), 1e-9);
    Eq("sync failover loses nothing", syncFo.dataLossWrites, 0);
    Yes("after failover the promoted replica serves", asyncFo.errorRate < 0.01);
    const none = mk([["client", "client", 0, 0, { rps: 500 }], ["app", "app", 0, 0], ["db", "db", 0, 0]], [["client", "app"], ["app", "db"]]);
    const dead = simulate(none, { dbFail: true });
    Eq("no replica: outage until restore (15 min), all requests fail", [dead.outageSec, dead.errorRate], [900, 1]);
    const f = applyFailures(rep(), { dbFail: true });
    Eq("the promoted replica becomes the primary", [f.promoted.length, f.design.nodes.find((n) => n.id === "rep")?.kind], [1, "db"]);
}

// ---------- queues ----------
const q = (rps: number, workers: number, o: { readPct?: number } = {}) =>
    mk([["client", "client", 0, 0, { rps, readPct: o.readPct ?? 0, dist: "uniform" }], ["lb", "lb", 0, 0, { instances: 3 }], ["app", "app", 0, 0, { instances: 8 }], ["q", "queue", 0, 0, { workers }], ["db", "db", 0, 0, { tier: 4 }]], [["client", "lb"], ["lb", "app"], ["app", "q"], ["q", "db"]]);
{
    const grow = simulate(q(1000, 5)).queue!;
    Near("workers slower than arrivals: backlog grows at lambda − drain rate", grow.growthPerSec, 1000 - 500, 1e-6);
    Near("depth after 60 s", grow.depthAfter60s, 500 * 60, 1e-6);
    Eq("a backlog that grows forever never drains", grow.drainSec, Infinity);
    const ok = simulate(q(1000, 12)).queue!;
    Eq("workers faster than arrivals keep up", [ok.growthPerSec, ok.depthAfter60s, ok.drainSec], [0, 0, 0]);
    const spike = simulate(q(200, 6), { spike: 10 }).queue!;
    Near("spike: 2,000/s in, 600/s out, backlog grows 1,400/s", spike.growthPerSec, 1400, 1e-6);
    Near("after a 60 s spike the backlog drains at (drain − normal rate): 1400*60 / (600 − 200)", spike.drainSec, (1400 * 60) / (600 - 200), 1e-6);
    Eq("if workers are not faster than the normal rate, it never drains", simulate(q(200, 2), { spike: 10 }).queue!.drainSec, Infinity);
    const smooth = simulate(q(200, 6), { spike: 10 });
    Yes("the database sees only what the workers feed it, not the spike", smooth.nodes["db"].rps <= 600 + 1e-6, `${smooth.nodes["db"].rps}`);
    const direct = simulate(mk([["client", "client", 0, 0, { rps: 200, readPct: 0, dist: "uniform" }], ["lb", "lb", 0, 0, { instances: 3 }], ["app", "app", 0, 0, { instances: 8 }], ["db", "db", 0, 0]], [["client", "lb"], ["lb", "app"], ["app", "db"]]), { spike: 10 });
    Yes("without a queue the same spike overloads the database", direct.errorRate > 0.2, `${direct.errorRate}`);
    Yes("with the queue the users see no errors", smooth.errorRate < 0.001);
    Yes("workers feeding too fast overload the store (jobs fail)", simulate(change(q(2000, 100), { set: { db: { tier: 1 } } })).jobFailRate > 0.1);
    Eq("workers that fit the store lose no jobs", simulate(q(1000, 12)).jobFailRate < 1e-9, true);
    const idem = (idempotent: boolean, dlq: boolean) => simulate(change(q(500, 8), { set: { q: { idempotent, dlq } } }));
    Near("at-least-once: 2% of messages are repeated", idem(false, true).duplicatesPerSec, 500 * 0.02, 1e-9);
    Eq("idempotent workers: no duplicate effects", idem(true, true).duplicatesPerSec, 0);
    Eq("no dead letter queue: a poison message can block", [idem(true, false).poisonBlocked, idem(true, true).poisonBlocked], [true, false]);
}

// ---------- sharding ----------
{
    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    const uni = shardShares(8, "user_id", "mod", 100000, 0, 0);
    // brute force: count keys per shard with the same hash
    const counts = new Array<number>(8).fill(0);
    for (let k = 0; k < 100000; k++) counts[shardOfMod(k, 8)]++;
    uni.read.forEach((v, i) => Near(`uniform keys, shard ${i}: share matches a brute force count`, v, counts[i] / 100000, 1e-9));
    Near("shares add up to 1", sum(uni.read), 1, 1e-9);
    Yes("uniform keys: the busiest shard is within 5% of the average", Math.max(...uni.read) * 8 < 1.05);
    const zipf = shardShares(8, "user_id", "mod", 100000, 1, 0);
    Yes("zipf keys: the shard with the hottest key is busier than under uniform", Math.max(...zipf.read) > Math.max(...uni.read) * 1.5);
    // brute force for the zipf case
    const w = Array.from({ length: 100000 }, (_, k) => Math.pow(k + 1, -1));
    const z = sum(w);
    const bf = new Array<number>(8).fill(0);
    w.forEach((x, k) => (bf[shardOfMod(k, 8)] += x / z));
    zipf.read.forEach((v, i) => Near(`zipf keys, shard ${i}: share matches brute force`, v, bf[i], 1e-9));
    const hot = shardShares(8, "user_id", "mod", 100000, 0, 0.5);
    Yes("a celebrity key puts at least its share on one shard", Math.max(...hot.read) >= 0.5);
    const country = shardShares(8, "country", "mod", 100000, 0, 0);
    Yes("country key: one country of 45% means the busiest shard has at least 45%", Math.max(...country.read) >= 0.45 - 1e-9);
    Yes("country key stays unbalanced however many shards you add", Math.max(...shardShares(32, "country", "mod", 100000, 0, 0).read) >= 0.45 - 1e-9);
    const time = shardShares(8, "created_at", "mod", 100000, 0, 0);
    Eq("created_at: all writes go to the newest shard", [time.write[7], sum(time.write.slice(0, 7))], [1, 0]);
    Yes("created_at: reads lean to the newest shard too", time.read[7] > 0.6);
    // moving keys when a shard is added
    const mod = movedOnAdd(4, "mod");
    const ring = movedOnAdd(4, "consistent");
    Near("mod placement: going from 4 to 5 shards moves about 80% of the keys", mod, 0.8, 0.03);
    Near("consistent hashing: going from 4 to 5 shards moves about 1/5 of the keys", ring, 0.2, 0.06);
    let brute = 0;
    for (let k = 0; k < 20000; k++) if (shardOfMod(k, 4) !== shardOfMod(k, 5)) brute++;
    Near("moved keys under mod, by brute force", mod, brute / 20000, 1e-9);
    Yes("consistent hashing moves far fewer keys than mod", ring < mod / 2);
    // the engine uses it
    const mkSh = (key: string, shards: number) => mk([["client", "client", 0, 0, { rps: 6000, readPct: 50, dist: "uniform" }], ["lb", "lb", 0, 0, { instances: 2 }], ["app", "app", 0, 0, { instances: 12 }], ["sh", "shard", 0, 0, { shards, key }]], [["client", "lb"], ["lb", "app"], ["app", "sh"]]);
    const good = simulate(mkSh("user_id", 4));
    const bad = simulate(mkSh("country", 4));
    Yes("engine: user_id spreads load evenly", good.shardImbalance < 1.05 && good.errorRate < 0.01, `${good.shardImbalance} ${good.errorRate}`);
    Yes("engine: country key makes a hot shard and errors", bad.shardImbalance > 1.7 && bad.errorRate > 0.05, `${bad.shardImbalance} ${bad.errorRate}`);
    Yes("engine: created_at overloads the newest shard", simulate(mkSh("created_at", 4)).errorRate > 0.05);
}

// ---------- retry storms ----------
{
    const ext = (c0: number, retries: number, backoff: boolean, breaker = false, slow = 20) => extModel(c0, KINDS.external.cap, KINDS.external.baseMs, slow, { timeoutMs: 1000, retries, backoff, breaker });
    // with almost no load, one attempt fails when the service time exceeds the timeout: P = e^(-T/s)
    const p = Math.exp(-1000 / (120 * 20));
    const e = ext(0.001, 3, false);
    Near("attempt failure probability for a slow API: e^(−timeout / mean time)", e.p, p, 1e-4);
    Near("amplification = 1 + p + p² + p³ for 3 retries", e.amp, 1 + p + p * p + p ** 3, 1e-3);
    Near("with backoff the peak extra load is spread over 4 times longer", ext(0.001, 3, true).amp, 1 + (1 + p + p * p + p ** 3 - 1) / 4, 1e-3);
    Yes("backoff lowers the peak amplification", ext(0.001, 3, true).amp < ext(0.001, 3, false).amp);
    Yes("no retries: amplification 1", ext(0.001, 0, false).amp === 1);
    Near("a healthy API almost never fails an attempt", ext(1, 3, false, false, 1).p, Math.exp(-1000 / 120), 1e-3);
    Yes("more retries, more load on the struggling service", ext(1, 5, false).lambdaE > ext(1, 1, false).lambdaE);
    Yes("retries make an overloaded service worse (load > the calls made)", ext(8, 3, false).lambdaE > 8 * 1.5);
    const open = ext(1, 3, false, true);
    Eq("a circuit breaker opens when more than half the attempts fail", open.open, true);
    Near("an open breaker lets only 5% probe through", open.lambdaE, 0.05, 1e-9);
    Eq("a breaker stays closed for a healthy API", ext(1, 3, false, true, 1).open, false);
    // end to end
    const mkR = (retries: number, backoff: boolean, breaker: boolean) =>
        mk([["client", "client", 0, 0, { rps: 40, readPct: 100, dist: "uniform" }], ["lb", "lb", 0, 0], ["app", "app", 0, 0, { instances: 3, retries, backoff, breaker, externalPct: 25 }], ["pay", "external", 0, 0]], [["client", "lb"], ["lb", "app"], ["app", "pay"]]);
    const slow = { slowExternal: 20 };
    const noBo = simulate(mkR(3, false, false), slow);
    const withBo = simulate(mkR(3, true, false), slow);
    Yes("end to end: retries without backoff amplify more than with backoff", noBo.retryAmplification > withBo.retryAmplification + 0.5, `${noBo.retryAmplification} ${withBo.retryAmplification}`);
    Yes("end to end: with a healthy API there is no amplification", simulate(mkR(3, false, false)).retryAmplification < 1.01);
    const br = simulate(mkR(3, false, true), slow);
    Yes("the breaker turns the slow API into fast fallbacks (no errors, degraded answers)", br.errorRate < 0.001 && br.degradedRate > 0.2, `${br.errorRate} ${br.degradedRate}`);
    Yes("without the breaker the slow API hurts the callers", noBo.errorRate > 0.1 && br.errorRate < noBo.errorRate);
    // a slow API ties up threads (Little's law again): the app's capacity falls
    const heavy = mkR(0, false, false);
    const heavySlow = change(heavy, { set: { client: { rps: 700 }, app: { externalPct: 30 } } });
    Yes("a slow dependency fills the app server's threads", simulate(heavySlow, slow).nodes["app"].util > simulate(heavySlow).nodes["app"].util * 2);
}

// ---------- cost ----------
{
    const d = mk([["client", "client", 0, 0], ["lb", "lb", 0, 0], ["app", "app", 0, 0, { instances: 3 }], ["db", "db", 0, 0, { tier: 2 }], ["r", "replica", 0, 0], ["c", "cache", 0, 0, { sizeK: 10, instances: 2 }]], [["client", "lb"], ["lb", "app"], ["app", "db"], ["db", "r"], ["app", "c"]]);
    const want = KINDS.lb.price + 3 * KINDS.app.price + KINDS.db.price * TIER_PRICE[1] + KINDS.replica.price + 2 * (KINDS.cache.price + 0.2 * 10);
    Near("cost = instances × unit price, summed", simulate(d).costMonthly, want, 1e-9);
    const s = mk([["client", "client", 0, 0], ["sh", "shard", 0, 0, { shards: 4, tier: 2 }], ["kv", "kv", 0, 0, { nodes: 5 }], ["q", "queue", 0, 0, { workers: 6 }], ["cdn", "cdn", 0, 0, { sizeK: 50 }], ["o", "objstore", 0, 0]], []);
    Near("shards, key-value nodes, queue workers, CDN", simulate(s).costMonthly, 4 * KINDS.shard.price * TIER_PRICE[1] + 5 * KINDS.kv.price + KINDS.queue.price + 6 * WORKER_PRICE + KINDS.cdn.price + 0.1 * 50 + KINDS.objstore.price, 1e-9);
    const c2 = simulate(change(d, { set: { app: { instances: 6 } } })).costMonthly;
    Near("three more app servers cost three more units", c2 - simulate(d).costMonthly, 3 * KINDS.app.price, 1e-9);
}

// ---------- caches in the engine ----------
{
    const mkC = (size: number, extra = {}) => mk([["client", "client", 0, 0, { rps: 5000, readPct: 90, keys: 100000 }], ["lb", "lb", 0, 0], ["app", "app", 0, 0, { instances: 10 }], ["c", "cache", 0, 0, { sizeK: size, ...extra }], ["db", "db", 0, 0, { tier: 2 }]], [["client", "lb"], ["lb", "app"], ["app", "c"], ["app", "db"]]);
    const small = simulate(mkC(1));
    const big = simulate(mkC(60));
    Yes("a bigger cache has a higher hit rate and a calmer database", big.cacheHit! > small.cacheHit! && big.nodes["db"].util < small.nodes["db"].util);
    Near("the engine's hit rate matches the formula (reads 4,500/s, writes 500/s, ttl 300 s, invalidate)", big.cacheHit!, cacheStats(popFor(100000, "zipf", 1), { items: 60000, eviction: "lru", ttlSec: 300, readRps: 4500, writeRps: 500, policy: "invalidate" }).hit, 1e-9);
    const cold = simulate(mkC(60), { coldCache: true });
    Eq("after a restart the cache is empty", cold.cacheHit, 0);
    Yes("a cold cache sends the whole load to the database", cold.nodes["db"].util > big.nodes["db"].util * 2);
    const co = simulate(mkC(60, { coalesce: true }), { coldCache: true });
    Yes("coalescing cuts the stampede", co.nodes["db"].util < cold.nodes["db"].util * 0.5);
    const hotKv = (cache: boolean) => mk([["client", "client", 0, 0, { rps: 20000, readPct: 95 }], ["lb", "lb", 0, 0, { instances: 2 }], ["app", "app", 0, 0, { instances: 30 }], ["kv", "kv", 0, 0, { nodes: 3 }], ...(cache ? [["c", "cache", 0, 0, { sizeK: 30 }] as [string, "cache", number, number, Record<string, never | number>]] : [])], [["client", "lb"], ["lb", "app"], ["app", "kv"], ...(cache ? ([["app", "c"]] as [string, string][]) : [])]);
    Yes("a hot key overloads one store node", simulate(hotKv(false), { hotKey: 0.5 }).errorRate > 0.05);
    Yes("a cache in front of the store absorbs the hot key", simulate(hotKv(true), { hotKey: 0.5 }).errorRate < 0.01);
    const ttlOnly = simulate(mkC(60, { writePolicy: "ttl-only", ttlSec: 3600 }));
    Yes("ttl-only: stale reads show up in the metrics", ttlOnly.staleReadRate > 0.02);
    Yes("invalidate: no stale reads to speak of", simulate(mkC(60, { writePolicy: "invalidate", ttlSec: 3600 })).staleReadRate < 0.001);
    const cdn = simulate(mk([["client", "client", 0, 0, { rps: 3000, mediaPct: 90, keys: 200000 }], ["cdn", "cdn", 0, 0, { sizeK: 100 }], ["o", "objstore", 0, 0], ["lb", "lb", 0, 0], ["app", "app", 0, 0, { instances: 2 }]], [["client", "cdn"], ["cdn", "o"], ["cdn", "lb"], ["lb", "app"]]));
    Yes("a CDN absorbs repeat requests: the origin sees fewer requests than the clients send", cdn.cdnHit! > 0.5 && cdn.nodes["o"].rps < 2700 * (1 - cdn.cdnHit! + 0.01), `${cdn.cdnHit} ${cdn.nodes["o"].rps}`);
}

// ---------- the board: rules for arrows, ordering, determinism ----------
{
    const d = mk([["client", "client", 0, 0], ["lb", "lb", 0, 0], ["app", "app", 0, 0], ["db", "db", 0, 0]], [["client", "lb"], ["lb", "app"], ["app", "db"]]);
    Yes("an arrow in the wrong direction is refused", canConnect(d, "db", "app") !== null);
    Yes("a loop is refused", canConnect(d, "app", "lb") !== null);
    Yes("a duplicate arrow is refused", canConnect(d, "client", "lb") !== null);
    Yes("a client can not point at a database", canConnect(d, "client", "db") !== null);
    const withCache = mk([["client", "client", 0, 0], ["app", "app", 0, 0], ["cache", "cache", 0, 0]], [["client", "app"]]);
    Eq("a sensible arrow is allowed", canConnect(withCache, "app", "cache"), null);
    Yes("connect() ignores a refused arrow", connect(d, "db", "app").edges.length === d.edges.length);
    Eq("topological order starts at the client", topo(d).map((n) => n.id), ["client", "lb", "app", "db"]);
    const r1 = JSON.stringify(simulate(missions[10].solution, { hotKey: 0.3, spike: 3 }));
    const r2 = JSON.stringify(simulate(missions[10].solution, { hotKey: 0.3, spike: 3 }));
    Eq("the simulator is deterministic", r1 === r2, true);
    const un = simulate(mk([["client", "client", 0, 0, { rps: 1000 }], ["app", "app", 0, 0, { instances: 5 }]], [["client", "app"]]));
    Yes("5 instances without a balancer: only one is used", un.nodes["app"].util > 1 && un.problems.length === 1);
    Yes("an app server with no database does not persist writes", !un.persisted);
    Eq("no client: nothing works", simulate(mk([["app", "app", 0, 0]], [])).throughputRps, 0);
    const lim = simulate(mk([["client", "client", 0, 0, { rps: 5000, dist: "uniform" }], ["lb", "lb", 0, 0], ["lim", "limiter", 0, 0, { limit: 1000 }], ["app", "app", 0, 0, { instances: 3 }]], [["client", "lb"], ["lb", "lim"], ["lim", "app"]]));
    Near("a rate limiter lets exactly its limit through", lim.throughputRps, 1000, 1);
    Near("and rejects the rest (429), which is not an error", lim.rejectedRate, 0.8, 1e-9);
    Yes("rejections are not counted as errors", lim.errorRate < 1e-9);
    const sess = (mem: boolean) => simulate(mk([["client", "client", 0, 0, { rps: 500 }], ["lb", "lb", 0, 0], ["app", "app", 0, 0, { instances: 4, sessions: mem ? "memory" : "shared" }]], [["client", "lb"], ["lb", "app"]]));
    Near("sessions in memory behind a balancer: 3 of 4 requests land on another server", sess(true).sessionLoss, 0.75, 1e-9);
    Eq("shared sessions: no loss", sess(false).sessionLoss, 0);
    const conn = (pool: number) => simulate(mk([["client", "client", 0, 0, { rps: 1000 }], ["lb", "lb", 0, 0], ["app", "app", 0, 0, { instances: 6, poolSize: pool }], ["db", "db", 0, 0]], [["client", "lb"], ["lb", "app"], ["app", "db"]]));
    Near("6 servers × 50 connections against a limit of 200 refuses 1 − 200/300", conn(50).connRefusal, 1 - 200 / 300, 1e-9);
    Eq("6 × 10 connections fit", conn(10).connRefusal, 0);
}

// ---------- back-of-the-envelope ----------
{
    Near("100M a month is about 38.6 per second", qpsFromPerMonth(100e6), 38.58, 0.01);
    Near("storage: 100M × 12 × 500 B = 600 GB", storageGbPerYear(100e6, 500), 600, 1e-9);
    Near("bandwidth: 3,858 req/s × 500 B = 15.4 Mbps", bandwidthMbps(3858, 500), 15.432, 1e-3);
    Eq("within 20%", [withinTolerance(110, 100), withinTolerance(121, 100), withinTolerance(79, 100), withinTolerance(81, 100)], [true, false, false, true]);
    Eq("a guess of NaN or infinity is never right", [withinTolerance(NaN, 5), withinTolerance(Infinity, 5)], [false, false]);
    Eq("typed numbers", [parseGuess("3,900"), parseGuess("3.9k"), parseGuess("1.5M"), parseGuess("600 GB"), parseGuess("abc"), parseGuess(" 12 ")], [3900, 3900, 1500000, 600, NaN, 12]);
    const url = missions.find((m) => m.id === "url-shortener")!;
    const truth = url.estimate!.items.map((i) => String(i.truth));
    Eq("the exact answers pass the estimate", estimateScore(url.estimate!, truth).count, url.estimate!.items.length);
    Eq("an answer 10 times too high fails", estimateScore(url.estimate!, truth.map((t) => String(Number(t) * 10))).count, 0);
    Eq("answers 15% off still pass", estimateScore(url.estimate!, truth.map((t) => String(Number(t) * 1.15))).count, url.estimate!.items.length);
    // interview score
    const best = interviewScore({ clarified: url.clarify!.map((c) => c.best), clarify: url.clarify!, estimate: url.estimate!, guesses: truth, goalsMet: 3, goalsTotal: 3, costOk: true });
    Eq("a perfect interview scores 100", [best.total, best.grade], [100, "Strong hire"]);
    const worst = interviewScore({ clarified: [null, null, null], clarify: url.clarify!, estimate: url.estimate!, guesses: ["", "", "", ""], goalsMet: 0, goalsTotal: 3, costOk: false });
    Eq("an empty interview scores 0", worst.total, 0);
    const mid = interviewScore({ clarified: [0, 0, 1], clarify: url.clarify!, estimate: url.estimate!, guesses: truth.map((t, i) => (i < 2 ? t : "1")), goalsMet: 2, goalsTotal: 3, costOk: true });
    Near("partial credit: 2 of 3 questions, 2 of 4 estimates, 2 of 3 goals, no cost bonus", mid.total, Math.round((20 * 2) / 3 + 10 + (50 * 2) / 3), 0.5);
}

// ---------- every mission ----------
{
    const ids = new Set<string>();
    let wrongCount = 0;
    let goalCount = 0;
    const goalsOk = (m: Mission, d: Mission["solution"]) => m.goals.every((g) => g.test(simulate(d, g.scn ?? {})));
    for (const m of missions) {
        Yes(`${m.id}: unique id`, !ids.has(m.id));
        ids.add(m.id);
        Yes(`${m.id}: world is valid`, m.world >= 0 && m.world < WORLDS.length);
        Yes(`${m.id}: solved by its stored design`, goalsOk(m, m.solution), m.goals.map((g) => (g.test(simulate(m.solution, g.scn ?? {})) ? "ok" : "no: " + g.text)).join("; "));
        Yes(`${m.id}: not solved by the starting design`, !goalsOk(m, m.start));
        Yes(`${m.id}: the stored design has no board problems`, simulate(m.solution).problems.length === 0, simulate(m.solution).problems.join(" "));
        Eq(`${m.id}: quiz has 3 distinct options`, new Set(m.quiz.options).size, 3);
        Yes(`${m.id}: quiz answer is valid`, Number.isInteger(m.quiz.answer) && m.quiz.answer >= 0 && m.quiz.answer < 3);
        Yes(`${m.id}: has story, goal, hint and learned text`, [m.story, m.goal, m.hint, m.learned].every((t) => t.length > 20));
        Yes(`${m.id}: at least one wrong design`, m.wrong.length >= 1);
        Yes(`${m.id}: cost of the solution is within its par`, simulate(m.solution).costMonthly <= m.parCost, `${simulate(m.solution).costMonthly} > ${m.parCost}`);
        Yes(`${m.id}: every arrow in every design is allowed`, [m.start, m.solution, ...m.wrong.map((w) => w.design)].every((d) => d.edges.every((e) => { const ok = d.edges.filter((x) => x !== e); return canConnect({ nodes: d.nodes, edges: ok }, e.from, e.to) === null; })));
        for (const w of m.wrong) {
            wrongCount++;
            Yes(`${m.id}: wrong design rejected: ${w.name}`, !goalsOk(m, w.design));
        }
        goalCount += m.goals.length;
        if (m.capstone) {
            Yes(`${m.id}: capstone has an estimate and interview questions`, !!m.estimate && m.estimate.items.length >= 2 && (m.clarify?.length ?? 0) === 3);
            for (const c of m.clarify ?? []) Yes(`${m.id}: interview question has a valid best answer`, c.best >= 0 && c.best < c.options.length && new Set(c.options).size === c.options.length);
            for (const it of m.estimate?.items ?? []) Yes(`${m.id}: estimate "${it.label}" has a positive answer`, it.truth > 0);
        }
    }
    // more wrong designs, written as (design, scenario, what must be bad)
    const web = (rps: number, readPct: number, apps: number, extra: [string, "db" | "replica" | "cache" | "queue" | "shard" | "kv" | "limiter" | "external" | "region" | "lb", Record<string, number | string | boolean>][] = [], edges: [string, string][] = [], appSet = {}, clientSet = {}) =>
        mk([["client", "client", 0, 0, { rps, readPct, dist: "uniform", ...clientSet }], ["lb", "lb", 0, 0, { instances: 3 }], ["app", "app", 0, 0, { instances: apps, ...appSet }], ...extra.map(([id, k, s]) => [id, k, 0, 0, s] as [string, "db", number, number, Record<string, number | string | boolean>])], [["client", "lb"], ["lb", "app"], ...edges]);
    const extras: { name: string; design: ReturnType<typeof web>; scn?: Parameters<typeof simulate>[1]; bad: (r: ReturnType<typeof simulate>) => boolean }[] = [
        { name: "a single database for 50,000 reads per second", design: web(50000, 100, 80, [["db", "db", { tier: 4 }]], [["app", "db"]]), bad: (r) => r.errorRate > 0.01 },
        { name: "a single database tier 1 for 6,000 reads per second", design: web(6000, 100, 10, [["db", "db", {}]], [["app", "db"]]), bad: (r) => r.errorRate > 0.01 },
        { name: "a cache too small for the hot set (500 items of 1 million)", design: web(5000, 95, 10, [["db", "db", { tier: 2 }], ["c", "cache", { sizeK: 1 }]], [["app", "db"], ["app", "c"]]), bad: (r) => (r.cacheHit ?? 0) < 0.4 },
        { name: "an async replica far away with strong read-your-writes needed", design: rep({ region: "B", rywPct: 30 }), bad: (r) => r.rywViolationRate > 0.001 },
        { name: "no queue for a 10x spike of writes", design: web(250, 0, 4, [["db", "db", {}]], [["app", "db"]]), scn: { spike: 10 }, bad: (r) => r.errorRate > 0.01 },
        { name: "shard key on country with one huge country", design: web(6000, 50, 12, [["sh", "shard", { shards: 4, key: "country" }]], [["app", "sh"]]), bad: (r) => r.shardImbalance > 1.3 },
        { name: "shard key on creation time", design: web(6000, 50, 12, [["sh", "shard", { shards: 8, key: "created_at" }]], [["app", "sh"]]), bad: (r) => r.errorRate > 0.01 },
        { name: "a single region for 99.99%", design: missions.find((m) => m.id === "nines")!.solution, bad: (r) => r.availability < 0.9999 },
        { name: "retries without backoff to a slow API", design: web(40, 100, 3, [["pay", "external", {}]], [["app", "pay"]], { retries: 3, externalPct: 25 }), scn: { slowExternal: 20 }, bad: (r) => r.retryAmplification >= 1.6 },
        { name: "a slow API with no breaker and no queue", design: web(1500, 90, 4, [["pay", "external", {}]], [["app", "pay"]], { retries: 2, externalPct: 20 }), scn: { slowExternal: 20 }, bad: (r) => r.errorRate > 0.05 },
        { name: "database with no replica when the primary fails", design: web(500, 90, 2, [["db", "db", {}]], [["app", "db"]]), scn: { dbFail: true }, bad: (r) => r.errorRate > 0.5 && r.outageSec > 60 },
        { name: "an async replica when the primary fails", design: rep({ mode: "async" }), scn: { dbFail: true }, bad: (r) => r.dataLossWrites > 0 },
        { name: "app servers without a load balancer", design: mk([["client", "client", 0, 0, { rps: 1800 }], ["app", "app", 0, 0, { instances: 3 }]], [["client", "app"]]), bad: (r) => r.errorRate > 0.2 },
        { name: "no rate limiter during a flood", design: web(800, 90, 3, [["db", "db", {}]], [["app", "db"]]), scn: { spike: 10 }, bad: (r) => r.errorRate > 0.01 },
        { name: "no coalescing on a cold cache", design: web(6000, 95, 8, [["db", "db", {}], ["c", "cache", { sizeK: 100 }]], [["app", "db"], ["app", "c"]]), scn: { coldCache: true }, bad: (r) => r.errorRate > 0.01 },
        { name: "a hot key on a plain key-value store", design: web(20000, 95, 30, [["kv", "kv", { nodes: 3 }]], [["app", "kv"]]), scn: { hotKey: 0.5 }, bad: (r) => r.errorRate > 0.01 },
        { name: "fan-out on read for 200 followers", design: web(1200, 95, 6, [["kv", "kv", { nodes: 8 }]], [["app", "kv"]], { fanout: "read" }, { fanFactor: 200 }), bad: (r) => r.errorRate > 0.01 },
        { name: "far too many connections for the database", design: web(1000, 90, 10, [["db", "db", {}]], [["app", "db"]], { poolSize: 50 }), bad: (r) => r.connRefusal > 0 },
        { name: "replicas for a write-heavy load", design: web(3500, 40, 6, [["db", "db", {}], ["r1", "replica", {}], ["r2", "replica", {}]], [["app", "db"], ["db", "r1"], ["db", "r2"]]), bad: (r) => r.errorRate > 0.01 },
        { name: "everything in one region when the region fails", design: missions.find((m) => m.id === "multi-region")!.start, scn: { regionDown: "A" }, bad: (r) => r.errorRate > 0.99 },
    ];
    for (const x of extras) {
        wrongCount++;
        Yes(`wrong design is bad: ${x.name}`, x.bad(simulate(x.design, x.scn ?? {})), JSON.stringify({ err: simulate(x.design, x.scn ?? {}).errorRate }));
    }
    Yes("at least 40 wrong designs are rejected", wrongCount >= 40, `${wrongCount}`);
    Yes("about 30 missions in 7 worlds", missions.length >= 30 && WORLDS.length === 7, `${missions.length}`);
    Yes("every world has missions", WORLDS.every((_, w) => missions.some((m) => m.world === w)));
    Yes("missions are in world order", missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world));
    Yes("each capstone is in the last world", missions.filter((m) => m.capstone).every((m) => m.world === 6));
    // per-world counts and totals for the summary line
    (globalThis as unknown as { __summary: string }).__summary = `${missions.length} missions in ${WORLDS.length} worlds are solvable by their stored design and none is solved at the start, ${wrongCount} wrong designs rejected (${goalCount} goals), ${checks} numeric checks`;
}

for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
if (failed) {
    console.log(`${failed} checks failed`);
    process.exit(1);
}
console.log(`all good: ${(globalThis as unknown as { __summary: string }).__summary}; queueing matches textbook formulas and a seeded event simulation, Little's law holds, availability maths and the nines table are exact, LRU hit rate matches brute force`);
