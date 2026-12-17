// The levels of Big History. Each level has a story, one kind of puzzle and a line about what you learned.
// No React in here. See big.test.ts for the checks every level must pass.
import { EXTINCTIONS, LAYERS, STONE_ITEMS, STONE_PERIODS, creatureById, eventById, hominById, layerOfCreature } from "./data";
import { formatAgo } from "./calendar";

export type WorldId = "cosmos" | "earth" | "animals" | "dinos" | "humans" | "ice";
export const WORLDS: { id: WorldId; name: string; emoji: string; color: string; blurb: string }[] = [
    { id: "cosmos", name: "Space and stars", emoji: "🌌", color: "#7c3aed", blurb: "From the Big Bang to the Moon." },
    { id: "earth", name: "Young Earth", emoji: "🦠", color: "#15803d", blurb: "First life, oxygen, ice and complex cells." },
    { id: "animals", name: "Animals take over", emoji: "🐟", color: "#0e7490", blurb: "Cambrian seas, then fish, plants and animals on land." },
    { id: "dinos", name: "Dinosaurs and extinctions", emoji: "🦖", color: "#b45309", blurb: "Three periods of dinosaurs and five mass extinctions." },
    { id: "humans", name: "The human family", emoji: "🦴", color: "#c2410c", blurb: "Mammals, apes, tools, fire and our species." },
    { id: "ice", name: "Ice Age to first farmers", emoji: "❄️", color: "#1d4ed8", blurb: "Cave art, the Stone Age and the first farms." },
];

export type Question = { q: string; options: [string, string, string]; answer: 0 | 1 | 2; why: string };
export type OrderItem = { id: string; label: string; note: string; ago: number };
export type AssignItem = { id: string; label: string; emoji: string; clue: string; bin: string };
export type AssignBin = { id: string; label: string; sub: string; color?: string };
export type AssignMode = "dig" | "dino" | "cause" | "stone" | "tree";

type Base = { id: string; world: WorldId; title: string; story: string; learned: string };
export type QuizLevel = Base & { kind: "quiz"; questions: Question[] };
export type OrderLevel = Base & { kind: "order"; items: OrderItem[]; start: string[]; ask: string };
export type PlaceLevel = Base & { kind: "place"; axis: "cal" | "log"; win: string; ids: string[]; tol: number };
export type AssignLevel = Base & { kind: "assign"; mode: AssignMode; ask: string; bins: AssignBin[]; items: AssignItem[]; hideDates: boolean };
export type Level = QuizLevel | OrderLevel | PlaceLevel | AssignLevel;

/** Writing the right answer first is easy to read. This turns the options by 0, 1 or 2 places in turn, the same way every time, so the right one is not always first. */
let qCount = 0;
const q = (qq: string, options: [string, string, string], answer: 0 | 1 | 2, why: string): Question => {
    const shift = qCount++ % 3;
    const out = options.map((_, i) => options[(i + 3 - shift) % 3]) as [string, string, string];
    return { q: qq, options: out, answer: ((answer + shift) % 3) as 0 | 1 | 2, why };
};

const eventItems = (ids: string[]): OrderItem[] =>
    ids.map((id) => {
        const e = eventById(id);
        return { id, label: e.title, note: e.emoji, ago: e.ago };
    });

const digBins = (layerIds: string[]): AssignBin[] =>
    layerIds.map((id) => {
        const l = LAYERS.find((x) => x.id === id)!;
        return { id, label: l.name, sub: l.age, color: l.color };
    });
const digItems = (ids: string[]): AssignItem[] =>
    ids.map((id) => {
        const c = creatureById(id);
        return { id, label: c.name, emoji: c.emoji, clue: c.clue, bin: layerOfCreature(c) };
    });

const PERIOD_BINS: AssignBin[] = ["triassic", "jurassic", "cretaceous"].map((id) => {
    const l = LAYERS.find((x) => x.id === id)!;
    return { id, label: l.name, sub: `${l.from} to ${l.to} million years ago`, color: l.color };
});

const treeBins = (ids: string[]): AssignBin[] =>
    ids.map((id) => {
        const h = hominById(id);
        const span = h.lo === 0 ? `${formatAgo(h.hi).replace(" ago", "")} to today` : `${formatAgo(h.hi).replace(" ago", "")} to ${formatAgo(h.lo)}`;
        return { id, label: span, sub: h.clue };
    });
