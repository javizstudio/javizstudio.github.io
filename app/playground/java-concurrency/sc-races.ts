import { CB, add, assemble, calc, jif, lock, part, rd, unlock, wr } from "./dsl";
import type { Op } from "./engine";
import { opts, type Scenario } from "./types";

const LETTERS = ["A", "B", "C"];

// ---------------------------------------------------------------- shared counter
export const counter: Scenario = {
    id: "counter",
    title: "Shared counter",
    intro: "Several threads add 1 to the same counter. How can the total go wrong?",
    settings: [
        { key: "threads", label: "Threads", default: "2", options: opts(["2", "2 threads"], ["3", "3 threads"]) },
        { key: "incs", label: "Increments per thread", default: "1", options: opts(["1", "1 time"], ["2", "2 times"]) },
        {
            key: "guard",
            label: "How is count protected?",
            default: "none",
            options: opts(
                ["none", "Nothing: plain int"],
                ["volatile", "volatile int"],
                ["sync", "synchronized (SHARED_LOCK)"],
                ["syncStatic", "static synchronized method"],
                ["syncInst", "synchronized method, one Counter object per thread"],
                ["syncNew", "synchronized (new Object())"],
                ["syncWrite", "synchronized only around the write"],
                ["lock", "ReentrantLock with try/finally"],
                ["atomic", "AtomicInteger.incrementAndGet()"],
                ["atomicSplit", "count.set(count.get() + 1)"],
            ),
        },
    ],
    build(s) {
        const n = Number(s.threads);
        const k = Number(s.incs);
        const g = s.guard;
        const isVol = g === "volatile" || g === "atomicSplit";
        const shared: Record<string, string[]> = {
            none: ["static int count = 0;"],
            volatile: ["static volatile int count = 0;"],
            sync: ["static int count = 0;", "static final Object SHARED_LOCK = new Object();"],
            syncStatic: ["static int count = 0;", "static synchronized void increment() { ... }  // locks Counter.class"],
            syncInst: ["static int count = 0;", "// each thread has its own Counter: synchronized locks 'this'"],
            syncNew: ["static int count = 0;"],
            syncWrite: ["static int count = 0;", "static final Object SHARED_LOCK = new Object();"],
            lock: ["static int count = 0;", "static final ReentrantLock LOCK = new ReentrantLock();"],
            atomic: ["static final AtomicInteger count = new AtomicInteger();"],
            atomicSplit: ["static final AtomicInteger count = new AtomicInteger();"],
        };
        const parts = LETTERS.slice(0, n).map((id) => {
            const cb = new CB();
            const mon = g === "sync" || g === "syncWrite" ? "SHARED_LOCK" : g === "syncStatic" ? "Counter.class" : g === "syncInst" ? `this#${id}` : g === "syncNew" ? `new Object()#${id}` : "LOCK";
            cb.text(`// thread ${id}`);
            cb.text(`for (int i = 0; i < ${k}; i++) {`);
            const lines: [number, Op[]][] = [];
            const ln = (t: string, ...ops: Op[]) => lines.push([cb.text(t), ops]);
            if (g === "none" || g === "volatile") {
                ln("    int tmp = count;", rd("count", "tmp"));
                ln("    tmp = tmp + 1;", calc("tmp", "tmp", "+", 1));
                ln("    count = tmp;", wr("count", "tmp"));
            } else if (g === "sync" || g === "syncStatic" || g === "syncInst" || g === "syncNew") {
                ln(g === "syncStatic" ? "    increment();   // static synchronized" : g === "syncInst" ? "    counter.increment();   // synchronized instance method" : `    synchronized (${g === "sync" ? "SHARED_LOCK" : "new Object()"}) {`, lock(mon));
                ln("        int tmp = count;", rd("count", "tmp"));
                ln("        tmp = tmp + 1;", calc("tmp", "tmp", "+", 1));
                ln("        count = tmp;", wr("count", "tmp"));
                ln("    }", unlock(mon));
            } else if (g === "syncWrite") {
                ln("    int tmp = count;", rd("count", "tmp"));
                ln("    tmp = tmp + 1;", calc("tmp", "tmp", "+", 1));
                ln("    synchronized (SHARED_LOCK) {", lock(mon));
                ln("        count = tmp;", wr("count", "tmp"));
                ln("    }", unlock(mon));
            } else if (g === "lock") {
                ln("    LOCK.lock();", lock("LOCK", false));
                ln("    try {");
                ln("        int tmp = count;", rd("count", "tmp"));
                ln("        tmp = tmp + 1;", calc("tmp", "tmp", "+", 1));
                ln("        count = tmp;", wr("count", "tmp"));
                ln("    } finally { LOCK.unlock(); }", unlock("LOCK"));
            } else if (g === "atomic") {
                ln("    count.incrementAndGet();", add("count", 1));
            } else {
                ln("    int tmp = count.get();", rd("count", "tmp"));
                ln("    tmp = tmp + 1;", calc("tmp", "tmp", "+", 1));
                ln("    count.set(tmp);", wr("count", "tmp"));
            }
            for (let i = 0; i < k; i++) for (const [l, ops] of lines) cb.emit(l, ...ops);
            cb.text("}");
            return part(id, `Thread ${id}`, cb);
        });
        return assemble(
            {
                title: "Shared counter",
                shared: shared[g],
                mem: { count: 0 },
                volatile: isVol || g === "atomic" ? ["count"] : [],
                result: (st) => `count = ${st.mem.count}`,
                good: (st) => st.mem.count === n * k,
            },
            parts,
        );
    },
};

