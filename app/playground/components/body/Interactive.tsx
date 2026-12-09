"use client";

import { useEffect, useRef, useState } from "react";
import {
    ELBOW, HEART_ACTIVITIES, JOINTS, MUSCLE_OPTIONS, activityBpm, approachBpm, beatMs, jointClamp, jointReach, journeyStep, pulseScore, reactionRating, reactionResult,
    type BreathEvent,
} from "../../body-quest/engine";
import type { ActivityLevel, BreathLevel, ChoicesLevel, ExerciseLevel, JointLevel, JourneyLevel, MuscleLevel, PulseLevel, ReactionLevel } from "../../body-quest/levels";
import { SCENES, TRACT } from "../../body-quest/levels";
import { sfx, unlock } from "../../body-quest/sound";
import { LimbScene, LungsScene, ShoulderScene, TractScene, sceneBox } from "./Scenes";

export function BqStyles() {
    return (
        <style>{`
@keyframes bq-beat { 0% { transform: scale(1); } 25% { transform: scale(1.4); } 100% { transform: scale(1); } }
@keyframes bq-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
`}</style>
    );
}

const panel = "rounded-3xl border-4 border-[#1e293b] bg-[#f0f9ff] p-3 text-[#0f172a]";

function Slider({ label, value, min, max, step, onChange, disabled, note }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; disabled?: boolean; note?: string }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">{Number(value.toFixed(2))}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#f97316] disabled:opacity-40" />
            {note && <span className="text-xs font-semibold text-[#64748b]">{note}</span>}
        </label>
    );
}

