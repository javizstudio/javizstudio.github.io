// Checks the Kafka simulator (real murmur2 key hashing, rebalancing, offsets, replication) and plays every mission.
// Run with: npm run test:kafka
import { Kafka, murmur2, partitionFor, prepare } from "./engine";
import { CHEAT, WORLDS, missions } from "./missions";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const text = (k: Kafka, line: string) => k.exec(line).lines.map((l) => l.text).join(" | ");
const enc = (s: string) => new TextEncoder().encode(s);

// ---------- the real hash: values from Kafka's own test suite ----------
const vectors: [string, number][] = [["21", -973932308], ["foobar", -790332482], ["a-little-bit-long-string", -985981536], ["a-little-bit-longer-string", -1486304829], ["lkjh234lh9fiuh90y23oiuhsafujhadof229phr9h19h89h8", -58897971], ["abc", 479470107]];
for (const [s, h] of vectors) eq(`murmur2 ${s}`, murmur2(enc(s)), h);
eq("partition is the positive hash modulo", partitionFor("abc", 10), (479470107 & 0x7fffffff) % 10);
eq("a negative hash still gives a valid partition", partitionFor("foobar", 7), (-790332482 & 0x7fffffff) % 7);
for (const key of ["a", "b", "user-9", "ünï", "x".repeat(50)]) for (const n of [1, 2, 3, 12]) { const p = partitionFor(key, n); if (!(p >= 0 && p < n)) fail("partition range", `${key} ${n} -> ${p}`); }

// ---------- topics and producing ----------
{
    const k = new Kafka();
    eq("create-topic", text(k, "create-topic t 3").includes("3 partitions"), true);
    eq("duplicate topic", k.exec("create-topic t 3").ok, false);
    eq("too many partitions", k.exec("create-topic u 99").ok, false);
    eq("replication above brokers", k.exec("create-topic u 1 4").ok, false);
    eq("round-robin offsets", ["m1", "m2", "m3", "m4"].map((m) => k.exec(`produce t ${m}`).lines[0].text), ["→ t-0 offset 0", "→ t-1 offset 0", "→ t-2 offset 0", "→ t-0 offset 1"]);
    const a = partitionFor("alice", 3);
    eq("a key always goes to its hash partition", [1, 2, 3].map((i) => k.exec(`produce t x${i} key=alice`).lines[0].text.startsWith(`→ t-${a} `)), [true, true, true]);
    eq("partition= overrides the key", k.exec("produce t y key=alice partition=1").lines[0].text.startsWith("→ t-1 "), true);
    eq("bad partition", k.exec("produce t z partition=7").ok, false);
    eq("unknown topic", k.exec("produce nope z").ok, false);
    eq("unknown command", k.exec("frobnicate").ok, false);
    eq("a message needs text", k.exec("produce t").ok, false);
    eq("quoted text", (k.exec('produce t "two words" partition=0'), k.topic("t")!.partitions[0].log.at(-1)!.value), "two words");
}

// ---------- consumer groups ----------
{
    const k = new Kafka();
    prepare(k, "create-topic t 3");
    for (let i = 0; i < 6; i++) prepare(k, `produce t m${i}`);
    prepare(k, "join g c1 t");
    eq("one member owns all", k.group("g")!.members[0].parts, [0, 1, 2]);
    prepare(k, "join g c2 t");
    eq("two members split 2+1", k.group("g")!.members.map((m) => m.parts), [[0, 1], [2]]);
    prepare(k, "join g c3 t", "join g c4 t");
    eq("four members on three partitions: one idles", k.group("g")!.members.map((m) => m.parts.length), [1, 1, 1, 0]);
    eq("duplicate member", k.exec("join g c1 t").ok, false);
    eq("a different topic for the group", k.exec("join g c9 other").ok, false);
    // every partition is owned exactly once whatever the group size
    for (let n = 1; n <= 7; n++) {
        const q = new Kafka();
        prepare(q, "create-topic t 5");
        for (let i = 1; i <= n; i++) prepare(q, `join g m${i} t`);
        const owned = q.group("g")!.members.flatMap((m) => m.parts).sort();
        eq(`partitions owned once with ${n} members`, owned, [0, 1, 2, 3, 4]);
        const sizes = q.group("g")!.members.map((m) => m.parts.length);
        if (Math.max(...sizes) - Math.min(...sizes) > 1) fail("balanced", `${n} members: ${sizes}`);
    }
}

