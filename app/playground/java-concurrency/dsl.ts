// Small helpers to write a thread as Java lines plus the atomic steps each line stands for.
import type { Code, Cond, Op, Program, Step, ThreadDef, Val, Arith } from "./engine";

export class CB {
    lines: string[] = [];
    steps: Step[] = [];
    labels: Record<string, number> = {};
    /** Add a line of Java and return its index */
    text(t: string) {
        this.lines.push(t);
        return this.lines.length - 1;
    }
    /** Add the steps that a line stands for (a line may be used many times, e.g. in a loop) */
    emit(line: number, ...ops: Op[]) {
        for (const o of ops) this.steps.push({ ...o, line });
    }
    /** A line of Java plus its steps */
    line(t: string, ...ops: Op[]) {
        const i = this.text(t);
        this.emit(i, ...ops);
        return i;
    }
    mark(name: string) {
        this.labels[name] = this.steps.length;
    }
    done(): Code {
        return { lines: this.lines, steps: this.steps, labels: this.labels };
    }
}

export const rd = (f: string, r: string, ix?: string): Op => ({ k: "read", f, r, ix });
export const wr = (f: string, v: Val, ix?: string): Op => ({ k: "write", f, v, ix });
export const calc = (r: string, a: Val, op: Arith, b: Val): Op => ({ k: "calc", r, a, op, b });
export const lock = (m: string, sync = true): Op => ({ k: "lock", m, sync });
export const unlock = (m: string): Op => ({ k: "unlock", m });
export const tryLock = (m: string, r: string): Op => ({ k: "tryLock", m, r });
export const wait = (m: string, set?: string): Op => ({ k: "wait", m, set });
export const notify = (m: string, all = false, set?: string): Op => ({ k: "notify", m, all, set });
export const cas = (f: string, expect: Val, v: Val, r: string): Op => ({ k: "cas", f, expect, v, r });
export const add = (f: string, d: number, r?: string, peak?: string): Op => ({ k: "addGet", f, d, r, peak });
export const sleep = (n: number): Op => ({ k: "sleep", n });
export const jmp = (to: string): Op => ({ k: "jmp", to });
export const jif = (a: Val, c: Cond["cmp"], b: Val, to: string): Op => ({ k: "jmpIf", c: { a, cmp: c, b }, to });

export type Part = { def: ThreadDef; cb: CB };
export const part = (id: string, name: string, cb: CB, opts: { autostart?: boolean; virtual?: boolean } = {}): Part => ({
    def: { id, name, code: id, autostart: opts.autostart ?? true, virtual: opts.virtual },
    cb,
});

type Extra = Partial<Pick<Program, "latches" | "sems" | "queues" | "futures" | "spurious" | "carriers" | "pinning" | "timed" | "invariant">>;

export function assemble(base: { title: string; shared: string[]; mem: Record<string, number>; volatile?: string[]; result: Program["result"]; good: Program["good"] } & Extra, parts: Part[], tasks: Record<string, CB> = {}): Program {
    const codes: Record<string, Code> = {};
    for (const p of parts) codes[p.def.id] = p.cb.done();
    for (const [k, cb] of Object.entries(tasks)) codes[k] = cb.done();
    return { ...base, volatile: base.volatile ?? [], threads: parts.map((p) => p.def), codes };
}
