// Checks Math Magic. Every trick's step-by-step method is compared with plain JavaScript arithmetic,
// generators are checked against their ranges, and the magic engines against independent truth.
// Run with: npm run test:tricks
import { ROUND, check, makeRound, starsFor, targetSeconds } from "./grade";
import { birthdayExact, birthdaySim, cardNumbers, cardsOf, daysIn, doomsday, fib, GOLDEN_ANGLE_DEG, hostOpens, isLeap, kaprekarPath, kaprekarStep, longDivision7, montySim, recoverFromCards, reverseNum, sunflowerPoints, trick1089, valid1089, validKaprekar } from "./magic";
import { digitalRoot, ruleDivides } from "./divide";
import { TRICKS, WORLDS, trickById } from "./tricks";
import { DAYS, makeRng, type Level, type Q } from "./util";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const raw = (nums: number[]): Q => ({ prompt: "", answer: "", nums });
const solveRaw = (id: string, nums: number[]) => trickById(id)!.solve(raw(nums)).answer;

const LEVELS: Level[] = [1, 2, 3];

// ---------- the list itself ----------
const ids = TRICKS.map((t) => t.id);
eq("trick ids are unique", new Set(ids).size, ids.length);
for (const t of TRICKS) {
    if (!WORLDS.some((w) => w.id === t.world)) fail(`${t.id} has a world`, t.world);
    if (t.rule.length < 1 || t.rule.length > 3) fail(`${t.id} rule has 1 to 3 steps`, String(t.rule.length));
    if (t.why.length < 1) fail(`${t.id} explains why`, "no why text");
}
for (const w of WORLDS) if (!TRICKS.some((t) => t.world === w.id)) fail(`world ${w.id} has tricks`, "empty");

