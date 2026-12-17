"use client";

import { useRef, useState } from "react";
import { expandBracket, fmtBracket, fmtPoly, fmtSubstituted, fmtTiles, polyFromTiles } from "../../algebra-quest/engine";
import { fmtQ, parseQ } from "../../algebra-quest/rational";
import { checkExpand, checkSubstitute, starsByTries, type Kind } from "../../algebra-quest/levels";
import { Btn, Msg, useAutoWin } from "./shared";

// ---------- sorting tiles ----------
const BIN_NAMES = ["Units (1)", "x tiles", "x² tiles"];

export function TileView({ p, neg, selected, dim }: { p: 0 | 1 | 2; neg: boolean; selected?: boolean; dim?: boolean }) {
    const size = p === 2 ? "h-14 w-14" : p === 1 ? "h-14 w-7" : "h-7 w-7";
    const color = neg ? "border-[#991b1b] bg-[#ef4444] text-white" : p === 2 ? "border-[#1e40af] bg-[#3b82f6] text-white" : p === 1 ? "border-[#166534] bg-[#22c55e] text-white" : "border-[#854d0e] bg-[#facc15] text-[#451a03]";
    return (
        <span className={`inline-flex items-center justify-center rounded-md border-2 text-xs font-extrabold ${size} ${color} ${selected ? "ring-4 ring-[#0ea5e9]" : ""} ${dim ? "opacity-30" : ""}`}>
            {neg ? "−" : ""}
            {p === 2 ? "x²" : p === 1 ? "x" : "1"}
        </span>
    );
}

export function CollectLevel({ level, onSolved }: { level: Kind<"collect">; onSolved: (stars: number) => void }) {
    const [bins, setBins] = useState<Array<number | null>>(() => level.tiles.map(() => null));
    const [sel, setSel] = useState<number | null>(null);
    const [ghost, setGhost] = useState<{ i: number; x: number; y: number } | null>(null);
    const [wrong, setWrong] = useState(0);
    const [picked, setPicked] = useState<number | null>(null);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: "Drag a tile into the right box. Or tap a tile, then tap a box." });
    const start = useRef<{ x: number; y: number } | null>(null);
    const dragged = useRef(false);
    const done = bins.every((b) => b !== null);
    const right = picked === level.answer;
    useAutoWin(right, () => onSolved(starsByTries(wrong)));

    const drop = (i: number, bin: number) => {
        if (level.tiles[i].p !== bin) {
            setWrong((w) => w + 1);
            setMsg({ tone: "bad", text: `Not that box. A ${fmtTiles([level.tiles[i]])} tile is a different kind of tile.` });
        } else {
            setBins((b) => b.map((v, k) => (k === i ? bin : v)));
            setMsg({ tone: "good", text: "Yes! Like terms go together." });
        }
        setSel(null);
    };
    const usedBins = [0, 1, 2].filter((b) => level.tiles.some((t) => t.p === b));
    const poly = polyFromTiles(level.tiles);

    return (
        <div className="flex flex-col gap-4">
            <p className="rounded-xl border-2 border-border bg-card px-3 py-2 text-center font-mono text-xl font-extrabold">{fmtTiles(level.tiles)}</p>
            <div className="flex min-h-20 flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-card p-3" aria-label="Tiles on the table">
                {level.tiles.map((t, i) =>
                    bins[i] === null ? (
                        <button
                            key={i}
                            type="button"
                            aria-label={`${t.neg ? "negative " : ""}${fmtTiles([{ ...t, neg: false }])} tile`}
                            className="touch-none rounded-md p-1"
                            onClick={() => {
                                if (dragged.current) {
                                    dragged.current = false;
                                    return;
                                }
                                setSel((s) => (s === i ? null : i));
                            }}
                            onPointerDown={(e) => {
                                (e.currentTarget as Element).setPointerCapture(e.pointerId);
                                start.current = { x: e.clientX, y: e.clientY };
                            }}
                            onPointerMove={(e) => {
                                if (!start.current) return;
                                if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8 || ghost) setGhost({ i, x: e.clientX, y: e.clientY });
                            }}
                            onPointerUp={(e) => {
                                const moved = ghost && ghost.i === i;
                                start.current = null;
                                setGhost(null);
                                if (!moved) return;
                                dragged.current = true;
                                const el = document.elementsFromPoint(e.clientX, e.clientY).find((n) => (n as HTMLElement).dataset?.bin !== undefined) as HTMLElement | undefined;
                                if (el) drop(i, Number(el.dataset.bin));
                            }}
                            onPointerCancel={() => {
                                start.current = null;
                                setGhost(null);
                            }}
                        >
                            <TileView p={t.p} neg={t.neg} selected={sel === i} dim={ghost?.i === i} />
                        </button>
                    ) : null,
                )}
                {done && <span className="font-bold text-[#16a34a]">All sorted!</span>}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
                {usedBins.map((b) => (
                    <div
                        key={b}
                        data-bin={b}
                        role="button"
                        tabIndex={0}
                        aria-label={`Box for ${BIN_NAMES[b]}`}
                        onClick={() => sel !== null && drop(sel, b)}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && sel !== null && drop(sel, b)}
                        className={`min-h-28 rounded-2xl border-4 border-dashed p-2 ${sel !== null ? "border-[#0ea5e9] bg-[#f0f9ff]" : "border-border bg-card"}`}
                    >
                        <p className="mb-1 text-sm font-extrabold">{BIN_NAMES[b]}</p>
                        <div className="flex flex-wrap gap-1">
                            {level.tiles.map((t, i) => (bins[i] === b ? <TileView key={i} p={t.p} neg={t.neg} /> : null))}
                        </div>
                    </div>
                ))}
            </div>
            <Msg tone={msg.tone}>{msg.text}</Msg>
            {done && (
                <div className="flex flex-col gap-2">
                    <p className="font-bold">Red and normal tiles of the same kind cancel out. Which is the simplest way to write it?</p>
                    <div className="flex flex-wrap gap-2">
                        {level.options.map((o, i) => (
                            <Btn
                                key={o}
                                tone={picked === i ? (i === level.answer ? "go" : "warn") : "plain"}
                                disabled={right}
                                onClick={() => {
                                    setPicked(i);
                                    if (i !== level.answer) {
                                        setWrong((w) => w + 1);
                                        setMsg({ tone: "bad", text: "Not quite. Count each box again: normal tiles add, red tiles take away." });
                                    } else setMsg({ tone: "good", text: `Yes! ${fmtPoly(poly)}` });
                                }}
                            >
                                {o}
                            </Btn>
                        ))}
                    </div>
                </div>
            )}
            {ghost && (
                <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2" style={{ left: ghost.x, top: ghost.y }}>
                    <TileView p={level.tiles[ghost.i].p} neg={level.tiles[ghost.i].neg} selected />
                </div>
            )}
        </div>
    );
}

