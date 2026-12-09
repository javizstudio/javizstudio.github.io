"use client";

import { fmtOhms } from "../../circuit-lab/engine";
import type { Reading } from "../../circuit-lab/levels";

/** Slope of the best line through the origin (I = k V), so R = 1 / k */
export function fitLine(rs: Reading[]): number | null {
    let sxy = 0;
    let sxx = 0;
    for (const r of rs) {
        sxy += r.v * r.i;
        sxx += r.v * r.v;
    }
    return sxx > 0 ? sxy / sxx : null;
}

export default function Notebook({ readings, onRecord, onClear, note }: { readings: Reading[]; onRecord: () => void; onClear: () => void; note: string }) {
    const W = 300;
    const H = 190;
    const m = { l: 44, r: 12, t: 12, b: 32 };
    const maxV = Math.max(6, ...readings.map((r) => r.v));
    const maxI = Math.max(0.02, ...readings.map((r) => r.i)) * 1.15;
    const X = (v: number) => m.l + (v / maxV) * (W - m.l - m.r);
    const Y = (i: number) => H - m.b - (i / maxI) * (H - m.t - m.b);
    const k = fitLine(readings);
    return (
        <section className="card-pop flex flex-col gap-2 p-3">
            <div className="flex items-center gap-2">
                <p className="flex-1 font-bold">📓 Lab notebook</p>
                <button type="button" onClick={onRecord} className="btn-chunky btn-chunky-primary !px-3 !py-1 text-sm">
                    Record reading
                </button>
                <button type="button" onClick={onClear} className="rounded-lg border-2 border-border px-2 py-1 text-xs font-bold hover:bg-accent" disabled={!readings.length}>
                    Clear
                </button>
            </div>
            {note && <p className="text-xs text-muted-foreground">{note}</p>}
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label="Graph of current against voltage">
                {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                    <g key={f}>
                        <line x1={m.l} x2={W - m.r} y1={Y(f * maxI)} y2={Y(f * maxI)} stroke="#1e293b" />
                        <text x={m.l - 5} y={Y(f * maxI) + 4} fontSize={9} fill="#94a3b8" textAnchor="end">
                            {(f * maxI * 1000).toFixed(0)}
                        </text>
                        <line y1={m.t} y2={H - m.b} x1={X(f * maxV)} x2={X(f * maxV)} stroke="#1e293b" />
                        <text x={X(f * maxV)} y={H - m.b + 12} fontSize={9} fill="#94a3b8" textAnchor="middle">
                            {(f * maxV).toFixed(1)}
                        </text>
                    </g>
                ))}
                <text x={W / 2} y={H - 4} fontSize={10} fill="#cbd5e1" textAnchor="middle">
                    voltage (V)
                </text>
                <text x={10} y={H / 2} fontSize={10} fill="#cbd5e1" textAnchor="middle" transform={`rotate(-90 10 ${H / 2})`}>
                    current (mA)
                </text>
                {k !== null && readings.length >= 2 && <line x1={X(0)} y1={Y(0)} x2={X(maxV)} y2={Y(k * maxV)} stroke="#f97316" strokeWidth={2} strokeDasharray="5 4" />}
                {readings.map((r, n) => (
                    <circle key={n} cx={X(r.v)} cy={Y(r.i)} r={4.5} fill="#38bdf8" stroke="#0f172a" strokeWidth={1.5} />
                ))}
            </svg>
            <p className="text-xs text-muted-foreground">
                {readings.length} reading{readings.length === 1 ? "" : "s"}.{k !== null && readings.length >= 2 ? ` The line's slope is I ÷ V = ${(k * 1000).toFixed(1)} mA per volt, so R = V ÷ I ≈ ${fmtOhms(1 / k)}.` : " Each point is one (V, I) pair."}
            </p>
        </section>
    );
}
