// A small UTXO ledger: coins are unspent transaction outputs. Inputs spend earlier outputs, outputs create new ones,
// and fee = inputs − outputs. Every input carries a real secp256k1 ECDSA signature and the owner's public key.
// Checked against: Developer guide, transactions https://developer.bitcoin.org/devguide/transactions.html
//   Bitcoin Wiki, Script (P2PKH) https://en.bitcoin.it/wiki/Script#Standard_Transaction_to_Bitcoin_address_(pay-to-pubkey-hash)
// SIMPLIFICATIONS (this is a teaching model, NOT the byte-exact Bitcoin format):
//   - A transaction is serialised as plain text, and the signed message is the SHA256d of that text without the signatures.
//     Real Bitcoin uses a binary format and a more careful signature hash (SIGHASH types, BIP 143 for SegWit).
//   - Only the pay-to-public-key-hash script pattern exists. Amounts are in satoshis (1 BTC = 100,000,000 satoshis).
//   - The demo private keys are public on purpose. Never use them for anything real.

import { bytesFromBig, fromHex, hex, utf8 } from "../crypto-lab/bytes";
import { hash160, sha256d } from "./encoding";
import { hashDisplay } from "./chain";
import { publicKeyBytes, publicPoint, sigFromCompact, sigToCompact, sign, verify, uncompressPoint } from "./secp256k1";

export type Owner = "alice" | "bob" | "carol" | "mallory";
export const OWNERS: readonly Owner[] = ["alice", "bob", "carol", "mallory"];
export const OWNER_ICON: Record<Owner, string> = { alice: "👩", bob: "👨", carol: "🧑", mallory: "🦹" };
export const OWNER_NAME: Record<Owner, string> = { alice: "Alice", bob: "Bob", carol: "Carol", mallory: "Mallory" };

const DEMO_KEYS: Record<Owner, bigint> = {
    alice: BigInt("0x" + "a11ce".padStart(64, "0")),
    bob: BigInt("0x" + "b0b".padStart(64, "0")),
    carol: BigInt("0x" + "ca401".padStart(64, "0")),
    mallory: BigInt("0x" + "bad".padStart(64, "0")),
};

const pubCache = new Map<Owner, string>();
/** The owner's compressed public key (hex). */
export function pubkeyOf(o: Owner): string {
    let p = pubCache.get(o);
    if (!p) {
        p = hex(publicKeyBytes(DEMO_KEYS[o]));
        pubCache.set(o, p);
    }
    return p;
}
/** The "lock": the HASH160 of the owner's public key (hex). An output is locked to this. */
export const lockOf = (o: Owner): string => hex(hash160(fromHex(pubkeyOf(o))));
export const ownerOfLock = (lock: string): Owner | null => OWNERS.find((o) => lockOf(o) === lock) ?? null;

export type TxOut = { value: number; lock: string };
export type TxIn = { txid: string; vout: number; pubkey: string; sig: string };
export type Tx = { ins: TxIn[]; outs: TxOut[]; coinbaseHeight?: number };

const serialize = (tx: Tx, withSigs: boolean): string =>
    JSON.stringify([tx.coinbaseHeight ?? null, tx.ins.map((i) => [i.txid, i.vout, withSigs ? i.pubkey : "", withSigs ? i.sig : ""]), tx.outs.map((o) => [o.value, o.lock])]);

export const txid = (tx: Tx): string => hashDisplay(utf8(serialize(tx, true)));
export const sigHash = (tx: Tx): Uint8Array => sha256d(utf8(serialize(tx, false)));

/** Sign every input. keys[i] is the owner whose key signs input i. */
export function signTx(tx: Tx, keys: readonly Owner[]): Tx {
    const h = sigHash(tx);
    return {
        ...tx,
        ins: tx.ins.map((i, n) => {
            const o = keys[n] ?? keys[0];
            return { ...i, pubkey: pubkeyOf(o), sig: sigToCompact(sign(DEMO_KEYS[o], h)) };
        }),
    };
}

export const coinbaseTx = (height: number, value: number, to: Owner): Tx => ({ ins: [], outs: [{ value, lock: lockOf(to) }], coinbaseHeight: height });

