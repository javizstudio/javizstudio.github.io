// Checks the IELTS word list, the answer checking, the spaced repetition, the quizzes, and that every listening
// drill says what its answer says (the spoken text is read back by a separate parser). Run with: npm run test:ielts
import { canon, matches, MONTHS } from "./check";
import { DAY, INTERVAL_DAYS, MAX_BOX, dueWords, gapSentence, makeQuiz, newWords, progressOf, quizItem, review, rng, spellItem, type Item, type Srs } from "./vocab";
import { DRILLS, makeDrill, makeDrillRound, spokenDigits, spokenLetters, spokenNumber, spokenPrice, spokenTime, spokenYear, type DrillKind } from "./drills";
import { PASSAGES } from "./passages";
import { TOPICS, WORDS, wordsOf } from "./words";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const esc = (s: string) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");

// ---------- the word list ----------
eq("topics", TOPICS.length, 8);
for (const t of TOPICS) eq(`words in ${t.id}`, wordsOf(t.id).length, 14);
eq("every word is unique", new Set(WORDS.map((w) => w.w)).size, WORDS.length);
for (const w of WORDS) {
    if (!new RegExp(`\\b${esc(w.w)}\\b`, "i").test(w.ex)) fail("examples", `"${w.w}" is not in its example: ${w.ex}`);
    if (new RegExp(`\\b${esc(w.w)}\\b`, "i").test(w.def)) fail("meanings", `the meaning of "${w.w}" uses the word itself`);
    if (w.def.length < 12 || w.ex.length < 25 || !/[.]$/.test(w.ex)) fail("text", `"${w.w}" has a thin meaning or example`);
    if (!TOPICS.some((t) => t.id === w.topic)) fail("topics", `${w.w} has topic ${w.topic}`);
}

// ---------- checking typed answers ----------
eq("letters ignore case, spaces and hyphens", ["WHITLOCK", "whit lock", "Whit-lock"].map((x) => matches("letters", ["Whitlock"], x)), [true, true, true]);
eq("letters need the right spelling", matches("letters", ["Whitlock"], "Whitlok"), false);
eq("numbers ignore commas and %", [matches("number", ["3450"], "3,450"), matches("number", ["40"], "40%"), matches("number", ["12.5"], "12.50"), matches("number", ["95"], "59")], [true, true, true, false]);
eq("prices", [matches("price", ["12.50"], "£12.50"), matches("price", ["12.50"], "12.5"), matches("price", ["0.50"], "50p"), matches("price", ["95.00"], "£95"), matches("price", ["12.50"], "12.05"), matches("price", ["0.50"], "50 pence"), matches("price", ["0.50"], "£0.50")], [true, true, true, true, false, true, true]);
eq("times", [matches("time", ["4:45"], "4.45"), matches("time", ["4:45"], "445"), matches("time", ["4:45"], "04:45"), matches("time", ["4:45"], "4:45 pm"), matches("time", ["4:45"], "16:45"), matches("time", ["4:45"], "5:45"), matches("time", ["7:00"], "7")], [true, true, true, true, true, false, true]);
eq("dates", [matches("date", ["3 March"], "3rd March"), matches("date", ["3 March"], "March 3"), matches("date", ["3 March"], "the 3rd of march"), matches("date", ["3 March"], "3 Mar"), matches("date", ["3 March"], "4 March"), matches("date", ["3 March 2024"], "3 March"), matches("date", ["3 March 2024"], "3rd March, 2024")], [true, true, true, true, false, false, true]);
eq("phone numbers ignore spaces", matches("phone", ["07700945312"], "07700 945 312"), true);
eq("text ignores 14th vs 14", matches("text", ["14", "fourteenth"], "14th"), true);
eq("empty never matches", [matches("text", ["x"], ""), matches("number", ["0"], "abc"), matches("time", ["1:00"], "")], [false, false, false]);

