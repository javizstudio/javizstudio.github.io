"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DOOR_JOB, DOOR_SWINGS, JOIST_JOB, LEVELS, RAFTER_JOB, WORLDS, clearSwings, evaluate, parseNumber, startAns, starsFor, type Ans, type Level } from "../house-architect/levels";
import { correctWalls } from "../house-architect/structure";
import { checkPlan } from "../house-architect/plan";
import type { Swing } from "../house-architect/geometry";
import type { Side } from "../house-architect/climate";
import { KitchenBoard, PlanBoard } from "./house/boards";
import { AccessScene, BeamScene, CompassScene, DiagramIcon, DoorScene, FootingScene, FrostScene, InsulationScene, JoistScene, LintelScene, MaterialScene, OverhangScene, PitchScene, ScaleScene, SectionScene, StairScene, StiltScene, SunScene, VentScene, WallsScene, FRAME } from "./house/scenes";

type Progress = Record<string, number>;
const SAVE_KEY = "house-architect-v1";
const DOOR_HITS: Record<string, boolean> = Object.fromEntries(DOOR_SWINGS.map((s) => [s, !clearSwings(DOOR_JOB).includes(s)]));
const SIMPLE_NOTE = "Simplified numbers for learning. Not for real construction.";

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">
                    {Number(value.toFixed(3))} {unit}
                </span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#b45309]" />
        </label>
    );
}

