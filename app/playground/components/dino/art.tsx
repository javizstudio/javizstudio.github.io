"use client";

import type { ReactNode } from "react";
import type { Part, Prim, Shape } from "../../dino-dig/skeleton";
import { FRAME_H, FRAME_W, GROUND_Y } from "../../dino-dig/skeleton";

export const BONE = "#f3e9cf";
export const BONE_FAR = "#d6c8a2";
export const BONE_EDGE = "#8b7a55";

function shade(hex: string, k: number) {
    const n = parseInt(hex.slice(1), 16);
    const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Draws shapes around (0,0). `color` turns the skeleton into a solid cartoon animal. */
export function Prims({ prims, color, cracked }: { prims: Prim[]; color?: string; cracked?: boolean }) {
    const fill = (far?: boolean) => (color ? (far ? shade(color, 0.8) : color) : far ? BONE_FAR : BONE);
    const edge = color ? shade(color, 0.6) : BONE_EDGE;
    const grow = color ? 1.5 : 1;
    return (
        <g strokeLinecap="round" strokeLinejoin="round">
            {prims.map((p, i) => {
                if (p.t === "c") return <circle key={i} cx={p.x} cy={p.y} r={p.r} fill={p.dark ? "#3b2f1d" : fill()} stroke={edge} strokeWidth={1.4} />;
                if (p.t === "e") return <ellipse key={i} cx={p.x} cy={p.y} rx={p.rx} ry={p.ry} fill={p.dark ? "#3b2f1d" : fill()} stroke={edge} strokeWidth={1.4} />;
                if (p.t === "p") return <polygon key={i} points={p.pts.map((q) => q.join(",")).join(" ")} fill={p.dark ? "#3b2f1d" : color ? fill(p.far) : "#fffaf0"} stroke={edge} strokeWidth={1.4} />;
                const w = p.w * grow;
                return (
                    <g key={i}>
                        <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={edge} strokeWidth={w + 3} />
                        <line x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={fill(p.far)} strokeWidth={w} />
                    </g>
                );
            })}
            {cracked && <polyline points="-14,-6 -4,2 -8,8 4,14 0,20" fill="none" stroke="#3b2f1d" strokeWidth={2} />}
        </g>
    );
}

export function PartG({ part, x, y, scale = 1, color, opacity = 1 }: { part: Part; x: number; y: number; scale?: number; color?: string; opacity?: number }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${scale})`} opacity={opacity}>
            <Prims prims={part.prims} color={color} />
        </g>
    );
}

/** The complete animal. Pass `color` for the solid cartoon look. */
export function Skeleton({ shape, color, className, children, label }: { shape: Shape; color?: string; className?: string; children?: ReactNode; label?: string }) {
    return (
        <svg viewBox={`0 0 ${FRAME_W} ${FRAME_H}`} className={className ?? "w-full"} role="img" aria-label={label ?? shape.dino}>
            <ellipse cx={FRAME_W / 2} cy={GROUND_Y + 4} rx={170} ry={7} fill="#000" opacity={0.12} />
            {shape.parts.map((p) => (
                <PartG key={p.id} part={p} x={p.cx} y={p.cy} color={color} />
            ))}
            {color && <Eyes shape={shape} />}
            {children}
        </svg>
    );
}

function Eyes({ shape }: { shape: Shape }) {
    const skull = shape.parts.find((p) => p.id === "skull")!;
    const eye = skull.prims.find((p) => p.t === "c" && p.dark);
    if (!eye || eye.t !== "c") return null;
    return <circle cx={skull.cx + eye.x} cy={skull.cy + eye.y} r={eye.r + 1.5} fill="#fff" stroke="#3b2f1d" strokeWidth={1.5} />;
}

export function EyesDot({ shape }: { shape: Shape }) {
    const skull = shape.parts.find((p) => p.id === "skull")!;
    const eye = skull.prims.find((p) => p.t === "c" && p.dark);
    if (!eye || eye.t !== "c") return null;
    return <circle cx={skull.cx + eye.x + 1} cy={skull.cy + eye.y} r={Math.max(2, eye.r * 0.6)} fill="#111" />;
}
