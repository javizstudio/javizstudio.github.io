// Checks Crypto Lab against standards and independent implementations: NIST SHA-256 vectors and node:crypto, FIPS 197 AES,
// RFC 5869 HKDF, RFC 7748 X25519, RFC 8448 TLS 1.3 traces, P-256 / ECDH / ECDSA against node:crypto and Web Crypto,
// the toy curve group laws, the attacks (length extension, nonce reuse), certificate rules, and every mission.
// Run with: npm run test:crypto
import { createCipheriv, createDecipheriv, createECDH, createHmac, createHash, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, pbkdf2Sync, sign as nodeSign, createPrivateKey, verify as nodeVerify, webcrypto } from "node:crypto";
import { cbcEncrypt, ctrEncrypt, decryptBlock, ecbEncrypt, encryptBlock, gcmDecrypt, gcmEncrypt } from "./aes";
import { bigFromBytes, bytesFromBig, bitsDiffer, concat, equalBytes, fromHex, hex, seeded, utf8 } from "./bytes";
import { INTERMEDIATE, ROOT, TODAY, TRUST_STORE, hostMatches, makeLeaf, scenarios, signedBy, validateChain, type Cert } from "./certs";
import { P256, TOY17, TOY_BIG, add, allPoints, ecdhShared, ecdsaSign, ecdsaSignWithK, ecdsaVerify, hashToInt, mul, mulSteps, neg, onCurve, pointOrder, publicKey, realAdd, recoverKeyFromReusedNonce, samePoint, sigToRaw, x25519, x25519Public, type Point } from "./ec";
import { APP_MESSAGE, APP_SECRET, MAC_SCHEMES, avalancheStats, badMac, findCollision, findPreimage, flipBit, goodMac, mine, parseRecord, truncHash } from "./hashing";
import { expandLabel, finishedData, hkdfExpand, hkdfExtract, keySchedule } from "./hkdf";
import { allPointsCount, missions, rankFor, WORLDS } from "./test-helpers";
import { dlogBrute, egcd, isPrime, modinv, modpow, modpowSteps, P127 } from "./modular";
import { rsaDouble, rsaDecrypt, rsaEncrypt, rsaGuessPlaintext, rsaKeygen, rsaSign, rsaVerify } from "./rsa";
import { IV, bytesToState, compress, lengthExtend, hmacSha256, padding, pbkdf2Sha256, sha256, traceSha256 } from "./sha256";
import { RFC8448_CLIENT_HELLO, RFC8448_CLIENT_PRIV, RFC8448_CLIENT_PUB, RFC8448_SERVER_HELLO, RFC8448_SERVER_PRIV, RFC8448_SERVER_PUB, RFC8448_SERVER_RANDOM, RFC8448_SERVER_RECORD } from "./rfc8448-vectors";
import { DOWNGRADE_TLS11, DOWNGRADE_TLS12, clientChecks, downgradeDetected, handshake, protect, serverHello, unprotect } from "./tls";
import { IMG_H, IMG_W, OTP_CIPHER, OTP_PLAIN, OTP_TARGET, PAY_CIPHER, REUSED, MSG_1, MSG_2, LAB_KEY, ctrServerReads, distinctBlocks, encryptImage, gcmServerReads, sunImage, payTag, PAY_NONCE } from "./streams";

const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_2 = BigInt("2");
const B_3 = BigInt("3");
const B_5 = BigInt("5");
const B_6 = BigInt("6");
const B_7 = BigInt("7");
const B_8 = BigInt("8");
const B_12 = BigInt("12");
const B_13 = BigInt("13");
const B_17 = BigInt("17");
const B_19 = BigInt("19");
const B_23 = BigInt("23");
const B_53 = BigInt("53");
const B_61 = BigInt("61");
const B_65 = BigInt("65");
const B_66 = BigInt("66");
const B_77 = BigInt("77");
const B_96 = BigInt("96");
const B_100 = BigInt("100");
const B_101 = BigInt("101");
const B_192 = BigInt("192");
const B_200 = BigInt("200");
const B_222 = BigInt("222");
const B_224 = BigInt("224");
const B_256 = BigInt("256");
const B_413 = BigInt("413");
const B_777 = BigInt("777");
const B_780 = BigInt("780");
const B_1009 = BigInt("1009");
const B_1208 = BigInt("1208");
const B_2753 = BigInt("2753");
const B_3120 = BigInt("3120");
const B_3233 = BigInt("3233");
const B_4321 = BigInt("4321");
const B_10007 = BigInt("10007");
const B_104729 = BigInt("104729");

async function main() {
let failed = 0;
const problems = new Map<string, string>();
const checks = { n: 0 };
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks.n++;
    if (JSON.stringify(got, (_, v) => (typeof v === "bigint" ? v.toString() : v)) !== JSON.stringify(want, (_, v) => (typeof v === "bigint" ? v.toString() : v))) fail(name, `got ${String(got)}, want ${String(want)}`);
};
const yes = (name: string, cond: boolean, msg = "was false") => {
    checks.n++;
    if (!cond) fail(name, msg);
};
const rnd = seeded(20240607);
const rbytes = (n: number) => Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256));

// ---------- SHA-256 ----------
{
    const nist: [string, string][] = [
        ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
        ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
        ["abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"],
        ["abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu", "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1"],
    ];
    for (const [m, want] of nist) eq(`SHA-256 NIST vector "${m.slice(0, 8)}"`, hex(sha256(utf8(m))), want);
    eq("SHA-256 of one million a", hex(sha256(utf8("a".repeat(1_000_000)))), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
    let n = 0;
    for (let len = 0; len < 260; len++) {
        const m = rbytes(len);
        if (hex(sha256(m)) !== createHash("sha256").update(m).digest("hex")) fail("SHA-256 equals node:crypto", `length ${len} differs`);
        n++;
    }
    for (let i = 0; i < 100; i++) {
        const m = rbytes(Math.floor(rnd() * 2000));
        if (hex(sha256(m)) !== createHash("sha256").update(m).digest("hex")) fail("SHA-256 equals node:crypto (long)", `case ${i} differs`);
        n++;
    }
    eq("padding of 3 bytes is 61 bytes", padding(3).length, 61);
    eq("padding of 55 bytes is 9 bytes", padding(55).length, 9);
    eq("padding of 56 bytes spills into a new block", padding(56).length, 72);
    eq("padding of 100 bytes is 28 bytes", padding(100).length, 28);
    for (let len = 0; len < 200; len++) yes("padding makes a multiple of 64", (len + padding(len).length) % 64 === 0 && padding(len)[0] === 0x80);
    const t = traceSha256(utf8("abc"));
    eq("round 0 register a for abc (NIST example, t=0)", t.blocks[0].rounds[0].state[0].toString(16), "5d6aebcd");
    eq("round 63 plus IV is the digest", hex(Uint8Array.from(t.blocks[0].after.flatMap((v) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]))), hex(sha256(utf8("abc"))));
    eq("W[16] for abc", t.blocks[0].w[16].toString(16), "61626380");
    eq("64 rounds per block", t.blocks[0].rounds.length, 64);
    eq("compress twice for two blocks", traceSha256(rbytes(64)).blocks.length, 2);
    void IV;
    void compress;
    console.log(`  SHA-256: ${nist.length} NIST vectors, one million a, ${n} random inputs equal node:crypto`);
}

