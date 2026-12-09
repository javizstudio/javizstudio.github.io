// Spreading keys over shards: shares per shard for each shard key, and how many keys move when a shard is added.

import { COUNTRY_SHARES, TIME_KEY_RECENT } from "./config";

export type ShardKey = "user_id" | "country" | "created_at";

/** A small deterministic 32-bit integer hash. */
export function hash32(x: number): number {
    let h = (x ^ 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
}

/** A hash ring with virtual nodes. */
export class Ring {
    private points: { at: number; shard: number }[] = [];
    constructor(shards: number, vnodes = 128) {
        for (let s = 0; s < shards; s++) for (let v = 0; v < vnodes; v++) this.points.push({ at: hash32(s * 100003 + v * 7919 + 17), shard: s });
        this.points.sort((a, b) => a.at - b.at);
    }
    shardOf(key: number): number {
        const h = hash32(key + 1_000_003);
        let lo = 0;
        let hi = this.points.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (this.points[mid].at < h) lo = mid + 1;
            else hi = mid;
        }
        return this.points[lo % this.points.length].shard;
    }
}

export const shardOfMod = (key: number, shards: number) => hash32(key) % shards;

export type Shares = { read: number[]; write: number[] };

const memo = new Map<string, Shares>();

/**
 * Share of reads and of writes that land on each shard.
 * user_id: keys are hashed, but popular keys still make their shard busy (zipf). country: a few countries hold most users.
 * created_at: every new write goes to the newest shard, and most reads want recent data.
 */
export function shardShares(shards: number, key: ShardKey, hashing: "mod" | "consistent", keys: number, skew: number, hot: number): Shares {
    const id = `${shards}|${key}|${hashing}|${keys}|${skew}|${hot}`;
    const m = memo.get(id);
    if (m) return m;
    const n = Math.max(1, shards);
    let read = new Array<number>(n).fill(0);
    let write = new Array<number>(n).fill(0);
    if (n === 1) {
        read = [1];
        write = [1];
    } else if (key === "created_at") {
        write[n - 1] = 1;
        for (let i = 0; i < n; i++) read[i] = (1 - TIME_KEY_RECENT) / n + (i === n - 1 ? TIME_KEY_RECENT : 0);
    } else {
        const ring = hashing === "consistent" ? new Ring(n) : null;
        const place = (k: number) => (ring ? ring.shardOf(k) : shardOfMod(k, n));
        if (key === "country") {
            COUNTRY_SHARES.forEach((sh, i) => (read[place(i + 5000)] += sh));
            const z = read.reduce((a, b) => a + b, 0);
            read = read.map((v) => v / z);
            write = read.slice();
        } else {
            let z = 0;
            const w = new Float64Array(keys);
            for (let k = 0; k < keys; k++) z += w[k] = skew === 0 ? 1 : Math.pow(k + 1, -skew);
            for (let k = 0; k < keys; k++) read[place(k)] += (w[k] / z) * (1 - hot);
            read[place(0)] += hot;
            write = read.slice();
        }
    }
    const out = { read, write };
    if (memo.size > 100) memo.clear();
    memo.set(id, out);
    return out;
}

/** Fraction of keys that change shard when one shard is added (brute force over sample keys). */
export function movedOnAdd(shards: number, hashing: "mod" | "consistent", sample = 20000): number {
    let moved = 0;
    if (hashing === "mod") for (let k = 0; k < sample; k++) if (shardOfMod(k, shards) !== shardOfMod(k, shards + 1)) moved++;
    if (hashing === "consistent") {
        const a = new Ring(shards);
        const b = new Ring(shards + 1);
        for (let k = 0; k < sample; k++) if (a.shardOf(k) !== b.shardOf(k)) moved++;
    }
    return moved / sample;
}
