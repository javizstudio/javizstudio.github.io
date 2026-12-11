"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { rhythmEvents, melodyEvents } from "../../ear-trainer/events";
import { MISSIONS, WORLDS, checkTask, initialAnswer, missionStars, type Answer, type Mission, type RoundScore, type Task } from "../../ear-trainer/missions";
import type { Progress } from "../../ear-trainer/progress";
import { MAJOR_TONICS, slotsPerBar, timeSig, type Spelled } from "../../ear-trainer/theory";
import { CircleOfFifths } from "./CircleOfFifths";
import { DrillRunner } from "./DrillRunner";
import { EarKeyboard, type KeyMark } from "./EarKeyboard";
import { RhythmGrid } from "./RhythmGrid";
import { StaffView } from "./StaffView";
import type { Sound } from "./useEar";

type Props = {
    sound: Sound;
    progress: Progress;
    setProgress: Dispatch<SetStateAction<Progress>>;
};

const stars = (n: number) => `${"⭐".repeat(n)}${"☆".repeat(3 - n)}`;

export function MissionsPanel({ sound, progress, setProgress }: Props) {
    const firstOpen = MISSIONS.findIndex((m) => !(progress.missions[m.id] > 0));
    const [pick, setPick] = useState<number | null>(null);
    const index = pick ?? (firstOpen === -1 ? 0 : firstOpen);
    const unlocked = (i: number) => i === 0 || progress.missions[MISSIONS[i - 1].id] > 0 || progress.missions[MISSIONS[i].id] > 0;
    const total = MISSIONS.reduce((s, m) => s + (progress.missions[m.id] ?? 0), 0);
    const mission = MISSIONS[index];

    return (
        <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
            <aside aria-label="Missions" className="space-y-3">
                <p className="text-sm font-semibold text-muted-foreground">
                    ⭐ {total} of {MISSIONS.length * 3} stars
                </p>
                {WORLDS.map((w, wi) => (
                    <div key={w.title} className="rounded-2xl border-2 border-border bg-card p-3">
                        <h3 className="text-sm font-bold">
                            {w.icon} World {wi + 1}: {w.title}
                        </h3>
                        <p className="text-xs text-muted-foreground">{w.summary}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {MISSIONS.map((m, i) =>
                                m.world !== wi ? null : (
                                    <button
                                        key={m.id}
                                        type="button"
                                        disabled={!unlocked(i)}
                                        onClick={() => setPick(i)}
                                        title={unlocked(i) ? `${m.title} ${progress.missions[m.id] ? stars(progress.missions[m.id]) : ""}` : "Finish the mission before this one"}
                                        aria-current={i === index ? "step" : undefined}
                                        className={`h-9 min-w-9 rounded-full border-2 px-2 text-sm font-bold ${
                                            i === index ? "border-primary bg-primary text-primary-foreground" : progress.missions[m.id] > 0 ? "border-[#16a34a] bg-[#dcfce7] text-[#14532d]" : unlocked(i) ? "border-border bg-card hover:bg-accent" : "border-border bg-muted text-muted-foreground opacity-60"
                                        }`}
                                    >
                                        {unlocked(i) ? i + 1 : "🔒"}
                                    </button>
                                ),
                            )}
                        </div>
                    </div>
                ))}
            </aside>
            <MissionView
                key={mission.id}
                mission={mission}
                index={index}
                sound={sound}
                progress={progress}
                setProgress={setProgress}
                onNext={() => setPick(Math.min(index + 1, MISSIONS.length - 1))}
                isLast={index === MISSIONS.length - 1}
            />
        </div>
    );
}

