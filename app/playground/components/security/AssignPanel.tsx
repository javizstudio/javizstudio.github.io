"use client";

import { useState } from "react";
import type { AssignTask } from "../../security-lab/types";
import { ThreatDiagram } from "./Diagram";

export function AssignPanel({ task, picks, onChange }: { task: AssignTask; picks: Record<string, number>; onChange: (p: Record<string, number>) => void }) {
    const [active, setActive] = useState<string | undefined>(undefined);
    const set = (id: string, i: number) => onChange({ ...picks, [id]: i });
    return (
        <div className="flex flex-col gap-3">
            <p className="font-semibold">{task.prompt}</p>
            {task.diagram && <ThreatDiagram active={active} />}
            {task.facts && (
                <ul className="list-disc rounded-2xl border-2 border-border bg-background p-3 pl-8 text-sm">
                    {task.facts.map((f) => (
                        <li key={f}>{f}</li>
                    ))}
                </ul>
            )}
            <ol className="grid gap-3">
                {task.rows.map((r, n) => {
                    const many = r.options.length > 3;
                    return (
                        <li key={r.id} onMouseEnter={() => setActive(r.at)} onFocus={() => setActive(r.at)} className="rounded-2xl border-2 border-border bg-card p-3">
                            <p className="mb-2 text-sm">
                                <span className="mr-1 font-bold text-muted-foreground">{n + 1}.</span>
                                {r.text}
                            </p>
                            {many ? (
                                <select value={picks[r.id] ?? ""} onChange={(e) => set(r.id, Number(e.target.value))} aria-label={`Answer for row ${n + 1}`} className="w-full rounded-xl border-2 border-border bg-background px-3 py-2 text-sm font-semibold">
                                    <option value="" disabled>
                                        Choose…
                                    </option>
                                    {r.options.map((o, i) => (
                                        <option key={o} value={i}>
                                            {o}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <div className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]" role="radiogroup" aria-label={`Answer for row ${n + 1}`}>
                                    {r.options.map((o, i) => (
                                        <button key={o} type="button" role="radio" aria-checked={picks[r.id] === i} onClick={() => set(r.id, i)} className={`rounded-xl border-2 px-3 py-1.5 text-left text-sm font-semibold ${picks[r.id] === i ? "border-primary bg-primary/20" : "border-border bg-background hover:bg-accent"}`}>
                                            {o}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}
