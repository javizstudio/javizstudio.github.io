"use client";

import { useEffect, useRef, useState } from "react";
import { CONF, Tmux, play } from "../tmux-dojo/engine";
import { fromEvent, labelOf } from "../tmux-dojo/keys";
import { WORLDS, missions, rankFor, worldStart } from "../tmux-dojo/missions";
import { renderScreen } from "../tmux-dojo/render";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";
import CheatSheet from "./tmux/CheatSheet";
import KeyPad from "./tmux/KeyPad";
import ScreenView from "./tmux/ScreenView";
import TargetPic from "./tmux/TargetPic";

type Saved = { step: number; stars: number; quizStars: number };
type Tab = "terminal" | "conf" | "cheat";

const SAVE_KEY = "tmux-dojo-v1";
const build = (index: number) => {
    const t = new Tmux();
    play(t, missions[index].setup);
    return t;
};
// Ctrl keys the browser needs for itself, unless the game's prefix is that key.
const BROWSER_KEYS = /^[rwtnl]$/i;

export default function TmuxDojo() {
    const [step, setStep] = useState(0);
    const [game, setGame] = useState<Tmux>(() => build(0));
    const [, setVersion] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [tab, setTab] = useState<Tab>("terminal");
    const [focused, setFocused] = useState(false);
    const [line, setLine] = useState("");
    const [confDraft, setConfDraft] = useState<string | null>(null);
    const [confNote, setConfNote] = useState<string | null>(null);
    const screenBox = useRef<HTMLDivElement>(null);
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

    function refocus() {
        setTimeout(() => screenBox.current?.focus(), 0);
    }

    function goTo(index: number, keep?: Saved) {
        setStep(index);
        setGame(build(index));
        setPhase("play");
        setShowHint(false);
        setPicked(null);
        setTab("terminal");
        setLine("");
        setConfDraft(null);
        setConfNote(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        refocus();
    }

    /** After every key or command: bump the screen, and see if the goal is reached. */
    function afterChange(g: Tmux, hinted = showHint) {
        setVersion((v) => v + 1);
        if (phase === "play" && mission.check(g)) {
            setStars((n) => n + (hinted ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
    }
    function press(k: string) {
        game.key(k);
        afterChange(game);
    }
    function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        if (e.key === "Tab" || e.nativeEvent.isComposing) return;
        const k = fromEvent(e);
        if (!k) return;
        if (e.ctrlKey && BROWSER_KEYS.test(e.key) && k !== game.prefixKey) return;
        if (e.ctrlKey && e.shiftKey) return;
        e.preventDefault();
        press(k);
    }
    function sendLine() {
        if (!line) return;
        for (const ch of line) game.key(ch === " " ? "Space" : ch);
        game.key("Enter");
        setLine("");
        afterChange(game);
    }
    function doItForMe() {
        const g = build(step);
        play(g, mission.steps);
        setGame(g);
        setTab("terminal");
        afterChange(g, true);
    }
    function restart() {
        localStorage.removeItem(SAVE_KEY);
        setStars(0);
        setQuizStars(0);
        goTo(0);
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

    // ---------- the config file tab ----------
    const confText = confDraft ?? game.files[CONF] ?? "";
    function saveConf(andSource: boolean) {
        game.writeConf(confText);
        setConfDraft(null);
        if (!andSource) {
            setConfNote(game.running ? "Saved. A running tmux does not read the file by itself. Use source-file to load it." : "Saved. tmux reads this file when the server starts, so a new session will use it.");
        } else if (!game.running) {
            setConfNote("Saved. tmux is not running yet, so there is nothing to reload. It reads the file when you start a session.");
        } else {
            const errs = game.loadConf(confText);
            setConfNote(errs.length ? errs.join("\n") : "Saved and loaded with source-file.");
        }
        afterChange(game);
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a tmux Black Belt!"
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

    const screen = renderScreen(game);
    const prefix = game.prefixKey;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🥋"
                title="tmux Dojo"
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
                    rebuildNote="Each mission sets up its own tmux, so you can start anywhere."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <div className="flex min-h-0 flex-col gap-3">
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
                        hintAction={{ label: "✏ Do it for me", onClick: doItForMe }}
                    />
                    {mission.pic && (
                        <section className="card-pop flex flex-wrap items-center gap-3 p-3" aria-label="Goal picture">
                            <TargetPic pic={mission.pic} />
                            <p className="min-w-40 flex-1 text-sm text-muted-foreground">
                                {mission.pic.shape ? "The goal as a picture. The green pane is the active one at the end." : "The goal, as the status line should look."} Your {labelOf(prefix)} is the prefix key.
                            </p>
                        </section>
                    )}
                </div>

                <section aria-label="tmux" className="flex min-h-96 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
                    <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                        {(
                            [
                                ["terminal", "🖥 Terminal"],
                                ["conf", "📝 .tmux.conf"],
                                ["cheat", "📖 Cheat sheet"],
                            ] as const
                        ).map(([id, text]) => (
                            <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === id ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                {text}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => {
                                setGame(build(step));
                                setConfDraft(null);
                                setConfNote(null);
                                setVersion((v) => v + 1);
                                refocus();
                            }}
                            className="ml-auto rounded-full border border-[#334155] px-3 py-0.5 text-sm hover:bg-[#334155]"
                            title="Start this mission's tmux again"
                        >
                            ↺ Reset
                        </button>
                    </div>

                    {tab === "terminal" && (
                        <div className="flex flex-col gap-3 p-3">
                            <div
                                ref={screenBox}
                                tabIndex={0}
                                role="application"
                                aria-label="tmux terminal. Type here."
                                onKeyDown={onKeyDown}
                                onFocus={() => setFocused(true)}
                                onBlur={() => setFocused(false)}
                                className={`rounded-xl outline-none ring-2 ${focused ? "ring-[#22c55e]" : "ring-[#334155]"}`}
                            >
                                <ScreenView
                                    screen={screen}
                                    focused={focused}
                                    onCell={(c, r) => {
                                        screenBox.current?.focus();
                                        game.click(c, r);
                                        afterChange(game);
                                    }}
                                    onWheel={(up) => {
                                        game.wheel(up);
                                        afterChange(game);
                                    }}
                                />
                            </div>
                            <p className="text-xs text-[#94a3b8]">
                                {focused ? "Typing goes to tmux. " : "👆 Click the screen, then type. "}
                                Keys: {labelOf(prefix)} is the prefix. Some browsers keep Ctrl keys, so use the buttons below if a key does nothing.
                                {game.client.prefix && <strong className="ml-1 text-[#fde68a]">⏳ Prefix pressed.</strong>}
                            </p>
                            <KeyPad prefix={prefix} pending={game.client.prefix} onKey={press} />
                            <form
                                className="flex gap-2"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    sendLine();
                                }}
                            >
                                <input
                                    value={line}
                                    onChange={(e) => setLine(e.target.value)}
                                    aria-label="Type text for the pane or the prompt, then send it"
                                    placeholder="No keyboard? Type text here and press Send (it adds Enter)"
                                    autoCapitalize="off"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    className="min-w-0 flex-1 rounded-full border-2 border-[#334155] bg-[#0b1020] px-3 py-1.5 font-mono text-sm outline-none focus:border-[#22c55e]"
                                />
                                <button type="submit" className="rounded-full bg-[#4ade80] px-4 py-1.5 text-sm font-semibold text-[#0f172a]">
                                    Send
                                </button>
                            </form>
                        </div>
                    )}

                    {tab === "conf" && (
                        <div className="flex flex-1 flex-col gap-2 p-3">
                            <p className="text-sm text-[#94a3b8]">
                                This is <code>~/.tmux.conf</code>. tmux reads it once, when the server starts. A running tmux needs <code>source-file ~/.tmux.conf</code> to load changes. You can also write to it from the terminal with <code>echo &apos;set -g mouse on&apos; &gt;&gt; ~/.tmux.conf</code>.
                            </p>
                            <textarea
                                value={confText}
                                onChange={(e) => setConfDraft(e.target.value)}
                                aria-label="~/.tmux.conf"
                                spellCheck={false}
                                autoCapitalize="off"
                                autoCorrect="off"
                                placeholder={"# one tmux command per line\nset -g mouse on"}
                                className="min-h-56 flex-1 resize-y rounded-xl border-2 border-[#334155] bg-[#0b1020] p-3 font-mono text-[13px] outline-none focus:border-[#22c55e]"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                                <button type="button" onClick={() => saveConf(false)} className="rounded-full border border-[#475569] px-4 py-1.5 text-sm font-semibold hover:bg-[#334155]">
                                    💾 Save
                                </button>
                                <button type="button" onClick={() => saveConf(true)} className="rounded-full bg-[#4ade80] px-4 py-1.5 text-sm font-semibold text-[#0f172a]">
                                    💾 Save and source-file
                                </button>
                            </div>
                            {confNote && <p className="whitespace-pre-wrap text-sm text-[#fde68a]">{confNote}</p>}
                        </div>
                    )}

                    {tab === "cheat" && (
                        <div className="max-h-[70vh] overflow-y-auto bg-background">
                            <CheatSheet prefix={prefix} />
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
