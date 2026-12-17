// A small, honest JWT library for the lab and the simulated API server.
// Signing and verifying use the Web Crypto API (crypto.subtle), which exists in browsers, Web Workers and Node 19+.
// The tests check every signature against node:crypto.
//
// Rules this verifier follows (RFC 7519, RFC 7515, RFC 8725):
//   - the caller gives the set of allowed algorithms, and the token header may not widen it (RFC 8725 section 3.1)
//   - "none" is only accepted when the caller turns on careless mode (the bug you learn to avoid)
//   - the signature is checked before any claim is believed
//   - exp: the token is invalid when now >= exp (RFC 7519 section 4.1.4), nbf: valid when now >= nbf (section 4.1.5)
//   - leeway is the clock-skew allowance, in seconds

import { b64urlToBytes, bytesToB64url, decodeText, encodeText, utf8 } from "./b64url";

export type Claims = Record<string, unknown>;
export type JwtHeader = Record<string, unknown>;

export type Reason =
    | "malformed"
    | "bad-header"
    | "alg-not-allowed"
    | "unsupported-alg"
    | "no-key"
    | "bad-signature"
    | "expired"
    | "not-yet-valid"
    | "missing-exp"
    | "bad-issuer"
    | "bad-audience"
    | "bad-claim";

export type Decoded = { ok: true; header: JwtHeader; payload: Claims; signature: string; signingInput: string } | { ok: false; reason: "malformed"; message: string };

export type VerifyResult =
    | { ok: true; header: JwtHeader; payload: Claims; alg: string }
    | { ok: false; reason: Reason; message: string; header?: JwtHeader; payload?: Claims };

export type RsaJwk = { kty: string; n: string; e: string; kid?: string; alg?: string; use?: string };

export type VerifyOptions = {
    /** The algorithms this server accepts, for example ["HS256"]. */
    algorithms: string[];
    /** Careless mode: believe the alg field in the token and accept "none". Never do this. */
    careless?: boolean;
    /** HMAC secret for HS256 */
    secret?: string;
    /** RS256 public key, PEM text (SPKI). Used when there is no JWKS or no kid. */
    publicKeyPem?: string;
    /** RS256 public keys by kid, like a /.well-known/jwks.json document */
    jwks?: RsaJwk[];
    /** Current time in seconds */
    now: number;
    /** Clock-skew allowance in seconds (default 0) */
    leeway?: number;
    issuer?: string;
    audience?: string;
    requireExp?: boolean;
};

// ---------- split and decode (no key needed: anyone can do this) ----------

export function splitToken(token: string): { header: string; payload: string; signature: string } | null {
    const parts = token.trim().split(".");
    if (parts.length !== 3) return null;
    return { header: parts[0], payload: parts[1], signature: parts[2] };
}

function parseObject(text: string): Record<string, unknown> | null {
    try {
        const v: unknown = JSON.parse(text);
        return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
        return null;
    }
}

/** Reads the header and payload. It does NOT check the signature. */
export function decodeToken(token: string): Decoded {
    const parts = splitToken(token);
    if (!parts) return { ok: false, reason: "malformed", message: "A JWT has three parts separated by two dots." };
    const h = decodeText(parts.header);
    const p = decodeText(parts.payload);
    if (h === null) return { ok: false, reason: "malformed", message: "The header is not valid base64url text." };
    if (p === null) return { ok: false, reason: "malformed", message: "The payload is not valid base64url text." };
    const header = parseObject(h);
    const payload = parseObject(p);
    if (!header) return { ok: false, reason: "malformed", message: "The header is not a JSON object." };
    if (!payload) return { ok: false, reason: "malformed", message: "The payload is not a JSON object." };
    return { ok: true, header, payload, signature: parts.signature, signingInput: `${parts.header}.${parts.payload}` };
}

export function encodeToken(header: JwtHeader, payload: Claims, signature = ""): string {
    return `${encodeText(JSON.stringify(header))}.${encodeText(JSON.stringify(payload))}.${signature}`;
}

// ---------- HS256 ----------

const subtle = (): SubtleCrypto => globalThis.crypto.subtle;

async function hmacKey(secret: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
    return subtle().importKey("raw", secret as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, usages);
}

/** HMAC-SHA-256. The key is text (UTF-8) or raw bytes. Empty keys are not allowed by Web Crypto. */
export async function hmacSha256(key: string | Uint8Array, data: string): Promise<Uint8Array> {
    const k = await hmacKey(typeof key === "string" ? utf8(key) : key, ["sign"]);
    return new Uint8Array(await subtle().sign("HMAC", k, utf8(data) as BufferSource));
}

