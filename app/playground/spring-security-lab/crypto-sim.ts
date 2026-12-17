// Password encoders for the lab. These are SIMULATIONS: the hashes look like the real formats
// ($2a$10$ + 22 characters of salt + 31 characters of hash for bcrypt), they are salted and one-way for the lab's purposes,
// and matching works, but they are NOT real bcrypt, argon2, pbkdf2 or scrypt. Never copy these functions into an app.

export type EncoderKind = "bcrypt" | "argon2" | "pbkdf2" | "scrypt" | "noop" | "delegating";
export type EncoderSpec = { kind: EncoderKind; strength: number };

const B64 = "./ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** xmur3-style string hash: small, deterministic, good enough to look random. */
function hash32(s: string): () => number {
    let h = 1779033703 ^ s.length;
    for (let i = 0; i < s.length; i++) {
        h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
        h = (h << 13) | (h >>> 19);
    }
    return () => {
        h = Math.imul(h ^ (h >>> 16), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        return (h ^= h >>> 16) >>> 0;
    };
}

function chars(seed: string, n: number): string {
    const next = hash32(seed);
    let out = "";
    for (let i = 0; i < n; i++) out += B64[next() % 64];
    return out;
}

/** Deterministic "random" salts: the n-th call gives the n-th salt. Reset in tests for repeatable output. */
let saltCounter = 0;
export const resetSalts = () => {
    saltCounter = 0;
};
const freshSalt = (n: number) => chars(`salt-${saltCounter++}`, n);

const isBcryptLike = (s: string) => /^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/.test(s);

export function bcryptEncode(raw: string, strength = 10, salt = freshSalt(22)): string {
    const cost = String(strength).padStart(2, "0");
    return `$2a$${cost}$${salt}${chars(`${salt}|${strength}|${raw}`, 31)}`;
}
export function bcryptMatches(raw: string, stored: string): boolean {
    if (!isBcryptLike(stored)) return false;
    const strength = Number(stored.slice(4, 6));
    const salt = stored.slice(7, 29);
    return bcryptEncode(raw, strength, salt) === stored;
}

export function validateStrength(strength: number): string | null {
    return strength >= 4 && strength <= 31 ? null : "Bad strength";
}

const PREFIX: Record<Exclude<EncoderKind, "delegating">, string> = { bcrypt: "{bcrypt}", argon2: "{argon2@SpringSecurity_v5_8}", pbkdf2: "{pbkdf2@SpringSecurity_v5_8}", scrypt: "{scrypt@SpringSecurity_v5_8}", noop: "{noop}" };

function plainEncode(kind: Exclude<EncoderKind, "delegating" | "noop">, raw: string, strength: number): string {
    if (kind === "bcrypt") return bcryptEncode(raw, strength);
    const salt = freshSalt(16);
    const body = chars(`${kind}|${salt}|${raw}`, 43);
    return kind === "argon2" ? `$argon2id$v=19$m=16384,t=2,p=1$${salt}$${body}` : `${kind}:${salt}:${body}`;
}
function plainMatches(kind: Exclude<EncoderKind, "delegating" | "noop">, raw: string, stored: string): boolean {
    if (kind === "bcrypt") return bcryptMatches(raw, stored);
    if (kind === "argon2") {
        const m = /^\$argon2id\$v=19\$m=16384,t=2,p=1\$([./A-Za-z0-9]{16})\$([./A-Za-z0-9]{43})$/.exec(stored);
        return !!m && chars(`argon2|${m[1]}|${raw}`, 43) === m[2];
    }
    const parts = stored.split(":");
    return parts.length === 3 && parts[0] === kind && chars(`${kind}|${parts[1]}|${raw}`, 43) === parts[2];
}

/** Thrown where Spring throws IllegalArgumentException while checking a password. The login then ends in a 500. */
export class EncoderError extends Error {}

export function encode(spec: EncoderSpec, raw: string): string {
    if (spec.kind === "noop") return raw;
    if (spec.kind === "delegating") return PREFIX.bcrypt + bcryptEncode(raw, 10);
    return plainEncode(spec.kind, raw, spec.strength);
}

export function matches(spec: EncoderSpec, raw: string, stored: string): boolean {
    if (spec.kind === "noop") return raw === stored;
    if (spec.kind !== "delegating") return plainMatches(spec.kind, raw, stored);
    const m = /^\{([^}]*)\}([\s\S]*)$/.exec(stored);
    if (!m) throw new EncoderError('There is no PasswordEncoder mapped for the id "null"');
    const id = m[1];
    const body = m[2];
    if (id === "noop") return raw === body;
    if (id === "bcrypt") return bcryptMatches(raw, body);
    if (id === "argon2" || id === "argon2@SpringSecurity_v5_8") return plainMatches("argon2", raw, body);
    if (id === "pbkdf2" || id === "pbkdf2@SpringSecurity_v5_8") return plainMatches("pbkdf2", raw, body);
    if (id === "scrypt" || id === "scrypt@SpringSecurity_v5_8") return plainMatches("scrypt", raw, body);
    throw new EncoderError(`There is no PasswordEncoder mapped for the id "${id}"`);
}

/** What a stored password looks like, for the lesson text. */
export function describeStored(stored: string): "plain" | "noop" | "bcrypt" | "prefixed-bcrypt" | "other-hash" {
    if (/^\{noop\}/.test(stored)) return "noop";
    if (/^\{bcrypt\}/.test(stored)) return "prefixed-bcrypt";
    if (isBcryptLike(stored)) return "bcrypt";
    if (/^(\{[^}]+\})|^\$argon2|^(pbkdf2|scrypt):/.test(stored)) return "other-hash";
    return "plain";
}

export const isHashed = (stored: string) => describeStored(stored) !== "plain" && describeStored(stored) !== "noop";

/** A lab checksum used as the "signature" of lab tokens. Not a real signature. */
export const fakeSignature = (data: string, key: string) => chars(`${key}|${data}`, 43);

/** A fixed hash for the lab's data files, produced with a known salt so the text never changes. */
export const LAB_SALT = "abcdefghijklmnopqrstuv";
export const labBcrypt = (raw: string) => bcryptEncode(raw, 10, LAB_SALT);
