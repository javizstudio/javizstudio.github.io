// Checks Kitchen Science: the heat model against exact series solutions and a finer grid, scaling and percentages
// against separate arithmetic, temperatures against tables written out here, and every level (solvable, not solved
// at the start, wrong answers rejected, quiz valid).
// Run with: npm run test:kitchen
import { LEVELS, WORLDS } from "./levels";
import * as S from "./science";

let failed = 0;
let checks = 0;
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

// ---------- heat model against exact solutions ----------
// Slab of half-thickness L, surface held at Ts, start T0, symmetric about the middle:
//   (T - Ts) / (T0 - Ts) = sum_n 4 (-1)^n / ((2n+1) pi) cos((2n+1) pi x / 2L) exp(-((2n+1) pi / 2L)^2 alpha t)
const slabExact = (x: number, t: number, L: number, a: number, T0: number, Ts: number) => {
    let sum = 0;
    for (let n = 0; n < 200; n++) {
        const k = ((2 * n + 1) * Math.PI) / (2 * L);
        sum += ((4 * (n % 2 ? -1 : 1)) / ((2 * n + 1) * Math.PI)) * Math.cos(k * x) * Math.exp(-k * k * a * t);
    }
    return Ts + (T0 - Ts) * sum;
};
// Sphere of radius R: theta(r) = 2R/(pi r) sum_n (-1)^(n+1)/n sin(n pi r/R) exp(-(n pi / R)^2 alpha t); at the centre 2 sum (-1)^(n+1) exp(...)
const sphereExact = (r: number, t: number, R: number, a: number, T0: number, Ts: number) => {
    let sum = 0;
    for (let n = 1; n <= 200; n++) {
        const sign = n % 2 ? 1 : -1;
        const decay = Math.exp(-Math.pow((n * Math.PI) / R, 2) * a * t);
        sum += r < 1e-12 ? 2 * sign * decay : ((2 * R) / (Math.PI * r)) * (sign / n) * Math.sin((n * Math.PI * r) / R) * decay;
    }
    return Ts + (T0 - Ts) * sum;
};
{
    const L = 0.015;
    const a = S.FOOD_ALPHA;
    for (const t of [120, 300, 600, 900]) {
        const p = S.simulate({ shape: "slab", radius: L, alpha: a, startC: 5, phases: [{ surfaceC: 150, seconds: t }] });
        let worst = 0;
        for (let i = 0; i < p.r.length - 1; i++) worst = Math.max(worst, Math.abs(p.T[i] - slabExact(p.r[i], t, L, a, 5, 150)));
        near(`slab matches the exact series at t=${t}s (worst error over the thickness)`, worst, 0, 1.0);
        near(`slab centre at t=${t}s`, p.T[0], slabExact(0, t, L, a, 5, 150), 0.5);
    }
    const R = 0.0235;
    for (const t of [200, 400, 700]) {
        const p = S.simulate({ shape: "sphere", radius: R, alpha: a, startC: 5, phases: [{ surfaceC: 100, seconds: t }] });
        let worst = 0;
        for (let i = 0; i < p.r.length - 1; i++) worst = Math.max(worst, Math.abs(p.T[i] - sphereExact(p.r[i], t, R, a, 5, 100)));
        near(`sphere matches the exact series at t=${t}s (worst error)`, worst, 0, 1.5);
        near(`sphere centre at t=${t}s`, p.T[0], sphereExact(0, t, R, a, 5, 100), 0.6);
    }
    // a finer grid gives the same answer
    for (const shape of ["slab", "sphere"] as const) {
        const coarse = S.simulate({ shape, radius: 0.02, alpha: a, startC: 5, cells: 40, phases: [{ surfaceC: 120, seconds: 500 }] });
        const fine = S.simulate({ shape, radius: 0.02, alpha: a, startC: 5, cells: 160, phases: [{ surfaceC: 120, seconds: 500 }] });
        near(`${shape}: 40 cells agree with 160 cells at the centre`, coarse.T[0], fine.T[0], 0.5);
        near(`${shape}: 40 cells agree with 160 cells at mid-depth`, S.tempAt(coarse, 0.01), S.tempAt(fine, 0.01), 0.5);
    }
    // physical sense
    const p0 = S.simulate({ shape: "slab", radius: L, alpha: a, startC: 5, phases: [{ surfaceC: 5, seconds: 600 }] });
    eq("nothing happens when the surface equals the start", Math.max(...p0.T) - Math.min(...p0.T) < 1e-9, true);
    let last = -Infinity;
    let mono = true;
    for (let t = 0; t <= 900; t += 60) {
        const c = S.steakProfile(150, t).T[0];
        if (c < last - 1e-9) mono = false;
        last = c;
    }
    eq("the centre only gets warmer while cooking", mono, true);
    const pr = S.steakProfile(150, 400);
    eq("the outside is hotter than the middle", pr.T.every((t, i) => i === 0 || t >= pr.T[i - 1] - 1e-9), true);
    // doubling the thickness takes about 4 times as long (t = L^2 / alpha): time to reach 50 °C at the centre
    const timeTo = (L2: number) => {
        let lo = 1;
        let hi = 20000;
        for (let k = 0; k < 40; k++) {
            const mid = (lo + hi) / 2;
            const c = slabExact(0, mid, L2, a, 5, 150);
            if (c < 50) lo = mid;
            else hi = mid;
        }
        return lo;
    };
    near("exact solution: twice as thick takes 4 times as long", timeTo(0.03) / timeTo(0.015), 4, 1e-6);
    // insulated rest: the average temperature is kept (weights r^0 for a slab, r^2 for a sphere), and the middle warms
    for (const shape of ["slab", "sphere"] as const) {
        const w = (r: number) => (shape === "slab" ? 1 : r * r);
        const mean = (q: S.Profile) => {
            let num = 0;
            let den = 0;
            for (let i = 0; i < q.r.length; i++) {
                const wt = w(q.r[i]) * (i === 0 || i === q.r.length - 1 ? 0.5 : 1);
                num += wt * q.T[i];
                den += wt;
            }
            return num / den;
        };
        const hot = S.simulate({ shape, radius: 0.02, alpha: a, startC: 5, phases: [{ surfaceC: 100, seconds: 300 }] });
        const rested = S.simulate({ shape, radius: 0.02, alpha: a, startC: 5, phases: [{ surfaceC: 100, seconds: 300 }, { surfaceC: null, seconds: 3000 }] });
        near(`${shape}: an insulated rest keeps the average temperature`, mean(rested), mean(hot), 0.8);
        near(`${shape}: after a long insulated rest everything is the same temperature`, rested.T[0], rested.T[rested.T.length - 1], 0.3);
        eq(`${shape}: resting warms the middle`, rested.T[0] > hot.T[0] + 5, true);
    }
    const cool = S.steakProfile(120, 300, 1800);
    const nocool = S.simulate({ shape: "slab", radius: 0.015, alpha: a, startC: 5, phases: [{ surfaceC: 120, seconds: 300 }, { surfaceC: null, seconds: 1800 }] });
    eq("resting in air loses heat compared with a perfect insulator", cool.T[0] < nocool.T[0], true);
}

