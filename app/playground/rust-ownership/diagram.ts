// Data for the two pictures: (1) bars along the code lines (who owns what, and how long each borrow lives),
// and (2) a stack and heap view at one line of the code. Pure functions, no React.

import type { CheckResult } from "./check";
import type { FlowInfo } from "./flow";

export type Bar = {
    key: string;
    kind: "owner" | "shared" | "mut";
    label: string;
    from: number;
    to: number;
    /** lines where the value is moved out */
    moved: number[];
    conflict: boolean;
    col: number;
};

export type CodeView = { lines: string[]; errorLines: number[]; bars: Bar[]; cols: number };

/** Bars for every owner and every borrow, placed in columns so that bars on the same lines do not overlap */
export function codeView(res: CheckResult, src: string): CodeView {
    const lines = src.replace(/\n$/, "").split("\n");
    const bars: Bar[] = [];
    const errorLines = new Set<number>();
    for (const f of res.flows) {
        for (const l of f.errorLines) errorLines.add(l);
        for (const v of f.varBars) {
            bars.push({ key: `${f.fn.name}:${v.id}`, kind: "owner", label: v.name, from: v.declLine, to: Math.max(v.declLine, v.endLine), moved: v.movedLines, conflict: false, col: 0 });
        }
        for (const b of f.loanBars) {
            if (b.toLine === b.fromLine && !b.used && !b.conflict) continue;
            bars.push({ key: `${f.fn.name}:L${b.loan}`, kind: b.mut ? "mut" : "shared", label: `${b.mut ? "&mut " : "&"}${b.place}`, from: b.fromLine, to: b.toLine, moved: [], conflict: !!b.conflict, col: 0 });
        }
    }
    bars.sort((a, b) => a.from - b.from || b.to - a.to);
    const ends: number[] = [];
    for (const b of bars) {
        let c = ends.findIndex((e) => e < b.from);
        if (c < 0) {
            c = ends.length;
            ends.push(0);
        }
        ends[c] = b.to;
        b.col = c;
    }
    return { lines, errorLines: [...errorLines].sort((a, b) => a - b), bars, cols: ends.length };
}

// ---------------------------------------------------------------- stack and heap

export type FieldBox = { name: string; ty: string; moved: boolean; heap?: string };
export type StackBox = {
    id: string;
    name: string;
    ty: string;
    mut: boolean;
    /** the whole value was moved out */
    moved: boolean;
    uninit: boolean;
    val?: string;
    /** heap object this variable owns directly */
    heap?: string;
    fields: FieldBox[];
    isRef: boolean;
    live: boolean;
};
export type HeapBox = { id: string; kind: string; label: string; owners: string[] };
export type BorrowArrow = { from: string; to: string; mut: boolean; live: boolean };
export type Snap = { line: number; fn: string; stack: StackBox[]; heap: HeapBox[]; borrows: BorrowArrow[]; moves: { from: string; to: string }[] };

const isRefTy = (t: string) => t.startsWith("&") || /<'/.test(t);

function snapFor(info: FlowInfo, line: number) {
    let best: FlowInfo["snaps"][number] | undefined;
    for (const s of info.snaps) if (s.line > line && (!best || s.line < best.line)) best = s;
    return best;
}

/** The function that contains this line, if any */
export function fnAtLine(res: CheckResult, line: number): FlowInfo | undefined {
    return res.flows.find((f) => line >= f.lines[0] && line <= f.lines[1]);
}

