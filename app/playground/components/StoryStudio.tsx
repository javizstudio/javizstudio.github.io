"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { emptyProgram, type Program } from "../story-studio/blocks";
import { programSize } from "../story-studio/edit";
import { FREE_ALLOW, FREE_SPRITES, LEVELS, WORLDS, levelsOfWorld, starsFor, type Level } from "../story-studio/levels";
import { MAX_FRAMES, type SpriteSetup } from "../story-studio/runtime";
import { EMPTY_SAVE, SAVE_KEY, parseSave, serializeSave, type Save } from "../story-studio/save";
import { setSoundOn, sfx, unlockAudio } from "../story-studio/sound";
import { Stage } from "./story/Stage";
import { useRunner } from "./story/useRunner";
import { Workshop } from "./story/Workshop";

type Screen = { kind: "map" } | { kind: "level"; id: number } | { kind: "free" };

const CONFETTI = Array.from({ length: 46 }, (_, i) => ({
    left: (i * 37 + 11) % 100,
    delay: ((i * 53) % 12) / 10,
    dur: 2.2 + ((i * 7) % 6) / 4,
    color: ["#f43f5e", "#facc15", "#22c55e", "#38bdf8", "#a855f7", "#fb923c"][i % 6],
    size: 8 + (i % 4) * 3,
    spin: i % 2 ? 1 : -1,
}));

function Confetti() {
    return (
        <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden>
            <style>{`@keyframes ss-fall { 0% { transform: translateY(-8vh) rotate(0); opacity: 1; } 100% { transform: translateY(108vh) rotate(var(--spin)); opacity: 1; } }`}</style>
            {CONFETTI.map((c, i) => (
                <span key={i} className="absolute top-0 block rounded-sm" style={{ left: `${c.left}%`, width: c.size, height: c.size * 1.5, background: c.color, animation: `ss-fall ${c.dur}s ${c.delay}s linear infinite`, ["--spin" as string]: `${c.spin * 720}deg` }} />
            ))}
        </div>
    );
}

function Stars({ n, size = "text-2xl" }: { n: number; size?: string }) {
    return (
        <span className={`${size} tracking-tight`} aria-label={`${n} of 3 stars`}>
            {[1, 2, 3].map((i) => (
                <span key={i} className={i <= n ? "" : "opacity-25 grayscale"}>
                    ⭐
                </span>
            ))}
        </span>
    );
}

function SoundToggle({ on, onClick }: { on: boolean; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} aria-label="Sound" aria-pressed={on} className="h-12 w-12 shrink-0 rounded-full border-4 border-[#cbd5e1] bg-white text-2xl shadow active:scale-95">
            {on ? "🔊" : "🔇"}
        </button>
    );
}

const DPAD: { k: string; label: string; cls: string }[] = [
    { k: "up", label: "⬆️", cls: "col-start-2 row-start-1" },
    { k: "left", label: "⬅️", cls: "col-start-1 row-start-2" },
    { k: "down", label: "⬇️", cls: "col-start-2 row-start-2" },
    { k: "right", label: "➡️", cls: "col-start-3 row-start-2" },
];

function DPad({ onKey }: { onKey: (k: string, down: boolean) => void }) {
    return (
        <div className="mx-auto grid w-44 grid-cols-3 gap-1.5" aria-label="Arrow buttons">
            {DPAD.map((d) => (
                <button
                    key={d.k}
                    type="button"
                    aria-label={d.k}
                    onPointerDown={(e) => (e.preventDefault(), onKey(d.k, true))}
                    onPointerUp={() => onKey(d.k, false)}
                    onPointerLeave={() => onKey(d.k, false)}
                    onPointerCancel={() => onKey(d.k, false)}
                    className={`h-14 touch-none rounded-2xl border-4 border-[#cbd5e1] bg-white text-2xl shadow active:bg-[#fde68a] ${d.cls}`}
                >
                    {d.label}
                </button>
            ))}
        </div>
    );
}

