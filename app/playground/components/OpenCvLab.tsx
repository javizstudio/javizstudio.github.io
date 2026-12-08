"use client";

import { useEffect, useRef, useState } from "react";
import { describeFatal } from "../opencv-lab/fatal";
import type { PeekResult, RunResult } from "../opencv-lab/harness";
import { WORLDS, missions, rankFor, worldStart } from "../opencv-lab/missions";
import { DOWNLOAD_NOTE, WORKER_SOURCE } from "../opencv-lab/worker-source";
import { CheatSheet, Pictures } from "./opencv/Panels";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Engine = "loading" | "ready" | "failed";
type Tab = "code" | "cheat";
type Panel = { kind: "idle" } | { kind: "running" } | { kind: "timeout" } | { kind: "crash"; text: string } | { kind: "result"; run: RunResult } | { kind: "done"; run: RunResult; text: string };

const SAVE_KEY = "opencv-lab-v1";
const RUN_TIMEOUT_MS = 8000;

export default function OpenCvLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(missions[0].starter);
    const [panel, setPanel] = useState<Panel>({ kind: "idle" });
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [engine, setEngine] = useState<Engine>("loading");
    const [restarted, setRestarted] = useState(false);
    const [tab, setTab] = useState<Tab>("code");
    const [peek, setPeek] = useState<(PeekResult & { scene: string }) | null>(null);
    const worker = useRef<Worker | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const running = useRef({ step: 0, hint: false });
    const peeking = useRef("");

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
            setPanel({ kind: "done", run: r, text: `🎉 Mission complete! ${missions[ran.step].learned}` });
            setStars((s) => s + (ran.hint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        } else setPanel({ kind: "result", run: r });
    }

    // ---------- the Python engine ----------
    function startWorker(again = false) {
        worker.current?.terminate();
        setEngine("loading");
        setRestarted(again);
        const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
        const w = new Worker(url);
        URL.revokeObjectURL(url);
        w.onmessage = (e: MessageEvent) => {
            const m = e.data;
            if (m.type === "ready") setEngine("ready");
            else if (m.type === "failed") setEngine("failed");
            else if (m.type === "fatal") {
                // A failed OpenCV check cannot be caught in Python (it is fatal in Pyodide). Explain it and start a fresh worker.
                if (timer.current) clearTimeout(timer.current);
                if (running.current.step === current.current.step && current.current.phase === "play") setPanel({ kind: "crash", text: describeFatal(String(m.message), Number(m.line) || null).text });
                startWorker(true);
            } else if (m.type === "result") {
                if (m.op === "peek") {
                    setPeek({ scene: peeking.current, ...(m.run as PeekResult) });
                    return;
                }
                if (timer.current) clearTimeout(timer.current);
                finish(m.run as RunResult);
            }
        };
        worker.current = w;
    }

    useEffect(() => {
        startWorker();
        return () => {
            worker.current?.terminate();
            if (timer.current) clearTimeout(timer.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Ask for the pictures of the mission (and again after a restart)
    useEffect(() => {
        if (engine !== "ready") return;
        peeking.current = mission.scene;
        worker.current?.postMessage({ op: "peek", scene: mission.scene });
    }, [engine, mission.scene]);

    function run() {
        if (engine !== "ready" || panel.kind === "running") return;
        running.current = { step, hint: showHint };
        setPanel({ kind: "running" });
        worker.current?.postMessage({ op: "run", code, solution: mission.solution, scene: mission.scene, check: mission.check });
        timer.current = setTimeout(() => {
            setPanel({ kind: "timeout" });
            startWorker(true); // the old worker is stuck in a loop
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
        if (timer.current) clearTimeout(timer.current);
        setStep(index);
        setPhase("play");
        setCode(missions[index].starter);
        setPanel({ kind: "idle" });
        setShowHint(false);
        setPicked(null);
        setTab("code");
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
            setCode(value.slice(0, a) + "    " + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + 4, a + 4));
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Vision Master!"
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
        );
    }

    const shownRun = panel.kind === "result" || panel.kind === "done" ? panel.run : null;
    const ready = peek && peek.scene === mission.scene ? peek : null;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="👁"
                title="OpenCV Lab"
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
            />
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Each run starts from a fresh picture, so you can start anywhere."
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
                        hintAction={{
                            label: "✏ Write the code for me",
                            onClick: () => {
                                setCode(mission.solution);
                                setTab("code");
                            },
                        }}
                    />
                    <section aria-label="Result" aria-live="polite" className="flex min-h-48 flex-1 flex-col gap-2 overflow-y-auto rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                        {engine === "loading" && (
                            <p className="text-[#fde68a]">
                                {restarted ? "⏳ Restarting Python, one moment… (it is already downloaded, so this is quick)" : `⏳ Loading Python, NumPy and OpenCV, ${DOWNLOAD_NOTE}…`}
                            </p>
                        )}
                        {engine === "failed" && (
                            <p className="text-[#fca5a5]">
                                Python could not load. It needs an internet connection the first time.{" "}
                                <button type="button" onClick={() => startWorker()} className="underline">
                                    Try again
                                </button>
                            </p>
                        )}
                        {panel.kind === "idle" && engine === "ready" && <p className="text-[#94a3b8]">Write OpenCV code on the right and press ▶ Run. Put your answer in a variable called result. I show your picture next to the original and check it.</p>}
                        {panel.kind === "idle" && ready && (
                            <>
                                <Pictures inputs={ready.inputs} />
                                <ul className="font-mono text-[12px] text-[#94a3b8]">
                                    {ready.vars.map((v) => (
                                        <li key={v}>{v}</li>
                                    ))}
                                </ul>
                            </>
                        )}
                        {panel.kind === "running" && <p className="text-[#94a3b8]">Running…</p>}
                        {panel.kind === "timeout" && <p className="text-[#fca5a5]">⏱ That took longer than 8 seconds, so I stopped it. Is there a loop that never ends? Python is restarting, one moment.</p>}
                        {panel.kind === "crash" && (
                            <>
                                <p className="whitespace-pre-wrap font-mono text-[#fca5a5]">❌ {panel.text}</p>
                                <p className="text-xs text-[#94a3b8]">OpenCV could not recover from that mistake, so Python restarts for a moment. Your code is still in the editor.</p>
                            </>
                        )}
                        {shownRun && (
                            <>
                                {panel.kind === "done" && <p className="whitespace-pre-wrap text-[#86efac]">{panel.text}</p>}
                                {shownRun.error && <p className="whitespace-pre-wrap font-mono text-[#fca5a5]">❌ {shownRun.error}</p>}
                                {shownRun.message && <p className="whitespace-pre-wrap text-[#fde68a]">🤔 {shownRun.message}</p>}
                                {shownRun.output && <pre className="max-h-24 overflow-auto rounded-xl border border-[#334155] bg-[#111c33] p-2 font-mono text-[12.5px] text-[#cbd5e1]">{shownRun.output}</pre>}
                                <Pictures inputs={shownRun.inputs} got={shownRun.got} want={shownRun.want} />
                                {shownRun.text !== null && (
                                    <>
                                        <p className="text-xs font-semibold text-[#94a3b8]">Your result</p>
                                        <pre className="overflow-auto rounded-xl border border-[#334155] bg-[#111c33] p-3 font-mono text-[13px] text-[#fde68a]">{shownRun.text}</pre>
                                    </>
                                )}
                            </>
                        )}
                    </section>
                </div>

                <section aria-label="Code" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-2">
                        {(["code", "cheat"] as const).map((t) => (
                            <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === t ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                {t === "code" ? "✏ answer.py" : "📖 Cheat sheet"}
                            </button>
                        ))}
                        <span className="ml-auto hidden text-xs text-[#64748b] sm:inline">OpenCV 4 + NumPy</span>
                    </div>
                    {tab === "code" ? (
                        <>
                            <textarea ref={editor} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKeyDown} aria-label="Python code" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-h-60 flex-1 resize-none bg-transparent p-4 font-mono text-[14px] leading-relaxed outline-none" />
                            <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                                <button type="button" onClick={run} disabled={engine !== "ready" || panel.kind === "running"} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                                    {panel.kind === "running" ? "Running…" : "▶ Run"}
                                </button>
                                <button type="button" onClick={() => setCode(mission.starter)} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                                    ↺ Reset
                                </button>
                                <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs · cv2 and np are ready · each Run starts from a fresh picture</span>
                            </div>
                        </>
                    ) : (
                        <CheatSheet />
                    )}
                </section>
            </div>
        </div>
    );
}
