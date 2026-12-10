"use client";

import { useState } from "react";
import { CAL_WINDOWS, LOG_WINDOWS, calTicks, formatAgo, formatSpanMya, logTicks } from "../../big-history/calendar";
import { CREATURES, eventById, hominById } from "../../big-history/data";
import { assignOk, correctOrder, grade, hintFor, readout, startAnswer, starsFor, truePos, type Answer } from "../../big-history/game";
import type { AssignLevel, Level, OrderLevel, PlaceLevel, QuizLevel } from "../../big-history/levels";
import { chime, dig, fanfare, thud } from "../../big-history/sound";
import FamilyTree from "./FamilyTree";
import RockColumn, { type Dug } from "./RockColumn";
import { AxisView, Panel, Reorder, Stars, btn, picked, primaryBtn, swap } from "./parts";

type Common = { sound: boolean; locked: boolean; onMiss: () => void; onSolved: () => void };

// ---------------------------------------------------------------- quiz
function QuizGame({ level, sound, locked, onMiss, onSolved }: { level: QuizLevel } & Common) {
    const [picks, setPicks] = useState<number[]>(() => (startAnswer(level) as Extract<Answer, { kind: "quiz" }>).picks);
    const [checked, setChecked] = useState(false);
    const check = () => {
        const g = grade(level, { kind: "quiz", picks });
        setChecked(true);
        if (g.ok) {
            chime(sound);
            onSolved();
        } else {
            thud(sound);
            onMiss();
        }
    };
    return (
        <div className="flex flex-col gap-4">
            {level.questions.map((qq, qi) => {
                const right = checked && picks[qi] === qq.answer;
                const wrong = checked && picks[qi] !== -1 && picks[qi] !== qq.answer;
                return (
                    <fieldset key={qq.q} className="card-pop p-3">
                        <legend className="px-1 text-lg font-extrabold">
                            {qi + 1}. {qq.q}
                        </legend>
                        <div className="mt-1 flex flex-col gap-2">
                            {qq.options.map((o, oi) => (
                                <button
                                    key={o}
                                    type="button"
                                    disabled={locked}
                                    aria-pressed={picks[qi] === oi}
                                    onClick={() => {
                                        setPicks((p) => p.map((v, i) => (i === qi ? oi : v)));
                                        setChecked(false);
                                    }}
                                    className={`${btn} ${picks[qi] === oi ? picked : ""}`}
                                >
                                    {o}
                                </button>
                            ))}
                        </div>
                        {right && <p className="mt-2 font-semibold text-[#15803d]">✓ Yes. {qq.why}</p>}
                        {wrong && <p className="mt-2 font-semibold text-[#b91c1c]">Not quite. Think again and try another answer.</p>}
                        {locked && picks[qi] === qq.answer && !right && <p className="mt-2 font-semibold text-[#15803d]">✓ {qq.why}</p>}
                    </fieldset>
                );
            })}
            {!locked && (
                <button type="button" onClick={check} disabled={picks.includes(-1)} className={`${primaryBtn} self-start`}>
                    Check my answers
                </button>
            )}
        </div>
    );
}

