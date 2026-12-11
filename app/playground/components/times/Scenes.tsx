"use client";

import { arrayCells, fingerTrick } from "../../times-tables/lessons";

const ROW_COLOURS = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#14b8a6", "#f97316", "#84cc16", "#6366f1", "#06b6d4", "#e11d48"];
export const rowColour = (r: number) => ROW_COLOURS[r % ROW_COLOURS.length];

/** `groups` bags with `size` apples in each. */
export function GroupsScene({ groups, size }: { groups: number; size: number }) {
    const cols = size <= 4 ? size : size <= 6 ? 3 : 4;
    const rows = Math.ceil(size / cols);
    const gap = 24;
    const bagW = cols * gap + 20;
    const bagH = rows * gap + 22;
    const W = groups * bagW + (groups - 1) * 16 + 20;
    const H = bagH + 48;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${groups} bags with ${size} apples in each`}>
            {Array.from({ length: groups }, (_, g) => {
                const x0 = 10 + g * (bagW + 16);
                return (
                    <g key={g}>
                        <rect x={x0} y={24} width={bagW} height={bagH} rx={16} fill="#fde68a" stroke="#d97706" strokeWidth={3} />
                        <path d={`M${x0 + 10} 26 Q${x0 + bagW / 2} 6 ${x0 + bagW - 10} 26`} fill="none" stroke="#d97706" strokeWidth={3} />
                        {Array.from({ length: size }, (_, i) => (
                            <circle key={i} cx={x0 + 22 + (i % cols) * gap} cy={24 + 22 + Math.floor(i / cols) * gap} r={9} fill="#ef4444" stroke="#991b1b" strokeWidth={1.5} />
                        ))}
                    </g>
                );
            })}
            <text x={W / 2} y={H - 4} textAnchor="middle" fontSize={15} fontWeight={700} fill="#78350f">
                {groups} bags, {size} in each bag
            </text>
        </svg>
    );
}

/** A rows × cols array of dots. Pass `filled` and `onToggle` to make the dots tappable. */
export function ArrayScene({ rows, cols, filled, onToggle, byRow = true }: { rows: number; cols: number; filled?: Set<string>; onToggle?: (key: string) => void; byRow?: boolean }) {
    const U = 30;
    return (
        <svg viewBox={`0 0 ${cols * U} ${rows * U}`} className="w-full touch-manipulation" role="img" aria-label={`${rows} rows of ${cols}`}>
            {arrayCells(rows, cols).map(({ r, c }) => {
                const key = `${r},${c}`;
                const on = !filled || filled.has(key);
                return (
                    <g key={key} onClick={onToggle ? () => onToggle(key) : undefined} className={onToggle ? "cursor-pointer" : undefined}>
                        <rect x={c * U} y={r * U} width={U} height={U} fill="transparent" />
                        <circle cx={c * U + U / 2} cy={r * U + U / 2} r={U * 0.38} fill={on ? (byRow ? rowColour(r) : "#3b82f6") : "#e2e8f0"} stroke={on ? "#1e293b" : "#94a3b8"} strokeWidth={on ? 1 : 1.5} strokeOpacity={0.35} />
                    </g>
                );
            })}
        </svg>
    );
}

/** A rows × cols array that can turn a quarter turn into a cols × rows array. */
export function TurnScene({ rows, cols, turned }: { rows: number; cols: number; turned: boolean }) {
    const U = 30;
    const S = Math.max(rows, cols) * U;
    const x0 = (S - cols * U) / 2;
    const y0 = (S - rows * U) / 2;
    const cx = S / 2;
    const cy = S / 2;
    const transform = `rotate(${turned ? 90 : 0} ${cx} ${cy})`;
    return (
        <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-sm" role="img" aria-label={turned ? `${cols} rows of ${rows}` : `${rows} rows of ${cols}`}>
            <g transform={transform} style={{ transformOrigin: `${cx}px ${cy}px`, transform, transition: "transform 0.7s ease" }}>
                {arrayCells(rows, cols).map(({ r, c }) => (
                    <circle key={`${r},${c}`} cx={x0 + c * U + U / 2} cy={y0 + r * U + U / 2} r={U * 0.38} fill={rowColour(r)} stroke="#1e293b" strokeOpacity={0.35} />
                ))}
            </g>
        </svg>
    );
}

/** A number line with hops of `step`. The first `shown` hops are drawn bold. */
export function HopsScene({ step, count, shown }: { step: number; count: number; shown: number }) {
    const total = step * count;
    const W = 640;
    const x = (v: number) => 24 + (v * (W - 48)) / total;
    const base = 108;
    const ticks = Array.from({ length: total + 1 }, (_, v) => v);
    return (
        <svg viewBox={`0 0 ${W} 150`} className="w-full" role="img" aria-label={`${count} hops of ${step} along a number line`}>
            <line x1={x(0) - 10} y1={base} x2={x(total) + 10} y2={base} stroke="#334155" strokeWidth={3} strokeLinecap="round" />
            {ticks.map((v) => {
                const landing = v % step === 0;
                return <line key={v} x1={x(v)} y1={base - (landing ? 9 : 4)} x2={x(v)} y2={base + (landing ? 9 : 4)} stroke="#334155" strokeWidth={landing ? 3 : 1.5} />;
            })}
            {Array.from({ length: count }, (_, i) => {
                const a = x(i * step);
                const b = x((i + 1) * step);
                const on = i < shown;
                return (
                    <g key={i}>
                        <path d={`M${a} ${base - 4} Q${(a + b) / 2} ${base - 74} ${b} ${base - 4}`} fill="none" stroke={on ? rowColour(i) : "#cbd5e1"} strokeWidth={on ? 5 : 3} strokeDasharray={on ? undefined : "6 6"} strokeLinecap="round" />
                        {on && (
                            <text x={(a + b) / 2} y={base - 50} textAnchor="middle" fontSize={16} fontWeight={800} fill={rowColour(i)}>
                                +{step}
                            </text>
                        )}
                    </g>
                );
            })}
            {Array.from({ length: count + 1 }, (_, i) => {
                const lit = i <= shown;
                return (
                    <g key={i}>
                        <circle cx={x(i * step)} cy={base} r={lit ? 8 : 5} fill={lit ? "#f59e0b" : "#e2e8f0"} stroke="#334155" strokeWidth={2} />
                        <text x={x(i * step)} y={base + 32} textAnchor="middle" fontSize={lit ? 20 : 16} fontWeight={lit ? 800 : 500} fill={lit ? "#0f172a" : "#94a3b8"}>
                            {i * step}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

/** The friendly race: a little car drives along the road to the finish line. */
export function RaceTrack({ progress }: { progress: number }) {
    const p = Math.max(0, Math.min(1, progress));
    const carX = 14 + p * 430;
    const flags = [0.25, 0.5, 0.75];
    return (
        <svg viewBox="0 0 640 130" className="w-full" role="img" aria-label={`The car has done ${Math.round(p * 100)} percent of the race`}>
            <rect width={640} height={130} rx={18} fill="#bbf7d0" />
            <circle cx={60} cy={20} r={5} fill="#facc15" />
            <circle cx={300} cy={14} r={4} fill="#f472b6" />
            <circle cx={580} cy={22} r={5} fill="#fb923c" />
            <rect x={0} y={34} width={640} height={72} fill="#475569" />
            <line x1={0} y1={70} x2={640} y2={70} stroke="#f8fafc" strokeWidth={3} strokeDasharray="22 16" />
            {Array.from({ length: 6 }, (_, i) =>
                Array.from({ length: 2 }, (_, j) => <rect key={`${i}-${j}`} x={560 + j * 14} y={34 + i * 12} width={14} height={12} fill={(i + j) % 2 ? "#0f172a" : "#f8fafc"} />),
            )}
            <text x={567} y={124} textAnchor="middle" fontSize={14} fontWeight={800} fill="#14532d">
                FINISH
            </text>
            <text x={24} y={124} fontSize={14} fontWeight={800} fill="#14532d">
                START
            </text>
            {flags.map((f) => (
                <g key={f}>
                    <line x1={14 + f * 430 + 52} y1={106} x2={14 + f * 430 + 52} y2={90} stroke="#f8fafc" strokeWidth={2} />
                    <path d={`M${14 + f * 430 + 52} 90 l12 5 l-12 5z`} fill={p >= f ? "#facc15" : "#e2e8f0"} />
                </g>
            ))}
            <g transform={`translate(${carX} 0)`} style={{ transform: `translateX(${carX}px)`, transition: "transform 0.8s ease-in-out" }}>
                <rect x={0} y={52} width={100} height={30} rx={10} fill="#ef4444" stroke="#7f1d1d" strokeWidth={2} />
                <path d="M24 52 L36 32 H66 L80 52 Z" fill="#ef4444" stroke="#7f1d1d" strokeWidth={2} />
                <path d="M31 50 L40 36 H50 V50 Z M54 50 V36 H64 L73 50 Z" fill="#bae6fd" />
                <circle cx={96} cy={64} r={4} fill="#fde047" />
                <circle cx={24} cy={84} r={11} fill="#0f172a" />
                <circle cx={24} cy={84} r={5} fill="#cbd5e1" />
                <circle cx={76} cy={84} r={11} fill="#0f172a" />
                <circle cx={76} cy={84} r={5} fill="#cbd5e1" />
                <circle cx={52} cy={44} r={0} />
            </g>
        </svg>
    );
}

/** The ×9 finger trick for number n (1 to 10). */
export function FingerScene({ n }: { n: number }) {
    const f = fingerTrick(n);
    const x = (i: number) => 24 + i * 56 + (i >= 5 ? 40 : 0);
    return (
        <svg viewBox="0 0 640 190" className="w-full" role="img" aria-label={`Fold down finger ${n}. ${f.tens} tens and ${f.ones} ones make ${f.answer}.`}>
            {Array.from({ length: 10 }, (_, i) => {
                const folded = i === n - 1;
                const left = i < n - 1;
                const h = folded ? 34 : 100;
                return (
                    <g key={i}>
                        <rect x={x(i)} y={130 - h} width={44} height={h} rx={22} fill={folded ? "#cbd5e1" : left ? "#60a5fa" : "#fb923c"} stroke="#1e293b" strokeOpacity={0.4} strokeWidth={2} />
                        <text x={x(i) + 22} y={152} textAnchor="middle" fontSize={16} fontWeight={700} fill="#334155">
                            {i + 1}
                        </text>
                    </g>
                );
            })}
            <text x={(x(0) + x(Math.max(0, n - 2)) + 44) / 2} y={18} textAnchor="middle" fontSize={18} fontWeight={800} fill="#2563eb" opacity={f.tens ? 1 : 0.3}>
                {f.tens} tens
            </text>
            <text x={(x(Math.min(9, n)) + x(9) + 44) / 2} y={18} textAnchor="middle" fontSize={18} fontWeight={800} fill="#ea580c" opacity={f.ones ? 1 : 0.3}>
                {f.ones} ones
            </text>
            <text x={320} y={182} textAnchor="middle" fontSize={20} fontWeight={800} fill="#0f172a">
                9 × {n} = {f.answer}
            </text>
        </svg>
    );
}
