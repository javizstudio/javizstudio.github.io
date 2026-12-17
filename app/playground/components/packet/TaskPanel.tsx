"use client";

import { useMemo, useState, type ReactNode } from "react";
import { rng } from "../../packet-quest/bits";
import { switchForward } from "../../packet-quest/net";
import { commandProgress, routeProbes, tcpQuestions, type Answer, type Cfg, type RouteRow, type Task } from "../../packet-quest/tasks";
import { segText } from "../../packet-quest/tcp";

export type ConfigTest = { ok: boolean; text: string };

const optBtn = "min-h-10 rounded-xl border-2 px-3 py-1.5 text-left text-sm font-semibold transition-colors";
const field = "w-full rounded-lg border-2 border-border bg-background px-2 py-1.5 font-mono text-sm";

function shuffled<T>(items: readonly T[], seed: number): T[] {
    const a = [...items];
    const r = rng(seed);
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.length > 1 && a.every((x, i) => x === items[i])) a.push(a.shift()!);
    return a;
}

function Pick({ task, answer, setAnswer, off }: { task: Extract<Task, { kind: "pick" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean }) {
    const picks = answer.picks ?? [];
    return (
        <div className="space-y-4">
            {task.items.map((it, i) => (
                <fieldset key={i} className="space-y-1.5" disabled={off}>
                    <legend className="mb-1 text-sm font-bold">
                        {i + 1}. {it.q}
                    </legend>
                    <div className="flex flex-wrap gap-2">
                        {it.options.map((o, j) => (
                            <button key={o} type="button" aria-pressed={picks[i] === j} onClick={() => setAnswer({ picks: Object.assign([...picks], { [i]: j }) })} className={`${optBtn} ${picks[i] === j ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}>
                                {o}
                            </button>
                        ))}
                    </div>
                </fieldset>
            ))}
        </div>
    );
}

function TcpSeq({ task, answer, setAnswer, off }: { task: Extract<Task, { kind: "tcpseq" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean }) {
    const qs = useMemo(() => tcpQuestions(task), [task]);
    const picks = answer.picks ?? [];
    return (
        <div className="space-y-4">
            {qs.map((q, i) => (
                <fieldset key={i} disabled={off} className="space-y-1.5">
                    <legend className="mb-1 text-sm font-bold">
                        Step {i + 1}: the next segment is sent by the {q.correct.from === "C" ? "client" : "server"}.
                    </legend>
                    {q.context.length > 0 && (
                        <ol className="rounded-lg bg-[#0f172a] p-2 font-mono text-[12px] text-[#cbd5e1]">
                            {q.context.slice(-6).map((s) => (
                                <li key={s.i} className={s.lost ? "text-[#fca5a5]" : ""}>
                                    {s.t} ms {s.from === "C" ? "client → server" : "server → client"}: {segText(s)}
                                    {s.lost ? "  ✖ lost" : ""}
                                    {s.retrans ? "  (again)" : ""}
                                </li>
                            ))}
                        </ol>
                    )}
                    <div className="grid gap-2 sm:grid-cols-3">
                        {q.options.map((o, j) => (
                            <button key={o} type="button" aria-pressed={picks[i] === j} onClick={() => setAnswer({ picks: Object.assign([...picks], { [i]: j }) })} className={`${optBtn} font-mono !text-[12.5px] ${picks[i] === j ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}>
                                {o}
                            </button>
                        ))}
                    </div>
                </fieldset>
            ))}
        </div>
    );
}

function Order({ task, answer, setAnswer, off, seed }: { task: Extract<Task, { kind: "order" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean; seed: number }) {
    const order = answer.order ?? [];
    const pool = useMemo(() => shuffled(task.items, seed), [task.items, seed]);
    const left = pool.filter((p) => !order.includes(p));
    const [over, setOver] = useState<number | null>(null);

    function place(label: string, at: number | null) {
        const without = order.filter((x) => x !== label);
        const idx = at === null ? without.length : Math.min(at, without.length);
        without.splice(idx, 0, label);
        setAnswer({ order: without });
    }
    function drop(e: React.DragEvent, at: number | null) {
        e.preventDefault();
        setOver(null);
        const label = e.dataTransfer.getData("text/plain");
        if (label && task.items.includes(label)) place(label, at);
    }
    const drag = (label: string) => (e: React.DragEvent) => e.dataTransfer.setData("text/plain", label);

    return (
        <div className="space-y-3">
            <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, null)} className="min-h-24 space-y-1.5 rounded-xl border-2 border-dashed border-border bg-background p-2" aria-label="Your stack, outermost first">
                {order.length === 0 && <p className="p-2 text-sm text-muted-foreground">Your stack is empty. Tap a piece below, or drag it here. The first piece is the outermost.</p>}
                {order.map((o, i) => (
                    <div
                        key={o}
                        draggable={!off}
                        onDragStart={drag(o)}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setOver(i);
                        }}
                        onDragLeave={() => setOver(null)}
                        onDrop={(e) => {
                            e.stopPropagation();
                            drop(e, i);
                        }}
                        className={`flex items-center gap-2 rounded-lg border-2 bg-card px-2 py-1.5 text-sm font-semibold ${over === i ? "border-primary" : "border-border"}`}
                        style={{ marginLeft: Math.min(i, 5) * 10 }}
                    >
                        <span className="w-5 text-muted-foreground">{i + 1}</span>
                        <span className="flex-1">{o}</span>
                        <button type="button" disabled={off} onClick={() => setAnswer({ order: order.filter((x) => x !== o) })} aria-label={`Remove ${o}`} className="min-h-8 min-w-8 rounded-full hover:bg-accent">
                            ✕
                        </button>
                    </div>
                ))}
            </div>
            <div className="flex flex-wrap gap-2" aria-label="Pieces">
                {left.map((p) => (
                    <button key={p} type="button" disabled={off} draggable={!off} onDragStart={drag(p)} onClick={() => place(p, null)} className={`${optBtn} cursor-grab border-border bg-card hover:bg-accent`}>
                        {p}
                    </button>
                ))}
                {left.length === 0 && <p className="text-sm text-muted-foreground">All pieces placed. Drag in the stack to change the order.</p>}
            </div>
        </div>
    );
}

