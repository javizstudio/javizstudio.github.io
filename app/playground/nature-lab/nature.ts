// Nature Lab: the rules, the two small models (plants and populations) and every level.
// Pure TypeScript with no React, so it can be tested with `npx tsx`.
import { BUTTERFLY, CHICKEN, EATS, FROG, GROUPS, HUMAN, LEAF, PLANT, PLANT_NEEDS, SPECIES, WORLD_INFO, type Item } from "./data";

export const WORLDS = WORLD_INFO;

// =====================================================================================
// Plant model (simple on purpose): light and water decide how fast a seedling grows.
// =====================================================================================
export type Light = 0 | 1 | 2; // 0 dark, 1 shade, 2 bright
export type Water = 0 | 1 | 2 | 3; // 0 none, 1 a little, 2 just right, 3 too much
export type PotSetting = { light: Light; water: Water };
export type PotStatus = "healthy" | "weak" | "dark" | "thirsty" | "drowned";
export const PLANT_DAYS = 10;
export const START_HEIGHT = 1; // cm
export const LIGHT_NAMES = ["Dark", "Shade", "Bright"] as const;
export const WATER_NAMES = ["None", "A little", "Just right", "Too much"] as const;
export const STATUS_TEXT: Record<PotStatus, string> = {
    healthy: "Strong and green",
    weak: "Small and slow",
    dark: "Pale and thin: no light",
    thirsty: "Wilting: no water",
    drowned: "Soggy roots: too much water",
};

const LIGHT_FACTOR = [0, 0.5, 1];
const WATER_FACTOR = [0, 0.5, 1, 0];
/** cm per day. Zero without light, without water, or when the soil is flooded. */
export function growthRate({ light, water }: PotSetting): number {
    return 1.2 * LIGHT_FACTOR[light] * WATER_FACTOR[water];
}
export function potStatus(p: PotSetting): PotStatus {
    if (p.water === 0) return "thirsty";
    if (p.water === 3) return "drowned";
    if (p.light === 0) return "dark";
    return growthRate(p) >= 0.6 ? "healthy" : "weak";
}
/** heights[d] is the height in cm after d days */
export function growPot(p: PotSetting, days = PLANT_DAYS): number[] {
    const heights = [START_HEIGHT];
    for (let d = 1; d <= days; d++) heights.push(heights[d - 1] + growthRate(p));
    return heights;
}

// =====================================================================================
// Population model: grass -> rabbits -> foxes. Numbers are "how many" in made-up units.
// Starts at the balance point, so with nobody removed the lines stay flat.
// =====================================================================================
export const POP = { K: 100, rg: 0.5, a: 0.005, b: 0.6, mr: 0.1, c: 0.01, e: 0.5, mf: 0.2 };
export const POP_START = [60, 40, 8]; // grass, rabbits, foxes
export const POP_MONTHS = 60;
/** -1 removes nobody. 0, 1, 2 remove grass, rabbits or foxes (they start at zero). */
export type Removed = -1 | 0 | 1 | 2;
/** series[m] = [grass, rabbits, foxes] after m months */
export function simulate(removed: Removed, months = POP_MONTHS): number[][] {
    const dt = 0.05;
    const steps = Math.round(1 / dt);
    let [g, r, f] = POP_START;
    if (removed === 0) g = 0;
    if (removed === 1) r = 0;
    if (removed === 2) f = 0;
    const out = [[g, r, f]];
    const { K, rg, a, b, mr, c, e, mf } = POP;
    for (let m = 1; m <= months; m++) {
        for (let s = 0; s < steps; s++) {
            const dg = rg * g * (1 - g / K) - a * g * r;
            const dr = b * a * g * r - mr * r - c * r * f;
            const df = e * c * r * f - mf * f;
            g = Math.max(0, g + dt * dg);
            r = Math.max(0, r + dt * dr);
            f = Math.max(0, f + dt * df);
        }
        out.push([g, r, f]);
    }
    return out;
}
export type WhatIfGoal = "rabbitsUpThenGrassDown" | "grassThrives";
export function whatIfMet(goal: WhatIfGoal, removed: Removed): boolean {
    const s = simulate(removed);
    const [g0, r0] = POP_START;
    if (goal === "grassThrives") return s[s.length - 1][0] > g0 * 1.2;
    const rise = s.findIndex((row) => row[1] > r0 * 1.3);
    if (rise < 0) return false;
    return s.slice(rise).some((row) => row[0] < g0 * 0.85);
}