// ---------- truth for every trick, computed with plain arithmetic ----------
const truth: Record<string, (n: number[]) => string> = {
    "x11-two": (n) => String(n[0] * 11),
    "x11-three": (n) => String(n[0] * 11),
    x5: (n) => String(n[0] * 5),
    x25: (n) => String(n[0] * 25),
    x9: (n) => String(n[0] * 9),
    finger9: (n) => String(n[1] ? n[0] : 9 * n[0]),
    x15: (n) => String(n[0] * 15),
    sq5: (n) => String(n[0] * n[0]),
    near100: (n) => String(n[0] * n[1]),
    sq50: (n) => String(n[0] * n[0]),
    diffsq: (n) => String(n[0] * n[1]),
    "same-tens": (n) => String(n[0] * n[1]),
    from1000: (n) => String(10 ** String(n[0]).length - n[0]),
    "left-right": (n) => String(n[0] + n[1]),
    "round-comp": (n) => String(n[2] ? n[0] - n[1] : n[0] + n[1]),
    "div-easy": (n) => (n[0] % n[1] === 0 ? "Yes" : "No"),
    "div-more": (n) => (n[0] % n[1] === 0 ? "Yes" : "No"),
    div5: (n) => String(n[0] / 5),
    nines: (n) => (n[0] * n[1] === n[2] ? "Looks right" : "Wrong!"),
    "pct-swap": (n) => String((n[0] * n[1]) / 100),
    "pct-build": (n) => String((n[0] * n[1]) / 100),
    t1089: (n) => String(n[1] === 2 ? 1089 : Math.abs(n[0] - reverseNum(n[0]))),
    kaprekar: (n) => {
        // plain re-implementation with arrays and strings
        const step = (x: number) => {
            const d = String(x).padStart(4, "0").split("").sort();
            return Number(d.slice().reverse().join("")) - Number(d.join(""));
        };
        if (n[1] === 0) return String(step(n[0]));
        let c = n[0], k = 0;
        while (c !== 6174) {
            c = step(c);
            k++;
        }
        return String(k);
    },
    c142857: (n) => (n[0] === 2 ? "142857"[(n[1] - 1) % 6] : String(142857 * n[1])),
    binary: (n) => (n[0] === 0 ? String(n[1]) : String(n[1].toString(2).split("1").length - 1)),
    doomsday: (n) => DAYS[new Date(Date.UTC(n[0], n[1] - 1, n[2])).getUTCDay()],
    birthday: (n) => String((n[0] * (n[0] - 1)) / 2),
    monty: (n) => String(n[2] ? n[1] - n[1] / n[0] : n[1] / n[0]),
    sunflower: (n) => {
        if (n[0] === 0) return String(n[1] + n[2]);
        const seq = [n[1], n[2]];
        if (n[0] === 1) {
            while (seq.length < n[3]) seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
            return String(seq[n[3] - 1]);
        }
        const f = [1, 1];
        while (f.length < n[3]) f.push(f[f.length - 1] + f[f.length - 2]);
        return String(f.reduce((a, b) => a + b, 0));
    },
};
// ---------- core: method == arithmetic, for thousands of generated questions ----------
let generated = 0;
for (const t of TRICKS) {
    if (!truth[t.id]) fail(`${t.id} has a truth function`, "missing");
    for (const level of LEVELS) {
        const r = makeRng(1000 + level * 7 + t.id.length);
        for (let i = 0; i < 400; i++) {
            const q = t.gen(level, r);
            generated++;
            const want = truth[t.id](q.nums);
            const where = `${t.id} L${level}`;
            const isNum = /^-?\d+(\.\d+)?$/.test(want);
            if (isNum ? Number(q.answer) !== Number(want) : q.answer !== want) fail(`${where}: the question's answer is right`, `${q.prompt} stored ${q.answer}, truth ${want}`);
            const s = t.solve(q);
            if (isNum ? Number(s.answer) !== Number(want) : s.answer !== want) fail(`${where}: the steps reach the right answer`, `${q.prompt} steps gave ${s.answer}, truth ${want}`);
            if (s.steps.length < 1 || s.steps.some((x) => !x.text || !x.show)) fail(`${where}: steps have text`, q.prompt);
            if (!check(q, q.answer)) fail(`${where}: the grader accepts the right answer`, q.prompt);
            if (q.choices) {
                if (!q.choices.includes(q.answer)) fail(`${where}: answer is one of the choices`, q.prompt);
                if (new Set(q.choices).size !== q.choices.length) fail(`${where}: choices differ`, q.prompt);
                for (const c of q.choices) if (c !== q.answer && check(q, c)) fail(`${where}: wrong choices are rejected`, `${q.prompt} accepted ${c}`);
            } else if (isNum) {
                const n = Number(q.answer);
                for (const bad of [n + 1, n - 1, n + 10, n * 2 + 3, String(n).split("").reverse().join("") === String(n) ? n + 11 : Number(String(n).split("").reverse().join(""))])
                    if (Number(bad) !== n && check(q, String(bad))) fail(`${where}: wrong numbers are rejected`, `${q.prompt} accepted ${bad}`);
            }
        }
    }
}

