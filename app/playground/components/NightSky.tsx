"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { addHours, hhmm, parseDate } from "../night-sky/astro";
import { DEFAULT_STATE, LEVELS, WORLDS, lookError, sunFacts, type Level, type SkyState } from "../night-sky/levels";
import { compassName, computeSky, describeStar, type Sky } from "../night-sky/scene";
import { CONSTELLATIONS } from "../night-sky/stars";
import { MAX_FOV, MIN_FOV } from "../night-sky/view";
import { Dome, type DomeOptions } from "./sky/Dome";
import { MoonPanel } from "./sky/MoonDiagram";
import { SolarMap } from "./sky/SolarMap";

type Progress = Record<string, number>;
const SAVE_KEY = "night-sky-v1";
const starsFor = (tries: number) => (tries <= 1 ? 3 : tries <= 3 ? 2 : 1);
const CON_NAME = new Map(CONSTELLATIONS.map((c) => [c.id, c.name]));
const SPEEDS = [
    { label: "1 hour per second", h: 0.1 },
    { label: "6 hours per second", h: 0.6 },
    { label: "1 day per second", h: 2.4 },
];

function Slider({ label, value, min, max, step, text, onChange }: { label: string; value: number; min: number; max: number; step: number; text: string; onChange: (v: number) => void }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">{text}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#6366f1]" />
        </label>
    );
}

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
    return (
        <button type="button" aria-pressed={on} onClick={onClick} className={`rounded-full border-2 px-3 py-1 text-xs font-bold ${on ? "border-[#6366f1] bg-[#6366f1] text-white" : "border-border bg-card"}`}>
            {label}
        </button>
    );
}

function InfoCard({ id, sky, year }: { id: string | null; sky: Sky; year: number }) {
    const dir = (b: { az: number; alt: number }) => (b.alt < 0 ? "below the horizon" : `${Math.round(b.alt)}° up, in the ${compassName(b.az)}`);
    let title = "";
    let lines: string[] = [];
    if (id === "moon") {
        const m = sky.moon;
        title = "🌙 Moon";
        lines = [`Phase: ${m.phase}, ${Math.round(m.lit * 100)}% lit`, `Distance: about ${(Math.round(m.distKm / 1000) * 1000).toLocaleString("en-US")} km`, `Now: ${dir(m)}`, "Simplified orbit model: the position can be off by about a quarter of a degree."];
    } else if (id === "sun") {
        title = "☀️ Sun";
        lines = [`Now: ${dir(sky.sun)}`, "The Sun is a star. It is 8.3 light-minutes away.", "Never look straight at it."];
    } else if (id && sky.planets.some((p) => p.id === id)) {
        const p = sky.planets.find((x) => x.id === id)!;
        title = `🪐 ${p.name}`;
        lines = [`Now: ${dir(p)}`, "Planets shine steadily and slowly move against the stars.", "Rough model: the position can be a fraction of a degree off."];
    } else if (id && sky.dsos.some((d) => d.id === id)) {
        const d = sky.dsos.find((x) => x.id === id)!;
        title = `🌌 ${d.dso.name}`;
        lines = [`A ${d.dso.kind}, about ${d.dso.ly.toLocaleString("en-US")} light-years away`, `Brightness: magnitude ${d.dso.mag}`, `Now: ${dir(d)}`];
    } else if (id) {
        const s = sky.stars.find((x) => x.id === id);
        if (s) {
            title = `⭐ ${s.star.name}`;
            lines = [`In ${CON_NAME.get(s.star.con) ?? s.star.con}`, ...describeStar(s.star, year), `Now: ${dir(s)}`];
        }
    }
    if (!title) {
        return <p className="text-sm text-muted-foreground">Tap a star, the Moon, the Sun or a planet to learn about it. {sky.sunAlt > 0 ? "It is daytime: sunlight hides the stars." : ""}</p>;
    }
    return (
        <div className="rounded-xl border-2 border-border bg-card p-3 text-sm">
            <p className="font-extrabold">{title}</p>
            <ul className="mt-1 list-disc pl-5 leading-snug">
                {lines.map((l) => (
                    <li key={l}>{l}</li>
                ))}
            </ul>
        </div>
    );
}

