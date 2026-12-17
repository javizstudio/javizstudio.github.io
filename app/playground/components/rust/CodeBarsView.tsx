"use client";

import type { CodeView } from "../../rust-ownership/diagram";

const LH = 22;
const CHAR = 7.8;
const COL = 20;
const CODE_X = 40;
const HEAD = 96;

export const BAR_COLORS = { owner: "#94a3b8", shared: "#38bdf8", mut: "#fb923c", error: "#ef4444" } as const;

/** The code, line by line, with a bar for every owner and every borrow. A borrow's bar ends at its last use. */
export function CodeBarsView({ view, line, onPick }: { view: CodeView; line: number; onPick?: (line: number) => void }) {
    const maxLen = Math.max(24, ...view.lines.map((l) => l.length));
    const x0 = CODE_X + maxLen * CHAR + 28;
    const W = x0 + Math.max(view.cols, 1) * COL + 36;
    const H = HEAD + view.lines.length * LH + 12;
    const rowY = (n: number) => HEAD + (n - 1) * LH;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="The code with a bar for every owner and every borrow" style={{ minWidth: Math.min(W, 560) }}>
            <rect x={0} y={0} width={W} height={H} rx={12} fill="#0f172a" />
            {view.lines.map((text, i) => {
                const n = i + 1;
                const isErr = view.errorLines.includes(n);
                const sel = n === line;
                return (
                    <g key={n} onClick={() => onPick?.(n)} style={{ cursor: onPick ? "pointer" : "default" }}>
                        <rect x={4} y={rowY(n)} width={W - 8} height={LH} fill={isErr ? "#7f1d1d" : sel ? "#334155" : "transparent"} opacity={isErr ? 0.55 : sel ? 0.9 : 1} />
                        <text x={CODE_X - 10} y={rowY(n) + 15} textAnchor="end" fontSize={11} fontFamily="monospace" fill={sel ? "#fde68a" : "#64748b"}>
                            {n}
                        </text>
                        <text x={CODE_X} y={rowY(n) + 15} fontSize={13} fontFamily="monospace" fill="#e2e8f0" xmlSpace="preserve">
                            {text}
                        </text>
                        {sel && <polygon points={`${CODE_X - 36},${rowY(n) + 6} ${CODE_X - 36},${rowY(n) + 16} ${CODE_X - 29},${rowY(n) + 11}`} fill="#fde68a" />}
                    </g>
                );
            })}
            {view.bars.map((b) => {
                const x = x0 + b.col * COL;
                const top = rowY(b.from) + 4;
                const bottom = rowY(b.to) + LH - 4;
                const color = b.conflict ? BAR_COLORS.error : BAR_COLORS[b.kind];
                const cut = b.kind === "owner" && b.moved.length ? Math.min(...b.moved) : undefined;
                const solidBottom = cut !== undefined ? rowY(cut) + LH / 2 : bottom;
                return (
                    <g key={b.key}>
                        <title>{`${b.label}: lines ${b.from} to ${b.to}${cut !== undefined ? `, moved on line ${cut}` : ""}`}</title>
                        <text transform={`translate(${x + 4} ${HEAD - 8}) rotate(-55)`} fontSize={11} fontFamily="monospace" fill={color}>
                            {b.label}
                        </text>
                        <rect x={x} y={top} width={9} height={Math.max(8, solidBottom - top)} rx={4} fill={color} opacity={b.kind === "owner" ? 0.75 : 0.95} />
                        {cut !== undefined && (
                            <>
                                <rect x={x} y={rowY(cut) + LH / 2} width={9} height={Math.max(0, bottom - rowY(cut) - LH / 2)} rx={4} fill="none" stroke={color} strokeDasharray="3 3" opacity={0.5} />
                                <path d={`M${x - 3} ${rowY(cut) + LH / 2 - 4} L${x + 12} ${rowY(cut) + LH / 2 + 4} M${x + 12} ${rowY(cut) + LH / 2 - 4} L${x - 3} ${rowY(cut) + LH / 2 + 4}`} stroke="#fde68a" strokeWidth={2} />
                            </>
                        )}
                        {view.errorLines
                            .filter((l) => l > b.from && l <= b.to && b.kind !== "owner")
                            .map((l) => (
                                <path key={l} d={`M${x - 3} ${rowY(l) + 6} L${x + 12} ${rowY(l) + 16} M${x + 12} ${rowY(l) + 6} L${x - 3} ${rowY(l) + 16}`} stroke="#fecaca" strokeWidth={2.2} />
                            ))}
                    </g>
                );
            })}
        </svg>
    );
}
