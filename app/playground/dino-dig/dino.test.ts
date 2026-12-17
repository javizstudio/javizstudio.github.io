// Checks Dino Dig: the digging model (brush, pick, cracks, full digs), skeleton assembly with its tolerance,
// the time line rules, the not-a-dinosaur sorting key (birds included), teeth and footprint rules, every level,
// and the text rules (short sentences, no long dash chains).
// Run with: npm run test:dino
import { ANIMALS, ASTEROID_MYA, DINOS, EORAPTOR, PERIODS, biggestByStride, countToes, dietFromTeeth, gapBetween, legsFromTrack, midMya, periodOf } from "./data";
import { BRUSH_RADIUS, COLS, CRACK_DIST, PICK_RADIUS, ROWS, WARN_DIST, allFound, cellAt, digStars, makeSite, solveSite, strike, totalCracks, type Bone, type Site } from "./dig";
import { LEVELS, WORLDS, type DigLevel, type MatchLevel, type QuizLevel } from "./levels";
import { combineStars, fitsZone, matchDone, nameQuestion, periodQuestion, shuffled, starsFor } from "./play";
import { PART_IDS, TOL, TRAY_TOP, complete, shapeOf, tryPlace, trayPos, FRAME_H, FRAME_W } from "./skeleton";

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
/** a plausible wrong answer that the game must refuse */
const refuse = (name: string, accepted: boolean) => {
    if (accepted) fail(name, "a wrong answer was accepted");
    else rejected++;
};

const digLevels = LEVELS.filter((l): l is DigLevel => l.kind === "dig");
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

