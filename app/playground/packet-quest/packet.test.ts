// Checks Packet Quest: the networking engine against hand-worked examples and independent calculations,
// and every mission: solvable, not solved at the start, and a list of plausible wrong answers that must be rejected.
// Run with: npm run test:packet
import { bitsToText, crc32, noisyCable, parityBit, parityOk, sumChecksum, textBytes, textToBits, toBits, bitsToBytes, rng } from "./bits";
import { BROADCAST_MAC, buildHome, cloneNet, deviceByIp, dnsLookup, ipOf, newSim, originate, ping, run, switchForward, traceroute } from "./net";
import { fmtIp, fragment, hostRange, isHostAddress, isPrivate, lookupRoute, maskOf, networkOf, broadcastOf, parseIp, parsePrefix, prefixOfMask, sameSubnet, usableHosts, type Route } from "./ip";
import { replayTcp } from "./flow";
import { missions, WORLDS } from "./missions";
import { check, emptyAnswer, tcpQuestions } from "./tasks";
import { runCommand } from "./terminal";
import { scenario, segText, simulateTcp, type Seg } from "./tcp";
import { tcpStream, udpStream } from "./udp";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const truthy = (name: string, v: unknown) => {
    if (!v) fail(name);
};
const ip = (s: string) => parseIp(s)!;

// ---------- independent subnet maths: work on strings of 32 bits ----------
const bits32 = (s: string) =>
    s
        .split(".")
        .map((p) => Number(p).toString(2).padStart(8, "0"))
        .join("");
const fromBits = (b: string) => [0, 8, 16, 24].map((i) => parseInt(b.slice(i, i + 8), 2)).join(".");
const refNetwork = (a: string, p: number) => fromBits(bits32(a).slice(0, p) + "0".repeat(32 - p));
const refBroadcast = (a: string, p: number) => fromBits(bits32(a).slice(0, p) + "1".repeat(32 - p));
const refSame = (a: string, b: string, p: number) => bits32(a).slice(0, p) === bits32(b).slice(0, p);

let subnetCases = 0;
{
    const r = rng(7);
    const rnd = () => `${Math.floor(r() * 256)}.${Math.floor(r() * 256)}.${Math.floor(r() * 256)}.${Math.floor(r() * 256)}`;
    for (let n = 0; n < 400; n++) {
        const a = rnd();
        const b = n % 3 === 0 ? a.replace(/\d+$/, String(Math.floor(r() * 256))) : rnd();
        const p = Math.floor(r() * 33);
        subnetCases++;
        eq(`network ${a}/${p}`, fmtIp(networkOf(ip(a), p)), refNetwork(a, p));
        eq(`broadcast ${a}/${p}`, fmtIp(broadcastOf(ip(a), p)), refBroadcast(a, p));
        eq(`same subnet ${a} ${b}/${p}`, sameSubnet(ip(a), ip(b), p), refSame(a, b, p));
        eq(`mask round trip /${p}`, prefixOfMask(fmtIp(maskOf(p))), p);
        const want = p >= 32 ? 1 : p === 31 ? 2 : 2 ** (32 - p) - 2;
        eq(`usable hosts /${p}`, usableHosts(p), want);
        if (p <= 30) {
            const [first, last] = hostRange(ip(a), p);
            eq(`first host ${a}/${p}`, fmtIp(first), fromBits(refNetwork(a, p) === "" ? "" : bits32(refNetwork(a, p)).slice(0, 31) + "1"));
            eq(`last host ${a}/${p}`, fmtIp(last), fromBits(bits32(refBroadcast(a, p)).slice(0, 31) + "0"));
        }
    }
}
// hand-worked
eq("192.168.1.77/26 network", fmtIp(networkOf(ip("192.168.1.77"), 26)), "192.168.1.64");
eq("192.168.1.77/26 broadcast", fmtIp(broadcastOf(ip("192.168.1.77"), 26)), "192.168.1.127");
eq("/27 hosts", usableHosts(27), 30);
eq("/24 hosts", usableHosts(24), 254);
eq("/30 hosts", usableHosts(30), 2);
eq("10.0.0.0/22 hosts", usableHosts(22), 1022);
eq("172.16.5.9/12 network", fmtIp(networkOf(ip("172.16.5.9"), 12)), "172.16.0.0");
eq("172.31.255.255 is private", isPrivate(ip("172.31.255.255")), true);
eq("172.32.0.1 is public", isPrivate(ip("172.32.0.1")), false);
eq("192.168.255.1 is private", isPrivate(ip("192.168.255.1")), true);
eq("192.169.0.1 is public", isPrivate(ip("192.169.0.1")), false);
eq("10.255.255.255 is private", isPrivate(ip("10.255.255.255")), true);
eq("11.0.0.1 is public", isPrivate(ip("11.0.0.1")), false);
eq("network address is not a host address", isHostAddress(ip("192.168.1.64"), 26), false);
eq("broadcast address is not a host address", isHostAddress(ip("192.168.1.127"), 26), false);
eq("host address", isHostAddress(ip("192.168.1.65"), 26), true);
let invalidParsed = 0;
for (const bad of ["256.1.1.1", "1.2.3", "a.b.c.d", "1.2.3.4.5", "", "1.2.3.-4", "1..2.3", "999.0.0.1", "1.2.3.4/24"]) {
    invalidParsed++;
    eq(`"${bad}" is not an address`, parseIp(bad), null);
}
for (const bad of ["255.0.255.0", "255.255.255.1", "0.0.0.255", "33", "/40", "abc", ""]) {
    invalidParsed++;
    eq(`"${bad}" is not a mask`, parsePrefix(bad), null);
}
eq("mask 255.255.255.0 is /24", parsePrefix("255.255.255.0"), 24);
eq("mask /26", parsePrefix("/26"), 26);
eq("mask 255.255.255.240", prefixOfMask("255.255.255.240"), 28);
eq("mask 0.0.0.0", prefixOfMask("0.0.0.0"), 0);

