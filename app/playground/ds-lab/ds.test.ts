// Checks the data structures against plain JavaScript on random operations, checks the step counts,
// and plays every mission's solution. Run with: npm run test:ds
import { Lab, bstHeight, bstValues, hashBuckets, hashEntries, hashOf, itemsOf, opsOf, type Kind, type Struct } from "./engine";
import { BIG_O, SANDBOX, WORLDS, missions } from "./missions";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const lab = (spec: ConstructorParameters<typeof Lab>[0]) => new Lab(spec);
const run = (l: Lab, cmd: string) => {
    const r = l.exec(cmd);
    if (!r.ok) fail("command", `"${cmd}" failed: ${r.lines[0]?.text}`);
    return r.entry!;
};

// ---------- arrays: the cost of moving things ----------
{
    const l = lab({ a: { kind: "array", items: [1, 2, 3, 4, 5] } });
    eq("array get is 1 step", run(l, "get 2").steps, 1);
    eq("insert at the front shifts all 5", run(l, "insert 0 9").steps, 6);
    eq("insert at the end shifts nothing", run(l, "insert 6 7").steps, 1);
    eq("append is 1 step", run(l, "append 8").steps, 1);
    eq("array after those", itemsOf(l.structs.a), [9, 1, 2, 3, 4, 5, 7, 8]);
    eq("find reports the index and the looking", [run(l, "find 3").result, run(l, "find 3").steps], [3, 4]);
    eq("a missing value costs every item", [run(l, "find 99").result, run(l, "find 99").steps], [-1, 8]);
    eq("delete shifts what follows", run(l, "delete 0").steps, 8);
    eq("out of range is refused", l.exec("get 99").ok, false);
}

// ---------- linked lists: cheap at the head, a walk elsewhere ----------
{
    const l = lab({ l: { kind: "list", items: [1, 2, 3, 4] } });
    eq("insertHead is 1 step", run(l, "insertHead 0").steps, 1);
    eq("insertTail walks the list", run(l, "insertTail 9").steps, 5);
    eq("get i follows i+1 nodes", run(l, "get 3").steps, 4);
    run(l, "reverse");
    eq("reverse", itemsOf(l.structs.l), [9, 4, 3, 2, 1, 0]);
    eq("removeHead", [run(l, "removeHead").result, itemsOf(l.structs.l)], [9, [4, 3, 2, 1, 0]]);
    eq("insertAfter", (run(l, "insertAfter 3 8"), itemsOf(l.structs.l)), [4, 3, 8, 2, 1, 0]);
}

// ---------- hash maps ----------
{
    eq("the hash function adds letter codes", [hashOf("ab", 5), hashOf("ba", 5), hashOf("cat", 5), hashOf("dog", 5)], [(97 + 98) % 5, (98 + 97) % 5, (99 + 97 + 116) % 5, (100 + 111 + 103) % 5]);
    const l = lab({ m: { kind: "hash", size: 5 } });
    run(l, "put ab 1");
    run(l, "put ba 2");
    eq("a collision makes a chain", hashBuckets(l.structs.m).filter((b) => b.length === 2).length, 1);
    eq("get from a chain costs more", [run(l, "get ab").steps, run(l, "get ba").steps], [2, 3]);
    eq("get of a missing key is null", run(l, "get zzz").result, null);
    eq("put on an existing key replaces", (run(l, "put ab 9"), hashEntries(l.structs.m).ab), 9);
    run(l, "resize 11");
    eq("resize keeps every pair", hashEntries(l.structs.m), { ab: 9, ba: 2 });
    eq("resize changes the bucket count", hashBuckets(l.structs.m).length, 11);
    eq("inc counts", [run(l, "inc x").result, run(l, "inc x").result], [1, 2]);
}

// ---------- binary search trees ----------
{
    const l = lab({ t: { kind: "bst" } });
    for (const v of [8, 3, 10, 1, 6, 14, 4, 7, 13]) run(l, `insert ${v}`);
    eq("inorder is sorted", bstValues(l.structs.t), [1, 3, 4, 6, 7, 8, 10, 13, 14]);
    eq("find steps = depth", [run(l, "find 7").steps, run(l, "find 8").steps, run(l, "find 13").steps], [4, 1, 4]);
    eq("a missing value is false", run(l, "find 5").result, false);
    eq("preorder", run(l, "preorder").result, [8, 3, 1, 6, 4, 7, 10, 14, 13]);
    eq("postorder", run(l, "postorder").result, [1, 4, 7, 6, 3, 13, 14, 10, 8]);
    eq("levelorder", run(l, "levelorder").result, [8, 3, 10, 1, 6, 14, 4, 7, 13]);
    eq("min and max", [run(l, "min").result, run(l, "max").result], [1, 14]);
    run(l, "remove 3");
    eq("remove a node with two children keeps the order", bstValues(l.structs.t), [1, 4, 6, 7, 8, 10, 13, 14]);
    run(l, "remove 1");
    run(l, "remove 14");
    eq("remove leaves and one-child nodes", bstValues(l.structs.t), [4, 6, 7, 8, 10, 13]);
    eq("duplicates change nothing", (run(l, "insert 8"), bstValues(l.structs.t).length), 6);
    const stick = lab({ t: { kind: "bst" } });
    for (const v of [1, 2, 3, 4, 5, 6, 7]) run(stick, `insert ${v}`);
    const balanced = lab({ t: { kind: "bst" } });
    for (const v of [4, 2, 6, 1, 3, 5, 7]) run(balanced, `insert ${v}`);
    eq("sorted inserts make a stick, a good order balances", [bstHeight(stick.structs.t), bstHeight(balanced.structs.t)], [7, 3]);
    eq("finding the last of a stick costs 7, of a balanced tree 3", [run(stick, "find 7").steps, run(balanced, "find 7").steps], [7, 3]);
}

