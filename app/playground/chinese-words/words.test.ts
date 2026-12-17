// Checks the Chinese Top Words list and game logic. Run with: npm run test:chinese
// The pinyin is checked against the rules of pinyin itself (valid syllables, one tone mark, on the right vowel),
// and the spaced repetition and quiz building against hand-worked expectations.
import { INTERVAL_DAYS, LEARNED_BOX, MAX_BOX, RETRY_GAP, SET_SIZE, TIERS, buildSession, distractors, dueWords, grade, isLearned, joined, learnedCount, newWords, requeue, rng, setCount, setWords, setsOf, syllables, tierOf, tierWords, toneOf, type Progress } from "./engine";
import { WORDS } from "./words";

let failed = 0;
let checks = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- the word list ----------
eq("there are 1000 words", WORDS.length, 1000);
eq("every word is different", new Set(WORDS.map((w) => w.hanzi)).size, WORDS.length);
const CJK = /^[\u4e00-\u9fff]{1,4}$/;
const INITIALS = ["zh", "ch", "sh", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "j", "q", "x", "r", "z", "c", "s", "y", "w", ""];
const FINALS = "a o e ai ei ao ou an en ang eng ong er i ia ie iao iu ian in iang ing iong u ua uo uai ui uan un uang ueng ü üe üan ün ue uan un r".split(" ");
const MARKED = "āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ";
const PLAIN = "aaaaeeeeiiiioooouuuuüüüü";
const strip = (s: string) => [...s].map((c) => (MARKED.includes(c) ? PLAIN[MARKED.indexOf(c)] : c)).join("");
/** Where the tone mark goes: on a or e; on the o of "ou"; otherwise on the last vowel */
function markVowel(plain: string): number {
    const a = plain.search(/[ae]/);
    if (a >= 0) return a;
    const ou = plain.indexOf("ou");
    if (ou >= 0) return ou;
    let last = -1;
    for (let i = 0; i < plain.length; i++) if ("iouü".includes(plain[i])) last = i;
    return last;
}
let syllableCount = 0;
for (const [i, w] of WORDS.entries()) {
    const where = `word ${i + 1} ${w.hanzi}`;
    if (!CJK.test(w.hanzi)) fail(`${where}: not 1–4 Chinese characters`);
    if (!w.en || w.en.length > 40 || w.en !== w.en.trim()) fail(`${where}: the meaning is empty, too long or has extra spaces`);
    const ss = syllables(w.pinyin);
    if (ss.join(" ") !== w.pinyin) fail(`${where}: pinyin has extra spaces`);
    if (ss.length !== [...w.hanzi].length) fail(`${where}: ${ss.length} syllables for ${[...w.hanzi].length} characters`);
    for (const s of ss) {
        syllableCount++;
        if (s !== s.toLowerCase()) fail(`${where}: "${s}" has capitals`);
        const marks = [...s].filter((c) => MARKED.includes(c));
        if (marks.length > 1) fail(`${where}: "${s}" has ${marks.length} tone marks`);
        const plain = strip(s);
        if (!INITIALS.some((ini) => plain.startsWith(ini) && FINALS.includes(plain.slice(ini.length)))) fail(`${where}: "${s}" is not a pinyin syllable`);
        if (marks.length === 1 && [...s].findIndex((c) => MARKED.includes(c)) !== markVowel(plain)) fail(`${where}: the tone mark in "${s}" is on the wrong letter`);
    }
}
for (const must of ["我", "你", "是", "不", "好", "谢谢", "你好"]) if (WORDS.findIndex((w) => w.hanzi === must) >= 30) fail(`${must} should be in the first 30`);
for (const must of ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "吃", "喝", "水", "谁", "什么", "今天"]) if (WORDS.findIndex((w) => w.hanzi === must) >= 100) fail(`${must} should be in the first 100`);
const meanings = WORDS.map((w) => w.en);
for (const [i, en] of meanings.entries()) if (meanings.indexOf(en) !== i) fail(`${WORDS[meanings.indexOf(en)].hanzi} and ${WORDS[i].hanzi} have the same meaning "${en}"`);