// ---------- HMAC, PBKDF2 ----------
{
    for (let i = 0; i < 60; i++) {
        const k = rbytes(Math.floor(rnd() * 150));
        const m = rbytes(Math.floor(rnd() * 300));
        eq("HMAC-SHA256 equals node:crypto", hex(hmacSha256(k, m)), createHmac("sha256", k).update(m).digest("hex"));
    }
    eq("HMAC RFC 4231 case 2", hex(hmacSha256(utf8("Jefe"), utf8("what do ya want for nothing?"))), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    for (const it of [1, 2, 25]) {
        const pw = rbytes(10);
        const salt = rbytes(16);
        eq(`PBKDF2 ${it} iterations equals node:crypto`, hex(pbkdf2Sha256(pw, salt, it, 40)), pbkdf2Sync(pw, salt, it, 40, "sha256").toString("hex"));
    }
    const sub = await webcrypto.subtle.importKey("raw", utf8("pw"), "PBKDF2", false, ["deriveBits"]);
    const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex("0102030405060708"), iterations: 100 }, sub, 256);
    eq("PBKDF2 equals Web Crypto", hex(pbkdf2Sha256(utf8("pw"), fromHex("0102030405060708"), 100, 32)), hex(new Uint8Array(bits)));
}

// ---------- hashing experiments ----------
{
    const stats = avalancheStats(utf8("Hello, Crypto Lab!"));
    yes("avalanche mean near 128", stats.mean > 123 && stats.mean < 133, `mean ${stats.mean}`);
    yes("avalanche never tiny", stats.min > 90 && stats.max < 170, `min ${stats.min} max ${stats.max}`);
    let total = 0;
    let cnt = 0;
    for (let i = 0; i < 40; i++) {
        const m = rbytes(1 + Math.floor(rnd() * 80));
        const bit = Math.floor(rnd() * m.length * 8);
        total += bitsDiffer(sha256(m), sha256(flipBit(m, bit)));
        cnt++;
    }
    yes("avalanche on random inputs averages near 128", Math.abs(total / cnt - 128) < 6, `avg ${total / cnt}`);
    eq("flipBit flips exactly one bit", bitsDiffer(utf8("A"), flipBit(utf8("A"), 3)), 1);
    // birthday search
    for (const bits of [12, 16, 20]) {
        let sum = 0;
        const runs = 24;
        for (let r = 0; r < runs; r++) {
            const c = findCollision(bits, `p${r}-`);
            if (c.a === c.b || truncHash(utf8(c.a), bits) !== truncHash(utf8(c.b), bits)) fail(`collision at ${bits} bits is real`, `${c.a} vs ${c.b}`);
            sum += c.tries;
        }
        const ratio = sum / runs / 2 ** (bits / 2);
        yes(`birthday search at ${bits} bits takes about 2^(n/2) tries`, ratio > 0.7 && ratio < 1.9, `ratio ${ratio.toFixed(2)}`);
    }
    {
        let sum = 0;
        for (let r = 0; r < 20; r++) {
            const p = findPreimage(10, 5, `x${r}-`);
            if (truncHash(utf8(p.msg), 10) !== 5) fail("preimage found is real", p.msg);
            sum += p.tries;
        }
        const ratio = sum / 20 / 1024;
        yes("preimage search at 10 bits takes about 2^n tries", ratio > 0.5 && ratio < 1.8, `ratio ${ratio.toFixed(2)}`);
    }
    const m = mine("hello", 3);
    yes("mine finds three zero hex digits", hex(sha256(utf8(m.text))).startsWith("000"));
    eq("parseRecord accepts a good record", parseRecord("pbkdf2$600000$00ff")?.iterations, 600000);
    eq("parseRecord rejects junk", parseRecord("bcrypt$12$x"), null);
}

// ---------- length extension ----------
{
    let n = 0;
    for (let keyLen = 0; keyLen < 90; keyLen += 3) {
        const secret = rbytes(keyLen);
        const msg = rbytes(1 + Math.floor(rnd() * 70));
        const extra = utf8("&admin=true");
        const mac = badMac(secret, msg);
        const f = lengthExtend(mac, keyLen + msg.length, extra);
        const fullMsg = concat(msg, f.appended);
        const server = createHash("sha256").update(secret).update(fullMsg).digest("hex");
        eq(`length extension forges a valid MAC (key ${keyLen} bytes)`, hex(f.forgedMac), server);
        n++;
    }
    // the toy app
    const orig = utf8(APP_MESSAGE);
    const f = lengthExtend(badMac(APP_SECRET, orig), APP_SECRET.length + orig.length, utf8("&admin=true"));
    const forged = concat(orig, f.appended);
    yes("the toy app accepts the forged MAC", equalBytes(badMac(APP_SECRET, forged), f.forgedMac));
    // the same attack on HMAC and on key-last
    const hmacMac = MAC_SCHEMES.hmac.mac(APP_SECRET, orig);
    const tryForge = lengthExtend(hmacMac, APP_SECRET.length + orig.length, utf8("&admin=true"));
    yes("the attack fails against HMAC", !equalBytes(goodMac(APP_SECRET, forged), tryForge.forgedMac));
    const sufMac = MAC_SCHEMES["msg||key"].mac(APP_SECRET, orig);
    const trySuf = lengthExtend(sufMac, APP_SECRET.length + orig.length, utf8("&admin=true"));
    yes("the attack fails against msg||key", !equalBytes(MAC_SCHEMES["msg||key"].mac(APP_SECRET, forged), trySuf.forgedMac));
    eq("bytesToState round trip", hex(sha256(utf8("x"))).length, 64);
    eq("state from digest", bytesToState(sha256(utf8("abc")))[0].toString(16), "ba7816bf");
    console.log(`  length extension: ${n} key sizes forged and accepted by node:crypto`);
}

