// The rule builder: the player's gesture rule, step by step. A rule looks at the 21 landmarks of one frame and says
// yes or no. Then a debouncer turns many noisy yes/no answers into a steady on/off, like a button.
import { ASPECT, type Hand } from "./hand-model";
import { angleAt, dist, handSize, thumbAngle, turnBetween, world } from "./reference";

export type Want = "any" | "out" | "curled";
export type Method = "height" | "distance" | "angle";
export type Dir = "any" | "up" | "down" | "left" | "right";

export type Rule = {
    /** how a finger is judged to be out: tip higher than the middle joint in the picture, tip far from the wrist, or the bend at the middle joint */
    method: Method;
    /** angle method: degrees (180 is straight). distance method: tip distance over middle-joint distance from the wrist. */
    threshold: number;
    /** thumb, index, middle, ring, pinky */
    want: [Want, Want, Want, Want, Want];
    pinch: "any" | "yes" | "no";
    /** "image": the raw gap in the picture (0..1). "hand": the gap divided by the hand size. */
    pinchUnit: "image" | "hand";
    pinchMax: number;
    /** exactly this many fingers out (thumb included), or null for any */
    count: number | null;
    thumbDir: Dir;
    /** how far (degrees) the thumb may point away from that direction */
    thumbTol: number;
    /** frames with a lower tracker score are ignored */
    minScore: number;
    /** debounce: the rule must be true for this many frames in a row to switch on */
    holdFrames: number;
    /** and false for this many frames in a row to switch off */
    releaseFrames: number;
};

export const defaultRule = (): Rule => ({
    method: "height",
    threshold: 160,
    want: ["any", "any", "any", "any", "any"],
    pinch: "any",
    pinchUnit: "image",
    pinchMax: 0.1,
    count: null,
    thumbDir: "any",
    thumbTol: 180,
    minScore: 0,
    holdFrames: 1,
    releaseFrames: 1,
});

/** One recorded frame, as the rule sees it */
export type Seen = { landmarks: Hand; score: number };

/** The thumb is out when its tip is far enough from the base of the little finger (relative to the hand) */
export const THUMB_OUT_RATIO = 1.0;

/** Is each finger out? [thumb, index, middle, ring, pinky] */
export function fingersOut(rule: Pick<Rule, "method" | "threshold">, h: Hand, aspect = ASPECT): boolean[] {
    const w = world(h, aspect);
    const size = handSize(w);
    const out = [dist(w[4], w[17]) / size >= THUMB_OUT_RATIO];
    for (let f = 1; f < 5; f++) {
        const mcp = 1 + f * 4;
        const [pip, dip, tip] = [mcp + 1, mcp + 2, mcp + 3];
        void dip;
        if (rule.method === "height") out.push(h[tip].y < h[pip].y);
        else if (rule.method === "distance") out.push(dist(w[tip], w[0]) / (dist(w[pip], w[0]) || 1e-6) >= rule.threshold);
        else out.push(angleAt(w[mcp], w[pip], w[dip]) >= rule.threshold);
    }
    return out;
}

/** The gap between the thumb tip and the index tip, in the rule's unit */
export function pinchGap(rule: Pick<Rule, "pinchUnit">, h: Hand, aspect = ASPECT): number {
    if (rule.pinchUnit === "image") return Math.hypot(h[4].x - h[8].x, h[4].y - h[8].y);
    const w = world(h, aspect);
    return dist(w[4], w[8]) / handSize(w);
}

const DIRS: Record<Exclude<Dir, "any">, number> = { up: 0, right: 90, down: 180, left: -90 };

/** Does one frame match the rule? (before any debouncing) */
export function matches(rule: Rule, seen: Seen, aspect = ASPECT): boolean {
    if (seen.score < rule.minScore) return false;
    const out = fingersOut(rule, seen.landmarks, aspect);
    for (let i = 0; i < 5; i++) {
        if (rule.want[i] === "out" && !out[i]) return false;
        if (rule.want[i] === "curled" && out[i]) return false;
    }
    if (rule.count !== null && out.filter(Boolean).length !== rule.count) return false;
    if (rule.pinch !== "any") {
        const touching = pinchGap(rule, seen.landmarks, aspect) <= rule.pinchMax;
        if (touching !== (rule.pinch === "yes")) return false;
    }
    if (rule.thumbDir !== "any" && turnBetween(thumbAngle(seen.landmarks), DIRS[rule.thumbDir]) > rule.thumbTol) return false;
    return true;
}

/**
 * Debounce: switch on after `hold` true frames in a row, and off after `release` false frames in a row.
 * A one-frame flicker never changes the output.
 */
export function debounce(raw: boolean[], hold: number, release: number): boolean[] {
    const out: boolean[] = [];
    let on = false;
    let up = 0;
    let down = 0;
    for (const r of raw) {
        if (r) {
            up++;
            down = 0;
        } else {
            down++;
            up = 0;
        }
        if (!on && up >= Math.max(1, hold)) on = true;
        if (on && down >= Math.max(1, release)) on = false;
        out.push(on);
    }
    return out;
}

/** Running the rule over a recording gives the steady on/off signal */
export const runRule = (rule: Rule, frames: Seen[], aspect = ASPECT): boolean[] => debounce(frames.map((f) => matches(rule, f, aspect)), rule.holdFrames, rule.releaseFrames);

/**
 * Compare the signal with what really happened. A frame may differ from the truth only in the first `slack`
 * frames after the truth changed (the debouncer needs a moment to be sure). Returns the frames that are wrong.
 */
export function wrongFrames(out: boolean[], truth: boolean[], slack: number): number[] {
    const bad: number[] = [];
    let changed = -1e9;
    for (let i = 0; i < truth.length; i++) {
        if (i > 0 && truth[i] !== truth[i - 1]) changed = i;
        if (out[i] !== truth[i] && i - changed >= slack) bad.push(i);
    }
    return bad;
}

/** Short words for what a rule asks, for the screen */
export function describeRule(r: Rule): string[] {
    const names = ["thumb", "index", "middle", "ring", "pinky"];
    const out: string[] = [];
    r.want.forEach((w, i) => {
        if (w !== "any") out.push(`${names[i]} ${w === "out" ? "is out" : "is curled"}`);
    });
    if (r.count !== null) out.push(`exactly ${r.count} finger${r.count === 1 ? "" : "s"} out`);
    if (r.pinch !== "any") out.push(r.pinch === "yes" ? `thumb and index touch (gap ≤ ${r.pinchMax})` : `thumb and index apart (gap > ${r.pinchMax})`);
    if (r.thumbDir !== "any") out.push(`thumb points ${r.thumbDir} (±${r.thumbTol}°)`);
    if (r.minScore > 0) out.push(`tracker score ≥ ${r.minScore}`);
    return out.length ? out : ["anything at all"];
}

/** The same debouncer, one frame at a time, for a live camera */
export class LiveDebounce {
    private on = false;
    private up = 0;
    private down = 0;
    push(raw: boolean, hold: number, release: number): boolean {
        if (raw) {
            this.up++;
            this.down = 0;
        } else {
            this.down++;
            this.up = 0;
        }
        if (!this.on && this.up >= Math.max(1, hold)) this.on = true;
        if (this.on && this.down >= Math.max(1, release)) this.on = false;
        return this.on;
    }
    reset() {
        this.on = false;
        this.up = 0;
        this.down = 0;
    }
}
