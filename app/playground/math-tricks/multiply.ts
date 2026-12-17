// Multiplying tricks. Every `solve` runs the trick's own method with digit operations,
// then the tests compare it with plain JavaScript arithmetic.
import { digits, draw, int, mk, step, type Level, type Q, type Rng, type Solved, type TrickDef } from "./util";

const times = (a: number, b: number) => `${a} × ${b}`;

// ---------- x11, two digits ----------
function x11aSolve(q: Q): Solved {
    const [a, b] = digits(q.nums[0]);
    const s = a + b;
    const steps = [step("Split the digits. Leave a gap in the middle.", `${a} _ ${b}`), step("Add the two digits and put the sum in the gap.", `${a} + ${b} = ${s}`, String(s))];
    let ans: number;
    if (s < 10) {
        ans = a * 100 + s * 10 + b;
        steps.push(step("The sum is one digit, so it fits in the gap.", `${a} ${s} ${b}  →  ${ans}`, String(ans)));
    } else {
        ans = (a + 1) * 100 + (s - 10) * 10 + b;
        steps.push(step("The sum is 10 or more. Write its last digit and carry the 1 to the left digit.", `${a} + 1 = ${a + 1},  gap = ${s - 10}`, `${a + 1}`));
        steps.push(step("Read the digits.", `${a + 1} ${s - 10} ${b}  →  ${ans}`, String(ans)));
    }
    return { steps, answer: String(ans) };
}
function x11aGen(level: Level, r: Rng): Q {
    const n = draw(
        () => int(r, 10, 99),
        (x) => {
            const [a, b] = digits(x);
            return level === 1 ? a + b < 10 : level === 2 ? a + b >= 10 : true;
        },
    );
    return mk(times(n, 11), n * 11, [n]);
}

// ---------- x11, three digits ----------
function x11bSolve(q: Q): Solved {
    const [a, b, c] = digits(q.nums[0]);
    const cols = [c, b + c, a + b, a];
    const out: number[] = [];
    let carry = 0;
    const lines: string[] = [];
    for (const v of cols) {
        const t = v + carry;
        out.unshift(t % 10);
        lines.push(carry ? `${v} + ${carry} = ${t}` : `${v}`);
        carry = Math.floor(t / 10);
    }
    if (carry) out.unshift(carry);
    const ans = Number(out.join(""));
    const steps = [
        step("Write the digits with a gap between each.", `${a} _ ${b} _ ${c}`),
        step("Keep the first and last digits. Add each pair of neighbours in the gaps.", `${a} | ${a}+${b} | ${b}+${c} | ${c}  =  ${a} | ${a + b} | ${b + c} | ${c}`),
        step("Work from the right. Write the last digit of each column and carry the tens.", lines.map((l, i) => `column ${i + 1}: ${l}`).join("   "), ""),
        step("Read the digits.", `${out.join(" ")}  →  ${ans}`, String(ans)),
    ];
    return { steps, answer: String(ans) };
}
function x11bGen(level: Level, r: Rng): Q {
    const carries = (x: number) => {
        const [a, b, c] = digits(x);
        return (b + c >= 10 ? 1 : 0) + (a + b + (b + c >= 10 ? 1 : 0) >= 10 ? 1 : 0);
    };
    const n = draw(
        () => int(r, 100, 999),
        (x) => (level === 1 ? carries(x) === 0 : level === 2 ? carries(x) === 1 : carries(x) >= 1),
    );
    return mk(times(n, 11), n * 11, [n]);
}

// ---------- x5 ----------
function x5Solve(q: Q): Solved {
    const n = q.nums[0];
    const whole = Math.floor(n / 2);
    const odd = n % 2 === 1;
    const half = odd ? `${whole}.5` : `${whole}`;
    const ans = whole * 10 + (odd ? 5 : 0);
    return {
        steps: [step("Halve the number.", `${n} ÷ 2 = ${half}`, half), step("Multiply by 10. That just moves the point.", `${half} × 10 = ${ans}`, String(ans))],
        answer: String(ans),
    };
}
function x5Gen(level: Level, r: Rng): Q {
    const n = level === 1 ? int(r, 6, 49) * 2 : level === 2 ? int(r, 11, 99) : int(r, 101, 999);
    return mk(times(n, 5), n * 5, [n]);
}

