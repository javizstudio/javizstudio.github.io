// Magic and fun-fact engines: 1089, Kaprekar, 142857, binary cards, Doomsday,
// the birthday paradox, Monty Hall and the sunflower. Plus the drills for each.
import { DAYS, MONTHS, int, mk, pick, step, type Level, type Q, type Rng, type Solved, type TrickDef } from "./util";

// ---------- 1089 ----------
export const reverseNum = (n: number) => Number(String(n).split("").reverse().join(""));
/** The 1089 trick for a 3-digit number whose first and last digits differ by 2 or more. */
export function trick1089(n: number) {
    const rev = reverseNum(n);
    const big = Math.max(n, rev);
    const small = Math.min(n, rev);
    const diff = big - small;
    const diffRev = reverseNum(diff);
    return { n, rev, big, small, diff, diffRev, total: diff + diffRev };
}
export const valid1089 = (n: number) => n >= 100 && n <= 999 && Math.abs(Math.floor(n / 100) - (n % 10)) >= 2;

function t1089Solve(q: Q): Solved {
    const [n, kind] = q.nums;
    const t = trick1089(n);
    const steps = [step("Reverse the digits and subtract the smaller number from the bigger one.", `${t.big} − ${t.small} = ${t.diff}`, String(t.diff))];
    if (kind === 2) {
        steps.push(step("Reverse that answer.", `${t.diff} → ${t.diffRev}`, String(t.diffRev)));
        steps.push(step("Add the two. Always 1089!", `${t.diff} + ${t.diffRev} = ${t.total}`, String(t.total)));
        return { steps, answer: String(t.total) };
    }
    return { steps, answer: String(t.diff) };
}
function t1089Gen(level: Level, r: Rng): Q {
    let n: number;
    do n = int(r, 100, 999);
    while (!valid1089(n));
    if (level === 3) return mk(`${n}: reverse, subtract, reverse the answer, add. What do you get?`, trick1089(n).total, [n, 2]);
    const t = trick1089(n);
    const prompt = level === 1 ? `${t.big} − ${t.small}` : `${n} and its reverse ${t.rev}. What is the difference?`;
    return mk(prompt, t.diff, [n, 0]);
}

// ---------- Kaprekar ----------
export const validKaprekar = (n: number) => Number.isInteger(n) && n >= 0 && n <= 9999 && new Set(String(n).padStart(4, "0")).size > 1;
export function kaprekarStep(n: number) {
    const ds = String(n).padStart(4, "0").split("").map(Number);
    const desc = [...ds].sort((a, b) => b - a);
    const asc = [...ds].sort((a, b) => a - b);
    const big = Number(desc.join(""));
    const small = Number(asc.join(""));
    return { big, small, next: big - small };
}
/** The path from n to 6174, or null if n is a repdigit like 3333. */
export function kaprekarPath(n: number): number[] | null {
    if (!validKaprekar(n)) return null;
    const path = [n];
    let cur = n;
    for (let i = 0; i < 20 && cur !== 6174; i++) {
        cur = kaprekarStep(cur).next;
        path.push(cur);
    }
    return path;
}
function kaprekarSolve(q: Q): Solved {
    const [n, kind] = q.nums;
    const path = kaprekarPath(n) ?? [n];
    const steps = path.slice(0, -1).map((x, i) => {
        const s = kaprekarStep(x);
        return step(i === 0 ? "Put the digits in order, biggest first and smallest first. Subtract." : "Do it again with the new number.", `${s.big} − ${String(s.small).padStart(4, "0")} = ${s.next}`, String(s.next));
    });
    if (kind === 0) return { steps: steps.slice(0, 1), answer: String(kaprekarStep(n).next) };
    steps.push(step("You have reached 6174. It stays there forever.", `${path.length - 1} steps`, String(path.length - 1)));
    return { steps, answer: String(path.length - 1) };
}
function kaprekarGen(level: Level, r: Rng): Q {
    let n: number;
    do n = level === 1 ? int(r, 1023, 9876) : int(r, 1, 9999);
    while (!validKaprekar(n) || (level === 1 && new Set(String(n)).size < 4));
    if (level === 3) return mk(`How many steps does ${String(n).padStart(4, "0")} take to reach 6174?`, kaprekarPath(n)!.length - 1, [n, 1]);
    return mk(`One step from ${String(n).padStart(4, "0")}: biggest − smallest`, kaprekarStep(n).next, [n, 0]);
}