// ---------- doneness tables written out here ----------
{
    // °F ranges from the common US steak chart; the test picks the middle of each range in °C
    const table: [number, number, string][] = [
        [110, 119, "raw"],
        [122, 128, "rare"],
        [132, 138, "medium rare"],
        [142, 148, "medium"],
        [152, 158, "medium well"],
        [162, 190, "well done"],
    ];
    for (const [f1, f2, name] of table) for (const f of [f1, f2]) eq(`${f} °F is ${name}`, S.steakDoneness(((f - 32) * 5) / 9), name);
    eq("63 °C is medium", S.steakDoneness(63), "medium");
    // egg temperatures: white sets near 62, firm by 80; yolk thickens at 65, set at 70
    const egg: [number, string, string][] = [
        [50, "raw and clear", "runny"],
        [64, "soft set", "runny"],
        [66, "soft set", "thick and creamy"],
        [75, "soft set", "set"],
        [85, "firm", "set"],
    ];
    for (const [t, w, y] of egg) eq(`egg at ${t} °C`, [S.whiteState(t), S.yolkState(t)], [w, y]);
    eq("browning table", [100, 139, 140, 199, 200].map((t) => S.brownStage(t)), ["pale", "pale", "browning", "browning", "burnt"]);
    eq("wet food stays at 100 °C", [S.surfaceTemp(200, false), S.surfaceTemp(80, false), S.surfaceTemp(200, true)], [100, 80, 200]);
}

