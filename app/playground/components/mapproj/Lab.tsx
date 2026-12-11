"use client";

import { useMemo, useState } from "react";
import { CITIES, cityByName, cityPt } from "../../map-projections/cities";
import { haversine, initialBearing, rhumbBearing, rhumbDistance, wrapLon } from "../../map-projections/geodesy";
import { PROJECTIONS, PROJ, type Ctx, type ProjId } from "../../map-projections/projections";
import { buildMap } from "../../map-projections/render";
import { distortionAt } from "../../map-projections/tissot";
import { RouteLayer } from "./LevelPlay";
import { MapView } from "./MapView";

const Badge = ({ on, text }: { on: boolean; text: string }) => <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${on ? "bg-[#dcfce7] text-[#166534]" : "bg-muted text-muted-foreground"}`}>{on ? "✔" : "✘"} {text}</span>;

/** The sandbox: every map, Tissot circles, a globe you can spin, and a route calculator. */
export function Lab({ onBack }: { onBack: () => void }) {
    const [id, setId] = useState<ProjId>("ortho");
    const [ctx, setCtx] = useState<Ctx>({ lon0: 10, lat0: 30 });
    const [tissot, setTissot] = useState(true);
    const [route, setRoute] = useState(true);
    const [from, setFrom] = useState("London");
    const [to, setTo] = useState("Tokyo");
    const [probe, setProbe] = useState<[number, number] | null>(null);

    const proj = PROJ[id];
    const g = useMemo(() => buildMap(id, ctx, { tissot }), [id, ctx, tissot]);
    const a = cityPt(from);
    const b = cityPt(to);
    const gc = haversine(a, b);
    const rh = rhumbDistance(a, b);
    const d = probe ? distortionAt(proj, probe[0], probe[1], proj.centred ? ctx : { lon0: 0, lat0: 0 }) : null;
    const turn = (dLon: number, dLat: number) => setCtx((c) => ({ lon0: wrapLon(c.lon0 + dLon), lat0: Math.max(-90, Math.min(90, c.lat0 + dLat)) }));
    const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <h2 className="text-xl font-extrabold">🔬 Map lab</h2>
                <p className="text-sm text-muted-foreground">Try every map. Switch on the circles to see the distortion.</p>
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Map type">
                {PROJECTIONS.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={id === p.id}
                        onClick={() => {
                            setId(p.id);
                            setProbe(null);
                        }}
                        className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${id === p.id ? "border-[#f97316] bg-[#fff7ed]" : "border-border bg-card hover:bg-accent"}`}
                    >
                        {p.id === "ortho" ? "🌍 " : ""}
                        {p.name}
                    </button>
                ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
                <div className="flex flex-col gap-2">
                    <MapView
                        g={g}
                        tissot={tissot}
                        label={`${proj.name} map of the world`}
                        onTurn={proj.centred ? turn : undefined}
                        onTap={(x, y) => {
                            const p = g.unproject(x, y);
                            if (p && Math.abs(p[1]) <= 90 && Math.abs(p[0]) <= 180) setProbe(p);
                        }}
                    >
                        {route && <RouteLayer g={g} route={[from, to]} />}
                    </MapView>
                    <p className="text-sm text-muted-foreground">
                        {proj.centred ? "Drag the map to turn it, or tap it and use the arrow keys. " : ""}
                        {proj.inv ? "Tap a place to see its distortion." : "This map has no simple reverse formula, so tapping does not read a place."}
                    </p>
                </div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop flex flex-col gap-2 p-4">
                        <p className="text-lg font-extrabold">{proj.name}</p>
                        <p className="text-xs font-semibold text-muted-foreground">{proj.family}</p>
                        <div className="flex flex-wrap gap-1">
                            <Badge on={proj.conformal} text="Keeps angles" />
                            <Badge on={proj.equalArea} text="Keeps areas" />
                        </div>
                        <p className="text-sm">{proj.blurb}</p>
                        <p className="text-sm">
                            <b>Used for:</b> {proj.uses}
                        </p>
                        <label className="flex items-center gap-2 text-sm font-semibold">
                            <input type="checkbox" checked={tissot} onChange={(e) => setTissot(e.target.checked)} className="size-4 accent-[#f97316]" />
                            Show Tissot circles
                        </label>
                        {proj.centred && (
                            <div className="flex flex-col gap-1">
                                <label className="block text-sm font-bold">
                                    <span className="flex justify-between">
                                        <span>Centre latitude</span>
                                        <span className="font-mono">{ctx.lat0.toFixed(0)}°</span>
                                    </span>
                                    <input type="range" min={-90} max={90} value={ctx.lat0} onChange={(e) => setCtx({ ...ctx, lat0: Number(e.target.value) })} className="w-full accent-[#f97316]" />
                                </label>
                                <label className="block text-sm font-bold">
                                    <span className="flex justify-between">
                                        <span>Centre longitude</span>
                                        <span className="font-mono">{ctx.lon0.toFixed(0)}°</span>
                                    </span>
                                    <input type="range" min={-180} max={180} value={ctx.lon0} onChange={(e) => setCtx({ ...ctx, lon0: Number(e.target.value) })} className="w-full accent-[#f97316]" />
                                </label>
                            </div>
                        )}
                    </section>
                    {probe && (
                        <section className="card-pop p-4 text-sm" aria-live="polite">
                            <p className="font-bold">
                                {Math.abs(probe[1]).toFixed(1)}° {probe[1] >= 0 ? "N" : "S"}, {Math.abs(probe[0]).toFixed(1)}° {probe[0] >= 0 ? "E" : "W"}
                            </p>
                            {d ? (
                                <ul className="mt-1 list-disc pl-5">
                                    <li>
                                        Area is drawn <b>{d.area.toFixed(2)}×</b> its true size (for a map of a globe with radius 1).
                                    </li>
                                    <li>
                                        Biggest angle error: <b>{d.angle.toFixed(1)}°</b>
                                        {d.angle < 0.1 ? " (none: the map keeps angles here)" : ""}.
                                    </li>
                                    <li>
                                        North-south stretch {d.meridianScale.toFixed(2)}×, east-west stretch {d.parallelScale.toFixed(2)}×.
                                    </li>
                                </ul>
                            ) : (
                                <p>This place is not drawn on this map.</p>
                            )}
                        </section>
                    )}
                    <section className="card-pop flex flex-col gap-2 p-4 text-sm">
                        <p className="text-lg font-extrabold">✈️ Route calculator</p>
                        <div className="grid grid-cols-2 gap-2">
                            {([["From", from, setFrom], ["To", to, setTo]] as const).map(([lbl, val, set]) => (
                                <label key={lbl} className="font-bold">
                                    {lbl}
                                    <select value={val} onChange={(e) => set(e.target.value)} className="mt-1 w-full rounded-xl border-2 border-border bg-card px-2 py-1 font-semibold">
                                        {CITIES.map((c) => (
                                            <option key={c.name}>{c.name}</option>
                                        ))}
                                    </select>
                                </label>
                            ))}
                        </div>
                        <label className="flex items-center gap-2 font-semibold">
                            <input type="checkbox" checked={route} onChange={(e) => setRoute(e.target.checked)} className="size-4 accent-[#f97316]" />
                            Draw the routes
                        </label>
                        {from !== to ? (
                            <ul className="list-disc pl-5">
                                <li className="text-[#1d4ed8]">
                                    Great circle: <b>{fmt(gc)} km</b>, leaving at {initialBearing(a, b).toFixed(0)}° (from north).
                                </li>
                                <li className="text-[#dc2626]">
                                    Rhumb line: <b>{fmt(rh)} km</b>, steady heading {rhumbBearing(a, b).toFixed(0)}°.
                                </li>
                                <li>The rhumb line is {fmt(rh - gc)} km longer.</li>
                            </ul>
                        ) : (
                            <p>Pick two different cities.</p>
                        )}
                        <p className="text-xs text-muted-foreground">
                            Great circle by the haversine formula. {cityByName(from).name} is at {cityByName(from).lat}°, {cityByName(from).lon}°. Earth radius 6,371 km.
                        </p>
                    </section>
                </aside>
            </div>
        </div>
    );
}