// ---------- 142857 ----------
/** Digits of k/7 by long division (k = 1..6 gives the six repeating digits). */
export function longDivision7(k: number, count = 6): number[] {
    let rem = k % 7;
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
        rem *= 10;
        out.push(Math.floor(rem / 7));
        rem %= 7;
    }
    return out;
}
function cyclicSolve(q: Q): Solved {
    const [kind, v] = q.nums;
    if (kind === 0) {
        const dg = longDivision7(v);
        return {
            steps: [step("142857 is the repeating part of 1/7. The number k/7 repeats the same six digits, turned round.", `${v}/7 = 0.${dg.join("")}…`), step("So 142857 × " + v + " is those six digits.", `142857 × ${v} = ${dg.join("")}`, dg.join(""))],
            answer: dg.join(""),
        };
    }
    if (kind === 1) {
        const qq = Math.floor(v / 7);
        const rr = v % 7;
        const part = rr ? Number(longDivision7(rr).join("")) : 0;
        const ans = qq * 999999 + part;
        return {
            steps: [
                step("142857 × 7 = 999999. Count the 7s first.", `${v} = ${qq} × 7 + ${rr}`),
                step("Each 7 gives 999999.", `${qq} × 999999 = ${qq * 999999}`),
                step("The leftover gives the turned-round digits.", `142857 × ${rr} = ${part}`),
                step("Add.", `${qq * 999999} + ${part} = ${ans}`, String(ans)),
            ],
            answer: String(ans),
        };
    }
    const pos = (v - 1) % 6;
    const d = "142857"[pos];
    return {
        steps: [step("1/7 = 0.142857142857… The six digits repeat.", "142857 | 142857 | …"), step("Find the place in the cycle.", `(${v} − 1) mod 6 = ${pos}, so it is digit number ${pos + 1}`), step("Read that digit.", `142857 → ${d}`, d)],
        answer: d,
    };
}
function cyclicGen(level: Level, r: Rng): Q {
    if (level === 1) {
        const k = int(r, 2, 6);
        return mk(`142857 × ${k}`, longDivision7(k).join(""), [0, k]);
    }
    if (level === 2) {
        const k = int(r, 7, 13);
        return mk(`142857 × ${k}`, 142857 * k, [1, k]);
    }
    const n = int(r, 7, 200);
    return mk(`1/7 = 0.142857142857… What is digit number ${n} after the point?`, "142857"[(n - 1) % 6], [2, n]);
}

// ---------- binary cards ----------
export const CARD_COUNT = 6;
/** The numbers printed on card i (0..5): every number 1..63 with bit i switched on. */
export const cardNumbers = (i: number): number[] => Array.from({ length: 63 }, (_, k) => k + 1).filter((n) => ((n >> i) & 1) === 1);
/** Which cards (0..5) is n on? */
export const cardsOf = (n: number): number[] => Array.from({ length: CARD_COUNT }, (_, i) => i).filter((i) => cardNumbers(i).includes(n));
/** Mind reading: add up the first number of each card you were told about. */
export const recoverFromCards = (cards: number[]): number => cards.reduce((a, i) => a + cardNumbers(i)[0], 0);