// ---------- The script: pay-to-public-key-hash ----------
export type ScriptStep = { op: string; stack: string[]; note: string };
export type ScriptRun = { ok: boolean; steps: ScriptStep[]; failure?: string };

const short = (h: string) => (h.length > 14 ? `${h.slice(0, 6)}…${h.slice(-4)}` : h || "(nothing)");

/**
 * Run the script  <sig> <pubkey>  OP_DUP OP_HASH160 <lock> OP_EQUALVERIFY OP_CHECKSIG  step by step.
 * The unlocking data (sig, pubkey) comes first, then the locking script of the output runs on the same stack.
 */
export function runP2PKH(lock: string, pubkeyHex: string, sigHex: string, digest: Uint8Array): ScriptRun {
    const steps: ScriptStep[] = [];
    const stack: string[] = [short(sigHex), short(pubkeyHex)];
    steps.push({ op: "push <sig> <pubkey>", stack: [...stack], note: "The spender provides a signature and a public key." });
    stack.push(short(pubkeyHex));
    steps.push({ op: "OP_DUP", stack: [...stack], note: "Copy the public key." });
    let h = "";
    try {
        h = hex(hash160(fromHex(pubkeyHex)));
    } catch {
        h = "";
    }
    stack[stack.length - 1] = short(h);
    steps.push({ op: "OP_HASH160", stack: [...stack], note: "Hash the copy: RIPEMD-160 of SHA-256." });
    stack.push(short(lock));
    steps.push({ op: `push <${short(lock)}>`, stack: [...stack], note: "The output's lock is the hash it was paid to." });
    if (h !== lock) {
        steps.push({ op: "OP_EQUALVERIFY", stack: [...stack.slice(0, -2)], note: "The two hashes are different. The script fails here." });
        return { ok: false, steps, failure: "That public key does not hash to the lock. It is not the owner's key." };
    }
    stack.splice(-2, 2);
    steps.push({ op: "OP_EQUALVERIFY", stack: [...stack], note: "The hashes match. Carry on." });
    const sig = sigFromCompact(sigHex);
    const pub = (() => {
        try {
            return uncompressPoint(fromHex(pubkeyHex));
        } catch {
            return null;
        }
    })();
    const good = !!sig && !!pub && verify(pub, digest, sig);
    steps.push({ op: "OP_CHECKSIG", stack: [good ? "true" : "false"], note: good ? "The signature matches the public key and the transaction." : "The signature does not match this transaction. The script fails." });
    return good ? { ok: true, steps } : { ok: false, steps, failure: "The signature is not valid for this transaction and key." };
}

// ---------- The ledger ----------
export type RejectCode = "no-inputs" | "no-outputs" | "bad-output" | "duplicate-input" | "missing-input" | "double-spend" | "wrong-key" | "bad-signature" | "overspend";
export type Verdict = { ok: true; fee: number } | { ok: false; code: RejectCode; message: string };

export const keyOf = (txidHex: string, vout: number): string => `${txidHex}:${vout}`;
export const MAX_MONEY = 2100000000000000;

export class Ledger {
    utxos = new Map<string, TxOut>();
    spent = new Set<string>();

    clone(): Ledger {
        const l = new Ledger();
        l.utxos = new Map(this.utxos);
        l.spent = new Set(this.spent);
        return l;
    }