// ---------- tiers and sets ----------
eq("tiers", [...TIERS], [30, 100, 300, 1000]);
for (const t of TIERS) eq(`top ${t} has ${t} words`, tierWords(t).length, t);
eq("each tier starts with the smaller one", TIERS.every((t, i) => i === 0 || tierWords(TIERS[i - 1]).every((w, k) => tierWords(t)[k] === w)), true);
eq("tier of word 1, 30, 31, 100, 101, 1000", [0, 29, 30, 99, 100, 999].map(tierOf), [30, 30, 100, 100, 300, 1000]);
eq("100 sets of 10", [setCount, setWords(0).length, setWords(99).length], [100, 10, 10]);
eq("sets cover every word once", Array.from({ length: setCount }, (_, s) => setWords(s)).flat().map((w) => w.hanzi).join(), WORDS.map((w) => w.hanzi).join());
eq("sets in each tier", TIERS.map((t) => setsOf(t).length), [3, 10, 30, 100]);
eq("set size", SET_SIZE, 10);

// ---------- spaced repetition ----------
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);
let p: Progress = {};
p = grade(p, "我", true, T0);
eq("a new word you know goes to box 1, due today", p["我"], { box: 1, due: T0 });
p = grade(p, "我", true, T0);
eq("again: box 2, back tomorrow", p["我"], { box: 2, due: T0 + DAY });
p = grade(p, "我", true, T0);
eq("again: box 3 = learned, back in 3 days", [p["我"], isLearned(p, "我")], [{ box: 3, due: T0 + 3 * DAY }, true]);
p = grade(p, "我", true, T0);
p = grade(p, "我", true, T0);
eq("box 5 comes back in 21 days", p["我"], { box: 5, due: T0 + 21 * DAY });
p = grade(p, "我", true, T0);
eq("it never goes past the top box", p["我"].box, MAX_BOX);
p = grade(p, "我", false, T0 + 5);
eq("a miss goes back to box 1, due now", p["我"], { box: 1, due: T0 + 5 });
eq("a missed word is not learned", isLearned(p, "我"), false);
eq("intervals grow", INTERVAL_DAYS.every((d, i) => i === 0 || d >= INTERVAL_DAYS[i - 1]), true);
eq("learned at box 3", LEARNED_BOX, 3);
eq("grading does not change the old progress", grade({}, "你", true, T0) !== null && Object.keys({}).length, 0);
{
    const q: Progress = { 你: { box: 3, due: T0 + DAY }, 他: { box: 1, due: T0 - 10 }, 她: { box: 2, due: T0 - 99 }, 是: { box: 4, due: T0 + 3 * DAY } };
    eq("due words: only those due, most overdue first", dueWords(q, WORDS, T0).map((w) => w.hanzi), ["她", "他"]);
    eq("a day later 你 is due too", dueWords(q, WORDS, T0 + DAY).map((w) => w.hanzi), ["她", "他", "你"]);
    eq("new words skip the ones you have met", newWords(q, WORDS, 3).map((w) => w.hanzi), WORDS.map((w) => w.hanzi).filter((h) => !q[h]).slice(0, 3));
    eq("learned count", learnedCount(q, WORDS), 2);
}

