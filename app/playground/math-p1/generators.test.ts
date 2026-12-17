// Checks every Primary 1 question generator many times over: the answer is right (recomputed from the picture),
// the choices are fair, and the numbers stay inside the Primary 1 syllabus. Run with: npm run test:math
import { GENERATORS, moneyValue, rng, timeText, words, type Question, type Visual } from "./generators";
import { LEVELS, MIXED, ROUND_LENGTH, WORLDS, makeRound } from "./levels";
import { sayText } from "./say";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

/** Evaluate "12+5", "40-3", "4*5" or "20/4" (whole numbers, left to right, no brackets). */
function calc(expr: string): number {
    const tokens = expr.match(/\d+|[-+*/]/g)!;
    let v = Number(tokens[0]);
    for (let i = 1; i < tokens.length; i += 2) {
        const n = Number(tokens[i + 1]);
        const op = tokens[i];
        v = op === "+" ? v + n : op === "-" ? v - n : op === "*" ? v * n : v / n;
    }
    return v;
}

const vis = (q: Question) => q.visual;
const correctChoice = (q: Question) => (q.answer.kind === "choice" ? q.answer.choices[q.answer.correct] : undefined);

/** Gen-specific checks that rebuild the answer from what the picture shows. */
function semantic(g: string, d: number, q: Question, where: string) {
    const v = vis(q);
    const a = q.answer;
    const value = a.kind === "number" ? a.value : NaN;
    switch (g) {
        case "count":
            if (v?.t !== "objects") return fail(where, "no objects");
            if (a.kind === "number" ? a.value !== v.n : correctChoice(q)?.text !== String(v.n)) fail(where, `count ${v.n} vs answer`);
            if (v.n > 100 || v.n < 1) fail(where, "count out of range");
            break;
        case "placeValue":
            if (v?.t === "blocks" && value !== v.tens * 10 + v.ones) fail(where, "blocks do not match the number");
            break;
        case "numberWords": {
            const text = correctChoice(q)?.text ?? "";
            const shown = v?.t === "big" ? v.text : "";
            if (!(words(Number(text)) === shown || text === words(Number(shown)))) fail(where, `words ${shown} / ${text}`);
            break;
        }
        case "compareSets": {
            if (v?.t !== "pair" || v.a.t !== "objects" || v.b.t !== "objects") return fail(where, "no pair");
            const more = q.prompt.includes("more");
            const want = v.a.n === v.b.n ? 2 : (v.a.n > v.b.n) === more ? 0 : 1;
            if (a.kind !== "choice" || a.correct !== want) fail(where, "wrong group chosen");
            if (d < 3 && v.a.n === v.b.n) fail(where, "equal groups below level 3");
            break;
        }
        case "greaterSmaller": {
            const [x, y] = q.prompt.match(/\d+/g)!.map(Number);
            const want = q.prompt.includes("greater") ? Math.max(x, y) : Math.min(x, y);
            if (correctChoice(q)?.text !== String(want) || x === y) fail(where, "wrong number");
            break;
        }
        case "orderNumbers": {
            const nums = (q.prompt.match(/\d+/g) ?? []).map(Number);
            const up = q.prompt.includes("smallest");
            const want = [...nums].sort((x, y) => (up ? x - y : y - x)).join(", ");
            if (correctChoice(q)?.text !== want) fail(where, "wrong order");
            break;
        }
        case "ordinal":
            if (v?.t !== "row") return fail(where, "no row");
            if (q.prompt.startsWith("Which")) {
                const idx = Number(/(\d+)(st|nd|rd|th)/.exec(q.prompt)![1]) - 1;
                if (correctChoice(q)?.text !== v.items[idx]) fail(where, "wrong animal");
            } else {
                const emoji = q.prompt.split(" ")[3];
                const idx = v.items.indexOf(emoji);
                const suffix = ["st", "nd", "rd"][idx] ?? "th";
                if (correctChoice(q)?.text !== `${idx + 1}${suffix}`) fail(where, "wrong place");
            }
            break;
        case "numberPattern": {
            if (v?.t !== "sequence") return fail(where, "no sequence");
            const full = v.items.map((x) => (x === null ? value : x));
            const steps = new Set(full.slice(1).map((x, i) => x - full[i]));
            if (steps.size !== 1) fail(where, `the filled-in sequence is not a pattern: ${full.join(",")}`);
            const step = Math.abs([...steps][0]);
            if (d === 1 && ![1, 2].includes(step)) fail(where, `level 1 counts by 1 or 2, not ${step}`);
            if (d > 1 && ![2, 5, 10].includes(step)) fail(where, `unexpected step ${step}`);
            if (v.items.indexOf(null) < 1 || v.items.filter((x) => x === null).length !== 1) fail(where, "one gap, not at the start");
            if (full.some((x) => x < 0 || x > 100)) fail(where, "pattern out of range");
            break;
        }
        case "addPictures":
            if (v?.t !== "sets") return fail(where, "no sets");
            if (value !== v.sets[0].n + v.sets[1].n) fail(where, "sets do not add up");
            if (d === 1 && value > 10) fail(where, "level 1 sums go to 10");
            break;
        case "subtractPictures":
            if (v?.t !== "objects" || v.crossed === undefined) return fail(where, "no crossed objects");
            if (value !== v.n - v.crossed) fail(where, "crossed objects do not match");
            break;
        case "numberBond":
        case "factFamily": {
            if (v?.t !== "bond") return fail(where, "no bond");
            const parts = [v.whole, v.a, v.b];
            if (g === "numberBond") {
                const known = parts.filter((x): x is number => x !== null);
                if (known.length !== 2) return fail(where, "a bond needs exactly one missing number");
                const w = v.whole ?? (v.a as number) + (v.b as number);
                const full = [w, v.a ?? w - (v.b as number), v.b ?? w - (v.a as number)];
                if (value !== (v.whole === null ? full[0] : v.a === null ? full[1] : full[2])) fail(where, "wrong missing number");
            } else if (v.whole !== (v.a as number) + (v.b as number)) fail(where, "bond does not add up");
            break;
        }
        case "addThree":
            if (value > 20) fail(where, "sum over 20");
            break;
        case "mental": {
            const n = q.prompt.match(/\d+/g)!.map(Number);
            if (q.prompt.includes("+") && n[0] % 10 + (n[1] < 10 ? n[1] : 0) > 9) fail(where, "adding ones needs renaming");
            if (q.prompt.includes("−") && n[1] < 10 && n[0] % 10 < n[1]) fail(where, "taking away ones needs renaming");
            if (n[1] >= 10 && n[1] % 10 !== 0) fail(where, "tens question uses a number that is not a ten");
            break;
        }
        case "algorithm": {
            if (v?.t !== "vertical") return fail(where, "no vertical sum");
            const ones = v.op === "+" ? (v.a % 10) + (v.b % 10) > 9 : v.a % 10 < v.b % 10;
            if (d === 1 ? ones : d === 3 && v.op === "−" ? !ones : d === 2 && v.op === "+" ? !ones : false) fail(where, `renaming does not match level ${d}`);
            if (v.a > 100 || v.b > 100) fail(where, "number over 100");
            break;
        }
        case "equalGroups":
        case "multiply": {
            if (v?.t !== "groups") return fail(where, "no groups");
            if (value !== v.groups * v.each || value > 40) fail(where, "product wrong or over 40");
            if (![2, 3, 4, 5, 10].includes(v.each)) fail(where, `unexpected table ${v.each}`);
            break;
        }
        case "divide": {
            const total = Number(q.prompt.match(/^\d+/)![0]);
            if (total > 20 || !Number.isInteger(value) || total % value !== 0) fail(where, "division is not exact or over 20");
            break;
        }
        case "clockRead":
            if (v?.t !== "clock") return fail(where, "no clock");
            if (correctChoice(q)?.text !== timeText(v.h, v.m)) fail(where, "wrong time");
            if (d === 1 && ![0, 30].includes(v.m)) fail(where, "level 1 is o'clock and half past");
            break;
        case "clockPick": {
            const want = q.prompt.match(/\d+:\d\d/)![0];
            const c = correctChoice(q)?.visual;
            if (c?.t !== "clock" || timeText(c.h, c.m) !== want) fail(where, "the right clock is not the one asked for");
            if (a.kind === "choice") {
                const faces = a.choices.map((x) => (x.visual?.t === "clock" ? timeText(x.visual.h, x.visual.m) : "?"));
                if (faces.filter((f) => f === want).length !== 1) fail(where, "two clocks show the asked time");
            }
            break;
        }
        case "amPm": {
            const m = /at (\d+):(\d\d)/.exec(q.prompt)!;
            const h = Number(m[1]);
            const text = correctChoice(q)?.text;
            const early = /wakes|breakfast|starts|sun rises/.test(q.prompt);
            if ((text === "am") !== early || h < 1 || h > 12) fail(where, "am/pm wrong");
            break;
        }
        case "duration": {
            if (v?.t !== "clock") return fail(where, "no clock");
            const half = q.prompt.includes("half an hour");
            let h = v.h, m = v.m + (half ? 30 : 60);
            if (m >= 60) { m -= 60; h = h === 12 ? 1 : h + 1; }
            if (correctChoice(q)?.text !== timeText(h, m)) fail(where, "wrong time later");
            break;
        }
        case "compareLength": {
            if (v?.t !== "bars") return fail(where, "no bars");
            const cms = v.items.map((i) => i.cm);
            const want = q.prompt.includes("longest") ? Math.max(...cms) : Math.min(...cms);
            if (a.kind !== "choice" || cms[a.correct] !== want || new Set(cms).size !== cms.length) fail(where, "wrong ribbon or equal ribbons");
            break;
        }
        case "measureRuler":
            if (v?.t !== "ruler" || value !== v.cm || v.cm > 15) fail(where, "ruler mismatch");
            break;
        case "lengthDiff":
            if (v?.t !== "bars" || value !== v.items[0].cm - v.items[1].cm) fail(where, "length difference wrong");
            break;
        case "countCoins":
        case "countDollars": {
            if (v?.t !== "coins") return fail(where, "no coins");
            const cents = v.items.reduce((p, c) => p + moneyValue(c), 0);
            if (g === "countCoins" ? value !== cents || cents > 100 : value * 100 !== cents || cents > 10000) fail(where, `money total ${cents} vs ${value}`);
            break;
        }
        case "moneyCompare": {
            if (v?.t !== "pair" || v.a.t !== "coins" || v.b.t !== "coins") return fail(where, "no purses");
            const sum = (x: Visual) => (x.t === "coins" ? x.items.reduce((p, c) => p + moneyValue(c), 0) : 0);
            const more = q.prompt.includes("more");
            const want = sum(v.a) === sum(v.b) ? -1 : (sum(v.a) > sum(v.b)) === more ? 0 : 1;
            if (a.kind !== "choice" || a.correct !== want) fail(where, "wrong purse");
            break;
        }
        case "shapeName":
            if (v?.t !== "shape" || correctChoice(q)?.text !== v.name) fail(where, "wrong shape name");
            break;
        case "shapeClue": {
            const clue = q.prompt.replace("Which shape am I? ", "");
            const pairs: Record<string, string> = { "I have 3 sides and 3 corners.": "triangle", "I have 4 equal sides.": "square", "I have 4 sides. Two are long and two are short.": "rectangle", "I am round and I have no corners.": "circle", "I have 1 straight side and 1 curved side.": "half circle", "I have 2 straight sides and 1 curved side.": "quarter circle" };
            const c = correctChoice(q)?.visual;
            if (c?.t !== "shape" || c.name !== pairs[clue]) fail(where, "clue does not match the shape");
            break;
        }
        case "figureCount": {
            if (v?.t !== "figure") return fail(where, "no figure");
            const s = ["quarter circles", "half circles", "circles", "squares", "rectangles", "triangles"].find((p) => q.prompt.includes(` ${p} `))!;
            const name = s.replace(/s$/, "");
            if (v.pieces.filter((p) => p.shape === name).length !== Number(correctChoice(q)?.text)) fail(where, "wrong shape count");
            break;
        }
        case "pictureGraph": {
            if (v?.t !== "graph") return fail(where, "no graph");
            const rows = v.rows;
            if (new Set(rows.map((r) => r.n)).size !== rows.length) fail(where, "tied graph");
            const em = [...q.prompt.matchAll(/\p{Extended_Pictographic}/gu)].map((m) => m[0]);
            if (q.prompt.startsWith("How many more")) {
                const n1 = rows.find((r) => r.emoji === em[0])!.n, n2 = rows.find((r) => r.emoji === em[1])!.n;
                if (value !== n1 - n2 || n1 <= n2) fail(where, "graph difference wrong");
            } else if (q.prompt.startsWith("How many")) {
                if (correctChoice(q)?.text !== String(rows.find((r) => r.emoji === em[0])!.n)) fail(where, "graph count wrong");
            } else {
                const most = q.prompt.includes("most");
                const best = rows.reduce((p, c) => ((most ? c.n > p.n : c.n < p.n) ? c : p));
                if (correctChoice(q)?.text !== best.emoji) fail(where, "graph most/fewest wrong");
            }
            break;
        }
    }
}

