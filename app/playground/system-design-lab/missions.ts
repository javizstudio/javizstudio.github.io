// System Design Lab missions: 7 worlds. Every mission has a starting design, a stored working design, goals checked on the
// simulated metrics, a hint, what was learned and a 3-option quiz. Capstones add a back-of-the-envelope estimate and interview questions.

import type { SimMission } from "../components/sim";
import { mk, change, type NodeSpec } from "./build";
import type { Settings } from "./config";
import { bandwidthMbps, qpsFromPerMonth, storageGbPerYear, type Clarify, type Estimate } from "./estimate";
import type { Design, Scenario } from "./graph";
import type { Report } from "./engine";

export const WORLDS = [
    { icon: "🧱", title: "Basics", summary: "One server, a load balancer, a second server, servers that keep no state, and a database." },
    { icon: "🗄", title: "Databases", summary: "Read replicas for read-heavy load, replication lag, connection limits, and when writes need a bigger box." },
    { icon: "⚡", title: "Caching", summary: "Cache-aside, hit rate against size, hot keys, stale data and the cache stampede." },
    { icon: "📨", title: "Async and queues", summary: "Smooth a spike with a queue, idempotent workers, retries with backoff, dead letter queues." },
    { icon: "🧩", title: "Scaling data", summary: "Sharding, choosing a shard key, hot shards, consistent hashing, and not sharding too early." },
    { icon: "🛡", title: "Reliability", summary: "Redundancy and nines, failover, multi-region, rate limiting, circuit breakers, graceful degradation." },
    { icon: "🏗", title: "Classic designs", summary: "URL shortener, rate limiter service, chat, news feed, video streaming and a web crawler, with estimates and an interview mode." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Intern" },
    { from: 4, icon: "🖥", title: "Backend Dev" },
    { from: 13, icon: "⚡", title: "Cache Wizard" },
    { from: 21, icon: "🧩", title: "Data Architect" },
    { from: 27, icon: "🛡", title: "Reliability Engineer" },
    { from: 33, icon: "🏗", title: "Staff Engineer" },
] as const;
export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "System Designer" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Goal = { text: string; scn?: Scenario; test: (r: Report) => boolean };
export type Mission = SimMission & {
    hint: string;
    start: Design;
    solution: Design;
    goals: Goal[];
    /** monthly dollars; at or below this (and without the hint) earns the cost star */
    parCost: number;
    wrong: { name: string; design: Design }[];
    capstone?: boolean;
    estimate?: Estimate;
    clarify?: Clarify[];
    /** shown in the interview prompt */
    prompt?: string;
};

// ---------- tiny helpers ----------
const col = (c: number) => 20 + 160 * c;
const row = (r: number) => 30 + 105 * r;
const at = (c: number, r: number): [number, number] => [col(c), row(r)];
const cl = (rps: number, s: Settings = {}): NodeSpec => ["client", "client", ...at(0, 2), { rps, ...s }];
const N = (id: string, kind: NodeSpec[1], c: number, r: number, s: Settings = {}): NodeSpec => [id, kind, ...at(c, r), s];

const fin = Number.isFinite;
const g = (text: string, test: (r: Report) => boolean, scn?: Scenario): Goal => ({ text, test, scn });
const healthy = (ms: number, scn?: Scenario) => g(`Under 1% errors, and p99 latency under ${ms} ms`, (r) => r.errorRate < 0.01 && fin(r.p99Ms) && r.p99Ms < ms, scn);
const quiz = (question: string, right: string, w1: string, w2: string, at: number): SimMission["quiz"] => {
    const options = [w1, w2];
    options.splice(at % 3, 0, right);
    return { question, options, answer: at % 3 };
};
const cacheStore = (sizeK: number, s: Settings = {}) => ({ sizeK, ...s });

const base = (rps: number, s: Settings = {}) => cl(rps, { keys: 100000, ...s });
/** client > lb > app > (stores) in one line, the usual start */
const web = (rps: number, apps: number, cs: Settings = {}, as: Settings = {}): Design =>
    mk([base(rps, cs), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: apps, ...as })], [["client", "lb"], ["lb", "app"]]);

export const missions: Mission[] = [];
const add = (m: Omit<Mission, "world"> & { world: number }) => missions.push(m as Mission);

// =============== World 1: Basics ===============
{
    const start = mk([cl(500, { readPct: 90, dist: "uniform" })], []);
    const solution = mk([cl(500, { dist: "uniform" }), N("app", "app", 2, 2)], [["client", "app"]]);
    add({
        id: "one-server", world: 0, icon: "🖥", title: "Your first server",
        story: "Your side project is live and 500 people per second want it. The client on the board is that traffic. It has nowhere to go yet.",
        goal: "Add an app server and draw an arrow from the client to it.",
        hint: "Add an App server from the palette, then drag from the little dot on the client's right side onto the app server.",
        learned: "A request needs a path. One app server can handle a few hundred requests per second, and every component has a capacity.",
        quiz: quiz("What happens to requests when a server is asked for more than its capacity?", "Latency climbs fast, then requests are dropped or time out", "It simply runs a little slower, forever", "The extra requests wait in a queue with no limit", 0),
        start, solution, parCost: 80,
        goals: [healthy(300)],
        wrong: [{ name: "app server with no arrow from the client", design: mk([cl(500, { dist: "uniform" }), N("app", "app", 2, 2)], []) }],
    });
}
{
    const start = mk([cl(1800, { dist: "uniform" }), N("app", "app", 2, 2)], [["client", "app"]]);
    const solution = web(1800, 3, { dist: "uniform" });
    add({
        id: "load-balancer", world: 0, icon: "⚖", title: "One server is not enough",
        story: "A news site shares your link. Traffic jumps to 1,800 requests per second. One app server cannot keep up.",
        goal: "Keep errors under 1% and p99 under 250 ms. Servers need a load balancer in front to share the work.",
        hint: "Put a load balancer between the client and the app server, and give the app server 3 instances. More instances without a balancer do nothing.",
        learned: "Horizontal scaling: add servers and put a load balancer in front. Aim to run servers at about 70% busy, so there is room for bumps.",
        quiz: quiz("Why not run every server at 95% busy to save money?", "Wait times grow very fast near full load, so latency and timeouts get bad", "Servers wear out faster when they are busy", "Load balancers refuse to send traffic to busy servers", 1),
        start, solution, parCost: 300,
        goals: [healthy(250), g("No server above 85% busy", (r) => r.maxUtil < 0.85)],
        wrong: [
            { name: "3 app instances but no load balancer", design: mk([cl(1800, { dist: "uniform" }), N("app", "app", 2, 2, { instances: 3 })], [["client", "app"]]) },
            { name: "load balancer with only 2 instances", design: web(1800, 2, { dist: "uniform" }) },
        ],
    });
}
{
    const start = web(1800, 3, { dist: "uniform" }, { sessions: "memory" });
    const solution = mk([base(1800, { dist: "uniform" }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 3, sessions: "shared" }), N("kv", "kv", 3, 2, { nodes: 3 })], [["client", "lb"], ["lb", "app"], ["app", "kv"]]);
    add({
        id: "stateless", world: 0, icon: "🪪", title: "Keep servers stateless",
        story: "Users complain they get logged out at random. Each server keeps login sessions in its own memory, and the load balancer sends a user to a different server each time.",
        goal: "No user gets logged out because of which server they hit, and sessions live in a shared store.",
        hint: "Set 'Where sessions live' to shared on the app server, and connect the app server to a key-value store to hold them.",
        learned: "Stateless servers keep no user data in memory. Put sessions in a shared store (or in a signed token), and any server can answer any request.",
        quiz: quiz("What is the main benefit of stateless app servers?", "Any server can handle any request, so you can add, remove or lose servers freely", "They use less memory per request", "They never need a database", 2),
        start, solution, parCost: 700,
        goals: [g("Sessions are shared, so no user is logged out", (r) => r.sessionLoss === 0 && r.sessionStore), healthy(250)],
        wrong: [
            { name: "sticky sessions only (still keeps state on one server)", design: change(start, { set: { lb: { sticky: true } } }) },
            { name: "shared sessions but no store connected", design: change(start, { set: { app: { sessions: "shared" } } }) },
        ],
    });
}
{
    const start = web(1800, 3, { dist: "uniform", readPct: 80 });
    const solution = change(start, { add: [N("db", "db", 3, 2)], edges: [["app", "db"]] });
    add({
        id: "add-database", world: 0, icon: "🗄", title: "Remember things",
        story: "Users post comments, but the servers forget them. The app has no database, so writes are not saved anywhere.",
        goal: "Make sure writes are stored, with under 1% errors and p99 under 250 ms.",
        hint: "Add a SQL database and draw an arrow from the app server to it.",
        learned: "State belongs in a database. A write costs the database more than a read, so the read/write mix matters.",
        quiz: quiz("Why does the game count a database write as 4 reads?", "A write must be logged, indexed and made durable, so it costs more work than a read", "Writes are always slower on the network", "Databases charge more for writes", 0),
        start, solution, parCost: 450,
        goals: [g("Every write is stored", (r) => r.persisted), healthy(250)],
        wrong: [{ name: "database added but not connected", design: change(start, { add: [N("db", "db", 3, 2)] }) }],
    });
}

