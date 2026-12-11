"use client";

import { useEffect, useRef, useState } from "react";
import { runWorkflow, type CiEvent, type CiWorld, type RunResult } from "../compose-lab/ci";
import { WORKFLOW_FILE, checkMission } from "../compose-lab/check";
import { ComposeHost } from "../compose-lab/engine";
import { WORLDS, missions, rankFor, worldStart } from "../compose-lab/missions";
import type { Files, Mission, Report } from "../compose-lab/types";
import { CheatSheet } from "./compose/CheatSheet";
import { ComposeScene } from "./compose/ComposeScene";
import { PipelineScene } from "./compose/PipelineScene";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, Terminal, fmtTime, type Phase, type SimLine } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Played = { label: string; run: RunResult };

const SAVE_KEY = "compose-lab-v1";
const WELCOME: SimLine[] = [{ kind: "info", text: "Try the commands. Edit compose.yaml on the right, then run them again. 'Check my fix' tests your files on a fresh laptop." }];

const makeHost = (m: Mission): ComposeHost | null => (m.part === "compose" ? new ComposeHost(m.start, { apps: m.apps, busyPorts: m.busyPorts }) : null);
const makeWorld = (m: Mission): CiWorld | null => (m.part === "ci" ? m.repo() : null);

const STATUS_ICON: Record<string, string> = { success: "✅", failure: "❌", skipped: "⏭", cancelled: "🛑", waiting: "⏳", pending: "⏳" };

