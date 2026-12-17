"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ALL } from "../origami/models";
import type { Model } from "../origami/model-core";
import { LEVELS, SAVE_KEY, WORLDS, levelById, modelById, orderSteps, quizOrder, solved, startState, starsFor, type Level } from "../origami/levels";
import { ArrowPicture, FinishedModel, LineChoice, MOUNTAIN_DASH, StepDiagram, StepThumb, VALLEY_DASH } from "./origami/OrigamiSvg";

type Progress = Record<string, number>;

/** How long one step takes to play, in milliseconds. */
const STEP_MS = 3600;
const PAPER_BACK = "#fffdf7";

const coloursOf = (m: Model) => ({ front: m.colour, back: PAPER_BACK });

function Legend() {
    return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#334155]">
            <span className="flex items-center gap-1">
                <svg width="38" height="8" aria-hidden>
                    <line x1="0" y1="4" x2="38" y2="4" stroke="#1e293b" strokeWidth="2.4" strokeDasharray={VALLEY_DASH} />
                </svg>
                valley fold
            </span>
            <span className="flex items-center gap-1">
                <svg width="38" height="8" aria-hidden>
                    <line x1="0" y1="4" x2="38" y2="4" stroke="#1e293b" strokeWidth="2.4" strokeDasharray={MOUNTAIN_DASH} />
                </svg>
                mountain fold
            </span>
            <span className="flex items-center gap-1">
                <svg width="38" height="8" aria-hidden>
                    <line x1="0" y1="4" x2="38" y2="4" stroke="#475569" strokeWidth="1.2" />
                </svg>
                crease
            </span>
        </div>
    );
}

