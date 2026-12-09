// Checks Nature Lab: the life cycle orders, food chain arrows, the plant model, the population model,
// the habitat / adaptation / animal group answer keys (with the common myths), every level, and the text rules.
// The expected answers here are written out by hand from textbook facts, not read back from the game data.
// Run with: npm run test:nature
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { EATS, SPECIES } from "./data";
import { LEVELS, POP, POP_MONTHS, POP_START, WORLDS, badArrows, growPot, growthRate, isBackwards, potStatus, simulate, solutionState, solved, startState, whatIfMet, wrongItems, type Arrow, type Level, type PotSetting, type Removed, type State } from "./nature";

let failed = 0;
let rejected = 0;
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
const level = (id: string) => LEVELS.find((l) => l.id === id)!;
/** a wrong answer that the game must reject */
const mustReject = (where: string, l: Level, s: State) => {
    if (solved(l, s)) fail(where, "a wrong answer was accepted");
    else rejected++;
};
const permutations = <T>(a: T[]): T[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));

// ---------- life cycles: textbook order ----------
const CYCLES: Record<string, string[]> = {
    "life-frog": ["egg", "tadpole", "froglet", "frog"],
    "life-butterfly": ["egg", "caterpillar", "chrysalis", "butterfly"],
    "life-plant": ["seed", "sprout", "plant", "flower", "fruit"],
    "life-chicken": ["egg", "hatching", "chick", "hen"],
    "life-human": ["baby", "child", "adult", "elder"],
    "autumn-leaves": ["summer", "shorter", "colours", "fall", "winter"],
};
let permsChecked = 0;
for (const [id, order] of Object.entries(CYCLES)) {
    const l = level(id);
    if (l.kind !== "order") {
        fail(id, "should be an ordering level");
        continue;
    }
    eq(`${id}: stage order`, l.stages.map((s) => s.id), order);
    if (!solved(l, { kind: "order", placed: order })) fail(id, "the right order was rejected");
    for (const p of permutations(order)) {
        if (p.join() === order.join()) continue;
        permsChecked++;
        mustReject(`${id}: wrong order`, l, { kind: "order", placed: p });
    }
    mustReject(`${id}: empty boxes`, l, { kind: "order", placed: order.map(() => null) });
    mustReject(`${id}: one box empty`, l, { kind: "order", placed: order.map((x, i) => (i === 2 ? null : x)) });
    mustReject(`${id}: last card repeated`, l, { kind: "order", placed: order.map((x, i) => (i === order.length - 1 ? order[i - 1] : x)) });
    mustReject(`${id}: last box empty`, l, { kind: "order", placed: order.map((x, i) => (i === order.length - 1 ? null : x)) });
    mustReject(`${id}: same card twice`, l, { kind: "order", placed: order.map(() => order[0]) });
    eq(`${id}: the tray holds every card once`, [...l.tray].sort(), [...order].sort());
    if (l.tray.join() === order.join()) fail(id, "the tray starts in the right order");
}
// the story of a frog and a butterfly really ends in the adult
eq("frog ends as a frog", level("life-frog").kind === "order" && (level("life-frog") as Level & { kind: "order" }).stages.at(-1)?.id, "frog");

