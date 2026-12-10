"use client";

import { useMemo, useState } from "react";
import type { ListLab as ListLabData } from "../../next-lab/missions";
import { LIST_EVENTS, simulateList, startList, type KeyMode, type ListEvent } from "../../next-lab/reconcile";
import { CodeBox } from "./parts";

const MODES: { id: KeyMode; label: string; code: string }[] = [
    { id: "index", label: "key={index}", code: "items.map((item, i) => <Row key={i} item={item} />)" },
    { id: "id", label: "key={item}", code: "items.map((item) => <Row key={item} item={item} />)" },
    { id: "random", label: "key={Math.random()}", code: "items.map((item) => <Row key={Math.random()} item={item} />)" },
];

/** Rows with their own tick box. The key decides which row keeps which state. */
export default function ListLab({ lab, onSolved }: { lab: ListLabData; onSolved: () => void }) {
    const [mode, setMode] = useState<KeyMode>("index");
    const [events, setEvents] = useState<ListEvent[]>([]);
    const steps = useMemo(() => simulateList(mode, events), [mode, events]);
    const last = steps.at(-1);
    const state = last?.state ?? startList(mode);
    const m = MODES.find((x) => x.id === mode)!;

    function go(nextMode: KeyMode, nextEvents: ListEvent[]) {
        setMode(nextMode);
        setEvents(nextEvents);
        if (lab.check(simulateList(nextMode, nextEvents))) onSolved();
    }
    return (
        <div className="flex flex-col gap-3">
            <div className="rounded-2xl border-2 border-border bg-card p-3">
                <p className="mb-1 text-sm font-bold">Which key does the list use?</p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Key">
                    {MODES.map((o) => (
                        <button key={o.id} type="button" role="radio" aria-checked={mode === o.id} onClick={() => go(o.id, [])} className={`rounded-full border-2 px-3 py-1 font-mono text-sm font-semibold ${mode === o.id ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}>
                            {mode === o.id ? "● " : "○ "}
                            {o.label}
                        </button>
                    ))}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Changing the key starts the list again.</p>
            </div>
            <CodeBox code={m.code} />
            <ul className="space-y-2 rounded-2xl border-2 border-border bg-card p-3" aria-label="Rows on screen">
                {state.rows.map((r) => (
                    <li key={r.key} className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 ${r.ticked ? "border-mint bg-mint/25" : "border-border bg-background"}`}>
                        <span aria-hidden="true" className="text-xl">
                            {r.ticked ? "☑" : "☐"}
                        </span>
                        <span className="flex-1 font-semibold">{r.item}</span>
                        <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs" title="The row that is really on the page. A new number means React built a new row.">
                            row #{r.instance}
                        </span>
                        <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs">key {r.key}</span>
                    </li>
                ))}
            </ul>
            <div className="flex flex-wrap gap-2">
                {LIST_EVENTS.map((e) => (
                    <button key={e.id} type="button" onClick={() => go(mode, [...events, e.id])} className="btn-chunky btn-chunky-primary !py-2 text-sm">
                        {e.label}
                    </button>
                ))}
                <button type="button" onClick={() => go(mode, [])} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ↺ Start again
                </button>
            </div>
            <section aria-live="polite" className="rounded-2xl border-2 border-border bg-background p-3 text-sm">
                {last ? (
                    <>
                        <p className="font-semibold">
                            {last.reused} row{last.reused === 1 ? "" : "s"} kept, {last.mounted} built new, {last.unmounted} thrown away.
                        </p>
                        <p className="mt-1">
                            The tick is on: <strong>{state.rows.filter((r) => r.ticked).map((r) => r.item).join(", ") || "nothing"}</strong>. It started on Banana.
                        </p>
                    </>
                ) : (
                    <p>Banana is ticked. The tick is state inside its row. Press a button.</p>
                )}
            </section>
        </div>
    );
}