// =============== World 2: Databases ===============
{
    const mkDb = (reps: number, tier = 1) =>
        mk([base(5000, { readPct: 95 }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 8 }), N("db", "db", 3, 2, { tier }), ...Array.from({ length: reps }, (_, i) => N(`r${i + 1}`, "replica", 4, i + 1))], [["client", "lb"], ["lb", "app"], ["app", "db"], ...Array.from({ length: reps }, (_, i): [string, string] => ["db", `r${i + 1}`])]);
    add({
        id: "read-replicas", world: 1, icon: "📑", title: "Read-heavy traffic",
        story: "The shop is busy: 5,000 requests per second, 95% of them reads. The single database is at its limit.",
        goal: "Under 1% errors, p99 under 150 ms and no component above 90% busy. Reads can be served by copies.",
        hint: "Add 2 read replicas and draw arrows from the SQL primary to each. The app server then sends reads to the replicas.",
        learned: "Read replicas spread reads over copies of the data. The primary keeps the writes. Replicas also have to apply every write, so they do not help write-heavy load.",
        quiz: quiz("A read replica helps when the load is mostly...", "reads, because copies can answer them", "writes, because they split the writes", "the same keys, because they cache them", 1),
        start: mkDb(0), solution: mkDb(2), parCost: 1200,
        goals: [healthy(150), g("No component above 90% busy", (r) => r.maxUtil < 0.9)],
        wrong: [{ name: "only one replica (still too busy)", design: mkDb(1) }, { name: "replicas drawn but not attached to the primary", design: change(mkDb(0), { add: [N("r1", "replica", 4, 1), N("r2", "replica", 4, 3)], edges: [["app", "r1"], ["app", "r2"]] }) }],
    });
}
{
    const mkLag = (ryw: boolean, mode: string) =>
        mk([base(1500, { readPct: 85, rywPct: 20 }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 3, ryw }), N("db", "db", 3, 2), N("rep", "replica", 4, 3, { region: "B", mode })], [["client", "lb"], ["lb", "app"], ["app", "db"], ["db", "rep"]]);
    add({
        id: "replication-lag", world: 1, icon: "⏱", title: "Read your own writes",
        story: "Your replica sits in another region for safety. It is about 85 ms behind. A user saves a profile, reloads, and sees the old one. Support is getting tickets.",
        goal: "Fewer than 0.1% of reads should show a user their own old data.",
        hint: "Turn on 'Read your writes' on the app server. Reads right after a write then go to the primary. (A sync replica also works, but every write waits for the far region.)",
        learned: "Async replication means a replica can be behind. For read-your-writes, send a user's reads to the primary for a short time after they write.",
        quiz: quiz("Why is a stale read after your own write a problem even if replicas catch up in 100 ms?", "People reload right away, inside that window", "Replicas never catch up", "It breaks the database", 2),
        start: mkLag(false, "async"), solution: mkLag(true, "async"), parCost: 900,
        goals: [g("Under 0.1% of reads are stale right after a write", (r) => r.rywViolationRate < 0.001), healthy(400)],
        wrong: [{ name: "async replica, no read-your-writes", design: mkLag(false, "async") }],
    });
}
{
    const mkPool = (pool: number, tier = 1) => mk([base(3000, { readPct: 95 }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 6, poolSize: pool }), N("db", "db", 3, 2, { tier })], [["client", "lb"], ["lb", "app"], ["app", "db"]]);
    add({
        id: "connection-limits", world: 1, icon: "🔌", title: "Too many connections",
        story: "You scaled to 6 app servers. Errors started: 'too many connections'. Each server opens 50 connections to a database that accepts 200 in total.",
        goal: "No connection errors, and under 1% errors overall.",
        hint: "6 servers × 50 connections is 300. Lower the pool size per instance so the total stays under 200.",
        learned: "A database has a connection limit. Servers × pool size must stay under it. Use small pools, or a connection pooler between them.",
        quiz: quiz("You add more app servers and the database starts refusing connections. What is the likely cause?", "Total connections (servers × pool size) went over the database limit", "The load balancer is broken", "The app servers ran out of disk", 0),
        start: mkPool(50), solution: mkPool(10), parCost: 800,
        goals: [g("No connections refused", (r) => r.connRefusal === 0), healthy(250)],
        wrong: [{ name: "a bigger database, same big pools (300 > 400? no: 300 fits, so 12 servers would not)", design: mkPool(80, 2) }],
    });
}
{
    const mkW = (tier: number, reps: number, repTier = 1) =>
        mk([base(3500, { readPct: 60 }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 6 }), N("db", "db", 3, 2, { tier }), ...Array.from({ length: reps }, (_, i) => N(`r${i + 1}`, "replica", 4, i + 1, { tier: repTier }))], [["client", "lb"], ["lb", "app"], ["app", "db"], ...Array.from({ length: reps }, (_, i): [string, string] => ["db", `r${i + 1}`])]);
    add({
        id: "write-heavy", world: 1, icon: "✍", title: "Writes need a bigger box",
        story: "A logging feature makes 40% of your traffic writes. You add replicas like last time, but the database is still on fire.",
        goal: "Under 1% errors and p99 under 200 ms. Replicas do not make writes cheaper.",
        hint: "Give the primary a bigger machine size (scale up), and remove the replicas. They only add work.",
        learned: "Replicas copy every write, so they do not scale writes. Scale up the primary, batch writes, use a queue, or shard (coming soon).",
        quiz: quiz("Which helps a write-heavy database the most?", "A bigger primary, or splitting data across shards", "More read replicas", "A bigger cache", 1),
        start: mkW(1, 0), solution: mkW(2, 0), parCost: 1000,
        goals: [healthy(200), g("No component above 90% busy", (r) => r.maxUtil < 0.9)],
        wrong: [{ name: "three read replicas on a small primary", design: mkW(1, 3) }, { name: "bigger primary but small replicas that must apply every write", design: mkW(2, 2, 1) }],
    });
}

