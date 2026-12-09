"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CURRENCIES } from "../money-manager/finance";
import { LEVELS, SAVINGS_NOTE, WORLDS, type Level, type Verdict } from "../money-manager/levels";
import LifeView from "./money/LifeView";
import { AskView, LabView, PickView } from "./money/Views";

type Progress = { stars: Record<string, number>; currency: string };
const SAVE_KEY = "money-manager-v1";
const KIND_LABEL: Record<Level["kind"], string> = { ask: "🧮 Work it out", pick: "🤔 Choose", lab: "🎛️ Lab", life: "📅 Live it" };

function Stars({ n }: { n: number }) {
    return (
        <span aria-label={`${n} of 3 stars`}>
            {"⭐".repeat(n)}
            <span className="opacity-30">{"⭐".repeat(3 - n)}</span>
        </span>
    );
}

function LevelScreen({ level, sym, next, onBack, onNext, onStars }: { level: Level; sym: string; next: Level | null; onBack: () => void; onNext: () => void; onStars: (stars: number) => void }) {
    const [tries, setTries] = useState(0);
    const [solved, setSolved] = useState<number | null>(null);
    const [hint, setHint] = useState(false);
    const world = WORLDS.find((w) => w.id === level.world)!;

    function onVerdict(v: Verdict) {
        const t = tries + 1;
        setTries(t);
        if (v.ok && solved === null) {
            const s = t <= 1 ? 3 : t <= 3 ? 2 : 1;
            setSolved(s);
            onStars(s);
        }
    }
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Levels
                </button>
                <p className="text-sm text-muted-foreground">
                    {world.icon} {world.title} · {KIND_LABEL[level.kind]}
                </p>
            </div>
            <section className="card-pop flex flex-col gap-2 p-4">
                <h2 className="text-2xl font-extrabold">{level.title}</h2>
                <p className="leading-relaxed">{level.story}</p>
                <p className="rounded-lg bg-[#3b82f6]/10 p-2 font-semibold">🎯 {level.goal}</p>
                <div>
                    <button type="button" onClick={() => setHint(!hint)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        💡 {hint ? "Hide hint" : "Hint"}
                    </button>
                    {hint && <p className="mt-2 text-sm">{level.hint}</p>}
                </div>
            </section>
            {level.kind === "ask" && <AskView level={level} sym={sym} onVerdict={onVerdict} />}
            {level.kind === "pick" && <PickView level={level} onVerdict={onVerdict} />}
            {level.kind === "lab" && <LabView level={level} sym={sym} onVerdict={onVerdict} />}
            {level.kind === "life" && <LifeView level={level} sym={sym} onVerdict={onVerdict} />}
            {solved !== null && (
                <section className="card-pop flex flex-col gap-2 p-4" aria-live="polite">
                    <p className="text-lg font-bold">
                        Level done! <Stars n={solved} />
                    </p>
                    <p className="leading-relaxed">
                        <b>What you learned:</b> {level.learned}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {next && (
                            <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary">
                                Next level →
                            </button>
                        )}
                        <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            All levels
                        </button>
                    </div>
                </section>
            )}
            <p className="text-xs text-muted-foreground">{SAVINGS_NOTE}</p>
        </div>
    );
}

export default function MoneyManager() {
    const [progress, setProgress] = useState<Progress>({ stars: {}, currency: "$" });
    const [loaded, setLoaded] = useState(false);
    const [current, setCurrent] = useState<string | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Progress>;
                setProgress({ stars: raw.stars ?? {}, currency: (CURRENCIES as readonly string[]).includes(raw.currency ?? "") ? raw.currency! : "$" });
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

    const sym = progress.currency;
    const idx = LEVELS.findIndex((l) => l.id === current);
    if (idx >= 0) {
        const level = LEVELS[idx];
        return (
            <LevelScreen
                key={level.id}
                level={level}
                sym={sym}
                next={LEVELS[idx + 1] ?? null}
                onBack={() => setCurrent(null)}
                onNext={() => setCurrent(LEVELS[idx + 1]?.id ?? null)}
                onStars={(s) => setProgress((p) => ({ ...p, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, s) } }))}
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
                    <h1 className="text-3xl font-extrabold">💰 Money Manager</h1>
                    <p className="text-muted-foreground">Live your first years of adult life, month by month. Budget, save, pay off debt and invest, with the maths shown.</p>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold">
                        Currency symbol
                        <select value={sym} onChange={(e) => setProgress((p) => ({ ...p, currency: e.target.value }))} className="rounded bg-background px-1" aria-label="Currency symbol (display only)">
                            {CURRENCIES.map((c) => (
                                <option key={c} value={c}>
                                    {c}
                                </option>
                            ))}
                        </select>
                    </label>
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <p className="rounded-xl border-2 border-[#f59e0b] bg-[#f59e0b]/10 p-3 text-sm">
                <b>Educational, not financial advice.</b> Tax here is one flat, made-up rate. Rates, prices and market returns are examples or simulated. Past performance does not tell you what will happen. The currency symbol changes the display only. Rules of thumb like 50/30/20 and the 4% rule are starting points, not promises.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w) => (
                    <section key={w.id} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === w.id).map((l) => {
                                const s = progress.stars[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setCurrent(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">
                                            {l.title}
                                            <span className="block text-xs font-normal text-muted-foreground">{KIND_LABEL[l.kind]}</span>
                                        </span>
                                        <Stars n={s} />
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
