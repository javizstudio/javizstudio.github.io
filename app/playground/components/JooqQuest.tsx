"use client";

import { useEffect, useRef, useState } from "react";
import { checkMission, type Verdict } from "../jooq-quest/check";
import { seedSql } from "../jooq-quest/data";
import { browserDb, loadSqlJs, type SqlJs } from "../jooq-quest/db-browser";
import type { Table } from "../jooq-quest/db";
import { printed } from "../jooq-quest/engine";
import { WORLDS, missions, rankFor, worldStart } from "../jooq-quest/missions";
import { GENERATED_JAVA, TABLE_INFO } from "../jooq-quest/schema";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";
import { CheatSheet } from "./jooq/CheatSheet";
import { ResultTable } from "./jooq/ResultTable";
import { SqlLog } from "./jooq/SqlLog";

type Saved = { step: number; stars: number; quizStars: number };
type Shown = { kind: "idle" } | { kind: "running" } | { kind: "result"; verdict: Verdict; ms: number; first: boolean } | { kind: "failed"; text: string } | { kind: "peek"; name: string; table: Table };
type Engine = "loading" | "ready" | "failed";
type EditorTab = "main" | "generated" | "db" | "cheat";
type OutTab = "sql" | "rows" | "print";

const SAVE_KEY = "jooq-quest-v1";

const tabClass = (on: boolean) => `rounded-full px-3 py-0.5 text-sm font-semibold ${on ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`;

export default function JooqQuest() {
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
        setTab("main");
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
                const first = mission.show ?? (mission.check.compare.includes("rows") && v.run?.lastRows ? "rows" : "sql");
                setOutTab(v.run?.error ? "sql" : first);
                setShown({ kind: "result", verdict: v, ms: performance.now() - t0, first: playing });
            } catch (e) {
                if (id !== runId.current) return;
                setShown({ kind: "failed", text: (e as Error).message });
            }
        }, 0);
    }

    /** Show the first rows of a table in the shop database, without checking anything */
    function peek(name: string) {
        if (engine !== "ready" || !sqlJs.current) return;
        const db = browserDb(sqlJs.current)(seedSql("main"));
        const table = db.query(`SELECT * FROM ${name} LIMIT 8`, []);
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
                heading="You're a jOOQ Expert!"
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
    const logCount = run0?.log.length ?? 0;
    const printLines = run0 ? printed(run0) : [];
    const rowCount = run0?.lastRows?.rows.length ?? 0;
    const javaError = !!run0?.error && run0.error.kind !== "unsupported";

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🧱"
                title="jOOQ Quest"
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
                        hintAction={{
                            label: "✏ Write the Java for me",
                            onClick: () => {
                                setCode(mission.solution);
                                setTab("main");
                            },
                        }}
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
                                Write Java on the right and press ▶ Run. I read your code, work out the SQL that jOOQ would render, run it on a real SQLite database, and show you the SQL with its bind values, the rows, and what your code printed.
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
                                ) : javaError ? (
                                    <pre aria-label="Error" className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-[#2a1215] p-2 font-mono text-[12.5px] text-[#fca5a5]">
                                        ❌ {result.verdict.message}
                                    </pre>
                                ) : (
                                    <p className={`whitespace-pre-wrap ${run0?.error ? "text-[#fca5a5]" : "text-[#fde68a]"}`}>
                                        {run0?.error ? "❌ " : "🤔 "}
                                        {result.verdict.message}
                                    </p>
                                )}
                                <div className="flex flex-wrap gap-1" role="tablist" aria-label="What happened">
                                    {(
                                        [
                                            ["sql", `SQL (${logCount})`],
                                            ["rows", `Rows (${rowCount})`],
                                            ["print", `Printed (${printLines.length})`],
                                        ] as const
                                    ).map(([id, text]) => (
                                        <button key={id} type="button" role="tab" aria-selected={outTab === id} onClick={() => setOutTab(id)} className={tabClass(outTab === id)}>
                                            {text}
                                        </button>
                                    ))}
                                </div>
                                <div className="min-h-0 flex-1 overflow-auto">
                                    {outTab === "sql" &&
                                        (logCount ? (
                                            <SqlLog log={run0!.log} />
                                        ) : (
                                            <p className="text-[#94a3b8]">No SQL was sent. When the Java does not compile, nothing runs, just like in a real project.</p>
                                        ))}
                                    {outTab === "rows" && (run0?.lastRows ? <ResultTable t={run0.lastRows} /> : <p className="text-[#94a3b8]">Your code did not read any rows.</p>)}
                                    {outTab === "print" && (printLines.length ? <pre className="whitespace-pre-wrap font-mono text-[12.5px]">{printLines.join("\n")}</pre> : <p className="text-[#94a3b8]">Nothing was printed. Use System.out.println(...).</p>)}
                                    {run0?.notes.map((n) => (
                                        <p key={n} className="mt-2 rounded-lg bg-[#2b2410] px-2 py-1 text-[#fde68a]">
                                            ⚠ {n}
                                        </p>
                                    ))}
                                </div>
                            </>
                        )}
                    </section>
                </div>

                <section aria-label="Java" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                        <button type="button" onClick={() => setTab("main")} aria-pressed={tab === "main"} className={tabClass(tab === "main")}>
                            ✏ Main.java
                        </button>
                        <button type="button" onClick={() => setTab("generated")} aria-pressed={tab === "generated"} className={tabClass(tab === "generated")}>
                            🧱 Generated code
                        </button>
                        <button type="button" onClick={() => setTab("db")} aria-pressed={tab === "db"} className={tabClass(tab === "db")}>
                            🗂 Database
                        </button>
                        <button type="button" onClick={() => setTab("cheat")} aria-pressed={tab === "cheat"} className={tabClass(tab === "cheat")}>
                            📖 Cheat sheet
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">Java · jOOQ 3.19 to 3.21 · SQLite</span>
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
                                    aria-label="Java code"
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
                            <p className="border-t border-[#1e293b] px-4 py-2 text-xs text-[#64748b]">The lab runs on SQLite. Other databases render some SQL differently, for example the quotes, limit and RETURNING. jOOQ picks the right form for the dialect you give it.</p>
                        </>
                    )}
                    {tab === "generated" && (
                        <div className="flex-1 overflow-auto p-4">
                            <p className="mb-2 text-xs text-[#94a3b8]">jOOQ&apos;s code generator reads your database and writes these Java classes. They are already part of your project: you can read them, and your Main.java imports from them. The real files are a bit longer.</p>
                            <pre className="whitespace-pre font-mono text-[13px] leading-relaxed">{GENERATED_JAVA}</pre>
                        </div>
                    )}
                    {tab === "db" && (
                        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
                            {TABLE_INFO.map((t) => (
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
                            ))}
                            <p className="text-xs text-[#64748b]">Peek shows the rows in the Rows tab on the left.</p>
                        </div>
                    )}
                    {tab === "cheat" && <CheatSheet />}
                </section>
            </div>
        </div>
    );
}