// ---------------------------------------------------------------- withdraw: check then act
export const withdraw: Scenario = {
    id: "withdraw",
    title: "Two cash machines",
    intro: "Two machines each pay out 80 from an account that holds 100, but only if the balance is big enough.",
    settings: [{ key: "guard", label: "How is the account protected?", default: "none", options: opts(["none", "Nothing"], ["sync", "synchronized (ACCOUNT_LOCK) around check and update"], ["syncRead", "synchronized only around the check"]) }],
    build(s) {
        const g = s.guard;
        const parts = ["A", "B"].map((id) => {
            const cb = new CB();
            cb.text(`// cash machine ${id}`);
            if (g === "sync") cb.line("synchronized (ACCOUNT_LOCK) {", lock("ACCOUNT_LOCK"));
            const ind = g === "sync" ? "    " : "";
            cb.line(`${ind}int b = balance;`, rd("balance", "b"));
            cb.line(`${ind}if (b >= 80) {`, { k: "jmpIf", c: { a: "b", cmp: "<", b: 80 }, to: "end" });
            cb.line(`${ind}    balance = b - 80;`, calc("b", "b", "-", 80), wr("balance", "b"));
            cb.line(`${ind}    dispense(80);`, add("paid", 80));
            cb.line(`${ind}}`);
            cb.mark("end");
            if (g === "sync") cb.line("}", unlock("ACCOUNT_LOCK"));
            return part(id, `Machine ${id}`, cb);
        });
        return assemble(
            { title: "Cash machines", shared: ["static int balance = 100;", "static final Object ACCOUNT_LOCK = new Object();"], mem: { balance: 100, paid: 0 }, result: (st) => `balance = ${st.mem.balance}, paid out = ${st.mem.paid}`, good: (st) => st.mem.balance + st.mem.paid === 100 },
            parts,
        );
    },
};

