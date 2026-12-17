"use client";

import { useEffect, useRef, useState } from "react";
import { CHEAT, JAVA_TABLE } from "./kotlin/cheat";
import { gradeMission, sourceFor, type Grade } from "./kotlin/grade";
import { missions, rankFor, WORLDS, worldStart } from "./kotlin/missions";
import { runKotlin, type RunResult } from "./kotlin/run";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Shown = { kind: "idle" } | { kind: "running" } | { kind: "done"; grade: Grade; run: RunResult };

const SAVE_KEY = "kotlin-quest-v1";
const LINE_H = 22;

/** The program output. With the virtual clock, every line shows the time when it was printed. */
function OutputView({ run, clock }: { run: RunResult; clock: boolean }) {
    if (run.error && run.error.kind !== "runtime") return null;
    const timeline = clock || run.usedClock;
    if (!run.out && !run.error) return <p className="text-[#94a3b8]">(The program printed nothing.)</p>;
    if (timeline) {
        const rows: { t: number; text: string }[] = [];
        let cur = "";
        let curT = 0;
        for (const c of run.chunks) {
            if (!cur) curT = c.t;
            cur += c.text;
            while (cur.includes("\n")) {
                const i = cur.indexOf("\n");
                rows.push({ t: curT, text: cur.slice(0, i) });
                cur = cur.slice(i + 1);
                curT = c.t;
            }
        }
        if (cur) rows.push({ t: curT, text: cur });
        return (
            <div className="font-mono text-[13px]">
                {rows.map((r, i) => (
                    <div key={i} className="flex gap-3">
                        <span className="w-20 shrink-0 text-right text-[#64748b]">⏱ {r.t} ms</span>
                        <span className="whitespace-pre-wrap text-[#e2e8f0]">{r.text}</span>
                    </div>
                ))}
            </div>
        );
    }
    return <pre className="whitespace-pre-wrap font-mono text-[13px] text-[#e2e8f0]">{run.out}</pre>;
}

function ErrorView({ run, code }: { run: RunResult; code: string }) {
    const e = run.error;
    if (!e) return null;
    const lineText = e.line > 0 ? code.split("\n")[e.line - 1] : undefined;
    return (
        <div className="rounded-xl border border-[#7f1d1d] bg-[#2a1215] p-3 font-mono text-[13px] text-[#fecaca]">
            <p className="whitespace-pre-wrap">
                {e.kind === "runtime" ? e.message : `main.kt${e.line ? `:${e.line}` : ""}: error: ${e.message}`}
            </p>
            {lineText !== undefined && e.kind !== "runtime" && <pre className="mt-1 overflow-x-auto text-[#fca5a5]">{lineText}</pre>}
            {e.kind === "runtime" && e.line > 0 && <p className="mt-1 text-xs text-[#fca5a5]">at line {e.line}</p>}
        </div>
    );
}

