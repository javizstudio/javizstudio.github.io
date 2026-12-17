"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LEVELS, ROUND, WORLDS, fairValue, finalValue, goodQuote, kellyLab, kellyOptimal, makeRound, newMarket, pnl, quote, simulate, type Level, type Market } from "../quant-arena/levels";
import { dec, parseAnswer, pct, pretty, rng } from "../quant-arena/math";
import { isRight, type QQuestion } from "../quant-arena/questions";

type Progress = Record<string, number>;
const SAVE_KEY = "quant-arena-v1";
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const starsFor = (right: number, total: number) => (right >= total ? 3 : right >= total - 1 ? 2 : right >= total - 2 ? 1 : 0);

function SimChart({ path, answer }: { path: number[]; answer?: number }) {
    const lo = Math.min(...path, answer ?? Infinity);
    const hi = Math.max(...path, answer ?? -Infinity);
    const pad = (hi - lo) * 0.1 || 0.05;
    const y = (v: number) => 90 - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * 80;
    return (
        <svg viewBox="0 0 300 100" className="h-32 w-full rounded-lg bg-[#0f172a]" role="img" aria-label="The running average of the simulation">
            {answer !== undefined && <line x1="0" x2="300" y1={y(answer)} y2={y(answer)} stroke="#4ade80" strokeDasharray="4 4" />}
            <polyline fill="none" stroke="#fde047" strokeWidth="2" points={path.map((v, i) => `${(i / (path.length - 1)) * 300},${y(v)}`).join(" ")} />
            <text x="4" y="12" fontSize="9" fill="#94a3b8">running average</text>
            {answer !== undefined && (
                <text x="296" y={y(answer) - 3} fontSize="9" fill="#4ade80" textAnchor="end">
                    exact answer
                </text>
            )}
        </svg>
    );
}