// ---------- area model for brackets ----------
export function AreaModel({ a, b, c }: { a: number; b: number; c: number }) {
    const h = 40 + a * 14;
    const wx = 40 + b * 40;
    const wc = 30 + Math.abs(c) * 10;
    const x0 = 70;
    return (
        <svg viewBox={`0 0 ${x0 + wx + wc + 30} ${h + 90}`} className="mx-auto w-full max-w-lg" role="img" aria-label={`Area model of ${fmtBracket(a, b, c)}`}>
            <text x={x0 + wx / 2} y={30} fontSize="18" fontWeight="bold" textAnchor="middle" fill="#0f172a">
                {b === 1 ? "x" : `${b}x`}
            </text>
            <text x={x0 + wx + wc / 2} y={30} fontSize="18" fontWeight="bold" textAnchor="middle" fill={c < 0 ? "#dc2626" : "#0f172a"}>
                {c < 0 ? `−${-c}` : c}
            </text>
            <text x={x0 - 14} y={50 + h / 2 + 6} fontSize="18" fontWeight="bold" textAnchor="end" fill="#0f172a">
                {a}
            </text>
            <rect x={x0} y={45} width={wx} height={h} fill="#bfdbfe" stroke="#1d4ed8" strokeWidth={3} rx={4} />
            <rect x={x0 + wx} y={45} width={wc} height={h} fill={c < 0 ? "#fecaca" : "#fef08a"} stroke={c < 0 ? "#b91c1c" : "#a16207"} strokeWidth={3} rx={4} />
            <text x={x0 + wx / 2} y={45 + h / 2 + 7} fontSize="20" fontWeight="bold" textAnchor="middle" fill="#1e3a8a">
                ?
            </text>
            <text x={x0 + wx + wc / 2} y={45 + h / 2 + 7} fontSize="20" fontWeight="bold" textAnchor="middle" fill="#713f12">
                ?
            </text>
            <text x={(x0 + wx + wc + 30) / 2} y={h + 82} fontSize="16" textAnchor="middle" fill="#475569">
                {fmtBracket(a, b, c)} = area of both parts
            </text>
        </svg>
    );
}