// ---------- x25 ----------
function x25Solve(q: Q): Solved {
    const n = q.nums[0];
    const quarter = Math.floor(n / 4);
    const rem = n % 4;
    const dec = `${quarter}${rem ? "." + ["", "25", "5", "75"][rem] : ""}`;
    const ans = quarter * 100 + rem * 25;
    return {
        steps: [step("25 is a quarter of 100. Divide by 4.", `${n} ÷ 4 = ${dec}`, dec), step("Multiply by 100. That moves the point two places.", `${dec} × 100 = ${ans}`, String(ans))],
        answer: String(ans),
    };
}
function x25Gen(level: Level, r: Rng): Q {
    const n = level === 1 ? int(r, 3, 24) * 4 : level === 2 ? int(r, 11, 99) : int(r, 101, 999);
    return mk(times(n, 25), n * 25, [n]);
}

// ---------- x9 ----------
function x9Solve(q: Q): Solved {
    const n = q.nums[0];
    const ten = Number(`${n}0`);
    const ans = ten - n;
    return {
        steps: [step("9 is one less than 10. Times 10 first: add a zero.", `${n} × 10 = ${ten}`, String(ten)), step("Now take away one copy of the number.", `${ten} − ${n} = ${ans}`, String(ans))],
        answer: String(ans),
    };
}
function x9Gen(level: Level, r: Rng): Q {
    const n = level === 1 ? int(r, 12, 99) : level === 2 ? int(r, 101, 999) : int(r, 1001, 9999);
    return mk(times(n, 9), n * 9, [n]);
}

// ---------- finger trick for 9 ----------
function fingerSolve(q: Q): Solved {
    const [n, rev] = q.nums;
    if (!rev) {
        const left = n - 1;
        const right = 10 - n;
        const ans = left * 10 + right;
        return {
            steps: [
                step("Hold up all ten fingers. Fold down finger number " + n + ".", `finger ${n} is down`, `finger ${n}`),
                step("Count the fingers to the left of the folded one. That is the tens.", `${left} tens`, String(left)),
                step("Count the fingers to the right. That is the ones.", `${right} ones`, String(right)),
                step("Read them together.", `${left}${right}  →  9 × ${n} = ${ans}`, String(ans)),
            ],
            answer: String(ans),
        };
    }
    const p = 9 * n;
    const tens = Math.floor(p / 10);
    return {
        steps: [
            step("The tens digit tells how many fingers are on the left.", `${p}: tens digit is ${tens}`, String(tens)),
            step("The folded finger comes right after them.", `${tens} + 1 = ${tens + 1}`, String(tens + 1)),
            step("So that is the number you multiplied 9 by.", `${p} ÷ 9 = ${tens + 1}`, String(tens + 1)),
        ],
        answer: String(tens + 1),
    };
}
function fingerGen(level: Level, r: Rng): Q {
    const n = level === 1 ? int(r, 1, 5) : int(r, 1, 10);
    if (level === 3 && r() < 0.5) return mk(`${9 * n} ÷ 9`, n, [n, 1]);
    return mk(times(9, n), 9 * n, [n, 0]);
}

// ---------- x15 ----------
function x15Solve(q: Q): Solved {
    const n = q.nums[0];
    const ten = n * 10;
    const half = ten / 2;
    const ans = ten + half;
    return {
        steps: [step("15 is 10 plus 5. Times 10 first.", `${n} × 10 = ${ten}`, String(ten)), step("5 is half of 10, so add half of that.", `half of ${ten} = ${half}`, String(half)), step("Add them.", `${ten} + ${half} = ${ans}`, String(ans))],
        answer: String(ans),
    };
}
function x15Gen(level: Level, r: Rng): Q {
    const n = level === 1 ? int(r, 3, 20) * 2 : level === 2 ? int(r, 11, 99) : int(r, 101, 499);
    return mk(times(n, 15), n * 15, [n]);
}

