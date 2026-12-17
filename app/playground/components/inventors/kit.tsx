import type { ReactNode } from "react";

// Small drawing helpers shared by every animated scene. Everything is plain SVG, drawn in code.

export const f = (n: number) => Math.round(n * 100) / 100;
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** 0 to 1 and back again, once every `period` seconds. */
export const pulse = (t: number, period = 2) => 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period);
/** A saw-tooth from 0 to 1, once every `period` seconds. */
export const loop = (t: number, period = 2) => (((t % period) + period) % period) / period;

export const INK = "#1e293b";

export function Stage({ children, label, sky = "#e0f2fe" }: { children: ReactNode; label: string; sky?: string }) {
    return (
        <svg viewBox="0 0 320 200" className="w-full rounded-2xl" role="img" aria-label={label}>
            <rect width="320" height="200" fill={sky} />
            {children}
        </svg>
    );
}

export function Ground({ y = 160, color = "#a3e635" }: { y?: number; color?: string }) {
    return <rect x="0" y={y} width="320" height={200 - y} fill={color} opacity="0.55" />;
}

export function T({ x, y, children, size = 11, fill = INK, anchor = "middle", weight = 700 }: { x: number; y: number; children: ReactNode; size?: number; fill?: string; anchor?: "start" | "middle" | "end"; weight?: number }) {
    return (
        <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} fontWeight={weight} fontFamily="ui-rounded, system-ui, sans-serif">
            {children}
        </text>
    );
}

export function Arrow({ x1, y1, x2, y2, color = "#ef4444", w = 3 }: { x1: number; y1: number; x2: number; y2: number; color?: string; w?: number }) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    const h = 4 + w * 1.5;
    const p = (da: number) => `${f(x2 - h * Math.cos(a + da))},${f(y2 - h * Math.sin(a + da))}`;
    return (
        <g>
            <line x1={x1} y1={y1} x2={f(x2 - h * 0.7 * Math.cos(a))} y2={f(y2 - h * 0.7 * Math.sin(a))} stroke={color} strokeWidth={w} strokeLinecap="round" />
            <polygon points={`${x2},${y2} ${p(0.45)} ${p(-0.45)}`} fill={color} />
        </g>
    );
}

export function Gear({ cx, cy, r, teeth, rot, fill = "#fbbf24" }: { cx: number; cy: number; r: number; teeth: number; rot: number; fill?: string }) {
    const pts: string[] = [];
    const step = (2 * Math.PI) / teeth;
    for (let i = 0; i < teeth; i++) {
        const a = rad(rot) + i * step;
        for (const [da, rr] of [[0, 0.78], [0.18, 0.78], [0.3, 1], [0.7, 1], [0.82, 0.78]] as const) {
            const an = a + da * step;
            pts.push(`${f(cx + r * rr * Math.cos(an))},${f(cy + r * rr * Math.sin(an))}`);
        }
    }
    return (
        <g>
            <polygon points={pts.join(" ")} fill={fill} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
            <circle cx={cx} cy={cy} r={r * 0.25} fill="#fff" stroke={INK} strokeWidth="1.5" />
        </g>
    );
}

/** A friendly generic cartoon person. It is not a portrait of anyone. */
export function Person({ x, y, s = 1, hue = 200, mood = "smile", hair = "#4b2e1a", skin = "#f2c9a0", wave = 0 }: { x: number; y: number; s?: number; hue?: number; mood?: "smile" | "worry" | "wow"; hair?: string; skin?: string; wave?: number }) {
    const shirt = `hsl(${hue} 70% 55%)`;
    return (
        <g transform={`translate(${x} ${y}) scale(${s})`}>
            <rect x="-14" y="18" width="28" height="30" rx="10" fill={shirt} stroke={INK} strokeWidth="1.5" />
            <line x1="-14" y1="26" x2={f(-24 + wave * 4)} y2={f(40 - wave * 14)} stroke={skin} strokeWidth="6" strokeLinecap="round" />
            <line x1="14" y1="26" x2="24" y2="40" stroke={skin} strokeWidth="6" strokeLinecap="round" />
            <rect x="-9" y="46" width="7" height="14" rx="3" fill="#475569" />
            <rect x="2" y="46" width="7" height="14" rx="3" fill="#475569" />
            <circle cx="0" cy="0" r="19" fill={skin} stroke={INK} strokeWidth="1.5" />
            <path d="M-19 -2 Q-18 -22 0 -21 Q18 -22 19 -2 Q8 -12 -19 -2Z" fill={hair} />
            <circle cx="-7" cy="-1" r="2.4" fill={INK} />
            <circle cx="7" cy="-1" r="2.4" fill={INK} />
            {mood === "smile" && <path d="M-8 8 Q0 15 8 8" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />}
            {mood === "worry" && <path d="M-7 12 Q0 6 7 12" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />}
            {mood === "wow" && <ellipse cx="0" cy="10" rx="4" ry="5" fill={INK} />}
        </g>
    );
}

/** A point part-way along a line made of several points. k runs from 0 to 1. */
export function pointAt(pts: [number, number][], k: number): [number, number] {
    const lens: number[] = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        lens.push(d);
        total += d;
    }
    let at = (((k % 1) + 1) % 1) * total;
    for (let i = 0; i < lens.length; i++) {
        if (at <= lens[i] || i === lens.length - 1) {
            const r = lens[i] === 0 ? 0 : Math.min(1, at / lens[i]);
            return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r];
        }
        at -= lens[i];
    }
    return pts[pts.length - 1];
}
