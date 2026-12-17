"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { runChain, type RunResult } from "../simple-machines/contraption";
import { hint, maxEffort, readout, solved, startCtl, starsFor, type Ctl } from "../simple-machines/game";
import { itemsOf, sceneById } from "../simple-machines/hunt-data";
import { LEVELS, MACHINES, WORLDS, type Level } from "../simple-machines/levels";
import { BuildScene } from "./machines/BuildScene";
import { Controls, Slider } from "./machines/Controls";
import { GearScene } from "./machines/GearScene";
import { HuntScene } from "./machines/HuntScene";
import { FulcrumScene, SeesawScene, SortScene } from "./machines/LeverScenes";
import { BikePicture, OpenerPicture } from "./machines/PictureScenes";
import { PulleyScene } from "./machines/PulleyScene";
import { RampScene, ScrewScene, WedgeScene } from "./machines/RampScenes";
import { Meter } from "./machines/shared";
import { WheelScene } from "./machines/WheelScene";

type Progress = Record<string, number>;
const SAVE_KEY = "simple-machines-v1";
type Mood = "wait" | "happy" | "worried";
const FORCE_KINDS = ["fulcrum", "wheel", "pulley", "ramp", "wedge", "screw"];

function Scene({ level, c, set, prog, mood, result, reveal, clear }: { level: Level; c: Ctl; set: (p: Partial<Ctl>) => void; prog: number; mood: Mood; result: RunResult | null; reveal: boolean; clear: (i: number) => void }) {
    const p = { c, set, prog, mood };
    switch (level.kind) {
        case "seesaw":
        case "pickkid":
            return <SeesawScene level={level} c={c} set={set} mood={mood} />;
        case "fulcrum":
            return <FulcrumScene level={level} {...p} />;
        case "sort":
            return <SortScene level={level} c={c} set={set} />;
        case "wheel":
            return <WheelScene level={level} {...p} />;
        case "pulley":
            return <PulleyScene level={level} {...p} />;
        case "ramp":
            return <RampScene level={level} {...p} />;
        case "wedge":
            return <WedgeScene level={level} {...p} />;
        case "screw":
            return <ScrewScene level={level} {...p} />;
        case "gears":
            return <GearScene level={level} {...p} run />;
        case "multi":
            return level.thing === "bicycle" ? <BikePicture /> : <OpenerPicture />;
        case "hunt":
            return (
                <HuntScene
                    scene={level.scene}
                    ids={c.ids}
                    target={MACHINES[level.target].name.toLowerCase()}
                    reveal={reveal}
                    toggle={(id) => set({ ids: c.ids.includes(id) ? c.ids.filter((x) => x !== id) : [...c.ids, id] })}
                />
            );
        case "build":
            return <BuildScene level={level} ids={c.ids} clear={clear} result={result} mood={mood} />;
    }
}

function Play({ level, onDone, onBack }: { level: Level; onDone: (stars: number) => void; onBack: () => void }) {
    const [c, setC] = useState<Ctl>(() => startCtl(level));
    const [prog, setProg] = useState(0);
    const [tries, setTries] = useState(0);
    const [stars, setStars] = useState(0);
    const [msg, setMsg] = useState("");
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<RunResult | null>(null);
    const [reveal, setReveal] = useState(false);
    const raf = useRef(0);
    const win = stars > 0;
    const mood: Mood = win ? "happy" : msg ? "worried" : "wait";
    const hasForce = FORCE_KINDS.includes(level.kind);
    const t = readout(level, c);

    useEffect(() => () => cancelAnimationFrame(raf.current), []);

    function set(p: Partial<Ctl>) {
        if (win || busy) return;
        setC((x) => ({ ...x, ...p }));
        setMsg("");
        setResult(null);
        setReveal(false);
    }
    function animate(from: number, to: number, ms: number, done: () => void) {
        cancelAnimationFrame(raf.current);
        const t0 = performance.now();
        const tick = (now: number) => {
            const k = Math.min(1, (now - t0) / ms);
            setProg(from + (to - from) * k);
            if (k < 1) raf.current = requestAnimationFrame(tick);
            else done();
        };
        raf.current = requestAnimationFrame(tick);
    }
    function finish(ok: boolean) {
        if (ok) setStars(starsFor(tries));
        else {
            setTries((n) => n + 1);
            setMsg(hint(level, c));
        }
    }
    function check() {
        if (win || busy) return;
        const ok = solved(level, c);
        if (level.kind === "build") {
            setResult(runChain(level.start, c.ids));
            setTimeout(() => finish(ok), ok ? 700 : 0);
        } else if (level.kind === "hunt") {
            setReveal(true);
            finish(ok);
        } else if (hasForce) {
            setBusy(true);
            setMsg("");
            animate(0, ok ? 1 : 0.3, ok ? 2200 : 700, () => {
                setBusy(false);
                if (!ok) setProg(0);
                finish(ok);
            });
        } else finish(ok);
    }

    const last = LEVELS.indexOf(level) === LEVELS.length - 1;
    const found = level.kind === "hunt" ? sceneById(level.scene)!.items.filter((i) => itemsOf(level.scene, level.target).includes(i.id)) : [];
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {WORLDS[level.world].icon} {level.title}
                </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <Scene level={level} c={c} set={set} prog={prog} mood={mood} result={result} reveal={reveal} clear={(i) => set({ ids: c.ids.map((v, j) => (j === i ? "" : v)) })} />
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                        {["seesaw", "fulcrum", "wheel", "ramp", "wedge", "screw"].includes(level.kind) && <p className="mt-2 text-sm text-muted-foreground">🟠 Drag the orange dot, use the slider, or focus the dot and press the arrow keys.</p>}
                    </section>
                    <section className="card-pop flex flex-col gap-3 p-4">
                        <Controls level={level} c={c} set={set} />
                        {hasForce && (
                            <Slider label="👀 Try moving it slowly" value={prog} min={0} max={1} step={0.01} unit="" onChange={(v) => !busy && setProg(v)} />
                        )}
                        {!win && (
                            <button type="button" onClick={check} disabled={busy} className="btn-chunky btn-chunky-primary disabled:opacity-60">
                                {level.kind === "build" ? "🔔 Start the chain" : hasForce ? "💪 Try it!" : "✅ Check"}
                            </button>
                        )}
                        {msg && !win && (
                            <p className="text-sm font-semibold text-[#b45309]" role="status">
                                Not yet! {msg}
                            </p>
                        )}
                        {result?.rang && <p className="text-sm font-semibold text-[#15803d]">{result.reason}</p>}
                    </section>
                    {t && <Meter t={t} max={maxEffort(level)} prog={prog} />}
                    {win && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4" role="status">
                            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(stars)}</p>
                            <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                            {found.length > 0 && (
                                <ul className="text-sm">
                                    {found.map((i) => (
                                        <li key={i.id}>
                                            {i.emoji} <b>{i.name}</b>: {i.why}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                {last ? "Finish" : "Next →"}
                            </button>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

export default function SimpleMachines() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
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
    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🛠️ Simple Machines</h1>
                    <p className="text-muted-foreground">Help Bolt the robot lift, push, turn and ring a bell. Machines trade a smaller push for a longer trip.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
            <section className="card-pop p-4">
                <h2 className="text-lg font-bold">The six simple machines (and gears)</h2>
                <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                    {Object.values(MACHINES).map((m) => (
                        <li key={m.name}>
                            {m.emoji} <b>{m.name}</b>: {m.rule}
                        </li>
                    ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">The games ignore friction to keep the numbers clean. Real machines lose a little effort to friction.</p>
            </section>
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