function generic(g: string, d: number, seed: number, q: Question) {
    const where = `${g} d${d}`;
    const tag = `${where} seed ${seed}`;
    if (!q.prompt.trim() || !q.explain.trim()) fail(where, `empty text (${tag})`);
    if (q.gen !== g) fail(where, `gen name is ${q.gen}`);
    const a = q.answer;
    if (a.kind === "number") {
        if (!Number.isInteger(a.value) || a.value < 0 || a.value > 100) fail(where, `number answer ${a.value} out of 0 to 100 (${tag})`);
    } else {
        const keys = a.choices.map((c) => JSON.stringify(c));
        if (a.choices.length < 2 || a.choices.length > 4) fail(where, `${a.choices.length} choices (${tag})`);
        if (new Set(keys).size !== keys.length) fail(where, `duplicate choices (${tag})`);
        if (a.correct < 0 || a.correct >= a.choices.length) fail(where, `correct index out of range (${tag})`);
        if (a.choices.some((c) => (c.text ?? "") === "" && !c.visual)) fail(where, `empty choice (${tag})`);
    }
    if (q.expr !== undefined && a.kind === "number") {
        const v = calc(q.expr);
        if (v !== a.value) fail(where, `${q.expr} is ${v} but the answer is ${a.value} (${tag})`);
        const nums = q.expr.match(/\d+/g)!.map(Number);
        if (nums.some((x) => x > 100)) fail(where, `a number over 100 in ${q.expr} (${tag})`);
        if (/\*/.test(q.expr) && v > 40) fail(where, `multiplying past 40: ${q.expr}`);
        if (/\//.test(q.expr) && (nums[0] > 20 || nums[0] % nums[1] !== 0)) fail(where, `dividing past 20 or not exact: ${q.expr}`);
        if (a.value < 0) fail(where, `negative answer in ${q.expr}`);
    }
    semantic(g, d, q, where);
}

// ---------- run every generator, every difficulty, many seeds ----------
let made = 0;
for (const [g, gen] of Object.entries(GENERATORS)) {
    for (const d of [1, 2, 3]) {
        for (let seed = 1; seed <= 300; seed++) {
            let q: Question;
            try {
                q = gen(rng(seed * 7919 + d), d);
            } catch (e) {
                fail(`${g} d${d}`, `threw: ${(e as Error).message} (seed ${seed})`);
                break;
            }
            made++;
            generic(g, d, seed, q);
        }
    }
}

// ---------- the number words ----------
eq("words", [0, 7, 13, 14, 20, 21, 40, 47, 90, 99, 100].map(words), ["zero", "seven", "thirteen", "fourteen", "twenty", "twenty-one", "forty", "forty-seven", "ninety", "ninety-nine", "one hundred"]);
eq("time text", [timeText(3, 0), timeText(12, 5), timeText(7, 45)], ["3:00", "12:05", "7:45"]);
eq("money value", ["5c", "50c", "$1", "$10", "$50"].map(moneyValue), [5, 50, 100, 1000, 5000]);
eq("same seed, same question", JSON.stringify(GENERATORS.mental(rng(5), 2)), JSON.stringify(GENERATORS.mental(rng(5), 2)));

// ---------- reading questions aloud ----------
eq("say sums", [sayText("5 + 3 = ?"), sayText("12 − 4 = ?"), sayText("4 × 5 = ?")], ["5 plus 3 equals what", "12 minus 4 equals what", "4 times 5 equals what"]);
eq("say ordinals", sayText("Which one is 3rd from the left?"), "Which one is third from the left?");
eq("say money and units", [sayText("Mei Ling has $20. She buys a book for $8."), sayText("How long is it in cm?")], ["Mei Ling has 20 dollars. She buys a book for 8 dollars.", "How long is it in centimetres?"]);
eq("say leaves pictures out", sayText("How many 🍎 are there?"), "How many are there?");
eq("say am and pm", sayText("School ends at 1:00. Is it am or pm?"), "School ends at 1:00. Is it A M or P M?");
eq("every prompt can be spoken", LEVELS.flatMap((l) => makeRound(l, 9)).every((q) => !/[−+×÷=$]/.test(sayText(q.prompt))), true);

// ---------- the course ----------
const ids = LEVELS.map((l) => l.id);
eq("level ids are unique", new Set(ids).size, ids.length);
eq("sticker are unique", new Set(LEVELS.map((l) => l.sticker)).size, LEVELS.length);
eq("every generator is used by a level", Object.keys(GENERATORS).filter((g) => !LEVELS.some((l) => l.gens.some(([x]) => x === g))), []);
for (const l of LEVELS) {
    for (const [g, d] of l.gens) {
        if (!GENERATORS[g]) fail(l.id, `unknown generator ${g}`);
        if (![1, 2, 3].includes(d)) fail(l.id, `difficulty ${d}`);
    }
    for (const seed of [1, 2, 3, 4, 5]) {
        const round = makeRound(l, seed);
        if (round.length !== ROUND_LENGTH) fail(l.id, `round has ${round.length} questions`);
        const distinct = new Set(round.map((q) => JSON.stringify([q.prompt, q.visual]))).size;
        if (distinct < 8) fail(l.id, `only ${distinct} different questions in a round`);
    }
}
for (const seed of [1, 2, 3]) {
    const mixed = makeRound(MIXED, seed);
    if (mixed.length !== ROUND_LENGTH || new Set(mixed.map((q) => q.gen)).size < 4) fail("mixed", "mixed review should cover several topics");
}
eq("worlds", WORLDS.map((w) => w.id), ["count", "compare", "patterns", "add20", "add100", "times", "time", "length", "money", "shapes"]);

for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${made} questions from ${Object.keys(GENERATORS).length} generators, ${LEVELS.length} levels in ${WORLDS.length} worlds`);
process.exit(failed ? 1 : 0);
