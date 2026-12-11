// Checks World Explorer: the map decoder, projection, point-in-polygon on real cities, the facts table, the flags,
// great-circle distances and every level (solvable, not solved at the start, wrong answers rejected).
// Run with: npm run test:world
import { BUILD_TARGETS, FLAGS, LAYOUTS, PALETTE, blankBuild, buildFlag, buildKey, flagSvg, type FlagSpec, type Layer } from "./flags";
import { CONTINENTS, COUNTRIES, DISPUTED, OCEANS, PRETTY, countryByIso, inOceanBoxes } from "./facts";
import { LEVELS, WORLDS, apply, isSolved, labelFits, roundKm, shortestKm, solutionSteps, startAnswer, tripKm, type Answer, type Level, type Step } from "./levels";
import { EARTH_RADIUS_KM, LAT_TOP, MAP_H, MAP_W, continentAt, greatCircle, haversine, hemisphereEW, hemisphereNS, landAt, mapDirection, polylinePath, project, routeLength, shapeByIso, shortestRoute, unproject, worldShapes } from "./geo";
import { decodeArcs, decodeTopology, isClosed, pointInRing, ringFromArcs, shapeAt, type Pt, type RawTopology } from "./topo";
import { TOPO } from "./topo-data";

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
const ok = (name: string, cond: boolean, msg = "failed") => {
    if (!cond) fail(name, msg);
};

// ---------- 1. TopoJSON decoder on a tiny hand-made map ----------
{
    const tiny: RawTopology = {
        scale: [0.5, 2],
        translate: [10, 20],
        // arc 0: steps (0,0) (4,0) (0,3)  -> sums (0,0) (4,0) (4,3)
        // arc 1: steps (4,3) (-4,-3)      -> sums (4,3) (0,0)   (the way home)
        arcs: [[[0, 0], [4, 0], [0, 3]], [[4, 3], [-4, -3]]],
        shapes: [["1", "Tri", "TR", "TRI", "EU", [[[0, 1]]]], ["2", "Back", "BK", "BCK", "EU", [[[0, -2]]]]],
    };
    const arcs = decodeArcs(tiny);
    eq("delta decoding of arc 0", arcs[0], [[10, 20], [12, 20], [12, 26]]);
    eq("delta decoding of arc 1", arcs[1], [[12, 26], [10, 20]]);
    eq("a negative index walks the arc backwards", ringFromArcs(arcs, [-2]), [[10, 20], [12, 26]]);
    eq("the shared point is not repeated", ringFromArcs(arcs, [0, 1]), [[10, 20], [12, 20], [12, 26], [10, 20]]);
    ok("ring from two arcs is closed", isClosed(ringFromArcs(arcs, [0, 1])));
    const back = ringFromArcs(arcs, [0, 1]).slice().reverse();
    eq("a reversed ring is the same points the other way round", ringFromArcs(arcs, [-2, -1]), back);
    const shapes = decodeTopology(tiny);
    eq("bbox of the tiny shape", shapes[0].bbox, [10, 20, 12, 26]);
    ok("point inside the tiny triangle", pointInRing(11.5, 22, shapes[0].polygons[0][0]));
    ok("point outside the tiny triangle", !pointInRing(10.5, 25, shapes[0].polygons[0][0]));
}

// ---------- 2. the real map data ----------
const shapes = worldShapes();
{
    eq("number of shapes (Natural Earth 1:110m has 177)", shapes.length, 177);
    let rings = 0;
    let points = 0;
    for (const s of shapes) {
        ok(`${s.name} has at least one polygon`, s.polygons.length > 0);
        for (const p of s.polygons) {
            for (const r of p) {
                rings++;
                points += r.length;
                if (!isClosed(r)) fail(`ring of ${s.name} is closed`, "first and last point differ");
                for (const [x, y] of r) if (!(x >= -180.0001 && x <= 180.0001 && y >= -90.0001 && y <= 90.0001)) fail(`${s.name} coordinates`, `${x},${y}`);
            }
        }
    }
    ok("a good number of points", points > 9000, `only ${points}`);
    const raw = JSON.stringify(TOPO).length;
    ok("data stays small", raw < 400_000, `${raw} bytes`);
    const isoSet = new Set(shapes.filter((s) => s.iso2).map((s) => s.iso2));
    eq("ISO alpha-2 codes are unique", isoSet.size, shapes.filter((s) => s.iso2).length);
    // codes against independent knowledge
    const codes: Record<string, string> = { France: "FR", Germany: "DE", Japan: "JP", Brazil: "BR", Kenya: "KE", Australia: "AU", Canada: "CA", Egypt: "EG", Namibia: "NA", "United Kingdom": "GB" };
    for (const [name, iso] of Object.entries(codes)) eq(`ISO code of ${name}`, shapes.find((s) => s.name === name)?.iso2, iso);
    eq("ISO alpha-3 of Germany", shapes.find((s) => s.name === "Germany")?.iso3, "DEU");
    eq("numeric id of Brazil", shapes.find((s) => s.name === "Brazil")?.id, "076");
    // France: the polygon list has the mainland and French Guiana
    ok("France has more than one piece (mainland and French Guiana)", shapeByIso("FR")!.polygons.length >= 2);
    ok("Lesotho has a hole in South Africa", shapeAt(shapes, 27.48, -29.31)?.iso2 === "LS");
    ok("all rings in total", rings > 200);
}

