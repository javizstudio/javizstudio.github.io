"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Vim, keysOf } from "../vim-voyage/engine";
import { newGame, press, starsFor, type Ev, type Game, type Level } from "../vim-voyage/game";
import { fromEvent, labelOf } from "../vim-voyage/keymap";
import { LEVELS, PRACTICE_TEXT, WORLDS, levelsOf } from "../vim-voyage/levels";
import { VoyageSound } from "../vim-voyage/sound";
import CheatSheet from "./vim/CheatSheet";
import KeyPad from "./vim/KeyPad";
import MapView from "./vim/MapView";
import TextView from "./vim/TextView";

type Save = { stars: Record<string, number>; muted: boolean };
type Tab = "adventure" | "practice" | "cheat";

const SAVE_KEY = "vim-voyage-v1";

function modeLabel(v: Vim): string {
    if (v.mode === "insert") return "-- INSERT --";
    if (v.mode === "replace") return "-- REPLACE --";
    if (v.mode === "visual") return v.vmode === "v" ? "-- VISUAL --" : v.vmode === "V" ? "-- VISUAL LINE --" : "-- VISUAL BLOCK --";
    return "";
}

/** The line under the text: mode, the command being typed, recording, messages. */
function StatusLine({ vim, note }: { vim: Vim; note: string }) {
    const cl = vim.cmdline();
    const conf = vim.mode === "confirm" && vim.confirm ? `replace with ${vim.lastSub?.repl ?? ""}? (y/n/a/q/l)` : "";
    const left = cl ? `${cl.prefix}${cl.text}▌` : conf || modeLabel(vim) || (vim.message || note);
    const info = vim.message && (cl || conf || modeLabel(vim)) ? vim.message : "";
    return (
        <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-[#1e293b] px-3 py-1.5 font-mono text-sm text-[#e2e8f0]" aria-live="polite">
            <span className={cl ? "text-[#fde68a]" : modeLabel(vim) ? "font-bold text-[#4ade80]" : "text-[#cbd5e1]"}>{left}</span>
            {info && <span className="text-[#fda4af]">{info}</span>}
            {vim.recReg && <span className="rounded bg-[#be123c] px-1.5 text-xs text-white">recording @{vim.recReg}</span>}
            <span className="ml-auto text-[#94a3b8]">{vim.pending.length > 0 && !cl ? vim.pending.map(labelOf).join("") : ""}</span>
        </div>
    );
}

function Stars({ n, of = 3 }: { n: number; of?: number }) {
    return (
        <span aria-label={`${n} of ${of} stars`}>
            {"⭐".repeat(n)}
            <span className="opacity-30">{"⭐".repeat(of - n)}</span>
        </span>
    );
}

function RegsPanel({ vim }: { vim: Vim }) {
    const names = Object.keys(vim.regs)
        .filter((n) => n !== "\u0001")
        .sort();
    if (names.length === 0) return <p className="text-xs text-muted-foreground">Registers are empty. Yank or delete something.</p>;
    return (
        <div className="grid gap-1 text-xs sm:grid-cols-2">
            {names.map((n) => (
                <div key={n} className="rounded-lg border border-border bg-card px-2 py-1 font-mono">
                    <b>&quot;{n}</b> <span className="text-muted-foreground">{vim.regs[n].type === "l" ? "lines" : vim.regs[n].type === "b" ? "block" : "text"}:</span> {vim.regs[n].lines.join(" ⏎ ").slice(0, 40)}
                </div>
            ))}
        </div>
    );
}

// ---------- one level ----------
function LevelView({ level, best, onBack, onNext, onStars, sound, padOpen, setPadOpen }: { level: Level; best: number; onBack: () => void; onNext: (() => void) | null; onStars: (n: number) => void; sound: VoyageSound; padOpen: boolean; setPadOpen: (b: boolean) => void }) {
    const [game, setGame] = useState<Game>(() => newGame(level));
    const [, setVersion] = useState(0);
    const [focused, setFocused] = useState(false);
    const [demo, setDemo] = useState<{ keys: string[]; i: number } | null>(null);
    const [demoUsed, setDemoUsed] = useState(false);
    const [showTip, setShowTip] = useState(false);
    const [earned, setEarned] = useState(0);
    const area = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const t = setTimeout(() => area.current?.focus(), 50);
        return () => clearTimeout(t);
    }, []);

    function apply(k: string) {
        const evs: Ev[] = press(game, k);
        if (k.length === 1 && game.vim.mode === "insert" && evs.length === 0) sound.play("type");
        else sound.playEvents(evs);
        setVersion((v) => v + 1);
        if (evs.includes("win") && !demoUsed && demo === null) {
            const s = starsFor(level, game.keys);
            setEarned(s);
            onStars(s);
        }
    }

    // the "show me" replay: one key every moment
    useEffect(() => {
        if (!demo) return;
        const t = setTimeout(() => {
            if (demo.i >= demo.keys.length) {
                setDemo(null);
                return;
            }
            apply(demo.keys[demo.i]);
            setDemo({ keys: demo.keys, i: demo.i + 1 });
        }, 420);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [demo]);

    function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        if (e.nativeEvent.isComposing || demo) return;
        const k = fromEvent(e);
        if (!k) return;
        e.preventDefault();
        sound.wake();
        apply(k);
    }
    function restart() {
        setGame(newGame(level));
        setDemo(null);
        setDemoUsed(false);
        setEarned(0);
        setTimeout(() => area.current?.focus(), 0);
    }
    function showMe() {
        setGame(newGame(level));
        setDemoUsed(true);
        setEarned(0);
        setDemo({ keys: keysOf(level.solution), i: 0 });
    }

    const g = game;
    const v = g.vim;
    const done = g.done;
    const known = g.allowed.filter((t) => !["reg_", "visual"].includes(t));
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
            <div className="flex flex-col gap-3">
                <section className="card-pop p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        {WORLDS[level.world - 1].icon} World {level.world}: {WORLDS[level.world - 1].name} · Level {level.id}
                    </p>
                    <h2 className="text-2xl font-extrabold">{level.title}</h2>
                    <p className="mt-1 text-muted-foreground">{level.story}</p>
                    <ul className="mt-3 space-y-1">
                        {level.goals.map((goal) => {
                            const ok = goal.ok(g);
                            return (
                                <li key={goal.text} className={`flex items-center gap-2 text-sm font-semibold ${ok ? "text-[#16a34a]" : ""}`}>
                                    <span aria-hidden>{ok ? "✅" : "⬜"}</span> {goal.text}
                                </li>
                            );
                        })}
                    </ul>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                        <span className="rounded-full border-2 border-border bg-card px-3 py-0.5 font-bold">⌨️ {g.keys} keys</span>
                        <span className="rounded-full border-2 border-border bg-card px-3 py-0.5 font-bold">🎯 par {level.par}</span>
                        {best > 0 && (
                            <span className="rounded-full border-2 border-border bg-card px-3 py-0.5 font-bold">
                                best <Stars n={best} />
                            </span>
                        )}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" onClick={() => setShowTip((s) => !s)} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                            💡 {showTip ? "Hide tip" : "Tip"}
                        </button>
                        <button type="button" onClick={showMe} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" title="Watch one solution. No stars for a level you watched.">
                            👀 Show me
                        </button>
                        <button type="button" onClick={restart} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                            ↺ Restart
                        </button>
                        <button type="button" onClick={onBack} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                            🗺️ Map
                        </button>
                    </div>
                    {showTip && <p className="mt-3 rounded-xl bg-[#fef3c7] p-3 text-sm font-semibold text-[#78350f]">{level.tip}</p>}
                </section>
                <section className="card-pop p-3 text-sm">
                    <p className="font-bold">🎒 Commands you know</p>
                    <p className="mt-1 flex flex-wrap gap-1 font-mono">
                        {known.slice(0, 40).map((t) => (
                            <span key={t} className="rounded bg-muted px-1.5 py-0.5">
                                {t === "count" ? "3×" : t === "C-r" ? "^R" : t}
                            </span>
                        ))}
                        {known.length > 40 && <span className="text-muted-foreground">and {known.length - 40} more</span>}
                    </p>
                    {g.note && <p className="mt-2 rounded-lg bg-[#dcfce7] px-2 py-1 font-semibold text-[#14532d]">{g.note}</p>}
                </section>
            </div>

            <div className="flex min-w-0 flex-col gap-2">
                <div
                    ref={area}
                    tabIndex={0}
                    role="application"
                    aria-label="Vim game. Type here."
                    onKeyDown={onKeyDown}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    className="flex flex-col gap-2 rounded-2xl outline-none"
                >
                    {level.kind === "map" ? <MapView game={g} focused={focused} /> : <TextView vim={v} goal={level.cursorGoal} focused={focused} label="The text to edit" />}
                    <StatusLine vim={v} note="" />
                </div>
                {level.kind === "trial" && level.target && (
                    <div>
                        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Goal text</p>
                        <pre className="overflow-x-auto rounded-xl border-2 border-dashed border-[#4ade80] bg-[#052e16] p-2 font-mono text-sm text-[#bbf7d0]">{level.target.join("\n")}</pre>
                    </div>
                )}
                {level.kind === "trial" && level.cursorGoal && <p className="text-xs font-semibold text-muted-foreground">The green box marks where the cursor must end.</p>}
                {level.showRegs && <RegsPanel vim={v} />}
                <p className="text-xs text-muted-foreground">
                    {focused ? "Typing goes to Vim. " : "👆 Click the game, then type. "}
                    {demo ? "Watching the demo…" : "Esc leaves Insert mode. Your keys count for the stars."}
                </p>
                {done && (
                    <section className="card-pop flex flex-wrap items-center gap-3 p-4" role="status">
                        <div className="flex-1">
                            <p className="text-xl font-extrabold">{demoUsed ? "That was the demo!" : "Level complete! 🎉"}</p>
                            {demoUsed ? <p className="text-sm text-muted-foreground">You watched, so no stars this time. Press Restart and try it yourself.</p> : <p className="text-lg"><Stars n={earned || starsFor(level, g.keys)} /> <span className="text-sm text-muted-foreground">{g.keys} keys, par {level.par}</span></p>}
                        </div>
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            ↺ Again
                        </button>
                        {onNext ? (
                            <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary">
                                Next ▶
                            </button>
                        ) : (
                            <button type="button" onClick={onBack} className="btn-chunky btn-chunky-primary">
                                🗺️ Map
                            </button>
                        )}
                    </section>
                )}
                <button type="button" onClick={() => setPadOpen(!padOpen)} className="self-start rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-expanded={padOpen}>
                    ⌨️ {padOpen ? "Hide key pad" : "Show key pad (for phones)"}
                </button>
                {padOpen && !demo && (
                    <KeyPad
                        onKey={(k) => {
                            sound.wake();
                            apply(k);
                        }}
                    />
                )}
            </div>
        </div>
    );
}

