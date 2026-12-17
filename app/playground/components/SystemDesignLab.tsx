"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KINDS, type Kind, type SettingValue } from "../system-design-lab/config";
import { simulate } from "../system-design-lab/engine";
import { addNode, clientOf, canConnect, connect, removeNode, setSetting, type Design, type Scenario } from "../system-design-lab/graph";
import { WORLDS, missions, rankFor, worldStart } from "../system-design-lab/missions";
import { estimateScore, interviewScore } from "../system-design-lab/estimate";
import { mk } from "../system-design-lab/build";
import { createSfx } from "../system-design-lab/sound";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";
import Board, { BOARD_H, BOARD_W, NH, NW } from "./sysdesign/Board";
import Cheatsheet from "./sysdesign/Cheatsheet";
import { EstimatePanel, InterviewPanel, type InterviewStep } from "./sysdesign/Estimate";
import { CHAOS, ChaosBar, Metrics } from "./sysdesign/Metrics";
import { NodePanel, Palette } from "./sysdesign/Panel";

type Tab = "missions" | "sandbox" | "cheat";
type Saved = { step: number; stars: number; quizStars: number };
type Stored = Saved & { sound?: boolean; blips?: boolean; interview?: Record<string, number> };

const SAVE_KEY = "system-design-lab-v1";
const BLANK: Design = mk([["client", "client", 30, 240, { rps: 800 }]], []);

function readStore(): Stored | null {
    try {
        return JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Stored | null;
    } catch {
        return null;
    }
}
function writeStore(p: Partial<Stored>) {
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({ step: 0, stars: 0, quizStars: 0, ...readStore(), ...p }));
    } catch {
        /* storage may be full or blocked */
    }
}

/** First free spot on the board for a new component */
function freeSpot(d: Design): [number, number] {
    for (let c = 0; c < 6; c++) for (let r = 0; r < 5; r++) {
        const x = 20 + c * 160;
        const y = 30 + r * 105;
        if (!d.nodes.some((n) => Math.abs(n.x - x) < NW && Math.abs(n.y - y) < NH)) return [x, y];
    }
    return [40, 40];
}

