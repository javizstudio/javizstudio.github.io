// Checks Time and Money against independent truth: clock angles, 12 and 24 hour time, elapsed time and the calendar
// against JS Date, the fewest coins against brute force, change, formatting, and every level of every currency.
// Run with: npm run test:timemoney
import { DAYS, MONTHS, addMinutes, angleOf, daysInMonth, dragHour, dragMinute, durationText, fmt12, fmt24, hourHandAngle, isLeap, minuteHandAngle, minutesBetween, monthGrid, parseTyped, readAngles, rng, splitTotal, timeWords, to12, to24, toTotal, typedTimeText, weekdayOf } from "./clock";
import { LEVELS, WORLDS, makeRound, starsFor } from "./levels";
import { PLANS } from "./gen-time";
import { CURRENCIES, canMake, changeDue, fewestCounts, fewestPieces, formatDenom, formatMoney, giveChange, greedyPieces, payWith, piecesOf, sayMoney, tillValue, totalOf, type Counts, type Currency } from "./money";
import { check, solutionResponse, startResponse, type Question, type Response } from "./model";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const stats = { angles: 0, conv: 0, elapsed: 0, days: 0, brute: 0, questions: 0, wrong: 0 };

// ---------- clock angles: every minute of the day ----------
for (let h24 = 0; h24 < 24; h24++) {
    for (let m = 0; m < 60; m++) {
        const total = toTotal(h24, m);
        const wantHour = (h24 % 12) * 30 + m * 0.5;
        const wantMinute = m * 6;
        near(`hour hand ${h24}:${m}`, hourHandAngle(total), wantHour, 1e-9);
        near(`minute hand ${h24}:${m}`, minuteHandAngle(total), wantMinute, 1e-9);
        if (m > 0 && m < 60) {
            // between its number and the next one, never on either
            const lo = (h24 % 12) * 30;
            if (!(hourHandAngle(total) > lo && hourHandAngle(total) < lo + 30)) fail(`hour hand between numbers ${h24}:${m}`, "outside");
        }
        // reading the hands back, with a shaky finger
        for (const [jh, jm] of [[0, 0], [1.5, 2.5], [-1.5, -2.5], [1.5, -2.5], [-1.5, 2.5]]) {
            const got = readAngles(hourHandAngle(total) + jh, minuteHandAngle(total) + jm);
            const want = { h: h24 % 12 === 0 ? 12 : h24 % 12, m };
            if (got.h !== want.h || got.m !== want.m) fail(`read hands ${h24}:${m} jitter ${jh},${jm}`, `got ${got.h}:${got.m}`);
            stats.angles++;
        }
        const s = splitTotal(total);
        if (s.h !== (h24 % 12 === 0 ? 12 : h24 % 12) || s.m !== m) fail(`splitTotal ${h24}:${m}`, JSON.stringify(s));
    }
}
near("3:30 hour hand is halfway between 3 and 4", hourHandAngle(toTotal(3, 30)), 105, 1e-9);
near("6:00 hour hand points down", hourHandAngle(toTotal(6, 0)), 180, 1e-9);
near("12:00 hour hand points up", hourHandAngle(toTotal(12, 0)), 0, 1e-9);
near("9:15 minute hand points right", minuteHandAngle(toTotal(9, 15)), 90, 1e-9);
near("angleOf right", angleOf(1, 0), 90, 1e-9);
near("angleOf down", angleOf(0, 1), 180, 1e-9);
near("angleOf left", angleOf(-1, 0), 270, 1e-9);
near("angleOf up", angleOf(0, -1), 0, 1e-9);
near("angleOf up-right", angleOf(1, -1), 45, 1e-9);

// dragging the minute hand a full turn forwards and backwards moves the hour with it
{
    let t = toTotal(12, 0);
    for (let k = 1; k <= 1440; k++) {
        t = dragMinute(t, (k % 60) * 6, 1);
        if (t !== k % 720) {
            fail("dragging forwards", `after ${k} minutes the clock says ${t}`);
            break;
        }
    }
    t = toTotal(12, 0);
    for (let k = 1; k <= 720; k++) {
        t = dragMinute(t, ((60 - (k % 60)) % 60) * 6, 1);
        if (t !== (720 - k) % 720) {
            fail("dragging backwards", `after ${k} minutes back the clock says ${t}`);
            break;
        }
    }
    eq("snap to 5 minutes", dragMinute(toTotal(3, 0), 33 * 6 + 1, 5) % 60, 35);
    eq("snap to 5 minutes, going past 12", dragMinute(toTotal(3, 55), 2 * 6, 5), toTotal(4, 0));
    for (let total = 0; total < 720; total++) {
        for (const jitter of [0, 9, -9, 14]) {
            const got = dragHour(total, hourHandAngle(total) + jitter);
            if (got % 60 !== total % 60 || Math.floor(got / 60) !== Math.floor(total / 60)) {
                fail("dragging the hour hand", `total ${total} jitter ${jitter} gave ${got}`);
                break;
            }
        }
    }
}

