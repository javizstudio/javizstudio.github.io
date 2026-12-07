// Divisibility rules, dividing by 5 and casting out nines.
import { digits, draw, int, mk, pick, step, type Level, type Q, type Rng, type Solved, type Step, type TrickDef } from "./util";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Digital root: add the digits again and again until one digit is left. */
export function digitalRoot(n: number): number {
    let m = n;
    while (m >= 10) m = sum(digits(m));
    return m;
}

/** Does `k` divide `n`? Uses the school rule for k, never `n % k` on the whole number. */
export function ruleDivides(n: number, k: number): { ok: boolean; steps: Step[] } {
    const ds = digits(n);
    const last = ds[ds.length - 1];
    const yes = (b: boolean) => (b ? "Yes" : "No");
    switch (k) {
        case 2: {
            const ok = last % 2 === 0;
            return { ok, steps: [step("Look at the last digit. Is it even (0, 2, 4, 6, 8)?", `last digit ${last}  →  ${yes(ok)}`, yes(ok))] };
        }
        case 5: {
            const ok = last === 0 || last === 5;
            return { ok, steps: [step("Look at the last digit. Is it 0 or 5?", `last digit ${last}  →  ${yes(ok)}`, yes(ok))] };
        }
        case 3:
        case 9: {
            const s = sum(ds);
            const ok = s % k === 0;
            return { ok, steps: [step("Add up all the digits.", `${ds.join(" + ")} = ${s}`, String(s)), step(`Is the sum in the ${k} times table?`, `${s}  →  ${yes(ok)}`, yes(ok))] };
        }
        case 4: {
            const two = n % 100;
            const ok = two % 4 === 0;
            return { ok, steps: [step("Look at the last two digits only.", `last two digits: ${two}`, String(two)), step("Is that in the 4 times table?", `${two}  →  ${yes(ok)}`, yes(ok))] };
        }
        case 8: {
            const three = n % 1000;
            const ok = three % 8 === 0;
            return { ok, steps: [step("Look at the last three digits only.", `last three digits: ${three}`, String(three)), step("Is that in the 8 times table?", `${three}  →  ${yes(ok)}`, yes(ok))] };
        }
        case 6: {
            const even = last % 2 === 0;
            const s = sum(ds);
            const three = s % 3 === 0;
            const ok = even && three;
            return {
                ok,
                steps: [step("6 = 2 × 3. The number must pass both rules. Is the last digit even?", `last digit ${last}  →  ${yes(even)}`), step("Do the digits add to a multiple of 3?", `${ds.join(" + ")} = ${s}  →  ${yes(three)}`), step("Both must be yes.", yes(ok), yes(ok))],
            };
        }
        case 11: {
            let alt = 0;
            ds.forEach((d, i) => {
                alt += (ds.length - 1 - i) % 2 === 0 ? d : -d;
            });
            const ok = alt % 11 === 0;
            const sh = ds
                .map((d, i) => {
                    const plus = (ds.length - 1 - i) % 2 === 0;
                    return i === 0 ? (plus ? `${d}` : `−${d}`) : `${plus ? "+" : "−"} ${d}`;
                })
                .join(" ");
            return { ok, steps: [step("Add and subtract the digits in turn, starting from the right with +.", `${sh} = ${alt}`, String(alt)), step("Is the result 0 or in the 11 times table?", `${alt}  →  ${yes(ok)}`, yes(ok))] };
        }
        case 7: {
            let m = n;
            const steps: Step[] = [];
            while (m >= 100) {
                const l = m % 10;
                const rest = Math.floor(m / 10);
                const next = Math.abs(rest - 2 * l);
                steps.push(step("Double the last digit and subtract it from the rest.", `${rest} − 2 × ${l} = ${rest - 2 * l}${rest - 2 * l < 0 ? `  (ignore the minus: ${next})` : ""}`, String(next)));
                m = next;
            }
            const ok = m % 7 === 0;
            steps.push(step("The number is small now. Is it in the 7 times table?", `${m}  →  ${yes(ok)}`, yes(ok)));
            return { ok, steps };
        }
    }
    throw new Error(`no rule for ${k}`);
}

function divSolve(q: Q): Solved {
    const [n, k] = q.nums;
    const { ok, steps } = ruleDivides(n, k);
    return { steps: [step(`The rule for ${k}.`, `Is ${n} divisible by ${k}?`), ...steps], answer: ok ? "Yes" : "No" };
}

function divGenWith(ks: number[], lo: number, hi: number) {
    return (r: Rng): Q => {
        const k = pick(r, ks);
        const wantYes = r() < 0.5;
        let n: number;
        if (wantYes) n = int(r, Math.ceil(lo / k), Math.floor(hi / k)) * k;
        else {
            n = draw(
                () => (r() < 0.5 ? int(r, Math.ceil(lo / k), Math.floor(hi / k)) * k + int(r, 1, k - 1) : int(r, lo, hi)),
                (x) => x % k !== 0 && x >= lo && x <= hi,
            );
        }
        return mk(`Is ${n} divisible by ${k}?`, n % k === 0 ? "Yes" : "No", [n, k], ["Yes", "No"]);
    };
}
const bands: Record<Level, [number, number]> = { 1: [100, 999], 2: [1000, 9999], 3: [10000, 99999] };
const divEasyGen = (level: Level, r: Rng) => divGenWith(level === 1 ? [2, 5, 3] : [2, 3, 4, 5, 9], ...bands[level])(r);
const divMoreGen = (level: Level, r: Rng) => divGenWith(level === 1 ? [6, 8] : level === 2 ? [6, 8, 11] : [6, 8, 11, 7], ...bands[level])(r);

