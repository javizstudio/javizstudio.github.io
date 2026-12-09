"use client";

import type { KeyboardEvent } from "react";
import type { PizzaSpec, Visual } from "../../fraction-pizza/generators";
import { equalRays, polar, sliceAngles, slicePath } from "../../fraction-pizza/slicing";

const CANDY = ["#f43f5e", "#38bdf8", "#a3e635", "#fbbf24", "#c084fc"];

const onKey = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fn();
    }
};

/** One pizza. Coloured slices are orange with a tick. Tap a slice to colour it when onToggle is given. */
export function PizzaSvg({ spec, parts, picked, onToggle }: { spec: PizzaSpec; parts?: number; picked?: number[]; onToggle?: (slice: number) => void }) {
    const n = spec.live ? (parts ?? spec.parts) : spec.parts;
    const rays = spec.live ? equalRays(n) : (spec.rays ?? equalRays(n));
    const angles = sliceAngles(rays);
    const shaded = new Set(picked ?? spec.shaded);
    const c = 80;
    const R = 64;
    return (
        <svg viewBox="0 0 160 160" className="w-full" role="img" aria-label={`Pizza cut into ${angles.length} ${angles.length === 1 ? "slice" : "slices"}, ${shaded.size} coloured`}>
            <circle cx={c} cy={c} r={74} fill="#d97706" />
            <circle cx={c} cy={c} r={70} fill="#f59e0b" />
            {angles.map(([a0, a1], i) => {
                const on = shaded.has(i);
                const mid = (a0 + a1) / 2;
                const [mx, my] = polar(c, c, R * 0.5, mid);
                const [px, py] = polar(c, c, R * 0.82, mid);
                const body =
                    angles.length === 1 ? (
                        <circle cx={c} cy={c} r={R} fill={on ? "#fb923c" : "#fef3c7"} stroke="#92400e" strokeWidth={2} />
                    ) : (
                        <path d={slicePath(c, c, R, a0, a1)} fill={on ? "#fb923c" : "#fef3c7"} stroke="#92400e" strokeWidth={2} strokeLinejoin="round" />
                    );
                return (
                    <g
                        key={i}
                        {...(onToggle ? { role: "button", tabIndex: 0, "aria-pressed": on, "aria-label": `Slice ${i + 1}`, onClick: () => onToggle(i), onKeyDown: onKey(() => onToggle(i)), style: { cursor: "pointer" } } : {})}
                    >
                        {body}
                        <circle cx={angles.length === 1 ? c + 30 : px} cy={angles.length === 1 ? c - 28 : py} r={4.5} fill="#b91c1c" opacity={0.55} />
                        {on && (
                            <path d={`M${mx - 6} ${my} l4.5 5 l8 -10`} fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
                        )}
                    </g>
                );
            })}
        </svg>
    );
}

