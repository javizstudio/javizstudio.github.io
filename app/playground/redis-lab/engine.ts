// Redis Lab: a small Redis you can type commands into. It follows the real Redis replies (as redis-cli shows them) for
// strings, keys and expiry, lists, hashes, sets, sorted sets, pub/sub, transactions and streams.
// Time is a virtual clock: type `wait 10` to let 10 seconds pass, so you can watch keys expire. No React here.

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };

/** What a command gives back */
export type Reply = { t: "ok" } | { t: "status"; s: string } | { t: "int"; n: number } | { t: "str"; s: string | null } | { t: "arr"; items: Reply[] } | { t: "err"; msg: string };

export type Entry =
    | { type: "string"; v: string; exp?: number }
    | { type: "list"; v: string[]; exp?: number }
    | { type: "hash"; v: Map<string, string>; exp?: number }
    | { type: "set"; v: Set<string>; exp?: number }
    | { type: "zset"; v: Map<string, number>; exp?: number }
    | { type: "stream"; v: { id: string; fields: string[] }[]; exp?: number };

export type Done = { cmd: string; args: string[]; reply: Reply; at: number };

const ok: Reply = { t: "ok" };
const int = (n: number): Reply => ({ t: "int", n });
const str = (s: string | null): Reply => ({ t: "str", s });
const arr = (items: Reply[]): Reply => ({ t: "arr", items });
const err = (msg: string): Reply => ({ t: "err", msg });
const WRONGTYPE = err("WRONGTYPE Operation against a key holding the wrong kind of value");
const NOT_INT = err("ERR value is not an integer or out of range");
const SYNTAX = err("ERR syntax error");

/** How the cost of each command grows (from the Redis documentation) */
export const COMPLEXITY: Record<string, string> = {
    SET: "O(1)", GET: "O(1)", DEL: "O(N) for N keys (O(1) for one)", EXISTS: "O(1) per key", INCR: "O(1)", DECR: "O(1)", INCRBY: "O(1)", DECRBY: "O(1)", APPEND: "O(1)", STRLEN: "O(1)", MSET: "O(N) for N keys", MGET: "O(N) for N keys", SETEX: "O(1)", SETNX: "O(1)",
    EXPIRE: "O(1)", TTL: "O(1)", PERSIST: "O(1)", TYPE: "O(1)", KEYS: "O(N): looks at EVERY key. Avoid it on a big production database", DBSIZE: "O(1)", FLUSHALL: "O(N)", RENAME: "O(1)",
    LPUSH: "O(1) per value", RPUSH: "O(1) per value", LPOP: "O(1)", RPOP: "O(1)", LLEN: "O(1)", LRANGE: "O(S+N): the start offset plus the items returned", LINDEX: "O(N): walks to the position", LTRIM: "O(N) for the items removed",
    HSET: "O(1) per field", HGET: "O(1)", HGETALL: "O(N) for N fields", HDEL: "O(1) per field", HINCRBY: "O(1)", HLEN: "O(1)", HEXISTS: "O(1)", HKEYS: "O(N)",
    SADD: "O(1) per member", SREM: "O(1) per member", SMEMBERS: "O(N)", SISMEMBER: "O(1)", SCARD: "O(1)", SINTER: "O(N·M) worst case", SUNION: "O(N) for all members", SDIFF: "O(N) for all members",
    ZADD: "O(log N) per member", ZREM: "O(log N) per member", ZSCORE: "O(1)", ZINCRBY: "O(log N)", ZCARD: "O(1)", ZRANK: "O(log N)", ZREVRANK: "O(log N)", ZRANGE: "O(log N + M) for M items returned", ZREVRANGE: "O(log N + M)", ZRANGEBYSCORE: "O(log N + M)",
    SUBSCRIBE: "O(1) per channel", PUBLISH: "O(N + M): N subscribers and M patterns", MULTI: "O(1)", EXEC: "the sum of the queued commands", DISCARD: "O(1)", XADD: "O(1)", XLEN: "O(1)", XRANGE: "O(N) for N items returned",
};

