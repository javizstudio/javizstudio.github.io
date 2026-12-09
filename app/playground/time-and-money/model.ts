// The shape of a question, and the one place that decides whether an answer is right.
import { isClockSet } from "./clock";
import { fewestCounts, piecesOf, totalOf, type Counts, type CurrencyId } from "./money";

export type Choice = { text: string; coin?: number };

/** Something to look at above the answer. */
export type Scene =
    | { t: "clock"; total: number }
    | { t: "timeline"; start: number; dur: number; end?: number; show: "end" | "dur" | "start" }
    | { t: "calendar"; year: number; month: number; pick?: boolean }
    | { t: "shop"; items: ShopItem[]; paid?: number; change?: Counts; changeText?: string }
    | { t: "pile"; counts: Counts }
    | { t: "coin"; value: number }
    | { t: "big"; text: string };

export type ShopItem = { emoji: string; name: string; price: number };
export type PicnicItem = { id: string; emoji: string; name: string; price: number };

export type Answer =
    | { k: "choice"; choices: Choice[]; correct: number }
    /** Drag the hands. The minute hand jumps in steps of `minuteSnap` minutes. */
    | { k: "clock"; target: number; start: number; minuteSnap: number }
    /** Type a time on the keypad. mode "12" ignores am and pm, mode "24" needs the exact hour. */
    | { k: "time"; h: number; m: number; mode: "12" | "24" }
    /** Type a whole number */
    | { k: "count"; value: number; unit?: string }
    /** Type an amount of money like a till: digits shift in from the right */
    | { k: "till"; value: number }
    /** Build an amount from coins and notes. If `fewest`, it must also use the fewest pieces. */
    | { k: "build"; target: number; allowed: number[]; fewest: boolean; min: number; where: "purse" | "counter" }
    | { k: "order"; items: { id: string; label: string; time?: string }[]; correct: string[] }
    | { k: "picnic"; groups: { name: string; items: PicnicItem[] }[]; budget: number }
    | { k: "date"; correct: number };

export type Question = {
    id: string;
    level: string;
    currency: CurrencyId;
    prompt: string;
    scene?: Scene;
    answer: Answer;
    /** Shown when the child could not find the answer */
    explain: string;
};

export type Response =
    | { k: "choice"; index: number }
    | { k: "clock"; total: number }
    | { k: "time"; h: number; m: number }
    | { k: "count"; value: number }
    | { k: "till"; value: number }
    | { k: "build"; counts: Counts }
    | { k: "order"; ids: string[] }
    | { k: "picnic"; ids: string[] }
    | { k: "date"; day: number };

export type Verdict = { ok: boolean; note?: string };

export function check(q: Question, r: Response): Verdict {
    const a = q.answer;
    switch (a.k) {
        case "choice":
            return { ok: r.k === "choice" && r.index === a.correct };
        case "clock":
            return { ok: r.k === "clock" && isClockSet(r.total, a.target) };
        case "time": {
            if (r.k !== "time") return { ok: false };
            const same = a.mode === "24" ? r.h === a.h : r.h % 12 === a.h % 12;
            return { ok: same && r.m === a.m };
        }
        case "count":
            return { ok: r.k === "count" && r.value === a.value };
        case "till":
            return { ok: r.k === "till" && r.value === a.value };
        case "build": {
            if (r.k !== "build") return { ok: false };
            const clean = Object.entries(r.counts).filter(([, n]) => n > 0);
            if (clean.some(([v]) => !a.allowed.includes(Number(v)))) return { ok: false, note: "Use only the coins and notes on the tray." };
            if (totalOf(r.counts) !== a.target) return { ok: false };
            if (a.fewest && piecesOf(r.counts) !== a.min) return { ok: false, note: `That is the right amount, but it can be done with fewer pieces. The best way uses ${a.min}.` };
            return { ok: true };
        }
        case "order":
            return { ok: r.k === "order" && r.ids.length === a.correct.length && r.ids.every((id, i) => id === a.correct[i]) };
        case "picnic": {
            if (r.k !== "picnic") return { ok: false };
            const all = a.groups.flatMap((g) => g.items);
            const chosen = r.ids.map((id) => all.find((i) => i.id === id));
            if (chosen.some((c) => !c) || new Set(r.ids).size !== r.ids.length) return { ok: false };
            const oneEach = a.groups.every((g) => g.items.filter((i) => r.ids.includes(i.id)).length === 1);
            if (!oneEach || r.ids.length !== a.groups.length) return { ok: false, note: "Choose exactly one thing from each shelf." };
            const cost = chosen.reduce((s, i) => s + i!.price, 0);
            return cost <= a.budget ? { ok: true } : { ok: false, note: "That costs too much. Try cheaper things." };
        }
        case "date":
            return { ok: r.k === "date" && r.day === a.correct };
    }
}

/** What the child sees before touching anything. Used to be sure a question is not solved at the start. */
export function startResponse(q: Question): Response {
    const a = q.answer;
    switch (a.k) {
        case "choice":
            return { k: "choice", index: -1 };
        case "clock":
            return { k: "clock", total: a.start };
        case "time":
            return { k: "time", h: -1, m: -1 };
        case "count":
            return { k: "count", value: -1 };
        case "till":
            return { k: "till", value: 0 };
        case "build":
            return { k: "build", counts: {} };
        case "order":
            return { k: "order", ids: [] };
        case "picnic":
            return { k: "picnic", ids: [] };
        case "date":
            return { k: "date", day: -1 };
    }
}

/** A right answer for the question (the cheapest picnic, the fewest coins, and so on). */
export function solutionResponse(q: Question): Response {
    const a = q.answer;
    switch (a.k) {
        case "choice":
            return { k: "choice", index: a.correct };
        case "clock":
            return { k: "clock", total: a.target };
        case "time":
            return { k: "time", h: a.h, m: a.m };
        case "count":
            return { k: "count", value: a.value };
        case "till":
            return { k: "till", value: a.value };
        case "build":
            return { k: "build", counts: fewestCounts(a.target, a.allowed) ?? {} };
        case "order":
            return { k: "order", ids: a.correct };
        case "picnic":
            return { k: "picnic", ids: a.groups.map((g) => [...g.items].sort((x, y) => x.price - y.price)[0].id) };
        case "date":
            return { k: "date", day: a.correct };
    }
}
