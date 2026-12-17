import { describe, show, type Spring } from "../../spring-integration/engine";

const KIND: Record<string, string> = { direct: "bg-sky-200 text-sky-900", queue: "bg-amber-200 text-amber-900", pubsub: "bg-violet-200 text-violet-900" };

/** The wiring (channels and the endpoints that listen on them), the last message trail, and what each handler received. */
export function SpringView({ s }: { s: Spring }) {
    const channels = [...s.channels.values()];
    const names = [...new Set(s.handled.map((h) => h.name))];
    return (
        <>
            {channels.length === 0 && <p className="card-pop p-4 text-sm italic text-muted-foreground">Nothing is wired yet. Try: channel orders</p>}
            {channels.map((c) => {
                const eps = s.endpointsOn(c.name);
                const taps = s.taps.filter((t) => t.channel === c.name);
                return (
                    <section key={c.name} className="card-pop p-3" aria-live="polite">
                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                            <code className="font-bold">{c.name}</code>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${KIND[c.kind]}`}>{c.kind}</span>
                            {c.kind === "queue" && <span className="text-xs font-semibold text-muted-foreground">{c.buffer.length}/{c.capacity} waiting</span>}
                        </div>
                        {c.kind === "queue" && c.buffer.length > 0 && (
                            <div className="mb-1.5 flex flex-wrap gap-1">
                                {c.buffer.map((m) => (
                                    <span key={m.id} className="rounded-md border-2 border-border bg-card px-1.5 py-0.5 text-xs font-semibold">
                                        #{m.id} {show(m.payload)}
                                    </span>
                                ))}
                            </div>
                        )}
                        {eps.length === 0 ? <p className="text-xs italic text-muted-foreground">no subscribers yet</p> : eps.map((e, i) => <p key={i} className="text-sm">↳ {describe(e)}</p>)}
                        {taps.map((t) => (
                            <p key={t.to} className="text-xs text-muted-foreground">
                                🔍 copy to {t.to}
                            </p>
                        ))}
                    </section>
                );
            })}

            {s.trace.length > 0 && (
                <section className="card-pop p-3">
                    <h3 className="mb-1 text-sm font-bold">🧭 Last message trail</h3>
                    {s.trace.map((t, i) => (
                        <p key={i} className="whitespace-pre text-xs">
                            {t}
                        </p>
                    ))}
                </section>
            )}

            {names.length > 0 && (
                <section className="card-pop p-3">
                    <h3 className="mb-1 text-sm font-bold">🏁 Received by handlers</h3>
                    {names.map((n) => (
                        <p key={n} className="text-sm">
                            <span className="font-bold">{n}</span>: {s.messagesOf(n).map((m) => show(m.payload)).join(", ")}
                        </p>
                    ))}
                </section>
            )}
        </>
    );
}