// ---------- sugar stages against the table in °C ----------
{
    // Same chart in °C (USDA / extension candy charts): thread 110-113, soft ball 113-118, firm ball 118-121, hard ball 121-132,
    // soft crack 132-149, hard crack 149-160, caramel 160-177
    const table: [string, number, number][] = [
        ["thread", 110.5, 112],
        ["soft ball", 113.5, 117.5],
        ["firm ball", 118.5, 120.5],
        ["hard ball", 122, 131],
        ["soft crack", 133, 148],
        ["hard crack", 150, 159],
        ["caramel", 160, 176],
    ];
    for (const [name, lo, hi] of table) for (const c of [lo, hi, (lo + hi) / 2]) eq(`${c} °C is ${name}`, S.sugarStage(c), name);
    eq("below thread is plain syrup", S.sugarStage(105), "syrup");
    eq("above 350 °F is burnt", S.sugarStage(180), "burnt");
    near("°F to °C: 235 °F", S.fToC(235), 112.78, 0.01);
    near("°F to °C: 350 °F", S.fToC(350), 176.67, 0.01);
    near("°F to °C: 375 °F", S.fToC(375), 190.56, 0.01);
    near("°F to °C: -40 is the same both ways", S.fToC(-40), -40, 1e-12);
    near("°C to °F: 100", S.cToF(100), 212, 1e-12);
    for (let c = -50; c <= 300; c += 7) near(`round trip ${c}`, S.fToC(S.cToF(c)), c, 1e-9);
}

// ---------- boiling ----------
{
    // Published values: sea level 100 °C; Denver (1609 m) about 95 °C (202.4 °F); 3000 m about 90 °C; Everest (8849 m) about 70-71 °C.
    // USDA canning: 10 psi gauge gives 240 °F, 15 psi gives 250 °F.
    near("sea level", S.boilAtAltitude(0), 100, 0.05);
    near("Denver", S.boilAtAltitude(1609), 94.7, 0.5);
    near("1000 m", S.boilAtAltitude(1000), 96.6, 0.5);
    near("3000 m", S.boilAtAltitude(3000), 89.8, 0.7);
    near("Everest", S.boilAtAltitude(8849), 70, 1.5);
    near("10 psi canner", S.cToF(S.boilUnderPressure(10 * S.PSI_KPA)), 240, 1.5);
    near("15 psi canner", S.cToF(S.boilUnderPressure(15 * S.PSI_KPA)), 250, 1.5);
    // independent: Antoine equation for water, log10(P mmHg) = 8.07131 - 1730.63 / (233.426 + T), valid 1-100 °C
    for (const t of [70, 80, 90, 95, 100]) {
        const pKPa = (Math.pow(10, 8.07131 - 1730.63 / (233.426 + t)) / 760) * 101.325;
        near(`boiling point from Antoine pressure at ${t} °C`, S.boilingPointC(pKPa), t, 1.0);
    }
    // the ISA pressure table
    near("ISA 1000 m", S.pressureAtAltitude(1000), 89.88, 0.1);
    near("ISA 5000 m", S.pressureAtAltitude(5000), 54.05, 0.1);
    near("ISA 8849 m", S.pressureAtAltitude(8849), 31.4, 0.3);
    let down = true;
    for (let h = 100; h <= 9000; h += 100) if (S.boilAtAltitude(h) >= S.boilAtAltitude(h - 100)) down = false;
    eq("the boiling point falls with every 100 m climbed", down, true);
    // about 1 °C per 300 m at low altitude
    near("rule of thumb, 1 °C per 300 m near sea level", 100 - S.boilAtAltitude(900), 3, 0.5);
    // salt: 1 mol of NaCl (58.44 g) in 1 kg water raises the boiling point by 2 x 0.512 = 1.024 °C
    near("boiling point rise from 1 mol salt per kg", S.boilingRise(58.44), 1.024, 1e-9);
    near("10 g of salt per litre barely changes it", S.boilingRise(10), 0.175, 0.01);
    near("the altitude shift for candy", S.candyTargetAtAltitude(115, 1609), 115 - (100 - S.boilAtAltitude(1609)), 1e-12);
    near("candy at Denver is about 5-6 °C lower", 115 - S.candyTargetAtAltitude(115, 1609), 5.4, 0.7);
}

