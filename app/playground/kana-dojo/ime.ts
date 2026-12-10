// IME-style converter: type romaji, get kana.
//   "kya" -> きゃ, "nn" -> ん, "kka" -> っか, "-" -> ー. Works for hiragana and katakana.
//   While you type, an unfinished piece (like "k" or "ky") waits in `pending`.

import { ROWS, toKata, type Script } from "./kana";

/** Extra spellings people type: kunrei style (si, ti, tu, hu), wo, small kana (x or l prefix) */
const ALIASES: Record<string, string> = {
    wo: "を", si: "し", ti: "ち", tu: "つ", hu: "ふ", zi: "じ", di: "ぢ", du: "づ",
    sya: "しゃ", syu: "しゅ", syo: "しょ", tya: "ちゃ", tyu: "ちゅ", tyo: "ちょ", cya: "ちゃ", cyu: "ちゅ", cyo: "ちょ",
    zya: "じゃ", zyu: "じゅ", zyo: "じょ", jya: "じゃ", jyu: "じゅ", jyo: "じょ",
    dya: "ぢゃ", dyu: "ぢゅ", dyo: "ぢょ",
};
const SMALL: Record<string, string> = { a: "ぁ", i: "ぃ", u: "ぅ", e: "ぇ", o: "ぉ", ya: "ゃ", yu: "ゅ", yo: "ょ", tu: "っ", tsu: "っ", wa: "ゎ" };

function buildTable(): Record<string, string> {
    const t: Record<string, string> = {};
    for (const row of ROWS) row.hira.forEach((h, i) => (t[row.romaji[i]] = h));
    // ぢ, づ and を share their romaji with じ, ず and お, so the plain spelling goes to the common kana
    t["ji"] = "じ";
    t["zu"] = "ず";
    t["o"] = "お";
    t["n"] = "ん";
    Object.assign(t, ALIASES);
    for (const [k, v] of Object.entries(SMALL)) {
        t["x" + k] = v;
        t["l" + k] = v;
    }
    t["xtsu"] = "っ";
    t["ltsu"] = "っ";
    return t;
}
export const IME_TABLE = buildTable();
const PREFIXES = new Set<string>();
for (const key of Object.keys(IME_TABLE)) for (let i = 1; i < key.length; i++) PREFIXES.add(key.slice(0, i));

const VOWELS = "aiueo";
const DOUBLING = "bcdfghjkmpqrstvwxz";

export type Converted = { text: string; pending: string };

/** Convert romaji to kana. With `final`, a lone n at the end becomes ん. */
export function convert(input: string, script: Script = "hira", final = false): Converted {
    const s = input.toLowerCase();
    let out = "";
    let pending = "";
    let i = 0;
    while (i < s.length) {
        const c = s[i];
        if (c === "-") {
            out += "ー";
            i++;
            continue;
        }
        // small っ: a doubled consonant (kk, ss, tt...) or "tch"
        if (DOUBLING.includes(c) && (s[i + 1] === c || (c === "t" && s.slice(i + 1, i + 3) === "ch"))) {
            out += "っ";
            i++;
            continue;
        }
        if (c === "n") {
            const next = s[i + 1];
            if (next === undefined) {
                if (final) {
                    out += "ん";
                    i++;
                } else {
                    pending = "n";
                    i = s.length;
                }
                continue;
            }
            if (next === "'") {
                out += "ん";
                i += 2;
                continue;
            }
            if (next === "n") {
                const after = s[i + 2];
                // "nn" alone is ん. Before a vowel or y it is ん plus the start of the next sound ("nna" = んな).
                if (after !== undefined && (VOWELS.includes(after) || after === "y")) {
                    out += "ん";
                    i += 1;
                } else {
                    out += "ん";
                    i += 2;
                }
                continue;
            }
            if (!VOWELS.includes(next) && next !== "y") {
                out += "ん";
                i++;
                continue;
            }
        }
        let hit = false;
        for (let len = Math.min(4, s.length - i); len >= 1; len--) {
            const piece = s.slice(i, i + len);
            const kana = IME_TABLE[piece];
            if (kana !== undefined) {
                out += kana;
                i += len;
                hit = true;
                break;
            }
        }
        if (hit) continue;
        const rest = s.slice(i);
        if (PREFIXES.has(rest)) {
            pending = rest;
            break;
        }
        out += c; // not a sound: keep the letter so the learner sees the mistake
        i++;
    }
    return { text: script === "kata" ? toKata(out) : out, pending };
}

/** True when the whole input became kana, with nothing left over */
export function isComplete(input: string, script: Script): boolean {
    const r = convert(input, script, true);
    return input.length > 0 && r.pending === "" && r.text.length > 0 && [...r.text].every((c) => c >= "\u3041" && c <= "\u30ff");
}

/** What the learner sees in the box: kana so far, then the unfinished letters */
export function display(input: string, script: Script): string {
    const r = convert(input, script, false);
    return r.text + r.pending;
}
