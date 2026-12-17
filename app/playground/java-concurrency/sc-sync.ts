import { CB, add, assemble, calc, cas, jif, jmp, lock, notify, part, rd, sleep, tryLock, unlock, wait, wr } from "./dsl";
import { opts, type Scenario } from "./types";

// ---------------------------------------------------------------- stop flag
export const stopflag: Scenario = {
    id: "stopflag",
    title: "The stop flag",
    intro: "A worker loops until the main thread sets a stop flag.",
    settings: [
        {
            key: "flag",
            label: "How is the flag shared?",
            default: "plain",
            options: opts(["plain", "plain boolean"], ["volatile", "volatile boolean"], ["atomic", "AtomicBoolean"], ["sleep", "plain boolean, with Thread.sleep(1) in the loop"], ["sync", "synchronized getter and setter (same lock)"], ["syncWriter", "synchronized setter only"]),
        },
    ],
    build(s) {
        const f = s.flag;
        const syncReader = f === "sync";
        const worker = new CB();
        worker.text("// worker thread");
        worker.mark("loop");
        const reads = syncReader ? [lock("m"), rd("stop", "s"), unlock("m")] : [rd("stop", "s")];
        worker.line(syncReader ? "while (!isStopped()) {   // synchronized getter" : "while (!stop) {", ...reads, jif("s", "!=", 0, "out"));
        if (f === "sleep") worker.line("    Thread.sleep(1);   // no happens-before (JLS 17.3)", sleep(1));
        else worker.line("    // do some work");
        worker.line("}", jmp("loop"));
        worker.mark("out");
        worker.line("// the loop ended", add("stopped", 1));
        const m = new CB();
        m.text("// main thread");
        if (f === "sync" || f === "syncWriter") m.line("setStopped(true);   // synchronized", lock("m"), wr("stop", 1), unlock("m"));
        else m.line(f === "atomic" ? "stop.set(true);" : "stop = true;", wr("stop", 1));
        m.line("worker.join();", { k: "join", t: "B" });
        const decl = f === "volatile" ? "static volatile boolean stop = false;" : f === "atomic" ? "static final AtomicBoolean stop = new AtomicBoolean();" : "static boolean stop = false;";
        return assemble(
            { title: "Stop flag", shared: [decl], mem: { stop: 0, stopped: 0 }, volatile: f === "volatile" || f === "atomic" ? ["stop"] : [], result: () => "the worker stopped", good: () => true },
            [part("A", "main", m), part("B", "worker", worker)],
        );
    },
};

// ---------------------------------------------------------------- publication
export const publish: Scenario = {
    id: "publish",
    title: "Publishing data with a flag",
    intro: "A writer sets data = 42 and then raises a ready flag. A reader waits for the flag and then reads data.",
    settings: [
        { key: "ready", label: "ready is", default: "plain", options: opts(["plain", "a plain boolean"], ["volatile", "volatile"]) },
        { key: "data", label: "data is", default: "plain", options: opts(["plain", "a plain int"], ["volatile", "volatile"]) },
    ],
    build(s) {
        const w = new CB();
        w.text("// writer");
        w.line("data = 42;", wr("data", 42));
        w.line("ready = true;   // " + (s.ready === "volatile" ? "volatile write" : "plain write"), wr("ready", 1));
        const r = new CB();
        r.text("// reader");
        r.line("int old = data;   // it looked at data earlier", rd("data", "old"));
        r.mark("loop");
        r.line("while (!ready) { }", rd("ready", "x"), jif("x", "==", 0, "loop"));
        r.line("int seen = data;", rd("data", "seen"));
        const vol = [s.ready === "volatile" ? "ready" : "", s.data === "volatile" ? "data" : ""].filter(Boolean);
        return assemble(
            { title: "Publishing", shared: [`static ${s.data === "volatile" ? "volatile " : ""}int data = 0;`, `static ${s.ready === "volatile" ? "volatile " : ""}boolean ready = false;`], mem: { data: 0, ready: 0 }, volatile: vol, result: (st) => `reader saw data = ${st.th[1].regs.seen}`, good: (st) => st.th[1].regs.seen === 42 },
            [part("A", "writer", w), part("B", "reader", r)],
        );
    },
};

