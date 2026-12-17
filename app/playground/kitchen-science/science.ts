// Kitchen Science: the facts and the small models behind the game. Pure TypeScript, no React.
// Every number has a source in a comment. Where a model is simplified, the comment says so and the UI says so too.

// ---------- units ----------
// NIST SP 811 / US customary definitions: 1 US cup = 236.5882365 mL, 1 tbsp = 14.78676478 mL, 1 tsp = 4.92892159 mL,
// 1 oz = 28.349523125 g, 1 lb = 453.59237 g.
export const ML_PER_CUP = 236.5882365;
export const ML_PER_TBSP = 14.78676478125;
export const ML_PER_TSP = 4.92892159375;
export const G_PER_OZ = 28.349523125;
export const G_PER_LB = 453.59237;
export const fToC = (f: number) => ((f - 32) * 5) / 9;
export const cToF = (c: number) => (c * 9) / 5 + 32;
export const cToK = (c: number) => c + 273.15;
// USDA FoodData Central: butter, 1 cup = 227 g (2 sticks of 113.5 g). Flour: King Arthur ingredient weight chart,
// 1 cup all-purpose = 120 g (it changes with how you scoop, which is why bakers weigh).
export const BUTTER_CUP_G = 227;
export const FLOUR_CUP_G = 120;

// ---------- heat transfer ----------
export type Material = { name: string; k: number; rho: number; c: number };
// Room-temperature handbook values (CRC Handbook of Chemistry and Physics; Engineering ToolBox). Alloys vary a little.
// k = thermal conductivity W/(m K), rho = density kg/m3, c = specific heat J/(kg K).
export const MATERIALS: Material[] = [
    { name: "Copper", k: 401, rho: 8960, c: 385 },
    { name: "Aluminium", k: 237, rho: 2700, c: 897 },
    { name: "Cast iron", k: 52, rho: 7200, c: 460 },
    { name: "Stainless steel", k: 16.2, rho: 8000, c: 500 },
    { name: "Glass (borosilicate)", k: 1.1, rho: 2230, c: 830 },
];
/** Thermal diffusivity alpha = k / (rho c), in m2/s: how fast a temperature change spreads. */
export const diffusivity = (m: Material) => m.k / (m.rho * m.c);
/** Rough time for heat to even out across a length L (metres): t ~ L^2 / alpha. An order-of-magnitude estimate. */
export const spreadSeconds = (m: Material, lengthM = 0.1) => (lengthM * lengthM) / diffusivity(m);
/** Heat a pan base stores per square metre per degree: rho c L, in kJ/(m2 K). */
export const heatReserve = (m: Material, thicknessMm: number) => (m.rho * m.c * (thicknessMm / 1000)) / 1000;

export type Medium = { name: string; h: number; tC: number };
// Convection coefficient h in W/(m2 K), from Incropera, Fundamentals of Heat and Mass Transfer, Table 1.1:
// free convection in gases 2-25, forced convection in gases 25-250, boiling water 2,500-100,000. We pick one value in each range.
export const MEDIA: Medium[] = [
    { name: "Still hot air, 200 °C (oven with the fan off)", h: 10, tC: 200 },
    { name: "Moving hot air, 200 °C (fan oven)", h: 50, tC: 200 },
    { name: "Boiling water, 100 °C", h: 3000, tC: 100 },
];
/** Newton's law of cooling: heat flux in kW/m2 onto a surface at surfaceC. */
export const heatFlux = (m: Medium, surfaceC: number) => (m.h * (m.tC - surfaceC)) / 1000;
/** Stefan-Boltzmann: radiated power goes with T^4 (kelvin). Ratio of two glowing elements. */
export const radiationRatio = (hotC: number, coolC: number) => Math.pow(cToK(hotC) / cToK(coolC), 4);

// ---------- 1-D heat diffusion (simplified) ----------
// dT/dt = alpha (T_rr + s/r T_r) where s = 0 for a slab and 2 for a sphere. Explicit finite differences.
// Simplified on purpose: constant properties, the surface is held at the pan, oven or water temperature at once,
// no evaporation, no shell, no fat. It is a teaching model, not a food-safety tool.
export type Shape = "slab" | "sphere";
export type Phase = { surfaceC: number | null; seconds: number; air?: { tC: number; h: number } }; // null = no fixed surface: insulated, or cooling into air when `air` is given
/** Lean meat conducts heat at about 0.4-0.5 W/(m K) (ASHRAE Refrigeration Handbook). Used for the air-cooling boundary. */
export const FOOD_K = 0.45;
export type Profile = { shape: Shape; radius: number; r: number[]; T: number[] };
export type SimOptions = { shape: Shape; radius: number; alpha: number; startC: number; phases: Phase[]; cells?: number };
/** Lean beef and egg are mostly water: thermal diffusivity about 1.3-1.5e-7 m2/s (ASHRAE Refrigeration Handbook; Singh & Heldman). */
export const FOOD_ALPHA = 1.4e-7;

