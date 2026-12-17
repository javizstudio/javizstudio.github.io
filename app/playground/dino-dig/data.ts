// Dino Dig facts.
//
// Checked against (pages that could be opened; the museum sites below blocked automatic fetching with HTTP 403,
// so dates and sizes were cross-checked on the Wikipedia summaries, which cite the same museum and journal sources):
//   https://www.amnh.org/dinosaurs/tyrannosaurus-rex   (T. rex: sharp serrated teeth, active predator, swallowed chunks whole)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Tyrannosaurus      (69.4 to 66 million years ago, Late Cretaceous)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Triceratops        (69 to 66 million years ago, name means three-horned face)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Stegosaurus        (155 to 145 million years ago, Late Jurassic, plates and tail spikes)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Brachiosaurus      (155.6 to 145.5 Ma, 18 to 22 m long, longer front legs than back legs)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Velociraptor       (75 to 71 Ma, small dromaeosaurid, Mongolia)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Ankylosaurus       (70 to 66 Ma, armoured, name means fused or bent lizard)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Spinosaurus        (about 100 to 94 Ma, North Africa)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Diplodocus         (Late Jurassic, North America, named 1878)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Iguanodon          (130 to 120 Ma, 9 to 11 m, thumb spikes, named 1825)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Parasaurolophus    (76.5 to 73 Ma, over 9 m, hollow crest)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Eoraptor            (231 to 228 Ma, Late Triassic, one of the earliest dinosaurs)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Chicxulub_crater   (asteroid about 10 km wide, slightly over 66 million years ago)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Pterosaur          (flying reptiles, Late Triassic to end of Cretaceous)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Plesiosauria       (marine reptiles, Late Triassic to end of Cretaceous)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Dimetrodon         (Permian, about 294 to 271 Ma, a synapsid)
//   https://en.wikipedia.org/api/rest_v1/page/summary/Triassic, /Jurassic, /Cretaceous (period dates: about 252 to 201, 201 to 145, 145 to 66 Ma)
// Where sources differ the text gives a range ("about", "or more") instead of one number.
// Facts from general museum knowledge, not re-fetched here: fossils form when a buried body has its minerals replaced
// over a very long time; footprints are trace fossils; birds are living dinosaurs (theropods); deeper rock layers are usually older.

export type PeriodId = "triassic" | "jurassic" | "cretaceous";
export type Diet = "plants" | "meat" | "both";

export type Period = { id: PeriodId; name: string; from: number; to: number; color: string; blurb: string };

/** Millions of years ago, oldest first. */
export const PERIODS: Period[] = [
    { id: "triassic", name: "Triassic", from: 252, to: 201, color: "#f59e0b", blurb: "The first dinosaurs appear. They are small." },
    { id: "jurassic", name: "Jurassic", from: 201, to: 145, color: "#22c55e", blurb: "Giant long-necked dinosaurs and plated ones." },
    { id: "cretaceous", name: "Cretaceous", from: 145, to: 66, color: "#38bdf8", blurb: "Horned dinosaurs, T. rex, and the big asteroid at the end." },
];

export const ASTEROID_MYA = 66;

export type DinoId = "trex" | "triceratops" | "stegosaurus" | "brachiosaurus" | "velociraptor" | "ankylosaurus" | "spinosaurus" | "diplodocus" | "iguanodon" | "parasaurolophus";

export type Dino = {
    id: DinoId;
    name: string;
    say: string;
    period: PeriodId;
    /** Millions of years ago: [oldest, youngest] */
    mya: [number, number];
    when: string;
    diet: Diet;
    dietText: string;
    size: string;
    fun: string;
    color: string;
};

