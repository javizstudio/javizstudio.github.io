"use client";

import { NOTE_VALUES, noteOnsets, noteSteps, type NoteName } from "../../beat-maker/clock";
import { GRID_W, LABEL_W, stepX } from "./SequencerGrid";

const COLORS: Record<NoteName, string> = { whole: "#8b5cf6", half: "#3b82f6", quarter: "#10b981", eighth: "#f59e0b", sixteenth: "#ef4444" };
const H = 44;

/** Blocks laid out above the grid. A block is as wide as its note lasts, and its left edge is where the note starts. */
export function NoteBlocks({ blocks }: { blocks: readonly NoteName[] }) {
    const onsets = noteOnsets(blocks);
    return (
        <svg viewBox={`0 0 ${GRID_W} ${H + 8}`} className="block w-full" role="img" aria-label={`Note blocks: ${blocks.join(", ")}`}>
            <text x={4} y={H / 2 + 5} fontSize={11} fontWeight={700} fill="#334155">
                Notes
            </text>
            {blocks.map((b, i) => {
                const start = onsets[i];
                const steps = noteSteps(b);
                const x = stepX(start);
                const w = stepX(start + steps - 1) + 30 - x;
                const v = NOTE_VALUES.find((n) => n.name === b)!;
                return (
                    <g key={i}>
                        <rect x={x} y={4} width={w} height={H - 4} rx={8} fill={COLORS[b]} stroke="#0f172a" strokeWidth={2} />
                        <text x={x + w / 2} y={H / 2 + 6} textAnchor="middle" fontSize={w > 100 ? 14 : w > 40 ? 12 : 9} fontWeight={800} fill="#fff">
                            {w > 100 ? v.label : w > 40 ? v.fraction : ""}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

/** All the note values side by side, each as a bar as long as the note lasts. */
export function NoteLegend() {
    const unit = (GRID_W - LABEL_W) / 16;
    const rowH = 30;
    return (
        <svg viewBox={`0 0 ${GRID_W} ${NOTE_VALUES.length * rowH + 4}`} className="block w-full" role="img" aria-label="How long each note value lasts">
            {NOTE_VALUES.map((v, i) => (
                <g key={v.name}>
                    <text x={4} y={i * rowH + 20} fontSize={11} fontWeight={700} fill="#334155">
                        {v.fraction}
                    </text>
                    <rect x={LABEL_W} y={i * rowH + 4} width={v.steps * unit - 3} height={rowH - 8} rx={6} fill={COLORS[v.name]} stroke="#0f172a" strokeWidth={1.5} />
                    <text x={LABEL_W + 8} y={i * rowH + 20} fontSize={11} fontWeight={800} fill="#fff">
                        {v.steps * unit > 150 ? `${v.label}: ${v.beats} ${v.beats === 1 ? "beat" : "beats"}, ${v.steps} ${v.steps === 1 ? "step" : "steps"}` : v.steps * unit > 60 ? `${v.beats} beat` : ""}
                    </text>
                </g>
            ))}
        </svg>
    );
}
