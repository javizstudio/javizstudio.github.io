// The cosmic calendar and the log-scale timeline: the maths that turns "years ago" into a date or a place on a line.
// No React in here, so it can be tested with `npx tsx`.
//
// Cosmic calendar: squash the 13.8 billion years since the Big Bang into one ordinary year of 365 days.
// The Big Bang is January 1 at midnight. Right now is the stroke of midnight at the end of December 31.
// (The idea comes from Carl Sagan's "The Dragons of Eden", 1977. The numbers here are recomputed with 13.8 billion years.)
import { UNIVERSE_AGE } from "./data";

export const DAYS_IN_YEAR = 365;
export const SECONDS_IN_DAY = 86400;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Day of the cosmic year as a number from 0 (Jan 1, midnight) to 365 (now). */
export const agoToDay = (ago: number): number => DAYS_IN_YEAR * (1 - ago / UNIVERSE_AGE);
export const dayToAgo = (day: number): number => UNIVERSE_AGE * (1 - day / DAYS_IN_YEAR);

/** How many real years one second of the cosmic year stands for. About 438 years. */
export const YEARS_PER_COSMIC_SECOND = UNIVERSE_AGE / (DAYS_IN_YEAR * SECONDS_IN_DAY);

export type DateParts = { monthIndex: number; month: string; day: number; hour: number; minute: number; second: number; now: boolean };

export const dayToParts = (day: number): DateParts => {
    const total = Math.min(DAYS_IN_YEAR * SECONDS_IN_DAY, Math.max(0, Math.floor(day * SECONDS_IN_DAY + 1e-6)));
    const now = total >= DAYS_IN_YEAR * SECONDS_IN_DAY;
    const t = now ? DAYS_IN_YEAR * SECONDS_IN_DAY - 1 : total;
    let d = Math.floor(t / SECONDS_IN_DAY);
    const inDay = t - d * SECONDS_IN_DAY;
    let m = 0;
    while (d >= MONTH_DAYS[m]) {
        d -= MONTH_DAYS[m];
        m++;
    }
    return { monthIndex: m, month: MONTHS[m], day: d + 1, hour: Math.floor(inDay / 3600), minute: Math.floor((inDay % 3600) / 60), second: inDay % 60, now };
};

const two = (n: number) => String(n).padStart(2, "0");
export type Detail = "day" | "minute" | "second";

export const formatDay = (day: number, detail: Detail): string => {
    const p = dayToParts(day);
    if (detail === "day") return `${p.month} ${p.day}`;
    if (detail === "minute") return `${p.month} ${p.day}, ${two(p.hour)}:${two(p.minute)}`;
    return `${p.month} ${p.day}, ${two(p.hour)}:${two(p.minute)}:${two(p.second)}`;
};

export type CalWindow = { id: string; name: string; from: number; to: number; detail: Detail; ticks: number };
const D = (m: number, d: number) => MONTH_DAYS.slice(0, m).reduce((a, b) => a + b, 0) + d - 1;
export const CAL_WINDOWS: CalWindow[] = [
    { id: "year", name: "The whole year", from: 0, to: DAYS_IN_YEAR, detail: "day", ticks: 12 },
    { id: "december", name: "December", from: D(11, 1), to: DAYS_IN_YEAR, detail: "day", ticks: 31 },
    { id: "week", name: "Last week", from: DAYS_IN_YEAR - 7, to: DAYS_IN_YEAR, detail: "minute", ticks: 7 },
    { id: "day", name: "December 31", from: DAYS_IN_YEAR - 1, to: DAYS_IN_YEAR, detail: "minute", ticks: 24 },
    { id: "hour", name: "Last hour", from: DAYS_IN_YEAR - 1 / 24, to: DAYS_IN_YEAR, detail: "second", ticks: 6 },
    { id: "minutes", name: "Last 3 minutes", from: DAYS_IN_YEAR - 3 / 1440, to: DAYS_IN_YEAR, detail: "second", ticks: 6 },
];
export const calWindow = (id: string): CalWindow => {
    const w = CAL_WINDOWS.find((x) => x.id === id);
    if (!w) throw new Error(`no window ${id}`);
    return w;
};

/** 0 at the left end of the window, 1 at the right end. */
export const calPos = (w: CalWindow, day: number) => (day - w.from) / (w.to - w.from);
export const calDayAt = (w: CalWindow, pos: number) => w.from + pos * (w.to - w.from);

// ---------- log scale ----------
// On a log timeline each step to the right is ten times closer to now. Ten, a hundred, a thousand ... years ago
// are all the same distance apart. The left end is the oldest.
export type LogWindow = { id: string; name: string; hi: number; lo: number };
/** hi and lo are log10 of years ago. hi is the older end. */
export const LOG_WINDOWS: LogWindow[] = [
    { id: "all", name: "Everything", hi: 10.2, lo: 3 },
    { id: "life", name: "Since Earth formed", hi: 9.7, lo: 5 },
    { id: "animals", name: "Animals and plants", hi: 9, lo: 6 },
    { id: "dinos", name: "Dinosaurs onward", hi: 8.5, lo: 6 },
    { id: "humans", name: "People", hi: 7, lo: 3 },
    { id: "late", name: "The last 100,000 years", hi: 5, lo: 3 },
];
export const logWindow = (id: string): LogWindow => {
    const w = LOG_WINDOWS.find((x) => x.id === id);
    if (!w) throw new Error(`no log window ${id}`);
    return w;
};
export const logPos = (w: LogWindow, ago: number) => (w.hi - Math.log10(ago)) / (w.hi - w.lo);
export const logAgoAt = (w: LogWindow, pos: number) => Math.pow(10, w.hi - pos * (w.hi - w.lo));

