"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { factId } from "../times-tables/facts";
import { MASTERED_BOX, boxOf, emptyDeck, knownCount, type Deck } from "../times-tables/leitner";
import { LEVELS, WORLDS, starsFor, type Level, type Run } from "../times-tables/levels";
import { STICKERS, stickersEarned } from "../times-tables/rewards";
import { TABLE_ORDER } from "../times-tables/facts";
import { FactGrid, GRID_LEGEND } from "./times/FactGrid";
import { Play, type Sfx } from "./times/Play";

type Progress = { stars: Record<string, number>; deck: Deck; sound: boolean; calm: boolean };
type Result = { level: Level; stars: number; right: number; newStickers: number[] };

const SAVE_KEY = "times-tables-v1";
const EMPTY: Progress = { stars: {}, deck: emptyDeck(), sound: true, calm: true };

const NOTES: Record<Sfx, number[]> = { right: [523, 659], wrong: [294], win: [523, 659, 784, 1047], tap: [440] };

function loadDeck(raw: unknown): Deck {
    const d = emptyDeck();
    const src = raw as Partial<Deck> | undefined;
    if (!src || typeof src !== "object") return d;
    if (typeof src.tick === "number" && Number.isFinite(src.tick)) d.tick = src.tick;
    for (const [id, c] of Object.entries(src.cards ?? {})) {
        if (/^\d+x\d+$/.test(id) && c && typeof c.box === "number" && typeof c.due === "number" && c.box >= 1 && c.box <= 5) d.cards[id] = { box: Math.floor(c.box), due: c.due };
    }
    return d;
}

