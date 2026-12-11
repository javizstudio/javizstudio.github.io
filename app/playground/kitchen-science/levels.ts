// Kitchen Science levels: eight worlds of four levels. Each level has controls (sliders, choices, number boxes),
// a check that uses the engine in science.ts, a start that is NOT solved, a known solution, and a 3-option quiz.
import * as S from "./science";

export type Vals = Record<string, number>;
export type Input =
    | { kind: "slider"; key: string; label: string; min: number; max: number; step: number; unit: string }
    | { kind: "choice"; key: string; label: string; options: string[] }
    | { kind: "number"; key: string; label: string; unit: string };
export type Band = { from: number; to: number; color: string; label: string };
export type Marker = { at: number; label: string };
export type Bar = { label: string; value: number; max: number; color: string; text: string; mark?: number };
export type SceneSpec =
    | { kind: "none" }
    | { kind: "modes" }
    | { kind: "scale"; min: number; max: number; unit: string; bands: Band[]; markers: Marker[] }
    | { kind: "bars"; bars: Bar[] }
    | { kind: "profile"; mode: "steak" | "egg"; profile: S.Profile }
    | { kind: "pot"; altM: number; pressureKPa: number; bp: number; cooker: boolean }
    | { kind: "droplets"; phi: number; layers: boolean }
    | { kind: "fridge"; shelf: number };

export type Level = {
    id: string;
    world: number;
    title: string;
    story: string;
    goal: string;
    hint: string;
    learned: string;
    source: string;
    /** Shown when the level uses a simplified model */
    note?: string;
    facts?: string[];
    inputs: Input[];
    start: Vals;
    solution: Vals;
    /** Plausible wrong answers. The check must reject every one. */
    wrong: Vals[];
    check: (v: Vals) => boolean;
    scene: (v: Vals) => SceneSpec;
    lines?: (v: Vals) => string[];
    quiz: { q: string; options: [string, string, string]; answer: 0 | 1 | 2 };
};

export const WORLDS = [
    { title: "Heat on the move", icon: "🔥", blurb: "Conduction, convection and radiation. Why a pan is not just a pan." },
    { title: "Steak and egg lab", icon: "🥩", blurb: "Watch heat creep into the middle. Pick the moment to stop." },
    { title: "Browning and sugar", icon: "🍯", blurb: "Maillard, caramel and the stages of candy." },
    { title: "Water and salt", icon: "🏔️", blurb: "Boiling points, pressure cookers, osmosis and brines." },
    { title: "Acids, bases and emulsions", icon: "🍋", blurb: "Red cabbage colours, fizzing batters, mayonnaise." },
    { title: "Dough, starch and custard", icon: "🍞", blurb: "Gluten, thickening sauces and gentle egg heat." },
    { title: "Kitchen maths", icon: "⚖️", blurb: "Baker's percentages, scaling and unit conversions." },
    { title: "Food safety", icon: "🧼", blurb: "The danger zone, safe temperatures and clean habits." },
] as const;

const near = (x: number, target: number, tol: number) => Math.abs(x - target) <= tol;
const within = (x: number, a: number, b: number) => x >= a && x <= b;
const num = (x: number, d = 1) => Number(x.toFixed(d)).toString();

const MODE_OPTIONS = ["Conduction", "Convection", "Radiation"];
const FLOUR_OPTIONS = S.FLOURS.map((f) => `${f.name} (about ${f.protein} % protein)`);
const SPREAD_MAX = 700;

const stageBands = (): Band[] => {
    const colors = ["#fef08a", "#fde047", "#facc15", "#f59e0b", "#d97706", "#b45309", "#78350f"];
    return S.SUGAR_STAGES.map((s, i) => ({ from: S.fToC(s.fromF), to: S.fToC(s.toF), color: colors[i], label: s.name }));
};
const cabbageBands: Band[] = [
    { from: 0, to: 4, color: "#e11d48", label: "red" },
    { from: 4, to: 7.5, color: "#7c3aed", label: "purple" },
    { from: 7.5, to: 9.5, color: "#3b82f6", label: "blue" },
    { from: 9.5, to: 11, color: "#14b8a6", label: "blue-green" },
    { from: 11, to: 14, color: "#a3e635", label: "yellow-green" },
];

