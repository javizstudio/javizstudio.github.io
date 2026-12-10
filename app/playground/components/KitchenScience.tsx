"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { LEVELS, WORLDS, type Level, type Vals } from "../kitchen-science/levels";
import { Controls } from "./kitchen/controls";
import { Scene } from "./kitchen/scenes";
import { playCue } from "./kitchen/sound";

type Progress = { stars: Record<string, number>; sound: boolean };
const SAVE_KEY = "kitchen-science-v1";
const EMPTY: Progress = { stars: {}, sound: true };
/** 1 star for solving, 1 for the quiz on the first try, 1 for not opening the hint */
const starsFor = (quizFirstTry: boolean, usedHint: boolean) => 1 + (quizFirstTry ? 1 : 0) + (usedHint ? 0 : 1);

function Stars({ n }: { n: number }) {
    return (
        <span aria-label={`${n} of 3 stars`}>
            {"⭐".repeat(n)}
            <span className="opacity-30">{"⭐".repeat(3 - n)}</span>
        </span>
    );
}

function Play({ level, sound, onBack, onNext, onStars }: { level: Level; sound: boolean; onBack: () => void; onNext: (() => void) | null; onStars: (n: number) => void }) {
    const [vals, setVals] = useState<Vals>(level.start);
    const [solved, setSolved] = useState(false);
    const [miss, setMiss] = useState(0);
    const [hint, setHint] = useState(false);
    const [picked, setPicked] = useState<number[]>([]);
    const spec = useMemo(() => level.scene(vals), [level, vals]);
    const lines = useMemo(() => level.lines?.(vals) ?? [], [level, vals]);
    const quizDone = picked.includes(level.quiz.answer);

    const check = () => {
        if (solved) return;
        if (level.check(vals)) {
            setSolved(true);
            playCue("good", sound);
            onStars(starsFor(false, hint)); // the quiz star comes later
        } else {
            setMiss((m) => m + 1);
            playCue("nope", sound);
        }
    };
    const answer = (i: number) => {
        if (picked.includes(i) || quizDone) return;
        setPicked((p) => [...p, i]);
        if (i === level.quiz.answer) {
            playCue("star", sound);
            onStars(starsFor(picked.length === 0, hint));
        } else playCue("nope", sound);
    };

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← All levels
                </button>
                <h1 className="text-2xl font-extrabold">
                    {WORLDS[level.world].icon} {level.title}
                </h1>
            </header>
            <p className="max-w-3xl">{level.story}</p>
            <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
                <div className="flex flex-col gap-2">
                    <div className="overflow-hidden rounded-2xl border-2 border-border">
                        <Scene spec={spec} />
                    </div>
                    {level.note ? <p className="text-xs text-muted-foreground">Simplified model: {level.note}</p> : null}
                </div>
                <aside className="card-pop flex flex-col gap-4 p-4">
                    <p className="rounded-xl bg-[#fff7ed] px-3 py-2 text-sm font-bold text-[#7c2d12]">🎯 {level.goal}</p>
                    {level.facts ? (
                        <ul className="list-disc pl-5 text-sm text-muted-foreground">
                            {level.facts.map((f) => (
                                <li key={f}>{f}</li>
                            ))}
                        </ul>
                    ) : null}
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            check();
                        }}
                        className="flex flex-col gap-4"
                    >
                        <Controls inputs={level.inputs} vals={vals} set={(k, v) => setVals((s) => ({ ...s, [k]: v }))} onEnter={check} />
                        {lines.length ? (
                            <div className="rounded-xl bg-muted px-3 py-2 font-mono text-sm" aria-live="polite">
                                {lines.map((l) => (
                                    <p key={l}>{l}</p>
                                ))}
                            </div>
                        ) : null}
                        {!solved ? (
                            <button type="submit" className="rounded-xl bg-[#f97316] px-4 py-2 font-bold text-white hover:bg-[#ea580c]">
                                Check
                            </button>
                        ) : null}
                    </form>
                    {miss > 0 && !solved ? <p className="text-sm font-semibold text-[#b91c1c]">Not yet. Change something and check again.</p> : null}
                    {!solved ? (
                        <div>
                            <button type="button" onClick={() => setHint(true)} className="text-sm font-semibold text-primary hover:underline">
                                {hint ? "Hint:" : "Show a hint (costs a star)"}
                            </button>
                            {hint ? <p className="mt-1 text-sm">{level.hint}</p> : null}
                        </div>
                    ) : null}
                </aside>
            </div>

            {solved ? (
                <section className="card-pop flex flex-col gap-3 p-4" aria-live="polite">
                    <h2 className="text-xl font-bold">✅ You got it!</h2>
                    <p>{level.learned}</p>
                    <p className="text-xs text-muted-foreground">Source: {level.source}</p>
                    <div>
                        <p className="font-bold">Quick question: {level.quiz.q}</p>
                        <div className="mt-2 flex flex-col gap-2">
                            {level.quiz.options.map((o, i) => {
                                const wrong = picked.includes(i) && i !== level.quiz.answer;
                                const right = quizDone && i === level.quiz.answer;
                                return (
                                    <button key={o} type="button" disabled={wrong || quizDone} onClick={() => answer(i)} className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${right ? "border-[#16a34a] bg-[#dcfce7] text-[#14532d]" : wrong ? "border-border bg-card line-through opacity-50" : "border-border bg-card hover:bg-accent"}`}>
                                        {o}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    {quizDone ? (
                        <div className="flex flex-wrap items-center gap-3">
                            <Stars n={starsFor(picked.length === 1, hint)} />
                            {onNext ? (
                                <button type="button" onClick={onNext} className="rounded-xl bg-[#f97316] px-4 py-2 font-bold text-white hover:bg-[#ea580c]">
                                    Next level →
                                </button>
                            ) : (
                                <button type="button" onClick={onBack} className="rounded-xl bg-[#f97316] px-4 py-2 font-bold text-white hover:bg-[#ea580c]">
                                    All levels
                                </button>
                            )}
                        </div>
                    ) : null}
                </section>
            ) : null}
        </div>
    );
}

export default function KitchenScience() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ ...EMPTY, ...s, stars: { ...(s.stars ?? {}) } });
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

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                sound={progress.sound}
                onBack={() => setLevelId(null)}
                onNext={next ? () => setLevelId(next.id) : null}
                onStars={(n) => setProgress((p) => ({ ...p, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, n) } }))}
            />
        );
    }
    const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🍳 Kitchen Science</h1>
                    <p className="max-w-2xl text-muted-foreground">The real science behind cooking. Heat a steak, boil water on a mountain, build a mayonnaise. Some models are simplified, and each level says so.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <button type="button" onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} aria-pressed={progress.sound} aria-label={progress.sound ? "Sound on" : "Sound off"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg">
                        {progress.sound ? "🔊" : "🔇"}
                    </button>
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === wi).map((l) => (
                                <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                    <span className="flex-1">{l.title}</span>
                                    <Stars n={progress.stars[l.id] ?? 0} />
                                </button>
                            ))}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}