// ---------- food chains ----------
const PRODUCERS = ["grass", "berries", "pondweed", "plankton"];
const CHAINS: Record<string, string[]> = {
    "chain-meadow": ["grass", "rabbit", "fox"],
    "chain-pond": ["pondweed", "snail", "frog", "heron"],
    "chain-ocean": ["plankton", "krill", "penguin", "seal"],
};
for (const [a, b] of EATS) {
    if (PRODUCERS.includes(b)) fail("eats table", `${b} is a plant, so nothing gives it energy: ${a} -> ${b}`);
    if (!SPECIES[a] || !SPECIES[b]) fail("eats table", `unknown species in ${a} -> ${b}`);
}
for (const [id, chain] of Object.entries(CHAINS)) {
    const l = level(id);
    if (l.kind !== "chain") {
        fail(id, "should be a chain level");
        continue;
    }
    const good: Arrow[] = chain.slice(1).map((c, i) => [chain[i], c]);
    eq(`${id}: the chain starts with a producer`, PRODUCERS.includes(chain[0]), true);
    if (!solved(l, { kind: "chain", arrows: good })) fail(id, "the right arrows were rejected");
    if (!solved(l, { kind: "chain", arrows: [...good].reverse() })) fail(id, "the order the arrows are drawn in should not matter");
    mustReject(`${id}: all arrows backwards`, l, { kind: "chain", arrows: good.map(([a, b]) => [b, a] as Arrow) });
    mustReject(`${id}: first arrow backwards`, l, { kind: "chain", arrows: good.map((x, i) => (i === 0 ? ([x[1], x[0]] as Arrow) : x)) });
    mustReject(`${id}: a link is missing`, l, { kind: "chain", arrows: good.slice(1) });
    mustReject(`${id}: no arrows`, l, { kind: "chain", arrows: [] });
    mustReject(`${id}: skipping a link`, l, { kind: "chain", arrows: [[chain[0], chain[2]], ...good.slice(1)] });
    mustReject(`${id}: an extra arrow`, l, { kind: "chain", arrows: [...good, [chain[0], chain[chain.length - 1]]] });
    mustReject(`${id}: the same arrow twice`, l, { kind: "chain", arrows: [...good, good[0]] });
    if (!isBackwards([good[0][1], good[0][0]])) fail(id, "a backwards arrow should be recognised");
    eq(`${id}: no bad arrows in the answer`, badArrows(good).length, 0);
    eq(`${id}: backwards arrows are bad`, badArrows(good.map(([a, b]) => [b, a] as Arrow)).length, good.length);
}
{
    const l = level("web-wood");
    const web: Arrow[] = [["grass", "mouse"], ["berries", "mouse"], ["grass", "rabbit"], ["rabbit", "fox"], ["mouse", "fox"], ["mouse", "owl"]];
    if (l.kind !== "chain") fail("web-wood", "should be a chain level");
    else {
        if (!solved(l, { kind: "chain", arrows: web })) fail("web-wood", "the right web was rejected");
        eq("web-wood: the mouse is eaten by two animals", web.filter((a) => a[0] === "mouse").length, 2);
        for (let i = 0; i < web.length; i++) mustReject(`web: missing ${web[i].join(">")}`, l, { kind: "chain", arrows: web.filter((_, k) => k !== i) });
        for (let i = 0; i < web.length; i++) mustReject(`web: ${web[i].join(">")} reversed`, l, { kind: "chain", arrows: web.map((a, k) => (k === i ? ([a[1], a[0]] as Arrow) : a)) });
        mustReject("web: owl eats rabbit is not in this web", l, { kind: "chain", arrows: [...web, ["rabbit", "owl"]] });
    }
}

// ---------- plant model ----------
{
    const lights = [0, 1, 2] as const;
    const waters = [0, 1, 2, 3] as const;
    for (const light of lights) for (const water of waters) {
        const p: PotSetting = { light, water };
        const h = growPot(p);
        eq(`plant ${light}/${water}: 11 heights for 10 days`, h.length, 11);
        for (let d = 1; d < h.length; d++) if (h[d] < h[d - 1] - 1e-9) fail(`plant ${light}/${water}`, "the plant shrinks");
        if (light === 0 || water === 0 || water === 3) {
            eq(`plant ${light}/${water}: does not grow`, h[10], 1);
            eq(`plant ${light}/${water}: growth rate`, growthRate(p), 0);
            if (potStatus(p) === "healthy" || potStatus(p) === "weak") fail(`plant ${light}/${water}`, "should not look alive and growing");
        } else if (!(h[10] > 1)) fail(`plant ${light}/${water}`, "enough light and water should grow");
    }
    eq("no water: wilting", potStatus({ light: 2, water: 0 }), "thirsty");
    eq("no light: pale", potStatus({ light: 0, water: 2 }), "dark");
    eq("too much water: drowned", potStatus({ light: 2, water: 3 }), "drowned");
    eq("bright and just right: healthy", potStatus({ light: 2, water: 2 }), "healthy");
    eq("bright, a little water: healthy", potStatus({ light: 2, water: 1 }), "healthy");
    eq("shade and a little water: weak", potStatus({ light: 1, water: 1 }), "weak");
    near("bright and just right grows 13 cm in 10 days", growPot({ light: 2, water: 2 })[10], 13, 1e-9);
    near("shade and just right grows 7 cm", growPot({ light: 1, water: 2 })[10], 7, 1e-9);
    near("shade and a little water grows 4 cm", growPot({ light: 1, water: 1 })[10], 4, 1e-9);
    // more light is better (with good water); more water is better until it floods
    for (const w of [1, 2] as const) eq(`more light grows more (water ${w})`, [1, 2].every((l) => growPot({ light: l as 1 | 2, water: w })[10] > growPot({ light: (l - 1) as 0 | 1, water: w })[10]), true);
    eq("more water helps up to just right", growPot({ light: 2, water: 2 })[10] > growPot({ light: 2, water: 1 })[10] && growPot({ light: 2, water: 1 })[10] > growPot({ light: 2, water: 0 })[10], true);
    eq("flooding is worse than just right", growPot({ light: 2, water: 3 })[10] < growPot({ light: 2, water: 2 })[10], true);
}

