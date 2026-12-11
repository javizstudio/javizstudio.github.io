// Phonics Friends: sounds, words, tricky words, sentences and the level list.
//
// Checked against (teaching order of sounds and the tricky words, "Letters and Sounds" phases 2 to 3, plus the
// phase 4 style words with clusters such as frog and flag):
//  - https://www.gov.uk/government/publications/letters-and-sounds  (the official DfE pack, landing page)
//  - https://spaces.schoolspider.co.uk/uploads/561/grade/9120594_grade_file.pdf  (suggested teaching order, phase 2 sets 1 to 5)
//  - https://www.pearson.com/content/dam/one-dot-com/one-dot-com/uk/documents/ParentalEngagement/Documents/pearson-phonics-progression-chart.pdf
//    (phase 3: y z zz qu, ch sh th ng, ai ee igh oa oo; tricky words he she we me be was you they all are my her)
//  - https://www.stjohnvianneynewcastle.org/_files/ugd/872c7b_6962b579a54d4731bd0cc28bacd6c331.pdf  (phase 3 letters j v w x y z zz qu ch sh th ng)
//  - https://coleridgeprimary.net/wp-content/uploads/2015/08/Letters-and-Sounds.pdf  (tricky words list for phase 3)
//  - https://www.boorleypark.org/assets/Uploads/Progression-through-phonics.docx.pdf  (phase 2 tricky words I, no, go, to, the)
//  - http://cottonsfarm.theharmonytrust.org/serve_file/89462  (Letters and Sounds word lists, e.g. set 4: ck, e, u, r)
//
// Phase 2 sets: s a t p | i n m d | g o c k | ck e u r | h b f ff l ll ss.
// Phase 3: j v w x | y z zz qu | ch sh th ng | ai ee igh oa oo | ar or ur ow oi | ear air ure er.
// Phase 2 tricky words: the I to go no into. Phase 3 tricky words: he she we me be was you they all are my her.
// "into" is listed with phase 2 by many schools and with phase 3 in the original pack; here it comes early.
//
// Words are written with hyphens between the sounds (graphemes): "sh-i-p". The spelled word is the pieces joined.

export type Mouth = "closed" | "teethLip" | "tongueUp" | "tongueOut" | "smile" | "round" | "wide" | "mid" | "pout" | "back";

export type GraphemeInfo = {
    g: string;
    /** the keyword used for speech and pictures ("s, as in sun") */
    kw: string;
    emoji: string;
    /** the keyword split into sounds (only used to be sure a picture really does or does not have the sound) */
    kwParts: string[];
    mouth: Mouth;
};

const gi = (g: string, kw: string, emoji: string, kwParts: string, mouth: Mouth): GraphemeInfo => ({ g, kw, emoji, kwParts: kwParts.split("-"), mouth });