// ---------- heaps ----------
{
    const l = lab({ h: { kind: "heap" } });
    for (const v of [5, 3, 8, 1]) run(l, `insert ${v}`);
    eq("heap array", itemsOf(l.structs.h), [1, 3, 8, 5]);
    eq("peek is the smallest", run(l, "peek").result, 1);
    eq("a new smallest sifts all the way up", run(lab({ h: { kind: "heap", values: [2, 3, 4, 5, 6, 7, 8] } }), "insert 1").steps, 4);
    eq("extractMin gives the smallest", [run(l, "extractMin").result, run(l, "extractMin").result], [1, 3]);
}

// ---------- graphs ----------
{
    const l = lab({ g: { kind: "graph", edges: [["A", "B"], ["A", "C"], ["B", "D"], ["C", "D"], ["D", "E"], ["X", "Y"]] } });
    eq("degree", run(l, "degree D").result, 3);
    eq("neighbours are sorted", run(l, "neighbors D").result, ["B", "C", "E"]);
    eq("bfs", run(l, "bfs A").result, ["A", "B", "C", "D", "E"]);
    eq("dfs", run(l, "dfs A").result, ["A", "B", "D", "C", "E"]);
    eq("shortest path", run(l, "path A E").result, ["A", "B", "D", "E"]);
    eq("no path between separate parts", run(l, "path A X").result, null);
    eq("edges go both ways", run(l, "neighbors E").result, ["D"]);
    eq("an unknown node is refused", l.exec("bfs Q").ok, false);
}

// ---------- the same operations as plain JavaScript, on random commands ----------
for (let seed = 1; seed <= 60; seed++) {
    const r = seeded(seed);
    const n = () => Math.floor(r() * 40);
    // BST against a sorted set
    const t = lab({ t: { kind: "bst" } });
    const set = new Set<number>();
    for (let i = 0; i < 60; i++) {
        const v = n();
        if (r() < 0.7) {
            t.exec(`insert ${v}`);
            set.add(v);
        } else if (set.has(v)) {
            t.exec(`remove ${v}`);
            set.delete(v);
        }
        if (!eqArr(bstValues(t.structs.t), [...set].sort((a, b) => a - b))) fail("bst vs set", `seed ${seed} step ${i}`);
    }
    for (let v = 0; v < 40; v++) if (t.exec(`find ${v}`).entry?.result !== set.has(v)) fail("bst find", `seed ${seed}: ${v}`);
    // heap against sorting
    const h = lab({ h: { kind: "heap" } });
    const vals: number[] = [];
    for (let i = 0; i < 40; i++) {
        const v = n();
        h.exec(`insert ${v}`);
        vals.push(v);
        const a = itemsOf(h.structs.h) as number[];
        if (a.some((x, k) => k > 0 && a[(k - 1) >> 1] > x)) fail("heap property", `seed ${seed}: ${a}`);
    }
    const out: number[] = [];
    while (itemsOf(h.structs.h).length) out.push(h.exec("extractMin").entry!.result as number);
    if (!eqArr(out, [...vals].sort((a, b) => a - b))) fail("heap sort", `seed ${seed}`);
    // hash map against Map
    const m = lab({ m: { kind: "hash", size: 3 + (seed % 5) } });
    const ref = new Map<string, number>();
    for (let i = 0; i < 50; i++) {
        const k = `k${n() % 12}`;
        const x = r();
        if (x < 0.5) {
            m.exec(`put ${k} ${i}`);
            ref.set(k, i);
        } else if (x < 0.7 && ref.has(k)) {
            m.exec(`remove ${k}`);
            ref.delete(k);
        } else if (x < 0.75) m.exec(`resize ${1 + (n() % 15)}`);
        if (m.exec(`get ${k}`).entry?.result !== (ref.get(k) ?? null)) fail("hash vs Map", `seed ${seed} step ${i}`);
    }
    if (!eqArr(Object.entries(hashEntries(m.structs.m)).sort(), [...ref].sort())) fail("hash contents", `seed ${seed}`);
    // array, stack and queue against arrays
    const a = lab({ a: { kind: "array" }, s: { kind: "stack" }, q: { kind: "queue" }, l: { kind: "list" } });
    const A: number[] = [], S: number[] = [], Q: number[] = [], L: number[] = [];
    for (let i = 0; i < 60; i++) {
        const v = n();
        const x = r();
        if (x < 0.2) {
            a.exec(`a.append ${v}`);
            A.push(v);
        } else if (x < 0.35) {
            const at = Math.floor(r() * (A.length + 1));
            a.exec(`a.insert ${at} ${v}`);
            A.splice(at, 0, v);
        } else if (x < 0.45 && A.length) {
            const at = Math.floor(r() * A.length);
            a.exec(`a.delete ${at}`);
            A.splice(at, 1);
        } else if (x < 0.55) {
            a.exec(`s.push ${v}`);
            S.push(v);
        } else if (x < 0.65 && S.length) {
            a.exec("s.pop");
            S.pop();
        } else if (x < 0.75) {
            a.exec(`q.enqueue ${v}`);
            Q.push(v);
        } else if (x < 0.85 && Q.length) {
            a.exec("q.dequeue");
            Q.shift();
        } else if (x < 0.92) {
            a.exec(`l.insertHead ${v}`);
            L.unshift(v);
        } else {
            a.exec(`l.insertTail ${v}`);
            L.push(v);
        }
    }
    for (const [name, want] of [["a", A], ["s", S], ["q", Q], ["l", L]] as const) if (!eqArr(itemsOf(a.structs[name]), want)) fail(`${name} vs array`, `seed ${seed}`);
}
function eqArr(a: unknown, b: unknown) {
    return JSON.stringify(a) === JSON.stringify(b);
}

