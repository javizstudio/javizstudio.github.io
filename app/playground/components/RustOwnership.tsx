"use client";

import { useMemo, useRef, useState } from "react";
import { useEffect } from "react";
import { checkProgram } from "../rust-ownership/check";
import { codeView, defaultLine, fnAtLine, snapshotAt } from "../rust-ownership/diagram";
import { ERRORS, LIMITS, RULES, SYNTAX, errorHelp } from "../rust-ownership/guide";
import { WORLDS, checkMission, missions, rankFor, worldStart, type MissionResult } from "../rust-ownership/missions";
import { CodeBarsView } from "./rust/CodeBarsView";
import { CompilerOutput } from "./rust/CompilerOutput";
import { MEMORY_LEGEND, MemoryView } from "./rust/MemoryView";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Tab = "code" | "see" | "guide";

const SAVE_KEY = "rust-ownership-v1";

export default function RustOwnership() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(missions[0].starter);
    const [result, setResult] = useState<MissionResult | null>(null);
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [tab, setTab] = useState<Tab>("code");
    const [sel, setSel] = useState<number | null>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const mission = missions[Math.min(step, missions.length - 1)];

    // the live check behind the pictures
    const live = useMemo(() => checkProgram(code), [code]);
    const view = useMemo(() => codeView(live, code), [live, code]);
    const line = Math.min(Math.max(sel ?? defaultLine(live, code), 1), view.lines.length);
    const snap = useMemo(() => snapshotAt(live, code, line), [live, code, line]);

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
        setResult(null);
        setShowHint(false);
        setPicked(null);
        setTab("code");
        setSel(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        setTimeout(() => editor.current?.focus(), 0);
    }
    function compile() {
        const r = checkMission(mission, code);
        if (phase === "play" && r.passed) {
            setStars((n) => n + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
        setResult(r);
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
            compile();
        } else if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            setCode(value.slice(0, a) + "    " + value.slice(b));
            setSel(null);
            requestAnimationFrame(() => el.setSelectionRange(a + 4, a + 4));
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Rustacean!"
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

    const fnInfo = fnAtLine(live, line);
    const lo = fnInfo?.lines[0] ?? 1;
    const hi = fnInfo?.lines[1] ?? view.lines.length;
    const firstCode = result && !result.res.ok ? result.res.diags.find((d) => d.code)?.code : undefined;
    const help = firstCode ? errorHelp(firstCode) : undefined;

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🦀"
                title="Rust Ownership"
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
                    rebuildNote="Every mission brings its own code, so you can start anywhere."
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
                            label: "✏ Write the fix for me",
                            onClick: () => {
                                setCode(mission.solution);
                                setSel(null);
                                setTab("code");
                            },
                        }}
                    />
                    <section aria-label="Compiler output" aria-live="polite" className="flex min-h-48 flex-1 flex-col gap-2 overflow-y-auto rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                        {!result && <p className="text-[#94a3b8]">Fix the code on the right, then press ▶ Compile. Errors look like the real Rust compiler&apos;s messages, with the same error codes. Open the 🔎 Picture tab to see who owns what.</p>}
                        {result && !result.res.ok && (
                            <>
                                <CompilerOutput text={result.res.text} />
                                {help && (
                                    <div className="rounded-xl border border-[#334155] bg-[#111c33] p-3 text-[13px]">
                                        <p className="font-bold text-[#fde68a]">
                                            💡 {help.code}: {help.title}
                                        </p>
                                        <p className="mt-1 text-[#cbd5e1]">{help.why}</p>
                                        <p className="mt-1 text-[#86efac]">Usual fix: {help.fix}</p>
                                    </div>
                                )}
                            </>
                        )}
                        {result && result.res.ok && (
                            <>
                                <p className={`font-mono ${result.passed ? "text-[#86efac]" : "text-[#fde68a]"}`}>
                                    {result.passed ? "   Compiling main v0.1.0\n    Finished dev [unoptimized + debuginfo] target(s)" : "   Compiling main v0.1.0\n    Finished, but..."}
                                </p>
                                <p className={`whitespace-pre-wrap ${result.passed ? "text-[#86efac]" : "text-[#fde68a]"}`}>{result.passed ? (phase === "quiz" && picked === null ? `🎉 Mission complete! ${mission.learned}` : `✅ It compiles. ${mission.why}`) : `🤔 ${result.message}`}</p>
                            </>
                        )}
                    </section>
                </div>

                <section aria-label="Code" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                        {(
                            [
                                ["code", "✏ main.rs"],
                                ["see", "🔎 Picture"],
                                ["guide", "📋 Cheat sheet"],
                            ] as const
                        ).map(([t, label]) => (
                            <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === t ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                {label}
                            </button>
                        ))}
                        <span className="ml-auto text-xs text-[#64748b]">Rust (small model)</span>
                    </div>
                    {tab === "code" && (
                        <>
                            <textarea
                                ref={editor}
                                value={code}
                                onChange={(e) => {
                                    setCode(e.target.value);
                                    setSel(null);
                                }}
                                onKeyDown={onKeyDown}
                                aria-label="Rust code"
                                autoFocus
                                autoCapitalize="off"
                                autoCorrect="off"
                                spellCheck={false}
                                wrap="off"
                                className="min-h-60 flex-1 resize-none overflow-auto bg-transparent p-4 font-mono text-[14px] leading-relaxed outline-none"
                            />
                            <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                                <button type="button" onClick={compile} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                                    ▶ Compile
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCode(mission.starter);
                                        setSel(null);
                                    }}
                                    className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]"
                                >
                                    ↺ Reset
                                </button>
                                <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter compiles</span>
                            </div>
                        </>
                    )}
                    {tab === "see" && (
                        <div className="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
                            <p className="text-[#94a3b8]">Each bar shows how long something lives, along the lines of your code. Grey bars are owners. Blue is a shared borrow, orange a mutable borrow. A borrow ends at its last use. Tap a line to see the stack and heap after it.</p>
                            <div className="overflow-x-auto">
                                <CodeBarsView view={view} line={line} onPick={(l) => setSel(l)} />
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <button type="button" onClick={() => setSel(Math.max(lo, line - 1))} className="rounded-full border border-[#334155] px-3 py-1 hover:bg-[#1e293b]" aria-label="Previous line">
                                    ◀
                                </button>
                                <input type="range" min={lo} max={hi} value={Math.min(Math.max(line, lo), hi)} onChange={(e) => setSel(Number(e.target.value))} aria-label="Line to show" className="min-w-32 flex-1 accent-[#4ade80]" />
                                <button type="button" onClick={() => setSel(Math.min(hi, line + 1))} className="rounded-full border border-[#334155] px-3 py-1 hover:bg-[#1e293b]" aria-label="Next line">
                                    ▶
                                </button>
                                <span className="text-xs text-[#94a3b8]">after line {line}</span>
                            </div>
                            {live.ok || live.flows.length ? (
                                snap ? (
                                    <>
                                        <MemoryView snap={snap} />
                                        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#cbd5e1]">
                                            {MEMORY_LEGEND.map((l) => (
                                                <li key={l.text}>
                                                    <span style={{ color: l.color }}>●</span> {l.text}
                                                </li>
                                            ))}
                                            <li>dashed = moved, or not used any more</li>
                                        </ul>
                                    </>
                                ) : (
                                    <p className="text-[#94a3b8]">Pick a line inside a function to see the stack and heap.</p>
                                )
                            ) : (
                                <p className="rounded-xl bg-[#1e293b] p-3 text-[#fde68a]">The picture needs code the checker can read. Fix the first error ({live.codes[0] || "syntax"}) and look again.</p>
                            )}
                        </div>
                    )}
                    {tab === "guide" && (
                        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
                            <div>
                                <h2 className="mb-1 font-bold text-[#fde68a]">The rules</h2>
                                <ol className="list-decimal space-y-1 pl-5 text-[#e2e8f0]">
                                    {RULES.map((r) => (
                                        <li key={r}>{r}</li>
                                    ))}
                                </ol>
                            </div>
                            <div>
                                <h2 className="mb-1 font-bold text-[#fde68a]">Syntax</h2>
                                <dl className="space-y-1.5">
                                    {SYNTAX.map((s) => (
                                        <div key={s.code}>
                                            <dt className="font-mono text-[12.5px] text-[#93c5fd]">{s.code}</dt>
                                            <dd className="text-[#cbd5e1]">{s.means}</dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                            <div>
                                <h2 className="mb-1 font-bold text-[#fde68a]">Error codes</h2>
                                <dl className="space-y-2">
                                    {ERRORS.map((e) => (
                                        <div key={e.code}>
                                            <dt className="font-semibold">
                                                <span className="font-mono text-[#fca5a5]">{e.code}</span> {e.title}
                                            </dt>
                                            <dd className="text-[#cbd5e1]">
                                                {e.why} <span className="text-[#86efac]">Fix: {e.fix}</span>
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                            <p className="rounded-xl bg-[#1e293b] p-3 text-xs text-[#94a3b8]">{LIMITS}</p>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
