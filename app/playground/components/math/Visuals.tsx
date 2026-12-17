import type { Piece, ShapeName, Visual } from "../../math-p1/generators";

/** Draws what a question shows: groups of things, blocks, bonds, clocks, coins, rulers, shapes and graphs. */
export function VisualView({ v, small = false }: { v: Visual; small?: boolean }) {
    switch (v.t) {
        case "objects":
            return <Objects emoji={v.emoji} n={v.n} perRow={v.perRow} crossed={v.crossed} small={small} />;
        case "sets":
            return (
                <div className="flex flex-wrap items-center justify-center gap-4" role="img" aria-label={v.sets.map((s) => `${s.n} ${s.emoji}`).join(` ${v.between} `)}>
                    {v.sets.map((s, i) => (
                        <div key={i} className="flex items-center gap-4">
                            {i > 0 && <span className="text-4xl font-bold text-muted-foreground">{v.between}</span>}
                            <Objects emoji={s.emoji} n={s.n} perRow={5} small={small} />
                        </div>
                    ))}
                </div>
            );
        case "groups":
            return (
                <div className="flex flex-wrap justify-center gap-3" role="img" aria-label={`${v.groups} groups of ${v.each} ${v.emoji}`}>
                    {Array.from({ length: v.groups }, (_, i) => (
                        <div key={i} className="rounded-2xl border-4 border-dashed border-primary/50 bg-primary/5 p-2" style={{ maxWidth: v.each > 5 ? 170 : 120 }}>
                            <div className="flex flex-wrap justify-center text-2xl leading-tight">
                                {Array.from({ length: v.each }, (_, k) => (
                                    <span key={k}>{v.emoji}</span>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            );
        case "blocks":
            return <Blocks tens={v.tens} ones={v.ones} />;
        case "bond":
            return <Bond whole={v.whole} a={v.a} b={v.b} />;
        case "model":
            return <Model rows={v.rows} />;
        case "vertical":
            return (
                <div className="mx-auto w-fit font-mono text-5xl font-bold leading-snug" role="img" aria-label={`${v.a} ${v.op} ${v.b}`}>
                    <div className="text-right tracking-widest">{v.a}</div>
                    <div className="flex justify-between border-b-4 border-foreground pb-1">
                        <span>{v.op}</span>
                        <span className="tracking-widest">{v.b}</span>
                    </div>
                    <div className="text-right text-muted-foreground">?</div>
                </div>
            );
        case "sequence":
            return (
                <div className="flex flex-wrap justify-center gap-2" role="img" aria-label={v.items.map((x) => x ?? "blank").join(", ")}>
                    {v.items.map((x, i) => (
                        <span key={i} className={`grid size-14 place-items-center rounded-2xl border-4 text-2xl font-bold ${x === null ? "border-dashed border-primary bg-primary/10 text-primary" : "border-border bg-card"}`}>
                            {x ?? "?"}
                        </span>
                    ))}
                </div>
            );
        case "row":
            return (
                <div>
                    <div className="flex items-center justify-center gap-1 text-5xl" role="img" aria-label={`A row of ${v.items.length} animals`}>
                        {v.items.map((e, i) => (
                            <span key={i}>{e}</span>
                        ))}
                    </div>
                    <div className="mt-1 flex justify-between px-2 text-sm font-semibold text-muted-foreground">
                        <span>← left</span>
                        <span>right →</span>
                    </div>
                </div>
            );
        case "clock":
            return <Clock h={v.h} m={v.m} size={small ? 120 : 220} />;
        case "coins":
            return <Money items={v.items} small={small} />;
        case "pair":
            return (
                <div className="grid gap-4 sm:grid-cols-2">
                    {[v.a, v.b].map((x, i) => (
                        <div key={i} className="rounded-2xl border-4 border-border bg-card p-3">
                            <p className="mb-1 text-center text-lg font-bold">{v.labels[i]}</p>
                            <VisualView v={x} small />
                        </div>
                    ))}
                </div>
            );
        case "ruler":
            return <Ruler cm={v.cm} />;
        case "bars":
            return <Bars items={v.items} showCm={v.showCm} />;
        case "shape":
            return (
                <svg viewBox="0 0 100 100" className={small ? "mx-auto size-24" : "mx-auto size-40"} role="img" aria-label={v.name}>
                    <ShapeSvg piece={{ shape: v.name, ...SHAPE_BOX[v.name], fill: SHAPE_FILL[v.name] }} />
                </svg>
            );
        case "figure":
            return (
                <svg viewBox="0 0 100 100" className="mx-auto size-56" role="img" aria-label="A picture made of shapes">
                    {v.pieces.map((p, i) => (
                        <ShapeSvg key={i} piece={p} />
                    ))}
                </svg>
            );
        case "graph":
            return (
                <div className="mx-auto w-fit rounded-2xl border-4 border-border bg-card p-3" role="img" aria-label={v.rows.map((r) => `${r.n} ${r.emoji}`).join(", ")}>
                    {v.rows.map((r) => (
                        <div key={r.emoji} className="flex items-center gap-2 border-b-2 border-dashed border-border py-1 last:border-b-0">
                            <span className="w-10 text-center text-3xl">{r.emoji}</span>
                            <span className="flex flex-wrap text-3xl">
                                {Array.from({ length: r.n }, (_, i) => (
                                    <span key={i}>{r.emoji}</span>
                                ))}
                            </span>
                        </div>
                    ))}
                </div>
            );
        case "big":
            return <p className="text-center text-5xl font-extrabold">{v.text}</p>;
    }
}

function Objects({ emoji, n, perRow, crossed = 0, small }: { emoji: string; n: number; perRow: number; crossed?: number; small: boolean }) {
    const rows = Math.ceil(n / perRow);
    const size = n > 40 ? "text-xl" : n > 20 ? "text-2xl" : small ? "text-3xl" : "text-4xl";
    return (
        <div className="inline-block" role="img" aria-label={`${n} ${emoji}${crossed ? `, ${crossed} crossed out` : ""}`}>
            {Array.from({ length: rows }, (_, r) => (
                <div key={r} className={`flex justify-start ${n > 20 ? "mb-1 border-b border-dashed border-border" : ""}`}>
                    {Array.from({ length: Math.min(perRow, n - r * perRow) }, (_, c) => {
                        const i = r * perRow + c;
                        const gone = i >= n - crossed;
                        return (
                            <span key={c} className={`relative ${size} leading-tight ${gone ? "opacity-40" : ""}`}>
                                {emoji}
                                {gone && <span className="absolute inset-0 grid place-items-center text-red-600">✖</span>}
                            </span>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

function Blocks({ tens, ones }: { tens: number; ones: number }) {
    return (
        <div className="flex flex-wrap items-end justify-center gap-6" role="img" aria-label={`${tens} tens and ${ones} ones`}>
            <div className="flex items-end gap-2">
                {Array.from({ length: tens }, (_, i) => (
                    <div key={i} className="flex flex-col rounded border-2 border-blue-700 bg-blue-300">
                        {Array.from({ length: 10 }, (_, k) => (
                            <span key={k} className="size-4 border-b border-blue-700 last:border-b-0" />
                        ))}
                    </div>
                ))}
            </div>
            <div className="grid max-w-24 grid-cols-3 gap-1">
                {Array.from({ length: ones }, (_, i) => (
                    <span key={i} className="size-6 rounded border-2 border-amber-700 bg-amber-300" />
                ))}
            </div>
        </div>
    );
}

function Bond({ whole, a, b }: { whole: number | null; a: number | null; b: number | null }) {
    const circle = (cx: number, cy: number, v: number | null) => (
        <g>
            <circle cx={cx} cy={cy} r="30" fill={v === null ? "#fef3c7" : "#ffffff"} stroke={v === null ? "#f59e0b" : "#1e293b"} strokeWidth="4" strokeDasharray={v === null ? "6 4" : undefined} />
            <text x={cx} y={cy + 11} textAnchor="middle" fontSize="32" fontWeight="800" fill="#0f172a">
                {v ?? "?"}
            </text>
        </g>
    );
    return (
        <svg viewBox="0 0 220 170" className="mx-auto h-44 w-60" role="img" aria-label={`Number bond: ${whole ?? "?"} is made of ${a ?? "?"} and ${b ?? "?"}`}>
            <line x1="110" y1="60" x2="60" y2="110" stroke="#1e293b" strokeWidth="4" />
            <line x1="110" y1="60" x2="160" y2="110" stroke="#1e293b" strokeWidth="4" />
            {circle(110, 35, whole)}
            {circle(55, 135, a)}
            {circle(165, 135, b)}
        </svg>
    );
}

const SEG_COLORS = ["bg-sky-300", "bg-amber-300", "bg-emerald-300"];
function Model({ rows }: { rows: { label: string; segs: { text: string; len: number; unknown?: boolean }[]; bracket?: string }[] }) {
    const widest = Math.max(...rows.map((r) => r.segs.reduce((p, s) => p + s.len, 0)));
    return (
        <div className="mx-auto max-w-md space-y-2" role="img" aria-label="A bar model of the story">
            {rows.map((row, ri) => {
                const total = row.segs.reduce((p, s) => p + s.len, 0);
                return (
                    <div key={ri}>
                        {row.bracket && (
                            <div className="text-center text-sm font-bold text-muted-foreground" style={{ width: `${(total / widest) * 100}%`, marginLeft: row.label ? "4.5rem" : 0 }}>
                                <div className="border-x-4 border-t-4 border-foreground/60 pt-0.5 text-lg text-foreground">{row.bracket}</div>
                            </div>
                        )}
                        <div className="flex items-center gap-2">
                            {row.label && <span className="w-16 shrink-0 text-right text-sm font-bold">{row.label}</span>}
                            <div className="flex" style={{ width: `${(total / widest) * 100}%` }}>
                                {row.segs.map((s, si) => (
                                    <span key={si} style={{ flexGrow: s.len, flexBasis: 0 }} className={`grid min-h-10 place-items-center border-2 border-foreground/70 px-1 text-lg font-bold ${s.unknown ? "border-dashed bg-yellow-100 text-primary" : SEG_COLORS[si % 3]}`}>
                                        {s.text}
                                    </span>
                                ))}
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

export function Clock({ h, m, size = 220 }: { h: number; m: number; size?: number }) {
    const min = (m * 6 * Math.PI) / 180;
    const hour = (((h % 12) * 30 + m * 0.5) * Math.PI) / 180;
    const hand = (angle: number, len: number, w: number, color: string) => <line x1="100" y1="100" x2={100 + len * Math.sin(angle)} y2={100 - len * Math.cos(angle)} stroke={color} strokeWidth={w} strokeLinecap="round" />;
    return (
        <svg viewBox="0 0 200 200" width={size} height={size} className="mx-auto" role="img" aria-label={`A clock showing ${h}:${m < 10 ? "0" : ""}${m}`}>
            <circle cx="100" cy="100" r="92" fill="#ffffff" stroke="#1e293b" strokeWidth="6" />
            {Array.from({ length: 60 }, (_, i) => {
                const a = (i * 6 * Math.PI) / 180;
                const long = i % 5 === 0;
                return <line key={i} x1={100 + (long ? 78 : 83) * Math.sin(a)} y1={100 - (long ? 78 : 83) * Math.cos(a)} x2={100 + 88 * Math.sin(a)} y2={100 - 88 * Math.cos(a)} stroke="#1e293b" strokeWidth={long ? 3 : 1} />;
            })}
            {Array.from({ length: 12 }, (_, i) => {
                const n = i + 1;
                const a = (n * 30 * Math.PI) / 180;
                return (
                    <text key={n} x={100 + 65 * Math.sin(a)} y={100 - 65 * Math.cos(a) + 7} textAnchor="middle" fontSize="20" fontWeight="800" fill="#0f172a">
                        {n}
                    </text>
                );
            })}
            {hand(hour, 45, 8, "#1e293b")}
            {hand(min, 70, 5, "#dc2626")}
            <circle cx="100" cy="100" r="6" fill="#1e293b" />
        </svg>
    );
}

const COIN: Record<string, { r: number; fill: string; label: string }> = {
    "5c": { r: 17, fill: "#d1d5db", label: "5¢" },
    "10c": { r: 19, fill: "#d1d5db", label: "10¢" },
    "20c": { r: 22, fill: "#cbd5e1", label: "20¢" },
    "50c": { r: 25, fill: "#cbd5e1", label: "50¢" },
    $1: { r: 27, fill: "#fcd34d", label: "$1" },
};
const NOTE: Record<string, { fill: string }> = { $2: { fill: "#c4b5fd" }, $5: { fill: "#86efac" }, $10: { fill: "#fca5a5" }, $50: { fill: "#93c5fd" } };

function Money({ items, small }: { items: string[]; small: boolean }) {
    return (
        <div className="flex flex-wrap items-center justify-center gap-2" role="img" aria-label={`Money: ${items.join(", ")}`}>
            {items.map((it, i) => {
                const coin = COIN[it];
                if (coin) {
                    return (
                        <svg key={i} viewBox="0 0 60 60" className={small ? "size-12" : "size-16"}>
                            <circle cx="30" cy="30" r={coin.r} fill={coin.fill} stroke="#475569" strokeWidth="3" />
                            <text x="30" y="35" textAnchor="middle" fontSize={coin.label.length > 2 ? 14 : 16} fontWeight="800" fill="#1e293b">
                                {coin.label}
                            </text>
                        </svg>
                    );
                }
                return (
                    <svg key={i} viewBox="0 0 100 52" className={small ? "h-10 w-20" : "h-14 w-28"}>
                        <rect x="2" y="2" width="96" height="48" rx="6" fill={NOTE[it]?.fill ?? "#e5e7eb"} stroke="#475569" strokeWidth="3" />
                        <circle cx="22" cy="26" r="11" fill="#ffffff66" />
                        <text x="66" y="35" textAnchor="middle" fontSize="26" fontWeight="800" fill="#1e293b">
                            {it}
                        </text>
                    </svg>
                );
            })}
        </div>
    );
}

function Ruler({ cm }: { cm: number }) {
    const U = 36; // pixels per cm
    const x0 = 20;
    return (
        <svg viewBox={`0 0 ${x0 * 2 + U * 15} 130`} className="mx-auto w-full max-w-xl" role="img" aria-label={`A pencil next to a ruler, from 0 to ${cm} cm`}>
            <rect x={x0} y="14" width={U * cm - 14} height="26" fill="#fcd34d" stroke="#92400e" strokeWidth="3" />
            <polygon points={`${x0 + U * cm - 14},14 ${x0 + U * cm},27 ${x0 + U * cm - 14},40`} fill="#fde68a" stroke="#92400e" strokeWidth="3" />
            <polygon points={`${x0 + U * cm - 5},22 ${x0 + U * cm},27 ${x0 + U * cm - 5},32`} fill="#374151" />
            <rect x={x0 - 12} y="56" width={U * 15 + 24} height="60" rx="6" fill="#bfdbfe" stroke="#1d4ed8" strokeWidth="3" />
            {Array.from({ length: 16 }, (_, i) => (
                <g key={i}>
                    <line x1={x0 + U * i} y1="56" x2={x0 + U * i} y2="82" stroke="#1e3a8a" strokeWidth="3" />
                    <text x={x0 + U * i} y="106" textAnchor="middle" fontSize="18" fontWeight="800" fill="#1e3a8a">
                        {i}
                    </text>
                </g>
            ))}
            <line x1={x0} y1="40" x2={x0} y2="56" stroke="#dc2626" strokeWidth="2" strokeDasharray="3 3" />
        </svg>
    );
}

function Bars({ items, showCm }: { items: { label: string; cm: number }[]; showCm: boolean }) {
    return (
        <div className="mx-auto max-w-md space-y-3" role="img" aria-label={showCm ? items.map((i) => `${i.label} is ${i.cm} cm`).join(", ") : "Ribbons of different lengths"}>
            {items.map((it, i) => (
                <div key={it.label} className="flex items-center gap-2">
                    <span className="w-6 text-xl font-extrabold">{it.label}</span>
                    <div className="flex items-center gap-2" style={{ width: `${(it.cm / 20) * 100}%`, minWidth: 40 }}>
                        <span className={`h-8 w-full rounded-lg border-2 border-foreground/50 ${["bg-rose-300", "bg-sky-300", "bg-lime-300"][i % 3]}`} />
                        {showCm && <span className="whitespace-nowrap font-bold">{it.cm} cm</span>}
                    </div>
                </div>
            ))}
        </div>
    );
}

/** How big each shape is drawn when it is shown alone: a rectangle is long, a square is not. */
const SHAPE_BOX: Record<ShapeName, { x: number; y: number; w: number; h: number }> = {
    circle: { x: 10, y: 10, w: 80, h: 80 },
    square: { x: 18, y: 18, w: 64, h: 64 },
    rectangle: { x: 6, y: 28, w: 88, h: 44 },
    triangle: { x: 8, y: 14, w: 84, h: 72 },
    "half circle": { x: 6, y: 30, w: 88, h: 44 },
    "quarter circle": { x: 14, y: 14, w: 72, h: 72 },
};
const SHAPE_FILL: Record<ShapeName, string> = { circle: "#fca5a5", square: "#93c5fd", rectangle: "#86efac", triangle: "#fcd34d", "half circle": "#c4b5fd", "quarter circle": "#f9a8d4" };

/** One 2D shape drawn inside the box x, y, w, h (a 100 by 100 picture). */
export function ShapeSvg({ piece }: { piece: Piece }) {
    const { shape, x, y, w, h, fill } = piece;
    const common = { fill, stroke: "#1e293b", strokeWidth: 2.5, strokeLinejoin: "round" as const };
    const draw = (s: ShapeName) => {
        switch (s) {
            case "circle":
                return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...common} />;
            case "square":
            case "rectangle":
                return <rect x={x} y={y} width={w} height={h} {...common} />;
            case "triangle":
                return <polygon points={`${x + w / 2},${y} ${x},${y + h} ${x + w},${y + h}`} {...common} />;
            case "half circle":
                return <path d={`M ${x} ${y + h} A ${w / 2} ${h} 0 0 1 ${x + w} ${y + h} Z`} {...common} />;
            case "quarter circle":
                return <path d={`M ${x} ${y + h} L ${x + w} ${y + h} A ${w} ${h} 0 0 0 ${x} ${y} Z`} {...common} />;
        }
    };
    return draw(shape);
}