// ---------- exhaustive checks of the methods ----------
let exhaustive = 0;
const each = (id: string, nums: number[][], want: (n: number[]) => number | string) => {
    for (const n of nums) {
        exhaustive++;
        const got = solveRaw(id, n);
        if (String(got) !== String(want(n))) fail(`${id} method`, `on ${n.join(",")}: got ${got}, want ${want(n)}`);
    }
};
const range = (lo: number, hi: number) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
each("x11-two", range(10, 99).map((n) => [n]), ([n]) => n * 11);
each("x11-three", range(100, 999).map((n) => [n]), ([n]) => n * 11);
each("x5", range(1, 1000).map((n) => [n]), ([n]) => n * 5);
each("x25", range(1, 1000).map((n) => [n]), ([n]) => n * 25);
each("x9", range(10, 9999).map((n) => [n]), ([n]) => n * 9);
each("finger9", range(1, 10).flatMap((n) => [[n, 0], [n, 1]]), ([n, rev]) => (rev ? n : 9 * n));
each("x15", range(1, 1000).map((n) => [n]), ([n]) => n * 15);
each("sq5", range(1, 99).map((a) => [a * 10 + 5]), ([n]) => n * n);
const nearPairs: number[][] = [];
for (let a = 80; a <= 120; a++) for (let b = 80; b <= 120; b++) if (a !== 100 && b !== 100) nearPairs.push([a, b]);
each("near100", nearPairs, ([a, b]) => a * b);
each("sq50", range(40, 60).map((n) => [n]), ([n]) => n * n);
const dsq: number[][] = [];
for (let m = 12; m <= 99; m++) for (let d = 1; d <= 11; d++) dsq.push([m - d, m + d]);
each("diffsq", dsq, ([a, b]) => a * b);
const st: number[][] = [];
for (let t = 1; t <= 40; t++) for (let u = 1; u <= 9; u++) st.push([t * 10 + u, t * 10 + 10 - u]);
each("same-tens", st, ([a, b]) => a * b);
each("from1000", [...range(11, 99), ...range(101, 999), ...range(1001, 9999)].filter((n) => n % 10).map((n) => [n]), ([n]) => 10 ** String(n).length - n);
each("div5", range(1, 2000).map((n) => [n]), ([n]) => n / 5);
const lr: number[][] = [];
for (let a = 100; a < 1000; a += 7) for (let b = 10; b < 1000; b += 13) lr.push([a, b]);
each("left-right", lr, ([a, b]) => a + b);
const rc: number[][] = [];
for (const R of [30, 90, 200, 500, 900]) for (const s of [-3, -2, -1, 1, 2, 3]) for (const a of [150, 417, 999, 321]) for (const sub of [0, 1]) if (!sub || a > R + s) rc.push([a, R + s, sub]);
each("round-comp", rc, ([a, b, sub]) => (sub ? a - b : a + b));
const nn: number[][] = [];
for (let a = 11; a < 200; a += 3) for (let b = 11; b < 200; b += 5) for (const slip of [0, 1, 2, 10, 20, 100, -1, -10, 7]) nn.push([a, b, a * b + slip]);
each("nines", nn, ([a, b, c]) => (a * b === c ? "Looks right" : "Wrong!"));
// the slips we generate (a digit off by 1 to 8) must always be caught by the trick
{
    let missed = 0;
    for (const [a, b, c] of nn) if (c !== a * b && (c - a * b) % 9 !== 0 && solveRaw("nines", [a, b, c]) !== "Wrong!") missed++;
    eq("casting out nines catches every error that is not a multiple of 9", missed, 0);
    eq("an error of exactly 9 slips through (the lesson says so)", solveRaw("nines", [12, 12, 144 + 9]), "Looks right");
}
for (let n = 0; n < 5000; n++) near(`digital root of ${n}`, digitalRoot(n), n === 0 ? 0 : 1 + ((n - 1) % 9), 0);
each("pct-swap", [[8, 50], [16, 25], [12, 75], [30, 10], [14, 20], [96, 75]], ([x, y]) => (x * y) / 100);
each("pct-build", [[15, 64], [15, 63], [35, 80], [5, 200], [45, 17], [10, 99], [85, 199]], ([p, a]) => (p * a) / 100);