function Mark({ task, answer, setAnswer, off }: { task: Extract<Task, { kind: "mark" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean }) {
    const marks = answer.marks ?? [];
    return (
        <ul className="space-y-2">
            {task.items.map((it, i) => (
                <li key={i}>
                    <label className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border-2 px-3 py-2 ${marks[i] ? "border-coral bg-coral/20" : "border-border bg-card"}`}>
                        <input type="checkbox" disabled={off} checked={!!marks[i]} onChange={() => setAnswer({ marks: task.items.map((_, k) => (k === i ? !marks[k] : !!marks[k])) })} className="size-5" />
                        <span className="font-mono text-base tracking-wider">{it.text}</span>
                        <span className="text-xs text-muted-foreground">{marks[i] ? "damaged" : "looks fine"}</span>
                    </label>
                </li>
            ))}
        </ul>
    );
}

function Ports({ task, answer, setAnswer, off }: { task: Extract<Task, { kind: "ports" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean }) {
    const ports = answer.ports ?? task.frames.map(() => []);
    const tables = useMemo(() => {
        const out: Record<string, number>[] = [];
        let t = task.table;
        for (const f of task.frames) {
            out.push(t);
            t = switchForward(t, task.ports, f.inPort, task.names[f.src] ?? f.src, task.names[f.dst] ?? f.dst).table;
        }
        return out;
    }, [task]);
    return (
        <div className="space-y-4">
            {task.frames.map((f, i) => (
                <fieldset key={i} disabled={off} className="rounded-xl border-2 border-border bg-card p-3">
                    <legend className="px-1 text-sm font-bold">
                        Frame {i + 1}: {f.src} → {f.dst === "ALL" ? "everyone (broadcast)" : f.dst}, arrives on port {f.inPort}
                    </legend>
                    <p className="mb-2 font-mono text-[12px] text-muted-foreground">
                        Table now: {Object.keys(tables[i]).length ? Object.entries(tables[i]).map(([m, p]) => `${m}→port ${p}`).join(", ") : "empty"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {Array.from({ length: task.ports }, (_, k) => k + 1).map((p) => {
                            const on = (ports[i] ?? []).includes(p);
                            return (
                                <button key={p} type="button" aria-pressed={on} onClick={() => setAnswer({ ports: task.frames.map((_, k) => (k === i ? (on ? (ports[k] ?? []).filter((x) => x !== p) : [...(ports[k] ?? []), p]) : (ports[k] ?? []))) })} className={`${optBtn} min-w-20 text-center ${on ? "border-primary bg-primary/15" : "border-border bg-background hover:bg-accent"}`}>
                                    {on ? "✔ " : ""}port {p}
                                </button>
                            );
                        })}
                    </div>
                </fieldset>
            ))}
        </div>
    );
}

function Config({ task, answer, setAnswer, off, tests, onTest }: { task: Extract<Task, { kind: "config" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean; tests: ConfigTest[]; onTest: () => void }) {
    const cfg = answer.cfg ?? task.start;
    function edit(id: string, key: keyof Cfg, v: string) {
        setAnswer({ cfg: { ...cfg, [id]: { ...cfg[id], [key]: v } } });
    }
    return (
        <div className="space-y-3">
            {task.hosts.map((id) => (
                <fieldset key={id} disabled={off} className="rounded-xl border-2 border-border bg-card p-3">
                    <legend className="px-1 text-sm font-bold">{id === "PC3" ? "📱 Laptop" : id === "PC2" ? "🖥 PC2" : `💻 ${id}`} network settings</legend>
                    <div className="grid gap-2 sm:grid-cols-3">
                        {(
                            [
                                ["ip", "IP address", "192.168.1.x"],
                                ["mask", "Subnet mask", "255.255.255.0"],
                                ["gw", "Default gateway", "192.168.1.1"],
                            ] as const
                        ).map(([k, label, ph]) => (
                            <label key={k} className="text-xs font-semibold">
                                {label}
                                <input value={cfg[id]?.[k] ?? ""} onChange={(e) => edit(id, k, e.target.value)} placeholder={ph} inputMode="decimal" autoCapitalize="off" spellCheck={false} className={`${field} mt-0.5`} />
                            </label>
                        ))}
                    </div>
                </fieldset>
            ))}
            <button type="button" onClick={onTest} disabled={off} className="min-h-10 rounded-full border-2 border-border bg-card px-4 font-semibold hover:bg-accent">
                📡 Test with ping
            </button>
            {tests.length > 0 && (
                <ul className="space-y-1 text-sm">
                    {tests.map((t, i) => (
                        <li key={i} className={t.ok ? "text-[#15803d]" : "text-[#b91c1c]"}>
                            {t.ok ? "✅" : "❌"} {t.text}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function Routes({ task, answer, setAnswer, off }: { task: Extract<Task, { kind: "routes" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean }) {
    const rows = answer.rows ?? task.start;
    const probe = routeProbes(task, rows);
    const set = (next: RouteRow[]) => setAnswer({ rows: next });
    return (
        <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border-2 border-border bg-card">
                <table className="w-full min-w-[22rem] border-collapse text-sm">
                    <thead>
                        <tr className="text-left text-xs text-muted-foreground">
                            <th className="px-2 py-1">Destination network</th>
                            <th className="px-2 py-1">Prefix</th>
                            <th className="px-2 py-1">Next hop</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        {task.connected.map((c) => (
                            <tr key={c.iface} className="text-muted-foreground">
                                <td className="px-2 py-1 font-mono">{c.cidr.split("/")[0]}</td>
                                <td className="px-2 py-1 font-mono">/{c.cidr.split("/")[1]}</td>
                                <td className="px-2 py-1">directly connected ({c.iface})</td>
                                <td />
                            </tr>
                        ))}
                        {rows.map((r, i) => (
                            <tr key={i}>
                                {(["dest", "prefix", "via"] as const).map((k) => (
                                    <td key={k} className="px-1 py-1">
                                        <input disabled={off} aria-label={`Route ${i + 1} ${k}`} value={r[k]} onChange={(e) => set(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} placeholder={k === "dest" ? "10.3.0.0" : k === "prefix" ? "16" : "172.16.0.2"} inputMode="decimal" spellCheck={false} className={field} />
                                    </td>
                                ))}
                                <td>
                                    <button type="button" disabled={off} onClick={() => set(rows.filter((_, j) => j !== i))} aria-label={`Remove route ${i + 1}`} className="min-h-8 min-w-8 rounded-full hover:bg-accent">
                                        ✕
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <button type="button" disabled={off} onClick={() => set([...rows, { dest: "", prefix: "", via: "" }])} className="min-h-10 rounded-full border-2 border-border bg-card px-4 font-semibold hover:bg-accent">
                + Add a route
            </button>
            <div className="rounded-xl bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                <p className="mb-1 font-bold text-[#93c5fd]">Test packets</p>
                {probe.error ? (
                    <p className="text-[#fca5a5]">{probe.error}</p>
                ) : (
                    <ul className="space-y-0.5">
                        {probe.results.map((r) => (
                            <li key={r.dst} className={r.ok ? "text-[#86efac]" : "text-[#fde68a]"}>
                                {r.ok ? "✅" : "⚠"} {r.dst} {r.got}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}

function Typed({ task, answer, setAnswer, off, onSubmit }: { task: Extract<Task, { kind: "type" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean; onSubmit: () => void }) {
    return (
        <label className="block text-sm font-bold">
            {task.prompt}
            <div className="mt-1 flex items-center gap-2">
                <input
                    value={answer.text ?? ""}
                    disabled={off}
                    onChange={(e) => setAnswer({ text: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && onSubmit()}
                    placeholder={task.placeholder}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className={`${field} max-w-md !text-base`}
                />
                {task.unit && <span className="text-muted-foreground">{task.unit}</span>}
            </div>
        </label>
    );
}

function TerminalTask({ task, answer, setAnswer, off, terminal, onSubmit }: { task: Extract<Task, { kind: "terminal" }>; answer: Answer; setAnswer: (a: Answer) => void; off: boolean; terminal: ReactNode; onSubmit: () => void }) {
    const done = commandProgress(task, answer.cmds ?? []);
    return (
        <div className="space-y-3">
            <ul className="space-y-1 text-sm">
                {task.need.map((n, i) => (
                    <li key={n} className={done[i] ? "text-[#15803d]" : ""}>
                        {done[i] ? "✅" : "⬜"} Run <code className="rounded bg-muted px-1 font-mono">{n.split("|")[0]}</code>
                    </li>
                ))}
            </ul>
            {terminal}
            {task.ask && (
                <label className="block text-sm font-bold">
                    {task.ask.q}
                    <input value={answer.ask ?? ""} disabled={off} onChange={(e) => setAnswer({ ...answer, ask: e.target.value })} onKeyDown={(e) => e.key === "Enter" && onSubmit()} placeholder="your answer" autoCapitalize="off" spellCheck={false} className={`${field} mt-1 max-w-md !text-base`} />
                </label>
            )}
        </div>
    );
}

export function TaskPanel(p: { task: Task; answer: Answer; setAnswer: (a: Answer) => void; off: boolean; seed: number; terminal?: ReactNode; tests: ConfigTest[]; onTest: () => void; onSubmit: () => void }) {
    const { task, answer, setAnswer, off } = p;
    const c = { answer, setAnswer, off };
    return (
        <div className="space-y-3">
            {task.kind !== "type" && <p className="text-sm font-bold">{task.prompt}</p>}
            {task.kind === "pick" && <Pick task={task} {...c} />}
            {task.kind === "tcpseq" && <TcpSeq task={task} {...c} />}
            {task.kind === "order" && <Order task={task} {...c} seed={p.seed} />}
            {task.kind === "type" && <Typed task={task} {...c} onSubmit={p.onSubmit} />}
            {task.kind === "mark" && <Mark task={task} {...c} />}
            {task.kind === "ports" && <Ports task={task} {...c} />}
            {task.kind === "config" && <Config task={task} {...c} tests={p.tests} onTest={p.onTest} />}
            {task.kind === "routes" && <Routes task={task} {...c} />}
            {task.kind === "terminal" && <TerminalTask task={task} {...c} terminal={p.terminal} onSubmit={p.onSubmit} />}
        </div>
    );
}
