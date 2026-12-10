"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { endPoint, prepare, timeOf, type KnotDiagram } from "../knot-school/geometry";
import { GROUPS, KNOTS, knotById, type KnotInfo } from "../knot-school/knots";
import { LEVELS, SAVE_KEY, WORLDS, orderSteps, quizOrder, solved, startState, starsFor, tieAnswer, tieEventsFor, tieMoveOk, type Level } from "../knot-school/levels";
import { KnotSvg, STAGE_H, STAGE_W } from "./knots/KnotSvg";

type Progress = Record<string, number>;
const STEP_MS = 1700;

function Safety() {
    return (
        <p className="rounded-xl border-2 border-[#f59e0b] bg-[#fffbeb] px-3 py-2 text-sm text-[#78350f]">
            ⚠️ This game teaches how knots work. It is not safety training. For climbing, lifting people or heavy loads, learn from a qualified instructor and have your knots checked.
        </p>
    );
}

/** The animated step-by-step diagram: play, pause, step back and forward, and scrub. */
function KnotPlayer({ knot, onEnd }: { knot: KnotInfo; onEnd?: () => void }) {
    const d = knot.diagram;
    const n = d.steps.length;
    const [t, setT] = useState(0);
    const [playing, setPlaying] = useState(false);
    const endRef = useRef(onEnd);
    useEffect(() => {
        endRef.current = onEnd;
    }, [onEnd]);
    const tRef = useRef(0);
    useEffect(() => {
        tRef.current = t;
    }, [t]);
    useEffect(() => {
        if (!playing) return;
        let raf = 0;
        let last = performance.now();
        const tick = (now: number) => {
            const dt = (now - last) / STEP_MS;
            last = now;
            const y = Math.min(n, tRef.current + dt);
            tRef.current = y;
            setT(y);
            if (y >= n) {
                setPlaying(false);
                endRef.current?.();
                return;
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [playing, n]);
    const step = Math.min(n - 1, Math.max(0, Math.ceil(t - 1e-6) - 1));
    const go = (x: number) => {
        setPlaying(false);
        const y = Math.max(0, Math.min(n, x));
        setT(y);
        if (y >= n) onEnd?.();
    };
    return (
        <div className="flex flex-col gap-2">
            <KnotSvg diagram={d} t={t} label={`${knot.name}, step ${step + 1} of ${n}: ${d.steps[step].text}`} />
            <p className="min-h-[3rem] rounded-xl bg-[#e0f2fe] px-3 py-2 font-semibold" aria-live="polite">
                <span className="mr-2 rounded-full bg-[#0369a1] px-2 py-0.5 text-sm text-white">
                    {t === 0 ? "Start" : `Step ${step + 1} / ${n}`}
                </span>
                {t === 0 ? "Press play, or step through. The yellow end is the working end." : d.steps[step].text}
            </p>
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => go(Math.ceil(t - 1e-6) - 1)} className="btn-chunky" aria-label="Step back">
                    ⏮
                </button>
                <button
                    type="button"
                    onClick={() => {
                        if (playing) setPlaying(false);
                        else {
                            if (t >= n) setT(0);
                            setPlaying(true);
                        }
                    }}
                    className="btn-chunky btn-chunky-primary min-w-[6rem]"
                >
                    {playing ? "⏸ Pause" : t >= n ? "↺ Replay" : "▶ Play"}
                </button>
                <button type="button" onClick={() => go(Math.floor(t + 1e-6) + 1)} className="btn-chunky" aria-label="Step forward">
                    ⏭
                </button>
                <input
                    type="range"
                    min={0}
                    max={n}
                    step={0.01}
                    value={t}
                    onChange={(e) => go(Number(e.target.value))}
                    aria-label="Scrub through the steps"
                    className="min-w-[8rem] flex-1 accent-[#0369a1]"
                />
            </div>
            <div className="flex gap-1" aria-hidden>
                {d.steps.map((_, i) => (
                    <button key={i} type="button" tabIndex={-1} onClick={() => go(i + 1)} className={`h-2 flex-1 rounded-full ${i < t ? "bg-[#0369a1]" : "bg-[#cbd5e1]"}`} />
                ))}
            </div>
        </div>
    );
}

function KnotFacts({ knot }: { knot: KnotInfo }) {
    return (
        <div className="flex flex-col gap-2 text-sm leading-relaxed">
            <p>
                <b>What it is for:</b> {knot.forWhat}
            </p>
            {knot.strengths.length > 0 && (
                <p>
                    <b className="text-[#15803d]">👍 Good:</b> {knot.strengths.join(". ")}.
                </p>
            )}
            <p>
                <b className="text-[#b91c1c]">👎 Watch out:</b> {knot.weaknesses.join(". ")}.
            </p>
            <p>
                <b>When to use it:</b> {knot.whenToUse}
            </p>
        </div>
    );
}

const Thumb = ({ knot, t, label }: { knot: KnotInfo; t?: number; label?: string }) => <KnotSvg diagram={knot.diagram} t={t ?? knot.diagram.steps.length} label={label ?? knot.name} className="w-full rounded-xl border-2 border-[#cbd5e1]" />;

// ---------- the tying game ----------

function TieGame({ level, onMistake, onSolved }: { level: Level & { kind: "tie" }; onMistake: () => void; onSolved: () => void }) {
    const d: KnotDiagram = knotById(level.knot).diagram;
    const events = tieEventsFor(level);
    const answer = tieAnswer(level);
    const strand = level.strand ?? d.strands.findIndex((s) => s.kind === "rope" && s.tip);
    const samples = prepare(d).samples[strand];
    const full = d.strands[strand].pts.length - 1;
    const startU = level.strand === undefined ? d.start[strand] : 0;
    const [u, setU] = useState(startU + 0.01);
    const [moves, setMoves] = useState("");
    const [shake, setShake] = useState(0);
    const svg = useRef<SVGSVGElement>(null);
    const dragging = useRef(false);
    const next = events[moves.length];
    const limit = next ? next.u - 0.12 : full;
    const waiting = !!next && u >= limit - 1e-6;
    const done = moves === answer && u >= full - 1e-6;
    useEffect(() => {
        if (!done) return;
        const t = setTimeout(onSolved, 500);
        return () => clearTimeout(t);
    }, [done, onSolved]);
    const T = timeOf(d, strand, Math.max(u, 0.001));
    const tip = endPoint(d, strand, T);

    const choose = (c: "O" | "U") => {
        if (!next || !waiting) return;
        if (tieMoveOk(level, moves, c)) {
            setMoves(moves + c);
            setU(Math.min(full, next.u + 0.2));
        } else {
            onMistake();
            setShake((x) => x + 1);
        }
    };
    const advance = () => setU((x) => Math.min(limit, x + 0.5));
    const move = (e: PointerEvent<SVGSVGElement>) => {
        if (!dragging.current || !svg.current) return;
        const r = svg.current.getBoundingClientRect();
        const px = ((e.clientX - r.left) * STAGE_W) / r.width;
        const py = ((e.clientY - r.top) * STAGE_H) / r.height;
        // follow the rope: look a little way ahead of the end for the point nearest the finger
        let best = u;
        let bestD = 45;
        for (const s of samples) {
            if (s.u <= u || s.u > Math.min(limit, u + 1.6)) continue;
            const dd = Math.hypot(s.x - px, s.y - py);
            if (dd < bestD) {
                bestD = dd;
                best = s.u;
            }
        }
        if (best > u) setU(best);
    };
    useEffect(() => {
        const key = (e: KeyboardEvent) => {
            if (e.key === "o" || e.key === "O") choose("O");
            else if (e.key === "u" || e.key === "U") choose("U");
            else if (e.key === "ArrowRight") advance();
        };
        window.addEventListener("keydown", key);
        return () => window.removeEventListener("keydown", key);
    });
    const other = next ? d.strands[next.other].label : "";
    return (
        <div className="flex flex-col gap-3">
            <KnotSvg diagram={d} t={T} label={`Tying the ${knotById(level.knot).name}. ${moves.length} of ${answer.length} crossings done.`} svgRef={svg} className="w-full touch-none select-none rounded-2xl border-2 border-[#cbd5e1]" onPointerMove={move} onPointerUp={() => (dragging.current = false)}>
                {waiting && next && (
                    <g key={shake} className={shake ? "animate-pulse" : undefined}>
                        <circle cx={next.x} cy={next.y} r={20} fill="none" stroke="#e11d48" strokeWidth={3} strokeDasharray="5 4" />
                        <text x={Math.min(STAGE_W - 60, Math.max(60, next.x))} y={next.y < 50 ? next.y + 38 : next.y - 26} textAnchor="middle" fontSize="15" fontWeight="bold" fill="#e11d48" stroke="#fff" strokeWidth={4} paintOrder="stroke">
                            over or under?
                        </text>
                    </g>
                )}
                {!done && (
                    <circle
                        cx={tip.x}
                        cy={tip.y}
                        r={16}
                        fill="#fbbf24"
                        fillOpacity={0.35}
                        stroke="#b45309"
                        strokeWidth={2.5}
                        className="cursor-grab"
                        onPointerDown={(e) => {
                            (e.target as Element).setPointerCapture?.(e.pointerId);
                            dragging.current = true;
                        }}
                    />
                )}
            </KnotSvg>
            <div className="flex flex-wrap items-center gap-2">
                {waiting ? (
                    <>
                        <span className="font-semibold">Crossing {moves.length + 1}: go</span>
                        <button type="button" onClick={() => choose("O")} className="btn-chunky btn-chunky-primary">
                            ⬆ Over {other}
                        </button>
                        <button type="button" onClick={() => choose("U")} className="btn-chunky btn-chunky-sunny">
                            ⬇ Under {other}
                        </button>
                    </>
                ) : done ? (
                    <span className="font-bold text-[#15803d]">✅ Every crossing is right!</span>
                ) : (
                    <>
                        <span className="text-sm">Drag the yellow end along the rope, or</span>
                        <button type="button" onClick={advance} className="btn-chunky">
                            Move on →
                        </button>
                    </>
                )}
                <span className="ml-auto font-mono text-sm" aria-label="Crossings so far">
                    {[...answer].map((_, i) => (i < moves.length ? (moves[i] === "O" ? "⬆" : "⬇") : "·")).join(" ")}
                </span>
            </div>
            <p className="text-xs text-muted-foreground">Keys: O = over, U = under, → = move on. Look at the finished knot in Learn if you get stuck.</p>
        </div>
    );
}

// ---------- one level ----------

function Play({ level, onDone, onBack }: { level: Level; onDone: (stars: number) => void; onBack: () => void }) {
    const [state, setState] = useState(() => startState(level));
    const [mistakes, setMistakes] = useState(0);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [win, setWin] = useState(false);
    const world = WORLDS[level.world];
    const winNow = () => setWin(true);
    const mistake = () => setMistakes((m) => m + 1);

    let body: ReactNode = null;
    let tip = "";
    if (level.kind === "learn" && state.kind === "learn") {
        const knot = knotById(level.knot);
        tip = knot.whenToUse;
        body = (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <KnotPlayer knot={knot} onEnd={() => setState((s) => (s.kind === "learn" ? { ...s, watched: true } : s))} />
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <h2 className="mb-1 text-lg font-bold">
                            {knot.icon} {knot.name}
                        </h2>
                        <KnotFacts knot={knot} />
                    </section>
                    <section className="card-pop flex flex-col gap-2 p-4">
                        <p className="font-semibold">{level.quiz.q}</p>
                        {!state.watched && <p className="text-xs text-muted-foreground">Watch to the last step first.</p>}
                        {quizOrder(level.id).map((i) => (
                            <button
                                key={i}
                                type="button"
                                disabled={!state.watched || win}
                                onClick={() => {
                                    const s = { ...state, answer: i };
                                    setState(s);
                                    if (solved(level, s)) {
                                        setFeedback(null);
                                        winNow();
                                    } else {
                                        mistake();
                                        setFeedback("Not quite. Read the facts above and try again.");
                                    }
                                }}
                                className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold disabled:opacity-50 ${state.answer === i ? (i === level.quiz.answer ? "border-[#16a34a] bg-[#dcfce7]" : "border-[#dc2626] bg-[#fee2e2]") : "border-border bg-card hover:bg-accent"}`}
                            >
                                {level.quiz.options[i]}
                            </button>
                        ))}
                    </section>
                </aside>
            </div>
        );
    }
    if (level.kind === "order" && state.kind === "order") {
        const knot = knotById(level.knot);
        const steps = orderSteps(level.knot);
        const swap = (i: number, j: number) => {
            if (j < 0 || j >= state.order.length) return;
            const o = [...state.order];
            [o[i], o[j]] = [o[j], o[i]];
            setState({ kind: "order", order: o });
            setFeedback(null);
        };
        body = (
            <div className="flex flex-col gap-3">
                <p className="font-semibold">Put the steps for the {knot.name} in order. Use the arrows to move a step up or down.</p>
                <ol className="flex flex-col gap-2">
                    {state.order.map((si, i) => (
                        <li key={si} className="card-pop flex items-center gap-3 p-2">
                            <span className="w-6 text-center text-lg font-extrabold">{i + 1}</span>
                            <div className="w-28 shrink-0 sm:w-36">
                                <Thumb knot={knot} t={si + 1} label={`Picture for: ${steps[si].text}`} />
                            </div>
                            <p className="flex-1 text-sm font-semibold">{steps[si].text}</p>
                            <div className="flex flex-col gap-1">
                                <button type="button" disabled={i === 0 || win} onClick={() => swap(i, i - 1)} className="btn-chunky px-2 py-1 disabled:opacity-40" aria-label={`Move step ${i + 1} up`}>
                                    ▲
                                </button>
                                <button type="button" disabled={i === state.order.length - 1 || win} onClick={() => swap(i, i + 1)} className="btn-chunky px-2 py-1 disabled:opacity-40" aria-label={`Move step ${i + 1} down`}>
                                    ▼
                                </button>
                            </div>
                        </li>
                    ))}
                </ol>
                {!win && (
                    <button
                        type="button"
                        className="btn-chunky btn-chunky-primary self-start"
                        onClick={() => {
                            if (solved(level, state)) winNow();
                            else {
                                mistake();
                                const firstBad = state.order.findIndex((v, i) => v !== i && JSON.stringify(knot.diagram.steps[v].to) !== JSON.stringify(knot.diagram.steps[i].to));
                                setFeedback(`Not yet. Step ${firstBad + 1} is in the wrong place. Look at how much rope each picture shows.`);
                            }
                        }}
                    >
                        ✅ Check the order
                    </button>
                )}
            </div>
        );
        tip = `Every picture shows a bit more of the rope than the one before. That is a quick way to sort steps.`;
    }
    if (level.kind === "spot" && state.kind === "spot") {
        const wrong = knotById(level.answer);
        tip = wrong.mistake ?? "";
        body = (
            <div className="flex flex-col gap-3">
                <p className="font-semibold">{level.question}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                    {level.options.map((id, i) => {
                        const picked = state.pick === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                disabled={win}
                                onClick={() => {
                                    const s = { kind: "spot" as const, pick: id };
                                    setState(s);
                                    if (solved(level, s)) winNow();
                                    else {
                                        mistake();
                                        setFeedback("That one is tied correctly. Look closely at where each part goes over or under.");
                                    }
                                }}
                                className={`flex flex-col gap-1 rounded-2xl border-4 p-2 text-left ${picked ? (id === level.answer ? "border-[#16a34a]" : "border-[#dc2626]") : "border-transparent hover:border-[#93c5fd]"}`}
                            >
                                <span className="font-bold">Knot {String.fromCharCode(65 + i)}</span>
                                <Thumb knot={knotById(id)} label={`Knot ${String.fromCharCode(65 + i)}`} />
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }
    if (level.kind === "pick" && state.kind === "pick") {
        tip = level.why;
        body = (
            <div className="flex flex-col gap-3">
                <p className="card-pop p-4 font-semibold leading-relaxed">📜 {level.story}</p>
                <p className="font-semibold">Which knot do you use?</p>
                <div className="grid gap-3 sm:grid-cols-3">
                    {level.options.map((id) => {
                        const k = knotById(id);
                        const picked = state.pick === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                disabled={win}
                                onClick={() => {
                                    const s = { kind: "pick" as const, pick: id };
                                    setState(s);
                                    if (solved(level, s)) winNow();
                                    else {
                                        mistake();
                                        setFeedback(`The ${k.name} is not the best here. ${k.weaknesses[0]}.`);
                                    }
                                }}
                                className={`flex flex-col gap-1 rounded-2xl border-4 p-2 text-left ${picked ? (id === level.answer ? "border-[#16a34a]" : "border-[#dc2626]") : "border-transparent hover:border-[#93c5fd]"}`}
                            >
                                <span className="font-bold">
                                    {k.icon} {k.name}
                                </span>
                                <Thumb knot={k} />
                                <span className="text-xs text-muted-foreground">{k.forWhat}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    }
    if (level.kind === "tie") {
        tip = `You chose over or under at every crossing, in order. That pattern is what makes it a ${knotById(level.knot).name}.`;
        body = (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
                <TieGame level={level} onMistake={() => {
                    mistake();
                    setFeedback("Not that way! Look at the finished knot and try the other one.");
                }} onSolved={winNow} />
                <aside className="flex flex-col gap-2">
                    <p className="text-sm font-semibold">The finished knot looks like this:</p>
                    <Thumb knot={knotById(level.knot)} />
                    <p className="text-sm text-muted-foreground">Drag the yellow end. At each red circle, say whether the end goes over or under the rope it meets.</p>
                </aside>
            </div>
        );
    }

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {world.icon} {level.title}
                </p>
                <p className="ml-auto text-sm text-muted-foreground">Mistakes: {mistakes}</p>
            </div>
            {body}
            {feedback && !win && <p className="rounded-xl bg-[#fef3c7] px-3 py-2 text-sm font-semibold text-[#92400e]">{feedback}</p>}
            {win && (
                <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                    <p className="text-xl font-extrabold">🎉 Well done! {"⭐".repeat(starsFor(mistakes))}</p>
                    {tip && <p className="text-sm leading-relaxed">💡 {tip}</p>}
                    <button type="button" onClick={() => onDone(starsFor(mistakes))} className="btn-chunky btn-chunky-primary self-start">
                        Next →
                    </button>
                </section>
            )}
        </div>
    );
}

// ---------- the knot library ----------

function Library({ onBack }: { onBack: () => void }) {
    const [id, setId] = useState("overhand");
    const knot = knotById(id);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Back
                </button>
                <h2 className="text-xl font-bold">📚 Knot library</h2>
            </div>
            <div className="flex flex-wrap gap-2">
                {GROUPS.map((g) => (
                    <div key={g} className="flex flex-wrap items-center gap-1">
                        <span className="text-xs font-bold uppercase text-muted-foreground">{g}</span>
                        {KNOTS.filter((k) => k.group === g && !k.mistakeOf).map((k) => (
                            <button key={k.id} type="button" onClick={() => setId(k.id)} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${k.id === id ? "border-[#0369a1] bg-[#e0f2fe]" : "border-border bg-card hover:bg-accent"}`}>
                                {k.icon} {k.name}
                            </button>
                        ))}
                    </div>
                ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <KnotPlayer key={id} knot={knot} />
                <section className="card-pop p-4">
                    <h3 className="mb-1 text-lg font-bold">
                        {knot.icon} {knot.name}
                    </h3>
                    <KnotFacts knot={knot} />
                </section>
            </div>
        </div>
    );
}

export default function KnotSchool() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [library, setLibrary] = useState(false);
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

    if (library) return <Library onBack={() => setLibrary(false)} />;
    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                onBack={() => setLevelId(null)}
                onDone={(stars) => {
                    setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    const kindIcon = { learn: "📖", order: "🔢", spot: "🔍", pick: "🎯", tie: "🪢" } as const;
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🪢 Knot School</h1>
                    <p className="text-muted-foreground">Learn the most useful knots step by step, spot the classic mistakes, pick the right knot for the job, and tie them crossing by crossing.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
            <Safety />
            <button type="button" onClick={() => setLibrary(true)} className="btn-chunky btn-chunky-sunny self-start">
                📚 Open the knot library (all {KNOTS.filter((k) => !k.mistakeOf).length} knots)
            </button>
            <p className="text-sm text-muted-foreground">
                {kindIcon.learn} learn · {kindIcon.order} put steps in order · {kindIcon.spot} spot the mistake · {kindIcon.pick} pick the knot · {kindIcon.tie} tie it yourself
            </p>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === wi).map((l) => {
                                const s = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span aria-hidden>{kindIcon[l.kind]}</span>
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
