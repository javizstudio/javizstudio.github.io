// Timing for the step sequencer. Pure functions, so they can be tested with a fake clock.
// A bar is 16 steps (sixteenth notes) in 4/4. One beat is 4 steps.

export const STEPS = 16;
export const BEAT_STEPS = 4;
export const MIN_BPM = 60;
export const MAX_BPM = 160;

/** Length of one step (a sixteenth note) in seconds. */
export const stepSeconds = (bpm: number) => 60 / bpm / 4;

/**
 * Swing pushes every second step (the "e" and "a" of the count) a little later.
 * 0 means straight. 1 means a triplet feel (long-short, 2:1).
 */
export const swingDelay = (n: number, bpm: number, swing: number) => (n % 2 === 1 ? (swing * stepSeconds(bpm)) / 3 : 0);

/** Time of step number n (counted from the start, it keeps growing as the loop repeats). */
export const stepTime = (start: number, n: number, bpm: number, swing: number) => start + n * stepSeconds(bpm) + swingDelay(n, bpm, swing);

export type Sched = {
    /** Clock time of step 0 */
    start: number;
    /** The next step to schedule */
    n: number;
};

export type StepEvent = { n: number; time: number };

/**
 * The "two clocks" idea: a loose timer calls this every few milliseconds with the precise audio time.
 * It returns every step that starts before now + ahead, so they can be handed to the audio clock early.
 * Times are computed from the step number, so nothing adds up and nothing drifts.
 */
export function dueSteps(s: Sched, now: number, ahead: number, bpm: number, swing: number): { events: StepEvent[]; next: Sched } {
    const events: StepEvent[] = [];
    let n = s.n;
    for (;;) {
        const time = stepTime(s.start, n, bpm, swing);
        if (time >= now + ahead) break;
        events.push({ n, time });
        n++;
    }
    return { events, next: { start: s.start, n } };
}

/** Change tempo or swing while playing without moving the next step. */
export function retempo(s: Sched, old: { bpm: number; swing: number }, now: { bpm: number; swing: number }): Sched {
    const t = stepTime(s.start, s.n, old.bpm, old.swing);
    const m = s.n % STEPS;
    return { start: t - m * stepSeconds(now.bpm) - swingDelay(m, now.bpm, now.swing), n: m };
}

// ---------- note values ----------

export type NoteName = "whole" | "half" | "quarter" | "eighth" | "sixteenth";

export const NOTE_VALUES: readonly { name: NoteName; label: string; steps: number; beats: number; fraction: string }[] = [
    { name: "whole", label: "Whole note", steps: 16, beats: 4, fraction: "1" },
    { name: "half", label: "Half note", steps: 8, beats: 2, fraction: "1/2" },
    { name: "quarter", label: "Quarter note", steps: 4, beats: 1, fraction: "1/4" },
    { name: "eighth", label: "Eighth note", steps: 2, beats: 0.5, fraction: "1/8" },
    { name: "sixteenth", label: "Sixteenth note", steps: 1, beats: 0.25, fraction: "1/16" },
];

export const noteSteps = (name: NoteName) => NOTE_VALUES.find((v) => v.name === name)!.steps;

/** The step each note starts on, when the notes follow each other from step 0. */
export function noteOnsets(names: readonly NoteName[]): number[] {
    const out: number[] = [];
    let at = 0;
    for (const n of names) {
        out.push(at);
        at += noteSteps(n);
    }
    return out;
}

export const barLength = (names: readonly NoteName[]) => names.reduce((a, n) => a + noteSteps(n), 0);

// ---------- tap along ----------

export type TapRating = "perfect" | "good" | "close" | "miss";

export type TapResult = { beat: number; tap: number | null; error: number | null; rating: TapRating };

/** Seconds from the beat. */
export const PERFECT_WINDOW = 0.07;
export const GOOD_WINDOW = 0.15;
export const CLOSE_WINDOW = 0.25;

export const rate = (err: number): TapRating => {
    const e = Math.abs(err);
    return e <= PERFECT_WINDOW ? "perfect" : e <= GOOD_WINDOW ? "good" : e <= CLOSE_WINDOW ? "close" : "miss";
};

/**
 * Compare the player's taps with the beats (both in seconds on the same clock).
 * Each beat takes the nearest tap that is still free and within the "close" window.
 * A beat counts as a hit when it is "good" or better. Early is negative, late is positive.
 */
export function scoreTaps(taps: readonly number[], beats: readonly number[]) {
    const used = new Set<number>();
    const results: TapResult[] = beats.map((beat) => {
        let best = -1;
        let bestErr = Infinity;
        taps.forEach((t, i) => {
            if (used.has(i)) return;
            const e = t - beat;
            if (Math.abs(e) < Math.abs(bestErr)) {
                best = i;
                bestErr = e;
            }
        });
        if (best < 0 || Math.abs(bestErr) > CLOSE_WINDOW) return { beat, tap: null, error: null, rating: "miss" as const };
        used.add(best);
        return { beat, tap: taps[best], error: bestErr, rating: rate(bestErr) };
    });
    const hits = results.filter((r) => r.rating === "perfect" || r.rating === "good").length;
    const errs = results.filter((r) => r.error !== null).map((r) => Math.abs(r.error!));
    const avgError = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : null;
    const total = beats.length;
    const passed = total > 0 && hits >= Math.ceil(total * 0.75);
    const stars = !passed ? 0 : hits === total && avgError !== null && avgError <= 0.07 ? 3 : hits === total ? 2 : 1;
    return { results, hits, total, avgError, passed, stars };
}
