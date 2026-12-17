"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { KIND_NAMES, Lab, opsOf } from "../ds-lab/engine";
import { BIG_O, SANDBOX, WORLDS, missions, rankFor, worldStart } from "../ds-lab/missions";
import { StructView } from "./ds/Views";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, Terminal, type Phase, type SimLine } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Tab = "lab" | "bigo";

const SAVE_KEY = "ds-lab-progress-v1";
const WELCOME: SimLine[] = [
    { kind: "info", text: "Welcome to the Data Structure Lab. Type a command and press Enter, or tap a shortcut below." },
    { kind: "info", text: "Every command shows its cost in steps. Type help to see the commands, or reset to start the mission again." },
];
const SANDBOX_WELCOME: SimLine[] = [
    { kind: "info", text: "Sandbox: one of every structure, all empty. Write the name first: s.push 3, q.enqueue Ann, t.insert 5, m.put cat 1, g.edge A B." },
    { kind: "info", text: "Make more with: new stack z   (kinds: array, stack, queue, list, hash, bst, heap, graph)" },
];

export default function DsLab() {
    const [lab, setLab] = useState<Lab>(() => new Lab(missions[0].setup));
    const [, setVersion] = useState(0);
    const [lines, setLines] = useState<SimLine[]>(WELCOME);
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
    const [tab, setTab] = useState<Tab>("lab");
    const inputRef = useRef<HTMLInputElement>(null);

    const mission = missions[Math.min(step, missions.length - 1)];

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

    // ---------- loading a mission ----------
    function load(index: number, keep?: Saved, note?: string) {
        const m = missions[index];
        setSandbox(false);
        setLab(new Lab(m.setup));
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
        setLines([...WELCOME, ...(note ? [{ kind: "info" as const, text: note }] : [])]);
        setTab("lab");
        setTimeout(() => inputRef.current?.focus(), 0);
    }

    function openSandbox() {
        setSandbox(true);
        setLab(new Lab(SANDBOX));
        setLines(SANDBOX_WELCOME);
        setInput("");
        setTab("lab");
        setTimeout(() => inputRef.current?.focus(), 0);
    }

    // ---------- commands ----------
    function help() {
        const out: SimLine[] = [{ kind: "cmd", text: "help" }];
        for (const [name, s] of Object.entries(lab.structs)) out.push({ kind: "out", text: `${name} (${KIND_NAMES[s.kind]}): ${opsOf(s.kind).join(", ")}` });
        out.push({ kind: "info", text: Object.keys(lab.structs).length > 1 ? "Write the name first: s.push 3" : "Example: type an operation and its values, like push 5" });
        if (sandbox) out.push({ kind: "info", text: "new <kind> <name> makes another structure." });
        setLines((l) => [...l, ...out]);
    }

    function submit(raw: string) {
        const cmd = raw.trim();
        if (!cmd || (!sandbox && phase !== "play")) return;
        setInput("");
        if (cmd === "help") return help();
        if (cmd === "reset") return sandbox ? openSandbox() : load(step, undefined, "↺ Started again.");
        if (cmd === "clear") return setLines([]);
        const res = lab.exec(cmd, { allowNew: sandbox });
        setVersion(lab.version);
        setLines((l) => [...l, { kind: "cmd" as const, text: cmd }, ...res.lines].slice(-300));
        if (!sandbox && res.ok && mission.check(lab)) {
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
            localStorage.removeItem(SAVE_KEY);
            return;
        }
        const next = step + 1;
        load(next, undefined, missions[next].world !== mission.world ? `${WORLDS[missions[next].world].icon} World ${missions[next].world + 1}: ${WORLDS[missions[next].world].title}` : undefined);
    }

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        setStars(0);
        setQuizStars(0);
        load(0);
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done" && !sandbox) {
        return (
            <CourseDone
                heading="You're a Data Structure Master!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <>
                        <button type="button" onClick={openSandbox} className="btn-chunky btn-chunky-primary">
                            🧪 Open the sandbox
                        </button>
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Play again
                        </button>
                    </>
                }
            />
        );
    }

    const trail = new Set(lab.trail?.ids ?? []);
    const last = lab.history[lab.history.length - 1];
    const completions = () => [...lab.names().flatMap((n) => [n, ...opsOf(lab.structs[n].kind).map((o) => `${n}.${o}`)]), ...Object.values(lab.structs).flatMap((s) => opsOf(s.kind)), "help", "reset", "clear"];

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🧱"
                title="Data Structure Lab"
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
                    <>
                    <Link href="/playground/ds-python" className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Write the structures yourself, in Python">
                        🐍 Code it in Python
                    </Link>
                    {sandbox ? (
                        <button type="button" onClick={() => load(step)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            ↩ Back to missions
                        </button>
                    ) : (
                        <button type="button" onClick={openSandbox} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Play with every structure, with no goals">
                            🧪 Sandbox
                        </button>
                    )}
                    </>
                }
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Each mission sets up its own structures, so you can start any world."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        load(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => load(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[36rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
                    {sandbox ? (
                        <section className="card-pop shrink-0 p-4">
                            <h2 className="text-lg font-bold">🧪 Sandbox</h2>
                            <p className="text-sm text-muted-foreground">Try anything. Watch each structure change, and the steps each command costs.</p>
                        </section>
                    ) : (
                        <MissionCard
                            mission={mission}
                            worlds={WORLDS}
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
                        id="ds-cmd"
                        lines={lines}
                        input={input}
                        setInput={setInput}
                        onSubmit={submit}
                        inputRef={inputRef}
                        disabled={!sandbox && phase !== "play"}
                        placeholder={sandbox || phase === "play" ? "type a command… (Tab completes)" : "answer the quiz to continue"}
                        quick={sandbox ? ["s.push 1", "q.enqueue Ann", "t.insert 5", "m.put cat 1", "g.edge A B", "h.insert 3"] : mission.quick}
                        onHelp={help}
                        completions={completions}
                        prompt={
                            <>
                                lab <span className="text-[#7dd3fc]">{sandbox ? "sandbox" : Object.keys(lab.structs).join(" ")}</span>
                            </>
                        }
                    />
                </div>

                <div className="flex min-h-0 flex-col gap-2">
                    <div role="tablist" className="flex gap-2">
                        {(["lab", "bigo"] as const).map((t) => (
                            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full border-2 px-4 py-1 text-sm font-bold ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>
                                {t === "lab" ? "🧱 The lab" : "📊 Big-O cheat sheet"}
                            </button>
                        ))}
                    </div>
                    {tab === "lab" ? (
                        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                            <section className="card-pop flex items-center gap-4 p-3" aria-live="polite">
                                <div className="text-center">
                                    <p className="text-xs font-bold uppercase text-muted-foreground">Last command</p>
                                    <p className="text-4xl font-extrabold">{last ? last.steps : "–"}</p>
                                    <p className="text-xs text-muted-foreground">{last ? (last.steps === 1 ? "step" : "steps") : "steps"}</p>
                                </div>
                                <div className="min-w-0 flex-1 text-sm">
                                    {last ? (
                                        <>
                                            <p className="font-semibold">
                                                <code>{last.name}.{last.op}</code> {last.args.join(" ")}
                                            </p>
                                            <div className="mt-1 h-3 overflow-hidden rounded-full bg-muted" title="Steps compared with 20">
                                                <div className={`h-full ${last.steps <= 2 ? "bg-mint" : last.steps <= 6 ? "bg-sunny" : "bg-coral"}`} style={{ width: `${Math.min(100, (last.steps / 20) * 100)}%` }} />
                                            </div>
                                            <p className="mt-1 text-xs text-muted-foreground">{last.steps <= 2 ? "Cheap: about the same however big the structure is (O(1))." : last.steps <= 6 ? "A little work." : "A lot of work: this grows with the size of the structure."}</p>
                                        </>
                                    ) : (
                                        <p className="text-muted-foreground">Run a command to see what it costs. All steps so far: {lab.steps}.</p>
                                    )}
                                </div>
                                <div className="text-center text-xs text-muted-foreground">
                                    <p>All steps</p>
                                    <p className="text-2xl font-bold text-foreground">{lab.steps}</p>
                                </div>
                            </section>
                            {Object.entries(lab.structs).map(([name, s]) => (
                                <StructView key={name} name={name} s={s} trail={lab.trail?.name === name ? trail : new Set()} />
                            ))}
                            <p className="text-xs text-muted-foreground">Yellow shows what the last command touched. A &quot;step&quot; is one thing the computer does: look at an item, move an item, follow an arrow or compare two values.</p>
                        </div>
                    ) : (
                        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                            {BIG_O.map((g) => (
                                <section key={g.name} className="card-pop p-3">
                                    <h3 className="font-bold">{g.name}</h3>
                                    <table className="mt-1 w-full text-left text-sm">
                                        <tbody>
                                            {g.rows.map(([op, cost, why]) => (
                                                <tr key={op} className="border-t border-border align-top">
                                                    <td className="py-1 pr-2 font-semibold">{op}</td>
                                                    <td className="whitespace-nowrap py-1 pr-2 font-mono font-bold text-primary">{cost}</td>
                                                    <td className="py-1 text-muted-foreground">{why}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </section>
                            ))}
                            <p className="text-xs text-muted-foreground">O(1) = the same few steps however big. O(log n) = doubling the size adds one step. O(n) = the steps grow with the size.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