function Play({ level, best, onBack, onDone }: { level: Level | null; best: number; onBack: () => void; onDone: (stars: number) => void }) {
    const [s, setS] = useState<SkyState>(level ? level.start : DEFAULT_STATE);
    const [fov, setFov] = useState(100);
    const [opts, setOpts] = useState<DomeOptions>({ lines: true, names: true, trails: level?.panel === "trails", milky: level?.id === "s29" || !level, grid: false });
    const [selected, setSelected] = useState<string | null>(null);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(0);
    const [tries, setTries] = useState(0);
    const [won, setWon] = useState(false);
    const [note, setNote] = useState("");
    const [hint, setHint] = useState(false);
    const [wrongPicks, setWrongPicks] = useState<number[]>([]);

    useEffect(() => {
        if (!playing) return;
        const t = setInterval(() => setS((p) => ({ ...p, ...addHours(p.date, p.hour, SPEEDS[speed].h) })), 100);
        return () => clearInterval(t);
    }, [playing, speed]);

    const sky = useMemo(() => computeSky(s.lat, s.date, s.hour), [s.lat, s.date, s.hour]);
    const year = parseDate(s.date)[0];
    const sun = sunFacts(s);
    const set = (patch: Partial<SkyState>) => setS((p) => ({ ...p, ...patch }));

    const check = (state: SkyState) => {
        if (!level) return;
        if (level.check(state)) {
            setWon(true);
            setPlaying(false);
            setNote("");
            return;
        }
        setTries((n) => n + 1);
        if (level.target) {
            const err = lookError(state, level.target);
            setNote(Number.isFinite(err) ? `Not quite. The target is about ${Math.round(err)}° from the middle of the circle.` : "Not yet. The target is below the horizon at this place and time.");
        } else {
            setNote("Not yet. Change the place, date or time and try again.");
        }
    };
    const pick = (i: number) => {
        if (!level || won) return;
        const next = { ...s, pick: i };
        setS(next);
        if (level.check(next)) {
            setWon(true);
            setNote("");
        } else {
            setTries((n) => n + 1);
            setWrongPicks((w) => [...w, i]);
            setNote("Not quite. Look at the sky again, read the hint, and try another answer.");
        }
    };
    const camera = { az: s.az, alt: s.alt, fov };
    const looking = `${compassName(s.az)}, ${Math.round(s.alt)}° up`;
    const set4 = (az: number) => set({ az, alt: Math.max(s.alt, 10) });
    const earned = starsFor(tries);

    return (
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← All levels
                </button>
                <h1 className="text-2xl font-extrabold">{level ? `${WORLDS[level.world].icon} ${level.title}` : "🔭 Free sky"}</h1>
                {level && best > 0 && <span className="ml-auto text-sm">Best: {"⭐".repeat(best)}</span>}
            </div>
            <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
                <div className="flex flex-col gap-2">
                    <Dome
                        sky={sky}
                        lat={s.lat}
                        date={s.date}
                        hour={s.hour}
                        camera={camera}
                        options={opts}
                        selected={selected}
                        onSelect={setSelected}
                        onCamera={(c) => {
                            set({ az: c.az, alt: c.alt });
                            setFov(c.fov);
                        }}
                        ariaLabel={`Planetarium. You are looking ${looking}. Drag or use the arrow keys to look around, plus and minus to zoom.`}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold">Looking {looking}</span>
                        <span className="ml-auto flex flex-wrap gap-1">
                            {(
                                [
                                    ["N", 0],
                                    ["E", 90],
                                    ["S", 180],
                                    ["W", 270],
                                ] as const
                            ).map(([l, az]) => (
                                <button key={l} type="button" onClick={() => set4(az)} className="h-8 w-8 rounded-full border-2 border-border bg-card text-sm font-bold" aria-label={`Look ${l}`}>
                                    {l}
                                </button>
                            ))}
                            <button type="button" onClick={() => setFov((f) => Math.max(MIN_FOV, Math.round(f * 0.8)))} className="h-8 w-8 rounded-full border-2 border-border bg-card text-sm font-bold" aria-label="Zoom in">
                                +
                            </button>
                            <button type="button" onClick={() => setFov((f) => Math.min(MAX_FOV, Math.round(f * 1.25)))} className="h-8 w-8 rounded-full border-2 border-border bg-card text-sm font-bold" aria-label="Zoom out">
                                −
                            </button>
                        </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Toggle on={opts.lines} label="✏️ Constellations" onClick={() => setOpts((o) => ({ ...o, lines: !o.lines }))} />
                        <Toggle on={opts.names} label="🏷️ Names" onClick={() => setOpts((o) => ({ ...o, names: !o.names }))} />
                        <Toggle on={opts.trails} label="🌀 Star trails" onClick={() => setOpts((o) => ({ ...o, trails: !o.trails }))} />
                        <Toggle on={opts.milky} label="🌌 Milky Way" onClick={() => setOpts((o) => ({ ...o, milky: !o.milky }))} />
                        <Toggle on={opts.grid} label="📐 Grid" onClick={() => setOpts((o) => ({ ...o, grid: !o.grid }))} />
                    </div>
                    <InfoCard id={selected} sky={sky} year={year} />
                    <p className="text-xs text-muted-foreground">
                        Stars and constellation lines use real catalogue positions. The Sun, Moon and planets use simplified models, and the Moon and Sun are drawn bigger than life. Time is local Sun time at longitude 0. Moon phase pictures are drawn for northern viewers.
                    </p>
                </div>
                <aside className="flex flex-col gap-3">
                    {level && (
                        <section className="card-pop flex flex-col gap-2 p-4">
                            <p className="text-sm leading-relaxed">{level.story}</p>
                            <p className="rounded-xl bg-[#eef2ff] p-2 text-sm font-bold text-[#312e81]">🎯 {level.goal}</p>
                            {level.quiz && (
                                <div className="flex flex-col gap-2">
                                    <p className="font-bold">{level.quiz.q}</p>
                                    {level.quiz.options.map((o, i) => {
                                        const bad = wrongPicks.includes(i);
                                        const good = won && i === level.quiz!.answer;
                                        return (
                                            <button key={o} type="button" disabled={won || bad} onClick={() => pick(i)} className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold ${good ? "border-[#22c55e] bg-[#dcfce7]" : bad ? "border-[#fca5a5] bg-[#fee2e2] opacity-70" : "border-border bg-card hover:bg-accent"}`}>
                                                {o}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                            {!level.quiz && !won && (
                                <button type="button" onClick={() => check(s)} className="btn-chunky btn-chunky-primary">
                                    ✅ Check
                                </button>
                            )}
                            {note && !won && <p className="text-sm font-semibold text-[#b45309]">{note}</p>}
                            {!won && (
                                <button type="button" onClick={() => setHint((h) => !h)} className="self-start text-sm font-semibold text-primary hover:underline">
                                    💡 {hint ? "Hide hint" : "Show hint"}
                                </button>
                            )}
                            {hint && !won && <p className="rounded-xl bg-[#fef9c3] p-2 text-sm">{level.hint}</p>}
                        </section>
                    )}
                    {won && level && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(earned)}</p>
                            <p className="text-sm leading-relaxed">💡 {level.learned}</p>
                            <button type="button" onClick={() => onDone(earned)} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        </section>
                    )}
                    <section className="card-pop flex flex-col gap-3 p-4">
                        <p className="font-extrabold">📍 Place and time</p>
                        <Slider label="Latitude" value={s.lat} min={-90} max={90} step={1} text={`${Math.abs(s.lat)}° ${s.lat >= 0 ? "N" : "S"}`} onChange={(lat) => set({ lat })} />
                        <label className="block text-sm font-bold">
                            Date
                            <input
                                type="date"
                                value={s.date}
                                min="1950-01-01"
                                max="2049-12-31"
                                onChange={(e) => {
                                    if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) set({ date: e.target.value });
                                }}
                                className="mt-1 w-full rounded-lg border-2 border-border bg-card px-2 py-1 font-mono"
                            />
                        </label>
                        <div className="flex gap-1">
                            {[-1, 1].map((d) => (
                                <button key={d} type="button" onClick={() => set({ date: addHours(s.date, 0, d * 24).date })} className="flex-1 rounded-lg border-2 border-border bg-card px-2 py-1 text-xs font-bold">
                                    {d < 0 ? "← Day" : "Day →"}
                                </button>
                            ))}
                            {[-7, 7].map((d) => (
                                <button key={d} type="button" onClick={() => set({ date: addHours(s.date, 0, d * 24).date })} className="flex-1 rounded-lg border-2 border-border bg-card px-2 py-1 text-xs font-bold">
                                    {d < 0 ? "← Week" : "Week →"}
                                </button>
                            ))}
                        </div>
                        <Slider label="Time (Sun time)" value={s.hour} min={0} max={24} step={0.05} text={hhmm(s.hour)} onChange={(hour) => set({ hour })} />
                        <div className="flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => setPlaying((p) => !p)} className="rounded-lg border-2 border-border bg-card px-3 py-1 text-sm font-bold">
                                {playing ? "⏸ Pause" : "▶ Play time"}
                            </button>
                            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded-lg border-2 border-border bg-card px-2 py-1 text-sm" aria-label="Speed">
                                {SPEEDS.map((p, i) => (
                                    <option key={p.label} value={i}>
                                        {p.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <p className="text-xs leading-snug text-muted-foreground">
                            ☀️ The Sun is {sun.alt >= 0 ? `${Math.round(sun.alt)}° up` : "below the horizon"}. Daylight lasts {sun.dayHours === 24 ? "24 hours" : sun.dayHours === 0 ? "0 hours" : `${Math.floor(sun.dayHours)} h ${Math.round((sun.dayHours % 1) * 60)} min`} here today.
                        </p>
                    </section>
                    {level?.panel === "moon" && <MoonPanel date={s.date} hour={s.hour} />}
                    {level?.panel === "solar" && <SolarMap date={s.date} hour={s.hour} focus={level.focus ?? "Mars"} />}
                    {!level && <MoonPanel date={s.date} hour={s.hour} />}
                </aside>
            </div>
        </div>
    );
}

export default function NightSky() {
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

    if (levelId) {
        const level = levelId === "free" ? null : (LEVELS.find((l) => l.id === levelId) ?? null);
        const next = level ? LEVELS[LEVELS.indexOf(level) + 1] : undefined;
        return (
            <Play
                key={levelId}
                level={level}
                best={level ? (progress[level.id] ?? 0) : 0}
                onBack={() => setLevelId(null)}
                onDone={(stars) => {
                    if (level) setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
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
                    <h1 className="text-3xl font-extrabold">🔭 Night Sky</h1>
                    <p className="text-muted-foreground">A planetarium with real star positions. Pick a place and a time, drag to look around, and learn how the sky works.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <button type="button" onClick={() => setLevelId("free")} className="btn-chunky btn-chunky-primary">
                        🔭 Free sky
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
                                const st = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">{l.title}</span>
                                        <span aria-label={`${st} of 3 stars`}>
                                            {"⭐".repeat(st)}
                                            <span className="opacity-30">{"⭐".repeat(3 - st)}</span>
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
