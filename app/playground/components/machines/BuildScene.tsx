"use client";

import { BELL_TAKES, SIGNAL_TEXT, pieceById, type RunResult, type Signal } from "../../simple-machines/contraption";
import type { Level } from "../../simple-machines/levels";
import { Buddy, W, svgClass } from "./shared";

const CW = 90;
const CH = 86;
const PER = 5;
const SHORT: Record<Signal, string> = { push: "push", roll: "roll", drop: "drop", pull: "pull", spin: "spin" };

/** The chain: start, your pieces, bell. Tap a filled slot to take the piece out. */
export function BuildScene({ level, ids, clear, result, mood }: { level: Extract<Level, { kind: "build" }>; ids: string[]; clear: (i: number) => void; result: RunResult | null; mood: "wait" | "happy" | "worried" }) {
    const n = level.slots + 2; // start + slots + bell
    const rows = Math.ceil(n / PER);
    const h = rows * (CH + 44) + 20;
    // snake layout: row 0 left to right, row 1 right to left
    const pos = (i: number) => {
        const row = Math.floor(i / PER);
        const col = i % PER;
        const c = row % 2 === 0 ? col : PER - 1 - col;
        return { x: 12 + c * (CW + 28), y: 14 + row * (CH + 44) };
    };
    const pieceAt = (i: number) => (i === 0 || i === n - 1 ? null : pieceById(ids[i - 1]));
    return (
        <svg viewBox={`0 0 ${W} ${h}`} className={svgClass} role="group" aria-label="Your chain reaction">
            {Array.from({ length: n - 1 }, (_, i) => {
                const a = pos(i);
                const b = pos(i + 1);
                const ax = a.x + CW / 2;
                const ay = a.y + CH / 2;
                const bx = b.x + CW / 2;
                const by = b.y + CH / 2;
                const sig = i === 0 ? level.start : ids[i - 1] ? pieceById(ids[i - 1])?.gives : undefined;
                const broken = result && !result.rang && result.brokenAt === i; // the link into slot i (index i, because slot k is item k+1) is bad
                const lx = (ax + bx) / 2;
                const ly = (ay + by) / 2;
                const sameRow = a.y === b.y;
                const x1 = sameRow ? (bx > ax ? a.x + CW : a.x) : ax;
                const x2 = sameRow ? (bx > ax ? b.x : b.x + CW) : bx;
                const y1 = sameRow ? ay : a.y + CH;
                const y2 = sameRow ? by : b.y;
                return (
                    <g key={i}>
                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={broken ? "#dc2626" : "#64748b"} strokeWidth={4} strokeDasharray={broken ? "6 5" : undefined} />
                        <text x={sameRow ? lx : lx + 28} y={sameRow ? ly - 8 : ly + 4} textAnchor="middle" fontSize="11" fontWeight="bold" fill={broken ? "#dc2626" : "#475569"} stroke="#f0f9ff" strokeWidth={3} paintOrder="stroke">
                            {sig ? SHORT[sig] : "?"}
                        </text>
                    </g>
                );
            })}
            {Array.from({ length: n }, (_, i) => {
                const { x, y } = pos(i);
                const p = pieceAt(i);
                const isStart = i === 0;
                const isBell = i === n - 1;
                const step = result && i >= 1 && i <= level.slots ? result.steps[i - 1] : null;
                const fill = isStart ? "#fde68a" : isBell ? (result?.rang ? "#bbf7d0" : "#fecaca") : p ? (step ? (step.ok ? "#bbf7d0" : "#fecaca") : "#ffffff") : "#e2e8f0";
                return (
                    <g
                        key={i}
                        role={p ? "button" : undefined}
                        tabIndex={p ? 0 : undefined}
                        aria-label={isStart ? `Start with ${SIGNAL_TEXT[level.start]}` : isBell ? "The bell" : p ? `${p.name}. Tap to remove.` : `Empty slot ${i}`}
                        className={p ? "cursor-pointer outline-none" : ""}
                        onClick={() => p && clear(i - 1)}
                        onKeyDown={(e) => {
                            if (p && (e.key === "Enter" || e.key === " ")) {
                                e.preventDefault();
                                clear(i - 1);
                            }
                        }}
                    >
                        <rect x={x} y={y} width={CW} height={CH} rx={16} fill={fill} stroke={p ? "#334155" : "#94a3b8"} strokeWidth={p ? 3 : 2.5} strokeDasharray={!p && !isStart && !isBell ? "6 5" : undefined} />
                        <text x={x + CW / 2} y={y + 42} textAnchor="middle" fontSize="32">
                            {isStart ? "👆" : isBell ? "🔔" : p ? p.emoji : ""}
                        </text>
                        <text x={x + CW / 2} y={y + 68} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#1e293b">
                            {isStart ? `Start: ${SHORT[level.start]}` : isBell ? `Bell needs a ${SHORT[BELL_TAKES]}` : p ? p.name : `Slot ${i}`}
                        </text>
                    </g>
                );
            })}
            <Buddy x={W - 36} y={h - 16} mood={mood} scale={0.5} />
        </svg>
    );
}
