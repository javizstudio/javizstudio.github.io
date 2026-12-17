"use client";

import { useState, type ReactNode } from "react";
import { checkRoots, fmtFactors, fmtParab, fmtQuad, integerRoots, parabMeets, parabRoots, parabRootsApprox, type Parab } from "../../algebra-quest/engine";
import { fmtQ, parseQ, q, toNum } from "../../algebra-quest/rational";
import { A_LIST, H_RANGE, K_RANGE, PARAB_START, factorSolved, starsByTries, type Kind } from "../../algebra-quest/levels";
import { Btn, GraphSvg, Msg, Star, Stepper, gx, gy, starsByMoves, useAutoWin } from "./shared";

// ---------- the area model for (x + p)(x + q) ----------
export function FactorArea({ p, r }: { p: number; r: number }) {
    const X = 100;
    const U = 13;
    const wp = Math.max(Math.abs(p) * U, 3);
    const hq = Math.max(Math.abs(r) * U, 3);
    const x0 = 60;
    const y0 = 50;
    const cell = (x: number, y: number, w: number, h: number, neg: boolean, base: string, text: string) => (
        <g>
            <rect x={x} y={y} width={w} height={h} fill={neg ? "#fecaca" : base} stroke={neg ? "#b91c1c" : "#334155"} strokeWidth={2.5} />
            {w >= 28 && h >= 20 && (
                <text x={x + w / 2} y={y + h / 2 + 5} fontSize="14" fontWeight="bold" textAnchor="middle" fill="#0f172a">
                    {text}
                </text>
            )}
        </g>
    );
    return (
        <svg viewBox="0 0 400 340" className="mx-auto w-full max-w-md rounded-2xl border-4 border-[#1e293b] bg-white" role="img" aria-label={`Area model for ${fmtFactors(p, r)}`}>
            <text x={x0 + X / 2} y={34} fontSize="16" fontWeight="bold" textAnchor="middle">
                x
            </text>
            <text x={x0 + X + wp / 2} y={34} fontSize="16" fontWeight="bold" textAnchor="middle" fill={p < 0 ? "#dc2626" : "#0f172a"}>
                {p}
            </text>
            <text x={x0 - 12} y={y0 + X / 2 + 5} fontSize="16" fontWeight="bold" textAnchor="end">
                x
            </text>
            <text x={x0 - 12} y={y0 + X + hq / 2 + 5} fontSize="16" fontWeight="bold" textAnchor="end" fill={r < 0 ? "#dc2626" : "#0f172a"}>
                {r}
            </text>
            {cell(x0, y0, X, X, false, "#bfdbfe", "x²")}
            {cell(x0 + X, y0, wp, X, p < 0, "#bbf7d0", `${p}x`)}
            {cell(x0, y0 + X, X, hq, r < 0, "#bbf7d0", `${r}x`)}
            {cell(x0 + X, y0 + X, wp, hq, p * r < 0, "#fef08a", String(p * r))}
        </svg>
    );
}

export function ParabolaSvg({ p, label, children }: { p: Parab; label: string; children?: ReactNode }) {
    const pts: string[] = [];
    const a = toNum(p.a);
    const h = toNum(p.h);
    const k = toNum(p.k);
    for (let x = -11; x <= 11.001; x += 0.1) pts.push(`${gx(x).toFixed(1)},${gy(a * (x - h) ** 2 + k).toFixed(1)}`);
    const roots = parabRootsApprox(p);
    return (
        <GraphSvg label={label}>
            {children}
            <polyline points={pts.join(" ")} fill="none" stroke="#f97316" strokeWidth={3.5} strokeLinejoin="round" />
            {roots.map((r, i) => (
                <g key={i}>
                    <circle cx={gx(r)} cy={gy(0)} r={6} fill="#22c55e" stroke="#14532d" strokeWidth={2} />
                    <text x={gx(r)} y={gy(0) + 30} fontSize="11" fontWeight="bold" textAnchor="middle" fill="#14532d">
                        {Number(r.toFixed(2))}
                    </text>
                </g>
            ))}
            <polygon points={`${gx(h)},${gy(k) - 7} ${gx(h) + 7},${gy(k)} ${gx(h)},${gy(k) + 7} ${gx(h) - 7},${gy(k)}`} fill="#a855f7" stroke="#fff" strokeWidth={1.5} />
        </GraphSvg>
    );
}