// =====================================================================================
// Levels
// =====================================================================================
type Base = { id: string; world: number; title: string; story: string; hint: string; tip: string };
export type SortItem = Item & { bin: string };
export type Node = Item & { x: number; y: number };
export type Arrow = [string, string];

export type Level = Base &
    (
        | { kind: "order"; stages: Item[]; tray: string[]; sound?: "frog" | "bird" }
        | { kind: "sort"; bins: Item[]; items: SortItem[] }
        | { kind: "pick"; items: Item[]; correct: string[] }
        | { kind: "choose"; question: string; options: string[]; answer: number }
        | { kind: "chain"; nodes: Node[]; links: Arrow[] }
        | { kind: "garden"; start: PotSetting[]; want: PotStatus[] }
        | { kind: "whatif"; goal: WhatIfGoal; names: [Item, Item, Item] }
    );

export type State =
    | { kind: "order"; placed: (string | null)[] }
    | { kind: "sort"; put: Record<string, string | null> }
    | { kind: "pick"; chosen: string[] }
    | { kind: "choose"; answer: number | null }
    | { kind: "chain"; arrows: Arrow[] }
    | { kind: "garden"; pots: PotSetting[] }
    | { kind: "whatif"; removed: Removed };

const it = (id: string, label: string, art: string, note?: string): Item => ({ id, label, art, note });
const sortItems = (rows: [string, string, string, string, string?][]): SortItem[] => rows.map(([id, label, art, bin, note]) => ({ id, label, art, bin, note }));
const node = (id: string, x: number, y: number): Node => ({ ...SPECIES[id], x, y });
const linksAmong = (ids: string[]): Arrow[] => EATS.filter(([a, b]) => ids.includes(a) && ids.includes(b)).map(([a, b]) => [a, b] as Arrow);
const group = (id: string) => GROUPS.find((g) => g.id === id)!;

