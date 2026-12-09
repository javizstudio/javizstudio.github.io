// Question generators for the time levels. Each one takes a seeded random function, the question number and a
// difficulty (1 to 3) and returns a question that can always be solved.
import { DAYS, MONTHS, addMinutes, daysInMonth, datesOfWeekday, digital, durationText, fmt12, fmt24, int, isLeap, minutesBetween, ordinal, pick, shuffle, timeWords, to12, toTotal, weekdayOf, type Rng } from "./clock";
import type { Answer, Choice, Question } from "./model";

export type Draft = Omit<Question, "id" | "level" | "currency">;
export type Gen = (r: Rng, i: number, d: 1 | 2 | 3) => Draft;

/** Three different choices in a random order: the right one and two others taken from `pool`. */
export function threeChoices(r: Rng, correct: string, pool: string[], count = 3): { choices: Choice[]; correct: number } {
    const others = shuffle(r, [...new Set(pool)].filter((p) => p !== correct)).slice(0, count - 1);
    const all = shuffle(r, [correct, ...others]);
    return { choices: all.map((text) => ({ text })), correct: all.indexOf(correct) };
}
const choice = (r: Rng, correct: string, pool: string[], count = 3): Answer => ({ k: "choice", ...threeChoices(r, correct, pool, count) });

// ---------- reading and setting the clock ----------
type ClockSpec = { minute: (r: Rng) => number; minuteSnap: number; any?: boolean; name: string };
const CLOCKS: Record<string, ClockSpec> = {
    oclock: { name: "o'clock", minute: () => 0, minuteSnap: 5 },
    half: { name: "half past", minute: () => 30, minuteSnap: 5 },
    quarter: { name: "quarter", minute: (r) => pick(r, [15, 45]), minuteSnap: 5 },
    five: { name: "five minutes", minute: (r) => int(r, 0, 11) * 5, minuteSnap: 5 },
    any: { name: "any minute", minute: (r) => int(r, 0, 59), minuteSnap: 1, any: true },
};

/** Wrong readings a child could make: hands swapped, the wrong hour, a few minutes out. */
function wrongTimes(h: number, m: number, any: boolean) {
    const out: [number, number][] = [];
    if (m % 5 === 0) out.push([m / 5 === 0 ? 12 : m / 5, (h % 12) * 5]);
    out.push([h === 12 ? 1 : h + 1, m], [h === 1 ? 12 : h - 1, m], [h, (m + 30) % 60], [h, (m + 15) % 60], [h, (m + 45) % 60]);
    if (any) out.push([h, (m + 1) % 60], [h, (m + 59) % 60], [h, (m + 10) % 60]);
    return out.map(([hh, mm]) => digital(hh, mm));
}

export const clockGen =
    (id: keyof typeof CLOCKS): Gen =>
    (r, i, d) => {
        const spec = CLOCKS[id];
        const h = int(r, 1, 12);
        const m = spec.minute(r);
        const target = toTotal(h, m);
        const words = timeWords(h, m, spec.any);
        const mark = m === 0 ? 12 : Math.floor(m / 5);
        if (i % 2 === 0) {
            const answer: Answer = d === 1 ? choice(r, digital(h, m), wrongTimes(h, m, !!spec.any)) : { k: "time", h, m, mode: "12" };
            return {
                prompt: d === 1 ? "What time does the clock show?" : "What time does the clock show? Type it.",
                scene: { t: "clock", total: target },
                answer,
                explain: `The short hand points to ${h} and the long hand to ${mark}${m % 5 ? " plus a little" : ""}. It is ${words}, or ${digital(h, m)}.`,
            };
        }
        let start = target;
        while (start === target) start = toTotal(int(r, 1, 12), int(r, 0, 11) * 5);
        return {
            prompt: `Drag the hands to show ${words}. That is ${digital(h, m)}.`,
            scene: { t: "clock", total: start },
            answer: { k: "clock", target, start, minuteSnap: spec.minuteSnap },
            explain: `For ${words}, point the long hand at ${mark}${m % 5 ? " and a bit" : ""}. The short hand ${m === 0 ? `points at ${h}` : `is just past ${h}${m >= 30 ? " and nearer " + (h === 12 ? 1 : h + 1) : ""}`}.`,
        };
    };

// ---------- am, pm and the 24 hour clock ----------
const EVENTS: [string, number, number][] = [
    ["You wake up", 7, 0],
    ["You eat breakfast", 7, 30],
    ["School starts", 8, 30],
    ["You eat lunch", 12, 30],
    ["School finishes", 15, 15],
    ["You eat dinner", 18, 30],
    ["You go to bed", 20, 0],
    ["The sun comes up", 6, 10],
    ["Football practice starts", 16, 0],
    ["You are fast asleep", 2, 0],
    ["The stars come out", 21, 30],
    ["You have a mid-morning snack", 10, 30],
];

