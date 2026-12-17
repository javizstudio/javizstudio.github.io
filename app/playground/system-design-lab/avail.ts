// Availability maths: series, parallel, and the "nines" table.

export const SECONDS_PER_YEAR = 365 * 24 * 3600;

/** Components in series: all must work, so availabilities multiply. */
export const series = (...a: number[]) => a.reduce((p, x) => p * x, 1);
/** Redundant components in parallel: the system is down only if all are down. */
export const parallel = (...a: number[]) => 1 - a.reduce((p, x) => p * (1 - x), 1);
export const downtimeSecondsPerYear = (a: number) => (1 - a) * SECONDS_PER_YEAR;

export function fmtDowntime(sec: number): string {
    if (sec >= 86400) return `${(sec / 86400).toFixed(2)} days`;
    if (sec >= 3600) return `${(sec / 3600).toFixed(2)} hours`;
    if (sec >= 60) return `${(sec / 60).toFixed(2)} minutes`;
    return `${sec.toFixed(1)} seconds`;
}

export const NINES = [0.99, 0.999, 0.9995, 0.9999, 0.99999].map((a) => ({
    label: `${(a * 100).toFixed(a >= 0.9999 ? (a >= 0.99999 ? 3 : 2) : a === 0.9995 ? 2 : 1)}%`,
    availability: a,
    perYear: downtimeSecondsPerYear(a),
    perMonth: downtimeSecondsPerYear(a) / 12,
}));