// ---------- 12 and 24 hour time: all 1440 minutes against the browser's own formatting ----------
for (let h24 = 0; h24 < 24; h24++) {
    for (let m = 0; m < 60; m++) {
        const want = new Date(2020, 5, 15, h24, m).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s/g, " ").toLowerCase();
        if (fmt12(h24, m) !== want) fail(`12-hour text ${h24}:${m}`, `got ${fmt12(h24, m)}, want ${want}`);
        const back = to12(h24);
        if (to24(back.h, back.pm) !== h24) fail(`round trip ${h24}`, "not equal");
        if (back.pm !== new Date(2020, 5, 15, h24, m).getHours() >= 12) fail(`pm flag ${h24}`, "wrong");
        const want24 = new Date(2020, 5, 15, h24, m).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
        if (fmt24(h24, m) !== want24) fail(`24-hour text ${h24}:${m}`, `got ${fmt24(h24, m)}, want ${want24}`);
        stats.conv++;
    }
}
eq("14:00 is 2 pm", fmt12(14, 0), "2:00 pm");
eq("midnight is 12 am", fmt12(0, 0), "12:00 am");
eq("noon is 12 pm", fmt12(12, 0), "12:00 pm");
eq("00:05", fmt24(0, 5), "00:05");

// ---------- time in words ----------
for (const [h, m, want] of [[3, 0, "3 o'clock"], [3, 30, "half past 3"], [3, 15, "quarter past 3"], [3, 45, "quarter to 4"], [12, 45, "quarter to 1"], [2, 10, "10 past 2"], [7, 35, "25 to 8"], [11, 55, "5 to 12"]] as [number, number, string][]) eq(`words ${h}:${m}`, timeWords(h, m), want);
eq("any minute words", timeWords(4, 17, true), "17 minutes past 4");
eq("any minute words to", timeWords(4, 43, true), "17 minutes to 5");
eq("one o'clock follows twelve", timeWords(12, 50), "10 to 1");

// ---------- typing times ----------
eq("typed 345", parseTyped("345", "12"), { h: 3, m: 45 });
eq("typed 1230", parseTyped("1230", "12"), { h: 12, m: 30 });
eq("typed 1300 in 12h is not a time", parseTyped("1300", "12"), null);
eq("typed 775 is not a time", parseTyped("775", "12"), null);
eq("typed 0730 in 24h", parseTyped("0730", "24"), { h: 7, m: 30 });
eq("typed 2359 in 24h", parseTyped("2359", "24"), { h: 23, m: 59 });
eq("typed 2400 in 24h is not a time", parseTyped("2400", "24"), null);
eq("typed 12 is too short", parseTyped("12", "12"), null);
eq("typed 000 in 12h", parseTyped("000", "12"), null);
eq("typed text", [typedTimeText("3"), typedTimeText("34"), typedTimeText("345"), typedTimeText("1230")], ["3", "34", "3:45", "12:30"]);

// ---------- elapsed time against Date arithmetic ----------
for (let start = 0; start < 1440; start += 1) {
    for (const dur of [0, 5, 30, 45, 60, 75, 90, 150, 245, 600, 1000, 1439]) {
        const d0 = Date.UTC(2024, 0, 1, 0, start);
        const d1 = new Date(d0 + dur * 60000);
        const want = d1.getUTCHours() * 60 + d1.getUTCMinutes();
        if (addMinutes(start, dur) !== want) fail(`addMinutes ${start}+${dur}`, `got ${addMinutes(start, dur)}, want ${want}`);
        if (minutesBetween(start, want) !== dur) fail(`minutesBetween ${start}->${want}`, `got ${minutesBetween(start, want)}, want ${dur}`);
        stats.elapsed++;
    }
}
eq("duration text", [durationText(90), durationText(60), durationText(5), durationText(125), durationText(1)], ["1 hour 30 minutes", "1 hour", "5 minutes", "2 hours 5 minutes", "1 minute"]);
eq("starts 3:15 pm for 1h30 ends 4:45 pm", fmt12(Math.floor(addMinutes(15 * 60 + 15, 90) / 60), addMinutes(15 * 60 + 15, 90) % 60), "4:45 pm");

