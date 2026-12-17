// Where a wire is drawn on the workbench (grid units). Pure, so it can be tested.
import { bodyRects, makePart, termPos, splitTerm, type Circuit } from "./engine";

export interface Pt {
    x: number;
    y: number;
}

export function terminalPoint(c: Circuit, term: string): Pt {
    const [pid, t] = splitTerm(term);
    const part = c.parts.find((p) => p.id === pid) ?? makePart(pid, "bulb", 0, 0);
    return termPos(part, t);
}

/** Corner points of a wire from one terminal to another. `lane` nudges parallel wires apart. */
export function wireRoute(c: Circuit, from: string, to: string, lane = 0): Pt[] {
    const A = terminalPoint(c, from);
    const B = terminalPoint(c, to);
    if (A.x === B.x) return [A, B];
    if (A.y === B.y) {
        const x0 = Math.min(A.x, B.x);
        const x1 = Math.max(A.x, B.x);
        const blocked = c.parts.some((p) => bodyRects(p).some((r) => r.y0 < A.y + 0.01 && r.y1 > A.y - 0.01 && r.x0 < x1 - 0.01 && r.x1 > x0 + 0.01));
        if (!blocked) return [A, B];
        const dy = (A.y >= 5 ? -1 : 1) * (1.3 + 0.3 * (lane % 3));
        return [A, { x: A.x, y: A.y + dy }, { x: B.x, y: A.y + dy }, B];
    }
    const ym = (A.y + B.y) / 2 + ((lane % 5) - 2) * 0.28;
    return [A, { x: A.x, y: ym }, { x: B.x, y: ym }, B];
}
