"use client";

import { useMemo, useState } from "react";
import { cityByName, cityPt } from "../../map-projections/cities";
import { greatCircle, haversine, rhumbLine, wrapLon, type Pt } from "../../map-projections/geodesy";
import { WORLDS, movedRings, mercatorRings, solved, startAnswer, starsFor, stretch, type Answer, type Level } from "../../map-projections/levels";
import { PROJ } from "../../map-projections/projections";
import { SCALE, buildMap, routePath, type MapGeometry } from "../../map-projections/render";
import { MapView } from "./MapView";

const clampLat = (v: number) => Math.max(-90, Math.min(90, v));

/** The route between two cities: the great circle (blue) and the rhumb line (red). */
export function RouteLayer({ g, route }: { g: MapGeometry; route: [string, string] }) {
    const a = cityPt(route[0]);
    const b = cityPt(route[1]);
    const dots = [route[0], route[1]].map((n) => ({ n, p: g.project(cityByName(n).lon, cityByName(n).lat) }));
    return (
        <g>
            <path d={routePath(g, rhumbLine(a, b, 120))} fill="none" stroke="#dc2626" strokeWidth={2.4} strokeLinecap="round" />
            <path d={routePath(g, greatCircle(a, b, 120))} fill="none" stroke="#1d4ed8" strokeWidth={2.4} strokeDasharray="7 4" strokeLinecap="round" />
            {dots.map(({ n, p }) =>
                p ? (
                    <g key={n}>
                        <circle cx={p[0]} cy={p[1]} r={4.5} fill="#fff" stroke="#111827" strokeWidth={1.6} />
                        <text x={p[0] + 7} y={p[1] - 7} fontSize={13} fontWeight={700} fill="#111827" stroke="#fff" strokeWidth={3} paintOrder="stroke">
                            {n}
                        </text>
                    </g>
                ) : null,
            )}
        </g>
    );
}

function Pin({ g, at, color = "#f97316" }: { g: MapGeometry; at: Pt; color?: string }) {
    const p = g.project(at[0], at[1]);
    if (!p) return null;
    return (
        <g>
            <circle cx={p[0]} cy={p[1]} r={7} fill={color} stroke="#fff" strokeWidth={2.5} />
            <circle cx={p[0]} cy={p[1]} r={2} fill="#fff" />
        </g>
    );
}

