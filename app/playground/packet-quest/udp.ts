// UDP (RFC 768): no connection, no resending, no ordering. A lost datagram is just gone.
// Compare with tcp.ts: the same stream over TCP arrives complete and in order.

import { scenario, simulateTcp } from "./tcp";

export type UdpStream = { sent: number[]; arrived: number[]; missing: number[] };

/**
 * Send datagrams 1..count, one every `gap` ms. `lost` never arrive. `late` maps a datagram to extra delay in ms.
 * The application sees the datagrams in the order they arrive.
 */
export function udpStream(count: number, lost: number[], late: Record<number, number> = {}, gap = 20, delay = 50): UdpStream {
    const sent = Array.from({ length: count }, (_, i) => i + 1);
    const arrivals = sent.filter((n) => !lost.includes(n)).map((n) => ({ n, t: (n - 1) * gap + delay + (late[n] ?? 0) }));
    arrivals.sort((a, b) => a.t - b.t || a.n - b.n);
    return { sent, arrived: arrivals.map((a) => a.n), missing: sent.filter((n) => lost.includes(n)) };
}

/**
 * The same messages over TCP: each message is `size` bytes. `lostTx` are the transmissions that get lost.
 * Returns the message numbers in the order the application receives them, and when each arrived (ms).
 */
export function tcpStream(count: number, lostTx: number[], size = 100) {
    // transmissions 1..3 are SYN, SYN-ACK, ACK, so the first data segment is transmission 4
    const r = simulateTcp(scenario({ request: count * size, response: 1, mss: size, lose: lostTx, close: false }));
    const got = r.deliveries.filter((d) => d.who === "S");
    const base = got.length ? got[0].seq : 0;
    return { order: got.map((d) => Math.floor((d.seq - base) / size) + 1), times: got.map((d) => d.t), result: r };
}
