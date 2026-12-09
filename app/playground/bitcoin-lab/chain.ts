// Blocks: the 80-byte header, Merkle trees, proof of work, difficulty adjustment and the coin supply.
// Checked against: Bitcoin whitepaper https://bitcoin.org/bitcoin.pdf (sections 4, 7, 9)
//   Developer guide, block chain https://developer.bitcoin.org/devguide/block_chain.html
//   Developer reference, block headers https://developer.bitcoin.org/reference/block_chain.html
//   Bitcoin Wiki: Block hashing algorithm, Target, Difficulty, Controlled supply
//     https://en.bitcoin.it/wiki/Block_hashing_algorithm   https://en.bitcoin.it/wiki/Target   https://en.bitcoin.it/wiki/Controlled_supply
//   The genesis block (header fields and hash) https://en.bitcoin.it/wiki/Genesis_block
// Simplification: the "toy" difficulty used in the game is a count of leading zero bits, not a real network target.

import { bigFromBytes, bytesFromBig, concat, fromHex, hex } from "../crypto-lab/bytes";
import { sha256d } from "./encoding";

const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_8 = BigInt("8");
const B_256 = BigInt("256");
const B_4 = BigInt("4");

export const reverseBytes = (b: Uint8Array): Uint8Array => Uint8Array.from(b).reverse();
/** Bitcoin shows hashes as hex with the bytes reversed ("display order"). */
export const toDisplay = (internal: Uint8Array): string => hex(reverseBytes(internal));
export const fromDisplay = (h: string): Uint8Array => reverseBytes(fromHex(h));
/** The double SHA-256 of some bytes, in display order. */
export const hashDisplay = (b: Uint8Array): string => toDisplay(sha256d(b));

// ---------- Merkle trees ----------
export type MerkleLevels = Uint8Array[][];

/** All levels of the tree, leaves first. On a level with an odd number of hashes, the last one is paired with itself. */
export function merkleLevels(leaves: Uint8Array[]): MerkleLevels {
    if (leaves.length === 0) throw new Error("A block needs at least one transaction");
    const levels: MerkleLevels = [leaves];
    while (levels[levels.length - 1].length > 1) {
        const cur = levels[levels.length - 1];
        const next: Uint8Array[] = [];
        for (let i = 0; i < cur.length; i += 2) next.push(sha256d(concat(cur[i], cur[i + 1] ?? cur[i])));
        levels.push(next);
    }
    return levels;
}

export const merkleRoot = (leaves: Uint8Array[]): Uint8Array => {
    const l = merkleLevels(leaves);
    return l[l.length - 1][0];
};

export type ProofStep = { hash: Uint8Array; siblingIsLeft: boolean; level: number; index: number };

/** The hashes a light client needs to check that leaf `index` is in the tree. */
export function merkleProof(leaves: Uint8Array[], index: number): ProofStep[] {
    const levels = merkleLevels(leaves);
    const steps: ProofStep[] = [];
    let i = index;
    for (let lv = 0; lv < levels.length - 1; lv++) {
        const row = levels[lv];
        const sib = i ^ 1;
        steps.push({ hash: row[sib] ?? row[i], siblingIsLeft: sib < i, level: lv, index: sib < row.length ? sib : i });
        i >>= 1;
    }
    return steps;
}

export function verifyMerkleProof(leaf: Uint8Array, proof: readonly { hash: Uint8Array; siblingIsLeft: boolean }[], root: Uint8Array): boolean {
    let h = leaf;
    for (const s of proof) h = sha256d(s.siblingIsLeft ? concat(s.hash, h) : concat(h, s.hash));
    return h.length === root.length && h.every((b, i) => b === root[i]);
}

// ---------- The 80-byte header ----------
export type Header = {
    version: number;
    /** previous block hash, display order (64 hex) */
    prev: string;
    /** Merkle root, display order (64 hex) */
    merkle: string;
    time: number;
    /** compact target ("bits") */
    bits: number;
    nonce: number;
};

const le32 = (n: number): Uint8Array => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, n >>> 0, true);
    return b;
};

export function serializeHeader(h: Header): Uint8Array {
    return concat(le32(h.version), fromDisplay(h.prev), fromDisplay(h.merkle), le32(h.time), le32(h.bits), le32(h.nonce));
}

export const headerHash = (h: Header): string => hashDisplay(serializeHeader(h));

/** The genesis block header, from the Bitcoin Wiki. */
export const GENESIS_HEADER: Header = {
    version: 1,
    prev: "00".repeat(32),
    merkle: "4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b",
    time: 1231006505,
    bits: 0x1d00ffff,
    nonce: 2083236893,
};
export const GENESIS_HASH = "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f";
/** The genesis coinbase transaction, raw. Its double SHA-256 is the genesis Merkle root. */
export const GENESIS_COINBASE_HEX =
    "01000000010000000000000000000000000000000000000000000000000000000000000000ffffffff4d04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73ffffffff0100f2052a01000000434104678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5fac00000000";

// ---------- Targets and difficulty ----------
/** Compact "bits" to the full 256-bit target: mantissa × 256^(exponent − 3). */
export function bitsToTarget(bits: number): bigint {
    const exp = bits >>> 24;
    const mant = BigInt(bits & 0x7fffff);
    return exp <= 3 ? mant >> (B_8 * BigInt(3 - exp)) : mant << (B_8 * BigInt(exp - 3));
}

