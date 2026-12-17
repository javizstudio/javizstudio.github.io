// The floor plan designer: rooms on a grid, checked against a brief. One grid cell is 1 m × 1 m.
// The street is on the north (top) edge and the garden is on the south (bottom) edge. This is the northern hemisphere, so south is the sunny side.

export type Zone = "public" | "private" | "service" | "circulation";
export type RoomDef = { id: string; name: string; icon: string; w: number; h: number; zone: Zone };
export type Cell = { x: number; y: number };
export type Placement = Record<string, Cell | undefined>;

export type PlanRule = { text: string } & (
    | { t: "north" | "south" | "east" | "west"; room: string }
    | { t: "notNorth"; room: string }
    | { t: "adj"; a: string; b: string }
    | { t: "apart"; a: string; b: string }
    | { t: "connected" }
    | { t: "noThrough" }
);

export type PlanSpec = { cols: number; rows: number; entry: string; rooms: RoomDef[]; rules: PlanRule[] };

type Box = { x: number; y: number; w: number; h: number };

const box = (r: RoomDef, c: Cell): Box => ({ x: c.x, y: c.y, w: r.w, h: r.h });

export function overlap(a: Box, b: Box) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Two rooms share a wall when they touch along at least one full cell edge (touching at a corner does not count) */
export function shareWall(a: Box, b: Box) {
    if (a.x + a.w === b.x || b.x + b.w === a.x) return Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >= 1;
    if (a.y + a.h === b.y || b.y + b.h === a.y) return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) >= 1;
    return false;
}

export type PlanResult = { problems: string[]; rules: { text: string; ok: boolean }[]; valid: boolean; ok: boolean; passed: number };

export function checkPlan(spec: PlanSpec, pos: Placement): PlanResult {
    const byId = new Map(spec.rooms.map((r) => [r.id, r]));
    const boxes = new Map<string, Box>();
    const problems: string[] = [];
    for (const r of spec.rooms) {
        const c = pos[r.id];
        if (!c) {
            problems.push(`${r.name} is not placed yet.`);
            continue;
        }
        const b = box(r, c);
        boxes.set(r.id, b);
        if (b.x < 0 || b.y < 0 || b.x + b.w > spec.cols || b.y + b.h > spec.rows) problems.push(`${r.name} sticks out of the plot.`);
    }
    const ids = [...boxes.keys()];
    for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) if (overlap(boxes.get(ids[i])!, boxes.get(ids[j])!)) problems.push(`${byId.get(ids[i])!.name} and ${byId.get(ids[j])!.name} overlap.`);

    const adj = (a: string, b: string) => {
        const x = boxes.get(a);
        const y = boxes.get(b);
        return !!x && !!y && shareWall(x, y);
    };
    const reach = (skip: string | null) => {
        const seen = new Set<string>();
        if (!boxes.has(spec.entry) || spec.entry === skip) return seen;
        const stack = [spec.entry];
        seen.add(spec.entry);
        while (stack.length) {
            const cur = stack.pop()!;
            for (const id of ids) if (id !== skip && !seen.has(id) && adj(cur, id)) {
                    seen.add(id);
                    stack.push(id);
                }
        }
        return seen;
    };
    const rules = spec.rules.map((rule) => {
        let ok = false;
        if (rule.t === "adj") ok = adj(rule.a, rule.b);
        else if (rule.t === "apart") ok = boxes.has(rule.a) && boxes.has(rule.b) && !adj(rule.a, rule.b);
        else if (rule.t === "connected") ok = ids.length === spec.rooms.length && reach(null).size === ids.length;
        else if (rule.t === "noThrough") {
            // taking any private room away must not cut off another room from the entrance
            ok = ids.length === spec.rooms.length && spec.rooms.every((r) => r.zone !== "private" || reach(r.id).size === ids.length - 1);
        } else {
            const b = boxes.get(rule.room);
            if (b) {
                if (rule.t === "north") ok = b.y === 0;
                else if (rule.t === "south") ok = b.y + b.h === spec.rows;
                else if (rule.t === "west") ok = b.x === 0;
                else if (rule.t === "east") ok = b.x + b.w === spec.cols;
                else ok = b.y !== 0;
            }
        }
        return { text: rule.text, ok };
    });
    const valid = problems.length === 0;
    const passed = rules.filter((r) => r.ok).length;
    return { problems, rules, valid, ok: valid && passed === rules.length, passed };
}

export const planArea = (spec: PlanSpec) => spec.rooms.reduce((a, r) => a + r.w * r.h, 0);
