// Kafka Lab: a small Kafka cluster you can type commands into: topics, partitions, keys, consumer groups, offsets,
// replication and broker failures. Keys are mapped to partitions with Kafka's real hash (murmur2). No React here.

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };

export type Msg = { offset: number; key: string | null; value: string };
export type Partition = { id: number; log: Msg[]; /** the first offset still kept (older ones were deleted) */ start: number; leader: number | null; replicas: number[]; isr: number[] };
export type Topic = { name: string; partitions: Partition[]; replication: number; minIsr: number; rr: number };
export type Member = { id: string; parts: number[]; /** the next offset this member will read, per partition */ pos: Record<number, number> };
export type Group = { id: string; topic: string; members: Member[]; /** offsets saved with commit: the next offset to read after a restart */ committed: Record<number, number>; /** how many times each "partition:offset" was handed out */ delivered: Record<string, number> };
export type Broker = { id: number; up: boolean };
export type Done = { cmd: string; args: string[]; ok: boolean; partition?: number; offset?: number; messages?: { partition: number; offset: number; key: string | null; value: string }[]; member?: string; group?: string };

/** Kafka's default key hash (murmur2). The partition is this hash, made positive, modulo the number of partitions. */
export function murmur2(data: Uint8Array): number {
    const length = data.length;
    const m = 0x5bd1e995;
    let h = 0x9747b28c ^ length;
    const length4 = length >> 2;
    for (let i = 0; i < length4; i++) {
        const i4 = i * 4;
        let k = (data[i4] & 0xff) + ((data[i4 + 1] & 0xff) << 8) + ((data[i4 + 2] & 0xff) << 16) + ((data[i4 + 3] & 0xff) << 24);
        k = Math.imul(k, m);
        k ^= k >>> 24;
        k = Math.imul(k, m);
        h = Math.imul(h, m);
        h ^= k;
    }
    const rest = length & ~3;
    switch (length % 4) {
        case 3:
            h ^= (data[rest + 2] & 0xff) << 16;
        // falls through
        case 2:
            h ^= (data[rest + 1] & 0xff) << 8;
        // falls through
        case 1:
            h ^= data[rest] & 0xff;
            h = Math.imul(h, m);
    }
    h ^= h >>> 13;
    h = Math.imul(h, m);
    h ^= h >>> 15;
    return h | 0;
}
export const partitionFor = (key: string, partitions: number) => (murmur2(new TextEncoder().encode(key)) & 0x7fffffff) % partitions;

const tokenize = (line: string): string[] => {
    const out: string[] = [];
    const re = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(\S+)/g;
    for (let m = re.exec(line); m; m = re.exec(line)) out.push((m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, "$1"));
    return out;
};

class Oops extends Error {}
const oops = (m: string): never => {
    throw new Oops(m);
};

export const COMMANDS = ["create-topic", "topics", "describe", "produce", "read", "join", "leave", "crash", "poll", "commit", "lag", "reset-offsets", "retention", "brokers", "kill-broker", "start-broker"];

export class Kafka {
    brokers: Broker[] = [1, 2, 3].map((id) => ({ id, up: true }));
    topics = new Map<string, Topic>();
    groups = new Map<string, Group>();
    history: Done[] = [];
    version = 0;
    /** the last few things that happened, for the picture */
    events: string[] = [];

    constructor(setup?: (k: Kafka) => void) {
        if (setup) {
            setup(this);
            this.history = [];
            this.events = [];
            this.version = 0;
        }
    }

    // ---------- reading state ----------
    topic(name: string) {
        return this.topics.get(name);
    }
    group(id: string) {
        return this.groups.get(id);
    }
    end(p: Partition) {
        return p.start + p.log.length;
    }
    count(cmd: string) {
        return this.history.filter((h) => h.cmd === cmd && h.ok).length;
    }
    last(cmd: string) {
        return [...this.history].reverse().find((h) => h.cmd === cmd);
    }
    /** all messages of a topic with the partition they sit in */
    allMessages(topic: string) {
        return (this.topic(topic)?.partitions ?? []).flatMap((p) => p.log.map((m) => ({ partition: p.id, ...m })));
    }
    lagOf(g: Group, p: Partition) {
        return this.end(p) - (g.committed[p.id] ?? p.start);
    }