/** Signs with HS256: the header is forced to say HS256. Returns the whole token. */
export async function signHS256(payload: Claims, secret: string, extraHeader: JwtHeader = {}): Promise<string> {
    const header: JwtHeader = { alg: "HS256", typ: "JWT", ...extraHeader };
    header.alg = "HS256";
    return signWithHeader(header, payload, secret);
}

/** Signs exactly the header you give (the lab needs this to build attacker tokens). */
export async function signWithHeader(header: JwtHeader, payload: Claims, secret: string): Promise<string> {
    const unsigned = encodeToken(header, payload).slice(0, -1);
    const mac = await hmacSha256(secret, unsigned);
    return `${unsigned}.${bytesToB64url(mac)}`;
}

// ---------- RS256 (verify only: the private key stays with the issuer) ----------

const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;

export function pemToDer(pem: string): Uint8Array | null {
    if (!/-----BEGIN PUBLIC KEY-----/.test(pem) || !/-----END PUBLIC KEY-----/.test(pem)) return null;
    const body = pem.replace(/-----(BEGIN|END) PUBLIC KEY-----/g, "").replace(/\s+/g, "");
    if (!body || !/^[A-Za-z0-9+/]+=*$/.test(body)) return null;
    try {
        const bin = atob(body);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    } catch {
        return null;
    }
}

async function importPublicPem(pem: string): Promise<CryptoKey | null> {
    const der = pemToDer(pem);
    if (!der) return null;
    try {
        return await subtle().importKey("spki", der as BufferSource, RSA, false, ["verify"]);
    } catch {
        return null;
    }
}

async function importPublicJwk(jwk: RsaJwk): Promise<CryptoKey | null> {
    try {
        return await subtle().importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, RSA, false, ["verify"]);
    } catch {
        return null;
    }
}

/** Verify an RS256 signature over the signing input with a PEM key. */
export async function verifyRs256(signingInput: string, signatureB64: string, key: { pem?: string; jwk?: RsaJwk }): Promise<boolean> {
    const sig = b64urlToBytes(signatureB64);
    if (!sig || sig.length === 0) return false;
    const k = key.jwk ? await importPublicJwk(key.jwk) : key.pem ? await importPublicPem(key.pem) : null;
    if (!k) return false;
    return subtle().verify(RSA, k, sig as BufferSource, utf8(signingInput) as BufferSource);
}

// ---------- verify ----------

