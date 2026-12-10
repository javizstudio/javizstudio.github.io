// Stats Lab: estimation and hypothesis tests (no React here).
//
// Checked against:
//  - Standard error and t intervals: NIST e-Handbook 1.3.5.2 https://www.itl.nist.gov/div898/handbook/eda/section3/eda352.htm
//  - Welch's two-sample t-test (unequal variances, Welch-Satterthwaite df): NIST 7.3.1 https://www.itl.nist.gov/div898/handbook/prc/section3/prc31.htm
//    (its worked example: t = 2.2694, df = 15.5)
//  - Chi-square test of independence: Penn State STAT 200 https://online.stat.psu.edu/stat200/lesson/11/11.2 (expected = row total x column total / N)
//  - Sample size for two proportions: the formula used by R power.prop.test (equal group sizes, two-sided):
//    n = (z(1-a/2) sqrt(2 pbar qbar) + z(power) sqrt(p1 q1 + p2 q2))^2 / (p1 - p2)^2
//    https://stat.ethz.ch/R-manual/R-devel/library/stats/html/power.prop.test.html (its examples: n = 50, p1 .50, p2 .75 gives power 0.740; p1 .50, p2 .75, power .90 gives n = 76.7)
//  - Permutation tests: OpenIntro Statistics, randomization tests https://www.openintro.org/book/os/
//  - Bootstrap percentile interval: Penn State STAT 200 / OpenIntro Statistics ch. 11-12
//  - Multiple comparisons: P(at least one false positive) = 1 - (1 - alpha)^m; Bonferroni uses alpha / m.
import { chi2Sf, normCdf, normInv, tCdf, tInv, tTwoSidedP } from "./math";
import { mean, quantile, sd, variance } from "./describe";
import { normal, type Rng } from "./rng";

export const seMean = (xs: readonly number[]) => sd(xs) / Math.sqrt(xs.length);

export type Interval = { lo: number; hi: number; mean: number; margin: number };
/** A confidence interval for a mean, using Student's t with n-1 degrees of freedom */
export function ciMean(xs: readonly number[], conf = 0.95): Interval {
    const m = mean(xs);
    const margin = tInv(1 - (1 - conf) / 2, xs.length - 1) * seMean(xs);
    return { lo: m - margin, hi: m + margin, mean: m, margin };
}

export type WelchResult = { t: number; df: number; p: number; diff: number; se: number };
/** Welch's t-test for the difference in means (a minus b), two-sided */
export function welch(a: readonly number[], b: readonly number[]): WelchResult {
    const va = variance(a) / a.length;
    const vb = variance(b) / b.length;
    const se = Math.sqrt(va + vb);
    const diff = mean(a) - mean(b);
    const t = diff / se;
    const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
    return { t, df, p: tTwoSidedP(t, df), diff, se };
}
/** Summary-statistics version of Welch's t statistic */
export function welchFromSummary(m1: number, s1: number, n1: number, m2: number, s2: number, n2: number) {
    const va = (s1 * s1) / n1;
    const vb = (s2 * s2) / n2;
    const t = (m1 - m2) / Math.sqrt(va + vb);
    const df = (va + vb) ** 2 / (va ** 2 / (n1 - 1) + vb ** 2 / (n2 - 1));
    return { t, df, p: tTwoSidedP(t, df) };
}

export type PermResult = { observed: number; diffs: number[]; p: number; extreme: number };
/** Permutation test for a difference in means. Shuffles the group labels `reps` times.
 *  Two-sided p = (extreme + 1) / (reps + 1), where extreme counts shuffles at least as far from 0 as the observed difference. */
export function permutationTest(a: readonly number[], b: readonly number[], r: Rng, reps = 2000): PermResult {
    const all = [...a, ...b];
    const observed = mean(a) - mean(b);
    const diffs: number[] = [];
    let extreme = 0;
    const idx = all.map((_, i) => i);
    for (let k = 0; k < reps; k++) {
        for (let i = idx.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [idx[i], idx[j]] = [idx[j], idx[i]];
        }
        let sa = 0;
        let sb = 0;
        for (let i = 0; i < idx.length; i++) {
            if (i < a.length) sa += all[idx[i]];
            else sb += all[idx[i]];
        }
        const d = sa / a.length - sb / b.length;
        diffs.push(d);
        if (Math.abs(d) >= Math.abs(observed) - 1e-12) extreme++;
    }
    return { observed, diffs, p: (extreme + 1) / (reps + 1), extreme };
}

/** Percentile bootstrap confidence interval for any statistic */
export function bootstrapCi(xs: readonly number[], stat: (s: number[]) => number, r: Rng, reps = 2000, conf = 0.95): { lo: number; hi: number; stats: number[] } {
    const stats: number[] = [];
    for (let k = 0; k < reps; k++) {
        const s = Array.from({ length: xs.length }, () => xs[Math.floor(r() * xs.length)]);
        stats.push(stat(s));
    }
    return { lo: quantile(stats, (1 - conf) / 2), hi: quantile(stats, 1 - (1 - conf) / 2), stats };
}

