"use client";

import { useState } from "react";
import { MOHS, TOOLS, mineralById, scratches, toolById } from "../../rock-lab/minerals";
import { Chip, type SceneProps } from "./common";

/** Scratch, streak and lustre bench for one sample */
function Bench({ sampleId, onTool, tool, scratchOnly }: { sampleId: string; onTool?: (id: string) => void; tool?: string | null; scratchOnly?: boolean }) {
    const m = mineralById(sampleId);
    const [log, setLog] = useState<string[]>([]);
    const [streak, setStreak] = useState(false);
    const [lustre, setLustre] = useState(false);
    const [last, setLast] = useState<{ tool: string; yes: boolean; equal: boolean } | null>(null);
    const test = (id: string) => {
        const t = toolById(id);
        const yes = scratches(t.hardness, m.hardness);
        const equal = t.hardness === m.hardness;
        setLast({ tool: id, yes, equal });
        const line = yes ? `${t.name} scratches it.` : equal ? `${t.name} and the sample are equally hard. No clear scratch.` : `${t.name} does NOT scratch it.`;
        setLog((l) => (l.includes(line) ? l : [...l, line]));
        onTool?.(id);
    };
    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3 rounded-xl border-2 border-border bg-card p-3">
                <svg viewBox="0 0 80 80" className="h-20 w-20 shrink-0" role="img" aria-label="Mystery sample">
                    <polygon points="14,50 30,18 58,14 70,40 52,66 24,64" fill={m.color} stroke="#0f172a" strokeWidth={3} />
                    <polygon points="30,18 40,36 14,50" fill="#ffffff55" />
                    <text x={40} y={46} textAnchor="middle" fontSize={20} fontWeight={800} fill="#0f172a">
                        ?
                    </text>
                </svg>
                <div className="text-sm">
                    <p className="font-bold">The sample</p>
                    <p>{streak || lustre ? "Tests so far:" : "Run the tests below."}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                        {streak && <Chip tone="good">Streak: {m.streak}</Chip>}
                        {lustre && <Chip tone="good">Lustre: {m.lustre}</Chip>}
                    </div>
                </div>
            </div>
            <div>
                <p className="mb-1 text-sm font-bold">Scratch it with:</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {TOOLS.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => test(t.id)}
                            aria-pressed={tool === t.id}
                            className={`rounded-xl border-2 px-2 py-2 text-left text-sm font-semibold ${tool === t.id ? "border-[#ea580c] bg-[#ffedd5]" : "border-border bg-card hover:bg-accent"}`}
                        >
                            {t.icon} {t.name}
                            <span className="block text-xs font-normal text-muted-foreground">{MOHS.find((x) => x.id === t.id) ? `Mohs ${t.hardness}` : `about ${t.hardness}`}</span>
                        </button>
                    ))}
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                {!scratchOnly && (
                    <>
                        <button type="button" onClick={() => setStreak(true)} className="rounded-xl border-2 border-border bg-card px-3 py-2 text-sm font-bold hover:bg-accent">
                            ⬜ Rub on streak plate
                        </button>
                        <button type="button" onClick={() => setLustre(true)} className="rounded-xl border-2 border-border bg-card px-3 py-2 text-sm font-bold hover:bg-accent">
                            🔍 Look at the shine
                        </button>
                    </>
                )}
            </div>
            <div aria-live="polite" className="rounded-xl border-2 border-dashed border-border p-3 text-sm">
                {last ? (
                    <p className="font-bold">{last.yes ? "✅ Scratch! The tool is harder." : last.equal ? "🟰 Same hardness." : "❌ No scratch. The tool is softer."}</p>
                ) : (
                    <p className="text-muted-foreground">Pick a tool to see what happens.</p>
                )}
                {log.length > 0 && (
                    <ul className="mt-1 list-disc pl-5">
                        {log.map((l) => (
                            <li key={l}>{l}</li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}

export function ScratchScene({ level, state, set }: SceneProps<"scratch">) {
    return <Bench sampleId={level.mystery} tool={state.tool} onTool={(id) => set({ tool: id })} scratchOnly />;
}

export function IdentifyScene({ level, state, set }: SceneProps<"identify">) {
    return (
        <div className="flex flex-col gap-3">
            <p className="rounded-xl bg-[#fef3c7] p-3 text-sm font-semibold text-[#78350f]">{level.looks}</p>
            <Bench sampleId={level.mystery} />
            <div>
                <p className="mb-1 text-sm font-bold">Which mineral is it?</p>
                <div className="grid gap-2 sm:grid-cols-2">
                    {level.candidates.map((id) => {
                        const m = mineralById(id);
                        return (
                            <button key={id} type="button" aria-pressed={state.guess === id} onClick={() => set({ guess: id })} className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${state.guess === id ? "border-[#ea580c] bg-[#ffedd5]" : "border-border bg-card hover:bg-accent"}`}>
                                {m.name}
                                <span className="block text-xs font-normal text-muted-foreground">{m.looks}</span>
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

export function OrderScene({ level, state, set }: SceneProps<"order">) {
    const order = state.order ?? level.items.map((i) => i.id);
    const move = (i: number, d: number) => {
        const j = i + d;
        if (j < 0 || j >= order.length) return;
        const next = [...order];
        [next[i], next[j]] = [next[j], next[i]];
        set({ order: next });
    };
    return (
        <div className="flex flex-col gap-2">
            <p className="text-sm font-bold text-muted-foreground">⬆ {level.top}</p>
            <ol className="flex flex-col gap-1">
                {order.map((id, i) => {
                    const it = level.items.find((x) => x.id === id)!;
                    return (
                        <li key={id} className="flex items-center gap-2 rounded-xl border-2 border-border px-3 py-2" style={{ background: it.color }}>
                            <span className="w-5 font-mono text-sm text-[#0f172a]">{i + 1}</span>
                            <span className="flex-1 font-bold text-[#0f172a]">{it.label}</span>
                            <button type="button" aria-label={`Move ${it.label} up`} disabled={i === 0} onClick={() => move(i, -1)} className="h-9 w-9 rounded-lg border-2 border-[#0f172a] bg-white text-[#0f172a] disabled:opacity-30">
                                ▲
                            </button>
                            <button type="button" aria-label={`Move ${it.label} down`} disabled={i === order.length - 1} onClick={() => move(i, 1)} className="h-9 w-9 rounded-lg border-2 border-[#0f172a] bg-white text-[#0f172a] disabled:opacity-30">
                                ▼
                            </button>
                        </li>
                    );
                })}
            </ol>
            <p className="text-sm font-bold text-muted-foreground">⬇ {level.bottom}</p>
        </div>
    );
}
