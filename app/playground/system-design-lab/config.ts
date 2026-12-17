// System Design Lab: every game number in one place.
// ALL capacities, latencies, prices and availabilities below are ILLUSTRATIVE GAME VALUES. They are not vendor numbers.
// The latency orders of magnitude follow the well-known "Latency Numbers Every Programmer Should Know" list
// (Jeff Dean / Peter Norvig; see LATENCY_REFS) so that memory < SSD < network round trip < cross-region keeps its shape.

export type Kind = "client" | "dns" | "cdn" | "lb" | "app" | "cache" | "db" | "replica" | "shard" | "kv" | "queue" | "objstore" | "search" | "limiter" | "external" | "region";
export type SettingValue = number | string | boolean;
export type Settings = Record<string, SettingValue>;

export type Field = {
    key: string;
    label: string;
    type: "num" | "select" | "bool";
    def: SettingValue;
    min?: number;
    max?: number;
    step?: number;
    options?: string[];
    help?: string;
};

export type KindInfo = {
    icon: string;
    label: string;
    about: string;
    color: string;
    /** Game values */
    cap: number; // units per second per instance (a read costs 1 unit)
    baseMs: number; // mean service time of one request
    price: number; // dollars per instance per month
    avail: number; // availability of one instance
    /** Region failures do not touch these (DNS, CDN, the client, a global router) */
    global?: boolean;
};

export const KINDS: Record<Kind, KindInfo> = {
    client: { icon: "👥", label: "Client", about: "Where the traffic comes from. Set how many requests per second, and what they ask for.", color: "#38bdf8", cap: 1e9, baseMs: 0, price: 0, avail: 1, global: true },
    dns: { icon: "📖", label: "DNS", about: "Turns names into addresses. Answers are cached, so it is fast.", color: "#a78bfa", cap: 1_000_000, baseMs: 1, price: 5, avail: 0.99999, global: true },
    cdn: { icon: "🌐", label: "CDN", about: "Edge caches near users. Keeps popular content so the origin sees less traffic.", color: "#22d3ee", cap: 400_000, baseMs: 5, price: 80, avail: 0.9999, global: true },
    lb: { icon: "⚖", label: "Load balancer", about: "Spreads requests over servers and skips the ones that are down.", color: "#34d399", cap: 20_000, baseMs: 1, price: 25, avail: 0.9995 },
    app: { icon: "🖥", label: "App server", about: "Runs your code. More instances means more capacity, if something balances the load.", color: "#60a5fa", cap: 800, baseMs: 20, price: 60, avail: 0.995 },
    cache: { icon: "⚡", label: "Cache", about: "Memory store for hot data. Fast, but small and it can be stale.", color: "#fbbf24", cap: 40_000, baseMs: 1, price: 30, avail: 0.999 },
    db: { icon: "🗄", label: "SQL database", about: "The primary. Takes writes. A write costs more than a read.", color: "#f87171", cap: 5_000, baseMs: 5, price: 100, avail: 0.999 },
    replica: { icon: "📑", label: "Read replica", about: "A copy of the primary that serves reads. Connect the primary to it.", color: "#fb923c", cap: 5_000, baseMs: 5, price: 100, avail: 0.999 },
    shard: { icon: "🧩", label: "Sharded SQL", about: "Data split over several databases by a shard key.", color: "#f472b6", cap: 5_000, baseMs: 5, price: 100, avail: 0.999 },
    kv: { icon: "🔑", label: "NoSQL key-value", about: "Partitioned by key over many nodes. Simple lookups, easy to scale out.", color: "#c084fc", cap: 10_000, baseMs: 3, price: 90, avail: 0.9999 },
    queue: { icon: "📨", label: "Queue + workers", about: "Takes work now, workers do it later. Smooths spikes.", color: "#2dd4bf", cap: 50_000, baseMs: 2, price: 40, avail: 0.9995 },
    objstore: { icon: "🪣", label: "Object storage", about: "Cheap, huge storage for files and video. Slower first byte.", color: "#94a3b8", cap: 100_000, baseMs: 40, price: 30, avail: 0.9999 },
    search: { icon: "🔎", label: "Search index", about: "Full text search. Reads only.", color: "#e879f9", cap: 1_500, baseMs: 15, price: 150, avail: 0.999 },
    limiter: { icon: "🚦", label: "Rate limiter", about: "Lets only a fixed number of requests per second through. The rest get 429.", color: "#facc15", cap: 100_000, baseMs: 1, price: 20, avail: 0.9995 },
    external: { icon: "☁", label: "Third-party API", about: "Someone else's service, for example payments. It can be slow.", color: "#cbd5e1", cap: 300, baseMs: 120, price: 0, avail: 0.999 },
    region: { icon: "🌍", label: "Geo router", about: "Sends users to the nearest healthy region. Put one in front of two regions.", color: "#4ade80", cap: 400_000, baseMs: 1, price: 40, avail: 0.99999, global: true },
};

