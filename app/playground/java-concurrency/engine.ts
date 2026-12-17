// A small simulated JVM memory model for teaching. NOT the full Java Memory Model.
// Threads are lists of atomic steps. The explorer tries every interleaving of those steps.
//
// Teaching model of visibility:
//  - Every write goes straight to main memory.
//  - A plain (non-volatile) read keeps a private copy in the reading thread. Later plain reads of the
//    same field may return that copy, even if memory changed (a stale read).
//  - A thread drops its private copies at synchronization points: lock acquire, volatile read,
//    atomic operation, join, latch await, semaphore acquire, Future.get.
//  - Thread start gives the new thread empty copies.

export type Val = number | string; // string = register name
export type Cmp = "==" | "!=" | "<" | "<=" | ">" | ">=";
export type Cond = { a: Val; cmp: Cmp; b: Val };
export type Arith = "+" | "-" | "*" | "/" | "%";

export type Op =
    | { k: "read"; f: string; r: string; ix?: string }
    | { k: "write"; f: string; v: Val; ix?: string }
    | { k: "calc"; r: string; a: Val; op: Arith; b: Val }
    | { k: "lock"; m: string; sync?: boolean }
    | { k: "unlock"; m: string }
    | { k: "tryLock"; m: string; r: string }
    | { k: "wait"; m: string; set?: string }
    | { k: "notify"; m: string; set?: string; all?: boolean }
    | { k: "cas"; f: string; expect: Val; v: Val; r: string }
    | { k: "addGet"; f: string; d: number; r?: string; peak?: string }
    | { k: "countDown"; l: string }
    | { k: "awaitLatch"; l: string }
    | { k: "acquire"; s: string }
    | { k: "release"; s: string }
    | { k: "start"; t: string }
    | { k: "join"; t: string }
    | { k: "sleep"; n: number }
    | { k: "submit"; q: string; task: string }
    | { k: "work"; q: string }
    | { k: "shutdown"; q: string }
    | { k: "complete"; fut: string; v: Val }
    | { k: "fail"; fut: string; msg: string }
    | { k: "stage"; how: "apply" | "combine" | "exceptionally"; out: string; deps: string[]; op?: Arith; c?: number }
    | { k: "futGet"; fut: string; r: string; how: "join" | "get"; safe?: number }
    | { k: "throw"; msg: string }
    | { k: "jmp"; to: string }
    | { k: "jmpIf"; c: Cond; to: string };

export type Step = Op & { line?: number };
export type Code = { lines: string[]; steps: Step[]; labels: Record<string, number> };
export type ThreadDef = { id: string; name: string; code: string; autostart: boolean; virtual?: boolean };

export type Program = {
    title: string;
    shared: string[];
    threads: ThreadDef[];
    codes: Record<string, Code>;
    mem: Record<string, number>;
    volatile: string[];
    latches?: Record<string, number>;
    sems?: Record<string, number>;
    queues?: Record<string, string[]>;
    futures?: string[];
    spurious?: boolean;
    carriers?: number;
    pinning?: "java21" | "java24";
    timed?: boolean;
    result: (s: State) => string;
    good: (s: State) => boolean;
    invariant?: (s: State) => string | null;
};

export type TState = {
    st: "new" | "ready" | "waiting" | "sleeping" | "done" | "failed";
    fr: { c: string; pc: number }[];
    regs: Record<string, number>;
    cache: Record<string, number>;
    wake?: number;
    ph?: { m: string; n: number; set: string };
    err?: string;
    tasks: string[];
};
export type State = {
    mem: Record<string, number>;
    th: TState[];
    mon: Record<string, { o: number; n: number; sync: boolean }>;
    ws: Record<string, number[]>;
    latch: Record<string, number>;
    sem: Record<string, number>;
    q: Record<string, { items: string[]; closed: boolean }>;
    fut: Record<string, { done: boolean; v?: number; exc?: string }>;
    clock: number;
    mounted: number[];
    viol?: string;
    steps: number;
};

export type Move = { t: number; c: number; sp: boolean };
export type Kind = "good" | "bad" | "deadlock" | "stuck" | "hang";

// ---------------------------------------------------------------- helpers
const ser = (o: Record<string, unknown>) =>
    Object.keys(o)
        .sort()
        .map((k) => `${k}=${o[k]}`)
        .join(",");
const clone = <T>(x: T): T => structuredClone(x);
export const tidIndex = (p: Program, id: string) => p.threads.findIndex((t) => t.id === id);

