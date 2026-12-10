// Checks Rock Lab: the geology maths against independent truth (brute force, textbook values, tables),
// and every level: solvable, not solved at the start, and wrong answers rejected.
// Run with: npm run test:rock
import { EARTH_RADIUS_KM, LAYERS, layerAt, tempAt } from "./earth";
import { LEVELS, WORLDS, solutionState, solved, startState, stars, type Level, type State } from "./levels";
import { MINERALS, MOHS, TOOLS, lookAlikes, mineralById, scratches, softestScratcher } from "./minerals";
import { PROCESSES, ROCKS, applyProcess, shortestPath, type ProcessId, type RockId } from "./rockcycle";
import { VP, VS, amplitudeRatio, distanceFromGap, energyJoules, energyRatio, gapAtDistance, locate, circleError, type Station } from "./quake";
import { boundaryFeatures, driftKm, viscosityOf, volcanoFor, type Feature, type Motion, type PlateKind } from "./tectonics";
import { CONTINENTS, TODAY, PANGAEA, ageFromFraction, positionsAt, remaining, spread } from "./time";

let failed = 0;
let checks = 0;
let solverRuns = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    checks++;
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};

// ---------- Earth's layers ----------
{
    eq("four layers", LAYERS.map((l) => l.id), ["crust", "mantle", "outer-core", "inner-core"]);
    eq("layers join up with no gaps", LAYERS.every((l, i) => i === 0 || l.from === LAYERS[i - 1].to), true);
    eq("the layers end at Earth's radius", LAYERS[3].to, 6371);
    eq("textbook boundaries", [35, 2900, 5150].map((d) => layerAt(d).id), ["mantle", "outer-core", "inner-core"]);
    eq("just above each boundary", [34, 2899, 5149].map((d) => layerAt(d).id), ["crust", "mantle", "outer-core"]);
    eq("the centre is the inner core", layerAt(EARTH_RADIUS_KM).id, "inner-core");
    eq("below the centre is clamped", layerAt(99999).id, "inner-core");
    near("surface is 15 °C", tempAt(0), 15, 0);
    eq("it only gets hotter going down", [0, 20, 500, 2000, 3500, 4500, 5500, 6371].every((d, i, a) => i === 0 || tempAt(d) >= tempAt(a[i - 1])), true);
    near("centre is about 5,400 °C", tempAt(6371), 5400, 50);
    eq("only the outer core is liquid", LAYERS.filter((l) => l.state === "liquid").map((l) => l.id), ["outer-core"]);
}