// ---------- 3. projection ----------
{
    eq("top left corner", project(-180, LAT_TOP), [0, 0]);
    eq("bottom right corner", project(180, -90), [MAP_W, MAP_H]);
    eq("the equator is at the right height", project(0, 0)[1], LAT_TOP * (MAP_H / (LAT_TOP + 90)));
    let worst = 0;
    for (let lon = -180; lon <= 180; lon += 7.5) {
        for (let lat = -90; lat <= LAT_TOP; lat += 6) {
            const [x, y] = project(lon, lat);
            const [lo, la] = unproject(x, y);
            worst = Math.max(worst, Math.abs(lo - lon), Math.abs(la - lat));
            if (x < -1e-9 || x > MAP_W + 1e-9 || y < -1e-9 || y > MAP_H + 1e-9) fail("projection bounds", `${lon},${lat} -> ${x},${y}`);
        }
    }
    near("round trip of project and unproject", worst, 0, 1e-9);
    let maxX = 0;
    let maxY = 0;
    let minY = 1e9;
    for (const s of shapes) for (const p of s.polygons) for (const [lo, la] of p[0]) {
        const [x, y] = project(lo, la);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        minY = Math.min(minY, y);
    }
    ok("all land is inside the map box", maxX <= MAP_W && maxY <= MAP_H && minY >= 0, `${maxX} ${maxY} ${minY}`);
}

