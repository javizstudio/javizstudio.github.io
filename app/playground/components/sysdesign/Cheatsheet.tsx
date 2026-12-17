"use client";

import { NINES, fmtDowntime, parallel, series } from "../../system-design-lab/avail";
import { KIND_ORDER, KINDS, LATENCY_REFS, REFERENCES } from "../../system-design-lab/config";

const fmtNs = (ns: number) => (ns < 1000 ? `${ns} ns` : ns < 1e6 ? `${ns / 1000} µs` : ns < 1e9 ? `${ns / 1e6} ms` : `${ns / 1e9} s`);

const PATTERNS: { name: string; text: string }[] = [
    { name: "Cache-aside", text: "The app asks the cache. On a miss it reads the database, then stores the answer in the cache. The most common pattern. Watch out for stale data and stampedes." },
    { name: "Write-through", text: "Writes go to the cache and the database together, so the cache is never stale. Writes are a bit slower. Pairs well with read-heavy data." },
    { name: "Write-behind", text: "Writes go to the cache first and reach the database later. Fast, but a crash can lose data. Use a queue or a log to be safe." },
    { name: "CQRS-lite", text: "Send writes to the primary and reads to replicas or a read store. Simple version of splitting the write model and the read model. Mind the replication lag." },
    { name: "Queue-based load leveling", text: "Put a queue between a bursty producer and a slower consumer. The queue absorbs the spike. Workers must be faster than the average rate." },
    { name: "Fan-out on write", text: "On a new post, copy it to every follower's feed now. Reads are cheap, writes are costly. Good when reads dominate and followers are few." },
    { name: "Fan-out on read", text: "Build the feed when it is opened, by reading everyone you follow. Writes are cheap, reads are costly. Used for accounts with millions of followers." },
    { name: "Sharding", text: "Split data by a key over many databases. Choose a key with many values and an even spread. Add shards with consistent hashing to move few keys." },
    { name: "Circuit breaker", text: "After many failures, stop calling a service for a while and answer with a fallback. Retry with backoff and jitter, with a limit." },
    { name: "Rate limiting", text: "Allow only N requests per second per client (token bucket or sliding window) and answer 429 for the rest. Protects shared capacity." },
];

const FORMULAS: { name: string; formula: string; note: string }[] = [
    { name: "Utilisation", formula: "ρ = λ · S / c", note: "λ requests per second, S mean service time, c servers (an app server has a thread pool, a database has concurrent queries). Stay under about 70%." },
    { name: "Erlang C (M/M/c)", formula: "C(c, a) = [a^c / c! · c/(c−a)] / [Σ_{k<c} a^k/k! + a^c / c! · c/(c−a)],  a = λ S", note: "The chance that a request has to wait. The game uses it for every component." },
    { name: "Wait and time in system", formula: "Wq = C / (c μ − λ),   W = S + Wq,   P(wait > t) = C · e^{−(c μ − λ) t}", note: "With c = 1: W = 1/(μ − λ). Latency climbs steeply as ρ approaches 1." },
    { name: "Little's law", formula: "L = λ · W", note: "The average number of requests in the system equals arrival rate times time spent. Slow dependencies hold threads: more W, more L." },
    { name: "Availability in series", formula: "A = A₁ · A₂ · …", note: "Every part must work. More parts, lower availability." },
    { name: "Availability in parallel", formula: "A = 1 − (1 − A₁)(1 − A₂) …", note: "Redundant parts. Down only if all are down. Needs spare capacity to be true." },
    { name: "LRU hit rate under Zipf (Che)", formula: "Σ_k (1 − e^{−p_k T}) = C,   hit = Σ_k p_k (1 − e^{−p_k T})", note: "p_k is the chance of key k, C the cache size, T the characteristic time. Zipf: p_k ∝ 1/k^s." },
    { name: "TTL and hits", formula: "hit_k = m / (1 + m),   m = r_k · TTL", note: "A key asked r_k times a second is fetched once per TTL and then hit about r_k · TTL times." },
    { name: "Retry amplification", formula: "load × (1 + p + p² + … + p^R)", note: "p is the chance that one attempt fails, R the retries. Backoff with jitter spreads the extra load over time." },
    { name: "Stale reads", formula: "P(stale) = Σ_k q_k (1 − e^{−w_k · lag})", note: "A read of key k is stale if the key was written within the replica lag." },
    { name: "Back of the envelope", formula: "per second = per month / (30 · 86,400)", note: "Storage per year = items per month × 12 × bytes. Bandwidth = requests per second × bytes × 8." },
];

