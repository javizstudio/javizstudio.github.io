"use client";

import { useEffect, useRef, useState } from "react";
import { Emacs, play } from "../emacs-dojo/engine";
import { BROWSER_KEEPS, emacsLabels, fromEvent } from "../emacs-dojo/keys";
import { WORLDS, build, missions, rankFor, worldStart } from "../emacs-dojo/missions";
import { renderFrame } from "../emacs-dojo/render";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";
import CheatSheet from "./emacs/CheatSheet";
import KeyPad from "./emacs/KeyPad";
import ScreenView from "./emacs/ScreenView";
import TargetPic from "./emacs/TargetPic";

type Saved = { step: number; stars: number; quizStars: number };
type Tab = "emacs" | "cheat";

const SAVE_KEY = "emacs-dojo-v1";

export default function EmacsDojo() {
    const [step, setStep] = useState(0);
    const [game, setGame] = useState<Emacs>(() => build(missions[0]));
    const [, setVersion] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [keysUsed, setKeysUsed] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [tab, setTab] = useState<Tab>("emacs");
    const [focused, setFocused] = useState(false);
    const [line, setLine] = useState("");
    const [note, setNote] = useState("");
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
        setGame(build(missions[index]));
        setPhase("play");
        setShowHint(false);
        setPicked(null);
        setTab("emacs");
        setLine("");
        setNote("");
        setKeysUsed(0);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        refocus();
    }

    /** After every key: redraw, and see if the goal is reached. */
    function afterChange(g: Emacs, hinted = showHint) {
        setVersion((v) => v + 1);
        setKeysUsed(g.keyCount);
        if (phase === "play" && mission.check(g)) {
            const slow = mission.par !== undefined && g.keyCount > mission.par;
            setStars((n) => n + (hinted || slow ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
    }
    function press(k: string) {
        game.key(k);
        afterChange(game);
    }
    function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        if (e.nativeEvent.isComposing) return;
        const k = fromEvent(e);
        if (!k) return;
        if (BROWSER_KEEPS.test(k)) {
            setNote("Your browser keeps Ctrl-n, Ctrl-t and Ctrl-w for itself. Tap the C-n, C-t or C-w button below.");
            return;
        }
        // Tab moves focus along the page, except when it is needed to complete a name.
        if (k === "Tab" && !game.mini) return;
        if (e.ctrlKey && e.shiftKey) return;
        e.preventDefault();
        setNote("");
        press(k);
    }
    function sendLine(withEnter: boolean) {
        if (!line) return;
        for (const ch of line) game.key(ch === " " ? "Space" : ch);
        if (withEnter) game.key("Enter");
        setLine("");
        afterChange(game);
    }
    function doItForMe() {
        const g = build(mission);
        play(g, mission.steps);
        setGame(g);
        setTab("emacs");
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

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're an Emacs Master!"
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

    const frame = renderFrame(game);
    const pending = game.pending.length || game.argState || game.metaPending ? game.echo().text : "";
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🪶"
                title="Emacs Dojo"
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
                    rebuildNote="Each mission sets up its own Emacs, so you can start anywhere."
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
                    {(mission.pic || mission.par !== undefined) && (
                        <section className="card-pop space-y-2 p-3" aria-label="Goal picture">
                            {mission.pic && <TargetPic pic={mission.pic} />}
                            {mission.pic?.caption && <p className="text-sm text-muted-foreground">{mission.pic.caption}</p>}
                            {mission.par !== undefined && (
                                <p className="text-sm">
                                    ⭐ Extra star for <strong>{mission.par} keys or fewer</strong> without help. Keys so far: <strong className={keysUsed > mission.par ? "text-coral" : ""}>{keysUsed}</strong>. Typed letters count.
                                </p>
                            )}
                        </section>
                    )}
                </div>

                <section aria-label="Emacs" className="flex min-h-96 flex-col overflow-hidden rounded-3xl border-4 border-[#334155] bg-[#e2e8f0] text-[#0f172a]">
                    <div className="flex flex-wrap items-center gap-2 bg-[#334155] px-3 py-2">
                        {(
                            [
                                ["emacs", "🪶 Emacs"],
                                ["cheat", "📖 Cheat sheet"],
                            ] as const
                        ).map(([id, text]) => (
                            <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === id ? "bg-[#f8fafc] text-[#0f172a]" : "text-[#cbd5e1] hover:text-white"}`}>
                                {text}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => {
                                setGame(build(mission));
                                setKeysUsed(0);
                                setNote("");
                                setVersion((v) => v + 1);
                                refocus();
                            }}
                            className="ml-auto rounded-full border border-[#64748b] px-3 py-0.5 text-sm text-[#e2e8f0] hover:bg-[#475569]"
                            title="Start this mission's Emacs again"
                        >
                            ↺ Reset
                        </button>
                    </div>

                    {tab === "emacs" && (
                        <div className="flex flex-col gap-3 bg-card p-3 text-foreground">
                            <div
                                ref={screenBox}
                                tabIndex={0}
                                role="application"
                                aria-label="Emacs. Type here."
                                onKeyDown={onKeyDown}
                                onFocus={() => setFocused(true)}
                                onBlur={() => setFocused(false)}
                                className={`rounded-xl outline-none ring-2 ${focused ? "ring-[#22c55e]" : "ring-[#94a3b8]"}`}
                            >
                                <ScreenView
                                    frame={frame}
                                    focused={focused}
                                    onCell={(c, r) => {
                                        screenBox.current?.focus();
                                        game.click(c, r);
                                        afterChange(game);
                                    }}
                                />
                            </div>
                            {game.completions && <p className="rounded-lg bg-muted px-3 py-1.5 font-mono text-xs">Choices: {game.completions.join("   ")}</p>}
                            <p className="text-xs text-muted-foreground">
                                {focused ? "Typing goes to Emacs. " : "👆 Click the screen, then type. "}
                                <strong>C-</strong> is Ctrl, <strong>M-</strong> is Alt (or press Esc first). Browsers keep Ctrl-n, Ctrl-t and Ctrl-w: use the buttons for those.
                                {game.mini && " Tab completes a name."}
                                {note && <strong className="ml-1 text-coral">{note}</strong>}
                            </p>
                            <KeyPad pending={pending} onKey={press} />
                            <form
                                className="flex flex-wrap gap-2"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    sendLine(true);
                                }}
                            >
                                <input
                                    value={line}
                                    onChange={(e) => setLine(e.target.value)}
                                    aria-label="Type text for the buffer or the minibuffer, then send it"
                                    placeholder="No keyboard? Type text here"
                                    autoCapitalize="off"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    className="min-w-40 flex-1 rounded-full border-2 border-border bg-background px-3 py-1.5 font-mono text-sm outline-none focus:border-primary"
                                />
                                <button type="button" onClick={() => sendLine(false)} className="rounded-full border-2 border-border px-4 py-1.5 text-sm font-semibold hover:bg-accent">
                                    Send
                                </button>
                                <button type="submit" className="rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground">
                                    Send + Enter
                                </button>
                            </form>
                            <p className="text-xs text-muted-foreground">
                                {game.pending.length ? `Pending keys: ${emacsLabels(game.pending)}` : "Send types the text key by key. Send + Enter adds the Enter key at the end."}
                            </p>
                        </div>
                    )}

                    {tab === "cheat" && (
                        <div className="max-h-[70vh] overflow-y-auto bg-background">
                            <CheatSheet />
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
