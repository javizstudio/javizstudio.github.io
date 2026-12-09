// Queueing maths: M/M/c (Erlang C). Times are in milliseconds, rates in 1/s unless said otherwise.

/** Erlang B blocking probability for c servers and offered load a (in Erlangs). */
export function erlangB(c: number, a: number): number {
    let b = 1;
    for (let k = 1; k <= c; k++) b = (a * b) / (k + a * b);
    return b;
}

/** Erlang C: the probability that an arriving job has to wait. Needs a < c. */
export function erlangC(c: number, a: number): number {
    if (a <= 0) return 0;
    if (a >= c) return 1;
    const b = erlangB(c, a);
    return b / (1 - (a / c) * (1 - b));
}

export type Mmc = {
    c: number;
    /** offered load in Erlangs (busy servers on average) */
    a: number;
    rho: number;
    /** probability a job waits */
    pWait: number;
    /** mean wait in the queue (ms) */
    wqMs: number;
    /** decay rate of the wait tail (1/ms) */
    thetaPerMs: number;
    /** mean time in the system, wait + service (ms) */
    wMs: number;
    /** mean number in the system (Little: L = lambda W) */
    inSystem: number;
};

/** M/M/c with integer c servers, arrival rate lambda (1/s) and mean service time sMs. Requires lambda*s < c. */
export function mmc(lambdaPerSec: number, sMs: number, c: number): Mmc {
    const a = (lambdaPerSec * sMs) / 1000;
    const rho = a / c;
    const pWait = erlangC(c, a);
    const mu = 1000 / sMs; // per server, per second
    const spare = c * mu - lambdaPerSec; // 1/s
    const wqMs = rho >= 1 ? Infinity : (pWait / spare) * 1000;
    return { c, a, rho, pWait, wqMs, thetaPerMs: spare / 1000, wMs: sMs + wqMs, inSystem: a + (lambdaPerSec * wqMs) / 1000 };
}

/** The q-quantile of the wait in an M/M/c queue: P(Wq > t) = C e^(-theta t). Zero when C <= 1 - q. */
export function waitQuantileMs(m: Mmc, q: number): number {
    if (m.pWait <= 1 - q || !isFinite(m.thetaPerMs) || m.thetaPerMs <= 0) return m.thetaPerMs <= 0 ? Infinity : 0;
    return Math.log(m.pWait / (1 - q)) / m.thetaPerMs;
}

/** Quantile of the service time, taken as exponential with mean s (the M/M assumption). */
export const serviceQuantileMs = (sMs: number, q: number) => -sMs * Math.log(1 - q);

/** Probability that a call takes longer than tMs (service and wait treated as independent). Approximate. */
export function pExceed(m: Mmc, sMs: number, tMs: number): number {
    const svc = Math.exp(-tMs / sMs);
    const wait = m.pWait * Math.exp(-m.thetaPerMs * tMs);
    return 1 - (1 - svc) * (1 - Math.min(1, wait));
}