/** The full-screen "play my story" view. */
function Theater({ setups, program, onClose }: { setups: SpriteSetup[]; program: Program; onClose: () => void }) {
    const run = useRunner({ setups, program, maxFrames: MAX_FRAMES });
    const hasKeys = JSON.stringify(program).includes('"ifkey"');
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    return (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#0f172a]" role="dialog" aria-label="Play my story">
            <div className="flex items-center gap-2 p-2">
                <button type="button" onClick={onClose} aria-label="Close" className="h-12 rounded-full bg-white px-4 text-xl font-black active:scale-95">
                    ✕
                </button>
                <div className="flex-1 text-center text-lg font-black text-white">🎬 My story</div>
                <button type="button" onClick={run.start} aria-label={run.phase === "edit" ? "Play" : "Play again"} className="h-12 rounded-full bg-[#22c55e] px-5 text-xl font-black text-white shadow-[0_4px_0_#15803d] active:translate-y-1">
                    {run.phase === "edit" ? "▶" : "🔁"}
                </button>
            </div>
            <div className="flex flex-1 items-center justify-center p-2">
                <div className="relative" style={{ width: "min(100%, calc((100dvh - 130px) * 4 / 3))" }}>
                    <Stage snap={run.snap} setups={setups} onTap={run.phase === "running" ? run.tap : undefined} showScore={JSON.stringify(program).includes("score")} />
                    {run.phase === "edit" && (
                        <button type="button" onClick={run.start} aria-label="Play my story" className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/30 text-8xl text-white">
                            ▶
                        </button>
                    )}
                </div>
            </div>
            <div className="min-h-[72px] p-2">{run.phase === "running" && hasKeys ? <DPad onKey={run.key} /> : <div className="text-center text-sm font-bold text-[#94a3b8]">Tap the friends. Press Esc to leave.</div>}</div>
        </div>
    );
}

type PlayProps = {
    level: Level | null;
    save: Save;
    onToggleSound: () => void;
    onWin: (id: number, stars: number) => void;
    onProject: (p: Program) => void;
    onBack: () => void;
    onNext: (() => void) | null;
};