function binarySolve(q: Q): Solved {
    const [kind, v] = q.nums;
    if (kind === 0) {
        const cards = Array.from({ length: CARD_COUNT }, (_, i) => i).filter((i) => (v >> i) & 1);
        const firsts = cards.map((i) => cardNumbers(i)[0]);
        const ans = recoverFromCards(cards);
        return {
            steps: [step("Each card starts with a different number: 1, 2, 4, 8, 16, 32.", `cards: ${firsts.join(", ")}`), step("Add the first number of each card.", `${firsts.join(" + ")} = ${ans}`, String(ans))],
            answer: String(ans),
        };
    }
    const cards = cardsOf(v);
    return {
        steps: [step("Find the biggest card first number that fits, take it away, repeat.", `${v} = ${cards.map((i) => cardNumbers(i)[0]).reverse().join(" + ")}`), step("Count the cards.", `${cards.length} cards`, String(cards.length))],
        answer: String(cards.length),
    };
}
function binaryGen(level: Level, r: Rng): Q {
    if (level === 3) {
        const n = int(r, 7, 63);
        return mk(`On how many of the six cards is ${n}?`, cardsOf(n).length, [1, n]);
    }
    const max = level === 1 ? 15 : 63;
    const n = int(r, 3, max);
    const cards = cardsOf(n);
    const firsts = cards.map((i) => cardNumbers(i)[0]);
    return mk(`Your number is on the cards starting ${firsts.join(", ")}. What is it?`, n, [0, n]);
}

// ---------- Doomsday ----------
export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysIn = (y: number, m: number) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const DOOM_DATE = [3, 28, 14, 4, 9, 6, 11, 8, 5, 10, 7, 12];
/** Day of the week (0 = Sunday) by John Conway's Doomsday rule. */
export function doomsday(y: number, m: number, d: number) {
    const c = Math.floor(y / 100);
    const anchor = (5 * (c % 4) + 2) % 7;
    const yy = y % 100;
    const a = Math.floor(yy / 12);
    const b = yy % 12;
    const k = Math.floor(b / 4);
    const yearDoom = (anchor + a + b + k) % 7;
    const leap = isLeap(y);
    const monthDoom = m === 1 ? (leap ? 4 : 3) : m === 2 ? (leap ? 29 : 28) : DOOM_DATE[m - 1];
    const weekday = (((yearDoom + d - monthDoom) % 7) + 7) % 7;
    return { anchor, a, b, k, yearDoom, monthDoom, weekday };
}
function doomsdaySolve(q: Q): Solved {
    const [y, m, d] = q.nums;
    const t = doomsday(y, m, d);
    const c = Math.floor(y / 100);
    return {
        steps: [
            step("Start with the century's anchor day.", `${c}00s anchor = ${DAYS[t.anchor]}`, DAYS[t.anchor]),
            step("Work out the year. Divide the last two digits by 12, then the remainder by 4.", `${y % 100}: ${t.a} twelves, ${t.b} left over, ${t.k} fours`, DAYS[t.yearDoom]),
            step("Add them to the anchor. This is the year's Doomsday.", `${DAYS[t.anchor]} + ${t.a} + ${t.b} + ${t.k} → ${DAYS[t.yearDoom]}`, DAYS[t.yearDoom]),
            step(`In ${MONTHS[m - 1]}, the Doomsday date is the ${t.monthDoom}th. It falls on a ${DAYS[t.yearDoom]}.`, `${t.monthDoom} ${MONTHS[m - 1]} = ${DAYS[t.yearDoom]}`),
            step("Count the days from there.", `${d} − ${t.monthDoom} = ${d - t.monthDoom} days  →  ${DAYS[t.weekday]}`, DAYS[t.weekday]),
        ],
        answer: DAYS[t.weekday],
    };
}
function doomsdayGen(level: Level, r: Rng): Q {
    const [lo, hi] = level === 1 ? [2000, 2029] : level === 2 ? [1900, 2099] : [1800, 2199];
    const y = int(r, lo, hi);
    const m = int(r, 1, 12);
    const d = int(r, 1, daysIn(y, m));
    const truth = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return mk(`What day of the week is ${d} ${MONTHS[m - 1]} ${y}?`, truth, [y, m, d], [...DAYS]);
}