export function init(p: Program): State {
    const s: State = {
        mem: { ...p.mem },
        th: p.threads.map((d) => ({ st: d.autostart ? "ready" : "new", fr: [{ c: d.code, pc: 0 }], regs: {}, cache: {}, tasks: [] })),
        mon: {},
        ws: {},
        latch: { ...(p.latches ?? {}) },
        sem: { ...(p.sems ?? {}) },
        q: Object.fromEntries(Object.entries(p.queues ?? {}).map(([k, v]) => [k, { items: [...v], closed: false }])),
        fut: Object.fromEntries((p.futures ?? []).map((f) => [f, { done: false }])),
        clock: 0,
        mounted: [],
        steps: 0,
    };
    for (let i = 0; i < s.th.length; i++) normalize(s, p, i);
    settle(s, p);
    return s;
}

export function key(s: State, p: Program): string {
    const parts: string[] = [ser(s.mem), p.timed ? String(s.clock) : "", s.viol ?? ""];
    for (const t of s.th) {
        const rel = t.wake === undefined ? "" : p.timed ? String(t.wake) : String(t.wake - s.clock);
        parts.push(`${t.st}|${t.fr.map((f) => f.c + ":" + f.pc).join(">")}|${ser(t.regs)}|${ser(t.cache)}|${rel}|${t.ph ? t.ph.m + t.ph.n + t.ph.set : ""}|${t.err ?? ""}|${t.tasks.length}`);
    }
    parts.push(
        Object.keys(s.mon)
            .sort()
            .map((k) => `${k}:${s.mon[k].o}:${s.mon[k].n}`)
            .join(","),
    );
    parts.push(
        Object.keys(s.ws)
            .sort()
            .map((k) => `${k}:${s.ws[k].join("+")}`)
            .join(","),
    );
    parts.push(ser(s.latch), ser(s.sem));
    parts.push(
        Object.keys(s.q)
            .sort()
            .map((k) => `${k}:${s.q[k].items.join("+")}:${s.q[k].closed}`)
            .join(","),
    );
    parts.push(
        Object.keys(s.fut)
            .sort()
            .map((k) => `${k}:${s.fut[k].done}:${s.fut[k].v ?? ""}:${s.fut[k].exc ?? ""}`)
            .join(","),
    );
    if (p.carriers) parts.push([...s.mounted].sort((a, b) => a - b).join("+"));
    return parts.join("#");
}

const val = (th: TState, v: Val) => (typeof v === "number" ? v : (th.regs[v] ?? 0));
const arith = (a: number, op: Arith, b: number) => (op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : op === "/" ? Math.trunc(a / b) : a % b);
const cmp = (a: number, c: Cmp, b: number) => (c === "==" ? a === b : c === "!=" ? a !== b : c === "<" ? a < b : c === "<=" ? a <= b : c === ">" ? a > b : a >= b);
const isVol = (p: Program, f: string) => p.volatile.includes(f);
const effName = (th: TState, f: string, ix?: string) => (ix ? f + String(val(th, ix)) : f);

export function curStep(s: State, p: Program, t: number): Step | null {
    const th = s.th[t];
    const top = th.fr[th.fr.length - 1];
    if (!top) return null;
    return p.codes[top.c].steps[top.pc] ?? null;
}

function normalize(s: State, p: Program, t: number) {
    const th = s.th[t];
    if (th.st !== "ready") return;
    while (th.fr.length && th.fr[th.fr.length - 1].pc >= p.codes[th.fr[th.fr.length - 1].c].steps.length) th.fr.pop();
    if (!th.fr.length) th.st = "done";
}

function failThread(s: State, t: number, msg: string) {
    const th = s.th[t];
    th.st = "failed";
    th.err = msg;
    th.fr = [];
    for (const m of Object.values(s.mon)) {
        if (m.o === t && m.sync) {
            m.o = -1;
            m.n = 0;
        }
    }
}

/** Can thread t run its next step right now, ignoring carrier limits? */
function runnable(s: State, p: Program, t: number): boolean {
    const th = s.th[t];
    if (th.st !== "ready") return false;
    if (th.ph) {
        const m = s.mon[th.ph.m];
        return !m || m.o === -1 || m.o === t;
    }
    const op = curStep(s, p, t);
    if (!op) return true;
    switch (op.k) {
        case "lock": {
            const m = s.mon[op.m];
            return !m || m.o === -1 || m.o === t;
        }
        case "awaitLatch":
            return (s.latch[op.l] ?? 0) === 0;
        case "acquire":
            return (s.sem[op.s] ?? 0) > 0;
        case "join": {
            const x = s.th[tidIndex(p, op.t)];
            return x.st === "done" || x.st === "failed";
        }
        case "work": {
            const q = s.q[op.q];
            return q.items.length > 0 || q.closed;
        }
        case "stage":
            return op.deps.every((d) => s.fut[d].done);
        case "futGet":
            return s.fut[op.fut].done;
        default:
            return true;
    }
}

const holdsSync = (s: State, t: number) => Object.values(s.mon).some((m) => m.o === t && m.sync);

function pinned(s: State, p: Program, t: number): boolean {
    if (p.pinning !== "java21") return false;
    const th = s.th[t];
    if (holdsSync(s, t)) return true;
    if (th.st === "waiting" && th.ph && s.mon[th.ph.m]?.sync) return true;
    const op = curStep(s, p, t);
    return th.st === "ready" && !!op && op.k === "lock" && !!op.sync;
}

