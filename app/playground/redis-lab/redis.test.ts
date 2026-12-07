// Checks the Redis simulator against how real Redis behaves (replies, expiry, ordering), then plays every mission.
// Run with: npm run test:redis
import { Redis, format, glob, tokenize } from "./engine";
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
/** Run commands and give the printed replies (without the cost lines) */
function play(r: Redis, ...cmds: string[]): string[] {
    return cmds.map((c) => {
        const res = r.exec(c);
        return res.lines.filter((l) => l.kind === "out" || l.kind === "err").map((l) => l.text).join(" | ") || res.lines.map((l) => l.text).join(" | ");
    });
}
const one = (cmd: string, setup: string[] = []) => {
    const r = new Redis();
    play(r, ...setup);
    return play(r, cmd)[0];
};

// ---------- reading the command line ----------
eq("tokenize", tokenize(`SET greeting "hello world" 'a b' plain`), ["SET", "greeting", "hello world", "a b", "plain"]);
eq("glob", [glob("user:*", "user:1"), glob("h?llo", "hello"), glob("h[ae]llo", "hallo"), glob("h[ae]llo", "hillo"), glob("*", ""), glob("a.c", "abc")], [true, true, true, false, true, false]);

// ---------- strings and keys ----------
eq("SET and GET", play(new Redis(), "SET a 1", "GET a", "GET nope"), ["OK", '"1"', "(nil)"]);
eq("INCR makes a missing key 1", play(new Redis(), "INCR n", "INCR n", "INCRBY n 10", "DECR n", "GET n"), ["(integer) 1", "(integer) 2", "(integer) 12", "(integer) 11", '"11"']);
eq("INCR on text is an error", one("INCR s", ["SET s abc"]), "(error) ERR value is not an integer or out of range");
eq("DEL counts what it deleted", play(new Redis(), "MSET a 1 b 2", "DEL a b c", "EXISTS a"), ["OK", "(integer) 2", "(integer) 0"]);
eq("EXISTS counts", one("EXISTS a b c", ["MSET a 1 b 2"]), "(integer) 2");
eq("MGET gives nil for a missing key", one("MGET a z b", ["MSET a 1 b 2"]), '1) "1" | 2) (nil) | 3) "2"');
eq("APPEND and STRLEN", play(new Redis(), "SET g hello", 'APPEND g " world"', "STRLEN g", "GET g"), ["OK", "(integer) 11", "(integer) 11", '"hello world"']);
eq("SET NX and XX", play(new Redis(), "SET k 1 NX", "SET k 2 NX", "SET k 3 XX", "SET z 3 XX", "GET k"), ["OK", "(nil)", "OK", "(nil)", '"3"']);
eq("TYPE", play(new Redis(), "SET s 1", "RPUSH l a", "HSET h f v", "SADD t a", "ZADD z 1 a", "TYPE s", "TYPE l", "TYPE h", "TYPE t", "TYPE z", "TYPE none").slice(5), ["string", "list", "hash", "set", "zset", "none"]);
eq("wrong type", [one("GET l", ["RPUSH l a"]), one("LPUSH s x", ["SET s 1"])], Array(2).fill("(error) WRONGTYPE Operation against a key holding the wrong kind of value"));
eq("unknown command and arity", [one("FOO bar").startsWith("(error) ERR unknown command 'foo'"), one("GET"), one("SET a")], [true, "(error) ERR wrong number of arguments for 'get' command", "(error) ERR wrong number of arguments for 'set' command"]);
eq("KEYS", one("KEYS user:*", ["MSET user:1 a user:2 b other c"]), '1) "user:1" | 2) "user:2"');
eq("RENAME", play(new Redis(), "SET a 1", "RENAME a b", "GET b", "GET a"), ["OK", "OK", '"1"', "(nil)"]);
eq("DBSIZE and FLUSHALL", play(new Redis(), "MSET a 1 b 2", "DBSIZE", "FLUSHALL", "DBSIZE"), ["OK", "(integer) 2", "OK", "(integer) 0"]);

