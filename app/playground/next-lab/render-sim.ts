// A tiny simulated React renderer. It answers one question: after something changes, which components render again, and why?
//
// What it models (simplified, but the rules are React's):
// - A component renders when it mounts, when its own state changes, when its parent renders (unless it is wrapped in memo
//   and its props are equal), and when a context value it reads changes.
// - memo compares props one by one. A function created inline gets a new identity on every render of its parent.
// - Effects run after render. Their dependency list decides if they run again. A cleanup runs before the next run and on unmount.
// - Setting state to the same value does nothing. Setting different state in an effect renders again, and that can loop.
// - A component that is hidden is unmounted: its state is lost and its effect cleanups run.
// - A ref changes a value without any render.
import type { Val } from "./types";

export type PropSpec = { from: string } | { lit: Val } | { fn: true; stable?: boolean };

export type EffectSpec = {
    id: string;
    /** "every" = no dependency array, "mount" = [], or a list of state keys ("Node.var") and props ("prop:name") */
    deps: "every" | "mount" | string[];
    /** The effect calls a state setter */
    sets?: { key: string; op: "inc" | "set"; value?: Val };
    /** The effect opens a connection or a listener */
    subscribes?: boolean;
    /** The effect returns a cleanup function that closes it */
    cleanup?: boolean;
};

export type CNode = {
    /** Unique, also the name shown in the tree */
    id: string;
    /** State owned by this component. The key of a variable is `${id}.${name}`. */
    state?: Record<string, Val>;
    /** Refs: the same keys, but changing them never renders */
    refs?: Record<string, Val>;
    props?: Record<string, PropSpec>;
    memo?: boolean;
    /** This component is a context provider for the value at this state key */
    provides?: string;
    /** This component reads the context value at this state key */
    consumes?: string;
    /** Only shown while the value at this key is truthy */
    showIf?: string;
    effects?: EffectSpec[];
    children?: CNode[];
};

export type SimEvent = {
    id: string;
    label: string;
    /** Which value changes */
    key: string;
    op: "inc" | "set" | "toggle";
    value?: Val;
    /** The key is a ref, so nothing renders */
    ref?: boolean;
};

export type Reason = "mount" | "state" | "parent" | "context";

export type RenderResult = {
    event: string;
    /** Components that rendered, in order, each once */
    rendered: string[];
    reasons: Record<string, Reason>;
    /** How many times each one rendered in this event (more than 1 means extra passes) */
    renderCounts: Record<string, number>;
    /** memo components that were reached, compared their props and skipped */
    skipped: string[];
    mounted: string[];
    unmounted: string[];
    effectsRun: string[];
    cleanupsRun: string[];
    /** Open connections after this event */
    activeSubs: number;
    passes: number;
    /** React would stop with "Maximum update depth exceeded" */
    loop: boolean;
    /** The new value was the same as the old one, so nothing happened */
    bailed: boolean;
    values: Record<string, Val>;
};

export const MAX_PASSES = 50;

export type World = {
    root: CNode;
    nodes: Map<string, CNode>;
    initial: Record<string, Val>;
    values: Record<string, Val>;
    mounted: Set<string>;
    lastProps: Record<string, Record<string, string>>;
    renderCount: Record<string, number>;
    effectDeps: Record<string, string>;
    effectOpen: Record<string, boolean>;
    subs: number;
};

export function flatten(root: CNode): CNode[] {
    const out: CNode[] = [];
    const go = (n: CNode) => {
        out.push(n);
        n.children?.forEach(go);
    };
    go(root);
    return out;
}

export function createWorld(root: CNode): World {
    const nodes = new Map<string, CNode>();
    const initial: Record<string, Val> = {};
    for (const n of flatten(root)) {
        if (nodes.has(n.id)) throw new Error(`duplicate component id ${n.id}`);
        nodes.set(n.id, n);
        for (const [k, v] of Object.entries(n.state ?? {})) initial[`${n.id}.${k}`] = v;
        for (const [k, v] of Object.entries(n.refs ?? {})) initial[`${n.id}.${k}`] = v;
    }
    return { root, nodes, initial, values: { ...initial }, mounted: new Set(), lastProps: {}, renderCount: {}, effectDeps: {}, effectOpen: {}, subs: 0 };
}

const blank = (event: string): RenderResult => ({
    event,
    rendered: [],
    reasons: {},
    renderCounts: {},
    skipped: [],
    mounted: [],
    unmounted: [],
    effectsRun: [],
    cleanupsRun: [],
    activeSubs: 0,
    passes: 0,
    loop: false,
    bailed: false,
    values: {},
});

