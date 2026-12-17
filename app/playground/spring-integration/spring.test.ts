// Checks the Spring Integration simulator against how the real framework behaves, then plays every mission.
// Run with: npm run test:spring
import { Spring, evalCond, applyTransform, prepare, tokenize } from "./engine";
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
const msg = (payload: string | number, headers: Record<string, string> = {}) => ({ id: 1, payload, headers });
const flow = (...cmds: string[]) => {
    const s = new Spring();
    prepare(s, ...cmds);
    return s;
};

// ---------- reading the command line and conditions ----------
eq("tokenize", tokenize(`send orders "two words" 'a b' k=v`), ["send", "orders", "two words", "a b", "k=v"]);
eq("conditions on numbers", [evalCond("payload > 10", msg(50)), evalCond("payload > 10", msg(5)), evalCond("payload >= 5", msg(5)), evalCond("payload < 5", msg("4")), evalCond("payload != 3", msg(3)), evalCond("payload == 3", msg("3"))], [true, false, true, true, false, true]);
eq("numbers compare as numbers, not text", evalCond("payload > 9", msg(10)), true);
eq("conditions on text and headers", [evalCond("payload contains ell", msg("hello")), evalCond("payload startswith he", msg("hello")), evalCond("header.kind == book", msg("x", { kind: "book" })), evalCond("header.kind == book", msg("x"))], [true, true, true, false]);
eq("a bad condition is an error", (() => { try { evalCond("payload ~ 3", msg(1)); return "no error"; } catch { return "error"; } })(), "error");
eq("> needs numbers", (() => { try { evalCond("payload > 3", msg("abc")); return "no error"; } catch { return "error"; } })(), "error");
eq("transformations", [applyTransform("upper", "ab"), applyTransform("trim", "  a "), applyTransform("reverse", "abc"), applyTransform("length", "four"), applyTransform("double", "4"), applyTransform("increment", 4), applyTransform("to-int", "7"), applyTransform("append:!", "hi"), applyTransform("prefix:>", "x")], ["AB", "a", "cba", 4, 8, 5, 7, "hi!", ">x"]);
eq("to-int fails on text", (() => { try { applyTransform("to-int", "abc"); return "no error"; } catch { return "error"; } })(), "error");

// ---------- channels ----------
{
    const s = flow("channel a");
    eq("a direct channel with no subscriber fails like Spring", s.exec("send a hi").lines.at(-1)?.text.startsWith("Dispatcher has no subscribers for channel 'a'"), true);
    eq("duplicate channel", s.exec("channel a").ok, false);
    eq("unknown channel", s.exec("send nope hi").ok, false);
    eq("bad channel kind", s.exec("channel b fancy").ok, false);
    eq("bad queue capacity", s.exec("channel q queue 0").ok, false);
    eq("unknown command", s.exec("frobnicate").ok, false);
}
{
    const s = flow("channel a pubsub", "handle a x", "handle a y", "send a m");
    eq("pubsub gives a copy to every subscriber", [s.got("x"), s.got("y")], [["m"], ["m"]]);
    const d = flow("channel a", "handle a x", "handle a y", "send a 1", "send a 2", "send a 3");
    eq("direct round-robin", [d.got("x"), d.got("y")], [["1", "3"], ["2"]]);
}
{
    const s = flow("channel q queue 2", "handle q w", "send q 1", "send q 2");
    eq("a queue buffers", [s.got("w"), s.channels.get("q")!.buffer.length], [[], 2]);
    eq("a full queue refuses", s.exec("send q 3").ok, false);
    eq("the refused message is not stored", s.channels.get("q")!.buffer.length, 2);
    prepare(s, "poll q");
    eq("poll takes one, oldest first", [s.got("w"), s.channels.get("q")!.buffer.length], [["1"], 1]);
    prepare(s, "poll q all");
    eq("poll all empties it", [s.got("w"), s.channels.get("q")!.buffer.length], [["1", "2"], 0]);
    eq("polling an empty queue is fine", s.exec("poll q").ok, true);
    eq("only queues are polled", flow("channel d", "handle d h").exec("poll d").ok, false);
    eq("polling without a consumer is an error", flow("channel q queue").exec("poll q").ok, false);
}

