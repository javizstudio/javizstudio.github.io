// Adding and subtracting tricks.
import { digits, draw, int, mk, pick, step, type Level, type Q, type Rng, type Solved, type TrickDef } from "./util";

// ---------- subtract from 1000 (or 100, 10000) ----------
function from1000Solve(q: Q): Solved {
    const [n] = q.nums;
    const ds = digits(n);
    const out = ds.map((d, i) => (i < ds.length - 1 ? 9 - d : 10 - d));
    const ans = Number(out.join(""));
    const lines = ds.map((d, i) => (i < ds.length - 1 ? `9 − ${d} = ${9 - d}` : `10 − ${d} = ${10 - d}`));
    return {
        steps: [
            step("Take every digit from 9, except the last one.", lines.slice(0, -1).join("   ") || "(only one digit)"),
            step("Take the last digit from 10.", lines[lines.length - 1], String(out[out.length - 1])),
            step("Read the new digits.", `${out.join(" ")}  →  ${ans}`, String(ans)),
        ],
        answer: String(ans),
    };
}
function from1000Gen(level: Level, r: Rng): Q {
    const k = level + 1;
    const n = draw(
        () => int(r, 10 ** (k - 1), 10 ** k - 1),
        (x) => x % 10 !== 0,
    );
    return mk(`${10 ** k} − ${n}`, 10 ** k - n, [n, k]);
}

// ---------- adding left to right ----------
function leftToRightSolve(q: Q): Solved {
    const [a, b] = q.nums;
    const ds = digits(b);
    const parts = ds.map((d, i) => d * 10 ** (ds.length - 1 - i)).filter((p) => p > 0);
    let total = a;
    const steps = [step("Split the second number into hundreds, tens and ones.", `${b} = ${parts.join(" + ")}`)];
    for (const p of parts) {
        total += p;
        steps.push(step(`Add ${p} to the running total.`, `${total - p} + ${p} = ${total}`, String(total)));
    }
    return { steps, answer: String(total) };
}
function leftToRightGen(level: Level, r: Rng): Q {
    const a = level === 1 ? int(r, 21, 89) : level === 2 ? int(r, 121, 899) : int(r, 321, 899);
    const b = level === 1 ? int(r, 21, 89) : level === 2 ? int(r, 21, 99) : int(r, 321, 899);
    return mk(`${a} + ${b}`, a + b, [a, b]);
}

// ---------- round and compensate ----------
function roundCompSolve(q: Q): Solved {
    const [a, b, sub] = q.nums;
    const r100 = Math.round(b / 100) * 100;
    const R = b >= 100 && Math.abs(b - r100) <= 3 ? r100 : Math.round(b / 10) * 10;
    const s = b - R;
    const abs = Math.abs(s);
    const t = sub ? a - R : a + R;
    const ans = sub ? t - s : t + s;
    const steps = [step(`Round ${b} to ${R}. It is ${abs} ${s < 0 ? "less" : "more"} than ${R}.`, `${b} = ${R} ${s < 0 ? "−" : "+"} ${abs}`, String(R)), step(`${sub ? "Subtract" : "Add"} the round number.`, `${a} ${sub ? "−" : "+"} ${R} = ${t}`, String(t))];
    let why: string;
    if (!sub) why = s < 0 ? `You added ${abs} too many. Take ${abs} back.` : `You added ${abs} too few. Add ${abs} more.`;
    else why = s < 0 ? `You took away ${abs} too many. Give ${abs} back.` : `You took away ${abs} too few. Take ${abs} more.`;
    steps.push(step(why, `${t} ${ans > t ? "+" : "−"} ${abs} = ${ans}`, String(ans)));
    return { steps, answer: String(ans) };
}
function roundCompGen(level: Level, r: Rng): Q {
    const s = pick(r, [-3, -2, -1, 1, 2, 3]);
    if (level === 1) {
        const b = int(r, 3, 9) * 10 + s;
        const a = int(r, 21, 89);
        return mk(`${a} + ${b}`, a + b, [a, b, 0]);
    }
    const b = int(r, 2, 9) * 100 + s;
    if (level === 2) {
        const a = int(r, 120, 899);
        return mk(`${a} + ${b}`, a + b, [a, b, 0]);
    }
    const sub = r() < 0.5;
    const a = sub ? int(r, b + 50, 999) : int(r, 120, 899);
    return mk(`${a} ${sub ? "−" : "+"} ${b}`, sub ? a - b : a + b, [a, b, sub ? 1 : 0]);
}

const W = "addsub" as const;
export const ADDSUB: TrickDef[] = [
    { id: "from1000", world: W, icon: "🧮", title: "Subtract from 1000", tagline: "All from 9, the last from 10.", rule: ["Take every digit from 9, except the last: 9 − 6, 9 − 3.", "Take the last digit from 10: 10 − 7.", "1000 − 637 = 363."], why: ["1000 − n = 999 − n + 1. Taking each digit from 9 never needs a borrow, because 999 is all nines.", "The +1 lands on the last digit, which is why that one goes from 10."], pace: 6, gen: from1000Gen, solve: from1000Solve },
    { id: "left-right", world: W, icon: "➡️", title: "Add left to right", tagline: "Big parts first, no carrying later.", rule: ["Split the second number: 346 = 300 + 40 + 6.", "Add the biggest part first: 258 + 300 = 558.", "Then the tens, then the ones: 598, 604."], why: ["Addition does not care about the order of the parts. a + (b₁ + b₂ + b₃) = a + b₁ + b₂ + b₃.", "Starting with the big parts means your running total is close to the answer all the time."], pace: 7, gen: leftToRightGen, solve: leftToRightSolve },
    { id: "round-comp", world: W, icon: "🎈", title: "Round and fix", tagline: "298 + 467: add 300, take 2 back.", rule: ["Spot a number just below or above a round one: 298 is 2 under 300.", "Use the round number: 467 + 300 = 767.", "Fix the difference: 767 − 2 = 765."], why: ["298 = 300 − 2, so 467 + 298 = 467 + 300 − 2.", "For subtraction the sign flips: 467 − 298 = 467 − 300 + 2."], pace: 7, gen: roundCompGen, solve: roundCompSolve },
];