export function simulate(o: SimOptions): Profile {
    const n = o.cells ?? 40;
    const dr = o.radius / n;
    const s = o.shape === "slab" ? 0 : 2;
    const lambda = s === 0 ? 0.25 : 0.1; // alpha dt / dr2, inside the explicit stability limit 1 / (2 (1 + s) ...)
    const dt = (lambda * dr * dr) / o.alpha;
    let T = new Array<number>(n + 1).fill(o.startC);
    let next = T.slice();
    for (const ph of o.phases) {
        const steps = Math.round(ph.seconds / dt);
        if (ph.surfaceC !== null) T[n] = ph.surfaceC;
        for (let k = 0; k < steps; k++) {
            next[0] = T[0] + lambda * 2 * (1 + s) * (T[1] - T[0]);
            for (let i = 1; i < n; i++) {
                const lap = T[i + 1] - 2 * T[i] + T[i - 1];
                const grad = s === 0 ? 0 : (s / (2 * i)) * (T[i + 1] - T[i - 1]);
                next[i] = T[i] + lambda * (lap + grad);
            }
            if (ph.surfaceC !== null) next[n] = ph.surfaceC;
            else {
                // Mirror node just outside the surface: with no air it copies T[n-1] (no heat flow); with air it is lowered by the heat lost (Robin condition).
                const loss = ph.air ? (2 * dr * ph.air.h * (T[n] - ph.air.tC)) / FOOD_K : 0;
                const outside = T[n - 1] - loss;
                const grad = s === 0 ? 0 : (s / (2 * n)) * (outside - T[n - 1]);
                next[n] = T[n] + lambda * (outside - 2 * T[n] + T[n - 1] + grad);
            }
            [T, next] = [next, T];
        }
    }
    return { shape: o.shape, radius: o.radius, r: T.map((_, i) => i * dr), T };
}
/** Temperature at distance r from the centre, by straight-line interpolation of the grid. */
export function tempAt(p: Profile, r: number): number {
    const x = Math.min(Math.max(r / p.radius, 0), 1) * (p.T.length - 1);
    const i = Math.min(Math.floor(x), p.T.length - 2);
    return p.T[i] + (p.T[i + 1] - p.T[i]) * (x - i);
}

// Geometry we use for the two foods.
export const STEAK = { shape: "slab" as Shape, halfThickness: 0.015, startC: 5 }; // a 3 cm steak, straight from a 5 °C fridge
// A large egg is about 55 mL, which is a sphere of radius (3 V / 4 pi)^(1/3) = 2.36 cm. The yolk is about 17 mL, radius 1.6 cm.
export const EGG = { shape: "sphere" as Shape, radius: 0.0235, yolkRadius: 0.016, startC: 5 };

/** While resting on the board the steak loses heat to still room air: h about 10 W/(m2 K), 20 °C (Incropera). */
export const REST_AIR = { tC: 20, h: 10 };
export const steakProfile = (panC: number, cookS: number, restS = 0, cells = 40): Profile =>
    simulate({ shape: STEAK.shape, radius: STEAK.halfThickness, alpha: FOOD_ALPHA, startC: STEAK.startC, cells, phases: [{ surfaceC: panC, seconds: cookS }, ...(restS > 0 ? [{ surfaceC: null, seconds: restS, air: REST_AIR }] : [])] });
export const eggProfile = (waterC: number, seconds: number, cells = 40): Profile =>
    simulate({ shape: EGG.shape, radius: EGG.radius, alpha: FOOD_ALPHA, startC: EGG.startC, cells, phases: [{ surfaceC: waterC, seconds }] });

