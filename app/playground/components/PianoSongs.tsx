"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { fullName, pitchName } from "../piano-notes/notes";
import { COUNT_IN, LESSONS, judgePress, lessonRange, lessonUnlocked, newlyMissed, noteCount, songStars, timeline, type Item, type Lesson, type Status } from "../piano-notes/songs";
import { KEY_W, PianoKeyboard, keyLayout } from "./piano/PianoKeyboard";
import { PianoTabs } from "./piano/PianoTabs";
import { useProgress, useSound, type Progress } from "./piano/usePiano";

type Phase = "idle" | "listen" | "learn" | "along" | "result";
type Result = { perfect: number; good: number; missed: number; total: number; stars: number };

const FALL = 230; // height of the falling-notes area
const PX_PER_BEAT = 46;
const COMPUTER_KEYS = ["a", "s", "d", "f", "g", "h", "j", "k", "l", ";"];
const SLOW = 0.7;
const FINGERS = ["thumb", "pointer", "middle", "ring", "pinky"];
const COLOR: Record<Status, string> = { pending: "#60a5fa", perfect: "#4ade80", good: "#a3e635", missed: "#94a3b8" };

export default function PianoSongs() {
    const { progress, setProgress } = useProgress();
    const [lessonId, setLessonId] = useState<string | null>(null);
    const lesson = LESSONS.find((l) => l.id === lessonId) ?? null;

    if (lesson) {
        const index = LESSONS.indexOf(lesson);
        return <LessonPlayer key={lesson.id} lesson={lesson} progress={progress} setProgress={setProgress} onBack={() => setLessonId(null)} onNext={LESSONS[index + 1] ? () => setLessonId(LESSONS[index + 1].id) : undefined} />;
    }

    return (
        <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <h1 className="text-3xl font-bold">🎹 Piano Notes</h1>
                <button type="button" aria-pressed={progress.muted} onClick={() => setProgress((p) => ({ ...p, muted: !p.muted }))} className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    {progress.muted ? "🔇 Sound off" : "🔊 Sound on"}
                </button>
            </div>
            <PianoTabs current="songs" />
            <p className="mt-3 text-muted-foreground">A little course in {LESSONS.length} lessons. Each one teaches a basic piano technique with a short song. Listen first, learn it at your own speed, then play along in time. Earn a star in a lesson to open the next one.</p>
            <ol className="mt-5 space-y-2">
                {LESSONS.map((l, i) => {
                    const open = lessonUnlocked(i, progress.songStars);
                    const s = progress.songStars[l.id] ?? 0;
                    return (
                        <li key={l.id} className={`card-pop flex flex-wrap items-center gap-3 p-3 ${open ? "" : "opacity-60"}`}>
                            <span aria-hidden="true" className="text-3xl">
                                {l.icon}
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="font-bold">
                                    {i + 1}. {l.title}
                                </p>
                                <p className="text-sm text-muted-foreground">{l.technique}</p>
                                <p className="text-sm" aria-label={`${s} of 3 stars`}>
                                    {"⭐".repeat(s)}
                                    {"☆".repeat(3 - s)}
                                </p>
                            </div>
                            <button type="button" disabled={!open} onClick={() => setLessonId(l.id)} className="btn-chunky btn-chunky-primary !py-1.5 disabled:opacity-50">
                                {open ? "▶ Start" : "🔒 Locked"}
                            </button>
                        </li>
                    );
                })}
            </ol>
            <p className="mt-4 text-xs text-muted-foreground">Progress is saved in this browser.</p>
        </div>
    );
}

