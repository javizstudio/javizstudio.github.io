"use client";

import { useEffect, useMemo, useState } from "react";
import { run } from "../jpa-lab/engine";
import { WORLDS, grade, missions, rankFor, settingsOf, worldStart } from "../jpa-lab/missions";
import { SCENARIOS, type Settings } from "../jpa-lab/scenarios";
import { CheatSheet } from "./jpa/CheatSheet";
import { LaneChips, LaneLogs, LockView, TableView } from "./jpa/Replay";
import { Timeline } from "./jpa/Timeline";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
const SAVE_KEY = "jpa-lab-v1";
const SPEED_MS = 650;

export default function JpaLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [settings, setSettings] = useState<Settings>(() => settingsOf(missions[0], missions[0].start));
    const [order, setOrder] = useState<string[]>(missions[0].start.order);
    const [frame, setFrame] = useState<number | null>(null);
    const [playing, setPlaying] = useState(false);
    const [verdict, setVerdict] = useState<string | null>(null);
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [tab, setTab] = useState<"lab" | "cheat">("lab");
    const [hinted, setHinted] = useState(false);

    const mission = missions[Math.min(step, missions.length - 1)];
    const scenario = SCENARIOS[mission.scenario];
    const built = useMemo(() => scenario.build(settings), [scenario, settings]);
    const trace = useMemo(() => (frame === null ? null : run(built, order)), [frame, built, order]);
    const last = trace ? trace.frames.length - 1 : 0;
    const current = trace && frame !== null ? trace.frames[Math.min(frame, last)] : null;
    const lanes = built.lanes;
    const running = frame !== null;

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

    // ---------- playback ----------
    function finish() {
        const g = grade(mission, { s: settings, order });
        setPlaying(false);
        setVerdict(g.problem);
        if (g.problem === null && phase === "play") {
            setStars((n) => n + (hinted ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
    }
    function goFrame(n: number) {
        if (!trace) return;
        const to = Math.max(0, Math.min(last, n));
        setFrame(to);
        if (to === last) finish();
        else setVerdict(null);
    }
    useEffect(() => {
        if (!playing || frame === null) return;
        const t = setTimeout(() => goFrame(frame + 1), SPEED_MS);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [playing, frame]);

    function startRun() {
        setVerdict(null);
        setFrame(0);
        setPlaying(true);
    }
    function reset() {
        setFrame(null);
        setPlaying(false);
        setVerdict(null);
    }

    // ---------- editing ----------
    function setOne(key: string, value: string) {
        setSettings((s) => ({ ...s, [key]: value }));
        reset();
    }
    function move(i: number, dir: -1 | 1) {
        reorder(i, i + dir);
    }
    function reorder(from: number, to: number) {
        if (to < 0 || to >= order.length || from === to) return;
        setOrder((o) => {
            const n = [...o];
            const [x] = n.splice(from, 1);
            n.splice(to, 0, x);
            return n;
        });
        reset();
    }
    function resetMission() {
        setSettings(settingsOf(mission, mission.start));
        setOrder(mission.start.order);
        reset();
    }
    function doItForMe() {
        setHinted(true);
        setSettings(settingsOf(mission, mission.solution));
        setOrder(mission.solution.order);
        reset();
    }

    function goTo(index: number, keep?: Saved) {
        const m = missions[index];
        setStep(index);
        setPhase("play");
        setSettings(settingsOf(m, m.start));
        setOrder(m.start.order);
        reset();
        setShowHint(false);
        setHinted(false);
        setPicked(null);
        setTab("lab");
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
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
                heading="You can read any transaction timeline!"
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

    const defs = scenario.settings.filter((d) => mission.controls.includes(d.key));
    const fixed = scenario.settings.filter((d) => !mission.controls.includes(d.key));

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🗄"
                title="JPA Lab"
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
                    <button type="button" onClick={() => setTab(tab === "cheat" ? "lab" : "cheat")} aria-pressed={tab === "cheat"} className="rounded-full border-2 border-border px-3 py-0.5 text-sm font-semibold hover:bg-accent">
                        {tab === "cheat" ? "← Back to the lab" : "📖 Cheat sheet"}
                    </button>
                }
            />
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Every mission starts from a fresh database, so you can start anywhere."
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
                <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                    <div className="flex min-w-0 flex-col gap-3">
                        <MissionCard mission={mission} worlds={WORLDS} step={step} total={missions.length} phase={phase} hint={mission.hint} hintIsCommand={false} showHint={showHint} onShowHint={() => setShowHint(true)} onUseHint={() => {}} picked={picked} onAnswer={answer} onNext={nextMission} hintAction={{ label: "🛠 Set it up for me", onClick: doItForMe }} />

                        <section aria-label="Settings" className="card-pop p-3">
                            <h2 className="text-sm font-bold">⚙ Settings</h2>
                            <div className="mt-1 grid gap-2 sm:grid-cols-2">
                                {defs.map((d) => (
                                    <label key={d.key} className="text-sm font-semibold">
                                        {d.label}
                                        <select value={settings[d.key]} onChange={(e) => setOne(d.key, e.target.value)} className="mt-0.5 block w-full rounded-lg border-2 border-border bg-background px-2 py-1 text-sm font-normal">
                                            {d.options.map((o) => (
                                                <option key={o.value} value={o.value}>
                                                    {o.label}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                ))}
                                {defs.length === 0 && <p className="text-sm text-muted-foreground">No dropdowns in this mission. Only the order matters.</p>}
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">
                                Fixed here: {built.cfg.db === "mysql" ? "MySQL 8 InnoDB" : "PostgreSQL"}, {{ RU: "READ UNCOMMITTED", RC: "READ COMMITTED", RR: "REPEATABLE READ", SER: "SERIALIZABLE" }[built.cfg.iso]}
                                {fixed
                                    .filter((d) => d.key !== "db" && d.key !== "iso")
                                    .map((d) => `, ${d.label}: ${d.options.find((o) => o.value === settings[d.key])?.label}`)
                                    .join("")}
                            </p>
                        </section>

                        <section aria-label="Timeline steps">
                            <h2 className="mb-1 text-sm font-bold">🧵 Timeline: move the steps (▲ ▼ or drag). Top row happens first.</h2>
                            <Timeline steps={built.steps} order={order} lanes={lanes} activeId={current?.stepId ?? null} locked={running} onMove={move} onReorder={reorder} />
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                <button type="button" onClick={startRun} disabled={playing} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                                    ▶ Run
                                </button>
                                <button type="button" onClick={resetMission} className="rounded-full border-2 border-border px-3 py-1 text-sm hover:bg-accent">
                                    ↺ Start again
                                </button>
                                {running && <span className="text-xs text-muted-foreground">Reset the replay to edit the steps.</span>}
                            </div>
                        </section>
                    </div>

                    <div className="flex min-w-0 flex-col gap-3" aria-live="polite">
                        <section aria-label="Replay" className="rounded-3xl border-4 border-[#1e293b] bg-[#0b1220] p-3 text-[#e2e8f0]">
                            {!current || !trace ? (
                                <p className="text-sm text-[#94a3b8]">Press ▶ Run. I replay the timeline step by step. You will see each lane&apos;s SQL, the rows (committed and uncommitted), the locks and any exception.</p>
                            ) : (
                                <div className="space-y-3">
                                    <div className="flex flex-wrap items-center gap-2 text-sm">
                                        <button type="button" onClick={() => (setPlaying(false), goFrame(0))} className="rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#1e293b]" aria-label="First step">
                                            ⏮
                                        </button>
                                        <button type="button" onClick={() => (setPlaying(false), goFrame((frame ?? 0) - 1))} className="rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#1e293b]" aria-label="Previous step">
                                            ◀
                                        </button>
                                        <button type="button" onClick={() => (playing ? setPlaying(false) : (frame === last ? goFrame(0) : null, setPlaying(true)))} className="rounded-full bg-[#4ade80] px-3 py-0.5 font-semibold text-[#0f172a]">
                                            {playing ? "⏸ Pause" : "▶ Play"}
                                        </button>
                                        <button type="button" onClick={() => (setPlaying(false), goFrame((frame ?? 0) + 1))} className="rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#1e293b]" aria-label="Next step">
                                            ▶|
                                        </button>
                                        <button type="button" onClick={() => (setPlaying(false), goFrame(last))} className="rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#1e293b]">
                                            ⏭ End
                                        </button>
                                        <button type="button" onClick={reset} className="ml-auto rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#1e293b]">
                                            ✖ Close replay
                                        </button>
                                    </div>
                                    <p className="text-xs text-[#94a3b8]">
                                        Frame {Math.min(frame ?? 0, last) + 1} of {last + 1}: <b className="text-[#e2e8f0]">{current.stepId ? `${current.stepId} ${current.title}` : current.title}</b>
                                    </p>
                                    <LaneChips frame={current} lanes={lanes} />
                                    <LaneLogs frames={trace.frames} upto={Math.min(frame ?? 0, last)} lanes={lanes} jpa={!!built.cfg.jpa} />
                                    <TableView frame={current} />
                                    <LockView frame={current} lanes={lanes} />
                                    {Math.min(frame ?? 0, last) === last && (
                                        <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${verdict === null ? "bg-[#14532d] text-[#bbf7d0]" : "bg-[#78350f] text-[#fde68a]"}`}>{verdict === null ? `🎉 Goal reached! ${mission.learned}` : `🤔 ${verdict}`}</p>
                                    )}
                                </div>
                            )}
                        </section>
                    </div>
                </div>
            )}
        </div>
    );
}
