"use client";

import type { ReactNode } from "react";

function Box({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="rounded-xl border-2 border-[#334155] bg-[#0f172a] p-3">
            <h3 className="mb-1 text-sm font-bold text-[#93c5fd]">{title}</h3>
            <div className="space-y-1 text-[13px] text-[#e2e8f0]">{children}</div>
        </section>
    );
}

const th = "border-b border-[#334155] px-2 py-1 text-left text-[#93c5fd]";
const td = "border-b border-[#1e293b] px-2 py-1 align-top";

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12.5px]">
                <thead>
                    <tr>
                        {head.map((h) => (
                            <th key={h} className={th}>
                                {h}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r, i) => (
                        <tr key={i}>
                            {r.map((c, j) => (
                                <td key={j} className={`${td} ${j === 0 ? "whitespace-nowrap font-semibold" : ""}`}>
                                    {c}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

const code = (s: string) => <code className="font-mono text-[#fde68a]">{s}</code>;

export function CheatSheet() {
    return (
        <div className="space-y-3">
            <Box title="🧅 The layers (envelopes inside envelopes)">
                <Table
                    head={["TCP/IP layer", "OSI layers", "Example", "Address", "Reads it"]}
                    rows={[
                        ["Application", "7 Application, 6 Presentation, 5 Session", "HTTP, DNS, TLS", "names, URLs", "your program"],
                        ["Transport", "4 Transport", "TCP, UDP", "port number", "the two end hosts"],
                        ["Internet", "3 Network", "IP, ICMP", "IP address", "routers"],
                        ["Link", "2 Data link, 1 Physical", "Ethernet, Wi-Fi, ARP", "MAC address", "switches, network cards"],
                    ]}
                />
                <pre className="overflow-x-auto rounded-lg bg-[#0b1220] p-2 font-mono text-[12px] leading-snug text-[#cbd5e1]">{`┌ Ethernet header ─────────────────────────────────┐
│ dst MAC · src MAC · EtherType                    │
│ ┌ IP header ───────────────────────────────────┐ │
│ │ src IP · dst IP · TTL · protocol             │ │
│ │ ┌ TCP header ──────────────────────────────┐ │ │
│ │ │ ports · seq · ack · flags · window       │ │ │
│ │ │ ┌ data ────────────────────────────────┐ │ │ │
│ │ │ │ GET / HTTP/1.1 ...                   │ │ │ │
│ │ │ └──────────────────────────────────────┘ │ │ │
│ │ └──────────────────────────────────────────┘ │ │
│ └──────────────────────────────────────────────┘ │
│ Ethernet trailer: FCS (CRC-32)                   │
└──────────────────────────────────────────────────┘`}</pre>
                <p>TLS (https) sits between TCP and HTTP and encrypts the HTTP text. This game does not show its handshake.</p>
            </Box>

            <Box title="🧾 Header fields">
                <Table
                    head={["Header", "Fields"]}
                    rows={[
                        ["Ethernet", "destination MAC (6 bytes), source MAC (6), EtherType (0x0800 IPv4, 0x0806 ARP), payload, FCS (4)"],
                        ["IPv4", "version, header length, total length, identification, flags (DF, MF), fragment offset (units of 8 bytes), TTL, protocol (1 ICMP, 6 TCP, 17 UDP), header checksum, source IP, destination IP"],
                        ["TCP", "source port, destination port, sequence number, acknowledgment number, flags (SYN ACK FIN RST PSH), window, checksum"],
                        ["UDP", "source port, destination port, length (header + data, at least 8), checksum"],
                        ["ARP", "operation (1 request, 2 reply), sender MAC, sender IP, target MAC, target IP"],
                        ["ICMP", "type (0 echo reply, 3 destination unreachable, 8 echo request, 11 time exceeded), code, then data"],
                    ]}
                />
            </Box>

            <Box title="🤝 TCP in one page">
                <ul className="list-disc space-y-0.5 pl-5">
                    <li>Handshake: SYN (seq=x) → SYN+ACK (seq=y, ack=x+1) → ACK (seq=x+1, ack=y+1).</li>
                    <li>Sequence numbers count bytes. A SYN and a FIN each use one number. ACK = the next byte I expect.</li>
                    <li>Close: FIN → ACK → FIN → ACK. A closed port answers a SYN with RST+ACK (seq=0, ack=SYN&apos;s seq+1).</li>
                    <li>Lost data: the receiver repeats its last ACK (duplicate ACK). The sender resends after a timeout, or after 3 duplicate ACKs (fast retransmit).</li>
                </ul>
                <Table
                    head={["State", "Meaning"]}
                    rows={[
                        ["CLOSED", "no connection"],
                        ["LISTEN", "server waits for a SYN"],
                        ["SYN-SENT", "client sent SYN, waits for SYN+ACK"],
                        ["SYN-RECEIVED", "server sent SYN+ACK, waits for the ACK"],
                        ["ESTABLISHED", "open: data can flow both ways"],
                        ["FIN-WAIT-1", "I sent FIN, waiting for its ACK"],
                        ["FIN-WAIT-2", "my FIN is acked, waiting for the other FIN"],
                        ["CLOSE-WAIT", "the other side closed, my app has not yet"],
                        ["LAST-ACK", "I sent my FIN after theirs, waiting for the last ACK"],
                        ["TIME-WAIT", "waiting a while in case my last ACK got lost"],
                    ]}
                />
                <p>The full standard also has CLOSING (both sides close at once). This game does not need it.</p>
            </Box>

            <Box title="🔢 Ports to remember">
                <Table
                    head={["Port", "Service", "Transport"]}
                    rows={[
                        ["22", "SSH (remote login)", "TCP"],
                        ["53", "DNS", "UDP (TCP for big answers)"],
                        ["80", "HTTP", "TCP"],
                        ["443", "HTTPS (HTTP inside TLS)", "TCP"],
                    ]}
                />
            </Box>

            <Box title="🧮 Subnet maths">
                <ul className="list-disc space-y-0.5 pl-5">
                    <li>A /n mask has n ones. /24 = 255.255.255.0, /26 = 255.255.255.192, /27 = .224, /28 = .240, /30 = .252.</li>
                    <li>Network address = IP AND mask. Broadcast = network with all host bits set to 1.</li>
                    <li>Usable hosts = 2^(32 − n) − 2 (a /31 has 2 and a /32 has 1).</li>
                    <li>Block size in the last number = 256 − the mask&apos;s last number. Example: /26 → 256 − 192 = 64, so blocks start at 0, 64, 128, 192.</li>
                    <li>Same subnet? Compare IP AND mask for both. Same result means send directly (ARP). Different means send to the default gateway.</li>
                    <li>Private ranges (RFC 1918): 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16.</li>
                    <li>Longest prefix wins: of all matching routes the one with the most network bits is used. 0.0.0.0/0 is the default route.</li>
                </ul>
                <Table
                    head={["Prefix", "Mask", "Addresses", "Usable hosts"]}
                    rows={[
                        ["/8", "255.0.0.0", "16 777 216", "16 777 214"],
                        ["/16", "255.255.0.0", "65 536", "65 534"],
                        ["/24", "255.255.255.0", "256", "254"],
                        ["/26", "255.255.255.192", "64", "62"],
                        ["/27", "255.255.255.224", "32", "30"],
                        ["/30", "255.255.255.252", "4", "2"],
                    ]}
                />
            </Box>

            <Box title="📖 What this simulation simplifies">
                <ul className="list-disc space-y-0.5 pl-5">
                    <li>It is a small, honest model, not a real stack. Everything is IPv4. There is no IPv6, no Wi-Fi, no VLANs.</li>
                    <li>Times are short: one-way delay is 50 ms and the first retransmission timeout is 300 ms (doubling). Real TCP starts near 1 second (RFC 6298).</li>
                    <li>The window is fixed (no window updates, no congestion control, no slow start, no SACK). ACKs are not delayed.</li>
                    <li>Starting sequence numbers are easy ones such as 1000 and 5000. Real stacks pick random ones.</li>
                    <li>The client always closes first. The server closes right after (no half-open connections).</li>
                    <li>Fragmentation is explained and calculated, but fragments are not shown on the map.</li>
                    <li>traceroute here sends ICMP echo probes (like Windows tracert). Linux sends UDP probes.</li>
                    <li>DNS is only the A record. The resolver&apos;s trip to the root and .com servers is told in words, not drawn.</li>
                    <li>The frame check sequence shown in the inspector is a real CRC-32 of the fields, but it is for show: nothing flips bits on the map cables. Use the Cable lab for noise.</li>
                    <li>HTTP is plain HTTP on port 80. TLS is only named: it encrypts the HTTP text between TCP and HTTP.</li>
                </ul>
            </Box>

            <Box title="⌨ Terminal commands">
                <ul className="space-y-0.5">
                    <li>{code("ping <ip|name>")} echo request and reply, shows TTL</li>
                    <li>{code("traceroute <ip|name>")} the routers on the way (also {code("tracert")})</li>
                    <li>{code("arp -a")} the ARP cache</li>
                    <li>{code("ip addr")}, {code("ip route")} this host&apos;s address and routes</li>
                    <li>{code("nslookup <name>")} ask the DNS server</li>
                    <li>{code("curl http://<name>/")} a page load: DNS, TCP, HTTP</li>
                    <li>{code("wait <seconds>")} let time pass so DNS entries expire</li>
                </ul>
            </Box>
        </div>
    );
}
