// Draws what the tmux client would show: panes, borders, the status line, prompts, pane numbers and choose-tree.
// The result is a grid of cells that React paints as SVG, and that tests can read as plain text.

import { SCREEN, type Tmux } from "./engine";
import { childRects, rects, type Node, type Rect } from "./pane-tree";
import { contentRows } from "./shell";

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;

export type Cell = { ch: string; fg?: string; bg?: string; bold?: boolean; inv?: boolean; line?: number; active?: boolean };
export type Label = { x: number; y: number; w: number; h: number; text: string; active: boolean };
export type Screen = { cols: number; rows: number; cells: Cell[][]; labels: Label[]; cursor: { x: number; y: number } | null };

export const COLORS = { fg: "#e2e8f0", bg: "#0b1020", dim: "#64748b", green: "#22c55e", yellow: "#facc15", black: "#0f172a", red: "#ef4444", blue: "#3b82f6" };
const NAMED: Record<string, string> = { black: "#0f172a", red: "#ef4444", green: "#22c55e", yellow: "#facc15", blue: "#3b82f6", magenta: "#d946ef", cyan: "#06b6d4", white: "#f8fafc" };

/** The colours of the status line from the status-style option, such as "bg=blue,fg=white". */
export function statusColors(style: string): { bg: string; fg: string } {
    const out = { bg: NAMED.green, fg: NAMED.black };
    for (const part of style.split(/[,\s]+/)) {
        const m = /^(bg|fg)=(\w+)$/.exec(part);
        if (m && NAMED[m[2]]) out[m[1] as "bg" | "fg"] = NAMED[m[2]];
    }
    return out;
}

const blank = (): Cell => ({ ch: " " });

function put(sc: Screen, x: number, y: number, text: string, style: Partial<Cell> = {}) {
    for (let i = 0; i < text.length; i++) {
        const c = sc.cells[y]?.[x + i];
        if (c && x + i < sc.cols) Object.assign(c, { ch: text[i] }, style);
    }
}

function fill(sc: Screen, r: Rect, style: Partial<Cell>) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) Object.assign(sc.cells[y][x], { ch: " " }, style);
}

/** For every border cell, which of its four sides connect to another border cell. */
export function borderBits(root: Node, area: Rect): Map<string, number> {
    const bits = new Map<string, number>();
    const add = (x: number, y: number, b: number) => {
        if (x < 0 || y < 0 || x >= area.x + area.w || y >= area.y + area.h) return;
        bits.set(`${x},${y}`, (bits.get(`${x},${y}`) ?? 0) | b);
    };
    const walk = (n: Node, r: Rect) => {
        if (n.t === "leaf") return;
        const rs = childRects(n, r);
        for (let i = 0; i < rs.length - 1; i++) {
            if (n.dir === "h") {
                const x = rs[i].x + rs[i].w;
                for (let y = r.y; y < r.y + r.h; y++) add(x, y, N | S);
                add(x, r.y - 1, S);
                add(x, r.y + r.h, N);
            } else {
                const y = rs[i].y + rs[i].h;
                for (let x = r.x; x < r.x + r.w; x++) add(x, y, E | W);
                add(r.x - 1, y, E);
                add(r.x + r.w, y, W);
            }
        }
        n.kids.forEach((k, i) => walk(k, rs[i]));
    };
    walk(root, area);
    return bits;
}

export function lineChar(b: number): string {
    switch (b) {
        case N | S:
        case N:
        case S:
            return "│";
        case E | W:
        case E:
        case W:
            return "─";
        case N | E:
            return "└";
        case N | W:
            return "┘";
        case S | E:
            return "┌";
        case S | W:
            return "┐";
        case N | S | E:
            return "├";
        case N | S | W:
            return "┤";
        case E | W | S:
            return "┬";
        case E | W | N:
            return "┴";
        default:
            return "┼";
    }
}

