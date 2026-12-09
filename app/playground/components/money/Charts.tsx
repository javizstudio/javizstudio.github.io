"use client";

import type { ChartSpec } from "../../money-manager/levels";
import type { MonthRecord } from "../../money-manager/sim";
import { money } from "../../money-manager/finance";

const compact = (v: number, sym: string, isMoney: boolean) => {
    const a = Math.abs(v);
    const s = a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M` : a >= 1e4 ? `${Math.round(a / 1e3)}k` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}k` : String(Math.round(a));
    return `${v < 0 ? "-" : ""}${isMoney ? sym : ""}${s}`;
};

export function LineChart({ spec, sym, height = "h-48" }: { spec: ChartSpec; sym: string; height?: string }) {
    const W = 320;
    const H = 170;
    const L = 46;
    const R = 8;
    const T = 24;
    const B = 24;
    const all = spec.series.flatMap((s) => s.values);
    if (all.length === 0) return null;
    let lo = Math.min(...all, 0);
    let hi = Math.max(...all, 0);
    if (hi === lo) hi = lo + 1;
    const pad = (hi - lo) * 0.05;
    hi += pad;
    if (lo < 0) lo -= pad;
    const n = Math.max(...spec.series.map((s) => s.values.length));
    const x = (i: number) => L + (n <= 1 ? 0 : (i / (n - 1)) * (W - L - R));
    const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const ticks = [lo, (lo + hi) / 2, hi];
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={`${height} w-full rounded-lg bg-[#0f172a]`} role="img" aria-label={spec.title}>
            <text x={L} y="12" fontSize="9" fill="#e2e8f0" fontWeight="bold">
                {spec.title}
            </text>
            {ticks.map((t, i) => (
                <g key={i}>
                    <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#334155" strokeWidth="0.5" />
                    <text x={L - 4} y={y(t) + 3} fontSize="8" fill="#94a3b8" textAnchor="end">
                        {compact(t, sym, spec.money)}
                    </text>
                </g>
            ))}
            {lo < 0 && <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#64748b" strokeWidth="1" />}
            {spec.series.map((s) => (
                <polyline key={s.name} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? "4 3" : undefined} points={s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} />
            ))}
            <text x={W - R} y={H - 8} fontSize="8" fill="#94a3b8" textAnchor="end">
                {spec.xLabel} (0 to {n - 1})
            </text>
            {spec.series.map((s, i) => (
                <g key={s.name} transform={`translate(${W - R - 6 - (spec.series.length - i) * 74},4)`}>
                    <rect width="8" height="8" y="1" fill={s.color} rx="2" />
                    <text x="11" y="8" fontSize="8" fill="#cbd5e1">
                        {s.name}
                    </text>
                </g>
            ))}
        </svg>
    );
}

const PIECES: { key: string; label: string; color: string }[] = [
    { key: "needs", label: "Needs", color: "#3b82f6" },
    { key: "wants", label: "Fun", color: "#f59e0b" },
    { key: "shield", label: "Insurance and surprises", color: "#ef4444" },
    { key: "saved", label: "Savings", color: "#22c55e" },
    { key: "invested", label: "Investing", color: "#a855f7" },
    { key: "debt", label: "Debt payments", color: "#64748b" },
    { key: "kept", label: "Kept as cash", color: "#14b8a6" },
];

/** One month of cash flow: where the money came from and where it went. */
export function FlowBar({ rec, prevCash, sym }: { rec: MonthRecord; prevCash: number; sym: string }) {
    const change = rec.cash - prevCash;
    const parts: Record<string, number> = {
        needs: rec.needs,
        wants: rec.wants,
        shield: rec.premium + rec.oneOff,
        saved: rec.deposit,
        invested: rec.buy,
        debt: rec.cardPay + rec.loanPay,
        kept: Math.max(0, change),
    };
    const total = Object.values(parts).reduce((a, b) => a + b, 0) || 1;
    const inflow = rec.income + rec.bonus + rec.sold;
    return (
        <div className="flex flex-col gap-2">
            <p className="text-sm">
                <b>In:</b> {money(inflow, sym)} pay
                {rec.bonus > 0 && ` (with a ${money(rec.bonus, sym)} bonus)`}
                {rec.fromSavings > 0 && ` + ${money(rec.fromSavings, sym)} pulled from savings`}
                {rec.borrowed > 0 && ` + ${money(rec.borrowed, sym)} borrowed on the card`}
                {change < 0 && ` + ${money(-change, sym)} of cash on hand`}
            </p>
            <div className="flex h-6 w-full overflow-hidden rounded-full border border-border" role="img" aria-label="Where this month's money went">
                {PIECES.map((p) =>
                    parts[p.key] > 0 ? <div key={p.key} style={{ width: `${(parts[p.key] / total) * 100}%`, background: p.color }} title={`${p.label}: ${money(parts[p.key], sym)}`} /> : null,
                )}
            </div>
            <ul className="grid grid-cols-1 gap-x-4 gap-y-0.5 text-sm sm:grid-cols-2">
                {PIECES.filter((p) => parts[p.key] > 0).map((p) => (
                    <li key={p.key} className="flex items-center gap-2">
                        <span className="inline-block h-3 w-3 rounded-sm" style={{ background: p.color }} />
                        <span className="flex-1">{p.label}</span>
                        <span className="font-mono">{money(parts[p.key], sym)}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