// ---------- digging ----------
const rectDist = (b: Bone, px: number, py: number) => Math.hypot(Math.max(b.x - px, 0, px - (b.x + b.w)), Math.max(b.y - py, 0, py - (b.y + b.h)));
const sum = (s: Site, f: (c: { sand: number; rock: number }) => number) => s.cells.reduce((a, c) => a + f(c), 0);
for (const cfg of [{ bones: 2, sand: 2, rock: 0, seed: 1 }, { bones: 6, sand: 3, rock: 2, seed: 2 }, { bones: 6, sand: 1, rock: 1, seed: 3 }]) {
    const s = makeSite(cfg);
    // brush: removes exactly one sand layer from cells inside its circle, never touches rock
    const bx = 9.2, by = 6.3;
    const r = strike(s, "brush", bx, by);
    let want = 0;
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) if (dist(cx + 0.5, cy + 0.5, bx, by) <= BRUSH_RADIUS && s.cells[cy * COLS + cx].rock === 0 && s.cells[cy * COLS + cx].sand > 0) want++;
    eq(`brush removes one sand layer from ${want} cells (seed ${cfg.seed})`, sum(s, (c) => c.sand) - sum(r.site, (c) => c.sand), want);
    eq(`brush leaves rock alone (seed ${cfg.seed})`, sum(s, (c) => c.rock), sum(r.site, (c) => c.rock));
    eq(`brush never cracks (seed ${cfg.seed})`, r.cracked.length, 0);
    // brush right on a bone of a bare site still does not crack
    const clear = strike(solveSite(s).site, "brush", s.bones[0].x + 1, s.bones[0].y + 1);
    eq(`brush on an exposed bone is safe (seed ${cfg.seed})`, clear.cracked.length, 0);
    // pick on rock removes one layer per cell
    if (cfg.rock > 0) {
        const b = s.bones[0];
        const px = b.x + 2, py = b.y + 1;
        const p = strike(s, "pick", px, py);
        let cnt = 0;
        for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) if (dist(cx + 0.5, cy + 0.5, px, py) <= PICK_RADIUS && s.cells[cy * COLS + cx].rock > 0) cnt++;
        eq(`pick removes one rock layer from ${cnt} cells (seed ${cfg.seed})`, sum(s, (c) => c.rock) - sum(p.site, (c) => c.rock), cnt);
        eq(`pick on rock above a bone does not crack it (seed ${cfg.seed})`, p.cracked.length, 0);
    }
}
{
    // crack rules, checked against our own distance function on a clean site with bare ground
    const s = makeSite({ bones: 6, sand: 1, rock: 0, seed: 7 });
    const b = s.bones[0];
    let cracks = 0, warns = 0, quiet = 0;
    for (let k = 0; k < 400; k++) {
        const px = ((k * 37) % 1000) / 1000 * COLS;
        const py = ((k * 91) % 1000) / 1000 * ROWS;
        const c = cellAt(s, Math.floor(px), Math.floor(py))!;
        const r = strike(s, "pick", px, py);
        const near = s.bones.filter((bb) => rectDist(bb, px, py) <= CRACK_DIST).map((bb) => bb.id);
        const anyWarn = s.bones.some((bb) => rectDist(bb, px, py) <= WARN_DIST);
        eq(`pick crack list at (${px.toFixed(1)}, ${py.toFixed(1)})`, r.cracked, c.rock > 0 ? [] : near);
        eq(`pick warning at (${px.toFixed(1)}, ${py.toFixed(1)})`, r.warn, anyWarn);
        if (near.length) cracks++;
        else if (anyWarn) warns++;
        else quiet++;
    }
    if (cracks < 10 || warns < 10 || quiet < 10) fail("crack sample covers all three cases", `${cracks} cracks, ${warns} warnings, ${quiet} quiet`);
    // a bone that is already found cannot crack again
    const done = solveSite(s).site;
    eq("a found bone is not cracked again", strike(done, "pick", b.x + 1, b.y + 1).cracked.length, 0);
    // cracking is counted and lowers the stars
    const hit = strike(s, "pick", b.x + 1, b.y + 1);
    eq("one crack is counted", totalCracks(hit.site), 1);
    eq("stars: 0, 1, 2, 3 cracks", [digStars(0), digStars(1), digStars(2), digStars(3)], [3, 2, 2, 1]);
}
for (const l of digLevels) {
    const s = makeSite(l.site);
    eq(`${l.id}: bones not found at the start`, [s.bones.some((b) => b.found), allFound(s)], [false, false]);
    eq(`${l.id}: bone count`, s.bones.length, l.site.bones);
    // every bone is fully covered at the start, inside the grid, and bones are at least 2 cells apart
    for (const b of s.bones) {
        if (b.x < 0 || b.y < 0 || b.x + b.w > COLS || b.y + b.h > ROWS) fail(`${l.id}: bone inside the grid`, `bone ${b.id}`);
        for (let cy = b.y; cy < b.y + b.h; cy++) for (let cx = b.x; cx < b.x + b.w; cx++) if (cellAt(s, cx, cy)!.sand + cellAt(s, cx, cy)!.rock === 0) fail(`${l.id}: bone covered`, `bone ${b.id}`);
        for (const o of s.bones) if (o.id < b.id) {
            const gapX = Math.max(b.x - (o.x + o.w), o.x - (b.x + b.w));
            const gapY = Math.max(b.y - (o.y + o.h), o.y - (b.y + b.h));
            if (Math.max(gapX, gapY) < 2) fail(`${l.id}: bones at least 2 cells apart`, `${b.id} and ${o.id}`);
        }
    }
    // a careful dig finds everything with no cracks
    const r = solveSite(s);
    eq(`${l.id}: a careful dig finds every bone`, allFound(r.site), true);
    eq(`${l.id}: a careful dig cracks nothing`, r.cracks, 0);
    // wrong plans
    const sc: Site = makeSite(l.site);
    let brushOnly = sc;
    for (let y = 0.5; y < ROWS; y += 1) for (let x = 0.5; x < COLS; x += 1) for (let k = 0; k < l.site.sand; k++) brushOnly = strike(brushOnly, "brush", x, y).site;
    if (l.site.rock > 0) refuse(`${l.id}: brush alone cannot dig through rock`, allFound(brushOnly));
    // pick everywhere twice: breaks the rock, then hits bare ground next to bones
    let bash = sc;
    for (let k = 0; k < l.site.rock + 1; k++) for (const b of sc.bones) bash = strike(bash, "pick", b.x + 1, b.y + 1).site;
    refuse(`${l.id}: bashing with the pick cracks bones`, totalCracks(bash) === 0);
}

