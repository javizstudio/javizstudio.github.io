"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CHEAT } from "../game-engine-lab/cheatsheet";
import { evaluateCode, evaluateSvg, solutionOf } from "../game-engine-lab/check";
import { WORLDS, missions, rankFor, worldStart } from "../game-engine-lab/missions";
import { PHASER_VERSION } from "../game-engine-lab/phaser-frame";
import { compile } from "../game-engine-lab/runner";
import type { LabMission } from "../game-engine-lab/types";
import CheatSheet from "./gamelab/CheatSheet";
import LiveCanvas from "./gamelab/LiveCanvas";
import ReadCard from "./gamelab/ReadCard";
import RealFrame from "./gamelab/RealFrame";
import SvgStage from "./gamelab/SvgStage";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number; art?: Record<string, string> };
type Shown = { kind: "idle" } | { kind: "result"; passed: boolean; message: string };
type View = "mini" | "real";

const SAVE_KEY = "game-engine-lab-v1";
const startText = (m: LabMission) => (m.kind === "read" ? "" : m.starter);

export default function GameEngineLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(startText(missions[0]));
    const [shown, setShown] = useState<Shown>({ kind: "idle" });
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [showCheat, setShowCheat] = useState(false);
    const [view, setView] = useState<View>("mini");
    const [liveSource, setLiveSource] = useState("");
    const [runId, setRunId] = useState(0);
    const [liveError, setLiveError] = useState("");
    const [art, setArt] = useState<Record<string, string>>({});
    const [ticks, setTicks] = useState<boolean[]>([]);
    const editor = useRef<HTMLTextAreaElement>(null);
    const mission = missions[Math.min(step, missions.length - 1)];

    const onLiveError = useCallback((m: string) => setLiveError(m), []);
    const compiled = useMemo(() => (liveSource ? compile(liveSource) : null), [liveSource]);

    // ---------- progress in localStorage ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Saved | null;
                if (s?.art && typeof s.art === "object") setArt(s.art);
                if (s && s.step > 0 && s.step < missions.length) setSaved(s);
            } catch {
                /* ignore broken saves */
            }
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (step === 0 && stars === 0 && Object.keys(art).length === 0) return;
        localStorage.setItem(SAVE_KEY, JSON.stringify({ step, stars, quizStars, art }));
    }, [step, stars, quizStars, art]);

    function goTo(index: number, keep?: Saved) {
        setStep(index);
        setPhase("play");
        setCode(startText(missions[index]));
        setShown({ kind: "idle" });
        setShowHint(false);
        setPicked(null);
        setLiveSource("");
        setLiveError("");
        setTicks([]);
        setRunId((n) => n + 1);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
        setTimeout(() => editor.current?.focus(), 0);
    }

    function run() {
        if (mission.kind === "read") return;
        const playing = phase === "play";
        const hinted = showHint;
        setLiveError("");
        if (mission.kind === "svg") {
            const v = evaluateSvg(mission, code);
            if (v.passed && mission.savesAs) setArt((a) => ({ ...a, [mission.savesAs!]: code }));
            if (playing && v.passed) {
                setStars((n) => n + (hinted ? 1 : 2));
                setPhase("quiz");
                setPicked(null);
            }
            setShown({
                kind: "result",
                passed: v.passed,
                message: v.passed ? (playing ? `🎉 Mission complete! ${mission.learned}${mission.savesAs ? " Your drawing is saved and will be used in the next games." : ""}` : "✅ Still correct.") : v.message,
            });
            return;
        }
        const c = compile(code);
        if (!c.ok) {
            setLiveSource("");
            setShown({ kind: "result", passed: false, message: `${c.error}${c.line ? ` (line ${c.line})` : ""}` });
            return;
        }
        const v = evaluateCode(mission, code);
        setLiveSource(code);
        setRunId((n) => n + 1);
        if (playing && v.passed) {
            setStars((n) => n + (hinted ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
        setShown({ kind: "result", passed: v.passed, message: v.passed ? (playing ? `🎉 Mission complete! ${mission.learned}` : "✅ Still correct.") : v.message });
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
        setArt({});
        goTo(0);
    }
    function tick(i: number) {
        if (mission.kind !== "read") return;
        const next = Array.from({ length: mission.checklist.length }, (_, k) => (k === i ? !ticks[k] : !!ticks[k]));
        setTicks(next);
        if (next.length && next.every(Boolean) && phase === "play") {
            setStars((n) => n + 2);
            setPhase("quiz");
            setPicked(null);
        }
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            run();
        } else if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            setCode(value.slice(0, a) + "    " + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + 4, a + 4));
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;
    const world = WORLDS[mission.world];

    if (phase === "done") {
        return (
            <CourseDone
                heading="You can make and ship a 2D game!"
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

    const r = shown.kind === "result" ? shown : null;
    const isRead = mission.kind === "read";
    const isSvg = mission.kind === "svg";

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🎮"
                title="Game Engine Lab"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                extra={
                    <button type="button" onClick={() => setShowCheat(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        📖 Cheat sheet
                    </button>
                }
                pickerTitle="Jump to a world. You keep your stars."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
            />
            <p className="mb-3 rounded-2xl bg-sunny/30 px-3 py-2 text-sm">
                🧪 <strong>About the engine:</strong> the game you see here runs on a small <strong>teaching copy</strong> of part of Phaser, written for this lab. It is not Phaser. It covers {CHEAT.length} APIs with the same names and shapes (see the cheat sheet). Missions are checked with it. Switch to <strong>Real Phaser {PHASER_VERSION}</strong> above the game to run your code on the real library (needs internet).
            </p>
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Each mission has its own starter code, so you can start anywhere."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {showCheat && <CheatSheet onClose={() => setShowCheat(false)} />}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            {isRead ? (
                <div className="mx-auto w-full max-w-3xl">
                    <ReadCard mission={mission} ticks={ticks} onTick={tick} picked={picked} onAnswer={answer} onNext={nextMission} step={step} total={missions.length} done={phase === "quiz"} worldLabel={`${world.icon} World ${mission.world + 1}: ${world.title}`} />
                </div>
            ) : (
                <div className="grid flex-1 gap-4 lg:grid-cols-2">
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
                            hintAction={{ label: "✏ Write the code for me", onClick: () => setCode(solutionOf(mission)) }}
                        />
                        <section aria-label="Game" className="rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                            {isSvg ? (
                                <SvgStage svg={code} />
                            ) : (
                                <>
                                    <div className="mb-2 flex flex-wrap items-center gap-2">
                                        {(["mini", "real"] as const).map((v) => (
                                            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${view === v ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                                {v === "mini" ? "🧪 Teaching copy" : `🌐 Real Phaser ${PHASER_VERSION}`}
                                            </button>
                                        ))}
                                    </div>
                                    {!liveSource || !compiled?.ok ? (
                                        <div className="flex aspect-[3/2] items-center justify-center rounded-2xl border-4 border-dashed border-[#334155] p-4 text-center text-[#94a3b8]">Press ▶ Run to start your game here.</div>
                                    ) : view === "mini" ? (
                                        <LiveCanvas source={liveSource} runId={runId} overrides={art} onError={onLiveError} />
                                    ) : (
                                        <RealFrame js={compiled.js} runId={runId} overrides={art} onError={onLiveError} />
                                    )}
                                    {liveError && <p className="mt-2 whitespace-pre-wrap text-[#fca5a5]">❌ {liveError}</p>}
                                </>
                            )}
                        </section>
                    </div>

                    <section aria-label={isSvg ? "SVG" : "TypeScript"} className="flex min-h-96 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
                        <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-2">
                            <span className="rounded-full bg-[#334155] px-3 py-0.5 text-sm font-semibold text-white">{isSvg ? "🎨 art.svg" : "✏ main.ts"}</span>
                            <span className="ml-auto text-xs text-[#64748b]">{isSvg ? "SVG" : "TypeScript"}</span>
                        </div>
                        <textarea ref={editor} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKeyDown} aria-label={isSvg ? "SVG code" : "TypeScript code"} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="min-h-80 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none" />
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                            <button type="button" onClick={run} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                                ▶ Run
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setCode(startText(mission));
                                    setShown({ kind: "idle" });
                                }}
                                className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]"
                            >
                                ↺ Reset
                            </button>
                            <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter runs · Tab indents</span>
                        </div>
                        <div aria-live="polite" className="max-h-48 min-h-14 overflow-y-auto border-t border-[#1e293b] px-4 py-3 text-[13px]">
                            {!r && <p className="text-[#94a3b8]">{isSvg ? "Edit the SVG, then press ▶ Run to check it." : "Edit the code, then press ▶ Run. Your game starts, and I check the mission by running it without a screen for a few seconds."}</p>}
                            {r && <p className={`whitespace-pre-wrap ${r.passed ? "text-[#86efac]" : "text-[#fde68a]"}`}>{r.passed ? r.message : `🤔 ${r.message}`}</p>}
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}
