"use client";

import { useRef, useState } from "react";
import { applyIneq, flipCmp, fmtCmp, fmtLin, fmtOp, graphMatches, graphOf, isSolvedIneq, op, type Ineq, type NumberLine, type Op, type OpKind } from "../../algebra-quest/engine";
import { fmtQ, q } from "../../algebra-quest/rational";
import { starsByTries, type Kind } from "../../algebra-quest/levels";
import { Btn, Msg, Stepper, useAutoWin } from "./shared";

const NX = (v: number) => 30 + (v + 10) * 29;

export function NumberLineSvg({ g, onChange, label }: { g: { at: number; closed: boolean; right: boolean }; onChange?: (at: number) => void; label: string }) {
    const svg = useRef<SVGSVGElement>(null);
    const dragging = useRef(false);
    const move = (clientX: number) => {
        const r = svg.current!.getBoundingClientRect();
        const x = ((clientX - r.left) / r.width) * 640;
        onChange?.(Math.max(-10, Math.min(10, Math.round((x - 30) / 29 - 10))));
    };
    const end = g.right ? 626 : 14;
    const x0 = NX(g.at);
    return (
        <svg
            ref={svg}
            viewBox="0 0 640 120"
            className="w-full touch-none select-none rounded-2xl border-4 border-[#1e293b] bg-white"
            role="img"
            aria-label={label}
            onPointerDown={(e) => {
                if (!onChange) return;
                dragging.current = true;
                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                move(e.clientX);
            }}
            onPointerMove={(e) => dragging.current && move(e.clientX)}
            onPointerUp={() => (dragging.current = false)}
            onPointerCancel={() => (dragging.current = false)}
        >
            <line x1={14} y1={70} x2={626} y2={70} stroke="#0f172a" strokeWidth={3} />
            {Array.from({ length: 21 }, (_, i) => i - 10).map((v) => (
                <g key={v}>
                    <line x1={NX(v)} y1={62} x2={NX(v)} y2={78} stroke="#0f172a" strokeWidth={v === 0 ? 3 : 2} />
                    <text x={NX(v)} y={98} fontSize="13" textAnchor="middle" fill="#334155" fontWeight={v === 0 ? "bold" : "normal"}>
                        {v}
                    </text>
                </g>
            ))}
            <line x1={x0} y1={70} x2={end - (g.right ? 12 : -12)} y2={70} stroke="#f97316" strokeWidth={8} strokeLinecap="round" />
            <polygon points={g.right ? `${end},70 ${end - 18},58 ${end - 18},82` : `${end},70 ${end + 18},58 ${end + 18},82`} fill="#f97316" />
            <circle
                cx={x0}
                cy={70}
                r={12}
                fill={g.closed ? "#f97316" : "#ffffff"}
                stroke="#9a3412"
                strokeWidth={4}
                tabIndex={onChange ? 0 : undefined}
                role={onChange ? "slider" : undefined}
                aria-label="Circle position"
                aria-valuemin={-10}
                aria-valuemax={10}
                aria-valuenow={g.at}
                className={onChange ? "cursor-grab" : undefined}
                onKeyDown={(e) => {
                    if (e.key === "ArrowLeft") onChange?.(Math.max(-10, g.at - 1));
                    if (e.key === "ArrowRight") onChange?.(Math.min(10, g.at + 1));
                }}
            />
        </svg>
    );
}

const OPS: Array<{ kind: OpKind; text: (n: number) => string }> = [
    { kind: "add", text: (n) => `+ ${n}` },
    { kind: "sub", text: (n) => `− ${n}` },
    { kind: "mul", text: (n) => `× ${n}` },
    { kind: "div", text: (n) => `÷ ${n}` },
];

