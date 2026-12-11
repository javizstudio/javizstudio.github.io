// Mazes. A "perfect" maze (made with the recursive backtracker) is a spanning tree of the grid:
// exactly cells - 1 passages and one path between any two cells.
// The key-and-door variant puts a door on the path to the exit and a key in the part you can reach first.

import { makeRng, pick, shuffle } from "./rng";

export type Maze = {
    w: number;
    h: number;
    /** right[i]: open passage between cell i and cell i + 1 */
    right: boolean[];
    /** down[i]: open passage between cell i and cell i + w */
    down: boolean[];
    start: number;
    exit: number;
    door?: { a: number; b: number };
    key?: number;
};

export function isOpen(m: Maze, a: number, b: number): boolean {
    if (b < a) [a, b] = [b, a];
    if (b === a + 1 && Math.floor(a / m.w) === Math.floor(b / m.w)) return m.right[a];
    if (b === a + m.w) return m.down[a];
    return false;
}

export function neighbours(m: Maze, i: number): number[] {
    const out: number[] = [];
    const c = i % m.w;
    if (c > 0 && m.right[i - 1]) out.push(i - 1);
    if (c < m.w - 1 && m.right[i]) out.push(i + 1);
    if (i >= m.w && m.down[i - m.w]) out.push(i - m.w);
    if (i < m.w * (m.h - 1) && m.down[i]) out.push(i + m.w);
    return out;
}

export const isDoorEdge = (m: Maze, a: number, b: number) =>
    !!m.door && ((m.door.a === a && m.door.b === b) || (m.door.a === b && m.door.b === a));

/** Can you step from a to b? (They must be joined, and the door needs the key.) */
export function canStep(m: Maze, a: number, b: number, hasKey: boolean): boolean {
    return isOpen(m, a, b) && (hasKey || !isDoorEdge(m, a, b));
}

export const passageCount = (m: Maze) => m.right.filter(Boolean).length + m.down.filter(Boolean).length;

/** Cells reachable from `from` ignoring the door and the key. */
export function reachable(m: Maze, from: number, blockDoor = false): Set<number> {
    const seen = new Set<number>([from]);
    const queue = [from];
    while (queue.length) {
        const cur = queue.shift() as number;
        for (const n of neighbours(m, cur)) {
            if (seen.has(n) || (blockDoor && isDoorEdge(m, cur, n))) continue;
            seen.add(n);
            queue.push(n);
        }
    }
    return seen;
}

/** The one path between two cells of the tree (door ignored). */
export function treePath(m: Maze, from: number, to: number): number[] {
    const prev = new Map<number, number>([[from, -1]]);
    const queue = [from];
    while (queue.length && !prev.has(to)) {
        const cur = queue.shift() as number;
        for (const n of neighbours(m, cur)) if (!prev.has(n)) { prev.set(n, cur); queue.push(n); }
    }
    const path: number[] = [];
    for (let c = to; c !== -1; c = prev.get(c) as number) path.push(c);
    return path.reverse();
}

export function makeMaze(w: number, h: number, seed: number, keyDoor = false): Maze {
    if (!keyDoor) return build(w, h, seed, false) as Maze;
    // a few mazes have no good place for the key: try the next seed
    for (let attempt = 0; attempt < 60; attempt++) {
        const m = build(w, h, seed + attempt * 1000003, true);
        if (m) return m;
    }
    throw new Error("could not place a key");
}

function build(w: number, h: number, seed: number, keyDoor: boolean): Maze | null {
    const rng = makeRng(seed);
    const m: Maze = { w, h, right: new Array(w * h).fill(false), down: new Array(w * h).fill(false), start: 0, exit: w * h - 1 };
    const seen = new Array(w * h).fill(false);
    const stack = [0];
    seen[0] = true;
    while (stack.length) {
        const cur = stack[stack.length - 1];
        const c = cur % w;
        const options: number[] = [];
        if (c > 0 && !seen[cur - 1]) options.push(cur - 1);
        if (c < w - 1 && !seen[cur + 1]) options.push(cur + 1);
        if (cur >= w && !seen[cur - w]) options.push(cur - w);
        if (cur < w * (h - 1) && !seen[cur + w]) options.push(cur + w);
        if (!options.length) {
            stack.pop();
            continue;
        }
        const next = pick(rng, options);
        if (next === cur + 1) m.right[cur] = true;
        else if (next === cur - 1) m.right[next] = true;
        else if (next === cur + w) m.down[cur] = true;
        else m.down[next] = true;
        seen[next] = true;
        stack.push(next);
    }
    if (!keyDoor) return m;

    const path = treePath(m, m.start, m.exit);
    const onPath = new Set(path);
    const lo = Math.max(1, Math.floor(path.length * 0.35));
    const hi = Math.max(lo, Math.min(path.length - 2, Math.floor(path.length * 0.7)));
    const ks: number[] = [];
    for (let k = lo; k <= hi; k++) ks.push(k);
    for (const minDist of [3, 2, 1]) {
        for (const k of shuffle(rng, ks)) {
            const withDoor: Maze = { ...m, door: { a: path[k], b: path[k + 1] } };
            const side = reachable(withDoor, m.start, true);
            const dist = new Map<number, number>([[m.start, 0]]);
            const queue = [m.start];
            while (queue.length) {
                const cur = queue.shift() as number;
                for (const n of neighbours(withDoor, cur)) if (side.has(n) && !dist.has(n)) { dist.set(n, (dist.get(cur) as number) + 1); queue.push(n); }
            }
            const far = [...side].filter((c) => !onPath.has(c) && (dist.get(c) as number) >= minDist);
            if (far.length) {
                const maxD = Math.max(...far.map((c) => dist.get(c) as number));
                const best = far.filter((c) => (dist.get(c) as number) >= Math.max(minDist, maxD - 2));
                return { ...withDoor, key: pick(rng, best) };
            }
        }
    }
    return null;
}

