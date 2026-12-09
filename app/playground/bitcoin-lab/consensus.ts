// Consensus: the attacker's catch-up probability (whitepaper section 11), a block tree with most-work-wins,
// difficulty simulation, node validation of blocks, and a payment channel.
// Checked against: Bitcoin whitepaper https://bitcoin.org/bitcoin.pdf (section 11, Calculations: the Poisson sum and the tables for q = 0.1 and q = 0.3)
//   Developer guide, block chain (forks, 51% attack, coinbase maturity) https://developer.bitcoin.org/devguide/block_chain.html
//   Lightning whitepaper (payment channels) https://lightning.network/lightning-network-paper.pdf
// SIMPLIFICATIONS: block "work" in the fork lab is a plain number, networks have no delay except what the lab shows,
// and the payment channel keeps balances only (no signatures, no timelocks).

import { seeded } from "../crypto-lab/bytes";
import { type Header, TARGET_TIMESPAN, adjustTarget, bitsToTarget, expectedHashes, fromDisplay, headerHash, merkleRoot, meetsTarget, mine, serializeHeader, subsidy, targetToBits, toyBits, toyTarget } from "./chain";
import { Ledger, type Tx, txid } from "./utxo";

// ---------- Nakamoto's catch-up probability ----------
/**
 * The chance that an attacker with a share q of the hash power ever catches up from z blocks behind.
 * P = 1 − Σ_{k=0..z} (λ^k e^−λ / k!) · (1 − (q/p)^(z−k)),  λ = z·q/p,  p = 1 − q.
 */
export function catchUpProbability(q: number, z: number): number {
    const p = 1 - q;
    if (q >= p) return 1;
    const lambda = (z * q) / p;
    let sum = 1;
    let poisson = Math.exp(-lambda);
    for (let k = 0; k <= z; k++) {
        if (k > 0) poisson *= lambda / k;
        sum -= poisson * (1 - Math.pow(q / p, z - k));
    }
    return Math.max(0, sum);
}

/**
 * The exact version (Rosenfeld, 2012): the attacker's blocks while the honest chain finds z blocks follow a negative binomial,
 * not a Poisson distribution. The whitepaper's Poisson sum is an approximation of this.
 * P = 1 − Σ_{k=0..z−1} C(k+z−1, k) p^z q^k · (1 − (q/p)^(z−k))
 */
export function catchUpProbabilityExact(q: number, z: number): number {
    const p = 1 - q;
    if (q >= p) return 1;
    if (z === 0) return 1;
    let sum = 1;
    let coef = Math.pow(p, z); // k = 0: C(z-1, 0) p^z
    for (let k = 0; k < z; k++) {
        if (k > 0) coef *= ((k + z - 1) / k) * q;
        sum -= coef * (1 - Math.pow(q / p, z - k));
    }
    return Math.max(0, sum);
}

/** The smallest number of confirmations z with an attacker success below `limit`. null when the attacker has half or more. */
export function confirmationsNeeded(q: number, limit = 0.001): number | null {
    if (q >= 0.5) return null;
    for (let z = 0; z < 10000; z++) if (catchUpProbability(q, z) < limit) return z;
    return null;
}

/** Monte Carlo: the honest chain finds z blocks, the attacker mines in secret, then it is a race. */
export function simulateCatchUp(q: number, z: number, trials: number, seed = 1): number {
    const rnd = seeded(seed);
    let wins = 0;
    for (let t = 0; t < trials; t++) {
        let honest = 0;
        let attacker = 0;
        while (honest < z) {
            if (rnd() < q) attacker++;
            else honest++;
        }
        let deficit = z - attacker;
        let guard = 0;
        while (deficit > 0 && deficit < 60 && guard++ < 100000) deficit += rnd() < q ? -1 : 1;
        if (deficit <= 0) wins++;
    }
    return wins / trials;
}

// ---------- A tree of blocks: the most cumulative work wins ----------
export type TreeBlock = { id: number; parent: number | null; miner: string; work: number; height: number; cumWork: number; order: number };

export class BlockTree {
    blocks: TreeBlock[] = [];

    constructor(genesisWork = 1) {
        this.blocks.push({ id: 0, parent: null, miner: "genesis", work: genesisWork, height: 0, cumWork: genesisWork, order: 0 });
    }

