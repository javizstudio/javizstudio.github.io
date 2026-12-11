import { CB, add, assemble, calc, cas, jif, lock, part, rd, sleep, unlock, wr } from "./dsl";
import { opts, type Scenario } from "./types";

const taskCode = (name: string, ticks: number, body: (cb: CB) => void) => {
    const cb = new CB();
    cb.text(`// ${name}`);
    body(cb);
    void ticks;
    return cb;
};

// ---------------------------------------------------------------- executor with a fixed pool
export const pool: Scenario = {
    id: "pool",
    title: "Fixed thread pool",
    intro: "Main submits 4 tasks that each take 3 ticks. Workers take tasks from a queue.",
    settings: [
        { key: "size", label: "Pool size", default: "1", options: opts(["1", "newFixedThreadPool(1)"], ["2", "newFixedThreadPool(2)"], ["4", "newFixedThreadPool(4)"]) },
        { key: "shutdown", label: "Does main call shutdown()?", default: "no", options: opts(["no", "No"], ["yes", "Yes, after submitting"]) },
    ],
    build(s) {
        const n = Number(s.size);
        const tasks: Record<string, CB> = {};
        for (let i = 1; i <= 4; i++)
            tasks[`task${i}`] = taskCode(`task ${i}`, 3, (cb) => {
                cb.line("running.incrementAndGet();   // how many tasks run at once", add("running", 1, undefined, "peak"));
                cb.line("Thread.sleep(3);   // pretend work", sleep(3));
                cb.line("running.decrementAndGet();", add("running", -1));
                cb.line("done.incrementAndGet();", add("done", 1));
            });
        const m = new CB();
        m.text("// main");
        for (let i = 1; i <= 4; i++) m.line(`pool.submit(task${i});`, { k: "submit", q: "queue", task: `task${i}` });
        if (s.shutdown === "yes") m.line("pool.shutdown();", { k: "shutdown", q: "queue" });
        const workers = Array.from({ length: n }, (_, i) => {
            const w = new CB();
            w.text("// pool worker: loops forever taking tasks");
            w.line("while (true) { Runnable r = queue.take(); r.run(); }   // ends after shutdown() when the queue is empty", { k: "work", q: "queue" });
            return part(`W${i + 1}`, `worker ${i + 1}`, w);
        });
        return assemble(
            { title: "Pool", shared: [`ExecutorService pool = Executors.newFixedThreadPool(${n});`, "static final AtomicInteger running = new AtomicInteger(), done = new AtomicInteger();"], mem: { running: 0, peak: 0, done: 0 }, timed: true, queues: { queue: [] }, result: (x) => `${x.mem.done} of 4 tasks done at tick ${x.clock}, at most ${x.mem.peak} at once`, good: (x) => x.mem.done === 4 },
            [part("A", "main", m), ...workers],
            tasks,
        );
    },
};

// ---------------------------------------------------------------- Future.get
export const futures: Scenario = {
    id: "futures",
    title: "Future.get() blocks",
    intro: "Main asks a pool of 2 threads for two prices. Each lookup takes 5 ticks.",
    settings: [{ key: "style", label: "How does main call the pool?", default: "seq", options: opts(["seq", "submit, get, submit, get"], ["par", "submit, submit, get, get"], ["all", "invokeAll(List.of(t1, t2))"]) }],
    build(s) {
        const tasks: Record<string, CB> = {};
        for (const [i, price] of [
            [1, 10],
            [2, 20],
        ])
            tasks[`price${i}`] = taskCode(`price lookup ${i}`, 5, (cb) => {
                cb.line("Thread.sleep(5);   // slow call", sleep(5));
                cb.line(`return ${price};`, { k: "complete", fut: `f${i}`, v: price });
            });
        const m = new CB();
        m.text("// main");
        const sub = (i: number) => m.line(`Future<Integer> f${i} = pool.submit(price${i});`, { k: "submit", q: "queue", task: `price${i}` });
        const get = (i: number) => m.line(`int p${i} = f${i}.get();   // blocks until done`, { k: "futGet", fut: `f${i}`, r: `p${i}`, how: "get" });
        if (s.style === "seq") {
            sub(1);
            get(1);
            sub(2);
            get(2);
        } else if (s.style === "par") {
            sub(1);
            sub(2);
            get(1);
            get(2);
        }
        else {
            m.line("List<Future<Integer>> fs = pool.invokeAll(List.of(price1, price2));", { k: "submit", q: "queue", task: "price1" }, { k: "submit", q: "queue", task: "price2" }, { k: "futGet", fut: "f1", r: "p1", how: "get" }, { k: "futGet", fut: "f2", r: "p2", how: "get" });
        }
        m.line("int sum = p1 + p2;", calc("sum", "p1", "+", "p2"));
        m.line("pool.shutdown();", { k: "shutdown", q: "queue" });
        const workers = [1, 2].map((i) => {
            const w = new CB();
            w.text("// pool worker");
            w.line("while (true) { queue.take().run(); }", { k: "work", q: "queue" });
            return part(`W${i}`, `worker ${i}`, w);
        });
        return assemble(
            { title: "Future.get", shared: ["ExecutorService pool = Executors.newFixedThreadPool(2);"], mem: {}, timed: true, queues: { queue: [] }, futures: ["f1", "f2"], result: (x) => `sum = ${x.th[0].regs.sum ?? "?"} at tick ${x.clock}`, good: (x) => x.th[0].regs.sum === 30 },
            [part("A", "main", m), ...workers],
            tasks,
        );
    },
};