/** Shortest route through (cell, key) states from the end of `path`, as a list of cells starting at that cell. */
export function routeFrom(m: Maze, path: readonly number[], held: boolean): number[] | null {
    const cur = path[path.length - 1];
    const keyNow = held || cur === m.key;
    const id = (c: number, k: boolean) => c * 2 + (k ? 1 : 0);
    const prev = new Map<number, number>([[id(cur, keyNow), -1]]);
    const queue: [number, boolean][] = [[cur, keyNow]];
    while (queue.length) {
        const [c, k] = queue.shift() as [number, boolean];
        if (c === m.exit) {
            const out: number[] = [];
            for (let s = id(c, k); s !== -1; s = prev.get(s) as number) out.push(Math.floor(s / 2));
            return out.reverse();
        }
        for (const n of neighbours(m, c)) {
            if (!canStep(m, c, n, k)) continue;
            const nk = k || n === m.key;
            if (!prev.has(id(n, nk))) {
                prev.set(id(n, nk), id(c, k));
                queue.push([n, nk]);
            }
        }
    }
    return null;
}

/** Number of different shortest routes from the start (should be 1). */
export function countShortestRoutes(m: Maze): number {
    const id = (c: number, k: boolean) => c * 2 + (k ? 1 : 0);
    const dist = new Map<number, number>([[id(m.start, false), 0]]);
    const ways = new Map<number, number>([[id(m.start, false), 1]]);
    const queue: [number, boolean][] = [[m.start, false]];
    while (queue.length) {
        const [c, k] = queue.shift() as [number, boolean];
        const here = id(c, k);
        for (const n of neighbours(m, c)) {
            if (!canStep(m, c, n, k)) continue;
            const to = id(n, k || n === m.key);
            if (!dist.has(to)) {
                dist.set(to, (dist.get(here) as number) + 1);
                ways.set(to, 0);
                queue.push([n, k || n === m.key]);
            }
            if (dist.get(to) === (dist.get(here) as number) + 1) ways.set(to, (ways.get(to) as number) + (ways.get(here) as number));
        }
    }
    return (ways.get(id(m.exit, false)) ?? 0) + (ways.get(id(m.exit, true)) ?? 0);
}

export type Walk = { path: number[]; held: boolean };

/**
 * Moves the end of the path toward `target` along the tree, one cell at a time, obeying walls and the door.
 * `held` says whether the key has been picked up. Once picked up, you keep it while you walk back.
 */
export function extendPath(m: Maze, walk: Walk, target: number): Walk {
    let cur = walk.path.slice();
    let held = walk.held;
    for (let guard = 0; guard < m.w * m.h * 2; guard++) {
        const end = cur[cur.length - 1];
        const at = cur.indexOf(target);
        if (at >= 0) return { path: cur.slice(0, at + 1), held };
        const next = treePath(m, end, target)[1];
        if (next === undefined) break;
        if (cur.length > 1 && next === cur[cur.length - 2]) {
            cur = cur.slice(0, -1);
            continue;
        }
        if (cur.includes(next) || !canStep(m, end, next, held)) break;
        cur = [...cur, next];
        if (next === m.key) held = true;
    }
    return { path: cur, held };
}

export type MazeHint = { next: number; reason: string };

export function mazeHint(m: Maze, path: readonly number[], held: boolean): MazeHint | null {
    const end = path[path.length - 1];
    if (end === m.exit) return null;
    const route = routeFrom(m, path, held);
    if (!route || route.length < 2) return null;
    const next = route[1];
    let reason = "This step is on the shortest way to the exit.";
    if (m.key !== undefined && !held && end !== m.key) reason = "The door in front of the exit needs the key. This step leads toward the key.";
    else if (m.key !== undefined && m.door && next !== undefined && isDoorEdge(m, end, next)) reason = "You have the key, so the door opens for you. Go through it.";
    if (path.length > 1 && next === path[path.length - 2]) reason = "This way is a dead end. Step back and try another turn.";
    return { next, reason };
}