    add(parent: number, miner: string, work = 1): TreeBlock {
        const p = this.blocks[parent];
        if (!p) throw new Error("Unknown parent block");
        const b: TreeBlock = { id: this.blocks.length, parent, miner, work, height: p.height + 1, cumWork: p.cumWork + work, order: this.blocks.length };
        this.blocks.push(b);
        return b;
    }

    /** The chain tip: most cumulative work. A tie goes to the block seen first. */
    tip(): TreeBlock {
        return this.blocks.reduce((best, b) => (b.cumWork > best.cumWork ? b : best), this.blocks[0]);
    }

    /** Ids from the genesis block to the tip. */
    mainChain(): number[] {
        const ids: number[] = [];
        for (let b: TreeBlock | undefined = this.tip(); b; b = b.parent === null ? undefined : this.blocks[b.parent]) ids.unshift(b.id);
        return ids;
    }

    /** Blocks that are not on the main chain (stale blocks, often called orphans). */
    stale(): number[] {
        const main = new Set(this.mainChain());
        return this.blocks.filter((b) => !main.has(b.id)).map((b) => b.id);
    }

    /** Blocks nobody built on yet. */
    leaves(): TreeBlock[] {
        const parents = new Set(this.blocks.map((b) => b.parent));
        return this.blocks.filter((b) => !parents.has(b.id));
    }

    /** A fork is settled when the best tip has strictly more work than every other branch. */
    settled(): boolean {
        const tip = this.tip();
        return this.leaves().every((l) => l.id === tip.id || l.cumWork < tip.cumWork);
    }

    forkHeights(): number[] {
        const count = new Map<number, number>();
        for (const b of this.blocks) count.set(b.height, (count.get(b.height) ?? 0) + 1);
        return [...count].filter(([, n]) => n > 1).map(([h]) => h);
    }
}

/** Which of several candidate chains do nodes follow? The one with the most total work, not the most blocks. */
export function heaviestChain(chains: { id: string; blockWork: number[] }[]): string {
    let best = chains[0];
    let bestWork = -1;
    for (const c of chains) {
        const w = c.blockWork.reduce((s, x) => s + x, 0);
        if (w > bestWork) {
            bestWork = w;
            best = c;
        }
    }
    return best.id;
}

/** Work for a toy difficulty in zero bits: about 2^bits hashes. */
export const toyWork = (zeroBits: number): number => expectedHashes(toyTarget(zeroBits));

// ---------- Difficulty over time ----------
export type PeriodResult = { period: number; hashrate: number; difficulty: number; avgBlockMinutes: number; daysTaken: number };

/**
 * Simulate periods of 2016 blocks. Hash rate and difficulty are relative: 1 means "exactly right for ten-minute blocks".
 * `changes` maps a period number to a new hash rate. The measured time is clamped and the target moves like the real rule.
 */
export function simulateDifficulty(periods: number, changes: Record<number, number>): PeriodResult[] {
    let hashrate = 1;
    let target = bitsToTarget(0x1c0ffff0);
    const base = Number(target);
    const out: PeriodResult[] = [];
    for (let p = 0; p < periods; p++) {
        if (changes[p] !== undefined) hashrate = changes[p];
        const diff = base / Number(target);
        const seconds = (TARGET_TIMESPAN * diff) / hashrate; // time to find 2016 blocks
        out.push({ period: p + 1, hashrate, difficulty: diff, avgBlockMinutes: seconds / 2016 / 60, daysTaken: seconds / 86400 });
        target = bitsToTargetRounded(adjustTarget(target, seconds));
    }
    return out;
}
const bitsToTargetRounded = (t: bigint): bigint => bitsToTarget(targetToBits(t));

// ---------- Nodes validate blocks ----------
export type Block = { header: Header; txs: Tx[]; height: number };
export type Violation = "prev-mismatch" | "proof-of-work" | "merkle-root" | "no-coinbase" | "coinbase-too-big" | "bad-transaction" | "empty-block";

/**
 * What a full node checks (a short list, in the order a node would do them).
 * `ledger` is the state before this block. `zeroBits` is the toy difficulty.
 */