function SceneFor({ level, a, set, done }: { level: Level; a: Ans; set: (p: Partial<Ans>) => void; done: boolean }) {
    switch (level.kind) {
        case "select":
            return <SectionScene selected={a.sel} onToggle={(id) => set({ sel: toggle(a.sel, id) })} labels={done} />;
        case "walls":
            return <WallsScene plan={level.plan} sel={a.sel} onToggle={(id) => set({ sel: toggle(a.sel, id) })} reveal={done ? correctWalls(level.plan, level.want) : undefined} />;
        case "kitchen":
            return <KitchenBoard room={level.room} tri={a.tri} onChange={(tri) => set({ tri })} />;
        case "plan":
            return <PlanBoard spec={level.spec} pos={a.pos} onChange={(pos) => set({ pos })} />;
        case "vent":
            return <VentScene windFrom={level.windFrom} open={a.sel} onToggle={(s: Side) => set({ sel: toggle(a.sel, s) })} />;
        case "order":
            return <SectionScene labels />;
        case "match":
            return (
                <div className={`${FRAME} p-3`}>
                    <div className="flex flex-col gap-2">
                        {level.rows.map((r) => (
                            <div key={r.id} className="flex items-center gap-3 rounded-2xl border-2 border-border bg-card p-3">
                                <span className="text-3xl" aria-hidden>
                                    {r.icon}
                                </span>
                                <div className="flex-1">
                                    <p className="font-bold">{r.label}</p>
                                    {done && <p className="text-sm text-muted-foreground">{r.why}</p>}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            );
        case "calc": {
            const n = parseNumber(a.text);
            if (level.scene === "scale") return <ScaleScene w={level.facts.w} h={level.facts.h} denom={level.facts.denom} />;
            if (level.scene === "footing") return <FootingScene load={level.facts.load} soil={level.facts.soil} side={Number.isNaN(n) ? 0 : Math.max(0, n)} />;
            return <SunScene lat={level.facts.lat} />;
        }
        case "tune": {
            const r = level.rule;
            const v = a.num;
            if (r.t === "lintel") return <LintelScene open={r.open} len={v.len} />;
            if (r.t === "pitch") return <PitchScene halfSpan={r.halfSpan} pitch={v.pitch} snow />;
            if (r.t === "stairs") return <StairScene floor={r.floor} risers={v.risers} going={v.going} runAvail={r.runAvail} />;
            if (r.t === "access") return <AccessScene door={v.door} hall={v.hall} />;
            if (r.t === "beamSpan") return <BeamScene spanMm={v.span * 1000} w={r.w} b={r.b} h={r.h} />;
            if (r.t === "overhang") return <OverhangScene spec={r.spec} depth={v.depth} />;
            if (r.t === "insulation") return <InsulationScene fixed={r.fixed} mm={v.mm} lambda={r.lambda} />;
            return <StiltScene h={v.h} flood={r.flood} freeboard={r.freeboard} />;
        }
        case "choose": {
            switch (level.scene) {
                case "section":
                    return <SectionScene push />;
                case "foundation":
                    return <FrostScene />;
                case "roof":
                    return (
                        <div className={`${FRAME} flex min-h-[16rem] flex-col items-center justify-center gap-3 bg-[#e0f2fe] p-4`}>
                            <p className="text-2xl" aria-hidden>
                                🌀 💨 🌀
                            </p>
                            <div className="scale-[3]">{a.one ? <DiagramIcon id={a.one} /> : <span className="text-sm font-bold">?</span>}</div>
                            <p className="mt-6 font-bold">{a.one ? level.options.find((o) => o.id === a.one)?.label : "Pick a roof shape"}</p>
                        </div>
                    );
                case "pitch":
                    return <PitchScene halfSpan={RAFTER_JOB.halfSpan} overhang={RAFTER_JOB.overhang} pitch={RAFTER_JOB.pitch} />;
                case "beam": {
                    const h = a.one ? Number(a.one.split("x")[1]) : undefined;
                    return <BeamScene spanMm={3600} w={8} b={h ? 90 : undefined} h={h} />;
                }
                case "joist":
                    return <JoistScene spacing={a.one ? Number(a.one) : null} widthM={JOIST_JOB.spanMm / 1000} />;
                case "door":
                    return <DoorScene data={DOOR_JOB} picked={a.one} hits={DOOR_HITS} onPick={(s: Swing) => set({ one: s })} />;
                case "compass":
                    return <CompassScene side={a.one} hemisphere="You are in Sydney, Australia (southern hemisphere)." />;
                default:
                    return <MaterialScene mode={level.id === "quake" ? "quake" : "mass"} picked={a.one} />;
            }
        }
    }
}

function Play({ level, onDone, onBack }: { level: Level; onDone: (stars: number) => void; onBack: () => void }) {
    const [a, setA] = useState<Ans>(() => startAns(level));
    const [wrong, setWrong] = useState(0);
    const [notes, setNotes] = useState<string[]>([]);
    const [win, setWin] = useState(false);
    const [showHint, setShowHint] = useState(false);
    const [checked, setChecked] = useState(false);
    const set = (p: Partial<Ans>) => {
        setA((x) => ({ ...x, ...p }));
        setNotes([]);
    };
    const live = evaluate(level, a);
    function check() {
        setChecked(true);
        const r = evaluate(level, a);
        if (r.ok) {
            setWin(true);
            setNotes([]);
        } else {
            setWrong((n) => n + 1);
            setNotes(r.notes);
            if (wrong + 1 >= 2) setShowHint(true);
        }
    }
    const stars = starsFor(wrong);
    const planInfo = level.kind === "plan" ? checkPlan(level.spec, a.pos) : null;
    return (
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {WORLDS[level.world].icon} {level.title}
                </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div>
                    <SceneFor level={level} a={a} set={set} done={win} />
                </div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                        <p className="mt-2 rounded-xl bg-[#fef3c7] p-2 text-sm font-bold">🎯 {level.goal}</p>
                        {level.simple && <p className="mt-2 text-xs font-semibold text-[#b45309]">⚠ {SIMPLE_NOTE}</p>}
                    </section>
                    <section className="card-pop flex flex-col gap-3 p-4">
                        <Controls level={level} a={a} set={set} done={win} onEnter={check} />
                        {level.kind === "plan" && planInfo && (
                            <ul className="flex flex-col gap-1 text-xs">
                                {planInfo.problems.map((p) => (
                                    <li key={p} className="font-semibold text-[#b91c1c]">
                                        ✘ {p}
                                    </li>
                                ))}
                                {planInfo.rules.map((r) => (
                                    <li key={r.text} className={checked ? (r.ok ? "font-semibold text-[#15803d]" : "text-[#b45309]") : "text-muted-foreground"}>
                                        {checked ? (r.ok ? "✔" : "○") : "○"} {r.text}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {live.readouts.length > 0 && level.kind !== "plan" && (
                            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                                {live.readouts.map((r) => (
                                    <div key={r.label} className="contents">
                                        <dt className="text-muted-foreground">{r.label}</dt>
                                        <dd className={`text-right font-mono font-bold ${r.good === undefined ? "" : r.good ? "text-[#15803d]" : "text-[#b91c1c]"}`}>{r.value}</dd>
                                    </div>
                                ))}
                            </dl>
                        )}
                        {!win && (
                            <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                                ✅ Check
                            </button>
                        )}
                        {notes.length > 0 && !win && level.kind !== "plan" && (
                            <ul className="flex flex-col gap-1 text-sm font-semibold text-[#b45309]" aria-live="polite">
                                {notes.map((n) => (
                                    <li key={n}>Not yet: {n}</li>
                                ))}
                            </ul>
                        )}
                        {notes.length > 0 && !win && level.kind === "plan" && (
                            <p className="text-sm font-semibold text-[#b45309]" aria-live="polite">
                                Not yet. Fix the items marked ✘ or ○.
                            </p>
                        )}
                        {!win && (
                            <button type="button" onClick={() => setShowHint((h) => !h)} className="self-start text-sm font-semibold text-primary hover:underline">
                                {showHint ? "Hide hint" : "💡 Need a hint?"}
                            </button>
                        )}
                        {showHint && !win && <p className="text-sm">{level.hint}</p>}
                    </section>
                    {win && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                            <p className="text-xl font-extrabold">
                                🎉 Well built! <span aria-label={`${stars} of 3 stars`}>{"⭐".repeat(stars)}</span>
                            </p>
                            <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                            {level.kind === "choose" && <p className="text-sm">{level.options.find((o) => o.id === level.correct)?.why}</p>}
                            {level.kind === "plan" && <p className="text-xs text-muted-foreground">There are many good plans. Yours works.</p>}
                            <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

function Controls({ level, a, set, done, onEnter }: { level: Level; a: Ans; set: (p: Partial<Ans>) => void; done: boolean; onEnter: () => void }) {
    if (level.kind === "select")
        return <p className="text-sm">Tapped so far: {a.sel.length === 0 ? "nothing" : a.sel.join(", ")}. Tap a part again to untap it.</p>;
    if (level.kind === "walls")
        return <p className="text-sm">Marked walls: {a.sel.length === 0 ? "none" : [...a.sel].sort().join(", ")}. Tap a wall again to unmark it.</p>;
    if (level.kind === "vent")
        return <p className="text-sm">Open windows: {a.sel.length === 0 ? "none" : [...a.sel].sort().join(", ")}</p>;
    if (level.kind === "kitchen") return <p className="text-sm">Drag the fridge, sink and cooker. Green lines are good. Red dashed lines are too short or too long.</p>;
    if (level.kind === "plan") return <p className="text-sm">Drag rooms onto the plot, or focus one and use the arrow keys. Delete puts it back. A red outline means two rooms overlap.</p>;
    if (level.kind === "choose")
        return (
            <div className="flex flex-col gap-2" role="radiogroup" aria-label="Choices">
                {level.options.map((o) => (
                    <button
                        key={o.id}
                        type="button"
                        role="radio"
                        aria-checked={a.one === o.id}
                        onClick={() => set({ one: o.id })}
                        className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left font-semibold ${a.one === o.id ? "border-[#b45309] bg-[#fef3c7]" : "border-border bg-card hover:bg-accent"}`}
                    >
                        {level.diagrams ? <DiagramIcon id={o.id} /> : <span aria-hidden>{o.icon}</span>}
                        <span>{o.label}</span>
                    </button>
                ))}
            </div>
        );
    if (level.kind === "order")
        return (
            <div className="flex flex-col gap-1">
                <p className="text-xs font-bold text-muted-foreground">{level.ends[0]}</p>
                {a.order.map((id, i) => {
                    const item = level.items.find((x) => x.id === id)!;
                    const swap = (j: number) => {
                        const o = [...a.order];
                        [o[i], o[j]] = [o[j], o[i]];
                        set({ order: o });
                    };
                    return (
                        <div key={id} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-2 py-1">
                            <span aria-hidden>{item.icon}</span>
                            <span className="flex-1 text-sm font-semibold">{item.label}</span>
                            <button type="button" disabled={i === 0} onClick={() => swap(i - 1)} aria-label={`Move ${item.label} up`} className="rounded-lg border-2 border-border px-2 disabled:opacity-30">
                                ▲
                            </button>
                            <button type="button" disabled={i === a.order.length - 1} onClick={() => swap(i + 1)} aria-label={`Move ${item.label} down`} className="rounded-lg border-2 border-border px-2 disabled:opacity-30">
                                ▼
                            </button>
                        </div>
                    );
                })}
                <p className="text-xs font-bold text-muted-foreground">{level.ends[1]}</p>
            </div>
        );
    if (level.kind === "tune")
        return (
            <>
                {level.controls.map((c) => (
                    <Slider key={c.key} label={c.label} value={a.num[c.key]} min={c.min} max={c.max} step={c.step} unit={c.unit} onChange={(v) => set({ num: { ...a.num, [c.key]: v } })} />
                ))}
            </>
        );
    if (level.kind === "calc")
        return (
            <label className="block text-sm font-bold">
                {level.prompt}
                <span className="mt-1 flex items-center gap-2">
                    <input
                        type="text"
                        inputMode="decimal"
                        value={a.text}
                        onChange={(e) => set({ text: e.target.value })}
                        onKeyDown={(e) => e.key === "Enter" && onEnter()}
                        className="w-full rounded-xl border-2 border-border bg-card px-3 py-2 font-mono"
                        placeholder="type a number"
                        disabled={done}
                    />
                    <span className="font-mono">{level.unit}</span>
                </span>
            </label>
        );
    // match
    return (
        <div className="flex flex-col gap-3">
            {level.rows.map((r) => (
                <div key={r.id}>
                    <p className="text-sm font-bold">
                        {r.icon} {r.label}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                        {level.styles.map((s) => (
                            <button
                                key={s.id}
                                type="button"
                                aria-pressed={a.map[r.id] === s.id}
                                onClick={() => set({ map: { ...a.map, [r.id]: s.id } })}
                                className={`rounded-full border-2 px-2 py-1 text-xs font-semibold ${a.map[r.id] === s.id ? "border-[#b45309] bg-[#fef3c7]" : "border-border bg-card hover:bg-accent"}`}
                            >
                                {s.icon} {s.label}
                            </button>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}

export default function HouseArchitect() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress;
                if (raw && typeof raw === "object") setProgress(raw);
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                onBack={() => setLevelId(null)}
                onDone={(stars) => {
                    setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(progress).reduce((x, y) => x + y, 0);
    const done = LEVELS.filter((l) => (progress[l.id] ?? 0) > 0).length;
    return (
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🏠 House Architect</h1>
                    <p className="text-muted-foreground">Learn how houses are designed and built. Drag, place, measure and choose your way from foundation to roof.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3} · {done}/{LEVELS.length} done
                </p>
            </header>
            <p className="rounded-2xl border-2 border-dashed border-[#b45309] bg-[#fffbeb] p-3 text-sm">⚠ {SIMPLE_NOTE} Real houses need local building codes and a qualified engineer.</p>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === wi).map((l) => {
                                const s = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">{l.title}</span>
                                        <span aria-label={`${s} of 3 stars`}>
                                            {"⭐".repeat(s)}
                                            <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                                        </span>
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