// ---------- longest prefix match against brute force ----------
let lpmCases = 0;
{
    const r = rng(11);
    for (let n = 0; n < 300; n++) {
        const routes: Route[] = [];
        const count = 2 + Math.floor(r() * 6);
        for (let i = 0; i < count; i++) {
            const p = [0, 8, 16, 24, 12, 20, 28][Math.floor(r() * 7)];
            const base = `10.${Math.floor(r() * 4)}.${Math.floor(r() * 4)}.${Math.floor(r() * 256)}`;
            routes.push({ dest: networkOf(ip(base), p), prefix: p, via: i + 1, iface: `e${i}` });
        }
        const dst = `10.${Math.floor(r() * 4)}.${Math.floor(r() * 4)}.${Math.floor(r() * 256)}`;
        // brute force: compare bit strings, take the longest matching prefix, earliest on a tie
        let best = -1;
        let bestLen = -1;
        routes.forEach((rt, i) => {
            if (bits32(dst).slice(0, rt.prefix) === bits32(fmtIp(rt.dest)).slice(0, rt.prefix) && rt.prefix > bestLen) {
                best = i;
                bestLen = rt.prefix;
            }
        });
        lpmCases++;
        const got = lookupRoute(routes, ip(dst));
        eq(`lpm ${dst}`, got ? got.prefix : -1, bestLen);
        if (best >= 0 && got) eq(`lpm route ${dst}`, got.iface, routes[best].iface);
    }
    const table: Route[] = [
        { dest: ip("10.0.0.0"), prefix: 8, via: 1, iface: "A" },
        { dest: ip("10.1.0.0"), prefix: 16, via: 2, iface: "B" },
        { dest: ip("10.1.2.0"), prefix: 24, via: 3, iface: "C" },
        { dest: 0, prefix: 0, via: 4, iface: "D" },
    ];
    const reversed = [...table].reverse();
    for (const [dst, want] of [["10.1.2.9", "C"], ["10.1.9.9", "B"], ["10.200.0.1", "A"], ["8.8.8.8", "D"]] as const) {
        lpmCases += 2;
        eq(`hand lpm ${dst}`, lookupRoute(table, ip(dst))?.iface, want);
        eq(`hand lpm reversed table ${dst}`, lookupRoute(reversed, ip(dst))?.iface, want);
    }
    eq("no route without default", lookupRoute(table.slice(0, 3), ip("8.8.8.8")), null);
}

// ---------- fragmentation (hand-worked) ----------
eq("4000 bytes over MTU 1500", fragment(4000, 1500), [{ offset: 0, dataBytes: 1480, more: true }, { offset: 185, dataBytes: 1480, more: true }, { offset: 370, dataBytes: 1020, more: false }]);
eq("1500 bytes fits MTU 1500", fragment(1500, 1500), [{ offset: 0, dataBytes: 1480, more: false }]);
eq("2000 bytes over MTU 576", fragment(2000, 576), [{ offset: 0, dataBytes: 552, more: true }, { offset: 69, dataBytes: 552, more: true }, { offset: 138, dataBytes: 552, more: true }, { offset: 207, dataBytes: 324, more: false }]);
for (const [len, mtu] of [[4000, 1500], [9000, 1500], [3000, 1000], [1501, 1500], [65535, 1500]]) {
    const f = fragment(len, mtu);
    eq(`fragments of ${len}/${mtu} carry all data`, f.reduce((s, x) => s + x.dataBytes, 0), len - 20);
    truthy(`all but the last fragment are multiples of 8 (${len}/${mtu})`, f.slice(0, -1).every((x) => x.dataBytes % 8 === 0));
    truthy(`every fragment fits the MTU (${len}/${mtu})`, f.every((x) => x.dataBytes + 20 <= mtu));
}

// ---------- bits, parity, checksums, CRC-32 ----------
eq("H is 01001000", textToBits("H"), "01001000");
eq("bits round trip", bitsToText(textToBits("Hello!")), "Hello!");
eq("toBits(5)", toBits(5), "00000101");
eq("parity of 01001000 is 0 (two ones)", parityBit("01001000"), "0");
eq("parity of 01000001 is 0", parityBit("01000001"), "0");
eq("parity of 01111001 is 1 (five ones)", parityBit("01111001"), "1");
eq("sum checksum", sumChecksum([10, 20, 30, 40]), 100);
eq("sum checksum wraps at 256", sumChecksum([200, 100]), 44);
eq("CRC-32 of 123456789", crc32(textBytes("123456789")), 0xcbf43926);
eq("CRC-32 of the empty message", crc32([]), 0);
eq("CRC-32 of the fox sentence", crc32(textBytes("The quick brown fox jumps over the lazy dog")), 0x414fa339);
{
    const msg = textBytes("GET / HTTP/1.1");
    const good = crc32(msg);
    let caught = 0;
    const bitsAll = msg.map(toBits).join("");
    for (let i = 0; i < bitsAll.length; i++) {
        const flipped = bitsAll.slice(0, i) + (bitsAll[i] === "1" ? "0" : "1") + bitsAll.slice(i + 1);
        if (crc32(bitsToBytes(flipped)) !== good) caught++;
    }
    eq("CRC-32 catches every single flipped bit", caught, bitsAll.length);
    let parityMiss = 0;
    const word = "01001000" + parityBit("01001000");
    for (let i = 0; i < word.length; i++) for (let j = i + 1; j < word.length; j++) {
        const w = [...word];
        w[i] = w[i] === "1" ? "0" : "1";
        w[j] = w[j] === "1" ? "0" : "1";
        if (parityOk(w.join(""))) parityMiss++;
    }
    eq("parity misses every pair of flipped bits", parityMiss, (9 * 8) / 2);
    eq("a clean word passes parity", parityOk(word), true);
}
{
    const b = textToBits("noise test!!");
    eq("a quiet cable flips nothing", noisyCable(b, 0, 1).flipped.length, 0);
    eq("a cable with noise 1 flips every bit", noisyCable(b, 1, 1).flipped.length, b.length);
    const n = noisyCable(b, 0.1, 5);
    eq("received differs exactly at the flipped positions", [...b].map((c, i) => (c !== n.received[i] ? i : -1)).filter((i) => i >= 0), n.flipped);
    eq("same seed, same noise", noisyCable(b, 0.1, 5).received, n.received);
}