// ---------- doneness ----------
// Steak doneness, common US chef chart (rare 120-130 °F, medium rare 130-140, medium 140-150, medium well 150-160, well 160+).
// USDA's safe minimum for whole beef cuts is 145 °F (63 °C) plus a 3 minute rest.
export const STEAK_STAGES: { name: string; fromF: number }[] = [
    { name: "raw", fromF: -100 },
    { name: "rare", fromF: 120 },
    { name: "medium rare", fromF: 130 },
    { name: "medium", fromF: 140 },
    { name: "medium well", fromF: 150 },
    { name: "well done", fromF: 160 },
];
export function steakDoneness(c: number): string {
    const f = cToF(c);
    let name = STEAK_STAGES[0].name;
    for (const s of STEAK_STAGES) if (f >= s.fromF) name = s.name;
    return name;
}
// Egg proteins (McGee, On Food and Cooking; American Egg Board): white starts to set near 62 °C (ovotransferrin) and
// is firm by about 80 °C (ovalbumin). Yolk starts to thicken near 65 °C and is set by about 70 °C. Approximate: sugar, acid and dilution move them.
export const EGG_TEMPS = { whiteStarts: 62, whiteFirm: 80, yolkThickens: 65, yolkSet: 70 };
export const whiteState = (c: number) => (c < EGG_TEMPS.whiteStarts ? "raw and clear" : c < EGG_TEMPS.whiteFirm ? "soft set" : "firm");
export const yolkState = (c: number) => (c < EGG_TEMPS.yolkThickens ? "runny" : c < EGG_TEMPS.yolkSet ? "thick and creamy" : "set");

// ---------- browning ----------
// Maillard browning speeds up above about 140 °C (McGee; Serious Eats food lab). Sucrose starts to caramelise near 160 °C.
// Water in or on food keeps the surface near 100 °C until it has boiled away.
export const MAILLARD_C = 140;
export const BURNT_C = 200; // butter smokes near 150 °C, extra virgin olive oil near 190 °C, refined oils from about 200 °C (smoke point tables)
export const surfaceTemp = (panC: number, dry: boolean) => (dry ? panC : Math.min(panC, 100));
export type BrownStage = "pale" | "browning" | "burnt";
export const brownStage = (surfaceC: number): BrownStage => (surfaceC < MAILLARD_C ? "pale" : surfaceC < BURNT_C ? "browning" : "burnt");
// Caramelisation onset (Wikipedia "Caramelization", from food chemistry texts): fructose 110, galactose 160, glucose 160, sucrose 160, maltose 180 °C.
export const CARAMEL_ONSET: { name: string; c: number }[] = [
    { name: "Table sugar (sucrose)", c: 160 },
    { name: "Glucose", c: 160 },
    { name: "Fructose (fruit sugar)", c: 110 },
];

// ---------- sugar stages ----------
// The common US candy table, in °F (USDA extension and Joy of Cooking style charts). Ranges vary a little between books.
export const SUGAR_STAGES: { name: string; fromF: number; toF: number }[] = [
    { name: "thread", fromF: 230, toF: 235 },
    { name: "soft ball", fromF: 235, toF: 245 },
    { name: "firm ball", fromF: 245, toF: 250 },
    { name: "hard ball", fromF: 250, toF: 270 },
    { name: "soft crack", fromF: 270, toF: 300 },
    { name: "hard crack", fromF: 300, toF: 320 },
    { name: "caramel", fromF: 320, toF: 350 },
];
export function sugarStage(c: number): string {
    const f = cToF(c);
    for (const s of SUGAR_STAGES) if (f >= s.fromF && f < s.toF) return s.name;
    return f < SUGAR_STAGES[0].fromF ? "syrup" : "burnt";
}

// ---------- boiling ----------
export const P0_KPA = 101.325;
const R_GAS = 8.314462618;
const DH_VAP = 40660; // J/mol, enthalpy of vaporisation of water at its normal boiling point (CRC Handbook: 40.65-40.66 kJ/mol)
/** ISA standard atmosphere (ICAO / NASA): pressure in kPa at an altitude in metres, valid up to 11 km. */
export const pressureAtAltitude = (m: number) => P0_KPA * Math.pow(1 - 2.25577e-5 * m, 5.25588);
/** Clausius-Clapeyron boiling point of water in °C for an absolute pressure in kPa. Good to about 1 °C between 70 and 130 °C. */
export const boilingPointC = (pKPa: number) => 1 / (1 / 373.15 - (R_GAS * Math.log(pKPa / P0_KPA)) / DH_VAP) - 273.15;
export const boilAtAltitude = (m: number) => boilingPointC(pressureAtAltitude(m));
export const PSI_KPA = 6.894757;
export const boilUnderPressure = (gaugeKPa: number) => boilingPointC(P0_KPA + gaugeKPa);
// Boiling point elevation: dT = i Kb m. Kb of water = 0.512 K kg/mol, NaCl splits in two ions (i = 2), molar mass 58.44 g/mol.
export const KB_WATER = 0.512;
export const M_NACL = 58.44;
export const boilingRise = (saltGPerKg: number) => 2 * KB_WATER * (saltGPerKg / M_NACL);