// ---------- expiry (the clock) ----------
{
    const r = new Redis();
    eq("TTL of a missing key is -2, of a key with no expiry -1", play(r, "TTL x", "SET x 1", "TTL x"), ["(integer) -2", "OK", "(integer) -1"]);
    eq("EXPIRE", play(r, "EXPIRE x 10", "TTL x", "EXPIRE nope 10"), ["(integer) 1", "(integer) 10", "(integer) 0"]);
    play(r, "wait 4");
    eq("the TTL counts down", play(r, "TTL x"), ["(integer) 6"]);
    eq("INCR keeps the TTL", play(r, "SET c 5 EX 20", "INCR c", "TTL c"), ["OK", "(integer) 6", "(integer) 20"]);
    eq("a plain SET clears the TTL", play(r, "SET c 9", "TTL c"), ["OK", "(integer) -1"]);
    eq("PERSIST removes the TTL", play(r, "PERSIST x", "TTL x", "PERSIST x"), ["(integer) 1", "(integer) -1", "(integer) 0"]);
    eq("EXPIRE of 0 deletes the key", play(r, "EXPIRE x 0", "GET x"), ["(integer) 1", "(nil)"]);
    play(r, "SET e 1 EX 5");
    const w = r.exec("wait 5");
    eq("a key is gone when its time is up", [play(r, "GET e")[0], play(r, "EXISTS e")[0], /Expired and removed: e/.test(w.lines[0].text)], ["(nil)", "(integer) 0", true]);
    eq("SET with a bad EX", [one("SET a 1 EX 0"), one("SET a 1 EX x")], ["(error) ERR invalid expire time in 'set' command", "(error) ERR value is not an integer or out of range"]);
    eq("SETEX", play(new Redis(), "SETEX a 30 v", "TTL a"), ["OK", "(integer) 30"]);
}

// ---------- lists ----------
{
    const r = new Redis();
    eq("LPUSH puts each value at the head, so the order flips", play(r, "LPUSH l a b c", "LRANGE l 0 -1"), ["(integer) 3", '1) "c" | 2) "b" | 3) "a"']);
    eq("RPUSH keeps the order", play(r, "RPUSH m a b c", "LRANGE m 0 -1"), ["(integer) 3", '1) "a" | 2) "b" | 3) "c"']);
    eq("LPOP and RPOP", play(r, "LPOP l", "RPOP l", "LLEN l"), ['"c"', '"a"', "(integer) 1"]);
    eq("a queue: LPUSH then RPOP is first in, first out", play(new Redis(), "LPUSH q 1", "LPUSH q 2", "LPUSH q 3", "RPOP q", "RPOP q"), ["(integer) 1", "(integer) 2", "(integer) 3", '"1"', '"2"']);
    eq("LRANGE with negative and large numbers", play(r, "LRANGE m -2 -1", "LRANGE m 0 100", "LRANGE m 5 10", "LRANGE nope 0 -1"), ['1) "b" | 2) "c"', '1) "a" | 2) "b" | 3) "c"', "(empty array)", "(empty array)"]);
    eq("LINDEX", play(r, "LINDEX m 0", "LINDEX m -1", "LINDEX m 9"), ['"a"', '"c"', "(nil)"]);
    play(r, "RPUSH t 1 2 3 4 5");
    eq("LTRIM keeps a slice", play(r, "LTRIM t 1 3", "LRANGE t 0 -1"), ["OK", '1) "2" | 2) "3" | 3) "4"']);
    eq("a list that becomes empty disappears", play(r, "LPOP nope", "RPUSH one x", "LPOP one", "EXISTS one", "TYPE one"), ["(nil)", "(integer) 1", '"x"', "(integer) 0", "none"]);
    eq("a recent-items list stays short", play(new Redis(), ..."12345".split("").map((c) => `LPUSH recent s${c}`), "LTRIM recent 0 2", "LRANGE recent 0 -1").slice(5), ["OK", '1) "s5" | 2) "s4" | 3) "s3"']);
}

// ---------- hashes ----------
{
    const r = new Redis();
    eq("HSET counts new fields", play(r, "HSET u name Ada age 36", "HSET u age 37 city Paris", "HGET u age", "HGET u none", "HLEN u"), ["(integer) 2", "(integer) 1", '"37"', "(nil)", "(integer) 3"]);
    eq("HGETALL", play(r, "HGETALL u"), ['1) "name" | 2) "Ada" | 3) "age" | 4) "37" | 5) "city" | 6) "Paris"']);
    eq("HINCRBY", play(r, "HINCRBY u age 3", "HINCRBY u visits 1", "HINCRBY u name 1"), ["(integer) 40", "(integer) 1", "(error) ERR hash value is not an integer"]);
    eq("HDEL and HEXISTS", play(r, "HDEL u city nope", "HEXISTS u city", "HEXISTS u age", "HKEYS u"), ["(integer) 1", "(integer) 0", "(integer) 1", '1) "name" | 2) "age" | 3) "visits"']);
}

