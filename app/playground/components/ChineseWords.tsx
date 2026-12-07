"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
    SET_SIZE,
    TIERS,
    TONE_COLOURS,
    buildSession,
    dueWords,
    grade,
    isLearned,
    learnedCount,
    needsApostrophe,
    newWords,
    requeue,
    setWords,
    setsOf,
    shuffle,
    rng,
    syllables,
    tierWords,
    toneOf,
    type Mode,
    type Progress,
    type Question,
    type Tier,
} from "../chinese-words/engine";
import { WORDS, type Word } from "../chinese-words/words";
import StrokeOrder from "./StrokeOrder";

const SAVE_KEY = "chinese-words-v1";
type Saved = { progress: Progress; tier: Tier; mode: Mode; pinyin: boolean };
type Session = { title: string; queue: Question[]; at: number; right: number; wrong: string[]; seen: number };

const noopSubscribe = () => () => {};
const MODES: { id: Mode; icon: string; label: string; hint: string }[] = [
    { id: "flip", icon: "🃏", label: "Flip", hint: "See the word, think, flip, be honest" },
    { id: "quiz", icon: "🎯", label: "Quiz", hint: "Pick the meaning, the word, or what you heard" },
    { id: "listen", icon: "👂", label: "Listen", hint: "Hear it, pick the word" },
];
const TIER_NAMES: Record<Tier, string> = { 30: "First steps", 100: "Getting by", 300: "Everyday talk", 1000: "Real conversations" };
const QUIZ_SIZE = 20;
/** The time, read only in event handlers and effects (never while rendering) */
const clock = () => Date.now();

// Uses the browser's built-in voice; no network or API key needed
function speak(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = 0.8;
    window.speechSynthesis.speak(u);
}

/** Pinyin with each syllable coloured by its tone */
function Pinyin({ text, className = "" }: { text: string; className?: string }) {
    return (
        <span className={className}>
            {syllables(text).map((s, i) => (
                <span key={i} style={{ color: TONE_COLOURS[toneOf(s)] }}>
                    {needsApostrophe(s, i) ? "'" : ""}
                    {s}
                </span>
            ))}
        </span>
    );
}

function Bar({ value, max }: { value: number; max: number }) {
    return (
        <span className="block h-2.5 rounded-full bg-accent overflow-hidden" aria-hidden="true">
            <span className="block h-full rounded-full bg-primary transition-all" style={{ width: `${(100 * value) / Math.max(1, max)}%` }} />
        </span>
    );
}

