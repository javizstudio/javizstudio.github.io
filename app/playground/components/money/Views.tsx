"use client";

import { useState } from "react";
import { money, toCents } from "../../money-manager/finance";
import { checkAsk, checkPick, type AskLevel, type Control, type LabLevel, type Params, type PickLevel, type Verdict } from "../../money-manager/levels";
import { LineChart } from "./Charts";

export function VerdictBox({ v }: { v: Verdict | null }) {
    if (!v) return null;
    return (
        <p className={`rounded-xl border-2 p-3 font-semibold ${v.ok ? "border-[#22c55e] bg-[#22c55e]/10" : "border-[#f59e0b] bg-[#f59e0b]/10"}`} role="status">
            {v.ok ? "✅ " : "❌ "}
            {v.why}
        </p>
    );
}

function StepsList({ steps, table }: { steps: string[]; table?: { head: string[]; rows: string[][] } }) {
    return (
        <div className="rounded-xl bg-muted/40 p-3 text-sm">
            <p className="mb-1 font-bold">The maths</p>
            <ol className="list-decimal pl-5 font-mono leading-relaxed">
                {steps.map((s, i) => (
                    <li key={i}>{s}</li>
                ))}
            </ol>
            {table && <Table head={table.head} rows={table.rows} />}
        </div>
    );
}

