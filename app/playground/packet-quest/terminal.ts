// The little terminal on each host: help, ip addr, ip route, arp -a, ping, traceroute, nslookup, curl, wait.
// It runs the commands on the real simulated network and returns text plus the steps to replay on the map.

import { fmtIp, maskOf, parseIp, cidr } from "./ip";
import { cloneNet, deviceByIp, dnsLookup, ipOf, ping, routesOf, traceroute, type Net, type Step } from "./net";
import { replayTcp } from "./flow";
import { scenario, simulateTcp, type TcpResult } from "./tcp";
import type { SimLine } from "../components/sim";

export type CmdResult = { lines: SimLine[]; steps: Step[]; tcp?: { result: TcpResult; client: string; server: string; reqText: string; respText: string }; ok: boolean };

/** Lower case, single spaces, no http:// and no trailing slash, so equal commands compare equal. */
export function normalize(line: string): string {
    return line
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ")
        .replace(/^tracert\b/, "traceroute")
        .replace(/^ifconfig\b/, "ip addr")
        .replace(/http:\/\//, "")
        .replace(/\/+$/, "");
}

const out = (text: string): SimLine => ({ kind: "out", text });
const err = (text: string): SimLine => ({ kind: "err", text });
const info = (text: string): SimLine => ({ kind: "info", text });

export const HELP = [
    "ip addr            show this host's address, mask and MAC",
    "ip route           show the routing table",
    "arp -a             show the ARP cache (IP to MAC)",
    "ping <ip|name>     send ICMP echo requests",
    "traceroute <ip>    list the routers on the way (also: tracert)",
    "nslookup <name>    ask the DNS server for an address",
    "curl <url>         fetch a web page over HTTP (port 80)",
    "wait <seconds>     let time pass (DNS entries expire)",
    "clear              clear the screen",
];

function resolve(net: Net, host: string, target: string): { ip: number | null; steps: Step[]; lines: SimLine[] } {
    const ip = parseIp(target);
    if (ip !== null) return { ip, steps: [], lines: [] };
    const r = dnsLookup(net, host, target);
    if (!r.ok) return { ip: null, steps: r.steps, lines: [] };
    return { ip: r.ip, steps: r.steps, lines: [info(`(${target} is ${fmtIp(r.ip!)}, found by DNS${r.source === "host cache" ? " in this host's cache" : ""})`)] };
}

function parseUrl(arg: string): { scheme: "http" | "https"; host: string; path: string } | null {
    const m = /^(?:(https?):\/\/)?([^/\s:]+)(?::\d+)?(\/\S*)?$/i.exec(arg);
    if (!m) return null;
    return { scheme: (m[1]?.toLowerCase() as "http" | "https") ?? "http", host: m[2].toLowerCase(), path: m[3] ?? "/" };
}

export function runCommand(net: Net, host: string, line: string): CmdResult {
    const text = normalize(line);
    const [cmd, ...args] = text.split(" ");
    const d = net.devices[host];
    const res = (lines: SimLine[], ok = true, steps: Step[] = []): CmdResult => ({ lines, steps, ok });
    if (!text) return res([]);

    if (text === "help") return res(HELP.map(out));

    if (text === "ip addr") {
        const i = d.ifaces[0];
        if (i.ip === null) return res([out(`${i.name}: mac ${i.mac}`), err("no IP address is set")], false);
        return res([out(`${i.name}: ${cidr(i.ip, i.prefix)}  mask ${fmtIp(maskOf(i.prefix))}  mac ${i.mac}`), out(`default gateway: ${d.gateway === null ? "none" : fmtIp(d.gateway)}`), out(`dns server: ${d.dns === null ? "none" : fmtIp(d.dns)}`)]);
    }

    if (text === "ip route" || text === "route") {
        const rows = routesOf(d).map((r) => (r.prefix === 0 ? `default via ${fmtIp(r.via!)} dev ${r.iface}` : `${cidr(r.dest, r.prefix)} dev ${r.iface}${r.via !== null ? ` via ${fmtIp(r.via)}` : " (directly connected)"}`));
        return res(rows.length ? rows.map(out) : [err("the routing table is empty")], rows.length > 0);
    }

    if (text === "arp -a" || text === "arp") {
        const rows = Object.entries(d.arp).map(([ip, mac]) => `? (${ip}) at ${mac} on ${d.ifaces[0].name}`);
        return res(rows.length ? rows.map(out) : [info("the ARP cache is empty. Talk to a neighbour first (try ping).")]);
    }

    if (cmd === "wait") {
        const n = Number(args[0]);
        if (!Number.isFinite(n) || n < 0 || n > 86400) return res([err("usage: wait <seconds>")], false);
        net.now += n;
        return res([info(`${n} seconds pass. The clock is now ${net.now} s.`)]);
    }

    if (cmd === "ping") {
        if (!args[0]) return res([err("usage: ping <ip or name>")], false);
        const t = resolve(net, host, args[0]);
        if (t.ip === null) return res([err(`ping: ${args[0]}: Name or service not known`)], false, t.steps);
        const first = ping(net, host, t.ip, 64, 1);
        const lines: SimLine[] = [...t.lines, out(`PING ${fmtIp(t.ip)}: 3 echo requests`)];
        let got = 0;
        for (let s = 1; s <= 3; s++) {
            const r = s === 1 ? first : ping(net, host, t.ip, 64, s);
            if (r.kind === "reply") {
                got++;
                lines.push(out(`64 bytes from ${fmtIp(r.from!)}: icmp_seq=${s} ttl=${r.ttl} time=${r.hops * 4} ms`));
            } else if (r.kind === "ttl") lines.push(err(`From ${fmtIp(r.from!)} icmp_seq=${s} Time to live exceeded`));
            else if (r.kind === "unreach") lines.push(err(`From ${fmtIp(r.from!)} icmp_seq=${s} Destination Unreachable`));
            else if (r.kind === "noroute") lines.push(err("ping: connect: Network is unreachable"));
            else lines.push(err(`From ${fmtIp(ipOf(net, host) ?? 0)} icmp_seq=${s} Destination Host Unreachable`));
        }
        lines.push(info(`${got} of 3 replies`));
        return res(lines, got === 3, [...t.steps, ...first.steps]);
    }

    if (cmd === "traceroute") {
        if (!args[0]) return res([err("usage: traceroute <ip or name>")], false);
        const t = resolve(net, host, args[0]);
        if (t.ip === null) return res([err(`traceroute: unknown host ${args[0]}`)], false, t.steps);
        const tr = traceroute(net, host, t.ip);
        const lines: SimLine[] = [...t.lines, out(`traceroute to ${fmtIp(t.ip)}, ${8} hops max (ICMP echo probes, TTL 1, 2, 3...)`)];
        for (const h of tr.hops) lines.push(out(`${String(h.ttl).padStart(2)}  ${h.from === null ? "* * *" : fmtIp(h.from)}${deviceByIp(net, h.from ?? -1) ? `  (${deviceByIp(net, h.from!)!.label})` : ""}`));
        const reached = tr.hops.some((h) => h.reached);
        if (!reached) lines.push(err("did not reach the destination"));
        return res(lines, reached, [...t.steps, ...tr.steps]);
    }

    if (cmd === "nslookup") {
        if (!args[0]) return res([err("usage: nslookup <name>")], false);
        if (parseIp(args[0]) !== null) return res([err("nslookup here looks up names, not addresses")], false);
        if (d.dns === null) return res([err(";; no DNS server is set on this host")], false);
        const r = dnsLookup(net, host, args[0]);
        const lines: SimLine[] = [out(`Server:   ${fmtIp(d.dns)}`), out(`Address:  ${fmtIp(d.dns)}#53`), out("")];
        if (r.rcode === "TIMEOUT") return res([...lines, err(";; connection timed out; no servers could be reached")], false, r.steps);
        if (r.rcode === "NXDOMAIN") {
            lines.push(err(`** server can't find ${args[0]}: NXDOMAIN`));
            if (r.how.length) lines.push(...r.how.map((h) => info(`   the server ${h}`)));
            return res(lines, false, r.steps);
        }
        lines.push(out(r.source === "host cache" ? "Answer from this host's own cache:" : "Non-authoritative answer:"), out(`Name:     ${args[0]}`), out(`Address:  ${fmtIp(r.ip!)}`), info(`TTL ${r.ttl} s left. Source: ${r.source}.`));
        for (const h of r.how) lines.push(info(`   the resolver ${h}`));
        return res(lines, true, r.steps);
    }

    if (cmd === "curl") {
        if (!args[0]) return res([err("usage: curl http://<name or ip>/<path>")], false);
        const u = parseUrl(args[0]);
        if (!u) return res([err(`curl: (3) URL rejected: ${args[0]}`)], false);
        if (u.scheme === "https") {
            return res([info("This lab speaks plain HTTP on port 80."), info("With https, a TLS layer sits between TCP and HTTP and encrypts the HTTP text, so the routers on the way cannot read it."), info("Try the same address with http://.")], false);
        }
        const t = resolve(net, host, u.host);
        if (t.ip === null) return res([err(`curl: (6) Could not resolve host: ${u.host}`)], false, t.steps);
        const target = deviceByIp(net, t.ip);
        const reach = ping(cloneNet(net), host, t.ip);
        if (!target || reach.kind !== "reply") return res([...t.lines, err(`curl: (28) Failed to connect to ${fmtIp(t.ip)} port 80: no answer (host unreachable)`)], false, t.steps);
        const clientIp = ipOf(net, host);
        if (clientIp === null) return res([err("curl: this host has no IP address")], false);
        const open = target.tcpPorts.includes(80);
        const reqText = `GET ${u.path} HTTP/1.1\r\nHost: ${u.host}\r\nUser-Agent: curl/8\r\nAccept: */*\r\n\r\n`;
        const body = u.path === "/" ? "<html><body>Hello from example.com!</body></html>" : "Not found";
        const respText = `HTTP/1.1 ${u.path === "/" ? "200 OK" : "404 Not Found"}\r\nContent-Type: text/html\r\nContent-Length: ${body.length}\r\n\r\n${body}`;
        const result = simulateTcp(scenario({ clientIsn: 2000, serverIsn: 9000, request: reqText.length, response: respText.length, mss: 1460, portOpen: open }));
        const cport = d.nextPort++;
        const rp = replayTcp(net, { client: host, server: target.id, cport, sport: 80, reqText, respText }, result);
        const lines: SimLine[] = [...t.lines, info(`* Trying ${fmtIp(t.ip)}:80...`)];
        if (!open) {
            lines.push(err(`curl: (7) Failed to connect to ${fmtIp(t.ip)} port 80: Connection refused`), info("The host answered the SYN with RST: nothing listens on port 80."));
            return { lines, steps: [...t.steps, ...rp.steps], ok: false, tcp: { result, client: host, server: target.id, reqText, respText } };
        }
        lines.push(info(`* Connected to ${u.host} (${fmtIp(t.ip)}) port 80`));
        reqText.trimEnd().split("\r\n").forEach((l) => lines.push(out(`> ${l}`)));
        lines.push(out(">"));
        respText.split("\r\n").forEach((l) => lines.push(out(`< ${l}`)));
        lines.push(info("* Connection closed (FIN, ACK, FIN, ACK)"));
        if (rp.seenAs && rp.seenAs.ip !== clientIp) lines.push(info(`* The server saw you as ${fmtIp(rp.seenAs.ip)}:${rp.seenAs.port}, not ${fmtIp(clientIp)}:${cport}. That is NAT.`));
        return { lines, steps: [...t.steps, ...rp.steps], ok: true, tcp: { result, client: host, server: target.id, reqText, respText } };
    }

    return res([err(`${cmd}: command not found. Type help.`)], false);
}
