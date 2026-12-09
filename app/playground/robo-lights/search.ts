// Brute-force helpers used by the tests to prove a level's 3-star target is reachable and cannot be beaten.
import { REP_MAX, REP_MIN, fitsSlots, interpret, laneSize, parseWorld, type Block, type BlockKind, type Dir, type Level, type Program } from "./engine";

const memo = new Map<string, Block[][]>();

function* generate(size: number, kinds: BlockKind[], repMax: number): Generator<Block[]> {
    if (size === 0) {
        yield [];
        return;
    }
    const plain = kinds.filter((k) => k !== "rep");
    for (const k of plain) for (const rest of sequences(size - 1, kinds, repMax)) yield [{ id: "", t: k } as Block, ...rest];
    if (kinds.includes("rep")) {
        for (let body = 1; body <= size - 1; body++) {
            for (let n = REP_MIN; n <= repMax; n++) {
                for (const b of sequences(body, plain, repMax)) {
                    for (const rest of sequences(size - 1 - body, kinds, repMax)) yield [{ id: "", t: "rep", n, body: b }, ...rest];
                }
            }
        }
    }
}

/**
 * Every block list of exactly `size` blocks (loop bodies counted) using the allowed kinds. Ids are empty.
 * Small sizes are kept in memory, big ones are made on the fly so the search does not run out of memory.
 */
export function sequences(size: number, kinds: BlockKind[], repMax = REP_MAX): Iterable<Block[]> {
    if (kinds.includes("rep") ? size > 5 : size > 7) return generate(size, kinds, repMax);
    const key = `${size}|${kinds.join(",")}|${repMax}`;
    let hit = memo.get(key);
    if (!hit) {
        hit = [...generate(size, kinds, repMax)];
        memo.set(key, hit);
    }
    return hit;
}

/** Looks for a program with exactly `total` blocks that solves the level inside its slots. Returns the first one found. */
export function findProgram(level: Level, total: number, repMax = REP_MAX): Program | null {
    const world = parseWorld(level);
    const usesP1 = level.allow.includes("p1") && level.slots.p1 > 0;
    for (let m = 0; m <= Math.min(total, level.slots.main); m++) {
        const p = total - m;
        if (p > 0 && !usesP1) continue;
        if (p > level.slots.p1) continue;
        for (const main of sequences(m, level.allow, repMax)) {
            if (p > 0 && !main.some((b) => b.t === "p1" || (b.t === "rep" && b.body.some((c) => c.t === "p1")))) continue;
            for (const lane of p > 0 ? sequences(p, level.allow.filter((k) => k !== "rep" && k !== "p1"), repMax) : [[]]) {
                const prog: Program = { main, p1: lane };
                if (laneSize(main) !== m) continue;
                if (interpret(level, prog, world).won && fitsSlots(level, prog)) return prog;
            }
        }
    }
    return null;
}

/** Smallest total block count that solves the level, searching up to `limit` blocks. null if none that small. */
export function minimalSize(level: Level, limit: number, repMax = REP_MAX): { size: number; program: Program } | null {
    for (let s = 1; s <= limit; s++) {
        const p = findProgram(level, s, repMax);
        if (p) return { size: s, program: p };
    }
    return null;
}

/**
 * Shortest list of plain actions (no loops, no P1) that wins, by breadth-first search over (x, y, direction, bulbs).
 * This is its own tiny simulator written from the rules, so it is independent of the interpreter.
 */
export function shortestActions(level: Level): string | null {
    const w = parseWorld(level);
    const nb = w.bulbs.length;
    const full = (1 << nb) - 1;
    const DX = [0, 1, 0, -1];
    const DY = [-1, 0, 1, 0];
    const h = (x: number, y: number) => (x < 0 || y < 0 || x >= w.w || y >= w.h ? 0 : w.height[y][x]);
    type S = { x: number; y: number; d: Dir; mask: number; path: string };
    const key = (s: S) => `${s.x},${s.y},${s.d},${s.mask}`;
    const seen = new Set<string>();
    let frontier: S[] = [{ x: level.start.x, y: level.start.y, d: level.start.dir, mask: 0, path: "" }];
    seen.add(key(frontier[0]));
    for (let depth = 0; depth < 40 && frontier.length; depth++) {
        const next: S[] = [];
        for (const s of frontier) {
            for (const a of level.allow) {
                if (a === "rep" || a === "p1") continue;
                let t: S | null = null;
                const code = { fwd: "F", left: "L", right: "R", jump: "J", light: "*" }[a];
                if (a === "left") t = { ...s, d: ((s.d + 3) % 4) as Dir, path: s.path + code };
                else if (a === "right") t = { ...s, d: ((s.d + 1) % 4) as Dir, path: s.path + code };
                else if (a === "fwd" || a === "jump") {
                    const nx = s.x + DX[s.d];
                    const ny = s.y + DY[s.d];
                    const from = h(s.x, s.y);
                    const to = h(nx, ny);
                    const ok = to > 0 && (a === "fwd" ? to === from : to === from + 1 || to < from);
                    if (ok) t = { ...s, x: nx, y: ny, path: s.path + code };
                } else {
                    const i = w.bulbAt.get(s.y * w.w + s.x);
                    t = i === undefined ? { ...s, path: s.path + code } : { ...s, mask: s.mask ^ (1 << i), path: s.path + code };
                }
                if (!t) continue;
                if (t.mask === full) return t.path;
                const k = key(t);
                if (!seen.has(k)) {
                    seen.add(k);
                    next.push(t);
                }
            }
        }
        frontier = next;
    }
    return null;
}