export type ChiResult = { chi2: number; df: number; p: number; expected: number[][] };
/** Chi-square test of independence on a table of counts */
export function chiSquareIndependence(table: readonly (readonly number[])[]): ChiResult {
    const rows = table.map((r) => r.reduce((a, b) => a + b, 0));
    const cols = table[0].map((_, j) => table.reduce((a, r) => a + r[j], 0));
    const n = rows.reduce((a, b) => a + b, 0);
    const expected = table.map((_, i) => cols.map((c) => (rows[i] * c) / n));
    let chi2 = 0;
    table.forEach((row, i) => row.forEach((o, j) => (chi2 += (o - expected[i][j]) ** 2 / expected[i][j])));
    const df = (table.length - 1) * (table[0].length - 1);
    return { chi2, df, p: chi2Sf(chi2, df), expected };
}

/** Sample size per group to detect p1 versus p2 (two-sided, equal groups). Not rounded: use Math.ceil for the real plan */
export function sampleSizeTwoProp(p1: number, p2: number, alpha = 0.05, power = 0.8): number {
    const pbar = (p1 + p2) / 2;
    const za = normInv(1 - alpha / 2);
    const zb = normInv(power);
    return (za * Math.sqrt(2 * pbar * (1 - pbar)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2;
}
/** Power of the two-proportion test with n per group (same approximation as R power.prop.test) */
export function powerTwoProp(n: number, p1: number, p2: number, alpha = 0.05): number {
    const pbar = (p1 + p2) / 2;
    const za = normInv(1 - alpha / 2);
    const num = Math.sqrt(n) * Math.abs(p1 - p2) - za * Math.sqrt(2 * pbar * (1 - pbar));
    return normCdf(num / Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)));
}
/** Power of a two-sided two-sample z-test for a standardized effect d (difference / sd) with n per group */
export function powerTwoSample(d: number, n: number, alpha = 0.05): number {
    const za = normInv(1 - alpha / 2);
    const shift = d * Math.sqrt(n / 2);
    return normCdf(shift - za) + normCdf(-shift - za);
}
/** Smallest n per group with power >= target for a two-sample z-test */
export function nForPower(d: number, power = 0.8, alpha = 0.05): number {
    let n = 2;
    while (powerTwoSample(d, n, alpha) < power) n++;
    return n;
}

/** Two-proportion z-test with a pooled standard error. Returns z, the two-sided p-value and the difference b - a */
export function twoPropZ(xa: number, na: number, xb: number, nb: number) {
    const pa = xa / na;
    const pb = xb / nb;
    const pool = (xa + xb) / (na + nb);
    const se = Math.sqrt(pool * (1 - pool) * (1 / na + 1 / nb));
    const z = (pb - pa) / se;
    return { z, p: 2 * (1 - normCdf(Math.abs(z))), diff: pb - pa, pa, pb };
}
/** Wald confidence interval for a proportion */
export function propCi(x: number, n: number, conf = 0.95) {
    const p = x / n;
    const m = normInv(1 - (1 - conf) / 2) * Math.sqrt((p * (1 - p)) / n);
    return { lo: p - m, hi: p + m, p };
}

/** P(at least one false positive) when you run m independent tests at level alpha and nothing is real */
export const familyWiseError = (m: number, alpha = 0.05) => 1 - (1 - alpha) ** m;
export const bonferroni = (m: number, alpha = 0.05) => alpha / m;

// ---------- simulations that power the labs ----------
export type CoverageInterval = { lo: number; hi: number; mean: number; miss: boolean };
/** Draw `reps` samples of size n from a normal population and build a t interval from each one */
export function coverageRun(r: Rng, reps: number, n: number, conf: number, mu = 50, sigma = 10): CoverageInterval[] {
    return Array.from({ length: reps }, () => {
        const xs = Array.from({ length: n }, () => mu + sigma * normal(r));
        const ci = ciMean(xs, conf);
        return { lo: ci.lo, hi: ci.hi, mean: ci.mean, miss: mu < ci.lo || mu > ci.hi };
    });
}

/** `reps` experiments where nothing is going on (both groups the same). After each of `looks` batches the test is run,
 *  and the experiment stops with a "win" the first time |z| > 1.96. Returns the z path of each experiment. */
export function peekingRun(r: Rng, reps: number, looks: number, perLook: number): { paths: number[][]; stoppedEarly: boolean[]; sigAtEnd: boolean[] } {
    const paths: number[][] = [];
    const stoppedEarly: boolean[] = [];
    const sigAtEnd: boolean[] = [];
    const zc = normInv(0.975);
    for (let e = 0; e < reps; e++) {
        let s = 0; // running sum of (a - b) per user pair
        const path: number[] = [];
        let any = false;
        for (let l = 1; l <= looks; l++) {
            for (let i = 0; i < perLook; i++) s += normal(r) - normal(r);
            const n = l * perLook;
            const z = s / n / Math.sqrt(2 / n);
            path.push(z);
            if (Math.abs(z) > zc) any = true;
        }
        paths.push(path);
        stoppedEarly.push(any);
        sigAtEnd.push(Math.abs(path[path.length - 1]) > zc);
    }
    return { paths, stoppedEarly, sigAtEnd };
}

/** `m` Welch tests on pure noise (two groups of n from the same population). Returns the p-values */
export function noiseTests(r: Rng, m: number, n = 30): number[] {
    return Array.from({ length: m }, () => {
        const a = Array.from({ length: n }, () => normal(r));
        const b = Array.from({ length: n }, () => normal(r));
        return welch(a, b).p;
    });
}

export { tCdf };
