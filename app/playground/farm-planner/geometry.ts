// Where things sit on the timeline board (in SVG units), and how a pointer position maps back to a slot and a worker.
import type { Problem } from "./schedule";

export const LEFT = 96;
export const HEAD = 36;
export const LANE_H = 50;
export const RES_H = 24;
export const RAIN_H = 20;
const FOOT = 8;

export type Geo = {
    cw: number; // width of one slot
    W: number;
    H: number;
    hasRain: boolean;
    rainY: number;
    lanesY: number; // top of the first worker row
    resY: number; // top of the first shared-resource row
};

export function geometry(p: Pick<Problem, "slots" | "lanes" | "rain" | "resources">): Geo {
    const cw = p.slots <= 8 ? 72 : p.slots <= 12 ? 58 : p.slots <= 14 ? 50 : 40;
    const hasRain = p.rain.some(Boolean);
    const rainY = HEAD;
    const lanesY = HEAD + (hasRain ? RAIN_H : 0);
    const resY = lanesY + p.lanes * LANE_H;
    return { cw, W: LEFT + p.slots * cw, H: resY + p.resources.length * RES_H + FOOT, hasRain, rainY, lanesY, resY };
}

export const laneTop = (g: Geo, lane: number) => g.lanesY + lane * LANE_H;
export const slotX = (g: Geo, slot: number) => LEFT + slot * g.cw;

/** The slot and worker a card of `dur` slots would take if its middle were dropped at (x, y). Always on the board. */
export function cellFromPoint(g: Geo, p: Pick<Problem, "slots" | "lanes">, x: number, y: number, dur: number): { start: number; lane: number } {
    const start = Math.round((x - LEFT) / g.cw - dur / 2);
    const lane = Math.floor((y - g.lanesY) / LANE_H);
    return { start: Math.max(0, Math.min(p.slots - dur, start)), lane: Math.max(0, Math.min(p.lanes - 1, lane)) };
}

/** The slot under a tap at x (no card to centre). */
export const slotFromX = (g: Geo, p: Pick<Problem, "slots">, x: number) => Math.max(0, Math.min(p.slots - 1, Math.floor((x - LEFT) / g.cw)));