// ---------- salt, brines, sodium ----------
{
    for (const [water, pct] of [[1000, 5], [500, 6], [2000, 3.5], [250, 10]]) {
        const salt = S.brineSaltG(water, pct);
        near(`${pct} % brine on ${water} g water, checked by weighing it back`, (100 * salt) / (salt + water), pct, 1e-9);
        near(`inverse for ${pct} %`, S.saltPctOfBrine(salt, water), pct, 1e-9);
    }
    near("5 % brine needs 52.6 g in a litre", S.brineSaltG(1000, 5), 52.63, 0.01);
    eq("osmosis directions", [S.osmosis(0), S.osmosis(0.9), S.osmosis(0.8), S.osmosis(3.5), S.osmosis(1.2)], ["into the food", "balanced", "balanced", "out of the food", "out of the food"]);
    // sodium 22.99 + chlorine 35.45 = 58.44
    near("salt from 1 g sodium", S.saltFromSodiumG(1000), (22.99 + 35.45) / 22.99, 1e-9);
    near("800 mg sodium is 2.03 g salt", S.saltFromSodiumG(800), 2.034, 0.001);
    near("WHO: 2 g sodium is about 5 g salt", S.saltFromSodiumG(2000), 5.08, 0.01);
}

// ---------- pH, emulsions, gluten ----------
{
    eq("cabbage colours", [2.3, 2.9, 6.7, 7, 8.3, 10, 12].map((p) => S.cabbageName(p)), ["red", "red", "purple", "purple", "blue", "blue-green", "yellow-green"]);
    eq("leaveners", [S.leavenerRises("soda", false), S.leavenerRises("soda", true), S.leavenerRises("powder", false), S.leavenerRises("powder", true)], [false, true, true, true]);
    // mayo: independent volume fraction from mass of oil (g), density 0.92, and 40 g of water-like mix
    for (const oil of [0, 30, 60, 75, 90, 150]) {
        const vOil = oil / 0.92;
        near(`oil volume fraction at ${oil} g`, S.oilVolumeFraction(oil, 40), vOil / (vOil + 40), 1e-12);
    }
    near("65 % by weight is about 67 % by volume (80.75 mL of oil in 120.75 mL)", S.oilVolumeFraction(74.286, 40), 80.75 / 120.75, 0.0005);
    eq("65 % by weight is already past random close packing (0.64)", S.oilVolumeFraction(74.286, 40) > S.JAM_FRACTION, true);
    eq("mayo rule", [S.isRealMayo(0, 40), S.isRealMayo(60, 40), S.isRealMayo(70, 40), S.isRealMayo(75, 40), S.isRealMayo(200, 40)], [false, false, false, true, true]);
    eq("texture", [S.mayoTexture(0.1), S.mayoTexture(0.5), S.mayoTexture(0.7)].map((t) => t.split(",")[0]), ["thin and runny", "creamy", "thick"]);
    eq("vinaigrette", [S.vinaigretteStays(0, 30), S.vinaigretteStays(1, 30), S.vinaigretteStays(1, 5), S.vinaigretteStays(2, 30)], [false, true, false, false]);
    near("bread flour has more protein than cake flour", S.FLOURS[2].protein - S.FLOURS[0].protein, 6, 0);
    eq("gluten needs water", S.glutenStrength(13, 30, 20), 0);
    eq("gluten needs kneading", S.glutenStrength(13, 70, 0), 0);
    near("bread flour, 65 %, 10 min", S.glutenStrength(13, 65, 10), 1 - Math.exp(-2), 1e-12);
    eq("more protein, more gluten", S.glutenStrength(13, 65, 8) > S.glutenStrength(7, 65, 8), true);
    eq("more kneading, more gluten", S.glutenStrength(11, 65, 12) > S.glutenStrength(11, 65, 6), true);
}

