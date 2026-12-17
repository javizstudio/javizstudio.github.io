"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, Terminal, type Phase, type Rank, type SimLine, type SimMission, type SimWorld } from "./sim";

/** What a simulator must offer so the course screen can drive it. */
export type CmdEngine = {
    /** Run one command line */
    exec: (line: string, opts?: { sandbox?: boolean }) => { ok: boolean; lines: SimLine[] };
    /** Changes whenever the state changes, so the screen redraws */
    version: number;
};

export type CmdMission<E> = SimMission & {
    hint: string;
    check: (e: E) => boolean;
    /** Shortcut buttons under the terminal */
    quick: string[];
    /** Used by the tests */
    solve: string[];
};

type Saved = { step: number; stars: number; quizStars: number };

export type CommandCourseProps<E extends CmdEngine> = {
    icon: string;
    title: string;
    saveKey: string;
    worlds: readonly SimWorld[];
    missions: CmdMission<E>[];
    worldStart: (world: number) => number;
    rankFor: (completed: number, total: number) => Rank;
    /** A fresh simulator for mission i */
    create: (index: number) => E;
    /** The free-play simulator, if there is one */
    sandbox?: { create: () => E; welcome: SimLine[]; quick: string[] };
    /** The picture of the current state */
    view: (e: E) => ReactNode;
    /** Names the Tab key can complete */
    completions: (e: E) => string[];
    /** Text for the title bar of the terminal */
    prompt: string;
    welcome: SimLine[];
    /** The `help` text */
    help: (e: E, sandbox: boolean) => SimLine[];
    /** An extra tab, such as a cheat sheet */
    extraTab?: { label: string; content: ReactNode };
    /** A link to a sister game */
    link?: ReactNode;
    doneHeading: string;
    /** The id of this lab in the text-only terminal, such as "redis" */
    terminalLab?: string;
};

