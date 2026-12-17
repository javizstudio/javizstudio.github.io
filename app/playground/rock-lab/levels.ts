// All Rock Lab levels, the rules that decide when a level is solved, and the star rating.
import { layerAt, type LayerId } from "./earth";
import { applyProcess, shortestPath, type ProcessId, type RockId } from "./rockcycle";
import { MOHS, mineralById, softestScratcher } from "./minerals";
import { boundaryFeatures, volcanoFor, type Amount, type Feature, type Motion, type PlateKind, type VolcanoType } from "./tectonics";
import { dist, gapAtDistance, locate, type Station } from "./quake";

export interface World {
    title: string;
    icon: string;
    blurb: string;
}

export const WORLDS: World[] = [
    { title: "Inside the Earth", icon: "🌍", blurb: "Dig down through the four layers." },
    { title: "The Rock Cycle", icon: "♻️", blurb: "Drag a rock through melting, cooling and squeezing." },
    { title: "Mineral Detective", icon: "💎", blurb: "Scratch, streak and look. Who is the mystery mineral?" },
    { title: "Moving Plates", icon: "🧩", blurb: "Push plates around and see what grows." },
    { title: "Volcanoes", icon: "🌋", blurb: "Thick or runny magma? It decides the shape." },
    { title: "Earthquakes", icon: "📈", blurb: "Waves, stations and a logarithmic scale." },
    { title: "Fossils and Time", icon: "🦴", blurb: "Read layers and count half-lives." },
    { title: "Wearing Away", icon: "🏞️", blurb: "Rivers, glaciers and wind shape the land." },
    { title: "Pangaea", icon: "🗺️", blurb: "Slide time and watch the continents move." },
];

export type ChoiceScene = "earth" | "magnitude" | "waves" | "strata" | "valley-v" | "valley-u" | "dunes";
export type NumericScene = "waves" | "drift" | "decay" | "age" | "canyon";

export interface Base {
    id: string;
    world: number;
    title: string;
    story: string;
    goal: string;
    hint: string;
    learned: string;
}

export interface Option {
    id: string;
    label: string;
}

export interface Item {
    id: string;
    label: string;
    color: string;
}

export type Level = Base &
    (
        | { kind: "depth"; target: LayerId }
        | { kind: "choice"; scene: ChoiceScene; options: Option[]; answer: string }
        | { kind: "rock"; from: RockId; to: RockId; best: number }
        | { kind: "order"; items: Item[]; answer: string[]; top: string; bottom: string }
        | { kind: "scratch"; mystery: string }
        | { kind: "identify"; mystery: string; candidates: string[]; looks: string }
        | { kind: "boundary"; feature: Feature; a: PlateKind; b: PlateKind }
        | { kind: "volcano"; make: VolcanoType; silica: number; amount: Amount }
        | { kind: "quake"; stations: Station[]; epicentre: { x: number; y: number }; tol: number }
        | { kind: "numeric"; scene: NumericScene; min: number; max: number; step: number; unit: string; answer: number; tol: number; start: number; param: number }
        | { kind: "timeline"; lo: number; hi: number; start: number }
    );

export interface State {
    depth?: number;
    pick?: string | null;
    rock?: RockId;
    steps?: ProcessId[];
    order?: string[];
    tool?: string | null;
    guess?: string | null;
    motion?: Motion;
    a?: PlateKind;
    b?: PlateKind;
    silica?: number;
    amount?: Amount;
    x?: number;
    y?: number;
    value?: number;
    ma?: number;
}

const WORLD = { earth: 0, rocks: 1, minerals: 2, plates: 3, volcano: 4, quake: 5, time: 6, erosion: 7, pangaea: 8 };

/** Builds the three stations of a quake level from the true epicentre */
function stationsFor(epi: { x: number; y: number }, spots: { name: string; x: number; y: number }[]): Station[] {
    return spots.map((s) => ({ ...s, gap: Math.round(gapAtDistance(dist(epi, s)) * 10) / 10 }));
}

const E1 = { x: 220, y: 140 };
const E2 = { x: 130, y: 120 };

