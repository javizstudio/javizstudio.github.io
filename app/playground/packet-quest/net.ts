// The Packet Quest network: devices, frames, switches that learn, ARP, routers (longest prefix, TTL, ICMP), NAT and DNS.
// Everything is a small, honest model. Where it simplifies, the cheat sheet says so.
// Pure TypeScript: the UI only replays the `Step`s that this file records.

import { cidr, fmtIp, lookupRoute, networkOf, parseIp, sameSubnet, type Route } from "./ip";

export const BROADCAST_MAC = "ff:ff:ff:ff:ff:ff";
export const ETH_IP = 0x0800;
export const ETH_ARP = 0x0806;

export type Flag = "SYN" | "ACK" | "FIN" | "RST" | "PSH";

export type App =
    | { proto: "dns"; id: number; qr: 0 | 1; name: string; rcode?: "NOERROR" | "NXDOMAIN"; answer?: { ip: number; ttl: number }; cached?: boolean; how?: string[] }
    | { proto: "http"; text: string };

export type Tcp = { kind: "tcp"; sport: number; dport: number; seq: number; ack: number; flags: Flag[]; win: number; len: number; data?: App };
export type Udp = { kind: "udp"; sport: number; dport: number; len: number; data?: App };
export type Icmp = {
    kind: "icmp";
    type: 0 | 3 | 8 | 11;
    code: number;
    id: number;
    seq: number;
    /** ICMP errors carry the start of the packet that caused them */
    quoted?: { src: number; dst: number; proto: "icmp" | "tcp" | "udp"; port: number };
};
export type IpPacket = { src: number; dst: number; ttl: number; proto: 1 | 6 | 17; id: number; len: number; payload: Tcp | Udp | Icmp };
export type Arp = { op: 1 | 2; sha: string; spa: number; tha: string; tpa: number };
export type Frame = { src: string; dst: string; type: typeof ETH_IP | typeof ETH_ARP; ip?: IpPacket; arp?: Arp };

export type Iface = { name: string; mac: string; ip: number | null; prefix: number; peer: { dev: string; iface: string } | null };
export type NatEntry = { proto: "icmp" | "tcp" | "udp"; insideIp: number; insidePort: number; outsidePort: number };
export type DeviceKind = "host" | "switch" | "router" | "dns" | "web";

export type Device = {
    id: string;
    kind: DeviceKind;
    label: string;
    icon: string;
    /** Where it sits on the map (0..100) */
    x: number;
    y: number;
    ifaces: Iface[];
    routes: Route[];
    gateway: number | null;
    dns: number | null;
    arp: Record<string, string>;
    macTable: Record<string, string>;
    pending: { ip: number; iface: string; pkt: IpPacket }[];
    nat?: { inside: string; outside: string; table: NatEntry[]; next: number };
    udpPorts: number[];
    tcpPorts: number[];
    dnsCache: Record<string, { ip: number; expires: number }>;
    nextPort: number;
    ipId: number;
};

export type Net = { devices: Record<string, Device>; order: string[]; now: number };

export type Step = {
    n: number;
    kind: "hop" | "drop" | "note";
    /** Device where it happens (for a hop: where the packet starts) */
    at: string;
    /** For a hop: the device the packet arrives at */
    to?: string;
    text: string;
    frame?: Frame;
    /** Index of the TCP segment this belongs to, when replaying a TCP timeline */
    seg?: number;
};

export type Delivered = { dev: string; iface: string; ip: IpPacket };

export type Sim = {
    net: Net;
    steps: Step[];
    queue: { dev: string; iface: string; frame: Frame }[];
    inbox: Delivered[];
    ipHops: number;
    dropIpHop: number | null;
    noRoute: boolean;
    seg?: number;
};

// ---------- DNS data ----------

export const ZONE: Record<string, { ip: number; ttl: number }> = {
    "www.example.com": { ip: parseIp("203.0.113.80")!, ttl: 300 },
    "example.com": { ip: parseIp("203.0.113.80")!, ttl: 300 },
    "docs.example.com": { ip: parseIp("203.0.113.80")!, ttl: 60 },
};

