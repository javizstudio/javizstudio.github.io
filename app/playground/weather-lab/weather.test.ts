// Checks Weather Lab: the science rules against textbook values and independent calculations, and every level:
// solvable, not solved at the start, wrong answers rejected, and the text is short and plain.
// Run with: npm run test:weather
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CLOUD_NAMES, LEVELS, WORLDS } from "./data";
import {
    BOIL_C, COOLING_PER_KM, MELT_C, RAINBOW_COLOURS, SOCK_FULL_KMH, SPEED_OF_SOUND, FORECASTS, GEAR, airTempAt, cToF, cycleState, forecastFor, fToC, kidKm, lightningKm, outfitFor, outfitOk,
    pinwheelTurnsPerSecond, rainbowVisible, sockExtension, solved, startControls, thunderDelaySeconds, waterState, windScale,
    type Clues, type Controls, type DialLevel, type Forecast, type Level,
} from "./weather";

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

// ---------- water states (0 and 100 °C at sea level) ----------
{
    const table: [number, string][] = [[-273, "ice"], [-40, "ice"], [-1, "ice"], [-0.001, "ice"], [0, "melting"], [0.001, "water"], [1, "water"], [37, "water"], [99, "water"], [99.999, "water"], [100, "boiling"], [100.001, "steam"], [101, "steam"], [130, "steam"], [500, "steam"]];
    for (const [t, want] of table) eq(`water at ${t} °C`, waterState(t), want);
    eq("melting point is 0 and boiling point is 100", [MELT_C, BOIL_C], [0, 100]);
}
// ---------- °C and °F ----------
{
    const known: [number, number][] = [[-40, -40], [0, 32], [100, 212], [37, 98.6], [20, 68], [30, 86], [-17.7777777778, 0], [25, 77], [10, 50], [-10, 14], [15, 59], [35, 95]];
    for (const [c, f] of known) {
        near(`${c} °C is ${f} °F`, cToF(c), f, 1e-6);
        near(`${f} °F is ${c} °C`, fToC(f), c, 1e-6);
    }
    let n = 0;
    for (let c = -60; c <= 60; c += 0.5) {
        near(`F = C × 9/5 + 32 at ${c}`, cToF(c), c * 1.8 + 32, 1e-9); // 1.8 is an independent way to write 9/5
        near(`round trip at ${c}`, fToC(cToF(c)), c, 1e-9);
        n++;
        if (cToF(c + 1) - cToF(c) < 1.79 || cToF(c + 1) - cToF(c) > 1.81) fail("one °C step is 1.8 °F", `at ${c}`);
    }
    eq("-40 is the same in both", cToF(-40) === -40, true);
    near("air cools 6.5 °C per km", airTempAt(20, 2000), 7, 1e-9);
    near("sea level is unchanged", airTempAt(15, 0), 15, 0);
    eq("cooling constant", COOLING_PER_KM, 6.5);
    eq("higher is colder", [0, 500, 1000, 3000, 8000].every((m, i, a) => i === 0 || airTempAt(20, m) < airTempAt(20, a[i - 1])), true);
    void n;
}
// ---------- lightning and thunder ----------
{
    eq("speed of sound", SPEED_OF_SOUND, 343);
    near("3 seconds is about 1 km", lightningKm(3), 1.029, 1e-9);
    near("0 seconds is right on top of you", lightningKm(0), 0, 0);
    near("10 seconds", lightningKm(10), 3.43, 1e-9);
    for (let s = 3; s <= 60; s++) {
        near(`the divide-by-3 rule at ${s} s`, kidKm(s), lightningKm(s), lightningKm(s) * 0.03);
        near(`distance and delay are inverse at ${s} s`, thunderDelaySeconds(lightningKm(s)), s, 1e-9);
    }
    // the US National Weather Service rule: 5 seconds per mile
    near("5 seconds per mile (1.609 km)", lightningKm(5), 1.609, 0.15);
    near("15 seconds is 3 miles", lightningKm(15), 3 * 1.609, 0.5);
    near("1 km takes about 2.9 s", thunderDelaySeconds(1), 2.915, 0.001);
}
// ---------- wind scale ----------
{
    // US NWS Beaufort table in mph: force -> lowest and highest mph. 0-1 calm, 2-5 breeze, 6-7 strong wind, 8 and up gale.
    const rows: [number, number, number][] = [[0, 0, 1], [1, 1, 3], [2, 4, 7], [3, 8, 12], [4, 13, 18], [5, 19, 24], [6, 25, 31], [7, 32, 38], [8, 39, 46], [9, 47, 54], [10, 55, 63], [11, 64, 72], [12, 73, 120]];
    for (const [force, lo, hi] of rows) {
        const want = force <= 1 ? "calm" : force <= 5 ? "breeze" : force <= 7 ? "strong" : "gale";
        // 1 mph = 1.609 km/h. Test inside the row (a little away from the edges, where km/h rounding differs).
        for (const mph of [lo + 0.5, (lo + hi) / 2, hi - 0.2]) {
            if (mph < lo || mph > hi + 0.99) continue;
            eq(`force ${force} at ${mph} mph`, windScale(mph * 1.609344), want);
        }
    }
    eq("edges", [windScale(0), windScale(5.9), windScale(6), windScale(38.9), windScale(39), windScale(61.9), windScale(62), windScale(150)], ["calm", "calm", "breeze", "breeze", "strong", "strong", "gale", "gale"]);
    eq("sock hangs in no wind", sockExtension(0), 0);
    eq("sock is straight out at 28 km/h and more", [sockExtension(28), sockExtension(80)], [1, 1]);
    near("half out at 14", sockExtension(14), 0.5, 1e-12);
    eq("sock constant", SOCK_FULL_KMH, 28);
    eq("pinwheel gets faster", [0, 10, 20, 40].map(pinwheelTurnsPerSecond), [0, 0.5, 1, 2]);
}
// ---------- rainbow ----------
{
    eq("rainbow order is ROYGBIV", RAINBOW_COLOURS.join(" "), "red orange yellow green blue indigo violet");
    eq("sun behind you, rain in front, low sun", rainbowVisible("behind", "front", 20), true);
    eq("sun in front", rainbowVisible("front", "front", 20), false);
    eq("rain behind you", rainbowVisible("behind", "behind", 20), false);
    eq("both wrong", rainbowVisible("front", "behind", 20), false);
    eq("sun too high (above 42 degrees)", [rainbowVisible("behind", "front", 41.9), rainbowVisible("behind", "front", 42), rainbowVisible("behind", "front", 70)], [true, false, false]);
    eq("sun under the horizon", rainbowVisible("behind", "front", -3), false);
}
// ---------- the water cycle model ----------
{
    const a = cycleState(0, 100);
    eq("no sun, no vapour, no cloud", [a.evaporation, a.cloud, a.raining], [0, 0, false]);
    eq("no cool air, no cloud", cycleState(100, 0).cloud, 0);
    eq("more sun never gives less vapour", [0, 25, 50, 75, 100].every((s, i, arr) => i === 0 || cycleState(s, 50).evaporation > cycleState(arr[i - 1], 50).evaporation), true);
    eq("cooler air never gives less cloud", [0, 25, 50, 75, 100].every((c, i, arr) => i === 0 || cycleState(80, c).cloud > cycleState(80, arr[i - 1]).cloud), true);
    eq("rain only for a heavy cloud", [cycleState(50, 30).raining, cycleState(100, 100).raining, cycleState(60, 60).raining], [false, true, false]);
    eq("the river fills with big rain only", [cycleState(60, 60).river, cycleState(100, 100).river > 0.9], [0, true]);
}
// ---------- forecast rules ----------
{
    const c = (pressure: Clues["pressure"], clouds: Clues["clouds"], strongWind: boolean, tempC: number): Clues => ({ pressure, clouds, strongWind, tempC });
    eq("falling pressure + thick clouds = rain", forecastFor(c("falling", "thick", false, 12)), "rain");
    eq("falling + thick + strong wind = storm", forecastFor(c("falling", "thick", true, 12)), "storm");
    eq("falling + thick + freezing = snow", forecastFor(c("falling", "thick", false, -2)), "snow");
    eq("freezing exactly = snow", forecastFor(c("falling", "thick", false, 0)), "snow");
    eq("just above freezing = rain", forecastFor(c("falling", "thick", false, 1)), "rain");
    eq("rising + no clouds = sunny", forecastFor(c("rising", "none", false, 20)), "sunny");
    eq("rising + thick clouds = cloudy, not rain", forecastFor(c("rising", "thick", false, 20)), "cloudy");
    eq("steady + no clouds = sunny", forecastFor(c("steady", "none", false, 20)), "sunny");
    eq("steady + thick clouds = cloudy", forecastFor(c("steady", "thick", false, 20)), "cloudy");
    eq("falling + no clouds = cloudy", forecastFor(c("falling", "none", false, 20)), "cloudy");
    // rain needs falling pressure AND thick clouds, in every combination
    for (const p of ["falling", "steady", "rising"] as const)
        for (const cl of ["none", "thin", "thick"] as const)
            for (const w of [false, true])
                for (const t of [-10, 0, 1, 10, 30]) {
                    const f = forecastFor(c(p, cl, w, t));
                    if ((f === "rain" || f === "storm" || f === "snow") !== (p === "falling" && cl === "thick")) fail("wet weather only with falling pressure and thick clouds", `${p} ${cl} ${w} ${t}`);
                    if (f === "snow" && t > 0) fail("snow only at 0 °C or below", `${t}`);
                    if (f === "rain" && t <= 0) fail("no rain at or below 0 °C", `${t}`);
                    if (!FORECASTS.includes(f)) fail("forecast is a known value", f);
                }
}
// ---------- what to wear ----------
{
    const hot = outfitFor({ tempC: 33, sunny: true, rain: false });
    eq("hot sunny need", [...hot.need].sort(), ["sunglasses", "sunhat", "tshirt"]);
    eq("hot sunny avoid", [...hot.avoid].sort(), ["coat", "gloves", "scarf"]);
    const cold = outfitFor({ tempC: 4, sunny: false, rain: true });
    eq("cold wet need", [...cold.need].sort(), ["coat", "gloves", "scarf", "umbrella"]);
    eq("cold wet avoid", [...cold.avoid].sort(), ["shorts", "sunhat"]);
    eq("a coat on a hot day is wrong", outfitOk({ tempC: 33, sunny: true, rain: false }, ["tshirt", "sunhat", "sunglasses", "coat"]), false);
    eq("no umbrella in rain is wrong", outfitOk({ tempC: 4, sunny: false, rain: true }, ["coat", "scarf", "gloves"]), false);
    eq("extra safe things are fine", outfitOk({ tempC: 4, sunny: false, rain: true }, ["coat", "scarf", "gloves", "umbrella", "boots", "tshirt"]), true);
    // no outfit can need and avoid the same thing
    for (const t of [-5, 0, 8, 9, 15, 19, 20, 30]) for (const sunny of [false, true]) for (const rain of [false, true]) {
        const o = outfitFor({ tempC: t, sunny, rain });
        if (o.need.some((g) => o.avoid.includes(g))) fail("an outfit never needs and avoids the same thing", `${t} ${sunny} ${rain}`);
    }
}