/** The course screen for the games where you type commands into a simulator (Redis, Kafka): missions, terminal, picture, quiz. */
export default function CommandCourse<E extends CmdEngine>(p: CommandCourseProps<E>) {
    const { missions } = p;
    const [engine, setEngine] = useState<E>(() => p.create(0));
    const [, setVersion] = useState(0);
    const [lines, setLines] = useState<SimLine[]>(p.welcome);
    const [input, setInput] = useState("");
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [sandbox, setSandbox] = useState(false);
    const [tab, setTab] = useState<"lab" | "extra">("lab");
    const inputRef = useRef<HTMLInputElement>(null);
    const mission = missions[Math.min(step, missions.length - 1)];

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(p.saveKey) ?? "null") as Saved | null;
                if (s && s.step > 0 && s.step < missions.length) setSaved(s);
            } catch {
                /* ignore broken saves */
            }
        }, 0);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        if (step === 0 && stars === 0) return;
        localStorage.setItem(p.saveKey, JSON.stringify({ step, stars, quizStars }));
    }, [step, stars, quizStars, p.saveKey]);

    function load(index: number, keep?: Saved, note?: string) {
        setSandbox(false);
        setEngine(p.create(index));
        setStep(index);
        setPhase("play");
        setShowHint(false);
        setPicked(null);
        setSaved(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setInput("");
        setLines([...p.welcome, ...(note ? [{ kind: "info" as const, text: note }] : [])]);
        setTab("lab");
        setTimeout(() => inputRef.current?.focus(), 0);
    }

    function openSandbox() {
        if (!p.sandbox) return;
        setSandbox(true);
        setEngine(p.sandbox.create());
        setLines(p.sandbox.welcome);
        setInput("");
        setTab("lab");
        setTimeout(() => inputRef.current?.focus(), 0);
    }

    function submit(raw: string) {
        const cmd = raw.trim();
        if (!cmd || (!sandbox && phase !== "play")) return;
        setInput("");
        if (cmd.toLowerCase() === "help") return setLines((l) => [...l, { kind: "cmd" as const, text: "help" }, ...p.help(engine, sandbox)]);
        if (cmd.toLowerCase() === "reset") return sandbox ? openSandbox() : load(step, undefined, "↺ Started again.");
        if (cmd.toLowerCase() === "clear") return setLines([]);
        const res = engine.exec(cmd, { sandbox });
        setVersion(engine.version);
        setLines((l) => [...l, { kind: "cmd" as const, text: cmd }, ...res.lines].slice(-400));
        if (!sandbox && mission.check(engine)) {
            setLines((l) => [...l, { kind: "info" as const, text: `🎉 Mission complete! ${mission.learned}` }]);
            setStars((s) => s + (showHint ? 1 : 2));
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
            localStorage.removeItem(p.saveKey);
            return;
        }
        const next = step + 1;
        load(next, undefined, missions[next].world !== mission.world ? `${p.worlds[missions[next].world].icon} World ${missions[next].world + 1}: ${p.worlds[missions[next].world].title}` : undefined);
    }

    function restart() {
        localStorage.removeItem(p.saveKey);
        setStars(0);
        setQuizStars(0);
        load(0);
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = p.rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done" && !sandbox) {
        return (
            <CourseDone
                heading={p.doneHeading}
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={p.worlds}
                missions={missions}
                actions={
                    <>
                        {p.sandbox && (
                            <button type="button" onClick={openSandbox} className="btn-chunky btn-chunky-primary">
                                🧪 Open the sandbox
                            </button>
                        )}
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Play again
                        </button>
                    </>
                }
            />
        );
    }

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon={p.icon}
                title={p.title}
                terminalLab={p.terminalLab}
                worlds={p.worlds}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => load(p.worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. You keep your stars."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
                extra={
                    <>
                        {p.link}
                        {p.sandbox &&
                            (sandbox ? (
                                <button type="button" onClick={() => load(step)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                    ↩ Back to missions
                                </button>
                            ) : (
                                <button type="button" onClick={openSandbox} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Play freely, with no goals">
                                    🧪 Sandbox
                                </button>
                            ))}
                    </>
                }
            />

            {showOutline && (
                <CourseOutline
                    worlds={p.worlds}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Each mission sets up its own lab, so you can start any world."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        load(p.worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => load(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[36rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
                    {sandbox ? (
                        <section className="card-pop shrink-0 p-4">
                            <h2 className="text-lg font-bold">🧪 Sandbox</h2>
                            <p className="text-sm text-muted-foreground">Try anything. Type help to see the commands.</p>
                        </section>
                    ) : (
                        <MissionCard
                            mission={mission}
                            worlds={p.worlds}
                            step={step}
                            total={missions.length}
                            phase={phase}
                            hint={mission.hint}
                            hintIsCommand
                            showHint={showHint}
                            onShowHint={() => setShowHint(true)}
                            onUseHint={(cmd) => {
                                setInput(cmd);
                                inputRef.current?.focus();
                            }}
                            picked={picked}
                            onAnswer={answer}
                            onNext={nextMission}
                        />
                    )}
                    <Terminal
                        id={`${p.saveKey}-cmd`}
                        lines={lines}
                        input={input}
                        setInput={setInput}
                        onSubmit={submit}
                        inputRef={inputRef}
                        disabled={!sandbox && phase !== "play"}
                        placeholder={sandbox || phase === "play" ? "type a command… (Tab completes)" : "answer the quiz to continue"}
                        quick={sandbox ? (p.sandbox?.quick ?? []) : mission.quick}
                        onHelp={() => setLines((l) => [...l, { kind: "cmd" as const, text: "help" }, ...p.help(engine, sandbox)])}
                        completions={() => p.completions(engine)}
                        prompt={p.prompt}
                    />
                </div>

                <div className="flex min-h-0 flex-col gap-2">
                    <div role="tablist" className="flex gap-2">
                        {(["lab", ...(p.extraTab ? (["extra"] as const) : [])] as const).map((t) => (
                            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full border-2 px-4 py-1 text-sm font-bold ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>
                                {t === "lab" ? "🧱 The lab" : p.extraTab!.label}
                            </button>
                        ))}
                    </div>
                    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">{tab === "lab" ? p.view(engine) : p.extraTab?.content}</div>
                </div>
            </div>
        </div>
    );
}
