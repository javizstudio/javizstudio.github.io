"use client";

import { useRef, useState } from "react";
import { eraOf, eventById, spanLabelOf } from "../../history-time-machine/data";
import { fromLine, plain, toLine, yearLabel } from "../../history-time-machine/dates";
import { grade, startAnswer, starsFor, type Answer } from "../../history-time-machine/game";
import type { Level } from "../../history-time-machine/levels";
import { chime, thud } from "../../history-time-machine/sound";

type Set<A extends Answer["kind"]> = (a: Extract<Answer, { kind: A }>) => void;

const btn = "rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316]";
const pick = "border-[#f97316] bg-[#fff7ed] text-[#7c2d12]";

function move<T>(list: T[], i: number, d: number): T[] {
    const j = i + d;
    if (j < 0 || j >= list.length) return list;
    const out = [...list];
    [out[i], out[j]] = [out[j], out[i]];
    return out;
}

/** Cards you can move up and down. Used for "oldest first" and for cause and effect chains. */
function Reorder({ items, onChange, locked }: { items: { key: string; title: string; note?: string }[]; onChange: (from: number, d: number) => void; locked: boolean }) {
    return (
        <ol className="flex flex-col gap-2">
            {items.map((it, i) => (
                <li key={it.key} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card p-2">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#1e293b] text-sm font-extrabold text-white">{i + 1}</span>
                    <span className="flex-1 font-semibold">
                        {it.title}
                        {it.note && <span className="block text-xs font-normal text-muted-foreground">{it.note}</span>}
                    </span>
                    <button type="button" disabled={locked || i === 0} onClick={() => onChange(i, -1)} className="h-10 w-10 rounded-lg border-2 border-border text-lg hover:bg-accent disabled:opacity-30" aria-label={`Move "${it.title}" up`}>
                        ▲
                    </button>
                    <button type="button" disabled={locked || i === items.length - 1} onClick={() => onChange(i, 1)} className="h-10 w-10 rounded-lg border-2 border-border text-lg hover:bg-accent disabled:opacity-30" aria-label={`Move "${it.title}" down`}>
                        ▼
                    </button>
                </li>
            ))}
        </ol>
    );
}

const niceStep = (min: number) => {
    const pow = Math.pow(10, Math.floor(Math.log10(min)));
    for (const m of [1, 2, 5, 10]) if (m * pow >= min) return m * pow;
    return 10 * pow;
};

