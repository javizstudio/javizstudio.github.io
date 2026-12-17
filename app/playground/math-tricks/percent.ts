// Percentage tricks.
import { draw, fmtHundredths, int, mk, pick, step, type Level, type Q, type Rng, type Solved, type TrickDef } from "./util";

const FRACTION: Record<number, [number, number]> = { 10: [1, 10], 20: [1, 5], 25: [1, 4], 50: [1, 2], 75: [3, 4] };
const NAME: Record<number, string> = { 10: "a tenth", 20: "a fifth", 25: "a quarter", 50: "half", 75: "three quarters" };

function swapSolve(q: Q): Solved {
    const [x, y] = q.nums;
    const [num, den] = FRACTION[y];
    const ans = (x / den) * num;
    return {
        steps: [
            step("Swap the two numbers. The answer stays the same.", `${x}% of ${y} = ${y}% of ${x}`),
            step(`${y}% is an easy fraction: ${NAME[y]}.`, `${y}% = ${num}/${den}`, `${num}/${den}`),
            step(`Take ${NAME[y]} of ${x}.`, `${x} ÷ ${den}${num > 1 ? ` × ${num}` : ""} = ${ans}`, String(ans)),
        ],
        answer: String(ans),
    };
}
function swapGen(level: Level, r: Rng): Q {
    const y = level === 1 ? 50 : pick(r, level === 2 ? [10, 20, 25, 50] : [10, 20, 25, 50, 75]);
    const den = FRACTION[y][1];
    const top = level === 3 ? 200 : 96;
    const x = draw(
        () => int(r, 1, Math.floor(top / den)) * den,
        (v) => v !== y && v >= 4,
    );
    return mk(`${x}% of ${y}`, (x * y) / 100, [x, y]);
}

function buildSolve(q: Q): Solved {
    const [p, amount] = q.nums;
    const k = Math.floor(p / 10);
    const m = (p % 10) / 5;
    const tenH = amount * 10;
    const fiveH = amount * 5;
    const total = k * tenH + m * fiveH;
    const steps = [step("Find 10%. Move the point one place left.", `10% of ${amount} = ${fmtHundredths(tenH)}`, fmtHundredths(tenH))];
    if (m) steps.push(step("5% is half of 10%.", `5% of ${amount} = ${fmtHundredths(fiveH)}`, fmtHundredths(fiveH)));
    const parts = `${p} = ${k > 0 ? (k > 1 ? `${k} × 10` : "10") : ""}${k > 0 && m ? " + " : ""}${m ? "5" : ""}`;
    const sum = [k > 0 ? (k > 1 ? `${k} × ${fmtHundredths(tenH)}` : fmtHundredths(tenH)) : "", m ? fmtHundredths(fiveH) : ""].filter(Boolean).join(" + ");
    steps.push(step("Build the percent from 10s and a 5.", `${parts}%`));
    steps.push(step("Add the pieces.", `${sum} = ${fmtHundredths(total)}`, fmtHundredths(total)));
    return { steps, answer: fmtHundredths(total) };
}
function buildGen(level: Level, r: Rng): Q {
    const pcts = level === 1 ? [10, 20, 30, 15, 40, 50] : level === 2 ? [15, 25, 35, 45, 5, 60, 70] : [15, 25, 35, 45, 5, 65, 85];
    const p = pick(r, pcts);
    const amount = level === 3 ? int(r, 11, 199) : int(r, 2, 20) * 10;
    return mk(`${p}% of ${amount}`, fmtHundredths(p * amount), [p, amount]);
}

const W = "percent" as const;
export const PERCENT: TrickDef[] = [
    { id: "pct-swap", world: W, icon: "🔄", title: "Percent swap", tagline: "8% of 50 is 50% of 8.", rule: ["Swap the two numbers: 8% of 50 becomes 50% of 8.", "Pick whichever percent is an easy fraction: 50% is half.", "Half of 8 is 4."], why: ["x% of y = x·y ÷ 100. And y% of x = y·x ÷ 100. Multiplying does not care about order, so they match.", "Use it to turn a hard percent into 10%, 25% or 50%."], pace: 6, gen: swapGen, solve: swapSolve },
    { id: "pct-build", world: W, icon: "🍽️", title: "10% and build up", tagline: "15% tip: 10% plus half of it.", rule: ["Find 10%: move the point one place left.", "Find 5%: half of the 10%.", "Add the pieces you need: 15% = 10% + 5%."], why: ["10% = n ÷ 10 and 5% = n ÷ 20, which is half of 10%.", "Any multiple of 5% is some tens plus maybe one 5%. 35% = 3 × 10% + 5%."], pace: 8, gen: buildGen, solve: buildSolve },
];
