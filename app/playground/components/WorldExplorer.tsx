"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { COUNTRIES, continentName, isDisputedShape, prettyName } from "../world-explorer/facts";
import { FLAGS } from "../world-explorer/flags";
import { formatLatLon } from "../world-explorer/geo";
import { LEVELS, WORLDS, apply, fmtKm, isSolved, levelStars, routeIsDone, shortestKm, startAnswer, tripKm, type Answer, type Level, type Step } from "../world-explorer/levels";
import { play, type Sfx } from "../world-explorer/sound";
import Flag from "./world/Flag";
import { BuildView, FindView, LabelView, MatchView, PinView, QuizView, ShortestView, TripView } from "./world/LevelViews";
import MapView, { type TapInfo } from "./world/MapView";

type Progress = { stars: Record<string, number>; sound: boolean };
const SAVE_KEY = "world-explorer-v1";

type Msg = { tone: "good" | "bad"; text: string } | null;

function Play({ level, sound, onBack, onSolved, onNext }: { level: Level; sound: boolean; onBack: () => void; onSolved: (stars: number) => void; onNext: (() => void) | null }) {
    const [answer, setAnswer] = useState<Answer>(() => startAnswer(level));
    const [wrong, setWrong] = useState(0);
    const [msg, setMsg] = useState<Msg>(null);
    const [hint, setHint] = useState(false);
    const sfx = (s: Sfx) => play(s, sound);
    const solved = isSolved(level, answer);
    const stars = levelStars(wrong);

    const dispatch = (step: Step, wrongMsg = "Not quite. Try again.") => {
        if (solved) return;
        const r = apply(level, answer, step);
        if (!r.ok) {
            setWrong((w) => w + 1);
            setMsg({ tone: "bad", text: wrongMsg });
            sfx("boop");
            return;
        }
        setAnswer(r.answer);
        const now = isSolved(level, r.answer);
        const flying = (level.kind === "trip" || level.kind === "shortest") && (r.answer as { visited: string[] }).visited.length >= (level.kind === "trip" ? 2 : 1);
        if (flying) sfx("whoosh");
        else sfx("chime");
        if (level.kind === "shortest" && routeIsDone(level, r.answer) && !now) {
            const km = tripKm(level.start, (r.answer as { visited: string[] }).visited);
            setWrong((w) => w + 1);
            setMsg({ tone: "bad", text: `That trip is ${fmtKm(km)}. A shorter one exists. Undo or start again.` });
            sfx("boop");
        } else setMsg({ tone: "good", text: now ? "You did it!" : "Yes!" });
        if (now) onSolved(levelStars(wrong));
    };

    let body: React.ReactNode = null;
    switch (level.kind) {
        case "label":
            body = <LabelView level={level} answer={answer as never} dispatch={dispatch} sfx={sfx} />;
            break;
        case "find":
            body = <FindView level={level} answer={answer as never} dispatch={dispatch} sfx={sfx} />;
            break;
        case "match":
            body = <MatchView level={level} answer={answer as never} dispatch={dispatch} sfx={sfx} />;
            break;
        case "quiz":
            body = <QuizView level={level} answer={answer as never} dispatch={dispatch} sfx={sfx} />;
            break;
        case "build":
            body = <BuildView level={level} answer={answer as never} dispatch={dispatch} sfx={sfx} />;
            break;
        case "pin":
            body = <PinView level={level} answer={answer as never} dispatch={dispatch} sfx={sfx} />;
            break;
        case "trip":
            body = <TripView level={level} answer={answer as never} dispatch={dispatch} sfx={sfx} />;
            break;
        case "shortest": {
            const a = answer as Extract<Answer, { kind: "shortest" }>;
            body = (
                <ShortestView
                    level={level}
                    answer={a}
                    dispatch={dispatch}
                    sfx={sfx}
                    total={solved}
                    onUndo={() => {
                        setAnswer({ kind: "shortest", visited: a.visited.slice(0, -1) });
                        setMsg(null);
                    }}
                    onRetry={() => {
                        setAnswer(startAnswer(level));
                        setMsg(null);
                    }}
                />
            );
            break;
        }
    }
    let extra = "";
    if (solved && level.kind === "trip") extra = `Your trip was about ${fmtKm(tripKm(level.stops[0], level.stops.slice(1)))}.`;
    if (solved && level.kind === "shortest") extra = `The shortest trip is about ${fmtKm(shortestKm(level))}.`;

    return (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← All levels
                </button>
                <p className="ml-auto text-sm text-muted-foreground">Mistakes: {wrong}</p>
            </div>
            <h2 className="text-2xl font-extrabold">
                {WORLDS[level.world].icon} {level.title}
            </h2>
            <p>{level.intro}</p>
            {body}
            <div aria-live="polite" className="min-h-8">
                {msg && !solved && <p className={`rounded-xl px-3 py-1 font-semibold ${msg.tone === "good" ? "bg-[#dcfce7] text-[#166534]" : "bg-[#fee2e2] text-[#991b1b]"}`}>{msg.text}</p>}
            </div>
            <div className="flex items-center gap-3">
                <button type="button" onClick={() => setHint((h) => !h)} className="rounded-lg border-2 border-border bg-card px-3 py-1 text-sm font-semibold">
                    💡 {hint ? "Hide hint" : "Hint"}
                </button>
                {hint && <p className="text-sm">{level.hint}</p>}
            </div>
            {solved && (
                <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                    <p className="text-xl font-extrabold">🎉 Level done! {"⭐".repeat(stars)}</p>
                    <p>
                        <b>You learned:</b> {level.learned}
                    </p>
                    {extra && <p>{extra}</p>}
                    <div className="flex gap-2">
                        {onNext && (
                            <button type="button" onClick={onNext} className="rounded-xl bg-[#f97316] px-5 py-2 font-bold text-white shadow">
                                Next level →
                            </button>
                        )}
                        <button type="button" onClick={onBack} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-semibold">
                            All levels
                        </button>
                    </div>
                </section>
            )}
        </div>
    );
}