export function ExpandLevel({ level, onSolved }: { level: Kind<"expand">; onSolved: (stars: number) => void }) {
    const [xs, setXs] = useState("");
    const [cs, setCs] = useState("");
    const [wrong, setWrong] = useState(0);
    const [ok, setOk] = useState(false);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: "Fill in the area of each part. Then press Check." });
    useAutoWin(ok, () => onSolved(starsByTries(wrong)));
    const p = expandBracket(level.a, level.b, level.c);
    const check = () => {
        const x = parseQ(xs);
        const c = parseQ(cs);
        if (!x || !c) return setMsg({ tone: "bad", text: "Type a number in each box." });
        if (checkExpand(level, x, c)) {
            setOk(true);
            setMsg({ tone: "good", text: `Yes! ${fmtBracket(level.a, level.b, level.c)} = ${fmtPoly(p)}` });
        } else {
            setWrong((w) => w + 1);
            setMsg({ tone: "bad", text: `Not yet. The ${level.a} outside multiplies each part inside: ${level.a} × ${level.b === 1 ? "x" : level.b + "x"} and ${level.a} × ${level.c < 0 ? `(${level.c})` : level.c}.` });
        }
    };
    return (
        <div className="flex flex-col gap-3">
            <AreaModel a={level.a} b={level.b} c={level.c} />
            <div className="flex flex-wrap items-center justify-center gap-2 text-lg font-bold">
                <span>Area of the blue part:</span>
                <input aria-label="x part" inputMode="numeric" value={xs} onChange={(e) => setXs(e.target.value)} className="w-16 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono" />
                <span>x</span>
                <span className="ml-3">Other part:</span>
                <input aria-label="number part" inputMode="numeric" value={cs} onChange={(e) => setCs(e.target.value)} className="w-16 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono" />
            </div>
            <Msg tone={msg.tone}>{msg.text}</Msg>
            <div className="flex justify-center">
                <Btn tone="go" onClick={check} disabled={ok}>
                    Check
                </Btn>
            </div>
        </div>
    );
}

export function SubstituteLevel({ level, onSolved }: { level: Kind<"substitute">; onSolved: (stars: number) => void }) {
    const [text, setText] = useState("");
    const [wrong, setWrong] = useState(0);
    const [ok, setOk] = useState(false);
    const [msg, setMsg] = useState<{ tone: "info" | "bad" | "good"; text: string }>({ tone: "info", text: "Replace every x with the number, then work it out." });
    useAutoWin(ok, () => onSolved(starsByTries(wrong)));
    const check = () => {
        const v = parseQ(text);
        if (!v) return setMsg({ tone: "bad", text: "Type a number." });
        if (checkSubstitute(level, v)) {
            setOk(true);
            setMsg({ tone: "good", text: `Yes! The answer is ${fmtQ(v)}.` });
        } else {
            setWrong((w) => w + 1);
            setMsg({ tone: "bad", text: "Not yet. Do the square first, then the times, then add or take away." });
        }
    };
    return (
        <div className="flex flex-col items-center gap-4">
            <div className="rounded-2xl border-4 border-[#1e293b] bg-card p-4 text-center">
                <p className="font-mono text-2xl font-extrabold">{fmtPoly(level.poly)}</p>
                <p className="mt-2 inline-block rounded-full bg-[#facc15] px-4 py-1 text-lg font-extrabold text-[#451a03]">x = {fmtQ(level.x)}</p>
                <p className="mt-3 font-mono text-xl">{fmtSubstituted(level.poly, level.x)}</p>
                <p className="text-sm text-muted-foreground">(the same thing with the number put in)</p>
            </div>
            <label className="flex items-center gap-2 text-lg font-bold">
                Answer:
                <input aria-label="answer" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && check()} className="w-24 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono" />
            </label>
            <Msg tone={msg.tone}>{msg.text}</Msg>
            <Btn tone="go" onClick={check} disabled={ok}>
                Check
            </Btn>
        </div>
    );
}