// ---------------------------------------------------------------- CAS retry loop
export const casloop: Scenario = {
    id: "casloop",
    title: "CAS retry loop",
    intro: "Two threads add 1 with compareAndSet and retry when someone else got there first.",
    settings: [{ key: "threads", label: "Threads", default: "2", options: opts(["2", "2 threads"], ["3", "3 threads"]) }],
    build(s) {
        const n = Number(s.threads);
        const parts = ["A", "B", "C"].slice(0, n).map((id) => {
            const cb = new CB();
            cb.text(`// thread ${id}`);
            cb.mark("loop");
            cb.line("int old, next;");
            cb.line("do {");
            cb.line("    old = count.get();", rd("count", "old"));
            cb.line("    next = old + 1;", calc("next", "old", "+", 1));
            cb.line("    ok = count.compareAndSet(old, next);", cas("count", "old", "next", "ok"));
            cb.line("    if (!ok) retries.increment();", jif("ok", "!=", 0, "done"), add("retries", 1), jmp("loop"));
            cb.line("} while (!ok);");
            cb.mark("done");
            return part(id, `Thread ${id}`, cb);
        });
        return assemble(
            { title: "CAS loop", shared: ["static final AtomicInteger count = new AtomicInteger();", "static final LongAdder retries = new LongAdder();"], mem: { count: 0, retries: 0 }, volatile: ["count"], result: (st) => `count = ${st.mem.count}, CAS retries = ${st.mem.retries}`, good: (st) => st.mem.count === n },
            parts,
        );
    },
};

// ---------------------------------------------------------------- ABA
export const aba: Scenario = {
    id: "aba",
    title: "The ABA problem",
    intro: "Thread A reads A, gets slow, and then wants to swap A for X. Thread B changes A to B and back to A in the meantime.",
    settings: [{ key: "stamp", label: "What does compareAndSet compare?", default: "ref", options: opts(["ref", "AtomicReference: the value only"], ["stamped", "AtomicStampedReference: value and a version stamp"]) }],
    build(s) {
        const st = s.stamp === "stamped";
        const t1 = new CB();
        t1.text("// slow thread");
        t1.line(st ? "int[] stampHolder = new int[1]; Node top = ref.get(stampHolder);" : "Node top = ref.get();", rd("ref", "old"));
        t1.line(st ? "int newStamp = stampHolder[0] + 1;   // newTop = X" : "Node newTop = X;", calc("nw", st ? "old" : "old", "+", 0), ...(st ? [calc("nw", 7, "+", 0), calc("q", "old", "/", 10), calc("q", "q", "+", 1), calc("q", "q", "*", 10), calc("nw", "nw", "+", "q")] : [calc("nw", 7, "+", 0)]));
        t1.line(st ? "ok = ref.compareAndSet(top, newTop, stampHolder[0], newStamp);" : "ok = ref.compareAndSet(top, newTop);", cas("ref", "old", "nw", "ok"));
        const t2 = new CB();
        t2.text("// fast thread: A -> B -> A");
        for (const [i, v] of [
            [1, 2],
            [2, 1],
        ]) {
            t2.line(`ref.set(${v === 2 ? "B" : "A"});   // change ${i}`, rd("ref", "cur"), ...(st ? [calc("q", "cur", "/", 10), calc("q", "q", "+", 1), calc("q", "q", "*", 10), calc("n", v, "+", "q")] : [calc("n", v, "+", 0)]), cas("ref", "cur", "n", "ok"));
        }
        return assemble(
            {
                title: "ABA",
                shared: [st ? "static final AtomicStampedReference<Node> ref = new AtomicStampedReference<>(A, 0);" : "static final AtomicReference<Node> ref = new AtomicReference<>(A);"],
                mem: { ref: 1 },
                volatile: ["ref"],
                result: (x) => {
                    const r = x.th[0].regs;
                    return r.ok ? (r["ok#abav"] > 0 ? "slow thread's CAS succeeded, but the value had changed A→B→A in between (ABA)" : "slow thread's CAS succeeded, nothing changed in between") : "slow thread's CAS failed, it would read again and retry";
                },
                good: (x) => !(x.th[0].regs.ok && x.th[0].regs["ok#abav"] > 0),
            },
            [part("A", "slow", t1), part("B", "fast", t2)],
        );
    },
};

