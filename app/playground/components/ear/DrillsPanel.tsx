"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { DRILLS, DRILL_KINDS, itemLabel, type DrillKind } from "../../ear-trainer/drills";
import type { Progress } from "../../ear-trainer/progress";
import { weakItems } from "../../ear-trainer/srs";
import { DrillRunner } from "./DrillRunner";
import type { Sound } from "./useEar";

type Props = {
    sound: Sound;
    progress: Progress;
    setProgress: Dispatch<SetStateAction<Progress>>;
};

const starText = (n: number) => `${"⭐".repeat(n)}${"☆".repeat(3 - n)}`;

export function DrillsPanel({ sound, progress, setProgress }: Props) {
    const [kind, setKind] = useState<DrillKind>("interval");
    const [levelId, setLevelId] = useState<string | null>(null);
    const drill = DRILLS[kind];
    const unlocked = (k: DrillKind, i: number) => i === 0 || (progress.drills[`${k}:${DRILLS[k].levels[i - 1].id}`] ?? 0) >= 1;
    const weak = weakItems(progress.stats, 6).map((w) => {
        const [k, item] = [w.key.slice(0, w.key.indexOf(":")) as DrillKind, w.key.slice(w.key.indexOf(":") + 1)];
        return { ...w, text: DRILLS[k] ? `${DRILLS[k].icon} ${itemLabel(k, item)}` : w.key };
    });

    return (
        <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <aside aria-label="Drills" className="space-y-2">
                {DRILL_KINDS.map((k) => {
                    const [r, t] = progress.totals[k] ?? [0, 0];
                    return (
                        <button
                            key={k}
                            type="button"
                            onClick={() => {
                                setKind(k);
                                setLevelId(null);
                            }}
                            aria-current={k === kind ? "true" : undefined}
                            className={`flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left ${k === kind ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-accent"}`}
                        >
                            <span className="text-2xl" aria-hidden="true">
                                {DRILLS[k].icon}
                            </span>
                            <span className="min-w-0">
                                <span className="block font-bold">{DRILLS[k].title}</span>
                                <span className="block text-xs text-muted-foreground">{t ? `${r} of ${t} right (${Math.round((r / t) * 100)}%)` : "Not tried yet"}</span>
                            </span>
                        </button>
                    );
                })}
                {weak.length > 0 && (
                    <div className="rounded-2xl border-2 border-border bg-card p-3">
                        <h3 className="text-sm font-bold">🎯 Practise these</h3>
                        <ul className="mt-1 space-y-1 text-sm">
                            {weak.map((w) => (
                                <li key={w.key}>
                                    {w.text} <span className="text-muted-foreground">({w.wrong} missed)</span>
                                </li>
                            ))}
                        </ul>
                        <p className="mt-1 text-xs text-muted-foreground">Missed items come back sooner in every drill.</p>
                    </div>
                )}
            </aside>

            <section className="rounded-3xl border-2 border-border bg-card p-4 sm:p-6" aria-label={drill.title}>
                <h2 className="text-2xl font-bold">
                    <span aria-hidden="true">{drill.icon}</span> {drill.title}
                </h2>
                <p className="mt-1 text-base text-muted-foreground">{drill.blurb}</p>
                <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Levels">
                    {drill.levels.map((l, i) => {
                        const open = unlocked(kind, i);
                        const s = progress.drills[`${kind}:${l.id}`] ?? 0;
                        return (
                            <button
                                key={l.id}
                                type="button"
                                disabled={!open}
                                onClick={() => setLevelId(l.id)}
                                aria-pressed={levelId === l.id}
                                title={open ? l.blurb : "Get a star on the level before this one"}
                                className={`rounded-2xl border-2 px-3 py-2 text-left text-sm font-semibold ${levelId === l.id ? "border-primary bg-primary text-primary-foreground" : open ? "border-border bg-card hover:bg-accent" : "border-border bg-muted opacity-60"}`}
                            >
                                {open ? `Level ${i + 1}` : "🔒"} · {l.title}
                                <span className="block text-xs font-normal">{open ? (s ? starText(s) : "no stars yet") : "locked"}</span>
                            </button>
                        );
                    })}
                </div>
                <div className="mt-5 border-t-2 border-border pt-4">
                    {levelId ? (
                        <DrillRunner key={`${kind}:${levelId}`} kind={kind} levelId={levelId} sound={sound} progress={progress} setProgress={setProgress} />
                    ) : (
                        <p className="text-base text-muted-foreground">Pick a level to begin. Every 10 questions you can earn up to 3 stars. 7 right is one star, 9 right is two, 10 right is three.</p>
                    )}
                </div>
            </section>
        </div>
    );
}
