"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Question } from "../fraction-pizza/generators";
import { LEVELS, ROUND_LENGTH, WORLDS, makeRound, practiceLevel, type Level } from "../fraction-pizza/levels";
import { check, solve } from "../fraction-pizza/rules";
import { playSfx, type Sfx } from "../fraction-pizza/sound";
import { AnswerPanel, EMPTY_DRAFT, toInput, type Draft } from "./fraction/Answers";
import { ShopScene, VisualView, type Mood } from "./fraction/Visuals";

type Progress = { stars: Record<string, number>; served: number; sound: boolean };
type Status = "asking" | "again" | "right" | "revealed";
type Round = { level: Level; questions: Question[]; index: number; status: Status; hint: string; firstTry: number; draft: Draft; wrongPicks: number[] };
type Result = { level: Level; right: number; stars: number };

const SAVE_KEY = "fraction-pizza-v1";
const EMPTY: Progress = { stars: {}, served: 0, sound: true };
const NAMES = ["Mia", "Sam", "Priya", "Leo", "Ana", "Omar", "Zoe", "Ken"];
const CHEERS = ["Yum! Thank you!", "Perfect slice!", "Just what I wanted!", "Delicious!", "You are a star chef!", "Wonderful!"];
const starsFor = (right: number) => (right >= ROUND_LENGTH - 1 ? 3 : right >= ROUND_LENGTH - 2 ? 2 : right >= 2 ? 1 : 0);
const FRESH: Draft = { ...EMPTY_DRAFT };

