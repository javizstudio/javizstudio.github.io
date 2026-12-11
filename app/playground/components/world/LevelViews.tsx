"use client";

import { useEffect, useRef, useState } from "react";
import { CONTINENTS, countryByIso, prettyName } from "../../world-explorer/facts";
import { buildFlag, type BuildAnswer } from "../../world-explorer/flags";
import { fitView, formatLatLon, greatCircle, haversine, landAt, continentAt, type View } from "../../world-explorer/geo";
import { fmtKm, tripKm, type Answer, type Level, type Step } from "../../world-explorer/levels";
import type { Sfx } from "../../world-explorer/sound";
import type { Pt } from "../../world-explorer/topo";
import Flag, { FlagView } from "./Flag";
import FlagBuilder from "./FlagBuilder";
import MapView, { type MapHandle, type Marker, type Route, type TapInfo } from "./MapView";

export type ViewProps<K extends Level["kind"]> = {
    level: Extract<Level, { kind: K }>;
    answer: Extract<Answer, { kind: K }>;
    dispatch: (s: Step, wrongMsg?: string) => void;
    sfx: (s: Sfx) => void;
};

const cap = (iso2: string) => countryByIso(iso2)!;
const regionView = (isos: string[]): View => fitView(isos.map((i) => cap(i).cap));

// ---------- drag the labels onto the map ----------
export function LabelView({ level, answer, dispatch, sfx }: ViewProps<"label">) {
    const map = useRef<MapHandle>(null);
    const [armed, setArmed] = useState<string | null>(null);
    const [drag, setDrag] = useState<{ key: string; x: number; y: number } | null>(null);
    const start = useRef({ x: 0, y: 0 });
    const place = (key: string, at: Pt) => {
        const item = level.items.find((i) => i.key === key)!;
        const land = landAt(at[0], at[1]);
        const where = land ? (item.type === "ocean" ? `That is land (${prettyName(land.name)}). Oceans are water.` : `That spot is ${CONTINENTS.find((c) => c.code === continentAt(at[0], at[1]))?.name ?? "land"}, not ${item.label}.`) : item.type === "continent" ? `That is the sea. ${item.label} is land.` : `That is the wrong sea for the ${item.label}.`;
        dispatch({ kind: "label", key, at }, `${where} Try again.`);
        setArmed(null);
    };
    const latest = useRef(place);
    useEffect(() => {
        latest.current = place;
    });
    const dragKey = drag?.key ?? null;
    useEffect(() => {
        if (!dragKey) return;
        const mv = (e: PointerEvent) => setDrag({ key: dragKey, x: e.clientX, y: e.clientY });
        const finish = (e: PointerEvent, cancelled: boolean) => {
            const moved = Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y);
            setDrag(null);
            if (cancelled) return;
            if (moved < 8) {
                setArmed((a) => (a === dragKey ? null : dragKey));
                return;
            }
            const m = map.current;
            const at = m && m.contains(e.clientX, e.clientY) ? m.clientToLonLat(e.clientX, e.clientY) : null;
            if (at) latest.current(dragKey, at);
        };
        const up = (e: PointerEvent) => finish(e, false);
        const cancel = (e: PointerEvent) => finish(e, true);
        window.addEventListener("pointermove", mv);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
        return () => {
            window.removeEventListener("pointermove", mv);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", cancel);
        };
    }, [dragKey]);

    const left = level.items.filter((i) => !(i.key in answer.placed));
    const markers: Marker[] = level.items.filter((i) => i.key in answer.placed).map((i) => ({ id: i.key, at: answer.placed[i.key], text: i.label, color: i.type === "ocean" ? "#0369a1" : "#15803d" }));
    return (
        <div className="flex flex-col gap-3">
            <MapView
                ref={map}
                label="World map. Drop the names on it"
                markers={markers}
                onTap={(t) => {
                    sfx("pop");
                    if (armed) place(armed, t.at);
                }}
            />
            <div className="flex min-h-12 flex-wrap items-center gap-2">
                {left.length === 0 && <p className="font-bold text-[#15803d]">All names are placed!</p>}
                {left.map((i) => (
                    <button
                        key={i.key}
                        type="button"
                        onPointerDown={(e) => {
                            start.current = { x: e.clientX, y: e.clientY };
                            setDrag({ key: i.key, x: e.clientX, y: e.clientY });
                        }}
                        aria-pressed={armed === i.key}
                        className={`touch-none cursor-grab rounded-full border-2 px-4 py-2 font-bold shadow ${i.type === "ocean" ? "bg-[#e0f2fe]" : "bg-[#dcfce7]"} ${armed === i.key ? "border-[#f97316] ring-2 ring-[#f97316]" : "border-[#1e293b]"}`}
                    >
                        {i.label}
                    </button>
                ))}
            </div>
            {armed && <p className="text-sm font-semibold text-[#c2410c]">Now tap the map where {level.items.find((i) => i.key === armed)?.label} goes.</p>}
            {drag && (
                <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full rounded-full border-2 border-[#f97316] bg-white px-4 py-2 font-bold shadow-lg" style={{ left: drag.x, top: drag.y }}>
                    {level.items.find((i) => i.key === drag.key)?.label}
                </div>
            )}
        </div>
    );
}

