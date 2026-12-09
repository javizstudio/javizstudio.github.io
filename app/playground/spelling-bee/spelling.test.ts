// Checks Spelling Bee: the word lists (rules, sentences, UK/US spelling, homophones), the official word lists for
// Years 3 to 6, the letter diff, the spaced repetition, and every level (solvable, not solved at the start,
// and many wrong spellings rejected with the right diff).
// Run with: npm run test:spelling
import {
    INTERVAL_DAYS,
    LEARNED_BOX,
    MAX_BOX,
    RETRY_GAP,
    SESSION_SIZE,
    VARIANTS,
    blanked,
    check,
    describeDiff,
    diff,
    dueItems,
    editDistance,
    grade,
    hintText,
    isLearned,
    lettersRight,
    normalise,
    pickSession,
    requeue,
    reviewSession,
    rng,
    sentenceOf,
    spellingOf,
    spokenSentence,
    starsFor,
    toUK,
    toUS,
    replaceWord,
    wordRe,
    type Cell,
    type Item,
    type Progress,
    type Region,
} from "./engine";
import { ALL_ITEMS, LEVELS, WORLDS } from "./levels";
import { SENTENCE_OF, Y34_ENTRIES, Y56_ENTRIES, expand } from "./statutory";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const yes = (name: string, cond: boolean, msg = "was false") => {
    if (!cond) fail(name, msg);
};

const level = (id: string) => LEVELS.find((l) => l.id === id)!;
const words = (id: string) => level(id).items.map((i) => i.word);

// ---------- independent spelling rules (written here, not taken from the game) ----------
const isVowel = (c: string) => "aeiou".includes(c);
const oneSyllableCVC = (w: string) => /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(w) && [...w].filter(isVowel).length === 1;
const addIng = (base: string) => (base.endsWith("e") && !base.endsWith("ee") ? base.slice(0, -1) + "ing" : base + "ing");
const addEd = (base: string) => (base.endsWith("e") ? base + "d" : /[^aeiou]y$/.test(base) ? base.slice(0, -1) + "ied" : base + "ed");
const doubled = (base: string, suffix: string) => base + base[base.length - 1] + suffix;
const addPlural = (base: string) => (/(s|x|z|ch|sh)$/.test(base) ? base + "es" : /[^aeiou]y$/.test(base) ? base.slice(0, -1) + "ies" : base + "s");
// the best way to turn one string into another with inserts, deletes, changes and swaps of neighbours, by recursion
function osa(a: string, b: string): number {
    const memo = new Map<string, number>();
    const go = (i: number, j: number): number => {
        if (i === a.length) return b.length - j;
        if (j === b.length) return a.length - i;
        const key = i * 100 + j;
        const hit = memo.get(String(key));
        if (hit !== undefined) return hit;
        let best = Math.min(1 + go(i + 1, j), 1 + go(i, j + 1), (a[i] === b[j] ? 0 : 1) + go(i + 1, j + 1));
        if (i + 1 < a.length && j + 1 < b.length && a[i] === b[j + 1] && a[i + 1] === b[j] && a[i] !== a[i + 1]) best = Math.min(best, 1 + go(i + 2, j + 2));
        memo.set(String(key), best);
        return best;
    };
    return go(0, 0);
}

yes("word matching works without look-behind (older Safari)", !wordRe("a").source.includes("(?<"));