// ---------- population model ----------
{
    const base = simulate(-1);
    eq("sixty months of data", base.length, POP_MONTHS + 1);
    const { K, rg, a, b, mr, c, e, mf } = POP;
    const [g0, r0, f0] = POP_START;
    // the starting numbers are a balance point: every growth rate is zero
    near("grass is in balance", rg * g0 * (1 - g0 / K) - a * g0 * r0, 0, 1e-9);
    near("rabbits are in balance", b * a * g0 * r0 - mr * r0 - c * r0 * f0, 0, 1e-9);
    near("foxes are in balance", e * c * r0 * f0 - mf * f0, 0, 1e-9);
    for (const row of base) for (let i = 0; i < 3; i++) near("nothing removed: lines stay flat", row[i], POP_START[i], POP_START[i] * 0.01);
    // no species goes negative, whatever is removed
    for (const r of [-1, 0, 1, 2] as Removed[]) for (const row of simulate(r)) if (row.some((v) => v < 0 || !Number.isFinite(v))) fail("population", `negative or broken number when removing ${r}`);
    // a finer time step gives the same answer (the result is not an artefact of the step size)
    {
        const coarse = simulate(2);
        let [g, r] = [g0, r0];
        const f = 0;
        const dt = 0.005;
        for (let i = 0; i < Math.round(POP_MONTHS / dt); i++) {
            const dg = rg * g * (1 - g / K) - a * g * r;
            const dr = b * a * g * r - mr * r - c * r * f;
            g += dt * dg;
            r += dt * dr;
        }
        near("a finer step agrees (grass)", coarse[POP_MONTHS][0], g, 1.5);
        near("a finer step agrees (rabbits)", coarse[POP_MONTHS][1], r, 1.5);
    }
    // remove the foxes: rabbits grow first, then the grass shrinks
    {
        const s = simulate(2);
        eq("no foxes stay at zero", s.every((row) => row[2] === 0), true);
        const rise = s.findIndex((row) => row[1] > r0 * 1.3);
        eq("rabbits rise by more than 30%", rise > 0, true);
        const grassFall = s.findIndex((row) => row[0] < g0 * 0.85);
        eq("then the grass falls below 85%", grassFall > rise, true);
        eq("at first the grass is still fine when rabbits start to rise", s[rise][0] > g0 * 0.85, true);
        eq("rabbits end well above where they started", s[POP_MONTHS][1] > r0 * 1.3, true);
        eq("grass ends well below where it started", s[POP_MONTHS][0] < g0 * 0.7, true);
    }
    // remove the rabbits: the foxes starve and the grass grows thick
    {
        const s = simulate(1);
        eq("no rabbits: the foxes die out", s[POP_MONTHS][2] < f0 * 0.05, true);
        eq("no rabbits: the grass grows thicker", s[POP_MONTHS][0] > g0 * 1.5, true);
        eq("the foxes only ever go down", s.every((row, i) => i === 0 || row[2] <= s[i - 1][2] + 1e-9), true);
    }
    // remove the grass: the rabbits starve, and then so do the foxes
    {
        const s = simulate(0);
        eq("no grass: rabbits fall", s[30][1] < r0 * 0.3, true);
        eq("no grass: foxes fall too", s[POP_MONTHS][2] < f0 * 0.1, true);
        eq("no grass stays at zero", s.every((row) => row[0] === 0), true);
    }
    // which choices meet each goal
    const winners = (goal: "rabbitsUpThenGrassDown" | "grassThrives") => ([-1, 0, 1, 2] as Removed[]).filter((r) => whatIfMet(goal, r));
    eq("only taking the foxes away makes rabbits boom and grass shrink", winners("rabbitsUpThenGrassDown"), [2]);
    eq("only taking the rabbits away makes the grass thicker", winners("grassThrives"), [1]);
}