function Options({ options, value, onPick, locked }: { options: string[]; value: number | null; onPick: (i: number) => void; locked: boolean }) {
    return (
        <div className="flex flex-col gap-2">
            {options.map((o, i) => (
                <button key={o} type="button" disabled={locked} onClick={() => onPick(i)} aria-pressed={value === i} className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-bold ${value === i ? "border-[#f97316] bg-[#ffedd5] text-[#7c2d12]" : "border-border bg-card hover:bg-accent"}`}>
                    {o}
                </button>
            ))}
        </div>
    );
}

/** Beats at a speed, with a sound if the sound is allowed. Returns a counter that goes up at each beat. */
function useBeat(bpm: number, on: boolean) {
    const [beat, setBeat] = useState(0);
    const ref = useRef(bpm);
    useEffect(() => {
        ref.current = bpm;
    }, [bpm]);
    useEffect(() => {
        if (!on) return;
        let t = 0;
        const tick = () => {
            sfx.thump();
            setBeat((b) => b + 1);
            t = window.setTimeout(tick, beatMs(ref.current));
        };
        t = window.setTimeout(tick, 250);
        return () => window.clearTimeout(t);
    }, [on]);
    return beat;
}

function Heart({ beat, size = "text-7xl" }: { beat: number; size?: string }) {
    return (
        <span key={beat} className={`inline-block ${size}`} style={{ animation: beat ? "bq-beat 0.4s ease-out" : undefined }} aria-hidden>
            ❤️
        </span>
    );
}

// ---------- joints ----------
export function JointPlay({ level, reached, answer, setState, locked }: { level: JointLevel; reached: Record<string, number>; answer: number | null; setState: (reached: Record<string, number>, answer: number | null) => void; locked: boolean }) {
    const [vals, setVals] = useState<Record<string, number>>({});
    const axes = Object.keys(JOINTS[level.joint].axes);
    const set = (axis: string, v: number) => {
        const c = jointClamp(level.joint, axis, v);
        setVals((x) => ({ ...x, [axis]: c }));
        setState(jointReach(reached, axis, c), answer);
    };
    const names: Record<string, string> = { bend: "Bend the knee", side: "Swing sideways", forward: "Swing forward" };
    return (
        <div className="flex flex-col gap-3">
            <svg viewBox={level.joint === "knee" ? "0 0 240 260" : "0 0 300 190"} className={`mx-auto w-full max-w-md ${panel}`} role="img" aria-label={level.title}>
                {level.joint === "knee" ? <LimbScene mode="leg" angle={180 - (vals.bend ?? 0)} muscles={false} /> : <ShoulderScene forward={vals.forward ?? 0} side={vals.side ?? 0} />}
            </svg>
            <div className="card-pop flex flex-col gap-3 p-3">
                {axes.map((a) => {
                    const [lo, hi] = JOINTS[level.joint].axes[a];
                    return <Slider key={a} label={names[a] ?? a} value={vals[a] ?? 0} min={lo} max={Math.max(hi, lo + 1)} step={1} disabled={locked || hi === lo} onChange={(v) => set(a, v)} note={hi === lo ? "This joint cannot move this way." : undefined} />;
                })}
            </div>
            <div className="card-pop flex flex-col gap-2 p-3">
                <p className="font-bold">{level.question}</p>
                <Options options={level.options} value={answer} locked={locked} onPick={(i) => setState(reached, i)} />
            </div>
        </div>
    );
}

// ---------- muscles ----------
export function MusclePlay({ level, angle, answer, setState, locked }: { level: MuscleLevel; angle: number; answer: string | null; setState: (angle: number, answer: string | null) => void; locked: boolean }) {
    return (
        <div className="flex flex-col gap-3">
            <svg viewBox="0 0 240 260" className={`mx-auto w-full max-w-md ${panel}`} role="img" aria-label="An arm with its biceps and triceps">
                <LimbScene mode="arm" angle={angle} muscles />
            </svg>
            <div className="card-pop flex flex-col gap-3 p-3">
                <Slider label={level.dir === "bend" ? "Bend the arm" : "Straighten the arm"} value={angle} min={ELBOW[0]} max={ELBOW[1]} step={1} disabled={locked} onChange={(v) => setState(v, answer)} note={`Elbow angle in degrees. Aim for ${level.dir === "bend" ? "70 or less" : "170 or more"}.`} />
                <p className="font-bold">Which muscle got shorter and fatter?</p>
                <Options options={MUSCLE_OPTIONS.map((o) => o.label)} value={answer ? MUSCLE_OPTIONS.findIndex((o) => o.id === answer) : null} locked={locked} onPick={(i) => setState(angle, MUSCLE_OPTIONS[i].id)} />
            </div>
        </div>
    );
}

// ---------- breathing ----------
export function BreathPlay({ level, d, setD, locked }: { level: BreathLevel; d: number; setD: (d: number) => void; locked: boolean }) {
    return (
        <div className="flex flex-col gap-3">
            <svg viewBox="0 0 240 270" className={`mx-auto w-full max-w-sm ${panel}`} role="img" aria-label="Lungs and the diaphragm">
                <LungsScene d={d} />
            </svg>
            <div className="card-pop flex flex-col gap-2 p-3">
                <Slider
                    label={level.dir === "in" ? "Diaphragm: drag down" : "Diaphragm: drag up"}
                    value={d}
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={locked}
                    onChange={(v) => {
                        unlock();
                        setD(v);
                    }}
                />
                <p className="text-sm font-semibold">Lungs are {Math.round(d * 100)}% full. {d > 0.8 ? "Air has rushed in." : d < 0.2 ? "Air has been pushed out." : "Keep going."}</p>
                <button type="button" className="btn-chunky" onClick={() => { unlock(); sfx.whoosh(level.dir === "in", 1.2); }}>
                    🔊 Hear a {level.dir === "in" ? "breath in" : "breath out"}
                </button>
            </div>
        </div>
    );
}

export function ExercisePlay({ level, events, setEvents, locked }: { level: ExerciseLevel; events: BreathEvent[]; setEvents: (e: BreathEvent[]) => void; locked: boolean }) {
    const [secs, setSecs] = useState(0);
    const last = events[events.length - 1];
    const need = level.breaths * 2 + 1;
    const done = events.length >= need;
    useEffect(() => {
        if (!last || done) return;
        const id = window.setInterval(() => setSecs(Math.floor((performance.now() - last.t) / 1000)), 250);
        return () => window.clearInterval(id);
    }, [last, done]);
    const next: "in" | "out" = !last || last.kind === "out" ? "in" : "out";
    const big = last?.kind === "in";
    const press = () => {
        unlock();
        const t = performance.now();
        if (done) return;
        setSecs(0);
        sfx.whoosh(next === "in", 1.4);
        setEvents([...events, { kind: next, t }]);
    };
    // The first tap starts the first breath in. Each tap after that ends one breath.
    const label = !last ? "Tap to start: breathe in" : done ? "Well done!" : last.kind === "in" ? "Tap when you start to breathe out" : "Tap when you start to breathe in";
    const breaths = Math.floor(Math.max(0, events.length - 1) / 2);
    return (
        <div className={`flex flex-col items-center gap-3 ${panel}`}>
            <div className="flex h-56 w-full items-center justify-center">
                <div className="flex items-center justify-center rounded-full bg-[#7dd3fc] text-3xl font-extrabold text-[#0c4a6e]" style={{ width: 150, height: 150, transform: `scale(${big ? 1.45 : 0.8})`, transition: "transform 4s ease-in-out" }}>
                    {last && !done ? (last.kind === "in" ? "In" : "Out") : "😌"}
                </div>
            </div>
            <p className="text-center text-sm font-bold">
                {last && !done ? `${last.kind === "in" ? "Breathe in" : "Breathe out"} slowly. ${secs} s. Aim for 4 s.` : done ? "All three breaths done. Press Check." : "Breathe slowly with the circle."}
            </p>
            <button type="button" disabled={locked || done} onClick={press} className="btn-chunky btn-chunky-primary">
                {label}
            </button>
            <p className="text-xs font-semibold text-[#475569]">Breaths done: {Math.min(breaths, level.breaths)} of {level.breaths}</p>
            <button type="button" disabled={locked || events.length === 0} onClick={() => setEvents([])} className="rounded-full border-2 border-border bg-card px-3 py-1 text-xs font-bold text-foreground">
                Start over
            </button>
        </div>
    );
}

// ---------- pulse ----------
export function PulsePlay({ level, taps, setTaps, locked }: { level: PulseLevel; taps: number[]; setTaps: (t: number[]) => void; locked: boolean }) {
    const beat = useBeat(level.bpm, !locked);
    const score = pulseScore(taps, level.bpm);
    return (
        <div className={`flex flex-col items-center gap-3 ${panel}`}>
            <Heart beat={beat} />
            <p className="text-sm font-bold">Tap along with the heart. Taps so far: {taps.length}</p>
            <button
                type="button"
                disabled={locked}
                className="btn-chunky btn-chunky-primary px-10 py-4 text-xl"
                onPointerDown={() => {
                    unlock();
                    sfx.tick();
                    setTaps([...taps, performance.now()].slice(-12));
                }}
                onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                        e.preventDefault();
                        setTaps([...taps, performance.now()].slice(-12));
                    }
                }}
            >
                👆 Tap!
            </button>
            {taps.length >= 2 && <p className="text-sm font-semibold">Your rhythm is about {score.avgBpm} beats a minute.</p>}
            <button type="button" disabled={locked || !taps.length} onClick={() => setTaps([])} className="rounded-full border-2 border-border bg-card px-3 py-1 text-xs font-bold text-foreground">
                Start over
            </button>
        </div>
    );
}

// ---------- heart rate ----------
export function ActivityPlay({ level, activity, setActivity, locked }: { level: ActivityLevel; activity: string; setActivity: (a: string) => void; locked: boolean }) {
    const target = activityBpm(activity);
    const [bpm, setBpm] = useState(activityBpm(level.start));
    const targetRef = useRef(target);
    useEffect(() => {
        targetRef.current = target;
    }, [target]);
    useEffect(() => {
        const id = window.setInterval(() => setBpm((b) => approachBpm(b, targetRef.current, 0.25)), 250);
        return () => window.clearInterval(id);
    }, []);
    const beat = useBeat(Math.round(bpm), true);
    const act = HEART_ACTIVITIES.find((a) => a.id === activity)!;
    return (
        <div className={`flex flex-col items-center gap-3 ${panel}`}>
            <div className="flex items-center gap-6">
                <span className="text-6xl" style={{ animation: act.intensity > 0.3 ? `bq-bob ${Math.max(0.3, 1.2 - act.intensity)}s ease-in-out infinite` : undefined }} aria-hidden>
                    {act.icon}
                </span>
                <Heart beat={beat} size="text-6xl" />
            </div>
            <p className="text-2xl font-extrabold">{Math.round(bpm)} beats a minute</p>
            <p className="text-xs font-semibold text-[#475569]">The numbers are made up for the game. Real hearts are different for each person.</p>
            <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3">
                {HEART_ACTIVITIES.map((a) => (
                    <button key={a.id} type="button" disabled={locked} onClick={() => { unlock(); setActivity(a.id); }} aria-pressed={a.id === activity} className={`rounded-xl border-2 px-2 py-2 text-sm font-bold ${a.id === activity ? "border-[#f97316] bg-[#ffedd5] text-[#7c2d12]" : "border-border bg-card text-foreground hover:bg-accent"}`}>
                        {a.icon} {a.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

// ---------- reaction time ----------
export function ReactionPlay({ level, ms, setMs, locked }: { level: ReactionLevel; ms: number | null; setMs: (m: number | null) => void; locked: boolean }) {
    const [phase, setPhase] = useState<"idle" | "wait" | "go" | "early" | "result">("idle");
    const [last, setLast] = useState<number | null>(null);
    const timer = useRef(0);
    const changeAt = useRef<number | null>(null);
    useEffect(() => () => window.clearTimeout(timer.current), []);
    const start = () => {
        unlock();
        changeAt.current = null;
        setPhase("wait");
        timer.current = window.setTimeout(() => {
            changeAt.current = performance.now();
            setPhase("go");
        }, 1200 + Math.random() * 2400);
    };
    const press = () => {
        if (locked) return;
        if (phase === "idle" || phase === "early" || phase === "result") return start();
        const now = performance.now();
        window.clearTimeout(timer.current);
        const r = reactionResult(changeAt.current, now);
        if (r.falseStart) {
            sfx.nope();
            setPhase("early");
            return;
        }
        sfx.tick();
        setLast(r.ms);
        setPhase("result");
        setMs(ms === null ? r.ms : Math.min(ms, r.ms));
    };
    const color = phase === "go" ? "bg-[#22c55e] text-white" : phase === "wait" ? "bg-[#ef4444] text-white" : phase === "early" ? "bg-[#f59e0b] text-[#451a03]" : "bg-[#3b82f6] text-white";
    const text = phase === "idle" ? "Tap to start" : phase === "wait" ? "Wait for green..." : phase === "go" ? "TAP NOW!" : phase === "early" ? "Too soon! Tap to try again." : `${last} ms. ${reactionRating(last ?? 999)} Tap to go again.`;
    return (
        <div className={`flex flex-col gap-3 ${panel}`}>
            <button type="button" onPointerDown={press} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); press(); } }} className={`flex h-56 w-full touch-none select-none items-center justify-center rounded-3xl text-2xl font-extrabold ${color}`}>
                {text}
            </button>
            <p className="text-center text-sm font-bold">
                Goal: {level.goalMs} ms or faster. Best so far: {ms === null ? "none yet" : `${ms} ms`}
            </p>
        </div>
    );
}

// ---------- quiz ----------
export function ChoicesPlay({ level, picks, setPicks, locked }: { level: ChoicesLevel; picks: (number | null)[]; setPicks: (p: (number | null)[]) => void; locked: boolean }) {
    return (
        <div className="flex flex-col gap-3">
            {level.questions.map((q, qi) => (
                <div key={q.q} className="card-pop flex flex-col gap-2 p-3">
                    <p className="font-bold">
                        {qi + 1}. {q.q}
                    </p>
                    <Options options={q.options} value={picks[qi]} locked={locked} onPick={(i) => setPicks(picks.map((p, k) => (k === qi ? i : p)))} />
                </div>
            ))}
        </div>
    );
}

// ---------- sandwich ----------
export function JourneyPlay({ level, stop, setStop, onWrong, locked }: { level: JourneyLevel; stop: number; setStop: (s: number) => void; onWrong: () => void; locked: boolean }) {
    const [said, setSaid] = useState<string | null>(null);
    const done = stop >= level.stops.length;
    const at = level.stops[Math.min(stop, level.stops.length - 1)];
    const { w, h } = SCENES.tract;
    const pos = done ? TRACT[TRACT.length - 1] : at;
    const pick = (o: number) => {
        unlock();
        const next = journeyStep(level, stop, o);
        if (next === stop) {
            sfx.nope();
            setSaid("Not quite. Think about what this part does, then try again.");
            onWrong();
        } else {
            if (stop === 0) sfx.crunch();
            else sfx.pop();
            setSaid(null);
            setStop(next);
        }
    };
    return (
        <div className="flex flex-col gap-3">
            <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#f0f9ff]" style={{ aspectRatio: `${w} / ${h}` }}>
                <svg viewBox={sceneBox("tract")} className="absolute inset-0 h-full w-full" role="img" aria-label="The food tube">
                    <TractScene />
                </svg>
                {level.stops.map((s, i) => (
                    <span key={s.id} className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${i < stop ? "bg-[#bbf7d0] text-[#14532d]" : i === stop ? "bg-[#fde68a] text-[#78350f]" : "bg-white/80 text-[#475569]"}`} style={{ left: `${((s.x + (s.x > 120 ? 0 : 40)) / w) * 100}%`, top: `${((s.y - 14) / h) * 100}%` }}>
                        {i < stop ? "✔ " : ""}
                        {s.name}
                    </span>
                ))}
                <span className="absolute -translate-x-1/2 -translate-y-1/2 text-3xl" style={{ left: `${(pos.x / w) * 100}%`, top: `${(pos.y / h) * 100}%`, transition: "left 0.8s ease-in-out, top 0.8s ease-in-out" }} aria-label="The sandwich">
                    🥪
                </span>
            </div>
            <div className="card-pop flex flex-col gap-2 p-3">
                {done ? (
                    <p className="font-bold">The sandwich made the whole trip!</p>
                ) : (
                    <>
                        <p className="font-bold">
                            {at.icon} {at.name}: {at.q}
                        </p>
                        <Options options={at.options} value={null} locked={locked} onPick={pick} />
                        {said && <p className="text-sm font-semibold text-[#b45309]">{said}</p>}
                    </>
                )}
            </div>
        </div>
    );
}