export const LEVELS: Level[] = [
    // ---------- World 0: life cycles ----------
    { id: "life-frog", world: 0, kind: "order", sound: "frog", stages: FROG, tray: ["frog", "egg", "froglet", "tadpole"], title: "Frog life cycle", story: "A frog begins as a tiny egg. Put the four stages in order. Start with the egg.", hint: "The tail is lost near the end.", tip: "A frog changes shape as it grows. This change is called metamorphosis." },
    { id: "life-butterfly", world: 0, kind: "order", stages: BUTTERFLY, tray: ["chrysalis", "butterfly", "egg", "caterpillar"], title: "Butterfly life cycle", story: "A butterfly does not start with wings. Put its four stages in order.", hint: "The caterpillar eats and eats before it rests.", tip: "Inside the chrysalis, the caterpillar's body changes into a butterfly." },
    { id: "life-plant", world: 0, kind: "order", stages: PLANT, tray: ["fruit", "seed", "flower", "sprout", "plant"], title: "Plant life cycle", story: "Plants have a life cycle too. Put the five stages in order.", hint: "A plant makes seeds at the very end.", tip: "Seeds from the fruit can grow into new plants. The cycle starts again." },
    { id: "life-chicken", world: 0, kind: "order", sound: "bird", stages: CHICKEN, tray: ["chick", "hen", "egg", "hatching"], title: "Chicken life cycle", story: "Help the egg become a hen. Put the four stages in order.", hint: "A fluffy chick comes before a grown hen.", tip: "A hen sits on her eggs to keep them warm until they hatch." },
    { id: "life-human", world: 0, kind: "order", stages: HUMAN, tray: ["adult", "baby", "elder", "child"], title: "A mammal's life", story: "People are mammals. Put the four stages of a human life in order.", hint: "Babies are the smallest.", tip: "Mammals feed their babies milk. Many mammals look after their young for a long time." },

    // ---------- World 1: plants ----------
    { id: "plant-needs", world: 1, kind: "pick", items: PLANT_NEEDS, correct: ["light", "water", "air", "warmth", "soil"], title: "What plants need", story: "Tap everything a plant needs to grow well. Some cards are not needed at all.", hint: "Five cards are right. Sweets, loud music and TV are not.", tip: "Plants need light, water, air, warmth and nutrients from the soil." },
    {
        id: "plant-parts", world: 1, kind: "sort", title: "Parts of a plant", story: "Every part of a plant has a job. Put each part with its job.", hint: "Roots are under the ground.", tip: "Roots drink and hold on. Stems carry water up. Leaves make food. Flowers make seeds.",
        bins: [it("drink", "Drinks water and holds the plant in the soil", "💧"), it("carry", "Holds the plant up and carries water", "↕️"), it("food", "Makes food from sunlight", "☀️"), it("seeds", "Makes seeds", "🌰")],
        items: sortItems([["roots", "Roots", "svg:roots", "drink"], ["stem", "Stem", "svg:stem", "carry"], ["leaves", "Leaves", "🍃", "food"], ["flower", "Flower", "🌸", "seeds"]]),
    },
    { id: "plant-leaf", world: 1, kind: "choose", question: "What do leaves do with sunlight?", options: ["They drink it like water", "They use it to make food for the plant", "They turn it into seeds"], answer: 1, title: "Leaves at work", story: "Leaves are the plant's kitchen. Pick the best answer.", hint: "Plants make their own food.", tip: "This is called photosynthesis. Leaves use light, water and air to make sugar." },
    { id: "garden-1", world: 1, kind: "garden", start: [{ light: 1, water: 1 }, { light: 1, water: 1 }, { light: 1, water: 1 }], want: ["healthy", "healthy", "healthy"], title: "Garden test 1", story: "Three pots have a seedling each. Give each one light and water, then press Run to see 10 days. Make all three strong and green.", hint: "Try bright light and just the right water.", tip: "Plants grow best with enough light and just the right water." },
    { id: "garden-2", world: 1, kind: "garden", start: [{ light: 2, water: 2 }, { light: 2, water: 2 }, { light: 2, water: 2 }], want: ["dark", "thirsty", "healthy"], title: "A fair test", story: "Scientists change one thing at a time. Pot A gets no light. Pot B gets no water. Pot C gets everything. Then press Run.", hint: "Pot A: light off. Pot B: water off. Pot C: leave it alone.", tip: "Without light a plant turns pale. Without water it wilts. Neither can grow." },
    { id: "garden-3", world: 1, kind: "garden", start: [{ light: 2, water: 2 }, { light: 2, water: 2 }, { light: 2, water: 2 }], want: ["drowned", "healthy", "weak"], title: "Too much water", story: "Make pot A too wet. Keep pot B strong and green. Give pot C only a little light and water, so it is small but alive. Then press Run.", hint: "Pot A needs the most water. Pot C needs shade and a little water.", tip: "Too much water is bad too. Roots need air, and a flooded pot has none." },

    // ---------- World 2: food chains ----------
    { id: "chain-meadow", world: 2, kind: "chain", nodes: [node("grass", 90, 190), node("rabbit", 300, 190), node("fox", 510, 190)], links: linksAmong(["grass", "rabbit", "fox"]), title: "Meadow chain", story: "Draw arrows from the food to the animal that eats it. Drag from one card to the next.", hint: "Grass is eaten by the rabbit. The rabbit is eaten by the fox.", tip: "An arrow shows where the energy goes. Energy starts in the plant and moves to the eater." },
    { id: "chain-pond", world: 2, kind: "chain", nodes: [node("pondweed", 70, 110), node("snail", 230, 250), node("frog", 390, 110), node("heron", 540, 250)], links: linksAmong(["pondweed", "snail", "frog", "heron"]), title: "Pond chain", story: "Link the pond animals. Each arrow goes from the food to its eater.", hint: "Start with the plant. Then follow who eats whom.", tip: "Every food chain starts with a plant. Plants get energy from the sun." },
    { id: "chain-ocean", world: 2, kind: "chain", nodes: [node("plankton", 70, 110), node("krill", 230, 250), node("penguin", 390, 110), node("seal", 540, 250)], links: linksAmong(["plankton", "krill", "penguin", "seal"]), title: "Ocean chain", story: "Build a chain near the South Pole. Draw an arrow from each food to its eater.", hint: "Tiny plankton are at the start.", tip: "Plankton are tiny plants that float in the sea. Much of the ocean's food starts with them." },
    { id: "web-wood", world: 2, kind: "chain", nodes: [node("grass", 70, 80), node("berries", 70, 290), node("rabbit", 250, 60), node("mouse", 270, 220), node("fox", 470, 120), node("owl", 500, 290)], links: linksAmong(["grass", "berries", "rabbit", "mouse", "fox", "owl"]), title: "Woodland web", story: "Many chains join up into a web. Draw all the arrows from food to eater. Some animals eat more than one thing.", hint: "The mouse eats grass and berries. The fox and the owl both eat mice.", tip: "A food web is many food chains linked together. It shows who eats whom." },
    {
        id: "roles", world: 2, kind: "sort", title: "Who does what?", story: "Sort each living thing. Producers make food. Consumers eat. Decomposers break down dead things.", hint: "Mushrooms and bacteria help rot dead leaves.", tip: "Decomposers return nutrients to the soil. Plants use them to grow.",
        bins: [it("producer", "Producers", "🌞"), it("consumer", "Consumers", "🍽️"), it("decomposer", "Decomposers", "♻️")],
        items: sortItems([["grass", "Grass", "🌿", "producer"], ["oak", "Oak tree", "🌳", "producer"], ["rabbit", "Rabbit", "🐰", "consumer"], ["fox", "Fox", "🦊", "consumer"], ["caterpillar", "Caterpillar", "🐛", "consumer"], ["mushroom", "Mushroom (a fungus)", "🍄", "decomposer"], ["bacteria", "Bacteria", "🦠", "decomposer"]]),
    },
    { id: "whatif-fox", world: 2, kind: "whatif", goal: "rabbitsUpThenGrassDown", names: [SPECIES.grass, SPECIES.rabbit, SPECIES.fox], title: "What if the foxes go?", story: "Take one living thing away and press Run. Which one makes the rabbits grow first, and then the grass shrink?", hint: "Who hunts the rabbits?", tip: "With no foxes, rabbits multiply. Then they eat so much grass that it shrinks. This is a simple model of a real effect." },
    { id: "whatif-grass", world: 2, kind: "whatif", goal: "grassThrives", names: [SPECIES.grass, SPECIES.rabbit, SPECIES.fox], title: "Thick grass", story: "Take one living thing away and press Run. Which one lets the grass grow thicker than before?", hint: "Who eats the grass?", tip: "Everything in a food web is linked. Remove one animal and the others change." },

    // ---------- World 3: habitats, adaptations and groups ----------
    {
        id: "habitat-1", world: 3, kind: "sort", title: "Hot, wet or icy?", story: "Where does each animal live? Sort them into their habitats.", hint: "Think about what each animal needs to survive.", tip: "A habitat is the place where an animal finds food, water and shelter.",
        bins: [it("desert", "Desert", "🏜️"), it("ocean", "Ocean", "🌊"), it("polar", "Polar lands", "❄️")],
        items: sortItems([["camel", "Camel", "🐪", "desert"], ["scorpion", "Scorpion", "🦂", "desert"], ["dolphin", "Dolphin", "🐬", "ocean"], ["shark", "Shark", "🦈", "ocean"], ["polarbear", "Polar bear", "🐻‍❄️", "polar"], ["penguin", "Emperor penguin", "🐧", "polar"]]),
    },
    {
        id: "habitat-2", world: 3, kind: "sort", title: "Trees, ponds and plains", story: "Sort these animals into their homes.", hint: "Lions and zebras need wide open spaces.", tip: "Different places have different food and weather. Animals live where they can find what they need.",
        bins: [it("rainforest", "Rainforest", "🌴"), it("pond", "Pond", "🪷"), it("grassland", "Grassland", "🌾")],
        items: sortItems([["parrot", "Parrot", "🦜", "rainforest"], ["sloth", "Sloth", "🦥", "rainforest"], ["duck", "Duck", "🦆", "pond"], ["pondfrog", "Common frog", "🐸", "pond"], ["lion", "Lion", "🦁", "grassland"], ["zebra", "Zebra", "🦓", "grassland"]]),
    },
    {
        id: "adapt-1", world: 3, kind: "sort", title: "Clever bodies", story: "An adaptation is a body part that helps a living thing survive. Put each adaptation with its reason.", hint: "Camel humps hold fat, not water.", tip: "Myth buster: a camel's hump stores fat, not water. The camel uses the fat for energy.",
        bins: [it("fat", "Stores fat to use for energy", "⚡"), it("warm", "Keeps the animal warm", "🧣"), it("water", "Stores water", "💧"), it("guard", "Keeps hungry animals away", "🛡️"), it("breathe", "Takes oxygen from water", "🫧")],
        items: sortItems([["hump", "Camel's hump", "🐪", "fat"], ["fur", "Polar bear's thick fur and fat", "🐻‍❄️", "warm"], ["cactusstem", "Cactus's fat stem", "🌵", "water"], ["spines", "Cactus spines", "📍", "guard"], ["gills", "Fish gills", "🐟", "breathe"]]),
    },
    {
        id: "adapt-2", world: 3, kind: "sort", title: "Made for the job", story: "Match each body part to what it helps the animal do.", hint: "Think about where each animal lives.", tip: "Animals' bodies fit the way they live. Owls see well at night. Moles dig.",
        bins: [it("high", "Reach leaves high in the trees", "🌳"), it("night", "See in the dark", "🌙"), it("paddle", "Paddle through water", "🌊"), it("dig", "Dig tunnels", "🕳️")],
        items: sortItems([["neck", "Giraffe's long neck", "🦒", "high"], ["eyes", "Owl's big eyes", "🦉", "night"], ["feet", "Duck's webbed feet", "🦆", "paddle"], ["paws", "Mole's strong front paws", "🐾", "dig"]]),
    },
    {
        id: "features", world: 3, kind: "sort", title: "Animal groups", story: "Scientists sort animals into groups by their features. Match each feature to its group.", hint: "Birds are the only animals with feathers.", tip: "Mammals have hair and feed milk. Birds have feathers. Reptiles have dry scales. Amphibians have moist skin. Fish have gills. Insects have six legs.",
        bins: GROUPS,
        items: sortItems([["f-mammal", "Has hair and feeds its babies milk", "🍼", "mammals"], ["f-bird", "Has feathers and a beak", "🪶", "birds"], ["f-reptile", "Has dry, scaly skin", "🦎", "reptiles"], ["f-amphibian", "Has moist skin and starts life in water", "💦", "amphibians"], ["f-fish", "Has gills and fins", "🐠", "fish"], ["f-insect", "Has six legs and three body parts", "🔬", "insects"]]),
    },
    {
        id: "classify-1", world: 3, kind: "sort", title: "Mammal, bird or fish?", story: "Sort these animals into three groups.", hint: "A penguin has feathers. It cannot fly, but it is still a bird.", tip: "Penguins are birds. Sharks are fish. Elephants and cats are mammals.",
        bins: [group("mammals"), group("birds"), group("fish")],
        items: sortItems([["elephant", "Elephant", "🐘", "mammals"], ["cat", "Cat", "🐈", "mammals"], ["eagle", "Eagle", "🦅", "birds"], ["penguin2", "Penguin", "🐧", "birds"], ["shark2", "Shark", "🦈", "fish"], ["goldfish", "Goldfish", "🐠", "fish"]]),
    },
    {
        id: "classify-2", world: 3, kind: "sort", title: "Myth busters", story: "Some animals are tricky. Sort them into mammals, insects, or neither.", hint: "Insects have six legs. Mammals have hair and feed milk.", tip: "Bats, dolphins and whales are mammals. Spiders have eight legs, so they are arachnids and not insects.",
        bins: [group("mammals"), group("insects"), it("neither", "Neither", "❓")],
        items: sortItems([["bat", "Bat", "🦇", "mammals", "A bat is a mammal. It is the only mammal that truly flies."], ["dolphin2", "Dolphin", "🐬", "mammals", "Dolphins breathe air and feed their babies milk."], ["whale", "Whale", "🐋", "mammals", "A whale is a mammal, not a fish."], ["ladybird", "Ladybird", "🐞", "insects"], ["ant", "Ant", "🐜", "insects"], ["spider", "Spider", "🕷️", "neither", "A spider has eight legs. It is an arachnid."]]),
    },

    // ---------- World 4: seasons and helping nature ----------
    {
        id: "winter-plans", world: 4, kind: "sort", title: "Winter plans", story: "Winter is hard for animals. Some go far away. Some sleep. Some carry on. Sort them.", hint: "Hedgehogs and bats sleep through the cold months.", tip: "Migrating animals travel to warmer places. Hibernating animals sleep deeply and use little energy.",
        bins: [it("migrate", "Migrate: travel far away", "🧳"), it("hibernate", "Hibernate: sleep through winter", "😴"), it("active", "Stay active", "🏃")],
        items: sortItems([["swallow", "Swallow", "🐦", "migrate"], ["whale2", "Humpback whale", "🐋", "migrate"], ["hedgehog", "Hedgehog", "🦔", "hibernate"], ["bat2", "Bat", "🦇", "hibernate"], ["fox2", "Fox", "🦊", "active"], ["squirrel", "Grey squirrel", "🐿️", "active"]]),
    },
    { id: "autumn-leaves", world: 4, kind: "order", stages: LEAF, tray: ["fall", "summer", "winter", "colours", "shorter"], title: "Why leaves change colour", story: "Follow a tree through the year. Put the five steps in order.", hint: "The days get shorter before the colours show.", tip: "In autumn the tree stops making green. Yellow and orange were there all along. Fallen leaves rot and feed the soil." },
    {
        id: "recycle", world: 4, kind: "sort", title: "Compost or recycle?", story: "Put each thing in the right bin. Rules differ from town to town, so these are the common ones.", hint: "Food scraps from plants can rot into compost.", tip: "Compost feeds the soil. Recycling saves materials. Less rubbish helps nature.",
        bins: [it("compost", "Compost bin", "🪱"), it("recycle", "Recycling bin", "♻️"), it("rubbish", "Rubbish bin", "🗑️")],
        items: sortItems([["banana", "Banana skin", "🍌", "compost"], ["core", "Apple core", "🍎", "compost"], ["eggshell", "Eggshells", "🥚", "compost"], ["jar", "Glass jar", "🫙", "recycle"], ["can", "Tin can", "🥫", "recycle"], ["paper", "Newspaper", "📰", "recycle"], ["bottle", "Plastic bottle", "🧴", "recycle"], ["crisps", "Crisp packet", "🍟", "rubbish"], ["gum", "Chewing gum", "🍬", "rubbish"]]),
    },
    {
        id: "help-nature", world: 4, kind: "sort", title: "Be a nature helper", story: "Small actions help wildlife. Match each action to how it helps.", hint: "Flowers make nectar.", tip: "Gardens can be homes for wildlife. Flowers, logs, water and food all help.",
        bins: [it("nectar", "Bees and butterflies get nectar", "🐝"), it("home", "Beetles and hedgehogs get a home", "🏠"), it("drink", "Birds can drink and wash", "🚰"), it("winterfood", "Birds find food in cold weather", "❄️")],
        items: sortItems([["flowers", "Plant flowers", "🌼", "nectar"], ["logs", "Make a log pile", "🪵", "home"], ["bowl", "Put out a bowl of water", "🥣", "drink"], ["feeder", "Fill a bird feeder in winter", "🌻", "winterfood"]]),
    },
];

