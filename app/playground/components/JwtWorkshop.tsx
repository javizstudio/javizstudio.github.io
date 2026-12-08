"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Lab, type Verdict } from "../jwt-workshop/lab";
import { missions, rankFor, worldStart, WORLDS, type AppMission, type Mission, type TokenMission } from "../jwt-workshop/missions";
import { Sandbox, type Action, type Snapshot } from "../jwt-workshop/sandbox";
import type { ServerConfig } from "../jwt-workshop/server";
import { chime, click, loadSoundSetting, nope, saveSoundSetting, setSoundEnabled, unlockSound } from "../jwt-workshop/sound";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";
import { AppLab } from "./jwt/AppLab";
import { CheatSheet } from "./jwt/CheatSheet";
import { TokenLab } from "./jwt/TokenLab";

const SAVE_KEY = "jwt-workshop-v1";
type Saved = { step: number; stars: number; quizStars: number };
type Tab = "lab" | "cheat";

function useSound() {
    const [on, setOn] = useState(true);
    useEffect(() => {
        const t = setTimeout(() => {
            const v = loadSoundSetting();
            setOn(v);
            setSoundEnabled(v);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    const toggle = () => {
        setOn((prev) => {
            const next = !prev;
            setSoundEnabled(next);
            saveSoundSetting(next);
            return next;
        });
        unlockSound();
    };
    return { on, toggle };
}

export default function JwtWorkshop() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [tab, setTab] = useState<Tab>("lab");
    const [saved, setSaved] = useState<Saved | null>(null);
    const [busy, setBusy] = useState(false);
    const [showOutline, setShowOutline] = useState(false);
    const [, setVersion] = useState(0);
    const sound = useSound();
    const topRef = useRef<HTMLDivElement>(null);

    // One of these two is active, depending on the mission kind.
    const [lab, setLab] = useState<Lab | null>(null);
    const [sandbox, setSandbox] = useState<Sandbox | null>(null);
    const [snap, setSnap] = useState<Snapshot | null>(null);
    const [subTab, setSubTab] = useState<"preview" | "net" | "files" | "settings">("preview");
    const [openFile, setOpenFile] = useState<string | null>(null);
    const [draft, setDraft] = useState("");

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
    async function loadMission(index: number) {
        const m = missions[index];
        if (!m) return;
        setLab(null);
        setSandbox(null);
        setSnap(null);
        setOpenFile(null);
        if (m.kind === "token") {
            const l = await Lab.create(m.seed);
            setLab(l);
        } else {
            const sb = new Sandbox(m.start.files, m.start.config);
            setSandbox(sb);
            setSnap(sb.snapshot());
            setSubTab(m.open === "settings" ? "settings" : "files");
        }
    }

    const onFirstLoad = useEffectEvent(() => void loadMission(0));
    useEffect(() => {
        const t = setTimeout(() => onFirstLoad(), 0);
        return () => clearTimeout(t);
    }, []);

    function checkDone(m: Mission) {
        if (phase !== "play") return;
        let ok = false;
        if (m.kind === "token" && lab) ok = m.check(lab);
        else if (m.kind === "app" && snap) ok = (m as AppMission).check(snap);
        if (!ok) return;
        chime();
        setStars((s) => s + (showHint ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
    }

    // ---------- token lab actions ----------
    function bumpLab() {
        setVersion((v) => v + 1);
        if (lab) checkDone(mission);
    }
    async function verify(keyChoice: string | null) {
        if (!lab) return;
        unlockSound();
        const v: Verdict = await lab.verify(keyChoice);
        if (v.ok) click();
        else nope();
        setVersion((x) => x + 1);
        checkDone(mission);
    }

    // ---------- app lab actions ----------
    function refreshSnap(sb: Sandbox) {
        const s = sb.snapshot();
        setSnap(s);
        if (openFile && s.files[openFile] !== undefined) setDraft(s.files[openFile]);
        return s;
    }
    async function runAction(a: Action) {
        if (!sandbox) return;
        unlockSound();
        setBusy(true);
        await sandbox.run(a);
        const s = refreshSnap(sandbox);
        setBusy(false);
        if ((mission as AppMission).check(s)) {
            chime();
            setStars((x) => x + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
    }
    function saveFile(name: string, text: string) {
        if (!sandbox) return;
        const sb = sandbox;
        void sb.setFile(name, text).then(() => {
            const s = refreshSnap(sb);
            if ((mission as AppMission).check(s)) {
                chime();
                setStars((x) => x + (showHint ? 1 : 2));
                setPhase("quiz");
                setPicked(null);
            }
        });
    }
    function changeConfig(patch: Partial<ServerConfig>) {
        if (!sandbox) return;
        sandbox.setConfig(patch);
        const s = refreshSnap(sandbox);
        if ((mission as AppMission).check(s)) {
            chime();
            setStars((x) => x + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
    }

    function answer(i: number) {
        if (picked !== null) return;
        setPicked(i);
        if (i === mission.quiz.answer) setQuizStars((s) => s + 1);
        else nope();
    }

    function nextMission() {
        if (step + 1 >= missions.length) {
            setPhase("done");
            localStorage.removeItem(SAVE_KEY);
            return;
        }
        const next = step + 1;
        setStep(next);
        setPhase("play");
        setShowHint(false);
        setPicked(null);
        void loadMission(next);
        topRef.current?.scrollIntoView({ block: "start" });
    }

    function jumpTo(index: number, keep?: Saved) {
        setBusy(true);
        setTimeout(() => {
            setStep(index);
            setPhase("play");
            setShowHint(false);
            setPicked(null);
            setStars(keep?.stars ?? 0);
            setQuizStars(keep?.quizStars ?? 0);
            setSaved(null);
            void loadMission(index).then(() => setBusy(false));
        }, 20);
    }

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        jumpTo(0);
    }

    async function doFix() {
        setShowHint(true);
        if (mission.kind === "token" && lab) {
            for (const s of (mission as TokenMission).steps) await s.run(lab);
            setVersion((x) => x + 1);
            const v = await lab.verify(null);
            if (v.ok) click();
            checkDone(mission);
        } else if (mission.kind === "app" && sandbox) {
            const sb = sandbox;
            const m = mission as AppMission;
            if (m.solution.files) for (const [name, text] of Object.entries(m.solution.files)) await sb.setFile(name, text);
            if (m.solution.config) sb.setConfig(m.solution.config);
            await sb.run({ name: "reload", tab: "A" });
            await sb.runAll(m.steps);
            const s = refreshSnap(sb);
            if (m.check(s)) {
                chime();
                setStars((x) => x + 1);
                setPhase("quiz");
                setPicked(null);
            }
        }
    }

    const maxStars = missions.length * 3;
    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);

    if (phase === "done") {
        return (
            <CourseDone
                heading="You can talk about JWTs properly now."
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

    return (
        <div ref={topRef} className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🪪"
                title="JWT Workshop"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={busy}
                onPickWorld={(w) => jumpTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. Earlier missions are treated as done."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
                extra={
                    <>
                        <button
                            type="button"
                            onClick={sound.toggle}
                            aria-pressed={sound.on}
                            title={sound.on ? "Mute" : "Unmute"}
                            className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent"
                        >
                            {sound.on ? "🔊" : "🔇"}
                        </button>
                        <button type="button" onClick={() => setTab(tab === "cheat" ? "lab" : "cheat")} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            📖 Cheat sheet
                        </button>
                    </>
                }
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={busy}
                    rebuildNote="Starting a world sets your token or app up as if you had finished the worlds before it."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        jumpTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={busy} onContinue={() => jumpTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            {tab === "cheat" ? (
                <CheatSheet />
            ) : (
                <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[36rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                    <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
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
                            onUseHint={() => undefined}
                            picked={picked}
                            onAnswer={answer}
                            onNext={nextMission}
                            hintAction={{ label: `✨ ${mission.fixLabel}`, onClick: () => void doFix() }}
                        />
                        {mission.kind === "app" && snap && (
                            <div className="min-h-0 flex-1 overflow-y-auto">
                                <AppLab
                                    mission={mission as AppMission}
                                    snap={snap}
                                    tab={subTab}
                                    setTab={setSubTab}
                                    files={snap.files}
                                    openFile={openFile}
                                    setOpenFile={(f) => {
                                        setOpenFile(f);
                                        setDraft(f ? snap.files[f] ?? "" : "");
                                    }}
                                    draft={draft}
                                    setDraft={setDraft}
                                    onSaveFile={saveFile}
                                    onAction={(a) => void runAction(a)}
                                    onConfigChange={changeConfig}
                                    disabled={busy || phase !== "play"}
                                />
                            </div>
                        )}
                    </div>
                    <div className="flex min-h-0 flex-col gap-2 lg:overflow-y-auto">
                        {mission.kind === "token" && lab && <TokenLab lab={lab} onChange={bumpLab} onVerify={verify} />}
                        {mission.kind === "app" && (
                            <div className="flex min-h-80 flex-1 items-center justify-center rounded-3xl border-4 border-border bg-background p-4 text-center text-sm text-muted-foreground">
                                <p>Preview, network log, files and settings are on the left. This side is used by the token missions.</p>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
