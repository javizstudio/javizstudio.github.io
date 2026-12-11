"use client";

import { useEffect, useRef, useState } from "react";
import { Browser, type Outcome } from "../spring-security-lab/browser";
import { Server, type Result } from "../spring-security-lab/engine";
import { WORLDS, checkMission, filesOf, missions, rankFor, solutionFiles, worldStart, type Mission } from "../spring-security-lab/missions";
import type { App } from "../spring-security-lab/app";
import CheatSheet from "./springsec/CheatSheet";
import ChainView from "./springsec/ChainView";
import RequestPanel from "./springsec/RequestPanel";
import { RequestView, ResponseView } from "./springsec/ResponseView";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Tab = "checks" | "try" | "cheat";
type Built = { app: App; browser: Browser; outcomes: Outcome[]; passed: boolean; files: Record<string, string>; version: number };

const SAVE_KEY = "spring-security-lab-v1";
let versionCounter = 0;

function build(m: Mission, files: Record<string, string>): Built {
    const r = checkMission(m, files);
    return { app: r.app, browser: new Browser(new Server(r.app)), outcomes: r.outcomes, passed: r.passed, files: { ...files }, version: ++versionCounter };
}

function Console({ app, onGoto }: { app: App; onGoto: (file: string, line: number) => void }) {
    const f = app.failure;
    return (
        <div className="max-h-40 overflow-auto border-t border-[#1e293b] bg-[#0b1220] px-4 py-2 font-mono text-[12.5px]" aria-label="Console" aria-live="polite">
            {f ? (
                <div className="space-y-1 text-[#fca5a5]">
                    <p className="font-bold">{f.kind === "compile" ? "❌ COMPILATION ERROR" : "❌ APPLICATION FAILED TO START"}</p>
                    {f.file && f.line ? (
                        <button type="button" onClick={() => onGoto(f.file!, f.line!)} className="text-left underline decoration-dotted">
                            {f.file}:{f.line}
                        </button>
                    ) : null}
                    <p className="whitespace-pre-wrap">{f.message}</p>
                </div>
            ) : (
                <div className="space-y-0.5 text-[#94a3b8]">
                    {app.log.map((l, i) => (
                        <p key={i} className={l.startsWith("WARN") ? "text-[#fde68a]" : l.startsWith("Using generated") ? "font-bold text-[#86efac]" : ""}>
                            {l}
                        </p>
                    ))}
                </div>
            )}
        </div>
    );
}

