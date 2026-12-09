// Bitcoin Lab missions: how Bitcoin works, from the double-spend problem to wallets and Lightning.
// This is education, not financial advice. Nothing here talks about prices, buying or selling.
//
// Checked against (primary sources, read while writing):
//   Bitcoin whitepaper, S. Nakamoto, 2008            https://bitcoin.org/bitcoin.pdf
//   Bitcoin developer guide: block chain, transactions https://developer.bitcoin.org/devguide/block_chain.html
//                                                      https://developer.bitcoin.org/devguide/transactions.html
//   Bitcoin developer reference                       https://developer.bitcoin.org/reference/
//   BIP 173 (Bech32 and SegWit addresses)             https://github.com/bitcoin/bips/blob/master/bip-0173.mediawiki
//   BIP 350 (Bech32m, Taproot addresses)              https://github.com/bitcoin/bips/blob/master/bip-0350.mediawiki
//   BIP 340 (Schnorr signatures)                      https://github.com/bitcoin/bips/blob/master/bip-0340.mediawiki
//   BIP 141 (Segregated Witness)                      https://github.com/bitcoin/bips/blob/master/bip-0141.mediawiki
//   BIP 39 (seed words; licence: MIT)                 https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki
//   BIP 32 (HD wallets)                               https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki
//   RIPEMD-160 and its test vectors                   https://homes.esat.kuleuven.be/~bosselae/ripemd160.html
//   SEC 2 (secp256k1 parameters)                      https://www.secg.org/sec2-v2.pdf
//   Bitcoin Wiki: Genesis block, Controlled supply, Target, Script, Base58Check
//                                                      https://en.bitcoin.it/wiki/Genesis_block
//   Lamport, Shostak, Pease: The Byzantine Generals Problem (1982) https://lamport.azurewebsites.net/pubs/byz.pdf
//   Poon, Dryja: The Bitcoin Lightning Network (2016)  https://lightning.network/lightning-network-paper.pdf
//
// SIMPLIFICATIONS (each one is also said in the mission text where it matters):
//   - Transactions use a plain-text format, not Bitcoin's byte format (see utxo.ts).
//   - Mining uses a "toy" difficulty of leading zero bits so a browser can do it in seconds.
//   - The seed words use a 64-word toy list, not BIP 39's 2048 words (see wallet.ts).
//   - Schnorr signatures and the fine detail of SegWit are described, not implemented.

import type { SimMission } from "../components/sim";
import { rotateQuiz } from "../python-course/kit";
import { bitsDiffer, hex, utf8 } from "../crypto-lab/bytes";
import { sha256Text } from "../crypto-lab/sha256";
import { GENESIS_HASH, expectedHashes, headerHash, merkleLevels, merkleProof, meetsTarget, subsidy, toyBits, toyTarget } from "./chain";
import { BlockTree, channelPay, bestBlock, catchUpProbability, confirmationsNeeded, heaviestChain, nodeViews, openChannel, simulateDifficulty, toyWork, validateBlock } from "./consensus";
import { base58CheckDecode, segwitDecode, sha256d } from "./encoding";
import { ATTACK_SHARE_PERCENT, ATTACK_TARGET, BECH_CANDIDATES, CHAIN_DATA, CHAIN_PREVS, CHAIN_ZERO, CHANNEL_MIN_PAYMENTS, CHANNEL_OPEN, COINBASE_FEES, COINBASE_HEIGHT, FEE_BLOCK_LIMIT, FEE_POOL, HASH_TEXT_ORIGINAL, HEADER_BASE, HEADER_PREV, MIN_MINE_BITS, ORDER_NODES, ORDER_SEED, PROOF_INDEX, SCAM_ITEMS, SCENARIOS, SCRIPT_TX_DIGEST, seedFirstAddress, SEED_SMUDGED_SLOT, SEED_WORDS, SIGN_MESSAGE, TX_PAYMENT_TO_BOB, VALIDATION_BITS, WORK_CHAINS, chainHash, headerMerkle, merkleLeaves, runScenario, validationBlocks } from "./scenes";
import { CURVE_ORDER, isValidPrivateKey, keyFromHex, publicKeyBytes } from "./secp256k1";
import { type Owner, lockOf, pubkeyOf, runP2PKH, signDigestAs, signTx, startingLedger, verifyDigestAs } from "./utxo";
import { childAddress, seedFromWords, wordsToEntropy } from "./wallet";

export type AnswerValue = string | number | boolean | string[] | number[];
export type Answer = Record<string, AnswerValue>;

export type LabKind = "copy" | "order" | "byz" | "hash" | "chain" | "merkle" | "proof" | "key" | "address" | "bech32" | "sign" | "tx" | "rejects" | "script" | "header" | "mine" | "target" | "adjust" | "supply" | "coinbase" | "work" | "fork" | "attack" | "validate" | "seed" | "fees" | "channel" | "scams";

export type Mission = SimMission & {
    hint: string;
    lab: LabKind;
    /** What the lab reports before the player does anything. It must NOT pass. */
    start: Answer;
    /** An answer that passes. */
    solution: () => Answer;
    /** Plausible wrong answers. Each must be turned away. */
    wrong: () => Answer[];
    /** null when the goal is met, otherwise a friendly sentence about what is missing. */
    check: (a: Answer) => string | null;
    /** One step of text shown when the goal is met, extra to `learned`. */
    praise?: string;
};

