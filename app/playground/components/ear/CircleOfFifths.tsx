"use client";

import { CIRCLE_COUNTS, MAJOR_TONICS, MINOR_TONICS } from "../../ear-trainer/theory";

const CX = 160;
const CY = 160;

const point = (r: number, i: number) => {
    const a = ((i * 30 - 90) * Math.PI) / 180;
    return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) };
};
const wedge = (i: number, r1: number, r2: number) => {
    const a0 = ((i * 30 - 105) * Math.PI) / 180;
    const a1 = ((i * 30 - 75) * Math.PI) / 180;
    const p = (r: number, a: number) => `${(CX + r * Math.cos(a)).toFixed(1)} ${(CY + r * Math.sin(a)).toFixed(1)}`;
    return `M ${p(r1, a0)} L ${p(r2, a0)} A ${r2} ${r2} 0 0 1 ${p(r2, a1)} L ${p(r1, a1)} A ${r1} ${r1} 0 0 0 ${p(r1, a0)} Z`;
};
const countLabel = (c: number) => (c === 0 ? "0" : c > 0 ? `${c}♯` : `${-c}♭`);

type Props = {
    selected?: number;
    onPick?: (index: number) => void;
    /** Show minor keys in the inner ring */
    showMinor?: boolean;
    /** Hide the counts so a quiz does not give the answer away */
    hideCounts?: boolean;
};

/** The circle of fifths. Index 0 is C at the top. Clockwise adds sharps, counter-clockwise adds flats. */
export function CircleOfFifths({ selected = -1, onPick, showMinor = true, hideCounts = false }: Props) {
    return (
        <svg viewBox="0 0 320 320" role="group" aria-label="Circle of fifths" className="mx-auto h-auto w-full max-w-sm select-none text-foreground">
            {MAJOR_TONICS.map((name, i) => {
                const sharp = i >= 1 && i <= 6;
                const flat = i >= 7;
                const base = i === 0 ? "#e2e8f0" : sharp ? "#fde68a" : "#bfdbfe";
                const on = i === selected;
                const props = onPick ? { role: "button", tabIndex: 0, "aria-label": `${name} major`, onClick: () => onPick(i), onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(i)), style: { cursor: "pointer" } } : {};
                const outer = point(112, i);
                const inner = point(72, i);
                const count = point(150, i);
                return (
                    <g key={name} {...props}>
                        <path d={wedge(i, 90, 132)} fill={on ? "#f97316" : base} stroke="#1e293b" strokeWidth="1.5" />
                        {showMinor && <path d={wedge(i, 52, 90)} fill={on ? "#fdba74" : sharp ? "#fef3c7" : flat ? "#dbeafe" : "#f1f5f9"} stroke="#1e293b" strokeWidth="1.5" />}
                        <text x={outer.x} y={outer.y + 6} textAnchor="middle" fontSize={i === 6 ? 14 : 18} fontWeight="800" fill="#0f172a">
                            {i === 6 ? "F♯/G♭" : name}
                        </text>
                        {showMinor &&
                            (i === 6 ? (
                                <text x={inner.x} y={inner.y} textAnchor="middle" fontSize="10" fontWeight="700" fill="#334155">
                                    <tspan x={inner.x} dy="-1">D♯m</tspan>
                                    <tspan x={inner.x} dy="11">E♭m</tspan>
                                </text>
                            ) : (
                                <text x={inner.x} y={inner.y + 5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#334155">
                                    {`${MINOR_TONICS[i]}m`}
                                </text>
                            ))}
                        {!hideCounts && (
                            <text x={count.x} y={count.y + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor" opacity="0.75">
                                {i === 6 ? "6♯/6♭" : countLabel(CIRCLE_COUNTS[i])}
                            </text>
                        )}
                    </g>
                );
            })}
            <text x={CX} y={CY - 2} textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor" opacity="0.7">
                perfect 5th
            </text>
            <text x={CX} y={CY + 14} textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor" opacity="0.7">
                each step ↻
            </text>
        </svg>
    );
}
