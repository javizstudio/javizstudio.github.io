// Knot School levels and the pure rules that check them.
import { knotCode, tieEvents } from "./geometry";
import { knotById } from "./knots";

export type Quiz = { q: string; options: [string, string, string]; answer: number };

export type Level =
    | { kind: "learn"; id: string; world: number; title: string; knot: string; quiz: Quiz }
    | { kind: "order"; id: string; world: number; title: string; knot: string; seed: number }
    | { kind: "spot"; id: string; world: number; title: string; question: string; options: string[]; answer: string }
    | { kind: "pick"; id: string; world: number; title: string; story: string; options: string[]; answer: string; why: string }
    | { kind: "tie"; id: string; world: number; title: string; knot: string; strand?: number };

export type State =
    | { kind: "learn"; watched: boolean; answer: number | null }
    | { kind: "order"; order: number[] }
    | { kind: "spot"; pick: string | null }
    | { kind: "pick"; pick: string | null }
    | { kind: "tie"; moves: string };

export const WORLDS = [
    { icon: "🛑", title: "Stoppers", blurb: "Knots that stop a rope slipping through a hole." },
    { icon: "🔁", title: "Loops", blurb: "Fixed loops that do not slip." },
    { icon: "🔗", title: "Bends", blurb: "Join two ropes, and the classic reef or granny mix-up." },
    { icon: "🪵", title: "Hitches", blurb: "Tie a rope to a post, a ring, a tree or a cleat." },
    { icon: "👟", title: "Everyday", blurb: "Shoelaces, quick-release knots and a final test." },
];

const q = (text: string, options: [string, string, string], answer: number): Quiz => ({ q: text, options, answer });

