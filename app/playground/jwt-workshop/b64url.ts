// base64url as used by JWS (RFC 7515 section 2 and appendix C): the URL-safe alphabet (- and _ instead of + and /)
// and no "=" padding. The decoder is strict: it rejects padding, other alphabets, whitespace, impossible lengths
// and non-zero spare bits, so one byte string has exactly one valid spelling.

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const LOOKUP: Record<string, number> = {};
for (let i = 0; i < ALPHABET.length; i++) LOOKUP[ALPHABET[i]] = i;

export function bytesToB64url(bytes: Uint8Array): string {
    let out = "";
    let i = 0;
    for (; i + 2 < bytes.length; i += 3) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
        out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63] + ALPHABET[(n >> 6) & 63] + ALPHABET[n & 63];
    }
    const rest = bytes.length - i;
    if (rest === 1) {
        const n = bytes[i] << 16;
        out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    } else if (rest === 2) {
        const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
        out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63] + ALPHABET[(n >> 6) & 63];
    }
    return out;
}

/** Returns null when the text is not valid unpadded base64url. */
export function b64urlToBytes(text: string): Uint8Array | null {
    const len = text.length;
    if (len % 4 === 1) return null;
    const out = new Uint8Array(Math.floor((len * 3) / 4));
    let o = 0;
    let i = 0;
    for (; i + 3 < len; i += 4) {
        const a = LOOKUP[text[i]], b = LOOKUP[text[i + 1]], c = LOOKUP[text[i + 2]], d = LOOKUP[text[i + 3]];
        if (a === undefined || b === undefined || c === undefined || d === undefined) return null;
        const n = (a << 18) | (b << 12) | (c << 6) | d;
        out[o++] = (n >> 16) & 255;
        out[o++] = (n >> 8) & 255;
        out[o++] = n & 255;
    }
    const rest = len - i;
    if (rest === 2) {
        const a = LOOKUP[text[i]], b = LOOKUP[text[i + 1]];
        if (a === undefined || b === undefined) return null;
        if ((b & 15) !== 0) return null; // spare bits must be zero
        out[o++] = (a << 2) | (b >> 4);
    } else if (rest === 3) {
        const a = LOOKUP[text[i]], b = LOOKUP[text[i + 1]], c = LOOKUP[text[i + 2]];
        if (a === undefined || b === undefined || c === undefined) return null;
        if ((c & 3) !== 0) return null;
        out[o++] = (a << 2) | (b >> 4);
        out[o++] = ((b & 15) << 4) | (c >> 2);
    }
    return out;
}

const encoder = new TextEncoder();

export const utf8 = (s: string): Uint8Array => encoder.encode(s);

/** Text to base64url (UTF-8 first, so "é" and emoji work). */
export const encodeText = (s: string): string => bytesToB64url(utf8(s));

/** base64url to text. Null when the base64url is bad or the bytes are not valid UTF-8. */
export function decodeText(text: string): string | null {
    const bytes = b64urlToBytes(text);
    if (!bytes) return null;
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
        return null;
    }
}
