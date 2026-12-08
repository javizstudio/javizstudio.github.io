"use client";

import { useState } from "react";
import { KIND_ORDER, KINDS, type Field, type Kind, type SettingValue } from "../../system-design-lab/config";
import type { Report } from "../../system-design-lab/engine";
import { canConnect, edgeId, fieldsOf, flag, num, str, type Design, type Node } from "../../system-design-lab/graph";
import { fmtRps } from "./Board";

/** The row of components. Tap one to add it, or drag it onto the board. */
export function Palette({ onAdd, onDragStart, allowed }: { onAdd: (k: Kind) => void; onDragStart: (k: Kind, e: React.PointerEvent) => void; allowed: Kind[] | null }) {
    return (
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="toolbar" aria-label="Components">
            {KIND_ORDER.filter((k) => !allowed || allowed.includes(k)).map((k) => (
                <button
                    key={k}
                    type="button"
                    title={`${KINDS[k].label}: ${KINDS[k].about}`}
                    onPointerDown={(e) => {
                        if (e.button === 0 || e.pointerType === "touch") onDragStart(k, e);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onAdd(k);
                        }
                    }}
                    className="flex shrink-0 touch-none select-none flex-col items-center rounded-xl border-2 border-border bg-card px-2.5 py-1 text-xs font-semibold hover:bg-accent"
                >
                    <span aria-hidden="true" className="text-lg leading-none">
                        {KINDS[k].icon}
                    </span>
                    <span>{KINDS[k].label.replace("Load balancer", "Balancer").replace("Third-party API", "3rd-party").replace("SQL database", "SQL DB").replace("NoSQL key-value", "NoSQL KV").replace("Object storage", "Objects").replace("Queue + workers", "Queue")}</span>
                </button>
            ))}
        </div>
    );
}

