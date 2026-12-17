// A TLS 1.3 handshake you can step through. Real message layouts for ClientHello and ServerHello, real X25519,
// real HKDF key schedule, real AES-128-GCM record protection, real ECDSA CertificateVerify and Finished.
// The certificate is the toy format from certs.ts (not X.509). Fixed demo keys, so the output is repeatable.
// Checked against: RFC 8446 https://www.rfc-editor.org/rfc/rfc8446 and RFC 8448 https://www.rfc-editor.org/rfc/rfc8448
// EDUCATION ONLY. In real software use a vetted TLS library.

import { gcmDecrypt, gcmEncrypt } from "./aes";
import { bigFromBytes, bytesFromBig, concat, equalBytes, fromHex, hex, utf8 } from "./bytes";
import { INTERMEDIATE, ROOT, makeLeaf, signedBy, toyPrivateKey, type Cert } from "./certs";
import { P256, ecdsaSign, ecdsaVerify, publicKey, sigFromRaw, sigToRaw } from "./ec";
import { x25519, x25519Public } from "./ec";
import { expandLabel, finishedData, keySchedule, trafficKeys, type TrafficKeys } from "./hkdf";
import { sha256 } from "./sha256";

export const u16 = (n: number) => new Uint8Array([n >> 8, n & 255]);
export const u24 = (n: number) => new Uint8Array([n >> 16, (n >> 8) & 255, n & 255]);
const vec8 = (b: Uint8Array) => concat(new Uint8Array([b.length]), b);
const vec16 = (b: Uint8Array) => concat(u16(b.length), b);
const vec24 = (b: Uint8Array) => concat(u24(b.length), b);
const ext = (type: number, body: Uint8Array) => concat(u16(type), vec16(body));
export const handshakeMessage = (type: number, body: Uint8Array) => concat(new Uint8Array([type]), vec24(body));

export const DOWNGRADE_TLS12 = fromHex("444f574e47524401"); // "DOWNGRD" 01, RFC 8446 section 4.1.3
export const DOWNGRADE_TLS11 = fromHex("444f574e47524400");

export const EXTENSIONS = {
    server_name: 0,
    supported_groups: 10,
    signature_algorithms: 13,
    supported_versions: 43,
    key_share: 51,
    psk_key_exchange_modes: 45,
    early_data: 42,
} as const;
export type ExtName = keyof typeof EXTENSIONS;
/** What a TLS 1.3 client must send to a server that does a plain 1-RTT handshake with a certificate. */
export const REQUIRED_EXTENSIONS: ExtName[] = ["server_name", "supported_versions", "key_share", "signature_algorithms", "supported_groups"];

export function clientHello(host: string, clientPub: Uint8Array, exts: readonly ExtName[] = REQUIRED_EXTENSIONS) {
    const random = sha256(utf8("demo client random"));
    const body: Record<ExtName, Uint8Array> = {
        server_name: ext(0, vec16(concat(new Uint8Array([0]), vec16(utf8(host))))),
        supported_groups: ext(10, vec16(u16(0x001d))),
        signature_algorithms: ext(13, vec16(u16(0x0403))),
        supported_versions: ext(43, vec8(u16(0x0304))),
        key_share: ext(51, vec16(concat(u16(0x001d), vec16(clientPub)))),
        psk_key_exchange_modes: ext(45, vec8(new Uint8Array([1]))),
        early_data: ext(42, new Uint8Array(0)),
    };
    const extensions = concat(...exts.map((e) => body[e]));
    return handshakeMessage(1, concat(u16(0x0303), random, vec8(new Uint8Array(0)), vec16(u16(0x1301)), vec8(new Uint8Array([0])), vec16(extensions)));
}

export function serverHello(serverPub: Uint8Array, random = sha256(utf8("demo server random"))) {
    const extensions = concat(ext(51, concat(u16(0x001d), vec16(serverPub))), ext(43, u16(0x0304)));
    return handshakeMessage(2, concat(u16(0x0303), random, vec8(new Uint8Array(0)), u16(0x1301), new Uint8Array([0]), vec16(extensions)));
}

const derSig = (r: bigint, s: bigint) => {
    const int = (n: bigint) => {
        let b = bytesFromBig(n, 32);
        while (b.length > 1 && b[0] === 0 && b[1] < 128) b = b.slice(1);
        if (b[0] >= 128) b = concat(new Uint8Array([0]), b);
        return concat(new Uint8Array([2, b.length]), b);
    };
    const body = concat(int(r), int(s));
    return concat(new Uint8Array([0x30, body.length]), body);
};

export const certBytes = (c: Cert) => utf8(JSON.stringify(c));
export const certFromBytes = (b: Uint8Array): Cert | null => {
    try {
        return JSON.parse(new TextDecoder().decode(b)) as Cert;
    } catch {
        return null;
    }
};

export const CV_CONTEXT = (transcriptHash: Uint8Array) => concat(new Uint8Array(64).fill(0x20), utf8("TLS 1.3, server CertificateVerify"), new Uint8Array([0]), transcriptHash);