/** What the stack and heap look like just after this line has run */
export function snapshotAt(res: CheckResult, src: string, line: number): Snap | null {
    const info = fnAtLine(res, line);
    if (!info) return null;
    const fn = info.fn;
    const sn = snapFor(info, line);
    const moved = sn?.before.moved ?? new Map<string, Set<number>>();
    const holds = sn?.before.holds ?? new Map<string, Set<string>>();
    const live = sn?.live ?? new Set<string>();
    // replay the heap bindings in source order
    const heapOf = new Map<string, Record<string, string>>();
    const vals = new Map<string, string>();
    const lineOfAct = (s: number) => src.slice(0, s).split("\n").length;
    const acts: { line: number; act: (typeof fn.blocks)[number]["acts"][number] }[] = [];
    for (const b of fn.blocks) for (const a of b.acts) if (a.span.e > a.span.s) acts.push({ line: lineOfAct(a.span.s), act: a });
    acts.sort((x, y) => x.line - y.line);
    const movedHeap = new Map<string, string>();
    for (const { line: l, act } of acts) {
        if (l > line) break;
        if (act.k === "init") {
            heapOf.set(act.v, act.heap ?? {});
            if (act.val !== undefined) vals.set(act.v, act.val);
            else vals.delete(act.v);
        } else if (act.k === "assign" && !act.place.proj.length && act.heap) heapOf.set(act.place.root, act.heap);
        else if (act.k === "move" && !act.place.proj.length) movedHeap.set(act.place.root, "");
    }
    void movedHeap;
    const stack: StackBox[] = [];
    const inScope = info.varBars.filter((v) => v.declLine <= line && line <= v.endLine);
    for (const vb of inScope) {
        const v = fn.vars.get(vb.id)!;
        const m = moved.get(v.id);
        const wholeMoved = !!m && [...m].some((x) => x >= 0);
        const uninit = !!m && m.has(-1) && m.size === 1;
        const tyName = vb.ty;
        const stName = tyName.replace(/<.*$/, "");
        const sfields = res.structs[stName];
        const h = heapOf.get(v.id) ?? {};
        const fields: FieldBox[] = [];
        if (sfields && !tyName.startsWith("&")) {
            for (const f of sfields) {
                const fm = moved.get(`${v.id}.${f.name}`);
                fields.push({ name: f.name, ty: f.ty, moved: wholeMoved || (!!fm && [...fm].some((x) => x >= 0)), heap: h[f.name] });
            }
        }
        stack.push({ id: v.id, name: v.name, ty: tyName, mut: v.mut, moved: wholeMoved, uninit, val: vals.get(v.id), heap: h[""], fields, isRef: isRefTy(tyName), live: live.has(v.id) || !isRefTy(tyName) });
    }
    // heap objects that are owned by something visible
    const heap: HeapBox[] = [];
    const ids = new Set<string>();
    for (const b of stack) {
        if (b.moved || b.uninit) continue;
        if (b.heap) ids.add(b.heap);
        for (const f of b.fields) if (f.heap && !f.moved) ids.add(f.heap);
    }
    for (const id of ids) {
        const a = fn.allocs.find((x) => x.id === id);
        if (!a) continue;
        const owners: string[] = [];
        for (const b of stack) {
            if (b.moved || b.uninit) continue;
            if (b.heap === id) owners.push(b.name);
            for (const f of b.fields) if (f.heap === id && !f.moved) owners.push(`${b.name}.${f.name}`);
        }
        heap.push({ id, kind: a.kind, label: a.label, owners });
    }
    // borrows: a reference variable that holds a loan on another variable
    const borrows: BorrowArrow[] = [];
    const seen = new Set<string>();
    for (const b of stack) {
        if (!b.isRef || b.moved) continue;
        for (const t of holds.get(b.id) ?? []) {
            if (t[0] !== "L") continue;
            const loan = fn.loans[Number(t.slice(1))];
            const target = stack.find((s) => s.id === loan.place.root);
            if (!target || target.id === b.id) continue;
            const key = `${b.id}>${target.id}>${loan.mut}`;
            if (seen.has(key)) continue;
            seen.add(key);
            borrows.push({ from: b.id, to: target.id, mut: loan.mut, live: b.live });
        }
    }
    const movesList: { from: string; to: string }[] = [];
    return { line, fn: fn.name, stack, heap, borrows, moves: movesList };
}

/** The line to show first: the first error, or the last line of main */
export function defaultLine(res: CheckResult, src: string): number {
    const err = res.flows.flatMap((f) => f.errorLines)[0];
    if (err) return err;
    const f = res.flows.find((x) => x.fn.name === "main") ?? res.flows[0];
    void src;
    return f ? Math.max(f.lines[0], f.lines[1] - 1) : 1;
}
