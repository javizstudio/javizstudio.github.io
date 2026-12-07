"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LEVEL_NAMES, ROUND, isNewBest, targetSeconds } from "../math-tricks/grade";
import { TRICKS, WORLDS, trickById } from "../math-tricks/tricks";
import type { Level, TrickDef } from "../math-tricks/util";
import { DemoView } from "./math-tricks/Demos";
import Drill, { type DrillResult } from "./math-tricks/Drill";
import { AreaPic, BinaryCardsSvg, BirthdayChart, HandsSvg, Sunflower } from "./math-tricks/Visuals";
import WorkedExample from "./math-tricks/WorkedExample";
import { GOLDEN_ANGLE_DEG } from "../math-tricks/magic";

type Progress = { stars: Record<string, number>; best: Record<string, number> };
type Tab = "learn" | "why" | "drill";
type Active = { trick: TrickDef; level: Level; seed: number; startMs: number };
type Finished = { trick: TrickDef; level: Level; result: DrillResult; newBest: boolean; firstStars: number };

const SAVE_KEY = "math-tricks-v1";
const EMPTY: Progress = { stars: {}, best: {} };
const LEVELS: Level[] = [1, 2, 3];
const key = (id: string, level: Level) => `${id}:${level}`;
const starText = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);

export default function MathTricks() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [openId, setOpenId] = useState<string | null>(null);
    const [tab, setTab] = useState<Tab>("learn");
    const [level, setLevel] = useState<Level>(1);
    const [active, setActive] = useState<Active | null>(null);
    const [finished, setFinished] = useState<Finished | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ stars: s.stars ?? {}, best: s.best ?? {} });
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

    const trick = openId ? trickById(openId) : undefined;
    const trickStars = (id: string) => Math.max(0, ...LEVELS.map((l) => progress.stars[key(id, l)] ?? 0));
    const totalStars = TRICKS.reduce((a, t) => a + LEVELS.reduce((b, l) => b + (progress.stars[key(t.id, l)] ?? 0), 0), 0);
    const maxStars = TRICKS.length * 9;

    function start(t: TrickDef, l: Level) {
        const now = Date.now();
        setFinished(null);
        setLevel(l);
        setActive({ trick: t, level: l, seed: now % 2147483647, startMs: now });
    }
    function finish(r: DrillResult) {
        if (!active) return;
        const { trick: t, level: l } = active;
        const k = key(t.id, l);
        const firstStars = progress.stars[k] ?? 0;
        const newBest = r.correct >= 9 && isNewBest(progress.best[k], r.seconds);
        setProgress((p) => ({
            stars: { ...p.stars, [k]: Math.max(p.stars[k] ?? 0, r.stars) },
            best: newBest ? { ...p.best, [k]: r.seconds } : p.best,
        }));
        setActive(null);
        setFinished({ trick: t, level: l, result: r, newBest, firstStars });
    }

    const shell = "flex-1 bg-[#0f172a] px-4 py-6 text-[#e2e8f0] sm:px-6";

    // ---------- drill running ----------
    if (active) {
        return (
            <div className={shell}>
                <p className="mb-3 text-center text-sm text-[#94a3b8]">
                    {active.trick.icon} {active.trick.title} · {LEVEL_NAMES[active.level]}
                </p>
                <Drill key={active.seed} trick={active.trick} level={active.level} seed={active.seed} startMs={active.startMs} onFinish={finish} onExit={() => setActive(null)} />
            </div>
        );
    }

    // ---------- results ----------
    if (finished) {
        const { trick: t, level: l, result: r, newBest } = finished;
        const target = targetSeconds(t.pace, l);
        const nextLevel = l < 3 ? ((l + 1) as Level) : null;
        return (
            <div className={shell}>
                <div className="mx-auto max-w-xl text-center">
                    <p aria-hidden="true" className="text-7xl">
                        {r.stars === 3 ? "🏆" : r.stars > 0 ? "🎉" : "💪"}
                    </p>
                    <h1 className="mt-2 text-4xl font-extrabold text-white">{r.stars === 3 ? "Magic!" : r.stars > 0 ? "Nicely done!" : "Good try!"}</h1>
                    <p className="mt-2 text-5xl text-[#fbbf24]" aria-label={`${r.stars} of 3 stars`}>
                        {starText(r.stars)}
                    </p>
                    <p className="mt-3 text-lg">
                        {r.correct} of {ROUND} right in <b>{r.seconds}s</b>. Longest streak: {r.bestStreak}.
                    </p>
                    {newBest && <p className="mt-1 font-bold text-[#2dd4bf]">⚡ New best time!</p>}
                    <p className="mt-2 text-sm text-[#94a3b8]">
                        {r.stars < 3 ? `For 3 stars: at least 9 right in under ${target}s.` : "That is the top score for this level."}
                        {r.stars === 0 && " Get 7 right for a first star."}
                    </p>
                    <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                        <button type="button" onClick={() => start(t, l)} className="rounded-xl bg-[#7c3aed] px-5 py-3 text-lg font-bold text-white hover:bg-[#6d28d9]">
                            🔁 Again
                        </button>
                        {r.stars > 0 && nextLevel && (
                            <button type="button" onClick={() => start(t, nextLevel)} className="rounded-xl bg-[#0d9488] px-5 py-3 text-lg font-bold text-white hover:bg-[#0f766e]">
                                Try {LEVEL_NAMES[nextLevel]} →
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                setFinished(null);
                                setOpenId(t.id);
                                setTab("learn");
                            }}
                            className="rounded-xl border border-[#475569] px-5 py-3 text-lg font-semibold hover:bg-[#334155]"
                        >
                            Review the trick
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setFinished(null);
                                setOpenId(null);
                            }}
                            className="rounded-xl border border-[#475569] px-5 py-3 text-lg font-semibold hover:bg-[#334155]"
                        >
                            All tricks
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // ---------- one trick ----------
    if (trick) {
        const w = WORLDS.find((x) => x.id === trick.world)!;
        const tabs: [Tab, string][] = [
            ["learn", "1 · Learn"],
            ["why", "2 · Why it works"],
            ["drill", "3 · Drill"],
        ];
        return (
            <div className={shell}>
                <div className="mx-auto w-full max-w-3xl">
                    <button type="button" onClick={() => setOpenId(null)} className="text-base font-semibold text-[#a78bfa] hover:underline">
                        ← All tricks
                    </button>
                    <h1 className="mt-2 text-3xl font-extrabold text-white sm:text-4xl">
                        <span aria-hidden="true">{trick.icon}</span> {trick.title}
                    </h1>
                    <p className="text-lg" style={{ color: w.color }}>
                        {trick.tagline}
                    </p>
                    <div className="mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-[#1e293b] p-1" role="tablist">
                        {tabs.map(([id, label]) => (
                            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-xl px-2 py-2 text-sm font-bold sm:text-base ${tab === id ? "bg-[#7c3aed] text-white" : "text-[#cbd5e1] hover:bg-[#334155]"}`}>
                                {label}
                            </button>
                        ))}
                    </div>

                    <div className="mt-4 space-y-4">
                        {tab === "learn" && (
                            <>
                                <ol className="space-y-2 rounded-2xl border border-[#334155] bg-[#1e293b] p-4">
                                    {trick.rule.map((r, k) => (
                                        <li key={k} className="flex gap-3 text-lg">
                                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#7c3aed] text-sm font-bold text-white">{k + 1}</span>
                                            <span>{r}</span>
                                        </li>
                                    ))}
                                </ol>
                                <WorkedExample key={trick.id} trick={trick} />
                                {trick.demo && (
                                    <div>
                                        <h2 className="mb-2 text-xl font-bold text-white">Try it yourself</h2>
                                        <DemoView demo={trick.demo} />
                                    </div>
                                )}
                                <button type="button" onClick={() => setTab("why")} className="w-full rounded-xl bg-[#7c3aed] py-3 text-lg font-bold text-white hover:bg-[#6d28d9]">
                                    Why does it work? →
                                </button>
                            </>
                        )}
                        {tab === "why" && (
                            <>
                                <div className="space-y-3 rounded-2xl border border-[#334155] bg-[#1e293b] p-4">
                                    {trick.why.map((line, k) => (
                                        <p key={k} className="text-lg leading-relaxed">
                                            {line}
                                        </p>
                                    ))}
                                </div>
                                {trick.whyVisual && (
                                    <div className="flex justify-center rounded-2xl border border-[#334155] bg-[#1e293b] p-4">
                                        {trick.whyVisual === "area" && <AreaPic m={50} d={3} />}
                                        {trick.whyVisual === "hands" && <HandsSvg fold={7} />}
                                        {trick.whyVisual === "binary" && <BinaryCardsSvg n={45} />}
                                        {trick.whyVisual === "birthday" && <BirthdayChart dots={[]} marker={23} />}
                                        {trick.whyVisual === "sunflower" && <Sunflower count={220} angle={GOLDEN_ANGLE_DEG} />}
                                    </div>
                                )}
                                <button type="button" onClick={() => setTab("drill")} className="w-full rounded-xl bg-[#7c3aed] py-3 text-lg font-bold text-white hover:bg-[#6d28d9]">
                                    Ready to drill →
                                </button>
                            </>
                        )}
                        {tab === "drill" && (
                            <div className="rounded-2xl border border-[#334155] bg-[#1e293b] p-4">
                                <p className="mb-3 text-lg">Ten questions against the clock. Pick a level.</p>
                                <div className="grid gap-2 sm:grid-cols-3">
                                    {LEVELS.map((l) => {
                                        const k = key(trick.id, l);
                                        return (
                                            <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)} className={`rounded-xl border-2 p-3 text-left ${level === l ? "border-[#a78bfa] bg-[#312e81]" : "border-[#475569] bg-[#0f172a] hover:bg-[#334155]"}`}>
                                                <span className="block text-lg font-bold text-white">{LEVEL_NAMES[l]}</span>
                                                <span className="block text-xl text-[#fbbf24]">{starText(progress.stars[k] ?? 0)}</span>
                                                <span className="block text-sm text-[#94a3b8]">{progress.best[k] ? `Best: ${progress.best[k]}s` : "No time yet"}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                                <p className="mt-3 text-sm text-[#94a3b8]">
                                    1 star: 7 right. 2 stars: 9 right. 3 stars: 9 right in under {targetSeconds(trick.pace, level)}s. A wrong answer shows you the steps.
                                </p>
                                <button type="button" onClick={() => start(trick, level)} className="mt-4 w-full rounded-xl bg-[#7c3aed] py-4 text-xl font-extrabold text-white hover:bg-[#6d28d9]">
                                    ▶ Start
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // ---------- map of worlds ----------
    return (
        <div className={shell}>
            <div className="mx-auto w-full max-w-5xl">
                <Link href="/playground" className="text-base font-semibold text-[#a78bfa] hover:underline">
                    ← Playground
                </Link>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                    <div>
                        <h1 className="text-4xl font-extrabold text-white sm:text-5xl">🎩 Math Magic</h1>
                        <p className="mt-1 text-lg text-[#cbd5e1]">Mental-maths tricks and fun facts. Learn it, see why, then race the clock.</p>
                    </div>
                    <p className="rounded-full border border-[#475569] bg-[#1e293b] px-4 py-1 font-bold text-[#fbbf24]" aria-label={`${totalStars} of ${maxStars} stars`}>
                        ⭐ {totalStars} / {maxStars}
                    </p>
                </div>
                {WORLDS.map((w) => (
                    <section key={w.id} className="mt-8">
                        <h2 className="text-2xl font-bold" style={{ color: w.color }}>
                            <span aria-hidden="true">{w.icon}</span> {w.title}
                        </h2>
                        <p className="mb-3 text-[#94a3b8]">{w.blurb}</p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {TRICKS.filter((t) => t.world === w.id).map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => {
                                        setOpenId(t.id);
                                        setTab("learn");
                                        setLevel(1);
                                    }}
                                    className="rounded-2xl border-2 border-[#334155] bg-[#1e293b] p-4 text-left transition hover:-translate-y-0.5 hover:bg-[#273449]"
                                    style={{ borderTopColor: w.color }}
                                >
                                    <span className="flex items-start justify-between">
                                        <span className="text-3xl" aria-hidden="true">
                                            {t.icon}
                                        </span>
                                        <span className="text-lg text-[#fbbf24]" aria-label={`${trickStars(t.id)} of 3 stars`}>
                                            {starText(trickStars(t.id))}
                                        </span>
                                    </span>
                                    <span className="mt-1 block text-lg font-bold text-white">{t.title}</span>
                                    <span className="block text-sm text-[#cbd5e1]">{t.tagline}</span>
                                </button>
                            ))}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}
