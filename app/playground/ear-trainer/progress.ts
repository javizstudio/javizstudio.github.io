// Ear Trainer: what is saved in the browser (localStorage key "ear-trainer-v1").
import type { Stats } from "./srs";

export type Progress = {
    /** Best stars per mission id */
    missions: Record<string, number>;
    /** Best stars per drill level: "interval:three" */
    drills: Record<string, number>;
    /** Spaced repetition boxes per item: "interval:P5" */
    stats: Stats;
    /** Questions answered so far, used as the clock for spaced repetition */
    tick: number;
    /** Right and total answers per drill kind */
    totals: Record<string, [number, number]>;
    muted: boolean;
    volume: number;
};

export const SAVE_KEY = "ear-trainer-v1";
export const EMPTY_PROGRESS: Progress = { missions: {}, drills: {}, stats: {}, tick: 0, totals: {}, muted: false, volume: 0.6 };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Read a saved value safely: unknown or broken parts fall back to empty. */
export function normalizeProgress(raw: unknown): Progress {
    if (!isRecord(raw)) return EMPTY_PROGRESS;
    const numMap = (v: unknown) => (isRecord(v) ? Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === "number" && n >= 0 && n <= 3)) as Record<string, number> : {});
    const stats: Stats = {};
    if (isRecord(raw.stats)) {
        for (const [k, s] of Object.entries(raw.stats)) {
            if (isRecord(s) && [s.box, s.due, s.right, s.wrong].every((n) => typeof n === "number")) stats[k] = { box: s.box as number, due: s.due as number, right: s.right as number, wrong: s.wrong as number };
        }
    }
    const totals: Record<string, [number, number]> = {};
    if (isRecord(raw.totals)) for (const [k, t] of Object.entries(raw.totals)) if (Array.isArray(t) && typeof t[0] === "number" && typeof t[1] === "number") totals[k] = [t[0], t[1]];
    return {
        missions: numMap(raw.missions),
        drills: numMap(raw.drills),
        stats,
        tick: typeof raw.tick === "number" ? raw.tick : 0,
        totals,
        muted: raw.muted === true,
        volume: typeof raw.volume === "number" && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : EMPTY_PROGRESS.volume,
    };
}
