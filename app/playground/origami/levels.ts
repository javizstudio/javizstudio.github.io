// Origami levels: watch and learn quizzes, put-the-steps-in-order, mountain or valley, and what an arrow means.
import type { ArrowKind } from "./builder";
import { ALL } from "./models";

export const SAVE_KEY = "origami-v1";

export type Quiz = { q: string; options: [string, string, string]; answer: number };
export type LineKind = "valley" | "mountain" | "crease";

export type Level =
    | { kind: "learn"; id: string; world: number; title: string; model: string; quiz: Quiz }
    | { kind: "order"; id: string; world: number; title: string; model: string; from: number; count: number; seed: number }
    | { kind: "lines"; id: string; world: number; title: string; question: string; lines: [LineKind, LineKind, LineKind]; answer: number }
    | { kind: "arrow"; id: string; world: number; title: string; arrow: ArrowKind; options: [string, string, string]; answer: number };

export type State =
    | { kind: "learn"; watched: boolean; answer: number | null }
    | { kind: "order"; order: number[] }
    | { kind: "lines"; pick: number | null }
    | { kind: "arrow"; pick: number | null };

export const WORLDS = [
    { icon: "📐", title: "The basic folds", blurb: "Valley, mountain, fold and unfold, and the bases." },
    { icon: "🥤", title: "First models", blurb: "A cup and two animal faces." },
    { icon: "✈️", title: "Hats, boats and planes", blurb: "Things that sail, fly and sit on your head." },
    { icon: "🦊", title: "Animals and games", blurb: "A fox, a frog and a fortune teller." },
    { icon: "🦢", title: "Big folds", blurb: "The balloon, the tulip and the crane." },
];

const q = (text: string, options: [string, string, string], answer: number): Quiz => ({ q: text, options, answer });

export const ARROW_MEANING: Partial<Record<ArrowKind, string>> = {
    valley: "Valley fold. Fold the paper towards you.",
    mountain: "Mountain fold. Fold the paper behind.",
    "fold-unfold": "Fold and unfold. Make a crease, then open it.",
    turn: "Turn the paper over.",
    squash: "Press or collapse the paper flat.",
    reverse: "Reverse fold. Push the point inside.",
    inflate: "Blow air in.",
    open: "Open it out.",
    rotate: "Turn the paper round, but do not flip it.",
};