// ---------- tap the country ----------
export function FindView({ level, answer, dispatch, sfx }: ViewProps<"find">) {
    const [flash, setFlash] = useState<string | null>(null);
    const target = level.targets[answer.done.length];
    const fills: Record<string, string> = {};
    for (const d of answer.done) fills[d] = "#4ade80";
    if (flash) fills[flash] = "#f87171";
    const tap = (t: TapInfo) => {
        sfx("pop");
        const iso = t.shape?.iso2 || null;
        const said = t.shape ? `That is ${prettyName(t.shape.name)}.` : "That is the sea.";
        dispatch({ kind: "find", iso2: iso }, `${said} Look for ${cap(target).name}.`);
        if (iso && iso !== target) {
            setFlash(iso);
            setTimeout(() => setFlash(null), 700);
        }
    };
    return (
        <div className="flex flex-col gap-3">
            {target ? (
                <p className="rounded-2xl bg-[#fff7ed] px-4 py-2 text-lg font-bold">
                    Tap <span className="text-[#c2410c]">{cap(target).name}</span> <span className="text-sm font-semibold text-muted-foreground">({answer.done.length + 1} of {level.targets.length})</span>
                </p>
            ) : (
                <p className="rounded-2xl bg-[#dcfce7] px-4 py-2 text-lg font-bold">Every country found!</p>
            )}
            <MapView key={level.id} initial={regionView(level.targets)} label="World map. Tap the country you are asked for" fills={fills} dots onTap={tap} />
        </div>
    );
}

// ---------- match two lists ----------
export function MatchView({ level, answer, dispatch, sfx }: ViewProps<"match">) {
    const [selLeft, setSelLeft] = useState<string | null>(null);
    const [selOpt, setSelOpt] = useState<string | null>(null);
    const [bad, setBad] = useState<string | null>(null);
    const used = new Set(Object.values(answer.paired));
    const tryPair = (l: string | null, o: string | null) => {
        if (!l || !o) return;
        const item = level.left.find((x) => x.id === l)!;
        dispatch({ kind: "match", left: l, option: o }, `${o} does not go with ${item.text || "that flag"}. Try again.`);
        if (level.right[l] !== o) {
            setBad(o);
            setTimeout(() => setBad(null), 600);
        }
        setSelLeft(null);
        setSelOpt(null);
    };
    return (
        <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
                {level.left.map((x) => {
                    const done = x.id in answer.paired;
                    return (
                        <button
                            key={x.id}
                            type="button"
                            disabled={done}
                            aria-pressed={selLeft === x.id}
                            onClick={() => {
                                sfx("pop");
                                setSelLeft(x.id);
                                tryPair(x.id, selOpt);
                            }}
                            className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 text-left font-bold ${done ? "border-[#22c55e] bg-[#dcfce7]" : selLeft === x.id ? "border-[#f97316] bg-[#fff7ed]" : "border-border bg-card"}`}
                        >
                            {x.flag && <Flag iso2={x.flag} className={level.hideLeftText ? "w-20" : "w-12"} label={level.hideLeftText ? "A flag to match" : `Flag of ${x.text}`} />}
                            <span className="flex-1">{x.text || (done ? answer.paired[x.id] : "?")}</span>
                            {done && <span>{level.hideLeftText ? "✅" : `→ ${answer.paired[x.id]}`}</span>}
                        </button>
                    );
                })}
            </div>
            <div className="flex flex-col gap-2">
                {level.options.map((o) => (
                    <button
                        key={o}
                        type="button"
                        disabled={used.has(o)}
                        aria-pressed={selOpt === o}
                        onClick={() => {
                            sfx("pop");
                            setSelOpt(o);
                            tryPair(selLeft, o);
                        }}
                        className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${used.has(o) ? "border-[#22c55e] bg-[#dcfce7] opacity-60" : bad === o ? "border-[#ef4444] bg-[#fee2e2]" : selOpt === o ? "border-[#f97316] bg-[#fff7ed]" : "border-border bg-card"}`}
                    >
                        {o}
                    </button>
                ))}
            </div>
        </div>
    );
}