export const KIND_ORDER: Kind[] = ["client", "dns", "cdn", "region", "lb", "limiter", "app", "cache", "db", "replica", "shard", "kv", "queue", "objstore", "search", "external"];

const tierField: Field = { key: "tier", label: "Machine size", type: "num", def: 1, min: 1, max: 4, step: 1, help: "Each step doubles capacity, connections and price." };

export const FIELDS: Record<Kind, Field[]> = {
    client: [
        { key: "rps", label: "Requests per second", type: "num", def: 500, min: 1, max: 200000, step: 10 },
        { key: "mediaPct", label: "Share that fetch files/video (%)", type: "num", def: 0, min: 0, max: 100, step: 5 },
        { key: "readPct", label: "Reads among the rest (%)", type: "num", def: 90, min: 0, max: 100, step: 1 },
        { key: "dist", label: "Which keys are asked for", type: "select", def: "zipf", options: ["uniform", "zipf"], help: "Zipf means a few keys are very popular." },
        { key: "skew", label: "Zipf skew", type: "num", def: 1, min: 0.5, max: 1.5, step: 0.05 },
        { key: "keys", label: "Number of keys", type: "num", def: 100000, min: 1000, max: 1000000, step: 1000 },
        { key: "rywPct", label: "Reads right after own write (%)", type: "num", def: 5, min: 0, max: 30, step: 1, help: "Users who save something and look at it at once." },
        { key: "payloadKb", label: "Response size (KB)", type: "num", def: 20, min: 1, max: 5000, step: 1 },
        { key: "fanFactor", label: "Fan-out size (followers, members)", type: "num", def: 1, min: 1, max: 2000, step: 1, help: "Used when an app server has fan-out turned on." },
    ],
    dns: [],
    cdn: [
        { key: "sizeK", label: "Edge cache size (thousand items)", type: "num", def: 50, min: 1, max: 1000, step: 1 },
        { key: "cacheablePct", label: "Reads that can be cached (%)", type: "num", def: 80, min: 0, max: 100, step: 5 },
    ],
    region: [],
    lb: [
        { key: "instances", label: "Instances", type: "num", def: 1, min: 1, max: 4, step: 1 },
        { key: "sticky", label: "Sticky sessions", type: "bool", def: false, help: "Keeps a user on one server. Uneven load, and a server loss logs users out." },
    ],
    limiter: [{ key: "limit", label: "Limit (requests per second)", type: "num", def: 1000, min: 10, max: 200000, step: 10 }],
    app: [
        { key: "instances", label: "Instances", type: "num", def: 1, min: 1, max: 40, step: 1 },
        { key: "sessions", label: "Where sessions live", type: "select", def: "shared", options: ["memory", "shared"], help: "memory means inside each server. shared means in a store." },
        { key: "poolSize", label: "DB connections per instance", type: "num", def: 5, min: 1, max: 100, step: 1 },
        { key: "timeoutMs", label: "Timeout for calls (ms)", type: "num", def: 1000, min: 50, max: 10000, step: 50 },
        { key: "retries", label: "Retries", type: "num", def: 0, min: 0, max: 5, step: 1 },
        { key: "backoff", label: "Backoff with jitter", type: "bool", def: false, help: "Waits longer before each retry, with a random part. Spreads the retries out." },
        { key: "breaker", label: "Circuit breaker", type: "bool", def: false, help: "Stops calling a failing service for a while and answers with a fallback." },
        { key: "externalPct", label: "Requests that call the third-party API (%)", type: "num", def: 0, min: 0, max: 100, step: 5 },
        { key: "ryw", label: "Read your writes", type: "bool", def: false, help: "Reads right after a write go to the primary, not a replica." },
        { key: "fanout", label: "Fan-out", type: "select", def: "none", options: ["none", "write", "read"], help: "write: a post is copied to every follower. read: a feed is built from every followee when read." },
    ],
    cache: [
        { key: "instances", label: "Cache nodes", type: "num", def: 1, min: 1, max: 6, step: 1 },
        { key: "sizeK", label: "Size (thousand items)", type: "num", def: 10, min: 1, max: 1000, step: 1 },
        { key: "eviction", label: "Eviction", type: "select", def: "lru", options: ["lru", "lfu", "random"] },
        { key: "ttlSec", label: "TTL (seconds)", type: "num", def: 300, min: 1, max: 86400, step: 1 },
        { key: "writePolicy", label: "On writes", type: "select", def: "invalidate", options: ["invalidate", "write-through", "ttl-only"], help: "ttl-only never touches the cache on a write, so old data can live until the TTL ends." },
        { key: "coalesce", label: "Request coalescing", type: "bool", def: false, help: "One miss fetches the value, the others wait. Prevents a stampede." },
    ],
    db: [tierField],
    replica: [{ key: "mode", label: "Replication", type: "select", def: "async", options: ["async", "sync"], help: "sync waits for the replica on every write. async does not, so reads can be stale." }, tierField],
    shard: [
        { key: "shards", label: "Shards", type: "num", def: 2, min: 1, max: 32, step: 1 },
        { key: "key", label: "Shard key", type: "select", def: "user_id", options: ["user_id", "country", "created_at"] },
        { key: "hashing", label: "Placement", type: "select", def: "mod", options: ["mod", "consistent"], help: "mod: key % shards. consistent: a hash ring, so adding a shard moves few keys." },
        tierField,
    ],
    kv: [{ key: "nodes", label: "Nodes", type: "num", def: 3, min: 1, max: 40, step: 1 }],
    queue: [
        { key: "workers", label: "Workers", type: "num", def: 5, min: 1, max: 400, step: 1 },
        { key: "dlq", label: "Dead letter queue", type: "bool", def: false, help: "Sets aside messages that keep failing, so they do not block the rest." },
        { key: "idempotent", label: "Idempotent workers", type: "bool", def: false, help: "Doing the same message twice has the same result as doing it once." },
    ],
    objstore: [],
    search: [
        { key: "instances", label: "Instances", type: "num", def: 1, min: 1, max: 20, step: 1 },
        { key: "sharePct", label: "Reads that are searches (%)", type: "num", def: 20, min: 0, max: 100, step: 5 },
    ],
    external: [],
};
export const REGION_FIELD: Field = { key: "region", label: "Region", type: "select", def: "A", options: ["A", "B"] };

