"use client";

import { useState } from "react";
import { look } from "../../gesture-lab/draw";
import { FACTS } from "../../gesture-lab/facts";
import { LANDMARK_NAMES } from "../../gesture-lab/hand-model";
import { buildSolved, handedSolved, ruleSolved, sampleResults, sequenceWrong, tapSolved, type BuildLevel, type HandedLevel, type QuizLevel, type RuleLevel, type SeqLevel, type TapLevel } from "../../gesture-lab/levels";
import { matches, runRule, type Rule } from "../../gesture-lab/rules";
import { builtHand, showHand } from "../../gesture-lab/view";
import { HandSvg } from "./HandSvg";
import RuleEditor from "./RuleEditor";

type Hooks = { onMistake: () => void; onSolved: (rule?: Rule) => void };
const bad = "text-sm font-semibold text-[#b45309]";

/** Part A, a question about a hand in the pictures */
export function QuizPlay({ level, onMistake, onSolved }: { level: QuizLevel } & Hooks) {
    const [tried, setTried] = useState<number[]>([]);
    const [done, setDone] = useState(false);
    const q = level.quiz;
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(level.shows.length, 2)}, minmax(0, 1fr))` }}>
                {level.shows.map((s, i) => (
                    <figure key={i} className="card-pop flex flex-col items-center p-2">
                        <HandSvg hand={showHand(s.pose, s.facing, s.hand ?? "right", s.yaw)} W={320} H={300} lk={look(i + 1, s.facing === "back")} label={s.caption} className="w-full max-w-xs" />
                        <figcaption className="text-sm font-semibold">{s.caption}</figcaption>
                    </figure>
                ))}
            </div>
            <section className="card-pop flex flex-col gap-3 p-4">
                <p className="font-semibold leading-relaxed">{level.story}</p>
                <p className="text-lg font-extrabold">{q.q}</p>
                <div className="flex flex-col gap-2">
                    {q.options.map((o, i) => {
                        const wrong = tried.includes(i);
                        const right = done && i === q.answer;
                        return (
                            <button
                                key={o}
                                type="button"
                                disabled={done || wrong}
                                onClick={() => {
                                    if (i === q.answer) {
                                        setDone(true);
                                        onSolved();
                                    } else {
                                        setTried((t) => [...t, i]);
                                        onMistake();
                                    }
                                }}
                                className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${right ? "border-[#16a34a] bg-[#dcfce7]" : wrong ? "border-[#fca5a5] bg-[#fee2e2] opacity-70" : "border-border bg-card hover:bg-accent"}`}
                            >
                                {right ? "✅ " : wrong ? "❌ " : ""}
                                {o}
                            </button>
                        );
                    })}
                </div>
                {!done && tried.length > 0 && <p className={bad}>Not that one. Try another. Hint: {level.hint}</p>}
                {done && <p className="text-sm">{q.why}</p>}
            </section>
        </div>
    );
}

const FINGER_LABEL = ["👍 Thumb", "☝️ Index", "🖕 Middle", "💍 Ring", "🤙 Pinky"];

/** Part A, make the hand with finger buttons */
export function BuildPlay({ level, onMistake, onSolved }: { level: BuildLevel } & Hooks) {
    const [fingers, setFingers] = useState(level.start.fingers);
    const [facing, setFacing] = useState(level.start.facing);
    const [msg, setMsg] = useState("");
    const [done, setDone] = useState(false);
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <figure className="card-pop flex flex-col items-center p-2">
                <HandSvg hand={builtHand(fingers, facing)} W={320} H={300} lk={look(1, facing === "back")} label="Your hand" className="w-full max-w-xs" />
                <figcaption className="text-sm font-semibold">{level.askFacing ? (facing === "palm" ? "The other person sees your palm" : "The other person sees the back of your hand") : "Your hand"}</figcaption>
            </figure>
            <section className="card-pop flex flex-col gap-3 p-4">
                <p className="font-semibold leading-relaxed">{level.story}</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Fingers">
                    {FINGER_LABEL.map((n, i) => (
                        <button key={n} type="button" disabled={done} aria-pressed={fingers[i]} onClick={() => setFingers((f) => f.map((v, k) => (k === i ? !v : v)))} className={`rounded-full border-2 px-3 py-2 font-bold ${fingers[i] ? "border-[#1e293b] bg-[#fde68a]" : "border-border bg-card hover:bg-accent"}`}>
                            {n} {fingers[i] ? "up" : "down"}
                        </button>
                    ))}
                </div>
                {level.askFacing && (
                    <button type="button" disabled={done} onClick={() => setFacing((f) => (f === "palm" ? "back" : "palm"))} className="rounded-full border-2 border-border bg-card px-3 py-2 font-bold hover:bg-accent">
                        🔄 Turn my hand
                    </button>
                )}
                <button
                    type="button"
                    disabled={done}
                    className="btn-chunky btn-chunky-primary"
                    onClick={() => {
                        if (buildSolved(level, fingers, facing)) {
                            setDone(true);
                            setMsg("");
                            onSolved();
                        } else {
                            onMistake();
                            setMsg(`Not quite. ${level.hint}`);
                        }
                    }}
                >
                    ✅ Show it!
                </button>
                {msg && <p className={bad}>{msg}</p>}
            </section>
        </div>
    );
}

