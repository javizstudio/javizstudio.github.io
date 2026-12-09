// The fixed puzzles behind the missions: data the labs show and the mission checks use.
// Everything here is computed with the real engines (hashes, Merkle trees, the ledger), never typed in by hand.

import { fromHex, hex, utf8 } from "../crypto-lab/bytes";
import { sha256Text } from "../crypto-lab/sha256";
import { type Header, GENESIS_HASH, merkleRoot, toDisplay, toyBits } from "./chain";
import { type Block, mineToy, type MempoolTx } from "./consensus";
import { sha256d } from "./encoding";
import { type Tx, Ledger, coinbaseTx, lockOf, pay, signTx, startingLedger, txid } from "./utxo";
import { childAddress, entropyToWords, seedFromWords } from "./wallet";

// ---------- World 1 ----------
export const ORDER_SEED = 11;
export const ORDER_NODES = 5;

// ---------- World 2 ----------
export const HASH_TEXT_ORIGINAL = "Pay Bob 10 coins";
export const CHAIN_DATA = ["Genesis: Mia gets 50", "Mia pays Ann 20", "Ann pays Ben 5", "Ben pays Cy 2", "Cy pays Di 1"];
export const chainHash = (prev: string, data: string): string => hex(sha256d(utf8(prev + "|" + data)));
export const CHAIN_ZERO = "0".repeat(64);
/** Pointers of the untouched chain: block i stores the hash of block i-1. */
export const CHAIN_PREVS = ((): string[] => {
    const prevs = [CHAIN_ZERO];
    for (let i = 1; i < CHAIN_DATA.length; i++) prevs.push(chainHash(prevs[i - 1], CHAIN_DATA[i - 1]));
    return prevs;
})();

export const MERKLE_TXS = ["A: Mia pays Ann 3", "B: Ann pays Ben 1", "C: Ben pays Cy 2", "D: Cy pays Di 1", "E: Di pays Mia 4"];
export const MERKLE_NAMES = ["A", "B", "C", "D", "E"];
export const merkleLeaves = (txs: readonly string[] = MERKLE_TXS): Uint8Array[] => txs.map((t) => sha256d(utf8(t)));
export const PROOF_INDEX = 3; // transaction D

// ---------- World 3 ----------
export const SIGN_MESSAGE = "I agree to pay Bob 5 coins";
export const BECH_CANDIDATES = [
    "BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4",
    "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0",
    "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd",
    "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kemeawh",
    "tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq47Zagq",
    "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5",
    "tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sl5k7",
] as const;

// ---------- World 4 ----------
export const TX_PAYMENT_TO_BOB = 65000;
export const SCRIPT_TX_DIGEST: Uint8Array = sha256d(utf8("demo: spend Bob's coin"));

export type Scenario = { code: "overspend" | "double-spend" | "bad-signature" | "wrong-key"; title: string; story: string };
export const SCENARIOS: Scenario[] = [
    { code: "overspend", title: "Spend more than you have", story: "Alice has a 40,000 coin and tries to send Bob 50,000." },
    { code: "double-spend", title: "Spend the same coin twice", story: "Alice pays Bob with her 40,000 coin. Then she tries to pay Carol with the same coin." },
    { code: "bad-signature", title: "Forge a signature", story: "Mallory takes Alice's 40,000 coin and signs with his own key, but shows Alice's public key." },
    { code: "wrong-key", title: "Show the wrong public key", story: "Mallory takes Alice's 40,000 coin and shows his own public key and signature." },
];

/** Run a scenario on a fresh ledger with the real rules. Returns the verdict of the cheating transaction. */
export function runScenario(code: Scenario["code"]) {
    const { ledger, aliceKeys } = startingLedger();
    if (code === "overspend") return ledger.check(pay(ledger, "alice", "bob", 50000, 0, [aliceKeys[0]]));
    if (code === "double-spend") {
        ledger.apply(pay(ledger, "alice", "bob", 40000, 0, [aliceKeys[0]]));
        const again = signTx({ ins: [{ txid: aliceKeys[0].split(":")[0], vout: 0, pubkey: "", sig: "" }], outs: [{ value: 40000, lock: lockOf("carol") }] }, ["alice"]);
        return ledger.check(again);
    }
    const tx = signTx({ ins: [{ txid: aliceKeys[0].split(":")[0], vout: 0, pubkey: "", sig: "" }], outs: [{ value: 40000, lock: lockOf("mallory") }] }, ["mallory"]);
    if (code === "wrong-key") return ledger.check(tx);
    const alice = signTx({ ...tx, ins: tx.ins.map((i) => ({ ...i })) }, ["alice"]);
    return ledger.check({ ...tx, ins: tx.ins.map((i) => ({ ...i, pubkey: alice.ins[0].pubkey })) });
}

// ---------- World 5 ----------
export const HEADER_TXS = ["coinbase: 6.25 BTC to Mia", "Ann pays Ben 2", "Cy pays Di 1"];
export const headerMerkle = (): string => toDisplay(merkleRoot(merkleLeaves(HEADER_TXS)));
export const HEADER_PREV = GENESIS_HASH;
export const HEADER_BASE: Header = { version: 0x20000000, prev: HEADER_PREV, merkle: headerMerkle(), time: 1700000000, bits: toyBits(14), nonce: 0 };
export const MIN_MINE_BITS = 14;

export const COINBASE_HEIGHT = 630000;
export const COINBASE_FEES = [80000, 70000, 50000];