export const LEVELS: Level[] = [
    // ---------- stoppers ----------
    { kind: "learn", id: "s1", world: 0, title: "Learn: overhand knot", knot: "overhand", quiz: q("What is the overhand knot's weak point?", ["It jams hard after a big pull", "It cannot be tied in thread", "It needs two ropes"], 0) },
    { kind: "tie", id: "s2", world: 0, title: "Tie it: overhand knot", knot: "overhand" },
    { kind: "learn", id: "s3", world: 0, title: "Learn: figure-eight stopper", knot: "figure-eight", quiz: q("Why pick a figure-eight over an overhand as a stopper?", ["It is bigger and easier to untie", "It uses less rope", "It joins two ropes"], 0) },
    { kind: "tie", id: "s4", world: 0, title: "Tie it: figure-eight", knot: "figure-eight" },
    { kind: "order", id: "s5", world: 0, title: "In order: figure-eight", knot: "figure-eight", seed: 5 },
    // ---------- loops ----------
    { kind: "learn", id: "l1", world: 1, title: "Learn: bowline", knot: "bowline", quiz: q("When can a bowline come undone?", ["When it flaps about with no load on it", "When it holds a heavy steady load", "When it gets wet"], 0) },
    { kind: "order", id: "l2", world: 1, title: "In order: bowline", knot: "bowline", seed: 11 },
    { kind: "spot", id: "l3", world: 1, title: "Spot the mistake: bowline", question: "One of these bowlines went round the tree the wrong way. Which one?", options: ["bowline", "bowline-wrong"], answer: "bowline-wrong" },
    { kind: "tie", id: "l4", world: 1, title: "Tie it: bowline", knot: "bowline" },
    { kind: "learn", id: "l5", world: 1, title: "Learn: figure-eight loop", knot: "figure-eight-loop", quiz: q("What does 'dressing' a figure-eight loop mean?", ["Laying the strands side by side with none crossing", "Adding a bow on top", "Wetting the rope first"], 0) },
    { kind: "spot", id: "l6", world: 1, title: "Spot the mistake: figure-eight loop", question: "Which figure-eight loop is badly dressed?", options: ["figure-eight-loop-wrong", "figure-eight-loop"], answer: "figure-eight-loop-wrong" },
    { kind: "learn", id: "l7", world: 1, title: "Learn: alpine butterfly", knot: "butterfly", quiz: q("What is special about the alpine butterfly?", ["You tie it in the middle of a rope, and it takes a pull in any direction", "It joins two ropes", "It slips on purpose"], 0) },
    { kind: "pick", id: "l8", world: 1, title: "Mission: climbing tie-in", story: "You are learning to climb at a wall with an instructor. You need to tie the rope into your harness.", options: ["figure-eight-loop", "bowline", "slip"], answer: "figure-eight-loop", why: "The figure-eight follow-through is the standard climbing tie-in: very secure and easy for your partner to check. Always have an instructor check it." },
    // ---------- bends ----------
    { kind: "learn", id: "b1", world: 2, title: "Learn: reef knot", knot: "reef", quiz: q("What should you NOT use a reef knot for?", ["Joining two ropes that take a load", "Tying a bandage", "Tying a parcel"], 0) },
    { kind: "spot", id: "b2", world: 2, title: "Spot the mistake: reef or granny?", question: "One of these is a granny knot. Which one?", options: ["reef", "granny"], answer: "granny" },
    { kind: "tie", id: "b3", world: 2, title: "Tie it: reef knot", knot: "reef", strand: 1 },
    { kind: "learn", id: "b4", world: 2, title: "Learn: sheet bend", knot: "sheet-bend", quiz: q("What is the sheet bend good at?", ["Joining ropes of different thickness", "Making a loop in the middle", "Stopping a rope in a pulley"], 0) },
    { kind: "pick", id: "b5", world: 2, title: "Mission: thick meets thin", story: "Your thick rope is too short. You want to add a thinner rope to it.", options: ["reef", "sheet-bend", "clove"], answer: "sheet-bend", why: "A sheet bend holds ropes of different sizes. A reef knot can spill when the ropes are different." },
    { kind: "learn", id: "b6", world: 2, title: "Learn: double fisherman's", knot: "double-fisherman", quiz: q("What is the double fisherman's main weakness?", ["It is very hard to untie after a load", "It falls apart on its own", "It only works on a post"], 0) },
    { kind: "order", id: "b7", world: 2, title: "In order: double fisherman's", knot: "double-fisherman", seed: 21 },
    // ---------- hitches ----------
    { kind: "learn", id: "h1", world: 3, title: "Learn: clove hitch", knot: "clove", quiz: q("What is true about the clove hitch?", ["It is quick, but can slip on its own", "It never slips", "It joins two ropes"], 0) },
    { kind: "spot", id: "h2", world: 3, title: "Spot the mistake: clove hitch", question: "In one clove hitch the end is not trapped. Which one?", options: ["clove", "clove-wrong"], answer: "clove-wrong" },
    { kind: "learn", id: "h3", world: 3, title: "Learn: two half hitches", knot: "two-half-hitches", quiz: q("How should the two half hitches go?", ["Both the same way round", "One each way", "One on the post, one on the ground"], 0) },
    { kind: "tie", id: "h4", world: 3, title: "Tie it: two half hitches", knot: "two-half-hitches" },
    { kind: "spot", id: "h5", world: 3, title: "Spot the mistake: half hitches", question: "Which one has the second half hitch the wrong way round?", options: ["two-half-hitches-wrong", "two-half-hitches"], answer: "two-half-hitches-wrong" },
    { kind: "learn", id: "h6", world: 3, title: "Learn: round turn and two half hitches", knot: "round-turn", quiz: q("What does the round turn do?", ["Takes the strain, so the hitches only hold the end", "Makes the knot look nice", "Lets the rope slide"], 0) },
    { kind: "pick", id: "h7", world: 3, title: "Mission: hang a hammock", story: "You want to tie your hammock rope round a tree. It must hold your weight all night.", options: ["round-turn", "slip", "clove"], answer: "round-turn", why: "A round turn and two half hitches holds a heavy load and you can untie it in the morning. A clove can slip and a slip knot lets go." },
    { kind: "learn", id: "h8", world: 3, title: "Learn: taut-line hitch", knot: "taut-line", quiz: q("Why is the taut-line hitch good for tents?", ["You can slide it to make the line tighter", "It never needs adjusting", "It joins two tents"], 0) },
    { kind: "pick", id: "h9", world: 3, title: "Mission: tent in the wind", story: "Your tent's guy line is loose and flapping. You want to tighten it round the peg and adjust it later.", options: ["overhand", "taut-line", "double-fisherman"], answer: "taut-line", why: "The taut-line hitch slides to adjust and grips when the line pulls." },
    { kind: "learn", id: "h10", world: 3, title: "Learn: trucker's hitch", knot: "truckers", quiz: q("Why does the trucker's hitch let you pull so tight?", ["The rope runs through a loop like a pulley", "The rope is thicker", "It uses two hooks"], 0) },
    { kind: "pick", id: "h11", world: 3, title: "Mission: tie down a load", story: "You need to strap a canoe tightly onto a roof rack.", options: ["truckers", "bow", "sheet-bend"], answer: "truckers", why: "The trucker's hitch works like a pulley, so you can pull the rope very tight, then lock it." },
    { kind: "learn", id: "h12", world: 3, title: "Learn: cleat hitch", knot: "cleat", quiz: q("Where do you use a cleat hitch?", ["On a cleat, on a dock or a boat", "Round a tree", "On shoelaces"], 0) },
    { kind: "pick", id: "h13", world: 3, title: "Mission: tie up the boat", story: "You have sailed into the harbour. There is a metal cleat on the dock.", options: ["timber", "cleat", "reef"], answer: "cleat", why: "The cleat hitch is quick to tie and release on a cleat, and it does not jam." },
    { kind: "learn", id: "h14", world: 3, title: "Learn: timber hitch", knot: "timber", quiz: q("When does a timber hitch let go?", ["When the pull stops", "Never", "Only when it is wet"], 0) },
    { kind: "pick", id: "h15", world: 3, title: "Mission: drag a log", story: "You want to drag a fallen log out of the path.", options: ["timber", "bowline", "slip"], answer: "timber", why: "The timber hitch grips round things while you pull and falls apart when you stop." },
    // ---------- everyday ----------
    { kind: "learn", id: "e1", world: 4, title: "Learn: shoelace bow", knot: "bow", quiz: q("Your bow twists to point along the shoe. Why?", ["It is a granny bow: the second half went the same way", "The laces are too long", "It is tied too tight"], 0) },
    { kind: "spot", id: "e2", world: 4, title: "Spot the mistake: bows", question: "Which bow is built on a granny knot?", options: ["bow", "bow-granny"], answer: "bow-granny" },
    { kind: "learn", id: "e3", world: 4, title: "Learn: slip knot", knot: "slip", quiz: q("How do you undo a slip knot?", ["Pull the end", "Cut it", "Push the loop in"], 0) },
    { kind: "pick", id: "e4", world: 4, title: "Mission: a stopper for a pulley", story: "A rope on a sailing dinghy keeps sliding out of its pulley.", options: ["figure-eight", "clove", "reef"], answer: "figure-eight", why: "A figure-eight stopper is big enough to stop at the pulley and easy to untie." },
    { kind: "pick", id: "e5", world: 4, title: "Mission: a loop for a rescue", story: "A friend fell into a shallow ditch. You throw a rope and need a fixed loop that will not tighten round them.", options: ["slip", "bowline", "clove"], answer: "bowline", why: "A bowline makes a fixed loop that will not tighten. A slip knot would squeeze. In real life, call for help too." },
    { kind: "pick", id: "e6", world: 4, title: "Mission: join two climbing slings", story: "You need to join two lengths of cord for good, and untying it is not important.", options: ["reef", "double-fisherman", "slip"], answer: "double-fisherman", why: "The double fisherman's is very secure. It is hard to untie, but that does not matter here." },
];