// ---------- offsets, commits, duplicates ----------
{
    const k = new Kafka();
    prepare(k, "create-topic t 1");
    for (let i = 0; i < 5; i++) prepare(k, `produce t m${i}`);
    prepare(k, "join g c1 t");
    eq("poll returns in order and respects max", k.exec("poll g c1 3").lines.filter((l) => l.kind === "out").map((l) => l.text.match(/value=(\w+)/)![1]), ["m0", "m1", "m2"]);
    eq("polling again continues", k.exec("poll g c1 5").lines.filter((l) => l.kind === "out").length, 2);
    eq("nothing new", text(k, "poll g c1").includes("no new messages"), true);
    eq("lag before commit is everything", text(k, "lag g").includes("lag=5"), true);
    prepare(k, "commit g c1");
    eq("lag after commit is zero", text(k, "lag g").includes("lag=0"), true);
    prepare(k, "produce t m5", "produce t m6");
    eq("lag counts new writes", text(k, "lag g").includes("lag=2"), true);
    // crash without commit replays from the committed offset
    const c = k.exec("poll g c1 1");
    eq("poll one", c.ok, true);
    prepare(k, "crash g c1", "join g c2 t");
    eq("after a crash the new member restarts at the committed offset", text(k, "poll g c2 1").includes("offset 5") && text(k, "poll g c2 1").includes("offset 6"), true);
    const r = k.exec("poll g c2 2");
    eq("duplicates are flagged", r.lines.some((l) => l.text.includes("seen before")) || Object.values(k.group("g")!.delivered).some((n) => n > 1), true);
    // a clean leave commits first
    const q = new Kafka();
    prepare(q, "create-topic t 1", "produce t a", "produce t b", "join g c1 t", "poll g c1 2", "leave g c1", "join g c2 t");
    eq("leave commits", q.group("g")!.committed[0], 2);
    eq("so nothing is repeated", text(q, "poll g c2 5").includes("no new messages"), true);
    prepare(q, "reset-offsets g earliest");
    eq("reset earliest replays", text(q, "poll g c2 5").includes("offset 0"), true);
    prepare(q, "reset-offsets g latest");
    eq("reset latest skips", text(q, "poll g c2 5").includes("no new messages"), true);
    eq("bad reset", q.exec("reset-offsets g yesterday").ok, false);
    // retention
    const t = new Kafka();
    prepare(t, "create-topic t 1");
    for (let i = 0; i < 10; i++) prepare(t, `produce t m${i}`);
    prepare(t, "retention t 3");
    const p = t.topic("t")!.partitions[0];
    eq("retention keeps the newest", [p.log.length, p.start, p.log[0].offset], [3, 7, 7]);
    eq("offsets keep counting", text(t, "produce t n").includes("offset 10"), true);
    prepare(t, "join g c1 t");
    eq("a new group starts at the oldest kept message", text(t, "poll g c1 1").includes("offset 7"), true);
}

// ---------- brokers and replication ----------
{
    const k = new Kafka();
    prepare(k, "create-topic p 3 3");
    eq("leaders are spread", k.topic("p")!.partitions.map((x) => x.leader), [1, 2, 3]);
    eq("min isr is 2 with replication 3", k.topic("p")!.minIsr, 2);
    prepare(k, "kill-broker 1");
    const d = k.topic("p")!.partitions;
    eq("a follower is promoted", [d[0].leader, d[0].isr], [2, [2, 3]]);
    eq("killing twice fails", k.exec("kill-broker 1").ok, false);
    eq("with 2 in sync acks=all still works", k.exec("produce p a partition=0").ok, true);
    prepare(k, "kill-broker 2");
    eq("with 1 in sync acks=all is refused", text(k, "produce p b partition=0").includes("NOT_ENOUGH_REPLICAS"), true);
    eq("acks=1 still writes to the leader", k.exec("produce p b partition=0 acks=1").ok, true);
    eq("a broker-less partition goes offline", k.topic("p")!.partitions[1].leader === 3, true);
    prepare(k, "kill-broker 3");
    eq("all down: partition has no leader", k.topic("p")!.partitions.every((x) => x.leader === null), true);
    eq("acks=all fails loudly", text(k, "produce p c partition=0").includes("LEADER_NOT_AVAILABLE"), true);
    const lost = k.exec("produce p c partition=0 acks=0");
    eq("acks=0 loses silently and says OK", [lost.ok, lost.lines[0].text.includes("LOST"), k.topic("p")!.partitions[0].log.length], [true, true, 2]);
    prepare(k, "start-broker 1");
    eq("a restarted broker leads what had no leader", k.topic("p")!.partitions[0].leader, 1);
    eq("topic creation needs enough brokers", (prepare(k, "kill-broker 1"), k.exec("create-topic z 1 2").ok), false);
}

