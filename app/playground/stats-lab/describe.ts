// Stats Lab: descriptive statistics (no React here).
//
// Checked against:
//  - NIST/SEMATECH e-Handbook, percentiles: https://www.itl.nist.gov/div898/handbook/prc/section2/prc262.htm
//  - Quantile definition "type 7" (R default) = Excel PERCENTILE.INC: position (n-1)p, linear interpolation.
//    https://stat.ethz.ch/R-manual/R-devel/library/stats/html/quantile.html (Hyndman and Fan, 1996)
//  - Penn State STAT 200 (sample variance divides by n-1): https://online.stat.psu.edu/stat200/lesson/2/2.2/2.2.6
//  - Tukey fences (1.5 x IQR): https://www.itl.nist.gov/div898/handbook/prc/section1/prc16.htm

export const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
export const mean = (xs: readonly number[]) => sum(xs) / xs.length;
export const sorted = (xs: readonly number[]) => xs.slice().sort((a, b) => a - b);

/** The p-quantile (0 to 1) by linear interpolation between order statistics: R type 7, Excel PERCENTILE.INC */
export function quantile(xs: readonly number[], p: number): number {
    const s = sorted(xs);
    const pos = (s.length - 1) * p;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return s[lo] + (pos - lo) * (s[hi] - s[lo]);
}
export const median = (xs: readonly number[]) => quantile(xs, 0.5);

/** Every value that occurs most often (more than one when there is a tie) */
export function modes(xs: readonly number[]): number[] {
    const counts = new Map<number, number>();
    for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
    const top = Math.max(...counts.values());
    return [...counts].filter(([, c]) => c === top).map(([v]) => v).sort((a, b) => a - b);
}

/** Variance. ddof = 1 divides by n-1 (a sample), ddof = 0 divides by n (the whole population) */
export function variance(xs: readonly number[], ddof = 1): number {
    const m = mean(xs);
    return sum(xs.map((x) => (x - m) ** 2)) / (xs.length - ddof);
}
export const sd = (xs: readonly number[], ddof = 1) => Math.sqrt(variance(xs, ddof));
export const range = (xs: readonly number[]) => Math.max(...xs) - Math.min(...xs);
export const iqr = (xs: readonly number[]) => quantile(xs, 0.75) - quantile(xs, 0.25);

export type BoxStats = { min: number; q1: number; median: number; q3: number; max: number; lowFence: number; highFence: number; whiskerLo: number; whiskerHi: number; outliers: number[] };
/** The numbers behind a box plot. Whiskers reach the most extreme points inside the fences (Q1 - 1.5 IQR, Q3 + 1.5 IQR) */
export function boxStats(xs: readonly number[]): BoxStats {
    const q1 = quantile(xs, 0.25);
    const q3 = quantile(xs, 0.75);
    const k = 1.5 * (q3 - q1);
    const lowFence = q1 - k;
    const highFence = q3 + k;
    const inside = xs.filter((x) => x >= lowFence && x <= highFence);
    return { min: Math.min(...xs), q1, median: median(xs), q3, max: Math.max(...xs), lowFence, highFence, whiskerLo: Math.min(...inside), whiskerHi: Math.max(...inside), outliers: xs.filter((x) => x < lowFence || x > highFence) };
}
/** Indexes of the points outside the Tukey fences */
export function outlierIndexes(xs: readonly number[]): number[] {
    const b = boxStats(xs);
    return xs.map((x, i) => (x < b.lowFence || x > b.highFence ? i : -1)).filter((i) => i >= 0);
}

/** Skewness: the average cubed z-score using the population sd (moment coefficient g1). Positive = long right tail */
export function skewness(xs: readonly number[]): number {
    const m = mean(xs);
    const n = xs.length;
    const m2 = sum(xs.map((x) => (x - m) ** 2)) / n;
    const m3 = sum(xs.map((x) => (x - m) ** 3)) / n;
    return m3 / m2 ** 1.5;
}
export const zScore = (x: number, mu: number, sigma: number) => (x - mu) / sigma;

/** Pearson correlation r */
export function correlation(xs: readonly number[], ys: readonly number[]): number {
    const mx = mean(xs);
    const my = mean(ys);
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < xs.length; i++) {
        sxy += (xs[i] - mx) * (ys[i] - my);
        sxx += (xs[i] - mx) ** 2;
        syy += (ys[i] - my) ** 2;
    }
    return sxy / Math.sqrt(sxx * syy);
}

export type Fit = { slope: number; intercept: number; r2: number; r: number; residuals: number[]; sse: number; sst: number };
/** Simple linear regression by ordinary least squares: slope = Sxy / Sxx, intercept = ybar - slope xbar, R^2 = 1 - SSE / SST */
export function ols(xs: readonly number[], ys: readonly number[]): Fit {
    const mx = mean(xs);
    const my = mean(ys);
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < xs.length; i++) {
        sxy += (xs[i] - mx) * (ys[i] - my);
        sxx += (xs[i] - mx) ** 2;
    }
    const slope = sxy / sxx;
    const intercept = my - slope * mx;
    const residuals = ys.map((y, i) => y - (intercept + slope * xs[i]));
    const sse = sum(residuals.map((e) => e * e));
    const sst = sum(ys.map((y) => (y - my) ** 2));
    return { slope, intercept, r2: 1 - sse / sst, r: correlation(xs, ys), residuals, sse, sst };
}