export const DINOS: Dino[] = [
    {
        id: "trex",
        name: "Tyrannosaurus rex",
        say: "tih-RAN-oh-SOR-us",
        period: "cretaceous",
        mya: [69, 66],
        when: "Late Cretaceous, about 69 to 66 million years ago",
        diet: "meat",
        dietText: "Meat. It had sharp, serrated teeth and was a strong hunter.",
        size: "About 12 m long. That is as long as a big bus. It weighed more than a big elephant.",
        fun: "Its biggest teeth, roots included, were about as long as a school ruler.",
        color: "#c2410c",
    },
    {
        id: "triceratops",
        name: "Triceratops",
        say: "try-SAIR-uh-tops",
        period: "cretaceous",
        mya: [69, 66],
        when: "Late Cretaceous, about 69 to 66 million years ago",
        diet: "plants",
        dietText: "Plants. It had a beak and cheek teeth for cutting tough leaves.",
        size: "About 8 to 9 m long. That is two cars parked nose to tail.",
        fun: "The name means three-horned face. It had one short horn on its nose and two long ones over its eyes.",
        color: "#65a30d",
    },
    {
        id: "stegosaurus",
        name: "Stegosaurus",
        say: "STEG-oh-SOR-us",
        period: "jurassic",
        mya: [155, 145],
        when: "Late Jurassic, about 155 to 145 million years ago",
        diet: "plants",
        dietText: "Plants. It had a small beak and small teeth.",
        size: "About 7 to 9 m long. That is about two cars long.",
        fun: "Its head was small for such a big body. Big plates ran along its back and spikes sat on its tail.",
        color: "#0d9488",
    },
    {
        id: "brachiosaurus",
        name: "Brachiosaurus",
        say: "BRAK-ee-oh-SOR-us",
        period: "jurassic",
        mya: [155, 145],
        when: "Late Jurassic, about 155 to 145 million years ago",
        diet: "plants",
        dietText: "Plants. It ate leaves from tall trees.",
        size: "About 18 to 22 m long. That is nearly two buses end to end. It weighed as much as many elephants.",
        fun: "Its front legs were longer than its back legs. So its back sloped up toward its shoulders.",
        color: "#7c3aed",
    },
    {
        id: "velociraptor",
        name: "Velociraptor",
        say: "veh-LOSS-ih-RAP-tor",
        period: "cretaceous",
        mya: [75, 71],
        when: "Late Cretaceous, about 75 to 71 million years ago",
        diet: "meat",
        dietText: "Meat. It hunted small animals.",
        size: "About 2 m long, and as tall as a turkey. It was much smaller than the movie version.",
        fun: "It had feathers. Scientists found little bumps on its arm bones where feathers were attached.",
        color: "#db2777",
    },
    {
        id: "ankylosaurus",
        name: "Ankylosaurus",
        say: "an-KY-loh-SOR-us",
        period: "cretaceous",
        mya: [70, 66],
        when: "Late Cretaceous, about 70 to 66 million years ago",
        diet: "plants",
        dietText: "Plants. It was low to the ground and ate low plants.",
        size: "About 6 to 8 m long. That is about as long as a small bus, but very wide.",
        fun: "Its back was covered in thick bony armour, and its tail ended in a heavy bony club.",
        color: "#a16207",
    },
    {
        id: "spinosaurus",
        name: "Spinosaurus",
        say: "SPY-no-SOR-us",
        period: "cretaceous",
        mya: [100, 94],
        when: "Late Cretaceous, about 100 to 94 million years ago",
        diet: "meat",
        dietText: "Meat, and a lot of fish. It had a long snout and cone-shaped teeth.",
        size: "About 12 to 15 m long. Scientists still argue about its exact size.",
        fun: "It had a tall sail on its back. It lived in North Africa near rivers and swamps.",
        color: "#0369a1",
    },
    {
        id: "diplodocus",
        name: "Diplodocus",
        say: "dih-PLOD-uh-kus",
        period: "jurassic",
        mya: [155, 150],
        when: "Late Jurassic, about 155 to 150 million years ago",
        diet: "plants",
        dietText: "Plants. Its thin, peg-shaped teeth stripped leaves from branches.",
        size: "About 24 to 26 m long. That is about two buses long, with a very long tail.",
        fun: "Its tail was long and thin like a whip. The name means double beam, from two-pronged bones under the tail.",
        color: "#4d7c0f",
    },
    {
        id: "iguanodon",
        name: "Iguanodon",
        say: "ig-WAH-no-don",
        period: "cretaceous",
        mya: [130, 120],
        when: "Early Cretaceous, about 130 to 120 million years ago",
        diet: "plants",
        dietText: "Plants. It had a toothless beak and grinding cheek teeth.",
        size: "About 9 to 11 m long. That is almost as long as a bus.",
        fun: "It had a sharp spike on each thumb. It was named in 1825, one of the first dinosaurs ever named.",
        color: "#b45309",
    },
    {
        id: "parasaurolophus",
        name: "Parasaurolophus",
        say: "PAR-uh-sor-OL-uh-fus",
        period: "cretaceous",
        mya: [76, 73],
        when: "Late Cretaceous, about 76 to 73 million years ago",
        diet: "plants",
        dietText: "Plants. It had a duck-like beak and many teeth for grinding.",
        size: "More than 9 m long. That is longer than two cars.",
        fun: "It had a long hollow crest on its head. Scientists think it helped make deep, loud calls.",
        color: "#e11d48",
    },
];