// ---------- the free practice buffer ----------
function Practice({ padOpen, setPadOpen }: { padOpen: boolean; setPadOpen: (b: boolean) => void }) {
    const [vim, setVim] = useState(() => new Vim(PRACTICE_TEXT));
    const [, setVersion] = useState(0);
    const [focused, setFocused] = useState(false);
    const area = useRef<HTMLDivElement>(null);
    function apply(k: string) {
        vim.key(k);
        setVersion((v) => v + 1);
    }
    return (
        <div className="mx-auto flex max-w-3xl flex-col gap-3">
            <section className="card-pop p-4">
                <h2 className="text-2xl font-extrabold">🧪 Practice buffer</h2>
                <p className="text-muted-foreground">Every command works here. Try anything from the cheat sheet. If you quit with :q, press Reset.</p>
                <div className="mt-2 flex gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setVim(new Vim(PRACTICE_TEXT));
                            setTimeout(() => area.current?.focus(), 0);
                        }}
                        className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent"
                    >
                        ↺ Reset
                    </button>
                    <button type="button" onClick={() => setPadOpen(!padOpen)} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-expanded={padOpen}>
                        ⌨️ {padOpen ? "Hide key pad" : "Key pad"}
                    </button>
                </div>
            </section>
            <div
                ref={area}
                tabIndex={0}
                role="application"
                aria-label="Practice buffer. Type here."
                onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    const k = fromEvent(e);
                    if (!k) return;
                    e.preventDefault();
                    apply(k);
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                className="flex flex-col gap-2 rounded-2xl outline-none"
            >
                <TextView vim={vim} focused={focused} label="Practice text" />
                <StatusLine vim={vim} note={vim.exited ? "Vim has quit. Press Reset." : ""} />
            </div>
            <RegsPanel vim={vim} />
            {padOpen && <KeyPad onKey={apply} />}
        </div>
    );
}