// ---------------------------------------------------------------- lazy singleton
export const singleton: Scenario = {
    id: "singleton",
    title: "Lazy singleton",
    intro: "Two threads call getInstance() for the first time. The constructor must run once.",
    settings: [
        {
            key: "guard",
            label: "How is getInstance() protected?",
            default: "none",
            options: opts(["none", "Nothing"], ["volatile", "volatile instance"], ["syncNew", "synchronized (new Object())"], ["sync", "synchronized getInstance()"], ["dcl", "double-checked locking with a volatile field"]),
        },
    ],
    build(s) {
        const g = s.guard;
        const parts = ["A", "B"].map((id) => {
            const cb = new CB();
            cb.text(`// thread ${id} calls getInstance()`);
            const mon = g === "syncNew" ? `new Object()#${id}` : "Singleton.class";
            if (g === "sync" || g === "syncNew") cb.line(g === "sync" ? "synchronized (Singleton.class) {" : "synchronized (new Object()) {", lock(mon));
            if (g === "dcl") {
                cb.line("if (instance == null) {", rd("instance", "r"), jif("r", "!=", 0, "end"));
                cb.line("    synchronized (Singleton.class) {", lock(mon));
                cb.line("        if (instance == null) {", rd("instance", "r"), jif("r", "!=", 0, "out"));
                cb.line("            instance = new Singleton();   // constructor runs", add("created", 1), wr("instance", 1));
                cb.line("        }");
                cb.mark("out");
                cb.line("    }", unlock(mon));
                cb.line("}");
                cb.mark("end");
            } else {
                const ind = g === "sync" || g === "syncNew" ? "    " : "";
                cb.line(`${ind}if (instance == null) {`, rd("instance", "r"), jif("r", "!=", 0, "end"));
                cb.line(`${ind}    instance = new Singleton();   // constructor runs`, add("created", 1), wr("instance", 1));
                cb.line(`${ind}}`);
                cb.mark("end");
                if (g === "sync" || g === "syncNew") cb.line("}", unlock(mon));
            }
            return part(id, `Thread ${id}`, cb);
        });
        return assemble(
            { title: "Lazy singleton", shared: [g === "volatile" || g === "dcl" ? "static volatile Singleton instance;" : "static Singleton instance;"], mem: { instance: 0, created: 0 }, volatile: g === "volatile" || g === "dcl" ? ["instance"] : [], result: (st) => `constructor ran ${st.mem.created} time(s)`, good: (st) => st.mem.created === 1 },
            parts,
        );
    },
};

// ---------------------------------------------------------------- lock not released after an exception
export const lockfinally: Scenario = {
    id: "lockfinally",
    title: "Lock and exception",
    intro: "Thread A takes a lock and then throws. Thread B needs the same lock.",
    settings: [{ key: "style", label: "How does A use the lock?", default: "nofinally", options: opts(["nofinally", "lock.lock(); work(); lock.unlock();"], ["finally", "lock.lock(); try { work(); } finally { lock.unlock(); }"], ["sync", "synchronized (lock) { work(); }"]) }],
    build(s) {
        const st = s.style;
        const a = new CB();
        a.text("// thread A: work() throws");
        if (st === "sync") {
            a.line("synchronized (lock) {", lock("lock", true));
            a.line("    work();   // throws IllegalStateException", { k: "throw", msg: "IllegalStateException: work failed" });
            a.line("}");
        } else if (st === "finally") {
            a.line("lock.lock();", lock("lock", false));
            a.line("try {");
            a.line("    work();   // throws IllegalStateException");
            a.line("} finally { lock.unlock(); }", unlock("lock"), { k: "throw", msg: "IllegalStateException: work failed" });
        } else {
            a.line("lock.lock();", lock("lock", false));
            a.line("work();   // throws IllegalStateException", { k: "throw", msg: "IllegalStateException: work failed" });
            a.line("lock.unlock();   // never reached");
        }
        const b = new CB();
        b.text("// thread B");
        b.line(st === "sync" ? "synchronized (lock) {" : "lock.lock();", lock("lock", st === "sync"));
        b.line("    done = true;", wr("done", 1));
        b.line(st === "sync" ? "}" : "lock.unlock();", unlock("lock"));
        return assemble(
            { title: "Lock and exception", shared: [st === "sync" ? "static final Object lock = new Object();" : "static final ReentrantLock lock = new ReentrantLock();", "static boolean done;"], mem: { done: 0 }, result: (x) => `B ${x.mem.done ? "finished" : "did not run"}`, good: (x) => x.mem.done === 1 },
            [part("A", "Thread A", a), part("B", "Thread B", b)],
        );
    },
};

export const RACES = [counter, withdraw, singleton, lockfinally];
