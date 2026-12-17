// Timer helpers for practice mode: time text, WCA-style average of 5, best time.
export const INSPECTION_SECONDS = 15;

/** 12345 -> "12.34", 61234 -> "1:01.23". Times are in milliseconds and are cut (not rounded) to hundredths like on a stackmat. */
export function formatTime(ms: number): string {
    const hundredths = Math.floor(Math.max(0, ms) / 10);
    const s = Math.floor(hundredths / 100);
    const h = hundredths % 100;
    const mins = Math.floor(s / 60);
    const sec = s % 60;
    const frac = String(h).padStart(2, "0");
    return mins > 0 ? `${mins}:${String(sec).padStart(2, "0")}.${frac}` : `${sec}.${frac}`;
}

/** Average of 5 as in official rounds: drop the best and the worst, take the mean of the other three. null when fewer than 5 times. */
export function averageOf5(times: readonly number[]): number | null {
    if (times.length < 5) return null;
    const last5 = times.slice(-5);
    const sorted = [...last5].sort((a, b) => a - b);
    const mid = sorted.slice(1, 4);
    return (mid[0] + mid[1] + mid[2]) / 3;
}
export const bestTime = (times: readonly number[]): number | null => (times.length ? Math.min(...times) : null);
export const meanTime = (times: readonly number[]): number | null => (times.length ? times.reduce((a, b) => a + b, 0) / times.length : null);