// ---------- squaring numbers ending in 5 ----------
function sq5Solve(q: Q): Solved {
    const n = q.nums[0];
    const a = Math.floor(n / 10);
    const m = a * (a + 1);
    const ans = m * 100 + 25;
    return {
        steps: [step("Cover the 5. Look at the number in front.", `${n} → ${a}`, String(a)), step("Multiply it by the next number up.", `${a} × ${a + 1} = ${m}`, String(m)), step("Write 25 after it.", `${m} 25  →  ${ans}`, String(ans))],
        answer: String(ans),
    };
}
function sq5Gen(level: Level, r: Rng): Q {
    const a = level === 1 ? int(r, 1, 9) : level === 2 ? int(r, 10, 19) : int(r, 20, 99);
    const n = a * 10 + 5;
    return mk(`${n}²`, n * n, [n]);
}

// ---------- near 100 (base method) ----------
function near100Solve(q: Q): Solved {
    const [a, b] = q.nums;
    const oa = a - 100;
    const ob = b - 100;
    const left = a + ob;
    const right = oa * ob;
    const word = (o: number) => (o < 0 ? `${-o} under` : `${o} over`);
    const steps = [step("Both numbers are near 100. See how far each is from 100.", `${a} is ${word(oa)},  ${b} is ${word(ob)}`)];
    steps.push(step("Cross-add: one number plus the other's gap. This is the front part.", `${a} ${ob < 0 ? "−" : "+"} ${Math.abs(ob)} = ${left}`, String(left)));
    let ans: number;
    if (right >= 0) {
        steps.push(step("Multiply the two gaps. This is the back part.", `${Math.abs(oa)} × ${Math.abs(ob)} = ${right}`, String(right)));
        ans = left * 100 + right;
        steps.push(
            right >= 100
                ? step("The back part has three digits. Add it on, so the extra 1 carries to the front.", `${left}00 + ${right} = ${ans}`, String(ans))
                : step("Put the back part after the front part (two digits).", `${left} ${String(right).padStart(2, "0")}  →  ${ans}`, String(ans)),
        );
    } else {
        steps.push(step("One gap is under and one is over, so multiply and then take it away.", `${Math.abs(oa)} × ${Math.abs(ob)} = ${-right}`, String(-right)));
        ans = left * 100 + right;
        steps.push(step("Front part times 100, minus the back part.", `${left}00 − ${-right} = ${ans}`, String(ans)));
    }
    return { steps, answer: String(ans) };
}
function near100Gen(level: Level, r: Rng): Q {
    let a: number, b: number;
    if (level === 1) {
        a = int(r, 91, 99);
        b = int(r, 91, 99);
    } else if (level === 2) {
        const over = r() < 0.5;
        a = over ? int(r, 101, 109) : int(r, 85, 99);
        b = over ? int(r, 101, 109) : int(r, 85, 99);
    } else {
        a = int(r, 101, 112);
        b = int(r, 88, 99);
        if (r() < 0.5) [a, b] = [b, a];
    }
    return mk(times(a, b), a * b, [a, b]);
}

// ---------- squares near 50 ----------
function sq50Solve(q: Q): Solved {
    const n = q.nums[0];
    const d = n - 50;
    const hundreds = 25 + d;
    const sq = d * d;
    const ans = hundreds * 100 + sq;
    return {
        steps: [
            step("See how far the number is from 50.", `${n} is ${Math.abs(d)} ${d < 0 ? "under" : "over"} 50`, String(Math.abs(d))),
            step("Add that to 25 (or take it from 25 if you are under). This is the front part.", `25 ${d < 0 ? "−" : "+"} ${Math.abs(d)} = ${hundreds}`, String(hundreds)),
            step("Square the distance. This is the back part.", `${Math.abs(d)} × ${Math.abs(d)} = ${sq}`, String(sq)),
            step("Front part times 100, plus the back part.", `${hundreds}00 + ${sq} = ${ans}`, String(ans)),
        ],
        answer: String(ans),
    };
}
function sq50Gen(level: Level, r: Rng): Q {
    const d = level === 1 ? int(r, 1, 9) : level === 2 ? int(r, -9, 9) : int(r, -10, 10);
    const n = 50 + (d === 0 ? 1 : d);
    return mk(`${n}²`, n * n, [n]);
}