export const LEVELS: Level[] = [
    // ---------- Inside the Earth ----------
    {
        id: "earth-mantle", world: WORLD.earth, kind: "depth", target: "mantle",
        title: "Dig to the mantle", story: "You start on the surface. The ground you stand on is the crust, a thin skin of rock.",
        goal: "Slide the drill down until you are inside the mantle.",
        hint: "The crust is only about 35 km thick. Go deeper than that.",
        learned: "The mantle runs from about 35 km to 2,900 km down. It is hot rock that flows very slowly, like thick toffee over millions of years.",
    },
    {
        id: "earth-outer", world: WORLD.earth, kind: "depth", target: "outer-core",
        title: "Reach the liquid metal", story: "Far below the mantle, the metal is so hot that it is a liquid.",
        goal: "Drill into the outer core.",
        hint: "It starts about 2,900 km down.",
        learned: "The outer core is liquid iron and nickel, 2,900 to 5,150 km down. Its swirling makes Earth's magnetic field, which turns a compass needle.",
    },
    {
        id: "earth-inner", world: WORLD.earth, kind: "depth", target: "inner-core",
        title: "The solid heart", story: "At the very centre it is hotter still, about 5,400 °C. Yet the metal is solid again.",
        goal: "Drill all the way into the inner core.",
        hint: "It starts about 5,150 km down. The centre is at 6,371 km.",
        learned: "The inner core is solid because the pressure is so huge that the metal cannot melt, even at about 5,400 °C.",
    },
    {
        id: "earth-thin", world: WORLD.earth, kind: "choice", scene: "earth",
        title: "Thin as an apple skin", story: "If Earth were an apple, one layer would be as thin as the peel.",
        goal: "Which layer is the thinnest?",
        hint: "It is the one we live on. It is between 5 km and 70 km thick.",
        options: [{ id: "crust", label: "Crust" }, { id: "mantle", label: "Mantle" }, { id: "outer-core", label: "Outer core" }],
        answer: "crust",
        learned: "The crust is only 5 to 70 km thick (about 7 km under oceans). The mantle is about 2,865 km thick and the outer core about 2,250 km.",
    },

    // ---------- The Rock Cycle ----------
    {
        id: "rock-basalt", world: WORLD.rocks, kind: "rock", from: "magma", to: "basalt", best: 1,
        title: "Lava meets the sea", story: "Lava pours out of a volcano and reaches cold air and water.",
        goal: "Turn the magma into basalt.",
        hint: "Basalt has tiny crystals. Tiny crystals mean fast cooling.",
        learned: "Fast cooling at the surface makes fine-grained igneous rock such as basalt. Most ocean floor is basalt.",
    },
    {
        id: "rock-marble", world: WORLD.rocks, kind: "rock", from: "limestone", to: "marble", best: 1,
        title: "A statue in the making", story: "A layer of limestone gets pushed deep down, close to hot magma.",
        goal: "Turn limestone into marble.",
        hint: "Marble is baked and squeezed. It does not melt.",
        learned: "Heat and pressure change rock without melting it. That is metamorphism. Limestone becomes marble, shale becomes slate.",
    },
    {
        id: "rock-sandstone", world: WORLD.rocks, kind: "rock", from: "granite", to: "sandstone", best: 2,
        title: "From granite to sandstone", story: "A granite mountain stands in the rain for a very long time.",
        goal: "Turn granite into sandstone. Two steps.",
        hint: "First break the granite into grains. Then glue the grains together.",
        learned: "Weathering breaks rock into sand. Burial then presses and cements the grains into sandstone, a sedimentary rock.",
    },
    {
        id: "rock-gneiss", world: WORLD.rocks, kind: "rock", from: "basalt", to: "gneiss", best: 3,
        title: "Round the whole cycle", story: "An old lava flow sinks deep into the crust.",
        goal: "Turn basalt into gneiss. Three steps.",
        hint: "Gneiss is a squeezed granite. How do you get granite from basalt?",
        learned: "Melt basalt, cool it slowly into granite, then squeeze it into gneiss. Rock never stops changing, but it takes millions of years.",
    },

    // ---------- Mineral Detective ----------
    {
        id: "min-order", world: WORLD.minerals, kind: "order",
        title: "The Mohs scale", story: "In 1812 Friedrich Mohs ranked ten minerals by what scratches what.",
        goal: "Put the ten minerals in order, softest on top and hardest at the bottom.",
        hint: "Talc is so soft you can scratch it with a fingernail. Diamond scratches everything.",
        top: "Softest", bottom: "Hardest",
        items: [
            { id: "quartz", label: "Quartz", color: "#e9d5ff" }, { id: "talc", label: "Talc", color: "#d9f99d" }, { id: "diamond", label: "Diamond", color: "#bae6fd" },
            { id: "calcite", label: "Calcite", color: "#fde68a" }, { id: "topaz", label: "Topaz", color: "#fbbf24" }, { id: "gypsum", label: "Gypsum", color: "#f5f5f4" },
            { id: "apatite", label: "Apatite", color: "#38bdf8" }, { id: "corundum", label: "Corundum", color: "#f43f5e" }, { id: "fluorite", label: "Fluorite", color: "#a78bfa" },
            { id: "orthoclase", label: "Orthoclase", color: "#fdba74" },
        ],
        answer: MOHS.map((m) => m.id),
        learned: "Talc 1, gypsum 2, calcite 3, fluorite 4, apatite 5, orthoclase 6, quartz 7, topaz 8, corundum 9, diamond 10. The steps are not equal: diamond is far harder than corundum.",
    },
    {
        id: "min-scratch", world: WORLD.minerals, kind: "scratch", mystery: "fluorite",
        title: "The scratch test", story: "A purple crystal sits on your bench. You do not know its hardness yet.",
        goal: "Find the softest reference mineral that scratches the purple crystal.",
        hint: "Try a tool. If it leaves no scratch, try a harder one. If it scratches, try a softer one.",
        learned: "A harder mineral scratches a softer one. Equal minerals do not scratch each other. The crystal is fluorite, hardness 4, so apatite (5) is the softest of the ten that scratches it.",
    },
    {
        id: "min-fools-gold", world: WORLD.minerals, kind: "identify", mystery: "pyrite", candidates: ["gold", "pyrite", "galena"],
        looks: "A shiny, brassy yellow cube.",
        title: "Fool's gold?", story: "A friend finds a shiny yellow cube in a stream and says it is gold.",
        goal: "Run the tests, then pick the mineral.",
        hint: "Real gold is soft, with a yellow streak. Try the steel file and the streak plate.",
        learned: "Pyrite is hardness 6.5 and leaves a greenish-black streak. Gold is soft (2.5 to 3) and its streak is yellow. Streak is a better clue than colour.",
    },
    {
        id: "min-calcite", world: WORLD.minerals, kind: "identify", mystery: "calcite", candidates: ["gypsum", "calcite", "fluorite", "quartz"],
        looks: "A pale, glassy crystal with a white streak.",
        title: "Four white streaks", story: "Four pale crystals all leave a white streak. Only hardness can tell them apart.",
        goal: "Use the scratch tools to find which one this is.",
        hint: "A fingernail scratches gypsum. A copper coin scratches calcite but not fluorite or quartz.",
        learned: "When streak and lustre match, hardness decides. Calcite is 3: a coin scratches it, a fingernail does not. It also fizzes in vinegar.",
    },

    // ---------- Moving Plates ----------
    {
        id: "plate-ridge", world: WORLD.plates, kind: "boundary", feature: "ridge", a: "ocean", b: "ocean",
        title: "New sea floor", story: "Two ocean plates sit side by side. Hot rock can rise between them.",
        goal: "Make a mid-ocean ridge.",
        hint: "Which way must the plates move so that a gap opens between them?",
        learned: "Where plates pull apart, magma rises and cools into new crust. The Mid-Atlantic Ridge adds about 2.5 cm of sea floor a year.",
    },
    {
        id: "plate-andes", world: WORLD.plates, kind: "boundary", feature: "volcanic-arc", a: "ocean", b: "ocean",
        title: "A volcano coast", story: "A heavy ocean plate meets a lighter continent. One must dive under the other.",
        goal: "Make a trench and a chain of volcanoes on the coast. Set one plate to continent.",
        hint: "Make the right plate a continent, then push the plates together.",
        learned: "The dense ocean plate sinks under the continent. It melts, and the magma rises to build volcanoes, like the Andes. The trench is where it dives.",
    },
    {
        id: "plate-himalaya", world: WORLD.plates, kind: "boundary", feature: "fold-mountains", a: "ocean", b: "ocean",
        title: "The tallest mountains", story: "India is a continent that has been drifting into Asia, another continent.",
        goal: "Make folded mountains with no trench. Both plates must be continents.",
        hint: "Neither continent is heavy enough to sink. Where does the rock go?",
        learned: "Two continents are both too light to sink, so the crust crumples upward. India and Asia made the Himalayas, and they are still rising a few mm a year.",
    },
    {
        id: "plate-fault", world: WORLD.plates, kind: "boundary", feature: "transform-fault", a: "continent", b: "continent",
        title: "Sliding past", story: "Two plates rub against each other. They stick, then jump.",
        goal: "Make a transform fault, like the San Andreas Fault.",
        hint: "The plates neither open a gap nor crash. They move side by side.",
        learned: "At a transform boundary plates slide past each other. No crust is made or destroyed, but the sudden jumps are earthquakes.",
    },
    {
        id: "plate-drift", world: WORLD.plates, kind: "numeric", scene: "drift", param: 3, min: 0, max: 1000, step: 10, unit: "km", answer: 300, tol: 10, start: 0,
        title: "Plates in slow motion", story: "A plate moves 3 cm every year. That is about as fast as your fingernails grow.",
        goal: "How far does it travel in 10 million years?",
        hint: "3 cm times 10,000,000 years is 30,000,000 cm. A kilometre is 100,000 cm.",
        learned: "3 cm a year is 300 km in 10 million years, about the distance from Paris to Amsterdam. Slow, but Earth is 4.5 billion years old.",
    },

    // ---------- Volcanoes ----------
    {
        id: "volc-shield", world: WORLD.volcano, kind: "volcano", make: "shield", silica: 66, amount: "large",
        title: "Runny lava", story: "Hawaii's volcanoes are made of lava so runny that it flows for kilometres.",
        goal: "Build a shield volcano.",
        hint: "Low silica makes thin, runny magma. Large amounts spread out wide.",
        learned: "Basaltic magma has about 50% silica. It is runny, so it spreads into a wide, gentle shield. Mauna Loa is the biggest volcano on Earth.",
    },
    {
        id: "volc-strato", world: WORLD.volcano, kind: "volcano", make: "stratovolcano", silica: 48, amount: "large",
        title: "Thick magma", story: "Mount Fuji is steep and tall. Its magma is as stiff as toothpaste.",
        goal: "Build a stratovolcano.",
        hint: "More silica means thicker magma. Thick magma piles up and traps gas.",
        learned: "Andesite magma has about 57 to 63% silica. It is thick and gassy, so eruptions can be explosive and the cone grows in layers of lava and ash.",
    },
    {
        id: "volc-cinder", world: WORLD.volcano, kind: "volcano", make: "cinder-cone", silica: 52, amount: "large",
        title: "A volcano in a cornfield", story: "In 1943 a farmer in Mexico saw smoke rise from the ground. A new volcano grew.",
        goal: "Build a small cinder cone.",
        hint: "Cinder cones come from a small amount of gassy magma, in one short burst.",
        learned: "A cinder cone is built from frothy lava that shatters into cinders. Paricutin grew to about 400 m in nine years, then stopped for good.",
    },

    // ---------- Earthquakes ----------
    {
        id: "quake-one", world: WORLD.quake, kind: "quake", epicentre: E1, tol: 12,
        stations: stationsFor(E1, [{ name: "A", x: 70, y: 60 }, { name: "B", x: 330, y: 70 }, { name: "C", x: 180, y: 250 }]),
        title: "Where was the quake?", story: "Three stations felt a quake. Each one knows only how far away it was.",
        goal: "Tap each station to draw its circle. Drag the red pin to where the three circles meet.",
        hint: "The quake is on every circle at the same time.",
        learned: "One station gives a circle, two give two points, three give one point. Real scientists call this triangulation (or trilateration).",
    },
    {
        id: "quake-two", world: WORLD.quake, kind: "quake", epicentre: E2, tol: 12,
        stations: stationsFor(E2, [{ name: "A", x: 40, y: 220 }, { name: "B", x: 210, y: 40 }, { name: "C", x: 360, y: 230 }]),
        title: "A second quake", story: "Another day, another quake. The stations are in new places.",
        goal: "Find the epicentre again.",
        hint: "Smaller gap, closer station. The closest station has the smallest circle.",
        learned: "The gap between P and S arrival grows with distance, so the same recipe works anywhere. The epicentre is the spot on the surface above the quake.",
    },
    {
        id: "quake-gap", world: WORLD.quake, kind: "numeric", scene: "waves", param: 25, min: 0, max: 600, step: 5, unit: "km", answer: 210, tol: 10, start: 0,
        title: "Count the seconds", story: "P waves run at about 6 km/s. S waves are slower, about 3.5 km/s.",
        goal: "The S wave arrives 25 seconds after the P wave. How far away is the quake?",
        hint: "Each second of gap means about 8.4 km. Multiply by 25.",
        learned: "Distance is about 8.4 km times the S minus P gap. The gap is a ruler: the P wave is the fast runner and the S wave arrives later.",
    },
    {
        id: "quake-energy", world: WORLD.quake, kind: "choice", scene: "magnitude",
        title: "A logarithmic scale", story: "Magnitude 5 is a moderate quake. Magnitude 7 can destroy buildings.",
        goal: "How much more energy does a magnitude 7 quake release than a magnitude 5?",
        hint: "Each whole step is about 32 times more energy. There are two steps.",
        options: [{ id: "x2", label: "About 2 times" }, { id: "x64", label: "About 64 times" }, { id: "x1000", label: "About 1,000 times" }],
        answer: "x1000",
        learned: "Each step on the scale is about 32 times the energy (10 to the power 1.5) and 10 times the shaking size. Two steps is 32 x 32, about 1,000.",
    },
    {
        id: "quake-shadow", world: WORLD.quake, kind: "choice", scene: "waves",
        title: "The S wave shadow", story: "Seismographs on the far side of the planet record P waves from a big quake, but no S waves.",
        goal: "Why do S waves not arrive?",
        hint: "S waves shake the rock sideways. A liquid cannot be sheared, so it cannot carry them.",
        options: [{ id: "slow", label: "They are too slow to get there" }, { id: "liquid", label: "They cannot pass through the liquid outer core" }, { id: "hot", label: "The mantle is too hot" }],
        answer: "liquid",
        learned: "S waves cannot cross liquid. This shadow told scientists in the early 1900s that Earth has a liquid outer core.",
    },

    // ---------- Fossils and Time ----------
    {
        id: "time-strata", world: WORLD.time, kind: "order",
        title: "Oldest at the bottom", story: "A cliff shows four layers. Nobody has folded or flipped them.",
        goal: "Put the layers in order, oldest on top of the list and youngest at the bottom.",
        hint: "Superposition: new layers settle on top of old ones, so the bottom is oldest.",
        top: "Oldest", bottom: "Youngest",
        items: [
            { id: "ammonite", label: "Ammonite shells", color: "#a8a29e" }, { id: "mammoth", label: "Mammoth bones", color: "#fcd34d" },
            { id: "fern", label: "Fern forest and coal", color: "#15803d" }, { id: "trilobite", label: "Trilobites", color: "#78716c" },
        ],
        answer: ["trilobite", "fern", "ammonite", "mammoth"],
        learned: "Trilobites lived about 520 to 250 million years ago, coal ferns about 300, ammonites mostly 240 to 66, mammoths a few hundred thousand to 4,000 years ago. The layer order matches.",
    },
    {
        id: "time-index", world: WORLD.time, kind: "choice", scene: "strata",
        title: "The best clock fossil", story: "A geologist wants to match rock layers on two continents using one fossil.",
        goal: "Which fossil makes the best index fossil?",
        hint: "It must be easy to find in many places, and it must have lived for a short time.",
        options: [
            { id: "long", label: "A rare animal that lived 300 million years in one valley" },
            { id: "index", label: "A common animal found worldwide that lived only a few million years" },
            { id: "rare", label: "A single perfect skeleton in a museum" },
        ],
        answer: "index",
        learned: "An index fossil is widespread, easy to spot and short-lived. Any rock layer that holds it must be from that short slice of time.",
    },
    {
        id: "time-decay", world: WORLD.time, kind: "numeric", scene: "decay", param: 3, min: 0, max: 100, step: 0.5, unit: "%", answer: 12.5, tol: 0.5, start: 100,
        title: "Half-lives", story: "Carbon-14 has a half-life of 5,730 years. Half of it decays in that time, then half of what is left, and so on.",
        goal: "How many percent of the carbon-14 is left after three half-lives?",
        hint: "100, then 50, then 25, then one more halving.",
        learned: "After n half-lives, the fraction left is one half to the power n. Three half-lives leave 1/8, which is 12.5%.",
    },
    {
        id: "time-age", world: WORLD.time, kind: "numeric", scene: "age", param: 25, min: 0, max: 30000, step: 60, unit: "years", answer: 11460, tol: 60, start: 0,
        title: "How old is the bone?", story: "A bone has only 25% of its carbon-14 left. Carbon-14 has a half-life of 5,730 years.",
        goal: "How old is the bone?",
        hint: "25% is two halvings: 100 to 50 to 25.",
        learned: "Two half-lives is 2 x 5,730 = 11,460 years. Carbon-14 only works up to about 50,000 years. For older rocks, geologists use uranium or potassium.",
    },

    // ---------- Wearing Away ----------
    {
        id: "ero-river", world: WORLD.erosion, kind: "choice", scene: "valley-v",
        title: "A V-shaped valley", story: "A hiker finds a valley shaped like the letter V, with a fast stream at the bottom.",
        goal: "What carved it?",
        hint: "Running water cuts straight down, so the valley is narrow with steep sides.",
        options: [{ id: "river", label: "A river" }, { id: "glacier", label: "A glacier" }, { id: "wind", label: "Wind" }],
        answer: "river",
        learned: "Rivers cut down into rock and carry grains away. Fast water carries big stones, slow water drops them. That is how deltas form.",
    },
    {
        id: "ero-glacier", world: WORLD.erosion, kind: "choice", scene: "valley-u",
        title: "A U-shaped valley", story: "Another valley has a flat floor and tall, steep walls, shaped like a U.",
        goal: "What carved it?",
        hint: "Think of a huge, slow river made of ice that scrapes the sides too.",
        options: [{ id: "river", label: "A river" }, { id: "glacier", label: "A glacier" }, { id: "wind", label: "Wind" }],
        answer: "glacier",
        learned: "Glaciers grind rock into a wide U. They also drop piles of rubble called moraines when they melt.",
    },
    {
        id: "ero-wind", world: WORLD.erosion, kind: "choice", scene: "dunes",
        title: "Sand in the desert", story: "In a dry desert, sand grains bounce along the ground. Rock at foot level is polished and thin, like a mushroom.",
        goal: "What shaped the dunes and the mushroom rocks?",
        hint: "There is almost no water. What moves the sand?",
        options: [{ id: "river", label: "A river" }, { id: "glacier", label: "A glacier" }, { id: "wind", label: "Wind" }],
        answer: "wind",
        learned: "Wind blows sand grains. They hop along near the ground and sandblast the rock, and they pile up into dunes.",
    },
    {
        id: "ero-canyon", world: WORLD.erosion, kind: "numeric", scene: "canyon", param: 6, min: 0, max: 4000, step: 50, unit: "m", answer: 1800, tol: 100, start: 0,
        title: "How deep is the canyon?", story: "A river wears its bed down by about 0.3 mm each year. That is the thickness of a sheet of card.",
        goal: "How deep does it cut in 6 million years?",
        hint: "0.3 mm times 6,000,000 is 1,800,000 mm. A metre is 1,000 mm.",
        learned: "0.3 mm a year gives 1,800 m in 6 million years. The Grand Canyon is about 1.8 km deep at its deepest, and took roughly that long.",
    },

    // ---------- Pangaea ----------
    {
        id: "pan-one", world: WORLD.pangaea, kind: "timeline", lo: 210, hi: 300, start: 0,
        title: "One big land", story: "Long ago, almost all land was joined in one supercontinent called Pangaea.",
        goal: "Slide time back to when the continents were joined together.",
        hint: "Pangaea was joined about 300 million years ago, and began to split about 200 million years ago.",
        learned: "Pangaea was joined from about 300 to 200 million years ago. Fossils of the same animals on both sides of the Atlantic gave Alfred Wegener clues in 1912.",
    },
    {
        id: "pan-india", world: WORLD.pangaea, kind: "timeline", lo: 55, hi: 90, start: 0,
        title: "India on the move", story: "India broke away from Africa's side and raced north at up to 15 cm a year.",
        goal: "Find a time when India is still crossing the ocean toward Asia.",
        hint: "India hit Asia about 50 million years ago. Go a bit further back.",
        learned: "India raced north between about 100 and 50 million years ago. Then it crashed into Asia and the Himalayas began to rise. The map here is a simple cartoon.",
    },
];

