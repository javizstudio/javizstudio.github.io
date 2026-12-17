// The layout tree of one tmux window: panes, splits, borders, moving, resizing and the preset layouts.
// Pure TypeScript, no React. Sizes are in character cells. One border cell sits between two neighbours.
//
// Dir "h" means the children sit side by side (left | right). That is what split-window -h makes.
// Dir "v" means the children are stacked (top over bottom). That is what split-window -v (the default) makes.

export type Dir = "h" | "v";
export type Rect = { x: number; y: number; w: number; h: number };
export type Leaf = { t: "leaf"; pane: number };
export type Split = { t: "split"; dir: Dir; kids: Node[]; sizes: number[] };
export type Node = Leaf | Split;
export type Side = "L" | "R" | "U" | "D";

export const leaf = (pane: number): Leaf => ({ t: "leaf", pane });

export const LAYOUT_NAMES = ["even-horizontal", "even-vertical", "main-horizontal", "main-horizontal-mirrored", "main-vertical", "main-vertical-mirrored", "tiled"] as const;
export type LayoutName = (typeof LAYOUT_NAMES)[number];

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** The rectangles of the children of a split, inside the rectangle r of the split. */
export function childRects(n: Split, r: Rect): Rect[] {
    const out: Rect[] = [];
    let off = 0;
    n.kids.forEach((_, i) => {
        const s = n.sizes[i];
        out.push(n.dir === "h" ? { x: r.x + off, y: r.y, w: s, h: r.h } : { x: r.x, y: r.y + off, w: r.w, h: s });
        off += s + 1;
    });
    return out;
}

export function rects(root: Node, area: Rect): Map<number, Rect> {
    const m = new Map<number, Rect>();
    const walk = (n: Node, r: Rect) => {
        if (n.t === "leaf") m.set(n.pane, r);
        else childRects(n, r).forEach((cr, i) => walk(n.kids[i], cr));
    };
    walk(root, area);
    return m;
}

/** Pane ids in tmux order: left to right, top to bottom through the tree. This is the pane index order. */
export function panesOf(n: Node): number[] {
    return n.t === "leaf" ? [n.pane] : n.kids.flatMap(panesOf);
}

/** "L" for a pane, "h(L,v(L,L))" for a split. Handy for tests and for mission goals. */
export function shapeOf(n: Node): string {
    return n.t === "leaf" ? "L" : `${n.dir}(${n.kids.map(shapeOf).join(",")})`;
}

/** Build a tree from a shape string such as "h(L,v(L,L))", with even sizes. Used for the little goal pictures. */
export function fromShape(shape: string, area: Rect, firstId = 0): Node {
    let i = 0;
    let id = firstId;
    const parse = (): Node => {
        if (shape[i] === "L") {
            i++;
            return leaf(id++);
        }
        const dir = shape[i] as Dir;
        i += 2;
        const kids: Node[] = [parse()];
        while (shape[i] === ",") {
            i++;
            kids.push(parse());
        }
        i++;
        return { t: "split", dir, kids, sizes: kids.map(() => 1) };
    };
    const root = parse();
    fit(root, area.w, area.h);
    return root;
}

/** Make the sizes add up to the space available, keeping the proportions. A no-op when they already do. */
export function fit(n: Node, w: number, h: number): void {
    if (n.t === "leaf") return;
    const k = n.kids.length;
    const ext = n.dir === "h" ? w : h;
    const total = Math.max(k, ext - (k - 1));
    const cur = sum(n.sizes);
    if (cur !== total) {
        const scaled = n.sizes.map((s) => Math.max(1, Math.floor((s * total) / cur)));
        let diff = total - sum(scaled);
        for (let i = 0; diff > 0; i = (i + 1) % k) {
            scaled[i]++;
            diff--;
        }
        while (diff < 0) {
            let big = 0;
            scaled.forEach((s, i) => {
                if (s > scaled[big]) big = i;
            });
            if (scaled[big] <= 1) break;
            scaled[big]--;
            diff++;
        }
        n.sizes = scaled;
    }
    n.kids.forEach((c, i) => fit(c, n.dir === "h" ? n.sizes[i] : w, n.dir === "h" ? h : n.sizes[i]));
}

type Found = { path: { split: Split; idx: number }[]; rect: Rect };

function locate(n: Node, r: Rect, pane: number, path: { split: Split; idx: number }[] = []): Found | null {
    if (n.t === "leaf") return n.pane === pane ? { path, rect: r } : null;
    const rs = childRects(n, r);
    for (let i = 0; i < n.kids.length; i++) {
        const f = locate(n.kids[i], rs[i], pane, [...path, { split: n, idx: i }]);
        if (f) return f;
    }
    return null;
}

