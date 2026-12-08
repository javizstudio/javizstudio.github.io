// The window layout of an Emacs frame: a tree of windows. C-x 2 stacks two windows, C-x 3 puts them side by side.
// A window's height includes its mode line. Side by side windows are separated by a one column divider.

export type WNode = { kind: "win"; id: number } | { kind: "split"; dir: "v" | "h"; a: WNode; b: WNode };
export type Rect = { x: number; y: number; w: number; h: number };

export const MIN_HEIGHT = 4; // window-min-height
export const MIN_WIDTH = 10; // window-min-width

export const leaf = (id: number): WNode => ({ kind: "win", id });

/** The rectangle of every window. "v" gives the upper window the larger half, "h" gives the left window the larger half. */
export function layout(n: WNode, r: Rect, out = new Map<number, Rect>()): Map<number, Rect> {
    if (n.kind === "win") {
        out.set(n.id, r);
        return out;
    }
    if (n.dir === "v") {
        const ha = Math.ceil(r.h / 2);
        layout(n.a, { x: r.x, y: r.y, w: r.w, h: ha }, out);
        layout(n.b, { x: r.x, y: r.y + ha, w: r.w, h: r.h - ha }, out);
    } else {
        const wa = Math.ceil((r.w - 1) / 2);
        layout(n.a, { x: r.x, y: r.y, w: wa, h: r.h }, out);
        layout(n.b, { x: r.x + wa + 1, y: r.y, w: r.w - wa - 1, h: r.h }, out);
    }
    return out;
}

/** Windows in the order C-x o visits them: top to bottom, left to right. */
export function order(n: WNode): number[] {
    return n.kind === "win" ? [n.id] : [...order(n.a), ...order(n.b)];
}

/** Can a window of this size be split in this direction? */
export function canSplit(r: Rect, dir: "v" | "h"): boolean {
    return dir === "v" ? r.h >= 2 * MIN_HEIGHT : r.w >= 2 * MIN_WIDTH + 1;
}

/** Replace window id by a split of id and newId. */
export function split(n: WNode, id: number, newId: number, dir: "v" | "h"): WNode {
    if (n.kind === "win") return n.id === id ? { kind: "split", dir, a: n, b: leaf(newId) } : n;
    return { ...n, a: split(n.a, id, newId, dir), b: split(n.b, id, newId, dir) };
}

/** Remove window id. Its space goes to its sibling. Returns the new tree and the window that gets the space. */
export function remove(n: WNode, id: number): { tree: WNode; heir: number } | null {
    if (n.kind === "win") return null;
    if (n.a.kind === "win" && n.a.id === id) return { tree: n.b, heir: order(n.b)[0] };
    if (n.b.kind === "win" && n.b.id === id) {
        const o = order(n.a);
        return { tree: n.a, heir: o[o.length - 1] };
    }
    const ra = remove(n.a, id);
    if (ra) return { tree: { ...n, a: ra.tree }, heir: ra.heir };
    const rb = remove(n.b, id);
    if (rb) return { tree: { ...n, b: rb.tree }, heir: rb.heir };
    return null;
}

/** A readable shape such as h(notes.txt,v(todo.txt,hello.py)). */
export function shapeOf(n: WNode, name: (id: number) => string): string {
    return n.kind === "win" ? name(n.id) : `${n.dir}(${shapeOf(n.a, name)},${shapeOf(n.b, name)})`;
}

/** A picture shape like the one shapeOf gives, parsed back into a tree of names (used for the goal picture). */
export type Shape = string | { dir: "v" | "h"; a: Shape; b: Shape };
export function parseShape(s: string): Shape {
    let i = 0;
    const node = (): Shape => {
        if ((s[i] === "v" || s[i] === "h") && s[i + 1] === "(") {
            const dir = s[i] as "v" | "h";
            i += 2;
            const a = node();
            i++; // comma
            const b = node();
            i++; // closing bracket
            return { dir, a, b };
        }
        let j = i;
        while (j < s.length && s[j] !== "," && s[j] !== ")") j++;
        const name = s.slice(i, j);
        i = j;
        return name;
    };
    return node();
}
export function shapeRects(sh: Shape, r: Rect, out: { name: string; r: Rect }[] = []): { name: string; r: Rect }[] {
    if (typeof sh === "string") {
        out.push({ name: sh, r });
        return out;
    }
    if (sh.dir === "v") {
        const ha = Math.ceil(r.h / 2);
        shapeRects(sh.a, { ...r, h: ha }, out);
        shapeRects(sh.b, { ...r, y: r.y + ha, h: r.h - ha }, out);
    } else {
        const wa = Math.ceil((r.w - 1) / 2);
        shapeRects(sh.a, { ...r, w: wa }, out);
        shapeRects(sh.b, { ...r, x: r.x + wa + 1, w: r.w - wa - 1 }, out);
    }
    return out;
}
