"use client";

import { PLANET_COLOR, PLANETS, helio, isRetrograde, jdOf, norm180, planetGeo, type PlanetName } from "../../night-sky/astro";

const CX = 150;
const CY = 150;
/** Squashed scale so the inner planets are visible. The angles are right, the distances are not to scale. */
const rad = (au: number) => 26 * Math.pow(au, 0.62) + 8;

/** The Solar System from above, plus a chart of where the chosen planet is among the stars over time */
export function SolarMap({ date, hour, focus }: { date: string; hour: number; focus: PlanetName }) {
    const jd = jdOf(date, hour);
    const earth = helio("Earth", jd);
    const pos = (x: number, y: number) => {
        const a = Math.atan2(y, x);
        const r = rad(Math.hypot(x, y));
        return { x: CX + r * Math.cos(a), y: CY - r * Math.sin(a) };
    };
    const ep = pos(earth.x, earth.y);
    const g = planetGeo(focus, jd);
    const fp = pos(g.helio.x, g.helio.y);
    const retro = isRetrograde(focus, jd);
    const opposition = Math.abs(norm180(g.elongation - 180)) < 8;
    // line of sight from Earth through the planet, drawn on towards the stars
    const dx = fp.x - ep.x;
    const dy = fp.y - ep.y;
    const len = Math.hypot(dx, dy) || 1;
    const far = { x: ep.x + (dx / len) * 150, y: ep.y + (dy / len) * 150 };

    // chart: sky longitude of the planet from 150 days before to 150 days after
    const samples: { t: number; lon: number }[] = [];
    let unwrapped = 0;
    let prev = planetGeo(focus, jd - 150).lon;
    for (let d = -150; d <= 150; d += 5) {
        const lon = planetGeo(focus, jd + d).lon;
        unwrapped += norm180(lon - prev);
        prev = lon;
        samples.push({ t: d, lon: unwrapped });
    }
    const min = Math.min(...samples.map((s) => s.lon));
    const max = Math.max(...samples.map((s) => s.lon));
    const span = Math.max(8, max - min);
    const cxp = (t: number) => 18 + ((t + 150) / 300) * 290;
    const cyp = (v: number) => 92 - ((v - min) / span) * 72;
    const now = samples.find((s) => s.t === 0)!;

    return (
        <div className="card-pop flex flex-col gap-2 bg-[#0f172a] p-3 text-[#e2e8f0]">
            <p className="text-sm font-bold">🪐 The Solar System from above (distances squashed)</p>
            <svg viewBox="0 0 300 300" className="w-full" role="img" aria-label={`Top view of the planets. ${focus} is ${retro ? "moving backwards" : "moving forwards"} among the stars.`}>
                <line x1={ep.x} y1={ep.y} x2={far.x} y2={far.y} stroke={PLANET_COLOR[focus]} strokeWidth={1} strokeDasharray="4 3" opacity={0.8} />
                {[0.387, 0.723, 1, 1.524, 5.203, 9.537].map((a) => (
                    <circle key={a} cx={CX} cy={CY} r={rad(a)} fill="none" stroke="#334155" strokeWidth={1} />
                ))}
                <circle cx={CX} cy={CY} r={9} fill="#fde047" />
                {PLANETS.map((p) => {
                    const h = helio(p, jd);
                    const q = pos(h.x, h.y);
                    const f = p === focus;
                    return (
                        <g key={p}>
                            <circle cx={q.x} cy={q.y} r={f ? 6 : 4} fill={PLANET_COLOR[p]} stroke={f ? "#fff" : "none"} strokeWidth={1.5} />
                            {(f || p === "Jupiter" || p === "Saturn" || p === "Mars") && (
                                <text x={q.x + (q.x > CX ? 9 : -9)} y={q.y + (f ? -9 : 4)} fontSize="11" fill={PLANET_COLOR[p]} textAnchor={q.x > CX ? "start" : "end"}>
                                    {p}
                                </text>
                            )}
                        </g>
                    );
                })}
                <circle cx={ep.x} cy={ep.y} r={5} fill="#3b82f6" stroke="#bfdbfe" strokeWidth={1.5} />
                <text x={ep.x + (ep.x > CX ? 9 : -9)} y={ep.y + 14} fontSize="11" fill="#93c5fd" textAnchor={ep.x > CX ? "start" : "end"}>
                    Earth
                </text>
                <text x={8} y={292} fontSize="10" fill="#94a3b8">
                    The dashed line is where we look to see {focus}.
                </text>
            </svg>
            <p className="text-sm">
                <b style={{ color: PLANET_COLOR[focus] }}>{focus}</b> is {g.dist.toFixed(1)} AU from Earth.{" "}
                {retro ? <b className="text-[#fb923c]">It is moving backwards among the stars right now (retrograde).</b> : "It is moving forwards among the stars."} {opposition && <b className="text-[#4ade80]">It is at opposition: opposite the Sun.</b>}
            </p>
            <svg viewBox="0 0 320 112" className="w-full" role="img" aria-label={`Chart of where ${focus} is among the stars over 300 days`}>
                <text x={4} y={11} fontSize="10" fill="#94a3b8">
                    Place among the stars, 150 days before to 150 days after
                </text>
                <polyline fill="none" stroke={PLANET_COLOR[focus]} strokeWidth={2} points={samples.map((s) => `${cxp(s.t).toFixed(1)},${cyp(s.lon).toFixed(1)}`).join(" ")} />
                <line x1={cxp(0)} y1={20} x2={cxp(0)} y2={96} stroke="#64748b" strokeDasharray="2 3" />
                <circle cx={cxp(0)} cy={cyp(now.lon)} r={5} fill="#fff" stroke={PLANET_COLOR[focus]} strokeWidth={2} />
                <text x={18} y={108} fontSize="10" fill="#94a3b8">
                    earlier
                </text>
                <text x={308} y={108} fontSize="10" fill="#94a3b8" textAnchor="end">
                    later
                </text>
                <text x={cxp(0)} y={108} fontSize="10" fill="#e2e8f0" textAnchor="middle">
                    now
                </text>
                <text x={314} y={34} fontSize="10" fill="#94a3b8" textAnchor="end">
                    ↑ east
                </text>
            </svg>
            <p className="text-xs text-[#94a3b8]">Simplified planet model: positions are rough, dates can be a few days out.</p>
        </div>
    );
}