export default function SystemDesignLab() {
    const [tab, setTab] = useState<Tab>("missions");
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [missionDesign, setMissionDesign] = useState<Design>(missions[0].start);
    const [sandboxDesign, setSandboxDesign] = useState<Design>(BLANK);
    const [selected, setSelected] = useState<string | null>(null);
    const [chaos, setChaos] = useState<Scenario>({});
    const [running, setRunning] = useState(false);
    const [showHint, setShowHint] = useState(false);
    const [hinted, setHinted] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);
    const [soundOn, setSoundOn] = useState(false);
    const [blips, setBlips] = useState(false);
    const [guesses, setGuesses] = useState<string[]>([]);
    const [checked, setChecked] = useState(false);
    const [revealed, setRevealed] = useState(false);
    const [interview, setInterview] = useState(false);
    const [iStep, setIStep] = useState<InterviewStep>("clarify");
    const [clarified, setClarified] = useState<(number | null)[]>([]);
    const [best, setBest] = useState<Record<string, number>>({});
    const [ghost, setGhost] = useState<{ kind: Kind; x: number; y: number } | null>(null);
    const [history, setHistory] = useState<Design[]>([]);

    const svgRef = useRef<SVGSVGElement | null>(null);
    const sfx = useMemo(() => createSfx(), []);
    const ghostRef = useRef<{ kind: Kind; sx: number; sy: number; moved: boolean } | null>(null);

    const mission = missions[Math.min(step, missions.length - 1)];
    const sandbox = tab === "sandbox";
    const design = sandbox ? sandboxDesign : missionDesign;
    const designRef = useRef(design);
    const sandboxRef = useRef(sandbox);
    useEffect(() => {
        designRef.current = design;
        sandboxRef.current = sandbox;
    }, [design, sandbox]);

    const setDesign = useCallback((f: (d: Design) => Design) => {
        if (sandboxRef.current) setSandboxDesign(f);
        else setMissionDesign(f);
    }, []);
    const pushHistory = useCallback(() => setHistory((h) => [...h.slice(-29), designRef.current]), []);

    // ---------- the simulation ----------
    const report = useMemo(() => simulate(design, chaos), [design, chaos]);
    const goalResults = useMemo(() => (sandbox ? [] : mission.goals.map((g) => g.test(simulate(design, g.scn ?? {})))), [design, mission, sandbox]);
    const designMet = goalResults.length > 0 && goalResults.every(Boolean);
    const estOk = !mission.estimate || interview || revealed || estimateScore(mission.estimate, guesses).count === mission.estimate.items.length;
    const allMet = designMet && estOk;
    const cost = useMemo(() => simulate(design, {}).costMonthly, [design]);
    const overPar = cost > mission.parCost;
    const selectedNode = design.nodes.find((n) => n.id === selected) ?? null;

    // ---------- progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            const s = readStore();
            if (!s) return;
            setSoundOn(!!s.sound);
            setBlips(!!s.blips);
            setBest(s.interview ?? {});
            if (s.step > 0 && s.step < missions.length) setSaved(s);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (step === 0 && stars === 0 && quizStars === 0) return;
        writeStore({ step, stars, quizStars });
    }, [step, stars, quizStars]);

    useEffect(() => {
        if (!msg) return;
        const t = setTimeout(() => setMsg(null), 5000);
        return () => clearTimeout(t);
    }, [msg]);

    // ---------- sounds (only after a click has unlocked the audio) ----------
    const reportRef = useRef(report);
    useEffect(() => {
        reportRef.current = report;
    }, [report]);
    const wasMet = useRef(false);
    useEffect(() => {
        if (allMet && !wasMet.current && phase === "play" && soundOn) sfx.chime();
        wasMet.current = allMet;
    }, [allMet, phase, soundOn, sfx]);
    const wasBad = useRef(false);
    const bad = running && (report.errorRate > 0.05 || report.outageSec > 0);
    useEffect(() => {
        if (bad && !wasBad.current && soundOn) sfx.alarm();
        wasBad.current = bad;
    }, [bad, soundOn, sfx]);
    useEffect(() => {
        if (!running || !blips || !soundOn) return;
        const id = setInterval(() => {
            if (reportRef.current.throughputRps > 0) sfx.blip();
        }, 650);
        return () => clearInterval(id);
    }, [running, blips, soundOn, sfx]);

    function toggleSound() {
        sfx.unlock();
        const v = !soundOn;
        setSoundOn(v);
        writeStore({ sound: v });
    }
    function toggleBlips() {
        sfx.unlock();
        const v = !blips;
        setBlips(v);
        writeStore({ blips: v });
    }

    // ---------- editing the board ----------
    function addAt(kind: Kind, x?: number, y?: number) {
        const d = designRef.current;
        if (kind === "client" && clientOf(d)) {
            setMsg("There is already a client. Tap it to change the traffic.");
            return;
        }
        const [fx, fy] = x === undefined || y === undefined ? freeSpot(d) : [x, y];
        pushHistory();
        const id = addNode(d, kind, 0, 0).nodes.at(-1)!.id;
        setDesign((cur) => addNode(cur, kind, Math.round(Math.max(0, Math.min(BOARD_W - NW, fx))), Math.round(Math.max(0, Math.min(BOARD_H - NH, fy)))));
        setSelected(id);
    }
    function tryConnect(from: string, to: string) {
        const why = canConnect(designRef.current, from, to);
        if (why) {
            setMsg(why);
            return;
        }
        pushHistory();
        setDesign((d) => connect(d, from, to));
    }
    function deleteEdge(from: string, to: string) {
        pushHistory();
        setDesign((d) => ({ ...d, edges: d.edges.filter((e) => !(e.from === from && e.to === to)) }));
        setMsg("Arrow removed. Press Undo to bring it back.");
    }
    function deleteNode(id: string) {
        if (designRef.current.nodes.find((n) => n.id === id)?.kind === "client") return;
        pushHistory();
        setDesign((d) => removeNode(d, id));
        setSelected(null);
    }
    function undo() {
        const prev = history.at(-1);
        if (!prev) return;
        setHistory((h) => h.slice(0, -1));
        setDesign(() => prev);
    }
    function setValue(id: string, key: string, v: SettingValue) {
        setDesign((d) => setSetting(d, id, key, v));
    }
    function moveNode(id: string, x: number, y: number) {
        setDesign((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)) }));
    }

    // ---------- dragging from the palette ----------
    function startPaletteDrag(kind: Kind, e: React.PointerEvent) {
        sfx.unlock();
        ghostRef.current = { kind, sx: e.clientX, sy: e.clientY, moved: false };
        setGhost({ kind, x: e.clientX, y: e.clientY });
    }
    useEffect(() => {
        if (!ghost) return;
        const move = (e: PointerEvent) => {
            const g = ghostRef.current;
            if (!g) return;
            if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 6) g.moved = true;
            setGhost((p) => (p ? { ...p, x: e.clientX, y: e.clientY } : p));
        };
        const up = (e: PointerEvent) => {
            const g = ghostRef.current;
            ghostRef.current = null;
            setGhost(null);
            if (!g) return;
            if (!g.moved) {
                addAt(g.kind);
                return;
            }
            const r = svgRef.current?.getBoundingClientRect();
            if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
                addAt(g.kind, ((e.clientX - r.left) * BOARD_W) / r.width - NW / 2, ((e.clientY - r.top) * BOARD_H) / r.height - NH / 2);
            }
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
        return () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", up);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ghost === null]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.key === "Delete" || e.key === "Backspace") && selected && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement)) {
                deleteNode(selected);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected]);

    // ---------- chaos ----------
    function toggleChaos(key: string) {
        sfx.unlock();
        const c = CHAOS.find((x) => x.key === key)!;
        setChaos((s) => {
            if (c.isOn(s)) {
                const n = { ...s };
                for (const k of Object.keys(c.on) as (keyof Scenario)[]) delete n[k];
                return n;
            }
            return { ...s, ...c.on };
        });
        setRunning(true);
    }

    // ---------- missions ----------
    function goTo(index: number, keep?: Saved) {
        setStep(index);
        setPhase("play");
        setMissionDesign(missions[index].start);
        setSelected(null);
        setChaos({});
        setHistory([]);
        setShowHint(false);
        setHinted(false);
        setPicked(null);
        setGuesses([]);
        setChecked(false);
        setRevealed(false);
        setInterview(false);
        setTab("missions");
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
    }
    function finishMission() {
        if (!allMet || phase !== "play") return;
        sfx.unlock();
        setStars((n) => n + (hinted ? 1 : overPar ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
        if (soundOn) sfx.chime();
    }
    function answer(i: number) {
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
        setStars(0);
        setQuizStars(0);
        writeStore({ step: 0, stars: 0, quizStars: 0 });
        goTo(0);
    }
    function startInterview() {
        setInterview(true);
        setIStep("clarify");
        setClarified(mission.clarify!.map(() => null));
        setGuesses([]);
        setMissionDesign(mission.start);
        setChaos({});
        setHistory([]);
    }
    function setIStepAndSave(s: InterviewStep) {
        setIStep(s);
        if (s === "score") {
            const sc = interviewScore({ clarified, clarify: mission.clarify!, estimate: mission.estimate!, guesses, goalsMet: goalResults.filter(Boolean).length, goalsTotal: goalResults.length, costOk: !overPar }).total;
            const next = { ...best, [mission.id]: Math.max(best[mission.id] ?? 0, sc) };
            setBest(next);
            writeStore({ interview: next });
        }
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done" && !sandbox) {
        return (
            <CourseDone
                heading="You can design systems!"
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

    const tabBtn = (t: Tab, label: string) => (
        <button key={t} type="button" aria-pressed={tab === t} onClick={() => { setTab(t); setSelected(null); setHistory([]); }} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"}`}>
            {label}
        </button>
    );

    const topExtra = (
        <>
            {tabBtn("missions", "🎯 Missions")}
            {tabBtn("sandbox", "🧪 Sandbox")}
            {tabBtn("cheat", "📖 Cheat sheet")}
            <button type="button" onClick={toggleSound} aria-pressed={soundOn} title={soundOn ? "Sound is on" : "Sound is off"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                {soundOn ? "🔊" : "🔇"}
            </button>
            {soundOn && (
                <label className="flex items-center gap-1 text-xs font-semibold">
                    <input type="checkbox" checked={blips} onChange={toggleBlips} className="accent-[#f97316]" /> traffic blips
                </label>
            )}
        </>
    );

    const boardArea = (
        <div className="min-w-0 space-y-2">
            <Palette allowed={null} onAdd={(k) => addAt(k)} onDragStart={startPaletteDrag} />
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>Tap a component to add it, or drag it onto the board. Drag the round dot on a component to another one to draw an arrow.</span>
                <button type="button" onClick={undo} disabled={history.length === 0} className="ml-auto rounded-full border-2 border-border bg-card px-2 py-0.5 font-semibold text-foreground hover:bg-accent disabled:opacity-40">
                    ↩ Undo
                </button>
            </div>
            <Board design={design} selected={selected} onSelect={setSelected} onMove={moveNode} onConnect={tryConnect} onDeleteEdge={deleteEdge} onDeleteNode={deleteNode} report={report} running={running} svgRef={svgRef} />
            {msg && (
                <p role="status" className="rounded-xl bg-[#fef3c7] px-3 py-1.5 text-sm font-semibold text-[#78350f]">
                    {msg}
                </p>
            )}
            <ChaosBar scn={chaos} onToggle={toggleChaos} running={running} onRun={() => { sfx.unlock(); setRunning((r) => !r); }} />
            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_20rem]">
                <Metrics r={report} scn={chaos} />
                <NodePanel node={selectedNode} design={design} report={report} onSet={setValue} onDelete={deleteNode} onConnect={tryConnect} onDeleteEdge={deleteEdge} note={selectedNode?.kind === "client" ? "These are the traffic settings for the whole design." : undefined} />
            </div>
        </div>
    );

    const goalsCard = (
        <section className="card-pop p-3" aria-label="Goals">
            <p className="font-bold">✅ Goals</p>
            <ul className="mt-1 space-y-1 text-sm">
                {mission.goals.map((g, i) => (
                    <li key={g.text} className={goalResults[i] ? "text-[#15803d]" : ""}>
                        {goalResults[i] ? "✅" : "⬜"} {g.text}
                        {g.scn && <span className="text-xs text-muted-foreground"> (checked with {Object.keys(g.scn).map((k) => CHAOS.find((c) => Object.keys(c.on).includes(k))?.label ?? k).join(", ")})</span>}
                    </li>
                ))}
                {mission.estimate && !interview && <li className={estOk ? "text-[#15803d]" : ""}>{estOk ? "✅" : "⬜"} Back-of-the-envelope numbers are close{revealed ? " (answers shown)" : ""}</li>}
            </ul>
            {Object.values(chaos).some(Boolean) && mission.goals.some((g) => !g.scn) && (
                <p className="mt-1 text-xs text-muted-foreground">Goals without a scenario are checked at normal traffic. The chaos buttons are experiments: turn them off to see your design as it normally runs.</p>
            )}
            <p className={`mt-2 text-sm ${overPar ? "text-[#b45309]" : "text-[#15803d]"}`}>
                💲 Cost ${Math.round(cost).toLocaleString("en-US")}/mo. Stay at or under ${mission.parCost.toLocaleString("en-US")} for the second ⭐.
            </p>
            {phase === "play" && (
                <button type="button" disabled={!allMet} onClick={finishMission} className="btn-chunky btn-chunky-primary mt-2 w-full disabled:opacity-40">
                    {allMet ? "🎉 Finish mission" : "Meet every goal to finish"}
                </button>
            )}
            {mission.capstone && !interview && phase === "play" && (
                <button type="button" onClick={startInterview} className="mt-2 w-full rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                    🎤 Try interview mode{best[mission.id] !== undefined ? ` (best ${best[mission.id]}/100)` : ""}
                </button>
            )}
        </section>
    );

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🏗"
                title="System Design Lab"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                extra={topExtra}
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
                    rebuildNote="Every mission starts with its own board, so you can start anywhere."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {saved && tab === "missions" && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            {tab === "cheat" ? (
                <Cheatsheet />
            ) : (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
                    <div className="min-w-0 space-y-3">
                        {sandbox ? (
                            <section className="card-pop space-y-2 p-3">
                                <p className="font-bold">🧪 Sandbox</p>
                                <p className="text-sm">Build anything. The client sets the traffic: change its requests per second, its read share and how skewed the keys are. Then press a chaos button and watch what bends.</p>
                                <label className="block text-sm font-semibold">
                                    Start from a mission design
                                    <select
                                        value=""
                                        onChange={(e) => {
                                            const v = e.target.value;
                                            if (v === "blank") setSandboxDesign(BLANK);
                                            else if (v) setSandboxDesign(missions.find((m) => m.id === v)!.solution);
                                            setSelected(null);
                                            setHistory([]);
                                        }}
                                        className="mt-1 block w-full rounded-lg border-2 border-border bg-card px-2 py-1 text-sm"
                                    >
                                        <option value="">Choose…</option>
                                        <option value="blank">A blank board</option>
                                        {missions.map((m) => (
                                            <option key={m.id} value={m.id}>
                                                {m.icon} {m.title}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </section>
                        ) : interview ? (
                            <InterviewPanel
                                prompt={mission.prompt ?? mission.title}
                                clarify={mission.clarify!}
                                clarified={clarified}
                                onClarify={(q, o) => setClarified((c) => c.map((x, i) => (i === q ? o : x)))}
                                est={mission.estimate!}
                                guesses={guesses}
                                onGuess={(i, v) => setGuesses((g) => Object.assign([...g], { [i]: v }))}
                                step={iStep}
                                onStep={setIStepAndSave}
                                goalsMet={goalResults.filter(Boolean).length}
                                goalsTotal={goalResults.length}
                                costOk={!overPar}
                                onExit={() => setInterview(false)}
                            />
                        ) : (
                            <>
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
                                    hintAction={{
                                        label: "📋 Show me a working design",
                                        onClick: () => {
                                            setHinted(true);
                                            pushHistory();
                                            setMissionDesign(mission.solution);
                                            setSelected(null);
                                        },
                                    }}
                                />
                                {mission.estimate && phase === "play" && (
                                    <EstimatePanel est={mission.estimate} guesses={guesses} onGuess={(i, v) => setGuesses((g) => Object.assign([...g], { [i]: v }))} checked={checked} onCheck={() => setChecked(true)} revealed={revealed} onReveal={() => setRevealed(true)} />
                                )}
                            </>
                        )}
                        {!sandbox && goalsCard}
                    </div>
                    {boardArea}
                </div>
            )}
            {ghost && (
                <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-primary bg-card px-3 py-1 text-sm font-bold shadow-lg" style={{ left: ghost.x, top: ghost.y }}>
                    {KINDS[ghost.kind].icon} {KINDS[ghost.kind].label}
                </div>
            )}
        </div>
    );
}
