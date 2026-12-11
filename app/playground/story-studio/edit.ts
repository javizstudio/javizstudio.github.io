// Story Studio block editing. Pure functions: they never change the program you give them, they return a new one.
import { ALL_TYPES, SPECS, clampNum, isC, isHat, type Block, type BlockType, type NumField, type Program, type Script } from "./blocks";

export const MAX_BLOCKS = 40; // per sprite, hats included
export const MAX_DEPTH = 3; // how deep repeat / forever / if blocks may nest
export const MAX_SCRIPTS = 6; // per sprite

/** Where a block goes: the body of a script, or the inside of a C block in that script. */
export type Where = { script: string; container?: string };
export type Fail = "full" | "depth" | "hat" | "loop" | "missing" | "scripts";
export type Res = { ok: true; program: Program } | { ok: false; why: Fail };

const fail = (why: Fail): Res => ({ ok: false, why });

export const countBlocks = (list: Block[]): number => list.reduce((n, b) => n + 1 + countBlocks(b.body ?? []), 0);
export const scriptSize = (s: Script) => 1 + countBlocks(s.body);
export const spriteSize = (p: Program, sprite: string) => (p.scripts[sprite] ?? []).reduce((n, s) => n + scriptSize(s), 0);
export const programSize = (p: Program) => Object.keys(p.scripts).reduce((n, id) => n + spriteSize(p, id), 0);

const depthOf = (b: Block): number => (isC(b.t) ? 1 + Math.max(0, ...(b.body ?? []).map(depthOf)) : 0);

const cloneProgram = (p: Program): Program => ({ scripts: Object.fromEntries(Object.entries(p.scripts).map(([k, v]) => [k, v.map((s) => ({ ...s }))])) });

export type Loc = { sprite: string; script: string; container?: string; index: number; block: Block; hat: boolean; depth: number };

/** Find a block anywhere. Hats have index -1. */
export function locate(p: Program, id: string): Loc | null {
    for (const [sprite, scripts] of Object.entries(p.scripts)) {
        for (const sc of scripts) {
            if (sc.hat.id === id) return { sprite, script: sc.id, index: -1, block: sc.hat, hat: true, depth: 0 };
            const walk = (list: Block[], container: string | undefined, depth: number): Loc | null => {
                for (let i = 0; i < list.length; i++) {
                    const b = list[i];
                    if (b.id === id) return { sprite, script: sc.id, container, index: i, block: b, hat: false, depth };
                    const inner = b.body ? walk(b.body, b.id, depth + 1) : null;
                    if (inner) return inner;
                }
                return null;
            };
            const hit = walk(sc.body, undefined, 0);
            if (hit) return hit;
        }
    }
    return null;
}

export function findScript(p: Program, scriptId: string): { sprite: string; script: Script } | null {
    for (const [sprite, scripts] of Object.entries(p.scripts)) {
        const script = scripts.find((s) => s.id === scriptId);
        if (script) return { sprite, script };
    }
    return null;
}

/** How many C blocks sit around the place `where`. */
function depthAt(sc: Script, container?: string): number {
    if (!container) return 0;
    const walk = (list: Block[], d: number): number => {
        for (const b of list) {
            if (b.id === container) return d + 1;
            const r = b.body ? walk(b.body, d + 1) : -1;
            if (r >= 0) return r;
        }
        return -1;
    };
    return Math.max(0, walk(sc.body, 0));
}

function mapBlocks(list: Block[], f: (b: Block) => Block): Block[] {
    return list.map((b) => {
        const nb = f(b);
        return nb.body ? { ...nb, body: mapBlocks(nb.body, f) } : nb;
    });
}

