// The rules of every activity: what counts as right, what does not, and when it is finished.
import { type Activity, type Option, type Round, type Spot } from "./activities";
import { numbersFor, type Country } from "./countries";
import { dialResult } from "./phone";
import { lookOrder, nearFrom, verdictText, type Verdict } from "./road";

export type State = { done: string[] };
export type Move = { id: string; side?: string };
export type Ctx = { country: Country; verdict?: Verdict };
export type Result = { ok: boolean; why: string; state: State };

export const startState = (): State => ({ done: [] });

/** The steps of a crossing, in order. The look order depends on which side traffic uses. */
export function crossSteps(country: Country): string[] {
    return ["stop", ...lookOrder(country.side).map((d) => `look-${d}`), "listen", "go"];
}

function roundMove(rounds: Round[], state: State, move: Move, prefix = ""): Result {
    const r = state.done.length - (prefix ? 1 : 0);
    if (r < 0 || r >= rounds.length) return { ok: false, why: "That part is finished.", state };
    const opt: Option | undefined = rounds[r].options.find((x) => x.id === move.id);
    if (!opt) return { ok: false, why: "Pick one of the answers.", state };
    if (!opt.right) return { ok: false, why: opt.why, state };
    return { ok: true, why: opt.why, state: { done: [...state.done, `${r}:${opt.id}`] } };
}

/** Try one move. Wrong moves never change the state and always come with a gentle reason. */
export function attempt(a: Activity, state: State, move: Move, ctx: Ctx): Result {
    const b = a.body;
    if (isSolved(a, state, ctx)) return { ok: false, why: "This one is finished. Well done!", state };
    switch (b.kind) {
        case "choose":
            return roundMove(b.rounds, state, move);
        case "hazards": {
            const s: Spot | undefined = b.spots.find((x) => x.id === move.id);
            if (!s) return { ok: false, why: "Tap one of the things in the picture.", state };
            if (state.done.includes(s.id)) return { ok: false, why: "You found that one already.", state };
            if (!s.hazard) return { ok: false, why: s.why, state };
            return { ok: true, why: s.why, state: { done: [...state.done, s.id] } };
        }
        case "sort": {
            const it = b.items.find((x) => x.id === move.id);
            if (!it || !move.side) return { ok: false, why: "Pick one of the two boxes.", state };
            if (state.done.includes(it.id)) return { ok: false, why: "That one is sorted already.", state };
            if (it.side !== move.side) return { ok: false, why: it.why, state };
            return { ok: true, why: it.why, state: { done: [...state.done, it.id] } };
        }
        case "circle": {
            const it = b.items.find((x) => x.id === move.id);
            if (!it) return { ok: false, why: "Pick a person.", state };
            if (state.done.includes(it.id)) return { ok: false, why: "That person is in your circle already.", state };
            if (it.side !== "in") return { ok: false, why: it.why, state };
            return { ok: true, why: it.why, state: { done: [...state.done, it.id] } };
        }
        case "order": {
            const next = b.steps[state.done.length];
            const picked = b.steps.find((s) => s.id === move.id);
            if (!picked) return { ok: false, why: "Pick one of the steps.", state };
            if (state.done.includes(picked.id)) return { ok: false, why: "You used that step already.", state };
            if (picked.id !== next.id) return { ok: false, why: "Not yet. Think about what comes first.", state };
            return { ok: true, why: picked.why, state: { done: [...state.done, picked.id] } };
        }
        case "cross": {
            const seq = crossSteps(ctx.country);
            const want = seq[state.done.length];
            if (move.id === "go") {
                if (want !== "go") return { ok: false, why: "Not yet. First stop, look and listen.", state };
                const v = ctx.verdict;
                if (!v || !v.safe) return { ok: false, why: v ? verdictText(v) : "Wait and look first.", state };
                return { ok: true, why: "You looked, you waited, and you crossed safely!", state: { done: [...state.done, "go"] } };
            }
            if (move.id === want) return { ok: true, why: stepWhy(move.id), state: { done: [...state.done, move.id] } };
            if (move.id.startsWith("look-") && want.startsWith("look-")) {
                const first = nearFrom(ctx.country.side);
                return { ok: false, why: `Cars on this road come from the ${first} first. Look ${first} first, then the other way.`, state };
            }
            return { ok: false, why: want === "stop" ? "First stop at the kerb." : "Not yet. Follow the steps in order.", state };
        }
        case "phone-dial": {
            const need = b.needs[state.done.length];
            const r = dialResult(ctx.country, move.id, need);
            if (!r.ok) return { ok: false, why: r.message, state };
            return { ok: true, why: `Good. ${r.message}`, state: { done: [...state.done, need] } };
        }
        case "phone-call": {
            if (state.done.length === 0) {
                const r = dialResult(ctx.country, move.id, b.need);
                if (!r.ok) return { ok: false, why: r.message, state };
                return { ok: true, why: r.message, state: { done: ["dialled"] } };
            }
            return roundMove(b.rounds, state, move, "dialled");
        }
    }
}