// ---------- answer keys, written by hand from textbook facts ----------
const KEYS: Record<string, Record<string, string>> = {
    "plant-parts": { roots: "drink", stem: "carry", leaves: "food", flower: "seeds" },
    roles: { grass: "producer", oak: "producer", rabbit: "consumer", fox: "consumer", caterpillar: "consumer", mushroom: "decomposer", bacteria: "decomposer" },
    "habitat-1": { camel: "desert", scorpion: "desert", dolphin: "ocean", shark: "ocean", polarbear: "polar", penguin: "polar" },
    "habitat-2": { parrot: "rainforest", sloth: "rainforest", duck: "pond", pondfrog: "pond", lion: "grassland", zebra: "grassland" },
    "adapt-1": { hump: "fat", fur: "warm", cactusstem: "water", spines: "guard", gills: "breathe" },
    "adapt-2": { neck: "high", eyes: "night", feet: "paddle", paws: "dig" },
    features: { "f-mammal": "mammals", "f-bird": "birds", "f-reptile": "reptiles", "f-amphibian": "amphibians", "f-fish": "fish", "f-insect": "insects" },
    "classify-1": { elephant: "mammals", cat: "mammals", eagle: "birds", penguin2: "birds", shark2: "fish", goldfish: "fish" },
    "classify-2": { bat: "mammals", dolphin2: "mammals", whale: "mammals", ladybird: "insects", ant: "insects", spider: "neither" },
    "winter-plans": { swallow: "migrate", whale2: "migrate", hedgehog: "hibernate", bat2: "hibernate", fox2: "active", squirrel: "active" },
    recycle: { banana: "compost", core: "compost", eggshell: "compost", jar: "recycle", can: "recycle", paper: "recycle", bottle: "recycle", crisps: "rubbish", gum: "rubbish" },
    "help-nature": { flowers: "nectar", logs: "home", bowl: "drink", feeder: "winterfood" },
};
let sortWrong = 0;
for (const [id, key] of Object.entries(KEYS)) {
    const l = level(id);
    if (l.kind !== "sort") {
        fail(id, "should be a sorting level");
        continue;
    }
    eq(`${id}: same cards as the key`, l.items.map((i) => i.id).sort(), Object.keys(key).sort());
    for (const i of l.items) eq(`${id}/${i.id}: answer`, i.bin, key[i.id]);
    for (const i of l.items) if (!l.bins.some((b) => b.id === i.bin)) fail(id, `${i.id} belongs to a missing group`);
    eq(`${id}: the key is accepted`, solved(l, { kind: "sort", put: key }), true);
    eq(`${id}: nothing is wrong in the key`, wrongItems(l, key).length, 0);
    // every card in every wrong group is rejected
    for (const i of l.items) for (const b of l.bins) {
        if (b.id === key[i.id]) continue;
        sortWrong++;
        mustReject(`${id}: ${i.id} in ${b.id}`, l, { kind: "sort", put: { ...key, [i.id]: b.id } });
        if (!wrongItems(l, { ...key, [i.id]: b.id }).includes(i.id)) fail(id, "the wrong card is not pointed out");
    }
    for (const i of l.items) mustReject(`${id}: ${i.id} not placed`, l, { kind: "sort", put: { ...key, [i.id]: null } });
    // the groups are each used and have different names
    eq(`${id}: groups are distinct`, new Set(l.bins.map((b) => b.id)).size, l.bins.length);
    for (const b of l.bins) if (!l.items.some((i) => i.bin === b.id)) fail(id, `nobody belongs in ${b.id}`);
}
// the myths, one by one
{
    const c2 = level("classify-2") as Level & { kind: "sort" };
    const key = KEYS["classify-2"];
    for (const [animal, wrongBin] of [["bat", "neither"], ["dolphin2", "neither"], ["whale", "neither"], ["spider", "insects"], ["spider", "mammals"], ["bat", "insects"]] as const)
        mustReject(`myth: ${animal} is not in ${wrongBin}`, c2, { kind: "sort", put: { ...key, [animal]: wrongBin } });
    const a1 = level("adapt-1") as Level & { kind: "sort" };
    mustReject("myth: a camel hump does not store water", a1, { kind: "sort", put: { ...KEYS["adapt-1"], hump: "water" } });
    mustReject("myth: the hump is not for keeping warm", a1, { kind: "sort", put: { ...KEYS["adapt-1"], hump: "warm" } });
    eq("the adaptation level teaches that humps store fat", /fat/.test(a1.tip) && /not water/.test(a1.tip), true);
    eq("the spider card explains eight legs", /eight legs/.test(c2.items.find((i) => i.id === "spider")!.note ?? ""), true);
}