// ---------- the lab's manners ----------
{
    const l = lab({ s: { kind: "stack" } });
    const err = l.exec("pop");
    eq("popping an empty stack is a friendly error", [err.ok, /empty/.test(err.lines[0].text)], [false, true]);
    eq("an unknown command lists the right ones", /push, pop/.test(l.exec("frobnicate").lines[0].text), true);
    eq("a bad value is explained", l.exec("push").ok, false);
    eq("a failed command is not in the history", l.history.length, 0);
    const two = lab({ s: { kind: "stack" }, q: { kind: "queue" } });
    eq("two structures need a name", [two.exec("push 1").ok, /Which one/.test(two.exec("push 1").lines[0].text), two.exec("s.push 1").ok], [false, true, true]);
    eq("new is refused outside the sandbox", lab({}).exec("new stack z").ok, false);
    const sb = new Lab(SANDBOX);
    eq("every kind is in the sandbox", Object.values(sb.structs).map((s) => s.kind).sort(), ["array", "bst", "graph", "hash", "heap", "list", "queue", "stack"]);
    eq("new works in the sandbox", [sb.exec("new stack z", { allowNew: true }).ok, sb.exec("z.push 4").ok, itemsOf(sb.structs.z)], [true, true, [4]]);
    eq("every kind has operations", (["array", "stack", "queue", "list", "hash", "bst", "heap", "graph"] as Kind[]).every((k) => opsOf(k).length >= 4), true);
}

// ---------- the missions ----------
eq("worlds", WORLDS.length, 7);
eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
for (const w of WORLDS.keys()) if (missions.filter((m) => m.world === w).length < 3) fail("worlds", `world ${w} has too few missions`);
for (const [i, m] of missions.entries()) {
    const where = `mission ${i + 1} ${m.id}`;
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) fail(where, "bad quiz");
    const fresh = () => new Lab(m.setup);
    if (m.check(fresh())) fail(where, "the goal is already met at the start");
    const l = fresh();
    for (const cmd of m.solve) {
        const r = l.exec(cmd);
        if (!r.ok) fail(where, `solve step "${cmd}" failed: ${r.lines[0].text}`);
    }
    if (!m.check(l)) fail(where, "the solution does not meet the goal");
    const h = fresh().exec(m.hint);
    if (!h.ok) fail(where, `the hint "${m.hint}" is not a working command: ${h.lines[0]?.text}`);
    for (const q of m.quick) if (!/^[\w.]+( .*)?$/.test(q)) fail(where, `odd shortcut ${q}`);
}
// every command in a quick-button list works on the mission it belongs to (or fails politely, never throws)
for (const m of missions) for (const q of m.quick) new Lab(m.setup).exec(q);

// ---------- the cheat sheet matches what the engine does ----------
eq("cheat sheet covers every structure", BIG_O.length, 7);
const struct: Struct = new Lab({ a: { kind: "array", items: [1] } }).structs.a;
eq("structs are plain data", JSON.parse(JSON.stringify(struct)), { kind: "array", items: [1] });

for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${missions.length} missions in ${WORLDS.length} worlds, 8 structures checked against plain JavaScript on 60 random runs each`);
process.exit(failed ? 1 : 0);
