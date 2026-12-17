"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { WORLDS, evaluate, missions, previewDoc, rankFor, worldStart } from "../tailwind-captain/missions";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Width = "fit" | 375 | 900;

const SAVE_KEY = "tailwind-captain-progress-v1";
const PREVIEW_DELAY_MS = 350;

export default function TailwindCaptain() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(missions[0].starter);
    const [previewHtml, setPreviewHtml] = useState(missions[0].starter);
    const [width, setWidth] = useState<Width>("fit");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const editor = useRef<HTMLTextAreaElement>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const mission = missions[Math.min(step, missions.length - 1)];
    const results = useMemo(() => evaluate(mission, code), [mission, code]);
    const targetDoc = useMemo(() => previewDoc(mission.solution), [mission]);
    const yourDoc = useMemo(() => previewDoc(previewHtml), [previewHtml]);

    useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
    }, []);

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

    // ---------- editing ----------
    /** Every edit re-checks the rules. The preview follows a moment later so it does not reload on every key. */
    function edit(next: string, immediate = false) {
        setCode(next);
        if (timer.current) clearTimeout(timer.current);
        if (immediate) setPreviewHtml(next);
        else timer.current = setTimeout(() => setPreviewHtml(next), PREVIEW_DELAY_MS);
        if (phase === "play" && evaluate(mission, next).every((r) => r.ok)) {
            setStars((s) => s + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
            setPreviewHtml(next);
        }
    }

    function load(index: number, keep?: Saved) {
        const m = missions[index];
        setStep(index);
        setPhase("play");
        setCode(m.starter);
        setPreviewHtml(m.starter);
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
        load(step + 1);
    }

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        setStars(0);
        setQuizStars(0);
        load(0);
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        const insert = (text: string) => {
            e.preventDefault();
            edit(value.slice(0, a) + text + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + text.length, a + text.length));
        };
        if (e.key === "Tab" && !e.shiftKey) insert("  ");
        else if (e.key === "Enter") {
            const line = value.slice(value.lastIndexOf("\n", a - 1) + 1, a);
            insert("\n" + /^ */.exec(line)![0]);
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Tailwind Hero!"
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

    const passed = results.filter((r) => r.ok).length;
    const frameStyle = width === "fit" ? { width: "100%" } : { width };
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🌬"
                title="Tailwind Captain"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => load(worldStart(w), { step: 0, stars, quizStars })}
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
                    rebuildNote="You can start any world. Each mission is a small page on its own."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        load(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => load(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[40rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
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
                        hintAction={{ label: "✏ Write the HTML for me", onClick: () => edit(mission.solution, true) }}
                    />
                    <section aria-label="Checklist" aria-live="polite" className="card-pop min-h-0 flex-1 overflow-y-auto p-4">
                        <h2 className="font-bold">
                            ✅ Checklist · {passed}/{results.length}
                        </h2>
                        <ul className="mt-2 space-y-1 text-sm">
                            {results.map((r) => (
                                <li key={r.rule.label} className={r.ok ? "font-semibold" : ""}>
                                    <span aria-hidden="true">{r.ok ? "✅" : "⬜"}</span> {r.rule.id && <code className="rounded bg-muted px-1">#{r.rule.id}</code>} {r.rule.label}
                                    {r.missing && <span className="text-coral"> (I cannot find id=&quot;{r.rule.id}&quot;, keep it in the HTML)</span>}
                                </li>
                            ))}
                        </ul>
                        <p className="mt-3 text-xs text-muted-foreground">The checklist updates as you type. The previews load Tailwind from a CDN, so they need an internet connection.</p>
                    </section>
                </div>

                <div className="flex min-h-0 flex-col gap-3">
                    <section aria-label="HTML editor" className="flex min-h-56 flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
                        <div className="flex items-center gap-2 bg-[#1e293b] px-4 py-2">
                            <span className="size-3 rounded-full bg-[#f87171]" />
                            <span className="size-3 rounded-full bg-[#fbbf24]" />
                            <span className="size-3 rounded-full bg-[#4ade80]" />
                            <span className="ml-2 font-mono text-sm text-[#94a3b8]">index.html</span>
                            <button type="button" onClick={() => edit(mission.starter, true)} disabled={phase !== "play"} className="ml-auto rounded-full border border-[#334155] px-3 py-0.5 text-xs hover:bg-[#0f172a] disabled:opacity-40">
                                ↺ Reset
                            </button>
                        </div>
                        <textarea
                            ref={editor}
                            value={code}
                            onChange={(e) => edit(e.target.value)}
                            onKeyDown={onKeyDown}
                            disabled={phase !== "play"}
                            aria-label="HTML with Tailwind classes"
                            autoFocus
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            className="min-h-40 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none disabled:opacity-60"
                        />
                    </section>

                    <section aria-label="Previews" className="shrink-0">
                        <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
                            <span>Preview width</span>
                            {([["fit", "↔ Fit"], [375, "📱 375px"], [900, "💻 900px"]] as [Width, string][]).map(([w, label]) => (
                                <button key={String(w)} type="button" onClick={() => setWidth(w)} aria-pressed={width === w} className={`rounded-full border-2 px-3 py-0.5 ${width === w ? "border-primary bg-primary/15" : "border-border hover:bg-accent"}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {(
                                [
                                    ["🎯 Target", targetDoc],
                                    ["👀 Yours", yourDoc],
                                ] as const
                            ).map(([title, doc]) => (
                                <div key={title} className="min-w-0">
                                    <p className="text-xs font-bold text-muted-foreground">{title}</p>
                                    <div className="h-52 overflow-auto rounded-2xl border-2 border-border bg-[#f1f5f9]">
                                        <iframe title={title} srcDoc={doc} sandbox="allow-scripts" className="block h-full max-w-none border-0" style={frameStyle} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}
