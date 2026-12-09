// Sketch Academy: saved progress. Pure functions for the shape of the saved data, so they can be tested.
// The page reads and writes localStorage under SAVE_KEY.

import { downscale } from "./paper";
import { starsFor } from "./score";

export const SAVE_KEY = "sketch-academy-v1";
export const GALLERY_MAX = 12;
export const THUMB_W = 120;
export const THUMB_H = 90;

export type GalleryItem = { id: string; title: string; day: string; /** base64 of THUMB_W x THUMB_H grey bytes */ g: string };
export type Progress = {
    v: 1;
    /** best score of each drill, 0 to 100 */
    best: Record<string, number>;
    /** how many times each drill was scored */
    tries: Record<string, number>;
    /** practice log: day (YYYY-MM-DD) to the number of scored drills that day */
    log: Record<string, number>;
    gallery: GalleryItem[];
    sound: boolean;
};
export const emptyProgress = (): Progress => ({ v: 1, best: {}, tries: {}, log: {}, gallery: [], sound: false });

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const numRec = (v: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (isRec(v)) for (const [k, n] of Object.entries(v)) if (typeof n === "number" && Number.isFinite(n)) out[k] = n;
    return out;
};
/** Read saved text safely. Broken or old data gives an empty progress. */
export function parseProgress(text: string | null): Progress {
    if (!text) return emptyProgress();
    try {
        const j = JSON.parse(text) as unknown;
        if (!isRec(j) || j.v !== 1) return emptyProgress();
        const gallery = Array.isArray(j.gallery)
            ? j.gallery.filter((g): g is GalleryItem => isRec(g) && typeof g.id === "string" && typeof g.title === "string" && typeof g.day === "string" && typeof g.g === "string" && g.g.length > 0).slice(0, GALLERY_MAX)
            : [];
        return { v: 1, best: numRec(j.best), tries: numRec(j.tries), log: numRec(j.log), gallery, sound: j.sound === true };
    } catch {
        return emptyProgress();
    }
}

export function dayKey(d: Date): string {
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${dd}`;
}
const addDays = (key: string, n: number): string => {
    const [y, m, d] = key.split("-").map(Number);
    return dayKey(new Date(y, m - 1, d + n));
};

/** Record one scored attempt. Returns a new Progress. */
export function recordScore(p: Progress, drillId: string, score: number, today: string): Progress {
    return {
        ...p,
        best: { ...p.best, [drillId]: Math.max(p.best[drillId] ?? 0, Math.round(score)) },
        tries: { ...p.tries, [drillId]: (p.tries[drillId] ?? 0) + 1 },
        log: { ...p.log, [today]: (p.log[today] ?? 0) + 1 },
    };
}

/** Days in a row with practice, counting back from today. If today is empty but yesterday is not, the streak is still alive. */
export function streak(log: Record<string, number>, today: string): number {
    let day = log[today] ? today : addDays(today, -1);
    let n = 0;
    while (log[day]) {
        n++;
        day = addDays(day, -1);
    }
    return n;
}
export const totalDays = (log: Record<string, number>) => Object.values(log).filter((n) => n > 0).length;

export const starsOf = (p: Progress, drillId: string) => (p.best[drillId] === undefined ? 0 : starsFor(p.best[drillId]));
export function unitStars(p: Progress, ids: string[]): { got: number; max: number } {
    return { got: ids.reduce((s, id) => s + starsOf(p, id), 0), max: ids.length * 3 };
}

// ---------- gallery ----------
export function encodeGray(bytes: Uint8Array): string {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x2000) s += String.fromCharCode(...bytes.subarray(i, i + 0x2000));
    return btoa(s);
}
export function decodeGray(b64: string): Uint8Array {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
}
export function makeThumb(values: ArrayLike<number>, w: number, h: number): string {
    return encodeGray(downscale(values, w, h, THUMB_W, THUMB_H));
}
/** Add a drawing to the gallery. The oldest ones fall off the end, so the saved data stays small. */
export function addToGallery(p: Progress, item: GalleryItem): Progress {
    return { ...p, gallery: [item, ...p.gallery].slice(0, GALLERY_MAX) };
}
export const removeFromGallery = (p: Progress, id: string): Progress => ({ ...p, gallery: p.gallery.filter((g) => g.id !== id) });