export default function ChineseWords() {
    const [progress, setProgress] = useState<Progress>({});
    const [tier, setTier] = useState<Tier>(30);
    const [mode, setMode] = useState<Mode>("flip");
    const [pinyin, setPinyin] = useState(true);
    const [loaded, setLoaded] = useState(false);
    const [now, setNow] = useState(0);
    const [session, setSession] = useState<Session | null>(null);
    const [flipped, setFlipped] = useState(false);
    const [picked, setPicked] = useState<string | null>(null);
    const [writing, setWriting] = useState(false);
    const [list, setList] = useState(false);
    const [search, setSearch] = useState("");
    const canSpeak = useSyncExternalStore(
        noopSubscribe,
        () => "speechSynthesis" in window,
        () => false, // server render: hide sound until the browser confirms support
    );

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Saved> | null;
                if (s?.progress) setProgress(s.progress);
                if (s?.tier && (TIERS as readonly number[]).includes(s.tier)) setTier(s.tier);
                if (s?.mode && MODES.some((m) => m.id === s.mode)) setMode(s.mode);
                if (typeof s?.pinyin === "boolean") setPinyin(s.pinyin);
            } catch {
                /* ignore a broken save */
            }
            setNow(clock());
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify({ progress, tier, mode, pinyin } satisfies Saved));
    }, [loaded, progress, tier, mode, pinyin]);

    const words = tierWords(tier);
    const due = now ? dueWords(progress, words, now) : [];
    const fresh = newWords(progress, words);
    const learned = learnedCount(progress, words);

    function start(title: string, chosen: Word[]) {
        if (!chosen.length) return;
        const seed = clock();
        setSession({ title, queue: buildSession(chosen, mode, words, seed, canSpeak), at: 0, right: 0, wrong: [], seen: chosen.length });
        setFlipped(false);
        setPicked(null);
        setNow(clock());
    }
    function quizTier() {
        // words you have met come first, so the quiz checks what you studied; then new ones fill it up
        const rand = rng(clock());
        const met = shuffle(words.filter((w) => progress[w.hanzi]), rand);
        const rest = shuffle(words.filter((w) => !progress[w.hanzi]), rand);
        start(`Quiz: top ${tier}`, [...met, ...rest].slice(0, QUIZ_SIZE));
    }

    /** Record an answer and move on. A miss comes back a few cards later. */
    function answer(correct: boolean) {
        if (!session) return;
        const q = session.queue[session.at];
        const t = clock();
        setNow(t);
        setProgress((p) => grade(p, q.word.hanzi, correct, t));
        const firstTry = !session.wrong.includes(q.word.hanzi);
        setSession({
            ...session,
            queue: correct ? session.queue : requeue(session.queue, session.at, { ...q, options: shuffle(q.options, rng(t)) }),
            at: session.at + 1,
            right: session.right + (correct && firstTry ? 1 : 0),
            wrong: correct || !firstTry ? session.wrong : [...session.wrong, q.word.hanzi],
        });
        setFlipped(false);
        setPicked(null);
    }
    function pick(o: Word) {
        if (!session || picked) return;
        const q = session.queue[session.at];
        setPicked(o.hanzi);
        if (q.kind === "meaning" || o.hanzi === q.word.hanzi) speak(q.word.hanzi);
    }

    // ---------- a study session ----------
    if (session) {
        const done = session.at >= session.queue.length;
        if (done) {
            const pct = session.right / session.seen;
            const stars = pct === 1 ? 3 : pct >= 0.7 ? 2 : 1;
            const missed = session.wrong.map((h) => WORDS.find((w) => w.hanzi === h)!);
            return (
                <div className="flex-1 px-4 sm:px-6 py-12">
                    <div className="max-w-xl mx-auto text-center">
                        <p aria-hidden="true" className="text-6xl mb-4 animate-float">{"⭐".repeat(stars)}</p>
                        <h1 className="text-4xl font-bold mb-2">{stars === 3 ? "Perfect!" : stars === 2 ? "Great job!" : "Good try!"}</h1>
                        <p className="text-xl text-muted-foreground mb-2">
                            You got <strong className="text-foreground">{session.right}</strong> of {session.seen} right the first time.
                        </p>
                        <p className="text-muted-foreground mb-8">
                            Top {tier}: <strong className="text-foreground">{learned}</strong> of {tier} words learned.
                        </p>
                        {missed.length > 0 && (
                            <div className="card-pop p-5 mb-8 text-left">
                                <h2 className="text-xl font-bold mb-3">These come back soon:</h2>
                                <ul className="flex flex-wrap gap-2">
                                    {missed.map((w) => (
                                        <li key={w.hanzi} className="rounded-full bg-accent px-4 py-1.5 text-base">
                                            <span lang="zh-CN" className="font-bold">{w.hanzi}</span> <Pinyin text={w.pinyin} /> · {w.en}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        <div className="flex flex-col sm:flex-row gap-4 justify-center">
                            {missed.length > 0 && (
                                <button type="button" onClick={() => start("Missed words", missed)} className="btn-chunky btn-chunky-sunny">
                                    🔁 Practise missed words
                                </button>
                            )}
                            <button type="button" onClick={() => setSession(null)} className="btn-chunky btn-chunky-primary">
                                🗂 Back to the words
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        const q = session.queue[session.at];
        const w = q.word;
        const right = picked === w.hanzi;
        const showPinyin = pinyin || flipped || picked !== null;
        return (
            <div className="flex-1 px-4 sm:px-6 py-8">
                <div className="max-w-xl mx-auto">
                    <div className="flex items-center gap-3 mb-3">
                        <button type="button" onClick={() => setSession(null)} className="rounded-full border-2 border-border bg-card px-4 py-1.5 font-semibold hover:bg-accent">
                            ← Stop
                        </button>
                        <span className="font-bold truncate">{session.title}</span>
                        <span className="ml-auto text-sm text-muted-foreground">
                            {session.at + 1} / {session.queue.length}
                        </span>
                    </div>
                    <Bar value={session.at} max={session.queue.length} />

                    <div className="card-pop mt-5 p-6 sm:p-8 text-center min-h-80 flex flex-col items-center justify-center gap-3">
                        {q.kind === "listen" ? (
                            <>
                                <p className="text-muted-foreground">Which word did you hear?</p>
                                <button type="button" onClick={() => speak(w.hanzi)} className="btn-chunky btn-chunky-primary text-2xl" autoFocus>
                                    🔊 Play again
                                </button>
                                {picked && (
                                    <p lang="zh-CN" className="text-5xl font-bold mt-2">
                                        {w.hanzi}
                                    </p>
                                )}
                            </>
                        ) : q.kind === "hanzi" && !picked ? (
                            <>
                                <p className="text-muted-foreground">Which word means…</p>
                                <p className="text-3xl font-bold">{w.en}</p>
                            </>
                        ) : (
                            <>
                                <p lang="zh-CN" className="text-7xl sm:text-8xl font-bold leading-tight">
                                    {w.hanzi}
                                </p>
                                <p className={`text-2xl font-semibold ${showPinyin ? "" : "invisible"}`} aria-hidden={!showPinyin}>
                                    <Pinyin text={w.pinyin} />
                                </p>
                            </>
                        )}
                        {(flipped || picked) && q.kind !== "hanzi" && <p className="text-xl">{w.en}</p>}
                        {q.kind === "hanzi" && picked && (
                            <p className="text-xl">
                                <Pinyin text={w.pinyin} /> · {w.en}
                            </p>
                        )}
                        {canSpeak && q.kind !== "listen" && (q.kind !== "hanzi" || picked) && (
                            <button type="button" onClick={() => speak(w.hanzi)} className="rounded-full border-2 border-border bg-card px-4 py-1.5 font-semibold hover:bg-accent">
                                🔊 Say it
                            </button>
                        )}
                    </div>

                    {q.kind === "flip" ? (
                        !flipped ? (
                            <button type="button" onClick={() => { setFlipped(true); speak(w.hanzi); }} className="btn-chunky btn-chunky-primary w-full mt-5 text-xl" autoFocus>
                                🔄 Flip
                            </button>
                        ) : (
                            <div className="grid grid-cols-2 gap-4 mt-5">
                                <button type="button" onClick={() => answer(false)} className="btn-chunky bg-card border-2 border-border text-xl">
                                    🤔 Not yet
                                </button>
                                <button type="button" onClick={() => answer(true)} className="btn-chunky btn-chunky-sunny text-xl" autoFocus>
                                    ✅ I knew it
                                </button>
                            </div>
                        )
                    ) : (
                        <>
                            <div className="grid grid-cols-2 gap-3 mt-5" role="group" aria-label="Choices">
                                {q.options.map((o) => {
                                    const isAnswer = o.hanzi === w.hanzi;
                                    const state = !picked ? "border-border bg-card hover:bg-accent" : isAnswer ? "border-[#2f9e44] bg-[#d3f9d8] text-[#0b3d16]" : o.hanzi === picked ? "border-[#e03131] bg-[#ffe3e3] text-[#5c0a0a]" : "border-border bg-card opacity-50";
                                    return (
                                        <button
                                            key={o.hanzi}
                                            type="button"
                                            onClick={() => pick(o)}
                                            disabled={!!picked}
                                            className={`rounded-2xl border-2 px-3 py-3 font-semibold transition-colors ${state}`}
                                        >
                                            {q.kind === "meaning" ? (
                                                <span className="text-lg">{o.en}</span>
                                            ) : (
                                                <>
                                                    <span lang="zh-CN" className="block text-3xl font-bold">
                                                        {o.hanzi}
                                                    </span>
                                                    {picked && <span className="block text-sm text-muted-foreground">{o.en}</span>}
                                                </>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                            {picked && (
                                <button type="button" onClick={() => answer(right)} className={`btn-chunky w-full mt-4 text-xl ${right ? "btn-chunky-sunny" : "btn-chunky-primary"}`} autoFocus>
                                    {right ? "🎉 Right! Next →" : "Got it. Next →"}
                                </button>
                            )}
                        </>
                    )}

                    <div className="flex flex-wrap items-center gap-2 mt-6">
                        <button type="button" aria-pressed={pinyin} onClick={() => setPinyin((v) => !v)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            {pinyin ? "🔤 Pinyin shown" : "🙈 Pinyin hidden"}
                        </button>
                        <button type="button" aria-pressed={writing} onClick={() => setWriting((v) => !v)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            ✍ {writing ? "Hide writing" : "Write it"}
                        </button>
                    </div>
                    {writing && (q.kind === "flip" || picked) && (
                        <div className="card-pop mt-4 p-4">
                            <StrokeOrder key={w.hanzi} word={w.hanzi} />
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // ---------- choosing what to study ----------
    const q = search.trim().toLowerCase();
    const shown = list ? words.map((w, i) => ({ w, i })).filter(({ w }) => !q || w.hanzi.includes(q) || w.en.toLowerCase().includes(q) || w.pinyin.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ /g, "").includes(q.replace(/ /g, ""))) : [];
    return (
        <div className="flex-1 px-4 sm:px-6 py-10">
            <div className="max-w-4xl mx-auto">
                <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <h1 className="text-4xl sm:text-5xl font-bold mt-2 mb-2">
                    <span aria-hidden="true">🏮</span> Chinese Top Words
                </h1>
                <p className="text-lg text-muted-foreground mb-6">Learn the most common Chinese words, 10 at a time. Words you miss come back sooner, words you know come back later.</p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6" role="radiogroup" aria-label="How many words">
                    {TIERS.map((t) => {
                        const n = learnedCount(progress, tierWords(t));
                        return (
                            <button
                                key={t}
                                type="button"
                                role="radio"
                                aria-checked={tier === t}
                                onClick={() => setTier(t)}
                                className={`rounded-2xl border-2 px-4 py-3 text-left transition-colors ${tier === t ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:bg-accent"}`}
                            >
                                <span className="block font-heading text-2xl font-bold">Top {t}</span>
                                <span className={`block text-sm mb-2 ${tier === t ? "opacity-90" : "text-muted-foreground"}`}>
                                    {TIER_NAMES[t]} · {n}/{t}
                                </span>
                                <Bar value={n} max={t} />
                            </button>
                        );
                    })}
                </div>

                <div className="flex flex-wrap gap-2 mb-4" role="radiogroup" aria-label="How to study">
                    {MODES.map((m) => (
                        <button
                            key={m.id}
                            type="button"
                            role="radio"
                            aria-checked={mode === m.id}
                            title={m.hint}
                            onClick={() => setMode(m.id)}
                            disabled={m.id === "listen" && !canSpeak}
                            className={`rounded-full border-2 px-4 py-1.5 font-semibold transition-colors disabled:opacity-40 ${mode === m.id ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:bg-accent"}`}
                        >
                            {m.icon} {m.label}
                        </button>
                    ))}
                    <span className="self-center text-sm text-muted-foreground">{MODES.find((m) => m.id === mode)!.hint}</span>
                </div>

                <div className="grid gap-4 sm:grid-cols-3 mb-8">
                    <button type="button" onClick={() => start(`New words in the top ${tier}`, fresh)} disabled={!fresh.length} className="card-pop p-5 text-left hover:-translate-y-1 transition-transform disabled:opacity-50">
                        <span aria-hidden="true" className="text-4xl block mb-2">🌱</span>
                        <span className="block text-xl font-bold">Learn {fresh.length || "no"} new words</span>
                        <span className="block text-sm text-muted-foreground">{fresh.length ? `Starting with ${fresh[0].hanzi}` : "You have met every word in this list."}</span>
                    </button>
                    <button type="button" onClick={() => start("Review", due.slice(0, 20))} disabled={!due.length} className="card-pop p-5 text-left hover:-translate-y-1 transition-transform disabled:opacity-50">
                        <span aria-hidden="true" className="text-4xl block mb-2">🔁</span>
                        <span className="block text-xl font-bold">Review {due.length ? Math.min(20, due.length) : "nothing"}</span>
                        <span className="block text-sm text-muted-foreground">{due.length ? `${due.length} word${due.length === 1 ? " is" : "s are"} ready to practise again` : "Nothing is due. Come back tomorrow!"}</span>
                    </button>
                    <button type="button" onClick={quizTier} className="card-pop p-5 text-left hover:-translate-y-1 transition-transform">
                        <span aria-hidden="true" className="text-4xl block mb-2">🏆</span>
                        <span className="block text-xl font-bold">Test the top {tier}</span>
                        <span className="block text-sm text-muted-foreground">{Math.min(QUIZ_SIZE, tier)} words from the whole list</span>
                    </button>
                </div>

                <div className="flex items-center gap-3 mb-3">
                    <h2 className="text-2xl font-bold">{list ? "All words" : `Sets of ${SET_SIZE}`}</h2>
                    <button type="button" onClick={() => setList((v) => !v)} className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1.5 text-sm font-semibold hover:bg-accent">
                        {list ? "🗂 Show sets" : "📖 Show the word list"}
                    </button>
                </div>

                {list ? (
                    <>
                        <label htmlFor="word-search" className="sr-only">Search words</label>
                        <input id="word-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search: 吃, chi, eat…" className="w-full max-w-md h-11 px-5 mb-4 rounded-full border-2 bg-card outline-none focus:border-primary" />
                        <ul className="divide-y-2 divide-border rounded-2xl border-2 border-border bg-card">
                            {shown.map(({ w, i }) => (
                                <li key={w.hanzi} className="flex items-center gap-3 px-4 py-2">
                                    <span className="w-10 text-right text-sm text-muted-foreground">{i + 1}</span>
                                    <span lang="zh-CN" className="w-24 text-2xl font-bold">
                                        {w.hanzi}
                                    </span>
                                    <Pinyin text={w.pinyin} className="w-32 font-semibold" />
                                    <span className="flex-1 min-w-0 text-sm sm:text-base">{w.en}</span>
                                    {isLearned(progress, w.hanzi) && <span title="Learned">✅</span>}
                                    {canSpeak && (
                                        <button type="button" onClick={() => speak(w.hanzi)} aria-label={`Say ${w.hanzi}`} className="rounded-full px-2 hover:bg-accent">
                                            🔊
                                        </button>
                                    )}
                                </li>
                            ))}
                            {!shown.length && <li className="px-4 py-3 text-muted-foreground">No word matches that.</li>}
                        </ul>
                    </>
                ) : (
                    <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
                        {setsOf(tier).map((s) => {
                            const ws = setWords(s);
                            const n = learnedCount(progress, ws);
                            const met = ws.filter((w) => progress[w.hanzi]).length;
                            return (
                                <li key={s}>
                                    <button type="button" onClick={() => start(`Set ${s + 1}`, ws)} className="card-pop w-full p-3 text-left hover:-translate-y-0.5 transition-transform">
                                        <span className="flex items-center justify-between text-sm font-bold">
                                            <span>Set {s + 1}</span>
                                            <span>{n === ws.length ? "⭐" : met ? `${n}/${ws.length}` : ""}</span>
                                        </span>
                                        <span lang="zh-CN" className="block text-lg font-bold truncate my-1">
                                            {ws.slice(0, 4).map((w) => w.hanzi).join(" ")}
                                        </span>
                                        <Bar value={n} max={ws.length} />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </div>
    );
}