// =============== World 3: Caching ===============
const cachedDesign = (rps: number, size: number, cs: Settings = {}, cc: Settings = {}, apps = 8, extra: Settings = {}): Design =>
    mk([base(rps, { readPct: 90, ...cs }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: apps }), N("cache", "cache", 3, 1, cacheStore(size, cc)), N("db", "db", 3, 3, { ...extra })], [["client", "lb"], ["lb", "app"], ["app", "cache"], ["app", "db"]]);
{
    const start = mk([base(8000, { readPct: 90 }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 14 }), N("db", "db", 3, 2, { tier: 1 })], [["client", "lb"], ["lb", "app"], ["app", "db"]]);
    const solution = cachedDesign(8000, 60, {}, {}, 14);
    add({
        id: "cache-aside", world: 2, icon: "⚡", title: "Cache-aside",
        story: "8,000 requests per second, 90% reads, and a few products get most of the views. The database is drowning in repeat questions.",
        goal: "Under 1% errors, p99 under 120 ms, and a cache hit rate of at least 70%.",
        hint: "Add a cache. Connect the app server to it, and keep the arrow from the app server to the database for misses.",
        learned: "Cache-aside: the app asks the cache first, and on a miss reads the database and stores the answer. With popular keys, a small cache removes most of the load.",
        quiz: quiz("In cache-aside, who loads data into the cache?", "The application, after a miss", "The database, by itself", "The load balancer", 0),
        start, solution, parCost: 2000,
        goals: [healthy(120), g("Cache hit rate at least 70%", (r) => (r.cacheHit ?? 0) >= 0.7)],
        wrong: [{ name: "cache with only 1,000 items", design: cachedDesign(8000, 1, {}, {}, 14) }, { name: "cache next to the app but not connected", design: change(start, { add: [N("cache", "cache", 3, 1)] }) }],
    });
}
{
    const start = cachedDesign(6000, 1, { keys: 500000 }, { ttlSec: 3600 }, 10);
    const solution = cachedDesign(6000, 100, { keys: 500000 }, { ttlSec: 3600 }, 10);
    add({
        id: "cache-size", world: 2, icon: "📏", title: "How big should the cache be?",
        story: "You have 500,000 products. The cache holds only 1,000 of them, so most reads still reach the database. Memory costs money, though.",
        goal: "Hit rate of at least 70%, p99 under 120 ms, and a bill that stays reasonable (watch the cost).",
        hint: "Try a cache of about 100 thousand items. Watch the hit rate curve flatten: after the popular keys fit, more memory buys little.",
        learned: "Hit rate depends on cache size against how skewed the traffic is. The curve flattens quickly with Zipf traffic, so the biggest cache is rarely the best buy.",
        quiz: quiz("Doubling a cache that already holds the popular keys will usually...", "raise the hit rate only a little", "double the hit rate", "make it slower", 2),
        start, solution, parCost: 1600,
        goals: [g("Cache hit rate at least 70%", (r) => (r.cacheHit ?? 0) >= 0.7), healthy(120)],
        wrong: [{ name: "10,000 items (hot set does not fit)", design: cachedDesign(6000, 10, { keys: 500000 }, { ttlSec: 3600 }, 10) }],
    });
}
{
    const kvStart = mk([base(20000, { readPct: 95 }), N("lb", "lb", 1, 2, { instances: 2 }), N("app", "app", 2, 2, { instances: 32 }), N("kv", "kv", 3, 2, { nodes: 3 })], [["client", "lb"], ["lb", "app"], ["app", "kv"]]);
    const solution = change(kvStart, { add: [N("cache", "cache", 3, 0, { sizeK: 30 })], edges: [["app", "cache"]] });
    add({
        id: "hot-key", world: 2, icon: "🌟", title: "A celebrity key",
        story: "A famous person posts. Half of all reads suddenly ask for the same key. The key-value store spreads keys across nodes, but one key lives on one node.",
        goal: "While the hot key is happening, keep errors under 1% and no store node above 90% busy.",
        hint: "Put a cache in front of the store. The hot key will sit in the cache, and the one overloaded node stops seeing it.",
        learned: "Partitioning spreads many keys, not one key. A hot key needs a cache in front (or copies of the key). Test with a skewed workload.",
        quiz: quiz("Adding more nodes to the store will fix a single hot key.", "No: one key still lives on one node", "Yes: the key spreads over all nodes", "Yes: but only with sticky sessions", 1),
        start: kvStart, solution, parCost: 3200,
        goals: [g("With a hot key: under 1% errors, no node over 90% busy", (r) => r.errorRate < 0.01 && r.maxShardUtil < 0.9, { hotKey: 0.5 })],
        wrong: [{ name: "10 store nodes, no cache", design: change(kvStart, { set: { kv: { nodes: 10 } } }) }],
    });
}
{
    const mkS = (policy: string) => cachedDesign(3000, 60, { readPct: 80 }, { writePolicy: policy, ttlSec: 3600 }, 6);
    add({
        id: "ttl-stale", world: 2, icon: "🕰", title: "Stale data",
        story: "Prices change, but customers see old prices for up to an hour. The cache has a 1 hour TTL and never hears about writes.",
        goal: "Under 1% of reads are stale, and the cache still helps (hit rate at least 60%).",
        hint: "Change 'On writes' from ttl-only to invalidate (delete the cached copy when the data changes).",
        learned: "A TTL alone means stale data until it expires. Invalidate or update the cache on writes, and keep a TTL as a safety net.",
        quiz: quiz("'There are only two hard things in computer science: cache invalidation and naming things.' What makes invalidation hard?", "Many places hold copies, and a write must reach all of them in time", "Caches have no delete operation", "Nobody knows what to name the keys", 0),
        start: mkS("ttl-only"), solution: mkS("invalidate"), parCost: 1500,
        goals: [g("Stale reads under 1%", (r) => r.staleReadRate < 0.01), g("Cache hit rate at least 60%", (r) => (r.cacheHit ?? 0) >= 0.6), healthy(150)],
        wrong: [{ name: "keep ttl-only", design: mkS("ttl-only") }],
    });
}
{
    const mkC = (co: boolean) => cachedDesign(6000, 100, { readPct: 95 }, { coalesce: co }, 8);
    add({
        id: "stampede", world: 2, icon: "🐘", title: "Cache stampede",
        story: "A deploy restarts the cache. For a minute it is empty, every request misses, and the database gets all 6,000 requests per second at once.",
        goal: "While the cache is cold, keep errors under 1%.",
        hint: "Turn on request coalescing on the cache: one miss loads the value, the others wait for it.",
        learned: "A cold cache sends all traffic to the database. Coalesce duplicate misses, warm the cache before taking traffic, and add jitter to TTLs so keys do not expire together.",
        quiz: quiz("What is request coalescing?", "Many requests for the same missing key wait for one database read", "Merging two caches into one", "Compressing responses", 2),
        start: mkC(false), solution: mkC(true), parCost: 2000,
        goals: [g("While the cache is cold: under 1% errors", (r) => r.errorRate < 0.01, { coldCache: true }), healthy(150)],
        wrong: [{ name: "no coalescing", design: mkC(false) }],
    });
}

// =============== World 4: Async and queues ===============
const queued = (opts: { workers?: number; dlq?: boolean; idem?: boolean; queue?: boolean } = {}) => {
    const q = opts.queue !== false;
    return mk(
        [base(250, { readPct: 50, dist: "uniform" }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 4 }), N("db", "db", 4, 2), ...(q ? [N("q", "queue", 3, 3, { workers: opts.workers ?? 6, dlq: opts.dlq ?? true, idempotent: opts.idem ?? true })] : [])],
        [["client", "lb"], ["lb", "app"], ["app", "db"], ...(q ? ([["app", "q"], ["q", "db"]] as [string, string][]) : [])],
    );
}
{
    add({
        id: "queue-spike", world: 3, icon: "📨", title: "Smooth the spike",
        story: "A sale starts and traffic jumps ×10 for a minute. Half of it is writes, and the database cannot take them at that speed.",
        goal: "During the ×10 spike: under 1% errors, and the backlog is gone within 5 minutes after it ends.",
        hint: "Put a queue between the app server and the database for writes. The app answers right away, the workers feed the database at a steady speed.",
        learned: "A queue turns a spike into a backlog. The system stays up and catches up later. The workers must be faster than the normal rate, or the backlog never ends.",
        quiz: quiz("What must be true for a queue to help with a spike?", "Workers are faster than the normal arrival rate, so the backlog drains", "Workers are faster than the spike rate", "The queue is bigger than the database", 0),
        start: queued({ queue: false }), solution: queued({ workers: 6 }), parCost: 1000,
        goals: [g("During the ×10 spike: under 1% errors, backlog drained within 5 minutes", (r) => r.errorRate < 0.01 && !!r.queue && r.queue.drainSec <= 300, { spike: 10 })],
        wrong: [{ name: "queue with 1 worker (backlog never drains)", design: queued({ workers: 1 }) }, { name: "queue with 30 workers (db gets the whole spike)", design: queued({ workers: 30 }) }],
    });
}
{
    add({
        id: "idempotent", world: 3, icon: "🔁", title: "Do it once, even if told twice",
        story: "Queues deliver 'at least once'. About 2 messages in 100 are delivered twice, and some customers were charged twice.",
        goal: "No duplicate effects from redelivered messages.",
        hint: "Turn on 'Idempotent workers': they remember an id for each message, so a repeat does nothing.",
        learned: "At-least-once delivery means duplicates. Make handlers idempotent with a unique message id or a natural key, and processing twice equals once.",
        quiz: quiz("An operation is idempotent if...", "doing it twice has the same result as doing it once", "it never fails", "it runs in constant time", 1),
        start: queued({ idem: false }), solution: queued({ idem: true }), parCost: 1000,
        goals: [g("No duplicate effects", (r) => r.duplicatesPerSec === 0), healthy(250)],
        wrong: [{ name: "non-idempotent workers", design: queued({ idem: false }) }],
    });
}
{
    const mkR = (retries: number, backoff: boolean) =>
        mk([base(40, { readPct: 100, dist: "uniform" }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 3, retries, backoff, externalPct: 25, timeoutMs: 1000 }), N("pay", "external", 3, 2)], [["client", "lb"], ["lb", "app"], ["app", "pay"]]);
    add({
        id: "retry-storm", world: 3, icon: "🌪", title: "Retries with backoff",
        story: "The payment provider gets slow. Your app times out after 1 second and retries 3 times, right away. The slower they get, the more load you send them.",
        goal: "While the API is slow: the extra load from retries stays under ×1.6.",
        hint: "Turn on 'Backoff with jitter' and lower the retries to 1 or 2. Waiting longer between tries spreads the retries out.",
        learned: "Immediate retries multiply load on a service that is already struggling. Use exponential backoff with jitter, a retry limit, and ideally a retry budget.",
        quiz: quiz("A service starts failing and every client retries 3 times at once. The load on it becomes about...", "4 times the normal load", "the same load", "half the normal load", 2),
        start: mkR(3, false), solution: mkR(1, true), parCost: 400,
        goals: [g("While the API is slow: retry amplification under ×1.6", (r) => r.retryAmplification < 1.6, { slowExternal: 20 })],
        wrong: [{ name: "3 retries, no backoff", design: mkR(3, false) }, { name: "3 retries with backoff (still too many)", design: mkR(3, true) }],
    });
}
{
    add({
        id: "dlq", world: 3, icon: "☠", title: "The poison message",
        story: "One malformed message crashes its worker over and over. The queue keeps handing it out and the whole line behind it is stuck.",
        goal: "A message that keeps failing must not block the others.",
        hint: "Turn on the dead letter queue on the queue. After a few failures, a bad message is moved aside for a human to look at.",
        learned: "A dead letter queue holds messages that failed too many times. Alert on it, inspect it, replay after fixing the bug.",
        quiz: quiz("What does a dead letter queue do?", "Holds messages that keep failing so they do not block the rest", "Deletes old messages", "Makes messages arrive in order", 0),
        start: queued({ dlq: false }), solution: queued({ dlq: true }), parCost: 1000,
        goals: [g("A bad message does not block the queue", (r) => !r.poisonBlocked), healthy(250)],
        wrong: [{ name: "no dead letter queue", design: queued({ dlq: false }) }],
    });
}

