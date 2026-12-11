"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { EMPTY, SAVE_KEY, earn, parseProgress, type Progress } from "../inventors/progress";
import { PAGES, PAGE_TITLES, STORIES, formatYear, narration, storyById } from "../inventors/stories";
import type { Story, StoryId } from "../inventors/types";
import AnimPlayer from "./inventors/AnimPlayer";
import MatchGame from "./inventors/MatchGame";
import { StoryArt } from "./inventors/StoryArt";
import Timeline from "./inventors/Timeline";

type View = { kind: "shelf" } | { kind: "timeline" } | { kind: "match" } | { kind: "book"; id: StoryId; page: number };

export default function Inventors() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [view, setView] = useState<View>({ kind: "shelf" });
    const top = useRef<HTMLDivElement>(null);

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(parseProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null")));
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
    useEffect(() => () => window.speechSynthesis?.cancel(), []);

    // ---------- reading aloud (only after a click) ----------
    const say = useCallback((text: string) => {
        const synth = typeof window === "undefined" ? undefined : window.speechSynthesis;
        if (!synth) return;
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.9;
        synth.speak(u);
    }, []);

    const go = (next: View) => {
        setView(next);
        window.speechSynthesis?.cancel();
        if (next.kind === "book" && progress.voice) {
            const s = storyById(next.id);
            if (s) say(narration(s, PAGES[next.page]));
        }
        top.current?.scrollIntoView({ block: "start" });
    };

    const toggleVoice = () => {
        const on = !progress.voice;
        setProgress((p) => ({ ...p, voice: on }));
        if (!on) window.speechSynthesis?.cancel();
        else if (view.kind === "book") {
            const s = storyById(view.id);
            if (s) say(narration(s, PAGES[view.page]));
        } else say("Reading aloud is on.");
    };

    const earned = progress.stickers;
    const voiceButton = (
        <button type="button" aria-pressed={progress.voice} onClick={toggleVoice} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
            {progress.voice ? "🔊 Reading aloud: on" : "🔇 Reading aloud: off"}
        </button>
    );

    // ---------- one book ----------
    if (view.kind === "book") {
        const story = storyById(view.id) as Story;
        const page = view.page;
        const key = PAGES[page];
        const last = page === PAGES.length - 1;
        return (
            <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
                <div ref={top} className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => go({ kind: "shelf" })} className="text-base font-semibold text-primary hover:underline">
                        ← All stories
                    </button>
                    <div className="ml-auto">{voiceButton}</div>
                </div>
                <h1 className="mt-3 flex items-center gap-2 text-3xl font-extrabold">
                    <span aria-hidden="true">{story.icon}</span> {story.title}
                </h1>
                <nav className="mt-3 flex gap-1.5" aria-label="Pages">
                    {PAGES.map((p, i) => (
                        <button key={p} type="button" aria-current={i === page ? "page" : undefined} onClick={() => go({ kind: "book", id: story.id, page: i })} className={`flex-1 rounded-full border-2 border-border px-1 py-1 text-xs font-bold sm:text-sm ${i === page ? "bg-primary text-primary-foreground" : "bg-card hover:bg-accent"}`}>
                            {i + 1}. {PAGE_TITLES[p]}
                        </button>
                    ))}
                </nav>

                <section className="mt-4" aria-label={PAGE_TITLES[key]}>
                    <h2 className="mb-2 text-xl font-extrabold">{PAGE_TITLES[key]}</h2>
                    {key === "problem" && (
                        <div>
                            <StoryArt story={story} page="problem" />
                            <p className="mt-3 text-xl leading-relaxed">{story.problem}</p>
                        </div>
                    )}
                    {key === "who" && (
                        <div>
                            <StoryArt story={story} page="who" />
                            <dl className="mt-3 grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-4">
                                <dt className="font-bold">👤 Who</dt>
                                <dd>{story.who.join("; ")}</dd>
                                <dt className="font-bold">📍 Where</dt>
                                <dd>{story.place}</dd>
                                <dt className="font-bold">📅 When</dt>
                                <dd>{story.whenLabel}</dd>
                            </dl>
                            <p className="mt-3 text-xl leading-relaxed">{story.whoWhen}</p>
                        </div>
                    )}
                    {key === "happened" && (
                        <div>
                            <StoryArt story={story} page="happened" />
                            <p className="mt-3 text-xl leading-relaxed">{story.happened}</p>
                        </div>
                    )}
                    {key === "how" && <AnimPlayer key={story.id} story={story} />}
                    {key === "quiz" && <Quiz key={story.id} story={story} got={earned.includes(story.id)} onEarn={() => setProgress((p) => earn(p, story.id))} />}
                </section>

                <div className="mt-6 flex items-center gap-2">
                    <button type="button" disabled={page === 0} onClick={() => go({ kind: "book", id: story.id, page: page - 1 })} className="rounded-full border-2 border-border bg-card px-5 py-2 text-lg font-bold hover:bg-accent disabled:opacity-40">
                        ◀ Back
                    </button>
                    {progress.voice && (
                        <button type="button" onClick={() => say(narration(story, key))} className="rounded-full border-2 border-border bg-card px-4 py-2 text-base font-bold hover:bg-accent">
                            🔁 Read again
                        </button>
                    )}
                    {last ? (
                        <button type="button" onClick={() => go({ kind: "shelf" })} className="btn-chunky btn-chunky-sunny ml-auto px-5 py-2 text-lg">
                            All stories
                        </button>
                    ) : (
                        <button type="button" onClick={() => go({ kind: "book", id: story.id, page: page + 1 })} className="btn-chunky btn-chunky-primary ml-auto px-5 py-2 text-lg">
                            Next ▶
                        </button>
                    )}
                </div>
            </div>
        );
    }

    // ---------- timeline and matching game ----------
    if (view.kind === "timeline" || view.kind === "match") {
        return (
            <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
                <div ref={top} className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => go({ kind: "shelf" })} className="text-base font-semibold text-primary hover:underline">
                        ← All stories
                    </button>
                    <div className="ml-auto">{voiceButton}</div>
                </div>
                <h1 className="mt-3 text-3xl font-extrabold">{view.kind === "timeline" ? "🕰️ Sticker timeline" : "🧩 Who invented it?"}</h1>
                {view.kind === "timeline" ? (
                    <>
                        <p className="mt-1 text-lg text-muted-foreground">Oldest at the top. Win a sticker by answering the question at the end of a story. {new Set(earned).size} of {STORIES.length} so far.</p>
                        <Timeline earned={earned} onOpen={(id) => go({ kind: "book", id, page: 0 })} />
                    </>
                ) : (
                    <>
                        <p className="mt-1 text-muted-foreground">Rounds won: {progress.matchWins}</p>
                        <div className="mt-3">
                            <MatchGame onWin={() => setProgress((p) => ({ ...p, matchWins: p.matchWins + 1 }))} />
                        </div>
                    </>
                )}
            </div>
        );
    }

    // ---------- the shelf ----------
    return (
        <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
            <div ref={top} className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <div className="ml-auto">{voiceButton}</div>
            </div>
            <div className="mt-4 flex items-center gap-4">
                <span aria-hidden="true" className="animate-float text-7xl">
                    📖
                </span>
                <div>
                    <h1 className="text-4xl font-extrabold">Inventors Storybook</h1>
                    <p className="text-lg text-muted-foreground">Tap a story. See who made it, when, and how it works. Win a sticker for each one!</p>
                    <p className="mt-1 font-bold">⭐ {new Set(earned).size} of {STORIES.length} stickers</p>
                </div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => go({ kind: "timeline" })} className="btn-chunky btn-chunky-sunny text-xl">
                    🕰️ Sticker timeline
                </button>
                <button type="button" onClick={() => go({ kind: "match" })} className="btn-chunky btn-chunky-sunny text-xl">
                    🧩 Who invented it?
                </button>
            </div>
            <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {STORIES.map((s) => {
                    const got = earned.includes(s.id);
                    return (
                        <li key={s.id}>
                            <button type="button" onClick={() => go({ kind: "book", id: s.id, page: 0 })} className="card-pop relative flex h-full w-full flex-col items-center gap-1 p-3 text-center" style={{ borderColor: `hsl(${s.hue} 70% 55%)` }}>
                                <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-2xl text-4xl" style={{ background: `hsl(${s.hue} 85% 85%)` }}>
                                    {s.icon}
                                </span>
                                <span className="text-base font-extrabold leading-tight">{s.title}</span>
                                <span className="text-xs text-muted-foreground">{formatYear(s.year)}</span>
                                {got && (
                                    <span aria-label="Sticker earned" className="absolute right-1.5 top-1.5 text-xl">
                                        ⭐
                                    </span>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ul>
            <p className="mt-6 text-sm text-muted-foreground">Dates with &quot;about&quot; are our best guess. Many inventions had many helpers, and the stories say so.</p>
        </div>
    );
}

function Quiz({ story, got, onEarn }: { story: Story; got: boolean; onEarn: () => void }) {
    const [wrong, setWrong] = useState<number[]>([]);
    const [right, setRight] = useState(got);
    const q = story.quiz;
    return (
        <div>
            <div className="rounded-2xl border-2 border-border bg-card p-4">
                <p className="text-sm font-bold text-muted-foreground">💡 Did you know?</p>
                <p className="mt-1 text-xl leading-relaxed">{story.didYouKnow}</p>
            </div>
            <h3 className="mt-5 text-xl font-extrabold">{q.q}</h3>
            <div className="mt-3 grid gap-2">
                {q.options.map((o, i) => {
                    const bad = wrong.includes(i);
                    const good = right && i === q.answer;
                    return (
                        <button
                            key={o}
                            type="button"
                            disabled={bad || right}
                            onClick={() => {
                                if (i === q.answer) {
                                    setRight(true);
                                    onEarn();
                                } else setWrong((w) => [...w, i]);
                            }}
                            className={`card-pop p-3 text-left text-lg font-bold ${good ? "bg-[#bbf7d0] text-[#14532d]" : ""} ${bad ? "opacity-50" : ""}`}
                        >
                            {good ? "✅ " : bad ? "❌ " : ""}
                            {o}
                        </button>
                    );
                })}
            </div>
            <p className="mt-3 text-lg font-semibold" aria-live="polite">
                {right ? `⭐ You earned the ${story.title} sticker!` : wrong.length > 0 ? "Not this one. Try another!" : ""}
            </p>
        </div>
    );
}