/** Shown on the time line only (it is not one of the ten digs) so the Triassic is not empty. */
export const EORAPTOR = {
    id: "eoraptor",
    name: "Eoraptor",
    period: "triassic" as PeriodId,
    mya: [231, 228] as [number, number],
    when: "Late Triassic, about 231 to 228 million years ago",
    fun: "One of the earliest dinosaurs. It was small and light, about the size of a fox or dog.",
};

export const dinoById = (id: string) => DINOS.find((d) => d.id === id);

// ---------- sorting animals ----------

export type GroupId = "dinosaur" | "flying" | "sea" | "other";

export type Animal = { id: string; name: string; icon: string; group: GroupId; why: string };

export const ANIMALS: Animal[] = [
    { id: "trex", name: "T. rex", icon: "🦖", group: "dinosaur", why: "T. rex walked on land on two legs. It was a dinosaur." },
    { id: "triceratops", name: "Triceratops", icon: "🦕", group: "dinosaur", why: "Triceratops walked on land. It was a dinosaur." },
    { id: "pteranodon", name: "Pteranodon", icon: "🪽", group: "flying", why: "Pteranodon was a pterosaur, a flying reptile. It was not a dinosaur." },
    { id: "pterosaur-small", name: "Little pterosaur", icon: "🦇", group: "flying", why: "Pterosaurs flew with skin wings. They were not dinosaurs." },
    { id: "plesiosaur", name: "Plesiosaur", icon: "🐢", group: "sea", why: "Plesiosaurs were sea reptiles with flippers. They were not dinosaurs." },
    { id: "ichthyosaur", name: "Ichthyosaur", icon: "🐬", group: "sea", why: "Ichthyosaurs looked like dolphins but were reptiles. They were not dinosaurs." },
    { id: "chicken", name: "Chicken", icon: "🐔", group: "dinosaur", why: "Birds are living dinosaurs. A chicken is a dinosaur." },
    { id: "sparrow", name: "Sparrow", icon: "🐦", group: "dinosaur", why: "Birds are living dinosaurs. A sparrow is a dinosaur." },
    { id: "penguin", name: "Penguin", icon: "🐧", group: "dinosaur", why: "Birds are living dinosaurs, even birds that swim. A penguin is a dinosaur." },
    { id: "crocodile", name: "Crocodile", icon: "🐊", group: "other", why: "Crocodiles are reptiles, but they are not dinosaurs." },
    { id: "mammoth", name: "Woolly mammoth", icon: "🦣", group: "other", why: "A mammoth was a mammal. It lived long after the dinosaurs." },
    { id: "dimetrodon", name: "Dimetrodon", icon: "🦎", group: "other", why: "Dimetrodon lived before the dinosaurs and was closer kin to mammals." },
];

export const animalById = (id: string) => ANIMALS.find((a) => a.id === id);

// ---------- teeth ----------

export type TeethShape = "sharp" | "flat" | "peg";

/** What a jaw full of this tooth shape most likely ate. */
export const dietFromTeeth = (shape: TeethShape): Diet => (shape === "sharp" ? "meat" : "plants");

// ---------- footprints ----------

export type Track = {
    toes: 2 | 3 | 4 | 5;
    /** one line of prints means two legs. Two lines with small front prints means four legs. */
    lines: 1 | 2;
    /** distance between two prints of the same foot, in metres */
    stride: number;
};

export const legsFromTrack = (t: Track): 2 | 4 => (t.lines === 1 ? 2 : 4);
export const countToes = (t: Track): number => t.toes;
/** A longer stride means longer legs, so a bigger animal (same kind of walk). */
export const biggestByStride = (tracks: Track[]): number => tracks.reduce((best, t, i) => (t.stride > tracks[best].stride ? i : best), 0);

// ---------- ground rules: time ----------

/** A date exactly on a border (145) counts as the older period: the Jurassic ends at 145. */
export const periodOf = (mya: number): PeriodId => (mya > 201 ? "triassic" : mya >= 145 ? "jurassic" : "cretaceous");
/** Middle of the time a dinosaur lived, in millions of years ago. */
export const midMya = (d: { mya: [number, number] }) => (d.mya[0] + d.mya[1]) / 2;
/** Gap in millions of years between the end of the older one and the start of the younger one. */
export const gapBetween = (older: { mya: [number, number] }, younger: { mya: [number, number] }) => older.mya[1] - younger.mya[0];
