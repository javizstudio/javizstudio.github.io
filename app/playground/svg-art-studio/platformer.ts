// A small platformer made only from the player's own assets. Pure TypeScript: no canvas here, so it can be tested.
// Physics runs at a fixed step (DT). Units are pixels. y grows downward, like SVG.

export const TILE = 16;
export const VIEW_W = 240; // 15 tiles
export const VIEW_H = 160; // 10 tiles
export const DT = 1 / 60;
export const GRAVITY = 1000; // px/s²
export const JUMP_V = 320; // px/s, upward
export const MAX_FALL = 480;
export const RUN = 90; // px/s
export const STOMP_V = 220;
export const ENEMY_SPEED = 30;
export const PW = 10; // player hitbox
export const PH = 22;
export const ENEMY_W = 20;
export const ENEMY_H = 16;
export const FLAG_W = 16;
export const FLAG_H = 32;
export const START_LIVES = 3;
export const INVULN = 1.5; // seconds

type Spec = { cols: number; gaps: Array<[number, number]>; plats: Array<[number, number, number]>; coins: Array<[number, number]>; enemies: Array<[number, number]>; flag: number };

/** Draws a level as rows of text. Ground fills the two bottom rows, except for the gaps (col, width). Platforms are (col, row, length). */
function build(s: Spec): string[] {
    const rows = Array.from({ length: 10 }, () => Array<string>(s.cols).fill("."));
    for (let c = 0; c < s.cols; c++) if (!s.gaps.some(([g, w]) => c >= g && c < g + w)) rows[8][c] = rows[9][c] = "#";
    for (const [c, r, n] of s.plats) for (let i = 0; i < n; i++) rows[r][c + i] = "=";
    for (const [c, r] of s.coins) rows[r][c] = "c";
    for (const [c, r] of s.enemies) rows[r][c] = "e";
    rows[7][1] = "p";
    rows[7][s.flag] = "F";
    return rows.map((r) => r.join(""));
}

/** '#' ground, '=' platform, 'c' coin, 'e' enemy, 'p' start, 'F' flag (standing on the row given), '.' air */
export const LEVELS: string[][] = [
    build({ cols: 40, gaps: [[14, 3], [27, 3]], plats: [[9, 6, 4], [22, 6, 4], [33, 6, 3]], coins: [[10, 5], [11, 5], [23, 5], [24, 5], [6, 7], [34, 5]], enemies: [[19, 7], [31, 7]], flag: 37 }),
    build({ cols: 44, gaps: [[10, 3], [21, 2], [30, 3]], plats: [[13, 6, 3], [17, 5, 3], [24, 6, 3], [34, 6, 4], [38, 5, 3]], coins: [[14, 5], [18, 4], [19, 4], [25, 5], [35, 5], [39, 4]], enemies: [[16, 7], [27, 7], [36, 7]], flag: 42 }),
    build({ cols: 48, gaps: [[8, 3], [16, 3], [24, 3], [32, 3], [40, 2]], plats: [[8, 6, 3], [16, 6, 3], [24, 6, 3], [33, 6, 2], [41, 6, 2]], coins: [[9, 5], [17, 5], [25, 5], [33, 5], [41, 5], [28, 7]], enemies: [[12, 7], [20, 7], [29, 7], [36, 7]], flag: 46 }),
];

export type Input = { left: boolean; right: boolean; jump: boolean };
export type Enemy = { x: number; y: number; dir: 1 | -1; alive: boolean };
export type Coin = { x: number; y: number; taken: boolean };
export type Status = "play" | "clear" | "over";

export type Game = {
    level: number;
    map: string[];
    cols: number;
    rows: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    onGround: boolean;
    facing: 1 | -1;
    coins: Coin[];
    enemies: Enemy[];
    flag: { x: number; y: number };
    start: { x: number; y: number };
    lives: number;
    score: number;
    invuln: number;
    time: number;
    walk: number;
    status: Status;
    /** Things that happened this step, for sounds and effects */
    events: string[];
};

/** Pads every row to the widest one with its last character */
export function parseLevel(rows: string[]): string[] {
    const w = Math.max(...rows.map((r) => r.length));
    return rows.map((r) => r.padEnd(w, r[r.length - 1] ?? "."));
}

export function loadLevel(index: number, lives = START_LIVES, score = 0, custom?: string[]): Game {
    const map = parseLevel(custom ?? LEVELS[index]);
    const rows = map.length, cols = map[0].length;
    const coins: Coin[] = [], enemies: Enemy[] = [];
    let start = { x: TILE, y: 0 };
    let flag = { x: 0, y: 0 };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const ch = map[r][c];
        if (ch === "c") coins.push({ x: c * TILE + TILE / 2, y: r * TILE + TILE / 2, taken: false });
        else if (ch === "e") enemies.push({ x: c * TILE + (TILE - ENEMY_W) / 2, y: (r + 1) * TILE - ENEMY_H, dir: -1, alive: true });
        else if (ch === "p") start = { x: c * TILE + (TILE - PW) / 2, y: (r + 1) * TILE - PH };
        else if (ch === "F") flag = { x: c * TILE, y: (r + 1) * TILE - FLAG_H };
    }
    return {
        level: index, map, cols, rows, x: start.x, y: start.y, vx: 0, vy: 0, onGround: false, facing: 1, coins, enemies, flag, start,
        lives, score, invuln: 0, time: 0, walk: 0, status: "play", events: [],
    };
}

