"use client";

import { useRef, useState } from "react";
import { currencyById, formatMoney, totalOf, piecesOf, type Counts, type CurrencyId } from "../../time-and-money/money";
import type { PicnicItem } from "../../time-and-money/model";
import { MoneyArt } from "./MoneyArt";

// ---------- number pad ----------
const KEY = "min-h-16 rounded-2xl border-4 border-border bg-card text-3xl font-extrabold hover:bg-accent active:scale-95 disabled:opacity-50 touch-manipulation";

/** A keypad. `shown` is what the display says. */
export function KeyPad({ shown, disabled, onDigit, onBack, onSubmit, canSubmit }: { shown: React.ReactNode; disabled: boolean; onDigit: (d: string) => void; onBack: () => void; onSubmit: () => void; canSubmit: boolean }) {
    return (
        <div className="mx-auto w-full max-w-xs">
            <div className="mb-3 flex min-h-16 items-center justify-center gap-1 rounded-2xl border-4 border-primary bg-card px-3 text-4xl font-extrabold" aria-live="polite">
                {shown}
            </div>
            <div className="grid grid-cols-3 gap-2">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                    <button key={d} type="button" disabled={disabled} onClick={() => onDigit(d)} className={KEY}>
                        {d}
                    </button>
                ))}
                <button type="button" disabled={disabled} onClick={onBack} aria-label="Delete" className={KEY}>
                    ⌫
                </button>
                <button type="button" disabled={disabled} onClick={() => onDigit("0")} className={KEY}>
                    0
                </button>
                <button type="button" disabled={disabled || !canSubmit} onClick={onSubmit} aria-label="Check my answer" className="min-h-16 rounded-2xl border-4 border-mint bg-mint/40 text-3xl font-extrabold hover:bg-mint/60 active:scale-95 disabled:opacity-40 touch-manipulation">
                    ✔
                </button>
            </div>
        </div>
    );
}

// ---------- coins and notes into a purse or onto a counter ----------
type PickerProps = {
    cur: CurrencyId;
    allowed: number[];
    counts: Counts;
    where: "purse" | "counter";
    disabled: boolean;
    showTotal: boolean;
    onChange: (c: Counts) => void;
    onClink: () => void;
};
const MAX_PIECES = 30;

