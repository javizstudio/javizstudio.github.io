// Nature Lab: facts and pictures used by the levels.
//
// Checked against (fetched while building this file):
//   https://www.nationalgeographic.com/animals/mammals/facts/dromedary-camel   (the hump stores fat, not water)
//   https://www.nationalgeographic.com/animals/mammals/facts/polar-bear        (thick fur over a layer of fat)
//   https://www.nationalgeographic.com/animals/mammals/facts/bottlenose-dolphin (dolphins are mammals)
//   https://www.nationalgeographic.com/animals/invertebrates/facts/spiders     (spiders are arachnids, not insects)
//   https://en.wikipedia.org/wiki/Bat                                          (bats are mammals, the only ones that truly fly)
//   https://en.wikipedia.org/wiki/Food_chain                                   (producers, consumers, decomposers, energy flow)
//   https://en.wikipedia.org/wiki/Frog                                         (frog life cycle: eggs, tadpole, metamorphosis)
// Not reachable from the build machine (HTTP 403 or 404), so those facts are textbook basics
// (BBC Bitesize, Natural History Museum and RSPB style) that were not re-fetched:
//   nhm.ac.uk, britannica.com, bbc.co.uk/bitesize, rspb.org.uk
//
// "art" is an emoji, or "svg:<name>" for a small drawing made in code (see components/nature/Art.tsx).

export type Item = { id: string; label: string; art: string; note?: string };

// ---------- what eats what (the arrow goes from the food to the eater) ----------
export const SPECIES: Record<string, Item> = {
    grass: { id: "grass", label: "Grass", art: "🌿", note: "A producer. It makes its own food from sunlight." },
    berries: { id: "berries", label: "Berry bush", art: "🫐", note: "A producer. It makes its own food from sunlight." },
    rabbit: { id: "rabbit", label: "Rabbit", art: "🐰", note: "A consumer. It eats plants." },
    mouse: { id: "mouse", label: "Mouse", art: "🐭", note: "A consumer. It eats seeds, berries and grass." },
    fox: { id: "fox", label: "Fox", art: "🦊", note: "A consumer. It hunts small animals." },
    owl: { id: "owl", label: "Owl", art: "🦉", note: "A consumer. It hunts at night." },
    pondweed: { id: "pondweed", label: "Pondweed", art: "🌱", note: "A producer. It grows in the water." },
    snail: { id: "snail", label: "Snail", art: "🐌", note: "A consumer. It nibbles plants." },
    frog: { id: "frog", label: "Frog", art: "🐸", note: "A consumer. It catches snails and insects." },
    heron: { id: "heron", label: "Heron", art: "🐦", note: "A consumer. It stands still and spears frogs." },
    plankton: { id: "plankton", label: "Plankton", art: "🦠", note: "Tiny sea plants. Producers." },
    krill: { id: "krill", label: "Krill", art: "🦐", note: "A consumer. It eats plankton." },
    penguin: { id: "penguin", label: "Penguin", art: "🐧", note: "A consumer. It eats krill and fish." },
    seal: { id: "seal", label: "Leopard seal", art: "🦭", note: "A consumer. It hunts penguins." },
};

/** [food, eater]. The arrow in a food chain points from the food to the eater. */
export const EATS: [string, string][] = [
    ["grass", "rabbit"],
    ["rabbit", "fox"],
    ["grass", "mouse"],
    ["berries", "mouse"],
    ["mouse", "fox"],
    ["mouse", "owl"],
    ["pondweed", "snail"],
    ["snail", "frog"],
    ["frog", "heron"],
    ["plankton", "krill"],
    ["krill", "penguin"],
    ["penguin", "seal"],
];

