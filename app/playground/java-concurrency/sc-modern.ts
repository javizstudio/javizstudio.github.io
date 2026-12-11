import { CB, add, assemble, calc, lock, part, rd, sleep, unlock, wr } from "./dsl";
import type { Program } from "./engine";
import { opts, type Scenario } from "./types";

// ---------------------------------------------------------------- CompletableFuture chain
export const cfchain: Scenario = {
    id: "cfchain",
    title: "CompletableFuture chain",
    intro: "Two prices come from slow calls (5 ticks each). One is doubled, then both are added.",
    settings: [{ key: "style", label: "How is it built?", default: "seq", options: opts(["seq", "join() each result before starting the next call"], ["par", "start both calls, then thenApply and thenCombine"]) }],
    build(s) {
        const par = s.style === "par";
        const m = new CB();
        m.text("// main");
        const p1 = new CB();
        p1.text("// pool thread 1: supplyAsync(() -> priceA())");
        p1.line("Thread.sleep(5);   // slow call", sleep(5));
        p1.line("return 30;", { k: "complete", fut: "fa", v: 30 });
        const s1 = new CB();
        s1.text("// runs as soon as fa is done");
        s1.line("fa.thenApply(x -> x * 2)", { k: "stage", how: "apply", out: "fa2", deps: ["fa"], op: "*", c: 2 });
        const p2 = new CB();
        p2.text("// pool thread 2: supplyAsync(() -> priceB())");
        p2.line("Thread.sleep(5);   // slow call", sleep(5));
        p2.line("return 12;", { k: "complete", fut: "fb", v: 12 });
        const parts = [part("A", "main", m)];
        if (par) {
            m.line("var fa = supplyAsync(() -> priceA());", { k: "start", t: "B" });
            m.line("var fb = supplyAsync(() -> priceB());", { k: "start", t: "D" });
            m.line("var total = fa.thenApply(x -> x * 2).thenCombine(fb, Integer::sum);");
            m.line("int result = total.join();   // waits only once", { k: "futGet", fut: "fc", r: "r", how: "join" });
            const s2 = new CB();
            s2.text("// runs when fa2 and fb are done");
            s2.line("fa2.thenCombine(fb, Integer::sum)", { k: "stage", how: "combine", out: "fc", deps: ["fa2", "fb"], op: "+" });
            parts.push(part("B", "pool 1", p1, { autostart: false }), part("C", "thenApply", s1), part("D", "pool 2", p2, { autostart: false }), part("E", "thenCombine", s2));
        } else {
            m.line("int a = supplyAsync(() -> priceA()).thenApply(x -> x * 2).join();   // waits 5", { k: "start", t: "B" }, { k: "futGet", fut: "fa2", r: "a", how: "join" });
            m.line("int b = supplyAsync(() -> priceB()).join();   // waits 5 more", { k: "start", t: "D" }, { k: "futGet", fut: "fb", r: "b", how: "join" });
            m.line("int result = a + b;", calc("r", "a", "+", "b"));
            parts.push(part("B", "pool 1", p1, { autostart: false }), part("C", "thenApply", s1), part("D", "pool 2", p2, { autostart: false }));
        }
        return assemble({ title: "CompletableFuture chain", shared: ["// priceA() = 30, priceB() = 12, each takes 5 ticks"], mem: {}, timed: true, futures: ["fa", "fa2", "fb", "fc"], result: (x) => `result = ${x.th[0].regs.r ?? "?"} at tick ${x.clock}`, good: (x) => x.th[0].regs.r === 72 }, parts);
    },
};

// ---------------------------------------------------------------- CompletableFuture exceptions
export const cfexc: Scenario = {
    id: "cfexc",
    title: "CompletableFuture and exceptions",
    intro: "supplyAsync(() -> { throw new RuntimeException(\"boom\"); }). What does main see?",
    settings: [
        {
            key: "style",
            label: "What does main do?",
            default: "join",
            options: opts(["join", "f.join()"], ["get", "f.get()"], ["thenApply", "f.thenApply(x -> x + 1).join()"], ["exceptionally", "f.exceptionally(ex -> -1).join()"], ["catch", "try { f.join() } catch (CompletionException e) { use -1 }"]),
        },
    ],
    build(s) {
        const st = s.style;
        const p = new CB();
        p.text("// pool thread: the supplier throws");
        p.line('throw new RuntimeException("boom");', { k: "fail", fut: "ff", msg: "RuntimeException: boom" });
        const m = new CB();
        m.text("// main");
        m.line("var f = supplyAsync(() -> { throw new RuntimeException(\"boom\"); });", { k: "start", t: "B" });
        const parts = [part("A", "main", m), part("B", "pool", p, { autostart: false })];
        if (st === "thenApply" || st === "exceptionally") {
            const sg = new CB();
            sg.text(st === "thenApply" ? "// runs only if ff succeeds" : "// runs when ff is done");
            sg.line(st === "thenApply" ? "f.thenApply(x -> x + 1)" : "f.exceptionally(ex -> -1)", st === "thenApply" ? { k: "stage", how: "apply", out: "fo", deps: ["ff"], op: "+", c: 1 } : { k: "stage", how: "exceptionally", out: "fo", deps: ["ff"], c: -1 });
            parts.push(part("C", "stage", sg));
            m.line(`int r = ${st === "thenApply" ? "f.thenApply(x -> x + 1)" : "f.exceptionally(ex -> -1)"}.join();`, { k: "futGet", fut: "fo", r: "r", how: "join" });
        } else if (st === "catch") m.line("try { r = f.join(); } catch (CompletionException e) { r = -1; }", { k: "futGet", fut: "ff", r: "r", how: "join", safe: -1 });
        else m.line(`int r = f.${st}();`, { k: "futGet", fut: "ff", r: "r", how: st === "get" ? "get" : "join" });
        return assemble({ title: "CompletableFuture exceptions", shared: ["// the supplier always throws"], mem: {}, futures: ["ff", "fo"], result: (x) => `main got r = ${x.th[0].regs.r ?? "nothing"}`, good: (x) => x.th[0].st === "done" }, parts);
    },
};

