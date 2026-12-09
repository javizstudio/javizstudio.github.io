// The hands-on tasks of Packet Quest. Each task has a pure checker: answer in, verdict out.
// The UI only collects an `Answer`; everything that decides right or wrong lives here.

import { fmtIp, isHostAddress, lookupRoute, networkOf, parseIp, parsePrefix, sameSubnet, type Route } from "./ip";
import { buildHome, cloneNet, configure, deviceByIp, ping, readConfig, switchForward, type Net } from "./net";
import { normalize } from "./terminal";
import { scenario, segText, simulateTcp, type Seg, type TcpScenario } from "./tcp";

export type Cfg = { ip: string; mask: string; gw: string };
export type RouteRow = { dest: string; prefix: string; via: string };

export type PickItem = { q: string; options: string[]; answer: number; why: string };
export type SwitchFrame = { src: string; dst: string; inPort: number };

export type Task =
    | { kind: "pick"; prompt: string; items: PickItem[] }
    | { kind: "order"; prompt: string; items: string[]; notes?: Record<string, string> }
    | { kind: "type"; prompt: string; accept: string[]; placeholder: string; unit?: string; why: string }
    | { kind: "mark"; prompt: string; items: { text: string; bad: boolean; why: string }[] }
    | { kind: "ports"; prompt: string; ports: number; names: Record<string, string>; table: Record<string, number>; frames: SwitchFrame[] }
    | { kind: "config"; prompt: string; hosts: string[]; start: Record<string, Cfg>; pings: [string, string][]; needGateway?: string[] }
    | { kind: "routes"; prompt: string; connected: { iface: string; cidr: string }[]; start: RouteRow[]; probes: { dst: string; via: string | null; note: string }[] }
    | { kind: "terminal"; prompt: string; host: string; need: string[]; ask?: { q: string; accept: string[]; why: string } }
    | { kind: "tcpseq"; prompt: string; scenario: TcpScenario; steps: number[] };

export type Answer = {
    picks?: number[];
    order?: string[];
    text?: string;
    marks?: boolean[];
    ports?: number[][];
    cfg?: Record<string, Cfg>;
    rows?: RouteRow[];
    cmds?: string[];
    ask?: string;
};

export type Verdict = { ok: boolean; why: string };
const yes = (why = "Correct!"): Verdict => ({ ok: true, why });
const no = (why: string): Verdict => ({ ok: false, why });

// ---------- TCP question generator ----------

export type TcpQuestion = { context: Seg[]; correct: Seg; options: string[]; answer: number };

const ALT_FLAGS: Record<string, string> = { "SYN+ACK": "SYN", ACK: "SYN+ACK", "PSH+ACK": "ACK", "FIN+ACK": "ACK", "RST+ACK": "ACK", SYN: "SYN+ACK" };

function wrongTexts(s: Seg): string[] {
    const flags = segText(s).split(" ")[0];
    const num = (seq: number, ack: number, flagText: string, len = s.len) => `${flagText} seq=${seq >>> 0}${flagText.includes("ACK") ? ` ack=${ack >>> 0}` : ""}${len ? ` len=${len}` : ""}`;
    const hasAck = s.flags.includes("ACK");
    const cands = [
        num(s.seq, hasAck ? s.ack - 1 : s.ack, flags),
        num(s.seq + (s.len || 1), s.ack, flags),
        num(s.seq, s.ack, ALT_FLAGS[flags] ?? "ACK"),
        num(s.seq - 1, s.ack, flags),
        num(s.seq, hasAck ? s.ack + 1 : s.ack, flags),
    ];
    const right = segText(s);
    return [...new Set(cands)].filter((c) => c !== right);
}

/** The question for step number `k` of a tcpseq task: what is the next segment? */
export function tcpQuestion(t: Extract<Task, { kind: "tcpseq" }>, k: number, segsIn?: Seg[]): TcpQuestion {
    const segs = segsIn ?? simulateTcp(t.scenario).segs;
    const idx = t.steps[k];
    const correct = segs[idx];
    const wrong = wrongTexts(correct).slice(0, 2);
    const options = [segText(correct), ...wrong];
    const rot = (idx + k) % 3;
    const rotated = options.map((_, j) => options[(j - rot + 3) % 3]);
    return { context: segs.slice(0, idx), correct, options: rotated, answer: rot };
}

export function tcpQuestions(t: Extract<Task, { kind: "tcpseq" }>): TcpQuestion[] {
    const segs = simulateTcp(t.scenario).segs;
    return t.steps.map((_, k) => tcpQuestion(t, k, segs));
}

// ---------- the home network, configured for a config task ----------

export function netWith(cfg: Record<string, Cfg>): Net {
    const net = buildHome();
    for (const [id, c] of Object.entries(cfg)) configure(net, id, c, parsePrefix);
    return net;
}

