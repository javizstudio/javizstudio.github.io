// 30 hand-made Robo Lights levels in 5 worlds.
// Tiles: "." none, 1-5 a tile of that height, a-e a tile of height 1-5 with a bulb on it.
// Directions: 0 north (up), 1 east (right), 2 south (down), 3 west (left).
import type { BlockKind, Level } from "./engine";

export type WorldInfo = { id: number; name: string; icon: string; color: string; blocks: BlockKind[] };

const BASIC: BlockKind[] = ["fwd", "light"];
const TURN: BlockKind[] = ["fwd", "left", "right", "light"];
const JUMP: BlockKind[] = ["fwd", "left", "right", "jump", "light"];
const LOOP: BlockKind[] = ["fwd", "left", "right", "jump", "light", "rep"];
const FUNC: BlockKind[] = ["fwd", "left", "right", "jump", "light", "p1"];
const ALL: BlockKind[] = ["fwd", "left", "right", "jump", "light", "rep", "p1"];

export const WORLDS: WorldInfo[] = [
    { id: 1, name: "First steps", icon: "🚶", color: "#22c55e", blocks: BASIC },
    { id: 2, name: "Turning", icon: "🔄", color: "#a855f7", blocks: TURN },
    { id: 3, name: "Jumping", icon: "🦘", color: "#f97316", blocks: JUMP },
    { id: 4, name: "Repeat", icon: "🔁", color: "#14b8a6", blocks: LOOP },
    { id: 5, name: "Functions", icon: "⭐", color: "#ec4899", blocks: ALL },
];

type Def = Omit<Level, "id" | "start"> & { start: [number, number, 0 | 1 | 2 | 3] };
const L = (id: number, d: Def): Level => ({ ...d, id, start: { x: d.start[0], y: d.start[1], dir: d.start[2] } });

