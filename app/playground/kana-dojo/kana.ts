// Kana Dojo: the kana tables, with no React, so the tests can run them.
//   Hiragana is typed out row by row. Katakana is the same list shifted by 0x60 in Unicode.
//   Romaji is Hepburn (shi, chi, tsu, fu, ji).

export type Script = "hira" | "kata";
export type Group = "basic" | "dakuten" | "handakuten" | "yoon";

export type Row = { id: string; name: string; group: Group; hira: string[]; romaji: string[] };

export const ROWS: Row[] = [
    { id: "a", name: "a row", group: "basic", hira: ["あ", "い", "う", "え", "お"], romaji: ["a", "i", "u", "e", "o"] },
    { id: "k", name: "k row", group: "basic", hira: ["か", "き", "く", "け", "こ"], romaji: ["ka", "ki", "ku", "ke", "ko"] },
    { id: "s", name: "s row", group: "basic", hira: ["さ", "し", "す", "せ", "そ"], romaji: ["sa", "shi", "su", "se", "so"] },
    { id: "t", name: "t row", group: "basic", hira: ["た", "ち", "つ", "て", "と"], romaji: ["ta", "chi", "tsu", "te", "to"] },
    { id: "n", name: "n row", group: "basic", hira: ["な", "に", "ぬ", "ね", "の"], romaji: ["na", "ni", "nu", "ne", "no"] },
    { id: "h", name: "h row", group: "basic", hira: ["は", "ひ", "ふ", "へ", "ほ"], romaji: ["ha", "hi", "fu", "he", "ho"] },
    { id: "m", name: "m row", group: "basic", hira: ["ま", "み", "む", "め", "も"], romaji: ["ma", "mi", "mu", "me", "mo"] },
    { id: "y", name: "y row", group: "basic", hira: ["や", "ゆ", "よ"], romaji: ["ya", "yu", "yo"] },
    { id: "r", name: "r row", group: "basic", hira: ["ら", "り", "る", "れ", "ろ"], romaji: ["ra", "ri", "ru", "re", "ro"] },
    { id: "w", name: "w row and ん", group: "basic", hira: ["わ", "を", "ん"], romaji: ["wa", "o", "n"] },
    { id: "g", name: "g row (が)", group: "dakuten", hira: ["が", "ぎ", "ぐ", "げ", "ご"], romaji: ["ga", "gi", "gu", "ge", "go"] },
    { id: "z", name: "z row (ざ)", group: "dakuten", hira: ["ざ", "じ", "ず", "ぜ", "ぞ"], romaji: ["za", "ji", "zu", "ze", "zo"] },
    { id: "d", name: "d row (だ)", group: "dakuten", hira: ["だ", "ぢ", "づ", "で", "ど"], romaji: ["da", "ji", "zu", "de", "do"] },
    { id: "b", name: "b row (ば)", group: "dakuten", hira: ["ば", "び", "ぶ", "べ", "ぼ"], romaji: ["ba", "bi", "bu", "be", "bo"] },
    { id: "p", name: "p row (ぱ)", group: "handakuten", hira: ["ぱ", "ぴ", "ぷ", "ぺ", "ぽ"], romaji: ["pa", "pi", "pu", "pe", "po"] },
    { id: "ky", name: "kya row (きゃ)", group: "yoon", hira: ["きゃ", "きゅ", "きょ"], romaji: ["kya", "kyu", "kyo"] },
    { id: "sh", name: "sha row (しゃ)", group: "yoon", hira: ["しゃ", "しゅ", "しょ"], romaji: ["sha", "shu", "sho"] },
    { id: "ch", name: "cha row (ちゃ)", group: "yoon", hira: ["ちゃ", "ちゅ", "ちょ"], romaji: ["cha", "chu", "cho"] },
    { id: "ny", name: "nya row (にゃ)", group: "yoon", hira: ["にゃ", "にゅ", "にょ"], romaji: ["nya", "nyu", "nyo"] },
    { id: "hy", name: "hya row (ひゃ)", group: "yoon", hira: ["ひゃ", "ひゅ", "ひょ"], romaji: ["hya", "hyu", "hyo"] },
    { id: "my", name: "mya row (みゃ)", group: "yoon", hira: ["みゃ", "みゅ", "みょ"], romaji: ["mya", "myu", "myo"] },
    { id: "ry", name: "rya row (りゃ)", group: "yoon", hira: ["りゃ", "りゅ", "りょ"], romaji: ["rya", "ryu", "ryo"] },
    { id: "gy", name: "gya row (ぎゃ)", group: "yoon", hira: ["ぎゃ", "ぎゅ", "ぎょ"], romaji: ["gya", "gyu", "gyo"] },
    { id: "j", name: "ja row (じゃ)", group: "yoon", hira: ["じゃ", "じゅ", "じょ"], romaji: ["ja", "ju", "jo"] },
    { id: "by", name: "bya row (びゃ)", group: "yoon", hira: ["びゃ", "びゅ", "びょ"], romaji: ["bya", "byu", "byo"] },
    { id: "py", name: "pya row (ぴゃ)", group: "yoon", hira: ["ぴゃ", "ぴゅ", "ぴょ"], romaji: ["pya", "pyu", "pyo"] },
];

