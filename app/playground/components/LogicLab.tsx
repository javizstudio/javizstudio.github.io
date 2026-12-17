"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LEVELS, WORLDS, buildLevel, starsFor, type Built, type Level } from "../logic-lab/levels";
import { sfx } from "../logic-lab/sound";
import GridBoard from "./logic/GridBoard";
import LightsBoard from "./logic/LightsBoard";
import MazeBoard from "./logic/MazeBoard";
import NonogramBoard from "./logic/NonogramBoard";
import SequenceBoard from "./logic/SequenceBoard";
import { pill } from "./logic/shared";
import SudokuBoard from "./logic/SudokuBoard";

type Progress = { stars: Record<string, number>; sound: boolean; pictures: boolean };
type Play = { level: Level; seed: number; built: Built; run: number; result: { stars: number; hints: number } | null };

const SAVE_KEY = "logic-lab-v1";
const EMPTY: Progress = { stars: {}, sound: true, pictures: true };
const KIND_ICON: Record<Level["spec"]["kind"], string> = { sudoku: "🔢", nonogram: "🖼️", maze: "🌀", grid: "🕵️", sequence: "🔮", lights: "💡" };

export default function LogicLab() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [play, setPlay] = useState<Play | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (saved) setProgress({ ...EMPTY, ...saved, stars: { ...(saved.stars ?? {}) } });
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

    const totalStars = LEVELS.reduce((sum, l) => sum + (progress.stars[l.id] ?? 0), 0);

    function start(level: Level, seed: number = level.seed) {
        try {
            setError("");
            setPlay((old) => ({ level, seed, built: buildLevel(level, seed), run: (old?.run ?? 0) + 1, result: null }));
            sfx.click(progress.sound);
        } catch {
            setError("Sorry, that puzzle could not be made. Please try another one.");
        }
    }

    const fresh = (level: Level) => start(level, Math.floor(Math.random() * 2 ** 31));

    function solved(hints: number) {
        if (!play || play.result) return;
        const stars = starsFor(hints);
        const id = play.level.id;
        setProgress((pr) => ({ ...pr, stars: { ...pr.stars, [id]: Math.max(pr.stars[id] ?? 0, stars) } }));
        setPlay({ ...play, result: { stars, hints } });
    }

    // ---------- playing a level ----------
    if (play) {
        const { level, built } = play;
        const world = WORLDS[level.world];
        const idx = LEVELS.indexOf(level);
        const nextLevel = LEVELS[idx + 1];
        const common = { sound: progress.sound, onSolved: solved };
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setPlay(null)} className={pill}>
                        ← Map
                    </button>
                    <p className="font-extrabold">
                        {world.icon} {level.title}
                    </p>
                    <div className="ml-auto flex gap-2">
                        {built.kind === "sudoku" && (
                            <button type="button" onClick={() => setProgress((p) => ({ ...p, pictures: !p.pictures }))} aria-pressed={progress.pictures} className={pill}>
                                {progress.pictures ? "🖼️ Pictures" : "🔢 Numbers"}
                            </button>
                        )}
                        <button type="button" onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} aria-pressed={progress.sound} aria-label={progress.sound ? "Sound is on. Tap to mute." : "Sound is off. Tap to turn on."} className={pill}>
                            {progress.sound ? "🔊" : "🔇"}
                        </button>
                    </div>
                </div>
                <section className="card-pop flex flex-col items-center gap-3 p-3 sm:p-5" style={{ borderColor: world.colour }}>
                    <p className="w-full text-center text-base">{level.intro}</p>
                    <div key={play.run} className="flex w-full flex-col items-center">
                        {built.kind === "sudoku" && <SudokuBoard puzzle={built.puzzle} pictures={progress.pictures} {...common} />}
                        {built.kind === "nonogram" && <NonogramBoard puzzle={built.puzzle} {...common} />}
                        {built.kind === "maze" && <MazeBoard puzzle={built.puzzle} {...common} />}
                        {built.kind === "grid" && <GridBoard puzzle={built.puzzle} {...common} />}
                        {built.kind === "sequence" && <SequenceBoard puzzle={built.puzzles} {...common} />}
                        {built.kind === "lights" && <LightsBoard puzzle={built.puzzle} {...common} />}
                    </div>
                </section>
                {play.result && (
                    <section className="card-pop flex flex-col items-center gap-3 border-[#22c55e] p-4 text-center" aria-live="polite">
                        <p className="text-3xl" aria-label={`${play.result.stars} of 3 stars`}>
                            {"⭐".repeat(play.result.stars)}
                            <span className="opacity-25">{"⭐".repeat(3 - play.result.stars)}</span>
                        </p>
                        <p className="text-xl font-extrabold">Solved!</p>
                        <p className="text-sm text-muted-foreground">{play.result.hints === 0 ? "No hints needed. Great thinking!" : `You used ${play.result.hints} hint${play.result.hints === 1 ? "" : "s"} or mistake${play.result.hints === 1 ? "" : "s"}. Try for no hints next time.`}</p>
                        <div className="flex flex-wrap justify-center gap-2">
                            {nextLevel && (
                                <button type="button" onClick={() => start(nextLevel)} className={`${pill} !border-[#16a34a] !bg-[#16a34a] !text-white hover:!bg-[#15803d]`}>
                                    Next level →
                                </button>
                            )}
                            <button type="button" onClick={() => fresh(level)} className={pill}>
                                🎲 New puzzle like this
                            </button>
                            <button type="button" onClick={() => setPlay(null)} className={pill}>
                                🗺️ Map
                            </button>
                        </div>
                    </section>
                )}
                {!play.result && (
                    <div className="flex justify-center">
                        <button type="button" onClick={() => fresh(level)} className="text-sm font-semibold text-primary hover:underline">
                            🎲 Try a different puzzle of this kind
                        </button>
                    </div>
                )}
                {error && <p className="text-center text-sm font-semibold text-[#b91c1c]">{error}</p>}
            </div>
        );
    }

    // ---------- the map ----------
    return (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-3 py-5">
            <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                ← Back to the playground
            </Link>
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <h1 className="text-3xl font-extrabold">🧩 Logic Lab</h1>
                    <p className="text-muted-foreground">Sudoku, picture puzzles, mazes, detective clues and more. Think it through!</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold" aria-label={`${totalStars} of ${LEVELS.length * 3} stars`}>
                    ⭐ {totalStars} / {LEVELS.length * 3}
                </p>
                <button type="button" onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} aria-pressed={progress.sound} aria-label={progress.sound ? "Sound is on. Tap to mute." : "Sound is off. Tap to turn on."} className={pill}>
                    {progress.sound ? "🔊 Sound on" : "🔇 Sound off"}
                </button>
            </header>
            {error && <p className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
            {WORLDS.map((w) => (
                <section key={w.id} className="rounded-3xl border-4 border-[#1e293b] bg-card p-4" style={{ borderTopColor: w.colour, borderTopWidth: 12 }}>
                    <h2 className="text-xl font-extrabold">
                        {w.icon} {w.title}
                    </h2>
                    <p className="mb-3 text-sm text-muted-foreground">{w.blurb}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {LEVELS.filter((l) => l.world === w.id).map((l) => {
                            const s = progress.stars[l.id] ?? 0;
                            return (
                                <button key={l.id} type="button" onClick={() => start(l)} className="flex items-center gap-3 rounded-2xl border-4 border-[#1e293b] bg-white px-4 py-3 text-left text-[#0f172a] transition hover:-translate-y-0.5">
                                    <span className="text-3xl" aria-hidden="true">
                                        {KIND_ICON[l.spec.kind]}
                                    </span>
                                    <span className="flex-1 font-bold">{l.title}</span>
                                    <span aria-label={`${s} of 3 stars`}>
                                        {"⭐".repeat(s)}
                                        <span className="opacity-25">{"⭐".repeat(3 - s)}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </section>
            ))}
            <p className="text-center text-sm text-muted-foreground">Stars: 3 for no hints, 2 for one or two, 1 for more. Your stars are saved on this device.</p>
        </div>
    );
}