// ---------- every level: the words ----------
const RULES: Record<string, (w: string) => boolean> = {
    "cvc-a": (w) => /^[^aeiou]a[^aeiouwy]$/.test(w),
    "cvc-ei": (w) => /^[^aeiou][ei][^aeiouwy]$/.test(w),
    "cvc-ou": (w) => /^[^aeiou][ou][^aeiouwy]$/.test(w),
    blends: (w) => /^(bl|br|cl|cr|dr|fl|fr|gl|gr|pl|pr|sc|sk|sl|sm|sn|sp|st|sw|tr|tw)[aeiou]/.test(w),
    digraphs: (w) => /(sh|ch|th|ck)/.test(w),
    "a-e": (w) => /^[^aeiou]+a[^aeiou]e$/.test(w),
    "i-e": (w) => /^[^aeiou]+i[^aeiou]e$/.test(w),
    "o-e-u-e": (w) => /^[^aeiou]+[ou][^aeiou]e$/.test(w),
    "ai-ay": (w) => /ai[^aeiou]+$/.test(w) || /ay$/.test(w),
    "ee-ea": (w) => /ee|ea/.test(w),
    "oa-ow": (w) => /oa[^aeiou]+$/.test(w) || /ow$/.test(w),
};
for (const [id, rule] of Object.entries(RULES)) {
    for (const w of words(id)) yes(`level ${id}: "${w}" follows the rule`, rule(w));
}
// ck comes straight after a short vowel; ai is never the last letters; ay is always the last letters
for (const w of words("digraphs").filter((w) => w.includes("ck"))) yes(`digraphs: ${w} has ck after a vowel`, /[aeiou]ck$/.test(w));
for (const w of words("ai-ay")) yes(`ai-ay: ${w} ends in ay or has ai inside`, w.endsWith("ay") !== /ai/.test(w));
for (const id of ["cvc-a", "cvc-ei", "cvc-ou"]) for (const w of words(id)) yes(`${id}: ${w} has three letters`, w.length === 3);
// words that do not belong in magic-e levels (a vowel team or a plain CVC) are rejected by the same rules
yes("magic e rule rejects cat", !RULES["a-e"]("cat"));
yes("magic e rule rejects rain", !RULES["a-e"]("rain"));
yes("cvc rule rejects cake", !RULES["cvc-a"]("cake"));

// suffix levels: the word must equal the base with the right rule applied
const suffixRule: Record<string, (base: string, word: string) => boolean> = {
    "ing-1": (b, w) => w === addIng(b) && !oneSyllableCVC(b),
    double: (b, w) => oneSyllableCVC(b) && w === doubled(b, w.endsWith("ing") ? "ing" : "ed") && /(ing|ed)$/.test(w),
    "ed-1": (b, w) => w === addEd(b),
    "plural-1": (b, w) => w === addPlural(b),
    "plural-2": (b, w) => w === addPlural(b),
};
for (const [id, rule] of Object.entries(suffixRule)) {
    for (const it of level(id).items) {
        yes(`level ${id}: "${it.word}" has a base`, !!it.base);
        if (it.base) yes(`level ${id}: ${it.base} + suffix = ${it.word}`, rule(it.base, it.word));
    }
}
// the doubling words have one short vowel before one consonant, then a doubled consonant
for (const w of words("double")) yes(`double: ${w} has a doubled consonant`, /^[^aeiou]*[aeiou]([^aeiou])\1(ing|ed)$/.test(w));
// each of the suffix levels shows every way of the rule
yes("ing-1 has a dropped e and a plain -ing", words("ing-1").some((w) => w === "making") && words("ing-1").some((w) => w === "jumping"));
yes("ed-1 shows plain, d only and ied", words("ed-1").some((w) => w.endsWith("ied")) && words("ed-1").some((w) => /[^aeiou]ed$/.test(w) && !w.endsWith("ied")) && words("ed-1").some((w) => w === "liked"));
yes("plural-1 has -s and -es words", words("plural-1").some((w) => w.endsWith("es")) && words("plural-1").some((w) => /[^e]s$/.test(w) && !w.endsWith("ss")));
const p2 = level("plural-2").items.map((i) => i.word);
yes("plural-2 has ies words and vowel+y words", p2.some((w) => w.endsWith("ies")) && p2.some((w) => /[aeiou]ys$/.test(w)));
// the plural rule table itself, from the teaching text
eq("boxes", addPlural("box"), "boxes");
eq("babies", addPlural("baby"), "babies");
eq("toys", addPlural("toy"), "toys");
eq("running", doubled("run", "ing"), "running");
eq("making", addIng("make"), "making");
eq("tried", addEd("try"), "tried");
// every plural-es word really ends in s, x, ch or sh before the es
for (const it of level("plural-1").items) if (it.word.endsWith("es")) yes(`plural-1: ${it.base} ends in s/x/ch/sh`, /(s|x|ch|sh)$/.test(it.base ?? ""));

