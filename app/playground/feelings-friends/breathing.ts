// Timing for the breathing guide: breathe in for 4 seconds, out for 4 seconds, a few times.
import { BREATH_CYCLES, BREATH_IN_SECONDS, BREATH_OUT_SECONDS } from "./data";

export type BreathPhase = "in" | "out" | "done";
export type BreathState = {
    phase: BreathPhase;
    /** Seconds since this phase began. */
    seconds: number;
    /** 0..1 through this phase. */
    progress: number;
    /** Which breath we are on, starting at 0. */
    cycle: number;
    /** 0..1: how big the shape is (0 small after breathing out, 1 big after breathing in). */
    size: number;
    /** The number to show: counts 1..4 while the phase runs. */
    count: number;
};

export const CYCLE_SECONDS = BREATH_IN_SECONDS + BREATH_OUT_SECONDS;
export const TOTAL_SECONDS = CYCLE_SECONDS * BREATH_CYCLES;

const ease = (p: number) => (1 - Math.cos(Math.PI * p)) / 2;

export function breathAt(elapsedMs: number, cycles: number = BREATH_CYCLES): BreathState {
    const t = Math.max(0, elapsedMs) / 1000;
    if (t >= CYCLE_SECONDS * cycles) return { phase: "done", seconds: 0, progress: 1, cycle: cycles - 1, size: 0, count: 0 };
    const cycle = Math.floor(t / CYCLE_SECONDS);
    const inCycle = t - cycle * CYCLE_SECONDS;
    if (inCycle < BREATH_IN_SECONDS) {
        const progress = inCycle / BREATH_IN_SECONDS;
        return { phase: "in", seconds: inCycle, progress, cycle, size: ease(progress), count: Math.min(BREATH_IN_SECONDS, Math.floor(inCycle) + 1) };
    }
    const s = inCycle - BREATH_IN_SECONDS;
    const progress = s / BREATH_OUT_SECONDS;
    return { phase: "out", seconds: s, progress, cycle, size: 1 - ease(progress), count: Math.min(BREATH_OUT_SECONDS, Math.floor(s) + 1) };
}