/** Kana that share their romaji with another kana (を/お, ぢ/じ, づ/ず). They are taught, but never asked "romaji to kana". */
export const DUPES = new Set(["を", "ぢ", "づ"]);

/** Hiragana to katakana: the two blocks are 0x60 apart. ー stays ー. */
export function toKata(s: string): string {
    return [...s].map((c) => (c >= "\u3041" && c <= "\u3096" ? String.fromCharCode(c.charCodeAt(0) + 0x60) : c)).join("");
}
export function toHira(s: string): string {
    return [...s].map((c) => (c >= "\u30a1" && c <= "\u30f6" ? String.fromCharCode(c.charCodeAt(0) - 0x60) : c)).join("");
}

export type Kana = { ch: string; script: Script; romaji: string; row: string; group: Group; dupe: boolean };

export const KANA: Kana[] = ROWS.flatMap((row) =>
    (["hira", "kata"] as Script[]).flatMap((script) =>
        row.hira.map((h, i) => ({
            ch: script === "hira" ? h : toKata(h),
            script,
            romaji: row.romaji[i],
            row: row.id,
            group: row.group,
            dupe: DUPES.has(h),
        })),
    ),
);
export const KANA_BY_CH = new Map(KANA.map((k) => [k.ch, k]));
export const kanaOf = (ch: string): Kana => {
    const k = KANA_BY_CH.get(ch);
    if (!k) throw new Error(`unknown kana ${ch}`);
    return k;
};
export const rowChars = (rowId: string, script: Script): string[] => KANA.filter((k) => k.row === rowId && k.script === script).map((k) => k.ch);
export const groupChars = (group: Group, script: Script): string[] => KANA.filter((k) => k.group === group && k.script === script).map((k) => k.ch);
export const rowsOfGroup = (groups: Group[]): Row[] => ROWS.filter((r) => groups.includes(r.group));

/** Look-alike kana that beginners mix up, with a tip for telling them apart */
export type Confusable = { id: string; chars: string[]; extras: string[]; tip: string };
export const CONFUSABLES: Confusable[] = [
    { id: "shi-tsu", chars: ["シ", "ツ"], extras: ["ソ", "ン"], tip: "シ has two short strokes lying down and a sweep that rises. ツ has two upright strokes and a sweep that falls." },
    { id: "so-n", chars: ["ソ", "ン"], extras: ["シ", "ツ"], tip: "ソ has a dot and a long stroke that start together at the top. ン has its sweep starting low, like シ." },
    { id: "nu-me", chars: ["ぬ", "め"], extras: ["ね", "あ"], tip: "ぬ ends in a little loop at the bottom right. め has no loop and a clean curve." },
    { id: "wa-ne-re", chars: ["わ", "ね", "れ"], extras: ["ぬ", "め"], tip: "All three start with a tall left stroke. ね ends in a loop, わ ends in a rounded bump, れ ends in a flick outwards." },
    { id: "ru-ro", chars: ["る", "ろ"], extras: ["ね", "ら"], tip: "る has a small loop at the bottom. ろ is open, with no loop." },
    { id: "sa-chi", chars: ["さ", "ち"], extras: ["き", "ら"], tip: "さ has a bar that ends in a long curve at the bottom. ち has the bar on top and a hook that turns to the right." },
];
