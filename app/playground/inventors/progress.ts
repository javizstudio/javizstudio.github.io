// Saved progress: which stickers a child has won, whether the voice is on, and the matching game wins.
import { STORY_IDS, type StoryId } from "./types";

export type Progress = { stickers: StoryId[]; voice: boolean; matchWins: number };

export const SAVE_KEY = "inventors-v1";
export const EMPTY: Progress = { stickers: [], voice: false, matchWins: 0 };

const isId = (x: unknown): x is StoryId => typeof x === "string" && (STORY_IDS as readonly string[]).includes(x);

/** Reads whatever was saved, and ignores anything that does not look right. */
export function parseProgress(raw: unknown): Progress {
    if (!raw || typeof raw !== "object") return EMPTY;
    const r = raw as Record<string, unknown>;
    const stickers = Array.isArray(r.stickers) ? [...new Set(r.stickers.filter(isId))] : [];
    const wins = typeof r.matchWins === "number" && Number.isFinite(r.matchWins) && r.matchWins >= 0 ? Math.floor(r.matchWins) : 0;
    return { stickers, voice: r.voice === true, matchWins: wins };
}

export const earn = (p: Progress, id: StoryId): Progress => (p.stickers.includes(id) ? p : { ...p, stickers: [...p.stickers, id] });