export const GRAPHEMES: GraphemeInfo[] = [
    gi("s", "sun", "☀️", "s-u-n", "smile"),
    gi("a", "apple", "🍎", "a-pp-l-e", "wide"),
    gi("t", "tiger", "🐯", "t-i-g-er", "tongueUp"),
    gi("p", "pig", "🐷", "p-i-g", "closed"),
    gi("i", "insect", "🐛", "i-n-s-e-c-t", "mid"),
    gi("n", "nose", "👃", "n-o-s-e", "tongueUp"),
    gi("m", "moon", "🌙", "m-oo-n", "closed"),
    gi("d", "dog", "🐶", "d-o-g", "tongueUp"),
    gi("g", "goat", "🐐", "g-oa-t", "back"),
    gi("o", "orange", "🍊", "o-r-a-n-g-e", "round"),
    gi("c", "cat", "🐱", "c-a-t", "back"),
    gi("k", "key", "🔑", "k-e-y", "back"),
    gi("ck", "duck", "🦆", "d-u-ck", "back"),
    gi("e", "egg", "🥚", "e-gg", "mid"),
    gi("u", "umbrella", "☂️", "u-m-b-r-e-ll-a", "mid"),
    gi("r", "rabbit", "🐰", "r-a-bb-i-t", "pout"),
    gi("h", "hat", "🎩", "h-a-t", "wide"),
    gi("b", "bus", "🚌", "b-u-s", "closed"),
    gi("f", "fish", "🐟", "f-i-sh", "teethLip"),
    gi("ff", "puff", "💨", "p-u-ff", "teethLip"),
    gi("l", "leaf", "🍃", "l-ea-f", "tongueUp"),
    gi("ll", "bell", "🔔", "b-e-ll", "tongueUp"),
    gi("ss", "dress", "👗", "d-r-e-ss", "smile"),
    gi("j", "jet", "✈️", "j-e-t", "pout"),
    gi("v", "van", "🚐", "v-a-n", "teethLip"),
    gi("w", "web", "🕸️", "w-e-b", "round"),
    gi("x", "box", "📦", "b-o-x", "smile"),
    gi("y", "yellow", "🟡", "y-e-ll-ow", "mid"),
    gi("z", "zebra", "🦓", "z-e-b-r-a", "smile"),
    gi("zz", "fizz", "🥤", "f-i-zz", "smile"),
    gi("qu", "queen", "👑", "qu-ee-n", "pout"),
    gi("ch", "chick", "🐥", "ch-i-ck", "pout"),
    gi("sh", "ship", "🚢", "sh-i-p", "pout"),
    gi("th", "thumb", "👍", "th-u-m-b", "tongueOut"),
    gi("ng", "ring", "💍", "r-i-ng", "back"),
    gi("ai", "rain", "🌧️", "r-ai-n", "mid"),
    gi("ee", "tree", "🌳", "t-r-ee", "smile"),
    gi("igh", "night", "🌃", "n-igh-t", "wide"),
    gi("oa", "boat", "⛵", "b-oa-t", "round"),
    gi("oo", "spoon", "🥄", "s-p-oo-n", "round"),
    gi("ar", "car", "🚗", "c-ar", "wide"),
    gi("or", "fork", "🍴", "f-or-k", "round"),
    gi("ur", "burger", "🍔", "b-ur-g-er", "mid"),
    gi("ow", "cow", "🐄", "c-ow", "wide"),
    gi("oi", "oil", "🛢️", "oi-l", "round"),
    gi("ear", "ear", "👂", "ear", "mid"),
    gi("air", "hair", "💇", "h-air", "mid"),
    gi("ure", "cure", "🩹", "c-ure", "pout"),
    gi("er", "sister", "👧", "s-i-s-t-er", "mid"),
];

export const GRAPHEME_BY_ID: Record<string, GraphemeInfo> = Object.fromEntries(GRAPHEMES.map((x) => [x.g, x]));

/** Sounds that a child cannot tell apart from a picture alone (same sound, different spelling). */
export const SAME_SOUND: Record<string, string> = { c: "k", ck: "k", ss: "s", ff: "f", ll: "l", zz: "z", er: "ur", pp: "p", gg: "g", bb: "b" };
export const soundKey = (g: string) => SAME_SOUND[g] ?? g;

export const MOUTH_TEXT: Record<Mouth, string> = {
    closed: "Lips together",
    teethLip: "Top teeth on your lip",
    tongueUp: "Tongue up behind your teeth",
    tongueOut: "Tongue between your teeth",
    smile: "Teeth together, a little smile",
    round: "Lips in a round shape",
    wide: "Mouth open wide",
    mid: "Mouth a little open",
    pout: "Lips pushed out",
    back: "Tongue at the back",
};

export type WordInfo = { word: string; parts: string[]; emoji: string };
const wd = (hyphenated: string, emoji: string): WordInfo => {
    const parts = hyphenated.split("-");
    return { word: parts.join(""), parts, emoji };
};