export function FactorLevel({ level, onSolved }: { level: Kind<"factor">; onSolved: (stars: number) => void }) {
    const [p, setP] = useState(0);
    const [r, setR] = useState(0);
    const [factored, setFactored] = useState(false);
    const [r1, setR1] = useState("");
    const [r2, setR2] = useState("");
    const [wrong, setWrong] = useState(0);
    const [ok, setOk] = useState(false);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: "Pick p and q. The tiles show (x + p)(x + q). Match the numbers on the right." });
    useAutoWin(ok, () => onSolved(starsByTries(wrong)));
    const prodOk = p * r === level.c;
    const sumOk = p + r === level.b;
    const roots = integerRoots(level.b, level.c);

    const checkFactors = () => {
        if (factorSolved(level, p, r)) {
            setFactored(true);
            if (!level.roots) {
                setOk(true);
                return setMsg({ tone: "good", text: `Yes! ${fmtQuad(level.b, level.c)} = ${fmtFactors(p, r)}` });
            }
            return setMsg({ tone: "good", text: `Factored: ${fmtFactors(p, r)} = 0. Either bracket can be zero. What are the two values of x?` });
        }
        setWrong((w) => w + 1);
        setMsg({ tone: "bad", text: !prodOk && !sumOk ? "Neither works yet. Multiply to get c, and add to get b." : !prodOk ? `The sum is right but p × q must be ${level.c}.` : `The product is right but p + q must be ${level.b}.` });
    };
    const checkAnswer = () => {
        const a = parseQ(r1);
        const b = parseQ(r2);
        if (!a || !b) return setMsg({ tone: "bad", text: "Type both values of x." });
        if (checkRoots(level.b, level.c, a, b)) {
            setOk(true);
            return setMsg({ tone: "good", text: `Yes! x = ${fmtQ(a)} or x = ${fmtQ(b)}. They are where the curve crosses the x-axis.` });
        }
        setWrong((w) => w + 1);
        setMsg({ tone: "bad", text: `Careful with signs. (x + ${p}) = 0 means x = ${-p}. Find the value of x that makes each bracket zero.` });
    };
    const curve: Parab = { a: q(1), h: q(-level.b, 2), k: q(4 * level.c - level.b * level.b, 4) };

    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex flex-col gap-3">
                <p className="rounded-xl border-2 border-border bg-card px-3 py-2 text-center font-mono text-2xl font-extrabold">
                    {fmtQuad(level.b, level.c)}
                    {level.roots ? " = 0" : ""}
                </p>
                <FactorArea p={p} r={r} />
                {factored && level.roots && roots && (
                    <ParabolaSvg p={curve} label={`Graph of ${fmtQuad(level.b, level.c)} crossing the x-axis at ${roots.join(" and ")}`} />
                )}
            </div>
            <div className="flex flex-col gap-3">
                <p className="text-center font-mono text-xl font-extrabold">{fmtFactors(p, r)}</p>
                <Stepper label="p" value={p} min={-12} max={12} onChange={setP} />
                <Stepper label="q" value={r} min={-12} max={12} onChange={setR} />
                <ul className="rounded-xl border-2 border-border bg-card p-3 font-mono text-sm font-bold">
                    <li className={prodOk ? "text-[#16a34a]" : ""}>
                        {prodOk ? "✔" : "✘"} p × q = {p * r} (need {level.c})
                    </li>
                    <li className={sumOk ? "text-[#16a34a]" : ""}>
                        {sumOk ? "✔" : "✘"} p + q = {p + r} (need {level.b})
                    </li>
                </ul>
                <Btn tone="go" onClick={checkFactors} disabled={ok || factored}>
                    Check factors
                </Btn>
                {factored && level.roots && (
                    <div className="flex flex-wrap items-center gap-2 text-lg font-bold">
                        <span>x =</span>
                        <input aria-label="first root" value={r1} onChange={(e) => setR1(e.target.value)} className="w-16 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono" />
                        <span>or x =</span>
                        <input aria-label="second root" value={r2} onChange={(e) => setR2(e.target.value)} onKeyDown={(e) => e.key === "Enter" && checkAnswer()} className="w-16 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono" />
                        <Btn tone="go" onClick={checkAnswer} disabled={ok}>
                            Check
                        </Btn>
                    </div>
                )}
                <Msg tone={msg.tone}>{msg.text}</Msg>
            </div>
        </div>
    );
}