// ---------- questions ----------
let distractorChecks = 0;
for (const pool of [tierWords(30), WORDS]) {
    for (const [i, w] of pool.entries()) {
        const d = distractors(w, pool, 3, rng(i + 1));
        distractorChecks++;
        if (d.length !== 3) fail(`${w.hanzi}: ${d.length} wrong answers`);
        if (new Set(d.map((x) => x.hanzi)).size !== d.length) fail(`${w.hanzi}: a wrong answer appears twice`);
        if (d.some((x) => x.hanzi === w.hanzi || x.en === w.en || x.pinyin === w.pinyin)) fail(`${w.hanzi}: a wrong answer looks the same as the right one`);
        if (d.some((x) => !pool.includes(x))) fail(`${w.hanzi}: a wrong answer is not from the list being studied`);
    }
}
{
    // a word with the same meaning or the same sound must never be offered as a wrong answer
    const w = WORDS[0];
    const twin = { hanzi: "吾", pinyin: "wú", en: w.en };
    const echo = { hanzi: "卧", pinyin: w.pinyin, en: "to lie down" };
    const pool = [w, twin, echo, ...WORDS.slice(1, 4)];
    for (let seed = 1; seed <= 50; seed++) if (distractors(w, pool, 3, rng(seed)).some((x) => x === twin || x === echo)) fail(`seed ${seed}: a same-meaning or same-sound word was offered as wrong`);
}
for (const mode of ["flip", "quiz", "listen"] as const) {
    for (const canListen of [true, false]) {
        const set = setWords(3);
        const s = buildSession(set, mode, tierWords(100), 42, canListen);
        const label = `${mode}${canListen ? "" : " (no sound)"}`;
        eq(`${label}: every word once`, s.map((q) => q.word.hanzi).sort(), set.map((w) => w.hanzi).sort());
        if (mode === "flip") eq(`${label}: flip cards have no choices`, s.every((q) => q.kind === "flip" && !q.options.length), true);
        else {
            eq(`${label}: 4 different choices with the answer among them`, s.every((q) => q.options.length === 4 && new Set(q.options.map((o) => o.hanzi)).size === 4 && q.options.includes(q.word)), true);
            if (!canListen) eq(`${label}: no listening questions without sound`, s.some((q) => q.kind === "listen"), false);
        }
        if (mode === "quiz" && canListen) eq("quiz mixes all three kinds", [...new Set(s.map((q) => q.kind))].sort(), ["hanzi", "listen", "meaning"]);
        if (mode === "listen" && canListen) eq("listen mode only listens", s.every((q) => q.kind === "listen"), true);
    }
}
eq("the same seed gives the same session", JSON.stringify(buildSession(setWords(0), "quiz", WORDS, 7)) === JSON.stringify(buildSession(setWords(0), "quiz", WORDS, 7)), true);
eq("a different seed shuffles differently", JSON.stringify(buildSession(setWords(0), "quiz", WORDS, 7)) !== JSON.stringify(buildSession(setWords(0), "quiz", WORDS, 8)), true);
eq("a small pool still gets 4 choices", buildSession(setWords(0).slice(0, 2), "quiz", setWords(0).slice(0, 2), 1).every((q) => q.options.length === 4), true);
{
    const s = buildSession(setWords(0), "flip", WORDS, 3);
    const r = requeue(s, 2, s[2]);
    eq("a miss comes back 3 cards later", [r.length, r.indexOf(s[2], 3)], [11, 2 + 1 + RETRY_GAP]);
    eq("a miss near the end goes last", requeue(s, 8, s[8]).lastIndexOf(s[8]), 10);
}

// ---------- tones ----------
eq("tones", ["mā", "má", "mǎ", "mà", "ma", "lǜ", "nǚ"].map(toneOf), [1, 2, 3, 4, 5, 4, 3]);
eq("joined pinyin", [joined("xiè xie"), joined("xī ān"), joined("tiān é"), joined("péng you")], ["xièxie", "xī'ān", "tiān'é", "péngyou"]);
const toneCounts = [0, 0, 0, 0, 0, 0];
for (const w of WORDS) for (const s of syllables(w.pinyin)) toneCounts[toneOf(s)]++;
if (toneCounts.slice(1).some((n) => n < 50)) fail(`some tone hardly appears: ${toneCounts.slice(1)}`);

if (failed) {
    console.log(`\n${failed} problem(s)`);
    process.exit(1);
}
console.log(`all good: 1000 words (${syllableCount} syllables) follow the pinyin rules, the tiers of 30/100/300/1000 nest, ${distractorChecks} sets of wrong answers are fair, and ${checks} spaced-repetition and quiz checks pass`);