const treeItems = (ids: string[]): AssignItem[] =>
    ids.map((id) => {
        const h = hominById(id);
        return { id, label: h.name, emoji: h.emoji, clue: h.nick, bin: id };
    });

const stoneItems = (ids: string[]): AssignItem[] =>
    ids.map((id) => {
        const s = STONE_ITEMS.find((x) => x.id === id)!;
        return { id, label: s.name, emoji: s.emoji, clue: s.clue, bin: s.answer };
    });

const CAUSE_CARDS: { id: string; label: string; emoji: string; bin: string }[] = [
    { id: "c-ice", label: "Ice grew at the south pole and the sea level fell", emoji: "🧊", bin: "ordovician" },
    { id: "c-oxygen", label: "The seas ran short of oxygen over several pulses", emoji: "🫧", bin: "devonian" },
    { id: "c-siberia", label: "Huge volcanic eruptions in Siberia heated the world", emoji: "🌋", bin: "permian" },
    { id: "c-pangaea", label: "Volcanoes erupted as Pangaea split apart", emoji: "🔥", bin: "triassic" },
    { id: "c-asteroid", label: "A 10 km asteroid hit Mexico", emoji: "☄️", bin: "cretaceous" },
];

export const LEVELS: Level[] = [
    // ---------------------------------------------------------------- space and stars
    {
        id: "bang", world: "cosmos", kind: "quiz", title: "Bang! The universe begins",
        story: "Everything starts with a hot, tiny, fast-growing universe. Let's find out what came first.",
        learned: "The universe is about 13.8 billion years old. The first atoms, hydrogen and helium, formed about 380,000 years after the Big Bang.",
        questions: [
            q("About how old is the universe?", ["4.6 billion years", "13.8 billion years", "66 million years"], 1, "Careful measurements of the glow left over from the Big Bang give 13.8 billion years (Planck 2018: 13.787 billion)."),
            q("What were the first atoms made of?", ["Hydrogen and helium", "Oxygen and iron", "Carbon and gold"], 0, "The early universe made almost only hydrogen and helium. Heavier atoms came later, in stars."),
            q("What happened about 380,000 years after the Big Bang?", ["The Sun formed", "Atoms formed and light could travel far", "The first galaxies were gone"], 1, "It cooled enough for atoms to form. Before that, the universe was a glowing fog."),
        ],
    },
    {
        id: "cosmic-order", world: "cosmos", kind: "order", title: "Put the early universe in order",
        ask: "Oldest at the top. Tap the arrows to move a card.",
        story: "Five big moments are in a muddle. Sort them from the oldest to the newest.",
        learned: "Big Bang, then atoms, then the first stars, then galaxies. The Sun came much later, when the universe was already 9 billion years old.",
        items: eventItems(["big-bang", "first-atoms", "first-stars", "first-galaxies", "sun-forms"]),
        start: ["first-galaxies", "big-bang", "sun-forms", "first-atoms", "first-stars"],
    },
    {
        id: "star-stuff", world: "cosmos", kind: "quiz", title: "Made in stars",
        story: "Your body has carbon, oxygen and iron in it. The Big Bang did not make those. So where did they come from?",
        learned: "Stars are element factories. Big stars blow up as supernovae and spread new atoms into space. We are made of star stuff.",
        questions: [
            q("Where were carbon, oxygen and iron made?", ["In the Big Bang", "Inside stars and in supernovae", "Inside the Moon"], 1, "Atoms squash together in the hot middle of stars to make heavier atoms."),
            q("What is a supernova?", ["A star that explodes", "A very bright comet", "A new planet"], 0, "Big stars end in a huge blast that throws atoms into space."),
            q("Why do people say \"we are star stuff\"?", ["We came from the Sun's heat", "Many atoms in our bodies were made in old stars", "We live under stars"], 1, "The carbon and oxygen in your body were made in stars that died long before the Sun was born."),
        ],
    },
    {
        id: "calendar-1", world: "cosmos", kind: "place", axis: "cal", win: "year", tol: 0.03,
        ids: ["big-bang", "sun-forms", "first-life", "great-oxidation"],
        title: "The cosmic calendar",
        story: "Squash 13.8 billion years into one year. The Big Bang is January 1. Today is midnight at the end of December 31. Slide each event to its place. The game shows the date.",
        learned: "On the cosmic calendar the Big Bang is January 1 and the first stars shine within the first week. The Sun does not form until September 1, and life starts in late September.",
    },
    {
        id: "sun-earth-moon", world: "cosmos", kind: "quiz", title: "The Sun, Earth and Moon",
        story: "A cloud of gas and dust falls in on itself. What does it make?",
        learned: "The Sun formed about 4.6 billion years ago, Earth about 4.54 billion, and the Moon about 4.5 billion, after a Mars-sized planet called Theia crashed into young Earth.",
        questions: [
            q("How did the Sun and planets form?", ["From a spinning cloud of gas and dust", "From a bigger Sun that split", "From a comet that landed"], 0, "Gravity squeezed the cloud. The middle became the Sun and the leftovers in the disc became planets."),
            q("About how old is Earth?", ["4.54 billion years", "540 million years", "13.8 billion years"], 0, "Rocks from meteorites and the oldest Earth minerals agree on 4.54 billion years."),
            q("How did the Moon form, by the best idea we have?", ["A Mars-sized planet hit Earth and the debris joined up", "A comet froze in orbit", "The Moon was made with the Sun"], 0, "This is called the giant impact idea. Moon rocks and Earth rocks have almost the same kinds of oxygen atoms."),
            q("Which formed first?", ["Earth", "The Sun, slightly earlier", "They are exactly the same age"], 1, "The oldest solids in the solar system are about 4.567 billion years old, a little older than Earth's rocks."),
        ],
    },
    // ---------------------------------------------------------------- young earth
    {
        id: "first-steps", world: "earth", kind: "order", title: "Young Earth timeline",
        ask: "Oldest at the top.",
        story: "Earth is born as a ball of hot rock. In what order did things happen?",
        learned: "Earth formed, then the Moon, then oceans, then life. Life began within a billion years of Earth's birth.",
        items: eventItems(["earth-forms", "moon-impact", "first-oceans", "first-life", "stromatolites"]),
        start: ["first-life", "earth-forms", "stromatolites", "first-oceans", "moon-impact"],
    },
    {
        id: "stromatolites", world: "earth", kind: "quiz", title: "Stromatolites",
        story: "Some of the oldest signs of life look like lumpy rocks. They are the work of tiny microbes.",
        learned: "Stromatolites are layered mounds built by microbe mats. Some are 3.48 billion years old. You can still see living ones in Shark Bay, Australia.",
        questions: [
            q("What builds a stromatolite?", ["Mats of tiny microbes", "Giant sea snails", "Early plants"], 0, "The microbes trap mud and grow a thin layer each day. Over time the layers pile up."),
            q("Where can you still see living ones?", ["Shark Bay, Western Australia", "The Sahara", "The top of Mount Everest"], 0, "Hamelin Pool in Shark Bay is salty, so few animals graze on them."),
            q("Why do scientists call them a window on the past?", ["They show life was here over 3 billion years ago", "They are made of gold", "They grow very fast"], 0, "Some fossil stromatolites in Western Australia are 3.48 billion years old."),
        ],
    },
    {
        id: "oxygen", world: "earth", kind: "quiz", title: "The Great Oxidation Event",
        story: "About 2.4 billion years ago the air changes. The sky was not always full of the oxygen we breathe.",
        learned: "Microbes that used sunlight made oxygen as waste. About 2.4 billion years ago it began to build up. It rusted iron in the sea and killed many microbes.",
        questions: [
            q("Which gas began to build up in the air?", ["Oxygen", "Helium", "Hydrogen"], 0, "It was made by microbes called cyanobacteria, which use sunlight."),
            q("What happened to the iron in the sea?", ["It rusted and sank, making red-banded rocks", "It floated away", "It turned to gold"], 0, "Banded iron formations are red and grey stripes of rusted iron from long ago."),
            q("What happened to many microbes that lived without oxygen?", ["They loved it", "Oxygen was poison to them and many died", "Nothing changed"], 1, "For them it was the first pollution crisis. Later, animals would use oxygen to get lots of energy."),
        ],
    },
    {
        id: "ice-cells", world: "earth", kind: "quiz", title: "Snowball Earth and complex cells",
        story: "Ice may have covered most of the planet. Around then, cells were getting more complicated too.",
        learned: "Between about 720 and 635 million years ago Earth may have frozen over. Complex cells, with a nucleus and mitochondria, appeared at least 1.6 billion years ago.",
        questions: [
            q("What was Snowball Earth?", ["A time when ice may have covered most of the planet", "A comet made of snow", "A game"], 0, "Scientists still argue about whether the whole sea froze or only most of it."),
            q("What is thought to have melted it?", ["Volcanoes puffed out carbon dioxide that warmed the air", "A bigger Sun", "Animals"], 0, "Ice covered the land, so rock could not soak up the gas. It built up over millions of years and warmed the world."),
            q("Mitochondria are the power parts of complex cells. Where did they come from?", ["They were once free-living bacteria that a cell swallowed", "They fell from space", "They are made of rock"], 0, "This is called endosymbiosis. The swallowed bacteria stayed as helpers."),
        ],
    },
    {
        id: "log-1", world: "earth", kind: "place", axis: "log", win: "all", tol: 0.04,
        ids: ["earth-forms", "cambrian-explosion", "asteroid", "sapiens", "first-farmers"],
        title: "Zoom out: a log timeline",
        story: "On a normal ruler you could not fit 4.5 billion years and 11,000 years together. On a log ruler each step to the right is ten times closer to today. Slide each event to where it belongs.",
        learned: "A log timeline gives ten, a hundred and a thousand years ago the same room as a billion. That is how we see all of history at once.",
    },
    // ---------------------------------------------------------------- animals
    {
        id: "calendar-2", world: "animals", kind: "place", axis: "cal", win: "year", tol: 0.025,
        ids: ["earth-forms", "great-oxidation", "complex-cells", "cambrian-explosion"],
        title: "Calendar: life gets going",
        story: "Back on the cosmic calendar. Place Earth, the oxygen crisis, complex cells and the first big animals.",
        learned: "Earth forms in early September. Complex cells arrive in mid-November. The Cambrian explosion is around December 17. Almost all animal history is squeezed into the last two weeks of the year.",
    },
    {
        id: "cambrian", world: "animals", kind: "quiz", title: "The Cambrian explosion",
        story: "The seas fill with new animals with eyes, shells and legs.",
        learned: "About 538.8 million years ago the Cambrian began. In about 20 million years most big animal groups appeared. It was fast, but it was not an actual explosion.",
        questions: [
            q("What happened in the Cambrian explosion?", ["Most big animal groups appeared", "A volcano blew up the sea", "Dinosaurs evolved"], 0, "Before it, animals were mostly soft. Soon after, there were hunters, shells, eyes and legs."),
            q("How long did it take?", ["About 20 million years", "One day", "About 2 billion years"], 0, "That is quick for evolution, but a very long time for us."),
            q("Which of these did animals gain around then?", ["Hard shells and eyes", "Feathers", "Fur"], 0, "Hard parts also make fossils, which is why we find so many from this time."),
        ],
    },
    {
        id: "calendar-3", world: "animals", kind: "place", axis: "cal", win: "december", tol: 0.04,
        ids: ["cambrian-explosion", "land-plants", "tiktaalik", "permian-extinction"],
        title: "Calendar: December",
        story: "Now zoom in on December. Each tick is one day.",
        learned: "The Cambrian explosion is around December 17, plants reach land on December 19, Tiktaalik crawls on December 22 and the Great Dying is around December 25.",
    },
    {
        id: "dig-1", world: "animals", kind: "assign", mode: "dig", hideDates: false, title: "Dig: the oldest layers",
        ask: "Pick a fossil, then tap the rock layer where it belongs.",
        story: "Older rock lies lower. Dig up each fossil in the layer of rock from its time.",
        learned: "Rock layers pile up like a cake, oldest at the bottom. Index fossils tell us a rock's age.",
        bins: digBins(["devonian", "silurian", "ordovician", "cambrian", "precambrian"]),
        items: digItems(["dickinsonia", "anomalocaris", "cameroceras", "cooksonia", "dunkleosteus"]),
    },
    {
        id: "land", world: "animals", kind: "quiz", title: "Out of the sea",
        story: "Plants, animals and finally fish with legs reach the land.",
        learned: "Plants reached land about 470 million years ago, land animals about 428 million years ago and Tiktaalik, a fish with a neck, about 375 million years ago.",
        questions: [
            q("Which reached land first?", ["Plants", "Dinosaurs", "Birds"], 0, "Plants came first, then animals followed to eat them and hide in them."),
            q("What was special about Tiktaalik?", ["It was a fish with a neck and strong fins that could prop it up", "It was a dinosaur", "It could fly"], 0, "It is a snapshot between fish and the first four-legged animals."),
            q("What did the great swamp forests of the Carboniferous become?", ["Coal", "Gold", "Sand"], 0, "Their buried plants slowly turned to coal. That is why we call it Carboniferous: carbon-bearing."),
        ],
    },
    // ---------------------------------------------------------------- dinosaurs and extinctions
    {
        id: "extinct-order", world: "dinos", kind: "order", title: "Five mass extinctions",
        ask: "Oldest at the top.",
        story: "Life on Earth has been hit by five huge extinctions. Put them in order.",
        learned: "Ordovician (444), Devonian (372), Permian (252), Triassic (201) and Cretaceous (66 million years ago). The Permian one was the worst.",
        items: EXTINCTIONS.map((x) => ({ id: x.id, label: x.name, note: x.emoji, ago: x.ago * 1e6 })),
        start: ["cretaceous", "ordovician", "triassic", "devonian", "permian"],
    },
    {
        id: "extinct-causes", world: "dinos", kind: "assign", mode: "cause", hideDates: false, title: "What went wrong?",
        ask: "Pick a cause, then tap the extinction it belongs to.",
        story: "Each mass extinction had its own main cause. Match them up.",
        learned: "Ice, low oxygen, volcanoes (twice) and an asteroid. In four of five, big changes to the air and sea did the harm.",
        bins: EXTINCTIONS.map((x) => ({ id: x.id, label: x.name, sub: `${x.ago} million years ago, about ${x.pct} in 100 sea species lost` })),
        items: CAUSE_CARDS.map((c) => ({ id: c.id, label: c.label, emoji: c.emoji, clue: "", bin: c.bin })),
    },
    {
        id: "extinct-numbers", world: "dinos", kind: "quiz", title: "How bad was it?",
        story: "Scientists count how many kinds of sea animals vanish in each extinction.",
        learned: "The end-Permian extinction, the Great Dying, took about 90 to 96 in 100 sea species. The end-Cretaceous one is the one that ended the non-bird dinosaurs.",
        questions: [
            q("Which extinction was the worst?", ["End-Permian, the Great Dying", "End-Cretaceous", "Late Devonian"], 0, "About 9 in 10 sea species and about 7 in 10 land vertebrate species died."),
            q("Which one ended the non-bird dinosaurs?", ["End-Cretaceous", "Late Ordovician", "End-Permian"], 0, "The asteroid struck 66 million years ago."),
            q("Which group survived the end-Cretaceous extinction?", ["Birds and small mammals", "All big dinosaurs", "Flying reptiles"], 0, "Small animals could hide, and many ate seeds or insects that survived."),
        ],
    },
    {
        id: "dino-1", world: "dinos", kind: "assign", mode: "dino", hideDates: false, title: "Which dinosaur lived when? (1)",
        ask: "Pick a dinosaur, then tap the period it lived in.",
        story: "The Age of Dinosaurs had three periods. Dinosaurs in one period often never met those from another.",
        learned: "Triassic (252 to 201 million years ago): small early dinosaurs. Jurassic (201 to 143): giants like Stegosaurus. Cretaceous (143 to 66): T. rex and Triceratops.",
        bins: PERIOD_BINS,
        items: digItems(["eoraptor", "coelophysis", "stegosaurus", "allosaurus", "t-rex", "triceratops"]),
    },
    {
        id: "dino-2", world: "dinos", kind: "assign", mode: "dino", hideDates: false, title: "Which dinosaur lived when? (2)",
        ask: "Pick a dinosaur, then tap the period it lived in.",
        story: "Seven more. One of them has feathers and wings.",
        learned: "Archaeopteryx lived in the Jurassic. Birds are living dinosaurs, so dinosaurs never went completely extinct.",
        bins: PERIOD_BINS,
        items: digItems(["plateosaurus", "diplodocus", "archaeopteryx", "iguanodon", "spinosaurus", "velociraptor", "brachiosaurus"]),
    },
    {
        id: "dino-facts", world: "dinos", kind: "quiz", title: "Dinosaur facts",
        story: "Some famous facts about dinosaurs are surprising. Let's check them.",
        learned: "T. rex is closer to us in time than to Stegosaurus. Birds are dinosaurs. The asteroid that ended the rest was about 10 km wide and hit what is now Mexico.",
        questions: [
            q("Which is closer in time to T. rex?", ["Stegosaurus", "People living today", "Both are the same"], 1, "T. rex lived 68 to 66 million years ago. Stegosaurus lived about 150 million years ago, about 80 million years before T. rex. We are only 66 million years after it."),
            q("What are birds?", ["Living dinosaurs", "Related to bats only", "Not related to dinosaurs"], 0, "Birds are small feathered dinosaurs that survived the asteroid."),
            q("How wide was the asteroid at the end of the Cretaceous?", ["About 10 km", "About 10 m", "About 1000 km"], 0, "It left the Chicxulub crater in Mexico, which is about 180 km wide."),
        ],
    },
    {
        id: "calendar-4", world: "dinos", kind: "place", axis: "cal", win: "week", tol: 0.06,
        ids: ["dinos-appear", "end-triassic", "archaeopteryx", "asteroid"],
        title: "Calendar: the last week",
        story: "Each tick is one day in the last week of the cosmic year. Dinosaurs fit into a few days.",
        learned: "Dinosaurs show up around December 25 and the asteroid hits on December 30. All human history is in the last seconds of December 31.",
    },
    {
        id: "dig-2", world: "dinos", kind: "assign", mode: "dig", hideDates: false, title: "Dig: coal to chalk",
        ask: "Pick a fossil, then tap the rock layer where it belongs.",
        story: "These layers are higher in the column, so younger than the last ones.",
        learned: "Coal forests are in the Carboniferous. The Permian has sail-backed Dimetrodon. Then come the Triassic, the Jurassic and the Cretaceous.",
        bins: digBins(["cretaceous", "jurassic", "triassic", "permian", "carboniferous"]),
        items: digItems(["lepidodendron", "dimetrodon", "coelophysis", "brachiosaurus", "spinosaurus"]),
    },
    {
        id: "dig-3", world: "dinos", kind: "assign", mode: "dig", hideDates: false, title: "Dig: after the dinosaurs",
        ask: "Pick a fossil, then tap the rock layer where it belongs.",
        story: "The top of the column holds the age of mammals. Dig up the fossils.",
        learned: "After 66 million years ago the Paleogene brings whales and huge birds. The Neogene brings giant sharks and Lucy. The Quaternary holds the Ice Age animals.",
        bins: digBins(["quaternary", "neogene", "paleogene", "cretaceous"]),
        items: digItems(["t-rex", "gastornis", "basilosaurus", "megalodon", "lucy-fossil", "mammoth"]),
    },
    {
        id: "dig-4", world: "dinos", kind: "assign", mode: "dig", hideDates: true, title: "Dig: the whole column",
        ask: "No ages shown now. Use what you know. Pick a fossil, then tap its layer.",
        story: "The full column. The dates are hidden, so use what you have learned.",
        learned: "The whole of Earth's story fits in one column of rock. The oldest layers are at the bottom and the ice age is at the top.",
        bins: digBins(["quaternary", "neogene", "paleogene", "cretaceous", "jurassic", "triassic", "permian", "carboniferous", "devonian", "silurian", "ordovician", "cambrian", "precambrian"]),
        items: digItems(["stromatolite", "haikouichthys", "dimetrodon", "eoraptor", "archaeopteryx", "velociraptor", "titanoboa", "smilodon"]),
    },
    // ---------------------------------------------------------------- humans
    {
        id: "mammals", world: "humans", kind: "quiz", title: "Mammals and primates",
        story: "While dinosaurs ruled, small furry animals lived in their shadow. After the asteroid, they spread out.",
        learned: "The first mammals lived about 225 million years ago. Primates, with grasping hands, appeared about 55 million years ago. Our family split from chimpanzee ancestors between 5 and 8 million years ago.",
        questions: [
            q("What do mammals do that reptiles do not?", ["Feed their babies milk", "Lay eggs only", "Live in water only"], 0, "Mammals have fur and make milk. The platypus lays eggs, but it still makes milk."),
            q("What did the first mammals look like?", ["Small, furry and often active at night", "Giant and scaly", "Like birds"], 0, "Many were the size of a mouse or a cat."),
            q("When did our family split from the chimpanzee family?", ["Between 5 and 8 million years ago", "About 66 million years ago", "About 11,000 years ago"], 0, "Chimpanzees are our closest living relatives. We did not come from them. We share an ancestor."),
        ],
    },
    {
        id: "human-order", world: "humans", kind: "order", title: "The human story in order",
        ask: "Oldest at the top.",
        story: "Seven steps from the split from chimpanzees to our own species.",
        learned: "Lucy walked upright 3.2 million years ago. Oldowan tools came next, then Homo erectus, then fire, then Homo sapiens.",
        items: eventItems(["ape-split", "lucy", "oldowan", "habilis", "erectus", "fire", "sapiens"]),
        start: ["erectus", "sapiens", "ape-split", "oldowan", "fire", "lucy", "habilis"],
    },
    {
        id: "tree-1", world: "humans", kind: "assign", mode: "tree", hideDates: false, title: "Family tree puzzle (1)",
        ask: "Pick a name, then tap the branch that matches its clue.",
        story: "This tree is simplified. Scientists still argue about the branches. Read each clue, then put the right name on its branch.",
        learned: "The tree runs from an upright-walking ape, through Homo habilis and Homo erectus, to Homo sapiens.",
        bins: treeBins(["sahelanthropus", "afarensis", "habilis", "erectus", "sapiens"]),
        items: treeItems(["sahelanthropus", "afarensis", "habilis", "erectus", "sapiens"]),
    },
    {
        id: "tree-2", world: "humans", kind: "assign", mode: "tree", hideDates: false, title: "Family tree puzzle (2)",
        ask: "Pick a name, then tap the branch that matches its clue.",
        story: "Now the cousins. We were not alone for most of our story. Many human species lived at the same time.",
        learned: "At one time Homo sapiens, Neanderthals, Denisovans and Homo floresiensis were all alive. Only our species is left.",
        bins: treeBins(["afarensis", "paranthropus", "erectus", "neanderthalensis", "denisovan", "floresiensis", "sapiens"]),
        items: treeItems(["afarensis", "paranthropus", "erectus", "neanderthalensis", "denisovan", "floresiensis", "sapiens"]),
    },
    {
        id: "tools-fire", world: "humans", kind: "quiz", title: "Tools, fire and cousins",
        story: "The first people shaped stones, then learned to control fire.",
        learned: "Oldowan tools are about 2.6 million years old. Acheulean hand axes are about 1.76 million. Fire at Wonderwerk Cave is about 1 million years old. Many people today carry a little Neanderthal DNA.",
        questions: [
            q("What are Oldowan tools?", ["Simple stones with a few flakes knocked off", "Metal knives", "Bone needles"], 0, "They are about 2.6 million years old, found at Gona in Ethiopia."),
            q("What was new about the Acheulean hand axe?", ["Both sides were shaped into a teardrop", "It was made of iron", "It had a handle"], 0, "Making one needs planning and skill. It is about 1.76 million years old."),
            q("Which group is known mostly from DNA and a few bones?", ["Denisovans", "Homo sapiens", "Homo erectus"], 0, "A finger bone and a few teeth in Denisova Cave, Siberia, gave their DNA."),
            q("Why was fire useful?", ["Warmth, light, safety and cooked food", "It made stone tools", "It made rain"], 0, "Cooking makes food easier to chew and digest."),
        ],
    },
    {
        id: "calendar-5", world: "humans", kind: "place", axis: "cal", win: "day", tol: 0.03,
        ids: ["ape-split", "lucy", "erectus", "neanderthals"],
        title: "Calendar: December 31",
        story: "Zoom in on the very last day of the cosmic year. Each tick is one hour.",
        learned: "On New Year's Eve, the family splits from chimps at about 7:30 pm. Lucy lives at about 10 pm. Homo erectus appears at about 10:47 pm and Neanderthals at about 11:45 pm.",
    },
    {
        id: "calendar-6", world: "humans", kind: "place", axis: "cal", win: "hour", tol: 0.04,
        ids: ["fire", "neanderthals", "sapiens", "denisovans"],
        title: "Calendar: the last hour",
        story: "One more zoom. The last hour of the year. Each tick is ten minutes.",
        learned: "Homo sapiens arrives at about 11:48 pm. All of recorded history is in the last few seconds.",
    },
    // ---------------------------------------------------------------- ice age and first farmers
    {
        id: "sapiens-art", world: "ice", kind: "quiz", title: "Sapiens and cave art",
        story: "Our own species spreads out from Africa, and starts to paint.",
        learned: "Homo sapiens is at least 300,000 years old. Cave art dates to at least 51,200 years ago in Sulawesi. Chauvet Cave in France has paintings about 30,000 to 36,000 years old.",
        questions: [
            q("About how old is Homo sapiens?", ["At least 300,000 years", "About 11,000 years", "About 2 million years"], 0, "The oldest known fossils are from Jebel Irhoud in Morocco, about 300,000 years old."),
            q("When did a big wave of Homo sapiens leave Africa?", ["About 70,000 to 50,000 years ago", "About 5 million years ago", "About 5,000 years ago"], 0, "From there they reached Asia, Australia, Europe and later the Americas."),
            q("What did the artists of Chauvet Cave paint?", ["Lions, horses, rhinos and bears", "Cars and boats", "Dinosaurs"], 0, "They used red ochre and black charcoal."),
            q("Where is the oldest dated animal painting, from at least 51,200 years ago?", ["Sulawesi, Indonesia", "Egypt", "Mexico"], 0, "Scientists dated the rock crust that grew over the paint."),
        ],
    },
    {
        id: "stone-ages", world: "ice", kind: "assign", mode: "stone", hideDates: false, title: "Stone Age sort",
        ask: "Pick an item, then tap the Stone Age period it belongs to.",
        story: "The Stone Age has three parts. The dates change from place to place, but the order does not.",
        learned: "Palaeolithic: chipped stones, fire, cave art. Mesolithic: hunters after the ice. Neolithic: farms and villages.",
        bins: STONE_PERIODS.map((p) => ({ id: p.id, label: p.name, sub: p.sub })),
        items: stoneItems(["handaxe", "chauvet-paint", "antler", "bow", "wheat", "skara", "canoe", "gobekli"]),
    },
    {
        id: "calendar-7", world: "ice", kind: "place", axis: "cal", win: "minutes", tol: 0.025,
        ids: ["cave-art", "neanderthals-end", "chauvet", "first-farmers"],
        title: "Calendar: the last 3 minutes",
        story: "The very end of the cosmic year. Each tick is 30 seconds. One second here is about 438 years.",
        learned: "The oldest cave art is made at about 11:58 pm. Farming starts at about 11:59:35 pm. Every city, every book and every phone is in the last 25 seconds.",
    },
    {
        id: "ice-farmers", world: "ice", kind: "quiz", title: "Ice Age and first farmers",
        story: "The big ice sheets melt. People find a new way to live.",
        learned: "The ice was largest about 26,500 to 19,000 years ago. The Holocene began 11,700 years ago. The first farmers in the Fertile Crescent grew wheat and barley and kept sheep and goats.",
        questions: [
            q("What was the Last Glacial Maximum?", ["The time the ice sheets were largest", "A big comet", "The first farms"], 0, "Sea level was over 100 m lower than today. You could walk to places that are now islands."),
            q("When did the Holocene begin?", ["About 11,700 years ago", "About 300,000 years ago", "About 66 million years ago"], 0, "It is the warm period we live in now. The International Commission on Stratigraphy sets it at 11,700 years before 2000 CE."),
            q("What did the first farmers do that hunters did not?", ["Stayed in villages and grew crops", "Made cave paintings", "Made fire"], 0, "The Fertile Crescent farmers grew wheat and barley and kept sheep and goats."),
        ],
    },
    {
        id: "big-finish", world: "ice", kind: "order", title: "The whole story",
        ask: "Oldest at the top.",
        story: "One last sort. Eight moments from the whole of history.",
        learned: "Big Bang, the Sun, life, the Cambrian explosion, the asteroid, our species and the first farms. You know the whole story!",
        items: eventItems(["big-bang", "sun-forms", "first-life", "cambrian-explosion", "asteroid", "sapiens", "chauvet", "first-farmers"]),
        start: ["first-farmers", "asteroid", "big-bang", "sapiens", "first-life", "chauvet", "sun-forms", "cambrian-explosion"],
    },
];

export const levelById = (id: string): Level => {
    const l = LEVELS.find((x) => x.id === id);
    if (!l) throw new Error(`no level ${id}`);
    return l;
};
export const levelsOf = (w: WorldId) => LEVELS.filter((l) => l.world === w);
