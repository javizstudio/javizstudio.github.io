"use client";

import { useEffect, useRef, useState } from "react";
import { checkMission, codeLine, runCase } from "../code-from-zero/check";
import type { Step } from "../code-from-zero/interp";
import { WORLDS, missions, rankFor, sourceFor, worldStart } from "../code-from-zero/missions";
import { CourseDone, CourseOutline, CourseTopBar, SavedBanner, type Phase } from "./sim";
import { Boxes } from "./zero/Boxes";
import { CodeView, type ViewLine } from "./zero/CodeView";
import { MissionPanel } from "./zero/MissionPanel";
import { WhatNext } from "./zero/WhatNext";

type Saved = { step: number; stars: number; quizStars: number };
type Feedback =
    | { kind: "none" }
    | { kind: "ok"; text: string }
    | { kind: "bad"; text: string }
    | { kind: "error"; message: string; means: string; line: number; snippet: string | null };
type Dbg = { lines: ViewLine[]; trace: Step[]; output: string[]; truncated: boolean; errorLine: number | null; tips: string[] };

const SAVE_KEY = "code-from-zero-v1";
const SPEEDS = [
    { label: "Slow", ms: 1100 },
    { label: "Normal", ms: 600 },
    { label: "Fast", ms: 250 },
] as const;

