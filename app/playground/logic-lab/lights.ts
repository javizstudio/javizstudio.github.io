// Lights Out: pressing a button flips it and its up/down/left/right neighbours. Switch every light off.
// Solved with linear algebra over GF(2). The answer is unique exactly when the matrix has no null space.

import { makeRng, randInt } from "./rng";

export type LightsPuzzle = { n: number; lights: boolean[] };

export function press(n: number, lights: readonly boolean[], i: number): boolean[] {
    const out = lights.slice();
    const r = Math.floor(i / n);
    const c = i % n;
    out[i] = !out[i];
    if (r > 0) out[i - n] = !out[i - n];
    if (r < n - 1) out[i + n] = !out[i + n];
    if (c > 0) out[i - 1] = !out[i - 1];
    if (c < n - 1) out[i + 1] = !out[i + 1];
    return out;
}

/** Gaussian elimination over GF(2). Returns one solution (set of presses) and the size of the null space. */
export function solveLights(n: number, lights: readonly boolean[]): { presses: boolean[] | null; nullity: number } {
    const m = n * n;
    // column j of the matrix = effect of pressing j. Row i: which presses flip light i.
    const rows: number[][] = Array.from({ length: m }, () => new Array(m + 1).fill(0));
    for (let j = 0; j < m; j++) {
        const effect = press(n, new Array(m).fill(false), j);
        for (let i = 0; i < m; i++) if (effect[i]) rows[i][j] = 1;
    }
    for (let i = 0; i < m; i++) rows[i][m] = lights[i] ? 1 : 0;
    const pivotOf: number[] = new Array(m).fill(-1);
    let rank = 0;
    for (let col = 0; col < m && rank < m; col++) {
        let p = -1;
        for (let r = rank; r < m; r++) if (rows[r][col]) { p = r; break; }
        if (p < 0) continue;
        [rows[rank], rows[p]] = [rows[p], rows[rank]];
        for (let r = 0; r < m; r++) {
            if (r !== rank && rows[r][col]) for (let k = col; k <= m; k++) rows[r][k] ^= rows[rank][k];
        }
        pivotOf[col] = rank;
        rank++;
    }
    for (let r = rank; r < m; r++) if (rows[r][m]) return { presses: null, nullity: m - rank };
    const presses = new Array(m).fill(false);
    for (let col = 0; col < m; col++) if (pivotOf[col] >= 0) presses[col] = rows[pivotOf[col]][m] === 1;
    return { presses, nullity: m - rank };
}

/** Board sizes whose answer is always unique. */
export const UNIQUE_SIZES = [2, 3, 6, 7];

export function makeLights(n: number, seed: number): LightsPuzzle {
    const rng = makeRng(seed);
    for (;;) {
        let lights: boolean[] = new Array(n * n).fill(false);
        const wanted = Math.max(2, Math.round((n * n) / 3));
        let pressed = 0;
        for (let i = 0; i < n * n; i++) {
            if (randInt(rng, n * n) < wanted) {
                lights = press(n, lights, i);
                pressed++;
            }
        }
        const on = lights.filter(Boolean).length;
        if (pressed >= 2 && on >= 2 && on <= Math.ceil((n * n) * 0.7)) return { n, lights };
    }
}

export type LightsHint = { index: number; reason: string };

/** A button that belongs to the only way to switch everything off from the current lights. */
export function lightsHint(n: number, lights: readonly boolean[]): LightsHint | null {
    if (lights.every((l) => !l)) return null;
    const { presses } = solveLights(n, lights);
    if (!presses) return null;
    // prefer a button that sits on or next to a light that is on
    const need = presses.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
    const near = need.find((i) => lights[i]) ?? need[0];
    const total = need.length;
    return {
        index: near,
        reason: `From here the only way to switch every light off is to press ${total} button${total === 1 ? "" : "s"}. This is one of them.`,
    };
}