// ---------- rules ----------
export function startState(l: Level): State {
    switch (l.kind) {
        case "depth":
            return { depth: 0 };
        case "choice":
            return { pick: null };
        case "rock":
            return { rock: l.from, steps: [] };
        case "order":
            return { order: l.items.map((i) => i.id) };
        case "scratch":
            return { tool: null };
        case "identify":
            return { guess: null };
        case "boundary":
            return { motion: "still", a: l.a, b: l.b };
        case "volcano":
            return { silica: l.silica, amount: l.amount };
        case "quake":
            return { x: 200, y: 150 };
        case "numeric":
            return { value: l.start };
        case "timeline":
            return { ma: l.start };
    }
}

export function solved(l: Level, s: State): boolean {
    switch (l.kind) {
        case "depth":
            return layerAt(s.depth ?? 0).id === l.target;
        case "choice":
            return s.pick === l.answer;
        case "rock":
            return s.rock === l.to;
        case "order":
            return JSON.stringify(s.order) === JSON.stringify(l.answer);
        case "scratch":
            return !!s.tool && s.tool === softestScratcher(mineralById(l.mystery))?.id;
        case "identify":
            return s.guess === l.mystery;
        case "boundary":
            return boundaryFeatures(s.motion ?? "still", s.a ?? l.a, s.b ?? l.b).includes(l.feature);
        case "volcano":
            return volcanoFor(s.silica ?? l.silica, s.amount ?? l.amount) === l.make;
        case "quake": {
            const p = locate(l.stations);
            return !!p && s.x !== undefined && s.y !== undefined && dist(p, { x: s.x, y: s.y }) <= l.tol;
        }
        case "numeric":
            return s.value !== undefined && Math.abs(s.value - l.answer) <= l.tol;
        case "timeline":
            return s.ma !== undefined && s.ma >= l.lo && s.ma <= l.hi;
    }
}

