"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

/** A number that glides to its target (used for the tilting scale). */
export function useTween(target: number, ms = 600) {
    const cur = useRef(target);
    const [v, setV] = useState(target);
    useEffect(() => {
        const from = cur.current;
        const t0 = performance.now();
        let raf = 0;
        const tick = (now: number) => {
            const k = Math.min(1, (now - t0) / ms);
            cur.current = from + (target - from) * (1 - (1 - k) ** 3);
            setV(cur.current);
            if (k < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [target, ms]);
    return v;
}

export const starsByMoves = (moves: number) => (moves <= 30 ? 3 : moves <= 80 ? 2 : 1);

/** Calls `fn` shortly after `ok` turns true, so the player can see the happy picture first. */
export function useAutoWin(ok: boolean, fn: () => void, delay = 800) {
    const latest = useRef(fn);
    useEffect(() => {
        latest.current = fn;
    });
    useEffect(() => {
        if (!ok) return;
        const t = setTimeout(() => latest.current(), delay);
        return () => clearTimeout(t);
    }, [ok, delay]);
}

export function Msg({ tone = "info", children }: { tone?: "info" | "bad" | "good"; children: ReactNode }) {
    const c = tone === "bad" ? "border-[#f97316] bg-[#fff7ed] text-[#9a3412]" : tone === "good" ? "border-[#22c55e] bg-[#f0fdf4] text-[#166534]" : "border-[#38bdf8] bg-[#f0f9ff] text-[#075985]";
    return (
        <p role="status" aria-live="polite" className={`rounded-xl border-2 px-3 py-2 text-sm font-semibold ${c}`}>
            {children}
        </p>
    );
}

export function Btn({ children, onClick, disabled, tone = "plain", title }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: "plain" | "go" | "warn"; title?: string }) {
    const c = tone === "go" ? "border-[#16a34a] bg-[#22c55e] text-white hover:bg-[#16a34a]" : tone === "warn" ? "border-[#ea580c] bg-[#fb923c] text-white hover:bg-[#ea580c]" : "border-border bg-card hover:bg-accent";
    return (
        <button type="button" title={title} disabled={disabled} onClick={onClick} className={`rounded-xl border-2 px-3 py-2 text-base font-bold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${c}`}>
            {children}
        </button>
    );
}

/** − n + with limits; can skip zero. */
export function Stepper({ label, value, min, max, skipZero, onChange }: { label: string; value: number; min: number; max: number; skipZero?: boolean; onChange: (v: number) => void }) {
    const move = (d: number) => {
        let v = value + d;
        if (skipZero && v === 0) v += d;
        onChange(Math.max(min, Math.min(max, v)));
    };
    return (
        <div className="flex items-center gap-2" role="group" aria-label={label}>
            <span className="text-sm font-bold">{label}</span>
            <button type="button" aria-label={`${label} down`} onClick={() => move(-1)} className="h-10 w-10 rounded-full border-2 border-border bg-card text-xl font-extrabold hover:bg-accent">
                −
            </button>
            <span className="w-10 text-center font-mono text-xl font-extrabold" aria-live="polite">
                {value}
            </span>
            <button type="button" aria-label={`${label} up`} onClick={() => move(1)} className="h-10 w-10 rounded-full border-2 border-border bg-card text-xl font-extrabold hover:bg-accent">
                +
            </button>
        </div>
    );
}

// ---------- the graph grid: 440 x 440, 20 pixels per unit, origin in the middle ----------
export const GS = 20;
export const GO = 220;
export const gx = (x: number) => GO + x * GS;
export const gy = (y: number) => GO - y * GS;

/** Pointer position on the grid, in grid units (not snapped). */
export function gridPoint(svg: SVGSVGElement, clientX: number, clientY: number) {
    const r = svg.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * 440 - GO, y: 0 - (((clientY - r.top) / r.height) * 440 - GO) };
}

export function starPoints(cx: number, cy: number, R = 12, r = 5) {
    return Array.from({ length: 10 }, (_, i) => {
        const a = (Math.PI / 5) * i - Math.PI / 2;
        const rad = i % 2 === 0 ? R : r;
        return `${(cx + Math.cos(a) * rad).toFixed(1)},${(cy + Math.sin(a) * rad).toFixed(1)}`;
    }).join(" ");
}

export function Star({ x, y, on, label }: { x: number; y: number; on: boolean; label?: string }) {
    return (
        <g>
            {on && <circle cx={gx(x)} cy={gy(y)} r={17} fill="#4ade8055" />}
            <polygon points={starPoints(gx(x), gy(y), 13, 5.5)} fill={on ? "#22c55e" : "#facc15"} stroke="#92400e" strokeWidth={1.5} strokeLinejoin="round" />
            {label && (
                <text x={gx(x) + 15} y={gy(y) - 10} fontSize="11" fontWeight="bold" fill="#334155">
                    {label}
                </text>
            )}
        </g>
    );
}

export function GraphSvg({ svgRef, children, label, onPointerMove, onPointerUp, onPointerDown }: { svgRef?: RefObject<SVGSVGElement | null>; children: ReactNode; label: string; onPointerMove?: (e: React.PointerEvent<SVGSVGElement>) => void; onPointerUp?: () => void; onPointerDown?: (e: React.PointerEvent<SVGSVGElement>) => void }) {
    const ticks = Array.from({ length: 21 }, (_, i) => i - 10);
    return (
        <svg ref={svgRef} viewBox="0 0 440 440" className="w-full touch-none select-none rounded-2xl border-4 border-[#1e293b] bg-white" role="img" aria-label={label} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            <defs>
                <clipPath id="gclip">
                    <rect x={gx(-10.5)} y={gy(10.5)} width={21 * GS} height={21 * GS} />
                </clipPath>
            </defs>
            {ticks.map((t) => (
                <g key={t}>
                    <line x1={gx(t)} y1={gy(-10.5)} x2={gx(t)} y2={gy(10.5)} stroke={t === 0 ? "#0f172a" : "#e2e8f0"} strokeWidth={t === 0 ? 2 : 1} />
                    <line x1={gx(-10.5)} y1={gy(t)} x2={gx(10.5)} y2={gy(t)} stroke={t === 0 ? "#0f172a" : "#e2e8f0"} strokeWidth={t === 0 ? 2 : 1} />
                    {t !== 0 && t % 2 === 0 && (
                        <>
                            <text x={gx(t)} y={gy(0) + 13} fontSize="9" textAnchor="middle" fill="#64748b">
                                {t}
                            </text>
                            <text x={gx(0) - 4} y={gy(t) + 3} fontSize="9" textAnchor="end" fill="#64748b">
                                {t}
                            </text>
                        </>
                    )}
                </g>
            ))}
            <text x={gx(10.4)} y={gy(0) - 5} fontSize="12" fontWeight="bold" textAnchor="end" fill="#0f172a">
                x
            </text>
            <text x={gx(0) + 6} y={gy(10.4) + 10} fontSize="12" fontWeight="bold" fill="#0f172a">
                y
            </text>
            <g clipPath="url(#gclip)">{children}</g>
        </svg>
    );
}

/** A straight line across the whole grid */
export function LinePath({ m, c, color, dash, width = 3 }: { m: number; c: number; color: string; dash?: boolean; width?: number }) {
    return <line x1={gx(-11)} y1={gy(m * -11 + c)} x2={gx(11)} y2={gy(m * 11 + c)} stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dash ? "8 6" : undefined} />;
}