export default function FractionPizza() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [round, setRound] = useState<Round | null>(null);
    const [result, setResult] = useState<Result | null>(null);
    const audio = useRef<AudioContext | null>(null);
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
    const nextRef = useRef<HTMLButtonElement | null>(null);

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ ...EMPTY, ...s });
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
    useEffect(() => {
        const pending = timers.current;
        return () => pending.forEach(clearTimeout);
    }, []);
    const finished = round?.status === "right" || round?.status === "revealed";
    useEffect(() => {
        if (finished) nextRef.current?.focus();
    }, [finished, round?.index]);

    // ---------- sounds (made in code, started by a click or tap) ----------
    const play = useCallback(
        (sfx: Sfx, delay = 0) => {
            if (!progress.sound) return;
            const go = () => {
                const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (!Ctx) return;
                audio.current ??= new Ctx();
                playSfx(audio.current, sfx);
            };
            if (delay) timers.current.push(setTimeout(go, delay));
            else go();
        },
        [progress.sound],
    );

    // ---------- a round ----------
    function start(level: Level) {
        const questions = makeRound(level, crypto.getRandomValues(new Uint32Array(1))[0]);
        setResult(null);
        setRound({ level, questions, index: 0, status: "asking", hint: "", firstTry: 0, draft: { ...FRESH }, wrongPicks: [] });
    }

    function submit(choice?: number) {
        if (!round || round.status === "right" || round.status === "revealed") return;
        const q = round.questions[round.index];
        const input = choice ?? toInput(q, round.draft);
        const verdict = check(q, input);
        if (verdict.ok) {
            play("ding");
            play("chime", 250);
            setRound({ ...round, status: "right", hint: "", firstTry: round.firstTry + (round.status === "asking" ? 1 : 0) });
            return;
        }
        play("oops");
        const wrongPicks = choice === undefined ? round.wrongPicks : [...round.wrongPicks, choice];
        if (input === null) {
            setRound({ ...round, hint: verdict.hint ?? "", wrongPicks });
        } else if (round.status === "asking") {
            setRound({ ...round, status: "again", hint: verdict.hint ?? "Not quite.", wrongPicks });
        } else {
            const shown = solve(q);
            const draft = { ...round.draft };
            if (q.answer.kind === "shade" && Array.isArray(shown)) draft.shaded = shown;
            if (q.answer.kind === "cut" && typeof shown === "number") draft.parts = shown;
            if (q.answer.kind === "tick" && typeof shown === "number") draft.tap = shown;
            setRound({ ...round, status: "revealed", hint: verdict.hint ?? "", wrongPicks, draft });
        }
    }

    function next() {
        if (!round || (round.status !== "right" && round.status !== "revealed")) return;
        const index = round.index + 1;
        if (index >= round.questions.length) {
            const stars = round.level.practice ? 0 : starsFor(round.firstTry);
            setProgress((p) => ({
                ...p,
                served: p.served + round.firstTry,
                stars: round.level.practice ? p.stars : { ...p.stars, [round.level.id]: Math.max(p.stars[round.level.id] ?? 0, stars) },
            }));
            setResult({ level: round.level, right: round.firstTry, stars });
            setRound(null);
            if (stars > 0) play("chime");
            return;
        }
        setRound({ ...round, index, status: "asking", hint: "", draft: { ...FRESH }, wrongPicks: [] });
    }

    const setDraft = (draft: Draft) => round && setRound({ ...round, draft });
    const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);

    const soundButton = (
        <button type="button" aria-pressed={progress.sound} onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
            {progress.sound ? "🔊 Sounds on" : "🔇 Sounds off"}
        </button>
    );

    // ---------- in the shop ----------
    if (round) {
        const q = round.questions[round.index];
        const done = round.status === "right" || round.status === "revealed";
        const mood: Mood = round.status === "right" ? "happy" : round.status === "again" || round.status === "revealed" ? "sad" : "waiting";
        const a = q.answer;
        const pickVisual = q.visual?.t === "bar" ? q.visual.pick : q.visual?.t === "pizzas" && q.visual.items.some((i) => i.pick);
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setRound(null)} className="text-lg font-bold text-primary hover:underline">
                        🏠 Shop
                    </button>
                    <ol className="flex min-w-32 flex-1 gap-1" aria-label={`Customer ${round.index + 1} of ${round.questions.length}`}>
                        {round.questions.map((_, i) => (
                            <li key={i} className={`h-3 flex-1 rounded-full ${i < round.index ? "bg-primary" : i === round.index ? "bg-sunny" : "bg-muted"}`} />
                        ))}
                    </ol>
                    <span className="text-lg font-bold" title="Happy the first time">
                        😋 {round.firstTry}
                    </span>
                    {soundButton}
                </div>

                <div className="overflow-hidden rounded-3xl border-4 border-border">
                    <ShopScene customer={round.index + round.level.id.length} mood={mood} served={progress.served + round.firstTry} />
                </div>

                <form
                    className="card-pop flex flex-col gap-4 p-4"
                    onSubmit={(e: FormEvent) => {
                        e.preventDefault();
                        if (a.kind !== "choice") submit();
                    }}
                >
                    <div aria-live="polite">
                        <p className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{NAMES[(round.index + round.level.id.length) % NAMES.length]} orders:</p>
                        <p className="mt-1 text-2xl font-extrabold leading-snug sm:text-3xl">{q.prompt}</p>
                    </div>
                    {q.visual && (
                        <VisualView
                            v={q.visual}
                            picked={pickVisual ? round.draft.shaded : undefined}
                            onPick={
                                pickVisual && !done
                                    ? (i) => setDraft({ ...round.draft, shaded: round.draft.shaded.includes(i) ? round.draft.shaded.filter((x) => x !== i) : [...round.draft.shaded, i] })
                                    : undefined
                            }
                            parts={round.draft.parts}
                            tapped={round.draft.tap}
                            onTap={a.kind === "tick" && !done ? (mark) => setDraft({ ...round.draft, tap: mark }) : undefined}
                        />
                    )}
                    <AnswerPanel
                        q={q}
                        draft={round.draft}
                        setDraft={setDraft}
                        disabled={done}
                        wrongPicks={round.wrongPicks}
                        revealed={round.status === "revealed"}
                        onPick={(i) => submit(i)}
                        onCut={(parts) => {
                            if (parts !== round.draft.parts) play("slice");
                            setDraft({ ...round.draft, parts });
                        }}
                    />
                    {a.kind !== "choice" && !done && (
                        <button type="submit" className="btn-chunky btn-chunky-primary w-full text-xl">
                            Serve! 🍕
                        </button>
                    )}
                    {(round.status === "again" || (round.status === "asking" && round.hint)) && (
                        <p className="rounded-2xl bg-sunny/40 px-4 py-3 text-lg font-bold" role="status">
                            {round.hint} {round.status === "again" ? "Try again!" : ""}
                        </p>
                    )}
                    {done && (
                        <div className={`rounded-2xl border-4 p-4 ${round.status === "right" ? "border-mint bg-mint/20" : "border-sunny bg-sunny/20"}`} role="status">
                            <p className="text-2xl font-extrabold">{round.status === "right" ? `🎉 ${CHEERS[(round.index + round.firstTry) % CHEERS.length]}` : "Let's look at the answer together."}</p>
                            {round.status === "revealed" && round.hint && <p className="mt-1 text-lg">{round.hint}</p>}
                            <p className="mt-1 text-lg">{q.explain}</p>
                            <button ref={nextRef} type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-3 w-full text-xl">
                                {round.index + 1 >= round.questions.length ? "🏁 Close the shop" : "Next customer ➜"}
                            </button>
                        </div>
                    )}
                </form>
            </div>
        );
    }

    // ---------- end of a round ----------
    if (result) {
        const world = WORLDS.find((w) => w.levels.some((l) => l.id === result.level.id) || `practice-${w.id}` === result.level.id);
        const idx = LEVELS.findIndex((l) => l.id === result.level.id);
        const nextLevel = idx >= 0 ? LEVELS[idx + 1] : undefined;
        return (
            <div className="mx-auto w-full max-w-xl flex-1 px-4 py-10 text-center">
                <p className="text-7xl" aria-hidden="true">
                    {result.level.practice ? "🍕" : result.stars === 3 ? "🏆" : result.stars > 0 ? "🎉" : "💪"}
                </p>
                <h1 className="mt-2 text-3xl font-extrabold">{result.level.title}</h1>
                <p className="mt-2 text-xl">
                    {result.right} of {ROUND_LENGTH} customers were happy the first time.
                </p>
                {!result.level.practice && (
                    <p className="mt-2 text-4xl" aria-label={`${result.stars} stars`}>
                        {"⭐".repeat(result.stars)}
                        {"☆".repeat(3 - result.stars)}
                    </p>
                )}
                <div className="mt-6 flex flex-col gap-3">
                    <button type="button" onClick={() => start(result.level)} className="btn-chunky btn-chunky-primary text-xl">
                        {result.level.practice ? "Another round" : "Play again"}
                    </button>
                    {nextLevel && !result.level.practice && result.stars > 0 && (
                        <button type="button" onClick={() => start(nextLevel)} className="btn-chunky btn-chunky-sunny text-xl">
                            Next level: {nextLevel.title} ➜
                        </button>
                    )}
                    {world && !result.level.practice && (
                        <button type="button" onClick={() => start(practiceLevel(world))} className="btn-chunky text-xl">
                            ♾ Practice this world
                        </button>
                    )}
                    <button type="button" onClick={() => setResult(null)} className="text-lg font-bold text-primary hover:underline">
                        Back to the shop
                    </button>
                </div>
            </div>
        );
    }

    // ---------- the shop menu ----------
    return (
        <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <div className="ml-auto">{soundButton}</div>
            </div>

            <div className="mt-4 flex items-center gap-4">
                <span aria-hidden="true" className="animate-float text-7xl">
                    🍕
                </span>
                <div>
                    <h1 className="text-4xl font-extrabold">Fraction Pizza</h1>
                    <p className="text-lg text-muted-foreground">Customers order fractions. Cut, colour and serve them to win stars!</p>
                    <p className="mt-1 font-bold">
                        ⭐ {totalStars} / {LEVELS.length * 3} stars &nbsp; 😋 {progress.served} happy customers
                    </p>
                </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {WORLDS.map((w) => (
                    <section key={w.id} className="card-pop p-4" style={{ borderColor: w.color }}>
                        <h2 className="flex items-center gap-2 text-xl font-extrabold">
                            <span aria-hidden="true" className="text-3xl">
                                {w.icon}
                            </span>
                            {w.title}
                        </h2>
                        <p className="mt-1 text-sm text-muted-foreground">{w.blurb}</p>
                        <ul className="mt-3 flex flex-col gap-2">
                            {w.levels.map((l, i) => {
                                const s = progress.stars[l.id] ?? 0;
                                return (
                                    <li key={l.id}>
                                        <button type="button" onClick={() => start(l)} className="flex w-full items-center gap-3 rounded-2xl border-2 border-border bg-card px-3 py-2 text-left text-lg font-bold hover:bg-accent">
                                            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunny/60 text-base">{i + 1}</span>
                                            <span className="flex-1">{l.title}</span>
                                            <span aria-label={`${s} of 3 stars`} className="text-base">
                                                {"⭐".repeat(s)}
                                                {"☆".repeat(3 - s)}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                        <button type="button" onClick={() => start(practiceLevel(w))} className="mt-3 w-full rounded-2xl border-2 border-dashed border-border px-3 py-2 text-base font-bold hover:bg-accent">
                            ♾ Endless practice
                        </button>
                    </section>
                ))}
            </div>
        </div>
    );
}