export default function ComposeLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [files, setFiles] = useState<Files>(() => ({ ...missions[0].start }));
    const [tab, setTab] = useState(missions[0].files[0].name);
    const [host, setHost] = useState<ComposeHost | null>(() => makeHost(missions[0]));
    const [world, setWorld] = useState<CiWorld | null>(() => makeWorld(missions[0]));
    const [lines, setLines] = useState<SimLine[]>(WELCOME);
    const [input, setInput] = useState("");
    const [tick, setTick] = useState(0);
    const [played, setPlayed] = useState<Played | null>(null);
    const [report, setReport] = useState<Report | null>(null);
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [showCheat, setShowCheat] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const editor = useRef<HTMLTextAreaElement>(null);
    const mission = missions[Math.min(step, missions.length - 1)];
    const file = mission.files.find((f) => f.name === tab) ?? mission.files[0];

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
        setStep(index);
        setPhase("play");
        setFiles({ ...m.start });
        setTab(m.files[0].name);
        setHost(makeHost(m));
        setWorld(makeWorld(m));
        setLines(WELCOME);
        setInput("");
        setPlayed(null);
        setReport(null);
        setShowHint(false);
        setPicked(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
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

    // ---------- the terminal (Compose missions) ----------
    function runCommand(cmd: string) {
        if (!host) return;
        host.syncFiles(Object.fromEntries(mission.files.map((f) => [f.name, files[f.name] ?? ""])));
        const r = host.run(cmd);
        setLines((l) => [...l, { kind: "cmd", text: cmd }, ...r.lines]);
        setInput("");
        setTick((t) => t + 1);
    }
    function completions(): string[] {
        const names = host ? host.containers.flatMap((c) => [c.service, c.name]) : [];
        return [...names, "docker", "compose", "up", "down", "ps", "logs", "exec", "config", "stop", "start", "restart", "curl", "localhost:8080", "localhost:3000", "--profile", "--scale", "-d", "-v", "-f", "-a"];
    }

    // ---------- the pipeline (CI missions) ----------
    function play(label: string, event: CiEvent) {
        if (!world) return;
        setPlayed({ label, run: runWorkflow(files[WORKFLOW_FILE] ?? "", event, world) });
        setTick((t) => t + 1);
    }
    function resetRepo() {
        setWorld(makeWorld(mission));
        setPlayed(null);
    }

    // ---------- checking ----------
    function check() {
        const rep = checkMission(mission, files);
        setReport(rep);
        if (rep.passed && phase === "play") {
            setStars((n) => n + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
    }
    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            check();
        } else if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            setFiles((f) => ({ ...f, [tab]: value.slice(0, a) + "  " + value.slice(b) }));
            requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You can compose and ship!"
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

    const isCompose = mission.part === "compose";
    const text = files[file.name] ?? "";
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5" data-tick={tick}>
            <CourseTopBar
                icon="🐙"
                title="Compose Lab"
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
                    rebuildNote="Every mission starts from its own files, so you can start anywhere. Worlds 1 to 6 are Docker Compose, worlds 7 to 9 are CI/CD."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {showCheat && <CheatSheet start={mission.part} onClose={() => setShowCheat(false)} />}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:grid-cols-2 lg:items-start">
                {/* ===== left: story, picture, terminal or pipeline ===== */}
                <div className="flex min-w-0 flex-col gap-3">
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
                        hintAction={{ label: "✏ Write the fix for me", onClick: () => setFiles((f) => ({ ...f, ...mission.solution })) }}
                    />
                    {mission.part === "compose" && host && (
                        <>
                            <section aria-label="Live picture of the stack" className="rounded-3xl border-4 border-[#1e293b] bg-[#f8fafc] p-2">
                                <ComposeScene host={host} />
                                <p className="px-2 pb-1 text-xs text-[#475569]">
                                    Simulated clock: {fmtTime(Math.round(host.clock))}. Coloured lines are networks. Containers on the same line can reach each other by name.
                                </p>
                            </section>
                            <div className="flex h-[26rem] flex-col">
                                <Terminal
                                    id="compose-terminal"
                                    lines={lines}
                                    input={input}
                                    setInput={setInput}
                                    onSubmit={runCommand}
                                    prompt={<>myapp (project folder)</>}
                                    disabled={false}
                                    placeholder="docker compose up -d"
                                    quick={mission.quick}
                                    onHelp={() => setLines((l) => [...l, { kind: "info", text: "Commands: docker compose up -d | down [-v] | ps [-a] | logs [svc] | exec svc cmd | config | stop | start | restart. Also: curl localhost:PORT, docker volume ls, docker network ls, cat FILE." }])}
                                    completions={completions}
                                    inputRef={inputRef}
                                />
                            </div>
                            {mission.appNote && <p className="rounded-2xl border-2 border-dashed border-border p-3 text-sm text-muted-foreground">ℹ {mission.appNote}</p>}
                        </>
                    )}
                    {mission.part === "ci" && world && (
                        <section aria-label="Pipeline run" className="flex flex-col gap-3 rounded-3xl border-4 border-[#1e293b] bg-card p-3">
                            <div className="flex flex-wrap items-center gap-2">
                                {mission.play.map((p) => (
                                    <button key={p.label} type="button" onClick={() => play(p.label, p.event)} className="rounded-full bg-[#4ade80] px-4 py-1.5 text-sm font-semibold text-[#0f172a]">
                                        ▶ {p.label}
                                    </button>
                                ))}
                                <button type="button" onClick={resetRepo} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" title="Forget caches, pushed images and deployments">
                                    ↺ Reset repository
                                </button>
                            </div>
                            {played ? (
                                <>
                                    <p className="text-sm font-semibold">
                                        {STATUS_ICON[played.run.status] ?? "•"} {played.label}: {played.run.error ? "not a valid workflow" : played.run.triggered ? played.run.status : "no run started"}
                                    </p>
                                    {played.run.error && <p className="whitespace-pre-wrap rounded-xl bg-[#fee2e2] p-2 text-sm text-[#7f1d1d]">{played.run.error}</p>}
                                    {!played.run.triggered && !played.run.error && <p className="rounded-xl bg-muted p-2 text-sm">{played.run.log[0]}</p>}
                                    <PipelineScene run={played.run} />
                                    <div className="space-y-1">
                                        {played.run.jobs.map((j, i) => (
                                            <details key={i} className="rounded-xl border-2 border-border px-3 py-1.5 text-sm">
                                                <summary className="cursor-pointer font-semibold">
                                                    {STATUS_ICON[j.status]} {j.key} <span className="font-normal text-muted-foreground">({j.status}, {Math.round(j.end - j.start)} s)</span>
                                                </summary>
                                                {j.waitedFor && <p className="mt-1 text-muted-foreground">Waited for a reviewer of environment {j.waitedFor}.</p>}
                                                <ol className="mt-1 space-y-1">
                                                    {j.steps.map((s, k) => (
                                                        <li key={k}>
                                                            <span aria-hidden="true">{STATUS_ICON[s.status]}</span> <strong>{s.name}</strong> <span className="text-muted-foreground">{s.status === "skipped" ? "skipped" : `${s.dur} s`}</span>
                                                            {s.log.length > 0 && <pre className="mt-0.5 overflow-x-auto rounded-lg bg-[#0f172a] p-2 text-xs text-[#e2e8f0]">{s.log.join("\n")}</pre>}
                                                        </li>
                                                    ))}
                                                </ol>
                                            </details>
                                        ))}
                                    </div>
                                </>
                            ) : (
                                <p className="rounded-xl bg-muted p-3 text-sm">Press a green button to run your workflow on a simulated event. You will see the jobs as a graph, with the time each one took.</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                                Repository: {Object.keys(world.deployed).length ? Object.entries(world.deployed).map(([e, d]) => `${e} runs ${d.version}`).join(", ") : "nothing deployed"} · images: {world.registry.length ? world.registry.join(", ") : "none"} · caches: {Object.keys(world.caches).length}
                            </p>
                        </section>
                    )}
                </div>

                {/* ===== right: the editor ===== */}
                <section aria-label="Editor" className="flex min-w-0 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
                    <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                        {mission.files.map((f) => (
                            <button key={f.name} type="button" onClick={() => setTab(f.name)} aria-pressed={file.name === f.name} className={`rounded-full px-3 py-0.5 font-mono text-sm font-semibold ${file.name === f.name ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                {f.locked ? "🔒 " : "✏ "}
                                {f.name.split("/").slice(-1)[0]}
                            </button>
                        ))}
                        <span className="ml-auto text-xs text-[#64748b]">{isCompose ? "Compose Specification" : "GitHub Actions-style YAML"}</span>
                    </div>
                    {file.note && <p className="bg-[#111c33] px-4 py-1.5 text-xs text-[#fde68a]">{file.note}</p>}
                    <p className="px-4 pt-2 font-mono text-xs text-[#64748b]">{file.name}</p>
                    <textarea
                        ref={editor}
                        value={text}
                        readOnly={!!file.locked}
                        onChange={(e) => setFiles((f) => ({ ...f, [file.name]: e.target.value }))}
                        onKeyDown={onKeyDown}
                        aria-label={`Contents of ${file.name}`}
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        wrap="off"
                        className="min-h-[22rem] flex-1 resize-y bg-transparent p-4 pt-1 font-mono text-[13.5px] leading-relaxed outline-none read-only:opacity-70"
                    />
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                        <button type="button" onClick={check} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                            ✅ Check my fix
                        </button>
                        <button type="button" onClick={() => setFiles((f) => ({ ...f, [file.name]: mission.start[file.name] ?? "" }))} disabled={!!file.locked} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b] disabled:opacity-40">
                            ↺ Reset this file
                        </button>
                        <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter checks · each check starts on a fresh {isCompose ? "laptop" : "repository"}</span>
                    </div>
                    {report && (
                        <ul className="space-y-1.5 border-t border-[#1e293b] px-4 py-3 text-sm" aria-live="polite">
                            {report.items.map((it) => (
                                <li key={it.title} className={it.ok ? "text-[#86efac]" : "text-[#fde68a]"}>
                                    {it.ok ? "✅" : "🤔"} <strong>{it.title}</strong>
                                    {!it.ok && <span className="block whitespace-pre-wrap pl-6 text-[#fca5a5]">{it.message}</span>}
                                </li>
                            ))}
                            {report.passed && <li className="font-semibold text-[#86efac]">🎉 Mission complete! {mission.learned}</li>}
                        </ul>
                    )}
                    <details className="border-t border-[#1e293b] px-4 py-2 text-xs text-[#94a3b8]">
                        <summary className="cursor-pointer font-semibold">🧪 What is simplified in this {isCompose ? "Compose simulator" : "pipeline simulator"}?</summary>
                        {isCompose ? (
                            <p className="mt-1">
                                Time is simulated: `up` plays a timeline, then the clock jumps 60 seconds. Programs in images are tiny scripts. Restarts wait 1, 2, 4 seconds. The newest Compose Specification needs no top-level `version:`. It is obsolete. See the cheat sheet for the full list.
                            </p>
                        ) : (
                            <p className="mt-1">
                                This is a GitHub Actions-style subset: on, jobs, needs, if, matrix, environments, caches, artifacts, secrets, Docker login and push. Step times are fixed numbers. Reusable workflows, services and outputs are not supported. See the cheat sheet for the full list.
                            </p>
                        )}
                    </details>
                </section>
            </div>
        </div>
    );
}