function stepWhy(id: string): string {
    if (id === "stop") return "Good. We stop at the kerb, away from the road.";
    if (id === "listen") return "Good. Listening helps us hear cars we cannot see.";
    return "Good. Keep looking.";
}

/** How many right moves finish the activity */
export function needed(a: Activity, ctx: Ctx): number {
    const b = a.body;
    switch (b.kind) {
        case "choose":
            return b.rounds.length;
        case "hazards":
            return b.spots.filter((s) => s.hazard).length;
        case "sort":
            return b.items.length;
        case "circle":
            return b.items.filter((i) => i.side === "in").length;
        case "order":
            return b.steps.length;
        case "cross":
            return crossSteps(ctx.country).length;
        case "phone-dial":
            return b.needs.length;
        case "phone-call":
            return 1 + b.rounds.length;
    }
}

export function isSolved(a: Activity, state: State, ctx: Ctx): boolean {
    return state.done.length >= needed(a, ctx);
}

/** One list of moves that solves the activity (used by the tests, and for the "show me" hint) */
export function solution(a: Activity, ctx: Ctx): Move[] {
    const b = a.body;
    switch (b.kind) {
        case "choose":
            return b.rounds.map((r) => ({ id: r.options.find((x) => x.right)!.id }));
        case "hazards":
            return b.spots.filter((s) => s.hazard).map((s) => ({ id: s.id }));
        case "sort":
            return b.items.map((i) => ({ id: i.id, side: i.side }));
        case "circle":
            return b.items.filter((i) => i.side === "in").map((i) => ({ id: i.id, side: "in" }));
        case "order":
            return b.steps.map((s) => ({ id: s.id }));
        case "cross":
            return crossSteps(ctx.country).map((id) => ({ id }));
        case "phone-dial":
            return b.needs.map((n) => ({ id: numbersFor(ctx.country, n)[0].digits }));
        case "phone-call":
            return [{ id: numbersFor(ctx.country, b.need)[0].digits }, ...b.rounds.map((r) => ({ id: r.options.find((x) => x.right)!.id }))];
    }
}

/** Stars: three for no slips, two for a couple, one after that */
export function starsFor(mistakes: number): number {
    return mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1;
}

/** A small seeded shuffle so the order of cards is the same on every render */
export function shuffled<T>(items: T[], seed: number): T[] {
    const out = items.slice();
    let s = seed | 0;
    const rnd = () => {
        s = (s + 0x6d2b79f5) | 0;
        let x = Math.imul(s ^ (s >>> 15), 1 | s);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/** Where a tap lands in a hazard picture: the nearest spot whose circle holds the point */
export function spotAt(spots: Spot[], x: number, y: number): Spot | undefined {
    let best: Spot | undefined;
    let bestD = Infinity;
    for (const s of spots) {
        const d = Math.hypot(s.x - x, s.y - y);
        if (d <= s.r && d < bestD) {
            best = s;
            bestD = d;
        }
    }
    return best;
}

/** Split a label into short lines, for small chips in a picture */
export function wrap(text: string, max: number): string[] {
    const lines: string[] = [];
    let line = "";
    for (const w of text.split(" ")) {
        if (line && (line + " " + w).length > max) {
            lines.push(line);
            line = w;
        } else line = line ? line + " " + w : w;
    }
    if (line) lines.push(line);
    return lines;
}

/** A small number from a string, to seed the shuffles */
export function seedOf(text: string): number {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h | 0;
}
