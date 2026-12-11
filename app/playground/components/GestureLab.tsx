"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LEVELS, WORLDS, starsFor, type Level } from "../gesture-lab/levels";
import type { Rule } from "../gesture-lab/rules";
import { BuildPlay, FactCard, HandedPlay, QuizPlay, RulePlay, SeqPlay, TapPlay } from "./gesture/PlayViews";
import LiveCamera, { type SavedRule } from "./gesture/LiveCamera";

type Saved = { stars: Record<string, number>; rules: Record<string, Rule> };
const SAVE_KEY = "gesture-lab-v1";
const EMPTY: Saved = { stars: {}, rules: {} };

/** After a level is solved: what was learned, what the world says, and a quick check */
function WinCard({ level, stars, onNext, last }: { level: Level; stars: number; onNext: () => void; last: boolean }) {
    const [picked, setPicked] = useState<number | null>(null);
    const quiz = level.kind === "quiz" ? null : level.check;
    return (
        <section className="card-pop flex flex-col gap-3 bg-[#dcfce7] p-4 dark:bg-[#14532d]">
            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(stars)}</p>
            <p className="leading-relaxed">💡 {level.learned}</p>
            {"fact" in level && <FactCard id={level.fact} />}
            {quiz && (
                <div className="rounded-xl bg-white/70 p-3 dark:bg-black/20">
                    <p className="font-bold">Quick check: {quiz.q}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        {quiz.options.map((o, i) => (
                            <button key={o} type="button" onClick={() => setPicked(i)} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${picked === i ? (i === quiz.answer ? "border-[#16a34a] bg-[#bbf7d0]" : "border-[#f87171] bg-[#fee2e2]") : "border-border bg-card hover:bg-accent"}`}>
                                {o}
                            </button>
                        ))}
                    </div>
                    {picked !== null && <p className="mt-2 text-sm">{picked === quiz.answer ? "✅ " : "❌ "}{quiz.why}</p>}
                </div>
            )}
            <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary">
                {last ? "Back to all levels" : "Next level →"}
            </button>
        </section>
    );
}

function Play({ level, last, onDone, onBack }: { level: Level; last: boolean; onDone: (stars: number, rule?: Rule) => void; onBack: () => void }) {
    const [mistakes, setMistakes] = useState(0);
    const [won, setWon] = useState<{ rule?: Rule } | null>(null);
    const hooks = { onMistake: () => setMistakes((m) => m + 1), onSolved: (rule?: Rule) => setWon({ rule }) };
    const stars = starsFor(mistakes);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {WORLDS[level.world].icon} Part {level.part}: {level.title}
                </p>
                <p className="ml-auto text-sm text-muted-foreground">
                    {mistakes} mistake{mistakes === 1 ? "" : "s"}
                </p>
            </div>
            {level.kind === "quiz" && <QuizPlay level={level} {...hooks} />}
            {level.kind === "build" && <BuildPlay level={level} {...hooks} />}
            {level.kind === "tap" && <TapPlay level={level} {...hooks} />}
            {level.kind === "handed" && <HandedPlay level={level} {...hooks} />}
            {level.kind === "rule" && <RulePlay level={level} {...hooks} />}
            {level.kind === "sequence" && <SeqPlay level={level} {...hooks} />}
            {won && <WinCard level={level} stars={stars} last={last} onNext={() => onDone(stars, won.rule)} />}
        </div>
    );
}

export default function GestureLab() {
    const [saved, setSaved] = useState<Saved>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [live, setLive] = useState(false);
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Saved>;
                setSaved({ stars: s.stars ?? {}, rules: s.rules ?? {} });
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    }, [saved, loaded]);

    const savedRules: SavedRule[] = LEVELS.filter((l) => saved.rules[l.id]).map((l) => ({ id: l.id, title: `${l.title} (level ${LEVELS.indexOf(l) + 1})`, rule: saved.rules[l.id] }));

    if (live) return <LiveCamera rules={savedRules} onClose={() => setLive(false)} />;

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                last={!next}
                onBack={() => setLevelId(null)}
                onDone={(stars, rule) => {
                    setSaved((s) => ({ stars: { ...s.stars, [level.id]: Math.max(s.stars[level.id] ?? 0, stars) }, rules: rule ? { ...s.rules, [level.id]: rule } : s.rules }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(saved.stars).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🤟 Gesture Lab</h1>
                    <p className="text-muted-foreground">Part A: what hands say around the world. Part B: teach a computer to read hands.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
            {(["A", "B"] as const).map((part) => (
                <div key={part} className="flex flex-col gap-3">
                    <h2 className="text-2xl font-extrabold">{part === "A" ? "Part A: Hands that talk" : "Part B: Teach a computer to read hands"}</h2>
                    {part === "B" && (
                        <p className="text-sm text-muted-foreground">
                            Hand trackers like MediaPipe find 21 points on a hand. You build rules on those points. All levels use recorded, made-up hands, so no camera is needed. The model of the hand here is simplified.
                        </p>
                    )}
                    <div className="grid gap-4 md:grid-cols-2">
                        {WORLDS.map((w, wi) =>
                            w.part !== part ? null : (
                                <section key={w.title} className="card-pop p-4">
                                    <h3 className="text-xl font-bold">
                                        {w.icon} {w.title}
                                    </h3>
                                    <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                                    <div className="flex flex-col gap-2">
                                        {LEVELS.filter((l) => l.world === wi).map((l) => {
                                            const s = saved.stars[l.id] ?? 0;
                                            return (
                                                <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                                    <span className="w-6 text-sm text-muted-foreground">{LEVELS.indexOf(l) + 1}</span>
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
                            ),
                        )}
                    </div>
                </div>
            ))}
            <section className="card-pop flex flex-col gap-2 p-4">
                <h2 className="text-xl font-extrabold">📷 Live camera (optional)</h2>
                <p className="text-sm leading-relaxed">Run the rules you built on your own hand. The camera starts only when you press its button. Your video never leaves this device. The hand model is downloaded from a CDN the first time.</p>
                <button type="button" onClick={() => setLive(true)} className="btn-chunky btn-chunky-primary self-start">
                    Open the live camera page ({savedRules.length} saved rule{savedRules.length === 1 ? "" : "s"})
                </button>
            </section>
        </div>
    );
}