// ---------- baker's percentages, scaling, units ----------
{
    // independent: with flour F, total = F x 1.68, so F = total / 1.68
    for (const total of [500, 1000, 1680, 2500]) {
        const w = S.bakersWeights(S.BREAD_FORMULA, total);
        near(`flour for ${total} g of dough`, w[0], total / 1.68, 1e-9);
        near(`weights add up to ${total}`, w.reduce((a, b) => a + b, 0), total, 1e-9);
        near(`water is 65 % of the flour at ${total}`, w[1] / w[0], 0.65, 1e-12);
        near(`salt is 2 % of the flour at ${total}`, w[2] / w[0], 0.02, 1e-12);
        near(`yeast is 1 % of the flour at ${total}`, w[3] / w[0], 0.01, 1e-12);
    }
    near("1000 g of dough: 595 g flour", S.bakersWeights(S.BREAD_FORMULA, 1000)[0], 595.24, 0.01);
    near("hydration 350 / 500", S.hydrationPct(350, 500), 70, 1e-12);
    near("scale 450 g from 12 to 30 rolls", S.scaleAmount(450, 12, 30), 1125, 1e-9);
    near("scale by 1 changes nothing", S.scaleAmount(321, 7, 7), 321, 1e-12);
    near("scaling there and back", S.scaleAmount(S.scaleAmount(80, 4, 10), 10, 4), 80, 1e-9);
    near("water at 70 % of 1125 g", (1125 * 70) / 100, 787.5, 1e-9);
    near("1 US cup of butter, 2 sticks of 4 oz", 8 * S.G_PER_OZ, 226.8, 0.1);
    near("butter cup table value is the same", S.BUTTER_CUP_G, 8 * S.G_PER_OZ, 0.5);
    near("a US cup is 16 tablespoons", S.ML_PER_CUP / S.ML_PER_TBSP, 16, 1e-6);
    near("a tablespoon is 3 teaspoons", S.ML_PER_TBSP / S.ML_PER_TSP, 3, 1e-6);
    near("1 lb is 16 oz", S.G_PER_LB / S.G_PER_OZ, 16, 1e-6);
    near("1 lb", S.G_PER_LB, 453.6, 0.05);
}