// ---------- spaced repetition ----------
const t0 = 1_000_000_000_000;
let srs: Srs = {};
eq("a new word is not due", dueWords(srs, WORDS, t0).length, 0);
eq("new words", newWords(srs, WORDS).length, WORDS.length);
srs = review(srs, "curriculum", true, t0);
eq("first success goes to box 0", srs.curriculum.box, 0);
srs = review(srs, "curriculum", true, t0);
eq("second success goes to box 1, due in a day", [srs.curriculum.box, srs.curriculum.due - t0], [1, DAY]);
srs = review(srs, "curriculum", true, t0 + DAY);
srs = review(srs, "curriculum", true, t0 + 4 * DAY);
srs = review(srs, "curriculum", true, t0 + 8 * DAY);
srs = review(srs, "curriculum", true, t0 + 9 * DAY);
eq("the top box is the last one", srs.curriculum.box, MAX_BOX);
eq("intervals grow", INTERVAL_DAYS.every((d, i) => i === 0 || d > INTERVAL_DAYS[i - 1]), true);
const due = srs.curriculum.due;
eq("not due before its time, due after", [dueWords(srs, WORDS, due - 1).length, dueWords(srs, WORDS, due).length], [0, 1]);
srs = review(srs, "curriculum", false, due);
eq("forgetting sends a word back to box 0", srs.curriculum.box, 0);
srs = review(srs, "salary", true, t0);
eq("progress counts", progressOf(srs, WORDS), { total: WORDS.length, seen: 2, learned: 0, mastered: 0 });

// ---------- quizzes ----------
let quizzes = 0;
for (let seed = 1; seed <= 150; seed++) {
    for (const item of makeQuiz(WORDS, 10, rng(seed))) {
        quizzes++;
        const o = item.options ?? [];
        if (item.kind !== "choice" || o.length !== 4 || new Set(o).size !== 4 || item.correct === undefined || item.correct < 0 || item.correct > 3) {
            fail("quiz shape", `${item.id}: ${o.length} options, correct ${item.correct}`);
            continue;
        }
        const [type, ...rest] = item.id.split(":");
        const w = WORDS.find((x) => x.w === rest.join(":"))!;
        const right = o[item.correct];
        if (type === "word" || type === "gap") {
            if (right !== w.w) fail(`quiz ${type}`, `${item.id}: the right option is "${right}"`);
        } else if (right !== w.def) fail(`quiz ${type}`, `${item.id}: the right option is not the meaning`);
        if (type === "gap" && (!item.prompt.includes("_____") || new RegExp(`\\b${esc(w.w)}\\b`, "i").test(item.prompt))) fail("quiz gap", `${item.id}: the gap sentence still shows the word`);
        if (type === "word" && item.prompt.toLowerCase().includes(w.w.toLowerCase() + " ")) fail("quiz word", `${item.id}: the question gives the word away`);
        if (type === "listen" && (item.audio?.[0].text !== w.w || item.prompt.toLowerCase().includes(w.w.toLowerCase()))) fail("quiz listen", `${item.id}: audio or prompt wrong`);
        if (!item.explain) fail("quiz", `${item.id}: no explanation`);
    }
}
for (const w of WORDS) {
    if (!gapSentence(w).includes("_____")) fail("gap sentences", w.w);
    const s = spellItem(w);
    if (!matches(s.norm!, s.answers!, w.w) || s.audio?.[0].text !== w.w) fail("spelling items", w.w);
    for (const kind of ["meaning", "word", "gap", "listen"] as const) quizItem(rng(3), w, kind);
}
eq("a quiz has the number of questions asked for", makeQuiz(WORDS.slice(0, 5), 10, rng(1)).length, 10);

