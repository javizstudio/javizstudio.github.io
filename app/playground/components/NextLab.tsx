"use client";

import { useEffect, useState } from "react";
import { WORLDS, missions, rankFor, worldStart, type Mission } from "../next-lab/missions";
import BatchLab from "./nextlab/BatchLab";
import BoundaryLab from "./nextlab/BoundaryLab";
import CacheLab from "./nextlab/CacheLab";
import FilesLab from "./nextlab/FilesLab";
import FixLab from "./nextlab/FixLab";
import ListLab from "./nextlab/ListLab";
import { CheatSheet, QuizPanel } from "./nextlab/Panels";
import PickLab from "./nextlab/PickLab";
import RenderLab from "./nextlab/RenderLab";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "next-lab-v1";

function Lab({ mission, index, onSolved }: { mission: Mission; index: number; onSolved: () => void }) {
    const lab = mission.lab;
    switch (lab.kind) {
        case "render":
            return <RenderLab lab={lab} onSolved={onSolved} />;
        case "list":
            return <ListLab lab={lab} onSolved={onSolved} />;
        case "batch":
            return <BatchLab lab={lab} onSolved={onSolved} />;
        case "fix":
            return <FixLab lab={lab} seed={index + 1} onSolved={onSolved} />;
        case "pick":
            return <PickLab lab={lab} onSolved={onSolved} />;
        case "files":
            return <FilesLab lab={lab} onSolved={onSolved} />;
        case "boundary":
            return <BoundaryLab lab={lab} onSolved={onSolved} />;
        case "cache":
            return <CacheLab lab={lab} onSolved={onSolved} />;
    }
}

export default function NextLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [panel, setPanel] = useState<"cheat" | "quiz" | null>(null);
    const [celebrate, setCelebrate] = useState(false);
    const mission = missions[Math.min(step, missions.length - 1)];

    // ---------- progress in localStorage ----------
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
        setShowHint(false);
        setPicked(null);
        setCelebrate(false);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
    }
    function solved() {
        if (phase !== "play") return;
        setStars((n) => n + (showHint ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
        setCelebrate(true);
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

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You know React and Next.js!"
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
                icon="⚛️"
                title="React & Next.js Lab"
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
                    <>
                        <button type="button" onClick={() => setPanel("cheat")} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            📋 Cheat sheet
                        </button>
                        <button type="button" onClick={() => setPanel("quiz")} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            🧠 Quiz
                        </button>
                    </>
                }
            />
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Every mission starts from a fresh lab, so you can start anywhere."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {panel === "cheat" && <CheatSheet onClose={() => setPanel(null)} />}
            {panel === "quiz" && <QuizPanel onClose={() => setPanel(null)} />}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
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
                        onAnswer={answer}
                        onNext={nextMission}
                    />
                    {celebrate && phase === "quiz" && <p className="rounded-2xl border-2 border-mint bg-mint/25 px-3 py-2 text-sm font-semibold">🎉 Mission complete! {mission.learned}</p>}
                    {mission.doc && (
                        <p className="rounded-2xl bg-muted px-3 py-2 text-xs text-muted-foreground">
                            📖 Based on the Next.js 16 docs: <code className="break-all">node_modules/next/dist/docs/{mission.doc}</code>
                        </p>
                    )}
                </div>
                <div className="min-w-0">
                    <Lab key={mission.id} mission={mission} index={step} onSolved={solved} />
                </div>
            </div>
        </div>
    );
}