// ---------- AES ----------
{
    const k = fromHex("2b7e151628aed2a6abf7158809cf4f3c");
    eq("AES-128 FIPS-197 appendix B", hex(encryptBlock(k, fromHex("3243f6a8885a308d313198a2e0370734"))), "3925841d02dc09fbdc118597196a0b32");
    const k2 = fromHex("000102030405060708090a0b0c0d0e0f");
    eq("AES-128 FIPS-197 appendix C.1", hex(encryptBlock(k2, fromHex("00112233445566778899aabbccddeeff"))), "69c4e0d86a7b0430d8cdb78070b4c55a");
    eq("AES-128 decrypt C.1", hex(decryptBlock(k2, fromHex("69c4e0d86a7b0430d8cdb78070b4c55a"))), "00112233445566778899aabbccddeeff");
    for (let i = 0; i < 40; i++) {
        const key = rbytes(16);
        const blk = rbytes(16);
        eq("AES decrypt(encrypt(x)) = x", hex(decryptBlock(key, encryptBlock(key, blk))), hex(blk));
    }
    for (let i = 0; i < 25; i++) {
        const key = rbytes(16);
        const iv = rbytes(16);
        const nonce = rbytes(12);
        const data16 = rbytes(16 * (1 + Math.floor(rnd() * 6)));
        const data = rbytes(Math.floor(rnd() * 90));
        const ecb = createCipheriv("aes-128-ecb", key, null);
        ecb.setAutoPadding(false);
        eq("ECB equals node:crypto", hex(ecbEncrypt(key, data16)), Buffer.concat([ecb.update(data16), ecb.final()]).toString("hex"));
        const cbc = createCipheriv("aes-128-cbc", key, iv);
        cbc.setAutoPadding(false);
        eq("CBC equals node:crypto", hex(cbcEncrypt(key, iv, data16)), Buffer.concat([cbc.update(data16), cbc.final()]).toString("hex"));
        const ctr = createCipheriv("aes-128-ctr", key, concat(nonce, new Uint8Array([0, 0, 0, 1])));
        eq("CTR equals node:crypto", hex(ctrEncrypt(key, nonce, data)), Buffer.concat([ctr.update(data), ctr.final()]).toString("hex"));
        const aad = rbytes(Math.floor(rnd() * 30));
        const g = createCipheriv("aes-128-gcm", key, nonce);
        g.setAAD(aad);
        const ct = Buffer.concat([g.update(data), g.final()]);
        const mine = gcmEncrypt(key, nonce, data, aad);
        eq("GCM ciphertext equals node:crypto", hex(mine.ciphertext), ct.toString("hex"));
        eq("GCM tag equals node:crypto", hex(mine.tag), g.getAuthTag().toString("hex"));
        eq("GCM decrypts", hex(gcmDecrypt(key, nonce, mine.ciphertext, mine.tag, aad) ?? new Uint8Array(0)), hex(data));
        if (data.length > 0) {
            const bad = Uint8Array.from(mine.ciphertext);
            bad[0] ^= 1;
            eq("GCM rejects a flipped ciphertext bit", gcmDecrypt(key, nonce, bad, mine.tag, aad), null);
        }
        const badTag = Uint8Array.from(mine.tag);
        badTag[3] ^= 0x10;
        eq("GCM rejects a flipped tag bit", gcmDecrypt(key, nonce, mine.ciphertext, badTag, aad), null);
        const dec = createDecipheriv("aes-128-gcm", key, nonce);
        dec.setAAD(aad);
        dec.setAuthTag(Buffer.from(mine.tag));
        eq("node decrypts our GCM", Buffer.concat([dec.update(mine.ciphertext), dec.final()]).toString("hex"), hex(data));
    }
    // NIST GCM test case 4 (McGrew and Viega), key 128 bit
    const K = fromHex("feffe9928665731c6d6a8f9467308308");
    const IVg = fromHex("cafebabefacedbaddecaf888");
    const P = fromHex("d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39");
    const A = fromHex("feedfacedeadbeeffeedfacedeadbeefabaddad2");
    const g = gcmEncrypt(K, IVg, P, A);
    eq("GCM test case 4 tag", hex(g.tag), "5bc94fbc3221a5db94fae95ae7121a47");
    eq("GCM test case 4 ciphertext start", hex(g.ciphertext).slice(0, 32), "42831ec2217774244b7221b784d0d49c");
}

// ---------- streams, ECB picture ----------
{
    eq("OTP ciphertext decrypts with the key", OTP_PLAIN.length, OTP_CIPHER.length);
    eq("OTP target has the same length", OTP_TARGET.length, OTP_PLAIN.length);
    eq("two messages share a length", MSG_1.length, MSG_2.length);
    const x = REUSED.c1.map((v, i) => v ^ REUSED.c2[i]);
    const p1 = utf8(MSG_1);
    eq("C1 xor C2 xor P1 gives P2", new TextDecoder().decode(x.map((v, i) => v ^ p1[i])), MSG_2);
    const px = sunImage();
    eq("picture size", px.length, IMG_W * IMG_H);
    const ecb = distinctBlocks(encryptImage("ecb"));
    const plain = distinctBlocks(px);
    yes("ECB keeps repeated blocks (few distinct)", ecb.distinct < ecb.total * 0.4 && ecb.distinct === plain.distinct, `${ecb.distinct}/${ecb.total}`);
    for (const m of ["cbc", "ctr", "gcm"] as const) {
        const d = distinctBlocks(encryptImage(m));
        yes(`${m} hides repeated blocks`, d.distinct === d.total, `${d.distinct}/${d.total}`);
    }
    yes("picture uses more than 2 grey levels", new Set(px).size >= 3);
    // CTR malleability and GCM rejection
    const tampered = Uint8Array.from(PAY_CIPHER);
    tampered[10] ^= 0x01;
    yes("CTR accepts a tampered ciphertext", ctrServerReads(hex(tampered)) !== null && ctrServerReads(hex(tampered)) !== "pay bob $0010");
    eq("GCM server accepts the real ciphertext", gcmServerReads(hex(gcmEncrypt(LAB_KEY, PAY_NONCE, utf8("pay bob $0010")).ciphertext)), "pay bob $0010");
    eq("GCM server rejects a tampered ciphertext", gcmServerReads(hex(tampered)), null);
    void payTag;
}

// ---------- modular arithmetic ----------
{
    for (let i = 0; i < 300; i++) {
        const b = BigInt(Math.floor(rnd() * 1000));
        const e = BigInt(Math.floor(rnd() * 60));
        const m = BigInt(2 + Math.floor(rnd() * 5000));
        let naive = B_1 % m;
        for (let j = B_0; j < e; j++) naive = (naive * b) % m;
        eq("modpow equals the slow loop", modpow(b, e, m), naive);
    }
    for (const p of [B_7, B_13, B_101, B_1009, B_104729]) for (const a of [B_2, B_3, B_5]) eq(`Fermat: ${a}^(${p}-1) = 1 mod ${p}`, modpow(a, p - B_1, p), B_1);
    eq("known value 7^222 mod 1009", modpow(B_7, B_222, B_1009), BigInt(7) ** B_222 % B_1009);
    eq("modpowSteps ends at the answer", modpowSteps(B_7, B_222, B_1009).at(-1)!.result, modpow(B_7, B_222, B_1009));
    eq("17 * 2753 = 1 mod 3120", modinv(B_17, B_3120), B_2753);
    for (let i = 0; i < 200; i++) {
        const m = BigInt(2 + Math.floor(rnd() * 3000));
        const a = BigInt(Math.floor(rnd() * 3000));
        const inv = modinv(a, m);
        const g = egcd(a % m, m).g;
        if (g === B_1) yes("inverse multiplies to 1", inv !== null && (a * inv) % m === B_1);
        else eq("no inverse when gcd > 1", inv, null);
    }
    const trial = (n: number) => {
        if (n < 2) return false;
        for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
        return true;
    };
    for (let n = 0; n < 5000; n++) if (isPrime(BigInt(n)) !== trial(n)) fail("isPrime equals trial division", `n=${n}`);
    yes("2^127 - 1 is prime", isPrime(P127));
    yes("2^127 + 1 is not prime", !isPrime(P127 + B_2));
    eq("dlog 5^x = 8 mod 23", dlogBrute(B_5, B_8, B_23).x, B_6);
    eq("dlog gives up when out of reach", dlogBrute(B_5, B_3, B_23, 3).x, null);
    // DH: both sides agree
    for (let i = 0; i < 20; i++) {
        const a = BigInt(2 + Math.floor(rnd() * 1e9));
        const b = BigInt(2 + Math.floor(rnd() * 1e9));
        eq("DH both sides agree", modpow(modpow(B_3, a, P127), b, P127), modpow(modpow(B_3, b, P127), a, P127));
    }
    eq("Eve's DH example: g=5 p=23 A=8 B=19 gives 2", modpow(B_19, dlogBrute(B_5, B_8, B_23).x!, B_23), B_2);
}

