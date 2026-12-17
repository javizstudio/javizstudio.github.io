"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ERAS, EVENTS, SOURCES, eraOf, eventById, spanLabelOf, type EraId } from "../history-time-machine/data";
import { earnedStamps, emptyProgress, parseProgress, STAMPS, type Progress } from "../history-time-machine/game";
import { LEVELS, levelsOf } from "../history-time-machine/levels";
import { chime, thud, whoosh } from "../history-time-machine/sound";
import LevelPlay from "./history/LevelPlay";
import { DeepLadder, Passport } from "./history/Passport";
import { EraScene, TimeMachineIcon } from "./history/Scenes";
import TimelineView from "./history/TimelineView";

const SAVE_KEY = "history-time-machine-v1";
type View = { t: "home" } | { t: "era"; id: EraId } | { t: "level"; id: string } | { t: "passport" };

const TIMELINE_EVENTS = EVENTS.filter((e) => e.era !== "deep");

function EventCard({ id, onVisit }: { id: string; onVisit?: () => void }) {
    const e = eventById(id);
    const era = eraOf(e.era);
    const src = SOURCES[e.src];
    return (
        <article className="card-pop p-4" style={{ borderColor: era.color }} aria-live="polite">
            <p className="text-sm font-bold" style={{ color: era.color }}>
                {era.emoji} {era.name}
            </p>
            <h3 className="text-xl font-extrabold">{e.title}</h3>
            <p className="font-semibold">
                {spanLabelOf(e)} · {e.where}
            </p>
            <p className="mt-1">{e.text}</p>
            <p className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                <a href={src.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                    Read more: {src.name}
                </a>
                {onVisit && (
                    <button type="button" onClick={onVisit} className="rounded-full bg-[#1e293b] px-4 py-1 font-bold text-white hover:bg-[#334155]">
                        Visit this era →
                    </button>
                )}
            </p>
        </article>
    );
}

export default function HistoryTimeMachine() {
    const [progress, setProgress] = useState<Progress>(emptyProgress);
    const [loaded, setLoaded] = useState(false);
    const [view, setView] = useState<View>({ t: "home" });
    const [picked, setPicked] = useState<string | null>(null);
    const [travel, setTravel] = useState<EraId | null>(null);
    const [toast, setToast] = useState("");

    useEffect(() => {
        const t = setTimeout(() => {
            setProgress(parseProgress(localStorage.getItem(SAVE_KEY)));
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);
    useEffect(() => {
        if (!toast) return;
        const t = setTimeout(() => setToast(""), 3500);
        return () => clearTimeout(t);
    }, [toast]);

    const sound = progress.sound;
    const stamps = earnedStamps(progress).length;

    const goEra = (id: EraId) => {
        whoosh(sound);
        setTravel(id);
        setTimeout(() => {
            setProgress((p) => (p.visited.includes(id) ? p : { ...p, visited: [...p.visited, id] }));
            setView({ t: "era", id });
            setTravel(null);
            window.scrollTo({ top: 0 });
        }, 900);
    };

    const finish = (levelId: string, stars: number) => {
        const level = LEVELS.find((l) => l.id === levelId)!;
        const before = new Set(earnedStamps(progress));
        const next: Progress = { ...progress, done: { ...progress.done, [levelId]: Math.max(progress.done[levelId] ?? 0, stars) } };
        const fresh = STAMPS.filter((s) => s.earned(next) && !before.has(s.id));
        setProgress(next);
        if (fresh.length) {
            thud(sound);
            setToast(`New stamp: ${fresh.map((s) => `${s.emoji} ${s.name}`).join(", ")}!`);
        }
        setView({ t: "era", id: level.era });
    };

    const toggleSound = () => {
        const on = !progress.sound;
        setProgress((p) => ({ ...p, sound: on }));
        if (on) chime(true);
    };

    const header = (
        <header className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
                <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <h1 className="text-3xl font-extrabold">⏳ History Time Machine</h1>
            </div>
            <button type="button" onClick={() => setView({ t: "passport" })} className="rounded-full border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                🛂 {stamps} / {STAMPS.length}
            </button>
            <button type="button" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? "Sound is on. Tap to mute." : "Sound is off. Tap to turn on."} className="h-11 w-11 rounded-full border-2 border-border bg-card text-xl hover:bg-accent">
                {sound ? "🔊" : "🔇"}
            </button>
        </header>
    );

    if (view.t === "level") {
        const level = LEVELS.find((l) => l.id === view.id);
        if (level) return <LevelPlay key={level.id} level={level} sound={sound} onBack={() => setView({ t: "era", id: level.era })} onDone={(stars) => finish(level.id, stars)} />;
    }

    const era = view.t === "era" ? eraOf(view.id) : null;
    const idx = era ? ERAS.indexOf(era) : -1;

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            {header}
            {toast && (
                <p role="status" className="rounded-2xl border-2 border-[#16a34a] bg-[#dcfce7] p-3 text-center text-lg font-extrabold text-[#14532d]">
                    {toast}
                </p>
            )}
            {travel && (
                <div className="fixed inset-0 z-50 grid place-items-center bg-[#0f172a]/80" role="status">
                    <div className="flex flex-col items-center gap-3 rounded-3xl bg-[#1e293b] p-8 text-white">
                        <TimeMachineIcon spin size={110} />
                        <p className="text-xl font-extrabold">Travelling to {eraOf(travel).name}...</p>
                    </div>
                </div>
            )}

            {view.t === "passport" && (
                <>
                    <button type="button" onClick={() => setView({ t: "home" })} className="self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ← Back to the timeline
                    </button>
                    <Passport progress={progress} />
                </>
            )}

            {view.t === "home" && (
                <>
                    <section className="card-pop flex flex-wrap items-center gap-4 p-4">
                        <TimeMachineIcon size={84} />
                        <p className="min-w-0 flex-1">
                            <b>Hop in!</b> Travel through the story of people on Earth, from the first stone tools about 3 million years ago to today. Drag the timeline, pinch to zoom, or pick an era. Collect a stamp in your time passport for each one.
                        </p>
                    </section>
                    <section className="flex flex-col gap-3">
                        <h2 className="text-xl font-extrabold">The big timeline</h2>
                        <TimelineView events={TIMELINE_EVENTS} selectedId={picked} onSelect={setPicked} focus={null} label="Timeline from 3 million years ago to today" />
                        {picked ? <EventCard id={picked} onVisit={() => goEra(eventById(picked).era)} /> : <p className="text-muted-foreground">Tap a marker to read about it.</p>}
                    </section>
                    <section>
                        <h2 className="mb-2 text-xl font-extrabold">Pick an era to visit</h2>
                        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {ERAS.map((e) => {
                                const ls = levelsOf(e.id);
                                const done = ls.filter((l) => progress.done[l.id]).length;
                                return (
                                    <li key={e.id}>
                                        <button type="button" onClick={() => goEra(e.id)} className="card-pop flex h-full w-full flex-col gap-1 p-3 text-left hover:bg-accent" style={{ borderColor: e.color }}>
                                            <span className="text-3xl">{e.emoji}</span>
                                            <span className="font-extrabold">{e.name}</span>
                                            <span className="text-xs text-muted-foreground">{e.span}</span>
                                            <span className="mt-auto pt-1 text-sm font-bold">
                                                {done === ls.length ? "🛂 Stamped" : `${done} of ${ls.length} activities`}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                    <details className="card-pop p-4">
                        <summary className="cursor-pointer font-bold">Where do the dates come from?</summary>
                        <p className="mt-2 text-sm">
                            Every event on the timeline has a source. Historians are not sure about some dates, so those show &quot;c.&quot; or &quot;about&quot;. Look for the &quot;Read more&quot; link on each card. The dates were cross-checked against:
                        </p>
                        <ul className="mt-2 list-disc pl-5 text-sm">
                            {Object.values(SOURCES).map((s) => (
                                <li key={s.url}>
                                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                                        {s.name}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </details>
                </>
            )}

            {era && (
                <>
                    <button type="button" onClick={() => setView({ t: "home" })} className="self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ← Back to the timeline
                    </button>
                    <section className="flex flex-col gap-3">
                        <div>
                            <p className="text-sm font-bold" style={{ color: era.color }}>
                                {era.span}
                            </p>
                            <h2 className="text-3xl font-extrabold">
                                {era.emoji} {era.name}
                            </h2>
                            <p className="text-muted-foreground">{era.blurb}</p>
                        </div>
                        <EraScene id={era.id} label={`An illustration of ${era.name}`} />
                        <div className="card-pop flex items-start gap-3 p-3">
                            <span className="text-4xl" aria-hidden>
                                {era.guide.emoji}
                            </span>
                            <p>
                                <b>{era.guide.name}</b> <span className="text-sm text-muted-foreground">{era.guide.role}</span>
                                <span className="block">&ldquo;{era.guide.says}&rdquo;</span>
                            </p>
                        </div>
                    </section>
                    <section className="card-pop p-4">
                        <h3 className="mb-2 text-xl font-extrabold">Did you know?</h3>
                        <ul className="list-disc space-y-1 pl-5">
                            {era.facts.map((f) => (
                                <li key={f}>{f}</li>
                            ))}
                        </ul>
                    </section>
                    {era.id === "deep" ? (
                        <DeepLadder />
                    ) : (
                        <section className="flex flex-col gap-3">
                            <h3 className="text-xl font-extrabold">On the timeline</h3>
                            <TimelineView events={TIMELINE_EVENTS.filter((e) => e.era === era.id)} selectedId={picked && eventById(picked).era === era.id ? picked : null} onSelect={setPicked} focus={era.focus} label={`Timeline for ${era.name}`} />
                            {picked && eventById(picked).era === era.id ? <EventCard id={picked} /> : <p className="text-muted-foreground">Tap a marker to read about it.</p>}
                        </section>
                    )}
                    <section>
                        <h3 className="mb-2 text-xl font-extrabold">Activities</h3>
                        <div className="flex flex-col gap-2">
                            {levelsOf(era.id).map((l) => {
                                const s = progress.done[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setView({ t: "level", id: l.id })} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-3 text-left font-semibold hover:bg-accent">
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
                    <nav className="flex justify-between gap-2">
                        {idx > 0 ? (
                            <button type="button" onClick={() => goEra(ERAS[idx - 1].id)} className="rounded-full border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                                ← {ERAS[idx - 1].name}
                            </button>
                        ) : (
                            <span />
                        )}
                        {idx < ERAS.length - 1 && (
                            <button type="button" onClick={() => goEra(ERAS[idx + 1].id)} className="rounded-full bg-[#1e293b] px-4 py-2 font-bold text-white hover:bg-[#334155]">
                                Travel on to {ERAS[idx + 1].name} →
                            </button>
                        )}
                    </nav>
                </>
            )}
        </div>
    );
}
