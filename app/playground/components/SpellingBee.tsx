"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
    check,
    blanked,
    describeDiff,
    diff,
    dueItems,
    grade,
    hintText,
    isHomophone,
    learnedCount,
    lettersRight,
    pickSession,
    requeue,
    reviewSession,
    sentenceOf,
    spellingOf,
    spokenSentence,
    starsFor,
    type Cell,
    type Item,
    type Progress,
    type Region,
} from "../spelling-bee/engine";
import { ALL_ITEMS, LEVELS, WORLDS, levelById, type Level } from "../spelling-bee/levels";
import { buzz, chime, pop, unlock } from "../spelling-bee/sound";
import BeeScene, { type BeeMood } from "./spelling/BeeScene";
import DiffRow, { TypedBoxes } from "./spelling/DiffRow";
import LetterKeyboard from "./spelling/LetterKeyboard";
import RuleCard from "./spelling/RuleCard";

const SAVE_KEY = "spelling-bee-v1";
type Accent = "en-GB" | "en-US";
type Saved = { progress: Progress; stars: Record<string, number>; sound: boolean; voice: boolean; accent: Accent; region: Region };
type Session = { title: string; levelId: string | null; queue: Item[]; at: number; total: number; slips: string[]; requeued: string[] };
type Turn = { typed: string; wrongs: number; hint: number; phase: "ask" | "right" | "reveal"; diff: Cell[] | null; note: string };
const FRESH: Turn = { typed: "", wrongs: 0, hint: 0, phase: "ask", diff: null, note: "" };
const MAX_TRIES = 3;
const MAX_LETTERS = 24;
const ALL_LIST = [...ALL_ITEMS.values()];
const noopSubscribe = () => () => {};
/** The time, read only in event handlers and effects (never while rendering) */
const clock = () => Date.now();

// ---------- speech: the browser's own voice, no network needed ----------
function say(parts: { text: string; rate: number }[], accent: Accent, onTalking: (talking: boolean) => void) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const voices = synth.getVoices();
    const want = accent.toLowerCase();
    const voice = voices.find((v) => v.lang.replace("_", "-").toLowerCase() === want) ?? voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    parts.forEach((p, i) => {
        const u = new SpeechSynthesisUtterance(p.text);
        u.lang = accent;
        if (voice) u.voice = voice;
        u.rate = p.rate;
        if (i === 0) u.onstart = () => onTalking(true);
        if (i === parts.length - 1) {
            u.onend = () => onTalking(false);
            u.onerror = () => onTalking(false);
        }
        synth.speak(u);
    });
}
const NORMAL = 0.85;
const SLOW = 0.5;

function Toggle({ on, onClick, children, label }: { on: boolean; onClick: () => void; children: React.ReactNode; label: string }) {
    return (
        <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClick}
            aria-pressed={on}
            aria-label={label}
            className={`rounded-full border-2 px-3 py-1 text-sm font-bold ${on ? "border-[#d97706] bg-[#fde68a] text-[#451a03]" : "border-border bg-card text-muted-foreground"}`}
        >
            {children}
        </button>
    );
}
function Segment<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; text: string }[]; onChange: (v: T) => void; label: string }) {
    return (
        <span className="inline-flex items-center gap-1 text-sm font-bold" role="group" aria-label={label}>
            <span className="text-muted-foreground">{label}</span>
            {options.map((o) => (
                <button
                    key={o.id}
                    type="button"
                    onClick={() => onChange(o.id)}
                    aria-pressed={value === o.id}
                    className={`rounded-full border-2 px-2.5 py-0.5 ${value === o.id ? "border-[#d97706] bg-[#fde68a] text-[#451a03]" : "border-border bg-card"}`}
                >
                    {o.text}
                </button>
            ))}
        </span>
    );
}
function Bar({ value, max, colour }: { value: number; max: number; colour: string }) {
    return (
        <span className="block h-2 overflow-hidden rounded-full bg-accent" aria-hidden="true">
            <span className="block h-full rounded-full transition-all" style={{ width: `${(100 * value) / Math.max(1, max)}%`, background: colour }} />
        </span>
    );
}