/** Drag cards onto a ruler. Works with a mouse, a finger, or the arrow keys on a pin. */
export function PlaceGame({ level, a, set, locked, sound }: { level: Level & { kind: "place" }; a: Extract<Answer, { kind: "place" }>; set: Set<"place">; locked: boolean; sound: boolean }) {
    const bar = useRef<HTMLDivElement>(null);
    const wrap = useRef<HTMLDivElement>(null);
    const drag = useRef<{ id: string; moved: number; x: number; y: number } | null>(null);
    const [active, setActive] = useState<string | null>(null);
    const lo = toLine(level.lo);
    const hi = toLine(level.hi);
    const span = hi - lo;
    const frac = (y: number) => (toLine(y) - lo) / span;
    const yearAt = (f: number) => fromLine(Math.round(lo + Math.max(0, Math.min(1, f)) * span));

    const ticks: number[] = [];
    const step = niceStep((level.hi - level.lo) / 8);
    for (let y = Math.ceil(level.lo / step) * step; y <= level.hi; y += step) if (y !== 0) ticks.push(y);

    const put = (id: string, y: number | null) => {
        const at = { ...a.at };
        if (y === null) delete at[id];
        else at[id] = y;
        set({ kind: "place", at });
    };
    const start = (e: React.PointerEvent, id: string) => {
        if (locked) return;
        wrap.current?.setPointerCapture(e.pointerId);
        drag.current = { id, moved: 0, x: e.clientX, y: e.clientY };
        setActive(id);
    };
    const onMove = (e: React.PointerEvent) => {
        const d = drag.current;
        const r = bar.current?.getBoundingClientRect();
        if (!d || !r) return;
        d.moved += Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y);
        d.x = e.clientX;
        d.y = e.clientY;
        const near = e.clientY > r.top - 90 && e.clientY < r.bottom + 70 && e.clientX > r.left - 30 && e.clientX < r.right + 30;
        if (d.moved < 4) return;
        put(d.id, near ? yearAt((e.clientX - r.left) / r.width) : null);
    };
    const onUp = () => {
        const d = drag.current;
        drag.current = null;
        setActive(null);
        if (d && d.moved < 4 && a.at[d.id] === undefined) put(d.id, yearAt(0.5)); // a tap puts the card in the middle
        if (d) thud(sound);
    };
    const nudge = (e: React.KeyboardEvent, id: string) => {
        const cur = a.at[id];
        if (cur === undefined) {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                put(id, yearAt(0.5));
            }
            return;
        }
        const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        if (d) {
            e.preventDefault();
            put(id, yearAt(frac(cur) + (d * (e.shiftKey ? 5 : 1)) / 100));
        } else if (e.key === "Delete" || e.key === "Backspace") put(id, null);
    };

    const tray = level.ids.filter((id) => a.at[id] === undefined);
    const placed = level.ids.filter((id) => a.at[id] !== undefined).sort((x, y) => a.at[x] - a.at[y]);
    return (
        <div ref={wrap} className="touch-none select-none" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <p className="mb-2 text-sm text-muted-foreground">Drag each card onto the ruler. Tap a card to drop it in the middle. Use the arrow keys to nudge a pin.</p>
            <div className="relative mt-24 mb-16 px-3">
                <div ref={bar} className="relative h-3 rounded-full bg-[#1e293b]">
                    {ticks.map((y) => (
                        <div key={y} className="absolute top-3" style={{ left: `${frac(y) * 100}%` }}>
                            <div className="mx-auto h-3 w-0.5 bg-[#1e293b]" />
                            <div className="-translate-x-1/2 whitespace-nowrap text-[11px] font-bold text-slate-600">{y < 0 ? `${plain(-y)} BCE` : `${y} CE`}</div>
                        </div>
                    ))}
                    {placed.map((id, i) => (
                        <button
                            key={id}
                            type="button"
                            onPointerDown={(e) => start(e, id)}
                            onKeyDown={(e) => nudge(e, id)}
                            disabled={locked}
                            style={{ left: `${frac(a.at[id]) * 100}%`, bottom: `${18 + (i % 3) * 30}px` }}
                            className={`absolute z-10 w-max max-w-[8.5rem] -translate-x-1/2 cursor-grab rounded-xl border-2 bg-white px-2 py-1 text-xs font-bold shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316] ${active === id ? "border-[#f97316]" : "border-[#1e293b]"}`}
                            aria-label={`${eventById(id).title}, placed at ${yearLabel(a.at[id], true)}. Arrow keys move it.`}
                        >
                            {eraOf(eventById(id).era).emoji} {eventById(id).title}
                            <span className="block font-normal text-slate-600">{yearLabel(a.at[id], true)}</span>
                            <span className="absolute left-1/2 top-full h-5 w-0.5 -translate-x-1/2 bg-[#1e293b]" style={{ height: `${18 + (i % 3) * 30 - 12}px` }} />
                        </button>
                    ))}
                </div>
            </div>
            <div className="flex min-h-14 flex-wrap gap-2 rounded-2xl border-2 border-dashed border-border p-2">
                {tray.length === 0 && <span className="p-2 text-sm text-muted-foreground">All cards are on the ruler. Move them if you want to change your mind.</span>}
                {tray.map((id) => (
                    <button
                        key={id}
                        type="button"
                        onPointerDown={(e) => start(e, id)}
                        onKeyDown={(e) => nudge(e, id)}
                        disabled={locked}
                        className={`${btn} cursor-grab ${active === id ? pick : ""}`}
                    >
                        {eraOf(eventById(id).era).emoji} {eventById(id).title}
                        <span className="block text-xs font-normal text-muted-foreground">{eventById(id).where}</span>
                    </button>
                ))}
            </div>
        </div>
    );
}

const Label = ({ id }: { id: string }) => {
    const e = eventById(id);
    return (
        <span>
            {eraOf(e.era).emoji} <b>{e.title}</b> <span className="text-sm text-muted-foreground">({spanLabelOf(e)})</span>
        </span>
    );
};