// ---------- 4. which country is at a point ----------
const CITIES: [string, number, number, string][] = [
    ["Paris", 2.35, 48.86, "FR"], ["Nairobi", 36.82, -1.29, "KE"], ["Sydney", 151.2, -33.87, "AU"], ["Tokyo", 139.69, 35.68, "JP"],
    ["Cairo", 31.24, 30.04, "EG"], ["Rio de Janeiro", -43.2, -22.9, "BR"], ["New York", -74.0, 40.71, "US"], ["Toronto", -79.38, 43.65, "CA"],
    ["Moscow", 37.62, 55.76, "RU"], ["Beijing", 116.4, 39.9, "CN"], ["Delhi", 77.2, 28.6, "IN"], ["Berlin", 13.4, 52.52, "DE"],
    ["Madrid", -3.7, 40.42, "ES"], ["Rome", 12.5, 41.9, "IT"], ["Lagos", 3.39, 6.52, "NG"], ["Buenos Aires", -58.4, -34.6, "AR"],
    ["Mexico City", -99.13, 19.43, "MX"], ["Johannesburg", 28.05, -26.2, "ZA"], ["Maseru", 27.48, -29.31, "LS"], ["Ulaanbaatar", 106.9, 47.9, "MN"],
];
for (const [name, lon, lat, iso] of CITIES) eq(`${name} is in ${iso}`, landAt(lon, lat)?.iso2, iso);
let outsideChecks = 0;
for (const [name, lon, lat, iso] of CITIES) {
    for (const other of ["FR", "KE", "AU", "JP", "EG", "BR", "US", "RU", "CN", "IN"]) {
        if (other === iso) continue;
        outsideChecks++;
        if (shapeAt(shapes.filter((s) => s.iso2 === other), lon, lat)) fail(`${name} is not in ${other}`, "found inside");
    }
}
for (const [lon, lat, label] of [[0, 0, "Gulf of Guinea"], [-30, 30, "mid Atlantic"], [-150, 0, "mid Pacific"], [80, -30, "Indian Ocean"], [0, 80, "Arctic"]] as [number, number, string][]) eq(`${label} is water`, landAt(lon, lat), null);
// countries that cross the 180° line are cut in two, so no ring may jump across the whole map (Antarctica has one straight edge along the bottom of the map)
eq("Chukotka east of 180° is Russia", landAt(-175, 66)?.iso2, "RU");
eq("Chukotka west of 180° is Russia", landAt(175, 66)?.iso2, "RU");
eq("the sea at 66°N 0° is not Russia", landAt(0, 66), null);
eq("the sea at 66°N 120°W is not Russia", landAt(-120, 74.5)?.iso2 === "RU" ? "RU" : null, null);
for (const s of shapes) for (const p of s.polygons) for (const r of p) for (let i = 1; i < r.length; i++) if (Math.abs(r[i][0] - r[i - 1][0]) > 180 && !(Math.abs(r[i][0]) === 180 && Math.abs(r[i - 1][0]) === 180 && r[i][1] === r[i - 1][1])) fail("no ring jumps across the map", s.name);
eq("Moscow is in Europe", continentAt(37.62, 55.76), "EU");
eq("Siberia (Novosibirsk) is in Asia", continentAt(83, 55), "AS");
eq("Antarctica", continentAt(20, -80), "AN");
eq("Greenland counts as North America", continentAt(-42, 72), "NA");
let capsInside = 0;
let capsClose = 0;
for (const c of COUNTRIES) {
    const sh = shapeByIso(c.iso2)!;
    const hit = landAt(c.cap[0], c.cap[1]);
    if (hit?.iso2 === c.iso2) capsInside++;
    else {
        // the 1:110m outline is rough at the coast, so allow a capital that sits just outside its shape
        let d = 1e9;
        for (const p of sh.polygons) for (const [x, y] of p[0]) d = Math.min(d, Math.hypot(x - c.cap[0], y - c.cap[1]));
        if (d < 0.6) capsClose++;
        else fail(`capital of ${c.name} lies in or near ${c.name}`, `in ${hit?.name ?? "water"}, ${d.toFixed(2)}° away`);
    }
}

// ---------- 5. the facts table ----------
{
    eq("60 countries", COUNTRIES.length, 60);
    for (const key of ["iso2", "name", "capital", "landmark", "animal"] as const) eq(`${key} values are unique`, new Set(COUNTRIES.map((c) => c[key])).size, 60);
    const codes = new Set(CONTINENTS.map((c) => c.code));
    for (const c of COUNTRIES) {
        const sh = shapeByIso(c.iso2);
        if (!sh) {
            fail(`${c.name} exists on the map`, `no shape for ${c.iso2}`);
            continue;
        }
        ok(`${c.name} continent is valid`, codes.has(c.continent));
        eq(`${c.name} continent matches the map data`, c.continent, sh.continent);
        eq(`${c.name} name matches Natural Earth`, c.name, PRETTY[sh.name] ?? sh.name);
        ok(`${c.name} is not disputed`, !DISPUTED.has(c.iso2));
        ok(`${c.name} capital point is on Earth`, Math.abs(c.cap[0]) <= 180 && Math.abs(c.cap[1]) <= 90);
        ok(`${c.name} has text`, c.landmark.length > 2 && c.emoji.length > 0);
    }
    const perContinent: Record<string, number> = {};
    for (const c of COUNTRIES) perContinent[c.continent] = (perContinent[c.continent] ?? 0) + 1;
    eq("countries per continent", perContinent, { EU: 16, AS: 14, AF: 12, NA: 7, SA: 7, OC: 4 });
    // capitals typed in by hand from the sources named in facts.ts
    const caps: Record<string, string> = { AU: "Canberra", CA: "Ottawa", BR: "Brasília", NG: "Abuja", TR: "Ankara", NZ: "Wellington", US: "Washington, D.C.", ZA: "Pretoria", TZ: "Dodoma", CH: "Bern", NL: "Amsterdam", KZ: "Astana", UA: "Kyiv", IN: "New Delhi", CN: "Beijing", JP: "Tokyo", KR: "Seoul", EG: "Cairo", KE: "Nairobi", MA: "Rabat", ET: "Addis Ababa", PE: "Lima", AR: "Buenos Aires", MX: "Mexico City", FR: "Paris", DE: "Berlin", IT: "Rome", ES: "Madrid", GB: "London", RU: "Moscow", SA: "Riyadh", ID: "Jakarta", TH: "Bangkok", VN: "Hanoi", PH: "Manila" };
    for (const [iso, cap] of Object.entries(caps)) eq(`capital of ${iso}`, countryByIso(iso)?.capital, cap);
    ok("South Africa is flagged with several capitals", !!countryByIso("ZA")?.multiCapital && /three capitals/.test(countryByIso("ZA")?.note ?? ""));
    const conts = new Set(COUNTRIES.map((c) => c.continent));
    ok("Antarctica has no country in the table", !conts.has("AN"));
    // oceans: each spot is in the water, inside its own boxes only
    for (const o of OCEANS) {
        eq(`${o.name} spot is water`, landAt(o.spot[0], o.spot[1]), null);
        ok(`${o.name} spot is in its own boxes`, inOceanBoxes(o.boxes, o.spot[0], o.spot[1]));
        for (const other of OCEANS) if (other !== o) ok(`${o.name} spot is not in ${other.name}`, !inOceanBoxes(other.boxes, o.spot[0], o.spot[1]));
    }
    for (const c of CONTINENTS) eq(`${c.name} spot is on ${c.name}`, continentAt(c.spot[0], c.spot[1]), c.code);
}