/** The animated step player: big diagram, play, pause, back, forward and replay. */
function Player({ model, onEnd }: { model: Model; onEnd?: () => void }) {
    const n = model.steps.length;
    const [t, setT] = useState(0);
    const [playing, setPlaying] = useState(false);
    const tRef = useRef(0);
    const endRef = useRef(onEnd);
    useEffect(() => {
        endRef.current = onEnd;
    }, [onEnd]);
    useEffect(() => {
        tRef.current = t;
    }, [t]);
    useEffect(() => {
        if (!playing) return;
        let raf = 0;
        let last = performance.now();
        const tick = (now: number) => {
            const y = Math.min(n, tRef.current + (now - last) / STEP_MS);
            last = now;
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
    const i = Math.min(n - 1, Math.floor(t + 1e-9));
    const u = t >= n ? 1 : t - i;
    const step = model.steps[i];
    const go = (x: number) => {
        setPlaying(false);
        const y = Math.max(0, Math.min(n, x));
        setT(y);
        if (y >= n) onEnd?.();
    };
    const atEnd = t >= n;
    return (
        <div className="flex flex-col gap-2">
            <StepDiagram step={step} u={u} colours={coloursOf(model)} label={`${model.name}, step ${i + 1} of ${n}: ${step.text}`} />
            <p className="min-h-[3.5rem] rounded-xl bg-[#e0f2fe] px-3 py-2 font-semibold" aria-live="polite">
                <span className="mr-2 rounded-full bg-[#0369a1] px-2 py-0.5 text-sm text-white">
                    Step {i + 1} / {n}
                </span>
                {step.text}
            </p>
            <p className="rounded-xl bg-[#fef3c7] px-3 py-2 text-sm text-[#78350f]">
                <b>💡 Tip:</b> {step.tip}
            </p>
            {step.keyframe && <p className="text-xs text-[#64748b]">This step is drawn as a picture that moves. The paper really does fold like this, but the animation is simplified.</p>}
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => go(Math.max(0, Math.ceil(t - 1e-6) - 1))} className="btn-chunky" aria-label="Step back" disabled={t < 1e-6}>
                    ⏮
                </button>
                <button
                    type="button"
                    onClick={() => {
                        if (playing) setPlaying(false);
                        else {
                            if (atEnd) setT(0);
                            setPlaying(true);
                        }
                    }}
                    className="btn-chunky btn-chunky-primary min-w-[6rem]"
                >
                    {playing ? "⏸ Pause" : atEnd ? "↺ Replay" : "▶ Play"}
                </button>
                <button type="button" onClick={() => go(Math.min(n, Math.floor(t + 1e-6) + 1))} className="btn-chunky" aria-label="Step forward" disabled={atEnd}>
                    ⏭
                </button>
                <button
                    type="button"
                    onClick={() => {
                        setT(i);
                        tRef.current = i;
                        setPlaying(true);
                    }}
                    className="btn-chunky"
                >
                    ↺ This fold again
                </button>
            </div>
            <input type="range" min={0} max={n} step={0.01} value={t} onChange={(e) => go(Number(e.target.value))} aria-label="Scrub through the steps" className="w-full accent-[#0369a1]" />
            <div className="flex gap-1" aria-hidden>
                {model.steps.map((_, k) => (
                    <button key={k} type="button" tabIndex={-1} onClick={() => go(k)} className={`h-2 flex-1 rounded-full ${k < t ? "bg-[#0369a1]" : "bg-[#cbd5e1]"}`} />
                ))}
            </div>
            <Legend />
        </div>
    );
}

function ModelFacts({ model }: { model: Model }) {
    return (
        <div className="flex flex-col gap-2 text-sm leading-relaxed">
            <p>{model.blurb}</p>
            <p>
                <b>Folds:</b> {model.steps.length} steps. {"⭐".repeat(Math.max(1, model.level))} {model.group === "basics" ? "basic fold" : `level ${model.level}`}
            </p>
            <p className="text-xs text-[#64748b]">You need one square of paper. Use paper that is coloured on one side, with white on the other.</p>
            {model.note && <p className="text-xs text-[#92400e]">ℹ️ {model.note}</p>}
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
    const mistake = () => setMistakes((m) => m + 1);
    let body: ReactNode = null;
    let tip = "";

    if (level.kind === "learn" && state.kind === "learn") {
        const model = modelById(level.model);
        tip = model.steps[model.steps.length - 1].tip;
        body = (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <Player model={model} onEnd={() => setState((s) => (s.kind === "learn" ? { ...s, watched: true } : s))} />
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <h2 className="mb-1 text-lg font-bold">
                            {model.icon} {model.name}
                        </h2>
                        <ModelFacts model={model} />
                    </section>
                    <section className="card-pop flex flex-col gap-2 p-4">
                        <p className="font-semibold">{level.quiz.q}</p>
                        {!state.watched && <p className="text-xs text-[#64748b]">Watch to the last step first. Press play, or use the slider.</p>}
                        {quizOrder(level.id).map((k) => (
                            <button
                                key={k}
                                type="button"
                                disabled={!state.watched || win}
                                onClick={() => {
                                    const s = { ...state, answer: k };
                                    setState(s);
                                    if (solved(level, s)) {
                                        setFeedback(null);
                                        setWin(true);
                                    } else {
                                        mistake();
                                        setFeedback("Not quite. Watch the folds again and try another answer.");
                                    }
                                }}
                                className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold disabled:opacity-50 ${state.answer === k ? (k === level.quiz.answer ? "border-[#16a34a] bg-[#dcfce7]" : "border-[#dc2626] bg-[#fee2e2]") : "border-border bg-card hover:bg-accent"}`}
                            >
                                {level.quiz.options[k]}
                            </button>
                        ))}
                    </section>
                </aside>
            </div>
        );
    }

    if (level.kind === "order" && state.kind === "order") {
        const model = modelById(level.model);
        const idx = orderSteps(level);
        const swap = (a: number, b: number) => {
            if (b < 0 || b >= state.order.length) return;
            const o = [...state.order];
            [o[a], o[b]] = [o[b], o[a]];
            setState({ kind: "order", order: o });
            setFeedback(null);
        };
        body = (
            <div className="flex flex-col gap-3">
                <p className="font-semibold">Put the steps for the {model.name} in order. Use the arrows to move a step up or down.</p>
                <ol className="flex flex-col gap-2">
                    {state.order.map((si, k) => {
                        const step = model.steps[idx[si]];
                        return (
                            <li key={si} className="card-pop flex items-center gap-3 p-2">
                                <span className="w-6 text-center text-lg font-extrabold">{k + 1}</span>
                                <div className="w-24 shrink-0 sm:w-32">
                                    <StepThumb step={step} colours={coloursOf(model)} label={`Picture after: ${step.text}`} />
                                </div>
                                <p className="flex-1 text-sm font-semibold">{step.text}</p>
                                <div className="flex flex-col gap-1">
                                    <button type="button" disabled={k === 0 || win} onClick={() => swap(k, k - 1)} className="btn-chunky px-2 py-1 disabled:opacity-40" aria-label={`Move step ${k + 1} up`}>
                                        ▲
                                    </button>
                                    <button type="button" disabled={k === state.order.length - 1 || win} onClick={() => swap(k, k + 1)} className="btn-chunky px-2 py-1 disabled:opacity-40" aria-label={`Move step ${k + 1} down`}>
                                        ▼
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ol>
                {!win && (
                    <button
                        type="button"
                        className="btn-chunky btn-chunky-primary self-start"
                        onClick={() => {
                            if (solved(level, state)) setWin(true);
                            else {
                                mistake();
                                const first = state.order.findIndex((v, k) => v !== k);
                                setFeedback(`Not yet. Step ${first + 1} is in the wrong place. Each picture shows the paper after a fold.`);
                            }
                        }}
                    >
                        ✅ Check the order
                    </button>
                )}
            </div>
        );
        tip = "Each picture shows the paper after that fold. The paper gets smaller or thicker as you go.";
    }

    if (level.kind === "lines" && state.kind === "lines") {
        const colours = { front: "#38bdf8", back: PAPER_BACK };
        tip = "A valley fold has dashes. A mountain fold has dashes and dots. A thin solid line is a crease that is already made.";
        body = (
            <div className="flex flex-col gap-3">
                <p className="font-semibold">{level.question}</p>
                <div className="grid gap-3 sm:grid-cols-3">
                    {level.lines.map((kind, k) => (
                        <button
                            key={k}
                            type="button"
                            disabled={win}
                            onClick={() => {
                                const s = { kind: "lines" as const, pick: k };
                                setState(s);
                                if (solved(level, s)) setWin(true);
                                else {
                                    mistake();
                                    setFeedback("Not that one. Look at the dashes: dashes are valleys, dashes and dots are mountains.");
                                }
                            }}
                            className={`flex flex-col gap-1 rounded-2xl border-4 p-2 text-left ${state.pick === k ? (k === level.answer ? "border-[#16a34a]" : "border-[#dc2626]") : "border-transparent hover:border-[#93c5fd]"}`}
                        >
                            <span className="font-bold">Line {String.fromCharCode(65 + k)}</span>
                            <LineChoice kind={kind} colours={colours} label={`Line ${String.fromCharCode(65 + k)}`} />
                        </button>
                    ))}
                </div>
                <Legend />
            </div>
        );
    }

    if (level.kind === "arrow" && state.kind === "arrow") {
        tip = "Learn the arrows. A black arrow is a valley fold. A white arrow is a mountain fold. An arrow with two heads is fold and unfold.";
        body = (
            <div className="flex flex-col gap-3">
                <p className="font-semibold">What does this arrow mean?</p>
                <ArrowPicture kind={level.arrow} label="An arrow on a piece of paper" />
                <div className="grid gap-2 sm:grid-cols-3">
                    {level.options.map((opt, k) => (
                        <button
                            key={k}
                            type="button"
                            disabled={win}
                            onClick={() => {
                                const s = { kind: "arrow" as const, pick: k };
                                setState(s);
                                if (solved(level, s)) setWin(true);
                                else {
                                    mistake();
                                    setFeedback("Not quite. Look at the arrow head and the line again.");
                                }
                            }}
                            className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold ${state.pick === k ? (k === level.answer ? "border-[#16a34a] bg-[#dcfce7]" : "border-[#dc2626] bg-[#fee2e2]") : "border-border bg-card hover:bg-accent"}`}
                        >
                            {opt}
                        </button>
                    ))}
                </div>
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
                <p className="ml-auto text-sm text-[#64748b]">Mistakes: {mistakes}</p>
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

// ---------- gallery and library ----------

function Gallery({ progress, onBack }: { progress: Progress; onBack: () => void }) {
    const done = (m: Model) => LEVELS.some((l) => l.kind === "learn" && l.model === m.id && (progress[l.id] ?? 0) > 0);
    const models = ALL.filter((m) => m.group === "model");
    const count = models.filter(done).length;
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Back
                </button>
                <h2 className="text-xl font-bold">🖼️ Gallery</h2>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-bold">
                    {count} / {models.length} models
                </p>
            </div>
            <p className="text-sm text-[#64748b]">Finish a model&apos;s level to put it in the gallery. Faces are drawn on with a pen.</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {models.map((m) => {
                    const ok = done(m);
                    return (
                        <figure key={m.id} className="card-pop flex flex-col gap-1 p-2">
                            <FinishedModel model={m} locked={!ok} label={ok ? `Finished ${m.name}` : `${m.name} is locked`} />
                            <figcaption className="text-center text-sm font-bold">
                                {ok ? `${m.icon} ${m.name}` : "🔒 Not yet"}
                            </figcaption>
                        </figure>
                    );
                })}
            </div>
        </div>
    );
}

function Library({ onBack }: { onBack: () => void }) {
    const [id, setId] = useState("cup");
    const model = modelById(id);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Back
                </button>
                <h2 className="text-xl font-bold">📚 All the models</h2>
            </div>
            <div className="flex flex-wrap gap-2">
                {ALL.map((m) => (
                    <button key={m.id} type="button" onClick={() => setId(m.id)} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${m.id === id ? "border-[#0369a1] bg-[#e0f2fe]" : "border-border bg-card hover:bg-accent"}`}>
                        {m.icon} {m.name}
                    </button>
                ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <Player key={id} model={model} />
                <section className="card-pop p-4">
                    <h3 className="mb-1 text-lg font-bold">
                        {model.icon} {model.name}
                    </h3>
                    <ModelFacts model={model} />
                </section>
            </div>
        </div>
    );
}

export default function Origami() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [view, setView] = useState<"home" | "gallery" | "library">("home");
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
            } catch {
                /* ignore a broken save */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    if (view === "gallery") return <Gallery progress={progress} onBack={() => setView("home")} />;
    if (view === "library") return <Library onBack={() => setView("home")} />;
    const level = levelId ? levelById(levelId) : undefined;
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
    const kindIcon = { learn: "📖", order: "🔢", lines: "✏️", arrow: "➡️" } as const;
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🦢 Origami School</h1>
                    <p className="text-muted-foreground">Fold real paper models, step by step. Watch the animated folds, then copy them with a square of paper.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
            <p className="rounded-xl border-2 border-[#38bdf8] bg-[#f0f9ff] px-3 py-2 text-sm text-[#0c4a6e]">📄 You need a square of paper, coloured on one side. Ask a grown-up to help with scissors if you need to cut a square from a sheet.</p>
            <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setView("library")} className="btn-chunky btn-chunky-sunny">
                    📚 All {ALL.length} lessons and models
                </button>
                <button type="button" onClick={() => setView("gallery")} className="btn-chunky">
                    🖼️ Gallery
                </button>
            </div>
            <p className="text-sm text-muted-foreground">
                {kindIcon.learn} watch and learn · {kindIcon.order} steps in order · {kindIcon.lines} which line is the fold · {kindIcon.arrow} what does the arrow mean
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
