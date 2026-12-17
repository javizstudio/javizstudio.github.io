"use client";

import { useMemo, useState } from "react";
import { SCENARIOS, SCRIPT_TX_DIGEST, runScenario } from "../../bitcoin-lab/scenes";
import { buildAndRun } from "../../bitcoin-lab/missions";
import { sfx } from "../../bitcoin-lab/sound";
import { type Owner, OWNERS, OWNER_ICON, OWNER_NAME, lockOf, pubkeyOf, runP2PKH, signDigestAs, startingLedger } from "../../bitcoin-lab/utxo";
import { Box, Btn, Mono, Note, short, type LabProps } from "./ui";

type OutRow = { who: "bob" | "alice" | "carol" | "mallory"; amount: string };
const fmt = (n: number) => n.toLocaleString("en-US");

/** Missions 16 and 17: build a transaction from Alice's coins. */
export function TxLab({ onAnswer }: LabProps) {
    const { ledger, aliceKeys } = useMemo(() => startingLedger(), []);
    const coins = aliceKeys.map((k) => ({ idx: aliceKeys.indexOf(k), value: ledger.utxos.get(k)!.value }));
    const [ins, setIns] = useState<number[]>([]);
    const [rows, setRows] = useState<OutRow[]>([{ who: "bob", amount: "" }]);
    const [verdict, setVerdict] = useState<{ ok: boolean; text: string } | null>(null);
    const report = (i: number[], r: OutRow[]) =>
        onAnswer({
            ins: i.map(String),
            outs: r.filter((x) => /^\d+$/.test(x.amount) && Number(x.amount) > 0).map((x) => `${x.who}:${Number(x.amount)}`),
        });
    const total = ins.reduce((s, i) => s + coins[i].value, 0);
    const out = rows.reduce((s, r) => s + (/^\d+$/.test(r.amount) ? Number(r.amount) : 0), 0);
    const fee = total - out;
    const update = (i: number[], r: OutRow[]) => {
        setIns(i);
        setRows(r);
        setVerdict(null);
        report(i, r);
    };
    const broadcast = () => {
        const a = { ins: ins.map(String), outs: rows.filter((x) => /^\d+$/.test(x.amount) && Number(x.amount) > 0).map((x) => `${x.who}:${Number(x.amount)}`) };
        const r = buildAndRun(a);
        if (r.ok) {
            sfx.chime();
            setVerdict({ ok: true, text: `Accepted by the network. The fee is ${fmt(r.fee)} satoshis.` });
        } else {
            sfx.thud();
            setVerdict({ ok: false, text: r.message });
        }
    };
    return (
        <div className="space-y-3">
            <Box title="Alice's coins (unspent outputs). Tap to spend them as inputs.">
                <div className="flex flex-wrap gap-2">
                    {coins.map((c) => (
                        <button
                            key={c.idx}
                            type="button"
                            aria-pressed={ins.includes(c.idx)}
                            onClick={() => update(ins.includes(c.idx) ? ins.filter((x) => x !== c.idx) : [...ins, c.idx], rows)}
                            className={`rounded-2xl border-2 px-3 py-2 text-sm font-semibold ${ins.includes(c.idx) ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}
                        >
                            🪙 {fmt(c.value)} sat
                            <span className="block text-[11px] font-normal text-muted-foreground">output #{c.idx}</span>
                        </button>
                    ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Alice&apos;s balance is just the sum of her coins: {fmt(coins.reduce((s, c) => s + c.value, 0))} sat. A coin is spent whole.</p>
            </Box>
            <Box title="Outputs: who gets what">
                <div className="space-y-2">
                    {rows.map((r, i) => (
                        <div key={i} className="flex items-center gap-2">
                            <select
                                value={r.who}
                                onChange={(e) => update(ins, rows.map((x, j) => (j === i ? { ...x, who: e.target.value as OutRow["who"] } : x)))}
                                aria-label={`Output ${i + 1} goes to`}
                                className="rounded-lg border-2 border-border bg-card px-2 py-1 text-sm"
                            >
                                {OWNERS.map((o) => (
                                    <option key={o} value={o}>
                                        {OWNER_ICON[o]} {OWNER_NAME[o]}
                                    </option>
                                ))}
                            </select>
                            <input
                                inputMode="numeric"
                                value={r.amount}
                                onChange={(e) => update(ins, rows.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(/[^0-9]/g, "") } : x)))}
                                aria-label={`Output ${i + 1} amount in satoshis`}
                                placeholder="amount"
                                className="w-32 rounded-lg border-2 border-border bg-background px-2 py-1 font-mono text-sm"
                            />
                            <span className="text-xs text-muted-foreground">sat</span>
                            {rows.length > 1 && (
                                <button type="button" aria-label="Remove output" onClick={() => update(ins, rows.filter((_, j) => j !== i))} className="text-lg">
                                    ✕
                                </button>
                            )}
                        </div>
                    ))}
                </div>
                <div className="mt-2">
                    <Btn onClick={() => update(ins, [...rows, { who: "alice", amount: "" }])}>+ Add output</Btn>
                </div>
            </Box>
            <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <Box title="Inputs">
                    <b>{fmt(total)}</b>
                </Box>
                <Box title="Outputs">
                    <b>{fmt(out)}</b>
                </Box>
                <Box title="Fee = in − out">
                    <b className={fee < 0 ? "text-[#b91c1c]" : ""}>{fmt(fee)}</b>
                </Box>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <Btn onClick={broadcast} tone="go" disabled={ins.length === 0}>
                    📡 Sign with Alice&apos;s key and broadcast
                </Btn>
                <Btn onClick={() => update([], [{ who: "bob", amount: "" }])}>↺ Clear</Btn>
            </div>
            {verdict && <Note tone={verdict.ok ? "good" : "bad"}>{verdict.ok ? "✅ " : "❌ "}{verdict.text}</Note>}
            {verdict?.ok && <p className="text-xs text-muted-foreground">The goal check (below the mission) also looks at who is paid and how much the fee is.</p>}
        </div>
    );
}

/** Mission 18: try four cheats against the real rules. */
export function RejectsLab({ onAnswer }: LabProps) {
    const [tried, setTried] = useState<string[]>([]);
    const [results, setResults] = useState<Record<string, string>>({});
    const run = (code: (typeof SCENARIOS)[number]["code"]) => {
        const r = runScenario(code);
        sfx.thud();
        const text = r.ok ? "Accepted?! That should not happen." : `Rejected (${r.code}). ${r.message}`;
        setResults({ ...results, [code]: text });
        const next = tried.includes(code) ? tried : [...tried, code];
        setTried(next);
        onAnswer({ tried: next });
    };
    return (
        <div className="space-y-3">
            <p className="text-sm">Each button builds a cheating transaction and sends it to a node that runs the real checks, including real ECDSA signature checks.</p>
            {SCENARIOS.map((s) => (
                <Box key={s.code} title={s.title}>
                    <p className="text-sm">{s.story}</p>
                    <div className="mt-2 flex items-center gap-2">
                        <Btn onClick={() => run(s.code)} tone="warn">
                            😈 Try it
                        </Btn>
                        {tried.includes(s.code) && <span aria-hidden="true">✅</span>}
                    </div>
                    {results[s.code] && <p className="mt-2 rounded-lg bg-coral/20 px-2 py-1 text-sm">🚫 {results[s.code]}</p>}
                </Box>
            ))}
        </div>
    );
}

function PickOwner({ label, value, onPick }: { label: string; value: Owner; onPick: (o: Owner) => void }) {
    return (
        <fieldset className="rounded-2xl border-2 border-border bg-background p-2">
            <legend className="px-1 text-xs font-bold uppercase text-muted-foreground">{label}</legend>
            <div className="flex flex-wrap gap-1">
                {OWNERS.map((o) => (
                    <button key={o} type="button" aria-pressed={value === o} onClick={() => onPick(o)} className={`rounded-full border-2 px-2 py-1 text-sm font-semibold ${value === o ? "border-primary bg-primary/15" : "border-border bg-card"}`}>
                        {OWNER_ICON[o]} {OWNER_NAME[o]}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

/** Mission 19: unlock Bob's coin with a key and a signature. */
export function ScriptLab({ onAnswer }: LabProps) {
    const [pk, setPk] = useState<Owner>("alice");
    const [sg, setSg] = useState<Owner>("alice");
    const run = useMemo(() => runP2PKH(lockOf("bob"), pubkeyOf(pk), signDigestAs(sg, SCRIPT_TX_DIGEST), SCRIPT_TX_DIGEST), [pk, sg]);
    const choose = (p: Owner, s: Owner) => {
        setPk(p);
        setSg(s);
        onAnswer({ pubkey: p, sig: s });
    };
    return (
        <div className="space-y-3">
            <Box title="The coin to unlock">
                <p className="text-sm">20,000 sat locked to Bob&apos;s public key hash:</p>
                <Mono>{lockOf("bob")}</Mono>
                <p className="mt-1 text-xs text-muted-foreground">Locking script: OP_DUP OP_HASH160 &lt;that hash&gt; OP_EQUALVERIFY OP_CHECKSIG</p>
            </Box>
            <PickOwner label="Public key you show" value={pk} onPick={(o) => choose(o, sg)} />
            <PickOwner label="Signature you provide (made with this person's key)" value={sg} onPick={(o) => choose(pk, o)} />
            <ol className="space-y-1">
                {run.steps.map((s, i) => (
                    <li key={i} className="rounded-xl border-2 border-border bg-background p-2 text-sm">
                        <span className="font-mono font-bold">{s.op}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{s.note}</span>
                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">stack: [ {s.stack.map((x) => short(x, 6)).join(" | ")} ]</p>
                    </li>
                ))}
            </ol>
            {run.ok ? <Note tone="good">✅ The script succeeds. The coin is unlocked.</Note> : <Note tone="bad">❌ {run.failure}</Note>}
            <p className="text-xs text-muted-foreground">Simplified view: the stack contents are shortened and we do not show the exact script bytes. Real Bitcoin signs a more careful hash of the transaction.</p>
        </div>
    );
}
