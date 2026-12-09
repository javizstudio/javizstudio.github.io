"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { withDelay } from "../farm-planner/cpm";
import { bestValue, check, label as labelOf, QUAD_NAME, type MatrixAnswer, type Verdict } from "../farm-planner/goal";
import { cellFromPoint, geometry } from "../farm-planner/geometry";
import { LEVELS, WORLDS, type Level } from "../farm-planner/levels";
import { earliestSlot, effDur, jobById, runWeek, validate, whyNot, type Entry, type Job, type Quad, type RunResult, type Schedule } from "../farm-planner/schedule";
import CpmView from "./farm/CpmView";
import FarmBoard, { type Ghost } from "./farm/FarmBoard";
import FarmScene from "./farm/FarmScene";
import MatrixBoard, { MH, MW, quadAt } from "./farm/MatrixBoard";
import { Chip, CompareTable, QuadTrayCard, Stars, TrayCard, rulesOf } from "./farm/parts";
import { createFarmSound, type FarmSound } from "./farm/sound";

const SAVE_KEY = "farm-planner-v1";
type Progress = { stars: Record<string, number>; sound: boolean };

// ---------- the whole game: level list and play ----------

export default function FarmPlanner() {
    const [progress, setProgress] = useState<Progress>({ stars: {}, sound: true });
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [sound] = useState(() => createFarmSound());

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Progress>;
                setProgress({ stars: raw.stars ?? {}, sound: raw.sound !== false });
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        sound.setOn(progress.sound);
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded, sound]);

    const toggleSound = () => {
        const on = !progress.sound;
        sound.setOn(on);
        setProgress((p) => ({ ...p, sound: on }));
        if (on) {
            sound.unlock();
            sound.moo();
        }
    };

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                best={progress.stars[level.id] ?? 0}
                sound={sound}
                soundOn={progress.sound}
                onToggleSound={toggleSound}
                onBack={() => setLevelId(null)}
                onPass={(stars) => setProgress((p) => ({ ...p, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, stars) } }))}
                onNext={next ? () => setLevelId(next.id) : null}
            />
        );
    }
    const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🚜 Farm Planner</h1>
                    <p className="max-w-xl text-muted-foreground">Plan a day or a week on a cosy farm. Learn priorities, deadlines, the critical path and how to handle rain, in {LEVELS.length} short levels.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <button type="button" onClick={toggleSound} aria-pressed={progress.sound} aria-label={progress.sound ? "Sound on" : "Sound off"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg">
                        {progress.sound ? "🔊" : "🔇"}
                    </button>
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === wi).map((l) => {
                                const s = progress.stars[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">{l.title}</span>
                                        <Stars n={s} />
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}

// ---------- one level ----------

type DragTarget = { start: number; lane: number } | { quad: Quad } | null;
type Drag = { id: string; from: "tray" | "board"; sx: number; sy: number; x: number; y: number; moved: boolean; target: DragTarget };
type PlayProps = { level: Level; best: number; sound: FarmSound; soundOn: boolean; onToggleSound: () => void; onBack: () => void; onPass: (stars: number) => void; onNext: (() => void) | null };

const without = (s: Schedule, id: string): Schedule => {
    const c = { ...s };
    delete c[id];
    return c;
};

function Play({ level, best, sound, soundOn, onToggleSound, onBack, onPass, onNext }: PlayProps) {
    const kind = level.kind;
    const [schedule, setSchedule] = useState<Schedule>(() => ({ ...(level.start ?? {}) }));
    const [matrix, setMatrix] = useState<MatrixAnswer>({});
    const [picked, setPicked] = useState<string[]>([]);
    const [lenText, setLenText] = useState("");
    const [selected, setSelected] = useState<string | null>(null);
    const [phase, setPhase] = useState<"plan" | "run" | "done">("plan");
    const [run, setRun] = useState<RunResult | null>(null);
    const [runT, setRunT] = useState(0);
    const [verdict, setVerdict] = useState<Verdict | null>(null);
    const [quizPick, setQuizPick] = useState<number | null>(null);
    const [note, setNote] = useState("");
    const [showHint, setShowHint] = useState(false);
    const [showMap, setShowMap] = useState(false);
    const [focus, setFocus] = useState<string>(level.jobs[0].id);
    const [extra, setExtra] = useState(0);
    const [drag, setDrag] = useState<Drag | null>(null);
    const dragRef = useRef<Drag | null>(null);
    const boardRef = useRef<SVGSVGElement | null>(null);
    const handlers = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void }>({ move: () => {}, up: () => {} });
    const completeRef = useRef<() => void>(() => {});

    const label = useMemo(() => labelOf(level), [level]);
    const report = useMemo(() => validate(level, schedule, label), [level, schedule, label]);
    const g = useMemo(() => geometry(level), [level]);
    const locked = phase !== "plan";
    const hasDeps = level.jobs.some((j) => j.deps?.length);
    const selJob = selected ? jobById(level, selected) : undefined;

    const dragging = drag !== null;
    const setDragBoth = (d: Drag | null) => {
        dragRef.current = d;
        setDrag(d);
    };
    const defaultDur = (j: Job) => (j.flex && level.expands ? j.flex[1] : j.dur);
    const entryFor = (j: Job, start: number, lane: number, dur?: number): Entry => {
        const d = dur ?? defaultDur(j);
        return { start, lane, ...(d !== j.dur ? { dur: d } : {}) };
    };

    // ----- changing the plan -----
    const placeAt = (id: string, start: number, lane: number) => {
        const j = jobById(level, id)!;
        const d = schedule[id] ? effDur(j, schedule[id]) : defaultDur(j);
        const s = Math.max(0, Math.min(level.slots - d, start));
        setSchedule((cur) => ({ ...cur, [id]: entryFor(j, s, Math.max(0, Math.min(level.lanes - 1, lane)), d) }));
        setSelected(id);
        setVerdict(null);
        setNote("");
    };
    const unplace = (id: string) => {
        setSchedule((cur) => without(cur, id));
        setVerdict(null);
    };
    const moveJob = (id: string, dx: number, dl: number) => {
        const e = schedule[id];
        if (!e) return;
        placeAt(id, e.start + dx, e.lane + dl);
    };
    const resize = (id: string, delta: number) => {
        const j = jobById(level, id)!;
        const e = schedule[id];
        if (!j.flex || !e) return;
        const d = Math.max(j.flex[0], Math.min(j.flex[1], effDur(j, e) + delta));
        const start = Math.min(e.start, level.slots - d);
        setSchedule((cur) => ({ ...cur, [id]: entryFor(j, start, e.lane, d) }));
        setVerdict(null);
    };
    const autoPlace = (id: string) => {
        const j = jobById(level, id)!;
        const rest = without(schedule, id);
        const e = earliestSlot(level, rest, id, schedule[id] ? effDur(j, schedule[id]) : defaultDur(j));
        if (e) placeAt(id, e.start, e.lane);
        else setNote("There is no free place for that card. Move something first.");
    };
    const clearAll = () => {
        setSchedule({ ...(level.start ?? {}) });
        setMatrix({});
        setPicked([]);
        setVerdict(null);
        setPhase("plan");
        setRun(null);
        setRunT(0);
        setNote("");
        sound.stopHum();
    };

    // ----- dragging (mouse and touch) -----
    const startDrag = (id: string, from: "tray" | "board", e: RPointerEvent) => {
        if (locked) return;
        if (e.button !== undefined && e.button > 0) return;
        sound.unlock();
        setDragBoth({ id, from, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, moved: false, target: null });
    };
    const targetAt = (id: string, cx: number, cy: number): DragTarget => {
        const svg = boardRef.current;
        if (!svg) return null;
        const r = svg.getBoundingClientRect();
        if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
        if (kind === "matrix") {
            const q = quadAt(((cx - r.left) * MW) / r.width, ((cy - r.top) * MH) / r.height);
            return q ? { quad: q } : null;
        }
        const j = jobById(level, id)!;
        const d = schedule[id] ? effDur(j, schedule[id]) : defaultDur(j);
        return cellFromPoint(g, level, ((cx - r.left) * g.W) / r.width, ((cy - r.top) * g.H) / r.height, d);
    };
    useEffect(() => {
        handlers.current.move = (e) => {
            const d = dragRef.current;
            if (!d) return;
            const moved = d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6;
            setDragBoth({ ...d, x: e.clientX, y: e.clientY, moved, target: moved ? targetAt(d.id, e.clientX, e.clientY) : null });
        };
        handlers.current.up = () => {
            const d = dragRef.current;
            setDragBoth(null);
            if (!d) return;
            if (!d.moved) {
                setSelected((s) => (s === d.id ? null : d.id));
                return;
            }
            const t = d.target;
            if (kind === "matrix") {
                if (t && "quad" in t) {
                    setMatrix((m) => ({ ...m, [d.id]: t.quad }));
                    setVerdict(null);
                } else if (d.from === "board") {
                    setMatrix((m) => ({ ...m, [d.id]: undefined }));
                    setVerdict(null);
                }
                return;
            }
            if (t && "start" in t) placeAt(d.id, t.start, t.lane);
            else if (d.from === "board") unplace(d.id);
        };
    });
    useEffect(() => {
        if (!dragging) return;
        const move = (e: PointerEvent) => handlers.current.move(e);
        const up = (e: PointerEvent) => handlers.current.up(e);
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
        return () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", up);
        };
    }, [dragging]);

    const onCellTap = (slot: number, lane: number) => {
        if (locked || !selected) return;
        const j = jobById(level, selected)!;
        const d = schedule[selected] ? effDur(j, schedule[selected]) : defaultDur(j);
        placeAt(selected, Math.min(slot, level.slots - d), lane);
    };
    const onCardKey = (id: string, e: KeyboardEvent) => {
        if (locked) return;
        const k = e.key;
        if (k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown") {
            e.preventDefault();
            moveJob(id, k === "ArrowLeft" ? -1 : k === "ArrowRight" ? 1 : 0, k === "ArrowUp" ? -1 : k === "ArrowDown" ? 1 : 0);
        } else if (k === "Delete" || k === "Backspace") {
            e.preventDefault();
            unplace(id);
            setSelected(null);
        } else if (k === "Enter" || k === " ") {
            e.preventDefault();
            setSelected((s) => (s === id ? null : id));
        }
    };

    // ----- running the week -----
    const endT = run ? Math.max(run.makespan, report.makespan) + 0.4 : level.slots;
    const complete = () => {
        const v = check(level, { schedule });
        setVerdict(v);
        setPhase("done");
        setRunT(endT);
        sound.stopHum();
        if (v.ok) {
            sound.chime();
            onPass(v.stars);
        } else sound.thud();
    };
    useEffect(() => {
        completeRef.current = complete;
    });
    useEffect(() => {
        if (phase !== "run" || !run) return;
        let raf = 0;
        let last: number | null = null;
        let tt = 0;
        const speed = endT / 9;
        const tractorIds = level.jobs.filter((j) => j.needs?.includes("tractor") || j.icon === "🚜").map((j) => j.id);
        const step = (ts: number) => {
            if (last === null) last = ts;
            const prev = tt;
            tt = Math.min(endT, tt + ((ts - last) / 1000) * speed);
            last = ts;
            setRunT(tt);
            for (const j of level.jobs) if (j.icon === "🐄" && run.start[j.id] !== undefined && run.start[j.id] > prev && run.start[j.id] <= tt) sound.moo();
            if (tractorIds.some((id) => run.start[id] !== undefined && tt >= run.start[id] && tt < run.finish[id])) sound.startHum();
            else sound.stopHum();
            if (tt >= endT) completeRef.current();
            else raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => {
            cancelAnimationFrame(raf);
            sound.stopHum();
        };
    }, [phase, run, endT, level.jobs, sound]);

    const runWeekNow = () => {
        sound.unlock();
        const blocking = report.issues.filter((i) => i.blocking);
        if (blocking.length) {
            setNote(`Fix this first: ${blocking[0].msg}${blocking.length > 1 ? ` (and ${blocking.length - 1} more)` : ""}`);
            sound.thud();
            return;
        }
        if (!report.placed.length) {
            setNote("Put at least one card on the board first.");
            return;
        }
        setNote("");
        setSelected(null);
        setRun(runWeek(level, schedule));
        setRunT(0);
        setPhase("run");
    };
    const checkOther = () => {
        sound.unlock();
        const v = check(level, kind === "matrix" ? { matrix } : { cpm: { critical: picked, length: lenText.trim() === "" ? null : Number(lenText) } });
        setVerdict(v);
        setPhase("done");
        if (v.ok) {
            sound.chime();
            onPass(v.stars);
        } else sound.thud();
    };
    const tryAgain = () => {
        setPhase("plan");
        setRun(null);
        setRunT(0);
        setVerdict(null);
        setQuizPick(null);
    };

    // ----- pieces of the screen -----
    const ghost: Ghost | null =
        drag?.moved && drag.target && "start" in drag.target
            ? (() => {
                  const j = jobById(level, drag.id)!;
                  const d = schedule[drag.id] ? effDur(j, schedule[drag.id]) : defaultDur(j);
                  const t = drag.target as { start: number; lane: number };
                  return { id: drag.id, start: t.start, lane: t.lane, ok: !whyNot(level, without(schedule, drag.id), drag.id, entryFor(j, t.start, t.lane, d), label) };
              })()
            : null;
    const dragJob = drag?.moved ? jobById(level, drag.id) : undefined;
    const trayJobs = level.jobs.filter((j) => (kind === "matrix" ? !matrix[j.id] : !schedule[j.id]));
    const stars = verdict?.ok ? verdict.stars : 0;
    const bestVal = bestValue(level);
    const bad = report.issues.filter((i) => i.blocking);
    const clashes = report.issues.filter((i) => i.kind === "clash" || i.kind === "resource" || i.kind === "switch").length;
    const asked = kind === "cpm" ? level.jobs.map((j) => ({ id: j.id, dur: j.dur, deps: j.deps })) : [];
    const delayed = kind === "cpm" ? withDelay(asked, focus, extra) : 0;
    const normal = kind === "cpm" ? withDelay(asked, focus, 0) : 0;

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← All levels
                </button>
                <h1 className="text-2xl font-extrabold">
                    {WORLDS[level.world].icon} {level.title}
                </h1>
                <div className="ml-auto flex items-center gap-2">
                    <Stars n={Math.max(best, stars)} />
                    <button type="button" onClick={onToggleSound} aria-pressed={soundOn} aria-label={soundOn ? "Sound on" : "Sound off"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg">
                        {soundOn ? "🔊" : "🔇"}
                    </button>
                </div>
            </header>

            <section className="card-pop flex flex-col gap-2 bg-[#fef9c3] p-4 text-[#1c1917]">
                <p>{level.story}</p>
                <p className="font-bold">🎯 {level.goalText}</p>
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setShowHint((h) => !h)} className="rounded-lg border-2 border-[#a16207] px-3 py-1 text-sm font-semibold hover:bg-[#fde68a]">
                        💡 {showHint ? "Hide hint" : "Hint"}
                    </button>
                    {kind === "schedule" && hasDeps && (
                        <button type="button" onClick={() => setShowMap((m) => !m)} aria-pressed={showMap} className="rounded-lg border-2 border-[#a16207] px-3 py-1 text-sm font-semibold hover:bg-[#fde68a]">
                            🔗 {showMap ? "Hide the order map" : "Show the order map"}
                        </button>
                    )}
                </div>
                {showHint && <p className="rounded-lg bg-white/70 p-2 text-sm">{level.hint}</p>}
            </section>

            {kind === "schedule" && (
                <>
                    <FarmScene level={level} schedule={schedule} run={run} t={phase === "plan" ? 0 : runT} />
                    {showMap && (
                        <div className="overflow-x-auto">
                            <CpmView jobs={level.jobs} reveal />
                        </div>
                    )}
                    <div className="overflow-x-auto pb-1">
                        <FarmBoard level={level} schedule={schedule} report={report} selected={selected} draggingId={drag?.moved ? drag.id : null} ghost={ghost} playhead={phase === "plan" ? null : Math.min(runT, level.slots)} svgRef={boardRef} onCardDown={(id, e) => startDrag(id, "board", e)} onCardKey={onCardKey} onCellTap={onCellTap} />
                    </div>
                    <div className="flex flex-wrap gap-2" aria-live="polite">
                        <Chip label="Points" value={report.score} tone="good" />
                        <Chip label="Clashes" value={clashes} tone={clashes ? "bad" : "plain"} />
                        <Chip label="Rules broken" value={bad.length} tone={bad.length ? "bad" : "plain"} />
                        <Chip label="Late jobs" value={report.lateJobs.length} tone={report.lateJobs.length ? "warn" : "plain"} />
                        <Chip label="Idle hours" value={report.idle} />
                        {level.lanes > 1 && <Chip label="Busy" value={`${Math.round(report.utilisation * 100)}%`} />}
                        <Chip label="Planned" value={`${report.placed.length}/${level.jobs.length}`} />
                    </div>
                    {bad.length > 0 && phase === "plan" && (
                        <ul className="list-disc rounded-xl border-2 border-[#dc2626] bg-[#fee2e2] p-3 pl-7 text-sm text-[#7f1d1d]">
                            {bad.slice(0, 4).map((i, k) => (
                                <li key={k}>{i.msg}</li>
                            ))}
                        </ul>
                    )}
                </>
            )}

            {kind === "matrix" && (
                <div className="mx-auto w-full max-w-3xl">
                    <MatrixBoard level={level} answer={matrix} selected={selected} hover={drag?.target && "quad" in drag.target ? drag.target.quad : null} reveal={verdict !== null} svgRef={boardRef} onCardDown={(id, e) => startDrag(id, "board", e)} onQuadTap={(q) => selected && !locked && (setMatrix((m) => ({ ...m, [selected]: q })), setVerdict(null))} />
                </div>
            )}

            {kind === "cpm" && (
                <div className="flex flex-col gap-3">
                    <div className="overflow-x-auto">
                        <CpmView jobs={level.jobs} chosen={picked} reveal={verdict?.ok === true} focus={focus} delay={extra} onPick={(id) => !locked && (setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])), setVerdict(null))} />
                    </div>
                    <div className="card-pop flex flex-wrap items-center gap-3 p-3 text-sm">
                        <label className="flex items-center gap-2 font-semibold">
                            The whole project takes
                            <input type="number" min={0} inputMode="numeric" value={lenText} onChange={(e) => (setLenText(e.target.value), setVerdict(null))} className="w-20 rounded-lg border-2 border-border bg-background px-2 py-1" aria-label="Project length in hours" />
                            hours
                        </label>
                        <span className="text-muted-foreground">Tap the jobs on the critical path. Marked: {picked.length}</span>
                    </div>
                    <div className="card-pop flex flex-wrap items-center gap-3 p-3 text-sm">
                        <b>Delay test:</b>
                        <select value={focus} onChange={(e) => setFocus(e.target.value)} className="rounded-lg border-2 border-border bg-background px-2 py-1" aria-label="Job to delay">
                            {level.jobs.map((j) => (
                                <option key={j.id} value={j.id}>
                                    {j.name}
                                </option>
                            ))}
                        </select>
                        {[0, 1, 2, 3].map((n) => (
                            <button key={n} type="button" onClick={() => setExtra(n)} aria-pressed={extra === n} className={`rounded-lg border-2 px-2 py-0.5 font-semibold ${extra === n ? "border-primary bg-accent" : "border-border"}`}>
                                {n === 0 ? "On time" : `+${n}h`}
                            </button>
                        ))}
                        <span>
                            Project: <b>{delayed}</b> hours{delayed !== normal ? ` (${delayed - normal} later)` : normal ? " (no change)" : ""}
                        </span>
                    </div>
                </div>
            )}

            {/* the cards that are not on the board yet */}
            {kind !== "cpm" && (
                <section className="card-pop p-3">
                    <h2 className="mb-2 text-sm font-bold">{kind === "matrix" ? "Cards to sort" : "Job cards"} ({trayJobs.length})</h2>
                    {trayJobs.length === 0 ? (
                        <p className="text-sm text-muted-foreground">{kind === "matrix" ? "All sorted. Press Check." : "Everything is on the board."}</p>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {trayJobs.map((j) =>
                                kind === "matrix" ? (
                                    <QuadTrayCard key={j.id} job={j} selected={selected === j.id} onDown={(e) => startDrag(j.id, "tray", e)} onKey={() => setSelected((s) => (s === j.id ? null : j.id))} />
                                ) : (
                                    <TrayCard key={j.id} job={j} selected={selected === j.id} disabled={locked} onDown={(e) => startDrag(j.id, "tray", e)} onKey={() => setSelected((s) => (s === j.id ? null : j.id))} />
                                ),
                            )}
                        </div>
                    )}
                    <p className="mt-2 text-xs text-muted-foreground">
                        {kind === "matrix"
                            ? "Drag a card into a box, or tap a card and then tap a box."
                            : "Drag a card onto the board, or tap a card and then tap a spot. With the keyboard: Enter picks a card, arrow keys move it, Delete takes it back."}
                    </p>
                </section>
            )}

            {kind === "matrix" && selected && selJob && !locked && (
                <section className="card-pop flex flex-wrap items-center gap-2 p-3 text-sm">
                    <b>
                        {selJob.icon} {selJob.name}
                    </b>
                    {(["do", "plan", "hand", "drop"] as Quad[]).map((q) => (
                        <button key={q} type="button" onClick={() => (setMatrix((m) => ({ ...m, [selJob.id]: q })), setVerdict(null))} className="rounded-lg border-2 border-border px-2 py-0.5 font-semibold hover:bg-accent">
                            {QUAD_NAME[q]}
                        </button>
                    ))}
                </section>
            )}

            {kind === "schedule" && selJob && (
                <section className="card-pop flex flex-col gap-2 p-3 text-sm">
                    <p className="font-bold">
                        {selJob.icon} {selJob.name}
                    </p>
                    <ul className="list-disc pl-5 text-muted-foreground">
                        {rulesOf(level, selJob).map((r, i) => (
                            <li key={i}>{r}</li>
                        ))}
                    </ul>
                    {!locked && (
                        <div className="flex flex-wrap gap-2">
                            {schedule[selJob.id] ? (
                                <>
                                    <Btn onClick={() => moveJob(selJob.id, -1, 0)} label="Move earlier">◀</Btn>
                                    <Btn onClick={() => moveJob(selJob.id, 1, 0)} label="Move later">▶</Btn>
                                    {level.lanes > 1 && (
                                        <>
                                            <Btn onClick={() => moveJob(selJob.id, 0, -1)} label="Move to the worker above">▲</Btn>
                                            <Btn onClick={() => moveJob(selJob.id, 0, 1)} label="Move to the worker below">▼</Btn>
                                        </>
                                    )}
                                    {selJob.flex && (
                                        <>
                                            <Btn onClick={() => resize(selJob.id, -1)} label="Shorter box">− 1h</Btn>
                                            <Btn onClick={() => resize(selJob.id, 1)} label="Longer box">+ 1h</Btn>
                                        </>
                                    )}
                                    <Btn onClick={() => { unplace(selJob.id); setSelected(null); }} label="Take it off the board">Back to cards</Btn>
                                </>
                            ) : null}
                            <Btn onClick={() => autoPlace(selJob.id)} label="Put it in the first free place">First free spot</Btn>
                        </div>
                    )}
                </section>
            )}

            {note && (
                <p role="status" className="rounded-xl border-2 border-[#d97706] bg-[#fef3c7] p-3 text-sm text-[#78350f]">
                    {note}
                </p>
            )}

            <div className="flex flex-wrap gap-2">
                {kind === "schedule" ? (
                    <button type="button" onClick={runWeekNow} disabled={phase !== "plan"} className="rounded-xl border-2 border-[#15803d] bg-[#16a34a] px-5 py-2 text-lg font-bold text-white disabled:opacity-50">
                        ▶ Run the week
                    </button>
                ) : (
                    <button type="button" onClick={checkOther} disabled={phase !== "plan"} className="rounded-xl border-2 border-[#15803d] bg-[#16a34a] px-5 py-2 text-lg font-bold text-white disabled:opacity-50">
                        ✔ Check
                    </button>
                )}
                {phase === "run" && (
                    <button type="button" onClick={() => completeRef.current()} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-semibold">
                        ⏭ Skip
                    </button>
                )}
                <button type="button" onClick={clearAll} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-semibold">
                    ↺ Start over
                </button>
            </div>

            {phase === "done" && verdict && (
                <section className={`card-pop flex flex-col gap-3 p-4 ${verdict.ok ? "bg-[#dcfce7] text-[#14532d]" : "bg-[#fee2e2] text-[#7f1d1d]"}`} aria-live="polite">
                    <h2 className="text-xl font-extrabold">{verdict.ok ? "A good plan!" : "Not quite yet"}</h2>
                    {verdict.ok && <Stars n={verdict.stars} big />}
                    {!verdict.ok && (
                        <ul className="list-disc pl-5 text-sm">
                            {verdict.reasons.slice(0, 6).map((r, i) => (
                                <li key={i}>{r}</li>
                            ))}
                        </ul>
                    )}
                    {kind === "schedule" && (
                        <div className="flex flex-wrap gap-2 text-[#0f172a]">
                            <Chip label="Points" value={report.score} />
                            {bestVal !== undefined && level.objective !== "score" ? <Chip label={level.objective === "robust" ? "Best finish" : "Your number"} value={String(verdict.value ?? "")} /> : null}
                            {bestVal !== undefined && <Chip label="Best possible" value={level.objective === "robust" ? bestVal : bestVal} tone="good" />}
                            <Chip label="Late" value={run ? run.late.length : report.lateJobs.length} tone={(run ? run.late.length : report.lateJobs.length) ? "warn" : "plain"} />
                            <Chip label="Idle hours" value={report.idle} />
                        </div>
                    )}
                    {kind === "schedule" && run && run.overran.length > 0 && <p className="text-sm text-[#0f172a]">These jobs took longer than their box: {run.overran.map((id) => jobById(level, id)!.name).join(", ")}.</p>}
                    {kind === "matrix" && (
                        <ul className="grid gap-1 text-sm text-[#0f172a] sm:grid-cols-2">
                            {level.jobs.map((j) => (
                                <li key={j.id}>
                                    {j.icon} <b>{QUAD_NAME[j.quad!]}</b>: {j.why}
                                </li>
                            ))}
                        </ul>
                    )}
                    {kind === "cpm" && verdict.ok && (
                        <div className="overflow-x-auto">
                            <CpmView jobs={level.jobs} reveal />
                        </div>
                    )}
                    {verdict.ok && (
                        <div className="rounded-xl bg-white/70 p-3 text-sm text-[#0f172a]">
                            <p className="font-bold">What you learned</p>
                            <p>{level.learned}</p>
                            <p className="mt-2 font-bold">{level.quiz.q}</p>
                            <div className="mt-1 flex flex-col gap-1">
                                {level.quiz.options.map((o, i) => (
                                    <button key={o} type="button" onClick={() => setQuizPick(i)} className={`rounded-lg border-2 px-3 py-1 text-left font-semibold ${quizPick === null ? "border-border bg-white" : i === level.quiz.answer ? "border-[#16a34a] bg-[#dcfce7]" : quizPick === i ? "border-[#dc2626] bg-[#fee2e2]" : "border-border bg-white"}`}>
                                        {o}
                                    </button>
                                ))}
                            </div>
                            {quizPick !== null && <p className="mt-1">{quizPick === level.quiz.answer ? "Right!" : "Not this one. The green answer is right."}</p>}
                        </div>
                    )}
                    {level.compare && kind === "schedule" && <CompareTable level={level} mine={report} onUse={(s) => (setSchedule(s), tryAgain(), setNote("Loaded. Press Run the week to see its numbers."))} />}
                    <div className="flex flex-wrap gap-2">
                        {!verdict.ok || verdict.stars < 3 ? (
                            <button type="button" onClick={tryAgain} className="rounded-xl border-2 border-border bg-white px-4 py-2 font-bold text-[#0f172a]">
                                {verdict.ok ? "Try for 3 stars" : "Change the plan"}
                            </button>
                        ) : null}
                        {verdict.ok && onNext && (
                            <button type="button" onClick={onNext} className="rounded-xl border-2 border-[#15803d] bg-[#16a34a] px-4 py-2 font-bold text-white">
                                Next level →
                            </button>
                        )}
                        {verdict.ok && !onNext && (
                            <button type="button" onClick={onBack} className="rounded-xl border-2 border-[#15803d] bg-[#16a34a] px-4 py-2 font-bold text-white">
                                You finished the farm! Back to levels
                            </button>
                        )}
                    </div>
                </section>
            )}

            {dragJob && drag && (
                <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full rounded-xl border-2 border-[#2563eb] bg-white px-3 py-1 text-sm font-bold shadow-lg" style={{ left: drag.x, top: drag.y - 8 }}>
                    {dragJob.icon} {dragJob.name}
                </div>
            )}
        </div>
    );
}

function Btn({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) {
    return (
        <button type="button" onClick={onClick} aria-label={label} title={label} className="rounded-lg border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
            {children}
        </button>
    );
}