// ---------- 6. flags ----------
const flagKeys = Object.keys(FLAGS);
{
    eq("one flag per country", flagKeys.slice().sort(), COUNTRIES.map((c) => c.iso2).sort());
    const seen = new Map<string, string>();
    for (const k of flagKeys) {
        const svg = flagSvg(FLAGS[k]);
        ok(`${k} flag has no broken numbers`, !/NaN|undefined|Infinity/.test(svg), svg.slice(0, 80));
        const opens = (svg.match(/<(rect|circle|polygon|line|path|g)\b/g) ?? []).length;
        ok(`${k} flag has shapes`, opens >= 2);
        eq(`${k} flag tags are balanced`, (svg.match(/<g /g) ?? []).length, (svg.match(/<\/g>/g) ?? []).length);
        const prev = seen.get(svg);
        if (prev) fail("flags are distinct", `${k} looks like ${prev}`);
        seen.set(svg, k);
    }
    ok("some flags are marked as simplified", flagKeys.filter((k) => !FLAGS[k].exact).length >= 20);
    // exact stripe flags against independent colour lists
    const topRects = (spec: FlagSpec) => spec.layers.filter((l): l is Extract<Layer, { t: "r" }> => l.t === "r").map((l) => l.f.toLowerCase());
    eq("Germany: black, red, gold", topRects(FLAGS.DE), ["#111111", "#dd0000", "#ffce00"]);
    eq("France: blue, white, red", topRects(FLAGS.FR), ["#0055a4", "#ffffff", "#ef4135"]);
    eq("Italy is France's pattern in green, white, red", topRects(FLAGS.IT), ["#009246", "#ffffff", "#ce2b37"]);
    // the builder: its target matches the real flag
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const nearestName = (hex: string) => PALETTE.map((p) => ({ n: p.name, d: Math.hypot(...rgb(p.hex).map((v, i) => v - rgb(hex)[i])) })).sort((a, b) => a.d - b.d)[0].n;
    const keys = new Set<string>();
    for (const b of BUILD_TARGETS) {
        const rects = topRects(FLAGS[b.iso2]);
        const names = rects.map(nearestName);
        const slots = LAYOUTS.find((l) => l.id === b.answer.layout)!.slots.length;
        if (b.answer.layout === "h2" || b.answer.layout === "h3" || b.answer.layout === "v3") eq(`${b.iso2} build colours match the real flag`, b.answer.colors, names.slice(0, slots));
        if (b.answer.layout === "nordic2" || b.answer.layout === "nordic3") eq(`${b.iso2} build field and cross`, b.answer.colors.slice(0, 2), [names[0], names[1]]);
        if (b.answer.layout === "disc") eq(`${b.iso2} build circle`, b.answer.colors, ["white", "red"]);
        ok(`${b.iso2} build target is not the blank start`, buildKey(b.answer) !== buildKey(blankBuild()));
        ok(`${b.iso2} build flag draws`, flagSvg(buildFlag(b.answer)).length > 100);
        ok(`${b.iso2} build keys are unique`, !keys.has(buildKey(b.answer)));
        keys.add(buildKey(b.answer));
    }
    eq("the key ignores unused colour slots", buildKey({ layout: "h2", colors: ["red", "white", "blue"] }), buildKey({ layout: "h2", colors: ["red", "white", "green"] }));
}

