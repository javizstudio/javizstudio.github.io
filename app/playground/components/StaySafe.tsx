"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ACTIVITIES, WORLDS, type Activity } from "../stay-safe/activities";
import { COUNTRIES, countryById, type CountryId } from "../stay-safe/countries";
import { attempt, isSolved, needed, startState, starsFor, type Move, type Result, type State } from "../stay-safe/engine";
import { GROWN_UP_NOTES, SOURCES } from "../stay-safe/notes";
import type { Verdict } from "../stay-safe/road";
import { alarm, chime, setMuted } from "../stay-safe/sound";
import { CircleView } from "./safe/CircleView";
import { CrossGame } from "./safe/CrossGame";
import { FireScene } from "./safe/FireScene";
import { Pip } from "./safe/Guide";
import { HazardScene } from "./safe/HazardScene";
import { PhoneGame } from "./safe/PhoneGame";
import { ChooseView, OrderView, SortView } from "./safe/Views";

type Progress = { stars: Record<string, number>; country: CountryId; sound: boolean; voice: boolean };
const SAVE_KEY = "stay-safe-v1";
const FRESH: Progress = { stars: {}, country: "uk", sound: true, voice: false };

// Uses the browser's built-in voice. No network or key needed.
function speak(text: string, lang: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
}
const noopSubscribe = () => () => {};

function useCanSpeak(): boolean {
    return useSyncExternalStore(
        noopSubscribe,
        () => "speechSynthesis" in window,
        () => false
    );
}

/** The question or task that is on screen right now */
function currentPrompt(a: Activity, state: State): string {
    const b = a.body;
    if (b.kind === "choose") return b.rounds[Math.min(state.done.length, b.rounds.length - 1)].prompt;
    if (b.kind === "phone-call") return state.done.length === 0 ? b.prompt : b.rounds[Math.min(state.done.length - 1, b.rounds.length - 1)].prompt;
    return b.prompt;
}

