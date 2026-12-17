"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from "react";
import { GRAPHEME_BY_ID, LEVELS, WORLDS, trickyAt, type Kind, type Level } from "../phonics-friends/data";
import { makeQuestions, starsFor, type Question } from "../phonics-friends/engine";
import { CHEERS } from "../phonics-friends/speech";
import { useAudio } from "./phonics/audio";
import { BlendView, BuildView, LetterView, MeetCard, PictureView, SentenceView, TrickyView } from "./phonics/Views";

type Progress = { stars: Record<string, number>; sound: boolean; voice: boolean };
type Round = { levelIdx: number; meet: number; questions: Question[]; index: number; firstTry: number; status: "asking" | "again" | "right" };
type Result = { levelIdx: number; stars: number; right: number; total: number };

const SAVE_KEY = "phonics-friends-v1";
const EMPTY: Progress = { stars: {}, sound: true, voice: true };
const KIND_ICON: Record<Kind, string> = { letters: "🔤", blend: "🔗", build: "🧩", tricky: "⭐", sentence: "📖" };
const KIND_NAME: Record<Kind, string> = { letters: "New sounds", blend: "Blend", build: "Build", tricky: "Tricky words", sentence: "Read", };

const noopSubscribe = () => () => {};

export default function PhonicsFriends() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [round, setRound] = useState<Round | null>(null);
    const [result, setResult] = useState<Result | null>(null);
    const canSpeak = useSyncExternalStore(
        noopSubscribe,
        () => "speechSynthesis" in window,
        () => false,
    );
    const audio = useAudio(progress.sound, progress.voice && canSpeak);

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ ...EMPTY, ...s, stars: { ...(s.stars ?? {}) } });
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

    const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    const nextLevel = Math.max(0, LEVELS.findIndex((l) => !progress.stars[l.id]));
    const allDone = LEVELS.every((l) => progress.stars[l.id]);

    // ---------- a round ----------
    function start(levelIdx: number) {
        const level = LEVELS[levelIdx];
        const questions = makeQuestions(level, Math.floor(Math.random() * 2 ** 31));
        audio.tone("pop");
        setResult(null);
        setRound({ levelIdx, meet: level.kind === "letters" ? 0 : -1, questions, index: 0, firstTry: 0, status: "asking" });
        if (level.kind === "letters" && level.teach) audio.speak(shortKw(level.teach[0]));
    }

    function advance() {
        if (!round) return;
        const level = LEVELS[round.levelIdx];
        if (round.meet >= 0) {
            const teach = level.teach ?? [];
            if (round.meet + 1 < teach.length) {
                audio.tone("tap");
                setRound({ ...round, meet: round.meet + 1 });
                audio.speak(shortKw(teach[round.meet + 1]));
            } else {
                audio.tone("pop");
                setRound({ ...round, meet: -1 });
            }
            return;
        }
        if (round.status !== "right") return;
        const index = round.index + 1;
        if (index >= round.questions.length) {
            const stars = starsFor(round.firstTry, round.questions.length);
            setProgress((p) => ({ ...p, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, stars) } }));
            setResult({ levelIdx: round.levelIdx, stars, right: round.firstTry, total: round.questions.length });
            setRound(null);
            audio.tone("fanfare");
            audio.speak(CHEERS[round.levelIdx % CHEERS.length]);
            return;
        }
        setRound({ ...round, index, status: "asking" });
    }

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (!round || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === "Enter" && (round.meet >= 0 || round.status === "right")) {
            const el = document.activeElement;
            if (el && el.tagName === "BUTTON") return; // a focused button handles Enter itself
            e.preventDefault();
            advance();
        }
    });
    useEffect(() => {
        const h = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", h);
        return () => window.removeEventListener("keydown", h);
    }, []);

    const markRight = () => setRound((r) => (r ? { ...r, status: "right", firstTry: r.firstTry + (r.status === "asking" ? 1 : 0) } : r));
    const markWrong = () => setRound((r) => (r && r.status === "asking" ? { ...r, status: "again" } : r));

    const toggles = (
        <div className="flex flex-wrap gap-2 text-base font-bold">
            <button type="button" aria-pressed={progress.sound} onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} className="min-h-12 rounded-full border-2 border-border bg-card px-4 hover:bg-accent">
                {progress.sound ? "🔊 Sounds on" : "🔇 Sounds off"}
            </button>
            {canSpeak && (
                <button type="button" aria-pressed={progress.voice} onClick={() => setProgress((p) => ({ ...p, voice: !p.voice }))} className="min-h-12 rounded-full border-2 border-border bg-card px-4 hover:bg-accent">
                    {progress.voice ? "🗣 Voice on" : "🗣 Voice off"}
                </button>
            )}
        </div>
    );

    // ---------- playing ----------
    if (round) {
        const level = LEVELS[round.levelIdx];
        const world = WORLDS[level.world];
        const meeting = round.meet >= 0;
        const q = round.questions[round.index];
        const props = { audio, trickyKnown: trickyAt(round.levelIdx), onRight: markRight, onWrong: markWrong };
        return (
            <div className="mx-auto w-full max-w-3xl flex-1 px-3 py-4 sm:px-6">
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setRound(null)} className="min-h-12 rounded-full border-2 border-border bg-card px-4 text-base font-bold hover:bg-accent">
                        ← Map
                    </button>
                    <div className="ml-auto">{toggles}</div>
                </div>
                <div className="mt-3 flex items-center gap-3">
                    <span aria-hidden="true" className="text-5xl">
                        {world.friend}
                    </span>
                    <div className="min-w-0 flex-1">
                        <h1 className="truncate text-xl font-extrabold sm:text-2xl">
                            {KIND_ICON[level.kind]} {level.title}
                        </h1>
                        {!meeting && (
                            <div className="mt-1 flex gap-1.5" aria-label={`Question ${round.index + 1} of ${round.questions.length}`}>
                                {round.questions.map((_, i) => (
                                    <span key={i} className={`h-3 flex-1 rounded-full ${i < round.index || (i === round.index && round.status === "right") ? "bg-green-500" : i === round.index ? "bg-indigo-400" : "bg-slate-200"}`} />
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="mt-4">
                    {meeting ? (
                        <MeetCard key={(level.teach ?? [])[round.meet]} g={(level.teach ?? [])[round.meet]} audio={audio} />
                    ) : (
                        <div key={`${round.levelIdx}-${round.index}`}>
                            {q.kind === "letter" && <LetterView q={q} {...props} />}
                            {q.kind === "picture" && <PictureView q={q} {...props} />}
                            {q.kind === "blend" && <BlendView q={q} {...props} />}
                            {q.kind === "build" && <BuildView q={q} {...props} />}
                            {q.kind === "tricky" && <TrickyView q={q} {...props} />}
                            {q.kind === "sentence" && <SentenceView q={q} {...props} />}
                        </div>
                    )}
                </div>

                {(meeting || round.status === "right") && (
                    <div className="mt-5 flex flex-col items-center gap-2">
                        {!meeting && <p className="text-2xl font-extrabold text-green-600">⭐ {CHEERS[round.index % CHEERS.length]}</p>}
                        <button type="button" onClick={advance} className="btn-chunky btn-chunky-primary min-h-20 w-full max-w-sm text-3xl" autoFocus>
                            {meeting ? ((level.teach ?? []).length === round.meet + 1 ? "Let's play ➜" : "Next sound ➜") : "Next ➜"}
                        </button>
                    </div>
                )}
                {!meeting && round.status === "again" && <p className="mt-4 text-center text-xl font-bold text-amber-600">Try again! You can do it.</p>}
            </div>
        );
    }

    // ---------- finished a level ----------
    if (result) {
        const level = LEVELS[result.levelIdx];
        const hasNext = result.levelIdx + 1 < LEVELS.length;
        return (
            <div className="mx-auto w-full max-w-xl flex-1 px-4 py-10 text-center">
                <div aria-hidden="true" className="animate-float text-8xl">
                    {WORLDS[level.world].friend}
                </div>
                <h1 className="mt-3 text-4xl font-extrabold">Well done!</h1>
                <p className="mt-2 text-6xl" aria-label={`${result.stars} stars`}>
                    {"⭐".repeat(result.stars)}
                    <span className="opacity-25">{"⭐".repeat(3 - result.stars)}</span>
                </p>
                <p className="mt-2 text-xl font-semibold text-muted-foreground">
                    {result.right} of {result.total} right the first time.
                </p>
                <div className="mt-6 flex flex-col gap-3">
                    {hasNext && (
                        <button type="button" onClick={() => start(result.levelIdx + 1)} className="btn-chunky btn-chunky-primary min-h-20 text-3xl">
                            Next game ➜
                        </button>
                    )}
                    <button type="button" onClick={() => start(result.levelIdx)} className="btn-chunky btn-chunky-sunny min-h-16 text-2xl">
                        🔁 Play again
                    </button>
                    <button type="button" onClick={() => setResult(null)} className="min-h-14 rounded-full border-2 border-border bg-card px-4 text-xl font-bold hover:bg-accent">
                        🗺️ Back to the map
                    </button>
                </div>
            </div>
        );
    }

    // ---------- the map ----------
    return (
        <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="min-h-12 text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <div className="ml-auto">{toggles}</div>
            </div>
            <div className="mt-4 flex items-center gap-4">
                <span aria-hidden="true" className="animate-float text-7xl">
                    🐥
                </span>
                <div>
                    <h1 className="text-4xl font-extrabold">Phonics Friends</h1>
                    <p className="text-lg text-muted-foreground">Learn the sounds of letters and read your first words.</p>
                    <p className="mt-1 font-bold">⭐ {totalStars} stars</p>
                </div>
            </div>

            <button type="button" onClick={() => start(nextLevel)} className="btn-chunky btn-chunky-primary mt-5 min-h-20 w-full text-3xl">
                {allDone ? "🌟 Play again from the start" : totalStars === 0 ? "▶ Start playing" : "▶ Keep playing"}
            </button>

            <p className="mt-4 rounded-2xl bg-indigo-50 px-4 py-3 text-base text-indigo-900">
                <strong>For grown-ups:</strong> the voice in your browser says words and letter <em>names</em>, not the pure sounds. So this game speaks whole words only (&ldquo;s as in sun&rdquo;). Please say the pure sounds yourself, for example a short &ldquo;sss&rdquo; and not &ldquo;ess&rdquo;.
                {!canSpeak && " This browser has no voice, so the game uses pictures and letters only."}
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4" style={{ ["--card-edge" as string]: w.color }}>
                        <h2 className="flex items-center gap-2 text-xl font-extrabold">
                            <span aria-hidden="true" className="text-3xl">
                                {w.friend}
                            </span>
                            {w.title}
                        </h2>
                        <div className="mt-3 grid grid-cols-1 gap-2">
                            {LEVELS.map((l, li) => ({ l, li }))
                                .filter(({ l }) => l.world === wi)
                                .map(({ l, li }) => (
                                    <LevelButton key={l.id} level={l} number={li + 1} stars={progress.stars[l.id] ?? 0} next={li === nextLevel && !allDone} onPlay={() => start(li)} />
                                ))}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}

function LevelButton({ level, number, stars, next, onPlay }: { level: Level; number: number; stars: number; next: boolean; onPlay: () => void }) {
    return (
        <button
            type="button"
            onClick={onPlay}
            className={`flex min-h-16 items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left font-bold transition hover:bg-accent ${next ? "border-indigo-500 bg-indigo-50" : "border-border bg-card"}`}
        >
            <span aria-hidden="true" className="text-3xl">
                {KIND_ICON[level.kind]}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold uppercase text-muted-foreground">
                    {number}. {KIND_NAME[level.kind]}
                </span>
                <span className="block truncate text-lg">{level.title}</span>
            </span>
            <span aria-label={`${stars} stars`} className="whitespace-nowrap text-lg">
                {stars > 0 ? "⭐".repeat(stars) : next ? "👈" : ""}
            </span>
        </button>
    );
}

/** What to say when a new sound card appears: the keyword, never the bare sound. */
function shortKw(g: string): string {
    return GRAPHEME_BY_ID[g].kw;
}