export default function IneqLevel({ level, onSolved }: { level: Kind<"ineq">; onSolved: (stars: number) => void }) {
    const [ineq, setIneq] = useState<Ineq>(level.ineq);
    const [n, setN] = useState(2);
    const [pending, setPending] = useState<{ o: Op; flipped: Ineq } | null>(null);
    const [g, setG] = useState({ at: 0, closed: false, right: true });
    const [wrong, setWrong] = useState(0);
    const [ok, setOk] = useState(false);
    const [log, setLog] = useState<string[]>([]);
    const [flash, setFlash] = useState(0);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: level.par === 0 ? "Drag the circle, choose open or closed, and point the arrow." : "First get x alone. Then draw the answer." });
    useAutoWin(ok, () => onSolved(starsByTries(wrong)));
    const solvedForm = isSolvedIneq(ineq);

    const run = (kind: OpKind) => {
        if (pending || ok) return;
        if (solvedForm) return setMsg({ tone: "info", text: "x is already alone. Draw it on the number line and press Check." });
        const o = op(kind, kind === "mul" || kind === "div" ? n : Math.abs(n));
        const r = applyIneq(ineq, o);
        if (!r.ok) return setMsg({ tone: "bad", text: r.reason === "zero" ? "You can't multiply or divide by 0." : "That changes nothing. Try another number." });
        if (r.flipped) {
            setPending({ o, flipped: r.ineq });
            return setMsg({ tone: "info", text: `You used ${fmtOp(o)}, a negative number! What happens to the sign?` });
        }
        setIneq(r.ineq);
        setLog((l) => [...l, `${fmtOp(o)} on both sides → ${fmtLeft(r.ineq)}`]);
        setMsg({ tone: "good", text: `${fmtOp(o)} on both sides. The sign stays ${fmtCmp(r.ineq.op)}.` });
    };
    const choose = (flip: boolean) => {
        if (!pending) return;
        if (flip) {
            setIneq(pending.flipped);
            setLog((l) => [...l, `${fmtOp(pending.o)} on both sides, sign flipped → ${fmtLeft(pending.flipped)}`]);
            setMsg({ tone: "good", text: `Yes! Multiplying or dividing by a negative flips the sign: now it is ${fmtCmp(pending.flipped.op)}.` });
            setFlash((f) => f + 1);
            setPending(null);
        } else {
            setWrong((w) => w + 1);
            setMsg({ tone: "bad", text: "Test it: 2 < 5 is true. Times -1 gives -2 and -5, and -2 < -5 is false! Bigger numbers become smaller. The sign must flip." });
        }
    };
    const check = () => {
        if (!solvedForm) return setMsg({ tone: "bad", text: "Get x all alone first." });
        const line: NumberLine = { at: q(g.at), closed: g.closed, right: g.right };
        if (graphMatches(ineq, line)) {
            setOk(true);
            return setMsg({ tone: "good", text: `Perfect! ${fmtLeft(ineq)}` });
        }
        setWrong((w) => w + 1);
        const t = graphOf(ineq)!;
        if (!(t.at.d === 1 && t.at.n === g.at)) setMsg({ tone: "bad", text: "The circle belongs on the number in your answer." });
        else if (t.closed !== g.closed) setMsg({ tone: "bad", text: "< and > use an open circle. ≤ and ≥ use a closed circle, because the number counts too." });
        else setMsg({ tone: "bad", text: `The arrow goes toward the numbers that make it true. x ${fmtCmp(ineq.op)} ${fmtQ(t.at)} means ${t.right ? "bigger" : "smaller"} numbers: point it ${t.right ? "right" : "left"}.` });
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="rounded-2xl border-4 border-[#1e293b] bg-card p-3 text-center">
                <p className="font-mono text-3xl font-extrabold" aria-live="polite">
                    {fmtLin(ineq.l)}{" "}
                    <span key={flash} className={`inline-block rounded-lg px-2 ${flash ? "animate-bounce bg-[#fde68a]" : ""}`}>
                        {fmtCmp(ineq.op)}
                    </span>{" "}
                    {fmtLin(ineq.r)}
                </p>
            </div>
            {level.par > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    <Stepper label="Number" value={n} min={-12} max={12} skipZero onChange={setN} />
                    {OPS.map(({ kind, text }) => (
                        <Btn key={kind} onClick={() => run(kind)} disabled={!!pending || ok || solvedForm}>
                            {text(kind === "mul" || kind === "div" ? n : Math.abs(n))}
                        </Btn>
                    ))}
                    <Btn
                        onClick={() => {
                            setIneq(level.ineq);
                            setLog([]);
                            setPending(null);
                            setFlash(0);
                        }}
                        disabled={ok}
                    >
                        Start again
                    </Btn>
                </div>
            )}
            {pending && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-[#f59e0b] bg-[#fffbeb] p-3">
                    <span className="font-bold">The sign is {fmtCmp(ineq.op)}. After the negative step it should…</span>
                    <Btn onClick={() => choose(false)}>stay {fmtCmp(ineq.op)}</Btn>
                    <Btn onClick={() => choose(true)}>flip to {fmtCmp(flipCmp(ineq.op))}</Btn>
                </div>
            )}
            {log.length > 0 && (
                <ol className="list-decimal rounded-xl border-2 border-border bg-card p-2 pl-6 font-mono text-xs">
                    {log.map((l, i) => (
                        <li key={i}>{l}</li>
                    ))}
                </ol>
            )}
            <NumberLineSvg g={g} onChange={(at) => setG((p) => ({ ...p, at }))} label={`Number line with a ${g.closed ? "closed" : "open"} circle at ${g.at} and an arrow pointing ${g.right ? "right" : "left"}`} />
            <div className="flex flex-wrap items-center gap-2">
                <Btn onClick={() => setG((p) => ({ ...p, closed: !p.closed }))}>{g.closed ? "● Closed circle" : "○ Open circle"}</Btn>
                <Btn onClick={() => setG((p) => ({ ...p, right: !p.right }))}>{g.right ? "Arrow → right" : "Arrow ← left"}</Btn>
                <span className="text-sm text-muted-foreground">Drag on the line, or focus the circle and use ← →.</span>
                <span className="ml-auto">
                    <Btn tone="go" onClick={check} disabled={ok}>
                        Check
                    </Btn>
                </span>
            </div>
            <Msg tone={msg.tone}>{msg.text}</Msg>
        </div>
    );
}

const fmtLeft = (i: Ineq) => `${fmtLin(i.l)} ${fmtCmp(i.op)} ${fmtLin(i.r)}`;