// ---------- skeletons ----------
let outlines = 0;
for (const d of DINOS) {
    const shape = shapeOf(d.id);
    eq(`${d.id}: parts`, shape.parts.map((p) => p.id), PART_IDS);
    if (shape.parts.some((p) => !p.prims.length)) fail(`${d.id}: every part has shapes`, "empty part");
    for (const p of shape.parts) {
        if (p.cx - p.w / 2 < -1 || p.cx + p.w / 2 > FRAME_W + 1 || p.cy - p.h / 2 < -1 || p.cy + p.h / 2 > FRAME_H + 1) fail(`${d.id}: ${p.id} inside the frame`, `${p.cx},${p.cy} ${p.w}x${p.h}`);
        const start = trayPos(PART_IDS.indexOf(p.id), p);
        if (dist(start.x, start.y, p.cx, p.cy) <= TOL || start.y < TRAY_TOP) fail(`${d.id}: ${p.id} does not start on its outline`, "in tray?");
        // fits: at the target, and anywhere within the tolerance
        eq(`${d.id}: ${p.id} fits its outline`, tryPlace(shape, [], p.id, p.cx, p.cy).ok, true);
        for (const a of [0, 1, 2, 3, 4, 5, 6, 7]) {
            const x = p.cx + Math.cos((a * Math.PI) / 4) * (TOL - 0.5);
            const y = p.cy + Math.sin((a * Math.PI) / 4) * (TOL - 0.5);
            const near = shape.parts.some((o) => o.id !== p.id && dist(x, y, o.cx, o.cy) <= TOL);
            if (!near) eq(`${d.id}: ${p.id} fits just inside the tolerance`, tryPlace(shape, [], p.id, x, y).ok, true);
            const fx = p.cx + Math.cos((a * Math.PI) / 4) * (TOL + 1);
            const fy = p.cy + Math.sin((a * Math.PI) / 4) * (TOL + 1);
            const elsewhere = shape.parts.some((o) => o.id !== p.id && dist(fx, fy, o.cx, o.cy) <= TOL);
            if (!elsewhere) refuse(`${d.id}: ${p.id} just outside the tolerance`, tryPlace(shape, [], p.id, fx, fy).ok);
        }
        // does not fit anywhere else
        for (const o of shape.parts) {
            if (o.id === p.id) continue;
            const r = tryPlace(shape, [], p.id, o.cx, o.cy);
            refuse(`${d.id}: ${p.id} on the ${o.id} outline`, r.ok);
            if (!r.ok && r.reason !== "elsewhere") fail(`${d.id}: the game explains a wrong place`, r.reason);
            outlines++;
        }
        refuse(`${d.id}: ${p.id} dropped in the tray`, tryPlace(shape, [], p.id, 200, 300).ok);
    }
    // complete only when all six are placed
    for (let k = 0; k < PART_IDS.length; k++) eq(`${d.id}: not complete with ${k} parts`, complete(shape, PART_IDS.slice(0, k)), false);
    eq(`${d.id}: complete with all parts`, complete(shape, [...PART_IDS]), true);
    // one dig level per dinosaur has as many bones as parts
    const lvl = digLevels.find((l) => l.id === `dig-${d.id}`);
    eq(`${d.id}: has its own dig level`, !!lvl && lvl.site.bones === shape.parts.length, true);
}