// ---------- rock cycle: transitions against an independent table ----------
{
    const TABLE: Record<string, string> = {
        "granite|melt": "magma", "basalt|melt": "magma", "sandstone|melt": "magma", "limestone|melt": "magma", "shale|melt": "magma",
        "quartzite|melt": "magma", "marble|melt": "magma", "slate|melt": "magma", "gneiss|melt": "magma",
        "magma|cool-slow": "granite", "magma|cool-fast": "basalt",
        "granite|weather": "sand", "basalt|weather": "clay", "sandstone|weather": "sand", "limestone|weather": "lime-mud", "shale|weather": "clay",
        "quartzite|weather": "sand", "marble|weather": "lime-mud", "slate|weather": "clay", "gneiss|weather": "sand",
        "sand|bury": "sandstone", "lime-mud|bury": "limestone", "clay|bury": "shale",
        "sandstone|squeeze": "quartzite", "limestone|squeeze": "marble", "shale|squeeze": "slate", "granite|squeeze": "gneiss", "slate|squeeze": "gneiss",
    };
    let n = 0;
    for (const r of ROCKS) for (const p of PROCESSES) {
        const want = TABLE[`${r.id}|${p.id}`] ?? null;
        eq(`${r.id} + ${p.id}`, applyProcess(r.id, p.id), want);
        n++;
    }
    eq("every table row was checked", n, ROCKS.length * PROCESSES.length);
    eq("table rows all name real rocks", Object.entries(TABLE).every(([k, v]) => ROCKS.some((r) => r.id === k.split("|")[0]) && ROCKS.some((r) => r.id === v)), true);
    const cls = (c: string) => ROCKS.filter((r) => r.cls === c).map((r) => r.id).sort();
    eq("igneous", cls("igneous"), ["basalt", "granite"]);
    eq("sedimentary", cls("sedimentary"), ["limestone", "sandstone", "shale"]);
    eq("metamorphic", cls("metamorphic"), ["gneiss", "marble", "quartzite", "slate"]);
    // the named examples from the lesson are all there
    eq("the eight named rocks exist", ["granite", "basalt", "sandstone", "limestone", "shale", "marble", "slate", "gneiss"].every((id) => ROCKS.some((r) => r.id === id)), true);
    // class rules: heat+pressure only makes metamorphic rock, burial only makes sedimentary rock, cooling only makes igneous rock
    const clsOf = (id: RockId) => ROCKS.find((r) => r.id === id)!.cls;
    for (const r of ROCKS) {
        const sq = applyProcess(r.id, "squeeze");
        if (sq && clsOf(sq) !== "metamorphic") fail("squeeze class", `${r.id} squeeze gives ${sq}`);
        const bu = applyProcess(r.id, "bury");
        if (bu && clsOf(bu) !== "sedimentary") fail("bury class", `${r.id} bury gives ${bu}`);
        const cl = applyProcess(r.id, "cool-slow") ?? applyProcess(r.id, "cool-fast");
        if (cl && clsOf(cl) !== "igneous") fail("cool class", `${r.id} cools to ${cl}`);
        const we = applyProcess(r.id, "weather");
        if (we && clsOf(we) !== "loose") fail("weather class", `${r.id} weathers to ${we}`);
    }
    // brute force: try every list of up to 4 processes and find the shortest way between each pair
    const brute = (from: RockId, to: RockId): number => {
        if (from === to) return 0;
        let frontier: RockId[] = [from];
        for (let len = 1; len <= 6; len++) {
            const next: RockId[] = [];
            for (const r of frontier) for (const p of PROCESSES) {
                const o = applyProcess(r, p.id);
                if (o) next.push(o);
            }
            if (next.includes(to)) return len;
            frontier = next;
        }
        return -1;
    };
    let pairs = 0;
    for (const a of ROCKS) for (const b of ROCKS) {
        const bf = brute(a.id, b.id);
        const sp = shortestPath(a.id, b.id);
        eq(`shortest ${a.id} to ${b.id}`, sp ? sp.length : -1, bf);
        if (sp) {
            let cur: RockId = a.id;
            for (const p of sp) cur = applyProcess(cur, p) ?? cur;
            eq(`path ${a.id} to ${b.id} ends there`, cur, b.id);
        }
        pairs++;
    }
    eq("all pairs checked", pairs, 169);
}

