// Draw the Emacs frame as a grid of cells: windows with their mode lines, dividers, and the echo area at the bottom.
import { COLS, ROWS, type Emacs, type Win } from "./engine";
import { lineCount, lineOf, posOfLine } from "./text";

/** t text, r region, m search match, ml mode line (selected window), mi mode line (other windows), b window divider, d truncation mark, e echo area */
export type Kind = "t" | "r" | "m" | "ml" | "mi" | "b" | "d" | "e";
export type Cell = { ch: string; k: Kind };
export type Frame = { cols: number; rows: number; cells: Cell[][]; cursor: { x: number; y: number } | null };

/** "All", "Top", "Bot" or a percentage: how much of the buffer is above the window. */
export function positionLabel(e: Emacs, w: Win, rows: number): string {
    const b = e.bufByName(w.buf)!;
    const total = lineCount(b.text);
    const atTop = w.top === 0;
    const atEnd = w.top + rows >= total;
    if (atTop && atEnd) return "All";
    if (atTop) return "Top";
    if (atEnd) return "Bot";
    return `${Math.floor((100 * posOfLine(b.text, w.top + 1)) / Math.max(1, b.text.length))}%`;
}

/** The mode line: -**-  notes.txt  All L3  (Text). ** means modified, %% read-only, -- unmodified. */
export function modeLineText(e: Emacs, w: Win, rows: number, width: number): string {
    const b = e.bufByName(w.buf)!;
    const flags = b.readOnly ? (b.mod ? "%*" : "%%") : b.mod ? "**" : "--";
    const mode = b.mode + (e.defining && w.id === e.sel ? " Def" : "");
    const s = `-${flags}-  ${b.name}  ${positionLabel(e, w, rows)} L${lineOf(b.text, w.pt)}  (${mode}) `;
    return s.length >= width ? s.slice(0, width) : s + "-".repeat(width - s.length);
}

export function renderFrame(e: Emacs): Frame {
    const cells: Cell[][] = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ({ ch: " ", k: "t" as Kind })));
    let cursor: Frame["cursor"] = null;
    const rects = e.rects();
    const reg = e.region;
    const is = e.isearchState;
    const qrm = e.qr?.cur ?? null;
    for (const [id, r] of rects) {
        const w = e.wins.get(id)!;
        const b = e.bufByName(w.buf)!;
        const rows = r.h - 1;
        const lines = b.text.split("\n");
        const selected = id === e.sel;
        for (let i = 0; i < rows; i++) {
            const li = w.top + i;
            if (li >= lines.length) break;
            const line = lines[li];
            const ls = posOfLine(b.text, li + 1);
            const clip = line.length > r.w;
            const shown = clip ? line.slice(0, r.w - 1) : line;
            for (let j = 0; j < shown.length; j++) {
                const pos = ls + j;
                let k: Kind = "t";
                if (selected && reg && pos >= reg[0] && pos < reg[1]) k = "r";
                if (selected && is && !is.failing && is.ms >= 0 && pos >= is.ms && pos < is.me) k = "m";
                if (selected && qrm && pos >= qrm.s && pos < qrm.e) k = "m";
                cells[r.y + i][r.x + j] = { ch: shown[j], k };
            }
            if (clip) cells[r.y + i][r.x + r.w - 1] = { ch: "$", k: "d" };
            else if (selected && reg && ls + line.length >= reg[0] && ls + line.length < reg[1] && line.length < r.w) cells[r.y + i][r.x + line.length].k = "r";
        }
        if (selected) {
            const line = lineOf(b.text, w.pt) - 1 - w.top;
            if (line >= 0 && line < rows) cursor = { x: r.x + Math.min(r.w - 1, w.pt - posOfLine(b.text, line + w.top + 1)), y: r.y + line };
        }
        const ml = modeLineText(e, w, rows, r.w);
        for (let j = 0; j < r.w; j++) cells[r.y + r.h - 1][r.x + j] = { ch: ml[j], k: selected ? "ml" : "mi" };
        if (r.x + r.w < COLS) for (let y = r.y; y < r.y + r.h; y++) cells[y][r.x + r.w] = { ch: "|", k: "b" };
    }
    const echo = e.echo();
    for (let j = 0; j < COLS; j++) cells[ROWS - 1][j] = { ch: echo.text[j] ?? " ", k: "e" };
    if (echo.cursor !== null && (e.mini || e.readChar)) cursor = { x: Math.min(COLS - 1, echo.cursor), y: ROWS - 1 };
    return { cols: COLS, rows: ROWS, cells, cursor };
}

export const frameLines = (f: Frame) => f.cells.map((row) => row.map((c) => c.ch).join(""));