// ---------- the calendar: 1900 to 2100 against Date ----------
{
    let leaps = 0;
    for (let y = 1900; y <= 2100; y++) {
        const feb29 = new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1;
        if (isLeap(y) !== feb29) fail(`leap year ${y}`, `got ${isLeap(y)}, want ${feb29}`);
        if (feb29) leaps++;
        for (let m = 0; m < 12; m++) {
            const want = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
            if (daysInMonth(y, m) !== want) fail(`days in ${MONTHS[m]} ${y}`, `got ${daysInMonth(y, m)}, want ${want}`);
            for (let day = 1; day <= want; day++) {
                if (weekdayOf(y, m, day) !== new Date(Date.UTC(y, m, day)).getUTCDay()) fail(`weekday ${y}-${m + 1}-${day}`, "wrong");
                stats.days++;
            }
            const grid = monthGrid(y, m);
            const flat = grid.flat();
            const dates = flat.filter((x): x is number => x !== null);
            if (grid.some((row) => row.length !== 7) || dates.length !== want || dates.some((x, k) => x !== k + 1)) fail(`grid ${y}-${m + 1}`, "bad shape");
            const first = flat.indexOf(1);
            if (first !== (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7) fail(`grid first day ${y}-${m + 1}`, `starts in column ${first}`);
        }
    }
    eq("leap years between 1900 and 2100", leaps, 49);
    eq("2000 is a leap year, 1900 and 2100 are not", [isLeap(2000), isLeap(1900), isLeap(2100), isLeap(2024), isLeap(2023)], [true, false, false, true, false]);
}

// ---------- money: the lists of coins and notes ----------
const valuesOf = (id: string) => CURRENCIES.find((c) => c.id === id)!.denoms.map((d) => d.value);
eq("US list", valuesOf("usd"), [1, 5, 10, 25, 100, 500, 1000, 2000]);
eq("UK list", valuesOf("gbp"), [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]);
eq("euro list", valuesOf("eur"), [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]);
eq("Singapore list", valuesOf("sgd"), [5, 10, 20, 50, 100, 200, 500, 1000]);
eq("Vietnam list", valuesOf("vnd"), [1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000]);
eq("Vietnam has no coins", CURRENCIES.find((c) => c.id === "vnd")!.denoms.every((d) => d.kind === "note"), true);
eq("US coins and notes", CURRENCIES[0].denoms.map((d) => d.kind[0]).join(""), "ccccnnnn");
for (const c of CURRENCIES) {
    eq(`${c.id} sorted and unique`, c.denoms.every((d, i) => i === 0 || d.value > c.denoms[i - 1].value), true);
    eq(`${c.id} the price step can be paid exactly`, canMake(c.step, c.denoms.map((d) => d.value)), true);
    eq(`${c.id} no piece is smaller than the step unless it is the 1 cent kind`, c.denoms.filter((d) => d.value < c.step).every((d) => d.value === 1 || d.value === 2), true);
}

// ---------- money: formatting ----------
for (const [v, c, want] of [
    [5, "usd", "5¢"], [25, "usd", "25¢"], [99, "usd", "99¢"], [100, "usd", "$1.00"], [125, "usd", "$1.25"], [2000, "usd", "$20.00"], [1005, "usd", "$10.05"],
    [50, "gbp", "50p"], [105, "gbp", "£1.05"], [1000, "gbp", "£10.00"],
    [20, "eur", "20c"], [200, "eur", "€2.00"], [1999, "eur", "€19.99"],
    [5, "sgd", "5¢"], [1000, "sgd", "$10.00"],
    [1000, "vnd", "1,000₫"], [20000, "vnd", "20,000₫"], [500000, "vnd", "500,000₫"], [1234567, "vnd", "1,234,567₫"], [0, "vnd", "0₫"], [999, "vnd", "999₫"],
] as [number, "usd" | "gbp" | "eur" | "sgd" | "vnd", string][]) eq(`format ${v} ${c}`, formatMoney(v, c), want);
eq("format denominations", [formatDenom(100, "usd"), formatDenom(2000, "usd"), formatDenom(25, "usd"), formatDenom(200, "gbp"), formatDenom(100, "eur"), formatDenom(5000, "vnd"), formatDenom(1000, "sgd")], ["$1", "$20", "25¢", "£2", "€1", "5,000₫", "$10"]);
eq("say money", [sayMoney(125, "usd"), sayMoney(1, "gbp"), sayMoney(200, "gbp"), sayMoney(5, "usd"), sayMoney(20000, "vnd")], ["1 dollar and 25 cents", "1 penny", "2 pounds", "5 cents", "20,000 dong"]);
eq("till digits", [tillValue(""), tillValue("145"), tillValue("05")], [0, 145, 5]);

// ---------- the fewest coins: dynamic programming against brute force ----------
function brute(amount: number, denoms: number[]): number {
    const ds = [...denoms].sort((a, b) => b - a);
    let best = Infinity;
    const go = (i: number, left: number, used: number) => {
        if (used >= best) return;
        if (left === 0) {
            best = used;
            return;
        }
        if (i === ds.length) return;
        for (let n = Math.floor(left / ds[i]); n >= 0; n--) go(i + 1, left - n * ds[i], used + n);
    };
    go(0, amount, 0);
    return best;
}
function checkSet(name: string, denoms: number[], amounts: number[]) {
    for (const a of amounts) {
        const want = brute(a, denoms);
        const got = fewestPieces(a, denoms);
        if (got !== want) fail(`fewest ${name} ${a}`, `got ${got}, want ${want}`);
        const counts = fewestCounts(a, denoms);
        if (want === Infinity) {
            if (counts !== null || canMake(a, denoms)) fail(`unmakeable ${name} ${a}`, "should be impossible");
        } else if (!counts || totalOf(counts) !== a || piecesOf(counts) !== want || Object.keys(counts).some((k) => !denoms.includes(Number(k)))) fail(`counts ${name} ${a}`, JSON.stringify(counts));
        stats.brute++;
    }
}
{
    const range = (n: number, k = 1) => Array.from({ length: Math.floor(n / k) + 1 }, (_, i) => i * k);
    for (const c of CURRENCIES) checkSet(c.id, c.denoms.map((d) => d.value).filter((v) => v <= 200 * c.step), range(c.id === "vnd" ? 150000 : 160, c.step).filter((_, i) => i % 3 === 0 || i < 40));
    checkSet("{1,3,4}", [1, 3, 4], range(60));
    checkSet("{1,10,25}", [1, 10, 25], range(120));
    checkSet("{5,10}", [5, 10], range(40));
    checkSet("{2,5}", [2, 5], range(40));
    checkSet("{4,6}", [4, 6], range(40));
    const r = rng(4242);
    for (let t = 0; t < 150; t++) {
        const k = 2 + Math.floor(r() * 4);
        const set = [...new Set(Array.from({ length: k }, () => 1 + Math.floor(r() * 40)))];
        checkSet(`random ${set}`, set, [0, 1, 7, 12, 29, 30, 41, 58, 77, 90].map((x) => x + Math.floor(r() * 5)));
    }
    // greedy ("biggest first") is wrong here and the DP is right
    eq("{1,3,4} makes 6 with 2", [fewestPieces(6, [1, 3, 4]), greedyPieces(6, [1, 3, 4])], [2, 3]);
    eq("25, 10, 1 make 30 with 3", [fewestPieces(30, [1, 10, 25]), greedyPieces(30, [1, 10, 25])], [3, 6]);
    eq("real US coins: greedy is right", [fewestPieces(30, [1, 5, 10, 25]), greedyPieces(30, [1, 5, 10, 25])], [2, 2]);
    eq("zero needs no pieces", fewestPieces(0, [5, 10]), 0);
    eq("cannot make 7 from 5 and 10", [canMake(7, [5, 10]), fewestPieces(7, [5, 10])], [false, Infinity]);
}

// ---------- change ----------
{
    let n = 0;
    for (const c of CURRENCIES) {
        const all = c.denoms.map((d) => d.value);
        for (let price = c.step; price < all[all.length - 1] && price <= 1900 * (c.id === "vnd" ? 10 : 1); price += c.step * 7) {
            const paid = payWith(c, price);
            const got = giveChange(paid, price, all);
            if (!got || totalOf(got) !== paid - price || piecesOf(got) !== brute(paid - price, all.filter((v) => v <= paid - price))) fail(`change ${c.id} ${paid}-${price}`, JSON.stringify(got));
            if (paid <= price) fail(`payment covers the price ${c.id} ${price}`, `paid ${paid}`);
            n++;
        }
    }
    eq("not enough money gives no change", [changeDue(100, 150), giveChange(100, 150, [1, 5])], [null, null]);
    eq("exact payment gives no change", [changeDue(150, 150), giveChange(150, 150, [1, 5])], [0, {}]);
    eq("$20 for $13.35", giveChange(2000, 1335, [1, 5, 10, 25, 100, 500, 1000, 2000]), { 5: 1, 10: 1, 25: 2, 100: 1, 500: 1 });
    stats.brute += n;
}

// ---------- every level, every currency ----------
const CHECKED_SEEDS = 40;
const unfmt = (text: string, c: Currency): number => {
    const m = text.match(c.id === "vnd" ? /([\d,]+)₫/ : /(?:[$£€](\d+)\.(\d\d)|(\d+)[¢pc])/);
    if (!m) throw new Error(`no amount in ${text}`);
    if (c.id === "vnd") return Number(m[1].replace(/,/g, ""));
    return m[1] !== undefined ? Number(m[1]) * 100 + Number(m[2]) : Number(m[3]);
};
const amountsIn = (text: string, c: Currency): number[] => (text.match(c.id === "vnd" ? /[\d,]+₫/g : /[$£€]\d+\.\d\d|\b\d+[¢pc](?![a-z])/g) ?? []).map((t) => unfmt(t, c));
const dayName = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

const wrongFor = (q: Question): Response[] => {
    const a = q.answer;
    switch (a.k) {
        case "choice":
            return a.choices.map((_, index) => index).filter((i) => i !== a.correct).map((index) => ({ k: "choice" as const, index }));
        case "clock":
            return [1, -1, 60, -60, 5, 360].map((d) => ({ k: "clock" as const, total: (a.target + d + 720) % 720 })).concat([{ k: "clock", total: toTotal(Math.floor(a.target / 60) === 0 ? 12 : Math.floor(a.target / 60), 0) + ((a.target % 60) * 5) / 5 + (a.target % 60 === 0 ? 5 : 0) }]).filter((x) => x.total !== a.target);
        case "time":
            return [{ k: "time", h: a.h === 12 ? 1 : a.h + 1, m: a.m }, { k: "time", h: a.h, m: (a.m + 5) % 60 }, { k: "time", h: a.m / 5 || 12, m: (a.h % 12) * 5 }].filter((x) => !(a.mode === "12" ? x.h % 12 === a.h % 12 && x.m === a.m : x.h === a.h && x.m === a.m)) as Response[];
        case "count":
            return [{ k: "count", value: a.value + 1 }, { k: "count", value: a.value - 1 }, { k: "count", value: a.value * 2 }];
        case "till":
            return [{ k: "till", value: a.value + 5 }, { k: "till", value: Math.max(0, a.value - 5) }, { k: "till", value: a.value * 10 }].filter((x) => x.value !== a.value) as Response[];
        case "build": {
            const best = fewestCounts(a.target, a.allowed)!;
            const out: Response[] = [{ k: "build", counts: {} }, { k: "build", counts: { ...best, [a.allowed[0]]: (best[a.allowed[0]] ?? 0) + 1 } }, { k: "build", counts: { [a.allowed[a.allowed.length - 1]]: 1 } }];
            if (a.fewest) {
                // right amount, but made of ones (or the smallest piece) instead of the fewest
                const small = a.allowed[0];
                if (a.target % small === 0 && a.target / small !== a.min) out.push({ k: "build", counts: { [small]: a.target / small } });
            }
            return out.filter((x) => !(totalOf((x as { counts: Counts }).counts) === a.target && (!a.fewest || piecesOf((x as { counts: Counts }).counts) === a.min)));
        }
        case "order":
            return [{ k: "order", ids: [...a.correct].reverse() }, { k: "order", ids: [a.correct[1], a.correct[0], ...a.correct.slice(2)] }, { k: "order", ids: a.correct.slice(0, 3) }];
        case "picnic": {
            const all = a.groups.flatMap((g) => g.items);
            const dear = a.groups.map((g) => [...g.items].sort((x, y) => y.price - x.price)[0]);
            const out: Response[] = [{ k: "picnic", ids: [] }, { k: "picnic", ids: [a.groups[0].items[0].id, a.groups[0].items[1].id, ...a.groups.slice(1).map((g) => g.items[0].id)] }];
            if (dear.reduce((s, i) => s + i.price, 0) > a.budget) out.push({ k: "picnic", ids: dear.map((i) => i.id) });
            void all;
            return out;
        }
        case "date":
            return [{ k: "date", day: a.correct + 1 }, { k: "date", day: a.correct - 1 }, { k: "date", day: a.correct + 7 }];
    }
};

const seen = new Map<string, number>();
let levelsChecked = 0;
let trapCount = 0;
let fewestTotal = 0;
const sameRound = JSON.stringify(makeRound(LEVELS[0], 99, "usd")) === JSON.stringify(makeRound(LEVELS[0], 99, "usd"));
eq("the same seed gives the same round", sameRound, true);
eq("different seeds give different rounds", JSON.stringify(makeRound(LEVELS[4], 1, "usd")) !== JSON.stringify(makeRound(LEVELS[4], 2, "usd")), true);

for (const level of LEVELS) {
    for (const cur of level.world === "money" ? CURRENCIES : [CURRENCIES[0]]) {
        levelsChecked++;
        for (let seed = 1; seed <= CHECKED_SEEDS; seed++) {
            const round = makeRound(level, seed * 7919 + level.id.length, cur.id);
            const where = `${level.id}/${cur.id}/seed ${seed}`;
            if (round.length !== level.length) fail(where, `${round.length} questions, want ${level.length}`);
            if (new Set(round.map((q) => q.id)).size !== round.length) fail(where, "duplicate ids");
            for (const q of round) {
                stats.questions++;
                const w = `${where}/${q.id}`;
                seen.set(level.id, (seen.get(level.id) ?? 0) + 1);
                if (!q.prompt || !q.explain || q.prompt.includes("undefined") || q.prompt.includes("NaN") || q.explain.includes("undefined") || q.explain.includes("NaN")) fail(w, `bad text: ${q.prompt} / ${q.explain}`);
                if (!check(q, solutionResponse(q)).ok) fail(w, `its own solution is rejected: ${q.prompt}`);
                if (check(q, startResponse(q)).ok) fail(w, `solved at the start: ${q.prompt}`);
                for (const bad of wrongFor(q)) {
                    stats.wrong++;
                    if (check(q, bad).ok) fail(`${w} wrong accepted`, `${JSON.stringify(bad)} for ${q.prompt}`);
                }
                const a = q.answer;
                if (a.k === "choice") {
                    const texts = a.choices.map((x) => x.text);
                    if (a.choices.length < 2 || a.choices.length > 4 || new Set(texts).size !== texts.length) fail(w, `choices not distinct: ${texts}`);
                    if (!(a.correct >= 0 && a.correct < a.choices.length)) fail(w, "correct choice out of range");
                    if (level.world === "time" && level.id !== "ampm" && !["plan1"].includes(level.id) && a.choices.length !== 3 && !["Yes", "No", "am", "12 am"].includes(texts[0])) fail(w, `only ${a.choices.length} choices`);
                }
                // time questions against Date
                if (level.id === "oclock" || level.id === "half" || level.id === "quarter" || level.id === "five" || level.id === "any") {
                    if (q.scene?.t !== "clock") fail(w, "no clock");
                    else if (a.k === "clock") {
                        if (a.target === a.start) fail(w, "start equals target");
                        const t = splitTotal(a.target);
                        const rule = { oclock: t.m === 0, half: t.m === 30, quarter: t.m === 15 || t.m === 45, five: t.m % 5 === 0, any: true }[level.id]!;
                        if (!rule) fail(w, `minute ${t.m} does not belong in this level`);
                        if ((a.target % 60) % a.minuteSnap !== 0) fail(w, "target cannot be reached with the minute snap");
                    } else if (a.k === "time") {
                        const t = splitTotal(q.scene.total);
                        if (a.h !== t.h || a.m !== t.m) fail(w, "typed answer differs from the clock");
                    } else if (a.k === "choice") {
                        const t = splitTotal(q.scene.total);
                        if (a.choices[a.correct].text !== `${t.h}:${String(t.m).padStart(2, "0")}`) fail(w, "choice differs from the clock");
                    }
                }
                if (level.id === "elapsed1" || level.id === "elapsed2") {
                    const s = q.scene;
                    if (s?.t !== "timeline") fail(w, "no time line");
                    else {
                        const d0 = Date.UTC(2024, 5, 3, 0, s.start);
                        const endDate = new Date(d0 + s.dur * 60000);
                        const endMin = endDate.getUTCHours() * 60 + endDate.getUTCMinutes();
                        const text12 = (m: number) => `${(Math.floor(m / 60) % 12) || 12}:${String(m % 60).padStart(2, "0")} ${m >= 720 ? "pm" : "am"}`;
                        if (s.show === "end") {
                            if (a.k === "time" && !(a.h % 12 === Math.floor(endMin / 60) % 12 && a.m === endMin % 60)) fail(w, "end time differs from Date");
                            if (a.k === "choice" && a.choices[a.correct].text !== text12(endMin)) fail(w, `end time ${a.choices[a.correct].text} differs from Date ${text12(endMin)}`);
                        } else if (s.show === "start") {
                            if (a.k === "time" && !(a.h % 12 === Math.floor(s.start / 60) % 12 && a.m === s.start % 60)) fail(w, "start time differs");
                            if (a.k === "choice" && a.choices[a.correct].text !== text12(s.start)) fail(w, "start time differs");
                            if (s.end !== endMin) fail(w, "end on the line differs from Date");
                        } else if (a.k === "choice") {
                            if (a.choices[a.correct].text !== durationText(s.dur) || s.end !== endMin) fail(w, "duration differs");
                        }
                        if (!q.prompt.includes(durationText(s.dur)) && s.show !== "dur") fail(w, "duration not in the prompt");
                    }
                }
                if (level.id === "monthdays") {
                    const m1 = q.prompt.match(/How many days are in (\w+)\?/);
                    const m2 = q.prompt.match(/February (\d{4})/);
                    const m3 = q.prompt.match(/Is (\d{4}) a leap year/);
                    const m4 = q.prompt.match(/has (\d\d) days/);
                    if (m1 && a.k === "choice") {
                        const idx = MONTHS.indexOf(m1[1] as (typeof MONTHS)[number]);
                        const year = q.scene?.t === "calendar" ? q.scene.year : 2024;
                        if (a.choices[a.correct].text !== String(new Date(Date.UTC(year, idx + 1, 0)).getUTCDate())) fail(w, "days in month differ from Date");
                    }
                    if (m2 && a.k === "choice" && a.choices[a.correct].text !== String(new Date(Date.UTC(Number(m2[1]), 2, 0)).getUTCDate())) fail(w, "February differs from Date");
                    if (m3 && a.k === "choice") {
                        const leap = new Date(Date.UTC(Number(m3[1]), 1, 29)).getUTCMonth() === 1;
                        if (a.choices[a.correct].text !== (leap ? "Yes" : "No")) fail(w, "leap year differs from Date");
                    }
                    if (m4 && a.k === "choice") {
                        const idx = MONTHS.indexOf(a.choices[a.correct].text as (typeof MONTHS)[number]);
                        if (new Date(Date.UTC(2024, idx + 1, 0)).getUTCDate() !== Number(m4[1])) fail(w, "month with N days differs from Date");
                        if (a.choices.some((x) => x !== a.choices[a.correct] && new Date(Date.UTC(2024, MONTHS.indexOf(x.text as (typeof MONTHS)[number]) + 1, 0)).getUTCDate() === Number(m4[1]))) fail(w, "two months have that many days");
                    }
                }
                if (level.id === "calendar" && q.scene?.t === "calendar") {
                    const { year, month } = q.scene;
                    if (a.k === "date") {
                        const m = q.prompt.match(/the (\d)(?:st|nd|rd|th) (\w+day)/)!;
                        const wd = DAYS.indexOf(m[2] as (typeof DAYS)[number]);
                        const hits = Array.from({ length: 31 }, (_, i) => i + 1).filter((d) => new Date(Date.UTC(year, month, d)).getUTCMonth() === month && new Date(Date.UTC(year, month, d)).getUTCDay() === wd);
                        if (a.correct !== hits[Number(m[1]) - 1]) fail(w, `wrong date ${a.correct}, Date says ${hits[Number(m[1]) - 1]}`);
                    }
                    if (a.k === "choice") {
                        const day = Number(q.prompt.match(/the (\d+)(?:st|nd|rd|th) of/)![1]);
                        if (a.choices[a.correct].text !== dayName(year, month, day)) fail(w, "weekday differs from Date");
                    }
                    if (a.k === "count") {
                        const wd = DAYS.findIndex((d) => q.prompt.includes(`${d}s`));
                        const n = Array.from({ length: 31 }, (_, i) => i + 1).filter((d) => new Date(Date.UTC(year, month, d)).getUTCMonth() === month && new Date(Date.UTC(year, month, d)).getUTCDay() === wd).length;
                        if (a.value !== n) fail(w, `count ${a.value}, Date says ${n}`);
                    }
                }
                if (level.id === "ampm" || level.id === "h24") {
                    if (a.k === "time" && a.mode === "24") {
                        const m = q.prompt.match(/Write (\d+):(\d\d) (am|pm)/)!;
                        const want = (Number(m[1]) % 12) + (m[3] === "pm" ? 12 : 0);
                        if (a.h !== want || a.m !== Number(m[2])) fail(w, "24-hour answer is wrong");
                    }
                }
                if (level.id === "week" && a.k === "choice") {
                    const m = q.prompt.match(/What day is it (\d) days after (\w+day)\?/);
                    if (m && a.choices[a.correct].text !== DAYS[(DAYS.indexOf(m[2] as (typeof DAYS)[number]) + Number(m[1])) % 7]) fail(w, "day count wrong");
                }
                // order: the right order is sorted by the time of day in the hand-written plans
                if (a.k === "order") {
                    const plan = PLANS.find((p) => a.items.every((it) => p.steps.some(([label]) => label === it.label)))!;
                    const times = a.correct.map((id) => plan.steps.find(([label]) => label === a.items.find((x) => x.id === id)!.label)![1]);
                    if (!times.every((t, i) => i === 0 || t > times[i - 1])) fail(w, "order is not by time");
                    if (a.items.map((x) => x.id).join() === a.correct.join()) fail(w, "shown already in order");
                    if (new Set(a.items.map((x) => x.label)).size !== a.items.length) fail(w, "two jobs with the same name");
                }
                // money
                if (q.currency !== cur.id) fail(w, "wrong currency");
                if (a.k === "build") {
                    if (a.target % cur.step !== 0) fail(w, "amount is not a multiple of the step");
                    if (!canMake(a.target, a.allowed)) fail(w, `cannot make ${a.target} from ${a.allowed}`);
                    if (a.min !== brute(a.target, a.allowed)) fail(w, `min ${a.min} but brute force says ${brute(a.target, a.allowed)}`);
                    if (a.allowed.some((v) => !cur.denoms.some((d) => d.value === v))) fail(w, "a denomination that does not exist");
                    if (a.target <= 0) fail(w, "zero amount");
                    if (level.id === "fewest") {
                        fewestTotal++;
                        if (greedyPieces(a.target, a.allowed) > a.min) trapCount++;
                        if (!a.fewest) fail(w, "fewest level does not ask for the fewest");
                    }
                    if (level.id === "make" && a.fewest) fail(w, "make level should accept any way");
                }
                if (a.k === "picnic") {
                    const combos: number[] = [];
                    const walk = (g: number, sum: number) => (g === a.groups.length ? combos.push(sum) : a.groups[g].items.forEach((it) => walk(g + 1, sum + it.price)));
                    walk(0, 0);
                    if (!combos.some((s) => s <= a.budget)) fail(w, "no picnic fits the budget");
                    if (!combos.some((s) => s > a.budget)) fail(w, "every picnic fits, so the budget means nothing");
                    if (a.budget !== 10 * cur.unit) fail(w, "budget is not 10 units");
                    if (a.groups.some((g) => g.items.length < 2) || new Set(a.groups.flatMap((g) => g.items.map((i) => i.id))).size !== a.groups.flatMap((g) => g.items).length) fail(w, "bad shelves");
                    if (a.groups.flatMap((g) => g.items).some((i) => i.price % (cur.unit / 2) !== 0)) fail(w, "odd price");
                }
                if (level.id === "saving" && a.k === "count") {
                    const [cost, have, per] = amountsIn(q.prompt, cur);
                    if (a.value !== Math.ceil((cost - have) / per) || cost <= have) fail(w, `weeks ${a.value}, want ${Math.ceil((cost - have) / per)}`);
                }
                if (level.id === "change" && a.k === "till") {
                    const items = q.scene?.t === "shop" ? q.scene : null;
                    const paid = amountsIn(q.prompt, cur)[0];
                    if (!items || a.value !== paid - items.items[0].price || a.value <= 0) fail(w, "change is wrong");
                }
                if (level.id === "count" && q.scene?.t === "pile") {
                    if (a.k === "till" && a.value !== totalOf(q.scene.counts)) fail(w, "pile total wrong");
                    if (a.k === "choice" && unfmt(a.choices[a.correct].text, cur) !== totalOf(q.scene.counts)) fail(w, "pile choice wrong");
                    if (Object.keys(q.scene.counts).some((v) => !cur.denoms.some((d) => d.value === Number(v)))) fail(w, "pile has a piece that does not exist");
                }
                if (level.id === "checkchange" && q.scene?.t === "shop" && a.k === "choice") {
                    const [paid, price] = amountsIn(q.prompt, cur);
                    const given = q.scene.change ? totalOf(q.scene.change) : unfmt(q.scene.changeText!, cur);
                    const truth = given === paid - price ? 0 : given < paid - price ? 1 : 2;
                    if (a.correct !== truth) fail(w, `shopkeeper check wrong: paid ${paid}, price ${price}, given ${given}`);
                }
                if (level.id === "pay" && q.scene?.t === "shop" && a.k === "build" && a.target !== q.scene.items.reduce((s, x) => s + x.price, 0)) fail(w, "price to pay is wrong");
                if (level.id === "prices" && q.scene?.t === "shop" && a.k === "choice" && /most|least/.test(q.prompt)) {
                    const prices = q.scene.items.map((x) => x.price);
                    const want = /most/.test(q.prompt) ? Math.max(...prices) : Math.min(...prices);
                    if (prices[a.correct] !== want || prices.filter((p) => p === want).length !== 1) fail(w, "most or least is wrong");
                }
                if (level.id === "prices" && a.k === "choice" && q.prompt === "Which is more money?") {
                    const [x, y] = a.choices.map((c) => unfmt(c.text, cur));
                    if (x === y || (x > y ? 0 : 1) !== a.correct) fail(w, "which is more is wrong");
                }
                if (level.id === "prices" && a.k === "till" && q.scene?.t === "shop") {
                    const ps = q.scene.items.map((x) => x.price);
                    if (a.value !== Math.abs(ps[0] - ps[1]) || a.value <= 0) fail(w, "price difference wrong");
                }
            }
        }
    }
}
eq("every level was generated", [...seen.keys()].length, LEVELS.length);
if (trapCount < fewestTotal * 0.3) fail("fewest levels", `only ${trapCount} of ${fewestTotal} questions are ones where biggest-first fails`);

// the fewest-coins check rejects the greedy answer in a hand-made trap
{
    const q: Question = {
        id: "trap", level: "fewest", currency: "usd", prompt: "x", explain: "x",
        answer: { k: "build", target: 30, allowed: [1, 10, 25], fewest: true, min: 3, where: "purse" },
    };
    const greedy: Response = { k: "build", counts: { 25: 1, 1: 5 } };
    eq("greedy answer for 30 with 25, 10, 1 is rejected", check(q, greedy).ok, false);
    eq("a note on how to improve is given", /fewer/.test(check(q, greedy).note ?? ""), true);
    eq("three tens is accepted", check(q, { k: "build", counts: { 10: 3 } }).ok, true);
    eq("a coin that is not on the tray is rejected", check(q, { k: "build", counts: { 5: 6 } }).ok, false);
    stats.wrong += 3;
}
// stars
eq("stars", [starsFor(8, 8), starsFor(7, 8), starsFor(5, 8), starsFor(4, 8), starsFor(5, 5), starsFor(4, 5), starsFor(3, 5), starsFor(2, 5)], [3, 2, 1, 0, 3, 2, 1, 0]);

if (stats.wrong < 30) fail("wrong answers", `only ${stats.wrong} wrong answers were tried`);

if (failed) {
    console.log(`${failed} failure(s) in ${problems.size} place(s)`);
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
console.log(
    `all good: hands correct for all 1440 minutes (${stats.angles} shaky readings), ${stats.conv} 12/24-hour times match the browser, ${stats.elapsed} elapsed sums match Date, ` +
        `${stats.days} calendar days 1900-2100 match Date, fewest coins match brute force in ${stats.brute} cases, ${LEVELS.length} levels in ${WORLDS.length} worlds ` +
        `(${levelsChecked} level and currency pairs, ${stats.questions} questions) are solvable and not solved at the start, ${stats.wrong} wrong answers rejected`,
);
