"use client";

import { LAYERS, creatureById } from "../../big-history/data";

const num = (n: number) => String(Number(n.toPrecision(5)));
/** "486.85 to 443.1 million years ago", "older than 538.8 million years" */
export const layerAges = (l: { from: number; to: number }) => (l.from >= 1000 ? `older than ${num(l.to)} million years` : l.to === 0 ? `${num(l.from)} million years ago until now` : `${num(l.from)} to ${num(l.to)} million years ago`);

export type Dug = Record<string, string[]>; // layer id -> creature ids found there

/** A column of rock layers. Younger rock is on top, like in a real cliff. Tap a layer to dig there. */
export default function RockColumn({ layerIds, dug, onDig, hideDates, picking, flash }: { layerIds: string[]; dug: Dug; onDig?: (layerId: string) => void; hideDates?: boolean; picking?: boolean; flash?: string | null }) {
    return (
        <ol className="flex flex-col overflow-hidden rounded-2xl border-4 border-[#44403c]" aria-label="Rock layers. Younger rock is on top.">
            {layerIds.map((id) => {
                const l = LAYERS.find((x) => x.id === id)!;
                const here = dug[id] ?? [];
                const Tag = onDig ? "button" : "div";
                return (
                    <li key={id}>
                        <Tag
                            {...(onDig ? { type: "button" as const, onClick: () => onDig(id), "aria-label": `Dig in the ${l.name} layer` } : {})}
                            className={`flex min-h-[60px] w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left text-white transition ${onDig ? "cursor-pointer hover:brightness-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#fde047]" : ""} ${flash === id ? "animate-pulse ring-4 ring-inset ring-[#fde047]" : ""} ${picking ? "ring-2 ring-inset ring-white/30" : ""}`}
                            style={{ backgroundColor: l.color }}
                        >
                            <span className="min-w-0 flex-1">
                                <span className="block text-lg font-extrabold leading-tight">{l.name}</span>
                                <span className="block text-xs opacity-90">
                                    {l.age}
                                    {!hideDates && ` · ${layerAges(l)}`}
                                </span>
                            </span>
                            <span className="flex flex-wrap gap-1">
                                {here.map((cid) => (
                                    <span key={cid} className="rounded-full bg-white/90 px-2 py-0.5 text-sm font-bold text-[#1c1917]">
                                        {creatureById(cid).emoji} {creatureById(cid).name}
                                    </span>
                                ))}
                            </span>
                        </Tag>
                    </li>
                );
            })}
        </ol>
    );
}