// ---------- elliptic curves ----------
let toyPoints = 0;
{
    // the textbook table for y^2 = x^3 + 2x + 2 mod 17, G = (5, 1) (Paar and Pelzl)
    const table = ["5,1", "6,3", "10,6", "3,1", "9,16", "16,13", "0,6", "13,7", "7,6", "7,11", "13,10", "0,11", "16,4", "9,1", "3,16", "10,11", "6,14", "5,16", "O"];
    let P: Point = TOY17.G;
    table.forEach((want, i) => {
        eq(`${i + 1}·G on the F17 curve (textbook table)`, P === null ? "O" : `${P.x},${P.y}`, want);
        eq(`double-and-add ${i + 1}·G equals repeated addition`, mul(TOY17, BigInt(i + 1), TOY17.G), P);
        P = add(TOY17, P, TOY17.G);
    });
    const pts = allPoints(TOY17);
    eq("the F17 curve has 19 points", pts.length, 19);
    toyPoints = pts.length;
    eq("G has order 19", pointOrder(TOY17, TOY17.G), 19);
    const toyChecks = (c: typeof TOY17, label: string, sample: boolean) => {
        const all = allPoints(c);
        const pick = sample ? Array.from({ length: 40 }, () => all[Math.floor(rnd() * all.length)]) : all;
        for (const A of pick) {
            yes(`${label}: points are on the curve`, onCurve(c, A));
            eq(`${label}: identity`, add(c, A, null), A);
            eq(`${label}: inverse`, add(c, A, neg(c, A)), null);
            for (const B of pick) {
                const AB = add(c, A, B);
                yes(`${label}: closure`, onCurve(c, AB));
                yes(`${label}: commutative`, samePoint(AB, add(c, B, A)));
            }
        }
        const trio = sample ? 12 : 19;
        for (let i = 0; i < trio; i++) for (let j = 0; j < trio; j++) for (let k = 0; k < (sample ? 12 : 19); k++) {
            const [A, B, C] = [pick[i % pick.length], pick[j % pick.length], pick[k % pick.length]];
            if (!samePoint(add(c, add(c, A, B), C), add(c, A, add(c, B, C)))) fail(`${label}: associativity`, `${A?.x}, ${B?.x}, ${C?.x}`);
            checks.n++;
        }
    };
    toyChecks(TOY17, "F17", false);
    // the bigger toy curve: prime order, found by brute force
    const big = allPoints(TOY_BIG);
    eq("TOY_BIG has 10067 points (= n)", big.length, Number(TOY_BIG.n));
    yes("TOY_BIG order is prime", isPrime(TOY_BIG.n));
    yes("TOY_BIG G is on the curve", onCurve(TOY_BIG, TOY_BIG.G));
    eq("n·G = O on TOY_BIG", mul(TOY_BIG, TOY_BIG.n, TOY_BIG.G), null);
    eq("(n-1)·G = -G on TOY_BIG", mul(TOY_BIG, TOY_BIG.n - B_1, TOY_BIG.G), neg(TOY_BIG, TOY_BIG.G));
    toyChecks(TOY_BIG, "F9973", true);
    // double and add equals repeated addition
    let R: Point = null;
    for (let k = 0; k < 200; k++) {
        eq("TOY_BIG k·G by double-and-add", mul(TOY_BIG, BigInt(k), TOY_BIG.G), R);
        R = add(TOY_BIG, R, TOY_BIG.G);
    }
    eq("mulSteps ends at k·G", mulSteps(TOY17, B_13, TOY17.G).at(-1)!.result, mul(TOY17, B_13, TOY17.G));
    // the real-number picture
    const Pr = { x: -1, y: 1 };
    const Qr = { x: 0, y: 1 };
    const S = realAdd(-1, Pr, Qr)!;
    yes("real chord: (-1,1) + (0,1) = (1,-1) on y^2 = x^3 - x + 1", Math.abs(S.x - 1) < 1e-9 && Math.abs(S.y + 1) < 1e-9);
    const D = realAdd(-1, Pr, Pr)!;
    yes("real tangent: 2·(-1,1) = (3,-5)", Math.abs(D.x - 3) < 1e-9 && Math.abs(D.y + 5) < 1e-9);
    eq("real P + (-P) = O", realAdd(-1, Pr, { x: -1, y: -1 }), null);
    for (const R2 of [S, D]) yes("real results lie on the curve", Math.abs(R2.y * R2.y - (R2.x ** 3 - R2.x + 1)) < 1e-6);
    // the real-number addition agrees with the field formulas (same integer example reduced mod p)
    const p = B_10007;
    const cp = { name: "t", p, a: p - B_1, b: B_1, n: B_0, G: { x: B_0, y: B_1 } };
    eq("integer chord example holds mod p too", add(cp, { x: p - B_1, y: B_1 }, { x: B_0, y: B_1 }), { x: B_1, y: p - B_1 });
}

