"use client";

import { useEffect, useState } from "react";

export type SavedBeat = { id: string; name: string; code: string };

export type Progress = {
    /** Stars per level id */
    stars: Record<string, number>;
    muted: boolean;
    master: number;
    saved: SavedBeat[];
    /** The beat on the free-play screen, so it is still there next time */
    draft: string;
};

export const SAVE_KEY = "beat-maker-v1";
export const MAX_SAVED = 8;
const EMPTY: Progress = { stars: {}, muted: false, master: 0.8, saved: [], draft: "" };

/** Progress saved in this browser. It is read after the first paint, and written only after it was read. */
export function useProgress() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s && typeof s === "object") {
                    setProgress({
                        stars: s.stars && typeof s.stars === "object" ? s.stars : {},
                        muted: s.muted === true,
                        master: typeof s.master === "number" ? Math.min(1, Math.max(0, s.master)) : EMPTY.master,
                        saved: Array.isArray(s.saved) ? s.saved.filter((b) => b && typeof b.code === "string" && typeof b.name === "string").slice(0, MAX_SAVED) : [],
                        draft: typeof s.draft === "string" ? s.draft : "",
                    });
                }
            } catch {
                /* ignore a broken save */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);

    useEffect(() => {
        if (!loaded) return;
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
        } catch {
            /* storage can be full or blocked */
        }
    }, [progress, loaded]);

    return { progress, setProgress, loaded };
}
