"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { SAVE_KEY, checkLabelOf, emptyProgress, parseSave, starsFor, totalStars, type ChapterProgress, type Saved } from "../how-things-work/checks";
import { chapters, sceneCode } from "../how-things-work/machines";
import { playSound } from "../how-things-work/sound";
import type { Chapter, SoundName } from "../how-things-work/types";
import Lab from "./how/Labs";
import LabelCheck from "./how/LabelCheck";
import OrderCheck from "./how/OrderCheck";
import Quiz from "./how/Quiz";
import Stage, { type StageHandle } from "./how/Stage";

type Tab = "watch" | "check" | "quiz";

const Stars = ({ n, big }: { n: number; big?: boolean }) => (
    <span aria-label={`${n} of 3 stars`} className={big ? "text-2xl" : "text-lg"}>
        {[0, 1, 2].map((i) => (
            <span key={i} aria-hidden="true" className={i < n ? "text-[#facc15]" : "text-muted-foreground/40"}>
                ★
            </span>
        ))}
    </span>
);

export default function HowThingsWork() {
    const [saved, setSaved] = useState<Saved>({ sound: true, chapters: {} });
    const [open, setOpen] = useState<string | null>(null);
    const [step, setStep] = useState(0);
    const [tab, setTab] = useState<Tab>("watch");
    const [checkNo, setCheckNo] = useState(0);
    const [paused, setPaused] = useState(false);
    const stage = useRef<StageHandle>(null);
    const loaded = useRef(false);

    // progress is read after the first render, never during it
    useEffect(() => {
        const t = setTimeout(() => {
            setSaved(parseSave(localStorage.getItem(SAVE_KEY), chapters));
            loaded.current = true;
        }, 0);
        return () => clearTimeout(t);
    }, []);

    const chapter: Chapter | undefined = chapters.find((c) => c.id === open);

    function commit(next: Saved) {
        setSaved(next);
        if (loaded.current) localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    }
    function progressOf(c: Chapter): ChapterProgress {
        return saved.chapters[c.id] ?? emptyProgress(c);
    }
    function update(c: Chapter, change: (p: ChapterProgress) => ChapterProgress) {
        commit({ ...saved, chapters: { ...saved.chapters, [c.id]: change(progressOf(c)) } });
    }
    const sfx = (name: SoundName) => playSound(name, saved.sound);

    function toggleSound() {
        const next = { ...saved, sound: !saved.sound };
        commit(next);
        if (next.sound) playSound("beep", true);
    }

    function openChapter(c: Chapter) {
        setOpen(c.id);
        setStep(0);
        setTab("watch");
        setCheckNo(0);
        setPaused(false);
        sfx(c.steps[0].sound ?? "tick");
        window.scrollTo({ top: 0 });
    }
    function goStep(c: Chapter, s: number) {
        const n = Math.max(0, Math.min(c.steps.length - 1, s));
        setStep(n);
        setPaused(false);
        const sound = c.steps[n].sound;
        if (sound) sfx(sound);
        if (n === c.steps.length - 1 && !progressOf(c).watched) update(c, (p) => ({ ...p, watched: true }));
    }
    function replay(c: Chapter) {
        stage.current?.replay();
        setPaused(false);
        const sound = c.steps[step].sound;
        if (sound) sfx(sound);
    }
    function pause() {
        stage.current?.toggle();
        setPaused((p) => !p);
    }
    function passCheck(c: Chapter, i: number) {
        sfx("chime");
        update(c, (p) => ({ ...p, checks: p.checks.map((v, k) => (k === i ? true : v)) }));
    }
    function finishQuiz(c: Chapter, score: number) {
        if (score === 3) sfx("chime");
        update(c, (p) => ({ ...p, quiz: Math.max(p.quiz ?? 0, score) }));
    }

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (!chapter || tab !== "watch") return;
        if ((e.target as HTMLElement | null)?.closest("input, textarea, select")) return;
        if (e.key === "ArrowRight") goStep(chapter, step + 1);
        else if (e.key === "ArrowLeft") goStep(chapter, step - 1);
    });
    useEffect(() => {
        const h = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", h);
        return () => window.removeEventListener("keydown", h);
    }, []);

    const soundButton = (
        <button type="button" aria-pressed={saved.sound} onClick={toggleSound} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
            {saved.sound ? "🔊 Sounds on" : "🔇 Sounds off"}
        </button>
    );

    // ---------- the gallery ----------
    if (!chapter) {
        const all = totalStars(saved, chapters);
        return (
            <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
                <div className="flex flex-wrap items-center gap-3">
                    <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <div className="ml-auto flex items-center gap-3">
                        <span className="font-semibold">
                            ⭐ {all} / {chapters.length * 3}
                        </span>
                        {soundButton}
                    </div>
                </div>
                <h1 className="mt-4 font-heading text-3xl font-bold">🔧 How Things Work</h1>
                <p className="mt-1 text-muted-foreground">Pick a machine. Watch a short animation, then try a check and a quiz. Earn three stars for each one.</p>
                <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {chapters.map((c) => {
                        const n = starsFor(progressOf(c), c);
                        return (
                            <li key={c.id}>
                                <button type="button" onClick={() => openChapter(c)} style={{ "--card-edge": c.edge } as React.CSSProperties} className="card-pop flex h-full w-full flex-col p-4 text-left">
                                    <span className="flex items-center gap-3">
                                        <span aria-hidden="true" className="text-4xl">
                                            {c.icon}
                                        </span>
                                        <span className="font-heading text-xl font-bold">{c.title}</span>
                                    </span>
                                    <span className="mt-2 flex-1 text-sm text-muted-foreground">{c.blurb}</span>
                                    <span className="mt-3 flex items-center justify-between text-sm">
                                        <span>
                                            {c.steps.length} steps · {c.checks.length + 1} activities
                                        </span>
                                        <Stars n={n} />
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </div>
        );
    }

    // ---------- one machine ----------
    const p = progressOf(chapter);
    const stars = starsFor(p, chapter);
    const s = chapter.steps[step];
    const index = chapters.indexOf(chapter);
    const next = chapters[index + 1];
    const check = chapter.checks[Math.min(checkNo, chapter.checks.length - 1)];
    const checksDone = chapter.checks.every((_, i) => p.checks[i]);

    return (
        <div className="mx-auto w-full max-w-5xl flex-1 px-3 py-4 sm:px-5">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => setOpen(null)} className="text-base font-semibold text-primary hover:underline">
                    ← All machines
                </button>
                <div className="ml-auto flex items-center gap-3">
                    <Stars n={stars} big />
                    {soundButton}
                </div>
            </div>
            <h1 className="mt-2 font-heading text-2xl font-bold">
                <span aria-hidden="true">{chapter.icon}</span> {chapter.title}
            </h1>

            <div role="tablist" aria-label="Parts of this chapter" className="mt-3 flex flex-wrap gap-2">
                {(
                    [
                        ["watch", "🎬 Watch", p.watched],
                        ["check", "🧪 Try it", checksDone],
                        ["quiz", "❓ Quiz", p.quiz === 3],
                    ] as const
                ).map(([id, label, done]) => (
                    <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`rounded-full border-2 px-4 py-1.5 font-semibold ${tab === id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"}`}>
                        {label} {done ? "✅" : ""}
                    </button>
                ))}
            </div>

            {tab === "watch" && (
                <section aria-label="Animation" className="mt-4 grid gap-4 lg:grid-cols-[3fr_2fr]">
                    <Stage ref={stage} code={sceneCode(chapter, step)} label={`${chapter.title}, step ${step + 1}`} />
                    <div className="flex flex-col gap-3">
                        <div className="card-pop flex-1 p-4">
                            <p className="text-sm font-semibold text-muted-foreground">
                                Step {step + 1} of {chapter.steps.length}
                            </p>
                            <p className="mt-1 text-lg leading-snug" aria-live="polite">
                                {s.caption}
                            </p>
                            <div className="mt-3 flex gap-1.5" aria-hidden="true">
                                {chapter.steps.map((_, i) => (
                                    <span key={i} className={`h-2 flex-1 rounded-full ${i === step ? "bg-primary" : i < step ? "bg-primary/40" : "bg-border"}`} />
                                ))}
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => goStep(chapter, step - 1)} disabled={step === 0} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent disabled:opacity-40">
                                ◀ Back
                            </button>
                            <button type="button" onClick={pause} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent" aria-pressed={paused}>
                                {paused ? "▶ Play" : "⏸ Pause"}
                            </button>
                            <button type="button" onClick={() => replay(chapter)} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                                🔁 Replay
                            </button>
                            {step < chapter.steps.length - 1 ? (
                                <button type="button" onClick={() => goStep(chapter, step + 1)} className="btn-chunky btn-chunky-primary ml-auto">
                                    Next ▶
                                </button>
                            ) : (
                                <button type="button" onClick={() => setTab("check")} className="btn-chunky btn-chunky-sunny ml-auto">
                                    Try it 🧪
                                </button>
                            )}
                        </div>
                        <p className="text-xs text-muted-foreground">Tip: the left and right arrow keys change the step.</p>
                    </div>
                </section>
            )}

            {tab === "check" && (
                <section aria-label="Try it" className="card-pop mt-4 p-4">
                    {chapter.checks.length > 1 && (
                        <div className="mb-3 flex flex-wrap gap-2">
                            {chapter.checks.map((c, i) => (
                                <button key={i} type="button" onClick={() => setCheckNo(i)} aria-pressed={checkNo === i} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${checkNo === i ? "border-primary bg-primary/15" : "border-border bg-card"}`}>
                                    {checkLabelOf(c)} {p.checks[i] ? "✅" : ""}
                                </button>
                            ))}
                        </div>
                    )}
                    {/* the key makes each check start fresh when you switch */}
                    <div key={`${chapter.id}-${checkNo}`}>
                        {check.kind === "order" && <OrderCheck id={chapter.id} prompt={check.prompt} items={check.items} onPass={() => passCheck(chapter, checkNo)} onWrong={() => sfx("wrong")} />}
                        {check.kind === "label" && <LabelCheck prompt={check.prompt} diagram={check.diagram} answer={check.answer} why={check.why} onPass={() => passCheck(chapter, checkNo)} onWrong={() => sfx("wrong")} />}
                        {check.kind === "lab" && <Lab lab={check.lab} onPass={() => passCheck(chapter, checkNo)} onWrong={() => {}} />}
                    </div>
                    {p.checks[checkNo] && (
                        <div className="mt-4 flex flex-wrap gap-2">
                            {checkNo + 1 < chapter.checks.length ? (
                                <button type="button" onClick={() => setCheckNo(checkNo + 1)} className="btn-chunky btn-chunky-primary">
                                    Next activity →
                                </button>
                            ) : (
                                <button type="button" onClick={() => setTab("quiz")} className="btn-chunky btn-chunky-sunny">
                                    Go to the quiz ❓
                                </button>
                            )}
                        </div>
                    )}
                </section>
            )}

            {tab === "quiz" && (
                <section aria-label="Quiz" className="card-pop mt-4 p-4">
                    <Quiz key={chapter.id} quiz={chapter.quiz} onAnswer={(ok) => sfx(ok ? "pop" : "wrong")} onDone={(score) => finishQuiz(chapter, score)} />
                </section>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
                {stars === 3 && <p className="font-semibold">🏅 Three stars on this machine!</p>}
                {next && (
                    <button type="button" onClick={() => openChapter(next)} className="btn-chunky btn-chunky-primary ml-auto">
                        Next machine: {next.icon} {next.title} →
                    </button>
                )}
            </div>
        </div>
    );
}