// =============== World 5: Scaling data ===============
const sharded = (shards: number, key: string, o: { hashing?: string; cache?: boolean; apps?: number; rps?: number; dist?: string; readPct?: number; tier?: number; lb?: number } = {}) =>
    mk(
        [base(o.rps ?? 6000, { readPct: o.readPct ?? 50, dist: o.dist ?? "uniform" }), N("lb", "lb", 1, 2, { instances: o.lb ?? 1 }), N("app", "app", 2, 2, { instances: o.apps ?? 10 }), N("sh", "shard", 4, 2, { shards, key, hashing: o.hashing ?? "mod", tier: o.tier ?? 1 }), ...(o.cache ? [N("cache", "cache", 3, 0, { sizeK: 30, writePolicy: "invalidate" })] : [])],
        [["client", "lb"], ["lb", "app"], ["app", "sh"], ...(o.cache ? ([["app", "cache"]] as [string, string][]) : [])],
    );
{
    const start = mk([base(20000, { readPct: 50, dist: "uniform" }), N("lb", "lb", 1, 2, { instances: 2 }), N("app", "app", 2, 2, { instances: 36 }), N("db", "db", 4, 2, { tier: 4 })], [["client", "lb"], ["lb", "app"], ["app", "db"]]);
    add({
        id: "sharding", world: 4, icon: "🧩", title: "One database is not enough",
        story: "Writes are 50% of 20,000 requests per second. Even the biggest machine is at its limit, and you cannot buy a bigger one.",
        goal: "Under 1% errors, p99 under 150 ms, and no shard above 85% busy.",
        hint: "Replace the database with Sharded SQL, 12 shards, shard key user_id.",
        learned: "Sharding splits data by a key over many databases, so writes scale too. The price: queries across shards, and a bad key creates hot spots.",
        quiz: quiz("What does sharding give you that a read replica does not?", "More write capacity, because each shard takes its own share of writes", "Faster reads from a cache", "Automatic backups", 1),
        start, solution: sharded(12, "user_id", { rps: 20000, apps: 36, lb: 2 }), parCost: 4200,
        goals: [healthy(150), g("No shard above 85% busy", (r) => r.maxShardUtil < 0.85)],
        wrong: [{ name: "4 shards (not enough)", design: sharded(4, "user_id", { rps: 20000, apps: 36, lb: 2 }) }, { name: "tier 4 primary alone", design: start }],
    });
}
{
    add({
        id: "shard-key", world: 4, icon: "🔑", title: "Choose a shard key",
        story: "You sharded by country, which seemed natural. But 45% of your users live in one country, and that shard is on fire while the others nap.",
        goal: "The busiest shard is at most 1.3× the average, with under 1% errors.",
        hint: "Change the shard key to user_id. Many keys, spread evenly by a hash.",
        learned: "A good shard key has many values, spreads load evenly, and matches your queries. Low-cardinality or skewed keys (country, status) make hot shards.",
        quiz: quiz("Which is the best shard key for a social app's posts table?", "user_id (many values, even spread)", "country (few values)", "created_at (all new writes land on one shard)", 2),
        start: sharded(4, "country"), solution: sharded(4, "user_id"), parCost: 2000,
        goals: [g("Busiest shard at most 1.3× the average", (r) => r.shardImbalance <= 1.3), healthy(150)],
        wrong: [{ name: "country key", design: sharded(4, "country") }, { name: "created_at key (all writes on the newest shard)", design: sharded(4, "created_at") }],
    });
}
{
    const mkH = (cache: boolean) => sharded(4, "user_id", { rps: 12000, readPct: 90, dist: "zipf", cache, apps: 18 });
    add({
        id: "hot-shard", world: 4, icon: "🔥", title: "The hot shard",
        story: "Traffic is Zipf-shaped: a few users are very popular. When one of them goes viral, 30% of reads hit one key, and its shard struggles even though the shards are balanced on paper.",
        goal: "During a hot key: under 1% errors and no shard above 90% busy.",
        hint: "Add a cache in front of the shards. The hot key is served from memory and the hot shard calms down.",
        learned: "Good hashing balances many keys, not one key. A cache, or splitting a hot key over copies, handles the viral few.",
        quiz: quiz("Hashing keys evenly means shards are always balanced.", "False: one very hot key still loads one shard", "True: that is what hashing guarantees", "True: if you use enough shards", 0),
        start: mkH(false), solution: mkH(true), parCost: 3200,
        goals: [g("With a hot key: under 1% errors, no shard above 90% busy", (r) => r.errorRate < 0.01 && r.maxShardUtil < 0.9, { hotKey: 0.3 })],
        wrong: [{ name: "no cache", design: mkH(false) }],
    });
}
{
    add({
        id: "consistent-hashing", world: 4, icon: "💍", title: "Adding a shard without a moving day",
        story: "Next month you will add a 5th shard. With 'key % shards', almost every key changes shard when the count changes. That means a huge data move.",
        goal: "When one shard is added, at most 30% of the keys move.",
        hint: "Switch the placement to consistent (a hash ring). Only about 1/(n+1) of the keys move.",
        learned: "Consistent hashing places shards and keys on a ring, so adding a node moves only the keys next to it. Many systems add virtual nodes for balance.",
        quiz: quiz("Going from 4 to 5 shards with consistent hashing moves about...", "1/5 of the keys", "all of the keys", "none of the keys", 1),
        start: sharded(4, "user_id", { hashing: "mod" }), solution: sharded(4, "user_id", { hashing: "consistent" }), parCost: 2000,
        goals: [g("Adding a shard moves at most 30% of keys", (r) => r.reshardMoved !== null && r.reshardMoved <= 0.3), healthy(150)],
        wrong: [{ name: "mod placement", design: sharded(4, "user_id", { hashing: "mod" }) }],
    });
}
{
    const over = mk([base(1500, { readPct: 80, dist: "uniform" }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 3 }), N("sh", "shard", 4, 2, { shards: 8, key: "user_id", tier: 2 })], [["client", "lb"], ["lb", "app"], ["app", "sh"]]);
    const solution = mk([base(1500, { readPct: 80, dist: "uniform" }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 3 }), N("db", "db", 4, 2)], [["client", "lb"], ["lb", "app"], ["app", "db"]]);
    add({
        id: "right-size", world: 4, icon: "💸", title: "Do not shard too early",
        story: "You read about sharding and built 8 shards for a service with 1,500 requests per second. The bill arrived.",
        goal: "Under 1% errors and p99 under 150 ms, for as little money as you can.",
        hint: "A single small database is enough here: 1,200 reads and 300 writes. Shard when one machine is really not enough.",
        learned: "Sharding adds cost and complexity forever. Scale up, add replicas and caches first. Shard when one primary cannot take the writes.",
        quiz: quiz("When should you shard?", "When writes or data size outgrow the biggest practical single database", "As soon as you launch", "When reads are slow", 2),
        start: over, solution, parCost: 400,
        goals: [healthy(150), g("Monthly cost under $700", (r) => r.costMonthly < 700)],
        wrong: [{ name: "tier 4 shards ×8 (works, far too expensive)", design: change(over, { set: { sh: { tier: 4 } } }) }],
    });
}

