// Saved progress and the diary. Everything lives under ONE localStorage key, on this device only.
// The diary holds only a date, a feeling and a sticker. There is no free text.
import { ACTIVITIES, DIARY_STICKERS, FEELING_BY_ID, STICKERS, stickerFor, type FeelingId } from "./data";

export const SAVE_KEY = "feelings-friends-v1";
export const MAX_DIARY = 60;

export type DiaryEntry = { date: string; feeling: FeelingId; sticker: string };
export type Saved = {
    done: Record<string, true>;
    stickers: string[];
    diary: DiaryEntry[];
    sound: boolean;
    voice: boolean;
};

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const EMPTY: Saved = { done: {}, stickers: [], diary: [], sound: true, voice: true };

const activityIds = new Set(ACTIVITIES.map((a) => a.id));

/** Local date as YYYY-MM-DD. */
export function dayKey(d: Date): string {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Reads saved data safely. Anything odd is dropped. */
export function parseSaved(raw: string | null): Saved {
    if (!raw) return { ...EMPTY, done: {}, stickers: [], diary: [] };
    try {
        const s = JSON.parse(raw) as Partial<Saved> | null;
        if (!s || typeof s !== "object") return { ...EMPTY, done: {}, stickers: [], diary: [] };
        const done: Record<string, true> = {};
        if (s.done && typeof s.done === "object") for (const id of Object.keys(s.done)) if (activityIds.has(id)) done[id] = true;
        const stickers = Array.isArray(s.stickers) ? s.stickers.filter((x): x is string => typeof x === "string" && STICKERS.includes(x)) : [];
        const diary = Array.isArray(s.diary)
            ? s.diary.filter(
                  (e): e is DiaryEntry =>
                      !!e && typeof e.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.feeling in FEELING_BY_ID && DIARY_STICKERS.includes(e.sticker),
              ).map((e) => ({ date: e.date, feeling: e.feeling, sticker: e.sticker }))
            : [];
        return { done, stickers, diary: diary.slice(-MAX_DIARY), sound: s.sound !== false, voice: s.voice !== false };
    } catch {
        return { ...EMPTY, done: {}, stickers: [], diary: [] };
    }
}

export function loadSaved(store: Store): Saved {
    try {
        return parseSaved(store.getItem(SAVE_KEY));
    } catch {
        return parseSaved(null);
    }
}

export function persist(store: Store, s: Saved): void {
    try {
        store.setItem(SAVE_KEY, JSON.stringify(s));
    } catch {
        // private mode or full storage: the game still works, it just forgets
    }
}

/** One page per day. Saving again on the same day replaces that page. */
export function addDiaryEntry(s: Saved, entry: DiaryEntry): Saved {
    const rest = s.diary.filter((e) => e.date !== entry.date);
    return { ...s, diary: [...rest, entry].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-MAX_DIARY) };
}

/** Deletes every diary page. Sticker progress stays. */
export function deleteDiary(s: Saved): Saved {
    return { ...s, diary: [] };
}

/** Marks an activity as done, and gives a sticker the first time. */
export function completeActivity(s: Saved, id: string): { saved: Saved; sticker: string | null } {
    if (s.done[id]) return { saved: s, sticker: null };
    const index = ACTIVITIES.findIndex((a) => a.id === id);
    if (index < 0) return { saved: s, sticker: null };
    const sticker = stickerFor(index);
    return { saved: { ...s, done: { ...s.done, [id]: true }, stickers: [...s.stickers, sticker] }, sticker };
}