function Slider({ label, value, min, max, step, show, set }: { label: string; value: number; min: number; max: number; step: number; show: string; set: (v: number) => void }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">{show}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="mt-1 w-full accent-[#f97316]" />
        </label>
    );
}

export function ParabolaLevel({ level, onSolved }: { level: Kind<"parabola">; onSolved: (stars: number) => void }) {
    const [ai, setAi] = useState(A_LIST.findIndex((a) => a.n === PARAB_START.a.n && a.d === PARAB_START.a.d));
    const [h, setH] = useState(0);
    const [k, setK] = useState(0);
    const [moves, setMoves] = useState(0);
    const p: Parab = { a: A_LIST[ai], h: q(h), k: q(k) };
    const ok = parabMeets(level.target, p);
    useAutoWin(ok, () => onSolved(starsByMoves(moves)));
    const t = level.target;
    const exact = parabRoots(p);
    const opens = toNum(p.a) > 0 ? "up" : "down";
    const bump = () => setMoves((m) => m + 1);
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
            <ParabolaSvg p={p} label={`Graph of ${fmtParab(p)}`}>
                {t.vertex && <Star x={t.vertex[0]} y={t.vertex[1]} on={ok || (h === t.vertex[0] && k === t.vertex[1])} label="vertex" />}
                {t.points?.map(([x, y], i) => <Star key={i} x={x} y={y} on={parabMeets({ points: [[x, y]] }, p)} label={`(${x}, ${y})`} />)}
                {t.roots?.map((r, i) => (
                    <g key={i}>
                        <circle cx={gx(r)} cy={gy(0)} r={11} fill="none" stroke="#facc15" strokeWidth={4} />
                        <text x={gx(r)} y={gy(0) - 16} fontSize="11" fontWeight="bold" textAnchor="middle" fill="#92400e">
                            x = {r}
                        </text>
                    </g>
                ))}
            </ParabolaSvg>
            <div className="flex flex-col gap-3">
                <p className="rounded-xl border-2 border-border bg-card px-3 py-2 text-center font-mono text-xl font-extrabold">{fmtParab(p)}</p>
                <Slider label="a (steepness and direction)" value={ai} min={0} max={A_LIST.length - 1} step={1} show={fmtQ(p.a)} set={(v) => { setAi(v); bump(); }} />
                <Slider label="h (left or right)" value={h} min={H_RANGE[0]} max={H_RANGE[1]} step={1} show={String(h)} set={(v) => { setH(v); bump(); }} />
                <Slider label="k (up or down)" value={k} min={K_RANGE[0]} max={K_RANGE[1]} step={1} show={String(k)} set={(v) => { setK(v); bump(); }} />
                <Msg tone={ok ? "good" : "info"}>
                    {ok
                        ? "You hit the target!"
                        : `The curve opens ${opens}. Vertex (${h}, ${k}). ${parabRootsApprox(p).length ? `Crosses the x-axis at ${(exact ?? parabRootsApprox(p).map((v) => q(Math.round(v * 100), 100))).map(fmtQ).join(" and ")}.` : "It never touches the x-axis."}${t.up !== undefined ? ` Target: opens ${t.up ? "up" : "down"}.` : ""}`}
                </Msg>
            </div>
        </div>
    );
}
