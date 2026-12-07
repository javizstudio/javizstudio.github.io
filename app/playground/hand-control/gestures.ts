// Hand control: turns the 21 hand points that the camera model finds into simple gestures a child can make:
// hold up 0 to 10 fingers, give a thumbs up, or pinch (thumb and index finger touching) to press what you point at.
// No camera, React or model here, so the tests can check it with made-up hands.
//
// Points follow MediaPipe's hand model: 0 wrist; thumb 1-4; index 5-8; middle 9-12; ring 13-16; little finger 17-20.
// x and y go from 0 to 1 across the camera picture (y grows downwards).

export type P = { x: number; y: number; z?: number };
export type Hand = P[];

export const WRIST = 0;
const FINGERS = [
    [5, 6, 7, 8],
    [9, 10, 11, 12],
    [13, 14, 15, 16],
    [17, 18, 19, 20],
];
const d = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/** The size of the hand in the picture (wrist to the knuckle of the middle finger), so everything works near or far */
export const handSize = (h: Hand) => d(h[0], h[9]) || 1e-6;

/** Is a finger straight? Its tip is further from the wrist than its middle joint, and the finger is not folded back. */
function fingerOut(h: Hand, [mcp, pip, , tip]: number[]): boolean {
    const w = h[WRIST];
    const straight = d(h[tip], w) > d(h[pip], w) * 1.15;
    const long = d(h[tip], h[mcp]) > handSize(h) * 0.55;
    return straight && long;
}

/** Is the thumb out to the side? Its tip is well away from the base of the index and the little finger. */
function thumbOut(h: Hand): boolean {
    const s = handSize(h);
    const awayFromPalm = d(h[4], h[9]) > s * 0.62;
    const pastJoint = d(h[4], h[17]) > d(h[3], h[17]) * 1.05;
    return awayFromPalm && pastJoint;
}

/** Which fingers are up: [thumb, index, middle, ring, little finger] */
export const fingersUp = (h: Hand): boolean[] => [thumbOut(h), ...FINGERS.map((f) => fingerOut(h, f))];

/** Thumb and index tips touching, with the index reaching out (a fist also brings them close, but curled into the palm) */
export const isPinch = (h: Hand) => d(h[4], h[8]) < handSize(h) * 0.32 && d(h[8], h[WRIST]) > handSize(h) * 1.1;

/** A thumbs up: only the thumb is out, pointing up above the hand */
export function isThumbsUp(h: Hand): boolean {
    const [thumb, ...rest] = fingersUp(h);
    if (!thumb || rest.some(Boolean)) return false;
    return h[4].y < h[5].y - handSize(h) * 0.35 && h[4].y < h[WRIST].y;
}

export type Gesture =
    | { kind: "none" }
    | { kind: "count"; n: number }
    | { kind: "thumbsUp" }
    | { kind: "pinch" };

/** One reading of all the hands in view. Fingers of both hands are added, so two hands can show up to 10. */
export function classify(hands: Hand[]): Gesture {
    if (!hands.length) return { kind: "none" };
    if (hands.some(isPinch)) return { kind: "pinch" };
    if (hands.length === 1 && isThumbsUp(hands[0])) return { kind: "thumbsUp" };
    // A lone thumb that is not a thumbs up is ignored, so a relaxed hand does not count as 1.
    const n = hands.reduce((sum, h) => {
        const up = fingersUp(h);
        const others = up.slice(1).filter(Boolean).length;
        return sum + others + (up[0] && others > 0 ? 1 : 0);
    }, 0);
    // A closed fist is 0, which is only an answer if every hand is clearly a fist
    return { kind: "count", n: Math.min(10, n) };
}

/** Where the child is pointing: the tip of the index finger, mirrored so it moves like a mirror. 0..1 of the screen. */
export const pointer = (h: Hand): P => ({ x: 1 - h[8].x, y: h[8].y });

export const sameGesture = (a: Gesture, b: Gesture) => a.kind === b.kind && (a.kind !== "count" || (b.kind === "count" && a.n === b.n));
export const gestureLabel = (g: Gesture) => (g.kind === "count" ? `${g.n} finger${g.n === 1 ? "" : "s"}` : g.kind === "thumbsUp" ? "👍 thumbs up" : g.kind === "pinch" ? "🤏 pinch" : "no hand");