export const ampmGen: Gen = (r, i) => {
    const kind = (i + int(r, 0, 3)) % 4;
    if (kind === 0) {
        const [what, h24, m] = pick(r, EVENTS);
        const { h, pm } = to12(h24);
        return {
            prompt: `${what} at ${digital(h, m)}. Is that am or pm?`,
            scene: { t: "big", text: digital(h, m) },
            answer: { k: "choice", choices: [{ text: "am" }, { text: "pm" }], correct: pm ? 1 : 0 },
            explain: `am is from midnight to noon (the morning). pm is from noon to midnight. ${what.toLowerCase()} is in the ${pm ? (h24 >= 18 ? "evening or night" : "afternoon") : "morning"}, so it is ${pm ? "pm" : "am"}.`,
        };
    }
    if (kind === 1) {
        const a = int(r, 0, 1439);
        let b = a;
        while (b === a || Math.abs(a - b) < 60) b = int(r, 0, 1439);
        const ta = fmt12(Math.floor(a / 60), a % 60);
        const tb = fmt12(Math.floor(b / 60), b % 60);
        return {
            prompt: "Which time is later in the day?",
            answer: { k: "choice", choices: [{ text: ta }, { text: tb }], correct: a > b ? 0 : 1 },
            explain: `Morning (am) comes before afternoon (pm). Later in the day is ${a > b ? ta : tb}.`,
        };
    }
    if (kind === 2) {
        let start = 0;
        let end = 0;
        do {
            end = 12 * 60 + int(r, 1, 5) * 60 + pick(r, [0, 30]);
            start = end - (pick(r, [3, 4, 5]) * 60 + pick(r, [0, 30]));
        } while (start >= 12 * 60 || start < 6 * 60);
        const dur = end - start;
        const a = fmt12(Math.floor(start / 60), start % 60);
        const b = fmt12(Math.floor(end / 60), end % 60);
        const text = durationText(dur);
        return {
            prompt: `A trip starts at ${a} and ends at ${b}. How long is it?`,
            answer: choice(r, text, [durationText(dur + 60), durationText(Math.max(30, dur - 60)), durationText(dur + 30), durationText(Math.max(30, dur - 30))]),
            explain: `From ${a} to 12:00 pm, then on to ${b}. That is ${text}.`,
        };
    }
    const noon = pick(r, ["noon", "midnight"]);
    return {
        prompt: `Is ${noon === "noon" ? "12 o'clock at noon (the middle of the day)" : "12 o'clock at midnight (the middle of the night)"} 12 am or 12 pm?`,
        answer: { k: "choice", choices: [{ text: "12 am" }, { text: "12 pm" }], correct: noon === "noon" ? 1 : 0 },
        explain: `Noon is 12 pm, because the morning is over. Midnight is 12 am, because a new day has begun.`,
    };
};

export const h24Gen: Gen = (r, i, d) => {
    const kind = (i + int(r, 0, 3)) % 4;
    const h24 = d === 1 ? int(r, 13, 21) : int(r, 0, 23);
    const m = d === 1 ? pick(r, [0, 30]) : pick(r, [0, 15, 30, 45, 5, 20, 40]);
    const t12 = fmt12(h24, m);
    if (kind === 0) {
        const others = [fmt12((h24 + 12) % 24, m), fmt12((h24 + 1) % 24, m), fmt12((h24 + 23) % 24, m), fmt12(h24, (m + 30) % 60), fmt12((h24 + 2) % 24, m)];
        return {
            prompt: `${fmt24(h24, m)} on a 24-hour clock is the same as…`,
            scene: { t: "big", text: fmt24(h24, m) },
            answer: choice(r, t12, others),
            explain: h24 >= 13 ? `After 12 o'clock, take away 12. ${h24} − 12 = ${h24 - 12}. So ${fmt24(h24, m)} is ${t12}.` : `${fmt24(h24, m)} is ${t12}.`,
        };
    }
    if (kind === 1) {
        return {
            prompt: `Write ${t12} as a 24-hour time. Type the four digits.`,
            scene: { t: "big", text: t12 },
            answer: { k: "time", h: h24, m, mode: "24" },
            explain: to12(h24).pm && to12(h24).h !== 12 ? `For pm times, add 12 to the hour. ${to12(h24).h} + 12 = ${h24}. So ${t12} is ${fmt24(h24, m)}.` : `${t12} is ${fmt24(h24, m)}.`,
        };
    }
    if (kind === 2) {
        return {
            prompt: `Is ${fmt24(h24, m)} in the morning (am) or in the afternoon or evening (pm)?`,
            scene: { t: "big", text: fmt24(h24, m) },
            answer: { k: "choice", choices: [{ text: "am" }, { text: "pm" }], correct: h24 >= 12 ? 1 : 0 },
            explain: `24-hour times from 12:00 up to 23:59 are pm. Times from 00:00 to 11:59 are am.`,
        };
    }
    const train = fmt24(h24, m);
    return {
        prompt: `The train leaves at ${train}. What time is that on a normal clock?`,
        scene: { t: "big", text: train },
        answer: choice(r, t12, [fmt12((h24 + 12) % 24, m), fmt12((h24 + 1) % 24, m), fmt12(h24, (m + 15) % 60), fmt12((h24 + 11) % 24, m)]),
        explain: `${train} is ${t12}.`,
    };
};

