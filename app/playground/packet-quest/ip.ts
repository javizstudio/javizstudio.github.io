// IPv4 maths for Packet Quest: addresses, masks, subnets, longest-prefix routing, fragmentation.
// Pure functions, no React. Addresses are unsigned 32-bit numbers.

export const u32 = (n: number) => n >>> 0;

/** "192.168.1.10" to a number, or null if it is not a plain dotted quad. */
export function parseIp(s: string): number | null {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
    if (!m) return null;
    let n = 0;
    for (let i = 1; i <= 4; i++) {
        const part = Number(m[i]);
        if (part > 255) return null;
        n = n * 256 + part;
    }
    return u32(n);
}

export function fmtIp(n: number): string {
    return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

export function maskOf(prefix: number): number {
    return prefix <= 0 ? 0 : u32(0xffffffff << (32 - prefix));
}

/** "255.255.255.0" to 24. Returns null if the mask is not made of ones followed by zeros. */
export function prefixOfMask(s: string): number | null {
    const m = parseIp(s);
    if (m === null) return null;
    let p = 0;
    while (p < 32 && (m & (1 << (31 - p))) !== 0) p++;
    return maskOf(p) === m ? p : null;
}

/** Accepts "24", "/24" or "255.255.255.0". */
export function parsePrefix(s: string): number | null {
    const t = s.trim();
    const m = /^\/?(\d{1,2})$/.exec(t);
    if (m) {
        const p = Number(m[1]);
        return p <= 32 ? p : null;
    }
    return prefixOfMask(t);
}

export const networkOf = (ip: number, prefix: number) => u32(ip & maskOf(prefix));
export const broadcastOf = (ip: number, prefix: number) => u32(networkOf(ip, prefix) | ~maskOf(prefix));
export const sameSubnet = (a: number, b: number, prefix: number) => networkOf(a, prefix) === networkOf(b, prefix);

/** Number of addresses a host can use. /31 has 2 (RFC 3021), /32 has 1. */
export function usableHosts(prefix: number): number {
    if (prefix >= 32) return 1;
    if (prefix === 31) return 2;
    return 2 ** (32 - prefix) - 2;
}

export function hostRange(ip: number, prefix: number): [number, number] {
    const net = networkOf(ip, prefix);
    if (prefix >= 31) return [net, broadcastOf(ip, prefix)];
    return [net + 1, broadcastOf(ip, prefix) - 1];
}

/** Can this address be given to a host in its subnet? (not the network address, not the broadcast address) */
export function isHostAddress(ip: number, prefix: number): boolean {
    if (prefix >= 31) return true;
    return ip !== networkOf(ip, prefix) && ip !== broadcastOf(ip, prefix);
}

/** RFC 1918 private ranges: 10/8, 172.16/12, 192.168/16. */
export function isPrivate(ip: number): boolean {
    return sameSubnet(ip, parseIp("10.0.0.0")!, 8) || sameSubnet(ip, parseIp("172.16.0.0")!, 12) || sameSubnet(ip, parseIp("192.168.0.0")!, 16);
}

export const cidr = (ip: number, prefix: number) => `${fmtIp(ip)}/${prefix}`;

// ---------- routing ----------

export type Route = { dest: number; prefix: number; via: number | null; iface: string };

/** Longest-prefix match. A route with a longer prefix wins, whatever the order in the table. */
export function lookupRoute(routes: readonly Route[], dst: number): Route | null {
    let best: Route | null = null;
    for (const r of routes) {
        if (!sameSubnet(dst, r.dest, r.prefix)) continue;
        if (!best || r.prefix > best.prefix) best = r;
    }
    return best;
}

// ---------- fragmentation (RFC 791) ----------

export type Fragment = { offset: number; dataBytes: number; more: boolean };

/**
 * Split an IPv4 packet of `totalLength` bytes (20-byte header, no options) so that each piece fits in `mtu`.
 * Offsets are in 8-byte units. Every piece except the last carries a multiple of 8 data bytes.
 */
export function fragment(totalLength: number, mtu: number, headerLen = 20): Fragment[] {
    const data = totalLength - headerLen;
    if (totalLength <= mtu) return [{ offset: 0, dataBytes: data, more: false }];
    const per = Math.floor((mtu - headerLen) / 8) * 8;
    const out: Fragment[] = [];
    for (let sent = 0; sent < data; sent += per) {
        const n = Math.min(per, data - sent);
        out.push({ offset: sent / 8, dataBytes: n, more: sent + n < data });
    }
    return out;
}