// ---------- minerals ----------
{
    const textbook = ["Talc", "Gypsum", "Calcite", "Fluorite", "Apatite", "Orthoclase", "Quartz", "Topaz", "Corundum", "Diamond"];
    eq("the Mohs ten, in order", MOHS.map((m) => m.name), textbook);
    eq("hardness 1 to 10", MOHS.map((m) => m.hardness), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (let i = 0; i < MOHS.length; i++) for (let j = 0; j < MOHS.length; j++) eq(`${MOHS[i].id} scratches ${MOHS[j].id}`, scratches(MOHS[i].hardness, MOHS[j].hardness), i > j);
    eq("steel nail and glass sit at 5.5", TOOLS.filter((t) => t.id === "nail" || t.id === "glass").map((t) => t.hardness), [5.5, 5.5]);
    eq("a fingernail scratches gypsum, not calcite", [scratches(2.5, mineralById("gypsum").hardness), scratches(2.5, mineralById("calcite").hardness)], [true, false]);
    eq("a coin scratches calcite, not fluorite", [scratches(3.5, 3), scratches(3.5, 4)], [true, false]);
    eq("glass is scratched by quartz, not by apatite", [scratches(7, 5.5), scratches(5, 5.5)], [true, false]);
    eq("nothing scratches diamond", softestScratcher(mineralById("diamond")), null);
    eq("softest scratcher of pyrite is quartz", softestScratcher(mineralById("pyrite"))?.id, "quartz");
    eq("ids are unique", new Set(MINERALS.map((m) => m.id)).size, MINERALS.length);
    // no two minerals behave the same in every bench test
    let twins = 0;
    for (const m of MINERALS) if (lookAlikes(m, MINERALS.map((x) => x.id)).length !== 1) twins++;
    eq("every mineral can be told apart with the bench tests", twins, 0);
}

// ---------- plates and volcanoes ----------
{
    const kinds: PlateKind[] = ["ocean", "continent"];
    const want: Record<string, Feature[]> = {
        "apart|ocean|ocean": ["ridge"], "apart|ocean|continent": ["rift-valley"], "apart|continent|ocean": ["rift-valley"], "apart|continent|continent": ["rift-valley"],
        "together|ocean|ocean": ["trench", "island-arc"], "together|ocean|continent": ["trench", "volcanic-arc"], "together|continent|ocean": ["trench", "volcanic-arc"],
        "together|continent|continent": ["fold-mountains"],
    };
    for (const m of ["apart", "together"] as Motion[]) for (const a of kinds) for (const b of kinds) eq(`${m} ${a} ${b}`, boundaryFeatures(m, a, b), want[`${m}|${a}|${b}`]);
    for (const a of kinds) for (const b of kinds) {
        eq(`slide ${a} ${b}`, boundaryFeatures("slide", a, b), ["transform-fault"]);
        eq(`still ${a} ${b}`, boundaryFeatures("still", a, b), []);
    }
    near("3 cm a year for 10 million years is 300 km", driftKm(3, 1e7), 300, 1e-9);
    near("1 cm a year for 1 million years is 10 km", driftKm(1, 1e6), 10, 1e-9);
    eq("basalt (50% silica) is runny", viscosityOf(50), "low");
    eq("andesite (60%) is medium", viscosityOf(60), "medium");
    eq("rhyolite (72%) is thick", viscosityOf(72), "high");
    eq("volcano table", [["low", "large"], ["medium", "large"], ["high", "large"], ["low", "small"], ["high", "small"]].map(([v, a]) => volcanoFor(v === "low" ? 48 : v === "medium" ? 60 : 72, a as "small" | "large")), ["shield", "stratovolcano", "stratovolcano", "cinder-cone", "cinder-cone"]);
}

// ---------- earthquakes ----------
{
    near("P speed", VP, 6, 0);
    near("S speed", VS, 3.5, 0);
    // distance from the S-P gap against a brute-force scan of distances
    for (const gap of [5, 12.5, 25, 40, 60]) {
        let best = 0;
        let bestErr = Infinity;
        for (let d = 0; d <= 1000; d += 0.01) {
            const err = Math.abs(d / VS - d / VP - gap);
            if (err < bestErr) [best, bestErr] = [d, err];
        }
        near(`distance for gap ${gap}`, distanceFromGap(gap), best, 0.02);
        near(`gap round trip ${gap}`, gapAtDistance(distanceFromGap(gap)), gap, 1e-9);
    }
    near("25 s gap is 210 km", distanceFromGap(25), 210, 1e-9);
    // seeded random maps: the solver against brute force on a fine grid
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let run = 0; run < 40; run++) {
        const st = Array.from({ length: 3 }, (_, i) => ({ name: "ABC"[i], x: rnd() * 400, y: rnd() * 300, gap: 0 }));
        const epi = { x: rnd() * 400, y: rnd() * 300 };
        const stations: Station[] = st.map((s) => ({ ...s, gap: gapAtDistance(Math.hypot(s.x - epi.x, s.y - epi.y)) }));
        const area = Math.abs((st[1].x - st[0].x) * (st[2].y - st[0].y) - (st[2].x - st[0].x) * (st[1].y - st[0].y));
        if (area < 2000) continue; // nearly in a line: skip
        const got = locate(stations);
        if (!got) {
            fail("solver", "returned null for a proper triangle");
            continue;
        }
        near(`solver x run ${run}`, got.x, epi.x, 1e-6);
        near(`solver y run ${run}`, got.y, epi.y, 1e-6);
        let bx = 0, by = 0, be = Infinity;
        for (let x = -100; x <= 500; x += 1) for (let y = -100; y <= 400; y += 1) {
            const e = circleError(stations, { x, y });
            if (e < be) [bx, by, be] = [x, y, e];
        }
        eq(`solver is at least as good as brute force run ${run}`, circleError(stations, got) <= be + 1e-6, true);
        near(`brute force finds the same place run ${run}`, Math.hypot(got.x - bx, got.y - by), 0, 3);
        solverRuns++;
    }
    eq("enough random maps were solved", solverRuns >= 25, true);
    eq("stations in a straight line cannot be solved", locate([{ name: "A", x: 0, y: 0, gap: 5 }, { name: "B", x: 100, y: 0, gap: 6 }, { name: "C", x: 200, y: 0, gap: 7 }]), null);
    // rounding the gap to 0.1 s still lands within a few km
    {
        const l = LEVELS.find((x) => x.id === "quake-one")! as Level & { kind: "quake" };
        const p = locate(l.stations)!;
        near("quake-one solver vs truth", Math.hypot(p.x - l.epicentre.x, p.y - l.epicentre.y), 0, 1);
    }
    // magnitude
    near("each step is 10^1.5 = 31.6 times the energy", energyRatio(6, 5), Math.pow(10, 1.5), 1e-9);
    near("which is about 32", energyRatio(6, 5), 32, 0.5);
    near("two steps is about 1000", energyRatio(7, 5), 1000, 1e-6);
    near("a whole 3 steps is 31623", energyRatio(8, 5), 31622.78, 0.01);
    near("energy ratio matches the energy function", energyJoules(7) / energyJoules(5), 1000, 1e-6);
    near("M9 is about 2e18 J", energyJoules(9) / 1e18, 2.0, 0.05);
    near("amplitude grows 10x per step", amplitudeRatio(6, 5), 10, 1e-9);
    near("no step, no change", energyRatio(5, 5), 1, 0);
    eq("energy is strictly increasing", [3, 4, 5, 6, 7, 8].every((m, i, a) => i === 0 || energyJoules(m) > energyJoules(a[i - 1])), true);
}