// ---------- heat transfer facts ----------
{
    const by = (n: string) => S.MATERIALS.find((m) => m.name === n)!;
    near("copper diffusivity is about 1.1e-4 m2/s", S.diffusivity(by("Copper")), 1.16e-4, 0.05e-4);
    near("aluminium diffusivity is about 9.7e-5 m2/s", S.diffusivity(by("Aluminium")), 9.7e-5, 0.3e-5);
    near("stainless steel diffusivity is about 4e-6 m2/s", S.diffusivity(by("Stainless steel")), 4e-6, 0.3e-6);
    const order = [...S.MATERIALS].sort((a, b) => S.diffusivity(b) - S.diffusivity(a)).map((m) => m.name);
    eq("pan materials ranked by how fast they spread heat", order, ["Copper", "Aluminium", "Cast iron", "Stainless steel", "Glass (borosilicate)"]);
    near("spread time L squared over alpha", S.spreadSeconds(by("Copper"), 0.1), 0.01 / S.diffusivity(by("Copper")), 1e-9);
    near("heat reserve of 3 mm copper in kJ per m2 K", S.heatReserve(by("Copper"), 3), (8960 * 385 * 0.003) / 1000, 1e-9);
    near("radiation: 700 °C against 500 °C", S.radiationRatio(700, 500), Math.pow(973.15 / 773.15, 4), 1e-12);
    near("doubling the kelvin temperature is 16 times", S.radiationRatio(S.cToK(0) * 2 - 273.15, 0), 16, 1e-9);
    eq("boiling water hands over most heat to a cold egg", S.MEDIA.map((m) => S.heatFlux(m, 20)).indexOf(Math.max(...S.MEDIA.map((m) => S.heatFlux(m, 20)))), 2);
    near("Newton's law of cooling for fan oven air", S.heatFlux(S.MEDIA[1], 20), (50 * 180) / 1000, 1e-12);
}

// ---------- food safety, from the USDA table written out here ----------
{
    const usda: [string, number][] = [
        ["Beef steak (whole cut)", 145],
        ["Pork chop (whole cut)", 145],
        ["Fish", 145],
        ["Ground beef (burger)", 160],
        ["Egg dishes", 160],
        ["Chicken", 165],
        ["Leftovers, reheated", 165],
    ];
    for (const [food, f] of usda) {
        const row = S.SAFE_TEMPS.find((r) => r.food === food);
        eq(`${food} is in the table`, !!row, true);
        if (row) {
            eq(`${food}: °F`, row.f, f);
            near(`${food}: °C matches °F`, row.c, ((f - 32) * 5) / 9, 0.6);
        }
    }
    eq("table has every food once", S.SAFE_TEMPS.length, usda.length);
    near("danger zone starts at 40 °F = 4.4 °C", S.DANGER_LOW_C, 4.44, 0.01);
    near("danger zone ends at 140 °F = 60 °C", S.DANGER_HIGH_C, 60, 1e-9);
    eq("danger zone", [0, 4, 4.4, 5, 30, 59.9, 60, 63, 90].map((c) => S.inDangerZone(c)), [false, false, false, true, true, true, false, false, false]);
    near("freezer 0 °F", S.cToF(S.FREEZER_C), 0, 0.5);
    near("90 °F is 32 °C", S.HOT_DAY_C, 32.2, 0.1);
    eq("time limits", [S.ROOM_LIMIT_H, S.HOT_DAY_LIMIT_H], [2, 1]);
    near("the starch gel range of corn", S.STARCH_RANGES.find((r) => r.name === "Corn")!.to, 72, 0);
    eq("starch ranges are sensible", S.STARCH_RANGES.every((r) => r.from < r.to && r.from >= 50 && r.to <= 80), true);
    eq("caramel onset: fructose is first", [...S.CARAMEL_ONSET].sort((a, b) => a.c - b.c)[0].name, "Fructose (fruit sugar)");
}

