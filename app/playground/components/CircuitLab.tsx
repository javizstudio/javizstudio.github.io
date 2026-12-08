"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ALL_KINDS, KIND_NAMES, cloneCircuit, settle, type Circuit, type Props } from "../circuit-lab/engine";
import { LEVELS, WORLDS, measure, type Level, type Reading } from "../circuit-lab/levels";
import { createSound, type CircuitSound } from "../circuit-lab/sound";
import Inspector from "./circuit/Inspector";
import Notebook from "./circuit/Notebook";
import Workbench from "./circuit/Workbench";

type Progress = Record<string, number>;
const SAVE_KEY = "circuit-lab-v1";
const SOUND_KEY = "circuit-lab-sound";

function SoundButton({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
    return (
        <button type="button" onClick={onToggle} aria-label={muted ? "Turn sound on" : "Turn sound off"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent">
            {muted ? "🔇" : "🔊"}
        </button>
    );
}

function Play({ level, snd, muted, onMute, onBack, onDone }: { level: Level | null; snd: CircuitSound; muted: boolean; onMute: () => void; onBack: () => void; onDone: (stars: number) => void }) {
    const [circuit, setCircuit] = useState<Circuit>(() => (level ? cloneCircuit(level.start) : { parts: [], wires: [] }));
    const [selected, setSelected] = useState<string | null>(null);
    const [electrons, setElectrons] = useState(false);
    const [readings, setReadings] = useState<Reading[]>([]);
    const [note, setNote] = useState("");
    const [answerText, setAnswerText] = useState("");
    const [submitted, setSubmitted] = useState<number | null>(null);
    const [tipUsed, setTipUsed] = useState(false);
    const [burned, setBurned] = useState(false);
    const [checked, setChecked] = useState(false);

    const res = useMemo(() => settle(circuit), [circuit]);
    const verdict = useMemo(() => (level ? level.check(circuit, { readings, answer: submitted }) : null), [level, circuit, readings, submitted]);
    const solved = !!verdict?.ok;
    const stars = tipUsed && burned ? 1 : tipUsed || burned ? 2 : 3;

    const onChange = (f: (c: Circuit) => Circuit) => {
        const next = f(circuit);
        if (next === circuit) return;
        const r = settle(next);
        const had = new Set([...res.burnt, ...res.shorts]);
        if ([...r.burnt, ...r.shorts].some((id) => !had.has(id))) setBurned(true);
        setCircuit(next);
    };
    const setProps = (id: string, patch: Props) => onChange((c) => ({ ...c, parts: c.parts.map((p) => (p.id === id ? { ...p, p: { ...p.p, ...patch } } : p)) }));

    // ----- sounds -----
    const prevBurnt = useRef(new Set(res.burnt));
    useEffect(() => {
        const cur = new Set(res.burnt);
        for (const id of cur) if (!prevBurnt.current.has(id)) snd.pop();
        prevBurnt.current = cur;
    }, [res, snd]);
    useEffect(() => {
        let buzz = 0;
        let whirr = 0;
        for (const p of circuit.parts) {
            const st = res.parts[p.id];
            if (p.kind === "buzzer" && st) buzz = Math.max(buzz, st.on ? 0.15 + st.level : 0);
            if (p.kind === "motor" && st) whirr = Math.max(whirr, st.level);
        }
        snd.buzz(buzz);
        snd.whirr(whirr);
    }, [res, circuit.parts, snd]);
    useEffect(
        () => () => {
            snd.buzz(0);
            snd.whirr(0);
        },
        [snd],
    );
    const shorted = res.shorts.length > 0;
    useEffect(() => {
        if (!shorted) return;
        snd.crackle();
        const id = setInterval(() => snd.crackle(), 800);
        return () => clearInterval(id);
    }, [shorted, snd]);
    const wasSolved = useRef(false);
    useEffect(() => {
        if (solved && !wasSolved.current) snd.chime();
        wasSolved.current = solved;
    }, [solved, snd]);

    const sel = circuit.parts.find((p) => p.id === selected) ?? null;
    const tray = level ? level.tray : ALL_KINDS;
    const burntNames = res.burnt.map((id) => circuit.parts.find((p) => p.id === id)).filter(Boolean).map((p) => KIND_NAMES[p!.kind].toLowerCase());
    const hasSource = circuit.parts.some((p) => p.kind === "cell" || p.kind === "battery9" || p.kind === "supply");

    const submit = () => {
        const n = Number(answerText.replace(",", ".").trim());
        if (!answerText.trim() || !Number.isFinite(n)) return;
        setSubmitted(n);
        setChecked(true);
    };
    const record = () => {
        const m = measure(circuit);
        if (!m) {
            setNote("Put a voltmeter and an ammeter on the bench first (use the Parts tray in free lab, or the ones already on the bench).");
            return;
        }
        setNote("");
        setReadings((r) => [...r.slice(-11), m]);
    };

    return (
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-3 py-4">
            <header className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← {level ? "Levels" : "Back"}
                </button>
                <h1 className="text-2xl font-extrabold">{level ? level.title : "🔬 Free lab"}</h1>
                <div className="ml-auto flex items-center gap-2">
                    <SoundButton muted={muted} onToggle={onMute} />
                </div>
            </header>
            {level ? (
                <section className="card-pop p-3">
                    <p className="text-sm text-muted-foreground">{level.story}</p>
                    <p className="mt-1 font-bold">🎯 {level.goal}</p>
                </section>
            ) : (
                <section className="card-pop p-3 text-sm text-muted-foreground">Build anything you like. Every part is here. Try to make a short circuit and see the fuse save the day.</section>
            )}
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
                <div className="flex min-w-0 flex-col gap-2">
                    {/* The status line always keeps its space, so the bench does not jump down while you are wiring */}
                    <div className="flex min-h-[2.25rem] flex-col gap-1 text-sm font-bold" aria-live="polite">
                        {shorted && <p className="rounded-xl bg-[#7f1d1d] px-3 py-2 text-[#fecaca]">⚠ Short circuit! Current has a path with almost no resistance. Real wires would get hot and a battery could burn.</p>}
                        {burntNames.length > 0 && <p className="rounded-xl bg-[#78350f] px-3 py-2 text-[#fed7aa]">💥 Burnt out: {burntNames.join(", ")}. Too much power or current.</p>}
                        {!shorted && burntNames.length === 0 && hasSource && res.open.length > 0 && circuit.wires.length > 0 && <p className="rounded-xl bg-[#1e293b] px-3 py-2 text-[#cbd5e1]">No current is flowing. A circuit needs a complete loop, with no gap.</p>}
                    </div>
                    <Workbench
                        circuit={circuit}
                        onChange={onChange}
                        res={res}
                        selected={selected}
                        onSelect={setSelected}
                        tray={tray}
                        electrons={electrons}
                        hideOhms={!!level?.hideOhms}
                        onClickSound={() => snd.click()}
                        onGesture={() => snd.unlock()}
                    />
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-bold">Show the flow as:</span>
                        <button type="button" onClick={() => setElectrons(false)} className={`rounded-full border-2 px-3 py-1 font-bold ${!electrons ? "border-[#38bdf8] bg-[#0c4a6e] text-white" : "border-border"}`}>
                            Conventional (+ to −)
                        </button>
                        <button type="button" onClick={() => setElectrons(true)} className={`rounded-full border-2 px-3 py-1 font-bold ${electrons ? "border-[#38bdf8] bg-[#0c4a6e] text-white" : "border-border"}`}>
                            Electrons (− to +)
                        </button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Real electrons move from the − side to the + side. Long ago scientists guessed the other way round, and drawings still use it: conventional current goes from + to −. Both give the same answers. Wires are coloured by voltage: blue is low, orange is high. Parts that touch at their ends are connected.
                    </p>
                </div>
                <aside className="flex flex-col gap-3">
                    {level && (
                        <section className={`card-pop p-3 ${solved ? "!border-[#22c55e]" : ""}`}>
                            <p className="font-bold">{solved ? "✅ Level solved!" : "Goal check"}</p>
                            {verdict && <p className="text-sm">{solved || checked || !level.ask ? verdict.msg : "Do the experiment, then type your answer below."}</p>}
                            {level.ask && !solved && (
                                <div className="mt-2 flex flex-col gap-1">
                                    <label className="text-sm font-bold" htmlFor="cl-answer">
                                        {level.ask.text}
                                    </label>
                                    <div className="flex gap-2">
                                        <input
                                            id="cl-answer"
                                            inputMode="decimal"
                                            value={answerText}
                                            onChange={(e) => setAnswerText(e.target.value)}
                                            onKeyDown={(e) => e.key === "Enter" && submit()}
                                            className="min-w-0 flex-1 rounded-lg border-2 border-border bg-background px-2 py-1 font-mono"
                                            placeholder={`number in ${level.ask.unit}`}
                                        />
                                        <span className="self-center font-bold">{level.ask.unit}</span>
                                        <button type="button" onClick={submit} className="btn-chunky btn-chunky-primary !px-3 !py-1 text-sm">
                                            Check
                                        </button>
                                    </div>
                                </div>
                            )}
                            {solved && (
                                <div className="mt-2 flex flex-col gap-2">
                                    <p className="text-sm">
                                        <b>What you learned:</b> {level.learned}
                                    </p>
                                    <p className="text-lg" aria-label={`${stars} of 3 stars`}>
                                        {"⭐".repeat(stars)}
                                        <span className="opacity-30">{"⭐".repeat(3 - stars)}</span>
                                    </p>
                                    <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                        Next →
                                    </button>
                                </div>
                            )}
                            {!solved && (
                                <div className="mt-2">
                                    {tipUsed ? (
                                        <p className="rounded-lg bg-muted p-2 text-sm">💡 {level.tip}</p>
                                    ) : (
                                        <button type="button" onClick={() => setTipUsed(true)} className="rounded-lg border-2 border-border px-2 py-1 text-xs font-bold hover:bg-accent">
                                            💡 Show a tip (costs a star)
                                        </button>
                                    )}
                                </div>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    setCircuit(cloneCircuit(level.start));
                                    setSelected(null);
                                    setReadings([]);
                                }}
                                className="mt-2 rounded-lg border-2 border-border px-2 py-1 text-xs font-bold hover:bg-accent"
                            >
                                ↺ Start again
                            </button>
                        </section>
                    )}
                    <Inspector part={sel} st={sel ? res.parts[sel.id] : undefined} onProps={(patch) => sel && setProps(sel.id, patch)} onDelete={() => sel && onChange((c) => ({ parts: c.parts.filter((p) => p.id !== sel.id), wires: c.wires.filter((w) => !w.a.startsWith(`${sel.id}.`) && !w.b.startsWith(`${sel.id}.`)) }))} hideOhms={!!level?.hideOhms} />
                    {(!level || level.readings) && <Notebook readings={readings} onRecord={record} onClear={() => setReadings([])} note={note} />}
                    <section className="card-pop p-3 text-xs text-muted-foreground">
                        <p className="font-bold text-foreground">How to build</p>
                        <ul className="list-disc pl-4">
                            <li>Drag from a dot to another dot to make a wire.</li>
                            <li>Tap a wire to remove it.</li>
                            <li>Drag a part to move it. Tap a switch to flip it. Hold a button to press it.</li>
                            <li>Tap a part to see its numbers and change its settings.</li>
                        </ul>
                    </section>
                </aside>
            </div>
        </div>
    );
}

export default function CircuitLab() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [view, setView] = useState<string | null>(null); // a level id, "free", or null for the map
    const [muted, setMuted] = useState(false);
    const [snd] = useState(() => createSound());

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
                const m = localStorage.getItem(SOUND_KEY) === "off";
                setMuted(m);
                snd.setMuted(m);
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, [snd]);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);
    useEffect(() => () => snd.stop(), [snd]);

    const toggleMute = () => {
        const m = !muted;
        setMuted(m);
        snd.setMuted(m);
        snd.unlock();
        try {
            localStorage.setItem(SOUND_KEY, m ? "off" : "on");
        } catch {
            /* private mode */
        }
    };

    const level = LEVELS.find((l) => l.id === view) ?? null;
    if (view === "free" || level) {
        const next = level ? LEVELS[LEVELS.indexOf(level) + 1] : undefined;
        return (
            <Play
                key={view}
                level={level}
                snd={snd}
                muted={muted}
                onMute={toggleMute}
                onBack={() => setView(null)}
                onDone={(stars) => {
                    if (!level) return;
                    setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
                    setView(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    const firstOpen = LEVELS.find((l) => !progress[l.id]);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">⚡ Circuit Lab</h1>
                    <p className="text-muted-foreground">Build real circuits with batteries, bulbs, LEDs and meters. Learn volts, amps, ohms and watts by experiments.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <SoundButton muted={muted} onToggle={toggleMute} />
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <div className="flex flex-wrap gap-2">
                {firstOpen && (
                    <button type="button" onClick={() => setView(firstOpen.id)} className="btn-chunky btn-chunky-primary">
                        {total ? "Continue" : "Start"}: {firstOpen.title}
                    </button>
                )}
                <button type="button" onClick={() => setView("free")} className="btn-chunky btn-chunky-sunny">
                    🔬 Free lab (all parts)
                </button>
            </div>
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
                                    <button key={l.id} type="button" onClick={() => setView(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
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
