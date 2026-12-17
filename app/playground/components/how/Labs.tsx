"use client";

import { useRef, useState } from "react";
import { AIRCON_GOAL_OUT_KW, AIRCON_HEAT_IN_KW, EYEPIECES, GPS_SATS, GPS_TOLERANCE, OBJECTIVES, TELESCOPE_GOAL, WORK_CHOICES, airconSolved, cop, gpsMisses, gpsRanges, gpsSolved, lightGathering, magnification, outdoorHeatKw, telescopeSolved, type Pt } from "../../how-things-work/labs";
import type { LabName } from "../../how-things-work/types";

type LabProps = { onPass: () => void; onWrong: () => void };

function Slider({ label, value, min, max, step, unit, shown, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; shown?: string; onChange: (v: number) => void }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">
                    {shown ?? value} {unit}
                </span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#38bdf8]" />
        </label>
    );
}

function TelescopeLab({ onPass, onWrong }: LabProps) {
    const [o, setO] = useState(2);
    const [e, setE] = useState(1);
    const [aperture, setAperture] = useState(100);
    const fo = OBJECTIVES[o];
    const fe = EYEPIECES[e];
    const m = magnification(fo, fe);
    const solved = telescopeSolved(fo, fe);
    const passed = useRef(false);

    function change(kind: "o" | "e", v: number) {
        const nfo = kind === "o" ? OBJECTIVES[v] : fo;
        const nfe = kind === "e" ? EYEPIECES[v] : fe;
        if (kind === "o") setO(v);
        else setE(v);
        if (telescopeSolved(nfo, nfe) && !passed.current) {
            passed.current = true;
            onPass();
        } else if (!telescopeSolved(nfo, nfe)) onWrong();
    }

    return (
        <div>
            <p className="font-semibold">Choose an objective and an eyepiece to make a telescope that magnifies {TELESCOPE_GOAL} times.</p>
            <svg viewBox="0 0 400 130" className="mt-3 w-full rounded-2xl border-2 border-border bg-[#0b1220]" aria-label="The two lenses, drawn to scale">
                <ellipse cx={40} cy={65} rx={8} ry={50} fill="#38bdf8" fillOpacity={0.4} stroke="#38bdf8" />
                <ellipse cx={40 + fo / 4 + fe / 4} cy={65} rx={6} ry={26} fill="#4ade80" fillOpacity={0.4} stroke="#4ade80" />
                <line x1={40} y1={110} x2={40 + fo / 4} y2={110} stroke="#fde047" strokeWidth={3} />
                <text x={40 + fo / 8} y={125} textAnchor="middle" fontSize={11} fill="#fde047">
                    objective {fo} mm
                </text>
                <text x={40 + fo / 4 + fe / 4} y={20} textAnchor="middle" fontSize={11} fill="#4ade80">
                    eyepiece {fe} mm
                </text>
                <line x1={0} y1={65} x2={400} y2={65} stroke="#475569" strokeDasharray="4 4" />
            </svg>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Slider label="Objective focal length" shown={String(fo)} value={o} min={0} max={OBJECTIVES.length - 1} step={1} unit="mm" onChange={(v) => change("o", v)} />
                <Slider label="Eyepiece focal length" shown={String(fe)} value={e} min={0} max={EYEPIECES.length - 1} step={1} unit="mm" onChange={(v) => change("e", v)} />
            </div>
            <p className={`mt-3 rounded-2xl px-3 py-2 text-center text-lg font-bold ${solved ? "bg-[#4ade80]/30" : "bg-card"}`} aria-live="polite">
                {fo} / {fe} = {Number(m.toFixed(2))} times {solved ? "🎉 That is 50 times!" : m > TELESCOPE_GOAL ? "(too much)" : "(too little)"}
            </p>
            <div className="mt-4 rounded-2xl border-2 border-border p-3">
                <Slider label="Width of the objective (aperture)" value={aperture} min={50} max={300} step={10} unit="mm" onChange={setAperture} />
                <p className="mt-2 text-sm">
                    It catches about <b>{Math.round(lightGathering(aperture))} times</b> more light than your eye (pupil about 7 mm).
                </p>
            </div>
        </div>
    );
}

// the map window of the GPS lab, in map units
const MAP = { x0: -9, y0: -4, w: 18, h: 18 };
const COLORS = ["#fde047", "#4ade80", "#38bdf8"];