/** Nonce for record number `seq`: the static IV XOR the sequence number (RFC 8446 section 5.3). */
export function recordNonce(iv: Uint8Array, seq: number): Uint8Array {
    const n = Uint8Array.from(iv);
    for (let i = 0; i < 4; i++) n[11 - i] ^= (seq >>> (8 * i)) & 255;
    return n;
}

/** Protect one handshake or application record. Inner type goes after the data. */
export function protect(keys: TrafficKeys, seq: number, innerType: number, data: Uint8Array): Uint8Array {
    const inner = concat(data, new Uint8Array([innerType]));
    const header = concat(new Uint8Array([0x17, 3, 3]), u16(inner.length + 16));
    const { ciphertext, tag } = gcmEncrypt(keys.key, recordNonce(keys.iv, seq), inner, header);
    return concat(header, ciphertext, tag);
}

export function unprotect(keys: TrafficKeys, seq: number, record: Uint8Array): { type: number; data: Uint8Array } | null {
    const header = record.slice(0, 5);
    const body = record.slice(5);
    const plain = gcmDecrypt(keys.key, recordNonce(keys.iv, seq), body.slice(0, -16), body.slice(-16), header);
    if (!plain) return null;
    let end = plain.length;
    while (end > 0 && plain[end - 1] === 0) end--;
    return { type: plain[end - 1], data: plain.slice(0, end - 1) };
}

export type Step = {
    id: string;
    from: "client" | "server";
    name: string;
    secure: boolean; // is it inside an encrypted record
    what: string;
    bytes: Uint8Array; // what goes on the wire
    plain?: Uint8Array;
    secrets?: [string, string][];
    fields?: [string, string][];
};

export const DEMO_CLIENT_KEY = fromHex("49af42ba7f7994852d713ef2784bcbcaa7911de26adc5642cb634540e7ea5005"); // RFC 8448 simple trace
export const DEMO_SERVER_KEY = fromHex("b1580eeadf6dd589b8ef4f2d5652578cc810e9980191ec8d058308cea216a21e");

export type HandshakeOptions = { host?: string; leaf?: Cert; leafKeyName?: string; attacker?: boolean };

/** Run the whole handshake and the first application record. */
export function handshake(opts: HandshakeOptions = {}) {
    const host = opts.host ?? "shop.example";
    const leaf = opts.leaf ?? makeLeaf({ san: [host], notBefore: 900, notAfter: 1200 });
    const chain = [leaf, INTERMEDIATE, ROOT];
    const signKey = toyPrivateKey(opts.leafKeyName ?? "leaf key");
    const cPub = x25519Public(DEMO_CLIENT_KEY);
    const sPub = x25519Public(DEMO_SERVER_KEY);
    const steps: Step[] = [];

    const ch = clientHello(host, cPub);
    const sh = serverHello(sPub);
    const shared = x25519(DEMO_CLIENT_KEY, sPub);
    const helloHash = sha256(concat(ch, sh));
    const ks = keySchedule(shared, helloHash);
    steps.push({ id: "ClientHello", from: "client", name: "ClientHello", secure: false, what: "I speak TLS 1.3. Here is my X25519 public key (key_share) and the name I want (server_name).", bytes: concat(new Uint8Array([0x16, 3, 1]), vec16(ch)), plain: ch, fields: [["supported_versions", "TLS 1.3 (0x0304)"], ["cipher suite", "TLS_AES_128_GCM_SHA256 (0x1301)"], ["key_share (x25519)", hex(cPub)], ["server_name", host]] });
    steps.push({ id: "ServerHello", from: "server", name: "ServerHello", secure: false, what: "Agreed. Here is my X25519 public key. Both sides now compute the same shared secret.", bytes: concat(new Uint8Array([0x16, 3, 3]), vec16(sh)), plain: sh, fields: [["key_share (x25519)", hex(sPub)]], secrets: [["ECDHE shared secret", hex(shared)], ["handshake_secret", hex(ks.handshake)], ["client_handshake_traffic_secret", hex(ks.clientHs)], ["server_handshake_traffic_secret", hex(ks.serverHs)]] });

    let seq = 0;
    let transcript = concat(ch, sh);
    const serverSend = (id: string, name: string, what: string, msg: Uint8Array, fields?: [string, string][]) => {
        const record = protect(ks.serverHsKeys, seq++, 0x16, msg);
        steps.push({ id, from: "server", name, secure: true, what, bytes: record, plain: msg, fields });
        transcript = concat(transcript, msg);
    };
    serverSend("EncryptedExtensions", "EncryptedExtensions", "More settings, now encrypted. An eavesdropper sees only random-looking bytes from here on.", handshakeMessage(8, vec16(new Uint8Array(0))));
    const certMsg = handshakeMessage(11, concat(new Uint8Array([0]), vec24(concat(...chain.map((c) => concat(vec24(certBytes(c)), vec16(new Uint8Array(0))))))));
    serverSend("Certificate", "Certificate", "My certificate chain: leaf, intermediate, root. (Toy format here, X.509 in real life.)", certMsg, chain.map((c) => [c.subject, `issuer ${c.issuer}, days ${c.notBefore}-${c.notAfter}`]));
    const cvHash = sha256(transcript);
    const sig = ecdsaSign(P256, signKey, sha256(CV_CONTEXT(cvHash)));
    const cvMsg = handshakeMessage(15, concat(u16(0x0403), vec16(derSig(sig.r, sig.s))));
    serverSend("CertificateVerify", "CertificateVerify", "A signature over everything so far. Only the owner of the certificate's private key can make it.", cvMsg, [["signature scheme", "ecdsa_secp256r1_sha256 (0x0403)"], ["signed data", "64 spaces + context string + transcript hash"], ["transcript hash", hex(cvHash)]]);
    const fHash = sha256(transcript);
    const serverVerify = finishedData(ks.serverHs, fHash);
    serverSend("Finished", "Finished", "A MAC over the whole transcript with a key only we two know. It proves nobody changed the handshake.", handshakeMessage(20, serverVerify), [["verify_data", hex(serverVerify)]]);
    const afterServerFinished = sha256(transcript);
    const full = keySchedule(shared, helloHash, afterServerFinished);
    if (!("clientAppKeys" in full)) throw new Error("unreachable");
    const clientVerify = finishedData(ks.clientHs, afterServerFinished);
    const cfin = protect(ks.clientHsKeys, 0, 0x16, handshakeMessage(20, clientVerify));
    steps.push({ id: "ClientFinished", from: "client", name: "Finished", secure: true, what: "The client proves it saw the same handshake. From now on both sides use fresh application keys.", bytes: cfin, plain: handshakeMessage(20, clientVerify), fields: [["verify_data", hex(clientVerify)]], secrets: [["client_application_traffic_secret", hex(full.clientApp)], ["server_application_traffic_secret", hex(full.serverApp)]] });
    const req = utf8("GET / HTTP/1.1\r\nHost: " + host + "\r\n\r\n");
    steps.push({ id: "Application", from: "client", name: "Application data", secure: true, what: "Your first HTTP request, encrypted with the application key. One round trip after the first message.", bytes: protect(full.clientAppKeys, 0, 0x17, req), plain: req });

    return { steps, chain, shared, ks: full, helloHash, transcript, serverVerify, clientVerify, leaf, ch, sh, sPub, cPub };
}

