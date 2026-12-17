"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Facts } from "../tsanim-captain/facts";
import { WORLDS, missions, rankFor, worldStart } from "../tsanim-captain/missions";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Engine = "loading" | "ready" | "failed";
type Check = { label: string; ok: boolean };
type Shown = { kind: "idle" } | { kind: "running" } | { kind: "watching" } | { kind: "error"; message: string; line?: number } | { kind: "checked"; checks: Check[] };
type HostMessage = { type: "ready" } | { type: "result"; id: number; ok: boolean; error?: string; line?: number; facts?: Facts };

const SAVE_KEY = "tsanim-captain-progress-v1";
const HOST = "/tsanim-game/game.html";
const LOAD_TIMEOUT_MS = 30000;
const RUN_TIMEOUT_MS = 10000;

export default function TsanimCaptain() {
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
    const frame = useRef<HTMLIFrameElement>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const runId = useRef(0);
    const lastRun = useRef<{ id: number; step: number; watch: boolean }>({ id: 0, step: 0, watch: false });
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const engineRef = useRef<Engine>("loading");

    const mission = missions[Math.min(step, missions.length - 1)];

    // ---------- talking to the engine page ----------
    function send(source: string, forStep: number, watch = false) {
        const win = frame.current?.contentWindow;
        if (!win || engineRef.current !== "ready") return;
        const id = ++runId.current;
        lastRun.current = { id, step: forStep, watch };
        setShown({ kind: watch ? "watching" : "running" });
        win.postMessage({ type: "run", id, code: source }, location.origin);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setShown({ kind: "error", message: "The engine did not answer. Does your code loop forever? Reload the page if the preview is stuck." }), RUN_TIMEOUT_MS);
    }

    const onMessage = useEffectEvent((e: MessageEvent) => {
        if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
        const m = e.data as HostMessage;
        if (m?.type === "ready") {
            engineRef.current = "ready";
            setEngine("ready");
            send(code, step);
        } else if (m?.type === "result") {
            if (timer.current) clearTimeout(timer.current);
            if (m.id !== lastRun.current.id) return; // an older run
            if (lastRun.current.watch) return setShown({ kind: "watching" });
            if (!m.ok || !m.facts) return setShown({ kind: "error", message: m.error ?? "Something went wrong.", line: m.line });
            const ran = missions[lastRun.current.step];
            const checks = ran.rules.map((r) => {
                let ok = false;
                try {
                    ok = r.test(m.facts as Facts);
                } catch {
                    /* a check that cannot read the scene is not met */
                }
                return { label: r.label, ok };
            });
            setShown({ kind: "checked", checks });
            if (phase === "play" && lastRun.current.step === step && checks.every((c) => c.ok)) {
                setStars((s) => s + (showHint ? 1 : 2));
                setPhase("quiz");
                setPicked(null);
            }
        }
    });

    useEffect(() => {
        const h = (e: MessageEvent) => onMessage(e);
        window.addEventListener("message", h);
        const fail = setTimeout(() => {
            if (engineRef.current === "loading") {
                engineRef.current = "failed";
                setEngine("failed");
            }
        }, LOAD_TIMEOUT_MS);
        return () => {
            window.removeEventListener("message", h);
            clearTimeout(fail);
            if (timer.current) clearTimeout(timer.current);
        };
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

    // ---------- navigation ----------
    function load(index: number, keep?: Saved) {
        const m = missions[index];
        setStep(index);
        setPhase("play");
        setCode(m.starter);
        setShown({ kind: "idle" });
        setShowHint(false);
        setPicked(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        send(m.starter, index);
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

    // ---------- the editor ----------
    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        const insert = (text: string) => {
            e.preventDefault();
            setCode(value.slice(0, a) + text + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + text.length, a + text.length));
        };
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            if (phase === "play") send(code, step);
        } else if (e.key === "Tab" && !e.shiftKey) insert("  ");
        else if (e.key === "Enter") {
            const line = value.slice(value.lastIndexOf("\n", a - 1) + 1, a);
            const indent = /^ */.exec(line)![0] + (/[({[]\s*$/.test(line) ? "  " : "");
            insert("\n" + indent);
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Tsanim Hero!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <>
                        <Link href="/playground/tsanim-playground" className="btn-chunky btn-chunky-primary">
                            🧪 Open the playground
                        </Link>
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Play again
                        </button>
                    </>
                }
            />
        );
    }

    const checks: Check[] = shown.kind === "checked" ? shown.checks : mission.rules.map((r) => ({ label: r.label, ok: false }));
    const passed = checks.filter((c) => c.ok).length;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🎬"
                title="Tsanim Captain"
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
                extra={
                    <Link href="/playground/tsanim-playground" className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="The full tsanim playground">
                        🧪 Playground
                    </Link>
                }
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="You can start any world. Each mission is a small scene on its own."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        load(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => load(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[42rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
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
                                send(mission.solution, step);
                            },
                        }}
                    />
                    <section aria-label="Checklist" aria-live="polite" className="card-pop min-h-0 flex-1 overflow-y-auto p-4">
                        <h2 className="font-bold">
                            ✅ Checklist · {passed}/{checks.length}
                        </h2>
                        <ul className="mt-2 space-y-1 text-sm">
                            {checks.map((c) => (
                                <li key={c.label} className={c.ok ? "font-semibold" : ""}>
                                    <span aria-hidden="true">{c.ok ? "✅" : "⬜"}</span> {c.label}
                                </li>
                            ))}
                        </ul>
                        {shown.kind === "error" && (
                            <p className="mt-3 whitespace-pre-wrap rounded-xl bg-coral/25 px-3 py-2 text-sm" role="alert">
                                ❌ {shown.line ? `Line ${shown.line}: ` : ""}
                                {shown.message}
                            </p>
                        )}
                        {shown.kind === "checked" && passed < checks.length && <p className="mt-3 text-sm text-muted-foreground">Not there yet. Change the code and press ▶ Run again.</p>}
                        {phase === "quiz" && <p className="mt-3 rounded-xl bg-mint/30 px-3 py-2 text-sm font-semibold">🎉 Mission complete! {mission.learned}</p>}
                    </section>
                </div>

                <div className="flex min-h-0 flex-col gap-3">
                    <section aria-label="Code editor" className="flex min-h-56 flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
                        <div className="flex items-center gap-2 bg-[#1e293b] px-4 py-2">
                            <span className="size-3 rounded-full bg-[#f87171]" />
                            <span className="size-3 rounded-full bg-[#fbbf24]" />
                            <span className="size-3 rounded-full bg-[#4ade80]" />
                            <span className="ml-2 font-mono text-sm text-[#94a3b8]">scene.js</span>
                        </div>
                        <textarea
                            ref={editor}
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                            onKeyDown={onKeyDown}
                            disabled={phase !== "play"}
                            aria-label="tsanim code"
                            autoFocus
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                            className="min-h-40 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none disabled:opacity-60"
                        />
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                            <button type="button" onClick={() => send(code, step)} disabled={phase !== "play" || engine !== "ready" || shown.kind === "running"} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                                {shown.kind === "running" ? "Running…" : "▶ Run & check"}
                            </button>
                            <button type="button" onClick={() => send(mission.solution, step, true)} disabled={engine !== "ready"} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b] disabled:opacity-40" title="Play the finished scene in the preview. Your code is not changed.">
                                👀 Watch the goal
                            </button>
                            <button type="button" onClick={() => setCode(mission.starter)} disabled={phase !== "play"} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b] disabled:opacity-40">
                                ↺ Reset
                            </button>
                            <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs · Tab indents</span>
                        </div>
                    </section>

                    <section aria-label="Preview" className="relative aspect-video max-h-[45%] min-h-48 shrink-0 overflow-hidden rounded-2xl border-4 border-[#1e293b] bg-[#0d0f12]">
                        <iframe ref={frame} src={HOST} title="tsanim preview" className="size-full border-0" />
                        {engine !== "ready" && (
                            <p className="absolute inset-0 grid place-items-center bg-[#0d0f12] p-4 text-center text-sm text-[#fde68a]">
                                {engine === "loading" ? "⏳ Starting the animation engine…" : "The animation engine did not start. Reload the page to try again."}
                            </p>
                        )}
                        {shown.kind === "watching" && <p className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white">👀 Watching the goal. Press ▶ Run & check to see your scene.</p>}
                    </section>
                </div>
            </div>
        </div>
    );
}