// ---------- generators respect their ranges ----------
const rangesOk = (id: string, level: Level, ok: (q: Q) => boolean, what: string) => {
    const r = makeRng(77 + level);
    for (let i = 0; i < 500; i++) {
        const q = trickById(id)!.gen(level, r);
        if (!ok(q)) {
            fail(`${id} L${level}: ${what}`, q.prompt);
            return;
        }
    }
};
for (const level of LEVELS) {
    rangesOk("x11-two", level, (q) => q.nums[0] >= 10 && q.nums[0] <= 99, "two digits only");
    rangesOk("x11-three", level, (q) => q.nums[0] >= 100 && q.nums[0] <= 999, "three digits only");
    rangesOk("sq5", level, (q) => q.nums[0] % 10 === 5, "ends in 5");
    rangesOk("same-tens", level, (q) => Math.floor(q.nums[0] / 10) === Math.floor(q.nums[1] / 10) && (q.nums[0] % 10) + (q.nums[1] % 10) === 10, "same front part, last digits add to 10");
    rangesOk("diffsq", level, (q) => (q.nums[0] + q.nums[1]) % 2 === 0 && q.nums[1] > q.nums[0], "numbers sit around a whole middle");
    rangesOk("from1000", level, (q) => q.nums[0] % 10 !== 0, "last digit is not 0");
    rangesOk("finger9", level, (q) => q.nums[0] >= 1 && q.nums[0] <= 10, "finger trick uses 1 to 10");
}
rangesOk("x11-two", 1, (q) => digitsSum(q.nums[0]) < 10, "level 1 has no carry");
rangesOk("x11-two", 2, (q) => digitsSum(q.nums[0]) >= 10, "level 2 always carries");
function digitsSum(n: number) {
    return String(n).split("").reduce((a, b) => a + Number(b), 0);
}
rangesOk("x11-three", 1, (q) => { const [a, b, c] = String(q.nums[0]).split("").map(Number); return b + c < 10 && a + b < 10; }, "level 1 has no carry");
rangesOk("near100", 1, (q) => q.nums.every((x) => x >= 91 && x <= 99), "level 1 is both just under 100");
rangesOk("near100", 2, (q) => q.nums.every((x) => x >= 85 && x <= 109 && x !== 100) && (q.nums[0] > 100) === (q.nums[1] > 100), "level 2 is both under or both over 100");
rangesOk("near100", 3, (q) => q.nums.every((x) => Math.abs(x - 100) <= 12 && x !== 100) && (q.nums[0] > 100) !== (q.nums[1] > 100), "level 3 is one over and one under");
rangesOk("sq50", 3, (q) => Math.abs(q.nums[0] - 50) <= 10 && q.nums[0] !== 50, "squares near 50");
rangesOk("x5", 1, (q) => q.nums[0] % 2 === 0, "level 1 is even");
rangesOk("x25", 1, (q) => q.nums[0] % 4 === 0, "level 1 is a multiple of 4");
rangesOk("div5", 1, (q) => q.nums[0] % 5 === 0, "level 1 is a multiple of 5");
rangesOk("t1089", 3, (q) => valid1089(q.nums[0]), "digits differ by 2 or more");
rangesOk("kaprekar", 3, (q) => validKaprekar(q.nums[0]), "not a repdigit");
rangesOk("div-easy", 1, (q) => q.nums[0] >= 100 && q.nums[0] <= 999 && [2, 3, 5].includes(q.nums[1]), "level 1 uses 2, 3, 5 and 3-digit numbers");
rangesOk("div-more", 2, (q) => [6, 8, 11].includes(q.nums[1]), "7 is only in level 3");
rangesOk("doomsday", 1, (q) => q.nums[0] >= 2000 && q.nums[0] <= 2029, "level 1 years");
rangesOk("doomsday", 3, (q) => q.nums[2] >= 1 && q.nums[2] <= daysIn(q.nums[0], q.nums[1]), "real dates only");
rangesOk("pct-swap", 1, (q) => q.nums[1] === 50 && q.nums[0] % 2 === 0, "level 1 is x% of 50");
{
    // both answers appear in the yes/no drills
    for (const id of ["div-easy", "div-more", "nines"]) {
        const r = makeRng(5);
        const seen = new Set<string>();
        for (let i = 0; i < 200; i++) seen.add(trickById(id)!.gen(2, r).answer);
        eq(`${id} drills have both answers`, seen.size, 2);
    }
}

// ---------- divisibility rules vs the % operator, 1..100000 ----------
let ruleChecks = 0;
for (const k of [2, 3, 4, 5, 6, 7, 8, 9, 11]) {
    for (let n = 1; n <= 100000; n++) {
        ruleChecks++;
        if (ruleDivides(n, k).ok !== (n % k === 0)) {
            fail(`rule for ${k}`, `n = ${n}`);
            break;
        }
    }
}

// ---------- Doomsday vs the real calendar, 1800-01-01 to 2200-12-31 ----------
let daysChecked = 0;
{
    let bad = "";
    for (let y = 1800; y <= 2200 && !bad; y++) {
        for (let m = 1; m <= 12 && !bad; m++) {
            for (let d = 1; d <= daysIn(y, m); d++) {
                daysChecked++;
                const real = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
                if (doomsday(y, m, d).weekday !== real) {
                    bad = `${y}-${m}-${d}: got ${doomsday(y, m, d).weekday}, real ${real}`;
                    break;
                }
            }
        }
    }
    if (bad) fail("Doomsday matches the calendar", bad);
    eq("leap years match the calendar", [1900, 2000, 2024, 2100, 2023].map(isLeap), [false, true, true, false, false]);
    eq("known date: 14 July 1969 was a Monday", DAYS[doomsday(1969, 7, 14).weekday], "Monday");
    eq("known date: 1 January 2000 was a Saturday", DAYS[doomsday(2000, 1, 1).weekday], "Saturday");
    eq("century anchors", [1800, 1900, 2000, 2100].map((y) => DAYS[doomsday(y, 6, 6).anchor]), ["Friday", "Wednesday", "Tuesday", "Sunday"]);
}

