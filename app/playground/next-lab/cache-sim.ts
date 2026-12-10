// A simulated server cache for "use cache": hits, misses, stale data, tags and the two ways to invalidate them.
//
// Based on 01-app/01-getting-started/08-caching.md, 09-revalidating.md, and in 03-api-reference/:
// 01-directives/use-cache.md (needs cacheComponents: true; arguments become part of the cache key),
// 04-functions/cacheLife.md (profiles: stale / revalidate / expire), revalidateTag.md and updateTag.md.
// Simplified: one clock in seconds, one tag, and the client-side "stale" time is left out.
import type { Cfg, Switch } from "./types";

export type Life = "seconds" | "minutes" | "hours" | "days" | "weeks" | "max";

/** revalidate and expire in seconds, from the cacheLife table in the docs */
export const LIFE: Record<Life, { revalidate: number; expire: number; label: string }> = {
    seconds: { revalidate: 1, expire: 60, label: "seconds (revalidate 1 s)" },
    minutes: { revalidate: 60, expire: 3600, label: "minutes (revalidate 1 min)" },
    hours: { revalidate: 3600, expire: 86400, label: "hours (revalidate 1 h)" },
    days: { revalidate: 86400, expire: 604800, label: "days (revalidate 1 day)" },
    weeks: { revalidate: 604800, expire: 2592000, label: "weeks (revalidate 1 week)" },
    max: { revalidate: 2592000, expire: 31536000, label: "max (revalidate 30 days)" },
};

export type Step = { kind: "req"; arg?: string } | { kind: "wait"; seconds: number } | { kind: "mutate" };

export type CacheCfg = { cached: boolean; life: Life; tagged: boolean; invalidate: "none" | "revalidateTag" | "updateTag" };

export type Outcome = "HIT" | "MISS" | "STALE" | "NOCACHE";

export type LogLine = { step: Step; label: string; outcome?: Outcome; data?: number; fresh?: boolean; text: string };

export const stepLabel = (s: Step) => (s.kind === "req" ? `Request${s.arg ? ` for "${s.arg}"` : ""}` : s.kind === "wait" ? `Wait ${fmtSeconds(s.seconds)}` : "Someone saves a change to the database");

export function fmtSeconds(n: number) {
    if (n % 86400 === 0) return `${n / 86400} day${n === 86400 ? "" : "s"}`;
    if (n % 3600 === 0) return `${n / 3600} hour${n === 3600 ? "" : "s"}`;
    if (n % 60 === 0) return `${n / 60} min`;
    return `${n} s`;
}

export function runCache(cfg: CacheCfg, steps: Step[]): LogLine[] {
    const life = LIFE[cfg.life];
    let now = 0;
    let db = 1;
    const store = new Map<string, { value: number; created: number; stale: boolean }>();
    const log: LogLine[] = [];
    for (const step of steps) {
        const label = stepLabel(step);
        if (step.kind === "wait") {
            now += step.seconds;
            log.push({ step, label, text: `The clock moves on. The database still has version ${db}.` });
        } else if (step.kind === "mutate") {
            db++;
            let text = `The database is now version ${db}.`;
            if (cfg.cached && cfg.tagged && cfg.invalidate === "revalidateTag") {
                store.forEach((e) => (e.stale = true));
                text += ' revalidateTag(…, "max") marked the cached entries stale.';
            } else if (cfg.cached && cfg.tagged && cfg.invalidate === "updateTag") {
                store.clear();
                text += " updateTag(…) threw the cached entries away.";
            } else if (cfg.cached) {
                text += " Nothing told the cache, so it still holds the old data.";
            }
            log.push({ step, label, text });
        } else {
            const key = step.arg ?? "-";
            const e = store.get(key);
            if (!cfg.cached) {
                log.push({ step, label, outcome: "NOCACHE", data: db, fresh: true, text: `No "use cache": the function runs every time and returns version ${db}.` });
            } else if (!e || now - e.created >= life.expire) {
                store.set(key, { value: db, created: now, stale: false });
                log.push({ step, label, outcome: "MISS", data: db, fresh: true, text: `Nothing usable in the cache. It ran the function, stored version ${db}, and made you wait.` });
            } else if (e.stale || now - e.created >= life.revalidate) {
                const old = e.value;
                store.set(key, { value: db, created: now, stale: false });
                log.push({ step, label, outcome: "STALE", data: old, fresh: old === db, text: `Served the cached version ${old} at once. A fresh copy (version ${db}) is built in the background.` });
            } else {
                log.push({ step, label, outcome: "HIT", data: e.value, fresh: e.value === db, text: `Served the cached version ${e.value} with no work.` });
            }
        }
    }
    return log;
}

