"use client";

import { useState } from "react";
import { CAL_WINDOWS, DAYS_IN_YEAR, LOG_WINDOWS, YEARS_PER_COSMIC_SECOND, agoToDay, calDayAt, calPos, calTicks, dayToAgo, formatAgo, formatDay, logAgoAt, logPos, logTicks, panLog, zoomLog, type LogWindow } from "../../big-history/calendar";
import { CHAPTERS, CREATURES, EVENTS, EXTINCTIONS, HOMININS, LAYERS, SOURCES, UNIVERSE_AGE, extinctionById, layerOfCreature } from "../../big-history/data";
import FamilyTree from "./FamilyTree";
import RockColumn, { type Dug } from "./RockColumn";
import { AxisView, EventCard, btn, picked } from "./parts";

const pill = "rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-bold hover:bg-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316]";
const pillOn = "border-[#f97316] bg-[#fff7ed] text-[#7c2d12]";

/** Events that are shown first when a window is crowded */
const KEY = ["big-bang", "first-stars", "sun-forms", "first-life", "great-oxidation", "complex-cells", "cambrian-explosion", "land-plants", "permian-extinction", "dinos-appear", "asteroid", "ape-split", "erectus", "sapiens", "cave-art", "first-farmers"];
const pick = (ids: typeof EVENTS) => (ids.length > 12 ? ids.filter((e) => KEY.includes(e.id)) : ids);

// ---------------------------------------------------------------- the cosmic calendar
export function CalendarExplorer() {
    const [winId, setWinId] = useState("year");
    const [sel, setSel] = useState<string | null>("big-bang");
    const [pos, setPos] = useState(0.5);
    const [typed, setTyped] = useState("300000");
    const w = CAL_WINDOWS.find((x) => x.id === winId)!;
    const inWin = EVENTS.filter((e) => {
        const p = calPos(w, agoToDay(e.ago));
        return p >= 0 && p <= 1;
    });
    const shown = pick(inWin);
    const day = calDayAt(w, pos);
    const years = Number(typed.replace(/,/g, ""));
    const typedOk = Number.isFinite(years) && years >= 0 && years <= UNIVERSE_AGE && typed.trim() !== "";
    const selected = EVENTS.find((e) => e.id === sel) ?? null;
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-xl font-extrabold">📅 The cosmic calendar</h2>
            <p>
                Squash 13.8 billion years into one year. The Big Bang is January 1 at midnight. Today is the stroke of midnight ending December 31. One real month is about 1.15 billion years. <b>One second on the calendar is about {Math.round(YEARS_PER_COSMIC_SECOND)} real years.</b>
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Zoom the calendar">
                {CAL_WINDOWS.map((x) => (
                    <button key={x.id} type="button" aria-pressed={x.id === winId} onClick={() => setWinId(x.id)} className={`${pill} ${x.id === winId ? pillOn : ""}`}>
                        {x.name}
                    </button>
                ))}
            </div>
            <AxisView ticks={calTicks(w)} markers={shown.map((e) => ({ id: e.id, pos: calPos(w, agoToDay(e.ago)), emoji: e.emoji, title: e.title }))} selected={sel} onPick={setSel} label={`The cosmic calendar, ${w.name}`} ends={["◀ earlier", "later ▶"]} />
            {inWin.length > shown.length && <p className="text-xs text-muted-foreground">Some events are hidden because the line is crowded. Zoom in to see them.</p>}
            <label className="card-pop block p-3">
                <span className="flex flex-wrap justify-between gap-2 font-bold">
                    <span>Slide to any moment</span>
                    <span className="font-mono">{formatDay(day, w.detail)}</span>
                </span>
                <input type="range" min={0} max={1} step={0.001} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="mt-1 h-8 w-full accent-[#f97316]" aria-label="Slide along the calendar" />
                <span className="block text-sm">That is about {formatAgo(dayToAgo(day))}.</span>
            </label>
            <div className="card-pop p-3">
                <label className="block font-bold" htmlFor="ago-input">
                    Try your own: how many years ago?
                </label>
                <input id="ago-input" inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1 w-full max-w-xs rounded-xl border-2 border-border bg-background px-3 py-2 font-mono" />
                <p className="mt-1" aria-live="polite">
                    {typedOk ? (
                        <>
                            {Number(years.toPrecision(6)).toLocaleString("en-US")} years ago is <b>{formatDay(agoToDay(years), "second")}</b> on the cosmic calendar{years === 0 ? " (right now)" : ""}.
                        </>
                    ) : (
                        "Type a number from 0 to 13,800,000,000."
                    )}
                </p>
            </div>
            <div className="flex flex-wrap gap-2">
                {shown.map((e) => (
                    <button key={e.id} type="button" onClick={() => setSel(e.id)} className={`${pill} ${sel === e.id ? pillOn : ""}`}>
                        {e.emoji} {e.title}
                    </button>
                ))}
            </div>
            {selected && (
                <>
                    <EventCard e={selected} />
                    <p className="font-semibold">
                        On the cosmic calendar: <span className="font-mono">{formatDay(agoToDay(selected.ago), "second")}</span>
                    </p>
                </>
            )}
            <p className="text-sm text-muted-foreground">
                The idea comes from Carl Sagan&apos;s 1977 book &quot;The Dragons of Eden&quot;. This version uses {DAYS_IN_YEAR} days and the dates in this game, so the days may differ a little from other versions.
            </p>
        </section>
    );
}

