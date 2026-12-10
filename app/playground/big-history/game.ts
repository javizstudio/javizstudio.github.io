// Checking answers, stars and saved progress for Big History. No React in here, so it can be tested with `npx tsx`.
import { agoToDay, calDayAt, calPos, calWindow, formatAgo, formatDay, logAgoAt, logPos, logWindow } from "./calendar";
import { CREATURES, LAYERS, eventById } from "./data";
import { LEVELS, WORLDS, type AssignLevel, type Level, type OrderLevel, type PlaceLevel, type WorldId } from "./levels";

export type Answer =
    | { kind: "quiz"; picks: number[] }
    | { kind: "order"; ids: string[] }
    | { kind: "place"; at: Record<string, number> }
    | { kind: "assign"; put: Record<string, string> };

export type Grade = { ok: boolean; right: number; total: number };

/** Where the player starts: nothing picked, a muddled order, nothing placed, nothing dug up. */
export const startAnswer = (l: Level): Answer => {
    switch (l.kind) {
        case "quiz": return { kind: "quiz", picks: l.questions.map(() => -1) };
        case "order": return { kind: "order", ids: [...l.start] };
        case "place": return { kind: "place", at: {} };
        case "assign": return { kind: "assign", put: {} };
    }
};

/** Oldest first. */
export const correctOrder = (l: OrderLevel): string[] => [...l.items].sort((a, b) => b.ago - a.ago).map((i) => i.id);

/** The true place (0 to 1) of an event on a place level's line. */
export const truePos = (l: PlaceLevel, id: string): number => {
    const ago = eventById(id).ago;
    return l.axis === "cal" ? calPos(calWindow(l.win), agoToDay(ago)) : logPos(logWindow(l.win), ago);
};

/** What a slider position means: a date for the calendar, "years ago" for the log line. */
export const readout = (l: PlaceLevel, pos: number): string => {
    if (l.axis === "cal") {
        const w = calWindow(l.win);
        return formatDay(calDayAt(w, pos), w.detail);
    }
    return formatAgo(logAgoAt(logWindow(l.win), pos));
};

export const placeOk = (l: PlaceLevel, id: string, pos: number | undefined): boolean => pos !== undefined && Math.abs(pos - truePos(l, id)) <= l.tol + 1e-9;

/** Does the player's drop of one card on one bin match? Used for instant feedback. */
export const assignOk = (l: AssignLevel, itemId: string, binId: string): boolean => l.items.find((i) => i.id === itemId)?.bin === binId;

export const grade = (l: Level, a: Answer): Grade => {
    let right = 0;
    let total = 0;
    if (l.kind === "quiz" && a.kind === "quiz") {
        total = l.questions.length;
        right = l.questions.filter((qq, i) => a.picks[i] === qq.answer).length;
    } else if (l.kind === "order" && a.kind === "order") {
        const want = correctOrder(l);
        total = want.length;
        right = a.ids.length === total ? want.filter((id, i) => a.ids[i] === id).length : 0;
    } else if (l.kind === "place" && a.kind === "place") {
        total = l.ids.length;
        right = l.ids.filter((id) => placeOk(l, id, a.at[id])).length;
    } else if (l.kind === "assign" && a.kind === "assign") {
        total = l.items.length;
        right = l.items.filter((it) => a.put[it.id] === it.bin).length;
    } else {
        total = 1;
    }
    return { ok: total > 0 && right === total, right, total };
};

export const solved = (l: Level, a: Answer) => grade(l, a).ok;

/** The answer that passes the level. */
export const solutionAnswer = (l: Level): Answer => {
    switch (l.kind) {
        case "quiz": return { kind: "quiz", picks: l.questions.map((qq) => qq.answer) };
        case "order": return { kind: "order", ids: correctOrder(l) };
        case "place": return { kind: "place", at: Object.fromEntries(l.ids.map((id) => [id, truePos(l, id)])) };
        case "assign": return { kind: "assign", put: Object.fromEntries(l.items.map((it) => [it.id, it.bin])) };
    }
};

/** Stars from the number of mistakes. A mistake is a wrong check, or a card dropped in the wrong place. */
export const starsFor = (l: Level, mistakes: number): number => {
    const limits = l.kind === "assign" ? [1, 4] : l.kind === "quiz" ? [1, 3] : [1, 3];
    return mistakes <= limits[0] ? 3 : mistakes <= limits[1] ? 2 : 1;
};

// ---------- saved progress ----------
export type Progress = { done: Record<string, number>; sound: boolean };
export const emptyProgress = (): Progress => ({ done: {}, sound: false });

export const parseProgress = (raw: string | null): Progress => {
    const out = emptyProgress();
    if (!raw) return out;
    try {
        const v = JSON.parse(raw) as unknown;
        if (!v || typeof v !== "object") return out;
        const o = v as { done?: unknown; sound?: unknown };
        if (o.sound === true) out.sound = true;
        if (o.done && typeof o.done === "object") {
            for (const l of LEVELS) {
                const s = (o.done as Record<string, unknown>)[l.id];
                if (typeof s === "number" && Number.isInteger(s) && s >= 1 && s <= 3) out.done[l.id] = s;
            }
        }
    } catch {
        return emptyProgress();
    }
    return out;
};

export const totalStars = (p: Progress) => Object.values(p.done).reduce((a, b) => a + b, 0);
export const worldStars = (p: Progress, w: WorldId) => LEVELS.filter((l) => l.world === w).reduce((a, l) => a + (p.done[l.id] ?? 0), 0);
export const worldDone = (p: Progress, w: WorldId) => LEVELS.filter((l) => l.world === w && p.done[l.id]).length;
export const MAX_STARS = LEVELS.length * 3;
export const worldName = (w: WorldId) => WORLDS.find((x) => x.id === w)!.name;

/** A friendly reason why a card does not go in a bin. Says only older or younger, never the answer itself. */
export const hintFor = (l: AssignLevel, itemId: string, binId: string): string => {
    if (l.mode === "dig" || l.mode === "dino") {
        const c = CREATURES.find((x) => x.id === itemId);
        const layer = LAYERS.find((x) => x.id === binId);
        if (c && layer) {
            if (c.lo >= layer.from) return `${c.name} is older than the ${layer.name} rock. ${l.mode === "dig" ? "Dig lower." : "Try an earlier period."}`;
            if (c.hi <= layer.to) return `${c.name} is younger than the ${layer.name} rock. ${l.mode === "dig" ? "Dig higher." : "Try a later period."}`;
            return `${c.name} does not fit in the ${layer.name} rock.`;
        }
    }
    if (l.mode === "tree") return "Check the dates and the clue on that branch.";
    return "Not that one. Try another.";
};