export function LevelPlay({ level, onDone, onBack }: { level: Level; onDone: (stars: number) => void; onBack: () => void }) {
    const [answer, setAnswer] = useState<Answer>(() => startAnswer(level));
    const [text, setText] = useState("");
    const [wrong, setWrong] = useState(0);
    const [win, setWin] = useState(false);
    const [said, setSaid] = useState("");

    const turning = level.kind === "point" && (level.input === "globe" || level.input === "centre");
    const ctx = useMemo(() => {
        if (turning && Array.isArray(answer)) return { lon0: answer[0], lat0: answer[1] };
        return level.view.ctx ?? { lon0: 0, lat0: 0 };
    }, [turning, answer, level.view.ctx]);
    const g = useMemo(() => buildMap(level.view.proj, ctx, { tissot: level.view.tissot }), [level.view.proj, level.view.tissot, ctx]);

    const dragPos = level.kind === "drag" && Array.isArray(answer) ? answer : null;
    const moved = useMemo(() => (level.kind === "drag" && dragPos ? mercatorRings(movedRings(level.iso, dragPos), dragPos[0]) : null), [level, dragPos]);
    const looks = level.kind === "drag" && dragPos ? stretch(level.iso, dragPos) : null;

    function check(a: Answer = answer) {
        if (win) return;
        if (solved(level, a)) {
            setWin(true);
            setSaid("");
            return;
        }
        setWrong((n) => n + 1);
        setSaid(level.kind === "number" && a === null ? "Type a number first." : level.kind === "point" && level.input === "click" && a === null ? "Tap the map first." : "Not yet. Try again.");
    }

    const turn = (dLon: number, dLat: number) => {
        if (win) return;
        setAnswer((a) => (Array.isArray(a) ? [wrapLon(a[0] + dLon), clampLat(a[1] + dLat)] : a));
    };

    const onTap = (x: number, y: number) => {
        if (win || level.kind !== "point" || level.input !== "click") return;
        const p = g.unproject(x, y);
        if (p && Math.abs(p[1]) <= 90 && Math.abs(p[0]) <= 180) setAnswer(p);
    };
    const onGrab = (x: number, y: number) => {
        if (win || level.kind !== "drag") return;
        const p = g.unproject(x, y);
        if (p) setAnswer([Math.max(-175, Math.min(175, p[0])), Math.max(-80, Math.min(80, p[1]))]);
    };
    const nudge = (dLon: number, dLat: number) => {
        if (win || !dragPos) return;
        setAnswer([Math.max(-175, Math.min(175, dragPos[0] + dLon)), Math.max(-80, Math.min(80, dragPos[1] + dLat))]);
    };

    const world = WORLDS[level.world];
    const canCheck = level.kind === "choice" ? answer !== null : level.kind === "number" ? text.trim() !== "" : true;
    const stars = starsFor(wrong);

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {world.icon} {level.title}
                </p>
                <p className="text-sm text-muted-foreground">{PROJ[level.view.proj].name}</p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
                <div className="flex flex-col gap-2">
                    <MapView
                        g={g}
                        tissot={level.view.tissot}
                        label={`${PROJ[level.view.proj].name} map of the world`}
                        onTap={level.kind === "point" && level.input === "click" ? onTap : undefined}
                        onTurn={turning ? turn : undefined}
                        onGrab={level.kind === "drag" ? onGrab : undefined}
                    >
                        {level.view.route && <RouteLayer g={g} route={level.view.route} />}
                        {level.kind === "point" && level.input === "click" && Array.isArray(answer) && <Pin g={g} at={answer} />}
                        {level.kind === "drag" && moved && (
                            <path d={moved.map((r) => `M${r.map((p) => `${(p[0] * SCALE).toFixed(1)} ${(-p[1] * SCALE).toFixed(1)}`).join("L")}Z`).join("")} fill="#f97316" fillOpacity={0.85} stroke="#7c2d12" strokeWidth={1.2} />
                        )}
                    </MapView>
                    {level.view.route && (
                        <p className="flex flex-wrap gap-x-4 text-sm font-semibold">
                            <span className="text-[#1d4ed8]">┅ Great circle (shortest)</span>
                            <span className="text-[#dc2626]">━ Rhumb line (steady compass heading)</span>
                        </p>
                    )}
                    {level.view.tissot && <p className="text-sm text-muted-foreground">🟠 Every orange shape is a circle of the same size on the real Earth.</p>}
                </div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                    </section>
                    <section className="card-pop flex flex-col gap-3 p-4">
                        <p className="font-bold">{level.question}</p>
                        {level.kind === "choice" && (
                            <div className="flex flex-col gap-2" role="radiogroup" aria-label="Answers">
                                {level.options.map((o, i) => (
                                    <button
                                        key={o}
                                        type="button"
                                        role="radio"
                                        aria-checked={answer === i}
                                        disabled={win}
                                        onClick={() => setAnswer(i)}
                                        className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${answer === i ? "border-[#f97316] bg-[#fff7ed]" : "border-border bg-card hover:bg-accent"}`}
                                    >
                                        {o}
                                    </button>
                                ))}
                            </div>
                        )}
                        {level.kind === "number" && (
                            <form
                                className="flex items-center gap-2"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    const v = Number(text.replace(",", "."));
                                    if (text.trim() === "" || !Number.isFinite(v)) {
                                        setSaid("Type a number first.");
                                        return;
                                    }
                                    setAnswer(v);
                                    check(v);
                                }}
                            >
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    value={text}
                                    disabled={win}
                                    onChange={(e) => setText(e.target.value)}
                                    aria-label="Your answer"
                                    className="w-full rounded-xl border-2 border-border bg-card px-3 py-2 font-mono text-lg"
                                    placeholder="Your answer"
                                />
                                <span className="font-semibold">{level.unit}</span>
                                <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
                            </form>
                        )}
                        {level.kind === "point" && level.input === "click" && <p className="text-sm text-muted-foreground">{Array.isArray(answer) ? `You tapped ${Math.abs(answer[1]).toFixed(1)}° ${answer[1] >= 0 ? "N" : "S"}, ${Math.abs(answer[0]).toFixed(1)}° ${answer[0] >= 0 ? "E" : "W"}.` : "Tap the map to drop a pin."}</p>}
                        {level.kind === "point" && level.input === "globe" && Array.isArray(answer) && (
                            <>
                                <p className="text-sm text-muted-foreground">Drag the globe, or use the arrow keys after you tap it. Middle of the view: {Math.abs(answer[1]).toFixed(0)}° {answer[1] >= 0 ? "N" : "S"}, {Math.abs(answer[0]).toFixed(0)}° {answer[0] >= 0 ? "E" : "W"}</p>
                                <div className="grid grid-cols-4 gap-1">
                                    {([["◀", -10, 0], ["▲", 0, 10], ["▼", 0, -10], ["▶", 10, 0]] as const).map(([t, a, b]) => (
                                        <button key={t} type="button" onClick={() => turn(a, b)} className="rounded-xl border-2 border-border bg-card py-1 font-bold hover:bg-accent" aria-label={`Turn ${t}`}>
                                            {t}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                        {level.kind === "point" && level.input === "centre" && Array.isArray(answer) && (
                            <div className="flex flex-col gap-2">
                                <label className="block text-sm font-bold">
                                    <span className="flex justify-between">
                                        <span>Latitude</span>
                                        <span className="font-mono">{answer[1].toFixed(0)}°</span>
                                    </span>
                                    <input type="range" min={-90} max={90} step={1} value={answer[1]} disabled={win} onChange={(e) => setAnswer([answer[0], Number(e.target.value)])} className="w-full accent-[#f97316]" />
                                </label>
                                <label className="block text-sm font-bold">
                                    <span className="flex justify-between">
                                        <span>Longitude</span>
                                        <span className="font-mono">{answer[0].toFixed(0)}°</span>
                                    </span>
                                    <input type="range" min={-180} max={180} step={1} value={answer[0]} disabled={win} onChange={(e) => setAnswer([Number(e.target.value), answer[1]])} className="w-full accent-[#f97316]" />
                                </label>
                            </div>
                        )}
                        {level.kind === "drag" && looks !== null && (
                            <>
                                <p className="rounded-xl bg-[#fff7ed] px-3 py-2 font-bold">
                                    It looks <span className="font-mono text-xl">{looks.toFixed(1)}×</span> its real size.
                                </p>
                                <p className="text-sm text-muted-foreground">Drag on the map, or use the buttons.</p>
                                <div className="grid grid-cols-4 gap-1">
                                    {([["◀", -8, 0], ["▲", 0, 8], ["▼", 0, -8], ["▶", 8, 0]] as const).map(([t, a, b]) => (
                                        <button key={t} type="button" onClick={() => nudge(a, b)} className="rounded-xl border-2 border-border bg-card py-1 font-bold hover:bg-accent" aria-label={`Move ${t}`}>
                                            {t}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                        {!win && (
                            <button
                                type="button"
                                disabled={!canCheck}
                                onClick={() => {
                                    if (level.kind === "number") {
                                        const v = Number(text.replace(",", "."));
                                        if (!Number.isFinite(v)) {
                                            setSaid("Type a number first.");
                                            return;
                                        }
                                        setAnswer(v);
                                        check(v);
                                    } else check();
                                }}
                                className="btn-chunky btn-chunky-primary disabled:opacity-50"
                            >
                                ✅ Check
                            </button>
                        )}
                        {!win && wrong > 0 && (
                            <p className="text-sm font-semibold text-[#b45309]" role="status">
                                {said} ({wrong} wrong {wrong === 1 ? "try" : "tries"})
                            </p>
                        )}
                        {!win && wrong === 0 && said !== "" && (
                            <p className="text-sm font-semibold text-[#b45309]" role="status">
                                {said}
                            </p>
                        )}
                        {!win && wrong > 0 && <p className="text-sm">💡 {level.hint}</p>}
                    </section>
                    {win && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4" role="status">
                            <p className="text-xl font-extrabold">🎉 Right! {"⭐".repeat(stars)}</p>
                            <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                            <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        </section>
                    )}
                    {level.kind === "point" && level.input === "click" && win && <p className="text-xs text-muted-foreground">Distance from the target: {Math.round(haversine(answer as Pt, level.target))} km.</p>}
                </aside>
            </div>
        </div>
    );
}
