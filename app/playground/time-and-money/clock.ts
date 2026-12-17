// Time maths for the Time and Money game: clock hand angles, 12 and 24 hour time, elapsed time, the calendar.
// Plain TypeScript with no React, so the tests can run it with tsx.

export const mod = (n: number, m: number) => ((n % m) + m) % m;
export const pad2 = (n: number) => String(n).padStart(2, "0");

// ---------- seeded random numbers ----------
export type Rng = () => number;

/** A small seeded random number generator (the same seed always gives the same questions). */
export const rng = (seed: number): Rng => {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};
/** A whole number from lo to hi, both included. */
export const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
export const pick = <T,>(r: Rng, items: readonly T[]): T => items[Math.floor(r() * items.length)];
export const shuffle = <T,>(r: Rng, items: readonly T[]): T[] => {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
};

// ---------- the clock face ----------
// A "total" is the time on a 12 hour clock face as minutes since 12:00, from 0 to 719.
// 3:30 is 3 * 60 + 30 = 210.

export const toTotal = (h12: number, m: number) => mod(h12, 12) * 60 + m;
/** The hour hand turns 360 degrees in 12 hours, so half a degree per minute. At 3:30 it points halfway between 3 and 4. */
export const hourHandAngle = (total: number) => mod(total, 720) / 2;
/** The minute hand turns 6 degrees per minute. */
export const minuteHandAngle = (total: number) => mod(total, 60) * 6;
/** Hour 1 to 12 and minute 0 to 59 of a total. */
export const splitTotal = (total: number) => {
    const t = mod(total, 720);
    return { h: Math.floor(t / 60) === 0 ? 12 : Math.floor(t / 60), m: t % 60 };
};

/** The angle of a point seen from the centre, in degrees clockwise from 12 o'clock (0 to 360). */
export const angleOf = (dx: number, dy: number) => mod((Math.atan2(dx, -dy) * 180) / Math.PI, 360);

/**
 * Read the time that two hands show. Both angles may be a little off (a child's finger is not exact).
 * The minute hand decides the minute. The hour hand then only has to be near the right hour.
 */
export function readAngles(hourDeg: number, minuteDeg: number) {
    const m = mod(Math.round(minuteDeg / 6), 60);
    const h = mod(Math.round((hourDeg - m * 0.5) / 30), 12);
    return { h: h === 0 ? 12 : h, m };
}

/**
 * Drag the minute hand to an angle. The new minute snaps to `snap` minutes, and the hour moves with it
 * (going past 12 forwards adds an hour, going back takes one away), like a real clock.
 */
export function dragMinute(total: number, angleDeg: number, snap: number) {
    const target = mod(Math.round(angleDeg / 6 / snap) * snap, 60);
    let delta = target - mod(total, 60);
    if (delta > 30) delta -= 60;
    if (delta <= -30) delta += 60;
    return mod(total + delta, 720);
}
/**
 * Drag the hour hand to an angle. The minutes stay the same and only the hour changes, because the hour hand
 * sits a little past the number by the minutes (half a degree per minute). So the hour is the nearest number
 * once that part is taken off.
 */
export function dragHour(total: number, angleDeg: number) {
    const m = mod(total, 60);
    return mod(Math.round((angleDeg - m * 0.5) / 30), 12) * 60 + m;
}

/** Does the clock show the target time? Exactly the same hour and minute. */
export const isClockSet = (total: number, target: number) => mod(total, 720) === mod(target, 720);

// ---------- writing times ----------
export const digital = (h12: number, m: number) => `${h12}:${pad2(m)}`;
export const digitalTotal = (total: number) => {
    const { h, m } = splitTotal(total);
    return digital(h, m);
};
/** 24 hour clock time, like 09:05 or 14:00. */
export const fmt24 = (h24: number, m: number) => `${pad2(h24)}:${pad2(m)}`;
/** 12 hour time with am or pm, like 2:00 pm. */
export function fmt12(h24: number, m: number) {
    const { h, pm } = to12(h24);
    return `${h}:${pad2(m)} ${pm ? "pm" : "am"}`;
}
/** Hour 0 to 23 to a 12 hour hour (1 to 12) and am or pm. Midnight is 12 am, noon is 12 pm. */
export function to12(h24: number) {
    const h = mod(h24, 24);
    return { h: h % 12 === 0 ? 12 : h % 12, pm: h >= 12 };
}
export const to24 = (h12: number, pm: boolean) => (h12 % 12) + (pm ? 12 : 0);

