"use client";

import { useRef } from "react";
import type { Ctl } from "../../simple-machines/game";
import type { Level } from "../../simple-machines/levels";
import { advantage, fmtDist, fmtN, workIn, workOut, type Trade } from "../../simple-machines/physics";

export const W = 600;
export const H = 340;

export type SceneProps<K extends Level["kind"]> = {
    level: Extract<Level, { kind: K }>;
    c: Ctl;
    set: (p: Partial<Ctl>) => void;
    prog: number; // 0..1: how far the machine has moved
    mood: "wait" | "happy" | "worried";
};

/** Drag support for SVG handles: works with mouse, pen and touch (pointer events). */
export function useDrag(svg: React.RefObject<SVGSVGElement | null>, onMove: (p: { x: number; y: number }) => void) {
    const active = useRef(false);
    const at = (e: React.PointerEvent) => {
        const r = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
    };
    return {
        svgProps: {
            onPointerMove: (e: React.PointerEvent) => {
                if (active.current) onMove(at(e));
            },
            onPointerUp: () => {
                active.current = false;
            },
            onPointerCancel: () => {
                active.current = false;
            },
        },
        grab: (e: React.PointerEvent) => {
            (e.target as Element).setPointerCapture?.(e.pointerId);
            active.current = true;
        },
    };
}

/** Moves a value on the arrow keys (for handles that can be focused) */
export const keyStep = (e: React.KeyboardEvent, step: number, change: (delta: number) => void) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") change(step);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") change(-step);
    else return;
    e.preventDefault();
};

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Nearest value of a list */
export const snapTo = (v: number, values: number[]) => values.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), values[0]);

