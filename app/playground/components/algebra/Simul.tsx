"use client";

import { useRef, useState } from "react";
import { combine, fmtEq2, fmtLine, onLine, pt, remaining, type Eq2 } from "../../algebra-quest/engine";
import { fmtQ, mul, parseQ, q, toNum } from "../../algebra-quest/rational";
import { crossSolved, elimSolved, starsByTries, type Kind } from "../../algebra-quest/levels";
import { Pieces } from "./pieces";
import { Btn, GraphSvg, LinePath, Msg, Stepper, gridPoint, gx, gy, useAutoWin } from "./shared";

const C1 = "#0ea5e9";
const C2 = "#ec4899";
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function CrossLevel({ level, onSolved }: { level: Kind<"cross">; onSolved: (stars: number) => void }) {
    const [dot, setDot] = useState({ x: -8, y: -8 });
    const [wrong, setWrong] = useState(0);
    const [ok, setOk] = useState(false);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: "Drag the yellow dot to where the two lines cross, then press Check." });
    const svg = useRef<SVGSVGElement | null>(null);
    const drag = useRef(false);
    useAutoWin(ok, () => onSolved(starsByTries(wrong)));
    const on1 = onLine(level.l1, pt(dot.x, dot.y));
    const on2 = onLine(level.l2, pt(dot.x, dot.y));
    const place = (e: React.PointerEvent<SVGSVGElement>) => {
        if (!svg.current || ok) return;
        const p = gridPoint(svg.current, e.clientX, e.clientY);
        setDot({ x: clamp(Math.round(p.x), -10, 10), y: clamp(Math.round(p.y), -10, 10) });
    };
    const nudge = (dx: number, dy: number) => setDot((d) => ({ x: clamp(d.x + dx, -10, 10), y: clamp(d.y + dy, -10, 10) }));
    const check = () => {
        if (crossSolved(level, dot.x, dot.y)) {
            setOk(true);
            return setMsg({ tone: "good", text: `Yes! The lines cross at (${dot.x}, ${dot.y}). That point fits both equations.` });
        }
        setWrong((w) => w + 1);
        setMsg({ tone: "bad", text: on1 ? "The dot is on the blue line only. It must be on the pink line too." : on2 ? "The dot is on the pink line only. It must be on the blue line too." : "The dot is on neither line yet. Find where the lines meet." });
    };
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
            <GraphSvg
                svgRef={svg}
                label={`Graph with the lines ${fmtLine(level.l1)} and ${fmtLine(level.l2)} and a dot at (${dot.x}, ${dot.y})`}
                onPointerDown={(e) => {
                    drag.current = true;
                    (e.currentTarget as Element).setPointerCapture(e.pointerId);
                    place(e);
                }}
                onPointerMove={(e) => drag.current && place(e)}
                onPointerUp={() => (drag.current = false)}
            >
                <LinePath m={toNum(level.l1.m)} c={toNum(level.l1.c)} color={C1} />
                <LinePath m={toNum(level.l2.m)} c={toNum(level.l2.c)} color={C2} />
                <circle cx={gx(dot.x)} cy={gy(dot.y)} r={10} fill={ok ? "#22c55e" : "#facc15"} stroke="#78350f" strokeWidth={3} />
            </GraphSvg>
            <div className="flex flex-col gap-3">
                <p className="rounded-xl border-2 px-3 py-2 text-center font-mono text-xl font-extrabold" style={{ borderColor: C1, color: C1 }}>
                    {fmtLine(level.l1)}
                </p>
                <p className="rounded-xl border-2 px-3 py-2 text-center font-mono text-xl font-extrabold" style={{ borderColor: C2, color: C2 }}>
                    {fmtLine(level.l2)}
                </p>
                <p className="text-center font-mono text-lg font-bold">
                    Dot: ({dot.x}, {dot.y})
                </p>
                <div className="grid grid-cols-4 gap-1" role="group" aria-label="Move the dot">
                    <Btn onClick={() => nudge(-1, 0)}>←</Btn>
                    <Btn onClick={() => nudge(0, 1)}>↑</Btn>
                    <Btn onClick={() => nudge(0, -1)}>↓</Btn>
                    <Btn onClick={() => nudge(1, 0)}>→</Btn>
                </div>
                <Msg tone={msg.tone}>{msg.text}</Msg>
                <Btn tone="go" onClick={check} disabled={ok}>
                    Check
                </Btn>
            </div>
        </div>
    );
}

