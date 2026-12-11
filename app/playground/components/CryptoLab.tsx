"use client";

import { useEffect, useState } from "react";
import { WORLDS, missions, rankFor, worldStart } from "../crypto-lab/missions";
import Lab from "./crypto/Lab";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "crypto-lab-v1";

export default function CryptoLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [answer, setAnswer] = useState("");
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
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
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify({ step, stars, quizStars }));
        } catch {
            /* private mode */
        }
    }, [step, stars, quizStars]);

    function goTo(index: number, keep?: Saved) {
        setStep(index);
        setPhase("play");
        setAnswer("");
        setFeedback(null);
        setShowHint(false);
        setPicked(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
    }

    function check() {
        const why = mission.check(answer);
        if (why === null) {
            if (phase === "play") {
                setStars((n) => n + (showHint ? 1 : 2));
                setPhase("quiz");
                setPicked(null);
                setFeedback({ ok: true, text: `🎉 Goal reached! ${mission.learned}` });
            } else setFeedback({ ok: true, text: "✅ Still correct." });
        } else setFeedback({ ok: false, text: why });
    }

    function onAnswer(i: number) {
        if (picked !== null) return;
        setPicked(i);
        if (i === mission.quiz.answer) setQuizStars((s) => s + 1);
    }
    function nextMission() {
        if (step + 1 >= missions.length) {
            setPhase("done");
            try {
                localStorage.removeItem(SAVE_KEY);
            } catch {
                /* ignore */
            }
            return;
        }
        goTo(step + 1);
    }
    function restart() {
        try {
            localStorage.removeItem(SAVE_KEY);
        } catch {
            /* ignore */
        }
        setStars(0);
        setQuizStars(0);
        goTo(0);
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Crypto Master!"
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

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🔐"
                title="Crypto Lab"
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
                    rebuildNote="Every mission is self-contained, so you can start in any world."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <p className="mb-3 rounded-xl bg-[#3b1d1d] px-3 py-1.5 text-xs text-[#fca5a5]">
                ⚠ A learning toy. The keys are demo keys and many sizes are tiny on purpose. Never write your own crypto for real systems. Use a vetted library such as Web Crypto, libsodium or OpenSSL.
            </p>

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
                        onAnswer={onAnswer}
                        onNext={nextMission}
                    />
                    <section aria-label="Your answer" className="rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[#e2e8f0]">
                        <label className="block text-xs font-semibold text-[#94a3b8]">
                            Your answer
                            <textarea
                                value={answer}
                                onChange={(e) => {
                                    setAnswer(e.target.value);
                                    setFeedback(null);
                                }}
                                onKeyDown={(e) => {
                                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                                        e.preventDefault();
                                        check();
                                    }
                                }}
                                rows={2}
                                placeholder={mission.placeholder}
                                autoCapitalize="off"
                                autoCorrect="off"
                                spellCheck={false}
                                className="mt-1 w-full resize-y rounded-xl border border-[#334155] bg-[#111c33] p-2 font-mono text-[13px] text-[#e2e8f0] outline-none focus:border-[#60a5fa]"
                            />
                        </label>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button type="button" onClick={check} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                                ✔ Check
                            </button>
                            <button type="button" onClick={() => { setAnswer(""); setFeedback(null); }} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                                ↺ Clear
                            </button>
                            <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter checks</span>
                        </div>
                        <p aria-live="polite" className={`mt-2 min-h-5 text-sm whitespace-pre-wrap ${feedback ? (feedback.ok ? "text-[#86efac]" : "text-[#fde68a]") : ""}`}>
                            {feedback ? (feedback.ok ? feedback.text : `🤔 ${feedback.text}`) : ""}
                        </p>
                    </section>
                </div>

                <section aria-label="Lab" key={mission.id} className="min-w-0 rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[#e2e8f0] lg:max-h-[calc(100vh-9.5rem)] lg:overflow-y-auto">
                    <p className="mb-2 text-xs font-bold tracking-wide text-[#64748b] uppercase">🧪 Lab</p>
                    <Lab mission={mission} answer={answer} setAnswer={(s) => { setAnswer(s); setFeedback(null); }} />
                </section>
            </div>
        </div>
    );
}
