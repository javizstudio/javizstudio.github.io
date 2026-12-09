// Checking an answer: is it right, and if not, what friendly hint fits the mistake? (no React here)
import { equal, fromMixed, isSimplest, type Frac, type Mixed } from "./fraction";
import type { Input, Question } from "./generators";

export type Verdict = { ok: boolean; hint?: string };

const isFrac = (x: Input): x is Frac => typeof x === "object" && x !== null && !Array.isArray(x) && "n" in x && "d" in x && !("w" in x);
const isMixed = (x: Input): x is Mixed => typeof x === "object" && x !== null && !Array.isArray(x) && "w" in x;

function sameInput(a: Input, b: Input): boolean {
    if (typeof a === "number" || typeof b === "number") return a === b;
    if (a === null || b === null) return false;
    if (Array.isArray(a) || Array.isArray(b)) return false;
    if (isMixed(a) && isMixed(b)) return a.w === b.w && a.n === b.n && a.d === b.d;
    if (isFrac(a) && isFrac(b)) return a.n === b.n && a.d === b.d;
    return false;
}

const trapHint = (q: Question, input: Input): string | undefined => q.traps?.find((t) => sameInput(t.when, input))?.why;
const wholeNumber = (x: number) => Number.isInteger(x) && x >= 0;

/** Check what the player handed in. */
export function check(q: Question, input: Input): Verdict {
    const a = q.answer;
    const none: Verdict = { ok: false, hint: "Pick or type an answer first." };
    if (input === null) return none;
    switch (a.kind) {
        case "choice": {
            if (typeof input !== "number" || !a.choices[input]) return none;
            return input === a.correct ? { ok: true } : { ok: false, hint: a.choices[input].why ?? "Not this one. Look again." };
        }
        case "number": {
            if (typeof input !== "number" || !Number.isFinite(input)) return none;
            if (input === a.value) return { ok: true };
            return { ok: false, hint: trapHint(q, input) ?? (input > a.value ? "That is too big. Try again." : "That is too small. Try again.") };
        }
        case "fraction": {
            if (!isFrac(input)) return none;
            if (!wholeNumber(input.n) || !Number.isInteger(input.d) || input.d < 1) return { ok: false, hint: "Use whole numbers. The bottom number cannot be 0." };
            const trap = trapHint(q, input);
            if (equal(input, a.value)) {
                if (a.simplest && !isSimplest(input)) return { ok: false, hint: "Right amount! Now write it with smaller numbers: divide the top and the bottom by the same number." };
                return { ok: true };
            }
            if (trap) return { ok: false, hint: trap };
            if (input.n === a.value.d && input.d === a.value.n) return { ok: false, hint: "The top number counts the slices we mean. The bottom number counts all the equal slices in the whole." };
            return { ok: false, hint: "Not quite. Check the top number and the bottom number." };
        }
        case "mixed": {
            if (!isMixed(input)) return none;
            if (!wholeNumber(input.w) || !wholeNumber(input.n) || !Number.isInteger(input.d) || input.d < 1) return { ok: false, hint: "Use whole numbers. The bottom number cannot be 0." };
            if (input.n >= input.d) return { ok: false, hint: "The fraction part must be smaller than 1 whole. Take out the whole pizzas first." };
            if (!equal(fromMixed(input), fromMixed(a.value))) return { ok: false, hint: "Not quite. Count the whole pizzas first, then the slices left over." };
            return { ok: true };
        }
        case "shade": {
            if (!Array.isArray(input)) return none;
            const count = new Set(input).size;
            if (count === a.count) return { ok: true };
            return { ok: false, hint: `You coloured ${count} ${count === 1 ? "slice" : "slices"}. The order needs ${a.count}.` };
        }
        case "cut": {
            if (typeof input !== "number") return none;
            if (input === a.parts) return { ok: true };
            return { ok: false, hint: input === 1 ? "The pizza is not cut yet. Move the cutter." : `You cut ${input} equal slices. The order needs ${a.parts}.` };
        }
        case "tick": {
            if (typeof input !== "number") return none;
            if (input === a.correct) return { ok: true };
            const den = q.visual?.t === "line" ? q.visual.den : 1;
            return { ok: false, hint: `That mark is ${input}/${den}. Count ${a.correct} steps from 0.` };
        }
    }
}

/** What the player has handed in before they have done anything. */
export function startInput(q: Question): Input {
    switch (q.answer.kind) {
        case "shade":
            return [];
        case "cut":
            return 1;
        default:
            return null;
    }
}

/** An input that is right (for the tests and for showing the answer). */
export function solve(q: Question): Input {
    const a = q.answer;
    switch (a.kind) {
        case "choice":
            return a.correct;
        case "number":
            return a.value;
        case "fraction":
            return a.value;
        case "mixed":
            return a.value;
        case "shade":
            return Array.from({ length: a.count }, (_, i) => i);
        case "cut":
            return a.parts;
        case "tick":
            return a.correct;
    }
}
