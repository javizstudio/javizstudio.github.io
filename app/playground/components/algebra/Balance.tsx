"use client";

import { useRef, useState } from "react";
import { applyOneSide, applyOp, fmtEq, fmtLin, fmtOp, isSolvedEq, oneSidedTilt, op, type Eq, type Eq2, type Lin, type Op, type OpKind } from "../../algebra-quest/engine";
import { fmtTerms, isInt, isZero } from "../../algebra-quest/rational";
import { starsByOps, starsByTries, type Kind } from "../../algebra-quest/levels";
import { Btn, Msg, Stepper, useAutoWin, useTween } from "./shared";

export type Item = { t: string; color: string; balloon: boolean; wide: boolean };
const ORANGE = "#f97316";
const BLUE = "#0ea5e9";
const PURPLE = "#8b5cf6";

/** What sits on a pan for a x + b: boxes for x, weights for units, balloons for negatives, chips when there are many. */
export function pieces(l: Lin): Item[] {
    const out: Item[] = [];
    const a = l.a;
    if (!isZero(a)) {
        if (isInt(a) && Math.abs(a.n) <= 4) for (let i = 0; i < Math.abs(a.n); i++) out.push({ t: a.n < 0 ? "-x" : "x", color: ORANGE, balloon: a.n < 0, wide: false });
        else out.push({ t: fmtTerms([[a, "x"]]), color: ORANGE, balloon: a.n < 0, wide: true });
    }
    const b = l.b;
    if (!isZero(b)) {
        if (isInt(b) && Math.abs(b.n) <= 6) for (let i = 0; i < Math.abs(b.n); i++) out.push({ t: b.n < 0 ? "-1" : "1", color: BLUE, balloon: b.n < 0, wide: false });
        else out.push({ t: fmtTerms([[b, ""]]), color: BLUE, balloon: b.n < 0, wide: true });
    }
    return out;
}
export function pieces2(e: Eq2): { left: Item[]; right: Item[] } {
    const left: Item[] = [];
    if (!isZero(e.a)) left.push({ t: fmtTerms([[e.a, "x"]]), color: ORANGE, balloon: e.a.n < 0, wide: true });
    if (!isZero(e.b)) left.push({ t: fmtTerms([[e.b, "y"]]), color: PURPLE, balloon: e.b.n < 0, wide: true });
    const right: Item[] = isZero(e.c) ? [] : [{ t: fmtTerms([[e.c, ""]]), color: BLUE, balloon: e.c.n < 0, wide: true }];
    return { left, right };
}

const SLOT = 34;
const ROW = 5;
function place(items: Item[]) {
    const out: Array<{ item: Item; col: number; row: number }> = [];
    let col = 0;
    let row = 0;
    for (const item of items) {
        const w = item.wide ? 2 : 1;
        if (col + w > ROW) {
            row++;
            col = 0;
        }
        out.push({ item, col, row });
        col += w;
    }
    return out;
}