function Quiz({ level, onFinish, onBack }: { level: Level; onFinish: (right: number) => void; onBack: () => void }) {
    const [seed] = useState(newSeed);
    const questions = useMemo(() => makeRound(level, seed), [level, seed]);
    const [i, setI] = useState(0);
    const [typed, setTyped] = useState("");
    const [state, setState] = useState<"asking" | "right" | "wrong">("asking");
    const [right, setRight] = useState(0);
    const [sim, setSim] = useState<{ mean: number; path: number[] } | null>(null);
    const q: QQuestion = questions[i];

    function check(pick?: number) {
        if (state !== "asking") return;
        const value = q.answer.kind === "choice" ? pick! : parseAnswer(typed);
        if (value === null || value === undefined) return;
        const ok = isRight(q, value);
        setState(ok ? "right" : "wrong");
        if (ok) setRight((n) => n + 1);
    }
    function next() {
        if (i + 1 >= questions.length) return onFinish(right);
        setI(i + 1);
        setTyped("");
        setState("asking");
        setSim(null);
    }

    const parsed = q.answer.kind === "number" ? parseAnswer(typed) : null;
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Back
                </button>
                <p className="font-bold">{level.title}</p>
                <p className="ml-auto text-sm text-muted-foreground">
                    Question {i + 1} of {questions.length} · {right} right
                </p>
            </div>
            <section className="card-pop flex flex-col gap-4 p-5" aria-live="polite">
                <p className="text-lg font-semibold leading-relaxed">{q.prompt}</p>
                {q.table && (
                    <table className="w-fit border-collapse text-sm">
                        <thead>
                            <tr>
                                {q.table.head.map((h) => (
                                    <th key={h} className="border border-border px-3 py-1">
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {q.table.rows.map((r) => (
                                <tr key={r[0]}>
                                    {r.map((c, k) => (
                                        <td key={k} className={`border border-border px-3 py-1 ${k === 0 ? "font-semibold" : "text-center font-mono"}`}>
                                            {c}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                {q.answer.kind === "choice" ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                        {q.answer.choices.map((c, k) => {
                            const isCorrect = q.answer.kind === "choice" && k === q.answer.correct;
                            return (
                                <button key={k} type="button" disabled={state !== "asking"} onClick={() => check(k)} className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${state !== "asking" && isCorrect ? "border-[#22c55e] bg-[#22c55e]/15" : "border-border bg-card hover:bg-accent"}`}>
                                    {c}
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (state === "asking") check();
                            else next();
                        }}
                        className="flex flex-wrap items-center gap-2"
                    >
                        {q.answer.unit === "$" && <span className="font-bold">$</span>}
                        <input value={typed} onChange={(e) => setTyped(e.target.value)} disabled={state !== "asking"} autoFocus inputMode="decimal" aria-label="Your answer" placeholder="e.g. 0.25, 1/4 or 25%" className="w-48 rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-lg" />
                        <button type="submit" disabled={state === "asking" && parsed === null} className="btn-chunky btn-chunky-primary">
                            {state === "asking" ? "Check" : "Next →"}
                        </button>
                        {typed && parsed === null && state === "asking" && <span className="text-sm text-muted-foreground">Type a number, a fraction like 1/6, or a percent.</span>}
                        {parsed !== null && state === "asking" && /[/%]/.test(typed) && <span className="text-sm text-muted-foreground">= {dec(parsed)}</span>}
                    </form>
                )}
                {state !== "asking" && (
                    <div className={`rounded-xl p-3 ${state === "right" ? "bg-[#22c55e]/15" : "bg-[#f59e0b]/15"}`}>
                        <p className="font-bold">{state === "right" ? "✅ Correct!" : `❌ The answer is ${q.answer.kind === "number" ? pretty(q.answer.value) : q.answer.choices[q.answer.correct]}`}</p>
                        <p className="mt-1 text-sm leading-relaxed">{q.explain}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {q.sim && !sim && (
                                <button type="button" onClick={() => setSim(simulate(q, 10000, newSeed()))} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                    🎲 Simulate 10,000 times
                                </button>
                            )}
                            {q.answer.kind === "choice" && (
                                <button type="button" onClick={next} className="btn-chunky btn-chunky-primary">
                                    Next →
                                </button>
                            )}
                        </div>
                        {sim && (
                            <div className="mt-2">
                                <SimChart path={sim.path} answer={q.answer.kind === "number" ? q.answer.value : undefined} />
                                <p className="mt-1 text-sm">
                                    After 10,000 random runs the average is <strong>{dec(sim.mean)}</strong>
                                    {q.answer.kind === "number" ? <> (exact: {dec(q.answer.value)}). The law of large numbers at work.</> : "."}
                                </p>
                            </div>
                        )}
                    </div>
                )}
            </section>
        </div>
    );
}

function KellyLabView({ onDone, onBack }: { onDone: (stars: number) => void; onBack: () => void }) {
    const [f, setF] = useState(0.5);
    const [tries, setTries] = useState<{ f: number; median: number }[]>([]);
    const [answer, setAnswer] = useState("");
    const res = useMemo(() => kellyLab(f), [f]);
    const best = kellyOptimal(0.6, 1);
    const guess = parseAnswer(answer);
    const solved = guess !== null && Math.abs(guess - best) <= 0.03;
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Back
                </button>
                <p className="font-bold">🧪 Kelly lab</p>
            </div>
            <section className="card-pop flex flex-col gap-3 p-5">
                <p className="leading-relaxed">A coin lands in your favour 60% of the time and pays 1:1. 2,000 players each start with $100 and bet the same fraction of their money on each of 100 flips. Move the slider and watch what happens to them.</p>
                <label className="font-semibold">
                    Bet {pct(f)} of your money each flip
                    <input type="range" min={0.01} max={0.9} step={0.01} value={f} onChange={(e) => setF(Number(e.target.value))} onMouseUp={() => setTries((t) => [...t, { f, median: res.median }])} onTouchEnd={() => setTries((t) => [...t, { f, median: res.median }])} className="mt-2 w-full" />
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                        ["Typical player (median)", `$${dec(res.median)}`],
                        ["Average player (mean)", `$${dec(res.mean)}`],
                        ["Went broke (< $1)", pct(res.ruined)],
                        ["Unlucky 10% / lucky 10%", `$${dec(res.p10)} / $${dec(res.p90)}`],
                    ].map(([k, v]) => (
                        <div key={k} className="rounded-xl border-2 border-border p-2">
                            <p className="text-xs text-muted-foreground">{k}</p>
                            <p className="font-mono text-lg font-bold">{v}</p>
                        </div>
                    ))}
                </div>
                {tries.length > 1 && <p className="text-sm text-muted-foreground">Your best median so far: ${dec(Math.max(...tries.map((t) => t.median)))} at {pct(tries.reduce((a, b) => (b.median > a.median ? b : a)).f)}.</p>}
                <p className="text-sm leading-relaxed">Notice: the average keeps growing with bigger bets (a few players get very rich), but the typical player does best at one fraction, and big bets ruin most people.</p>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (solved) onDone(tries.length >= 3 ? 3 : 2);
                    }}
                    className="flex flex-wrap items-center gap-2"
                >
                    <span className="font-semibold">Which fraction makes the typical player richest?</span>
                    <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="e.g. 0.3 or 30%" aria-label="Your answer" className="w-36 rounded-xl border-2 border-border bg-background px-3 py-2 font-mono" />
                    <button type="submit" disabled={!solved} className="btn-chunky btn-chunky-primary">
                        {solved ? "✅ Finish" : "Check"}
                    </button>
                    {guess !== null && !solved && <span className="text-sm text-[#b45309]">Not quite. Try more slider positions and compare the medians.</span>}
                </form>
                {solved && <p className="rounded-xl bg-[#22c55e]/15 p-3 text-sm">That is the Kelly fraction: f* = p − q/b = 0.6 − 0.4 = 20%. It maximises the long-run growth rate (the expected log of wealth). Betting twice Kelly gives about zero growth, and more than that shrinks your money even though every bet has an edge.</p>}
            </section>
        </div>
    );
}

function MarketLabView({ onDone, onBack }: { onDone: (stars: number) => void; onBack: () => void }) {
    const [seed, setSeed] = useState(newSeed);
    const [m, setM] = useState<Market>(() => newMarket(seed));
    const [bid, setBid] = useState("9.5");
    const [ask, setAsk] = useState("11.5");
    const [traders] = useState(() => rng(seed + 1));
    const shown = m.dice.slice(0, m.rounds.length);
    const b = parseAnswer(bid);
    const a = parseAnswer(ask);
    const valid = b !== null && a !== null && a > b;
    const good = m.rounds.filter(goodQuote).length;
    function send() {
        if (!valid || m.done) return;
        setM(quote(m, { bid: b!, ask: a! }, traders));
    }
    function again() {
        const s = newSeed();
        setSeed(s);
        setM(newMarket(s));
    }
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Back
                </button>
                <p className="font-bold">🧪 Make a market</p>
            </div>
            <section className="card-pop flex flex-col gap-3 p-5">
                <p className="leading-relaxed">
                    We trade a contract worth the <strong>sum of 3 dice</strong>. One die is shown after each round. Each round you quote a <strong>bid</strong> (you buy there) and an <strong>ask</strong> (you sell there). A noise trader buys or sells 1 at random. An informed trader who already knows the sum trades 2 whenever your price is wrong. At the end your position is paid at the real sum.
                </p>
                <div className="flex flex-wrap items-center gap-2 text-2xl" aria-label="Dice">
                    {m.dice.map((d, i) => (
                        <span key={i} className="grid size-12 place-items-center rounded-xl border-2 border-border bg-card font-bold">
                            {i < shown.length || m.done ? d : "?"}
                        </span>
                    ))}
                    {!m.done && <span className="text-sm text-muted-foreground">Fair value now: what is the expected sum?</span>}
                </div>
                {!m.done ? (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            send();
                        }}
                        className="flex flex-wrap items-end gap-2"
                    >
                        <label className="text-sm font-semibold">
                            Bid
                            <input value={bid} onChange={(e) => setBid(e.target.value)} inputMode="decimal" className="block w-24 rounded-xl border-2 border-border bg-background px-3 py-2 font-mono" />
                        </label>
                        <label className="text-sm font-semibold">
                            Ask
                            <input value={ask} onChange={(e) => setAsk(e.target.value)} inputMode="decimal" className="block w-24 rounded-xl border-2 border-border bg-background px-3 py-2 font-mono" />
                        </label>
                        <button type="submit" disabled={!valid} className="btn-chunky btn-chunky-primary">
                            Quote round {m.rounds.length + 1} of 3
                        </button>
                        {!valid && <span className="text-sm text-muted-foreground">The ask must be above the bid.</span>}
                    </form>
                ) : (
                    <div className="rounded-xl bg-muted p-3">
                        <p className="text-lg font-bold">
                            The sum was {finalValue(m)}. Your profit: {pnl(m) >= 0 ? "+" : ""}
                            {dec(pnl(m))}
                        </p>
                        <p className="text-sm">
                            Good quotes (centred within 1 of the fair value, spread at most 4): {good} of 3.
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                            <button type="button" onClick={again} className="btn-chunky btn-chunky-sunny">
                                🎲 New dice
                            </button>
                            {good === 3 && (
                                <button type="button" onClick={() => onDone(pnl(m) > 0 ? 3 : 2)} className="btn-chunky btn-chunky-primary">
                                    ✅ Finish
                                </button>
                            )}
                        </div>
                        {good < 3 && <p className="mt-2 text-sm text-[#b45309]">Quote all 3 rounds well to finish: centre your quote on the expected sum given the dice you can see (3.5 for each hidden die).</p>}
                    </div>
                )}
                {m.rounds.length > 0 && (
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr className="text-left">
                                <th className="border-b border-border py-1">Round</th>
                                <th className="border-b border-border">Fair value</th>
                                <th className="border-b border-border">Your quote</th>
                                <th className="border-b border-border">Trades</th>
                            </tr>
                        </thead>
                        <tbody>
                            {m.rounds.map((r, i) => (
                                <tr key={i}>
                                    <td className="py-1">{i + 1}</td>
                                    <td className="font-mono">{m.done ? dec(r.fair) : "?"}</td>
                                    <td className={`font-mono ${m.done ? (goodQuote(r) ? "text-[#15803d]" : "text-[#b45309]") : ""}`}>
                                        {r.quote.bid} / {r.quote.ask}
                                    </td>
                                    <td>{r.trades.length ? r.trades.map((t) => `${t.who === "informed" ? "🕵️ informed" : "🙂 noise"} ${t.side} ${t.qty} at ${t.price}`).join(", ") : "no trade"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                <p className="text-xs text-muted-foreground">
                    Position {m.position >= 0 ? "+" : ""}
                    {m.position} · cash {dec(m.cash)}. Fair value before any die: {fairValue([])}. Each hidden die is worth 3.5 on average.
                </p>
            </section>
        </div>
    );
}

export default function QuantArena() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [level, setLevel] = useState<Level | null>(null);
    const [result, setResult] = useState<{ level: Level; right: number; stars: number } | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    const finish = (l: Level, stars: number, right = 0) => {
        setProgress((p) => ({ ...p, [l.id]: Math.max(p[l.id] ?? 0, stars) }));
        setResult({ level: l, right, stars });
        setLevel(null);
    };

    if (level?.kind === "kelly") return <KellyLabView onBack={() => setLevel(null)} onDone={(s) => finish(level, s)} />;
    if (level?.kind === "market") return <MarketLabView onBack={() => setLevel(null)} onDone={(s) => finish(level, s)} />;
    if (level) return <Quiz key={level.id} level={level} onBack={() => setLevel(null)} onFinish={(right) => finish(level, starsFor(right, ROUND), right)} />;

    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">📈 Quant Arena</h1>
                    <p className="text-muted-foreground">Probability, statistics and game theory for quant trading interviews. New numbers every round; simulate any answer.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
            {result && (
                <section className="card-pop p-4" aria-live="polite">
                    <p className="text-lg font-bold">
                        {result.level.title}: {"⭐".repeat(result.stars)}
                        <span className="opacity-30">{"⭐".repeat(3 - result.stars)}</span>
                        {result.level.kind ? "" : ` (${result.right} of ${ROUND} right)`}
                    </p>
                    <button type="button" onClick={() => setLevel(result.level)} className="mt-2 rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        🔄 Again, with new numbers
                    </button>
                </section>
            )}
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w) => (
                    <section key={w.id} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {w.levels.map((l) => {
                                const s = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevel(l)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">{l.title}</span>
                                        <span aria-label={`${s} of 3 stars`}>
                                            {"⭐".repeat(s)}
                                            <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}