// ---------------------------------------------------------------- locks in a ring: deadlock
export const transfer: Scenario = {
    id: "transfer",
    title: "Locks in a ring",
    intro: "Each thread needs two locks to do its job. Which lock does it take first?",
    settings: [
        { key: "n", label: "Threads and locks", default: "2", options: opts(["2", "2 threads, locks a and b"], ["3", "3 threads, locks a, b and c"]) },
        { key: "order", label: "Lock order", default: "ring", options: opts(["ring", "each thread takes its own lock first, then the next one"], ["sorted", "everybody takes the lower lock first (global order)"]) },
        { key: "style", label: "Locking style", default: "sync", options: opts(["sync", "synchronized (nested)"], ["tryTimeout", "tryLock(): give up if the second lock is busy"], ["tryRetry", "tryLock(): retry at once if the second lock is busy"]) },
    ],
    build(s) {
        const n = Number(s.n);
        const names = ["a", "b", "c"];
        const parts = ["A", "B", "C"].slice(0, n).map((id, i) => {
            let f = i;
            let g = (i + 1) % n;
            if (s.order === "sorted" && f > g) [f, g] = [g, f];
            const F = names[f];
            const G = names[g];
            const cb = new CB();
            cb.text(`// thread ${id}: needs ${F} and ${G}`);
            if (s.style === "sync") {
                cb.line(`synchronized (${F}) {`, lock(F));
                cb.line(`    synchronized (${G}) {`, lock(G));
                cb.line("        moved++;   // the real work", add("moved", 1));
                cb.line("    }", unlock(G));
                cb.line("}", unlock(F));
            } else if (s.style === "tryTimeout") {
                cb.line(`${F}.lock();`, lock(F, false));
                cb.line(`if (${G}.tryLock()) {   // a real timeout waits first`, tryLock(G, "ok"), jif("ok", "==", 0, "fail"));
                cb.line("    moved++;", add("moved", 1));
                cb.line(`    ${G}.unlock();`, unlock(G), jmp("end"));
                cb.line("} else { timedOut++; }");
                cb.mark("fail");
                cb.emit(cb.lines.length - 1, add("timedOut", 1));
                cb.mark("end");
                cb.line(`${F}.unlock();`, unlock(F));
            } else {
                cb.mark("retry");
                cb.line(`${F}.lock();`, lock(F, false));
                cb.line(`if (!${G}.tryLock()) {`, tryLock(G, "ok"), jif("ok", "!=", 0, "got"));
                cb.line(`    ${F}.unlock();   // back off and try again at once`, unlock(F), jmp("retry"));
                cb.line("}");
                cb.mark("got");
                cb.line("moved++;", add("moved", 1));
                cb.line(`${G}.unlock(); ${F}.unlock();`, unlock(G), unlock(F));
            }
            return part(id, `Thread ${id}`, cb);
        });
        return assemble(
            { title: "Lock ring", shared: [s.style === "sync" ? "static final Object a = new Object(), b = new Object()" + (n === 3 ? ", c = new Object();" : ";") : "static final ReentrantLock a = new ReentrantLock(), b = new ReentrantLock()" + (n === 3 ? ", c = new ReentrantLock();" : ";"), "static final AtomicInteger moved = new AtomicInteger(), timedOut = new AtomicInteger();"], mem: { moved: 0, timedOut: 0 }, result: (x) => `${x.mem.moved} of ${n} jobs done${x.mem.timedOut ? `, ${x.mem.timedOut} gave up` : ""}`, good: () => true },
            parts,
        );
    },
};

// ---------------------------------------------------------------- lost notify
export const lostnotify: Scenario = {
    id: "lostnotify",
    title: "The lost notify",
    intro: "One thread waits for a signal. The other sends it.",
    settings: [{ key: "style", label: "How does the waiter wait?", default: "bare", options: opts(["bare", "lock.wait();   (no condition)"], ["flag", "while (!ready) lock.wait();   (with a flag)"]) }],
    build(s) {
        const fl = s.style === "flag";
        const w = new CB();
        w.text("// waiter");
        w.line("synchronized (lock) {", lock("lock"));
        if (fl) {
            w.mark("top");
            w.line("    while (!ready) {", rd("ready", "r"), jif("r", "!=", 0, "go"));
            w.line("        lock.wait();", wait("lock"), jmp("top"));
            w.line("    }");
            w.mark("go");
        } else w.line("    lock.wait();", wait("lock"));
        w.line("    done = true;", wr("done", 1));
        w.line("}", unlock("lock"));
        const n = new CB();
        n.text("// notifier");
        n.line("synchronized (lock) {", lock("lock"));
        if (fl) n.line("    ready = true;", wr("ready", 1));
        n.line("    lock.notify();", notify("lock"));
        n.line("}", unlock("lock"));
        return assemble(
            { title: "Lost notify", shared: ["static final Object lock = new Object();", fl ? "static boolean ready, done;" : "static boolean done;"], mem: { ready: 0, done: 0 }, result: (x) => (x.mem.done ? "the waiter finished" : "the waiter did not finish"), good: (x) => x.mem.done === 1 },
            [part("A", "waiter", w), part("B", "notifier", n)],
        );
    },
};

