// Crypto Lab missions: hashes, symmetric encryption, modular maths, elliptic curves, certificates and TLS 1.3.
// Every goal is checked by a pure function. All keys and sizes in the games are TOYS unless said otherwise.
// Never write your own crypto for production. Use a vetted library (Web Crypto, libsodium, OpenSSL, your platform's TLS).
//
// Checked against:
//   FIPS 180-4 SHA-2            https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.180-4.pdf
//   FIPS 197 AES                https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.197-upd1.pdf
//   NIST SP 800-38D GCM         https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-38d.pdf
//   RFC 5869 HKDF               https://www.rfc-editor.org/rfc/rfc5869
//   RFC 8446 TLS 1.3            https://www.rfc-editor.org/rfc/rfc8446
//   RFC 8448 TLS 1.3 traces     https://www.rfc-editor.org/rfc/rfc8448
//   SEC 2 (P-256 parameters)    https://www.secg.org/sec2-v2.pdf
//   FIPS 186-5 (ECDSA)          https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.186-5.pdf
//   RFC 7748 X25519             https://www.rfc-editor.org/rfc/rfc7748
//   OWASP Password Storage      https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html

import { rotateQuiz } from "../python-course/kit";
import type { SimMission } from "../components/sim";
import { encryptBlock, gcmDecrypt } from "./aes";
import { bigFromBytes, equalBytes, fromHex, hex, tryHex, utf8, text, xor } from "./bytes";
import { INTERMEDIATE, ROOT, TODAY, TRUST_STORE, makeLeaf, scenarios, toyPrivateKey, validateChain } from "./certs";
import { P256, TOY17, TOY_BIG, add, allPoints, ecdhShared, ecdsaSign, ecdsaSignWithK, ecdsaVerify, mul, publicKey, realAdd, sigFromRaw, sigToRaw, type Point, x25519, x25519Public } from "./ec";
import { APP_MESSAGE, APP_SECRET, MAC_SCHEMES, avalancheBits, badMac, findCollision, findPreimage, mine, parseRecord, MIN_ITERATIONS, MIN_SALT_BYTES, truncHash, hasZeroPrefix } from "./hashing";
import { hkdfExpand, hkdfExtract, keySchedule } from "./hkdf";
import { dlogBrute, modinv, modpow, P127 } from "./modular";
import { rsaEncrypt, rsaKeygen } from "./rsa";
import { padding, lengthExtend, sha256 } from "./sha256";
import { IMAGE_KEY, OTP_CIPHER, OTP_TARGET, PAY_CIPHER, PAY_ORIGINAL, PAY_TARGET, ctrServerReads, distinctBlocks, encryptImage, type ImageMode, MSG_1, MSG_2, REUSED } from "./streams";
import { DOWNGRADE_TLS12, DOWNGRADE_TLS11, REQUIRED_EXTENSIONS, EXTENSIONS, clientChecks, handshake, type ExtName } from "./tls";

const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_2 = BigInt("2");
const B_3 = BigInt("3");
const B_5 = BigInt("5");
const B_6 = BigInt("6");
const B_7 = BigInt("7");
const B_8 = BigInt("8");
const B_11 = BigInt("11");
const B_13 = BigInt("13");
const B_17 = BigInt("17");
const B_19 = BigInt("19");
const B_23 = BigInt("23");
const B_53 = BigInt("53");
const B_61 = BigInt("61");
const B_222 = BigInt("222");
const B_777 = BigInt("777");
const B_780 = BigInt("780");
const B_1009 = BigInt("1009");
const B_1208 = BigInt("1208");
const B_3119 = BigInt("3119");
const B_3120 = BigInt("3120");
const B_4321 = BigInt("4321");
const B_100000 = BigInt("100000");
const B_123456789012345678901234567890 = BigInt("123456789012345678901234567890");
const B_987654321098765432109876543210 = BigInt("987654321098765432109876543210");