// ---------- 7. distances ----------
{
    const city = (iso: string) => countryByIso(iso)!.cap;
    near("London to New York is about 5,570 km", haversine([-0.1278, 51.5074], [-74.006, 40.7128]), 5570, 20);
    near("London to Paris is about 344 km", haversine([-0.1278, 51.5074], [2.3522, 48.8566]), 344, 4);
    near("Sydney to Los Angeles is about 12,050 km", haversine([151.2093, -33.8688], [-118.2437, 34.0522]), 12050, 60);
    near("quarter of the equator", haversine([0, 0], [90, 0]), (Math.PI / 2) * EARTH_RADIUS_KM, 1e-6);
    near("pole to pole", haversine([0, 90], [0, -90]), Math.PI * EARTH_RADIUS_KM, 1e-6);
    near("one degree of latitude", haversine([10, 20], [10, 21]), 111.19, 0.05);
    near("same point", haversine([5, 5], [5, 5]), 0, 1e-9);
    near("across the date line is short", haversine([179, 0], [-179, 0]), 222.4, 0.5);
    near("symmetric", haversine(city("JP"), city("AU")), haversine(city("AU"), city("JP")), 1e-9);
    // the triangle inequality for many triples
    let tri = 0;
    for (const a of COUNTRIES.slice(0, 20)) for (const b of COUNTRIES.slice(20, 40)) for (const c of COUNTRIES.slice(40, 60)) {
        tri++;
        if (haversine(a.cap, c.cap) > haversine(a.cap, b.cap) + haversine(b.cap, c.cap) + 1e-6) fail("triangle inequality", `${a.name} ${b.name} ${c.name}`);
    }
    const gc = greatCircle([-0.13, 51.5], [-74, 40.7], 24);
    near("great circle starts at the start", haversine(gc[0], [-0.13, 51.5]), 0, 1e-6);
    near("great circle ends at the end", haversine(gc[24], [-74, 40.7]), 0, 1e-6);
    near("great circle length adds up to the distance", routeLength(gc), haversine([-0.13, 51.5], [-74, 40.7]), 1);
    const half = haversine(gc[0], gc[12]);
    near("great circle midpoint is halfway", half, haversine(gc[12], gc[24]), 1);
    ok("great circle path breaks at the map edge", polylinePath(greatCircle([170, 10], [-170, 10], 10)).split("M").length === 3);
    // shortest route against an independent search written differently (recursive with pruning)
    const heap = (items: number[]): number[][] => {
        const out: number[][] = [];
        const a = items.slice();
        const gen = (k: number) => {
            if (k === 1) return void out.push(a.slice());
            gen(k - 1);
            for (let i = 0; i < k - 1; i++) {
                const j = k % 2 === 0 ? i : 0;
                [a[j], a[k - 1]] = [a[k - 1], a[j]];
                gen(k - 1);
            }
        };
        gen(a.length);
        return out;
    };
    const start: Pt = [0, 0];
    const line: Pt[] = [[30, 0], [10, 0], [20, 0]];
    eq("stops along a line are visited in order", shortestRoute(start, line).order, [1, 2, 0]);
    for (const l of LEVELS) {
        if (l.kind !== "shortest") continue;
        const pts = l.others.map((o) => countryByIso(o)!.cap);
        const s = countryByIso(l.start)!.cap;
        const all = heap(pts.map((_, i) => i)).map((p) => routeLength([s, ...p.map((i) => pts[i])]));
        near(`${l.title} shortest km`, shortestKm(l), Math.min(...all), 1e-6);
        ok(`${l.title} has one clearly best order`, all.filter((k) => k < Math.min(...all) + 1).length === 1);
    }
    ok(`checked ${tri} triples`, tri > 0);
}

// ---------- 8. directions ----------
{
    eq("east", mapDirection([0, 0], [30, 5]), "east");
    eq("west", mapDirection([0, 0], [-30, 5]), "west");
    eq("north", mapDirection([0, 0], [3, 30]), "north");
    eq("south", mapDirection([0, 0], [3, -30]), "south");
    eq("a diagonal has no answer", mapDirection([0, 0], [20, 20]), null);
    eq("across the date line, 170E to 170W is east", mapDirection([170, 0], [-170, 1]), "east");
    eq("hemispheres", [hemisphereNS(10), hemisphereNS(-10), hemisphereEW(10), hemisphereEW(-10)], ["northern", "southern", "eastern", "western"]);
}

