"use client";

import type { KeyboardEvent } from "react";
import { isBlackKey, pcOf } from "../../ear-trainer/theory";

export type KeyMark = "lit" | "good" | "bad" | "sel" | "root";
const W = 36;
const H = 140;
const BW = 22;
const BH = 88;
const FILL: Record<KeyMark, string> = { lit: "#fbbf24", good: "#4ade80", bad: "#f87171", sel: "#fbbf24", root: "#60a5fa" };
const WHITE_LETTERS: Record<number, string> = { 0: "C", 2: "D", 4: "E", 5: "F", 7: "G", 9: "A", 11: "B" };

/** Where each key sits, so other drawings can line up with it. */
export function keyLayout(lo: number, hi: number) {
    const whites: number[] = [];
    const blacks: { m: number; x: number }[] = [];
    for (let m = lo; m <= hi; m++) {
        if (isBlackKey(m)) blacks.push({ m, x: whites.length * W - BW / 2 });
        else whites.push(m);
    }
    return { whites, blacks };
}

type Props = {
    lo: number;
    hi: number;
    marks?: Record<number, KeyMark>;
    /** Small text drawn on a key, such as the order of notes the player pressed */
    badges?: Record<number, string>;
    onPress?: (midi: number) => void;
    /** "c": only the C keys. "all": every white key. "none". */
    labels?: "c" | "all" | "none";
    label?: string;
};

/** A piano keyboard from lo to hi (MIDI numbers). Tap or press Enter on a key. */
export function EarKeyboard({ lo, hi, marks = {}, badges = {}, onPress, labels = "c", label = "Piano keyboard" }: Props) {
    const { whites, blacks } = keyLayout(lo, hi);
    const fill = (m: number, base: string) => (marks[m] ? FILL[marks[m]] : base);
    const press = (m: number) =>
        onPress
            ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-label": `${WHITE_LETTERS[pcOf(m)] ?? "Black key"} ${Math.floor(m / 12) - 1}`,
                  onClick: () => onPress(m),
                  onKeyDown: (e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPress(m)),
                  style: { cursor: "pointer" },
              }
            : { "aria-hidden": true };
    return (
        <div className="overflow-x-auto pb-1">
            <svg viewBox={`0 0 ${whites.length * W} ${H}`} className="mx-auto h-auto w-full touch-manipulation select-none" style={{ minWidth: whites.length * 28, maxWidth: whites.length * 56 }} role="group" aria-label={label}>
                {whites.map((m, i) => (
                    <g key={m} {...press(m)}>
                        <rect x={i * W + 0.5} y="0.5" width={W - 1} height={H - 1} rx="4" fill={fill(m, "#ffffff")} stroke="#1e293b" strokeWidth="1.5" />
                        {badges[m] && (
                            <text x={i * W + W / 2} y="110" textAnchor="middle" fontSize="18" fontWeight="800" fill="#1e293b">
                                {badges[m]}
                            </text>
                        )}
                        {(labels === "all" || (labels === "c" && pcOf(m) === 0)) && (
                            <text x={i * W + W / 2} y={H - 10} textAnchor="middle" fontSize="12" fontWeight="700" fill="#475569">
                                {labels === "all" ? WHITE_LETTERS[pcOf(m)] : `C${Math.floor(m / 12) - 1}`}
                            </text>
                        )}
                    </g>
                ))}
                {blacks.map(({ m, x }) => (
                    <g key={m} {...press(m)}>
                        <rect x={x} y="0" width={BW} height={BH} rx="3" fill={fill(m, "#1e293b")} stroke="#0f172a" strokeWidth="1.5" />
                        {badges[m] && (
                            <text x={x + BW / 2} y="48" textAnchor="middle" fontSize="16" fontWeight="800" fill="#ffffff">
                                {badges[m]}
                            </text>
                        )}
                    </g>
                ))}
            </svg>
        </div>
    );
}