/** Part B, tap a landmark */
export function TapPlay({ level, onMistake, onSolved }: { level: TapLevel } & Hooks) {
    const [step, setStep] = useState(0);
    const [numbers, setNumbers] = useState(false);
    const [last, setLast] = useState<number | null>(null);
    const [msg, setMsg] = useState("");
    const done = step >= level.steps.length;
    const s = level.steps[Math.min(step, level.steps.length - 1)];
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <figure className="card-pop flex flex-col items-center p-2">
                <div className="relative w-full">
                    <HandSvg hand={s.frame.landmarks} W={400} H={300} fit={false} skeleton={numbers || done ? "numbers" : "lines"} lk={look(step + 1, s.frame.truth.facing === "back")} marked={last === null ? [] : [last]} onPick={done ? undefined : (id) => pick(id)} label="A hand with 21 numbered points. Tap one." className="w-full rounded-xl border-2 border-[#1e293b] bg-white" />
                </div>
                <figcaption className="text-xs text-muted-foreground">Picture 0 to 1 across (x) and from the top 0 to the bottom 1 (y).</figcaption>
            </figure>
            <section className="card-pop flex flex-col gap-3 p-4">
                <p className="font-semibold leading-relaxed">{level.story}</p>
                <p className="text-lg font-extrabold">{done ? "✅ All found!" : `${step + 1}/${level.steps.length}: ${s.prompt}`}</p>
                <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} /> Show the point numbers
                </label>
                {msg && <p className={msg.startsWith("✓") ? "text-sm font-semibold text-[#15803d]" : bad}>{msg}</p>}
                {last !== null && !done && <p className="text-xs text-muted-foreground">Last tap: point {last}, the {LANDMARK_NAMES[last]}.</p>}
            </section>
        </div>
    );
    function pick(id: number) {
        setLast(id);
        if (tapSolved(s, id)) {
            setMsg(`✓ Yes! Point ${id} is the ${LANDMARK_NAMES[id]}.`);
            if (step + 1 >= level.steps.length) onSolved();
            setStep(step + 1);
            setLast(null);
        } else {
            onMistake();
            setMsg(`That is point ${id}, the ${LANDMARK_NAMES[id]}. Try again.`);
        }
    }
}