// ---------------------------------------------------------------- zoomable log timeline
export function LogExplorer() {
    const [view, setView] = useState<LogWindow>(LOG_WINDOWS[0]);
    const [sel, setSel] = useState<string | null>("asteroid");
    const [pos, setPos] = useState(0.5);
    const inWin = EVENTS.filter((e) => {
        const p = logPos(view, e.ago);
        return p >= 0 && p <= 1;
    });
    const shown = pick(inWin);
    const selected = EVENTS.find((e) => e.id === sel) ?? null;
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-xl font-extrabold">🔭 Zoom timeline</h2>
            <p>
                On this line, each tick is <b>ten times closer to today</b> than the one on its left. That lets one line hold both 13.8 billion years and 1,000 years. Use the buttons to zoom in and out, or to move left and right.
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Zoom presets">
                {LOG_WINDOWS.map((x) => (
                    <button key={x.id} type="button" aria-pressed={view.id === x.id} onClick={() => setView(x)} className={`${pill} ${view.id === x.id ? pillOn : ""}`}>
                        {x.name}
                    </button>
                ))}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Zoom and move">
                <button type="button" className={pill} onClick={() => setView((v) => panLog(v, -0.3))} aria-label="Move towards older times">
                    ◀ Older
                </button>
                <button type="button" className={pill} onClick={() => setView((v) => zoomLog(v, 0.5))}>
                    ➕ Zoom in
                </button>
                <button type="button" className={pill} onClick={() => setView((v) => zoomLog(v, 2))}>
                    ➖ Zoom out
                </button>
                <button type="button" className={pill} onClick={() => setView((v) => panLog(v, 0.3))} aria-label="Move towards today">
                    Newer ▶
                </button>
            </div>
            <AxisView ticks={logTicks(view)} markers={shown.map((e) => ({ id: e.id, pos: logPos(view, e.ago), emoji: e.emoji, title: e.title }))} selected={sel} onPick={setSel} label="A log scale timeline of everything" ends={["◀ older", "closer to today ▶"]} />
            <p className="text-sm text-muted-foreground">
                Showing {inWin.length} of {EVENTS.length} events{inWin.length > shown.length ? ". The line is crowded, so only the big ones show. Zoom in for more" : ""}.
            </p>
            <label className="card-pop block p-3">
                <span className="flex flex-wrap justify-between gap-2 font-bold">
                    <span>Slide along the line</span>
                    <span className="font-mono">{formatAgo(logAgoAt(view, pos))}</span>
                </span>
                <input type="range" min={0} max={1} step={0.001} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="mt-1 h-8 w-full accent-[#f97316]" aria-label="Slide along the timeline" />
            </label>
            <div className="flex flex-wrap gap-2">
                {shown.map((e) => (
                    <button key={e.id} type="button" onClick={() => setSel(e.id)} className={`${pill} ${sel === e.id ? pillOn : ""}`}>
                        {e.emoji} {e.title}
                    </button>
                ))}
            </div>
            {selected && <EventCard e={selected} />}
        </section>
    );
}

// ---------------------------------------------------------------- rock column
export function RocksExplorer() {
    const dug: Dug = {};
    for (const c of CREATURES) (dug[layerOfCreature(c)] ??= []).push(c.id);
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-xl font-extrabold">🪨 The rock column</h2>
            <p>
                Mud and sand settle in layers. New layers cover old ones, so <b>older rock is lower down</b>. Fossils in a layer tell us how old the layer is. Younger rock is at the top here, just like in a cliff. Layer dates are from the ICS International Chronostratigraphic Chart (v2023/09).
            </p>
            <RockColumn layerIds={[...LAYERS].reverse().map((l) => l.id)} dug={dug} />
            <p className="text-sm text-muted-foreground">Each layer is a geological period. Real rock does not come in a neat stack like this everywhere. Rock layers are often missing, bent or broken. This is a simplified model.</p>
        </section>
    );
}

