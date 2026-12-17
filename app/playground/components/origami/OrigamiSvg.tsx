"use client";

import type { ReactNode } from "react";
import type { Step } from "../../origami/builder";
import { STAGE, foldArrow, guideOpacity, stepFrame, toScreen, viewFor, type View } from "../../origami/diagram";
import type { Pt } from "../../origami/geometry";
import { bbox, frameOf, type Frame } from "../../origami/paper";
import type { Model } from "../../origami/model-core";

export type Colours = { front: string; back: string };

const INK = "#1e293b";
const f1 = (n: number) => n.toFixed(1);
const pts = (v: View, poly: Pt[]) => poly.map((q) => toScreen(v, q)).map((q) => `${f1(q[0])},${f1(q[1])}`).join(" ");

export const VALLEY_DASH = "8 6";
export const MOUNTAIN_DASH = "12 4 2 4";

/** The paper layers, bottom first. */
export function Layers({ frame, v, colours, outlineWidth = 1.6 }: { frame: Frame; v: View; colours: Colours; outlineWidth?: number }) {
    return (
        <g strokeLinejoin="round">
            {frame.layers.map((l, i) => (
                <g key={i} opacity={l.alpha ?? 1}>
                    <polygon points={pts(v, l.poly)} fill={l.front ? colours.front : colours.back} stroke={INK} strokeWidth={outlineWidth} />
                    {l.shade > 0.01 && <polygon points={pts(v, l.poly)} fill="#0f172a" fillOpacity={l.shade * 0.16} />}
                    {l.creases.map(([a, b], j) => {
                        const p = toScreen(v, a);
                        const q = toScreen(v, b);
                        return <line key={j} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="#475569" strokeWidth={1} strokeOpacity={0.8} />;
                    })}
                </g>
            ))}
        </g>
    );
}

function Head({ at, dir, hollow, size = 11 }: { at: Pt; dir: Pt; hollow?: boolean; size?: number }) {
    const l = Math.hypot(dir[0], dir[1]) || 1;
    const d: Pt = [dir[0] / l, dir[1] / l];
    const n: Pt = [-d[1], d[0]];
    const a: Pt = [at[0] - d[0] * size + n[0] * size * 0.55, at[1] - d[1] * size + n[1] * size * 0.55];
    const b: Pt = [at[0] - d[0] * size - n[0] * size * 0.55, at[1] - d[1] * size - n[1] * size * 0.55];
    return <polygon points={`${f1(at[0])},${f1(at[1])} ${f1(a[0])},${f1(a[1])} ${f1(b[0])},${f1(b[1])}`} fill={hollow ? "#ffffff" : INK} stroke={INK} strokeWidth={2} strokeLinejoin="round" />;
}

/** A curved arrow. `hollow` is the mountain arrow, `both` has a head at each end (fold and unfold). */
function Arrow({ from, ctrl, to, hollow, both }: { from: Pt; ctrl: Pt; to: Pt; hollow?: boolean; both?: boolean }) {
    // shorten the ends a little so the heads sit on the tips
    const dirEnd: Pt = [to[0] - ctrl[0], to[1] - ctrl[1]];
    const dirStart: Pt = [from[0] - ctrl[0], from[1] - ctrl[1]];
    const path = `M${f1(from[0])},${f1(from[1])} Q${f1(ctrl[0])},${f1(ctrl[1])} ${f1(to[0])},${f1(to[1])}`;
    return (
        <g>
            <path d={path} fill="none" stroke="#ffffff" strokeWidth={6} strokeLinecap="round" opacity={0.7} />
            <path d={path} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
            <Head at={to} dir={dirEnd} hollow={hollow} />
            {both && <Head at={from} dir={dirStart} hollow={hollow} size={9} />}
        </g>
    );
}

function StraightArrow({ from, to, hollow }: { from: Pt; to: Pt; hollow?: boolean }) {
    return (
        <g>
            <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke="#ffffff" strokeWidth={6} strokeLinecap="round" opacity={0.7} />
            <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
            <Head at={to} dir={[to[0] - from[0], to[1] - from[1]]} hollow={hollow} />
        </g>
    );
}

