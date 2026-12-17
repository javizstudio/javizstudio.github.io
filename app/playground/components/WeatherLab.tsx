"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LEVELS, WORLDS } from "../weather-lab/data";
import { createSound, type WeatherSound } from "../weather-lab/sound";
import { FORECASTS, GEAR, cycleState, solved, startControls, thunderDelaySeconds, type CloudId, type Controls, type DialLevel, type Forecast, type Gear, type Level, type Today } from "../weather-lab/weather";
import { ForecastMap, MountainScene, SymbolMap, Thermometer, WindScene } from "./weather/scenes-air";
import { CloudPic, FlashScene, RainbowScene, SeaBreezeScene, StatesScene, WaterCycleScene } from "./weather/scenes-sky";

type Progress = Record<string, number>;
const SAVE_KEY = "weather-lab-v1";
const SOUND_KEY = "weather-lab-sound";
const starsFor = (misses: number) => (misses <= 1 ? 3 : misses <= 4 ? 2 : 1);

const GEAR_LABEL: Record<Gear, { icon: string; name: string }> = {
    coat: { icon: "🧥", name: "Coat" },
    scarf: { icon: "🧣", name: "Scarf" },
    gloves: { icon: "🧤", name: "Gloves" },
    tshirt: { icon: "👕", name: "T-shirt" },
    shorts: { icon: "🩳", name: "Shorts" },
    sunhat: { icon: "👒", name: "Sun hat" },
    sunglasses: { icon: "🕶️", name: "Sunglasses" },
    umbrella: { icon: "☂️", name: "Umbrella" },
    boots: { icon: "🥾", name: "Boots" },
};
const FORECAST_LABEL: Record<Forecast, string> = { sunny: "☀️ Sunny", cloudy: "☁️ Cloudy", rain: "🌧️ Rain", storm: "⛈️ Storm", snow: "❄️ Snow" };
const COLOUR_CHIP: Record<string, string> = { red: "#ef4444", orange: "#f97316", yellow: "#facc15", green: "#22c55e", blue: "#3b82f6", indigo: "#4f46e5", violet: "#a855f7" };

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">
                    {Number(value.toFixed(2))} {unit}
                </span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#0ea5e9]" />
        </label>
    );
}