/** Does a glob pattern (* ? [abc]) match? */
export function glob(pattern: string, s: string): boolean {
    let re = "^";
    for (let i = 0; i < pattern.length; i++) {
        const c = pattern[i];
        if (c === "*") re += ".*";
        else if (c === "?") re += ".";
        else if (c === "[") {
            const end = pattern.indexOf("]", i);
            if (end < 0) re += "\\[";
            else {
                re += `[${pattern.slice(i + 1, end).replace(/\\/g, "\\\\")}]`;
                i = end;
            }
        } else re += c.replace(/[.+^${}()|\\]/g, "\\$&");
    }
    return new RegExp(`${re}$`, "s").test(s);
}

const isInt = (s: string) => /^-?\d+$/.test(s);
const num = (s: string): number | null => (s === "+inf" || s === "inf" ? Infinity : s === "-inf" ? -Infinity : /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) ? Number(s) : null);
/** Scores are shown the way Redis shows them: 100 not 100.0 */
export const fmtScore = (n: number) => (n === Infinity ? "inf" : n === -Infinity ? "-inf" : String(n));

/** Split a command line into words. Quotes keep spaces together: SET greeting "hello world" */
export function tokenize(line: string): string[] {
    const out: string[] = [];
    const re = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(\S+)/g;
    for (let m = re.exec(line); m; m = re.exec(line)) out.push((m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, "$1"));
    return out;
}

/** How a reply is printed, like redis-cli */
export function format(r: Reply, indent = ""): string[] {
    switch (r.t) {
        case "ok":
            return ["OK"];
        case "status":
            return [r.s];
        case "int":
            return [`(integer) ${r.n}`];
        case "str":
            return [r.s === null ? "(nil)" : JSON.stringify(r.s)];
        case "err":
            return [`(error) ${r.msg}`];
        case "arr": {
            if (!r.items.length) return ["(empty array)"];
            const width = String(r.items.length).length;
            return r.items.flatMap((it, i) => {
                const label = `${String(i + 1).padStart(width)}) `;
                const sub = format(it, indent + " ".repeat(label.length));
                return sub.map((l, k) => (k === 0 ? label + l : " ".repeat(label.length) + l));
            });
        }
    }
}

export type RedisSetup = { keys?: Record<string, Entry>; subscribers?: Record<string, string[]> };

export class Redis {
    db = new Map<string, Entry>();
    /** the virtual clock, in seconds */
    now = 0;
    version = 0;
    history: Done[] = [];
    /** channel -> who is listening */
    subscribers: Record<string, string[]> = {};
    messages: { channel: string; text: string; to: string[] }[] = [];
    /** the command that ran last, with its cost */
    lastCost: { cmd: string; cost: string } | null = null;
    private queued: string[][] | null = null;
    private expiredNote: string[] = [];

    constructor(setup: RedisSetup = {}) {
        for (const [k, e] of Object.entries(setup.keys ?? {})) this.db.set(k, structuredCloneEntry(e));
        this.subscribers = Object.fromEntries(Object.entries(setup.subscribers ?? {}).map(([c, s]) => [c, [...s]]));
    }

    // ---------- reading state (for the tests and the screen) ----------
    private purge() {
        for (const [k, e] of this.db) {
            if (e.exp !== undefined && e.exp <= this.now) {
                this.db.delete(k);
                this.expiredNote.push(k);
            }
        }
    }
    get(key: string): Entry | undefined {
        this.purge();
        return this.db.get(key);
    }
    keys(): string[] {
        this.purge();
        return [...this.db.keys()].sort();
    }
    ttlOf(key: string): number {
        const e = this.get(key);
        return e === undefined ? -2 : e.exp === undefined ? -1 : e.exp - this.now;
    }
    string(key: string): string | undefined {
        const e = this.get(key);
        return e?.type === "string" ? e.v : undefined;
    }
    list(key: string): string[] {
        const e = this.get(key);
        return e?.type === "list" ? [...e.v] : [];
    }
    hash(key: string): Record<string, string> {
        const e = this.get(key);
        return e?.type === "hash" ? Object.fromEntries(e.v) : {};
    }
    members(key: string): string[] {
        const e = this.get(key);
        return e?.type === "set" ? [...e.v].sort() : [];
    }
    zset(key: string): [string, number][] {
        const e = this.get(key);
        return e?.type === "zset" ? sortedZ(e.v) : [];
    }
    last(cmd: string): Done | undefined {
        return [...this.history].reverse().find((h) => h.cmd === cmd);
    }
    all(cmd: string): Done[] {
        return this.history.filter((h) => h.cmd === cmd);
    }
    /** how many commands ran, ignoring the clock */
    get count() {
        return this.history.length;
    }

