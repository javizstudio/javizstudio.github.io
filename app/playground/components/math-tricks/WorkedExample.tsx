"use client";

import { useEffect, useMemo, useState } from "react";
import { makeRng, type Level, type Step, type TrickDef } from "../../math-tricks/util";
import { HandsSvg } from "./Visuals";

/** The working line with the key part lit up. */
function Show({ s }: { s: Step }) {
    const at = s.hi ? s.show.lastIndexOf(s.hi) : -1;
    if (at < 0 || !s.hi) return <>{s.show}</>;
    return (
        <>
            {s.show.slice(0, at)}
            <mark className="rounded bg-[#fbbf24] px-1 text-[#1e1b4b]">{s.hi}</mark>
            {s.show.slice(at + s.hi.length)}
        </>
    );
}

export function StepList({ steps, shown }: { steps: Step[]; shown: number }) {
    return (
        <ol className="space-y-2">
            {steps.map((s, k) => (
                <li key={k} className={`rounded-xl border p-3 transition-all duration-500 ${k >= shown ? "translate-y-2 border-transparent opacity-0" : k === shown - 1 ? "border-[#a78bfa] bg-[#312e81]" : "border-[#334155] bg-[#0f172a]"}`}>
                    <p className="text-sm text-[#cbd5e1]">
                        <b className="text-[#a78bfa]">{k + 1}.</b> {s.text}
                    </p>
                    <p className="mt-1 font-mono text-lg font-bold text-white">
                        <Show s={s} />
                    </p>
                </li>
            ))}
        </ol>
    );
}

/** A worked example made from a random question, shown one step at a time. */
export default function WorkedExample({ trick, level = 2 }: { trick: TrickDef; level?: Level }) {
    const [seed, setSeed] = useState(trick.id.length * 101 + 7);
    const [shown, setShown] = useState(0);
    const [playing, setPlaying] = useState(true);
    const q = useMemo(() => trick.gen(level, makeRng(seed)), [trick, level, seed]);
    const solved = useMemo(() => trick.solve(q), [trick, q]);
    const total = solved.steps.length;

    // Start with a fresh random example once the page has loaded.
    useEffect(() => {
        const t = setTimeout(() => {
            setSeed(Date.now() % 2147483647);
            setShown(0);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (!playing || shown >= total) return;
        const t = setTimeout(() => setShown((s) => s + 1), shown === 0 ? 500 : 1400);
        return () => clearTimeout(t);
    }, [playing, shown, total]);

    const again = () => {
        setSeed(Date.now() % 2147483647);
        setShown(0);
        setPlaying(true);
    };
    const fold = trick.learnVisual === "hands" ? q.nums[0] : 0;
    const btn = "rounded-xl border border-[#475569] bg-[#0f172a] px-3 py-2 text-sm font-semibold hover:bg-[#334155]";

    return (
        <div className="rounded-2xl border border-[#334155] bg-[#1e293b] p-4">
            <p className="text-sm font-bold uppercase tracking-wide text-[#a78bfa]">Watch it work</p>
            <p className="my-2 text-3xl font-extrabold text-white">{q.prompt}</p>
            {fold > 0 && (
                <div className="mb-3 flex justify-center">
                    <HandsSvg fold={fold} />
                </div>
            )}
            <StepList steps={solved.steps} shown={shown} />
            <p className={`mt-3 text-2xl font-extrabold transition-opacity duration-500 ${shown >= total ? "opacity-100" : "opacity-0"}`} aria-live="polite">
                Answer: <span className="text-[#fbbf24]">{solved.answer}</span> ✨
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => { setPlaying(false); setShown((s) => Math.min(total, s + 1)); }}>
                    Next step
                </button>
                <button type="button" className={btn} onClick={() => { setPlaying(false); setShown(total); }}>
                    Show all
                </button>
                <button type="button" className={btn} onClick={() => { setShown(0); setPlaying(true); }}>
                    ↺ Replay
                </button>
                <button type="button" className="rounded-xl bg-[#7c3aed] px-3 py-2 text-sm font-bold text-white hover:bg-[#6d28d9]" onClick={again}>
                    🎲 New example
                </button>
            </div>
        </div>
    );
}