// ---------------------------------------------------------------- blocking tasks: platform vs virtual threads
export const blocking: Scenario = {
    id: "blocking",
    title: "Many tasks that wait",
    intro: "Every task waits 5 ticks for a slow service (think of a network call), then counts itself as done.",
    settings: [
        { key: "kind", label: "How do the tasks run?", default: "fixed", options: opts(["fixed", "Executors.newFixedThreadPool(8)"], ["perTask", "one platform thread per task"], ["virtual", "Executors.newVirtualThreadPerTaskExecutor() (4 carrier threads)"]) },
        { key: "tasks", label: "Tasks", default: "40", options: opts(["40", "40 tasks"], ["400", "400 tasks"], ["1000", "1000 tasks"]) },
    ],
    build(s) {
        const n = Number(s.tasks);
        const job = new CB();
        job.text("// one task");
        job.line("Thread.sleep(5);   // a blocking call", sleep(5));
        job.line("done.incrementAndGet();", add("done", 1));
        let prog: Program;
        let os = 0;
        if (s.kind === "fixed") {
            os = 8;
            const m = new CB();
            m.text("// main");
            m.line("pool.shutdown();   // tasks were submitted before", { k: "shutdown", q: "queue" });
            prog = assemble({ title: "Blocking tasks", shared: ["ExecutorService pool = Executors.newFixedThreadPool(8);"], mem: { done: 0 }, timed: true, queues: { queue: Array.from({ length: n }, () => "job") }, result: () => "", good: () => true }, [part("A", "main", m), ...Array.from({ length: 8 }, (_, i) => {
                const w = new CB();
                w.text("// pool worker");
                w.line("while (true) { queue.take().run(); }", { k: "work", q: "queue" });
                return part(`W${i + 1}`, `worker ${i + 1}`, w);
            })], { job });
        } else {
            os = s.kind === "perTask" ? n : 4;
            prog = assemble({ title: "Blocking tasks", shared: [s.kind === "perTask" ? "for each task: new Thread(task).start();" : "ExecutorService ex = Executors.newVirtualThreadPerTaskExecutor();"], mem: { done: 0 }, timed: true, carriers: s.kind === "virtual" ? 4 : undefined, pinning: "java21", result: () => "", good: () => true }, [], { job });
            prog.threads = Array.from({ length: n }, (_, i) => ({ id: `T${i + 1}`, name: `task ${i + 1}`, code: "job", autostart: true, virtual: s.kind === "virtual" }));
        }
        prog.result = (x) => `${x.mem.done} of ${n} done at tick ${x.clock}, ${os} OS threads`;
        prog.good = (x) => x.mem.done === n && x.clock <= 10 && os <= 16;
        return prog;
    },
};

// ---------------------------------------------------------------- pinning
export const pinning: Scenario = {
    id: "pinning",
    title: "Virtual threads and pinning",
    intro: "4 virtual threads run on 2 carrier threads. Each locks its own connection object and makes a blocking call that takes 10 ticks.",
    settings: [
        { key: "jdk", label: "Java version", default: "21", options: opts(["21", "Java 21 (JEP 444)"], ["24", "Java 24 or newer (JEP 491)"]) },
        { key: "lock", label: "Lock", default: "sync", options: opts(["sync", "synchronized (conn)"], ["reentrant", "ReentrantLock"]) },
    ],
    build(s) {
        const sy = s.lock === "sync";
        const parts = ["A", "B", "C", "D"].map((id) => {
            const cb = new CB();
            cb.text(`// virtual thread ${id}`);
            cb.line(sy ? `synchronized (conn${id}) {` : `conn${id}.lock();`, lock(`conn${id}`, sy));
            cb.line("    Thread.sleep(10);   // blocking call", sleep(10));
            cb.line("    done.incrementAndGet();", add("done", 1));
            cb.line(sy ? "}" : "conn.unlock();", unlock(`conn${id}`));
            return part(id, `virtual ${id}`, cb, { virtual: true });
        });
        return assemble({ title: "Pinning", shared: ["// 2 carrier threads run all 4 virtual threads", "// each handler has its own connection object, so nobody waits for another's lock"], mem: { done: 0 }, timed: true, carriers: 2, pinning: s.jdk === "21" ? "java21" : "java24", result: (x) => `${x.mem.done} of 4 done at tick ${x.clock}`, good: (x) => x.mem.done === 4 && x.clock <= 10 }, parts);
    },
};