/** Every word with a picture that the game can show. */
export const WORD_LIST: WordInfo[] = [
    // phase 2, first sets
    wd("p-i-n", "📌"), wd("p-a-n", "🍳"), wd("m-a-p", "🗺️"), wd("t-a-p", "🚰"), wd("m-a-n", "👨"), wd("t-i-n", "🥫"),
    wd("a-n-t", "🐜"), wd("n-a-p", "😴"), wd("s-a-d", "😢"), wd("d-a-d", "🧔"),
    wd("d-o-g", "🐶"), wd("p-i-g", "🐷"), wd("c-a-t", "🐱"), wd("c-u-p", "☕"), wd("s-u-n", "☀️"), wd("n-u-t", "🥜"),
    wd("r-a-t", "🐀"), wd("p-e-n", "🖊️"), wd("n-e-t", "🥅"), wd("s-o-ck", "🧦"), wd("d-u-ck", "🦆"),
    wd("h-a-t", "🎩"), wd("b-u-s", "🚌"), wd("b-e-d", "🛏️"), wd("h-e-n", "🐔"), wd("b-a-t", "🦇"), wd("b-a-g", "👜"),
    wd("l-e-g", "🦵"), wd("b-e-ll", "🔔"), wd("d-r-e-ss", "👗"), wd("l-i-p", "👄"), wd("h-u-g", "🤗"), wd("f-r-o-g", "🐸"),
    wd("f-l-a-g", "🏁"), wd("l-o-g", "🪵"),
    // phase 3, single letters
    wd("j-e-t", "✈️"), wd("v-a-n", "🚐"), wd("w-e-b", "🕸️"), wd("b-o-x", "📦"), wd("f-o-x", "🦊"), wd("s-i-x", "6️⃣"),
    wd("w-e-t", "💧"), wd("f-i-zz", "🥤"),
    // phase 3, digraphs
    wd("sh-i-p", "🚢"), wd("ch-i-p", "🍟"), wd("f-i-sh", "🐟"), wd("r-i-ng", "💍"), wd("k-i-ng", "🤴"), wd("sh-e-ll", "🐚"),
    wd("b-a-th", "🛁"), wd("ch-i-ck", "🐥"), wd("sh-o-p", "🏪"), wd("th-u-m-b", "👍"),
    wd("r-ai-n", "🌧️"), wd("t-r-ee", "🌳"), wd("n-igh-t", "🌃"), wd("b-oa-t", "⛵"), wd("b-ee", "🐝"), wd("c-oa-t", "🧥"),
    wd("t-r-ai-n", "🚂"), wd("l-igh-t", "💡"), wd("g-oa-t", "🐐"), wd("j-ee-p", "🚙"), wd("s-n-ai-l", "🐌"),
    wd("m-oo-n", "🌙"), wd("b-oo-k", "📖"), wd("c-ar", "🚗"), wd("s-t-ar", "⭐"), wd("f-or-k", "🍴"), wd("s-p-oo-n", "🥄"),
    wd("c-or-n", "🌽"), wd("ar-m", "💪"), wd("f-ar-m", "🚜"), wd("z-oo", "🦁"), wd("s-ur-f", "🏄"),
    wd("c-ow", "🐄"), wd("ow-l", "🦉"), wd("oi-l", "🛢️"), wd("c-oi-n", "🪙"), wd("ear", "👂"), wd("h-air", "💇"), wd("ch-air", "🪑"),
    wd("s-i-s-t-er", "👧"), wd("c-l-ow-n", "🤡"), wd("f-l-ow-er", "🌸"), wd("c-ure", "🩹"),
];

export const WORDS: Record<string, WordInfo> = Object.fromEntries(WORD_LIST.map((w) => [w.word, w]));

/** Keyword words that are pictures only (never read by the child), kept for the picture look-up. */
const KEYWORD_EMOJI: Record<string, string> = Object.fromEntries(GRAPHEMES.map((x) => [x.kw, x.emoji]));
export const emojiOf = (word: string): string => WORDS[word]?.emoji ?? KEYWORD_EMOJI[word] ?? "❓";

