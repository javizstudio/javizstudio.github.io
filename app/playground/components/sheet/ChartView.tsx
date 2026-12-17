"use client";

import { chartData, type ChartSpec } from "../../sheet-school/book";
import { parseRange } from "../../sheet-school/refs";
import type { Sheet } from "../../sheet-school/sheet";

const COLORS = ["#2563eb", "#f97316", "#16a34a", "#9333ea", "#e11d48", "#0891b2", "#ca8a04", "#64748b"];

/** A "nice" top value for the y axis, and the tick step */
function niceMax(max: number): { top: number; step: number } {
    if (max <= 0) return { top: 1, step: 0.25 };
    const mag = 10 ** Math.floor(Math.log10(max));
    const n = max / mag;
    const top = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
    return { top, step: top / 5 };
}

const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : String(Math.round(n * 100) / 100));
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** Column, line and pie charts as SVG. */
export function ChartView({ sheet, spec }: { sheet: Sheet; spec: ChartSpec }) {
    const g = parseRange(spec.range);
    const data = g && chartData(sheet, g);
    if (!data) return <p className="text-sm">There is nothing to draw in {spec.range}.</p>;
    const W = 420;
    const H = 250;
    const L = 46;
    const R = 10;
    const T = 14;
    const B = 44;
    const legend = data.series.length > 1 || spec.type === "pie";

    if (spec.type === "pie") {
        const s = data.series[0];
        const pos = s.values.map((v) => Math.max(0, v));
        const total = pos.reduce((a, b) => a + b, 0);
        const cx = 110;
        const cy = 125;
        const rad = 90;
        let acc = -Math.PI / 2;
        return (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-xl" role="img" aria-label={`Pie chart of ${s.name}`}>
                {total === 0 ? (
                    <text x={cx} y={cy} textAnchor="middle" fontSize="12">
                        All zero
                    </text>
                ) : pos.length === 1 ? (
                    <circle cx={cx} cy={cy} r={rad} fill={COLORS[0]} />
                ) : (
                    pos.map((v, i) => {
                        const a0 = acc;
                        acc += (v / total) * Math.PI * 2;
                        const a1 = acc;
                        const large = a1 - a0 > Math.PI ? 1 : 0;
                        const d = `M${cx},${cy} L${cx + rad * Math.cos(a0)},${cy + rad * Math.sin(a0)} A${rad},${rad} 0 ${large} 1 ${cx + rad * Math.cos(a1)},${cy + rad * Math.sin(a1)} Z`;
                        return <path key={i} d={d} fill={COLORS[i % COLORS.length]} stroke="#fff" strokeWidth="2" />;
                    })
                )}
                {data.labels.map((l, i) => (
                    <g key={i} transform={`translate(230 ${24 + i * 20})`}>
                        <rect width="12" height="12" y="-10" rx="2" fill={COLORS[i % COLORS.length]} />
                        <text x="18" fontSize="12" fill="#0f172a">
                            {clip(l, 16)}: {fmt(s.values[i])} ({total ? Math.round((Math.max(0, s.values[i]) / total) * 100) : 0}%)
                        </text>
                    </g>
                ))}
            </svg>
        );
    }

    const max = Math.max(0, ...data.series.flatMap((s) => s.values));
    const min = Math.min(0, ...data.series.flatMap((s) => s.values));
    const { top, step } = niceMax(max);
    const lo = min < 0 ? -niceMax(-min).top : 0;
    const plotW = W - L - R;
    const plotH = H - T - B - (legend ? 18 : 0);
    const y = (v: number) => T + plotH - ((v - lo) / (top - lo)) * plotH;
    const n = data.labels.length;
    const band = plotW / n;
    const ticks: number[] = [];
    for (let v = lo; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    const k = data.series.length;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-xl" role="img" aria-label={`${spec.type} chart`}>
            {ticks.map((v) => (
                <g key={v}>
                    <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
                    <text x={L - 5} y={y(v) + 4} textAnchor="end" fontSize="10" fill="#475569">
                        {fmt(v)}
                    </text>
                </g>
            ))}
            <line x1={L} x2={L} y1={T} y2={T + plotH} stroke="#94a3b8" />
            <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#94a3b8" />
            {spec.type === "column"
                ? data.series.map((s, si) =>
                      s.values.map((v, i) => {
                          const bw = Math.min(40, (band * 0.8) / k);
                          const x = L + i * band + (band - bw * k) / 2 + si * bw;
                          return <rect key={`${si}-${i}`} x={x} y={Math.min(y(v), y(0))} width={bw - 1} height={Math.abs(y(v) - y(0))} fill={COLORS[si % COLORS.length]} rx="2" />;
                      }),
                  )
                : data.series.map((s, si) => (
                      <g key={si}>
                          <polyline fill="none" stroke={COLORS[si % COLORS.length]} strokeWidth="2.5" points={s.values.map((v, i) => `${L + band * (i + 0.5)},${y(v)}`).join(" ")} />
                          {s.values.map((v, i) => (
                              <circle key={i} cx={L + band * (i + 0.5)} cy={y(v)} r="3.5" fill={COLORS[si % COLORS.length]} />
                          ))}
                      </g>
                  ))}
            {data.labels.map((l, i) => (
                <text key={i} x={L + band * (i + 0.5)} y={T + plotH + 15} textAnchor="middle" fontSize="11" fill="#0f172a">
                    {clip(l, Math.max(3, Math.floor(band / 6)))}
                </text>
            ))}
            {legend &&
                data.series.map((s, si) => (
                    <g key={si} transform={`translate(${L + si * 110} ${H - 8})`}>
                        <rect width="10" height="10" y="-9" rx="2" fill={COLORS[si % COLORS.length]} />
                        <text x="14" fontSize="11" fill="#0f172a">
                            {clip(s.name, 14)}
                        </text>
                    </g>
                ))}
        </svg>
    );
}