// ---------- Birthday paradox ----------
export function birthdayExact(n: number, days = 365): number {
    let none = 1;
    for (let i = 0; i < n; i++) none *= (days - i) / days;
    return 1 - none;
}
export function birthdaySim(n: number, trials: number, r: Rng, days = 365): number {
    let hits = 0;
    for (let t = 0; t < trials; t++) {
        const seen = new Set<number>();
        for (let i = 0; i < n; i++) {
            const b = Math.floor(r() * days);
            if (seen.has(b)) {
                hits++;
                break;
            }
            seen.add(b);
        }
    }
    return hits / trials;
}
function pairsSolve(q: Q): Solved {
    const n = q.nums[0];
    const p = (n * (n - 1)) / 2;
    return {
        steps: [step("Each person can pair up with everyone else.", `${n} × ${n - 1} = ${n * (n - 1)}`, String(n * (n - 1))), step("That counts every pair twice (A with B, and B with A). Halve it.", `${n * (n - 1)} ÷ 2 = ${p}`, String(p))],
        answer: String(p),
    };
}
function pairsGen(level: Level, r: Rng): Q {
    const n = level === 1 ? int(r, 3, 10) : level === 2 ? int(r, 11, 30) : int(r, 31, 60);
    return mk(`${n} people are in a room. How many different pairs can you make?`, (n * (n - 1)) / 2, [n]);
}

// ---------- Monty Hall ----------
/** One game with `doors` doors. The host opens every other door that hides a goat, except one. */
export function montyGame(r: Rng, doors: number, doSwitch: boolean): boolean {
    const car = int(r, 0, doors - 1);
    const first = int(r, 0, doors - 1);
    let other: number;
    if (first === car) {
        do other = int(r, 0, doors - 1);
        while (other === first);
    } else other = car;
    return (doSwitch ? other : first) === car;
}
export function montySim(r: Rng, doors: number, games: number, doSwitch: boolean): number {
    let wins = 0;
    for (let i = 0; i < games; i++) if (montyGame(r, doors, doSwitch)) wins++;
    return wins / games;
}
/** For the 3-door game you can play: which door does the host open? */
export function hostOpens(car: number, pickDoor: number, r: Rng): number {
    const goats = [0, 1, 2].filter((d) => d !== car && d !== pickDoor);
    return goats[Math.floor(r() * goats.length)];
}
function montySolve(q: Q): Solved {
    const [doors, games, sw] = q.nums;
    const stay = games / doors;
    const ans = sw ? (games * (doors - 1)) / doors : stay;
    return {
        steps: sw
            ? [step("Your first pick is right only 1 time in " + doors + ". So staying wins that often.", `${games} ÷ ${doors} = ${stay}`), step("Switching wins every time staying loses.", `${games} − ${stay} = ${ans}`, String(ans))]
            : [step("Your first pick is right 1 time in " + doors + ". Staying keeps that pick.", `${games} ÷ ${doors} = ${ans}`, String(ans))],
        answer: String(ans),
    };
}
function montyGen(level: Level, r: Rng): Q {
    const doors = level === 3 ? pick(r, [10, 20, 100]) : 3;
    const sw = level === 1 ? 0 : level === 2 ? 1 : r() < 0.7 ? 1 : 0;
    const games = level === 3 ? int(r, 1, 5) * 100 : int(r, 2, 12) * 30;
    const wins = sw ? (games * (doors - 1)) / doors : games / doors;
    return mk(`${games} games, ${doors} doors, you ${sw ? "always switch" : "always stay"}. On average, how many do you win?`, wins, [doors, games, sw]);
}

