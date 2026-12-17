// Run with: npx tsx app/playground/java-concurrency/concurrency.test.ts
import { CHEATS } from "./cheatsheet";
import { explore, randomSchedule, runSchedule, type Explored, type Program } from "./engine";
import { missions, grade, settingsOf, WORLDS, rankFor, worldStart, serialOrder } from "./missions";
import { SCENARIOS, defaultSettings, type Settings } from "./scenarios";

let failures = 0;
let checks = 0;
const ok = (cond: boolean, msg: string) => {
    checks++;
    if (!cond) {
        failures++;
        console.log(`✗ ${msg}`);
    }
};
const build = (id: string, s: Settings = {}): Program => SCENARIOS[id].build({ ...defaultSettings(SCENARIOS[id]), ...s });
const ex = (id: string, s: Settings = {}): Explored => explore(build(id, s));
const labels = (e: Explored) => e.outcomes.map((o) => o.label).sort();
const dist = (e: Explored) => Object.fromEntries(e.outcomes.map((o) => [o.label, o.count]));
const kinds = (e: Explored) => new Set([...e.outcomes.map((o) => o.kind), ...(e.hang ? ["hang"] : [])]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------- 1. brute force count++ (independent of the engine)
function brute(threads: number, incs: number) {
    const counts = new Map<number, number>();
    const pcs = new Array(threads).fill(0);
    const regs = new Array(threads).fill(0);
    let count = 0;
    let total = 0;
    const rec = () => {
        let any = false;
        for (let t = 0; t < threads; t++) {
            if (pcs[t] >= incs * 3) continue;
            any = true;
            const phase = pcs[t] % 3;
            const saved = [count, regs[t]];
            if (phase === 0) regs[t] = count;
            else if (phase === 1) regs[t] = regs[t] + 1;
            else count = regs[t];
            pcs[t]++;
            rec();
            pcs[t]--;
            count = saved[0];
            regs[t] = saved[1];
        }
        if (!any) {
            counts.set(count, (counts.get(count) ?? 0) + 1);
            total++;
        }
    };
    rec();
    return { counts, total };
}
for (const [n, k] of [
    [2, 1],
    [2, 2],
    [3, 1],
] as const) {
    const b = brute(n, k);
    const e = ex("counter", { threads: String(n), incs: String(k), guard: "none" });
    ok(e.interleavings === b.total, `counter ${n}x${k}: ${e.interleavings} interleavings, brute force says ${b.total}`);
    const want = Object.fromEntries([...b.counts.entries()].sort((x, y) => x[0] - y[0]).map(([v, c]) => [`count = ${v}`, c]));
    ok(same(dist(e), want), `counter ${n}x${k}: outcome counts ${JSON.stringify(dist(e))} differ from brute force ${JSON.stringify(want)}`);
}
const e11 = ex("counter", { threads: "2", incs: "1", guard: "none" });
ok(same(labels(e11), ["count = 1", "count = 2"]), "two threads x++ once: outcomes must be {1, 2}");
const multinomial = (parts: number[]) => {
    const f = (x: number): number => (x <= 1 ? 1 : x * f(x - 1));
    return f(parts.reduce((a, b) => a + b, 0)) / parts.reduce((a, p) => a * f(p), 1);
};
ok(ex("counter", { threads: "3", incs: "1" }).interleavings === multinomial([3, 3, 3]), "3 threads x 3 steps = 1680 interleavings");

// n threads, k increments: lowest possible count is 2 (classic result) and highest is n*k
const range = (id: string, s: Settings) => {
    const vals = ex(id, s).outcomes.map((o) => Number(/count = (\d+)/.exec(o.label)![1]));
    return [Math.min(...vals), Math.max(...vals)];
};
ok(same(range("counter", { threads: "2", incs: "2", guard: "none" }), [2, 4]), "2 threads x 2 increments: range 2..4");
ok(same(range("counter", { threads: "3", incs: "2", guard: "none" }), [2, 6]), "3 threads x 2 increments: range 2..6");

// guards
for (const g of ["sync", "syncStatic", "lock", "atomic"]) for (const [n, k] of [[2, 1], [2, 2], [3, 1]]) {
    const e = ex("counter", { threads: String(n), incs: String(k), guard: g });
    ok(same(labels(e), [`count = ${n * k}`]), `guard ${g} ${n}x${k} must always give ${n * k}, got ${labels(e)}`);
}
for (const g of ["none", "volatile", "syncInst", "syncNew", "syncWrite", "atomicSplit"]) {
    const e = ex("counter", { threads: "2", incs: "1", guard: g });
    ok(labels(e).includes("count = 1") && labels(e).includes("count = 2"), `guard ${g} must still lose updates`);
}
ok(ex("counter", { guard: "sync", threads: "2", incs: "1" }).interleavings === 2, "synchronized: only 2 interleavings are possible (A then B, B then A)");
ok(ex("counter", { guard: "atomic", threads: "2", incs: "1" }).interleavings === 2, "atomic: 2 interleavings");

// ---------------------------------------------------------------- 2. check then act, singleton
ok(labels(ex("withdraw", { guard: "none" })).some((l) => l.includes("paid out = 160")), "two machines can pay 160 from 100");
ok(labels(ex("withdraw", { guard: "sync" })).every((l) => l.includes("paid out = 80")), "synchronized withdraw pays 80 once");
ok(labels(ex("withdraw", { guard: "syncRead" })).some((l) => l.includes("paid out = 160")), "locking only the check is not enough");
for (const g of ["none", "volatile", "syncNew"]) ok(labels(ex("singleton", { guard: g })).includes("constructor ran 2 time(s)"), `singleton ${g} can build twice`);
for (const g of ["sync", "dcl"]) ok(same(labels(ex("singleton", { guard: g })), ["constructor ran 1 time(s)"]), `singleton ${g} builds once`);
ok(kinds(ex("lockfinally", { style: "nofinally" })).has("stuck"), "no finally: B stuck for ever");
for (const st of ["finally", "sync"]) ok(!kinds(ex("lockfinally", { style: st })).has("stuck"), `lock exception ${st}: B finishes`);

// ---------------------------------------------------------------- 3. visibility model
const flag = (f: string) => ex("stopflag", { flag: f });
for (const f of ["plain", "sleep", "syncWriter"]) ok(!!flag(f).hang, `stop flag ${f}: the worker may never see the write`);
for (const f of ["volatile", "atomic", "sync"]) ok(!flag(f).hang && kinds(flag(f)).size === 1, `stop flag ${f}: the worker always stops`);
ok(flag("plain").outcomes.length === 1, "plain flag also has runs that finish (writer first)");
{
    const r = runSchedule(build("publish", { ready: "plain", data: "plain" }), ["B", "A", "A", "B", "B", "B"]);
    ok(r.end.label.includes("data = 0") || r.capped, "plain publish: stale data is possible when the reader looked early");
    const e = ex("publish", { ready: "plain", data: "plain" });
    ok(labels(e).includes("reader saw data = 0") && labels(e).includes("reader saw data = 42") && !!e.hang, "plain publish has: stale 0, good 42 and a hang");
    ok(same(labels(ex("publish", { ready: "volatile", data: "plain" })), ["reader saw data = 42"]) && !ex("publish", { ready: "volatile" }).hang, "volatile ready publishes the plain write: always 42, never hangs");
    ok(!!ex("publish", { ready: "plain", data: "volatile" }).hang, "volatile data alone does not fix the loop on ready");
}

// ---------------------------------------------------------------- 4. atomics
{
    const e = ex("casloop", {});
    ok(same(labels(e), ["count = 2, CAS retries = 0", "count = 2, CAS retries = 1"]), "CAS loop: always 2, 0 or 1 retries");
    const e3 = ex("casloop", { threads: "3" });
    ok(e3.outcomes.every((o) => o.label.startsWith("count = 3")), "CAS loop 3 threads: always 3");
    ok(labels(ex("aba", {})).some((l) => l.includes("ABA")) && !labels(ex("aba", { stamp: "stamped" })).some((l) => l.includes("ABA")), "ABA happens with a plain reference, never with a stamp");
}

// ---------------------------------------------------------------- 5. deadlock
for (const n of ["2", "3"]) {
    const bad = ex("transfer", { n, order: "ring", style: "sync" });
    ok(bad.outcomes.some((o) => o.kind === "deadlock") && bad.outcomes.some((o) => o.kind === "good"), `ring of ${n}: can deadlock and can also finish`);
    const cyc = bad.outcomes.find((o) => o.kind === "deadlock")!;
    ok((cyc.label.match(/Thread/g) ?? []).length === Number(n) + 1, `ring of ${n}: the cycle names ${n} threads`);
    const good = ex("transfer", { n, order: "sorted", style: "sync" });
    ok(good.outcomes.every((o) => o.kind === "good") && !good.hang, `ring of ${n} with lock ordering never deadlocks`);
}
ok(!!ex("transfer", { n: "2", order: "ring", style: "tryRetry" }).hang, "tryLock retry at once can livelock");
ok(!ex("transfer", { n: "2", order: "ring", style: "tryTimeout" }).hang && !kinds(ex("transfer", { style: "tryTimeout" })).has("deadlock"), "tryLock with give-up never deadlocks or livelocks");
ok(!ex("transfer", { n: "2", order: "sorted", style: "tryRetry" }).hang, "tryLock retry with global order finishes");
{
    const r = runSchedule(build("transfer", { n: "2" }), ["A", "B", "A", "B"]);
    ok(r.end.kind === "deadlock" && r.end.cycle?.length === 2, "A,B,A,B deadlocks with a 2-cycle");
    const r2 = runSchedule(build("transfer", { n: "2" }), ["A", "A", "A", "A", "A", "B", "B", "B", "B", "B"]);
    ok(r2.end.kind === "good", "running A to the end first never deadlocks");
}

// ---------------------------------------------------------------- 6. wait/notify
for (const sh of ["p1c2", "p2c2"]) {
    ok(kinds(ex("pc", { shape: sh, check: "if", signal: "notify" })).has("bad"), `${sh}: if() reaches an invalid buffer`);
    for (const sig of ["notify", "notifyAll"]) for (const sp of ["off", "on"]) {
        const e = ex("pc", { shape: sh, check: "while", signal: sig, spurious: sp });
        ok(!e.outcomes.some((o) => o.kind === "bad"), `${sh} while ${sig} spurious ${sp}: never an invalid buffer`);
    }
}
ok(kinds(ex("pc", { shape: "p2c2", check: "while", signal: "notify" })).has("stuck"), "p2c2 with notify() can get stuck");
ok(!kinds(ex("pc", { shape: "p2c2", check: "while", signal: "notifyAll" })).has("stuck"), "p2c2 with notifyAll never gets stuck");
ok(!kinds(ex("pc", { shape: "p1c1", check: "if", spurious: "off" })).has("bad"), "1 consumer, no spurious wakeups: if() happens to be fine");
ok(kinds(ex("pc", { shape: "p1c1", check: "if", spurious: "on" })).has("bad"), "1 consumer with a spurious wakeup: if() breaks");
ok(kinds(ex("lostnotify", { style: "bare" })).has("stuck") && !kinds(ex("lostnotify", { style: "flag" })).has("stuck"), "lost notify: bare wait gets stuck, flag + loop never does");
{
    // the explorer's invalid-buffer example really replays to an invalid buffer
    const e = ex("pc", { shape: "p1c2", check: "if", signal: "notify" });
    const bad = e.outcomes.find((o) => o.kind === "bad")!;
    const r = runSchedule(build("pc", { shape: "p1c2", check: "if", signal: "notify" }), bad.example, { stopAtEnd: true });
    ok(!!r.final.viol, "replaying the example schedule reproduces the invalid buffer");
}

// ---------------------------------------------------------------- 7. java.util.concurrent
for (const n of [1, 2, 4]) {
    const e = ex("pool", { size: String(n), shutdown: "yes" });
    const want = Math.ceil(4 / n) * 3;
    ok(e.outcomes.length === 1 && e.outcomes[0].label === `4 of 4 tasks done at tick ${want}, at most ${Math.min(n, 4)} at once`, `pool of ${n}: ${want} ticks, at most ${n} at once; got ${labels(e)}`);
}
ok(kinds(ex("pool", { size: "2", shutdown: "no" })).has("stuck"), "pool without shutdown: workers wait for ever");
{
    const r = runSchedule(build("pool", { size: "1", shutdown: "yes" }), ["A", "A", "A", "A"], { stopAtEnd: true });
    ok(r.final.q.queue.items.length === 4, "after 4 submits the queue holds 4 tasks");
    const r2 = runSchedule(build("pool", { size: "2", shutdown: "yes" }), ["A", "A", "A", "A", "W1", "W2"], { stopAtEnd: true });
    ok(r2.final.q.queue.items.length === 2 && r2.final.th[1].tasks[0] === "task1" && r2.final.th[2].tasks[0] === "task2", "two workers take task1 and task2 in queue order, 2 tasks remain");
}
ok(same(labels(ex("futures", { style: "seq" })), ["sum = 30 at tick 10"]) && same(labels(ex("futures", { style: "par" })), ["sum = 30 at tick 5"]) && same(labels(ex("futures", { style: "all" })), ["sum = 30 at tick 5"]), "Future.get: sequential 10 ticks, parallel 5 ticks, same sum");
for (const c of ["2", "3", "4", "none"]) {
    const e = ex("latch", { count: c });
    const want = c === "3" ? ["main saw 3 of 3 results"] : null;
    if (want) ok(same(labels(e), want), "latch(3): main always sees 3");
    if (c === "2" || c === "none") ok(labels(e).includes("main saw 2 of 3 results") || labels(e).includes("main saw 0 of 3 results"), `latch ${c}: main can go too early`);
    if (c === "4") ok(kinds(e).has("stuck") && !kinds(e).has("good"), "latch(4) with 3 workers waits for ever");
}
for (const p of [1, 2, 3, 4]) {
    const e = ex("sempool", { permits: String(p) });
    ok(e.outcomes.length === 1 && e.outcomes[0].label === `at most ${p} connections open, finished at tick ${Math.ceil(4 / p) * 2}`, `semaphore(${p}): peak ${p}, tick ${Math.ceil(4 / p) * 2}; got ${labels(e)}`);
    ok(e.outcomes[0].kind === (p <= 2 ? "good" : "bad"), `semaphore(${p}) is ${p <= 2 ? "within" : "over"} the limit of 2`);
}
for (const im of ["syncGetPut", "chmGetPut"]) ok(labels(ex("cmap", { impl: im })).includes("map.get(\"java\") = 1"), `${im}: get+put loses an update`);
for (const im of ["syncClient", "chmMerge"]) ok(same(labels(ex("cmap", { impl: im })), ["map.get(\"java\") = 2"]), `${im}: always 2`);
ok(labels(ex("cache", { impl: "containsPut" })).includes("build() ran 2 time(s)") && labels(ex("cache", { impl: "putIfAbsent" })).includes("build() ran 2 time(s)") && same(labels(ex("cache", { impl: "computeIfAbsent" })), ["build() ran 1 time(s)"]), "build once only with computeIfAbsent");

// ---------------------------------------------------------------- 8. CompletableFuture and virtual threads
ok(same(labels(ex("cfchain", { style: "par" })), ["result = 72 at tick 5"]) && same(labels(ex("cfchain", { style: "seq" })), ["result = 72 at tick 10"]), "CompletableFuture: (30*2)+12 = 72, parallel 5 ticks, sequential 10");
{
    const l = (s: string) => labels(ex("cfexc", { style: s }))[0];
    ok(l("join").includes("CompletionException: RuntimeException: boom"), "join() throws CompletionException with the cause");
    ok(l("get").includes("ExecutionException: RuntimeException: boom"), "get() throws ExecutionException with the cause");
    ok(l("thenApply").includes("CompletionException"), "thenApply is skipped and the failure passes through");
    ok(l("exceptionally") === "main got r = -1" && l("catch") === "main got r = -1", "exceptionally and catch give the fallback -1");
}
{
    const t = (kind: string, tasks: string) => runSchedule(build("blocking", { kind, tasks }), []).end.label;
    ok(t("fixed", "40") === "40 of 40 done at tick 25, 8 OS threads", `pool of 8, 40 tasks: ceil(40/8)*5 = 25 ticks; got ${t("fixed", "40")}`);
    ok(t("virtual", "400") === "400 of 400 done at tick 5, 4 OS threads", "400 virtual threads wait together: 5 ticks on 4 OS threads");
    ok(t("perTask", "400") === "400 of 400 done at tick 5, 400 OS threads", "thread per task: 5 ticks but 400 OS threads");
    ok(t("fixed", "400") === "400 of 400 done at tick 250, 8 OS threads", "pool of 8, 400 tasks: 250 ticks");
    ok(runSchedule(build("blocking", { kind: "virtual", tasks: "1000" }), []).end.label === "1000 of 1000 done at tick 5, 4 OS threads", "1000 virtual threads still need only 5 ticks");
}
{
    const t = (jdk: string, lock: string) => labels(ex("pinning", { jdk, lock }));
    ok(same(t("21", "sync"), ["4 of 4 done at tick 20"]), "Java 21 synchronized: pinned, 2 carriers serve 4 threads in 20 ticks");
    ok(same(t("21", "reentrant"), ["4 of 4 done at tick 10"]) && same(t("24", "sync"), ["4 of 4 done at tick 10"]) && same(t("24", "reentrant"), ["4 of 4 done at tick 10"]), "ReentrantLock or Java 24: 10 ticks");
}
ok(labels(ex("point", { kind: "mutable" })).includes("reader saw (0, 1)") && labels(ex("point", { kind: "mutable" })).includes("reader saw (1, 0)"), "mutable pair can be torn");
for (const k of ["sync", "immutable"]) ok(ex("point", { kind: k }).outcomes.every((o) => o.kind === "good"), `pair ${k}: never torn`);
ok(labels(ex("threadlocal", { fmt: "shared" })).length === 3 && ex("threadlocal", { fmt: "shared" }).outcomes.some((o) => o.kind === "bad"), "shared formatter mixes values up");
for (const k of ["sync", "local", "perCall"]) ok(same(labels(ex("threadlocal", { fmt: k })), ["A got 1, B got 2"]), `formatter ${k}: each thread gets its own value`);

// ---------------------------------------------------------------- 9. engine behaviour
{
    const p = build("counter", { threads: "2", incs: "1", guard: "sync" });
    const r = runSchedule(p, ["A", "B", "B", "B"]);
    ok(r.frames.some((f) => f.skipped), "a blocked thread's turn is skipped");
    ok(r.final.mem.count === 2, "…and the program still ends correctly");
    const a = randomSchedule(build("counter", {}), 7);
    const b = randomSchedule(build("counter", {}), 7);
    const c = randomSchedule(build("counter", {}), 8);
    ok(same(a, b) && (!same(a, c) || !same(randomSchedule(build("counter", {}), 9), a)), "the same seed gives the same schedule, other seeds differ");
    const allowed = new Set(labels(ex("counter", {})));
    let seedsOk = true;
    for (let seed = 1; seed <= 200; seed++) {
        const r2 = runSchedule(build("counter", {}), randomSchedule(build("counter", {}), seed), { stopAtEnd: true });
        if (!allowed.has(r2.end.label)) seedsOk = false;
    }
    ok(seedsOk, "200 random schedules all end in an outcome the explorer found");
    const rr = runSchedule(build("counter", { threads: "3", incs: "2", guard: "sync" }), []);
    ok(rr.final.mem.count === 6, "default round-robin continuation of an empty schedule finishes the program");
}
{
    // wait-for graph and monitors
    const r = runSchedule(build("transfer", { n: "3" }), ["A", "B", "C", "A", "B", "C"]);
    ok(r.end.kind === "deadlock" && r.end.cycle!.length === 3, "A,B,C,A,B,C deadlocks the 3-ring");
    const n = runSchedule(build("lostnotify", { style: "bare" }), ["B", "B", "B", "A", "A"]);
    ok(n.end.kind === "stuck", "notify first, then wait: stuck");
    const u = runSchedule(build("lockfinally", { style: "nofinally" }), ["A", "A", "B"]);
    ok(u.final.th[0].st === "failed" && u.end.kind === "stuck", "an exception without finally leaves the ReentrantLock locked");
}

// ---------------------------------------------------------------- 10. missions
{
    const ids = new Set(missions.map((m) => m.id));
    ok(ids.size === missions.length, "mission ids are unique");
    ok(missions.length >= 32 && WORLDS.length >= 7, `at least 32 missions in 7 worlds (have ${missions.length} in ${WORLDS.length})`);
    ok(WORLDS.every((_, w) => missions.some((m) => m.world === w)), "every world has missions");
    ok(missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world), "missions are in world order");
    ok(worldStart(0) === 0 && worldStart(WORLDS.length - 1) > 0, "worldStart works");
    ok(rankFor(0, 10).title !== rankFor(10, 10).title, "rank grows");
    for (const m of missions) {
        ok(new Set(m.quiz.options).size === 3 && m.quiz.answer >= 0 && m.quiz.answer < 3, `${m.id}: quiz has 3 distinct options and a valid answer`);
        ok(!!SCENARIOS[m.scenario], `${m.id}: scenario exists`);
        ok(m.story.length > 30 && m.goal.length > 10 && m.hint.length > 10 && m.learned.length > 20, `${m.id}: has story, goal, hint, learned`);
        const st = grade(m, { s: settingsOf(m, m.start), order: m.start.order }, null);
        ok(st.problem !== null, `${m.id}: must not be solved at the start`);
        const so = grade(m, { s: settingsOf(m, m.solution), order: m.solution.order }, null);
        ok(so.problem === null, `${m.id}: solution must work (${so.problem})`);
        for (const k of m.controls) {
            const def = SCENARIOS[m.scenario].settings.find((d) => d.key === k);
            ok(!!def, `${m.id}: control ${k} exists`);
            for (const o of m.options?.[k] ?? []) ok(!!def?.options.some((x) => x.value === o), `${m.id}: option ${o} exists`);
        }
        ok(m.quiz.options.every((o) => o.length < 120), `${m.id}: quiz options are short`);
    }
    ok(new Set(missions.map((m) => m.quiz.answer)).size === 3, "quiz answers are spread over the options");
}

