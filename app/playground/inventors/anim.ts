// The little player behind each "how it works" animation. Pure logic, so it can be tested.
// A player has a step (which caption and picture), a clock t (which moves the parts), and plays one step every STEP_SECONDS.

export const STEP_SECONDS = 4;

export type Player = { step: number; elapsed: number; t: number; playing: boolean; done: boolean };

export const startPlayer = (playing = true): Player => ({ step: 0, elapsed: 0, t: 0, playing, done: false });

/** Moves the clock forward. Never skips a step, even for a very long frame. */
export function tick(p: Player, dt: number, steps: number): Player {
    if (!p.playing || steps <= 0) return p;
    const t = p.t + dt;
    const elapsed = p.elapsed + dt;
    if (elapsed < STEP_SECONDS) return { ...p, t, elapsed };
    if (p.step >= steps - 1) return { ...p, t, elapsed: 0, playing: false, done: true };
    return { ...p, t, step: p.step + 1, elapsed: 0 };
}

/** Jump to a step (the child tapped a dot, or Next or Back). Keeps playing or paused as it was. */
export function goTo(p: Player, step: number, steps: number): Player {
    const s = Math.max(0, Math.min(steps - 1, Math.floor(step)));
    return { ...p, step: s, elapsed: 0, done: false };
}

/** Play or pause. After the end, Play starts again from the first step. */
export function toggle(p: Player): Player {
    if (p.done) return { ...startPlayer(true), t: p.t };
    return { ...p, playing: !p.playing };
}