export const LEVELS: Level[] = [
    // ---------- basics ----------
    { kind: "learn", id: "b1", world: 0, title: "Valley and mountain folds", model: "valley-mountain", quiz: q("Which line is dashed for a valley fold?", ["A line of dashes", "A line of dashes and dots", "A thin solid line"], 0) },
    { kind: "lines", id: "b2", world: 0, title: "Which line is the mountain fold?", question: "Tap the mountain fold. It is the line with dashes and dots.", lines: ["valley", "mountain", "crease"], answer: 1 },
    { kind: "lines", id: "b3", world: 0, title: "Which line is the valley fold?", question: "Tap the valley fold. It is the line made of dashes.", lines: ["mountain", "crease", "valley"], answer: 2 },
    { kind: "arrow", id: "b4", world: 0, title: "What does this arrow mean?", arrow: "valley", options: [ARROW_MEANING.valley!, ARROW_MEANING.mountain!, ARROW_MEANING.turn!], answer: 0 },
    { kind: "arrow", id: "b5", world: 0, title: "What does this arrow mean?", arrow: "fold-unfold", options: [ARROW_MEANING.valley!, ARROW_MEANING["fold-unfold"]!, ARROW_MEANING.inflate!], answer: 1 },
    { kind: "learn", id: "b6", world: 0, title: "Fold and unfold", model: "fold-unfold", quiz: q("What is left after a fold and unfold?", ["A crease", "A new corner", "Nothing at all"], 0) },
    { kind: "learn", id: "b7", world: 0, title: "The kite base", model: "kite-base", quiz: q("Where do the two edges go in a kite base?", ["To the middle line", "To the corners", "Behind the paper"], 0) },
    { kind: "arrow", id: "b8", world: 0, title: "What does this arrow mean?", arrow: "turn", options: [ARROW_MEANING.turn!, ARROW_MEANING.rotate!, ARROW_MEANING.open!], answer: 0 },
    { kind: "learn", id: "b9", world: 0, title: "The preliminary base", model: "preliminary-base", quiz: q("Where do the four corners meet in the preliminary base?", ["At the bottom point", "At the top point", "On the left"], 0) },
    { kind: "learn", id: "b10", world: 0, title: "The waterbomb base", model: "waterbomb-base", quiz: q("What shape is the waterbomb base?", ["A triangle", "A circle", "A long strip"], 0) },
    // ---------- first models ----------
    { kind: "learn", id: "c1", world: 1, title: "Paper cup", model: "cup", quiz: q("What do you do with the top point at the end?", ["Fold it down, in front and behind", "Cut it off", "Fold it up"], 0) },
    { kind: "order", id: "c2", world: 1, title: "Cup: steps in order", model: "cup", from: 0, count: 4, seed: 3 },
    { kind: "learn", id: "c3", world: 1, title: "Dog face", model: "dog", quiz: q("Which fold makes the floppy ears?", ["Folding the two top corners down", "Folding the bottom up", "Turning the paper over"], 0) },
    { kind: "learn", id: "c4", world: 1, title: "Cat face", model: "cat", quiz: q("What makes the cat's ears stand up?", ["The fold leans in, so the corner pops above the edge", "The fold is straight across", "The ears are glued"], 0) },
    { kind: "arrow", id: "c5", world: 1, title: "What does this arrow mean?", arrow: "open", options: [ARROW_MEANING.open!, ARROW_MEANING.turn!, ARROW_MEANING.mountain!], answer: 0 },
    // ---------- hats, boats, planes ----------
    { kind: "learn", id: "d1", world: 2, title: "Paper hat", model: "hat", quiz: q("What do you fold up at the bottom to make the brim?", ["The front layers, then the back layer", "The whole hat", "Only the corners"], 0) },
    { kind: "order", id: "d2", world: 2, title: "Hat: steps in order", model: "hat", from: 0, count: 5, seed: 7 },
    { kind: "learn", id: "d3", world: 2, title: "Sailboat", model: "sailboat", quiz: q("Which fold shapes the ends of the hull?", ["Mountain folds, behind", "Valley folds, in front", "Cutting"], 0) },
    { kind: "learn", id: "d4", world: 2, title: "Paper plane", model: "plane", quiz: q("Why must both wings be folded the same?", ["So the plane is balanced and flies straight", "So it looks pretty", "So it is lighter"], 0) },
    { kind: "order", id: "d5", world: 2, title: "Plane: steps in order", model: "plane", from: 0, count: 5, seed: 11 },
    { kind: "lines", id: "d6", world: 2, title: "Plane: mountain fold", question: "The plane is folded in half backwards. Which line shows that fold?", lines: ["valley", "crease", "mountain"], answer: 2 },
    { kind: "learn", id: "d7", world: 2, title: "Heart", model: "heart", quiz: q("What makes the two lobes of the heart?", ["Two corners folded over so they pop up", "Two cuts", "Two glued pieces"], 0) },
    // ---------- animals and games ----------
    { kind: "learn", id: "e1", world: 3, title: "Fox face", model: "fox", quiz: q("What makes the white cheeks?", ["Folding the lower edges in to the middle", "Drawing them", "A second paper"], 0) },
    { kind: "learn", id: "e2", world: 3, title: "Jumping frog", model: "frog", quiz: q("What makes the frog jump?", ["The Z-shaped spring at the back", "A rubber band", "The eyes"], 0) },
    { kind: "learn", id: "e3", world: 3, title: "Fortune teller", model: "fortune-teller", quiz: q("Where do all the corners go?", ["To the middle", "To the edges", "Out of the paper"], 0) },
    { kind: "order", id: "e4", world: 3, title: "Frog: steps in order", model: "frog", from: 1, count: 5, seed: 5 },
    // ---------- big folds ----------
    { kind: "learn", id: "f1", world: 4, title: "Balloon", model: "balloon", quiz: q("What do you blow into at the end?", ["The little hole at the bottom", "The top point", "Between the layers at the side"], 0) },
    { kind: "arrow", id: "f2", world: 4, title: "What does this arrow mean?", arrow: "inflate", options: [ARROW_MEANING.inflate!, ARROW_MEANING.squash!, ARROW_MEANING.valley!], answer: 0 },
    { kind: "learn", id: "f3", world: 4, title: "Tulip", model: "tulip", quiz: q("Which base does the tulip start from?", ["The waterbomb base", "The kite base", "The plane"], 0) },
    { kind: "arrow", id: "f4", world: 4, title: "What does this arrow mean?", arrow: "reverse", options: [ARROW_MEANING.turn!, ARROW_MEANING.reverse!, ARROW_MEANING.mountain!], answer: 1 },
    { kind: "learn", id: "f5", world: 4, title: "The crane", model: "crane", quiz: q("Which base does the crane start from?", ["The preliminary base", "The kite base", "A flat sheet"], 0) },
    { kind: "order", id: "f6", world: 4, title: "Crane: first steps in order", model: "crane", from: 0, count: 5, seed: 13 },
];

export const levelById = (id: string) => LEVELS.find((l) => l.id === id);
export const modelById = (id: string) => {
    const m = ALL.find((x) => x.id === id);
    if (!m) throw new Error(`unknown model ${id}`);
    return m;
};

// ---------- seeded shuffles ----------

function rng(seed: number) {
    let s = seed >>> 0 || 1;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function shuffled(n: number, seed: number): number[] {
    const r = rng(seed);
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/** A shuffle that is never the sorted order. */
export function shuffleNotSorted(n: number, seed: number): number[] {
    let a = shuffled(n, seed);
    let k = 1;
    while (a.every((v, i) => v === i)) a = shuffled(n, seed + 97 * k++);
    return a;
}

export const quizOrder = (id: string) => shuffleNotSorted(3, id.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7));

/** The steps (by index in the model) used by an order level. */
export function orderSteps(l: Level & { kind: "order" }): number[] {
    return Array.from({ length: l.count }, (_, i) => l.from + i);
}

export function startState(l: Level): State {
    switch (l.kind) {
        case "learn":
            return { kind: "learn", watched: false, answer: null };
        case "order":
            return { kind: "order", order: shuffleNotSorted(l.count, l.seed) };
        case "lines":
            return { kind: "lines", pick: null };
        case "arrow":
            return { kind: "arrow", pick: null };
    }
}

export function solved(l: Level, s: State): boolean {
    if (l.kind === "learn" && s.kind === "learn") return s.watched && s.answer === l.quiz.answer;
    if (l.kind === "order" && s.kind === "order") return s.order.every((v, i) => v === i);
    if (l.kind === "lines" && s.kind === "lines") return s.pick === l.answer;
    if (l.kind === "arrow" && s.kind === "arrow") return s.pick === l.answer;
    return false;
}

export const starsFor = (mistakes: number) => (mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);

/** The model a level unlocks in the gallery, if it is a learn level. */
export const galleryModel = (l: Level) => (l.kind === "learn" ? l.model : null);
