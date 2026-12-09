// Wallet ideas: seed words as a backup of randomness, and a tiny "HD wallet" that derives many keys from one seed.
// Checked against: BIP 39 https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki (licence: MIT, checked 2025)
//   BIP 32 https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki
// SIMPLIFICATIONS, all on purpose:
//   - This is NOT BIP 39. The word list has only 64 words (6 bits per word, the real list has 2048 words and 11 bits per word).
//     A real 12-word phrase has 128 bits of randomness plus a 4-bit checksum. Our toy phrase has 64 bits plus a 2-bit checksum.
//     We do not ship the real list: it is 2048 words and our demo only needs the idea.
//   - The seed uses PBKDF2 with SHA-256 (BIP 39 uses HMAC-SHA512), and child keys use a plain HMAC (BIP 32 uses elliptic curve maths).
//   - NEVER use these functions to protect real money. A 64-bit seed is far too small.

import { bigFromBytes, concat, hex, utf8 } from "../crypto-lab/bytes";
import { hmacSha256, pbkdf2Sha256, sha256 } from "../crypto-lab/sha256";
import { hash160 } from "./encoding";
import { CURVE_ORDER, publicKeyBytes } from "./secp256k1";
import { base58CheckEncode } from "./encoding";

export const TOY_WORDS = [
    "apple", "bridge", "candle", "dragon", "eagle", "forest", "garden", "harbor", "island", "jungle", "kettle", "lantern", "meadow", "needle", "orchard", "pillow",
    "quartz", "river", "saddle", "tunnel", "umbrella", "valley", "willow", "yellow", "anchor", "basket", "castle", "desert", "engine", "feather", "glacier", "hammer",
    "iron", "jacket", "kitten", "ladder", "marble", "nectar", "ocean", "pepper", "quiver", "rocket", "silver", "thunder", "uncle", "violet", "window", "zebra",
    "amber", "breeze", "cactus", "donkey", "ember", "falcon", "goblin", "helmet", "ivory", "jigsaw", "koala", "lemon", "magnet", "nutmeg", "otter", "puzzle",
] as const;

export const ENTROPY_BYTES = 8; // 64 bits
const CHECKSUM_BITS = 2; // ENT / 32, as in BIP 39

const bitsOf = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(2).padStart(8, "0")).join("");

export function entropyToWords(entropy: Uint8Array): string[] {
    if (entropy.length !== ENTROPY_BYTES) throw new Error("The toy wallet needs exactly 8 bytes of entropy");
    const bits = bitsOf(entropy) + bitsOf(sha256(entropy)).slice(0, CHECKSUM_BITS);
    const words: string[] = [];
    for (let i = 0; i < bits.length; i += 6) words.push(TOY_WORDS[parseInt(bits.slice(i, i + 6), 2)]);
    return words;
}

export type WordsResult = { ok: true; entropy: Uint8Array } | { ok: false; reason: "count" | "unknown-word" | "checksum" };

export function wordsToEntropy(words: string[]): WordsResult {
    if (words.length !== 11) return { ok: false, reason: "count" };
    let bits = "";
    for (const w of words) {
        const i = (TOY_WORDS as readonly string[]).indexOf(w.trim().toLowerCase());
        if (i < 0) return { ok: false, reason: "unknown-word" };
        bits += i.toString(2).padStart(6, "0");
    }
    const entropy = Uint8Array.from({ length: ENTROPY_BYTES }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
    return bitsOf(sha256(entropy)).slice(0, CHECKSUM_BITS) === bits.slice(64) ? { ok: true, entropy } : { ok: false, reason: "checksum" };
}

/** The toy "seed": a slow hash of the words (so guessing is slower). */
export const seedFromWords = (words: string[], passphrase = ""): Uint8Array => pbkdf2Sha256(utf8(words.join(" ")), utf8("toy-mnemonic" + passphrase), 256, 32);

/** The idea of an HD wallet: one seed, any number of child keys, the same ones every time. */
export function childKey(seed: Uint8Array, index: number): bigint {
    const raw = bigFromBytes(hmacSha256(seed, concat(utf8("child-"), Uint8Array.of(index & 255))));
    return (raw % (CURVE_ORDER - BigInt("1"))) + BigInt("1");
}

export const childAddress = (seed: Uint8Array, index: number): string => base58CheckEncode(0x00, hash160(publicKeyBytes(childKey(seed, index))));

export const entropyHex = (e: Uint8Array): string => hex(e);
