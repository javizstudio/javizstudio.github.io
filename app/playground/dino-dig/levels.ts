// All levels of Dino Dig, in five worlds.

import { ANIMALS, DINOS, type DinoId, type Track, type TeethShape, dinoById, midMya } from "./data";
import type { SiteConfig, Tool } from "./dig";

export type World = { title: string; icon: string; blurb: string };

export const WORLDS: World[] = [
    { title: "Fossil School", icon: "🔍", blurb: "How fossils form, rock layers, and your tools." },
    { title: "Big Digs", icon: "🦖", blurb: "Dig up five famous dinosaurs and build them." },
    { title: "Deep Time", icon: "⏳", blurb: "Put dinosaurs on the time line. Find out about the asteroid." },
    { title: "Not Dinosaurs", icon: "🪽", blurb: "Flying reptiles, sea reptiles, and birds." },
    { title: "Be a Palaeontologist", icon: "🧑‍🔬", blurb: "Read teeth and footprints. Build mystery skeletons." },
];

export type Figure = { type: "teeth"; shape: TeethShape } | { type: "track"; tracks: Track[]; show: "toes" | "legs" | "stride" };

type Base = { id: string; world: number; title: string; story: string; learned: string };

export type QuizLevel = Base & { kind: "quiz"; figure?: Figure; question: string; options: [string, string, string]; answer: number };

export type MatchZone = { id: string; label: string; sub?: string; many: boolean };
export type MatchItem = { id: string; label: string; icon: string; zone: string; why: string };
export type MatchLevel = Base & { kind: "match"; prompt: string; zones: MatchZone[]; items: MatchItem[] };

export type DigLevel = Base & {
    kind: "dig";
    /** null: practice dig with no skeleton */
    dino: DinoId | null;
    mystery?: boolean;
    site: SiteConfig;
    tools: Tool[];
    hint: string;
};

export type BuildLevel = Base & { kind: "build"; dino: DinoId; mystery: boolean; hint: string };

export type Level = QuizLevel | MatchLevel | DigLevel | BuildLevel;

const dig = (id: string, world: number, title: string, dino: DinoId | null, story: string, site: SiteConfig, tools: Tool[], hint: string, learned: string, mystery = false): DigLevel => ({ id, world, title, kind: "dig", dino, story, site, tools, hint, learned, mystery });

const digDino = (id: DinoId, world: number, story: string, site: SiteConfig, hint: string): DigLevel => {
    const d = dinoById(id)!;
    return dig(`dig-${id}`, world, `Dig up ${d.name}`, id, story, site, ["brush", "pick"], hint, d.fun);
};

const animalItems = (ids: string[]): MatchItem[] =>
    ids.map((id) => {
        const a = ANIMALS.find((x) => x.id === id)!;
        return { id, label: a.name, icon: a.icon, zone: a.group, why: a.why };
    });

const T = (toes: Track["toes"], lines: Track["lines"], stride: number): Track => ({ toes, lines, stride });