    // ---------- running commands ----------
    exec(line: string, opts: { sandbox?: boolean } = {}): { ok: boolean; lines: Line[] } {
        void opts;
        const words = tokenize(line);
        if (!words.length) return { ok: true, lines: [] };
        const cmd = words[0].toUpperCase();
        const args = words.slice(1);
        this.expiredNote = [];
        if (cmd === "WAIT" || cmd === "SLEEP") {
            const n = Number(args[0]);
            if (!Number.isInteger(n) || n < 0 || n > 100000) return { ok: false, lines: [{ kind: "err", text: "Usage: wait <seconds>   (lets the clock run, so keys can expire)" }] };
            this.now += n;
            this.purge();
            this.version++;
            const gone = this.expiredNote;
            this.history.push({ cmd: "WAIT", args, reply: int(n), at: this.now });
            return { ok: true, lines: [{ kind: "info", text: `⏳ ${n} second${n === 1 ? "" : "s"} pass. The clock is now at ${this.now}s.${gone.length ? ` Expired and removed: ${gone.join(", ")}.` : ""}` }] };
        }
        if (cmd === "TIME") return { ok: true, lines: [{ kind: "out", text: `The clock says ${this.now} seconds.` }] };
        this.purge();
        let reply: Reply;
        if (this.queued && !["EXEC", "DISCARD", "MULTI"].includes(cmd)) {
            if (!(cmd in RUN)) reply = err(`ERR unknown command '${args.length ? words[0] : words[0]}'`);
            else {
                this.queued.push(words);
                reply = { t: "status", s: "QUEUED" };
            }
        } else reply = this.run(cmd, args);
        this.history.push({ cmd, args, reply, at: this.now });
        this.version++;
        const cost = COMPLEXITY[cmd];
        this.lastCost = cost ? { cmd, cost } : null;
        const gone = this.expiredNote.length ? [{ kind: "info" as const, text: `🕓 Expired and removed: ${this.expiredNote.join(", ")}` }] : [];
        return {
            ok: reply.t !== "err",
            lines: [...format(reply).map((text) => ({ kind: reply.t === "err" ? ("err" as const) : ("out" as const), text })), ...(cost && reply.t !== "err" ? [{ kind: "info" as const, text: `⏱ ${cost}` }] : []), ...gone],
        };
    }

    /** Run one command and give back its reply */
    run(cmd: string, args: string[]): Reply {
        const f = RUN[cmd];
        if (!f) return err(`ERR unknown command '${cmd.toLowerCase()}', with args beginning with: ${args.slice(0, 3).map((a) => `'${a}'`).join(" ")}`);
        const [min, max] = ARITY[cmd] ?? [0, 99];
        if (args.length < min || args.length > max) return err(`ERR wrong number of arguments for '${cmd.toLowerCase()}' command`);
        return f(this, args);
    }

    /** Take (and clear) the commands queued by MULTI */
    takeQueue() {
        const q = this.queued;
        this.queued = null;
        return q;
    }
    startQueue() {
        this.queued = [];
    }
    get inMulti() {
        return this.queued !== null;
    }
    set(key: string, e: Entry) {
        this.db.set(key, e);
    }
    del(key: string) {
        return this.db.delete(key);
    }
}

function structuredCloneEntry(e: Entry): Entry {
    switch (e.type) {
        case "string":
            return { ...e };
        case "list":
            return { ...e, v: [...e.v] };
        case "hash":
            return { ...e, v: new Map(e.v) };
        case "set":
            return { ...e, v: new Set(e.v) };
        case "zset":
            return { ...e, v: new Map(e.v) };
        case "stream":
            return { ...e, v: e.v.map((x) => ({ id: x.id, fields: [...x.fields] })) };
    }
}

const sortedZ = (m: Map<string, number>): [string, number][] => [...m].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

