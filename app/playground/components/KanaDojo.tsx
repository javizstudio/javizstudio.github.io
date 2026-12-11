"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CONFUSABLES, KANA, ROWS, kanaOf, rowChars, type Group, type Script } from "../kana-dojo/kana";
import { display } from "../kana-dojo/ime";
import {
    checkAnswer,
    dueKeys,
    grade,
    isLearned,
    practiceQuestions,
    requeue,
    reviewQuestions,
    rng,
    starsFor,
    typedAnswer,
    wordKey,
    wordQuestion,
    maxMistakes,
    type PracticeMode,
    type Progress,
    type Question,
} from "../kana-dojo/engine";
import { LEVELS, WORLDS, buildQuestions, isUnlocked, levelsOf, totalStars, type Level } from "../kana-dojo/levels";
import { HIRA_MNEMONICS, KATA_MNEMONICS } from "../kana-dojo/mnemonics";
import { canTrace } from "../kana-dojo/strokes";
import { WORDS, wordsOf, type Word } from "../kana-dojo/words";
import TraceBoard from "./kana/TraceBoard";
import { speakJa } from "./kana/speech";

const SAVE_KEY = "kana-dojo-v1";
type Saved = { stars: Record<number, number>; progress: Progress; muted: boolean };
type Tab = "levels" | "learn" | "practice" | "words";
type Session = { title: string; queue: Question[]; at: number; mistakes: number; total: number; level?: Level; right: number };
type Result = { ok: boolean; shown: string };

const noopSubscribe = () => () => {};
const MNEMONICS: Record<string, string> = { ...HIRA_MNEMONICS, ...KATA_MNEMONICS };
const GROUP_LABEL: Record<string, string> = { basic: "The 46", voiced: "Dakuten and handakuten", yoon: "Blends (yōon)" };
const clock = () => Date.now();

function Bar({ value, max }: { value: number; max: number }) {
    return (
        <span className="block h-2.5 rounded-full bg-accent overflow-hidden" aria-hidden="true">
            <span className="block h-full rounded-full bg-primary transition-all" style={{ width: `${(100 * value) / Math.max(1, max)}%` }} />
        </span>
    );
}
const pill = "rounded-full border-2 border-border bg-card px-4 py-1.5 font-semibold hover:bg-accent";
const pillOn = "rounded-full border-2 border-primary bg-primary text-primary-foreground px-4 py-1.5 font-semibold";