function Play({ level, save, onToggleSound, onWin, onProject, onBack, onNext }: PlayProps) {
    const setups = level ? level.sprites : FREE_SPRITES;
    const allow = level ? level.allow : FREE_ALLOW;
    const [program, setProgram] = useState<Program>(() => (level ? structuredClone(level.start) : (save.project ?? emptyProgram())));
    const [sprite, setSprite] = useState<string>(setups[0].id);
    const [won, setWon] = useState<{ size: number; stars: number } | null>(null);
    const [hint, setHint] = useState(false);
    const [theater, setTheater] = useState(false);
    const [clearing, setClearing] = useState(false);
    const [notice, setNotice] = useState("");
    const hasKeys = allow.includes("ifkey");
    const usesScore = allow.includes("addscore");
    const maxFrames = useMemo(() => (level ? (hasKeys || allow.includes("tap") ? MAX_FRAMES : Math.min(MAX_FRAMES, Math.max(300, level.frames * 2))) : MAX_FRAMES), [level, hasKeys, allow]);

    const run = useRunner({
        setups,
        program,
        check: level?.check,
        maxFrames,
        onWin: () => {
            if (!level) return;
            const size = programSize(program);
            const stars = starsFor(size, level.par);
            setWon({ size, stars });
            sfx.jingle();
            onWin(level.id, stars);
        },
    });
    const running = run.phase === "running";

    const canEdit = () => {
        if (run.phase === "running") {
            setNotice("⏹ Press stop to change your blocks.");
            return false;
        }
        if (run.phase !== "edit") {
            run.stop();
            setWon(null);
        }
        setNotice("");
        return true;
    };
    const change = (p: Program) => {
        setProgram(p);
        if (!level) onProject(p);
    };
    const go = () => {
        unlockAudio();
        setWon(null);
        setNotice("");
        if (programSize(program) === 0) {
            setNotice("👆 Add some blocks first.");
            return;
        }
        run.start();
    };
    const stop = () => {
        run.stop();
        setWon(null);
    };
    const clearAll = () => {
        if (!clearing) {
            setClearing(true);
            setTimeout(() => setClearing(false), 3000);
            return;
        }
        setClearing(false);
        run.stop();
        change(emptyProgram());
        sfx.trash();
    };
    const status =
        run.phase === "ended"
            ? run.why === "loop"
                ? "🌀 The messages went round and round."
                : level
                  ? "🤔 Not there yet. Change your blocks and try again."
                  : "🏁 The story is over."
            : notice;

    return (
        <div className="min-h-screen bg-[#fef9c3] text-[#0f172a]">
            <div className="mx-auto max-w-6xl px-3 py-3">
                <div className="mb-3 flex items-center gap-2">
                    <button type="button" onClick={onBack} aria-label="Back to the map" className="h-12 rounded-full border-4 border-[#cbd5e1] bg-white px-4 text-xl font-black shadow active:scale-95">
                        🗺
                    </button>
                    <div className="min-w-0 flex-1 text-center">
                        <div className="truncate text-lg font-black">{level ? `${level.id}. ${level.name}` : "🎨 Free studio"}</div>
                        <div className="text-sm font-bold text-[#475569]">{level ? `🧱 ${programSize(program)} · ⭐⭐⭐ ≤ ${level.par}` : `🧱 ${programSize(program)} · saved on this device ✓`}</div>
                    </div>
                    <SoundToggle on={save.sound} onClick={onToggleSound} />
                </div>

                <div className="mb-3 flex items-start gap-2 rounded-3xl border-4 border-[#facc15] bg-white p-3">
                    <div className="min-w-0 flex-1 text-base font-extrabold">
                        {level ? level.story : "Make any story you like. Use every block. Your story saves by itself."}
                        {level && hint && <div className="mt-1 text-sm font-bold text-[#475569]">💡 {level.hint}</div>}
                    </div>
                    {level && (
                        <button type="button" onClick={() => setHint((h) => !h)} aria-label="Show a hint" aria-pressed={hint} className="h-11 w-11 shrink-0 rounded-2xl border-4 border-[#cbd5e1] bg-white text-xl active:scale-95">
                            💡
                        </button>
                    )}
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                    <div className="space-y-3 lg:sticky lg:top-3 lg:self-start">
                        <div className="rounded-3xl border-4 border-[#38bdf8] bg-white p-1.5">
                            <Stage
                                snap={run.snap}
                                setups={setups}
                                marks={level?.marks}
                                showScore={usesScore}
                                onTap={(id) => {
                                    if (running) run.tap(id);
                                    else setSprite(id);
                                }}
                            />
                        </div>
                        <div className="flex items-center justify-center gap-3">
                            <button type="button" onClick={go} disabled={running} aria-label="Play" className="h-16 w-20 rounded-3xl bg-[#22c55e] text-3xl font-black text-white shadow-[0_5px_0_#15803d] active:translate-y-1 disabled:opacity-40">
                                ▶
                            </button>
                            <button type="button" onClick={stop} disabled={run.phase === "edit"} aria-label="Stop and reset" className="h-16 w-16 rounded-3xl bg-[#ef4444] text-2xl text-white shadow-[0_5px_0_#b91c1c] active:translate-y-1 disabled:opacity-40">
                                ⏹
                            </button>
                            <button type="button" onClick={() => setTheater(true)} disabled={programSize(program) === 0} aria-label="Play my story full screen" className="h-16 w-16 rounded-3xl border-4 border-[#cbd5e1] bg-white text-2xl shadow active:scale-95 disabled:opacity-40">
                                🎬
                            </button>
                            {!level && (
                                <button type="button" onClick={clearAll} aria-label={clearing ? "Tap again to clear everything" : "Clear everything"} className={`h-16 rounded-3xl border-4 px-3 text-2xl shadow active:scale-95 ${clearing ? "border-[#ef4444] bg-[#fee2e2] text-base font-black" : "border-[#cbd5e1] bg-white"}`}>
                                    {clearing ? "Sure?" : "🧹"}
                                </button>
                            )}
                        </div>
                        {running && hasKeys && <DPad onKey={run.key} />}
                        <div className="min-h-[28px] text-center text-base font-black text-[#334155]" aria-live="polite">
                            {status}
                        </div>
                    </div>

                    <Workshop setups={setups} program={program} onChange={change} allow={allow} running={running} active={run.active} sprite={sprite} onSprite={setSprite} canEdit={canEdit} />
                </div>
            </div>

            {theater && <Theater setups={setups} program={program} onClose={() => setTheater(false)} />}

            {run.phase === "won" && won && level && (
                <>
                    <Confetti />
                    <div className="fixed inset-x-0 bottom-0 z-50 p-3 sm:inset-0 sm:flex sm:items-center sm:justify-center sm:bg-black/20">
                        <div className="mx-auto w-full max-w-sm rounded-3xl border-4 border-[#facc15] bg-white p-5 text-center shadow-2xl">
                            <div className="text-5xl">🎉</div>
                            <div className="mt-1">
                                <Stars n={won.stars} size="text-5xl" />
                            </div>
                            <div className="mt-2 text-lg font-black text-[#334155]">
                                🧱 {won.size} · ⭐⭐⭐ ≤ {level.par}
                            </div>
                            <div className="mt-4 flex justify-center gap-3">
                                <button type="button" onClick={onBack} aria-label="Map" className="h-14 w-16 rounded-2xl border-4 border-[#cbd5e1] bg-white text-2xl active:scale-95">
                                    🗺
                                </button>
                                <button type="button" onClick={stop} aria-label="Change my blocks" className="h-14 w-16 rounded-2xl border-4 border-[#cbd5e1] bg-white text-2xl active:scale-95">
                                    ✏️
                                </button>
                                {onNext && (
                                    <button type="button" onClick={onNext} aria-label="Next level" className="h-14 w-24 rounded-2xl bg-[#22c55e] text-3xl font-black text-white shadow-[0_4px_0_#15803d] active:translate-y-1">
                                        ▶
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

export default function StoryStudio() {
    const [save, setSave] = useState<Save>(EMPTY_SAVE);
    const [loaded, setLoaded] = useState(false);
    const [screen, setScreen] = useState<Screen>({ kind: "map" });
    const [theater, setTheater] = useState(false);
    const saveRef = useRef(save);

    useEffect(() => {
        const t = setTimeout(() => {
            let raw: string | null = null;
            try {
                raw = localStorage.getItem(SAVE_KEY);
            } catch {
                /* storage may be blocked */
            }
            const s = parseSave(raw);
            saveRef.current = s;
            setSave(s);
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        saveRef.current = save;
        if (!loaded) return;
        try {
            localStorage.setItem(SAVE_KEY, serializeSave(save));
        } catch {
            /* storage may be full or blocked */
        }
    }, [save, loaded]);
    useEffect(() => {
        setSoundOn(save.sound);
    }, [save.sound]);

    const toggleSound = () => {
        const on = !save.sound;
        setSoundOn(on);
        if (on) {
            unlockAudio();
            sfx.click();
        }
        setSave((s) => ({ ...s, sound: on }));
    };
    const onWin = (id: number, stars: number) => setSave((s) => ({ ...s, stars: { ...s.stars, [id]: Math.max(s.stars[id] ?? 0, stars) } }));
    const onProject = (p: Program) => setSave((s) => ({ ...s, project: p }));
    const back = () => setScreen({ kind: "map" });

    if (screen.kind === "level") {
        const level = LEVELS.find((l) => l.id === screen.id);
        if (level) {
            const next = LEVELS.find((l) => l.id === level.id + 1);
            return <Play key={level.id} level={level} save={save} onToggleSound={toggleSound} onWin={onWin} onProject={onProject} onBack={back} onNext={next ? () => setScreen({ kind: "level", id: next.id }) : null} />;
        }
    }
    if (screen.kind === "free") return <Play key="free" level={null} save={save} onToggleSound={toggleSound} onWin={onWin} onProject={onProject} onBack={back} onNext={null} />;

    const total = Object.values(save.stars).reduce((a, b) => a + b, 0);
    const firstOpen = LEVELS.find((l) => !save.stars[l.id])?.id;
    const hasStory = !!save.project && Object.values(save.project.scripts).some((s) => s.length > 0);
    return (
        <div className="min-h-screen bg-[#fef9c3] text-[#0f172a]">
            <div className="mx-auto max-w-4xl px-3 py-4">
                <div className="mb-4 flex items-center gap-2">
                    <Link href="/playground" className="rounded-full border-2 border-[#cbd5e1] bg-white px-4 py-2 text-sm font-bold shadow hover:bg-[#f1f5f9]">
                        ← Playground
                    </Link>
                    <div className="flex-1 text-center">
                        <h1 className="text-2xl font-black sm:text-3xl">🎬 Story Studio</h1>
                        <div className="text-base font-black text-[#475569]">
                            ⭐ {total} / {LEVELS.length * 3}
                        </div>
                    </div>
                    <SoundToggle on={save.sound} onClick={toggleSound} />
                </div>

                <div className="mb-4 grid gap-3 sm:grid-cols-2">
                    <button type="button" onClick={() => (unlockAudio(), sfx.click(), setScreen({ kind: "free" }))} className="rounded-3xl border-4 border-[#a855f7] bg-white p-4 text-left shadow-[0_5px_0_#7e22ce] active:translate-y-1">
                        <div className="text-xl font-black">🎨 Free studio</div>
                        <div className="text-sm font-bold text-[#475569]">Make your own story with all the blocks.</div>
                    </button>
                    <button type="button" disabled={!hasStory} onClick={() => (unlockAudio(), setTheater(true))} className="rounded-3xl border-4 border-[#22c55e] bg-white p-4 text-left shadow-[0_5px_0_#15803d] active:translate-y-1 disabled:opacity-50">
                        <div className="text-xl font-black">🎬 Play my story</div>
                        <div className="text-sm font-bold text-[#475569]">{hasStory ? "Watch your saved story full screen." : "Make a story in the free studio first."}</div>
                    </button>
                </div>

                <div className="space-y-4">
                    {WORLDS.map((w) => (
                        <section key={w.id} className="rounded-3xl border-4 bg-white p-3" style={{ borderColor: w.color }}>
                            <div className="mb-2 flex items-center gap-2 text-lg font-black">
                                <span className="flex h-11 w-11 items-center justify-center rounded-2xl text-2xl text-white" style={{ background: w.color }}>
                                    {w.icon}
                                </span>
                                <span>{w.name}</span>
                            </div>
                            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                                {levelsOfWorld(w.id).map((l) => (
                                    <button
                                        key={l.id}
                                        type="button"
                                        onClick={() => {
                                            unlockAudio();
                                            sfx.click();
                                            setScreen({ kind: "level", id: l.id });
                                        }}
                                        aria-label={`Level ${l.id}: ${l.name}`}
                                        className={`flex aspect-square flex-col items-center justify-center rounded-3xl p-1 text-center text-white shadow-[0_5px_0_rgba(0,0,0,0.25)] active:translate-y-1 ${l.id === firstOpen ? "ring-4 ring-[#fde047]" : ""}`}
                                        style={{ background: w.color }}
                                    >
                                        <span className="text-3xl font-black">{l.id}</span>
                                        <span className="text-xs font-extrabold leading-tight">{l.name}</span>
                                        <Stars n={save.stars[l.id] ?? 0} size="text-base" />
                                    </button>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>
            </div>
            {theater && save.project && <Theater setups={FREE_SPRITES} program={save.project} onClose={() => setTheater(false)} />}
        </div>
    );
}