// ---------- the commands ----------
type Fn = (r: Redis, a: string[]) => Reply;
/** [fewest, most] arguments */
const ARITY: Record<string, [number, number]> = {
    SET: [2, 6], GET: [1, 1], DEL: [1, 99], EXISTS: [1, 99], INCR: [1, 1], DECR: [1, 1], INCRBY: [2, 2], DECRBY: [2, 2], APPEND: [2, 2], STRLEN: [1, 1], MSET: [2, 99], MGET: [1, 99], SETEX: [3, 3], SETNX: [2, 2],
    EXPIRE: [2, 2], TTL: [1, 1], PERSIST: [1, 1], TYPE: [1, 1], KEYS: [1, 1], DBSIZE: [0, 0], FLUSHALL: [0, 0], RENAME: [2, 2],
    LPUSH: [2, 99], RPUSH: [2, 99], LPOP: [1, 1], RPOP: [1, 1], LLEN: [1, 1], LRANGE: [3, 3], LINDEX: [2, 2], LTRIM: [3, 3],
    HSET: [3, 99], HGET: [2, 2], HGETALL: [1, 1], HDEL: [2, 99], HINCRBY: [3, 3], HLEN: [1, 1], HEXISTS: [2, 2], HKEYS: [1, 1],
    SADD: [2, 99], SREM: [2, 99], SMEMBERS: [1, 1], SISMEMBER: [2, 2], SCARD: [1, 1], SINTER: [1, 99], SUNION: [1, 99], SDIFF: [1, 99],
    ZADD: [3, 99], ZREM: [2, 99], ZSCORE: [2, 2], ZINCRBY: [3, 3], ZCARD: [1, 1], ZRANK: [2, 2], ZREVRANK: [2, 2], ZRANGE: [3, 4], ZREVRANGE: [3, 4], ZRANGEBYSCORE: [3, 4],
    SUBSCRIBE: [1, 99], PUBLISH: [2, 2], MULTI: [0, 0], EXEC: [0, 0], DISCARD: [0, 0], XADD: [4, 99], XLEN: [1, 1], XRANGE: [3, 3],
};

/** get a typed value or a WRONGTYPE error */
function typed<T extends Entry["type"]>(r: Redis, key: string, type: T): Extract<Entry, { type: T }> | undefined | "wrong" {
    const e = r.get(key);
    if (e === undefined) return undefined;
    return e.type === type ? (e as Extract<Entry, { type: T }>) : "wrong";
}

/** resolve LRANGE-style indexes (negative counts from the end) */
function range(len: number, a: string, b: string): [number, number] | "bad" | null {
    if (!isInt(a) || !isInt(b)) return "bad";
    let s = Number(a);
    let e = Number(b);
    if (s < 0) s = Math.max(0, len + s);
    if (e < 0) e = len + e;
    e = Math.min(e, len - 1);
    return s > e || s >= len ? null : [s, e];
}

const incrBy = (r: Redis, key: string, by: number): Reply => {
    const e = typed(r, key, "string");
    if (e === "wrong") return WRONGTYPE;
    const cur = e ? e.v : "0";
    if (!isInt(cur)) return NOT_INT;
    const n = Number(cur) + by;
    r.set(key, { type: "string", v: String(n), exp: e?.exp });
    return int(n);
};

const keep = (r: Redis, key: string, e: Entry) => {
    // a list, hash, set or sorted set with nothing left disappears
    const empty = (e.type === "list" && !e.v.length) || (e.type === "hash" && !e.v.size) || (e.type === "set" && !e.v.size) || (e.type === "zset" && !e.v.size);
    if (empty) r.del(key);
    else r.set(key, e);
};

