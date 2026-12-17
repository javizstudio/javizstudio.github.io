"use client";

import { useEffect, useRef, useState } from "react";
import { HARNESS, type RunResult } from "../python-captain/harness";
import { WORLDS, missions, rankFor, worldStart } from "../python-captain/missions";
import { pickBugs, scoreFor, type Bug } from "../python-captain/bugs";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase, type SimIncidentRun } from "./sim";
import { PythonBugCard } from "./PythonBugCard";

type Saved = { step: number; stars: number; quizStars: number };
type Engine = "loading" | "ready" | "failed";
type Shown = { kind: "idle" } | { kind: "running" } | { kind: "result"; run: RunResult } | { kind: "timeout" } | { kind: "done"; text: string };

type Mode = "course" | "bugs" | "play";
type BugRun = SimIncidentRun<Bug>;
const BUG_ROUNDS = 5;
const PLAY_EXAMPLES = [
    { title: "Loop", code: `for i in range(1, 6):\n    print(i, "squared is", i * i)\n` },
    { title: "Ask a question", code: `name = input("Your name? ")\nage = int(input("Your age? "))\nprint(f"{name} will be {age + 10} in ten years.")\n`, stdin: "Ada\n36" },
    { title: "A class", code: `class Cat:\n    def __init__(self, name):\n        self.name = name\n\n    def speak(self):\n        return f"{self.name} says meow"\n\nprint(Cat("Tom").speak())\n` },
];
const PLAY_STARTER = `# Free play: write any Python and press Run.\nprint("Hello from Python!")\n`;
const SAVE_KEY = "python-captain-progress-v1";
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
const RUN_TIMEOUT_MS = 5000;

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