// ---------- the network: switches, ARP ----------
const home = () => buildHome();
{
    const net = home();
    const r = ping(net, "PC1", ip("192.168.1.11"));
    eq("ping a neighbour works", r.kind, "reply");
    eq("a neighbour's TTL is not lowered (no router)", r.ttl, 64);
    const sw = net.devices.SW1;
    eq("switch learned PC1 on p1", sw.macTable["02:aa:00:00:00:01"], "p1");
    eq("switch learned PC2 on p2", sw.macTable["02:aa:00:00:00:02"], "p2");
    eq("switch never learns the broadcast address", sw.macTable[BROADCAST_MAC], undefined);
    eq("switch did not learn PC3 (it never sent anything)", sw.macTable["02:aa:00:00:00:03"], undefined);
    eq("PC1 ARP cache has PC2", net.devices.PC1.arp["192.168.1.11"], "02:aa:00:00:00:02");
    eq("PC2 learned PC1 from the ARP request", net.devices.PC2.arp["192.168.1.10"], "02:aa:00:00:00:01");
    eq("PC3 heard the broadcast but saved nothing", net.devices.PC3.arp, {});
    eq("the router heard the broadcast but saved nothing", net.devices.HR.arp, {});
    const arpHops = r.steps.filter((s) => s.kind === "hop" && s.frame?.arp);
    const req = arpHops.find((s) => s.frame!.arp!.op === 1)!;
    eq("ARP request goes to the broadcast MAC", req.frame!.dst, BROADCAST_MAC);
    eq("ARP request asks for 192.168.1.11", fmtIp(req.frame!.arp!.tpa), "192.168.1.11");
    const rep = arpHops.find((s) => s.frame!.arp!.op === 2)!;
    eq("ARP reply goes straight to PC1", rep.frame!.dst, "02:aa:00:00:00:01");
    eq("ARP reply carries PC2's MAC", rep.frame!.arp!.sha, "02:aa:00:00:00:02");
    truthy("the request was flooded to PC3", r.steps.some((s) => s.kind === "drop" && s.at === "PC3"));
    const toPc3 = r.steps.filter((s) => s.kind === "hop" && s.to === "PC3" && s.frame?.ip);
    eq("the ICMP echo is NOT flooded to PC3 once the switch knows PC2", toPc3.length, 0);
    const again = ping(net, "PC1", ip("192.168.1.11"));
    eq("second ping sends no ARP", again.steps.filter((s) => s.frame?.arp).length, 0);
    eq("second ping works", again.kind, "reply");
}
{
    // A switch that has not learned the destination floods an IP frame (here: PC1 already knows PC2's MAC from a pre-filled cache)
    const net = home();
    net.devices.PC1.arp["192.168.1.11"] = "02:aa:00:00:00:02";
    const r = ping(net, "PC1", ip("192.168.1.11"));
    truthy("unknown destination MAC is flooded to PC3", r.steps.some((s) => s.kind === "hop" && s.to === "PC3" && s.frame?.ip));
    truthy("PC3's card ignores a frame for someone else", r.steps.some((s) => s.kind === "drop" && s.at === "PC3"));
    eq("the ping still works", r.kind, "reply");
}
let switchCases = 0;
{
    const t1 = switchForward({}, 4, 1, "A", "B");
    switchCases++;
    eq("unknown destination floods", t1.out, [2, 3, 4]);
    const t2 = switchForward(t1.table, 4, 2, "B", "A");
    switchCases++;
    eq("learned destination goes to one port", t2.out, [1]);
    eq("the table has both entries", t2.table, { A: 1, B: 2 });
    eq("broadcast floods", switchForward(t2.table, 4, 3, "C", BROADCAST_MAC).out, [1, 2, 4]);
    switchCases++;
    eq("same-port destination is filtered", switchForward({ A: 1, B: 1 }, 4, 1, "A", "B").out, []);
    switchCases++;
    eq("a host that moves is relearned", switchForward({ A: 1 }, 4, 3, "A", "X").table.A, 3);
    switchCases++;
}