function MissionView({ mission, index, sound, progress, setProgress, onNext, isLast }: { mission: Mission; index: number; sound: Sound; progress: Progress; setProgress: Dispatch<SetStateAction<Progress>>; onNext: () => void; isLast: boolean }) {
    const { task } = mission;
    const [answer, setAnswer] = useState<Answer>(() => initialAnswer(task));
    const [attempts, setAttempts] = useState(0);
    const [solvedStars, setSolvedStars] = useState(0);
    const [message, setMessage] = useState<string | null>(null);
    const [hint, setHint] = useState(false);
    const [quizPick, setQuizPick] = useState<number | null>(null);
    const [roundKey, setRoundKey] = useState(0);
    const solved = solvedStars > 0;

    function solve(a: Answer, tries: number, score?: RoundScore) {
        const s = missionStars(task, tries, score);
        setSolvedStars(s);
        setProgress((p) => ({ ...p, missions: { ...p.missions, [mission.id]: Math.max(p.missions[mission.id] ?? 0, s) } }));
        sound.play([{ t: 0, midis: [72], dur: 0.4 }, { t: 0.15, midis: [76], dur: 0.4 }, { t: 0.3, midis: [79], dur: 0.9 }]);
        setAnswer(a);
    }

    function check() {
        const tries = attempts + 1;
        setAttempts(tries);
        if (checkTask(task, answer)) {
            setMessage(null);
            solve(answer, tries);
        } else setMessage(feedback(task, answer));
    }

    const world = WORLDS[mission.world];
    return (
        <section className="rounded-3xl border-2 border-border bg-card p-4 sm:p-6" aria-label={`Mission ${index + 1}: ${mission.title}`}>
            <p className="text-sm font-semibold text-muted-foreground">
                {world.icon} {world.title} · Mission {index + 1} of {MISSIONS.length}
                {progress.missions[mission.id] > 0 && <span className="ml-2">{stars(progress.missions[mission.id])}</span>}
            </p>
            <h2 className="mt-1 text-2xl font-bold">
                <span aria-hidden="true">{mission.icon}</span> {mission.title}
            </h2>
            <p className="mt-2 text-base leading-relaxed">{mission.story}</p>
            <p className="mt-3 rounded-xl bg-[#fef3c7] px-3 py-2 text-base font-semibold text-[#78350f]">🎯 {mission.goal}</p>

            <div className="mt-4">
                <TaskView task={task} answer={answer} setAnswer={(a) => { setAnswer(a); setMessage(null); }} sound={sound} locked={solved} progress={progress} setProgress={setProgress} roundKey={roundKey} onRound={(score) => {
                    const tries = attempts + 1;
                    setAttempts(tries);
                    if (checkTask(task, score)) solve(score, tries, score);
                    else {
                        setAnswer(score);
                        setMessage(`You got ${score.correct} of ${score.asked}. You need ${task.kind === "round" ? task.need : 0}. Try again!`);
                    }
                }} />
            </div>

            {task.kind !== "round" && !solved && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                        ✔ Check
                    </button>
                    <button type="button" onClick={() => setHint(!hint)} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                        💡 Hint
                    </button>
                </div>
            )}
            {task.kind === "round" && !solved && (
                <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setHint(!hint)} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                        💡 Hint
                    </button>
                    {message && (
                        <button type="button" onClick={() => { setRoundKey(roundKey + 1); setMessage(null); }} className="btn-chunky btn-chunky-primary !min-h-10 !py-1">
                            🔁 Try again
                        </button>
                    )}
                </div>
            )}
            {hint && !solved && <p className="mt-3 rounded-xl bg-[#e0f2fe] px-3 py-2 text-sm text-[#0c4a6e]">💡 {mission.hint}</p>}
            {message && !solved && (
                <p className="mt-3 rounded-xl bg-[#fee2e2] px-3 py-2 text-sm font-semibold text-[#7f1d1d]" role="status">
                    {message}
                </p>
            )}

            {solved && (
                <div className="mt-4 space-y-3" role="status">
                    <p className="rounded-xl bg-[#dcfce7] px-3 py-2 font-bold text-[#14532d]">
                        ✅ Goal complete! {stars(solvedStars)}
                    </p>
                    <div className="rounded-xl border-2 border-border p-3">
                        <p className="font-bold">📘 What you learned</p>
                        <p className="mt-1 text-base">{mission.learned}</p>
                    </div>
                    <div className="rounded-xl border-2 border-border p-3">
                        <p className="font-bold">❓ Quick check: {mission.quiz.question}</p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                            {mission.quiz.options.map((o, i) => (
                                <button
                                    key={o}
                                    type="button"
                                    onClick={() => setQuizPick(i)}
                                    className={`min-h-11 rounded-xl border-2 px-3 py-2 text-left font-semibold ${
                                        quizPick === i ? (i === mission.quiz.answer ? "border-[#16a34a] bg-[#bbf7d0] text-[#14532d]" : "border-[#dc2626] bg-[#fecaca] text-[#7f1d1d]") : "border-border hover:bg-accent"
                                    }`}
                                >
                                    {o}
                                </button>
                            ))}
                        </div>
                        {quizPick !== null && quizPick !== mission.quiz.answer && <p className="mt-2 text-sm text-muted-foreground">Not quite. Read the box above and try another answer.</p>}
                    </div>
                    {!isLast && (
                        <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary">
                            Next mission →
                        </button>
                    )}
                    {isLast && <p className="text-lg font-bold">🏆 You finished the whole course. Keep training in the Drills tab!</p>}
                </div>
            )}
        </section>
    );
}