/** Tap a coin or note, or drag it, to put it in the purse (or on the counter). Tap a piece in the purse to take it out. */
export function MoneyPicker({ cur, allowed, counts, where, disabled, showTotal, onChange, onClink }: PickerProps) {
    const c = currencyById(cur);
    const zone = useRef<HTMLDivElement>(null);
    const down = useRef<{ v: number; x: number; y: number; moved: boolean } | null>(null);
    const [ghost, setGhost] = useState<{ v: number; x: number; y: number } | null>(null);
    const [over, setOver] = useState(false);
    const total = totalOf(counts);
    const full = piecesOf(counts) >= MAX_PIECES;

    const add = (v: number) => {
        if (disabled || full) return;
        onChange({ ...counts, [v]: (counts[v] ?? 0) + 1 });
        onClink();
    };
    const remove = (v: number) => {
        if (disabled) return;
        onChange({ ...counts, [v]: Math.max(0, (counts[v] ?? 0) - 1) });
    };
    const inside = (x: number, y: number) => {
        const r = zone.current?.getBoundingClientRect();
        return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    const label = where === "purse" ? "purse" : "counter";
    const pieces = Object.entries(counts)
        .filter(([, n]) => n > 0)
        .sort((a, b) => Number(b[0]) - Number(a[0]));

    return (
        <div className="w-full">
            <div
                ref={zone}
                className={`min-h-32 rounded-3xl border-4 border-dashed p-3 transition-colors ${over ? "border-mint bg-mint/30" : where === "purse" ? "border-[#b45309] bg-[#fef3c7]" : "border-[#475569] bg-[#e2e8f0]"}`}
                aria-label={`Your ${label}`}
            >
                <p className="mb-1 flex items-center justify-between text-lg font-extrabold text-[#1e293b]">
                    <span>{where === "purse" ? "👛 Your purse" : "🛍️ The counter"}</span>
                    {showTotal && <span aria-live="polite">{formatMoney(total, cur)}</span>}
                </p>
                {pieces.length === 0 ? (
                    <p className="py-4 text-center text-[#475569]">Drag or tap money from the tray to put it here.</p>
                ) : (
                    <div className="flex flex-wrap items-center gap-2">
                        {pieces.flatMap(([v, n]) =>
                            Array.from({ length: n }, (_, i) => (
                                <button key={`${v}-${i}`} type="button" disabled={disabled} onClick={() => remove(Number(v))} className="rounded-xl p-0.5 hover:bg-white/60 active:scale-95 touch-manipulation" aria-label={`Take out ${formatMoney(Number(v), cur)}`}>
                                    <MoneyArt value={Number(v)} cur={cur} px={c.denoms.find((d) => d.value === Number(v))!.kind === "coin" ? 46 : 96} />
                                </button>
                            )),
                        )}
                    </div>
                )}
            </div>
            {full && <p className="mt-1 text-center font-bold">That is a lot of pieces! Try bigger ones.</p>}

            <p className="mt-3 text-center text-lg font-extrabold">🪙 The tray</p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2 rounded-3xl bg-card p-3">
                {allowed.map((v) => {
                    const d = c.denoms.find((x) => x.value === v)!;
                    return (
                        <button
                            key={v}
                            type="button"
                            disabled={disabled}
                            aria-label={`Add ${formatMoney(v, cur)}`}
                            className="grid min-h-16 min-w-16 cursor-grab touch-none place-items-center rounded-2xl p-1 hover:bg-accent active:scale-95"
                            onClick={(e) => {
                                // a keyboard press gives detail 0. Pointer presses are handled on release below.
                                if (e.detail === 0) add(v);
                            }}
                            onPointerDown={(e) => {
                                e.currentTarget.setPointerCapture(e.pointerId);
                                down.current = { v, x: e.clientX, y: e.clientY, moved: false };
                            }}
                            onPointerMove={(e) => {
                                const dn = down.current;
                                if (!dn) return;
                                if (!dn.moved && Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 8) dn.moved = true;
                                if (dn.moved) {
                                    setGhost({ v: dn.v, x: e.clientX, y: e.clientY });
                                    setOver(inside(e.clientX, e.clientY));
                                }
                            }}
                            onPointerUp={(e) => {
                                const dn = down.current;
                                down.current = null;
                                setGhost(null);
                                setOver(false);
                                if (!dn) return;
                                if (!dn.moved || inside(e.clientX, e.clientY)) add(dn.v);
                            }}
                            onPointerCancel={() => {
                                down.current = null;
                                setGhost(null);
                                setOver(false);
                            }}
                        >
                            <MoneyArt value={d.value} cur={cur} px={d.kind === "coin" ? undefined : 104} />
                        </button>
                    );
                })}
            </div>
            {ghost && (
                <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 opacity-90 drop-shadow-lg" style={{ left: ghost.x, top: ghost.y }}>
                    <MoneyArt value={ghost.v} cur={cur} />
                </div>
            )}
        </div>
    );
}

// ---------- put things in order ----------
export function OrderInput({ items, ids, disabled, onChange }: { items: { id: string; label: string; time?: string }[]; ids: string[]; disabled: boolean; onChange: (ids: string[]) => void }) {
    const byId = (id: string) => items.find((i) => i.id === id)!;
    const left = items.filter((i) => !ids.includes(i.id));
    return (
        <div className="mx-auto w-full max-w-xl">
            <ol className="space-y-2" aria-label="Your order">
                {items.map((_, slot) => {
                    const id = ids[slot];
                    return (
                        <li key={slot} className="flex items-center gap-2">
                            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-xl font-extrabold text-primary-foreground">{slot + 1}</span>
                            {id ? (
                                <button type="button" disabled={disabled} onClick={() => onChange(ids.filter((x) => x !== id))} className="flex min-h-14 flex-1 items-center justify-between rounded-2xl border-4 border-mint bg-mint/25 px-4 text-left text-lg font-bold touch-manipulation" aria-label={`${byId(id).label}. Tap to take it out.`}>
                                    <span>{byId(id).label}</span>
                                    {byId(id).time && <span className="font-extrabold">{byId(id).time}</span>}
                                </button>
                            ) : (
                                <span className="min-h-14 flex-1 rounded-2xl border-4 border-dashed border-border" />
                            )}
                        </li>
                    );
                })}
            </ol>
            <div className="mt-4 flex flex-wrap justify-center gap-2" role="group" aria-label="Jobs to put in order">
                {left.map((it) => (
                    <button key={it.id} type="button" disabled={disabled} onClick={() => onChange([...ids, it.id])} className="min-h-14 rounded-2xl border-4 border-border bg-card px-4 text-lg font-bold hover:bg-accent active:scale-95 touch-manipulation">
                        {it.label}
                        {it.time && <span className="ml-2 font-extrabold text-primary">{it.time}</span>}
                    </button>
                ))}
            </div>
        </div>
    );
}

// ---------- picnic shelves ----------
export function PicnicInput({ groups, budget, cur, ids, disabled, onChange }: { groups: { name: string; items: PicnicItem[] }[]; budget: number; cur: CurrencyId; ids: string[]; disabled: boolean; onChange: (ids: string[]) => void }) {
    const all = groups.flatMap((g) => g.items);
    const spent = ids.reduce((s, id) => s + (all.find((i) => i.id === id)?.price ?? 0), 0);
    const left = budget - spent;
    return (
        <div className="w-full">
            <div className={`mb-3 flex items-center justify-between rounded-2xl border-4 px-4 py-2 text-xl font-extrabold ${left < 0 ? "border-coral bg-coral/25" : "border-border bg-card"}`} aria-live="polite">
                <span>Spent {formatMoney(spent, cur)}</span>
                <span>{left < 0 ? `Over by ${formatMoney(-left, cur)}` : `Left ${formatMoney(left, cur)}`}</span>
            </div>
            <div className="space-y-3">
                {groups.map((g) => (
                    <div key={g.name}>
                        <p className="mb-1 text-lg font-extrabold">{g.name}</p>
                        <div className="grid grid-cols-3 gap-2">
                            {g.items.map((it) => {
                                const on = ids.includes(it.id);
                                return (
                                    <button
                                        key={it.id}
                                        type="button"
                                        disabled={disabled}
                                        aria-pressed={on}
                                        onClick={() => onChange(on ? ids.filter((x) => x !== it.id) : [...ids.filter((x) => !g.items.some((o) => o.id === x)), it.id])}
                                        className={`grid min-h-24 place-items-center rounded-2xl border-4 p-2 text-center touch-manipulation active:scale-95 ${on ? "border-mint bg-mint/30" : "border-border bg-card hover:bg-accent"}`}
                                    >
                                        <span className="text-4xl" aria-hidden="true">
                                            {it.emoji}
                                        </span>
                                        <span className="text-sm font-bold">{it.name}</span>
                                        <span className="text-lg font-extrabold">{formatMoney(it.price, cur)}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
