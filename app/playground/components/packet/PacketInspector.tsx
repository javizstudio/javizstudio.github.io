"use client";

import type { ReactNode } from "react";
import { crc32, hex32, textBytes } from "../../packet-quest/bits";
import { fmtIp } from "../../packet-quest/ip";
import { ETH_ARP, type App, type Frame, type Icmp, type IpPacket, type Tcp, type Udp } from "../../packet-quest/net";
import { flagText } from "../../packet-quest/tcp";

type Field = [name: string, value: ReactNode, help?: string];

function Fields({ rows }: { rows: Field[] }) {
    return (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12.5px]">
            {rows.map(([k, v, help]) => (
                <div key={k} className="contents">
                    <dt className="text-[#94a3b8]" title={help}>
                        {k}
                    </dt>
                    <dd className="break-all font-mono text-[#e2e8f0]" title={help}>
                        {v}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

function Layer({ title, who, color, children }: { title: string; who: string; color: string; children: ReactNode }) {
    return (
        <div className="rounded-xl border-2 p-2" style={{ borderColor: color, background: "rgba(15,23,42,0.55)" }}>
            <div className="mb-1 flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-bold" style={{ color }}>
                    {title}
                </span>
                <span className="text-[11px] text-[#94a3b8]">{who}</span>
            </div>
            <div className="space-y-2">{children}</div>
        </div>
    );
}

const PROTO: Record<number, string> = { 1: "1 (ICMP)", 6: "6 (TCP)", 17: "17 (UDP)" };
const ICMP_NAME: Record<number, string> = { 0: "0 echo reply", 3: "3 destination unreachable", 8: "8 echo request", 11: "11 time exceeded" };

function AppLayer({ a }: { a: App }) {
    if (a.proto === "http") {
        const isReq = /^[A-Z]+ /.test(a.text);
        return (
            <Layer title={isReq ? "HTTP request" : "HTTP response"} who="Application layer: what the programs say" color="#fbbf24">
                <pre className="whitespace-pre-wrap break-all font-mono text-[12px] text-[#fde68a]">{a.text.replace(/\r\n/g, "\n")}</pre>
            </Layer>
        );
    }
    return (
        <Layer title={a.qr === 0 ? "DNS query" : "DNS answer"} who="Application layer" color="#fbbf24">
            <Fields
                rows={[
                    ["Question", `${a.name}  type A`, "A means: give me the IPv4 address"],
                    ...(a.qr === 1
                        ? ([
                              ["Result", a.rcode ?? "", "NOERROR = found, NXDOMAIN = no such name"],
                              ...(a.answer ? ([["Answer", `${a.name} A ${fmtIp(a.answer.ip)}`], ["TTL", `${a.answer.ttl} s`, "How long this answer may be cached"], ["From cache", a.cached ? "yes" : "no"]] as Field[]) : []),
                          ] as Field[])
                        : []),
                ]}
            />
        </Layer>
    );
}

function TcpLayer({ l }: { l: Tcp }) {
    return (
        <Layer title="TCP segment" who="Transport layer: ports, order, reliability" color="#4ade80">
            <Fields
                rows={[
                    ["Source port", l.sport, "The sending program's port"],
                    ["Destination port", l.dport, "The receiving program's port (80 = HTTP)"],
                    ["Sequence number", l.seq, "Number of the first data byte (a SYN or FIN uses one number)"],
                    ["Acknowledgment", l.flags.includes("ACK") ? l.ack : "(ACK flag off)", "The next byte the sender of this segment expects"],
                    ["Flags", flagText(l.flags), "SYN open, ACK acknowledge, FIN close, RST reset, PSH push"],
                    ["Window", l.win, "How many more bytes the sender of this segment can accept"],
                    ["Data bytes", l.len],
                ]}
            />
            {l.data && <AppLayer a={l.data} />}
        </Layer>
    );
}

function UdpLayer({ l }: { l: Udp }) {
    return (
        <Layer title="UDP datagram" who="Transport layer: ports only, no promises" color="#22d3ee">
            <Fields
                rows={[
                    ["Source port", l.sport],
                    ["Destination port", l.dport, "53 = DNS"],
                    ["Length", l.len, "Header (8 bytes) plus data"],
                    ["Checksum", "(not shown)", "Optional check of the datagram"],
                ]}
            />
            {l.data && <AppLayer a={l.data} />}
        </Layer>
    );
}

function IcmpLayer({ l }: { l: Icmp }) {
    return (
        <Layer title="ICMP message" who="Network layer helper: errors and ping" color="#f472b6">
            <Fields
                rows={[
                    ["Type", ICMP_NAME[l.type] ?? l.type],
                    ["Code", l.code],
                    ...(l.quoted ? ([["Quoted packet", `${fmtIp(l.quoted.src)} → ${fmtIp(l.quoted.dst)} (${l.quoted.proto}, port or id ${l.quoted.port})`, "An error carries the start of the packet that caused it"]] as Field[]) : ([["Identifier", l.id], ["Sequence", l.seq]] as Field[])),
                ]}
            />
        </Layer>
    );
}

function IpLayer({ p }: { p: IpPacket }) {
    const l = p.payload;
    return (
        <Layer title="IP packet" who="Internet layer: routers read this" color="#60a5fa">
            <Fields
                rows={[
                    ["Source IP", fmtIp(p.src)],
                    ["Destination IP", fmtIp(p.dst)],
                    ["TTL", p.ttl, "Every router lowers it by 1. At 0 the packet is dropped."],
                    ["Protocol", PROTO[p.proto] ?? p.proto, "What is inside: 6 = TCP, 17 = UDP, 1 = ICMP"],
                    ["Identification", p.id],
                    ["Total length", p.len, "20-byte header plus everything inside"],
                ]}
            />
            {l.kind === "tcp" ? <TcpLayer l={l} /> : l.kind === "udp" ? <UdpLayer l={l} /> : <IcmpLayer l={l} />}
        </Layer>
    );
}

/** Demonstration only: a CRC-32 over the header fields shown, so the trailer is not empty. */
function fcsOf(f: Frame): string {
    return hex32(crc32(textBytes(JSON.stringify(f))));
}

/** A packet opened up like nested envelopes: Ethernet > IP > TCP or UDP > application data. */
export function PacketInspector({ frame }: { frame: Frame | undefined }) {
    if (!frame) return <p className="text-sm text-[#94a3b8]">Pick a step in the list, or press play, to open a packet here.</p>;
    return (
        <Layer title="Ethernet frame" who="Link layer: switches read this" color="#c084fc">
            <Fields rows={[["Destination MAC", frame.dst, "Who this frame is for on this network. ff:ff:ff:ff:ff:ff is everyone."], ["Source MAC", frame.src], ["EtherType", frame.type === ETH_ARP ? "0x0806 (ARP)" : "0x0800 (IPv4)", "What is inside the frame"]]} />
            {frame.arp && (
                <Layer title="ARP message" who="Finds a MAC address for an IP address" color="#fb923c">
                    <Fields
                        rows={[
                            ["Operation", frame.arp.op === 1 ? "1 (request)" : "2 (reply)"],
                            ["Sender MAC", frame.arp.sha],
                            ["Sender IP", fmtIp(frame.arp.spa)],
                            ["Target MAC", frame.arp.op === 1 ? `${frame.arp.tha} (unknown)` : frame.arp.tha],
                            ["Target IP", fmtIp(frame.arp.tpa)],
                        ]}
                    />
                </Layer>
            )}
            {frame.ip && <IpLayer p={frame.ip} />}
            <p className="text-[12px] text-[#94a3b8]">
                Frame check sequence (CRC-32, for show): <span className="font-mono text-[#e2e8f0]">{fcsOf(frame)}</span>
            </p>
        </Layer>
    );
}