export default function PythonCaptain() {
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
    const [mode, setMode] = useState<Mode>("course");
    const [bug, setBug] = useState<BugRun | null>(null);
    const [nowMs, setNowMs] = useState(0);
    const [playInput, setPlayInput] = useState("");
    const courseCode = useRef<string | null>(null);
    const playCode = useRef(PLAY_STARTER);
    const worker = useRef<Worker | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    // the mission that was running when a result arrived
    const running = useRef({ mode: "course" as Mode, step: 0, round: 0, hint: false });

    const mission = missions[Math.min(step, missions.length - 1)];
    // The worker callback outlives renders, so it reads the current step from here
    const current = useRef({ mode, step, phase, round: -1, open: false });
    useEffect(() => {
        current.current = { mode, step, phase, round: bug?.round ?? -1, open: !!bug && !bug.endedAt && !bug.finished };
    });
    const bugOpen = !!bug && !bug.endedAt && !bug.finished;
    const canRun = mode === "play" || (mode === "bugs" && bugOpen) || (mode === "course" && phase === "play");

    function finish(r: RunResult) {
        const ran = running.current;
        const cur = current.current;
        if (ran.mode !== cur.mode) return; // the player switched mode while it ran
        if (ran.mode === "play") return setShown({ kind: "result", run: r });
        if (ran.mode === "bugs") {
            if (ran.round !== cur.round || !cur.open) return;
            if (!r.passed) return setShown({ kind: "result", run: r });
            const now = Date.now();
            setNowMs(now);
            setShown({ kind: "done", text: "✅ All tests pass. The bug is fixed!" });
            setBug((b) => {
                if (!b || b.endedAt || b.round !== ran.round) return b;
                const inc = b.list[b.round];
                const seconds = Math.round((now - b.startedAt) / 1000);
                const points = scoreFor(seconds, b.hint);
                return { ...b, endedAt: now, results: [...b.results, { id: inc.id, alert: inc.alert, seconds, hint: b.hint, points, gaveUp: false }] };
            });
            return;
        }
        if (ran.step !== cur.step || cur.phase !== "play") return; // moved on while it ran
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
        if (!canRun || engine !== "ready" || shown.kind === "running") return;
        const b = bug && bugOpen ? bug.list[bug.round] : null;
        running.current = { mode, step, round: bug?.round ?? -1, hint: mode === "bugs" ? !!bug?.hint : showHint };
        setShown({ kind: "running" });
        const req =
            mode === "play"
                ? { code, check: "", stdin: playInput ? playInput.split("\n") : [] }
                : mode === "bugs" && b
                  ? { code, check: b.check, stdin: b.stdin }
                  : { code, check: mission.check, stdin: mission.stdin };
        worker.current?.postMessage(req);
        timer.current = setTimeout(() => {
            setShown({ kind: "timeout" });
            startWorker(); // the old worker is stuck in the loop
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
    }, []);

    useEffect(() => {
        if (step === 0 && stars === 0) return;
        localStorage.setItem(SAVE_KEY, JSON.stringify({ step, stars, quizStars }));
    }, [step, stars, quizStars]);

    // ---------- navigation ----------
    function goTo(index: number, keep?: Saved) {
        setMode("course");
        setBug(null);
        setStep(index);
        setPhase("play");
        setCode(missions[index].starter);
        setShown({ kind: "idle" });
        setShowHint(false);
        setPicked(null);
        setStars(keep?.stars ?? 0);
        setQuizStars(keep?.quizStars ?? 0);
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
        const next = step + 1;
        setStep(next);
        setPhase("play");
        setCode(missions[next].starter);
        setShown({ kind: "idle" });
        setShowHint(false);
        setPicked(null);
        setTimeout(() => editor.current?.focus(), 0);
    }

    // ---------- bug hunt and free play ----------
    function startBugs() {
        if (mode === "course") courseCode.current = code;
        const list = pickBugs(BUG_ROUNDS);
        const now = Date.now();
        setMode("bugs");
        setBug({ list, round: 0, startedAt: now, hint: false, results: [] });
        setNowMs(now);
        setCode(list[0].starter);
        setShown({ kind: "idle" });
    }

    function nextBug() {
        if (!bug) return;
        if (bug.round + 1 >= bug.list.length) return setBug({ ...bug, finished: true });
        const now = Date.now();
        setBug({ ...bug, round: bug.round + 1, startedAt: now, hint: false, endedAt: undefined, gaveUp: undefined });
        setNowMs(now);
        setCode(bug.list[bug.round + 1].starter);
        setShown({ kind: "idle" });
    }

    function giveUpBug() {
        if (!bug || bug.endedAt) return;
        const inc = bug.list[bug.round];
        const now = Date.now();
        setBug({ ...bug, endedAt: now, gaveUp: true, results: [...bug.results, { id: inc.id, alert: inc.alert, seconds: Math.round((now - bug.startedAt) / 1000), hint: bug.hint, points: 0, gaveUp: true }] });
        setCode(inc.solution);
        setShown({ kind: "idle" });
    }

    function startPlay() {
        if (mode === "course") courseCode.current = code;
        setMode("play");
        setBug(null);
        setCode(playCode.current);
        setShown({ kind: "idle" });
    }

    function leaveMode() {
        if (mode === "play") playCode.current = code;
        setMode("course");
        setBug(null);
        setCode(courseCode.current ?? mission.starter);
        setShown({ kind: "idle" });
        setTimeout(() => editor.current?.focus(), 0);
    }

    // the bug hunt timer
    useEffect(() => {
        if (mode !== "bugs") return;
        const id = setInterval(() => setNowMs(Date.now()), 1000);
        return () => clearInterval(id);
    }, [mode]);

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        goTo(0);
    }

    // ---------- the editor ----------
    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        const edit = (text: string, caret: number, from = a, to = b) => {
            e.preventDefault();
            setCode(value.slice(0, from) + text + value.slice(to));
            requestAnimationFrame(() => el.setSelectionRange(from + caret, from + caret));
        };
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            run();
        } else if (e.key === "Tab" && !e.shiftKey) edit("    ", 4);
        else if (e.key === "Enter") {
            // keep the indentation of the current line, and add 4 after a colon
            const lineStart = value.lastIndexOf("\n", a - 1) + 1;
            const line = value.slice(lineStart, a);
            const indent = /^ */.exec(line)![0] + (line.trimEnd().endsWith(":") ? "    " : "");
            edit("\n" + indent, 1 + indent.length);
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done" && mode === "course") {
        return (
            <CourseDone
                heading="You're a Python Hero!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <>
                        <button type="button" onClick={startBugs} className="btn-chunky btn-chunky-primary">
                            🐛 Bug hunt
                        </button>
                        <button type="button" onClick={startPlay} className="btn-chunky btn-chunky-primary">
                            🧪 Free play
                        </button>
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Play again
                        </button>
                    </>
                }
            />
        );
    }

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🐍"
                title="Python Captain"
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
                    mode === "course" ? (
                        <>
                            <button type="button" onClick={startBugs} className="rounded-full border-2 border-[#dc2626] bg-[#fee2e2] px-3 py-1 text-sm font-semibold text-[#991b1b] hover:bg-[#fecaca]" title="5 random buggy programs. Fix them fast. A hint costs 30 points.">
                                🐛 Bug hunt
                            </button>
                            <button type="button" onClick={startPlay} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Write and run any Python you like">
                                🧪 Free play
                            </button>
                        </>
                    ) : (
                        <button type="button" onClick={leaveMode} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            ↩ Back to course
                        </button>
                    )
                }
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
                    {mode === "bugs" && bug ? (
                        <PythonBugCard run={bug} nowMs={nowMs} onHint={() => setBug({ ...bug, hint: true })} onGiveUp={giveUpBug} onNext={nextBug} onAgain={startBugs} onLeave={leaveMode} />
                    ) : mode === "play" ? (
                        <section className="card-pop shrink-0 p-4">
                            <h2 className="text-lg font-bold">🧪 Free play</h2>
                            <p className="text-sm text-muted-foreground">Write any Python and run it. Nothing is checked and nothing is saved to your score.</p>
                            <div className="mt-2 flex flex-wrap gap-2">
                                {PLAY_EXAMPLES.map((ex) => (
                                    <button
                                        key={ex.title}
                                        type="button"
                                        onClick={() => {
                                            setCode(ex.code);
                                            setPlayInput(ex.stdin ?? "");
                                            setShown({ kind: "idle" });
                                        }}
                                        className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent"
                                    >
                                        {ex.title}
                                    </button>
                                ))}
                            </div>
                            <label className="mt-3 block text-sm font-semibold">
                                Answers for input(), one per line
                                <textarea value={playInput} onChange={(e) => setPlayInput(e.target.value)} rows={2} spellCheck={false} className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm" />
                            </label>
                        </section>
                    ) : (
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
                    )}
                    <OutputPanel
                        shown={shown}
                        engine={engine}
                        onRetry={startWorker}
                        verdict={mode !== "play"}
                        idle={mode === "play" ? "Write some Python and press ▶ Run. What it prints shows up here." : "Write your code, then press ▶ Run & check."}
                    />
                </div>

                <section aria-label="Code editor" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex items-center gap-2 bg-[#1e293b] px-4 py-2">
                        <span className="size-3 rounded-full bg-[#f87171]" />
                        <span className="size-3 rounded-full bg-[#fbbf24]" />
                        <span className="size-3 rounded-full bg-[#4ade80]" />
                        <span className="ml-2 font-mono text-sm text-[#94a3b8]">{mode === "bugs" ? "buggy.py" : mode === "play" ? "playground.py" : "main.py"}</span>
                    </div>
                    <textarea
                        ref={editor}
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        onKeyDown={onKeyDown}
                        disabled={!canRun}
                        aria-label="Python code"
                        autoFocus
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        className="min-h-60 flex-1 resize-none bg-transparent p-4 font-mono text-[14px] leading-relaxed outline-none disabled:opacity-60"
                    />
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                        <button type="button" onClick={run} disabled={!canRun || engine !== "ready" || shown.kind === "running"} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                            {shown.kind === "running" ? "Running…" : mode === "play" ? "▶ Run" : "▶ Run & check"}
                        </button>
                        <button type="button" onClick={() => setCode(mode === "play" ? PLAY_STARTER : mode === "bugs" && bug ? bug.list[bug.round].starter : mission.starter)} disabled={!canRun} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b] disabled:opacity-40">
                            ↺ Reset code
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter to run · Tab indents</span>
                    </div>
                </section>
            </div>
        </div>
    );
}

