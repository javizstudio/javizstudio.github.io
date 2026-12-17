"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { addBlock, findBlock, laneOfBlock, makeBlock, moveBlock, removeFromProgram, setRepCount, swapBlock, type LaneName, type Target } from "../robo-lights/edit";
import { interpret, laneSize, parseWorld, programSize, startProgram, starsFor, type BlockKind, type Level, type Program, type RunResult, type Step } from "../robo-lights/engine";
import { LEVELS, WORLDS, levelsOfWorld } from "../robo-lights/levels";
import { setSoundOn, sfx, unlockAudio } from "../robo-lights/sound";
import { BLOCK_NAME, BlockFace, Lane } from "./robo/Blocks";
import { Scene } from "./robo/Scene";

type Save = { stars: Record<number, number>; sound: boolean; speech: boolean };
const SAVE_KEY = "robo-lights-v1";
const EMPTY_SAVE: Save = { stars: {}, sound: true, speech: false };
const PALETTE_ORDER: BlockKind[] = ["fwd", "left", "right", "jump", "light", "rep", "p1"];

type Phase = "edit" | "running" | "paused" | "won" | "bumped" | "ended";
type DragSrc = { kind: BlockKind; id?: string };

function say(text: string, on: boolean) {
    if (!on || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.pitch = 1.2;
    window.speechSynthesis.speak(u);
}

function playStep(s: Step) {
    switch (s.kind) {
        case "fwd":
            return sfx.step();
        case "jump":
            return sfx.boing();
        case "left":
        case "right":
            return sfx.whoosh();
        case "bump":
            return sfx.bump();
        case "light":
            if (s.toggled === "on") return sfx.ding(s.lit - 1);
            return s.toggled === "off" ? sfx.off() : sfx.dud();
    }
}

const CONFETTI = Array.from({ length: 46 }, (_, i) => ({
    left: (i * 37 + 11) % 100,
    delay: ((i * 53) % 12) / 10,
    dur: 2.2 + ((i * 7) % 6) / 4,
    color: ["#f43f5e", "#facc15", "#22c55e", "#38bdf8", "#a855f7", "#fb923c"][i % 6],
    size: 8 + (i % 4) * 3,
    spin: i % 2 ? 1 : -1,
}));

function Confetti() {
    return (
        <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden>
            <style>{`@keyframes rl-fall { 0% { transform: translateY(-8vh) rotate(0); opacity: 1; } 100% { transform: translateY(108vh) rotate(var(--spin)); opacity: 1; } }`}</style>
            {CONFETTI.map((c, i) => (
                <span
                    key={i}
                    className="absolute top-0 block rounded-sm"
                    style={{ left: `${c.left}%`, width: c.size, height: c.size * 1.5, background: c.color, animation: `rl-fall ${c.dur}s ${c.delay}s linear infinite`, ["--spin" as string]: `${c.spin * 720}deg` }}
                />
            ))}
        </div>
    );
}

function Stars({ n, size = "text-2xl" }: { n: number; size?: string }) {
    return (
        <span className={`${size} tracking-tight`} aria-label={`${n} of 3 stars`}>
            {[1, 2, 3].map((i) => (
                <span key={i} className={i <= n ? "" : "opacity-25 grayscale"}>
                    ⭐
                </span>
            ))}
        </span>
    );
}

function Toggle({ on, onClick, icon, off, label }: { on: boolean; onClick: () => void; icon: string; off: string; label: string }) {
    return (
        <button type="button" onClick={onClick} aria-label={label} aria-pressed={on} className="h-12 w-12 rounded-full border-4 border-[#cbd5e1] bg-white text-2xl shadow active:scale-95">
            {on ? icon : off}
        </button>
    );
}

function Play({ level, save, onToggleSound, onToggleSpeech, onWin, onBack, onNext }: { level: Level; save: Save; onToggleSound: () => void; onToggleSpeech: () => void; onWin: (id: number, stars: number) => void; onBack: () => void; onNext: (() => void) | null }) {
    const world = useMemo(() => parseWorld(level), [level]);
    const [program, setProgram] = useState<Program>(() => startProgram(level));
    const progRef = useRef<Program>(program);
    const counter = useRef(0);
    const [selected, setSelected] = useState<string | null>(null);
    const [lane, setLane] = useState<LaneName>("main");
    const [phase, setPhase] = useState<Phase>("edit");
    const [run, setRun] = useState<RunResult | null>(null);
    const [idx, setIdx] = useState(-1);
    const [fast, setFast] = useState(false);
    const [ghost, setGhost] = useState<{ kind: BlockKind; x: number; y: number } | null>(null);
    const [dragging, setDragging] = useState<string | null>(null);
    const [shake, setShake] = useState<LaneName | null>(null);
    const [msg, setMsg] = useState("");
    const [won, setWon] = useState<{ size: number; stars: number } | null>(null);
    const speechRef = useRef(save.speech);
    const winRef = useRef(onWin);
    useEffect(() => {
        speechRef.current = save.speech;
        winRef.current = onWin;
    });

    const ms = fast ? 320 : 780;
    const palette = PALETTE_ORDER.filter((k) => level.allow.includes(k));
    const hasP1 = level.allow.includes("p1");
    const size = programSize(program);
    const step = idx >= 0 && run ? (run.steps[idx] ?? null) : null;
    const robot = step ? step.robot : level.start;
    const bulbs = step ? step.bulbs : world.bulbs.map(() => false);
    const lit = step ? step.lit : 0;
    const active = useMemo(() => new Set(step ? step.active : []), [step]);

    useEffect(() => {
        const t = setTimeout(() => say(level.given ? "Fix the bug. Then light every bulb!" : "Light every bulb!", speechRef.current), 400);
        return () => clearTimeout(t);
    }, [level]);

    // The run loop: show one step, wait, show the next.
    useEffect(() => {
        if (phase !== "running" || !run) return;
        const t = setTimeout(
            () => {
                const next = idx + 1;
                if (next < run.steps.length) {
                    setIdx(next);
                    playStep(run.steps[next]);
                    return;
                }
                if (run.status === "won") {
                    const stars = starsFor(programSize(progRef.current), level.par);
                    setWon({ size: programSize(progRef.current), stars });
                    setPhase("won");
                    sfx.jingle();
                    say("Hooray! You did it!", speechRef.current);
                    winRef.current(level.id, stars);
                } else if (run.status === "bump") {
                    const why = run.steps[run.steps.length - 1]?.why;
                    setPhase("bumped");
                    setMsg(why === "step" ? "🤕 Too high or too low!" : "🤕 Boing! No floor there.");
                    say("Boing! Try again.", speechRef.current);
                } else {
                    setPhase("ended");
                    setMsg(run.status === "limit" ? "🌀 Too many steps!" : "💡 Not all bulbs are on yet.");
                    say("Not yet. Try again!", speechRef.current);
                }
            },
            idx < 0 ? 350 : ms,
        );
        return () => clearTimeout(t);
    }, [phase, idx, run, ms, level]);

    const commit = (p: Program) => {
        progRef.current = p;
        setProgram(p);
    };
    const flash = (l: LaneName) => {
        setShake(l);
        sfx.full();
        setTimeout(() => setShake(null), 450);
    };
    const reset = () => {
        setPhase("edit");
        setRun(null);
        setIdx(-1);
        setMsg("");
        setWon(null);
    };
    /** Edits are fine while stopped or after a run ended. They are ignored while the robot is running. */
    const canEdit = () => {
        if (phase === "running" || phase === "paused") return false;
        if (phase !== "edit") reset();
        return true;
    };

    const go = () => {
        unlockAudio();
        if (phase === "paused") {
            setPhase("running");
            return;
        }
        const p = progRef.current;
        if (laneSize(p.main) === 0) {
            flash("main");
            setMsg("👆 Put blocks in the ▶ lane.");
            return;
        }
        setMsg("");
        setWon(null);
        setRun(interpret(level, p, world));
        setIdx(-1);
        setPhase("running");
    };

    const newId = () => `u${counter.current++}`;

    const tapPalette = (kind: BlockKind) => {
        const p = progRef.current;
        const nb = makeBlock(kind, newId());
        const sel = selected ? (findBlock(p.main, selected) ?? findBlock(p.p1, selected)) : null;
        let res;
        let keep = false;
        if (sel && sel.t === "rep" && kind !== "rep") {
            res = addBlock(level, p, { lane: laneOfBlock(p, sel.id) ?? "main", rep: sel.id }, nb);
            keep = true;
        } else if (sel && sel.t !== "rep") {
            res = swapBlock(level, p, sel.id, nb);
            if (!res.ok && res.why === "nested") res = addBlock(level, p, { lane }, nb);
        } else res = addBlock(level, p, { lane }, nb);
        if (res.ok) {
            commit(res.program);
            if (!keep) setSelected(null);
            sfx.click();
            setMsg("");
        } else flash(lane);
    };

    const deleteBlock = (id: string) => {
        commit(removeFromProgram(progRef.current, id));
        setSelected((s) => (s === id ? null : s));
        sfx.pop();
    };

    const drop = (src: DragSrc, x: number, y: number) => {
        const els = document.elementsFromPoint(x, y);
        if (els.some((el) => el.hasAttribute("data-trash"))) {
            if (src.id) deleteBlock(src.id);
            return;
        }
        const body = els.find((el) => el.hasAttribute("data-body"));
        const laneEl = els.find((el) => el.hasAttribute("data-lane"));
        const container = body ?? laneEl;
        if (!container) {
            if (src.id) deleteBlock(src.id); // dragged out of the lanes: it goes away
            return;
        }
        const laneName = (container.closest("[data-lane]") as HTMLElement).dataset.lane as LaneName;
        const target: Target = { lane: laneName, rep: body ? body.getAttribute("data-body") ?? undefined : undefined };
        const kids = Array.from(container.children).filter((c) => c.hasAttribute("data-bid") && c.getAttribute("data-bid") !== src.id);
        let index = kids.length;
        for (let i = 0; i < kids.length; i++) {
            const r = kids[i].getBoundingClientRect();
            if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) {
                index = i;
                break;
            }
        }
        const p = progRef.current;
        const res = src.id ? moveBlock(level, p, src.id, target, index) : addBlock(level, p, target, makeBlock(src.kind, newId()), index);
        if (res.ok) {
            commit(res.program);
            setSelected(null);
            sfx.click();
        } else flash(laneName);
    };

    const startDrag = (e: React.PointerEvent, src: DragSrc) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        unlockAudio();
        if (!canEdit()) return;
        e.preventDefault();
        const sx = e.clientX;
        const sy = e.clientY;
        let moved = false;
        const move = (ev: PointerEvent) => {
            if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
                moved = true;
                setDragging(src.id ?? null);
            }
            if (moved) setGhost({ kind: src.kind, x: ev.clientX, y: ev.clientY });
        };
        const end = (ev: PointerEvent, cancelled: boolean) => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", cancel);
            setGhost(null);
            setDragging(null);
            if (cancelled) return;
            if (!moved) {
                if (src.id) {
                    const id = src.id;
                    setSelected((s) => (s === id ? null : id));
                    const l = laneOfBlock(progRef.current, id);
                    if (l) setLane(l);
                    sfx.click();
                } else tapPalette(src.kind);
            } else drop(src, ev.clientX, ev.clientY);
        };
        const up = (ev: PointerEvent) => end(ev, false);
        const cancel = (ev: PointerEvent) => end(ev, true);
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
    };

    const running = phase === "running" || phase === "paused";
    const handlers = {
        onDown: (e: React.PointerEvent, b: { id: string; t: BlockKind }) => startDrag(e, { kind: b.t, id: b.id }),
        onRepDelta: (id: string, d: number) => {
            if (!canEdit()) return;
            commit(setRepCount(progRef.current, id, d));
            sfx.click();
        },
    };

    return (
        <div className="min-h-screen bg-[#e0f2fe] text-[#0f172a]">
            <div className="mx-auto max-w-5xl px-3 py-3">
                <div className="mb-3 flex items-center gap-2">
                    <button type="button" onClick={onBack} aria-label="Back to the map" className="h-12 rounded-full border-4 border-[#cbd5e1] bg-white px-4 text-xl font-black shadow active:scale-95">
                        🗺
                    </button>
                    <div className="min-w-0 flex-1 text-center">
                        <div className="truncate text-lg font-black">
                            {level.id}. {level.name}
                        </div>
                        <div className="text-sm font-bold text-[#475569]">
                            {level.given ? "🐞 " : ""}💡 {lit}/{world.bulbs.length} · 🧱 {size} · ⭐⭐⭐ ≤ {level.par}
                        </div>
                    </div>
                    <Toggle on={save.sound} onClick={onToggleSound} icon="🔊" off="🔇" label="Sound" />
                    <Toggle on={save.speech} onClick={onToggleSpeech} icon="🗣" off="🤐" label="Voice" />
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                    <div>
                        <div className="rounded-3xl border-4 border-[#38bdf8] bg-gradient-to-b from-[#f0f9ff] to-[#bae6fd] p-2">
                            <div className="mx-auto max-w-md">
                                <Scene world={world} robot={robot} bulbs={bulbs} anim={{ kind: step ? step.kind : null, key: idx }} ms={ms} cheer={phase === "won"} />
                            </div>
                        </div>
                        <div className="mt-3 flex items-center justify-center gap-3">
                            <button type="button" onClick={go} disabled={phase === "running"} aria-label="Go" className="h-16 w-20 rounded-3xl bg-[#22c55e] text-3xl font-black text-white shadow-[0_5px_0_#15803d] active:translate-y-1 disabled:opacity-40">
                                ▶
                            </button>
                            <button type="button" onClick={() => setPhase("paused")} disabled={phase !== "running"} aria-label="Pause" className="h-16 w-16 rounded-3xl bg-[#f59e0b] text-2xl text-white shadow-[0_5px_0_#b45309] active:translate-y-1 disabled:opacity-40">
                                ⏸
                            </button>
                            <button type="button" onClick={reset} disabled={phase === "edit"} aria-label="Stop and reset" className="h-16 w-16 rounded-3xl bg-[#ef4444] text-2xl text-white shadow-[0_5px_0_#b91c1c] active:translate-y-1 disabled:opacity-40">
                                ⏹
                            </button>
                            <button type="button" onClick={() => setFast((f) => !f)} aria-label={fast ? "Fast. Tap for slow" : "Slow. Tap for fast"} className="h-16 w-16 rounded-3xl border-4 border-[#cbd5e1] bg-white text-3xl shadow active:scale-95">
                                {fast ? "🐇" : "🐢"}
                            </button>
                        </div>
                        <div className="mt-2 min-h-[28px] text-center text-base font-black text-[#334155]" aria-live="polite">
                            {msg}
                        </div>
                    </div>

                    <div className="space-y-3">
                        <Lane name="main" list={program.main} used={laneSize(program.main)} limit={level.slots.main} handlers={handlers} active={active} selected={selected} dragging={dragging} disabled={running} picked={lane === "main"} onPick={() => (setLane("main"), setSelected(null))} shake={shake === "main"} />
                        {hasP1 && <Lane name="p1" list={program.p1} used={laneSize(program.p1)} limit={level.slots.p1} handlers={handlers} active={active} selected={selected} dragging={dragging} disabled={running} picked={lane === "p1"} onPick={() => (setLane("p1"), setSelected(null))} shake={shake === "p1"} />}
                        <div className="flex items-center gap-2 rounded-3xl border-4 border-[#cbd5e1] bg-white p-2">
                            <div className="flex flex-1 flex-wrap items-center gap-2">
                                {palette.map((k) => (
                                    <div key={k} role="button" tabIndex={0} aria-label={BLOCK_NAME[k]} onPointerDown={(e) => startDrag(e, { kind: k })} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && canEdit() && (e.preventDefault(), tapPalette(k))} className={`touch-none ${running ? "opacity-40" : "cursor-grab"}`}>
                                        <BlockFace kind={k} size={64} n={k === "rep" ? 3 : undefined} />
                                    </div>
                                ))}
                            </div>
                            <button
                                type="button"
                                data-trash=""
                                aria-label="Trash. Drop a block here, or tap to remove the picked block"
                                onClick={() => selected && canEdit() && deleteBlock(selected)}
                                className={`h-16 w-16 shrink-0 rounded-2xl border-4 border-dashed text-3xl ${ghost && dragging ? "border-[#ef4444] bg-[#fee2e2]" : "border-[#94a3b8] bg-[#f1f5f9]"}`}
                            >
                                🗑
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {ghost && (
                <div className="pointer-events-none fixed z-50" style={{ left: ghost.x, top: ghost.y, transform: "translate(-50%, -60%) scale(1.1)" }}>
                    <BlockFace kind={ghost.kind} size={64} />
                </div>
            )}

            {phase === "won" && won && (
                <>
                    <Confetti />
                    <div className="fixed inset-x-0 bottom-0 z-50 p-3 sm:inset-0 sm:flex sm:items-center sm:justify-center sm:bg-black/20">
                        <div className="mx-auto w-full max-w-sm rounded-3xl border-4 border-[#facc15] bg-white p-5 text-center shadow-2xl">
                            <div className="text-5xl">🎉</div>
                            <div className="mt-1">
                                <Stars n={won.stars} size="text-5xl" />
                            </div>
                            <div className="mt-2 text-lg font-black text-[#334155]">
                                🧱 {won.size} · ⭐⭐⭐ ≤ {level.par}
                            </div>
                            <div className="mt-4 flex justify-center gap-3">
                                <button type="button" onClick={onBack} aria-label="Map" className="h-14 w-16 rounded-2xl border-4 border-[#cbd5e1] bg-white text-2xl active:scale-95">
                                    🗺
                                </button>
                                <button type="button" onClick={reset} aria-label="Try again" className="h-14 w-16 rounded-2xl border-4 border-[#cbd5e1] bg-white text-2xl active:scale-95">
                                    🔁
                                </button>
                                {onNext && (
                                    <button type="button" onClick={onNext} aria-label="Next level" className="h-14 w-24 rounded-2xl bg-[#22c55e] text-3xl font-black text-white shadow-[0_4px_0_#15803d] active:translate-y-1">
                                        ▶
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

export default function RoboLights() {
    const [save, setSave] = useState<Save>(EMPTY_SAVE);
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<number | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Save>;
                setSave({ stars: raw.stars ?? {}, sound: raw.sound ?? true, speech: raw.speech ?? false });
            } catch {
                /* a broken save is ignored */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    }, [save, loaded]);
    useEffect(() => {
        setSoundOn(save.sound);
    }, [save.sound]);

    const toggleSound = () => {
        const on = !save.sound;
        setSoundOn(on);
        if (on) {
            unlockAudio();
            sfx.click();
        }
        setSave((s) => ({ ...s, sound: on }));
    };
    const toggleSpeech = () => {
        const on = !save.speech;
        if (on) say("Hello! I am Robo.", true);
        else if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
        setSave((s) => ({ ...s, speech: on }));
    };
    const onWin = (id: number, stars: number) => setSave((s) => ({ ...s, stars: { ...s.stars, [id]: Math.max(s.stars[id] ?? 0, stars) } }));

    const level = levelId === null ? null : (LEVELS.find((l) => l.id === levelId) ?? null);
    if (level) {
        const next = LEVELS.find((l) => l.id === level.id + 1);
        return <Play key={level.id} level={level} save={save} onToggleSound={toggleSound} onToggleSpeech={toggleSpeech} onWin={onWin} onBack={() => setLevelId(null)} onNext={next ? () => setLevelId(next.id) : null} />;
    }

    const total = Object.values(save.stars).reduce((a, b) => a + b, 0);
    const firstOpen = LEVELS.find((l) => !save.stars[l.id])?.id;
    return (
        <div className="min-h-screen bg-[#e0f2fe] text-[#0f172a]">
            <div className="mx-auto max-w-4xl px-3 py-4">
                <div className="mb-4 flex items-center gap-2">
                    <Link href="/playground" className="rounded-full border-2 border-[#cbd5e1] bg-white px-4 py-2 text-sm font-bold shadow hover:bg-[#f1f5f9]">
                        ← Playground
                    </Link>
                    <div className="flex-1 text-center">
                        <h1 className="text-2xl font-black sm:text-3xl">🤖 Robo Lights</h1>
                        <div className="text-base font-black text-[#475569]">
                            ⭐ {total} / {LEVELS.length * 3}
                        </div>
                    </div>
                    <Toggle on={save.sound} onClick={toggleSound} icon="🔊" off="🔇" label="Sound" />
                    <Toggle on={save.speech} onClick={toggleSpeech} icon="🗣" off="🤐" label="Voice" />
                </div>
                <div className="space-y-4">
                    {WORLDS.map((w) => (
                        <section key={w.id} className="rounded-3xl border-4 bg-white p-3" style={{ borderColor: w.color }}>
                            <div className="mb-2 flex items-center gap-2 text-lg font-black">
                                <span className="flex h-11 w-11 items-center justify-center rounded-2xl text-2xl text-white" style={{ background: w.color }}>
                                    {w.icon}
                                </span>
                                <span>{w.name}</span>
                                <span className="ml-auto flex gap-1.5">
                                    {w.blocks.map((k) => (
                                        <BlockFace key={k} kind={k} size={26} />
                                    ))}
                                </span>
                            </div>
                            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                                {levelsOfWorld(w.id).map((l) => (
                                    <button
                                        key={l.id}
                                        type="button"
                                        onClick={() => {
                                            unlockAudio();
                                            sfx.click();
                                            setLevelId(l.id);
                                        }}
                                        aria-label={`Level ${l.id}: ${l.name}`}
                                        className={`flex aspect-square flex-col items-center justify-center rounded-3xl text-white shadow-[0_5px_0_rgba(0,0,0,0.25)] active:translate-y-1 ${l.id === firstOpen ? "ring-4 ring-[#fde047]" : ""}`}
                                        style={{ background: w.color }}
                                    >
                                        <span className="text-3xl font-black">{l.given ? "🐞" : l.id}</span>
                                        <Stars n={save.stars[l.id] ?? 0} size="text-base" />
                                    </button>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            </div>
        </div>
    );
}