function Play({ activity, progress, onBack, onNext, onStars, hasNext }: { activity: Activity; progress: Progress; onBack: () => void; onNext: () => void; onStars: (stars: number) => void; hasNext: boolean }) {
    const country = countryById(progress.country);
    const canSpeak = useCanSpeak();
    const lang = country.side === "left" ? "en-GB" : "en-US";
    const [state, setState] = useState<State>(startState());
    const [mistakes, setMistakes] = useState(0);
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
    const [wrongId, setWrongId] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const b = activity.body;
    const ctx = { country };
    const solved = isSolved(activity, state, ctx);
    const total = needed(activity, ctx);

    const say = (t: string) => {
        if (progress.voice && canSpeak) speak(t, lang);
    };

    // read the question aloud when it changes (only if the voice is on)
    const prompt = currentPrompt(activity, state);
    useEffect(() => {
        if (progress.voice && canSpeak && !solved) speak(prompt, lang);
    }, [prompt, progress.voice, canSpeak, solved, lang]);

    const onMove = (move: Move, verdict?: Verdict): Result => {
        const r = attempt(activity, state, move, { country, verdict });
        setMessage({ ok: r.ok, text: r.why });
        setWrongId(r.ok ? null : move.id);
        if (r.ok) {
            setState(r.state);
            if (isSolved(activity, r.state, ctx)) {
                onStars(starsFor(mistakes));
                chime("star");
            } else chime("good");
        } else {
            setMistakes((m) => m + 1);
            chime("soft");
        }
        say(r.why);
        return r;
    };

    const restart = () => {
        setState(startState());
        setMistakes(0);
        setMessage(null);
        setWrongId(null);
        setBusy(false);
    };

    const showDone = solved && !busy;
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← Map
                </button>
                <span className="ml-auto text-sm font-bold text-muted-foreground">
                    {Math.min(state.done.length, total)} / {total}
                </span>
            </div>
            <h1 className="text-2xl font-extrabold">
                <span aria-hidden>{activity.icon} </span>
                {activity.title}
            </h1>
            <div className="flex items-start gap-3">
                <Pip className="size-20 shrink-0" mood={showDone ? "cheer" : message && !message.ok ? "think" : "happy"} />
                <div className="relative flex-1 rounded-2xl border-2 border-border bg-card p-3">
                    <p className="font-semibold">{state.done.length === 0 && !message ? activity.intro : message ? message.text : activity.intro}</p>
                    {canSpeak && (
                        <button type="button" onClick={() => speak(`${prompt}`, lang)} className="mt-2 rounded-full border-2 border-border px-3 py-1 text-sm font-bold hover:bg-accent" aria-label="Read the question aloud">
                            🔈 Read to me
                        </button>
                    )}
                    {activity.alarm && (
                        <button type="button" onClick={() => alarm()} className="ml-2 mt-2 rounded-full border-2 border-border px-3 py-1 text-sm font-bold hover:bg-accent" aria-label="Hear a short alarm beep">
                            🔔 Hear the alarm
                        </button>
                    )}
                </div>
            </div>
            <p aria-live="polite" className={`min-h-6 rounded-xl px-3 py-2 text-center font-bold ${message ? (message.ok ? "bg-[#f0fdf4] text-[#14532d]" : "bg-[#fffbeb] text-[#78350f]") : "sr-only"}`}>
                {message ? (message.ok ? "✓ " : "Let's think. ") + message.text : ""}
            </p>

            {!showDone && (
                <section className="flex flex-col gap-3" aria-label="Activity">
                    <h2 className="text-xl font-extrabold">{prompt}</h2>
                    {b.kind === "choose" && (
                        <>
                            {b.scene === "fire" && <FireScene stage={Math.min(state.done.length, 3)} />}
                            <ChooseView round={b.rounds[Math.min(state.done.length, b.rounds.length - 1)]} seed={activity.id} wrongId={wrongId} onPick={(id) => onMove({ id })} />
                        </>
                    )}
                    {b.kind === "hazards" && (
                        <>
                            <HazardScene scene={b.scene} spots={b.spots} found={state.done} wrong={wrongId} onTap={(id) => onMove({ id })} />
                            <p className="text-center font-bold">
                                Found {state.done.length} of {total}
                            </p>
                        </>
                    )}
                    {b.kind === "sort" && <SortView items={b.items} done={state.done} left={b.left} right={b.right} seed={activity.id} onSide={(id, side) => onMove({ id, side })} />}
                    {b.kind === "order" && <OrderView steps={b.steps} done={state.done} seed={activity.id} wrongId={wrongId} onPick={(id) => onMove({ id })} />}
                    {b.kind === "circle" && <CircleView items={b.items} placed={state.done} wrong={wrongId} onTry={(id) => onMove({ id, side: "in" })} />}
                    {b.kind === "cross" && <CrossGame mode={b.mode} country={country} state={state} onMove={onMove} onBusy={setBusy} />}
                    {(b.kind === "phone-dial" || b.kind === "phone-call") && <PhoneGame body={b} country={country} state={state} onMove={onMove} activityId={activity.id} />}
                </section>
            )}

            {showDone && (
                <section className="card-pop flex flex-col items-center gap-3 p-6 text-center" aria-label="Well done">
                    <Pip className="size-24" mood="cheer" />
                    <p className="text-3xl" aria-label={`${starsFor(mistakes)} of 3 stars`}>
                        {"⭐".repeat(starsFor(mistakes))}
                        <span className="opacity-30">{"⭐".repeat(3 - starsFor(mistakes))}</span>
                    </p>
                    <p className="text-xl font-extrabold">Well done!</p>
                    <p className="max-w-md font-semibold">Remember: {activity.learned}</p>
                    <div className="flex flex-wrap justify-center gap-3">
                        {hasNext && (
                            <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        )}
                        <button type="button" onClick={restart} className="btn-chunky">
                            Play again
                        </button>
                        <button type="button" onClick={onBack} className="btn-chunky">
                            Back to the map
                        </button>
                    </div>
                </section>
            )}
        </div>
    );
}