// ---------- Fibonacci and the sunflower ----------
export function fib(n: number): number {
    let a = 1;
    let b = 1;
    for (let i = 3; i <= n; i++) [a, b] = [b, a + b];
    return n <= 2 ? 1 : b;
}
export const GOLDEN_ANGLE_DEG = 360 * (1 - 1 / ((1 + Math.sqrt(5)) / 2));
/** Seed i sits at angle i × golden angle and radius c × √i. */
export function sunflowerPoints(count: number, c: number, angleDeg = GOLDEN_ANGLE_DEG): { x: number; y: number; i: number }[] {
    return Array.from({ length: count }, (_, k) => {
        const i = k + 1;
        const a = (i * angleDeg * Math.PI) / 180;
        return { x: c * Math.sqrt(i) * Math.cos(a), y: c * Math.sqrt(i) * Math.sin(a), i };
    });
}
function fibSolve(q: Q): Solved {
    const [kind, a, b, n] = q.nums;
    if (kind === 0) {
        return { steps: [step("Each number is the sum of the two before it.", `${a} + ${b} = ${a + b}`, String(a + b))], answer: String(a + b) };
    }
    if (kind === 1) {
        const seq = [a, b];
        const steps = [step("Start with the two numbers.", `${a}, ${b}`)];
        while (seq.length < n) {
            const nx = seq[seq.length - 1] + seq[seq.length - 2];
            steps.push(step("Add the last two.", `${seq[seq.length - 2]} + ${seq[seq.length - 1]} = ${nx}`, String(nx)));
            seq.push(nx);
        }
        return { steps, answer: String(seq[n - 1]) };
    }
    const seq = [1, 1];
    while (seq.length < n + 2) seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
    return {
        steps: [step("Write the Fibonacci numbers up to two places past the end.", seq.join(", ")), step("The sum of the first n is the number two places further on, minus 1.", `${seq[n + 1]} − 1 = ${seq[n + 1] - 1}`, String(seq[n + 1] - 1))],
        answer: String(seq[n + 1] - 1),
    };
}
function fibGen(level: Level, r: Rng): Q {
    if (level === 1) {
        const s = int(r, 1, 9);
        const seq = [fib(s), fib(s + 1)];
        for (let i = 0; i < 3; i++) seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
        return mk(`${seq.slice(0, 4).join(", ")}, ?`, seq[4], [0, seq[2], seq[3]]);
    }
    if (level === 2) {
        const a = int(r, 1, 9);
        const b = int(r, 1, 9);
        const n = int(r, 6, 8);
        const seq = [a, b];
        while (seq.length < n) seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
        return mk(`Start with ${a} and ${b}. Each number is the sum of the two before. What is number ${n}?`, seq[n - 1], [1, a, b, n]);
    }
    const n = int(r, 6, 14);
    let t = 0;
    for (let i = 1; i <= n; i++) t += fib(i);
    return mk(`Add the first ${n} Fibonacci numbers (1, 1, 2, 3, 5, …).`, t, [2, 0, 0, n]);
}