/** Bolt, the friendly robot who needs help */
export function Buddy({ x, y, mood, scale = 1 }: { x: number; y: number; mood: "wait" | "happy" | "worried"; scale?: number }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${scale})`}>
            <line x1={0} y1={-62} x2={0} y2={-74} stroke="#475569" strokeWidth={3} />
            <circle cx={0} cy={-77} r={5} fill={mood === "happy" ? "#facc15" : "#f87171"} />
            <rect x={-22} y={-62} width={44} height={36} rx={10} fill="#93c5fd" stroke="#1e3a8a" strokeWidth={3} />
            <circle cx={-9} cy={-46} r={5} fill="#fff" stroke="#1e3a8a" strokeWidth={2} />
            <circle cx={9} cy={-46} r={5} fill="#fff" stroke="#1e3a8a" strokeWidth={2} />
            <circle cx={-9} cy={mood === "worried" ? -44 : -46} r={2.2} fill="#1e3a8a" />
            <circle cx={9} cy={mood === "worried" ? -44 : -46} r={2.2} fill="#1e3a8a" />
            <path d={mood === "happy" ? "M-9 -36 Q0 -28 9 -36" : mood === "worried" ? "M-9 -31 Q0 -38 9 -31" : "M-8 -33 L8 -33"} fill="none" stroke="#1e3a8a" strokeWidth={2.5} strokeLinecap="round" />
            <rect x={-18} y={-24} width={36} height={32} rx={8} fill="#60a5fa" stroke="#1e3a8a" strokeWidth={3} />
            <circle cx={0} cy={-8} r={5} fill="#facc15" stroke="#1e3a8a" strokeWidth={2} />
            <rect x={-30} y={-22} width={10} height={24} rx={5} fill="#93c5fd" stroke="#1e3a8a" strokeWidth={2.5} />
            <rect x={20} y={-22} width={10} height={24} rx={5} fill="#93c5fd" stroke="#1e3a8a" strokeWidth={2.5} />
            <rect x={-14} y={8} width={10} height={14} rx={3} fill="#1e3a8a" />
            <rect x={4} y={8} width={10} height={14} rx={3} fill="#1e3a8a" />
        </g>
    );
}

export function Arrow({ x1, y1, x2, y2, color, label, lx, ly, anchor = "middle" }: { x1: number; y1: number; x2: number; y2: number; color: string; label?: string; lx?: number; ly?: number; anchor?: "start" | "middle" | "end" }) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const h = 10;
    const p = (da: number) => `${x2 - h * Math.cos(a + da)},${y2 - h * Math.sin(a + da)}`;
    return (
        <g>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={5} strokeLinecap="round" />
            <polygon points={`${x2},${y2} ${p(0.5)} ${p(-0.5)}`} fill={color} />
            {label && (
                <text x={lx ?? (x1 + x2) / 2} y={ly ?? (y1 + y2) / 2 - 8} textAnchor={anchor} fontSize="15" fontWeight="bold" fill={color} stroke="#fff" strokeWidth={3} paintOrder="stroke">
                    {label}
                </text>
            )}
        </g>
    );
}

export const DragRing = ({ cx, cy, r = 14 }: { cx: number; cy: number; r?: number }) => (
    <g pointerEvents="none">
        <circle cx={cx} cy={cy} r={r} fill="#f97316" stroke="#fff" strokeWidth={3} />
        <path d={`M${cx - 6} ${cy} h12 M${cx - 3} ${cy - 3} l-3 3 l3 3 M${cx + 3} ${cy - 3} l3 3 l-3 3`} stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round" />
    </g>
);

export const svgClass = "w-full touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-[#f0f9ff]";

function howHard(ratio: number) {
    return ratio <= 0.1 ? "Very easy" : ratio <= 0.3 ? "Easy" : ratio <= 0.6 ? "Medium" : ratio <= 0.9 ? "Hard" : "Very hard";
}

/** Force meter (newtons and a "how hard" bar), the distances and the work, for machines with forces */
export function Meter({ t, max, prog, helper = "Bolt" }: { t: Trade; max: number | null; prog: number; helper?: string }) {
    const ratio = t.effort / t.load;
    const tooHard = max !== null && t.effort > max + 1e-9;
    const far = Math.max(t.effortDist, t.loadDist);
    const eNow = t.effortDist * prog;
    const lNow = t.loadDist * prog;
    return (
        <section className="card-pop flex flex-col gap-2 p-4" aria-label="Force meter">
            <p className="font-bold">💪 Force meter</p>
            <div>
                <div className="flex justify-between text-sm font-semibold">
                    <span>Your push: {fmtN(t.effort)} N</span>
                    <span>{howHard(ratio)}</span>
                </div>
                <div className="relative mt-1 h-5 overflow-hidden rounded-full border-2 border-[#1e293b] bg-white" role="meter" aria-valuemin={0} aria-valuemax={Math.round(t.load)} aria-valuenow={Math.round(t.effort)} aria-label="How hard you push, out of the weight of the load">
                    <div className={`h-full ${tooHard ? "bg-[#ef4444]" : "bg-[#22c55e]"}`} style={{ width: `${clamp(ratio, 0.02, 1) * 100}%` }} />
                    {max !== null && <div className="absolute top-0 h-full w-[3px] bg-[#1e293b]" style={{ left: `${clamp(max / t.load, 0, 1) * 100}%` }} title={`${helper}'s limit`} />}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                    Full bar = the weight of the load, {fmtN(t.load)} N.{max !== null && ` The black line is ${helper}'s limit, ${fmtN(max)} N.`}
                </p>
                {tooHard && <p className="text-sm font-bold text-[#b91c1c]">Too hard for {helper}!</p>}
                {max !== null && !tooHard && <p className="text-sm font-bold text-[#15803d]">{helper} can do it.</p>}
                {advantage(t) > 0 && <p className="text-sm">Machine advantage: {Number(advantage(t).toFixed(2))}×</p>}
            </div>
            <div className="text-sm">
                <p className="font-semibold">📏 Distance moved</p>
                <Bar label="You push or pull" value={eNow} full={far} color="#f97316" />
                <Bar label="The load moves" value={lNow} full={far} color="#3b82f6" />
                <p className="mt-1 text-xs text-muted-foreground">The bars are the full trip: you move {fmtDist(t.effortDist)}, the load moves {fmtDist(t.loadDist)}.</p>
            </div>
            <div className="rounded-xl bg-[#f1f5f9] p-2 text-sm">
                <p className="font-semibold">⚡ Work = force × distance</p>
                <p>
                    You: {fmtN(t.effort)} N × {fmtDist(t.effortDist)} = <b>{Number(workIn(t).toFixed(1))} J</b>
                </p>
                <p>
                    Load: {fmtN(t.load)} N × {fmtDist(t.loadDist)} = <b>{Number(workOut(t).toFixed(1))} J</b>
                </p>
                <p className="text-xs text-muted-foreground">Same work! Less force means more distance. In real life, friction makes you push a little extra.</p>
            </div>
        </section>
    );
}

function Bar({ label, value, full, color }: { label: string; value: number; full: number; color: string }) {
    return (
        <div className="mt-1">
            <div className="flex justify-between text-xs">
                <span>{label}</span>
                <span className="font-mono">{fmtDist(value)}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full border border-[#1e293b] bg-white">
                <div className="h-full" style={{ width: `${clamp(value / full, 0, 1) * 100}%`, background: color }} />
            </div>
        </div>
    );
}