// ---------- 9. every level ----------
const stepCount = { total: 0 };
{
    ok("at least 30 levels", LEVELS.length >= 30);
    eq("ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
    for (let w = 0; w < WORLDS.length; w++) ok(`world ${w} has levels`, LEVELS.some((l) => l.world === w));
    const kinds = new Set(LEVELS.map((l) => l.kind));
    eq("kinds used", [...kinds].sort(), ["build", "find", "label", "match", "pin", "quiz", "shortest", "trip"]);
    for (const l of LEVELS) {
        ok(`${l.id} has text`, l.title.length > 2 && l.intro.length > 5 && l.hint.length > 5 && l.learned.length > 5);
        ok(`${l.id} intro avoids em dashes`, !/—/.test(l.intro + l.hint + l.learned));
        let a: Answer = startAnswer(l);
        ok(`${l.title}: not solved at the start`, !isSolved(l, a));
        for (const s of solutionSteps(l)) {
            const r = apply(l, a, s);
            stepCount.total++;
            if (!r.ok) {
                fail(`${l.title}: solution step is accepted`, JSON.stringify(s));
                break;
            }
            a = r.answer;
        }
        ok(`${l.title}: solvable`, isSolved(l, a));
        // after solving, the next step is refused (nothing left to do)
        if (l.kind === "quiz") ok(`${l.title}: no more answers after the last question`, !apply(l, a, { kind: "quiz", choice: 0 }).ok);
        if (l.kind === "quiz") {
            for (const q of l.questions) {
                eq(`${l.title}: 3 options`, q.options.length, 3);
                eq(`${l.title}: options are different`, new Set(q.options).size, 3);
                ok(`${l.title}: answer is a valid index`, Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 3);
                ok(`${l.title}: explanation`, q.explain.length > 5 && q.prompt.length > 5);
            }
        }
        if (l.kind === "match") {
            eq(`${l.title}: options are different`, new Set(l.options).size, l.options.length);
            eq(`${l.title}: one option per country`, l.options.length, l.left.length);
            for (const x of l.left) ok(`${l.title}: right option exists`, l.options.includes(l.right[x.id]));
        }
        if (l.kind === "find") for (const t of l.targets) {
            const c = countryByIso(t);
            ok(`${l.title}: ${t} is a table country`, !!c && !DISPUTED.has(t));
            if (c) {
                const hit = landAt(c.cap[0], c.cap[1]);
                const sh = shapeByIso(t)!;
                ok(`${l.title}: ${t} can be tapped`, !!hit || sh.tiny || sh.polygons.length > 0);
            }
        }
        if (l.kind === "trip") ok(`${l.title}: stops are different`, new Set(l.stops).size === l.stops.length);
        if (l.kind === "build") ok(`${l.title}: targets exist`, l.targets.every((t) => BUILD_TARGETS.some((b) => b.iso2 === t)));
    }
}

// ---------- 10. questions against independent truth ----------
{
    const text = (l: Level) => (l.kind === "quiz" ? l.questions : []);
    const all = LEVELS.flatMap(text);
    const dist = (a: string, b: string) => haversine(countryByIso(a)!.cap, countryByIso(b)!.cap);
    for (const q of all) {
        const right = q.options[q.answer];
        let m = /^In which country can you see (.+)\?$/.exec(q.prompt);
        if (m) {
            const c = COUNTRIES.find((x) => x.landmark === m![1])!;
            eq(`landmark ${m[1]}`, right, c.name);
            for (const o of q.options) if (o !== right) ok(`${m[1]}: wrong option on another continent`, countryByIso(COUNTRIES.find((x) => x.name === o)!.iso2)!.continent !== c.continent);
        }
        m = /^Which country is the home of the (.+)\?$/.exec(q.prompt);
        if (m) {
            const c = COUNTRIES.find((x) => x.animal.toLowerCase() === m![1])!;
            eq(`animal ${m[1]}`, right, c.name);
            for (const o of q.options) if (o !== right) ok(`${m[1]}: wrong option on another continent`, COUNTRIES.find((x) => x.name === o)!.continent !== c.continent);
        }
        m = /^On the map, which way is (.+) from (.+)\?$/.exec(q.prompt);
        if (m) {
            const to = COUNTRIES.find((x) => x.capital === m![1])!;
            const from = COUNTRIES.find((x) => x.capital === m![2])!;
            const dx = to.cap[0] - from.cap[0];
            const dy = to.cap[1] - from.cap[1];
            const want = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "east" : "west") : dy > 0 ? "north" : "south";
            eq(`${m[2]} to ${m[1]} direction`, right, want);
            ok(`${m[2]} to ${m[1]} is not a diagonal`, Math.max(Math.abs(dx), Math.abs(dy)) >= 2 * Math.min(Math.abs(dx), Math.abs(dy)));
        }
        m = /^(.+) is in the (north or south|east or west) half/.exec(q.prompt);
        if (m) {
            const c = COUNTRIES.find((x) => x.capital === m![1])!;
            const v = m[2] === "north or south" ? c.cap[1] : c.cap[0];
            ok(`${m[1]} is not close to the line`, Math.abs(v) > 4);
            eq(`${m[1]} hemisphere`, right, m[2] === "north or south" ? (v > 0 ? "northern" : "southern") : v > 0 ? "eastern" : "western");
        }
        m = /^About how far is it by air from (.+) to (.+)\?$/.exec(q.prompt);
        if (m) {
            const a = COUNTRIES.find((x) => x.capital === m![1])!.iso2;
            const b = COUNTRIES.find((x) => x.capital === m![2])!.iso2;
            eq(`distance ${m[1]} ${m[2]}`, right, `${(Math.round(dist(a, b) / 100) * 100).toLocaleString("en-US")} km`);
            const nums = q.options.map((o) => Number(o.replace(/[^0-9]/g, "")));
            ok("distance options are far apart", Math.max(...nums) > 1.5 * Math.min(...nums) || Math.min(...nums) < 400);
        }
        if (q.prompt === "Which trip is the longest?") {
            const pairs = q.options.map((o) => o.split(" to ").map((cap) => COUNTRIES.find((x) => x.capital === cap)!.iso2));
            const km = pairs.map(([a, b]) => dist(a, b));
            eq("longest trip", q.answer, km.indexOf(Math.max(...km)));
        }
        if (q.flag) {
            const c = countryByIso(q.flag)!;
            eq(`flag question for ${q.flag}`, right, c.name);
        }
    }
    near("London to New York as a rounded question value", roundKm(5570), 5600, 0);
    ok(`checked ${all.length} questions`, all.length > 40);
}