/** A chocolate bar. Coloured pieces are pink. */
export function BarSvg({ rows, cols, shaded, widths, picked, onToggle }: { rows: number; cols: number; shaded: number[]; widths?: number[]; picked?: number[]; onToggle?: (piece: number) => void }) {
    const W = 240;
    const H = rows * 46 + 14;
    const w = widths ?? Array.from({ length: cols }, () => 1);
    const total = w.reduce((a, b) => a + b, 0);
    const xs: number[] = [];
    let acc = 8;
    for (const x of w) {
        xs.push(acc);
        acc += (x / total) * (W - 16);
    }
    xs.push(acc);
    const on = new Set(picked ?? shaded);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Chocolate bar with ${rows * cols} pieces, ${on.size} coloured`}>
            {Array.from({ length: rows * cols }, (_, i) => {
                const row = Math.floor(i / cols);
                const col = i % cols;
                const x = xs[col];
                const cw = xs[col + 1] - x;
                const y = 7 + row * 46;
                const lit = on.has(i);
                return (
                    <g key={i} {...(onToggle ? { role: "button", tabIndex: 0, "aria-pressed": lit, "aria-label": `Piece ${i + 1}`, onClick: () => onToggle(i), onKeyDown: onKey(() => onToggle(i)), style: { cursor: "pointer" } } : {})}>
                        <rect x={x + 1.5} y={y} width={cw - 3} height={42} rx={5} fill={lit ? "#f472b6" : "#78350f"} stroke="#451a03" strokeWidth={1.5} />
                        <rect x={x + 7} y={y + 6} width={Math.max(2, cw - 14)} height={30} rx={3} fill={lit ? "#f9a8d4" : "#92400e"} />
                        {lit && <path d={`M${x + cw / 2 - 6} ${y + 21} l4.5 5 l8 -10`} fill="none" stroke="#fff" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />}
                    </g>
                );
            })}
        </svg>
    );
}

/** A number line from 0 to 1 with equal steps. The dot shows a fraction. Tap a mark when onTap is given. */
export function NumberLineSvg({ den, point, picked, onTap }: { den: number; point?: number; picked?: number | null; onTap?: (mark: number) => void }) {
    const x0 = 24;
    const x1 = 316;
    const y = 52;
    const x = (i: number) => x0 + ((x1 - x0) * i) / den;
    return (
        <svg viewBox="0 0 340 100" className="w-full" role="img" aria-label={`Number line from 0 to 1 in ${den} equal steps`}>
            <line x1={x0} y1={y} x2={x1} y2={y} stroke="#475569" strokeWidth={4} strokeLinecap="round" />
            {Array.from({ length: den + 1 }, (_, i) => {
                const end = i === 0 || i === den;
                const chosen = picked === i;
                return (
                    <g key={i} {...(onTap && !end ? { role: "button", tabIndex: 0, "aria-label": `Mark ${i}`, onClick: () => onTap(i), onKeyDown: onKey(() => onTap(i)), style: { cursor: "pointer" } } : {})}>
                        {onTap && !end && <rect x={x(i) - Math.min(14, (x1 - x0) / den / 2)} y={y - 30} width={Math.min(28, (x1 - x0) / den)} height={60} fill="transparent" />}
                        <line x1={x(i)} y1={y - (end ? 14 : 9)} x2={x(i)} y2={y + (end ? 14 : 9)} stroke={chosen ? "#ea580c" : "#475569"} strokeWidth={chosen ? 5 : 3} strokeLinecap="round" />
                        {chosen && <circle cx={x(i)} cy={y} r={8} fill="#fb923c" stroke="#9a3412" strokeWidth={2} />}
                        {end && (
                            <text x={x(i)} y={y + 36} textAnchor="middle" fontSize={20} fontWeight={800} fill="#0f172a">
                                {i === 0 ? "0" : "1"}
                            </text>
                        )}
                    </g>
                );
            })}
            {point !== undefined && (
                <g>
                    <circle cx={x(point)} cy={y - 24} r={9} fill="#ef4444" stroke="#7f1d1d" strokeWidth={2} />
                    <path d={`M${x(point)} ${y - 15} L${x(point)} ${y - 6}`} stroke="#7f1d1d" strokeWidth={3} strokeLinecap="round" />
                </g>
            )}
        </svg>
    );
}

/** A tray of sweets (or coins), in rows. The first few can be ringed. */
export function SweetsSvg({ total, perRow, circled, kind }: { total: number; perRow: number; circled: number; kind: "candy" | "coin" }) {
    const cell = 36;
    const rows = Math.ceil(total / perRow);
    const W = perRow * cell + 20;
    const H = rows * cell + 20;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full" style={{ maxWidth: Math.max(160, W * 1.3) }} role="img" aria-label={`${total} ${kind === "coin" ? "coins" : "sweets"} in ${rows} rows`}>
            {Array.from({ length: total }, (_, i) => {
                const cx = 10 + (i % perRow) * cell + cell / 2;
                const cy = 10 + Math.floor(i / perRow) * cell + cell / 2;
                return (
                    <g key={i}>
                        {kind === "coin" ? (
                            <>
                                <circle cx={cx} cy={cy} r={14} fill="#fbbf24" stroke="#b45309" strokeWidth={2} />
                                <text x={cx} y={cy + 5.5} textAnchor="middle" fontSize={15} fontWeight={800} fill="#92400e">
                                    $
                                </text>
                            </>
                        ) : (
                            <>
                                <path d={`M${cx - 15} ${cy - 5} L${cx - 9} ${cy} L${cx - 15} ${cy + 5} Z M${cx + 15} ${cy - 5} L${cx + 9} ${cy} L${cx + 15} ${cy + 5} Z`} fill={CANDY[i % CANDY.length]} />
                                <circle cx={cx} cy={cy} r={11} fill={CANDY[i % CANDY.length]} stroke="#fff" strokeWidth={2} />
                                <path d={`M${cx - 7} ${cy - 4} Q${cx} ${cy - 10} ${cx + 7} ${cy - 4}`} stroke="#fff" strokeWidth={2} fill="none" opacity={0.8} />
                            </>
                        )}
                        {i < circled && <circle cx={cx} cy={cy} r={16.5} fill="none" stroke="#0f172a" strokeWidth={2.5} strokeDasharray="4 3" />}
                    </g>
                );
            })}
        </svg>
    );
}

export type VisualProps = {
    v: Visual;
    /** Slices or pieces the player has coloured (for pick pizzas and bars) */
    picked?: number[];
    onPick?: (index: number) => void;
    /** Number of slices on the pizza that follows the cutter */
    parts?: number;
    tapped?: number | null;
    onTap?: (mark: number) => void;
    small?: boolean;
};

/** Draws any visual. Pizzas that can be coloured share one list of picked slices, counted left to right. */
export function VisualView({ v, picked, onPick, parts, tapped, onTap, small }: VisualProps) {
    switch (v.t) {
        case "pizzas": {
            const size = small ? "w-24" : v.items.length > 2 ? "w-28 sm:w-36" : "w-36 sm:w-44";
            const bases = v.items.reduce<number[]>((acc, spec, i) => [...acc, i === 0 ? 0 : acc[i - 1] + (v.items[i - 1].pick ? v.items[i - 1].parts : 0)], []);
            return (
                <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3">
                    {v.items.map((spec, i) => {
                        const base = bases[i];
                        const mine = picked && spec.pick ? picked.filter((x) => x >= base && x < base + spec.parts).map((x) => x - base) : undefined;
                        return (
                            <div key={i} className="flex items-center gap-2">
                                {i > 0 && v.seps?.[i - 1] && <span className="text-3xl font-extrabold text-muted-foreground">{v.seps[i - 1]}</span>}
                                <div className={size}>
                                    <PizzaSvg spec={spec} parts={parts} picked={mine} onToggle={spec.pick && onPick ? (s) => onPick(base + s) : undefined} />
                                </div>
                            </div>
                        );
                    })}
                </div>
            );
        }
        case "bar":
            return (
                <div className={`mx-auto ${small ? "w-32" : "w-64 max-w-full"}`}>
                    <BarSvg rows={v.rows} cols={v.cols} shaded={v.shaded} widths={v.widths} picked={v.pick ? picked : undefined} onToggle={v.pick ? onPick : undefined} />
                </div>
            );
        case "line":
            return (
                <div className="mx-auto w-full max-w-md">
                    <NumberLineSvg den={v.den} point={v.point} picked={tapped} onTap={onTap} />
                </div>
            );
        case "sweets":
            return <SweetsSvg total={v.total} perRow={v.perRow} circled={v.circled} kind={v.kind} />;
        case "pair":
            return (
                <div className="flex flex-wrap items-center justify-center gap-3">
                    <VisualView v={v.a} small={small} />
                    <span className="text-2xl font-extrabold text-muted-foreground">{v.between}</span>
                    <VisualView v={v.b} small={small} />
                </div>
            );
    }
}

const SKIN = ["#fcd9b6", "#e8b48a", "#c68a5c", "#8d5a3b"];
const HAIR = ["#451a03", "#111827", "#b45309", "#facc15", "#9a3412"];
const SHIRT = ["#38bdf8", "#a78bfa", "#34d399", "#fb7185", "#fbbf24"];

export type Mood = "waiting" | "happy" | "sad";

/** The pizza shop: awning, sign, oven, counter and a customer whose face shows how the order is going. */
export function ShopScene({ customer, mood, served }: { customer: number; mood: Mood; served: number }) {
    const skin = SKIN[customer % SKIN.length];
    const hair = HAIR[(customer * 2 + 1) % HAIR.length];
    const shirt = SHIRT[customer % SHIRT.length];
    return (
        <svg viewBox="0 0 400 150" className="w-full" role="img" aria-label={`Pizza shop. The customer looks ${mood === "happy" ? "happy" : mood === "sad" ? "worried" : "hungry"}.`}>
            <rect width={400} height={150} fill="#fff7ed" />
            <rect y={100} width={400} height={50} fill="#fed7aa" />
            {/* awning */}
            {Array.from({ length: 10 }, (_, i) => (
                <path key={i} d={`M${i * 40} 0 H${i * 40 + 40} V24 A20 14 0 0 1 ${i * 40} 24 Z`} fill={i % 2 ? "#ffffff" : "#dc2626"} stroke="#7f1d1d" strokeWidth={1} />
            ))}
            {/* sign */}
            <rect x={120} y={40} width={160} height={26} rx={8} fill="#7c2d12" />
            <text x={200} y={59} textAnchor="middle" fontSize={16} fontWeight={800} fill="#fde68a">
                FRACTION PIZZA
            </text>
            {/* oven */}
            <rect x={14} y={58} width={80} height={56} rx={6} fill="#b45309" stroke="#78350f" strokeWidth={2} />
            <path d="M30 114 V84 A24 24 0 0 1 78 84 V114 Z" fill="#451a03" />
            <path d="M44 114 Q54 88 64 114 Z" fill="#f97316" />
            <path d="M50 114 Q55 99 60 114 Z" fill="#fde047" />
            {/* customer */}
            <g transform="translate(80 0)">
            <rect x={246} y={84} width={56} height={40} rx={16} fill={shirt} />
            <circle cx={274} cy={70} r={22} fill={skin} />
            <path d="M252 66 A22 22 0 0 1 296 66 Q274 56 252 66 Z" fill={hair} />
            <circle cx={266} cy={70} r={2.6} fill="#111827" />
            <circle cx={282} cy={70} r={2.6} fill="#111827" />
            {mood === "happy" && (
                <>
                    <path d="M264 78 Q274 90 284 78 Z" fill="#7f1d1d" />
                    <circle cx={260} cy={77} r={4} fill="#fb7185" opacity={0.5} />
                    <circle cx={288} cy={77} r={4} fill="#fb7185" opacity={0.5} />
                </>
            )}
            {mood === "waiting" && <path d="M267 80 Q274 84 281 80" fill="none" stroke="#7f1d1d" strokeWidth={2.4} strokeLinecap="round" />}
            {mood === "sad" && <path d="M267 83 Q274 77 281 83" fill="none" stroke="#7f1d1d" strokeWidth={2.4} strokeLinecap="round" />}
            </g>
            {/* counter */}
            <rect x={110} y={104} width={290} height={46} fill="#92400e" stroke="#78350f" strokeWidth={2} />
            <rect x={110} y={100} width={290} height={8} fill="#b45309" />
            <circle cx={170} cy={96} r={20} fill="#d97706" />
            <circle cx={170} cy={96} r={16} fill="#fcd34d" />
            <circle cx={163} cy={92} r={3.5} fill="#b91c1c" />
            <circle cx={176} cy={99} r={3.5} fill="#b91c1c" />
            <circle cx={174} cy={89} r={3} fill="#b91c1c" />
            {/* happy customers tally */}
            <text x={386} y={138} textAnchor="end" fontSize={13} fontWeight={700} fill="#fde68a">
                {`Served: ${served}`}
            </text>
        </svg>
    );
}