export const LEVELS: Level[] = [
    // ---------------------------------------------------------------- world 0: heat on the move
    {
        id: "heat-modes",
        world: 0,
        title: "Three ways heat travels",
        story: "Heat can reach your food in three different ways. Look at the three pictures: A, B and C.",
        goal: "Name how each picture moves heat.",
        hint: "Conduction needs touching. Convection needs a moving fluid, air or liquid. Radiation travels as light you can feel, even through empty space.",
        learned: "Conduction is heat passing between things that touch. Convection is heat carried by moving air or liquid. Radiation is infrared light from a hot surface, like a grill.",
        source: "Incropera, Fundamentals of Heat and Mass Transfer, chapter 1.",
        inputs: [
            { kind: "choice", key: "a", label: "A: the pan base touches the egg", options: MODE_OPTIONS },
            { kind: "choice", key: "b", label: "B: a fan pushes hot air around a roast", options: MODE_OPTIONS },
            { kind: "choice", key: "c", label: "C: a glowing grill element toasts the cheese", options: MODE_OPTIONS },
        ],
        start: { a: 1, b: 2, c: 0 },
        solution: { a: 0, b: 1, c: 2 },
        wrong: [{ a: 0, b: 1, c: 0 }, { a: 2, b: 1, c: 0 }, { a: 1, b: 0, c: 2 }, { a: 0, b: 2, c: 1 }],
        check: (v) => v.a === 0 && v.b === 1 && v.c === 2,
        scene: () => ({ kind: "modes" }),
        quiz: { q: "Why can you feel heat from a toaster element a few centimetres away, with nothing touching it?", options: ["Radiation: infrared light carries the heat", "Conduction through the air", "Convection through the metal"], answer: 0 },
    },
    {
        id: "heat-pans",
        world: 0,
        title: "Choose a pan",
        story: "A good pan does two jobs. It spreads heat across the base so there are no hot spots. It also stores heat, so a cold steak does not cool it down.",
        goal: "Pick a material and a base thickness that spreads heat across 10 cm in 150 s or less AND stores at least 9 kJ per m² per °C.",
        hint: "Spreading speed is thermal diffusivity. Copper and aluminium are fast. Storage is density × specific heat × thickness. Thin pans store little.",
        learned: "Copper and aluminium conduct so well that heat evens out in about a minute and a half. Cast iron and stainless steel are slow, so they get hot spots, but a thick cast iron pan stores a lot of heat.",
        source: "Material values: CRC Handbook of Chemistry and Physics, Engineering ToolBox. Spread time t ≈ L²/α is an order-of-magnitude estimate.",
        note: "Simplified: one number for each material, room-temperature values.",
        inputs: [
            { kind: "choice", key: "m", label: "Material", options: S.MATERIALS.map((m) => m.name) },
            { kind: "slider", key: "mm", label: "Base thickness", min: 1, max: 8, step: 0.5, unit: "mm" },
        ],
        start: { m: 3, mm: 2 },
        solution: { m: 0, mm: 3 },
        wrong: [{ m: 2, mm: 5 }, { m: 0, mm: 1 }, { m: 1, mm: 3 }, { m: 4, mm: 8 }, { m: 3, mm: 8 }],
        check: (v) => S.spreadSeconds(S.MATERIALS[v.m]) <= 150 && S.heatReserve(S.MATERIALS[v.m], v.mm) >= 9,
        scene: (v) => {
            const m = S.MATERIALS[v.m];
            const t = S.spreadSeconds(m);
            const r = S.heatReserve(m, v.mm);
            return {
                kind: "bars",
                bars: [
                    { label: "Time to even out over 10 cm (shorter is better)", value: Math.min(t, SPREAD_MAX), max: SPREAD_MAX, color: t <= 150 ? "#22c55e" : "#ef4444", text: t > SPREAD_MAX ? `over ${SPREAD_MAX} s` : `${Math.round(t)} s`, mark: 150 },
                    { label: "Heat stored in the base (more is better)", value: Math.min(r, 20), max: 20, color: r >= 9 ? "#22c55e" : "#ef4444", text: `${num(r)} kJ/(m²·°C)`, mark: 9 },
                ],
            };
        },
        quiz: { q: "Why do many good pans have an aluminium or copper core sandwiched in stainless steel?", options: ["The core spreads heat, the steel is hard-wearing and easy to clean", "Stainless steel conducts better than copper", "It makes the pan lighter than glass"], answer: 0 },
    },
    {
        id: "heat-media",
        world: 0,
        title: "Air or water?",
        story: "You want to heat a cold egg (20 °C) as fast as you can. Hot air at 200 °C looks hotter than boiling water at 100 °C. Is it?",
        goal: "Pick the surroundings that push the most heat into the egg surface each second.",
        hint: "Heat flow = h × (temperature difference). The number h is how well the fluid hands over heat. Water is much better than air.",
        learned: "Newton's law of cooling: flux = h × ΔT. Moving air is only 5 times better than still air, and boiling water is about 60 times better than moving air. That is why a boiled egg cooks faster than one in a hotter oven.",
        source: "Incropera, Fundamentals of Heat and Mass Transfer, Table 1.1 (typical h values).",
        note: "Simplified: this is only the heat arriving at the surface, before it has to travel inside.",
        inputs: [{ kind: "choice", key: "k", label: "Surroundings", options: S.MEDIA.map((m) => m.name) }],
        start: { k: 0 },
        solution: { k: 2 },
        wrong: [{ k: 0 }, { k: 1 }],
        check: (v) => v.k === 2,
        scene: (v) => {
            const m = S.MEDIA[v.k];
            const q = S.heatFlux(m, 20);
            return { kind: "bars", bars: [{ label: `Heat flow into the egg (h = ${m.h} W/m²K)`, value: Math.min(q, 300), max: 300, color: "#f97316", text: `${num(q)} kW/m²` }] };
        },
        quiz: { q: "A fan oven cooks faster than a normal oven at the same temperature. Why?", options: ["Moving air has a higher h, so it hands over more heat", "The fan makes the air hotter", "The fan adds radiation"], answer: 0 },
    },
    {
        id: "heat-radiation",
        world: 0,
        title: "Grill glow",
        story: "A grill element at 500 °C glows dull red. Turn it up to 700 °C and it glows orange. Radiated power grows with temperature to the fourth power. Use kelvin: K = °C + 273.15.",
        goal: "How many times more infrared power does the 700 °C element give than the 500 °C one? Type your answer (to 1 decimal place).",
        hint: "Ratio = (T₁ / T₂)⁴ with both temperatures in kelvin: (973.15 / 773.15)⁴.",
        learned: "Radiated power ∝ T⁴ (Stefan-Boltzmann law). Only 40 % hotter in °C, but 2.5 times the power. This is why a grill browns food so fast.",
        source: "Stefan-Boltzmann law, any physics text (σ = 5.67×10⁻⁸ W/m²K⁴).",
        inputs: [{ kind: "number", key: "x", label: "Power ratio", unit: "×" }],
        start: { x: 0 },
        solution: { x: 2.5 },
        wrong: [{ x: 1.4 }, { x: 2 }, { x: 1.96 }, { x: 5 }, { x: 4 }],
        check: (v) => near(v.x, S.radiationRatio(700, 500), 0.15),
        scene: () => ({
            kind: "bars",
            bars: [
                { label: "Element A, 500 °C = 773 K", value: 773, max: 1000, color: "#dc2626", text: "773 K" },
                { label: "Element B, 700 °C = 973 K", value: 973, max: 1000, color: "#f97316", text: "973 K" },
            ],
        }),
        quiz: { q: "If you double the temperature in kelvin, radiated power goes up by...", options: ["2 times", "8 times", "16 times"], answer: 2 },
    },

    // ---------------------------------------------------------------- world 1: steak and egg
    {
        id: "steak-cook",
        world: 1,
        title: "Medium-rare steak",
        story: "A 3 cm steak starts at 5 °C. The heat creeps in from both faces. Watch the temperature curve across the steak.",
        goal: "Cook it so the centre is medium rare (54 °C up to 60 °C).",
        hint: "A surface at 120 °C needs about 9 minutes. Slide the time and watch the centre line.",
        learned: "Heat diffuses slowly. Doubling the thickness takes about four times as long. The outside is always hotter than the middle, so the middle is the number to watch.",
        source: "Heat equation, analytic solution in Carslaw & Jaeger. Doneness chart: common US chef chart. USDA safe minimum for whole beef: 145 °F (63 °C) plus a 3 minute rest.",
        note: "Simplified: a flat slab, constant properties, the surface held at one temperature, no fat or crust. Real steaks differ.",
        inputs: [
            { kind: "slider", key: "surf", label: "Surface temperature", min: 100, max: 200, step: 5, unit: "°C" },
            { kind: "slider", key: "t", label: "Cooking time", min: 0, max: 900, step: 10, unit: "s" },
        ],
        start: { surf: 120, t: 0 },
        solution: { surf: 120, t: 550 },
        wrong: [{ surf: 120, t: 300 }, { surf: 120, t: 800 }, { surf: 200, t: 900 }, { surf: 100, t: 0 }],
        check: (v) => within(S.steakProfile(v.surf, v.t).T[0], 54, 60 - 1e-9),
        scene: (v) => ({ kind: "profile", mode: "steak", profile: S.steakProfile(v.surf, v.t) }),
        lines: (v) => {
            const c = S.steakProfile(v.surf, v.t).T[0];
            return [`Centre: ${num(c)} °C (${S.steakDoneness(c)})`, `Time: ${Math.floor(v.t / 60)} min ${v.t % 60} s`];
        },
        quiz: { q: "A steak is twice as thick. About how long does it need to reach the same centre temperature?", options: ["2 times as long", "4 times as long", "The same time"], answer: 1 },
    },
    {
        id: "steak-rest",
        world: 1,
        title: "Let it rest",
        story: "Take the steak off the heat and the middle keeps warming up, because the hot outside is still pushing heat inward. Cooks call this carry-over.",
        goal: "Rest the steak for at least 3 minutes (the USDA minimum) and pick the cooking time so the centre is medium rare (54 °C up to 60 °C) AFTER resting.",
        hint: "Rest of 5 minutes: stop cooking earlier than before. The centre will climb by 20 °C or more in this model.",
        learned: "A rest lets heat spread out and the juices settle. You should pull the meat before it reaches your target. Real carry-over is smaller than in this simple model, a few degrees for a steak, more for a big roast.",
        source: "Heat equation with a cooling surface (Incropera). USDA: rest whole cuts of beef, pork and lamb at least 3 minutes after reaching 145 °F (63 °C).",
        note: "Simplified: the model exaggerates carry-over because it holds the surface at a steady temperature for the whole cook.",
        inputs: [
            { kind: "slider", key: "t", label: "Cooking time (surface 120 °C)", min: 0, max: 900, step: 10, unit: "s" },
            { kind: "slider", key: "rest", label: "Rest", min: 0, max: 10, step: 1, unit: "min" },
        ],
        start: { t: 0, rest: 0 },
        solution: { t: 330, rest: 5 },
        wrong: [{ t: 550, rest: 5 }, { t: 550, rest: 0 }, { t: 330, rest: 0 }, { t: 0, rest: 10 }, { t: 600, rest: 3 }],
        check: (v) => v.rest >= 3 && within(S.steakProfile(120, v.t, v.rest * 60).T[0], 54, 60 - 1e-9),
        scene: (v) => ({ kind: "profile", mode: "steak", profile: S.steakProfile(120, v.t, v.rest * 60) }),
        lines: (v) => {
            const before = S.steakProfile(120, v.t).T[0];
            const after = S.steakProfile(120, v.t, v.rest * 60).T[0];
            return [`Centre when it leaves the pan: ${num(before)} °C`, `Centre after the rest: ${num(after)} °C (${S.steakDoneness(after)})`];
        },
        quiz: { q: "Why pull a thick roast from the oven before it reaches the final temperature?", options: ["Carry-over: heat keeps flowing inward after you stop", "Meat shrinks when it rests", "The thermometer reads high"], answer: 0 },
    },
    {
        id: "egg-soft",
        world: 1,
        title: "Soft-boiled egg",
        story: "A large egg goes from the fridge (5 °C) into boiling water. The white sets first. The yolk, deep inside, stays cooler.",
        goal: "Boil it until the white is set all the way to the yolk (at least 70 °C there) but the yolk centre is still runny (under 65 °C).",
        hint: "Watch the two rings. The white reaches the yolk edge long before the yolk centre warms up. Try around 8 minutes.",
        learned: "White proteins start to set near 62 °C. Yolk starts to thicken near 65 °C and is set by about 70 °C. Because the middle lags behind, time controls the texture.",
        source: "McGee, On Food and Cooking; American Egg Board. Egg size: a 55 mL sphere has a radius of 2.36 cm.",
        note: "Simplified: the egg is a perfect sphere with one set of properties. Real eggs vary in size, start temperature and altitude.",
        inputs: [{ kind: "slider", key: "t", label: "Time in boiling water", min: 0, max: 900, step: 15, unit: "s" }],
        start: { t: 0 },
        solution: { t: 480 },
        wrong: [{ t: 120 }, { t: 300 }, { t: 720 }, { t: 900 }],
        check: (v) => {
            const p = S.eggProfile(100, v.t);
            return S.tempAt(p, S.EGG.yolkRadius) >= 70 && p.T[0] < S.EGG_TEMPS.yolkThickens;
        },
        scene: (v) => ({ kind: "profile", mode: "egg", profile: S.eggProfile(100, v.t) }),
        lines: (v) => {
            const p = S.eggProfile(100, v.t);
            const e = S.tempAt(p, S.EGG.yolkRadius);
            return [`White next to the yolk: ${num(e)} °C (${S.whiteState(e)})`, `Yolk centre: ${num(p.T[0])} °C (${S.yolkState(p.T[0])})`];
        },
        quiz: { q: "At roughly what temperature does an egg yolk start to thicken?", options: ["About 45 °C", "About 65 °C", "About 100 °C"], answer: 1 },
    },
    {
        id: "egg-bath",
        world: 1,
        title: "The 63 °C egg",
        story: "Chefs cook eggs in a water bath held at a low, steady temperature. Nothing in the egg can get hotter than the bath.",
        goal: "Pick a bath temperature and a time so the yolk centre is 62.5 °C up to 65 °C (creamy) and the outside of the egg is never above 66 °C.",
        hint: "Low bath, long time. Around 63 to 64 °C for 45 minutes or more.",
        learned: "In a bath, the final temperature decides the texture, and time only needs to be long enough for the middle to catch up. That is why the same egg can wait without turning rubbery.",
        source: "McGee, On Food and Cooking; Baldwin, Sous vide cooking (Int. J. Gastronomy and Food Science, 2012).",
        note: "Simplified: sphere model with the shell and the water film ignored.",
        inputs: [
            { kind: "slider", key: "bath", label: "Bath temperature", min: 55, max: 100, step: 0.5, unit: "°C" },
            { kind: "slider", key: "min", label: "Time", min: 0, max: 90, step: 5, unit: "min" },
        ],
        start: { bath: 55, min: 0 },
        solution: { bath: 63.5, min: 45 },
        wrong: [{ bath: 63.5, min: 10 }, { bath: 70, min: 60 }, { bath: 100, min: 10 }, { bath: 60, min: 90 }, { bath: 63.5, min: 0 }],
        check: (v) => {
            const p = S.eggProfile(v.bath, v.min * 60);
            return within(p.T[0], 62.5, 65 - 1e-9) && p.T[p.T.length - 1] <= 66;
        },
        scene: (v) => ({ kind: "profile", mode: "egg", profile: S.eggProfile(v.bath, v.min * 60) }),
        lines: (v) => {
            const p = S.eggProfile(v.bath, v.min * 60);
            return [`Yolk centre: ${num(p.T[0])} °C (${S.yolkState(p.T[0])})`, `White at the outside: ${num(p.T[p.T.length - 1])} °C (${S.whiteState(p.T[p.T.length - 1])})`];
        },
        quiz: { q: "You leave an egg in a 63 °C bath for 2 hours instead of 1. What happens?", options: ["It turns hard-boiled", "Almost nothing, it cannot get hotter than 63 °C", "The yolk turns runny again"], answer: 1 },
    },

    // ---------------------------------------------------------------- world 2: browning and sugar
    {
        id: "brown-maillard",
        world: 2,
        title: "Get a good sear",
        story: "Browning is the Maillard reaction between sugars and amino acids. It needs a hot, dry surface. Wet food sits at the boiling point of water until the water is gone.",
        goal: "Set the pan and the surface so the food surface lands in the golden-brown band (140 °C up to 200 °C).",
        hint: "Pat the food dry, then make the pan hotter than 140 °C. Not above 200 °C or it burns.",
        learned: "Water on the surface holds it near 100 °C, too cool to brown. Pat meat dry, use a hot pan and do not crowd it, because crowding makes steam.",
        source: "McGee, On Food and Cooking; Serious Eats food lab on browning. Smoke points: butter about 150 °C, extra virgin olive oil about 190 °C, refined oils about 200 °C and up.",
        note: "Simplified: browning really begins slowly below 140 °C. We use 140 °C as the point where it speeds up.",
        inputs: [
            { kind: "slider", key: "pan", label: "Pan temperature", min: 100, max: 260, step: 5, unit: "°C" },
            { kind: "choice", key: "dry", label: "Food surface", options: ["Wet (just rinsed)", "Patted dry"] },
        ],
        start: { pan: 120, dry: 0 },
        solution: { pan: 180, dry: 1 },
        wrong: [{ pan: 180, dry: 0 }, { pan: 120, dry: 1 }, { pan: 250, dry: 1 }, { pan: 100, dry: 0 }, { pan: 135, dry: 1 }],
        check: (v) => S.brownStage(S.surfaceTemp(v.pan, v.dry === 1)) === "browning",
        scene: (v) => {
            const s = S.surfaceTemp(v.pan, v.dry === 1);
            return {
                kind: "scale",
                min: 80,
                max: 260,
                unit: "°C",
                bands: [
                    { from: 80, to: 140, color: "#94a3b8", label: "pale" },
                    { from: 140, to: 200, color: "#d97706", label: "golden brown" },
                    { from: 200, to: 260, color: "#1f2937", label: "burnt" },
                ],
                markers: [{ at: s, label: "food surface" }],
            };
        },
        lines: (v) => {
            const s = S.surfaceTemp(v.pan, v.dry === 1);
            return [`Food surface: ${num(s, 0)} °C (${S.brownStage(s)})`, v.dry === 1 ? "Dry surface: it can go above 100 °C." : "Wet surface: water holds it at 100 °C or less."];
        },
        quiz: { q: "Why does a crowded pan of mushrooms turn grey instead of brown?", options: ["The steam keeps the surface near 100 °C", "Mushrooms cannot brown", "The pan gets too hot"], answer: 0 },
    },
    {
        id: "brown-caramel",
        world: 2,
        title: "Caramel",
        story: "Caramelising is sugar breaking down by heat alone. No protein needed. Different sugars start at different temperatures.",
        goal: "Pick the sugar that starts to caramelise at the LOWEST temperature. Then heat plain table sugar to the caramel stage (160 °C up to 177 °C).",
        hint: "Fruit sugar goes first, at about 110 °C. Table sugar needs 160 °C. Stop below 177 °C, or it turns bitter.",
        learned: "Fructose caramelises near 110 °C, glucose and sucrose near 160 °C, maltose near 180 °C. Browned fruit and honey burn more easily than white sugar for this reason.",
        source: "Caramelization, Wikipedia table from food-chemistry sources. Caramel stage 320-350 °F is the common candy table.",
        inputs: [
            { kind: "choice", key: "sugar", label: "Which sugar caramelises first?", options: S.CARAMEL_ONSET.map((s) => s.name) },
            { kind: "slider", key: "temp", label: "Table sugar syrup temperature", min: 100, max: 200, step: 1, unit: "°C" },
        ],
        start: { sugar: 0, temp: 100 },
        solution: { sugar: 2, temp: 165 },
        wrong: [{ sugar: 0, temp: 165 }, { sugar: 2, temp: 110 }, { sugar: 2, temp: 190 }, { sugar: 1, temp: 165 }, { sugar: 2, temp: 140 }],
        check: (v) => v.sugar === 2 && S.sugarStage(v.temp) === "caramel",
        scene: (v) => ({
            kind: "scale",
            min: 100,
            max: 200,
            unit: "°C",
            bands: [
                { from: 100, to: 110, color: "#e2e8f0", label: "plain syrup" },
                { from: 110, to: 160, color: "#fde68a", label: "fructose caramelises" },
                { from: 160, to: S.fToC(350), color: "#b45309", label: "caramel" },
                { from: S.fToC(350), to: 200, color: "#292524", label: "bitter" },
            ],
            markers: [
                { at: S.CARAMEL_ONSET[v.sugar].c, label: "starts" },
                { at: v.temp, label: "syrup" },
            ],
        }),
        lines: (v) => [`Syrup: ${v.temp} °C (${S.sugarStage(v.temp)})`],
        quiz: { q: "Caramelisation and the Maillard reaction differ because...", options: ["Maillard needs protein (amino acids), caramel is sugar alone", "Caramel needs water, Maillard does not", "Maillard only happens in the oven"], answer: 0 },
    },
    {
        id: "sugar-soft-ball",
        world: 2,
        title: "Fudge: soft ball",
        story: "As syrup boils, water leaves and the temperature climbs. Candy makers read the temperature to know how much water is left. Fudge needs the soft ball stage.",
        goal: "Heat the syrup to the soft ball stage (235 °F up to 245 °F, which is 113 °C up to 118 °C).",
        hint: "Aim for around 115 °C. The scale shows the stage names.",
        learned: "Thread 230 °F, soft ball 235 °F, firm ball 245 °F, hard ball 250 °F, soft crack 270 °F, hard crack 300 °F, caramel 320 °F (and up to 350 °F). Higher means less water and a harder candy.",
        source: "US candy temperature table (USDA extension services, Joy of Cooking style charts). Ranges differ by a degree or two between books.",
        inputs: [{ kind: "slider", key: "temp", label: "Syrup temperature", min: 100, max: 180, step: 1, unit: "°C" }],
        start: { temp: 100 },
        solution: { temp: 115 },
        wrong: [{ temp: 100 }, { temp: 111 }, { temp: 125 }, { temp: 135 }, { temp: 150 }],
        check: (v) => S.sugarStage(v.temp) === "soft ball",
        scene: (v) => ({ kind: "scale", min: 100, max: 180, unit: "°C", bands: stageBands(), markers: [{ at: v.temp, label: "syrup" }] }),
        lines: (v) => [`${num(v.temp, 0)} °C = ${num(S.cToF(v.temp), 0)} °F`, `Stage: ${S.sugarStage(v.temp)}`],
        quiz: { q: "Which candy stage gives brittle toffee that snaps?", options: ["Soft ball", "Hard crack", "Thread"], answer: 1 },
    },
    {
        id: "sugar-altitude",
        world: 2,
        title: "Fudge in Denver",
        story: "The recipe says to boil syrup to 115 °C. You live in Denver, 1609 m above sea level. Look at the pot: water boils at a lower temperature here, and so does your syrup at every stage.",
        goal: "What should the thermometer read for the same soft ball stage here? Type °C (to 1 decimal place).",
        hint: "Find how far below 100 °C water boils here, then lower the target by the same amount.",
        learned: "At altitude, subtract the drop in the boiling point from every candy temperature. The rule of thumb is about 2 °F (1 °C) for every 300 m (1000 ft).",
        source: "ISA atmosphere and Clausius-Clapeyron. Rule of thumb of about 2 °F per 1000 ft from university extension candy guides.",
        inputs: [{ kind: "number", key: "x", label: "Target temperature", unit: "°C" }],
        start: { x: 0 },
        solution: { x: 109.6 },
        wrong: [{ x: 115 }, { x: 100 }, { x: 120 }, { x: 94.6 }, { x: 105 }],
        check: (v) => near(v.x, S.candyTargetAtAltitude(115, 1609), 1.2),
        scene: () => {
            const p = S.pressureAtAltitude(1609);
            return { kind: "pot", altM: 1609, pressureKPa: p, bp: S.boilingPointC(p), cooker: false };
        },
        quiz: { q: "At altitude, should candy be cooked to a higher or lower thermometer reading than the recipe?", options: ["Lower, by the drop in the boiling point", "Higher, to make up for thin air", "The same"], answer: 0 },
    },

    // ---------------------------------------------------------------- world 3: water and salt
    {
        id: "boil-altitude",
        world: 3,
        title: "Climbing mountains",
        story: "Air pressure falls as you climb. Water boils when its vapour pressure matches the air pressure, so it boils at a lower temperature up high.",
        goal: "Find an altitude where water boils at 89 °C up to 91 °C.",
        hint: "Water boils at about 95 °C in Denver (1609 m). Try a bit higher.",
        learned: "Sea level 100 °C, Denver about 95 °C, 3000 m about 90 °C, Everest summit about 70 °C. Food cooked in water at altitude takes longer because the water is cooler.",
        source: "ISA standard atmosphere (ICAO) and Clausius-Clapeyron with 40.66 kJ/mol. Everest summit, about 70-71 °C, is widely quoted.",
        note: "Simplified: standard atmosphere. Real weather changes the pressure a little.",
        inputs: [{ kind: "slider", key: "alt", label: "Altitude", min: 0, max: 9000, step: 100, unit: "m" }],
        start: { alt: 0 },
        solution: { alt: 3000 },
        wrong: [{ alt: 0 }, { alt: 1000 }, { alt: 5000 }, { alt: 8800 }],
        check: (v) => within(S.boilAtAltitude(v.alt), 89, 91),
        scene: (v) => {
            const p = S.pressureAtAltitude(v.alt);
            return { kind: "pot", altM: v.alt, pressureKPa: p, bp: S.boilingPointC(p), cooker: false };
        },
        lines: (v) => [`Air pressure: ${num(S.pressureAtAltitude(v.alt))} kPa`, `Water boils at ${num(S.boilAtAltitude(v.alt))} °C`],
        quiz: { q: "Why does pasta take longer to cook on a high mountain?", options: ["The water boils cooler, so it cooks more slowly", "The pot loses heat to the wind", "Pasta absorbs less water"], answer: 0 },
    },
    {
        id: "boil-cooker",
        world: 3,
        title: "Pressure cooker",
        story: "A pressure cooker does the opposite of altitude. Sealed steam raises the pressure, and water has to get hotter before it boils.",
        goal: "Set the gauge pressure so the water boils at 120 °C up to 122 °C.",
        hint: "Standard cookers run at about 15 psi (103 kPa) above the air.",
        learned: "At 15 psi gauge pressure water boils near 121 °C (250 °F). That is why tough meat and dried beans cook fast, and why canning low-acid food at home needs a pressure canner.",
        source: "USDA Complete Guide to Home Canning: 240 °F (116 °C) at 10 psi, 250 °F (121 °C) at 15 psi, sea level.",
        inputs: [{ kind: "slider", key: "g", label: "Gauge pressure", min: 0, max: 150, step: 5, unit: "kPa" }],
        start: { g: 0 },
        solution: { g: 100 },
        wrong: [{ g: 0 }, { g: 50 }, { g: 70 }, { g: 150 }],
        check: (v) => within(S.boilUnderPressure(v.g), 120, 122),
        scene: (v) => ({ kind: "pot", altM: 0, pressureKPa: S.P0_KPA + v.g, bp: S.boilUnderPressure(v.g), cooker: true }),
        lines: (v) => [`${num(v.g / S.PSI_KPA)} psi above the air`, `Water boils at ${num(S.boilUnderPressure(v.g))} °C`],
        quiz: { q: "Why must low-acid vegetables be canned in a pressure canner, not a boiling-water bath?", options: ["Plain boiling at 100 °C does not kill botulism spores", "The jars would crack", "Pressure adds flavour"], answer: 0 },
    },
    {
        id: "salt-potato",
        world: 3,
        title: "Potato in salt water",
        story: "Water crosses cell walls toward the saltier side. This is osmosis. A potato slice has cells about as salty as 0.9 % salt water.",
        goal: "Find the salt level at which the potato slice neither swells nor shrinks (within 0.15 % of the cell level).",
        hint: "Plain water (0 %) swells the slice. Sea water, about 3.5 %, shrinks it. Aim for the middle.",
        learned: "Water moves into the saltier side. Salt on eggplant or cucumber pulls water out. A brine that is too weak puts water in, and one that is too strong pulls water out.",
        source: "Isotonic saline 0.9 % (standard medical and biology texts). Seawater is about 3.5 % salt.",
        note: "Simplified: the real value for potato is near 0.9 % but it varies with the potato.",
        inputs: [{ kind: "slider", key: "pct", label: "Salt in the water", min: 0, max: 6, step: 0.05, unit: "%" }],
        start: { pct: 0 },
        solution: { pct: 0.9 },
        wrong: [{ pct: 0 }, { pct: 0.5 }, { pct: 1.5 }, { pct: 3.5 }, { pct: 6 }],
        check: (v) => S.osmosis(v.pct) === "balanced",
        scene: (v) => ({
            kind: "scale",
            min: 0,
            max: 6,
            unit: "% salt",
            bands: [
                { from: 0, to: 0.75, color: "#60a5fa", label: "swells" },
                { from: 0.75, to: 1.05, color: "#4ade80", label: "same" },
                { from: 1.05, to: 6, color: "#fb923c", label: "shrinks" },
            ],
            markers: [{ at: v.pct, label: "water" }],
        }),
        lines: (v) => [`Water moves ${S.osmosis(v.pct)}`],
        quiz: { q: "You salt sliced cucumbers and a puddle of water forms. Why?", options: ["Water moves out of the cells toward the salt", "The cucumber melts", "Salt makes new water"], answer: 0 },
    },
    {
        id: "salt-brine",
        world: 3,
        title: "Make a 5 % brine",
        story: "Brine strength is salt as a share of the WHOLE brine, salt plus water. Many recipes for poultry use a brine of about 5 to 6 % by weight.",
        goal: "How many grams of salt do you stir into 1000 g of water to get a 5 % brine? Type grams (to the nearest gram).",
        hint: "Salt / (salt + 1000) = 0.05. It is a little more than 50 g, because the salt is part of the total.",
        learned: "5 % of the water (50 g) gives only 4.8 %. For exact strength use salt = water × p / (100 − p). Weigh, do not use spoons: coarse and fine salt differ a lot by volume.",
        source: "Definition of mass fraction. The 5-6 % brine range is a common cooking-guide figure (Serious Eats, Cook's Illustrated), not a standard.",
        inputs: [{ kind: "number", key: "g", label: "Salt", unit: "g" }],
        start: { g: 0 },
        solution: { g: 53 },
        wrong: [{ g: 50 }, { g: 5 }, { g: 500 }, { g: 100 }, { g: 60 }],
        check: (v) => near(v.g, S.brineSaltG(1000, 5), 1),
        scene: () => ({ kind: "bars", bars: [{ label: "Water", value: 1000, max: 1000, color: "#38bdf8", text: "1000 g" }] }),
        lines: (v) => (v.g > 0 ? [`Your brine: ${num(S.saltPctOfBrine(v.g, 1000), 2)} % salt`] : []),
        quiz: { q: "Why does a brine let a turkey hold more juice?", options: ["Salt changes the muscle proteins so they hold more water", "Salt water is heavier", "The turkey absorbs the salt as fat"], answer: 0 },
    },

    // ---------------------------------------------------------------- world 4: acids, bases, emulsions
    {
        id: "ph-cabbage",
        world: 4,
        title: "Red cabbage colours",
        story: "Red cabbage juice is an indicator. It turns red in acid, purple near neutral and blue to green in bases. Test what is in your kitchen.",
        goal: "Pick the ingredient that turns the cabbage juice BLUE.",
        hint: "Blue is a mild base, pH between 7.5 and 9.5. Lemon and vinegar are acids.",
        learned: "Lemon juice pH 2 to 3 and vinegar pH about 2.5 to 3.4 are acids. Milk is nearly neutral. Baking soda in water is a mild base, pH about 8.3.",
        source: "Typical pH values from food chemistry texts and the FDA acidified-foods notes. Red cabbage indicator is standard school chemistry.",
        inputs: [{ kind: "choice", key: "k", label: "Ingredient", options: S.PH_FOODS.map((f) => `${f.name} (pH ${f.ph})`) }],
        start: { k: 0 },
        solution: { k: 4 },
        wrong: [{ k: 0 }, { k: 1 }, { k: 2 }, { k: 3 }],
        check: (v) => S.cabbageName(S.PH_FOODS[v.k].ph) === "blue",
        scene: (v) => ({ kind: "scale", min: 0, max: 14, unit: "pH", bands: cabbageBands, markers: [{ at: S.PH_FOODS[v.k].ph, label: S.PH_FOODS[v.k].name }] }),
        lines: (v) => [`The juice turns ${S.cabbageName(S.PH_FOODS[v.k].ph)}.`],
        quiz: { q: "What does a pH below 7 mean?", options: ["Acid", "Base", "Neutral"], answer: 0 },
    },
    {
        id: "bake-leaven",
        world: 4,
        title: "Soda or powder?",
        story: "Baking soda is a base. It only makes bubbles of carbon dioxide when an acid is there to react with. Baking powder is baking soda with a dry acid already mixed in.",
        goal: "Choose the right leavener for each batter.",
        hint: "Plain milk is not acidic. Buttermilk is acidic.",
        learned: "Soda needs an acid such as buttermilk, yogurt, lemon, honey or brown sugar. Baking powder brings its own acid, so it works in neutral batters. Without acid, soda leaves a soapy taste.",
        source: "Harold McGee, On Food and Cooking; King Arthur Baking on baking soda and baking powder.",
        inputs: [
            { kind: "choice", key: "a", label: "Biscuits made with plain milk. Which leavener rises?", options: ["Baking soda alone", "Baking powder"] },
            { kind: "choice", key: "b", label: "Pancakes made with buttermilk and baking soda", options: ["They will not rise", "The soda reacts with the buttermilk acid and they rise"] },
        ],
        start: { a: 0, b: 0 },
        solution: { a: 1, b: 1 },
        wrong: [{ a: 0, b: 1 }, { a: 1, b: 0 }, { a: 0, b: 0 }],
        check: (v) => S.leavenerRises(v.a === 0 ? "soda" : "powder", false) && (v.b === 1) === S.leavenerRises("soda", true),
        scene: () => ({ kind: "none" }),
        quiz: { q: "A cake recipe with no acid has lots of baking soda and tastes soapy. What went wrong?", options: ["The soda had no acid to react with", "There was too much baking powder", "The oven was too cold"], answer: 0 },
    },
    {
        id: "emulsion-mayo",
        world: 4,
        title: "Mayonnaise",
        story: "Mayonnaise is oil droplets spread in a watery mix of egg yolk, lemon and mustard. Egg yolk holds emulsifiers that keep the droplets apart. The base here is 40 g of yolk, lemon and mustard.",
        goal: "Add oil until it is real mayonnaise: the droplets are jammed (oil at 64 % of the volume or more) and oil is at least 65 % of the weight.",
        hint: "Around 75 g of oil or more. Add it slowly in real life!",
        learned: "Equal spheres jam at about 64 % of the volume, so a thick mayo is mostly oil. The US rule says mayonnaise is at least 65 % oil by weight. A thin dressing is a loose emulsion.",
        source: "US FDA 21 CFR 169.140 (at least 65 % vegetable oil). Random close packing 0.64: Scott 1960, Berryman 1983. Oil density 0.92 g/mL.",
        note: "Simplified: the picture is a flat cartoon of spheres, not a measurement.",
        inputs: [{ kind: "slider", key: "oil", label: "Oil added", min: 0, max: 200, step: 5, unit: "g" }],
        start: { oil: 0 },
        solution: { oil: 90 },
        wrong: [{ oil: 0 }, { oil: 30 }, { oil: 60 }, { oil: 70 }],
        check: (v) => S.isRealMayo(v.oil, 40),
        scene: (v) => ({ kind: "droplets", phi: S.oilVolumeFraction(v.oil, 40), layers: false }),
        lines: (v) => [`Oil: ${num(S.oilMassPct(v.oil, 40))} % by weight, ${num(100 * S.oilVolumeFraction(v.oil, 40), 0)} % by volume`, `It looks ${S.mayoTexture(S.oilVolumeFraction(v.oil, 40))}`],
        quiz: { q: "In mayonnaise, what job does the egg yolk do?", options: ["It is the emulsifier that keeps oil and water mixed", "It makes the oil thicker by itself", "It cooks the lemon juice"], answer: 0 },
    },
    {
        id: "emulsion-vinaigrette",
        world: 4,
        title: "Vinaigrette that stays",
        story: "Shake oil and vinegar and you get tiny droplets, but they soon merge and float apart. An emulsifier coats the droplets and stops that.",
        goal: "Choose what to add and how long to shake so the dressing stays mixed.",
        hint: "Mustard has emulsifying proteins and gums. Shake for at least 10 seconds.",
        learned: "Mustard and egg yolk are emulsifiers. A classic vinaigrette uses about 3 parts oil to 1 part vinegar. This is a teaching model, real stability depends on the oil, the acid and the shaking.",
        source: "McGee, On Food and Cooking; the 3:1 ratio is the classic cooking-school ratio.",
        note: "Teaching model: stays mixed if there is mustard and you shake for 10 s or more.",
        inputs: [
            { kind: "choice", key: "e", label: "Add", options: S.EMULSIFIERS },
            { kind: "slider", key: "s", label: "Shake", min: 0, max: 30, step: 1, unit: "s" },
        ],
        start: { e: 0, s: 0 },
        solution: { e: 1, s: 15 },
        wrong: [{ e: 0, s: 30 }, { e: 1, s: 0 }, { e: 2, s: 30 }, { e: 1, s: 5 }],
        check: (v) => S.vinaigretteStays(v.e, v.s),
        scene: (v) => ({ kind: "droplets", phi: 0.3, layers: !S.vinaigretteStays(v.e, v.s) }),
        lines: (v) => [S.vinaigretteStays(v.e, v.s) ? "It stays creamy." : "It will separate into two layers."],
        quiz: { q: "Which of these is a natural emulsifier you can add to a vinaigrette?", options: ["Mustard", "Sugar", "Water"], answer: 0 },
    },

    // ---------------------------------------------------------------- world 5: dough, starch, custard
    {
        id: "dough-flour",
        world: 5,
        title: "Which flour?",
        story: "Gluten forms when two proteins in wheat flour meet water and get worked. More protein in the flour means more gluten and a chewier crumb.",
        goal: "Pick the best flour for a tender sponge cake and for chewy bagels.",
        hint: "Cake wants little gluten. Bagels want lots.",
        learned: "Cake flour has about 6 to 8 % protein, all-purpose about 10 to 12 %, bread flour about 12 to 14 %.",
        source: "King Arthur Baking flour guides; USDA flour descriptions. Values are typical ranges.",
        inputs: [
            { kind: "choice", key: "a", label: "Tender sponge cake", options: FLOUR_OPTIONS },
            { kind: "choice", key: "b", label: "Chewy bagels", options: FLOUR_OPTIONS },
        ],
        start: { a: 2, b: 0 },
        solution: { a: 0, b: 2 },
        wrong: [{ a: 2, b: 0 }, { a: 1, b: 1 }, { a: 0, b: 0 }, { a: 2, b: 2 }, { a: 0, b: 1 }],
        check: (v) => v.a === 0 && v.b === 2,
        scene: (v) => ({
            kind: "bars",
            bars: [
                { label: `Cake: ${S.FLOURS[v.a].name}`, value: S.FLOURS[v.a].protein, max: 14, color: "#f472b6", text: `${S.FLOURS[v.a].protein} % protein` },
                { label: `Bagels: ${S.FLOURS[v.b].name}`, value: S.FLOURS[v.b].protein, max: 14, color: "#fbbf24", text: `${S.FLOURS[v.b].protein} % protein` },
            ],
        }),
        quiz: { q: "Cutting cold butter into pastry flour and mixing as little as possible gives...", options: ["A tender, flaky crust: less gluten", "A chewy crust: more gluten", "A crust with no structure at all"], answer: 0 },
    },
    {
        id: "dough-knead",
        world: 5,
        title: "The windowpane test",
        story: "A well-kneaded dough stretches into a thin see-through sheet without tearing. That is the windowpane test. It needs gluten, and gluten needs water and work.",
        goal: "Build a dough with a gluten score of 0.75 or more.",
        hint: "Bread flour, about 65 % water and around 10 minutes of kneading.",
        learned: "Hydration (water as a percent of the flour weight) and kneading both build gluten. Too little water gives a stiff crumbly lump. Time organises the gluten into a network.",
        source: "Protein levels: King Arthur flour guides. The score is a teaching model, not a measurement.",
        note: "Teaching model: score = protein / 13 × water factor × (1 − e^(−minutes / 5)). The 0.75 pass mark is made up.",
        inputs: [
            { kind: "choice", key: "f", label: "Flour", options: FLOUR_OPTIONS },
            { kind: "slider", key: "h", label: "Water (hydration)", min: 30, max: 90, step: 5, unit: "%" },
            { kind: "slider", key: "k", label: "Kneading", min: 0, max: 20, step: 1, unit: "min" },
        ],
        start: { f: 0, h: 40, k: 0 },
        solution: { f: 2, h: 65, k: 10 },
        wrong: [{ f: 2, h: 65, k: 3 }, { f: 2, h: 40, k: 10 }, { f: 0, h: 65, k: 10 }, { f: 1, h: 65, k: 10 }, { f: 2, h: 30, k: 20 }],
        check: (v) => S.glutenStrength(S.FLOURS[v.f].protein, v.h, v.k) >= S.WINDOWPANE,
        scene: (v) => {
            const g = S.glutenStrength(S.FLOURS[v.f].protein, v.h, v.k);
            return { kind: "bars", bars: [{ label: "Gluten score (pass at 0.75)", value: Math.min(g, 1), max: 1, color: g >= S.WINDOWPANE ? "#22c55e" : "#f59e0b", text: num(g, 2), mark: S.WINDOWPANE }] };
        },
        quiz: { q: "No-knead bread gets its gluten by...", options: ["A very wet dough resting for many hours", "Adding extra gluten powder only", "Baking at a higher temperature"], answer: 0 },
    },
    {
        id: "starch-sauce",
        world: 5,
        title: "Thicken a sauce",
        story: "Starch granules sit in cold water like tiny sacks. When they are heated in water they swell and burst open a little, and the sauce gets thick. This is gelatinisation. Cornstarch gels between about 62 and 72 °C.",
        goal: "Heat the sauce until the cornstarch has fully gelatinised (72 °C or more) but keep it under 98 °C.",
        hint: "The scale shows where corn starch swells. Go past the end of that range.",
        learned: "Wheat gels at about 58 to 64 °C, corn 62 to 72, potato 56 to 66, rice 68 to 78, tapioca 52 to 64. Stir a slurry of starch and COLD water first, so the granules spread out and do not form lumps.",
        source: "BeMiller & Whistler, Starch: Chemistry and Technology; McGee. Ranges depend on sugar, acid and water.",
        inputs: [{ kind: "slider", key: "t", label: "Sauce temperature", min: 40, max: 100, step: 1, unit: "°C" }],
        start: { t: 40 },
        solution: { t: 85 },
        wrong: [{ t: 40 }, { t: 60 }, { t: 70 }, { t: 99 }, { t: 100 }],
        check: (v) => within(v.t, 72, 98),
        scene: (v) => ({
            kind: "scale",
            min: 40,
            max: 100,
            unit: "°C",
            bands: [
                { from: 40, to: 62, color: "#e2e8f0", label: "thin" },
                { from: 62, to: 72, color: "#fde68a", label: "corn swelling" },
                { from: 72, to: 98, color: "#f59e0b", label: "thick" },
                { from: 98, to: 100, color: "#7f1d1d", label: "" },
            ],
            markers: [{ at: v.t, label: "sauce" }],
        }),
        quiz: { q: "Why mix cornstarch with cold water before adding it to a hot sauce?", options: ["So the granules spread out and do not clump", "Cold water is thicker", "Starch only dissolves in cold water"], answer: 0 },
    },
    {
        id: "egg-custard",
        world: 5,
        title: "Silky custard",
        story: "A custard sauce thickens because egg proteins link up. Heat too gently and it stays thin. Heat too far and the proteins clump and the sauce curdles.",
        goal: "Stir the custard sauce to 80 °C up to 84 °C and stop.",
        hint: "Chefs take custard off the heat at about 82 °C.",
        learned: "Whole egg proteins start to set from about 62 °C, but diluted in milk the sauce thickens near 80 °C, and curdles at about 85 °C. Sugar and milk raise the temperatures.",
        source: "McGee, On Food and Cooking, on custards; crème anglaise is taken off at about 82-84 °C in classic cooking texts.",
        note: "Approximate: the exact temperatures depend on how much milk, sugar and yolk you use.",
        inputs: [{ kind: "slider", key: "t", label: "Custard temperature", min: 50, max: 100, step: 1, unit: "°C" }],
        start: { t: 50 },
        solution: { t: 82 },
        wrong: [{ t: 50 }, { t: 70 }, { t: 79 }, { t: 85 }, { t: 95 }],
        check: (v) => within(v.t, 80, 84),
        scene: (v) => ({
            kind: "scale",
            min: 50,
            max: 100,
            unit: "°C",
            bands: [
                { from: 50, to: S.CUSTARD.thickens, color: "#fef3c7", label: "thin" },
                { from: S.CUSTARD.thickens, to: S.CUSTARD.curdles, color: "#fbbf24", label: "silky" },
                { from: S.CUSTARD.curdles, to: 100, color: "#a8a29e", label: "curdled" },
            ],
            markers: [{ at: v.t, label: "custard" }],
        }),
        quiz: { q: "Your custard has curdled slightly. A quick fix is to...", options: ["Take it off the heat and whisk or blend it right away", "Turn up the heat", "Add more eggs"], answer: 0 },
    },

    // ---------------------------------------------------------------- world 6: kitchen maths
    {
        id: "math-bakers",
        world: 6,
        title: "Baker's percentages",
        story: "Bakers write a recipe as percentages of the flour weight, so flour is always 100 %. A dough of 100 % flour, 65 % water, 2 % salt and 1 % yeast has a total of 168 % of the flour weight.",
        goal: "You want 1000 g of dough in total. How many grams of flour is that? Type grams (to the nearest 2 g).",
        hint: "Total = flour × 1.68. So flour = 1000 / 1.68.",
        learned: "Flour = total / (sum of percentages / 100). Here that is 595 g flour, 387 g water, 12 g salt and 6 g yeast. Percentages are on the flour, not on the total.",
        source: "Standard baker's percentage method (King Arthur Baking; Suas, Advanced Bread and Pastry).",
        inputs: [{ kind: "number", key: "g", label: "Flour", unit: "g" }],
        start: { g: 0 },
        solution: { g: 595 },
        wrong: [{ g: 1000 }, { g: 600 }, { g: 320 }, { g: 650 }, { g: 1680 }],
        check: (v) => near(v.g, S.bakersWeights(S.BREAD_FORMULA, 1000)[0], 2),
        scene: () => ({ kind: "bars", bars: S.BREAD_FORMULA.map((f, i) => ({ label: f.name, value: f.pct, max: 100, color: ["#fbbf24", "#38bdf8", "#e2e8f0", "#a3e635"][i], text: `${f.pct} %` })) }),
        quiz: { q: "A dough has 500 g flour and 350 g water. What is its hydration?", options: ["50 %", "70 %", "85 %"], answer: 1 },
    },
    {
        id: "math-scale",
        world: 6,
        title: "Scale a recipe",
        story: "A recipe for 12 rolls uses 450 g of flour. You are baking for a party of 30 rolls. You also want the dough at 70 % hydration.",
        goal: "Work out the flour for 30 rolls and the water at 70 % hydration. Grams, nearest 2 g.",
        hint: "Flour = 450 × 30 / 12. Water = flour × 0.70.",
        learned: "Scaling is one multiplication: new amount = old × (new yield / old yield). Here the factor is 2.5. Hydration percent turns flour into water: water = flour × percent / 100.",
        source: "Standard recipe scaling and baker's percentage arithmetic.",
        inputs: [
            { kind: "number", key: "flour", label: "Flour", unit: "g" },
            { kind: "number", key: "water", label: "Water", unit: "g" },
        ],
        start: { flour: 0, water: 0 },
        solution: { flour: 1125, water: 788 },
        wrong: [{ flour: 1125, water: 1125 }, { flour: 450, water: 315 }, { flour: 1080, water: 756 }, { flour: 1125, water: 700 }, { flour: 788, water: 1125 }],
        check: (v) => near(v.flour, S.scaleAmount(450, 12, 30), 2) && near(v.water, (S.scaleAmount(450, 12, 30) * 70) / 100, 2),
        scene: () => ({
            kind: "bars",
            bars: [
                { label: "Recipe for 12 rolls: flour", value: 450, max: 450, color: "#fbbf24", text: "450 g" },
                { label: "You want 30 rolls", value: 30, max: 30, color: "#22c55e", text: "30 rolls" },
            ],
        }),
        quiz: { q: "A recipe for 4 uses 3 eggs. For 10 people you need how many eggs, before rounding?", options: ["6.5", "7.5", "9"], answer: 1 },
    },
    {
        id: "math-units",
        world: 6,
        title: "Cups and degrees",
        story: "A recipe from the US says: 1 cup of butter, bake at 375 °F. Your scale and oven speak grams and Celsius.",
        goal: "Convert both. Butter in grams (nearest 3 g) and the oven in °C (nearest 1 °C).",
        hint: "Butter: 1 US cup = 8 oz, and 1 oz = 28.35 g. Oven: °C = (°F − 32) × 5 / 9.",
        learned: "1 US cup of butter = 227 g. 375 °F = 190.6 °C, so most ovens are set to 190 or 191. Flour is lighter: 1 cup is about 120 g, so cups of different foods weigh differently.",
        source: "NIST SP 811 unit definitions; USDA FoodData Central (butter 227 g per cup); King Arthur ingredient weight chart (flour 120 g per cup).",
        facts: ["1 US cup = 236.6 mL = 16 tablespoons", "1 oz = 28.35 g, 1 lb = 453.6 g", "A US cup and a metric cup (250 mL) are not the same"],
        inputs: [
            { kind: "number", key: "butter", label: "1 cup of butter", unit: "g" },
            { kind: "number", key: "oven", label: "375 °F", unit: "°C" },
        ],
        start: { butter: 0, oven: 0 },
        solution: { butter: 227, oven: 191 },
        wrong: [{ butter: 236, oven: 191 }, { butter: 227, oven: 175 }, { butter: 120, oven: 191 }, { butter: 227, oven: 343 }, { butter: 113, oven: 191 }],
        check: (v) => near(v.butter, S.BUTTER_CUP_G, 3) && near(v.oven, S.fToC(375), 1),
        scene: () => ({ kind: "none" }),
        quiz: { q: "Why do bakers weigh flour instead of measuring cups?", options: ["A scooped cup can hold 120 to 150 g depending on packing", "Cups are always exact", "Flour changes weight in the oven"], answer: 0 },
    },
    {
        id: "math-sodium",
        world: 6,
        title: "Salt on the label",
        story: "A can of soup lists 800 mg of sodium per serving. Salt (sodium chloride) is only part sodium. The WHO says adults should eat under 5 g of salt a day.",
        goal: "How many grams of salt is 800 mg of sodium? Type grams (to the nearest 0.1 g).",
        hint: "Salt = sodium × 2.5 (more exactly 58.44 / 22.99 = 2.54). And do not forget mg to g.",
        learned: "1 g sodium = 2.54 g salt. So 800 mg sodium is about 2 g salt, which is 40 % of the daily WHO limit in one serving of soup.",
        source: "WHO guideline: sodium intake for adults and children (2012), under 2 g sodium or 5 g salt a day; molar masses NaCl 58.44, Na 22.99.",
        inputs: [{ kind: "number", key: "g", label: "Salt", unit: "g" }],
        start: { g: 0 },
        solution: { g: 2 },
        wrong: [{ g: 0.8 }, { g: 0.31 }, { g: 800 }, { g: 8 }, { g: 1.6 }],
        check: (v) => near(v.g, S.saltFromSodiumG(800), 0.1),
        scene: () => ({ kind: "bars", bars: [{ label: "Sodium in a serving", value: 0.8, max: 2, color: "#f59e0b", text: "800 mg" }, { label: "WHO daily limit for sodium", value: 2, max: 2, color: "#ef4444", text: "2000 mg" }] }),
        quiz: { q: "The WHO limit is 5 g of salt a day. About how much sodium is that?", options: ["0.5 g", "2 g", "5 g"], answer: 1 },
    },

    // ---------------------------------------------------------------- world 7: food safety
    {
        id: "safe-zone",
        world: 7,
        title: "The danger zone",
        story: "Bacteria multiply fastest between 4 °C and 60 °C (40 °F and 140 °F). That is the danger zone. Keep cold food under it and hot food above it.",
        goal: "Set the fridge to 4 °C or colder (but not freezing) and the buffet warmer to at least 60 °C.",
        hint: "Fridge: 0 to 4 °C. Hot holding: 60 °C or more (the UK uses 63 °C).",
        learned: "USDA: the danger zone is 40 °F to 140 °F (4.4 to 60 °C). Fridge at 40 °F (4 °C) or lower, freezer at 0 °F (−18 °C). The UK FSA suggests 5 °C or lower for fridges and 63 °C for hot holding. Many guides round the zone to 5 to 60 °C.",
        source: "USDA FSIS, Danger Zone (40 °F - 140 °F); UK Food Standards Agency, chilling and hot-holding guidance.",
        inputs: [
            { kind: "slider", key: "fridge", label: "Fridge", min: 0, max: 12, step: 0.5, unit: "°C" },
            { kind: "slider", key: "hot", label: "Hot buffet", min: 40, max: 90, step: 1, unit: "°C" },
        ],
        start: { fridge: 10, hot: 50 },
        solution: { fridge: 4, hot: 65 },
        wrong: [{ fridge: 10, hot: 65 }, { fridge: 4, hot: 50 }, { fridge: 5, hot: 65 }, { fridge: 4, hot: 59 }, { fridge: 8, hot: 80 }],
        check: (v) => !S.inDangerZone(v.fridge) && !S.inDangerZone(v.hot),
        scene: (v) => ({
            kind: "scale",
            min: 0,
            max: 100,
            unit: "°C",
            bands: [
                { from: 0, to: S.DANGER_LOW_C, color: "#38bdf8", label: "cold, safe" },
                { from: S.DANGER_LOW_C, to: S.DANGER_HIGH_C, color: "#ef4444", label: "DANGER ZONE" },
                { from: S.DANGER_HIGH_C, to: 100, color: "#f97316", label: "hot, safe" },
            ],
            markers: [
                { at: v.fridge, label: "fridge" },
                { at: v.hot, label: "buffet" },
            ],
        }),
        quiz: { q: "What is the danger zone, in °F?", options: ["32 °F to 100 °F", "40 °F to 140 °F", "100 °F to 212 °F"], answer: 1 },
    },
    {
        id: "safe-temps",
        world: 7,
        title: "Safe inside",
        story: "Colour is a poor guide. Use a thermometer in the thickest part. Match each food to its minimum safe internal temperature.",
        goal: "Pick the right temperature for each food.",
        hint: "Whole cuts of beef and pork: 63 °C. Ground meat: 71 °C. Poultry and leftovers: 74 °C.",
        learned: "USDA minimums: whole beef, pork, lamb and fish 145 °F (63 °C) plus a 3 minute rest. Ground meat and egg dishes 160 °F (71 °C). Poultry and reheated leftovers 165 °F (74 °C). UK advice is 70 °C for 2 minutes, which is equivalent.",
        source: "USDA FSIS Safe Minimum Internal Temperature Chart; UK FSA and NHS cooking guidance.",
        inputs: [
            { kind: "choice", key: "a", label: "Chicken breast", options: ["52 °C (125 °F)", "63 °C (145 °F)", "71 °C (160 °F)", "74 °C (165 °F)"] },
            { kind: "choice", key: "b", label: "Beef burger", options: ["52 °C (125 °F)", "63 °C (145 °F)", "71 °C (160 °F)", "74 °C (165 °F)"] },
            { kind: "choice", key: "c", label: "Beef steak (whole cut)", options: ["52 °C (125 °F)", "63 °C (145 °F)", "71 °C (160 °F)", "74 °C (165 °F)"] },
            { kind: "choice", key: "d", label: "Leftover soup, reheated", options: ["52 °C (125 °F)", "63 °C (145 °F)", "71 °C (160 °F)", "74 °C (165 °F)"] },
        ],
        start: { a: 0, b: 0, c: 0, d: 0 },
        solution: { a: 3, b: 2, c: 1, d: 3 },
        wrong: [{ a: 2, b: 2, c: 1, d: 3 }, { a: 3, b: 1, c: 1, d: 3 }, { a: 3, b: 2, c: 2, d: 3 }, { a: 3, b: 2, c: 1, d: 2 }, { a: 3, b: 3, c: 3, d: 3 }, { a: 1, b: 1, c: 1, d: 1 }],
        check: (v) => {
            const pick = (food: string) => S.SAFE_TEMPS.find((t) => t.food.startsWith(food))!.c;
            const opts = [52, 63, 71, 74];
            return opts[v.a] === pick("Chicken") && opts[v.b] === pick("Ground beef") && opts[v.c] === pick("Beef steak") && opts[v.d] === pick("Leftovers");
        },
        scene: () => ({ kind: "none" }),
        quiz: { q: "You cannot tell if a burger is safe by looking at the colour because...", options: ["Brown meat can still be undercooked, and pink meat can be safe", "Burgers are always pink inside", "Colour depends on the pan"], answer: 0 },
    },
    {
        id: "safe-time",
        world: 7,
        title: "How long out?",
        story: "Dinner is over and the leftovers are still on the table. The clock is running, because bacteria grow in the danger zone.",
        goal: "How many hours can perishable food sit out at room temperature? And how many on a hot day above 32 °C (90 °F)?",
        hint: "The USDA rule is 2 hours. Hotter air gives half the time.",
        learned: "The two-hour rule: refrigerate within 2 hours, or within 1 hour if it is hotter than 90 °F (32 °C). Cool big pots in smaller shallow containers so the middle chills quickly. Throw it away after the limit.",
        source: "USDA FSIS, Leftovers and Food Safety.",
        inputs: [
            { kind: "number", key: "room", label: "Room temperature", unit: "hours" },
            { kind: "number", key: "hot", label: "Above 32 °C", unit: "hours" },
        ],
        start: { room: 0, hot: 0 },
        solution: { room: 2, hot: 1 },
        wrong: [{ room: 4, hot: 1 }, { room: 2, hot: 2 }, { room: 1, hot: 2 }, { room: 2, hot: 4 }, { room: 6, hot: 3 }],
        check: (v) => near(v.room, S.ROOM_LIMIT_H, 0.01) && near(v.hot, S.HOT_DAY_LIMIT_H, 0.01),
        scene: () => ({ kind: "none" }),
        quiz: { q: "A big pot of chilli is hot from the stove. The best way to chill it is to...", options: ["Split it into shallow containers and refrigerate soon", "Leave the whole pot on the counter overnight", "Put the hot pot straight in the middle of a full freezer"], answer: 0 },
    },
    {
        id: "safe-clean",
        world: 7,
        title: "Keep it clean",
        story: "Raw chicken can carry germs such as Salmonella and Campylobacter. Cross-contamination is when they travel to food that will not be cooked.",
        goal: "Make the four safe choices.",
        hint: "Raw meat goes low. Soap and hot water kill the problem. Washing chicken splashes germs around.",
        learned: "Keep raw meat on the bottom shelf in a covered dish, so juices cannot drip. Wash boards and hands in hot soapy water (20 seconds for hands). Do not rinse raw poultry. Throw away leftover raw marinade, or boil it first.",
        source: "USDA FSIS, Cross-contamination; UK FSA, Do not wash raw chicken; CDC handwashing guidance (20 seconds).",
        inputs: [
            { kind: "choice", key: "a", label: "Raw chicken goes on the...", options: ["Top shelf", "Fridge door", "Bottom shelf, covered"] },
            { kind: "choice", key: "b", label: "After cutting raw chicken, the board needs...", options: ["Hot soapy water", "A wipe with a dry cloth", "A rinse in cold water"] },
            { kind: "choice", key: "c", label: "Before cooking the chicken you should...", options: ["Rinse it in the sink", "Not rinse it"] },
            { kind: "choice", key: "d", label: "The marinade left from raw chicken...", options: ["Goes on the cooked meat", "Stays on the counter for later", "Is thrown away, or boiled first"] },
        ],
        start: { a: 0, b: 0, c: 0, d: 0 },
        solution: { a: 2, b: 0, c: 1, d: 2 },
        wrong: [{ a: 0, b: 0, c: 1, d: 2 }, { a: 2, b: 1, c: 1, d: 2 }, { a: 2, b: 0, c: 0, d: 2 }, { a: 2, b: 0, c: 1, d: 0 }, { a: 1, b: 2, c: 0, d: 1 }],
        check: (v) => v.a === 2 && v.b === 0 && v.c === 1 && v.d === 2,
        scene: (v) => ({ kind: "fridge", shelf: v.a }),
        quiz: { q: "Why is it better NOT to rinse raw chicken?", options: ["Splashes spread germs around the kitchen, and cooking kills them anyway", "It washes away the flavour", "It makes the skin crisp"], answer: 0 },
    },
];
