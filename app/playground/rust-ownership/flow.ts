// Flow analysis: liveness (so a borrow ends at its last use, like non-lexical lifetimes in real Rust),
// moves, and loans. This is where E0382, E0499, E0502, E0505, E0506, E0597, E0384 ... are found.

import type { Diag, Label } from "./diag";
import { lineOf } from "./diag";
import type { Act, FnIR, Place, Proj, Src, VarInfo } from "./ir";
import { defs, placeKey, uses } from "./ir";
import type { Span } from "./lang";
import { isAnon, tyStr, type Ty } from "./types";

type State = { moved: Map<string, Set<number>>; holds: Map<string, Set<string>>; maybeInit: Set<string> };
type Flat = { b: number; i: number; act: Act };

export type LoanBar = { loan: number; mut: boolean; place: string; fromLine: number; toLine: number; used: boolean; conflict?: boolean };
export type VarBar = { id: string; name: string; ty: string; mut: boolean; declLine: number; endLine: number; movedLines: number[]; param: boolean };
export type Snapshot = { moved: Map<string, Set<number>>; holds: Map<string, Set<string>> };
export type FlowInfo = { fn: FnIR; loanBars: LoanBar[]; varBars: VarBar[]; errorLines: number[]; snaps: { line: number; act: Act; before: Snapshot; live: Set<string> }[]; lines: [number, number] };

const cloneState = (s: State): State => ({
    moved: new Map([...s.moved].map(([k, v]) => [k, new Set(v)])),
    holds: new Map([...s.holds].map(([k, v]) => [k, new Set(v)])),
    maybeInit: new Set(s.maybeInit),
});

function mergeInto(into: State, from: State): boolean {
    let changed = false;
    for (const [k, v] of from.moved) {
        let t = into.moved.get(k);
        if (!t) {
            t = new Set();
            into.moved.set(k, t);
            changed = true;
        }
        for (const x of v)
            if (!t.has(x)) {
                t.add(x);
                changed = true;
            }
    }
    for (const [k, v] of from.holds) {
        let t = into.holds.get(k);
        if (!t) {
            t = new Set();
            into.holds.set(k, t);
            changed = true;
        }
        for (const x of v)
            if (!t.has(x)) {
                t.add(x);
                changed = true;
            }
    }
    for (const v of from.maybeInit)
        if (!into.maybeInit.has(v)) {
            into.maybeInit.add(v);
            changed = true;
        }
    return changed;
}

const sameProj = (a: Proj, b: Proj) => (a.k === "field" && b.k === "field" ? a.name === b.name : a.k === "deref" && b.k === "deref");
function overlap(a: Place, b: Place): boolean {
    if (a.root !== b.root) return false;
    const n = Math.min(a.proj.length, b.proj.length);
    for (let i = 0; i < n; i++) if (!sameProj(a.proj[i], b.proj[i])) return false;
    return true;
}
/** the loan reaches the data through a pointer, so overwriting or dropping the pointer itself does not invalidate it */
const throughPointer = (loan: Place, access: Place) => loan.proj.slice(access.proj.length).some((p) => p.k === "deref" && p.via !== "box");

