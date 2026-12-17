"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { applyFileStep, isFileStep, newGame } from "../terraform-lab/game";
import { HELP, type TfShell } from "../terraform-lab/shell";
import type { TfHost } from "../terraform-lab/host";
import { WORLDS, hostAt, missions, prepareMission, rankFor, worldStart } from "../terraform-lab/missions";
import { CheatSheet } from "./terraform/CheatSheet";
import { CloudPanel, StatePanel } from "./terraform/Panels";
import { CourseDone, CourseOutline, CourseTopBar, FilesPanel, MissionCard, SavedBanner, Terminal, type Phase, type SimLine } from "./sim";

type Game = { host: TfHost; shell: TfShell };
type Tab = "files" | "state" | "cloud" | "cheat";
type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "terraform-lab-v1";
const WELCOME: SimLine[] = [
    { kind: "info", text: "Your laptop, folder ~/infra. Everything here is simulated in your browser: no real cloud is touched and nothing is paid for." },
    { kind: "info", text: "Edit .tf files in the Files tab (press Save), then run terraform commands here. Type help for the list. tofu works too." },
];
const isCommand = (h: string) => /^terraform /.test(h);

export default function TerraformLab() {
    const [game, setGame] = useState<Game>(newGame);
    const [, setVersion] = useState(0);
    const [lines, setLines] = useState<SimLine[]>(WELCOME);
    const [input, setInput] = useState("");
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [tab, setTab] = useState<Tab>("files");
    const [openFile, setOpenFile] = useState<string | null>(null);
    const [draft, setDraft] = useState("");
    const [saved, setSaved] = useState<Saved | null>(null);
    const [busy, setBusy] = useState(false);
    const [showOutline, setShowOutline] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const mission = missions[Math.min(step, missions.length - 1)];
    const h = game.host;
    const waiting = game.shell.waiting;

    // ---------- progress in localStorage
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

    // ---------- missions
    const showFile = (g: Game, name: string | null) => {
        if (!name || g.host.files[name] === undefined) return;
        setTab("files");
        setOpenFile(name);
        setDraft(g.host.files[name]);
    };

    function startMission(g: Game, index: number) {
        const m = missions[index];
        if (!m) return;
        prepareMission(g.host, g.shell, m);
        setVersion(g.host.version);
        setTab("files");
        showFile(g, m.open ?? Object.keys(g.host.sourceFiles()).find((f) => f.endsWith(".tf")) ?? null);
    }

    const onFirstLoad = useEffectEvent(() => startMission(game, 0));
    useEffect(() => {
        const t = setTimeout(() => onFirstLoad(), 0);
        return () => clearTimeout(t);
    }, []);

    const complete = () => {
        if (phase !== "play" || !mission.check(h)) return;
        setLines((l) => [...l, { kind: "info", text: `🎉 Mission complete! ${mission.learned}` }]);
        setStars((s) => s + (showHint ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
    };

    const say = (text: string) => setLines((l) => [...l, { kind: "info" as const, text }].slice(-600));

    // ---------- commands
    function submit(raw: string) {
        const cmd = raw.trim();
        if (!cmd || phase !== "play") return;
        const before = new Set(Object.keys(h.files));
        const openBefore = openFile ? h.files[openFile] : undefined;
        const res = game.shell.exec(cmd);
        setInput("");
        setVersion(h.version);
        if (res.clear) {
            setLines([]);
            return;
        }
        const added = Object.keys(h.files).filter((f) => !before.has(f) && !f.startsWith(".terraform/"));
        const out: SimLine[] = [{ kind: "cmd", text: res.echo ?? cmd }, ...res.lines];
        if (added.length) out.push({ kind: "info", text: `📄 New file (Files tab): ${added.join(", ")}` });
        setLines((l) => [...l, ...out].slice(-600));
        if (added.length && !added.every((f) => f.startsWith("."))) showFile(game, added.find((f) => !f.startsWith(".")) ?? null);
        // a command such as terraform fmt can rewrite the file that is open
        if (openFile && h.files[openFile] !== undefined && h.files[openFile] !== openBefore) setDraft(h.files[openFile]);
        complete();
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
        if (missions[next].world !== mission.world) setLines((l) => [...l, { kind: "info", text: `${WORLDS[missions[next].world].icon} World ${missions[next].world + 1}: ${WORLDS[missions[next].world].title}` }]);
        setStep(next);
        setPhase("play");
        setShowHint(false);
        setPicked(null);
        startMission(game, next);
        setTimeout(() => inputRef.current?.focus(), 0);
    }

    function jumpTo(index: number, keep?: Saved) {
        setBusy(true);
        setTimeout(() => {
            const g = index === 0 ? newGame() : hostAt(index);
            setGame(g);
            setStep(index);
            setPhase("play");
            setShowHint(false);
            setPicked(null);
            setStars(keep?.stars ?? 0);
            setQuizStars(keep?.quizStars ?? 0);
            setOpenFile(null);
            setSaved(null);
            setLines([...WELCOME, ...(index > 0 ? [{ kind: "info" as const, text: `⏩ Your project is set up as if you finished missions 1 to ${index}.` }] : [])]);
            startMission(g, index);
            setBusy(false);
            setTimeout(() => inputRef.current?.focus(), 0);
        }, 20);
    }

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        jumpTo(0);
    }

    const maxStars = missions.length * 3;
    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);

    if (phase === "done") {
        return (
            <CourseDone
                heading="You can drive Terraform!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <button type="button" onClick={restart} className="btn-chunky btn-chunky-primary">
                        🔄 Play again
                    </button>
                }
            />
        );
    }

    const tabs: { id: Tab; label: string }[] = [
        { id: "files", label: `📄 Files (${Object.keys(h.sourceFiles()).length})` },
        { id: "state", label: `🗂 State (${h.state().instances.length})` },
        { id: "cloud", label: `☁ Cloud (${h.cloud.list().length})` },
        { id: "cheat", label: "📖 Cheat sheet" },
    ];

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🏗"
                title="Terraform Lab"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={busy}
                onPickWorld={(w) => jumpTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. Your project is set up as if you finished the earlier missions."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
                extra={
                    <button type="button" onClick={() => setTab("cheat")} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Commands, block syntax and the plan symbols, with links to the docs">
                        📖 Cheat sheet
                    </button>
                }
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={busy}
                    rebuildNote="Starting a world sets up your project as if you'd finished the worlds before it."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        jumpTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={busy} onContinue={() => jumpTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[36rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
                    <MissionCard
                        mission={mission}
                        worlds={WORLDS}
                        step={step}
                        total={missions.length}
                        phase={phase}
                        hint={mission.hint}
                        hintIsCommand={isCommand(mission.hint)}
                        showHint={showHint}
                        onShowHint={() => setShowHint(true)}
                        onUseHint={(cmd) => {
                            setInput(cmd);
                            inputRef.current?.focus();
                        }}
                        picked={picked}
                        onAnswer={answer}
                        onNext={nextMission}
                        hintAction={
                            mission.fixLabel
                                ? {
                                      label: `✨ ${mission.fixLabel}`,
                                      onClick: () => {
                                          let first: string | null = null;
                                          for (const s of mission.solve) {
                                              if (!isFileStep(s)) continue;
                                              applyFileStep(h, s);
                                              first ??= s.file;
                                          }
                                          setVersion(h.version);
                                          say("✏ Done for you. Look at the Files tab. Then run the command that uses it.");
                                          showFile(game, first && h.files[first] !== undefined ? first : mission.open ?? null);
                                          complete();
                                      },
                                  }
                                : undefined
                        }
                    />
                    <Terminal
                        id="terraform-cmd"
                        lines={lines}
                        input={input}
                        setInput={setInput}
                        onSubmit={submit}
                        inputRef={inputRef}
                        disabled={phase !== "play" || busy}
                        placeholder={phase !== "play" ? "answer the quiz to continue" : waiting ? "type your answer (for example yes)…" : "type a command… (Tab completes names)"}
                        quick={waiting ? ["yes", "no"] : ["ls", "terraform init", "terraform plan", "terraform apply", "terraform state list"]}
                        onHelp={() => setLines((l) => [...l, { kind: "cmd", text: "help" }, ...HELP])}
                        completions={() => game.shell.completions()}
                        prompt={
                            <>
                                you@laptop <span className="text-[#7dd3fc]">~/infra</span> <span className="text-[#fde68a]">({h.workspace})</span>
                                {waiting ? <span className="text-[#4ade80]"> · waiting for your answer</span> : null}
                            </>
                        }
                    />
                </div>

                <div className="flex min-h-0 flex-col gap-2">
                    <div role="tablist" className="flex flex-wrap gap-2">
                        {tabs.map((t) => (
                            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`rounded-full border-2 px-4 py-1 text-sm font-bold ${tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>
                                {t.label}
                            </button>
                        ))}
                    </div>
                    {tab === "files" && (
                        <FilesPanel
                            files={h.sourceFiles()}
                            openFile={openFile}
                            setOpenFile={setOpenFile}
                            draft={draft}
                            setDraft={setDraft}
                            onSave={(n, t) => {
                                const why = h.write(n, t);
                                setVersion(h.version);
                                say(why ? `🚫 ${why}` : `💾 Saved ${n}.`);
                                if (!why) complete();
                            }}
                            onDelete={(n) => {
                                h.remove(n);
                                setVersion(h.version);
                                complete();
                            }}
                            onCreate={(n) => {
                                if (h.files[n] === undefined) {
                                    const why = h.write(n, "");
                                    if (why) {
                                        say(`🚫 ${why}`);
                                        return;
                                    }
                                }
                                setOpenFile(n);
                                setDraft(h.files[n]);
                                setVersion(h.version);
                            }}
                            applyLabel={(n) => (n.endsWith(".tf") || n.endsWith(".tfvars") ? "Save & terraform plan" : null)}
                            onApply={(n, t) => {
                                const why = h.write(n, t);
                                if (why) {
                                    say(`🚫 ${why}`);
                                    return;
                                }
                                submit("terraform plan");
                            }}
                            applyDisabled={phase !== "play" || busy || !!waiting}
                            newPlaceholder="backend.tf"
                            empty={
                                <>
                                    <p>This is your project folder. Pick a file, edit it and press Save. Then run the command that uses it (plan, apply, fmt, validate).</p>
                                    <p className="mt-2">Saving a file changes nothing in the cloud until you apply. The state file is not here on purpose: use terraform state commands.</p>
                                </>
                            }
                        />
                    )}
                    {tab === "state" && <StatePanel h={h} />}
                    {tab === "cloud" && <CloudPanel h={h} />}
                    {tab === "cheat" && <CheatSheet />}
                </div>
            </div>
        </div>
    );
}