    /** Check a transaction without changing the ledger. */
    check(tx: Tx): Verdict {
        const fail = (code: RejectCode, message: string): Verdict => ({ ok: false, code, message });
        if (tx.outs.length === 0) return fail("no-outputs", "A transaction needs at least one output.");
        for (const o of tx.outs) if (!Number.isInteger(o.value) || o.value <= 0 || o.value > MAX_MONEY) return fail("bad-output", "Every output must be a whole number of satoshis above zero.");
        if (tx.coinbaseHeight !== undefined) return { ok: true, fee: 0 };
        if (tx.ins.length === 0) return fail("no-inputs", "A transaction needs at least one input.");
        const seen = new Set<string>();
        let total = 0;
        const msg = sigHash(tx); // the 32-byte digest every input signs
        for (const i of tx.ins) {
            const k = keyOf(i.txid, i.vout);
            if (seen.has(k)) return fail("duplicate-input", "The same output is used twice in one transaction.");
            seen.add(k);
            const prev = this.utxos.get(k);
            if (!prev) return this.spent.has(k) ? fail("double-spend", "Double spend! That output was already spent.") : fail("missing-input", "That output does not exist.");
            total += prev.value;
            const run = runP2PKH(prev.lock, i.pubkey, i.sig, msg);
            if (!run.ok) return fail(run.failure?.startsWith("That public key") ? "wrong-key" : "bad-signature", run.failure ?? "The script failed.");
        }
        const out = tx.outs.reduce((s, o) => s + o.value, 0);
        if (out > total) return fail("overspend", `The outputs add up to ${out.toLocaleString("en-US")} but the inputs only have ${total.toLocaleString("en-US")}.`);
        return { ok: true, fee: total - out };
    }

    /** Check, and when valid, spend the inputs and add the new outputs. */
    apply(tx: Tx): Verdict {
        const v = this.check(tx);
        if (!v.ok) return v;
        for (const i of tx.ins) {
            const k = keyOf(i.txid, i.vout);
            this.utxos.delete(k);
            this.spent.add(k);
        }
        const id = txid(tx);
        tx.outs.forEach((o, n) => this.utxos.set(keyOf(id, n), o));
        return v;
    }

    balance(o: Owner): number {
        const lock = lockOf(o);
        let s = 0;
        for (const out of this.utxos.values()) if (out.lock === lock) s += out.value;
        return s;
    }

    owned(o: Owner): { key: string; txid: string; vout: number; value: number }[] {
        const lock = lockOf(o);
        const list: { key: string; txid: string; vout: number; value: number }[] = [];
        for (const [key, out] of this.utxos) if (out.lock === lock) list.push({ key, txid: key.split(":")[0], vout: Number(key.split(":")[1]), value: out.value });
        return list.sort((a, b) => a.value - b.value);
    }
}

/** The starting ledger for the transaction missions: Alice has three coins, Bob has one. */
export function startingLedger(): { ledger: Ledger; funding: Tx; aliceKeys: string[] } {
    const ledger = new Ledger();
    const funding: Tx = {
        ins: [],
        outs: [
            { value: 40000, lock: lockOf("alice") },
            { value: 30000, lock: lockOf("alice") },
            { value: 50000, lock: lockOf("alice") },
            { value: 20000, lock: lockOf("bob") },
        ],
        coinbaseHeight: 0,
    };
    ledger.apply(funding);
    const id = txid(funding);
    return { ledger, funding, aliceKeys: [0, 1, 2].map((n) => keyOf(id, n)) };
}

/** A plain payment: spend the given outputs, pay `to`, return the rest minus the fee as change to `from`. Used by tests and scenarios. */
export function pay(ledger: Ledger, from: Owner, to: Owner, amount: number, fee: number, useKeys: string[]): Tx {
    const ins = useKeys.map((k) => ({ txid: k.split(":")[0], vout: Number(k.split(":")[1]), pubkey: "", sig: "" }));
    const total = useKeys.reduce((s, k) => s + (ledger.utxos.get(k)?.value ?? 0), 0);
    const outs: TxOut[] = [{ value: amount, lock: lockOf(to) }];
    if (total - amount - fee > 0) outs.push({ value: total - amount - fee, lock: lockOf(from) });
    return signTx({ ins, outs }, [from]);
}

export const rawKeyBytes = (o: Owner): Uint8Array => bytesFromBig(DEMO_KEYS[o], 32);
export const demoPublicPoint = (o: Owner) => publicPoint(DEMO_KEYS[o]);

/** Sign a 32-byte digest as an owner (compact hex), and check such a signature against the owner's public key. */
export const signDigestAs = (o: Owner, digest: Uint8Array): string => sigToCompact(sign(DEMO_KEYS[o], digest));
export function verifyDigestAs(o: Owner, digest: Uint8Array, sigHex: string): boolean {
    const sig = sigFromCompact(sigHex);
    return !!sig && verify(demoPublicPoint(o), digest, sig);
}