// ---------- plants: pick, choose, garden ----------
{
    const l = level("plant-needs");
    if (l.kind !== "pick") fail("plant-needs", "should be a pick level");
    else {
        const need = ["light", "water", "air", "warmth", "soil"];
        eq("plant-needs: the five needs", [...l.correct].sort(), [...need].sort());
        eq("plant-needs: accepted", solved(l, { kind: "pick", chosen: [...need].reverse() }), true);
        for (const x of need) mustReject(`plant-needs: ${x} missing`, l, { kind: "pick", chosen: need.filter((n) => n !== x) });
        for (const x of ["sweets", "music", "tv"]) mustReject(`plant-needs: ${x} added`, l, { kind: "pick", chosen: [...need, x] });
        mustReject("plant-needs: nothing", l, { kind: "pick", chosen: [] });
        mustReject("plant-needs: only the wrong ones", l, { kind: "pick", chosen: ["sweets", "music", "tv"] });
        mustReject("plant-needs: a need twice", l, { kind: "pick", chosen: [...need.slice(1), "light", "light"] });
    }
    const q = level("plant-leaf");
    if (q.kind !== "choose") fail("plant-leaf", "should be a choose level");
    else {
        eq("plant-leaf: the answer is making food", /make food/.test(q.options[q.answer]), true);
        q.options.forEach((_, i) => {
            if (i !== q.answer) mustReject(`plant-leaf: option ${i}`, q, { kind: "choose", answer: i });
        });
        mustReject("plant-leaf: no answer", q, { kind: "choose", answer: null });
    }
    // garden: the answer settings and a few wrong ones
    const g1 = level("garden-1");
    const g2 = level("garden-2");
    const g3 = level("garden-3");
    const pots = (...p: [number, number][]): State => ({ kind: "garden", pots: p.map(([light, water]) => ({ light, water }) as PotSetting) });
    eq("garden-1: bright and just right x3", solved(g1, pots([2, 2], [2, 2], [2, 2])), true);
    eq("garden-1: shade with a little more water is fine too", solved(g1, pots([1, 2], [2, 1], [2, 2])), true);
    mustReject("garden-1: the start", g1, startState(g1));
    mustReject("garden-1: one pot dark", g1, pots([2, 2], [0, 2], [2, 2]));
    mustReject("garden-1: one pot flooded", g1, pots([2, 2], [2, 3], [2, 2]));
    mustReject("garden-1: one pot dry", g1, pots([2, 0], [2, 2], [2, 2]));
    mustReject("garden-1: all shade and a little water", g1, pots([1, 1], [1, 1], [1, 1]));
    eq("garden-2: no light, no water, everything", solved(g2, pots([0, 2], [2, 0], [2, 2])), true);
    mustReject("garden-2: pots in the wrong order", g2, pots([2, 0], [0, 2], [2, 2]));
    mustReject("garden-2: the start", g2, startState(g2));
    mustReject("garden-2: flooded instead of dry", g2, pots([0, 2], [2, 3], [2, 2]));
    mustReject("garden-2: no light and no water in pot A", g2, pots([0, 0], [2, 0], [2, 2]));
    eq("garden-3: flooded, healthy, weak", solved(g3, pots([2, 3], [2, 2], [1, 1])), true);
    mustReject("garden-3: all three healthy", g3, pots([2, 2], [2, 2], [2, 2]));
    mustReject("garden-3: dry instead of flooded", g3, pots([2, 0], [2, 2], [1, 1]));
    mustReject("garden-3: C healthy", g3, pots([2, 3], [2, 2], [2, 2]));
}

