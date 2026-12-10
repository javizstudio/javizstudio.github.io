"use client";

import { EVENTS, ERAS, eraOf } from "../../history-time-machine/data";
import { agoLabel, REF_YEAR } from "../../history-time-machine/dates";
import { STAMPS, type Progress } from "../../history-time-machine/game";
import { deepPos } from "../../history-time-machine/timeline";

/** The time passport: one stamp for each era and three special ones. */
export function Passport({ progress }: { progress: Progress }) {
    const got = STAMPS.filter((s) => s.earned(progress));
    return (
        <section className="card-pop p-4">
            <h2 className="text-2xl font-extrabold">🛂 Time passport</h2>
            <p className="mb-3 text-muted-foreground">
                {got.length} of {STAMPS.length} stamps. Finish every activity in an era to earn its stamp.
            </p>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {STAMPS.map((s, i) => {
                    const on = s.earned(progress);
                    const era = ERAS.find((e) => `era-${e.id}` === s.id);
                    return (
                        <li
                            key={s.id}
                            className={`flex flex-col items-center gap-1 rounded-2xl border-4 p-3 text-center ${on ? "bg-[#fffbeb]" : "border-dashed border-border bg-card opacity-60"}`}
                            style={on ? { borderColor: era?.color ?? "#7c3aed", transform: `rotate(${((i * 7) % 9) - 4}deg)` } : undefined}
                        >
                            <span className="text-4xl" aria-hidden>
                                {on ? s.emoji : "❔"}
                            </span>
                            <span className="font-extrabold">{s.name}</span>
                            <span className="text-xs text-muted-foreground">{on ? "Stamped!" : s.about}</span>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

/** Deep time on a ruler where each step down is ten times further back. */
export function DeepLadder() {
    const rows = [
        ...EVENTS.filter((e) => e.era === "deep").map((e) => ({ id: e.id, title: e.title, ago: REF_YEAR - e.year })),
        { id: "sapiens", title: "Homo sapiens appear", ago: 300000 },
        { id: "pyramid", title: "The Great Pyramid is built", ago: 4585 },
        { id: "now", title: "Today", ago: 1 },
    ].sort((a, b) => b.ago - a.ago);
    return (
        <section className="card-pop p-4">
            <h3 className="text-xl font-extrabold" style={{ color: eraOf("deep").color }}>
                The deep time ruler
            </h3>
            <p className="mb-3 text-sm text-muted-foreground">The longer the bar, the longer ago. Each tenth of the bar means ten times further back in time.</p>
            <ul className="flex flex-col gap-2">
                {rows.map((r) => (
                    <li key={r.id}>
                        <div className="flex justify-between text-sm font-bold">
                            <span>{r.title}</span>
                            <span>{r.ago <= 1 ? "now" : agoLabel(r.ago)}</span>
                        </div>
                        <div className="h-3 rounded-full bg-slate-200">
                            <div className="h-3 rounded-full" style={{ width: `${Math.max(2, deepPos(r.ago) * 100)}%`, background: eraOf("deep").color }} />
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}