// ---------- the levels ----------
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
eq("every level is in a known world", LEVELS.every((l) => WORLDS[l.world] !== undefined), true);
eq("every world has levels", WORLDS.every((_, w) => LEVELS.some((l) => l.world === w)), true);
eq("levels come in world order", LEVELS.every((l, i) => i === 0 || l.world >= LEVELS[i - 1].world), true);

/** One working answer for each level, found without using solved() */
function solution(l: Level): Controls {
    switch (l.kind) {
        case "cycle":
            return { evap: { sun: 100, cool: 50 }, cloud: { sun: 70, cool: 40 }, rain: { sun: 90, cool: 60 }, river: { sun: 100, cool: 90 } }[l.goal];
        case "order":
            return { order: l.items.map((i) => i.id) };
        case "dial":
            return { value: Math.round((l.lo + l.hi) / 2 / l.step) * l.step };
        case "quiz":
            return { answers: l.questions.map((q) => q.answer) };
        case "rainbow":
            return { sunSide: "behind", rainSide: "front", height: 20 };
        case "forecast":
            return { pick: forecastFor(l.clues) };
        case "dress":
            return { chosen: outfitFor(l.today).need };
    }
}
/** Plausible wrong answers */
function wrongs(l: Level): Controls[] {
    switch (l.kind) {
        case "cycle":
            return l.goal === "evap" ? [{ sun: 0, cool: 100 }, { sun: 30, cool: 50 }, { sun: 59, cool: 100 }] : [{ sun: 0, cool: 0 }, { sun: 10, cool: 100 }, { sun: 100, cool: 0 }, { sun: 30, cool: 30 }];
        case "order": {
            const ids = l.items.map((i) => i.id);
            const out: Controls[] = [{ order: [...ids].reverse() }, { order: [] }, { order: ids.slice(0, -1) }];
            for (let i = 0; i < ids.length - 1; i++) {
                const o = [...ids];
                [o[i], o[i + 1]] = [o[i + 1], o[i]];
                out.push({ order: o });
            }
            return out;
        }
        case "dial": {
            const out: Controls[] = [];
            for (const d of [-2, -1, 1, 2]) {
                const v = d < 0 ? l.lo + d * l.step : l.hi + d * l.step;
                if (v >= l.min && v <= l.max) out.push({ value: v });
            }
            return out;
        }
        case "quiz": {
            const out: Controls[] = [];
            l.questions.forEach((q, qi) => {
                for (const o of [0, 1, 2]) if (o !== q.answer) out.push({ answers: l.questions.map((x, i) => (i === qi ? o : x.answer)) });
                out.push({ answers: l.questions.map((x, i) => (i === qi ? null : x.answer)) });
            });
            return out;
        }
        case "rainbow":
            return [{ sunSide: "front", rainSide: "front", height: 20 }, { sunSide: "behind", rainSide: "behind", height: 20 }, { sunSide: "front", rainSide: "behind", height: 20 }, { sunSide: "behind", rainSide: "front", height: 60 }];
        case "forecast":
            return FORECASTS.filter((f) => f !== forecastFor(l.clues)).map((f): Controls => ({ pick: f as Forecast })).concat([{ pick: null }]);
        case "dress": {
            const o = outfitFor(l.today);
            const out: Controls[] = [{ chosen: [...GEAR] }, { chosen: [] }];
            for (const g of o.need) out.push({ chosen: o.need.filter((x) => x !== g) });
            for (const g of o.avoid) out.push({ chosen: [...o.need, g] });
            return out;
        }
    }
}