// ---------- the world map ----------
function WorldMap({ save, onPick }: { save: Save; onPick: (id: string) => void }) {
    return (
        <div className="grid gap-4 md:grid-cols-2">
            {WORLDS.map((w) => {
                const ls = levelsOf(w.id);
                const got = ls.reduce((a, l) => a + (save.stars[l.id] ?? 0), 0);
                return (
                    <section key={w.id} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.name} <span className="ml-1 text-sm font-semibold text-muted-foreground">⭐ {got}/{ls.length * 3}</span>
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {ls.map((l) => (
                                <button key={l.id} type="button" onClick={() => onPick(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                    <span className="w-9 font-mono text-xs text-muted-foreground">{l.id}</span>
                                    <span aria-hidden>{l.kind === "map" ? "🗺️" : "📝"}</span>
                                    <span className="flex-1">{l.title}</span>
                                    <Stars n={save.stars[l.id] ?? 0} />
                                </button>
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}

export default function VimVoyage() {
    const [save, setSave] = useState<Save>({ stars: {}, muted: false });
    const [loaded, setLoaded] = useState(false);
    const [tab, setTab] = useState<Tab>("adventure");
    const [levelId, setLevelId] = useState<string | null>(null);
    const [padOpen, setPadOpen] = useState(false);
    const [sound] = useState(() => new VoyageSound());

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Save | null;
                if (s && typeof s === "object" && s.stars) {
                    setSave({ stars: s.stars, muted: !!s.muted });
                    sound.setMuted(!!s.muted);
                }
            } catch {
                /* ignore broken saves */
            }
            // phones and tablets have no keyboard: open the key pad
            if (typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches) setPadOpen(true);
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, [sound]);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    }, [save, loaded]);

    const level = LEVELS.find((l) => l.id === levelId) ?? null;
    const total = Object.values(save.stars).reduce((a, b) => a + b, 0);
    const idx = level ? LEVELS.indexOf(level) : -1;
    const next = idx >= 0 && idx + 1 < LEVELS.length ? LEVELS[idx + 1] : null;

    return (
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🦊 Vim Voyage</h1>
                    <p className="text-muted-foreground">Learn Vim by playing. The cursor is your hero, and every key you learn opens a new path.</p>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            const muted = !save.muted;
                            sound.setMuted(muted);
                            if (!muted) {
                                sound.wake();
                                sound.play("gem");
                            }
                            setSave((s) => ({ ...s, muted }));
                        }}
                        aria-pressed={!save.muted}
                        title={save.muted ? "Sound is off" : "Sound is on"}
                        className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent"
                    >
                        {save.muted ? "🔇" : "🔊"}
                    </button>
                </div>
            </header>
            <nav className="flex flex-wrap gap-2" aria-label="Sections">
                {(
                    [
                        ["adventure", "🗺️ Adventure"],
                        ["practice", "🧪 Practice"],
                        ["cheat", "📖 Cheat sheet"],
                    ] as const
                ).map(([id, text]) => (
                    <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id} className={`rounded-full border-2 px-4 py-1.5 font-semibold ${tab === id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"}`}>
                        {text}
                    </button>
                ))}
            </nav>
            {tab === "cheat" && <CheatSheet />}
            {tab === "practice" && <Practice padOpen={padOpen} setPadOpen={setPadOpen} />}
            {tab === "adventure" &&
                (level ? (
                    <LevelView
                        key={level.id}
                        level={level}
                        best={save.stars[level.id] ?? 0}
                        onBack={() => setLevelId(null)}
                        onNext={next ? () => setLevelId(next.id) : null}
                        onStars={(n) => setSave((s) => ({ ...s, stars: { ...s.stars, [level.id]: Math.max(s.stars[level.id] ?? 0, n) } }))}
                        sound={sound}
                        padOpen={padOpen}
                        setPadOpen={setPadOpen}
                    />
                ) : (
                    <WorldMap save={save} onPick={setLevelId} />
                ))}
        </div>
    );
}