function updateMounts(s: State, p: Program) {
    if (!p.carriers) return;
    s.mounted = s.mounted.filter((t) => runnable(s, p, t) || pinned(s, p, t));
}

export function moves(s: State, p: Program): Move[] {
    const out: Move[] = [];
    for (let t = 0; t < s.th.length; t++) {
        const th = s.th[t];
        if (th.st === "waiting") {
            if (p.spurious) out.push({ t, c: 0, sp: true });
            continue;
        }
        if (!runnable(s, p, t)) continue;
        if (p.carriers && p.threads[t].virtual && !s.mounted.includes(t) && s.mounted.length >= p.carriers) continue;
        const op = curStep(s, p, t);
        if (op && op.k === "notify" && !th.ph) {
            const set = op.set ?? op.m;
            const n = s.ws[set]?.length ?? 0;
            if (!op.all && n > 1) {
                for (let c = 0; c < n; c++) out.push({ t, c, sp: false });
                continue;
            }
        }
        out.push({ t, c: 0, sp: false });
    }
    return out;
}

/** When nobody can run and somebody sleeps, time passes until the first sleeper wakes. */
export function settle(s: State, p: Program): string | null {
    let note: string | null = null;
    updateMounts(s, p);
    for (;;) {
        if (moves(s, p).some((m) => !m.sp)) break;
        let min = Infinity;
        for (const th of s.th) if (th.st === "sleeping" && th.wake !== undefined && th.wake < min) min = th.wake;
        if (min === Infinity) break;
        s.clock = min;
        note = `time passes: clock = ${min}`;
        for (let t = 0; t < s.th.length; t++) {
            const th = s.th[t];
            if (th.st === "sleeping" && th.wake !== undefined && th.wake <= min) {
                th.st = "ready";
                th.wake = undefined;
                normalize(s, p, t);
            }
        }
        updateMounts(s, p);
    }
    return note;
}

export type Event = { t: number; code: string; pc: number; line: number | null; text: string; note?: string };