let wrongCount = 0;
let quizQuestions = 0;
let dialLevels = 0;
for (const l of LEVELS) {
    const where = `level ${l.id}`;
    if (!l.title || !l.story || !l.hint || !l.tip) fail(where, "missing title, story, hint or tip");
    eq(`${where}: start`, solved(l, startControls(l)), false);
    if (!solved(l, solution(l))) fail(where, "its own solution does not solve it");
    for (const w of wrongs(l)) {
        wrongCount++;
        if (solved(l, w)) fail(where, `a wrong answer was accepted: ${JSON.stringify(w)}`);
    }
    if (l.kind === "quiz") {
        for (const q of l.questions) {
            quizQuestions++;
            const qw = `${where}: "${q.text}"`;
            if (q.options.length !== 3 || new Set(q.options).size !== 3) fail(qw, "needs 3 distinct options");
            if (![0, 1, 2].includes(q.answer)) fail(qw, "answer is not 0, 1 or 2");
            if (!q.why) fail(qw, "needs an explanation");
        }
    }
    if (l.kind === "order") {
        eq(`${where}: start has the same items`, [...l.start].sort(), l.items.map((i) => i.id).sort());
        if (JSON.stringify(l.start) === JSON.stringify(l.items.map((i) => i.id))) fail(where, "starts solved");
    }
    if (l.kind === "dial") {
        dialLevels++;
        // the slider can reach the answer, on its own steps, and the start is not an answer
        const grid: number[] = [];
        for (let v = l.min; v <= l.max + 1e-9; v += l.step) grid.push(Math.round(v * 1000) / 1000);
        const ok = grid.filter((v) => solved(l, { value: v }));
        if (ok.length < 1) fail(where, "no slider position solves it");
        if (l.lo === l.hi && ok.length !== 1) fail(where, `an exact answer should have exactly one slider position, has ${ok.length}`);
        if (!grid.includes(l.start)) fail(where, "start is not on the slider grid");
        if (ok.length > grid.length * 0.45) fail(where, `${ok.length} of ${grid.length} positions work: too easy`);
    }
}
// text rules are checked below. Here: wrong answers must be plentiful
eq("at least 30 wrong answers were rejected", wrongCount >= 30, true);