// ---------------------------------------------------------------- 11. wrong fixes are rejected (hand-written truth)
const RIGHT: Record<string, Record<string, string[]>> = {
    "lazy-singleton": { guard: ["sync", "dcl"] },
    "fix-with-synchronized": { guard: ["sync", "lock"] },
    "wrong-lock": { guard: ["sync", "syncStatic"] },
    "finally-unlock": { style: ["finally", "sync"] },
    "stop-flag": { flag: ["volatile", "atomic", "sync"] },
    "atomic-integer": { guard: ["atomic"] },
    aba: { stamp: ["stamped"] },
    "lock-order": { order: ["sorted"] },
    trylock: { style: ["tryTimeout"] },
    "lost-notify": { style: ["flag"] },
    spurious: { check: ["while"] },
    "notify-all": { signal: ["notifyAll"] },
    "future-get": { style: ["par", "all"] },
    latch: { count: ["3"] },
    semaphore: { permits: ["2"] },
    "chm-compound": { impl: ["syncClient", "chmMerge"] },
    "compute-if-absent": { impl: ["computeIfAbsent"] },
    "cf-parallel": { style: ["par"] },
    "cf-exception": { style: ["exceptionally", "catch"] },
    "virtual-cheap": { kind: ["virtual"] },
    immutability: { kind: ["sync", "immutable"] },
    "thread-local": { fmt: ["sync", "local", "perCall"] },
};
let wrongRejected = 0;
let rightAccepted = 0;
for (const m of missions) {
    const truth = RIGHT[m.id];
    if (!truth) continue;
    const key = Object.keys(truth)[0];
    const def = SCENARIOS[m.scenario].settings.find((d) => d.key === key)!;
    for (const o of (m.options?.[key] ?? def.options.map((x) => x.value))) {
        const s = { ...settingsOf(m, m.start), [key]: o };
        const g = grade(m, { s, order: m.start.order }, null);
        if (truth[key].includes(o)) {
            ok(g.problem === null, `${m.id}: ${key}=${o} is right but was rejected (${g.problem})`);
            rightAccepted++;
        } else {
            ok(g.problem !== null, `${m.id}: ${key}=${o} is wrong but was accepted`);
            wrongRejected++;
        }
    }
}
// two-setting missions
for (const [jdk, lock, right] of [["21", "sync", false], ["21", "reentrant", true], ["24", "sync", true], ["24", "reentrant", true]] as const) {
    const m = missions.find((x) => x.id === "pinning")!;
    const g = grade(m, { s: { ...settingsOf(m, m.start), jdk, lock }, order: [] }, null);
    ok((g.problem === null) === right, `pinning ${jdk}/${lock} should be ${right ? "accepted" : "rejected"}`);
    if (right) rightAccepted++;
    else wrongRejected++;
}
for (const [size, sd, right] of [["1", "no", false], ["1", "yes", false], ["2", "no", false], ["4", "no", false], ["2", "yes", true], ["4", "yes", true]] as const) {
    const m = missions.find((x) => x.id === "pool-size")!;
    const g = grade(m, { s: { ...settingsOf(m, m.start), size, shutdown: sd }, order: [] }, null);
    ok((g.problem === null) === right, `pool ${size}/${sd} should be ${right ? "accepted" : "rejected"}`);
    if (right) rightAccepted++;
    else wrongRejected++;
}
for (const [hr, hd, right] of [["plain", "plain", false], ["plain", "volatile", false], ["volatile", "plain", true], ["volatile", "volatile", true]] as const) {
    const m = missions.find((x) => x.id === "happens-before")!;
    const g = grade(m, { s: { ...settingsOf(m, m.start), ready: hr, data: hd }, order: [] }, null);
    ok((g.problem === null) === right, `publish ready=${hr} data=${hd} should be ${right ? "accepted" : "rejected"}`);
    if (right) rightAccepted++;
    else wrongRejected++;
}
// schedule missions: plausible wrong orders
const wrongOrders: [string, string[]][] = [
    ["lost-update", ["A", "A", "A", "B", "B", "B"]],
    ["lost-update", ["B", "B", "B", "A", "A", "A"]],
    ["lost-update", ["A", "A", "A", "B", "A", "B"]],
    ["cash-machines", missions.find((x) => x.id === "cash-machines")!.start.order],
    ["make-deadlock", ["A", "A", "A", "A", "A", "B", "B", "B", "B", "B"]],
    ["make-deadlock", ["B", "B", "B", "B", "B", "A", "A", "A", "A", "A"]],
    ["cas-loop", missions.find((x) => x.id === "cas-loop")!.start.order],
    ["if-vs-while", missions.find((x) => x.id === "if-vs-while")!.start.order],
    ["volatile-not-atomic", missions.find((x) => x.id === "volatile-not-atomic")!.start.order],
    ["smallest-total", ["A", "A", "A", "A", "A", "A", "B", "B", "B", "B", "B", "B"]],
    ["virtual-cheap", []],
];
for (const [id, order] of wrongOrders) {
    const m = missions.find((x) => x.id === id)!;
    const g = grade(m, { s: settingsOf(m, m.start), order }, null);
    ok(g.problem !== null, `${id}: order ${order.join("") || "(default)"} is wrong but was accepted`);
    wrongRejected++;
}
ok(wrongRejected >= 40, `at least 40 wrong fixes rejected (have ${wrongRejected})`);

// ---------------------------------------------------------------- 12. the cheat sheet
ok(CHEATS.length >= 5 && CHEATS.every((c) => c.links.length > 0 && c.rows.every((r) => r.length === c.header.length)), "cheat sheet: every table is rectangular and has links");
ok(CHEATS.every((c) => c.links.every((l) => l.url.startsWith("https://"))), "cheat sheet links are https");
ok(serialOrder(build("counter", {})).length === 6, "serial order of 2 threads x 3 steps has 6 entries");

const total = missions.length;
if (failures) {
    console.log(`\n${failures} of ${checks} checks failed`);
    process.exit(1);
}
console.log(`all good: ${checks} checks, ${total} missions in ${WORLDS.length} worlds solvable and unsolved at the start, ${wrongRejected} wrong fixes rejected, ${rightAccepted} right fixes accepted, counts match brute force (20 / 924 / 1680 interleavings)`);