// ---------- explore: tap any country ----------
function Explore({ onBack }: { onBack: () => void }) {
    const [tap, setTap] = useState<TapInfo | null>(null);
    const shape = tap?.shape ?? null;
    const c = shape ? COUNTRIES.find((x) => x.iso2 === shape.iso2) : undefined;
    const fills = shape ? { [shape.iso2]: "#fbbf24" } : {};
    return (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-3 px-3 py-4">
            <button type="button" onClick={onBack} className="self-start text-sm font-semibold text-primary hover:underline">
                ← All levels
            </button>
            <h2 className="text-2xl font-extrabold">🗺️ Explore the world</h2>
            <p>Drag the map. Pinch or use the wheel to zoom. Tap a country. Orange dots mark small countries.</p>
            <MapView label="World map. Tap a country to learn about it" fills={fills} names dots onTap={setTap} />
            <section className="card-pop p-4" aria-live="polite">
                {!tap && <p>Tap a country on the map.</p>}
                {tap && !shape && <p>That is the sea at {formatLatLon(tap.at[0], tap.at[1])}.</p>}
                {tap && shape && (
                    <div className="flex flex-wrap items-start gap-4">
                        {c && <Flag iso2={c.iso2} className="w-32" label={`Flag of ${c.name}`} />}
                        <div className="flex-1">
                            <h3 className="text-xl font-bold">{prettyName(shape.name)}</h3>
                            <p className="text-sm text-muted-foreground">
                                {continentName(shape.continent)} · {formatLatLon(tap.at[0], tap.at[1])}
                            </p>
                            {c ? (
                                <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                                    <li>🏛️ Capital: <b>{c.capital}</b></li>
                                    <li>🗼 Landmark: <b>{c.landmark}</b></li>
                                    <li>
                                        {c.emoji} Animal: <b>{c.animal}</b>
                                    </li>
                                    {c.note && <li className="sm:col-span-2">ℹ️ {c.note}</li>}
                                    {!FLAGS_EXACT(c.iso2) && <li className="sm:col-span-2 text-xs text-muted-foreground">The flag is simplified.</li>}
                                </ul>
                            ) : (
                                <p className="mt-2 text-sm">{isDisputedShape(shape.iso2, shape.name) ? "Borders or status here are argued about. The map follows the Natural Earth data." : "A country with no quiz card yet."}</p>
                            )}
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}
const FLAGS_EXACT = (iso2: string) => FLAGS[iso2]?.exact ?? true;

function About({ onBack }: { onBack: () => void }) {
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-3 py-4">
            <button type="button" onClick={onBack} className="self-start text-sm font-semibold text-primary hover:underline">
                ← All levels
            </button>
            <h2 className="text-2xl font-extrabold">About the map</h2>
            <ul className="list-disc space-y-2 pl-6">
                <li>
                    <b>Shapes:</b> Natural Earth, Admin 0 Countries, scale 1:110 million. It is public domain. It reached this game as TopoJSON from the <i>world-atlas</i> package (ISC licence) and is decoded in the page by code in this project.
                </li>
                <li>
                    <b>Small details are missing.</b> At this scale tiny countries such as Malta, Singapore and the Maldives are not on the map, and coasts look rough. Orange dots help you tap small countries that are there.
                </li>
                <li>
                    <b>Flat map:</b> longitude and latitude go straight to left-right and up-down. That makes the grid easy to read, but places near the poles look too big. Greenland is much smaller than Africa in real life.
                </li>
                <li>
                    <b>Continents</b> follow the United Nations regions. Russia counts as Europe west of the Ural mountains (about 60° E) and Asia east of them. Turkey counts as Asia.
                </li>
                <li>
                    <b>Disputed places</b> (such as Western Sahara, Palestine, Kosovo, Northern Cyprus, Somaliland and Taiwan) are drawn the way Natural Earth draws them. They are never used in questions.
                </li>
                <li>
                    <b>Flags</b> with crests or fine details are simplified. Capitals, codes and continents were checked against Natural Earth places, the UN regions, ISO 3166 and the Wikipedia list of national capitals.
                </li>
                <li>
                    <b>Distances</b> use the haversine formula on a ball with radius 6,371 km. Real flights can be a little longer.
                </li>
            </ul>
        </div>
    );
}

export default function WorldExplorer() {
    const [progress, setProgress] = useState<Progress>({ stars: {}, sound: true });
    const [loaded, setLoaded] = useState(false);
    const [screen, setScreen] = useState<string>("hub"); // hub | explore | about | a level id
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Progress>;
                setProgress({ stars: saved.stars ?? {}, sound: saved.sound ?? true });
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

    const level = LEVELS.find((l) => l.id === screen);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                sound={progress.sound}
                onBack={() => setScreen("hub")}
                onSolved={(stars) => setProgress((p) => ({ ...p, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, stars) } }))}
                onNext={next ? () => setScreen(next.id) : null}
            />
        );
    }
    if (screen === "explore") return <Explore onBack={() => setScreen("hub")} />;
    if (screen === "about") return <About onBack={() => setScreen("hub")} />;

    const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🌍 World Explorer</h1>
                    <p className="text-muted-foreground">Drag and zoom the world map. Learn continents, countries, capitals, flags and how to fly around the globe.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <button
                        type="button"
                        aria-pressed={progress.sound}
                        aria-label={progress.sound ? "Sound is on. Tap to mute" : "Sound is off. Tap to turn on"}
                        onClick={() => {
                            const on = !progress.sound;
                            setProgress((p) => ({ ...p, sound: on }));
                            play("pop", on);
                        }}
                        className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg"
                    >
                        {progress.sound ? "🔊" : "🔇"}
                    </button>
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => setScreen("explore")} className="rounded-xl bg-[#f97316] px-5 py-2 font-bold text-white shadow">
                    🗺️ Explore the map
                </button>
                <button type="button" onClick={() => setScreen("about")} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-semibold">
                    About the map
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
                                const s = progress.stars[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setScreen(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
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
            <p className="text-xs text-muted-foreground">Map data: Natural Earth (public domain). Disputed places follow Natural Earth&apos;s default. {COUNTRIES.length} countries have fact cards.</p>
        </div>
    );
}