export function currentCfg(ids: string[]): Record<string, Cfg> {
    const net = buildHome();
    return Object.fromEntries(ids.map((id) => [id, readConfig(net, id)]));
}

// ---------- the answer you start with, and the checker ----------

export function emptyAnswer(t: Task): Answer {
    switch (t.kind) {
        case "pick":
        case "tcpseq":
            return { picks: [] };
        case "order":
            return { order: [] };
        case "type":
            return { text: "" };
        case "mark":
            return { marks: t.items.map(() => false) };
        case "ports":
            return { ports: t.frames.map(() => []) };
        case "config":
            return { cfg: structuredClone(t.start) };
        case "routes":
            return { rows: structuredClone(t.start) };
        case "terminal":
            return { cmds: [], ask: "" };
    }
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ").replace(/,/g, "");

export function check(t: Task, a: Answer): Verdict {
    switch (t.kind) {
        case "pick": {
            const picks = a.picks ?? [];
            for (let i = 0; i < t.items.length; i++) {
                if (picks[i] === undefined) return no(`Answer all ${t.items.length} questions (question ${i + 1} is open).`);
                if (picks[i] !== t.items[i].answer) return no(`Question ${i + 1}: not quite. ${t.items[i].why}`);
            }
            return yes();
        }
        case "tcpseq": {
            const qs = tcpQuestions(t);
            const picks = a.picks ?? [];
            for (let i = 0; i < qs.length; i++) {
                if (picks[i] === undefined) return no(`Choose the next segment for all ${qs.length} steps (step ${i + 1} is open).`);
                if (picks[i] !== qs[i].answer) return no(`Step ${i + 1}: that is not the next segment. ${qs[i].correct.why}`);
            }
            return yes();
        }
        case "order": {
            const o = a.order ?? [];
            if (o.length < t.items.length) return no(`Place all ${t.items.length} pieces (you placed ${o.length}).`);
            for (let i = 0; i < t.items.length; i++) if (o[i] !== t.items[i]) return no(`Position ${i + 1} is wrong. Think about what each layer wraps around.`);
            return yes();
        }
        case "type": {
            const v = norm(a.text ?? "");
            if (!v) return no("Type your answer first.");
            return t.accept.some((x) => norm(x) === v) ? yes() : no(`Not quite. ${t.why}`);
        }
        case "mark": {
            const m = a.marks ?? [];
            for (let i = 0; i < t.items.length; i++) {
                if (!!m[i] !== t.items[i].bad) return no(t.items[i].bad ? `Item ${i + 1} is damaged and you did not mark it. ${t.items[i].why}` : `Item ${i + 1} is fine, but you marked it. ${t.items[i].why}`);
            }
            return yes();
        }
        case "ports": {
            let table = t.table;
            const ps = a.ports ?? [];
            for (let i = 0; i < t.frames.length; i++) {
                const f = t.frames[i];
                const r = switchForward(table, t.ports, f.inPort, t.names[f.src] ?? f.src, t.names[f.dst] ?? f.dst);
                table = r.table;
                const mine = [...new Set(ps[i] ?? [])].sort((x, y) => x - y);
                const want = [...r.out].sort((x, y) => x - y);
                if (mine.join() !== want.join()) return no(`Frame ${i + 1}: ${r.flooded ? "the switch does not know where the destination is, or it is a broadcast, so it floods every other port." : "the switch has learned this address, so it sends the frame only out of that one port."}`);
            }
            return yes();
        }
        case "config": {
            const cfg = a.cfg ?? {};
            const net = netWith(cfg);
            const used = new Set<number>();
            for (const id of t.hosts) {
                const c = cfg[id];
                const ip = parseIp(c?.ip ?? "");
                const p = parsePrefix(c?.mask ?? "");
                if (ip === null) return no(`${net.devices[id].label}: the IP address is missing or not valid.`);
                if (p === null) return no(`${net.devices[id].label}: the subnet mask is missing or not valid (a mask looks like 255.255.255.0).`);
                if (!isHostAddress(ip, p)) return no(`${net.devices[id].label}: ${fmtIp(ip)} is the network or broadcast address of its subnet. A host cannot use it.`);
                if (used.has(ip)) return no(`Two devices use ${fmtIp(ip)}. Every address must be different.`);
                used.add(ip);
            }
            for (const d of Object.values(net.devices)) {
                if (t.hosts.includes(d.id)) continue;
                for (const i of d.ifaces) if (i.ip !== null && used.has(i.ip)) return no(`${fmtIp(i.ip)} already belongs to ${d.label}. Pick a free address.`);
            }
            for (const [from, to] of t.pings) {
                const n2 = cloneNet(net);
                const dst = n2.devices[to].ifaces[0].ip;
                if (dst === null) return no(`${net.devices[to].label} has no address to ping.`);
                const r = ping(n2, from, dst);
                if (r.kind !== "reply") {
                    const why = r.kind === "noroute" ? "has no route there. Is there a default gateway for addresses outside the subnet?" : "got no answer. Look at the mask, the address and the gateway.";
                    return no(`Ping from ${net.devices[from].label} to ${net.devices[to].label} fails: ${net.devices[from].label} ${why}`);
                }
            }
            return yes();
        }
        case "routes": {
            const r = routeProbes(t, a.rows ?? []);
            if (r.error) return no(r.error);
            const bad = r.results.find((x) => !x.ok);
            return bad ? no(`A packet for ${bad.dst} ${bad.got}, but it should ${bad.want}. ${bad.note}`) : yes();
        }
        case "terminal": {
            const cmds = (a.cmds ?? []).map(normalize);
            let at = 0;
            for (const need of t.need) {
                const alts = need.split("|").map(normalize);
                const j = cmds.findIndex((c, i) => i >= at && alts.includes(c));
                if (j < 0) return no(`Not done yet. Still to run: ${need.split("|")[0]}`);
                at = j + 1;
            }
            if (t.ask) {
                const v = norm(a.ask ?? "");
                if (!v) return no(`The commands worked. Now answer: ${t.ask.q}`);
                if (!t.ask.accept.some((x) => norm(x) === v)) return no(`Not quite. ${t.ask.why}`);
            }
            return yes();
        }
    }
}

export type ProbeResult = { dst: string; ok: boolean; got: string; want: string; note: string };

/** Build the routing table from the connected networks plus your rows, and test every probe packet. */
export function routeProbes(t: Extract<Task, { kind: "routes" }>, rows: RouteRow[]): { error?: string; results: ProbeResult[] } {
    const table: Route[] = t.connected.map((c) => {
        const [addr, p] = c.cidr.split("/");
        return { dest: parseIp(addr)!, prefix: Number(p), via: null, iface: c.iface };
    });
    for (const r of rows) {
        const dest = parseIp(r.dest);
        const p = parsePrefix(r.prefix);
        const via = parseIp(r.via);
        if (dest === null || p === null || via === null) return { error: `Route "${r.dest || "?"}/${r.prefix || "?"} via ${r.via || "?"}" is not complete. Fill all three boxes with valid numbers.`, results: [] };
        if (networkOf(dest, p) !== dest) return { error: `${r.dest}/${p} has host bits set. The destination of a route must be a network address.`, results: [] };
        const conn = table.find((c) => c.via === null && sameSubnet(via, c.dest, c.prefix));
        if (!conn) return { error: `The next hop ${r.via} is not on any connected network. A router can only hand a packet to a neighbour it can reach directly.`, results: [] };
        table.push({ dest, prefix: p, via, iface: conn.iface });
    }
    const results = t.probes.map((pr) => {
        const hit = lookupRoute(table, parseIp(pr.dst)!);
        const got = hit ? (hit.via === null ? null : fmtIp(hit.via)) : "none";
        const text = (v: string | null) => (v === null ? "stay on a connected network" : v === "none" ? "has no route and is dropped" : `go via ${v}`);
        return { dst: pr.dst, ok: got === pr.via, got: `${got === "none" ? "has no route and is dropped" : got === null ? "goes out of a connected port" : `goes via ${got}`}`, want: text(pr.via), note: pr.note };
    });
    return { results };
}

export const deviceLabel = (net: Net, ip: string) => deviceByIp(net, parseIp(ip) ?? -1)?.label ?? ip;

/** Correct answer for tasks whose truth comes from the engine. */
export function engineSolution(t: Task): Answer | null {
    if (t.kind === "tcpseq") return { picks: tcpQuestions(t).map((q) => q.answer) };
    if (t.kind === "ports") {
        let table = t.table;
        const ports: number[][] = [];
        for (const f of t.frames) {
            const r = switchForward(table, t.ports, f.inPort, t.names[f.src] ?? f.src, t.names[f.dst] ?? f.dst);
            table = r.table;
            ports.push(r.out);
        }
        return { ports };
    }
    return null;
}

export { scenario };

/** For each command a terminal task needs: has it been run yet (in the right order)? */
export function commandProgress(t: Extract<Task, { kind: "terminal" }>, history: string[]): boolean[] {
    const cmds = history.map(normalize);
    let at = 0;
    let broken = false;
    return t.need.map((need) => {
        if (broken) return false;
        const alts = need.split("|").map(normalize);
        const j = cmds.findIndex((c, i) => i >= at && alts.includes(c));
        if (j < 0) {
            broken = true;
            return false;
        }
        at = j + 1;
        return true;
    });
}

/** The next command a terminal task still needs, or null when all are done (used by "do it for me"). */
export function pendingCommand(t: Extract<Task, { kind: "terminal" }>, history: string[]): string | null {
    const done = commandProgress(t, history);
    const i = done.indexOf(false);
    return i < 0 ? null : t.need[i].split("|")[0];
}