function Pan({ cx, y, items }: { cx: number; y: number; items: Item[] }) {
    const weights = place(items.filter((i) => !i.balloon));
    const balloons = place(items.filter((i) => i.balloon));
    const wRows = weights.length ? Math.max(...weights.map((w) => w.row)) + 1 : 0;
    const left = cx - (ROW * SLOT) / 2;
    return (
        <g>
            <line x1={cx - 88} y1={y - 170} x2={cx - 88} y2={y} stroke="#64748b" strokeWidth={2} />
            <line x1={cx + 88} y1={y - 170} x2={cx + 88} y2={y} stroke="#64748b" strokeWidth={2} />
            <line x1={cx} y1={y - 170} x2={cx - 88} y2={y} stroke="#94a3b8" strokeWidth={2} />
            <line x1={cx} y1={y - 170} x2={cx + 88} y2={y} stroke="#94a3b8" strokeWidth={2} />
            {balloons.map(({ item, col, row }, i) => {
                const w = item.wide ? 2 : 1;
                const x = left + col * SLOT + (w * SLOT) / 2;
                const by = y - wRows * SLOT - 52 - row * 40;
                return (
                    <g key={`b${i}`}>
                        <line x1={x} y1={by + 16} x2={x} y2={y} stroke="#475569" strokeWidth={1.5} />
                        <ellipse cx={x} cy={by} rx={item.wide ? 24 : 15} ry={17} fill="#f43f5e" stroke="#7f1d1d" strokeWidth={2} opacity={0.92} />
                        <ellipse cx={x - 5} cy={by - 6} rx={4} ry={5} fill="#fff" opacity={0.4} />
                        <text x={x} y={by + 5} fontSize="14" fontWeight="bold" textAnchor="middle" fill="#fff">
                            {item.t}
                        </text>
                    </g>
                );
            })}
            {weights.map(({ item, col, row }, i) => {
                const w = item.wide ? 2 : 1;
                const x = left + col * SLOT + (w * SLOT) / 2;
                const top = y - (row + 1) * SLOT + 2;
                const isX = item.color === ORANGE || item.color === PURPLE;
                return (
                    <g key={`w${i}`}>
                        <rect x={x - (w * SLOT) / 2 + 2} y={top} width={w * SLOT - 4} height={SLOT - 4} rx={isX ? 6 : 4} fill={item.color} stroke="#0f172a" strokeWidth={2} />
                        <text x={x} y={top + 20} fontSize={item.wide ? 14 : 15} fontWeight="bold" textAnchor="middle" fill="#fff">
                            {item.t}
                        </text>
                    </g>
                );
            })}
            <rect x={cx - 100} y={y} width={200} height={12} rx={6} fill="#475569" stroke="#0f172a" strokeWidth={2} />
        </g>
    );
}

/** The balance scale. tilt is in degrees: positive means the left pan is lower. */
export function Scale({ left, right, tilt, label }: { left: Item[]; right: Item[]; tilt: number; label: string }) {
    const a = (tilt * Math.PI) / 180;
    const L = 200;
    const px = 300;
    const py = 120;
    const ax = px - L * Math.cos(a);
    const ay = py + L * Math.sin(a);
    const bx = px + L * Math.cos(a);
    const by = py - L * Math.sin(a);
    return (
        <svg viewBox="0 0 600 420" className="w-full rounded-3xl border-4 border-[#1e293b] bg-gradient-to-b from-[#e0f2fe] to-[#fef9c3]" role="img" aria-label={label}>
            <polygon points="300,125 262,395 338,395" fill="#92400e" stroke="#451a03" strokeWidth={3} strokeLinejoin="round" />
            <rect x={225} y={392} width={150} height={16} rx={8} fill="#78350f" stroke="#451a03" strokeWidth={3} />
            <Pan cx={ax} y={ay + 170} items={left} />
            <Pan cx={bx} y={by + 170} items={right} />
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#b45309" strokeWidth={12} strokeLinecap="round" />
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#fbbf24" strokeWidth={5} strokeLinecap="round" />
            <circle cx={px} cy={py} r={14} fill="#fde68a" stroke="#451a03" strokeWidth={3} />
        </svg>
    );
}

const OPS: Array<{ kind: OpKind; text: (n: number) => string }> = [
    { kind: "add", text: (n) => `+ ${n}` },
    { kind: "sub", text: (n) => `− ${n}` },
    { kind: "mul", text: (n) => `× ${n}` },
    { kind: "div", text: (n) => `÷ ${n}` },
    { kind: "subx", text: (n) => `− ${n === 1 ? "" : n}x` },
    { kind: "addx", text: (n) => `+ ${n === 1 ? "" : n}x` },
];
const REFUSED = { zero: "You can't multiply or divide by 0. It would break the balance.", nothing: "That changes nothing. Try another number." };

