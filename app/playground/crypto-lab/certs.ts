// A toy certificate chain: root -> intermediate -> leaf. Signed with ECDSA P-256 and SHA-256.
// This is NOT X.509. The fields are the ones a browser checks. The private keys are derived from public names,
// so ANYONE can forge these certificates. That is fine for a game and fatal in real life.

import { bigFromBytes, hex, utf8 } from "./bytes";
import { P256, ecdsaSign, ecdsaVerify, encodePoint, decodePoint, publicKey, sigFromRaw, sigToRaw, type Point } from "./ec";
import { sha256 } from "./sha256";
import { fromHex } from "./bytes";
import { mod } from "./modular";

const B_1 = BigInt("1");

export type Cert = {
    serial: number;
    subject: string;
    issuer: string;
    san: string[];
    notBefore: number; // day number
    notAfter: number;
    isCA: boolean;
    publicKey: string; // hex, 04 || X || Y
    signature: string; // hex, r || s
};

export const MAX_LEAF_DAYS = 398; // the limit browsers accept for public TLS certificates
export const TODAY = 1000; // "today" in the game, as a day number

export const toyPrivateKey = (name: string): bigint => mod(bigFromBytes(sha256(utf8("crypto-lab toy key: " + name))), P256.n - B_1) + B_1;
const pubHex = (name: string) => hex(encodePoint(P256, publicKey(P256, toyPrivateKey(name))!));

/** The bytes that get signed: every field except the signature. */
export const tbs = (c: Omit<Cert, "signature">): Uint8Array => utf8(JSON.stringify([c.serial, c.subject, c.issuer, c.san, c.notBefore, c.notAfter, c.isCA, c.publicKey]));

export function issue(fields: Omit<Cert, "signature" | "publicKey">, subjectKeyName: string, issuerKeyName: string): Cert {
    const body = { ...fields, publicKey: pubHex(subjectKeyName) };
    return { ...body, signature: hex(sigToRaw(P256, ecdsaSign(P256, toyPrivateKey(issuerKeyName), sha256(tbs(body))))) };
}

export const ROOT = issue({ serial: 1, subject: "Toy Root CA", issuer: "Toy Root CA", san: [], notBefore: 0, notAfter: 5000, isCA: true }, "Toy Root CA", "Toy Root CA");
export const INTERMEDIATE = issue({ serial: 10, subject: "Toy Issuing CA", issuer: "Toy Root CA", san: [], notBefore: 0, notAfter: 3000, isCA: true }, "Toy Issuing CA", "Toy Root CA");
export const makeLeaf = (f: { serial?: number; san: string[]; notBefore: number; notAfter: number }, keyName = "leaf key", issuerKey = "Toy Issuing CA", issuerName = "Toy Issuing CA"): Cert =>
    issue({ serial: f.serial ?? 1002, subject: f.san[0] ?? "(no name)", issuer: issuerName, san: f.san, notBefore: f.notBefore, notAfter: f.notAfter, isCA: false }, keyName, issuerKey);

const certKey = (c: Cert): Point | undefined => decodePoint(P256, fromHex(c.publicKey));
const verified = new Map<string, boolean>();
/** Does `issuer`'s key really sign `c`? Cached, because P-256 in BigInt is slow-ish. */
export function signedBy(c: Cert, issuer: Cert): boolean {
    const id = JSON.stringify([c, issuer.publicKey]);
    const hit = verified.get(id);
    if (hit !== undefined) return hit;
    const Q = certKey(issuer);
    let ok = false;
    try {
        ok = !!Q && ecdsaVerify(P256, Q, sha256(tbs(c)), sigFromRaw(P256, fromHex(c.signature)));
    } catch {
        ok = false;
    }
    verified.set(id, ok);
    return ok;
}

export const hostMatches = (pattern: string, host: string): boolean => {
    const p = pattern.toLowerCase();
    const h = host.toLowerCase();
    if (!p.startsWith("*.")) return p === h;
    const rest = h.split(".");
    return rest.length >= 3 && rest.slice(1).join(".") === p.slice(2); // one label only
};