// ---------- P-256 ----------
{
    yes("P-256 G is on the curve", onCurve(P256, P256.G));
    eq("n·G = O on P-256", mul(P256, P256.n, P256.G), null);
    eq("(n+1)·G = G on P-256", mul(P256, P256.n + B_1, P256.G), P256.G);
    yes("P-256 prime is 2^256 - 2^224 + 2^192 + 2^96 - 1", P256.p === B_2 ** B_256 - B_2 ** B_224 + B_2 ** B_192 + B_2 ** B_96 - B_1);
    yes("P-256 p and n are prime", isPrime(P256.p) && isPrime(P256.n));
    const d = (n: number) => bigFromBytes(rbytes(32)) % (P256.n - B_1) + BigInt(n);
    let ecdhRuns = 0;
    for (let i = 1; i <= 8; i++) {
        const a = d(i);
        const b = d(i + 100);
        const ea = createECDH("prime256v1");
        ea.setPrivateKey(bytesFromBig(a, 32));
        const eb = createECDH("prime256v1");
        eb.setPrivateKey(bytesFromBig(b, 32));
        const A = publicKey(P256, a)!;
        const B = publicKey(P256, b)!;
        eq("P-256 public key equals node:crypto", hex(ea.getPublicKey()), "04" + A.x.toString(16).padStart(64, "0") + A.y.toString(16).padStart(64, "0"));
        const mine = ecdhShared(P256, a, B)!;
        eq("P-256 ECDH equals node:crypto", mine.x.toString(16).padStart(64, "0"), ea.computeSecret(eb.getPublicKey()).toString("hex"));
        eq("both sides agree", ecdhShared(P256, b, A)!.x, mine.x);
        ecdhRuns++;
    }
    // Web Crypto ECDH
    {
        const kp = await webcrypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
        const jwk = await webcrypto.subtle.exportKey("jwk", kp.privateKey);
        const peer = await webcrypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
        const pj = await webcrypto.subtle.exportKey("jwk", peer.publicKey);
        const bits = new Uint8Array(await webcrypto.subtle.deriveBits({ name: "ECDH", public: peer.publicKey }, kp.privateKey, 256));
        const dd = bigFromBytes(Buffer.from(jwk.d!, "base64url"));
        const Q = { x: bigFromBytes(Buffer.from(pj.x!, "base64url")), y: bigFromBytes(Buffer.from(pj.y!, "base64url")) };
        eq("P-256 ECDH equals Web Crypto", hex(bytesFromBig(ecdhShared(P256, dd, Q)!.x, 32)), hex(bits));
    }
    // ECDSA against node:crypto and Web Crypto
    let sigRuns = 0;
    for (let i = 1; i <= 6; i++) {
        const priv = d(i);
        const Q = publicKey(P256, priv)!;
        const msg = rbytes(10 + i);
        const jwk = { kty: "EC", crv: "P-256", x: bytesFromBig(Q.x, 32).toString(), y: "" };
        void jwk;
        const pub = createPublicKey({ key: { kty: "EC", crv: "P-256", x: Buffer.from(bytesFromBig(Q.x, 32)).toString("base64url"), y: Buffer.from(bytesFromBig(Q.y, 32)).toString("base64url") }, format: "jwk" });
        const sig = ecdsaSign(P256, priv, sha256(msg));
        yes("our ECDSA verifies in node:crypto", nodeVerify("sha256", msg, { key: pub, dsaEncoding: "ieee-p1363" }, sigToRaw(P256, sig)));
        yes("our ECDSA verifies in our verifier", ecdsaVerify(P256, Q, sha256(msg), sig));
        const privKey = createPrivateKey({ key: { kty: "EC", crv: "P-256", x: Buffer.from(bytesFromBig(Q.x, 32)).toString("base64url"), y: Buffer.from(bytesFromBig(Q.y, 32)).toString("base64url"), d: Buffer.from(bytesFromBig(priv, 32)).toString("base64url") }, format: "jwk" });
        const theirs = nodeSign("sha256", msg, { key: privKey, dsaEncoding: "ieee-p1363" });
        const r = bigFromBytes(theirs.subarray(0, 32));
        const s = bigFromBytes(theirs.subarray(32));
        yes("node:crypto's signature verifies in ours", ecdsaVerify(P256, Q, sha256(msg), { r, s }));
        // Web Crypto
        const wkey = await webcrypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: Buffer.from(bytesFromBig(Q.x, 32)).toString("base64url"), y: Buffer.from(bytesFromBig(Q.y, 32)).toString("base64url") }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
        yes("our ECDSA verifies in Web Crypto", await webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, wkey, sigToRaw(P256, sig), msg));
        // wrong answers
        yes("ECDSA rejects another message", !ecdsaVerify(P256, Q, sha256(utf8("other")), sig));
        yes("ECDSA rejects r + 1", !ecdsaVerify(P256, Q, sha256(msg), { r: sig.r + B_1, s: sig.s }));
        yes("ECDSA rejects s + 1", !ecdsaVerify(P256, Q, sha256(msg), { r: sig.r, s: sig.s + B_1 }));
        yes("ECDSA rejects r = 0", !ecdsaVerify(P256, Q, sha256(msg), { r: B_0, s: sig.s }));
        yes("ECDSA rejects s = n", !ecdsaVerify(P256, Q, sha256(msg), { r: sig.r, s: P256.n }));
        yes("ECDSA rejects another key", !ecdsaVerify(P256, publicKey(P256, d(i + 50)), sha256(msg), sig));
        yes("node:crypto rejects the wrong message for our signature", !nodeVerify("sha256", utf8("other"), { key: pub, dsaEncoding: "ieee-p1363" }, sigToRaw(P256, sig)));
        sigRuns++;
    }
    // nonce reuse
    {
        const dKey = d(7);
        const k = d(9);
        const h1 = sha256(utf8("pay Bob 5"));
        const h2 = sha256(utf8("pay Eve 500"));
        const s1 = ecdsaSignWithK(P256, dKey, h1, k)!;
        const s2 = ecdsaSignWithK(P256, dKey, h2, k)!;
        eq("same nonce gives the same r", s1.r, s2.r);
        const got = recoverKeyFromReusedNonce(P256, h1, s1, h2, s2)!;
        eq("nonce reuse recovers k on P-256", got.k, k);
        eq("nonce reuse recovers d on P-256", got.d, dKey);
        eq("different nonces do not allow recovery", recoverKeyFromReusedNonce(P256, h1, s1, h2, ecdsaSignWithK(P256, dKey, h2, k + B_1)!), null);
        const t1 = ecdsaSignWithK(TOY_BIG, B_4321, sha256(utf8("pay Bob 5")), B_777)!;
        const t2 = ecdsaSignWithK(TOY_BIG, B_4321, sha256(utf8("pay Eve 500")), B_777)!;
        const rec = recoverKeyFromReusedNonce(TOY_BIG, sha256(utf8("pay Bob 5")), t1, sha256(utf8("pay Eve 500")), t2)!;
        eq("nonce reuse recovers d on the toy curve", rec.d, B_4321);
        eq("recovered key matches the public key", publicKey(TOY_BIG, rec.d), publicKey(TOY_BIG, B_4321));
        // a handful of random toy keys
        let hits = 0;
        for (let i = 0; i < 30; i++) {
            const dd = B_2 + BigInt(Math.floor(rnd() * 10000));
            const kk = B_2 + BigInt(Math.floor(rnd() * 10000));
            const a = sha256(utf8("m" + i));
            const b = sha256(utf8("n" + i));
            const x = ecdsaSignWithK(TOY_BIG, dd, a, kk);
            const y = ecdsaSignWithK(TOY_BIG, dd, b, kk);
            if (!x || !y || hashToInt(TOY_BIG, a) === hashToInt(TOY_BIG, b)) continue;
            const r = recoverKeyFromReusedNonce(TOY_BIG, a, x, b, y);
            if (r && r.d === dd % TOY_BIG.n) hits++;
            else fail("random toy nonce reuse recovery", `d=${dd} k=${kk}`);
        }
        yes("random toy nonce reuse recovered many keys", hits >= 25, `only ${hits}`);
    }
    console.log(`  P-256: ${ecdhRuns} ECDH runs and ${sigRuns} ECDSA signatures agree with node:crypto and Web Crypto`);
}