function Annotations({ step, v, opacity }: { step: Step; v: View; opacity: number }) {
    if (opacity <= 0.01) return null;
    const out: ReactNode[] = [];
    if (step.chord && step.fold) {
        const a = toScreen(v, step.chord[0]);
        const b = toScreen(v, step.chord[1]);
        const dash = step.fold.kind === "valley" ? VALLEY_DASH : MOUNTAIN_DASH;
        out.push(
            <g key="line">
                <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#ffffff" strokeWidth={5} strokeOpacity={0.75} />
                <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={INK} strokeWidth={2.4} strokeDasharray={dash} data-fold={step.fold.kind} />
            </g>,
        );
    }
    for (const [i, g] of (step.guides ?? []).entries()) {
        const a = toScreen(v, g[0]);
        const b = toScreen(v, g[1]);
        out.push(<line key={`g${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#64748b" strokeWidth={1.4} strokeDasharray="1.5 4" strokeLinecap="round" />);
    }
    const arr = foldArrow(step);
    if (arr && (step.arrow === "valley" || step.arrow === "mountain" || step.arrow === "fold-unfold")) {
        out.push(<Arrow key="arrow" from={toScreen(v, arr.from)} ctrl={toScreen(v, arr.ctrl)} to={toScreen(v, arr.to)} hollow={step.arrow === "mountain"} both={step.arrow === "fold-unfold"} />);
    }
    const c = toScreen(v, [v.cx, v.cy]);
    const dot = step.dots?.[0] ? toScreen(v, step.dots[0]) : c;
    if (step.arrow === "turn") {
        const r = 150;
        const hz = step.turn === "horizontal";
        // a flat circle arc: turn about a vertical axis (horizontal) or a horizontal axis
        const A: Pt = hz ? [c[0] + 20, c[1] - r] : [c[0] + r, c[1] - 20];
        const B: Pt = hz ? [c[0] - 20, c[1] - r] : [c[0] + r, c[1] + 20];
        const k: Pt = hz ? [c[0], c[1] - r - 42] : [c[0] + r + 42, c[1]];
        out.push(<Arrow key="turn" from={A} ctrl={k} to={B} both />);
    }
    if (step.arrow === "rotate") {
        const r = 150;
        const a0 = -50;
        const a1 = 25;
        const p = (d: number): Pt => [c[0] + r * Math.cos((d * Math.PI) / 180), c[1] + r * Math.sin((d * Math.PI) / 180)];
        const m = p((a0 + a1) / 2);
        const ctrl: Pt = [c[0] + (m[0] - c[0]) * 1.12, c[1] + (m[1] - c[1]) * 1.12];
        out.push(<Arrow key="rot" from={p(a0)} ctrl={ctrl} to={p(a1)} />);
    }
    if (step.arrow === "squash") {
        out.push(<StraightArrow key="sq1" from={[dot[0], dot[1] - 70]} to={[dot[0], dot[1] - 14]} hollow />);
    }
    if (step.arrow === "reverse") {
        out.push(<Arrow key="rev" from={[dot[0] + 55, dot[1] - 40]} ctrl={[dot[0] + 60, dot[1] + 5]} to={[dot[0] + 12, dot[1] + 25]} hollow />);
    }
    if (step.arrow === "open") {
        out.push(<StraightArrow key="o1" from={[c[0] - 30, c[1]]} to={[c[0] - 110, c[1]]} hollow />, <StraightArrow key="o2" from={[c[0] + 30, c[1]]} to={[c[0] + 110, c[1]]} hollow />);
    }
    if (step.arrow === "inflate") {
        for (const [i, d] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].entries()) {
            out.push(<StraightArrow key={`in${i}`} from={[c[0] + d[0] * 70, c[1] + d[1] * 70]} to={[c[0] + d[0] * 125, c[1] + d[1] * 125]} hollow />);
        }
    }
    for (const [i, d] of (step.dots ?? []).entries()) {
        const q = toScreen(v, d);
        out.push(<circle key={`d${i}`} cx={q[0]} cy={q[1]} r={9} fill="none" stroke="#e11d48" strokeWidth={2.4} strokeDasharray="4 3" />);
    }
    return <g opacity={opacity}>{out}</g>;
}

/** The big diagram for one step at time u (0 to 1) inside the step. */
export function StepDiagram({ step, u, colours, label, svgClass = "w-full rounded-2xl border-2 border-[#cbd5e1] bg-[#f8fafc]" }: { step: Step; u: number; colours: Colours; label: string; svgClass?: string }) {
    const v = viewFor(step);
    const frame = stepFrame(step, u);
    const top = frame.layers[frame.layers.length - 1];
    return (
        <svg viewBox={`0 0 ${STAGE} ${STAGE}`} className={svgClass} role="img" aria-label={label}>
            <rect x={0} y={0} width={STAGE} height={STAGE} fill="#f8fafc" />
            <Layers frame={frame} v={v} colours={colours} />
            <Annotations step={step} v={v} opacity={guideOpacity(u)} />
            <g transform="translate(14 14)">
                <rect width={104} height={26} rx={13} fill="#ffffff" stroke="#cbd5e1" />
                <circle cx={15} cy={13} r={7} fill={top?.front ? colours.front : colours.back} stroke={INK} strokeWidth={1.2} />
                <text x={28} y={17.5} fontSize={12} fontWeight={700} fill={INK}>
                    {top?.front ? "colour side" : "white side"}
                </text>
            </g>
        </svg>
    );
}

function fitView(p: import("../../origami/paper").Paper, box = 300): View {
    const b = bbox(p);
    const w = Math.max(b.x1 - b.x0, 1);
    const h = Math.max(b.y1 - b.y0, 1);
    return { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, scale: Math.min(box / w, box / h, 4) };
}

/** A small picture of the paper after a step (no lines or arrows). */
export function StepThumb({ step, colours, label, className = "w-full rounded-xl border-2 border-[#cbd5e1] bg-[#f8fafc]" }: { step: Step; colours: Colours; label: string; className?: string }) {
    const v = fitView(step.after, 300);
    return (
        <svg viewBox={`0 0 ${STAGE} ${STAGE}`} className={className} role="img" aria-label={label}>
            <Layers frame={frameOf(step.after)} v={v} colours={colours} outlineWidth={2.4} />
        </svg>
    );
}

/** A finished model in colour, with its face or details drawn on. */
export function FinishedModel({ model, locked, label, className = "w-full rounded-xl border-2 border-[#cbd5e1] bg-[#f8fafc]" }: { model: Model; locked?: boolean; label: string; className?: string }) {
    const last = model.steps[model.steps.length - 1].after;
    const v = fitView(last, 290);
    const colours = locked ? { front: "#cbd5e1", back: "#e2e8f0" } : { front: model.colour, back: "#fffdf7" };
    const decor = locked || !model.decor ? [] : model.decor(last);
    return (
        <svg viewBox={`0 0 ${STAGE} ${STAGE}`} className={className} role="img" aria-label={label}>
            <ellipse cx={STAGE / 2} cy={STAGE - 34} rx={110} ry={10} fill="#0f172a" opacity={0.08} />
            <Layers frame={frameOf(last)} v={v} colours={colours} outlineWidth={2.4} />
            {decor.map((d, i) => {
                if (d.t === "circle") {
                    const c = toScreen(v, d.c);
                    return <circle key={i} cx={c[0]} cy={c[1]} r={d.r * v.scale * 0.5} fill={d.fill} stroke={d.stroke} />;
                }
                if (d.t === "line") {
                    const a = toScreen(v, d.a);
                    const b = toScreen(v, d.b);
                    return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={d.stroke} strokeWidth={d.w * v.scale * 0.6} strokeLinecap="round" />;
                }
                return <polygon key={i} points={pts(v, d.pts)} fill={d.fill} stroke={d.stroke} />;
            })}
            {locked && (
                <text x={STAGE / 2} y={STAGE / 2 + 20} textAnchor="middle" fontSize={64} fill="#94a3b8">
                    ?
                </text>
            )}
        </svg>
    );
}

/** A little picture of three lines, for "which line is the mountain fold?". */
export function LineChoice({ kind, colours, label }: { kind: "valley" | "mountain" | "crease"; colours: Colours; label: string }) {
    const dash = kind === "valley" ? VALLEY_DASH : kind === "mountain" ? MOUNTAIN_DASH : undefined;
    return (
        <svg viewBox="0 0 200 140" className="w-full rounded-xl border-2 border-[#cbd5e1] bg-[#f8fafc]" role="img" aria-label={label}>
            <rect x={30} y={15} width={140} height={110} fill={colours.front} stroke={INK} strokeWidth={2} />
            <line x1={20} y1={70} x2={180} y2={70} stroke="#ffffff" strokeWidth={6} opacity={0.7} />
            <line x1={20} y1={70} x2={180} y2={70} stroke={kind === "crease" ? "#475569" : INK} strokeWidth={kind === "crease" ? 1.4 : 2.6} strokeDasharray={dash} />
        </svg>
    );
}

/** One arrow on its own, for "what does this arrow mean?". */
export function ArrowPicture({ kind, label }: { kind: Step["arrow"]; label: string }) {
    const fake = {
        arrow: kind,
        turn: "horizontal",
        fold: undefined,
        dots: undefined,
        guides: undefined,
        chord: undefined,
    } as unknown as Step;
    const v: View = { cx: 0, cy: 0, scale: 1 };
    const c: Pt = [STAGE / 2, STAGE / 2];
    const single: Record<string, ReactNode> = {
        valley: <Arrow from={[120, 250]} ctrl={[150, 120]} to={[280, 250]} />,
        mountain: <Arrow from={[120, 250]} ctrl={[150, 120]} to={[280, 250]} hollow />,
        "fold-unfold": <Arrow from={[120, 250]} ctrl={[150, 120]} to={[280, 250]} both />,
    };
    return (
        <svg viewBox={`0 0 ${STAGE} ${STAGE}`} className="w-full max-w-xs rounded-xl border-2 border-[#cbd5e1] bg-[#f8fafc]" role="img" aria-label={label}>
            <rect x={110} y={180} width={180} height={110} fill="#e2e8f0" stroke={INK} strokeWidth={2} />
            {single[kind] ?? <Annotations step={fake} v={{ ...v, cx: c[0], cy: c[1] }} opacity={1} />}
        </svg>
    );
}