export default function StaySafe() {
    const [progress, setProgress] = useState<Progress>(FRESH);
    const [loaded, setLoaded] = useState(false);
    const [activityId, setActivityId] = useState<string | null>(null);
    const [notes, setNotes] = useState(false);
    const canSpeak = useCanSpeak();

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Progress>;
                setProgress({
                    stars: saved.stars && typeof saved.stars === "object" ? saved.stars : {},
                    country: COUNTRIES.some((c) => c.id === saved.country) ? (saved.country as CountryId) : "uk",
                    sound: saved.sound !== false,
                    voice: saved.voice === true,
                });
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
    useEffect(() => {
        setMuted(!progress.sound);
    }, [progress.sound]);

    const activity = ACTIVITIES.find((a) => a.id === activityId);
    if (activity) {
        const next = ACTIVITIES[ACTIVITIES.indexOf(activity) + 1];
        return (
            <Play
                key={activity.id}
                activity={activity}
                progress={progress}
                hasNext={!!next}
                onBack={() => setActivityId(null)}
                onNext={() => setActivityId(next ? next.id : null)}
                onStars={(stars) => setProgress((p) => ({ ...p, stars: { ...p.stars, [activity.id]: Math.max(p.stars[activity.id] ?? 0, stars) } }))}
            />
        );
    }
    const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    const country = countryById(progress.country);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <Pip className="size-20" />
                <div className="min-w-0 flex-1">
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🛟 Stay Safe</h1>
                    <p className="text-muted-foreground">Join Pip the owl. Learn to stay safe on the road, at home, online and more.</p>
                </div>
                <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {ACTIVITIES.length * 3}
                </p>
            </header>

            <section className="card-pop flex flex-wrap items-center gap-3 p-4" aria-label="Settings">
                <label className="flex flex-wrap items-center gap-2 font-bold">
                    Where do you live?
                    <select value={progress.country} onChange={(e) => setProgress((p) => ({ ...p, country: e.target.value as CountryId }))} className="min-h-11 rounded-xl border-2 border-border bg-card px-3 py-2 font-semibold">
                        {COUNTRIES.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.flag} {c.name}
                            </option>
                        ))}
                    </select>
                </label>
                <p className="text-sm text-muted-foreground">
                    Cars drive on the <b>{country.side}</b>. Emergency number: <b>{country.numbers.map((n) => n.digits).join(" or ")}</b>
                </p>
                <div className="ml-auto flex gap-2">
                    <button type="button" aria-pressed={progress.sound} onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} className="min-h-11 rounded-xl border-2 border-border bg-card px-3 font-bold hover:bg-accent">
                        {progress.sound ? "🔊 Sound on" : "🔇 Sound off"}
                    </button>
                    {canSpeak && (
                        <button type="button" aria-pressed={progress.voice} onClick={() => setProgress((p) => ({ ...p, voice: !p.voice }))} className="min-h-11 rounded-xl border-2 border-border bg-card px-3 font-bold hover:bg-accent">
                            {progress.voice ? "🗣️ Voice on" : "🤐 Voice off"}
                        </button>
                    )}
                </div>
            </section>

            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.id} className="card-pop p-4" style={{ borderColor: w.colour }}>
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {ACTIVITIES.filter((a) => a.world === wi).map((a) => {
                                const s = progress.stars[a.id] ?? 0;
                                return (
                                    <button key={a.id} type="button" onClick={() => setActivityId(a.id)} className="flex min-h-12 items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span aria-hidden>{a.icon}</span>
                                        <span className="flex-1">{a.title}</span>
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

            <section className="card-pop p-4">
                <button type="button" aria-expanded={notes} onClick={() => setNotes((n) => !n)} className="text-lg font-extrabold">
                    👪 A note for grown-ups {notes ? "▲" : "▼"}
                </button>
                {notes && (
                    <div className="mt-3 flex flex-col gap-2 text-sm">
                        {GROWN_UP_NOTES.map((n) => (
                            <p key={n}>{n}</p>
                        ))}
                        <p className="font-bold">Where the advice comes from:</p>
                        <ul className="list-disc pl-5">
                            {SOURCES.map((s) => (
                                <li key={s.url}>
                                    <a href={s.url} target="_blank" rel="noreferrer" className="text-primary underline">
                                        {s.label}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </section>
        </div>
    );
}