// ---------- building the home network ----------

export const SERVER_IPS = { dns: "203.0.113.53", web: "203.0.113.80" } as const;

function mkDevice(id: string, kind: DeviceKind, label: string, icon: string, x: number, y: number, ifaces: [string, string, string | null, number][]): Device {
    return {
        id,
        kind,
        label,
        icon,
        x,
        y,
        ifaces: ifaces.map(([name, mac, ip, prefix]) => ({ name, mac, ip: ip ? parseIp(ip) : null, prefix, peer: null })),
        routes: [],
        gateway: null,
        dns: null,
        arp: {},
        macTable: {},
        pending: [],
        udpPorts: [],
        tcpPorts: [],
        dnsCache: {},
        nextPort: 51000,
        ipId: 100,
    };
}

function link(net: Net, a: string, ai: string, b: string, bi: string) {
    const da = net.devices[a].ifaces.find((i) => i.name === ai)!;
    const db = net.devices[b].ifaces.find((i) => i.name === bi)!;
    da.peer = { dev: b, iface: bi };
    db.peer = { dev: a, iface: ai };
}

/** The whole map: three home devices, a home router with NAT, two routers in "the internet", a DNS server and a web server. */
export function buildHome(): Net {
    const net: Net = { devices: {}, order: [], now: 0 };
    const add = (d: Device) => {
        net.devices[d.id] = d;
        net.order.push(d.id);
    };
    const sw = (id: string, label: string, x: number, y: number, n: number) =>
        mkDevice(
            id,
            "switch",
            label,
            "🔀",
            x,
            y,
            Array.from({ length: n }, (_, i) => [`p${i + 1}`, `02:5e:00:00:${id === "SW1" ? "01" : "02"}:0${i + 1}`, null, 0]),
        );
    add(mkDevice("PC1", "host", "PC1", "💻", 10, 22, [["eth0", "02:aa:00:00:00:01", "192.168.1.10", 24]]));
    add(mkDevice("PC2", "host", "PC2", "🖥", 10, 50, [["eth0", "02:aa:00:00:00:02", "192.168.1.11", 24]]));
    add(mkDevice("PC3", "host", "Laptop", "📱", 10, 78, [["eth0", "02:aa:00:00:00:03", "192.168.1.12", 24]]));
    add(sw("SW1", "Switch 1", 28, 50, 4));
    add(mkDevice("HR", "router", "Home router", "📡", 44, 50, [["lan", "02:aa:00:00:00:10", "192.168.1.1", 24], ["wan", "02:aa:00:00:00:11", "198.51.100.2", 30]]));
    add(mkDevice("ISP", "router", "ISP router", "🏢", 58, 28, [["wan", "02:aa:00:00:00:20", "198.51.100.1", 30], ["core", "02:aa:00:00:00:21", "192.0.2.1", 30]]));
    add(mkDevice("EDGE", "router", "Edge router", "🌐", 72, 50, [["up", "02:aa:00:00:00:30", "192.0.2.2", 30], ["lan", "02:aa:00:00:00:31", "203.0.113.1", 24]]));
    add(sw("SW2", "Switch 2", 84, 50, 3));
    add(mkDevice("DNS", "dns", "DNS server", "📖", 94, 22, [["eth0", "02:aa:00:00:00:53", SERVER_IPS.dns, 24]]));
    add(mkDevice("WEB", "web", "Web server", "🗄", 94, 78, [["eth0", "02:aa:00:00:00:80", SERVER_IPS.web, 24]]));
    link(net, "PC1", "eth0", "SW1", "p1");
    link(net, "PC2", "eth0", "SW1", "p2");
    link(net, "HR", "lan", "SW1", "p3");
    link(net, "PC3", "eth0", "SW1", "p4");
    link(net, "HR", "wan", "ISP", "wan");
    link(net, "ISP", "core", "EDGE", "up");
    link(net, "EDGE", "lan", "SW2", "p1");
    link(net, "DNS", "eth0", "SW2", "p2");
    link(net, "WEB", "eth0", "SW2", "p3");
    const d = net.devices;
    for (const id of ["PC1", "PC2", "PC3"]) {
        d[id].gateway = parseIp("192.168.1.1");
        d[id].dns = parseIp(SERVER_IPS.dns);
    }
    d.DNS.gateway = parseIp("203.0.113.1");
    d.WEB.gateway = parseIp("203.0.113.1");
    d.DNS.udpPorts = [53];
    d.WEB.tcpPorts = [80, 443];
    d.HR.nat = { inside: "lan", outside: "wan", table: [], next: 40001 };
    d.HR.routes = [{ dest: 0, prefix: 0, via: parseIp("198.51.100.1"), iface: "wan" }];
    d.ISP.routes = [{ dest: parseIp("203.0.113.0")!, prefix: 24, via: parseIp("192.0.2.2"), iface: "core" }];
    d.EDGE.routes = [{ dest: 0, prefix: 0, via: parseIp("192.0.2.1"), iface: "up" }];
    return net;
}

