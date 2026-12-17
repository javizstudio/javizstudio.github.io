// Data Structure Lab: eight data structures you can poke with commands, and a count of the steps each command costs.
// No React here, so the tests can run it. A "step" is one thing the computer has to do: look at an item, move an item,
// follow a pointer or compare two values. Big-O is just how the steps grow when there are more items.

export type Val = number | string;
export type Out = Val | boolean | null | Val[];

type Node = { v: number; l: Node | null; r: Node | null };

type Items<K extends string> = { kind: K; items: Val[] };
export type Struct =
    | Items<"array">
    | Items<"stack">
    | Items<"queue">
    | Items<"list">
    | { kind: "hash"; size: number; buckets: [string, Val][][] }
    | { kind: "bst"; root: Node | null }
    | { kind: "heap"; items: number[] }
    | { kind: "graph"; adj: Record<string, string[]> };

export type Kind = Struct["kind"];

export type Spec =
    | { kind: "array" | "stack" | "queue" | "list"; items?: Val[] }
    | { kind: "hash"; size?: number; entries?: [string, Val][] }
    | { kind: "bst" | "heap"; values?: number[] }
    | { kind: "graph"; edges?: [string, string][] };

/** One command that was run */
export type Entry = { name: string; op: string; args: string[]; result: Out | undefined; steps: number };

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
export type ExecResult = { ok: boolean; lines: Line[]; entry?: Entry };

class LabError extends Error {}
const fail = (m: string): never => {
    throw new LabError(m);
};

/** What an operation gives back. `trail` lists the things it touched, so the screen can light them up. */
type OpResult = { result?: Out; steps: number; note?: string; trail?: string[] };

