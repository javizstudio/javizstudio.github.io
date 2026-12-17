"use client";

import { useEffect, useState } from "react";
import type { Item } from "../../nature-lab/data";
import { POP_MONTHS, simulate, type Removed } from "../../nature-lab/nature";
import { Art } from "./Art";
import type { BoardProps } from "./drag";

export const LINE_COLOURS = ["#16a34a", "#a16207", "#dc2626"];
const CW = 600;
const CH = 250;

/** Lines for grass, rabbits and foxes, drawn up to month `upto` */
export function PopChart({ series, upto, names }: { series: number[][]; upto: number; names: [Item, Item, Item] }) {
    const x = (m: number) => 44 + (m / POP_MONTHS) * (CW - 64);
    const y = (v: number) => CH - 34 - (v / 100) * (CH - 64);
    return (
        <svg viewBox={`0 0 ${CW} ${CH}`} className="w-full rounded-2xl bg-white" role="img" aria-label="Chart of how many grass, rabbits and foxes there are over 60 months">
            {[0, 25, 50, 75, 100].map((v) => (
                <g key={v}>
                    <line x1={44} x2={CW - 20} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth={1.5} />
                    <text x={38} y={y(v) + 4} textAnchor="end" fontSize={12} fill="#475569">
                        {v}
                    </text>
                </g>
            ))}
            {[0, 20, 40, 60].map((m) => (
                <text key={m} x={x(m)} y={CH - 16} textAnchor="middle" fontSize={12} fill="#475569">
                    {m}
                </text>
            ))}
            <text x={(CW + 24) / 2} y={CH - 2} textAnchor="middle" fontSize={12} fill="#475569">
                months
            </text>
            {[0, 1, 2].map((s) => (
                <polyline key={s} fill="none" stroke={LINE_COLOURS[s]} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" points={series.slice(0, Math.max(0, upto) + 1).map((row, m) => `${x(m)},${y(row[s])}`).join(" ")} />
            ))}
            {[0, 1, 2].map((s) => (
                <g key={s}>
                    <rect x={60 + s * 150} y={8} width={16} height={6} rx={3} fill={LINE_COLOURS[s]} />
                    <text x={82 + s * 150} y={16} fontSize={13} fontWeight="bold" fill="#0f172a">
                        {names[s].label}
                    </text>
                </g>
            ))}
        </svg>
    );
}

export default function WhatIfBoard({ level, state, setState, win, onCheck, sound }: BoardProps<"whatif">) {
    const [upto, setUpto] = useState(-1);
    const [running, setRunning] = useState(false);
    const series = simulate(state.removed);

    useEffect(() => {
        if (!running) return;
        const t = setInterval(() => setUpto((u) => Math.min(POP_MONTHS, u + 1)), 70);
        return () => clearInterval(t);
    }, [running]);
    useEffect(() => {
        if (running && upto >= POP_MONTHS) {
            const t = setTimeout(() => {
                setRunning(false);
                onCheck({ kind: "whatif", removed: state.removed });
            }, 400);
            return () => clearTimeout(t);
        }
    }, [running, upto, onCheck, state.removed]);

    const choose = (removed: Removed) => {
        if (running || win) return;
        setUpto(-1);
        setState({ kind: "whatif", removed });
        sound("pop");
    };
    const options: { id: Removed; item: Item | null }[] = [{ id: -1, item: null }, ...level.names.map((item, i) => ({ id: i as Removed, item }))];
    const done = upto >= POP_MONTHS;
    const last = series[series.length - 1];
    return (
        <div className="flex flex-col gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#dcfce7] p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {options.map(({ id, item }) => (
                    <button key={id} type="button" disabled={running || win} onClick={() => choose(id)} aria-pressed={state.removed === id} className={`flex flex-col items-center gap-1 rounded-2xl border-4 p-2 text-sm font-bold ${state.removed === id ? "border-[#f97316] bg-[#ffedd5]" : "border-[#e2e8f0] bg-white"}`}>
                        {item ? <Art art={item.art} size={40} /> : <Art art="🌍" size={40} />}
                        <span className="leading-tight">{item ? `Take away: ${item.label}` : "Take nothing away"}</span>
                    </button>
                ))}
            </div>
            <PopChart series={series} upto={upto} names={level.names} />
            <button
                type="button"
                disabled={running || win}
                onClick={() => {
                    setUpto(0);
                    setRunning(true);
                }}
                className="btn-chunky btn-chunky-primary self-center"
            >
                {running ? "Running..." : "▶ Run 5 years"}
            </button>
            {done && (
                <p className="rounded-2xl bg-white/80 p-3 text-center text-sm font-bold">
                    After 5 years: {level.names.map((n, i) => `${n.label} ${Math.round(series[0][i])} → ${Math.round(last[i])}`).join(", ")}
                </p>
            )}
            <p className="text-center text-xs font-semibold text-[#166534]">A simple model with made-up numbers. Real nature has many more links.</p>
        </div>
    );
}