export default function SpringSecurityLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [files, setFiles] = useState<Record<string, string>>(() => filesOf(missions[0]));
    const [active, setActive] = useState(() => missions[0].files.find((f) => f.editable)!.name);
    const [built, setBuilt] = useState<Built>(() => build(missions[0], filesOf(missions[0])));
    const [tab, setTab] = useState<Tab>("checks");
    const [last, setLast] = useState<Result | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const gutter = useRef<HTMLDivElement>(null);
    const mission = missions[Math.min(step, missions.length - 1)];
    const file = mission.files.find((f) => f.name === active) ?? mission.files[0];
    const text = files[file.name] ?? "";
    const changed = mission.files.some((f) => files[f.name] !== built.files[f.name]);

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
        const m = missions[index];
        const f = filesOf(m);
        setStep(index);
        setPhase("play");
        setFiles(f);
        setActive(m.files.find((x) => x.editable)!.name);
        setBuilt(build(m, f));
        setTab("checks");
        setLast(null);
        setSelected(null);
        setShowHint(false);
        setPicked(null);
        setMessage(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        setTimeout(() => editor.current?.focus(), 0);
    }

    function run() {
        const b = build(mission, files);
        setBuilt(b);
        setLast(null);
        setSelected(null);
        setTab("checks");
        if (b.passed) {
            if (phase === "play") {
                setStars((n) => n + (showHint ? 1 : 2));
                setPhase("quiz");
                setPicked(null);
                setMessage(`🎉 Mission complete! ${mission.learned}`);
            } else setMessage("✅ Still correct.");
        } else {
            const bad = b.outcomes.filter((o) => !o.ok).length;
            setMessage(b.app.failure ? "🤔 The app does not start. Read the console under the editor." : `🤔 ${bad} of ${b.outcomes.length} checks fail. Click one to see the request and the filter chain.`);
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
    function fixForMe() {
        const sol = solutionFiles(mission);
        setFiles((cur) => {
            const next = { ...cur };
            for (const f of mission.files) if (f.editable) next[f.name] = sol[f.name];
            return next;
        });
        setMessage("✏ I wrote the fix into the editor. Press ▶ Build and run to check it.");
    }
    function gotoLine(name: string, line: number) {
        setActive(name);
        setTimeout(() => {
            const el = editor.current;
            if (!el) return;
            const lines = (files[name] ?? "").split("\n");
            const start = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
            el.focus();
            el.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
            el.scrollTop = Math.max(0, (line - 4) * 21);
        }, 0);
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            run();
        } else if (e.key === "Tab" && !e.shiftKey && file.editable) {
            e.preventDefault();
            setFiles((cur) => ({ ...cur, [file.name]: value.slice(0, a) + "    " + value.slice(b) }));
            requestAnimationFrame(() => el.setSelectionRange(a + 4, a + 4));
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Spring Security Master!"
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

    const lineCount = text.split("\n").length;
    const errLine = built.app.failure?.file === file.name ? built.app.failure.line : undefined;
    const failing = built.outcomes.filter((o) => !o.ok).length;

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🔐"
                title="Spring Security Lab"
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
                    rebuildNote="Each mission starts from fresh files, so you can start anywhere."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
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
                        hintAction={{ label: "✏ Write the fix for me", onClick: fixForMe }}
                    />
                    <section aria-label="Results" className="flex min-h-80 flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[13px] text-[#e2e8f0]">
                        <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                            {(
                                [
                                    ["checks", `✅ Checks${built.outcomes.length ? ` (${built.outcomes.length - failing}/${built.outcomes.length})` : ""}`],
                                    ["try", "🧪 Try a request"],
                                    ["cheat", "📖 Cheat sheet"],
                                ] as const
                            ).map(([t, label]) => (
                                <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === t ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                            {message && tab !== "cheat" && <p className={`whitespace-pre-wrap rounded-xl px-3 py-2 ${phase === "quiz" ? "bg-[#14301f] text-[#86efac]" : "bg-[#2a2410] text-[#fde68a]"}`}>{message}</p>}
                            {tab === "checks" && (
                                <>
                                    {changed && <p className="text-[#fde68a]">✏ You changed the files since the last run. Press ▶ Build and run to check them.</p>}
                                    {built.app.failure && <p className="text-[#fca5a5]">The app does not start, so no check can pass. The reason is in the console under the editor.</p>}
                                    <p className="text-[#94a3b8]">The mission is done when every check below passes. Each check sends real requests through the simulated filter chain. Click one to see what happened.</p>
                                    <ul className="space-y-1.5">
                                        {built.outcomes.map((o) => (
                                            <li key={o.label}>
                                                <button
                                                    type="button"
                                                    disabled={!o.result}
                                                    onClick={() => {
                                                        setLast(o.result);
                                                        setSelected(null);
                                                        setTab("try");
                                                    }}
                                                    className={`w-full rounded-xl border px-3 py-2 text-left ${o.ok ? "border-[#14532d] bg-[#0f1f18]" : "border-[#7f1d1d] bg-[#1f1315]"} ${o.result ? "hover:brightness-125" : ""}`}
                                                >
                                                    <span aria-hidden="true">{o.ok ? "✅" : "❌"}</span> <span className="sr-only">{o.ok ? "Passes:" : "Fails:"}</span> {o.label}
                                                    <span className="block font-mono text-xs text-[#94a3b8]">{o.detail}</span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                            {tab === "try" && (
                                <>
                                    {built.app.failure ? (
                                        <p className="text-[#fca5a5]">The app does not start yet, so there is nobody to talk to. Fix the error in the console first.</p>
                                    ) : (
                                        <RequestPanel
                                            browser={built.browser}
                                            version={built.version}
                                            onResult={(r) => {
                                                setLast(r);
                                                setSelected(null);
                                            }}
                                        />
                                    )}
                                    {last ? (
                                        <>
                                            <h3 className="text-xs font-bold uppercase text-[#93c5fd]">Request</h3>
                                            <RequestView req={last.req} />
                                            <h3 className="text-xs font-bold uppercase text-[#93c5fd]">Filter chain</h3>
                                            {last.down ? null : <ChainView steps={last.steps} stoppedAt={last.stoppedAt} selected={selected} onSelect={setSelected} />}
                                            <h3 className="text-xs font-bold uppercase text-[#93c5fd]">Response</h3>
                                            <ResponseView result={last} />
                                        </>
                                    ) : (
                                        <p className="text-[#94a3b8]">Send a request above, or click a check on the first tab. You will see the request, the filters it passes and the response.</p>
                                    )}
                                </>
                            )}
                            {tab === "cheat" && <CheatSheet />}
                        </div>
                    </section>
                </div>

                <section aria-label="Code" className="flex min-h-96 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                    <div className="flex flex-wrap items-center gap-1.5 bg-[#1e293b] px-3 py-2" role="tablist" aria-label="Files">
                        {mission.files.map((f) => (
                            <button
                                key={f.name}
                                type="button"
                                role="tab"
                                aria-selected={f.name === file.name}
                                onClick={() => setActive(f.name)}
                                className={`rounded-full px-3 py-0.5 font-mono text-[13px] font-semibold ${f.name === file.name ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}
                                title={f.editable ? "You can edit this file" : "Read only: this file is part of the app"}
                            >
                                {f.editable ? "✏" : "🔒"} {f.name}
                            </button>
                        ))}
                    </div>
                    <div className="flex min-h-0 flex-1">
                        <div ref={gutter} aria-hidden="true" className="w-11 shrink-0 select-none overflow-hidden bg-[#0b1220] py-4 pr-2 text-right font-mono text-[14px] leading-[21px] text-[#475569]">
                            {Array.from({ length: lineCount }, (_, i) => (
                                <div key={i} className={errLine === i + 1 ? "bg-[#7f1d1d] text-white" : ""}>
                                    {i + 1}
                                </div>
                            ))}
                        </div>
                        <textarea
                            ref={editor}
                            value={text}
                            readOnly={!file.editable}
                            onChange={(e) => setFiles((cur) => ({ ...cur, [file.name]: e.target.value }))}
                            onKeyDown={onKeyDown}
                            onScroll={(e) => {
                                if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
                            }}
                            aria-label={`${file.name}${file.editable ? "" : " (read only)"}`}
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            wrap="off"
                            className={`min-h-60 flex-1 resize-none overflow-auto bg-transparent py-4 pl-3 pr-4 font-mono text-[14px] leading-[21px] outline-none ${file.editable ? "" : "opacity-80"}`}
                        />
                    </div>
                    <Console app={built.app} onGoto={gotoLine} />
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                        <button type="button" onClick={run} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                            ▶ Build and run
                        </button>
                        <button
                            type="button"
                            onClick={() => setFiles((cur) => ({ ...cur, [file.name]: mission.files.find((f) => f.name === file.name)!.text }))}
                            disabled={!file.editable}
                            className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b] disabled:opacity-40"
                        >
                            ↺ Reset this file
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter builds · Simulated Spring Boot 3 / Spring Security 6</span>
                    </div>
                </section>
            </div>
        </div>
    );
}