export const cloneNet = (net: Net): Net => structuredClone(net);

export const ipOf = (net: Net, id: string): number | null => net.devices[id].ifaces.find((i) => i.ip !== null)?.ip ?? null;
export const deviceByIp = (net: Net, ip: number): Device | null => net.order.map((id) => net.devices[id]).find((d) => d.ifaces.some((i) => i.ip === ip)) ?? null;

/** Change a host's settings, the way the "network settings" form does. Empty or wrong text leaves that setting unset. */
export function configure(net: Net, id: string, cfg: { ip: string; mask: string; gw: string }, parsePrefix: (s: string) => number | null) {
    const d = net.devices[id];
    const i = d.ifaces[0];
    const ip = parseIp(cfg.ip);
    const p = parsePrefix(cfg.mask);
    i.ip = ip !== null && p !== null ? ip : null;
    i.prefix = p ?? 0;
    d.gateway = parseIp(cfg.gw);
    d.arp = {};
    d.pending = [];
}

export function readConfig(net: Net, id: string): { ip: string; mask: string; gw: string } {
    const d = net.devices[id];
    const i = d.ifaces[0];
    const maskNum = i.prefix <= 0 ? 0 : (0xffffffff << (32 - i.prefix)) >>> 0;
    return { ip: i.ip === null ? "" : fmtIp(i.ip), mask: i.ip === null ? "" : fmtIp(maskNum), gw: d.gateway === null ? "" : fmtIp(d.gateway) };
}

// ---------- the simulator ----------

export function newSim(net: Net): Sim {
    return { net, steps: [], queue: [], inbox: [], ipHops: 0, dropIpHop: null, noRoute: false };
}

const dev = (sim: Sim, id: string) => sim.net.devices[id];
const ifaceOf = (d: Device, name: string) => d.ifaces.find((i) => i.name === name)!;

function note(sim: Sim, kind: Step["kind"], at: string, text: string, extra: Partial<Step> = {}) {
    sim.steps.push({ n: sim.steps.length, kind, at, text, seg: sim.seg, ...extra });
}

export function routesOf(d: Device): Route[] {
    const out: Route[] = [];
    for (const i of d.ifaces) if (i.ip !== null && i.peer) out.push({ dest: networkOf(i.ip, i.prefix), prefix: i.prefix, via: null, iface: i.name });
    out.push(...d.routes);
    if (d.kind !== "router" && d.kind !== "switch" && d.gateway !== null) {
        const gwIface = d.ifaces.find((i) => i.ip !== null && sameSubnet(i.ip, d.gateway!, i.prefix));
        if (gwIface) out.push({ dest: 0, prefix: 0, via: d.gateway, iface: gwIface.name });
    }
    return out;
}