// ---------------------------------------------------------------- CountDownLatch
export const latch: Scenario = {
    id: "latch",
    title: "CountDownLatch",
    intro: "Three workers each add one result. Main wants to read the results after all three are in.",
    settings: [{ key: "count", label: "Latch", default: "none", options: opts(["none", "No latch, main reads at once"], ["2", "new CountDownLatch(2)"], ["3", "new CountDownLatch(3)"], ["4", "new CountDownLatch(4)"]) }],
    build(s) {
        const c = s.count;
        const ws = ["W1", "W2", "W3"].map((id, i) => {
            const cb = new CB();
            cb.text(`// worker ${i + 1}`);
            cb.line("results.incrementAndGet();   // publish my result", add("results", 1));
            if (c !== "none") cb.line("latch.countDown();", { k: "countDown", l: "latch" });
            return part(id, `worker ${i + 1}`, cb);
        });
        const m = new CB();
        m.text("// main");
        if (c !== "none") m.line("latch.await();   // wait for the workers", { k: "awaitLatch", l: "latch" });
        m.line("int seen = results.get();", rd("results", "seen"));
        return assemble(
            { title: "Latch", shared: [c === "none" ? "// no latch" : `static final CountDownLatch latch = new CountDownLatch(${c});`, "static final AtomicInteger results = new AtomicInteger();"], mem: { results: 0 }, volatile: ["results"], latches: c === "none" ? {} : { latch: Number(c) }, result: (x) => `main saw ${x.th[0].regs.seen} of 3 results`, good: (x) => x.th[0].regs.seen === 3 },
            [part("A", "main", m), ...ws],
        );
    },
};

// ---------------------------------------------------------------- Semaphore connection pool
export const sempool: Scenario = {
    id: "sempool",
    title: "Connection pool with a Semaphore",
    intro: "4 threads each use a database connection for 2 ticks. The database allows 2 connections at a time.",
    settings: [{ key: "permits", label: "Permits", default: "1", options: opts(["1", "new Semaphore(1)"], ["2", "new Semaphore(2)"], ["3", "new Semaphore(3)"], ["4", "new Semaphore(4)"]) }],
    build(s) {
        const ps = ["A", "B", "C", "D"].map((id) => {
            const cb = new CB();
            cb.text(`// client ${id}`);
            cb.line("pool.acquire();   // wait for a free connection", { k: "acquire", s: "pool" });
            cb.line("open.incrementAndGet();   // connection in use", add("open", 1, undefined, "peak"));
            cb.line("query();   // takes 2 ticks", sleep(2));
            cb.line("open.decrementAndGet();", add("open", -1));
            cb.line("pool.release();", { k: "release", s: "pool" });
            return part(id, `client ${id}`, cb);
        });
        return assemble(
            { title: "Semaphore", shared: [`static final Semaphore pool = new Semaphore(${s.permits});`, "static final AtomicInteger open = new AtomicInteger();   // connections in use"], mem: { open: 0, peak: 0 }, timed: true, sems: { pool: Number(s.permits) }, result: (x) => `at most ${x.mem.peak} connections open, finished at tick ${x.clock}`, good: (x) => x.mem.peak <= 2 },
            ps,
        );
    },
};