// ---------- difference of squares ----------
function diffSqSolve(q: Q): Solved {
    const [a, b] = q.nums;
    const m = (a + b) / 2;
    const d = (b - a) / 2;
    const mm = m * m;
    const dd = d * d;
    const ans = mm - dd;
    return {
        steps: [
            step("The two numbers are the same distance from a middle number.", `${a} and ${b}: middle is ${m}`, String(m)),
            step("They are each this far from the middle.", `${m} ± ${d}`, String(d)),
            step("Square the middle.", `${m}² = ${mm}`, String(mm)),
            step("Square the distance.", `${d}² = ${dd}`, String(dd)),
            step("Subtract.", `${mm} − ${dd} = ${ans}`, String(ans)),
        ],
        answer: String(ans),
    };
}
function diffSqGen(level: Level, r: Rng): Q {
    let m: number, d: number;
    if (level === 1) {
        m = int(r, 2, 9) * 10;
        d = int(r, 1, 9);
    } else if (level === 2) {
        m = int(r, 15, 95);
        d = int(r, 1, 9);
    } else {
        m = int(r, 21, 99);
        d = int(r, 2, 15);
    }
    return mk(times(m - d, m + d), (m - d) * (m + d), [m - d, m + d]);
}

// ---------- same tens, units add to 10 ----------
function sameTensSolve(q: Q): Solved {
    const [a, b] = q.nums;
    const t = Math.floor(a / 10);
    const u = a % 10;
    const left = t * (t + 1);
    const right = u * (10 - u);
    const ans = left * 100 + right;
    return {
        steps: [
            step("Same front part, and the last digits add to 10. Great, this trick works.", `${a} × ${b}:  ${u} + ${b % 10} = 10`),
            step("Front part times the next number up.", `${t} × ${t + 1} = ${left}`, String(left)),
            step("Multiply the two last digits.", `${u} × ${10 - u} = ${right}`, String(right)),
            step("Put the second answer after the first (two digits).", `${left} ${String(right).padStart(2, "0")}  →  ${ans}`, String(ans)),
        ],
        answer: String(ans),
    };
}
function sameTensGen(level: Level, r: Rng): Q {
    const t = level === 1 ? int(r, 1, 5) : level === 2 ? int(r, 1, 9) : int(r, 10, 30);
    const u = int(r, 1, 9);
    const a = t * 10 + u;
    const b = t * 10 + (10 - u);
    return mk(times(a, b), a * b, [a, b]);
}

