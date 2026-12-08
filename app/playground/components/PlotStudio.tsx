"use client";

import { useEffect, useRef, useState } from "react";
import { DATA_INFO } from "../plot-studio/data";
import { HARNESS, type RunResult } from "../plot-studio/harness";
import { WORLDS, missions, rankFor, worldStart } from "../plot-studio/missions";
import { CheatSheet } from "./plot/CheatSheet";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Engine = "loading" | "ready" | "failed";
type Tab = "code" | "data" | "cheat";
type Panel = { kind: "idle" } | { kind: "running" } | { kind: "timeout" } | { kind: "result"; run: RunResult } | { kind: "done"; run: RunResult; text: string };

const SAVE_KEY = "plot-studio-v1";
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
const RUN_TIMEOUT_MS = 8000;

// Real Python, NumPy and matplotlib (Pyodide) run in a Web Worker, so an endless loop can be stopped without freezing the page.
// pandas is only downloaded when a mission needs it. matplotlib draws with the Agg backend (pictures in memory, no window).
const WORKER_SOURCE = `
importScripts(${JSON.stringify(PYODIDE + "pyodide.js")});
const ready = loadPyodide({ indexURL: ${JSON.stringify(PYODIDE)} }).then(async (py) => {
  await py.loadPackage(["numpy", "matplotlib"]);
  py.runPython(${JSON.stringify(HARNESS)});
  py.globals.set("_req", JSON.stringify({ op: "warm" }));
  py.runPython("handle_json(_req)");
  postMessage({ type: "ready" });
  return py;
});
ready.catch((e) => postMessage({ type: "failed", message: String(e) }));
let pandasReady = false;
onmessage = async (e) => {
  const py = await ready;
  if (e.data.pandas && !pandasReady) {
    postMessage({ type: "pandas" });
    await py.loadPackage("pandas");
    pandasReady = true;
  }
  py.globals.set("_req", JSON.stringify(e.data));
  postMessage({ type: "result", op: e.data.op, id: e.data.id, run: JSON.parse(py.runPython("handle_json(_req)")) });
};
`;

const png = (b64: string) => "data:image/png;base64," + b64;

function Figure({ title, src, empty }: { title: string; src: string | null; empty: string }) {
    return (
        <figure className="flex min-w-0 flex-col gap-1">
            <figcaption className="text-xs font-semibold text-[#94a3b8]">{title}</figcaption>
            <div className="flex min-h-32 items-center justify-center overflow-hidden rounded-xl border border-[#334155] bg-white">
                {src ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a data: URL made in the browser, there is nothing to optimise
                    <img src={src} alt={title} className="h-auto max-h-64 w-full object-contain" />
                ) : (
                    <p className="px-3 py-6 text-center text-xs text-[#64748b]">{empty}</p>
                )}
            </div>
        </figure>
    );
}

