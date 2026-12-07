// Exact fractions. Answers in Algebra Quest never use floating point.

export type Q = { n: number; d: number };

const gcd = (a: number, b: number): number => {
    a = Math.abs(a);
    b = Math.abs(b);
    while (b) [a, b] = [b, a % b];
    return a;
};

export const q = (n: number, d = 1): Q => {
    if (d === 0) throw new Error("zero denominator");
    if (d < 0) {
        n = -n;
        d = -d;
    }
    const g = gcd(n, d) || 1;
    return { n: n / g + 0, d: d / g };
};

export const ZERO = q(0);
export const ONE = q(1);
export const add = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Q, b: Q): Q => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d);
export const div = (a: Q, b: Q): Q => {
    if (b.n === 0) throw new Error("division by zero");
    return q(a.n * b.d, a.d * b.n);
};
export const neg = (a: Q): Q => q(-a.n, a.d);
export const eq = (a: Q, b: Q) => a.n === b.n && a.d === b.d;
export const cmp = (a: Q, b: Q) => Math.sign(a.n * b.d - b.n * a.d);
export const isZero = (a: Q) => a.n === 0;
export const isInt = (a: Q) => a.d === 1;
export const sign = (a: Q) => Math.sign(a.n);
export const toNum = (a: Q) => a.n / a.d;
export const abs = (a: Q): Q => q(Math.abs(a.n), a.d);

export const fmtQ = (a: Q) => (a.d === 1 ? String(a.n) : `${a.n}/${a.d}`);

/** Reads "3", "-4", "3/2", "-1.5" (also with a real minus sign). Returns null if it is not a number. */
export function parseQ(text: string): Q | null {
    const s = text.trim().replace(/\u2212/g, "-").replace(/\s+/g, "");
    let m = /^(-?)(\d+)$/.exec(s);
    if (m) return q(Number(m[1] + m[2]));
    m = /^(-?)(\d+)\/(\d+)$/.exec(s);
    if (m) return Number(m[3]) === 0 ? null : q(Number(m[1] + m[2]), Number(m[3]));
    m = /^(-?)(\d*)\.(\d+)$/.exec(s);
    if (m) return q(Number(m[1] + (m[2] || "0") + m[3]), 10 ** m[3].length);
    return null;
}

/** Joins terms like 3x + 2 or x - 4 or -x/2 + 1. Zero terms vanish. An empty sum is "0". */
export function fmtTerms(terms: Array<[Q, string]>): string {
    let out = "";
    for (const [c, v] of terms) {
        if (isZero(c)) continue;
        const negative = c.n < 0;
        const a = abs(c);
        let body: string;
        if (v === "") body = fmtQ(a);
        else {
            body = (a.n === 1 ? "" : String(a.n)) + v;
            if (a.d !== 1) body += `/${a.d}`;
        }
        out += out === "" ? (negative ? "-" : "") + body : (negative ? " - " : " + ") + body;
    }
    return out || "0";
}
