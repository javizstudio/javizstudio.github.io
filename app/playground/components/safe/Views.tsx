"use client";

import { useMemo } from "react";
import type { Round, SortItem, Step } from "../../stay-safe/activities";
import { seedOf, shuffled } from "../../stay-safe/engine";

const BIG = "min-h-14 w-full rounded-2xl border-2 border-border bg-card px-4 py-3 text-left text-lg font-bold transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-[#2563eb] active:scale-[0.99]";

/** One question with big answer buttons. The answers are shuffled the same way each time. */
export function ChooseView({ round, seed, onPick, wrongId }: { round: Round; seed: string; onPick: (id: string) => void; wrongId: string | null }) {
    const options = useMemo(() => shuffled(round.options, seedOf(seed + round.prompt)), [round, seed]);
    return (
        <div className="flex flex-col gap-3">
            {options.map((op) => (
                <button key={op.id} type="button" onClick={() => onPick(op.id)} className={`${BIG} ${wrongId === op.id ? "border-[#f59e0b] bg-[#fffbeb] text-[#78350f]" : ""}`}>
                    <span className="mr-3 text-3xl align-middle" aria-hidden>
                        {op.icon}
                    </span>
                    <span className="align-middle">{op.text}</span>
                </button>
            ))}
        </div>
    );
}

/** One card at a time, two big boxes to choose from */
export function SortView({
    items,
    done,
    left,
    right,
    seed,
    onSide,
}: {
    items: SortItem[];
    done: string[];
    left: { side: string; icon: string; label: string };
    right: { side: string; icon: string; label: string };
    seed: string;
    onSide: (id: string, side: string) => void;
}) {
    const order = useMemo(() => shuffled(items, seedOf(seed)), [items, seed]);
    const current = order.find((i) => !done.includes(i.id));
    if (!current) return null;
    return (
        <div className="flex flex-col gap-4">
            <p className="text-center text-sm font-bold text-muted-foreground">
                Card {Math.min(done.length + 1, items.length)} of {items.length}
            </p>
            <div className="mx-auto flex w-full max-w-md flex-col items-center gap-2 rounded-3xl border-4 border-dashed border-[#8b5cf6] bg-card p-6 text-center">
                <span className="text-6xl" aria-hidden>
                    {current.icon}
                </span>
                <span className="text-2xl font-extrabold">{current.text}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
                {[left, right].map((box) => (
                    <button key={box.side} type="button" onClick={() => onSide(current.id, box.side)} className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-border bg-card px-3 py-4 text-lg font-extrabold hover:bg-accent focus-visible:outline-2 focus-visible:outline-[#2563eb]">
                        <span className="text-4xl" aria-hidden>
                            {box.icon}
                        </span>
                        {box.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Tap the steps in order. Right steps join the list at the top. */
export function OrderView({ steps, done, seed, onPick, wrongId }: { steps: Step[]; done: string[]; seed: string; onPick: (id: string) => void; wrongId: string | null }) {
    const order = useMemo(() => shuffled(steps, seedOf(seed)), [steps, seed]);
    return (
        <div className="flex flex-col gap-4">
            <ol className="flex flex-col gap-2" aria-label="Steps so far">
                {steps.map((_, i) => {
                    const s = steps.find((x) => x.id === done[i]);
                    return (
                        <li key={i} className={`flex min-h-12 items-center gap-3 rounded-xl border-2 px-3 py-2 font-bold ${s ? "border-[#16a34a] bg-[#f0fdf4] text-[#14532d]" : "border-dashed border-border text-muted-foreground"}`}>
                            <span className="grid size-8 place-items-center rounded-full bg-[#8b5cf6] text-white">{i + 1}</span>
                            {s ? (
                                <span>
                                    <span aria-hidden>{s.icon} </span>
                                    {s.text}
                                </span>
                            ) : (
                                <span>?</span>
                            )}
                        </li>
                    );
                })}
            </ol>
            <div className="flex flex-col gap-2">
                {order
                    .filter((s) => !done.includes(s.id))
                    .map((s) => (
                        <button key={s.id} type="button" onClick={() => onPick(s.id)} className={`${BIG} ${wrongId === s.id ? "border-[#f59e0b] bg-[#fffbeb] text-[#78350f]" : ""}`}>
                            <span className="mr-3 text-3xl align-middle" aria-hidden>
                                {s.icon}
                            </span>
                            <span className="align-middle">{s.text}</span>
                        </button>
                    ))}
            </div>
        </div>
    );
}