const scaled = (e: Eq2, m: number): Eq2 => ({ a: mul(e.a, q(m)), b: mul(e.b, q(m)), c: mul(e.c, q(m)) });

export function ElimLevel({ level, onSolved }: { level: Kind<"elim">; onSolved: (stars: number) => void }) {
    const [m1, setM1] = useState(1);
    const [m2, setM2] = useState(1);
    const [res, setRes] = useState<{ eq: Eq2; mode: "add" | "sub" } | null>(null);
    const [xs, setXs] = useState("");
    const [ys, setYs] = useState("");
    const [wrong, setWrong] = useState(0);
    const [ok, setOk] = useState(false);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: "Two balanced scales. Add them together or subtract one from the other, so one letter vanishes." });
    useAutoWin(ok, () => onSolved(starsByTries(wrong)));
    const s1 = scaled(level.e1, m1);
    const s2 = scaled(level.e2, m2);
    const left = res ? remaining(res.eq) : null;
    const eliminated = left === "x" || left === "y";

    const go = (mode: "add" | "sub") => {
        if (ok) return;
        const r = combine(level.e1, level.e2, q(m1), q(m2), mode);
        if (!r) return;
        setRes({ eq: r, mode });
        const rem = remaining(r);
        if (rem === "x" || rem === "y") setMsg({ tone: "good", text: `The ${rem === "x" ? "y" : "x"} vanished! Now solve ${fmtEq2(r)} for ${rem}. Then put it back into an original equation to find the other letter.` });
        else {
            setWrong((w) => w + 1);
            setMsg({ tone: "bad", text: rem === "none" ? "Everything vanished. Try other numbers." : "Nothing cancelled. Try the other button, or multiply an equation first so one letter matches." });
        }
    };
    const check = () => {
        const x = parseQ(xs);
        const y = parseQ(ys);
        if (!x || !y) return setMsg({ tone: "bad", text: "Type a number for x and for y." });
        if (elimSolved(level, x, y)) {
            setOk(true);
            return setMsg({ tone: "good", text: `Yes! x = ${fmtQ(x)} and y = ${fmtQ(y)} fit both equations.` });
        }
        setWrong((w) => w + 1);
        setMsg({ tone: "bad", text: "Try them in both original equations. Both must come out right." });
    };
    return (
        <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
                <div>
                    <Pieces e={s1} label="Scale for equation 1" />
                    <p className="text-center font-mono text-xl font-extrabold">{fmtEq2(s1)}</p>
                </div>
                <div>
                    <Pieces e={s2} label="Scale for equation 2" />
                    <p className="text-center font-mono text-xl font-extrabold">{fmtEq2(s2)}</p>
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <Stepper label="Equation 1 ×" value={m1} min={-6} max={6} skipZero onChange={(v) => { setM1(v); setRes(null); }} />
                <Stepper label="Equation 2 ×" value={m2} min={-6} max={6} skipZero onChange={(v) => { setM2(v); setRes(null); }} />
                <Btn onClick={() => go("add")} disabled={ok}>
                    Add the scales (+)
                </Btn>
                <Btn onClick={() => go("sub")} disabled={ok}>
                    Subtract (−)
                </Btn>
            </div>
            {res && (
                <div className="mx-auto w-full max-w-sm">
                    <Pieces e={res.eq} label="Combined scale" />
                    <p className="text-center font-mono text-2xl font-extrabold">{fmtEq2(res.eq)}</p>
                </div>
            )}
            <Msg tone={msg.tone}>{msg.text}</Msg>
            {eliminated && (
                <div className="flex flex-wrap items-center gap-2 text-lg font-bold">
                    <span>x =</span>
                    <input aria-label="value of x" inputMode="text" value={xs} onChange={(e) => setXs(e.target.value)} className="w-20 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono" />
                    <span className="ml-2">y =</span>
                    <input aria-label="value of y" inputMode="text" value={ys} onChange={(e) => setYs(e.target.value)} onKeyDown={(e) => e.key === "Enter" && check()} className="w-20 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono" />
                    <Btn tone="go" onClick={check} disabled={ok}>
                        Check
                    </Btn>
                </div>
            )}
        </div>
    );
}