// ---------------------------------------------------------------- order
function OrderGame({ level, sound, locked, onMiss, onSolved }: { level: OrderLevel } & Common) {
    const [ids, setIds] = useState<string[]>(level.start);
    const [marks, setMarks] = useState<(boolean | null)[] | null>(null);
    const want = correctOrder(level);
    const check = () => {
        const g = grade(level, { kind: "order", ids });
        setMarks(ids.map((id, i) => id === want[i]));
        if (g.ok) {
            chime(sound);
            onSolved();
        } else {
            thud(sound);
            onMiss();
        }
    };
    return (
        <div className="flex flex-col gap-3">
            <p className="font-semibold">{level.ask}</p>
            <Reorder
                items={ids.map((id) => ({ key: id, title: level.items.find((i) => i.id === id)!.label, note: level.items.find((i) => i.id === id)!.note }))}
                locked={locked}
                marks={marks ?? undefined}
                onMove={(i, d) => {
                    setIds((cur) => swap(cur, i, d));
                    setMarks(null);
                }}
            />
            {marks && !locked && <Panel tone="bad">The green cards are in the right place. Move the others and check again.</Panel>}
            {!locked && (
                <button type="button" onClick={check} className={`${primaryBtn} self-start`}>
                    Check the order
                </button>
            )}
            {locked && (
                <ul className="card-pop divide-y divide-border p-2 text-sm">
                    {want.map((id) => {
                        const it = level.items.find((i) => i.id === id)!;
                        return (
                            <li key={id} className="flex justify-between gap-3 py-1">
                                <span>
                                    {it.note} {it.label}
                                </span>
                                <span className="font-bold">{formatAgo(it.ago)}</span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

// ---------------------------------------------------------------- place on a calendar or a log line
function PlaceGame({ level, sound, locked, onMiss, onSolved }: { level: PlaceLevel } & Common) {
    const [at, setAt] = useState<Record<string, number>>({});
    const [active, setActive] = useState<string | null>(level.ids[0]);
    const [verdict, setVerdict] = useState<Record<string, "ok" | "early" | "late" | "none"> | null>(null);
    const w = level.axis === "cal" ? CAL_WINDOWS.find((x) => x.id === level.win)! : LOG_WINDOWS.find((x) => x.id === level.win)!;
    const ticks = level.axis === "cal" ? calTicks(w as (typeof CAL_WINDOWS)[number]) : logTicks(w as (typeof LOG_WINDOWS)[number]);
    const ends: [string, string] = level.axis === "cal" ? ["◀ earlier", "later ▶"] : ["◀ older", "closer to today ▶"];

    const check = () => {
        const v: Record<string, "ok" | "early" | "late" | "none"> = {};
        let all = true;
        for (const id of level.ids) {
            const p = at[id];
            if (p === undefined) {
                v[id] = "none";
                all = false;
            } else if (Math.abs(p - truePos(level, id)) <= level.tol + 1e-9) v[id] = "ok";
            else {
                v[id] = p < truePos(level, id) ? "early" : "late";
                all = false;
            }
        }
        setVerdict(v);
        if (all) {
            chime(sound);
            onSolved();
        } else {
            thud(sound);
            onMiss();
        }
    };

    const markers = level.ids
        .filter((id) => at[id] !== undefined || locked)
        .map((id) => {
            const v = verdict?.[id];
            return { id, pos: locked ? truePos(level, id) : at[id], emoji: eventById(id).emoji, title: eventById(id).title, tone: v === "ok" ? ("ok" as const) : v === "early" || v === "late" ? ("bad" as const) : undefined };
        });

    return (
        <div className="flex flex-col gap-3">
            <AxisView ticks={ticks} markers={markers} selected={active} onPick={setActive} label={level.axis === "cal" ? `The cosmic calendar, ${w.name}` : `A log timeline, ${w.name}`} ends={ends} />
            <p className="text-sm text-muted-foreground">
                {level.axis === "cal" ? `Window: ${w.name}. Slide each event to the date you think it happened.` : `Window: ${w.name}. Each tick is ten times closer to today than the one before.`}
            </p>
            <ul className="flex flex-col gap-2">
                {level.ids.map((id) => {
                    const e = eventById(id);
                    const v = verdict?.[id];
                    const p = at[id];
                    return (
                        <li key={id} className={`rounded-xl border-2 bg-card p-2 ${active === id ? "border-[#f97316]" : "border-border"} ${v === "ok" ? "border-[#16a34a] bg-[#f0fdf4]" : v === "early" || v === "late" ? "border-[#dc2626] bg-[#fef2f2]" : ""}`}>
                            <label className="block">
                                <span className="flex items-center justify-between gap-2 font-bold">
                                    <span>
                                        {e.emoji} {e.title}
                                    </span>
                                    <span className="font-mono text-sm" aria-live="polite">
                                        {locked ? readout(level, truePos(level, id)) : p === undefined ? "not placed yet" : readout(level, p)}
                                    </span>
                                </span>
                                <input
                                    type="range"
                                    min={0}
                                    max={1}
                                    step={0.001}
                                    value={locked ? truePos(level, id) : (p ?? 0.5)}
                                    disabled={locked}
                                    onFocus={() => setActive(id)}
                                    onChange={(ev) => {
                                        setActive(id);
                                        setAt((cur) => ({ ...cur, [id]: Number(ev.target.value) }));
                                        setVerdict(null);
                                    }}
                                    aria-label={`${e.title}: slide to the date`}
                                    className={`mt-1 h-8 w-full ${p === undefined && !locked ? "opacity-60" : ""} accent-[#f97316]`}
                                />
                            </label>
                            {v === "early" && <p className="text-sm font-semibold text-[#b91c1c]">Too early. Slide it later (to the right).</p>}
                            {v === "late" && <p className="text-sm font-semibold text-[#b91c1c]">Too late. Slide it earlier (to the left).</p>}
                            {v === "none" && <p className="text-sm font-semibold text-[#b91c1c]">Move the slider to place this one.</p>}
                            {(v === "ok" || locked) && (
                                <p className="text-sm font-semibold text-[#15803d]">
                                    ✓ It was {readout(level, truePos(level, id))} on this line, which is {formatAgo(e.ago)}.
                                </p>
                            )}
                        </li>
                    );
                })}
            </ul>
            {!locked && (
                <button type="button" onClick={check} className={`${primaryBtn} self-start`}>
                    Check my dates
                </button>
            )}
        </div>
    );
}

// ---------------------------------------------------------------- assign: dig, dinosaurs, causes, stone ages, tree
function AssignGame({ level, sound, locked, onMiss, onSolved }: { level: AssignLevel } & Common) {
    const [put, setPut] = useState<Record<string, string>>({});
    const [sel, setSel] = useState<string | null>(null);
    const [msg, setMsg] = useState<{ text: string; tone: "good" | "bad" | "info" } | null>(null);
    const [flash, setFlash] = useState<string | null>(null);
    const loose = level.items.filter((i) => !put[i.id]);
    const selItem = level.items.find((i) => i.id === sel) ?? null;

    const drop = (binId: string) => {
        if (locked) return;
        if (!selItem) {
            setMsg({ text: "Pick a card from the tray first.", tone: "info" });
            return;
        }
        if (assignOk(level, selItem.id, binId)) {
            const next = { ...put, [selItem.id]: binId };
            setPut(next);
            setSel(null);
            setFlash(binId);
            setTimeout(() => setFlash(null), 700);
            const bin = level.bins.find((b) => b.id === binId)!;
            if (level.items.every((i) => next[i.id])) {
                setMsg({ text: `Yes! ${selItem.label} goes in ${bin.label}. All done!`, tone: "good" });
                onSolved();
            } else {
                if (level.mode === "dig") dig(sound);
                else chime(sound);
                setMsg({ text: `Yes! ${selItem.label} goes in ${level.mode === "tree" ? "that branch" : bin.label}.`, tone: "good" });
            }
        } else {
            thud(sound);
            onMiss();
            setMsg({ text: hintFor(level, selItem.id, binId), tone: "bad" });
        }
    };

    const itemsIn = (binId: string) => level.items.filter((i) => put[i.id] === binId);
    const dug: Dug = {};
    for (const b of level.bins) dug[b.id] = itemsIn(b.id).map((i) => i.id);
    const dateOf = (id: string) => {
        if (level.hideDates || (level.mode !== "dig" && level.mode !== "dino")) return "";
        const c = CREATURES.find((x) => x.id === id);
        return c ? formatSpanMya(c.lo, c.hi) : "";
    };

    return (
        <div className="flex flex-col gap-3">
            <p className="font-semibold">{level.ask}</p>
            {!locked && (
                <section aria-label="Cards to place" className="card-pop p-3">
                    <h3 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-muted-foreground">{loose.length ? `Cards left: ${loose.length}` : "All cards placed"}</h3>
                    <div className="flex flex-wrap gap-2">
                        {loose.map((it) => (
                            <button key={it.id} type="button" aria-pressed={sel === it.id} onClick={() => setSel(sel === it.id ? null : it.id)} className={`${btn} max-w-[16rem] ${sel === it.id ? picked : ""}`}>
                                <span className="block">
                                    <span aria-hidden>{it.emoji} </span>
                                    {it.label}
                                </span>
                                {(it.clue || dateOf(it.id)) && (
                                    <span className="block text-xs font-normal text-muted-foreground">
                                        {it.clue}
                                        {dateOf(it.id) && <b className="block text-[#7c2d12]">{dateOf(it.id)}</b>}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                </section>
            )}
            {msg && <Panel tone={msg.tone}>{msg.text}</Panel>}

            {level.mode === "dig" && <RockColumn layerIds={level.bins.map((b) => b.id)} dug={dug} onDig={locked ? undefined : drop} hideDates={level.hideDates} picking={!!sel} flash={flash} />}

            {level.mode === "tree" && (
                <>
                    <FamilyTree ids={level.bins.map((b) => b.id)} letters nameOf={(id) => (put[id] ? hominById(id).nick : null)} onTap={locked ? undefined : drop} selectedSlot={null} />
                    <ul className="flex flex-col gap-2">
                        {level.bins.map((b, i) => {
                            const placed = itemsIn(b.id)[0];
                            return (
                                <li key={b.id}>
                                    <button type="button" disabled={locked} onClick={() => drop(b.id)} className={`${btn} w-full ${placed ? "border-[#16a34a] bg-[#f0fdf4]" : sel ? "border-dashed" : ""}`}>
                                        <span className="block font-extrabold">
                                            Branch {String.fromCharCode(65 + i)}: {b.label}
                                        </span>
                                        <span className="block text-sm font-normal">{b.sub}</span>
                                        {placed && (
                                            <span className="mt-1 block text-sm font-extrabold text-[#15803d]">
                                                {placed.emoji} {placed.label} ({placed.clue})
                                            </span>
                                        )}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </>
            )}

            {(level.mode === "dino" || level.mode === "stone" || level.mode === "cause") && (
                <ul className={`grid gap-3 ${level.mode === "cause" ? "" : "sm:grid-cols-3"}`}>
                    {level.bins.map((b) => (
                        <li key={b.id}>
                            <button
                                type="button"
                                disabled={locked}
                                onClick={() => drop(b.id)}
                                className={`flex h-full min-h-[96px] w-full flex-col gap-1 rounded-2xl border-4 bg-card p-3 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316] ${flash === b.id ? "animate-pulse" : ""}`}
                                style={{ borderColor: b.color ?? "#64748b" }}
                            >
                                <span className="text-lg font-extrabold">{b.label}</span>
                                <span className="text-xs text-muted-foreground">{b.sub}</span>
                                <span className="mt-1 flex flex-wrap gap-1">
                                    {itemsIn(b.id).map((i) => (
                                        <span key={i.id} className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-sm font-bold text-[#0f172a]">
                                            {i.emoji} {i.label}
                                        </span>
                                    ))}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

// ---------------------------------------------------------------- one level
export default function LevelPlay({ level, sound, onBack, onDone, onNext }: { level: Level; sound: boolean; onBack: () => void; onDone: (stars: number) => void; onNext: (() => void) | null }) {
    const [mistakes, setMistakes] = useState(0);
    const [stars, setStars] = useState<number | null>(null);
    const locked = stars !== null;
    const common: Common = {
        sound,
        locked,
        onMiss: () => setMistakes((m) => m + 1),
        onSolved: () => {
            const s = starsFor(level, mistakes);
            setStars(s);
            onDone(s);
            setTimeout(() => fanfare(sound), 250);
        },
    };
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
            <button type="button" onClick={onBack} className="self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                ← Back to the map
            </button>
            <header>
                <h1 className="text-2xl font-extrabold">{level.title}</h1>
                <p className="mt-1">{level.story}</p>
            </header>
            {level.kind === "quiz" && <QuizGame level={level} {...common} />}
            {level.kind === "order" && <OrderGame level={level} {...common} />}
            {level.kind === "place" && <PlaceGame level={level} {...common} />}
            {level.kind === "assign" && <AssignGame level={level} {...common} />}
            {locked && (
                <section className="card-pop flex flex-col gap-2 border-[#16a34a] p-4" aria-live="polite">
                    <p className="text-2xl font-extrabold">
                        Level complete! <Stars n={stars} />
                    </p>
                    <p>
                        <b>What you learned:</b> {level.learned}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-2">
                        {onNext && (
                            <button type="button" onClick={onNext} className={primaryBtn}>
                                Next level →
                            </button>
                        )}
                        <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                            Back to the map
                        </button>
                    </div>
                </section>
            )}
        </div>
    );
}
