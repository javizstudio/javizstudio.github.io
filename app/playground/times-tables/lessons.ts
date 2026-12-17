// The "understand first" pictures for each table, and the patterns that make the facts easier.
import { MAX_FACTOR } from "./facts";

export type Cell = { r: number; c: number };

/** A rows × cols array of dots. */
export function arrayCells(rows: number, cols: number): Cell[] {
    const out: Cell[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ r, c });
    return out;
}

/** Turning an array a quarter turn gives the same dots with rows and columns swapped. */
export const turnArray = (cells: Cell[]): Cell[] => cells.map(({ r, c }) => ({ r: c, c: r }));

export type Example = { groups: number; size: number; rows: number; cols: number; hops: number[] };

/** The picture for the table `t`: `groups` bags of `size = t`. */
export function exampleFor(t: number): Example {
    const groups = t >= 9 ? 3 : 4;
    return { groups, size: t, rows: groups, cols: t, hops: hopPoints(t, groups) };
}

/** Landing spots when you skip-count: 0, t, 2t, ... */
export function hopPoints(step: number, count: number): number[] {
    return Array.from({ length: count + 1 }, (_, i) => i * step);
}

export const digitSum = (n: number) => String(n).split("").reduce((s, d) => s + Number(d), 0);

/** The ×9 finger trick: fold down finger n. Fingers on the left are the tens, on the right the ones. */
export function fingerTrick(n: number): { tens: number; ones: number; answer: number } {
    const tens = n - 1;
    const ones = 10 - n;
    return { tens, ones, answer: tens * 10 + ones };
}

export type Pattern = { title: string; lines: string[]; examples: string[] };

const eq = (a: number, b: number) => `${a} × ${b} = ${a * b}`;

export function patternFor(t: number): Pattern {
    switch (t) {
        case 1:
            return { title: "Any number times 1 stays the same", lines: ["One group of a number is just that number."], examples: [3, 7, 12].map((n) => eq(n, 1)) };
        case 10:
            return { title: "Times 10 adds a zero", lines: ["Put a 0 on the end of the number."], examples: [3, 7, 12].map((n) => eq(n, 10)) };
        case 2:
            return { title: "Times 2 is doubling", lines: ["Double means the number plus itself."], examples: [4, 6, 8].map((n) => `${n} + ${n} = ${n * 2}`) };
        case 5:
            return { title: "Times 5 ends in 0 or 5", lines: ["Count in 5s: 5, 10, 15, 20. The last digit goes 5, 0, 5, 0."], examples: [1, 2, 3, 4].map((n) => eq(5, n)) };
        case 11:
            return { title: "Times 11 repeats the digit", lines: ["Up to 11 × 9 the answer has two digits that are the same."], examples: [2, 3, 7].map((n) => eq(11, n)) };
        case 4:
            return { title: "Times 4 is double, double", lines: ["Double the number, then double it again."], examples: [3, 6, 7].map((n) => `${n} → ${n * 2} → ${n * 4}`) };
        case 9:
            return {
                title: "Times 9 tricks",
                lines: ["The digits of the answer add up to 9.", "Finger trick: fold down finger number n. Fingers on the left are tens, on the right are ones."],
                examples: [3, 6, 8].map((n) => `${eq(9, n)} and ${String(9 * n).split("").join(" + ")} = ${digitSum(9 * n)}`),
            };
        default:
            return { title: `Squares: ${t} × ${t}`, lines: [`${t} rows of ${t} make a square. ${t} × ${t} = ${t * t}.`, "Turn it around: both ways give the same answer."], examples: [eq(t, 3), eq(3, t)] };
    }
}

/** Square numbers from 1 × 1 up to 12 × 12. */
export const SQUARES = Array.from({ length: MAX_FACTOR }, (_, i) => (i + 1) * (i + 1));
