"use client";

import { jdOf, moonEcliptic, moonPhase, norm180 } from "../../night-sky/astro";

/** The Moon as we see it: lit fraction `lit` (0 to 1), lit side on the right when waxing (as seen from the north). */
export function MoonDisc({ lit, waxing, r }: { lit: number; waxing: boolean; r: number }) {
    const rx = Math.abs(1 - 2 * lit) * r;
    const gibbous = lit > 0.5;
    // right half, then back along the terminator
    const d = lit <= 0.002 ? "" : lit >= 0.998 ? `M 0 ${-r} A ${r} ${r} 0 1 1 0 ${r} A ${r} ${r} 0 1 1 0 ${-r} Z` : `M 0 ${-r} A ${r} ${r} 0 0 1 0 ${r} A ${rx} ${r} 0 0 ${gibbous ? 1 : 0} 0 ${-r} Z`;
    return (
        <g>
            <circle r={r} fill="#1e293b" stroke="#94a3b8" strokeWidth={1} />
            {d && <path d={d} fill="#f1f5f9" transform={waxing ? undefined : "scale(-1 1)"} />}
        </g>
    );
}

/** Looking down on the Earth-Moon-Sun system, with what we see from Earth */
export function MoonPanel({ date, hour }: { date: string; hour: number }) {
    const jd = jdOf(date, hour);
    const ph = moonPhase(jd);
    const m = moonEcliptic(jd);
    // The Sun is far to the left. The Moon goes round Earth counter-clockwise when seen from the north.
    const theta = ((180 + ph.elongation) * Math.PI) / 180;
    const R = 78;
    const cx = 170;
    const cy = 112;
    const mx = cx + R * Math.cos(theta);
    const my = cy - R * Math.sin(theta);
    const toEarth = Math.atan2(cy - my, cx - mx);
    const offTrack = Math.abs(m.lat);
    const near = Math.abs(norm180(ph.elongation)) < 6 || Math.abs(norm180(ph.elongation - 180)) < 6;
    const eclipse = near && offTrack < 1.1;
    const face = 7;
    return (
        <div className="card-pop flex flex-col gap-2 bg-[#0f172a] p-3 text-[#e2e8f0]">
            <p className="text-sm font-bold">🌙 The Moon from above (not to scale)</p>
            <svg viewBox="0 0 340 224" className="w-full" role="img" aria-label={`Top view of the Moon going round the Earth. Phase: ${ph.name}`}>
                {/* sunlight */}
                {[-70, -35, 0, 35, 70].map((dy) => (
                    <g key={dy} stroke="#fde047" strokeWidth={2} opacity={0.7}>
                        <line x1={4} y1={cy + dy} x2={42} y2={cy + dy} />
                        <path d={`M 42 ${cy + dy} l -7 -4 l 0 8 Z`} fill="#fde047" />
                    </g>
                ))}
                <text x={8} y={18} fontSize="12" fill="#fde047">
                    ☀ Sunlight
                </text>
                <circle cx={cx} cy={cy} r={R} fill="none" stroke="#475569" strokeDasharray="3 4" />
                {/* Earth */}
                <circle cx={cx} cy={cy} r={17} fill="#2563eb" stroke="#93c5fd" strokeWidth={2} />
                <path d={`M ${cx} ${cy - 17} A 17 17 0 0 0 ${cx} ${cy + 17} A 17 17 0 0 1 ${cx} ${cy - 17} Z`} fill="#0b1e4f" opacity={0.6} />
                <text x={cx} y={cy + 4} fontSize="11" textAnchor="middle" fill="#fff">
                    Earth
                </text>
                {/* Moon: the half toward the Sun is lit */}
                <g transform={`translate(${mx} ${my})`}>
                    <circle r={13} fill="#334155" stroke="#94a3b8" strokeWidth={1} />
                    <path d="M 0 -13 A 13 13 0 0 0 0 13 Z" fill="#f1f5f9" />
                    {/* the mark that always faces the Earth */}
                    <circle cx={face * Math.cos(toEarth)} cy={face * Math.sin(toEarth)} r={3.5} fill="#f97316" stroke="#fff" strokeWidth={1} />
                </g>
                <text x={mx + (mx > cx ? 18 : -18)} y={my + 4} fontSize="11" textAnchor={mx > cx ? "start" : "end"} fill="#e2e8f0">
                    Moon
                </text>
                <text x={cx} y={216} fontSize="11" textAnchor="middle" fill="#fdba74">
                    The orange mark always points at the Earth
                </text>
            </svg>
            <div className="flex items-center gap-3">
                <svg viewBox="-24 -24 48 48" className="h-14 w-14 shrink-0" aria-hidden="true">
                    <MoonDisc lit={ph.lit} waxing={ph.waxing} r={20} />
                </svg>
                <div className="text-sm leading-snug">
                    <p className="font-extrabold text-[#fde047]">{ph.name}</p>
                    <p>{Math.round(ph.lit * 100)}% of the face is lit</p>
                    <p>
                        Distance {Math.round(m.distKm).toLocaleString("en-US")} km. Height above the Sun&apos;s path: {m.lat >= 0 ? "+" : ""}
                        {m.lat.toFixed(1)}°
                    </p>
                    {eclipse && <p className="font-bold text-[#fb923c]">Eclipse possible! The Moon is close to the Sun&apos;s path.</p>}
                </div>
            </div>
            <p className="text-xs text-[#94a3b8]">Simplified Moon model: good to about a quarter of a degree.</p>
        </div>
    );
}