/** A short label for a packet on the wire. */
export function frameLabel(f: Frame): string {
    if (f.arp) return f.arp.op === 1 ? `ARP: who has ${fmtIp(f.arp.tpa)}?` : `ARP reply: ${fmtIp(f.arp.spa)} is at ${f.arp.sha}`;
    const p = f.ip!;
    const l = p.payload;
    if (l.kind === "icmp") {
        if (l.type === 8) return `ICMP echo request (ttl ${p.ttl})`;
        if (l.type === 0) return "ICMP echo reply";
        if (l.type === 11) return "ICMP time exceeded";
        return l.code === 3 ? "ICMP port unreachable" : "ICMP destination unreachable";
    }
    if (l.kind === "udp") return l.data?.proto === "dns" ? (l.data.qr === 0 ? `UDP DNS query ${l.data.name}` : "UDP DNS answer") : `UDP ${l.sport}→${l.dport}`;
    const fl = l.flags.join("+");
    return `TCP ${fl}${l.len ? ` ${l.len}B` : ""} seq=${l.seq}`;
}

function emit(sim: Sim, d: Device, ifaceName: string, frame: Frame) {
    const i = ifaceOf(d, ifaceName);
    if (!i.peer) {
        note(sim, "drop", d.id, "The cable is not plugged in, so the frame goes nowhere.");
        return;
    }
    if (frame.type === ETH_IP) {
        sim.ipHops++;
        if (sim.dropIpHop === sim.ipHops) {
            note(sim, "drop", d.id, `Lost on the wire between ${d.label} and ${dev(sim, i.peer.dev).label}. Nobody tells the sender.`, { to: i.peer.dev, frame });
            return;
        }
    }
    sim.steps.push({ n: sim.steps.length, kind: "hop", at: d.id, to: i.peer.dev, text: frameLabel(frame), frame, seg: sim.seg });
    sim.queue.push({ dev: i.peer.dev, iface: i.peer.iface, frame });
}

function transmit(sim: Sim, d: Device, outIface: string, nextHop: number, pkt: IpPacket) {
    const i = ifaceOf(d, outIface);
    const mac = d.arp[fmtIp(nextHop)];
    if (mac) {
        emit(sim, d, outIface, { src: i.mac, dst: mac, type: ETH_IP, ip: pkt });
        return;
    }
    const already = d.pending.some((p) => p.ip === nextHop && p.iface === outIface);
    d.pending.push({ ip: nextHop, iface: outIface, pkt });
    if (already) return;
    note(sim, "note", d.id, `${d.label} does not know the MAC address of ${fmtIp(nextHop)}, so it asks with ARP.`);
    emit(sim, d, outIface, { src: i.mac, dst: BROADCAST_MAC, type: ETH_ARP, arp: { op: 1, sha: i.mac, spa: i.ip ?? 0, tha: "00:00:00:00:00:00", tpa: nextHop } });
}

const l4Len = (p: Tcp | Udp | Icmp) => (p.kind === "tcp" ? 20 + p.len : p.kind === "udp" ? p.len : 8);

export type Outgoing = { dst: number; proto: 1 | 6 | 17; payload: Tcp | Udp | Icmp; ttl?: number; src?: number };

/** A device creates a packet and sends it. Returns false when it has no route. */
export function originate(sim: Sim, id: string, o: Outgoing): boolean {
    const d = dev(sim, id);
    const r = lookupRoute(routesOf(d), o.dst);
    if (!r) {
        sim.noRoute = true;
        note(sim, "drop", id, `${d.label} has no route to ${fmtIp(o.dst)}. With no default gateway it can only talk to its own subnet.`);
        return false;
    }
    const out = ifaceOf(d, r.iface);
    if (out.ip === null) {
        sim.noRoute = true;
        note(sim, "drop", id, `${d.label} has no IP address on ${out.name}.`);
        return false;
    }
    const pkt: IpPacket = { src: o.src ?? out.ip, dst: o.dst, ttl: o.ttl ?? 64, proto: o.proto, id: d.ipId++, len: 20 + l4Len(o.payload), payload: o.payload };
    transmit(sim, d, r.iface, r.via ?? o.dst, pkt);
    return true;
}