// ---------- divide by 5 ----------
function div5Solve(q: Q): Solved {
    const n = q.nums[0];
    const t = n * 2;
    const s = String(t);
    const whole = s.slice(0, -1) || "0";
    const frac = s.slice(-1);
    const ans = frac === "0" ? whole : `${whole}.${frac}`;
    return {
        steps: [step("5 is half of 10. So double the number first.", `${n} × 2 = ${t}`, String(t)), step("Then divide by 10: move the point one place left.", `${t} ÷ 10 = ${ans}`, ans)],
        answer: ans,
    };
}
function div5Gen(level: Level, r: Rng): Q {
    const n = level === 1 ? int(r, 4, 39) * 5 : level === 2 ? int(r, 11, 99) : int(r, 101, 999);
    const t = n * 2;
    const s = String(t);
    const ans = s.slice(-1) === "0" ? s.slice(0, -1) : `${s.slice(0, -1) || "0"}.${s.slice(-1)}`;
    return mk(`${n} ÷ 5`, ans, [n]);
}

// ---------- casting out nines ----------
function ninesSolve(q: Q): Solved {
    const [a, b, c] = q.nums;
    const ra = digitalRoot(a);
    const rb = digitalRoot(b);
    const prod = ra * rb;
    const rp = digitalRoot(prod);
    const rc = digitalRoot(c);
    const ok = rp === rc;
    return {
        steps: [
            step("Squash each number to one digit. Keep adding its digits.", `${a} → ${ra}     ${b} → ${rb}`),
            step("Multiply the two small numbers, and squash that too.", `${ra} × ${rb} = ${prod}${prod > 9 ? ` → ${rp}` : ""}`, String(rp)),
            step("Squash the answer you were given.", `${c} → ${digitalRoot(c)}`, String(rc)),
            step(ok ? "They match. The answer is probably right." : "They do not match. The answer is wrong for sure.", `${rp} ${ok ? "=" : "≠"} ${rc}`, ok ? "Looks right" : "Wrong!"),
        ],
        answer: ok ? "Looks right" : "Wrong!",
    };
}
function ninesGen(level: Level, r: Rng): Q {
    const [lo1, hi1, lo2, hi2] = level === 1 ? [11, 99, 11, 99] : level === 2 ? [11, 99, 101, 999] : [101, 999, 101, 999];
    const a = int(r, lo1, hi1);
    const b = int(r, lo2, hi2);
    let c = a * b;
    if (r() < 0.5) {
        const slip = int(r, 1, 8) * 10 ** int(r, 0, level === 1 ? 2 : 3) * (r() < 0.5 ? 1 : -1);
        c += slip;
    }
    return mk(`Is ${a} × ${b} = ${c} right?`, c === a * b ? "Looks right" : "Wrong!", [a, b, c], ["Looks right", "Wrong!"]);
}

const W = "divide" as const;
export const DIVIDE: TrickDef[] = [
    { id: "div-easy", world: W, icon: "🔍", title: "Divisibility: 2, 3, 4, 5, 9", tagline: "Look at the digits, skip the division.", rule: ["2 and 5: look at the last digit. 4: look at the last two digits.", "3 and 9: add all the digits. Is the sum in the 3 or 9 times table?", "No long division needed."], why: ["10 = 9 + 1, 100 = 99 + 1, and so on. Every power of 10 is one more than a multiple of 9 (and of 3).", "So a number leaves the same remainder as its digit sum, when you divide by 3 or 9.", "100 is a multiple of 4, so only the last two digits matter for 4. 10 is a multiple of 2 and 5."], pace: 6, gen: divEasyGen, solve: divSolve },
    { id: "div-more", world: W, icon: "🔬", title: "Divisibility: 6, 8, 11 and 7", tagline: "Bigger rules for bigger numbers.", rule: ["6: it must pass the 2 rule and the 3 rule. 8: the last three digits must be in the 8 times table.", "11: add and subtract the digits in turn. Is the result 0 or in the 11 times table?", "Bonus, 7: double the last digit and subtract it from the rest. Repeat until the number is small."], why: ["6 = 2 × 3, so passing both rules means 6 divides it. 1000 is a multiple of 8, so the last three digits decide 8.", "10 is one less than 11, so 10 acts like −1. Each place flips sign, which is the add-and-subtract rule.", "For 7: write n = 10r + l. Then 10 × (r − 2l) = n − 21l. 21 is a multiple of 7, so n and r − 2l are in the 7 table together, or not at all."], pace: 9, gen: divMoreGen, solve: divSolve },
    { id: "div5", world: W, icon: "✂️", title: "÷ 5", tagline: "Double it, then ÷ 10.", rule: ["Double the number: 43 → 86.", "Divide by 10: move the point one place left.", "8.6."], why: ["5 = 10 ÷ 2. So n ÷ 5 = n × 2 ÷ 10.", "Doubling is easy and ÷ 10 is just a shift of the point."], pace: 5, gen: div5Gen, solve: div5Solve },
    { id: "nines", world: W, icon: "🕵️", title: "Casting out nines", tagline: "Check an answer in seconds.", rule: ["Squash each number to one digit by adding its digits again and again.", "Do the sum on the small numbers and squash the result.", "If the squashed answer does not match, the answer is wrong."], why: ["A number and its digit sum leave the same remainder when divided by 9.", "So (a × b) and (squash a × squash b) leave the same remainder too. A mismatch means a mistake.", "A match does not prove it. Swapped digits slip through. It catches most slips though."], pace: 12, gen: ninesGen, solve: ninesSolve },
];
