// Checks History Time Machine: date sums (no year 0), centuries, the timeline ruler, every event, every level
// (solvable, not solved at the start, wrong answers rejected), the "at the same time" facts, the myth list and the text rules.
// Run with: npm run test:history
import { ERAS, EVENTS, SOURCES, ago, eventById, rangeOf } from "./data";
import { REF_YEAR, agoLabel, centuryName, centuryOf, isYear, nextYear, ordinal, spanLabel, toLine, yearLabel, yearsBetween } from "./dates";
import { closerTo, earnedStamps, emptyProgress, expectedYears, grade, happenedTogether, parseProgress, solutionAnswer, sortedByDate, startAnswer, starsFor, STAMPS, type Answer } from "./game";
import { LEVELS, centuryQuestion, levelsOf, type Level } from "./levels";
import { ANCHORS, MAX_ZOOM, TOTAL, camFor, clampCam, deepPos, fromPos, layoutMarkers, posToLine, ticksFor, toPos, zoomCam } from "./timeline";

let failed = 0;
const problems: string[] = [];
const fail = (where: string, msg: string) => {
    failed++;
    if (problems.length < 40) problems.push(`✗ ${where}: ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const yes = (name: string, cond: boolean, detail = "") => {
    if (!cond) fail(name, detail || "was false");
};

// ---------- date sums, checked by counting one year at a time ----------
const stepCount = (a: number, b: number) => {
    let n = 0;
    let y = a;
    const dir = a <= b ? 1 : -1;
    if (dir === 1) while (y !== b) { y = y === -1 ? 1 : y + 1; n++; }
    else while (y !== b) { y = y === 1 ? -1 : y - 1; n--; }
    return n;
};
let sums = 0;
{
    eq("50 BCE to 50 CE is 99 years", yearsBetween(-50, 50), 99);
    eq("1 BCE to 1 CE is 1 year", yearsBetween(-1, 1), 1);
    eq("the same year is 0", yearsBetween(1969, 1969), 0);
    eq("Great Pyramid to Moon landing", yearsBetween(-2560, 1969), 4528);
    eq("1 to 100 CE", yearsBetween(1, 100), 99);
    eq("Colosseum to 2025", yearsBetween(80, 2025), 1945);
    eq("10 BCE back to 20 BCE", yearsBetween(-10, -20), -10);
    eq("year after 1 BCE", nextYear(-1), 1);
    eq("year after 5 BCE is 4 BCE", nextYear(-5), -4);
    eq("year after 1999", nextYear(1999), 2000);
    yes("0 is not a year", !isYear(0) && isYear(-1) && isYear(1) && !isYear(1.5));
    for (let a = -260; a <= 260; a += 7) {
        if (a === 0) continue;
        for (let b = -260; b <= 260; b += 11) {
            if (b === 0) continue;
            sums++;
            if (yearsBetween(a, b) !== stepCount(a, b)) fail("year sum by counting", `${a} to ${b}: got ${yearsBetween(a, b)}, counted ${stepCount(a, b)}`);
        }
    }
}

// ---------- centuries ----------
let centuries = 0;
{
    const indep = (y: number) => (y > 0 ? Math.floor((y - 1) / 100) + 1 : Math.floor((-y - 1) / 100) + 1);
    for (let y = -2600; y <= 2100; y++) {
        if (y === 0) continue;
        centuries++;
        if (centuryOf(y) !== indep(y)) fail("century number", `${y}: got ${centuryOf(y)}, want ${indep(y)}`);
    }
    const table: [number, string][] = [
        [1, "1st century CE"], [100, "1st century CE"], [101, "2nd century CE"], [1700, "17th century CE"], [1701, "18th century CE"], [1776, "18th century CE"],
        [1800, "18th century CE"], [1999, "20th century CE"], [2000, "20th century CE"], [2001, "21st century CE"], [1492, "15th century CE"], [80, "1st century CE"],
        [-1, "1st century BCE"], [-44, "1st century BCE"], [-100, "1st century BCE"], [-101, "2nd century BCE"], [-221, "3rd century BCE"], [-776, "8th century BCE"],
        [-2560, "26th century BCE"], [-1100, "11th century BCE"],
    ];
    for (const [y, name] of table) eq(`century name of ${y}`, centuryName(y), name);
    const ords: [number, string][] = [[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [11, "11th"], [12, "12th"], [13, "13th"], [21, "21st"], [22, "22nd"], [23, "23rd"], [101, "101st"], [111, "111th"], [112, "112th"]];
    for (const [n, o] of ords) eq(`ordinal ${n}`, ordinal(n), o);
    // the question builder: three different options, the right one named by the table above
    for (const y of [-2560, -776, -221, -44, -1, 1, 80, 100, 101, 105, 1041, 1405, 1492, 1519, 1700, 1776, 2000]) {
        const q = centuryQuestion("x", y);
        eq(`century question ${y} has 3 different options`, new Set(q.options).size, 3);
        eq(`century question ${y} right option`, q.options[q.answer], `${ordinal(indep(y))} century ${y < 0 ? "BCE" : "CE"}`);
    }
}

// ---------- labels ----------
{
    eq("label Great Pyramid", yearLabel(-2560, true), "c. 2560 BCE");
    eq("label Moon landing", yearLabel(1969), "1969 CE");
    eq("label 44 BCE", yearLabel(-44), "44 BCE");
    eq("label deep date", yearLabel(ago(32000), true), "about 32,000 years ago");
    eq("label millions", agoLabel(2.6e6), "2.6 million years ago");
    eq("label billions", agoLabel(13.8e9), "13.8 billion years ago");
    eq("label 3 million", agoLabel(3e6), "3 million years ago");
    eq("span label BCE", spanLabel(-1600, -1046, true), "c. 1600 to 1046 BCE");
    eq("span label across", spanLabel(-50, 50), "50 BCE to 50 CE");
    eq("span label CE", spanLabel(618, 907), "618 to 907 CE");
}

// ---------- the timeline ruler ----------
let ruler = 0;
{
    eq("ruler starts at 0", toPos(-3000000), 0);
    eq("ruler ends at the end", toPos(REF_YEAR), TOTAL);
    eq("anchors rise", ANCHORS.every((a, i) => i === 0 || (a[0] > ANCHORS[i - 1][0] && a[1] > ANCHORS[i - 1][1])), true);
    const years: number[] = [];
    for (let y = -3000000; y < -100000; y += 9973) years.push(y);
    for (let y = -100000; y < -1000; y += 211) years.push(y);
    for (let y = -1000; y <= REF_YEAR; y += 1) if (y !== 0) years.push(y);
    let prev = -1;
    for (const y of years) {
        const p = toPos(y);
        ruler++;
        if (!(p > prev)) fail("ruler is increasing", `${y} gives ${p}, not more than ${prev}`);
        prev = p;
        if (Math.abs(posToLine(p) - toLine(y)) > 1e-6 * Math.max(1, Math.abs(y))) fail("ruler can be reversed", `${y}: back to ${posToLine(p)}`);
        if (fromPos(p) !== y) fail("ruler round trip", `${y} gives ${fromPos(p)}`);
    }
    // each stretch is finer than the one before it
    const dens = ANCHORS.slice(1).map((a, i) => (a[1] - ANCHORS[i][1]) / (a[0] - ANCHORS[i][0]));
    yes("ruler is finer towards today", dens.every((d, i) => i === 0 || d > dens[i - 1]), JSON.stringify(dens));
    yes("last two centuries get plenty of room", toPos(2025) - toPos(1800) >= 300);
    yes("the Moon landing and the web are far enough apart to tell apart at full zoom", (toPos(1991) - toPos(1969)) * (MAX_ZOOM / TOTAL) * 700 > 100);
    // camera
    const c0 = clampCam({ k: 1, c: 5000 });
    eq("camera stays inside at k=1", [c0.k, c0.c], [1, TOTAL / 2]);
    const z = zoomCam({ k: 4, c: 1300 }, 2, 0.25);
    const before = 1300 - TOTAL / 4 / 2 + 0.25 * (TOTAL / 4);
    const after = z.c - TOTAL / z.k / 2 + 0.25 * (TOTAL / z.k);
    yes("zoom keeps the point under the finger", Math.abs(before - after) < 1e-9, `${before} vs ${after}`);
    eq("zoom has a limit", zoomCam({ k: MAX_ZOOM, c: 1000 }, 3, 0.5).k, MAX_ZOOM);
    const cf = camFor(1900, 2000);
    yes("camFor shows the years asked for", cf.c - TOTAL / cf.k / 2 <= toPos(1900) && cf.c + TOTAL / cf.k / 2 >= toPos(2000));
    // ticks
    for (const cam of [{ k: 1, c: TOTAL / 2 }, { k: 3, c: 400 }, { k: 8, c: 1500 }, { k: 20, c: 2300 }, { k: 60, c: 2500 }, { k: 60, c: 1250 }]) {
        const w = TOTAL / cam.k;
        const p0 = cam.c - w / 2;
        const p1 = cam.c + w / 2;
        const px = 800 / w;
        const ts = ticksFor(p0, p1, px);
        yes(`ticks exist at k=${cam.k}`, ts.length >= 2 && ts.length <= 40, `${ts.length} ticks`);
        yes(`ticks sorted and inside the view at k=${cam.k}`, ts.every((t, i) => t.pos >= p0 - 1e-6 && t.pos <= p1 + 1e-6 && (i === 0 || t.pos > ts[i - 1].pos)));
        yes(`ticks are not crowded at k=${cam.k}`, ts.every((t, i) => i === 0 || (t.pos - ts[i - 1].pos) * px >= 30), "two labels closer than 30px");
        yes(`no tick for the year 0 at k=${cam.k}`, ts.every((t) => t.year !== 0 && t.label.length > 0));
    }
    // markers
    const items = EVENTS.map((e) => ({ id: e.id, pos: toPos(e.year), prio: e.prio }));
    for (const px of [0.2, 1, 5, 40]) {
        const out = layoutMarkers(items, px, 60, 3);
        for (let lane = 0; lane < 3; lane++) {
            const ps = out.filter((m) => m.lane === lane).map((m) => m.pos);
            yes(`markers do not overlap at ${px}px per unit`, ps.every((p, i) => i === 0 || (p - ps[i - 1]) * px >= 60 - 1e-9));
        }
    }
    const few = layoutMarkers(items, 0.2, 60, 3).length;
    const many = layoutMarkers(items, 40, 60, 3).length;
    yes("zooming in shows more markers", many > few, `${few} then ${many}`);
    yes("the best markers survive when crowded", layoutMarkers(items, 0.2, 60, 3).some((m) => eventById(m.id).prio === 3));
    yes("deep-time ruler rises with age", deepPos(1) < deepPos(1000) && deepPos(1000) < deepPos(66e6) && deepPos(66e6) < deepPos(13.8e9) && deepPos(13.8e9) <= 1);
}

// ---------- events ----------
let datedEvents = 0;
{
    const ids = new Set<string>();
    for (const e of EVENTS) {
        if (ids.has(e.id)) fail("event ids are unique", e.id);
        ids.add(e.id);
        datedEvents++;
        yes(`${e.id} has a real year`, isYear(Math.round(e.year)) && e.year <= REF_YEAR);
        if (e.end !== undefined) yes(`${e.id} range runs forwards`, toLine(e.end) >= toLine(e.year) && e.end <= REF_YEAR);
        yes(`${e.id} has a source tag`, e.src in SOURCES && SOURCES[e.src].url.startsWith("https://"));
        yes(`${e.id} has an era`, ERAS.some((x) => x.id === e.era));
        yes(`${e.id} has text and a place`, e.text.length > 10 && e.where.length > 1 && e.title.length > 2);
        if (e.year < -10000 && e.era !== "deep") yes(`${e.id} (before 10,000 BCE) is marked as approximate`, !!e.approx);
    }
    for (const era of ERAS) yes(`${era.id} has events`, EVENTS.filter((e) => e.era === era.id).length >= 2);
    // dates typed again from the reference works
    const truth: Record<string, number> = {
        "great-pyramid": -2560, mohenjo: -2500, writing: -3300, hammurabi: -1754, "rosetta-made": -196, "rosetta-found": 1799, "hieroglyphs-read": 1822, "cleopatra-dies": -30,
        qin: -221, paper: 105, "movable-type": 1041, parthenon: -447, colosseum: 80, caesar: -44, augustus: -27, "rome-falls": 476, olympics: -776, "athens-democracy": -508,
        tenochtitlan: 1325, "machu-picchu": 1450, "mansa-musa": 1324, genghis: 1206, "magna-carta": 1215, kublai: 1271, "black-death": 1347, "zheng-he": 1405,
        columbus: 1492, "da-gama": 1498, magellan: 1519, "tenochtitlan-falls": 1521, gutenberg: 1450, "mona-lisa": 1503, copernicus: 1543, galileo: 1609, watt: 1769,
        railway: 1830, telegraph: 1844, "light-bulb": 1879, wright: 1903, ww1: 1914, ww2: 1939, un: 1945, sputnik: 1957, gagarin: 1961, "moon-landing": 1969,
        "berlin-wall": 1989, "web-public": 1991, "web-proposal": 1989, iphone: 2007, haiti: 1804, "slave-ban-uk": 1807, "slavery-ends-us": 1865, lanse: 1000, "hagia-sophia": 537,
        algebra: 820, caral: -2600, maya: 250, cahokia: 1050, "sa-election": 1994, arpanet: 1969, eniac: 1946,
    };
    for (const [id, y] of Object.entries(truth)) eq(`date of ${id}`, eventById(id).year, y);
    eq("the Maya Classic Period ends about 900", eventById("maya").end, 900);
    eq("the mammoths lived until about 2000 BCE", eventById("mammoths").end, -2000);
    eq("WWI ends in 1918", eventById("ww1").end, 1918);
    eq("WWII ends in 1945", eventById("ww2").end, 1945);
    eq("Genghis Khan's reign ends 1227", eventById("genghis").end, 1227);
    eq("Chauvet is about 32,000 years ago", eventById("chauvet").year, REF_YEAR - 32000);
    eq("the dinosaurs ended 66 million years ago", eventById("dinos-end").year, REF_YEAR - 66e6);
    eq("Homo sapiens 300,000 years ago", eventById("sapiens").year, REF_YEAR - 300000);
    // the world, not only Europe
    const where = EVENTS.map((e) => e.where).join("|");
    for (const place of ["China", "Indus", "Mali", "Peru", "Mexico", "Egypt", "Cambodia", "Korea", "Southern Africa", "Haiti", "Mongolia", "India", "Morocco", "Baghdad", "Newfoundland", "Turkey"]) yes(`events cover ${place}`, where.includes(place));
    yes("every era has a guide and 4 facts or more", ERAS.every((e) => e.guide.name && e.facts.length >= 4 && e.stamp));
    yes("13 eras", ERAS.length === 13);
}

// ---------- levels ----------
const wrongAnswers = (l: Level): Answer[] => {
    const good = solutionAnswer(l);
    const out: Answer[] = [];
    if (l.kind === "place" && good.kind === "place") {
        for (const id of l.ids) {
            for (const shift of [2 * l.tol + 1, -(2 * l.tol + 1)]) out.push({ kind: "place", at: { ...good.at, [id]: eventById(id).year + shift } });
            const rest = { ...good.at };
            delete rest[id];
            out.push({ kind: "place", at: rest });
        }
        // two cards swapped
        const [a, b] = l.ids;
        out.push({ kind: "place", at: { ...good.at, [a]: eventById(b).year, [b]: eventById(a).year } });
    } else if (l.kind === "order" && good.kind === "order") {
        out.push({ kind: "order", ids: [...good.ids].reverse() });
        for (let i = 0; i + 1 < good.ids.length; i++) {
            const s = [...good.ids];
            [s[i], s[i + 1]] = [s[i + 1], s[i]];
            out.push({ kind: "order", ids: s });
        }
    } else if (l.kind === "chain" && good.kind === "chain") {
        out.push({ kind: "chain", order: [...good.order].reverse() });
        for (let i = 0; i + 1 < good.order.length; i++) {
            const s = [...good.order];
            [s[i], s[i + 1]] = [s[i + 1], s[i]];
            out.push({ kind: "chain", order: s });
        }
    } else if (l.kind === "quiz" && good.kind === "quiz") {
        l.questions.forEach((q, i) => {
            q.options.forEach((_, o) => {
                if (o === q.answer) return;
                const picks = [...good.picks];
                picks[i] = o;
                out.push({ kind: "quiz", picks });
            });
            const none = [...good.picks];
            none[i] = -1;
            out.push({ kind: "quiz", picks: none });
        });
    } else if (l.kind === "number" && good.kind === "number") {
        l.questions.forEach((_, i) => {
            for (const d of [1, -1, 2]) {
                const values = [...good.values];
                values[i] = (values[i] as number) + d;
                out.push({ kind: "number", values });
            }
            const blank = [...good.values];
            blank[i] = null;
            out.push({ kind: "number", values: blank });
        });
    } else if (l.kind === "same") {
        for (const o of l.options) if (o !== l.answer) out.push({ kind: "same", pick: o });
        out.push({ kind: "same", pick: null });
    } else if (l.kind === "sort" && good.kind === "sort") {
        for (const it of l.items) for (const b of l.bins) if (b.id !== it.bin) out.push({ kind: "sort", bins: { ...good.bins, [it.id]: b.id } });
    } else if (l.kind === "judge" && good.kind === "judge") {
        l.claims.forEach((c, i) => out.push({ kind: "judge", says: { ...good.says, [i]: !c.fact } }));
    }
    return out;
};

let rejected = 0;
let solvable = 0;
{
    const ids = new Set<string>();
    const kinds = new Set<string>();
    for (const l of LEVELS) {
        if (ids.has(l.id)) fail("level ids are unique", l.id);
        ids.add(l.id);
        kinds.add(l.kind);
        yes(`${l.id} era exists`, ERAS.some((e) => e.id === l.era));
        yes(`${l.id} has story, hint and learned text`, l.story.length > 10 && l.hint.length > 5 && l.learned.length > 10);
        yes(`${l.id} not solved at the start`, !grade(l, startAnswer(l)).ok);
        const sol = grade(l, solutionAnswer(l));
        yes(`${l.id} solvable`, sol.ok && sol.right === sol.total, JSON.stringify(sol));
        if (sol.ok) solvable++;
        const bad = wrongAnswers(l);
        yes(`${l.id} has wrong answers to try`, bad.length >= 2);
        for (const w of bad) {
            if (grade(l, w).ok) fail(`${l.id} wrong answer accepted`, JSON.stringify(w));
            else rejected++;
        }
        // kind-specific shape
        if (l.kind === "place") {
            yes(`${l.id} cards lie inside the ruler`, l.ids.every((id) => eventById(id).year > l.lo && eventById(id).year < l.hi));
            const ys = l.ids.map((id) => toLine(eventById(id).year)).sort((a, b) => a - b);
            yes(`${l.id} cards are further apart than twice the tolerance`, ys.every((y, i) => i === 0 || y - ys[i - 1] > 2 * l.tol), `tol ${l.tol}`);
            yes(`${l.id} tolerance is under a tenth of the ruler`, l.tol * 10 <= l.hi - l.lo);
            yes(`${l.id} no card in the start position`, l.ids.length >= 3);
        }
        if (l.kind === "order") {
            const want = sortedByDate(l.ids);
            yes(`${l.id} start is the same cards`, [...l.start].sort().join() === [...l.ids].sort().join());
            yes(`${l.id} start is not in order`, l.start.join() !== want.join());
            const ys = want.map((id) => toLine(eventById(id).year));
            yes(`${l.id} no two cards share a date`, ys.every((y, i) => i === 0 || y > ys[i - 1]));
            yes(`${l.id} has 4 cards or more`, l.ids.length >= 4);
            // order by an independent method: bubble sort by dates
            const b = [...l.ids];
            for (let i = 0; i < b.length; i++) for (let j = 0; j + 1 < b.length - i; j++) if (toLine(eventById(b[j]).year) > toLine(eventById(b[j + 1]).year)) [b[j], b[j + 1]] = [b[j + 1], b[j]];
            eq(`${l.id} order agrees with a bubble sort`, want, b);
        }
        if (l.kind === "chain") {
            yes(`${l.id} start is a shuffle`, [...l.start].sort().join() === l.steps.map((_, i) => i).join() && l.start.some((n, i) => n !== i));
            yes(`${l.id} steps differ`, new Set(l.steps).size === l.steps.length && l.steps.length >= 4);
        }
        if (l.kind === "quiz") {
            for (const q of l.questions) {
                yes(`${l.id} quiz has 3 different options`, q.options.length === 3 && new Set(q.options).size === 3, q.q);
                yes(`${l.id} quiz answer is valid`, Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, q.q);
                yes(`${l.id} quiz explains itself`, q.why.length > 8);
            }
        }
        if (l.kind === "number") {
            for (const q of l.questions) {
                const from = typeof q.from === "string" ? eventById(q.from).year : q.from;
                const to = typeof q.to === "string" ? eventById(q.to).year : q.to;
                eq(`${l.id} "${q.prompt}" by counting`, expectedYears(q.from, q.to), stepCount(from, to));
            }
        }
        if (l.kind === "same") {
            yes(`${l.id} has 3 different options`, l.options.length === 3 && new Set(l.options).size === 3 && l.options.includes(l.answer));
            const hits = l.options.filter((o) => happenedTogether(l.anchor, o, l.slack));
            eq(`${l.id} only the answer happened at the same time`, hits, [l.answer]);
            // typed again with plain numbers
            const a = rangeOf(eventById(l.anchor));
            for (const o of l.options) {
                const r = rangeOf(eventById(o));
                const overlap = toLine(a[0]) <= toLine(r[1]) + l.slack && toLine(r[0]) <= toLine(a[1]) + l.slack;
                eq(`${l.id}: ${o} overlap by hand`, overlap, o === l.answer);
            }
        }
        if (l.kind === "sort") {
            yes(`${l.id} has 5 items or more`, l.items.length >= 5);
            yes(`${l.id} uses every bin`, l.bins.every((b) => l.items.some((it) => it.bin === b.id)));
            yes(`${l.id} item ids are unique`, new Set(l.items.map((i) => i.id)).size === l.items.length);
            yes(`${l.id} item bins exist`, l.items.every((it) => l.bins.some((b) => b.id === it.bin)));
        }
        if (l.kind === "judge") {
            yes(`${l.id} has facts and myths`, l.claims.some((c) => c.fact) && l.claims.some((c) => !c.fact) && l.claims.length >= 4);
        }
    }
    for (const k of ["place", "order", "chain", "quiz", "number", "same", "sort", "judge"]) yes(`there is a ${k} level`, kinds.has(k));
    yes("at least 30 levels", LEVELS.length >= 30, `${LEVELS.length}`);
    yes("at least 30 wrong answers rejected", rejected >= 30, `${rejected}`);
    for (const era of ERAS) yes(`${era.id} has 2 or more activities`, levelsOf(era.id).length >= 2);
}

// ---------- same-time facts and the myth list ----------
{
    const m = eventById("mammoths");
    const p = eventById("great-pyramid");
    yes("mammoths still lived when the Great Pyramid was built", toLine(m.year) <= toLine(p.year) && toLine(m.end!) >= toLine(p.year));
    yes("mammoths lived until about 4,000 years ago (2000 BCE)", yearsBetween(m.end!, REF_YEAR) >= 3990 && yearsBetween(m.end!, REF_YEAR) <= 4030);
    yes("the Colosseum is not in the mammoth range", eventById("colosseum").year > m.end!);
    yes("Mansa Musa's trip and Tenochtitlan are 1 year apart", Math.abs(eventById("tenochtitlan").year - eventById("mansa-musa").year) === 1);
    yes("Magna Carta falls inside Genghis Khan's reign", eventById("magna-carta").year >= eventById("genghis").year && eventById("magna-carta").year <= eventById("genghis").end!);
    yes("the Han dynasty ran at the time of the Colosseum", eventById("han").year < 80 && eventById("han").end! > 80);
    // Cleopatra counted by stepping one year at a time
    eq("pyramid to Cleopatra", stepCount(-2560, -30), 2530);
    eq("Cleopatra to Moon landing", stepCount(-30, 1969), 1998);
    yes("Cleopatra is closer to the Moon landing than to the pyramid", closerTo("cleopatra-dies", "moon-landing", "great-pyramid"));
    yes("Cleopatra is not closer to the pyramid than to the Moon", !closerTo("cleopatra-dies", "great-pyramid", "moon-landing"));

    const myths: [string, boolean][] = [
        ["Stone Age people and dinosaurs lived at the same time.", false],
        ["Stone Age people painted pictures on cave walls.", true],
        ["All Stone Age people lived in caves.", false],
        ["People used fire long before farming began.", true],
        ["Napoleon was unusually short.", false],
        ["Cleopatra lived closer in time to the Moon landing than to the building of the Great Pyramid.", true],
        ["The Rosetta Stone was found in 1799.", true],
        ["The Great Pyramid was built by slaves.", false],
        ["You can easily see the Great Wall from the Moon.", false],
        ["The Great Wall is one wall built by one emperor.", false],
        ["People in China made paper long before Europe did.", true],
        ["Printing with movable type began in Song China.", true],
        ["Vikings wore helmets with horns.", false],
        ["People in the Middle Ages thought the Earth was flat.", false],
        ["Mansa Musa gave away a great deal of gold on his journey to Mecca.", true],
        ["The Black Death reached Europe in the 1300s.", true],
    ];
    const claims = LEVELS.flatMap((l) => (l.kind === "judge" ? l.claims : []));
    eq("the myth list has the claims we checked", claims.map((c) => c.text), myths.map((x) => x[0]));
    for (const [text, fact] of myths) eq(`myth answer: ${text}`, claims.find((c) => c.text === text)?.fact, fact);
    for (const c of claims) if (c.calc) yes("a 'closer to' claim holds", closerTo(c.calc.anchor, c.calc.near, c.calc.far) === c.fact);
    yes("1799 matches the Rosetta Stone claim", eventById("rosetta-found").year === 1799);
    yes("Black Death 1347 is in the 14th century", centuryOf(eventById("black-death").year) === 14);
}

// ---------- text rules ----------
let sentences = 0;
{
    const strings: string[] = [];
    const walk = (v: unknown, key = "") => {
        if (typeof v === "string") {
            if (!["id", "era", "kind", "bin", "src", "color", "emoji", "anchor", "answer"].includes(key)) strings.push(v);
        } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
        else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
    };
    walk(ERAS);
    walk(EVENTS);
    walk(LEVELS);
    for (const s of strings) {
        if (/[\u2014\u2013]/.test(s)) fail("no long dashes in text", s);
        if (/\s{2,}/.test(s) || s !== s.trim()) fail("clean spacing", JSON.stringify(s));
        if (/\r/.test(s)) fail("LF only", s);
        for (const sentence of s.split(/(?<=[.!?])\s+/)) {
            sentences++;
            const words = sentence.split(/\s+/).filter(Boolean).length;
            if (words > 24) fail("short sentences", `${words} words: ${sentence}`);
        }
    }
    yes("a good amount of text was checked", strings.length > 400, `${strings.length}`);
}

// ---------- progress and stamps ----------
{
    const p = emptyProgress();
    eq("no stamps at the start", earnedStamps(p), []);
    for (const l of levelsOf("egypt")) p.done[l.id] = 3;
    eq("finishing an era gives its stamp", earnedStamps(p), ["era-egypt"]);
    for (const l of LEVELS) p.done[l.id] = 1;
    yes("finishing everything gives every stamp but the traveller", earnedStamps(p).length === STAMPS.length - 1, `${earnedStamps(p).length}`);
    p.visited = ERAS.map((e) => e.id);
    eq("visiting every era completes the passport", earnedStamps(p).length, STAMPS.length);
    eq("16 stamps", STAMPS.length, 16);
    eq("stamp ids are unique", new Set(STAMPS.map((s) => s.id)).size, STAMPS.length);
    eq("stars: first try", starsFor(1), 3);
    eq("stars: third try", starsFor(3), 2);
    eq("stars: many tries", starsFor(9), 1);
    const loaded = parseProgress(JSON.stringify({ done: { "egypt-sort": 2, nope: 3, "egypt-same": 9 }, visited: ["egypt", "mars"], sound: false }));
    eq("a saved game keeps good data only", [loaded.done, loaded.visited, loaded.sound], [{ "egypt-sort": 2 }, ["egypt"], false]);
    eq("a broken save starts fresh", parseProgress("{not json"), emptyProgress());
    eq("no save starts fresh", parseProgress(null), emptyProgress());
}

for (const p of problems) console.log(p);
if (failed) {
    console.log(`${failed} problem${failed === 1 ? "" : "s"} found`);
    process.exit(1);
}
console.log(
    `all good: ${LEVELS.length} levels in ${ERAS.length} eras are solvable (${solvable}), none solved at the start, ${rejected} wrong answers rejected, ${datedEvents} events dated and sourced, ` +
        `${ruler} timeline years round-trip, ${sums} year sums and ${centuries} centuries match counting, ${sentences} sentences are short`,
);