/** Change the list at `where` with `f`. Returns null when the place does not exist. */
function withList(p: Program, where: Where, f: (list: Block[]) => Block[]): Program | null {
    const out = cloneProgram(p);
    for (const scripts of Object.values(out.scripts)) {
        const i = scripts.findIndex((s) => s.id === where.script);
        if (i < 0) continue;
        const sc = scripts[i];
        if (!where.container) {
            scripts[i] = { ...sc, body: f(sc.body) };
            return out;
        }
        let found = false;
        const walk = (list: Block[]): Block[] =>
            list.map((b) => {
                if (b.id === where.container && b.body) {
                    found = true;
                    return { ...b, body: f(b.body) };
                }
                return b.body ? { ...b, body: walk(b.body) } : b;
            });
        const body = walk(sc.body);
        if (!found) return null;
        scripts[i] = { ...sc, body };
        return out;
    }
    return null;
}

/** Put a block in a script body or inside a C block. `index` counts from 0, the default is the end. */
export function addBlock(p: Program, where: Where, block: Block, index?: number): Res {
    if (isHat(block.t)) return fail("hat");
    const sc = findScript(p, where.script);
    if (!sc) return fail("missing");
    if (spriteSize(p, sc.sprite) + 1 + countBlocks(block.body ?? []) > MAX_BLOCKS) return fail("full");
    if (depthAt(sc.script, where.container) + depthOf(block) > MAX_DEPTH) return fail("depth");
    const next = withList(p, where, (list) => {
        const at = index === undefined ? list.length : Math.max(0, Math.min(list.length, index));
        return [...list.slice(0, at), block, ...list.slice(at)];
    });
    return next ? { ok: true, program: next } : fail("missing");
}

/** Start a new script for a sprite with a hat block. */
export function addScript(p: Program, sprite: string, hat: Block, scriptId: string): Res {
    if (!isHat(hat.t)) return fail("hat");
    const list = p.scripts[sprite] ?? [];
    if (list.length >= MAX_SCRIPTS) return fail("scripts");
    if (spriteSize(p, sprite) + 1 > MAX_BLOCKS) return fail("full");
    return { ok: true, program: { scripts: { ...p.scripts, [sprite]: [...list, { id: scriptId, hat, body: [] }] } } };
}

/** Delete a block with everything inside it. Deleting a hat deletes the whole script. */
export function removeBlock(p: Program, id: string): Program {
    const out: Program = { scripts: {} };
    for (const [sprite, scripts] of Object.entries(p.scripts)) {
        const strip = (list: Block[]): Block[] => list.filter((b) => b.id !== id).map((b) => (b.body ? { ...b, body: strip(b.body) } : b));
        out.scripts[sprite] = scripts.filter((s) => s.hat.id !== id).map((s) => ({ ...s, body: strip(s.body) }));
    }
    return out;
}

/** Move a block (with its inside) to another place. `index` counts in the list WITHOUT the moved block. */
export function moveBlock(p: Program, id: string, where: Where, index?: number): Res {
    const loc = locate(p, id);
    if (!loc) return fail("missing");
    if (loc.hat) return fail("hat");
    const inside = new Set<string>();
    mapBlocks([loc.block], (b) => (inside.add(b.id), b));
    if (where.container && inside.has(where.container)) return fail("loop");
    const without = removeBlock(p, id);
    return addBlock(without, where, loc.block, index);
}

/** Put a block directly after another block (same list). Used by tap-to-add. */
export function addAfter(p: Program, afterId: string, block: Block): Res {
    const loc = locate(p, afterId);
    if (!loc) return fail("missing");
    if (loc.hat) return addBlock(p, { script: loc.script }, block, 0);
    return addBlock(p, { script: loc.script, container: loc.container }, block, loc.index + 1);
}

/** Change values of a block. Numbers are put back inside their allowed range and step. */
export function setField(p: Program, id: string, patch: Partial<Pick<Block, "a" | "b" | "c" | "s">>): Program {
    const fix = (b: Block): Block => {
        const nb = { ...b, ...patch };
        for (const f of SPECS[b.t].fields) {
            if (f.kind === "num" && patch[f.key] !== undefined) nb[f.key] = clampNum(f, patch[f.key] as number);
        }
        return nb;
    };
    const out: Program = { scripts: {} };
    for (const [sprite, scripts] of Object.entries(p.scripts)) {
        out.scripts[sprite] = scripts.map((s) => ({ ...s, hat: s.hat.id === id ? fix(s.hat) : s.hat, body: mapBlocks(s.body, (b) => (b.id === id ? fix(b) : b)) }));
    }
    return out;
}