export function validateBlock(block: Block, prevHash: string, ledger: Ledger, zeroBits: number): { ok: boolean; violations: Violation[]; details: string[] } {
    const violations: Violation[] = [];
    const details: string[] = [];
    const add = (v: Violation, d: string) => {
        violations.push(v);
        details.push(d);
    };
    if (block.txs.length === 0) {
        add("empty-block", "A block needs at least a coinbase transaction.");
        return { ok: false, violations, details };
    }
    if (block.header.prev !== prevHash) add("prev-mismatch", "The block does not point at the block the node follows.");
    if (!meetsTarget(headerHash(block.header), bitsToTarget(toyBits(zeroBits)))) add("proof-of-work", "The header hash is above the target. No valid proof of work.");
    const root = merkleRoot(block.txs.map((t) => fromDisplay(txid(t))));
    if (block.header.merkle !== bytesToDisplay(root)) add("merkle-root", "The Merkle root in the header does not match the transactions.");
    const cb = block.txs[0];
    if (cb.coinbaseHeight === undefined) {
        add("no-coinbase", "The first transaction must be the coinbase.");
    } else {
        const l = ledger.clone();
        let fees = 0;
        let bad = false;
        for (const t of block.txs.slice(1)) {
            const v = l.apply(t);
            if (!v.ok) {
                add("bad-transaction", `A transaction is invalid: ${v.message}`);
                bad = true;
                break;
            }
            fees += v.fee;
        }
        const paid = cb.outs.reduce((s, o) => s + o.value, 0);
        if (!bad && paid > subsidy(block.height) + fees) add("coinbase-too-big", `The coinbase pays ${paid.toLocaleString("en-US")} but the most allowed is ${(subsidy(block.height) + fees).toLocaleString("en-US")}.`);
    }
    return { ok: violations.length === 0, violations, details };
}

const bytesToDisplay = (internal: Uint8Array): string => Array.from(internal).reverse().map((b) => b.toString(16).padStart(2, "0")).join("");

/** Find a nonce for a header at the toy difficulty. */
export function mineToy(h: Header, zeroBits: number): Header {
    const r = mine({ ...h, bits: toyBits(zeroBits) }, toyTarget(zeroBits));
    return { ...h, bits: toyBits(zeroBits), nonce: r.nonce };
}
export const headerLength = (h: Header): number => serializeHeader(h).length;

// ---------- A payment channel (the idea behind Lightning) ----------
export type Channel = { capacity: number; a: number; b: number; updates: number };
export const openChannel = (a: number, b: number): Channel => ({ capacity: a + b, a, b, updates: 0 });

/** Move money inside the channel. No block is needed. Returns null when the payer has too little. */
export function channelPay(c: Channel, from: "a" | "b", amount: number): Channel | null {
    if (!Number.isInteger(amount) || amount <= 0 || c[from] < amount) return null;
    const to = from === "a" ? "b" : "a";
    return { ...c, [from]: c[from] - amount, [to]: c[to] + amount, updates: c.updates + 1 };
}

// ---------- The fee market ----------
export type MempoolTx = { id: string; vbytes: number; fee: number };
export const feeRate = (t: MempoolTx): number => t.fee / t.vbytes;

/** The best set that fits in the block: the most total fee within the size limit (0/1 knapsack). */
export function bestBlock(pool: MempoolTx[], limit: number): { ids: string[]; fee: number } {
    const best: { fee: number; ids: string[] }[] = Array.from({ length: limit + 1 }, () => ({ fee: 0, ids: [] }));
    for (const t of pool) {
        for (let w = limit; w >= t.vbytes; w--) {
            const cand = best[w - t.vbytes].fee + t.fee;
            if (cand > best[w].fee) best[w] = { fee: cand, ids: [...best[w - t.vbytes].ids, t.id] };
        }
    }
    return best[limit];
}

/** What a miner does in a hurry: highest fee rate first, skip what no longer fits. */
export function greedyBlock(pool: MempoolTx[], limit: number): { ids: string[]; fee: number; vbytes: number } {
    const ids: string[] = [];
    let fee = 0;
    let used = 0;
    for (const t of [...pool].sort((x, y) => feeRate(y) - feeRate(x))) {
        if (used + t.vbytes <= limit) {
            ids.push(t.id);
            fee += t.fee;
            used += t.vbytes;
        }
    }
    return { ids, fee, vbytes: used };
}

// ---------- Nodes disagree without a rule ----------
/** Each node hears the two conflicting payments in an order that depends on the network. Without a rule they can disagree. */
export function nodeViews(seed: number, nodes: number, method: "none" | "leader"): ("P1" | "P2")[] {
    const rnd = seeded(seed);
    const views: ("P1" | "P2")[] = [];
    for (let i = 0; i < nodes; i++) views.push(rnd() < 0.5 ? "P1" : "P2");
    if (method === "leader") return views.map(() => views[0]);
    return views;
}