export const parseVal = (t: string): Val => (/^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t.replace(/^["']|["']$/g, ""));
const needNum = (t: string): number => {
    const v = parseVal(t);
    return typeof v === "number" ? v : fail(`"${t}" is not a number. This structure keeps numbers.`);
};
const needIndex = (t: string, max: number, what: string): number => {
    const v = parseVal(t);
    if (typeof v !== "number" || !Number.isInteger(v)) return fail(`"${t}" is not a position. Use a whole number.`);
    if (v < 0 || v > max) return fail(`Position ${v} is outside the ${what}. Use 0 to ${max}.`);
    return v;
};
const arg = (args: string[], i: number, usage: string): string => args[i] ?? fail(`Missing a value. Try: ${usage}`);
const eq = (a: Val, b: Val) => a === b || String(a) === String(b);

// ---------- building ----------
export function build(spec: Spec): Struct {
    switch (spec.kind) {
        case "array":
        case "stack":
        case "queue":
        case "list":
            return { kind: spec.kind, items: [...(spec.items ?? [])] };
        case "hash": {
            const s: Struct = { kind: "hash", size: spec.size ?? 5, buckets: Array.from({ length: spec.size ?? 5 }, () => []) };
            for (const [k, v] of spec.entries ?? []) hashOps.put(s, [k, String(v)]);
            return s;
        }
        case "bst": {
            const s: Struct = { kind: "bst", root: null };
            for (const v of spec.values ?? []) bstOps.insert(s, [String(v)]);
            return s;
        }
        case "heap": {
            const s: Struct = { kind: "heap", items: [] };
            for (const v of spec.values ?? []) heapOps.insert(s, [String(v)]);
            return s;
        }
        case "graph": {
            const s: Struct = { kind: "graph", adj: {} };
            for (const [a, b] of spec.edges ?? []) graphOps.edge(s, [a, b]);
            return s;
        }
    }
}

type Ops<K extends Kind> = Record<string, (s: Extract<Struct, { kind: K }>, a: string[]) => OpResult>;

// ---------- array ----------
const arrayOps: Ops<"array"> = {
    get: (s, a) => {
        const i = needIndex(arg(a, 0, "get 2"), s.items.length - 1, `array (it has ${s.items.length} items)`);
        return { result: s.items[i], steps: 1, trail: [`${i}`], note: "An array jumps straight to a position." };
    },
    set: (s, a) => {
        const i = needIndex(arg(a, 0, "set 1 99"), s.items.length - 1, `array (it has ${s.items.length} items)`);
        s.items[i] = parseVal(arg(a, 1, "set 1 99"));
        return { steps: 1, trail: [`${i}`] };
    },
    append: (s, a) => {
        s.items.push(parseVal(arg(a, 0, "append 7")));
        return { steps: 1, trail: [`${s.items.length - 1}`], note: "Adding at the end moves nothing." };
    },
    insert: (s, a) => {
        const i = needIndex(arg(a, 0, "insert 1 15"), s.items.length, "array");
        const moved = s.items.length - i;
        s.items.splice(i, 0, parseVal(arg(a, 1, "insert 1 15")));
        return { steps: moved + 1, trail: Array.from({ length: moved + 1 }, (_, k) => `${i + k}`), note: moved ? `${moved} item${moved === 1 ? "" : "s"} had to shift along to make room.` : "Nothing had to move." };
    },
    delete: (s, a) => {
        const i = needIndex(arg(a, 0, "delete 1"), s.items.length - 1, `array (it has ${s.items.length} items)`);
        const moved = s.items.length - i - 1;
        const [gone] = s.items.splice(i, 1);
        return { result: gone, steps: moved + 1, trail: Array.from({ length: moved + 1 }, (_, k) => `${i + k}`), note: moved ? `${moved} item${moved === 1 ? "" : "s"} shifted left to close the gap.` : "Nothing had to move." };
    },
    find: (s, a) => {
        const x = parseVal(arg(a, 0, "find 9"));
        const at = s.items.findIndex((y) => eq(y, x));
        const looked = at < 0 ? s.items.length : at + 1;
        return { result: at, steps: looked, trail: Array.from({ length: looked }, (_, k) => `${k}`), note: at < 0 ? "It looked at every item and did not find it (-1)." : "It checks one item after another until it finds it." };
    },
    size: (s) => ({ result: s.items.length, steps: 1 }),
};

// ---------- stack ----------
const stackOps: Ops<"stack"> = {
    push: (s, a) => {
        s.items.push(parseVal(arg(a, 0, "push 5")));
        return { steps: 1, trail: [`${s.items.length - 1}`] };
    },
    pop: (s) => {
        if (!s.items.length) fail("The stack is empty, so there is nothing to pop (stack underflow).");
        const v = s.items.pop()!;
        return { result: v, steps: 1, trail: [`${s.items.length}`], note: "Last in, first out: the newest item leaves first." };
    },
    peek: (s) => {
        if (!s.items.length) fail("The stack is empty.");
        return { result: s.items[s.items.length - 1], steps: 1, trail: [`${s.items.length - 1}`] };
    },
    size: (s) => ({ result: s.items.length, steps: 1 }),
    isEmpty: (s) => ({ result: s.items.length === 0, steps: 1 }),
};

// ---------- queue ----------
const queueOps: Ops<"queue"> = {
    enqueue: (s, a) => {
        s.items.push(parseVal(arg(a, 0, "enqueue Ann")));
        return { steps: 1, trail: [`${s.items.length - 1}`] };
    },
    dequeue: (s) => {
        if (!s.items.length) fail("The queue is empty, so nobody can leave it.");
        const v = s.items.shift()!;
        return { result: v, steps: 1, trail: ["0"], note: "First in, first out: whoever waited longest leaves first." };
    },
    peek: (s) => {
        if (!s.items.length) fail("The queue is empty.");
        return { result: s.items[0], steps: 1, trail: ["0"] };
    },
    size: (s) => ({ result: s.items.length, steps: 1 }),
};

// ---------- linked list ----------
const walk = (n: number) => Array.from({ length: n }, (_, k) => `${k}`);
const listOps: Ops<"list"> = {
    insertHead: (s, a) => {
        s.items.unshift(parseVal(arg(a, 0, "insertHead 1")));
        return { steps: 1, trail: ["0"], note: "Only the head pointer changes. Nothing else moves." };
    },
    insertTail: (s, a) => {
        const n = s.items.length;
        s.items.push(parseVal(arg(a, 0, "insertTail 5")));
        return { steps: Math.max(1, n), trail: walk(n + 1), note: "With only a head pointer, you must walk the whole list to reach the end." };
    },
    insertAfter: (s, a) => {
        const x = parseVal(arg(a, 0, "insertAfter 3 4"));
        const at = s.items.findIndex((y) => eq(y, x));
        if (at < 0) fail(`No node holds ${x}.`);
        s.items.splice(at + 1, 0, parseVal(arg(a, 1, "insertAfter 3 4")));
        return { steps: at + 1, trail: walk(at + 2), note: "Walk to the node, then re-point two arrows. Nothing is shifted." };
    },
    removeHead: (s) => {
        if (!s.items.length) fail("The list is empty.");
        return { result: s.items.shift()!, steps: 1, trail: ["0"] };
    },
    remove: (s, a) => {
        const x = parseVal(arg(a, 0, "remove 3"));
        const at = s.items.findIndex((y) => eq(y, x));
        if (at < 0) fail(`No node holds ${x}.`);
        s.items.splice(at, 1);
        return { result: x, steps: at + 1, trail: walk(at + 1), note: "Walk to the node, then make the one before it skip over it." };
    },
    find: (s, a) => {
        const x = parseVal(arg(a, 0, "find 4"));
        const at = s.items.findIndex((y) => eq(y, x));
        const n = at < 0 ? s.items.length : at + 1;
        return { result: at, steps: n, trail: walk(n), note: "A list has no positions: you follow the arrows one by one." };
    },
    get: (s, a) => {
        const i = needIndex(arg(a, 0, "get 2"), s.items.length - 1, `list (it has ${s.items.length} nodes)`);
        return { result: s.items[i], steps: i + 1, trail: walk(i + 1), note: "To reach position i you follow i arrows from the head." };
    },
    reverse: (s) => {
        s.items.reverse();
        return { steps: Math.max(1, s.items.length), trail: walk(s.items.length), note: "Every arrow is turned round, one node at a time." };
    },
    size: (s) => ({ result: s.items.length, steps: 1 }),
};

// ---------- hash map ----------
/** The hash function used here: add up the letter codes, then take the remainder after dividing by the number of buckets. */
export function hashOf(key: string, size: number): number {
    const v = parseVal(key);
    if (typeof v === "number") return Math.abs(Math.trunc(v)) % size;
    let sum = 0;
    for (const ch of String(v)) sum += ch.charCodeAt(0);
    return sum % size;
}
const bucketNote = (key: string, b: number) => `"${key}" hashes to bucket ${b}.`;
const hashOps: Ops<"hash"> = {
    put: (s, a) => {
        const k = String(arg(a, 0, "put cat 1"));
        const v = parseVal(arg(a, 1, "put cat 1"));
        const b = hashOf(k, s.size);
        const chain = s.buckets[b];
        const at = chain.findIndex(([x]) => x === k);
        if (at >= 0) chain[at][1] = v;
        else chain.push([k, v]);
        return { steps: 1 + (at >= 0 ? at + 1 : chain.length - 1), trail: [`${b}`], note: `${bucketNote(k, b)} ${at >= 0 ? "The key was there, so its value was replaced." : chain.length > 1 ? "That bucket was not empty: a collision, so the pair joins the chain." : "The bucket was empty."}` };
    },
    get: (s, a) => {
        const k = String(arg(a, 0, "get cat"));
        const b = hashOf(k, s.size);
        const at = s.buckets[b].findIndex(([x]) => x === k);
        return { result: at < 0 ? null : s.buckets[b][at][1], steps: 1 + (at < 0 ? s.buckets[b].length : at + 1), trail: [`${b}`], note: `${bucketNote(k, b)} ${at < 0 ? "It is not in that bucket (null)." : "Jump to the bucket, then check the chain."}` };
    },
    has: (s, a) => {
        const k = String(arg(a, 0, "has cat"));
        const b = hashOf(k, s.size);
        const at = s.buckets[b].findIndex(([x]) => x === k);
        return { result: at >= 0, steps: 1 + (at < 0 ? s.buckets[b].length : at + 1), trail: [`${b}`] };
    },
    remove: (s, a) => {
        const k = String(arg(a, 0, "remove cat"));
        const b = hashOf(k, s.size);
        const at = s.buckets[b].findIndex(([x]) => x === k);
        if (at < 0) fail(`"${k}" is not in the map.`);
        const [[, v]] = s.buckets[b].splice(at, 1);
        return { result: v, steps: 1 + at + 1, trail: [`${b}`] };
    },
    inc: (s, a) => {
        const k = String(arg(a, 0, "inc apple"));
        const b = hashOf(k, s.size);
        const chain = s.buckets[b];
        const at = chain.findIndex(([x]) => x === k);
        if (at >= 0) chain[at][1] = Number(chain[at][1]) + 1;
        else chain.push([k, 1]);
        return { result: at >= 0 ? chain[at][1] : 1, steps: 1 + (at >= 0 ? at + 1 : chain.length - 1), trail: [`${b}`], note: "Counting: add 1 to the key's value, or start it at 1." };
    },
    resize: (s, a) => {
        const n = needIndex(arg(a, 0, "resize 11"), 1000, "range");
        if (n < 1) fail("A map needs at least 1 bucket.");
        const all = s.buckets.flat();
        s.size = n;
        s.buckets = Array.from({ length: n }, () => []);
        for (const [k, v] of all) s.buckets[hashOf(k, n)].push([k, v]);
        return { steps: all.length + 1, trail: s.buckets.map((_, i) => `${i}`), note: "Every pair was hashed again for the new number of buckets. More buckets means shorter chains." };
    },
    size: (s) => ({ result: s.buckets.reduce((p, b) => p + b.length, 0), steps: 1 }),
};

// ---------- binary search tree ----------
const nodes = (n: Node | null, out: number[] = []): number[] => {
    if (n) {
        nodes(n.l, out);
        out.push(n.v);
        nodes(n.r, out);
    }
    return out;
};
export const treeHeight = (n: Node | null): number => (n ? 1 + Math.max(treeHeight(n.l), treeHeight(n.r)) : 0);
const bstOps: Ops<"bst"> = {
    insert: (s, a) => {
        const v = needNum(arg(a, 0, "insert 8"));
        const trail: string[] = [];
        if (!s.root) {
            s.root = { v, l: null, r: null };
            return { steps: 1, trail: [`${v}`], note: "The first value becomes the root." };
        }
        let n = s.root;
        for (;;) {
            trail.push(`${n.v}`);
            if (v === n.v) return { steps: trail.length, trail, note: `${v} is already in the tree, so nothing changed.` };
            const side = v < n.v ? "l" : "r";
            if (!n[side]) {
                n[side] = { v, l: null, r: null };
                trail.push(`${v}`);
                return { steps: trail.length - 1, trail, note: `Smaller goes left, bigger goes right. ${v} became the ${side === "l" ? "left" : "right"} child of ${n.v}.` };
            }
            n = n[side]!;
        }
    },
    find: (s, a) => {
        const v = needNum(arg(a, 0, "find 6"));
        const trail: string[] = [];
        for (let n = s.root; n; n = v < n.v ? n.l : n.r) {
            trail.push(`${n.v}`);
            if (n.v === v) return { result: true, steps: trail.length, trail, note: `Found after looking at ${trail.length} node${trail.length === 1 ? "" : "s"}. Each step threw away half of what was left.` };
        }
        return { result: false, steps: Math.max(1, trail.length), trail, note: "Not in the tree." };
    },
    remove: (s, a) => {
        const v = needNum(arg(a, 0, "remove 3"));
        let steps = 0;
        const trail: string[] = [];
        const del = (n: Node | null, x: number): Node | null => {
            if (!n) return fail(`${x} is not in the tree.`);
            steps++;
            trail.push(`${n.v}`);
            if (x < n.v) n.l = del(n.l, x);
            else if (x > n.v) n.r = del(n.r, x);
            else {
                if (!n.l) return n.r;
                if (!n.r) return n.l;
                let m = n.r;
                while (m.l) {
                    m = m.l;
                    steps++;
                }
                n.v = m.v;
                n.r = del(n.r, m.v);
            }
            return n;
        };
        s.root = del(s.root, v);
        return { result: v, steps, trail };
    },
    min: (s) => {
        if (!s.root) fail("The tree is empty.");
        let n = s.root!;
        const trail = [`${n.v}`];
        while (n.l) trail.push(`${(n = n.l).v}`);
        return { result: n.v, steps: trail.length, trail, note: "The smallest value is as far left as you can go." };
    },
    max: (s) => {
        if (!s.root) fail("The tree is empty.");
        let n = s.root!;
        const trail = [`${n.v}`];
        while (n.r) trail.push(`${(n = n.r).v}`);
        return { result: n.v, steps: trail.length, trail, note: "The biggest value is as far right as you can go." };
    },
    height: (s) => ({ result: treeHeight(s.root), steps: 1 }),
    size: (s) => ({ result: nodes(s.root).length, steps: 1 }),
    inorder: (s) => {
        const out = nodes(s.root);
        return { result: out, steps: out.length, trail: out.map(String), note: "Left, then the node, then right. A search tree comes out sorted." };
    },
    preorder: (s) => {
        const out: number[] = [];
        const go = (n: Node | null): void => {
            if (!n) return;
            out.push(n.v);
            go(n.l);
            go(n.r);
        };
        go(s.root);
        return { result: out, steps: out.length, trail: out.map(String), note: "The node first, then left, then right." };
    },
    postorder: (s) => {
        const out: number[] = [];
        const go = (n: Node | null): void => {
            if (!n) return;
            go(n.l);
            go(n.r);
            out.push(n.v);
        };
        go(s.root);
        return { result: out, steps: out.length, trail: out.map(String), note: "Left, then right, then the node last." };
    },
    levelorder: (s) => {
        const out: number[] = [];
        const q = s.root ? [s.root] : [];
        while (q.length) {
            const n = q.shift()!;
            out.push(n.v);
            if (n.l) q.push(n.l);
            if (n.r) q.push(n.r);
        }
        return { result: out, steps: out.length, trail: out.map(String), note: "Row by row from the top, using a queue." };
    },
};

// ---------- min-heap ----------
const heapOps: Ops<"heap"> = {
    insert: (s, a) => {
        const v = needNum(arg(a, 0, "insert 5"));
        const h = s.items;
        h.push(v);
        let i = h.length - 1;
        let steps = 1;
        const trail = [`${i}`];
        while (i > 0) {
            const p = (i - 1) >> 1;
            steps++;
            if (h[p] <= h[i]) break;
            [h[p], h[i]] = [h[i], h[p]];
            trail.push(`${p}`);
            i = p;
        }
        return { steps, trail, note: trail.length > 1 ? `${v} moved up ${trail.length - 1} level${trail.length > 2 ? "s" : ""} (sift up) until its parent was smaller.` : `${v} stayed where it was added: its parent is smaller.` };
    },
    extractMin: (s) => {
        const h = s.items;
        if (!h.length) fail("The heap is empty.");
        const top = h[0];
        const last = h.pop()!;
        let steps = 1;
        const trail = ["0"];
        if (h.length) {
            h[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1;
                const r = l + 1;
                let m = i;
                if (l < h.length) steps++;
                if (l < h.length && h[l] < h[m]) m = l;
                if (r < h.length) steps++;
                if (r < h.length && h[r] < h[m]) m = r;
                if (m === i) break;
                [h[m], h[i]] = [h[i], h[m]];
                trail.push(`${m}`);
                i = m;
            }
        }
        return { result: top, steps, trail, note: "The smallest leaves, the last item takes its place and sinks down (sift down)." };
    },
    peek: (s) => {
        if (!s.items.length) fail("The heap is empty.");
        return { result: s.items[0], steps: 1, trail: ["0"], note: "The smallest value is always at the top." };
    },
    size: (s) => ({ result: s.items.length, steps: 1 }),
};

// ---------- graph ----------
const sortedNeighbours = (s: Extract<Struct, { kind: "graph" }>, n: string) => [...(s.adj[n] ?? [])].sort();
const mustHave = (s: Extract<Struct, { kind: "graph" }>, n: string) => (s.adj[n] ? n : fail(`There is no node ${n}. Add it with: node ${n}`));
const graphOps: Ops<"graph"> = {
    node: (s, a) => {
        const n = arg(a, 0, "node A");
        s.adj[n] ??= [];
        return { steps: 1, trail: [n] };
    },
    edge: (s, a) => {
        const x = arg(a, 0, "edge A B");
        const y = arg(a, 1, "edge A B");
        if (x === y) fail("An edge joins two different nodes.");
        s.adj[x] ??= [];
        s.adj[y] ??= [];
        if (!s.adj[x].includes(y)) s.adj[x].push(y);
        if (!s.adj[y].includes(x)) s.adj[y].push(x);
        return { steps: 1, trail: [x, y], note: "Both nodes now list each other as neighbours." };
    },
    neighbors: (s, a) => {
        const n = mustHave(s, arg(a, 0, "neighbors A"));
        return { result: sortedNeighbours(s, n), steps: 1, trail: [n] };
    },
    degree: (s, a) => {
        const n = mustHave(s, arg(a, 0, "degree A"));
        return { result: s.adj[n].length, steps: 1, trail: [n], note: "The degree is how many edges touch the node." };
    },
    bfs: (s, a) => {
        const start = mustHave(s, arg(a, 0, "bfs A"));
        const seen = new Set([start]);
        const q = [start];
        const order: string[] = [];
        while (q.length) {
            const n = q.shift()!;
            order.push(n);
            for (const m of sortedNeighbours(s, n)) {
                if (seen.has(m)) continue;
                seen.add(m);
                q.push(m);
            }
        }
        return { result: order, steps: order.length, trail: order, note: "Breadth-first: visit everything 1 step away, then 2 steps away, using a queue." };
    },
    dfs: (s, a) => {
        const start = mustHave(s, arg(a, 0, "dfs A"));
        const seen = new Set<string>();
        const order: string[] = [];
        const go = (n: string) => {
            seen.add(n);
            order.push(n);
            for (const m of sortedNeighbours(s, n)) if (!seen.has(m)) go(m);
        };
        go(start);
        return { result: order, steps: order.length, trail: order, note: "Depth-first: go as deep as you can, then back up (a stack, here the call stack)." };
    },
    path: (s, a) => {
        const from = mustHave(s, arg(a, 0, "path A E"));
        const to = mustHave(s, arg(a, 1, "path A E"));
        const parent: Record<string, string | null> = { [from]: null };
        const q = [from];
        let visited = 0;
        while (q.length) {
            const n = q.shift()!;
            visited++;
            if (n === to) break;
            for (const m of sortedNeighbours(s, n)) {
                if (m in parent) continue;
                parent[m] = n;
                q.push(m);
            }
        }
        if (!(to in parent)) return { result: null, steps: visited, note: `There is no way from ${from} to ${to}.` };
        const path: string[] = [];
        for (let n: string | null = to; n; n = parent[n]) path.unshift(n);
        return { result: path, steps: visited, trail: path, note: `The fewest edges: ${path.length - 1}. Breadth-first search finds the shortest way when every edge counts the same.` };
    },
    size: (s) => ({ result: Object.keys(s.adj).length, steps: 1 }),
};

const OPS: Record<Kind, Record<string, (s: never, a: string[]) => OpResult>> = {
    array: arrayOps as never,
    stack: stackOps as never,
    queue: queueOps as never,
    list: listOps as never,
    hash: hashOps as never,
    bst: bstOps as never,
    heap: heapOps as never,
    graph: graphOps as never,
};

/** The command names a kind of structure understands */
export const opsOf = (kind: Kind) => Object.keys(OPS[kind]);

export const KIND_NAMES: Record<Kind, string> = { array: "array", stack: "stack", queue: "queue", list: "linked list", hash: "hash map", bst: "binary search tree", heap: "min-heap", graph: "graph" };

// ---------- the lab ----------
export const fmt = (v: Out | undefined): string => (v === undefined ? "" : v === null ? "null" : Array.isArray(v) ? `[${v.join(", ")}]` : String(v));

export class Lab {
    structs: Record<string, Struct> = {};
    history: Entry[] = [];
    /** What the last command touched, to light it up */
    trail: { name: string; ids: string[] } | null = null;
    steps = 0;
    version = 0;

    constructor(specs: Record<string, Spec>) {
        for (const [name, spec] of Object.entries(specs)) this.structs[name] = build(spec);
    }

    names = () => Object.keys(this.structs);

    /** Run one command line, like `push 5` or `a.insert 1 15`. */
    exec(line: string, opts: { allowNew?: boolean } = {}): ExecResult {
        const text = line.trim();
        if (!text) return { ok: true, lines: [] };
        const tokens = text.split(/\s+/);
        try {
            if (tokens[0] === "new") {
                if (!opts.allowNew) fail("You can only make new structures in the Sandbox.");
                const [, kind, name] = tokens;
                if (!(kind in OPS)) fail(`Unknown kind "${kind}". Try one of: ${Object.keys(OPS).join(", ")}`);
                if (!name || !/^\w+$/.test(name)) fail("Give it a name, like: new stack s");
                if (this.structs[name]) fail(`There is already a structure called ${name}.`);
                this.structs[name] = build({ kind: kind as Kind } as Spec);
                this.version++;
                return { ok: true, lines: [{ kind: "info", text: `Made a new ${KIND_NAMES[kind as Kind]} called ${name}.` }] };
            }
            let name: string;
            let op: string;
            const dot = /^(\w+)\.(\w+)$/.exec(tokens[0]);
            if (dot) [, name, op] = dot;
            else {
                const names = this.names();
                if (names.length !== 1) fail(`Which one? Put its name first, like ${names[0] ?? "a"}.${tokens[0]}. You have: ${names.join(", ")}`);
                [name, op] = [names[0], tokens[0]];
            }
            const s = this.structs[name];
            if (!s) return fail(`There is no structure called ${name}. You have: ${this.names().join(", ")}`);
            const fn = OPS[s.kind][op];
            if (!fn) return fail(`A ${KIND_NAMES[s.kind]} does not have "${op}". Try: ${opsOf(s.kind).join(", ")}`);
            const args = tokens.slice(1);
            const r = (fn as (s: Struct, a: string[]) => OpResult)(s, args);
            const entry: Entry = { name, op, args, result: r.result, steps: r.steps };
            this.history.push(entry);
            this.steps += r.steps;
            this.trail = { name, ids: r.trail ?? [] };
            this.version++;
            const lines: Line[] = [];
            if (r.result !== undefined) lines.push({ kind: "out", text: `→ ${fmt(r.result)}` });
            lines.push({ kind: "info", text: `⏱ ${r.steps} step${r.steps === 1 ? "" : "s"}${r.note ? ` · ${r.note}` : ""}` });
            return { ok: true, lines, entry };
        } catch (e) {
            if (e instanceof LabError) return { ok: false, lines: [{ kind: "err", text: e.message }] };
            throw e;
        }
    }
}

export const itemsOf = (s: Struct | undefined): Val[] => (s && "items" in s ? s.items : []);
export const bstRoot = (s: Struct | undefined) => (s?.kind === "bst" ? (s.root?.v ?? null) : null);
/** A hash map's pairs as a plain object */
export const hashEntries = (s: Struct | undefined): Record<string, Val> => (s?.kind === "hash" ? Object.fromEntries(s.buckets.flat()) : {});
export const bstValues = (s: Struct | undefined) => (s?.kind === "bst" ? nodes(s.root) : []);
export const bstHeight = (s: Struct | undefined) => (s?.kind === "bst" ? treeHeight(s.root) : 0);
export const hashBuckets = (s: Struct | undefined) => (s?.kind === "hash" ? s.buckets : []);
export const graphEdges = (s: Struct | undefined): [string, string][] => (s?.kind === "graph" ? Object.keys(s.adj).flatMap((a) => s.adj[a].filter((b) => a < b).map((b) => [a, b] as [string, string])) : []);

/** The last command of this kind that was run */
export const lastOp = (lab: Lab, op: string, name?: string) => [...lab.history].reverse().find((e) => e.op === op && (name === undefined || e.name === name));
export const allOps = (lab: Lab, op: string, name?: string) => lab.history.filter((e) => e.op === op && (name === undefined || e.name === name));
