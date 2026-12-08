"use client";

import { useRef } from "react";
import { angleOf, dragHour, dragMinute, hourHandAngle, minuteHandAngle, mod, splitTotal } from "../../time-and-money/clock";

const C = 150;

const point = (deg: number, r: number) => ({ x: C + r * Math.sin((deg * Math.PI) / 180), y: C - r * Math.cos((deg * Math.PI) / 180) });

type Props = {
    /** The time on the face, minutes since 12:00 (0 to 719) */
    total: number;
    /** When set, the hands can be dragged. The minute hand jumps in steps of `minuteSnap` minutes. */
    onChange?: (total: number) => void;
    minuteSnap?: number;
    /** Called when the time changes by dragging: "tick" for a step, "hour" when the minute hand passes 12 */
    onSound?: (kind: "tick" | "hour") => void;
};

/** An analogue clock. The hour hand moves with the minutes, as on a real clock. */
export default function ClockFace({ total, onChange, minuteSnap = 1, onSound }: Props) {
    const svg = useRef<SVGSVGElement>(null);
    const mode = useRef<"hour" | "minute" | null>(null);
    const live = useRef(total);
    const interactive = !!onChange;
    const { h, m } = splitTotal(total);
    const hDeg = hourHandAngle(total);
    const mDeg = minuteHandAngle(total);
    const hTip = point(hDeg, 56);
    const mTip = point(mDeg, 104);

    function apply(next: number) {
        if (next === live.current) return;
        const crossed = next % 60 === 0 && live.current % 60 !== 0;
        live.current = next;
        onChange?.(next);
        onSound?.(crossed ? "hour" : "tick");
    }
    function pos(e: React.PointerEvent) {
        const r = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - r.left) * 300) / r.width - C, y: ((e.clientY - r.top) * 300) / r.height - C };
    }
    function move(e: React.PointerEvent) {
        if (!mode.current) return;
        const p = pos(e);
        const a = angleOf(p.x, p.y);
        apply(mode.current === "hour" ? dragHour(live.current, a) : dragMinute(live.current, a, minuteSnap));
    }

    return (
        <svg
            ref={svg}
            viewBox="0 0 300 300"
            className={`mx-auto w-full max-w-[22rem] select-none ${interactive ? "touch-none" : ""}`}
            role="img"
            aria-label={`Clock showing ${h}:${String(m).padStart(2, "0")}`}
            tabIndex={interactive ? 0 : undefined}
            onPointerDown={(e) => {
                if (!interactive) return;
                live.current = total;
                const p = pos(e);
                // touch inside the middle to move the short hand, near the edge to move the long hand
                mode.current = Math.hypot(p.x, p.y) < 80 ? "hour" : "minute";
                svg.current!.setPointerCapture(e.pointerId);
                move(e);
            }}
            onPointerMove={move}
            onPointerUp={() => (mode.current = null)}
            onPointerCancel={() => (mode.current = null)}
            onKeyDown={(e) => {
                if (!interactive) return;
                const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
                if (step) {
                    e.preventDefault();
                    live.current = total;
                    apply(mod(total + step * minuteSnap, 720));
                } else if (e.key === "PageUp" || e.key === "PageDown") {
                    e.preventDefault();
                    live.current = total;
                    apply(mod(total + (e.key === "PageUp" ? 60 : -60), 720));
                }
            }}
        >
            <circle cx={C} cy={C} r={142} fill="#fbbf24" stroke="#92400e" strokeWidth={6} />
            <circle cx={C} cy={C} r={128} fill="#fffbeb" stroke="#92400e" strokeWidth={2} />
            {Array.from({ length: 60 }, (_, i) => {
                const a = i * 6;
                const big = i % 5 === 0;
                const p1 = point(a, big ? 114 : 120);
                const p2 = point(a, 126);
                return <line key={i} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#78350f" strokeWidth={big ? 3 : 1.2} strokeLinecap="round" />;
            })}
            {Array.from({ length: 12 }, (_, i) => {
                const n = i + 1;
                const p = point(n * 30, 84);
                return (
                    <text key={n} x={p.x} y={p.y + 8} textAnchor="middle" fontSize={22} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#1e293b">
                        {n}
                    </text>
                );
            })}
            <line x1={C} y1={C} x2={hTip.x} y2={hTip.y} stroke="#1d4ed8" strokeWidth={11} strokeLinecap="round" />
            <line x1={C} y1={C} x2={mTip.x} y2={mTip.y} stroke="#dc2626" strokeWidth={6} strokeLinecap="round" />
            <circle cx={C} cy={C} r={8} fill="#1e293b" />
            {interactive && (
                <>
                    <circle cx={hTip.x} cy={hTip.y} r={13} fill="#93c5fd" stroke="#1d4ed8" strokeWidth={3} className="cursor-grab" />
                    <circle cx={mTip.x} cy={mTip.y} r={13} fill="#fca5a5" stroke="#dc2626" strokeWidth={3} className="cursor-grab" />
                </>
            )}
        </svg>
    );
}
