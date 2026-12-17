// Date helpers for History Time Machine.
// Years are whole numbers. Negative means BCE, positive means CE. There is no year 0:
// 1 BCE (-1) is followed straight by 1 CE (1). Very old dates are stored as REF_YEAR minus "years ago".

/** The "today" used for every "how long ago" sum. Fixed on purpose so answers never change. */
export const REF_YEAR = 2025;

export const isYear = (y: number) => Number.isInteger(y) && y !== 0;

/** The year after `y`, with no year 0 */
export const nextYear = (y: number) => (y === -1 ? 1 : y + 1);

/** Year as a plain count on a number line: 1 BCE becomes 0, 2 BCE becomes -1. Used only for sums. */
export const toLine = (y: number) => (y < 0 ? y + 1 : y);
export const fromLine = (n: number) => (n <= 0 ? n - 1 : n);

/** Whole years from `a` to `b` (b later than a gives a positive number). */
export const yearsBetween = (a: number, b: number) => toLine(b) - toLine(a);

/** Century number: 1 to 100 is the 1st, 101 to 200 the 2nd. The same counting works for BCE. */
export const centuryOf = (y: number) => Math.ceil(Math.abs(y) / 100);

export const ordinal = (n: number) => {
    const v = n % 100;
    if (v >= 11 && v <= 13) return `${n}th`;
    return `${n}${["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10]}`;
};

export const centuryName = (y: number) => `${ordinal(centuryOf(y))} century${y < 0 ? " BCE" : " CE"}`;

const commas = (n: number) => Math.round(n).toLocaleString("en-US");
/** Years under 10,000 are written plainly (2560), bigger numbers get commas (12,000) */
export const plain = (n: number) => (Math.abs(n) < 10000 ? String(Math.round(n)) : commas(n));
const trim = (n: number) => String(Number(n.toFixed(1)));

/** "36,000 years ago", "2.6 million years ago", "13.8 billion years ago" */
export const agoLabel = (n: number) => {
    if (n >= 1e9) return `${trim(n / 1e9)} billion years ago`;
    if (n >= 1e6) return `${trim(n / 1e6)} million years ago`;
    return `${commas(n)} years ago`;
};

/** Before this year dates are shown as "years ago", after it as BCE / CE. */
export const AGO_BELOW = -10000;

/** "c. 2560 BCE", "1969 CE", "about 36,000 years ago" */
export const yearLabel = (y: number, approx = false) => {
    if (y < AGO_BELOW) return `${approx ? "about " : ""}${agoLabel(REF_YEAR - y)}`;
    const t = y < 0 ? `${plain(-y)} BCE` : `${y} CE`;
    return approx ? `c. ${t}` : t;
};

/** Label for an event that may last for a while */
export const spanLabel = (a: number, b: number | undefined, approx = false) => {
    if (b === undefined) return yearLabel(a, approx);
    if (a < AGO_BELOW) return `${yearLabel(a, approx)} to ${yearLabel(b, approx)}`;
    const pre = approx ? "c. " : "";
    if (a < 0 && b < 0) return `${pre}${plain(-a)} to ${plain(-b)} BCE`;
    if (a > 0 && b > 0) return `${pre}${a} to ${b} CE`;
    return `${pre}${plain(-a)} BCE to ${b} CE`;
};

/** Do two dates (or date ranges) fall at about the same time? `slack` is how many years apart still counts. */
export const sameTime = (a: [number, number], b: [number, number], slack = 0) => {
    const [a0, a1] = [toLine(a[0]), toLine(a[1])];
    const [b0, b1] = [toLine(b[0]), toLine(b[1])];
    return a0 <= b1 + slack && b0 <= a1 + slack;
};