const fail = (reason: Reason, message: string, d?: { header?: JwtHeader; payload?: Claims }): VerifyResult => ({ ok: false, reason, message, header: d?.header, payload: d?.payload });

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export async function verifyJwt(token: string, opts: VerifyOptions): Promise<VerifyResult> {
    const d = decodeToken(token);
    if (!d.ok) return fail("malformed", d.message);
    const { header, payload, signature, signingInput } = d;
    const ctx = { header, payload };
    const alg = header.alg;
    if (typeof alg !== "string" || alg === "") return fail("bad-header", 'The header has no "alg" field.', ctx);
    if (header.crit !== undefined) return fail("bad-header", 'The header has a "crit" field this server does not understand (RFC 7515 section 4.1.11).', ctx);

    // 1. which algorithm? A safe server decides, not the token (RFC 8725 section 3.1).
    if (!opts.careless && !opts.algorithms.includes(alg)) {
        return fail("alg-not-allowed", `This server only accepts ${opts.algorithms.length ? opts.algorithms.join(", ") : "no algorithm"}. The token says ${alg}.`, ctx);
    }

    // 2. the signature
    if (alg === "none") {
        if (!opts.careless) return fail("alg-not-allowed", 'Unsecured tokens ("alg":"none") are never accepted here.', ctx);
        // careless: the server believes the token. No signature check at all.
    } else if (alg === "HS256") {
        // A careful server has an HMAC secret. A careless one passes whatever "verification key" it has (the public key text too).
        const keyText = opts.secret ?? (opts.careless ? opts.publicKeyPem : undefined);
        if (!keyText) return fail("no-key", "This server has no HMAC secret.", ctx);
        const sig = b64urlToBytes(signature);
        if (!sig || sig.length !== 32) return fail("bad-signature", "The signature does not match.", ctx);
        const key = await hmacKey(utf8(keyText), ["verify"]);
        const ok = await subtle().verify("HMAC", key, sig as BufferSource, utf8(signingInput) as BufferSource);
        if (!ok) return fail("bad-signature", "The signature does not match.", ctx);
    } else if (alg === "RS256") {
        const kid = typeof header.kid === "string" ? header.kid : undefined;
        let key: { pem?: string; jwk?: RsaJwk } | null = null;
        if (opts.jwks && opts.jwks.length) {
            const jwk = kid ? opts.jwks.find((k) => k.kid === kid) : opts.jwks.length === 1 ? opts.jwks[0] : undefined;
            if (!jwk) return fail("no-key", kid ? `No key with kid "${kid}" in the key set.` : "The token has no kid and the key set has several keys.", ctx);
            key = { jwk };
        } else if (opts.publicKeyPem) key = { pem: opts.publicKeyPem };
        if (!key) return fail("no-key", "This server has no RSA public key.", ctx);
        if (!(await verifyRs256(signingInput, signature, key))) return fail("bad-signature", "The signature does not match.", ctx);
    } else {
        return fail("unsupported-alg", `The algorithm ${alg} is not supported here.`, ctx);
    }

    // 3. claims. Only now do we believe them.
    const leeway = Math.max(0, opts.leeway ?? 0);
    const { exp, nbf, iss, aud } = payload;
    if (exp === undefined) {
        if (opts.requireExp) return fail("missing-exp", 'This token has no "exp" claim, so it would never expire.', ctx);
    } else if (!isNum(exp)) return fail("bad-claim", '"exp" must be a number of seconds.', ctx);
    else if (opts.now >= exp + leeway) return fail("expired", `The token expired ${opts.now - exp} s ago.`, ctx);
    if (nbf !== undefined) {
        if (!isNum(nbf)) return fail("bad-claim", '"nbf" must be a number of seconds.', ctx);
        if (opts.now + leeway < nbf) return fail("not-yet-valid", `The token is not valid for another ${nbf - opts.now} s.`, ctx);
    }
    if (opts.issuer !== undefined && iss !== opts.issuer) return fail("bad-issuer", `Expected issuer ${opts.issuer}.`, ctx);
    if (opts.audience !== undefined) {
        const list = Array.isArray(aud) ? aud : aud === undefined ? [] : [aud];
        if (!list.includes(opts.audience)) return fail("bad-audience", `This token is not meant for ${opts.audience}.`, ctx);
    }
    return { ok: true, header, payload, alg };
}

// ---------- a few helpers the lab and the tests share ----------

/** RFC 7518 section 3.2: an HS256 key must be at least 256 bits (32 bytes). */
export const MIN_HS256_BYTES = 32;

export const WORDLIST: readonly string[] = [
    "123456", "password", "12345678", "qwerty", "123456789", "12345", "1234", "111111", "1234567", "dragon", "123123", "baseball",
    "abc123", "football", "monkey", "letmein", "shadow", "master", "666666", "qwertyuiop", "123321", "mustang", "1234567890", "michael",
    "654321", "superman", "1qaz2wsx", "7777777", "sunshine", "iloveyou", "princess", "admin", "welcome", "login", "passw0rd", "solo",
    "secret", "changeme", "jwt", "jwt-secret", "jwtsecret", "supersecret", "mysecret", "my-secret", "secretkey", "secret-key", "key", "token",
    "your-256-bit-secret", "your-secret-key", "default", "test", "hunter2", "correcthorse", "p@ssw0rd", "access", "api", "apikey", "s3cr3t", "topsecret",
];

export type CrackResult = { found: string | null; tries: number };

/** Tries every word as the HS256 secret. Same maths a real attacker does offline, millions of times per second. */
export async function crackHs256(token: string, words: readonly string[] = WORDLIST): Promise<CrackResult> {
    const d = decodeToken(token);
    if (!d.ok || d.header.alg !== "HS256") return { found: null, tries: 0 };
    const target = d.signature;
    let tries = 0;
    for (const w of words) {
        tries++;
        const mac = bytesToB64url(await hmacSha256(w, d.signingInput));
        if (mac === target) return { found: w, tries };
    }
    return { found: null, tries };
}

/** A strong secret is long enough (32 bytes or more) and not in the word list. */
export function isStrongSecret(secret: string): boolean {
    return utf8(secret).length >= MIN_HS256_BYTES && !WORDLIST.includes(secret.toLowerCase());
}

/** 32 random bytes as base64url (43 characters). Uses the browser's secure random generator. */
export function randomSecret(): string {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    return bytesToB64url(bytes);
}
