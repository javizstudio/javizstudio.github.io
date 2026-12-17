// Turns the learner's TypeScript into a running (or headless) mini-Phaser game.
//   TypeScript -> strip types -> drop the Phaser import and "export" -> guard loops -> new Function
// The code runs with only the mini engine in scope. It is the learner's own code in their own browser.
// (This is not a security sandbox. Window, document and friends are hidden to avoid accidents.)

import { Game, createPhaser, type GameError } from "./engine";
import { StripError, guardLoops, stripTypes } from "./strip";
import { tokenize } from "./tokens";

export type InputEvent = { frame: number; type: "keydown" | "keyup" | "pointerdown" | "pointerup" | "pointermove"; key?: string; x?: number; y?: number };

export type Compiled = { ok: true; js: string } | { ok: false; error: string; line?: number };

/** Remove `import Phaser from "phaser"` and the word `export` (a single page has no modules). */
export function dropModules(js: string): string {
    const toks = tokenize(js);
    const cuts: Array<[number, number]> = [];
    for (let i = 0; i < toks.length; i++) {
        const t = toks[i];
        if (t.k !== "id" || (i > 0 && toks[i - 1].v === ".")) continue;
        if (t.v === "import" && toks[i + 1]?.v !== "(" && toks[i + 1]?.v !== ".") {
            let j = i + 1;
            while (j < toks.length && toks[j].k !== "str") j++;
            const from = toks[j]?.v.slice(1, -1);
            if (from !== "phaser") throw new StripError(`This lab has one file and only knows Phaser. Remove the import of "${from}".`, js.slice(0, t.s).split("\n").length);
            if (toks[j + 1]?.v === ";") j++;
            cuts.push([t.s, toks[j].e]);
            i = j;
        } else if (t.v === "export") {
            let e = t.e;
            if (toks[i + 1]?.v === "default") e = toks[i + 1].e;
            cuts.push([t.s, e]);
        }
    }
    let out = "";
    let pos = 0;
    for (const [s, e] of cuts) {
        out += js.slice(pos, s) + js.slice(s, e).replace(/[^\n]/g, " ");
        pos = e;
    }
    return out + js.slice(pos);
}

export function compile(source: string): Compiled {
    try {
        const js = guardLoops(dropModules(stripTypes(source)));
        // a syntax check without running anything
        new Function("Phaser", "__tick", js);
        return { ok: true, js };
    } catch (e) {
        if (e instanceof StripError) return { ok: false, error: e.message, line: e.line };
        const msg = (e as Error).message;
        return { ok: false, error: `${msg}. (Check brackets, commas and quotes near the place you changed.)` };
    }
}

export type Instance = {
    game: Game | null;
    error: GameError | null;
    step(): void;
    /** Everything the learner's code printed with console.log */
    logs: string[];
};

const LOOP_LIMIT = 1_000_000;

export function createInstance(source: string, opts: { seed?: number; overrides?: Record<string, string> } = {}): Instance {
    const logs: string[] = [];
    const inst: Instance = {
        game: null,
        error: null,
        logs,
        step() {
            counter.n = 0;
            if (inst.error) return;
            inst.game?.step();
            if (inst.game?.error) inst.error = inst.game.error;
        },
    };
    const counter = { n: 0 };
    const c = compile(source);
    if (!c.ok) {
        inst.error = { where: "your code", message: c.error, line: c.line };
        return inst;
    }
    const { Phaser, env } = createPhaser(opts);
    const tick = () => {
        if (++counter.n > LOOP_LIMIT) throw new Error("A loop ran too many times. Does it ever stop? Check its condition.");
    };
    const consoleLike = { log: (...a: unknown[]) => logs.push(a.map(String).join(" ")), warn: (...a: unknown[]) => logs.push(a.map(String).join(" ")), error: (...a: unknown[]) => logs.push(a.map(String).join(" ")) };
    try {
        const fn = new Function("Phaser", "__tick", "console", "window", "document", "globalThis", "self", "fetch", "localStorage", "XMLHttpRequest", `"use strict";${c.js}`);
        fn(Phaser, tick, consoleLike, undefined, undefined, undefined, undefined, undefined, undefined, undefined);
    } catch (e) {
        const err = e as Error;
        const m = /<anonymous>:(\d+):\d+/.exec(err.stack ?? "");
        inst.error = { where: "the top of your code", message: err.message, line: m ? Math.max(1, Number(m[1]) - 2) : undefined };
        return inst;
    }
    inst.game = env.game;
    if (!inst.game) inst.error = { where: "your code", message: "Nothing started. Create the game with new Phaser.Game(config) at the end of your code." };
    else if (inst.game.error) inst.error = inst.game.error;
    return inst;
}

export type RunOptions = {
    frames: number;
    script?: InputEvent[];
    seed?: number;
    overrides?: Record<string, string>;
    /** Called after every frame, to record things over time */
    probe?: (g: Game, frame: number) => void;
};

export type RunResult = { instance: Instance; game: Game | null; error: GameError | null; logs: string[] };

/** Run the learner's game without a screen for a number of fixed steps, feeding scripted keys and clicks. */
export function runHeadless(source: string, opts: RunOptions): RunResult {
    const inst = createInstance(source, { seed: opts.seed ?? 1, overrides: opts.overrides });
    const script = [...(opts.script ?? [])].sort((a, b) => a.frame - b.frame);
    let k = 0;
    for (let f = 0; f < opts.frames && !inst.error && inst.game; f++) {
        while (k < script.length && script[k].frame <= f) {
            const ev = script[k++];
            const g = inst.game;
            if (ev.type === "keydown") g.keyEvent(ev.key ?? "", true);
            else if (ev.type === "keyup") g.keyEvent(ev.key ?? "", false);
            else g.pointerEvent(ev.type === "pointerdown" ? "down" : ev.type === "pointerup" ? "up" : "move", ev.x ?? 0, ev.y ?? 0);
        }
        inst.step();
        if (!inst.error) opts.probe?.(inst.game, f);
    }
    return { instance: inst, game: inst.game, error: inst.error, logs: inst.logs };
}
