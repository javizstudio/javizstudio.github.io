// XOR, one-time pad, nonce reuse and malleability demos.

import { concat, fromHex, hex, tryHex, utf8, text, xor } from "./bytes";
import { cbcEncrypt, ctrEncrypt, ctrXor, ecbEncrypt, gcmDecrypt, gcmEncrypt } from "./aes";

export const OTP_PLAIN = "ATTACK AT DAWN";
export const OTP_TARGET = "RETREAT AT 6AM";
export const OTP_KEY = fromHex("1f4a03c85e92b6d7a1306fe4c859");
export const OTP_CIPHER = xor(utf8(OTP_PLAIN), OTP_KEY);

export const LAB_KEY = fromHex("2b7e151628aed2a6abf7158809cf4f3c"); // the FIPS 197 example key, a toy
export const NONCE_REUSE_NONCE = fromHex("000102030405060708090a0b");
export const MSG_1 = "Dear Bob, your PIN is 4821. Keep it safe!";
export const MSG_2 = "Reply: the vault code is now 90417. Enjoy";
export const REUSED = { c1: ctrEncrypt(LAB_KEY, NONCE_REUSE_NONCE, utf8(MSG_1)), c2: ctrEncrypt(LAB_KEY, NONCE_REUSE_NONCE, utf8(MSG_2)) };

export const PAY_NONCE = fromHex("a0a1a2a3a4a5a6a7a8a9aaab");
export const PAY_ORIGINAL = "pay bob $0010";
export const PAY_TARGET = "pay bob $9910";
export const PAY_CIPHER = ctrEncrypt(LAB_KEY, PAY_NONCE, utf8(PAY_ORIGINAL));
export const payTag = gcmEncrypt(LAB_KEY, PAY_NONCE, utf8(PAY_ORIGINAL));

/** What the CTR server (no tag) shows after it decrypts whatever you send. */
export const ctrServerReads = (cipherHex: string): string | null => {
    const c = tryHex(cipherHex);
    return c && c.length === PAY_CIPHER.length ? text(ctrEncrypt(LAB_KEY, PAY_NONCE, c)) : null;
};
/** The GCM server rejects any change. */
export const gcmServerReads = (cipherHex: string): string | null => {
    const c = tryHex(cipherHex);
    if (!c) return null;
    const p = gcmDecrypt(LAB_KEY, PAY_NONCE, c, payTag.tag);
    return p ? text(p) : null;
};

// ---------- ECB penguin ----------

export const IMG_W = 64;
export const IMG_H = 64;
/** A 64x64 picture of a happy face, 1 byte per pixel, made of big flat areas (like the famous ECB penguin). */
export function sunImage(): Uint8Array {
    const px = new Uint8Array(IMG_W * IMG_H);
    for (let y = 0; y < IMG_H; y++)
        for (let x = 0; x < IMG_W; x++) {
            const dx = x - 31.5;
            const dy = y - 31.5;
            const r = Math.hypot(dx, dy);
            let v = 255;
            if (r < 18) v = 90;
            else if (r < 23) v = 170;
            if (r < 18 && Math.abs(Math.abs(dx) - 7) < 3.6 && Math.abs(dy + 6) < 3.6) v = 255;
            if (r < 13 && dy > 5 && dy < 10) v = 255;
            px[y * IMG_W + x] = v;
        }
    return px;
}

export type ImageMode = "ecb" | "cbc" | "ctr" | "gcm";
export const IMAGE_KEY = fromHex("000102030405060708090a0b0c0d0e0f");

/** Encrypt the picture's bytes in the given mode. Same length out as in. */
export function encryptImage(mode: ImageMode, px: Uint8Array = sunImage()): Uint8Array {
    const iv = fromHex("f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff");
    if (mode === "ecb") return ecbEncrypt(IMAGE_KEY, px);
    if (mode === "cbc") return cbcEncrypt(IMAGE_KEY, iv, px);
    if (mode === "ctr") return ctrEncrypt(IMAGE_KEY, iv.slice(0, 12), px);
    return gcmEncrypt(IMAGE_KEY, iv.slice(0, 12), px).ciphertext;
}

export function distinctBlocks(b: Uint8Array): { distinct: number; total: number } {
    const set = new Set<string>();
    for (let i = 0; i < b.length; i += 16) set.add(hex(b.subarray(i, i + 16)));
    return { distinct: set.size, total: Math.ceil(b.length / 16) };
}

export { concat, ctrXor };
