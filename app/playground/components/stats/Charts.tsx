"use client";

import type { ReactNode } from "react";
import { boxStats, mean, sd } from "../../stats-lab/describe";
import { normCdf, normPdf } from "../../stats-lab/math";
import { powerTwoProp, propCi } from "../../stats-lab/infer";
import { show, type Chart } from "../../stats-lab/types";

const W = 640;
const H = 300;
const L = 46;
const R = 18;
const T = 18;
const B = 40;
const INK = "#334155";
const GRID = "#e2e8f0";
const BLUE = "#3b82f6";
const DARK = "#1e3a8a";
const ORANGE = "#f97316";
const RED = "#dc2626";
const GREEN = "#16a34a";

const lin = (d0: number, d1: number, r0: number, r1: number) => (v: number) => (d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));

/** Round tick values like 0, 20, 40 */
export function niceTicks(lo: number, hi: number, count = 6): number[] {
    if (!(hi > lo)) return [lo];
    const raw = (hi - lo) / count;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const f = raw / pow;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
    const out: number[] = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v / step) * step);
    return out;
}
const fmtTick = (v: number) => (Math.abs(v) >= 1000 ? String(Math.round(v)) : String(Math.round(v * 1000) / 1000));

function Frame({ label, children }: { label: string; children: ReactNode }) {
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
            <rect x="0" y="0" width={W} height={H} rx="14" fill="#ffffff" />
            {children}
        </svg>
    );
}
function XAxis({ x, ticks, y = H - B, label }: { x: (v: number) => number; ticks: number[]; y?: number; label?: string }) {
    return (
        <g fontSize="12" fill={INK}>
            <line x1={L} x2={W - R} y1={y} y2={y} stroke={INK} />
            {ticks.map((t) => (
                <g key={t}>
                    <line x1={x(t)} x2={x(t)} y1={y} y2={y + 5} stroke={INK} />
                    <text x={x(t)} y={y + 18} textAnchor="middle">
                        {fmtTick(t)}
                    </text>
                </g>
            ))}
            {label && (
                <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fill="#64748b">
                    {label}
                </text>
            )}
        </g>
    );
}
function YAxis({ y, ticks, label, fmt = fmtTick }: { y: (v: number) => number; ticks: number[]; label?: string; fmt?: (v: number) => string }) {
    return (
        <g fontSize="12" fill={INK}>
            {ticks.map((t) => (
                <g key={t}>
                    <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={GRID} />
                    <text x={L - 6} y={y(t) + 4} textAnchor="end">
                        {fmt(t)}
                    </text>
                </g>
            ))}
            <line x1={L} x2={L} y1={T} y2={H - B} stroke={INK} />
            {label && (
                <text transform={`translate(12 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fill="#64748b">
                    {label}
                </text>
            )}
        </g>
    );
}
const Caption = ({ children, y = 14 }: { children: ReactNode; y?: number }) => (
    <text x={W - R} y={y} textAnchor="end" fontSize="12" fill="#475569">
        {children}
    </text>
);

// ---------- dot plot (with optional box plot and picking) ----------
function Dots({ c, picked, onPick }: { c: Extract<Chart, { kind: "dots" }>; picked: number[]; onPick?: (i: number) => void }) {
    const vs = c.values;
    const pad = (Math.max(...vs) - Math.min(...vs) || 1) * 0.08;
    const lo = Math.min(...vs, ...(c.marks ?? []).map((m) => m.at)) - pad;
    const hi = Math.max(...vs, ...(c.marks ?? []).map((m) => m.at)) + pad;
    const box = c.box ? boxStats(vs) : null;
    const fenceLo = box && c.fences ? box.lowFence : null;
    const fenceHi = box && c.fences ? box.highFence : null;
    const lo2 = Math.min(lo, fenceLo ?? lo);
    const hi2 = Math.max(hi, fenceHi ?? hi);
    const x = lin(lo2, hi2, L + 8, W - R - 8);
    const base = c.box ? 150 : H - B - 14;
    const order = vs.map((_, i) => i).sort((a, b) => vs[a] - vs[b]);
    const row = new Map<number, number>();
    const placed: { px: number; row: number }[] = [];
    for (const i of order) {
        const px = x(vs[i]);
        let r = 0;
        while (placed.some((p) => p.row === r && Math.abs(p.px - px) < 17)) r++;
        placed.push({ px, row: r });
        row.set(i, r);
    }
    const ticks = niceTicks(lo2, hi2, 7);
    return (
        <Frame label={`Dot plot of ${vs.length} values`}>
            <XAxis x={x} ticks={ticks} y={H - B} label={c.unit} />
            {(c.marks ?? []).map((m) => (
                <g key={m.label}>
                    <line x1={x(m.at)} x2={x(m.at)} y1={T + 4} y2={H - B} stroke={ORANGE} strokeWidth="2" strokeDasharray="5 4" />
                    <text x={x(m.at) + 5} y={T + 14} fontSize="12" fill={ORANGE} fontWeight="700">
                        {m.label} {show(m.at, 2)}
                    </text>
                </g>
            ))}
            {fenceLo !== null && fenceHi !== null && [fenceLo, fenceHi].map((f, k) => (
                <g key={k}>
                    <line x1={x(f)} x2={x(f)} y1={T + 4} y2={H - B} stroke={RED} strokeDasharray="4 4" />
                    <text x={x(f) + (k ? -4 : 4)} y={T + 14} fontSize="11" textAnchor={k ? "end" : "start"} fill={RED}>
                        fence {show(f, 1)}
                    </text>
                </g>
            ))}
            {box && (
                <g>
                    <line x1={x(box.whiskerLo)} x2={x(box.whiskerHi)} y1={214} y2={214} stroke={DARK} strokeWidth="2" />
                    <line x1={x(box.whiskerLo)} x2={x(box.whiskerLo)} y1={204} y2={224} stroke={DARK} strokeWidth="2" />
                    <line x1={x(box.whiskerHi)} x2={x(box.whiskerHi)} y1={204} y2={224} stroke={DARK} strokeWidth="2" />
                    <rect x={x(box.q1)} y={196} width={Math.max(1, x(box.q3) - x(box.q1))} height={36} fill="#bfdbfe" stroke={DARK} strokeWidth="2" />
                    <line x1={x(box.median)} x2={x(box.median)} y1={196} y2={232} stroke={DARK} strokeWidth="3" />
                    <text x={x(box.q1)} y={250} fontSize="11" textAnchor="middle" fill={INK}>
                        Q1
                    </text>
                    <text x={x(box.median)} y={250} fontSize="11" textAnchor="middle" fill={INK}>
                        median
                    </text>
                    <text x={x(box.q3)} y={250} fontSize="11" textAnchor="middle" fill={INK}>
                        Q3
                    </text>
                    {box.outliers.map((o, k) => (
                        <circle key={k} cx={x(o)} cy={214} r="4" fill="none" stroke={RED} strokeWidth="2" />
                    ))}
                </g>
            )}
            {vs.map((v, i) => {
                const cy = base - 10 - (row.get(i) ?? 0) * 17;
                const isPicked = picked.includes(i);
                return (
                    <g key={i}>
                        <circle cx={x(v)} cy={cy} r="7.5" fill={isPicked ? ORANGE : BLUE} stroke={isPicked ? "#9a3412" : DARK} strokeWidth="1.5" />
                        {onPick && (
                            <circle
                                cx={x(v)}
                                cy={cy}
                                r="13"
                                fill="transparent"
                                className="cursor-pointer"
                                role="button"
                                tabIndex={0}
                                aria-pressed={isPicked}
                                aria-label={`Point ${i + 1}, value ${v}`}
                                onClick={() => onPick(i)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        onPick(i);
                                    }
                                }}
                            />
                        )}
                    </g>
                );
            })}
        </Frame>
    );
}

// ---------- histogram ----------
function Hist({ c }: { c: Extract<Chart, { kind: "hist" }> }) {
    const vs = c.values;
    const m = mean(vs);
    const s = sd(vs);
    const lo0 = Math.min(...vs, ...(c.mark !== undefined ? [c.markBoth ? -Math.abs(c.mark) : c.mark] : []));
    const hi0 = Math.max(...vs, ...(c.mark !== undefined ? [Math.abs(c.mark)] : []));
    const nb = c.bins ?? Math.max(8, Math.min(30, Math.round(Math.sqrt(vs.length) * 1.3)));
    const pad = (hi0 - lo0) * 0.02 || 1;
    const lo = lo0 - pad;
    const hi = hi0 + pad;
    const bw = (hi - lo) / nb;
    const counts = new Array(nb).fill(0);
    for (const v of vs) counts[Math.min(nb - 1, Math.floor((v - lo) / bw))]++;
    const x = lin(lo, hi, L, W - R);
    const top = Math.max(...counts, c.normal ? vs.length * bw * normPdf(0) / c.normal.sigma : 0) * 1.1;
    const y = lin(0, top, H - B, T + 10);
    const ticks = niceTicks(lo, hi, 7);
    const marks = c.mark === undefined ? [] : c.markBoth ? [c.mark, -c.mark] : [c.mark];
    const curve = c.normal
        ? Array.from({ length: 121 }, (_, i) => {
              const v = lo + ((hi - lo) * i) / 120;
              return `${i ? "L" : "M"}${x(v).toFixed(1)} ${y(vs.length * bw * (normPdf((v - c.normal!.mu) / c.normal!.sigma) / c.normal!.sigma)).toFixed(1)}`;
          }).join(" ")
        : "";
    return (
        <Frame label={`Histogram of ${vs.length} values`}>
            <YAxis y={y} ticks={niceTicks(0, top, 4)} label="count" />
            <XAxis x={x} ticks={ticks} label={c.xLabel ?? c.unit} />
            {counts.map((n, i) => {
                const x0 = lo + i * bw;
                const beyond = c.mark !== undefined && (c.markBoth ? Math.abs(x0 + bw / 2) >= Math.abs(c.mark) : false);
                const survivor = c.fromX !== undefined && x0 + bw / 2 >= c.fromX;
                return <rect key={i} x={x(x0) + 0.5} y={y(n)} width={Math.max(1, x(x0 + bw) - x(x0) - 1)} height={H - B - y(n)} fill={beyond ? ORANGE : survivor ? DARK : BLUE} opacity={c.fromX !== undefined && !survivor ? 0.45 : 0.9} />;
            })}
            {c.normal && <path d={curve} fill="none" stroke={RED} strokeWidth="2.5" strokeDasharray="6 4" />}
            {marks.map((v) => (
                <line key={v} x1={x(v)} x2={x(v)} y1={T} y2={H - B} stroke={ORANGE} strokeWidth="3" />
            ))}
            <Caption>
                mean {show(m, 2)} · sd {show(s, 2)}
                {c.normal ? " · dashed: normal curve" : ""}
            </Caption>
        </Frame>
    );
}

// ---------- simple bars ----------
function Bars({ c }: { c: Extract<Chart, { kind: "bars" }> }) {
    const max = Math.max(...c.values) * 1.2 || 1;
    const y = lin(0, max, H - B, T + 10);
    const slot = (W - L - R) / c.values.length;
    const colors = [BLUE, ORANGE, GREEN, "#a855f7"];
    return (
        <Frame label="Bar chart">
            <YAxis y={y} ticks={niceTicks(0, max, 4)} fmt={(v) => (c.pct ? `${show(v * 100, 0)}%` : fmtTick(v))} />
            {c.values.map((v, i) => (
                <g key={i}>
                    <rect x={L + i * slot + slot * 0.2} y={y(v)} width={slot * 0.6} height={H - B - y(v)} fill={colors[i % colors.length]} rx="4" />
                    <text x={L + i * slot + slot / 2} y={y(v) - 6} textAnchor="middle" fontSize="13" fontWeight="700" fill={INK}>
                        {c.pct ? `${show(v * 100, 1)}%` : show(v, 2)}
                    </text>
                    <text x={L + i * slot + slot / 2} y={H - B + 18} textAnchor="middle" fontSize="12" fill={INK}>
                        {c.labels[i]}
                    </text>
                </g>
            ))}
        </Frame>
    );
}
function GroupBars({ c }: { c: Extract<Chart, { kind: "groupbars" }> }) {
    const y = lin(0, 1, H - B, T + 14);
    const slot = (W - L - R) / c.groups.length;
    const colors = [BLUE, ORANGE];
    return (
        <Frame label="Conversion rates by group and design">
            <YAxis y={y} ticks={[0, 0.25, 0.5, 0.75, 1]} fmt={(v) => `${v * 100}%`} />
            {c.groups.map((g, gi) => (
                <g key={g}>
                    {c.series.map((s, si) => {
                        const bw = slot * 0.3;
                        const bx = L + gi * slot + slot * 0.18 + si * (bw + 6);
                        return (
                            <g key={s.name}>
                                <rect x={bx} y={y(s.values[gi])} width={bw} height={H - B - y(s.values[gi])} fill={colors[si]} rx="4" />
                                <text x={bx + bw / 2} y={y(s.values[gi]) - 18} textAnchor="middle" fontSize="13" fontWeight="700" fill={INK}>
                                    {show(s.values[gi] * 100, 1)}%
                                </text>
                                <text x={bx + bw / 2} y={y(s.values[gi]) - 5} textAnchor="middle" fontSize="10.5" fill="#64748b">
                                    {s.notes[gi]}
                                </text>
                            </g>
                        );
                    })}
                    <text x={L + gi * slot + slot / 2} y={H - B + 18} textAnchor="middle" fontSize="12.5" fontWeight={gi === c.groups.length - 1 ? 700 : 400} fill={INK}>
                        {g}
                    </text>
                </g>
            ))}
            {c.series.map((s, si) => (
                <g key={s.name}>
                    <rect x={W - R - 190 + si * 96} y={T - 6} width="12" height="10" fill={colors[si]} />
                    <text x={W - R - 174 + si * 96} y={T + 3} fontSize="12" fill={INK}>
                        {s.name}
                    </text>
                </g>
            ))}
        </Frame>
    );
}

// ---------- normal curve, counts ----------
function NormalCurve({ c }: { c: Extract<Chart, { kind: "normal" }> }) {
    const lo = c.mu - 4 * c.sigma;
    const hi = c.mu + 4 * c.sigma;
    const x = lin(lo, hi, L, W - R);
    const top = normPdf(0) / c.sigma;
    const y = lin(0, top * 1.15, H - B, T + 8);
    const pts = (a: number, b: number) => {
        const n = 80;
        return Array.from({ length: n + 1 }, (_, i) => {
            const v = a + ((b - a) * i) / n;
            return [x(v), y(normPdf((v - c.mu) / c.sigma) / c.sigma)] as const;
        });
    };
    const area = (a: number, b: number, fill: string) => {
        const p = pts(a, b);
        return <path d={`M${p[0][0]} ${H - B} ${p.map((q) => `L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(" ")} L${p[p.length - 1][0]} ${H - B} Z`} fill={fill} opacity="0.75" />;
    };
    const k = Math.abs(c.mark - c.mu);
    const tailA = c.shade === "both" ? [lo, c.mu - k] : c.shade === "below" ? [lo, c.mark] : c.shade === "above" ? [c.mark, hi] : null;
    const tailB = c.shade === "both" ? [c.mu + k, hi] : null;
    const ticks = Array.from({ length: 9 }, (_, i) => c.mu + (i - 4) * c.sigma);
    const z = (c.mark - c.mu) / c.sigma;
    const share = c.shade === "below" ? normCdf(z) : c.shade === "above" ? 1 - normCdf(z) : c.shade === "both" ? 2 * (1 - normCdf(Math.abs(z))) : null;
    const p = pts(lo, hi);
    return (
        <Frame label="Normal curve">
            {tailA && area(tailA[0], tailA[1], "#fdba74")}
            {tailB && area(tailB[0], tailB[1], "#fdba74")}
            <path d={`M${p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(" L")}`} fill="none" stroke={DARK} strokeWidth="2.5" />
            <XAxis x={x} ticks={ticks} label={c.unit} />
            <line x1={x(c.mark)} x2={x(c.mark)} y1={T} y2={H - B} stroke={ORANGE} strokeWidth="3" />
            <text x={x(c.mark) + (z > 2 ? -6 : 6)} y={T + 12} fontSize="13" fontWeight="700" textAnchor={z > 2 ? "end" : "start"} fill={ORANGE}>
                {show(c.mark, 2)}
            </text>
            <Caption>
                μ = {show(c.mu, 2)}, σ = {show(c.sigma, 2)}
            </Caption>
            {share !== null && c.shade === "both" && (
                <text x={L + 4} y={T + 12} fontSize="12" fill="#9a3412">
                    shaded = both tails
                </text>
            )}
        </Frame>
    );
}
function Pmf({ c }: { c: Extract<Chart, { kind: "pmf" }> }) {
    const max = Math.max(...c.ps) * 1.15;
    const y = lin(0, max, H - B, T + 8);
    const slot = (W - L - R) / c.ks.length;
    return (
        <Frame label="Probability of each count">
            <YAxis y={y} ticks={niceTicks(0, max, 4)} fmt={(v) => `${show(v * 100, 0)}%`} />
            {c.ks.map((k, i) => (
                <g key={k}>
                    <rect x={L + i * slot + slot * 0.12} y={y(c.ps[i])} width={slot * 0.76} height={Math.max(0, H - B - y(c.ps[i]))} fill={c.highlight.includes(k) ? ORANGE : BLUE} rx="2" />
                    <text x={L + i * slot + slot / 2} y={H - B + 16} textAnchor="middle" fontSize="12" fill={INK}>
                        {k}
                    </text>
                </g>
            ))}
            <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="#64748b">
                count (orange = what the question asks about)
            </text>
        </Frame>
    );
}

// ---------- scatter ----------
function Scatter({ c }: { c: Extract<Chart, { kind: "scatter" }> }) {
    const xMax = Math.max(...c.xs, c.extendTo ?? -Infinity);
    const xMin = Math.min(...c.xs, 0);
    const yVals = [...c.ys, ...(c.fit ? [c.fit.a + c.fit.b * xMax, c.fit.a + c.fit.b * xMin] : [])];
    const yMin = Math.min(...yVals);
    const yMax = Math.max(...yVals);
    const ypad = (yMax - yMin) * 0.08 || 1;
    const x = lin(xMin, xMax + (xMax - xMin) * 0.03, L, W - R);
    const y = lin(yMin - ypad, yMax + ypad, H - B, T + 6);
    const colors = [BLUE, RED];
    const dataMax = Math.max(...c.xs);
    return (
        <Frame label={`Scatter plot of ${c.yLabel} against ${c.xLabel}`}>
            <YAxis y={y} ticks={niceTicks(yMin - ypad, yMax + ypad, 5)} label={c.yLabel} />
            <XAxis x={x} ticks={niceTicks(xMin, xMax, 7)} label={c.xLabel} />
            {c.extendTo !== undefined && <rect x={x(dataMax)} y={T} width={Math.max(0, W - R - x(dataMax))} height={H - B - T} fill="#fef3c7" opacity="0.55" />}
            {c.extendTo !== undefined && (
                <text x={W - R - 4} y={T + 14} fontSize="11.5" textAnchor="end" fill="#92400e">
                    no data out here
                </text>
            )}
            {c.fit && <line x1={x(xMin)} y1={y(c.fit.a + c.fit.b * xMin)} x2={x(c.extendTo ?? xMax)} y2={y(c.fit.a + c.fit.b * (c.extendTo ?? xMax))} stroke={ORANGE} strokeWidth="2.5" />}
            {c.fit && c.residuals && c.xs.map((v, i) => <line key={i} x1={x(v)} x2={x(v)} y1={y(c.ys[i])} y2={y(c.fit!.a + c.fit!.b * v)} stroke="#64748b" strokeWidth="2.5" />)}
            {c.xs.map((v, i) => (
                <circle key={i} cx={x(v)} cy={y(c.ys[i])} r="6" fill={colors[c.group?.[i] ?? 0]} stroke="#1e293b" strokeWidth="1.2" opacity="0.92" />
            ))}
            {c.groupNames?.map((g, i) => (
                <g key={g}>
                    <circle cx={L + 14 + i * 100} cy={T + 8} r="5" fill={colors[i]} />
                    <text x={L + 24 + i * 100} y={T + 12} fontSize="12" fill={INK}>
                        {g}
                    </text>
                </g>
            ))}
        </Frame>
    );
}

// ---------- estimation ----------
function Coverage({ c }: { c: Extract<Chart, { kind: "coverage" }> }) {
    const lo = Math.min(...c.intervals.map((i) => i.lo), c.truth) - 1;
    const hi = Math.max(...c.intervals.map((i) => i.hi), c.truth) + 1;
    const x = lin(lo, hi, L, W - R);
    const rowH = (H - B - T - 22) / c.intervals.length;
    return (
        <Frame label={`${c.intervals.length} confidence intervals`}>
            <XAxis x={x} ticks={niceTicks(lo, hi, 7)} />
            <line x1={x(c.truth)} x2={x(c.truth)} y1={T - 2} y2={H - B} stroke={INK} strokeWidth="2" strokeDasharray="6 4" />
            <text x={x(c.truth) + 5} y={T - 4} fontSize="12" fill={INK}>
                true mean {c.truth}
            </text>
            {c.intervals.map((iv, i) => {
                const cy = T + 12 + i * rowH;
                const col = iv.miss ? RED : BLUE;
                return (
                    <g key={i}>
                        <line x1={x(iv.lo)} x2={x(iv.hi)} y1={cy} y2={cy} stroke={col} strokeWidth={Math.max(2, rowH * 0.5)} strokeLinecap="round" />
                        <circle cx={x(iv.mean)} cy={cy} r={Math.max(1.5, rowH * 0.25)} fill="#fff" />
                    </g>
                );
            })}
            <text x={W - R} y={H - 6} fontSize="12" textAnchor="end" fill="#64748b">
                blue = caught the truth, red = missed
            </text>
        </Frame>
    );
}
function Margin({ c }: { c: Extract<Chart, { kind: "margin" }> }) {
    const lim = Math.max(c.margin, c.target) * 1.3;
    const x = lin(-lim, lim, L, W - R);
    const ok = c.margin <= c.target + 1e-9;
    return (
        <Frame label="Margin of error compared with the target">
            <XAxis x={x} ticks={niceTicks(-lim, lim, 8)} y={200} label="distance from the estimate" />
            <rect x={x(-c.target)} y={70} width={x(c.target) - x(-c.target)} height={100} fill="#dcfce7" stroke={GREEN} strokeDasharray="6 4" />
            <text x={x(0)} y={62} textAnchor="middle" fontSize="13" fill="#166534" fontWeight="700">
                allowed: ±{show(c.target, 2)}
            </text>
            <line x1={x(-c.margin)} x2={x(c.margin)} y1={120} y2={120} stroke={ok ? GREEN : RED} strokeWidth="10" strokeLinecap="round" />
            <circle cx={x(0)} cy={120} r="8" fill="#fff" stroke={INK} strokeWidth="2" />
            <text x={x(0)} y={150} textAnchor="middle" fontSize="15" fontWeight="700" fill={ok ? "#166534" : RED}>
                n = {c.n}: margin ±{show(c.margin, 2)} {ok ? "✓" : "too wide"}
            </text>
        </Frame>
    );
}

// ---------- tests ----------
function Power({ c }: { c: Extract<Chart, { kind: "power" }> }) {
    const shift = c.d * Math.sqrt(c.n / 2);
    const zc = 1.959964;
    const lo = -4;
    const hi = Math.max(5, shift + 4);
    const x = lin(lo, hi, L, W - R);
    const y = lin(0, 0.45, H - B, T + 20);
    const path = (mu: number, from: number, to: number, close: boolean) => {
        const pts = Array.from({ length: 101 }, (_, i) => {
            const v = from + ((to - from) * i) / 100;
            return `${x(v).toFixed(1)} ${y(normPdf(v - mu)).toFixed(1)}`;
        });
        return close ? `M${x(from)} ${H - B} L${pts.join(" L")} L${x(to)} ${H - B} Z` : `M${pts.join(" L")}`;
    };
    const power = 1 - normCdf(zc - shift) + normCdf(-zc - shift);
    return (
        <Frame label="Power picture">
            <path d={path(shift, zc, hi, true)} fill={ORANGE} opacity="0.55" />
            <path d={path(shift, lo, -zc, true)} fill={ORANGE} opacity="0.25" />
            <path d={path(0, lo, hi, false)} fill="none" stroke={BLUE} strokeWidth="2.5" />
            <path d={path(shift, lo, hi, false)} fill="none" stroke={ORANGE} strokeWidth="2.5" />
            <XAxis x={x} ticks={niceTicks(lo, hi, 8)} label="test statistic z" />
            {[-zc, zc].map((v) => (
                <line key={v} x1={x(v)} x2={x(v)} y1={T + 14} y2={H - B} stroke={INK} strokeDasharray="5 4" />
            ))}
            <text x={x(-zc) - 6} y={T + 24} fontSize="12" textAnchor="end" fill={INK}>
                reject beyond ±1.96
            </text>
            <text x={x(0)} y={y(0.4) - 8} textAnchor="middle" fontSize="12" fill={BLUE} fontWeight="700">
                no real effect
            </text>
            <text x={x(shift) + 6} y={y(0.4) - 8} fontSize="12" fill="#c2410c" fontWeight="700">
                real effect d = {c.d}
            </text>
            <Caption y={T}>
                n = {c.n} per group → power {show(power * 100, 0)}% {power >= 0.8 ? "✓" : ""}
            </Caption>
        </Frame>
    );
}
function PValues({ c }: { c: Extract<Chart, { kind: "pvals" }> }) {
    const n = c.ps.length;
    const x = lin(0, n + 1, L, W - R);
    const y = lin(0, 1, H - B, T + 6);
    return (
        <Frame label={`${n} p-values`}>
            <YAxis y={y} ticks={[0, 0.05, 0.25, 0.5, 0.75, 1]} label="p-value" />
            <XAxis x={x} ticks={[]} label="test number" />
            <line x1={L} x2={W - R} y1={y(c.alpha)} y2={y(c.alpha)} stroke={RED} strokeWidth="2" strokeDasharray="6 4" />
            <text x={W - R - 4} y={y(c.alpha) - 5} fontSize="12" textAnchor="end" fill={RED}>
                p = {c.alpha}
            </text>
            {c.ps.map((p, i) => (
                <circle key={i} cx={x(i + 1)} cy={y(p)} r={p < c.alpha ? 7 : 5} fill={p < c.alpha ? RED : BLUE} stroke="#1e293b" strokeWidth="1" />
            ))}
        </Frame>
    );
}
function Ab({ c }: { c: Extract<Chart, { kind: "ab" }> }) {
    const ia = propCi(c.a.x, c.a.n);
    const ib = propCi(c.b.x, c.b.n);
    const hi = Math.max(ia.hi, ib.hi) * 1.15;
    const y = lin(0, hi, H - B, T + 10);
    const items = [
        { name: "A (current)", ci: ia, color: BLUE },
        { name: "B (new)", ci: ib, color: ORANGE },
    ];
    const slot = (W - L - R) / 2;
    return (
        <Frame label="A/B dashboard: conversion rates with 95% intervals">
            <YAxis y={y} ticks={niceTicks(0, hi, 4)} fmt={(v) => `${show(v * 100, 1)}%`} />
            {items.map((it, i) => {
                const cx = L + slot * i + slot / 2;
                return (
                    <g key={it.name}>
                        <rect x={cx - 50} y={y(it.ci.p)} width="100" height={H - B - y(it.ci.p)} fill={it.color} opacity="0.85" rx="4" />
                        <line x1={cx} x2={cx} y1={y(it.ci.lo)} y2={y(it.ci.hi)} stroke="#0f172a" strokeWidth="2.5" />
                        <line x1={cx - 10} x2={cx + 10} y1={y(it.ci.lo)} y2={y(it.ci.lo)} stroke="#0f172a" strokeWidth="2.5" />
                        <line x1={cx - 10} x2={cx + 10} y1={y(it.ci.hi)} y2={y(it.ci.hi)} stroke="#0f172a" strokeWidth="2.5" />
                        <text x={cx} y={H - B + 18} textAnchor="middle" fontSize="13" fill={INK}>
                            {it.name}: {show(it.ci.p * 100, 2)}%
                        </text>
                    </g>
                );
            })}
            <Caption>bars: rate · black whiskers: 95% interval</Caption>
        </Frame>
    );
}
function Peek({ c }: { c: Extract<Chart, { kind: "peek" }> }) {
    const looks = c.paths[0].length;
    const x = lin(1, looks, L + 20, W - R - 20);
    const y = lin(-4, 4, H - B, T + 6);
    return (
        <Frame label="z statistic at each look, for A/A tests">
            <YAxis y={y} ticks={[-4, -2, 0, 2, 4]} label="z statistic" />
            <XAxis x={x} ticks={Array.from({ length: looks }, (_, i) => i + 1)} label="look number" />
            {[-c.crit, c.crit].map((v) => (
                <line key={v} x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={RED} strokeWidth="1.5" strokeDasharray="6 4" />
            ))}
            {c.paths.map((p, i) => (
                <path key={i} d={`M${p.map((v, k) => `${x(k + 1).toFixed(1)} ${y(Math.max(-4, Math.min(4, v))).toFixed(1)}`).join(" L")}`} fill="none" stroke={c.hits[i] ? RED : "#94a3b8"} strokeWidth={c.hits[i] ? 2 : 1.3} opacity={c.hits[i] ? 0.9 : 0.7} />
            ))}
            <Caption>red = crossed ±1.96 at some look</Caption>
        </Frame>
    );
}
function PowerCurve({ c }: { c: Extract<Chart, { kind: "powercurve" }> }) {
    const x = lin(0, c.nMax, L, W - R);
    const y = lin(0, 1, H - B, T + 6);
    const pts = Array.from({ length: 81 }, (_, i) => {
        const n = Math.max(2, (c.nMax * i) / 80);
        return `${x(n).toFixed(1)} ${y(powerTwoProp(n, c.p1, c.p2)).toFixed(1)}`;
    });
    return (
        <Frame label="Power against sample size">
            <YAxis y={y} ticks={[0, 0.2, 0.4, 0.6, 0.8, 1]} fmt={(v) => `${Math.round(v * 100)}%`} label="power" />
            <XAxis x={x} ticks={niceTicks(0, c.nMax, 6)} label="visitors per group" />
            <line x1={L} x2={W - R} y1={y(0.8)} y2={y(0.8)} stroke={GREEN} strokeDasharray="6 4" />
            <path d={`M${pts.join(" L")}`} fill="none" stroke={BLUE} strokeWidth="3" />
            <text x={L + 6} y={y(0.8) - 6} fontSize="12" fill="#166534">
                80% power
            </text>
            <Caption>
                {show(c.p1 * 100, 1)}% → {show(c.p2 * 100, 1)}% (the curve crosses 80% at your answer)
            </Caption>
        </Frame>
    );
}

export default function StatsChart({ chart, picked = [], onPick }: { chart: Chart; picked?: number[]; onPick?: (i: number) => void }) {
    switch (chart.kind) {
        case "none":
            return null;
        case "dots":
            return <Dots c={chart} picked={picked} onPick={onPick} />;
        case "hist":
            return <Hist c={chart} />;
        case "bars":
            return <Bars c={chart} />;
        case "groupbars":
            return <GroupBars c={chart} />;
        case "normal":
            return <NormalCurve c={chart} />;
        case "pmf":
            return <Pmf c={chart} />;
        case "scatter":
            return <Scatter c={chart} />;
        case "coverage":
            return <Coverage c={chart} />;
        case "margin":
            return <Margin c={chart} />;
        case "power":
            return <Power c={chart} />;
        case "pvals":
            return <PValues c={chart} />;
        case "ab":
            return <Ab c={chart} />;
        case "peek":
            return <Peek c={chart} />;
        case "powercurve":
            return <PowerCurve c={chart} />;
    }
}