// =====================================================================================
// State and checking
// =====================================================================================
export function startState(l: Level): State {
    switch (l.kind) {
        case "order":
            return { kind: "order", placed: l.stages.map(() => null) };
        case "sort":
            return { kind: "sort", put: Object.fromEntries(l.items.map((i) => [i.id, null])) };
        case "pick":
            return { kind: "pick", chosen: [] };
        case "choose":
            return { kind: "choose", answer: null };
        case "chain":
            return { kind: "chain", arrows: [] };
        case "garden":
            return { kind: "garden", pots: l.start.map((p) => ({ ...p })) };
        case "whatif":
            return { kind: "whatif", removed: -1 };
    }
}

export function solutionState(l: Level): State {
    switch (l.kind) {
        case "order":
            return { kind: "order", placed: l.stages.map((s) => s.id) };
        case "sort":
            return { kind: "sort", put: Object.fromEntries(l.items.map((i) => [i.id, i.bin])) };
        case "pick":
            return { kind: "pick", chosen: [...l.correct] };
        case "choose":
            return { kind: "choose", answer: l.answer };
        case "chain":
            return { kind: "chain", arrows: l.links.map(([a, b]) => [a, b] as Arrow) };
        case "garden": {
            const pots: PotSetting[] = l.want.map((w) => ({ healthy: { light: 2, water: 2 }, weak: { light: 1, water: 1 }, dark: { light: 0, water: 2 }, thirsty: { light: 2, water: 0 }, drowned: { light: 2, water: 3 } })[w] as PotSetting);
            return { kind: "garden", pots };
        }
        case "whatif": {
            for (const r of [0, 1, 2] as const) if (whatIfMet(l.goal, r)) return { kind: "whatif", removed: r };
            return { kind: "whatif", removed: -1 };
        }
    }
}