/** Add `dir` steps (+1 or -1, or a bigger number) to a number field. */
export function nudge(p: Program, id: string, key: "a" | "b" | "c", delta: number): Program {
    const loc = locate(p, id);
    if (!loc) return p;
    const f = SPECS[loc.block.t].fields.find((x): x is NumField => x.key === key && x.kind === "num");
    if (!f) return p;
    return setField(p, id, { [key]: (loc.block[key] ?? f.min) + delta });
}

/** The next free number for new block ids like u12, so new ids never clash with loaded ones. */
export function nextIdNumber(p: Program): number {
    let max = 0;
    const see = (id: string) => {
        const m = /(\d+)$/.exec(id);
        if (m) max = Math.max(max, Number(m[1]));
    };
    for (const scripts of Object.values(p.scripts)) {
        for (const s of scripts) {
            see(s.id);
            see(s.hat.id);
            mapBlocks(s.body, (b) => (see(b.id), b));
        }
    }
    return max + 1;
}

// ---------- loading a saved program: never trust it ----------
const SPRITE_IDS = ["cat", "robot", "dragon", "ball"];

/** Turn unknown JSON into a safe program, or null when it is not one. Drops unknown blocks, fixes numbers and ids. */
export function sanitizeProgram(raw: unknown): Program | null {
    if (!raw || typeof raw !== "object") return null;
    const src = (raw as { scripts?: unknown }).scripts;
    if (!src || typeof src !== "object") return null;
    const used = new Set<string>();
    let seq = 0;
    const fresh = (want: unknown) => {
        let id = typeof want === "string" && /^[A-Za-z0-9_-]{1,12}$/.test(want) ? want : "";
        while (!id || used.has(id)) id = `r${++seq}`;
        used.add(id);
        return id;
    };
    const block = (v: unknown, hat: boolean, enclosing: number): Block | null => {
        if (!v || typeof v !== "object") return null;
        const o = v as Record<string, unknown>;
        const t = o.t as BlockType;
        if (!ALL_TYPES.includes(t) || isHat(t) !== hat) return null;
        const spec = SPECS[t];
        if (spec.c && enclosing + 1 > MAX_DEPTH) return null;
        const b: Block = { id: fresh(o.id), t };
        for (const f of spec.fields) {
            if (f.kind === "num") {
                const x = typeof o[f.key] === "number" && Number.isFinite(o[f.key] as number) ? (o[f.key] as number) : (spec.def[f.key] ?? f.min);
                b[f.key] = clampNum(f, x);
            } else b.s = typeof o.s === "string" ? o.s.slice(0, 40) : (spec.def.s ?? "");
        }
        if (spec.c) {
            b.body = [];
            if (Array.isArray(o.body)) {
                for (const c of o.body) {
                    const cb = block(c, false, enclosing + 1);
                    if (cb) b.body.push(cb);
                }
            }
        }
        return b;
    };
    const out: Program = { scripts: {} };
    let total = 0;
    for (const sprite of SPRITE_IDS) {
        const list = (src as Record<string, unknown>)[sprite];
        if (!Array.isArray(list)) continue;
        const scripts: Script[] = [];
        for (const sc of list.slice(0, MAX_SCRIPTS)) {
            if (!sc || typeof sc !== "object") continue;
            const hat = block((sc as { hat?: unknown }).hat, true, 0);
            if (!hat) continue;
            const body: Block[] = [];
            const rawBody = (sc as { body?: unknown }).body;
            if (Array.isArray(rawBody)) {
                for (const c of rawBody) {
                    const cb = block(c, false, 0);
                    if (cb) body.push(cb);
                }
            }
            const s: Script = { id: fresh((sc as { id?: unknown }).id), hat, body };
            total += scriptSize(s);
            if (total > MAX_BLOCKS * SPRITE_IDS.length) break;
            scripts.push(s);
        }
        out.scripts[sprite] = scripts;
    }
    return out;
}