/** A state that solves the level (used by the tests and by nothing the player sees) */
export function solutionState(l: Level): State {
    switch (l.kind) {
        case "depth":
            return { depth: { mantle: 1000, "outer-core": 4000, "inner-core": 6000, crust: 10 }[l.target] };
        case "choice":
            return { pick: l.answer };
        case "rock": {
            let rock: RockId = l.from;
            const steps = shortestPath(l.from, l.to) ?? [];
            for (const p of steps) rock = applyProcess(rock, p) ?? rock;
            return { rock, steps };
        }
        case "order":
            return { order: l.answer };
        case "scratch":
            return { tool: softestScratcher(mineralById(l.mystery))?.id ?? null };
        case "identify":
            return { guess: l.mystery };
        case "boundary": {
            const motions: Motion[] = ["apart", "together", "slide"];
            const kinds: PlateKind[] = ["ocean", "continent"];
            for (const motion of motions) for (const a of kinds) for (const b of kinds) if (boundaryFeatures(motion, a, b).includes(l.feature)) return { motion, a, b };
            return {};
        }
        case "volcano": {
            for (const silica of [45, 55, 70]) for (const amount of ["small", "large"] as Amount[]) if (volcanoFor(silica, amount) === l.make) return { silica, amount };
            return {};
        }
        case "quake": {
            const p = locate(l.stations);
            return { x: p?.x, y: p?.y };
        }
        case "numeric":
            return { value: l.answer };
        case "timeline":
            return { ma: (l.lo + l.hi) / 2 };
    }
}

/** Stars: 3 for a clean run, 2 for a couple of slips, 1 otherwise */
export function stars(l: Level, wrong: number, steps = 0): 1 | 2 | 3 {
    const slips = l.kind === "rock" ? Math.max(0, steps - l.best) : wrong;
    return slips === 0 ? 3 : slips <= 2 ? 2 : 1;
}