// ---------- routing, TTL, ICMP, traceroute ----------
const WEB = ip("203.0.113.80");
{
    const net = home();
    const r = ping(net, "PC1", WEB);
    eq("PC1 pings the web server", r.kind, "reply");
    eq("reply TTL is 64 - 3 routers = 61", r.ttl, 61);
    eq("the reply comes from the web server", fmtIp(r.from!), "203.0.113.80");
    const tr = traceroute(net, "PC1", WEB);
    eq("traceroute hop addresses", tr.hops.map((h) => (h.from === null ? "*" : fmtIp(h.from))), ["192.168.1.1", "198.51.100.1", "192.0.2.2", "203.0.113.80"]);
    eq("only the last hop is the destination", tr.hops.map((h) => h.reached), [false, false, false, true]);
    for (let ttl = 1; ttl <= 3; ttl++) eq(`TTL ${ttl} ends at router ${ttl}`, ping(net, "PC1", WEB, ttl).kind, "ttl");
    eq("TTL 4 is enough", ping(net, "PC1", WEB, 4).kind, "reply");
    eq("TTL 1 dies at the home router", fmtIp(ping(net, "PC1", WEB, 1).from!), "192.168.1.1");
    eq("TTL 2 dies at the ISP", fmtIp(ping(net, "PC1", WEB, 2).from!), "198.51.100.1");
    eq("TTL 3 dies at the edge router", fmtIp(ping(net, "PC1", WEB, 3).from!), "192.0.2.2");
    eq("TTL 1 is fine inside the subnet", ping(net, "PC1", ip("192.168.1.11"), 1).kind, "reply");
    eq("ping a missing neighbour times out", ping(net, "PC1", ip("192.168.1.99")).kind, "timeout");
    truthy("a missing neighbour is reported after an unanswered ARP", ping(net, "PC1", ip("192.168.1.99")).steps.some((s) => s.text.includes("gives up")));
    eq("ping the DNS server", ping(net, "PC2", ip("203.0.113.53")).kind, "reply");
    eq("ping the router's WAN address", ping(net, "PC1", ip("198.51.100.2")).kind, "reply");
    eq("ping an unrouted public address ends in unreachable", ["unreach", "ttl", "timeout"].includes(ping(net, "PC1", ip("8.8.8.8")).kind), true);
    const lone = home();
    lone.devices.PC1.gateway = null;
    eq("without a gateway there is no route outside the subnet", ping(lone, "PC1", WEB).kind, "noroute");
    eq("without a gateway a neighbour still works", ping(lone, "PC1", ip("192.168.1.11")).kind, "reply");
    const wrongGw = home();
    wrongGw.devices.PC1.gateway = ip("192.168.1.254");
    eq("a gateway nobody owns gives no answer", ping(wrongGw, "PC1", WEB).kind, "timeout");
    const noMask = home();
    noMask.devices.PC2.ifaces[0].prefix = 28;
    noMask.devices.PC2.ifaces[0].ip = ip("192.168.1.20");
    eq("PC2 with a wrong mask cannot answer PC1", ping(noMask, "PC1", ip("192.168.1.20")).kind, "timeout");
}
{
    // a host never forwards; an unknown destination behind a router gets "unreachable"
    const net = home();
    net.devices.EDGE.routes = [];
    const r = ping(net, "WEB", ip("198.51.100.2"));
    eq("a router without a way back sends nothing back", r.kind === "reply", false);
}

// ---------- NAT ----------
{
    const net = home();
    ping(net, "PC1", WEB);
    ping(net, "PC2", WEB);
    const t = net.devices.HR.nat!.table;
    eq("NAT table has one row per inside host", t.length, 2);
    eq("both pings used the same ICMP id inside", t.map((e) => e.insidePort), [4242, 4242]);
    eq("NAT gave them different public ports", t.map((e) => e.outsidePort), [40001, 40002]);
    eq("the rows keep the private addresses", t.map((e) => fmtIp(e.insideIp)), ["192.168.1.10", "192.168.1.11"]);
    ping(net, "PC1", WEB);
    eq("a repeat ping reuses the row", net.devices.HR.nat!.table.length, 2);
    // what the web server sees
    const sim = newSim(net);
    originate(sim, "PC1", { dst: WEB, proto: 1, payload: { kind: "icmp", type: 8, code: 0, id: 4242, seq: 9 } });
    run(sim);
    const seen = sim.inbox.find((m) => m.dev === "WEB")!;
    eq("the web server sees the router's public address", fmtIp(seen.ip.src), "198.51.100.2");
    eq("the web server sees TTL 61", seen.ip.ttl, 61);
    eq("the web server sees the public port as ICMP id", seen.ip.payload.kind === "icmp" ? seen.ip.payload.id : -1, 40001);
    // unsolicited packet from outside
    const out = newSim(net);
    originate(out, "WEB", { dst: ip("198.51.100.2"), proto: 17, payload: { kind: "udp", sport: 53, dport: 40999, len: 8 } });
    run(out);
    eq("a packet for an unmapped public port is dropped", out.inbox.filter((m) => m.dev.startsWith("PC")).length, 0);
    truthy("the router says why", out.steps.some((s) => s.kind === "drop" && s.at === "HR" && s.text.includes("no mapping")));
    // two TCP connections with the same source port
    const res = simulateTcp(scenario({ request: 10, response: 10 }));
    const a = replayTcp(net, { client: "PC1", server: "WEB", cport: 51000, sport: 80 }, res);
    const b = replayTcp(net, { client: "PC2", server: "WEB", cport: 51000, sport: 80 }, res);
    eq("PC1's TCP connection leaves with a public port", a.seenAs!.ip, ip("198.51.100.2"));
    truthy("PC1 and PC2 share source port 51000 but get different public ports", a.seenAs!.port !== b.seenAs!.port);
    truthy("all of PC1's segments got through", a.arrived.every(Boolean));
    truthy("all of PC2's segments got through", b.arrived.every(Boolean));
}

