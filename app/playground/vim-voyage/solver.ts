// A small search over the real game rules. The tests use it to prove two things for adventure maps:
//   1. without the scroll, the map cannot be finished with the commands the hero starts with (the scroll is needed), and
//   2. with the scroll, no solution shorter than the level's par exists (par is what an expert needs).
// It tries single commands (a motion, a count and a motion, f/t with each letter, / with each letter) and keeps the
// cheapest way to reach every state. Only the commands the hero is allowed to use are tried.
import { keysOf } from "./engine";
import { cloneGame, newGame, press, type Game, type Level } from "./game";

function alphabet(level: Level): string[] {
    const set = new Set<string>();
    for (const l of level.text) for (const ch of l) if (ch !== " ") set.add(ch);
    return [...set];
}

/** One-command key strings for the tokens a hero has. */
export function vocabulary(tokens: string[], level: Level): string[] {
    const has = (t: string) => tokens.includes(t);
    const out: string[] = [];
    const motions = ["h", "j", "k", "l", "w", "b", "e", "W", "B", "E", "ge", "gE", "0", "^", "$", "gg", "G", "%", "H", "M", "L", "{", "}", "n", "N", "*", "#", ";", ","];
    for (const m of motions) if (has(m)) out.push(m);
    if (has("count")) {
        for (const n of ["2", "3", "4", "5", "6", "7", "8", "9", "10", "12", "15"]) for (const m of ["h", "j", "k", "l", "w", "b", "e", "W", "B", "E"]) if (has(m)) out.push(n + m);
    }
    const letters = alphabet(level);
    for (const f of ["f", "F", "t", "T"]) if (has(f)) for (const c of letters) out.push(f + c);
    if (has("/")) for (const c of letters) out.push(`/${c === "<" ? "<lt>" : c}<CR>`);
    for (const x of ["x", "X", "dd", "D", "J", "~", "u", "p", "P"]) if (has(x)) out.push(x);
    if (has("r")) for (const c of [...letters, "="]) out.push(`r${c}`);
    for (const w of level.words ?? []) {
        if (has("c") && has("w")) out.push(`cw${w}<Esc>`);
        if (has("c") && has("iw")) out.push(`ciw${w}<Esc>`);
        if (has("c") && has('i"')) out.push(`ci"${w}<Esc>`);
    }
    return out;
}

const stateKey = (g: Game) => `${g.vim.lines.join("\n")}|${g.vim.row},${g.vim.col}|${g.vim.mode}|${g.gems.length}|${g.keysGot.length}|${g.scrollsGot.length}|${g.allowed.length}`;

export type SolveResult = { cost: number; keys: string[] } | null;

/** Cheapest key sequence (in keystrokes) that finishes the level, or null if none within maxCost or the node budget. */
export function solve(level: Level, opts: { scrolls: boolean; maxCost: number; budget: number }): { found: SolveResult; explored: number } {
    const lv: Level = opts.scrolls ? level : { ...level, scrolls: [] };
    const start = newGame(lv);
    const seen = new Map<string, number>();
    const buckets: { g: Game; keys: string[] }[][] = [];
    buckets[0] = [{ g: start, keys: [] }];
    seen.set(stateKey(start), 0);
    let explored = 0;
    for (let cost = 0; cost <= opts.maxCost; cost++) {
        const list = buckets[cost];
        if (!list) continue;
        for (const node of list) {
            if (seen.get(stateKey(node.g)) !== cost) continue;
            if (node.g.done) return { found: { cost, keys: node.keys }, explored };
            if (++explored > opts.budget) return { found: null, explored };
            const vocab = vocabulary(node.g.allowed, lv);
            for (const cmd of vocab) {
                const ks = keysOf(cmd);
                const nc = cost + ks.length;
                if (nc > opts.maxCost) continue;
                const g = cloneGame(node.g);
                let denied = false;
                for (const k of ks) {
                    const ev = press(g, k);
                    if (ev.includes("deny")) {
                        denied = true;
                        break;
                    }
                }
                if (denied) continue;
                const key = stateKey(g);
                const prev = seen.get(key);
                if (prev !== undefined && prev <= nc) continue;
                seen.set(key, nc);
                (buckets[nc] ??= []).push({ g, keys: [...node.keys, ...ks] });
            }
        }
    }
    return { found: null, explored };
}