function icmpError(sim: Sim, d: Device, inIface: Iface, pkt: IpPacket, type: 11 | 3, code: number) {
    const l = pkt.payload;
    const port = l.kind === "icmp" ? l.id : l.sport;
    originate(sim, d.id, {
        dst: pkt.src,
        src: inIface.ip ?? undefined,
        proto: 1,
        payload: { kind: "icmp", type, code, id: 0, seq: 0, quoted: { src: pkt.src, dst: pkt.dst, proto: l.kind, port } },
    });
}

// ----- NAT -----

function natOutbound(d: Device, pkt: IpPacket): IpPacket {
    const nat = d.nat!;
    const l = pkt.payload;
    if (l.kind === "icmp" && l.type !== 8) return pkt;
    const inPort = l.kind === "icmp" ? l.id : l.sport;
    let e = nat.table.find((t) => t.proto === l.kind && t.insideIp === pkt.src && t.insidePort === inPort);
    if (!e) {
        e = { proto: l.kind, insideIp: pkt.src, insidePort: inPort, outsidePort: nat.next++ };
        nat.table.push(e);
    }
    const outIp = ifaceOf(d, nat.outside).ip!;
    const payload: Tcp | Udp | Icmp = l.kind === "icmp" ? { ...l, id: e.outsidePort } : { ...l, sport: e.outsidePort };
    return { ...pkt, src: outIp, payload };
}

function natInbound(d: Device, pkt: IpPacket): IpPacket | null {
    const nat = d.nat!;
    const l = pkt.payload;
    if (l.kind === "icmp" && l.quoted) {
        const q = l.quoted;
        const e = nat.table.find((t) => t.proto === q.proto && t.outsidePort === q.port);
        if (!e) return null;
        return { ...pkt, dst: e.insideIp, payload: { ...l, quoted: { ...q, src: e.insideIp, port: e.insidePort } } };
    }
    const outPort = l.kind === "icmp" ? l.id : l.dport;
    if (l.kind === "icmp" && l.type !== 0) return null;
    const e = nat.table.find((t) => t.proto === l.kind && t.outsidePort === outPort);
    if (!e) return null;
    const payload: Tcp | Udp | Icmp = l.kind === "icmp" ? { ...l, id: e.insidePort } : { ...l, dport: e.insidePort };
    return { ...pkt, dst: e.insideIp, payload };
}

// ----- receiving -----

function receive(sim: Sim, id: string, ifaceName: string, frame: Frame) {
    const d = dev(sim, id);
    const i = ifaceOf(d, ifaceName);
    if (d.kind === "switch") return switchReceive(sim, d, i, frame);
    if (frame.dst !== i.mac && frame.dst !== BROADCAST_MAC) {
        note(sim, "drop", id, `${d.label}'s network card ignores the frame: it is addressed to ${frame.dst}, not to ${i.mac}.`, { frame });
        return;
    }
    if (frame.arp) return arpReceive(sim, d, i, frame.arp);
    ipReceive(sim, d, i, frame.ip!);
}

function switchReceive(sim: Sim, d: Device, i: Iface, f: Frame) {
    const known = d.macTable[f.src];
    d.macTable[f.src] = i.name;
    if (known !== i.name) note(sim, "note", d.id, `${d.label} learns: ${f.src} is on port ${i.name}.`);
    const out = f.dst === BROADCAST_MAC ? undefined : d.macTable[f.dst];
    if (out) {
        if (out === i.name) {
            note(sim, "drop", d.id, `${f.dst} is on the same port ${out}, so the switch does not send the frame back.`);
            return;
        }
        emit(sim, d, out, f);
        return;
    }
    note(sim, "note", d.id, f.dst === BROADCAST_MAC ? `${d.label} sends a broadcast out of every other port.` : `${d.label} does not know ${f.dst} yet, so it floods the frame out of every other port.`);
    for (const o of d.ifaces) if (o.name !== i.name) emit(sim, d, o.name, f);
}