export const LEVELS: Level[] = [
    // ---------- World 1: forward and light ----------
    L(1, { world: 1, name: "Hello bulb", tiles: ["1a"], start: [0, 0, 1], allow: BASIC, slots: { main: 4, p1: 0 }, par: 2, solution: { main: "F *", p1: "" } }),
    L(2, { world: 1, name: "Two steps", tiles: ["11a"], start: [0, 0, 1], allow: BASIC, slots: { main: 5, p1: 0 }, par: 3, solution: { main: "F F *", p1: "" } }),
    L(3, { world: 1, name: "Two bulbs", tiles: ["1a1a"], start: [0, 0, 1], allow: BASIC, slots: { main: 7, p1: 0 }, par: 5, solution: { main: "F * F F *", p1: "" } }),
    L(4, { world: 1, name: "Row of three", tiles: ["1aaa1"], start: [0, 0, 1], allow: BASIC, slots: { main: 8, p1: 0 }, par: 6, solution: { main: "F * F * F *", p1: "" } }),
    L(5, { world: 1, name: "Light first", tiles: ["a1a"], start: [0, 0, 1], allow: BASIC, slots: { main: 6, p1: 0 }, par: 4, solution: { main: "* F F *", p1: "" } }),
    L(6, { world: 1, name: "Long line", tiles: ["a1a1a"], start: [0, 0, 1], allow: BASIC, slots: { main: 9, p1: 0 }, par: 7, solution: { main: "* F F * F F *", p1: "" } }),

    // ---------- World 2: turning ----------
    L(7, { world: 2, name: "Right corner", tiles: ["111", "..a"], start: [0, 0, 1], allow: TURN, slots: { main: 7, p1: 0 }, par: 5, solution: { main: "F F R F *", p1: "" } }),
    L(8, { world: 2, name: "Left corner", tiles: ["..a", "111"], start: [0, 1, 1], allow: TURN, slots: { main: 7, p1: 0 }, par: 5, solution: { main: "F F L F *", p1: "" } }),
    L(9, { world: 2, name: "Little square", tiles: ["a1", "1a"], start: [0, 0, 1], allow: TURN, slots: { main: 7, p1: 0 }, par: 5, solution: { main: "* F R F *", p1: "" } }),
    L(10, { world: 2, name: "Turn around", tiles: ["a11"], start: [2, 0, 1], allow: TURN, slots: { main: 8, p1: 0 }, par: 5, solution: { main: "R R F F *", p1: "" } }),
    L(11, { world: 2, name: "Zig zag", tiles: ["11..", ".11.", "..1a"], start: [0, 0, 1], allow: TURN, slots: { main: 12, p1: 0 }, par: 10, solution: { main: "F R F L F R F L F *", p1: "" } }),
    L(12, {
        world: 2,
        name: "Fix the bug",
        tiles: ["111", "..1", "a11"],
        start: [0, 0, 1],
        allow: TURN,
        slots: { main: 9, p1: 0 },
        par: 9,
        solution: { main: "F F R F F R F F *", p1: "" },
        given: { main: "F F R F F L F F *", p1: "" },
    }),

    // ---------- World 3: jumping ----------
    L(13, { world: 3, name: "Up we go", tiles: ["1b"], start: [0, 0, 1], allow: JUMP, slots: { main: 4, p1: 0 }, par: 2, solution: { main: "J *", p1: "" } }),
    L(14, { world: 3, name: "Stairs", tiles: ["12c"], start: [0, 0, 1], allow: JUMP, slots: { main: 5, p1: 0 }, par: 3, solution: { main: "J J *", p1: "" } }),
    L(15, { world: 3, name: "Down we go", tiles: ["32a"], start: [0, 0, 1], allow: JUMP, slots: { main: 5, p1: 0 }, par: 3, solution: { main: "J J *", p1: "" } }),
    L(16, { world: 3, name: "Over the hill", tiles: ["121a"], start: [0, 0, 1], allow: JUMP, slots: { main: 6, p1: 0 }, par: 4, solution: { main: "J J F *", p1: "" } }),
    L(17, { world: 3, name: "Hop and turn", tiles: ["112", "..c"], start: [0, 0, 1], allow: JUMP, slots: { main: 7, p1: 0 }, par: 5, solution: { main: "F J R J *", p1: "" } }),
    L(18, {
        world: 3,
        name: "Fix the bug",
        tiles: ["12cbb"],
        start: [0, 0, 1],
        allow: JUMP,
        slots: { main: 7, p1: 0 },
        par: 7,
        solution: { main: "J J * J * F *", p1: "" },
        given: { main: "J J * F * F *", p1: "" },
    }),

    // ---------- World 4: repeat ----------
    L(19, { world: 4, name: "Bulb street", tiles: ["1aaaaaaa"], start: [0, 0, 1], allow: LOOP, slots: { main: 4, p1: 0 }, par: 3, solution: { main: "7[F *]", p1: "" } }),
    L(20, { world: 4, name: "Long walk", tiles: ["11111111a"], start: [0, 0, 1], allow: LOOP, slots: { main: 4, p1: 0 }, par: 3, solution: { main: "8[F] *", p1: "" } }),
    L(21, { world: 4, name: "Round the pond", tiles: ["a1a", "1.1", "a1a"], start: [0, 0, 1], allow: LOOP, slots: { main: 6, p1: 0 }, par: 5, solution: { main: "4[* F F R]", p1: "" } }),
    L(22, { world: 4, name: "Bulb stairs", tiles: ["1bcde"], start: [0, 0, 1], allow: LOOP, slots: { main: 4, p1: 0 }, par: 3, solution: { main: "4[J *]", p1: "" } }),
    L(23, { world: 4, name: "Zig zag again", tiles: ["11...", ".11..", "..11.", "...1a"], start: [0, 0, 1], allow: LOOP, slots: { main: 8, p1: 0 }, par: 6, solution: { main: "4[F R * F L]", p1: "" } }),
    L(24, { world: 4, name: "Two rows", tiles: ["1aaa", "aaa1"], start: [0, 0, 1], allow: LOOP, slots: { main: 10, p1: 0 }, par: 9, solution: { main: "3[F *] R F R 3[F *]", p1: "" } }),

    // ---------- World 5: functions ----------
    L(25, { world: 5, name: "Call P1", tiles: ["11a1a1a"], start: [0, 0, 1], allow: FUNC, slots: { main: 3, p1: 3 }, par: 6, solution: { main: "P P P", p1: "F F *" } }),
    L(26, { world: 5, name: "Square dance", tiles: ["1a1", "a.a", "1a1"], start: [0, 0, 1], allow: FUNC, slots: { main: 4, p1: 4 }, par: 8, solution: { main: "P P P P", p1: "F * F R" } }),
    L(27, { world: 5, name: "Flower", tiles: [".a.", "a1a", ".a."], start: [1, 1, 0], allow: ALL, slots: { main: 3, p1: 6 }, par: 8, solution: { main: "4[P]", p1: "F * R R F R" } }),
    L(28, { world: 5, name: "Big pinwheel", tiles: ["1a11", "1..a", "a..1", "11a1"], start: [0, 0, 1], allow: ALL, slots: { main: 2, p1: 5 }, par: 7, solution: { main: "4[P]", p1: "F * F F R" } }),
    L(29, {
        world: 5,
        name: "Fix the bug",
        tiles: ["1a1", "a.a", "1a1"],
        start: [0, 0, 1],
        allow: FUNC,
        slots: { main: 4, p1: 4 },
        par: 8,
        solution: { main: "P P P P", p1: "F * F R" },
        given: { main: "P P P P", p1: "F * F L" },
    }),
    L(30, { world: 5, name: "Hill ring", tiles: ["1b1", "b.b", "1b1"], start: [0, 0, 1], allow: ALL, slots: { main: 2, p1: 4 }, par: 6, solution: { main: "4[P]", p1: "J * J R" } }),
];

export const levelsOfWorld = (world: number) => LEVELS.filter((l) => l.world === world);