function OutputPanel({ shown, engine, idle, verdict, onRetry }: { shown: Shown; engine: Engine; idle: string; verdict: boolean; onRetry: () => void }) {
    const run = shown.kind === "result" ? shown.run : null;
    return (
        <section aria-label="Output" aria-live="polite" className="min-h-40 flex-1 overflow-y-auto rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-4 font-mono text-[13px] leading-relaxed text-[#e2e8f0]">
            {engine === "loading" && <div className="text-[#fde68a]">⏳ Loading Python (about 10 MB the first time, then it is cached)…</div>}
            {engine === "failed" && (
                <div className="text-[#fca5a5]">
                    Python could not load. It needs an internet connection the first time.{" "}
                    <button type="button" onClick={onRetry} className="underline">
                        Try again
                    </button>
                </div>
            )}
            {engine === "ready" && shown.kind === "idle" && <div className="text-[#94a3b8]">{idle}</div>}
            {shown.kind === "running" && <div className="text-[#94a3b8]">Running…</div>}
            {shown.kind === "timeout" && <div className="text-[#fca5a5]">⏱ Your code ran for more than 5 seconds, so I stopped it. Is there a loop that never ends?</div>}
            {run && (
                <>
                    {run.output && <div className="whitespace-pre-wrap break-words">{run.output}</div>}
                    {run.error && <div className="mt-2 whitespace-pre-wrap text-[#fca5a5]">❌ {run.error}</div>}
                    {verdict && !run.error && !run.passed && <div className="mt-2 whitespace-pre-wrap text-[#fde68a]">🤔 {run.message}</div>}
                </>
            )}
            {shown.kind === "done" && <div className="mt-2 text-[#86efac]">{shown.text}</div>}
        </section>
    );
}