// ---------- seeded shuffle for "put the steps in order" ----------
function rng(seed: number) {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return (s >>> 0) / 4294967296;
    };
}

/** The steps that actually move the rope (a step that only says "pull tight" stays at the end). */
export const orderSteps = (knot: string) => knotById(knot).diagram.steps.map((s, i) => ({ i, text: s.text }));

export function shuffled(n: number, seed: number): number[] {
    const r = rng(seed);
    for (let tries = 0; tries < 50; tries++) {
        const a = Array.from({ length: n }, (_, i) => i);
        for (let i = n - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        if (a.some((v, i) => v !== i)) return a;
    }
    return Array.from({ length: n }, (_, i) => n - 1 - i);
}

/** The answers the tie game expects: one "O" or "U" for each crossing the working end makes, in order. */
export function tieAnswer(level: Level & { kind: "tie" }): string {
    const d = knotById(level.knot).diagram;
    if (level.strand === undefined) return knotCode(d);
    return tieEvents(d)
        .filter((e) => e.mover === level.strand)
        .map((e) => (e.answer === "over" ? "O" : "U"))
        .join("");
}
export const tieEventsFor = (level: Level & { kind: "tie" }) => {
    const ev = tieEvents(knotById(level.knot).diagram);
    return level.strand === undefined ? ev : ev.filter((e) => e.mover === level.strand);
};

export function startState(level: Level): State {
    switch (level.kind) {
        case "learn":
            return { kind: "learn", watched: false, answer: null };
        case "order":
            return { kind: "order", order: shuffled(orderSteps(level.knot).length, level.seed) };
        case "spot":
            return { kind: "spot", pick: null };
        case "pick":
            return { kind: "pick", pick: null };
        case "tie":
            return { kind: "tie", moves: "" };
    }
}

/** Two steps with the same picture (for example "pull tight" at the end) may swap places. */
function sameFrame(knot: string, a: number, b: number) {
    const st = knotById(knot).diagram.steps;
    return JSON.stringify(st[a].to) === JSON.stringify(st[b].to);
}

export function solved(level: Level, s: State): boolean {
    if (level.kind === "learn" && s.kind === "learn") return s.watched && s.answer === level.quiz.answer;
    if (level.kind === "order" && s.kind === "order") return s.order.length === orderSteps(level.knot).length && s.order.every((v, i) => v === i || sameFrame(level.knot, v, i));
    if (level.kind === "spot" && s.kind === "spot") return s.pick === level.answer;
    if (level.kind === "pick" && s.kind === "pick") return s.pick === level.answer;
    if (level.kind === "tie" && s.kind === "tie") return s.moves === tieAnswer(level);
    return false;
}

/** Is this next over/under move right? */
export function tieMoveOk(level: Level & { kind: "tie" }, moves: string, next: "O" | "U") {
    return tieAnswer(level)[moves.length] === next;
}

export function solutionState(level: Level): State {
    switch (level.kind) {
        case "learn":
            return { kind: "learn", watched: true, answer: level.quiz.answer };
        case "order":
            return { kind: "order", order: orderSteps(level.knot).map((_, i) => i) };
        case "spot":
            return { kind: "spot", pick: level.answer };
        case "pick":
            return { kind: "pick", pick: level.answer };
        case "tie":
            return { kind: "tie", moves: tieAnswer(level) };
    }
}

export const starsFor = (mistakes: number) => (mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);
export const SAVE_KEY = "knot-school-v1";

/** The order the 3 quiz options are shown in (fixed per level, so the right answer is not always first). */
export function quizOrder(id: string): number[] {
    let h = 7;
    for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return shuffled(3, h);
}
