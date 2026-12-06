"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { matches } from "../ielts/check";
import { DRILLS, makeDrillRound, type DrillKind } from "../ielts/drills";
import { PASSAGES, type Passage } from "../ielts/passages";
import { dueWords, makeQuiz, newWords, progressOf, review, rng, spellItem, shuffle, type Item, type Srs } from "../ielts/vocab";
import { TOPICS, WORDS, wordsOf, type Word } from "../ielts/words";
import { useSpeech } from "./ielts/useSpeech";

type Progress = { srs: Srs; drills: Record<string, { best: number; plays: number }>; passages: Record<string, { best: number }>; voice: string; rate: number; exam: boolean };
type Round = { title: string; id: string; items: Item[]; index: number; correct: number; status: "asking" | "right" | "wrong"; picked: number | null; typed: string; mistakes: Item[] };
type Cards = { title: string; queue: Word[]; index: number; flipped: boolean; retried: string[]; known: number };
type View = { name: "home" } | ({ name: "round" } & Round) | { name: "result"; title: string; id: string; correct: number; total: number; mistakes: Item[] } | ({ name: "cards" } & Cards) | { name: "passage"; id: string };

const SAVE_KEY = "ielts-trainer-v1";
const EMPTY: Progress = { srs: {}, drills: {}, passages: {}, voice: "", rate: 0.95, exam: false };
const seed = () => Math.floor(Math.random() * 2 ** 31);
/** The time now. Handlers call this, so the components themselves stay free of impure calls. */
const clock = () => Date.now();
const SESSION = 10;

/** The word an item is about (quiz and spelling items), if any. */
const wordOfItem = (id: string) => (/^(word|gap|meaning|listen|spell):/.test(id) ? id.slice(id.indexOf(":") + 1) : null);

