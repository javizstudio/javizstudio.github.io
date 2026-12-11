// HKDF (RFC 5869) and the TLS 1.3 key schedule helpers (RFC 8446, section 7.1).
// Checked against: RFC 5869 https://www.rfc-editor.org/rfc/rfc5869 (appendix A.1 to A.3)
//   RFC 8446 https://www.rfc-editor.org/rfc/rfc8446 and the example traces in RFC 8448 https://www.rfc-editor.org/rfc/rfc8448
// EDUCATION ONLY. In real software use a vetted TLS library.

import { concat, utf8 } from "./bytes";
import { hmacSha256, sha256 } from "./sha256";

export const hkdfExtract = (salt: Uint8Array, ikm: Uint8Array): Uint8Array => hmacSha256(salt.length ? salt : new Uint8Array(32), ikm);

export function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Uint8Array {
    if (length > 255 * 32) throw new Error("HKDF-Expand: too long");
    let t: Uint8Array = new Uint8Array(0);
    const out: Uint8Array[] = [];
    for (let i = 1; out.length * 32 < length; i++) {
        t = hmacSha256(prk, concat(t, info, new Uint8Array([i])));
        out.push(t);
    }
    return concat(...out).slice(0, length);
}

/** HKDF-Expand-Label(secret, label, context, length) from RFC 8446, section 7.1. */
export function expandLabel(secret: Uint8Array, label: string, context: Uint8Array, length: number): Uint8Array {
    const full = utf8("tls13 " + label);
    const info = concat(new Uint8Array([length >> 8, length & 255, full.length]), full, new Uint8Array([context.length]), context);
    return hkdfExpand(secret, info, length);
}

export const EMPTY_HASH = sha256(new Uint8Array(0));
export const deriveSecret = (secret: Uint8Array, label: string, transcriptHash: Uint8Array): Uint8Array => expandLabel(secret, label, transcriptHash, 32);

export type TrafficKeys = { secret: Uint8Array; key: Uint8Array; iv: Uint8Array };
export function trafficKeys(secret: Uint8Array): TrafficKeys {
    return { secret, key: expandLabel(secret, "key", new Uint8Array(0), 16), iv: expandLabel(secret, "iv", new Uint8Array(0), 12) };
}

/** The full TLS 1.3 key schedule for a handshake without PSK. */
export function keySchedule(ecdheSecret: Uint8Array, helloHash: Uint8Array, serverFinishedHash?: Uint8Array) {
    const zeros = new Uint8Array(32);
    const early = hkdfExtract(zeros, zeros);
    const derivedEarly = deriveSecret(early, "derived", EMPTY_HASH);
    const handshake = hkdfExtract(derivedEarly, ecdheSecret);
    const clientHs = deriveSecret(handshake, "c hs traffic", helloHash);
    const serverHs = deriveSecret(handshake, "s hs traffic", helloHash);
    const derivedHs = deriveSecret(handshake, "derived", EMPTY_HASH);
    const master = hkdfExtract(derivedHs, zeros);
    const out = { early, derivedEarly, handshake, clientHs, serverHs, derivedHs, master, clientHsKeys: trafficKeys(clientHs), serverHsKeys: trafficKeys(serverHs) };
    if (!serverFinishedHash) return out;
    const clientApp = deriveSecret(master, "c ap traffic", serverFinishedHash);
    const serverApp = deriveSecret(master, "s ap traffic", serverFinishedHash);
    return { ...out, clientApp, serverApp, clientAppKeys: trafficKeys(clientApp), serverAppKeys: trafficKeys(serverApp) };
}

/** verify_data of a Finished message: HMAC(finished_key, transcript hash). */
export const finishedData = (baseKey: Uint8Array, transcriptHash: Uint8Array): Uint8Array => hmacSha256(expandLabel(baseKey, "finished", new Uint8Array(0), 32), transcriptHash);