// ---------- life cycles ----------
export const FROG: Item[] = [
    { id: "egg", label: "Eggs", art: "🥚", note: "Frogspawn: a jelly clump of eggs in water." },
    { id: "tadpole", label: "Tadpole", art: "svg:tadpole", note: "It swims with a tail and breathes with gills." },
    { id: "froglet", label: "Froglet", art: "svg:froglet", note: "It grows legs. The tail gets shorter." },
    { id: "frog", label: "Frog", art: "🐸", note: "It breathes air and hops on land." },
];
export const BUTTERFLY: Item[] = [
    { id: "egg", label: "Egg", art: "🥚", note: "Laid on a leaf." },
    { id: "caterpillar", label: "Caterpillar", art: "🐛", note: "It eats leaves and grows fast." },
    { id: "chrysalis", label: "Chrysalis (pupa)", art: "svg:chrysalis", note: "Inside, its body changes shape." },
    { id: "butterfly", label: "Butterfly", art: "🦋", note: "It has wings and drinks nectar." },
];
export const PLANT: Item[] = [
    { id: "seed", label: "Seed", art: "🌰", note: "A seed waits for water and warmth." },
    { id: "sprout", label: "Sprout", art: "🌱", note: "A root goes down. A shoot goes up." },
    { id: "plant", label: "Young plant", art: "🌿", note: "Leaves make food from sunlight." },
    { id: "flower", label: "Flower", art: "🌻", note: "Bees carry pollen from flower to flower." },
    { id: "fruit", label: "Fruit with seeds", art: "🍎", note: "The seeds inside can grow new plants." },
];
export const CHICKEN: Item[] = [
    { id: "egg", label: "Egg", art: "🥚", note: "The hen keeps it warm for about 21 days." },
    { id: "hatching", label: "Hatching", art: "🐣", note: "The chick pecks out of the shell." },
    { id: "chick", label: "Chick", art: "🐥", note: "Fluffy and learning to peck." },
    { id: "hen", label: "Hen", art: "🐔", note: "A grown hen can lay eggs." },
];
export const HUMAN: Item[] = [
    { id: "baby", label: "Baby", art: "👶", note: "Mammal babies drink their mother's milk." },
    { id: "child", label: "Child", art: "🧒", note: "Growing and learning fast." },
    { id: "adult", label: "Adult", art: "🧑", note: "Fully grown." },
    { id: "elder", label: "Older adult", art: "🧓", note: "Many years of life." },
];
export const LEAF: Item[] = [
    { id: "summer", label: "Summer: green leaves", art: "🌳", note: "Green leaves make food from sunlight." },
    { id: "shorter", label: "Autumn: shorter days", art: "🌥️", note: "Less light. The tree stops making green." },
    { id: "colours", label: "Yellow and orange show", art: "🍂", note: "These colours were hiding under the green." },
    { id: "fall", label: "Leaves fall", art: "🍁", note: "The tree drops its leaves." },
    { id: "winter", label: "Winter: bare tree", art: "❄️", note: "The tree rests until spring." },
];

// ---------- plants ----------
export const PLANT_NEEDS: Item[] = [
    { id: "light", label: "Sunlight", art: "☀️" },
    { id: "water", label: "Water", art: "💧" },
    { id: "air", label: "Air", art: "🌬️" },
    { id: "warmth", label: "Warmth", art: "🌡️" },
    { id: "soil", label: "Nutrients from soil", art: "🟤" },
    { id: "sweets", label: "Sweets", art: "🍬" },
    { id: "music", label: "Loud music", art: "🎵" },
    { id: "tv", label: "TV", art: "📺" },
];

// ---------- animal groups ----------
export const GROUPS: Item[] = [
    { id: "mammals", label: "Mammals", art: "🐕" },
    { id: "birds", label: "Birds", art: "🐦" },
    { id: "reptiles", label: "Reptiles", art: "🦎" },
    { id: "amphibians", label: "Amphibians", art: "🐸" },
    { id: "fish", label: "Fish", art: "🐟" },
    { id: "insects", label: "Insects", art: "🐞" },
];

export const WORLD_INFO = [
    { icon: "🐸", title: "Life cycles", blurb: "Put the stages in order. Watch them grow!" },
    { icon: "🌱", title: "Plants", blurb: "What plants need, their parts, and a garden test." },
    { icon: "🦊", title: "Food chains", blurb: "Draw the arrows. See who needs whom." },
    { icon: "🏜️", title: "Habitats and groups", blurb: "Homes, clever bodies and animal groups." },
    { icon: "🍂", title: "Seasons and helping", blurb: "Winter plans, falling leaves and caring for nature." },
];