const W = "magic" as const;
export const MAGIC: TrickDef[] = [
    { id: "t1089", world: W, icon: "🎩", title: "The 1089 trick", tagline: "Any 3 digits end up at 1089.", rule: ["Pick a 3-digit number whose first and last digits differ by 2 or more.", "Reverse it and subtract the smaller from the bigger.", "Reverse that answer and add. You always get 1089."], why: ["Let the number be 100a + 10b + c, with a > c. Reversing and subtracting gives 99(a − c). The b cancels.", "So the answer is 99, 198, 297, … 891. Its middle digit is always 9 and its first and last digits add to 9.", "Add its reverse: 100(x + z) + 10 × 18 + (x + z) = 900 + 180 + 9 = 1089."], demo: "1089", pace: 8, gen: t1089Gen, solve: t1089Solve },
    { id: "kaprekar", world: W, icon: "🌀", title: "Kaprekar's 6174", tagline: "Every 4 digits fall into one hole.", rule: ["Pick four digits that are not all the same.", "Sort them biggest first, then smallest first. Subtract.", "Repeat. You reach 6174 in at most 7 steps, then you stay there."], why: ["6174 maps to itself: 7641 − 1467 = 6174. It is a fixed point.", "There are only a few thousand 4-digit numbers. Checking them all shows every one lands on 6174 within 7 steps.", "Repdigits like 3333 give 0000 and are stuck. That is why they are not allowed."], demo: "kaprekar", pace: 10, gen: kaprekarGen, solve: kaprekarSolve },
    { id: "c142857", world: W, icon: "♾️", title: "The 142857 number", tagline: "Times 2 to 6 just shuffles the digits.", rule: ["142857 is the repeating part of 1/7.", "× 2 gives 285714. × 3 gives 428571. The same digits, turned round.", "× 7 gives 999999."], why: ["1/7 = 0.142857142857… and 142857 × 7 = 999999.", "k/7 for k = 1 to 6 are the six possible remainders of long division by 7. Each starts the same cycle in a different place.", "So 142857 × k is that cycle read from a new starting point."], demo: "142857", pace: 7, gen: cyclicGen, solve: cyclicSolve },
    { id: "binary", world: W, icon: "🃏", title: "Mind-reading cards", tagline: "Which cards? I know your number.", rule: ["Show six cards. Ask which ones have the number.", "Add up the top-left number of each card you hear about.", "That sum is the secret number."], why: ["Card i holds every number with the i-th binary digit switched on. The top numbers are 1, 2, 4, 8, 16, 32.", "Every number from 1 to 63 is exactly one mix of those powers of 2.", "So 45 = 32 + 8 + 4 + 1 is on exactly those four cards."], whyVisual: "binary", demo: "binary", pace: 6, gen: binaryGen, solve: binarySolve },
    { id: "doomsday", world: W, icon: "📅", title: "Any date's weekday", tagline: "The Doomsday rule.", rule: ["Each century has an anchor day. Add the year's 12s, leftover and fours to get the year's Doomsday.", "Each month has an easy Doomsday date: 4/4, 6/6, 8/8, 10/10, 12/12, 5/9, 9/5, 7/11, 11/7, and the last day of February.", "Count the days from the nearest Doomsday date."], why: ["A normal year has 365 = 52 × 7 + 1 days, so the weekday moves on by 1 each year. A leap year moves it by 2.", "Over 12 years the weekday moves 12 + 3 leap days = 15 days. That is 1 more than two weeks. So each twelve adds 1, the leftover adds its years, and each four adds a leap day.", "The Gregorian calendar repeats every 400 years, which is why the anchors cycle through four days."], demo: "doomsday", pace: 15, gen: doomsdayGen, solve: doomsdaySolve },
    { id: "birthday", world: W, icon: "🎂", title: "The birthday paradox", tagline: "23 people, 50% chance of a match.", rule: ["Put n people in a room. How likely is it that two share a birthday?", "Count the pairs: n × (n − 1) ÷ 2. Each pair is a chance.", "With 23 people there are 253 pairs, so a match is a coin flip."], why: ["Chance of no match = 365/365 × 364/365 × 363/365 × … for n people.", "For n = 23 that is about 0.493. So a match has chance 1 − 0.493 = 0.507.", "It feels too high because we think of one person's birthday. But every pair counts."], whyVisual: "birthday", demo: "birthday", pace: 6, gen: pairsGen, solve: pairsSolve },
    { id: "monty", world: W, icon: "🚪", title: "Monty Hall", tagline: "Switch doors and win twice as often.", rule: ["Three doors: one car, two goats. You pick one.", "The host opens a different door with a goat and offers a switch.", "Switching wins 2 times in 3."], why: ["Your first pick is right 1 time in 3. That does not change when the host opens a goat door.", "So the other closed door holds the car the other 2 times in 3.", "With 100 doors, the host opens 98 goats. Your pick is right 1 in 100, so switching wins 99 in 100."], demo: "monty", pace: 8, gen: montyGen, solve: montySolve },
    { id: "sunflower", world: W, icon: "🌻", title: "Fibonacci and the sunflower", tagline: "1, 1, 2, 3, 5, 8… and the golden angle.", rule: ["Each Fibonacci number is the sum of the two before it.", "Sunflower seeds turn by the golden angle, about 137.5°, each time.", "That packs the seeds with no gaps and spirals that count Fibonacci numbers."], why: ["The ratio of neighbouring Fibonacci numbers gets close to the golden ratio 1.618…", "The golden angle is 360° × (1 − 1/1.618) = 137.5°. It is the turn that is least like a simple fraction, so seeds never line up in rows.", "Add the first n Fibonacci numbers and you get the number two places on, minus 1."], whyVisual: "sunflower", demo: "sunflower", pace: 8, gen: fibGen, solve: fibSolve },
];
