import type { ReactNode } from "react";
import { fullName, isBlack, pc } from "../../piano-notes/notes";

export const KEY_W = 36; // white key width
const W = KEY_W;
const H = 140;
const BW = 22; // black key width
const BH = 88;

/** Where each key sits (in the keyboard's own units), so other drawings can line up with it. */
export function keyLayout(lo: number, hi: number) {
    const whites: number[] = [];
    const blacks: { m: number; x: number }[] = [];
    for (let m = lo; m <= hi; m++) {
        if (isBlack(m)) blacks.push({ m, x: whites.length * W - BW / 2 });
        else whites.push(m);
    }
    const x = (m: number) => (isBlack(m) ? blacks.find((b) => b.m === m)!.x : whites.indexOf(m) * W);
    return { whites, blacks, width: whites.length * W, x };
}

type Props = {
    lo: number;
    hi: number;
    /** A key to light up (the question) */
    lit?: number;
    correct?: number;
    wrong?: number;
    /** Called with the MIDI number of the pressed key. Without it the keyboard is only for looking at. */
    onPress?: (midi: number) => void;
    /** Show every white key's name (otherwise only the C keys, as landmarks) */
    labels?: boolean;
    /** Height of a free area above the keys, for falling notes. The children are drawn in it (0 to fall). */
    fall?: number;
    children?: ReactNode;
    /** Computer keyboard letters to show on the keys */
    keyLetters?: Record<number, string>;
    /** Finger numbers to show on the keys */
    fingers?: Record<number, number>;
};

/** A piano keyboard from lo to hi (MIDI numbers). */
export function PianoKeyboard({ lo, hi, lit, correct, wrong, onPress, labels, fall = 0, children, keyLetters, fingers }: Props) {
    const { whites, blacks } = keyLayout(lo, hi);
    const fill = (m: number, base: string) => (m === correct ? "#4ade80" : m === wrong ? "#f87171" : m === lit ? "#fbbf24" : base);
    const props = (m: number) =>
        onPress
            ? { role: "button", tabIndex: 0, "aria-label": fullName(m), onClick: () => onPress(m), onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPress(m)), style: { cursor: "pointer" } }
            : { "aria-hidden": true };
    return (
        <div className="overflow-x-auto pb-1">
            <svg viewBox={`0 0 ${whites.length * W} ${fall + H}`} className="mx-auto h-auto w-full" style={{ minWidth: whites.length * 30, maxWidth: whites.length * 56 }} role="group" aria-label="Piano keyboard">
                {children}
                <g transform={`translate(0 ${fall})`}>
                    {whites.map((m, i) => (
                        <g key={m} {...props(m)}>
                            <rect x={i * W + 0.5} y="0.5" width={W - 1} height={H - 1} rx="4" fill={fill(m, "#ffffff")} stroke="#1e293b" strokeWidth="1.5" />
                            {keyLetters?.[m] && (
                                <text x={i * W + W / 2} y="18" textAnchor="middle" fontSize="12" fontWeight="700" fill="#94a3b8">
                                    {keyLetters[m].toUpperCase()}
                                </text>
                            )}
                            {fingers?.[m] && (
                                <>
                                    <circle cx={i * W + W / 2} cy={H - 42} r="11" fill="#3b82f6" />
                                    <text x={i * W + W / 2} y={H - 37} textAnchor="middle" fontSize="14" fontWeight="800" fill="#ffffff">
                                        {fingers[m]}
                                    </text>
                                </>
                            )}
                            {(labels || pc(m) === 0) && (
                                <text x={i * W + W / 2} y={H - 10} textAnchor="middle" fontSize="12" fontWeight="700" fill="#475569">
                                    {labels ? fullName(m) : `C${Math.floor(m / 12) - 1}`}
                                </text>
                            )}
                        </g>
                    ))}
                    {blacks.map(({ m, x }) => (
                        <g key={m} {...props(m)}>
                            <rect x={x} y="0" width={BW} height={BH} rx="3" fill={fill(m, "#1e293b")} stroke="#0f172a" strokeWidth="1.5" />
                        </g>
                    ))}
                </g>
            </svg>
        </div>
    );
}