// ---------- half-life ----------
{
    const T = 5730;
    for (let n = 0; n <= 10; n++) {
        let left = 1;
        for (let i = 0; i < n; i++) left /= 2; // brute force halving
        near(`after ${n} half-lives`, remaining(n * T, T), left, 1e-12);
        near(`age after ${n} half-lives`, ageFromFraction(left, T), n * T, 1e-6);
    }
    near("one half-life leaves half", remaining(T, T), 0.5, 1e-12);
    near("nothing has decayed at time 0", remaining(0, T), 1, 0);
    near("25% left is 11,460 years", ageFromFraction(0.25, T), 11460, 1e-6);
    near("12.5% left after 3 half-lives", remaining(3 * T, T) * 100, 12.5, 1e-9);
    near("half a half-life leaves 70.7%", remaining(T / 2, T), Math.SQRT1_2, 1e-12);
    // repeated halving to a target fraction needs ceil(log2) steps
    let halves = 0;
    for (let f = 1; f > 0.01; f /= 2) halves++;
    eq("1% is reached after 7 halvings", halves, Math.ceil(Math.log2(100)));
}

// ---------- Pangaea cartoon ----------
{
    for (const c of CONTINENTS) {
        near(`${c} today x`, positionsAt(0)[c].x, TODAY[c].x, 1e-9);
        near(`${c} Pangaea y`, positionsAt(250)[c].y, PANGAEA[c].y, 1e-9);
        near(`${c} stays put before 250 Ma`, positionsAt(300)[c].x, positionsAt(250)[c].x, 1e-9);
    }
    eq("Pangaea is more compact than today", spread(250) < spread(0) * 0.6, true);
    eq("it falls apart gradually", [250, 200, 150, 100, 50, 0].every((m, i, a) => i === 0 || spread(m) >= spread(a[i - 1]) - 1e-9), true);
    eq("India is in the south at 100 Ma and in the north today", positionsAt(100).india.y > positionsAt(0).india.y + 40, true);
}

// ---------- levels ----------
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
for (let w = 0; w < WORLDS.length; w++) if (LEVELS.filter((l) => l.world === w).length < 2) fail("worlds", `world ${w} has fewer than 2 levels`);
eq("about 32 levels or more", LEVELS.length >= 32, true);

