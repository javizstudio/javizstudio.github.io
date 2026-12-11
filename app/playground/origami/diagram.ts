// Pure helpers that turn a step and a time into what the diagram draws.
import { dist, lerp, reflect, side, type Pt } from "./geometry";
import type { Step } from "./builder";
import { bbox, foldFrame, frameOf, morphFrame, rotateFrame, splitForFold, turnFrame, type Frame, type Paper } from "./paper";

/** The time inside one step: a short pause on the diagram, the move, then a pause on the result. */
export const PAUSE_IN = 0.2;
export const PAUSE_OUT = 0.82;

export function stepFrame(step: Step, u: number): Frame {
    if (u <= PAUSE_IN) return frameOf(step.before);
    if (u >= PAUSE_OUT) return frameOf(step.after);
    const a = (u - PAUSE_IN) / (PAUSE_OUT - PAUSE_IN);
    switch (step.op) {
        case "fold":
            return foldFrame(step.before, step.fold!, a);
        case "crease":
            // fold the flap up and open it again: it goes out and comes back
            return foldFrame(step.before, step.fold!, Math.sin(Math.PI * a));
        case "unfold":
            return foldFrame(step.undo!.base, step.undo!.fold, 1 - a);
        case "turn":
            return turnFrame(step.before, step.turn!, a);
        case "rotate":
            return rotateFrame(step.before, step.rotate! * (a * a * (3 - 2 * a)));
        case "morph":
            return morphFrame(step.morph!, a);
    }
}

/** How strongly the lines and arrows show (1 on the diagram, 0 while the paper moves). */
export const guideOpacity = (u: number) => (u <= PAUSE_IN ? 1 : Math.max(0, 1 - (u - PAUSE_IN) / 0.08));

export type View = { cx: number; cy: number; scale: number };

export const STAGE = 400;

/** One view per step so the picture does not jump while it moves. */
export function viewFor(step: Step): View {
    const bb = (p: Paper) => bbox(p);
    const a = bb(step.before);
    const b = bb(step.after);
    let x0 = Math.min(a.x0, b.x0);
    let x1 = Math.max(a.x1, b.x1);
    let y0 = Math.min(a.y0, b.y0);
    let y1 = Math.max(a.y1, b.y1);
    if (step.op === "rotate") {
        const cx = (a.x0 + a.x1) / 2;
        const cy = (a.y0 + a.y1) / 2;
        const r = Math.hypot(a.x1 - a.x0, a.y1 - a.y0) / 2;
        x0 = Math.min(x0, cx - r);
        x1 = Math.max(x1, cx + r);
        y0 = Math.min(y0, cy - r);
        y1 = Math.max(y1, cy + r);
    }
    const w = Math.max(x1 - x0, 1);
    const h = Math.max(y1 - y0, 1);
    const box = step.arrow === "turn" ? 250 : 270;
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale: Math.min(box / w, box / h, 3.4) };
}

export const toScreen = (v: View, q: Pt): Pt => [STAGE / 2 + (q[0] - v.cx) * v.scale, STAGE / 2 + (q[1] - v.cy) * v.scale];

/** The curved fold arrow: from the flap tip to where it lands. */
export function foldArrow(step: Step): { from: Pt; to: Pt; ctrl: Pt } | null {
    if (!step.fold || step.op === "turn") return null;
    const { moved } = splitForFold(step.before, step.fold);
    let best: Pt | null = null;
    let bd = -1;
    for (const l of moved) {
        for (const q of l.poly) {
            const d = Math.abs(side(step.fold.line, q));
            if (d > bd + 1e-9) {
                bd = d;
                best = q;
            }
        }
    }
    if (!best || bd < 1) return null;
    const to = reflect(step.fold.line, best);
    const m = lerp(best, to, 0.5);
    const len = dist(best, to);
    // bulge sideways, along the fold line, towards the top of the page
    let n: Pt = [step.fold.line.d[0], step.fold.line.d[1]];
    if (n[1] > 0 || (Math.abs(n[1]) < 1e-9 && n[0] < 0)) n = [-n[0], -n[1]];
    const ctrl: Pt = [m[0] + n[0] * len * 0.35, m[1] + n[1] * len * 0.35];
    return { from: best, to, ctrl };
}
