"use client";

import { DAYS, MONTHS, durationText, fmt12, monthGrid, to12 } from "../../time-and-money/clock";
import { formatMoney, type CurrencyId } from "../../time-and-money/money";
import type { ShopItem } from "../../time-and-money/model";
import { Pile } from "./MoneyArt";

// ---------- time line ----------
type TimeLineProps = { start: number; dur: number; end?: number; show: "end" | "dur" | "start" };

/** A time line from the start to the end of something, with the unknown part shown as "?". */
export function TimeLine({ start, dur, show }: TimeLineProps) {
    const last = start + dur;
    const t0 = Math.floor(start / 60) * 60;
    const t1 = Math.ceil(last / 60) * 60;
    const W = 460;
    const x = (t: number) => 70 + ((t - t0) / (t1 - t0)) * W;
    const hours = Array.from({ length: (t1 - t0) / 60 + 1 }, (_, i) => t0 + i * 60);
    const hourLabel = (t: number) => {
        const { h, pm } = to12(Math.floor(t / 60) % 24);
        return `${h} ${pm ? "pm" : "am"}`;
    };
    const mid = (x(start) + x(last)) / 2;
    const label = (t: number) => {
        const m = ((t % 1440) + 1440) % 1440;
        return fmt12(Math.floor(m / 60), m % 60);
    };
    return (
        <svg viewBox="0 0 600 150" className="w-full max-w-xl" role="img" aria-label={`A time line from ${label(start)} lasting ${durationText(dur)}`}>
            <line x1={36} y1={90} x2={564} y2={90} stroke="#475569" strokeWidth={4} strokeLinecap="round" />
            {hours.map((t) => (
                <g key={t}>
                    <line x1={x(t)} y1={82} x2={x(t)} y2={98} stroke="#475569" strokeWidth={3} />
                    <text x={x(t)} y={120} textAnchor="middle" fontSize={16} fontWeight={700} fontFamily="system-ui, sans-serif" fill="#475569">
                        {hourLabel(t)}
                    </text>
                </g>
            ))}
            <rect x={x(start)} y={74} width={Math.max(4, x(last) - x(start))} height={32} rx={8} fill="#38bdf8" fillOpacity={0.55} stroke="#0369a1" strokeWidth={3} />
            <circle cx={x(start)} cy={90} r={9} fill="#22c55e" stroke="#fff" strokeWidth={3} />
            <circle cx={x(last)} cy={90} r={9} fill="#ef4444" stroke="#fff" strokeWidth={3} />
            <text x={x(start)} y={50} textAnchor="middle" fontSize={20} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#15803d">
                {show === "start" ? "start ?" : `start ${label(start)}`}
            </text>
            <text x={x(last)} y={50} textAnchor="middle" fontSize={20} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#b91c1c">
                {show === "end" ? "end ?" : `end ${label(last)}`}
            </text>
            <text x={mid} y={26} textAnchor="middle" fontSize={18} fontWeight={700} fontFamily="system-ui, sans-serif" fill="#0369a1">
                {show === "dur" ? "how long?" : durationText(dur)}
            </text>
        </svg>
    );
}

// ---------- calendar ----------
type CalendarProps = { year: number; month: number; onPick?: (day: number) => void; picked?: number; right?: number };