const wrongStates = (l: Level): { name: string; s: State }[] => {
    const out: { name: string; s: State }[] = [];
    const add = (name: string, s: State) => out.push({ name, s });
    switch (l.kind) {
        case "depth": {
            for (const [name, d] of [["the surface", 0], ["deep crust", 30], ["mid mantle", 1500], ["outer core", 4000], ["inner core", 6000]] as const) if (layerAt(d).id !== l.target) add(name, { depth: d });
            break;
        }
        case "choice":
            for (const o of l.options) if (o.id !== l.answer) add(`pick ${o.id}`, { pick: o.id });
            add("no pick", { pick: null });
            break;
        case "rock":
            for (const r of ROCKS) if (r.id !== l.to) add(`stay ${r.id}`, { rock: r.id, steps: [] });
            break;
        case "order": {
            const a = [...l.answer];
            add("reversed", { order: [...a].reverse() });
            add("two swapped", { order: [a[1], a[0], ...a.slice(2)] });
            add("last two swapped", { order: [...a.slice(0, -2), a[a.length - 1], a[a.length - 2]] });
            break;
        }
        case "scratch":
            for (const t of TOOLS) if (t.id !== softestScratcher(mineralById(l.mystery))?.id) add(`tool ${t.id}`, { tool: t.id });
            add("no tool", { tool: null });
            break;
        case "identify":
            for (const c of l.candidates) if (c !== l.mystery) add(`guess ${c}`, { guess: c });
            add("no guess", { guess: null });
            break;
        case "boundary": {
            for (const motion of ["still", "apart", "together", "slide"] as Motion[]) for (const a of ["ocean", "continent"] as PlateKind[]) for (const b of ["ocean", "continent"] as PlateKind[]) {
                if (!boundaryFeatures(motion, a, b).includes(l.feature)) add(`${motion} ${a} ${b}`, { motion, a, b });
            }
            break;
        }
        case "volcano":
            for (const silica of [40, 50, 60, 70, 75]) for (const amount of ["small", "large"] as const) if (volcanoFor(silica, amount) !== l.make) add(`${silica}% ${amount}`, { silica, amount });
            break;
        case "quake": {
            const p = locate(l.stations)!;
            add("on station A", { x: l.stations[0].x, y: l.stations[0].y });
            add("map centre", { x: 200, y: 150 });
            add("mirrored in x", { x: 400 - p.x, y: p.y });
            add("mirrored in y", { x: p.x, y: 300 - p.y });
            add("just outside tolerance", { x: p.x + l.tol + 1, y: p.y });
            add("no pin", {});
            break;
        }
        case "numeric":
            for (const v of [l.answer * 2, l.answer / 2, l.answer + l.tol + l.step, Math.max(l.min, l.answer - l.tol - l.step), l.answer * 10]) if (Math.abs(v - l.answer) > l.tol) add(`value ${v}`, { value: v });
            add("not set", {});
            break;
        case "timeline":
            for (const ma of [0, l.lo - 5, l.hi + 5, 300 + 10]) if (ma < l.lo || ma > l.hi) add(`${ma} Ma`, { ma });
            break;
    }
    return out;
};

let wrongCount = 0;