function resolveProps(w: World, node: CNode, parentId: string | null): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [name, spec] of Object.entries(node.props ?? {})) {
        if ("from" in spec) out[name] = String(w.values[spec.from]);
        else if ("lit" in spec) out[name] = String(spec.lit);
        else out[name] = spec.stable ? "fn#stable" : `fn#${parentId ? (w.renderCount[parentId] ?? 0) : 0}`;
    }
    return out;
}

const sameProps = (a: Record<string, string> | undefined, b: Record<string, string>) => {
    if (!a) return false;
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

function depKey(w: World, node: CNode, d: string): string {
    if (d.startsWith("prop:")) return w.lastProps[node.id]?.[d.slice(5)] ?? "";
    return String(w.values[d]);
}

function unmountSubtree(w: World, node: CNode, res: RenderResult) {
    for (const n of node.children ?? []) unmountSubtree(w, n, res);
    if (!w.mounted.has(node.id)) return;
    for (const e of node.effects ?? []) {
        const k = `${node.id}:${e.id}`;
        if (w.effectOpen[k] && e.cleanup) {
            w.subs--;
            res.cleanupsRun.push(`${node.id}:${e.id}`);
        }
        delete w.effectOpen[k];
        delete w.effectDeps[k];
    }
    w.mounted.delete(node.id);
    delete w.lastProps[node.id];
    for (const k of Object.keys(w.initial)) if (k.startsWith(`${node.id}.`)) w.values[k] = w.initial[k];
    res.unmounted.push(node.id);
}

/** One render pass followed by the effects it triggers. Returns the state keys the effects changed. */
function pass(w: World, dirty: Set<string>, res: RenderResult): Set<string> {
    const renderedNow: { node: CNode; mountedNow: boolean }[] = [];

    const walk = (node: CNode, parentRendered: boolean, parentId: string | null) => {
        const visible = !node.showIf || Boolean(w.values[node.showIf]);
        if (!visible) {
            unmountSubtree(w, node, res);
            return;
        }
        const isMount = !w.mounted.has(node.id);
        const ownDirty = Object.keys(node.state ?? {}).some((k) => dirty.has(`${node.id}.${k}`));
        const ctxDirty = !!node.consumes && dirty.has(node.consumes);
        const propsNow = resolveProps(w, node, parentId);
        let reason: Reason | null = null;
        if (isMount) reason = "mount";
        else if (ownDirty) reason = "state";
        else if (parentRendered) {
            if (node.memo && sameProps(w.lastProps[node.id], propsNow)) {
                if (ctxDirty) reason = "context";
                else if (!res.skipped.includes(node.id)) res.skipped.push(node.id);
            } else reason = "parent";
        } else if (ctxDirty) reason = "context";

        if (reason) {
            w.renderCount[node.id] = (w.renderCount[node.id] ?? 0) + 1;
            res.renderCounts[node.id] = (res.renderCounts[node.id] ?? 0) + 1;
            if (!res.rendered.includes(node.id)) {
                res.rendered.push(node.id);
                res.reasons[node.id] = reason;
            }
            if (isMount && !res.mounted.includes(node.id)) res.mounted.push(node.id);
            w.lastProps[node.id] = propsNow;
            w.mounted.add(node.id);
            renderedNow.push({ node, mountedNow: isMount });
        }
        for (const c of node.children ?? []) walk(c, reason !== null, node.id);
    };
    walk(w.root, false, null);

    // commit: effects of the components that rendered
    const next = new Set<string>();
    for (const { node, mountedNow } of renderedNow) {
        for (const e of node.effects ?? []) {
            const k = `${node.id}:${e.id}`;
            const snap = Array.isArray(e.deps) ? e.deps.map((d) => depKey(w, node, d)).join("|") : "";
            const run = mountedNow || e.deps === "every" || (Array.isArray(e.deps) && snap !== w.effectDeps[k]);
            if (!run) continue;
            if (w.effectOpen[k] && e.cleanup) {
                w.subs--;
                w.effectOpen[k] = false;
                res.cleanupsRun.push(k);
            }
            w.effectDeps[k] = snap;
            res.effectsRun.push(k);
            if (e.subscribes) {
                w.subs++;
                w.effectOpen[k] = true;
            }
            if (e.sets) {
                const old = w.values[e.sets.key];
                const to = e.sets.op === "inc" ? Number(old) + 1 : (e.sets.value as Val);
                if (!Object.is(old, to)) {
                    w.values[e.sets.key] = to;
                    next.add(e.sets.key);
                }
            }
        }
    }
    return next;
}

function settle(w: World, first: Set<string>, res: RenderResult) {
    let dirty = first;
    let n = 0;
    do {
        if (++n > MAX_PASSES) {
            res.loop = true;
            break;
        }
        dirty = pass(w, dirty, res);
    } while (dirty.size);
    res.passes = Math.min(n, MAX_PASSES);
}

const finish = (w: World, res: RenderResult) => {
    res.activeSubs = w.subs;
    res.values = { ...w.values };
    return res;
};

/** First render of the whole tree. */
export function mountWorld(w: World): RenderResult {
    const res = blank("mount");
    settle(w, new Set(), res);
    return finish(w, res);
}

/** Do one thing: set state, toggle it, or change a ref. */
export function fire(w: World, ev: SimEvent): RenderResult {
    const res = blank(ev.id);
    const owner = ev.key.split(".")[0];
    if (!w.mounted.has(owner)) {
        res.bailed = true;
        return finish(w, res);
    }
    const old = w.values[ev.key];
    const to = ev.op === "inc" ? Number(old) + 1 : ev.op === "toggle" ? !old : (ev.value as Val);
    if (Object.is(old, to)) {
        res.bailed = true;
        return finish(w, res);
    }
    w.values[ev.key] = to;
    if (!ev.ref) settle(w, new Set([ev.key]), res);
    return finish(w, res);
}

/** Build the world, mount it, then fire the named events one after the other. */
export function runEvents(root: CNode, events: SimEvent[], ids: string[]): { mount: RenderResult; history: RenderResult[]; world: World } {
    const world = createWorld(root);
    const mount = mountWorld(world);
    const history: RenderResult[] = [];
    for (const id of ids) {
        const ev = events.find((e) => e.id === id);
        if (!ev) throw new Error(`no event ${id}`);
        history.push(fire(world, ev));
    }
    return { mount, history, world };
}

// ---------- drawing the tree ----------

export type Placed = { id: string; x: number; y: number; depth: number; parent: string | null };

/** Tidy tree: leaves get a column each, parents sit in the middle of their children. Only components that are shown get a place. */
export function layoutTree(root: CNode, visible: (n: CNode) => boolean, colW = 1, rowH = 1): { placed: Placed[]; width: number; height: number } {
    const placed: Placed[] = [];
    let col = 0;
    let maxDepth = 0;
    const go = (n: CNode, depth: number, parent: string | null): number => {
        maxDepth = Math.max(maxDepth, depth);
        const kids = (n.children ?? []).filter(visible);
        let x: number;
        const at = placed.length;
        placed.push({ id: n.id, x: 0, y: depth * rowH, depth, parent });
        if (!kids.length) x = col++ * colW;
        else {
            const xs = kids.map((k) => go(k, depth + 1, n.id));
            x = (xs[0] + xs[xs.length - 1]) / 2;
        }
        placed[at].x = x;
        return x;
    };
    go(root, 0, null);
    return { placed, width: Math.max(col, 1) * colW, height: (maxDepth + 1) * rowH };
}

// ---------- telling the player what happened ----------

const WHY: Record<Reason, string> = { mount: "first render", state: "its own state changed", parent: "its parent rendered", context: "a context value it reads changed" };

export function describeResult(r: RenderResult, label?: string): string[] {
    const out: string[] = [];
    if (r.event === "mount") out.push("The page opens. Every component renders once.");
    else if (label) out.push(`You pressed: ${label}`);
    if (r.bailed) {
        out.push("Nothing happened: the new value is the same as the old one, or the component is not on screen.");
        return out;
    }
    if (r.rendered.length) out.push(`Rendered: ${r.rendered.map((id) => `${id} (${WHY[r.reasons[id]]}${(r.renderCounts[id] ?? 1) > 1 ? `, ${r.renderCounts[id]} times` : ""})`).join("; ")}.`);
    else if (r.event !== "mount") out.push("Rendered: nothing. The value changed, but React was not asked to draw again.");
    if (r.skipped.length) out.push(`Skipped by memo: ${r.skipped.join(", ")}. Its props were equal, so React reused the last result.`);
    if (r.unmounted.length) out.push(`Removed from the page: ${r.unmounted.join(", ")}. Its state is gone.`);
    if (r.cleanupsRun.length) out.push(`Cleanups ran: ${r.cleanupsRun.join(", ")}.`);
    if (r.effectsRun.length) out.push(`Effects ran after render: ${r.effectsRun.join(", ")}.`);
    if (r.activeSubs > 0 || r.effectsRun.length || r.cleanupsRun.length) out.push(`Open connections now: ${r.activeSubs}.`);
    if (r.loop) out.push(`🔥 Too many re-renders! After ${MAX_PASSES} passes React stops with "Maximum update depth exceeded".`);
    else if (r.passes > 1) out.push(`It took ${r.passes} render passes, because an effect set state.`);
    return out;
}