function LessonPlayer({ lesson, progress, setProgress, onBack, onNext }: { lesson: Lesson; progress: Progress; setProgress: (f: (p: Progress) => Progress) => void; onBack: () => void; onNext?: () => void }) {
    const { play, click } = useSound(progress.muted);
    const { items, total } = useMemo(() => timeline(lesson), [lesson]);
    const [lo, hi] = lessonRange(lesson);
    const layout = useMemo(() => keyLayout(lo, hi), [lo, hi]);
    const notes = noteCount(items);
    const stars = progress.songStars[lesson.id] ?? 0;

    const [phase, setPhase] = useState<Phase>("idle");
    const [slow, setSlow] = useState(false);
    const [metronome, setMetronome] = useState(true);
    const [now, setNow] = useState(0);
    const [status, setStatus] = useState<Status[]>(() => items.map(() => "pending"));
    const [cursor, setCursor] = useState(0);
    const [learnDone, setLearnDone] = useState(false);
    const [wrong, setWrong] = useState<number | null>(null);
    const [flash, setFlash] = useState<{ text: string; color: string } | null>(null);
    const [result, setResult] = useState<Result | null>(null);
    const statusRef = useRef<Status[]>(status);
    const nowRef = useRef(0);
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
    const playedRef = useRef(new Set<number>());

    useEffect(() => {
        const pending = timers.current;
        return () => pending.forEach(clearTimeout);
    }, []);

    const commit = (next: Status[]) => {
        statusRef.current = next;
        setStatus(next);
    };
    const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
    const giveStar = (n: number) => setProgress((p) => ({ ...p, songStars: { ...p.songStars, [lesson.id]: Math.max(p.songStars[lesson.id] ?? 0, n) } }));
    const firstNote = () => items.findIndex((i) => i.note !== null);

    function finish() {
        if (phase === "listen") return setPhase("idle");
        const st = statusRef.current;
        const perfect = st.filter((s) => s === "perfect").length;
        const good = st.filter((s) => s === "good").length;
        const r = { perfect, good, missed: notes - perfect - good, total: notes, stars: songStars(perfect + good, notes) };
        setResult(r);
        giveStar(r.stars);
        setPhase("result");
    }

    // ---------- the clock for "listen" and "play along" ----------
    const onFrame = useEffectEvent((nowB: number, beat: number, firstOfBeat: boolean) => {
        nowRef.current = nowB;
        setNow(nowB);
        if (firstOfBeat && metronome && beat < total) click(((beat % 4) + 4) % 4 === 0);
        if (phase === "listen") {
            const next = statusRef.current.slice();
            let changed = false;
            for (const it of items) {
                if (it.note !== null && !playedRef.current.has(it.index) && nowB >= it.start) {
                    playedRef.current.add(it.index);
                    play(it.note);
                    next[it.index] = "perfect";
                    changed = true;
                }
            }
            if (changed) commit(next);
        } else {
            const missed = newlyMissed(items, statusRef.current, nowB);
            if (missed.length) {
                const next = statusRef.current.slice();
                missed.forEach((i) => (next[i] = "missed"));
                commit(next);
            }
        }
        if (nowB > total + 0.6) finish();
    });

    useEffect(() => {
        if (phase !== "listen" && phase !== "along") return;
        const beatMs = 60000 / (lesson.bpm * (slow ? SLOW : 1));
        const t0 = performance.now() + COUNT_IN * beatMs;
        let lastBeat = -COUNT_IN - 1;
        let raf = 0;
        const loop = () => {
            const nowB = (performance.now() - t0) / beatMs;
            const beat = Math.floor(nowB);
            const first = beat > lastBeat;
            lastBeat = Math.max(lastBeat, beat);
            onFrame(nowB, beat, first);
            raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
    }, [phase, slow, lesson.bpm]);

    function begin(mode: "listen" | "along") {
        playedRef.current = new Set();
        commit(items.map(() => "pending"));
        nowRef.current = -COUNT_IN;
        setNow(-COUNT_IN);
        setResult(null);
        setFlash(null);
        setPhase(mode);
    }

    function startLearn() {
        setPhase("learn");
        setLearnDone(false);
        setCursor(firstNote());
        setResult(null);
        setFlash(null);
        commit(items.map(() => "pending"));
    }

    // ---------- pressing a key ----------
    function press(m: number) {
        play(m);
        if (phase === "learn" && !learnDone) {
            const target = items[cursor];
            if (m !== target.note) {
                setWrong(m);
                later(() => setWrong(null), 450);
                return;
            }
            const done = statusRef.current.slice();
            done[cursor] = "perfect";
            commit(done);
            const next = items.findIndex((it) => it.index > cursor && it.note !== null);
            if (next < 0) {
                setLearnDone(true);
                giveStar(1);
            } else setCursor(next);
        } else if (phase === "along") {
            const r = judgePress(items, statusRef.current, m, nowRef.current);
            if (!r) {
                setWrong(m);
                later(() => setWrong(null), 300);
                return;
            }
            const next = statusRef.current.slice();
            next[r.index] = r.grade;
            commit(next);
            setFlash(r.grade === "perfect" ? { text: "Perfect!", color: "#16a34a" } : { text: "Good!", color: "#65a30d" });
            later(() => setFlash(null), 500);
        }
    }

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const i = COMPUTER_KEYS.indexOf(e.key.toLowerCase());
        if (i >= 0 && i < layout.whites.length) press(layout.whites[i]);
    });
    useEffect(() => {
        const h = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", h);
        return () => window.removeEventListener("keydown", h);
    }, []);

    // ---------- what to show ----------
    const running = phase === "listen" || phase === "along";
    const upcoming = running ? items.find((it) => it.note !== null && status[it.index] === "pending" && it.start - now < 1 && it.start + 0.5 > now) : undefined;
    const sounding = phase === "listen" ? items.find((it) => it.note !== null && now >= it.start && now < it.start + Math.min(it.beats, 1.5)) : undefined;
    const lit = phase === "learn" && !learnDone ? items[cursor].note : phase === "listen" ? sounding?.note : upcoming?.note;
    const fingerMap: Record<number, number> = {};
    if (!running) for (const it of items) if (it.note !== null && it.finger) fingerMap[it.note] = it.finger;
    const letters: Record<number, string> = {};
    layout.whites.forEach((m, i) => i < COMPUTER_KEYS.length && (letters[m] = COMPUTER_KEYS[i]));
    const speed = slow ? "🐢 Slow" : "Normal speed";

    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3 px-3 py-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="text-base font-semibold text-primary hover:underline">
                    ← Songs
                </button>
                <h1 className="text-xl font-bold">
                    {lesson.icon} {lesson.title}
                </h1>
                <span className="ml-auto font-semibold" aria-label={`${stars} of 3 stars`}>
                    {"⭐".repeat(stars)}
                    {"☆".repeat(3 - stars)}
                </span>
            </div>

            <section className="card-pop p-4">
                <p className="text-sm font-bold text-primary">🎓 You will learn: {lesson.technique}</p>
                <p className="mt-1">{lesson.intro}</p>
                <p className="mt-2 rounded-xl bg-muted px-3 py-2 text-sm">🖐 {lesson.hands}</p>
                <p className="mt-2 text-xs text-muted-foreground">Fingers: {FINGERS.map((f, i) => `${i + 1} ${f}`).join(" · ")}</p>
            </section>

            <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={phase === "along"} onClick={() => (running ? setPhase("idle") : begin("listen"))} className="btn-chunky btn-chunky-sunny !py-1.5">
                    {phase === "listen" ? "⏹ Stop" : "👂 Listen"}
                </button>
                <button type="button" onClick={startLearn} className="btn-chunky btn-chunky-primary !py-1.5">
                    🐢 Learn it
                </button>
                <button type="button" onClick={() => (phase === "along" ? setPhase("idle") : begin("along"))} className="btn-chunky btn-chunky-primary !py-1.5">
                    {phase === "along" ? "⏹ Stop" : "🎵 Play along"}
                </button>
                <span className="mx-1 hidden h-6 border-l-2 border-border sm:block" />
                <button type="button" aria-pressed={slow} disabled={running} onClick={() => setSlow((s) => !s)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-50">
                    {speed}
                </button>
                <button type="button" aria-pressed={metronome} onClick={() => setMetronome((m) => !m)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    🥁 Beat {metronome ? "on" : "off"}
                </button>
                <button type="button" aria-pressed={progress.muted} onClick={() => setProgress((p) => ({ ...p, muted: !p.muted }))} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    {progress.muted ? "🔇" : "🔊"}
                </button>
            </div>

            {phase === "idle" && <p className="rounded-xl bg-muted px-3 py-2 text-sm">👉 Start with <strong>Listen</strong>. Then <strong>Learn it</strong> (the song waits for you). Then <strong>Play along</strong> in time.</p>}
            {phase === "learn" && !learnDone && (
                <p className="rounded-xl bg-sunny/30 px-3 py-2 font-semibold" aria-live="polite">
                    Press <strong>{pitchName(items[cursor].note!)}</strong> with finger <strong>{items[cursor].finger}</strong> ({FINGERS[(items[cursor].finger ?? 1) - 1]}).
                    {wrong !== null && <span className="ml-2 text-coral">Not that one. Look for the yellow key!</span>}
                </p>
            )}
            {phase === "learn" && learnDone && (
                <p className="rounded-xl bg-mint/30 px-3 py-2 font-semibold" role="status">
                    🎉 You played the whole song! Now try <strong>Play along</strong> to play it in time.
                </p>
            )}

            <SongStrip items={items} status={status} cursor={phase === "learn" && !learnDone ? cursor : -1} />

            <div className="relative">
                <PianoKeyboard lo={lo} hi={hi} lit={lit ?? undefined} wrong={wrong ?? undefined} onPress={press} keyLetters={letters} fingers={fingerMap} fall={running ? FALL : 0}>
                    {running && <FallingNotes items={items} status={status} now={now} layout={layout} />}
                </PianoKeyboard>
                {phase === "along" && flash && (
                    <p className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 text-3xl font-extrabold" style={{ color: flash.color }}>
                        {flash.text}
                    </p>
                )}
            </div>
            <p className="text-center text-xs text-muted-foreground">Tap the keys, or use your computer keyboard: {layout.whites.slice(0, COMPUTER_KEYS.length).map((m, i) => `${COMPUTER_KEYS[i].toUpperCase()} = ${pitchName(m)}`).join(", ")}.</p>

            {phase === "result" && result && (
                <section className="card-pop p-4 text-center" role="status">
                    <p aria-hidden="true" className="text-5xl">
                        {result.stars === 3 ? "🏆" : result.stars > 0 ? "🎉" : "💪"}
                    </p>
                    <h2 className="mt-1 text-2xl font-bold">{result.stars > 0 ? "Nice playing!" : "Good try!"}</h2>
                    <p className="text-xl" aria-label={`${result.stars} of 3 stars`}>
                        {"⭐".repeat(result.stars)}
                        {"☆".repeat(3 - result.stars)}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                        {result.perfect} perfect · {result.good} good · {result.missed} missed (of {result.total})
                    </p>
                    {result.stars === 0 && <p className="mt-1 text-sm text-muted-foreground">Try 🐢 Slow, or practise with “Learn it” first. You need about half the notes for a star.</p>}
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <button type="button" onClick={() => begin("along")} className="btn-chunky btn-chunky-primary !py-1.5">
                            🔁 Again
                        </button>
                        {result.stars < 2 && !slow && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSlow(true);
                                    begin("along");
                                }}
                                className="btn-chunky btn-chunky-sunny !py-1.5"
                            >
                                🐢 Slower
                            </button>
                        )}
                        {result.stars > 0 && onNext && (
                            <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary !py-1.5">
                                Next lesson →
                            </button>
                        )}
                    </div>
                </section>
            )}
        </div>
    );
}