/** Tricky words: they cannot be sounded out with the sounds taught so far. */
export const TRICKY_WORDS = ["the", "I", "to", "go", "no", "into", "he", "she", "we", "me", "be", "was", "you", "they", "all", "are", "my", "her"];

// ---------- sentences ----------
/** What a picture shows, and what the question asks. One word means "Is it the X?", two words mean "Is the X on the Y?". */
export type Claim = [string] | [string, string];
export type SentenceItem = { scene: Claim; claim: Claim; text: string; answer: boolean };

const sentence = (scene: Claim, claim: Claim): SentenceItem => ({
    scene,
    claim,
    text: claim.length === 1 ? `Is it the ${claim[0]}?` : `Is the ${claim[0]} on the ${claim[1]}?`,
    answer: scene.length === claim.length && scene.every((w, i) => w === claim[i]),
});

export const SENTENCES_1: SentenceItem[] = [
    sentence(["cat", "log"], ["cat", "log"]),
    sentence(["dog", "bed"], ["dog", "bed"]),
    sentence(["pig", "bus"], ["pig", "log"]),
    sentence(["hen", "pan"], ["dog", "pan"]),
    sentence(["rat", "log"], ["rat", "log"]),
    sentence(["cat", "bed"], ["cat", "bus"]),
];
export const SENTENCES_2: SentenceItem[] = [
    sentence(["chick", "ship"], ["chick", "ship"]),
    sentence(["duck", "boat"], ["duck", "boat"]),
    sentence(["fish", "tree"], ["fish", "bath"]),
    sentence(["goat", "shell"], ["bee", "shell"]),
    sentence(["snail", "tree"], ["snail", "tree"]),
    sentence(["ring"], ["ring"]),
    sentence(["king"], ["fish"]),
    sentence(["bee", "bath"], ["bee", "boat"]),
];
export const SENTENCES_3: SentenceItem[] = [
    sentence(["cow", "car"], ["cow", "car"]),
    sentence(["owl", "chair"], ["owl", "chair"]),
    sentence(["clown", "spoon"], ["clown", "book"]),
    sentence(["sister", "farm"], ["sister", "farm"]),
    sentence(["star"], ["star"]),
    sentence(["moon"], ["spoon"]),
    sentence(["cow", "chair"], ["owl", "chair"]),
    sentence(["flower"], ["flower"]),
];

// ---------- levels ----------
export type Kind = "letters" | "blend" | "build" | "tricky" | "sentence";
export type Level = {
    id: string;
    title: string;
    world: number;
    kind: Kind;
    /** sounds taught for the first time in this level */
    teach?: string[];
    words?: string[];
    tricky?: string[];
    sentences?: SentenceItem[];
};

export const WORLDS = [
    { title: "Sunny Start", friend: "🐥", color: "#f59e0b" },
    { title: "Cosy Farm", friend: "🐮", color: "#16a34a" },
    { title: "Busy Town", friend: "🐻", color: "#ea580c" },
    { title: "Zippy Zoo", friend: "🦓", color: "#7c3aed" },
    { title: "Shiny Shore", friend: "🐙", color: "#0891b2" },
    { title: "Rainy Woods", friend: "🐸", color: "#059669" },
    { title: "Star Hill", friend: "🦉", color: "#4f46e5" },
    { title: "Flower Garden", friend: "🦋", color: "#db2777" },
];

const L = (id: string, title: string, world: number, teach: string): Level => ({ id, title, world, kind: "letters", teach: teach.split(" ") });
const B = (id: string, title: string, world: number, words: string): Level => ({ id, title, world, kind: "blend", words: words.split(" ") });
const S = (id: string, title: string, world: number, words: string): Level => ({ id, title, world, kind: "build", words: words.split(" ") });
const T = (id: string, title: string, world: number, tricky: string): Level => ({ id, title, world, kind: "tricky", tricky: tricky.split(" ") });
const R = (id: string, title: string, world: number, sentences: SentenceItem[]): Level => ({ id, title, world, kind: "sentence", sentences });