const W = "multiply" as const;
export const MULTIPLY: TrickDef[] = [
    { id: "x11-two", world: W, icon: "✌️", title: "× 11, two digits", tagline: "Split, add, fill the gap.", rule: ["Split the digits and leave a gap: 4 _ 7.", "Add them and write the sum in the gap: 4 + 7 = 11.", "If the sum is 10 or more, carry the 1 to the left digit: 517."], why: ["× 11 means × 10 + × 1. So 10a + b times 11 is 100a + 10(a + b) + b.", "That is: a in the hundreds, (a + b) in the tens, b in the ones. A sum over 9 just carries."], pace: 4, gen: x11aGen, solve: x11aSolve },
    { id: "x11-three", world: W, icon: "🤟", title: "× 11, three digits", tagline: "Add the neighbours, then carry.", rule: ["Keep the first and last digits. Add each pair of neighbours: 3 | 3+5 | 5+2 | 2.", "Work from the right. Write the last digit and carry the rest.", "Read the digits left to right."], why: ["abc × 11 = abc × 10 + abc. Line the two copies up and each column adds two neighbouring digits.", "The first and last digits have nothing next to them, so they stay as they are."], pace: 8, gen: x11bGen, solve: x11bSolve },
    { id: "x5", world: W, icon: "🖐️", title: "× 5", tagline: "Halve it, then × 10.", rule: ["Halve the number: 38 → 19.", "Multiply by 10: 190.", "For an odd number, half ends in .5, so the answer ends in 5."], why: ["5 = 10 ÷ 2. So n × 5 = n × 10 ÷ 2 = (n ÷ 2) × 10.", "Halving is easy, and × 10 only adds a zero."], pace: 4, gen: x5Gen, solve: x5Solve },
    { id: "x25", world: W, icon: "🪙", title: "× 25", tagline: "Divide by 4, then × 100.", rule: ["Divide by 4: 36 → 9. Two halves work too.", "Multiply by 100: 900.", "A remainder gives .25, .5 or .75 before × 100."], why: ["25 = 100 ÷ 4. So n × 25 = (n ÷ 4) × 100.", "Think of quarters: 25 pence is a quarter of a pound."], pace: 5, gen: x25Gen, solve: x25Solve },
    { id: "x9", world: W, icon: "9️⃣", title: "× 9", tagline: "Times 10, minus the number.", rule: ["Add a zero: 47 → 470.", "Take away the number: 470 − 47.", "The answer is 423."], why: ["9 = 10 − 1. So n × 9 = n × 10 − n × 1.", "It works for any size of number."], pace: 6, gen: x9Gen, solve: x9Solve },
    { id: "finger9", world: W, icon: "🙌", title: "The 9 times table on your hands", tagline: "Fold a finger. Read the answer.", rule: ["Hold up ten fingers. Fold down finger number n.", "Fingers to the left of it are the tens.", "Fingers to the right are the ones."], why: ["Folding finger n leaves n − 1 fingers on the left and 10 − n on the right.", "So the answer is 10(n − 1) + (10 − n) = 9n. The two digits always add to 9."], whyVisual: "hands", learnVisual: "hands", pace: 3, gen: fingerGen, solve: fingerSolve },
    { id: "x15", world: W, icon: "🧁", title: "× 15", tagline: "× 10, then add half.", rule: ["Times 10: 34 → 340.", "Take half of that: 170.", "Add: 340 + 170 = 510."], why: ["15 = 10 + 5, and 5 is half of 10.", "So n × 15 = n × 10 + half of (n × 10)."], pace: 6, gen: x15Gen, solve: x15Solve },
    { id: "sq5", world: W, icon: "🎯", title: "Squares ending in 5", tagline: "a × (a + 1), then write 25.", rule: ["Cover the 5. Call the front number a: 75 → 7.", "Multiply a by the next number up: 7 × 8 = 56.", "Write 25 after it: 5625."], why: ["(10a + 5)² = 100a² + 100a + 25.", "That is 100 × a(a + 1) + 25. So a(a + 1) goes in front of 25."], pace: 4, gen: sq5Gen, solve: sq5Solve },
    { id: "near100", world: W, icon: "💯", title: "Numbers near 100", tagline: "Cross-add, multiply the gaps.", rule: ["Find how far each number is from 100: 96 and 93 are 4 and 7 under.", "Cross-add: 96 − 7 = 89 (front part).", "Multiply the gaps: 4 × 7 = 28 (back part). Answer: 8928."], why: ["Write the numbers as (100 + p)(100 + q) with p and q the signed gaps.", "That is 10000 + 100(p + q) + pq = 100(100 + p + q) + pq. Front part: a + q. Back part: pq.", "If one gap is over and one under, pq is negative, so you take it away."], pace: 8, gen: near100Gen, solve: near100Solve },
    { id: "sq50", world: W, icon: "🔶", title: "Squares near 50", tagline: "25 plus the gap, then gap².", rule: ["Find the gap from 50: 47 is 3 under.", "Front part: 25 − 3 = 22.", "Back part: 3² = 9, so 09. Answer: 2209."], why: ["(50 + d)² = 2500 + 100d + d² = 100(25 + d) + d².", "With d = −3 that is 100 × 22 + 9."], pace: 6, gen: sq50Gen, solve: sq50Solve },
    { id: "diffsq", world: W, icon: "⚖️", title: "Two numbers around a middle", tagline: "47 × 53 = 50² − 3².", rule: ["Find the middle number: 47 and 53 have 50 in the middle.", "Find the gap: 3.", "Middle squared minus gap squared: 2500 − 9 = 2491."], why: ["(m − d)(m + d) = m² − d². The middle terms −md and +md cancel.", "In the picture, the strip you cut off one side fits onto the other side, leaving a small square missing."], whyVisual: "area", pace: 8, gen: diffSqGen, solve: diffSqSolve },
    { id: "same-tens", world: W, icon: "🔟", title: "Same tens, last digits make 10", tagline: "63 × 67: 6 × 7, then 3 × 7.", rule: ["Check: same front part, and the last digits add to 10 (3 + 7).", "Front part × next number: 6 × 7 = 42.", "Multiply the last digits: 3 × 7 = 21. Answer: 4221."], why: ["(10t + u)(10t + 10 − u) = 100t² + 100t + u(10 − u).", "That is 100 × t(t + 1) + u(10 − u). It is the same pattern as squares ending in 5."], pace: 6, gen: sameTensGen, solve: sameTensSolve },
];
