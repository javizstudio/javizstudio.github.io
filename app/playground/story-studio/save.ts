// Story Studio save data. Kept in localStorage under "story-studio-v1". A broken save never crashes the game.
import { sanitizeProgram } from "./edit";
import { LEVELS } from "./levels";
import type { Program } from "./blocks";

export const SAVE_KEY = "story-studio-v1";
export type Save = { stars: Record<number, number>; sound: boolean; project: Program | null };
export const EMPTY_SAVE: Save = { stars: {}, sound: true, project: null };

export function serializeSave(s: Save): string {
    return JSON.stringify(s);
}

export function parseSave(raw: string | null): Save {
    if (!raw) return { ...EMPTY_SAVE, stars: {} };
    try {
        const o = JSON.parse(raw) as { stars?: unknown; sound?: unknown; project?: unknown };
        const stars: Record<number, number> = {};
        if (o.stars && typeof o.stars === "object") {
            for (const l of LEVELS) {
                const v = (o.stars as Record<string, unknown>)[String(l.id)];
                if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 3) stars[l.id] = v;
            }
        }
        return { stars, sound: typeof o.sound === "boolean" ? o.sound : true, project: o.project ? sanitizeProgram(o.project) : null };
    } catch {
        return { ...EMPTY_SAVE, stars: {} };
    }
}
