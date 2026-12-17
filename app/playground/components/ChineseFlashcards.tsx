"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { groups, topics, type Card, type Topic } from "../chinese-flashcards/data";
import StrokeOrder from "./StrokeOrder";

const noopSubscribe = () => () => {};

type LevelFilter = "hsk1" | "hsk2" | "all";

const levelOptions: { id: LevelFilter; label: string; hint: string }[] = [
    { id: "hsk1", label: "HSK 1", hint: "starter words first" },
    { id: "hsk2", label: "HSK 1 + 2", hint: "all 300 HSK words first" },
    { id: "all", label: "All words", hint: "HSK + fun extras" },
];

// Every topic shows at least this many cards. If a level has fewer words in a
// topic (e.g. Colors has only 4 HSK words), it is topped up with HSK 2 words
// first, then extra words. Each card's badge still shows its real level.
const MIN_CARDS = 10;

function cardsFor(t: Topic, level: LevelFilter): Card[] {
    if (level === "all") return t.cards;
    const inLevel = (c: Card) => (level === "hsk1" ? c.hsk === 1 : c.hsk !== undefined);
    const main = t.cards.filter(inLevel);
    if (main.length >= MIN_CARDS) return main;
    const rest = t.cards
        .filter((c) => !inLevel(c))
        .sort((a, b) => (a.hsk ?? 3) - (b.hsk ?? 3)); // HSK 2 before extras
    return [...main, ...rest.slice(0, MIN_CARDS - main.length)];
}