// ---------- sets ----------
{
    const r = new Redis();
    eq("SADD counts new members", play(r, "SADD s a b a c", "SADD s a d", "SCARD s", "SISMEMBER s b", "SISMEMBER s z", "SREM s a z"), ["(integer) 3", "(integer) 1", "(integer) 4", "(integer) 1", "(integer) 0", "(integer) 1"]);
    play(r, "SADD x 1 2 3", "SADD y 2 3 4");
    eq("SINTER, SUNION, SDIFF", play(r, "SINTER x y", "SUNION x y", "SDIFF x y", "SDIFF y x", "SINTER x nope"), ['1) "2" | 2) "3"', '1) "1" | 2) "2" | 3) "3" | 4) "4"', '1) "1"', '1) "4"', "(empty array)"]);
}

// ---------- sorted sets ----------
{
    const r = new Redis();
    eq("ZADD counts new members", play(r, "ZADD z 100 ann 250 bo 175 cy", "ZADD z 120 ann 300 di", "ZCARD z"), ["(integer) 3", "(integer) 1", "(integer) 4"]);
    eq("ZRANGE is in score order", play(r, "ZRANGE z 0 -1", "ZRANGE z 0 1 WITHSCORES", "ZREVRANGE z 0 1 WITHSCORES"), ['1) "ann" | 2) "cy" | 3) "bo" | 4) "di"', '1) "ann" | 2) "120" | 3) "cy" | 4) "175"', '1) "di" | 2) "300" | 3) "bo" | 4) "250"']);
    eq("ZRANK counts from 0", play(r, "ZRANK z ann", "ZREVRANK z ann", "ZRANK z nobody", "ZSCORE z cy"), ["(integer) 0", "(integer) 3", "(nil)", '"175"']);
    eq("ZINCRBY returns the new score as text", play(r, "ZINCRBY z 50 ann", "ZINCRBY z 0.5 ann", "ZINCRBY fresh 5 x"), ['"170"', '"170.5"', '"5"']);
    eq("ties are ordered by name", play(new Redis(), "ZADD t 1 b 1 a 1 c", "ZRANGE t 0 -1"), ["(integer) 3", '1) "a" | 2) "b" | 3) "c"']);
    eq("ZRANGEBYSCORE with limits", play(r, "ZRANGEBYSCORE z 170 250", "ZRANGEBYSCORE z (170.5 +inf", "ZRANGEBYSCORE z -inf 175 WITHSCORES"), ['1) "ann" | 2) "cy" | 3) "bo"', '1) "cy" | 2) "bo" | 3) "di"', '1) "ann" | 2) "170.5" | 3) "cy" | 4) "175"']);
    eq("ZREM and a bad score", play(r, "ZREM z di nobody", "ZADD z abc x"), ["(integer) 1", "(error) ERR value is not a valid float"]);
}

// ---------- pub/sub, transactions, streams ----------
{
    const r = new Redis({ subscribers: { news: ["alice"] } });
    eq("PUBLISH counts listeners", play(r, "PUBLISH news hi", "SUBSCRIBE news", "PUBLISH news hi", "PUBLISH quiet hi"), ["(integer) 1", '1) "subscribe" | 2) "news" | 3) (integer) 1', "(integer) 2", "(integer) 0"]);
    const t = new Redis();
    eq("MULTI queues and EXEC runs", play(t, "SET n 1", "MULTI", "INCR n", "INCR n", "GET n", "EXEC", "GET n"), ["OK", "OK", "QUEUED", "QUEUED", "QUEUED", "1) (integer) 2 | 2) (integer) 3 | 3) \"3\"", '"3"']);
    eq("DISCARD throws the queue away", play(t, "MULTI", "SET n 100", "DISCARD", "GET n"), ["OK", "QUEUED", "OK", '"3"']);
    eq("EXEC without MULTI", one("EXEC"), "(error) ERR EXEC without MULTI");
    const s = new Redis();
    eq("XADD makes IDs from the clock", play(s, "XADD ev * type login", "XADD ev * type logout"), ['"0-0"', '"0-1"']);
    play(s, "wait 2");
    eq("a later second gives a later ID", play(s, "XADD ev * type click", "XLEN ev"), ['"2000-0"', "(integer) 3"]);
    eq("XRANGE prints nested replies like redis-cli", s.exec("XRANGE ev - +").lines.slice(0, 5).map((l) => l.text), ['1) 1) "0-0"', '   2) 1) "type"', '      2) "login"', '2) 1) "0-1"', '   2) 1) "type"']);
    eq("an ID that goes backwards is refused", one("XADD ev 0-0 a b", ["XADD ev * a b"]).startsWith("(error) ERR The ID specified in XADD"), true);
}

