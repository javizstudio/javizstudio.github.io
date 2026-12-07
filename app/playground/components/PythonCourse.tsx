"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { HARNESS, type RunResult } from "../python-captain/harness";
import type { PyMission } from "../python-course/kit";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase, type Rank, type SimWorld } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Engine = "loading" | "ready" | "failed";
type Shown = { kind: "idle" } | { kind: "running" } | { kind: "result"; run: RunResult } | { kind: "timeout" } | { kind: "done"; text: string };

const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
const RUN_TIMEOUT_MS = 8000;

// Real Python (Pyodide) runs in a Web Worker, so an endless loop can be stopped without freezing the page.
const WORKER_SOURCE = `
importScripts(${JSON.stringify(PYODIDE + "pyodide.js")});
const ready = loadPyodide({ indexURL: ${JSON.stringify(PYODIDE)} }).then((py) => { py.runPython(${JSON.stringify(HARNESS)}); postMessage({ type: "ready" }); return py; });
ready.catch((e) => postMessage({ type: "failed", message: String(e) }));
onmessage = async (e) => {
  const py = await ready;
  py.globals.set("_req", JSON.stringify(e.data));
  postMessage({ type: "result", run: JSON.parse(py.runPython("run_mission_json(_req)")) });
};
`;

export type PythonCourseProps = {
    icon: string;
    title: string;
    saveKey: string;
    worlds: readonly SimWorld[];
    missions: PyMission[];
    rankFor: (completed: number, total: number) => Rank;
    worldStart: (world: number) => number;
    doneHeading: string;
    /** Name shown on the editor tab, such as solutions.py */
    fileName: string;
    /** Extra buttons on the finished screen */
    doneActions?: ReactNode;
    /** A link to a sister game in the top bar */
    link?: ReactNode;
};

