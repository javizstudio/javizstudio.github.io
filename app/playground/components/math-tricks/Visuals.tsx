"use client";

import { birthdayExact, sunflowerPoints } from "../../math-tricks/magic";

const FINGER_X = [20, 56, 92, 128, 164, 216, 252, 288, 324, 360];
const FINGER_LEN = [62, 84, 96, 84, 58, 58, 84, 96, 84, 62];

/** Ten fingers. Finger `fold` (1 to 10, counted from the left) is folded down. */
export function HandsSvg({ fold }: { fold: number }) {
    return (
        <svg viewBox="0 -26 410 241" className="w-full max-w-md" role="img" aria-label={`Ten fingers with finger ${fold} folded. ${fold - 1} fingers on the left, ${10 - fold} on the right.`}>
            <rect x="14" y="108" width="186" height="64" rx="22" fill="#fcd9b6" />
            <rect x="210" y="108" width="186" height="64" rx="22" fill="#fcd9b6" />
            {FINGER_X.map((x, k) => {
                const i = k + 1;
                const folded = i === fold;
                const side = i < fold ? "#a78bfa" : "#2dd4bf";
                const len = folded ? 16 : FINGER_LEN[k];
                return (
                    <g key={i}>
                        <rect x={x} y={112 - len} width="28" height={len + 6} rx="14" fill={folded ? "#fb7185" : "#fcd9b6"} stroke={folded ? "#e11d48" : side} strokeWidth="3" />
                        <text x={x + 14} y="196" textAnchor="middle" fontSize="16" fontWeight="700" fill={folded ? "#fb7185" : "#e2e8f0"}>
                            {i}
                        </text>
                    </g>
                );
            })}
            {fold > 1 && (
                <text x={(FINGER_X[0] + FINGER_X[fold - 2] + 28) / 2} y="18" textAnchor="middle" fontSize="15" fontWeight="700" fill="#a78bfa">
                    {fold - 1} tens
                </text>
            )}
            {fold < 10 && (
                <text x={(FINGER_X[fold] + FINGER_X[9] + 28) / 2} y="18" textAnchor="middle" fontSize="15" fontWeight="700" fill="#2dd4bf">
                    {10 - fold} ones
                </text>
            )}
        </svg>
    );
}