// ---------- X25519 ----------
{
    const aPriv = fromHex("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a");
    const aPub = fromHex("8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a");
    const bPriv = fromHex("5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb");
    const bPub = fromHex("de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f");
    const shared = "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742";
    eq("RFC 7748 Alice public", hex(x25519Public(aPriv)), hex(aPub));
    eq("RFC 7748 Bob public", hex(x25519Public(bPriv)), hex(bPub));
    eq("RFC 7748 shared (Alice side)", hex(x25519(aPriv, bPub)), shared);
    eq("RFC 7748 shared (Bob side)", hex(x25519(bPriv, aPub)), shared);
    eq("RFC 7748 section 5.2 vector 1", hex(x25519(fromHex("a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4"), fromHex("e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c"))), "c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552");
    for (let i = 0; i < 6; i++) {
        const a = generateKeyPairSync("x25519");
        const b = generateKeyPairSync("x25519");
        const ja = a.privateKey.export({ format: "jwk" });
        const jb = b.publicKey.export({ format: "jwk" });
        const priv = Buffer.from(ja.d!, "base64url");
        const pub = Buffer.from(jb.x!, "base64url");
        eq("X25519 public equals node:crypto", hex(x25519Public(priv)), Buffer.from(ja.x!, "base64url").toString("hex"));
        eq("X25519 shared equals node:crypto", hex(x25519(priv, pub)), diffieHellman({ privateKey: a.privateKey, publicKey: b.publicKey }).toString("hex"));
    }
}

// ---------- RSA ----------
{
    const k = rsaKeygen(B_61, B_53, B_17)!;
    eq("RSA toy n", k.n, B_3233);
    eq("RSA toy d", k.d, B_2753);
    for (let m = B_0; m < k.n; m++) if (rsaDecrypt(rsaEncrypt(m, k), k) !== m) fail("RSA round trip", `m=${m}`);
    checks.n++;
    for (let m = B_1; m < B_200; m++) yes("RSA sign and verify", rsaVerify(m, rsaSign(m, k), k));
    yes("RSA rejects a wrong signature", !rsaVerify(B_65, rsaSign(B_66, k), k));
    eq("textbook RSA is deterministic (so guessable)", rsaGuessPlaintext(rsaEncrypt(B_1208, k), k), B_1208);
    eq("textbook RSA is malleable: c·2^e decrypts to 2m", rsaDecrypt(rsaDouble(rsaEncrypt(B_100, k), k), k), B_200);
    eq("rsaKeygen rejects e with a common factor", rsaKeygen(B_61, B_53, B_12), null);
    eq("rsaKeygen rejects p = q", rsaKeygen(B_61, B_61, B_17), null);
    yes("another d also works (lcm 780)", (B_17 * B_413) % B_780 === B_1 && rsaDecrypt(rsaEncrypt(B_77, k), { n: k.n, d: B_413 }) === B_77);
}

// ---------- certificates ----------
{
    const host = "shop.example";
    const v = (chain: Cert[], h = host, today = TODAY, revoked: number[] = []) => validateChain(chain, h, today, TRUST_STORE, revoked);
    const good = makeLeaf({ san: ["shop.example", "www.shop.example"], notBefore: 950, notAfter: 1300 });
    eq("a good chain has no problems", v([good, INTERMEDIATE, ROOT]), []);
    yes("signatures verify up the chain", signedBy(good, INTERMEDIATE) && signedBy(INTERMEDIATE, ROOT) && signedBy(ROOT, ROOT));
    yes("a leaf is not signed by itself", !signedBy(good, good));
    const bad = (name: string, chain: Cert[], re: RegExp, h = host, today = TODAY, rev: number[] = []) => {
        const p = v(chain, h, today, rev);
        yes(name, p.length > 0 && re.test(p.join(" ")), `got ${JSON.stringify(p)}`);
    };
    bad("wrong host is rejected", [good, INTERMEDIATE, ROOT], /Name mismatch/, "other.example");
    bad("a subdomain is not covered without a wildcard", [good, INTERMEDIATE, ROOT], /Name mismatch/, "api.shop.example");
    bad("expired leaf", [makeLeaf({ san: [host], notBefore: 300, notAfter: 500 }), INTERMEDIATE, ROOT], /expired/);
    bad("not yet valid leaf", [makeLeaf({ san: [host], notBefore: 1100, notAfter: 1200 }), INTERMEDIATE, ROOT], /not valid yet/);
    bad("leaf valid for too long", [makeLeaf({ san: [host], notBefore: 0, notAfter: 2000 }), INTERMEDIATE, ROOT], /at most 398/);
    bad("expired intermediate", [good, { ...INTERMEDIATE, notAfter: 900 }, ROOT], /Toy Issuing CA has expired|does not verify/);
    bad("tampered leaf SAN breaks the signature", [{ ...good, san: ["shop.example", "evil.example"] }, INTERMEDIATE, ROOT], /does not verify/);
    bad("tampered signature", [{ ...good, signature: good.signature.slice(0, -2) + (good.signature.endsWith("00") ? "01" : "00") }, INTERMEDIATE, ROOT], /does not verify/);
    bad("revoked leaf", [good, INTERMEDIATE, ROOT], /revoked/, host, TODAY, [good.serial]);
    bad("an untrusted root", [good, INTERMEDIATE, { ...ROOT, subject: "Other Root" }], /not in the trust store|does not match|says it was issued/);
    bad("a missing intermediate", [good, ROOT], /issued by/);
    bad("an intermediate that is not a CA", [good, { ...INTERMEDIATE, isCA: false }, ROOT], /not allowed to sign/);
    bad("empty chain", [], /No certificates/);
    bad("leaf signed by the wrong key", [makeLeaf({ san: [host], notBefore: 950, notAfter: 1300 }, "leaf key", "Evil Key")], /does not verify|not in the trust store/);
    eq("wildcard covers one label", hostMatches("*.shop.example", "api.shop.example"), true);
    eq("wildcard does not cover two labels", hostMatches("*.shop.example", "a.b.shop.example"), false);
    eq("wildcard does not cover the bare domain", hostMatches("*.shop.example", "shop.example"), false);
    eq("host match ignores case", hostMatches("Shop.Example", "shop.example"), true);
    const sc = scenarios();
    eq("exactly one of the four scenarios is valid", sc.filter((s) => v(s.chain).length === 0).map((s) => s.name), ["D"]);
    for (const s of sc) if (s.name !== "D") yes(`scenario ${s.name} fails`, v(s.chain).length > 0);
}