// ---------- multiple choice ----------
export function QuizView({ level, answer, dispatch, sfx }: ViewProps<"quiz">) {
    const [bad, setBad] = useState<number | null>(null);
    const i = answer.chosen.length;
    const q = level.questions[i];
    const last = i > 0 ? level.questions[i - 1] : null;
    return (
        <div className="flex flex-col gap-3">
            {q ? (
                <div className="card-pop flex flex-col gap-3 p-4">
                    <p className="text-sm font-semibold text-muted-foreground">
                        Question {i + 1} of {level.questions.length}
                    </p>
                    <div className="flex items-center gap-3">
                        {q.flag && <Flag iso2={q.flag} className="w-28" label="A flag to name" />}
                        {q.emoji && <span className="text-5xl">{q.emoji}</span>}
                        <p className="text-lg font-bold">{q.prompt}</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                        {q.options.map((o, k) => (
                            <button
                                key={o}
                                type="button"
                                onClick={() => {
                                    sfx("pop");
                                    dispatch({ kind: "quiz", choice: k }, "Not that one. Try again.");
                                    if (k !== q.answer) {
                                        setBad(k);
                                        setTimeout(() => setBad(null), 600);
                                    }
                                }}
                                className={`rounded-xl border-2 px-3 py-3 text-center font-bold ${bad === k ? "border-[#ef4444] bg-[#fee2e2]" : "border-border bg-card hover:bg-accent"}`}
                            >
                                {o}
                            </button>
                        ))}
                    </div>
                </div>
            ) : null}
            {last && <p className="rounded-xl bg-[#ecfdf5] px-3 py-2 text-sm">✅ {last.explain}</p>}
        </div>
    );
}

// ---------- build a flag ----------
export function BuildView({ level, answer, dispatch }: ViewProps<"build">) {
    const index = answer.built.findIndex((b) => b === null);
    const done = answer.built.map((b, i) => ({ b, i })).filter((x) => x.b);
    const target = index >= 0 ? level.targets[index] : null;
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
                {done.map(({ b, i }) => (
                    <div key={i} className="text-center text-xs font-bold">
                        <FlagView spec={buildFlag(b as BuildAnswer)} className="w-20" label={`Built ${cap(level.targets[i]).name}`} />
                        {cap(level.targets[i]).name} ✅
                    </div>
                ))}
            </div>
            {target && (
                <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
                    <div className="text-center">
                        <Flag iso2={target} className="w-44" label={`The flag to copy: ${cap(target).name}`} />
                        <p className="mt-1 font-bold">Copy the flag of {cap(target).name}</p>
                    </div>
                    <FlagBuilder key={index} onCheck={(a) => dispatch({ kind: "build", index, answer: a }, "Not yet. Look at the pattern and each colour again.")} />
                </div>
            )}
        </div>
    );
}

// ---------- drop a pin at a latitude and longitude ----------
export function PinView({ level, answer, dispatch, sfx }: ViewProps<"pin">) {
    const t = level.targets[answer.pins.length];
    const markers: Marker[] = answer.pins.map((p, i) => ({ id: `p${i}`, at: p, text: level.targets[i].label, color: "#15803d" }));
    return (
        <div className="flex flex-col gap-3">
            <p className="rounded-2xl bg-[#fff7ed] px-4 py-2 text-lg font-bold">{t ? <>Drop a pin at <span className="text-[#c2410c]">{t.label}</span></> : "All pins placed!"}</p>
            <MapView
                label="World map with a grid of latitude and longitude lines"
                grid
                markers={markers}
                onTap={(tap) => {
                    sfx("pop");
                    dispatch({ kind: "pin", at: tap.at }, `You tapped ${formatLatLon(tap.at[0], tap.at[1])}. Look again at the lines.`);
                }}
            />
            <p className="text-sm text-muted-foreground">Grid lines are 30° apart. Latitude: N or S of the equator. Longitude: E or W of the prime meridian.</p>
        </div>
    );
}