// ---------- elapsed time ----------
const STORIES = ["The film", "The football match", "The birthday party", "The swimming lesson", "The bus ride", "The piano lesson", "The school trip", "The picnic"];

export const elapsedGen =
    (hard: boolean): Gen =>
    (r, i, d) => {
        const story = pick(r, STORIES);
        const start = int(r, 7, 17) * 60 + (hard ? int(r, 0, 11) * 5 : pick(r, d === 1 ? [0, 30] : [0, 15, 30, 45]));
        const dur = hard ? int(r, 2, 40) * 5 + (r() < 0.4 ? 60 : 0) : pick(r, d === 1 ? [30, 60, 90, 120] : [30, 45, 60, 75, 90, 120, 150]);
        const end = addMinutes(start, dur);
        const sT = fmt12(Math.floor(start / 60), start % 60);
        const eT = fmt12(Math.floor(end / 60), end % 60);
        const kind = i % 3;
        const mins = (x: number) => ({ h: to12(Math.floor(x / 60)).h, m: x % 60 });
        const off = (x: number, ds: number[]) => ds.map((dd) => fmt12(Math.floor(addMinutes(x, dd) / 60), addMinutes(x, dd) % 60));
        if (kind === 0) {
            const e = mins(end);
            return {
                prompt: `${story} starts at ${sT} and lasts ${durationText(dur)}. When does it end?`,
                scene: { t: "timeline", start, dur, show: "end" },
                answer: d === 1 ? choice(r, eT, off(end, [30, -30, 60, -60, 15, -15, 120])) : { k: "time", h: e.h, m: e.m, mode: "12" },
                explain: `Start at ${sT}. Add ${durationText(dur)}. It ends at ${eT}.`,
            };
        }
        if (kind === 1) {
            const opts = [dur + 30, Math.max(15, dur - 30), dur + 60, Math.max(15, dur - 60), dur + 15, Math.max(15, dur - 15)].map(durationText);
            return {
                prompt: `${story} starts at ${sT} and ends at ${eT}. How long does it last?`,
                scene: { t: "timeline", start, dur, end, show: "dur" },
                answer: choice(r, durationText(dur), opts),
                explain: `Count on from ${sT} to ${eT}. That is ${durationText(minutesBetween(start, end))}.`,
            };
        }
        const s = mins(start);
        return {
            prompt: `${story} ends at ${eT} and lasts ${durationText(dur)}. When did it start?`,
            scene: { t: "timeline", start, dur, end, show: "start" },
            answer: d === 1 ? choice(r, sT, off(start, [30, -30, 60, -60, 15, -15, 120])) : { k: "time", h: s.h, m: s.m, mode: "12" },
            explain: `Go back ${durationText(dur)} from ${eT}. It started at ${sT}.`,
        };
    };

