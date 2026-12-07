"use client";

import { useEffect, useRef, useState } from "react";
import { BrowserSql } from "../sql-quest/browser-runner";
import { checkMission, type Table } from "../sql-quest/check";
import { TABLE_INFO } from "../sql-quest/data";
import { WORLDS, missions, rankFor, worldStart } from "../sql-quest/missions";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Shown = { kind: "idle" } | { kind: "running" } | { kind: "result"; table?: Table; error?: string; message?: string; ms?: number; passed?: boolean } | { kind: "failed"; text: string };
type Engine = "loading" | "ready" | "failed";
type Tab = "query" | "tables";

const SAVE_KEY = "sql-quest-progress-v1";
const SHOW_ROWS = 100;

function ResultTable({ t }: { t: Table }) {
    if (!t.columns.length) return null;
    return (
        <div className="overflow-auto rounded-xl border border-[#334155]">
            <table className="w-full border-collapse font-mono text-[12.5px]">
                <thead className="sticky top-0 bg-[#1e293b] text-left text-[#93c5fd]">
                    <tr>
                        {t.columns.map((c, i) => (
                            <th key={i} className="border-b border-[#334155] px-2 py-1 font-semibold">
                                {c}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {t.rows.slice(0, SHOW_ROWS).map((r, i) => (
                        <tr key={i} className="odd:bg-[#0f172a] even:bg-[#111c33]">
                            {r.map((v, j) => (
                                <td key={j} className={`whitespace-nowrap border-b border-[#1e293b] px-2 py-0.5 ${v === null ? "italic text-[#64748b]" : typeof v === "number" ? "text-right text-[#fde68a]" : ""}`}>
                                    {v === null ? "NULL" : typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : String(v)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default function SqlQuest() {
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
    const [tab, setTab] = useState<Tab>("query");
    const sql = useRef<BrowserSql | null>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const runId = useRef(0);
    const mission = missions[Math.min(step, missions.length - 1)];

    // ---------- the SQLite engine ----------
    useEffect(() => {
        const s = new BrowserSql();
        sql.current = s;
        s.warmUp().then(
            () => setEngine("ready"),
            () => setEngine("failed"),
        );
        return () => s.stop();
    }, []);

    function retryEngine() {
        setEngine("loading");
        sql.current?.warmUp().then(
            () => setEngine("ready"),
            () => setEngine("failed"),
        );
    }

    async function run() {
        if (engine !== "ready" || shown.kind === "running" || !sql.current) return;
        const id = ++runId.current;
        const at = step;
        const playing = phase === "play";
        const hinted = showHint;
        setShown({ kind: "running" });
        try {
            const t0 = performance.now();
            const v = await checkMission(mission, code, sql.current.runner);
            if (id !== runId.current || at !== step) return;
            const ms = performance.now() - t0;
            if (playing && v.passed) {
                setStars((n) => n + (hinted ? 1 : 2));
                setPhase("quiz");
                setPicked(null);
            }
            setShown({ kind: "result", table: v.shown, error: v.error, message: v.passed ? (playing ? `🎉 Mission complete! ${mission.learned}` : "✅ Still correct.") : v.message, ms, passed: v.passed });
        } catch (e) {
            if (id !== runId.current) return;
            setShown({ kind: "failed", text: (e as Error).message });
        }
    }

    /** Show the first rows of a table, without checking anything */
    async function peek(table: string) {
        if (engine !== "ready" || !sql.current) return;
        const [out] = await sql.current.runner("main", mission.setup, [`SELECT * FROM ${table} LIMIT 8`]);
        setShown({ kind: "result", table: out.tables[0], error: out.error, message: `The first rows of ${table}. (Peeking does not count as an answer.)` });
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

    function goTo(index: number, keep?: Saved) {
        runId.current++;
        setStep(index);
        setPhase("play");
        setCode(missions[index].starter);
        setShown({ kind: "idle" });
        setShowHint(false);
        setPicked(null);
        setTab("query");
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
            void run();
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
            <CourseDone
                heading="You're an SQL Master!"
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

    const r = shown.kind === "result" ? shown : null;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🗄"
                title="SQL Quest"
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
                    rebuildNote="Each mission starts from a fresh copy of the shop database, so you can start anywhere."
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
                        hintAction={{ label: "✏ Write the SQL for me", onClick: () => setCode(mission.solution.replace(/; /g, ";\n")) }}
                    />
                    <section aria-label="Result" aria-live="polite" className="flex min-h-48 flex-1 flex-col gap-2 overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                        {engine === "loading" && <p className="text-[#fde68a]">⏳ Loading SQLite and building the shop database (about 1 MB the first time)…</p>}
                        {engine === "failed" && (
                            <p className="text-[#fca5a5]">
                                SQLite could not load. It needs an internet connection the first time.{" "}
                                <button type="button" onClick={retryEngine} className="underline">
                                    Try again
                                </button>
                            </p>
                        )}
                        {engine === "ready" && shown.kind === "idle" && <p className="text-[#94a3b8]">Write SQL on the right and press ▶ Run. The result appears here, and I check it. Look at the Tables tab to see what is in the database.</p>}
                        {shown.kind === "running" && <p className="text-[#94a3b8]">Running…</p>}
                        {shown.kind === "failed" && <p className="text-[#fca5a5]">❌ {shown.text}</p>}
                        {r && (
                            <>
                                {r.table && !r.error && (
                                    <p className="text-xs text-[#94a3b8]">
                                        {r.table.rows.length} row{r.table.rows.length === 1 ? "" : "s"}
                                        {r.table.rows.length > SHOW_ROWS ? ` (showing the first ${SHOW_ROWS})` : ""}
                                        {r.ms !== undefined ? ` · checked in ${Math.round(r.ms)} ms` : ""}
                                    </p>
                                )}
                                {r.table && !r.error && (
                                    <div className="min-h-0 flex-1 overflow-auto">
                                        <ResultTable t={r.table} />
                                    </div>
                                )}
                                {r.error && <p className="whitespace-pre-wrap text-[#fca5a5]">❌ {r.error}</p>}
                                {r.message && !r.error && <p className={`whitespace-pre-wrap ${r.passed ? "text-[#86efac]" : "text-[#fde68a]"}`}>{r.passed ? r.message : `🤔 ${r.message}`}</p>}
                            </>
                        )}
                    </section>
                </div>

                <section aria-label="SQL" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-2">
                        {(["query", "tables"] as const).map((t) => (
                            <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === t ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                {t === "query" ? "✏ query.sql" : "🗂 Tables"}
                            </button>
                        ))}
                        <span className="ml-auto text-xs text-[#64748b]">SQLite</span>
                    </div>
                    {tab === "query" ? (
                        <>
                            <textarea ref={editor} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKeyDown} aria-label="SQL" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-h-60 flex-1 resize-none bg-transparent p-4 font-mono text-[14px] leading-relaxed outline-none" />
                            <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                                <button type="button" onClick={() => void run()} disabled={engine !== "ready" || shown.kind === "running"} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                                    {shown.kind === "running" ? "Running…" : "▶ Run"}
                                </button>
                                <button type="button" onClick={() => setCode(mission.starter)} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                                    ↺ Reset
                                </button>
                                <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs · each Run starts from fresh data</span>
                            </div>
                        </>
                    ) : (
                        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
                            {TABLE_INFO.map((t) => (
                                <div key={t.name} className="rounded-xl border border-[#334155] p-3">
                                    <div className="flex items-center gap-2">
                                        <code className="font-bold text-[#93c5fd]">{t.name}</code>
                                        <span className="text-xs text-[#94a3b8]">{t.about}</span>
                                        <button type="button" onClick={() => void peek(t.name)} disabled={engine !== "ready"} className="ml-auto rounded-full border border-[#475569] px-2 py-0.5 text-xs hover:bg-[#1e293b] disabled:opacity-40">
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