function arpReceive(sim: Sim, d: Device, i: Iface, a: Arp) {
    if (i.ip === null || a.tpa !== i.ip) {
        note(sim, "drop", d.id, `${d.label} ignores the ARP request: it is looking for ${fmtIp(a.tpa)}, not for ${i.ip === null ? "an unset address" : fmtIp(i.ip)}.`);
        return;
    }
    d.arp[fmtIp(a.spa)] = a.sha;
    note(sim, "note", d.id, `${d.label} saves ${fmtIp(a.spa)} = ${a.sha} in its ARP cache.`);
    if (a.op === 1) {
        emit(sim, d, i.name, { src: i.mac, dst: a.sha, type: ETH_ARP, arp: { op: 2, sha: i.mac, spa: i.ip, tha: a.sha, tpa: a.spa } });
        return;
    }
    const waiting = d.pending.filter((p) => p.ip === a.spa && p.iface === i.name);
    d.pending = d.pending.filter((p) => !(p.ip === a.spa && p.iface === i.name));
    for (const p of waiting) emit(sim, d, i.name, { src: i.mac, dst: a.sha, type: ETH_IP, ip: p.pkt });
}

function ipReceive(sim: Sim, d: Device, i: Iface, ipIn: IpPacket) {
    let ip = ipIn;
    let translated = false;
    if (d.nat && i.name === d.nat.outside && ip.dst === i.ip) {
        const t = natInbound(d, ip);
        if (t) {
            note(sim, "note", d.id, `NAT: ${d.label} turns the destination ${fmtIp(ip.dst)}:${portOf(ip)} back into ${fmtIp(t.dst)}:${portOf(t)}.`);
            ip = t;
            translated = true;
        } else if (!(ip.payload.kind === "icmp" && ip.payload.type === 8)) {
            note(sim, "drop", d.id, `NAT: no mapping for port ${portOf(ip)}. Nobody inside asked for this, so the router drops it.`);
            return;
        }
    }
    const local = !translated && d.ifaces.some((x) => x.ip === ip.dst);
    if (local) return deliver(sim, d, i, ip);
    if (d.kind !== "router") {
        note(sim, "drop", d.id, `${d.label} is not a router. The packet is for ${fmtIp(ip.dst)}, so it is dropped.`);
        return;
    }
    if (ip.ttl <= 1) {
        note(sim, "note", d.id, `${d.label} lowers the TTL to 0 and throws the packet away. It tells the sender with ICMP "time exceeded".`);
        icmpError(sim, d, i, ip, 11, 0);
        return;
    }
    const fwd: IpPacket = { ...ip, ttl: ip.ttl - 1 };
    const r = lookupRoute(routesOf(d), ip.dst);
    if (!r) {
        note(sim, "note", d.id, `${d.label} has no route to ${fmtIp(ip.dst)}. It answers with ICMP "destination unreachable".`);
        icmpError(sim, d, i, ip, 3, 0);
        return;
    }
    let out = fwd;
    if (d.nat && r.iface === d.nat.outside && i.name === d.nat.inside) {
        out = natOutbound(d, fwd);
        note(sim, "note", d.id, `NAT: ${d.label} rewrites the source ${fmtIp(fwd.src)}:${portOf(fwd)} to ${fmtIp(out.src)}:${portOf(out)} and remembers it.`);
    }
    note(sim, "note", d.id, `${d.label} routes ${fmtIp(ip.dst)} with ${r.via === null ? `the connected route ${cidr(r.dest, r.prefix)}` : `${cidr(r.dest, r.prefix)} via ${fmtIp(r.via)}`}. TTL ${ip.ttl} → ${fwd.ttl}.`);
    transmit(sim, d, r.iface, r.via ?? out.dst, out);
}

export function portOf(p: IpPacket): number {
    const l = p.payload;
    return l.kind === "icmp" ? l.id : l.kind === "tcp" || l.kind === "udp" ? (l.sport === 0 ? l.dport : l.sport) : 0;
}