// ---------- 11. wrong answers must be rejected ----------
let wrongCount = 0;
{
    const reject = (l: Level, a: Answer, s: Step, name: string) => {
        wrongCount++;
        const r = apply(l, a, s);
        if (r.ok) fail(`wrong answer rejected: ${name}`, JSON.stringify(s));
        if (JSON.stringify(r.answer) !== JSON.stringify(a)) fail(`rejected step leaves the answer alone: ${name}`, "answer changed");
    };
    for (const l of LEVELS) {
        const a = startAnswer(l);
        switch (l.kind) {
            case "label":
                for (const it of l.items.slice(0, 3)) {
                    // dropped in the wrong spot: a continent label on the sea, an ocean label on land, a label on a different one
                    const other = l.items.find((x) => x.key !== it.key)!;
                    const otherSpot: Pt = other.type === "continent" ? CONTINENTS.find((c) => c.code === other.key)!.spot : OCEANS.find((o) => o.name === other.key)!.spot;
                    reject(l, a, { kind: "label", key: it.key, at: otherSpot }, `${it.label} on ${other.label}`);
                }
                reject(l, a, { kind: "label", key: l.items[0].key, at: [-30, 20] }, `${l.items[0].label} in the Atlantic`);
                reject(l, a, { kind: "label", key: "nope", at: [0, 0] }, "unknown label");
                break;
            case "find":
                reject(l, a, { kind: "find", iso2: l.targets[1] }, `${l.title}: second before first`);
                reject(l, a, { kind: "find", iso2: null }, `${l.title}: tap on the sea`);
                break;
            case "match": {
                const [x, y] = l.left;
                reject(l, a, { kind: "match", left: x.id, option: l.right[y.id] }, `${l.title}: swapped pair`);
                break;
            }
            case "quiz":
                reject(l, a, { kind: "quiz", choice: (l.questions[0].answer + 1) % 3 }, `${l.title}: wrong choice 1`);
                reject(l, a, { kind: "quiz", choice: (l.questions[0].answer + 2) % 3 }, `${l.title}: wrong choice 2`);
                break;
            case "build": {
                const t = l.targets[0];
                const real = BUILD_TARGETS.find((b) => b.iso2 === t)!.answer;
                reject(l, a, { kind: "build", index: 0, answer: blankBuild() }, `${l.title}: blank flag`);
                reject(l, a, { kind: "build", index: 0, answer: { layout: real.layout, colors: real.colors.slice().reverse().map((c, i, arr) => (arr.every((v) => v === arr[0]) ? "black" : c)) } }, `${l.title}: colours reversed`);
                break;
            }
            case "pin":
                reject(l, a, { kind: "pin", at: [l.targets[0].at[0] + 20, l.targets[0].at[1]] }, `${l.title}: pin too far east`);
                reject(l, a, { kind: "pin", at: [l.targets[0].at[0], l.targets[0].at[1] - 20] }, `${l.title}: pin too far south`);
                break;
            case "trip":
                reject(l, a, { kind: "trip", iso2: l.stops[1] }, `${l.title}: skip the first stop`);
                reject(l, a, { kind: "trip", iso2: null }, `${l.title}: tap the sea`);
                break;
            case "shortest": {
                reject(l, a, { kind: "shortest", iso2: l.start }, `${l.title}: fly to where you are`);
                reject(l, a, { kind: "shortest", iso2: "XX" }, `${l.title}: unknown country`);
                // the longest order must not count as solved
                const orders: number[][] = [];
                const rec = (rest: number[], got: number[]) => (rest.length ? rest.forEach((r, i) => rec([...rest.slice(0, i), ...rest.slice(i + 1)], [...got, r])) : orders.push(got));
                rec(l.others.map((_, i) => i), []);
                const worst = orders.map((o) => ({ o, km: tripKm(l.start, o.map((i) => l.others[i])) })).sort((p, q) => q.km - p.km)[0];
                wrongCount++;
                if (isSolved(l, { kind: "shortest", visited: worst.o.map((i) => l.others[i]) })) fail(`${l.title}: the longest route is not accepted`, "solved");
                const second = orders.map((o) => ({ o, km: tripKm(l.start, o.map((i) => l.others[i])) })).sort((p, q) => p.km - q.km)[1];
                wrongCount++;
                if (isSolved(l, { kind: "shortest", visited: second.o.map((i) => l.others[i]) })) fail(`${l.title}: the second best route is not accepted`, "solved");
                break;
            }
        }
    }
    // a repeat of a solved step
    const quiz = LEVELS.find((l) => l.kind === "quiz")!;
    let a = startAnswer(quiz);
    a = apply(quiz, a, solutionSteps(quiz)[0]).answer;
    reject(quiz, a, { kind: "quiz", choice: (quiz.questions[1].answer + 1) % 3 }, "a wrong choice for the second question");
    // a step for another kind of level
    reject(quiz, startAnswer(quiz), { kind: "find", iso2: "FR" }, "step from the wrong kind of level");
    // label fits: oceans on land
    wrongCount += 2;
    if (labelFits({ key: "Atlantic Ocean", label: "x", type: "ocean" }, [20, 5])) fail("ocean label on Africa", "accepted");
    if (labelFits({ key: "Pacific Ocean", label: "x", type: "ocean" }, [-30, 20])) fail("Pacific label in the Atlantic", "accepted");
    ok("at least 30 wrong answers", wrongCount >= 30, `only ${wrongCount}`);
}

// ---------- 12. levels per world and totals ----------
const perWorld = WORLDS.map((_, w) => LEVELS.filter((l) => l.world === w).length);

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(
    `all good: ${shapes.length} map shapes decode to closed rings, ${CITIES.length} cities land in the right country (${outsideChecks} outside checks), ${COUNTRIES.length} countries (${capsInside} capitals inside their shape, ${capsClose} just off the 1:110m coast), ${flagKeys.length} distinct flags, ${LEVELS.length} levels in ${WORLDS.length} worlds (${perWorld.join("/")}) are solvable (${stepCount.total} steps) and none is solved at the start, ${wrongCount} wrong answers rejected`,
);