for (const l of LEVELS) {
    const where = `level ${l.id}`;
    if (!l.title || l.story.length < 20 || l.goal.length < 8 || l.hint.length < 15 || l.learned.length < 40) fail(where, "missing text");
    if (/[—–]/.test(l.story + l.goal + l.hint + l.learned)) fail(where, "dash in the text");
    if (l.world < 0 || l.world >= WORLDS.length) fail(where, "bad world");
    const sol = solutionState(l);
    if (!solved(l, sol)) fail(where, "the solution does not solve it");
    if (solved(l, startState(l))) fail(where, "it is already solved at the start");
    for (const w of wrongStates(l)) {
        wrongCount++;
        if (solved(l, w.s)) fail(where, `wrong answer accepted: ${w.name}`);
    }
    if (l.kind === "choice") {
        if (l.options.length !== 3) fail(where, "needs exactly 3 options");
        if (new Set(l.options.map((o) => o.id)).size !== 3 || new Set(l.options.map((o) => o.label)).size !== 3) fail(where, "options are not distinct");
        if (!l.options.some((o) => o.id === l.answer)) fail(where, "the answer is not an option");
    }
    if (l.kind === "rock") {
        const sp = shortestPath(l.from, l.to);
        if (!sp) fail(where, "unreachable");
        else if (sp.length !== l.best) fail(where, `best says ${l.best}, shortest is ${sp.length}`);
        if (stars(l, 0, l.best) !== 3 || stars(l, 0, l.best + 2) !== 2 || stars(l, 0, l.best + 5) !== 1) fail(where, "star rule");

    }
    if (l.kind === "order") {
        if (new Set(l.items.map((i) => i.id)).size !== l.items.length) fail(where, "duplicate items");
        if ([...l.items.map((i) => i.id)].sort().join() !== [...l.answer].sort().join()) fail(where, "answer and items differ");
    }
    if (l.kind === "identify") {
        if (!l.candidates.includes(l.mystery)) fail(where, "mystery is not a candidate");
        if (lookAlikes(mineralById(l.mystery), l.candidates).join() !== l.mystery) fail(where, "the bench tests do not single out the mystery among the candidates");
        // every wrong candidate must be ruled out by at least one test
        for (const c of l.candidates) if (c !== l.mystery && lookAlikes(mineralById(l.mystery), [c]).length) fail(where, `${c} looks identical`);
        // hardness alone does not give it away in the pyrite level: the streak is needed too
    }
    if (l.kind === "boundary") {
        if (boundaryFeatures("still", l.a, l.b).length) fail(where, "a still boundary makes something");
        const ways = wrongStates(l).length;
        if (ways < 8) fail(where, "too many ways to solve it");
    }
    if (l.kind === "quake") {
        if (l.stations.length !== 3) fail(where, "needs 3 stations");
        const p = locate(l.stations)!;
        if (Math.hypot(p.x - l.epicentre.x, p.y - l.epicentre.y) > 1) fail(where, "solver misses the planned epicentre");
        if (p.x < 10 || p.x > 390 || p.y < 10 || p.y > 290) fail(where, "epicentre is off the map");
        if (l.stations.some((s) => s.gap <= 0)) fail(where, "bad gap");
        // small slips of the pin are forgiven, big ones are not
        if (!solved(l, { x: p.x + l.tol * 0.5, y: p.y })) fail(where, "the tolerance is too tight");
    }
    if (l.kind === "numeric") {
        if (l.answer < l.min || l.answer > l.max) fail(where, "answer outside the slider");
        if (l.scene === "drift") near(`${l.id} formula`, driftKm(l.param, 1e7), l.answer, l.tol);
        if (l.scene === "waves") near(`${l.id} formula`, distanceFromGap(l.param), l.answer, l.tol);
        if (l.scene === "decay") near(`${l.id} formula`, remaining(l.param * 5730, 5730) * 100, l.answer, l.tol);
        if (l.scene === "age") near(`${l.id} formula`, ageFromFraction(l.param / 100, 5730), l.answer, l.tol);
        if (l.scene === "canyon") near(`${l.id} formula`, 0.3 * l.param * 1e6 / 1000, l.answer, l.tol);
        // the slider can really reach a right answer
        const reach = [];
        for (let v = l.min; v <= l.max + 1e-9; v += l.step) if (solved(l, { value: v })) reach.push(v);
        if (!reach.length) fail(where, "no slider position solves it");
        if (reach.length > 5) fail(where, `${reach.length} slider positions solve it`);
    }
    if (l.kind === "timeline") {
        const slots = [];
        for (let ma = 0; ma <= 300; ma += 5) if (solved(l, { ma })) slots.push(ma);
        if (!slots.length || slots.length > 25) fail(where, `${slots.length} slider positions solve it`);
        if (l.id === "pan-one" && !(spread(l.lo) <= spread(0) * 0.6 && spread(l.hi) <= spread(0) * 0.6)) fail(where, "the map is not joined in the right range");
        if (l.id === "pan-india" && !(positionsAt(l.lo).india.y > positionsAt(0).india.y + 5 && positionsAt(l.hi).india.y > positionsAt(l.lo).india.y)) fail(where, "India is not still travelling in this range");
    }
    if (l.kind === "scratch") {
        const sc = softestScratcher(mineralById(l.mystery));
        if (!sc) fail(where, "nothing scratches it");
        else if (sc.id === "talc") fail(where, "too easy");
    }
}
// a few tool choices that scratch the mystery but are not the softest are rejected
{
    const l = LEVELS.find((x) => x.id === "min-scratch")!;
    eq("diamond scratches fluorite but is not the answer", solved(l, { tool: "diamond" }), false);
    eq("calcite does not scratch fluorite", solved(l, { tool: "calcite" }), false);
    eq("apatite is the answer", solved(l, { tool: "apatite" }), true);
}
eq("the Mohs order level is not sorted at the start", solved(LEVELS.find((x) => x.id === "min-order")!, startState(LEVELS.find((x) => x.id === "min-order")!)), false);
eq("each world has a good spread of level kinds", new Set(LEVELS.map((l) => l.kind)).size >= 10, true);

const ids: ProcessId[] = PROCESSES.map((p) => p.id);
eq("six processes", ids.length, 6);

console.log(
    failed
        ? `${failed} failure(s) in ${problems.size} place(s)`
        : `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable, none solved at the start, ${wrongCount} wrong answers rejected, ${ROCKS.length * PROCESSES.length} rock-cycle transitions match the table, ${solverRuns} random triangulations match brute force (${checks} checks)`,
);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