function GpsLab({ onPass, onWrong }: LabProps) {
    const [p, setP] = useState<Pt>({ x: -4, y: 7 });
    const svg = useRef<SVGSVGElement>(null);
    const passed = useRef(false);
    const ranges = gpsRanges();
    const misses = gpsMisses(p);
    const solved = gpsSolved(p);

    function move(next: Pt, final: boolean) {
        const q = { x: Math.max(MAP.x0, Math.min(MAP.x0 + MAP.w, next.x)), y: Math.max(MAP.y0, Math.min(MAP.y0 + MAP.h, next.y)) };
        setP(q);
        if (gpsSolved(q) && !passed.current) {
            passed.current = true;
            onPass();
        } else if (final && !gpsSolved(q)) onWrong();
    }
    function at(e: React.PointerEvent): Pt {
        const r = svg.current!.getBoundingClientRect();
        // the map is drawn upside down so that y grows up
        return { x: MAP.x0 + ((e.clientX - r.left) / r.width) * MAP.w, y: MAP.y0 + MAP.h - ((e.clientY - r.top) / r.height) * MAP.h };
    }

    return (
        <div>
            <p className="font-semibold">Each satellite says how far away you are. Move the receiver until all three circles meet at it.</p>
            <svg
                ref={svg}
                viewBox={`${MAP.x0} ${-(MAP.y0 + MAP.h)} ${MAP.w} ${MAP.h}`}
                className="mt-3 w-full max-w-md touch-none rounded-2xl border-2 border-border bg-[#0b1220]"
                onPointerDown={(e) => {
                    (e.target as Element).setPointerCapture?.(e.pointerId);
                    move(at(e), false);
                }}
                onPointerMove={(e) => {
                    if (e.buttons) move(at(e), false);
                }}
                onPointerUp={(e) => move(at(e), true)}
                aria-label="Map with three satellites and three circles"
            >
                {GPS_SATS.map((s, i) => (
                    <g key={i}>
                        <circle cx={s.x} cy={-s.y} r={ranges[i]} fill="none" stroke={COLORS[i]} strokeWidth={0.12} />
                        <rect x={s.x - 0.5} y={-s.y - 0.3} width={1} height={0.6} fill={COLORS[i]} />
                        <text x={s.x} y={-s.y - 0.7} textAnchor="middle" fontSize={0.9} fill={COLORS[i]}>
                            {"ABC"[i]} ({ranges[i]} units)
                        </text>
                    </g>
                ))}
                <circle cx={p.x} cy={-p.y} r={0.35} fill={solved ? "#4ade80" : "#f472b6"} stroke="#fff" strokeWidth={0.08} />
            </svg>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
                {misses.map((m, i) => (
                    <div key={i} className="rounded-xl bg-card px-2 py-1" style={{ borderBottom: `4px solid ${COLORS[i]}` }}>
                        <b>{"ABC"[i]}</b>: {Math.abs(m) <= GPS_TOLERANCE ? "✅ on the circle" : m > 0 ? `${m.toFixed(1)} too far` : `${(-m).toFixed(1)} too close`}
                    </div>
                ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Move with buttons">
                {[
                    ["⬅", -0.25, 0],
                    ["⬆", 0, 0.25],
                    ["⬇", 0, -0.25],
                    ["➡", 0.25, 0],
                ].map(([label, dx, dy]) => (
                    <button key={label as string} type="button" onClick={() => move({ x: p.x + (dx as number), y: p.y + (dy as number) }, true)} className="grid size-11 place-items-center rounded-xl border-2 border-border bg-card text-lg hover:bg-accent" aria-label={`Move ${label}`}>
                        {label}
                    </button>
                ))}
                <span className="text-sm text-muted-foreground">Drag the pink dot, or use the arrows.</span>
            </div>
            <p aria-live="polite" className="mt-2 text-sm font-semibold">
                {solved ? "🎉 All three circles meet. That is where you are!" : "Get every circle within a little step of the dot."}
            </p>
        </div>
    );
}

function AirconLab({ onPass, onWrong }: LabProps) {
    const [w, setW] = useState(0.5);
    const passed = useRef(false);
    const out = outdoorHeatKw(AIRCON_HEAT_IN_KW, w);
    const solved = airconSolved(w);

    function change(v: number) {
        setW(v);
        if (airconSolved(v) && !passed.current) {
            passed.current = true;
            onPass();
        } else if (!airconSolved(v)) onWrong();
    }

    return (
        <div>
            <p className="font-semibold">
                The air conditioner takes {AIRCON_HEAT_IN_KW} kW of heat out of the room. Set the power of the compressor so that the outdoor unit gives out exactly {AIRCON_GOAL_OUT_KW} kW of heat.
            </p>
            <svg viewBox="0 0 400 120" className="mt-3 w-full rounded-2xl border-2 border-border bg-[#0b1220]" aria-label="Heat bars">
                <text x={8} y={22} fontSize={13} fill="#e2e8f0">
                    heat from the room
                </text>
                <rect x={150} y={8} width={AIRCON_HEAT_IN_KW * 60} height={20} fill="#38bdf8" />
                <text x={8} y={56} fontSize={13} fill="#e2e8f0">
                    compressor work
                </text>
                <rect x={150} y={42} width={w * 60} height={20} fill="#a78bfa" />
                <text x={8} y={96} fontSize={13} fill="#e2e8f0">
                    heat to the outside
                </text>
                <rect x={150} y={80} width={out * 60} height={20} fill={solved ? "#4ade80" : "#ef4444"} />
            </svg>
            <div className="mt-3">
                <Slider label="Compressor power" value={w} min={WORK_CHOICES[0]} max={WORK_CHOICES[WORK_CHOICES.length - 1]} step={0.5} unit="kW" onChange={change} />
            </div>
            <p className={`mt-3 rounded-2xl px-3 py-2 text-center font-bold ${solved ? "bg-[#4ade80]/30" : "bg-card"}`} aria-live="polite">
                {AIRCON_HEAT_IN_KW} + {w} = {out} kW outside {solved ? "🎉 Yes!" : out > AIRCON_GOAL_OUT_KW ? "(too much)" : "(too little)"}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">The outside air gets the room&apos;s heat and the compressor&apos;s work, so the outdoor unit always blows warmer air than the room lost. {w > 0 && `With this setting, every 1 kW of work moves ${Number(cop(AIRCON_HEAT_IN_KW, w).toFixed(1))} kW of heat.`}</p>
        </div>
    );
}

export default function Lab({ lab, onPass, onWrong }: { lab: LabName } & LabProps) {
    if (lab === "telescope") return <TelescopeLab onPass={onPass} onWrong={onWrong} />;
    if (lab === "gps") return <GpsLab onPass={onPass} onWrong={onWrong} />;
    return <AirconLab onPass={onPass} onWrong={onWrong} />;
}