/** The (m - d)(m + d) picture: cut the strip off the bottom and move it to the side. */
export function AreaPic({ m = 50, d = 3 }: { m?: number; d?: number }) {
    const S = 150;
    const h = Math.min(40, Math.max(26, (S * d) / m));
    const x0 = 24;
    const x1 = 236;
    const y0 = 34;
    return (
        <svg viewBox="0 0 440 230" className="w-full max-w-lg" role="img" aria-label={`A square of side ${m} with a ${d} by ${d} corner removed, and the leftover strip moved to make a rectangle ${m - d} by ${m + d}.`}>
            <text x={x0 + S / 2} y="20" textAnchor="middle" fontSize="14" fontWeight="700" fill="#e2e8f0">{`${m} × ${m}`}</text>
            <rect x={x0} y={y0} width={S} height={S - h} fill="#7c3aed" stroke="#0f172a" strokeWidth="2" />
            <rect x={x0} y={y0 + S - h} width={S - h} height={h} fill="#f59e0b" stroke="#0f172a" strokeWidth="2" />
            <rect x={x0 + S - h} y={y0 + S - h} width={h} height={h} fill="none" stroke="#fb7185" strokeWidth="2.5" strokeDasharray="5 4" />
            <text x={x0 + S - h / 2} y={y0 + S - h / 2 + 5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#fb7185">{`${d}²`}</text>
            <text x={x0 + S / 2} y={y0 + S + 22} textAnchor="middle" fontSize="13" fill="#cbd5e1">The pink corner is cut off</text>
            <text x="207" y={y0 + (S - h) / 2 + 8} textAnchor="middle" fontSize="24" fill="#e2e8f0">→</text>
            <text x={x1 + (S + h) / 2} y="20" textAnchor="middle" fontSize="14" fontWeight="700" fill="#e2e8f0">{`${m - d} × ${m + d}`}</text>
            <rect x={x1} y={y0} width={S} height={S - h} fill="#7c3aed" stroke="#0f172a" strokeWidth="2" />
            <rect x={x1 + S} y={y0} width={h} height={S - h} fill="#f59e0b" stroke="#0f172a" strokeWidth="2" />
            <text x={x1 + (S + h) / 2} y={y0 + S - h + 22} textAnchor="middle" fontSize="13" fill="#cbd5e1">{`The strip moves over: ${m} + ${d} wide`}</text>
            <text x={x1 + S / 2} y={y0 + (S - h) / 2 + 5} textAnchor="middle" fontSize="16" fontWeight="700" fill="#fff">{`${m} − ${d} tall`}</text>
        </svg>
    );
}

/** Seeds placed one after another, each turned by `angle` degrees. */
export function Sunflower({ count, angle }: { count: number; angle: number }) {
    const pts = sunflowerPoints(count, 5.6, angle);
    return (
        <svg viewBox="-100 -100 200 200" className="w-full max-w-sm" role="img" aria-label={`${count} sunflower seeds, each turned ${angle.toFixed(1)} degrees from the one before.`}>
            <circle r="98" fill="#422006" />
            {pts.map((p) => (
                <circle key={p.i} cx={p.x} cy={p.y} r="2.3" fill={`hsl(${Math.round(36 + ((p.i * 0.35) % 25))}, 95%, ${48 + (p.i % 7) * 2}%)`} />
            ))}
        </svg>
    );
}

/** The chance of a shared birthday. The line is the exact formula, the dots are simulated rooms. */
export function BirthdayChart({ dots, marker }: { dots: { n: number; p: number }[]; marker: number }) {
    const W = 400;
    const H = 240;
    const L = 40;
    const B = 36;
    const maxN = 60;
    const x = (n: number) => L + ((W - L - 10) * n) / maxN;
    const y = (p: number) => 10 + (H - B - 10) * (1 - p);
    const line = Array.from({ length: maxN + 1 }, (_, n) => `${x(n).toFixed(1)},${y(birthdayExact(n)).toFixed(1)}`).join(" ");
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-lg" role="img" aria-label="Chance of a shared birthday against the number of people. It reaches one half at 23 people.">
            {[0, 0.25, 0.5, 0.75, 1].map((p) => (
                <g key={p}>
                    <line x1={L} x2={W - 10} y1={y(p)} y2={y(p)} stroke={p === 0.5 ? "#fbbf24" : "#334155"} strokeDasharray={p === 0.5 ? "5 4" : undefined} />
                    <text x={L - 6} y={y(p) + 4} textAnchor="end" fontSize="11" fill="#94a3b8">{`${Math.round(p * 100)}%`}</text>
                </g>
            ))}
            {[0, 10, 20, 30, 40, 50, 60].map((n) => (
                <text key={n} x={x(n)} y={H - 18} textAnchor="middle" fontSize="11" fill="#94a3b8">{n}</text>
            ))}
            <text x={(L + W) / 2} y={H - 3} textAnchor="middle" fontSize="12" fill="#cbd5e1">people in the room</text>
            <polyline points={line} fill="none" stroke="#a78bfa" strokeWidth="2.5" />
            <line x1={x(marker)} x2={x(marker)} y1={10} y2={y(0)} stroke="#2dd4bf" strokeWidth="1.5" strokeDasharray="3 3" />
            <text x={x(marker) + 5} y={y(0) - 6} fontSize="12" fontWeight="700" fill="#2dd4bf">{marker}</text>
            {dots.map((d) => (
                <circle key={d.n} cx={x(d.n)} cy={y(d.p)} r="4" fill="#f472b6" stroke="#0f172a" strokeWidth="1" />
            ))}
        </svg>
    );
}

/** The six binary cards, lit up for the cards a number is on. */
export function BinaryCardsSvg({ n }: { n: number }) {
    const tops = [32, 16, 8, 4, 2, 1];
    return (
        <svg viewBox="0 0 420 130" className="w-full max-w-lg" role="img" aria-label={`${n} is the sum of the lit cards.`}>
            {tops.map((t, k) => {
                const on = (n & t) !== 0;
                return (
                    <g key={t}>
                        <rect x={8 + k * 68} y="14" width="58" height="72" rx="9" fill={on ? "#7c3aed" : "#1e293b"} stroke={on ? "#c4b5fd" : "#475569"} strokeWidth="2" />
                        <text x={37 + k * 68} y="58" textAnchor="middle" fontSize="26" fontWeight="800" fill={on ? "#fff" : "#64748b"}>{t}</text>
                        <text x={37 + k * 68} y="106" textAnchor="middle" fontSize="13" fill={on ? "#c4b5fd" : "#64748b"}>{on ? "on" : "off"}</text>
                    </g>
                );
            })}
            <text x="210" y="125" textAnchor="middle" fontSize="13" fontWeight="700" fill="#e2e8f0">
                {`${tops.filter((t) => n & t).join(" + ") || "0"} = ${n}`}
            </text>
        </svg>
    );
}