/** The song as a row of chips: finger number, note, and the words. */
function SongStrip({ items, status, cursor }: { items: Item[]; status: Status[]; cursor: number }) {
    return (
        <ol className="flex flex-wrap gap-y-2" aria-label="The song">
            {items.map((it) => {
                const done = status[it.index] === "perfect" || status[it.index] === "good";
                const rest = it.note === null;
                return (
                    <li key={it.index} className={`flex flex-col items-center px-0.5 ${it.start % 4 === 0 ? "ml-2 border-l-2 border-border pl-1.5" : ""}`} style={{ minWidth: `${Math.max(1, it.beats) * 2.4}rem` }}>
                        <span
                            className={`flex h-10 w-full flex-col items-center justify-center rounded-xl border-2 text-sm font-bold leading-tight ${it.index === cursor ? "border-sunny bg-sunny/40" : done ? "border-mint bg-mint/30" : rest ? "border-dashed border-border text-muted-foreground" : "border-border bg-card"}`}
                            title={rest ? `Rest for ${it.beats} beat${it.beats > 1 ? "s" : ""}` : `${fullName(it.note!)} for ${it.beats} beat${it.beats > 1 ? "s" : ""}`}
                        >
                            {rest ? (
                                "🤫"
                            ) : (
                                <>
                                    <span>{pitchName(it.note!)}</span>
                                    <span className="text-[10px] font-semibold text-primary">finger {it.finger}</span>
                                </>
                            )}
                        </span>
                        <span className="h-4 text-xs text-muted-foreground">{it.lyric ?? ""}</span>
                    </li>
                );
            })}
        </ol>
    );
}