// ---------- the missions ----------
eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
eq("cheat sheet", CHEAT.length > 3, true);
for (const w of WORLDS.keys()) if (missions.filter((m) => m.world === w).length < 2) fail("worlds", `world ${w} has fewer than 2 missions`);
const answers = new Set<number>();
for (const [i, m] of missions.entries()) {
    const where = `mission ${i + 1} ${m.id}`;
    const fresh = () => new Kafka(m.setup);
    if (fresh().exec("").lines.length) fail(where, "empty line prints something");
    if (m.check(fresh())) fail(where, "already solved before the player does anything");
    const k = fresh();
    for (const c of m.solve) {
        const r = k.exec(c);
        if (!r.ok && !(m.id === "acks-all" && c.includes("acks=all"))) fail(where, `solve command failed: ${c}: ${r.lines[0]?.text}`);
    }
    if (!m.check(k)) fail(where, "the solve commands do not satisfy the check");
    // doing only part of the solution must not pass
    for (let n = 0; n < m.solve.length; n++) {
        const part = fresh();
        for (const c of m.solve.slice(0, n)) part.exec(c);
        if (m.check(part)) fail(where, `passes after only ${n} of ${m.solve.length} commands`);
    }
    for (const c of m.quick) if (!c) fail(where, "empty quick command");
    if (!m.hint || !m.story || !m.goal || !m.learned) fail(where, "missing text");
    if (m.quiz.options.length !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2 || new Set(m.quiz.options).size !== 3) fail(where, "bad quiz");
    answers.add(m.quiz.answer);
}
eq("quiz answers are spread over positions", answers.size, 3);

// wrong attempts that look right
const tryIt = (id: string, cmds: string[]) => {
    const m = missions.find((x) => x.id === id)!;
    const k = new Kafka(m.setup);
    for (const c of cmds) k.exec(c);
    return m.check(k);
};
eq("keys: no read yet", tryIt("keys", ["produce clicks a key=alice", "produce clicks b key=alice", "produce clicks a key=carol", "produce clicks b key=carol"]), false);
eq("ordering: wrong order", tryIt("ordering", ["produce orders paid key=order42", "produce orders created key=order42", "produce orders shipped key=order42", "read orders"]), false);
eq("ordering: keyless", tryIt("ordering", ["produce orders created", "produce orders paid", "produce orders shipped", "read orders"]), false);
eq("round-robin: with keys is not accepted", tryIt("round-robin", Array.from({ length: 6 }, () => "produce logs x key=alice")), false);
eq("round-robin: 7 messages is not even", tryIt("round-robin", Array.from({ length: 7 }, (_, i) => `produce logs l${i}`)), false);
eq("share-work: wrong group", tryIt("share-work", ["join g2 c2 orders"]), false);
eq("failover: leave is not crash", tryIt("failover", ["leave g1 c1"]), false);
eq("duplicates: commit first means no duplicate", tryIt("duplicates", ["poll g1 c1 3", "commit g1 c1", "crash g1 c1", "join g1 c2 orders", "poll g1 c2 3"]), false);
eq("commit: committing early", tryIt("commit", ["poll g1 c1 2", "commit g1 c1", "lag g1"]), false);
eq("acks-all: acks=1 is not the goal", tryIt("acks-all", ["kill-broker 2", "kill-broker 3", "produce payments p acks=1"]), false);
eq("acks-0: with a leader alive it is not lost", tryIt("acks-0", ["kill-broker 1", "produce payments p acks=0"]), false);
eq("new-leader: broker back up is not the goal", tryIt("new-leader", ["kill-broker 1", "start-broker 1"]), false);
eq("retention: 4 is not 3", tryIt("retention", ["retention orders 4"]), false);

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${missions.length} missions in ${WORLDS.length} worlds; murmur2 matches Kafka's test values`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