export default function TimesTables() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [play, setPlay] = useState<{ level: Level; seed: number } | null>(null);
    const [result, setResult] = useState<Result | null>(null);
    const [picked, setPicked] = useState<{ a: number; b: number } | null>(null);
    const audio = useRef<AudioContext | null>(null);
    const stickersBefore = useRef<number[]>([]);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as (Partial<Progress> & { deck?: unknown }) | null;
                if (s) setProgress({ stars: s.stars ?? {}, deck: loadDeck(s.deck), sound: s.sound ?? true, calm: s.calm ?? true });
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

    // Sound is made in code and only starts after a tap or click.
    const sfx = useCallback(
        (s: Sfx) => {
            if (!progress.sound) return;
            const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return;
            const ctx = (audio.current ??= new Ctx());
            void ctx.resume();
            NOTES[s].forEach((hz, i) => {
                const t0 = ctx.currentTime + i * 0.12;
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.type = "triangle";
                osc.frequency.value = hz;
                g.gain.setValueAtTime(0.0001, t0);
                g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
                osc.connect(g).connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.32);
            });
        },
        [progress.sound],
    );

    const start = (level: Level) => {
        stickersBefore.current = stickersEarned(progress.deck);
        setResult(null);
        setPlay({ level, seed: Date.now() % 2147483647 });
        sfx("tap");
    };

    const finish = (run: Run, deck: Deck) => {
        const stars = starsFor(run);
        const now = stickersEarned(deck);
        const newStickers = now.filter((t) => !stickersBefore.current.includes(t));
        setProgress((p) => ({ ...p, deck, stars: { ...p.stars, [run.level.id]: Math.max(p.stars[run.level.id] ?? 0, stars) } }));
        setResult({ level: run.level, stars, right: run.firstTry, newStickers });
        setPlay(null);
        sfx("win");
    };

    const shell = "min-h-full flex-1 bg-gradient-to-b from-[#ede9fe] via-[#fce7f3] to-[#fef9c3]";

    if (play) {
        return (
            <div className={shell}>
                <Play
                    key={`${play.level.id}-${play.seed}`}
                    level={play.level}
                    deck={progress.deck}
                    seed={play.seed}
                    calm={progress.calm}
                    sfx={sfx}
                    onDeck={(deck) => setProgress((p) => ({ ...p, deck }))}
                    onFinish={finish}
                    onBack={() => setPlay(null)}
                />
            </div>
        );
    }

    const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    const earned = stickersEarned(progress.deck);
    const known = knownCount(progress.deck);
    const nextLevel = LEVELS.find((l) => !(progress.stars[l.id] > 0));
    const idx = result ? LEVELS.findIndex((l) => l.id === result.level.id) : -1;
    const after = idx >= 0 ? LEVELS[idx + 1] : undefined;
    const pickedId = picked ? factId(picked.a, picked.b) : null;
    const toggle = "min-h-12 rounded-full bg-white px-4 text-base font-extrabold text-[#5b21b6] shadow touch-manipulation";

    return (
        <div className={shell}>
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-3 py-5 text-[#1e1b4b]">
                <header className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                        <Link href="/playground" className="text-sm font-bold text-[#7c3aed] hover:underline">
                            ← Playground
                        </Link>
                        <h1 className="text-3xl font-extrabold sm:text-4xl">✖️ Times Tables Fun</h1>
                        <p className="text-base font-semibold">See it, hop it, race it. Learn the tables 1 to 12 so they stick.</p>
                    </div>
                    <p className="rounded-full bg-white px-4 py-2 text-lg font-extrabold shadow">
                        ⭐ {totalStars} / {LEVELS.length * 3}
                    </p>
                    <button type="button" className={toggle} aria-pressed={progress.sound} onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))}>
                        {progress.sound ? "🔊 Sound on" : "🔇 Sound off"}
                    </button>
                    <button type="button" className={toggle} aria-pressed={progress.calm} onClick={() => setProgress((p) => ({ ...p, calm: !p.calm }))}>
                        {progress.calm ? "🌿 Calm mode" : "⚡ Speedy mode"}
                    </button>
                </header>

                {result && (
                    <section className="rounded-3xl border-4 border-[#facc15] bg-white p-5 text-center shadow-lg" aria-live="polite">
                        <h2 className="text-3xl font-extrabold">🎉 {result.level.title} done!</h2>
                        <p className="my-2 text-5xl" aria-label={`${result.stars} of 3 stars`}>
                            {"⭐".repeat(result.stars)}
                            <span className="opacity-25">{"⭐".repeat(3 - result.stars)}</span>
                        </p>
                        <p className="text-lg font-semibold">
                            {result.right} of {result.level.length} right the first time.{" "}
                            {result.stars === 3 ? "Perfect!" : "Facts you missed will come back soon, so they stick."}
                        </p>
                        {result.newStickers.length > 0 && (
                            <p className="mt-2 text-2xl font-extrabold text-[#7c3aed]">
                                New sticker: {result.newStickers.map((t) => `${STICKERS[t].icon} ${STICKERS[t].name}`).join(", ")}!
                            </p>
                        )}
                        <div className="mt-3 flex flex-wrap justify-center gap-3">
                            {after && (
                                <button type="button" onClick={() => start(after)} className="min-h-14 rounded-2xl border-b-4 border-[#15803d] bg-[#22c55e] px-6 text-xl font-extrabold text-white touch-manipulation">
                                    Next: {after.title} →
                                </button>
                            )}
                            <button type="button" onClick={() => start(result.level)} className="min-h-14 rounded-2xl border-b-4 border-[#1d4ed8] bg-[#3b82f6] px-6 text-xl font-extrabold text-white touch-manipulation">
                                Play again
                            </button>
                            <button type="button" onClick={() => setResult(null)} className="min-h-14 rounded-2xl border-b-4 border-[#cbd5e1] bg-[#f1f5f9] px-6 text-xl font-extrabold touch-manipulation">
                                Map
                            </button>
                        </div>
                    </section>
                )}

                <section className="rounded-3xl bg-white p-4 shadow">
                    <h2 className="text-xl font-extrabold">🏅 My stickers ({earned.length} / {TABLE_ORDER.length})</h2>
                    <p className="text-sm font-semibold text-[#5b21b6]">Know every fact of a table to win its sticker.</p>
                    <ul className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12">
                        {TABLE_ORDER.map((t) => {
                            const got = earned.includes(t);
                            return (
                                <li key={t} className={`flex flex-col items-center rounded-2xl border-2 p-1 text-center ${got ? "border-[#facc15] bg-[#fef9c3]" : "border-dashed border-[#cbd5e1] bg-[#f8fafc]"}`} title={got ? STICKERS[t].name : `Learn the ${t}s`}>
                                    <span className={`text-3xl ${got ? "" : "opacity-20 grayscale"}`}>{STICKERS[t].icon}</span>
                                    <span className="text-xs font-extrabold">{t}s</span>
                                </li>
                            );
                        })}
                    </ul>
                </section>

                <div className="grid gap-4 lg:grid-cols-2">
                    {WORLDS.map((w, wi) => (
                        <section key={w.title} className={`rounded-3xl bg-white p-4 shadow ${wi === WORLDS.length - 1 ? "lg:col-span-2" : ""}`}>
                            <h2 className="text-2xl font-extrabold">
                                {w.icon} {w.title}
                            </h2>
                            <p className="mb-2 text-sm font-semibold text-[#5b21b6]">{w.blurb}</p>
                            <div className={`grid gap-2 ${wi === WORLDS.length - 1 ? "sm:grid-cols-2" : ""}`}>
                                {LEVELS.filter((l) => l.world === wi).map((l) => {
                                    const s = progress.stars[l.id] ?? 0;
                                    return (
                                        <button
                                            key={l.id}
                                            type="button"
                                            onClick={() => start(l)}
                                            className={`flex min-h-14 items-center gap-2 rounded-2xl border-2 px-3 py-2 text-left text-lg font-bold touch-manipulation ${nextLevel?.id === l.id ? "border-[#7c3aed] bg-[#f5f3ff]" : "border-[#e2e8f0] bg-[#f8fafc]"}`}
                                        >
                                            <span className="flex-1">
                                                {l.kind === "learn" ? "👀 " : l.kind === "race" ? "🚗 " : l.kind === "missing" ? "❓ " : l.kind === "divide" ? "🍕 " : "🏁 "}
                                                {l.title}
                                            </span>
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
                </div>

                <section className="rounded-3xl bg-white p-4 shadow">
                    <h2 className="text-xl font-extrabold">🔲 Facts I know: {known} of 78</h2>
                    <p className="mb-2 text-sm font-semibold text-[#5b21b6]">A square turns green when you know that fact. 3 × 4 and 4 × 3 are the same fact, so they turn green together. Tap a square to see it.</p>
                    <div className="mx-auto max-w-xl">
                        <FactGrid deck={progress.deck} selected={pickedId} onSelect={(a, b) => setPicked({ a, b })} />
                    </div>
                    <p className="mt-2 min-h-8 text-center text-lg font-extrabold text-[#7c3aed]" aria-live="polite">
                        {picked ? `${picked.a} × ${picked.b} = ${picked.a * picked.b}   (${picked.b} × ${picked.a} = ${picked.a * picked.b})` : ""}
                        {picked && boxOf(progress.deck, factId(picked.a, picked.b)) >= MASTERED_BOX ? " ✅" : ""}
                    </p>
                    <ul className="mt-1 flex flex-wrap justify-center gap-3 text-xs font-bold">
                        {GRID_LEGEND.map((g) => (
                            <li key={g.label} className="flex items-center gap-1">
                                <span className={`inline-block h-4 w-4 rounded ${g.style}`} />
                                {g.label}
                            </li>
                        ))}
                    </ul>
                </section>
            </div>
        </div>
    );
}
