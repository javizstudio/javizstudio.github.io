"use client";

import { useRef, useState } from "react";
import { fmtLine, gradientOf, mkLine, onLine, pt, type Line } from "../../algebra-quest/engine";
import { eq, fmtQ, isZero, parseQ, q, toNum, div as qdiv } from "../../algebra-quest/rational";
import { checkGradient, parallelSolved, starsByTries, throughSolved, type Kind } from "../../algebra-quest/levels";
import { Btn, GraphSvg, LinePath, Msg, Star, gridPoint, gx, gy, starsByMoves, useAutoWin } from "./shared";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A line you can shape: drag the round handle for c, the diamond handle for the slope, or use the sliders. */
export function useLineEditor() {
    const [m2, setM2] = useState(0); // gradient in halves
    const [c, setC] = useState(0);
    const [moves, setMoves] = useState(0);
    const drag = useRef<"c" | "m" | null>(null);
    const svg = useRef<SVGSVGElement | null>(null);
    const line: Line = mkLine(m2, c, 2);
    const bump = () => setMoves((v) => v + 1);
    const handlers = {
        onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
            if (!drag.current || !svg.current) return;
            const p = gridPoint(svg.current, e.clientX, e.clientY);
            const y = clamp(Math.round(p.y), -10, 10);
            if (drag.current === "c") setC(y);
            else setM2(clamp(y - c, -12, 12));
        },
        onPointerUp: () => {
            drag.current = null;
        },
    };
    const begin = (which: "c" | "m", e: React.PointerEvent) => {
        drag.current = which;
        bump();
        e.stopPropagation();
        (e.target as Element).setPointerCapture?.(e.pointerId);
    };
    const handles = (
        <g>
            <circle cx={gx(0)} cy={gy(c)} r={11} fill="#f97316" stroke="#fff" strokeWidth={3} className="cursor-ns-resize" onPointerDown={(e) => begin("c", e)} />
            <rect x={gx(2) - 9} y={gy(clamp(c + m2, -10.5, 10.5)) - 9} width={18} height={18} rx={3} fill="#a855f7" stroke="#fff" strokeWidth={3} transform={`rotate(45 ${gx(2)} ${gy(clamp(c + m2, -10.5, 10.5))})`} className="cursor-ns-resize" onPointerDown={(e) => begin("m", e)} />
        </g>
    );
    const sliders = (
        <div className="flex flex-col gap-2">
            <label className="block text-sm font-bold">
                <span className="flex justify-between">
                    <span>m (gradient)</span>
                    <span className="font-mono">{m2 / 2}</span>
                </span>
                <input
                    type="range"
                    min={-6}
                    max={6}
                    step={0.5}
                    value={m2 / 2}
                    onChange={(e) => {
                        setM2(Math.round(Number(e.target.value) * 2));
                        bump();
                    }}
                    className="mt-1 w-full accent-[#a855f7]"
                />
            </label>
            <label className="block text-sm font-bold">
                <span className="flex justify-between">
                    <span>c (where it crosses the y-axis)</span>
                    <span className="font-mono">{c}</span>
                </span>
                <input
                    type="range"
                    min={-10}
                    max={10}
                    step={1}
                    value={c}
                    onChange={(e) => {
                        setC(Number(e.target.value));
                        bump();
                    }}
                    className="mt-1 w-full accent-[#f97316]"
                />
            </label>
        </div>
    );
    return { line, m2, c, moves, svg, handlers, handles, sliders };
}

export function ThroughLevel({ level, onSolved }: { level: Kind<"through">; onSolved: (stars: number) => void }) {
    const ed = useLineEditor();
    const ok = throughSolved(level, ed.line);
    useAutoWin(ok, () => onSolved(starsByMoves(ed.moves)));
    const hits = level.stars.map(([x, y]) => onLine(ed.line, pt(x, y)));
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
            <GraphSvg svgRef={ed.svg} label={`Graph with two stars and the line ${fmtLine(ed.line)}`} {...ed.handlers}>
                <LinePath m={toNum(ed.line.m)} c={toNum(ed.line.c)} color="#f97316" />
                {level.stars.map(([x, y], i) => (
                    <Star key={i} x={x} y={y} on={hits[i]} label={`(${x}, ${y})`} />
                ))}
                {ed.handles}
            </GraphSvg>
            <div className="flex flex-col gap-3">
                <p className="rounded-xl border-2 border-border bg-card px-3 py-2 text-center font-mono text-2xl font-extrabold">{fmtLine(ed.line)}</p>
                {ed.sliders}
                <Msg tone={ok ? "good" : "info"}>{ok ? "Both stars are on the line!" : `${hits.filter(Boolean).length} of 2 stars on the line. Drag the orange dot for c and the purple diamond for the slope.`}</Msg>
            </div>
        </div>
    );
}