export const WORLDS = [
    { icon: "#️⃣", title: "Hashes", summary: "Watch SHA-256 run, flip bits, find collisions, store passwords, and break a bad MAC with length extension." },
    { icon: "🔐", title: "Symmetric encryption", summary: "XOR and the one-time pad, AES by hand, why ECB leaks pictures, and nonce reuse." },
    { icon: "🕰", title: "Modular maths and Diffie–Hellman", summary: "Clock arithmetic, fast powers, inverses, discrete logs and key exchange with big numbers." },
    { icon: "📈", title: "Elliptic curves", summary: "Add points, scatter them over a small field, run ECDH and ECDSA, leak a key with a reused nonce, meet X25519." },
    { icon: "📜", title: "Public keys and certificates", summary: "RSA with tiny primes, why padding matters, certificate chains, and what a browser checks." },
    { icon: "🌐", title: "TLS 1.3", summary: "HKDF, the key schedule, the handshake step by step, and the attacks it stops." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Curious" },
    { from: 9, icon: "#️⃣", title: "Hash Hacker" },
    { from: 13, icon: "🔐", title: "Cipher Cracker" },
    { from: 19, icon: "📈", title: "Curve Walker" },
    { from: 32, icon: "📜", title: "Chain Checker" },
    { from: 36, icon: "🌐", title: "Handshake Hero" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Crypto Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type LabId = "mine" | "rounds" | "padding" | "avalanche" | "collision" | "preimage" | "kdf" | "extend" | "macpick" | "otp" | "image" | "aes" | "nonce" | "tamper" | "clock" | "modexp" | "inverse" | "dlog" | "dh" | "bigdh" | "real" | "field" | "scalar" | "ecdh-toy" | "p256" | "ecdsa" | "nonce-leak" | "x25519" | "rsa-key" | "rsa-pad" | "issue" | "pick" | "hkdf" | "hello" | "schedule" | "handshake" | "mitm" | "downgrade" | "pfs";

export type Mission = SimMission & {
    hint: string;
    lab: LabId;
    /** What to type, shown in the answer box */
    placeholder: string;
    solution: () => string;
    /** Plausible wrong answers. The tests make sure every one is rejected. */
    wrong: string[];
    /** null means the goal is met. Otherwise a short, friendly reason. */
    check: (answer: string) => string | null;
};

// ---------- shared facts used by labs and checks ----------

export const AVALANCHE_BASE = "Hello, Crypto Lab!";
export const AVALANCHE_GOAL = 140;
export const COLLISION_BITS = 20;
export const PREIMAGE_BITS = 16;
export const PREIMAGE_TARGET = truncHash(utf8("hello"), PREIMAGE_BITS);
export const KEY_BYTES_HEX = hex(IMAGE_KEY);
export const AES_KEY = fromHex("000102030405060708090a0b0c0d0e0f");
export const AES_TARGET_CIPHER = "69c4e0d86a7b0430d8cdb78070b4c55a";
export const ROUNDS_MESSAGE = "abc";
export const RSA = rsaKeygen(B_61, B_53, B_17)!;
export const RSA_SECRET = B_1208;
export const RSA_CIPHER = rsaEncrypt(RSA_SECRET, RSA);
export const REAL_A = -1;
export const REAL_B = 1;
export const REAL_P = { x: -1, y: 1 };
export const REAL_Q = { x: 0, y: 1 };
export const DH_P = B_23;
export const DH_G = B_5;
export const DH_A = B_8;
export const DH_B = B_19;
export const BIG_G = B_3;
export const BIG_ALICE = B_123456789012345678901234567890;
export const BIG_BOB = B_987654321098765432109876543210;
export const BIG_B_PUBLIC = modpow(BIG_G, BIG_BOB, P127);
export const SIGNER_NAME = "signer";
export const SIGN_MESSAGE = "pay 5 coins to Bob";
/** The signer's demo private key. Derived from a public name, so INSECURE on purpose. */
const toyKey = () => toyPrivateKey(SIGNER_NAME);
export const ECDH_ALICE = B_6;
export const ECDH_BOB = B_11;
export const NONCE_D = B_4321;
export const NONCE_K = B_777;
export const NONCE_MSG1 = "pay Bob 5";
export const NONCE_MSG2 = "pay Eve 500";
export const NONCE_SIGS = (() => {
    const s1 = ecdsaSignWithK(TOY_BIG, NONCE_D, sha256(utf8(NONCE_MSG1)), NONCE_K)!;
    const s2 = ecdsaSignWithK(TOY_BIG, NONCE_D, sha256(utf8(NONCE_MSG2)), NONCE_K)!;
    return [s1, s2] as const;
})();
export const X_ALICE = fromHex("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a");
export const X_BOB_PUB = fromHex("de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f");
export const HKDF_IKM = fromHex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b");
export const HKDF_SALT = fromHex("000102030405060708090a0b0c");
export const HKDF_INFO = fromHex("f0f1f2f3f4f5f6f7f8f9");
// RFC 8448 section 3: the "simple 1-RTT" trace
export const RFC8448 = {
    shared: fromHex("8bd4054fb55b9d63fdfbacf9f04b9f0d35e6d63f537563efd46272900f89492d"),
    helloHash: fromHex("860c06edc07858ee8e78f0e7428c58edd6b43f2ca3e6e95f02ed063cf0e1cad8"),
    handshakeSecret: "1dc826e93606aa6fdc0aadc12f741b01046aa6b99f691ed221a9f0ca043fbeac",
    clientHs: "b3eddb126e067f35a780b3abf45e2d8f3b1a950738f52e9600746a0e27a55a21",
    serverHs: "b67b7d690cc16c4e75e54213cb2d37b4e9c912bcded9105d42befd59d391ad38",
    serverKey: "3fce516009c21727d0f2e4e86ee403bc",
    serverIv: "5d313eb2671276ee13000b30",
};

const norm = (s: string) => s.trim().toLowerCase().replace(/^0x/, "").replace(/[\s:]/g, "");
const num = (s: string): bigint | null => (/^-?\d{1,60}$/.test(s.trim()) ? BigInt(s.trim()) : null);
/** "3, 5", "(3,5)", "3 5" */
function pair(s: string): [bigint, bigint] | "O" | null {
    const t = s.trim();
    if (/^(o|o\(infinity\)|inf|infinity|∞)$/i.test(t)) return "O";
    const m = /^\(?\s*(-?\d{1,60})\s*[, ]\s*(-?\d{1,60})\s*\)?$/.exec(t);
    return m ? [BigInt(m[1]), BigInt(m[2])] : null;
}
const showP = (P: Point) => (P === null ? "O" : `${P.x},${P.y}`);
function pointIs(a: string, want: Point): string | null {
    const p = pair(a);
    if (!p) return "Write the point as x,y (for example 3,5).";
    const got = p === "O" ? null : { x: p[0], y: p[1] };
    if (want === null ? got === null : got !== null && got.x === want.x && got.y === want.y) return null;
    return "That is not the point. Try the lab's steps again.";
}
function realPoint(a: string, want: { x: number; y: number }): string | null {
    const m = /^\(?\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*\)?$/.exec(a.trim());
    if (!m) return "Write the point as x,y (for example 3,-5).";
    return Math.abs(Number(m[1]) - want.x) < 0.01 && Math.abs(Number(m[2]) - want.y) < 0.01 ? null : "Not the point. Remember the sign: the third crossing is mirrored over the x axis.";
}

const q = (question: string, right: string, w1: string, w2: string) => ({ question, options: [right, w1, w2], answer: 0 });

type Draft = Omit<Mission, "quiz"> & { quiz: ReturnType<typeof q> };

const hashes: Draft[] = [
    {
        id: "h-mine",
        world: 0,
        icon: "⛏",
        title: "A hash is a fingerprint",
        story: "SHA-256 turns any message into 256 bits. The same message always gives the same fingerprint, and you cannot run it backwards. You can only guess and check.",
        goal: "Find a text whose SHA-256 starts with 00 (two zero hex digits). The Mine button tries nonces for you.",
        hint: "Any text works if its hash starts with 00. About one in 256 does. Press Mine, then copy the text it finds.",
        lab: "mine",
        placeholder: "hello#123",
        solution: () => mine("hello", 2).text,
        wrong: ["hello", "abc", "0", "00", "", "hello#0"],
        check: (a) => (!a ? "Type a text first." : a.length > 200 ? "Keep it under 200 characters." : hasZeroPrefix(a, 2) ? null : `Its hash starts with ${hex(sha256(utf8(a))).slice(0, 4)}, not 00.`),
        learned: "A hash has no shortcut backwards. Finding input with a given pattern means trying, about 256 times for 8 bits. Proof of work is built on this.",
        quiz: q("About how many tries to find a hash that starts with 20 zero bits?", "About a million (2^20)", "About 20", "About 400 (20^2)"),
    },
    {
        id: "h-rounds",
        world: 0,
        icon: "⚙",
        title: "Inside SHA-256",
        story: "SHA-256 pads the message to a 64-byte block, stretches it into 64 words (the message schedule), and mixes them into 8 registers a to h over 64 rounds.",
        goal: `Hash the message "${ROUNDS_MESSAGE}". After the very first round (t = 0), what is register a? Answer with 8 hex digits.`,
        hint: "Open the round viewer, keep the message as abc, and slide to round 0. Read register a.",
        lab: "rounds",
        placeholder: "8 hex digits",
        solution: () => "5d6aebcd",
        wrong: ["6a09e667", "ba7816bf", "61626380", "00000000", "5d6aebce", "abc"],
        check: (a) => {
            const v = norm(a);
            if (!/^[0-9a-f]{8}$/.test(v)) return "Give exactly 8 hex digits.";
            return v === "5d6aebcd" ? null : "Not that value. Look at register a in the row for t = 0.";
        },
        learned: "Each round uses the working registers, one schedule word W[t] and one constant K[t]. 64 rounds later the registers are added to the start values to give the digest.",
        quiz: q("How many rounds does one SHA-256 block go through?", "64", "10", "256"),
    },
    {
        id: "h-padding",
        world: 0,
        icon: "📏",
        title: "Padding",
        story: "A message is padded: one 0x80 byte, zeros, then the message length in bits as 8 bytes, so that the total is a multiple of 64 bytes. Remember this. It matters later.",
        goal: "A message is 100 bytes long. How many padding bytes does SHA-256 add?",
        hint: "100 + 1 (the 0x80 byte) + zeros + 8 (the length) must reach a multiple of 64. The next multiple above 109 is 128.",
        lab: "padding",
        placeholder: "a number",
        solution: () => String(padding(100).length),
        wrong: ["0", "1", "9", "27", "29", "36", "64", "8"],
        check: (a) => {
            const v = num(a);
            if (v === null) return "Answer with a number of bytes.";
            return v === BigInt(padding(100).length) ? null : "Count the 0x80 byte and the 8 length bytes too, then round up to a multiple of 64.";
        },
        learned: "The padding depends only on the message length. Anyone can compute it, which is what makes length extension possible.",
        quiz: q("What is stored in the last 8 bytes of the padding?", "The message length in bits", "A random salt", "The first 8 bytes of the hash"),
    },
    {
        id: "h-avalanche",
        world: 0,
        icon: "🌊",
        title: "The avalanche effect",
        story: `Flip one single bit of the input and about half of the 256 output bits change. That is the avalanche effect. Your message is "${AVALANCHE_BASE}".`,
        goal: `Flip exactly one bit of the message so that at least ${AVALANCHE_GOAL} of the 256 hash bits change. Click bits in the lab, then use the hex it shows.`,
        hint: "Most bit flips change about 128 bits. You need an unusually big one, so try different bits until the counter shows 140 or more.",
        lab: "avalanche",
        placeholder: "hex of the changed message",
        solution: () => {
            const base = utf8(AVALANCHE_BASE);
            for (let i = 0; i < base.length * 8; i++) if (avalancheBits(base, i) >= AVALANCHE_GOAL) return hex(flipOne(base, i));
            return "";
        },
        wrong: ["", hex(utf8(AVALANCHE_BASE)), hex(utf8("Hello, Crypto Lab?")), hex(utf8("hello, Crypto Lab!")), "zz", hex(utf8("Hello"))],
        check: (a) => {
            const b = tryHex(norm(a));
            const base = utf8(AVALANCHE_BASE);
            if (!b) return "Give the message as hex.";
            if (b.length !== base.length) return "Keep the same length: change one bit, do not add or remove bytes.";
            let diff = 0;
            let at = 0;
            for (let i = 0; i < b.length; i++) {
                const x = b[i] ^ base[i];
                for (let k = 0; k < 8; k++) if ((x >> k) & 1) {
                    diff++;
                    at = i * 8 + (7 - k);
                }
            }
            if (diff !== 1) return `You changed ${diff} bits. Change exactly one.`;
            const n = avalancheBits(base, at);
            return n >= AVALANCHE_GOAL ? null : `That flip changed ${n} of 256 output bits. You need ${AVALANCHE_GOAL} or more.`;
        },
        learned: "A good hash changes about half the output bits (around 128 of 256) for any one-bit change, with a spread of roughly ±8. Similar inputs look completely unrelated.",
        quiz: q("About how many output bits change when one input bit flips?", "About half of them", "Only 1 or 2", "All of them, every time"),
    },
    {
        id: "h-collision",
        world: 0,
        icon: "🎂",
        title: "Collisions and the birthday bound",
        story: `Two different messages with the same hash are a collision. For an n-bit hash you need only about 2^(n/2) tries, not 2^n. Here the hash is cut to ${COLLISION_BITS} bits so you can do it in your browser.`,
        goal: `Find two different texts whose first ${COLLISION_BITS} hash bits are equal. Write them as text1|text2.`,
        hint: "Press Search. The lab hashes msg-0, msg-1, ... and remembers each hash. Expect about 1,000 tries (2^10).",
        lab: "collision",
        placeholder: "text1|text2",
        solution: () => {
            const c = findCollision(COLLISION_BITS);
            return `${c.a}|${c.b}`;
        },
        wrong: ["a|a", "a|b", "msg-1|msg-2", "|", "hello", "x|y|z", "msg-0|msg-0"],
        check: (a) => {
            const parts = a.split("|");
            if (parts.length !== 2) return "Write exactly two texts separated by |.";
            const [x, y] = parts;
            if (x === y) return "The two texts must be different.";
            if (x.length > 100 || y.length > 100) return "Keep each text under 100 characters.";
            const h1 = truncHash(utf8(x), COLLISION_BITS);
            const h2 = truncHash(utf8(y), COLLISION_BITS);
            return h1 === h2 ? null : `Their ${COLLISION_BITS}-bit hashes differ (${h1.toString(16)} and ${h2.toString(16)}).`;
        },
        learned: "Collisions cost about 2^(n/2) work. That is why SHA-256 (256 bits) gives 128-bit collision security, and why 64-bit hashes are broken.",
        quiz: q("About how many tries to find a collision on a 64-bit hash?", "About 4 billion (2^32)", "About 64", "About 2^64"),
    },
    {
        id: "h-preimage",
        world: 0,
        icon: "🎯",
        title: "Preimage: much harder than a collision",
        story: `A preimage attack must hit one chosen target hash. That costs about 2^n tries, far more than the 2^(n/2) of a collision. The target is the ${PREIMAGE_BITS}-bit hash of a secret word.`,
        goal: `Find any text other than "hello" whose first ${PREIMAGE_BITS} hash bits equal 0x${PREIMAGE_TARGET.toString(16).padStart(4, "0")}.`,
        hint: "Press Search. It needs about 65,000 tries (2^16), so it takes longer than the collision search did.",
        lab: "preimage",
        placeholder: "a text",
        solution: () => findPreimage(PREIMAGE_BITS, PREIMAGE_TARGET).msg,
        wrong: ["hello", "world", "", "0000", "pre-0"],
        check: (a) => {
            if (a === "hello") return "That is the original. Find a different text with the same short hash.";
            if (!a || a.length > 100) return "Type a text under 100 characters.";
            return truncHash(utf8(a), PREIMAGE_BITS) === PREIMAGE_TARGET ? null : "Its short hash is not the target.";
        },
        learned: "Hitting a given hash needs about 2^n tries. Collisions need about 2^(n/2). That gap is why a 16-bit target took far more work than a 20-bit collision.",
        quiz: q("Which is easier for an n-bit hash?", "Finding any collision", "Finding a preimage for a given hash", "They cost the same"),
    },
    {
        id: "h-passwords",
        world: 0,
        icon: "🔑",
        title: "Never store plain SHA-256 passwords",
        story: "A leaked table of SHA-256(password) falls to a lookup of common passwords in seconds, and a GPU tries billions per second. Two fixes: a random salt (so one lookup cannot hit everyone) and a slow key-derivation function.",
        goal: `Make a password record: pbkdf2$<iterations>$<salt in hex>. Use at least ${MIN_ITERATIONS.toLocaleString("en-US")} iterations (OWASP for PBKDF2-HMAC-SHA256) and a random salt of at least ${MIN_SALT_BYTES} bytes.`,
        hint: "Move the iterations slider to 600,000, press New random salt, then use the record the lab builds.",
        lab: "kdf",
        placeholder: "pbkdf2$600000$<32+ hex digits>",
        solution: () => `pbkdf2$${MIN_ITERATIONS}$a1b2c3d4e5f60718293a4b5c6d7e8f90`,
        wrong: ["", "sha256$abc", "pbkdf2$1$a1b2c3d4e5f60718293a4b5c6d7e8f90", "pbkdf2$600000$", "pbkdf2$600000$abcd", "pbkdf2$10000$a1b2c3d4e5f60718293a4b5c6d7e8f90", "pbkdf2$600000$00000000000000000000000000000000", "pbkdf2$600000$xyz"],
        check: (a) => {
            const r = parseRecord(a);
            if (!r) return "Use the form pbkdf2$600000$<hex salt>.";
            if (r.iterations < MIN_ITERATIONS) return `${r.iterations.toLocaleString("en-US")} iterations is too fast. Use at least ${MIN_ITERATIONS.toLocaleString("en-US")}.`;
            if (r.salt.length < MIN_SALT_BYTES) return `A ${r.salt.length}-byte salt is too short. Use at least ${MIN_SALT_BYTES} bytes (32 hex digits).`;
            if (new Set(r.salt).size < 4) return "That salt is not random. Press New random salt.";
            return null;
        },
        learned: "Store salt + a slow KDF output. PBKDF2 is fine with many iterations, but memory-hard functions (Argon2id, scrypt) and bcrypt resist GPUs better. Use a vetted library, never your own.",
        quiz: q("What does a salt prevent?", "One precomputed table cracking every user at once", "Anyone ever guessing the password", "The hash being slow"),
    },
    {
        id: "h-extend",
        world: 0,
        icon: "🧨",
        title: "Length extension attack",
        story: `A server signs messages with SHA-256(secret ‖ message). It signed "${APP_MESSAGE}" (the secret is 12 bytes long). SHA-256's digest is its internal state, so you can keep hashing from it. You never need the secret.`,
        goal: "Forge a message that ends with &admin=true plus a valid MAC. Write it as messageHex:macHex. The lab builds the padding and the new MAC.",
        hint: "In the lab the message and MAC are given. Type &admin=true as the extra text, keep the secret length at 12, then copy the forged message and MAC.",
        lab: "extend",
        placeholder: "messageHex:macHex",
        solution: () => {
            const orig = utf8(APP_MESSAGE);
            const mac = badMac(APP_SECRET, orig);
            const f = lengthExtend(mac, APP_SECRET.length + orig.length, utf8("&admin=true"));
            return `${hex(new Uint8Array([...orig, ...f.appended]))}:${hex(f.forgedMac)}`;
        },
        wrong: ["", ":", hex(utf8(APP_MESSAGE)) + ":" + hex(badMac(APP_SECRET, utf8(APP_MESSAGE))), hex(utf8(APP_MESSAGE + "&admin=true")) + ":" + hex(sha256(utf8(APP_MESSAGE + "&admin=true"))), "zz:zz", hex(utf8("user=admin&coins=1")) + ":" + "00".repeat(32)],
        check: (a) => {
            const [m, t, ...rest] = a.trim().split(":");
            const msg = tryHex(m ?? "");
            const mac = tryHex(t ?? "");
            if (rest.length || !msg || !mac || mac.length !== 32) return "Write messageHex:macHex (the MAC is 32 bytes).";
            const orig = utf8(APP_MESSAGE);
            const glue = padding(APP_SECRET.length + orig.length);
            const head = new Uint8Array([...orig, ...glue]);
            if (msg.length <= head.length || !equalBytes(msg.slice(0, head.length), head)) return "The message must start with the original message and the SHA-256 padding for a 30-byte input.";
            if (!text(msg.slice(head.length)).includes("&admin=true")) return "The part after the padding must contain &admin=true.";
            return equalBytes(badMac(APP_SECRET, msg), mac) ? null : "The server computed a different MAC for this message. Did you use the original MAC as the starting state?";
        },
        learned: "SHA-256(key ‖ msg) lets anyone extend the message, because the digest is the full internal state. HMAC (or SHA-3/BLAKE2 keyed modes) closes this hole.",
        quiz: q("What did the attacker need to know?", "The MAC, the message and the secret's length", "The secret key", "Nothing at all"),
    },
    {
        id: "h-hmac",
        world: 0,
        icon: "🛡",
        title: "Pick the right MAC",
        story: "Three servers authenticate messages. The lab runs the same length-extension attack on each one.",
        goal: "Choose the construction that survives the attack, and that is the standard way to do a MAC from a hash.",
        hint: "Run the attack in the lab on each option. Only one is made so that the outer hash hides the inner state.",
        lab: "macpick",
        placeholder: "hmac, key||msg or msg||key",
        solution: () => "hmac",
        wrong: ["", "key||msg", "msg||key", "sha256", "md5"],
        check: (a) => {
            const v = a.trim().toLowerCase();
            if (v === "hmac") return null;
            if (v === "key||msg") return "That is the broken one. The attack just forged a message against it.";
            if (v === "msg||key") return "The extension attack fails here, but it is not the standard. It also lets any collision in the hash forge messages. Use the real standard.";
            return "Choose one of the three options in the lab.";
        },
        learned: "Use HMAC, with a key that stays secret, and compare MACs in constant time. Never invent a MAC from a bare hash.",
        quiz: q("Why does HMAC resist length extension?", "The outer hash is keyed, so the inner digest is never exposed as state", "It uses a longer hash", "It encrypts the message first"),
    },
];

function flipOne(b: Uint8Array, bit: number): Uint8Array {
    const o = Uint8Array.from(b);
    o[bit >> 3] ^= 0x80 >> (bit & 7);
    return o;
}

const symmetric: Draft[] = [
    {
        id: "s-otp",
        world: 1,
        icon: "🎭",
        title: "XOR and the one-time pad",
        story: `Encrypting with XOR: ciphertext = plaintext ⊕ key. The ciphertext of "ATTACK AT DAWN" is shown. With a truly random key used once, every message of that length is equally likely.`,
        goal: `Find the key (hex) that turns this ciphertext into "${OTP_TARGET}" instead.`,
        hint: "XOR is its own inverse. key = ciphertext ⊕ the message you want. The lab shows each byte.",
        lab: "otp",
        placeholder: "14 bytes as hex",
        solution: () => hex(xor(OTP_CIPHER, utf8(OTP_TARGET))),
        wrong: ["", "00", hex(xor(OTP_CIPHER, utf8("ATTACK AT DAWN"))), hex(OTP_CIPHER), "ff".repeat(14), "zz"],
        check: (a) => {
            const k = tryHex(norm(a));
            if (!k || k.length !== OTP_CIPHER.length) return `Give exactly ${OTP_CIPHER.length} bytes as hex (${OTP_CIPHER.length * 2} digits).`;
            const out = text(xor(OTP_CIPHER, k));
            return out === OTP_TARGET ? null : `That key gives "${out.replace(/[^\x20-\x7e]/g, "·")}".`;
        },
        learned: "A one-time pad is unbreakable only if the key is random, as long as the message and never reused. Any ciphertext can be 'decrypted' to any message by choosing the key, so the ciphertext alone says nothing.",
        quiz: q("What breaks the one-time pad?", "Using the same key twice", "A short message", "Using XOR"),
    },
    {
        id: "s-aes",
        world: 1,
        icon: "🧮",
        title: "AES, one block",
        story: "AES-128 works on 16-byte blocks. Ten rounds of SubBytes, ShiftRows, MixColumns and AddRoundKey scramble the block. Our version is written out in TypeScript and matches the FIPS 197 test vector.",
        goal: `With the key 000102…0f, which plaintext block encrypts to ${AES_TARGET_CIPHER}? Use the lab's Decrypt mode.`,
        hint: "Put the key in, paste the ciphertext, and press Decrypt. Then check it by encrypting again.",
        lab: "aes",
        placeholder: "16 bytes as hex",
        solution: () => "00112233445566778899aabbccddeeff",
        wrong: ["", AES_TARGET_CIPHER, "00".repeat(16), "ff".repeat(16), "00112233445566778899aabbccddeef0", "0011"],
        check: (a) => {
            const p = tryHex(norm(a));
            if (!p || p.length !== 16) return "Give 16 bytes as hex (32 digits).";
            return hex(encryptBlock(AES_KEY, p)) === AES_TARGET_CIPHER ? null : "That block does not encrypt to the target.";
        },
        learned: "A block cipher is a keyed permutation: the same key maps each 16-byte block to exactly one other, and back. How you chain blocks (the mode) decides the security.",
        quiz: q("How big is an AES block?", "16 bytes, whatever the key size", "As big as the key", "1 byte"),
    },
    {
        id: "s-ecb",
        world: 1,
        icon: "🖼",
        title: "ECB shows your picture",
        story: "ECB encrypts every block on its own, so equal plaintext blocks give equal ciphertext blocks. A picture with flat areas stays visible. The lab encrypts a small sun picture in four modes.",
        goal: "Pick a mode whose ciphertext hides the picture: at least 90% of the 16-byte blocks must be different.",
        hint: "Try each mode in the lab and watch the block counter and the picture. Only one does not hide it.",
        lab: "image",
        placeholder: "ecb, cbc, ctr or gcm",
        solution: () => "cbc",
        wrong: ["", "ecb", "ECB", "none", "rot13", "xor"],
        check: (a) => {
            const m = a.trim().toLowerCase() as ImageMode;
            if (!["ecb", "cbc", "ctr", "gcm"].includes(m)) return "Choose ecb, cbc, ctr or gcm.";
            const d = distinctBlocks(encryptImage(m));
            return d.distinct / d.total >= 0.9 ? null : `Only ${d.distinct} of ${d.total} blocks are different. The picture shows through.`;
        },
        learned: "ECB leaks patterns. CBC, CTR and GCM use an IV or nonce so equal blocks look different. GCM also authenticates, so prefer an AEAD mode.",
        quiz: q("What is wrong with ECB?", "Equal plaintext blocks give equal ciphertext blocks", "It is too slow", "It needs a very long key"),
    },
    {
        id: "s-nonce",
        world: 1,
        icon: "♻",
        title: "Nonce reuse: the two-time pad",
        story: "CTR and GCM turn AES into a keystream. If a nonce repeats, the same keystream encrypts two messages, and C1 ⊕ C2 = P1 ⊕ P2. The key cancels out.",
        goal: `You know message 1: "${MSG_1}". Both ciphertexts were made with the same key and nonce. Recover message 2.`,
        hint: "P2 = C1 ⊕ C2 ⊕ P1. The lab does the XOR byte by byte and shows what your guess reveals.",
        lab: "nonce",
        placeholder: "message 2 as text",
        solution: () => MSG_2,
        wrong: ["", MSG_1, "Reply", "I do not know", "Reply: the vault code is now 12345. Enjoy"],
        check: (a) => (a.trim() === MSG_2 ? null : "Not the text. XOR the two ciphertexts, then XOR with message 1 and read the result."),
        learned: "Never reuse a (key, nonce) pair in CTR or GCM. In GCM a repeat also leaks the authentication key. Use random 96-bit nonces only with care, or a counter.",
        quiz: q("What do you get from C1 ⊕ C2 when the keystream repeats?", "P1 ⊕ P2", "The key", "Random noise"),
    },
    {
        id: "s-tamper",
        world: 1,
        icon: "🔧",
        title: "Encryption alone is not enough",
        story: `A payment server decrypts AES-CTR messages without any tag. The ciphertext of "${PAY_ORIGINAL}" is shown. Flipping a ciphertext bit flips the same plaintext bit, so you can edit it without the key.`,
        goal: `Change the ciphertext so the server reads "${PAY_TARGET}". Give the new ciphertext in hex.`,
        hint: "new = old ⊕ (old text ⊕ new text). Only the changed bytes differ. The lab shows the server's reading and a GCM server that rejects the same edit.",
        lab: "tamper",
        placeholder: "ciphertext hex",
        solution: () => hex(xor(PAY_CIPHER, xor(utf8(PAY_ORIGINAL), utf8(PAY_TARGET)))),
        wrong: ["", hex(PAY_CIPHER), "00".repeat(PAY_CIPHER.length), "zz", hex(xor(PAY_CIPHER, xor(utf8(PAY_ORIGINAL), utf8("pay bob $0011"))))],
        check: (a) => {
            const out = ctrServerReads(norm(a));
            if (out === null) return `Give ${PAY_CIPHER.length} bytes as hex.`;
            return out === PAY_TARGET ? null : `The server reads "${out.replace(/[^\x20-\x7e]/g, "·")}".`;
        },
        learned: "Use authenticated encryption (AES-GCM, ChaCha20-Poly1305). The tag makes any change detectable. Encrypt-then-MAC is the older way to get the same.",
        quiz: q("Which mode stops this edit?", "An AEAD such as AES-GCM", "AES-CTR with a longer key", "ECB"),
    },
];

const modular: Draft[] = [
    {
        id: "m-clock",
        world: 2,
        icon: "🕰",
        title: "Clock arithmetic",
        story: "On a clock, 12 and 0 are the same place. That is arithmetic mod 12: you only keep the remainder. All of public-key crypto lives in such number systems.",
        goal: "It is 9 o'clock. What does the 12-hour clock show 1000 hours later? (Answer 1 to 12.)",
        hint: "(9 + 1000) mod 12. Use the lab's clock or divide 1009 by 12 and keep the remainder.",
        lab: "clock",
        placeholder: "1 to 12",
        solution: () => "1",
        wrong: ["", "9", "12", "10", "11", "1000", "0"],
        check: (a) => {
            const v = num(a);
            if (v === null) return "Answer with a number.";
            return v === B_1 ? null : "Not quite. 1009 divided by 12 leaves which remainder?";
        },
        learned: "a mod n is the remainder after dividing by n. Adding and multiplying work as usual, and you may reduce at any step.",
        quiz: q("What is 17 mod 5?", "2", "3", "12"),
    },
    {
        id: "m-modexp",
        world: 2,
        icon: "⚡",
        title: "Fast powers",
        story: "7^222 has about 188 digits, but mod 1009 it is easy: square, reduce, multiply when the next bit is 1. That is square-and-multiply. Only about 2·log2(222) steps.",
        goal: "Compute 7^222 mod 1009.",
        hint: "Use the calculator in the lab. It shows the square-and-multiply steps from the top bit down.",
        lab: "modexp",
        placeholder: "a number below 1009",
        solution: () => String(modpow(B_7, B_222, B_1009)),
        wrong: ["", "0", "1", "7", "222", "1008", "-1"],
        check: (a) => {
            const v = num(a);
            if (v === null) return "Answer with a number.";
            return v === modpow(B_7, B_222, B_1009) ? null : "Not that number. Walk through the steps in the lab.";
        },
        learned: "Square-and-multiply makes huge powers cheap: about two steps per exponent bit. Real RSA and Diffie–Hellman do this with 2048-bit numbers.",
        quiz: q("How many multiplications for an exponent of 256 bits?", "At most about 512", "About 2^256", "About 256^2"),
    },
    {
        id: "m-inverse",
        world: 2,
        icon: "🔁",
        title: "Modular inverse",
        story: "In mod arithmetic you cannot divide, but you can multiply by an inverse: the d with a·d ≡ 1. The extended Euclidean algorithm finds it. RSA needs it for the private key.",
        goal: "Find d with 17 · d ≡ 1 (mod 3120). Give d between 1 and 3119.",
        hint: "Use the lab's Euclid steps with a = 17 and n = 3120, or test numbers until 17·d leaves remainder 1.",
        lab: "inverse",
        placeholder: "d",
        solution: () => String(modinv(B_17, B_3120)),
        wrong: ["", "0", "1", "17", "3120", "2752", "2754", "-367"],
        check: (a) => {
            const v = num(a);
            if (v === null || v < B_1 || v > B_3119) return "Give a whole number from 1 to 3119.";
            return (B_17 * v) % B_3120 === B_1 ? null : `17 · ${v} mod 3120 is ${(B_17 * v) % B_3120}, not 1.`;
        },
        learned: "a has an inverse mod n exactly when gcd(a, n) = 1. The extended Euclidean algorithm finds it quickly even for huge numbers.",
        quiz: q("When has a no inverse mod n?", "When a and n share a factor", "When a is odd", "When n is prime"),
    },
    {
        id: "m-dlog",
        world: 2,
        icon: "🔍",
        title: "The discrete log",
        story: "Going forward is easy: g^x mod p. Going back, finding x from g^x, is the discrete logarithm problem. For tiny p you can try every x. For a 2048-bit p nobody can.",
        goal: "Find x with 5^x ≡ 8 (mod 23).",
        hint: "Try x = 1, 2, 3 ... The lab lists the powers of 5 mod 23.",
        lab: "dlog",
        placeholder: "x",
        solution: () => "6",
        wrong: ["", "0", "1", "8", "23", "5", "7"],
        check: (a) => {
            const v = num(a);
            if (v === null || v < B_0 || v > B_100000) return "Answer with a small whole number.";
            return modpow(B_5, v, B_23) === B_8 ? null : `5^${v} mod 23 is ${modpow(B_5, v, B_23)}, not 8.`;
        },
        learned: "Brute force costs about p steps. That is fine for p = 23 and hopeless for p with 600 digits. Smarter algorithms exist but are still far too slow at 2048 bits.",
        quiz: q("What makes the discrete log hard?", "Computing g^x is easy but undoing it is not", "g^x is hard to compute", "The numbers are secret"),
    },
    {
        id: "m-dh",
        world: 2,
        icon: "🎨",
        title: "Diffie–Hellman: mixing paint",
        story: "Alice and Bob agree on public g = 5 and p = 23. Each keeps a secret and sends g^secret. Mixing paint is easy but un-mixing is not. Eve sees A = 8 and B = 19.",
        goal: "You are Eve. Find the shared secret g^(ab) mod 23 from A = 8 and B = 19.",
        hint: "Find Alice's secret a with 5^a ≡ 8 (you did that before), then compute 19^a mod 23.",
        lab: "dh",
        placeholder: "the shared secret",
        solution: () => String(modpow(DH_B, dlogBrute(DH_G, DH_A, DH_P).x!, DH_P)),
        wrong: ["", "8", "19", "5", "23", "1", "0", "152"],
        check: (a) => {
            const v = num(a);
            if (v === null) return "Answer with a number.";
            const secret = modpow(DH_B, dlogBrute(DH_G, DH_A, DH_P).x!, DH_P);
            return v === secret ? null : "Not the shared secret. Find Alice's a first, then raise B to it.";
        },
        learned: "Both sides compute g^(ab): Alice does B^a, Bob does A^b. An eavesdropper needs a discrete log. Plain DH has no authentication, so a man in the middle can still attack it.",
        quiz: q("What does Eve need to get the shared secret?", "A discrete log, which is hard at real sizes", "Only the public values", "Alice's password"),
    },
    {
        id: "m-bigdh",
        world: 2,
        icon: "🔢",
        title: "Real numbers with BigInt",
        story: "Now with big numbers: p = 2^127 − 1 (a prime) and g = 3. The numbers have 30 to 39 digits. JavaScript's BigInt handles them. This is still a TOY: 127 bits is far too small for real use.",
        goal: "You are Alice with secret a (shown). Bob's public value B is shown. Compute the shared secret B^a mod p, as a decimal number.",
        hint: "Use the lab's BigInt calculator: base B, exponent a, modulus p. It uses square-and-multiply.",
        lab: "bigdh",
        placeholder: "a big decimal number",
        solution: () => String(modpow(BIG_B_PUBLIC, BIG_ALICE, P127)),
        wrong: ["", String(BIG_B_PUBLIC), String(BIG_ALICE), "1", String(modpow(BIG_G, BIG_ALICE, P127)), "12345"],
        check: (a) => {
            const v = num(a);
            if (v === null) return "Write the number in decimal digits.";
            return v === modpow(BIG_B_PUBLIC, BIG_ALICE, P127) ? null : "Not the shared secret. Is the base Bob's public value B?";
        },
        learned: "Real DH uses 2048-bit or larger groups (RFC 7919), or elliptic curves like X25519. Use a vetted library and prefer the curve version.",
        quiz: q("Why is a 127-bit prime unsafe?", "Discrete logs in it are within reach of attackers", "BigInt is slow", "127 is not prime"),
    },
];

const REAL_SUM = realAdd(REAL_A, REAL_P, REAL_Q)!;
const REAL_DBL = realAdd(REAL_A, REAL_P, REAL_P)!;

const curves: Draft[] = [
    {
        id: "e-real-add",
        world: 3,
        icon: "📈",
        title: "Adding points: chord and tangent",
        story: "An elliptic curve is y² = x³ + ax + b. To add P and Q, draw the line through them. It crosses the curve in a third point. Mirror that point over the x axis. That is P + Q.",
        goal: "On y² = x³ − x + 1, add P = (−1, 1) and Q = (0, 1). Give the point as x,y.",
        hint: "The slope is (y2 − y1) / (x2 − x1). Then x3 = m² − x1 − x2 and y3 = m(x1 − x3) − y1. The lab draws it.",
        lab: "real",
        placeholder: "x,y",
        solution: () => `${REAL_SUM.x},${REAL_SUM.y}`,
        wrong: ["", "-1,1", "0,1", "1,1", "0,-1", "2,-1", "1,0"],
        check: (a) => realPoint(a, REAL_SUM),
        learned: "The chord-and-tangent rule makes the curve points a group. Three collinear points sum to O, so P + Q is the mirror of the third crossing.",
        quiz: q("After the line crosses the curve a third time, what do you do?", "Mirror that point over the x axis", "Take it as it is", "Take the midpoint of P and Q"),
    },
    {
        id: "e-real-dbl",
        world: 3,
        icon: "✌",
        title: "Doubling and the point at infinity",
        story: "To add a point to itself, use the tangent line. If the tangent is vertical, or you add P and its mirror −P, the line never meets the curve again. The answer is the point at infinity O, the zero of the group.",
        goal: "On the same curve, double P = (−1, 1). Give 2P as x,y.",
        hint: "The tangent slope is m = (3x² + a) / (2y). Then use the same formulas as before.",
        lab: "real",
        placeholder: "x,y",
        solution: () => `${REAL_DBL.x},${REAL_DBL.y}`,
        wrong: ["", "-1,1", "3,5", "-3,5", "-1,-1", "0,1", "O"],
        check: (a) => realPoint(a, REAL_DBL),
        learned: "P + P uses the tangent. P + (−P) = O, and O + P = P. These rules give associativity too (checked in the tests), so the points form a group.",
        quiz: q("What is P + (−P)?", "The point at infinity O", "P", "The origin (0, 0)"),
    },
    {
        id: "e-field",
        world: 3,
        icon: "🔵",
        title: "Curves over a small field",
        story: "Crypto uses the same curve with numbers mod a prime p. The picture becomes a scatter of dots, but the same addition formulas still work. The curve here is y² = x³ + 2x + 2 over F17.",
        goal: "How many points does the curve have, counting the point at infinity O?",
        hint: "For each x from 0 to 16, check whether x³ + 2x + 2 is a square mod 17. Each square gives 2 points (or 1 if it is 0). The lab lists them.",
        lab: "field",
        placeholder: "a number",
        solution: () => String(allPoints(TOY17).length),
        wrong: ["", "17", "18", "20", "9", "36", "0"],
        check: (a) => {
            const v = num(a);
            if (v === null) return "Answer with a number.";
            return v === BigInt(allPoints(TOY17).length) ? null : "Not the count. Did you include O, and count both y values for each good x?";
        },
        learned: "Hasse's bound says the number of points is within 2√p of p + 1. For P-256 the count is a 256-bit prime n.",
        quiz: q("Why use a field mod p?", "Numbers stay a fixed size and arithmetic is exact", "It makes the curve smoother", "Floating-point is slower"),
    },
    {
        id: "e-scalar",
        world: 3,
        icon: "✖",
        title: "Scalar multiplication",
        story: "k·G means adding G to itself k times. Double-and-add does it in about log2(k) steps, like square-and-multiply. Starting from G = (5, 1), the multiples cycle after 19 steps: 19·G = O.",
        goal: "Compute 13·G on y² = x³ + 2x + 2 over F17 with G = (5, 1). Give x,y.",
        hint: "13 = 1101 in binary. Double and add along the bits, or press the step buttons in the lab.",
        lab: "scalar",
        placeholder: "x,y",
        solution: () => showP(mul(TOY17, B_13, TOY17.G)),
        wrong: ["", "5,1", "16,13", "13,7", "0,6", "O", "13,10"],
        check: (a) => pointIs(a, mul(TOY17, B_13, TOY17.G)),
        learned: "Computing k·G is fast. Recovering k from k·G is the elliptic-curve discrete log problem, and nothing better than about √n work is known for good curves.",
        quiz: q("How many group operations for a 256-bit k?", "About 256 doublings and up to 256 additions", "About 2^256", "About 256²"),
    },
    {
        id: "e-ecdh-toy",
        world: 3,
        icon: "🤝",
        title: "ECDH on a toy curve",
        story: `Alice picks a = ${ECDH_ALICE} and publishes A = a·G. Bob picks b = ${ECDH_BOB} and publishes B = b·G. Both compute the same point: a·B = b·A = ab·G.`,
        goal: `Alice's public key is A = ${showP(mul(TOY17, ECDH_ALICE, TOY17.G)).replace(",", ", ")}. You are Bob with b = ${ECDH_BOB}. Compute the shared point b·A.`,
        hint: "In the lab set a = 6 and b = 11. Read b·A. You can check it equals a·B.",
        lab: "ecdh-toy",
        placeholder: "x,y",
        solution: () => showP(ecdhShared(TOY17, ECDH_BOB, mul(TOY17, ECDH_ALICE, TOY17.G))),
        wrong: ["", "16,13", "5,1", "O", "7,11", "13,10"],
        check: (a) => pointIs(a, ecdhShared(TOY17, ECDH_BOB, mul(TOY17, ECDH_ALICE, TOY17.G))),
        learned: "ECDH is Diffie–Hellman with points. In practice only the x coordinate is used, passed through a KDF such as HKDF.",
        quiz: q("What is the shared secret?", "ab·G", "a·G + b·G", "a + b"),
    },
    {
        id: "e-p256",
        world: 3,
        icon: "🏗",
        title: "ECDH on P-256",
        story: "P-256 (secp256r1) is the curve behind most web ECDH and ECDSA. Same maths, 256-bit numbers. Our BigInt code agrees with Node's crypto and Web Crypto in the tests. This one is real maths with demo keys derived from names. NEVER use keys like that.",
        goal: "You are Alice. Your private key and Bob's public key are in the lab. Give the shared secret: the x coordinate of d·Q as 64 hex digits.",
        hint: "The lab has both keys filled in. Press Compute and copy the shared x.",
        lab: "p256",
        placeholder: "64 hex digits",
        solution: () => p256Shared(),
        wrong: ["", "00".repeat(32), "ff".repeat(32), "6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296", "abc"],
        check: (a) => {
            const v = norm(a);
            if (!/^[0-9a-f]{64}$/.test(v)) return "Give 64 hex digits.";
            return v === p256Shared() ? null : "Not the shared x. Use Alice's private key with Bob's public key.";
        },
        learned: "Always validate that a received point is on the curve, and run the x coordinate through a KDF. Use a vetted library: Web Crypto's ECDH does all of it.",
        quiz: q("What is used as the raw ECDH secret?", "The x coordinate of d·Q", "The private key d", "The hash of both public keys"),
    },
    {
        id: "e-ecdsa",
        world: 3,
        icon: "✍",
        title: "ECDSA signatures",
        story: "To sign hash z with private key d: pick a secret nonce k, compute r = (k·G).x and s = k⁻¹(z + r·d) mod n. Anyone with Q = d·G can verify.",
        goal: `Sign the message "${SIGN_MESSAGE}" with the signer's key (in the lab). Give r:s as hex, and it must verify.`,
        hint: "Type the exact message in the lab, press Sign, then copy r:s. Try changing one letter and watch Verify fail.",
        lab: "ecdsa",
        placeholder: "r:s in hex",
        solution: () => {
            const s = ecdsaSign(P256, toyKey(), sha256(utf8(SIGN_MESSAGE)));
            return `${s.r.toString(16)}:${s.s.toString(16)}`;
        },
        wrong: ["", "1:1", "0:0", "abc", ((): string => { const s = ecdsaSign(P256, toyKey(), sha256(utf8("pay 500 coins to Eve"))); return `${s.r.toString(16)}:${s.s.toString(16)}`; })()],
        check: (a) => {
            const m = /^([0-9a-f]{1,64}):([0-9a-f]{1,64})$/i.exec(a.trim().replace(/\s/g, ""));
            if (!m) return "Write r:s as two hex numbers separated by a colon.";
            const ok = ecdsaVerify(P256, publicKey(P256, toyKey()), sha256(utf8(SIGN_MESSAGE)), { r: BigInt("0x" + m[1]), s: BigInt("0x" + m[2]) });
            return ok ? null : "This signature does not verify for that message and key.";
        },
        learned: "A signature binds a message to a key. Verification needs only the public key. The nonce k must be secret and unique, and in practice comes from RFC 6979 or a good random source.",
        quiz: q("Who can verify an ECDSA signature?", "Anyone with the public key", "Only the signer", "Only someone with the nonce"),
    },
    {
        id: "e-nonce",
        world: 3,
        icon: "💥",
        title: "Reused nonce leaks the private key",
        story: `Two signatures on the toy curve ${TOY_BIG.name} (order 10067) have the same r. So the signer used the same nonce k twice. Messages: "${NONCE_MSG1}" and "${NONCE_MSG2}". Sony lost its PS3 signing key this way in 2010.`,
        goal: "Recover the private key d. Subtract the equations to find k, then solve for d. Give d as a decimal number.",
        hint: "k = (z1 − z2) / (s1 − s2) mod n, then d = (s1·k − z1) / r mod n. The lab has a modular calculator and a step-by-step button.",
        lab: "nonce-leak",
        placeholder: "d",
        solution: () => String(NONCE_D),
        wrong: ["", "0", "1", String(NONCE_K), String(NONCE_SIGS[0].r), String(NONCE_SIGS[0].s), "4322"],
        check: (a) => {
            const v = num(a);
            if (v === null) return "Answer with a decimal number.";
            return v === NONCE_D ? null : "Not the key. Check: does d·G equal the public key shown?";
        },
        learned: "Two signatures with the same nonce reveal the private key with two subtractions and a division. Use deterministic nonces (RFC 6979) or a well-tested library.",
        quiz: q("How to avoid this?", "Derive k deterministically from key and message (RFC 6979)", "Use a longer message", "Sign every message twice"),
    },
    {
        id: "e-x25519",
        world: 3,
        icon: "🐍",
        title: "Curve25519 and X25519",
        story: "X25519 is ECDH on Curve25519, designed by Daniel Bernstein. Keys are 32 bytes, the Montgomery ladder uses only the x coordinate, and there are no invalid-point traps. TLS 1.3 uses it by default. The lab has the RFC 7748 example keys.",
        goal: "Alice's private key and Bob's public key from RFC 7748 section 6.1 are in the lab. Give the 32-byte shared secret in hex.",
        hint: "Press Compute in the lab. It runs the ladder (255 steps of constant-time-style swaps) in BigInt.",
        lab: "x25519",
        placeholder: "64 hex digits",
        solution: () => hex(x25519(X_ALICE, X_BOB_PUB)),
        wrong: ["", hex(X_BOB_PUB), hex(x25519Public(X_ALICE)), "00".repeat(32), "abc"],
        check: (a) => {
            const v = norm(a);
            if (!/^[0-9a-f]{64}$/.test(v)) return "Give 64 hex digits.";
            return v === hex(x25519(X_ALICE, X_BOB_PUB)) ? null : "Not the shared secret.";
        },
        learned: "X25519 is fast and easy to implement safely, which is why it became the default key exchange. Still use a vetted library (libsodium, Web Crypto).",
        quiz: q("What is X25519?", "ECDH on Curve25519 using x coordinates", "A signature scheme", "A hash function"),
    },
];

const ALICE_KEY = () => toyPrivateKey("alice");
const BOB_KEY = () => toyPrivateKey("bob");
export const p256Keys = () => ({ alice: ALICE_KEY(), bobPublic: publicKey(P256, BOB_KEY()) });
function p256Shared(): string {
    const { alice, bobPublic } = p256Keys();
    const S = ecdhShared(P256, alice, bobPublic)!;
    return S.x.toString(16).padStart(64, "0");
}
export { toyKey, toyPrivateKey, sigFromRaw, sigToRaw, add };

const rsaDraft: Draft[] = [
    {
        id: "p-rsa-key",
        world: 4,
        icon: "🔑",
        title: "RSA with tiny primes",
        story: "RSA: pick primes p and q, n = p·q, φ = (p−1)(q−1), a public e, and a private d with e·d ≡ 1 (mod φ). Encrypt with m^e mod n and decrypt with c^d mod n. Here p = 61, q = 53, e = 17. TOY SIZE. Real keys are 2048 bits or more.",
        goal: "Find the private exponent d.",
        hint: "φ = 60 · 52 = 3120. You need the inverse of 17 mod 3120. The lab runs the extended Euclid steps. (Another d, 413, also works because of the Carmichael function, but 2753 is the classic.)",
        lab: "rsa-key",
        placeholder: "d",
        solution: () => String(RSA.d),
        wrong: ["", "17", "3233", "3120", "2752", "1", "0", "-2753"],
        check: (a) => {
            const v = num(a);
            if (v === null || v < B_2 || v >= RSA.n) return "Give a whole number between 2 and n.";
            // d works when m^(e*d) = m for all m; lcm(60, 52) = 780 is enough
            return (RSA.e * v) % B_780 === B_1 ? null : "That d does not undo e. Check: e·d should leave remainder 1 mod 3120.";
        },
        learned: "Security rests on factoring n. With p and q known, d is easy; without them you must factor n. 2048-bit n has no known fast attack, but toy n = 3233 factors by hand.",
        quiz: q("What does RSA security depend on?", "The difficulty of factoring n", "The secrecy of e", "The size of m"),
    },
    {
        id: "p-rsa-pad",
        world: 4,
        icon: "📦",
        title: "Why padding matters",
        story: `Textbook RSA is deterministic: the same message always gives the same ciphertext. So an attacker can encrypt every guess with the public key and compare. A voter's ballot (a number below 3233) was encrypted as c = ${RSA_CIPHER}.`,
        goal: "Recover the ballot number m without the private key, using only n = 3233 and e = 17.",
        hint: "Encrypt every m from 0 up and compare with c. The lab does this for you with the Try all button.",
        lab: "rsa-pad",
        placeholder: "m",
        solution: () => String(RSA_SECRET),
        wrong: ["", "0", "1", String(RSA_CIPHER), "3233", "2753", "1207"],
        check: (a) => {
            const v = num(a);
            if (v === null || v < B_0 || v >= RSA.n) return "Give a whole number below n.";
            return rsaEncrypt(v, RSA) === RSA_CIPHER ? null : `${v}^17 mod 3233 is ${rsaEncrypt(v, RSA)}, not ${RSA_CIPHER}.`;
        },
        learned: "Padding (OAEP for encryption, PSS for signatures) adds randomness and structure, so equal messages encrypt differently and textbook tricks fail. Never use raw RSA. Use a vetted library.",
        quiz: q("What does OAEP add?", "Randomness and structure before encrypting", "A longer key", "A hash of the key"),
    },
    {
        id: "p-issue",
        world: 4,
        icon: "🏭",
        title: "Issue a certificate",
        story: "A certificate says: this public key belongs to this name, signed by an authority. Your toy Issuing CA is ready to sign a leaf certificate for the shop. It is day 1000. The client visits shop.example.",
        goal: `Fill in the names (SAN) and the validity days so that a client accepts the chain for shop.example. Browsers accept at most ${398} days.`,
        hint: "Include shop.example in the names. The certificate must already be valid on day 1000 and last 398 days or less.",
        lab: "issue",
        placeholder: `{"san":["..."],"notBefore":0,"notAfter":0}`,
        solution: () => JSON.stringify({ san: ["shop.example", "www.shop.example"], notBefore: 950, notAfter: 1300 }),
        wrong: ["", "{}", JSON.stringify({ san: ["shop.example"], notBefore: 0, notAfter: 2000 }), JSON.stringify({ san: ["shop.example.evil.test"], notBefore: 900, notAfter: 1200 }), JSON.stringify({ san: ["shop.example"], notBefore: 1100, notAfter: 1300 }), JSON.stringify({ san: ["shop.example"], notBefore: 500, notAfter: 900 }), JSON.stringify({ san: ["*.example"], notBefore: 900, notAfter: 1200 }), "not json"],
        check: (a) => {
            try {
                const o = JSON.parse(a) as { san?: unknown; notBefore?: unknown; notAfter?: unknown };
                if (!Array.isArray(o.san) || !o.san.every((s) => typeof s === "string") || typeof o.notBefore !== "number" || typeof o.notAfter !== "number") return "Use the form from the lab.";
                const leaf = makeLeaf({ san: o.san as string[], notBefore: o.notBefore, notAfter: o.notAfter });
                const problems = validateChain([leaf, INTERMEDIATE, ROOT], "shop.example", TODAY, TRUST_STORE);
                return problems.length ? problems[0] : null;
            } catch {
                return "That is not valid JSON.";
            }
        },
        learned: "A client checks: signatures up the chain, a trusted root, every validity period, the hostname against the SAN list (wildcards cover one label only), CA flags and revocation. Short lifetimes limit damage from a leaked key.",
        quiz: q("Which field does the browser match the hostname against?", "The Subject Alternative Names (SAN)", "The signature", "The issuer"),
    },
    {
        id: "p-pick",
        world: 4,
        icon: "🕵",
        title: "Which chain would a browser accept?",
        story: "A server could send any of these four chains for shop.example. Three are broken in different ways. The lab shows the fields and runs the real signature checks.",
        goal: "Give the letter of the only chain that passes every check.",
        hint: "Run Validate on each chain in the lab and read the problems it lists.",
        lab: "pick",
        placeholder: "A, B, C or D",
        solution: () => "D",
        wrong: ["", "A", "B", "C", "E", "AB"],
        check: (a) => {
            const v = a.trim().toUpperCase();
            const sc = scenarios().find((s) => s.name === v);
            if (!sc) return "Answer with A, B, C or D.";
            const problems = validateChain(sc.chain, "shop.example", TODAY, TRUST_STORE);
            return problems.length ? `Chain ${v} fails: ${problems[0]}` : null;
        },
        learned: "Trust comes from the root store, not from the server. A chain with a lookalike root or a wrong name is rejected, even if every signature inside it is internally consistent.",
        quiz: q("Where does the trust in a certificate chain start?", "In the root certificates stored in your OS or browser", "In the server that sends it", "In the leaf certificate"),
    },
];

const tlsMissions: Draft[] = [
    {
        id: "t-hkdf",
        world: 5,
        icon: "🧬",
        title: "HKDF: turn one secret into many keys",
        story: "HKDF has two steps. Extract: PRK = HMAC(salt, input key material). Expand: output blocks T(i) = HMAC(PRK, T(i−1) ‖ info ‖ i). TLS 1.3 uses it everywhere. Our code passes the RFC 5869 test vectors.",
        goal: "Use the RFC 5869 test case 1 inputs in the lab (IKM, salt, info, L = 42). Give the first 16 bytes of the output as hex.",
        hint: "Press Run in the lab. Copy the first 32 hex digits of the OKM. It starts with 3cb25f25.",
        lab: "hkdf",
        placeholder: "32 hex digits",
        solution: () => hex(hkdfExpand(hkdfExtract(HKDF_SALT, HKDF_IKM), HKDF_INFO, 16)),
        wrong: ["", "077709362c2e32df0ddc3f0dc47bba63", "00".repeat(16), "3cb25f25faacd57a90434f64d0362f2b", "abc"],
        check: (a) => {
            const v = norm(a);
            if (!/^[0-9a-f]{32}$/.test(v)) return "Give 32 hex digits (16 bytes).";
            return v === hex(hkdfExpand(hkdfExtract(HKDF_SALT, HKDF_IKM), HKDF_INFO, 16)) ? null : "Not the OKM. Use the salt, IKM and info exactly as in the lab.";
        },
        learned: "HKDF separates 'concentrate the randomness' (extract) from 'make as many keys as needed' (expand). Different info strings give independent keys.",
        quiz: q("What does HKDF-Expand take?", "A pseudorandom key, an info string and a length", "A password and a salt", "Two public keys"),
    },
    {
        id: "t-hello",
        world: 5,
        icon: "👋",
        title: "ClientHello",
        story: "The first TLS 1.3 message says which versions, groups and signatures the client supports, and carries its key share so the server can reply with the keys in one round trip. A real ClientHello also names the site (SNI).",
        goal: "Build a ClientHello for a normal first visit to shop.example: tick the extensions that are required. Do not tick early_data (0-RTT needs a saved session from an earlier visit).",
        hint: "You need: server_name, supported_versions, key_share, signature_algorithms and supported_groups. The lab shows the bytes.",
        lab: "hello",
        placeholder: "comma-separated names",
        solution: () => REQUIRED_EXTENSIONS.join(","),
        wrong: ["", "server_name", "server_name,supported_versions", "supported_versions,key_share,signature_algorithms,supported_groups", [...REQUIRED_EXTENSIONS, "early_data"].join(","), "key_share,nonsense"],
        check: (a) => {
            const names = a.split(",").map((s) => s.trim()).filter(Boolean);
            const bad = names.find((n) => !(n in EXTENSIONS));
            if (bad) return `"${bad}" is not an extension in this lab.`;
            const missing = REQUIRED_EXTENSIONS.filter((e) => !names.includes(e));
            if (missing.length) return `Missing: ${missing.join(", ")}.`;
            if (names.includes("early_data")) return "early_data needs a pre-shared key from an earlier session. A first visit has none.";
            return null;
        },
        learned: "supported_versions marks TLS 1.3 (the old version field says 1.2 for compatibility). key_share lets the server pick the shared secret right away. Missing key_share forces a HelloRetryRequest and an extra round trip.",
        quiz: q("Why does the ClientHello carry a key_share?", "So the key exchange finishes in one round trip", "To prove who the client is", "To encrypt the certificate"),
    },
    {
        id: "t-secret",
        world: 5,
        icon: "🪜",
        title: "The key schedule",
        story: "TLS 1.3 chains HKDF calls: early secret → handshake secret (mixing in the ECDHE secret) → master secret. Each step derives traffic secrets with labels like \"c hs traffic\", bound to the transcript hash. The lab replays the RFC 8448 example trace.",
        goal: "From the RFC 8448 simple trace, find the server handshake write IV (12 bytes, hex). The lab walks the schedule down to the key and IV.",
        hint: "Follow the chain in the lab: s hs traffic → HKDF-Expand-Label(…, \"iv\", \"\", 12).",
        lab: "schedule",
        placeholder: "24 hex digits",
        solution: () => RFC8448.serverIv,
        wrong: ["", RFC8448.serverKey, "00".repeat(12), RFC8448.serverHs.slice(0, 24), RFC8448.clientHs.slice(0, 24)],
        check: (a) => {
            const v = norm(a);
            if (!/^[0-9a-f]{24}$/.test(v)) return "Give 24 hex digits (12 bytes).";
            const ks = keySchedule(RFC8448.shared, RFC8448.helloHash);
            return v === hex(ks.serverHsKeys.iv) ? null : "Not the IV. Use the server's handshake traffic secret, label \"iv\", length 12.";
        },
        learned: "Every key depends on the whole handshake so far. Change one byte of the transcript and all keys change. Client and server keys differ, and each direction has its own key and IV.",
        quiz: q("Why bind keys to the transcript hash?", "Tampering with the handshake leads to different keys", "To make the keys shorter", "To avoid using HKDF"),
    },
    {
        id: "t-order",
        world: 5,
        icon: "🚦",
        title: "The handshake, in order",
        story: "After ServerHello everything is encrypted. The lab runs a real handshake with X25519, a toy certificate chain, AES-128-GCM records and an ECDSA CertificateVerify. Step through it and look at the packets.",
        goal: "List the four encrypted messages the server sends after ServerHello, in order, separated by commas.",
        hint: "EncryptedExtensions comes first. The server then sends its certificate, proves it owns the key, and finishes. Step through the lab to see them.",
        lab: "handshake",
        placeholder: "Msg1,Msg2,Msg3,Msg4",
        solution: () => serverFlight().join(","),
        wrong: ["", "Certificate,EncryptedExtensions,CertificateVerify,Finished", "EncryptedExtensions,Certificate,Finished,CertificateVerify", "ServerHello,Certificate,CertificateVerify,Finished", "EncryptedExtensions,CertificateVerify,Certificate,Finished", "EncryptedExtensions,Certificate,CertificateVerify"],
        check: (a) => {
            const got = a.split(",").map((s) => s.trim().toLowerCase());
            const want = serverFlight();
            return got.length === want.length && got.every((g, i) => g === want[i].toLowerCase()) ? null : "Not the right order. Step through the handshake again.";
        },
        learned: "The client can send application data after one round trip (1-RTT). With a pre-shared key from an earlier visit, 0-RTT data can go in the first flight, but it can be replayed, so only use it for safe requests.",
        quiz: q("What does the server's CertificateVerify prove?", "It owns the private key of the certificate", "The certificate is not expired", "The client is who it says"),
    },
    {
        id: "t-mitm",
        world: 5,
        icon: "🥸",
        title: "A man in the middle",
        story: "Mallory sits between the client and shop.example. She forwards the real certificate chain, but she does not have its private key. Plain Diffie–Hellman cannot stop her. TLS authenticates the handshake with a signature.",
        goal: "Run the attack in the lab. Name the message where the client aborts.",
        hint: "The client decrypts the Certificate fine (it is public). Which later message needs the private key?",
        lab: "mitm",
        placeholder: "a message name",
        solution: () => mitmFailure(),
        wrong: ["", "Certificate", "ServerHello", "Finished", "ClientHello", "EncryptedExtensions"],
        check: (a) => {
            const v = a.trim().toLowerCase();
            const want = mitmFailure();
            return v === want.toLowerCase() ? null : v === "certificate" ? "The chain itself is valid because Mallory forwards a real one. The client aborts later." : "Not the message. Run the attack and read where it stops.";
        },
        learned: "Certificates are public, so a copy proves nothing. CertificateVerify is a signature over the transcript with the certificate's private key. Without the key, no valid signature, no connection.",
        quiz: q("Why can Mallory not reuse the real certificate?", "She cannot sign CertificateVerify without the private key", "Certificates are secret", "The client never checks it"),
    },
    {
        id: "t-downgrade",
        world: 5,
        icon: "⬇",
        title: "Downgrade protection",
        story: "An attacker tries to push a TLS 1.3 client and server down to TLS 1.2 or older, where old weaknesses exist. If a TLS 1.3 server is made to negotiate an older version, it writes a special marker into the last 8 bytes of ServerHello.random. A TLS 1.3 client that sees it aborts.",
        goal: "Give the 8 marker bytes (hex) for a downgrade to TLS 1.2.",
        hint: "RFC 8446 section 4.1.3: the ASCII text DOWNGRD followed by 01. The lab shows ASCII ↔ hex.",
        lab: "downgrade",
        placeholder: "16 hex digits",
        solution: () => hex(DOWNGRADE_TLS12),
        wrong: ["", hex(DOWNGRADE_TLS11), "00".repeat(8), "4457", "444f574e47524402"],
        check: (a) => {
            const v = norm(a);
            if (v === "downgrd01") return null;
            if (!/^[0-9a-f]{16}$/.test(v)) return "Give 16 hex digits (8 bytes).";
            if (v === hex(DOWNGRADE_TLS12)) return null;
            if (v === hex(DOWNGRADE_TLS11)) return "That ends in 00. It marks a downgrade to TLS 1.1 or below. TLS 1.2 ends in 01.";
            return "Not the marker. It spells DOWNGRD in ASCII.";
        },
        learned: "Because the marker sits inside the signed handshake, an attacker cannot strip it. Together with removing old weak ciphers in TLS 1.3, this makes downgrade attacks like POODLE far harder.",
        quiz: q("Why can the attacker not just remove the marker?", "ServerHello.random is covered by the signed transcript", "It is encrypted with the client's key", "Nobody reads it"),
    },
    {
        id: "t-pfs",
        world: 5,
        icon: "⏳",
        title: "Forward secrecy",
        story: "Eve recorded three old sessions. Years later the server's long-term private key leaks. Sessions 1 and 2 used old RSA key transport: the client encrypted the session secret with the server's RSA key. Session 3 used ephemeral ECDHE, as TLS 1.3 always does.",
        goal: "How many of the three recorded sessions can Eve now decrypt with the leaked key? The lab tries each one.",
        hint: "Click Try in the lab for each session. For ECDHE, the long-term key only signed the handshake. The shared secret came from keys that were thrown away.",
        lab: "pfs",
        placeholder: "0, 1, 2 or 3",
        solution: () => String(pfsReadable()),
        wrong: ["", "0", "1", "3", "all", "none"],
        check: (a) => {
            const v = num(a);
            if (v === null) return "Answer with a number.";
            return v === BigInt(pfsReadable()) ? null : "Not the count. Which sessions' secrets can be rebuilt from the leaked key?";
        },
        learned: "Forward secrecy: a later key leak does not expose past traffic, because each session's key came from throw-away ephemeral keys. TLS 1.3 removed static RSA key exchange altogether.",
        quiz: q("What gives TLS 1.3 forward secrecy?", "A fresh ephemeral key pair for every connection", "A longer certificate", "Encrypting twice"),
    },
];

/** The encrypted server messages after ServerHello, taken from a real run of the simulator. */
export function serverFlight(): string[] {
    return handshake().steps.filter((s) => s.from === "server" && s.secure).map((s) => s.name);
}
export function mitmFailure(): string {
    const h = handshake({ leafKeyName: "mallory key" });
    return clientChecks(h, "shop.example", (c) => validateChain(c, "shop.example", TODAY, TRUST_STORE)).failedAt ?? "none";
}

// ---------- forward secrecy sessions ----------
export type PfsSession = { id: number; kind: "rsa" | "ecdhe"; recorded: string };
export const PFS_SESSIONS: PfsSession[] = [
    { id: 1, kind: "rsa", recorded: "" },
    { id: 2, kind: "rsa", recorded: "" },
    { id: 3, kind: "ecdhe", recorded: "" },
];
/** With the leaked RSA key, can Eve rebuild the session secret? For ECDHE the ephemeral keys are gone. */
export const eveReads = (kind: PfsSession["kind"]): boolean => kind === "rsa";
export const pfsReadable = (): number => PFS_SESSIONS.filter((s) => eveReads(s.kind)).length;

export const missions: Mission[] = rotateQuiz([...hashes, ...symmetric, ...modular, ...curves, ...rsaDraft, ...tlsMissions]);

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);

export { P256, TOY17, TOY_BIG, DOWNGRADE_TLS12, gcmDecrypt, bigFromBytes, MAC_SCHEMES, ecdsaSignWithK, REUSED, type ExtName };
