import { fmtScore, type Entry, type Redis } from "../../redis-lab/engine";

const BADGE: Record<Entry["type"], string> = { string: "bg-sky-200 text-sky-900", list: "bg-emerald-200 text-emerald-900", hash: "bg-amber-200 text-amber-900", set: "bg-violet-200 text-violet-900", zset: "bg-rose-200 text-rose-900", stream: "bg-teal-200 text-teal-900" };
const chip = "rounded-lg border-2 border-border bg-card px-2 py-0.5 text-sm font-semibold";

function Value({ e }: { e: Entry }) {
    switch (e.type) {
        case "string":
            return <code className="break-all text-sm">{JSON.stringify(e.v)}</code>;
        case "list":
            return (
                <div className="flex flex-wrap items-center gap-1">
                    <span className="text-xs font-bold text-primary">head →</span>
                    {e.v.map((x, i) => (
                        <span key={i} className={chip}>
                            {x}
                        </span>
                    ))}
                    <span className="text-xs font-bold text-primary">← tail</span>
                </div>
            );
        case "hash":
            return (
                <table className="text-sm">
                    <tbody>
                        {[...e.v].map(([f, v]) => (
                            <tr key={f}>
                                <td className="pr-3 font-bold">{f}</td>
                                <td>{v}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        case "set":
            return (
                <div className="flex flex-wrap gap-1">
                    {[...e.v].sort().map((x) => (
                        <span key={x} className={chip}>
                            {x}
                        </span>
                    ))}
                </div>
            );
        case "zset":
            return (
                <ol className="text-sm">
                    {[...e.v]
                        .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
                        .map(([m, s], i) => (
                            <li key={m} className="flex gap-2">
                                <span className="w-5 text-right text-muted-foreground">{i}</span>
                                <span className="font-bold">{m}</span>
                                <span className="text-muted-foreground">score {fmtScore(s)}</span>
                            </li>
                        ))}
                </ol>
            );
        case "stream":
            return (
                <ul className="text-sm">
                    {e.v.map((x) => (
                        <li key={x.id}>
                            <code className="text-muted-foreground">{x.id}</code> {x.fields.join(" ")}
                        </li>
                    ))}
                </ul>
            );
    }
}

/** The whole Redis: the clock, every key with its type and time to live, and pub/sub. */
export function RedisView({ r }: { r: Redis }) {
    const keys = r.keys();
    return (
        <>
            <section className="card-pop flex flex-wrap items-center gap-4 p-3" aria-live="polite">
                <div className="text-center">
                    <p className="text-xs font-bold uppercase text-muted-foreground">Clock</p>
                    <p className="text-3xl font-extrabold">{r.now}s</p>
                </div>
                <div className="min-w-0 flex-1 text-sm">
                    {r.lastCost ? (
                        <>
                            <p className="font-semibold">
                                Last command: <code>{r.lastCost.cmd}</code>
                            </p>
                            <p className="text-muted-foreground">⏱ {r.lastCost.cost}</p>
                        </>
                    ) : (
                        <p className="text-muted-foreground">Type a command. Time only passes when you type <code>wait 10</code>, so you can watch keys expire.</p>
                    )}
                </div>
                <p className="text-sm font-semibold">{keys.length} key{keys.length === 1 ? "" : "s"}</p>
            </section>

            {keys.length === 0 && <p className="card-pop p-4 text-sm italic text-muted-foreground">The database is empty. Try SET greeting hello.</p>}
            {keys.map((k) => {
                const e = r.get(k)!;
                const ttl = r.ttlOf(k);
                return (
                    <section key={k} className="card-pop p-3">
                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                            <code className="font-bold">{k}</code>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${BADGE[e.type]}`}>{e.type}</span>
                            {ttl >= 0 && <span className="ml-auto text-xs font-bold text-coral">⏳ expires in {ttl}s</span>}
                        </div>
                        <Value e={e} />
                        {ttl >= 0 && (
                            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                                <div className="h-full bg-coral" style={{ width: `${Math.min(100, (ttl / Math.max(ttl, 60)) * 100)}%` }} />
                            </div>
                        )}
                    </section>
                );
            })}

            {(Object.keys(r.subscribers).length > 0 || r.messages.length > 0) && (
                <section className="card-pop p-3">
                    <h3 className="mb-1 text-sm font-bold">📣 Pub/sub</h3>
                    {Object.entries(r.subscribers).map(([ch, who]) => (
                        <p key={ch} className="text-sm">
                            <code className="font-bold">{ch}</code>: {who.join(", ")}
                        </p>
                    ))}
                    {r.messages.slice(-5).map((m, i) => (
                        <p key={i} className="text-xs text-muted-foreground">
                            📨 <code>{m.channel}</code> “{m.text}” → {m.to.length ? m.to.join(", ") : "nobody was listening"}
                        </p>
                    ))}
                </section>
            )}
        </>
    );
}