function Body({ level, a, setA, locked, sound }: { level: Level; a: Answer; setA: (a: Answer) => void; locked: boolean; sound: boolean }) {
    if (level.kind === "place" && a.kind === "place") return <PlaceGame level={level} a={a} set={setA} locked={locked} sound={sound} />;
    if (level.kind === "order" && a.kind === "order") {
        return <Reorder locked={locked} items={a.ids.map((id) => ({ key: id, title: `${eraOf(eventById(id).era).emoji} ${eventById(id).title}`, note: eventById(id).where }))} onChange={(i, d) => setA({ kind: "order", ids: move(a.ids, i, d) })} />;
    }
    if (level.kind === "chain" && a.kind === "chain") {
        return <Reorder locked={locked} items={a.order.map((n) => ({ key: String(n), title: level.steps[n] }))} onChange={(i, d) => setA({ kind: "chain", order: move(a.order, i, d) })} />;
    }
    if (level.kind === "quiz" && a.kind === "quiz") {
        return (
            <div className="flex flex-col gap-4">
                {level.questions.map((q, qi) => (
                    <fieldset key={qi} className="flex flex-col gap-2">
                        <legend className="mb-1 font-bold">{q.q}</legend>
                        {q.options.map((o, oi) => (
                            <button key={o} type="button" disabled={locked} aria-pressed={a.picks[qi] === oi} onClick={() => setA({ kind: "quiz", picks: a.picks.map((p, i) => (i === qi ? oi : p)) })} className={`${btn} ${a.picks[qi] === oi ? pick : ""}`}>
                                {o}
                            </button>
                        ))}
                    </fieldset>
                ))}
            </div>
        );
    }
    if (level.kind === "number" && a.kind === "number") {
        return (
            <div className="flex flex-col gap-4">
                {level.questions.map((q, qi) => (
                    <div key={qi} className="rounded-xl border-2 border-border bg-card p-3">
                        <p className="font-bold">{q.prompt}</p>
                        <p className="my-1 text-sm text-muted-foreground">
                            From {typeof q.from === "string" ? <Label id={q.from} /> : <b>{yearLabel(q.from)}</b>} to {typeof q.to === "string" ? <Label id={q.to} /> : <b>{yearLabel(q.to)}</b>}
                        </p>
                        <label className="flex items-center gap-2 font-semibold">
                            <span>Years:</span>
                            <input
                                type="text"
                                inputMode="numeric"
                                disabled={locked}
                                value={a.values[qi] === null ? "" : String(a.values[qi])}
                                onChange={(e) => {
                                    const t = e.target.value.replace(/[^0-9]/g, "");
                                    setA({ kind: "number", values: a.values.map((v, i) => (i === qi ? (t === "" ? null : Number(t)) : v)) });
                                }}
                                className="w-32 rounded-lg border-2 border-border bg-background px-3 py-2 text-lg"
                                aria-label={q.prompt}
                            />
                        </label>
                    </div>
                ))}
            </div>
        );
    }
    if (level.kind === "same" && a.kind === "same") {
        return (
            <div className="flex flex-col gap-2">
                <p className="rounded-xl bg-[#e0f2fe] p-3">
                    The moment: <Label id={level.anchor} />
                </p>
                <p className="font-bold">Which of these was going on at about the same time?</p>
                {level.options.map((o) => (
                    <button key={o} type="button" disabled={locked} aria-pressed={a.pick === o} onClick={() => setA({ kind: "same", pick: o })} className={`${btn} ${a.pick === o ? pick : ""}`}>
                        <Label id={o} />
                        <span className="block text-xs font-normal text-muted-foreground">{eventById(o).where}</span>
                    </button>
                ))}
            </div>
        );
    }
    if (level.kind === "sort" && a.kind === "sort") {
        return (
            <ul className="flex flex-col gap-2">
                {level.items.map((it) => (
                    <li key={it.id} className="rounded-xl border-2 border-border bg-card p-2">
                        <p className="mb-2 font-semibold">{it.text}</p>
                        <div className="flex flex-wrap gap-2">
                            {level.bins.map((b) => (
                                <button key={b.id} type="button" disabled={locked} aria-pressed={a.bins[it.id] === b.id} onClick={() => setA({ kind: "sort", bins: { ...a.bins, [it.id]: b.id } })} className={`${btn} py-1 text-sm ${a.bins[it.id] === b.id ? pick : ""}`}>
                                    {b.label}
                                </button>
                            ))}
                        </div>
                    </li>
                ))}
            </ul>
        );
    }
    if (level.kind === "judge" && a.kind === "judge") {
        return (
            <ul className="flex flex-col gap-3">
                {level.claims.map((c, i) => (
                    <li key={i} className="rounded-xl border-2 border-border bg-card p-3">
                        <p className="mb-2 font-bold">{c.text}</p>
                        <div className="flex gap-2">
                            {[true, false].map((v) => (
                                <button key={String(v)} type="button" disabled={locked} aria-pressed={a.says[i] === v} onClick={() => setA({ kind: "judge", says: { ...a.says, [i]: v } })} className={`${btn} flex-1 text-center ${a.says[i] === v ? pick : ""}`}>
                                    {v ? "✅ Fact" : "🚫 Myth"}
                                </button>
                            ))}
                        </div>
                    </li>
                ))}
            </ul>
        );
    }
    return null;
}

