// The interactive checks, the quiz and the saved progress. Plain functions, no React.
import type { Chapter, Check, Question } from "./types";

// ---------- put in order ----------
/** A small seeded random number generator (mulberry32), so a shuffle is the same on every render */
export function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function hashText(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
}
/** The items in a mixed-up order that is never the right order */
export function shuffledItems(items: string[], seed: string): string[] {
    const rand = rng(hashText(seed));
    let out = items.slice();
    for (let n = 0; n < 20; n++) {
        out = items.slice();
        for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
        }
        if (out.some((x, i) => x !== items[i])) return out;
    }
    return items.slice(1).concat(items[0]);
}
export const checkOrder = (items: string[], attempt: string[]): boolean => attempt.length === items.length && attempt.every((x, i) => x === items[i]);
/** Is the attempt one step closer: how many items are in the right place */
export const orderScore = (items: string[], attempt: string[]): number => attempt.filter((x, i) => x === items[i]).length;

// ---------- label a diagram, quiz ----------
export const checkLabel = (answer: string, picked: string): boolean => answer === picked;
export const checkQuiz = (q: Question, picked: number): boolean => q.answer === picked;
export const quizScore = (quiz: Question[], picks: (number | null)[]): number => quiz.filter((q, i) => picks[i] === q.answer).length;

// ---------- stars and saving ----------
export type ChapterProgress = {
    /** the player saw the last animated step */
    watched: boolean;
    /** one entry per check of the chapter */
    checks: boolean[];
    /** best quiz score, 0 to 3, or null when not played */
    quiz: number | null;
};
export type Saved = { sound: boolean; chapters: Record<string, ChapterProgress> };

export const SAVE_KEY = "how-things-work-v1";
export const emptyProgress = (chapter: Chapter): ChapterProgress => ({ watched: false, checks: chapter.checks.map(() => false), quiz: null });

/** One star for watching all steps, one for passing every check, one for a perfect quiz */
export function starsFor(p: ChapterProgress, chapter: Chapter): number {
    const checksDone = chapter.checks.length > 0 && chapter.checks.every((_, i) => p.checks[i] === true);
    return (p.watched ? 1 : 0) + (checksDone ? 1 : 0) + (p.quiz === 3 ? 1 : 0);
}
export const totalStars = (saved: Saved, chapters: Chapter[]): number => chapters.reduce((n, c) => n + starsFor(saved.chapters[c.id] ?? emptyProgress(c), c), 0);

/** Reads what was saved, and ignores anything that does not look right */
export function parseSave(raw: string | null, chapters: Chapter[]): Saved {
    const fresh: Saved = { sound: true, chapters: {} };
    if (!raw) return fresh;
    try {
        const data = JSON.parse(raw) as { sound?: unknown; chapters?: Record<string, Partial<ChapterProgress>> };
        if (typeof data !== "object" || data === null) return fresh;
        const out: Saved = { sound: data.sound !== false, chapters: {} };
        for (const c of chapters) {
            const p = data.chapters?.[c.id];
            if (!p || typeof p !== "object") continue;
            const quiz = typeof p.quiz === "number" && p.quiz >= 0 && p.quiz <= 3 ? Math.floor(p.quiz) : null;
            out.chapters[c.id] = { watched: p.watched === true, checks: c.checks.map((_, i) => Array.isArray(p.checks) && p.checks[i] === true), quiz };
        }
        return out;
    } catch {
        return fresh;
    }
}

export const checkLabelOf = (c: Check): string => (c.kind === "order" ? "Put in order" : c.kind === "label" ? "Tap the part" : c.lab === "telescope" ? "Pick the lenses" : c.lab === "gps" ? "Find the spot" : "Heat balance");