// ---------- homophones ----------
const GROUPS = [["there", "their", "they're"], ["to", "too", "two"], ["by", "buy", "bye"], ["here", "hear"], ["see", "sea"], ["one", "won"], ["no", "know"], ["your", "you're"], ["its", "it's"], ["where", "wear", "were"], ["write", "right"], ["new", "knew"], ["whose", "who's"]];
let homophoneItems = 0;
const homLevels = LEVELS.filter((l) => l.id.startsWith("homophones"));
yes("three homophone levels", homLevels.length === 3);
const seenGroups = new Set<number>();
for (const l of homLevels) {
    for (const it of l.items) {
        homophoneItems++;
        const where = `homophone "${it.sentence}"`;
        yes(where + ": has choices", !!it.choices && it.choices.length >= 2);
        const choices = it.choices ?? [];
        yes(where + ": answer first in choices", choices[0] === it.word);
        yes(where + ": choices are distinct", new Set(choices).size === choices.length);
        const g = GROUPS.findIndex((grp) => choices.every((c) => grp.includes(c)));
        yes(where + ": choices are one homophone group", g >= 0);
        if (g >= 0) seenGroups.add(g);
        // exactly one choice is accepted by the real check
        const accepted = choices.filter((c) => check(c, it, "uk") === "right");
        eq(where + ": exactly one choice is right", accepted, [it.word]);
        // the sentence has the answer once and none of the other choices
        yes(where + ": has the answer", sentenceOf(it, "uk").match(wordRe(it.word, "gi"))?.length === 1);
        for (const c of choices.slice(1)) yes(where + `: does not contain "${c}"`, !wordRe(c).test(it.sentence));
        // the sentence read out hides the answer; the blank is shown
        yes(where + ": spoken sentence hides the answer", !wordRe(it.word).test(spokenSentence(it, "uk")) && spokenSentence(it, "uk").includes("buzz"));
        yes(where + ": blank shown", blanked(it, "uk").includes("___") && !wordRe(it.word).test(blanked(it, "uk")));
        // swapping in a wrong choice is a different sentence
        for (const c of choices.slice(1)) yes(where + ": a wrong choice changes the sentence", replaceWord(it.sentence, it.word, c, "i") !== it.sentence);
    }
}
yes("every homophone group is used", seenGroups.size === GROUPS.length, `${seenGroups.size} of ${GROUPS.length}`);
// the three-way sets are each decided by their sentence: every member of there/their/they're and to/too/two is the answer once
for (const grp of [GROUPS[0], GROUPS[1]]) for (const w of grp) yes(`homophones-1 asks for ${w}`, level("homophones-1").items.some((i) => i.word === w));
// the contraction answers are followed by something that works with "are" or "is" (they are coming, you are right, it is time, who is coming)
for (const it of homLevels.flatMap((l) => l.items).filter((i) => i.word.includes("'"))) {
    const after = it.sentence.slice(it.sentence.toLowerCase().indexOf(it.word.toLowerCase()) + it.word.length).trim().split(/[\s.!?]/)[0];
    yes(`contraction "${it.word}" is followed by a word that fits "are/is" (${after})`, /^(coming|right|time|ready|going|here|late|nice|kind|wrong|)$/.test(after) || after === "");
}

// ---------- UK and US spelling ----------
yes("variants are one-to-one", new Set(VARIANTS.map((v) => v[0])).size === VARIANTS.length && new Set(VARIANTS.map((v) => v[1])).size === VARIANTS.length);
for (const [uk, us] of VARIANTS) {
    yes(`${uk} differs from ${us}`, uk !== us);
    eq(`toUS ${uk}`, toUS(uk), us);
    eq(`toUK ${us}`, toUK(us), uk);
    eq(`round trip ${uk}`, toUK(toUS(`The ${uk} one.`)), `The ${uk} one.`);
    eq(`capital ${uk}`, toUS(uk[0].toUpperCase() + uk.slice(1)), us[0].toUpperCase() + us.slice(1));
    yes(`${uk} is used in a level`, [...ALL_ITEMS.values()].some((i) => i.word === uk));
}
eq("toUS leaves other words alone", toUS("The cat sat on the mat."), "The cat sat on the mat.");
eq("a longer word is not changed", toUS("colourful"), "colourful");
const colourItem = ALL_ITEMS.get("colour")!;
eq("colour in UK", spellingOf(colourItem, "uk"), "colour");
eq("colour in US", spellingOf(colourItem, "us"), "color");
eq("US sentence", sentenceOf(colourItem, "us"), "What color is your bag?");
eq("US blank", blanked(colourItem, "us"), "What ___ is your bag?");
eq("UK typed in UK", check("colour", colourItem, "uk"), "right");
eq("US typed in US", check("color", colourItem, "us"), "right");
eq("US typed in UK counts with a note", check("color", colourItem, "uk"), "other");
eq("UK typed in US counts with a note", check("colour", colourItem, "us"), "other");
eq("a wrong spelling in US", check("colr", colourItem, "us"), "wrong");
eq("capitals and spaces are fine", check("  CoLoUr ", colourItem, "uk"), "right");
eq("curly apostrophe", normalise("they\u2019re"), "they're");
for (const it of ALL_ITEMS.values()) {
    eq(`US/UK round trip of the sentence "${it.sentence}"`, toUK(toUS(it.sentence)), it.sentence);
    eq(`US/UK round trip of ${it.word}`, toUK(toUS(it.word)), it.word);
}
// the US sentences have no UK-only word left, and the UK ones none of the US words
for (const [uk, us] of VARIANTS) {
    for (const it of ALL_ITEMS.values()) {
        yes(`US sentence "${it.sentence}" has no "${uk}"`, !wordRe(uk).test(sentenceOf(it, "us")));
        yes(`UK sentence "${it.sentence}" has no "${us}"`, !wordRe(us).test(it.sentence));
    }
}