// ---------- levels ----------
let wrongRejected = 0;
{
    eq("level count", LEVELS.length, 32);
    eq("every world has 4 levels", WORLDS.map((_, w) => LEVELS.filter((l) => l.world === w).length), WORLDS.map(() => 4));
    eq("ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
    for (const l of LEVELS) {
        const id = l.id;
        eq(`${id}: solution solves it`, l.check(l.solution), true);
        eq(`${id}: the start state is not solved`, l.check(l.start), false);
        eq(`${id}: has plausible wrong answers`, l.wrong.length >= 2, true);
        for (const [i, w] of l.wrong.entries()) {
            checks++;
            if (l.check(w)) fail(`${id}: wrong answer ${i} was accepted`, JSON.stringify(w));
            else wrongRejected++;
        }
        const keys = l.inputs.map((x) => x.key).sort();
        eq(`${id}: start has exactly the input keys`, Object.keys(l.start).sort(), keys);
        eq(`${id}: solution has exactly the input keys`, Object.keys(l.solution).sort(), keys);
        for (const w of l.wrong) eq(`${id}: wrong answers have the input keys`, Object.keys(w).sort(), keys);
        eq(`${id}: unique input keys`, new Set(keys).size, keys.length);
        for (const inp of l.inputs) {
            const all = [l.start, l.solution, ...l.wrong];
            for (const v of all) {
                const x = v[inp.key];
                if (inp.kind === "slider") {
                    eq(`${id}/${inp.key}: slider value inside its range`, x >= inp.min && x <= inp.max, true);
                    const steps = (x - inp.min) / inp.step;
                    near(`${id}/${inp.key}: slider value sits on a step`, steps, Math.round(steps), 1e-6);
                } else if (inp.kind === "choice") {
                    eq(`${id}/${inp.key}: choice index is valid`, Number.isInteger(x) && x >= 0 && x < inp.options.length, true);
                    eq(`${id}/${inp.key}: options are distinct`, new Set(inp.options).size, inp.options.length);
                } else eq(`${id}/${inp.key}: number is finite`, Number.isFinite(x), true);
            }
        }
        // quiz
        eq(`${id}: quiz has 3 options`, l.quiz.options.length, 3);
        eq(`${id}: quiz options are distinct`, new Set(l.quiz.options).size, 3);
        eq(`${id}: quiz answer index is valid`, [0, 1, 2].includes(l.quiz.answer), true);
        eq(`${id}: quiz has a question`, l.quiz.q.length > 10, true);
        for (const f of ["story", "goal", "hint", "learned", "source", "title"] as const) eq(`${id}: ${f} is filled in`, l[f].length > 5, true);
        // the scene and the readout work for every state
        for (const v of [l.start, l.solution, ...l.wrong]) {
            try {
                const sc = l.scene(v);
                eq(`${id}: scene has a kind`, typeof sc.kind, "string");
                l.lines?.(v);
                if (sc.kind === "profile") eq(`${id}: temperatures are finite numbers`, sc.profile.T.every(Number.isFinite), true);
                if (sc.kind === "scale") eq(`${id}: scale markers are numbers`, sc.markers.every((m) => Number.isFinite(m.at)), true);
            } catch (e) {
                fail(`${id}: scene threw`, String(e));
            }
        }
        eq(`${id}: world is valid`, l.world >= 0 && l.world < WORLDS.length, true);
    }
    // quiz answers should not always sit in the same place
    eq("quiz answers are spread over the three slots", new Set(LEVELS.map((l) => l.quiz.answer)).size, 3);
    // some specific levels against the physics
    const steak = LEVELS.find((l) => l.id === "steak-cook")!;
    near("steak level: its solution lands the centre in medium rare", S.steakProfile(120, 550).T[0], 57, 3);
    eq("steak level: 300 s is too raw", steak.check({ surf: 120, t: 300 }), false);
    const egg = LEVELS.find((l) => l.id === "egg-soft")!;
    eq("soft egg: the window is real (some times work, some do not)", [egg.check({ t: 480 }), egg.check({ t: 60 }), egg.check({ t: 900 })], [true, false, false]);
    const rest = LEVELS.find((l) => l.id === "steak-rest")!;
    eq("rest: pulling at the no-rest time then resting overshoots", rest.check({ t: 550, rest: 5 }), false);
    const potato = LEVELS.find((l) => l.id === "salt-potato")!;
    eq("potato: only near 0.9 % works", [0.7, 0.8, 0.9, 1.0, 1.1].map((p) => potato.check({ pct: p })), [false, true, true, true, false]);
}

for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
if (failed) {
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(`all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable, none solved at the start, ${wrongRejected} wrong answers rejected, ${checks} checks of the heat model, tables and arithmetic`);