function CheatModal({ onClose }: { onClose: () => void }) {
    const [tab, setTab] = useState<"cheat" | "java">("cheat");
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    return (
        <div role="dialog" aria-modal="true" aria-label="Cheat sheet" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            <div className="card-pop my-6 w-full max-w-4xl p-5" onClick={(e) => e.stopPropagation()}>
                <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-2xl font-bold">📋 Kotlin cheat sheet</h2>
                    {(["cheat", "java"] as const).map((t) => (
                        <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-full border-2 border-border px-3 py-1 text-sm font-semibold ${tab === t ? "bg-primary text-primary-foreground" : "bg-card hover:bg-accent"}`}>
                            {t === "cheat" ? "Syntax" : "☕ Coming from Java"}
                        </button>
                    ))}
                    <button type="button" onClick={onClose} className="ml-auto rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-label="Close cheat sheet">
                        ✕ Close
                    </button>
                </div>
                {tab === "cheat" ? (
                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                        {CHEAT.map((s) => (
                            <section key={s.title} className="rounded-2xl border-2 border-border bg-card p-3">
                                <h3 className="mb-2 font-bold">
                                    {s.icon} {s.title}
                                </h3>
                                <ul className="space-y-2">
                                    {s.rows.map((r) => (
                                        <li key={r.code}>
                                            <code className="block whitespace-pre-wrap rounded-lg bg-[#0f172a] px-2 py-1 font-mono text-[12.5px] text-[#e2e8f0]">{r.code}</code>
                                            <span className="text-sm text-muted-foreground">{r.note}</span>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                ) : (
                    <div className="mt-4 space-y-4">
                        <div className="overflow-x-auto rounded-2xl border-2 border-border">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-muted">
                                    <tr>
                                        <th className="px-3 py-2">Java</th>
                                        <th className="px-3 py-2">Kotlin</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {JAVA_TABLE.map((r) => (
                                        <tr key={r.java} className="border-t border-border">
                                            <td className="px-3 py-1.5 font-mono text-[12.5px]">{r.java}</td>
                                            <td className="px-3 py-1.5 font-mono text-[12.5px]">{r.kotlin}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <ul className="space-y-2 text-sm">
                            {missions
                                .filter((m) => m.java)
                                .map((m) => (
                                    <li key={m.id}>
                                        <strong>
                                            {m.icon} {m.title}:
                                        </strong>{" "}
                                        {m.java}
                                    </li>
                                ))}
                        </ul>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function KotlinQuest() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(missions[0].starter);
    const [input, setInput] = useState(missions[0].cases[0].stdin ?? "");
    const [shown, setShown] = useState<Shown>({ kind: "idle" });
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [showCheat, setShowCheat] = useState(false);
    const editor = useRef<HTMLTextAreaElement>(null);
    const gutter = useRef<HTMLDivElement>(null);
    const runId = useRef(0);
    const mission = missions[Math.min(step, missions.length - 1)];

    function run() {
        if (shown.kind === "running") return;
        const id = ++runId.current;
        const at = step;
        const playing = phase === "play";
        const hinted = showHint;
        setShown({ kind: "running" });
        setTimeout(() => {
            if (id !== runId.current || at !== step) return;
            const grade = gradeMission(mission, code);
            // what the player sees: the program on the first test (or on their own input)
            const first = mission.cases[0];
            const own = mission.kind === "prog" ? runKotlin(sourceFor(mission, code, first), { stdin: input }) : grade.shown;
            if (playing && grade.passed) {
                setStars((n) => n + (hinted ? 1 : 2));
                setPhase("quiz");
                setPicked(null);
            }
            setShown({ kind: "done", grade, run: own });
        }, 20);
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
        setInput(missions[index].cases[0].stdin ?? "");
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

    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        const put = (text: string, caret: number) => {
            setCode(value.slice(0, a) + text + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(caret, caret));
        };
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            run();
        } else if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            put("    ", a + 4);
        } else if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
            // keep the indentation of the current line, and add one level after {
            e.preventDefault();
            const lineStart = value.lastIndexOf("\n", a - 1) + 1;
            const line = value.slice(lineStart, a);
            const indent = line.match(/^ */)![0];
            const extra = /\{\s*$/.test(line) ? "    " : "";
            const ins = "\n" + indent + extra;
            put(ins, a + ins.length);
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;
    const lineCount = code.split("\n").length;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You write idiomatic Kotlin!"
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

    const d = shown.kind === "done" ? shown : null;
    const passed = d?.grade.passed ?? false;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🟣"
                title="Kotlin Quest"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                extra={
                    <button type="button" onClick={() => setShowCheat(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        📋 Cheat sheet
                    </button>
                }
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
                    rebuildNote="Every mission is self-contained, so you can start in any world."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {showCheat && <CheatModal onClose={() => setShowCheat(false)} />}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[38rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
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
                    {mission.clock && (
                        <p className="rounded-xl border-2 border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                            ⏱ Simplified model: coroutines run one after another and a virtual clock orders the output. delay(100) adds 100 ms at once, so every run gives the same result. The real thing runs them at the same time.
                        </p>
                    )}
                    <section aria-label="Result" aria-live="polite" className="flex min-h-48 flex-1 flex-col gap-2 overflow-y-auto rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                        {shown.kind === "idle" && <p className="text-[#94a3b8]">Write Kotlin on the right and press ▶ Run (or Ctrl+Enter). Your code runs here in the browser. I check it on hidden tests.</p>}
                        {shown.kind === "running" && <p className="text-[#94a3b8]">Running…</p>}
                        {d && (
                            <>
                                {d.grade.shown.error && d.grade.shown.error.kind !== "runtime" && <ErrorView run={d.grade.shown} code={code} />}
                                {(!d.run.error || d.run.error.kind === "runtime") && (
                                    <div>
                                        <p className="mb-1 text-xs font-semibold uppercase text-[#64748b]">Output{mission.kind === "prog" ? " (with your input)" : " (first test)"}</p>
                                        <OutputView run={d.run} clock={!!mission.clock} />
                                        {d.run.error?.kind === "runtime" && <ErrorView run={d.run} code={code} />}
                                    </div>
                                )}
                                {passed ? (
                                    <div className="rounded-xl border border-[#14532d] bg-[#0f2a1a] p-3 text-[#86efac]">
                                        <p>🎉 {phase === "play" ? "Mission complete! " : "Still correct. "}{mission.learned}</p>
                                        {mission.java && <p className="mt-2 text-[#bbf7d0]">☕ Coming from Java: {mission.java}</p>}
                                    </div>
                                ) : (
                                    <div className="rounded-xl border border-[#713f12] bg-[#2a2110] p-3 text-[#fde68a]">
                                        <p>🤔 {d.grade.message}</p>
                                        {d.grade.failed && (
                                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                                <div>
                                                    <p className="text-xs font-semibold uppercase text-[#a16207]">Expected</p>
                                                    <pre className="whitespace-pre-wrap font-mono text-[12.5px] text-[#e2e8f0]">{d.grade.failed.expected || "(nothing)"}</pre>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold uppercase text-[#a16207]">Your output</p>
                                                    <pre className="whitespace-pre-wrap font-mono text-[12.5px] text-[#e2e8f0]">{d.grade.failed.got || "(nothing)"}</pre>
                                                </div>
                                                {(d.grade.failed.stdin !== undefined || d.grade.failed.main) && (
                                                    <div className="sm:col-span-2">
                                                        <p className="text-xs font-semibold uppercase text-[#a16207]">On this test</p>
                                                        <pre className="whitespace-pre-wrap font-mono text-[12.5px] text-[#cbd5e1]">{d.grade.failed.stdin !== undefined ? `input: ${JSON.stringify(d.grade.failed.stdin)}` : d.grade.failed.main}</pre>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </>
                        )}
                    </section>
                </div>

                <section aria-label="Kotlin editor" className="flex min-h-96 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-2">
                        <span className="rounded-full bg-[#334155] px-3 py-0.5 text-sm font-semibold text-white">✏ main.kt</span>
                        <span className="ml-auto text-xs text-[#64748b]">Kotlin subset, runs in your browser</span>
                    </div>
                    <div className="flex min-h-56 flex-1 overflow-hidden">
                        <div ref={gutter} aria-hidden="true" className="select-none overflow-hidden bg-[#0b1220] py-4 pl-2 pr-2 text-right font-mono text-[13px] text-[#475569]" style={{ lineHeight: `${LINE_H}px` }}>
                            {Array.from({ length: lineCount }, (_, i) => (
                                <div key={i}>{i + 1}</div>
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
                            wrap="off"
                            autoFocus
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            className="min-w-0 flex-1 resize-none overflow-auto whitespace-pre bg-transparent p-4 font-mono text-[14px] outline-none"
                            style={{ lineHeight: `${LINE_H}px` }}
                        />
                    </div>
                    {mission.kind === "fn" ? (
                        <details className="border-t border-[#1e293b] px-4 py-2 text-xs text-[#94a3b8]">
                            <summary className="cursor-pointer font-semibold">🧪 The hidden tests call your code with a main like this</summary>
                            <pre className="mt-1 overflow-x-auto font-mono text-[12.5px] text-[#cbd5e1]">{mission.cases[0].main}</pre>
                        </details>
                    ) : mission.cases[0].stdin !== undefined ? (
                        <label className="block border-t border-[#1e293b] px-4 py-2 text-xs text-[#94a3b8]">
                            <span className="font-semibold">⌨ Input for readln() (one line per readln). Hidden tests use other inputs.</span>
                            <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} spellCheck={false} className="mt-1 w-full resize-none rounded-lg bg-[#1e293b] p-2 font-mono text-[13px] text-[#e2e8f0] outline-none" aria-label="Program input" />
                        </label>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                        <button type="button" onClick={run} disabled={shown.kind === "running"} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                            {shown.kind === "running" ? "Running…" : "▶ Run"}
                        </button>
                        <button type="button" onClick={() => setCode(mission.starter)} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                            ↺ Reset
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs · Tab indents</span>
                    </div>
                </section>
            </div>
        </div>
    );
}
