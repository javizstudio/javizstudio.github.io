"use client";

import { useMemo } from "react";
import { analyse, type Analysis, type Decision } from "../../poker-school/analysis";
import { cardsPretty } from "../../poker-school/cards";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const fmt = (x: number) => (Math.round(x * 10) / 10).toString();

const GRADE = {
    good: { text: "Good", color: "border-[#22c55e] bg-[#22c55e]/10" },
    close: { text: "Close", color: "border-[#f59e0b] bg-[#f59e0b]/10" },
    costly: { text: "Costly", color: "border-[#ef4444] bg-[#ef4444]/10" },
} as const;

/** Equity bar with the equity you need marked on it */
export function EquityBar({ equity, needed }: { equity: number; needed: number | null }) {
    return (
        <div className="relative h-6 w-full overflow-hidden rounded-full bg-[#1e293b]" role="img" aria-label={`Equity ${pct(equity)}${needed !== null ? `, needed ${pct(needed)}` : ""}`}>
            <div className="h-full bg-[#22c55e]" style={{ width: `${Math.min(100, equity * 100)}%` }} />
            {needed !== null && <div className="absolute inset-y-0 w-0.5 bg-[#facc15]" style={{ left: `${Math.min(100, needed * 100)}%` }} title="equity needed to call" />}
            <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-white">equity {pct(equity)}</span>
        </div>
    );
}

export function AnalysisCard({ d, a, label }: { d: Decision; a: Analysis; label: string }) {
    const g = GRADE[a.grade];
    const rows: [string, number | null][] = [
        ["Fold", 0],
        ["Check", a.ev.check],
        ["Call", a.ev.call],
        [`${d.toCall === 0 ? "Bet" : "Raise"} ${a.raiseTo} (fold chance ${pct(a.foldFreq)})`, a.ev.raise],
    ];
    return (
        <div className={`flex flex-col gap-2 rounded-xl border-2 p-3 ${g.color}`}>
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">
                    <span className="capitalize">{d.street}</span>: you {label}
                </span>
                <span className="rounded-full bg-black/30 px-2 text-xs font-bold">{g.text}</span>
                <span className="ml-auto text-sm">
                    {cardsPretty(d.hole)}
                    {d.board.length ? ` | ${cardsPretty(d.board)}` : ""} · pot {d.pot}, to call {d.toCall}
                </span>
            </div>
            <EquityBar equity={a.equity} needed={a.needed} />
            <table className="w-full text-sm">
                <tbody>
                    {rows
                        .filter(([, v]) => v !== null)
                        .map(([name, v]) => (
                            <tr key={name} className={v === a.bestEv ? "font-bold" : ""}>
                                <td className="py-0.5">{name}</td>
                                <td className="text-right">
                                    {(v as number) >= 0 ? "+" : ""}
                                    {fmt(v as number)} chips
                                </td>
                            </tr>
                        ))}
                </tbody>
            </table>
            <p className="text-sm">{a.text}</p>
        </div>
    );
}

/** The analysis of every decision you made in one hand */
export default function HandAnalysis({ decisions, seed }: { decisions: Decision[]; seed: number }) {
    const items = useMemo(() => decisions.map((d, k) => ({ d, a: analyse(d, seed + k) })), [decisions, seed]);
    if (!decisions.length) return <p className="text-sm text-muted-foreground">You made no decisions in this hand.</p>;
    const labelOf = (d: Decision) => (d.action === "fold" ? "folded" : d.action === "check" ? "checked" : d.action === "call" ? `called ${d.amount}` : d.action === "bet" ? `bet ${d.amount}` : `raised (put in ${d.amount})`);
    return (
        <div className="flex flex-col gap-3">
            {items.map(({ d, a }, k) => (
                <AnalysisCard key={k} d={d} a={a} label={labelOf(d)} />
            ))}
            <p className="text-xs text-muted-foreground">Equity here is against random hands, so it is an upper bound when an opponent has bet. The raise line assumes a 35% chance to win the pot right away. These are guides for learning, not verdicts.</p>
        </div>
    );
}
