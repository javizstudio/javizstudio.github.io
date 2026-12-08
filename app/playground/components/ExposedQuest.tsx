"use client";

import { useEffect, useRef, useState } from "react";
import { checkMission, printed, type Verdict } from "../exposed-quest/check";
import { TABLES_KT, TABLE_INFO, seedSql } from "../exposed-quest/data";
import { browserDb, loadSqlJs, type SqlJs } from "../exposed-quest/db-browser";
import type { Table } from "../exposed-quest/engine";
import { WORLDS, missions, rankFor, worldStart } from "../exposed-quest/missions";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Shown = { kind: "idle" } | { kind: "running" } | { kind: "result"; verdict: Verdict; ms: number; first: boolean } | { kind: "failed"; text: string } | { kind: "peek"; name: string; table: Table };
type Engine = "loading" | "ready" | "failed";
type EditorTab = "main" | "tables" | "db";
type OutTab = "sql" | "rows" | "print";

const SAVE_KEY = "exposed-quest-v1";
const SHOW_ROWS = 100;
const KIND_COLOR: Record<string, string> = { select: "text-[#93c5fd]", insert: "text-[#86efac]", update: "text-[#fde68a]", delete: "text-[#fca5a5]", ddl: "text-[#c4b5fd]" };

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

export default function ExposedQuest() {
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
    const [tab, setTab] = useState<EditorTab>("main");
    const [outTab, setOutTab] = useState<OutTab>("sql");
    const sqlJs = useRef<SqlJs | null>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const gutter = useRef<HTMLDivElement>(null);
    const runId = useRef(0);
    const mission = missions[Math.min(step, missions.length - 1)];

    // ---------- SQLite ----------
    function loadEngine() {
        setEngine("loading");
        loadSqlJs().then(
            (s) => {
                sqlJs.current = s;
                setEngine("ready");
            },
            () => setEngine("failed"),
        );
    }
    useEffect(() => {
        const t = setTimeout(loadEngine, 0);
        return () => clearTimeout(t);
    }, []);

    function run() {
        if (engine !== "ready" || shown.kind === "running" || !sqlJs.current) return;
        const id = ++runId.current;
        const at = step;
        const playing = phase === "play";
        const hinted = showHint;
        setShown({ kind: "running" });
        setTimeout(async () => {
            try {
                const t0 = performance.now();
                const v = await checkMission(mission, code, browserDb(sqlJs.current!));
                if (id !== runId.current || at !== step) return;
                if (playing && v.passed) {
                    setStars((n) => n + (hinted ? 1 : 2));
                    setPhase("quiz");
                    setPicked(null);
                }
                setOutTab(v.run?.error ? "sql" : v.run?.lastRows && mission.check.compare.includes("rows") ? "rows" : "sql");
                setShown({ kind: "result", verdict: v, ms: performance.now() - t0, first: playing });
            } catch (e) {
                if (id !== runId.current) return;
                setShown({ kind: "failed", text: (e as Error).message });
            }
        }, 0);
    }

    /** Show the first rows of a table in the town database, without checking anything */
    function peek(name: string) {
        if (engine !== "ready" || !sqlJs.current) return;
        const db = browserDb(sqlJs.current)(seedSql("town", "main"));
        const table = db.query(`SELECT * FROM ${name} LIMIT 8`);
        db.close?.();
        setShown({ kind: "peek", name, table });
        setOutTab("rows");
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
        setTab("main");
        setOutTab("sql");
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
                heading="You're an Exposed Expert!"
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

    const result = shown.kind === "result" ? shown : null;
    const run0 = result?.verdict.run;
    const errLine = run0?.error?.line && run0.error.line > 0 ? run0.error.line : 0;
    const lines = code.split("\n").length;
    const sqlCount = run0?.sql.length ?? 0;
    const printLines = run0 ? printed(run0) : [];
    const hasTables = mission.prelude !== "";

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🧩"
                title="Exposed Quest"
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
                    rebuildNote="Each mission starts from a fresh copy of the town database, so you can start anywhere."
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
                        hintAction={{ label: "✏ Write the Kotlin for me", onClick: () => setCode(mission.solution) }}
                    />
                    <section aria-label="Result" aria-live="polite" className="flex min-h-56 flex-1 flex-col gap-2 overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                        {engine === "loading" && <p className="text-[#fde68a]">⏳ Loading SQLite (about 1 MB the first time)…</p>}
                        {engine === "failed" && (
                            <p className="text-[#fca5a5]">
                                SQLite could not load. It needs an internet connection the first time.{" "}
                                <button type="button" onClick={loadEngine} className="underline">
                                    Try again
                                </button>
                            </p>
                        )}
                        {engine === "ready" && shown.kind === "idle" && (
                            <p className="text-[#94a3b8]">
                                Write Kotlin on the right and press ▶ Run. I read your code, work out the SQL that Exposed would send, run it on a real SQLite database, and show you the SQL, the rows and what your code printed.
                            </p>
                        )}
                        {shown.kind === "running" && <p className="text-[#94a3b8]">Running…</p>}
                        {shown.kind === "failed" && <p className="text-[#fca5a5]">❌ {shown.text}</p>}
                        {shown.kind === "peek" && (
                            <>
                                <p className="text-xs text-[#94a3b8]">The first rows of {shown.name}. (Peeking does not count as an answer.)</p>
                                <div className="min-h-0 flex-1 overflow-auto">
                                    <ResultTable t={shown.table} />
                                </div>
                            </>
                        )}
                        {result && (
                            <>
                                {result.verdict.passed ? (
                                    <p className="whitespace-pre-wrap text-[#86efac]">{result.first ? `🎉 Mission complete! ${mission.learned}` : `✅ Still correct. (${Math.round(result.ms)} ms)`}</p>
                                ) : (
                                    <p className={`whitespace-pre-wrap ${run0?.error ? "text-[#fca5a5]" : "text-[#fde68a]"}`}>{run0?.error ? "❌ " : "🤔 "}{result.verdict.message}</p>
                                )}
                                <div className="flex gap-1" role="tablist" aria-label="What happened">
                                    {(
                                        [
                                            ["sql", `SQL (${sqlCount})`],
                                            ["rows", `Rows (${run0?.lastRows?.rows.length ?? 0})`],
                                            ["print", `Printed (${printLines.length})`],
                                        ] as const
                                    ).map(([id, text]) => (
                                        <button key={id} type="button" role="tab" aria-selected={outTab === id} onClick={() => setOutTab(id)} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${outTab === id ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                            {text}
                                        </button>
                                    ))}
                                </div>
                                <div className="min-h-0 flex-1 overflow-auto">
                                    {outTab === "sql" &&
                                        (sqlCount ? (
                                            <ol className="space-y-1 font-mono text-[12.5px]">
                                                {run0!.sql.map((s, i) => (
                                                    <li key={i} className="break-words">
                                                        <span className="text-[#64748b]">SQL: </span>
                                                        <span className={KIND_COLOR[s.kind]}>{s.sql}</span>
                                                    </li>
                                                ))}
                                            </ol>
                                        ) : (
                                            <p className="text-[#94a3b8]">No SQL was sent. When the Kotlin cannot compile, nothing runs, just like in a real project.</p>
                                        ))}
                                    {outTab === "rows" && (run0?.lastRows ? <ResultTable t={run0.lastRows} /> : <p className="text-[#94a3b8]">Your code did not read any rows.</p>)}
                                    {outTab === "print" && (printLines.length ? <pre className="whitespace-pre-wrap font-mono text-[12.5px]">{printLines.join("\n")}</pre> : <p className="text-[#94a3b8]">Nothing was printed. Use println(...).</p>)}
                                </div>
                            </>
                        )}
                    </section>
                </div>

                <section aria-label="Kotlin" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                        <button type="button" onClick={() => setTab("main")} aria-pressed={tab === "main"} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === "main" ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                            ✏ Main.kt
                        </button>
                        {hasTables && (
                            <button type="button" onClick={() => setTab("tables")} aria-pressed={tab === "tables"} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === "tables" ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                🧱 Tables.kt
                            </button>
                        )}
                        <button type="button" onClick={() => setTab("db")} aria-pressed={tab === "db"} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === "db" ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                            🗂 Database
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">Kotlin · Exposed 1.x · SQLite</span>
                    </div>
                    {tab === "main" && (
                        <>
                            <div className="flex min-h-60 flex-1 overflow-hidden">
                                <div ref={gutter} aria-hidden="true" className="select-none overflow-hidden bg-[#0b1220] py-4 pl-3 pr-2 text-right font-mono text-[14px] leading-relaxed text-[#475569]">
                                    {Array.from({ length: lines }, (_, i) => (
                                        <div key={i} className={errLine === i + 1 ? "font-bold text-[#f87171]" : ""}>
                                            {i + 1}
                                        </div>
                                    ))}
                                </div>
                                <textarea
                                    ref={editor}
                                    value={code}
                                    onChange={(e) => setCode(e.target.value)}
                                    onKeyDown={onKeyDown}
                                    onScroll={(e) => {
                                        if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
                                    }}
                                    aria-label="Kotlin code"
                                    autoFocus
                                    autoCapitalize="off"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    wrap="off"
                                    className="min-w-0 flex-1 resize-none overflow-auto whitespace-pre bg-transparent py-4 pl-3 pr-4 font-mono text-[14px] leading-relaxed outline-none"
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                                <button type="button" onClick={run} disabled={engine !== "ready" || shown.kind === "running"} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                                    {shown.kind === "running" ? "Running…" : "▶ Run"}
                                </button>
                                <button type="button" onClick={() => setCode(mission.starter)} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                                    ↺ Reset
                                </button>
                                <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs · each Run starts from fresh data</span>
                            </div>
                        </>
                    )}
                    {tab === "tables" && (
                        <div className="flex-1 overflow-auto p-4">
                            <p className="mb-2 text-xs text-[#94a3b8]">This file is already part of your project. You can read it, but your Main.kt does not need to copy it.</p>
                            <pre className="whitespace-pre font-mono text-[13px] leading-relaxed">{TABLES_KT}</pre>
                        </div>
                    )}
                    {tab === "db" && (
                        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
                            {mission.start === "empty" ? (
                                <p className="text-[#94a3b8]">In this world the database starts empty. You create the tables yourself. After a Run, the SQL tab shows the CREATE TABLE that Exposed wrote.</p>
                            ) : (
                                TABLE_INFO.map((t) => (
                                    <div key={t.name} className="rounded-xl border border-[#334155] p-3">
                                        <div className="flex items-center gap-2">
                                            <code className="font-bold text-[#93c5fd]">{t.name}</code>
                                            <span className="text-xs text-[#94a3b8]">{t.about}</span>
                                            <button type="button" onClick={() => peek(t.name)} disabled={engine !== "ready"} className="ml-auto rounded-full border border-[#475569] px-2 py-0.5 text-xs hover:bg-[#1e293b] disabled:opacity-40">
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
                                ))
                            )}
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