export function exec(s: State, p: Program, mv: Move): Event {
    const t = mv.t;
    const th = s.th[t];
    const name = p.threads[t].name;
    const top = th.fr[th.fr.length - 1];
    const ev: Event = { t, code: top?.c ?? "", pc: top?.pc ?? 0, line: null, text: "" };
    s.steps++;
    if (p.carriers && p.threads[t].virtual && !s.mounted.includes(t)) s.mounted.push(t);

    if (mv.sp) {
        const set = th.ph!.set;
        s.ws[set] = (s.ws[set] ?? []).filter((x) => x !== t);
        th.st = "ready";
        ev.text = `${name} wakes up with no notify (a spurious wakeup)`;
        finish(s, p, t, ev);
        return ev;
    }
    if (th.ph) {
        const m = (s.mon[th.ph.m] ??= { o: -1, n: 0, sync: true });
        m.o = t;
        m.n = th.ph.n;
        th.cache = {};
        th.ph = undefined;
        top.pc++;
        ev.text = `${name} gets the lock back and carries on after wait()`;
        finish(s, p, t, ev);
        return ev;
    }
    const op = curStep(s, p, t)!;
    ev.line = op.line ?? null;
    let advance = true;
    switch (op.k) {
        case "read": {
            const nm = effName(th, op.f, op.ix);
            const fresh = s.mem[nm] ?? 0;
            let v = fresh;
            if (isVol(p, op.f)) {
                th.cache = {};
                ev.text = `reads volatile ${nm} = ${v} from memory`;
            } else if (nm in th.cache) {
                v = th.cache[nm];
                ev.text = v !== fresh ? `reads ${nm} = ${v} from its own copy (memory has ${fresh}: STALE)` : `reads ${nm} = ${v} from its own copy`;
                if (v !== fresh) ev.note = "stale";
            } else {
                th.cache[nm] = v;
                ev.text = `reads ${nm} = ${v} from memory`;
            }
            th.regs[op.r] = v;
            th.regs[op.r + "#ver"] = s.mem[nm + "#ver"] ?? 0;
            break;
        }
        case "write": {
            const nm = effName(th, op.f, op.ix);
            const v = val(th, op.v);
            s.mem[nm] = v;
            delete th.cache[nm];
            ev.text = `writes ${nm} = ${v}${isVol(p, op.f) ? " (volatile)" : ""}`;
            break;
        }
        case "calc": {
            const v = arith(val(th, op.a), op.op, val(th, op.b));
            th.regs[op.r] = v;
            ev.text = `${op.r} = ${val(th, op.a)} ${op.op} ${val(th, op.b)} = ${v}`;
            break;
        }
        case "lock": {
            const m = (s.mon[op.m] ??= { o: -1, n: 0, sync: !!op.sync });
            m.sync = !!op.sync;
            if (m.o === -1) th.cache = {};
            m.o = t;
            m.n++;
            ev.text = m.n > 1 ? `re-enters ${op.m} (count ${m.n})` : `takes ${op.m}`;
            break;
        }
        case "unlock": {
            const m = s.mon[op.m];
            if (!m || m.o !== t) {
                failThread(s, t, `IllegalMonitorStateException: not the owner of ${op.m}`);
                ev.text = `fails: IllegalMonitorStateException (does not hold ${op.m})`;
                advance = false;
            } else {
                m.n--;
                if (m.n === 0) m.o = -1;
                ev.text = `releases ${op.m}`;
            }
            break;
        }
        case "tryLock": {
            const m = (s.mon[op.m] ??= { o: -1, n: 0, sync: false });
            if (m.o === -1 || m.o === t) {
                if (m.o === -1) th.cache = {};
                m.o = t;
                m.n++;
                th.regs[op.r] = 1;
                ev.text = `tryLock(${op.m}) succeeds`;
            } else {
                th.regs[op.r] = 0;
                ev.text = `tryLock(${op.m}) fails (held by ${p.threads[m.o].name})`;
            }
            break;
        }
        case "wait": {
            const m = s.mon[op.m];
            const set = op.set ?? op.m;
            if (!m || m.o !== t) {
                failThread(s, t, `IllegalMonitorStateException: wait() without holding ${op.m}`);
                ev.text = `fails: IllegalMonitorStateException`;
                advance = false;
            } else {
                th.ph = { m: op.m, n: m.n, set };
                m.o = -1;
                m.n = 0;
                th.st = "waiting";
                (s.ws[set] ??= []).push(t);
                ev.text = `waits on ${set} and gives up ${op.m}`;
                advance = false;
            }
            break;
        }
        case "notify": {
            const m = s.mon[op.m];
            const set = op.set ?? op.m;
            if (!m || m.o !== t) {
                failThread(s, t, `IllegalMonitorStateException: notify() without holding ${op.m}`);
                ev.text = `fails: IllegalMonitorStateException`;
                advance = false;
            } else {
                const w = s.ws[set] ?? [];
                const woken = op.all ? w.splice(0, w.length) : w.length ? w.splice(Math.min(mv.c, w.length - 1), 1) : [];
                for (const x of woken) s.th[x].st = "ready";
                ev.text = woken.length ? `${op.all ? "notifyAll" : "notify"} wakes ${woken.map((x) => p.threads[x].name).join(", ")}` : `${op.all ? "notifyAll" : "notify"}: nobody is waiting, the signal is lost`;
            }
            break;
        }
        case "cas": {
            const cur = s.mem[op.f] ?? 0;
            const ok = cur === val(th, op.expect);
            // audit values for the ABA lesson: how many successful CASes happened since the expected value was read
            if (typeof op.expect === "string") th.regs[op.r + "#abav"] = (s.mem[op.f + "#ver"] ?? 0) - (th.regs[op.expect + "#ver"] ?? 0);
            if (ok) {
                s.mem[op.f] = val(th, op.v);
                s.mem[op.f + "#ver"] = (s.mem[op.f + "#ver"] ?? 0) + 1;
            }
            th.regs[op.r] = ok ? 1 : 0;
            th.cache = {};
            ev.text = ok ? `compareAndSet(${op.f}, ${val(th, op.expect)} → ${val(th, op.v)}) succeeds` : `compareAndSet(${op.f}, expect ${val(th, op.expect)}) fails: it is ${cur}`;
            break;
        }
        case "addGet": {
            const v = (s.mem[op.f] ?? 0) + op.d;
            s.mem[op.f] = v;
            if (op.r) th.regs[op.r] = v;
            if (op.peak) s.mem[op.peak] = Math.max(s.mem[op.peak] ?? 0, v);
            th.cache = {};
            ev.text = `atomic ${op.f} ${op.d >= 0 ? "+" : "-"}= ${Math.abs(op.d)} → ${v}`;
            break;
        }
        case "countDown":
            s.latch[op.l] = Math.max(0, (s.latch[op.l] ?? 0) - 1);
            ev.text = `${op.l}.countDown() → ${s.latch[op.l]}`;
            break;
        case "awaitLatch":
            th.cache = {};
            ev.text = `${op.l}.await() returns (count is 0)`;
            break;
        case "acquire":
            s.sem[op.s]--;
            th.cache = {};
            ev.text = `${op.s}.acquire() → ${s.sem[op.s]} permits left`;
            break;
        case "release":
            s.sem[op.s]++;
            ev.text = `${op.s}.release() → ${s.sem[op.s]} permits`;
            break;
        case "start": {
            const x = tidIndex(p, op.t);
            if (s.th[x].st === "new") {
                s.th[x].st = "ready";
                normalize(s, p, x);
            }
            ev.text = `starts ${p.threads[x].name}`;
            break;
        }
        case "join": {
            th.cache = {};
            ev.text = `join() returns: ${p.threads[tidIndex(p, op.t)].name} has finished`;
            break;
        }
        case "sleep":
            th.st = "sleeping";
            th.wake = s.clock + op.n;
            ev.text = `sleeps ${op.n} (other threads can run)`;
            break;
        case "submit":
            s.q[op.q].items.push(op.task);
            ev.text = `submits ${op.task} to the ${op.q} queue`;
            break;
        case "work": {
            const q = s.q[op.q];
            if (q.items.length) {
                const task = q.items.shift()!;
                th.fr.push({ c: task, pc: 0 });
                th.tasks.push(task);
                ev.text = `takes ${task} from the queue`;
                advance = false;
            } else {
                ev.text = `queue is closed and empty: ${name} ends`;
            }
            break;
        }
        case "shutdown":
            s.q[op.q].closed = true;
            ev.text = `shutdown(): no new tasks, workers end when the queue is empty`;
            break;
        case "complete":
            s.fut[op.fut] = { done: true, v: val(th, op.v) };
            ev.text = `completes ${op.fut} with ${val(th, op.v)}`;
            break;
        case "fail":
            s.fut[op.fut] = { done: true, exc: op.msg };
            ev.text = `completes ${op.fut} exceptionally: ${op.msg}`;
            break;
        case "stage": {
            const ds = op.deps.map((d) => s.fut[d]);
            const bad = ds.find((d) => d.exc);
            const wrap = (e: string) => (e.startsWith("CompletionException") ? e : `CompletionException: ${e}`);
            if (op.how === "exceptionally") {
                s.fut[op.out] = bad ? { done: true, v: op.c ?? 0 } : { done: true, v: ds[0].v };
                ev.text = bad ? `${op.out}: handler turns the failure into ${op.c}` : `${op.out}: no failure, passes ${ds[0].v} on`;
            } else if (bad) {
                s.fut[op.out] = { done: true, exc: wrap(bad.exc!) };
                ev.text = `${op.out}: skipped because an input failed (${wrap(bad.exc!)})`;
            } else {
                const v = op.how === "combine" ? arith(ds[0].v!, op.op ?? "+", ds[1].v!) : arith(ds[0].v!, op.op ?? "+", op.c ?? 0);
                s.fut[op.out] = { done: true, v };
                ev.text = `${op.out} = ${v}`;
            }
            break;
        }
        case "futGet": {
            const f = s.fut[op.fut];
            th.cache = {};
            if (f.exc) {
                if (op.safe !== undefined) {
                    th.regs[op.r] = op.safe;
                    ev.text = `${op.fut}.${op.how}() throws, the catch block uses ${op.safe}`;
                } else {
                    const inner = f.exc.replace(/^CompletionException: /, "");
                    const e = op.how === "join" ? `CompletionException: ${inner}` : `ExecutionException: ${inner}`;
                    failThread(s, t, e);
                    ev.text = `${op.fut}.${op.how}() throws ${e}`;
                    advance = false;
                }
            } else {
                th.regs[op.r] = f.v ?? 0;
                ev.text = `${op.fut}.${op.how}() returns ${f.v}`;
            }
            break;
        }
        case "throw":
            failThread(s, t, op.msg);
            ev.text = `throws ${op.msg}`;
            advance = false;
            break;
        case "jmp": {
            top.pc = p.codes[top.c].labels[op.to];
            advance = false;
            ev.text = `jumps back`;
            break;
        }
        case "jmpIf": {
            const yes = cmp(val(th, op.c.a), op.c.cmp, val(th, op.c.b));
            ev.text = `${yes ? "branch taken" : "branch not taken"}: ${val(th, op.c.a)} ${op.c.cmp} ${val(th, op.c.b)} is ${yes}`;
            if (yes) {
                top.pc = p.codes[top.c].labels[op.to];
                advance = false;
            }
            break;
        }
    }
    if (advance && th.fr.length && th.fr[th.fr.length - 1] === top) top.pc++;
    finish(s, p, t, ev);
    return ev;
}