/**
 * A gesture only counts after it is held steady for a moment, and then only once: to give the same answer again,
 * the hand has to change first (put it down, or show something else). Short flickers in between are ignored.
 */
export class Steady {
    private current: Gesture = { kind: "none" };
    private since = 0;
    private fired = false;
    private lastSeen = 0;
    constructor(
        readonly holdMs = 900,
        /** how long a different reading must last before it replaces the current one (smooths out flicker) */
        readonly graceMs = 160,
        readonly pinchMs = 250,
    ) {}
    private candidate: Gesture | null = null;
    private candidateSince = 0;

    /** Feed one reading. Returns the gesture once when it has been held long enough, and how far along the hold is (0..1). */
    update(g: Gesture, now: number): { fire?: Gesture; progress: number; current: Gesture } {
        if (sameGesture(g, this.current)) {
            this.candidate = null;
            this.lastSeen = now;
        } else {
            if (!this.candidate || !sameGesture(this.candidate, g)) {
                this.candidate = g;
                this.candidateSince = now;
            }
            if (now - this.candidateSince >= this.graceMs) {
                this.current = g;
                this.since = this.candidateSince;
                this.fired = false;
                this.candidate = null;
            }
        }
        const need = this.current.kind === "pinch" ? this.pinchMs : this.holdMs;
        const held = now - this.since;
        const progress = this.current.kind === "none" || this.fired ? 0 : Math.min(1, held / need);
        if (!this.fired && this.current.kind !== "none" && held >= need) {
            this.fired = true;
            return { fire: this.current, progress: 1, current: this.current };
        }
        return { progress, current: this.current };
    }
    reset() {
        this.current = { kind: "none" };
        this.candidate = null;
        this.fired = false;
        this.since = this.lastSeen = 0;
    }
}

// ---------- what a gesture does in a game ----------
export type Ask =
    /** pick one of n answers by holding up 1..n fingers */
    | { kind: "choice"; n: number }
    /** type a number with fingers, digit by digit; thumbs up checks it */
    | { kind: "number"; typed: string; maxDigits: number }
    /** the answer is shown; thumbs up goes on */
    | { kind: "next" }
    | { kind: "idle" };

export type Action = { kind: "choose"; index: number } | { kind: "type"; typed: string } | { kind: "submit" } | { kind: "next" } | { kind: "click" } | { kind: "say"; text: string };

/** What a steady gesture means in the current question */
export function actionFor(g: Gesture, ask: Ask): Action | null {
    if (g.kind === "pinch") return { kind: "click" };
    if (ask.kind === "idle" || g.kind === "none") return null;
    if (ask.kind === "next") return g.kind === "thumbsUp" ? { kind: "next" } : null;
    if (ask.kind === "choice") {
        if (g.kind === "thumbsUp") return { kind: "say", text: `Hold up 1 to ${ask.n} fingers to choose an answer.` };
        if (g.n >= 1 && g.n <= ask.n) return { kind: "choose", index: g.n - 1 };
        return g.n === 0 ? null : { kind: "say", text: `There are only ${ask.n} answers. Hold up 1 to ${ask.n} fingers.` };
    }
    // a number answer
    if (g.kind === "thumbsUp") return ask.typed ? { kind: "submit" } : { kind: "say", text: "Show the number with your fingers first, then thumbs up." };
    if (g.n === 10) {
        // ten fingers is the number 10 when nothing is typed yet; otherwise it is too many for one digit
        if (!ask.typed && ask.maxDigits >= 2) return { kind: "type", typed: "10" };
        return { kind: "say", text: "One digit at a time: 0 to 9 fingers." };
    }
    if (ask.typed.length >= ask.maxDigits) return { kind: "say", text: "That is enough digits. Thumbs up to check, or pinch ⌫ to delete." };
    if (g.n === 0 && !ask.typed) return null; // a fist before any digit is just a resting hand
    return { kind: "type", typed: ask.typed + String(g.n) };
}