// ---------- days, months and the calendar ----------
export const weekGen: Gen = (r, i) => {
    const kind = (i + int(r, 0, 5)) % 6;
    const di = int(r, 0, 6);
    const mi = int(r, 0, 11);
    if (kind === 0)
        return { prompt: `Which day comes after ${DAYS[di]}?`, answer: choice(r, DAYS[(di + 1) % 7], [...DAYS]), explain: `The days go ${DAYS[di]}, then ${DAYS[(di + 1) % 7]}.` };
    if (kind === 1)
        return { prompt: `Which day comes before ${DAYS[di]}?`, answer: choice(r, DAYS[(di + 6) % 7], [...DAYS]), explain: `${DAYS[(di + 6) % 7]} comes just before ${DAYS[di]}.` };
    if (kind === 2) {
        const n = int(r, 2, 5);
        return { prompt: `What day is it ${n} days after ${DAYS[di]}?`, answer: choice(r, DAYS[(di + n) % 7], [...DAYS]), explain: `Count on ${n} days from ${DAYS[di]}. You land on ${DAYS[(di + n) % 7]}.` };
    }
    if (kind === 3)
        return { prompt: `Which month comes after ${MONTHS[mi]}?`, answer: choice(r, MONTHS[(mi + 1) % 12], [...MONTHS]), explain: `After ${MONTHS[mi]} comes ${MONTHS[(mi + 1) % 12]}.` };
    if (kind === 4)
        return { prompt: `Which month is the ${ordinal(mi + 1)} month of the year?`, answer: choice(r, MONTHS[mi], [...MONTHS]), explain: `Count: ${MONTHS.slice(0, mi + 1).join(", ")}. The ${ordinal(mi + 1)} month is ${MONTHS[mi]}.` };
    const weeks = r() < 0.5;
    return weeks
        ? { prompt: "How many days are in one week?", answer: choice(r, "7", ["5", "6", "8", "10"]), explain: "Monday, Tuesday, Wednesday, Thursday, Friday, Saturday and Sunday. That is 7 days." }
        : { prompt: "How many months are in one year?", answer: choice(r, "12", ["10", "11", "13", "7"]), explain: "January to December. That is 12 months." };
};