    // ---------- commands ----------
    exec(line: string, opts: { sandbox?: boolean } = {}): { ok: boolean; lines: Line[] } {
        void opts;
        const words = tokenize(line);
        if (!words.length) return { ok: true, lines: [] };
        const cmd = words[0].toLowerCase();
        const args = words.slice(1);
        try {
            const fn = this.commands[cmd];
            if (!fn) return oops(`Unknown command "${cmd}". Try: ${COMMANDS.join(", ")}`);
            const lines: Line[] = [];
            const done: Done = { cmd, args, ok: true };
            fn(args, lines, done);
            this.history.push(done);
            this.version++;
            return { ok: true, lines };
        } catch (e) {
            if (!(e instanceof Oops)) throw e;
            this.history.push({ cmd, args, ok: false });
            this.version++;
            return { ok: false, lines: [{ kind: "err", text: e.message }] };
        }
    }

    private note(lines: Line[], text: string) {
        lines.push({ kind: "info", text });
        this.events = [...this.events.slice(-7), text];
    }

    private need(name: string | undefined, what: string): string {
        return name ?? oops(`Missing ${what}.`);
    }
    private getTopic(name: string | undefined): Topic {
        const n = this.need(name, "topic name");
        return this.topics.get(n) ?? oops(`Unknown topic "${n}". Create it with: create-topic ${n} 3`);
    }
    private opt(args: string[], name: string): string | undefined {
        return args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);
    }

    /** Spread a topic's partitions over the brokers that are up: leader first */
    private rebalance(g: Group, lines: Line[]) {
        const t = this.getTopic(g.topic);
        const ms = [...g.members].sort((a, b) => (a.id < b.id ? -1 : 1));
        const n = t.partitions.length;
        const per = Math.floor(n / Math.max(1, ms.length));
        const extra = n % Math.max(1, ms.length);
        let next = 0;
        ms.forEach((m, i) => {
            const count = per + (i < extra ? 1 : 0);
            m.parts = Array.from({ length: count }, (_, k) => next + k);
            next += count;
            // after a rebalance every member starts from the last COMMITTED offset
            m.pos = Object.fromEntries(m.parts.map((p) => [p, Math.max(g.committed[p] ?? t.partitions[p].start, t.partitions[p].start)]));
        });
        this.note(lines, `🔀 Rebalance in group ${g.id}: ${ms.length ? ms.map((m) => `${m.id} gets ${m.parts.length ? m.parts.map((p) => `p${p}`).join(", ") : "nothing (idle)"}`).join("; ") : "no members left"}.`);
    }

    private commands: Record<string, (a: string[], out: Line[], d: Done) => void> = {
        "create-topic": (a, out) => {
            const name = this.need(a[0], "topic name");
            if (this.topics.has(name)) oops(`Topic "${name}" already exists.`);
            const parts = a[1] === undefined ? 1 : Number(a[1]);
            const rep = a[2] === undefined ? 1 : Number(a[2]);
            if (!Number.isInteger(parts) || parts < 1 || parts > 12) oops("Partitions must be a whole number from 1 to 12. Example: create-topic orders 3");
            if (!Number.isInteger(rep) || rep < 1 || rep > this.brokers.length) oops(`Replication must be 1 to ${this.brokers.length} (you have ${this.brokers.length} brokers).`);
            const up = this.brokers.filter((b) => b.up).map((b) => b.id);
            if (up.length < rep) oops(`Only ${up.length} broker${up.length === 1 ? " is" : "s are"} up, so replication ${rep} is impossible.`);
            const partitions: Partition[] = Array.from({ length: parts }, (_, id) => {
                const replicas = Array.from({ length: rep }, (_, r) => up[(id + r) % up.length]);
                return { id, log: [], start: 0, leader: replicas[0], replicas, isr: [...replicas] };
            });
            this.topics.set(name, { name, partitions, replication: rep, minIsr: rep >= 3 ? 2 : 1, rr: 0 });
            this.note(out, `✅ Topic ${name} created: ${parts} partition${parts === 1 ? "" : "s"}, replication ${rep}${rep >= 3 ? ", min.insync.replicas 2" : ""}.`);
        },
        topics: (_a, out) => {
            if (!this.topics.size) out.push({ kind: "out", text: "(no topics yet)" });
            for (const t of this.topics.values()) out.push({ kind: "out", text: `${t.name}  partitions=${t.partitions.length} replication=${t.replication}` });
        },
        describe: (a, out) => {
            const t = this.getTopic(a[0]);
            out.push({ kind: "out", text: `Topic ${t.name}: ${t.partitions.length} partitions, replication ${t.replication}, min.insync.replicas ${t.minIsr}` });
            for (const p of t.partitions) out.push({ kind: "out", text: `  p${p.id}  leader=${p.leader ?? "NONE (offline)"}  replicas=[${p.replicas}]  isr=[${p.isr}]  messages=${p.log.length}  next offset=${this.end(p)}` });
        },
        produce: (a, out, d) => {
            const t = this.getTopic(a[0]);
            const rest = a.slice(1);
            const opts = ["key", "partition", "acks"];
            const value = rest.find((x) => !opts.some((o) => x.startsWith(`${o}=`))) ?? oops('Missing the message. Example: produce orders "order 1" key=user1');
            const key = this.opt(rest, "key") ?? null;
            const pOpt = this.opt(rest, "partition");
            const acks = this.opt(rest, "acks") ?? "all";
            if (!["all", "1", "0"].includes(acks)) oops("acks must be all, 1 or 0.");
            let pid: number;
            let why: string;
            if (pOpt !== undefined) {
                pid = Number(pOpt);
                if (!Number.isInteger(pid) || pid < 0 || pid >= t.partitions.length) oops(`${t.name} has partitions 0 to ${t.partitions.length - 1}.`);
                why = "you chose the partition";
            } else if (key !== null) {
                pid = partitionFor(key, t.partitions.length);
                why = `key "${key}" hashes to partition ${pid}`;
            } else {
                pid = t.rr++ % t.partitions.length;
                why = "no key, so partitions take turns (round-robin)";
            }
            const p = t.partitions[pid];
            d.partition = pid;
            if (p.leader === null) {
                if (acks === "0") {
                    d.ok = true;
                    this.note(out, `🔥 acks=0: the producer did not wait for an answer, and ${t.name}-${pid} has no leader. The message is LOST and you got no error.`);
                    d.offset = undefined;
                    return;
                }
                oops(`LEADER_NOT_AVAILABLE: ${t.name}-${pid} has no leader right now. The message was not written.`);
            }
            if (acks === "all" && p.isr.length < t.minIsr) oops(`NOT_ENOUGH_REPLICAS: only ${p.isr.length} replica${p.isr.length === 1 ? " is" : "s are"} in sync, but min.insync.replicas is ${t.minIsr}. With acks=all the message is refused, so nothing is lost silently.`);
            const offset = this.end(p);
            p.log.push({ offset, key, value });
            d.offset = offset;
            out.push({ kind: "out", text: `→ ${t.name}-${pid} offset ${offset}${acks === "0" ? " (acks=0: no confirmation was waited for)" : ""}` });
            out.push({ kind: "info", text: `Why partition ${pid}? ${why}.` });
        },
        read: (a, out, d) => {
            const t = this.getTopic(a[0]);
            const only = a[1] === undefined ? undefined : Number(a[1]);
            if (only !== undefined && (!Number.isInteger(only) || only < 0 || only >= t.partitions.length)) oops(`${t.name} has partitions 0 to ${t.partitions.length - 1}.`);
            const shown = t.partitions.filter((p) => only === undefined || p.id === only);
            d.partition = only;
            for (const p of shown) {
                out.push({ kind: "out", text: `p${p.id}: ${p.log.length ? "" : "(empty)"}` });
                for (const m of p.log) out.push({ kind: "out", text: `   offset ${m.offset}  key=${m.key ?? "null"}  value=${m.value}` });
            }
            out.push({ kind: "info", text: "Reading a topic does not remove anything: messages stay in the log until the retention time or size runs out." });
        },
        join: (a, out) => {
            const [gid, mid, tname] = [this.need(a[0], "group"), this.need(a[1], "member name"), a[2]];
            let g = this.groups.get(gid);
            if (!g) {
                const t = this.getTopic(tname);
                g = { id: gid, topic: t.name, members: [], committed: {}, delivered: {} };
                this.groups.set(gid, g);
            } else if (tname && tname !== g.topic) oops(`Group ${gid} reads topic ${g.topic}.`);
            if (g.members.some((m) => m.id === mid)) oops(`${mid} is already in group ${gid}.`);
            g.members.push({ id: mid, parts: [], pos: {} });
            this.note(out, `👋 ${mid} joined group ${gid} (topic ${g.topic}).`);
            this.rebalance(g, out);
        },
        leave: (a, out, d) => this.depart(a, out, d, true),
        crash: (a, out, d) => this.depart(a, out, d, false),
        poll: (a, out, d) => {
            const g = this.groups.get(a[0] ?? "") ?? oops(`Unknown group "${a[0] ?? ""}". Join first: join <group> c1 <topic>`);
            const m = g.members.find((x) => x.id === a[1]) ?? oops(`${a[1] ?? "?"} is not a member of ${g.id}. Members: ${g.members.map((x) => x.id).join(", ") || "none"}`);
            const max = a[2] === undefined ? 5 : Number(a[2]);
            if (!Number.isInteger(max) || max < 1) oops("max must be a whole number, like poll g1 c1 3");
            const t = this.getTopic(g.topic);
            const got: NonNullable<Done["messages"]> = [];
            for (const pid of m.parts) {
                const p = t.partitions[pid];
                while (got.length < max && (m.pos[pid] ?? 0) < this.end(p)) {
                    const msg = p.log[m.pos[pid] - p.start];
                    got.push({ partition: pid, offset: msg.offset, key: msg.key, value: msg.value });
                    const k = `${pid}:${msg.offset}`;
                    g.delivered[k] = (g.delivered[k] ?? 0) + 1;
                    m.pos[pid]++;
                }
            }
            d.messages = got;
            d.member = m.id;
            d.group = g.id;
            if (!m.parts.length) out.push({ kind: "info", text: `${m.id} has no partitions (idle), so it gets nothing. A partition is read by only ONE member of a group.` });
            else if (!got.length) out.push({ kind: "out", text: "(no new messages)" });
            for (const x of got) out.push({ kind: "out", text: `${m.id} ← p${x.partition} offset ${x.offset}  key=${x.key ?? "null"}  value=${x.value}${g.delivered[`${x.partition}:${x.offset}`] > 1 ? "   ⚠ seen before (duplicate)" : ""}` });
            if (got.length) out.push({ kind: "info", text: `Reading moved ${m.id}'s position forward, but nothing is saved yet. Type: commit ${g.id} ${m.id}` });
        },
        commit: (a, out, d) => {
            const g = this.groups.get(a[0] ?? "") ?? oops(`Unknown group "${a[0] ?? ""}".`);
            const m = g.members.find((x) => x.id === a[1]) ?? oops(`${a[1] ?? "?"} is not a member of ${g.id}.`);
            for (const pid of m.parts) g.committed[pid] = m.pos[pid];
            d.member = m.id;
            d.group = g.id;
            this.note(out, `💾 Committed for ${g.id}: ${m.parts.length ? m.parts.map((p) => `p${p}→${g.committed[p]}`).join(", ") : "nothing"}. After a restart, reading continues from these offsets.`);
        },
        lag: (a, out, d) => {
            const g = this.groups.get(a[0] ?? "") ?? oops(`Unknown group "${a[0] ?? ""}".`);
            const t = this.getTopic(g.topic);
            d.group = g.id;
            for (const p of t.partitions) out.push({ kind: "out", text: `p${p.id}  end=${this.end(p)}  committed=${g.committed[p.id] ?? "none"}  lag=${this.lagOf(g, p)}` });
            out.push({ kind: "info", text: "Lag = messages written but not yet committed by the group. Growing lag means the consumers are falling behind." });
        },
        "reset-offsets": (a, out, d) => {
            const g = this.groups.get(a[0] ?? "") ?? oops(`Unknown group "${a[0] ?? ""}".`);
            const to = a[1];
            if (to !== "earliest" && to !== "latest") oops("Use: reset-offsets <group> earliest   or   reset-offsets <group> latest");
            const t = this.getTopic(g.topic);
            for (const p of t.partitions) g.committed[p.id] = to === "earliest" ? p.start : this.end(p);
            for (const m of g.members) m.pos = Object.fromEntries(m.parts.map((pid) => [pid, g.committed[pid]]));
            d.group = g.id;
            this.note(out, `⏪ Offsets of ${g.id} reset to ${to}. ${to === "earliest" ? "The group will read the whole log again (a replay)." : "The group will only see new messages."}`);
        },
        retention: (a, out) => {
            const t = this.getTopic(a[0]);
            const n = Number(a[1]);
            if (!Number.isInteger(n) || n < 0) oops("Usage: retention <topic> <messages to keep per partition>");
            for (const p of t.partitions) {
                const drop = Math.max(0, p.log.length - n);
                p.log.splice(0, drop);
                p.start += drop;
            }
            for (const g of this.groups.values()) if (g.topic === t.name) for (const p of t.partitions) if ((g.committed[p.id] ?? p.start) < p.start) g.committed[p.id] = p.start;
            this.note(out, `🧹 Kept the newest ${n} messages per partition of ${t.name}. Older ones are deleted, though offsets keep counting up.`);
        },
        brokers: (_a, out) => {
            for (const b of this.brokers) {
                const led = [...this.topics.values()].flatMap((t) => t.partitions.filter((p) => p.leader === b.id).map((p) => `${t.name}-${p.id}`));
                out.push({ kind: "out", text: `broker ${b.id}: ${b.up ? "UP" : "DOWN"}${led.length ? `  leader of ${led.join(", ")}` : ""}` });
            }
        },
        "kill-broker": (a, out) => {
            const b = this.brokers.find((x) => x.id === Number(a[0])) ?? oops(`Brokers are ${this.brokers.map((x) => x.id).join(", ")}. Example: kill-broker 1`);
            if (!b.up) oops(`Broker ${b.id} is already down.`);
            b.up = false;
            this.note(out, `💥 Broker ${b.id} went down.`);
            for (const t of this.topics.values())
                for (const p of t.partitions) {
                    p.isr = p.isr.filter((x) => x !== b.id);
                    if (p.leader === b.id) {
                        const next = p.replicas.find((r) => p.isr.includes(r)) ?? null;
                        p.leader = next;
                        this.note(out, next === null ? `🚫 ${t.name}-${p.id} is OFFLINE: no replica in sync can take over.` : `👑 ${t.name}-${p.id}: new leader is broker ${next} (it had a full copy).`);
                    }
                }
        },
        "start-broker": (a, out) => {
            const b = this.brokers.find((x) => x.id === Number(a[0])) ?? oops(`Brokers are ${this.brokers.map((x) => x.id).join(", ")}. Example: start-broker 1`);
            if (b.up) oops(`Broker ${b.id} is already up.`);
            b.up = true;
            this.note(out, `🟢 Broker ${b.id} is back and caught up with the leaders.`);
            for (const t of this.topics.values())
                for (const p of t.partitions)
                    if (p.replicas.includes(b.id)) {
                        if (!p.isr.includes(b.id)) p.isr.push(b.id);
                        if (p.leader === null) {
                            p.leader = b.id;
                            this.note(out, `👑 ${t.name}-${p.id} is online again: leader is broker ${b.id}.`);
                        }
                    }
        },
    };

    private depart(a: string[], out: Line[], d: Done, graceful: boolean) {
        const g = this.groups.get(a[0] ?? "") ?? oops(`Unknown group "${a[0] ?? ""}".`);
        const m = g.members.find((x) => x.id === a[1]) ?? oops(`${a[1] ?? "?"} is not a member of ${g.id}.`);
        d.group = g.id;
        d.member = m.id;
        if (graceful) {
            for (const pid of m.parts) g.committed[pid] = m.pos[pid];
            this.note(out, `👋 ${m.id} left ${g.id} cleanly and committed its progress first.`);
        } else this.note(out, `💥 ${m.id} crashed. Whatever it read since its last commit is not saved.`);
        g.members = g.members.filter((x) => x !== m);
        this.rebalance(g, out);
    }
}

/** Run commands without keeping them in the history (to set up a mission) */
export function prepare(k: Kafka, ...cmds: string[]) {
    for (const c of cmds) {
        const r = k.exec(c);
        if (!r.ok) throw new Error(`setup command failed: ${c}: ${r.lines[0]?.text}`);
    }
}