// ---------- answer keys against independent truth ----------
{
    // clouds
    const truth: Record<string, string> = { cumulus: "Cumulus", stratus: "Stratus", cirrus: "Cirrus", cumulonimbus: "Cumulonimbus" };
    eq("cloud names", CLOUD_NAMES, truth);
    const spot = LEVELS.find((l) => l.id === "cl-spot");
    if (spot?.kind !== "quiz") fail("cloud spotter exists", "missing");
    else {
        eq("cloud spotter shows each of the 4 clouds once", spot.questions.map((q) => q.scene).sort(), ["cloud:cirrus", "cloud:cumulonimbus", "cloud:cumulus", "cloud:stratus"]);
        for (const q of spot.questions) eq(`the picture ${q.scene} is named correctly`, q.options[q.answer], truth[(q.scene ?? "").slice(6)]);
    }
    const weather = LEVELS.find((l) => l.id === "cl-weather");
    const key: Record<string, string> = { "Which cloud brings thunder and lightning?": "Cumulonimbus", "Which fluffy cloud goes with fair weather?": "Cumulus", "Which cloud is a flat grey blanket?": "Stratus", "Which cloud is high up and made of ice crystals?": "Cirrus" };
    if (weather?.kind === "quiz") {
        eq("cloud clue count", weather.questions.length, 4);
        for (const q of weather.questions) eq(`cloud clue: ${q.text}`, q.options[q.answer], key[q.text]);
    } else fail("cloud clues exist", "missing");
    // wind pictures: each scene's speed must match the answer
    const scale = LEVELS.find((l) => l.id === "w-scale");
    const names: Record<string, string> = { calm: "Calm", breeze: "Breeze", strong: "Strong wind", gale: "Gale" };
    if (scale?.kind === "quiz") {
        eq("wind scale shows all four names", new Set(scale.questions.map((q) => q.options[q.answer])).size, 4);
        for (const q of scale.questions) {
            const kmh = Number((q.scene ?? "").split(":")[2]);
            eq(`wind picture ${q.scene}`, q.options[q.answer], names[windScale(kmh)]);
        }
    } else fail("wind scale quiz exists", "missing");
    // stage order, colours, places
    const stages = LEVELS.find((l) => l.id === "wc-order");
    if (stages?.kind === "order") eq("water cycle order", stages.items.map((i) => i.id), ["evaporation", "condensation", "precipitation", "collection"]);
    const rb = LEVELS.find((l) => l.id === "rb-order");
    if (rb?.kind === "order") eq("rainbow level order", rb.items.map((i) => i.id), ["red", "orange", "yellow", "green", "blue", "indigo", "violet"]);
    const places = LEVELS.find((l) => l.id === "t-places");
    if (places?.kind === "order") {
        const temps = places.items.map((i) => Number((i.note.match(/-?\d+/) ?? ["NaN"])[0]));
        eq("places go from hot to cold", temps.every((t, i) => i === 0 || t < temps[i - 1]), true);
        eq("place temperatures", temps, [45, 30, 4, -18]);
    }
    // dials against their formulas
    const dial = (id: string) => LEVELS.find((l) => l.id === id) as DialLevel;
    eq("melt level is 0", [dial("wc-melt").lo, dial("wc-melt").hi, waterState(dial("wc-melt").lo)], [0, 0, "melting"]);
    eq("boil level is 100", [dial("wc-boil").lo, dial("wc-boil").hi, waterState(dial("wc-boil").lo)], [100, 100, "boiling"]);
    eq("20 °C is 68 °F", [dial("t-c2f").lo, dial("t-c2f").hi], [68, 68]);
    eq("86 °F is 30 °C", [dial("t-f2c").lo, dial("t-f2c").hi, dial("t-f2c").shown, cToF(30)], [30, 30, 30, 86]);
    eq("mountain 20 °C at the bottom, 2000 m up", [dial("t-mountain").lo, dial("t-mountain").hi], [7, 7]);
    eq("windsock", [windScale(dial("w-sock").lo) !== "calm", sockExtension(dial("w-sock").lo), sockExtension(dial("w-sock").lo - 1) < 1], [true, 1, true]);
    eq("tree level asks for a strong wind", [dial("w-trees").lo, dial("w-trees").hi].map(windScale), ["strong", "strong"]);
    eq("tree level: gale is rejected, breeze is rejected", [solved(dial("w-trees"), { value: 70 }), solved(dial("w-trees"), { value: 20 })], [false, false]);
    eq("pinwheel level is 2 turns per second", [pinwheelTurnsPerSecond(dial("w-pinwheel").lo), pinwheelTurnsPerSecond(dial("w-pinwheel").lo - 1) < 2], [2, true]);
    // lightning: both directions must accept the rule of thumb and reject a bad count
    {
        const a = dial("s-count");
        eq("count level: the kid rule works", solved(a, { value: kidKm(a.seconds ?? 0) }), true);
        eq("count level: the exact sound-speed answer works", solved(a, { value: Math.round(lightningKm(a.seconds ?? 0) * 2) / 2 }), true);
        eq("count level: 6 seconds is not 6 km, not 1 km, not 12 km", [solved(a, { value: 6 }), solved(a, { value: 1 }), solved(a, { value: 0 })], [false, false, false]);
        const b = dial("s-back");
        eq("predict level: 3 km is about 9 seconds", [solved(b, { value: 9 }), solved(b, { value: 8 }), solved(b, { value: 3 }), solved(b, { value: 15 })], [true, true, false, false]);
        near("predict level matches the formula", thunderDelaySeconds(b.km ?? 0), 8.746, 0.001);
    }
    // forecast levels give three different answers, as wanted
    eq("forecast levels", ["f-rain", "f-sun", "f-snow"].map((id) => forecastFor((LEVELS.find((l) => l.id === id) as Extract<Level, { kind: "forecast" }>).clues)), ["rain", "sunny", "snow"]);
    // rainbow level: the start has sun in front and rain behind
    const r = LEVELS.find((l) => l.id === "rb-make");
    if (r?.kind === "rainbow") eq("rainbow starts with the sun in front", [r.start.sunSide, r.start.rainSide], ["front", "behind"]);
}