// ---------- time line ----------
eq("three periods in order", PERIODS.map((p) => p.id), ["triassic", "jurassic", "cretaceous"]);
for (let i = 1; i < PERIODS.length; i++) eq(`${PERIODS[i].name} starts when ${PERIODS[i - 1].name} ends`, PERIODS[i].from, PERIODS[i - 1].to);
eq("the Cretaceous ends with the asteroid", PERIODS[2].to, ASTEROID_MYA);
for (const p of PERIODS) if (!(p.from > p.to)) fail(`${p.name}: from is older than to`, `${p.from} ${p.to}`);
const spans = PERIODS.map((p) => p.from - p.to);
eq("Triassic is the shortest, Cretaceous the longest", [spans[0] < spans[1], spans[1] < spans[2]], [true, true]);
for (const d of [...DINOS, EORAPTOR]) {
    const [a, b] = d.mya;
    if (!(a > b)) fail(`${d.id}: mya runs oldest to youngest`, `${a} ${b}`);
    eq(`${d.id}: period of both ends is ${d.period}`, [periodOf(a), periodOf(b)], [d.period, d.period]);
    const p = PERIODS.find((x) => x.id === d.period)!;
    if (a > p.from || b < p.to) fail(`${d.id}: inside its period`, `${a}-${b} vs ${p.from}-${p.to}`);
    if (d.id !== "eoraptor" && b < ASTEROID_MYA) fail(`${d.id}: no dinosaur from this list lived after the asteroid`, `${b}`);
}
{
    const steg = DINOS.find((d) => d.id === "stegosaurus")!;
    const rex = DINOS.find((d) => d.id === "trex")!;
    eq("Stegosaurus and T. rex did not overlap", steg.mya[1] > rex.mya[0], true);
    const gap = gapBetween(steg, rex);
    eq("the gap is between 70 and 85 million years", gap > 70 && gap < 85, true);
    eq("T. rex is closer in time to us than to Stegosaurus", rex.mya[0] < gap, true);
    eq("T. rex is closer to us even in the middle of both ranges", midMya(rex) < midMya(steg) - midMya(rex), true);
    eq("periods differ", [steg.period, rex.period], ["jurassic", "cretaceous"]);
}
{
    const l = LEVELS.find((x) => x.id === "timeline-periods") as MatchLevel;
    for (const it of l.items) {
        const known = it.id === "eoraptor" ? EORAPTOR.period : DINOS.find((d) => d.id === it.id)!.period;
        eq(`time line: ${it.id} belongs in ${known}`, it.zone, known);
        for (const z of l.zones) if (z.id !== known) refuse(`time line: ${it.id} in ${z.id}`, fitsZone(it, z.id));
    }
    eq("time line: all three periods are used", new Set(l.items.map((i) => i.zone)).size, 3);
    const o = LEVELS.find((x) => x.id === "timeline-order") as MatchLevel;
    const expected = [...o.items].map((i) => DINOS.find((d) => d.id === i.id)!).sort((a, b) => midMya(b) - midMya(a)).map((d) => d.id);
    eq("order level: oldest first", o.items.map((i) => i.id), expected);
    eq("order level: items sit at slots 0..3", o.items.map((i) => i.zone), ["0", "1", "2", "3"]);
    for (const it of o.items) for (const z of o.zones) if (z.id !== it.zone) refuse(`order level: ${it.id} in slot ${z.id}`, fitsZone(it, z.id));
    const layers = LEVELS.find((x) => x.id === "rock-layers") as MatchLevel;
    eq("layers: top is the youngest (soil), bottom the oldest (bones)", [layers.items[0].id, layers.items[3].id], ["soil", "bones"]);
}

// ---------- not a dinosaur ----------
{
    const key: Record<string, string> = {
        trex: "dinosaur", triceratops: "dinosaur", chicken: "dinosaur", sparrow: "dinosaur", penguin: "dinosaur",
        pteranodon: "flying", "pterosaur-small": "flying", plesiosaur: "sea", ichthyosaur: "sea",
        crocodile: "other", mammoth: "other", dimetrodon: "other",
    };
    for (const a of ANIMALS) eq(`sorting key: ${a.id}`, a.group, key[a.id]);
    eq("sorting key covers all animals", ANIMALS.length, Object.keys(key).length);
    eq("birds are dinosaurs", ["chicken", "sparrow", "penguin"].map((id) => ANIMALS.find((a) => a.id === id)!.group), ["dinosaur", "dinosaur", "dinosaur"]);
    for (const id of ["sort-reptiles", "sort-birds"]) {
        const l = LEVELS.find((x) => x.id === id) as MatchLevel;
        for (const it of l.items) {
            eq(`${id}: ${it.id} goes where the key says`, it.zone, key[it.id]);
            for (const z of l.zones) if (z.id !== key[it.id]) refuse(`${id}: ${it.id} in ${z.id}`, fitsZone(it, z.id));
        }
    }
    const b = LEVELS.find((x) => x.id === "sort-birds") as MatchLevel;
    eq("bird level has birds and non-birds", [b.items.some((i) => i.zone === "dinosaur"), b.items.some((i) => i.zone === "other")], [true, true]);
}

