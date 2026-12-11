"use client";

import { useEffect, useMemo, useState } from "react";
import { explore, randomSchedule, runSchedule, statusText, type Explored, type Outcome, type Run } from "../java-concurrency/engine";
import { WORLDS, defaultOrder, grade, missions, programFor, rankFor, settingsOf, worldStart } from "../java-concurrency/missions";
import { SCENARIOS, type Settings } from "../java-concurrency/scenarios";
import { CheatSheet } from "./concurrency/CheatSheet";
import { CodeView } from "./concurrency/CodeView";
import { Timeline } from "./concurrency/Timeline";
import { Histogram, LockGraph, MemoryView, SwimLanes, laneColor } from "./concurrency/Views";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
const SAVE_KEY = "java-concurrency-v1";
const SPEED_MS = 600;
const MAX_EDIT_THREADS = 8;

export default function JavaConcurrency() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [settings, setSettings] = useState<Settings>(() => settingsOf(missions[0], missions[0].start));
    const [order, setOrder] = useState<string[]>(missions[0].start.order);
    const [run, setRun] = useState<Run | null>(null);
    const [frame, setFrame] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [verdict, setVerdict] = useState<string | null>(null);
    const [ex, setEx] = useState<Explored | null>(null);
    const [exProblem, setExProblem] = useState<string | null>(null);
    const [seed, setSeed] = useState(1);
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
    const prog = useMemo(() => programFor(mission, settings), [mission, settings]);
    const editable = prog.threads.length <= MAX_EDIT_THREADS;
    const preview = useMemo(() => (editable ? runSchedule(prog, order, { stopAtEnd: true }).frames : []), [prog, order, editable]);
    const last = run ? run.frames.length - 1 : 0;
    const f = Math.min(frame, last);
    const current = run ? run.frames[f] : null;
    const viewState = run ? (current?.state ?? (f === last ? run.final : null)) : null;
    const replaying = run !== null;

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

    // ---------- goal reached ----------
    function award() {
        if (phase !== "play") return;
        setStars((n) => n + (hinted ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
    }
    function finish() {
        setPlaying(false);
        if (mission.mode !== "schedule") {
            setVerdict(null);
            return;
        }
        const g = grade(mission, { s: settings, order }, null);
        setVerdict(g.problem);
        if (g.problem === null) award();
    }
    function goFrame(n: number) {
        if (!run) return;
        const to = Math.max(0, Math.min(last, n));
        setFrame(to);
        if (to === last) finish();
        else setVerdict(null);
    }
    useEffect(() => {
        if (!playing || !run) return;
        const t = setTimeout(() => goFrame(frame + 1), SPEED_MS);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [playing, frame]);

    function startReplay(r: Run) {
        setRun(r);
        setVerdict(null);
        if (r.frames[0].state === null) {
            setFrame(r.frames.length - 1);
            setPlaying(false);
            const g = mission.mode === "schedule" ? grade(mission, { s: settings, order }, null) : null;
            setVerdict(g?.problem ?? null);
            if (g && g.problem === null) award();
        } else {
            setFrame(0);
            setPlaying(true);
        }
    }
    function startRun() {
        startReplay(runSchedule(prog, order));
    }
    function doExplore() {
        const e = explore(prog);
        setEx(e);
        if (mission.mode === "explore") {
            const g = grade(mission, { s: settings, order }, e);
            setExProblem(g.problem);
            if (g.problem === null) award();
        }
    }
    function pickOutcome(o: Outcome) {
        if (editable && o.example.length <= 60) setOrder(o.example);
        startReplay(runSchedule(prog, o.example, { stopAtEnd: true }));
    }
    function randomRun() {
        const s = seed;
        setSeed(s + 1);
        setOrder(randomSchedule(prog, s));
        reset();
    }
    function reset() {
        setRun(null);
        setPlaying(false);
        setVerdict(null);
        setFrame(0);
    }
    function resetAll() {
        reset();
        setEx(null);
        setExProblem(null);
    }

    // ---------- editing ----------
    function applySettings(next: Settings, o?: string[]) {
        setSettings(next);
        setOrder(o && o.length ? o : defaultOrder(programFor(mission, next)));
        resetAll();
    }
    function setOne(key: string, value: string) {
        applySettings({ ...settings, [key]: value });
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
        applySettings(settingsOf(mission, mission.start), mission.start.order);
    }
    function doItForMe() {
        setHinted(true);
        applySettings(settingsOf(mission, mission.solution), mission.solution.order);
    }

    function goTo(index: number, keep?: Saved) {
        const m = missions[index];
        const s = settingsOf(m, m.start);
        setStep(index);
        setPhase("play");
        setSettings(s);
        setOrder(m.start.order.length ? m.start.order : defaultOrder(programFor(m, s)));
        resetAll();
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
                heading="You can read any thread timeline!"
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
    const btn = "rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#1e293b]";
    const goalText = mission.mode === "schedule" ? "Order the steps in the schedule, then press ▶ Run." : "Choose the settings, then press 🔎 Explore all interleavings.";

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🧵"
                title="Java Concurrency Lab"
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
            <p className="mb-2 text-xs text-muted-foreground">A teaching model of the Java Memory Model, not the full JMM. Threads are lists of small steps. The lab can try every interleaving.</p>
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Every mission starts from a fresh program, so you can start anywhere."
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
                        <MissionCard mission={mission} worlds={WORLDS} step={step} total={missions.length} phase={phase} hint={mission.hint} hintIsCommand={false} showHint={showHint} onShowHint={() => setShowHint(true)} onUseHint={() => {}} picked={picked} onAnswer={answer} onNext={nextMission} hintAction={{ label: "🛠 Do it for me", onClick: doItForMe }} />

                        <section aria-label="Settings" className="card-pop p-3">
                            <h2 className="text-sm font-bold">⚙ {scenario.title}</h2>
                            <p className="text-xs text-muted-foreground">{scenario.intro}</p>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                {defs.map((d) => (
                                    <label key={d.key} className="text-sm font-semibold sm:col-span-2">
                                        {d.label}
                                        <select value={settings[d.key]} onChange={(e) => setOne(d.key, e.target.value)} className="mt-0.5 block w-full rounded-lg border-2 border-border bg-background px-2 py-1 text-sm font-normal">
                                            {d.options
                                                .filter((o) => !mission.options?.[d.key] || mission.options[d.key].includes(o.value))
                                                .map((o) => (
                                                    <option key={o.value} value={o.value}>
                                                        {o.label}
                                                    </option>
                                                ))}
                                        </select>
                                    </label>
                                ))}
                                {defs.length === 0 && <p className="text-sm text-muted-foreground sm:col-span-2">No dropdowns in this mission. Only the schedule matters.</p>}
                            </div>
                            {fixed.length > 0 && (
                                <p className="mt-2 text-xs text-muted-foreground">
                                    Fixed here: {fixed.map((d) => `${d.label} ${d.options.find((o) => o.value === settings[d.key])?.label}`).join("; ")}
                                </p>
                            )}
                        </section>

                        <section aria-label="Java code" className="card-pop p-3">
                            <h2 className="mb-1 text-sm font-bold">☕ The Java code (read only)</h2>
                            <CodeView prog={prog} state={viewState} last={current?.ev ?? null} />
                        </section>

                        <section aria-label="Schedule">
                            <h2 className="mb-1 text-sm font-bold">🧵 Schedule: row 1 runs first. Move rows with ▲ ▼ or drag.</h2>
                            {editable ? (
                                <Timeline prog={prog} order={order} preview={preview} activeRow={replaying && f > 0 ? f - 1 : null} locked={replaying} onMove={(i, d) => reorder(i, i + d)} onReorder={reorder} />
                            ) : (
                                <p className="rounded-xl border-2 border-border bg-card p-2 text-sm">This program has too many threads to order by hand. It runs one step at a time in turn.</p>
                            )}
                            <p className="mt-1 text-xs text-muted-foreground">{goalText} If a thread is blocked, its turn is skipped. Steps left over run in turn.</p>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                                <button type="button" onClick={startRun} disabled={playing} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                                    ▶ Run
                                </button>
                                {editable && (
                                    <button type="button" onClick={randomRun} className="rounded-full border-2 border-border px-3 py-1 text-sm hover:bg-accent" title="Fill the schedule with a random one. The same seed gives the same schedule.">
                                        🎲 Random (seed {seed})
                                    </button>
                                )}
                                {editable && (
                                    <button type="button" onClick={doExplore} className="rounded-full bg-[#facc15] px-4 py-1.5 text-sm font-semibold text-[#0f172a]">
                                        🔎 Explore all interleavings
                                    </button>
                                )}
                                <button type="button" onClick={resetMission} className="rounded-full border-2 border-border px-3 py-1 text-sm hover:bg-accent">
                                    ↺ Start again
                                </button>
                                {replaying && <span className="text-xs text-muted-foreground">Close the replay to edit the schedule.</span>}
                            </div>
                        </section>
                    </div>

                    <div className="flex min-w-0 flex-col gap-3" aria-live="polite">
                        {ex && (
                            <section aria-label="All interleavings" className="rounded-3xl border-4 border-[#1e293b] bg-[#0b1220] p-3 text-[#e2e8f0]">
                                <h2 className="text-sm font-bold">🔎 Every interleaving</h2>
                                <p className="mb-2 text-xs text-[#94a3b8]">
                                    {ex.interleavings !== null ? `${ex.interleavings.toLocaleString("en-US")} different interleavings` : "Some runs never end, so interleavings cannot be counted"}, {ex.states.toLocaleString("en-US")} distinct situations.
                                    {ex.truncated ? " Stopped early: too big." : ""} Click a result to watch a run that ends that way.
                                </p>
                                <Histogram ex={ex} onPick={pickOutcome} />
                                {mission.mode === "explore" && (
                                    <p className={`mt-2 rounded-xl px-3 py-2 text-sm font-semibold ${exProblem === null ? "bg-[#14532d] text-[#bbf7d0]" : "bg-[#78350f] text-[#fde68a]"}`}>{exProblem === null ? `🎉 Goal reached! ${mission.learned}` : `🤔 ${exProblem}`}</p>
                                )}
                            </section>
                        )}
                        <section aria-label="Replay" className="rounded-3xl border-4 border-[#1e293b] bg-[#0b1220] p-3 text-[#e2e8f0]">
                            {!run || !current ? (
                                <p className="text-sm text-[#94a3b8]">Press ▶ Run. I replay the schedule step by step. You will see each thread&apos;s steps, main memory, each thread&apos;s own copies, the locks and the result.</p>
                            ) : (
                                <div className="space-y-3">
                                    <div className="flex flex-wrap items-center gap-2 text-sm">
                                        <button type="button" onClick={() => (setPlaying(false), goFrame(0))} className={btn} aria-label="First step">
                                            ⏮
                                        </button>
                                        <button type="button" onClick={() => (setPlaying(false), goFrame(f - 1))} className={btn} aria-label="Previous step">
                                            ◀
                                        </button>
                                        <button type="button" onClick={() => (playing ? setPlaying(false) : (f === last ? goFrame(0) : null, setPlaying(true)))} className="rounded-full bg-[#4ade80] px-3 py-0.5 font-semibold text-[#0f172a]">
                                            {playing ? "⏸ Pause" : "▶ Play"}
                                        </button>
                                        <button type="button" onClick={() => (setPlaying(false), goFrame(f + 1))} className={btn} aria-label="Next step">
                                            ▶|
                                        </button>
                                        <button type="button" onClick={() => (setPlaying(false), goFrame(last))} className={btn}>
                                            ⏭ End
                                        </button>
                                        <button type="button" onClick={reset} className={`ml-auto ${btn}`}>
                                            ✖ Close replay
                                        </button>
                                    </div>
                                    <p className="text-xs text-[#94a3b8]">
                                        Step {f} of {last}:{" "}
                                        <b className="text-[#e2e8f0]">
                                            {f === 0 ? "start" : current.skipped ? `${current.tid} is blocked, its turn is skipped` : `${prog.threads.find((t) => t.id === current.tid)?.name}: ${current.ev?.text}`}
                                        </b>
                                        {current.ev?.note ? ` · ${current.ev.note}` : ""}
                                    </p>
                                    {viewState ? (
                                        <>
                                            <SwimLanes prog={prog} frames={run.frames} upto={f} />
                                            <ul className="flex flex-wrap gap-1.5 text-[11px]">
                                                {prog.threads.slice(0, 8).map((t, i) => (
                                                    <li key={t.id} className="rounded-full px-2 py-0.5 text-[#0f172a]" style={{ background: laneColor(i) }}>
                                                        <b>{t.name}</b>: {statusText(viewState, prog, i)}
                                                    </li>
                                                ))}
                                            </ul>
                                            <MemoryView prog={prog} state={viewState} />
                                            <LockGraph prog={prog} state={viewState} />
                                        </>
                                    ) : (
                                        <p className="text-sm text-[#94a3b8]">This run has too many threads to draw every step. Here is the result.</p>
                                    )}
                                    {f === last && (
                                        <>
                                            <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${run.end.kind === "good" ? "bg-[#14532d] text-[#bbf7d0]" : "bg-[#7f1d1d] text-[#fecaca]"}`}>Result: {run.end.label}</p>
                                            {mission.mode === "schedule" && (
                                                <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${verdict === null ? "bg-[#14532d] text-[#bbf7d0]" : "bg-[#78350f] text-[#fde68a]"}`}>{verdict === null ? `🎉 Goal reached! ${mission.learned}` : `🤔 ${verdict}`}</p>
                                            )}
                                        </>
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