/** A short nudge after a wrong check. It never gives the answer away. */
function feedback(task: Task, answer: Answer): string {
    switch (task.kind) {
        case "keys": {
            const n = (answer as number[]).length;
            if (n === 0) return "Press some keys first.";
            const want = task.exact ? task.target.length : new Set(task.target.map((m) => m % 12)).size;
            const have = task.exact ? n : new Set((answer as number[]).map((m) => m % 12)).size;
            return have === want ? "The number of keys is right, but not all of them are. Look again." : have < want ? `You pressed ${have}. This needs ${want}.` : `You pressed ${have}. This needs only ${want}.`;
        }
        case "slots": {
            const a = answer as string[];
            if (a.some((v) => v === "")) return "Choose an answer in every box.";
            const right = a.filter((v, i) => v === task.target[i]).length;
            return `${right} of ${task.target.length} are right. Fix the others.`;
        }
        case "grid":
            return "Not quite. Press ▶ Hear my rhythm and compare it with the goal.";
        case "melody":
            return (answer as number[]).length < task.target.length ? `Play all ${task.target.length} notes in order.` : "Not quite. Listen again and check each note: higher or lower?";
        case "circle":
            return "Not that key. Count the flats again.";
        case "round":
            return "Try again.";
    }
}

function TaskView({ task, answer, setAnswer, sound, locked, progress, setProgress, roundKey, onRound }: { task: Task; answer: Answer; setAnswer: (a: Answer) => void; sound: Sound; locked: boolean; progress: Progress; setProgress: Dispatch<SetStateAction<Progress>>; roundKey: number; onRound: (s: RoundScore) => void }) {
    if (task.kind === "keys" || task.kind === "melody") {
        const picked = answer as number[];
        const marks: Record<number, KeyMark> = {};
        const badges: Record<number, string> = {};
        picked.forEach((m, i) => {
            marks[m] = "sel";
            if (task.kind === "melody") badges[m] = badges[m] ? `${badges[m]},${i + 1}` : String(i + 1);
        });
        const press = (m: number) => {
            sound.note(m);
            if (locked) return;
            if (task.kind === "melody") setAnswer(picked.length < task.target.length ? [...picked, m] : picked);
            else setAnswer(picked.includes(m) ? picked.filter((x) => x !== m) : [...picked, m]);
        };
        return (
            <div>
                {task.kind === "keys" && task.show && "notes" in task.show && <StaffView clef={task.show.clef} notes={task.show.notes.map((n: Spelled) => ({ note: n }))} layout={task.show.stack ? "chord" : "line"} />}
                {task.kind === "melody" && (
                    <div className="mb-2 flex flex-wrap gap-2">
                        <button type="button" onClick={() => sound.play([...melodyEvents([task.reference], 0.6, 0), ...melodyEvents(task.target, 0.6, 1.5)])} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                            🔊 Hear the tune
                        </button>
                        <button type="button" onClick={() => sound.play(melodyEvents([task.reference], 0.6, 0))} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                            🏠 Home note (C)
                        </button>
                    </div>
                )}
                <EarKeyboard lo={task.lo} hi={task.hi} marks={marks} badges={badges} onPress={press} labels={task.kind === "keys" && task.labels ? "all" : "c"} label="Keyboard for your answer" />
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold">
                        {picked.length} key{picked.length === 1 ? "" : "s"} chosen
                    </span>
                    {!locked && (
                        <>
                            {task.kind === "melody" && (
                                <button type="button" onClick={() => setAnswer(picked.slice(0, -1))} disabled={!picked.length} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent disabled:opacity-40">
                                    ↩ Undo
                                </button>
                            )}
                            <button type="button" onClick={() => setAnswer([])} disabled={!picked.length} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent disabled:opacity-40">
                                Clear
                            </button>
                            {task.kind === "keys" && picked.length > 0 && (
                                <button type="button" onClick={() => sound.play(task.exact ? [{ t: 0, midis: picked, dur: 1.5 }] : [...picked].sort((a, b) => a - b).map((m, i) => ({ t: i * 0.3, midis: [m], dur: 0.8 })))} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
                                    🔊 Hear my keys
                                </button>
                            )}
                        </>
                    )}
                </div>
            </div>
        );
    }
    if (task.kind === "slots") {
        const a = answer as string[];
        return (
            <div>
                {task.show && "keySig" in task.show && <StaffView clef={task.show.clef} keySig={task.show.keySig} />}
                <div className="grid gap-2 sm:grid-cols-2">
                    {task.labels.map((label, i) => (
                        <label key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-border px-3 py-2">
                            <span className="font-semibold">{label}</span>
                            <select
                                value={a[i] ?? ""}
                                disabled={locked}
                                onChange={(e) => setAnswer(a.map((v, j) => (j === i ? e.target.value : v)))}
                                className="min-h-10 rounded-lg border-2 border-border bg-card px-2 py-1 text-base font-semibold"
                            >
                                <option value="">Choose…</option>
                                {task.options.map((o) => (
                                    <option key={o} value={o}>
                                        {o}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ))}
                </div>
            </div>
        );
    }
    if (task.kind === "grid") {
        const a = answer as boolean[];
        const sig = timeSig(Number(task.sig.split("/")[0]), Number(task.sig.split("/")[1]));
        return (
            <div>
                <RhythmGrid slots={slotsPerBar(sig)} beatSlots={sig.bottom === 8 ? 3 : 2} value={a} onToggle={locked ? undefined : (i) => setAnswer(a.map((v, j) => (j === i ? !v : v)))} />
                <div className="mt-3 flex justify-center">
                    <button type="button" onClick={() => sound.play(rhythmEvents(a, task.bpm, { countIn: 4 }))} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                        ▶ Hear my rhythm
                    </button>
                </div>
            </div>
        );
    }
    if (task.kind === "circle") {
        return (
            <div>
                <CircleOfFifths selected={answer as number} onPick={locked ? undefined : (i) => setAnswer(i)} hideCounts={!locked} showMinor={false} />
                <p className="text-center text-sm font-semibold">{(answer as number) >= 0 ? `You chose ${MAJOR_TONICS[answer as number]} major` : "Tap a key on the circle."}</p>
            </div>
        );
    }
    // an ear round
    return <DrillRunner key={roundKey} kind={task.drill} levelId={task.level} sound={sound} progress={progress} setProgress={setProgress} round={{ n: task.n, seed: task.seed + roundKey }} onRound={onRound} />;
}
