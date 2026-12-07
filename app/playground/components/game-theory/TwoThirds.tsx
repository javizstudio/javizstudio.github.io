"use client";

import { useState } from "react";
import type { Crowd } from "../../game-theory/engine";
import { crowdFor, guessResult, guessStars, type TwoThirdsLevel } from "../../game-theory/levels";
import { LevelFrame, Slider, fmt } from "./common";

const LEVEL_COLOURS = ["#94a3b8", "#38bdf8", "#4ade80", "#fde047", "#f472b6"];

/** The crowd's picks as dots on a 0 to 100 line, with the average, the 2/3 target and your guess marked. */
export function TwoThirdsScene({ crowd, guess, avg, target }: { crowd: Crowd; guess: number; avg: number; target: number }) {
    const x = (v: number) => 30 + (v / 100) * 580;
    const stack = new Map<number, number>();
    return (
        <svg viewBox="0 0 640 220" className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label={`The crowd picked numbers with an average of ${fmt(avg, 1)}. Two thirds of that is ${fmt(target, 1)}. You picked ${fmt(guess, 1)}.`}>
            <line x1={x(0)} x2={x(100)} y1="150" y2="150" stroke="#475569" strokeWidth="2" />
            {[0, 20, 40, 60, 80, 100].map((t) => (
                <g key={t}>
                    <line x1={x(t)} x2={x(t)} y1="150" y2="156" stroke="#475569" />
                    <text x={x(t)} y="172" textAnchor="middle" fontSize="12" fill="#94a3b8">
                        {t}
                    </text>
                </g>
            ))}
            {crowd.picks.map((p, i) => {
                const bin = Math.round(p / 3);
                const n = stack.get(bin) ?? 0;
                stack.set(bin, n + 1);
                return <circle key={i} cx={x(p)} cy={140 - n * 13} r="6" fill={LEVEL_COLOURS[crowd.levels[i] % LEVEL_COLOURS.length]} stroke="#0f172a" />;
            })}
            <line x1={x(avg)} x2={x(avg)} y1="30" y2="150" stroke="#e2e8f0" strokeDasharray="5 4" />
            <text x={x(avg) + 6} y="24" textAnchor="start" fontSize="12" fill="#e2e8f0">
                average {fmt(avg, 1)}
            </text>
            <line x1={x(target)} x2={x(target)} y1="30" y2="150" stroke="#4ade80" strokeWidth="2" />
            <text x={x(target) - 6} y="44" textAnchor="end" fontSize="12" fill="#4ade80" fontWeight="700">
                2/3 of it: {fmt(target, 1)}
            </text>
            <path d={`M ${x(guess)} 152 l -8 14 l 16 0 z`} fill="#fde047" />
            <text x={x(guess)} y="190" textAnchor="middle" fontSize="13" fill="#fde047" fontWeight="700">
                you: {fmt(guess, 1)}
            </text>
            <text x="16" y="212" fontSize="11" fill="#94a3b8">
                Dot colour = how many steps of reasoning (grey = random)
            </text>
        </svg>
    );
}

export function TwoThirdsLevelView({ level, onBack, onDone }: { level: TwoThirdsLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const crowd = crowdFor(level);
    const [guess, setGuess] = useState(50);
    const [locked, setLocked] = useState<number | null>(null);
    const total = level.mix.reduce((s, v) => s + v, 0);
    const shown = locked ?? guess;
    const r = guessResult(level, shown);
    const stars = locked !== null ? guessStars(level, locked) : 0;
    const nearest = locked !== null ? crowd.picks.reduce((b, p) => (Math.abs(p - r.target) < Math.abs(b - r.target) ? p : b), crowd.picks[0]) : 0;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div>
                    <p className="text-sm font-bold">Who is in the crowd of {level.size}?</p>
                    <ul className="mt-1 grid gap-1 text-sm sm:grid-cols-2">
                        {level.mix.map((m, k) => (
                            <li key={k} className="flex items-center gap-2">
                                <span className="inline-block h-3 w-3 rounded-full" style={{ background: LEVEL_COLOURS[k % LEVEL_COLOURS.length] }} />
                                <span>
                                    {Math.round((m / total) * 100)}% level {k}: {k === 0 ? "pick at random (about 50)" : `answer level ${k - 1}, pick about ${fmt(50 * Math.pow(2 / 3, k), 1)}`}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
                {locked !== null ? (
                    <>
                        <TwoThirdsScene crowd={crowd} guess={locked} avg={r.avg} target={r.target} />
                        <p className="rounded-xl bg-[#6366f1]/10 p-2 text-sm font-semibold" aria-live="polite">
                            The average was {fmt(r.avg, 1)}, so the target was {fmt(r.target, 1)}. You picked {fmt(locked, 1)} (off by {fmt(r.error, 1)}). The closest bot picked {fmt(nearest, 1)}.{" "}
                            {r.winner ? "You were the closest. You win!" : "A bot was closer. Think about how the crowd is made up and try again."}
                        </p>
                        {!r.winner && (
                            <button type="button" onClick={() => setLocked(null)} className="btn-chunky btn-chunky-primary self-start">
                                🔄 Try again
                            </button>
                        )}
                    </>
                ) : (
                    <>
                        <p className="rounded-xl bg-[#1e293b] p-3 text-center text-sm text-[#cbd5e1]">The crowd&apos;s numbers stay hidden until you lock in your guess.</p>
                        <Slider label="🎯 Your number" value={guess} min={0} max={100} step={0.5} onChange={setGuess} />
                        <button type="button" onClick={() => setLocked(guess)} className="btn-chunky btn-chunky-primary self-start">
                            🔒 Lock it in
                        </button>
                    </>
                )}
                <details className="text-sm">
                    <summary className="cursor-pointer font-semibold">Why 0 is not the answer here</summary>
                    <p className="mt-1">If everybody were perfectly logical, they would all pick 0: the Nash equilibrium. But this crowd is not perfectly logical. You win by guessing 2/3 of what this crowd will average, including your own pick.</p>
                </details>
            </section>
        </LevelFrame>
    );
}
