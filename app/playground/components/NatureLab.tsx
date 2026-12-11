"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LEVELS, WORLDS, badArrows, isBackwards, solved, startState, starsFor, wrongItems, type Level, type State } from "../nature-lab/nature";
import { isMuted, loadMuted, setMuted, sfx, unlock } from "../nature-lab/sound";
import ChainBoard from "./nature/ChainBoard";
import ChooseBoard from "./nature/ChooseBoard";
import type { BoardProps } from "./nature/drag";
import GardenBoard from "./nature/GardenBoard";
import OrderBoard from "./nature/OrderBoard";
import PickBoard from "./nature/PickBoard";
import SortBoard from "./nature/SortBoard";
import WhatIfBoard from "./nature/WhatIfBoard";

type Progress = Record<string, number>;
const SAVE_KEY = "nature-lab-v1";
type SoundName = Parameters<BoardProps<"order">["sound"]>[0];

function play(name: SoundName) {
    unlock();
    sfx[name]();
}

function Play({ level, onDone, onBack }: { level: Level; onDone: (stars: number) => void; onBack: () => void }) {
    const [st, setSt] = useState<State>(() => startState(level));
    const [wrong, setWrong] = useState(0);
    const [marks, setMarks] = useState<string[]>([]);
    const [msg, setMsg] = useState("");
    const [win, setWin] = useState(false);
    const [hint, setHint] = useState(false);

    const update = (s: State) => {
        setSt(s);
        setMarks([]);
        setMsg("");
    };

    function check(s: State = st) {
        if (win) return;
        if (solved(level, s)) {
            setWin(true);
            setMarks([]);
            setMsg("");
            play("chime");
            if (level.kind === "order" && level.sound === "frog") setTimeout(() => play("croak"), 700);
            if (level.kind === "order" && level.sound === "bird") setTimeout(() => play("chirp"), 700);
            return;
        }
        setWrong((n) => n + 1);
        play("nope");
        if (level.kind === "order" && s.kind === "order") {
            if (s.placed.some((p) => p === null)) setMsg("Fill every numbered box first.");
            else setMsg("Not quite. The red cards are in the wrong place.");
            setMarks(s.placed.flatMap((p, i) => (p !== null && p !== level.stages[i].id ? [`slot-${i}`] : [])));
        } else if (level.kind === "sort" && s.kind === "sort") {
            const bad = wrongItems(level, s.put);
            const open = bad.filter((id) => s.put[id] === null);
            if (open.length > 0) setMsg(`${open.length} card${open.length === 1 ? " is" : "s are"} not sorted yet.`);
            else setMsg(`${bad.length} card${bad.length === 1 ? " is" : "s are"} in the wrong place. Look for the red ones.`);
            setMarks(bad.filter((id) => s.put[id] !== null));
        } else if (level.kind === "pick") setMsg("Not quite. Some cards are missing, or some should not be there.");
        else if (level.kind === "choose") setMsg("Not quite. Try another answer.");
        else if (level.kind === "chain" && s.kind === "chain") {
            const bad = badArrows(s.arrows);
            setMarks(bad.map((a) => `${a[0]}>${a[1]}`));
            if (bad.some(isBackwards)) setMsg("An arrow points the wrong way. It must end at the animal that eats.");
            else if (bad.length > 0) setMsg("A red arrow is not a real food link.");
            else if (s.arrows.length === 0) setMsg("Draw some arrows first.");
            else setMsg("All arrows are real, but some are still missing.");
        } else if (level.kind === "garden") setMsg("The pots did not turn out as asked. Read the goal and change the settings.");
        else if (level.kind === "whatif") setMsg("That did not do it. Try taking away something else.");
    }

    const stars = starsFor(wrong);
    const sound = (n: SoundName) => play(n);
    const common = { state: st, setState: update, marks, win, onCheck: check, sound };
    const hasOwnGo = level.kind === "garden" || level.kind === "whatif" || level.kind === "choose";

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {WORLDS[level.world].icon} {level.title}
                </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
                <div>
                    {level.kind === "order" && <OrderBoard level={level} {...(common as Omit<BoardProps<"order">, "level">)} />}
                    {level.kind === "sort" && <SortBoard level={level} {...(common as Omit<BoardProps<"sort">, "level">)} />}
                    {level.kind === "pick" && <PickBoard level={level} {...(common as Omit<BoardProps<"pick">, "level">)} />}
                    {level.kind === "choose" && <ChooseBoard level={level} {...(common as Omit<BoardProps<"choose">, "level">)} />}
                    {level.kind === "chain" && <ChainBoard level={level} {...(common as Omit<BoardProps<"chain">, "level">)} />}
                    {level.kind === "garden" && <GardenBoard level={level} {...(common as Omit<BoardProps<"garden">, "level">)} />}
                    {level.kind === "whatif" && <WhatIfBoard level={level} {...(common as Omit<BoardProps<"whatif">, "level">)} />}
                </div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                    </section>
                    {!win && (
                        <section className="card-pop flex flex-col gap-2 p-4">
                            {!hasOwnGo && (
                                <button type="button" onClick={() => check()} className="btn-chunky btn-chunky-primary">
                                    ✅ Check
                                </button>
                            )}
                            {msg && (
                                <p role="status" className="text-sm font-semibold text-[#b45309]">
                                    {msg}
                                </p>
                            )}
                            <button type="button" onClick={() => setHint((h) => !h)} className="self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                💡 {hint ? "Hide hint" : "Need a hint?"}
                            </button>
                            {hint && <p className="text-sm">{level.hint}</p>}
                        </section>
                    )}
                    {win && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(stars)}</p>
                            <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                            <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

export default function NatureLab() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [off, setOff] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
            } catch {
                /* ignore broken saves */
            }
            setOff(loadMuted());
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                onBack={() => setLevelId(null)}
                onDone={(stars) => {
                    setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    const finished = LEVELS.every((l) => (progress[l.id] ?? 0) > 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🌿 Nature Lab</h1>
                    <p className="text-muted-foreground">Grow frogs and plants, draw food chains and find animal homes. Welcome, nature scientist!</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            const m = !isMuted();
                            setMuted(m);
                            setOff(m);
                            if (!m) {
                                unlock();
                                sfx.pop();
                            }
                        }}
                        aria-pressed={!off}
                        aria-label={off ? "Sound is off. Turn sound on." : "Sound is on. Turn sound off."}
                        className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg font-bold hover:bg-accent"
                    >
                        {off ? "🔇" : "🔊"}
                    </button>
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            {finished && <p className="card-pop bg-[#dcfce7] p-4 text-center text-lg font-extrabold">🏆 You finished every level! You are a real nature scientist.</p>}
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === wi).map((l) => {
                                const s = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">{l.title}</span>
                                        <span aria-label={`${s} of 3 stars`}>
                                            {"⭐".repeat(s)}
                                            <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}
