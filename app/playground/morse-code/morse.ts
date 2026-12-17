// International Morse code (ITU-R M.1677-1): the table, timing rules, Farnsworth spacing,
// text <-> Morse conversion and the layout of the alphabet tree. Pure functions, no React.

/** Letters, digits and the punctuation marks listed in ITU-R M.1677-1. */
export const CODE: Record<string, string> = {
    A: ".-",
    B: "-...",
    C: "-.-.",
    D: "-..",
    E: ".",
    F: "..-.",
    G: "--.",
    H: "....",
    I: "..",
    J: ".---",
    K: "-.-",
    L: ".-..",
    M: "--",
    N: "-.",
    O: "---",
    P: ".--.",
    Q: "--.-",
    R: ".-.",
    S: "...",
    T: "-",
    U: "..-",
    V: "...-",
    W: ".--",
    X: "-..-",
    Y: "-.--",
    Z: "--..",
    "0": "-----",
    "1": ".----",
    "2": "..---",
    "3": "...--",
    "4": "....-",
    "5": ".....",
    "6": "-....",
    "7": "--...",
    "8": "---..",
    "9": "----.",
    ".": ".-.-.-",
    ",": "--..--",
    ":": "---...",
    "?": "..--..",
    "'": ".----.",
    "-": "-....-",
    "/": "-..-.",
    "(": "-.--.",
    ")": "-.--.-",
    '"': ".-..-.",
    "=": "-...-",
    "+": ".-.-.",
    "@": ".--.-.",
};

export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const DIGITS = "0123456789";
export const PUNCTUATION = ".,:?'-/()\"=+@";

/** Prosigns are sent as one run, with no letter gap inside. */
export const PROSIGNS: Record<string, { code: string; meaning: string }> = {
    SOS: { code: "...---...", meaning: "Distress call. It does not stand for any words." },
    AR: { code: ".-.-.", meaning: "End of message." },
    SK: { code: "...-.-", meaning: "End of contact. The last thing you send." },
    BT: { code: "-...-", meaning: "Break. A new paragraph." },
};

const REVERSE: Record<string, string> = {};
for (const [ch, code] of Object.entries(CODE)) {
    // "+" and "=" are also the prosigns AR and BT; the plain characters win when decoding.
    REVERSE[code] = ch;
}

export const charForCode = (code: string): string | undefined => REVERSE[code];

// ---------- timing ----------

/** One unit (the length of a dot) in milliseconds. PARIS is 50 units, so wpm = 1200 / unit. */
export const unitMs = (wpm: number) => 1200 / wpm;
export const wpmForUnit = (unit: number) => 1200 / unit;

export type Timing = { unit: number; letterGap: number; wordGap: number };

/**
 * Standard timing, or Farnsworth timing when the overall speed is lower than the character speed.
 * Farnsworth keeps the letters fast and stretches only the gaps between letters and words.
 * Extra time per PARIS word: ta = 60000 / overall - 37200 / charSpeed (ms). The 19 gap units of the
 * word share it: a letter gap gets 3/19 of it and a word gap 7/19.
 */
export function timing(charWpm: number, overallWpm?: number): Timing {
    const unit = unitMs(charWpm);
    if (!overallWpm || overallWpm >= charWpm) return { unit, letterGap: 3 * unit, wordGap: 7 * unit };
    const ta = 60000 / overallWpm - 37200 / charWpm;
    return { unit, letterGap: (3 * ta) / 19, wordGap: (7 * ta) / 19 };
}

// ---------- text <-> morse ----------

export type Token = { label: string; code: string };

/** Splits text into words of tokens. Prosigns are written <AR>, <SOS>, <SK>, <BT>. Unknown characters are skipped. */
export function tokenize(text: string): Token[][] {
    const words: Token[][] = [];
    let cur: Token[] = [];
    for (const m of text.toUpperCase().matchAll(/<([A-Z]+)>|(\s+)|(.)/g)) {
        if (m[2]) {
            if (cur.length) words.push(cur);
            cur = [];
        } else if (m[1]) {
            const p = PROSIGNS[m[1]];
            if (p) cur.push({ label: m[1], code: p.code });
        } else if (m[3]) {
            const c = CODE[m[3]];
            if (c) cur.push({ label: m[3], code: c });
        }
    }
    if (cur.length) words.push(cur);
    return words;
}

/** Characters in the text that Morse has no sign for (letters are shown in upper case). */
export function unsupported(text: string): string[] {
    const bad = new Set<string>();
    for (const m of text.toUpperCase().matchAll(/<([A-Z]+)>|(\s+)|(.)/g)) {
        if (m[1] && !PROSIGNS[m[1]]) bad.add(`<${m[1]}>`);
        else if (m[3] && !CODE[m[3]]) bad.add(m[3]);
    }
    return [...bad];
}

/** "SOS NOW" -> "... --- ... / -. --- .--": letters split by one space, words by " / ". */
export function encodeText(text: string): string {
    return tokenize(text)
        .map((w) => w.map((t) => t.code).join(" "))
        .join(" / ");
}

/** Reads dots and dashes back as text. Unknown groups become "?". Accepts · • for dots and − – for dashes. */
export function decodeMorse(morse: string): string {
    const clean = morse.replace(/[·•]/g, ".").replace(/[−–—_]/g, "-");
    return clean
        .trim()
        .split(/\s*\/\s*|\s{3,}/)
        .map((w) =>
            w
                .trim()
                .split(/\s+/)
                .filter(Boolean)
                .map((g) => REVERSE[g] ?? "?")
                .join(""),
        )
        .filter((w) => w.length)
        .join(" ");
}

export type Seg = { on: boolean; ms: number };

/** The on/off pattern for a text. There is no gap after the last sign. */
export function schedule(text: string, t: Timing): Seg[] {
    const segs: Seg[] = [];
    tokenize(text).forEach((word, wi) => {
        if (wi > 0) segs.push({ on: false, ms: t.wordGap });
        word.forEach((tok, ti) => {
            if (ti > 0) segs.push({ on: false, ms: t.letterGap });
            [...tok.code].forEach((sym, si) => {
                if (si > 0) segs.push({ on: false, ms: t.unit });
                segs.push({ on: true, ms: sym === "." ? t.unit : 3 * t.unit });
            });
        });
    });
    return segs;
}

export const totalMs = (segs: Seg[]) => segs.reduce((a, s) => a + s.ms, 0);

// ---------- alphabet tree ----------

export type TreeNode = { code: string; char: string | null; depth: number; slot: number };

/** The tree for signs up to maxDepth long. A dot goes left, a dash goes right. slot is the left-to-right position. */
export function treeNodes(maxDepth = 4): TreeNode[] {
    const out: TreeNode[] = [];
    let slot = 0;
    const walk = (code: string) => {
        if (code.length < maxDepth) walk(code + ".");
        const ch = code ? REVERSE[code] : undefined;
        out.push({ code, char: ch && /[A-Z0-9]/.test(ch) ? ch : null, depth: code.length, slot: slot++ });
        if (code.length < maxDepth) walk(code + "-");
    };
    walk("");
    return out;
}
