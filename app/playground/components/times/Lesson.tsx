"use client";

import { useState } from "react";
import { exampleFor, patternFor } from "../../times-tables/lessons";
import { ArrayScene, FingerScene, GroupsScene, HopsScene, TurnScene } from "./Scenes";

const STEPS = ["Groups", "Build it", "Hop along", "Turn it around", "Pattern"] as const;

const bigButton = "min-h-14 rounded-2xl border-b-4 px-6 py-3 text-xl font-extrabold touch-manipulation active:translate-y-0.5 active:border-b-2";

export function Lesson({ table, onDone }: { table: number; onDone: () => void }) {
    const ex = exampleFor(table);
    const product = ex.groups * table;
    const [step, setStep] = useState(0);
    const [filled, setFilled] = useState<Set<string>>(new Set());
    const [hops, setHops] = useState(0);
    const [turned, setTurned] = useState(false);
    const [finger, setFinger] = useState(4);
    const pattern = patternFor(table);

    const toggle = (key: string) =>
        setFilled((s) => {
            const n = new Set(s);
            if (n.has(key)) n.delete(key);
            else n.add(key);
            return n;
        });

    return (
        <div className="flex flex-col gap-4">
            <ol className="flex flex-wrap gap-2" aria-label="Lesson steps">
                {STEPS.map((s, i) => (
                    <li key={s}>
                        <button type="button" onClick={() => setStep(i)} className={`rounded-full px-3 py-1 text-sm font-bold ${i === step ? "bg-[#7c3aed] text-white" : "bg-[#ede9fe] text-[#5b21b6]"}`}>
                            {i + 1}. {s}
                        </button>
                    </li>
                ))}
            </ol>

            <div className="rounded-3xl border-4 border-[#c4b5fd] bg-white p-4 text-[#1e1b4b]">
                {step === 0 && (
                    <div className="flex flex-col gap-3">
                        <h3 className="text-2xl font-extrabold">Equal groups</h3>
                        <p className="text-lg">
                            {ex.groups} bags with {table} {table === 1 ? "apple" : "apples"} in each bag.
                        </p>
                        <GroupsScene groups={ex.groups} size={table} />
                        <p className="text-xl font-extrabold text-[#7c3aed]">
                            {ex.groups} × {table} = {product}
                        </p>
                        <p className="text-base">The × sign means “groups of”. {ex.groups} groups of {table} make {product}.</p>
                    </div>
                )}
                {step === 1 && (
                    <div className="flex flex-col gap-3">
                        <h3 className="text-2xl font-extrabold">Build an array</h3>
                        <p className="text-lg">
                            Tap the dots to fill {ex.rows} rows of {ex.cols}.
                        </p>
                        <ArrayScene rows={ex.rows} cols={ex.cols} filled={filled} onToggle={toggle} />
                        <p className="text-xl font-extrabold text-[#7c3aed]" aria-live="polite">
                            {filled.size === product ? `All filled! ${ex.rows} × ${ex.cols} = ${product}` : `${filled.size} of ${product} dots`}
                        </p>
                        <div className="flex gap-2">
                            <button type="button" onClick={() => setFilled(new Set(Array.from({ length: product }, (_, i) => `${Math.floor(i / ex.cols)},${i % ex.cols}`)))} className={`${bigButton} border-[#15803d] bg-[#22c55e] text-white`}>
                                Fill all
                            </button>
                            <button type="button" onClick={() => setFilled(new Set())} className={`${bigButton} border-[#cbd5e1] bg-[#f1f5f9] text-[#334155]`}>
                                Clear
                            </button>
                        </div>
                    </div>
                )}
                {step === 2 && (
                    <div className="flex flex-col gap-3">
                        <h3 className="text-2xl font-extrabold">Skip-count hops</h3>
                        <p className="text-lg">
                            Hop along the number line in jumps of {table}. {ex.groups} hops land on {product}.
                        </p>
                        <HopsScene step={table} count={ex.groups} shown={hops} />
                        <p className="text-xl font-extrabold text-[#7c3aed]" aria-live="polite">
                            {hops === 0 ? "Start at 0." : `${hops} × ${table} = ${hops * table}`}
                        </p>
                        <div className="flex gap-2">
                            <button type="button" disabled={hops >= ex.groups} onClick={() => setHops((h) => Math.min(ex.groups, h + 1))} className={`${bigButton} border-[#b45309] bg-[#f59e0b] text-white disabled:opacity-40`}>
                                🐸 Hop!
                            </button>
                            <button type="button" onClick={() => setHops(0)} className={`${bigButton} border-[#cbd5e1] bg-[#f1f5f9] text-[#334155]`}>
                                Start again
                            </button>
                        </div>
                    </div>
                )}
                {step === 3 && (
                    <div className="flex flex-col gap-3">
                        <h3 className="text-2xl font-extrabold">Turn it around</h3>
                        <p className="text-lg">Turn the array a quarter turn. The dots are the same, so the answer is the same.</p>
                        <TurnScene rows={ex.rows} cols={ex.cols} turned={turned} />
                        <p className="text-center text-2xl font-extrabold text-[#7c3aed]" aria-live="polite">
                            {turned ? `${table} × ${ex.groups}` : `${ex.groups} × ${table}`} = {product}
                        </p>
                        <p className="text-center text-base">
                            {ex.groups} × {table} = {table} × {ex.groups}
                        </p>
                        <button type="button" onClick={() => setTurned((t) => !t)} className={`${bigButton} self-center border-[#1d4ed8] bg-[#3b82f6] text-white`}>
                            🔄 Turn it!
                        </button>
                    </div>
                )}
                {step === 4 && (
                    <div className="flex flex-col gap-3">
                        <h3 className="text-2xl font-extrabold">{pattern.title}</h3>
                        {pattern.lines.map((l) => (
                            <p key={l} className="text-lg">
                                {l}
                            </p>
                        ))}
                        <ul className="flex flex-wrap gap-2">
                            {pattern.examples.map((e) => (
                                <li key={e} className="rounded-xl bg-[#fef3c7] px-3 py-2 text-lg font-bold text-[#78350f]">
                                    {e}
                                </li>
                            ))}
                        </ul>
                        {table === 9 && (
                            <div className="flex flex-col gap-2">
                                <FingerScene n={finger} />
                                <div className="flex flex-wrap gap-1">
                                    {Array.from({ length: 10 }, (_, i) => (
                                        <button key={i} type="button" onClick={() => setFinger(i + 1)} aria-label={`Fold finger ${i + 1}`} className={`h-12 w-12 rounded-xl text-lg font-extrabold ${finger === i + 1 ? "bg-[#7c3aed] text-white" : "bg-[#ede9fe] text-[#5b21b6]"}`}>
                                            {i + 1}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        <div className="mx-auto w-full max-w-[16rem]">
                            <ArrayScene rows={table} cols={table} byRow={false} />
                            <p className="text-center text-base font-bold">
                                {table} × {table} = {table * table} is a square number.
                            </p>
                        </div>
                    </div>
                )}
            </div>

            <div className="flex justify-between gap-2">
                <button type="button" disabled={step === 0} onClick={() => setStep((s) => s - 1)} className={`${bigButton} border-[#cbd5e1] bg-[#f1f5f9] text-[#334155] disabled:opacity-40`}>
                    ← Back
                </button>
                {step < STEPS.length - 1 ? (
                    <button type="button" onClick={() => setStep((s) => s + 1)} className={`${bigButton} border-[#5b21b6] bg-[#7c3aed] text-white`}>
                        Next →
                    </button>
                ) : (
                    <button type="button" onClick={onDone} className={`${bigButton} border-[#15803d] bg-[#22c55e] text-white`}>
                        Let’s practise! 🚗
                    </button>
                )}
            </div>
        </div>
    );
}
