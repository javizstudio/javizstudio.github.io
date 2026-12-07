// Spring Integration Lab: a small message-flow simulator. You wire channels and endpoints with short commands
// and send messages through them. It follows the real rules of Spring Integration: a direct channel hands each
// message to ONE subscriber in turn, a publish-subscribe channel gives it to ALL, a queue channel keeps messages
// until something polls, a splitter adds sequence headers and an aggregator waits for the whole group. No React here.

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
export type Payload = string | number;
export type Message = { id: number; payload: Payload; headers: Record<string, string> };
export type ChannelKind = "direct" | "queue" | "pubsub";
export type Channel = { name: string; kind: ChannelKind; capacity: number; buffer: Message[]; rr: number };
export type Endpoint =
    | { kind: "filter"; in: string; out: string; cond: string; discard?: string }
    | { kind: "transform"; in: string; out: string; fn: string }
    | { kind: "route"; in: string; selector: string; map: Record<string, string>; fallback?: string }
    | { kind: "split"; in: string; out: string; by: string }
    | { kind: "aggregate"; in: string; out: string; groups: Map<string, Message[]> }
    | { kind: "handle"; in: string; name: string }
    | { kind: "bridge"; in: string; out: string };
export type Handled = { name: string; message: Message };
export type Done = { cmd: string; args: string[]; ok: boolean };

class Oops extends Error {}
const oops = (m: string): never => {
    throw new Oops(m);
};

export const COMMANDS = ["channel", "filter", "transform", "route", "split", "aggregate", "handle", "bridge", "tap", "send", "poll", "show"];
export const TRANSFORMS = ["upper", "lower", "trim", "reverse", "length", "double", "increment", "to-int", "append:<text>", "prefix:<text>"];

export const tokenize = (line: string): string[] => {
    const out: string[] = [];
    const re = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(\S+)/g;
    for (let m = re.exec(line); m; m = re.exec(line)) out.push((m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, "$1"));
    return out;
};

const isNum = (s: string) => /^-?\d+(\.\d+)?$/.test(s);
export const show = (p: Payload) => (typeof p === "number" ? String(p) : JSON.stringify(p));
const text = (p: Payload) => String(p);
const hdrs = (h: Record<string, string>) => {
    const e = Object.entries(h).filter(([k]) => !k.startsWith("sequence") && k !== "correlationId");
    return e.length ? ` {${e.map(([k, v]) => `${k}=${v}`).join(", ")}}` : "";
};