export default function BalanceLevel({ level, onSolved }: { level: Kind<"balance">; onSolved: (stars: number) => void }) {
    const [eq, setEq] = useState<Eq>(level.eq);
    const [undo, setUndo] = useState<Eq[]>([]);
    const [ops, setOps] = useState(0);
    const [wrong, setWrong] = useState(0);
    const [n, setN] = useState(2);
    const [side, setSide] = useState<"both" | "l" | "r">("both");
    const [attempt, setAttempt] = useState<{ eq: Eq; tilt: number } | null>(null);
    const [log, setLog] = useState<string[]>([]);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: "Pick a number, then tap what to do to both sides." });
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const solved = isSolvedEq(eq);
    useAutoWin(solved, () => onSolved(Math.min(starsByOps(ops, level.par), starsByTries(wrong))));

    const shown = attempt?.eq ?? eq;
    const tilt = useTween(attempt ? attempt.tilt * 11 : 0, 700);

    const run = (kind: OpKind) => {
        if (solved || attempt) return;
        const o: Op = op(kind, kind === "mul" || kind === "div" ? n : Math.abs(n));
        if (side === "both") {
            const r = applyOp(eq, o);
            if (!r.ok) return setMsg({ tone: "bad", text: REFUSED[r.reason] });
            setUndo((u) => [...u, eq]);
            setEq(r.eq);
            setOps((c) => c + 1);
            setLog((l) => [...l, `${fmtOp(o)} on both sides  →  ${fmtEq(r.eq)}`]);
            setMsg({ tone: "good", text: `You did ${fmtOp(o)} to both sides. The scale stays level.` });
            return;
        }
        // one side only: show the tipped scale for a moment, then put things back
        const t = oneSidedTilt(eq, o, side);
        const changed = applyOneSide(eq, o, side);
        setAttempt({ eq: changed, tilt: t });
        setWrong((w) => w + 1);
        setMsg({ tone: "bad", text: t === 0 ? "That changed nothing." : `Oops! The ${t > 0 ? "left" : "right"} side got heavier and the scale tipped. Do the same thing to BOTH sides.` });
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            setAttempt(null);
            setSide("both");
        }, 1800);
    };

    return (
        <div className="grid gap-4 md:grid-cols-[1fr_330px]">
            <div className="flex flex-col gap-3">
                <Scale left={pieces(shown.l)} right={pieces(shown.r)} tilt={tilt} label={`Balance scale showing ${fmtEq(shown)}`} />
                <p className="text-center font-mono text-3xl font-extrabold" aria-live="polite">
                    {fmtEq(shown)}
                </p>
            </div>
            <div className="flex flex-col gap-3">
                <p className="text-sm font-semibold text-muted-foreground">Goal: get x all alone on one side.</p>
                <Stepper label="Number" value={n} min={-12} max={12} skipZero onChange={setN} />
                <div className="flex gap-1" role="group" aria-label="Which side">
                    {([["both", "Both sides"], ["l", "Left only"], ["r", "Right only"]] as const).map(([k, t]) => (
                        <button key={k} type="button" aria-pressed={side === k} onClick={() => setSide(k)} className={`flex-1 rounded-lg border-2 px-2 py-1 text-xs font-bold ${side === k ? "border-[#0ea5e9] bg-[#e0f2fe]" : "border-border bg-card"}`}>
                            {t}
                        </button>
                    ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                    {OPS.map(({ kind, text }) => (
                        <Btn key={kind} onClick={() => run(kind)} disabled={solved || !!attempt}>
                            {text(kind === "mul" || kind === "div" ? n : Math.abs(n))}
                        </Btn>
                    ))}
                </div>
                <Msg tone={solved ? "good" : msg.tone}>{solved ? `Got it! x = ${fmtLin(eq.l.a.n === 0 ? eq.l : eq.r)}` : msg.text}</Msg>
                <div className="flex gap-2">
                    <Btn
                        onClick={() => {
                            const prev = undo[undo.length - 1];
                            if (!prev) return;
                            setEq(prev);
                            setUndo((u) => u.slice(0, -1));
                            setLog((l) => l.slice(0, -1));
                        }}
                        disabled={!undo.length || solved}
                    >
                        ↩ Undo
                    </Btn>
                    <Btn
                        onClick={() => {
                            setEq(level.eq);
                            setUndo([]);
                            setLog([]);
                        }}
                        disabled={solved}
                    >
                        Start again
                    </Btn>
                    <span className="ml-auto self-center text-sm font-bold">Steps: {ops}</span>
                </div>
                {log.length > 0 && (
                    <ol className="max-h-32 list-decimal overflow-auto rounded-xl border-2 border-border bg-card p-2 pl-6 font-mono text-xs">
                        {log.map((l, i) => (
                            <li key={i}>{l}</li>
                        ))}
                    </ol>
                )}
            </div>
        </div>
    );
}
