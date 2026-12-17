// Checking answers, stars, and the time passport. No React in here, so it can be tested with `npx tsx`.
import { ERAS, eventById, rangeOf, type EraId } from "./data";
import { sameTime, toLine, yearsBetween } from "./dates";
import { LEVELS, levelsOf, type Level } from "./levels";

export type Answer =
    | { kind: "place"; at: Record<string, number> }
    | { kind: "order"; ids: string[] }
    | { kind: "chain"; order: number[] }
    | { kind: "quiz"; picks: number[] }
    | { kind: "number"; values: (number | null)[] }
    | { kind: "same"; pick: string | null }
    | { kind: "sort"; bins: Record<string, string> }
    | { kind: "judge"; says: Record<number, boolean> };

export type Grade = { ok: boolean; right: number; total: number };

const yearOf = (v: string | number) => (typeof v === "string" ? eventById(v).year : v);

/** The correct answer to one "how many years" question */
export const expectedYears = (from: string | number, to: string | number) => yearsBetween(yearOf(from), yearOf(to));

/** Where the answer starts: nothing placed, a muddled order, nothing picked. */
export const startAnswer = (l: Level): Answer => {
    switch (l.kind) {
        case "place": return { kind: "place", at: {} };
        case "order": return { kind: "order", ids: [...l.start] };
        case "chain": return { kind: "chain", order: [...l.start] };
        case "quiz": return { kind: "quiz", picks: l.questions.map(() => -1) };
        case "number": return { kind: "number", values: l.questions.map(() => null) };
        case "same": return { kind: "same", pick: null };
        case "sort": return { kind: "sort", bins: {} };
        case "judge": return { kind: "judge", says: {} };
    }
};

/** Oldest first. Ties keep a stable order. */
export const sortedByDate = (ids: string[]) => [...ids].sort((a, b) => toLine(eventById(a).year) - toLine(eventById(b).year));

export const grade = (l: Level, a: Answer): Grade => {
    let right = 0;
    let total = 0;
    if (l.kind === "place" && a.kind === "place") {
        total = l.ids.length;
        for (const id of l.ids) {
            const at = a.at[id];
            if (at !== undefined && Math.abs(toLine(at) - toLine(eventById(id).year)) <= l.tol) right++;
        }
    } else if (l.kind === "order" && a.kind === "order") {
        const want = sortedByDate(l.ids);
        total = want.length;
        right = a.ids.length === total ? want.filter((id, i) => a.ids[i] === id).length : 0;
    } else if (l.kind === "chain" && a.kind === "chain") {
        total = l.steps.length;
        right = a.order.length === total ? a.order.filter((n, i) => n === i).length : 0;
    } else if (l.kind === "quiz" && a.kind === "quiz") {
        total = l.questions.length;
        right = l.questions.filter((q, i) => a.picks[i] === q.answer).length;
    } else if (l.kind === "number" && a.kind === "number") {
        total = l.questions.length;
        right = l.questions.filter((q, i) => a.values[i] === expectedYears(q.from, q.to)).length;
    } else if (l.kind === "same" && a.kind === "same") {
        total = 1;
        right = a.pick === l.answer ? 1 : 0;
    } else if (l.kind === "sort" && a.kind === "sort") {
        total = l.items.length;
        right = l.items.filter((it) => a.bins[it.id] === it.bin).length;
    } else if (l.kind === "judge" && a.kind === "judge") {
        total = l.claims.length;
        right = l.claims.filter((c, i) => a.says[i] === c.fact).length;
    } else {
        total = 1;
    }
    return { ok: total > 0 && right === total, right, total };
};

export const check = (l: Level, a: Answer) => grade(l, a).ok;

/** A correct answer, built from the level data. Used by tests and by nothing else. */
export const solutionAnswer = (l: Level): Answer => {
    switch (l.kind) {
        case "place": return { kind: "place", at: Object.fromEntries(l.ids.map((id) => [id, eventById(id).year])) };
        case "order": return { kind: "order", ids: sortedByDate(l.ids) };
        case "chain": return { kind: "chain", order: l.steps.map((_, i) => i) };
        case "quiz": return { kind: "quiz", picks: l.questions.map((q) => q.answer) };
        case "number": return { kind: "number", values: l.questions.map((q) => expectedYears(q.from, q.to)) };
        case "same": return { kind: "same", pick: l.answer };
        case "sort": return { kind: "sort", bins: Object.fromEntries(l.items.map((it) => [it.id, it.bin])) };
        case "judge": return { kind: "judge", says: Object.fromEntries(l.claims.map((c, i) => [i, c.fact])) };
    }
};

/** Do the dates of two events fall at about the same time? */
export const happenedTogether = (a: string, b: string, slack: number) => sameTime(rangeOf(eventById(a)), rangeOf(eventById(b)), slack);

/** Is the "closer to" claim true: `anchor` is nearer in time to `near` than to `far`? */
export const closerTo = (anchor: string, near: string, far: string) => {
    const y = eventById(anchor).year;
    return Math.abs(yearsBetween(y, eventById(near).year)) < Math.abs(yearsBetween(y, eventById(far).year));
};

// ---------- progress, stars, stamps ----------
export type Progress = { done: Record<string, number>; visited: EraId[]; sound: boolean };
export const emptyProgress = (): Progress => ({ done: {}, visited: [], sound: true });

export const starsFor = (tries: number) => (tries <= 1 ? 3 : tries <= 3 ? 2 : 1);

/** Read a saved game safely. Anything odd is dropped. */
export const parseProgress = (raw: string | null): Progress => {
    const out = emptyProgress();
    if (!raw) return out;
    try {
        const o = JSON.parse(raw) as Partial<Progress>;
        const ids = new Set(LEVELS.map((l) => l.id));
        for (const [k, v] of Object.entries(o.done ?? {})) if (ids.has(k) && typeof v === "number" && v >= 1 && v <= 3) out.done[k] = v;
        out.visited = (Array.isArray(o.visited) ? o.visited : []).filter((e): e is EraId => ERAS.some((x) => x.id === e));
        out.sound = o.sound !== false;
    } catch {
        /* a broken save starts fresh */
    }
    return out;
};

export type Stamp = { id: string; name: string; emoji: string; about: string; earned: (p: Progress) => boolean };

const allDone = (p: Progress, ids: string[]) => ids.every((id) => p.done[id]);

export const STAMPS: Stamp[] = [
    ...ERAS.map((e) => ({ id: `era-${e.id}`, name: e.stamp, emoji: e.emoji, about: `Finish every activity in "${e.name}".`, earned: (p: Progress) => allDone(p, levelsOf(e.id).map((l) => l.id)) })),
    { id: "myth-buster", name: "Myth Buster", emoji: "🕵️", about: "Finish all four fact or myth games.", earned: (p) => allDone(p, LEVELS.filter((l) => l.kind === "judge").map((l) => l.id)) },
    { id: "date-detective", name: "Date Detective", emoji: "🔎", about: "Finish the century and how-many-years games.", earned: (p) => allDone(p, ["classical-century", "china-century", "exploration-century", "classical-number", "modern-number", "digital-number"]) },
    { id: "time-traveller", name: "Time Traveller", emoji: "🧭", about: "Visit all thirteen eras.", earned: (p) => ERAS.every((e) => p.visited.includes(e.id)) },
];

export const earnedStamps = (p: Progress) => STAMPS.filter((s) => s.earned(p)).map((s) => s.id);