// ---------- World 6 ----------
export const WORK_CHAINS = [
    { id: "X", label: "Chain X", blocks: 5, bits: 12 },
    { id: "Y", label: "Chain Y", blocks: 3, bits: 16 },
] as const;
export const ATTACK_SHARE_PERCENT = 30;
export const ATTACK_TARGET = 0.001;

export type ValidationBlock = { id: string; label: string; block: Block };
const VAL_BITS = 8;
export const VALIDATION_BITS = VAL_BITS;

let cachedBlocks: { blocks: ValidationBlock[]; ledger: Ledger; prev: string } | null = null;

/** Six candidate blocks for the "be a node" mission. Exactly one is valid. */
export function validationBlocks(): { blocks: ValidationBlock[]; ledger: Ledger; prev: string } {
    if (cachedBlocks) return cachedBlocks;
    const { ledger, aliceKeys } = startingLedger();
    const height = 1;
    const subsidyNow = 5000000000;
    const spendA = pay(ledger, "alice", "bob", 25000, 500, [aliceKeys[1]]); // 30,000 in
    const spendB = pay(ledger, "alice", "carol", 20000, 300, [aliceKeys[0]]);
    const dsA = pay(ledger, "alice", "bob", 10000, 100, [aliceKeys[2]]);
    const dsB = pay(ledger, "alice", "carol", 10000, 100, [aliceKeys[2]]);
    const mk = (txs: Tx[], opts: { prev?: string; nonceFail?: boolean; merkleOf?: Tx[] } = {}): Block => {
        const root = toDisplay(merkleRoot((opts.merkleOf ?? txs).map((t) => fromHex(txid(t)).reverse())));
        const h0: Header = { version: 0x20000000, prev: opts.prev ?? GENESIS_HASH, merkle: root, time: 1700000600, bits: toyBits(VAL_BITS), nonce: 0 };
        if (opts.nonceFail) return { header: h0, txs, height };
        return { header: mineToy(h0, VAL_BITS), txs, height };
    };
    const cb = (extra: number, fees: number, who: "carol" | "mallory" = "mallory") => coinbaseTx(height, subsidyNow + fees + extra, who);
    const good = [cb(0, 500), spendA];
    const blocks: ValidationBlock[] = [
        { id: "A", label: "Block A", block: mk(good) },
        { id: "B", label: "Block B", block: mk(good, { nonceFail: true }) },
        { id: "C", label: "Block C", block: mk(good, { merkleOf: [cb(0, 500), spendB] }) },
        { id: "D", label: "Block D", block: mk([cb(1000000000, 500), spendA]) },
        { id: "E", label: "Block E", block: mk([cb(0, 200), dsA, dsB]) },
        { id: "F", label: "Block F", block: mk(good, { prev: sha256TextHex("some other chain") }) },
    ];
    cachedBlocks = { blocks, ledger, prev: GENESIS_HASH };
    return cachedBlocks;
}
const sha256TextHex = (s: string) => hex(sha256Text(s));

// ---------- World 7 ----------
export const SEED_ENTROPY = Uint8Array.from([0x4d, 0x1c, 0xa8, 0x73, 0x2e, 0x95, 0xf0, 0x06]);
export const SEED_WORDS = entropyToWords(SEED_ENTROPY);
export const SEED_SMUDGED_SLOT = 6; // the 7th word is unreadable on the paper
let seedAddress: string | null = null;
/** The first address of the demo wallet (computed on first use: it needs a slow hash and a curve multiplication). */
export const seedFirstAddress = (): string => (seedAddress ??= childAddress(seedFromWords(SEED_WORDS), 0));

export const FEE_BLOCK_LIMIT = 1000;
export const FEE_POOL: MempoolTx[] = [
    { id: "t1", vbytes: 250, fee: 5000 },
    { id: "t2", vbytes: 400, fee: 6400 },
    { id: "t3", vbytes: 150, fee: 4500 },
    { id: "t4", vbytes: 300, fee: 3000 },
    { id: "t5", vbytes: 200, fee: 5200 },
    { id: "t6", vbytes: 500, fee: 4000 },
    { id: "t7", vbytes: 120, fee: 1800 },
    { id: "t8", vbytes: 350, fee: 2100 },
    { id: "t9", vbytes: 100, fee: 900 },
    { id: "t10", vbytes: 220, fee: 1760 },
];
export const CHANNEL_OPEN = { a: 50000, b: 50000 };
export const CHANNEL_MIN_PAYMENTS = 5;

export type ScamItem = { id: string; text: string; scam: boolean };
export const SCAM_ITEMS: ScamItem[] = [
    { id: "s1", text: "\"Support\" asks you to type your seed phrase into a website to verify your wallet.", scam: true },
    { id: "s2", text: "A stranger promises guaranteed returns of 10% every week.", scam: true },
    { id: "s3", text: "A wallet app shows your seed phrase once and tells you to write it on paper and keep it offline.", scam: false },
    { id: "s4", text: "A \"doubler\" site says: send 1 coin and get 2 back.", scam: true },
    { id: "s5", text: "You run your own node and check your own transactions.", scam: false },
    { id: "s6", text: "A direct message from \"support\" says your wallet is locked and sends a link to unlock it.", scam: true },
    { id: "s7", text: "You check an address on your own screen before you send.", scam: false },
    { id: "s8", text: "Someone urgently asks you to install remote-control software so they can \"recover\" your coins.", scam: true },
];