// ---------------------------------------------------------------- torn pair, immutability
export const point: Scenario = {
    id: "point",
    title: "Sharing a pair of numbers",
    intro: "A writer moves a point from (0, 0) to (1, 1). A reader reads x and y. The two numbers must always match.",
    settings: [{ key: "kind", label: "How is the point shared?", default: "mutable", options: opts(["mutable", "mutable Point with plain x and y"], ["sync", "mutable Point, both threads use synchronized"], ["immutable", "immutable Point, replaced through a volatile field"]) }],
    build(s) {
        const k = s.kind;
        const w = new CB();
        w.text("// writer");
        const r = new CB();
        r.text("// reader");
        if (k === "mutable") {
            w.line("p.x = 1;", wr("x", 1));
            w.line("p.y = 1;", wr("y", 1));
            r.line("int x = p.x;", rd("x", "x"));
            r.line("int y = p.y;", rd("y", "y"));
        } else if (k === "sync") {
            w.line("synchronized (p) {", lock("p"));
            w.line("    p.x = 1; p.y = 1;", wr("x", 1), wr("y", 1));
            w.line("}", unlock("p"));
            r.line("synchronized (p) {", lock("p"));
            r.line("    int x = p.x, y = p.y;", rd("x", "x"), rd("y", "y"));
            r.line("}", unlock("p"));
        } else {
            w.line("p = new Point(1, 1);   // final fields, one reference write", wr("pt", 11));
            r.line("Point q = p;   // read the reference once", rd("pt", "q"));
            r.line("int x = q.x, y = q.y;", calc("x", "q", "/", 10), calc("y", "q", "%", 10));
        }
        return assemble(
            { title: "Pair", shared: [k === "immutable" ? "static volatile Point p = new Point(0, 0);   // record Point(int x, int y)" : "static Point p = new Point();   // int x, y fields"], mem: { x: 0, y: 0, pt: 0 }, volatile: k === "immutable" ? ["pt"] : [], result: (st) => `reader saw (${st.th[1].regs.x}, ${st.th[1].regs.y})`, good: (st) => st.th[1].regs.x === st.th[1].regs.y },
            [part("A", "writer", w), part("B", "reader", r)],
        );
    },
};

// ---------------------------------------------------------------- ThreadLocal
export const threadlocal: Scenario = {
    id: "threadlocal",
    title: "A shared formatter",
    intro: "Each thread sets a value on a formatter and reads it back. Think of SimpleDateFormat, which keeps working data inside itself.",
    settings: [{ key: "fmt", label: "How is the formatter shared?", default: "shared", options: opts(["shared", "one static formatter"], ["sync", "one static formatter, calls are synchronized"], ["local", "ThreadLocal<Formatter>"], ["perCall", "new Formatter() in every call"]) }],
    build(s) {
        const k = s.fmt;
        const parts = [
            ["A", 1],
            ["B", 2],
        ].map(([id, v]) => {
            const cb = new CB();
            cb.text(`// thread ${id}`);
            const field = k === "local" || k === "perCall" ? `cal#${id}` : "cal";
            if (k === "sync") cb.line("synchronized (FMT) {", lock("FMT"));
            const ind = k === "sync" ? "    " : "";
            cb.line(`${ind}${k === "local" ? "FMT.get()" : k === "perCall" ? "fmt" : "FMT"}.setValue(${v});   // stores the value inside`, wr(field, v as number));
            cb.line(`${ind}int got = ${k === "local" ? "FMT.get()" : k === "perCall" ? "fmt" : "FMT"}.format();   // reads it back`, rd(field, "got"));
            if (k === "sync") cb.line("}", unlock("FMT"));
            return part(id as string, `Thread ${id}`, cb);
        });
        const decl = k === "local" ? "static final ThreadLocal<Formatter> FMT = ThreadLocal.withInitial(Formatter::new);" : k === "perCall" ? "// Formatter fmt = new Formatter();   (a local variable in each call)" : "static final Formatter FMT = new Formatter();";
        return assemble({ title: "Formatter", shared: [decl], mem: { cal: 0 }, result: (x) => `A got ${x.th[0].regs.got}, B got ${x.th[1].regs.got}`, good: (x) => x.th[0].regs.got === 1 && x.th[1].regs.got === 2 }, parts);
    },
};

export const MODERN = [cfchain, cfexc, blocking, pinning, point, threadlocal];
