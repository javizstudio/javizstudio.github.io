// Pure helpers for editing a program tree (used by the drag and drop screen and tested without React).
import { REP_MAX, REP_MIN, laneSize, type Block, type BlockKind, type Level, type Program } from "./engine";

export type LaneName = "main" | "p1";
/** Where blocks go: a lane, or the body of a repeat block inside it. */
export type Target = { lane: LaneName; rep?: string };

export function makeBlock(kind: BlockKind, id: string, n = 3): Block {
    return kind === "rep" ? { id, t: "rep", n, body: [] } : ({ id, t: kind } as Block);
}

export function findBlock(list: Block[], id: string): Block | null {
    for (const b of list) {
        if (b.id === id) return b;
        if (b.t === "rep") {
            const hit = findBlock(b.body, id);
            if (hit) return hit;
        }
    }
    return null;
}

export function laneOfBlock(p: Program, id: string): LaneName | null {
    if (findBlock(p.main, id)) return "main";
    if (findBlock(p.p1, id)) return "p1";
    return null;
}

const mapLane = (list: Block[], f: (l: Block[]) => Block[], rep?: string): Block[] => {
    if (!rep) return f(list);
    return list.map((b) => (b.t === "rep" ? (b.id === rep ? { ...b, body: f(b.body) } : { ...b, body: mapLane(b.body, f, rep) }) : b));
};

export function removeBlock(list: Block[], id: string): Block[] {
    return list.filter((b) => b.id !== id).map((b) => (b.t === "rep" ? { ...b, body: removeBlock(b.body, id) } : b));
}

export function removeFromProgram(p: Program, id: string): Program {
    return { main: removeBlock(p.main, id), p1: removeBlock(p.p1, id) };
}

export function replaceBlock(list: Block[], id: string, nb: Block): Block[] {
    return list.map((b) => (b.id === id ? nb : b.t === "rep" ? { ...b, body: replaceBlock(b.body, id, nb) } : b));
}

export function setRepCount(p: Program, id: string, delta: number): Program {
    const f = (list: Block[]): Block[] => list.map((b) => (b.t === "rep" ? (b.id === id ? { ...b, n: Math.max(REP_MIN, Math.min(REP_MAX, b.n + delta)) } : b) : b));
    return { main: f(p.main), p1: f(p.p1) };
}

export type AddResult = { ok: true; program: Program } | { ok: false; why: "full" | "nested" | "recursive" | "missing" };

/** Puts a block into a lane (or a repeat body) at `index` (end if omitted). Refuses if it breaks a rule of the level. */
export function addBlock(level: Pick<Level, "slots">, p: Program, target: Target, block: Block, index?: number): AddResult {
    if (block.t === "rep" && target.rep) return { ok: false, why: "nested" };
    if (target.lane === "p1" && (block.t === "p1" || (block.t === "rep" && block.body.some((c) => c.t === "p1")))) return { ok: false, why: "recursive" };
    if (target.rep && target.lane === "p1" && block.t === "p1") return { ok: false, why: "recursive" };
    const limit = target.lane === "main" ? level.slots.main : level.slots.p1;
    if (laneSize(p[target.lane]) + (block.t === "rep" ? 1 + laneSize(block.body) : 1) > limit) return { ok: false, why: "full" };
    if (target.rep && !findBlock(p[target.lane], target.rep)) return { ok: false, why: "missing" };
    const put = (l: Block[]) => {
        const i = index === undefined ? l.length : Math.max(0, Math.min(l.length, index));
        return [...l.slice(0, i), block, ...l.slice(i)];
    };
    return { ok: true, program: { ...p, [target.lane]: mapLane(p[target.lane], put, target.rep) } };
}

/** Moves an existing block to a new place. If the move is refused, nothing changes. */
export function moveBlock(level: Pick<Level, "slots">, p: Program, id: string, target: Target, index?: number): AddResult {
    const block = findBlock(p.main, id) ?? findBlock(p.p1, id);
    if (!block) return { ok: false, why: "missing" };
    if (block.t === "rep" && target.rep === id) return { ok: false, why: "nested" };
    return addBlock(level, removeFromProgram(p, id), target, block, index);
}

/** Swap one block for another kind in place (a repeat block keeps no body). Used when a block is selected and a palette block is tapped. */
export function swapBlock(level: Pick<Level, "slots">, p: Program, id: string, nb: Block): AddResult {
    const old = findBlock(p.main, id) ?? findBlock(p.p1, id);
    if (!old) return { ok: false, why: "missing" };
    const lane = findBlock(p.main, id) ? "main" : "p1";
    if (lane === "p1" && nb.t === "p1") return { ok: false, why: "recursive" };
    if (old.t === "rep" || nb.t === "rep") return { ok: false, why: "nested" };
    const next = { ...p, [lane]: replaceBlock(p[lane], id, nb) } as Program;
    const limit = lane === "main" ? level.slots.main : level.slots.p1;
    if (laneSize(next[lane]) > limit) return { ok: false, why: "full" };
    return { ok: true, program: next };
}
