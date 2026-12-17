"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { checkTask, startAnswer } from "../security-lab/check";
import { missions, rankFor, WORLDS, worldStart } from "../security-lab/missions";
import type { Answer, Verdict } from "../security-lab/types";
import { AlertPanel } from "./security/AlertPanel";
import { AssignPanel } from "./security/AssignPanel";
import { CheatSheet } from "./security/CheatSheet";
import { FixPanel } from "./security/FixPanel";
import { GenPanel } from "./security/GenPanel";
import { OrderPanel } from "./security/OrderPanel";
import { SelectPanel } from "./security/SelectPanel";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Tab = "lab" | "cheat";

const SAVE_KEY = "security-lab-v1";

export default function SecurityLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [answer, setAnswer] = useState<Answer>(() => startAnswer(missions[0].task));
    const [verdict, setVerdict] = useState<Verdict | null>(null);
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [tab, setTab] = useState<Tab>("lab");
    const mission = missions[Math.min(step, missions.length - 1)];

    // ---------- progress in localStorage (read after mount) ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Saved | null;
                if (s && Number.isInteger(s.step) && s.step > 0 && s.step < missions.length) setSaved(s);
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
        setStep(index);
        setPhase("play");
        setAnswer(startAnswer(missions[index].task));
        setVerdict(null);
        setShowHint(false);
        setPicked(null);
        setTab("lab");
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
    }

    function check() {
        const v = checkTask(mission.task, answer);
        const playing = phase === "play";
        if (v.ok && playing) {
            setStars((n) => n + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
        setVerdict(v.ok && !playing ? { ...v, message: `Still correct. ${v.message}` } : v);
    }
    function answerQuiz(i: number) {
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

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Security Defender!"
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

    const task = mission.task;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🛡"
                title="Security Lab"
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
                extra={
                    <button type="button" onClick={() => setTab(tab === "cheat" ? "lab" : "cheat")} aria-pressed={tab === "cheat"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        📖 Cheat sheet
                    </button>
                }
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

            {tab === "cheat" ? (
                <CheatSheet />
            ) : (
                <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
                    <div className="flex flex-col gap-3 lg:sticky lg:top-3">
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
                            onAnswer={answerQuiz}
                            onNext={nextMission}
                        />
                        <section aria-label="Result" aria-live="polite" className="rounded-3xl border-4 border-border bg-card p-3 text-sm">
                            {!verdict && <p className="text-muted-foreground">Build your answer on the right, then press ✔ Check. Everything here is made up and runs only in this page.</p>}
                            {verdict && (
                                <div className={verdict.ok ? "text-[#166534]" : "text-[#92400e]"}>
                                    <p className="font-semibold">{verdict.ok ? `🎉 ${phase === "quiz" && verdict.message.startsWith("Still") ? "" : "Mission complete! "}${verdict.message}` : `🤔 ${verdict.message}`}</p>
                                    {verdict.ok && verdict.details && verdict.details.length > 0 && (
                                        <ul className="mt-2 list-disc pl-5 text-foreground">
                                            {verdict.details.map((d) => (
                                                <li key={d}>{d}</li>
                                            ))}
                                        </ul>
                                    )}
                                    {verdict.ok && <p className="mt-2 text-foreground">💡 {mission.learned}</p>}
                                    {verdict.ok && mission.links && mission.links.length > 0 && (
                                        <p className="mt-2 text-foreground">
                                            Go deeper:{" "}
                                            {mission.links.map((l, i) => (
                                                <span key={l.href}>
                                                    {i > 0 && " · "}
                                                    <Link href={l.href} className="font-semibold text-primary hover:underline">
                                                        {l.label}
                                                    </Link>
                                                </span>
                                            ))}
                                        </p>
                                    )}
                                </div>
                            )}
                        </section>
                    </div>

                    <section aria-label="Your answer" className="flex flex-col gap-4 rounded-3xl border-4 border-border bg-card p-4">
                        {task.kind === "gen" && answer.kind === "gen" && <GenPanel task={task} answer={answer} onChange={setAnswer} />}
                        {task.kind === "select" && answer.kind === "select" && <SelectPanel task={task} picked={answer.picked} onChange={(p) => setAnswer({ kind: "select", picked: p })} />}
                        {task.kind === "assign" && answer.kind === "assign" && <AssignPanel task={task} picks={answer.picks} onChange={(p) => setAnswer({ kind: "assign", picks: p })} />}
                        {task.kind === "order" && answer.kind === "order" && <OrderPanel task={task} order={answer.order} onChange={(o) => setAnswer({ kind: "order", order: o })} />}
                        {task.kind === "fix" && answer.kind === "fix" && <FixPanel task={task} picks={answer.picks} onChange={(p) => setAnswer({ kind: "fix", picks: p })} />}
                        {task.kind === "alert" && answer.kind === "alert" && <AlertPanel threshold={answer.threshold} onChange={(n) => setAnswer({ kind: "alert", threshold: n })} />}
                        <div className="flex flex-wrap items-center gap-3 border-t-2 border-border pt-3">
                            <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                                ✔ Check
                            </button>
                            <button type="button" onClick={() => { setAnswer(startAnswer(task)); setVerdict(null); }} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                ↺ Start over
                            </button>
                            <span className="ml-auto text-xs text-muted-foreground">Defensive and made up: no real sites, no real attacks.</span>
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}
