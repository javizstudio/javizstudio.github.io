"use client";

import { useMemo, useState } from "react";
import { probBehind, riskOfRuin, simulatePath } from "../../poker-school/bankroll";

const COLORS = ["#38bdf8", "#f472b6", "#a3e635", "#fbbf24", "#c084fc", "#fb7185", "#2dd4bf", "#f97316", "#818cf8", "#e879f9"];

/** Ten players with the same skill play the same number of hands. Look how far apart they end up. */
export default function BankrollLab() {
    const [winrate, setWinrate] = useState(5);
    const [sd, setSd] = useState(80);
    const [thousand, setThousand] = useState(20);
    const [seed, setSeed] = useState(1);
    const units = thousand * 10;
    const paths = useMemo(() => Array.from({ length: 10 }, (_, i) => simulatePath(seed * 100 + i, units, winrate, sd)), [seed, units, winrate, sd]);
    const all = paths.flat();
    const lo = Math.min(...all, 0);
    const hi = Math.max(...all, 1);
    const X = (i: number) => 8 + (i / units) * 584;
    const Y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * 164;
    const behind = paths.filter((p) => p[units] < 0).length;
    const expected = winrate * units;
    return (
        <div className="card-pop flex flex-col gap-2 p-3">
            <h3 className="font-bold">📈 Variance lab: ten players, the same skill</h3>
            <svg viewBox="0 0 600 180" className="w-full rounded-lg bg-[#0f172a]" role="img" aria-label="Ten simulated bankroll paths with the same winrate">
                <line x1="8" x2="592" y1={Y(0)} y2={Y(0)} stroke="#64748b" strokeDasharray="4 4" />
                <line x1="8" y1={Y(0)} x2="592" y2={Y(expected)} stroke="#4ade80" strokeWidth="2" strokeDasharray="2 3" />
                {paths.map((p, k) => (
                    <polyline key={k} fill="none" stroke={COLORS[k]} strokeWidth="1.4" points={p.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")} />
                ))}
                <text x="12" y="14" fontSize="10" fill="#94a3b8">
                    big blinds won
                </text>
                <text x="590" y={Math.max(14, Math.min(172, Y(expected) - 4))} fontSize="10" fill="#4ade80" textAnchor="end">
                    average
                </text>
            </svg>
            <div className="grid gap-2 text-sm sm:grid-cols-3">
                <label className="flex flex-col">
                    Winrate: {winrate} bb/100
                    <input type="range" min={0} max={10} step={1} value={winrate} onChange={(e) => setWinrate(Number(e.target.value))} />
                </label>
                <label className="flex flex-col">
                    Swings (sd): {sd} bb/100
                    <input type="range" min={40} max={120} step={10} value={sd} onChange={(e) => setSd(Number(e.target.value))} />
                </label>
                <label className="flex flex-col">
                    Hands: {thousand},000
                    <input type="range" min={5} max={100} step={5} value={thousand} onChange={(e) => setThousand(Number(e.target.value))} />
                </label>
            </div>
            <p className="text-sm">
                {behind} of 10 are below zero at the end. Theory says {Math.round(probBehind(winrate || 0.0001, sd, units) * 100)}% of them should be. The risk of ever losing 2,000 bb (20 buy-ins) is about {Math.round(riskOfRuin(2000, winrate, sd) * 100)}%.
            </p>
            <button type="button" onClick={() => setSeed((s) => s + 1)} className="self-start rounded-xl border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                🎲 Roll again
            </button>
        </div>
    );
}