function shuffle<T>(items: T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

// Uses the browser's built-in voice; no network or API key needed
function speak(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = 0.8;
    window.speechSynthesis.speak(u);
}

export default function ChineseFlashcards() {
    const [topic, setTopic] = useState<Topic | null>(null);
    const [level, setLevel] = useState<LevelFilter>("hsk2");
    // Writing panel stays open/closed across cards, so kids can practise a whole deck
    const [showWriting, setShowWriting] = useState(false);
    const [deck, setDeck] = useState<Card[]>([]);
    const [index, setIndex] = useState(0);
    const [flipped, setFlipped] = useState(false);
    const [known, setKnown] = useState<Card[]>([]);
    const [learning, setLearning] = useState<Card[]>([]);
    const canSpeak = useSyncExternalStore(
        noopSubscribe,
        () => "speechSynthesis" in window,
        () => false // server render: hide the button until the browser confirms support
    );

    const start = (t: Topic, cards: Card[] = cardsFor(t, level)) => {
        setTopic(t);
        setDeck(shuffle(cards));
        setIndex(0);
        setFlipped(false);
        setKnown([]);
        setLearning([]);
    };

    const done = topic !== null && index >= deck.length;
    const card = deck[index];

    const answer = useCallback(
        (gotIt: boolean) => {
            if (!card) return;
            if (gotIt) setKnown((k) => [...k, card]);
            else setLearning((l) => [...l, card]);
            setFlipped(false);
            setIndex((i) => i + 1);
        },
        [card]
    );

    // Keyboard: Space/Enter flips, ← still learning, → got it
    useEffect(() => {
        if (!topic || done) return;
        const onKey = (e: KeyboardEvent) => {
            if ((e.target as HTMLElement)?.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
            // Don't flip/answer while a kid is focused inside the writing panel
            if ((e.target as HTMLElement)?.closest?.("#stroke-order")) return;
            if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                setFlipped((f) => !f);
            } else if (e.key === "ArrowRight" && flipped) answer(true);
            else if (e.key === "ArrowLeft" && flipped) answer(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [topic, done, flipped, answer]);

    // Touch: after flipping, swipe right = knew it, swipe left = still learning
    const touchStartX = useRef<number | null>(null);
    const swiped = useRef(false);
    const onTouchStart = (e: React.TouchEvent) => {
        touchStartX.current = e.touches[0].clientX;
        swiped.current = false;
    };
    const onTouchEnd = (e: React.TouchEvent) => {
        if (touchStartX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(dx) < 60) return; // short movement = a tap, handled by onClick
        swiped.current = true;
        if (flipped) answer(dx > 0);
    };
    const onCardClick = () => {
        if (swiped.current) {
            swiped.current = false;
            return;
        }
        setFlipped((f) => !f);
    };

    // ---------- Topic picker ----------
    if (!topic) {
        return (
            <div className="flex-1 px-4 sm:px-6 py-12">
                <div className="max-w-4xl mx-auto">
                    <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                        ← Back to Playground
                    </Link>
                    <h1 className="mt-4 text-4xl sm:text-5xl font-bold mb-2">
                        <span aria-hidden="true">🀄</span> Chinese Flash Cards
                    </h1>
                    <p className="text-lg text-muted-foreground mb-6">
                        Pick your level, then a topic. Covers every word in HSK 1 and HSK 2!
                    </p>

                    <div role="radiogroup" aria-label="Word level" className="flex flex-wrap gap-3 mb-10">
                        {levelOptions.map((o) => (
                            <button
                                key={o.id}
                                type="button"
                                role="radio"
                                aria-checked={level === o.id}
                                onClick={() => setLevel(o.id)}
                                className={`rounded-2xl border-2 px-4 py-2 text-left transition-colors ${
                                    level === o.id
                                        ? "bg-primary text-primary-foreground border-primary"
                                        : "bg-card border-border hover:bg-accent"
                                }`}
                            >
                                <span className="block font-heading text-lg font-bold">{o.label}</span>
                                <span className={`block text-sm ${level === o.id ? "opacity-90" : "text-muted-foreground"}`}>
                                    {o.hint}
                                </span>
                            </button>
                        ))}
                    </div>

                    {groups.map((g) => {
                        const groupTopics = topics.filter((t) => t.group === g && cardsFor(t, level).length > 0);
                        if (groupTopics.length === 0) return null;
                        return (
                            <section key={g} className="mb-10">
                                <h2 className="text-2xl font-bold mb-4">{g}</h2>
                                <ul className="grid gap-4 sm:gap-6 grid-cols-2 lg:grid-cols-3">
                                    {groupTopics.map((t) => (
                                        <li key={t.id}>
                                            <button
                                                type="button"
                                                onClick={() => start(t)}
                                                className="card-pop group w-full h-full p-4 sm:p-6 text-left cursor-pointer hover:-translate-y-1 transition-transform"
                                                style={{ "--card-edge": t.edge } as React.CSSProperties}
                                            >
                                                <span aria-hidden="true" className="text-4xl sm:text-5xl block mb-3 group-hover:animate-wiggle">
                                                    {t.icon}
                                                </span>
                                                <span className="block font-heading text-xl sm:text-2xl font-bold">{t.title}</span>
                                                <span className="block mt-1 text-base text-muted-foreground">
                                                    {cardsFor(t, level).length} cards
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        );
                    })}
                </div>
            </div>
        );
    }

    // ---------- Round finished ----------
    if (done) {
        const pct = known.length / deck.length;
        const stars = pct === 1 ? 3 : pct >= 0.6 ? 2 : 1;
        return (
            <div className="flex-1 px-4 sm:px-6 py-12">
                <div className="max-w-xl mx-auto text-center">
                    <p aria-hidden="true" className="text-6xl mb-4 animate-float">{"⭐".repeat(stars)}</p>
                    <h1 className="text-4xl font-bold mb-2">
                        {stars === 3 ? "Perfect!" : stars === 2 ? "Great job!" : "Good try!"}
                    </h1>
                    <p className="text-xl text-muted-foreground mb-8">
                        You knew <strong className="text-foreground">{known.length}</strong> of {deck.length}{" "}
                        {topic.title.toLowerCase()} words.
                    </p>

                    {learning.length > 0 && (
                        <div className="card-pop p-5 mb-8 text-left">
                            <h2 className="text-xl font-bold mb-3">Keep practising:</h2>
                            <ul className="flex flex-wrap gap-2">
                                {learning.map((c) => (
                                    <li key={c.hanzi} className="rounded-full bg-accent px-4 py-1.5 text-base">
                                        <span lang="zh-CN" className="font-bold">{c.hanzi}</span> · {c.english}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-4 justify-center">
                        {learning.length > 0 && (
                            <button type="button" onClick={() => start(topic, learning)} className="btn-chunky btn-chunky-sunny">
                                🔁 Practise missed words
                            </button>
                        )}
                        <button type="button" onClick={() => start(topic)} className="btn-chunky btn-chunky-primary">
                            🔄 Play again
                        </button>
                        <button
                            type="button"
                            onClick={() => setTopic(null)}
                            className="btn-chunky bg-card border-2 border-border"
                        >
                            🗂️ New topic
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // ---------- Playing ----------
    return (
        <div className="flex-1 px-4 sm:px-6 py-8">
            <div className="max-w-xl mx-auto">
                <div className="flex items-center justify-between mb-4">
                    <button
                        type="button"
                        onClick={() => setTopic(null)}
                        className="text-base font-semibold text-primary hover:underline"
                    >
                        ← Topics
                    </button>
                    <span className="font-heading text-lg font-bold">
                        {topic.icon} {topic.title}
                    </span>
                    <span className="text-base font-semibold text-muted-foreground" aria-live="polite">
                        {index + 1} / {deck.length}
                    </span>
                </div>

                <div
                    className="h-3 rounded-full bg-muted overflow-hidden mb-8"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={deck.length}
                    aria-valuenow={index}
                    aria-label="Progress"
                >
                    <div className="h-full bg-primary transition-all" style={{ width: `${(index / deck.length) * 100}%` }} />
                </div>

                {/* Flip card */}
                <button
                    type="button"
                    onClick={onCardClick}
                    onTouchStart={onTouchStart}
                    onTouchEnd={onTouchEnd}
                    aria-label={flipped ? `${card.hanzi}, ${card.pinyin}, means ${card.english}. Tap to flip back.` : `${card.hanzi}. Tap to see the answer.`}
                    className="flashcard block w-full h-72 sm:h-80 cursor-pointer select-none"
                >
                    <div className={`flashcard-inner ${flipped ? "is-flipped" : ""}`}>
                        <div
                            className="flashcard-face card-pop flex flex-col items-center justify-center"
                            style={{ "--card-edge": topic.edge } as React.CSSProperties}
                        >
                            <span lang="zh-CN" className="text-7xl sm:text-8xl font-bold">{card.hanzi}</span>
                            <span className="mt-6 text-base text-muted-foreground">Tap to flip 👆</span>
                        </div>
                        <div
                            className="flashcard-face flashcard-back card-pop flex flex-col items-center justify-center"
                            style={{ "--card-edge": topic.edge } as React.CSSProperties}
                        >
                            <span className="absolute top-4 right-4 rounded-full bg-accent px-3 py-1 text-sm font-bold">
                                {card.hsk ? `HSK ${card.hsk}` : "Extra"}
                            </span>
                            <span aria-hidden="true" className="text-5xl sm:text-6xl mb-2">{card.emoji}</span>
                            <span lang="zh-CN" className="text-4xl sm:text-5xl font-bold">{card.hanzi}</span>
                            <span className="mt-2 text-2xl sm:text-3xl text-primary font-semibold">{card.pinyin}</span>
                            <span className="mt-1 px-4 text-center text-xl sm:text-2xl">{card.english}</span>
                        </div>
                    </div>
                </button>

                <div className="flex flex-wrap justify-center gap-3 mt-6">
                    {canSpeak && (
                        <button
                            type="button"
                            onClick={() => speak(card.hanzi)}
                            className="rounded-full bg-card border-2 border-border px-5 py-2.5 text-base font-semibold hover:bg-accent"
                        >
                            🔊 Hear it
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setShowWriting((s) => !s)}
                        aria-pressed={showWriting}
                        aria-controls="stroke-order"
                        className={`rounded-full border-2 px-5 py-2.5 text-base font-semibold transition-colors ${
                            showWriting ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:bg-accent"
                        }`}
                    >
                        ✍️ {showWriting ? "Hide writing" : "How to write"}
                    </button>
                </div>

                {showWriting && (
                    <div id="stroke-order" className="mt-6">
                        <StrokeOrder key={card.hanzi} word={card.hanzi} size={Array.from(card.hanzi).length > 2 ? 104 : 140} />
                    </div>
                )}

                <div className="mt-6 grid grid-cols-2 gap-4">
                    <button
                        type="button"
                        onClick={() => answer(false)}
                        disabled={!flipped}
                        className="btn-chunky btn-chunky-sunny disabled:opacity-40 disabled:pointer-events-none"
                    >
                        🤔 Still learning
                    </button>
                    <button
                        type="button"
                        onClick={() => answer(true)}
                        disabled={!flipped}
                        className="btn-chunky btn-chunky-primary disabled:opacity-40 disabled:pointer-events-none"
                    >
                        ✅ I knew it!
                    </button>
                </div>
                <p className="mt-4 text-center text-sm text-muted-foreground sm:hidden">
                    Tip: after flipping, swipe → if you knew it, ← to keep learning
                </p>
                <p className="mt-4 text-center text-sm text-muted-foreground hidden sm:block">
                    Keyboard: Space to flip · ← still learning · → knew it
                </p>
            </div>
        </div>
    );
}