export const LEVELS: Level[] = [
    // ---------- world 0: Fossil School ----------
    {
        id: "how-fossils-form",
        world: 0,
        title: "How a fossil forms",
        kind: "quiz",
        story: "A dinosaur dies near a river. Mud and sand cover its body quickly. Years pass, then many, many years.",
        question: "What turns a buried bone into a fossil?",
        options: ["Minerals slowly replace the bone, over a very long time", "The bone gets painted by rain", "The bone dries out in a single week"],
        answer: 0,
        learned: "Most bones rot away. A bone that is buried fast can have its minerals replaced, bit by bit, over millions of years. Then it is a fossil made of stone.",
    },
    {
        id: "rock-layers",
        world: 0,
        title: "Rock layers",
        kind: "match",
        story: "Mud and sand pile up in layers, like a sandwich. New layers land on top of old ones.",
        prompt: "Drag each layer to its place. The top is what we see first.",
        zones: [
            { id: "0", label: "Top", sub: "youngest", many: false },
            { id: "1", label: "Second", many: false },
            { id: "2", label: "Third", many: false },
            { id: "3", label: "Bottom", sub: "oldest", many: false },
        ],
        items: [
            { id: "soil", label: "Fresh soil and grass", icon: "🌱", zone: "0", why: "Soil and grass are the newest layer." },
            { id: "sand", label: "Loose sand and gravel", icon: "🏖️", zone: "1", why: "Sand came down after the rock below it." },
            { id: "shells", label: "Grey rock with sea shells", icon: "🐚", zone: "2", why: "This rock is older than the sand above it." },
            { id: "bones", label: "Deep red rock with dinosaur bones", icon: "🦴", zone: "3", why: "The deepest layer is usually the oldest." },
        ],
        learned: "Deeper layers are usually older. So fossils from a deep layer are usually older than fossils from a shallow layer.",
    },
    dig("tool-brush", 0, "Tool 1: the brush", null, "Meet your brush. It is soft and gentle. Brush the sand away to find two bones.", { bones: 2, sand: 2, rock: 0, seed: 11 }, ["brush"], "Drag over the sand. Brush it a few times to clear it all. The bumpy ground shows where bones hide.", "A brush is for soft sand. It cannot hurt a fossil, but it works slowly."),
    dig("tool-pick", 0, "Tool 2: the pick", null, "Rock is too hard for a brush. Use the pick to break the rock. Then brush the sand underneath.", { bones: 2, sand: 1, rock: 1, seed: 12 }, ["brush", "pick"], "Tap or drag with the pick on the grey rock. Then switch to the brush.", "A pick breaks hard rock. Palaeontologists use it far from the fossil."),
    dig("tool-careful", 0, "Tool 3: careful work", null, "A pick can crack a fossil when it hits bare ground close to a bone. The game warns you. Switch to the brush when you see the warning.", { bones: 3, sand: 2, rock: 1, seed: 13 }, ["brush", "pick"], "Pick the rock first. When the ground is bare near a bone, use the brush.", "Palaeontologists switch to small brushes when they get close to a fossil."),
    {
        id: "trace-fossils",
        world: 0,
        title: "Trace fossils",
        kind: "quiz",
        story: "Not every fossil is a bone. A dinosaur once walked over soft mud. The mud dried and turned to rock with the footprints still in it.",
        question: "What do we call a fossil footprint?",
        options: ["A trace fossil", "A fake fossil", "A bone fossil"],
        answer: 0,
        learned: "A trace fossil shows what an animal did, such as walking, nesting or eating. Footprints, eggs and droppings are trace fossils.",
    },

    // ---------- world 1: Big Digs ----------
    digDino("trex", 1, "Dig up a giant hunter from the end of the dinosaur age. Rock covers the bones.", { bones: 6, sand: 2, rock: 1, seed: 21 }, "Pick the rock, then brush. Take care near the bones."),
    digDino("triceratops", 1, "A three-horned plant eater lies in the hill. Its big frill is down there somewhere.", { bones: 6, sand: 2, rock: 1, seed: 22 }, "Look for the bumps in the sand. Brush them gently."),
    digDino("stegosaurus", 1, "Plates and spikes! This dinosaur is much older than the one before.", { bones: 6, sand: 2, rock: 1, seed: 23 }, "Bones are at least two squares apart. Use the pick far from them."),
    digDino("brachiosaurus", 1, "A giant with a very long neck. The bones are big and spread out.", { bones: 6, sand: 3, rock: 1, seed: 24 }, "The sand is deep here. A pick clears sand fast, but only far from bones."),
    digDino("velociraptor", 1, "A small feathered hunter from the Gobi desert. Its bones are tiny and easy to crack.", { bones: 6, sand: 2, rock: 2, seed: 25 }, "Two layers of rock. Pick them one tap at a time."),

    // ---------- world 2: Deep Time ----------
    {
        id: "timeline-periods",
        world: 2,
        title: "Three great periods",
        kind: "match",
        story: "The dinosaur age is called the Mesozoic. It has three parts: the Triassic, the Jurassic and the Cretaceous. They go in that order, oldest first.",
        prompt: "Drag each dinosaur to the period when it lived.",
        zones: [
            { id: "triassic", label: "Triassic", sub: "252 to 201 million years ago", many: true },
            { id: "jurassic", label: "Jurassic", sub: "201 to 145 million years ago", many: true },
            { id: "cretaceous", label: "Cretaceous", sub: "145 to 66 million years ago", many: true },
        ],
        items: [
            { id: "eoraptor", label: "Eoraptor", icon: "🦎", zone: "triassic", why: "Eoraptor lived in the Late Triassic, about 231 million years ago." },
            ...(["stegosaurus", "brachiosaurus", "diplodocus", "trex", "triceratops"] as DinoId[]).map((id) => {
                const d = dinoById(id)!;
                return { id, label: d.name, icon: "🦖", zone: d.period, why: `${d.name}: ${d.when}.` };
            }),
        ],
        learned: "Stegosaurus lived in the Jurassic. T. rex lived in the Cretaceous. They never met. T. rex lived about 80 million years after Stegosaurus.",
    },
    digDino("diplodocus", 2, "A very long neck and an even longer tail. The bones stretch across the whole site.", { bones: 6, sand: 3, rock: 1, seed: 31 }, "Work along the site. Brush slowly near bones."),
    digDino("iguanodon", 2, "A plant eater with thumb spikes. It was one of the first dinosaurs scientists ever named.", { bones: 6, sand: 2, rock: 2, seed: 32 }, "Two layers of rock. Pick it, then switch to the brush."),
    {
        id: "timeline-order",
        world: 2,
        title: "Who came first?",
        kind: "match",
        story: "Dinosaurs did not all live together. Some lived tens of millions of years apart.",
        prompt: "Drag the dinosaurs into order. Oldest first, youngest last.",
        zones: [
            { id: "0", label: "Oldest", many: false },
            { id: "1", label: "Second", many: false },
            { id: "2", label: "Third", many: false },
            { id: "3", label: "Youngest", many: false },
        ],
        items: (["stegosaurus", "iguanodon", "spinosaurus", "trex"] as DinoId[]).map((id, i) => {
            const d = dinoById(id)!;
            return { id, label: d.name, icon: "🦖", zone: String(i), why: `${d.name} lived ${d.when.split(", ")[1]}.` };
        }),
        learned: "Stegosaurus came first, then Iguanodon, then Spinosaurus, then T. rex. T. rex lived closer in time to us than to Stegosaurus.",
    },
    {
        id: "asteroid",
        world: 2,
        title: "The big asteroid",
        kind: "quiz",
        story: "About 66 million years ago, an asteroid about 10 km wide hit Earth near Mexico. It ended the Cretaceous.",
        question: "What happened to the big dinosaurs after the asteroid?",
        options: ["They all died out. Only the bird dinosaurs lived on", "They moved to the moon", "They all fell asleep for a while and woke up later"],
        answer: 0,
        learned: "The big dinosaurs died out about 66 million years ago. Some small feathered dinosaurs survived. Their relatives are the birds we see today.",
    },

    // ---------- world 3: Not Dinosaurs ----------
    {
        id: "sort-reptiles",
        world: 3,
        title: "Air, sea or land?",
        kind: "match",
        story: "Many animals from the dinosaur age were not dinosaurs. Pterosaurs flew. Plesiosaurs and ichthyosaurs swam. They were all reptiles.",
        prompt: "Sort the animals. Which ones were dinosaurs, and which were not?",
        zones: [
            { id: "dinosaur", label: "Dinosaur", many: true },
            { id: "flying", label: "Flying reptile", sub: "pterosaur", many: true },
            { id: "sea", label: "Sea reptile", many: true },
        ],
        items: animalItems(["trex", "triceratops", "pteranodon", "pterosaur-small", "plesiosaur", "ichthyosaur"]),
        learned: "Pterosaurs, plesiosaurs and ichthyosaurs were reptiles that lived at the same time as the dinosaurs. They were not dinosaurs.",
    },
    digDino("spinosaurus", 3, "A fish-eating giant with a tall sail. It lived in North Africa.", { bones: 6, sand: 2, rock: 2, seed: 41 }, "Pick the rock, then brush. Warnings mean a bone is near."),
    digDino("ankylosaurus", 3, "A tank of a dinosaur with a tail club. The rock here is thick.", { bones: 6, sand: 2, rock: 2, seed: 42 }, "Take it slowly. Two layers of rock cover the bones."),
    {
        id: "sort-birds",
        world: 3,
        title: "Birds are dinosaurs!",
        kind: "match",
        story: "Here is a surprise. Birds are living dinosaurs. They come from small feathered dinosaurs.",
        prompt: "Which of these are dinosaurs? Sort them.",
        zones: [
            { id: "dinosaur", label: "Dinosaur", many: true },
            { id: "other", label: "Not a dinosaur", many: true },
        ],
        items: animalItems(["chicken", "sparrow", "penguin", "crocodile", "mammoth", "dimetrodon"]),
        learned: "Birds are dinosaurs. So dinosaurs are not extinct. A chicken, a sparrow and a penguin are all dinosaurs.",
    },
    digDino("parasaurolophus", 3, "A duck-billed dinosaur with a long hollow crest. Its bones lie deep.", { bones: 6, sand: 3, rock: 2, seed: 43 }, "Deep sand and thick rock. Use the pick far from bones."),

    // ---------- world 4: Be a Palaeontologist ----------
    {
        id: "teeth-meat",
        world: 4,
        title: "Teeth clue 1",
        kind: "quiz",
        story: "You find a jaw. The teeth are long, pointed and have little saw edges.",
        figure: { type: "teeth", shape: "sharp" },
        question: "What did this animal eat?",
        options: ["Meat", "Plants", "Only rocks"],
        answer: 0,
        learned: "Sharp, pointed teeth are for tearing meat. Plant eaters usually have flat teeth.",
    },
    {
        id: "teeth-plants",
        world: 4,
        title: "Teeth clue 2",
        kind: "quiz",
        story: "You find another jaw. These teeth are flat and bumpy, like ours at the back of the mouth.",
        figure: { type: "teeth", shape: "flat" },
        question: "What did this animal eat?",
        options: ["Plants", "Meat", "Only fish"],
        answer: 0,
        learned: "Flat teeth grind tough plants. The ridges work like a grater.",
    },
    {
        id: "tracks-toes",
        world: 4,
        title: "Footprint clue 1",
        kind: "quiz",
        story: "You find a fossil footprint in the mud.",
        figure: { type: "track", tracks: [T(3, 1, 1.4)], show: "toes" },
        question: "How many toes does this footprint show?",
        options: ["Three", "Five", "Two"],
        answer: 0,
        learned: "Counting toes is the first step. Many meat-eating dinosaurs left three-toed prints.",
    },
    {
        id: "tracks-legs",
        world: 4,
        title: "Footprint clue 2",
        kind: "quiz",
        story: "Look at the whole trail. A two-legged animal leaves one line of prints. A four-legged animal leaves two lines, with small front prints and big back prints.",
        figure: { type: "track", tracks: [T(4, 2, 1.8)], show: "legs" },
        question: "How many legs did this animal walk on?",
        options: ["Four", "Two", "Six"],
        answer: 0,
        learned: "Two lines of prints with small front feet mean four legs. One line means two legs.",
    },
    {
        id: "tracks-stride",
        world: 4,
        title: "Footprint clue 3",
        kind: "quiz",
        story: "Three trails cross the same mud. Each shows the distance between prints of the same foot. Longer legs take longer steps.",
        figure: { type: "track", tracks: [T(3, 1, 0.8), T(3, 1, 3.6), T(3, 1, 1.9)], show: "stride" },
        question: "Which trail was made by the biggest animal?",
        options: ["Trail A, with short steps", "Trail B, with long steps", "Trail C, with middle steps"],
        answer: 1,
        learned: "A long stride means long legs. Long legs mean a bigger animal, if they walk the same way.",
    },
    { id: "build-mystery", world: 4, title: "Mystery skeleton 1", kind: "build", dino: "triceratops", mystery: true, story: "A crate of bones was left at the museum door. The bones are all mixed up. Can you build the skeleton?", hint: "Match each bone's shape to its outline.", learned: "Palaeontologists put skeletons together like a puzzle. The shape of each bone shows where it goes." },
    dig("dig-mystery-1", 4, "Mystery dig 1", "stegosaurus", "Dig up bones of a secret dinosaur. Build it, then name it.", { bones: 6, sand: 2, rock: 2, seed: 51 }, ["brush", "pick"], "Pick the rock, then brush the sand.", "Back plates and tail spikes are clues. They tell you which dinosaur you have.", true),
    dig("dig-mystery-2", 4, "Mystery dig 2", "parasaurolophus", "One more secret dinosaur. Look at the head when you build it.", { bones: 6, sand: 3, rock: 2, seed: 52 }, ["brush", "pick"], "Deep sand. Work from the edges of the bones.", "A hollow crest on the head is a big clue.", true),
    dig("dig-mystery-3", 4, "Mystery dig 3", "trex", "The last secret dinosaur. Check its teeth and arms.", { bones: 6, sand: 3, rock: 2, seed: 53 }, ["brush", "pick"], "Be careful. This is the last dig!", "Big sharp teeth and tiny arms point to one famous hunter.", true),
];

export const levelsInWorld = (w: number) => LEVELS.filter((l) => l.world === w);
export const levelById = (id: string) => LEVELS.find((l) => l.id === id);

// ---------- helpers used by the screens and the tests ----------

export const dinoIds = DINOS.map((d) => d.id);
export const orderOf = (ids: DinoId[]) => [...ids].sort((a, b) => midMya(dinoById(b)!) - midMya(dinoById(a)!));