function SoundButton({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
    return (
        <button type="button" onClick={onToggle} aria-label={muted ? "Turn sound on" : "Turn sound off"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent">
            {muted ? "🔇" : "🔊"}
        </button>
    );
}

function QuizScene({ scene }: { scene: string }) {
    if (scene.startsWith("cloud:")) return <CloudPic id={scene.slice(6) as CloudId} />;
    if (scene === "seabreeze") return <SeaBreezeScene />;
    if (scene === "map") return <SymbolMap />;
    if (scene.startsWith("wind:trees:")) return <WindScene wind={Number(scene.split(":")[2])} show="trees" />;
    return null;
}

function Panel({ icon, children }: { icon: string; children?: React.ReactNode }) {
    return (
        <div className="flex min-h-[16rem] flex-col items-center justify-center gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#e0f2fe] p-4">
            <span className="text-7xl" aria-hidden>
                {icon}
            </span>
            {children}
        </div>
    );
}

function OrderList({ level, order, done, onMove }: { level: Level & { kind: "order" }; order: string[]; done: boolean; onMove: (from: number, to: number) => void }) {
    return (
        <div className="flex flex-col gap-2 rounded-3xl border-4 border-[#1e293b] bg-[#f0f9ff] p-3">
            <p className="font-semibold">{level.prompt}</p>
            <ol className="flex flex-col gap-2">
                {order.map((id, i) => {
                    const it = level.items.find((x) => x.id === id)!;
                    const chip = COLOUR_CHIP[id];
                    return (
                        <li key={id} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2">
                            <span className="w-6 text-center font-extrabold">{i + 1}</span>
                            {chip ? <span className="h-6 w-10 rounded-md border-2 border-[#1e293b]" style={{ background: chip }} aria-hidden /> : <span className="text-2xl">{it.icon}</span>}
                            <span className="flex-1 font-semibold">
                                {it.label}
                                {done && it.note && <span className="block text-sm font-normal text-muted-foreground">{it.note}</span>}
                            </span>
                            <button type="button" disabled={i === 0} onClick={() => onMove(i, i - 1)} aria-label={`Move ${it.label} up`} className="rounded-lg border-2 border-border px-2 py-1 font-bold hover:bg-accent disabled:opacity-30">
                                ↑
                            </button>
                            <button type="button" disabled={i === order.length - 1} onClick={() => onMove(i, i + 1)} aria-label={`Move ${it.label} down`} className="rounded-lg border-2 border-border px-2 py-1 font-bold hover:bg-accent disabled:opacity-30">
                                ↓
                            </button>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

function DressUp({ today, chosen, onToggle }: { today: Today; chosen: Gear[]; onToggle: (g: Gear) => void }) {
    return (
        <div className="flex flex-col gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#e0f2fe] p-4">
            <p className="text-center text-xl font-extrabold">
                {today.rain ? "🌧️" : today.sunny ? "☀️" : "☁️"} {today.tempC} °C {today.rain ? "and rainy" : today.sunny ? "and sunny" : "and grey"}
            </p>
            <div className="flex min-h-[5rem] flex-wrap items-center justify-center gap-1 rounded-2xl bg-white/70 p-2 text-4xl" aria-label="What the character wears">
                <span aria-hidden>🧍</span>
                {chosen.map((g) => (
                    <span key={g} title={GEAR_LABEL[g].name}>
                        {GEAR_LABEL[g].icon}
                    </span>
                ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
                {GEAR.map((g) => {
                    const on = chosen.includes(g);
                    return (
                        <button key={g} type="button" aria-pressed={on} onClick={() => onToggle(g)} className={`flex flex-col items-center rounded-xl border-2 px-2 py-2 text-sm font-bold ${on ? "border-[#0ea5e9] bg-[#bae6fd]" : "border-border bg-card hover:bg-accent"}`}>
                            <span className="text-2xl">{GEAR_LABEL[g].icon}</span>
                            {GEAR_LABEL[g].name}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

function Play({ level, snd, muted, onMute, onBack, onDone }: { level: Level; snd: WeatherSound; muted: boolean; onMute: () => void; onBack: () => void; onDone: (stars: number) => void }) {
    const [c, setC] = useState<Controls>(() => startControls(level));
    const [misses, setMisses] = useState(0);
    const [win, setWin] = useState(false);
    const [note, setNote] = useState<{ text: string; good: boolean } | null>(null);
    const [flash, setFlash] = useState(false);
    const [count, setCount] = useState<number | null>(null);
    const timers = useRef<ReturnType<typeof setInterval>[]>([]);
    const ok = solved(level, c);
    const set = (p: Controls) => setC((x) => ({ ...x, ...p }));

    // sound that follows the controls: rain in the water cycle, wind in the wind scenes
    const rainy = level.kind === "cycle" && cycleState(c.sun ?? 0, c.cool ?? 0).raining;
    const windy = level.kind === "dial" && (level.scene === "sock" || level.scene === "trees" || level.scene === "pinwheel") ? (c.value ?? 0) : 0;
    useEffect(() => {
        snd.rain(rainy ? 0.7 : 0);
    }, [snd, rainy]);
    useEffect(() => {
        snd.wind(windy);
    }, [snd, windy]);
    useEffect(() => {
        const ts = timers.current;
        return () => {
            ts.forEach((t) => clearInterval(t));
            snd.stop();
        };
    }, [snd]);

    function finish() {
        snd.chime();
        setWin(true);
        setNote(null);
    }
    function check() {
        snd.unlock();
        if (ok) return finish();
        setMisses((n) => n + 1);
        let text = misses + 1 >= 2 ? `Not yet. Hint: ${level.hint}` : "Not yet. Look again and try once more!";
        if (level.kind === "dial" && typeof c.value === "number" && misses + 1 < 2) text = c.value < level.lo ? "Not yet. The answer is a bit higher." : "Not yet. The answer is a bit lower.";
        setNote({ text, good: false });
    }
    function answer(qi: number, o: number) {
        snd.unlock();
        if (level.kind !== "quiz") return;
        const q = level.questions[qi];
        if (o !== q.answer) {
            setMisses((n) => n + 1);
            setNote({ text: "Not quite. Try again!", good: false });
            return;
        }
        const answers = [...(c.answers ?? [])];
        answers[qi] = o;
        setC({ answers });
        setNote({ text: `Yes! ${q.why}`, good: true });
        if (solved(level, { answers })) finish();
        else snd.click();
    }
    function fire(seconds: number) {
        snd.unlock();
        if (timers.current.length) return;
        setFlash(true);
        setTimeout(() => setFlash(false), 450);
        setCount(0);
        snd.thunder(seconds);
        let elapsed = 0;
        const t = setInterval(() => {
            elapsed += 0.1;
            if (elapsed >= seconds - 1e-9) {
                clearInterval(t);
                timers.current = [];
                setCount(Math.round(seconds * 10) / 10);
            } else setCount(Math.round(elapsed * 10) / 10);
        }, 100);
        timers.current = [t];
    }

    const quizIndex = level.kind === "quiz" ? (c.answers ?? []).findIndex((a) => a === null) : -1;
    const wrapScene = (level: Level) => {
        switch (level.kind) {
            case "cycle":
                return <WaterCycleScene sun={c.sun ?? 0} cool={c.cool ?? 0} onSun={win ? undefined : (v) => set({ sun: v })} />;
            case "order":
                return level.id === "wc-order" ? (
                    <div className="flex flex-col gap-3">
                        <WaterCycleScene sun={70} cool={60} />
                        <OrderList level={level} order={c.order ?? []} done={win} onMove={move} />
                    </div>
                ) : (
                    <OrderList level={level} order={c.order ?? []} done={win} onMove={move} />
                );
            case "dial":
                return dialScene(level);
            case "quiz": {
                const q = level.questions[quizIndex === -1 ? level.questions.length - 1 : quizIndex];
                return q.scene ? <QuizScene scene={q.scene} /> : <Panel icon={WORLDS[level.world].icon} />;
            }
            case "rainbow":
                return <RainbowScene sunSide={c.sunSide ?? "front"} rainSide={c.rainSide ?? "behind"} height={c.height ?? 30} onChange={(p) => set(p)} />;
            case "forecast":
                return <ForecastMap clues={level.clues} />;
            case "dress":
                return <DressUp today={level.today} chosen={c.chosen ?? []} onToggle={(g) => set({ chosen: (c.chosen ?? []).includes(g) ? (c.chosen ?? []).filter((x) => x !== g) : [...(c.chosen ?? []), g] })} />;
        }
    };
    function move(from: number, to: number) {
        const o = [...(c.order ?? [])];
        [o[from], o[to]] = [o[to], o[from]];
        set({ order: o });
        snd.unlock();
        snd.click();
    }
    function dialScene(l: DialLevel) {
        const v = c.value ?? 0;
        switch (l.scene) {
            case "states":
                return <StatesScene temp={v} />;
            case "thermo":
                return l.shown !== undefined ? <Thermometer value={l.shown} scales={l.scales ?? "c"} /> : <Thermometer value={v} scales={l.scales ?? "c"} readout onChange={(x) => set({ value: x })} />;
            case "mountain":
                return <MountainScene seaLevelC={l.seaLevelC ?? 20} metres={l.metres ?? 2000} />;
            case "sock":
            case "trees":
            case "pinwheel":
                return <WindScene wind={v} show={l.scene} />;
            case "flash":
                return <FlashScene flash={flash} count={count} />;
            case "flashback":
                return <FlashScene flash={flash} count={count} km={l.km} />;
        }
    }

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4" onPointerDown={() => snd.unlock()}>
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {WORLDS[level.world].icon} {level.title}
                </p>
                <span className="ml-auto">
                    <SoundButton muted={muted} onToggle={onMute} />
                </span>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                {wrapScene(level)}
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                        {level.kind === "cycle" && <p className="mt-2 text-sm text-muted-foreground">☀️ Drag the sun up to make it stronger.</p>}
                        {level.kind === "rainbow" && <p className="mt-2 text-sm text-muted-foreground">Drag the sun and the rain cloud. Or use the buttons.</p>}
                        {level.kind === "dial" && <p className="mt-2 text-sm font-semibold">{level.prompt}</p>}
                    </section>
                    <section className="card-pop flex flex-col gap-3 p-4" aria-live="polite">
                        {level.kind === "cycle" && (
                            <>
                                <Slider label="☀️ Sun strength" value={c.sun ?? 0} min={0} max={100} step={1} unit="%" onChange={(sun) => set({ sun })} />
                                <Slider label="🥶 Cool air up high" value={c.cool ?? 0} min={0} max={100} step={1} unit="%" onChange={(cool) => set({ cool })} />
                                <p className="text-xs text-muted-foreground">
                                    Vapour {Math.round(cycleState(c.sun ?? 0, c.cool ?? 0).evaporation * 100)}% · Cloud {Math.round(cycleState(c.sun ?? 0, c.cool ?? 0).cloud * 100)}%
                                </p>
                            </>
                        )}
                        {level.kind === "dial" && (
                            <>
                                <Slider label={level.label} value={c.value ?? level.start} min={level.min} max={level.max} step={level.step} unit={level.unit} onChange={(value) => set({ value })} />
                                {level.scene === "flash" && (
                                    <button type="button" onClick={() => fire(level.seconds ?? 6)} className="btn-chunky">
                                        ⚡ Flash!
                                    </button>
                                )}
                                {level.scene === "flashback" && (
                                    <button type="button" onClick={() => fire(thunderDelaySeconds(level.km ?? 3))} className="btn-chunky">
                                        ⚡ Try it
                                    </button>
                                )}
                            </>
                        )}
                        {level.kind === "rainbow" && (
                            <>
                                <div className="grid grid-cols-2 gap-2">
                                    <button type="button" onClick={() => set({ sunSide: c.sunSide === "behind" ? "front" : "behind" })} className="rounded-xl border-2 border-border bg-card px-2 py-2 text-sm font-bold hover:bg-accent">
                                        ☀️ Sun is {c.sunSide === "behind" ? "behind me" : "in front"}
                                    </button>
                                    <button type="button" onClick={() => set({ rainSide: c.rainSide === "front" ? "behind" : "front" })} className="rounded-xl border-2 border-border bg-card px-2 py-2 text-sm font-bold hover:bg-accent">
                                        🌧️ Rain is {c.rainSide === "front" ? "in front" : "behind me"}
                                    </button>
                                </div>
                                <Slider label="Sun height" value={c.height ?? 30} min={0} max={80} step={1} unit="°" onChange={(height) => set({ height })} />
                            </>
                        )}
                        {level.kind === "forecast" && (
                            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tomorrow's weather">
                                {FORECASTS.map((f) => (
                                    <button key={f} type="button" aria-pressed={c.pick === f} onClick={() => set({ pick: f })} className={`rounded-xl border-2 px-2 py-2 text-sm font-bold ${c.pick === f ? "border-[#0ea5e9] bg-[#bae6fd]" : "border-border bg-card hover:bg-accent"}`}>
                                        {FORECAST_LABEL[f]}
                                    </button>
                                ))}
                            </div>
                        )}
                        {level.kind === "dress" && <p className="text-sm text-muted-foreground">Tap things to put them on or take them off.</p>}
                        {level.kind === "quiz" && !win && quizIndex >= 0 && (
                            <div className="flex flex-col gap-2">
                                <p className="text-xs font-bold text-muted-foreground">
                                    Question {quizIndex + 1} of {level.questions.length}
                                </p>
                                <p className="font-bold">{level.questions[quizIndex].text}</p>
                                {level.questions[quizIndex].options.map((o, i) => (
                                    <button key={o} type="button" onClick={() => answer(quizIndex, i)} className="rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        {o}
                                    </button>
                                ))}
                            </div>
                        )}
                        {level.kind !== "quiz" && !win && (
                            <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                                ✅ Check
                            </button>
                        )}
                        {note && !win && <p className={`text-sm font-semibold ${note.good ? "text-[#15803d]" : "text-[#b45309]"}`}>{note.text}</p>}
                        {level.kind === "cycle" && !win && !ok && misses === 0 && <p className="text-xs text-muted-foreground">Goal: {level.goal === "evap" ? "lots of vapour" : level.goal === "cloud" ? "a cloud" : level.goal === "rain" ? "rain" : "a full river"}.</p>}
                    </section>
                    {win && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(starsFor(misses))}</p>
                            {level.kind === "dial" && level.scene === "flash" && <p className="text-sm">The thunder came after {level.seconds} seconds.</p>}
                            <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                            <button type="button" onClick={() => onDone(starsFor(misses))} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

export default function WeatherLab() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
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
    const toggleMute = () => {
        const m = !muted;
        setMuted(m);
        snd.setMuted(m);
        localStorage.setItem(SOUND_KEY, m ? "off" : "on");
    };

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                snd={snd}
                muted={muted}
                onMute={toggleMute}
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
                    <h1 className="text-3xl font-extrabold">⛅ Weather Lab</h1>
                    <p className="text-muted-foreground">Make clouds, rain and rainbows. Blow the wind. Read the map and forecast the weather.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <SoundButton muted={muted} onToggle={toggleMute} />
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
                                const s = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">{l.title}</span>
                                        <span aria-label={`${s} of 3 stars`}>{"⭐".repeat(s)}</span>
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
