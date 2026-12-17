// Stats Lab: the special functions behind the tests (no React here).
// Normal, Student t, chi-square, binomial and Poisson, built from the log-gamma function and the
// regularized incomplete gamma and beta functions (series and continued fractions, as in Numerical Recipes).
//
// Checked against:
//  - NIST/SEMATECH e-Handbook of Statistical Methods, tables: normal CDF https://www.itl.nist.gov/div898/handbook/eda/section3/eda3671.htm,
//    Student t critical values https://www.itl.nist.gov/div898/handbook/eda/section3/eda3672.htm (t(0.975, 10) = 2.228),
//    chi-square critical values https://www.itl.nist.gov/div898/handbook/eda/section3/eda3674.htm (chi2(0.95, 1) = 3.841)
//  - Normal table values: Phi(1.96) = 0.9750, z(0.975) = 1.95996 (any standard normal table)

const EPS = 1e-15;
const TINY = 1e-300;

/** ln(Gamma(x)) for x > 0 (Lanczos approximation, g = 7) */
export function lgamma(x: number): number {
    const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1;
    let a = c[0];
    const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularized lower incomplete gamma P(a, x) */
export function gammaP(a: number, x: number): number {
    if (x <= 0) return 0;
    if (x < a + 1) {
        let ap = a;
        let sum = 1 / a;
        let del = sum;
        for (let n = 0; n < 1000; n++) {
            ap += 1;
            del *= x / ap;
            sum += del;
            if (Math.abs(del) < Math.abs(sum) * EPS) break;
        }
        return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
    }
    return 1 - gammaQcf(a, x);
}
/** Regularized upper incomplete gamma Q(a, x) = 1 - P(a, x) */
export function gammaQ(a: number, x: number): number {
    if (x <= 0) return 1;
    return x < a + 1 ? 1 - gammaP(a, x) : gammaQcf(a, x);
}
function gammaQcf(a: number, x: number): number {
    let b = x + 1 - a;
    let c = 1 / TINY;
    let d = 1 / b;
    let h = d;
    for (let i = 1; i < 1000; i++) {
        const an = -i * (i - a);
        b += 2;
        d = an * d + b;
        if (Math.abs(d) < TINY) d = TINY;
        c = b + an / c;
        if (Math.abs(c) < TINY) c = TINY;
        d = 1 / d;
        const del = d * c;
        h *= del;
        if (Math.abs(del - 1) < EPS) break;
    }
    return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

/** Regularized incomplete beta I_x(a, b) */
export function betaI(x: number, a: number, b: number): number {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const front = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) return (front * betaCf(x, a, b)) / a;
    return 1 - (front * betaCf(1 - x, b, a)) / b;
}
function betaCf(x: number, a: number, b: number): number {
    const qab = a + b;
    const qap = a + 1;
    const qam = a - 1;
    let c = 1;
    let d = 1 - (qab * x) / qap;
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 1000; m++) {
        const m2 = 2 * m;
        let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
        d = 1 + aa * d;
        if (Math.abs(d) < TINY) d = TINY;
        c = 1 + aa / c;
        if (Math.abs(c) < TINY) c = TINY;
        d = 1 / d;
        h *= d * c;
        aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
        d = 1 + aa * d;
        if (Math.abs(d) < TINY) d = TINY;
        c = 1 + aa / c;
        if (Math.abs(c) < TINY) c = TINY;
        d = 1 / d;
        const del = d * c;
        h *= del;
        if (Math.abs(del - 1) < EPS) break;
    }
    return h;
}

// ---------- normal ----------
export const normPdf = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
/** P(Z <= z) for a standard normal Z (accurate to about 1e-14) */
export function normCdf(z: number): number {
    const tail = 0.5 * gammaQ(0.5, (z * z) / 2); // P(Z > |z|)
    return z >= 0 ? 1 - tail : tail;
}
/** The z with P(Z <= z) = p (Acklam's rational approximation, then one Halley step) */
export function normInv(p: number): number {
    if (!(p > 0 && p < 1)) return p <= 0 ? -Infinity : Infinity;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    let x: number;
    if (p < 0.02425) {
        const q = Math.sqrt(-2 * Math.log(p));
        x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p > 1 - 0.02425) {
        const q = Math.sqrt(-2 * Math.log(1 - p));
        x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else {
        const q = p - 0.5;
        const r = q * q;
        x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    }
    const e = normCdf(x) - p;
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
    return x - u / (1 + (x * u) / 2);
}

// ---------- Student t ----------
export const tPdf = (t: number, df: number) => Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) / Math.sqrt(df * Math.PI) / (1 + (t * t) / df) ** ((df + 1) / 2);
/** P(T <= t) for Student's t with df degrees of freedom (df can be a fraction, as in Welch's test) */
export function tCdf(t: number, df: number): number {
    const ib = betaI(df / (df + t * t), df / 2, 0.5); // P(|T| > |t|)
    return t > 0 ? 1 - ib / 2 : ib / 2;
}
/** The t with P(T <= t) = p */
export function tInv(p: number, df: number): number {
    if (!(p > 0 && p < 1)) return p <= 0 ? -Infinity : Infinity;
    if (p === 0.5) return 0;
    if (p < 0.5) return -tInv(1 - p, df);
    let lo = 0;
    let hi = 1;
    while (tCdf(hi, df) < p) hi *= 2;
    for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2;
        if (tCdf(mid, df) < p) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}
/** Two-sided p-value for a t statistic */
export const tTwoSidedP = (t: number, df: number) => betaI(df / (df + t * t), df / 2, 0.5);

// ---------- chi-square ----------
export const chi2Cdf = (x: number, df: number) => gammaP(df / 2, x / 2);
/** The upper-tail p-value P(X >= x) */
export const chi2Sf = (x: number, df: number) => gammaQ(df / 2, x / 2);
export function chi2Inv(p: number, df: number): number {
    let lo = 0;
    let hi = Math.max(1, df);
    while (chi2Cdf(hi, df) < p) hi *= 2;
    for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2;
        if (chi2Cdf(mid, df) < p) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}

// ---------- counts ----------
export const lchoose = (n: number, k: number) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
/** P(X = k) for X ~ Binomial(n, p) */
export function binomPmf(k: number, n: number, p: number): number {
    if (k < 0 || k > n || !Number.isInteger(k)) return 0;
    if (p === 0) return k === 0 ? 1 : 0;
    if (p === 1) return k === n ? 1 : 0;
    return Math.exp(lchoose(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
}
/** P(X <= k) for X ~ Binomial(n, p) */
export function binomCdf(k: number, n: number, p: number): number {
    let s = 0;
    for (let i = 0; i <= Math.min(Math.floor(k), n); i++) s += binomPmf(i, n, p);
    return Math.min(1, s);
}
/** P(X = k) for X ~ Poisson(lambda) */
export function poissonPmf(k: number, lambda: number): number {
    if (k < 0 || !Number.isInteger(k)) return 0;
    if (lambda === 0) return k === 0 ? 1 : 0;
    return Math.exp(-lambda + k * Math.log(lambda) - lgamma(k + 1));
}
/** P(X <= k) for X ~ Poisson(lambda) */
export function poissonCdf(k: number, lambda: number): number {
    let s = 0;
    for (let i = 0; i <= Math.floor(k); i++) s += poissonPmf(i, lambda);
    return Math.min(1, s);
}
