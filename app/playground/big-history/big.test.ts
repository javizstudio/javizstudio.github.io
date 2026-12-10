// Checks Big History: the cosmic calendar maths against an independent calculation with JavaScript's own Date,
// the log timeline, the event dates against their sources, the rock layers against the ICS chart, and every level:
// solvable, not solved at the start, and wrong answers turned away.
// Run with: npm run test:big
import { CAL_WINDOWS, DAYS_IN_YEAR, LOG_WINDOWS, YEARS_PER_COSMIC_SECOND, agoToDay, calDayAt, calPos, calTicks, clampLog, dayToAgo, dayToParts, formatAgo, formatDay, formatSpanMya, logAgoAt, logPos, logTicks, panLog, tickLabel, zoomLog } from "./calendar";
import { CHAPTERS, CREATURES, EVENTS, EXTINCTIONS, HOMININS, LAYERS, SOURCES, STONE_ITEMS, STONE_PERIODS, UNIVERSE_AGE, layerOfCreature, layerOfSpan } from "./data";
import { assignOk, correctOrder, hintFor, emptyProgress, grade, parseProgress, placeOk, solutionAnswer, solved, startAnswer, starsFor, totalStars, truePos, type Answer } from "./game";
import { LEVELS, WORLDS, type AssignLevel, type OrderLevel, type PlaceLevel, type QuizLevel } from "./levels";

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
let checks = 0;
const ok = (name: string, cond: boolean, msg = "failed") => {
    checks++;
    if (!cond) fail(name, msg);
};

// ---------- the cosmic calendar, against JavaScript's own Date ----------
// A non-leap year (2023) is squashed 13.8 billion years. We ask Date which month, day and time that second is.
const YEAR_START = Date.UTC(2023, 0, 1);
const independentDate = (ago: number) => {
    const secondsIn = Math.floor(((UNIVERSE_AGE - ago) / UNIVERSE_AGE) * 365 * 86400);
    const d = new Date(YEAR_START + secondsIn * 1000);
    return { secondsIn, month: d.getUTCMonth(), day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() };
};
let dateChecks = 0;
{
    const samples = [...EVENTS.map((e) => e.ago), 1, 100, 1e3, 1e4, 12345, 5e5, 3e7, 6.9e9, 1e10, 13.79e9, 13.8e9 - 1];
    for (const ago of samples) {
        const want = independentDate(ago);
        const got = dayToParts(agoToDay(ago));
        const gotSecs = ((got.day - 1) * 24 + got.hour) * 3600 + got.minute * 60 + got.second;
        // compare the whole date. One second of slack for floating point rounding right on a boundary.
        const wantTotal = want.secondsIn;
        const dayOfYear = (m: number, d: number) => Array.from({ length: m }, (_, i) => new Date(Date.UTC(2023, i + 1, 0)).getUTCDate()).reduce((a, b) => a + b, 0) + d - 1;
        const gotTotal = dayOfYear(got.monthIndex, got.day) * 86400 + got.hour * 3600 + got.minute * 60 + got.second;
        void gotSecs;
        if (Math.abs(gotTotal - wantTotal) > 1) fail(`calendar ${ago}`, `got second ${gotTotal}, want ${wantTotal}`);
        dateChecks++;
    }
    // exact landmarks worked out by hand
    eq("big bang is January 1 midnight", formatDay(agoToDay(UNIVERSE_AGE), "second"), "Jan 1, 00:00:00");
    ok("now is the end of the year", dayToParts(agoToDay(0)).now === true);
    near("now is day 365", agoToDay(0), 365, 1e-12);
    eq("half way is July 2 at noon", formatDay(agoToDay(UNIVERSE_AGE / 2), "minute"), "Jul 2, 12:00");
    eq("the dinosaurs end on December 30", formatDay(agoToDay(66e6), "day"), "Dec 30");
    eq("Earth forms on September 2", formatDay(agoToDay(4.54e9), "day"), "Sep 2");
    eq("the Cambrian explosion is December 17", formatDay(agoToDay(530e6), "day"), "Dec 17");
    eq("Tiktaalik is December 22", formatDay(agoToDay(375e6), "day"), "Dec 22");
    eq("dinosaurs appear December 25", formatDay(agoToDay(233e6), "day"), "Dec 25");
    // 300,000 years is 300000/13.8e9 of the year: 0.0000217 * 31,536,000 s = 685.6 s = 11 min 25 s before midnight
    eq("Homo sapiens at 23:48:34", formatDay(agoToDay(300e3), "second"), "Dec 31, 23:48:34");
    near("a cosmic second is about 437.6 years", YEARS_PER_COSMIC_SECOND, 13.8e9 / 31536000, 1e-6);
    near("a cosmic second, in years", YEARS_PER_COSMIC_SECOND, 437.6, 0.1);
    near("365 days of 24 hours", DAYS_IN_YEAR * 86400, 31536000, 0);
    for (const ago of [0, 1, 1e6, 2.5e9, 13.8e9]) near(`round trip ${ago}`, dayToAgo(agoToDay(ago)), ago, 1e-3);
    // the 12 months have 365 days
    const monthDays = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2023, i + 1, 0)).getUTCDate());
    eq("2023 has 365 days", monthDays.reduce((a, b) => a + b, 0), 365);
    // a day in every month maps to the right month name
    const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let startDay = 0;
    monthDays.forEach((len, m) => {
        eq(`first of ${names[m]}`, dayToParts(startDay + 0.01).month, names[m]);
        eq(`first of ${names[m]} day number`, dayToParts(startDay + 0.01).day, 1);
        eq(`last of ${names[m]}`, dayToParts(startDay + len - 0.01).month, names[m]);
        eq(`last of ${names[m]} day number`, dayToParts(startDay + len - 0.01).day, len);
        startDay += len;
    });
    // windows
    for (const w of CAL_WINDOWS) {
        ok(`window ${w.id} inside the year`, w.from >= 0 && w.to <= 365 && w.from < w.to);
        near(`window ${w.id} pos 0`, calPos(w, w.from), 0, 1e-12);
        near(`window ${w.id} pos 1`, calPos(w, w.to), 1, 1e-12);
        near(`window ${w.id} round trip`, calPos(w, calDayAt(w, 0.37)), 0.37, 1e-9);
    }
    eq("December window starts on December 1", formatDay(CAL_WINDOWS.find((w) => w.id === "december")!.from, "day"), "Dec 1");
}