// ---------- endpoints ----------
{
    const s = flow("channel in", "channel out", "handle out h", "transform in out upper", "send in hello");
    eq("transformer", s.got("h"), ["HELLO"]);
    const t = flow("channel in", "channel out", "handle out h", "transform in out upper", "send in hi priority=high");
    eq("headers survive a transformer", t.messagesOf("h")[0].headers, { priority: "high" });
    eq("unknown transformation", flow("channel a", "channel b").exec("transform a b sparkle").ok, false);
    const f = flow("channel in", "channel out", "channel no", "handle out ok", "handle no bad", 'filter in out "payload > 10" discard=no', "send in 5", "send in 50", "send in 10", "send in 11");
    eq("filter with discard", [f.got("ok"), f.got("bad")], [["50", "11"], ["5", "10"]]);
    const g = flow("channel in", "channel out", "handle out ok", "filter in out payload contains a", "send in cat", "send in dog");
    eq("filter without quotes, without discard", [g.got("ok"), g.discarded.length], [["cat"], 1]);
    eq("filter needs a condition", flow("channel a", "channel b").exec("filter a b").ok, false);
    eq("filter checks the condition now", flow("channel a", "channel b").exec('filter a b "payload ~ 2"').ok, false);
}
{
    const s = flow("channel in", "channel a", "channel b", "channel d", "handle a ha", "handle b hb", "handle d hd", "route in header.k x=a y=b default=d", "send in 1 k=x", "send in 2 k=y", "send in 3 k=z", "send in 4");
    eq("router by header with default", [s.got("ha"), s.got("hb"), s.got("hd")], [["1"], ["2"], ["3", "4"]]);
    const t = flow("channel in", "channel n", "channel w", "handle n hn", "handle w hw", "route in type number=n text=w", "send in 7", "send in seven", "send in 7.5");
    eq("router by type", [t.got("hn"), t.got("hw")], [["7", "7.5"], ["seven"]]);
    const p = flow("channel in", "channel a", "handle a ha", "route in payload yes=a", "send in yes");
    eq("router by payload", p.got("ha"), ["yes"]);
    const n = flow("channel in", "channel a", "handle a ha", "route in header.k a=a");
    eq("no default: unknown value fails", n.exec("send in m k=b").ok, false);
    eq("router needs a pair", flow("channel in").exec("route in payload").ok, false);
    eq("router checks channels exist", flow("channel in").exec("route in payload a=nowhere").ok, false);
    eq("router checks the selector", flow("channel in", "channel a").exec("route in colour a=a").ok, false);
}
{
    const s = flow("channel in", "channel out", "handle out h", "split in out", "send in a,b,c");
    eq("splitter", s.got("h"), ["a", "b", "c"]);
    eq("splitter sets sequence headers", s.messagesOf("h").map((m) => [m.headers.sequenceNumber, m.headers.sequenceSize, m.headers.correlationId === s.messagesOf("h")[0].headers.correlationId]), [["1", "3", true], ["2", "3", true], ["3", "3", true]]);
    const w = flow("channel in", "channel out", "handle out h", "split in out by=words", "send in 'to be or'");
    eq("split by words", w.got("h"), ["to", "be", "or"]);
    const c = flow("channel in", "channel out", "handle out h", "split in out by=chars", "send in abc");
    eq("split by chars", c.got("h"), ["a", "b", "c"]);
    const n = flow("channel in", "channel out", "handle out h", "split in out", "send in 1,2,x");
    eq("numbers in pieces are numbers", n.messagesOf("h").map((m) => typeof m.payload), ["number", "number", "string"]);
}
{
    const s = flow("channel in", "channel parts", "channel big", "channel done", "handle done r", "split in parts", "transform parts big upper", "aggregate big done", "send in a,b,c", "send in d,e");
    eq("split, process, aggregate", s.got("r"), ["A,B,C", "D,E"]);
    eq("the aggregator drops its group headers", s.messagesOf("r")[0].headers, {});
    const m = flow("channel in", "channel out", "aggregate in out", "handle out r", "send in b correlationId=g sequenceNumber=2 sequenceSize=2");
    eq("the aggregator holds an incomplete group", m.got("r"), []);
    prepare(m, "send in a correlationId=g sequenceNumber=1 sequenceSize=2", "send in z correlationId=h sequenceNumber=1 sequenceSize=1");
    eq("it sorts by sequence number and keeps groups apart", m.got("r"), ["a,b", "z"]);
    eq("no correlationId is an error", flow("channel in", "channel out", "aggregate in out").exec("send in a").ok, false);
    eq("no sequenceSize is an error", flow("channel in", "channel out", "aggregate in out").exec("send in a correlationId=g").ok, false);
}
{
    const s = flow("channel orders", "channel audit", "handle orders ship", "handle audit log", "tap orders audit", "send orders o1");
    eq("wire tap copies and the original continues", [s.got("ship"), s.got("log")], [["o1"], ["o1"]]);
    const b = flow("channel i queue", "channel w", "handle w h", "bridge i w", "send i m");
    eq("a bridge passes a queue message on when polled", [b.got("h"), (prepare(b, "poll i"), b.got("h"))], [[], ["m"]]);
}