const RUN: Record<string, Fn> = {
    // ----- strings -----
    SET: (r, a) => {
        const [key, value, ...opts] = a;
        let ex: number | undefined;
        let nx = false;
        let xx = false;
        for (let i = 0; i < opts.length; i++) {
            const o = opts[i].toUpperCase();
            if (o === "EX") {
                if (!isInt(opts[i + 1] ?? "")) return opts[i + 1] === undefined ? SYNTAX : NOT_INT;
                ex = Number(opts[++i]);
                if (ex <= 0) return err("ERR invalid expire time in 'set' command");
            } else if (o === "NX") nx = true;
            else if (o === "XX") xx = true;
            else return SYNTAX;
        }
        if (nx && xx) return SYNTAX;
        const exists = r.get(key) !== undefined;
        if ((nx && exists) || (xx && !exists)) return str(null);
        r.set(key, { type: "string", v: value, exp: ex === undefined ? undefined : r.now + ex });
        return ok;
    },
    SETEX: (r, a) => (isInt(a[1]) && Number(a[1]) > 0 ? (r.set(a[0], { type: "string", v: a[2], exp: r.now + Number(a[1]) }), ok) : err("ERR invalid expire time in 'setex' command")),
    SETNX: (r, a) => (r.get(a[0]) ? int(0) : (r.set(a[0], { type: "string", v: a[1] }), int(1))),
    GET: (r, a) => {
        const e = typed(r, a[0], "string");
        return e === "wrong" ? WRONGTYPE : str(e ? e.v : null);
    },
    DEL: (r, a) => int(a.filter((k) => (r.get(k) !== undefined ? r.del(k) : false)).length),
    EXISTS: (r, a) => int(a.filter((k) => r.get(k) !== undefined).length),
    INCR: (r, a) => incrBy(r, a[0], 1),
    DECR: (r, a) => incrBy(r, a[0], -1),
    INCRBY: (r, a) => (isInt(a[1]) ? incrBy(r, a[0], Number(a[1])) : NOT_INT),
    DECRBY: (r, a) => (isInt(a[1]) ? incrBy(r, a[0], -Number(a[1])) : NOT_INT),
    APPEND: (r, a) => {
        const e = typed(r, a[0], "string");
        if (e === "wrong") return WRONGTYPE;
        const v = (e?.v ?? "") + a[1];
        r.set(a[0], { type: "string", v, exp: e?.exp });
        return int(v.length);
    },
    STRLEN: (r, a) => {
        const e = typed(r, a[0], "string");
        return e === "wrong" ? WRONGTYPE : int(e ? e.v.length : 0);
    },
    MSET: (r, a) => {
        if (a.length % 2) return err("ERR wrong number of arguments for 'mset' command");
        for (let i = 0; i < a.length; i += 2) r.set(a[i], { type: "string", v: a[i + 1] });
        return ok;
    },
    MGET: (r, a) => arr(a.map((k) => str(r.get(k)?.type === "string" ? (r.get(k) as { v: string }).v : null))),

    // ----- keys -----
    EXPIRE: (r, a) => {
        if (!isInt(a[1])) return NOT_INT;
        const e = r.get(a[0]);
        if (!e) return int(0);
        if (Number(a[1]) <= 0) {
            r.del(a[0]);
            return int(1);
        }
        e.exp = r.now + Number(a[1]);
        return int(1);
    },
    TTL: (r, a) => int(r.ttlOf(a[0])),
    PERSIST: (r, a) => {
        const e = r.get(a[0]);
        if (!e || e.exp === undefined) return int(0);
        e.exp = undefined;
        return int(1);
    },
    TYPE: (r, a) => ({ t: "status", s: r.get(a[0])?.type ?? "none" }),
    KEYS: (r, a) => arr(r.keys().filter((k) => glob(a[0], k)).map(str)),
    DBSIZE: (r) => int(r.keys().length),
    FLUSHALL: (r) => {
        r.db.clear();
        return ok;
    },
    RENAME: (r, a) => {
        const e = r.get(a[0]);
        if (!e) return err("ERR no such key");
        r.del(a[0]);
        r.set(a[1], e);
        return ok;
    },

    // ----- lists -----
    LPUSH: (r, a) => push(r, a, true),
    RPUSH: (r, a) => push(r, a, false),
    LPOP: (r, a) => pop(r, a[0], true),
    RPOP: (r, a) => pop(r, a[0], false),
    LLEN: (r, a) => {
        const e = typed(r, a[0], "list");
        return e === "wrong" ? WRONGTYPE : int(e ? e.v.length : 0);
    },
    LRANGE: (r, a) => {
        const e = typed(r, a[0], "list");
        if (e === "wrong") return WRONGTYPE;
        const rg = range(e ? e.v.length : 0, a[1], a[2]);
        if (rg === "bad") return NOT_INT;
        return arr(e && rg ? e.v.slice(rg[0], rg[1] + 1).map(str) : []);
    },
    LINDEX: (r, a) => {
        const e = typed(r, a[0], "list");
        if (e === "wrong") return WRONGTYPE;
        if (!isInt(a[1])) return NOT_INT;
        const i = Number(a[1]) < 0 ? (e?.v.length ?? 0) + Number(a[1]) : Number(a[1]);
        return str(e?.v[i] ?? null);
    },
    LTRIM: (r, a) => {
        const e = typed(r, a[0], "list");
        if (e === "wrong") return WRONGTYPE;
        if (!e) return ok;
        const rg = range(e.v.length, a[1], a[2]);
        if (rg === "bad") return NOT_INT;
        e.v = rg ? e.v.slice(rg[0], rg[1] + 1) : [];
        keep(r, a[0], e);
        return ok;
    },

    // ----- hashes -----
    HSET: (r, a) => {
        if (a.length % 2 === 0) return err("ERR wrong number of arguments for 'hset' command");
        const e = typed(r, a[0], "hash");
        if (e === "wrong") return WRONGTYPE;
        const h = e ?? { type: "hash" as const, v: new Map<string, string>() };
        let added = 0;
        for (let i = 1; i < a.length; i += 2) {
            if (!h.v.has(a[i])) added++;
            h.v.set(a[i], a[i + 1]);
        }
        r.set(a[0], h);
        return int(added);
    },
    HGET: (r, a) => {
        const e = typed(r, a[0], "hash");
        return e === "wrong" ? WRONGTYPE : str(e?.v.get(a[1]) ?? null);
    },
    HGETALL: (r, a) => {
        const e = typed(r, a[0], "hash");
        return e === "wrong" ? WRONGTYPE : arr(e ? [...e.v].flatMap(([k, v]) => [str(k), str(v)]) : []);
    },
    HKEYS: (r, a) => {
        const e = typed(r, a[0], "hash");
        return e === "wrong" ? WRONGTYPE : arr(e ? [...e.v.keys()].map(str) : []);
    },
    HDEL: (r, a) => {
        const e = typed(r, a[0], "hash");
        if (e === "wrong") return WRONGTYPE;
        if (!e) return int(0);
        const n = a.slice(1).filter((f) => e.v.delete(f)).length;
        keep(r, a[0], e);
        return int(n);
    },
    HINCRBY: (r, a) => {
        const e = typed(r, a[0], "hash");
        if (e === "wrong") return WRONGTYPE;
        if (!isInt(a[2])) return NOT_INT;
        const h = e ?? { type: "hash" as const, v: new Map<string, string>() };
        const cur = h.v.get(a[1]) ?? "0";
        if (!isInt(cur)) return err("ERR hash value is not an integer");
        const n = Number(cur) + Number(a[2]);
        h.v.set(a[1], String(n));
        r.set(a[0], h);
        return int(n);
    },
    HLEN: (r, a) => {
        const e = typed(r, a[0], "hash");
        return e === "wrong" ? WRONGTYPE : int(e ? e.v.size : 0);
    },
    HEXISTS: (r, a) => {
        const e = typed(r, a[0], "hash");
        return e === "wrong" ? WRONGTYPE : int(e?.v.has(a[1]) ? 1 : 0);
    },

    // ----- sets -----
    SADD: (r, a) => {
        const e = typed(r, a[0], "set");
        if (e === "wrong") return WRONGTYPE;
        const s = e ?? { type: "set" as const, v: new Set<string>() };
        const before = s.v.size;
        a.slice(1).forEach((m) => s.v.add(m));
        r.set(a[0], s);
        return int(s.v.size - before);
    },
    SREM: (r, a) => {
        const e = typed(r, a[0], "set");
        if (e === "wrong") return WRONGTYPE;
        if (!e) return int(0);
        const n = a.slice(1).filter((m) => e.v.delete(m)).length;
        keep(r, a[0], e);
        return int(n);
    },
    SMEMBERS: (r, a) => {
        const e = typed(r, a[0], "set");
        return e === "wrong" ? WRONGTYPE : arr(e ? [...e.v].sort().map(str) : []);
    },
    SISMEMBER: (r, a) => {
        const e = typed(r, a[0], "set");
        return e === "wrong" ? WRONGTYPE : int(e?.v.has(a[1]) ? 1 : 0);
    },
    SCARD: (r, a) => {
        const e = typed(r, a[0], "set");
        return e === "wrong" ? WRONGTYPE : int(e ? e.v.size : 0);
    },
    SINTER: (r, a) => setOp(r, a, (sets) => [...sets[0]].filter((m) => sets.every((s) => s.has(m)))),
    SUNION: (r, a) => setOp(r, a, (sets) => [...new Set(sets.flatMap((s) => [...s]))]),
    SDIFF: (r, a) => setOp(r, a, (sets) => [...sets[0]].filter((m) => sets.slice(1).every((s) => !s.has(m)))),

    // ----- sorted sets -----
    ZADD: (r, a) => {
        if ((a.length - 1) % 2) return SYNTAX;
        const e = typed(r, a[0], "zset");
        if (e === "wrong") return WRONGTYPE;
        const z = e ?? { type: "zset" as const, v: new Map<string, number>() };
        for (let i = 1; i < a.length; i += 2) if (num(a[i]) === null) return err("ERR value is not a valid float");
        let added = 0;
        for (let i = 1; i < a.length; i += 2) {
            if (!z.v.has(a[i + 1])) added++;
            z.v.set(a[i + 1], num(a[i]) as number);
        }
        r.set(a[0], z);
        return int(added);
    },
    ZREM: (r, a) => {
        const e = typed(r, a[0], "zset");
        if (e === "wrong") return WRONGTYPE;
        if (!e) return int(0);
        const n = a.slice(1).filter((m) => e.v.delete(m)).length;
        keep(r, a[0], e);
        return int(n);
    },
    ZSCORE: (r, a) => {
        const e = typed(r, a[0], "zset");
        return e === "wrong" ? WRONGTYPE : str(e?.v.has(a[1]) ? fmtScore(e.v.get(a[1]) as number) : null);
    },
    ZINCRBY: (r, a) => {
        const e = typed(r, a[0], "zset");
        if (e === "wrong") return WRONGTYPE;
        const by = num(a[1]);
        if (by === null) return err("ERR value is not a valid float");
        const z = e ?? { type: "zset" as const, v: new Map<string, number>() };
        const n = (z.v.get(a[2]) ?? 0) + by;
        z.v.set(a[2], n);
        r.set(a[0], z);
        return str(fmtScore(n));
    },
    ZCARD: (r, a) => {
        const e = typed(r, a[0], "zset");
        return e === "wrong" ? WRONGTYPE : int(e ? e.v.size : 0);
    },
    ZRANK: (r, a) => zrank(r, a, false),
    ZREVRANK: (r, a) => zrank(r, a, true),
    ZRANGE: (r, a) => zrange(r, a, false),
    ZREVRANGE: (r, a) => zrange(r, a, true),
    ZRANGEBYSCORE: (r, a) => {
        const e = typed(r, a[0], "zset");
        if (e === "wrong") return WRONGTYPE;
        const bound = (s: string): [number, boolean] | null => {
            const ex = s.startsWith("(");
            const n = num(ex ? s.slice(1) : s);
            return n === null ? null : [n, ex];
        };
        const lo = bound(a[1]);
        const hi = bound(a[2]);
        if (!lo || !hi) return err("ERR min or max is not a float");
        const withScores = a[3]?.toUpperCase() === "WITHSCORES";
        if (a[3] && !withScores) return SYNTAX;
        const items = e ? sortedZ(e.v).filter(([, s]) => (lo[1] ? s > lo[0] : s >= lo[0]) && (hi[1] ? s < hi[0] : s <= hi[0])) : [];
        return arr(items.flatMap(([m, s]) => (withScores ? [str(m), str(fmtScore(s))] : [str(m)])));
    },

    // ----- pub/sub -----
    SUBSCRIBE: (r, a) => {
        for (const ch of a) {
            r.subscribers[ch] ??= [];
            if (!r.subscribers[ch].includes("you")) r.subscribers[ch].push("you");
        }
        const ch = a[a.length - 1];
        return arr([str("subscribe"), str(ch), int(Object.values(r.subscribers).filter((s) => s.includes("you")).length)]);
    },
    PUBLISH: (r, a) => {
        const to = r.subscribers[a[0]] ?? [];
        r.messages.push({ channel: a[0], text: a[1], to: [...to] });
        return int(to.length);
    },

    // ----- transactions -----
    MULTI: (r) => (r.inMulti ? err("ERR MULTI calls can not be nested") : (r.startQueue(), ok)),
    DISCARD: (r) => (r.inMulti ? (r.takeQueue(), ok) : err("ERR DISCARD without MULTI")),
    EXEC: (r) => {
        const q = r.takeQueue();
        if (!q) return err("ERR EXEC without MULTI");
        return arr(q.map((w) => r.run(w[0].toUpperCase(), w.slice(1))));
    },

    // ----- streams -----
    XADD: (r, a) => {
        const e = typed(r, a[0], "stream");
        if (e === "wrong") return WRONGTYPE;
        const fields = a.slice(2);
        if (!fields.length || fields.length % 2) return err("ERR wrong number of arguments for 'xadd' command");
        const s = e ?? { type: "stream" as const, v: [] };
        const lastId = s.v[s.v.length - 1]?.id;
        let id: string;
        if (a[1] === "*") {
            const ms = r.now * 1000;
            const [lms, lseq] = lastId ? lastId.split("-").map(Number) : [-1, 0];
            id = lms === ms ? `${ms}-${lseq + 1}` : `${ms}-0`;
        } else if (/^\d+-\d+$/.test(a[1])) {
            id = a[1];
            if (lastId) {
                const [ams, aseq] = id.split("-").map(Number);
                const [bms, bseq] = lastId.split("-").map(Number);
                if (ams < bms || (ams === bms && aseq <= bseq)) return err("ERR The ID specified in XADD is equal or smaller than the target stream top item");
            }
        } else return err("ERR Invalid stream ID specified as stream command argument");
        s.v.push({ id, fields });
        r.set(a[0], s);
        return str(id);
    },
    XLEN: (r, a) => {
        const e = typed(r, a[0], "stream");
        return e === "wrong" ? WRONGTYPE : int(e ? e.v.length : 0);
    },
    XRANGE: (r, a) => {
        const e = typed(r, a[0], "stream");
        if (e === "wrong") return WRONGTYPE;
        const cmp = (x: string, y: string) => {
            const [a1, a2] = x.split("-").map(Number);
            const [b1, b2] = y.split("-").map(Number);
            return a1 - b1 || (a2 || 0) - (b2 || 0);
        };
        const items = (e?.v ?? []).filter((x) => (a[1] === "-" || cmp(x.id, a[1]) >= 0) && (a[2] === "+" || cmp(x.id, a[2]) <= 0));
        return arr(items.map((x) => arr([str(x.id), arr(x.fields.map(str))])));
    },
};