// ---------- the log timeline ----------
let logChecks = 0;
{
    for (const w of LOG_WINDOWS) {
        ok(`log window ${w.id} is ordered`, w.hi > w.lo);
        // independent: position = (hi - log10(x)) / (hi - lo)
        for (const ago of [1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9]) {
            const want = (w.hi - Math.log(ago) / Math.LN10) / (w.hi - w.lo);
            near(`log pos ${w.id} ${ago}`, logPos(w, ago), want, 1e-12);
            near(`log round trip ${w.id} ${ago}`, logAgoAt(w, logPos(w, ago)) / ago, 1, 1e-9);
            logChecks++;
        }
        // each factor of ten is the same distance
        const a = logPos(w, 1e4) - logPos(w, 1e5);
        const b = logPos(w, 1e6) - logPos(w, 1e7);
        near(`log steps equal ${w.id}`, a, b, 1e-12);
        near(`left is old, right is new ${w.id}`, Math.sign(logPos(w, 1e8) - logPos(w, 1e4)), -1, 0);
    }
    eq("format 13.8 billion", formatAgo(13.8e9), "13.8 billion years ago");
    eq("format 66 million", formatAgo(66e6), "66 million years ago");
    eq("format 300,000", formatAgo(300e3), "300,000 years ago");
    eq("format 11,700", formatAgo(11700), "11,700 years ago");
    eq("format 4.54 billion", formatAgo(4.54e9), "4.54 billion years ago");
    eq("tick 1 billion", tickLabel(1e9), "1 bn");
    eq("tick 100,000", tickLabel(1e5), "100k");
}