// ---------- the sentences ----------
for (const l of LEVELS) {
    const ids = new Set<string>();
    const seen = new Set<string>();
    for (const it of l.items) {
        const where = `${l.id}: ${it.word}`;
        yes(where + " id is unique", !ids.has(it.id));
        ids.add(it.id);
        if (!it.choices) {
            yes(where + " is not a duplicate", !seen.has(it.word.toLowerCase()));
            seen.add(it.word.toLowerCase());
        }
        yes(where + " is letters only", /^[A-Za-z']+$/.test(it.word));
        yes(where + " sentence has the word once", (it.sentence.match(wordRe(it.word, "gi")) ?? []).length === 1, it.sentence);
        yes(where + " sentence is short", it.sentence.split(" ").length <= 12 && it.sentence.length <= 70, it.sentence);
        yes(where + " sentence ends in punctuation", /[.!?"]$/.test(it.sentence));
        for (const r of ["uk", "us"] as Region[]) {
            const b = blanked(it, r);
            yes(where + ` ${r} blank has no word`, b.includes("___") && !wordRe(spellingOf(it, r)).test(b), b);
        }
        yes(where + " has an example sentence with no line break", !/[\n\r|]/.test(it.sentence));
    }
    yes(`${l.id} has a rule card`, l.rule.heading.length > 5 && l.rule.text.length > 40 && l.rule.examples.length >= 3);
    yes(`${l.id} rule text is two or three short sentences`, (l.rule.text.match(/[.!?](\s|$)/g) ?? []).length <= 3, l.rule.text);
    yes(`${l.id} has at least 10 words`, l.items.length >= 10);
}
eq("levels and worlds", [LEVELS.length, WORLDS.length], [31, 6]);
yes("level ids are unique", new Set(LEVELS.map((l) => l.id)).size === LEVELS.length);
for (const w of WORLDS) yes(`world ${w.name} has levels`, LEVELS.some((l) => l.world === w.id));
for (const l of LEVELS) yes(`${l.id} is in a real world`, l.world >= 0 && l.world < WORLDS.length);
// rule examples are real words of the level, apart from homophones
for (const l of LEVELS.filter((l) => !l.id.startsWith("homophones") && !l.id.startsWith("y"))) {
    for (const e of l.rule.examples) yes(`${l.id}: example ${e} is in the level`, l.items.some((i) => i.word === e), "not in the list");
}

// ---------- the official lists ----------
eq("Years 3 and 4 list has 100 entries", Y34_ENTRIES.length, 100);
eq("Years 5 and 6 list has 100 entries", Y56_ENTRIES.length, 100);
yes("Y3/4 entries are unique", new Set(Y34_ENTRIES).size === 100);
yes("Y5/6 entries are unique", new Set(Y56_ENTRIES).size === 100);
eq("Y3/4 first and last", [Y34_ENTRIES[0], Y34_ENTRIES[99]], ["accident(ally)", "woman/women"]);
eq("Y5/6 first and last", [Y56_ENTRIES[0], Y56_ENTRIES[99]], ["accommodate", "yacht"]);
for (const w of ["February", "library", "through", "straight", "strength", "potatoes", "peculiar"]) yes(`Y3/4 has ${w}`, Y34_ENTRIES.includes(w));
for (const w of ["rhythm", "queue", "conscience*", "yacht", "necessary", "mischievous", "parliament"]) yes(`Y5/6 has ${w}`, Y56_ENTRIES.includes(w));
// how many words to practise: one per entry, one more for each "a/b" and each "(ally)" style ending
const count = (list: readonly string[], odd: Record<string, number>) => list.reduce((n, e) => n + (odd[e] ?? (e.includes("/") ? e.split("/").length : /\w\(\w+\)$/.test(e) ? 2 : 1)), 0);
eq("Y3/4 words to practise", Y34_ENTRIES.flatMap(expand).length, count(Y34_ENTRIES, {}));
eq("Y5/6 words to practise", Y56_ENTRIES.flatMap(expand).length, count(Y56_ENTRIES, { "criticise (critic + ise)": 1, "equip (\u2013ped, \u2013ment)": 2 }));
eq("Y3/4 practice words are 109", Y34_ENTRIES.flatMap(expand).length, 109);
eq("Y5/6 practice words are 103", Y56_ENTRIES.flatMap(expand).length, 103);
const inLevels = (prefix: string) => LEVELS.filter((l) => l.id.startsWith(prefix)).flatMap((l) => l.items.map((i) => i.word));
eq("Y3/4 levels hold exactly the expanded list", inLevels("y34"), Y34_ENTRIES.flatMap(expand));
eq("Y5/6 levels hold exactly the expanded list", inLevels("y56"), Y56_ENTRIES.flatMap(expand));
eq("five levels per list", [LEVELS.filter((l) => l.id.startsWith("y34")).length, LEVELS.filter((l) => l.id.startsWith("y56")).length], [5, 5]);
for (const e of [...Y34_ENTRIES, ...Y56_ENTRIES]) for (const w of expand(e)) yes(`official word ${w} has a sentence`, SENTENCE_OF.has(w.toLowerCase()));
yes("no sentences for words that are not on the lists", SENTENCE_OF.size === 109 + 103, String(SENTENCE_OF.size));
for (const w of ["accidentally", "possession", "eighth", "women", "although", "immediately", "equipped", "criticise", "conscience", "yacht"]) yes(`${w} is practised`, ALL_ITEMS.has(w));

// ---------- the letter diff, by hand ----------
const show = (cells: Cell[]) => cells.map((c) => `${c.op}:${c.got || "-"}>${c.want || "-"}`).join(" ");
eq("missing letter: frend / friend", show(diff("frend", "friend")), "match:f>f match:r>r missing:->i match:e>e match:n>n match:d>d");
eq("swapped letters: freind / friend", show(diff("freind", "friend")), "match:f>f match:r>r swap:e>i swap:i>e match:n>n match:d>d");
eq("swapped letters: becuase / because", show(diff("becuase", "because")), "match:b>b match:e>e match:c>c swap:u>a swap:a>u match:s>s match:e>e");
eq("missing at the end: ther / there", show(diff("ther", "there")), "match:t>t match:h>h match:e>e match:r>r missing:->e");
eq("missing in the middle: wich / which", show(diff("wich", "which")), "match:w>w missing:->h match:i>i match:c>c match:h>h");
{
    const g = diff("gren", "green");
    eq("a missing double letter: gren / green", [g.filter((c) => c.op === "missing").map((c) => c.want), g.filter((c) => c.op === "match").length, g.length], [["e"], 4, 5]);
}
eq("different letter: cot / cat", show(diff("cot", "cat")), "match:c>c sub:o>a match:t>t");
eq("all wrong: dog / cat", show(diff("dog", "cat")), "sub:d>c sub:o>a sub:g>t");
eq("nothing typed", show(diff("", "cat")), "missing:->c missing:->a missing:->t");
eq("everything extra", show(diff("ab", "")), "extra:a>- extra:b>-");
eq("capitals are ignored", show(diff("CAT", "cat")), "match:c>c match:a>a match:t>t");
{
    const extra = diff("friiend", "friend");
    eq("extra letter: counts", [extra.filter((c) => c.op === "extra").length, extra.filter((c) => c.op === "match").length, extra.length], [1, 6, 7]);
    eq("extra letter is an i", extra.find((c) => c.op === "extra")?.got, "i");
    const dbl = diff("hapy", "happy");
    eq("a missing double letter", [dbl.filter((c) => c.op === "missing").length, dbl.find((c) => c.op === "missing")?.want], [1, "p"]);
    eq("the right word is all matches", diff("friend", "friend").every((c) => c.op === "match"), true);
    eq("editDistance of a swap is one", editDistance(diff("freind", "friend")), 1);
    eq("editDistance of a missing letter is one", editDistance(diff("frend", "friend")), 1);
    eq("lettersRight", lettersRight(diff("frend", "friend")), 5);
    eq("describe: missing", describeDiff(diff("frend", "friend")), "5 of 6 letters are in the right place: a letter is missing (i).");
    eq("describe: swapped", describeDiff(diff("freind", "friend")), "4 of 6 letters are in the right place: two letters are swapped.");
    eq("describe: extra", describeDiff(diff("friiend", "friend")), "6 of 6 letters are in the right place: there is one letter too many (i).");
    eq("describe: different", describeDiff(diff("cot", "cat")), "2 of 3 letters are in the right place: one letter is different (o should be a).");
}
// the diff must always be a faithful picture: typed letters and right letters read back in order, and the cost is the best possible
const rand = rng(12345);
const alphabet = "abcdefghijklmnopqrstuvwxy'";
let randomPairs = 0;
for (let n = 0; n < 4000; n++) {
    const len = (k: number) => 1 + Math.floor(rand() * k);
    const make = (k: number) => Array.from({ length: len(k) }, () => alphabet[Math.floor(rand() * (n % 3 === 0 ? 4 : alphabet.length))]).join("");
    const a = make(7);
    const b = n % 2 ? make(7) : a.slice(0, 2) + make(3) + a.slice(2);
    const cells = diff(a, b);
    randomPairs++;
    if (cells.map((c) => c.got).join("") !== a) fail("diff typed letters read back", `${a} / ${b}`);
    if (cells.map((c) => c.want).join("") !== b) fail("diff right letters read back", `${a} / ${b}`);
    if (editDistance(cells) !== osa(a, b)) fail("diff cost is the best possible", `${a} / ${b}: ${editDistance(cells)} vs ${osa(a, b)}`);
    for (const c of cells) if ((c.op === "match") !== (c.got === c.want && c.got !== "")) fail("match only when equal", `${a} / ${b}`);
    for (let k = 0; k < cells.length; k++) if (cells[k].op === "swap" && cells[k + 1]?.op !== "swap") if (cells[k - 1]?.op !== "swap") fail("swaps come in pairs", `${a} / ${b}`);
}

// ---------- plausible wrong spellings: a hand list, rejected and shown with the right diff ----------
const WRONG: [string, string][] = [
    ["frend", "friend"], ["freind", "friend"], ["becuase", "because"], ["becos", "because"], ["wich", "which"], ["thier", "their"], ["there", "their"],
    ["they'er", "they're"], ["definately", "definite"], ["neccessary", "necessary"], ["necesary", "necessary"], ["seperate", "separate"], ["libary", "library"],
    ["febuary", "February"], ["wensday", "wednesday"], ["beutiful", "beautiful"], ["peple", "people"], ["sed", "said"], ["wos", "was"], ["cum", "come"],
    ["wuz", "was"], ["rite", "write"], ["gren", "green"], ["bote", "boat"], ["kake", "cake"], ["runing", "running"], ["stoped", "stopped"], ["makeing", "making"],
    ["tryed", "tried"], ["babys", "babies"], ["boxs", "boxes"], ["dishs", "dishes"], ["fish", "ship"], ["tre", "tree"], ["snale", "snail"], ["rane", "rain"],
    ["wether", "weather"], ["enuff", "enough"], ["thort", "thought"], ["tomorow", "tomorrow"], ["bicicle", "bicycle"], ["intresting", "interesting"],
    ["goverment", "government"], ["enviroment", "environment"], ["embarass", "embarrass"], ["rythm", "rhythm"], ["ryhme", "rhyme"], ["queu", "queue"],
    ["yot", "yacht"], ["restarant", "restaurant"], ["sinceerly", "sincerely"], ["occured", "occur"], ["cemetary", "cemetery"], ["disasterous", "disastrous"],
];
let handWrong = 0;
for (const [typed, right] of WRONG) {
    const it: Item = ALL_ITEMS.get(right.toLowerCase()) ?? { id: right, word: right, sentence: `The word is ${right}.` };
    handWrong++;
    const rightCorrect = typed.toLowerCase() === right.toLowerCase();
    yes(`wrong spelling ${typed} is not ${right}`, !rightCorrect);
    // "there" for "their" is a real word, but it is wrong for a "their" item; the check works on the item
    eq(`check rejects ${typed} for ${right}`, check(typed, it, "uk"), "wrong");
    const cells = diff(typed, right);
    yes(`diff for ${typed}/${right} shows a mistake`, cells.some((c) => c.op !== "match"));
    eq(`diff for ${typed}/${right} reads back`, [cells.map((c) => c.got).join(""), cells.map((c) => c.want).join("")], [typed.toLowerCase(), right.toLowerCase()]);
    eq(`diff cost for ${typed}/${right}`, editDistance(cells), osa(typed.toLowerCase(), right.toLowerCase()));
}

// ---------- every level: solvable, not solved at the start, wrong tries rejected ----------
let solvable = 0;
let rejected = 0;
const mutations = (w: string): string[] => {
    const out = new Set<string>();
    const lw = w.toLowerCase();
    for (let i = 0; i < lw.length; i++) {
        out.add(lw.slice(0, i) + lw.slice(i + 1)); // a letter missing
        out.add(lw.slice(0, i) + lw[i] + lw.slice(i)); // a letter twice
        const other = isVowel(lw[i]) ? (lw[i] === "a" ? "e" : "a") : lw[i] === "t" ? "d" : "t";
        out.add(lw.slice(0, i) + other + lw.slice(i + 1)); // a different letter
        if (lw[i + 1] && lw[i + 1] !== lw[i]) out.add(lw.slice(0, i) + lw[i + 1] + lw[i] + lw.slice(i + 2)); // two letters swapped
    }
    out.delete(lw);
    out.delete("");
    return [...out];
};
for (const l of LEVELS) {
    for (const region of ["uk", "us"] as Region[]) {
        for (const it of l.items) {
            const right = spellingOf(it, region);
            eq(`${l.id}/${region}: ${right} is solved by its spelling`, check(right, it, region), "right");
            solvable++;
            eq(`${l.id}/${region}: ${right} is not solved at the start`, check("", it, region), "wrong");
            eq(`${l.id}/${region}: ${right} is not solved by one space`, check(" ", it, region), "wrong");
            yes(`${l.id}/${region}: the start state shows a blank, not the word`, !wordRe(right).test(blanked(it, region)));
        }
    }
    for (const it of l.items) {
        const alts = new Set([it.word.toLowerCase(), spellingOf(it, "us").toLowerCase()]);
        for (const typed of mutations(it.word)) {
            if (alts.has(typed)) continue;
            // a mutation can be another choice of a homophone item or the other region's spelling; skip real accepted answers
            if (check(typed, it, "uk") !== "wrong") continue;
            rejected++;
            const cells = diff(typed, it.word);
            if (cells.map((c) => c.got).join("") !== typed || cells.map((c) => c.want).join("") !== it.word.toLowerCase()) fail(`diff of ${typed} for ${it.word}`, "does not read back");
            if (editDistance(cells) !== osa(typed, it.word.toLowerCase())) fail(`diff cost of ${typed} for ${it.word}`, "not the best");
            if (editDistance(cells) > 1) fail(`one slip in ${it.word}`, `${typed} costs ${editDistance(cells)}`);
            if (!cells.some((c) => c.op !== "match")) fail(`diff of ${typed} for ${it.word}`, "shows no mistake");
        }
    }
}
yes("at least 30 wrong spellings rejected", rejected + handWrong >= 30);

// ---------- hints ----------
eq("hint 1: blanks", hintText("friend", 1), "_ _ _ _ _ _");
eq("hint 2: first letter", hintText("friend", 2), "f _ _ _ _ _");
eq("hint 3: two letters", hintText("friend", 3), "f r _ _ _ _");
eq("hint with an apostrophe", hintText("they're", 2), "t _ _ _ ' _ _");
eq("hint never shows a whole short word", hintText("to", 3), "t _");

// ---------- spaced repetition ----------
{
    const T = 1_000_000;
    const DAY = 24 * 60 * 60 * 1000;
    let p: Progress = {};
    p = grade(p, "a", true, T);
    eq("a new word spelled right starts in box 2", p.a, { box: 2, due: T + DAY });
    p = grade(p, "a", true, T);
    eq("right again: box 3, back in 3 days", p.a, { box: 3, due: T + 3 * DAY });
    yes("box 3 is learned", isLearned(p, "a"));
    p = grade(p, "a", true, T);
    p = grade(p, "a", true, T);
    p = grade(p, "a", true, T);
    eq("boxes stop at the top", p.a.box, MAX_BOX);
    eq("top box comes back after 21 days", p.a.due, T + 21 * DAY);
    p = grade(p, "a", false, T);
    eq("a miss goes back to box 1 and is due today", p.a, { box: 1, due: T });
    yes("box 1 is not learned", !isLearned(p, "a"));
    p = grade(p, "a", true, T);
    eq("after a miss, one right moves to box 2", p.a.box, 2);
    eq("the days table", [...INTERVAL_DAYS], [0, 0, 1, 3, 7, 21]);
    eq("learned box", LEARNED_BOX, 3);
    const items = ["x", "y", "z"].map((w) => ({ id: w, word: w, sentence: `A ${w}.` }));
    const q: Progress = { x: { box: 1, due: T - 5 }, y: { box: 3, due: T + 3 * DAY }, z: { box: 2, due: T - 100 } };
    eq("due words, most overdue first", dueItems(q, items, T).map((i) => i.id), ["z", "x"]);
    eq("a word never seen is not due", dueItems({}, items, T), []);
    eq("review round holds the due words", reviewSession(q, items, T).map((i) => i.id), ["z", "x"]);
    eq("review round is empty when nothing is due", reviewSession({}, items, T), []);
    // requeue: a missed word comes back RETRY_GAP words later
    const queue: Item[] = Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`, word: `w${i}`, sentence: "" }));
    const again = requeue(queue, 2, queue[2]);
    eq("requeue adds one", again.length, 11);
    eq("requeue puts it 3 words later", again[2 + 1 + RETRY_GAP].id, "w2");
    eq("requeue keeps the other words in order", again.filter((_, i) => i !== 2 + 1 + RETRY_GAP).map((i) => i.id), queue.map((i) => i.id));
    eq("near the end it goes last", requeue(queue, 8, queue[8]).at(-1)?.id, "w8");
    eq("retry gap is 3", RETRY_GAP, 3);
    // stars
    eq("clean round is 3 stars", starsFor(0, 10), 3);
    eq("a few slips is 2 stars", starsFor(2, 10), 2);
    eq("a quarter of the words is still 2 stars", starsFor(3, 10), 2);
    eq("many slips is 1 star", starsFor(4, 10), 1);
    // choosing the words for a round
    const small = level("cvc-a").items;
    eq("a small level uses every word", pickSession(small, {}, T, 1).map((i) => i.id).sort(), small.map((i) => i.id).sort());
    const big = level("y34-1").items;
    const pick = pickSession(big, {}, T, 7);
    eq("a big level gives 10 words", [pick.length, new Set(pick.map((i) => i.id)).size, SESSION_SIZE], [10, 10, 10]);
    yes("every picked word is in the level", pick.every((i) => big.some((b) => b.id === i.id)));
    eq("same seed, same round", pickSession(big, {}, T, 7).map((i) => i.id), pick.map((i) => i.id));
    const mastered: Progress = {};
    for (const it of big.slice(0, 13)) mastered[it.id] = { box: 5, due: T + 21 * DAY };
    const weak = big.slice(13).map((i) => i.id);
    const pick2 = pickSession(big, mastered, T, 3).map((i) => i.id);
    yes("words you know well wait their turn", weak.every((id) => pick2.includes(id)) || pick2.every((id) => weak.includes(id) || mastered[id].box === 5), pick2.join());
    yes("unseen words come before mastered ones", pick2.filter((id) => weak.includes(id)).length === Math.min(10, weak.length), `${pick2.filter((id) => weak.includes(id)).length} of ${weak.length}`);
    const dueWeak: Progress = {};
    for (const it of big) dueWeak[it.id] = { box: 4, due: T + DAY };
    dueWeak[big[0].id] = { box: 1, due: T - 1 };
    yes("a due word is always picked", pickSession(big, dueWeak, T, 99).some((i) => i.id === big[0].id));
}

// ---------- the statutory counts and all ids at once ----------
yes("every id in the game maps to an item", [...ALL_ITEMS.values()].every((it) => ALL_ITEMS.get(it.id) === it));
yes("the sentence lines never carry a bar or a tab", [...ALL_ITEMS.values()].every((i) => !/[|\t]/.test(i.sentence)));

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
const total = [...ALL_ITEMS.values()].length;
console.log(
    `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable (${solvable} word checks in UK and US spelling), none solved at the start, ${rejected + handWrong} wrong spellings rejected (${handWrong} by hand), ` +
        `${total} items with sentences, ${homophoneItems} homophone sentences with exactly one right choice, official lists ${Y34_ENTRIES.length} + ${Y56_ENTRIES.length} entries (${Y34_ENTRIES.flatMap(expand).length} + ${Y56_ENTRIES.flatMap(expand).length} words), ${VARIANTS.length} UK/US pairs, ${randomPairs} random diffs checked against edit distance`,
);