function deliver(sim: Sim, d: Device, i: Iface, ip: IpPacket) {
    sim.inbox.push({ dev: d.id, iface: i.name, ip });
    const l = ip.payload;
    if (l.kind === "icmp") {
        if (l.type === 8) {
            note(sim, "note", d.id, `${d.label} answers the ping with an echo reply.`);
            originate(sim, d.id, { dst: ip.src, src: ip.dst, proto: 1, payload: { kind: "icmp", type: 0, code: 0, id: l.id, seq: l.seq } });
        }
        return;
    }
    if (l.kind === "udp") {
        if (!d.udpPorts.includes(l.dport)) {
            note(sim, "note", d.id, `Nothing listens on UDP port ${l.dport}, so ${d.label} sends ICMP "port unreachable".`);
            icmpError(sim, d, i, ip, 3, 3);
            return;
        }
        if (d.kind === "dns" && l.data?.proto === "dns" && l.data.qr === 0) dnsServe(sim, d, ip, l);
    }
}

function dnsServe(sim: Sim, d: Device, ip: IpPacket, q: Udp) {
    const query = q.data as Extract<App, { proto: "dns" }>;
    const name = query.name.toLowerCase();
    const cached = d.dnsCache[name];
    let reply: Extract<App, { proto: "dns" }>;
    if (cached && cached.expires > sim.net.now) {
        reply = { proto: "dns", id: query.id, qr: 1, name, rcode: "NOERROR", answer: { ip: cached.ip, ttl: Math.round(cached.expires - sim.net.now) }, cached: true };
        note(sim, "note", d.id, `${d.label} has ${name} in its cache (${reply.answer!.ttl} s left), so it answers at once.`);
    } else {
        const rec = ZONE[name];
        if (!rec) {
            reply = { proto: "dns", id: query.id, qr: 1, name, rcode: "NXDOMAIN", how: ["asks a root server", "gets no such name"] };
            note(sim, "note", d.id, `${d.label} asks around. Nobody knows ${name}: NXDOMAIN.`);
        } else {
            d.dnsCache[name] = { ip: rec.ip, expires: sim.net.now + rec.ttl };
            reply = { proto: "dns", id: query.id, qr: 1, name, rcode: "NOERROR", answer: { ip: rec.ip, ttl: rec.ttl }, cached: false, how: ["asks a root server: ask .com", "asks the .com server: ask example.com's server", "asks example.com's own server: the answer"] };
            note(sim, "note", d.id, `${d.label} does not know ${name}. It asks the root, the .com server and the name's own server, then keeps the answer for ${rec.ttl} s.`);
        }
    }
    originate(sim, d.id, { dst: ip.src, src: ip.dst, proto: 17, payload: { kind: "udp", sport: 53, dport: q.sport, len: 8 + appLen(reply), data: reply } });
}

export function appLen(a: App | undefined): number {
    if (!a) return 0;
    if (a.proto === "http") return a.text.length;
    return 12 + a.name.length + 2 + 4 + (a.answer ? 16 : 0);
}

/** Run until nothing is travelling any more. Packets still waiting for an ARP answer are given up. */
export function run(sim: Sim, limit = 600) {
    let guard = 0;
    while (sim.queue.length && guard++ < limit) {
        const q = sim.queue.shift()!;
        receive(sim, q.dev, q.iface, q.frame);
    }
    for (const id of sim.net.order) {
        const d = sim.net.devices[id];
        if (d.pending.length) {
            note(sim, "drop", id, `Nobody answered the ARP request for ${fmtIp(d.pending[0].ip)}. ${d.label} gives up: host unreachable.`);
            d.pending = [];
        }
    }
}

// ---------- high-level helpers used by the terminal, the missions and the tests ----------

export type PingResult = { kind: "reply" | "ttl" | "unreach" | "timeout" | "noroute"; from: number | null; ttl: number | null; steps: Step[]; hops: number };