// ---------- ticks, zooming and fossil dates ----------
{
    for (const w of CAL_WINDOWS) {
        const ticks = calTicks(w);
        ok(`${w.id} calendar ticks are on the line`, ticks.length >= 4 && ticks.length <= 32 && ticks.every((x) => x.pos >= 0 && x.pos <= 1));
        ok(`${w.id} calendar ticks go left to right`, ticks.every((x, i) => i === 0 || x.pos > ticks[i - 1].pos));
    }
    eq("year ticks are the 12 months", calTicks(CAL_WINDOWS[0]).map((x) => x.label), ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    // March 1 is day 59 of 365
    near("March 1 tick", calTicks(CAL_WINDOWS[0])[2].pos, 59 / 365, 1e-12);
    for (const w of LOG_WINDOWS) {
        const ticks = logTicks(w);
        ok(`${w.id} log ticks exist`, ticks.length >= 2 && ticks.every((x) => x.pos >= -1e-9 && x.pos <= 1 + 1e-9));
        const gaps = ticks.slice(1).map((x, i) => x.pos - ticks[i].pos);
        ok(`${w.id} log ticks are evenly spaced`, gaps.every((g) => Math.abs(g - gaps[0]) < 1e-9));
    }
    let v = LOG_WINDOWS[0];
    for (let i = 0; i < 12; i++) v = zoomLog(v, 0.5);
    ok("zooming in stops at a useful size", v.hi - v.lo >= 0.5 - 1e-9, `${v.hi - v.lo}`);
    let u = LOG_WINDOWS[5];
    for (let i = 0; i < 12; i++) u = zoomLog(u, 2);
    ok("zooming out stays inside the universe", u.hi <= 10.3 + 1e-9 && u.lo >= 1.5 - 1e-9, `${u.hi} ${u.lo}`);
    let p = LOG_WINDOWS[4];
    for (let i = 0; i < 30; i++) p = panLog(p, -0.3);
    ok("panning towards the old stops at the Big Bang", p.hi <= 10.3 + 1e-9);
    for (let i = 0; i < 30; i++) p = panLog(p, 0.3);
    ok("panning towards today stops", p.lo >= 1.5 - 1e-9);
    near("zoom in halves the span", zoomLog(LOG_WINDOWS[4], 0.5).hi - zoomLog(LOG_WINDOWS[4], 0.5).lo, 2, 1e-9);
    near("clamp keeps the span", clampLog(12, 5).hi - clampLog(12, 5).lo, 7, 1e-9);
    eq("fossil span, million years", formatSpanMya(66, 68), "66 to 68 million years ago");
    eq("fossil span, billion years", formatSpanMya(3400, 3500), "3.4 to 3.5 billion years ago");
    eq("fossil span, thousands of years", formatSpanMya(0.004, 0.4), "4,000 to 400,000 years ago");
    eq("fossil span, a single date", formatSpanMya(375, 375), "375 million years ago");
}

// ---------- events ----------
{
    const ids = new Set<string>();
    EVENTS.forEach((e, i) => {
        ok(`event ${e.id} id unique`, !ids.has(e.id));
        ids.add(e.id);
        if (i > 0) ok(`events are oldest first at ${e.id}`, EVENTS[i - 1].ago > e.ago, `${EVENTS[i - 1].id} (${EVENTS[i - 1].ago}) is not older than ${e.id} (${e.ago})`);
        ok(`${e.id} date is inside its source range`, e.lo <= e.ago && e.ago <= e.hi, `${e.ago} not in ${e.lo}..${e.hi}`);
        ok(`${e.id} range is ordered`, e.lo > 0 && e.lo <= e.hi);
        ok(`${e.id} range is not vague`, e.hi / e.lo <= 2.5, `range ratio ${e.hi / e.lo}`);
        ok(`${e.id} has a source with a link`, !!SOURCES[e.src] && SOURCES[e.src].url.startsWith("https://"), `source ${e.src}`);
        ok(`${e.id} chapter exists`, CHAPTERS.some((c) => c.id === e.chapter));
        ok(`${e.id} has a text`, e.text.length > 30 && e.title.length > 2);
        ok(`${e.id} is not older than the universe`, e.ago <= UNIVERSE_AGE);
    });
    for (const c of CHAPTERS) ok(`chapter ${c.id} has events`, EVENTS.some((e) => e.chapter === c.id));
    // chapters run in order
    const order = CHAPTERS.map((c) => c.id);
    // (the Ice Age start sits between human events, so only check the first appearance of each chapter)
    const firsts = order.map((c) => EVENTS.findIndex((e) => e.chapter === c));
    ok("chapters first appear in order", firsts.every((v, i) => i === 0 || v > firsts[i - 1]), JSON.stringify(firsts));
    // sources: every source is used by some event, creature or hominin, or is a layer/extinction page
    // dates from published pages, written in this test separately (years ago, with the tolerance the source gives)
    const published: [string, number, number][] = [
        ["big-bang", 13.787e9, 0.05e9],
        ["first-atoms", 13.8e9 - 377700, 5e4],
        ["sun-forms", 4.5672e9, 0.04e9],
        ["earth-forms", 4.54e9, 0.05e9],
        ["moon-impact", 4.51e9, 0.1e9],
        ["first-oceans", 4.4e9, 0.2e9],
        ["stromatolites", 3.48e9, 0.05e9],
        ["great-oxidation", 2.4e9, 0.1e9],
        ["snowball-earth", 680e6, 50e6],
        ["cambrian-explosion", 530e6, 15e6],
        ["first-fish", 518e6, 8e6],
        ["land-plants", 470e6, 15e6],
        ["land-animals", 428e6, 5e6],
        ["tiktaalik", 375e6, 5e6],
        ["permian-extinction", 251.902e6, 0.5e6],
        ["end-triassic", 201.4e6, 0.3e6],
        ["archaeopteryx", 150e6, 2e6],
        ["asteroid", 66.043e6, 0.15e6],
        ["lucy", 3.2e6, 0.05e6],
        ["lomekwi-tools", 3.3e6, 0.1e6],
        ["oldowan", 2.6e6, 0.1e6],
        ["ice-age", 2.58e6, 0.05e6],
        ["acheulean", 1.76e6, 0.05e6],
        ["fire", 1.0e6, 0.25e6],
        ["sapiens", 315e3, 40e3],
        ["cave-art", 51.2e3, 1.5e3],
        ["neanderthals-end", 40e3, 1.5e3],
        ["holocene", 11.7e3, 150],
        ["first-farmers", 11e3, 1e3],
    ];
    for (const [id, want, tol] of published) {
        const e = EVENTS.find((x) => x.id === id);
        if (!e) fail(`published ${id}`, "missing event");
        else near(`${id} against the published date`, e.ago, want, tol);
    }
}

// ---------- rock layers: the ICS chart (v2023/09), copied here on its own ----------
{
    const ics: [string, number, number][] = [
        ["cambrian", 538.8, 486.85], ["ordovician", 486.85, 443.1], ["silurian", 443.1, 419.62], ["devonian", 419.62, 358.86],
        ["carboniferous", 358.86, 298.9], ["permian", 298.9, 251.902], ["triassic", 251.902, 201.4], ["jurassic", 201.4, 143.1],
        ["cretaceous", 143.1, 66], ["paleogene", 66, 23.03], ["neogene", 23.03, 2.58], ["quaternary", 2.58, 0],
    ];
    for (const [id, from, to] of ics) {
        const l = LAYERS.find((x) => x.id === id);
        if (!l) fail(`layer ${id}`, "missing");
        else {
            near(`${id} older boundary`, l.from, from, 1e-9);
            near(`${id} younger boundary`, l.to, to, 1e-9);
        }
    }
    eq("layers are in time order, oldest first", LAYERS.map((l) => l.id).slice(1), ics.map((x) => x[0]));
    LAYERS.forEach((l, i) => {
        if (i > 0) near(`layer ${l.id} meets the one below`, LAYERS[i - 1].to, l.from, 0);
        ok(`layer ${l.id} has thickness`, l.from > l.to);
    });
    // each creature lives in exactly one layer, by the independent table; also by its own words
    const home: Record<string, string> = {
        stromatolite: "precambrian", dickinsonia: "precambrian", anomalocaris: "cambrian", haikouichthys: "cambrian", cameroceras: "ordovician",
        cooksonia: "silurian", dunkleosteus: "devonian", tiktaalik: "devonian", lepidodendron: "carboniferous", meganeura: "carboniferous",
        dimetrodon: "permian", eoraptor: "triassic", coelophysis: "triassic", plateosaurus: "triassic", stegosaurus: "jurassic",
        allosaurus: "jurassic", brachiosaurus: "jurassic", diplodocus: "jurassic", archaeopteryx: "jurassic", iguanodon: "cretaceous",
        spinosaurus: "cretaceous", velociraptor: "cretaceous", triceratops: "cretaceous", "t-rex": "cretaceous", titanoboa: "paleogene",
        gastornis: "paleogene", basilosaurus: "paleogene", megalodon: "neogene", "lucy-fossil": "neogene", smilodon: "quaternary", mammoth: "quaternary",
    };
    const seen = new Set<string>();
    for (const c of CREATURES) {
        ok(`${c.id} id unique`, !seen.has(c.id));
        seen.add(c.id);
        ok(`${c.id} span is ordered`, c.lo > 0 && c.lo <= c.hi);
        const inside = ics.filter(([, from, to]) => c.hi <= from && c.lo >= to).map((x) => x[0]);
        const wantLayer = c.hi > 538.8 ? "precambrian" : inside[0];
        eq(`${c.id} fits one ICS layer`, inside.length <= 1, true);
        eq(`${c.id} layer, by the ICS table`, layerOfCreature(c), wantLayer);
        eq(`${c.id} layer, by what we know`, layerOfCreature(c), home[c.id]);
        ok(`${c.id} has a source`, !!SOURCES[c.src] || c.src.startsWith("https://"));
        ok(`${c.id} layerOfSpan agrees`, layerOfSpan(c.lo, c.hi)?.id === wantLayer);
    }
    ok("a span across two layers has no layer", layerOfSpan(100, 150) === null);
    ok("every creature has a home on the list", CREATURES.every((c) => c.id in home));
}

// ---------- extinctions ----------
{
    const want = [
        ["ordovician", 444, 85],
        ["devonian", 372, 75],
        ["permian", 251.9, 95],
        ["triassic", 201.4, 80],
        ["cretaceous", 66, 75],
    ] as const;
    eq("five extinctions", EXTINCTIONS.length, 5);
    want.forEach(([id, ago, pct], i) => {
        const x = EXTINCTIONS[i];
        eq(`extinction ${i} id`, x.id, id);
        near(`${id} date`, x.ago, ago, 1);
        near(`${id} loss`, x.pct, pct, 10);
        ok(`${id} date inside range`, x.lo <= x.ago && x.ago <= x.hi);
        ok(`${id} loss inside range`, x.pctRange[0] <= x.pct && x.pct <= x.pctRange[1]);
        ok(`${id} has cause and victims`, x.cause.length > 10 && x.victims.length > 10);
    });
    ok("the Great Dying is the worst", EXTINCTIONS.every((x) => x.id === "permian" || x.pct < EXTINCTIONS.find((y) => y.id === "permian")!.pct));
    ok("extinction dates run old to new", EXTINCTIONS.every((x, i) => i === 0 || EXTINCTIONS[i - 1].ago > x.ago));
    // the extinction boundaries agree with the ICS chart
    near("end-Permian is the Triassic base", EXTINCTIONS[2].ago, 251.902, 0.05);
    near("end-Triassic is the Jurassic base", EXTINCTIONS[3].ago, 201.4, 0.05);
    near("end-Cretaceous is the Paleogene base", EXTINCTIONS[4].ago, 66, 0.05);
    near("end-Ordovician is the Silurian base", EXTINCTIONS[0].ago, 443.1, 1.5);
}

// ---------- the Stone Age and the human family ----------
{
    for (const s of STONE_ITEMS) {
        const p = STONE_PERIODS.find((x) => x.id === s.answer)!;
        ok(`${s.id} fits its period`, s.hi <= p.hi && s.lo >= p.lo, `${s.lo}..${s.hi} not in ${p.lo}..${p.hi}`);
        ok(`${s.id} ranges ordered`, s.lo <= s.hi);
        // later periods stay out of the Palaeolithic
        if (s.answer !== "palaeolithic") ok(`${s.id} is after the Palaeolithic`, s.hi <= 11.7e3);
        else ok(`${s.id} is older than the Mesolithic`, s.lo >= 11.7e3);
    }
    const wantPeriod: Record<string, string> = { handaxe: "palaeolithic", hearth: "palaeolithic", "chauvet-paint": "palaeolithic", antler: "mesolithic", canoe: "mesolithic", bow: "mesolithic", wheat: "neolithic", goat: "neolithic", gobekli: "neolithic", skara: "neolithic" };
    for (const s of STONE_ITEMS) eq(`${s.id} period by what we know`, s.answer, wantPeriod[s.id]);

    // years ago, as in the Smithsonian pages: [oldest, youngest]
    const table: Record<string, [number, number]> = {
        sahelanthropus: [7e6, 6e6], afarensis: [3.85e6, 2.95e6], paranthropus: [2.3e6, 1.2e6], habilis: [2.4e6, 1.4e6], erectus: [2.0e6, 110e3],
        floresiensis: [100e3, 50e3], neanderthalensis: [400e3, 40e3], denisovan: [200e3, 50e3], sapiens: [300e3, 0],
    };
    for (const h of HOMININS) {
        const t = table[h.id];
        ok(`${h.id} is in the table`, !!t);
        if (!t) continue;
        near(`${h.id} oldest`, h.hi, t[0], t[0] * 0.2);
        near(`${h.id} youngest`, h.lo, t[1], Math.max(t[1] * 0.2, 1));
        ok(`${h.id} span ordered`, h.hi > h.lo);
        ok(`${h.id} x on the page`, h.x >= 0 && h.x <= 100);
        if (h.parent) {
            const par = HOMININS.find((x) => x.id === h.parent);
            ok(`${h.id} parent exists`, !!par);
            if (par) ok(`${h.id} is no older than its parent`, h.hi <= par.hi, `${h.id} ${h.hi} older than ${par.id} ${par.hi}`);
        }
        // no loops: walk up and reach the root
        let cur: string | null = h.id;
        let steps = 0;
        while (cur && steps < 20) {
            cur = HOMININS.find((x) => x.id === cur)!.parent;
            steps++;
        }
        ok(`${h.id} reaches the root`, cur === null);
    }
    eq("one root", HOMININS.filter((h) => h.parent === null).length, 1);
    ok("sapiens is still alive", HOMININS.find((h) => h.id === "sapiens")!.lo === 0);
    // some species overlapped in time: sapiens and Neanderthals
    const s = HOMININS.find((h) => h.id === "sapiens")!;
    const n = HOMININS.find((h) => h.id === "neanderthalensis")!;
    ok("sapiens and Neanderthals overlapped", s.hi > n.lo && n.hi > s.lo);
}

// ---------- levels ----------
let wrongRejected = 0;
{
    const ids = new Set<string>();
    for (const l of LEVELS) {
        ok(`level ${l.id} id unique`, !ids.has(l.id));
        ids.add(l.id);
        ok(`${l.id} world exists`, WORLDS.some((w) => w.id === l.world));
        ok(`${l.id} has story and learned text`, l.story.length > 20 && l.learned.length > 20 && l.title.length > 3);
        // it can be solved with its own solution
        ok(`${l.id} is solvable`, solved(l, solutionAnswer(l)));
        // and it is not solved at the start
        ok(`${l.id} is not solved at the start`, !solved(l, startAnswer(l)));
        // a missing or wrong kind of answer is not a pass
        ok(`${l.id} rejects the wrong kind of answer`, !grade(l, { kind: l.kind === "quiz" ? "order" : "quiz", ids: [], picks: [] } as unknown as Answer).ok);
    }
    for (const w of WORLDS) ok(`world ${w.id} has levels`, LEVELS.filter((l) => l.world === w.id).length >= 4);
    // worlds appear in order
    const worldOrder = LEVELS.map((l) => l.world).filter((w, i, a) => i === 0 || a[i - 1] !== w);
    eq("worlds run in order", worldOrder, WORLDS.map((w) => w.id));

    for (const l of LEVELS.filter((x): x is QuizLevel => x.kind === "quiz")) {
        for (const [i, q] of l.questions.entries()) {
            ok(`${l.id} q${i + 1} has 3 different options`, new Set(q.options).size === 3 && q.options.every((o) => o.length > 1));
            ok(`${l.id} q${i + 1} answer is valid`, [0, 1, 2].includes(q.answer));
            ok(`${l.id} q${i + 1} has an explanation`, q.why.length > 10);
            // every wrong option fails the level, with the other questions right
            for (const wrong of ([0, 1, 2] as const).filter((o) => o !== q.answer)) {
                const picks = l.questions.map((qq) => qq.answer);
                picks[i] = wrong;
                if (grade(l, { kind: "quiz", picks }).ok) fail(`${l.id} q${i + 1} wrong ${wrong}`, "accepted a wrong answer");
                wrongRejected++;
            }
        }
        ok(`${l.id} answers are not all in the same place`, new Set(l.questions.map((q) => q.answer)).size > 1 || l.questions.length < 3);
    }
    // across the course, the right answer is in each position about equally often
    const pos = [0, 0, 0];
    for (const l of LEVELS) if (l.kind === "quiz") for (const q of l.questions) pos[q.answer]++;
    ok("right answers are spread over the 3 positions", Math.min(...pos) >= Math.max(...pos) / 2, JSON.stringify(pos));

    for (const l of LEVELS.filter((x): x is OrderLevel => x.kind === "order")) {
        const idsOf = l.items.map((i) => i.id);
        ok(`${l.id} has at least 5 cards`, l.items.length >= 5);
        eq(`${l.id} start is the same cards`, [...l.start].sort(), [...idsOf].sort());
        ok(`${l.id} start is muddled`, JSON.stringify(l.start) !== JSON.stringify(correctOrder(l)));
        // independent order: the master event list is oldest first, the extinction list is oldest first
        const master = l.items.every((i) => EVENTS.some((e) => e.id === i.id)) ? EVENTS.map((e) => e.id) : EXTINCTIONS.map((e) => e.id);
        eq(`${l.id} order against the master list`, correctOrder(l), master.filter((id) => idsOf.includes(id)));
        // moving one pair is not enough
        const sol = correctOrder(l);
        for (let i = 0; i + 1 < sol.length; i++) {
            const swapped = [...sol];
            [swapped[i], swapped[i + 1]] = [swapped[i + 1], swapped[i]];
            if (grade(l, { kind: "order", ids: swapped }).ok) fail(`${l.id} swap ${i}`, "accepted a swapped pair");
            wrongRejected++;
        }
        if (grade(l, { kind: "order", ids: [...sol].reverse() }).ok) fail(`${l.id} reversed`, "accepted the newest first order");
        if (grade(l, { kind: "order", ids: sol.slice(1) }).ok) fail(`${l.id} short`, "accepted a missing card");
        wrongRejected += 2;
    }

    let placeItems = 0;
    for (const l of LEVELS.filter((x): x is PlaceLevel => x.kind === "place")) {
        ok(`${l.id} has 4 or more events`, l.ids.length >= 4);
        ok(`${l.id} tolerance is fair`, l.tol >= 0.02 && l.tol <= 0.1, `${l.tol}`);
        const w = l.axis === "cal" ? CAL_WINDOWS.find((x) => x.id === l.win) : LOG_WINDOWS.find((x) => x.id === l.win);
        ok(`${l.id} window exists`, !!w);
        for (const id of l.ids) {
            const t = truePos(l, id);
            ok(`${l.id} ${id} sits inside the window`, t >= 0 && t <= 1, `pos ${t.toFixed(3)}`);
            ok(`${l.id} ${id} just inside the tolerance is right`, placeOk(l, id, t + l.tol * 0.95) && placeOk(l, id, t - l.tol * 0.95));
            ok(`${l.id} ${id} just outside the tolerance is wrong`, !placeOk(l, id, t + l.tol * 1.05) && !placeOk(l, id, t - l.tol * 1.05));
            wrongRejected += 2;
            ok(`${l.id} ${id} not placed is wrong`, !placeOk(l, id, undefined));
            placeItems++;
            // truePos agrees with an independent calculation
            if (l.axis === "cal") {
                const ago = EVENTS.find((e) => e.id === id)!.ago;
                const cw = CAL_WINDOWS.find((x) => x.id === l.win)!;
                const day = (365 * (UNIVERSE_AGE - ago)) / UNIVERSE_AGE;
                near(`${l.id} ${id} calendar place`, t, (day - cw.from) / (cw.to - cw.from), 1e-9);
            } else {
                const ago = EVENTS.find((e) => e.id === id)!.ago;
                const lw = LOG_WINDOWS.find((x) => x.id === l.win)!;
                near(`${l.id} ${id} log place`, t, (lw.hi - Math.log10(ago)) / (lw.hi - lw.lo), 1e-9);
            }
        }
        // the middle of the line is never a free pass
        const mid: Record<string, number> = Object.fromEntries(l.ids.map((id) => [id, 0.5]));
        ok(`${l.id} everything in the middle is wrong`, !grade(l, { kind: "place", at: mid }).ok);
        // every event on its own wrong place
        for (const id of l.ids) {
            const at = Object.fromEntries(l.ids.map((x) => [x, truePos(l, x)]));
            at[id] = at[id] + (at[id] > 0.5 ? -1 : 1) * (l.tol + 0.05);
            if (grade(l, { kind: "place", at }).ok) fail(`${l.id} off ${id}`, "accepted a wrong place");
            wrongRejected++;
        }
        // two events cannot both be right at the same spot unless their dates are close
        const sorted = [...l.ids].map((id) => truePos(l, id)).sort((a, b) => a - b);
        ok(`${l.id} events are not stacked`, sorted.every((v, i) => i === 0 || v - sorted[i - 1] > 0.02), JSON.stringify(sorted));
    }
    ok("there are place items", placeItems > 20);

    // independent answers for the sorting levels
    const dinoPeriod: Record<string, string> = {
        eoraptor: "triassic", coelophysis: "triassic", plateosaurus: "triassic", stegosaurus: "jurassic", allosaurus: "jurassic", diplodocus: "jurassic",
        brachiosaurus: "jurassic", archaeopteryx: "jurassic", iguanodon: "cretaceous", spinosaurus: "cretaceous", velociraptor: "cretaceous",
        triceratops: "cretaceous", "t-rex": "cretaceous",
    };
    const causeOf: Record<string, string> = { "c-ice": "ordovician", "c-oxygen": "devonian", "c-siberia": "permian", "c-pangaea": "triassic", "c-asteroid": "cretaceous" };
    for (const l of LEVELS.filter((x): x is AssignLevel => x.kind === "assign")) {
        const binIds = l.bins.map((b) => b.id);
        ok(`${l.id} bin ids unique`, new Set(binIds).size === binIds.length);
        ok(`${l.id} item ids unique`, new Set(l.items.map((i) => i.id)).size === l.items.length);
        ok(`${l.id} has at least 4 cards`, l.items.length >= 4);
        for (const it of l.items) {
            ok(`${l.id} ${it.id} belongs to a real bin`, binIds.includes(it.bin));
            // wrong places are turned away
            for (const b of binIds.filter((x) => x !== it.bin)) {
                if (assignOk(l, it.id, b)) fail(`${l.id} ${it.id} in ${b}`, "accepted a wrong place");
                wrongRejected++;
            }
            ok(`${l.id} ${it.id} right place accepted`, assignOk(l, it.id, it.bin));
            if (l.mode === "dino") eq(`${l.id} ${it.id} period by what we know`, it.bin, dinoPeriod[it.id]);
            if (l.mode === "cause") eq(`${l.id} ${it.id} cause`, it.bin, causeOf[it.id]);
            if (l.mode === "dig") {
                const c = CREATURES.find((x) => x.id === it.id)!;
                const inside = LAYERS.filter((y) => c.hi <= y.from && c.lo >= y.to);
                ok(`${l.id} ${it.id} sits in a layer on the page`, inside.some((y) => y.id === it.bin) || (it.bin === "precambrian" && c.hi > 538.8));
            }
            if (l.mode === "stone") eq(`${l.id} ${it.id} stone period`, it.bin, wantPeriodOf(it.id));
            if (l.mode === "tree") eq(`${l.id} ${it.id} goes on its own branch`, it.bin, it.id);
        }
        if (l.mode === "tree") eq(`${l.id} one branch per name`, new Set(l.items.map((i) => i.bin)).size, l.items.length);
        // each cube in a different level uses at least 2 bins
        ok(`${l.id} uses at least 2 bins`, new Set(l.items.map((i) => i.bin)).size >= 2);
        // everything in the first bin is not a pass
        const allFirst = Object.fromEntries(l.items.map((i) => [i.id, binIds[0]]));
        if (grade(l, { kind: "assign", put: allFirst }).ok) fail(`${l.id} all in one`, "accepted everything in one bin");
        wrongRejected++;
        // one card moved to a wrong bin
        const sol = solutionAnswer(l);
        if (sol.kind === "assign") {
            for (const it of l.items) {
                const other = binIds.find((b) => b !== it.bin)!;
                if (grade(l, { kind: "assign", put: { ...sol.put, [it.id]: other } }).ok) fail(`${l.id} one wrong ${it.id}`, "accepted one wrong card");
                wrongRejected++;
            }
        }
    }
    function wantPeriodOf(id: string) {
        return ({ handaxe: "palaeolithic", "chauvet-paint": "palaeolithic", antler: "mesolithic", bow: "mesolithic", canoe: "mesolithic", wheat: "neolithic", skara: "neolithic", gobekli: "neolithic", goat: "neolithic", hearth: "palaeolithic" } as Record<string, string>)[id];
    }
    // the dig levels use the rock-column order: younger layers on top
    for (const l of LEVELS.filter((x): x is AssignLevel => x.kind === "assign" && x.mode === "dig")) {
        const idx = l.bins.map((b) => LAYERS.findIndex((y) => y.id === b.id));
        ok(`${l.id} column has youngest on top`, idx.every((v, i) => i === 0 || v < idx[i - 1]), JSON.stringify(idx));
    }
    // hints say older or younger and never name the answer
    {
        const dig1 = LEVELS.find((l) => l.id === "dig-1") as AssignLevel;
        const dino1 = LEVELS.find((l) => l.id === "dino-1") as AssignLevel;
        ok("a hint for a fossil that is too old says dig lower", hintFor(dig1, "dickinsonia", "devonian").includes("Dig higher") === false && hintFor(dig1, "dunkleosteus", "cambrian").includes("Dig higher"));
        ok("a hint for a fossil that is too young says dig lower", hintFor(dig1, "dickinsonia", "devonian").includes("older than the Devonian") || hintFor(dig1, "dickinsonia", "devonian").includes("Dig lower"));
        ok("a hint for a period is earlier or later", hintFor(dino1, "t-rex", "triassic").includes("later") && hintFor(dino1, "eoraptor", "cretaceous").includes("earlier"));
        for (const l of LEVELS.filter((x): x is AssignLevel => x.kind === "assign")) {
            for (const it of l.items) for (const b of l.bins) if (b.id !== it.bin) ok(`hint ${l.id} ${it.id} does not name the answer`, !new RegExp(`\\b${l.bins.find((x) => x.id === it.bin)?.label ?? "###"}\\b`, "i").test(hintFor(l, it.id, b.id)));
        }
    }
    // there are all five interactive pieces
    ok("has calendar levels", LEVELS.some((l) => l.kind === "place" && l.axis === "cal"));
    ok("has log timeline levels", LEVELS.some((l) => l.kind === "place" && l.axis === "log"));
    ok("has dig levels", LEVELS.some((l) => l.kind === "assign" && l.mode === "dig"));
    ok("has family tree levels", LEVELS.some((l) => l.kind === "assign" && l.mode === "tree"));
    ok("has extinction levels", LEVELS.some((l) => l.id.startsWith("extinct")));
    ok("at least 32 levels", LEVELS.length >= 32, `${LEVELS.length}`);
}

// ---------- stars and saved progress ----------
{
    const quiz = LEVELS.find((l) => l.kind === "quiz")!;
    const assign = LEVELS.find((l) => l.kind === "assign")!;
    eq("no mistakes is 3 stars", starsFor(quiz, 0), 3);
    eq("one mistake is 3 stars", starsFor(quiz, 1), 3);
    eq("two mistakes is 2 stars", starsFor(quiz, 2), 2);
    eq("many mistakes is 1 star", starsFor(quiz, 9), 1);
    eq("a few drops in the wrong place is 2 stars", starsFor(assign, 3), 2);
    eq("a lot of wrong drops is 1 star", starsFor(assign, 8), 1);
    eq("empty progress", parseProgress(null), emptyProgress());
    eq("broken json", parseProgress("{nope"), emptyProgress());
    eq("a number is not progress", parseProgress("5"), emptyProgress());
    eq("unknown levels are dropped", parseProgress(JSON.stringify({ done: { nope: 3 } })).done, {});
    eq("bad stars are dropped", parseProgress(JSON.stringify({ done: { [quiz.id]: 9 } })).done, {});
    eq("fractions are dropped", parseProgress(JSON.stringify({ done: { [quiz.id]: 2.5 } })).done, {});
    eq("good progress is kept", parseProgress(JSON.stringify({ done: { [quiz.id]: 2 }, sound: true })), { done: { [quiz.id]: 2 }, sound: true });
    eq("stars add up", totalStars({ done: { a: 3, b: 2 }, sound: false }), 5);
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
const kinds = (k: string) => LEVELS.filter((l) => l.kind === k).length;
console.log(
    `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds (${kinds("quiz")} quiz, ${kinds("order")} order, ${kinds("place")} calendar and log, ${kinds("assign")} dig, dinosaur, tree and sort) are solvable and none is solved at the start. ` +
        `${EVENTS.length} events are oldest first and inside their source ranges, ${dateChecks} calendar dates match JavaScript's Date, ${logChecks} log positions match, ${CREATURES.length} fossils fit ${LAYERS.length} ICS layers, ${wrongRejected} wrong answers rejected (${checks} checks)`,
);