export function ParallelLevel({ level, onSolved }: { level: Kind<"parallel">; onSolved: (stars: number) => void }) {
    const ed = useLineEditor();
    const ok = parallelSolved(level, ed.line);
    useAutoWin(ok, () => onSolved(starsByMoves(ed.moves)));
    const same = eq(ed.line.m, level.ref.m);
    const hit = onLine(ed.line, pt(...level.star));
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
            <GraphSvg svgRef={ed.svg} label={`Graph with the dashed line ${fmtLine(level.ref)}, a star, and your line ${fmtLine(ed.line)}`} {...ed.handlers}>
                <LinePath m={toNum(level.ref.m)} c={toNum(level.ref.c)} color="#64748b" dash />
                <LinePath m={toNum(ed.line.m)} c={toNum(ed.line.c)} color="#f97316" />
                <Star x={level.star[0]} y={level.star[1]} on={hit} label={`(${level.star[0]}, ${level.star[1]})`} />
                {ed.handles}
            </GraphSvg>
            <div className="flex flex-col gap-3">
                <p className="text-center text-sm font-bold text-[#475569]">Dashed line: {fmtLine(level.ref)}</p>
                <p className="rounded-xl border-2 border-border bg-card px-3 py-2 text-center font-mono text-2xl font-extrabold">{fmtLine(ed.line)}</p>
                {ed.sliders}
                <Msg tone={ok ? "good" : "info"}>{ok ? "Parallel, and through the star!" : `${same ? "✔ Parallel." : "✘ Not parallel yet: the gradient must match."} ${hit ? "✔ On the star." : "✘ Not on the star yet."}`}</Msg>
            </div>
        </div>
    );
}

export function GradientLevel({ level, onSolved }: { level: Kind<"gradient">; onSolved: (stars: number) => void }) {
    const [text, setText] = useState("");
    const [wrong, setWrong] = useState(0);
    const [ok, setOk] = useState(false);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: "Count the steps up (rise) and across (run). Gradient = rise ÷ run." });
    useAutoWin(ok, () => onSolved(starsByTries(wrong)));
    const [a, b] = [level.a, level.b];
    const lineM = toNum(gradientOf(pt(...a), pt(...b))!);
    const cc = a[1] - lineM * a[0];
    const check = () => {
        const v = parseQ(text);
        if (!v) return setMsg({ tone: "bad", text: "Type a number, like 2, -3 or 3/2." });
        if (checkGradient(level, v)) {
            setOk(true);
            return setMsg({ tone: "good", text: `Yes! rise ÷ run = ${fmtQ(v)}.` });
        }
        setWrong((w) => w + 1);
        const g = gradientOf(pt(...a), pt(...b))!;
        if (!isZero(v) && eq(qdiv(q(1), v), g)) setMsg({ tone: "bad", text: "That is run ÷ rise. Turn it over: gradient = rise ÷ run." });
        else if (eq(v, q(-g.n, g.d))) setMsg({ tone: "bad", text: `Check the direction. This line goes ${g.n > 0 ? "up" : "down"} as you move right, so the gradient is ${g.n > 0 ? "positive" : "negative"}.` });
        else setMsg({ tone: "bad", text: "Not yet. Count how far up or down from A to B, and how far across." });
    };
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
            <GraphSvg label={`Graph with points A at (${a[0]}, ${a[1]}) and B at (${b[0]}, ${b[1]})`}>
                <LinePath m={lineM} c={cc} color="#a855f7" width={2.5} />
                <polyline points={`${gx(a[0])},${gy(a[1])} ${gx(b[0])},${gy(a[1])} ${gx(b[0])},${gy(b[1])}`} fill="none" stroke="#0ea5e9" strokeWidth={2.5} strokeDasharray="6 4" />
                <text x={(gx(a[0]) + gx(b[0])) / 2} y={gy(a[1]) + (b[1] > a[1] ? 16 : -8)} fontSize="12" fontWeight="bold" textAnchor="middle" fill="#0369a1">
                    run
                </text>
                <text x={gx(b[0]) + 6} y={(gy(a[1]) + gy(b[1])) / 2 + 4} fontSize="12" fontWeight="bold" fill="#0369a1">
                    rise
                </text>
                {([["A", a], ["B", b]] as const).map(([name, p]) => (
                    <g key={name}>
                        <circle cx={gx(p[0])} cy={gy(p[1])} r={7} fill="#f97316" stroke="#fff" strokeWidth={2} />
                        <text x={gx(p[0]) - 10} y={gy(p[1]) - 10} fontSize="13" fontWeight="bold" fill="#9a3412" textAnchor="end">
                            {name} ({p[0]}, {p[1]})
                        </text>
                    </g>
                ))}
            </GraphSvg>
            <div className="flex flex-col gap-3">
                <p className="rounded-xl border-2 border-border bg-card px-3 py-2 text-center text-lg font-bold">
                    gradient = rise ÷ run
                </p>
                <label className="flex items-center gap-2 text-lg font-bold">
                    Gradient:
                    <input aria-label="gradient" inputMode="text" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && check()} className="w-28 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono" />
                </label>
                <Msg tone={msg.tone}>{msg.text}</Msg>
                <Btn tone="go" onClick={check} disabled={ok}>
                    Check
                </Btn>
            </div>
        </div>
    );
}