export const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && new Set(a).size === a.length && b.every((x) => a.includes(x));
const arrowKey = (a: Arrow) => `${a[0]}>${a[1]}`;

export function solved(l: Level, s: State): boolean {
    if (l.kind !== s.kind) return false;
    switch (l.kind) {
        case "order": {
            const p = (s as { placed: (string | null)[] }).placed;
            return p.length === l.stages.length && l.stages.every((st, i) => p[i] === st.id);
        }
        case "sort": {
            const put = (s as { put: Record<string, string | null> }).put;
            return l.items.every((i) => put[i.id] === i.bin);
        }
        case "pick":
            return sameSet((s as { chosen: string[] }).chosen, l.correct);
        case "choose":
            return (s as { answer: number | null }).answer === l.answer;
        case "chain": {
            const a = (s as { arrows: Arrow[] }).arrows.map(arrowKey);
            return new Set(a).size === a.length && sameSet(a, l.links.map(arrowKey));
        }
        case "garden": {
            const pots = (s as { pots: PotSetting[] }).pots;
            return pots.length === l.want.length && pots.every((p, i) => potStatus(p) === l.want[i]);
        }
        case "whatif":
            return whatIfMet(l.goal, (s as { removed: Removed }).removed);
    }
}

/** Sort levels: which items are in the wrong place (or not placed yet) */
export function wrongItems(l: Level & { kind: "sort" }, put: Record<string, string | null>): string[] {
    return l.items.filter((i) => put[i.id] !== i.bin).map((i) => i.id);
}
/** Chain levels: arrows that are not a real "food to eater" link */
export function badArrows(arrows: Arrow[]): Arrow[] {
    return arrows.filter(([a, b]) => !EATS.some(([x, y]) => x === a && y === b));
}
/** True when the arrow points the wrong way: the eater is the start of the arrow */
export function isBackwards([a, b]: Arrow): boolean {
    return EATS.some(([x, y]) => x === b && y === a);
}

export const starsFor = (wrongChecks: number) => (wrongChecks === 0 ? 3 : wrongChecks <= 2 ? 2 : 1);