function push(r: Redis, a: string[], left: boolean): Reply {
    const e = typed(r, a[0], "list");
    if (e === "wrong") return WRONGTYPE;
    const l = e ?? { type: "list" as const, v: [] as string[] };
    for (const v of a.slice(1)) {
        if (left) l.v.unshift(v);
        else l.v.push(v);
    }
    r.set(a[0], l);
    return int(l.v.length);
}
function pop(r: Redis, key: string, left: boolean): Reply {
    const e = typed(r, key, "list");
    if (e === "wrong") return WRONGTYPE;
    if (!e) return str(null);
    const v = left ? e.v.shift() : e.v.pop();
    keep(r, key, e);
    return str(v ?? null);
}
function setOp(r: Redis, keys: string[], f: (sets: Set<string>[]) => string[]): Reply {
    const sets: Set<string>[] = [];
    for (const k of keys) {
        const e = typed(r, k, "set");
        if (e === "wrong") return WRONGTYPE;
        sets.push(e ? e.v : new Set());
    }
    return arr(f(sets).sort().map(str));
}
function zrank(r: Redis, a: string[], rev: boolean): Reply {
    const e = typed(r, a[0], "zset");
    if (e === "wrong") return WRONGTYPE;
    if (!e || !e.v.has(a[1])) return str(null);
    const order = sortedZ(e.v).map(([m]) => m);
    if (rev) order.reverse();
    return int(order.indexOf(a[1]));
}
function zrange(r: Redis, a: string[], rev: boolean): Reply {
    const e = typed(r, a[0], "zset");
    if (e === "wrong") return WRONGTYPE;
    const withScores = a[3]?.toUpperCase() === "WITHSCORES";
    if (a[3] && !withScores) return SYNTAX;
    const all = e ? sortedZ(e.v) : [];
    if (rev) all.reverse();
    const rg = range(all.length, a[1], a[2]);
    if (rg === "bad") return NOT_INT;
    const part = rg ? all.slice(rg[0], rg[1] + 1) : [];
    return arr(part.flatMap(([m, s]) => (withScores ? [str(m), str(fmtScore(s))] : [str(m)])));
}

/** the commands this lab knows, for Tab completion and help */
export const COMMANDS = [...Object.keys(RUN), "WAIT"].sort();