export default function SpellingBee() {
    const [progress, setProgress] = useState<Progress>({});
    const [stars, setStars] = useState<Record<string, number>>({});
    const [soundOn, setSoundOn] = useState(true);
    const [voiceOn, setVoiceOn] = useState(true);
    const [accent, setAccent] = useState<Accent>("en-GB");
    const [region, setRegion] = useState<Region>("uk");
    const [loaded, setLoaded] = useState(false);
    const [now, setNow] = useState(0);
    const [screen, setScreen] = useState<"map" | "rule" | "play" | "done">("map");
    const [levelId, setLevelId] = useState<string | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [turn, setTurn] = useState<Turn>(FRESH);
    const [talking, setTalking] = useState(false);
    const canSpeak = useSyncExternalStore(
        noopSubscribe,
        () => "speechSynthesis" in window,
        () => false, // server render: hide sound until the browser confirms support
    );
    const hearing = canSpeak && voiceOn;

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Saved> | null;
                if (s?.progress) setProgress(s.progress);
                if (s?.stars) setStars(s.stars);
                if (typeof s?.sound === "boolean") setSoundOn(s.sound);
                if (typeof s?.voice === "boolean") setVoiceOn(s.voice);
                if (s?.accent === "en-GB" || s?.accent === "en-US") setAccent(s.accent);
                if (s?.region === "uk" || s?.region === "us") setRegion(s.region);
            } catch {
                /* ignore a broken save */
            }
            setNow(clock());
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify({ progress, stars, sound: soundOn, voice: voiceOn, accent, region } satisfies Saved));
    }, [loaded, progress, stars, soundOn, voiceOn, accent, region]);

    const level: Level | undefined = levelId ? levelById(levelId) : undefined;
    const item = session ? session.queue[session.at] : undefined;
    const target = item ? spellingOf(item, region) : "";
    const dueNow = now ? dueItems(progress, ALL_LIST, now) : [];

    // ---------- speaking ----------
    function speakItem(it: Item, slow = false) {
        if (!hearing) return;
        const rate = slow ? SLOW : NORMAL;
        const word = spellingOf(it, region);
        if (isHomophone(it)) say([{ text: spokenSentence(it, region), rate: 0.8 }], accent, setTalking);
        else say([{ text: word, rate }, { text: sentenceOf(it, region), rate: 0.8 }, { text: word, rate }], accent, setTalking);
    }
    function speakWord(slow: boolean) {
        if (!item || !hearing) return;
        if (isHomophone(item)) return speakItem(item);
        say([{ text: target, rate: slow ? SLOW : NORMAL }], accent, setTalking);
    }
    function speakSentence() {
        if (!item || !hearing) return;
        say([{ text: spokenSentence(item, region), rate: 0.8 }], accent, setTalking);
    }

    // ---------- starting and ending a round ----------
    function begin(title: string, id: string | null, items: Item[]) {
        if (!items.length) return;
        unlock();
        setNow(clock());
        setSession({ title, levelId: id, queue: items, at: 0, total: items.length, slips: [], requeued: [] });
        setTurn(FRESH);
        setScreen("play");
        speakItem(items[0]);
    }
    function openLevel(id: string) {
        setLevelId(id);
        setScreen("rule");
    }
    function playLevel(l: Level) {
        begin(l.title, l.id, pickSession(l.items, progress, clock(), clock()));
    }
    function playReview() {
        setLevelId(null);
        begin("Review", null, reviewSession(progress, ALL_LIST, clock()));
    }
    function next() {
        if (!session) return;
        const at = session.at + 1;
        if (at >= session.queue.length) {
            const s = starsFor(session.slips.length, session.total);
            if (session.levelId) {
                const id = session.levelId;
                setStars((old) => ({ ...old, [id]: Math.max(old[id] ?? 0, s) }));
            }
            setNow(clock());
            setScreen("done");
            return;
        }
        setSession({ ...session, at });
        setTurn(FRESH);
        speakItem(session.queue[at]);
    }

    // ---------- typing ----------
    function addLetter(ch: string) {
        setTurn((t) => (t.phase === "ask" && t.typed.length < MAX_LETTERS ? { ...t, typed: t.typed + ch } : t));
    }
    function backspace() {
        setTurn((t) => (t.phase === "ask" ? { ...t, typed: t.typed.slice(0, -1) } : t));
    }
    function submit() {
        if (!session || !item) return;
        if (turn.phase !== "ask") return next();
        if (!turn.typed.trim()) return;
        unlock();
        const result = check(turn.typed, item, region);
        if (result !== "wrong") {
            if (soundOn) {
                for (let i = 0; i < target.length; i++) pop(i, i * 0.05);
                chime(target.length * 0.05 + 0.05);
            }
            const clean = turn.wrongs === 0 && turn.hint < 2;
            if (clean) setProgress((p) => grade(p, item.id, true, clock()));
            else if (turn.wrongs === 0 && !session.slips.includes(item.id)) setSession({ ...session, slips: [...session.slips, item.id] });
            const other = region === "uk" ? "US" : "UK";
            const here = region === "uk" ? "UK" : "US";
            setTurn({ ...turn, phase: "right", diff: null, note: result === "other" ? `That is the ${other} spelling, so it counts. In ${here} English it is "${target}".` : "" });
            return;
        }
        const cells = diff(turn.typed, target);
        if (soundOn) {
            buzz();
            let k = 0;
            cells.forEach((c) => {
                if (c.op === "match") pop(k++, 0.3 + k * 0.06);
            });
        }
        const wrongs = turn.wrongs + 1;
        if (turn.wrongs === 0) {
            // a missed word goes back to box 1 and comes back a few words later
            setProgress((p) => grade(p, item.id, false, clock()));
            const again = !session.requeued.includes(item.id);
            setSession({
                ...session,
                queue: again ? requeue(session.queue, session.at, item) : session.queue,
                slips: session.slips.includes(item.id) ? session.slips : [...session.slips, item.id],
                requeued: again ? [...session.requeued, item.id] : session.requeued,
            });
        }
        const out = wrongs >= MAX_TRIES;
        setTurn({ ...turn, typed: "", wrongs, diff: cells, phase: out ? "reveal" : "ask", note: "" });
        if (out) speakWord(true);
    }
    // the real keyboard
    const onKey = (e: KeyboardEvent) => {
        if (screen !== "play" || e.ctrlKey || e.metaKey || e.altKey) return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "TEXTAREA") return;
        if (e.key === "Enter") {
            e.preventDefault();
            submit();
        } else if (e.key === "Backspace") {
            e.preventDefault();
            backspace();
        } else if (/^[a-zA-Z']$/.test(e.key) || e.key === "\u2019") {
            e.preventDefault();
            addLetter(e.key === "\u2019" ? "'" : e.key.toLowerCase());
        }
    };
    useEffect(() => {
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    });

    // ---------- shared pieces ----------
    const top = (
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="min-w-0">
                <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <h1 className="text-2xl font-extrabold sm:text-3xl">🐝 Spelling Bee</h1>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
                <Toggle on={soundOn} onClick={() => { unlock(); setSoundOn(!soundOn); }} label={soundOn ? "Sound effects on" : "Sound effects off"}>
                    {soundOn ? "🔊 Sounds" : "🔇 Sounds"}
                </Toggle>
                {canSpeak && (
                    <Toggle on={voiceOn} onClick={() => setVoiceOn(!voiceOn)} label={voiceOn ? "The bee's voice is on" : "The bee's voice is off"}>
                        {voiceOn ? "🗣️ Voice" : "🤐 Voice"}
                    </Toggle>
                )}
            </div>
        </header>
    );
    const options = (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {canSpeak && (
                <Segment
                    label="Voice"
                    value={accent}
                    onChange={setAccent}
                    options={[
                        { id: "en-GB", text: "UK" },
                        { id: "en-US", text: "US" },
                    ]}
                />
            )}
            <Segment
                label="Spelling"
                value={region}
                onChange={setRegion}
                options={[
                    { id: "uk", text: "UK" },
                    { id: "us", text: "US" },
                ]}
            />
        </div>
    );

    // ---------- the map ----------
    if (screen === "map" || (screen === "rule" && !level)) {
        const learned = learnedCount(progress, ALL_LIST);
        const starTotal = Object.values(stars).reduce((a, b) => a + b, 0);
        return (
            <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-3 py-5">
                {top}
                {options}
                <div className="card-pop flex flex-wrap items-center gap-3 p-4">
                    <BeeScene mood="idle" className="w-40 shrink-0" />
                    <div className="min-w-0 flex-1">
                        <p className="text-lg font-bold">Bzz! Listen to the word, then spell it.</p>
                        <p className="text-sm text-muted-foreground">
                            ⭐ {starTotal} / {LEVELS.length * 3} · 🍯 {learned} of {ALL_LIST.length} words learned
                        </p>
                        {!canSpeak && <p className="mt-1 text-sm font-semibold text-[#b45309]">This browser cannot talk, so the bee shows a sentence with a gap instead.</p>}
                    </div>
                    <button
                        type="button"
                        onClick={playReview}
                        disabled={!dueNow.length}
                        className="btn-chunky btn-chunky-sunny disabled:opacity-50"
                    >
                        🔁 Review {dueNow.length ? `(${dueNow.length} due)` : "(none due)"}
                    </button>
                </div>
                {WORLDS.map((w) => (
                    <section key={w.id} className="card-pop p-4" style={{ ["--card-edge" as string]: w.colour }}>
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.name}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {LEVELS.filter((l) => l.world === w.id).map((l) => {
                                const s = stars[l.id] ?? 0;
                                const got = learnedCount(progress, l.items);
                                return (
                                    <button key={l.id} type="button" onClick={() => openLevel(l.id)} className="rounded-xl border-2 border-border bg-card px-3 py-2 text-left hover:bg-accent">
                                        <span className="flex items-center gap-2 font-semibold">
                                            <span className="flex-1">{l.title}</span>
                                            <span aria-label={`${s} of 3 stars`} className="shrink-0 text-sm">
                                                {"⭐".repeat(s)}
                                                <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                                            </span>
                                        </span>
                                        <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                                            <span className="shrink-0">{l.year}</span>
                                            <span className="flex-1">
                                                <Bar value={got} max={l.items.length} colour={w.colour} />
                                            </span>
                                            <span className="shrink-0">
                                                {got}/{l.items.length}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
                <p className="text-xs text-muted-foreground">
                    The Years 3 to 6 word lists come from the English appendix 1: Spelling of the National curriculum in England (GOV.UK). Crown copyright, used under the Open Government Licence v3.0.
                </p>
            </div>
        );
    }

    // ---------- the rule card ----------
    if (screen === "rule" && level) {
        const world = WORLDS[level.world];
        return (
            <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-3 py-5">
                {top}
                <p className="text-sm font-bold" style={{ color: world.colour }}>
                    {world.icon} {world.name} · {level.title}
                </p>
                <RuleCard heading={level.rule.heading} text={level.rule.text} examples={level.rule.examples} year={level.year} />
                {options}
                <p className="text-sm text-muted-foreground">
                    {level.items.length > 12 ? "You get 10 words each round. The bee picks the ones you need most." : `${level.items.length} words in this round.`}
                </p>
                <div className="flex flex-wrap gap-3">
                    <button type="button" className="btn-chunky btn-chunky-primary" onClick={() => playLevel(level)} autoFocus>
                        🐝 Let&apos;s spell!
                    </button>
                    <button type="button" className="btn-chunky btn-chunky-sunny" onClick={() => setScreen("map")}>
                        Back to the map
                    </button>
                </div>
            </div>
        );
    }

    // ---------- the end of a round ----------
    if (screen === "done" && session) {
        const s = starsFor(session.slips.length, session.total);
        const slipItems = session.slips.map((id) => ALL_ITEMS.get(id)).filter((x): x is Item => !!x);
        const i = level ? LEVELS.indexOf(level) : -1;
        const nextLevel = i >= 0 && i + 1 < LEVELS.length ? LEVELS[i + 1] : undefined;
        return (
            <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-3 py-5">
                {top}
                <div className="card-pop p-5 text-center">
                    <BeeScene mood="happy" className="mx-auto w-full max-w-xs" />
                    <h2 className="mt-2 text-2xl font-extrabold">{s === 3 ? "A perfect round!" : "Round done!"}</h2>
                    <p className="text-3xl" aria-label={`${s} of 3 stars`}>
                        {"⭐".repeat(s)}
                        <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                    </p>
                    <p className="mt-1 text-muted-foreground">
                        {session.total - session.slips.length} of {session.total} words spelled right first time.
                    </p>
                    {slipItems.length > 0 && (
                        <div className="mt-3">
                            <p className="font-bold">Words to practise again:</p>
                            <ul className="mt-1 flex flex-wrap justify-center gap-2">
                                {slipItems.map((w) => (
                                    <li key={w.id} className="rounded-full border-2 border-[#d97706] bg-[#fde68a] px-3 py-1 text-lg font-extrabold text-[#451a03]">
                                        {spellingOf(w, region)}
                                    </li>
                                ))}
                            </ul>
                            <p className="mt-1 text-sm text-muted-foreground">They will come back in a Review round.</p>
                        </div>
                    )}
                </div>
                <div className="flex flex-wrap justify-center gap-3">
                    {level && (
                        <button type="button" className="btn-chunky btn-chunky-primary" onClick={() => playLevel(level)}>
                            🔁 Another round
                        </button>
                    )}
                    {nextLevel && (
                        <button type="button" className="btn-chunky btn-chunky-sunny" onClick={() => openLevel(nextLevel.id)}>
                            Next level →
                        </button>
                    )}
                    <button type="button" className="btn-chunky btn-chunky-sunny" onClick={() => setScreen("map")}>
                        🗺️ Map
                    </button>
                </div>
            </div>
        );
    }

    // ---------- a word ----------
    if (!session || !item) return null;
    const homophone = isHomophone(item);
    const mood: BeeMood = turn.phase === "right" ? "happy" : talking ? "talk" : turn.diff ? "oops" : "idle";
    const showSentence = homophone || !hearing || turn.wrongs > 0 || turn.phase !== "ask";
    const blank = blanked(item, region);
    const full = sentenceOf(item, region);
    const done = turn.phase !== "ask";
    const small = "rounded-full border-2 border-border bg-card px-3 py-1.5 text-sm font-bold hover:bg-accent disabled:opacity-40 touch-manipulation";
    const keep = (e: React.MouseEvent) => e.preventDefault();
    return (
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-2 text-sm">
                <button type="button" className="font-semibold text-primary hover:underline" onClick={() => { window.speechSynthesis?.cancel(); setScreen("map"); }}>
                    ← Map
                </button>
                <span className="font-bold">{session.title}</span>
                <span className="ml-auto text-muted-foreground">
                    Word {Math.min(session.at + 1, session.queue.length)} of {session.queue.length}
                </span>
                <Toggle on={soundOn} onClick={() => { unlock(); setSoundOn(!soundOn); }} label={soundOn ? "Sound effects on" : "Sound effects off"}>
                    {soundOn ? "🔊" : "🔇"}
                </Toggle>
                {canSpeak && (
                    <Toggle on={voiceOn} onClick={() => setVoiceOn(!voiceOn)} label={voiceOn ? "The bee's voice is on" : "The bee's voice is off"}>
                        {voiceOn ? "🗣️" : "🤐"}
                    </Toggle>
                )}
            </div>
            <Bar value={session.at} max={session.queue.length} colour="#f59e0b" />

            <div className="card-pop p-3">
                <BeeScene mood={mood} className="mx-auto w-full max-w-sm" />
                <div className="mt-2 text-center" aria-live="polite">
                    {showSentence ? (
                        <p className="text-xl font-bold sm:text-2xl">{done ? full : blank}</p>
                    ) : (
                        <p className="text-xl font-bold sm:text-2xl">Listen, then type the word.</p>
                    )}
                    {homophone && !done && (
                        <p className="mt-2 flex flex-wrap justify-center gap-2">
                            {item.choices!.map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    onMouseDown={keep}
                                    onClick={() => setTurn((t) => ({ ...t, typed: spellingOfWord(c, region) }))}
                                    className="rounded-full border-2 border-[#d97706] bg-[#fef3c7] px-3 py-1 text-lg font-extrabold text-[#451a03] hover:bg-[#fde68a]"
                                >
                                    {spellingOfWord(c, region)}
                                </button>
                            ))}
                        </p>
                    )}
                    {homophone && !done && <p className="mt-1 text-sm text-muted-foreground">Which word fits the gap? Tap one or type it.</p>}
                </div>
            </div>

            {turn.phase === "right" ? (
                <div className="rounded-2xl border-4 border-[#16a34a] bg-[#dcfce7] p-3 text-center text-[#14532d]">
                    <p className="text-2xl font-extrabold">🍯 {target}</p>
                    <p className="font-bold">{turn.wrongs === 0 && turn.hint < 2 ? "Right! Sweet as honey." : "Right! Well done for sticking with it."}</p>
                    {turn.note && <p className="mt-1 text-sm">{turn.note}</p>}
                </div>
            ) : turn.phase === "reveal" ? (
                <div className="rounded-2xl border-4 border-[#d97706] bg-[#fef3c7] p-3 text-center text-[#451a03]">
                    <p className="font-bold">Here is the word. Look at it, then say it out loud.</p>
                    <p className="text-3xl font-extrabold tracking-wide">{target}</p>
                    <p className="text-sm">The bee will bring it back in a few words.</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {turn.diff && (
                        <div className="rounded-2xl border-2 border-border bg-card p-2 text-center">
                            <DiffRow cells={turn.diff} />
                            <p className="mt-1 text-sm font-semibold">{describeDiff(turn.diff)}</p>
                            <p className="text-sm text-muted-foreground">
                                Try again ({MAX_TRIES - turn.wrongs} {MAX_TRIES - turn.wrongs === 1 ? "try" : "tries"} left). You can do it!
                            </p>
                        </div>
                    )}
                    {turn.hint > 0 && (
                        <p className="text-center font-mono text-2xl font-bold tracking-widest" aria-label={`Hint: ${target.length} letters`}>
                            💡 {hintText(target, turn.hint)}
                        </p>
                    )}
                    <TypedBoxes typed={turn.typed} slots={turn.hint > 0 ? target.length : 0} />
                </div>
            )}
            {turn.diff && turn.phase === "reveal" && (
                <div className="rounded-2xl border-2 border-border bg-card p-2 text-center">
                    <DiffRow cells={turn.diff} />
                    <p className="mt-1 text-sm">
                        {lettersRight(turn.diff)} of {target.length} letters were in the right place last time.
                    </p>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2">
                <button type="button" onMouseDown={keep} onClick={() => speakWord(false)} disabled={!hearing} className={small}>
                    🔊 Hear again
                </button>
                <button type="button" onMouseDown={keep} onClick={() => speakWord(true)} disabled={!hearing} className={small}>
                    🐢 Slower
                </button>
                <button type="button" onMouseDown={keep} onClick={speakSentence} disabled={!hearing} className={small}>
                    📖 Sentence
                </button>
                <button type="button" onMouseDown={keep} onClick={() => setTurn((t) => ({ ...t, hint: Math.min(3, t.hint + 1) }))} disabled={done || turn.hint >= 3} className={small}>
                    💡 Hint
                </button>
            </div>

            <LetterKeyboard
                onLetter={addLetter}
                onBackspace={backspace}
                onEnter={submit}
                enterLabel={done ? "Next →" : turn.diff ? "Try again ✓" : "Check ✓"}
            />
            <p className="text-center text-xs text-muted-foreground">You can also use your keyboard. Press Enter to check.</p>
        </div>
    );
}

/** A choice button shows the word in the chosen spelling (they are all everyday words, so only the variant list matters) */
function spellingOfWord(word: string, region: Region): string {
    return spellingOf({ id: word, word, sentence: "" }, region);
}