/** Notes falling towards the keys. A note's bottom edge reaches its key at the moment you should play it. */
function FallingNotes({ items, status, now, layout }: { items: Item[]; status: Status[]; now: number; layout: ReturnType<typeof keyLayout> }) {
    const count = now < 0 ? Math.min(COUNT_IN, Math.floor(now) + COUNT_IN + 1) : 0;
    return (
        <g>
            <clipPath id="fall-clip">
                <rect x="0" y="0" width={layout.width} height={FALL} />
            </clipPath>
            <rect x="0" y="0" width={layout.width} height={FALL} fill="#0f172a" rx="8" />
            {layout.whites.map((m, i) => (
                <line key={m} x1={i * KEY_W} x2={i * KEY_W} y1="0" y2={FALL} stroke="#1e293b" strokeWidth="1" />
            ))}
            <g clipPath="url(#fall-clip)">
                {items.map((it) => {
                    if (it.note === null) return null;
                    const bottom = FALL - (it.start - now) * PX_PER_BEAT;
                    const height = it.beats * PX_PER_BEAT - 4;
                    if (bottom < 0 || bottom - height > FALL) return null;
                    const x = layout.x(it.note) + 3;
                    const s = status[it.index];
                    return (
                        <g key={it.index} opacity={s === "missed" ? 0.35 : 1}>
                            <rect x={x} y={bottom - height} width={KEY_W - 6} height={height} rx="7" fill={COLOR[s]} />
                            <text x={x + (KEY_W - 6) / 2} y={bottom - 8} textAnchor="middle" fontSize="15" fontWeight="800" fill="#0f172a">
                                {it.finger}
                            </text>
                        </g>
                    );
                })}
            </g>
            <line x1="0" x2={layout.width} y1={FALL - 1} y2={FALL - 1} stroke="#fbbf24" strokeWidth="2" />
            {count > 0 && (
                <text x={layout.width / 2} y={FALL / 2 + 22} textAnchor="middle" fontSize="64" fontWeight="800" fill="#fbbf24">
                    {count}
                </text>
            )}
        </g>
    );
}