export function solidAt(g: Pick<Game, "map" | "cols" | "rows">, col: number, row: number): boolean {
    if (col < 0 || col >= g.cols) return true; // the sides of the level are walls
    if (row < 0 || row >= g.rows) return false; // open above and below
    const ch = g.map[row][col];
    return ch === "#" || ch === "=";
}

export function overlapsSolid(g: Pick<Game, "map" | "cols" | "rows">, x: number, y: number, w: number, h: number): boolean {
    const c0 = Math.floor(x / TILE), c1 = Math.floor((x + w - 1e-9) / TILE);
    const r0 = Math.floor(y / TILE), r1 = Math.floor((y + h - 1e-9) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (solidAt(g, c, r)) return true;
    return false;
}

const hit = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) => ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

function hurt(g: Game, awayFrom: number) {
    if (g.invuln > 0) return;
    g.lives -= 1;
    g.events.push("hurt");
    if (g.lives <= 0) {
        g.status = "over";
        return;
    }
    g.invuln = INVULN;
    g.vy = -200;
    g.vx = g.x + PW / 2 < awayFrom ? -80 : 80;
}

/** Advance the game by one fixed step (DT seconds) */
export function step(g: Game, input: Input): void {
    g.events = [];
    if (g.status !== "play") return;
    g.time += DT;
    if (g.invuln > 0) g.invuln = Math.max(0, g.invuln - DT);

    // run
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (g.invuln > INVULN - 0.25 && g.vx !== 0 && dir === 0) {
        // short knock-back after a hit: keep the push
    } else {
        g.vx = dir * RUN;
    }
    if (dir !== 0) g.facing = dir as 1 | -1;
    if (input.jump && g.onGround) {
        g.vy = -JUMP_V;
        g.onGround = false;
        g.events.push("jump");
    }
    g.vy = Math.min(g.vy + GRAVITY * DT, MAX_FALL);

    // move x
    let nx = g.x + g.vx * DT;
    if (overlapsSolid(g, nx, g.y, PW, PH)) {
        nx = g.vx > 0 ? Math.floor((nx + PW) / TILE) * TILE - PW : (Math.floor(nx / TILE) + 1) * TILE;
        g.vx = 0;
    }
    g.x = nx;

    // move y
    let ny = g.y + g.vy * DT;
    g.onGround = false;
    if (overlapsSolid(g, g.x, ny, PW, PH)) {
        if (g.vy > 0) {
            ny = Math.floor((ny + PH) / TILE) * TILE - PH;
            g.onGround = true;
        } else ny = (Math.floor(ny / TILE) + 1) * TILE;
        g.vy = 0;
    }
    const prevBottom = g.y + PH;
    g.y = ny;
    if (g.onGround && dir !== 0) g.walk += DT;
    else if (!g.onGround) g.walk += DT;
    else g.walk = 0;

    // coins
    for (const c of g.coins) {
        if (!c.taken && hit(g.x, g.y, PW, PH, c.x - 5, c.y - 5, 10, 10)) {
            c.taken = true;
            g.score += 10;
            g.events.push("coin");
        }
    }

    // enemies patrol, then meet the player
    for (const e of g.enemies) {
        if (!e.alive) continue;
        const nex = e.x + e.dir * ENEMY_SPEED * DT;
        const frontX = e.dir > 0 ? nex + ENEMY_W : nex;
        const midY = e.y + ENEMY_H / 2;
        const wall = solidAt(g, Math.floor(frontX / TILE), Math.floor(midY / TILE));
        const floor = solidAt(g, Math.floor(frontX / TILE), Math.floor((e.y + ENEMY_H + 1) / TILE));
        if (wall || !floor) e.dir = (e.dir * -1) as 1 | -1;
        else e.x = nex;
        if (hit(g.x, g.y, PW, PH, e.x, e.y, ENEMY_W, ENEMY_H)) {
            if (g.vy > 0 && prevBottom <= e.y + 8) {
                e.alive = false;
                g.vy = -STOMP_V;
                g.score += 100;
                g.events.push("stomp");
            } else hurt(g, e.x + ENEMY_W / 2);
        }
    }

    // a fall into a pit
    if (g.y > g.rows * TILE + 40) {
        g.lives -= 1;
        g.events.push("fall");
        if (g.lives <= 0) g.status = "over";
        else {
            g.x = g.start.x;
            g.y = g.start.y;
            g.vx = g.vy = 0;
            g.invuln = 1;
        }
    }

    // the flag
    if (g.status === "play" && hit(g.x, g.y, PW, PH, g.flag.x + 4, g.flag.y, FLAG_W - 8, FLAG_H)) {
        g.status = "clear";
        g.score += 50;
        g.events.push("clear");
    }
}

/** Which frame of the player sheet to draw: 0 is idle, 1 to 4 walk */
export function playerFrame(g: Game): number {
    if (!g.onGround) return 2;
    if (Math.abs(g.vx) < 1) return 0;
    return 1 + (Math.floor(g.walk * 8) % 4);
}

export function camera(g: Game): number {
    return Math.max(0, Math.min(g.cols * TILE - VIEW_W, g.x + PW / 2 - VIEW_W / 2));
}

/** Runs many fixed steps for a real frame time. Returns the leftover time. Long frames are capped. */
export function advance(g: Game, input: Input, leftover: number, frameSeconds: number): number {
    let acc = leftover + Math.min(frameSeconds, 0.1);
    while (acc >= DT) {
        step(g, input);
        acc -= DT;
    }
    return acc;
}