// =============== World 6: Reliability ===============
const stack = (o: { lbInst?: number; apps?: number; rep?: "none" | "async" | "sync"; rps?: number } = {}) =>
    mk(
        [base(o.rps ?? 1500, { readPct: 90, dist: "uniform" }), N("lb", "lb", 1, 2, { instances: o.lbInst ?? 1 }), N("app", "app", 2, 2, { instances: o.apps ?? 2 }), N("db", "db", 3, 2), ...(o.rep && o.rep !== "none" ? [N("rep", "replica", 4, 3, { mode: o.rep })] : [])],
        [["client", "lb"], ["lb", "app"], ["app", "db"], ...(o.rep && o.rep !== "none" ? ([["db", "rep"]] as [string, string][]) : [])],
    );
{
    add({
        id: "nines", world: 5, icon: "9️⃣", title: "Redundancy and nines",
        story: "The CEO wants 'three nines': 99.9% uptime, about 8.8 hours of downtime a year. Everything runs on single machines right now.",
        goal: "Availability of at least 99.9%.",
        hint: "Remove single points of failure: 2 load balancer instances, a replica of the database, and enough app instances that losing one still works.",
        learned: "In series, availabilities multiply and get worse. In parallel, failure chances multiply: 1 − (1 − a)². Remove each single point of failure.",
        quiz: quiz("Two components in series, each 99.9% available. Together they are about...", "99.8%", "99.9999%", "99.9%", 0),
        start: stack({ apps: 2 }), solution: stack({ lbInst: 2, apps: 3, rep: "sync" }), parCost: 900,
        goals: [g("Availability at least 99.9%", (r) => r.availability >= 0.999)],
        wrong: [{ name: "more app servers only (lb and database still single)", design: stack({ apps: 6 }) }],
    });
}
{
    add({
        id: "failover", world: 5, icon: "🔀", title: "The primary fails",
        story: "At 3 a.m. the database primary dies. You have a replica, but is it ready, and is anything lost?",
        goal: "When the primary fails: back within 60 seconds, no committed write lost, under 1% errors afterwards.",
        hint: "Make the replica synchronous. It has every committed write, so the failover can promote it with no loss.",
        learned: "Failover promotes a replica. With async replication the last moments of writes can be lost. Sync replication avoids that but makes every write wait.",
        quiz: quiz("What can you lose when an async replica is promoted?", "Writes the replica had not received yet", "Nothing at all", "All reads", 1),
        start: stack({ apps: 3, rep: "async", lbInst: 2 }), solution: stack({ apps: 3, rep: "sync", lbInst: 2 }), parCost: 800,
        goals: [g("Primary fails: outage up to 60 s, no writes lost, errors under 1% after", (r) => r.outageSec <= 60 && r.dataLossWrites === 0 && r.errorRate < 0.01, { dbFail: true })],
        wrong: [{ name: "async replica (loses writes)", design: stack({ apps: 3, rep: "async", lbInst: 2 }) }, { name: "no replica (outage until restore)", design: stack({ apps: 3, lbInst: 2 }) }],
    });
}
const twoRegions = (o: { dbRep?: boolean; second?: boolean; apps?: number } = {}) => {
    const second = o.second !== false;
    const nodes: NodeSpec[] = [
        base(1500, { readPct: 90, dist: "uniform" }),
        N("geo", "region", 1, 2),
        N("lbA", "lb", 2, 1, { region: "A", instances: 2 }), N("appA", "app", 3, 1, { region: "A", instances: o.apps ?? 3 }), N("dbA", "db", 4, 1, { region: "A" }),
    ];
    const edges: [string, string][] = [["client", "geo"], ["geo", "lbA"], ["lbA", "appA"], ["appA", "dbA"]];
    if (second) {
        nodes.push(N("lbB", "lb", 2, 3, { region: "B", instances: 2 }), N("appB", "app", 3, 3, { region: "B", instances: o.apps ?? 3 }));
        edges.push(["geo", "lbB"], ["lbB", "appB"], ["appB", "dbA"]);
    }
    if (o.dbRep !== false) {
        nodes.push(N("repB", "replica", 4, 3, { region: "B", mode: "sync" }));
        edges.push(["dbA", "repB"]);
        if (second) edges.push(["appB", "repB"]);
    }
    return mk(nodes, edges);
};
{
    add({
        id: "multi-region", world: 5, icon: "🌍", title: "A whole region goes down",
        story: "A power failure takes down your entire region. Everything in it is gone: servers, balancer, database. Users do not care why.",
        goal: "When region A fails: under 1% errors, no writes lost, back within 60 seconds. Overall availability at least 99.99%.",
        hint: "Run a full copy in region B behind a Geo router. Keep a sync replica of the database in region B, so it can take over. Each region must be able to carry all the traffic.",
        learned: "Multi-region keeps you up when a region fails. Costs: double infrastructure, 80 ms between regions, and a harder data story. Each region needs full capacity.",
        quiz: quiz("Region A fails. What must be true for users to keep working?", "Region B has enough capacity and a copy of the data", "Region A restarts quickly", "The CDN has cached everything", 0),
        start: twoRegions({ second: false, dbRep: false }), solution: twoRegions(), parCost: 1900,
        goals: [g("Region A fails: under 1% errors, no writes lost, back in 60 s", (r) => r.errorRate < 0.01 && r.dataLossWrites === 0 && r.outageSec <= 60, { regionDown: "A" }), g("Availability at least 99.99%", (r) => r.availability >= 0.9999)],
        wrong: [{ name: "second region but no database copy there", design: twoRegions({ dbRep: false }) }, { name: "second region with only 1 app server (cannot carry the load)", design: twoRegions({ apps: 1 }) }],
    });
}
{
    const mkL = (limit: number | null) => {
        const nodes: NodeSpec[] = [base(800, { readPct: 90, dist: "uniform" }), N("lb", "lb", 1, 2), N("app", "app", 3, 2, { instances: 3 }), N("db", "db", 4, 2)];
        const edges: [string, string][] = [["app", "db"]];
        if (limit === null) edges.push(["client", "lb"], ["lb", "app"]);
        else {
            nodes.push(N("lim", "limiter", 2, 2, { limit }));
            edges.push(["client", "lb"], ["lb", "lim"], ["lim", "app"]);
        }
        return mk(nodes, edges);
    };
    add({
        id: "rate-limit", world: 5, icon: "🚦", title: "Say no, politely",
        story: "A buggy client (or an attacker) sends 10× the normal traffic. The app servers fall over and everyone suffers, including your good customers.",
        goal: "During the ×10 flood: under 1% real errors, the app stays under 90% busy, and p99 under 300 ms.",
        hint: "Add a rate limiter before the app servers. Set the limit to a bit above your normal peak, for example 2,000 requests per second.",
        learned: "A rate limiter rejects the excess quickly (HTTP 429), so the system does useful work for most users instead of failing for all. Limit per client, not just globally.",
        quiz: quiz("A rate limiter returns 429 for a lot of requests during a flood. Is that a failure?", "It is the system protecting itself, the good traffic still works", "Yes, the limiter is broken", "Yes, it should queue them forever", 1),
        start: mkL(null), solution: mkL(2000), parCost: 700,
        goals: [g("During the flood: under 1% errors, app under 90% busy, p99 under 300 ms", (r) => r.errorRate < 0.01 && r.maxUtil < 0.9 && fin(r.p99Ms) && r.p99Ms < 300, { spike: 10 })],
        wrong: [{ name: "limit set too high (5,000)", design: mkL(5000) }, { name: "no limiter, more servers (6)", design: change(mkL(null), { set: { app: { instances: 6 } } }) }],
    });
}
{
    const mkB = (o: { breaker?: boolean; queue?: boolean }) => {
        const nodes: NodeSpec[] = [base(1500, { readPct: 90, dist: "uniform" }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 4, retries: 2, breaker: !!o.breaker, externalPct: o.queue ? 0 : 20, timeoutMs: 1000 }), N("pay", "external", 4, 2), N("db", "db", 3, 1)];
        const edges: [string, string][] = [["client", "lb"], ["lb", "app"], ["app", "db"]];
        if (o.queue) {
            nodes.push(N("q", "queue", 3, 3, { workers: 4, dlq: true, idempotent: true }));
            edges.push(["app", "q"], ["q", "pay"]);
        } else edges.push(["app", "pay"]);
        return mk(nodes, edges);
    };
    add({
        id: "circuit-breaker", world: 5, icon: "🔌", title: "Do not wait for a dead friend",
        story: "The payment API is slow. Your servers wait on it for seconds, their threads fill up, and soon your whole site is down because of someone else's problem.",
        goal: "While the API is slow: under 5% errors and p99 under 1,500 ms.",
        hint: "Turn on the circuit breaker on the app server: it stops calling the slow API and answers with a fallback. A queue to the API also works.",
        learned: "A slow dependency is worse than a dead one, because callers pile up waiting. Use timeouts, a circuit breaker that fails fast, and a fallback or a queue.",
        quiz: quiz("What does a circuit breaker do when a service keeps failing?", "Stops calling it for a while and fails fast", "Calls it more often", "Restarts it", 0),
        start: mkB({}), solution: mkB({ breaker: true }), parCost: 1000,
        goals: [g("API slow: under 5% errors, p99 under 1,500 ms", (r) => r.errorRate < 0.05 && fin(r.p99Ms) && r.p99Ms < 1500, { slowExternal: 20 })],
        wrong: [{ name: "no breaker", design: mkB({}) }],
    });
}
{
    const mkG = (cacheSize: number, extra: Settings = {}) =>
        mk([base(2000, { readPct: 90 }), N("lb", "lb", 1, 2, { instances: 2 }), N("app", "app", 2, 2, { instances: 4 }), N("db", "db", 4, 2), ...(cacheSize ? [N("cache", "cache", 3, 0, { sizeK: cacheSize, ttlSec: 3600, ...extra })] : [])], [["client", "lb"], ["lb", "app"], ["app", "db"], ...(cacheSize ? ([["app", "cache"]] as [string, string][]) : [])]);
    add({
        id: "degrade", world: 5, icon: "🪂", title: "Degrade, do not die",
        story: "The database has an outage and the restore takes a while. Writes cannot work. But a lot of your traffic is people reading popular pages.",
        goal: "While the database is down: at least 80% of reads still succeed.",
        hint: "Add a cache with a long TTL. Hits are served without the database, so most reads keep working. Writes fail, and that is acceptable for now.",
        learned: "Graceful degradation: keep the important part working. Cached reads, read-only mode, or a simplified page beat an error page.",
        quiz: quiz("What is graceful degradation?", "Offering reduced service instead of failing completely", "Slowing down all requests on purpose", "Shutting down after errors", 2),
        start: mkG(0), solution: mkG(100), parCost: 1500,
        goals: [g("Database down: at least 80% of reads succeed", (r) => r.readOkRate >= 0.8, { dbFail: true })],
        wrong: [{ name: "tiny cache (hit rate too low)", design: mkG(1) }],
    });
}