/** The time in words: "3 o'clock", "half past 3", "quarter to 4", "10 past 2", "25 to 7", "17 minutes past 3". */
export function timeWords(h12: number, m: number, anyMinute = false) {
    const next = h12 === 12 ? 1 : h12 + 1;
    if (m === 0) return `${h12} o'clock`;
    if (m === 30) return `half past ${h12}`;
    if (m === 15) return `quarter past ${h12}`;
    if (m === 45) return `quarter to ${next}`;
    if (anyMinute || m % 5 !== 0) return m < 30 ? `${m} minutes past ${h12}` : `${60 - m} minutes to ${next}`;
    return m < 30 ? `${m} past ${h12}` : `${60 - m} to ${next}`;
}

// ---------- typing a time on the keypad ----------
/** Digits typed so far, shown as a time: "3", "34" and "345" show as "3", "34" and "3:45". */
export function typedTimeText(digits: string) {
    if (digits.length <= 2) return digits;
    return `${digits.slice(0, -2)}:${digits.slice(-2)}`;
}
/** Turn typed digits like "345" or "1730" into a time. Returns null when it is not a real time. */
export function parseTyped(digits: string, mode: "12" | "24") {
    if (!/^\d{3,4}$/.test(digits)) return null;
    const h = Number(digits.slice(0, -2));
    const m = Number(digits.slice(-2));
    if (m > 59) return null;
    if (mode === "12" ? h < 1 || h > 12 : h > 23) return null;
    return { h, m };
}

// ---------- elapsed time ----------
export const MINUTES_PER_DAY = 1440;
/** Minutes since midnight after adding some minutes (it wraps past midnight). */
export const addMinutes = (minuteOfDay: number, d: number) => mod(minuteOfDay + d, MINUTES_PER_DAY);
/** How many minutes pass from a to b (both minutes since midnight). If b is earlier, it is the next day. */
export const minutesBetween = (a: number, b: number) => mod(b - a, MINUTES_PER_DAY);
export function durationText(d: number) {
    const h = Math.floor(d / 60);
    const m = d % 60;
    const parts: string[] = [];
    if (h) parts.push(`${h} hour${h === 1 ? "" : "s"}`);
    if (m) parts.push(`${m} minute${m === 1 ? "" : "s"}`);
    return parts.join(" ") || "0 minutes";
}

// ---------- the calendar ----------
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

/** Leap years: every 4th year, except every 100th year, except every 400th year (2000 was a leap year, 1900 and 2100 are not). */
export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Days in a month. `month` is 0 for January up to 11 for December. */
export function daysInMonth(y: number, month: number) {
    if (month === 1) return isLeap(y) ? 29 : 28;
    return [3, 5, 8, 10].includes(month) ? 30 : 31;
}
/** Day of the week for a date (0 is Sunday). Sakamoto's method, so it does not depend on the Date object. */
export function weekdayOf(y: number, month: number, day: number) {
    const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
    const yy = month < 2 ? y - 1 : y;
    return mod(yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) + t[month] + day, 7);
}
/** The month as rows of 7 days, Monday first. Empty places are null. */
export function monthGrid(y: number, month: number) {
    const lead = mod(weekdayOf(y, month, 1) - 1, 7);
    const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysInMonth(y, month) }, (_, i) => i + 1)];
    while (cells.length % 7) cells.push(null);
    const rows: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows;
}
/** The date numbers of one weekday in a month (for example all the Fridays). */
export const datesOfWeekday = (y: number, month: number, weekday: number) =>
    Array.from({ length: daysInMonth(y, month) }, (_, i) => i + 1).filter((d) => weekdayOf(y, month, d) === weekday);
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10 < 4 ? n % 10 : 0]}`;
