"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MISSIONS, WORLDS, solved, startState, type Mission, type State } from "../space-station/missions";
import { DEFAULT_SOUND, SOUND_KEY, beep, chime, loadSound, startAmbience, stopAmbience, whoosh, type SoundSettings } from "../space-station/sound";
import { ClockScene, ConnectScene, DockScene, GalaxyScene, GravAltScene, MoonScene, OrbitScene, OrderBoard, PanelScene, SeasonScene, SpinScene, TapBoard, WorldScene, ZoomScene } from "./space/scenes";
import { Slider } from "./space/ui";
import { circularSpeed, type DockState } from "../space-station/sim";

type Progress = Record<string, number>;
const SAVE_KEY = "space-station-v1";
const starsFor = (tries: number, quizMisses: number) => Math.max(1, (tries <= 2 ? 3 : tries <= 5 ? 2 : 1) - (quizMisses > 0 ? 1 : 0));

function Play({ mission, sound, onDone, onBack }: { mission: Mission; sound: SoundSettings; onDone: (stars: number) => void; onBack: () => void }) {
    const m = mission;
    const [s, setS] = useState<State>(() => startState(m));
    const [tries, setTries] = useState(0);
    const [win, setWin] = useState(false);
    const [go, setGo] = useState(0);
    const [note, setNote] = useState("");
    const [pick, setPick] = useState<number | null>(null);
    const [misses, setMisses] = useState(0);
    const [quizOk, setQuizOk] = useState(false);
    const timer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(timer.current), []);
    const set = useCallback((p: State) => setS((x) => ({ ...x, ...p })), []);
    const sfx = sound.sfx;

    const succeed = () => {
        setWin(true);
        setNote("");
        chime(sfx);
    };
    const check = () => {
        setTries((n) => n + 1);
        if (solved(m, s)) succeed();
        else {
            setNote(tries >= 1 ? `Not yet. Hint: ${m.hint}` : "Not yet! Look again and try something different.");
            beep(sfx);
        }
    };
    const launch = () => {
        setTries((n) => n + 1);
        setGo((n) => n + 1);
        whoosh(sfx);
        const ok = solved(m, s);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
            if (ok) succeed();
            else setNote(tries >= 1 ? `Not yet. Hint: ${m.hint}` : "That is not what we need. Change the speed and launch again.");
        }, 7200);
    };
    const onDock = useCallback(
        (status: DockState["status"]) => {
            setS((x) => ({ ...x, dock: { status } }));
            if (status === "docked") {
                window.clearTimeout(timer.current);
                timer.current = window.setTimeout(() => {
                    setWin(true);
                    chime(sfx);
                }, 700);
            } else if (status === "flying") setTries((n) => n + 1);
        },
        [sfx],
    );

    const needsCheck = m.kind !== "dock" && m.kind !== "orbit";
    const answer = (i: number) => {
        setPick(i);
        if (i === m.quiz.answer) {
            setQuizOk(true);
            chime(sfx);
        } else setMisses((n) => n + 1);
    };
    const stars = starsFor(tries, misses);

    let scene: React.ReactNode = null;
    let controls: React.ReactNode = null;
    switch (m.kind) {
        case "order":
            scene = <OrderBoard m={m} s={s} set={set} sfx={sfx} />;
            break;
        case "tap":
            scene = <TapBoard m={m} s={s} set={set} sfx={sfx} />;
            break;
        case "zoom":
            scene = <ZoomScene m={m} s={s} set={set} sfx={sfx} />;
            break;
        case "spin":
            scene = <SpinScene m={m} s={s} set={set} sfx={sfx} />;
            break;
        case "season":
            scene = <SeasonScene s={s} set={set} />;
            break;
        case "tilt":
            scene = <SeasonScene s={s} set={set} />;
            controls = <Slider label="📐 Tilt of the axis" value={s.tilt ?? 23.44} min={0} max={45} step={0.5} unit="°" onChange={(tilt) => set({ tilt })} />;
            break;
        case "moon":
            scene = <MoonScene m={m} s={s} set={set} />;
            break;
        case "tidal":
            scene = <MoonScene m={m} s={s} set={set} />;
            controls = (
                <div role="group" aria-label="How many times the Moon spins in one orbit" className="flex flex-col gap-1 text-sm font-bold">
                    <span>🔄 Spins per orbit</span>
                    <div className="flex gap-2">
                        {[0, 1, 2, 3].map((r) => (
                            <button key={r} type="button" aria-pressed={s.rate === r} onClick={() => set({ rate: r })} className={`h-11 w-11 rounded-xl border-4 text-lg ${s.rate === r ? "border-[#facc15] bg-[#1e293b] text-white" : "border-border bg-card"}`}>
                                {r}
                            </button>
                        ))}
                    </div>
                </div>
            );
            break;
        case "world":
            scene = <WorldScene m={m} s={s} set={set} kg={m.kg} />;
            break;
        case "orbit":
            scene = <OrbitScene speed={s.speed ?? 0} alt={s.alt ?? 400} go={go} sfx={sfx} />;
            controls = (
                <>
                    <Slider label="💨 Sideways speed" value={s.speed ?? 0} min={1} max={12} step={0.05} unit="km/s" onChange={(speed) => set({ speed })} />
                    <Slider label="⬆ Launch height" value={s.alt ?? 400} min={200} max={2000} step={50} unit="km" onChange={(alt) => set({ alt })} />
                    <p className="text-xs text-muted-foreground">Perfect circle speed at this height: {circularSpeed(s.alt ?? 400).toFixed(2)} km/s</p>
                </>
            );
            break;
        case "gravAlt":
            scene = <GravAltScene s={s} set={set} />;
            break;
        case "clock":
            scene = <ClockScene s={s} />;
            controls = <Slider label="⏱ Time" value={s.minutes ?? 0} min={0} max={1440} step={5} unit="min" show={`${Math.floor((s.minutes ?? 0) / 60)} h ${String((s.minutes ?? 0) % 60).padStart(2, "0")} m`} onChange={(minutes) => set({ minutes })} />;
            break;
        case "match":
            scene = (
                <div className="flex flex-col gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-4 text-white">
                    {m.rows.map((r) => (
                        <label key={r.need} className="flex flex-col gap-1 text-sm font-bold sm:flex-row sm:items-center sm:gap-3">
                            <span className="sm:w-48">
                                {r.emoji} {r.need}
                            </span>
                            <select value={s.assign?.[r.need] ?? ""} onChange={(e) => set({ assign: { ...(s.assign ?? {}), [r.need]: e.target.value } })} className="flex-1 rounded-xl border-2 border-[#475569] bg-[#1e293b] p-2 text-white">
                                <option value="">Choose…</option>
                                {m.options.map((o) => (
                                    <option key={o} value={o}>
                                        {o}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ))}
                </div>
            );
            break;
        case "panel":
            scene = <PanelScene sun={m.sun} panel={s.panel ?? 0} />;
            controls = <Slider label="🔆 Turn the panel" value={s.panel ?? 0} min={-180} max={180} step={1} unit="°" onChange={(panel) => set({ panel })} />;
            break;
        case "dock":
            scene = <DockScene m={m} sfx={sfx} onStatus={onDock} />;
            break;
        case "connect":
            scene = <ConnectScene m={m} s={s} set={set} />;
            break;
        case "galaxy":
            scene = <GalaxyScene s={s} set={set} done={win} />;
            break;
    }
    const world = WORLDS[m.world];
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All missions
                </button>
                <p className="font-bold">
                    {world.icon} {m.title}
                </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <div>{scene}</div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{m.story}</p>
                        <p className="mt-2 text-sm font-bold text-primary">🎯 {m.goal}</p>
                    </section>
                    {(controls || needsCheck || m.kind === "orbit") && !win && (
                        <section className="card-pop flex flex-col gap-3 p-4">
                            {controls}
                            {needsCheck && (
                                <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                                    ✅ Check
                                </button>
                            )}
                            {m.kind === "orbit" && (
                                <button type="button" onClick={launch} className="btn-chunky btn-chunky-primary">
                                    🚀 Launch
                                </button>
                            )}
                            {note && (
                                <p className="text-sm font-semibold text-[#b45309]" role="status">
                                    {note}
                                </p>
                            )}
                        </section>
                    )}
                    {m.kind === "dock" && !win && note && <p className="text-sm font-semibold text-[#b45309]">{note}</p>}
                    {win && (
                        <section className="card-pop flex flex-col gap-3 bg-[#dcfce7] p-4 text-[#14532d]">
                            <p className="text-xl font-extrabold">🎉 Mission complete! {"⭐".repeat(stars)}</p>
                            <p className="text-sm leading-relaxed">💡 {m.learned}</p>
                            <div>
                                <p className="text-sm font-bold">Quick quiz: {m.quiz.q}</p>
                                <div className="mt-2 flex flex-col gap-2">
                                    {m.quiz.options.map((o, i) => (
                                        <button key={o} type="button" disabled={quizOk} onClick={() => answer(i)} className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold ${pick === i ? (i === m.quiz.answer ? "border-[#16a34a] bg-[#bbf7d0]" : "border-[#dc2626] bg-[#fee2e2]") : "border-[#86efac] bg-white hover:bg-[#f0fdf4]"}`}>
                                            {o}
                                        </button>
                                    ))}
                                </div>
                                {pick !== null && !quizOk && <p className="mt-1 text-sm font-semibold text-[#b91c1c]">Not quite. Try another answer.</p>}
                            </div>
                            <button type="button" disabled={!quizOk} onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary disabled:opacity-50">
                                Next →
                            </button>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

export default function SpaceStation() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [sound, setSound] = useState<SoundSettings>(DEFAULT_SOUND);
    const [missionId, setMissionId] = useState<string | null>(null);
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
            } catch {
                /* ignore broken saves */
            }
            setSound(loadSound(localStorage.getItem(SOUND_KEY)));
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);
    useEffect(() => {
        if (loaded) localStorage.setItem(SOUND_KEY, JSON.stringify(sound));
    }, [sound, loaded]);
    useEffect(() => () => stopAmbience(), []);

    const toggleSfx = () => {
        const next = { ...sound, sfx: !sound.sfx };
        setSound(next);
        beep(next.sfx);
    };
    const toggleAmbience = () => {
        const next = { ...sound, ambience: !sound.ambience };
        setSound(next);
        if (next.ambience) startAmbience();
        else stopAmbience();
    };
    const bar = (
        <div className="flex items-center gap-2">
            <button type="button" onClick={toggleSfx} aria-pressed={sound.sfx} aria-label={sound.sfx ? "Sounds on. Tap to mute." : "Sounds off. Tap to unmute."} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent">
                {sound.sfx ? "🔊" : "🔇"}
            </button>
            <button type="button" onClick={toggleAmbience} aria-pressed={sound.ambience} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                🌌 Space hum {sound.ambience ? "on" : "off"}
            </button>
        </div>
    );

    const mission = MISSIONS.find((x) => x.id === missionId);
    if (mission) {
        const next = MISSIONS[MISSIONS.indexOf(mission) + 1];
        return (
            <>
                <div className="mx-auto flex w-full max-w-5xl justify-end px-3 pt-3">{bar}</div>
                <Play
                    key={mission.id}
                    mission={mission}
                    sound={sound}
                    onBack={() => setMissionId(null)}
                    onDone={(stars) => {
                        setProgress((p) => ({ ...p, [mission.id]: Math.max(p[mission.id] ?? 0, stars) }));
                        setMissionId(next ? next.id : null);
                        beep(sound.sfx);
                    }}
                />
            </>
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
                    <h1 className="text-3xl font-extrabold">🛰️ Space Station</h1>
                    <p className="text-muted-foreground">You are the new crew member. Mission Control has jobs for you: planets, the Moon, gravity, docking and stars.</p>
                </div>
                <div className="ml-auto flex flex-col items-end gap-2">
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {MISSIONS.length * 3}
                    </p>
                    {bar}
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
                            {MISSIONS.filter((x) => x.world === wi).map((x) => {
                                const st = progress[x.id] ?? 0;
                                return (
                                    <button
                                        key={x.id}
                                        type="button"
                                        onClick={() => {
                                            beep(sound.sfx);
                                            setMissionId(x.id);
                                        }}
                                        className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent"
                                    >
                                        <span className="flex-1">{x.title}</span>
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