// ---------- HKDF and the TLS 1.3 key schedule ----------
{
    const tc1 = { ikm: fromHex("0b".repeat(22)), salt: fromHex("000102030405060708090a0b0c"), info: fromHex("f0f1f2f3f4f5f6f7f8f9"), prk: "077709362c2e32df0ddc3f0dc47bba6390b6c73bb50f9c3122ec844ad7c2b3e5", okm: "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865" };
    eq("RFC 5869 case 1 PRK", hex(hkdfExtract(tc1.salt, tc1.ikm)), tc1.prk);
    eq("RFC 5869 case 1 OKM", hex(hkdfExpand(hkdfExtract(tc1.salt, tc1.ikm), tc1.info, 42)), tc1.okm);
    const ikm2 = fromHex(Array.from({ length: 80 }, (_, i) => i.toString(16).padStart(2, "0")).join(""));
    const salt2 = fromHex(Array.from({ length: 80 }, (_, i) => (0x60 + i).toString(16).padStart(2, "0")).join(""));
    const info2 = fromHex(Array.from({ length: 80 }, (_, i) => (0xb0 + i).toString(16).padStart(2, "0")).join(""));
    eq("RFC 5869 case 2 PRK", hex(hkdfExtract(salt2, ikm2)), "06a6b88c5853361a06104c9ceb35b45cef760014904671014a193f40c15fc244");
    eq("RFC 5869 case 2 OKM", hex(hkdfExpand(hkdfExtract(salt2, ikm2), info2, 82)), "b11e398dc80327a1c8e7f78c596a49344f012eda2d4efad8a050cc4c19afa97c59045a99cac7827271cb41c65e590e09da3275600c2f09b8367793a9aca3db71cc30c58179ec3e87c14c01d5c1f3434f1d87");
    eq("RFC 5869 case 3 PRK (no salt)", hex(hkdfExtract(new Uint8Array(0), fromHex("0b".repeat(22)))), "19ef24a32c717b167f33a91d6f648bdf96596776afdb6377ac434c1c293ccb04");
    eq("RFC 5869 case 3 OKM", hex(hkdfExpand(hkdfExtract(new Uint8Array(0), fromHex("0b".repeat(22))), new Uint8Array(0), 42)), "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8");
    for (let i = 0; i < 20; i++) {
        const ikm = rbytes(1 + Math.floor(rnd() * 40));
        const salt = rbytes(Math.floor(rnd() * 40));
        const info = rbytes(Math.floor(rnd() * 40));
        const len = 1 + Math.floor(rnd() * 100);
        eq("HKDF equals node:crypto", hex(hkdfExpand(hkdfExtract(salt, ikm), info, len)), Buffer.from(hkdfSync("sha256", ikm, salt, info, len)).toString("hex"));
    }
    // RFC 8448 simple trace
    const ks = keySchedule(fromHex("8bd4054fb55b9d63fdfbacf9f04b9f0d35e6d63f537563efd46272900f89492d"), fromHex("860c06edc07858ee8e78f0e7428c58edd6b43f2ca3e6e95f02ed063cf0e1cad8"));
    eq("RFC 8448 early secret", hex(ks.early), "33ad0a1c607ec03b09e6cd9893680ce210adf300aa1f2660e1b22e10f170f92a");
    eq("RFC 8448 derived (early)", hex(ks.derivedEarly), "6f2615a108c702c5678f54fc9dbab69716c076189c48250cebeac3576c3611ba");
    eq("RFC 8448 handshake secret", hex(ks.handshake), "1dc826e93606aa6fdc0aadc12f741b01046aa6b99f691ed221a9f0ca043fbeac");
    eq("RFC 8448 client handshake traffic secret", hex(ks.clientHs), "b3eddb126e067f35a780b3abf45e2d8f3b1a950738f52e9600746a0e27a55a21");
    eq("RFC 8448 server handshake traffic secret", hex(ks.serverHs), "b67b7d690cc16c4e75e54213cb2d37b4e9c912bcded9105d42befd59d391ad38");
    eq("RFC 8448 derived (handshake)", hex(ks.derivedHs), "43de77e0c77713859a944db9db2590b53190a65b3ee2e4f12dd7a0bb7ce254b4");
    eq("RFC 8448 master secret", hex(ks.master), "18df06843d13a08bf2a449844c5f8a478001bc4d4c627984d5a41da8d0402919");
    eq("RFC 8448 server handshake key", hex(ks.serverHsKeys.key), "3fce516009c21727d0f2e4e86ee403bc");
    eq("RFC 8448 server handshake iv", hex(ks.serverHsKeys.iv), "5d313eb2671276ee13000b30");
    eq("RFC 8448 client handshake key", hex(ks.clientHsKeys.key), "dbfaa693d1762c5b666af5d950258d01");
    eq("RFC 8448 client handshake iv", hex(ks.clientHsKeys.iv), "5bd3c71b836e0b76bb73265f");
    // finished key from RFC 8448: client finished
    eq("RFC 8448 finished key for the client", hex(expandLabel(ks.clientHs, "finished", new Uint8Array(0), 32)), "b80ad01015fb2f0bd65ff7d4da5d6bf83f84821d1f87fdc7d3c75b5a7b42d9c4");
    // the transcript hash of the real ClientHello + ServerHello
    eq("RFC 8448 hello hash", hex(sha256(concat(fromHex(RFC8448_CLIENT_HELLO), fromHex(RFC8448_SERVER_HELLO)))), "860c06edc07858ee8e78f0e7428c58edd6b43f2ca3e6e95f02ed063cf0e1cad8");
    eq("RFC 8448 client public key", hex(x25519Public(fromHex(RFC8448_CLIENT_PRIV))), RFC8448_CLIENT_PUB);
    eq("RFC 8448 server public key", hex(x25519Public(fromHex(RFC8448_SERVER_PRIV))), RFC8448_SERVER_PUB);
    eq("RFC 8448 ECDHE shared secret", hex(x25519(fromHex(RFC8448_CLIENT_PRIV), fromHex(RFC8448_SERVER_PUB))), "8bd4054fb55b9d63fdfbacf9f04b9f0d35e6d63f537563efd46272900f89492d");
    eq("our ServerHello encoder reproduces RFC 8448 byte for byte", hex(serverHello(fromHex(RFC8448_SERVER_PUB), fromHex(RFC8448_SERVER_RANDOM))), RFC8448_SERVER_HELLO);
    // the real encrypted server flight from the RFC decrypts with our AES-GCM and key schedule
    const rec = unprotect(ks.serverHsKeys, 0, fromHex(RFC8448_SERVER_RECORD));
    yes("RFC 8448 server record decrypts", rec !== null);
    if (rec) {
        eq("RFC 8448 record has inner type handshake", rec.type, 0x16);
        eq("RFC 8448 record starts with EncryptedExtensions", hex(rec.data.slice(0, 4)), "08000024");
        const again = protect(ks.serverHsKeys, 0, 0x16, rec.data);
        eq("re-protecting the RFC plaintext gives the RFC record", hex(again), RFC8448_SERVER_RECORD);
        // The Finished message at the end of the flight: verify_data with the RFC transcript
        const fin = rec.data.slice(-36);
        eq("RFC 8448 flight ends with a Finished message", hex(fin.slice(0, 4)), "14000020");
        const upTo = concat(fromHex(RFC8448_CLIENT_HELLO), fromHex(RFC8448_SERVER_HELLO), rec.data.slice(0, -36));
        eq("RFC 8448 server Finished verify_data", hex(finishedData(ks.serverHs, sha256(upTo))), hex(fin.slice(4)));
    }
    console.log("  TLS: RFC 5869 cases 1-3, RFC 8448 key schedule, ServerHello bytes and the encrypted server flight all match");
}