export default function PlotStudio() {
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
    const [tab, setTab] = useState<Tab>("code");
    const [target, setTarget] = useState<string | null>(null);
    const [preparing, setPreparing] = useState<"" | "pandas" | "target">("");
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
        if (r.target) setTarget(r.target);
        if (r.passed) {
            setPanel({ kind: "done", run: r, text: `🎉 Mission complete! ${missions[ran.step].learned}` });
            setStars((s) => s + (ran.hint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        } else setPanel({ kind: "result", run: r });
    }

    /** Ask for the target figure of a mission (the figure the solution draws) */
    function askTarget(index: number) {
        const m = missions[index];
        setPreparing(m.pandas ? "pandas" : "target");
        worker.current?.postMessage({ op: "target", id: index, solution: m.solution, pandas: !!m.pandas });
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
            if (m.type === "ready") {
                setEngine("ready");
                askTarget(current.current.step);
            } else if (m.type === "failed") setEngine("failed");
            else if (m.type === "pandas") setPreparing("pandas");
            else if (m.type === "result") {
                if (m.op === "target") {
                    if (m.id === current.current.step) {
                        setTarget((m.run as { target: string | null }).target);
                        setPreparing("");
                    }
                    return;
                }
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
        if (engine !== "ready" || panel.kind === "running" || preparing === "pandas") return;
        running.current = { step, hint: showHint };
        setPanel({ kind: "running" });
        worker.current?.postMessage({ op: "run", code, solution: mission.solution, check: mission.check, pandas: !!mission.pandas });
        timer.current = setTimeout(() => {
            setPanel({ kind: "timeout" });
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
        setTarget(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        current.current = { step: index, phase: "play" };
        if (engine === "ready") askTarget(index);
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
                heading="You're a Plot Master!"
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
    const mine = shownRun?.image ?? null;
    const tabs: [Tab, string][] = [
        ["code", "✏ answer.py"],
        ["data", "🗂 Data"],
        ["cheat", "📖 Cheat sheet"],
    ];
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="📈"
                title="Plot Studio"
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
                    rebuildNote="Each run starts from fresh data, so you can start anywhere."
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
                        {engine === "loading" && <p className="text-[#fde68a]">⏳ Loading Python, NumPy and matplotlib. This is about 50 MB the first time, and then your browser keeps it…</p>}
                        {engine === "failed" && (
                            <p className="text-[#fca5a5]">
                                Python could not load. It needs an internet connection the first time.{" "}
                                <button type="button" onClick={startWorker} className="underline">
                                    Try again
                                </button>
                            </p>
                        )}
                        {engine === "ready" && preparing === "pandas" && <p className="text-[#fde68a]">⏳ This mission uses pandas. Loading it now, about 24 MB the first time…</p>}
                        {engine === "ready" && panel.kind === "idle" && <p className="text-[#94a3b8]">Write matplotlib code on the right and press ▶ Run. I draw your figure next to the target figure and tell you what is different. plt and np are ready, and the Data tab lists the data.</p>}
                        {panel.kind === "running" && <p className="text-[#94a3b8]">Running…</p>}
                        {panel.kind === "timeout" && <p className="text-[#fca5a5]">⏱ That took longer than 8 seconds, so I stopped it. Is there a loop that never ends? Python is restarting, one moment.</p>}
                        {panel.kind === "done" && <p className="whitespace-pre-wrap text-[#86efac]">{panel.text}</p>}
                        {shownRun?.error && <p className="whitespace-pre-wrap font-mono text-[#fca5a5]">❌ {shownRun.error}</p>}
                        {shownRun?.message && <p className="whitespace-pre-wrap text-[#fde68a]">🤔 {shownRun.message}</p>}
                        <div className="grid grid-cols-2 gap-2">
                            <Figure title="Your figure" src={mine ? png(mine) : null} empty={panel.kind === "running" ? "Drawing…" : shownRun ? "No figure was made." : "Press ▶ Run to see your figure."} />
                            <Figure title="Target figure" src={target ? png(target) : null} empty={engine === "ready" ? "Drawing the target…" : "Waiting for Python…"} />
                        </div>
                        {shownRun?.output && <pre className="max-h-24 overflow-auto rounded-xl border border-[#334155] bg-[#111c33] p-2 font-mono text-[12.5px] text-[#cbd5e1]">{shownRun.output}</pre>}
                    </section>
                </div>

                <section aria-label="Code" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                        {tabs.map(([t, label]) => (
                            <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === t ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                {label}
                            </button>
                        ))}
                        <span className="ml-auto text-xs text-[#64748b]">matplotlib 3.5 + numpy</span>
                    </div>
                    {tab === "code" && (
                        <>
                            <textarea ref={editor} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKeyDown} aria-label="Python code" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-h-60 flex-1 resize-none bg-transparent p-4 font-mono text-[14px] leading-relaxed outline-none" />
                            <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                                <button type="button" onClick={run} disabled={engine !== "ready" || panel.kind === "running" || preparing === "pandas"} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                                    {panel.kind === "running" ? "Running…" : "▶ Run"}
                                </button>
                                <button type="button" onClick={() => setCode(mission.starter)} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                                    ↺ Reset
                                </button>
                                <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs · plt and np are ready · each Run starts fresh</span>
                            </div>
                        </>
                    )}
                    {tab === "data" && (
                        <div className="flex-1 space-y-2 overflow-y-auto p-4 text-sm">
                            <p className="text-[#94a3b8]">These names are ready in every mission. Use them instead of typing the numbers in: I check your code on a second set of data too.</p>
                            {DATA_INFO.map((d) => (
                                <div key={d.names} className="rounded-xl border border-[#334155] p-3">
                                    <code className="font-bold text-[#93c5fd]">{d.names}</code>
                                    <p className="text-xs text-[#94a3b8]">{d.about}</p>
                                    <code className="font-mono text-[12.5px] text-[#fde68a]">{d.example}</code>
                                </div>
                            ))}
                        </div>
                    )}
                    {tab === "cheat" && <CheatSheet />}
                </section>
            </div>
        </div>
    );
}