// ---------------------------------------------------------------- bounded buffer
export const pc: Scenario = {
    id: "pc",
    title: "Producers and consumers",
    intro: "A buffer with room for CAP items. Producers wait when it is full. Consumers wait when it is empty.",
    settings: [
        { key: "shape", label: "Who is there?", default: "p1c2", options: opts(["p1c1", "1 producer, 1 consumer, room for 1"], ["p1c2", "1 producer (2 items), 2 consumers, room for 2"], ["p2c2", "2 producers, 2 consumers, room for 1"]) },
        { key: "check", label: "How do they wait?", default: "if", options: opts(["if", "if (condition) wait();"], ["while", "while (condition) wait();"]) },
        { key: "signal", label: "How do they signal?", default: "notify", options: opts(["notify", "notify()"], ["notifyAll", "notifyAll()"]) },
        { key: "spurious", label: "Spurious wakeups", default: "off", options: opts(["off", "not happening"], ["on", "can happen (the JVM may wake a waiter for no reason)"]) },
    ],
    build(s) {
        const sh = s.shape;
        const cap = sh === "p1c2" ? 2 : 1;
        const prods = sh === "p2c2" ? 2 : 1;
        const items = sh === "p1c2" ? 2 : 1;
        const cons = sh === "p1c1" ? 1 : 2;
        const w = s.check === "while";
        const sig = s.signal === "notifyAll" ? "notifyAll" : "notify";
        const mk = (id: string, name: string, producer: boolean, times: number) => {
            const cb = new CB();
            cb.text(`// ${name}`);
            const lf = times > 1 ? cb.text(`for (int i = 0; i < ${times}; i++) {`) : -1;
            void lf;
            const ind = times > 1 ? "    " : "";
            const l1 = cb.text(`${ind}synchronized (buffer) {`);
            const l2 = cb.text(`${ind}    ${w ? "while" : "if"} (${producer ? "count == CAP" : "count == 0"}) {   // ${producer ? "full" : "empty"}`);
            const l3 = cb.text(`${ind}        buffer.wait();`);
            const l4 = cb.text(`${ind}    }`);
            const l5 = cb.text(`${ind}    count${producer ? "++" : "--"};`);
            const l6 = cb.text(`${ind}    buffer.${sig}();`);
            const l7 = cb.text(`${ind}}`);
            if (times > 1) cb.text("}");
            for (let i = 0; i < times; i++) {
                const top = `top${i}`;
                const go = `go${i}`;
                cb.emit(l1, lock("buffer"));
                cb.mark(top);
                cb.emit(l2, rd("count", "r"), jif("r", producer ? "<" : ">", producer ? cap : 0, go));
                cb.emit(l3, wait("buffer"), ...(w ? [jmp(top)] : []));
                cb.mark(go);
                cb.emit(l5, add("count", producer ? 1 : -1));
                cb.emit(l6, notify("buffer", sig === "notifyAll"));
                cb.emit(l7, unlock("buffer"));
            }
            void l4;
            return part(id, name, cb);
        };
        const parts = [
            ...Array.from({ length: prods }, (_, i) => mk(`P${i + 1}`, `producer ${i + 1}`, true, items)),
            ...Array.from({ length: cons }, (_, i) => mk(`C${i + 1}`, `consumer ${i + 1}`, false, 1)),
        ];
        return assemble(
            {
                title: "Bounded buffer",
                shared: [`static final int CAP = ${cap};`, "static int count = 0;   // items in the buffer", "static final Object buffer = new Object();"],
                mem: { count: 0 },
                spurious: s.spurious === "on",
                invariant: (x) => (x.mem.count < 0 ? "a consumer took an item from an EMPTY buffer" : x.mem.count > cap ? "a producer put an item into a FULL buffer" : null),
                result: (x) => `buffer holds ${x.mem.count} item(s)`,
                good: (x) => x.mem.count === 0,
            },
            parts,
        );
    },
};

export const SYNCS = [stopflag, publish, casloop, aba, transfer, lostnotify, pc];