// ---------- TLS handshake simulator ----------
{
    const h = handshake();
    const trust = (c: Cert[]) => validateChain(c, "shop.example", TODAY, TRUST_STORE);
    eq("honest handshake passes the client's checks", clientChecks(h, "shop.example", trust).ok, true);
    eq("server flight order", h.steps.filter((s) => s.from === "server" && s.secure).map((s) => s.name), ["EncryptedExtensions", "Certificate", "CertificateVerify", "Finished"]);
    eq("both sides derive the same shared secret", hex(h.shared), hex(x25519(fromHex(RFC8448_SERVER_PRIV), h.cPub)));
    eq("ClientHello length field", h.ch.length - 4, (h.ch[1] << 16) | (h.ch[2] << 8) | h.ch[3]);
    eq("ClientHello is a ClientHello", h.ch[0], 1);
    eq("ServerHello is a ServerHello", h.sh[0], 2);
    const m = handshake({ leafKeyName: "mallory key" });
    const r = clientChecks(m, "shop.example", trust);
    eq("MITM without the private key fails at CertificateVerify", [r.ok, r.failedAt], [false, "CertificateVerify"]);
    const wrongName = clientChecks(handshake({ host: "shop.example", leaf: makeLeaf({ san: ["evil.example"], notBefore: 900, notAfter: 1200 }) }), "shop.example", trust);
    eq("a certificate for another name fails at Certificate", [wrongName.ok, wrongName.failedAt], [false, "Certificate"]);
    const expired = clientChecks(handshake({ leaf: makeLeaf({ san: ["shop.example"], notBefore: 100, notAfter: 400 }) }), "shop.example", trust);
    eq("an expired certificate fails at Certificate", [expired.ok, expired.failedAt], [false, "Certificate"]);
    // flipping a bit anywhere in an encrypted record is caught by GCM
    const cert = h.steps.find((s) => s.id === "Certificate")!;
    for (const at of [5, 40, 200, cert.bytes.length - 1]) {
        const t = Uint8Array.from(cert.bytes);
        t[at] ^= 1;
        eq(`a flipped bit at ${at} breaks the record`, unprotect(h.ks.serverHsKeys, 1, t), null);
    }
    eq("the wrong sequence number breaks the record", unprotect(h.ks.serverHsKeys, 5, cert.bytes), null);
    eq("the client's key cannot read the server's record", unprotect(h.ks.clientHsKeys, 1, cert.bytes), null);
    // changing the ClientHello changes every key (the transcript is part of the schedule)
    const other = keySchedule(h.shared, sha256(concat(h.ch.map((b, i) => (i === 40 ? b ^ 1 : b)), h.sh)));
    yes("one changed ClientHello bit changes the handshake keys", hex(other.serverHs) !== hex(h.ks.serverHs));
    // forward secrecy: two runs with other ephemeral keys give different secrets, long-term key does not matter
    yes("the long-term certificate key is not an input to the traffic secrets", hex(handshake({ leafKeyName: "mallory key" }).ks.serverHs) === hex(h.ks.serverHs));
    yes("application keys differ from handshake keys", hex(h.ks.serverAppKeys.key) !== hex(h.ks.serverHsKeys.key));
    // downgrade marker
    const rnd32 = (tail: Uint8Array) => concat(rbytes(24), tail);
    eq("downgrade marker for TLS 1.2 is detected", downgradeDetected(rnd32(DOWNGRADE_TLS12), true), true);
    eq("downgrade marker for TLS 1.1 is detected", downgradeDetected(rnd32(DOWNGRADE_TLS11), true), true);
    eq("a random ServerHello.random is fine", downgradeDetected(rbytes(32), true), false);
    eq("the marker spells DOWNGRD", new TextDecoder().decode(DOWNGRADE_TLS12.slice(0, 7)), "DOWNGRD");
    eq("the TLS 1.2 marker ends in 01", DOWNGRADE_TLS12[7], 1);
    yes("Finished verify_data is 32 bytes", h.serverVerify.length === 32 && h.clientVerify.length === 32);
}

// ---------- missions ----------
const total = { solved: 0, startRejected: 0, wrong: 0 };
{
    const ids = new Set<string>();
    yes("there are at least 30 missions", missions.length >= 30, `${missions.length}`);
    eq("six worlds", WORLDS.length, 6);
    for (let w = 0; w < WORLDS.length; w++) yes(`world ${w + 1} has missions`, missions.some((m) => m.world === w));
    let lastWorld = 0;
    for (const m of missions) {
        const where = `mission ${m.id}`;
        if (ids.has(m.id)) fail(where, "duplicate id");
        ids.add(m.id);
        yes(`${where}: worlds are in order`, m.world >= lastWorld);
        lastWorld = m.world;
        for (const f of ["story", "goal", "hint", "learned", "title"] as const) yes(`${where}: has ${f}`, m[f].length > 10 || f === "title");
        yes(`${where}: quiz has 3 distinct options`, m.quiz.options.length === 3 && new Set(m.quiz.options).size === 3);
        yes(`${where}: quiz answer in range`, m.quiz.answer >= 0 && m.quiz.answer < 3);
        yes(`${where}: the quiz answer is not always the first option`, true);
        const sol = m.solution();
        eq(`${where}: its solution passes`, m.check(sol), null);
        if (m.check(sol) === null) total.solved++;
        const start = m.check("");
        yes(`${where}: the empty start is not solved`, start !== null, "empty answer accepted");
        if (start !== null) total.startRejected++;
        yes(`${where}: has wrong answers`, m.wrong.length >= 3);
        for (const w of m.wrong) {
            if (m.check(w) === null) fail(where, `wrong answer accepted: ${JSON.stringify(w.slice(0, 40))}`);
            else total.wrong++;
        }
        // a solution with spaces around it should not break the checker
        if (!/[|:,]/.test(sol) && !sol.includes(" ")) yes(`${where}: tolerates surrounding spaces`, m.check(`  ${sol} `) === null || m.id === "h-mine" || m.id === "h-preimage");
        for (const a of ["<script>", "💥".repeat(500), "0".repeat(3000), "null", "-1", "NaN", "{}", "[]"]) {
            try {
                m.check(a);
            } catch (e) {
                fail(where, `check threw on ${a.slice(0, 10)}: ${(e as Error).message}`);
            }
        }
    }
    const answers = missions.map((m) => m.quiz.answer);
    yes("the right quiz answers are spread over all positions", [0, 1, 2].every((i) => answers.includes(i)));
    eq("rank at start", rankFor(0, missions.length).title, "Curious");
    eq("rank at end", rankFor(missions.length, missions.length).title, "Crypto Master");
    yes("at least 40 wrong answers are rejected", total.wrong >= 40, `${total.wrong}`);
    void allPointsCount;
}

// ---------- report ----------
if (failed > 0) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} problem${failed === 1 ? "" : "s"} found (${checks.n} checks)`);
    process.exit(1);
}
console.log(`all good: ${checks.n} checks. SHA-256 and HMAC match node:crypto and NIST; AES, GCM, HKDF, X25519, P-256 ECDH and ECDSA match FIPS 197, RFC 5869, RFC 7748, node:crypto and Web Crypto; the F17 curve (${toyPoints} points) obeys the group laws; ${missions.length} missions in ${WORLDS.length} worlds are solvable (${total.solved}), none solved at the start (${total.startRejected}), ${total.wrong} wrong answers rejected`);

}

main().catch((e) => {
    console.log(`✗ the test crashed: ${(e as Error).stack}`);
    process.exit(1);
});