// ---------- plain, short text ----------
{
    const strings: string[] = [];
    const walk = (v: unknown, key = "") => {
        if (typeof v === "string") {
            if (!["id", "kind", "scene", "goal", "unit", "scales", "icon", "world"].includes(key)) strings.push(v);
        } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
        else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
    };
    walk(LEVELS);
    walk(WORLDS);
    let sentences = 0;
    for (const s of strings) {
        if (/[—–]/.test(s)) fail("no em or en dashes in text", s);
        if (/\s{2,}/.test(s) || s !== s.trim()) fail("clean spacing", JSON.stringify(s));
        for (const part of s.split(/(?<=[.!?])\s+/)) {
            sentences++;
            const words = part.split(/\s+/).filter(Boolean).length;
            if (words > 24) fail("short sentences (24 words or fewer)", `${words} words: ${part}`);
        }
    }
    // the code files must not use em dashes either (page metadata is the only allowed place and is not scanned)
    const dirs = ["app/playground/weather-lab", "app/playground/components/weather"];
    const files = [...dirs.flatMap((d) => { try { return readdirSync(d).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".test.ts") && f !== "page.tsx").map((f) => join(d, f)); } catch { return []; } }), "app/playground/components/WeatherLab.tsx"];
    for (const f of files) {
        let src = "";
        try { src = readFileSync(f, "utf8"); } catch { continue; }
        if (/—/.test(src)) fail("no em dashes in code files", f);
        if (/\r/.test(src)) fail("LF line endings", f);
        if (/\/mnt\/|[A-Z]:\\/.test(src)) fail("no absolute paths", f);
    }
    eq("text was checked", sentences > 100, true);
}

const worldCount = new Set(LEVELS.map((l) => l.world)).size;
console.log(
    failed
        ? `${failed} failure(s) in ${problems.size} place(s)`
        : `all good: water states at 0/100 °C, °C/°F and lightning rules match the textbook, and all ${LEVELS.length} levels in ${worldCount} worlds are solvable, none solved at the start, ${wrongCount} wrong answers rejected (${quizQuestions} quiz questions, ${dialLevels} dial levels)`,
);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
