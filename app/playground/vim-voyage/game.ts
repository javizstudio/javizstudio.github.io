// The game around the Vim engine: a level is a buffer, the commands the hero knows, scrolls that teach more,
// and goals checked by pure functions. Adventure maps use the buffer as a world, the cursor is the hero.
import { Vim, keysOf, type Pos } from "./engine";

export type Goal = { text: string; ok: (g: Game) => boolean };
export type Scroll = { teaches: string[]; note: string };

export type Level = {
    id: string;
    world: number;
    /** "map": a world of tiles. "trial": a buffer and a goal text. */
    kind: "map" | "trial";
    title: string;
    story: string;
    tip: string;
    /** the start buffer, one string per line */
    text: string[];
    start?: Pos;
    /** commands the hero knows at the start (see tokensOf in parse.ts) */
    allowed: string[];
    /** scrolls in the map (the "!" tiles), in reading order: each teaches more commands */
    scrolls?: Scroll[];
    /** characters the hero cannot stand on. Default "#^~" */
    blocked?: string;
    /** a blank space is a chasm (only words and signs can be stood on) */
    chasm?: boolean;
    /** trials: the text to make, and optionally where the cursor must end */
    target?: string[];
    cursorGoal?: Pos;
    goals: Goal[];
    /** one way to win, in Vim key notation, and the keystrokes an expert needs */
    solution: string;
    par: number;
    /** commands a map is about: it cannot be finished without them (checked by the tests) */
    about?: string[];
    /** words the solver may type while searching (insert text) */
    words?: string[];
    /** keys run before the player starts (not counted, not limited), to build a situation such as an undo history */
    setup?: string;
    /** show the registers panel (trials about registers) */
    showRegs?: boolean;
};

export type Game = {
    level: Level;
    vim: Vim;
    allowed: string[];
    gems: string[];
    keysGot: string[];
    scrollsGot: string[];
    /** keys pressed (every key counts, also in Insert mode) */
    keys: number;
    bumps: number;
    done: boolean;
    note: string;
    /** the keys pressed, for the replay */
    log: string[];
    /** how many exits (>) the map started with: typing a new one does not count */
    exitCount: number;
};

export type Ev = "step" | "bump" | "deny" | "gem" | "key" | "scroll" | "ok" | "break" | "win" | "edit";

export const DEFAULT_BLOCKED = "#^~";

export function isBlocked(level: Level, ch: string | undefined): boolean {
    if (ch === undefined) return false;
    if (ch === " " && level.chasm) return true;
    return (level.blocked ?? DEFAULT_BLOCKED).includes(ch);
}

export const charAt = (g: Game, p?: Pos) => {
    const pos = p ?? { row: g.vim.row, col: g.vim.col };
    return g.vim.lines[pos.row]?.[pos.col];
};

export function newGame(level: Level): Game {
    const vim = new Vim(level.text);
    if (level.start) {
        vim.row = level.start.row;
        vim.col = level.start.col;
        vim.want = vim.col;
    }
    if (level.setup) {
        vim.keys(level.setup);
        vim.keyCount = 0;
        vim.message = "";
    }
    const g: Game = { level, vim, allowed: level.allowed.slice(), gems: [], keysGot: [], scrollsGot: [], keys: 0, bumps: 0, done: false, note: "", log: [], exitCount: countChar(vim.lines, ">") };
    attachGate(g);
    return g;
}

export function attachGate(g: Game) {
    g.vim.gate = (tokens) => {
        for (const t of tokens) {
            if (!g.allowed.includes(t)) return missing(t);
        }
        return null;
    };
}

const NAMES: Record<string, string> = {
    w: "w (next word)",
    b: "b (back a word)",
    e: "e (end of word)",
    count: "a count (like 3w)",
    ".": ". (repeat)",
    reg: 'a register ("a)',
    reg_: 'the black hole register ("_)',
    visual: "Visual mode",
    marks: "marks",
    q: "q (record a macro)",
    "@": "@ (play a macro)",
    "/": "/ (search)",
    ":": ": (command line)",
};
const missing = (t: string) => `You have not learned ${NAMES[t] ?? t} yet.`;

export function cloneGame(g: Game): Game {
    const c: Game = { ...g, vim: g.vim.clone(), allowed: g.allowed.slice(), gems: g.gems.slice(), keysGot: g.keysGot.slice(), scrollsGot: g.scrollsGot.slice(), log: g.log.slice() };
    attachGate(c);
    return c;
}

/** Reading-order list of the scroll tiles in the start map. */
export function scrollIds(level: Level): string[] {
    const ids: string[] = [];
    level.text.forEach((line, r) => {
        for (let c = 0; c < line.length; c++) if (line[c] === "!") ids.push(`${r},${c}`);
    });
    return ids;
}