function finish(s: State, p: Program, t: number, ev: Event) {
    normalize(s, p, t);
    if (p.invariant && !s.viol) {
        const v = p.invariant(s);
        if (v) {
            s.viol = v;
            ev.note = ev.note ? `${ev.note}; ${v}` : v;
        }
    }
    const tick = settle(s, p);
    if (tick) ev.note = ev.note ? `${ev.note}; ${tick}` : tick;
}

// ---------------------------------------------------------------- blocked threads, wait-for graph
export type Blocked = { t: number; why: string; on: string | null; owner: number | null };

export function blocked(s: State, p: Program): Blocked[] {
    const out: Blocked[] = [];
    for (let t = 0; t < s.th.length; t++) {
        const th = s.th[t];
        if (th.st === "waiting") {
            out.push({ t, why: `waits in ${th.ph!.set}.wait(), needs a notify`, on: null, owner: null });
            continue;
        }
        if (th.st !== "ready" || runnable(s, p, t)) continue;
        if (th.ph) {
            out.push({ t, why: `waits to get ${th.ph.m} back`, on: th.ph.m, owner: s.mon[th.ph.m].o });
            continue;
        }
        const op = curStep(s, p, t);
        if (!op) continue;
        if (op.k === "lock") out.push({ t, why: `waits for ${op.m}`, on: op.m, owner: s.mon[op.m].o });
        else if (op.k === "join") out.push({ t, why: `waits for ${op.t} to finish`, on: null, owner: tidIndex(p, op.t) });
        else if (op.k === "awaitLatch") out.push({ t, why: `waits at ${op.l}.await()`, on: null, owner: null });
        else if (op.k === "acquire") out.push({ t, why: `waits for a permit of ${op.s}`, on: null, owner: null });
        else if (op.k === "work") out.push({ t, why: `waits for a task in the ${op.q} queue`, on: null, owner: null });
        else if (op.k === "futGet") out.push({ t, why: `waits for ${op.fut}`, on: null, owner: null });
        else if (op.k === "stage") out.push({ t, why: `waits for its inputs`, on: null, owner: null });
        else out.push({ t, why: "cannot run (no free carrier thread)", on: null, owner: null });
    }
    return out;
}