export function ping(net: Net, from: string, dst: number, ttl = 64, seq = 1): PingResult {
    const sim = newSim(net);
    const id = 4242;
    const ok = originate(sim, from, { dst, proto: 1, ttl, payload: { kind: "icmp", type: 8, code: 0, id, seq } });
    if (ok) run(sim);
    for (const m of sim.inbox) {
        const l = m.ip.payload;
        if (m.dev !== from || l.kind !== "icmp") continue;
        const hops = sim.steps.filter((s) => s.kind === "hop" && s.frame?.ip).length;
        if (l.type === 0 && l.id === id) return { kind: "reply", from: m.ip.src, ttl: m.ip.ttl, steps: sim.steps, hops };
        if (l.type === 11) return { kind: "ttl", from: m.ip.src, ttl: null, steps: sim.steps, hops };
        if (l.type === 3) return { kind: "unreach", from: m.ip.src, ttl: null, steps: sim.steps, hops };
    }
    return { kind: ok ? "timeout" : "noroute", from: null, ttl: null, steps: sim.steps, hops: 0 };
}

/** Traceroute the way Windows tracert does it: echo requests with TTL 1, 2, 3… Each router that drops one answers "time exceeded". */
export function traceroute(net: Net, from: string, dst: number, maxHops = 8) {
    const hops: { ttl: number; from: number | null; reached: boolean }[] = [];
    const steps: Step[] = [];
    for (let ttl = 1; ttl <= maxHops; ttl++) {
        const r = ping(net, from, dst, ttl, ttl);
        steps.push(...r.steps);
        hops.push({ ttl, from: r.from, reached: r.kind === "reply" });
        if (r.kind === "reply" || r.kind === "noroute" || r.kind === "unreach") break;
    }
    return { hops, steps };
}

export type DnsResult = { ok: boolean; rcode: "NOERROR" | "NXDOMAIN" | "TIMEOUT"; ip: number | null; ttl: number; source: "host cache" | "resolver cache" | "resolver (asked other servers)" | "none"; how: string[]; steps: Step[] };

export function dnsLookup(net: Net, from: string, name: string): DnsResult {
    const d = net.devices[from];
    const n = name.toLowerCase();
    const hit = d.dnsCache[n];
    if (hit && hit.expires > net.now) return { ok: true, rcode: "NOERROR", ip: hit.ip, ttl: Math.round(hit.expires - net.now), source: "host cache", how: [], steps: [] };
    if (d.dns === null) return { ok: false, rcode: "TIMEOUT", ip: null, ttl: 0, source: "none", how: [], steps: [] };
    const sim = newSim(net);
    const sport = d.nextPort++;
    const qid = 0x1a2b;
    originate(sim, from, { dst: d.dns, proto: 17, payload: { kind: "udp", sport, dport: 53, len: 8 + appLen({ proto: "dns", id: qid, qr: 0, name: n }), data: { proto: "dns", id: qid, qr: 0, name: n } } });
    run(sim);
    for (const m of sim.inbox) {
        const l = m.ip.payload;
        if (m.dev === from && l.kind === "udp" && l.data?.proto === "dns" && l.data.qr === 1 && l.dport === sport) {
            const a = l.data;
            if (a.rcode === "NXDOMAIN") return { ok: false, rcode: "NXDOMAIN", ip: null, ttl: 0, source: "resolver (asked other servers)", how: a.how ?? [], steps: sim.steps };
            d.dnsCache[n] = { ip: a.answer!.ip, expires: net.now + a.answer!.ttl };
            return { ok: true, rcode: "NOERROR", ip: a.answer!.ip, ttl: a.answer!.ttl, source: a.cached ? "resolver cache" : "resolver (asked other servers)", how: a.how ?? [], steps: sim.steps };
        }
    }
    return { ok: false, rcode: "TIMEOUT", ip: null, ttl: 0, source: "none", how: [], steps: sim.steps };
}

/** What a switch does with one frame. Pure, used by the "which ports?" missions. */
export function switchForward(table: Record<string, number>, ports: number, inPort: number, src: string, dst: string): { out: number[]; table: Record<string, number>; flooded: boolean } {
    const t = { ...table, [src]: inPort };
    const known = dst === BROADCAST_MAC ? undefined : t[dst];
    if (known !== undefined) return { out: known === inPort ? [] : [known], table: t, flooded: false };
    return { out: Array.from({ length: ports }, (_, i) => i + 1).filter((p) => p !== inPort), table: t, flooded: true };
}
