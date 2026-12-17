"use client";

import { Art } from "./Art";
import type { BoardProps } from "./drag";

export default function PickBoard({ level, state, setState, win, sound }: BoardProps<"pick">) {
    const toggle = (id: string) => {
        if (win) return;
        const chosen = state.chosen.includes(id) ? state.chosen.filter((c) => c !== id) : [...state.chosen, id];
        setState({ kind: "pick", chosen });
        sound("pop");
    };
    return (
        <div className="flex flex-col gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#fef9c3] p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {level.items.map((i) => {
                    const on = state.chosen.includes(i.id);
                    const right = level.correct.includes(i.id);
                    return (
                        <button
                            key={i.id}
                            type="button"
                            onClick={() => toggle(i.id)}
                            aria-pressed={on}
                            className={`flex flex-col items-center gap-1 rounded-2xl border-4 p-3 font-bold transition-transform active:scale-95 ${win && right ? "border-[#22c55e] bg-[#dcfce7]" : on ? "border-[#f97316] bg-[#ffedd5]" : "border-[#e2e8f0] bg-white"}`}
                        >
                            <Art art={i.art} size={52} />
                            <span className="text-sm leading-tight">{i.label}</span>
                            {on && <span className="text-xs text-[#c2410c]">✔ picked</span>}
                        </button>
                    );
                })}
            </div>
            <p className="text-center text-xs font-semibold text-[#a16207]">Tap the cards a plant needs. Tap again to take one back.</p>
        </div>
    );
}