// =============== World 7: Classic designs ===============
const urlEst: Estimate = {
    prompt: "100 million new short URLs are created per month. Reads are 100 times more than writes. Each record is about 500 bytes. A response is about 500 bytes.",
    tol: 0.2,
    items: [
        { label: "Write rate", unit: "requests per second", truth: qpsFromPerMonth(100e6), how: "100M ÷ (30 × 86,400 s) ≈ 39" },
        { label: "Read rate", unit: "requests per second", truth: qpsFromPerMonth(100e6) * 100, how: "100 × the write rate ≈ 3,900" },
        { label: "Storage added per year", unit: "GB", truth: storageGbPerYear(100e6, 500), how: "100M × 12 × 500 B = 600 GB" },
        { label: "Read bandwidth", unit: "Mbps", truth: bandwidthMbps(qpsFromPerMonth(100e6) * 100, 500), how: "3,858 × 500 B × 8 bits ≈ 15 Mbps" },
    ],
};
const mkUrl = (o: { cache?: number; apps?: number; lb?: number; kv?: number } = {}) => {
    const nodes: NodeSpec[] = [base(8000, { readPct: 99, dist: "zipf", skew: 1, keys: 1000000 }), N("lb", "lb", 1, 2, { instances: o.lb ?? 2 }), N("app", "app", 2, 2, { instances: o.apps ?? 16 }), N("kv", "kv", 4, 2, { nodes: o.kv ?? 4 })];
    const edges: [string, string][] = [["client", "lb"], ["lb", "app"], ["app", "kv"]];
    if (o.cache !== 0) {
        nodes.push(N("cache", "cache", 3, 0, { sizeK: o.cache ?? 100, ttlSec: 3600, instances: 2 }));
        edges.push(["app", "cache"]);
    }
    return mk(nodes, edges);
};
add({
    id: "url-shortener", world: 6, icon: "🔗", title: "Design a URL shortener",
    story: "Classic interview: build something like bit.ly. Short code in, long URL out, billions of lookups. It is 99% reads and a few popular links get most of them.",
    goal: "Peak 8,000 requests per second: under 1% errors, p99 under 120 ms, cache hit at least 80%, and availability of at least 99.9%.",
    hint: "Client > load balancer (2) > app servers > a cache and a key-value store. Reads are lookups by key, so a KV store fits. The cache absorbs the popular links.",
    learned: "A shortener is a key-value lookup: read-heavy, so cache hard. Generate unique short codes without collisions (counter or random base62), and keep the read path tiny.",
    quiz: quiz("Why is a key-value store a good fit for a URL shortener?", "The access pattern is lookup by key, with no joins", "It supports complex joins well", "It is always cheaper than SQL", 0),
    capstone: true, estimate: urlEst, prompt: "Design a URL shortening service.",
    clarify: [
        { q: "How many new URLs per month and what read/write ratio?", options: ["Ask: it decides everything (say 100M/month, 100:1)", "Skip, assume it is small", "Ask only about the logo"], best: 0, why: "Traffic numbers drive the whole design." },
        { q: "Can a short link expire or be edited?", options: ["Yes, ask: it changes storage and cache rules", "No need to ask", "Only ask about colours"], best: 0, why: "Expiry and edits decide TTLs and cache invalidation." },
        { q: "What matters more: strong consistency or availability of redirects?", options: ["Availability: a redirect should almost never fail", "Strict consistency for every read", "Neither matters"], best: 0, why: "A slightly stale redirect beats a failed one." },
    ],
    start: mk([base(8000, { readPct: 99, dist: "zipf", skew: 1, keys: 1000000 })], []),
    solution: mkUrl(), parCost: 2800,
    goals: [healthy(120), g("Cache hit rate at least 80%", (r) => (r.cacheHit ?? 0) >= 0.8), g("Availability at least 99.9%", (r) => r.availability >= 0.999)],
    wrong: [{ name: "no cache", design: mkUrl({ cache: 0 }) }, { name: "single load balancer instance", design: mkUrl({ lb: 1 }) }],
});

