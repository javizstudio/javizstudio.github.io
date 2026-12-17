"use client";

import { useEffect, useRef, useState } from "react";
import { TABLE_INFO } from "../pandas-dojo/data";
import { HARNESS, type RunResult, type Shown } from "../pandas-dojo/harness";
import { WORLDS, missions, rankFor, worldStart } from "../pandas-dojo/missions";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Engine = "loading" | "ready" | "failed";
type Tab = "code" | "data";
type Panel = { kind: "idle" } | { kind: "running" } | { kind: "timeout" } | { kind: "result"; run: RunResult } | { kind: "done"; run: RunResult; text: string } | { kind: "peek"; table: string; shown: Shown | null };

const SAVE_KEY = "pandas-dojo-v1";
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
const RUN_TIMEOUT_MS = 8000;

// Real Python and pandas (Pyodide) run in a Web Worker, so an endless loop can be stopped without freezing the page.
const WORKER_SOURCE = `
importScripts(${JSON.stringify(PYODIDE + "pyodide.js")});
const ready = loadPyodide({ indexURL: ${JSON.stringify(PYODIDE)} }).then(async (py) => {
  await py.loadPackage("pandas");
  py.runPython(${JSON.stringify(HARNESS)});
  postMessage({ type: "ready" });
  return py;
});
ready.catch((e) => postMessage({ type: "failed", message: String(e) }));
onmessage = async (e) => {
  const py = await ready;
  py.globals.set("_req", JSON.stringify(e.data));
  postMessage({ type: "result", op: e.data.op, run: JSON.parse(py.runPython("handle_json(_req)")) });
};
`;

function Cell({ v }: { v: string | number | boolean | null }) {
    if (v === null) return <span className="italic text-[#64748b]">NaN</span>;
    if (typeof v === "boolean") return <span className="text-[#c4b5fd]">{String(v)}</span>;
    return <>{String(v)}</>;
}