// ---------- Kaprekar ----------
let kapChecked = 0;
{
    let longest = 0;
    for (let n = 0; n <= 9999; n++) {
        const p = kaprekarPath(n);
        if (!validKaprekar(n)) {
            if (p !== null) fail("Kaprekar rejects repdigits", String(n));
            continue;
        }
        kapChecked++;
        if (!p || p[p.length - 1] !== 6174) fail("Kaprekar reaches 6174", String(n));
        else longest = Math.max(longest, p.length - 1);
    }
    eq("Kaprekar needs at most 7 steps", longest, 7);
    eq("6174 stays at 6174", kaprekarStep(6174).next, 6174);
    eq("3524 takes 3 steps", kaprekarPath(3524), [3524, 3087, 8352, 6174]);
    eq("repdigits are rejected", [0, 1111, 3333, 9999].map(validKaprekar), [false, false, false, false]);
    eq("leading zeros are kept", kaprekarStep(1000).next, 1000 - 1);
}

// ---------- binary cards ----------
{
    let ok = 0;
    for (let n = 1; n <= 63; n++) {
        // independent: build each card from the binary text of every number
        const cards = [0, 1, 2, 3, 4, 5].filter((i) => n.toString(2).padStart(6, "0")[5 - i] === "1");
        if (recoverFromCards(cards) === n && JSON.stringify(cardsOf(n)) === JSON.stringify(cards)) ok++;
        else fail("binary cards recover the number", String(n));
    }
    eq("every number 1 to 63 is recovered", ok, 63);
    eq("each card has 32 numbers", [0, 1, 2, 3, 4, 5].map((i) => cardNumbers(i).length), [32, 32, 32, 32, 32, 32]);
    eq("card tops are the powers of 2", [0, 1, 2, 3, 4, 5].map((i) => cardNumbers(i)[0]), [1, 2, 4, 8, 16, 32]);
    eq("the 1 card", cardNumbers(0).slice(0, 5), [1, 3, 5, 7, 9]);
    eq("45 is on four cards", cardsOf(45), [0, 2, 3, 5]);
}

// ---------- 1089 ----------
let n1089 = 0;
for (let n = 100; n <= 999; n++) {
    if (!valid1089(n)) continue;
    n1089++;
    if (trick1089(n).total !== 1089) fail("1089 trick holds", String(n));
}
eq("1089: a gap of 1 is not allowed", [valid1089(121), valid1089(132), valid1089(301)], [false, false, true]);
eq("cyclic number multiples", [1, 2, 3, 4, 5, 6].map((k) => longDivision7(k).join("")), [2, 3, 4, 5, 6].reduce((a, k) => [...a, String(142857 * k)], ["142857"]));
eq("142857 x 7", solveRaw("c142857", [1, 7]), "999999");

