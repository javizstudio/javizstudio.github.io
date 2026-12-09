"use client";

import { COLORS, type Cell, type Screen } from "../../tmux-dojo/render";

export const CW = 8;
export const CH = 16;
const BORDER = "#64748b";

type Run = { x: number; len: number; text: string; fill: string };
type Bg = { x: number; len: number; fill: string };

const fgOf = (c: Cell) => (c.inv ? (c.bg ?? COLORS.bg) : (c.fg ?? COLORS.fg));
const bgOf = (c: Cell) => (c.inv ? (c.fg ?? COLORS.fg) : c.bg);

/** Cut one row into background rectangles and runs of visible text. Spaces are never drawn as text. */
export function rowRuns(row: Cell[]): { bgs: Bg[]; texts: Run[] } {
    const bgs: Bg[] = [];
    const texts: Run[] = [];
    let b: Bg | null = null;
    let t: Run | null = null;
    row.forEach((c, x) => {
        const bg = bgOf(c);
        if (bg && b && b.fill === bg && b.x + b.len === x) b.len++;
        else if (bg) {
            b = { x, len: 1, fill: bg };
            bgs.push(b);
        } else b = null;
        const visible = c.ch !== " " && !c.line;
        const fill = fgOf(c);
        if (visible && t && t.fill === fill && t.x + t.len === x) {
            t.len++;
            t.text += c.ch;
        } else if (visible) {
            t = { x, len: 1, text: c.ch, fill };
            texts.push(t);
        } else t = null;
    });
    return { bgs, texts };
}

/** The terminal, drawn as SVG so it scales to any width. Click a cell to click in tmux (when the mouse option is on). */
export default function ScreenView({ screen, focused, onCell, onWheel }: { screen: Screen; focused: boolean; onCell: (col: number, row: number) => void; onWheel: (up: boolean) => void }) {
    const lines: Record<string, string> = {};
    screen.cells.forEach((row, y) =>
        row.forEach((c, x) => {
            if (!c.line) return;
            const cx = x * CW + CW / 2;
            const cy = y * CH + CH / 2;
            const key = c.active ? "#22c55e" : BORDER;
            let d = lines[key] ?? "";
            if (c.line & 1) d += `M${cx} ${cy}V${y * CH}`;
            if (c.line & 4) d += `M${cx} ${cy}V${(y + 1) * CH}`;
            if (c.line & 2) d += `M${cx} ${cy}H${(x + 1) * CW}`;
            if (c.line & 8) d += `M${cx} ${cy}H${x * CW}`;
            lines[key] = d;
        }),
    );
    return (
        <svg
            viewBox={`0 0 ${screen.cols * CW} ${screen.rows * CH}`}
            className="w-full select-none rounded-xl"
            role="img"
            aria-label="The tmux screen"
            onPointerDown={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                onCell(Math.floor(((e.clientX - r.left) / r.width) * screen.cols), Math.floor(((e.clientY - r.top) / r.height) * screen.rows));
            }}
            onWheel={(e) => onWheel(e.deltaY < 0)}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
            fontSize={13}
        >
            <rect width={screen.cols * CW} height={screen.rows * CH} fill={COLORS.bg} />
            {screen.cells.map((row, y) => {
                const { bgs, texts } = rowRuns(row);
                return (
                    <g key={y}>
                        {bgs.map((b, i) => (
                            <rect key={i} x={b.x * CW} y={y * CH} width={b.len * CW} height={CH} fill={b.fill} />
                        ))}
                        {texts.map((t, i) => (
                            <text key={i} x={t.x * CW} y={y * CH + 12} fill={t.fill} textLength={t.len * CW} lengthAdjust="spacingAndGlyphs">
                                {t.text}
                            </text>
                        ))}
                    </g>
                );
            })}
            {Object.entries(lines).map(([color, d]) => (
                <path key={color} d={d} stroke={color} strokeWidth={1.5} fill="none" />
            ))}
            {screen.labels.map((l, i) => {
                const size = Math.min(l.h * CH * 0.8, l.w * CW * 0.9, 110);
                return (
                    <text key={i} x={(l.x + l.w / 2) * CW} y={(l.y + l.h / 2) * CH + size * 0.35} textAnchor="middle" fontSize={size} fontWeight={700} fill={l.active ? "#ef4444" : "#3b82f6"} opacity={0.9}>
                        {l.text}
                    </text>
                );
            })}
            {screen.cursor && <rect x={screen.cursor.x * CW} y={screen.cursor.y * CH} width={CW} height={CH} fill={COLORS.fg} opacity={focused ? 0.75 : 0.3} />}
        </svg>
    );
}
