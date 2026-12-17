// Robo Lights engine: a grid of tiles with heights, a robot, a program made of blocks, and an interpreter.
// No React in here, so it can be tested with `npx tsx`.
//
// Rules (also shown to the player as icons):
// - Directions: 0 = north (up the grid), 1 = east, 2 = south, 3 = west. Turning right adds 1.
// - Forward: walks one tile. The next tile must exist and be at the SAME height. Otherwise the robot bumps and the run stops.
// - Jump: hops one tile forward. The next tile must be exactly one level UP, or any number of levels DOWN.
//   A jump onto the same height, a step that is too high, or an empty spot is a bump.
// - Light: toggles the bulb under the robot. On a tile without a bulb nothing happens.
// - Repeat N: runs its blocks N times. Repeat blocks cannot hold other repeat blocks.
// - P1: runs the blocks of the P1 lane. P1 may call P1, so there is a safety limit.
// - The run stops as soon as every bulb is on (win), on a bump, or at the step limit.

export type Dir = 0 | 1 | 2 | 3;
export type ActionKind = "fwd" | "left" | "right" | "jump" | "light";
export type BlockKind = ActionKind | "rep" | "p1";

export type Block = { id: string; t: ActionKind | "p1" } | { id: string; t: "rep"; n: number; body: Block[] };
export type Program = { main: Block[]; p1: Block[] };

export const STEP_LIMIT = 200;
export const VISIT_LIMIT = 4000;
export const CALL_DEPTH_LIMIT = 250;
export const REP_MIN = 2;
export const REP_MAX = 9;

export const DIR_NAMES = ["north", "east", "south", "west"] as const;
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

export type Level = {
    id: number;
    world: number;
    name: string;
    /** Rows of characters. "." = no tile. 1-5 = a tile of that height. a-e = a tile of height 1-5 with a bulb. */
    tiles: string[];
    start: { x: number; y: number; dir: Dir };
    allow: BlockKind[];
    slots: { main: number; p1: number };
    /** Fewest blocks (all lanes together, loop bodies counted) that solve the level inside the slot limits. */
    par: number;
    /** A solution written in the compact text form of parseLane. */
    solution: { main: string; p1: string };
    /** "Fix the bug" levels start with this program, which has one wrong block. */
    given?: { main: string; p1: string };
};

export type Robot = { x: number; y: number; dir: Dir };

export type World = {
    w: number;
    h: number;
    height: number[][]; // [y][x], 0 = no tile
    bulbs: { x: number; y: number }[];
    bulbAt: Map<number, number>; // y * w + x -> bulb index
};

export function parseWorld(level: Pick<Level, "tiles">): World {
    const h = level.tiles.length;
    const w = Math.max(...level.tiles.map((r) => r.length));
    const height: number[][] = [];
    const bulbs: { x: number; y: number }[] = [];
    const bulbAt = new Map<number, number>();
    for (let y = 0; y < h; y++) {
        const row: number[] = [];
        for (let x = 0; x < w; x++) {
            const ch = level.tiles[y][x] ?? ".";
            if (ch >= "1" && ch <= "5") row.push(Number(ch));
            else if (ch >= "a" && ch <= "e") {
                row.push(ch.charCodeAt(0) - 96);
                bulbAt.set(y * w + x, bulbs.length);
                bulbs.push({ x, y });
            } else row.push(0);
        }
        height.push(row);
    }
    return { w, h, height, bulbs, bulbAt };
}

export type StepKind = ActionKind | "bump";
export type BumpWhy = "edge" | "step";

export type Step = {
    kind: StepKind;
    /** Ids of the blocks that are running now, outermost first (a repeat, then a P1 call, then the block itself). */
    active: string[];
    robot: Robot;
    /** The tile height the robot stands on after this step. */
    level: number;
    bulbs: boolean[];
    /** Number of bulbs that are on after this step. */
    lit: number;
    /** For a light step: did it switch a bulb, and which way? */
    toggled?: "on" | "off" | "none";
    why?: BumpWhy;
    /** For bumps: the direction the robot tried to go. */
    toward?: Dir;
};

export type RunStatus = "won" | "bump" | "limit" | "done";
export type RunResult = { steps: Step[]; status: RunStatus; won: boolean; lit: number; total: number };

export function startRobot(level: Pick<Level, "start">): Robot {
    return { ...level.start };
}