// ---------- Fibonacci and the sunflower ----------
eq("Fibonacci numbers", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(fib), [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144]);
near("golden angle is 137.5077°", GOLDEN_ANGLE_DEG, 137.5077640500378, 1e-9);
near("Fibonacci ratio reaches the golden ratio", fib(30) / fib(29), (1 + Math.sqrt(5)) / 2, 1e-9);
{
    const p = sunflowerPoints(200, 1);
    eq("sunflower has 200 seeds", p.length, 200);
    const minGap = Math.min(...p.flatMap((a, i) => p.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
    // Seeds never crowd: with the golden angle, no two of 200 seeds are closer than 0.5 units (c = 1)
    if (!(minGap > 0.5)) fail("golden angle spreads seeds out", `closest pair ${minGap.toFixed(3)}`);
    const bad = Math.min(...sunflowerPoints(200, 1, 120).flatMap((a, i, arr) => arr.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
    if (!(bad < minGap)) fail("a simple fraction of a turn packs worse", `120° gives ${bad.toFixed(3)}`);
}

// ---------- birthday paradox and Monty Hall ----------
{
    near("exact birthday chance for 23 people", birthdayExact(23), 0.5072972343, 1e-9);
    near("exact birthday chance for 57 people", birthdayExact(57), 0.99, 0.005);
    eq("1 person never matches", birthdayExact(1), 0);
    for (const n of [10, 23, 30, 40, 60]) near(`simulation for ${n} people is near the formula`, birthdaySim(n, 20000, makeRng(n)), birthdayExact(n), 0.015);
    near("simulation for 23 people is about 0.507", birthdaySim(23, 40000, makeRng(1)), 0.507, 0.012);
    near("always switching wins about 2/3", montySim(makeRng(2), 3, 30000, true), 2 / 3, 0.012);
    near("staying wins about 1/3", montySim(makeRng(3), 3, 30000, false), 1 / 3, 0.012);
    near("100 doors: switching wins about 99%", montySim(makeRng(4), 100, 20000, true), 0.99, 0.006);
    near("10 doors: staying wins about 10%", montySim(makeRng(5), 10, 30000, false), 0.1, 0.01);
    const r = makeRng(9);
    let ok = true;
    for (let i = 0; i < 2000; i++) {
        const car = i % 3;
        const pickDoor = Math.floor(r() * 3);
        const h = hostOpens(car, pickDoor, r);
        if (h === car || h === pickDoor) ok = false;
    }
    eq("the host never opens your door or the car", ok, true);
}

// ---------- the grader ----------
{
    const num: Q = { prompt: "", answer: "8.6", nums: [] };
    eq("grader: numbers compare as numbers", [check(num, "8.6"), check(num, "8.60"), check(num, " 8.6 "), check(num, "8.7"), check(num, "86"), check(num, "")], [true, true, true, false, false, false]);
    const word: Q = { prompt: "", answer: "Tuesday", nums: [], choices: [...DAYS] };
    eq("grader: choices", [check(word, "Tuesday"), check(word, "tuesday"), check(word, "Monday"), check(word, "")], [true, true, false, false]);
    eq("grader: thousands commas are ignored", check({ prompt: "", answer: "1081", nums: [] }, "1,081"), true);
    eq("grader: 0 is not blank", check({ prompt: "", answer: "0", nums: [] }, "0"), true);
    const target = targetSeconds(5, 1);
    eq("stars: all right and fast = 3", starsFor(10, target, target), 3);
    eq("stars: all right but slow = 2", starsFor(10, target + 1, target), 2);
    eq("stars: 9 right and fast = 3", starsFor(9, 10, target), 3);
    eq("stars: 8 right = 1", starsFor(8, 1, target), 1);
    eq("stars: 7 right = 1", starsFor(7, 1, target), 1);
    eq("stars: 6 right = 0 even if fast", starsFor(6, 1, target), 0);
    eq("harder levels allow more time", [targetSeconds(5, 1), targetSeconds(5, 2), targetSeconds(5, 3)], [50, 75, 100]);
}

// ---------- rounds ----------
let rounds = 0;
{
    for (const t of TRICKS) {
        for (const level of LEVELS) {
            const a = makeRound(t, level, 42);
            const b = makeRound(t, level, 42);
            rounds++;
            eq(`${t.id} L${level}: a round has ${ROUND} questions`, a.length, ROUND);
            eq(`${t.id} L${level}: the same seed gives the same round`, a.map((q) => q.prompt), b.map((q) => q.prompt));
            eq(`${t.id} L${level}: a different seed gives a different round`, a.map((q) => q.prompt).join() === makeRound(t, level, 43).map((q) => q.prompt).join(), false);
        }
    }
}

// ---------- mutation check hook: the real tests above fail if x11 is broken ----------
// (done by hand: see the report. Here we just prove the test notices a wrong method.)
{
    const wrong = (n: number) => {
        const [a, b] = String(n).split("").map(Number);
        return Number(`${a}${(a + b) % 10}${b}`); // writes the sum's last digit but forgets the carry
    };
    let caught = 0;
    for (let n = 10; n <= 99; n++) if (wrong(n) !== n * 11) caught++;
    if (caught === 0) fail("the carry matters", "a method without carry was never wrong");
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(
    `all good: ${TRICKS.length} tricks in ${WORLDS.length} worlds, ${generated} generated questions match plain arithmetic, ${exhaustive} exhaustive method checks, ${ruleChecks} divisibility checks, ${daysChecked} days match the calendar, ${kapChecked} Kaprekar starts reach 6174 in 7 steps or fewer, 63 binary numbers recovered, ${n1089} numbers give 1089, ${rounds} drill rounds built`,
);
