"use client";

import { useEffect, useState } from "react";
import { LIGHT_NAMES, PLANT_DAYS, STATUS_TEXT, WATER_NAMES, growPot, potStatus, type Light, type PotSetting, type Water } from "../../nature-lab/nature";
import type { BoardProps } from "./drag";
import { LIGHT_ICONS, PotScene, WATER_ICONS } from "./PotScene";

const NAMES = ["A", "B", "C"];

export default function GardenBoard({ state, setState, win, onCheck, sound }: BoardProps<"garden">) {
    const [day, setDay] = useState(0);
    const [running, setRunning] = useState(false);

    useEffect(() => {
        if (!running) return;
        const t = setInterval(() => setDay((d) => Math.min(PLANT_DAYS, d + 1)), 320);
        return () => clearInterval(t);
    }, [running]);
    useEffect(() => {
        if (running && day >= PLANT_DAYS) {
            const t = setTimeout(() => {
                setRunning(false);
                onCheck({ kind: "garden", pots: state.pots });
            }, 500);
            return () => clearTimeout(t);
        }
    }, [running, day, onCheck, state.pots]);

    const set = (i: number, p: Partial<PotSetting>) => {
        if (running || win) return;
        setDay(0);
        setState({ kind: "garden", pots: state.pots.map((x, k) => (k === i ? { ...x, ...p } : x)) });
        sound("pop");
    };
    const finished = day >= PLANT_DAYS;
    return (
        <div className="flex flex-col gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#fef3c7] p-3 sm:p-4">
            <div className="grid grid-cols-3 gap-2 sm:gap-4">
                {state.pots.map((p, i) => {
                    const h = growPot(p)[Math.min(day, PLANT_DAYS)];
                    const status = day > 0 ? potStatus(p) : null;
                    return (
                        <div key={i} className="flex flex-col gap-2">
                            <p className="text-center text-sm font-extrabold">Pot {NAMES[i]}</p>
                            <PotScene setting={p} height={h} status={day > 0 ? status : null} day={day} />
                            <p className="min-h-[2.6rem] text-center text-xs font-bold leading-tight sm:text-sm">{finished && status ? STATUS_TEXT[status] : day > 0 ? `${h.toFixed(1)} cm` : "A seedling (1 cm)"}</p>
                            <div className="flex flex-col gap-1">
                                <p className="text-center text-[11px] font-bold text-[#92400e]">Light: {LIGHT_NAMES[p.light]}</p>
                                <div className="flex justify-center gap-1">
                                    {([0, 1, 2] as Light[]).map((l) => (
                                        <button key={l} type="button" disabled={running || win} onClick={() => set(i, { light: l })} aria-label={`Pot ${NAMES[i]} light: ${LIGHT_NAMES[l]}`} aria-pressed={p.light === l} className={`h-10 w-10 rounded-xl border-2 text-lg ${p.light === l ? "border-[#f97316] bg-[#ffedd5]" : "border-[#e2e8f0] bg-white"}`}>
                                            {LIGHT_ICONS[l]}
                                        </button>
                                    ))}
                                </div>
                                <p className="text-center text-[11px] font-bold text-[#0369a1]">Water: {WATER_NAMES[p.water]}</p>
                                <div className="flex flex-wrap justify-center gap-1">
                                    {([0, 1, 2, 3] as Water[]).map((w) => (
                                        <button key={w} type="button" disabled={running || win} onClick={() => set(i, { water: w })} aria-label={`Pot ${NAMES[i]} water: ${WATER_NAMES[w]}`} aria-pressed={p.water === w} className={`h-10 w-10 rounded-xl border-2 text-lg ${p.water === w ? "border-[#0ea5e9] bg-[#e0f2fe]" : "border-[#e2e8f0] bg-white"}`}>
                                            {WATER_ICONS[w]}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                    type="button"
                    disabled={running || win}
                    onClick={() => {
                        setDay(0);
                        setRunning(true);
                        if (state.pots.some((p) => p.water > 0)) sound("rain");
                    }}
                    className="btn-chunky btn-chunky-primary"
                >
                    {running ? `Day ${day} of ${PLANT_DAYS}...` : "▶ Run 10 days"}
                </button>
            </div>
            <p className="text-center text-xs font-semibold text-[#92400e]">This is a simple model. Real plants are more complicated, but light and water matter a lot.</p>
        </div>
    );
}
