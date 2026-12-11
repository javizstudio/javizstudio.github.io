// Lists and keys, and batched state updates. Two small models of how React matches things up.

// ---------- keys ----------

export type KeyMode = "index" | "id" | "random";

/** One row on the screen. `ticked` is the state inside the row (a checkbox). `instance` identifies the live row. */
export type Row = { key: string; item: string; ticked: boolean; instance: number };

export type ListState = { items: string[]; rows: Row[]; nextInstance: number; renders: number };

export const START_ITEMS = ["Apple", "Banana", "Cherry"];
export const TICKED_ITEM = "Banana";

/**
 * React keeps a row's state when the same key appears again in the same place in the tree.
 * A row whose key is new starts again with fresh state (it is mounted). A row whose key is gone is unmounted.
 */
export function reconcile(prev: ListState, items: string[], mode: KeyMode): ListState & { reused: number; mounted: number; unmounted: number } {
    const renders = prev.renders + 1;
    const keys = items.map((it, i) => (mode === "index" ? String(i) : mode === "id" ? it : `r${renders}-${i}`));
    const old = new Map(prev.rows.map((r) => [r.key, r]));
    let next = prev.nextInstance;
    let reused = 0;
    let mounted = 0;
    const rows = items.map((item, i) => {
        const hit = old.get(keys[i]);
        if (hit) {
            reused++;
            return { key: keys[i], item, ticked: hit.ticked, instance: hit.instance };
        }
        mounted++;
        return { key: keys[i], item, ticked: false, instance: next++ };
    });
    const unmounted = prev.rows.filter((r) => !keys.includes(r.key)).length;
    return { items, rows, nextInstance: next, renders, reused, mounted, unmounted };
}

export function startList(mode: KeyMode): ListState {
    const base: ListState = { items: START_ITEMS, rows: [], nextInstance: 1, renders: 0 };
    const first = reconcile(base, START_ITEMS, mode);
    // the player ticked Banana before anything else happens
    const rows = first.rows.map((r) => (r.item === TICKED_ITEM ? { ...r, ticked: true } : r));
    return { items: first.items, rows, nextInstance: first.nextInstance, renders: first.renders };
}

export type ListEvent = "remove" | "addtop" | "rerender";
export const LIST_EVENTS: { id: ListEvent; label: string }[] = [
    { id: "remove", label: "🗑 Remove the first item" },
    { id: "addtop", label: "➕ Add Mango on top" },
    { id: "rerender", label: "🔁 Render again (nothing changed)" },
];

export function applyListEvent(prev: ListState, ev: ListEvent, mode: KeyMode) {
    const items = ev === "remove" ? prev.items.slice(1) : ev === "addtop" ? ["Mango", ...prev.items] : prev.items;
    return reconcile(prev, items, mode);
}

/** The items whose row shows a tick */
export const tickedItems = (s: ListState) => s.rows.filter((r) => r.ticked).map((r) => r.item);

// ---------- batched updates ----------

/** setCount(count + 1) uses the count from this render. setCount(c => c + 1) uses the latest queued value. */
export type BatchOp = { kind: "value"; delta: number } | { kind: "updater"; delta: number };

/** What the count is after React has processed every setter called in one event handler. */
export function runBatch(start: number, ops: BatchOp[]): number {
    let cur = start;
    for (const op of ops) cur = op.kind === "value" ? start + op.delta : cur + op.delta;
    return cur;
}

export type ListStep = { event: ListEvent; mode: KeyMode; state: ListState; mounted: number; unmounted: number; reused: number };

/** Run a list of events from the start. Used by the game screen and the tests. */
export function simulateList(mode: KeyMode, events: ListEvent[]): ListStep[] {
    let cur = startList(mode);
    const out: ListStep[] = [];
    for (const ev of events) {
        const r = applyListEvent(cur, ev, mode);
        cur = { items: r.items, rows: r.rows, nextInstance: r.nextInstance, renders: r.renders };
        out.push({ event: ev, mode, state: cur, mounted: r.mounted, unmounted: r.unmounted, reused: r.reused });
    }
    return out;
}