export function analyzeFn(fn: FnIR, src: string): { diags: Diag[]; info: FlowInfo } {
    const diags: Diag[] = [];
    const flat: Flat[] = [];
    const moveActs = new Map<number, Extract<Act, { k: "move" }>>();
    fn.blocks.forEach((blk, b) =>
        blk.acts.forEach((act, i) => {
            flat.push({ b, i, act });
            if (act.k === "move") moveActs.set(act.id, act);
        }),
    );
    const nb = fn.blocks.length;
    const name = (id: string) => fn.vars.get(id)?.display ?? fn.vars.get(id)?.name ?? id;

    function placeStr(p: Place): string {
        let s = name(p.root);
        for (let i = 0; i < p.proj.length; i++) {
            const x = p.proj[i];
            if (x.k === "field") s += "." + x.name;
            else if (x.index) continue;
            else if (p.proj[i + 1]?.k === "field") continue;
            else s = "*" + s;
        }
        return s;
    }

    // ---------------------------------------------------------------- liveness
    const liveIn: Set<string>[][] = fn.blocks.map((b) => b.acts.map(() => new Set<string>()));
    const blockIn: Set<string>[] = fn.blocks.map(() => new Set());
    {
        let changed = true;
        let guard = 0;
        while (changed && guard++ < 200) {
            changed = false;
            for (let b = nb - 1; b >= 0; b--) {
                const live = new Set<string>();
                for (const s of fn.blocks[b].succ) for (const v of blockIn[s]) live.add(v);
                const acts = fn.blocks[b].acts;
                for (let i = acts.length - 1; i >= 0; i--) {
                    const d = defs(acts[i]);
                    if (d) live.delete(d);
                    for (const u of uses(acts[i])) live.add(u);
                    liveIn[b][i] = new Set(live);
                }
                if (live.size !== blockIn[b].size || [...live].some((v) => !blockIn[b].has(v))) {
                    blockIn[b] = live;
                    changed = true;
                }
            }
        }
    }

    // ---------------------------------------------------------------- forward state
    const resolve = (srcs: Src[], st: State): Set<string> => {
        const out = new Set<string>();
        for (const s of srcs) {
            if (s.k === "loan") out.add(`L${s.id}`);
            else for (const t of st.holds.get(s.v) ?? []) out.add(t);
        }
        return out;
    };
    const isPrefixKey = (a: string, b: string) => b === a || b.startsWith(a + ".") || b.startsWith(a + "*");
    function transfer(act: Act, st: State) {
        switch (act.k) {
            case "move": {
                if (act.place.proj.some((p) => p.k === "deref" && p.via !== "box")) break;
                const key = placeKey(act.place);
                const t = st.moved.get(key) ?? new Set();
                t.add(act.id);
                st.moved.set(key, t);
                break;
            }
            case "init":
                for (const k of [...st.moved.keys()]) if (isPrefixKey(act.v, k)) st.moved.delete(k);
                st.maybeInit.add(act.v);
                st.holds.delete(act.v);
                break;
            case "decl":
                st.moved.set(act.v, new Set([-1]));
                st.holds.delete(act.v);
                break;
            case "assign": {
                const key = placeKey(act.place);
                for (const k of [...st.moved.keys()]) if (isPrefixKey(key, k)) st.moved.delete(k);
                if (!act.place.proj.length) st.maybeInit.add(act.place.root);
                break;
            }
            case "set": {
                const r = resolve(act.srcs, st);
                if (act.weak) {
                    const t = st.holds.get(act.v) ?? new Set();
                    for (const x of r) t.add(x);
                    st.holds.set(act.v, t);
                } else st.holds.set(act.v, r);
                break;
            }
        }
    }

    const entry: State = { moved: new Map(), holds: new Map(), maybeInit: new Set() };
    for (const p of fn.params) {
        entry.maybeInit.add(p);
        if (fn.vars.get(p)!.lts.length) entry.holds.set(p, new Set([`E:${p}`]));
    }
    const inState: (State | undefined)[] = fn.blocks.map(() => undefined);
    inState[0] = entry;
    {
        const work = [0];
        let guard = 0;
        while (work.length && guard++ < 5000) {
            const b = work.shift()!;
            const st = cloneState(inState[b]!);
            for (const a of fn.blocks[b].acts) transfer(a, st);
            for (const s of fn.blocks[b].succ) {
                if (!inState[s]) {
                    inState[s] = cloneState(st);
                    work.push(s);
                } else if (mergeInto(inState[s]!, st) && !work.includes(s)) work.push(s);
            }
        }
    }

    // ---------------------------------------------------------------- checking
    const reported = new Set<string>();
    const errorLines = new Set<number>();
    const loanActive = new Map<number, Set<number>>();
    const snaps: FlowInfo["snaps"] = [];
    const lineOfSpan = (s: Span) => lineOf(src, s.s);
    const push = (d: Diag, key: string) => {
        if (reported.has(key)) return;
        reported.add(key);
        diags.push(d);
        for (const l of d.labels) if (l.primary) errorLines.add(lineOfSpan(l.span));
    };
    const real = (s: Span) => s.e > s.s;

    /** The first later use of one of the holder variables, in source order */
    function laterUse(holders: string[], after: Span): Span | undefined {
        let best: Span | undefined;
        let first: Span | undefined;
        for (const f of flat) {
            const a = f.act;
            if (a.k === "set") continue;
            const us = uses(a);
            const hit = holders.find((h) => us.includes(h));
            if (!hit) continue;
            let sp = a.k === "borrow" && a.useSpan ? a.useSpan : a.span;
            // a temporary that carries an argument: point at the argument that was set into it
            if (a.k === "use" || a.k === "ret") {
                const setter = flat.find((g) => g.act.k === "set" && holders.includes(g.act.v) && g.act.v === hit && real(g.act.span));
                if (setter && a.k === "use") sp = setter.act.span;
            }
            if (!real(sp)) continue;
            if (!first || sp.s < first.s) first = sp;
            if (sp.s > after.e - 1 && (!best || sp.s < best.s)) best = sp;
        }
        return best ?? first;
    }

    const kindWord = (m: boolean) => (m ? "mutable" : "immutable");

    function checkInit(place: Place, span: Span, how: "use" | "borrow", st: State, macro: boolean) {
        const key = placeKey(place);
        for (const [mk, ids] of st.moved) {
            if (!(isPrefixKey(mk, key) || isPrefixKey(key, mk))) continue;
            const partial = mk.length > key.length && isPrefixKey(key, mk);
            const v = fn.vars.get(place.root);
            if (v?.temp && place.root === "$err") return;
            const uninit = ids.has(-1);
            const dedupe = `init:${mk}`;
            if (uninit && ids.size === 1) {
                const maybe = st.maybeInit.has(place.root);
                push(
                    {
                        code: "E0381",
                        msg: `used binding \`${name(place.root)}\` ${maybe ? "is possibly-uninitialized" : "isn't initialized"}`,
                        labels: [{ span, text: `\`${name(place.root)}\` used here but it ${maybe ? "is possibly-uninitialized" : "isn't initialized"}`, primary: true }, ...(v ? [{ span: v.declSpan, text: "binding declared here but left uninitialized" }] : [])],
                        helps: [`consider assigning a value: \`${name(place.root)} = value\``],
                    },
                    dedupe,
                );
                return;
            }
            const moveIds = [...ids].filter((x) => x >= 0);
            const ma = moveActs.get(moveIds[0]);
            if (!ma) return;
            const shown = placeStr(place);
            const movedStr = placeStr({ root: place.root, proj: placeProjFromKey(mk, place) });
            const inLoop = ma.span.s >= span.s;
            const labels: Label[] = [];
            const tyName = tyStr(ma.ty);
            const named = partial ? shown : movedStr;
            if (v && !v.temp && real(v.declSpan) && !partial && !(ma.span.s === span.s && ma.span.e === span.e)) labels.push({ span: v.declSpan, text: `move occurs because \`${name(place.root)}\` has type \`${tyName}\`, which does not implement the \`Copy\` trait` });
            const methodMove = ma.call?.startsWith("method:") ? ma.call.split(":") : undefined;
            const useText = `value ${how === "borrow" ? "borrowed" : "used"} here after ${partial ? "partial " : ""}move`;
            if (ma.span.s === span.s && ma.span.e === span.e) {
                labels.push({ span, text: inLoop ? `value moved here, in previous iteration of loop` : useText, primary: true });
            } else {
                if (methodMove) labels.push({ span: { s: Number(methodMove[2]), e: Number(methodMove[3]) }, text: `\`${movedStr}\` moved due to this method call${inLoop ? ", in previous iteration of loop" : ""}` });
                else labels.push({ span: ma.span, text: `value ${partial ? "partially " : ""}moved here${inLoop ? ", in previous iteration of loop" : ""}` });
                labels.push({ span, text: useText, primary: true });
            }
            const notes: string[] = [];
            const helps: string[] = [];
            if (partial) notes.push(`partial move occurs because \`${movedStr}\` has type \`${tyName}\`, which does not implement the \`Copy\` trait`);
            if (methodMove) notes.push(`\`${methodMove[1]}\` takes ownership of the receiver \`self\`, which moves \`${movedStr}\``);
            if (macro) notes.push("this error originates in the macro `$crate::format_args_nl` which comes from the expansion of the macro `println` (in Nightly builds, run with -Z macro-backtrace for more info)");
            if (ma.call && !methodMove) helps.push(`consider changing this parameter type in function \`${ma.call}\` to borrow instead if owning the value isn't necessary`);
            if (!partial && !methodMove && ma.ty.k !== "ref") helps.push(`consider cloning the value if the performance cost is acceptable: \`${movedStr}.clone()\``);
            push({ code: "E0382", msg: `${how === "borrow" ? "borrow" : "use"} of ${partial ? "partially " : ""}moved value: \`${named}\``, labels, notes: notes.filter(Boolean), helps }, dedupe);
            return;
        }
    }
    function placeProjFromKey(mk: string, ref: Place): Proj[] {
        // the moved path is the root plus the fields in the key
        const rest = mk.slice(ref.root.length);
        const out: Proj[] = [];
        for (const m of rest.matchAll(/\.([A-Za-z_][A-Za-z0-9_]*)|\*/g)) out.push(m[0] === "*" ? { k: "deref", via: "box" } : { k: "field", name: m[1] });
        return out;
    }

    /** Is the place mutable? If not, say why. */
    function mutability(place: Place): { ok: boolean; why?: "local" | "ref" | "rc"; at?: Place } {
        const v = fn.vars.get(place.root);
        let ok = !!v?.mut;
        let why: "local" | "ref" | "rc" | undefined = ok ? undefined : "local";
        let at: Place | undefined;
        for (let i = 0; i < place.proj.length; i++) {
            const p = place.proj[i];
            if (p.k !== "deref") continue;
            if (p.via === "mutref") {
                ok = true;
                why = undefined;
            } else if (p.via === "ref" || p.via === "rc") {
                ok = false;
                why = p.via === "rc" ? "rc" : "ref";
                at = { root: place.root, proj: place.proj.slice(0, i + 1) };
            }
        }
        return { ok, why, at };
    }
    function holderName(id: string) {
        return name(id);
    }

    function checkLoans(act: Act, st: State, live: Set<string>) {
        // active loans: held by a variable that is still used later
        const active = new Map<number, string[]>();
        for (const v of live) {
            for (const t of st.holds.get(v) ?? []) {
                if (t[0] !== "L") continue;
                const id = Number(t.slice(1));
                const l = active.get(id) ?? [];
                l.push(v);
                active.set(id, l);
            }
        }
        for (const id of active.keys()) {
            const set = loanActive.get(id) ?? new Set<number>();
            if (real(act.span)) set.add(lineOfSpan(act.span));
            loanActive.set(id, set);
        }
        const ids = [...active.keys()].sort((a, b) => a - b);
        const conflicting = (pl: Place, test: (l: (typeof fn.loans)[number]) => boolean, exempt = false) => {
            for (const id of ids) {
                const l = fn.loans[id];
                if (!overlap(l.place, pl) || !test(l)) continue;
                if (exempt && throughPointer(l.place, pl)) continue;
                return l;
            }
            return undefined;
        };
        const later = (l: (typeof fn.loans)[number], span: Span) => {
            const sp = laterUse(active.get(l.id)!, span);
            return sp ? [{ span: sp, text: `${l.mut ? "mutable" : "immutable"} borrow later used here` }] : [];
        };
        switch (act.k) {
            case "move": {
                if (act.place.proj.some((p) => p.k === "deref" && p.via !== "box")) break;
                const l = conflicting(act.place, () => true);
                if (l) {
                    const v = fn.vars.get(act.place.root);
                    const nm = placeStr(act.place);
                    const labels: Label[] = [];
                    if (v && !v.temp && real(v.declSpan)) labels.push({ span: v.declSpan, text: `binding \`${name(act.place.root)}\` declared here` });
                    labels.push({ span: l.span, text: `borrow of \`${placeStr(l.place)}\` occurs here` });
                    labels.push({ span: act.span, text: `move out of \`${nm}\` occurs here`, primary: true });
                    labels.push(...later(l, act.span).map((x) => ({ ...x, text: "borrow later used here" })));
                    push({ code: "E0505", msg: `cannot move out of \`${nm}\` because it is borrowed`, labels, helps: act.ty.k === "ref" ? undefined : [`consider cloning the value if the performance cost is acceptable: \`${nm}.clone()\``] }, `505:${l.id}:${act.span.s}`);
                }
                break;
            }
            case "copy": {
                const l = conflicting(act.place, (x) => x.mut);
                if (l) {
                    const nm = placeStr(act.place);
                    push({ code: "E0503", msg: `cannot use \`${nm}\` because it was mutably borrowed`, labels: [{ span: l.span, text: `\`${placeStr(l.place)}\` is borrowed here` }, { span: act.span, text: `use of borrowed \`${placeStr(l.place)}\``, primary: true }, ...later(l, act.span).map((x) => ({ ...x, text: "borrow later used here" }))] }, `503:${l.id}:${act.span.s}`);
                }
                break;
            }
            case "borrow": {
                const l = conflicting(act.place, (x) => act.mut || x.mut);
                if (l) {
                    const nm = placeStr(act.place);
                    const lm = l.mut;
                    if (act.mut && lm) {
                        push({ code: "E0499", msg: `cannot borrow \`${nm}\` as mutable more than once at a time`, labels: [{ span: l.span, text: "first mutable borrow occurs here" }, { span: act.span, text: "second mutable borrow occurs here", primary: true }, ...later(l, act.span).map((x) => ({ ...x, text: "first borrow later used here" }))] }, `499:${l.id}:${act.span.s}`);
                    } else {
                        push(
                            {
                                code: "E0502",
                                msg: `cannot borrow \`${nm}\` as ${kindWord(act.mut)} because it is also borrowed as ${kindWord(lm)}`,
                                labels: [{ span: l.span, text: `${kindWord(lm)} borrow occurs here` }, { span: act.span, text: `${kindWord(act.mut)} borrow occurs here`, primary: true }, ...later(l, act.span)],
                                notes: fn.loans[act.loan].kind === "macro" ? ["this error originates in the macro `$crate::format_args_nl` which comes from the expansion of the macro `println` (in Nightly builds, run with -Z macro-backtrace for more info)"] : undefined,
                            },
                            `502:${l.id}:${act.span.s}`,
                        );
                    }
                }
                break;
            }
            case "assign": {
                const l = conflicting(act.place, () => true, true);
                if (l) {
                    const nm = placeStr(act.place);
                    push({ code: "E0506", msg: `cannot assign to \`${nm}\` because it is borrowed`, labels: [{ span: l.span, text: `\`${placeStr(l.place)}\` is borrowed here` }, { span: act.span, text: `\`${nm}\` is assigned to here but it was already borrowed`, primary: true }, ...later(l, act.span).map((x) => ({ ...x, text: "borrow later used here" }))] }, `506:${l.id}:${act.span.s}`);
                }
                break;
            }
            case "dead": {
                const v = fn.vars.get(act.v)!;
                const l = conflicting({ root: act.v, proj: [] }, () => true, true);
                if (!l) break;
                const holders = active.get(l.id)!;
                if (v.temp) {
                    const lu = laterUse(holders, act.span);
                    push(
                        {
                            code: "E0716",
                            msg: "temporary value dropped while borrowed",
                            labels: [{ span: l.span, text: "creates a temporary value which is freed while still in use", primary: true }, { span: act.span, text: "temporary value is freed at the end of this statement" }, ...(lu ? [{ span: lu, text: "borrow later used here" }] : [])],
                            helps: ["consider using a `let` binding to create a longer lived value"],
                        },
                        `716:${l.id}`,
                    );
                } else {
                    const lu = laterUse(holders, act.span);
                    push(
                        {
                            code: "E0597",
                            msg: `\`${v.name}\` does not live long enough`,
                            labels: [{ span: v.declSpan, text: `binding \`${v.name}\` declared here` }, { span: l.span, text: "borrowed value does not live long enough", primary: true }, { span: act.span, text: `\`${v.name}\` dropped here while still borrowed` }, ...(lu ? [{ span: lu, text: "borrow later used here" }] : [])],
                        },
                        `597:${l.id}`,
                    );
                }
                break;
            }
        }
    }

    function checkAct(act: Act, st: State, live: Set<string>) {
        const macroKind = act.k === "borrow" && fn.loans[act.loan].kind === "macro";
        switch (act.k) {
            case "move":
            case "copy":
                checkInit(act.place, act.span, "use", st, false);
                break;
            case "borrow":
                checkInit(act.place, act.span, "borrow", st, macroKind);
                break;
            case "assign": {
                if (act.place.proj.length) {
                    // assigning to part of something
                    const key = placeKey({ root: act.place.root, proj: [] });
                    const whole = st.moved.get(key);
                    if (whole && !whole.has(-1)) checkInit({ root: act.place.root, proj: [] }, act.span, "use", st, false);
                }
                break;
            }
        }
        // mutability
        if (act.k === "borrow" && act.mut) {
            const m = mutability(act.place);
            if (!m.ok) {
                const nm = placeStr(act.place);
                const v = fn.vars.get(act.place.root)!;
                if (m.why === "local") {
                    push(
                        { code: "E0596", msg: `cannot borrow \`${nm}\` as mutable, as it is not declared as mutable`, labels: [{ span: act.span, text: "cannot borrow as mutable", primary: true }], helps: [`consider changing this to be mutable: \`mut ${name(act.place.root)}\``] },
                        `596:${act.span.s}`,
                    );
                } else if (m.why === "ref") {
                    const refName = placeStr(m.at ? { root: m.at.root, proj: m.at.proj.slice(0, -1) } : { root: act.place.root, proj: [] });
                    push(
                        { code: "E0596", msg: `cannot borrow \`${nm}\` as mutable, as it is behind a \`&\` reference`, labels: [{ span: act.span, text: `\`${refName}\` is a \`&\` reference, so the data it refers to cannot be borrowed as mutable`, primary: true }], helps: v.isParam ? [`consider changing this to be a mutable reference: \`&mut ${v.name === "self" ? "self" : tyStr(v.ty).replace(/^&/, "")}\``] : ["consider changing this to be a mutable reference"] },
                        `596:${act.span.s}`,
                    );
                } else {
                    push({ code: "E0596", msg: "cannot borrow data in an `Rc` as mutable", labels: [{ span: act.span, text: "cannot borrow as mutable", primary: true }], notes: ["trait `DerefMut` is required to modify through a dereference, but it is not implemented for `Rc<_>`"] }, `596:${act.span.s}`);
                }
            }
        }
        if (act.k === "assign") {
            const v = fn.vars.get(act.place.root)!;
            const whole = !act.place.proj.length;
            const nm = placeStr(act.place);
            if (whole) {
                if (!v.mut && v.id !== "$err") {
                    const okFirst = v.declaredUninit && !st.maybeInit.has(v.id);
                    if (!okFirst) {
                        if (v.isParam) push({ code: "E0384", msg: `cannot assign to immutable argument \`${v.name}\``, labels: [{ span: act.span, text: "cannot assign to immutable argument", primary: true }], helps: [`consider making this binding mutable: \`mut ${v.name}\``] }, `384:${act.span.s}`);
                        else push({ code: "E0384", msg: `cannot assign twice to immutable variable \`${v.name}\``, labels: [{ span: v.declSpan, text: `first assignment to \`${v.name}\`` }, { span: act.span, text: "cannot assign twice to immutable variable", primary: true }], helps: [`consider making this binding mutable: \`mut ${v.name}\``] }, `384:${act.span.s}`);
                    }
                }
            } else {
                const m = mutability(act.place);
                if (!m.ok) {
                    if (m.why === "local") push({ code: "E0594", msg: `cannot assign to \`${nm}\`, as \`${v.name}\` is not declared as mutable`, labels: [{ span: act.span, text: "cannot assign", primary: true }], helps: [`consider changing this to be mutable: \`mut ${v.name}\``] }, `594:${act.span.s}`);
                    else if (m.why === "ref") push({ code: "E0594", msg: `cannot assign to \`${nm}\`, which is behind a \`&\` reference`, labels: [{ span: act.span, text: "`" + placeStr({ root: act.place.root, proj: [] }) + "` is a `&` reference, so the data it refers to cannot be written", primary: true }], helps: ["consider changing this to be a mutable reference"] }, `594:${act.span.s}`);
                    else push({ code: "E0594", msg: "cannot assign to data in an `Rc`", labels: [{ span: act.span, text: "cannot assign", primary: true }], notes: ["trait `DerefMut` is required to modify through a dereference, but it is not implemented for `Rc<_>`"] }, `594:${act.span.s}`);
                }
            }
        }
        if (act.k === "move") {
            const p = act.place;
            const di = p.proj.findIndex((x) => x.k === "deref" && x.via !== "box");
            if (di >= 0) {
                const d = p.proj[di] as Extract<Proj, { k: "deref" }>;
                const nm = placeStr(p);
                const ty = tyStr(act.ty);
                const behind = d.via === "rc" ? "an `Rc`" : d.via === "mutref" ? "a mutable reference" : "a shared reference";
                const msg = d.index ? `cannot move out of index of \`${tyStr(fn.vars.get(p.root)?.ty.k === "ref" ? (fn.vars.get(p.root)!.ty as Extract<Ty, { k: "ref" }>).t : fn.vars.get(p.root)!.ty)}\`` : `cannot move out of \`${nm}\` which is behind ${behind}`;
                push(
                    {
                        code: "E0507",
                        msg,
                        labels: [{ span: act.span, text: d.index ? `move occurs because value has type \`${ty}\`, which does not implement the \`Copy\` trait` : `move occurs because \`${nm}\` has type \`${ty}\`, which does not implement the \`Copy\` trait`, primary: true }],
                        helps: [`consider borrowing here: \`&${src.slice(act.span.s, act.span.e)}\``, `consider cloning the value if the performance cost is acceptable: \`${src.slice(act.span.s, act.span.e)}.clone()\``],
                    },
                    `507:${act.span.s}`,
                );
            }
        }
        checkLoans(act, st, live);
        if (act.k === "ret") checkReturn(act, st);
    }

    function checkReturn(act: Extract<Act, { k: "ret" }>, st: State) {
        const toks = resolve(act.srcs, st);
        for (const t of toks) {
            if (t[0] === "L") {
                const l = fn.loans[Number(t.slice(1))];
                if (l.place.proj.some((p) => p.k === "deref" && p.via !== "box")) continue;
                const v = fn.vars.get(l.place.root)!;
                const what = v.temp ? "temporary value" : v.isParam ? `function parameter \`${v.name}\`` : `local variable \`${v.name}\``;
                const direct = l.kind === "expl";
                const labels: Label[] = [{ span: act.span, text: "returns a value referencing data owned by the current function", primary: true }];
                if (direct && !v.temp) labels[0].text = "returns a reference to data owned by the current function";
                else labels.push({ span: l.span, text: `\`${v.temp ? "temporary value" : v.name}\` is borrowed here` });
                push({ code: "E0515", msg: v.temp ? "cannot return value referencing temporary value" : direct ? `cannot return reference to ${what}` : `cannot return value referencing ${what}`, labels }, `515:${l.id}`);
            } else if (t.startsWith("E:")) {
                const pid = t.slice(2);
                const v = fn.vars.get(pid)!;
                if (!fn.retLts.length) continue;
                if (v.lts.includes("'static")) continue;
                if (v.lts.some((x) => fn.retLts.includes(x))) continue;
                const named = fn.retLts.filter((x) => !isAnon(x));
                const firstUse = flat.find((f) => (f.act.k === "copy" || f.act.k === "move" || f.act.k === "borrow") && f.act.place.root === pid && real(f.act.span));
                const at = firstUse ? firstUse.act.span : act.span;
                const pnamed = v.lts.filter((x) => !isAnon(x));
                if (!pnamed.length && named.length) {
                    push({ code: "E0621", msg: `explicit lifetime required in the type of \`${v.name}\``, labels: [{ span: at, text: `lifetime \`${named[0]}\` required`, primary: true }], helps: [`add explicit lifetime \`${named[0]}\` to the type of \`${v.name}\``] }, `621:${pid}`);
                } else {
                    const from = pnamed[0] ?? "'1";
                    const to = named[0] ?? "'2";
                    push({ msg: "lifetime may not live long enough", labels: [{ span: at, text: `returning this value requires that \`${from}\` must outlive \`${to}\``, primary: true }], helps: pnamed.length && named.length ? [`consider adding the following bound: \`${from}: ${to}\``] : undefined }, `lt:${pid}`);
                }
            }
        }
    }

    // walk every reachable action once with its converged state
    for (let b = 0; b < nb; b++) {
        const base = inState[b];
        if (!base) continue;
        const st = cloneState(base);
        fn.blocks[b].acts.forEach((act, i) => {
            if (real(act.span)) snaps.push({ line: lineOfSpan(act.span), act, before: { moved: new Map([...st.moved].map(([k, v]) => [k, new Set(v)])), holds: new Map([...st.holds].map(([k, v]) => [k, new Set(v)])) }, live: new Set(liveIn[b][i]) });
            checkAct(act, st, liveIn[b][i]);
            transfer(act, st);
        });
        if (!fn.blocks[b].succ.length) snaps.push({ line: Infinity, act: { k: "use", vars: [], span: { s: 0, e: 0 } }, before: { moved: new Map([...st.moved].map(([k, v]) => [k, new Set(v)])), holds: new Map([...st.holds].map(([k, v]) => [k, new Set(v)])) }, live: new Set() });
    }
    void holderName;

    // ---------------------------------------------------------------- info for the picture
    const loanBars: LoanBar[] = fn.loans
        .map((l): LoanBar => {
            const from = lineOfSpan(l.span);
            const lines = [...(loanActive.get(l.id) ?? [])];
            const to = Math.max(from, ...lines);
            return { loan: l.id, mut: l.mut, place: placeStr(l.place), fromLine: from, toLine: to, used: lines.length > 0 };
        })
        .filter((b) => {
            const l = fn.loans[b.loan];
            return l.kind === "expl" || l.kind === "index" || l.kind === "for" || (l.kind === "auto" && b.used) || (l.kind === "macro" && false) || l.kind === "reborrow";
        });
    const errLines = [...errorLines];
    for (const b of loanBars) b.conflict = errLines.some((l) => l >= b.fromLine && l <= b.toLine && l !== b.fromLine);
    const varBars: VarBar[] = [];
    for (const v of fn.vars.values()) {
        if (v.temp || !real(v.declSpan)) continue;
        const movedLines = flat.filter((f) => f.act.k === "move" && f.act.place.root === v.id && !f.act.place.proj.length).map((f) => lineOfSpan(f.act.span));
        const endLine = v.scopeEnd ? lineOfSpan(v.scopeEnd) : lineOfSpan(declEnd(v));
        varBars.push({ id: v.id, name: v.name, ty: tyStr(v.ty), mut: v.mut, declLine: lineOfSpan(v.declSpan), endLine, movedLines, param: v.isParam });
    }
    function declEnd(v: VarInfo): Span {
        return v.declSpan;
    }
    return { diags, info: { fn, loanBars, varBars, errorLines: errLines, snaps, lines: [lineOfSpan(fn.span), lineOf(src, fn.span.e - 1)] } };
}
