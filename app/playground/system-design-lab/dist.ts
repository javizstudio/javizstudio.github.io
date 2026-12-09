// Key popularity and cache hit rates.
// A "population" is a list of groups of keys that share the same probability. Ranks 1..1000 are exact, the tail is bucketed.

export type Pop = { p: Float64Array; w: Float64Array; n: number };

const cache = new Map<string, Pop>();

/** Zipf popularity with exponent s over n keys (s = 0 is uniform). hot adds extra probability to the single hottest key. */
export function zipfPop(n: number, s: number, hot = 0): Pop {
    const key = `${n}|${s}|${hot}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const ps: number[] = [];
    const ws: number[] = [];
    const exact = Math.min(n, 1000);
    for (let k = 1; k <= exact; k++) {
        ps.push(Math.pow(k, -s));
        ws.push(1);
    }
    let lo = exact + 1;
    while (lo <= n) {
        const hi = Math.min(n, Math.max(lo, Math.floor(lo * 1.02)));
        const cnt = hi - lo + 1;
        // mean of k^-s over the bucket, from the integral of x^-s on [lo-0.5, hi+0.5]
        const a = lo - 0.5;
        const b = hi + 0.5;
        const integral = s === 1 ? Math.log(b / a) : (Math.pow(b, 1 - s) - Math.pow(a, 1 - s)) / (1 - s);
        ps.push(integral / (b - a));
        ws.push(cnt);
        lo = hi + 1;
    }
    let z = 0;
    for (let i = 0; i < ps.length; i++) z += ps[i] * ws[i];
    const p = new Float64Array(ps.length);
    for (let i = 0; i < ps.length; i++) p[i] = (ps[i] / z) * (1 - hot);
    p[0] += hot;
    const pop = { p, w: Float64Array.from(ws), n };
    if (cache.size > 200) cache.clear();
    cache.set(key, pop);
    return pop;
}

export const popFor = (n: number, dist: string, skew: number, hot = 0) => zipfPop(n, dist === "uniform" ? 0 : skew, hot);

/** Probability of one key of each rank, for sampling in tests. Only valid for n <= 1000 (exact groups). */
export function rankProbs(pop: Pop): number[] {
    const out: number[] = [];
    for (let i = 0; i < pop.p.length; i++) for (let j = 0; j < pop.w[i]; j++) out.push(pop.p[i]);
    return out;
}

/** Solve f(T) = target for a non-decreasing f by doubling then bisection. */
function solve(f: (t: number) => number, target: number): number {
    let hi = 1;
    while (f(hi) < target && hi < 1e18) hi *= 2;
    let lo = 0;
    for (let i = 0; i < 80; i++) {
        const mid = (lo + hi) / 2;
        if (f(mid) < target) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}

export type Eviction = "lru" | "lfu" | "random";

/** Per-group probability that a key is in the cache, for a cache of c items. */
export function residency(pop: Pop, c: number, eviction: Eviction): Float64Array {
    const g = pop.p.length;
    const out = new Float64Array(g);
    if (c <= 0) return out;
    if (c >= pop.n) return out.fill(1);
    if (eviction === "lfu") {
        // an ideal LFU keeps the c most popular keys
        const order = Array.from({ length: g }, (_, i) => i).sort((x, y) => pop.p[y] - pop.p[x]);
        let left = c;
        for (const i of order) {
            const take = Math.min(left, pop.w[i]);
            out[i] = take / pop.w[i];
            left -= take;
            if (left <= 0) break;
        }
        return out;
    }
    if (eviction === "lru") {
        // Che approximation: key k is in the cache if it was requested within the characteristic time T
        const t = solve((x) => {
            let s = 0;
            for (let i = 0; i < g; i++) s += pop.w[i] * (1 - Math.exp(-pop.p[i] * x));
            return s;
        }, c);
        for (let i = 0; i < g; i++) out[i] = 1 - Math.exp(-pop.p[i] * t);
        return out;
    }
    // random replacement: h = pT / (1 + pT)
    const t = solve((x) => {
        let s = 0;
        for (let i = 0; i < g; i++) s += (pop.w[i] * pop.p[i] * x) / (1 + pop.p[i] * x);
        return s;
    }, c);
    for (let i = 0; i < g; i++) out[i] = (pop.p[i] * t) / (1 + pop.p[i] * t);
    return out;
}

/** Hit rate of a cache with c items, ignoring TTL and writes. */
export function hitRate(pop: Pop, c: number, eviction: Eviction = "lru"): number {
    const h = residency(pop, c, eviction);
    let s = 0;
    for (let i = 0; i < h.length; i++) s += pop.w[i] * pop.p[i] * h[i];
    return s;
}

export type CachePolicy = "invalidate" | "write-through" | "ttl-only";

/**
 * Hit rate and stale-hit rate of a cache with a TTL.
 * A key asked for r times per second is a hit with probability m/(1+m), where m is the number of hits one fill can expect
 * (r*TTL, or less when writes invalidate it). Stale hits happen only with ttl-only: a write at rate w makes the copy old.
 */
export function cacheStats(pop: Pop, o: { items: number; eviction: Eviction; ttlSec: number; readRps: number; writeRps: number; policy: CachePolicy }) {
    const h = residency(pop, o.items, o.eviction);
    const fr: number[] = [];
    const life: number[] = [];
    let live = 0;
    for (let i = 0; i < h.length; i++) {
        const wk = o.writeRps * pop.p[i];
        const winv = o.policy === "invalidate" ? wk : 0;
        life.push(winv > 1e-12 ? (1 - Math.exp(-winv * o.ttlSec)) / winv : o.ttlSec);
        const m = o.readRps * pop.p[i] * life[i];
        fr.push(m / (1 + m));
        live += pop.w[i] * fr[i];
    }
    // when everything alive within its TTL fits, the TTL alone decides. Otherwise the size limit also removes keys.
    const fits = live <= o.items;
    let hit = 0;
    let stale = 0;
    for (let i = 0; i < h.length; i++) {
        const wk = o.writeRps * pop.p[i];
        const hk = (fits ? 1 : h[i]) * fr[i];
        hit += pop.w[i] * pop.p[i] * hk;
        if (o.policy === "ttl-only") {
            const x = wk * o.ttlSec;
            const staleShare = x < 1e-9 ? x / 2 : 1 - (1 - Math.exp(-x)) / x;
            stale += pop.w[i] * pop.p[i] * hk * staleShare;
        } else if (o.policy === "invalidate") stale += pop.w[i] * pop.p[i] * hk * 0.001; // a tiny race window
    }
    return { hit, stale };
}

// ---------- seeded randomness, for tests and for anything that must be repeatable ----------
export function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Draw a key rank (0-based) from explicit probabilities. */
export function sampler(probs: number[], rnd: () => number) {
    const cum: number[] = [];
    let s = 0;
    for (const p of probs) cum.push((s += p));
    return () => {
        const u = rnd() * s;
        let lo = 0;
        let hi = cum.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (cum[mid] < u) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    };
}
