// Kotlin Quest: run a Kotlin program and collect its output. The public entry point of the engine.
import { KError } from "../../exposed-quest/kotlin-parse";
import { checkProgram } from "./check";
import { Interp, PRELUDE, QUAL } from "./interp";
import { parseProgram } from "./parse";
import { KList, Thrown } from "./values";

export type RunError = { kind: "syntax" | "unsupported" | "compile" | "runtime"; message: string; line: number; exception?: string };
export type RunResult = { ok: boolean; out: string; chunks: { t: number; text: string }[]; error?: RunError; steps: number; clockMs: number; usedClock: boolean };

let preludeProg: ReturnType<typeof parseProgram> | null = null;

/** Run a whole Kotlin file. Compile problems are reported before anything runs, like kotlinc does. */
export function runKotlin(src: string, opts: { stdin?: string; maxSteps?: number } = {}): RunResult {
    const I = new Interp();
    I.stdin = opts.stdin === undefined ? [] : opts.stdin.split("\n");
    if (opts.maxSteps) I.maxSteps = opts.maxSteps;
    const fail = (e: unknown, discard: boolean): RunResult => {
        const sorted = I.chunks.slice().sort((a, b) => a.t - b.t || a.seq - b.seq);
        const base = { chunks: sorted.map((c) => ({ t: c.t, text: c.text })), steps: I.steps, clockMs: I.clock, usedClock: I.chunks.some((c) => c.t > 0) };
        if (e instanceof KError) return { ok: false, out: discard ? "" : sorted.map((c) => c.text).join(""), ...base, chunks: discard ? [] : base.chunks, error: { kind: e.kind, message: e.message, line: e.line, exception: e.exception } };
        if (e instanceof Thrown) {
            const name = e.obj.cls.prelude ? (QUAL[e.obj.cls.name] ?? e.obj.cls.name) : e.obj.cls.name;
            return { ok: false, out: sorted.map((c) => c.text).join(""), ...base, error: { kind: "runtime", message: `Exception in thread "main" ${I.str(e.obj)}`, line: e.line, exception: name } };
        }
        if (e instanceof RangeError) return { ok: false, out: sorted.map((c) => c.text).join(""), ...base, error: { kind: "runtime", message: 'Exception in thread "main" java.lang.StackOverflowError', line: I.line, exception: "java.lang.StackOverflowError" } };
        throw e;
    };
    try {
        preludeProg ??= parseProgram(PRELUDE);
        I.load(preludeProg, true);
        for (const c of I.classes.values()) c.prelude = true;
        const prog = parseProgram(src);
        checkProgram(prog, I.classes);
        I.load(prog);
        const mains = I.funs.get("main");
        if (!mains) throw new KError("compile", "Unresolved reference: main. A program needs fun main() { ... }", 1);
        I.runTop(prog);
        I.scopeQ.push({ queue: [], failed: null, maxFinish: 0 });
        I.callDef(mains[0], mains[0].params.length ? [new KList([])] : [], [], undefined, undefined, I.globals);
        I.flush();
        const sorted = I.chunks.slice().sort((a, b) => a.t - b.t || a.seq - b.seq);
        return { ok: true, out: sorted.map((c) => c.text).join(""), chunks: sorted.map((c) => ({ t: c.t, text: c.text })), steps: I.steps, clockMs: I.clock, usedClock: I.chunks.some((c) => c.t > 0) };
    } catch (e) {
        return fail(e, e instanceof KError && (e.kind === "compile" || e.kind === "syntax" || e.kind === "unsupported"));
    }
}