export default function IeltsTrainer() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [view, setView] = useState<View>({ name: "home" });
    const [now, setNow] = useState(0);
    const speech = useSpeech(progress.voice);
    const { speak, stop, speaking, voices, supported } = speech;

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ ...EMPTY, ...s });
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
            setNow(clock());
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    const go = (v: View) => {
        stop();
        if (v.name === "home") setNow(clock());
        setView(v);
    };
    const say = (item: Item) => item.audio && speak(item.audio, progress.rate);
    const remember = (word: string, knew: boolean) => setProgress((p) => ({ ...p, srs: review(p.srs, word, knew, clock()) }));

    // ---------- starting things ----------
    function startRound(title: string, id: string, items: Item[]) {
        go({ name: "round", title, id, items, index: 0, correct: 0, status: "asking", picked: null, typed: "", mistakes: [] });
        setTimeout(() => say(items[0]), 150);
    }
    const quiz = (words: Word[], title: string) => startRound(title, `quiz:${title}`, makeQuiz(words, SESSION, rng(seed())));
    const spelling = (words: Word[], title: string) => startRound(title, `spell:${title}`, shuffle(rng(seed()), words).slice(0, 8).map(spellItem));
    const drill = (kind: DrillKind) => startRound(DRILLS.find((d) => d.kind === kind)!.title, `drill:${kind}`, makeDrillRound(kind, rng(seed()), 8));
    function cards(words: Word[], title: string, limit = SESSION) {
        const due = dueWords(progress.srs, words, clock());
        const fresh = newWords(progress.srs, words);
        const queue = [...due, ...fresh].slice(0, limit);
        if (!queue.length) return;
        go({ name: "cards", title, queue, index: 0, flipped: false, retried: [], known: 0 });
    }

    // ---------- answering ----------
    function answer(pick: number | string) {
        if (view.name !== "round" || view.status !== "asking") return;
        const item = view.items[view.index];
        const right = item.kind === "choice" ? pick === item.correct : matches(item.norm!, item.answers!, String(pick));
        const w = wordOfItem(item.id);
        if (w && !right) remember(w, false);
        setView({ ...view, status: right ? "right" : "wrong", picked: typeof pick === "number" ? pick : null, correct: view.correct + (right ? 1 : 0), mistakes: right ? view.mistakes : [...view.mistakes, item] });
    }
    function next() {
        if (view.name !== "round" || view.status === "asking") return;
        const index = view.index + 1;
        if (index >= view.items.length) {
            const score = Math.round((100 * view.correct) / view.items.length);
            if (view.id.startsWith("drill:")) setProgress((p) => ({ ...p, drills: { ...p.drills, [view.id]: { best: Math.max(p.drills[view.id]?.best ?? 0, score), plays: (p.drills[view.id]?.plays ?? 0) + 1 } } }));
            go({ name: "result", title: view.title, id: view.id, correct: view.correct, total: view.items.length, mistakes: view.mistakes });
            return;
        }
        stop();
        setView({ ...view, index, status: "asking", picked: null, typed: "" });
        setTimeout(() => say(view.items[index]), 150);
    }

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (view.name === "round" && e.key === "Enter" && view.status !== "asking") {
            e.preventDefault();
            next();
        }
    });
    useEffect(() => {
        const h = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", h);
        return () => window.removeEventListener("keydown", h);
    }, []);

    const due = useMemo(() => dueWords(progress.srs, WORDS, now), [progress.srs, now]);
    const total = progressOf(progress.srs, WORDS);

    // ---------- flashcards ----------
    if (view.name === "cards") {
        const card = view.queue[view.index];
        const answered = (knew: boolean) => {
            remember(card.w, knew);
            const retried = !knew && !view.retried.includes(card.w) ? [...view.retried, card.w] : view.retried;
            const queue = !knew && !view.retried.includes(card.w) ? [...view.queue, card] : view.queue;
            if (view.index + 1 >= queue.length) return go({ name: "result", title: view.title, id: "cards", correct: view.known + (knew ? 1 : 0), total: new Set(view.queue.map((w) => w.w)).size, mistakes: [] });
            stop();
            setView({ ...view, queue, retried, index: view.index + 1, flipped: false, known: view.known + (knew ? 1 : 0) });
            setTimeout(() => speak([{ text: queue[view.index + 1].w, voice: 0 }], progress.rate), 150);
        };
        return (
            <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
                <Bar title={`🃏 ${view.title}`} onBack={() => go({ name: "home" })} step={view.index} total={view.queue.length} />
                <section className="card-pop p-6 text-center" aria-live="polite">
                    <p className="text-xs font-bold uppercase text-muted-foreground">{TOPICS.find((t) => t.id === card.topic)?.title}</p>
                    <p className="mt-2 text-5xl font-extrabold">{card.w}</p>
                    <button type="button" onClick={() => speak([{ text: card.w, voice: 0 }], progress.rate)} className="mt-3 rounded-full border-2 border-border px-4 py-1.5 font-semibold hover:bg-accent">
                        🔊 Listen
                    </button>
                    {view.flipped ? (
                        <div className="mt-5 space-y-2 text-left">
                            <p className="text-lg">
                                <span className="mr-2 rounded-full bg-muted px-2 py-0.5 text-sm font-bold">{card.pos}</span>
                                {card.def}
                            </p>
                            <p className="rounded-xl bg-muted px-3 py-2 italic">{card.ex}</p>
                            <button type="button" onClick={() => speak([{ text: card.ex, voice: 0 }], progress.rate)} className="text-sm font-semibold text-primary hover:underline">
                                🔊 Hear the example
                            </button>
                        </div>
                    ) : (
                        <button type="button" onClick={() => setView({ ...view, flipped: true })} className="btn-chunky btn-chunky-primary mt-6 w-full">
                            Show the meaning
                        </button>
                    )}
                </section>
                {view.flipped && (
                    <div className="grid grid-cols-2 gap-3">
                        <button type="button" onClick={() => answered(false)} className="rounded-2xl border-4 border-coral bg-coral/20 px-3 py-3 text-lg font-bold hover:bg-coral/30">
                            ✗ Again soon
                        </button>
                        <button type="button" onClick={() => answered(true)} className="rounded-2xl border-4 border-mint bg-mint/30 px-3 py-3 text-lg font-bold hover:bg-mint/50">
                            ✓ I knew it
                        </button>
                    </div>
                )}
                <p className="text-center text-xs text-muted-foreground">Words you know come back after longer and longer breaks. Words you miss come back sooner.</p>
            </div>
        );
    }

    // ---------- a question ----------
    if (view.name === "round") {
        const item = view.items[view.index];
        const answered = view.status !== "asking";
        return (
            <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
                <Bar title={view.title} onBack={() => go({ name: "home" })} step={view.index} total={view.items.length} right={`✅ ${view.correct}`} />
                <section className="card-pop p-5" aria-live="polite">
                    {item.audio && (
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => say(item)} className="grid size-14 place-items-center rounded-full border-4 border-primary bg-primary/10 text-2xl hover:bg-primary/20" aria-label="Play the audio">
                                {speaking ? "🔈" : "🔊"}
                            </button>
                            <span className="text-sm text-muted-foreground">{supported ? "Listen as many times as you like." : "Your browser cannot speak. Try Chrome, Edge or Safari."}</span>
                        </div>
                    )}
                    <p className="text-xl font-bold leading-snug sm:text-2xl">{item.prompt}</p>
                </section>

                {item.kind === "choice" ? (
                    <div className="grid gap-3" role="group" aria-label="Answers">
                        {item.options!.map((o, i) => {
                            const right = answered && i === item.correct;
                            const wrong = answered && view.picked === i && i !== item.correct;
                            return (
                                <button key={o} type="button" disabled={answered} onClick={() => answer(i)} className={`rounded-2xl border-4 px-4 py-3 text-left text-lg font-semibold transition-colors ${right ? "border-mint bg-mint/30" : wrong ? "border-coral bg-coral/25" : "border-border bg-card hover:bg-accent"}`}>
                                    {right ? "✅ " : wrong ? "❌ " : ""}
                                    {o}
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (view.typed.trim()) answer(view.typed);
                        }}
                        className="flex gap-2"
                    >
                        <input value={view.typed} onChange={(e) => setView({ ...view, typed: e.target.value })} disabled={answered} autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label="Your answer" placeholder="Type what you hear" className={`min-w-0 flex-1 rounded-2xl border-4 bg-card px-4 py-3 text-xl font-semibold outline-none focus:border-primary ${answered ? (view.status === "right" ? "border-mint" : "border-coral") : "border-border"}`} />
                        <button type="submit" disabled={answered || !view.typed.trim()} className="btn-chunky btn-chunky-primary disabled:opacity-50">
                            Check
                        </button>
                    </form>
                )}

                {answered && (
                    <div className={`rounded-2xl border-4 p-4 ${view.status === "right" ? "border-mint bg-mint/20" : "border-coral bg-coral/20"}`} role="status">
                        <p className="text-lg font-bold">{view.status === "right" ? "✅ Correct!" : item.kind === "type" ? `❌ Not quite. The answer is ${item.answers![0]}` : "❌ Not quite."}</p>
                        <p className="mt-1">{item.explain}</p>
                        <button type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-3 w-full">
                            {view.index + 1 >= view.items.length ? "🏁 See my score" : "Next ➜"} <span className="text-xs opacity-70">(Enter)</span>
                        </button>
                    </div>
                )}
            </div>
        );
    }

    // ---------- results ----------
    if (view.name === "result") {
        const pct = Math.round((100 * view.correct) / view.total);
        const again = () => {
            if (view.id.startsWith("drill:")) drill(view.id.slice(6) as DrillKind);
            else if (view.id === "cards") go({ name: "home" });
            else go({ name: "home" });
        };
        return (
            <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-6">
                <div className="text-center">
                    <p aria-hidden="true" className="text-7xl">
                        {view.id === "cards" ? "🃏" : pct >= 90 ? "🏆" : pct >= 60 ? "👍" : "💪"}
                    </p>
                    <h1 className="mt-2 text-3xl font-bold">{view.title}</h1>
                    <p className="mt-1 text-2xl font-extrabold">
                        {view.correct} / {view.total} {view.id === "cards" ? "words known" : `(${pct}%)`}
                    </p>
                </div>
                {view.mistakes.length > 0 && (
                    <section className="card-pop mt-5 p-4">
                        <h2 className="font-bold">Look at these again</h2>
                        <ul className="mt-2 space-y-2 text-sm">
                            {view.mistakes.map((m, i) => (
                                <li key={i} className="rounded-xl bg-muted px-3 py-2">
                                    {m.explain}
                                    {m.audio && (
                                        <button type="button" onClick={() => say(m)} className="ml-2 font-semibold text-primary hover:underline">
                                            🔊
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                    {view.id.startsWith("drill:") && (
                        <button type="button" onClick={again} className="btn-chunky btn-chunky-primary">
                            🔁 Another round
                        </button>
                    )}
                    <button type="button" onClick={() => go({ name: "home" })} className="btn-chunky btn-chunky-sunny">
                        🏠 Home
                    </button>
                </div>
            </div>
        );
    }

    if (view.name === "passage") {
        const p = PASSAGES.find((x) => x.id === view.id)!;
        return (
            <PassageView
                key={p.id}
                passage={p}
                rate={progress.rate}
                exam={progress.exam}
                best={progress.passages[p.id]?.best}
                speech={speech}
                onBack={() => go({ name: "home" })}
                onScore={(score) => setProgress((pr) => ({ ...pr, passages: { ...pr.passages, [p.id]: { best: Math.max(pr.passages[p.id]?.best ?? 0, score) } } }))}
            />
        );
    }

    // ---------- home ----------
    return (
        <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
            </div>
            <h1 className="mt-3 text-3xl font-bold">🎧 IELTS Vocab and Listening</h1>
            <p className="mt-1 text-muted-foreground">
                Learn {WORDS.length} useful words with spaced-repetition cards, test them with quizzes, and train your ears with the numbers, dates, spellings and short talks that the IELTS Listening test uses.
            </p>

            <section className="card-pop mt-4 flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="font-bold">🔊 Voice</span>
                <select value={progress.voice} onChange={(e) => setProgress((p) => ({ ...p, voice: e.target.value }))} className="max-w-56 rounded-full border-2 border-border bg-card px-3 py-1" aria-label="Voice">
                    <option value="">Automatic (British if available)</option>
                    {voices.map((v) => (
                        <option key={v.name} value={v.name}>
                            {v.name} ({v.lang})
                        </option>
                    ))}
                </select>
                <button type="button" onClick={() => setProgress((p) => ({ ...p, rate: p.rate < 0.9 ? 0.95 : 0.75 }))} aria-pressed={progress.rate < 0.9} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
                    {progress.rate < 0.9 ? "🐢 Slow" : "Normal speed"}
                </button>
                <button type="button" onClick={() => speak([{ text: "Good morning. This is a test of the voice.", voice: 0 }, { text: "Can you hear the second speaker?", voice: 1 }], progress.rate)} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
                    ▶ Test
                </button>
                {!supported && <span className="text-coral">This browser cannot speak. Use Chrome, Edge or Safari for the listening games.</span>}
            </section>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
                {/* ---------- vocabulary ---------- */}
                <section>
                    <h2 className="text-2xl font-bold">📚 Vocabulary</h2>
                    <p className="text-sm text-muted-foreground">
                        {total.seen} seen · {total.learned} learned · {total.mastered} mastered, of {total.total} words
                    </p>
                    <button type="button" disabled={due.length === 0} onClick={() => cards(due, "Review", 15)} className="btn-chunky btn-chunky-sunny mt-3 w-full disabled:opacity-50">
                        🔁 Review {due.length} {due.length === 1 ? "word" : "words"} due now
                    </button>
                    <ul className="mt-3 space-y-3">
                        {TOPICS.map((t) => {
                            const ws = wordsOf(t.id);
                            const pr = progressOf(progress.srs, ws);
                            return (
                                <li key={t.id} className="card-pop p-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-bold">
                                            {t.icon} {t.title}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                            {pr.learned}/{pr.total} learned
                                        </p>
                                    </div>
                                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                                        <div className="h-full bg-primary" style={{ width: `${(100 * pr.learned) / pr.total}%` }} />
                                    </div>
                                    <div className="mt-2 flex flex-wrap gap-2 text-sm font-semibold">
                                        <button type="button" onClick={() => cards(ws, t.title)} className="rounded-full border-2 border-border bg-card px-3 py-1 hover:bg-accent">
                                            🃏 Learn
                                        </button>
                                        <button type="button" onClick={() => quiz(ws, t.title)} className="rounded-full border-2 border-border bg-card px-3 py-1 hover:bg-accent">
                                            ❓ Quiz
                                        </button>
                                        <button type="button" onClick={() => spelling(ws, `${t.title}: spelling`)} className="rounded-full border-2 border-border bg-card px-3 py-1 hover:bg-accent">
                                            ✍ Spelling
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                    <button type="button" onClick={() => quiz(WORDS, "All topics")} className="mt-3 w-full rounded-2xl border-4 border-border bg-card px-3 py-2 text-lg font-bold hover:bg-accent">
                        🌟 Mixed quiz: all topics
                    </button>
                </section>

                {/* ---------- listening ---------- */}
                <section>
                    <h2 className="text-2xl font-bold">🎧 Listening</h2>
                    <p className="text-sm text-muted-foreground">The details you must write down exactly in the real test.</p>
                    <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                        {DRILLS.map((d) => {
                            const s = progress.drills[`drill:${d.kind}`];
                            return (
                                <li key={d.kind}>
                                    <button type="button" onClick={() => drill(d.kind)} className="card-pop h-full w-full p-3 text-left hover:bg-accent">
                                        <span className="text-lg font-bold">
                                            {d.icon} {d.title}
                                        </span>
                                        <span className="block text-xs text-muted-foreground">{d.blurb}</span>
                                        <span className="mt-1 block text-xs font-semibold">{s ? `Best ${s.best}% · played ${s.plays}×` : "Not played yet"}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>

                    <h3 className="mt-5 text-lg font-bold">Short talks and conversations</h3>
                    <button type="button" onClick={() => setProgress((p) => ({ ...p, exam: !p.exam }))} aria-pressed={progress.exam} className="mt-1 rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        {progress.exam ? "📝 Exam mode: you hear it once" : "Practice mode: replay as often as you like"}
                    </button>
                    <ul className="mt-3 space-y-2">
                        {PASSAGES.map((p) => (
                            <li key={p.id}>
                                <button type="button" onClick={() => go({ name: "passage", id: p.id })} className="card-pop flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-accent">
                                    <span>
                                        <span className="block font-bold">{p.title}</span>
                                        <span className="block text-xs text-muted-foreground">{p.section}</span>
                                    </span>
                                    <span className="text-sm font-semibold">{progress.passages[p.id] ? `Best ${progress.passages[p.id].best}%` : "▶"}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            </div>
            <p className="mt-6 text-xs text-muted-foreground">The voices come from your browser, so they sound a little different on each device. Progress is saved in this browser.</p>
        </div>
    );
}

function Bar({ title, onBack, step, total, right }: { title: string; onBack: () => void; step: number; total: number; right?: string }) {
    return (
        <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={onBack} className="text-base font-semibold text-primary hover:underline">
                ← Home
            </button>
            <h1 className="text-lg font-bold">{title}</h1>
            <ol className="flex min-w-24 flex-1 gap-1" aria-label={`Question ${step + 1} of ${total}`}>
                {Array.from({ length: total }, (_, i) => (
                    <li key={i} className={`h-2.5 flex-1 rounded-full ${i < step ? "bg-primary" : i === step ? "bg-sunny" : "bg-muted"}`} />
                ))}
            </ol>
            {right && <span className="font-semibold">{right}</span>}
        </div>
    );
}

/** The text with the given phrases marked, so you can see where each answer was said. */
function Marked({ text, marks }: { text: string; marks: string[] }) {
    const pattern = marks.length ? new RegExp(`(${marks.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi") : null;
    if (!pattern) return <>{text}</>;
    return (
        <>
            {text.split(pattern).map((part, i) =>
                i % 2 ? (
                    <mark key={i} className="rounded bg-sunny/60 px-0.5">
                        {part}
                    </mark>
                ) : (
                    part
                ),
            )}
        </>
    );
}

function PassageView({ passage, rate, exam, best, speech, onBack, onScore }: { passage: Passage; rate: number; exam: boolean; best?: number; speech: ReturnType<typeof useSpeech>; onBack: () => void; onScore: (pct: number) => void }) {
    const { speak, stop, speaking, supported } = speech;
    const [played, setPlayed] = useState(0);
    const [answers, setAnswers] = useState<(string | number | undefined)[]>(() => passage.questions.map(() => undefined));
    const [done, setDone] = useState(false);
    const unmounted = useRef(false);
    useEffect(() => {
        unmounted.current = false;
        return () => {
            unmounted.current = true;
            stop();
        };
    }, [stop]);

    const canPlay = !speaking && (!exam || played === 0) && !done;
    const play = () => {
        setPlayed((n) => n + 1);
        speak(passage.script.map((l) => ({ text: l.text, voice: l.who })), rate);
    };
    const right = (i: number) => {
        const q = passage.questions[i];
        const a = answers[i];
        if (a === undefined || a === "") return false;
        return q.kind === "choice" ? a === q.correct : matches(q.norm, q.answers, String(a));
    };
    const score = passage.questions.filter((_, i) => right(i)).length;

    function finish() {
        stop();
        setDone(true);
        onScore(Math.round((100 * passage.questions.filter((_, i) => right(i)).length) / passage.questions.length));
    }

    return (
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="text-base font-semibold text-primary hover:underline">
                    ← Home
                </button>
                <h1 className="text-lg font-bold">{passage.title}</h1>
                {best !== undefined && <span className="ml-auto text-sm font-semibold">Best {best}%</span>}
            </div>
            <section className="card-pop p-4">
                <p className="text-xs font-bold uppercase text-primary">{passage.section}</p>
                <p className="mt-1">{passage.intro}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button type="button" onClick={play} disabled={!canPlay || !supported} className="btn-chunky btn-chunky-primary disabled:opacity-50">
                        {speaking ? "🔈 Playing…" : played === 0 ? "▶ Play" : exam ? "Played once" : "🔁 Play again"}
                    </button>
                    {speaking && (
                        <button type="button" onClick={stop} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                            ⏹ Stop
                        </button>
                    )}
                    <span className="text-xs text-muted-foreground">{exam ? "Exam mode: you hear it once, like the real test." : "Practice mode: replay as often as you like."}</span>
                </div>
                {!supported && <p className="mt-2 text-sm text-coral">This browser cannot speak. Use Chrome, Edge or Safari, or read the transcript after you submit.</p>}
            </section>

            <ol className="space-y-3">
                {passage.questions.map((q, i) => {
                    const ok = done && right(i);
                    const bad = done && !right(i);
                    return (
                        <li key={i} className={`rounded-2xl border-4 p-3 ${ok ? "border-mint bg-mint/15" : bad ? "border-coral bg-coral/10" : "border-border bg-card"}`}>
                            <p className="font-semibold">
                                {i + 1}. {q.label}
                            </p>
                            {q.kind === "fill" ? (
                                <input value={(answers[i] as string) ?? ""} onChange={(e) => setAnswers((a) => a.map((x, k) => (k === i ? e.target.value : x)))} disabled={done} autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label={`Answer ${i + 1}`} className="mt-2 w-full rounded-xl border-2 border-border bg-background px-3 py-2 text-lg outline-none focus:border-primary" />
                            ) : (
                                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                                    {q.options.map((o, k) => (
                                        <button key={o} type="button" disabled={done} onClick={() => setAnswers((a) => a.map((x, j) => (j === i ? k : x)))} aria-pressed={answers[i] === k} className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${done && k === q.correct ? "border-mint bg-mint/30" : answers[i] === k ? "border-primary bg-primary/15" : "border-border bg-background hover:bg-accent"}`}>
                                            {o}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {bad && <p className="mt-2 text-sm">✅ Answer: <strong>{q.kind === "fill" ? q.answers[0] : q.options[q.correct]}</strong></p>}
                        </li>
                    );
                })}
            </ol>

            {!done ? (
                <button type="button" onClick={finish} className="btn-chunky btn-chunky-primary">
                    ✔ Check my answers
                </button>
            ) : (
                <>
                    <p className="text-center text-2xl font-extrabold" role="status">
                        {score} / {passage.questions.length} ({Math.round((100 * score) / passage.questions.length)}%)
                    </p>
                    <section className="card-pop p-4">
                        <h2 className="font-bold">Transcript</h2>
                        <p className="text-xs text-muted-foreground">The highlighted words are where the answers were said.</p>
                        <ul className="mt-2 space-y-1 text-sm">
                            {passage.script.map((l, i) => (
                                <li key={i}>
                                    {passage.speakers[0] !== passage.speakers[1] && <strong>{passage.speakers[l.who]}: </strong>}
                                    <Marked text={l.text} marks={passage.questions.map((q) => q.evidence)} />
                                </li>
                            ))}
                        </ul>
                    </section>
                    <div className="flex gap-3">
                        <button type="button" onClick={() => { setAnswers(passage.questions.map(() => undefined)); setDone(false); setPlayed(0); }} className="btn-chunky btn-chunky-primary">
                            🔁 Try again
                        </button>
                        <button type="button" onClick={onBack} className="btn-chunky btn-chunky-sunny">
                            🏠 Home
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}
