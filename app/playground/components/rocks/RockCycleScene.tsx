"use client";

import { useRef, useState } from "react";
import { PROCESSES, applyProcess, processById, rockById, type ProcessId, type RockId } from "../../rock-lab/rockcycle";
import { Chip, svgPoint, type SceneProps } from "./common";

const W = 400;
const H = 300;
const CENTRE = { x: 200, y: 150 };
const SPOTS = PROCESSES.map((p, i) => {
    const a = (-90 + i * 60) * (Math.PI / 180);
    return { id: p.id, x: CENTRE.x + 118 * Math.cos(a) * 1.35, y: CENTRE.y + 108 * Math.sin(a) };
});

const CLASS_NAMES = { molten: "Molten rock", loose: "Loose sediment", igneous: "Igneous rock", sedimentary: "Sedimentary rock", metamorphic: "Metamorphic rock" } as const;

export function RockCycleScene({ level, state, set }: SceneProps<"rock">) {
    const svg = useRef<SVGSVGElement>(null);
    const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
    const [msg, setMsg] = useState("");
    const rock = rockById(state.rock ?? level.from);
    const steps = state.steps ?? [];

    const apply = (p: ProcessId) => {
        const next: RockId | null = applyProcess(rock.id, p);
        if (!next) {
            setMsg(`${processById(p).name} does nothing to ${rock.name.toLowerCase()}. Try another process.`);
            return;
        }
        setMsg(`${rock.name} + ${processById(p).name.toLowerCase()} = ${rockById(next).name}.`);
        set({ rock: next, steps: [...steps, p] });
    };
    const near = (pt: { x: number; y: number }) => SPOTS.find((s) => Math.hypot(s.x - pt.x, s.y - pt.y) < 44);
    const pos = drag ?? CENTRE;
    const target = drag ? near(drag) : undefined;

    return (
        <div className="flex flex-col gap-3">
            <svg
                ref={svg}
                viewBox={`0 0 ${W} ${H}`}
                role="img"
                aria-label="The rock cycle. Drag the rock onto a process."
                className="w-full touch-none select-none rounded-xl border-2 border-border bg-[#f1f5f9]"
                onPointerMove={(e) => {
                    if (drag && svg.current) setDrag(svgPoint(svg.current, e, W, H));
                }}
                onPointerUp={(e) => {
                    if (drag && svg.current) {
                        const hit = near(svgPoint(svg.current, e, W, H));
                        if (hit) apply(hit.id);
                    }
                    setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
            >
                {SPOTS.map((s) => {
                    const p = processById(s.id);
                    const works = applyProcess(rock.id, s.id) !== null;
                    return (
                        <g key={s.id} role="button" tabIndex={0} aria-label={p.name} className="cursor-pointer outline-none" onClick={() => apply(s.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && apply(s.id)}>
                            <line x1={CENTRE.x} y1={CENTRE.y} x2={s.x} y2={s.y} stroke="#cbd5e1" strokeWidth={3} strokeDasharray="5 5" />
                            <rect x={s.x - 46} y={s.y - 25} width={92} height={50} rx={12} fill={target?.id === s.id ? "#fed7aa" : works ? "#ffffff" : "#e2e8f0"} stroke={target?.id === s.id ? "#ea580c" : "#64748b"} strokeWidth={target?.id === s.id ? 3 : 1.5} />
                            <text x={s.x} y={s.y - 4} textAnchor="middle" fontSize={17}>
                                {p.icon}
                            </text>
                            <text x={s.x} y={s.y + 14} textAnchor="middle" fontSize={10} fontWeight={700} fill="#0f172a">
                                {p.name}
                            </text>
                        </g>
                    );
                })}
                <g
                    className="cursor-grab"
                    onPointerDown={(e) => {
                        (e.target as Element).setPointerCapture?.(e.pointerId);
                        if (svg.current) setDrag(svgPoint(svg.current, e, W, H));
                    }}
                >
                    <circle cx={pos.x} cy={pos.y} r={32} fill={rock.color} stroke="#0f172a" strokeWidth={drag ? 4 : 2.5} />
                    <text x={pos.x} y={pos.y + 8} textAnchor="middle" fontSize={26} pointerEvents="none">
                        {rock.icon}
                    </text>
                    <text x={pos.x} y={pos.y + 50} textAnchor="middle" fontSize={12} fontWeight={800} fill="#0f172a" pointerEvents="none">
                        {rock.name}
                    </text>
                </g>
            </svg>
            <div className="rounded-xl border-2 border-border bg-card p-3">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                    <Chip>{CLASS_NAMES[rock.cls]}</Chip>
                    <span>Goal: <b>{rockById(level.to).name}</b></span>
                    <span className="ml-auto font-mono">Steps: {steps.length}</span>
                </p>
                <p className="mt-1 text-sm">{rock.note}</p>
                {msg && (
                    <p aria-live="polite" className="mt-1 text-sm font-semibold text-[#9a3412]">
                        {msg}
                    </p>
                )}
            </div>
            <p className="text-xs text-muted-foreground">Drag the rock onto a process, or tap the process. Real rock changes take millions of years.</p>
        </div>
    );
}