/** Split a pane in two. The new pane gets the second half (or the first, with before). Null when there is no room. */
export function splitPane(root: Node, area: Rect, pane: number, newPane: number, dir: Dir, before = false, size?: number): Node | null {
    const f = locate(root, area, pane);
    if (!f) return null;
    const s = dir === "h" ? f.rect.w : f.rect.h;
    if (s < 3) return null;
    const created = size ?? Math.floor((s - 1) / 2);
    const old = s - 1 - created;
    if (created < 1 || old < 1) return null;
    const a = leaf(pane);
    const b = leaf(newPane);
    const kids = before ? [b, a] : [a, b];
    const sizes = before ? [created, old] : [old, created];
    const parent = f.path[f.path.length - 1];
    if (parent && parent.split.dir === dir) {
        parent.split.kids.splice(parent.idx, 1, ...kids);
        parent.split.sizes.splice(parent.idx, 1, ...sizes);
        return root;
    }
    const sp: Split = { t: "split", dir, kids, sizes };
    if (!parent) return sp;
    parent.split.kids[parent.idx] = sp;
    return root;
}

/** Remove a pane. Its space goes to the next neighbour (or the previous one for the last pane). Null when it was the only pane. */
export function removePane(root: Node, area: Rect, pane: number): Node | null {
    const f = locate(root, area, pane);
    if (!f) return root;
    if (f.path.length === 0) return null;
    const { split: p, idx } = f.path[f.path.length - 1];
    const freed = p.sizes[idx] + 1;
    p.kids.splice(idx, 1);
    p.sizes.splice(idx, 1);
    p.sizes[idx === 0 ? 0 : idx - 1] += freed;
    let out = root;
    if (p.kids.length === 1) {
        const only = p.kids[0];
        const gp = f.path[f.path.length - 2];
        if (!gp) out = only;
        else if (only.t === "split") {
            // A split inside a split of the other direction always has the grandparent's direction: merge them.
            gp.split.kids.splice(gp.idx, 1, ...only.kids);
            gp.split.sizes.splice(gp.idx, 1, ...only.sizes);
        } else gp.split.kids[gp.idx] = only;
    }
    fit(out, area.w, area.h);
    return out;
}

/**
 * Move a border, the way tmux's resize-pane does. change > 0 grows (-R, -D), change < 0 shrinks (-L, -U) the cell next to the border.
 * If the pane is the last one in its row (or column), the border that moves is the one before it. So "resize-pane -L 5" on the
 * rightmost pane makes it wider, and "-R 5" makes it narrower.
 */
export function resizePane(root: Node, area: Rect, pane: number, axis: Dir, change: number): void {
    const f = locate(root, area, pane);
    if (!f) return;
    let at = -1;
    for (let i = f.path.length - 1; i >= 0; i--) {
        if (f.path[i].split.dir === axis) {
            at = i;
            break;
        }
    }
    if (at < 0) return;
    const { split, idx } = f.path[at];
    const lc = idx === split.kids.length - 1 ? idx - 1 : idx;
    if (lc < 0) return;
    if (change > 0) {
        let need = change;
        const order = [...Array.from({ length: split.kids.length - lc - 1 }, (_, i) => lc + 1 + i), ...Array.from({ length: lc }, (_, i) => lc - 1 - i)];
        for (const j of order) {
            const take = Math.min(need, split.sizes[j] - 1);
            split.sizes[j] -= take;
            split.sizes[lc] += take;
            need -= take;
            if (need <= 0) break;
        }
    } else if (change < 0) {
        const give = Math.min(-change, split.sizes[lc] - 1);
        split.sizes[lc] -= give;
        split.sizes[lc + 1] += give;
    }
    fit(root, area.w, area.h);
}