// ---------------------------------------------------------------- map compound actions
export const cmap: Scenario = {
    id: "cmap",
    title: "Counting words in a shared map",
    intro: "Two threads each count the word 'java' once in a shared map.",
    settings: [
        {
            key: "impl",
            label: "Map and update",
            default: "syncGetPut",
            options: opts(
                ["syncGetPut", "Collections.synchronizedMap: map.put(w, map.get(w) + 1)"],
                ["chmGetPut", "ConcurrentHashMap: map.put(w, map.get(w) + 1)"],
                ["syncClient", "synchronizedMap with synchronized (map) { get, put }"],
                ["chmMerge", "ConcurrentHashMap: map.merge(w, 1, Integer::sum)"],
            ),
        },
    ],
    build(s) {
        const k = s.impl;
        const ps = ["A", "B"].map((id) => {
            const cb = new CB();
            cb.text(`// thread ${id}`);
            if (k === "chmMerge") cb.line('map.merge("java", 1, Integer::sum);   // one atomic step', add("java", 1));
            else {
                if (k === "syncClient") cb.line("synchronized (map) {", lock("map"));
                const ind = k === "syncClient" ? "    " : "";
                cb.line(`${ind}int n = map.getOrDefault("java", 0);   // each call is thread-safe on its own`, rd("java", "n"));
                cb.line(`${ind}n = n + 1;`, calc("n", "n", "+", 1));
                cb.line(`${ind}map.put("java", n);`, wr("java", "n"));
                if (k === "syncClient") cb.line("}", unlock("map"));
            }
            return part(id, `Thread ${id}`, cb);
        });
        const decl = k === "chmGetPut" || k === "chmMerge" ? "Map<String, Integer> map = new ConcurrentHashMap<>();" : "Map<String, Integer> map = Collections.synchronizedMap(new HashMap<>());";
        return assemble({ title: "Map", shared: [decl], mem: { java: 0 }, volatile: ["java"], result: (x) => `map.get("java") = ${x.mem.java}`, good: (x) => x.mem.java === 2 }, ps);
    },
};

// ---------------------------------------------------------------- computeIfAbsent
export const cache: Scenario = {
    id: "cache",
    title: "Create the value once",
    intro: "Two threads ask a cache for the same key. Building the value is slow, so it must be built once.",
    settings: [
        {
            key: "impl",
            label: "How do they fill the cache?",
            default: "containsPut",
            options: opts(["containsPut", "if (!map.containsKey(k)) map.put(k, build(k))"], ["putIfAbsent", "map.putIfAbsent(k, build(k))"], ["computeIfAbsent", "map.computeIfAbsent(k, key -> build(key))"]),
        },
    ],
    build(s) {
        const k = s.impl;
        const ps = ["A", "B"].map((id) => {
            const cb = new CB();
            cb.text(`// thread ${id}`);
            if (k === "containsPut") {
                cb.line("if (!map.containsKey(k)) {", rd("slot", "r"), jif("r", "!=", 0, "end"));
                cb.line("    map.put(k, build(k));   // build() is slow", add("built", 1), wr("slot", 1));
                cb.line("}");
                cb.mark("end");
            } else if (k === "putIfAbsent") {
                cb.line("V v = build(k);   // built BEFORE the call, even if the key exists", add("built", 1));
                cb.line("map.putIfAbsent(k, v);   // atomic, but v is already built", cas("slot", 0, 1, "ok"));
            } else {
                cb.line("map.computeIfAbsent(k, key -> build(key));   // the bin is locked while it runs", lock("bin", false), rd("slot", "r"), jif("r", "!=", 0, "skip"), add("built", 1), wr("slot", 1));
                cb.mark("skip");
                cb.emit(cb.lines.length - 1, unlock("bin"));
            }
            return part(id, `Thread ${id}`, cb);
        });
        return assemble({ title: "Cache", shared: ["ConcurrentHashMap<String, V> map = new ConcurrentHashMap<>();"], mem: { slot: 0, built: 0 }, volatile: ["slot"], result: (x) => `build() ran ${x.mem.built} time(s)`, good: (x) => x.mem.built === 1 }, ps);
    },
};

export const JUC = [pool, futures, latch, sempool, cmap, cache];