/** Press one key. Returns what happened, for sounds and animations. */
export function press(g: Game, k: string): Ev[] {
    const evs: Ev[] = [];
    if (g.done) return evs;
    const before = g.vim.clone();
    before.gate = undefined;
    const textBefore = g.vim.text();
    const p0 = { row: g.vim.row, col: g.vim.col };
    const modeBefore = g.vim.mode;
    const doneBefore = g.level.goals.filter((x) => x.ok(g)).length;
    const rocksBefore = countChar(g.vim.lines, "O");
    g.keys++;
    g.log.push(k);
    g.vim.key(k);
    if (g.vim.denied) {
        g.note = g.vim.message;
        evs.push("deny");
        return evs;
    }
    const v = g.vim;
    const idle = v.mode === "normal" && v.pending.length === 0;
    if (idle && g.level.kind === "map") {
        const changed = v.text() !== textBefore;
        if (!changed && (isBlocked(g.level, charAt(g)) || walkBlocked(g))) {
            // the hero cannot stand there: the move does not happen
            before.gate = v.gate;
            before.pending = [];
            g.vim = before;
            attachGate(g);
            g.bumps++;
            evs.push("bump");
            return evs;
        }
    }
    if (v.failed) {
        evs.push("bump");
        g.bumps++;
    } else if (g.vim.row !== p0.row || g.vim.col !== p0.col) evs.push("step");
    if (g.level.kind === "map" && idle) collect(g, evs);
    if (v.text() !== textBefore && modeBefore !== "insert") evs.push("edit");
    if (countChar(v.lines, "O") < rocksBefore) evs.push("break");
    const doneAfter = g.level.goals.filter((x) => x.ok(g)).length;
    if (doneAfter > doneBefore && doneAfter < g.level.goals.length) evs.push("ok");
    if (g.level.goals.every((x) => x.ok(g)) && v.mode !== "insert" && v.mode !== "replace" && v.mode !== "confirm" && v.pending.length === 0) {
        g.done = true;
        evs.push("win");
    }
    return evs;
}

/** h, j, k and l with a count walk tile by tile, so a wall or a river in between stops the hero. */
function walkBlocked(g: Game): boolean {
    const m = g.vim.lastMove;
    if (!m || !["h", "j", "k", "l"].includes(m.key)) return false;
    const lines = g.vim.lines;
    if (m.key === "h" || m.key === "l") {
        const step = m.to.col > m.from.col ? 1 : -1;
        for (let c = m.from.col + step; c !== m.to.col; c += step) if (isBlocked(g.level, lines[m.to.row][c])) return true;
    } else {
        const step = m.to.row > m.from.row ? 1 : -1;
        for (let r = m.from.row + step; r !== m.to.row; r += step) if (isBlocked(g.level, lines[r]?.[m.to.col])) return true;
    }
    return false;
}

function countChar(lines: string[], ch: string) {
    let n = 0;
    for (const l of lines) for (const c of l) if (c === ch) n++;
    return n;
}

function collect(g: Game, evs: Ev[]) {
    const v = g.vim;
    const ch = charAt(g);
    const id = `${v.row},${v.col}`;
    if (ch === "*" && !g.gems.includes(id)) {
        g.gems.push(id);
        evs.push("gem");
    } else if (ch === "+" && !g.keysGot.includes(id)) {
        g.keysGot.push(id);
        evs.push("key");
    } else if (ch === "!" && !g.scrollsGot.includes(id)) {
        g.scrollsGot.push(id);
        const idx = scrollIds(g.level).indexOf(id);
        const s = idx >= 0 ? g.level.scrolls?.[idx] : undefined;
        if (s) {
            for (const t of s.teaches) if (!g.allowed.includes(t)) g.allowed.push(t);
            g.note = s.note;
        }
        evs.push("scroll");
    }
}

/** 3 stars at or under par, 2 up to double, otherwise 1. */
export function starsFor(level: Level, keys: number): number {
    if (keys <= level.par) return 3;
    if (keys <= level.par * 2) return 2;
    return 1;
}

/** Play a whole key string on a fresh game. */
export function play(level: Level, keys: string | string[]): Game {
    const g = newGame(level);
    for (const k of typeof keys === "string" ? keysOf(keys) : keys) press(g, k);
    return g;
}

// ---------- goal helpers used by the level data ----------
export const atExit = (): Goal => ({ text: "Stand on the exit >", ok: (g) => charAt(g) === ">" && g.vim.mode === "normal" && countChar(g.vim.lines, ">") === g.exitCount });
export const gemsGoal = (n: number): Goal => ({ text: `Collect ${n} gem${n === 1 ? "" : "s"}`, ok: (g) => g.gems.length >= n });
export const keyGoal = (): Goal => ({ text: "Pick up the key", ok: (g) => g.keysGot.length >= 1 });
export const noChar = (ch: string, text: string): Goal => ({ text, ok: (g) => !g.vim.lines.some((l) => l.includes(ch)) });
export const textGoal = (target: string[]): Goal => ({ text: "Make the text match the goal", ok: (g) => g.vim.lines.length === target.length && g.vim.lines.every((l, i) => l === target[i]) });
export const cursorGoal = (row: number, col: number): Goal => ({ text: "Put the cursor on the marked spot", ok: (g) => g.vim.row === row && g.vim.col === col && g.vim.mode === "normal" });
export const lineHas = (row: number, re: RegExp, text: string): Goal => ({ text, ok: (g) => re.test(g.vim.lines[row] ?? "") });