// ---------- fly a trip ----------
function usePlane(count: number) {
    const [flight, setFlight] = useState({ n: 0, t: 1 });
    useEffect(() => {
        if (count < 2) return;
        let raf = 0;
        let t0 = 0;
        const tick = (now: number) => {
            if (!t0) t0 = now;
            const t = Math.min(1, (now - t0) / 1100);
            setFlight({ n: count, t });
            if (t < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [count]);
    return flight.n === count ? flight.t : count < 2 ? 1 : 0;
}

function FlightMap({ level, path, unvisited, onTap }: { level: Level; path: string[]; unvisited: string[]; onTap: (t: TapInfo) => void }) {
    const t = usePlane(path.length);
    const pts = path.map((i) => cap(i).cap);
    const routes: Route[] = pts.slice(1).map((p, i) => ({ from: pts[i], to: p, color: "#ea580c" }));
    const markers: Marker[] = [
        ...unvisited.map((i) => ({ id: i, at: cap(i).cap, text: cap(i).capital, color: "#475569" })),
        ...path.map((i, k) => ({ id: `v${i}`, at: cap(i).cap, text: String(k + 1), color: "#ea580c", round: true })),
    ];
    let plane: { at: Pt; to: Pt } | null = null;
    if (pts.length) {
        const last = pts[pts.length - 1];
        if (pts.length >= 2 && t < 1) {
            const arc = greatCircle(pts[pts.length - 2], last, 40);
            const k = Math.min(arc.length - 2, Math.floor(t * (arc.length - 1)));
            plane = { at: arc[k], to: arc[k + 1] };
        } else plane = { at: last, to: [last[0] + 1, last[1]] };
    }
    const all = [...path, ...unvisited];
    return <MapView key={level.id} initial={regionView(all.length ? all : ["GB"])} label="World map for planning a trip" routes={routes} markers={markers} plane={plane} onTap={onTap} />;
}

export function TripView({ level, answer, dispatch, sfx }: ViewProps<"trip">) {
    const next = level.stops[answer.visited.length];
    const km = tripKm(level.stops[0], answer.visited.slice(1));
    return (
        <div className="flex flex-col gap-3">
            <p className="rounded-2xl bg-[#fff7ed] px-4 py-2 text-lg font-bold">
                {next ? (
                    <>
                        {answer.visited.length === 0 ? "Start in " : "Next stop: "}
                        <span className="text-[#c2410c]">{cap(next).capital}</span>. Tap {cap(next).name}.
                    </>
                ) : (
                    "Trip finished!"
                )}
            </p>
            <FlightMap
                level={level}
                path={answer.visited}
                unvisited={[]}
                onTap={(t) => {
                    sfx("pop");
                    const iso = t.shape?.iso2 || null;
                    dispatch({ kind: "trip", iso2: iso }, `${t.shape ? prettyName(t.shape.name) : "The sea"} is not the next stop. Look for ${cap(next).name}.`);
                }}
            />
            <p className="font-semibold">Distance so far: {fmtKm(km)}</p>
            <Legs path={answer.visited} />
        </div>
    );
}

function Legs({ path }: { path: string[] }) {
    if (path.length < 2) return null;
    return (
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {path.slice(1).map((p, i) => (
                <li key={p} className="rounded-lg bg-card px-3 py-1">
                    {cap(path[i]).capital} → {cap(p).capital}: <b>{fmtKm(haversine(cap(path[i]).cap, cap(p).cap))}</b>
                </li>
            ))}
        </ul>
    );
}

export function ShortestView({ level, answer, dispatch, sfx, onUndo, onRetry, total }: ViewProps<"shortest"> & { onUndo: () => void; onRetry: () => void; total: boolean }) {
    const path = [level.start, ...answer.visited];
    const left = level.others.filter((o) => !answer.visited.includes(o));
    const km = tripKm(level.start, answer.visited);
    return (
        <div className="flex flex-col gap-3">
            <p className="rounded-2xl bg-[#fff7ed] px-4 py-2 text-lg font-bold">
                You start in {cap(level.start).capital}. Tap the countries to visit them in the order you choose. Visit all {level.others.length}.
            </p>
            <FlightMap
                level={level}
                path={path}
                unvisited={left}
                onTap={(t) => {
                    sfx("pop");
                    const iso = t.markerId && left.includes(t.markerId) ? t.markerId : t.shape?.iso2 && left.includes(t.shape.iso2) ? t.shape.iso2 : null;
                    dispatch({ kind: "shortest", iso2: iso }, "Tap one of the grey city labels you have not visited yet.");
                }}
            />
            <div className="flex flex-wrap items-center gap-3">
                <p className="font-semibold">Your trip so far: {fmtKm(km)}</p>
                <button type="button" disabled={!answer.visited.length || total} onClick={onUndo} className="rounded-lg border-2 border-border bg-card px-3 py-1 text-sm font-semibold disabled:opacity-40">
                    ↩ Undo
                </button>
                <button type="button" disabled={!answer.visited.length} onClick={onRetry} className="rounded-lg border-2 border-border bg-card px-3 py-1 text-sm font-semibold disabled:opacity-40">
                    Start again
                </button>
            </div>
            <Legs path={path} />
        </div>
    );
}