const limEst: Estimate = {
    prompt: "An API gateway serves 20,000 requests per second. There are 10 million active users. Each user needs a counter record of about 100 bytes.",
    tol: 0.2,
    items: [
        { label: "Counter checks per second", unit: "ops/s", truth: 20000, how: "One check per request = 20,000" },
        { label: "Memory for all counters", unit: "GB", truth: (10e6 * 100) / 1e9, how: "10M users × 100 B = 1 GB" },
    ],
};
const mkLim = (o: { limiter?: boolean; limit?: number; cache?: boolean } = {}) => {
    const nodes: NodeSpec[] = [base(2000, { readPct: 90, dist: "uniform" }), N("lb", "lb", 1, 2, { instances: 2 }), N("app", "app", 3, 2, { instances: 4 }), N("db", "db", 4, 2)];
    const edges: [string, string][] = [["app", "db"], ["client", "lb"]];
    if (o.limiter !== false) {
        nodes.push(N("lim", "limiter", 2, 2, { limit: o.limit ?? 2400 }));
        edges.push(["lb", "lim"], ["lim", "app"]);
    } else edges.push(["lb", "app"]);
    if (o.cache !== false) {
        nodes.push(N("counters", "cache", 3, 0, { sizeK: 100, instances: 2 }));
        edges.push(["app", "counters"]);
    }
    return mk(nodes, edges);
};
add({
    id: "rate-limiter-service", world: 6, icon: "🚦", title: "Design a rate limiter",
    story: "Interview classic: protect an API of 2,000 requests per second so that a flood (×10) never takes it down, while real users keep working. Counters live in a fast shared store.",
    goal: "During a ×10 flood: under 1% real errors, app under 90% busy, p99 under 200 ms. The counters store must be replicated (2 nodes).",
    hint: "Client > load balancer > rate limiter > app servers, with the counters in a 2 node cache. The limit should sit a little above peak, here 2,400 per second.",
    learned: "Rate limiters use token bucket or sliding window counters in a fast shared store. Decide where it runs (gateway), what you limit by (user, IP, key), and what happens when the store is down (fail open or closed).",
    quiz: quiz("The counter store of a rate limiter goes down. A common choice is to...", "fail open for a short time and alert, so users are not blocked by your own outage", "block all traffic forever", "double every limit", 1),
    capstone: true, estimate: limEst, prompt: "Design a rate limiter for a public API.",
    clarify: [
        { q: "Limit by what?", options: ["Ask: per user, per IP, or per API key", "Always per IP, never ask", "Per server"], best: 0, why: "The key decides what the counters look like." },
        { q: "Hard or soft limit?", options: ["Ask: soft allows small bursts, hard never does", "Always hard", "No limits at all"], best: 0, why: "Token bucket allows bursts, fixed windows do not." },
        { q: "What if the limiter itself fails?", options: ["Decide: fail open (allow) or closed (block)", "Ignore it", "Crash the API"], best: 0, why: "It must not become a single point of failure." },
    ],
    start: mkLim({ limiter: false }), solution: mkLim(), parCost: 1300,
    goals: [g("During a ×10 flood: under 1% errors, app under 90% busy, p99 under 200 ms", (r) => r.errorRate < 0.01 && r.maxUtil < 0.9 && fin(r.p99Ms) && r.p99Ms < 200, { spike: 10 })],
    wrong: [{ name: "no limiter", design: mkLim({ limiter: false }) }, { name: "limit of 20,000 (too high)", design: mkLim({ limit: 20000 }) }],
});

const chatEst: Estimate = {
    prompt: "Group chat. 3,000 messages per second are sent. The average group has 20 members and every member gets a copy in their inbox. A message is about 200 bytes.",
    tol: 0.2,
    items: [
        { label: "Inbox writes per second", unit: "writes/s", truth: 3000 * 20, how: "3,000 × 20 members = 60,000" },
        { label: "Inbox data written per day", unit: "GB", truth: (3000 * 20 * 200 * 86400) / 1e9, how: "60,000 × 200 B × 86,400 s ≈ 1,037 GB" },
    ],
};
const mkChat = (o: { queue?: boolean; kv?: number; workers?: number } = {}) => {
    const nodes: NodeSpec[] = [base(3000, { readPct: 0, dist: "uniform", fanFactor: 20, keys: 1000000 }), N("lb", "lb", 1, 2, { instances: 2 }), N("app", "app", 2, 2, { instances: 6, fanout: "write" }), N("kv", "kv", 4, 2, { nodes: o.kv ?? 14 })];
    const edges: [string, string][] = [["client", "lb"], ["lb", "app"], ["app", "kv"]];
    if (o.queue !== false) {
        nodes.push(N("q", "queue", 3, 3, { workers: o.workers ?? 40, dlq: true, idempotent: true }));
        edges.push(["app", "q"], ["q", "kv"]);
        edges.splice(2, 1);
    }
    return mk(nodes, edges);
};
add({
    id: "chat", world: 6, icon: "💬", title: "Design group chat",
    story: "Each message sent to a group of 20 must land in 20 inboxes. 3,000 messages per second means 60,000 inbox writes per second. Do that inside the request and the app dies.",
    goal: "Under 1% errors and p99 under 100 ms for senders, and the queue keeps up (no growing backlog).",
    hint: "App servers with fan-out on write, a queue, and a key-value store for inboxes (about 14 nodes). Workers copy each message into the members' inboxes.",
    learned: "Fan-out turns one write into many. Do it asynchronously: the sender gets an acknowledgement fast and workers deliver. Use idempotent delivery, and think about large groups separately.",
    quiz: quiz("Why deliver a group message through a queue rather than inside the request?", "The sender gets a fast answer and the fan-out cost is smoothed", "Queues keep messages secret", "It uses less storage", 2),
    capstone: true, estimate: chatEst, prompt: "Design a chat service with group messages.",
    clarify: [
        { q: "How large can a group be?", options: ["Ask: huge groups need a different fan-out strategy", "Assume all groups are 20", "Skip it"], best: 0, why: "Fan-out cost grows with group size." },
        { q: "Must messages be delivered in order and at most once?", options: ["Ask: order per chat, and idempotent delivery", "No ordering needed ever", "Exactly once is easy"], best: 0, why: "Queues are at-least-once, so handlers must be idempotent." },
        { q: "Do offline users need messages when they come back?", options: ["Yes, ask: inboxes must be stored", "No, drop them", "Only on weekdays"], best: 0, why: "Stored inboxes are the reason for the fan-out writes." },
    ],
    start: mkChat({ queue: false, kv: 3 }), solution: mkChat(), parCost: 3600,
    goals: [healthy(100), g("The queue keeps up (no backlog growth)", (r) => !!r.queue && r.queue.growthPerSec === 0)],
    wrong: [{ name: "no queue, small store (fan-out inside the request)", design: mkChat({ queue: false, kv: 3 }) }, { name: "queue with 10 workers", design: mkChat({ workers: 10 }) }],
});

const feedEst: Estimate = {
    prompt: "A social feed. 1,200 requests per second, 5% are new posts. The average user has 200 followers. Each feed entry is 100 bytes.",
    tol: 0.2,
    items: [
        { label: "New posts per second", unit: "posts/s", truth: 60, how: "1,200 × 5% = 60" },
        { label: "Feed writes per second with fan-out on write", unit: "writes/s", truth: 60 * 200, how: "60 posts × 200 followers = 12,000" },
        { label: "Feed reads per second with fan-out on read", unit: "reads/s", truth: 1140 * 200, how: "1,140 reads × 200 followees = 228,000" },
    ],
};
const mkFeed = (o: { fan?: string; queue?: boolean } = {}) => {
    const fan = o.fan ?? "write";
    const nodes: NodeSpec[] = [base(1200, { readPct: 95, dist: "zipf", skew: 0.9, fanFactor: 200 }), N("lb", "lb", 1, 2, { instances: 2 }), N("app", "app", 2, 2, { instances: 6, fanout: fan }), N("kv", "kv", 4, 2, { nodes: 8 }), N("cache", "cache", 3, 0, { sizeK: 100, instances: 2, writePolicy: "invalidate" })];
    const edges: [string, string][] = [["client", "lb"], ["lb", "app"], ["app", "cache"], ["app", "kv"]];
    if (o.queue !== false) {
        nodes.push(N("q", "queue", 3, 3, { workers: 12, dlq: true, idempotent: true }));
        edges.push(["app", "q"], ["q", "kv"]);
    }
    return mk(nodes, edges);
};
add({
    id: "news-feed", world: 6, icon: "📰", title: "Design a news feed",
    story: "When someone posts, do you copy the post into every follower's feed now (fan-out on write), or build each feed when it is opened (fan-out on read)? Reads are 95% of the traffic.",
    goal: "Under 1% errors and p99 under 120 ms, with the queue keeping up.",
    hint: "Use fan-out on write: set the app server's fan-out to write, queue the posts, and let workers fill followers' feeds in the store. Reads then hit one precomputed feed.",
    learned: "Fan-out on write makes reads cheap and writes expensive. Fan-out on read does the opposite. Celebrities with millions of followers are usually handled on read. Real systems mix both.",
    quiz: quiz("Reads are 95% of the traffic. Which fan-out fits better?", "On write: pay once per post, read cheaply", "On read: build every feed every time", "Neither works", 0),
    capstone: true, estimate: feedEst, prompt: "Design a social network news feed.",
    clarify: [
        { q: "How many followers does a typical user have, and is there a celebrity problem?", options: ["Ask: averages hide users with millions of followers", "Assume 200 for all", "Skip"], best: 0, why: "Hybrid fan-out exists because of celebrities." },
        { q: "Is a feed ranked by time or by an algorithm?", options: ["Ask: ranking changes what you can precompute", "Always time order", "Ignore it"], best: 0, why: "Ranking needs more data at read time." },
        { q: "How fresh must a new post be?", options: ["Ask: seconds of delay is usually fine, and allows queues", "Instant, always", "Do not ask"], best: 0, why: "Eventual delivery lets you use a queue." },
    ],
    start: mkFeed({ fan: "read", queue: false }), solution: mkFeed(), parCost: 4000,
    goals: [healthy(120), g("The queue keeps up", (r) => !r.queue || r.queue.growthPerSec === 0)],
    wrong: [{ name: "fan-out on read", design: mkFeed({ fan: "read", queue: false }) }, { name: "fan-out on write but a single store node", design: change(mkFeed(), { set: { kv: { nodes: 1 } } }) }],
});