/** The full target to compact "bits" (rounding down, like Bitcoin Core's GetCompact). */
export function targetToBits(target: bigint): number {
    if (target <= B_0) return 0;
    let size = Math.ceil(target.toString(16).length / 2);
    let mant = size <= 3 ? Number(target << (B_8 * BigInt(3 - size))) : Number(target >> (B_8 * BigInt(size - 3)));
    if (mant & 0x800000) {
        mant >>= 8;
        size++;
    }
    return ((size << 24) | mant) >>> 0;
}

export const MAX_TARGET_BITS = 0x1d00ffff;
export const MAX_TARGET = bitsToTarget(MAX_TARGET_BITS);

/** Difficulty 1 means the easiest target. A target half as big is twice as hard. Returned as a number (it may lose digits for huge values). */
export function difficulty(target: bigint): number {
    // Scale first so small BigInts still give a good decimal.
    return Number((MAX_TARGET * BigInt(1000000)) / target) / 1000000;
}

/** The hash, as a number, must not be bigger than the target. */
export const hashValue = (displayHex: string): bigint => BigInt("0x" + displayHex);
export const meetsTarget = (displayHex: string, target: bigint): boolean => hashValue(displayHex) <= target;

/** Toy difficulty: the hash must start with this many zero bits. Target = 2^(256 − bits). */
export const toyTarget = (zeroBits: number): bigint => (B_1 << BigInt(256 - zeroBits)) - B_1;
export const toyBits = (zeroBits: number): number => targetToBits(toyTarget(zeroBits));

export function leadingZeroBits(displayHex: string): number {
    let n = 0;
    for (const c of displayHex) {
        const v = parseInt(c, 16);
        if (v === 0) n += 4;
        else return n + Math.clz32(v) - 28;
    }
    return n;
}

/** The expected number of hashes to find a block at a target: 2^256 / (target + 1). */
export const expectedHashes = (target: bigint): number => Number((B_1 << BigInt(256)) / (target + B_1));

export type MineResult = { found: boolean; nonce: number; hash: string; tries: number };

/** Try nonces start, start+1, … for at most maxTries. Chunked by the caller to keep a page responsive. */
export function mineChunk(h: Header, target: bigint, start: number, maxTries: number): MineResult {
    const bytes = serializeHeader({ ...h, nonce: start });
    const dv = new DataView(bytes.buffer);
    let last = "";
    for (let i = 0; i < maxTries; i++) {
        const nonce = (start + i) >>> 0;
        dv.setUint32(76, nonce, true);
        const hash = hashDisplay(bytes);
        last = hash;
        if (meetsTarget(hash, target)) return { found: true, nonce, hash, tries: i + 1 };
        if (nonce === 0xffffffff) return { found: false, nonce, hash, tries: i + 1 };
    }
    return { found: false, nonce: (start + maxTries - 1) >>> 0, hash: last, tries: maxTries };
}

/** Mine until found (for tests and small difficulties). */
export function mine(h: Header, target: bigint, start = 0, limit = 0x100000000): MineResult {
    return mineChunk(h, target, start, limit);
}

// ---------- Difficulty adjustment ----------
export const BLOCKS_PER_ADJUSTMENT = 2016;
export const TARGET_BLOCK_SECONDS = 600;
export const TARGET_TIMESPAN = BLOCKS_PER_ADJUSTMENT * TARGET_BLOCK_SECONDS; // 1,209,600 s = two weeks

/**
 * New target after 2016 blocks. The measured time is clamped to between a quarter and four times the target time.
 * newTarget = oldTarget × actualTimespan / 1,209,600, never above the easiest allowed target.
 */
export function adjustTarget(oldTarget: bigint, actualSeconds: number, limit: bigint = MAX_TARGET): bigint {
    const span = Math.min(Math.max(actualSeconds, TARGET_TIMESPAN / 4), TARGET_TIMESPAN * 4);
    const t = (oldTarget * BigInt(Math.round(span))) / BigInt(TARGET_TIMESPAN);
    return t > limit ? limit : t;
}

// ---------- Subsidy and supply (integer satoshis) ----------
export const COIN = 100000000;
export const HALVING_INTERVAL = 210000;
export const INITIAL_SUBSIDY = 50 * COIN;

export function subsidy(height: number): number {
    const halvings = Math.floor(height / HALVING_INTERVAL);
    return halvings >= 64 ? 0 : Math.floor(INITIAL_SUBSIDY / Math.pow(2, halvings)); // same as >> halvings, for halvings below 53
}

/** Total satoshis created by blocks 0 .. height (inclusive). */
export function supplyAt(height: number): number {
    let total = 0;
    let h = 0;
    for (let era = 0; h <= height; era++) {
        const s = subsidy(h);
        if (s === 0) break;
        const last = Math.min(height, (era + 1) * HALVING_INTERVAL - 1);
        total += s * (last - h + 1);
        h = last + 1;
    }
    return total;
}

/** The limit of the supply: add up every era until the subsidy rounds down to zero. */
export const MAX_SUPPLY_SATS = ((): number => {
    let total = 0;
    for (let era = 0; ; era++) {
        const s = subsidy(era * HALVING_INTERVAL);
        if (s === 0) return total;
        total += s * HALVING_INTERVAL;
    }
})();

export const formatBtc = (sats: number): string => {
    const whole = Math.floor(sats / COIN);
    const frac = String(sats % COIN).padStart(8, "0").replace(/0+$/, "");
    return whole.toLocaleString("en-US") + (frac ? "." + frac : "");
};

export { bigFromBytes, bytesFromBig, B_256, B_4 };
