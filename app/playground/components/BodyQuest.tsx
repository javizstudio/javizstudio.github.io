"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { solved, startState, starsFor, wrongCount, type PlayState } from "../body-quest/engine";
import { LEVELS, WORLDS, type Level } from "../body-quest/levels";
import { isMuted, loadMuted, setMuted, sfx, unlock } from "../body-quest/sound";
import { ActivityPlay, BqStyles, BreathPlay, ChoicesPlay, ExercisePlay, JointPlay, JourneyPlay, MusclePlay, PulsePlay, ReactionPlay } from "./body/Interactive";
import Placement from "./body/Placement";
import { LoopScene } from "./body/Scenes";

type Progress = Record<string, number>;
const SAVE_KEY = "body-quest-v1";

function SoundToggle({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
    return (
        <button type="button" onClick={onToggle} aria-pressed={!muted} aria-label={muted ? "Sound is off. Turn it on" : "Sound is on. Turn it off"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg font-semibold hover:bg-accent">
            {muted ? "🔇" : "🔊"}
        </button>
    );
}

/** A short line that helps without giving the answer away. */
function nudge(level: Level, s: PlayState): string {
    switch (level.kind) {
        case "assign": {
            const s2 = s as { placed: Record<string, string> };
            const left = level.items.length - Object.keys(s2.placed).length;
            if (left > 0) return `Place all the items first. ${left} still waiting.`;
            const bad = wrongCount(level, s2.placed);
            return bad === 1 ? "One item is in the wrong place. It has a red edge." : `${bad} items are in the wrong place. They have a red edge.`;
        }
        case "choices": {
            const p = (s as { picks: (number | null)[] }).picks;
            const open = p.filter((x) => x === null).length;
            return open ? `Answer every question first. ${open} left.` : "Some answers are not right yet. Read again and change them.";
        }
        case "joint": {
            const j = s as { reached: Record<string, number>; answer: number | null };
            const short = level.goals.some((g) => (j.reached[g.axis] ?? 0) < g.reach);
            return short ? "Move the sliders further to try the joint out." : "Look at how the joint moved. Then think again about its type.";
        }
        case "muscle": {
            const m = s as { angle: number; answer: string | null };
            const moved = level.dir === "bend" ? m.angle <= level.goal : m.angle >= level.goal;
            return !moved ? `Move the arm ${level.dir === "bend" ? "further to bend it" : "further to straighten it"}.` : "Watch which muscle gets fatter as you move. That one is working.";
        }
        case "breath":
            return level.dir === "in" ? "Move the diaphragm further down." : "Move the diaphragm further up.";
        case "exercise":
            return "Take 3 slow breaths. Each breath in and out should last about 4 seconds.";
        case "pulse":
            return "Tap 8 times, at a steady speed, in time with the heart.";
        case "activity":
            return "Pick a different activity and watch the heart.";
        case "reaction":
            return `Beat ${level.goalMs} ms. Press the box and wait for green.`;
        case "journey":
            return "Keep answering to move the sandwich on.";
    }
}

function Play({ level, muted, onToggleSound, onDone, onBack, hasNext }: { level: Level; muted: boolean; onToggleSound: () => void; onDone: (stars: number) => void; onBack: () => void; hasNext: boolean }) {
    const [state, setState] = useState<PlayState>(() => startState(level));
    const [wrong, setWrong] = useState(0);
    const [won, setWon] = useState(false);
    const [msg, setMsg] = useState("");
    const [flagged, setFlagged] = useState<string[]>([]);
    const [showHint, setShowHint] = useState(false);

    const finish = () => {
        setWon(true);
        setMsg("");
        setFlagged([]);
        sfx.chime();
    };
    const update = (next: PlayState) => {
        setState(next);
        setMsg("");
        setFlagged([]);
        if (level.kind === "journey" && solved(level, next)) finish();
    };
    const check = () => {
        unlock();
        if (solved(level, state)) return finish();
        sfx.nope();
        setWrong((n) => n + 1);
        setMsg(nudge(level, state));
        if (level.kind === "assign" && state.kind === "assign") setFlagged(level.items.filter((i) => state.placed[i.id] !== undefined && state.placed[i.id] !== level.answer[i.id]).map((i) => i.id));
    };

    let body: React.ReactNode = null;
    if (level.kind === "assign" && state.kind === "assign") body = <Placement level={level} placed={state.placed} setPlaced={(placed) => update({ kind: "assign", placed })} locked={won} flagged={flagged} />;
    if (level.kind === "choices" && state.kind === "choices") body = <ChoicesPlay level={level} picks={state.picks} setPicks={(picks) => update({ kind: "choices", picks })} locked={won} />;
    if (level.kind === "journey" && state.kind === "journey")
        body = <JourneyPlay level={level} stop={state.stop} setStop={(stop) => update({ kind: "journey", stop })} onWrong={() => setWrong((n) => n + 1)} locked={won} />;
    if (level.kind === "joint" && state.kind === "joint") body = <JointPlay level={level} reached={state.reached} answer={state.answer} setState={(reached, answer) => update({ kind: "joint", reached, answer })} locked={won} />;
    if (level.kind === "muscle" && state.kind === "muscle") body = <MusclePlay level={level} angle={state.angle} answer={state.answer} setState={(angle, answer) => update({ kind: "muscle", angle, answer })} locked={won} />;
    if (level.kind === "breath" && state.kind === "breath") body = <BreathPlay level={level} d={state.d} setD={(d) => update({ kind: "breath", d })} locked={won} />;
    if (level.kind === "exercise" && state.kind === "exercise") body = <ExercisePlay level={level} events={state.events} setEvents={(events) => update({ kind: "exercise", events })} locked={won} />;
    if (level.kind === "pulse" && state.kind === "pulse") body = <PulsePlay level={level} taps={state.taps} setTaps={(taps) => update({ kind: "pulse", taps })} locked={won} />;
    if (level.kind === "activity" && state.kind === "activity") body = <ActivityPlay level={level} activity={state.activity} setActivity={(activity) => update({ kind: "activity", activity })} locked={won} />;
    if (level.kind === "reaction" && state.kind === "reaction") body = <ReactionPlay level={level} ms={state.ms} setMs={(ms) => update({ kind: "reaction", ms })} locked={won} />;

    const stars = starsFor(wrong);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <BqStyles />
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="flex-1 font-bold">
                    {WORLDS[level.world].icon} {level.title}
                </p>
                <SoundToggle muted={muted} onToggle={onToggleSound} />
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
                <div>
                    {body}
                    {level.id === "blood-loop" && won && (
                        <svg viewBox="0 0 300 230" className="mx-auto mt-3 w-full max-w-md rounded-3xl border-4 border-[#1e293b] bg-[#f0f9ff]" role="img" aria-label="Blood going round the body">
                            <LoopScene />
                        </svg>
                    )}
                </div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                        <button type="button" onClick={() => setShowHint((v) => !v)} className="mt-2 text-sm font-bold text-primary hover:underline">
                            {showHint ? "Hide hint" : "💡 Need a hint?"}
                        </button>
                        {showHint && <p className="mt-1 text-sm text-muted-foreground">{level.hint}</p>}
                    </section>
                    {!won && level.kind !== "journey" && (
                        <section className="card-pop flex flex-col gap-2 p-4">
                            <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                                ✅ Check
                            </button>
                            {msg && (
                                <p className="text-sm font-semibold text-[#b45309]" role="status">
                                    Not yet! {msg}
                                </p>
                            )}
                        </section>
                    )}
                    {!won && level.kind === "journey" && msg === "" && wrong > 0 && <p className="text-sm font-semibold text-[#b45309]">Mistakes so far: {wrong}</p>}
                    {won && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4 text-[#14532d]" role="status">
                            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(stars)}</p>
                            <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                            <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                {hasNext ? "Next →" : "Back to the map"}
                            </button>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

export default function BodyQuest() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [muted, setMutedState] = useState(false);
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
            } catch {
                /* ignore broken saves */
            }
            setMutedState(loadMuted());
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    const toggleSound = () => {
        unlock();
        const next = !isMuted();
        setMuted(next);
        setMutedState(next);
        if (!next) sfx.chime();
    };

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                muted={muted}
                onToggleSound={toggleSound}
                hasNext={!!next}
                onBack={() => setLevelId(null)}
                onDone={(stars) => {
                    setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🫀 Body Quest</h1>
                    <p className="text-muted-foreground">Build a skeleton, follow the blood, breathe and chew your way round the human body.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <SoundToggle muted={muted} onToggle={toggleSound} />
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
                            {LEVELS.filter((l) => l.world === wi).map((l) => {
                                const s = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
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
            <p className="text-center text-xs text-muted-foreground">Body Quest teaches simple facts and general healthy habits. It is not medical advice. Ask a grown-up or a doctor about your own health.</p>
        </div>
    );
}