export default function KanaDojo() {
    const [stars, setStars] = useState<Record<number, number>>({});
    const [progress, setProgress] = useState<Progress>({});
    const [muted, setMuted] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const [now, setNow] = useState(0);
    const [tab, setTab] = useState<Tab>("levels");
    const [session, setSession] = useState<Session | null>(null);
    const [result, setResult] = useState<Result | null>(null);
    const [typed, setTyped] = useState("");
    const [finished, setFinished] = useState(false);
    // learn
    const [script, setScript] = useState<Script>("hira");
    const [group, setGroup] = useState<"basic" | "voiced" | "yoon">("basic");
    const [sel, setSel] = useState("あ");
    const [drawIt, setDrawIt] = useState(false);
    // practice
    const [pMode, setPMode] = useState<PracticeMode>("quiz");
    const [pGroup, setPGroup] = useState<"basic" | "voiced" | "yoon">("basic");
    const [pScript, setPScript] = useState<Script>("hira");
    // words
    const [wScript, setWScript] = useState<"all" | Script>("all");
    const inputRef = useRef<HTMLInputElement>(null);
    const speechOk = useSyncExternalStore(
        noopSubscribe,
        () => "speechSynthesis" in window,
        () => false,
    );

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Saved> | null;
                if (s?.stars) setStars(s.stars);
                if (s?.progress) setProgress(s.progress);
                if (typeof s?.muted === "boolean") setMuted(s.muted);
            } catch {
                /* ignore a broken save */
            }
            setNow(clock());
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify({ stars, progress, muted } satisfies Saved));
    }, [loaded, stars, progress, muted]);

    const say = (text: string) => {
        if (!muted) speakJa(text);
    };
    const due = now ? dueKeys(progress, now).length : 0;
    const learnedKana = KANA.filter((k) => k.group === "basic" && isLearned(progress, k.ch)).length;

    // ---------- sessions ----------
    function begin(title: string, queue: Question[], level?: Level) {
        if (!queue.length) return;
        setSession({ title, queue, at: 0, mistakes: 0, total: queue.length, level, right: 0 });
        setResult(null);
        setTyped("");
        setFinished(false);
    }
    function answer(ok: boolean, shown: string) {
        if (!session || result) return;
        const q = session.queue[session.at];
        const t = clock();
        setProgress((p) => q.keys.reduce((acc, k) => grade(acc, k, ok, t), p));
        setNow(t);
        setResult({ ok, shown });
        setSession({
            ...session,
            queue: ok ? session.queue : requeue(session.queue, session.at, q),
            mistakes: session.mistakes + (!ok && q.retry === 0 ? 1 : 0),
            right: session.right + (ok ? 1 : 0),
        });
    }
    function next() {
        if (!session) return;
        if (session.at + 1 >= session.queue.length) {
            const lv = session.level;
            if (lv) {
                const s = starsFor(session.mistakes, lv.count);
                setStars((old) => ({ ...old, [lv.id]: Math.max(old[lv.id] ?? 0, s) }));
            }
            setFinished(true);
            return;
        }
        setSession({ ...session, at: session.at + 1 });
        setResult(null);
        setTyped("");
    }
    function pick(q: Question, o: string) {
        if (q.kind === "type" || q.kind === "trace") return;
        const ok = checkAnswer(q, o);
        if (q.kind === "k2r") say(q.prompt);
        else if (q.kind === "r2k") say(q.answer);
        else say(q.prompt);
        answer(ok, q.answer);
    }
    function submitTyped(q: Question) {
        if (q.kind !== "type" || result || !typed.trim()) return;
        const ok = checkAnswer(q, typed.trim());
        say(q.target);
        answer(ok, typedAnswer(q));
    }

    useEffect(() => {
        if (session && !result && !finished) inputRef.current?.focus();
    }, [session, result, finished]);

    // ---------- starting things ----------
    const poolFor = (g: "basic" | "voiced" | "yoon", s: Script) => {
        const groups: Group[] = g === "basic" ? ["basic"] : g === "voiced" ? ["dakuten", "handakuten"] : ["yoon"];
        return KANA.filter((k) => k.script === s && groups.includes(k.group)).map((k) => k.ch);
    };
    function startPractice() {
        let pool = poolFor(pGroup, pScript);
        if (pMode === "trace") pool = pool.filter(canTrace);
        begin("Practice", practiceQuestions(pool, pMode, 10, rng(clock()), "p"));
    }
    function startReview() {
        begin("Review", reviewQuestions(progress, clock(), 15, rng(clock())));
    }
    function startWords() {
        const rand = rng(clock());
        const list = wScript === "all" ? WORDS : wordsOf(wScript);
        const picked = [...list].sort(() => rand() - 0.5).slice(0, 10);
        begin("Read the words", picked.map((w, i) => wordQuestion(w, rand, `w${i}`)));
    }

    // ---------- the session screen ----------
    if (session) {
        const q = session.queue[Math.min(session.at, session.queue.length - 1)];
        if (finished) {
            const lv = session.level;
            const s = lv ? starsFor(session.mistakes, lv.count) : 0;
            const passed = !lv || s >= 1;
            return (
                <div className="flex-1 px-4 sm:px-6 py-10">
                    <div className="max-w-xl mx-auto card-pop p-8 text-center">
                        <p aria-hidden="true" className="text-6xl mb-2">{!lv ? "🎉" : s === 3 ? "🥇" : passed ? "🥋" : "💪"}</p>
                        <h1 className="text-3xl font-bold mb-2">{!lv ? "Nice work!" : passed ? "Level passed!" : "Not yet. Try again!"}</h1>
                        {lv && (
                            <p className="text-3xl mb-2" aria-label={`${s} of 3 stars`}>
                                {"⭐".repeat(s)}
                                {"☆".repeat(3 - s)}
                            </p>
                        )}
                        <p className="text-lg text-muted-foreground mb-6">
                            {session.mistakes === 0 ? "No mistakes." : `${session.mistakes} mistake${session.mistakes === 1 ? "" : "s"}.`}
                            {lv && !passed ? ` You can make at most ${maxMistakes(lv.count)} to pass.` : ""} Kana you missed will come back in Review.
                        </p>
                        <div className="flex flex-wrap gap-3 justify-center">
                            <button type="button" onClick={() => setSession(null)} className="btn-chunky btn-chunky-primary">
                                ← Back
                            </button>
                            {lv && (
                                <button type="button" onClick={() => begin(`Level ${lv.id}: ${lv.title}`, buildQuestions(lv), lv)} className="btn-chunky bg-card border-2 border-border">
                                    ↺ Again
                                </button>
                            )}
                            {lv && passed && LEVELS[lv.id] && (
                                <button type="button" onClick={() => begin(`Level ${lv.id + 1}: ${LEVELS[lv.id].title}`, buildQuestions(LEVELS[lv.id]), LEVELS[lv.id])} className="btn-chunky btn-chunky-sunny">
                                    Next level →
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            );
        }
        const opt = (o: string) => {
            const state = !result ? "border-border bg-card hover:bg-accent" : o === (q.kind === "type" || q.kind === "trace" ? "" : q.answer) ? "border-[#2f9e44] bg-[#d3f9d8] text-[#0b3d16]" : "border-border bg-card opacity-50";
            return state;
        };
        return (
            <div className="flex-1 px-4 sm:px-6 py-8">
                <div className="max-w-xl mx-auto">
                    <div className="flex items-center gap-3 mb-3">
                        <button type="button" onClick={() => setSession(null)} className={pill}>
                            ← Stop
                        </button>
                        <span className="font-bold truncate">{session.title}</span>
                        <button type="button" onClick={() => setMuted(!muted)} aria-pressed={!muted} aria-label={muted ? "Sound is off. Turn it on" : "Sound is on. Turn it off"} className={`ml-auto ${pill}`}>
                            {muted ? "🔇" : "🔊"}
                        </button>
                        <span className="text-sm text-muted-foreground">
                            {session.at + 1} / {session.queue.length}
                        </span>
                    </div>
                    <Bar value={session.at} max={session.queue.length} />

                    <div className="card-pop mt-5 p-6 sm:p-8 text-center flex flex-col items-center justify-center gap-3 min-h-72">
                        {q.kind === "k2r" && (
                            <>
                                <p className="text-muted-foreground">What sound is this?</p>
                                <p lang="ja" className="text-8xl font-bold leading-tight">{q.prompt}</p>
                            </>
                        )}
                        {q.kind === "r2k" && (
                            <>
                                <p className="text-muted-foreground">Which kana says…</p>
                                <p className="text-6xl font-bold">{q.prompt}</p>
                            </>
                        )}
                        {q.kind === "word" && (
                            <>
                                <p className="text-muted-foreground">What does this word mean?</p>
                                <p lang="ja" className="text-6xl sm:text-7xl font-bold leading-tight">{q.prompt}</p>
                                {result && <p className="text-lg">{WORDS.find((w) => w.kana === q.prompt)?.romaji}</p>}
                            </>
                        )}
                        {q.kind === "type" && (
                            <>
                                <p className="text-muted-foreground">{q.meaning ? `Type this word in romaji. It means “${q.meaning}”.` : "Type this kana in romaji."}</p>
                                <p lang="ja" className="text-6xl sm:text-7xl font-bold leading-tight">{q.prompt}</p>
                                <p className="text-xs text-muted-foreground">Tip: a double letter makes a small っ (kk). Use - for ー. Use nn for ん.</p>
                            </>
                        )}
                        {q.kind === "trace" && (
                            <>
                                <p className="text-muted-foreground">Draw it. Say it: <b>{kanaOf(q.kana).romaji}</b></p>
                                <TraceBoard key={q.id} kana={q.kana} mode="draw" onDone={(m) => !result && (say(q.kana), answer(m <= 2, q.kana))} />
                            </>
                        )}
                    </div>

                    {(q.kind === "k2r" || q.kind === "r2k" || q.kind === "word") && (
                        <div className={`grid gap-3 mt-5 ${q.kind === "word" ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2"}`} role="group" aria-label="Choices">
                            {q.options.map((o) => (
                                <button
                                    key={o}
                                    type="button"
                                    onClick={() => pick(q, o)}
                                    disabled={!!result}
                                    lang={q.kind === "r2k" ? "ja" : undefined}
                                    className={`rounded-2xl border-2 px-3 py-3 font-semibold transition-colors ${q.kind === "r2k" ? "text-4xl" : "text-xl"} ${opt(o)}`}
                                >
                                    {o}
                                </button>
                            ))}
                        </div>
                    )}
                    {q.kind === "type" && (
                        <form
                            className="mt-5"
                            onSubmit={(e) => {
                                e.preventDefault();
                                submitTyped(q);
                            }}
                        >
                            <label htmlFor="kana-input" className="sr-only">Your romaji</label>
                            <input
                                id="kana-input"
                                ref={inputRef}
                                value={typed}
                                onChange={(e) => setTyped(e.target.value)}
                                disabled={!!result}
                                autoComplete="off"
                                autoCapitalize="off"
                                autoCorrect="off"
                                spellCheck={false}
                                placeholder="type romaji…"
                                className="w-full h-12 px-5 rounded-full border-2 bg-card outline-none focus:border-primary text-lg"
                            />
                            <p lang="ja" className="mt-3 text-center text-4xl font-bold min-h-12" aria-live="polite">
                                {display(typed, q.script)}
                            </p>
                            {!result && (
                                <button type="submit" disabled={!typed.trim()} className="btn-chunky btn-chunky-primary w-full mt-3 disabled:opacity-50">
                                    Check
                                </button>
                            )}
                        </form>
                    )}

                    {result && (
                        <div className={`mt-5 rounded-2xl border-2 p-4 ${result.ok ? "border-[#2f9e44] bg-[#d3f9d8] text-[#0b3d16]" : "border-[#e03131] bg-[#ffe3e3] text-[#5c0a0a]"}`} role="status">
                            <p className="font-bold text-lg">{result.ok ? "✅ Correct!" : q.kind === "trace" ? "Close, but a bit shaky. It will come back." : "❌ Not this time."}</p>
                            {!result.ok && q.kind !== "trace" && (
                                <p className="mt-1">
                                    The answer is <b lang={q.kind === "r2k" ? "ja" : undefined}>{result.shown}</b>.
                                </p>
                            )}
                            {(q.kind === "k2r" || q.kind === "r2k") && MNEMONICS[q.keys[0]] && <p className="mt-1 text-sm">💡 {MNEMONICS[q.keys[0]]}</p>}
                            {(q.kind === "k2r" || q.kind === "r2k") && CONFUSABLES.find((c) => c.chars.includes(q.keys[0]))?.tip && <p className="mt-1 text-sm">👀 {CONFUSABLES.find((c) => c.chars.includes(q.keys[0]))!.tip}</p>}
                            <button type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-3 w-full" autoFocus>
                                Next →
                            </button>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    // ---------- the home screen ----------
    const rowsNow = ROWS.filter((r) => (group === "basic" ? r.group === "basic" : group === "voiced" ? r.group === "dakuten" || r.group === "handakuten" : r.group === "yoon"));
    const selKana = KANA.find((k) => k.ch === sel) ?? KANA[0];
    const selRow = ROWS.find((r) => r.id === selKana.row);
    const tip = CONFUSABLES.find((c) => c.chars.includes(sel));
    const selNote = MNEMONICS[sel] ?? (selKana.group === "dakuten" || selKana.group === "handakuten" ? `${[...sel.normalize("NFD")][0]} with ${selKana.group === "dakuten" ? "two ticks (dakuten)" : "a small circle (handakuten)"}.` : selKana.group === "yoon" ? `${[...sel][0]} plus a small ${[...sel][1]}. They are read as one sound.` : "");
    const shownWords = wScript === "all" ? WORDS : wordsOf(wScript);

    return (
        <div className="flex-1 px-4 sm:px-6 py-10">
            <div className="max-w-4xl mx-auto">
                <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <div className="flex items-start gap-3">
                    <h1 className="text-4xl sm:text-5xl font-bold mt-2 mb-2">
                        <span aria-hidden="true">🥋</span> Kana Dojo
                    </h1>
                    <button type="button" onClick={() => setMuted(!muted)} aria-pressed={!muted} aria-label={muted ? "Sound is off. Turn it on" : "Sound is on. Turn it off"} className={`ml-auto mt-3 ${pill}`}>
                        {muted ? "🔇" : "🔊"}
                    </button>
                </div>
                <p className="text-lg text-muted-foreground mb-4">Learn to read and write Japanese hiragana and katakana. Draw each kana, type romaji, and read real words.</p>
                {!speechOk && <p className="text-sm text-muted-foreground mb-3">Your browser has no Japanese voice, so there will be no sound.</p>}

                <div className="grid grid-cols-3 gap-3 mb-6">
                    <div className="card-pop p-3 text-center">
                        <p className="text-2xl font-bold">{totalStars(stars)}<span className="text-base text-muted-foreground"> / {LEVELS.length * 3}</span></p>
                        <p className="text-sm text-muted-foreground">⭐ stars</p>
                    </div>
                    <div className="card-pop p-3 text-center">
                        <p className="text-2xl font-bold">{learnedKana}<span className="text-base text-muted-foreground"> / 92</span></p>
                        <p className="text-sm text-muted-foreground">kana learned</p>
                    </div>
                    <button type="button" onClick={startReview} disabled={!due} className="card-pop p-3 text-center disabled:opacity-60 hover:-translate-y-0.5 transition-transform">
                        <p className="text-2xl font-bold">🔁 {due}</p>
                        <p className="text-sm text-muted-foreground">{due ? "Review now" : "Nothing to review"}</p>
                    </button>
                </div>

                <div className="flex flex-wrap gap-2 mb-6" role="tablist" aria-label="Sections">
                    {([["levels", "🗺 Levels"], ["learn", "📚 Learn"], ["practice", "🎯 Practice"], ["words", "📖 Words"]] as [Tab, string][]).map(([id, label]) => (
                        <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={tab === id ? pillOn : pill}>
                            {label}
                        </button>
                    ))}
                </div>

                {tab === "levels" && (
                    <div className="space-y-6">
                        {WORLDS.map((w) => (
                            <section key={w.id}>
                                <h2 className="text-2xl font-bold">
                                    <span aria-hidden="true">{w.icon}</span> {w.name}
                                </h2>
                                <p className="text-muted-foreground mb-2">{w.blurb}</p>
                                <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3">
                                    {levelsOf(w.id).map((l) => {
                                        const open = isUnlocked(stars, l.id);
                                        const s = stars[l.id] ?? 0;
                                        return (
                                            <li key={l.id}>
                                                <button
                                                    type="button"
                                                    disabled={!open}
                                                    onClick={() => begin(`Level ${l.id}: ${l.title}`, buildQuestions(l), l)}
                                                    className="card-pop w-full h-full p-3 text-left hover:-translate-y-0.5 transition-transform disabled:opacity-50 disabled:hover:translate-y-0"
                                                >
                                                    <span className="flex items-center justify-between text-sm font-bold">
                                                        <span>{open ? `Level ${l.id}` : "🔒 Locked"}</span>
                                                        <span aria-label={`${s} stars`}>{open ? "⭐".repeat(s) + "☆".repeat(3 - s) : ""}</span>
                                                    </span>
                                                    <span className="block font-bold">{l.title}</span>
                                                    <span lang="ja" className="block text-sm text-muted-foreground">{l.blurb}</span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        ))}
                        <p className="text-sm text-muted-foreground">Get at least one star to open the next level. Romaji here is Hepburn: shi, chi, tsu, fu, ji.</p>
                    </div>
                )}

                {tab === "learn" && (
                    <div>
                        <div className="flex flex-wrap gap-2 mb-3">
                            {(["hira", "kata"] as Script[]).map((s) => (
                                <button
                                    key={s}
                                    type="button"
                                    onClick={() => {
                                        setScript(s);
                                        setSel(KANA.find((k) => k.script === s && k.row === selKana.row && k.romaji === selKana.romaji && k.dupe === selKana.dupe)?.ch ?? sel);
                                        setDrawIt(false);
                                    }}
                                    className={script === s ? pillOn : pill}
                                >
                                    {s === "hira" ? "ひらがな Hiragana" : "カタカナ Katakana"}
                                </button>
                            ))}
                            <span className="w-2" />
                            {(["basic", "voiced", "yoon"] as const).map((g) => (
                                <button
                                    key={g}
                                    type="button"
                                    onClick={() => {
                                        setGroup(g);
                                        const first = KANA.find((k) => k.script === script && (g === "basic" ? k.group === "basic" : g === "voiced" ? k.group === "dakuten" || k.group === "handakuten" : k.group === "yoon"));
                                        if (first) setSel(first.ch);
                                        setDrawIt(false);
                                    }}
                                    className={group === g ? pillOn : pill}
                                >
                                    {GROUP_LABEL[g]}
                                </button>
                            ))}
                        </div>
                        <div className="grid gap-5 md:grid-cols-[1fr_20rem]">
                            <div className="space-y-3">
                                {rowsNow.map((r) => (
                                    <div key={r.id} className="card-pop p-3">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="font-bold">{r.name}</span>
                                            <button type="button" onClick={() => begin(`Quiz: ${r.name}`, practiceQuestions(rowChars(r.id, script), "quiz", 8, rng(clock()), "q"))} className="text-sm font-semibold text-primary hover:underline">
                                                Quiz this row
                                            </button>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {rowChars(r.id, script).map((ch) => {
                                                const k = kanaOf(ch);
                                                return (
                                                    <button
                                                        key={ch}
                                                        type="button"
                                                        onClick={() => {
                                                            setSel(ch);
                                                            setDrawIt(false);
                                                            say(ch);
                                                        }}
                                                        aria-pressed={sel === ch}
                                                        className={`w-16 rounded-xl border-2 py-1 text-center transition-colors ${sel === ch ? "border-primary bg-accent" : "border-border bg-card hover:bg-accent"}`}
                                                    >
                                                        <span lang="ja" className="block text-2xl font-bold leading-tight">{ch}</span>
                                                        <span className="block text-xs text-muted-foreground">{k.romaji}</span>
                                                        {isLearned(progress, ch) && <span className="sr-only">learned</span>}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                                {group === "basic" && (
                                    <div className="card-pop p-4 text-sm space-y-2">
                                        <p><b>ん</b> is a lone “n”. <b>を</b> sounds like “o” and is used for one grammar job.</p>
                                        <p><b>っ</b> (a small tsu) is a short pause that doubles the next consonant: きって is “kitte”.</p>
                                        <p><b>ー</b> in katakana makes a vowel long: コーヒー is “koohii”. In hiragana, long vowels are spelled with extra kana: おう, えい.</p>
                                    </div>
                                )}
                                <div className="card-pop p-4">
                                    <h3 className="font-bold mb-2">👀 Look-alikes</h3>
                                    <ul className="space-y-1 text-sm">
                                        {CONFUSABLES.map((c) => (
                                            <li key={c.id}>
                                                <span lang="ja" className="font-bold text-lg mr-2">{c.chars.join(" ")}</span>
                                                {c.tip}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                            <div className="card-pop p-4 h-fit md:sticky md:top-4">
                                <div className="flex items-center gap-3 mb-2">
                                    <span lang="ja" className="text-6xl font-bold">{sel}</span>
                                    <div>
                                        <p className="text-2xl font-bold">{selKana.romaji}</p>
                                        <p className="text-sm text-muted-foreground">{selRow?.name}</p>
                                    </div>
                                    <button type="button" onClick={() => speakJa(sel)} disabled={muted || !speechOk} aria-label={`Say ${sel}`} className={`ml-auto ${pill} disabled:opacity-40`}>
                                        🔊
                                    </button>
                                </div>
                                {selNote && <p className="mb-2 text-sm">💡 {selNote}</p>}
                                {tip && <p className="mb-2 text-sm">👀 {tip.tip}</p>}
                                <TraceBoard key={`${sel}-${drawIt}`} kana={sel} mode={drawIt ? "draw" : "watch"} />
                                {canTrace(sel) && (
                                    <button type="button" onClick={() => setDrawIt(!drawIt)} className={`mt-2 w-full ${drawIt ? pillOn : pill}`}>
                                        {drawIt ? "👀 Watch again" : "✍ Try drawing it"}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {tab === "practice" && (
                    <div className="card-pop p-5 space-y-4">
                        <div>
                            <p className="font-bold mb-2">Script</p>
                            <div className="flex gap-2">
                                {(["hira", "kata"] as Script[]).map((s) => (
                                    <button key={s} type="button" onClick={() => setPScript(s)} className={pScript === s ? pillOn : pill}>
                                        {s === "hira" ? "ひらがな" : "カタカナ"}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <p className="font-bold mb-2">Which kana</p>
                            <div className="flex flex-wrap gap-2">
                                {(["basic", "voiced", "yoon"] as const).map((g) => (
                                    <button key={g} type="button" onClick={() => setPGroup(g)} className={pGroup === g ? pillOn : pill}>
                                        {GROUP_LABEL[g]}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div>
                            <p className="font-bold mb-2">How</p>
                            <div className="flex flex-wrap gap-2">
                                {([["quiz", "🎯 Pick the answer"], ["type", "⌨ Type romaji"], ["trace", "✍ Draw it"]] as [PracticeMode, string][]).map(([id, label]) => (
                                    <button key={id} type="button" onClick={() => setPMode(id)} className={pMode === id ? pillOn : pill}>
                                        {label}
                                    </button>
                                ))}
                            </div>
                            {pMode === "trace" && pGroup === "yoon" && <p className="text-sm text-muted-foreground mt-2">Blends have two parts, so you can only watch them in Learn. Choose another group to draw.</p>}
                        </div>
                        <button type="button" onClick={startPractice} disabled={pMode === "trace" && pGroup === "yoon"} className="btn-chunky btn-chunky-primary disabled:opacity-50">
                            Start 10 questions
                        </button>
                    </div>
                )}

                {tab === "words" && (
                    <div>
                        <div className="flex flex-wrap gap-2 mb-3">
                            {([["all", "All"], ["hira", "ひらがな"], ["kata", "カタカナ"]] as ["all" | Script, string][]).map(([id, label]) => (
                                <button key={id} type="button" onClick={() => setWScript(id)} className={wScript === id ? pillOn : pill}>
                                    {label}
                                </button>
                            ))}
                            <button type="button" onClick={startWords} className="btn-chunky btn-chunky-primary ml-auto">
                                🎯 Quiz me on 10
                            </button>
                        </div>
                        <ul className="divide-y-2 divide-border rounded-2xl border-2 border-border bg-card">
                            {shownWords.map((w: Word) => (
                                <li key={w.kana} className="flex items-center gap-3 px-4 py-2">
                                    <span lang="ja" className="w-36 text-2xl font-bold">{w.kana}</span>
                                    <span className="w-32 font-semibold">{w.romaji}</span>
                                    <span className="flex-1 min-w-0 text-sm sm:text-base">{w.en}</span>
                                    {isLearned(progress, wordKey(w)) && <span title="Learned">✅</span>}
                                    <button type="button" onClick={() => speakJa(w.kana)} disabled={muted || !speechOk} aria-label={`Say ${w.en}`} className="rounded-full px-2 hover:bg-accent disabled:opacity-30">
                                        🔊
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
        </div>
    );
}