// ---------- the output ----------
eq("long arrays are numbered with aligned columns", format({ t: "arr", items: Array.from({ length: 10 }, (_, i) => ({ t: "int" as const, n: i })) }).slice(0, 2), [" 1) (integer) 0", " 2) (integer) 1"]);
eq("each command shows its cost", new Redis().exec("GET a").lines.map((l) => l.text), ["(nil)", "⏱ O(1)"]);
eq("KEYS warns about its cost", /Avoid it/.test(new Redis().exec("KEYS *").lines.at(-1)!.text), true);

// ---------- the same operations as JavaScript, on random commands ----------
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
for (let seed = 1; seed <= 40; seed++) {
    const rnd = seeded(seed);
    const pick = (n: number) => Math.floor(rnd() * n);
    const r = new Redis();
    const list: string[] = [];
    const set = new Set<string>();
    const z = new Map<string, number>();
    for (let i = 0; i < 80; i++) {
        const x = rnd();
        const v = `v${pick(12)}`;
        if (x < 0.15) {
            r.exec(`LPUSH L ${v}`);
            list.unshift(v);
        } else if (x < 0.3) {
            r.exec(`RPUSH L ${v}`);
            list.push(v);
        } else if (x < 0.4) {
            r.exec("LPOP L");
            list.shift();
        } else if (x < 0.5) {
            r.exec("RPOP L");
            list.pop();
        } else if (x < 0.6) {
            r.exec(`SADD S ${v}`);
            set.add(v);
        } else if (x < 0.68) {
            r.exec(`SREM S ${v}`);
            set.delete(v);
        } else if (x < 0.9) {
            const sc = pick(50) - 10;
            r.exec(`ZADD Z ${sc} ${v}`);
            z.set(v, sc);
        } else {
            r.exec(`ZREM Z ${v}`);
            z.delete(v);
        }
    }
    if (JSON.stringify(r.list("L")) !== JSON.stringify(list)) fail("list vs array", `seed ${seed}`);
    if (JSON.stringify(r.members("S")) !== JSON.stringify([...set].sort())) fail("set vs Set", `seed ${seed}`);
    const want = [...z].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
    if (JSON.stringify(r.zset("Z")) !== JSON.stringify(want)) fail("zset vs sorted array", `seed ${seed}`);
    for (const [m] of want) {
        const rank = r.run("ZRANK", ["Z", m]);
        if (rank.t !== "int" || rank.n !== want.findIndex(([x]) => x === m)) fail("zrank", `seed ${seed}`);
    }
}

// ---------- the missions ----------
eq("worlds", WORLDS.length, 7);
eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
for (const w of WORLDS.keys()) if (missions.filter((m) => m.world === w).length < 3) fail("worlds", `world ${w} has fewer than 3 missions`);
for (const [i, m] of missions.entries()) {
    const where = `mission ${i + 1} ${m.id}`;
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) fail(where, "bad quiz");
    if (m.check(new Redis(m.setup))) fail(where, "the goal is already met at the start");
    const r = new Redis(m.setup);
    for (const cmd of m.solve) {
        const res = r.exec(cmd);
        if (!res.ok) fail(where, `solve step "${cmd}" failed: ${res.lines[0]?.text}`);
    }
    if (!m.check(r)) fail(where, "the solution does not meet the goal");
    const h = new Redis(m.setup).exec(m.hint);
    if (!h.ok) fail(where, `the hint "${m.hint}" is not a working command: ${h.lines[0]?.text}`);
    for (const q of m.quick) new Redis(m.setup).exec(q); // must not throw
}
// the hint and the shortcuts only use commands the lab knows
eq("cheat sheet", CHEAT.length >= 6, true);

for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${missions.length} missions in ${WORLDS.length} worlds; the simulator matches real Redis replies and 40 random runs against JavaScript`);
process.exit(failed ? 1 : 0);