// ---------- salt and osmosis ----------
// Body fluids and most plant and meat cells are close to 0.9 % salt (normal saline). Water moves toward the saltier side.
export const CELL_SALT_PCT = 0.9;
export type Flow = "into the food" | "out of the food" | "balanced";
export function osmosis(outsidePct: number, tol = 0.15): Flow {
    if (Math.abs(outsidePct - CELL_SALT_PCT) <= tol) return "balanced";
    return outsidePct < CELL_SALT_PCT ? "into the food" : "out of the food";
}
/** Salt mass for a brine that is pct % salt by total weight: salt / (salt + water) = pct / 100. */
export const brineSaltG = (waterG: number, pct: number) => (waterG * pct) / (100 - pct);
export const saltPctOfBrine = (saltG: number, waterG: number) => (100 * saltG) / (saltG + waterG);
// WHO: under 5 g of salt a day. Salt is 39 % sodium, so 1 g sodium = 58.44 / 22.99 = 2.54 g salt (labels often say x 2.5).
export const NA_MOLAR = 22.99;
export const saltFromSodiumG = (sodiumMg: number) => (sodiumMg / 1000) * (M_NACL / NA_MOLAR);

// ---------- acids and bases ----------
// Typical pH values (USDA/FDA acidified food notes; chemistry texts): lemon juice 2.0-2.6, white vinegar 2.4-3.4,
// milk 6.5-6.7, pure water 7.0, 0.1 M baking soda solution 8.3.
export const PH_FOODS: { name: string; ph: number }[] = [
    { name: "Lemon juice", ph: 2.3 },
    { name: "White vinegar", ph: 2.9 },
    { name: "Milk", ph: 6.7 },
    { name: "Tap water", ph: 7 },
    { name: "Baking soda in water", ph: 8.3 },
];
// Red cabbage juice (anthocyanin indicator, standard school chemistry): red at pH 2, purple near 4 to 6, blue near 8, blue-green near 10, yellow-green near 12.
export const CABBAGE_STOPS: [number, string][] = [
    [2, "#e11d48"],
    [4, "#a21caf"],
    [6, "#7c3aed"],
    [8, "#3b82f6"],
    [10, "#14b8a6"],
    [12, "#a3e635"],
];
export function cabbageName(ph: number): string {
    if (ph < 4) return "red";
    if (ph < 7.5) return "purple";
    if (ph < 9.5) return "blue";
    if (ph < 11) return "blue-green";
    return "yellow-green";
}
/** Baking soda is a base: it only makes gas when there is an acid to react with. Baking powder carries its own dry acid. */
export const leavenerRises = (kind: "soda" | "powder", batterHasAcid: boolean) => (kind === "powder" ? true : batterHasAcid);

// ---------- emulsions ----------
// US FDA standard of identity (21 CFR 169.140): mayonnaise has at least 65 % vegetable oil by weight.
export const MAYO_MIN_OIL_PCT = 65;
export const OIL_DENSITY = 0.92; // g/mL, typical vegetable oil
// Random close packing of equal spheres is about 0.64 (Scott 1960; Berryman 1983). Above it, droplets jam and the emulsion turns thick.
export const JAM_FRACTION = 0.64;
export const oilMassPct = (oilG: number, otherG: number) => (100 * oilG) / (oilG + otherG);
/** Volume fraction of oil, taking the watery part as 1 g/mL. */
export const oilVolumeFraction = (oilG: number, otherG: number) => oilG / OIL_DENSITY / (oilG / OIL_DENSITY + otherG);
export const mayoTexture = (phi: number) => (phi < 0.3 ? "thin and runny, like a dressing" : phi < JAM_FRACTION ? "creamy, but it still pours" : "thick, the droplets are jammed together");
export const isRealMayo = (oilG: number, otherG: number) => oilVolumeFraction(oilG, otherG) >= JAM_FRACTION && oilMassPct(oilG, otherG) >= MAYO_MIN_OIL_PCT;
// Teaching model for a vinaigrette: yolk and mustard hold lecithin and other emulsifiers. Shaking makes the droplets, the emulsifier keeps them apart.
export const EMULSIFIERS = ["Nothing", "A spoon of mustard", "More olive oil"];
export const vinaigretteStays = (emulsifier: number, shakeS: number) => emulsifier === 1 && shakeS >= 10;

