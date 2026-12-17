"use client";

import { ROWS } from "../../beat-maker/grid";
import type { Channel } from "../../beat-maker/mix";

/** A volume slider, mute (M) and solo (S) for each instrument. */
export function Mixer({ mix, onChange }: { mix: Channel[]; onChange: (row: number, patch: Partial<Channel>) => void }) {
    return (
        <details className="rounded-2xl border-2 border-border bg-card p-3">
            <summary className="cursor-pointer font-bold">🎚 Mixer: volume, mute and solo</summary>
            <p className="mt-1 text-sm text-muted-foreground">M mutes an instrument. S plays only that instrument.</p>
            <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {ROWS.map((r, i) => (
                    <li key={r.id} className="flex items-center gap-2 text-sm">
                        <span className="w-28 truncate font-semibold">
                            {r.icon} {r.label}
                        </span>
                        <input type="range" min={0} max={1} step={0.05} value={mix[i].vol} onChange={(e) => onChange(i, { vol: Number(e.target.value) })} className="min-w-0 flex-1" style={{ accentColor: r.color }} aria-label={`${r.label} volume`} />
                        <button type="button" aria-pressed={mix[i].mute} aria-label={`Mute ${r.label}`} onClick={() => onChange(i, { mute: !mix[i].mute })} className={`h-7 w-7 rounded-md border-2 border-border text-xs font-extrabold ${mix[i].mute ? "bg-[#ef4444] text-white" : "bg-card"}`}>
                            M
                        </button>
                        <button type="button" aria-pressed={mix[i].solo} aria-label={`Solo ${r.label}`} onClick={() => onChange(i, { solo: !mix[i].solo })} className={`h-7 w-7 rounded-md border-2 border-border text-xs font-extrabold ${mix[i].solo ? "bg-[#eab308] text-[#0f172a]" : "bg-card"}`}>
                            S
                        </button>
                    </li>
                ))}
            </ul>
        </details>
    );
}