export default function CodeFromZero() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(missions[0].starter);
    const [hintsShown, setHintsShown] = useState(0);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [showNext, setShowNext] = useState(false);
    const [feedback, setFeedback] = useState<Feedback>({ kind: "none" });
    const [view, setView] = useState<"edit" | "debug">("edit");
    const [dbg, setDbg] = useState<Dbg | null>(null);
    const [idx, setIdx] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const idxRef = useRef(0);
    const editor = useRef<HTMLTextAreaElement>(null);
    const mission = missions[Math.min(step, missions.length - 1)];
    const given = mission.cases[0];

    function moveTo(i: number) {
        idxRef.current = i;
        setIdx(i);
    }

    // ---------- running the code ----------
    function run() {
        setPlaying(false);
        const at = step;
        const { result } = runCase(given, code, true);
        const sf = sourceFor(given, code);
        const verdict = checkMission(mission, code);
        const lines: ViewLine[] = sf.src.split("\n").map((text, i) => {
            const n = sf.firstLine + i;
            return { n, text, tag: n < 1 ? "given" : n <= sf.codeLines ? "yours" : "call" };
        });
        const err = result.error;
        if (result.trace.length > 0) {
            setDbg({ lines, trace: result.trace, output: result.output, truncated: result.truncated, errorLine: err ? err.line : null, tips: result.tips });
            moveTo(0);
            setView("debug");
        } else {
            setDbg({ lines, trace: [], output: result.output, truncated: false, errorLine: null, tips: result.tips });
            setView("edit");
        }
        const shownErr = verdict.error ?? err;
        if (verdict.passed) {
            if (phase === "play" && at === step) {
                setStars((n) => n + (hintsShown > 0 ? 1 : 2));
                setPhase("quiz");
                setPicked(null);
            }
            setFeedback({ kind: "ok", text: phase === "play" ? `🎉 Mission complete! ${mission.learned}` : "✅ Still correct." });
        } else if (shownErr) {
            const line = verdict.error ? (verdict.errorLine ?? 0) : codeLine(given, code, shownErr.line);
            const src = code.split("\n");
            setFeedback({ kind: "error", message: verdict.error && verdict.failedCase ? verdict.message : shownErr.message, means: shownErr.means, line, snippet: line >= 1 && line <= src.length ? src[line - 1] : null });
        } else {
            setFeedback({ kind: "bad", text: verdict.message });
        }
    }

    useEffect(() => {
        if (!playing || !dbg) return;
        const last = dbg.trace.length - 1;
        const id = setInterval(() => {
            const next = idxRef.current + 1;
            if (next > last) {
                setPlaying(false);
                return;
            }
            moveTo(next);
        }, SPEEDS[speed].ms);
        return () => clearInterval(id);
    }, [playing, dbg, speed]);

    // ---------- progress in localStorage ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Saved | null;
                if (s && s.step > 0 && s.step < missions.length) setSaved(s);
            } catch {
                /* ignore broken saves */
            }
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (step === 0 && stars === 0) return;
        localStorage.setItem(SAVE_KEY, JSON.stringify({ step, stars, quizStars }));
    }, [step, stars, quizStars]);

    function goTo(index: number, keep?: Saved) {
        setStep(index);
        setPhase("play");
        setCode(missions[index].starter);
        setHintsShown(0);
        setPicked(null);
        setFeedback({ kind: "none" });
        setView("edit");
        setDbg(null);
        setPlaying(false);
        moveTo(0);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        setTimeout(() => editor.current?.focus(), 0);
    }
    function answer(i: number) {
        if (picked !== null) return;
        setPicked(i);
        if (i === mission.quiz.answer) setQuizStars((s) => s + 1);
    }
    function nextMission() {
        if (step + 1 >= missions.length) {
            setPhase("done");
            localStorage.removeItem(SAVE_KEY);
            return;
        }
        goTo(step + 1);
    }
    function restart() {
        localStorage.removeItem(SAVE_KEY);
        setStars(0);
        setQuizStars(0);
        goTo(0);
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            run();
        } else if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            setCode(value.slice(0, a) + "  " + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <>
                <CourseDone
                    heading="You can write code!"
                    rank={rank}
                    total={stars + quizStars}
                    maxStars={maxStars}
                    worlds={WORLDS}
                    missions={missions}
                    actions={
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Play again
                        </button>
                    }
                />
                <div className="mx-auto flex max-w-3xl px-4 pb-12">
                    <WhatNext />
                </div>
            </>
        );
    }

    const last = dbg ? dbg.trace.length - 1 : 0;
    const cur: Step | null = dbg && dbg.trace.length > 0 ? dbg.trace[Math.min(idx, last)] : null;
    const prev: Step | null = dbg && idx > 0 ? dbg.trace[Math.min(idx, last) - 1] : null;
    const atEnd = !!dbg && idx >= last;
    const shownOut = dbg && cur ? dbg.output.slice(0, cur.out) : [];

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🌱"
                title="Code From Zero"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. You keep your stars."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
                extra={
                    <button type="button" onClick={() => setShowNext(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        🌱 What next?
                    </button>
                }
            />
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Every mission brings its own lesson, so you can start in any world."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {showNext && <WhatNext onClose={() => setShowNext(false)} />}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[38rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
                    <MissionPanel
                        mission={mission}
                        worlds={WORLDS}
                        step={step}
                        total={missions.length}
                        phase={phase}
                        hintsShown={hintsShown}
                        onNextHint={() => setHintsShown((h) => Math.min(h + 1, mission.hints.length))}
                        onWriteForMe={() => {
                            setCode(mission.solution);
                            setHintsShown(mission.hints.length);
                        }}
                        picked={picked}
                        onAnswer={answer}
                        onNext={nextMission}
                    />
                    <section aria-label="Result" aria-live="polite" className="flex min-h-40 flex-1 flex-col gap-2 overflow-y-auto rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13.5px] text-[#e2e8f0]">
                        {feedback.kind === "none" && <p className="text-[#94a3b8]">Write your code on the right and press ▶ Run. I run it, show every step, and check it against the goal. Mistakes are fine, the messages are here to help.</p>}
                        {feedback.kind === "ok" && <p className="whitespace-pre-wrap text-[#86efac]">{feedback.text}</p>}
                        {feedback.kind === "bad" && <p className="whitespace-pre-wrap text-[#fde68a]">🤔 {feedback.text}</p>}
                        {feedback.kind === "error" && (
                            <div className="space-y-2">
                                <p className="whitespace-pre-wrap text-[#fca5a5]">❌ {feedback.message}</p>
                                {feedback.snippet !== null && (
                                    <p className="rounded-lg bg-[#1e293b] px-2 py-1 font-mono text-[12.5px]">
                                        <span className="text-[#94a3b8]">Line {feedback.line}: </span>
                                        {feedback.snippet || "(empty line)"}
                                    </p>
                                )}
                                {feedback.snippet === null && feedback.line <= 0 && <p className="text-xs text-[#94a3b8]">This problem is near the end of your code, or in the lines written for you. Check that every bracket is closed.</p>}
                                <p className="rounded-lg bg-[#172554] px-2 py-1 text-[#bfdbfe]">
                                    <strong>What this means:</strong> {feedback.means}
                                </p>
                            </div>
                        )}
                        {dbg && dbg.output.length > 0 && (
                            <div>
                                <p className="text-xs font-semibold text-[#94a3b8]">Everything your program showed:</p>
                                <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-[#020617] p-2 font-mono text-[13px] text-[#a7f3d0]">{dbg.output.join("\n")}</pre>
                            </div>
                        )}
                        {dbg && dbg.tips.length > 0 && dbg.tips.map((t) => <p key={t} className="text-[#fde68a]">💡 {t}</p>)}
                    </section>
                </div>

                <section aria-label="Code" className="flex min-h-96 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-2">
                        <button type="button" onClick={() => { setView("edit"); setPlaying(false); }} aria-pressed={view === "edit"} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${view === "edit" ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                            ✏ Your code
                        </button>
                        <button type="button" onClick={() => setView("debug")} disabled={!dbg || dbg.trace.length === 0} aria-pressed={view === "debug"} className={`rounded-full px-3 py-0.5 text-sm font-semibold disabled:opacity-40 ${view === "debug" ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                            🐞 Step by step
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">JavaScript, small safe part</span>
                    </div>
                    {view === "edit" || !dbg || !cur ? (
                        <>
                            {given.pre && (
                                <div className="border-b border-[#1e293b] px-3 py-2">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Already written for you (the values change when I check your code)</p>
                                    <pre className="whitespace-pre-wrap font-mono text-[13px] text-[#94a3b8]">{given.pre}</pre>
                                </div>
                            )}
                            <textarea ref={editor} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKeyDown} aria-label="Your code" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-h-48 flex-1 resize-none bg-transparent p-4 font-mono text-[14px] leading-relaxed outline-none" />
                            {given.post && (
                                <div className="border-t border-[#1e293b] px-3 py-2">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Used to test your code (written for you)</p>
                                    <pre className="whitespace-pre-wrap font-mono text-[13px] text-[#94a3b8]">{given.post}</pre>
                                </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                                <button type="button" onClick={run} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                                    ▶ Run
                                </button>
                                <button type="button" onClick={() => setCode(mission.starter)} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                                    ↺ Start again
                                </button>
                                <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs</span>
                            </div>
                        </>
                    ) : (
                        <div
                            className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 outline-none"
                            tabIndex={0}
                            aria-label="Step-by-step view. Use the left and right arrow keys to move."
                            onKeyDown={(e) => {
                                if (e.key === "ArrowRight") {
                                    e.preventDefault();
                                    moveTo(Math.min(idx + 1, last));
                                } else if (e.key === "ArrowLeft") {
                                    e.preventDefault();
                                    moveTo(Math.max(idx - 1, 0));
                                }
                            }}
                        >
                            <p className={`rounded-xl px-3 py-2 text-sm ${cur.error ? "bg-[#7f1d1d] text-white" : "bg-[#1e293b] text-[#fde68a]"}`} aria-live="polite">
                                <span className="text-xs text-[#94a3b8]">
                                    Step {Math.min(idx, last) + 1} of {dbg.trace.length}
                                </span>
                                <br />
                                {cur.error ? `❌ The program stopped here: ${cur.note}` : cur.note}
                            </p>
                            <CodeView lines={dbg.lines} current={cur.error ? null : cur.line} errorLine={cur.error ? cur.line : null} />
                            <div className="flex flex-wrap items-center gap-2">
                                <button type="button" onClick={() => { setPlaying(false); moveTo(0); }} disabled={idx === 0} aria-label="First step" className="rounded-full border border-[#334155] px-2.5 py-1 text-sm disabled:opacity-40">
                                    ⏮
                                </button>
                                <button type="button" onClick={() => { setPlaying(false); moveTo(Math.max(idx - 1, 0)); }} disabled={idx === 0} aria-label="Back one step" className="rounded-full border border-[#334155] px-3 py-1 text-sm disabled:opacity-40">
                                    ◀ Back
                                </button>
                                <button type="button" onClick={() => { setPlaying(false); moveTo(Math.min(idx + 1, last)); }} disabled={atEnd} aria-label="Next step" className="rounded-full bg-[#facc15] px-4 py-1 text-sm font-semibold text-[#0f172a] disabled:opacity-40">
                                    Next ▶
                                </button>
                                <button type="button" onClick={() => { setPlaying(false); moveTo(last); }} disabled={atEnd} aria-label="Last step" className="rounded-full border border-[#334155] px-2.5 py-1 text-sm disabled:opacity-40">
                                    ⏭
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (playing) setPlaying(false);
                                        else {
                                            if (atEnd) moveTo(0);
                                            setPlaying(true);
                                        }
                                    }}
                                    aria-pressed={playing}
                                    className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]"
                                >
                                    {playing ? "⏸ Pause" : "⏵ Play"}
                                </button>
                                <label className="text-xs text-[#94a3b8]">
                                    <span className="sr-only">Speed</span>
                                    <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded-full border border-[#334155] bg-[#0f172a] px-2 py-1 text-xs text-[#e2e8f0]">
                                        {SPEEDS.map((s, i) => (
                                            <option key={s.label} value={i}>
                                                {s.label}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                            <input type="range" min={0} max={last} value={Math.min(idx, last)} onChange={(e) => { setPlaying(false); moveTo(Number(e.target.value)); }} aria-label="Move through the steps" className="w-full accent-[#facc15]" />
                            {dbg.truncated && <p className="text-xs text-[#fde68a]">This program ran for a long time. The step view shows only the first {dbg.trace.length} steps. The result is still complete.</p>}
                            <div>
                                <p className="mb-1 text-xs font-semibold text-[#94a3b8]">📦 Boxes (names and what is inside)</p>
                                <Boxes frames={cur.frames} before={prev ? prev.frames : null} />
                            </div>
                            <div>
                                <p className="mb-1 text-xs font-semibold text-[#94a3b8]">🖥 Output so far</p>
                                <pre className="min-h-8 whitespace-pre-wrap rounded-lg bg-[#020617] p-2 font-mono text-[13px] text-[#a7f3d0]">{shownOut.length ? shownOut.join("\n") : "(nothing yet)"}</pre>
                            </div>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