/** A month calendar (Monday first). If `onPick` is given, the dates can be tapped. */
export function CalendarView({ year, month, onPick, picked, right }: CalendarProps) {
    const rows = monthGrid(year, month);
    const cw = 52;
    const ch = 40;
    const top = 62;
    return (
        <svg viewBox={`0 0 ${cw * 7 + 8} ${top + rows.length * ch + 8}`} className="w-full max-w-md" role="group" aria-label={`Calendar for ${MONTHS[month]} ${year}`}>
            <rect x={2} y={2} width={cw * 7 + 4} height={top + rows.length * ch + 4} rx={14} fill="#fffbeb" stroke="#92400e" strokeWidth={3} />
            <rect x={2} y={2} width={cw * 7 + 4} height={34} rx={14} fill="#f59e0b" />
            <text x={(cw * 7 + 8) / 2} y={26} textAnchor="middle" fontSize={20} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#451a03">
                {MONTHS[month]} {year}
            </text>
            {[1, 2, 3, 4, 5, 6, 0].map((wd, i) => (
                <text key={wd} x={4 + i * cw + cw / 2} y={54} textAnchor="middle" fontSize={14} fontWeight={800} fontFamily="system-ui, sans-serif" fill={wd === 0 || wd === 6 ? "#b91c1c" : "#1e293b"}>
                    {DAYS[wd].slice(0, 3)}
                </text>
            ))}
            {rows.map((row, ri) =>
                row.map((day, ci) => {
                    if (day === null) return null;
                    const cx = 4 + ci * cw;
                    const cy = top + ri * ch;
                    const on = picked === day;
                    const ok = right === day;
                    return (
                        <g
                            key={`${ri}-${ci}`}
                            role={onPick ? "button" : undefined}
                            tabIndex={onPick ? 0 : undefined}
                            aria-label={onPick ? `${day} ${MONTHS[month]}` : undefined}
                            className={onPick ? "cursor-pointer" : undefined}
                            onClick={() => onPick?.(day)}
                            onKeyDown={(e) => {
                                if (onPick && (e.key === "Enter" || e.key === " ")) {
                                    e.preventDefault();
                                    onPick(day);
                                }
                            }}
                        >
                            <rect x={cx + 2} y={cy + 2} width={cw - 4} height={ch - 4} rx={8} fill={ok ? "#86efac" : on ? "#fde047" : "#ffffff"} stroke={ok ? "#16a34a" : on ? "#ca8a04" : "#fcd34d"} strokeWidth={ok || on ? 3 : 1.5} />
                            <text x={cx + cw / 2} y={cy + ch / 2 + 6} textAnchor="middle" fontSize={18} fontWeight={700} fontFamily="system-ui, sans-serif" fill="#1e293b">
                                {day}
                            </text>
                        </g>
                    );
                }),
            )}
        </svg>
    );
}

// ---------- shop ----------
type ShopProps = { items: ShopItem[]; cur: CurrencyId; paid?: number; change?: Record<number, number>; changeText?: string };

/** A shelf with price tags, and a counter. If `paid` is set, the customer's payment is shown on the counter. */
export function ShopScene({ items, cur, paid, change, changeText }: ShopProps) {
    const n = items.length;
    const gap = 540 / n;
    return (
        <div className="w-full max-w-xl">
            <svg viewBox="0 0 600 230" className="w-full" role="img" aria-label={`A shop with ${items.map((i) => `${i.name} for ${formatMoney(i.price, cur)}`).join(", ")}`}>
                <rect x={0} y={0} width={600} height={230} rx={18} fill="#e0f2fe" />
                <rect x={20} y={14} width={560} height={26} rx={8} fill="#ef4444" />
                {Array.from({ length: 14 }, (_, i) => (
                    <rect key={i} x={20 + i * 40} y={14} width={20} height={26} fill="#ffffff" fillOpacity={0.85} />
                ))}
                <rect x={30} y={120} width={540} height={10} rx={4} fill="#a16207" />
                {items.map((it, i) => {
                    const cx = 30 + gap * i + gap / 2;
                    const text = formatMoney(it.price, cur);
                    const w = Math.max(80, text.length * 15 + 20);
                    return (
                        <g key={it.name}>
                            <text x={cx} y={105} textAnchor="middle" fontSize={56}>
                                {it.emoji}
                            </text>
                            <text x={cx} y={62} textAnchor="middle" fontSize={15} fontWeight={700} fontFamily="system-ui, sans-serif" fill="#334155">
                                {it.name}
                            </text>
                            <rect x={cx - w / 2} y={138} width={w} height={34} rx={8} fill="#fef08a" stroke="#a16207" strokeWidth={2.5} />
                            <text x={cx} y={162} textAnchor="middle" fontSize={20} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#1e293b">
                                {text}
                            </text>
                        </g>
                    );
                })}
                <rect x={0} y={186} width={600} height={44} fill="#92400e" />
                <rect x={0} y={186} width={600} height={8} fill="#b45309" />
                {paid !== undefined && (
                    <g>
                        <rect x={190} y={196} width={220} height={28} rx={14} fill="#fef3c7" stroke="#fde68a" strokeWidth={2} />
                        <text x={300} y={216} textAnchor="middle" fontSize={17} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#451a03">
                            You pay {formatMoney(paid, cur)}
                        </text>
                    </g>
                )}
            </svg>
            {changeText && <p className="mt-2 text-center text-xl font-extrabold">The shopkeeper gives you {changeText} change.</p>}
            {change && (
                <div className="mt-2 rounded-2xl bg-card p-3 text-center">
                    <p className="mb-1 font-bold">Change from the shopkeeper:</p>
                    <Pile counts={change} cur={cur} label="The change the shopkeeper gives you" />
                </div>
            )}
        </div>
    );
}