export const outcomes = (log: LogLine[]) => log.filter((l) => l.outcome).map((l) => l.outcome as Outcome);

// ---------- the switches ----------

export type CacheScene = { id: string; title: string; switches: Switch[]; start?: Cfg; steps: Step[]; code: (cfg: Cfg) => string };

export const toCacheCfg = (c: Cfg): CacheCfg => ({ cached: c.cached !== "off", life: (c.life as Life) ?? "hours", tagged: c.tagged === "on", invalidate: (c.invalidate as CacheCfg["invalidate"]) ?? "none" });

const cachedSwitch: Switch = { id: "cached", label: 'Put "use cache" in getPosts', options: [{ value: "off", label: "off" }, { value: "on", label: "on" }] };
const lifeSwitch: Switch = { id: "life", label: "cacheLife profile", options: (Object.keys(LIFE) as Life[]).map((l) => ({ value: l, label: LIFE[l].label })) };
const tagSwitch: Switch = { id: "tagged", label: 'Add cacheTag("posts")', options: [{ value: "off", label: "off" }, { value: "on", label: "on" }] };
const invSwitch: Switch = {
    id: "invalidate",
    label: "After the change the Server Action calls",
    options: [
        { value: "none", label: "nothing" },
        { value: "revalidateTag", label: 'revalidateTag("posts", "max")' },
        { value: "updateTag", label: 'updateTag("posts")' },
    ],
};

const codeFor = (c: Cfg, argName?: string) => {
    const k = toCacheCfg(c);
    const lines = [`async function getPosts(${argName ?? ""}) {`];
    if (k.cached) lines.push(`  "use cache";`, `  cacheLife("${k.life}");`);
    if (k.cached && k.tagged) lines.push(`  cacheTag("posts");`);
    lines.push(`  return db.posts.find(${argName ?? ""});`, `}`);
    if (k.invalidate !== "none") lines.push("", `// in the Server Action, after saving:`, k.invalidate === "updateTag" ? `updateTag("posts");` : `revalidateTag("posts", "max");`);
    return lines.join("\n");
};

export const CACHE_SCENES: CacheScene[] = [
    { id: "basics", title: "Cache a function", switches: [cachedSwitch], steps: [{ kind: "req", arg: "ann" }, { kind: "req", arg: "ann" }, { kind: "req", arg: "bob" }], code: (c) => codeFor(c, "user") },
    { id: "life", title: "How long to keep it", switches: [lifeSwitch], start: { cached: "on", life: "minutes" }, steps: [{ kind: "req" }, { kind: "wait", seconds: 7200 }, { kind: "req" }], code: (c) => codeFor({ ...c, cached: "on" }) },
    { id: "update", title: "See your own change", switches: [tagSwitch, invSwitch], start: { cached: "on", life: "days" }, steps: [{ kind: "req" }, { kind: "mutate" }, { kind: "req" }], code: (c) => codeFor({ ...c, cached: "on", life: "days" }) },
    { id: "swr", title: "Keep pages fast", switches: [tagSwitch, invSwitch], start: { cached: "on", life: "days" }, steps: [{ kind: "req" }, { kind: "mutate" }, { kind: "req" }, { kind: "req" }], code: (c) => codeFor({ ...c, cached: "on", life: "days" }) },
];

export const cacheScene = (id: string): CacheScene => {
    const s = CACHE_SCENES.find((x) => x.id === id);
    if (!s) throw new Error(`no cache scene ${id}`);
    return s;
};
export const cacheCfgFor = (s: CacheScene, over: Cfg = {}): Cfg => {
    const out: Cfg = { cached: "on", life: "hours", tagged: "off", invalidate: "none" };
    if (s.id === "basics") out.cached = "off";
    for (const sw of s.switches) out[sw.id] = sw.options[0].value;
    return { ...out, ...s.start, ...over };
};