// ---------- TCP, hand-worked ----------
const row = (s: Seg) => [s.from, s.flags.join("+"), s.seq, s.flags.includes("ACK") ? s.ack : null, s.len];
{
    const r = simulateTcp(scenario({ request: 100, response: 100 }));
    eq(
        "full conversation, hand-worked",
        r.segs.map(row),
        [
            ["C", "SYN", 1000, null, 0],
            ["S", "SYN+ACK", 5000, 1001, 0],
            ["C", "ACK", 1001, 5001, 0],
            ["C", "PSH+ACK", 1001, 5001, 100],
            ["S", "ACK", 5001, 1101, 0],
            ["S", "PSH+ACK", 5001, 1101, 100],
            ["C", "ACK", 1101, 5101, 0],
            ["C", "FIN+ACK", 1101, 5101, 0],
            ["S", "ACK", 5101, 1102, 0],
            ["S", "FIN+ACK", 5101, 1102, 0],
            ["C", "ACK", 1102, 5102, 0],
        ],
    );
    eq("states walk through the textbook path (client)", [...new Set(r.states.map((s) => s.c))], ["SYN-SENT", "ESTABLISHED", "FIN-WAIT-1", "FIN-WAIT-2", "TIME-WAIT"]);
    eq("states walk through the textbook path (server)", [...new Set(r.states.map((s) => s.s))], ["LISTEN", "SYN-RECEIVED", "ESTABLISHED", "CLOSE-WAIT", "LAST-ACK", "CLOSED"]);
    eq("outcome", r.outcome, "closed");
    eq("bytes received", [r.serverReceived, r.clientReceived], [100, 100]);
    eq("no retransmissions on a clean path", r.retransmissions, 0);
}
{
    const r = simulateTcp(scenario({ request: 300, response: 1, close: false }));
    const acks = r.segs.filter((s) => s.from === "S" && s.flags.length === 1 && s.flags[0] === "ACK");
    eq("ACKs count bytes: 1101, 1201, 1301", acks.map((s) => s.ack), [1101, 1201, 1301]);
    eq("data segments use consecutive sequence numbers", r.segs.filter((s) => s.from === "C" && s.len > 0).map((s) => s.seq), [1001, 1101, 1201]);
}
{
    const r = simulateTcp(scenario({ request: 250, response: 1, close: false }));
    eq("a short last segment: 100, 100, 50 bytes", r.segs.filter((s) => s.from === "C" && s.len > 0).map((s) => [s.seq, s.len]), [[1001, 100], [1101, 100], [1201, 50]]);
    eq("final ACK is 1251", r.segs.filter((s) => s.from === "S" && s.flags.length === 1).map((s) => s.ack).pop(), 1251);
}
{
    const r = simulateTcp(scenario({ clientIsn: 4294967295, serverIsn: 4294967290, request: 10, response: 10 }));
    eq("SYN-ACK acknowledges 2^32-1 + 1 = 0", r.segs[1].ack, 0);
    eq("first data byte is numbered 0", r.segs[3].seq, 0);
    eq("server numbers wrap too: first data seq is 4294967291", r.segs.find((s) => s.from === "S" && s.len > 0)!.seq, 4294967291);
    eq("transfer completes across the wrap", [r.serverReceived, r.clientReceived, r.outcome], [10, 10, "closed"]);
}
{
    // lost data segment: timeout retransmission
    const r = simulateTcp(scenario({ request: 300, response: 1, close: false, lose: [5] }));
    const lost = r.segs.filter((s) => s.lost);
    eq("exactly the second data segment is lost", lost.map((s) => s.seq), [1101]);
    const re = r.segs.filter((s) => s.retrans);
    eq("one retransmission, same sequence number", re.map((s) => [s.seq, s.len]), [[1101, 100]]);
    truthy("retransmission waits for the timeout", re[0].t - lost[0].t >= 300);
    const dups = r.segs.filter((s) => s.from === "S" && s.flags.length === 1 && s.ack === 1101);
    eq("segment 3 produced a duplicate ACK for 1101", dups.length, 2);
    eq("everything arrives, in order", r.deliveries.filter((d) => d.who === "S").map((d) => d.seq), [1001, 1101, 1201]);
    eq("the final ACK is 1301", r.segs.filter((s) => s.from === "S" && s.flags.length === 1).map((s) => s.ack).pop(), 1301);
    eq("retransmission count", r.retransmissions, 1);
}
{
    // fast retransmit after three duplicate ACKs
    const fast = simulateTcp(scenario({ request: 500, response: 1, close: false, lose: [5], rto: 3000 }));
    const re = fast.segs.find((s) => s.retrans)!;
    const dupAcks = fast.segs.filter((s) => s.from === "S" && s.flags.length === 1 && s.ack === 1101);
    eq("three duplicate ACKs follow the lost segment (plus the first normal one)", dupAcks.length, 4);
    truthy("fast retransmit happens long before the 3000 ms timer", re.t < 400);
    eq("fast retransmit resends the missing bytes", [re.seq, re.len], [1101, 100]);
    const slow = simulateTcp(scenario({ request: 500, response: 1, close: false, lose: [5], rto: 3000, fastRetransmit: false }));
    truthy("without fast retransmit the sender waits for the timer", slow.segs.find((s) => s.retrans)!.t >= 3000);
    eq("both still deliver 500 bytes", [fast.serverReceived, slow.serverReceived], [500, 500]);
}
{
    // reordering: a late segment is held back, delivery stays in order
    const r = simulateTcp(scenario({ request: 300, response: 1, close: false, slow: { 5: 120 } }));
    eq("a late segment needs no retransmission", r.retransmissions, 0);
    const d = r.deliveries.filter((x) => x.who === "S");
    eq("delivery to the app is in order", d.map((x) => x.seq), [1001, 1101, 1201]);
    truthy("segment 3 waited for segment 2", d[2].t === d[1].t);
    eq("the receiver asked twice for 1101 meanwhile", r.segs.filter((s) => s.from === "S" && s.flags.length === 1 && s.ack === 1101).length, 2);
}
{
    // flow control: never more than the window in flight
    const win = 200;
    const r = simulateTcp(scenario({ request: 1000, response: 1, close: false, serverWin: win }));
    let worst = 0;
    for (const s of r.segs.filter((x) => x.from === "C" && x.len > 0)) {
        const acked = Math.max(1001, ...r.segs.filter((a) => a.from === "S" && !a.lost && a.arrives! <= s.t && a.flags.includes("ACK")).map((a) => a.ack));
        worst = Math.max(worst, s.seq + s.len - acked);
    }
    truthy(`never more than ${win} bytes in flight (worst ${worst})`, worst <= win);
    eq("everything arrives with a small window", r.serverReceived, 1000);
    const open = simulateTcp(scenario({ request: 1000, response: 1, close: false }));
    truthy("a small window makes the transfer slower", r.segs[r.segs.length - 1].t > open.segs[open.segs.length - 1].t);
}
{
    // closed port: RST
    const r = simulateTcp(scenario({ portOpen: false }));
    eq("a closed port answers the SYN with RST+ACK", r.segs.map(row), [["C", "SYN", 1000, null, 0], ["S", "RST+ACK", 0, 1001, 0]]);
    eq("the client is told: refused", r.outcome, "refused");
    eq("the client ends in CLOSED", r.states[r.states.length - 1].c, "CLOSED");
    // SYN lost: retransmitted, with doubling timer
    const t = simulateTcp(scenario({ lose: Array.from({ length: 80 }, (_, i) => i + 1) }));
    eq("when nothing gets through the SYN is retried with doubling waits", t.segs.map((s) => s.t), [0, 300, 900, 2100, 4500, 9300]);
    eq("then the connection times out", t.outcome, "timeout");
    const synLost = simulateTcp(scenario({ lose: [1], request: 10, response: 10 }));
    eq("a lost SYN is retransmitted once and the connection still works", [synLost.segs.filter((s) => s.retrans).length, synLost.outcome, synLost.serverReceived], [1, "closed", 10]);
    const ackLost = simulateTcp(scenario({ lose: [2], request: 10, response: 10 }));
    eq("a lost SYN-ACK is recovered", [ackLost.outcome, ackLost.serverReceived, ackLost.clientReceived], ["closed", 10, 10]);
    const finLost = simulateTcp(scenario({ lose: [8], request: 100, response: 100 }));
    eq("a lost FIN is recovered", [finLost.outcome, finLost.segs.some((s) => s.lost && s.flags.includes("FIN"))], ["closed", true]);
}