export const monthDaysGen: Gen = (r, i) => {
    const kind = (i + int(r, 0, 4)) % 5;
    const year = int(r, 2000, 2040);
    if (kind === 0) {
        const mi = pick(r, [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
        const n = daysInMonth(year, mi);
        return {
            prompt: `How many days are in ${MONTHS[mi]}?`,
            scene: { t: "calendar", year, month: mi },
            answer: choice(r, String(n), ["28", "29", "30", "31"]),
            explain: `${MONTHS[mi]} has ${n} days. A rhyme helps: thirty days has September, April, June and November. All the rest have 31, except February.`,
        };
    }
    if (kind === 1) {
        const leap = isLeap(year);
        return {
            prompt: `Is ${year} a leap year?`,
            scene: { t: "big", text: String(year) },
            answer: { k: "choice", choices: [{ text: "Yes" }, { text: "No" }], correct: leap ? 0 : 1 },
            explain: leap ? `${year} is a leap year. February has 29 days. Leap years come every 4 years.` : `${year} is not a leap year. Leap years come every 4 years, like ${year + ((4 - (year % 4)) % 4)}.`,
        };
    }
    if (kind === 2) {
        const n = daysInMonth(year, 1);
        return {
            prompt: `How many days are in February ${year}?`,
            scene: { t: "calendar", year, month: 1 },
            answer: choice(r, String(n), ["28", "29", "30"]),
            explain: `${year} ${isLeap(year) ? "is" : "is not"} a leap year, so February has ${n} days.`,
        };
    }
    if (kind === 3)
        return { prompt: "Which month is the shortest?", answer: choice(r, "February", ["April", "June", "March", "November", "September"]), explain: "February has only 28 days (29 in a leap year). All other months have 30 or 31." };
    const target = pick(r, [30, 31]);
    const pool = MONTHS.map((m, k) => ({ m, n: daysInMonth(year, k) }));
    const right = pick(r, pool.filter((p) => p.n === target));
    const wrong = shuffle(r, pool.filter((p) => p.n !== target)).slice(0, 2);
    const all = shuffle(r, [right, ...wrong]);
    return {
        prompt: `Which of these months has ${target} days?`,
        answer: { k: "choice", choices: all.map((p) => ({ text: p.m })), correct: all.indexOf(right) },
        explain: `${right.m} has ${target} days.`,
    };
};

export const calendarGen: Gen = (r, i) => {
    const kind = i % 3;
    const year = int(r, 2020, 2032);
    const month = int(r, 0, 11);
    const dim = daysInMonth(year, month);
    const where = `${MONTHS[month]} ${year}`;
    if (kind === 0) {
        const wd = int(r, 0, 6);
        const dates = datesOfWeekday(year, month, wd);
        const k = int(r, 1, Math.min(3, dates.length));
        return {
            prompt: `${where}: tap the ${ordinal(k)} ${DAYS[wd]}.`,
            scene: { t: "calendar", year, month, pick: true },
            answer: { k: "date", correct: dates[k - 1] },
            explain: `Find the ${DAYS[wd]} column and count down to the ${ordinal(k)} one. It is the ${ordinal(dates[k - 1])}.`,
        };
    }
    if (kind === 1) {
        const day = int(r, 2, dim);
        const wd = weekdayOf(year, month, day);
        return {
            prompt: `What day of the week is the ${ordinal(day)} of ${where}?`,
            scene: { t: "calendar", year, month },
            answer: choice(r, DAYS[wd], [...DAYS]),
            explain: `Find ${day} on the calendar and look at the top of its column. It is ${DAYS[wd]}.`,
        };
    }
    const wd = int(r, 0, 6);
    const n = datesOfWeekday(year, month, wd).length;
    return {
        prompt: `How many ${DAYS[wd]}s are there in ${where}? Type the number.`,
        scene: { t: "calendar", year, month },
        answer: { k: "count", value: n },
        explain: `Count the ${DAYS[wd]}s down their column: ${datesOfWeekday(year, month, wd).join(", ")}. That is ${n}.`,
    };
};

// ---------- plan a day ----------
type Plan = { title: string; steps: [string, number][] };
export const PLANS: Plan[] = [
    {
        title: "Mia's school day",
        steps: [["Wake up", 6 * 60 + 45], ["Eat breakfast", 7 * 60 + 15], ["Walk to school", 7 * 60 + 45], ["Maths lesson", 9 * 60], ["Lunch break", 12 * 60 + 15], ["Football after school", 15 * 60 + 30], ["Eat dinner", 18 * 60 + 30], ["Go to bed", 20 * 60 + 30]],
    },
    {
        title: "A Saturday at home",
        steps: [["Sleep in", 8 * 60], ["Make pancakes", 8 * 60 + 30], ["Go swimming", 10 * 60], ["Picnic lunch", 12 * 60 + 30], ["Visit grandma", 14 * 60 + 30], ["Cook dinner", 17 * 60 + 45], ["Movie night", 19 * 60], ["Brush teeth", 20 * 60 + 15]],
    },
    {
        title: "Birthday party",
        steps: [["Blow up balloons", 11 * 60 + 30], ["Guests arrive", 13 * 60], ["Play party games", 13 * 60 + 30], ["Eat the cake", 15 * 60], ["Open presents", 15 * 60 + 40], ["Guests go home", 17 * 60], ["Tidy up", 17 * 60 + 30], ["Bath time", 19 * 60]],
    },
    {
        title: "A trip to the zoo",
        steps: [["Get on the bus", 8 * 60 + 30], ["See the elephants", 9 * 60 + 45], ["Feed the goats", 11 * 60], ["Eat lunch", 12 * 60 + 30], ["Watch the penguins", 13 * 60 + 45], ["Visit the gift shop", 15 * 60], ["Bus home", 15 * 60 + 45], ["Tell mum about it", 17 * 60 + 15]],
    },
];

export const planGen =
    (withTimes: boolean): Gen =>
    (r, i, d) => {
        const plan = PLANS[(i + int(r, 0, PLANS.length - 1)) % PLANS.length];
        const start = int(r, 0, plan.steps.length - 5);
        const chosen = plan.steps.slice(start, start + 5);
        const items = chosen.map(([label, at], k) => ({
            id: `s${k}`,
            label,
            time: withTimes ? (d === 3 ? fmt24(Math.floor(at / 60), at % 60) : fmt12(Math.floor(at / 60), at % 60)) : undefined,
        }));
        const correct = items.map((x) => x.id);
        let shown = shuffle(r, items);
        let tries = 0;
        while (shown.every((x, k) => x.id === correct[k]) && tries++ < 20) shown = shuffle(r, items);
        if (shown.every((x, k) => x.id === correct[k])) shown = [...items].reverse();
        return {
            prompt: withTimes ? `${plan.title}: tap the jobs in time order, earliest first.` : `${plan.title}: tap the jobs in the order they happen.`,
            answer: { k: "order", items: shown, correct },
            explain: `In order: ${items.map((x) => x.label + (x.time ? ` (${x.time})` : "")).join(", then ")}.`,
        };
    };

export const timeGens: Record<string, Gen> = {
    oclock: clockGen("oclock"),
    half: clockGen("half"),
    quarter: clockGen("quarter"),
    five: clockGen("five"),
    any: clockGen("any"),
    ampm: ampmGen,
    h24: h24Gen,
    elapsed1: elapsedGen(false),
    elapsed2: elapsedGen(true),
    week: weekGen,
    monthdays: monthDaysGen,
    calendar: calendarGen,
    plan1: planGen(false),
    plan2: planGen(true),
};