export function Table({ head, rows }: { head: string[]; rows: string[][] }) {
    return (
        <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
                <thead>
                    <tr className="text-left">
                        {head.map((h) => (
                            <th key={h} className="border-b border-border px-2 py-1">
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r, i) => (
                        <tr key={i}>
                            {r.map((c, k) => (
                                <td key={k} className={`px-2 py-1 ${k > 0 ? "font-mono" : "font-semibold"}`}>
                                    {c}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/** Turns what the player typed into a number. Currency signs, commas, spaces and a % sign are ignored. */
export function parseTyped(s: string): number {
    const t = s.replace(/[\s,£$€¥₹%]/g, "");
    if (!/^-?\d*\.?\d+$/.test(t)) return NaN;
    return Number(t);
}

export function AskView({ level, sym, onVerdict }: { level: AskLevel; sym: string; onVerdict: (v: Verdict) => void }) {
    const [typed, setTyped] = useState("");
    const [verdict, setVerdict] = useState<Verdict | null>(null);
    const value = parseTyped(typed);
    const unitHint = level.unit === "money" ? `Type an amount, like ${level.answer >= 100 ? "1234.56" : "7.89"}. Currency signs and commas are fine.` : level.unit === "pct" ? "Type the percent as a number, like 12.5." : level.unit === "months" ? "Type a whole number of months." : "Type a number.";
    function check() {
        const v = checkAsk(level, value);
        setVerdict(v);
        if (Number.isFinite(value)) onVerdict(v);
    }
    return (
        <section className="card-pop flex flex-col gap-3 p-4">
            <p className="text-lg font-semibold leading-relaxed">{level.prompt}</p>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    check();
                }}
                className="flex flex-wrap items-center gap-2"
            >
                {level.unit === "money" && <span className="font-bold">{sym}</span>}
                <input value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="decimal" aria-label="Your answer" placeholder="your answer" className="w-44 rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-lg" />
                {level.unit === "pct" && <span className="font-bold">%</span>}
                {level.unit === "months" && <span className="font-bold">months</span>}
                <button type="submit" disabled={!Number.isFinite(value)} className="btn-chunky btn-chunky-primary">
                    Check
                </button>
            </form>
            <p className="text-xs text-muted-foreground">{unitHint}</p>
            <VerdictBox v={verdict} />
            {verdict?.ok && <StepsList steps={level.steps} table={level.table} />}
            {verdict && !verdict.ok && (
                <details className="text-sm">
                    <summary className="cursor-pointer font-semibold">Show the formula</summary>
                    <StepsList steps={level.steps} />
                </details>
            )}
        </section>
    );
}

export function PickView({ level, onVerdict }: { level: PickLevel; onVerdict: (v: Verdict) => void }) {
    const [choice, setChoice] = useState<number | null>(null);
    const v = choice === null ? null : checkPick(level, choice);
    return (
        <section className="card-pop flex flex-col gap-3 p-4">
            <p className="text-lg font-semibold leading-relaxed">{level.prompt}</p>
            <div className="flex flex-col gap-2">
                {level.options.map((o, i) => (
                    <button
                        key={o}
                        type="button"
                        onClick={() => {
                            setChoice(i);
                            onVerdict(checkPick(level, i));
                        }}
                        className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${choice === i ? (i === level.correct ? "border-[#22c55e] bg-[#22c55e]/15" : "border-[#f59e0b] bg-[#f59e0b]/15") : "border-border bg-card hover:bg-accent"}`}
                    >
                        {o}
                    </button>
                ))}
            </div>
            <VerdictBox v={v} />
        </section>
    );
}

const fmtValue = (c: Control, v: number, sym: string) => {
    if (c.options) return c.options.find((o) => o.value === v)?.label ?? String(v);
    switch (c.unit) {
        case "$": return money(toCents(v), sym, false);
        case "%": return `${Number.isInteger(c.step ?? 1) ? v : v.toFixed(2)}%`;
        case "yrs": return `${v} years`;
        case "mo": return `${v} months`;
        case "age": return `age ${v}`;
        default: return String(v);
    }
};

export function LabView({ level, sym, onVerdict }: { level: LabLevel; sym: string; onVerdict: (v: Verdict) => void }) {
    const [p, setP] = useState<Params>(level.start);
    const [verdict, setVerdict] = useState<Verdict | null>(null);
    const shown = level.show(p, sym);
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <section className="card-pop flex flex-col gap-3 p-4">
                <h3 className="text-lg font-bold">Your settings</h3>
                {level.controls.map((c) =>
                    c.options ? (
                        <fieldset key={c.key} className="flex flex-col gap-1">
                            <legend className="text-sm font-semibold">{c.label}</legend>
                            {c.options.map((o) => (
                                <label key={o.value} className="flex items-center gap-2 text-sm">
                                    <input
                                        type="radio"
                                        name={c.key}
                                        checked={p[c.key] === o.value}
                                        onChange={() => {
                                            setP({ ...p, [c.key]: o.value });
                                            setVerdict(null);
                                        }}
                                        className="h-4 w-4 accent-[#22c55e]"
                                    />
                                    {o.label}
                                </label>
                            ))}
                        </fieldset>
                    ) : (
                        <label key={c.key} className="flex flex-col gap-1">
                            <span className="flex items-baseline justify-between text-sm font-semibold">
                                <span>{c.label}</span>
                                <span className="font-mono">{fmtValue(c, p[c.key], sym)}</span>
                            </span>
                            <input
                                type="range"
                                min={c.min}
                                max={c.max}
                                step={c.step}
                                value={p[c.key]}
                                onChange={(e) => {
                                    setP({ ...p, [c.key]: Number(e.target.value) });
                                    setVerdict(null);
                                }}
                                className="w-full accent-[#22c55e]"
                                aria-label={c.label}
                            />
                        </label>
                    ),
                )}
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            const v = level.check(p);
                            setVerdict(v);
                            onVerdict(v);
                        }}
                        className="btn-chunky btn-chunky-primary"
                    >
                        ✔ Check my answer
                    </button>
                </div>
                <VerdictBox v={verdict} />
            </section>
            <section className="card-pop flex flex-col gap-3 p-4" aria-live="polite">
                <h3 className="text-lg font-bold">What happens</h3>
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                    {shown.rows.map((r) => (
                        <div key={r.label} className="contents">
                            <dt>{r.label}</dt>
                            <dd className={`text-right font-mono font-bold ${r.tone === "good" ? "text-[#15803d]" : r.tone === "bad" ? "text-[#b91c1c]" : ""}`}>{r.value}</dd>
                        </div>
                    ))}
                </dl>
                {shown.chart && <LineChart spec={shown.chart} sym={sym} />}
                {shown.table && <Table head={shown.table.head} rows={shown.table.rows} />}
                <details className="text-sm">
                    <summary className="cursor-pointer font-semibold">Show the maths</summary>
                    <StepsList steps={shown.steps} />
                </details>
            </section>
        </div>
    );
}
