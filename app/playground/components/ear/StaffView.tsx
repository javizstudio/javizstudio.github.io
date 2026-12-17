"use client";

import { keySignaturePositions, staffPosition, type Clef, type Spelled } from "../../ear-trainer/theory";

const STEP = 7; // pixels per staff step (a line to the next space)
const BOTTOM = 130; // y of the bottom line
const y = (p: number) => BOTTOM - p * STEP;
const HEIGHT = 190;

export type StaffNote = { note: Spelled; color?: string };

type Props = {
    clef: Clef;
    /** Notes to draw. */
    notes?: StaffNote[];
    /** "chord": all notes together as open note heads. "line": one after another, with stems. */
    layout?: "chord" | "line";
    /** Sharps (positive) or flats (negative) drawn after the clef */
    keySig?: number;
    caption?: string;
};

const ACC_FONT: Record<number, string> = { [-2]: "♭♭", [-1]: "♭", 0: "♮", 1: "♯", 2: "×" };

/**
 * A staff with a clef, a key signature and notes. The clef is drawn as the letter it is named after (G or F),
 * on the line it marks, so it looks right on any device.
 */
export function StaffView({ clef, notes = [], layout = "line", keySig = 0, caption }: Props) {
    const sigPositions = keySignaturePositions(keySig, clef);
    const sigW = sigPositions.length * 11;
    const start = 90 + sigW + 34;
    const spacing = 44;
    const chord = layout === "chord";
    // in a chord, notes a step apart are drawn on opposite sides of the stem so they do not overlap
    const placed = notes.map((n, i) => {
        const p = staffPosition(n.note, clef);
        let side = 0;
        if (chord && i > 0) {
            const prev = staffPosition(notes[i - 1].note, clef);
            const prevSide = placedSide(notes, i - 1, clef);
            if (Math.abs(p - prev) === 1 && prevSide === 0) side = 1;
        }
        return { ...n, p, side, x: chord ? start + 20 : start + i * spacing };
    });
    const width = chord ? start + 90 : start + Math.max(1, notes.length) * spacing + 20;
    const ledger = (p: number, x: number) => {
        const out: number[] = [];
        for (let l = -2; l >= p; l -= 2) out.push(l);
        for (let l = 10; l <= p; l += 2) out.push(l);
        return out.map((l) => <line key={`${x}-${l}`} x1={x - 17} x2={x + 17} y1={y(l)} y2={y(l)} stroke="currentColor" strokeWidth="1.5" />);
    };
    return (
        <svg viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={`${clef === "treble" ? "Treble" : "Bass"} staff${notes.length ? ` with ${notes.length} note${notes.length > 1 ? "s" : ""}` : ""}`} className="mx-auto h-auto w-full text-foreground" style={{ maxWidth: Math.max(width * 1.5, 260) }}>
            {[0, 2, 4, 6, 8].map((l) => (
                <line key={l} x1="14" x2={width - 8} y1={y(l)} y2={y(l)} stroke="currentColor" strokeWidth="1.5" />
            ))}
            <line x1="14" x2="14" y1={y(0)} y2={y(8)} stroke="currentColor" strokeWidth="2" />
            {clef === "treble" ? (
                <text x="30" y={y(2) + 15} fontSize="48" fontFamily="Georgia, serif" fontStyle="italic" fontWeight="700" fill="currentColor">
                    G
                </text>
            ) : (
                <>
                    <text x="28" y={y(6) + 15} fontSize="48" fontFamily="Georgia, serif" fontStyle="italic" fontWeight="700" fill="currentColor">
                        F
                    </text>
                    <circle cx="72" cy={y(7)} r="3" fill="currentColor" />
                    <circle cx="72" cy={y(5)} r="3" fill="currentColor" />
                </>
            )}
            {sigPositions.map((p, i) => (
                <text key={i} x={86 + i * 11} y={y(p) + 9} fontSize="30" fill="currentColor" textAnchor="start">
                    {keySig > 0 ? "♯" : "♭"}
                </text>
            ))}
            {placed.map((n, i) => {
                const cx = n.x + n.side * 17;
                const stemUp = n.p < 4;
                return (
                    <g key={i} style={{ color: n.color }}>
                        {ledger(n.p, n.x)}
                        {n.note.acc !== 0 && (
                            <text x={cx - 30 - (chord ? ((i % 2) * 14) : 0)} y={y(n.p) + 9} fontSize={n.note.acc === 2 ? 28 : 30} fontWeight="700" fill="currentColor" textAnchor="start">
                                {ACC_FONT[n.note.acc]}
                            </text>
                        )}
                        <ellipse cx={cx} cy={y(n.p)} rx="9.5" ry="6.8" transform={`rotate(-20 ${cx} ${y(n.p)})`} fill={chord ? "none" : "currentColor"} stroke="currentColor" strokeWidth={chord ? 2.4 : 1} />
                        {!chord && <line x1={stemUp ? cx + 9 : cx - 9} x2={stemUp ? cx + 9 : cx - 9} y1={y(n.p)} y2={stemUp ? y(n.p) - 40 : y(n.p) + 40} stroke="currentColor" strokeWidth="2" />}
                    </g>
                );
            })}
            {caption && (
                <text x={width / 2} y={HEIGHT - 6} textAnchor="middle" fontSize="12" fill="currentColor" opacity="0.65">
                    {caption}
                </text>
            )}
        </svg>
    );
}

function placedSide(notes: StaffNote[], i: number, clef: Clef): number {
    if (i === 0) return 0;
    const p = staffPosition(notes[i].note, clef);
    const prev = staffPosition(notes[i - 1].note, clef);
    return Math.abs(p - prev) === 1 && placedSide(notes, i - 1, clef) === 0 ? 1 : 0;
}