/** Part B, left or right */
export function HandedPlay({ level, onMistake, onSolved }: { level: HandedLevel } & Hooks) {
    const [step, setStep] = useState(0);
    const [msg, setMsg] = useState("");
    const done = step >= level.steps.length;
    const s = level.steps[Math.min(step, level.steps.length - 1)];
    const mirrored = s.frame.truth.mirrored;
    return (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <figure className="card-pop flex flex-col items-center p-2">
                <HandSvg hand={s.frame.landmarks} W={400} H={300} fit={false} lk={look(step + 2, s.frame.truth.facing === "back")} skeleton="none" label={`A hand in a ${mirrored ? "mirrored" : "straight"} picture`} className="w-full rounded-xl border-2 border-[#1e293b] bg-white" />
                <figcaption className="text-sm font-semibold">{mirrored ? "🪞 A mirrored picture (like a selfie)" : "📷 Straight from the camera (not mirrored)"}</figcaption>
            </figure>
            <section className="card-pop flex flex-col gap-3 p-4">
                <p className="font-semibold leading-relaxed">{level.story}</p>
                <p className="text-lg font-extrabold">{done ? "✅ All four right!" : `${step + 1}/${level.steps.length}: ${s.ask}`}</p>
                {!done && (
                    <div className="flex gap-2">
                        {(["left", "right"] as const).map((h) => (
                            <button
                                key={h}
                                type="button"
                                className="btn-chunky btn-chunky-primary flex-1"
                                onClick={() => {
                                    if (handedSolved(s, h)) {
                                        setMsg("✓ Yes!");
                                        if (step + 1 >= level.steps.length) onSolved();
                                        setStep(step + 1);
                                    } else {
                                        onMistake();
                                        setMsg(`Not that one. ${level.hint}`);
                                    }
                                }}
                            >
                                {h === "left" ? "🤚 Left hand" : "✋ Right hand"}
                            </button>
                        ))}
                    </div>
                )}
                {msg && <p className={msg.startsWith("✓") ? "text-sm font-semibold text-[#15803d]" : bad}>{msg}</p>}
            </section>
        </div>
    );
}

/** Part B, build a rule for recorded frames */
export function RulePlay({ level, onMistake, onSolved }: { level: RuleLevel } & Hooks) {
    const [rule, setRule] = useState<Rule>(level.start);
    const [msg, setMsg] = useState("");
    const [done, setDone] = useState(false);
    const results = sampleResults(level, rule);
    const right = results.filter(Boolean).length;
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <section className="card-pop p-3">
                <p className="mb-2 font-semibold leading-relaxed">{level.story}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {level.samples.map((s, i) => {
                        const said = matches(rule, { landmarks: s.frame.landmarks, score: s.frame.score });
                        const ok = results[i];
                        return (
                            <figure key={i} className={`rounded-xl border-2 p-1 ${ok ? "border-[#86efac] bg-[#f0fdf4]" : "border-[#fca5a5] bg-[#fef2f2]"}`}>
                                <HandSvg hand={s.frame.landmarks} W={200} H={150} skeleton="lines" lk={look(i)} label={s.label} />
                                <figcaption className="text-[11px] leading-tight">
                                    <span className="font-bold">{ok ? "✅" : "❌"} </span>
                                    {s.label}
                                    <br />
                                    should be {s.expect ? "yes" : "no"}, rule says {said ? "yes" : "no"}
                                    {s.frame.score < 0.8 ? ` · score ${s.frame.score}` : ""}
                                </figcaption>
                            </figure>
                        );
                    })}
                </div>
            </section>
            <section className="card-pop flex flex-col gap-3 p-4">
                <RuleEditor rule={rule} editable={level.editable} onChange={setRule} />
                <p className="text-sm font-bold">
                    {right} of {level.samples.length} frames right
                </p>
                <button
                    type="button"
                    disabled={done}
                    className="btn-chunky btn-chunky-primary"
                    onClick={() => {
                        if (ruleSolved(level, rule)) {
                            setDone(true);
                            setMsg("");
                            onSolved(rule);
                        } else {
                            onMistake();
                            setMsg(`${level.samples.length - right} frame${level.samples.length - right === 1 ? " is" : "s are"} still wrong. Hint: ${level.hint}`);
                        }
                    }}
                >
                    ✅ Check my rule
                </button>
                {msg && <p className={bad}>{msg}</p>}
            </section>
        </div>
    );
}

