import type { Kafka } from "../../kafka-lab/engine";

const COLORS = ["bg-sky-200", "bg-emerald-200", "bg-amber-200", "bg-violet-200", "bg-rose-200", "bg-teal-200"];
const color = (key: string | null) => (key === null ? "bg-muted" : COLORS[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]);

/** The whole cluster: brokers, every partition's log with offsets, and the consumer groups. */
export function KafkaView({ k }: { k: Kafka }) {
    const topics = [...k.topics.values()];
    const groups = [...k.groups.values()];
    return (
        <>
            <section className="card-pop p-3" aria-live="polite">
                <h3 className="mb-1.5 text-sm font-bold">🖥 Brokers</h3>
                <div className="flex flex-wrap gap-2">
                    {k.brokers.map((b) => (
                        <span key={b.id} className={`rounded-lg border-2 border-border px-3 py-1 text-sm font-bold ${b.up ? "bg-emerald-200 text-emerald-900" : "bg-rose-200 text-rose-900 line-through"}`}>
                            broker {b.id} {b.up ? "UP" : "DOWN"}
                        </span>
                    ))}
                </div>
                {k.events.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{k.events[k.events.length - 1]}</p>}
            </section>

            {topics.length === 0 && <p className="card-pop p-4 text-sm italic text-muted-foreground">No topics yet. Try: create-topic orders 3</p>}
            {topics.map((t) => (
                <section key={t.name} className="card-pop p-3">
                    <h3 className="mb-1.5 flex flex-wrap items-center gap-2 text-sm font-bold">
                        <code>{t.name}</code>
                        <span className="text-xs font-semibold text-muted-foreground">
                            {t.partitions.length} partition{t.partitions.length === 1 ? "" : "s"} · replication {t.replication}
                        </span>
                    </h3>
                    <div className="space-y-2">
                        {t.partitions.map((p) => (
                            <div key={p.id}>
                                <p className="text-xs font-bold text-muted-foreground">
                                    p{p.id} · leader {p.leader ?? "NONE"} · in sync [{p.isr.join(",")}]
                                </p>
                                <div className="flex flex-wrap items-center gap-1">
                                    {p.start > 0 && <span className="text-xs text-muted-foreground">⋯ deleted up to {p.start - 1}</span>}
                                    {p.log.length === 0 && <span className="text-xs italic text-muted-foreground">empty</span>}
                                    {p.log.map((m) => (
                                        <span key={m.offset} title={`key ${m.key ?? "none"}`} className={`rounded-md border-2 border-border px-1.5 py-0.5 text-xs font-semibold ${color(m.key)}`}>
                                            <span className="text-[10px] text-muted-foreground">{m.offset}</span> {m.value}
                                        </span>
                                    ))}
                                    <span className="text-xs text-muted-foreground">→ next {k.end(p)}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            ))}

            {groups.map((g) => (
                <section key={g.id} className="card-pop p-3">
                    <h3 className="mb-1 text-sm font-bold">
                        👥 group <code>{g.id}</code> <span className="text-xs font-semibold text-muted-foreground">reads {g.topic}</span>
                    </h3>
                    {g.members.length === 0 && <p className="text-xs italic text-muted-foreground">no members</p>}
                    {g.members.map((m) => (
                        <p key={m.id} className="text-sm">
                            <span className="font-bold">{m.id}</span>: {m.parts.length ? m.parts.map((p) => `p${p} (at ${m.pos[p]})`).join(", ") : <em className="text-muted-foreground">idle</em>}
                        </p>
                    ))}
                    <p className="mt-1 text-xs text-muted-foreground">
                        committed: {Object.keys(g.committed).length ? Object.entries(g.committed).map(([p, o]) => `p${p}→${o}`).join(", ") : "nothing yet"}
                    </p>
                </section>
            ))}
        </>
    );
}