export default function Cheatsheet() {
    const ex2 = series(0.999, 0.999);
    const ex3 = parallel(0.99, 0.99);
    return (
        <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-2">
            <section className="card-pop p-4">
                <h2 className="mb-2 text-lg font-bold">⏱ Latency numbers</h2>
                <table className="w-full text-sm">
                    <tbody>
                        {LATENCY_REFS.map((l) => (
                            <tr key={l.what} className="border-b border-border last:border-0">
                                <td className="py-1 pr-2">{l.what}</td>
                                <td className="py-1 text-right font-mono font-bold">{fmtNs(l.ns)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p className="mt-2 text-xs text-muted-foreground">Orders of magnitude from the well known list by Jeff Dean and Peter Norvig. Memory is thousands of times faster than a round trip, and a round trip across oceans is a hundred times slower than inside a data centre. The game keeps those proportions.</p>
            </section>

            <section className="card-pop p-4">
                <h2 className="mb-2 text-lg font-bold">9️⃣ Availability: the nines</h2>
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-xs text-muted-foreground">
                            <th className="pb-1">Availability</th>
                            <th className="pb-1">Down per year</th>
                            <th className="pb-1">Down per month</th>
                        </tr>
                    </thead>
                    <tbody>
                        {NINES.map((n) => (
                            <tr key={n.label} className="border-b border-border last:border-0">
                                <td className="py-1 font-mono font-bold">{n.label}</td>
                                <td className="py-1">{fmtDowntime(n.perYear)}</td>
                                <td className="py-1">{fmtDowntime(n.perMonth)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <p className="mt-2 text-xs text-muted-foreground">
                    Two parts of 99.9% in series: <strong>{(ex2 * 100).toFixed(4)}%</strong>. Two parts of 99% in parallel: <strong>{(ex3 * 100).toFixed(2)}%</strong>. One region as a whole is assumed to be 99.95%, so a single region can not reach 99.99%. The numbers use 365-day years.
                </p>
            </section>

            <section className="card-pop p-4 lg:col-span-2">
                <h2 className="mb-2 text-lg font-bold">🧮 Formulas the game uses</h2>
                <dl className="grid gap-3 md:grid-cols-2">
                    {FORMULAS.map((f) => (
                        <div key={f.name}>
                            <dt className="font-semibold">{f.name}</dt>
                            <dd className="rounded-lg bg-background px-2 py-1 font-mono text-[12.5px]">{f.formula}</dd>
                            <dd className="text-xs text-muted-foreground">{f.note}</dd>
                        </div>
                    ))}
                </dl>
                <p className="mt-3 text-xs text-muted-foreground">Percentiles: each component is treated as a gamma shaped delay with the right mean and variance, and the parts are added along the request path. This is an approximation, so the p99 is a model value, not a measurement.</p>
            </section>

            <section className="card-pop p-4 lg:col-span-2">
                <h2 className="mb-2 text-lg font-bold">🧰 Patterns</h2>
                <dl className="grid gap-3 md:grid-cols-2">
                    {PATTERNS.map((p) => (
                        <div key={p.name}>
                            <dt className="font-semibold">{p.name}</dt>
                            <dd className="text-sm">{p.text}</dd>
                        </div>
                    ))}
                </dl>
            </section>

            <section className="card-pop p-4 lg:col-span-2">
                <h2 className="mb-1 text-lg font-bold">🎛 Game values (illustrative, not vendor numbers)</h2>
                <p className="mb-2 text-xs text-muted-foreground">One unit is one simple read. Prices are dollars per month per instance. These live in one config file in the code.</p>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs text-muted-foreground">
                                <th className="pb-1">Component</th>
                                <th className="pb-1">Capacity per instance</th>
                                <th className="pb-1">Base latency</th>
                                <th className="pb-1">Price</th>
                                <th className="pb-1">Availability</th>
                            </tr>
                        </thead>
                        <tbody>
                            {KIND_ORDER.filter((k) => k !== "client").map((k) => (
                                <tr key={k} className="border-b border-border last:border-0">
                                    <td className="py-1">
                                        {KINDS[k].icon} {KINDS[k].label}
                                    </td>
                                    <td className="py-1 font-mono">{KINDS[k].cap.toLocaleString("en-US")}/s</td>
                                    <td className="py-1 font-mono">{KINDS[k].baseMs} ms</td>
                                    <td className="py-1 font-mono">{KINDS[k].price ? `$${KINDS[k].price}` : "per call"}</td>
                                    <td className="py-1 font-mono">{(KINDS[k].avail * 100).toFixed(KINDS[k].avail >= 0.9999 ? 3 : 2)}%</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            <section className="card-pop p-4 lg:col-span-2">
                <h2 className="mb-2 text-lg font-bold">🔗 Read more</h2>
                <ul className="grid gap-2 md:grid-cols-2">
                    {REFERENCES.map((r) => (
                        <li key={r.url} className="text-sm">
                            <a href={r.url} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
                                {r.title}
                            </a>
                            <span className="block text-xs text-muted-foreground">{r.about}</span>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
