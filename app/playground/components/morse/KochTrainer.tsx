"use client";

import { useRef, useState } from "react";
import { KOCH_ORDER, KOCH_PASS, kochAdvance, kochChars, mulberry32, pickWeighted, scoreGroup, updateMemory, type Memory } from "../../morse-code/koch";
import { CODE, timing } from "../../morse-code/morse";
import Lamp from "./Lamp";
import { useMorsePlayer } from "./usePlayer";

const GROUP = 5;
const GROUPS = 4;

type Run = { groups: string[]; i: number; correct: number; total: number; memory: Memory };

export default function KochTrainer({ n, memory, sound, wpm, eff, onChange }: { n: number; memory: Memory; sound: boolean; wpm: number; eff: number; onChange: (n: number, memory: Memory) => void }) {
    const [run, setRun] = useState<Run | null>(null);
    const [input, setInput] = useState("");
    const [note, setNote] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);
    const { lit, playing, play } = useMorsePlayer(sound);
    const tm = timing(wpm, eff);
    const pool = kochChars(n);

    const begin = () => {
        const rng = mulberry32(Date.now() % 2147483647);
        const groups = Array.from({ length: GROUPS }, () => Array.from({ length: GROUP }, () => pickWeighted(pool, memory, rng)).join(""));
        setRun({ groups, i: 0, correct: 0, total: 0, memory });
        setInput("");
        setNote("");
        play(groups[0], tm);
        setTimeout(() => inputRef.current?.focus(), 0);
    };

    const submit = () => {
        if (!run) return;
        const g = run.groups[run.i];
        const typed = input.toUpperCase().replace(/\s+/g, "");
        const oks = [...g].map((c, k) => typed[k] === c);
        const mem = updateMemory(run.memory, [...g], oks);
        const correct = run.correct + scoreGroup(g, input);
        const total = run.total + g.length;
        setNote(`${scoreGroup(g, input)} of ${g.length} right. It was ${[...g].join(" ")}`);
        setInput("");
        if (run.i + 1 < run.groups.length) {
            const nextRun = { ...run, i: run.i + 1, correct, total, memory: mem };
            setRun(nextRun);
            play(run.groups[run.i + 1], tm);
            setTimeout(() => inputRef.current?.focus(), 0);
            return;
        }
        const newN = kochAdvance(n, correct, total);
        const pct = Math.round((correct / total) * 100);
        setNote(newN > n ? `${pct}% right. New letter: ${KOCH_ORDER[newN - 1]}!` : `${pct}% right. You need ${KOCH_PASS * 100}% to add a letter. Try again.`);
        setRun(null);
        onChange(newN, mem);
    };

    const nextChar = KOCH_ORDER[n - 1];
    return (
        <div className="flex flex-col gap-4">
            <div className="card-pop p-4">
                <h2 className="text-xl font-extrabold">Koch method</h2>
                <p className="text-sm text-muted-foreground">
                    Learn at full speed from the first day. Start with just K and M. When you get 90% right, one new letter joins. Letters you miss come back more often.
                </p>
                <div className="my-3 flex flex-wrap gap-1.5" aria-label="Letters you practise now">
                    {KOCH_ORDER.map((c, k) => (
                        <span key={c} className={`rounded-lg border-2 px-2 py-1 text-center font-mono text-sm font-bold ${k < n ? (k === n - 1 ? "border-[#f59e0b] bg-[#f59e0b]/20" : "border-border bg-card") : "border-transparent opacity-30"}`} title={k < n ? CODE[c] : "not yet"}>
                            {c}
                        </span>
                    ))}
                </div>
                <p className="text-sm">
                    You practise <b>{n}</b> characters. Newest: <b className="font-mono">{nextChar}</b>
                    {n < KOCH_ORDER.length ? ` · next up: ${KOCH_ORDER[n]}` : " · you know them all!"}
                </p>
            </div>
            <div className="card-pop flex flex-col gap-3 p-4">
                {!run ? (
                    <>
                        <p className="text-sm">
                            Each round has {GROUPS} groups of {GROUP} characters at {wpm} wpm{eff < wpm ? `, spaced like ${eff} wpm` : ""}. Change speed at the top.
                        </p>
                        <button type="button" onClick={begin} className="w-fit rounded-xl bg-[#f59e0b] px-6 py-2 text-lg font-extrabold text-[#1c1917] hover:brightness-110">
                            Start a round
                        </button>
                    </>
                ) : (
                    <>
                        <div className="flex items-center gap-4">
                            <Lamp lit={lit} size={72} />
                            <div>
                                <p className="font-bold">
                                    Group {run.i + 1} of {run.groups.length}
                                </p>
                                <button type="button" disabled={playing} onClick={() => play(run.groups[run.i], tm)} className="rounded-xl border-2 border-border bg-card px-3 py-1.5 font-bold hover:bg-accent disabled:opacity-50">
                                    ▶ Play again
                                </button>
                            </div>
                        </div>
                        <input
                            ref={inputRef}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") submit();
                            }}
                            autoCapitalize="characters"
                            autoComplete="off"
                            spellCheck={false}
                            aria-label="The five characters you heard"
                            placeholder="Type the 5 characters"
                            className="w-full rounded-xl border-2 border-border bg-background px-3 py-2 text-center font-mono text-2xl font-bold uppercase tracking-widest"
                        />
                        <button type="button" onClick={submit} className="w-fit rounded-xl bg-[#f59e0b] px-6 py-2 font-extrabold text-[#1c1917] hover:brightness-110">
                            Check
                        </button>
                    </>
                )}
                {note && (
                    <p className="font-semibold" role="status">
                        {note}
                    </p>
                )}
            </div>
        </div>
    );
}