const vidEst: Estimate = {
    prompt: "A video site. 5 million viewers per day, each watches 3 videos of 100 MB. 20,000 videos of 500 MB are uploaded per day.",
    tol: 0.25,
    items: [
        { label: "New storage per day", unit: "TB", truth: (20000 * 500e6) / 1e12, how: "20,000 × 500 MB = 10 TB" },
        { label: "Average egress", unit: "Gbps", truth: (5e6 * 3 * 100e6 * 8) / 86400 / 1e9, how: "5M × 3 × 100 MB × 8 bits ÷ 86,400 s ≈ 139 Gbps" },
    ],
};
const mkVid = (o: { cdn?: boolean; apps?: number } = {}) => {
    const nodes: NodeSpec[] = [base(3000, { mediaPct: 90, readPct: 50, dist: "zipf", skew: 1, keys: 200000, payloadKb: 2000 }), N("lb", "lb", 2, 2, { instances: 2 }), N("app", "app", 3, 2, { instances: o.apps ?? 4 }), N("store", "objstore", 4, 1), N("q", "queue", 3, 3, { workers: 4, dlq: true, idempotent: true }), N("db", "db", 4, 3)];
    const edges: [string, string][] = [["app", "q"], ["q", "store"], ["app", "db"]];
    if (o.cdn !== false) {
        nodes.push(N("cdn", "cdn", 1, 2, { sizeK: 100, cacheablePct: 80 }));
        edges.push(["client", "cdn"], ["cdn", "store"], ["cdn", "lb"], ["lb", "app"]);
    } else edges.push(["client", "lb"], ["lb", "app"], ["app", "store"]);
    return mk(nodes, edges);
};
add({
    id: "video", world: 6, icon: "🎬", title: "Design video upload and streaming",
    story: "People upload videos and millions watch them. Video files are huge, so the app servers must not be the ones handing out bytes.",
    goal: "Under 1% errors, p99 under 250 ms, CDN hit rate of at least 70%, and the app servers under 70% busy.",
    hint: "Put a CDN in front: it serves video from the edge, and its origin is object storage. Uploads go through the app to a queue and workers that store and process them.",
    learned: "Store big files in object storage and serve them through a CDN. Uploads and transcoding are asynchronous work for a queue. Metadata lives in a normal database.",
    quiz: quiz("Where should video bytes be served from?", "A CDN backed by object storage", "The app servers' disks", "The SQL database", 1),
    capstone: true, estimate: vidEst, prompt: "Design video upload and streaming.",
    clarify: [
        { q: "What video sizes and qualities do you need?", options: ["Ask: several resolutions mean transcoding jobs", "One size only, do not ask", "Skip"], best: 0, why: "Transcoding is a big async workload." },
        { q: "Where are the viewers?", options: ["Ask: global viewers need a CDN", "Assume one city", "Skip"], best: 0, why: "Distance means latency, a CDN fixes that." },
        { q: "Is live streaming required?", options: ["Ask: it changes latency needs a lot", "No need to ask", "Always yes"], best: 0, why: "Live and on-demand are different designs." },
    ],
    start: mkVid({ cdn: false }), solution: mkVid(), parCost: 2200,
    goals: [healthy(250), g("CDN hit rate at least 70%", (r) => (r.cdnHit ?? 0) >= 0.7), g("App servers under 70% busy", (r) => r.nodes["app"]?.util < 0.7)],
    wrong: [{ name: "no CDN: app serves video", design: mkVid({ cdn: false }) }],
});

const crawlEst: Estimate = {
    prompt: "A web crawler must fetch 1 billion pages per month. An average page is 100 KB, and you store the text (20 KB) per page.",
    tol: 0.2,
    items: [
        { label: "Pages per second", unit: "pages/s", truth: qpsFromPerMonth(1e9), how: "1B ÷ 2.592M s ≈ 386" },
        { label: "Download bandwidth", unit: "Mbps", truth: bandwidthMbps(qpsFromPerMonth(1e9), 100e3), how: "386 × 100 KB × 8 ≈ 309 Mbps" },
        { label: "Text stored per year", unit: "TB", truth: storageGbPerYear(1e9, 20e3) / 1000, how: "1B × 12 × 20 KB = 240 TB" },
    ],
};
const mkCrawl = (o: { workers?: number; sites?: number; dlq?: boolean } = {}) => {
    const sites = o.sites ?? 4;
    const nodes: NodeSpec[] = [base(800, { readPct: 0, dist: "uniform", keys: 100000 }), N("lb", "lb", 1, 2), N("app", "app", 2, 2, { instances: 2 }), N("q", "queue", 3, 2, { workers: o.workers ?? 12, dlq: o.dlq ?? true, idempotent: true }), N("store", "kv", 4, 4, { nodes: 4 })];
    const edges: [string, string][] = [["client", "lb"], ["lb", "app"], ["app", "q"], ["q", "store"]];
    for (let i = 0; i < sites; i++) {
        nodes.push(N(`site${i + 1}`, "external", 4, i));
        edges.push(["q", `site${i + 1}`]);
    }
    return mk(nodes, edges);
};
add({
    id: "crawler", world: 6, icon: "🕷", title: "Design a web crawler",
    story: "A crawler takes URLs from a frontier, downloads pages, extracts links and stores the text. Sites are slow and rude if you hit them too hard, so the work goes through a queue.",
    goal: "The queue keeps up with 800 URLs per second, under 1% errors, and a bad URL does not block it.",
    hint: "App servers put URLs in a queue. About 12 workers fetch pages from the sites (each site is a third-party API with limited capacity) and store the text in a key-value store. Use a dead letter queue.",
    learned: "A crawler is a queue-driven pipeline. Politeness limits per site, dedupe of URLs (a Bloom filter or a set), retries with backoff, and a dead letter queue for broken pages.",
    quiz: quiz("Why is a queue the heart of a crawler?", "It decouples finding URLs from slow fetching, and lets you control the pace per site", "It makes pages smaller", "It removes duplicate pages by itself", 0),
    capstone: true, estimate: crawlEst, prompt: "Design a web crawler.",
    clarify: [
        { q: "How fresh must the pages be, and how many do we crawl?", options: ["Ask: recrawl frequency drives the load", "Crawl once, never ask", "Skip"], best: 0, why: "Freshness sets the page rate." },
        { q: "What about robots.txt and being polite?", options: ["Ask: limit the rate per site", "Ignore it", "Hit sites as fast as possible"], best: 0, why: "Per-site politeness is a hard rule of crawling." },
        { q: "How do we avoid crawling the same URL twice?", options: ["Ask: dedupe with a set or Bloom filter", "No need", "Crawl twice to be sure"], best: 0, why: "Duplicate URLs waste a lot of bandwidth." },
    ],
    start: mkCrawl({ workers: 2, sites: 1 }), solution: mkCrawl(), parCost: 3000,
    goals: [healthy(300), g("The queue keeps up", (r) => !!r.queue && r.queue.growthPerSec === 0), g("Pages are fetched without failing", (r) => r.jobFailRate < 0.01), g("A bad page does not block the queue", (r) => !r.poisonBlocked)],
    wrong: [{ name: "2 workers", design: mkCrawl({ workers: 2 }) }, { name: "one site (third-party capacity too low)", design: mkCrawl({ sites: 1 }) }, { name: "no dead letter queue", design: mkCrawl({ dlq: false }) }],
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
