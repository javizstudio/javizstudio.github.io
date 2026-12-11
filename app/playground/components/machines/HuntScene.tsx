"use client";

import { sceneById } from "../../simple-machines/hunt-data";
import { W, svgClass } from "./shared";

const TW = 138;
const TH = 98;
const GAP = 12;

/** A picture full of things. Tap the ones that are the machine you are hunting for. */
export function HuntScene({ scene, ids, toggle, target, reveal }: { scene: string; ids: string[]; toggle: (id: string) => void; target: string; reveal: boolean }) {
    const s = sceneById(scene)!;
    const rows = Math.ceil(s.items.length / 4);
    const h = rows * (TH + GAP) + GAP + 28;
    return (
        <svg viewBox={`0 0 ${W} ${h}`} className={`${svgClass}`} style={{ background: s.bg }} role="group" aria-label={`${s.title}. Tap the ${target} things.`}>
            <text x={W / 2} y={22} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#1e293b">
                {s.title}: tap every {target}
            </text>
            {s.items.map((it, i) => {
                const col = i % 4;
                const row = Math.floor(i / 4);
                const x = 6 + col * (TW + GAP);
                const y = 34 + row * (TH + GAP);
                const on = ids.includes(it.id);
                const good = reveal && on && it.machine === target;
                const bad = reveal && on && it.machine !== target;
                return (
                    <g
                        key={it.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={on}
                        aria-label={it.name}
                        className="cursor-pointer outline-none"
                        onClick={() => toggle(it.id)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                toggle(it.id);
                            }
                        }}
                    >
                        <rect x={x} y={y} width={TW} height={TH} rx={16} fill={good ? "#bbf7d0" : bad ? "#fecaca" : on ? "#bfdbfe" : "#ffffff"} stroke={good ? "#16a34a" : bad ? "#dc2626" : on ? "#2563eb" : "#94a3b8"} strokeWidth={on ? 5 : 2.5} />
                        <text x={x + TW / 2} y={y + 56} textAnchor="middle" fontSize="40">
                            {it.emoji}
                        </text>
                        <text x={x + TW / 2} y={y + 84} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#1e293b">
                            {it.name}
                        </text>
                        {on && (
                            <text x={x + TW - 14} y={y + 22} textAnchor="middle" fontSize="18" fontWeight="bold" fill={bad ? "#dc2626" : "#2563eb"}>
                                {bad ? "✗" : "✓"}
                            </text>
                        )}
                    </g>
                );
            })}
        </svg>
    );
}