// ---------- words for big numbers ----------
const sig = (n: number, digits: number) => {
    const s = Number(n.toPrecision(digits));
    return String(s);
};

/** "13.8 billion years ago", "66 million years ago", "300,000 years ago" */
export const formatAgo = (ago: number): string => {
    if (ago >= 1e9) return `${sig(ago / 1e9, 3)} billion years ago`;
    if (ago >= 1e6) return `${sig(ago / 1e6, 3)} million years ago`;
    if (ago >= 1e4) return `${Math.round(Number(ago.toPrecision(3))).toLocaleString("en-US")} years ago`;
    if (ago >= 1e3) return `${Math.round(Number(ago.toPrecision(2))).toLocaleString("en-US")} years ago`;
    return `${Math.round(ago)} years ago`;
};

/** Short form for axis ticks: "1 bn", "100 m", "10,000" */
export const tickLabel = (ago: number): string => {
    if (ago >= 1e9) return `${sig(ago / 1e9, 3)} bn`;
    if (ago >= 1e6) return `${sig(ago / 1e6, 3)} m`;
    if (ago >= 1e3) return `${sig(ago / 1e3, 3)}k`;
    return sig(ago, 3);
};

/** A span in millions of years, for rock layers */
export const formatMya = (mya: number): string => (mya >= 1000 ? `${sig(mya / 1000, 4)} bn` : mya >= 10 ? `${sig(mya, 4)} m` : `${sig(mya, 3)} m`) + " years ago";

/** One real step that fits a calendar second, minute or day, for the "what does it mean" lines. */
export const realYearsInCalendar = (days: number): number => (days / DAYS_IN_YEAR) * UNIVERSE_AGE;

// ---------- axis ticks ----------
export type Tick = { pos: number; label: string };

/** Ticks and labels for a calendar window. About 4 to 12 labels, so they fit on a phone. */
export const calTicks = (w: CalWindow): Tick[] => {
    const out: Tick[] = [];
    const add = (day: number, label: string) => {
        const pos = calPos(w, day);
        if (pos >= -1e-9 && pos <= 1 + 1e-9) out.push({ pos: Math.min(1, Math.max(0, pos)), label });
    };
    if (w.id === "year") {
        let start = 0;
        MONTH_DAYS.forEach((len, m) => {
            add(start, MONTHS[m]);
            start += len;
        });
    } else if (w.id === "december") {
        for (const d of [1, 5, 10, 15, 20, 25, 30]) add(D(11, d), String(d));
        add(DAYS_IN_YEAR, "");
    } else if (w.id === "week") {
        for (let i = 0; i <= 7; i++) add(w.from + i, i < 7 ? `Dec ${25 + i}` : "");
    } else if (w.id === "day") {
        for (let h = 0; h <= 24; h += 3) add(w.from + h / 24, h < 24 ? `${two(h)}:00` : "");
    } else if (w.id === "hour") {
        for (let i = 0; i <= 6; i++) add(w.from + i / 144, i < 6 ? `23:${two(i * 10)}` : "");
    } else {
        for (let i = 0; i <= 6; i++) add(w.from + i / 2880, i % 2 === 0 && i < 6 ? `23:${two(57 + i / 2)}` : "");
    }
    return out;
};

/** One tick for each power of ten that fits in a log window. */
export const logTicks = (w: LogWindow): Tick[] => {
    const out: Tick[] = [];
    for (let e = Math.ceil(w.lo - 1e-9); e <= Math.floor(w.hi + 1e-9); e++) out.push({ pos: logPos(w, Math.pow(10, e)), label: tickLabel(Math.pow(10, e)) });
    return out;
};

/** A window of any size on the log line, for zooming and panning. Keeps it inside 10^1.5 and 10^10.3 years. */
export const clampLog = (hi: number, lo: number): LogWindow => {
    const span = Math.min(hi - lo, 8.8);
    let h = hi;
    let l = h - span;
    if (h > 10.3) {
        h = 10.3;
        l = h - span;
    }
    if (l < 1.5) {
        l = 1.5;
        h = l + span;
    }
    return { id: "custom", name: "Custom", hi: h, lo: l };
};
export const zoomLog = (w: LogWindow, factor: number): LogWindow => {
    const c = (w.hi + w.lo) / 2;
    const half = Math.max(0.25, ((w.hi - w.lo) / 2) * factor);
    return clampLog(c + half, c - half);
};
export const panLog = (w: LogWindow, share: number): LogWindow => {
    const d = (w.hi - w.lo) * share;
    return clampLog(w.hi + d, w.lo + d);
};

const n3 = (n: number) => String(Number(n.toPrecision(3)));
/** A fossil span given in million years ago: "66 to 68 million years ago", "3.4 to 3.5 billion years ago" */
export const formatSpanMya = (lo: number, hi: number): string => {
    if (lo >= 1000) return `${n3(lo / 1000)} to ${n3(hi / 1000)} billion years ago`;
    if (lo >= 1) return lo === hi ? `${n3(lo)} million years ago` : `${n3(lo)} to ${n3(hi)} million years ago`;
    return `${Math.round(lo * 1e6).toLocaleString("en-US")} to ${Math.round(hi * 1e6).toLocaleString("en-US")} years ago`;
};