/** A cycle in "thread waits for a lock held by thread" edges, or null. */
export function findCycle(b: Blocked[]): number[] | null {
    const next = new Map<number, number>();
    for (const x of b) if (x.owner !== null && x.owner >= 0) next.set(x.t, x.owner);
    for (const start of next.keys()) {
        const seen: number[] = [];
        let cur: number | undefined = start;
        while (cur !== undefined && !seen.includes(cur)) {
            seen.push(cur);
            cur = next.get(cur);
        }
        if (cur !== undefined) return seen.slice(seen.indexOf(cur));
    }
    return null;
}

export type Ending = { kind: Kind; label: string; cycle: number[] | null };

export function ending(s: State, p: Program): Ending {
    const alive = s.th.some((t) => t.st === "ready" || t.st === "waiting" || t.st === "sleeping");
    if (!alive) {
        const base = p.result(s);
        const errs = s.th.map((t, i) => (t.err ? `${p.threads[i].name} failed: ${t.err}` : "")).filter(Boolean);
        const label = [base, ...errs].join(" · ");
        const good = p.good(s) && !s.viol;
        return { kind: good ? "good" : "bad", label: s.viol ? `${label} ⚠ ${s.viol}` : label, cycle: null };
    }
    const b = blocked(s, p);
    const cyc = findCycle(b);
    if (cyc) return { kind: "deadlock", label: `💀 deadlock: ${cyc.map((t) => p.threads[t].name).join(" → ")} → ${p.threads[cyc[0]].name}`, cycle: cyc };
    return { kind: "stuck", label: `⏳ stuck forever: ${b.length} thread(s) waiting${s.viol ? ` ⚠ ${s.viol}` : ""}`, cycle: null };
}

// ---------------------------------------------------------------- schedules and runs
export type Token = { id: string; c: number; sp: boolean };
export const parseToken = (tok: string): Token => {
    const m = /^([A-Za-z0-9_]+?)(?::(\d+)|(!))?$/.exec(tok);
    return m ? { id: m[1], c: m[2] ? Number(m[2]) : 0, sp: !!m[3] } : { id: tok, c: 0, sp: false };
};
export const tokenOf = (p: Program, mv: Move) => p.threads[mv.t].id + (mv.sp ? "!" : mv.c > 0 ? `:${mv.c}` : "");

export type Frame = { n: number; token: string; tid: string; ev: Event | null; skipped: boolean; state: State | null };
export type Run = { prog: Program; frames: Frame[]; final: State; end: Ending; taken: string[]; capped: boolean };

const MAX_SNAP_THREADS = 60;
const MAX_SNAPS = 500;

function snapshot(s: State, p: Program, n: number) {
    return p.threads.length <= MAX_SNAP_THREADS && n < MAX_SNAPS ? clone(s) : null;
}

type RunOpts = { cap?: number; stopAtEnd?: boolean };