// ---------- game constants (illustrative) ----------
export const NET_SAME_REGION_MS = 0.5; // a round trip inside one data centre
export const NET_CROSS_REGION_MS = 80; // between two regions on one continent
export const WRITE_COST = { db: 4, replica: 4, shard: 4, kv: 1.5, other: 1 } as const; // units per write
export const MEDIA_COST_ON_APP = 3; // an app server serving a file itself
export const TIER_CAP = [1, 2, 4, 8];
export const TIER_PRICE = [1, 2, 4, 8];
export const DB_CONN_PER_TIER = 200;
export const APP_THREADS = 64; // concurrent requests one app instance can hold
export const RHO_MAX = 0.995; // beyond this, requests are dropped
export const WORKER_RATE = 100; // jobs per second per worker
export const WORKER_PRICE = 15;
export const REDELIVERY_RATE = 0.02; // at-least-once delivery repeats about 2% of messages
export const POISON_RATE = 0.001;
export const BACKOFF_SPREAD = 4; // backoff with jitter spreads retries over roughly 4 times longer
export const BREAKER_OPEN_ABOVE = 0.5; // the breaker opens when more than half of the attempts fail
export const BREAKER_PROBE = 0.05; // an open breaker still lets 5% through to see if it recovered
export const SLOW_API_FACTOR = 20; // "slow third-party API" makes it 20 times slower
export const FAILOVER_SEC = 30;
export const RESTORE_SEC = 900;
export const REGION_AVAIL = 0.9995; // one region as a whole
export const RYW_GAP_MS = 100; // a user reads about 100 ms after their own write
export const SPIKE_SEC = 60; // how long the traffic spike lasts
export const SPIKE_X = 10;
export const REPL_NET_MS = 5;
export const CACHE_SIZE_PRICE_PER_K = 0.2; // dollars per 1,000 items per node per month
export const CDN_SIZE_PRICE_PER_K = 0.1;
export const EXTERNAL_PRICE_PER_MILLION_CALLS = 0.4;
export const SECONDS_PER_MONTH = 30 * 24 * 3600;
export const TIME_KEY_RECENT = 0.6; // with a created_at shard key, 60% of reads go to the newest shard
export const CLIENT_TIMEOUT_MS = 10_000;
export const FAN_ITEM_MS = 0.2; // extra time for each additional item written or read in one fan-out call
/** Country shares for the "country" shard key: one big country, then a long tail. */
export const COUNTRY_SHARES = [0.45, 0.14, 0.09, 0.07, 0.05, 0.04, 0.03, 0.025, 0.02, 0.015, 0.01, 0.01, 0.01, 0.005, 0.005];