/** Compare "payload > 10", "header.kind == book", "payload contains x" */
export function evalCond(expr: string, m: Message): boolean {
    const mt = /^\s*(payload|header\.[\w-]+)\s*(>=|<=|==|!=|>|<|contains|startswith)\s*(.+?)\s*$/.exec(expr);
    if (!mt) return oops(`I cannot read the condition "${expr}". Write it like: payload > 10, header.kind == book, payload contains x`);
    const [, left, op, rightRaw] = mt;
    const lv = left === "payload" ? m.payload : (m.headers[left.slice(7)] ?? "");
    const right = rightRaw.replace(/^["']|["']$/g, "");
    if (op === "contains") return text(lv).includes(right);
    if (op === "startswith") return text(lv).startsWith(right);
    const bothNum = isNum(text(lv)) && isNum(right);
    const a: string | number = bothNum ? Number(lv) : text(lv);
    const b: string | number = bothNum ? Number(right) : right;
    if (op === "==") return a === b;
    if (op === "!=") return a !== b;
    if (!bothNum) oops(`"${op}" compares numbers, but ${show(lv)} or ${show(right)} is not a number. Use == for text.`);
    return op === ">" ? a > b : op === "<" ? a < b : op === ">=" ? a >= b : a <= b;
}

export function applyTransform(fn: string, p: Payload): Payload {
    const s = text(p);
    if (fn === "upper") return s.toUpperCase();
    if (fn === "lower") return s.toLowerCase();
    if (fn === "trim") return s.trim();
    if (fn === "reverse") return [...s].reverse().join("");
    if (fn === "length") return s.length;
    if (fn === "double") return isNum(s) ? Number(s) * 2 : oops(`double needs a number, but the payload is ${show(p)}.`);
    if (fn === "increment") return isNum(s) ? Number(s) + 1 : oops(`increment needs a number, but the payload is ${show(p)}.`);
    if (fn === "to-int") return isNum(s) ? Math.trunc(Number(s)) : oops(`Cannot convert ${show(p)} to a number (a conversion failure inside a transformer).`);
    if (fn.startsWith("append:")) return s + fn.slice(7);
    if (fn.startsWith("prefix:")) return fn.slice(7) + s;
    return oops(`Unknown transformation "${fn}". Choose one of: ${TRANSFORMS.join(", ")}`);
}

export class Spring {
    channels = new Map<string, Channel>();
    endpoints: Endpoint[] = [];
    taps: { channel: string; to: string }[] = [];
    handled: Handled[] = [];
    discarded: Message[] = [];
    history: Done[] = [];
    /** every hop of the last send or poll, for the picture */
    trace: string[] = [];
    version = 0;
    private nextId = 1;

    constructor(setup?: (s: Spring) => void) {
        if (setup) {
            setup(this);
            this.history = [];
            this.handled = [];
            this.discarded = [];
            this.trace = [];
            this.version = 0;
        }
    }

    // ---------- reading state ----------
    count(cmd: string) {
        return this.history.filter((h) => h.cmd === cmd && h.ok).length;
    }
    failed(cmd: string) {
        return this.history.filter((h) => h.cmd === cmd && !h.ok).length;
    }
    /** payloads (as text) that the handler `name` received, in order */
    got(name: string) {
        return this.handled.filter((h) => h.name === name).map((h) => text(h.message.payload));
    }
    messagesOf(name: string) {
        return this.handled.filter((h) => h.name === name).map((h) => h.message);
    }
    endpointsOn(channel: string) {
        return this.endpoints.filter((e) => e.in === channel);
    }

    // ---------- commands ----------
    exec(line: string, opts: { sandbox?: boolean } = {}): { ok: boolean; lines: Line[] } {
        void opts;
        const words = tokenize(line);
        if (!words.length) return { ok: true, lines: [] };
        const cmd = words[0].toLowerCase();
        const args = words.slice(1);
        const lines: Line[] = [];
        try {
            const fn = this.commands[cmd];
            if (!fn) return oops(`Unknown command "${cmd}". Try: ${COMMANDS.join(", ")}`);
            this.trace = [];
            fn(args, lines);
            this.history.push({ cmd, args, ok: true });
            this.version++;
            return { ok: true, lines };
        } catch (e) {
            if (!(e instanceof Oops)) throw e;
            this.history.push({ cmd, args, ok: false });
            this.version++;
            return { ok: false, lines: [...lines, { kind: "err", text: e.message }] };
        }
    }

    private chan(name: string | undefined): Channel {
        const n = name ?? oops("Missing a channel name.");
        return this.channels.get(n) ?? oops(`There is no channel "${n}". Create it first: channel ${n}`);
    }
    private opt(args: string[], key: string) {
        return args.find((a) => a.startsWith(`${key}=`))?.slice(key.length + 1);
    }
    private newMessage(payload: Payload, headers: Record<string, string> = {}): Message {
        return { id: this.nextId++, payload, headers };
    }
    private log(lines: Line[], t: string, kind: Line["kind"] = "out") {
        lines.push({ kind, text: t });
        this.trace = [...this.trace.slice(-11), t];
    }

    private commands: Record<string, (a: string[], out: Line[]) => void> = {
        channel: (a, out) => {
            const name = a[0] ?? oops("Give the channel a name: channel orders");
            if (this.channels.has(name)) oops(`Channel "${name}" already exists.`);
            const kindWord = (a[1] ?? "direct").toLowerCase();
            const kind: ChannelKind | undefined = kindWord === "direct" ? "direct" : kindWord === "queue" ? "queue" : kindWord === "pubsub" || kindWord === "publish-subscribe" ? "pubsub" : undefined;
            if (!kind) oops(`A channel is direct, queue or pubsub, not "${kindWord}".`);
            const cap = a[2] === undefined ? 100 : Number(a[2]);
            if (kind === "queue" && (!Number.isInteger(cap) || cap < 1)) oops("A queue capacity is a whole number, like: channel tasks queue 5");
            this.channels.set(name, { name, kind: kind!, capacity: cap, buffer: [], rr: 0 });
            this.log(out, `✅ ${kind} channel ${name}${kind === "queue" ? ` (holds up to ${cap})` : ""}`, "info");
            if (kind === "direct") this.log(out, "A direct channel gives each message to ONE subscriber, on the sender's thread.", "info");
            if (kind === "queue") this.log(out, "A queue channel BUFFERS messages. Nothing happens until a consumer polls: type poll " + name, "info");
            if (kind === "pubsub") this.log(out, "A publish-subscribe channel gives each message to ALL its subscribers.", "info");
        },
        filter: (a, out) => {
            const [from, to] = [this.chan(a[0]).name, this.chan(a[1]).name];
            const discard = this.opt(a, "discard");
            if (discard) this.chan(discard);
            const cond = a.slice(2).filter((x) => !x.startsWith("discard=")).join(" ");
            if (!cond) oops('Give a condition, like: filter in out "payload > 10"');
            evalCond(cond, { id: 0, payload: "0", headers: {} }); // checks the syntax
            this.endpoints.push({ kind: "filter", in: from, out: to, cond, discard });
            this.log(out, `✅ filter ${from} → ${to}: passes messages where ${cond}${discard ? `, others go to ${discard}` : ", others are dropped"}`, "info");
        },
        transform: (a, out) => {
            const [from, to] = [this.chan(a[0]).name, this.chan(a[1]).name];
            const fn = a[2] ?? oops(`Choose a transformation: ${TRANSFORMS.join(", ")}`);
            applyTransform(fn, "1"); // unknown names fail here, wrong payload types fail later
            this.endpoints.push({ kind: "transform", in: from, out: to, fn });
            this.log(out, `✅ transformer ${from} → ${to}: ${fn}`, "info");
        },
        route: (a, out) => {
            const from = this.chan(a[0]).name;
            const selector = a[1] ?? oops("Say what to route on: payload, type or header.<name>. Example: route in header.kind book=books");
            if (!/^(payload|type|header\.[\w-]+)$/.test(selector)) oops(`Route on payload, type or header.<name>, not "${selector}".`);
            const map: Record<string, string> = {};
            let fallback: string | undefined;
            for (const pair of a.slice(2)) {
                const i = pair.indexOf("=");
                if (i < 1) oops(`"${pair}" should look like value=channel. Example: book=books`);
                const [v, ch] = [pair.slice(0, i), pair.slice(i + 1)];
                this.chan(ch);
                if (v === "default") fallback = ch;
                else map[v] = ch;
            }
            if (!Object.keys(map).length && !fallback) oops("Add at least one value=channel pair.");
            this.endpoints.push({ kind: "route", in: from, selector, map, fallback });
            this.log(out, `✅ router on ${from} by ${selector}: ${Object.entries(map).map(([v, c]) => `${v}→${c}`).join(", ")}${fallback ? `, otherwise → ${fallback}` : ", no default"}`, "info");
        },
        split: (a, out) => {
            const [from, to] = [this.chan(a[0]).name, this.chan(a[1]).name];
            const by = this.opt(a, "by") ?? ",";
            this.endpoints.push({ kind: "split", in: from, out: to, by });
            this.log(out, `✅ splitter ${from} → ${to}: one message per piece, cut at ${by === "words" ? "spaces" : by === "chars" ? "every character" : JSON.stringify(by)}`, "info");
        },
        aggregate: (a, out) => {
            const [from, to] = [this.chan(a[0]).name, this.chan(a[1]).name];
            this.endpoints.push({ kind: "aggregate", in: from, out: to, groups: new Map() });
            this.log(out, `✅ aggregator ${from} → ${to}: waits until every part of a group (sequenceSize) has arrived`, "info");
        },
        handle: (a, out) => {
            const from = this.chan(a[0]).name;
            const name = a[1] ?? oops("Name the handler: handle orders printer");
            this.endpoints.push({ kind: "handle", in: from, name });
            this.log(out, `✅ service activator "${name}" listens on ${from}`, "info");
        },
        bridge: (a, out) => {
            const [from, to] = [this.chan(a[0]).name, this.chan(a[1]).name];
            this.endpoints.push({ kind: "bridge", in: from, out: to });
            this.log(out, `✅ bridge ${from} → ${to}: passes every message on unchanged`, "info");
        },
        tap: (a, out) => {
            const [ch, to] = [this.chan(a[0]).name, this.chan(a[1]).name];
            this.taps.push({ channel: ch, to });
            this.log(out, `✅ wire tap on ${ch}: a COPY of each message also goes to ${to}`, "info");
        },
        send: (a, out) => {
            const ch = this.chan(a[0]);
            if (a[1] === undefined) oops('Say what to send: send orders "hello"');
            const headers: Record<string, string> = {};
            for (const kv of a.slice(2)) {
                const i = kv.indexOf("=");
                if (i < 1) oops(`"${kv}" should look like name=value (a header).`);
                headers[kv.slice(0, i)] = kv.slice(i + 1);
            }
            const payload: Payload = isNum(a[1]) ? Number(a[1]) : a[1];
            const m = this.newMessage(payload, headers);
            this.log(out, `✉ #${m.id} ${show(payload)}${hdrs(headers)} → ${ch.name}`);
            this.deliver(ch.name, m, out, 0);
        },
        poll: (a, out) => {
            const ch = this.chan(a[0]);
            if (ch.kind !== "queue") oops(`Only queue channels are polled. ${ch.name} is a ${ch.kind} channel: messages are delivered the moment they are sent.`);
            const n = a[1] === "all" ? Infinity : a[1] === undefined ? 1 : Number(a[1]);
            if (!(n === Infinity || (Number.isInteger(n) && n >= 1))) oops("Poll a whole number of messages, or all: poll tasks all");
            if (!this.endpointsOn(ch.name).length) oops(`Nobody consumes ${ch.name} yet, so polling does nothing. Add an endpoint first, for example: handle ${ch.name} worker`);
            if (!ch.buffer.length) this.log(out, `(${ch.name} is empty)`, "info");
            for (let i = 0; i < n && ch.buffer.length; i++) {
                const m = ch.buffer.shift()!;
                this.log(out, `⏏ polled #${m.id} ${show(m.payload)} from ${ch.name}`);
                this.consume(ch, m, out, 0);
            }
        },
        show: (_a, out) => {
            if (!this.channels.size) out.push({ kind: "out", text: "(nothing wired yet)" });
            for (const c of this.channels.values()) {
                const eps = this.endpointsOn(c.name);
                out.push({ kind: "out", text: `${c.name} [${c.kind}${c.kind === "queue" ? ` ${c.buffer.length}/${c.capacity}` : ""}] → ${eps.length ? eps.map((e) => describe(e)).join("  |  ") : "(no subscribers)"}` });
            }
        },
    };

    // ---------- moving messages ----------
    private deliver(chName: string, m: Message, out: Line[], depth: number) {
        if (depth > 40) oops("This flow loops forever: a message keeps going round. Check the channels you wired.");
        const ch = this.chan(chName);
        for (const t of this.taps.filter((x) => x.channel === chName)) {
            this.log(out, `   🔍 tap copy of #${m.id} → ${t.to}`);
            this.deliver(t.to, { ...this.newMessage(m.payload, { ...m.headers }) }, out, depth + 1);
        }
        if (ch.kind === "queue") {
            if (ch.buffer.length >= ch.capacity) oops(`Queue channel "${ch.name}" is full (capacity ${ch.capacity}). The message was NOT accepted: a real sender would block, then time out.`);
            ch.buffer.push(m);
            this.log(out, `   📥 #${m.id} waits in ${ch.name} (${ch.buffer.length}/${ch.capacity})`);
            return;
        }
        this.consume(ch, m, out, depth);
    }

    /** give a message to the endpoints that listen on a channel */
    private consume(ch: Channel, m: Message, out: Line[], depth: number) {
        const eps = this.endpointsOn(ch.name);
        if (!eps.length) {
            const err = `Dispatcher has no subscribers for channel '${ch.name}'. (A MessageDeliveryException: nothing is listening.)`;
            return this.fail(err, m, out, depth, ch.name);
        }
        const chosen = ch.kind === "pubsub" ? eps : [eps[ch.rr++ % eps.length]];
        if (ch.kind === "direct" && eps.length > 1) this.log(out, `   ⚖ ${ch.name} is direct with ${eps.length} subscribers: round-robin picks one`);
        for (const e of chosen) {
            try {
                this.run(e, m, out, depth);
            } catch (err) {
                if (!(err instanceof Oops)) throw err;
                this.fail(err.message, m, out, depth, ch.name);
            }
        }
    }

    private fail(message: string, m: Message, out: Line[], depth: number, where: string) {
        const ec = this.channels.get("errorChannel");
        if (ec && this.endpointsOn("errorChannel").length && where !== "errorChannel") {
            this.log(out, `   ⚠ ${message}`);
            this.log(out, `   ➜ sent to errorChannel instead of failing the sender`);
            this.deliver("errorChannel", this.newMessage(message, { failedPayload: text(m.payload) }), out, depth + 1);
            return;
        }
        oops(message);
    }

    private run(e: Endpoint, m: Message, out: Line[], depth: number) {
        switch (e.kind) {
            case "filter":
                if (evalCond(e.cond, m)) {
                    this.log(out, `   ✔ filter let #${m.id} through (${e.cond})`);
                    this.deliver(e.out, m, out, depth + 1);
                } else if (e.discard) {
                    this.log(out, `   ✖ filter rejected #${m.id}, discard channel ${e.discard}`);
                    this.discarded.push(m);
                    this.deliver(e.discard, m, out, depth + 1);
                } else {
                    this.log(out, `   ✖ filter dropped #${m.id} (${e.cond} is false)`);
                    this.discarded.push(m);
                }
                return;
            case "transform": {
                const p = applyTransform(e.fn, m.payload);
                const n = this.newMessage(p, m.headers);
                this.log(out, `   🔧 ${e.fn}: ${show(m.payload)} → ${show(p)}`);
                this.deliver(e.out, n, out, depth + 1);
                return;
            }
            case "route": {
                const key = e.selector === "payload" ? text(m.payload) : e.selector === "type" ? (isNum(text(m.payload)) ? "number" : "text") : (m.headers[e.selector.slice(7)] ?? "");
                const target = e.map[key] ?? e.fallback;
                if (!target) oops(`The router found no channel for ${e.selector} = "${key}", and has no default. (Add default=<channel> to catch everything else.)`);
                this.log(out, `   🔀 router: ${e.selector} = "${key}" → ${target}${e.map[key] ? "" : " (default)"}`);
                this.deliver(target!, m, out, depth + 1);
                return;
            }
            case "split": {
                const s = text(m.payload);
                const parts = (e.by === "chars" ? [...s] : e.by === "words" ? s.split(/\s+/) : s.split(e.by)).map((x) => x.trim()).filter((x) => x !== "");
                this.log(out, `   ✂ splitter: #${m.id} becomes ${parts.length} message${parts.length === 1 ? "" : "s"}, with correlationId=${m.id}`);
                parts.forEach((p, i) => {
                    const n = this.newMessage(isNum(p) ? Number(p) : p, { ...m.headers, correlationId: String(m.id), sequenceNumber: String(i + 1), sequenceSize: String(parts.length) });
                    this.deliver(e.out, n, out, depth + 1);
                });
                return;
            }
            case "aggregate": {
                const cid = m.headers.correlationId ?? oops("The aggregator needs a correlationId header to know which messages belong together. A splitter adds it. Or send it yourself: correlationId=g1 sequenceNumber=1 sequenceSize=3");
                const size = Number(m.headers.sequenceSize);
                if (!Number.isInteger(size) || size < 1) oops("The aggregator needs a sequenceSize header to know when the group is complete.");
                const group = e.groups.get(cid) ?? [];
                group.push(m);
                e.groups.set(cid, group);
                if (group.length < size) {
                    this.log(out, `   🧺 aggregator holds #${m.id}: group ${cid} has ${group.length} of ${size}`);
                    return;
                }
                e.groups.delete(cid);
                const sorted = [...group].sort((x, y) => Number(x.headers.sequenceNumber ?? 0) - Number(y.headers.sequenceNumber ?? 0));
                const n = this.newMessage(sorted.map((x) => text(x.payload)).join(","), { ...sorted[0].headers });
                delete n.headers.correlationId;
                delete n.headers.sequenceNumber;
                delete n.headers.sequenceSize;
                this.log(out, `   📦 aggregator released group ${cid}: ${show(n.payload)}`);
                this.deliver(e.out, n, out, depth + 1);
                return;
            }
            case "handle":
                this.handled.push({ name: e.name, message: m });
                this.log(out, `   🏁 ${e.name} received #${m.id} ${show(m.payload)}${hdrs(m.headers)}`);
                return;
            case "bridge":
                this.log(out, `   🌉 bridge: #${m.id} ${e.in} → ${e.out}`);
                this.deliver(e.out, m, out, depth + 1);
                return;
        }
    }
}

export function describe(e: Endpoint): string {
    switch (e.kind) {
        case "filter":
            return `filter(${e.cond}) → ${e.out}${e.discard ? ` / discard ${e.discard}` : ""}`;
        case "transform":
            return `transform(${e.fn}) → ${e.out}`;
        case "route":
            return `router(${e.selector}: ${Object.entries(e.map).map(([v, c]) => `${v}→${c}`).join(" ")}${e.fallback ? ` default→${e.fallback}` : ""})`;
        case "split":
            return `splitter → ${e.out}`;
        case "aggregate":
            return `aggregator → ${e.out}`;
        case "handle":
            return `handler ${e.name}`;
        case "bridge":
            return `bridge → ${e.out}`;
    }
}

/** Run commands without keeping them in the history (to set up a mission) */
export function prepare(s: Spring, ...cmds: string[]) {
    for (const c of cmds) {
        const r = s.exec(c);
        if (!r.ok) throw new Error(`setup command failed: ${c}: ${r.lines.at(-1)?.text}`);
    }
}