export function renderScreen(t: Tmux): Screen {
    const sc: Screen = { cols: SCREEN.w, rows: SCREEN.h, cells: Array.from({ length: SCREEN.h }, () => Array.from({ length: SCREEN.w }, blank)), labels: [], cursor: null };
    const s = t.session;
    if (!s) {
        const rows = contentRows(t.outer, SCREEN.w).slice(-SCREEN.h);
        rows.forEach((r, y) => put(sc, 0, y, r.text));
        const y = rows.length - 1;
        sc.cursor = { x: Math.min(rows[y].text.length, SCREEN.w - 1), y };
        return sc;
    }
    const win = t.curWin(s)!;
    const area = t.area;
    const active = win.mru[0];
    const all = rects(win.root, area);
    const drawn: [number, Rect][] = win.zoomed !== null ? [[win.zoomed, area]] : [...all];

    for (const [id, r] of drawn) {
        const p = t.panes.get(id)!;
        if (p.copy) {
            const c = p.copy;
            for (let i = 0; i < r.h; i++) {
                const row = c.rows[c.top + i];
                if (row) put(sc, r.x, r.y + i, row.text.slice(0, r.w), { fg: COLORS.fg });
            }
            if (c.sel && id === active) {
                const a = c.sel.y < c.y || (c.sel.y === c.y && c.sel.x <= c.x) ? c.sel : { x: c.x, y: c.y };
                const b = a === c.sel ? { x: c.x, y: c.y } : c.sel;
                for (let y = a.y; y <= b.y; y++) {
                    const vy = y - c.top;
                    if (vy < 0 || vy >= r.h) continue;
                    const text = c.rows[y].text;
                    const from = y === a.y ? a.x : 0;
                    const to = y === b.y ? b.x : Math.max(0, text.length - 1);
                    for (let x = from; x <= to && x < r.w; x++) Object.assign(sc.cells[r.y + vy][r.x + x], { bg: COLORS.yellow, fg: COLORS.black });
                }
            }
            const bottomTop = Math.max(0, c.rows.length - c.h);
            const tag = `[${bottomTop - c.top}/${bottomTop}]`;
            put(sc, r.x + r.w - tag.length, r.y, tag, { bg: COLORS.yellow, fg: COLORS.black });
            if (id === active) {
                const cy = c.y - c.top;
                if (cy >= 0 && cy < r.h) sc.cursor = { x: r.x + Math.min(c.x, r.w - 1), y: r.y + cy };
            }
        } else {
            const rows = contentRows(p.shell, r.w);
            // A running program owns the screen from the top. A shell shows its newest lines.
            const shown = p.shell.prog ? rows.slice(0, r.h) : rows.slice(-r.h);
            shown.forEach((row, i) => put(sc, r.x, r.y + i, row.text));
            if (id === active && p.shell.prog === null) sc.cursor = { x: r.x + Math.min(shown[shown.length - 1].text.length, r.w - 1), y: r.y + shown.length - 1 };
        }
    }

    if (win.zoomed === null) {
        const bits = borderBits(win.root, area);
        const a = all.get(active);
        const isActiveEdge = (x: number, y: number) => !!a && ((x === a.x - 1 || x === a.x + a.w) && y >= a.y && y < a.y + a.h ? true : (y === a.y - 1 || y === a.y + a.h) && x >= a.x && x < a.x + a.w);
        bits.forEach((b, key) => {
            const [x, y] = key.split(",").map(Number);
            const c = sc.cells[y][x];
            c.line = b;
            c.ch = lineChar(b);
            c.active = isActiveEdge(x, y);
        });
    }

    const c = t.client;
    if (c.tree) {
        fill(sc, area, {});
        const items = t.treeItems(c.tree.mode);
        items.slice(0, area.h - 2).forEach((it, i) => put(sc, 0, i, `(${it.key}) ${it.text}`.slice(0, SCREEN.w), i === c.tree!.sel ? { inv: true } : {}));
        put(sc, 0, area.h - 1, "Up/Down moves, Enter chooses, q quits. A key in brackets jumps straight there.", { fg: COLORS.dim });
        sc.cursor = null;
    }
    if (c.panes && !c.tree) {
        for (const [id, r] of drawn) sc.labels.push({ x: r.x, y: r.y, w: r.w, h: r.h, text: String(t.paneLabel(win, id)), active: id === active });
    }

    if (t.opts.status !== "off") {
        const sty = statusColors(t.opts["status-style"]);
        const y = SCREEN.h - 1;
        const line = t.statusLine(s);
        for (let x = 0; x < SCREEN.w; x++) Object.assign(sc.cells[y][x], { ch: line[x] ?? " ", bg: sty.bg, fg: sty.fg });
        const note = c.prompt ? `${c.prompt.label}${c.prompt.text}` : c.confirm ? c.confirm.text : c.msg;
        if (note !== null) {
            for (let x = 0; x < SCREEN.w; x++) Object.assign(sc.cells[y][x], { ch: note[x] ?? " ", bg: COLORS.yellow, fg: COLORS.black });
            if (c.prompt) sc.cursor = { x: Math.min(note.length, SCREEN.w - 1), y };
            else if (c.confirm) sc.cursor = { x: Math.min(note.length, SCREEN.w - 1), y };
        }
    }
    return sc;
}

/** The screen as lines of text, borders as box-drawing characters. */
export function screenText(sc: Screen): string[] {
    return sc.cells.map((row) => row.map((c) => c.ch).join(""));
}
