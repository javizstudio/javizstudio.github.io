// Kana Dojo tests. Run: npx tsx app/playground/kana-dojo/kana.test.ts
// The truth tables below are typed here by hand, apart from the game's own tables.

import { KANA, ROWS, toHira, toKata, CONFUSABLES } from "./kana";
import { convert, display, isComplete } from "./ime";
import { HIRA_STROKES, KATA_STROKES } from "./stroke-data";
import { flatten, matchKana, matchStroke, parsePath, pathLength, strokeCount, strokesFor, canTrace, type Pt } from "./strokes";
import { HIRA_MNEMONICS, KATA_MNEMONICS } from "./mnemonics";
import { WORDS, typedForm, hasSokuon, hasLongVowel } from "./words";
import { LEVELS, WORLDS, buildQuestions, isUnlocked } from "./levels";
import { checkAnswer, checkTrace, dueKeys, grade, isLearned, practiceQuestions, requeue, reviewQuestions, rng, starsFor, typedAnswer, type Progress, type Question } from "./engine";

let fails = 0;
let checks = 0;
const ok = (cond: boolean, msg: string) => {
    checks++;
    if (!cond) {
        fails++;
        console.log("✗ " + msg);
    }
};
const eq = (a: unknown, b: unknown, msg: string) => ok(a === b, `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

// ---------- independent tables ----------
const HIRA_TRUTH = "あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa をo んn";
const KATA_TRUTH = "アa イi ウu エe オo カka キki クku ケke コko サsa シshi スsu セse ソso タta チchi ツtsu テte トto ナna ニni ヌnu ネne ノno ハha ヒhi フfu ヘhe ホho マma ミmi ムmu メme モmo ヤya ユyu ヨyo ラra リri ルru レre ロro ワwa ヲo ンn";
const VOICED_TRUTH = "がga ぎgi ぐgu げge ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo ガga ギgi グgu ゲge ゴgo ザza ジji ズzu ゼze ゾzo ダda ヂji ヅzu デde ドdo バba ビbi ブbu ベbe ボbo パpa ピpi プpu ペpe ポpo";
const YOON_TRUTH = "きゃkya きゅkyu きょkyo しゃsha しゅshu しょsho ちゃcha ちゅchu ちょcho にゃnya にゅnyu にょnyo ひゃhya ひゅhyu ひょhyo みゃmya みゅmyu みょmyo りゃrya りゅryu りょryo ぎゃgya ぎゅgyu ぎょgyo じゃja じゅju じょjo びゃbya びゅbyu びょbyo ぴゃpya ぴゅpyu ぴょpyo " +
    "キャkya キュkyu キョkyo シャsha シュshu ショsho チャcha チュchu チョcho ニャnya ニュnyu ニョnyo ヒャhya ヒュhyu ヒョhyo ミャmya ミュmyu ミョmyo リャrya リュryu リョryo ギャgya ギュgyu ギョgyo ジャja ジュju ジョjo ビャbya ビュbyu ビョbyo ピャpya ピュpyu ピョpyo";
const pairs = (s: string) => s.split(" ").map((p) => {
    const m = p.match(/^([^a-z]+)([a-z]+)$/)!;
    return [m[1], m[2]] as [string, string];
});

const ALL_TRUTH = [...pairs(HIRA_TRUTH), ...pairs(KATA_TRUTH), ...pairs(VOICED_TRUTH), ...pairs(YOON_TRUTH)];
eq(pairs(HIRA_TRUTH).length, 46, "hiragana truth size");
eq(pairs(KATA_TRUTH).length, 46, "katakana truth size");

// ---------- 1. kana tables ----------
eq(KANA.length, ALL_TRUTH.length, "number of kana in the game");
for (const [ch, r] of ALL_TRUTH) {
    const k = KANA.find((x) => x.ch === ch);
    ok(!!k, `kana ${ch} is missing`);
    if (k) eq(k.romaji, r, `romaji of ${ch}`);
}
ok(new Set(KANA.map((k) => k.ch)).size === KANA.length, "kana are unique");
for (const [ch] of pairs(KATA_TRUTH)) eq(toHira(ch).length, 1, `toHira(${ch})`);
eq(toKata("あいうえお"), "アイウエオ", "toKata vowels");
eq(toKata("きゃ"), "キャ", "toKata yoon");
eq(toKata("ー"), "ー", "ー stays");
eq(toHira(toKata("がぱんっ")), "がぱんっ", "kata and back");
eq(KANA.filter((k) => k.group === "basic" && k.script === "hira").length, 46, "46 basic hiragana");
eq(KANA.filter((k) => k.group === "basic" && k.script === "kata").length, 46, "46 basic katakana");
for (const k of KANA) ok(k.dupe === ["を", "ぢ", "づ", "ヲ", "ヂ", "ヅ"].includes(k.ch), `dupe flag of ${k.ch}`);
ok(ROWS.every((r) => r.hira.length === r.romaji.length), "rows have equal lengths");

// confusable pairs the brief names
const want = [["シ", "ツ"], ["ソ", "ン"], ["ぬ", "め"], ["わ", "ね", "れ"], ["る", "ろ"], ["さ", "ち"]];
for (const group of want) ok(CONFUSABLES.some((c) => group.every((g) => c.chars.includes(g))), `confusable group ${group.join("")}`);

// ---------- 2. IME ----------
const IME: [string, string, "hira" | "kata"][] = [
    ["a", "あ", "hira"], ["i", "い", "hira"], ["u", "う", "hira"], ["e", "え", "hira"], ["o", "お", "hira"],
    ["ka", "か", "hira"], ["ki", "き", "hira"], ["ku", "く", "hira"], ["ke", "け", "hira"], ["ko", "こ", "hira"],
    ["sa", "さ", "hira"], ["shi", "し", "hira"], ["si", "し", "hira"], ["su", "す", "hira"], ["se", "せ", "hira"], ["so", "そ", "hira"],
    ["ta", "た", "hira"], ["chi", "ち", "hira"], ["ti", "ち", "hira"], ["tsu", "つ", "hira"], ["tu", "つ", "hira"], ["te", "て", "hira"], ["to", "と", "hira"],
    ["na", "な", "hira"], ["ni", "に", "hira"], ["nu", "ぬ", "hira"], ["ne", "ね", "hira"], ["no", "の", "hira"],
    ["ha", "は", "hira"], ["hi", "ひ", "hira"], ["fu", "ふ", "hira"], ["hu", "ふ", "hira"], ["he", "へ", "hira"], ["ho", "ほ", "hira"],
    ["ma", "ま", "hira"], ["mi", "み", "hira"], ["mu", "む", "hira"], ["me", "め", "hira"], ["mo", "も", "hira"],
    ["ya", "や", "hira"], ["yu", "ゆ", "hira"], ["yo", "よ", "hira"],
    ["ra", "ら", "hira"], ["ri", "り", "hira"], ["ru", "る", "hira"], ["re", "れ", "hira"], ["ro", "ろ", "hira"],
    ["wa", "わ", "hira"], ["wo", "を", "hira"], ["n", "ん", "hira"],
    ["ga", "が", "hira"], ["gi", "ぎ", "hira"], ["gu", "ぐ", "hira"], ["ge", "げ", "hira"], ["go", "ご", "hira"],
    ["za", "ざ", "hira"], ["ji", "じ", "hira"], ["zi", "じ", "hira"], ["zu", "ず", "hira"], ["ze", "ぜ", "hira"], ["zo", "ぞ", "hira"],
    ["da", "だ", "hira"], ["de", "で", "hira"], ["do", "ど", "hira"], ["ba", "ば", "hira"], ["bi", "び", "hira"], ["pa", "ぱ", "hira"], ["pu", "ぷ", "hira"], ["po", "ぽ", "hira"],
    ["kya", "きゃ", "hira"], ["kyu", "きゅ", "hira"], ["kyo", "きょ", "hira"], ["sha", "しゃ", "hira"], ["shu", "しゅ", "hira"], ["sho", "しょ", "hira"],
    ["cha", "ちゃ", "hira"], ["chu", "ちゅ", "hira"], ["cho", "ちょ", "hira"], ["nya", "にゃ", "hira"], ["hyo", "ひょ", "hira"], ["mya", "みゃ", "hira"],
    ["ryu", "りゅ", "hira"], ["gya", "ぎゃ", "hira"], ["ja", "じゃ", "hira"], ["ju", "じゅ", "hira"], ["jo", "じょ", "hira"], ["bya", "びゃ", "hira"], ["pyo", "ぴょ", "hira"],
    ["sya", "しゃ", "hira"], ["tya", "ちゃ", "hira"], ["jya", "じゃ", "hira"],
    ["nn", "ん", "hira"], ["nnn", "んん", "hira"], ["kan", "かん", "hira"], ["kanna", "かんな", "hira"], ["konnichiha", "こんにちは", "hira"], ["sensei", "せんせい", "hira"],
    ["kitte", "きって", "hira"], ["gakkou", "がっこう", "hira"], ["zasshi", "ざっし", "hira"], ["kippu", "きっぷ", "hira"], ["nikki", "にっき", "hira"], ["ippai", "いっぱい", "hira"],
    ["matte", "まって", "hira"], ["zutto", "ずっと", "hira"], ["hossori", "ほっそり", "hira"], ["matcha", "まっちゃ", "hira"], ["nippon", "にっぽん", "hira"],
    ["kinyuu", "きにゅう", "hira"], ["kin'yuu", "きんゆう", "hira"], ["shinbun", "しんぶん", "hira"], ["tenki", "てんき", "hira"], ["sayounara", "さようなら", "hira"],
    ["arigatou", "ありがとう", "hira"], ["ohayou", "おはよう", "hira"], ["ookii", "おおきい", "hira"], ["ryouri", "りょうり", "hira"], ["jitensha", "じてんしゃ", "hira"],
    ["gyuunyuu", "ぎゅうにゅう", "hira"], ["byouin", "びょういん", "hira"], ["tomodachi", "ともだち", "hira"], ["nihon", "にほん", "hira"], ["hon", "ほん", "hira"],
    ["xtu", "っ", "hira"], ["ltu", "っ", "hira"], ["xa", "ぁ", "hira"], ["xya", "ゃ", "hira"],
    ["A", "あ", "hira"], ["KYA", "きゃ", "hira"],
    ["a", "ア", "kata"], ["ka", "カ", "kata"], ["shi", "シ", "kata"], ["tsu", "ツ", "kata"], ["so", "ソ", "kata"], ["n", "ン", "kata"], ["kya", "キャ", "kata"], ["sho", "ショ", "kata"],
    ["ko-hi-", "コーヒー", "kata"], ["te-bu", "テーブ", "kata"], ["terebi", "テレビ", "kata"], ["tenisu", "テニス", "kata"], ["ra-men", "ラーメン", "kata"], ["su-pa-", "スーパー", "kata"],
    ["sakka-", "サッカー", "kata"], ["beddo", "ベッド", "kata"], ["baggu", "バッグ", "kata"], ["koppu", "コップ", "kata"], ["kukki-", "クッキー", "kata"], ["roketto", "ロケット", "kata"],
    ["juusu", "ジュウス", "kata"], ["ju-su", "ジュース", "kata"], ["shatsu", "シャツ", "kata"], ["jamu", "ジャム", "kata"], ["piza", "ピザ", "kata"], ["gita-", "ギター", "kata"],
    ["pan", "パン", "kata"], ["pen", "ペン", "kata"], ["nekutai", "ネクタイ", "kata"], ["hoteru", "ホテル", "kata"],
];
ok(IME.length >= 100, "at least 100 IME cases");
for (const [input, kana, script] of IME) {
    const r = convert(input, script, true);
    eq(r.text, kana, `convert("${input}", ${script})`);
    ok(isComplete(input, script), `isComplete("${input}") should be true`);
}
// half-typed input
eq(display("k", "hira"), "k", "pending k");
eq(display("ky", "hira"), "ky", "pending ky");
eq(display("sh", "hira"), "sh", "pending sh");
eq(display("ka", "hira"), "か", "ka shown as kana");
eq(display("kak", "hira"), "かk", "kana then pending");
eq(display("n", "hira"), "n", "a lone n waits");
eq(convert("n", "hira", true).text, "ん", "a final n is ん");
eq(display("na", "hira"), "な", "na is な");
eq(display("kan", "hira"), "かn", "n at the end waits for the next letter");
eq(display("kanp", "hira"), "かんp", "n before p is ん");
// things that must NOT be complete
for (const bad of ["", "k", "ky", "sh", "q", "kya1", "ts", "xyz", "kk", "ka k", "c"]) ok(!isComplete(bad, "hira"), `"${bad}" must not be complete`);
// wrong typing is not the target
ok(convert("kita", "hira", true).text !== "きって", "kita is not きって");
ok(convert("kite", "hira", true).text !== "きって", "kite is not きって");

// ---------- 3. strokes ----------
const STROKES = "あ3 い2 う2 え2 お3 か3 き4 く1 け3 こ2 さ3 し1 す2 せ3 そ1 た4 ち2 つ1 て1 と2 な4 に3 ぬ2 ね2 の1 は3 ひ1 ふ4 へ1 ほ4 ま3 み2 む3 め2 も3 や3 ゆ2 よ2 ら2 り2 る1 れ2 ろ1 わ2 を3 ん1 " +
    "ア2 イ2 ウ3 エ3 オ3 カ2 キ3 ク2 ケ3 コ2 サ3 シ3 ス2 セ2 ソ2 タ3 チ3 ツ3 テ3 ト2 ナ2 ニ2 ヌ2 ネ4 ノ1 ハ2 ヒ2 フ1 ヘ1 ホ4 マ2 ミ3 ム2 メ2 モ3 ヤ2 ユ2 ヨ3 ラ2 リ2 ル2 レ1 ロ3 ワ2 ヲ3 ン2";
const STROKE_TRUTH = STROKES.split(" ").map((p) => [p[0], Number(p.slice(1))] as [string, number]);
eq(STROKE_TRUTH.length, 92, "stroke truth size");
for (const [ch, n] of STROKE_TRUTH) eq(strokeCount(ch), n, `stroke count of ${ch}`);
eq(Object.keys(HIRA_STROKES).length, 46, "46 hiragana have strokes");
eq(Object.keys(KATA_STROKES).length, 46, "46 katakana have strokes");
// voiced kana: base strokes plus the marks; yoon: both parts
eq(strokeCount("が"), 5, "が = か + 2 ticks");
eq(strokeCount("ぱ"), 4, "ぱ = は + circle");
eq(strokeCount("ガ"), 4, "ガ = カ + 2 ticks");
eq(strokeCount("パ"), 3, "パ = ハ + circle");
eq(strokeCount("ざ"), 5, "ざ");
eq(strokeCount("きゃ"), 7, "きゃ = き + や");
eq(strokeCount("しゅ"), 3, "しゅ = し + ゆ");
eq(strokeCount("ちょ"), 4, "ちょ = ち + よ");
eq(strokeCount("っ"), 1, "small っ");
eq(strokeCount("ッ"), 3, "small ッ");
ok(canTrace("が") && !canTrace("きゃ"), "tracing: single kana only");
// every stroke path parses, stays on the board, and has length
for (const [ch] of STROKE_TRUTH) {
    for (const d of strokesFor(ch)) {
        let cmds;
        try {
            cmds = parsePath(d);
        } catch {
            ok(false, `${ch}: bad path ${d}`);
            continue;
        }
        ok(cmds[0].c === "M", `${ch}: path starts with M`);
        const pts = flatten(d);
        ok(pts.every((p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100), `${ch}: stays on the board`);
        ok(pathLength(pts) >= 6, `${ch}: stroke has length (${d})`);
    }
}
// known writing-order facts: a few strokes start where the textbook says (y goes down the page)
const startOf = (ch: string, i: number) => flatten(strokesFor(ch)[i])[0];
const endOf = (ch: string, i: number) => flatten(strokesFor(ch)[i]).at(-1)!;
ok(startOf("三" === "三" ? "ニ" : "ニ", 0).y < startOf("ニ", 1).y, "ニ: top bar first");
ok(startOf("に", 0).x < startOf("に", 1).x, "に: left vertical first");
ok(startOf("ミ", 0).y < startOf("ミ", 1).y && startOf("ミ", 1).y < startOf("ミ", 2).y, "ミ: top to bottom");
ok(startOf("コ", 0).y < startOf("コ", 1).y, "コ: top part first");
ok(startOf("エ", 0).y < startOf("エ", 2).y, "エ: top bar first, base last");
ok(startOf("し", 0).y < endOf("し", 0).y, "し: starts at the top");
ok(startOf("ノ", 0).x > endOf("ノ", 0).x && startOf("ノ", 0).y < endOf("ノ", 0).y, "ノ: sweeps down to the left");
ok(startOf("シ", 2).x < endOf("シ", 2).x && startOf("シ", 2).y > endOf("シ", 2).y, "シ: last stroke rises to the right");
ok(startOf("ン", 1).x < endOf("ン", 1).x && startOf("ン", 1).y > endOf("ン", 1).y, "ン: sweep rises to the right");
ok(startOf("ツ", 2).x > endOf("ツ", 2).x, "ツ: sweep falls to the left");
ok(startOf("ソ", 1).x > endOf("ソ", 1).x, "ソ: sweep falls to the left");
ok(startOf("ソ", 0).x < 40 && startOf("ソ", 1).x > 60, "ソ: short stroke left, long stroke right");
ok(endOf("ツ", 0).y > startOf("ツ", 0).y && endOf("ツ", 1).y > startOf("ツ", 1).y, "ツ: two short strokes go down");
ok(endOf("シ", 0).x > startOf("シ", 0).x, "シ: short strokes lean right-down");
const flat = (ch: string, i: number) => Math.abs(endOf(ch, i).y - startOf(ch, i).y) < Math.abs(endOf(ch, i).x - startOf(ch, i).x) / 4;
ok(flat("ち", 0) && !flat("ち", 1), "ち: the bar comes first");
ok(flat("さ", 0) && !flat("さ", 1), "さ: the bar comes first");
ok(startOf("ぬ", 0).y < startOf("ぬ", 1).y, "ぬ: first stroke starts at the top");
for (const ch of ["れ", "わ", "ね"]) {
    const s = flatten(strokesFor(ch)[0]);
    ok(Math.abs(s[0].x - s.at(-1)!.x) < 5 && s.at(-1)!.y - s[0].y > 50, `${ch}: first stroke is a tall vertical`);
}
ok(["ア", "オ", "ヲ", "ヨ", "ロ", "コ"].every((c) => strokeCount(c) >= 2), "multi-stroke katakana");

// matching a drawn stroke
/** A smooth, hand-like wobble: a slow wave plus a small shift, never more than `amount` away */
const jitter = (pts: Pt[], amount: number, seed: number): Pt[] => {
    const r = rng(seed);
    const [px, py, sx, sy] = [r() * 6, r() * 6, (r() - 0.5) * amount, (r() - 0.5) * amount];
    return pts.map((p, i) => ({ x: p.x + sx + (amount / 2) * Math.sin(px + i / 6), y: p.y + sy + (amount / 2) * Math.sin(py + i / 5) }));
};
let traced = 0;
for (const [ch] of STROKE_TRUTH) {
    const guide = strokesFor(ch);
    const exact = guide.map((d) => flatten(d));
    ok(matchKana(ch, exact), `${ch}: the guide itself is accepted`);
    ok(matchKana(ch, exact.map((s, i) => jitter(s, 4, i + 11))), `${ch}: a slightly shaky copy is accepted`);
    traced++;
    ok(!matchKana(ch, exact.slice(0, -1)), `${ch}: a missing stroke is rejected`);
    ok(!matchKana(ch, [...exact, exact[0]]), `${ch}: an extra stroke is rejected`);
    ok(!matchKana(ch, exact.map((s) => [...s].reverse())), `${ch}: strokes drawn backwards are rejected`);
    if (guide.length > 1) ok(!matchKana(ch, [...exact].reverse()), `${ch}: strokes in the wrong order are rejected`);
    ok(!matchKana(ch, exact.map((s) => s.map((p) => ({ x: p.x + 35, y: p.y })))), `${ch}: a far-away copy is rejected`);
    ok(!matchKana(ch, exact.map((s) => [s[0], { x: s[0].x + 1, y: s[0].y + 1 }])), `${ch}: dots are rejected`);
}
// a different kana with the same stroke count is not accepted
const swaps: [string, string][] = [["シ", "ツ"], ["ソ", "ン"], ["ぬ", "め"], ["る", "ろ"], ["さ", "ち"], ["わ", "れ"], ["あ", "お"], ["カ", "ガ"]];
for (const [a, b] of swaps) {
    const drawnB = strokesFor(b).map((d) => flatten(d));
    ok(!matchKana(a, drawnB), `drawing ${b} must not pass for ${a}`);
}
ok(!matchStroke([{ x: 1, y: 1 }], strokesFor("く")[0]), "one point is not a stroke");
ok(!matchStroke([], strokesFor("く")[0]), "no points is not a stroke");

// mnemonics exist for every basic kana
for (const [ch] of pairs(HIRA_TRUTH)) ok(!!HIRA_MNEMONICS[ch] && HIRA_MNEMONICS[ch].length > 8, `mnemonic for ${ch}`);
for (const [ch] of pairs(KATA_TRUTH)) ok(!!KATA_MNEMONICS[ch] && KATA_MNEMONICS[ch].length > 8, `mnemonic for ${ch}`);

// ---------- 4. words: romaji must agree with the kana ----------
const SYL = new Map<string, string>([...pairs(HIRA_TRUTH), ...pairs(VOICED_TRUTH).filter(([c]) => c < "ア")].map(([c, r]) => [c, r]));
const SYL_KATA = new Map<string, string>([...pairs(KATA_TRUTH), ...pairs(VOICED_TRUTH).filter(([c]) => c >= "ア")].map(([c, r]) => [c, r]));
const SMALLS: Record<string, string> = { ゃ: "ya", ゅ: "yu", ょ: "yo", ャ: "ya", ュ: "yu", ョ: "yo" };
/** Independent Hepburn reader: kana by kana, ー repeats the vowel, っ doubles the next consonant */
function readKana(s: string): string {
    const cs = [...s];
    let out = "";
    let double = false;
    for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (c === "っ" || c === "ッ") {
            double = true;
            continue;
        }
        if (c === "ー") {
            out += out.at(-1);
            continue;
        }
        let syl = SYL.get(c) ?? SYL_KATA.get(c);
        if (!syl) throw new Error("unknown kana in word: " + c);
        if (SMALLS[cs[i + 1]]) {
            const v = SMALLS[cs[i + 1]][1];
            syl = syl === "shi" ? "sh" + v : syl === "chi" ? "ch" + v : syl === "ji" ? "j" + v : syl.slice(0, -1) + "y" + v;
            i++;
        }
        if (double) {
            out += syl[0];
            double = false;
        }
        out += syl;
    }
    return out;
}
ok(WORDS.length >= 70, "at least 70 words");
const seenKana = new Set<string>();
for (const w of WORDS) {
    let rd = "";
    try {
        rd = readKana(w.kana);
    } catch (e) {
        ok(false, `${w.kana}: ${(e as Error).message}`);
    }
    eq(rd, w.romaji, `romaji of ${w.kana}`);
    ok(w.en.length > 1, `${w.kana} has a meaning`);
    ok(!seenKana.has(w.kana), `${w.kana} is listed twice`);
    seenKana.add(w.kana);
    const onlyKata = [...w.kana].every((c) => (c >= "\u30a0" && c <= "\u30ff"));
    const onlyHira = [...w.kana].every((c) => c >= "\u3041" && c <= "\u3096");
    ok(w.script === "kata" ? onlyKata : onlyHira, `${w.kana}: script label matches the characters`);
    // typing the word gives the word back
    eq(convert(typedForm(w), w.script, true).text, w.kana, `typing ${typedForm(w)}`);
    ok(isComplete(typedForm(w), w.script), `typed form of ${w.kana} is complete`);
}
ok(WORDS.some((w) => w.kana === "コーヒー") && WORDS.some((w) => w.kana === "テレビ"), "コーヒー and テレビ are in the list");
ok(WORDS.filter((w) => w.script === "kata").length >= 30 && WORDS.filter((w) => w.script === "hira").length >= 30, "both scripts have 30+ words");
ok(WORDS.filter(hasSokuon).length >= 5, "enough small っ words");
ok(WORDS.filter(hasLongVowel).length >= 10, "enough long vowel words");
// every basic kana appears in the words or is at least covered by the list of rows (words are a bonus)
const meanings = WORDS.map((w) => w.en);
ok(new Set(meanings).size >= meanings.length - 1, "meanings are mostly distinct (milk may repeat)");

// ---------- 5. levels ----------
eq(LEVELS.length, 30, "30 levels");
eq(WORLDS.length, 6, "6 worlds");
ok(LEVELS.every((l, i) => l.id === i + 1), "level ids run 1..30");
ok(LEVELS.every((l) => l.world >= 0 && l.world < WORLDS.length), "level worlds are valid");
ok(WORLDS.every((w) => LEVELS.some((l) => l.world === w.id)), "every world has levels");
let questions = 0;
let wrongRejected = 0;
const solve = (q: Question): boolean => {
    if (q.kind === "trace") return checkTrace(q, strokesFor(q.kana).map((d) => flatten(d)));
    if (q.kind === "type") return checkAnswer(q, typedAnswer(q));
    return checkAnswer(q, q.answer);
};
for (const level of LEVELS) {
    const qs = buildQuestions(level);
    eq(qs.length, level.count, `level ${level.id} question count`);
    ok(JSON.stringify(qs) === JSON.stringify(buildQuestions(level)), `level ${level.id} is the same every time`);
    ok(new Set(qs.map((q) => q.id)).size === qs.length, `level ${level.id}: ids unique`);
    let solved = 0;
    for (const q of qs) {
        questions++;
        if (solve(q)) solved++;
        else ok(false, `level ${level.id} ${q.id}: its own answer is rejected`);
        // not solved at the start
        if (q.kind === "trace") {
            ok(!checkTrace(q, []), `${q.id}: empty drawing must not pass`);
            ok(!checkAnswer(q, ""), `${q.id}: trace is never solved by text`);
            wrongRejected++;
        } else if (q.kind === "type") {
            ok(!checkAnswer(q, ""), `${q.id}: empty typing must not pass`);
            wrongRejected++;
            const right = typedAnswer(q);
            for (const bad of [right + "x", right.slice(0, -1), "a", "zzz", right.toUpperCase() === right ? right + "k" : right.toUpperCase() + "!"]) {
                if (convert(bad, q.script, true).text === q.target && isComplete(bad, q.script)) continue; // a real alternative spelling, not a wrong answer
                ok(!checkAnswer(q, bad), `${q.id}: typing "${bad}" for ${q.target} must be rejected`);
                wrongRejected++;
            }
        } else {
            ok(new Set(q.options).size === q.options.length, `${q.id}: options are distinct`);
            ok(q.options.length >= 3, `${q.id}: at least 3 options`);
            ok(q.options.includes(q.answer), `${q.id}: answer is among the options`);
            ok(q.options.filter((o) => o === q.answer).length === 1, `${q.id}: answer appears once`);
            for (const o of q.options) {
                if (o === q.answer) continue;
                ok(!checkAnswer(q, o), `${q.id}: wrong option ${o} must be rejected`);
                wrongRejected++;
            }
            ok(!checkAnswer(q, ""), `${q.id}: empty answer rejected`);
            // a quiz with romaji options must not offer two kana with the same sound
            if (q.kind === "r2k") {
                const sounds = q.options.map((o) => KANA.find((k) => k.ch === o)?.romaji);
                ok(new Set(sounds).size === sounds.length, `${q.id}: two options sound the same`);
            }
        }
    }
    eq(solved, qs.length, `level ${level.id} solvable`);
    ok(qs.length > 0 && qs.some((q) => !solve({ ...q, kind: q.kind } as Question) === false), `level ${level.id} has questions`);
}
// level content matches its title
const poolOf = (id: number) => new Set(LEVELS[id - 1].pool);
ok([..."あいうえお"].every((c) => poolOf(1).has(c)) && poolOf(1).size === 5, "level 1 is the vowels");
ok(poolOf(9).size === 46, "level 9 covers all 46 hiragana");
ok(poolOf(16).size === 46, "level 16 covers all 46 katakana");
ok(buildQuestions(LEVELS[8]).some((q) => q.kind === "type"), "the hiragana test includes typing");
ok(LEVELS.filter((l) => l.kind === "trace").length >= 2, "tracing levels exist");
for (const id of [21, 22, 23, 24, 25, 26]) {
    const l = LEVELS[id - 1];
    const qs = buildQuestions(l);
    ok(qs.every((q) => q.kind === "k2r" || q.kind === "r2k"), `look-alike level ${id} uses choices`);
    ok(qs.every((q) => (q.kind === "k2r" ? l.focus!.includes(q.prompt) : "answer" in q && l.focus!.includes(q.answer))), `look-alike level ${id} asks about its own kana`);
}
ok(buildQuestions(LEVELS[26]).every((q) => q.kind === "type" && hasSokuon({ kana: q.prompt, romaji: "", en: "", script: "hira" })), "level 27 is all small っ words");
ok(buildQuestions(LEVELS[27]).every((q) => q.kind === "type"), "level 28 is typing");
ok(buildQuestions(LEVELS[28]).every((q) => q.kind === "word"), "level 29 is word reading");
// unlocking
ok(isUnlocked({}, 1) && !isUnlocked({}, 2) && isUnlocked({ 1: 1 }, 2) && !isUnlocked({ 1: 0 }, 2), "levels unlock one by one");
// stars
eq(starsFor(0, 10), 3, "0 mistakes = 3 stars");
eq(starsFor(1, 10), 2, "1 mistake = 2 stars");
eq(starsFor(2, 10), 1, "2 mistakes = 1 star");
eq(starsFor(3, 10), 1, "3 mistakes = 1 star");
eq(starsFor(4, 10), 0, "4 mistakes = 0 stars");
eq(starsFor(2, 5), 0, "2 of 5 = 0 stars");

// ---------- 6. spaced repetition ----------
const DAY = 86400000;
let p: Progress = {};
p = grade(p, "あ", false, 0);
eq(p["あ"].box, 1, "a miss starts in box 1");
ok(dueKeys(p, 0).includes("あ"), "a missed kana is due now");
p = grade(p, "あ", true, 0);
eq(p["あ"].box, 2, "a hit moves up");
ok(!dueKeys(p, 0).includes("あ") && dueKeys(p, DAY).includes("あ"), "box 2 comes back in a day");
p = grade(p, "あ", true, DAY);
p = grade(p, "あ", true, DAY);
ok(isLearned(p, "あ"), "box 3 counts as learned");
eq(p["あ"].due, DAY + 7 * DAY, "box 4 returns in 7 days");
for (let i = 0; i < 10; i++) p = grade(p, "あ", true, 0);
eq(p["あ"].box, 5, "box is capped at 5");
p = grade(p, "あ", false, 5 * DAY);
eq(p["あ"].box, 1, "a miss sends it back to box 1");
ok(!isLearned(p, "あ"), "no longer learned");
ok(dueKeys(p, 5 * DAY).includes("あ"), "due again at once");
let p2: Progress = grade(grade({}, "シ", false, 0), "ツ", true, 0);
p2 = grade(p2, "ソ", false, 100);
eq(dueKeys(p2, 1000).join(""), "シソ", "due list is oldest first, and leaves out later ones");
const rv = reviewQuestions(p2, 1000, 10, rng(3));
eq(rv.length, 2, "review asks only what is due");
ok(rv.every((q) => q.keys[0] === "シ" || q.keys[0] === "ソ"), "review asks the missed kana");
ok(rv.every((q) => solve(q)), "review questions are solvable");
const base = buildQuestions(LEVELS[0]);
const rq = requeue(base, 2, { ...base[2] });
eq(rq.length, base.length + 1, "a miss queues the question again");
ok(rq[6].id === base[2].id + "r", "the repeat comes 4 questions later");
const rq2 = requeue(rq, 6, rq[6]);
const rq3 = requeue(rq2, 10, rq2[10] ?? rq2[rq2.length - 1]);
ok(rq3.length <= base.length + 2, "a question comes back at most twice");
// practice
for (const mode of ["quiz", "type", "trace"] as const) {
    const qs = practiceQuestions(["あ", "い", "う", "え", "お"], mode, 8, rng(5));
    eq(qs.length, 8, `practice ${mode} count`);
    ok(qs.every(solve), `practice ${mode} is solvable`);
}

console.log(fails === 0 ? `all good: ${checks} checks. ${KANA.length} kana match the tables, ${IME.length} IME inputs, ${STROKE_TRUTH.length} stroke counts, ${WORDS.length} words, ${LEVELS.length} levels in ${WORLDS.length} worlds solvable (${questions} questions, none solved at the start), ${wrongRejected} wrong answers rejected, ${traced} kana traced` : `${fails} FAILED`);
if (fails) process.exit(1);