function FieldInput({ f, value, onChange }: { f: Field; value: SettingValue; onChange: (v: SettingValue) => void }) {
    if (f.type === "bool") {
        return (
            <label className="flex items-start gap-2 text-sm font-semibold">
                <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4 accent-[#f97316]" />
                <span>
                    {f.label}
                    {f.help && <span className="block text-xs font-normal text-muted-foreground">{f.help}</span>}
                </span>
            </label>
        );
    }
    if (f.type === "select") {
        return (
            <label className="block text-sm font-semibold">
                {f.label}
                <select value={String(value)} onChange={(e) => onChange(e.target.value)} className="mt-1 block w-full rounded-lg border-2 border-border bg-card px-2 py-1 text-sm">
                    {f.options!.map((o) => (
                        <option key={o} value={o}>
                            {o}
                        </option>
                    ))}
                </select>
                {f.help && <span className="block text-xs font-normal text-muted-foreground">{f.help}</span>}
            </label>
        );
    }
    const v = Number(value);
    const slider = ((f.max! - f.min!) / f.step!) <= 200;
    return (
        <label className="block text-sm font-semibold">
            <span className="flex items-center justify-between gap-2">
                <span>{f.label}</span>
                <input
                    type="number"
                    value={v}
                    min={f.min}
                    max={f.max}
                    step={f.step}
                    onChange={(e) => {
                        const x = Number(e.target.value);
                        if (Number.isFinite(x)) onChange(Math.max(f.min!, Math.min(f.max!, x)));
                    }}
                    className="w-24 rounded-lg border-2 border-border bg-card px-2 py-0.5 text-right font-mono text-sm"
                />
            </span>
            {slider && <input type="range" min={f.min} max={f.max} step={f.step} value={v} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#f97316]" />}
            {f.help && <span className="block text-xs font-normal text-muted-foreground">{f.help}</span>}
        </label>
    );
}

export function NodePanel({
    node,
    design,
    report,
    onSet,
    onDelete,
    onConnect,
    onDeleteEdge,
    note,
}: {
    node: Node | null;
    design: Design;
    report: Report | null;
    onSet: (id: string, key: string, v: SettingValue) => void;
    onDelete: (id: string) => void;
    onConnect: (from: string, to: string) => void;
    onDeleteEdge: (from: string, to: string) => void;
    note?: string;
}) {
    const [target, setTarget] = useState("");
    if (!node) {
        return (
            <section className="card-pop p-3 text-sm" aria-label="Component settings">
                <p className="font-bold">⚙ Settings</p>
                <p className="text-muted-foreground">Tap a component on the board to change its settings. Drag the round dot on its right side to another component to draw an arrow. Tap an arrow to remove it.</p>
            </section>
        );
    }
    const k = KINDS[node.kind];
    const m = report?.nodes[node.id];
    const out = design.edges.filter((e) => e.from === node.id);
    const options = design.nodes.filter((n) => n.id !== node.id && !canConnect(design, node.id, n.id));
    const valid = options.some((o) => o.id === target) ? target : (options[0]?.id ?? "");
    return (
        <section className="card-pop space-y-3 p-3" aria-label="Component settings">
            <div className="flex items-start gap-2">
                <span aria-hidden="true" className="text-2xl leading-none">
                    {k.icon}
                </span>
                <div className="min-w-0 flex-1">
                    <p className="font-bold">
                        {k.label} <span className="font-mono text-xs text-muted-foreground">{node.id}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{k.about}</p>
                </div>
                {node.kind !== "client" && (
                    <button type="button" onClick={() => onDelete(node.id)} className="rounded-full border-2 border-border px-2 py-0.5 text-xs font-semibold hover:bg-accent" aria-label={`Delete ${k.label}`}>
                        🗑 Delete
                    </button>
                )}
            </div>
            {m && node.kind !== "client" && (
                <dl className="grid grid-cols-3 gap-1 rounded-xl bg-background p-2 text-center text-xs">
                    <div>
                        <dt className="text-muted-foreground">Busy</dt>
                        <dd className="font-mono text-sm font-bold">{node.down ? "down" : `${Math.round(m.util * 100)}%`}</dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Requests/s</dt>
                        <dd className="font-mono text-sm font-bold">{fmtRps(m.rps)}</dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">p99 here</dt>
                        <dd className="font-mono text-sm font-bold">{m.rps > 0 ? `${Math.round(m.p99Ms)} ms` : "-"}</dd>
                    </div>
                </dl>
            )}
            {note && <p className="rounded-xl bg-[#fef3c7] px-2 py-1 text-xs text-[#78350f]">{note}</p>}
            <div className="space-y-2">
                {fieldsOf(node.kind).map((f) => (
                    <FieldInput key={f.key} f={f} value={f.type === "num" ? num(node, f.key) : f.type === "bool" ? flag(node, f.key) : str(node, f.key)} onChange={(v) => onSet(node.id, f.key, v)} />
                ))}
                {fieldsOf(node.kind).length === 0 && <p className="text-xs text-muted-foreground">Nothing to set. It just works.</p>}
            </div>
            <div className="border-t-2 border-border pt-2">
                <p className="text-sm font-bold">➡ Sends requests to</p>
                {out.length === 0 && <p className="text-xs text-muted-foreground">Nothing yet.</p>}
                <ul className="space-y-1">
                    {out.map((e) => (
                        <li key={edgeId(e)} className="flex items-center gap-2 text-sm">
                            <span>
                                {KINDS[design.nodes.find((n) => n.id === e.to)?.kind ?? "app"].icon} <span className="font-mono text-xs">{e.to}</span>
                            </span>
                            <button type="button" onClick={() => onDeleteEdge(e.from, e.to)} className="ml-auto rounded-full border-2 border-border px-2 text-xs font-semibold hover:bg-accent" aria-label={`Remove arrow to ${e.to}`}>
                                ✕ remove
                            </button>
                        </li>
                    ))}
                </ul>
                {options.length > 0 && (
                    <div className="mt-2 flex gap-2">
                        <label className="sr-only" htmlFor="sd-target">
                            Connect to
                        </label>
                        <select id="sd-target" value={valid} onChange={(e) => setTarget(e.target.value)} className="min-w-0 flex-1 rounded-lg border-2 border-border bg-card px-2 py-1 text-sm">
                            {options.map((o) => (
                                <option key={o.id} value={o.id}>
                                    {KINDS[o.kind].icon} {KINDS[o.kind].label} ({o.id})
                                </option>
                            ))}
                        </select>
                        <button type="button" onClick={() => valid && onConnect(node.id, valid)} className="rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
                            + Connect
                        </button>
                    </div>
                )}
            </div>
        </section>
    );
}
