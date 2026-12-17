"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { HELP, LaunchShell } from "../launch-lab/shell";
import { LaunchHost, type ExecResult } from "../launch-lab/host";
import { WORLDS, hostAt, missions, prepareMission, rankFor, worldStart, type Panel } from "../launch-lab/missions";
import { CheatSheet } from "./launch/CheatSheet";
import { CloudflarePanel } from "./launch/CloudflarePanel";
import { Diagram } from "./launch/Diagram";
import { GamePanel } from "./launch/GamePanel";
import { LemonPanel } from "./launch/LemonPanel";
import { SupabasePanel } from "./launch/SupabasePanel";
import type { Act } from "./launch/ui";
import { CourseDone, CourseOutline, CourseTopBar, FilesPanel, MissionCard, SavedBanner, Terminal, type Phase, type SimLine } from "./sim";

type Game = { host: LaunchHost; shell: LaunchShell };
type Tab = "services" | "files" | "cheat";
type Sub = "map" | Panel;
type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "launch-lab-v1";
const WELCOME: SimLine[] = [
    { kind: "info", text: "Your laptop, your project folder javiz-games. Everything here is simulated in your browser: nothing real is deployed, paid or sent." },
    { kind: "info", text: "Type a command and press Enter. Type help for the list. Dashboards are in the Services tab." },
];
const isCommand = (h: string) => /^(npx|npm|curl|ls|cat|grep|echo) /.test(h);
const newGame = (): Game => {
    const host = new LaunchHost();
    return { host, shell: new LaunchShell(host) };
};

function resolveFile(h: LaunchHost, f: string): string | null {
    if (h.files[f] !== undefined) return f;
    if (f === "supabase/migrations") return Object.keys(h.files).filter((x) => x.startsWith("supabase/migrations/")).sort().slice(-1)[0] ?? null;
    return null;
}