function ResultTable({ t }: { t: Extract<Shown, { kind: "table" }> }) {
    return (
        <div className="overflow-auto rounded-xl border border-[#334155]">
            <table className="w-full border-collapse font-mono text-[12.5px]">
                <thead className="sticky top-0 bg-[#1e293b] text-left text-[#93c5fd]">
                    <tr>
                        <th className="border-b border-[#334155] px-2 py-1 font-semibold text-[#64748b]">{t.defaultIndex ? "" : (t.indexName ?? "index")}</th>
                        {t.columns.map((c, i) => (
                            <th key={i} className="border-b border-[#334155] px-2 py-1 font-semibold">
                                {c}
                                <span className="block text-[10px] font-normal text-[#64748b]">{t.dtypes[i]}</span>
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {t.rows.map((r, i) => (
                        <tr key={i} className="odd:bg-[#0f172a] even:bg-[#111c33]">
                            <th className="border-b border-[#1e293b] px-2 py-0.5 text-left font-normal text-[#64748b]">{t.index[i] === null ? "NaN" : String(t.index[i])}</th>
                            {r.map((v, j) => (
                                <td key={j} className={`whitespace-nowrap border-b border-[#1e293b] px-2 py-0.5 ${typeof v === "number" ? "text-right text-[#fde68a]" : ""}`}>
                                    <Cell v={v} />
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function ShownView({ shown }: { shown: Shown }) {
    if (shown.kind === "value") return <pre className="overflow-auto rounded-xl border border-[#334155] bg-[#111c33] p-3 font-mono text-[13px] text-[#fde68a]">{shown.text}</pre>;
    return (
        <>
            <p className="text-xs text-[#94a3b8]">
                {shown.total} row{shown.total === 1 ? "" : "s"} × {shown.columns.length} column{shown.columns.length === 1 ? "" : "s"}
                {shown.total > shown.rows.length ? ` (showing the first ${shown.rows.length})` : ""}
            </p>
            <div className="min-h-0 flex-1 overflow-auto">
                <ResultTable t={shown} />
            </div>
        </>
    );
}

export default function PandasDojo() {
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
                if (m.op === "peek") {
                    setPanel({ kind: "peek", table: peeking.current, shown: (m.run as { shown: Shown | null }).shown });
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
        if (engine !== "ready" || panel.kind === "running") return;
        running.current = { step, hint: showHint };
        setPanel({ kind: "running" });
        worker.current?.postMessage({ op: "run", code, solution: mission.solution, check: mission.check });
        timer.current = setTimeout(() => {
            setPanel({ kind: "timeout" });
            startWorker(); // the old worker is stuck in a loop
        }, RUN_TIMEOUT_MS);
    }

    /** Show the first rows of a table, without checking anything */
    function peek(table: string) {
        if (engine !== "ready" || panel.kind === "running") return;
        peeking.current = table;
        worker.current?.postMessage({ op: "peek", table });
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
                heading="You're a Pandas Black Belt!"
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
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🐼"
                title="Pandas Dojo"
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
                    rebuildNote="Each run starts from fresh tables, so you can start anywhere."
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
                    <section aria-label="Result" aria-live="polite" className="flex min-h-48 flex-1 flex-col gap-2 overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                        {engine === "loading" && <p className="text-[#fde68a]">⏳ Loading Python and pandas, about 10 MB the first time…</p>}
                        {engine === "failed" && (
                            <p className="text-[#fca5a5]">
                                Python could not load. It needs an internet connection the first time.{" "}
                                <button type="button" onClick={startWorker} className="underline">
                                    Try again
                                </button>
                            </p>
                        )}
                        {engine === "ready" && panel.kind === "idle" && <p className="text-[#94a3b8]">Write pandas code on the right and press ▶ Run. Put your answer in a variable called result. I show it here and check it. The Data tab lists the tables you can use.</p>}
                        {panel.kind === "running" && <p className="text-[#94a3b8]">Running…</p>}
                        {panel.kind === "timeout" && <p className="text-[#fca5a5]">⏱ That took longer than 8 seconds, so I stopped it. Is there a loop that never ends? Python is restarting, one moment.</p>}
                        {panel.kind === "peek" && (
                            <>
                                <p className="text-xs text-[#94a3b8]">The first rows of {panel.table}. (Peeking does not count as an answer.)</p>
                                {panel.shown && <ShownView shown={panel.shown} />}
                            </>
                        )}
                        {shownRun && (
                            <>
                                {panel.kind === "done" && <p className="whitespace-pre-wrap text-[#86efac]">{panel.text}</p>}
                                {shownRun.error && <p className="whitespace-pre-wrap font-mono text-[#fca5a5]">❌ {shownRun.error}</p>}
                                {shownRun.message && <p className="whitespace-pre-wrap text-[#fde68a]">🤔 {shownRun.message}</p>}
                                {shownRun.output && <pre className="max-h-24 overflow-auto rounded-xl border border-[#334155] bg-[#111c33] p-2 font-mono text-[12.5px] text-[#cbd5e1]">{shownRun.output}</pre>}
                                {shownRun.shown && (
                                    <>
                                        <p className="text-xs font-semibold text-[#94a3b8]">Your result</p>
                                        <ShownView shown={shownRun.shown} />
                                    </>
                                )}
                            </>
                        )}
                    </section>
                </div>

                <section aria-label="Code" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-2">
                        {(["code", "data"] as const).map((t) => (
                            <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === t ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                {t === "code" ? "✏ answer.py" : "🗂 Data"}
                            </button>
                        ))}
                        <span className="ml-auto text-xs text-[#64748b]">pandas + numpy</span>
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
                                <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs · pd and np are ready · each Run starts from fresh tables</span>
                            </div>
                        </>
                    ) : (
                        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
                            {TABLE_INFO.map((t) => (
                                <div key={t.name} className="rounded-xl border border-[#334155] p-3">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <code className="font-bold text-[#93c5fd]">{t.name}</code>
                                        <span className="text-xs text-[#94a3b8]">{t.about}</span>
                                        <button type="button" onClick={() => peek(t.name)} disabled={engine !== "ready" || panel.kind === "running"} className="ml-auto rounded-full border border-[#475569] px-2 py-0.5 text-xs hover:bg-[#1e293b] disabled:opacity-40">
                                            👀 Peek
                                        </button>
                                    </div>
                                    <ul className="mt-1 grid grid-cols-1 gap-x-4 font-mono text-[12.5px] sm:grid-cols-2">
                                        {t.columns.map(([c, about]) => (
                                            <li key={c}>
                                                <span className="text-[#e2e8f0]">{c}</span> <span className="text-[#64748b]">{about}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