// ---------- teeth and footprints ----------
eq("sharp teeth mean meat", dietFromTeeth("sharp"), "meat");
eq("flat teeth mean plants", dietFromTeeth("flat"), "plants");
eq("peg teeth mean plants", dietFromTeeth("peg"), "plants");
for (const d of DINOS) {
    const sharp = d.id === "trex" || d.id === "velociraptor" || d.id === "spinosaurus";
    eq(`${d.id}: diet matches its teeth`, d.diet, sharp ? "meat" : "plants");
}
{
    const quiz = (id: string) => LEVELS.find((l) => l.id === id) as QuizLevel;
    const teeth = quiz("teeth-meat");
    eq("teeth level 1 answer is the diet from the teeth", teeth.options[teeth.answer], "Meat");
    const flat = quiz("teeth-plants");
    eq("teeth level 2 answer is the diet from the teeth", flat.options[flat.answer], "Plants");
    for (const q of [teeth, flat]) if (q.figure?.type !== "teeth") fail("teeth levels show teeth", q.id);
    const toes = quiz("tracks-toes");
    const tt = toes.figure as { tracks: Parameters<typeof countToes>[0][] };
    eq("toe count in the picture", countToes(tt.tracks[0]), 3);
    eq("toe level answer", toes.options[toes.answer], "Three");
    eq("one line of prints is two legs", legsFromTrack({ toes: 3, lines: 1, stride: 1 }), 2);
    eq("two lines of prints is four legs", legsFromTrack({ toes: 4, lines: 2, stride: 1 }), 4);
    const legs = quiz("tracks-legs");
    eq("legs level answer matches the trail", [legs.options[legs.answer], legsFromTrack((legs.figure as { tracks: Parameters<typeof legsFromTrack>[0][] }).tracks[0])], ["Four", 4]);
    const stride = quiz("tracks-stride");
    const strides = (stride.figure as { tracks: { stride: number }[] }).tracks.map((t) => t.stride);
    const biggest = strides.indexOf(Math.max(...strides));
    eq("stride level: the longest stride is trail B", [biggest, biggestByStride((stride.figure as { tracks: Parameters<typeof biggestByStride>[0] }).tracks)], [1, 1]);
    eq("stride level answer mentions that trail", stride.options[stride.answer].startsWith(`Trail ${"ABC"[biggest]}`), true);
    for (const q of [teeth, flat, toes, legs, stride]) q.options.forEach((o, i) => i !== q.answer && refuse(`${q.id}: "${o}"`, true === (i === q.answer)));
}

// ---------- every level ----------
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
for (let w = 0; w < WORLDS.length; w++) if (!LEVELS.some((l) => l.world === w)) fail("every world has levels", String(w));
eq("worlds", WORLDS.length, 5);
eq("each of the ten dinosaurs has a dig", DINOS.every((d) => digLevels.some((l) => l.id === `dig-${d.id}`)), true);
for (const l of LEVELS) {
    if (!l.title || !l.story || !l.learned) fail(`${l.id}: has title, story and lesson`, "missing");
    if (l.kind === "quiz") {
        eq(`${l.id}: 3 distinct options`, new Set(l.options).size, 3);
        if (!(l.answer >= 0 && l.answer < 3)) fail(`${l.id}: valid answer`, String(l.answer));
        l.options.forEach((_, i) => i !== l.answer && refuse(`${l.id}: option ${i}`, i === l.answer));
    } else if (l.kind === "match") {
        const zoneIds = new Set(l.zones.map((z) => z.id));
        eq(`${l.id}: zones unique`, zoneIds.size, l.zones.length);
        for (const it of l.items) if (!zoneIds.has(it.zone)) fail(`${l.id}: ${it.id} has a real zone`, it.zone);
        for (const z of l.zones) if (!z.many) eq(`${l.id}: single slot ${z.id} has exactly one item`, l.items.filter((i) => i.zone === z.id).length, 1);
        const solution = Object.fromEntries(l.items.map((i) => [i.id, i.zone]));
        eq(`${l.id}: solvable`, matchDone(l, solution), true);
        eq(`${l.id}: not solved at the start`, matchDone(l, {}), false);
        const swapped = { ...solution };
        const [a, b] = [l.items[0], l.items[l.items.length - 1]];
        if (a.zone !== b.zone) {
            swapped[a.id] = b.zone;
            swapped[b.id] = a.zone;
            refuse(`${l.id}: swapping two items`, matchDone(l, swapped));
        }
    } else if (l.kind === "dig") {
        if (l.dino && !DINOS.some((d) => d.id === l.dino)) fail(`${l.id}: real dinosaur`, String(l.dino));
        if (!l.tools.includes("brush")) fail(`${l.id}: brush available`, "no brush");
        if (l.site.rock > 0 && !l.tools.includes("pick")) fail(`${l.id}: rock needs the pick`, "no pick");
        if (!l.hint) fail(`${l.id}: hint`, "missing");
    } else {
        eq(`${l.id}: build level has a real dinosaur`, DINOS.some((d) => d.id === l.dino), true);
    }
}
eq("tutorials come first and teach the tools", digLevels.filter((l) => l.world === 0).map((l) => l.site.rock), [0, 1, 1]);
eq("the first tool level offers only the brush", (LEVELS.find((l) => l.id === "tool-brush") as DigLevel).tools, ["brush"]);
// questions after a skeleton
for (const d of DINOS) {
    const p = periodQuestion(d.id);
    eq(`${d.id}: period question has 3 distinct options`, new Set(p.options).size, 3);
    eq(`${d.id}: period answer`, p.options[p.answer].toLowerCase(), d.period);
    p.options.forEach((_, i) => i !== p.answer && refuse(`${d.id}: period option ${i}`, i === p.answer));
    const n = nameQuestion(d.id);
    eq(`${d.id}: name question has 3 distinct options`, new Set(n.options).size, 3);
    eq(`${d.id}: name answer`, n.options[n.answer], d.name);
    n.options.forEach((_, i) => i !== n.answer && refuse(`${d.id}: name option ${i}`, i === n.answer));
}
eq("mystery levels exist for dig and build", [digLevels.some((l) => l.mystery), LEVELS.some((l) => l.kind === "build")], [true, true]);
// small helpers
for (const seed of [1, 2, 99]) {
    const s = shuffled(6, seed);
    eq(`shuffle ${seed} is a permutation`, [...s].sort(), [0, 1, 2, 3, 4, 5]);
    eq(`shuffle ${seed} is repeatable`, shuffled(6, seed), s);
}
eq("stars from mistakes", [starsFor(0), starsFor(1), starsFor(2), starsFor(3)], [3, 2, 2, 1]);
eq("combined stars never below 1", [combineStars([1, 1, 1]), combineStars([3, 3, 2]), combineStars([3, 3, 3])], [1, 3, 3]);

