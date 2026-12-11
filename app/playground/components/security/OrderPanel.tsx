"use client";

import type { OrderTask } from "../../security-lab/types";

export function OrderPanel({ task, order, onChange }: { task: OrderTask; order: string[]; onChange: (o: string[]) => void }) {
    const move = (i: number, d: -1 | 1) => {
        const j = i + d;
        if (j < 0 || j >= order.length) return;
        const next = [...order];
        [next[i], next[j]] = [next[j], next[i]];
        onChange(next);
    };
    const text = (id: string) => task.steps.find((s) => s.id === id)?.text ?? id;
    return (
        <div className="flex flex-col gap-3">
            <p className="font-semibold">{task.prompt}</p>
            <ol className="grid gap-2">
                {order.map((id, i) => (
                    <li key={id} className="flex items-center gap-2 rounded-2xl border-2 border-border bg-card p-2 text-sm">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/20 font-bold">{i + 1}</span>
                        <span className="flex-1">{text(id)}</span>
                        <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move step ${i + 1} up`} className="h-9 w-9 rounded-full border-2 border-border bg-background font-bold hover:bg-accent disabled:opacity-30">
                            ↑
                        </button>
                        <button type="button" onClick={() => move(i, 1)} disabled={i === order.length - 1} aria-label={`Move step ${i + 1} down`} className="h-9 w-9 rounded-full border-2 border-border bg-background font-bold hover:bg-accent disabled:opacity-30">
                            ↓
                        </button>
                    </li>
                ))}
            </ol>
        </div>
    );
}
