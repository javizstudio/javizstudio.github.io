"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { checkMission, programOf, runMission, type Verdict } from "../type-quest/check";
import { WORLDS, missions, rankFor, worldStart } from "../type-quest/missions";
import { CheatSheet } from "./typequest/CheatSheet";
import { CodeView } from "./typequest/CodeView";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "type-quest-v1";
const KIND_LABEL = { fix: "🛠 Make it type-check", write: "✍ Write the type", hover: "👆 What does the hover show?" } as const;
const HELPERS_NOTE = "Expect<Equal<A, B>> is already defined for the tests. It is an error when A and B are not the same type.";

export default function TypeQuest() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(missions[0].starter);
    const [answers, setAnswers] = useState<string[]>([]);
    const [verdict, setVerdict] = useState<Verdict | null>(null);
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [showSheet, setShowSheet] = useState(false);
    const [lens, setLens] = useState<string | null>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const gutter = useRef<HTMLDivElement>(null);
    const mission = missions[Math.min(step, missions.length - 1)];
    const isHover = mission.kind === "hover";

    // The engine runs on every change, so the problems are always up to date.
    const deferred = useDeferredValue(code);
    const live = useMemo(() => runMission(mission, isHover ? mission.starter : deferred), [mission, isHover, deferred]);
    const types = useMemo(() => live.result.names.flatMap((n) => (live.result.hover(n) === undefined ? [] : [{ name: n, type: live.result.hover(n) as string }])), [live]);
    const userLines = useMemo(() => programOf(mission, isHover ? mission.starter : deferred).userLines, [mission, isHover, deferred]);
    const codeBad = live.problems.filter((p) => p.where === "code").map((p) => p.line);
    const testBad = live.problems.filter((p) => p.where === "tests").map((p) => p.line + userLines);

    // ---------- progress in localStorage ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Saved | null;
                if (s && Number.isInteger(s.step) && s.step > 0 && s.step < missions.length) setSaved(s);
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
        const m = missions[index];
        setStep(index);
        setPhase("play");
        setCode(m.starter);
        setAnswers((m.asks ?? []).map(() => ""));
        setVerdict(null);
        setShowHint(false);
        setPicked(null);
        setLens(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        setTimeout(() => editor.current?.focus(), 0);
    }
    function check() {
        if (phase !== "play" && phase !== "quiz") return;
        const v = checkMission(mission, code, answers);
        setVerdict(v);
        if (phase === "play" && v.passed) {
            setStars((n) => n + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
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
    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            check();
            return;
        }
        if (e.currentTarget instanceof HTMLTextAreaElement && e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: a, selectionEnd: b, value } = el;
            setCode(value.slice(0, a) + "    " + value.slice(b));
            setVerdict(null);
            requestAnimationFrame(() => el.setSelectionRange(a + 4, a + 4));
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a TypeScript Master!"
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

    const lensInfo = lens ? types.find((t) => t.name === lens) : undefined;
    const codeLineCount = code.split("\n").length;
    const hintAction = isHover
        ? { label: "✏ Fill in the answers for me", onClick: () => setAnswers(mission.answers ?? []) }
        : {
              label: "✏ Write the code for me",
              onClick: () => {
                  setCode(mission.solution);
                  setVerdict(null);
              },
          };

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🟦"
                title="Type Quest"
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
                    <button type="button" onClick={() => setShowSheet(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        📒 Cheat sheet
                    </button>
                }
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
            {showSheet && <CheatSheet onClose={() => setShowSheet(false)} />}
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
                        hintAction={hintAction}
                    />
                    <section aria-label="Checker" aria-live="polite" className="flex min-h-48 flex-1 flex-col gap-2 overflow-y-auto rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                        <p className="text-xs font-semibold text-[#93c5fd]">{KIND_LABEL[mission.kind]}</p>
                        {verdict && (
                            <p className={`whitespace-pre-wrap rounded-xl px-3 py-2 ${verdict.passed ? "bg-[#14532d] text-[#bbf7d0]" : "bg-[#78350f] text-[#fde68a]"}`}>
                                {verdict.passed ? `🎉 Mission complete! ${mission.learned}` : `🤔 ${verdict.message}`}
                            </p>
                        )}
                        {!isHover && live.problems.length === 0 && <p className="text-[#86efac]">✅ The checker finds no errors. Press Check to confirm.</p>}
                        {!isHover && live.problems.length > 0 && (
                            <ul className="space-y-1.5">
                                {live.problems.slice(0, 6).map((p, i) => (
                                    <li key={i} className="rounded-lg bg-[#1e293b] px-3 py-1.5">
                                        <span className="font-semibold text-[#fca5a5]">{p.where === "tests" ? "🧪 Test" : `❌ Line ${p.line}`}</span>
                                        {p.source && <code className="ml-2 text-[#94a3b8]">{p.source}</code>}
                                        <span className="block whitespace-pre-wrap text-[#e2e8f0]">{p.message}</span>
                                    </li>
                                ))}
                                {live.problems.length > 6 && <li className="text-[#94a3b8]">…and {live.problems.length - 6} more.</li>}
                            </ul>
                        )}
                        {isHover && !verdict && <p className="text-[#94a3b8]">Read the code, then type what the editor would show when you hover each name. Use the shortest form the editor shows, like string[] or &quot;a&quot; | &quot;b&quot;.</p>}
                        {!isHover && types.length > 0 && (
                            <div className="mt-1 border-t border-[#1e293b] pt-2">
                                <p className="mb-1 text-xs text-[#94a3b8]">👆 Tap a name to see its type, like a hover:</p>
                                <div className="flex flex-wrap gap-1.5">
                                    {types.map((t) => (
                                        <button key={t.name} type="button" onClick={() => setLens(lens === t.name ? null : t.name)} aria-pressed={lens === t.name} className={`rounded-full border px-2.5 py-0.5 font-mono text-xs ${lens === t.name ? "border-[#93c5fd] bg-[#1e3a8a] text-white" : "border-[#475569] hover:bg-[#1e293b]"}`}>
                                            {t.name}
                                        </button>
                                    ))}
                                </div>
                                {lensInfo && (
                                    <p className="mt-2 break-words rounded-lg bg-[#1e293b] px-3 py-2 font-mono text-[12.5px] text-[#fde68a]">
                                        {lensInfo.name}: {lensInfo.type}
                                    </p>
                                )}
                            </div>
                        )}
                        <p className="mt-auto pt-2 text-[11px] text-[#64748b]">A small, simplified model of the TypeScript checker runs in your browser. It is tested against the real compiler on every mission here, but very unusual code may differ.</p>
                    </section>
                </div>

                <section aria-label="Code" className="flex min-h-80 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-2">
                        <span className="rounded-full bg-[#334155] px-3 py-0.5 text-sm font-semibold text-white">{isHover ? "👀 code.ts (read only)" : "✏ code.ts"}</span>
                        <span className="ml-auto text-xs text-[#64748b]">TypeScript · strict</span>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {isHover ? (
                            <CodeView code={mission.starter} label="Code to read" />
                        ) : (
                            <div className="flex min-h-60 bg-[#0f172a]">
                                <div ref={gutter} aria-hidden="true" className="w-10 shrink-0 select-none overflow-hidden py-4 text-right font-mono text-[13.5px] leading-6">
                                    {Array.from({ length: codeLineCount }, (_, i) => (
                                        <div key={i} className={`pr-2 ${codeBad.includes(i + 1) ? "bg-[#7f1d1d]/50 text-[#fca5a5]" : "text-[#475569]"}`}>
                                            {i + 1}
                                        </div>
                                    ))}
                                </div>
                                <textarea
                                    ref={editor}
                                    value={code}
                                    onChange={(e) => {
                                        setCode(e.target.value);
                                        setVerdict(null);
                                    }}
                                    onKeyDown={onKeyDown}
                                    onScroll={(e) => {
                                        if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
                                    }}
                                    wrap="off"
                                    aria-label="TypeScript code"
                                    autoCapitalize="off"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    rows={Math.max(8, codeLineCount)}
                                    className="min-h-60 flex-1 resize-none overflow-x-auto bg-transparent px-2 py-4 font-mono text-[13.5px] leading-6 whitespace-pre outline-none"
                                />
                            </div>
                        )}
                        {mission.locked && (
                            <div className="border-t border-[#1e293b]">
                                <p className="bg-[#111c33] px-3 py-1 text-xs text-[#93c5fd]">🔒 Tests. You cannot change these. {HELPERS_NOTE}</p>
                                <CodeView code={mission.locked} start={userLines + 1} bad={testBad} label="Locked tests" />
                            </div>
                        )}
                        {isHover && (
                            <div className="space-y-2 border-t border-[#1e293b] p-3">
                                {(mission.asks ?? []).map((name, i) => {
                                    const mark = verdict?.marks?.[i];
                                    return (
                                        <label key={name} className="flex flex-wrap items-center gap-2 text-sm">
                                            <code className="w-16 shrink-0 font-semibold text-[#93c5fd]">{name}</code>
                                            <input
                                                value={answers[i] ?? ""}
                                                onChange={(e) => {
                                                    const next = answers.slice();
                                                    next[i] = e.target.value;
                                                    setAnswers(next);
                                                    setVerdict(null);
                                                }}
                                                onKeyDown={onKeyDown}
                                                aria-label={`Type of ${name}`}
                                                autoCapitalize="off"
                                                autoCorrect="off"
                                                spellCheck={false}
                                                placeholder="type here"
                                                className="min-w-0 flex-1 rounded-lg border border-[#334155] bg-[#0b1220] px-2 py-1 font-mono text-[13px] outline-none focus:border-[#93c5fd]"
                                            />
                                            <span aria-hidden="true" className="w-5 text-center">
                                                {mark === undefined ? "" : mark ? "✅" : "❌"}
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                        <button type="button" onClick={check} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                            ✔ Check
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setCode(mission.starter);
                                setAnswers((mission.asks ?? []).map(() => ""));
                                setVerdict(null);
                            }}
                            className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]"
                        >
                            ↺ Reset
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter checks</span>
                    </div>
                </section>
            </div>
        </div>
    );
}