export type TrustStore = { name: string; publicKey: string }[];
export const TRUST_STORE: TrustStore = [{ name: ROOT.subject, publicKey: ROOT.publicKey }];

/** Everything a client checks. Returns the list of problems. Empty list means: accept. */
export function validateChain(chain: Cert[], host: string, today: number, trust: TrustStore, revoked: readonly number[] = []): string[] {
    const problems: string[] = [];
    if (chain.length === 0) return ["No certificates were sent."];
    const leaf = chain[0];
    if (!leaf.san.some((s) => hostMatches(s, host))) problems.push(`Name mismatch: the certificate is for ${leaf.san.join(", ") || "no name"}, not ${host}.`);
    chain.forEach((c, i) => {
        if (today < c.notBefore) problems.push(`${c.subject} is not valid yet.`);
        if (today > c.notAfter) problems.push(`${c.subject} has expired.`);
        if (i > 0 && !c.isCA) problems.push(`${c.subject} is not allowed to sign other certificates.`);
        if (revoked.includes(c.serial)) problems.push(`${c.subject} (serial ${c.serial}) was revoked.`);
    });
    if (!leaf.isCA && leaf.notAfter - leaf.notBefore > MAX_LEAF_DAYS) problems.push(`The leaf is valid for ${leaf.notAfter - leaf.notBefore} days. Browsers accept at most ${MAX_LEAF_DAYS}.`);
    for (let i = 0; i < chain.length - 1; i++) {
        if (chain[i].issuer !== chain[i + 1].subject) problems.push(`${chain[i].subject} says it was issued by ${chain[i].issuer}, but the next certificate is ${chain[i + 1].subject}.`);
        else if (!signedBy(chain[i], chain[i + 1])) problems.push(`The signature on ${chain[i].subject} does not verify with the key of ${chain[i + 1].subject}.`);
    }
    const top = chain[chain.length - 1];
    const anchor = trust.find((t) => t.publicKey === top.publicKey && t.name === top.subject);
    if (!anchor) {
        const byIssuer = trust.find((t) => t.name === top.issuer);
        if (byIssuer && signedBy(top, { ...top, publicKey: byIssuer.publicKey })) {
            /* the chain stops one step before a trusted root, that is fine */
        } else problems.push(`${top.subject} is not in the trust store, and no trusted root signed it.`);
    } else if (!signedBy(top, top)) problems.push(`The root ${top.subject} is not correctly self-signed.`);
    return problems;
}

/** Four chains a server might send for shop.example. Exactly one is fine. */
export function scenarios(): { name: string; chain: Cert[]; note: string }[] {
    const good = makeLeaf({ san: ["shop.example", "www.shop.example"], notBefore: 900, notAfter: 1200 });
    const wrongName = makeLeaf({ san: ["shop.example.evil.test"], notBefore: 900, notAfter: 1200 });
    const expired = makeLeaf({ san: ["shop.example"], notBefore: 300, notAfter: 600 });
    const fakeRoot = issue({ serial: 1, subject: "Toy Root CA", issuer: "Toy Root CA", san: [], notBefore: 0, notAfter: 5000, isCA: true }, "Evil Root", "Evil Root");
    const fakeInter = issue({ serial: 10, subject: "Toy Issuing CA", issuer: "Toy Root CA", san: [], notBefore: 0, notAfter: 3000, isCA: true }, "Toy Issuing CA", "Evil Root");
    const forged = makeLeaf({ san: ["shop.example"], notBefore: 900, notAfter: 1200 });
    return [
        { name: "A", chain: [wrongName, INTERMEDIATE, ROOT], note: "The leaf is for another name." },
        { name: "B", chain: [forged, fakeInter, fakeRoot], note: "A root with the right name but a different key." },
        { name: "C", chain: [expired, INTERMEDIATE, ROOT], note: "The leaf ran out of time." },
        { name: "D", chain: [good, INTERMEDIATE, ROOT], note: "Name, dates, signatures and root all look right." },
    ];
}