// ---------- UDP vs TCP ----------
{
    const u = udpStream(10, [3, 7], { 5: 40 });
    eq("UDP stream: lost datagrams never arrive, late ones arrive late", u.arrived, [1, 2, 4, 6, 5, 8, 9, 10]);
    eq("UDP reports what is missing", u.missing, [3, 7]);
    eq("UDP with no trouble is in order", udpStream(5, []).arrived, [1, 2, 3, 4, 5]);
    const t = tcpStream(10, [6, 10]);
    eq("TCP gives the whole stream in order despite loss", t.order, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    truthy("TCP delivery of piece 4 waits behind lost piece 3", t.times[3] >= t.times[2]);
    const clean = tcpStream(10, []);
    truthy("loss makes TCP slower than a clean path", t.times[9] > clean.times[9]);
    eq("a clean TCP stream has no retransmissions", clean.result.retransmissions, 0);
}

// ---------- DNS ----------
{
    const net = home();
    const a = dnsLookup(net, "PC1", "www.example.com");
    eq("first lookup: answer and TTL", [a.ok, fmtIp(a.ip!), a.ttl, a.source], [true, "203.0.113.80", 300, "resolver (asked other servers)"]);
    truthy("the first lookup sends packets", a.steps.some((s) => s.kind === "hop"));
    eq("the question is UDP port 53", a.steps.find((s) => s.kind === "hop" && s.frame?.ip?.payload.kind === "udp")!.frame!.ip!.payload.kind === "udp" && (a.steps.find((s) => s.frame?.ip?.payload.kind === "udp")!.frame!.ip!.payload as { dport: number }).dport, 53);
    const b = dnsLookup(net, "PC1", "www.example.com");
    eq("second lookup comes from the host's own cache with no packets", [b.source, b.steps.length], ["host cache", 0]);
    net.now += 100;
    eq("TTL counts down in the cache", dnsLookup(net, "PC1", "www.example.com").ttl, 200);
    const other = dnsLookup(net, "PC2", "www.example.com");
    eq("another host is answered from the resolver's cache with the remaining TTL", [other.source, other.ttl], ["resolver cache", 200]);
    net.now += 201;
    const expired = dnsLookup(net, "PC1", "www.example.com");
    eq("after the TTL the entry is asked again", [expired.source, expired.ttl], ["resolver (asked other servers)", 300]);
    const nx = dnsLookup(net, "PC1", "nothing.example.com");
    eq("unknown name: NXDOMAIN", [nx.ok, nx.rcode], [false, "NXDOMAIN"]);
    eq("names are case-insensitive", dnsLookup(net, "PC3", "WWW.Example.COM").ok, true);
    const lone = home();
    lone.devices.PC1.dns = null;
    eq("no DNS server set: timeout", dnsLookup(lone, "PC1", "www.example.com").rcode, "TIMEOUT");
    const broken = home();
    broken.devices.PC1.dns = ip("203.0.113.99");
    eq("wrong DNS server address: timeout", dnsLookup(broken, "PC1", "www.example.com").rcode, "TIMEOUT");
}

// ---------- terminal ----------
{
    const net = home();
    const say = (cmd: string) => runCommand(net, "PC1", cmd).lines.map((l) => l.text).join("\n");
    truthy("help lists ping", say("help").includes("ping"));
    truthy("unknown command is reported", say("frobnicate").includes("command not found"));
    truthy("ip addr shows the CIDR address", say("ip addr").includes("192.168.1.10/24"));
    truthy("arp -a is empty at first", say("arp -a").includes("empty"));
    truthy("ping with no argument gives usage", say("ping").includes("usage"));
    truthy("ping by name uses DNS", say("ping www.example.com").includes("203.0.113.80"));
    truthy("ping an unknown name fails", say("ping nothing.example.com").includes("not known"));
    truthy("curl a closed port is refused", say("curl http://192.168.1.11").includes("Connection refused"));
    truthy("curl https explains TLS", say("curl https://www.example.com").includes("TLS"));
    truthy("curl a missing path gives 404", say("curl http://www.example.com/missing").includes("404 Not Found"));
    truthy("curl shows the NAT address", say("curl http://www.example.com/").includes("That is NAT"));
    truthy("wait moves the clock", say("wait 301").includes("301"));
    truthy("after waiting, the DNS entry has expired", say("nslookup www.example.com").includes("resolver (asked other servers)"));
    truthy("traceroute prints four hops", say("tracert 203.0.113.80").split("\n").filter((l) => /^\s*\d+\s/.test(l)).length === 4);
    truthy("tracert works as an alias", say("tracert 203.0.113.80").includes("203.0.113.80"));
    const c = runCommand(net, "PC1", "curl http://www.example.com/");
    eq("curl hands the TCP timeline to the UI", [c.ok, c.tcp?.result.outcome], [true, "closed"]);
    eq("the HTTP request is the number of bytes TCP carried", c.tcp!.result.segs.filter((s) => s.from === "C" && s.len > 0)[0].len, c.tcp!.reqText.length);
    eq("the HTTP response is the number of bytes TCP carried", c.tcp!.result.segs.filter((s) => s.from === "S" && s.len > 0)[0].len, c.tcp!.respText.length);
    truthy("every step of curl carries a segment number", c.steps.filter((s) => s.kind === "hop" && s.frame?.ip?.payload.kind === "tcp").every((s) => s.seg !== undefined));
    const noCfg = home();
    noCfg.devices.PC1.ifaces[0].ip = null;
    eq("a host without an address cannot ping", runCommand(noCfg, "PC1", "ping 192.168.1.11").ok, false);
    eq("a host without an address says so", runCommand(noCfg, "PC1", "ip addr").ok, false);
    eq("cloneNet gives an independent copy", (() => { const n = home(); const c2 = cloneNet(n); c2.devices.PC1.arp.x = "y"; return n.devices.PC1.arp.x; })(), undefined);
    eq("deviceByIp finds the web server", deviceByIp(home(), WEB)?.id, "WEB");
    eq("ipOf", fmtIp(ipOf(home(), "PC1")!), "192.168.1.10");
}

// ---------- missions ----------
let wrongRejected = 0;
const quizAnswers = [0, 0, 0];
{
    eq("32 missions", missions.length, 32);
    eq("9 worlds", WORLDS.length, 9);
    eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
    for (let w = 0; w < WORLDS.length; w++) truthy(`world ${w} has missions`, missions.some((m) => m.world === w));
    eq("worlds come in order", missions.map((m) => m.world), [...missions.map((m) => m.world)].sort((a, b) => a - b));
    for (const m of missions) {
        for (const f of ["title", "story", "goal", "hint", "learned"] as const) truthy(`${m.id}: ${f} is not empty`, m[f].trim().length > 8);
        eq(`${m.id}: quiz has 3 distinct options`, new Set(m.quiz.options).size, 3);
        truthy(`${m.id}: quiz answer is a valid index`, Number.isInteger(m.quiz.answer) && m.quiz.answer >= 0 && m.quiz.answer < 3);
        quizAnswers[m.quiz.answer]++;
        const sol = check(m.task, m.solution);
        if (!sol.ok) fail(`${m.id}: its own solution is rejected: ${sol.why}`);
        const start = check(m.task, emptyAnswer(m.task));
        if (start.ok) fail(`${m.id}: is already solved at the start`);
        truthy(`${m.id}: has wrong answers to test`, m.wrong.length >= 2);
        for (const [i, w] of m.wrong.entries()) {
            wrongRejected++;
            const v = check(m.task, w);
            if (v.ok) fail(`${m.id}: wrong answer #${i + 1} was accepted: ${JSON.stringify(w)}`);
            if (!v.ok && v.why.length < 8) fail(`${m.id}: wrong answer #${i + 1} gave no useful message`);
        }
    }
    truthy("the quiz answers are spread over all three positions", quizAnswers.every((n) => n >= 6));
    truthy("at least 40 wrong answers are tested", wrongRejected >= 40);
}

// ---------- the facts behind the terminal missions, checked against the real engine output ----------
{
    const net = home();
    const lines = (cmd: string) => runCommand(net, "PC1", cmd).lines.map((l) => l.text);
    const m = (id: string) => missions.find((x) => x.id === id)!;
    runCommand(net, "PC1", "ping 192.168.1.11");
    const arp = lines("arp -a").find((l) => l.includes("192.168.1.11"))!;
    eq("arp-a: the MAC in the mission answer matches arp -a", arp.match(/at ([0-9a-f:]+)/)![1], (m("arp-a").task as { ask: { accept: string[] } }).ask.accept[0]);
    const ttl = lines("ping 203.0.113.80").find((l) => l.includes("icmp_seq=1"))!.match(/ttl=(\d+)/)![1];
    eq("ping-ttl: the TTL in the mission answer matches the output", ttl, (m("ping-ttl").task as { ask: { accept: string[] } }).ask.accept[0]);
    const tr = lines("traceroute 203.0.113.80").filter((l) => /^\s*\d+\s/.test(l));
    eq("traceroute: routers before the server", String(tr.length - 1), (m("traceroute").task as { ask: { accept: string[] } }).ask.accept[0]);
    const ns = lines("nslookup www.example.com").find((l) => l.startsWith("Address:") && !l.includes("#"))!;
    eq("nslookup: the address in the mission answer", ns.replace("Address:", "").trim(), (m("nslookup").task as { ask: { accept: string[] } }).ask.accept[0]);
    const curl = lines("curl http://www.example.com/").find((l) => l.startsWith("< HTTP/1.1"))!;
    eq("curl: the status in the mission answer", curl.match(/HTTP\/1\.1 (\d+)/)![1], (m("curl").task as { ask: { accept: string[] } }).ask.accept[0]);
    // mission facts that depend on the engine
    const bytesTask = simulateTcp(scenario({ request: 300, response: 1, close: false }));
    eq("tcp-bytes: the mission answer is the server's last ACK", String(bytesTask.segs.filter((s) => s.from === "S" && s.flags.length === 1).map((s) => s.ack).pop()), (m("tcp-bytes").task as { accept: string[] }).accept[0]);
    eq("fragments: mission answer is the number of fragments", String(fragment(4000, 1500).length), (m("fragments").task as { accept: string[] }).accept[0]);
    eq("hosts-count: mission answer", String(usableHosts(27)), (m("hosts-count").task as { accept: string[] }).accept[0]);
    eq("subnet-net: mission answer", fmtIp(networkOf(ip("192.168.1.77"), 26)), (m("subnet-net").task as { accept: string[] }).accept[0]);
    eq("tx-time: 1500 bytes at 100 Mbit/s in microseconds", (1500 * 8) / 100e6 * 1e6, Number((m("tx-time").task as { accept: string[] }).accept[0]));
    eq("ascii-bits: H as bits", textToBits("H"), (m("ascii-bits").task as { accept: string[] }).accept[0]);
    eq("tcp-order: the same stream over TCP", tcpStream(10, [6, 10]).order.join(" "), (m("tcp-order").task as { accept: string[] }).accept[0]);
    eq("udp-loss: the same stream over UDP", udpStream(10, [3, 7], { 5: 40 }).arrived.join(" "), (m("udp-loss").task as { accept: string[] }).accept[0]);
    const pw = m("parity").task as { items: { text: string; bad: boolean }[] };
    for (const it of pw.items) eq(`parity word ${it.text} is bad exactly when its parity check fails`, !parityOk(it.text), it.bad);
    // hand-worked option texts of the handshake
    const hs = missions.find((x) => x.id === "handshake")!;
    const qs = tcpQuestions(hs.task as Extract<typeof hs.task, { kind: "tcpseq" }>);
    eq("handshake step 1 is SYN seq=1000", qs[0].options[qs[0].answer], "SYN seq=1000");
    eq("handshake step 2 is SYN+ACK seq=5000 ack=1001", qs[1].options[qs[1].answer], "SYN+ACK seq=5000 ack=1001");
    eq("handshake step 3 is ACK seq=1001 ack=5001", qs[2].options[qs[2].answer], "ACK seq=1001 ack=5001");
    const rstQ = tcpQuestions(missions.find((x) => x.id === "rst")!.task as Extract<typeof hs.task, { kind: "tcpseq" }>);
    eq("rst: RFC 9293 says SEQ=0, ACK=SEG.SEQ+SEG.LEN", rstQ[0].options[rstQ[0].answer], "RST+ACK seq=0 ack=1001");
    for (const mm of missions.filter((x) => x.task.kind === "tcpseq")) {
        for (const q of tcpQuestions(mm.task as Extract<typeof hs.task, { kind: "tcpseq" }>)) {
            eq(`${mm.id}: three distinct segment options`, new Set(q.options).size, 3);
            eq(`${mm.id}: the right option is the real segment`, q.options[q.answer], segText(q.correct));
        }
    }
    const lossQ = tcpQuestions(missions.find((x) => x.id === "lost-segment")!.task as Extract<typeof hs.task, { kind: "tcpseq" }>);
    eq("lost-segment: duplicate ACK, retransmission, final ACK", lossQ.map((q) => q.options[q.answer]), ["ACK seq=5001 ack=1101", "ACK seq=1101 ack=5001 len=100", "ACK seq=5001 ack=1301"]);
    const closeQ = tcpQuestions(missions.find((x) => x.id === "tcp-close")!.task as Extract<typeof hs.task, { kind: "tcpseq" }>);
    eq("tcp-close: FIN, ACK, FIN, ACK use one number each", closeQ.map((q) => q.options[q.answer]), ["FIN+ACK seq=1101 ack=5101", "ACK seq=5101 ack=1102", "FIN+ACK seq=5101 ack=1102", "ACK seq=1102 ack=5102"]);
}

if (failed) {
    console.log(`\n${failed} check${failed === 1 ? "" : "s"} failed`);
    process.exit(1);
}
console.log(
    `all good: ${subnetCases} random subnet cases and ${lpmCases} routing lookups match independent bit-string maths, ${switchCases} switch cases, ${missions.length} missions in ${WORLDS.length} worlds are solvable and unsolved at the start, ${wrongRejected} wrong answers rejected, ${invalidParsed} malformed addresses and masks refused, CRC-32 matches 3 published values`,
);
