"use client";

import type { Cell, Frame, Kind } from "../../emacs-dojo/render";

export const CW = 8;
export const CH = 17;
const PAPER = "#f8fafc";
const INK = "#0f172a";

/** Colours of each kind of cell. fg is the text colour, bg the background (none means the paper). */
const STYLE: Record<Kind, { fg: string; bg?: string; bold?: boolean }> = {
    t: { fg: INK },
    r: { fg: INK, bg: "#bfdbfe" },
    m: { fg: INK, bg: "#fde047" },
    ml: { fg: "#f8fafc", bg: "#1e293b", bold: true },
    mi: { fg: "#475569", bg: "#cbd5e1" },
    b: { fg: "#475569", bg: "#cbd5e1" },
    d: { fg: "#94a3b8" },
    e: { fg: INK, bg: "#e8eef6" },
};

type Run = { x: number; len: number; text: string; kind: Kind };
type Bg = { x: number; len: number; fill: string };

/** Cut one row into background rectangles and runs of visible text. Spaces are never drawn as text. */
export function rowRuns(row: Cell[]): { bgs: Bg[]; texts: Run[] } {
    const bgs: Bg[] = [];
    const texts: Run[] = [];
    let b: Bg | null = null;
    let t: Run | null = null;
    row.forEach((c, x) => {
        const bg = STYLE[c.k].bg;
        if (bg && b && b.fill === bg && b.x + b.len === x) b.len++;
        else if (bg) {
            b = { x, len: 1, fill: bg };
            bgs.push(b);
        } else b = null;
        const visible = c.ch !== " ";
        if (visible && t && t.kind === c.k && t.x + t.len === x) {
            t.len++;
            t.text += c.ch;
        } else if (visible) {
            t = { x, len: 1, text: c.ch, kind: c.k };
            texts.push(t);
        } else t = null;
    });
    return { bgs, texts };
}

/** The Emacs frame drawn as SVG so it scales to any width. Tap a character to move point there. */
export default function ScreenView({ frame, focused, onCell, label = "The Emacs screen" }: { frame: Frame; focused: boolean; onCell?: (col: number, row: number) => void; label?: string }) {
    return (
        <svg
            viewBox={`0 0 ${frame.cols * CW} ${frame.rows * CH}`}
            className="w-full select-none rounded-xl"
            role="img"
            aria-label={label}
            onPointerDown={(e) => {
                if (!onCell) return;
                const r = e.currentTarget.getBoundingClientRect();
                onCell(Math.floor(((e.clientX - r.left) / r.width) * frame.cols), Math.floor(((e.clientY - r.top) / r.height) * frame.rows));
            }}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
            fontSize={13}
        >
            <rect width={frame.cols * CW} height={frame.rows * CH} fill={PAPER} />
            {frame.cells.map((row, y) => {
                const { bgs, texts } = rowRuns(row);
                return (
                    <g key={y}>
                        {bgs.map((b, i) => (
                            <rect key={i} x={b.x * CW} y={y * CH} width={b.len * CW} height={CH} fill={b.fill} />
                        ))}
                        {texts.map((t, i) => (
                            <text key={i} x={t.x * CW} y={y * CH + 13} fill={STYLE[t.kind].fg} fontWeight={STYLE[t.kind].bold ? 700 : 400} textLength={t.len * CW} lengthAdjust="spacingAndGlyphs">
                                {t.text}
                            </text>
                        ))}
                    </g>
                );
            })}
            {frame.cursor && (
                <rect
                    x={frame.cursor.x * CW}
                    y={frame.cursor.y * CH}
                    width={CW}
                    height={CH}
                    fill={focused ? INK : "none"}
                    fillOpacity={focused ? 0.72 : 0}
                    stroke={INK}
                    strokeWidth={focused ? 0 : 1.5}
                />
            )}
        </svg>
    );
}