/** Reference numbers for the cheat sheet. From the well-known list by Jeff Dean and Peter Norvig. */
export const LATENCY_REFS: { what: string; ns: number; note?: string }[] = [
    { what: "L1 cache reference", ns: 0.5 },
    { what: "Main memory reference", ns: 100 },
    { what: "SSD random read", ns: 150_000 },
    { what: "Round trip inside one data centre", ns: 500_000 },
    { what: "Read 1 MB sequentially from SSD", ns: 1_000_000 },
    { what: "Disk seek", ns: 10_000_000 },
    { what: "Read 1 MB sequentially from disk", ns: 20_000_000 },
    { what: "Packet California to Netherlands and back", ns: 150_000_000 },
];

export const REFERENCES: { title: string; url: string; about: string }[] = [
    { title: "Latency Numbers Every Programmer Should Know", url: "https://gist.github.com/jboner/2841832", about: "The table behind the latency tab." },
    { title: "Interactive latency numbers (Colin Scott)", url: "https://colin-scott.github.io/personal_website/research/interactive_latency.html", about: "How those numbers changed over the years." },
    { title: "Google SRE book: availability table", url: "https://sre.google/sre-book/availability-table/", about: "Allowed downtime for each number of nines." },
    { title: "M/M/c queue", url: "https://en.wikipedia.org/wiki/M/M/c_queue", about: "The queueing model used for latency and the Erlang C formula." },
    { title: "Little's law", url: "https://en.wikipedia.org/wiki/Little%27s_law", about: "L = λ W." },
    { title: "Che, Tung, Wang: Hierarchical web caching systems", url: "https://doi.org/10.1109/JSAC.2002.801752", about: "The approximation used for the LRU hit rate." },
    { title: "AWS Builders' Library: timeouts, retries and backoff with jitter", url: "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/", about: "Why retries can make an outage worse." },
    { title: "Martin Fowler: Circuit Breaker", url: "https://martinfowler.com/bliki/CircuitBreaker.html", about: "Stop calling a failing service." },
    { title: "Martin Fowler: CQRS", url: "https://martinfowler.com/bliki/CQRS.html", about: "Separate models for reading and writing." },
    { title: "Azure architecture: cache-aside pattern", url: "https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside", about: "Load data into the cache on demand." },
    { title: "Consistent hashing (Karger et al.)", url: "https://en.wikipedia.org/wiki/Consistent_hashing", about: "Add a node and move only a small part of the keys." },
    { title: "Designing Data-Intensive Applications", url: "https://dataintensive.net/", about: "Replication, partitioning, and the trade-offs behind them." },
    { title: "System Design Primer", url: "https://github.com/donnemartin/system-design-primer", about: "Free study guide with the classic interview designs." },
];
