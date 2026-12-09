"use client";

import { useMemo, useState } from "react";
import { checkOrder, orderScore, shuffledItems } from "../../how-things-work/checks";

/** Put the steps in order: tap a card to place it in the next free slot, or drag it onto a slot. */
export default function OrderCheck({ id, prompt, items, onPass, onWrong }: { id: string; prompt: string; items: string[]; onPass: () => void; onWrong: () => void }) {
    const pool = useMemo(() => shuffledItems(items, id), [items, id]);
    const [slots, setSlots] = useState<(string | null)[]>(() => items.map(() => null));
    const [result, setResult] = useState<"none" | "wrong" | "right">("none");
    const [score, setScore] = useState(0);
    const [dragging, setDragging] = useState<string | null>(null);

    const placed = new Set(slots.filter((s): s is string => s !== null));
    const full = slots.every((s) => s !== null);

    function put(item: string, at?: number) {
        if (result === "right") return;
        setResult("none");
        setSlots((cur) => {
            const next = cur.map((s) => (s === item ? null : s));
            const target = at ?? next.indexOf(null);
            if (target < 0) return cur;
            next[target] = item;
            return next;
        });
    }
    function take(i: number) {
        if (result === "right") return;
        setResult("none");
        setSlots((cur) => cur.map((s, k) => (k === i ? null : s)));
    }
    function check() {
        const attempt = slots as string[];
        if (checkOrder(items, attempt)) {
            setResult("right");
            onPass();
        } else {
            setScore(orderScore(items, attempt));
            setResult("wrong");
            onWrong();
        }
    }
    function reset() {
        setSlots(items.map(() => null));
        setResult("none");
    }

    return (
        <div>
            <p className="font-semibold">{prompt}</p>
            <p className="mt-1 text-sm text-muted-foreground">Tap a card to put it in the next slot, or drag it onto a slot. Tap a placed card to take it back.</p>
            <ol className="mt-3 space-y-2" aria-label="Your order">
                {slots.map((s, i) => (
                    <li
                        key={i}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                            e.preventDefault();
                            const item = e.dataTransfer.getData("text/plain") || dragging;
                            if (item) put(item, i);
                            setDragging(null);
                        }}
                        className={`flex min-h-12 items-center gap-2 rounded-2xl border-2 px-3 py-2 text-sm ${s ? "border-[#38bdf8] bg-[#38bdf8]/15" : "border-dashed border-border bg-card"}`}
                    >
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#fde047] text-sm font-bold text-[#1e293b]">{i + 1}</span>
                        {s ? (
                            <button
                                type="button"
                                draggable
                                onDragStart={(e) => {
                                    e.dataTransfer.setData("text/plain", s);
                                    setDragging(s);
                                }}
                                onClick={() => take(i)}
                                className="flex-1 text-left"
                                aria-label={`Step ${i + 1}: ${s}. Tap to take it back.`}
                            >
                                {s}
                            </button>
                        ) : (
                            <span className="text-muted-foreground">Empty slot</span>
                        )}
                    </li>
                ))}
            </ol>
            <div className="mt-3 flex flex-wrap gap-2" aria-label="Cards to place">
                {pool.map((item) => (
                    <button
                        key={item}
                        type="button"
                        draggable={!placed.has(item)}
                        disabled={placed.has(item)}
                        onDragStart={(e) => {
                            e.dataTransfer.setData("text/plain", item);
                            setDragging(item);
                        }}
                        onClick={() => put(item)}
                        className="rounded-2xl border-2 border-border bg-card px-3 py-2 text-left text-sm font-semibold hover:bg-accent disabled:opacity-30"
                    >
                        {item}
                    </button>
                ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={check} disabled={!full || result === "right"} className="btn-chunky btn-chunky-primary disabled:opacity-40">
                    ✅ Check my order
                </button>
                <button type="button" onClick={reset} disabled={result === "right"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40">
                    ↺ Start again
                </button>
            </div>
            <p aria-live="polite" className="mt-2 text-sm font-semibold">
                {result === "right" && "🎉 Right! That is the order."}
                {result === "wrong" && `Not yet. ${score} of ${items.length} are in the right place. Move some and try again.`}
            </p>
        </div>
    );
}
