"use client";

import { gearStates, sliderValues, type Ctl } from "../../simple-machines/game";
import { PIECES } from "../../simple-machines/contraption";
import { MACHINES, type Level } from "../../simple-machines/levels";
import { snapTo } from "./shared";

export function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">
                    {Number(value.toFixed(3))} {unit}
                </span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#f97316]" />
        </label>
    );
}

const chip = (on: boolean) => `rounded-full border-2 px-3 py-1 text-sm font-bold ${on ? "border-[#166534] bg-[#22c55e] text-white" : "border-border bg-card hover:bg-accent"}`;

const LABELS: Record<string, [string, string]> = {
    seesaw: ["Where does the friend sit?", "m from the middle"],
    fulcrum: ["Fulcrum: distance from the rock", "m"],
    wheel: ["Wheel radius", "cm"],
    ramp: ["Ramp length", "m"],
    wedge: ["Blade width", "cm"],
    screw: ["Thread pitch", "mm"],
};

export function Controls({ level, c, set }: { level: Level; c: Ctl; set: (p: Partial<Ctl>) => void }) {
    switch (level.kind) {
        case "seesaw":
        case "fulcrum":
        case "wheel":
        case "ramp":
        case "wedge":
        case "screw": {
            const [label, unit] = LABELS[level.kind];
            const values = sliderValues(level);
            return <Slider label={level.kind === "seesaw" ? `Where does ${level.who} sit?` : label} value={c.d} min={level.min} max={level.max} step={level.step} unit={unit} onChange={(v) => set({ d: snapTo(v, values) })} />;
        }
        case "pickkid":
            return (
                <div>
                    <p className="mb-1 text-sm font-bold">Who sits on the right?</p>
                    <div className="flex flex-wrap gap-2">
                        {level.kids.map((k) => (
                            <button key={k} type="button" aria-pressed={c.d === k} onClick={() => set({ d: k })} className={chip(c.d === k)}>
                                🧒 {k} kg
                            </button>
                        ))}
                    </div>
                </div>
            );
        case "pulley":
            return (
                <div className="flex flex-col gap-3 text-sm font-bold">
                    <div className="flex items-center gap-2">
                        <span>Pulleys that move with the box:</span>
                        <button type="button" aria-label="Fewer movable pulleys" disabled={c.m <= 0} onClick={() => set({ m: c.m - 1 })} className="rounded-full border-2 border-border bg-card px-3 py-0.5 text-lg disabled:opacity-40">
                            −
                        </button>
                        <span className="w-4 text-center font-mono text-base">{c.m}</span>
                        <button type="button" aria-label="More movable pulleys" disabled={c.m >= 3} onClick={() => set({ m: c.m + 1 })} className="rounded-full border-2 border-border bg-card px-3 py-0.5 text-lg disabled:opacity-40">
                            +
                        </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span>Tie the rope end to:</span>
                        <button type="button" aria-pressed={c.m > 0 && c.tie === "ceiling"} disabled={c.m === 0} onClick={() => set({ tie: "ceiling" })} className={`${chip(c.m > 0 && c.tie === "ceiling")} disabled:opacity-50`}>
                            the beam
                        </button>
                        <button type="button" aria-pressed={c.m > 0 && c.tie === "load"} disabled={c.m === 0} onClick={() => set({ tie: "load" })} className={`${chip(c.m > 0 && c.tie === "load")} disabled:opacity-50`}>
                            the box
                        </button>
                    </div>
                    <label className="flex items-center gap-2">
                        <input type="checkbox" checked={c.down} onChange={(e) => set({ down: e.target.checked })} className="h-5 w-5 accent-[#f97316]" />
                        <span>Add a fixed pulley so I pull down</span>
                    </label>
                </div>
            );
        case "gears": {
            const gs = gearStates(level, c);
            const last = gs[gs.length - 1];
            return (
                <div className="flex flex-col gap-3 text-sm font-bold">
                    <div>
                        <p className="mb-1">Last gear (teeth):</p>
                        <div className="flex flex-wrap gap-2">
                            {level.outs.map((t) => (
                                <button key={t} type="button" aria-pressed={c.d === t} onClick={() => set({ d: t })} className={chip(c.d === t)}>
                                    {t}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <p className="mb-1">Middle gears (tap to change):</p>
                        <div className="flex flex-wrap gap-2">
                            {c.list.map((t, i) => {
                                const opts = [0, ...level.idlers];
                                const next = opts[(opts.indexOf(t) + 1) % opts.length];
                                return (
                                    <button key={i} type="button" onClick={() => set({ list: c.list.map((v, j) => (j === i ? next : v)) })} className={chip(t > 0)}>
                                        {t > 0 ? `⚙️ ${t} teeth` : "➕ empty"}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <p className="font-normal">
                        Last gear: {last.dir === "cw" ? "↻ clockwise" : "↺ anticlockwise"}, {Number(last.rpm.toFixed(1))} rpm. Goal: {level.goal.dir === "cw" ? "↻ clockwise" : "↺ anticlockwise"}, {level.goal.rpm} rpm.
                    </p>
                </div>
            );
        }
        case "multi":
            return (
                <div>
                    <p className="mb-1 text-sm font-bold">Pick all the machines in the {level.thing}:</p>
                    <div className="flex flex-wrap gap-2">
                        {level.options.map((m) => {
                            const on = c.ids.includes(m);
                            return (
                                <button key={m} type="button" aria-pressed={on} onClick={() => set({ ids: on ? c.ids.filter((x) => x !== m) : [...c.ids, m] })} className={chip(on)}>
                                    {MACHINES[m].emoji} {MACHINES[m].name}
                                </button>
                            );
                        })}
                    </div>
                </div>
            );
        case "build":
            return (
                <div>
                    <p className="mb-1 text-sm font-bold">Pieces on the shelf (tap to add, tap a slot to remove):</p>
                    <div className="flex flex-wrap gap-2">
                        {level.pool.map((id) => {
                            const p = PIECES.find((x) => x.id === id)!;
                            const used = c.ids.includes(id);
                            return (
                                <button
                                    key={id}
                                    type="button"
                                    disabled={used || !c.ids.includes("")}
                                    title={`${p.name}: ${p.how}`}
                                    onClick={() => {
                                        const i = c.ids.indexOf("");
                                        if (i >= 0) set({ ids: c.ids.map((v, j) => (j === i ? id : v)) });
                                    }}
                                    className="rounded-xl border-2 border-border bg-card px-2 py-1 text-left text-xs font-bold hover:bg-accent disabled:opacity-35"
                                >
                                    <span className="text-lg">{p.emoji}</span> {p.name}
                                    <span className="block font-normal text-muted-foreground">
                                        {p.takes} → {p.gives}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            );
        case "sort":
            return <p className="text-sm text-muted-foreground">Tap 1, 2 or 3 next to each lever. Class 1: pivot in the middle. Class 2: load in the middle. Class 3: effort in the middle.</p>;
        case "hunt":
            return <p className="text-sm text-muted-foreground">Tap the pictures. Tap again to take a pick back. Then press the button to check.</p>;
    }
}