// ---------- gluten ----------
// Typical flour protein (King Arthur flour guides, USDA): cake flour 6-8 %, all-purpose 10-12 %, bread flour 12-14 %.
export const FLOURS: { name: string; protein: number }[] = [
    { name: "Cake flour", protein: 7 },
    { name: "All-purpose flour", protein: 11 },
    { name: "Bread flour", protein: 13 },
];
// Teaching model: gluten needs water (below about 40 % hydration there is no dough), and it builds up the longer you knead.
export const glutenStrength = (proteinPct: number, hydrationPct: number, kneadMin: number) => {
    const water = Math.min(Math.max((hydrationPct - 40) / 25, 0), 1);
    return (proteinPct / 13) * water * (1 - Math.exp(-kneadMin / 5));
};
export const WINDOWPANE = 0.75;

// ---------- starch and custard ----------
// Gelatinisation ranges in °C (BeMiller & Whistler, Starch; McGee): wheat 58-64, corn 62-72, potato 56-66, rice 68-78, tapioca 52-64.
export const STARCH_RANGES: { name: string; from: number; to: number }[] = [
    { name: "Wheat", from: 58, to: 64 },
    { name: "Corn", from: 62, to: 72 },
    { name: "Potato", from: 56, to: 66 },
    { name: "Rice", from: 68, to: 78 },
    { name: "Tapioca", from: 52, to: 64 },
];
// Egg custard sauce (creme anglaise): chefs take it off at about 82-84 °C. It thickens from about 80 °C and curdles by about 85-88 °C (McGee).
export const CUSTARD = { thickens: 80, curdles: 85 };

// ---------- baker's percentages ----------
// Baker's percentage: every ingredient as a percent of the flour weight, so flour is always 100 %.
export type BakersFormula = { name: string; pct: number }[];
export const BREAD_FORMULA: BakersFormula = [
    { name: "Flour", pct: 100 },
    { name: "Water", pct: 65 },
    { name: "Salt", pct: 2 },
    { name: "Yeast", pct: 1 },
];
export function bakersWeights(f: BakersFormula, totalG: number): number[] {
    const sum = f.reduce((a, x) => a + x.pct, 0);
    return f.map((x) => (totalG * x.pct) / sum);
}
export const hydrationPct = (waterG: number, flourG: number) => (100 * waterG) / flourG;
export const scaleAmount = (amount: number, from: number, to: number) => (amount * to) / from;
/** Boiling point drops with altitude, so a candy target drops by the same amount. Rule of thumb from extension services: about 2 °F per 1000 ft. */
export const candyTargetAtAltitude = (seaLevelC: number, altM: number) => seaLevelC - (100 - boilAtAltitude(altM));

// ---------- food safety ----------
// USDA FSIS: the danger zone is 40-140 °F (4.4-60 °C). Keep the fridge at 40 °F (4 °C) or below, hot food at 140 °F (60 °C) or above.
// The UK FSA also uses 5 °C for fridges and 63 °C for hot holding. We accept the stricter of the two where they differ.
export const DANGER_LOW_C = fToC(40);
export const DANGER_HIGH_C = fToC(140);
export const inDangerZone = (c: number) => c > DANGER_LOW_C && c < DANGER_HIGH_C;
export const FREEZER_C = -18; // 0 °F, USDA
// USDA FSIS safe minimum internal temperatures: whole beef, pork, lamb and fish 145 °F (63 °C) with a 3 minute rest,
// ground meats 160 °F (71 °C), poultry and leftovers 165 °F (74 °C). UK FSA / NHS: 70 °C for 2 minutes is equivalent.
export const SAFE_TEMPS: { food: string; f: number; c: number }[] = [
    { food: "Beef steak (whole cut)", f: 145, c: 63 },
    { food: "Pork chop (whole cut)", f: 145, c: 63 },
    { food: "Fish", f: 145, c: 63 },
    { food: "Ground beef (burger)", f: 160, c: 71 },
    { food: "Egg dishes", f: 160, c: 71 },
    { food: "Chicken", f: 165, c: 74 },
    { food: "Leftovers, reheated", f: 165, c: 74 },
];
// USDA FSIS: do not leave perishable food out more than 2 hours, or 1 hour when the air is above 90 °F (32 °C).
export const ROOM_LIMIT_H = 2;
export const HOT_DAY_LIMIT_H = 1;
export const HOT_DAY_C = fToC(90);