// ---------------------------------------------------------------- extinctions
export function ExtinctionsExplorer() {
    const [sel, setSel] = useState("permian");
    const x = extinctionById(sel);
    const W = 360;
    const H = 190;
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-xl font-extrabold">☄️ The five mass extinctions</h2>
            <p>Five times, a huge share of all species died in a short time (in geological terms). Tap a bar to learn more. The bars show about how many sea species were lost.</p>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-2xl border-2 border-border bg-[#fff7ed]" role="img" aria-label="Bar chart of the share of sea species lost in each of the five mass extinctions">
                {[0, 25, 50, 75, 100].map((v) => (
                    <g key={v}>
                        <line x1={30} x2={W - 8} y1={150 - v * 1.2} y2={150 - v * 1.2} stroke="#e7e5e4" />
                        <text x={26} y={153 - v * 1.2} fontSize={8} textAnchor="end" fill="#78716c">
                            {v}%
                        </text>
                    </g>
                ))}
                {EXTINCTIONS.map((e, i) => {
                    const bx = 40 + i * 62;
                    const h = e.pct * 1.2;
                    const on = e.id === sel;
                    return (
                        <g key={e.id} onClick={() => setSel(e.id)} role="button" tabIndex={0} aria-label={`${e.name}, about ${e.pct} percent of sea species lost`} onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && setSel(e.id)} style={{ cursor: "pointer" }}>
                            <rect x={bx} y={150 - h} width={46} height={h} rx={5} fill={on ? "#c2410c" : "#fb923c"} stroke={on ? "#7c2d12" : "none"} strokeWidth={2} />
                            <text x={bx + 23} y={150 - h - 4} textAnchor="middle" fontSize={10} fontWeight={800} fill="#1c1917">
                                {e.pct}%
                            </text>
                            <text x={bx + 23} y={142} textAnchor="middle" fontSize={16}>
                                {e.emoji}
                            </text>
                            <text x={bx + 23} y={164} textAnchor="middle" fontSize={8} fill="#44403c" fontWeight={700}>
                                {e.ago >= 100 ? Math.round(e.ago) : e.ago}
                            </text>
                            <text x={bx + 23} y={174} textAnchor="middle" fontSize={7.5} fill="#78716c">
                                m years ago
                            </text>
                        </g>
                    );
                })}
            </svg>
            <article className="card-pop p-4" aria-live="polite">
                <h3 className="text-xl font-extrabold">
                    {x.emoji} {x.name}
                </h3>
                <p className="font-semibold">
                    About {x.ago} million years ago. About {x.pct} in 100 sea species were lost (sources give {x.pctRange[0] === x.pctRange[1] ? x.pctRange[0] : `${x.pctRange[0]} to ${x.pctRange[1]}`}).
                </p>
                <p className="mt-1">
                    <b>Main cause:</b> {x.cause}
                </p>
                <p>
                    <b>Who was hit:</b> {x.victims}
                </p>
                <p className="text-sm text-muted-foreground">{x.note}</p>
                <p className="mt-2 text-sm">
                    <a href={SOURCES.Extinct.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                        Source: {SOURCES.Extinct.name}
                    </a>
                </p>
            </article>
            <p className="text-sm text-muted-foreground">Numbers are about how many species died. They are estimates that change as scientists find more fossils.</p>
        </section>
    );
}

// ---------------------------------------------------------------- family tree
export function FamilyExplorer() {
    const [sel, setSel] = useState("sapiens");
    const ids = HOMININS.map((h) => h.id);
    const h = HOMININS.find((x) => x.id === sel)!;
    const span = `${formatAgo(h.hi).replace(" ago", "")} to ${h.lo === 0 ? "today" : formatAgo(h.lo)}`;
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-xl font-extrabold">🦴 The human family tree</h2>
            <p>
                Each bar is one species. It runs from its oldest fossils (lower) to its youngest (higher). Many human species were alive at the same time. <b>This tree is simplified.</b> Scientists still argue about many of the branches.
            </p>
            <FamilyTree ids={ids} nameOf={(id) => HOMININS.find((x) => x.id === id)!.nick} onTap={setSel} selectedSlot={sel} />
            <article className="card-pop p-4" aria-live="polite">
                <h3 className="text-xl font-extrabold">
                    {h.emoji} {h.name}
                </h3>
                <p className="font-semibold">
                    &quot;{h.nick}&quot; · {span}
                </p>
                <p className="mt-1">{h.clue}</p>
            </article>
            <div className="flex flex-wrap gap-2">
                {HOMININS.map((x) => (
                    <button key={x.id} type="button" onClick={() => setSel(x.id)} className={`${btn} ${sel === x.id ? picked : ""} text-sm`}>
                        {x.emoji} {x.nick}
                    </button>
                ))}
            </div>
        </section>
    );
}

// ---------------------------------------------------------------- the whole story
export function StoryExplorer() {
    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-xl font-extrabold">📖 The story, chapter by chapter</h2>
            <p>Every date comes with a source. Many are estimates. Scientists keep refining them, so you may see slightly different numbers in other places.</p>
            {CHAPTERS.map((c) => (
                <details key={c.id} className="card-pop p-3" style={{ borderColor: c.color }}>
                    <summary className="cursor-pointer font-extrabold">
                        {c.emoji} {c.name} <span className="font-normal text-muted-foreground">· {c.blurb}</span>
                    </summary>
                    <div className="mt-3 flex flex-col gap-3">
                        {EVENTS.filter((e) => e.chapter === c.id).map((e) => (
                            <EventCard key={e.id} e={e} />
                        ))}
                    </div>
                </details>
            ))}
            <details className="card-pop p-3">
                <summary className="cursor-pointer font-bold">All sources</summary>
                <ul className="mt-2 list-disc pl-5 text-sm">
                    {Object.values(SOURCES).map((s) => (
                        <li key={s.url + s.name}>
                            <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                                {s.name}
                            </a>
                        </li>
                    ))}
                </ul>
            </details>
        </section>
    );
}