export function runSchedule(p: Program, tokens: string[], opts: RunOpts = {}): Run {
    const cap = opts.cap ?? Math.max(600, (p.threads.length + Object.values(p.queues ?? {}).reduce((a, q) => a + q.length, 0)) * 6 + 200);
    const s = init(p);
    const frames: Frame[] = [{ n: 0, token: "", tid: "", ev: null, skipped: false, state: snapshot(s, p, 0) }];
    const taken: string[] = [];
    let last = frames[0].state;
    let rr = -1;
    const push = (token: string, mv: Move | null) => {
        if (mv) {
            const ev = exec(s, p, mv);
            last = snapshot(s, p, frames.length);
            taken.push(token);
            rr = mv.t;
            frames.push({ n: frames.length, token, tid: p.threads[mv.t].id, ev, skipped: false, state: last });
        } else {
            frames.push({ n: frames.length, token, tid: parseToken(token).id, ev: null, skipped: true, state: last });
        }
    };
    for (const tok of tokens) {
        if (s.steps >= cap) break;
        const pt = parseToken(tok);
        const idx = tidIndex(p, pt.id);
        const mv = idx < 0 ? undefined : moves(s, p).find((m) => m.t === idx && m.c === pt.c && m.sp === pt.sp);
        push(tok, mv ?? null);
    }
    let capped = false;
    if (!opts.stopAtEnd) {
        while (s.steps < cap) {
            const ms = moves(s, p).filter((m) => !m.sp);
            if (!ms.length) break;
            const pick = ms.find((m) => m.t > rr) ?? ms[0];
            push(tokenOf(p, pick), pick);
        }
        capped = s.steps >= cap && moves(s, p).some((m) => !m.sp);
    }
    const end = capped ? ({ kind: "hang", label: `♾ still running after ${cap} steps (a loop that never ends?)`, cycle: null } as Ending) : ending(s, p);
    return { prog: p, frames, final: s, end, taken, capped };
}

export function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A random schedule from a seed. Returns the tokens it took, so you can replay or edit it. */
export function randomSchedule(p: Program, seed: number, cap = 300): string[] {
    const r = rng(seed);
    const s = init(p);
    const taken: string[] = [];
    while (s.steps < cap) {
        const all = moves(s, p);
        const normal = all.filter((m) => !m.sp);
        const sp = all.filter((m) => m.sp);
        if (!normal.length) break;
        const pool = sp.length && r() < 0.1 ? sp : normal;
        const mv = pool[Math.floor(r() * pool.length)];
        taken.push(tokenOf(p, mv));
        exec(s, p, mv);
    }
    return taken;
}

// ---------------------------------------------------------------- exhaustive exploration
export type Outcome = { label: string; kind: Kind; count: number | null; example: string[] };
export type Explored = {
    outcomes: Outcome[];
    states: number;
    interleavings: number | null;
    truncated: boolean;
    hang: Outcome | null;
};

type Node = { parent: number; via: string; to: number[]; toks: string[]; tids: number[]; en: number[]; end: Ending | null };