// ---------- errors ----------
{
    const s = flow("channel in", "channel out", "transform in out to-int", "handle out calc");
    eq("without errorChannel the sender gets the exception", s.exec("send in abc").ok, false);
    prepare(s, "channel errorChannel", "handle errorChannel problems");
    const r = s.exec("send in abc");
    eq("with an errorChannel the failure is handled", [r.ok, s.got("problems").length, s.messagesOf("problems")[0].headers.failedPayload], [true, 1, "abc"]);
    prepare(s, "send in 7");
    eq("good messages still work", s.got("calc"), ["7"]);
}
eq("an endless loop is stopped", flow("channel a", "channel b", "transform a b upper", "transform b a lower").exec("send a x").ok, false);

// ---------- the missions ----------
eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
eq("cheat sheet", CHEAT.length > 3, true);
for (const w of WORLDS.keys()) if (missions.filter((m) => m.world === w).length < 2) fail("worlds", `world ${w} has fewer than 2 missions`);
const answers = new Set<number>();
for (const [i, m] of missions.entries()) {
    const where = `mission ${i + 1} ${m.id}`;
    const fresh = () => new Spring(m.setup);
    if (m.check(fresh())) fail(where, "already solved before the player does anything");
    const s = fresh();
    for (const c of m.solve) {
        const r = s.exec(c);
        if (!r.ok && !m.allowFail) fail(where, `solve command failed: ${c}: ${r.lines.at(-1)?.text}`);
    }
    if (!m.check(s)) fail(where, "the solve commands do not satisfy the check");
    for (let n = 0; n < m.solve.length; n++) {
        const part = fresh();
        for (const c of m.solve.slice(0, n)) part.exec(c);
        if (m.check(part)) fail(where, `passes after only ${n} of ${m.solve.length} commands`);
    }
    if (m.allowFail && !m.solve.some((c) => !fresh().exec(c).ok) && !m.solve.some((_, n) => { const p = fresh(); m.solve.slice(0, n).forEach((c) => p.exec(c)); return !p.exec(m.solve[n]).ok; })) fail(where, "allowFail is set but no command fails");
    if (!m.hint || !m.story || !m.goal || !m.learned || !m.quick.length) fail(where, "missing text");
    if (m.quiz.options.length !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2 || new Set(m.quiz.options).size !== 3) fail(where, "bad quiz");
    answers.add(m.quiz.answer);
}
eq("quiz answers are spread over positions", answers.size, 3);

// plausible wrong attempts
const tryIt = (id: string, cmds: string[]) => {
    const m = missions.find((x) => x.id === id)!;
    const s = new Spring(m.setup);
    for (const c of cmds) s.exec(c);
    return m.check(s);
};
eq("transformer: lower is not upper", tryIt("transformer", ["transform in out lower", "send in hello"]), false);
eq("filter: the wrong way round", tryIt("filter", ['filter in out "payload < 10"', "send in 5", "send in 50"]), false);
eq("filter: nothing sent", tryIt("filter", ['filter in out "payload > 10"']), false);
eq("discard: no discard channel", tryIt("discard", ['filter in out "payload > 10"', "send in 5", "send in 50"]), false);
eq("chain: wrong order gives the same text here but needs both steps", tryIt("chain", ["transform a b upper", 'send a "  hi "']), false);
eq("router-header: no default fails the low order", tryIt("router-header", ["route in header.priority high=vip", "send in order1 priority=high", "send in order2 priority=low"]), false);
eq("pubsub: a direct channel gives only one handler the message", tryIt("pubsub", ["channel orders", "handle orders audit", "handle orders billing", "send orders o1"]), false);
eq("round-robin: a pubsub channel would give both every job", tryIt("round-robin", ["handle jobs w2", "send jobs j1", "send jobs j2"]), false);
eq("queue: no poll", tryIt("queue", ["channel tasks queue 5", "handle tasks worker", "send tasks t1", "send tasks t2"]), false);
eq("queue: a direct channel needs no poll, so it is not the goal", tryIt("queue", ["channel tasks", "handle tasks worker", "send tasks t1", "send tasks t2"]), false);
eq("queue-full: nothing refused", tryIt("queue-full", ["send tasks t1", "send tasks t2", "poll tasks all"]), false);
eq("wire-tap: tap in the wrong direction", tryIt("wire-tap", ["tap audit orders", "send orders o1"]), false);
eq("error-channel: no failure was ever shown", tryIt("error-channel", ["channel errorChannel", "handle errorChannel problems", "send in abc", "send in 7"]), false);
eq("aggregate-manual: sending only two parts", tryIt("aggregate-manual", ["send in x correlationId=o1 sequenceNumber=1 sequenceSize=3", "send in y correlationId=o1 sequenceNumber=2 sequenceSize=3"]), false);
eq("bridge: no poll", tryIt("bridge", ["bridge inbox work", "send inbox m"]), false);

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${missions.length} missions in ${WORLDS.length} worlds; the simulator follows Spring Integration's channel, router, splitter and aggregator rules`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
