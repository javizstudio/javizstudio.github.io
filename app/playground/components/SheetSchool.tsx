"use client";

import { useReducer, useRef, useState } from "react";
import { useEffect } from "react";
import { Book } from "../sheet-school/book";
import { salesCells, salesRows } from "../sheet-school/data";
import { checkMission, missions, rankFor, starterBook, WORLDS, worldStart } from "../sheet-school/missions";
import type { Buffer } from "../sheet-school/sheet";
import { CheatSheet } from "./sheet/CheatSheet";
import { SheetGrid, type Mutate, type Sel } from "./sheet/Grid";
import { ToolPanels, type Tab } from "./sheet/Tools";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "sheet-school-v1";
const HOME: Sel = { a: { c: 0, r: 0 }, f: { c: 0, r: 0 } };

function tabFor(id: string): Tab {
    if (id.startsWith("chart") || id === "dashboard") return "chart";
    if (id.startsWith("pivot")) return "pivot";
    if (id === "cf" || id === "validation") return "rules";
    if (id === "filter") return "filter";
    return "chart";
}

/** A free sheet with the sales table, for trying things */
function freeBook(): Book {
    const b = new Book();
    b.sheet.setMany({ ...salesCells(salesRows(1)), F1: "Try your own formulas here:", F2: "Total sales", G2: "=SUM(D2:D17)" });
    return b;
}

export default function SheetSchool() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [book, setBook] = useState<Book>(() => starterBook(missions[0]));
    const [, bump] = useReducer((n: number) => n + 1, 0);
    const [history, setHistory] = useState<Book[]>([]);
    const [sel, setSel] = useState<Sel>(HOME);
    const [clip, setClip] = useState<Buffer | null>(null);
    const [tab, setTab] = useState<Tab>("chart");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [showCheat, setShowCheat] = useState(false);
    const [free, setFree] = useState(false);
    const [verdict, setVerdict] = useState<{ passed: boolean; message: string } | null>(null);
    const mission = missions[Math.min(step, missions.length - 1)];
    const bookRef = useRef(book);
    const historyRef = useRef(history);

    // ---------- progress in localStorage ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Saved | null;
                if (s && s.step > 0 && s.step < missions.length) setSaved(s);
            } catch {
                /* ignore broken saves */
            }
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (step === 0 && stars === 0) return;
        localStorage.setItem(SAVE_KEY, JSON.stringify({ step, stars, quizStars }));
    }, [step, stars, quizStars]);
    useEffect(() => {
        bookRef.current = book;
        historyRef.current = history;
    });

    // ---------- changing the sheet ----------
    const mutate: Mutate = (fn) => {
        const b = bookRef.current;
        const before = b.clone();
        const res = fn(b);
        if (typeof res === "string") return res;
        setHistory((h) => [...h.slice(-29), before]);
        setVerdict(null);
        bump();
        return null;
    };
    function undo() {
        const h = historyRef.current;
        if (!h.length) return;
        setBook(h[h.length - 1]);
        setHistory(h.slice(0, -1));
        setVerdict(null);
    }

    function load(b: Book, t: Tab) {
        setBook(b);
        setHistory([]);
        setSel(HOME);
        setClip(null);
        setTab(t);
        setVerdict(null);
    }

    function goTo(index: number, keep?: Saved) {
        setFree(false);
        setStep(index);
        setPhase("play");
        load(starterBook(missions[index]), tabFor(missions[index].id));
        setShowHint(false);
        setPicked(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
    }

    function check() {
        const v = checkMission(mission, book);
        setVerdict(v);
        if (v.passed && phase === "play") {
            setStars((n) => n + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
    }

    function answer(i: number) {
        if (picked !== null) return;
        setPicked(i);
        if (i === mission.quiz.answer) setQuizStars((s) => s + 1);
    }
    function nextMission() {
        if (step + 1 >= missions.length) {
            setPhase("done");
            localStorage.removeItem(SAVE_KEY);
            return;
        }
        goTo(step + 1);
    }
    function restart() {
        localStorage.removeItem(SAVE_KEY);
        setStars(0);
        setQuizStars(0);
        goTo(0);
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Sheet Master!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                        🔄 Play again
                    </button>
                }
            />
        );
    }

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="📗"
                title="Sheet School"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. You keep your stars."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
                extra={
                    <>
                        <button type="button" onClick={() => setShowCheat(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            📖 Cheat sheet
                        </button>
                        <button
                            type="button"
                            onClick={() => (free ? goTo(step) : (setFree(true), load(freeBook(), "chart")))}
                            aria-pressed={free}
                            className={`rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent ${free ? "bg-sunny/50" : "bg-card"}`}
                        >
                            {free ? "↩ Back to the course" : "🧪 Free sheet"}
                        </button>
                    </>
                }
            />
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Each mission starts with a fresh sheet, so you can start anywhere."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {showCheat && <CheatSheet onClose={() => setShowCheat(false)} />}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)] lg:items-start">
                <div className="flex min-h-0 flex-col gap-3">
                    {free ? (
                        <section className="card-pop p-4">
                            <p className="text-lg font-bold">🧪 Free sheet</p>
                            <p className="mt-1 text-sm">Play with the sales table. Try formulas, fill, sort, a pivot or a chart. Nothing is checked here. Open the cheat sheet for function syntax. Type a formula in G3 that uses SUMIF to start.</p>
                            <p className="mt-2 text-xs text-muted-foreground">This is an Excel-like spreadsheet made for learning. It is not made by or affiliated with Microsoft.</p>
                        </section>
                    ) : (
                        <>
                            <MissionCard
                                mission={mission}
                                worlds={WORLDS}
                                step={step}
                                total={missions.length}
                                phase={phase}
                                hint={mission.hint}
                                hintIsCommand={false}
                                showHint={showHint}
                                onShowHint={() => setShowHint(true)}
                                onUseHint={() => {}}
                                picked={picked}
                                onAnswer={answer}
                                onNext={nextMission}
                                hintAction={{ label: "✏ Do it for me", onClick: () => mutate((b) => mission.solve(b)) }}
                            />
                            <section aria-label="Check" aria-live="polite" className="card-pop p-3 text-sm">
                                <div className="flex flex-wrap items-center gap-2">
                                    <button type="button" onClick={check} className="rounded-full bg-primary px-4 py-1.5 font-semibold text-primary-foreground hover:opacity-90">
                                        ✅ Check my sheet
                                    </button>
                                    <button type="button" onClick={() => load(starterBook(mission), tabFor(mission.id))} className="rounded-full border-2 border-border px-3 py-1 font-semibold hover:bg-accent">
                                        ↺ Start over
                                    </button>
                                </div>
                                {verdict ? <p className={`mt-2 whitespace-pre-wrap ${verdict.passed ? "text-[#15803d]" : "text-[#b45309]"}`}>{verdict.passed ? (phase === "play" ? `🎉 ${verdict.message} ${mission.learned}` : verdict.message) : `🤔 ${verdict.message}`}</p> : <p className="mt-2 text-muted-foreground">Build your answer in the sheet, then press Check. I test your formulas on other numbers too, so type formulas, not answers.</p>}
                            </section>
                        </>
                    )}
                </div>

                <div className="flex min-w-0 flex-col gap-3">
                    <SheetGrid book={book} mutate={mutate} sel={sel} setSel={setSel} clip={clip} setClip={setClip} onUndo={undo} canUndo={history.length > 0} hint={null} />
                    <ToolPanels book={book} mutate={mutate} sel={sel} tab={tab} setTab={setTab} />
                </div>
            </div>
        </div>
    );
}