export function explore(p: Program, maxStates = 150000): Explored {
    const nodes: Node[] = [];
    const states: (State | null)[] = [];
    const index = new Map<string, number>();
    const s0 = init(p);
    index.set(key(s0, p), 0);
    nodes.push({ parent: -1, via: "", to: [], toks: [], tids: [], en: [], end: null });
    states.push(s0);
    let truncated = false;
    for (let i = 0; i < nodes.length; i++) {
        const s = states[i]!;
        states[i] = null;
        const ms = moves(s, p);
        const normal = ms;
        if (!ms.some((m) => !m.sp)) {
            nodes[i].end = ending(s, p);
            continue;
        }
        nodes[i].en = [...new Set(normal.map((m) => m.t))];
        for (const m of normal) {
            if (nodes.length >= maxStates) {
                truncated = true;
                break;
            }
            const n = clone(s);
            exec(n, p, m);
            const k = key(n, p);
            let j = index.get(k);
            const tok = tokenOf(p, m);
            if (j === undefined) {
                j = nodes.length;
                index.set(k, j);
                nodes.push({ parent: i, via: tok, to: [], toks: [], tids: [], en: [], end: null });
                states.push(n);
            }
            nodes[i].to.push(j);
            nodes[i].toks.push(tok);
            nodes[i].tids.push(m.t);
        }
    }
    const pathTo = (i: number) => {
        const out: string[] = [];
        for (let x = i; nodes[x].parent >= 0; x = nodes[x].parent) out.push(nodes[x].via);
        return out.reverse();
    };

    // strongly connected components (iterative Tarjan)
    const N = nodes.length;
    const idx = new Array<number>(N).fill(-1);
    const low = new Array<number>(N).fill(0);
    const onSt = new Array<boolean>(N).fill(false);
    const comp = new Array<number>(N).fill(-1);
    const stack: number[] = [];
    const order: number[][] = []; // components in emission order (sinks first)
    let counter = 0;
    for (let r = 0; r < N; r++) {
        if (idx[r] !== -1) continue;
        const work: [number, number][] = [[r, 0]];
        idx[r] = low[r] = counter++;
        stack.push(r);
        onSt[r] = true;
        while (work.length) {
            const top = work[work.length - 1];
            const v = top[0];
            if (top[1] < nodes[v].to.length) {
                const w = nodes[v].to[top[1]++];
                if (idx[w] === -1) {
                    idx[w] = low[w] = counter++;
                    stack.push(w);
                    onSt[w] = true;
                    work.push([w, 0]);
                } else if (onSt[w]) low[v] = Math.min(low[v], idx[w]);
            } else {
                work.pop();
                if (work.length) low[work[work.length - 1][0]] = Math.min(low[work[work.length - 1][0]], low[v]);
                if (low[v] === idx[v]) {
                    const c: number[] = [];
                    let w: number;
                    do {
                        w = stack.pop()!;
                        onSt[w] = false;
                        comp[w] = order.length;
                        c.push(w);
                    } while (w !== v);
                    order.push(c);
                }
            }
        }
    }
    let cyclic = false;
    let hang: Outcome | null = null;
    for (const c of order) {
        const self = c.length === 1 && nodes[c[0]].to.includes(c[0]);
        if (c.length < 2 && !self) continue;
        cyclic = true;
        if (hang) continue;
        const inC = new Set(c);
        const moving = new Set<number>();
        for (const v of c) nodes[v].to.forEach((w, e) => inC.has(w) && moving.add(nodes[v].tids[e]));
        let fair = true;
        for (let t = 0; t < p.threads.length && fair; t++) if (c.some((v) => nodes[v].en.includes(t)) && !moving.has(t)) fair = false;
        if (!fair) continue;
        const entry = c.reduce((a, b) => (a < b ? a : b));
        // one closed walk through the component that uses every moving thread, repeated twice
        const walk: string[] = [];
        let cur = entry;
        const bfs = (from: number, goal: (v: number, e: number) => boolean) => {
            const prev = new Map<number, [number, number]>([[from, [-1, -1]]]);
            const qq = [from];
            for (let h = 0; h < qq.length; h++) {
                const v = qq[h];
                for (let e = 0; e < nodes[v].to.length; e++) {
                    if (!inC.has(nodes[v].to[e])) continue;
                    if (goal(v, e)) {
                        const path: string[] = [nodes[v].toks[e]];
                        let x = v;
                        while (prev.get(x)![0] !== -1) {
                            const [pv, pe] = prev.get(x)!;
                            path.unshift(nodes[pv].toks[pe]);
                            x = pv;
                        }
                        return { path, end: nodes[v].to[e] };
                    }
                    if (!prev.has(nodes[v].to[e])) {
                        prev.set(nodes[v].to[e], [v, e]);
                        qq.push(nodes[v].to[e]);
                    }
                }
            }
            return null;
        };
        for (const t of moving) {
            const r = bfs(cur, (v, e) => nodes[v].tids[e] === t);
            if (r) {
                walk.push(...r.path);
                cur = r.end;
            }
        }
        const back = bfs(cur, (v, e) => nodes[v].to[e] === entry);
        if (back) walk.push(...back.path);
        const names = [...moving].map((t) => p.threads[t].name).join(", ");
        hang = { label: `♾ never finishes: ${names} keep running without getting anywhere`, kind: "hang", count: null, example: [...pathTo(entry), ...walk, ...walk] };
    }

    // number of interleavings per outcome (only when there are no cycles)
    let pathsTo: number[] | null = null;
    if (!cyclic && !truncated) {
        pathsTo = new Array<number>(N).fill(0);
        pathsTo[0] = 1;
        for (let k = order.length - 1; k >= 0; k--) {
            const v = order[k][0];
            for (const w of nodes[v].to) pathsTo[w] += pathsTo[v];
        }
    }
    const byLabel = new Map<string, Outcome>();
    let total = 0;
    for (let i = 0; i < N; i++) {
        const e = nodes[i].end;
        if (!e) continue;
        const o = byLabel.get(e.label) ?? { label: e.label, kind: e.kind, count: pathsTo ? 0 : null, example: pathTo(i) };
        if (pathsTo) {
            o.count! += pathsTo[i];
            total += pathsTo[i];
        }
        byLabel.set(e.label, o);
    }
    const outcomes = [...byLabel.values()].sort((a, b) => (a.label < b.label ? -1 : 1));
    return { outcomes, states: N, interleavings: pathsTo ? total : null, truncated, hang };
}

// ---------------------------------------------------------------- views
export function statusText(s: State, p: Program, t: number): string {
    const th = s.th[t];
    if (th.st === "new") return "not started";
    if (th.st === "done") return "done";
    if (th.st === "failed") return `failed: ${th.err}`;
    if (th.st === "sleeping") return `sleeping until ${th.wake}`;
    const b = blocked(s, p).find((x) => x.t === t);
    if (b) return b.owner !== null && b.owner >= 0 && b.on ? `${b.why} (held by ${p.threads[b.owner].name})` : b.why;
    return "ready";
}

export function holds(s: State, t: number): string[] {
    return Object.entries(s.mon)
        .filter(([, m]) => m.o === t)
        .map(([k]) => k);
}