/** Swap two panes in the tree. Their sizes stay with the places, so the panes trade places. */
export function swapPanes(root: Node, a: number, b: number): void {
    const walk = (n: Node) => {
        if (n.t === "leaf") {
            if (n.pane === a) n.pane = b;
            else if (n.pane === b) n.pane = a;
        } else n.kids.forEach(walk);
    };
    walk(root);
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 <= b1 && b0 <= a1;

/**
 * The pane in a direction, like tmux's select-pane -L/-R/-U/-D. Panes whose edge touches the border on that side and that share
 * some rows (or columns) with the pane are the candidates. The most recently used one wins. At the edge of the window it wraps around.
 */
export function neighbour(root: Node, area: Rect, pane: number, side: Side, recent: (id: number) => number): number {
    const all = rects(root, area);
    const a = all.get(pane);
    if (!a) return pane;
    const want = (() => {
        switch (side) {
            case "L":
                return a.x === area.x ? area.x + area.w + 1 : a.x;
            case "R":
                return a.x + a.w === area.x + area.w ? area.x - 1 : a.x + a.w;
            case "U":
                return a.y === area.y ? area.y + area.h + 1 : a.y;
            case "D":
                return a.y + a.h === area.y + area.h ? area.y - 1 : a.y + a.h;
        }
    })();
    let best = pane;
    let bestRecent = -Infinity;
    all.forEach((c, id) => {
        if (id === pane) return;
        const touches = side === "L" ? c.x + c.w + 1 === want : side === "R" ? c.x === want + 1 : side === "U" ? c.y + c.h + 1 === want : c.y === want + 1;
        if (!touches) return;
        const shares = side === "L" || side === "R" ? overlap(a.y, a.y + a.h - 1, c.y, c.y + c.h - 1) : overlap(a.x, a.x + a.w - 1, c.x, c.x + c.w - 1);
        if (!shares) return;
        const r = recent(id);
        if (r > bestRecent) {
            best = id;
            bestRecent = r;
        }
    });
    return best;
}

function evenSizes(count: number, ext: number): number[] {
    const avail = ext - (count - 1);
    const base = Math.floor(avail / count);
    const extra = avail - base * count;
    return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

function row(ids: number[], dir: Dir, ext: number): Node {
    if (ids.length === 1) return leaf(ids[0]);
    return { t: "split", dir, kids: ids.map(leaf), sizes: evenSizes(ids.length, ext) };
}

/** One of the seven preset layouts for the given panes (in pane order). The main pane is half the window (tmux uses 80 columns). */
export function presetLayout(name: LayoutName, ids: number[], area: Rect): Node {
    const n = ids.length;
    if (n === 1) return leaf(ids[0]);
    let root: Node;
    switch (name) {
        case "even-horizontal":
            root = row(ids, "h", area.w);
            break;
        case "even-vertical":
            root = row(ids, "v", area.h);
            break;
        case "main-horizontal":
        case "main-horizontal-mirrored": {
            const main = Math.ceil((area.h - 1) / 2);
            const rest = area.h - 1 - main;
            const others = row(ids.slice(1), "h", area.w);
            const kids = name === "main-horizontal" ? [leaf(ids[0]), others] : [others, leaf(ids[0])];
            root = { t: "split", dir: "v", kids, sizes: name === "main-horizontal" ? [main, rest] : [rest, main] };
            break;
        }
        case "main-vertical":
        case "main-vertical-mirrored": {
            const main = Math.ceil((area.w - 1) / 2);
            const rest = area.w - 1 - main;
            const others = row(ids.slice(1), "v", area.h);
            const kids = name === "main-vertical" ? [leaf(ids[0]), others] : [others, leaf(ids[0])];
            root = { t: "split", dir: "h", kids, sizes: name === "main-vertical" ? [main, rest] : [rest, main] };
            break;
        }
        case "tiled": {
            // tmux: grow rows first, then columns, until rows * columns >= panes.
            let rows = 1;
            let cols = 1;
            while (rows * cols < n) {
                rows++;
                if (rows * cols < n) cols++;
            }
            const lines: number[][] = [];
            for (let i = 0; i < n; i += cols) lines.push(ids.slice(i, i + cols));
            const heights = evenSizes(lines.length, area.h);
            const rowsNodes = lines.map((l) => row(l, "h", area.w));
            root = lines.length === 1 ? rowsNodes[0] : { t: "split", dir: "v", kids: rowsNodes, sizes: heights };
            break;
        }
    }
    fit(root, area.w, area.h);
    return root;
}

/** +1 when resize-pane -R / -D grows this pane, -1 when the pane is the last one in its row (or column) and grows with -L / -U. */
export function growSign(root: Node, area: Rect, pane: number, axis: Dir): 1 | -1 {
    const f = locate(root, area, pane);
    if (!f) return 1;
    for (let i = f.path.length - 1; i >= 0; i--) {
        const { split, idx } = f.path[i];
        if (split.dir === axis) return idx === split.kids.length - 1 ? -1 : 1;
    }
    return 1;
}