export type ClientResult = { ok: boolean; failedAt?: string; reason?: string };

/** What a client does with the server's flight. It never trusts the server before CertificateVerify and Finished check out. */
export function clientChecks(h: ReturnType<typeof handshake>, host: string, trustOk: (chain: Cert[]) => string[]): ClientResult {
    const keys = h.ks.serverHsKeys;
    let transcript = concat(h.ch, h.sh);
    let seq = 0;
    for (const st of h.steps.filter((s) => s.from === "server" && s.secure)) {
        const rec = unprotect(keys, seq++, st.bytes);
        if (!rec) return { ok: false, failedAt: st.name, reason: "The record did not decrypt." };
        if (st.id === "Certificate") {
            const problems = trustOk(h.chain);
            if (problems.length) return { ok: false, failedAt: "Certificate", reason: problems[0] };
        }
        if (st.id === "CertificateVerify") {
            const leafKey = h.chain[0].publicKey;
            const x = bigFromBytes(fromHex(leafKey).slice(1, 33));
            const y = bigFromBytes(fromHex(leafKey).slice(33));
            const der = rec.data.slice(8);
            const r = bigFromBytes(der.slice(4, 4 + der[3]));
            const sOff = 4 + der[3];
            const s = bigFromBytes(der.slice(sOff + 2, sOff + 2 + der[sOff + 1]));
            if (!ecdsaVerify(P256, { x, y }, sha256(CV_CONTEXT(sha256(transcript))), { r, s })) return { ok: false, failedAt: "CertificateVerify", reason: "The signature does not match the certificate's public key. The server does not own this certificate." };
        }
        if (st.id === "Finished") {
            const want = finishedData(h.ks.serverHs, sha256(transcript));
            if (!equalBytes(rec.data.slice(4), want)) return { ok: false, failedAt: "Finished", reason: "The Finished MAC is wrong. Someone changed the handshake." };
        }
        transcript = concat(transcript, rec.data);
    }
    void host;
    return { ok: true };
}

/** Does this ServerHello.random carry the downgrade marker? */
export function downgradeDetected(serverRandom: Uint8Array, clientOffered13: boolean): boolean {
    const tail = serverRandom.slice(24);
    return clientOffered13 && (equalBytes(tail, DOWNGRADE_TLS12) || equalBytes(tail, DOWNGRADE_TLS11));
}

export { expandLabel, publicKey, sigFromRaw, sigToRaw, signedBy, trafficKeys };