export const WORLDS = [
    { icon: "🤝", title: "Money and trust", summary: "Why digital cash needs a shared ledger, and who keeps it." },
    { icon: "🔐", title: "Hashes", summary: "SHA-256, hash pointers and Merkle trees: the fingerprints that hold Bitcoin together." },
    { icon: "🗝", title: "Keys and addresses", summary: "Private keys, public keys on secp256k1, addresses, checksums and signatures." },
    { icon: "🧾", title: "Transactions", summary: "Coins are unspent outputs. Build payments and see which ones the rules reject." },
    { icon: "⛏", title: "Mining", summary: "Block headers, proof of work, difficulty, halving and the 21 million limit." },
    { icon: "⛓", title: "Chain and consensus", summary: "Most work wins. Forks, confirmations, 51% attacks and what a node checks." },
    { icon: "👛", title: "Wallets and beyond", summary: "Seed words, fees, Lightning and how to avoid scams." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Curious" },
    { from: 3, icon: "🔐", title: "Hash Fan" },
    { from: 9, icon: "🗝", title: "Key Keeper" },
    { from: 15, icon: "🧾", title: "Ledger Reader" },
    { from: 19, icon: "⛏", title: "Miner" },
    { from: 25, icon: "⛓", title: "Node Operator" },
    { from: 29, icon: "👛", title: "Protocol Pro" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Bitcoin Expert" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

// ---------- helpers used by the checks ----------
const str = (a: Answer, k: string): string => (typeof a[k] === "string" ? (a[k] as string) : "");
const num = (a: Answer, k: string): number => (typeof a[k] === "number" ? (a[k] as number) : NaN);
const list = (a: Answer, k: string): string[] => (Array.isArray(a[k]) ? (a[k] as unknown[]).map(String) : []);
const sameSet = (x: string[], y: string[]) => x.length === y.length && [...x].sort().join("|") === [...y].sort().join("|");

/** True when a and b differ by exactly one inserted, deleted or changed character. */
export function oneEditApart(a: string, b: string): boolean {
    if (a === b) return false;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

const hexOf = (b: Uint8Array) => hex(b);
const firstZeroText = ((): string => {
    for (let i = 0; ; i++) if (hexOf(sha256Text(String(i))).startsWith("0")) return String(i);
})();
const lazy = <T>(f: () => T): (() => T) => {
    let v: T | undefined;
    let done = false;
    return () => {
        if (!done) {
            v = f();
            done = true;
        }
        return v as T;
    };
};
// Elliptic-curve work is kept lazy so that opening the page stays fast.
// The address of private key 1 (compressed). A well-known value; the test recomputes it from the key.
export const KEY1_ADDRESS = "1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH";
const addressKey1 = () => KEY1_ADDRESS;
const pubkeyOf3 = lazy(() => hexOf(publicKeyBytes(BigInt("3"))));
const SHA256D_ABC = hexOf(sha256d(utf8("abc"))).slice(0, 8);
const validAddresses = BECH_CANDIDATES.map((a, i) => ({ i: String(i), ok: segwitDecode(a).ok })).filter((x) => x.ok).map((x) => x.i);
const proofIds = merkleProof(merkleLeaves(), PROOF_INDEX).map((s) => `${s.level}:${s.index}`);

/** The edited chain from the "hash pointers" lab, checked from scratch. */
export function checkChain(data: string[], prevs: string[]): { edited: boolean; brokenLinks: number } {
    let broken = 0;
    for (let i = 1; i < data.length; i++) if (prevs[i] !== chainHash(prevs[i - 1], data[i - 1])) broken++;
    return { edited: data.some((d, i) => d !== CHAIN_DATA[i]), brokenLinks: broken };
}
const fixedChain = ((): { data: string[]; prevs: string[] } => {
    const data = [...CHAIN_DATA];
    data[1] = "Mia pays Ann 25";
    const prevs = [CHAIN_ZERO];
    for (let i = 1; i < data.length; i++) prevs.push(chainHash(prevs[i - 1], data[i - 1]));
    return { data, prevs };
})();

/** Build the player's transaction from the lab's answer and run it on a fresh ledger. */
export function buildAndRun(a: Answer): { ok: boolean; message: string; fee: number; paidBob: number; change: number; others: number; ins: number[] } {
    const { ledger, aliceKeys } = startingLedger();
    const idx = list(a, "ins").map(Number);
    const outs = list(a, "outs").map((s) => {
        const [who, v] = s.split(":");
        return { who: who as Owner, value: Number(v) };
    });
    if (idx.length === 0 || idx.some((i) => !aliceKeys[i])) return { ok: false, message: "Pick at least one of Alice's coins as an input.", fee: 0, paidBob: 0, change: 0, others: 0, ins: idx };
    if (outs.some((o) => !Number.isInteger(o.value) || o.value <= 0)) return { ok: false, message: "Every output needs a positive whole amount.", fee: 0, paidBob: 0, change: 0, others: 0, ins: idx };
    const tx = signTx(
        {
            ins: idx.map((i) => ({ txid: aliceKeys[i].split(":")[0], vout: Number(aliceKeys[i].split(":")[1]), pubkey: "", sig: "" })),
            outs: outs.map((o) => ({ value: o.value, lock: lockOf(o.who) })),
        },
        ["alice"],
    );
    const v = ledger.check(tx);
    const paidBob = outs.filter((o) => o.who === "bob").reduce((s, o) => s + o.value, 0);
    const change = outs.filter((o) => o.who === "alice").reduce((s, o) => s + o.value, 0);
    const others = outs.filter((o) => o.who !== "alice" && o.who !== "bob").reduce((s, o) => s + o.value, 0);
    return v.ok ? { ok: true, message: "", fee: v.fee, paidBob, change, others, ins: idx } : { ok: false, message: `The network rejects it. ${v.message}`, fee: 0, paidBob, change, others, ins: idx };
}

const FORK_LABEL = (blocks: string[]): BlockTree | null => {
    const t = new BlockTree();
    for (const b of blocks) {
        const [p, who] = b.split(":");
        const parent = Number(p);
        if (!Number.isInteger(parent) || parent < 0 || parent >= t.blocks.length || !who) return null;
        t.add(parent, who);
    }
    return t;
};
export { FORK_LABEL as buildForkTree };

export const adjustRun = (mult: number, periods: number) => simulateDifficulty(periods, { 1: mult });
export const SMUDGED_PAPER = SEED_WORDS.map((w, i) => (i === SEED_SMUDGED_SLOT ? "" : w));

// ---------- the missions ----------
// In the source the right quiz answer is always the first option. rotateQuiz() moves it around.
const basics: Mission[] = [
    // ========== World 1: money and trust ==========
    {
        id: "copy-paste",
        world: 0,
        icon: "📄",
        title: "Copy-paste money",
        story: "Digital things are easy to copy. Imagine a coin that is just a file. Alice has one coin file. A shop that cannot see other shops cannot tell if the file was already used.",
        goal: "Send Alice's one coin file to both Bob's shop and Carol's shop, and watch both accept it.",
        hint: "Press 'Send to Bob', then press 'Send to Carol'.",
        learned: "A digital coin can be copied, so the same coin can be spent twice. This is the double-spend problem. Someone has to keep track of which coins are spent.",
        quiz: { question: "What is a double spend?", options: ["Spending the same coin more than once", "Paying a fee twice", "Sending two coins at once"], answer: 0 },
        lab: "copy",
        start: { bob: false, carol: false },
        solution: () => ({ bob: true, carol: true }),
        wrong: () => [{ bob: true, carol: false }, { bob: false, carol: true }],
        check: (a) => (a.bob === true && a.carol === true ? null : "Both shops need to receive the coin file. Use both buttons."),
    },
    {
        id: "shared-ledger",
        world: 0,
        icon: "📒",
        title: "Who keeps the ledger?",
        story: "A bank solves it with one ledger: it marks the first payment and refuses the second. Bitcoin has no bank. Many computers (nodes) each keep a copy. Now Alice sends two conflicting payments, P1 to Bob and P2 to Carol, to different nodes at the same time.",
        goal: "Make all 5 nodes agree about which payment came first.",
        hint: "Without a rule, each node believes the first message it hears. Try choosing a leader that decides the order for everybody.",
        learned: "A shared ledger needs everyone to agree on ONE order of payments. A leader makes it easy but you must trust the leader. Bitcoin chooses the next leader by a contest anyone can enter (mining).",
        quiz: { question: "Why is a copy of the ledger on many computers not enough by itself?", options: ["They must also agree on the order of payments", "Each computer is too slow", "Copies cost too much"], answer: 0 },
        lab: "order",
        start: { method: "none" },
        solution: () => ({ method: "leader" }),
        wrong: () => [{ method: "none" }],
        check: (a) => {
            if (str(a, "method") !== "leader") return "The nodes still disagree. They need one shared way to decide the order.";
            const v = nodeViews(ORDER_SEED, ORDER_NODES, "leader");
            return v.every((x) => x === v[0]) ? null : "The nodes still disagree.";
        },
    },
    {
        id: "byzantine",
        world: 0,
        icon: "🏰",
        title: "The Byzantine generals",
        story: "Several generals surround a city. They must all attack together or all retreat, and they can only send messengers. Some generals are traitors who send different answers to different people. This is the Byzantine generals problem (Lamport, Shostak and Pease, 1982).",
        goal: "Set up an army with 2 traitors and enough generals in total that the loyal ones can always agree.",
        hint: "With messengers only, you need more than two thirds of the generals to be loyal: total n of at least 3 × traitors + 1.",
        learned: "With plain messages, agreement is only possible when fewer than a third are traitors (n is at least 3f + 1). Bitcoin sidesteps this with proof of work: votes cost real electricity, so you cannot fake many of them.",
        quiz: { question: "With 3 traitors, how many generals are needed so the loyal ones can always agree?", options: ["10", "6", "7"], answer: 0 },
        lab: "byz",
        start: { n: 4, f: 2 },
        solution: () => ({ n: 7, f: 2 }),
        wrong: () => [{ n: 6, f: 2 }, { n: 3, f: 1 }, { n: 5, f: 2 }],
        check: (a) => {
            const n = num(a, "n");
            const f = num(a, "f");
            if (!(f >= 2)) return "Put at least 2 traitors in the army.";
            return n >= 3 * f + 1 ? null : `With ${f} traitors, ${n} generals are not enough. Loyal generals can be tricked.`;
        },
    },

    // ========== World 2: hashes ==========
    {
        id: "fingerprint",
        world: 1,
        icon: "🔍",
        title: "A fingerprint for data",
        story: "SHA-256 turns any text into 64 hex digits, like a fingerprint. The same text always gives the same hash. A different text gives a very different hash. You cannot work backwards from a hash to the text.",
        goal: "Find a text whose SHA-256 hash starts with the digit 0.",
        hint: `About 1 text in 16 works. Try the numbers 1, 2, 3, … one by one. For example ${firstZeroText}.`,
        learned: "To get a hash with a chosen start you can only guess, again and again. That guessing is exactly what miners do, just with many more zeros.",
        quiz: { question: "How do you find a text with a hash that starts with 0?", options: ["Try many texts and check each hash", "Run the hash backwards", "Ask the hash function nicely"], answer: 0 },
        lab: "hash",
        start: { text: "" },
        solution: () => ({ text: firstZeroText }),
        wrong: () => [{ text: "hello" }, { text: "bitcoin" }],
        check: (a) => (hexOf(sha256Text(str(a, "text"))).startsWith("0") ? null : "That hash does not start with 0. Try another text."),
    },
    {
        id: "avalanche",
        world: 1,
        icon: "🌊",
        title: "Change one character",
        story: `The text is "${HASH_TEXT_ORIGINAL}". Change just one character, for example a digit. A good hash then changes completely. This is the avalanche effect.`,
        goal: "Change exactly ONE character so that at least 100 of the 256 hash bits flip.",
        hint: "Replace the 1 with another digit. On average about 128 bits flip.",
        learned: "A tiny change gives a totally different hash, about half of the bits flip. So you cannot sneak a change past a hash.",
        quiz: { question: "You change one letter of a message. About how many bits of its SHA-256 change?", options: ["About half of them (128)", "Only 1 bit", "None"], answer: 0 },
        lab: "hash",
        start: { text: HASH_TEXT_ORIGINAL },
        solution: () => ({ text: "Pay Bob 90 coins" }),
        wrong: () => [{ text: HASH_TEXT_ORIGINAL }, { text: "Pay Bob 10 coins!!" }, { text: "" }, { text: "Pay Bob 99 coins" }],
        check: (a) => {
            const t = str(a, "text");
            if (t === HASH_TEXT_ORIGINAL) return "Nothing changed yet. Change one character.";
            if (!oneEditApart(HASH_TEXT_ORIGINAL, t)) return "Change exactly one character: not two, not zero.";
            const flipped = bitsDiffer(sha256Text(HASH_TEXT_ORIGINAL), sha256Text(t));
            return flipped >= 100 ? null : `Only ${flipped} bits flipped. Try another character.`;
        },
    },
    {
        id: "sha256d",
        world: 1,
        icon: "✌",
        title: "Double SHA-256",
        story: "Bitcoin usually hashes twice: SHA256d(x) = SHA-256(SHA-256(x)). It is used for block hashes, transaction ids, Merkle trees and checksums. The first hash is fed into the second.",
        goal: "What are the first 8 hex digits of SHA256d of the text abc? Use the lab to find out.",
        hint: "Type abc in the hash lab and read the line called SHA256d (double).",
        learned: "SHA256d = SHA-256 of the SHA-256. Bitcoin uses it for block hashes, txids, Merkle trees and checksums. (It is not a different hash, just applied twice.)",
        quiz: { question: "What is SHA256d?", options: ["SHA-256 applied twice", "SHA-512 cut in half", "A hash with a secret key"], answer: 0 },
        lab: "hash",
        start: { text: "abc", answer: "" },
        solution: () => ({ text: "abc", answer: SHA256D_ABC }),
        wrong: () => [{ text: "abc", answer: hexOf(sha256Text("abc")).slice(0, 8) }, { text: "abc", answer: "00000000" }],
        check: (a) => (str(a, "answer").trim().toLowerCase() === SHA256D_ABC ? null : "Not yet. The double hash is different from the single hash."),
    },
    {
        id: "hash-pointers",
        world: 1,
        icon: "⛓",
        title: "Hash pointers: tamper-evident history",
        story: "Each block stores the hash of the block before it. This is a hash pointer. If someone edits an old block, its hash changes, and the next block's pointer no longer matches.",
        goal: "Edit the data of block 1. Then repair the chain: fix every pointer after it so all links are valid again.",
        hint: "Edit block 1's text, then press 'Re-link' on block 2, then 3, then 4.",
        learned: "Changing an old block breaks every pointer after it. To hide a change you must redo all the later blocks. In Bitcoin that also means redoing all their proof of work.",
        quiz: { question: "You edit block 1 of a 5-block chain (blocks 0 to 4). How many later blocks need a new pointer to hide it?", options: ["3 (blocks 2, 3 and 4)", "None", "Only block 4"], answer: 0 },
        lab: "chain",
        start: { data: CHAIN_DATA, prevs: CHAIN_PREVS },
        solution: () => ({ data: fixedChain.data, prevs: fixedChain.prevs }),
        wrong: () => [{ data: fixedChain.data, prevs: CHAIN_PREVS }, { data: CHAIN_DATA, prevs: fixedChain.prevs }],
        check: (a) => {
            const r = checkChain(list(a, "data"), list(a, "prevs"));
            if (!r.edited) return "Edit the text of block 1 first.";
            if (r.brokenLinks > 0) return `${r.brokenLinks} link${r.brokenLinks === 1 ? " is" : "s are"} still broken. Re-link every later block.`;
            return null;
        },
    },
    {
        id: "merkle-tree",
        world: 1,
        icon: "🌳",
        title: "A Merkle tree",
        story: "A block may hold thousands of transactions. The header holds just ONE hash for all of them: the Merkle root. Hash each transaction, then hash the hashes in pairs, again and again until one hash is left. If a level has an odd number of hashes, Bitcoin pairs the last one with itself (duplicates it).",
        goal: "Build the whole tree for the 5 transactions, down to the single root.",
        hint: "Press 'Build next level' until there is just one hash. Notice that E is paired with itself.",
        learned: "The Merkle root commits to every transaction in the block with one hash. On an odd level the last hash is duplicated. (This duplication rule once caused a bug, CVE-2012-2459, so nodes check for duplicates.)",
        quiz: { question: "A level of the tree has 3 hashes. What does Bitcoin do?", options: ["It pairs the last hash with itself", "It drops the last hash", "It adds a hash of zeros"], answer: 0 },
        lab: "merkle",
        start: { revealed: 1 },
        solution: () => ({ revealed: merkleLevels(merkleLeaves()).length }),
        wrong: () => [{ revealed: 2 }, { revealed: 3 }],
        check: (a) => (num(a, "revealed") >= merkleLevels(merkleLeaves()).length ? null : "The tree is not finished. Keep building until one hash is left."),
    },
    {
        id: "merkle-proof",
        world: 1,
        icon: "🧩",
        title: "Prove one transaction is in a block",
        story: "A phone wallet does not download whole blocks. To check that transaction D is in a block, it asks a full node for a Merkle proof: the sibling hashes along the path from D up to the root. Then it hashes its way up and compares with the root in the block header.",
        goal: "Tap the hashes the phone needs to prove that transaction D is in the block.",
        hint: "Start at D. Take its neighbour (C). Then the neighbour of the pair C+D (that is AB). Then the neighbour of the next pair (that is EE, the duplicated E).",
        learned: "A Merkle proof needs only one hash per level, so about log2(n) hashes, however big the block is. A block with 4,000 transactions needs about 12 hashes.",
        quiz: { question: "A block has 1,024 transactions. About how many hashes are in a Merkle proof?", options: ["10", "1,024", "512"], answer: 0 },
        lab: "proof",
        start: { picks: [] },
        solution: () => ({ picks: proofIds }),
        wrong: () => [{ picks: ["0:2"] }, { picks: ["0:2", "1:1", "2:1"] }, { picks: ["0:3", "1:1", "2:0"] }, { picks: [...proofIds, "0:0"] }],
        check: (a) => (sameSet(list(a, "picks"), proofIds) ? null : "Not quite. Take only the sibling of each step on the path from D to the root."),
    },

    // ========== World 3: keys and addresses ==========
    {
        id: "private-key",
        world: 2,
        icon: "🎲",
        title: "A private key is a big number",
        story: "A Bitcoin private key is just a number from 1 up to n − 1, where n is about 1.16 × 10^77 (the order of the secp256k1 curve). Anyone who knows your number can spend your coins. So it must be chosen at random from a huge range, never guessed.",
        goal: "Enter a valid private key of at least 16 hex digits. (Use the dice button for a random one.)",
        hint: "Press 🎲 to roll a random 256-bit key in your browser. Or type 16 or more hex digits, but not all zeros.",
        learned: "A private key is a random number from 1 to n − 1. Tiny keys like 1 are valid but anyone can guess them. Real keys use all 256 bits of randomness from a secure random generator.",
        quiz: { question: "What is a Bitcoin private key?", options: ["A secret random number", "A password you choose and remember", "A long account name"], answer: 0 },
        lab: "key",
        start: { key: "" },
        solution: () => ({ key: "00c0ffee00c0ffee1234567890abcdef" }),
        wrong: () => [{ key: "0" }, { key: CURVE_ORDER.toString(16) }, { key: "xyz" }, { key: "1" }, { key: "abc123" }],
        check: (a) => {
            const t = str(a, "key").trim().replace(/^0x/i, "");
            if (!t) return "Enter a key, or press the dice.";
            if (!/^[0-9a-fA-F]+$/.test(t)) return "A key is written in hex: only 0-9 and a-f.";
            const k = keyFromHex(t);
            if (!isValidPrivateKey(k)) return "A key must be at least 1 and below n. Zero and n or more are not allowed.";
            return t.replace(/^0+/, "").length >= 16 ? null : "That key is valid but tiny, so anyone could guess it. Use at least 16 hex digits.";
        },
    },
    {
        id: "public-key",
        world: 2,
        icon: "📍",
        title: "Public key = k · G",
        story: "Pick a base point G on the curve y² = x³ + 7. Adding G to itself k times gives the public key K = k·G. Going forward is fast. Going back, finding k from K, is believed to be impossible (the discrete log problem). A compressed public key is 33 bytes: 02 or 03 (is y even or odd?) and then x.",
        goal: "Type the compressed public key (66 hex digits) for private key 3.",
        hint: "Enter 3 in the key lab. Copy the line called Compressed public key.",
        learned: "K = k·G on secp256k1. The point is stored in 33 bytes (02 or 03, then x) because y can be worked out from x. Nobody can find k from K.",
        quiz: { question: "Why is a compressed public key 33 bytes?", options: ["It stores x, plus one byte for the parity of y", "It stores x and y, each 16 bytes", "It is hashed first"], answer: 0 },
        lab: "key",
        start: { key: "3", answer: "" },
        solution: () => ({ key: "3", answer: pubkeyOf3() }),
        wrong: () => [{ key: "3", answer: hexOf(publicKeyBytes(BigInt("2"))) }, { key: "3", answer: pubkeyOf3().slice(2) }, { key: "3", answer: "04" + pubkeyOf3().slice(2) }],
        check: (a) => (str(a, "answer").trim().toLowerCase() === pubkeyOf3() ? null : "Not quite. It should be 66 hex digits and start with 02 or 03."),
    },
    {
        id: "address",
        world: 2,
        icon: "📬",
        title: "From key to address",
        story: "An address is not the public key. It is a shorter hash of it: HASH160 = RIPEMD-160(SHA-256(public key)), 20 bytes. A legacy address then adds a version byte and a 4-byte checksum (the start of the SHA256d), and writes it all in Base58, a number system without confusing characters like 0, O, I and l.",
        goal: "Type the legacy (Base58Check) address for private key 1 with a compressed public key.",
        hint: "In the address lab enter key 1 and read the line called Legacy address (starts with 1).",
        learned: "address = Base58Check(version, RIPEMD-160(SHA-256(compressed public key))). Hashing hides the public key until you spend, and the checksum catches typing mistakes.",
        quiz: { question: "What does HASH160 do?", options: ["RIPEMD-160 of the SHA-256 of the public key", "Hashes the key 160 times", "Two SHA-256 rounds"], answer: 0 },
        lab: "address",
        start: { key: "1", answer: "" },
        solution: () => ({ key: "1", answer: addressKey1() }),
        wrong: () => [{ key: "1", answer: addressKey1().slice(0, -1) + "x" }, { key: "1", answer: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4" }, { key: "1", answer: "" }],
        check: (a) => (str(a, "answer").trim() === addressKey1() ? null : "That is not the address. Check for typos, it must be exact."),
    },
    {
        id: "typo",
        world: 2,
        icon: "✍",
        title: "Typos are caught",
        story: "Base58Check ends with a 4-byte checksum, so a mistyped address is almost always caught before money moves. The wallet recomputes the checksum. If it does not match, it refuses.",
        goal: "Mistype exactly ONE character of the address below (use only normal Base58 characters) and watch the checksum catch it.",
        hint: "Change one letter in the middle. The lab will tell you the checksum fails.",
        learned: "A wrong character changes the checksum. A random mistake slips through with a chance of about 1 in 4 billion (2^32). Always let your wallet check addresses.",
        quiz: { question: "You mistype one character of a Base58Check address. What happens?", options: ["The checksum fails and the wallet refuses", "The money goes to a random person", "Nothing, any address works"], answer: 0 },
        lab: "address",
        start: { key: "1", text: addressKey1() },
        solution: () => ({ key: "1", text: addressKey1().slice(0, 10) + (addressKey1()[10] === "Z" ? "Y" : "Z") + addressKey1().slice(11) }),
        wrong: () => [{ key: "1", text: addressKey1() }, { key: "1", text: addressKey1().slice(0, 5) + "ZZ" + addressKey1().slice(7) }, { key: "1", text: addressKey1().slice(0, 10) + "0" + addressKey1().slice(11) }],
        check: (a) => {
            const t = str(a, "text");
            if (t === addressKey1()) return "This is still the original, valid address. Change one character.";
            if (!oneEditApart(addressKey1(), t) || t.length !== addressKey1().length) return "Change exactly one character, without adding or removing any.";
            const r = base58CheckDecode(t);
            if (!r.ok && r.reason === "characters") return "That character is not in the Base58 alphabet (it has no 0, O, I or l). Use another.";
            return r.ok ? "That still has a valid checksum. Try another character." : null;
        },
    },
    {
        id: "bech32",
        world: 2,
        icon: "🧮",
        title: "SegWit and Taproot addresses",
        story: "Newer addresses start with bc1. They use Bech32 (BIP 173) for SegWit version 0, and Bech32m (BIP 350) for version 1 and up, such as Taproot (bc1p…). They are all lowercase, avoid look-alike letters, and use a stronger BCH checksum than Base58Check. Taproot addresses use a different checksum constant, so a version-1 address with the old checksum is invalid.",
        goal: "Select all the VALID addresses in the list. Use the checker to see why one fails.",
        hint: "Paste each into the checker. Watch out for mixed upper and lower case, the wrong checksum type and changed characters.",
        learned: "Bech32 (v0) and Bech32m (v1+) catch typos better than Base58Check, and are case-insensitive. The checksum type must match the witness version.",
        quiz: { question: "Which checksum does a Taproot (bc1p…) address use?", options: ["Bech32m", "Bech32", "Base58Check"], answer: 0 },
        lab: "bech32",
        start: { picks: [] },
        solution: () => ({ picks: validAddresses }),
        wrong: () => [{ picks: [] }, { picks: ["0"] }, { picks: [...validAddresses, "2"] }, { picks: ["0", "1"] }],
        check: (a) => (sameSet(list(a, "picks"), validAddresses) ? null : "Not yet. Some picked addresses are invalid, or some valid ones are missing."),
    },
    {
        id: "sign",
        world: 2,
        icon: "✍",
        title: "Sign and verify",
        story: "A signature proves you know the private key, without showing it. Bitcoin uses ECDSA on secp256k1 (and Schnorr signatures, BIP 340, in Taproot). Anyone can verify a signature with the public key. If the message changes by even one letter, the signature stops verifying.",
        goal: "Sign the message with Alice's key and make sure it verifies.",
        hint: "Press ✍ Sign. Then press Verify. Try changing the message and verify again.",
        learned: "A signature binds a message to a private key. Verification only needs the public key. In a transaction the message is the transaction itself, so nobody can change the amounts after you sign. Schnorr (BIP 340) in Taproot has shorter, simpler signatures that can be combined.",
        quiz: { question: "What does a valid signature prove?", options: ["The signer knows the private key and the message was not changed", "The message is secret", "The signer has coins"], answer: 0 },
        lab: "sign",
        start: { message: SIGN_MESSAGE, sig: "" },
        solution: () => ({ message: SIGN_MESSAGE, sig: signDigestAs("alice", sha256d(utf8(SIGN_MESSAGE))) }),
        wrong: () => [
            { message: SIGN_MESSAGE, sig: "" },
            { message: SIGN_MESSAGE + "0", sig: signDigestAs("alice", sha256d(utf8(SIGN_MESSAGE))) },
            { message: SIGN_MESSAGE, sig: signDigestAs("bob", sha256d(utf8(SIGN_MESSAGE))) },
            { message: SIGN_MESSAGE, sig: "00".repeat(64) },
        ],
        check: (a) => {
            if (str(a, "message") !== SIGN_MESSAGE) return `Keep the message exactly: "${SIGN_MESSAGE}".`;
            if (!str(a, "sig")) return "Press ✍ Sign first.";
            return verifyDigestAs("alice", sha256d(utf8(SIGN_MESSAGE)), str(a, "sig")) ? null : "That signature does not verify for Alice's key.";
        },
    },

    // ========== World 4: transactions ==========
    {
        id: "build-tx",
        world: 3,
        icon: "🧱",
        title: "Build a transaction",
        story: "Bitcoin has no account balances. It has unspent transaction outputs (UTXOs): coins of fixed sizes, each locked to a key. Alice owns three: 40,000, 30,000 and 50,000 satoshis (her balance is their sum, 120,000). A transaction spends whole outputs as inputs and creates new outputs. Anything left over is the fee for the miner, so you add a change output back to yourself.",
        goal: `Pay Bob exactly ${TX_PAYMENT_TO_BOB.toLocaleString("en-US")} satoshis, send the change back to Alice, and leave a fee of at most 1,000 satoshis.`,
        hint: "Use the 40,000 and 30,000 coins (70,000). Outputs: Bob 65,000 and Alice 4,500. The fee is what is left: 500.",
        learned: "Inputs must be whole outputs. You pay Bob, send change to yourself, and the difference is the fee. Forget the change output and the miner keeps it all.",
        quiz: { question: "Alice spends a 40,000 coin to pay Bob 25,000 and adds no change output. Who gets the other 15,000?", options: ["The miner, as a fee", "Alice, automatically", "It is destroyed"], answer: 0 },
        lab: "tx",
        start: { ins: [], outs: [] },
        solution: () => ({ ins: ["0", "1"], outs: ["bob:65000", "alice:4500"] }),
        wrong: () => [
            { ins: ["0"], outs: ["bob:65000"] },
            { ins: ["0", "1"], outs: ["bob:65000"] },
            { ins: ["0", "1"], outs: ["bob:70000"] },
            { ins: ["0", "1"], outs: ["bob:65000", "mallory:4500"] },
            { ins: [], outs: ["bob:65000"] },
        ],
        check: (a) => {
            const r = buildAndRun(a);
            if (!r.ok) return r.message;
            if (r.paidBob !== TX_PAYMENT_TO_BOB) return `Bob must get exactly ${TX_PAYMENT_TO_BOB.toLocaleString("en-US")}.`;
            if (r.others > 0) return "Only Bob and Alice (for the change) should get money.";
            if (r.change <= 0) return "Add a change output back to Alice.";
            if (r.fee > 1000) return `The fee is ${r.fee.toLocaleString("en-US")}. That is far too much. Did you forget the change output to Alice?`;
            if (r.fee < 1) return "A fee of zero will not be picked up. Leave at least 1 satoshi.";
            return null;
        },
    },
    {
        id: "fee-change",
        world: 3,
        icon: "🪙",
        title: "Exact change and fee",
        story: "Fee = inputs − outputs. There is no 'fee' field: the fee is simply what is not spent. Careful sums matter.",
        goal: "Spend ONLY the 30,000 coin. Pay Bob 25,000, give Alice her change, and leave a fee of exactly 700 satoshis.",
        hint: "30,000 − 25,000 − 700 = 4,300 change for Alice.",
        learned: "fee = sum(inputs) − sum(outputs). Wallets pick coins and compute change for you, but the rule is just arithmetic.",
        quiz: { question: "Inputs are 30,000. Outputs are 25,000 and 4,300. What is the fee?", options: ["700", "4,300", "0"], answer: 0 },
        lab: "tx",
        start: { ins: [], outs: [] },
        solution: () => ({ ins: ["1"], outs: ["bob:25000", "alice:4300"] }),
        wrong: () => [
            { ins: ["1"], outs: ["bob:25000", "alice:4500"] },
            { ins: ["0"], outs: ["bob:25000", "alice:14300"] },
            { ins: ["1", "0"], outs: ["bob:25000", "alice:44300"] },
            { ins: ["1"], outs: ["bob:25000"] },
        ],
        check: (a) => {
            const r = buildAndRun(a);
            if (!r.ok) return r.message;
            if (r.ins.length !== 1 || r.ins[0] !== 1) return "Spend only the 30,000 coin.";
            if (r.paidBob !== 25000) return "Bob must get exactly 25,000.";
            if (r.others > 0) return "Only Bob and Alice (for the change) should get money.";
            if (r.fee !== 700) return `The fee is ${r.fee.toLocaleString("en-US")}, but it should be exactly 700.`;
            return r.change === 4300 ? null : "The change to Alice should be 4,300.";
        },
    },
    {
        id: "rejects",
        world: 3,
        icon: "🚫",
        title: "The network says no",
        story: "Every node checks every transaction against the rules before it relays or accepts it. Here you play the cheater. Try each trick and see which rule stops it. The checks are real: real signatures, a real ledger.",
        goal: "Try all four cheats and see all four rejected.",
        hint: "Press each of the four 'Try it' buttons.",
        learned: "Nodes reject spending more than the inputs hold, spending an output twice, a signature that does not match, and a public key that does not match the lock. Nobody has to trust anybody: everyone can check.",
        quiz: { question: "Who decides that a double spend is invalid?", options: ["Every node, by checking the ledger", "A central bank", "The receiver's phone only"], answer: 0 },
        lab: "rejects",
        start: { tried: [] },
        solution: () => ({ tried: SCENARIOS.map((s) => s.code) }),
        wrong: () => [{ tried: [] }, { tried: ["overspend"] }, { tried: ["overspend", "double-spend", "bad-signature"] }, { tried: ["overspend", "double-spend", "bad-signature", "nonsense"] }],
        check: (a) => {
            const tried = list(a, "tried");
            const missing = SCENARIOS.filter((s) => !tried.includes(s.code) || runScenario(s.code).ok !== false || (runScenario(s.code) as { code: string }).code !== s.code);
            return missing.length === 0 ? null : `Still to try: ${missing.map((m) => m.title.toLowerCase()).join(", ")}.`;
        },
    },
    {
        id: "script",
        world: 3,
        icon: "🔓",
        title: "Unlock a coin: the script",
        story: "Each output carries a small locking script. A standard one (pay to public key hash, P2PKH) says: 'show me a public key that hashes to this value, and a signature from that key'. The spender provides both. The node runs the script on a stack: OP_DUP, OP_HASH160, push the hash, OP_EQUALVERIFY, OP_CHECKSIG. (Our script view is simplified and does not claim the exact bytes of real Bitcoin.)",
        goal: "Unlock Bob's coin: choose the public key AND the signature that make the script succeed.",
        hint: "Both must come from Bob. The public key must hash to the lock, and the signature must be made with the same key.",
        learned: "A coin is unlocked by a public key that hashes to the lock plus a valid signature from that key. Two checks: 'is this the key?' (hash) and 'does the owner agree?' (signature).",
        quiz: { question: "Why does the script check BOTH a hash and a signature?", options: ["The hash identifies the key, the signature proves it is used by its owner", "Two checks run faster", "The signature is optional"], answer: 0 },
        lab: "script",
        start: { pubkey: "alice", sig: "alice" },
        solution: () => ({ pubkey: "bob", sig: "bob" }),
        wrong: () => [{ pubkey: "bob", sig: "alice" }, { pubkey: "alice", sig: "bob" }, { pubkey: "mallory", sig: "mallory" }, { pubkey: "carol", sig: "bob" }],
        check: (a) => {
            const p = str(a, "pubkey") as Owner;
            const s = str(a, "sig") as Owner;
            if (!["alice", "bob", "carol", "mallory"].includes(p) || !["alice", "bob", "carol", "mallory"].includes(s)) return "Choose a key and a signature.";
            const run = runP2PKH(lockOf("bob"), pubkeyOf(p), signDigestAs(s, SCRIPT_TX_DIGEST), SCRIPT_TX_DIGEST);
            return run.ok ? null : (run.failure ?? "The script failed.");
        },
    },

    // ========== World 5: mining ==========
    {
        id: "header",
        world: 4,
        icon: "📦",
        title: "The 80-byte block header",
        story: "A block header is exactly 80 bytes: version (4), previous block hash (32), Merkle root (32), time (4), bits = the target (4), nonce (4). Miners hash only this header, twice, with SHA-256. Hashes are shown with their bytes reversed, a quirk of history.",
        goal: `Fill in the header: the previous block is the genesis block, the Merkle root covers the three transactions, and the toy difficulty is ${MIN_MINE_BITS} zero bits.`,
        hint: "Use the helper buttons: 'Use previous block hash' and 'Compute Merkle root'. Then set the difficulty slider to 14.",
        learned: "The header ties together the past (previous hash), the content (Merkle root), the rules of the contest (bits) and the guess (nonce). Only 80 bytes are hashed, however big the block is.",
        quiz: { question: "How big is a Bitcoin block header?", options: ["80 bytes", "1 megabyte", "32 bytes"], answer: 0 },
        lab: "header",
        start: { prev: "", merkle: "", zeroBits: 10 },
        solution: () => ({ prev: HEADER_PREV, merkle: headerMerkle(), zeroBits: MIN_MINE_BITS }),
        wrong: () => [{ prev: HEADER_PREV, merkle: "", zeroBits: MIN_MINE_BITS }, { prev: "", merkle: headerMerkle(), zeroBits: MIN_MINE_BITS }, { prev: HEADER_PREV, merkle: headerMerkle(), zeroBits: 8 }, { prev: GENESIS_HASH.replace("0", "1"), merkle: headerMerkle(), zeroBits: MIN_MINE_BITS }],
        check: (a) => {
            if (str(a, "prev").toLowerCase() !== HEADER_PREV) return "The previous block hash is not right. It must be the hash of the block we build on (the genesis block).";
            if (str(a, "merkle").toLowerCase() !== headerMerkle()) return "The Merkle root does not match the three transactions.";
            return num(a, "zeroBits") === MIN_MINE_BITS ? null : `Set the difficulty to ${MIN_MINE_BITS} zero bits.`;
        },
    },
    {
        id: "mine",
        world: 4,
        icon: "⛏",
        title: "Mine a block",
        story: "Proof of work: find a nonce so that the header's double SHA-256, read as a number, is below the target. There is no shortcut. You try nonce 0, 1, 2, … until one works. Each try is a 1-in-2^k chance for k zero bits. The game's toy difficulty counts leading zero bits.",
        goal: `Mine the block at ${MIN_MINE_BITS} zero bits or more. The page stays responsive while it works.`,
        hint: `Press ⛏ Start mining. It takes about ${Math.round(Math.pow(2, MIN_MINE_BITS) / 1000)} thousand tries.`,
        learned: "The only way to find a valid nonce is to try, so a valid block is proof that work was done. Each extra zero bit doubles the expected tries. Checking the proof takes a single hash.",
        quiz: { question: "You add one more required zero bit. What happens to the expected number of hashes?", options: ["It doubles", "It adds one", "It stays the same"], answer: 0 },
        lab: "mine",
        start: { nonce: -1, zeroBits: MIN_MINE_BITS },
        // Found once with the real hash (the test checks it): nonce 14607 gives 0000f11b…
        solution: () => ({ nonce: 14607, zeroBits: MIN_MINE_BITS }),
        wrong: () => [{ nonce: 0, zeroBits: MIN_MINE_BITS }, { nonce: 12345, zeroBits: MIN_MINE_BITS }, { nonce: -1, zeroBits: MIN_MINE_BITS }, { nonce: 1, zeroBits: MIN_MINE_BITS }],
        check: (a) => {
            const nonce = num(a, "nonce");
            const bits = num(a, "zeroBits");
            if (!(nonce >= 0) || !Number.isInteger(nonce)) return "Not mined yet. Press ⛏ Start mining.";
            if (!(bits >= MIN_MINE_BITS)) return `The difficulty must be at least ${MIN_MINE_BITS} zero bits.`;
            const h = { ...HEADER_BASE, bits: toyBits(bits), nonce };
            return meetsTarget(headerHash(h), toyTarget(bits)) ? null : "That nonce does not give a hash below the target.";
        },
    },
    {
        id: "target",
        world: 4,
        icon: "🎯",
        title: "Target and difficulty",
        story: "The header stores the target in a compact 4-byte form called bits. A block is valid if its hash, as a number, is at most the target. A smaller target is harder. Difficulty compares the target with the easiest one: difficulty = easiest target ÷ current target.",
        goal: "Choose a toy difficulty where finding a block takes about 4,096 hashes on average.",
        hint: "The expected number of hashes is 2 to the power of the zero bits. 4,096 = 2^12.",
        learned: "target and difficulty move opposite ways. Half the target means double the average work. Expected hashes = 2^256 ÷ (target + 1).",
        quiz: { question: "The target is cut to a quarter. What happens to the average work?", options: ["It becomes 4 times bigger", "It becomes 4 times smaller", "It stays the same"], answer: 0 },
        lab: "target",
        start: { bits: 8 },
        solution: () => ({ bits: 12 }),
        wrong: () => [{ bits: 8 }, { bits: 11 }, { bits: 13 }, { bits: 4096 }],
        check: (a) => {
            const bits = num(a, "bits");
            if (!Number.isInteger(bits) || bits < 1 || bits > 255) return "Choose a whole number of zero bits.";
            return Math.round(expectedHashes(toyTarget(bits))) === 4096 ? null : `That needs about ${Math.round(expectedHashes(toyTarget(bits))).toLocaleString("en-US")} hashes on average. Aim for 4,096.`;
        },
    },
    {
        id: "adjust",
        world: 4,
        icon: "🎚",
        title: "Difficulty adjustment",
        story: "Miners come and go, so the network measures how long the last 2,016 blocks took. The goal is two weeks (ten minutes each). If blocks came too fast, the target shrinks. If too slow, it grows. One adjustment can change it at most 4 times up or down. Real Bitcoin also has a small off-by-one quirk: it measures only 2,015 gaps.",
        goal: "Change the hash rate after the first period (not ×1) and run long enough that blocks are back to about ten minutes.",
        hint: "Try ×2, and run 3 or more periods. A huge change like ×10 hits the limit of 4 and needs more periods.",
        learned: "newTarget = oldTarget × actualTime ÷ two weeks, with the time limited to between a quarter and four times the goal. So block times return to about ten minutes after a change in hash rate.",
        quiz: { question: "Hash rate doubles. Blocks arrive every 5 minutes for a while. What does the next adjustment do?", options: ["Makes the target half as big, so blocks slow to 10 minutes", "Doubles the block reward", "Does nothing"], answer: 0 },
        lab: "adjust",
        start: { mult: 1, periods: 3 },
        solution: () => ({ mult: 2, periods: 3 }),
        wrong: () => [{ mult: 1, periods: 3 }, { mult: 2, periods: 2 }, { mult: 10, periods: 3 }, { mult: 0.5, periods: 2 }],
        check: (a) => {
            const m = num(a, "mult");
            const periods = num(a, "periods");
            if (!(m > 0) || !(periods >= 2)) return "Choose a hash rate and a number of periods.";
            if (m === 1) return "Change the hash rate first (not ×1).";
            const run = adjustRun(m, periods);
            const last = run[run.length - 1];
            return Math.abs(last.avgBlockMinutes - 10) / 10 <= 0.02 ? null : `In the last period blocks still took ${last.avgBlockMinutes.toFixed(1)} minutes. Run more periods so the adjustment can catch up.`;
        },
    },
    {
        id: "halving",
        world: 4,
        icon: "✂",
        title: "Halving and the 21 million limit",
        story: "The block reward started at 50 BTC and is cut in half every 210,000 blocks, about every four years. Amounts are whole satoshis (1 BTC = 100,000,000), so the sums stop when the reward rounds down to 0. The total is just under 21 million: 20,999,999.9769 BTC.",
        goal: "Find the first block height where the reward is below 1 BTC.",
        hint: "50, 25, 12.5, 6.25, 3.125, 1.5625, 0.78125. Count the halvings, then multiply by 210,000.",
        learned: "reward = 50 BTC ÷ 2^(height ÷ 210,000), in whole satoshis. The sum of all rewards is 2,099,999,997,690,000 satoshis. Fewer new coins appear over time: the supply is fixed by the rules that every node checks.",
        quiz: { question: "Why is the total supply a little below 21 million?", options: ["Rewards are whole satoshis and round down", "Some coins are burned each block", "Miners return some coins"], answer: 0 },
        lab: "supply",
        start: { height: 0 },
        solution: () => ({ height: 1260000 }),
        wrong: () => [{ height: 0 }, { height: 1050000 }, { height: 840000 }, { height: 1470000 }, { height: 1259999 }],
        check: (a) => {
            const h = num(a, "height");
            if (!Number.isInteger(h) || h < 0) return "Type a block height.";
            if (subsidy(h) >= 100000000) return `At that height the reward is still ${(subsidy(h) / 1e8).toString()} BTC. Go further.`;
            return h === 0 || subsidy(h - 1) >= 100000000 ? null : "The reward is already below 1 BTC one block earlier. Find the FIRST such block.";
        },
    },
    {
        id: "coinbase",
        world: 4,
        icon: "🎁",
        title: "The coinbase transaction",
        story: `Every block starts with a special transaction, the coinbase. It has no real inputs. It creates the subsidy and collects the fees of all the other transactions in the block. Its outputs may not exceed subsidy + fees. A coinbase output also cannot be spent for 100 blocks, in case the block is replaced after a fork. Block ${COINBASE_HEIGHT.toLocaleString("en-US")} has fee payments of ${COINBASE_FEES.map((f) => f.toLocaleString("en-US")).join(", ")} satoshis.`,
        goal: `What is the most the coinbase of block ${COINBASE_HEIGHT.toLocaleString("en-US")} may pay, in satoshis?`,
        hint: "Subsidy at that height (use the lab) plus all the fees.",
        learned: "coinbase output ≤ subsidy(height) + total fees. This is how new coins enter and how miners are paid. After the last coin is mined, fees will be the only reward.",
        quiz: { question: "What limits the amount a coinbase may pay?", options: ["Subsidy for that height plus the block's fees", "Whatever the miner wants", "A fixed 50 BTC"], answer: 0 },
        lab: "coinbase",
        start: { sats: 0 },
        solution: () => ({ sats: subsidy(COINBASE_HEIGHT) + COINBASE_FEES.reduce((s, f) => s + f, 0) }),
        wrong: () => [{ sats: 0 }, { sats: subsidy(COINBASE_HEIGHT) }, { sats: subsidy(COINBASE_HEIGHT - 210000) + 200000 }, { sats: 5000000000 + 200000 }],
        check: (a) => {
            const want = subsidy(COINBASE_HEIGHT) + COINBASE_FEES.reduce((s, f) => s + f, 0);
            const got = num(a, "sats");
            if (got === subsidy(COINBASE_HEIGHT)) return "That is only the subsidy. Add the fees.";
            return got === want ? null : "Not right. Use the subsidy for this height (check the halving) and add the three fees.";
        },
    },

    // ========== World 6: chain and consensus ==========
    {
        id: "most-work",
        world: 5,
        icon: "⚖",
        title: "The chain with the most work wins",
        story: "People say 'the longest chain', but the rule is the chain with the most cumulative proof of work. Two chains compete. Chain X has more blocks but each was easy. Chain Y has fewer blocks but each was much harder to find.",
        goal: "Which chain do all honest nodes follow? Pick it.",
        hint: "Add up the work, not the number of blocks. A block at 16 zero bits is 16 times more work than one at 12.",
        learned: "Nodes follow the valid chain with the most total work. Block count alone can be faked with easy blocks. Work cannot be faked.",
        quiz: { question: "A chain has more blocks than another. Does it always win?", options: ["No, the one with more total work wins", "Yes, longest always wins", "The older chain wins"], answer: 0 },
        lab: "work",
        start: { pick: "" },
        solution: () => ({ pick: heaviestChain(WORK_CHAINS.map((c) => ({ id: c.id, blockWork: Array.from({ length: c.blocks }, () => toyWork(c.bits)) }))) }),
        wrong: () => [{ pick: "" }, { pick: "X" }],
        check: (a) => {
            const winner = heaviestChain(WORK_CHAINS.map((c) => ({ id: c.id, blockWork: Array.from({ length: c.blocks }, () => toyWork(c.bits)) })));
            const p = str(a, "pick");
            if (!p) return "Pick a chain.";
            return p === winner ? null : "Count the work, not the blocks. That chain has less total work.";
        },
    },
    {
        id: "fork",
        world: 5,
        icon: "🔱",
        title: "A fork and an orphan",
        story: "Sometimes two miners find a block at almost the same moment, both building on the same parent. The network splits for a short time: some nodes see one block first, some the other. The tie is settled when the next block is built on ONE of them. The block that loses becomes stale (people often say orphaned) and its transactions return to the pool.",
        goal: "Create a fork with two blocks at the same height, then extend one side so the other becomes stale.",
        hint: "Press 'Miner A finds a block' and 'Miner B finds a block' on the same parent. Then add a block on top of one of them.",
        learned: "Forks are normal and short. The chain with more work wins and the loser's block is stale. This is why a payment with one confirmation can still be undone, and why we wait for more.",
        quiz: { question: "Two blocks appear at the same height. How is it settled?", options: ["The next block extends one, and nodes follow that chain", "A vote of the miners", "The first one by timestamp is final"], answer: 0 },
        lab: "fork",
        start: { blocks: [] },
        solution: () => ({ blocks: ["0:A", "0:B", "1:A"] }),
        wrong: () => [{ blocks: [] }, { blocks: ["0:A", "1:A"] }, { blocks: ["0:A", "0:B"] }, { blocks: ["0:A", "0:B", "2:B", "1:A"] }, { blocks: ["0:A", "5:A"] }],
        check: (a) => {
            const t = FORK_LABEL(list(a, "blocks"));
            if (!t) return "Something is wrong with the blocks.";
            if (t.forkHeights().length === 0) return "No fork yet. Two blocks must share a height.";
            return t.settled() ? null : "The fork is still a tie. Extend one side so it has more work.";
        },
    },
    {
        id: "attack",
        world: 5,
        icon: "🕵",
        title: "Confirmations and the 51% attack",
        story: `To undo a payment an attacker must secretly build a longer chain than the honest one. Section 11 of the whitepaper computes the chance that an attacker with a share q of the hash power ever catches up from z blocks behind. If q is below 50% the chance falls fast as z grows. At 50% or more it is 1: the attacker wins eventually. Assume the attacker has ${ATTACK_SHARE_PERCENT}% of all mining power.`,
        goal: `Set q = ${ATTACK_SHARE_PERCENT}% and find the smallest number of confirmations z where the attacker's chance is below 0.1%.`,
        hint: "Move z up and watch the catch-up probability. The whitepaper table says z = 24 for q = 0.30.",
        learned: "The chance of a rewrite falls exponentially with each confirmation, but only while the attacker has less than half of the power. The usual 6 confirmations are enough for small attackers, and larger payments can wait longer. With a majority an attacker can reorder recent history, but still cannot forge signatures or create coins.",
        quiz: { question: "An attacker holds 40% of the hash power. Will waiting for more confirmations help?", options: ["Yes, but it takes many more of them", "No, 40% always wins", "No, 6 is always enough"], answer: 0 },
        lab: "attack",
        start: { q: ATTACK_SHARE_PERCENT, z: 1 },
        solution: () => ({ q: ATTACK_SHARE_PERCENT, z: confirmationsNeeded(ATTACK_SHARE_PERCENT / 100, ATTACK_TARGET) ?? 0 }),
        wrong: () => [{ q: ATTACK_SHARE_PERCENT, z: 6 }, { q: ATTACK_SHARE_PERCENT, z: 23 }, { q: ATTACK_SHARE_PERCENT, z: 30 }, { q: 10, z: 5 }],
        check: (a) => {
            const q = num(a, "q");
            const z = num(a, "z");
            if (q !== ATTACK_SHARE_PERCENT) return `Set the attacker's share to ${ATTACK_SHARE_PERCENT}%.`;
            const need = confirmationsNeeded(q / 100, ATTACK_TARGET);
            if (z < need!) return `With z = ${z} the attacker still has a ${(catchUpProbability(q / 100, z) * 100).toFixed(2)}% chance. That is more than 0.1%.`;
            return z === need ? null : `z = ${z} is safe, but the question asks for the smallest. Go lower.`;
        },
    },
    {
        id: "validate",
        world: 5,
        icon: "🛂",
        title: "Be a node: check the blocks",
        story: "A full node does not trust anyone. It checks every block itself: the proof of work, that the block points at the right parent, that the Merkle root matches the transactions, that every transaction is valid, and that the coinbase does not pay too much. Six blocks arrive. Only one is valid.",
        goal: "Reject every invalid block. Leave the valid one accepted.",
        hint: "Use 'Run node checks' on each block to see what a node sees.",
        learned: "Nodes enforce the rules and ignore blocks that break them, however much work they contain. Miners propose, nodes decide. This is why a miner cannot just pay itself extra coins.",
        quiz: { question: "A block has valid proof of work but its coinbase pays too much. What do nodes do?", options: ["Reject it", "Accept it, work is work", "Accept half"], answer: 0 },
        lab: "validate",
        start: { rejected: [] },
        solution: () => ({ rejected: ["B", "C", "D", "E", "F"] }),
        wrong: () => [{ rejected: [] }, { rejected: ["B", "C", "D", "E"] }, { rejected: ["A", "B", "C", "D", "E", "F"] }, { rejected: ["B", "C", "D", "E", "F", "A"] }],
        check: (a) => {
            const { blocks, ledger, prev } = validationBlocks();
            const bad = blocks.filter((b) => !validateBlock(b.block, prev, ledger, VALIDATION_BITS).ok).map((b) => b.id);
            const got = list(a, "rejected");
            if (got.some((id) => !bad.includes(id))) return "One of the blocks you rejected is actually valid.";
            return sameSet(got, bad) ? null : "Some invalid blocks are still accepted.";
        },
    },

    // ========== World 7: wallets and beyond ==========
    {
        id: "seed",
        world: 6,
        icon: "📝",
        title: "Seed words: a backup of randomness",
        story: "Wallets turn random bits into a list of easy words (BIP 39), the seed phrase. From it, the wallet derives all your keys again, the same every time (the idea behind HD wallets, BIP 32). Anyone with the words controls all the coins, so keep them offline, never type them into a website, and never share them. This lab uses a TOY word list of 64 words (BIP 39 has 2,048) and a tiny 64-bit seed: it shows the idea, it is NOT safe. Real wallets use 12 or 24 words.",
        goal: "A paper backup has 11 words, but one is smudged. Find the missing word so the wallet's first address matches the one shown.",
        hint: "Try the words in the smudged slot until the first address matches. The checksum rules out many of them.",
        learned: "Words are a human-friendly way to write down random bits. The last bits are a checksum so a typo is noticed. The wallet re-derives the same keys from the words. Never reveal them: anyone who asks for your seed phrase is a scammer.",
        quiz: { question: "A website asks you to type your seed phrase to 'verify' your wallet. What is it?", options: ["A scam", "A normal security step", "A backup service"], answer: 0 },
        lab: "seed",
        start: { words: SMUDGED_PAPER },
        solution: () => ({ words: SEED_WORDS }),
        wrong: () => [{ words: SMUDGED_PAPER }, { words: SEED_WORDS.map((w, i) => (i === SEED_SMUDGED_SLOT ? "apple" : w)) }, { words: SEED_WORDS.slice(0, 10) }, { words: SEED_WORDS.map((w, i) => (i === 0 ? "notaword" : w)) }],
        check: (a) => {
            const words = list(a, "words");
            if (words.some((w) => !w)) return "A word is missing. Fill in the smudged slot.";
            const r = wordsToEntropy(words);
            if (!r.ok) return r.reason === "checksum" ? "The checksum fails. At least one word is wrong." : r.reason === "count" ? "There must be exactly 11 words." : "One of the words is not in the toy list.";
            return childAddress(seedFromWords(words), 0) === seedFirstAddress() ? null : "The words are valid but give a different wallet. Try another word.";
        },
    },
    {
        id: "fee-market",
        world: 6,
        icon: "🚌",
        title: "The fee market: a block-space auction",
        story: `A block has limited room. Miners earn the fees, so they pick the transactions that pay the most per virtual byte (sat/vB). Transactions that pay little wait in the mempool. This block has room for ${FEE_BLOCK_LIMIT} vB. Each transaction has a size and a fee.`,
        goal: `Fill the ${FEE_BLOCK_LIMIT} vB block to collect the most fees for the miner.`,
        hint: "Sort by fee rate, highest first, and take them while they fit. The 'Fill by fee rate' button does it.",
        learned: "Block space is limited, so fees act as an auction: pay a higher rate to get in sooner. A transaction's size in vB, not the amount sent, decides its fee. Sending 1 or 1,000 coins costs the same if the data is the same size.",
        quiz: { question: "What mostly decides the fee of a transaction?", options: ["Its size in vB and the current fee rate", "The amount of bitcoin sent", "The age of the sender"], answer: 0 },
        lab: "fees",
        start: { ids: [] },
        solution: () => ({ ids: bestBlock(FEE_POOL, FEE_BLOCK_LIMIT).ids }),
        wrong: () => [{ ids: [] }, { ids: ["t6", "t8"] }, { ids: FEE_POOL.map((t) => t.id) }, { ids: ["t3", "t5"] }],
        check: (a) => {
            const ids = list(a, "ids");
            const picked = FEE_POOL.filter((t) => ids.includes(t.id));
            if (picked.length !== ids.length) return "Unknown transaction.";
            const size = picked.reduce((s, t) => s + t.vbytes, 0);
            if (size > FEE_BLOCK_LIMIT) return `Too big: ${size} vB does not fit in ${FEE_BLOCK_LIMIT} vB.`;
            const fee = picked.reduce((s, t) => s + t.fee, 0);
            const best = bestBlock(FEE_POOL, FEE_BLOCK_LIMIT).fee;
            return fee === best ? null : `You collect ${fee.toLocaleString("en-US")} sat. A better block collects more. Look at the fee rates.`;
        },
    },
    {
        id: "lightning",
        world: 6,
        icon: "⚡",
        title: "Lightning in one picture",
        story: "Every payment on-chain waits for a block and pays a fee. A payment channel moves many small payments off-chain. Alice and Bob lock coins in one on-chain transaction. They then update their shared balances by signing new versions, with no block needed. At the end, they close the channel with a second on-chain transaction that shows only the final balances. The Lightning Network links many such channels. (This lab tracks balances only. Real channels use signatures and timelocks to stop cheating.)",
        goal: `Open the channel (50,000 each), make at least ${CHANNEL_MIN_PAYMENTS} payments inside it, then close it.`,
        hint: "Press the pay buttons five times, then 'Close channel'.",
        learned: "Many off-chain updates, only two on-chain transactions (open and close). Payments are fast and cheap. The blockchain stays the judge if somebody cheats.",
        quiz: { question: "How many on-chain transactions does a channel need, however many payments happen inside?", options: ["Two: open and close", "One per payment", "None at all"], answer: 0 },
        lab: "channel",
        start: { payments: [], closed: false },
        solution: () => ({ payments: ["a:5000", "b:2000", "a:3000", "a:1000", "b:4000"], closed: true }),
        wrong: () => [{ payments: [], closed: false }, { payments: ["a:5000", "b:2000", "a:3000", "a:1000", "b:4000"], closed: false }, { payments: ["a:60000", "a:1", "a:1", "a:1", "a:1"], closed: true }, { payments: ["a:5000", "b:2000"], closed: true }],
        check: (a) => {
            let c = openChannel(CHANNEL_OPEN.a, CHANNEL_OPEN.b);
            for (const p of list(a, "payments")) {
                const [who, v] = p.split(":");
                const next = who === "a" || who === "b" ? channelPay(c, who, Number(v)) : null;
                if (!next) return "One of the payments is not possible inside the channel (not enough balance).";
                c = next;
            }
            if (c.updates < CHANNEL_MIN_PAYMENTS) return `Make at least ${CHANNEL_MIN_PAYMENTS} payments. So far: ${c.updates}.`;
            return a.closed === true ? null : "Now close the channel to settle on-chain.";
        },
    },
    {
        id: "scams",
        world: 6,
        icon: "🛡",
        title: "Spot the scams",
        story: "This course is education, not financial advice. Bitcoin cannot undo a payment, so scammers love it. Real protection is knowing the red flags: nobody legitimate needs your seed phrase or private key, nobody can guarantee returns, and 'support' that contacts you first is not support.",
        goal: "Select every statement that is a scam red flag.",
        hint: "Anything asking for your seed phrase, promising guaranteed or doubled money, or pushing you to act fast or install software is a red flag.",
        learned: "Never share your seed phrase or private key. Be suspicious of guaranteed returns, doublers, unsolicited support and urgency. Check addresses on your own screen. Payments cannot be reversed.",
        quiz: { question: "Someone asks for your seed phrase 'to help'. What do you do?", options: ["Never share it. They are a scammer", "Share only half", "Share it if they sound friendly"], answer: 0 },
        lab: "scams",
        start: { picks: [] },
        solution: () => ({ picks: SCAM_ITEMS.filter((s) => s.scam).map((s) => s.id) }),
        wrong: () => [{ picks: [] }, { picks: SCAM_ITEMS.map((s) => s.id) }, { picks: ["s1", "s2"] }, { picks: [...SCAM_ITEMS.filter((s) => s.scam).map((s) => s.id), "s3"] }],
        check: (a) => (sameSet(list(a, "picks"), SCAM_ITEMS.filter((s) => s.scam).map((s) => s.id)) ? null : "Not quite. Some picks are safe practices, or some red flags are missing."),
    },
];

export const missions: Mission[] = rotateQuiz(basics);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
export const TOTAL_MISSIONS = missions.length;

// ---------- the cheat sheet ----------
export const CHEATS: { title: string; items: { term: string; text: string }[] }[] = [
    {
        title: "Money and trust",
        items: [
            { term: "Double spend", text: "Spending the same coin twice. A shared ledger with one agreed order of payments prevents it." },
            { term: "Byzantine fault", text: "Some participants lie or fail in any way. Plain messages need n ≥ 3f + 1 to agree. Bitcoin uses proof of work instead." },
        ],
    },
    {
        title: "Hashes",
        items: [
            { term: "SHA-256", text: "256-bit fingerprint of any data. One-way, and a tiny change flips about half the bits." },
            { term: "SHA256d", text: "SHA-256(SHA-256(x)). Used for block hashes, txids, Merkle trees and checksums." },
            { term: "Merkle root", text: "One hash that commits to all transactions. Hash in pairs; if a level is odd, duplicate the last hash." },
            { term: "Merkle proof", text: "One sibling hash per level, about log2(n) hashes, proves a transaction is in a block." },
        ],
    },
    {
        title: "Keys and addresses",
        items: [
            { term: "secp256k1", text: "Bitcoin's curve: y² = x³ + 7 over the prime p = 2²⁵⁶ − 2³² − 977. Group order n ≈ 1.16 × 10⁷⁷." },
            { term: "Private key", text: "A random number k with 1 ≤ k < n. Public key K = k·G." },
            { term: "Compressed key", text: "33 bytes: 02 or 03 (parity of y) followed by x." },
            { term: "HASH160", text: "RIPEMD-160(SHA-256(x)), 20 bytes. Addresses commit to the hash of a public key." },
            { term: "Base58Check", text: "version byte + data + first 4 bytes of SHA256d, written in Base58 (no 0, O, I, l). Legacy addresses start with 1." },
            { term: "Bech32 / Bech32m", text: "bc1q… (SegWit v0, Bech32, BIP 173) and bc1p… (Taproot, Bech32m, BIP 350). Lowercase, strong checksum." },
            { term: "ECDSA and Schnorr", text: "ECDSA signatures are used in most coins today. Taproot (BIP 340) adds Schnorr signatures: simpler, 64 bytes, can be combined." },
        ],
    },
    {
        title: "Transactions",
        items: [
            { term: "UTXO", text: "Unspent transaction output. Your balance is the sum of the outputs locked to your keys." },
            { term: "Fee", text: "sum(inputs) − sum(outputs). There is no fee field." },
            { term: "Change", text: "An output back to yourself for what you do not want to pay away." },
            { term: "P2PKH script", text: "OP_DUP OP_HASH160 <hash> OP_EQUALVERIFY OP_CHECKSIG. Show a key that hashes to the lock and a signature." },
            { term: "Reject reasons", text: "overspend, double spend, bad signature, wrong key, missing input." },
        ],
    },
    {
        title: "Mining",
        items: [
            { term: "Header (80 bytes)", text: "version 4 · previous hash 32 · Merkle root 32 · time 4 · bits 4 · nonce 4." },
            { term: "Proof of work", text: "SHA256d(header) as a number must be at most the target. Expected tries = 2²⁵⁶ ÷ (target + 1)." },
            { term: "Difficulty", text: "easiest target ÷ current target. Adjusts every 2,016 blocks toward ten-minute blocks, at most 4× either way." },
            { term: "Halving", text: "Subsidy = 50 BTC ÷ 2^(height ÷ 210,000), in whole satoshis. Total supply 2,099,999,997,690,000 satoshis = 20,999,999.9769 BTC." },
            { term: "Coinbase", text: "First transaction of a block. Pays at most subsidy + fees. Spendable after 100 blocks." },
        ],
    },
    {
        title: "Chain and consensus",
        items: [
            { term: "Most work wins", text: "Nodes follow the valid chain with the most cumulative proof of work." },
            { term: "Fork and stale block", text: "Two blocks at the same height. The next block settles it. The loser is stale (often called an orphan)." },
            { term: "Confirmations", text: "Blocks on top of yours. An attacker with share q < 50% catches up from z blocks behind with probability falling exponentially in z." },
            { term: "51% attack", text: "With a majority, an attacker can rewrite recent history and double spend. It cannot forge signatures or break the rules nodes check." },
            { term: "Full node", text: "Checks every rule itself: proof of work, parent, Merkle root, every transaction, coinbase limit." },
        ],
    },
    {
        title: "Wallets and safety",
        items: [
            { term: "Seed phrase", text: "Words that encode random bits plus a checksum (BIP 39). All keys come from it (BIP 32). Keep it offline and secret." },
            { term: "Fee rate", text: "sat/vB. Miners fill blocks with the highest rates first." },
            { term: "Lightning", text: "Payment channels: open and close on-chain, many payments off-chain." },
            { term: "Scam red flags", text: "Anyone asking for your seed phrase is a scammer. Be wary of guaranteed returns, doublers, fake support and pressure. This is education, not financial advice." },
        ],
    },
];