// ---------- every level ----------
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
if (LEVELS.length < 28) fail("levels", `only ${LEVELS.length} levels`);
WORLDS.forEach((_, w) => {
    if (LEVELS.filter((l) => l.world === w).length < 4) fail("worlds", `world ${w} has fewer than 4 levels`);
});
for (const l of LEVELS) {
    if (l.world < 0 || l.world >= WORLDS.length) fail(l.id, "unknown world");
    if (!solved(l, solutionState(l))) fail(l.id, "the solution does not solve it");
    if (solved(l, startState(l))) fail(l.id, "it is already solved at the start");
    if (!l.title || !l.story || !l.hint || l.tip.length < 30) fail(l.id, "missing text");
    if (l.kind === "sort") {
        eq(`${l.id}: unique card ids`, new Set(l.items.map((i) => i.id)).size, l.items.length);
        if (l.bins.length < 3 || l.items.length < 4) fail(l.id, "too small to be a puzzle");
    }
    if (l.kind === "choose") {
        eq(`${l.id}: 3 or more different options`, new Set(l.options).size >= 3, true);
        eq(`${l.id}: the answer is one of the options`, l.answer >= 0 && l.answer < l.options.length, true);
    }
    if (l.kind === "chain") {
        const ids = l.nodes.map((n) => n.id);
        eq(`${l.id}: the links are exactly the eats table among these animals`, [...l.links.map((x) => x.join(">"))].sort(), EATS.filter(([x, y]) => ids.includes(x) && ids.includes(y)).map((x) => x.join(">")).sort());
        for (const n of l.nodes) if (n.x < 50 || n.x > 550 || n.y < 50 || n.y > 290) fail(l.id, `${n.id} is too close to the edge`);
        for (const n of l.nodes) for (const m of l.nodes) if (n.id < m.id && Math.hypot(n.x - m.x, n.y - m.y) < 120) fail(l.id, `${n.id} and ${m.id} are too close`);
    }
    if (l.kind === "garden") {
        eq(`${l.id}: three pots`, [l.start.length, l.want.length], [3, 3]);
    }
}

// ---------- text rules ----------
let longestSentence = 0;
let fileCount = 0;
{
    const texts: [string, string][] = [];
    for (const l of LEVELS) {
        texts.push([`${l.id} title`, l.title], [`${l.id} story`, l.story], [`${l.id} hint`, l.hint], [`${l.id} tip`, l.tip]);
        if (l.kind === "order") l.stages.forEach((s) => texts.push([`${l.id}/${s.id}`, `${s.label}. ${s.note ?? ""}`]));
        if (l.kind === "sort") {
            l.items.forEach((i) => texts.push([`${l.id}/${i.id}`, `${i.label}. ${i.note ?? ""}`]));
            l.bins.forEach((b) => texts.push([`${l.id}/${b.id}`, b.label]));
        }
        if (l.kind === "choose") l.options.forEach((o, i) => texts.push([`${l.id} option ${i}`, o]));
        if (l.kind === "choose") texts.push([`${l.id} question`, l.question]);
    }
    for (const s of Object.values(SPECIES)) texts.push([`species ${s.id}`, `${s.label}. ${s.note ?? ""}`]);
    for (const w of WORLDS) texts.push([`world ${w.title}`, `${w.title}. ${w.blurb}`]);
    let longest = 0;
    for (const [where, t] of texts) {
        if (/[—–]/.test(t)) fail(where, "has a dash that looks like an em-dash or en-dash");
        for (const sentence of t.split(/(?<=[.!?])\s+/)) {
            const words = sentence.trim().split(/\s+/).filter(Boolean).length;
            longest = Math.max(longest, words);
            if (words > 18) fail(where, `a sentence has ${words} words: "${sentence.slice(0, 50)}..."`);
        }
        if (/\s{2,}/.test(t) || /\r/.test(t)) fail(where, "stray spaces or CR");
    }
    // the code files too: no em-dashes in what the child reads, no CR line endings, no absolute paths
    const dirs = ["app/playground/components/nature", "app/playground/nature-lab"];
    const files = [...dirs.flatMap((d) => readdirSync(join(process.cwd(), d)).map((f) => join(d, f))), "app/playground/components/NatureLab.tsx"].filter((f) => /\.tsx?$/.test(f));
    for (const f of files) {
        const src = readFileSync(join(process.cwd(), f), "utf8");
        if (/\r/.test(src)) fail(f, "has CR line endings");
        if (/\/(mnt|home|Users)\/|[A-Z]:\\/.test(src.replace(/https?:\/\/\S+/g, ""))) fail(f, "has an absolute path");
        if (!f.endsWith("page.tsx") && !f.endsWith(".test.ts") && /—/.test(src)) fail(f, "has an em-dash");
    }
    longestSentence = longest;
    fileCount = files.length;
}

// ---------- a few global checks ----------
const totalRejected = rejected;
if (totalRejected < 30) fail("wrong answers", `only ${totalRejected} wrong answers were checked`);

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable and none is solved at the start, ${totalRejected} wrong answers rejected (${permsChecked} wrong orders, ${sortWrong} cards in wrong groups), the plant and population models match the textbook, longest sentence ${longestSentence} words, ${fileCount} files scanned`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