/** A course where the player writes Python and hidden tests (run by real Python in the browser) check it. */
export default function PythonCourse(p: PythonCourseProps) {
    const { missions, worlds: WORLDS, rankFor, worldStart, saveKey: SAVE_KEY } = p;
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(missions[0].starter);
    const [shown, setShown] = useState<Shown>({ kind: "idle" });
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [engine, setEngine] = useState<Engine>("loading");
    const worker = useRef<Worker | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const running = useRef({ step: 0, hint: false });

    const mission = missions[Math.min(step, missions.length - 1)];
    // The worker callback outlives renders, so it reads the current step from here
    const current = useRef({ step, phase });
    useEffect(() => {
        current.current = { step, phase };
    });

    function finish(r: RunResult) {
        const ran = running.current;
        if (ran.step !== current.current.step || current.current.phase !== "play") return; // the player moved on while it ran
        if (r.passed) {
            setShown({ kind: "done", text: `🎉 Mission complete! ${missions[ran.step].learned}` });
            setStars((s) => s + (ran.hint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        } else setShown({ kind: "result", run: r });
    }

    // ---------- the Python engine ----------
    function startWorker() {
        worker.current?.terminate();
        setEngine("loading");
        const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
        const w = new Worker(url);
        URL.revokeObjectURL(url);
        w.onmessage = (e: MessageEvent) => {
            const m = e.data;
            if (m.type === "ready") setEngine("ready");
            else if (m.type === "failed") setEngine("failed");
            else if (m.type === "result") {
                if (timer.current) clearTimeout(timer.current);
                finish(m.run as RunResult);
            }
        };
        worker.current = w;
    }

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- starting the external worker is the point of this effect
        startWorker();
        return () => {
            worker.current?.terminate();
            if (timer.current) clearTimeout(timer.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function run() {
        if (phase !== "play" || engine !== "ready" || shown.kind === "running") return;
        running.current = { step, hint: showHint };
        setShown({ kind: "running" });
        worker.current?.postMessage({ code, check: mission.check });
        timer.current = setTimeout(() => {
            setShown({ kind: "timeout" });
            startWorker(); // the old worker is stuck in a loop
        }, RUN_TIMEOUT_MS);
    }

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
    }, [SAVE_KEY, missions.length]);

    useEffect(() => {
        if (step === 0 && stars === 0) return;
        localStorage.setItem(SAVE_KEY, JSON.stringify({ step, stars, quizStars }));
    }, [step, stars, quizStars, SAVE_KEY]);

    // ---------- navigation ----------
    function goTo(index: number, keep?: Saved) {
        setStep(index);
        setPhase("play");
        setCode(missions[index].starter);
        setShown({ kind: "idle" });
        setShowHint(false);
        setPicked(null);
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

    // ---------- the editor ----------
    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        const edit = (text: string, caret: number) => {
            e.preventDefault();
            setCode(value.slice(0, a) + text + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + caret, a + caret));
        };
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            run();
        } else if (e.key === "Tab" && !e.shiftKey) edit("    ", 4);
        else if (e.key === "Enter") {
            // keep the indentation of the current line, and add 4 after a colon
            const line = value.slice(value.lastIndexOf("\n", a - 1) + 1, a);
            const indent = /^ */.exec(line)![0] + (line.trimEnd().endsWith(":") ? "    " : "");
            edit("\n" + indent, 1 + indent.length);
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading={p.doneHeading}
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <>
                        {p.doneActions}
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Play again
                        </button>
                    </>
                }
            />
        );
    }

    const run_ = shown.kind === "result" ? shown.run : null;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon={p.icon}
                title={p.title}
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
                extra={p.link}
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="You can start any world. Each mission is a small program on its own."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[36rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
                    <MissionCard
                        mission={mission}
                        worlds={WORLDS}
                        step={step}
                        total={missions.length}
                        phase={phase}
                        hint={mission.hint}
                        hintIsCommand={false}
                        showHint={showHint}
                        onShowHint={() => setShowHint(true)}
                        onUseHint={() => {}}
                        picked={picked}
                        onAnswer={answer}
                        onNext={nextMission}
                        hintAction={{ label: "✏ Write the code for me", onClick: () => setCode(mission.solution) }}
                    />
                    <section aria-label="Output" aria-live="polite" className="min-h-40 flex-1 overflow-y-auto rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-4 font-mono text-[13px] leading-relaxed text-[#e2e8f0]">
                        {engine === "loading" && <div className="text-[#fde68a]">⏳ Loading Python (about 10 MB the first time, then it is cached)…</div>}
                        {engine === "failed" && (
                            <div className="text-[#fca5a5]">
                                Python could not load. It needs an internet connection the first time.{" "}
                                <button type="button" onClick={startWorker} className="underline">
                                    Try again
                                </button>
                            </div>
                        )}
                        {engine === "ready" && shown.kind === "idle" && <div className="text-[#94a3b8]">Write your code, then press ▶ Run &amp; check. Hidden tests run your code and tell you what to fix. Some also check that it is fast enough.</div>}
                        {shown.kind === "running" && <div className="text-[#94a3b8]">Running the tests…</div>}
                        {shown.kind === "timeout" && <div className="text-[#fca5a5]">⏱ Your code ran for more than 8 seconds, so I stopped it. Is there a loop that never ends, or one inside another?</div>}
                        {run_ && (
                            <>
                                {run_.output && <div className="whitespace-pre-wrap break-words">{run_.output}</div>}
                                {run_.error && <div className="mt-2 whitespace-pre-wrap text-[#fca5a5]">❌ {run_.error}</div>}
                                {!run_.error && !run_.passed && <div className="mt-2 whitespace-pre-wrap text-[#fde68a]">🤔 {run_.message}</div>}
                            </>
                        )}
                        {shown.kind === "done" && <div className="mt-2 text-[#86efac]">{shown.text}</div>}
                    </section>
                </div>

                <section aria-label="Code editor" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex items-center gap-2 bg-[#1e293b] px-4 py-2">
                        <span className="size-3 rounded-full bg-[#f87171]" />
                        <span className="size-3 rounded-full bg-[#fbbf24]" />
                        <span className="size-3 rounded-full bg-[#4ade80]" />
                        <span className="ml-2 font-mono text-sm text-[#94a3b8]">{p.fileName}</span>
                    </div>
                    <textarea
                        ref={editor}
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        onKeyDown={onKeyDown}
                        disabled={phase !== "play"}
                        aria-label="Python code"
                        autoFocus
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        className="min-h-60 flex-1 resize-none bg-transparent p-4 font-mono text-[14px] leading-relaxed outline-none disabled:opacity-60"
                    />
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                        <button type="button" onClick={run} disabled={phase !== "play" || engine !== "ready" || shown.kind === "running"} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                            {shown.kind === "running" ? "Running…" : "▶ Run & check"}
                        </button>
                        <button type="button" onClick={() => setCode(mission.starter)} disabled={phase !== "play"} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b] disabled:opacity-40">
                            ↺ Reset code
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter to run · Tab indents</span>
                    </div>
                </section>
            </div>
        </div>
    );
}