/** Part B, a recording over time with a debouncer */
export function SeqPlay({ level, onMistake, onSolved }: { level: SeqLevel } & Hooks) {
    const [rule, setRule] = useState<Rule>(level.start);
    const [frame, setFrame] = useState(12);
    const [msg, setMsg] = useState("");
    const [done, setDone] = useState(false);
    const frames = level.frames;
    const raw = frames.map((f) => matches(rule, { landmarks: f.landmarks, score: f.score }));
    const out = runRule(rule, frames);
    const wrong = sequenceWrong(level, rule);
    const cell = 10;
    const W = frames.length * cell;
    const rows: { name: string; data: boolean[] }[] = [
        { name: "Really shown", data: level.truth },
        { name: "Rule says (each frame)", data: raw },
        { name: "Steady output", data: out },
    ];
    const f = frames[frame];
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <section className="card-pop flex flex-col gap-2 p-3">
                <p className="font-semibold leading-relaxed">{level.story}</p>
                <div className="overflow-x-auto">
                    <svg viewBox={`-130 0 ${W + 130} 112`} className="min-w-[640px] w-full" role="img" aria-label="Three rows over time: when the gesture is really shown, what the rule says each frame, and the steady output. Wrong frames are marked red.">
                        {rows.map((r, ri) => (
                            <g key={r.name}>
                                <text x={-126} y={ri * 30 + 18} fontSize="11" fontWeight="bold" fill="currentColor">
                                    {r.name}
                                </text>
                                {r.data.map((v, i) => (
                                    <rect key={i} x={i * cell} y={ri * 30 + 4} width={cell - 1} height={20} rx={2} fill={v ? "#22c55e" : "#cbd5e1"} />
                                ))}
                            </g>
                        ))}
                        {wrong.map((i) => (
                            <rect key={i} x={i * cell} y={92} width={cell - 1} height={8} rx={2} fill="#ef4444" />
                        ))}
                        <text x={-126} y={100} fontSize="11" fontWeight="bold" fill="currentColor">
                            Wrong frames
                        </text>
                        <rect x={frame * cell - 1} y={0} width={cell + 1} height={90} fill="none" stroke="#f97316" strokeWidth={2} />
                    </svg>
                </div>
                <label className="block text-sm font-bold">
                    Look at frame {frame + 1} of {frames.length}
                    <input type="range" min={0} max={frames.length - 1} value={frame} onChange={(e) => setFrame(Number(e.target.value))} className="mt-1 w-full accent-[#f97316]" />
                </label>
                <div className="flex items-center gap-3">
                    <div className="w-40 shrink-0">
                        <HandSvg hand={f.landmarks} W={200} H={150} skeleton="lines" lk={look(1)} label={`Frame ${frame + 1}`} />
                    </div>
                    <p className="text-sm">
                        Score {f.score.toFixed(2)}. Rule says <b>{raw[frame] ? "yes" : "no"}</b>. Steady output <b>{out[frame] ? "on" : "off"}</b>. It really is <b>{level.truth[frame] ? "shown" : "not shown"}</b>.
                    </p>
                </div>
            </section>
            <section className="card-pop flex flex-col gap-3 p-4">
                <RuleEditor rule={rule} editable={level.editable} onChange={setRule} />
                <p className="text-sm font-bold">{wrong.length === 0 ? "🎉 No wrong frames" : `${wrong.length} wrong frame${wrong.length === 1 ? "" : "s"} (red)`}</p>
                <button
                    type="button"
                    disabled={done}
                    className="btn-chunky btn-chunky-primary"
                    onClick={() => {
                        if (wrong.length === 0) {
                            setDone(true);
                            setMsg("");
                            onSolved(rule);
                        } else {
                            onMistake();
                            setMsg(`Still ${wrong.length} wrong. Hint: ${level.hint}`);
                        }
                    }}
                >
                    ✅ Check my rule
                </button>
                {msg && <p className={bad}>{msg}</p>}
            </section>
        </div>
    );
}

/** What the world says about a gesture, shown after a level */
export function FactCard({ id }: { id: string }) {
    const f = FACTS.find((x) => x.id === id);
    if (!f) return null;
    return (
        <div className="rounded-xl bg-white/70 p-3 text-sm dark:bg-black/20">
            <p className="font-bold">🌍 {f.name} around the world</p>
            <ul className="mt-1 flex flex-col gap-1">
                {f.regions.map((r) => (
                    <li key={r.where}>
                        <span className="font-semibold">{r.where}:</span> {r.meaning} {r.rude ? <span className="rounded-full bg-[#fee2e2] px-2 py-0.5 text-xs font-bold text-[#991b1b]">can be rude</span> : null}
                    </li>
                ))}
            </ul>
            <p className="mt-1 text-xs text-muted-foreground">{f.note}</p>
        </div>
    );
}