// ---------- the listening drills: read the spoken text back ----------
const NUM: Record<string, number> = Object.fromEntries(["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"].map((w, i) => [w, i]));
const TEN: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
/** "one thousand two hundred and fifty" -> 1250 */
function readNumber(text: string): number {
    let total = 0;
    let chunk = 0;
    for (const word of text.toLowerCase().split(/[\s-]+/)) {
        if (word in NUM) chunk += NUM[word];
        else if (word in TEN) chunk += TEN[word];
        else if (word === "hundred") chunk *= 100;
        else if (word === "thousand") {
            total += chunk * 1000;
            chunk = 0;
        } else if (word !== "and") return NaN;
    }
    return total + chunk;
}
function readDigits(text: string): string {
    let out = "";
    const words = text.toLowerCase().replace(/,/g, " ").split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
        const mult = words[i] === "double" ? 2 : words[i] === "triple" ? 3 : 1;
        const w = mult > 1 ? words[++i] : words[i];
        out += (w === "oh" ? "0" : String(NUM[w])).repeat(mult);
    }
    return out;
}
const readLetters = (text: string) => text.split(", ").map((t) => (t.startsWith("double ") ? t[7].repeat(2) : t)).join("");
function readYear(text: string): number {
    const m = /^(nineteen|twenty|two thousand)(?: and)?\s*(.*)$/.exec(text)!;
    const rest = m[2] ? readNumber(m[2]) : 0;
    return (m[1] === "nineteen" ? 1900 : m[1] === "twenty" ? 2000 : 2000) + rest;
}
function readTime(text: string): string {
    const hour = (w: string) => NUM[w];
    let m: RegExpExecArray | null;
    if ((m = /^(\w+) o'clock$/.exec(text))) return `${hour(m[1])}:00`;
    if ((m = /^half past (\w+)$/.exec(text))) return `${hour(m[1])}:30`;
    if ((m = /^quarter past (\w+)$/.exec(text))) return `${hour(m[1])}:15`;
    if ((m = /^quarter to (\w+)$/.exec(text))) return `${((hour(m[1]) + 10) % 12) + 1}:45`;
    if ((m = /^([\w-]+) past (\w+)$/.exec(text))) return `${hour(m[2])}:${String(readNumber(m[1])).padStart(2, "0")}`;
    if ((m = /^([\w-]+) to (\w+)$/.exec(text))) return `${((hour(m[2]) + 10) % 12) + 1}:${60 - readNumber(m[1])}`;
    if ((m = /^(\w+) oh (\w+)$/.exec(text))) return `${hour(m[1])}:0${NUM[m[2]]}`;
    m = /^(\w+) ([\w-]+)$/.exec(text)!;
    return `${hour(m[1])}:${String(readNumber(m[2])).padStart(2, "0")}`;
}

eq("spoken numbers", [spokenNumber(7), spokenNumber(19), spokenNumber(40), spokenNumber(412), spokenNumber(1250), spokenNumber(2005), spokenNumber(9900)], ["seven", "nineteen", "forty", "four hundred and twelve", "one thousand two hundred and fifty", "two thousand and five", "nine thousand nine hundred"]);
eq("spoken digits", spokenDigits(["07700", "945312"]), "oh double seven double oh, nine four five three one two");
eq("spoken letters", [spokenLetters("Brown"), spokenLetters("Williams"), spokenLetters("Mulligan")], ["B, R, O, W, N", "W, I, double L, I, A, M, S", "M, U, double L, I, G, A, N"]);
eq("spoken years", [spokenYear(1995), spokenYear(2000), spokenYear(2005), spokenYear(2015), spokenYear(2024)], ["nineteen ninety-five", "two thousand", "two thousand and five", "twenty fifteen", "twenty twenty-four"]);
eq("spoken times", [spokenTime(5, 0, false), spokenTime(5, 45, false), spokenTime(3, 20, false), spokenTime(3, 40, false), spokenTime(4, 5, true), spokenTime(4, 45, true), spokenTime(12, 30, false)], ["five o'clock", "quarter to six", "twenty past three", "twenty to four", "four oh five", "four forty-five", "half past twelve"]);
eq("spoken prices", [spokenPrice(12, 50), spokenPrice(1, 0), spokenPrice(0, 50), spokenPrice(95, 99)], ["twelve pounds fifty", "one pound", "fifty pence", "ninety-five pounds ninety-nine"]);

const kinds = DRILLS.map((d) => d.kind) as DrillKind[];
let drills = 0;
for (const kind of kinds) {
    for (let seed = 1; seed <= 400; seed++) {
        const level = seed % 2 + 1;
        const q = makeDrill(kind, rng(seed * 31 + level), level);
        drills++;
        const spoken = q.audio?.map((p) => p.text).join(" ") ?? "";
        const ans = q.answers?.[0] ?? "";
        const where = `drill ${kind}`;
        if (q.kind !== "type" || !q.norm || !q.audio || !spoken) { fail(where, "not a typed listening question"); continue; }
        if (!matches(q.norm, q.answers!, ans)) fail(where, `the answer ${ans} does not match itself`);
        let heard: string;
        let want: string;
        if (kind === "number") {
            if (spoken.endsWith("per cent")) { heard = String(readNumber(spoken.replace(" per cent", ""))); want = canon("number", ans); }
            else if (spoken.includes(" point ")) { const [a, b] = spoken.split(" point "); heard = `${readNumber(a)}.${NUM[b]}`; want = ans; }
            else { heard = String(readNumber(spoken)); want = canon("number", ans); }
        } else if (kind === "phone") { heard = readDigits(spoken); want = ans; }
        else if (kind === "spelling") { heard = readLetters(spoken).toLowerCase(); want = ans.toLowerCase(); }
        else if (kind === "price") {
            const m = /^(.*?) (pound|pounds)(?: (.*))?$/.exec(spoken);
            const pence = /^(.*) pence$/.exec(spoken);
            heard = pence ? `0.${readNumber(pence[1])}` : `${readNumber(m![1])}.${String(m![3] ? readNumber(m![3]) : 0).padStart(2, "0")}`;
            want = ans;
        } else if (kind === "time") { heard = readTime(spoken); want = ans; }
        else {
            const [datePart, yearPart] = spoken.split(", ");
            const m = /^(?:the (.+) of (\w+)|(\w+) the (.+))$/.exec(datePart)!;
            const ord = m[1] ?? m[4];
            const month = (m[2] ?? m[3]).toLowerCase();
            const day = (ORDINAL_WORDS.indexOf(ord));
            const mi = MONTHS.indexOf(month);
            heard = `${day} ${mi}${yearPart ? ` ${readYear(yearPart)}` : ""}`;
            const a = /^(\d+) (\w+)(?: (\d{4}))?$/.exec(ans)!;
            want = `${a[1]} ${MONTHS.indexOf(a[2].toLowerCase())}${a[3] ? ` ${a[3]}` : ""}`;
            if (new Date(2024, mi, day).getMonth() !== mi) fail(where, `${ans} is not a real date`);
        }
        if (heard !== want) fail(where, `says "${spoken}" but the answer is ${ans} (heard ${heard}, wanted ${want})`);
    }
    const round = makeDrillRound(kind, rng(7), 8);
    if (round.length !== 8 || new Set(round.map((x) => x.id)).size < 6) fail(`round ${kind}`, "too many repeated questions in a round");
}
import { ORDINALS as ORDINAL_WORDS } from "./drills";
eq("the drills are the six IELTS favourites", kinds, ["number", "phone", "date", "time", "price", "spelling"]);

// ---------- passages ----------
eq("passages", PASSAGES.length, 6);
eq("passage ids are unique", new Set(PASSAGES.map((p) => p.id)).size, PASSAGES.length);
for (const p of PASSAGES) {
    const script = p.script.map((l) => l.text).join(" ").toLowerCase();
    if (p.script.length < 5 || p.questions.length < 5) fail(`passage ${p.id}`, "too short");
    if (p.script.some((l) => l.who !== 0 && l.who !== 1)) fail(`passage ${p.id}`, "a line has no speaker");
    p.questions.forEach((q, i) => {
        const where = `passage ${p.id} Q${i + 1}`;
        if (!script.includes(q.evidence.toLowerCase())) fail(where, `the script does not contain "${q.evidence}"`);
        if (q.kind === "fill") {
            if (!q.answers.every((a) => matches(q.norm, q.answers, a))) fail(where, "an accepted answer does not match itself");
            if (new Set(q.answers.map((a) => canon(q.norm, a))).size < 1) fail(where, "no answers");
        } else {
            if (q.options.length !== 3 || new Set(q.options).size !== 3 || q.correct < 0 || q.correct > 2) fail(where, "bad options");
        }
    });
    // answers that are typed in should not be given away by the question itself
    for (const q of p.questions) if (q.kind === "fill" && q.answers.some((a) => a.length > 3 && q.label.toLowerCase().includes(a.toLowerCase()))) fail(`passage ${p.id}`, `the question "${q.label}" gives its answer away`);
}
const types = new Set(PASSAGES.flatMap((p) => p.questions.map((q) => (q.kind === "fill" ? q.norm : "choice"))));
eq("passages test several skills", ["choice", "letters", "number", "phone", "date", "time", "price", "text"].every((t) => types.has(t as never)), true);

// the shape of an Item for the UI
const sample: Item = makeDrill("time", rng(1));
eq("an item has what the UI needs", [typeof sample.id, sample.kind, Array.isArray(sample.audio), typeof sample.explain], ["string", "type", true, "string"]);

for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${WORDS.length} words, ${quizzes} quiz questions, ${drills} drill questions, ${PASSAGES.length} passages`);
process.exit(failed ? 1 : 0);