export const LEVELS: Level[] = [
    L("l-satp", "s a t p", 0, "s a t p"),
    L("l-inmd", "i n m d", 0, "i n m d"),
    B("b-1", "Blend: pin, map, nap", 0, "pin pan map tap man tin ant nap sad dad"),
    T("t-1", "Tricky: the I to go no into", 0, "the I to go no into"),
    L("l-gock", "g o c k", 1, "g o c k"),
    L("l-ckeur", "ck e u r", 1, "ck e u r"),
    B("b-2", "Blend: dog, cup, sock", 1, "dog pig cat cup sun nut rat pen net sock duck"),
    S("s-1", "Build: cat, dog, duck", 1, "cat dog pin sun pig pen sock duck"),
    L("l-hbf", "h b f", 2, "h b f"),
    L("l-fflls", "ff l ll ss", 2, "ff l ll ss"),
    B("b-3", "Blend: hat, bus, frog", 2, "hat bus bed hen bat bag leg bell dress lip hug frog flag"),
    S("s-2", "Build: bus, bell, frog", 2, "bus hat bell dress frog flag bed leg"),
    R("r-1", "Read: Is the cat on the log?", 2, SENTENCES_1),
    L("l-jvwx", "j v w x", 3, "j v w x"),
    L("l-yzzzqu", "y z zz qu", 3, "y z zz qu"),
    B("b-4", "Blend: jet, van, box", 3, "jet van web box fox six wet fizz"),
    L("l-chshthng", "ch sh th ng", 4, "ch sh th ng"),
    B("b-5", "Blend: ship, chip, ring", 4, "ship chip fish ring king shell bath chick shop thumb"),
    S("s-3", "Build: ship, chip, fish", 4, "ship chip fish ring king shell bath chick"),
    L("l-aieeighoa", "ai ee igh oa", 5, "ai ee igh oa"),
    B("b-6", "Blend: rain, tree, night", 5, "rain tree night boat bee coat train light goat jeep snail"),
    S("s-4", "Build: rain, night, boat", 5, "rain tree night boat train light snail coat"),
    T("t-2", "Tricky: he she we me be", 5, "he she we me be"),
    T("t-3", "Tricky: was you they all are my her", 5, "was you they all are my her"),
    R("r-2", "Read: Is the duck on the boat?", 5, SENTENCES_2),
    L("l-ooarorur", "oo ar or ur", 6, "oo ar or ur"),
    B("b-7", "Blend: moon, car, fork", 6, "moon book car star fork spoon corn arm farm zoo surf"),
    S("s-5", "Build: car, star, spoon", 6, "car star fork spoon farm book corn surf"),
    L("l-owoiearairureer", "ow oi ear air ure er", 7, "ow oi ear air ure er"),
    B("b-8", "Blend: cow, owl, chair", 7, "cow owl oil coin ear hair chair sister clown flower cure"),
    S("s-6", "Build: cow, chair, clown", 7, "cow owl oil chair clown flower sister coin"),
    R("r-3", "Read: Is the cow on the car?", 7, SENTENCES_3),
];

/** Sounds that the child knows once they have finished level `index`. */
export function taughtAt(index: number): string[] {
    const out: string[] = [];
    for (let i = 0; i <= index && i < LEVELS.length; i++) out.push(...(LEVELS[i].teach ?? []));
    return out;
}

/** Tricky words that the child knows once they have finished level `index`. */
export function trickyAt(index: number): string[] {
    const out: string[] = [];
    for (let i = 0; i <= index && i < LEVELS.length; i++) out.push(...(LEVELS[i].tricky ?? []));
    return out;
}