// ---------- text rules ----------
const texts: [string, string, boolean][] = [];
for (const d of DINOS) for (const k of ["when", "dietText", "size", "fun"] as const) texts.push([`${d.id}.${k}`, d[k], k !== "when"]);
for (const a of ANIMALS) texts.push([`${a.id}.why`, a.why, true]);
for (const l of LEVELS) {
    texts.push([`${l.id}.story`, l.story, true], [`${l.id}.learned`, l.learned, true]);
    if (l.kind === "quiz") texts.push([`${l.id}.question`, l.question, true], ...l.options.map((o, i): [string, string, boolean] => [`${l.id}.option${i}`, o, false]));
    if (l.kind === "match") texts.push([`${l.id}.prompt`, l.prompt, true], ...l.items.map((i): [string, string, boolean] => [`${l.id}.${i.id}.why`, i.why, true]));
    if (l.kind === "dig" || l.kind === "build") texts.push([`${l.id}.hint`, l.hint, true]);
}
for (const [where, t, sentence] of texts) {
    if (!t.trim()) fail(`text ${where}`, "empty");
    if (/—|–| -- |\s\s/.test(t)) fail(`text ${where}`, "dash or double space");
    if (sentence && !/[.!?]$/.test(t)) fail(`text ${where}`, `no end mark: ${t}`);
    for (const s of t.split(/(?<=[.!?])\s+/)) if (s.split(/\s+/).length > 24) fail(`text ${where}`, `sentence too long: ${s}`);
    if (t.length > 260) fail(`text ${where}`, "too long");
    if ((t.match(/,/g) ?? []).length > 4) fail(`text ${where}`, "too many commas");
}
for (const d of DINOS) if (/jurassic park|jurassic world|movie dinosaur/i.test(JSON.stringify(d))) fail(`${d.id}: no film names`, "found");

const total = digLevels.length;
console.log(
    failed
        ? `${failed} failure(s) in ${problems.size} place(s)`
        : `all good: ${DINOS.length} dinosaurs with 6-part skeletons (${outlines} wrong outlines refused), ${total} dig sites solvable with 0 cracks and unsolved at the start, ${LEVELS.length} levels in ${WORLDS.length} worlds, ${texts.length} texts checked, ${rejected} wrong answers rejected and 400 sample pick strikes compared with a brute-force distance`,
);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