export default function LaunchLab() {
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
    const [last, setLast] = useState<ExecResult | undefined>(undefined);
    const [tab, setTab] = useState<Tab>("services");
    const [sub, setSub] = useState<Sub>("map");
    const [openFile, setOpenFile] = useState<string | null>(null);
    const [draft, setDraft] = useState("");
    const [saved, setSaved] = useState<Saved | null>(null);
    const [busy, setBusy] = useState(false);
    const [showOutline, setShowOutline] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const mission = missions[Math.min(step, missions.length - 1)];
    const h = game.host;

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

    // ---------- missions ----------
    const showFile = (g: Game, name: string | null) => {
        if (!name) return;
        setTab("files");
        setOpenFile(name);
        setDraft(g.host.files[name] ?? "");
    };

    function startMission(g: Game, index: number) {
        const m = missions[index];
        if (!m) return;
        prepareMission(g.host, g.shell, m);
        setVersion(g.host.version);
        if (m.open?.file) {
            const f = resolveFile(g.host, m.open.file);
            if (f) showFile(g, f);
            else setTab("files");
        } else if (m.open?.panel) {
            setTab("services");
            setSub(m.open.panel);
        }
    }

    const onFirstLoad = useEffectEvent(() => startMission(game, 0));
    useEffect(() => {
        const t = setTimeout(() => onFirstLoad(), 0);
        return () => clearTimeout(t);
    }, []);

    const complete = (res: ExecResult | undefined) => {
        if (phase !== "play" || !mission.check(h, res)) return;
        setLines((l) => [...l, { kind: "info", text: `🎉 Mission complete! ${mission.learned}` }]);
        setStars((s) => s + (showHint ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
    };

    const say = (text: string) => setLines((l) => [...l, { kind: "info" as const, text }].slice(-500));

    /** Used by the dashboards: change the world, redraw, check the mission. */
    const act: Act = (fn) => {
        const msg = fn(h);
        h.bump();
        setVersion(h.version);
        if (msg) say(msg);
        complete(last);
    };

    // ---------- commands ----------
    function submit(raw: string) {
        const cmd = raw.trim();
        if (!cmd || phase !== "play") return;
        const before = new Set(Object.keys(h.files));
        const res = game.shell.exec(cmd);
        h.bump();
        setInput("");
        setVersion(h.version);
        if (res.clear) {
            setLines([]);
            return;
        }
        const added = Object.keys(h.files).filter((f) => !before.has(f) && !f.startsWith("out/") && !f.startsWith(".next/"));
        const out: SimLine[] = [{ kind: "cmd", text: res.echo ?? cmd }, ...res.lines];
        if (added.length) out.push({ kind: "info", text: `📄 New file (Files tab): ${added.join(", ")}` });
        setLines((l) => [...l, ...out].slice(-500));
        setLast(res);
        if (added.length) showFile(game, added[0]);
        complete(res);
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
        setLast(undefined);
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
            setLast(undefined);
            setStars(keep?.stars ?? 0);
            setQuizStars(keep?.quizStars ?? 0);
            setOpenFile(null);
            setSaved(null);
            setSub("map");
            setTab("services");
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

    const hintText = typeof mission.hint === "function" ? mission.hint(h) : mission.hint;
    const maxStars = missions.length * 3;
    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);

    if (phase === "done") {
        return (
            <CourseDone
                heading="You launched it!"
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

    const subs: { id: Sub; label: string }[] = [
        { id: "map", label: "🗺 Map" },
        { id: "cloudflare", label: "☁ Cloudflare" },
        { id: "supabase", label: "🗄 Supabase" },
        { id: "lemon", label: "🍋 Lemon Squeezy" },
        { id: "game", label: "🎮 Your game" },
    ];

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🚀"
                title="Launch Lab"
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
                    <button type="button" onClick={() => setTab("cheat")} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Commands, code and docs links. No need to play.">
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
                        hint={hintText}
                        hintIsCommand={isCommand(hintText)}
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
                            mission.fix
                                ? {
                                      label: `✨ ${mission.fix.label}`,
                                      onClick: () => {
                                          const before = new Set(Object.keys(h.files));
                                          mission.fix!.apply(h, game.shell);
                                          h.bump();
                                          setVersion(h.version);
                                          say("✏ Done for you. Look at the Files tab or the Services tab to see what changed.");
                                          const added = Object.keys(h.files).filter((f) => !before.has(f) && !f.startsWith("out/") && !f.startsWith(".next/"));
                                          const f = added[0] ?? (mission.fix!.file ? resolveFile(h, mission.fix!.file) : null);
                                          if (f) showFile(game, f);
                                          else if (mission.fix!.panel) {
                                              setTab("services");
                                              setSub(mission.fix!.panel);
                                          }
                                          complete(last);
                                      },
                                  }
                                : undefined
                        }
                    />
                    <Terminal
                        id="launch-cmd"
                        lines={lines}
                        input={input}
                        setInput={setInput}
                        onSubmit={submit}
                        inputRef={inputRef}
                        disabled={phase !== "play" || busy}
                        placeholder={phase === "play" ? "type a command… (Tab completes file names)" : "answer the quiz to continue"}
                        quick={["ls", "npm run build", "npx wrangler deploy", "npx supabase db push --remote"]}
                        onHelp={() => setLines((l) => [...l, { kind: "cmd", text: "help" }, ...HELP])}
                        completions={() => game.shell.completions()}
                        prompt={
                            <>
                                you@laptop <span className="text-[#7dd3fc]">~/javiz-games</span>
                            </>
                        }
                    />
                </div>

                <div className="flex min-h-0 flex-col gap-2">
                    <div role="tablist" className="flex flex-wrap gap-2">
                        {(["services", "files", "cheat"] as const).map((t) => (
                            <button
                                key={t}
                                type="button"
                                role="tab"
                                aria-selected={tab === t}
                                onClick={() => setTab(t)}
                                className={`rounded-full border-2 px-4 py-1 text-sm font-bold ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                            >
                                {t === "services" ? "🧭 Services" : t === "files" ? `📄 Files (${Object.keys(h.sourceFiles()).length})` : "📖 Cheat sheet"}
                            </button>
                        ))}
                    </div>
                    {tab === "services" && (
                        <section aria-label="Services" className="flex min-h-80 flex-1 flex-col gap-2 overflow-y-auto rounded-3xl border-4 border-border bg-background p-3">
                            <div role="tablist" aria-label="Service" className="flex flex-wrap gap-1.5">
                                {subs.map((s) => (
                                    <button
                                        key={s.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={sub === s.id}
                                        onClick={() => setSub(s.id)}
                                        className={`rounded-full border-2 px-3 py-0.5 text-sm font-semibold ${sub === s.id ? "border-foreground bg-foreground text-background" : "border-border bg-card"}`}
                                    >
                                        {s.label}
                                    </button>
                                ))}
                            </div>
                            {sub === "map" && (
                                <div>
                                    <Diagram />
                                    <p className="mt-2 text-sm">Pick a service above to see its dashboard. The terminal is your laptop. Files you edit are in the Files tab.</p>
                                </div>
                            )}
                            {sub === "cloudflare" && <CloudflarePanel h={h} act={act} />}
                            {sub === "supabase" && <SupabasePanel h={h} act={act} />}
                            {sub === "lemon" && <LemonPanel h={h} act={act} />}
                            {sub === "game" && <GamePanel h={h} act={act} />}
                        </section>
                    )}
                    {tab === "files" && (
                        <FilesPanel
                            files={h.sourceFiles()}
                            openFile={openFile}
                            setOpenFile={setOpenFile}
                            draft={draft}
                            setDraft={setDraft}
                            onSave={(n, t) => {
                                h.write(n, t);
                                setVersion(h.version);
                                say(`💾 Saved ${n}.`);
                                complete(last);
                            }}
                            onDelete={(n) => {
                                h.remove(n);
                                setVersion(h.version);
                            }}
                            onCreate={(n) => {
                                if (h.files[n] === undefined) h.write(n, "");
                                setOpenFile(n);
                                setDraft(h.files[n]);
                                setVersion(h.version);
                            }}
                            newPlaceholder="notes.md"
                            empty={
                                <>
                                    <p>This is your project folder. Edit a file, press Save, then run the command that uses it (build, deploy, db push).</p>
                                    <p className="mt-2">Saving a file changes nothing in the cloud until you deploy or push.</p>
                                </>
                            }
                        />
                    )}
                    {tab === "cheat" && <CheatSheet />}
                </div>
            </div>
        </div>
    );
}
