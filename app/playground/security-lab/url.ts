// A small URL reader for the "which part is the real site?" trainer. It follows the WHATWG URL rules for the cases
// that matter when reading links (userinfo with @, backslashes, ports, brackets, percent-encoded hosts) and is
// checked against Node's own `new URL` in the tests. It does not handle every legacy form (for example the
// number-only hosts such as http://3232235777/).

export type UrlParts = {
    scheme: string; // "https:"
    slashes: string; // "//"
    userinfo: string; // "user:pw@" or ""
    host: string; // as written, lowercased, percent-decoded
    port: string; // ":8443" or ""
    path: string;
    query: string;
    hash: string;
};

const SPECIAL = new Set(["http", "https", "ftp", "ws", "wss", "file"]);

/** Split a web link into its parts. Returns null when it is not an absolute URL with a host. */
export function parseUrl(input: string): UrlParts | null {
    // WHATWG: strip leading and trailing C0 controls and spaces, and remove tabs and newlines anywhere.
    let s = input.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "").replace(/[\t\n\r]/g, "");
    const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(s);
    if (!m) return null;
    const scheme = m[1].toLowerCase();
    if (!SPECIAL.has(scheme)) return null;
    s = s.slice(m[0].length);
    // special schemes treat \ like /
    s = s.replace(/\\/g, "/");
    const sl = /^\/*/.exec(s)![0];
    if (sl.length === 0) return null;
    s = s.slice(sl.length);
    const end = s.search(/[/?#]/);
    const authority = end === -1 ? s : s.slice(0, end);
    const rest = end === -1 ? "" : s.slice(end);
    const at = authority.lastIndexOf("@");
    const userinfo = at === -1 ? "" : authority.slice(0, at + 1);
    let hostPort = at === -1 ? authority : authority.slice(at + 1);
    let port = "";
    const close = hostPort.lastIndexOf("]");
    const colon = hostPort.lastIndexOf(":");
    if (colon > close) {
        port = hostPort.slice(colon);
        hostPort = hostPort.slice(0, colon);
    }
    if (!hostPort) return null;
    let host = hostPort;
    if (host.includes("%")) {
        try {
            host = decodeURIComponent(host);
        } catch {
            return null;
        }
    }
    host = host.toLowerCase();
    const hashAt = rest.indexOf("#");
    const beforeHash = hashAt === -1 ? rest : rest.slice(0, hashAt);
    const hash = hashAt === -1 ? "" : rest.slice(hashAt);
    const qAt = beforeHash.indexOf("?");
    const path = qAt === -1 ? beforeHash : beforeHash.slice(0, qAt);
    const query = qAt === -1 ? "" : beforeHash.slice(qAt);
    return { scheme: `${scheme}:`, slashes: sl, userinfo, host, port, path, query, hash };
}

/** The host name the browser would connect to, or null. */
export function hostOf(input: string): string | null {
    return parseUrl(input)?.host ?? null;
}

export type UrlToken = { role: "scheme" | "userinfo" | "host" | "port" | "path"; text: string };

/** The link cut into labelled pieces, for the trainer. The pieces joined together give the link back. */
export function urlTokens(input: string): UrlToken[] {
    const p = parseUrl(input);
    if (!p) return [{ role: "path", text: input }];
    const out: UrlToken[] = [{ role: "scheme", text: p.scheme + p.slashes }];
    if (p.userinfo) out.push({ role: "userinfo", text: p.userinfo });
    out.push({ role: "host", text: p.host });
    if (p.port) out.push({ role: "port", text: p.port });
    const tail = p.path + p.query + p.hash;
    if (tail) out.push({ role: "path", text: tail });
    return out;
}

export const hasNonAscii = (host: string) => /[^\x00-\x7f]/.test(host);
export const looksLikePunycode = (host: string) => host.split(".").some((l) => l.startsWith("xn--"));

// ---------- who owns a host name ----------

/** A SMALL list of public suffixes. Real tools use the Public Suffix List, which has thousands of entries. */
export const SUFFIXES = ["com", "org", "net", "io", "dev", "test", "example", "invalid", "co.uk", "org.uk", "ac.uk", "com.au", "co.jp", "co.nz"];

/** The part of a host name a person or company can register: one label plus the public suffix. */
export function registrableDomain(host: string): string {
    const h = host.replace(/\.$/, "").toLowerCase();
    if (/^\[.*\]$/.test(h) || /^\d+(\.\d+){3}$/.test(h)) return h;
    const labels = h.split(".");
    for (let take = Math.min(2, labels.length - 1); take >= 1; take--) {
        const suffix = labels.slice(labels.length - take).join(".");
        if (SUFFIXES.includes(suffix)) return labels.slice(Math.max(0, labels.length - take - 1)).join(".");
    }
    return labels.slice(-2).join(".");
}

export const publicSuffix = (host: string) => {
    const d = registrableDomain(host);
    const i = d.indexOf(".");
    return i === -1 ? d : d.slice(i + 1);
};

export const isIpHost = (host: string) => /^\[.*\]$/.test(host) || /^\d+(\.\d+){3}$/.test(host);

// ---------- look-alikes ----------

/** Edit distance (insert, delete, change one letter). */
export function editDistance(a: string, b: string): number {
    const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        let diag = prev[0];
        prev[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const up = prev[j];
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
            diag = up;
        }
    }
    return prev[b.length];
}

/** Undo the common letter swaps used in fake names: 0 for o, 1 for l, rn for m, vv for w. */
export function foldLookalikes(s: string): string {
    return s.toLowerCase().replace(/rn/g, "m").replace(/vv/g, "w").replace(/0/g, "o").replace(/[1|]/g, "l");
}

/** Does `host` try to pass as `trusted` without being it? Returns a short reason, or null. */
export function impersonates(host: string, trusted: string): string | null {
    const a = registrableDomain(host);
    const b = registrableDomain(trusted);
    if (a === b) return null;
    if (host.toLowerCase().includes(b)) return `contains "${b}" but belongs to ${a}`;
    const la = a.split(".")[0];
    const lb = b.split(".")[0];
    if (foldLookalikes(la) === foldLookalikes(lb)) return `swaps look-alike letters of ${b}`;
    if (editDistance(la, lb) <= 2 && lb.length >= 6) return `is one or two letters away from ${b}`;
    if (la.includes(lb)) return `adds words around ${lb} but belongs to ${a}`;
    return null;
}