const explain = (l: Level): string[] => {
    if (l.kind === "quiz") return l.questions.map((q) => q.why);
    if (l.kind === "judge") return l.claims.map((c) => `${c.fact ? "Fact" : "Myth"}: ${c.why}`);
    if (l.kind === "number") return l.questions.map((q) => q.why);
    return [];
};

export default function LevelPlay({ level, sound, onDone, onBack }: { level: Level; sound: boolean; onDone: (stars: number) => void; onBack: () => void }) {
    const [a, setA] = useState<Answer>(() => startAnswer(level));
    const [tries, setTries] = useState(0);
    const [msg, setMsg] = useState("");
    const [solved, setSolved] = useState(false);
    const [hint, setHint] = useState(false);
    const era = eraOf(level.era);

    const submit = () => {
        const g = grade(level, a);
        setTries((t) => t + 1);
        if (g.ok) {
            setSolved(true);
            setMsg("That is right!");
            chime(sound);
        } else setMsg(g.total > 1 ? `${g.right} of ${g.total} are right. Have another go!` : "Not quite. Have another go!");
    };

    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-2">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Back to {era.name}
                </button>
            </div>
            <header className="card-pop p-4" style={{ borderColor: era.color }}>
                <p className="text-sm font-bold" style={{ color: era.color }}>
                    {era.emoji} {era.name}
                </p>
                <h2 className="text-2xl font-extrabold">{level.title}</h2>
                <p className="mt-1">
                    <span className="mr-1">{era.guide.emoji}</span>
                    <b>{era.guide.name}:</b> {level.story}
                </p>
            </header>
            <section className="card-pop p-4" aria-live="polite">
                <Body level={level} a={a} setA={setA} locked={solved} sound={sound} />
            </section>
            <div className="flex flex-wrap items-center gap-2">
                {!solved && (
                    <button type="button" onClick={submit} className="rounded-full bg-[#f97316] px-6 py-3 text-lg font-extrabold text-white hover:bg-[#ea580c] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#fdba74]">
                        Check
                    </button>
                )}
                {!solved && (
                    <button type="button" onClick={() => setHint((h) => !h)} className="rounded-full border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                        💡 Hint
                    </button>
                )}
                {msg && <p className={`font-bold ${solved ? "text-[#15803d]" : "text-[#b45309]"}`}>{msg}</p>}
            </div>
            {hint && !solved && <p className="rounded-xl bg-[#fef9c3] p-3">💡 {level.hint}</p>}
            {solved && (
                <section className="card-pop flex flex-col gap-2 p-4">
                    <p className="text-lg font-extrabold">
                        {"⭐".repeat(starsFor(tries))}
                        <span className="opacity-30">{"⭐".repeat(3 - starsFor(tries))}</span> You solved it!
                    </p>
                    <p>
                        <b>What we learned:</b> {level.learned}
                    </p>
                    {explain(level).length > 0 && (
                        <ul className="list-disc pl-5 text-sm">
                            {explain(level).map((t, i) => (
                                <li key={i}>{t}</li>
                            ))}
                        </ul>
                    )}
                    <button type="button" onClick={() => onDone(starsFor(tries))} className="self-start rounded-full bg-[#16a34a] px-6 py-3 text-lg font-extrabold text-white hover:bg-[#15803d]">
                        Collect and continue
                    </button>
                </section>
            )}
        </div>
    );
}