/** Ids are optional for the search code; they are only used to highlight blocks while running. */
export function interpret(level: Pick<Level, "tiles" | "start">, program: Program, world: World = parseWorld(level)): RunResult {
    const bulbs: boolean[] = world.bulbs.map(() => false);
    let lit = 0;
    const r: Robot = { ...level.start };
    const steps: Step[] = [];
    let visits = 0;
    let status: RunStatus | null = null;
    const total = world.bulbs.length;

    const heightAt = (x: number, y: number) => (x < 0 || y < 0 || x >= world.w || y >= world.h ? 0 : world.height[y][x]);

    const emit = (kind: StepKind, active: string[], extra: Partial<Step> = {}) => {
        steps.push({ kind, active: [...active], robot: { ...r }, level: heightAt(r.x, r.y), bulbs: [...bulbs], lit, ...extra });
    };

    const move = (jump: boolean, active: string[]) => {
        const nx = r.x + DX[r.dir];
        const ny = r.y + DY[r.dir];
        const here = heightAt(r.x, r.y);
        const there = heightAt(nx, ny);
        if (there === 0) return emit("bump", active, { why: "edge", toward: r.dir }), (status = "bump");
        const ok = jump ? there === here + 1 || there < here : there === here;
        if (!ok) return emit("bump", active, { why: "step", toward: r.dir }), (status = "bump");
        r.x = nx;
        r.y = ny;
        emit(jump ? "jump" : "fwd", active);
        return null;
    };

    const act = (b: Block, active: string[]) => {
        if (steps.length >= STEP_LIMIT) {
            status = "limit";
            return;
        }
        const a = [...active, b.id];
        switch (b.t) {
            case "fwd":
                move(false, a);
                break;
            case "jump":
                move(true, a);
                break;
            case "left":
                r.dir = ((r.dir + 3) % 4) as Dir;
                emit("left", a);
                break;
            case "right":
                r.dir = ((r.dir + 1) % 4) as Dir;
                emit("right", a);
                break;
            case "light": {
                const i = world.bulbAt.get(r.y * world.w + r.x);
                let toggled: "on" | "off" | "none" = "none";
                if (i !== undefined) {
                    bulbs[i] = !bulbs[i];
                    lit += bulbs[i] ? 1 : -1;
                    toggled = bulbs[i] ? "on" : "off";
                }
                emit("light", a, { toggled });
                if (total > 0 && lit === total) status = "won";
                break;
            }
            default:
                break;
        }
    };

    const runList = (list: Block[], active: string[], depth: number) => {
        for (const b of list) {
            if (status) return;
            if (++visits > VISIT_LIMIT || depth > CALL_DEPTH_LIMIT) {
                status = "limit";
                return;
            }
            if (b.t === "rep") {
                for (let i = 0; i < b.n && !status; i++) runList(b.body, [...active, b.id], depth);
            } else if (b.t === "p1") {
                runList(program.p1, [...active, b.id], depth + 1);
            } else act(b, active);
        }
    };

    runList(program.main, [], 0);
    const st: RunStatus = status ?? (total > 0 && lit === total ? "won" : "done");
    return { steps, status: st, won: st === "won", lit, total };
}

export function solves(level: Pick<Level, "tiles" | "start">, program: Program): boolean {
    return interpret(level, program).won;
}

// ---------- program text form ----------
// "F" forward, "L" left, "R" right, "J" jump, "*" light, "P" call P1, "3[F *]" repeat 3 times.

const CODE: Record<string, Block["t"]> = { F: "fwd", L: "left", R: "right", J: "jump", "*": "light", P: "p1" };
const LETTER: Record<string, string> = { fwd: "F", left: "L", right: "R", jump: "J", light: "*", p1: "P" };

export function parseLane(text: string, idPrefix = "b"): Block[] {
    let n = 0;
    const id = () => `${idPrefix}${n++}`;
    const parseList = (s: string): Block[] => {
        const out: Block[] = [];
        let i = 0;
        while (i < s.length) {
            const ch = s[i];
            if (ch === " ") {
                i++;
                continue;
            }
            if (ch >= "0" && ch <= "9") {
                let j = i;
                while (s[j] >= "0" && s[j] <= "9") j++;
                if (s[j] !== "[") throw new Error(`bad program text: ${text}`);
                let depth = 1;
                let k = j + 1;
                while (k < s.length && depth) {
                    if (s[k] === "[") depth++;
                    else if (s[k] === "]") depth--;
                    k++;
                }
                const body = parseList(s.slice(j + 1, k - 1));
                out.push({ id: id(), t: "rep", n: Number(s.slice(i, j)), body });
                i = k;
                continue;
            }
            const t = CODE[ch];
            if (!t) throw new Error(`bad block "${ch}" in: ${text}`);
            out.push({ id: id(), t } as Block);
            i++;
        }
        return out;
    };
    return parseList(text);
}

export function laneText(list: Block[]): string {
    return list.map((b) => (b.t === "rep" ? `${b.n}[${laneText(b.body)}]` : LETTER[b.t])).join(" ");
}

export function parseProgram(p: { main: string; p1: string }): Program {
    return { main: parseLane(p.main, "m"), p1: parseLane(p.p1, "p") };
}

/** Blocks in a lane, counting a repeat block and everything inside it. */
export function laneSize(list: Block[]): number {
    let n = 0;
    for (const b of list) n += b.t === "rep" ? 1 + laneSize(b.body) : 1;
    return n;
}

export function programSize(p: Program): number {
    return laneSize(p.main) + laneSize(p.p1);
}

export function fitsSlots(level: Pick<Level, "slots" | "allow">, p: Program): boolean {
    if (laneSize(p.main) > level.slots.main || laneSize(p.p1) > level.slots.p1) return false;
    const ok = (list: Block[], inRep: boolean): boolean =>
        list.every((b) => level.allow.includes(b.t) && (b.t !== "rep" || (!inRep && b.n >= REP_MIN && b.n <= REP_MAX && ok(b.body, true))));
    // The P1 lane cannot call P1 (the game does not allow it). The interpreter still survives it, see STEP_LIMIT.
    return ok(p.main, false) && ok(p.p1, false) && !p.p1.some((b) => b.t === "p1" || (b.t === "rep" && b.body.some((c) => c.t === "p1")));
}

/** 3 stars at or under the target, 2 stars up to 2 blocks over, otherwise 1. */
export function starsFor(size: number, par: number): 1 | 2 | 3 {
    return size <= par ? 3 : size <= par + 2 ? 2 : 1;
}

export function startProgram(level: Level): Program {
    return level.given ? parseProgram(level.given) : { main: [], p1: [] };
}
