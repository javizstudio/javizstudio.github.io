"use client";

import { useState } from "react";
import { DINOS, PERIODS, type Dino, type DinoId } from "../../dino-dig/data";
import { shapeOf } from "../../dino-dig/skeleton";
import { Skeleton } from "./art";

const DIET: Record<string, string> = { plants: "🌿 Plant eater", meat: "🥩 Meat eater", both: "🍽️ Eats both" };

export function DinoCard({ dino }: { dino: Dino }) {
    const period = PERIODS.find((p) => p.id === dino.period)!;
    const shape = shapeOf(dino.id);
    return (
        <article className="card-pop flex flex-col gap-3 p-4" aria-label={`Fact card: ${dino.name}`}>
            <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-[#ecfccb] p-1">
                    <Skeleton shape={shape} color={dino.color} label={`${dino.name}, cartoon`} />
                </div>
                <div className="rounded-xl bg-[#f8fafc] p-1">
                    <Skeleton shape={shape} label={`${dino.name}, skeleton`} />
                </div>
            </div>
            <div>
                <h3 className="text-2xl font-extrabold">{dino.name}</h3>
                <p className="text-sm text-muted-foreground">Say it: {dino.say}</p>
            </div>
            <dl className="grid gap-2 text-base">
                <div>
                    <dt className="font-bold">⏳ When it lived</dt>
                    <dd>
                        <span className="rounded-full px-2 py-0.5 font-bold text-white" style={{ background: period.color }}>
                            {period.name}
                        </span>{" "}
                        {dino.when}.
                    </dd>
                </div>
                <div>
                    <dt className="font-bold">{DIET[dino.diet]}</dt>
                    <dd>{dino.dietText}</dd>
                </div>
                <div>
                    <dt className="font-bold">📏 How big</dt>
                    <dd>{dino.size}</dd>
                </div>
                <div>
                    <dt className="font-bold">⭐ Fun fact</dt>
                    <dd>{dino.fun}</dd>
                </div>
            </dl>
        </article>
    );
}

export default function Gallery({ found }: { found: DinoId[] }) {
    const [open, setOpen] = useState<DinoId | null>(null);
    const dino = DINOS.find((d) => d.id === open);
    return (
        <div className="flex flex-col gap-4">
            <p className="text-muted-foreground">
                Museum gallery: {found.length} of {DINOS.length} dinosaurs found. Tap one to read its card.
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {DINOS.map((d) => {
                    const ok = found.includes(d.id);
                    return (
                        <button
                            key={d.id}
                            type="button"
                            disabled={!ok}
                            onClick={() => setOpen(d.id === open ? null : d.id)}
                            className={`flex flex-col items-center gap-1 rounded-2xl border-2 p-2 text-center ${ok ? "border-border bg-card hover:bg-accent" : "border-dashed border-border bg-[#f1f5f9] opacity-70"} ${open === d.id ? "ring-4 ring-[#f59e0b]" : ""}`}
                        >
                            {ok ? <Skeleton shape={shapeOf(d.id)} color={d.color} label={d.name} /> : <span className="flex aspect-[400/240] w-full items-center justify-center text-5xl text-muted-foreground">?</span>}
                            <span className="text-sm font-bold">{ok ? d.name : "Not found yet"}</span>
                        </button>
                    );
                })}
            </div>
            {dino && <DinoCard dino={dino} />}
        </div>
    );
}
