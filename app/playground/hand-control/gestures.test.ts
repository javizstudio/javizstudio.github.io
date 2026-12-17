// Checks hand control with made-up hands: every combination of raised fingers, turned, near and far, left and right
// hands, with camera jitter. Also the "hold it steady" timer and what each gesture does in a question.
// Run with: npm run test:hands
import { Steady, actionFor, classify, fingersUp, gestureLabel, isPinch, isThumbsUp, pointer, type Gesture, type Hand, type P } from "./gestures";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

type Make = { up: boolean[]; angle?: number; scale?: number; at?: P; mirror?: boolean; jitter?: number; pinch?: boolean; rnd?: () => number };
/** A hand in "hand units" (wrist to middle knuckle = 1), palm facing the camera, fingers up; then turned, sized and placed. */
function makeHand({ up, angle = 0, scale = 0.18, at = { x: 0.5, y: 0.7 }, mirror = false, jitter = 0, pinch = false, rnd = seeded(1) }: Make): Hand {
    const pts: [number, number][] = Array(21).fill([0, 0]);
    pts[0] = [0, 0];
    const bases: [number, number][] = [
        [0.32, -0.95],
        [0.1, -1.0],
        [-0.12, -0.95],
        [-0.32, -0.85],
    ];
    const lengths = [1, 1.08, 1, 0.8];
    bases.forEach((b, f) => {
        const L = lengths[f];
        const i = 5 + f * 4;
        const lean = b[0] * 0.25; // fingers spread a little
        pts[i] = b;
        if (up[f + 1]) {
            pts[i + 1] = [b[0] + lean * 0.45, b[1] - 0.45 * L];
            pts[i + 2] = [b[0] + lean * 0.75, b[1] - 0.75 * L];
            pts[i + 3] = [b[0] + lean, b[1] - 1.0 * L];
        } else {
            // curled into the palm
            pts[i + 1] = [b[0], b[1] - 0.32 * L];
            pts[i + 2] = [b[0] * 0.95, b[1] - 0.12 * L];
            pts[i + 3] = [b[0] * 0.9, b[1] + 0.18];
        }
    });
    pts[1] = [0.3, -0.2];
    if (pinch) {
        // index bent forward and the thumb meets it
        pts[6] = [0.42, -1.3];
        pts[7] = [0.55, -1.38];
        pts[8] = [0.68, -1.3];
        pts[2] = [0.55, -0.45];
        pts[3] = [0.68, -0.82];
        pts[4] = [0.72, -1.22];
    } else if (up[0]) {
        pts[2] = [0.55, -0.4];
        pts[3] = [0.78, -0.65];
        pts[4] = [1.0, -0.85];
    } else {
        pts[2] = [0.42, -0.42];
        pts[3] = [0.3, -0.6];
        pts[4] = [0.08, -0.64];
    }
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return pts.map(([x, y]) => {
        const mx = mirror ? -x : x;
        const [rx, ry] = [mx * c - y * s, mx * s + y * c];
        return { x: at.x + rx * scale + (rnd() - 0.5) * jitter * scale, y: at.y + ry * scale + (rnd() - 0.5) * jitter * scale, z: 0 };
    });
}
const deg = (a: number) => (a * Math.PI) / 180;
const combos = Array.from({ length: 32 }, (_, m) => [0, 1, 2, 3, 4].map((b) => !!(m & (1 << b))));
const expectCount = (up: boolean[]) => {
    const others = up.slice(1).filter(Boolean).length;
    return others + (up[0] && others > 0 ? 1 : 0);
};

// ---------- every finger combination, many ways ----------
let hands = 0;
const rnd = seeded(7);
for (const up of combos) {
    for (const angle of [-35, -15, 0, 15, 35]) {
        for (const mirror of [false, true]) {
            for (const scale of [0.08, 0.18, 0.3]) {
                const h = makeHand({ up, angle: deg(angle), scale, mirror, jitter: 0.06, rnd });
                hands++;
                const where = `fingers ${up.map(Number).join("")} angle ${angle} ${mirror ? "left" : "right"} size ${scale}`;
                const got = fingersUp(h);
                if (JSON.stringify(got) !== JSON.stringify(up)) fail(where, `read ${got.map(Number).join("")}`);
                const g = classify([h]);
                const want = expectCount(up);
                if (!(g.kind === "count" && g.n === want)) fail(where, `classified as ${gestureLabel(g)}, want ${want} fingers`);
                if (isPinch(h)) fail(where, "read as a pinch");
            }
        }
    }
}
// the usual ways children show numbers
const show = (n: number, opt: Partial<Make> = {}) => makeHand({ up: n === 0 ? [false, false, false, false, false] : n === 5 ? [true, true, true, true, true] : [false, ...[1, 2, 3, 4].map((f) => f <= n)], ...opt });
for (let n = 0; n <= 5; n++) eq(`showing ${n}`, classify([show(n)]), { kind: "count", n });
eq("two hands add up: 5 + 3", classify([show(5, { at: { x: 0.3, y: 0.7 } }), show(3, { at: { x: 0.7, y: 0.7 }, mirror: true })]), { kind: "count", n: 8 });
eq("two open hands are 10", classify([show(5, { at: { x: 0.3, y: 0.7 } }), show(5, { at: { x: 0.7, y: 0.7 }, mirror: true })]), { kind: "count", n: 10 });
eq("no hands", classify([]), { kind: "none" });

// ---------- thumbs up and pinch ----------
const thumbOnly = [true, false, false, false, false];
for (const angle of [-90, -70, -50]) for (const mirror of [false, true]) {
    const h = makeHand({ up: thumbOnly, angle: deg(mirror ? -angle : angle), mirror, jitter: 0.05, rnd });
    if (!isThumbsUp(h)) fail(`thumbs up at ${angle} ${mirror ? "left" : "right"}`, "not recognised");
    eq(`thumbs up gesture at ${angle} ${mirror ? "left" : "right"}`, classify([h]).kind, "thumbsUp");
}
eq("a thumb out sideways is not a thumbs up", isThumbsUp(makeHand({ up: thumbOnly, angle: deg(60) })), false);
eq("a thumbs up pointing down is not a thumbs up", isThumbsUp(makeHand({ up: thumbOnly, angle: deg(150) })), false);
eq("a lone thumb does not count as 1", classify([makeHand({ up: thumbOnly })]), { kind: "count", n: 0 });
eq("thumbs up needs the other fingers folded", isThumbsUp(makeHand({ up: [true, true, false, false, false], angle: deg(-70) })), false);
for (const angle of [-30, 0, 30]) for (const scale of [0.1, 0.25]) {
    const h = makeHand({ up: [false, false, true, true, true], pinch: true, angle: deg(angle), scale, jitter: 0.04, rnd });
    eq(`pinch at ${angle} size ${scale}`, [isPinch(h), classify([h]).kind], [true, "pinch"]);
}
eq("a pinch wins over counting", classify([makeHand({ up: [false, false, true, true, true], pinch: true }), show(5, { at: { x: 0.2, y: 0.5 } })]).kind, "pinch");
eq("an open hand is not a pinch", isPinch(show(5)), false);

// ---------- the pointer ----------
{
    const h = show(1, { at: { x: 0.3, y: 0.6 } });
    const p = pointer(h);
    eq("the pointer is the index tip, mirrored", [Math.abs(p.x - (1 - h[8].x)) < 1e-9, p.y === h[8].y], [true, true]);
    eq("pointing right on the camera moves left on screen", pointer(show(1, { at: { x: 0.8, y: 0.6 } })).x < 0.5, true);
}

// ---------- holding a gesture steady ----------
{
    const s = new Steady(900, 160, 250);
    const three: Gesture = { kind: "count", n: 3 };
    const two: Gesture = { kind: "count", n: 2 };
    const feed = (g: Gesture, from: number, to: number, step = 33) => {
        const fires: Gesture[] = [];
        for (let t = from; t <= to; t += step) {
            const r = s.update(g, t);
            if (r.fire) fires.push(r.fire);
        }
        return fires;
    };
    eq("nothing fires too early", feed(three, 0, 900), []);
    eq("it fires once after the hold", feed(three, 933, 1300).length, 1);
    eq("it does not repeat while held", feed(three, 1333, 4000), []);
    eq("a short flicker to 2 does not reset", (feed(two, 4033, 4100), feed(three, 4133, 6000)), []);
    eq("changing to 2 and holding fires 2", feed(two, 6033, 7300), [two]);
    eq("showing 3 again after a change fires again", feed(three, 7333, 8600), [three]);
    s.reset();
    eq("a pinch fires faster", feed({ kind: "pinch" }, 0, 500).length, 1);
    s.reset();
    eq("no hand never fires", feed({ kind: "none" }, 0, 3000), []);
    s.reset();
    const p = new Steady(900, 160);
    p.update(three, 0);
    p.update(three, 200);
    const mid = p.update(three, 560);
    eq("progress grows while holding", mid.progress > 0.2 && mid.progress < 0.8, true);
    // jittery readings: 3 with occasional single-frame 2s and 4s still fires exactly once
    const q = new Steady(900, 160);
    const r2 = seeded(3);
    let fired = 0;
    for (let t = 0; t < 3000; t += 33) if (q.update(r2() < 0.15 ? { kind: "count", n: r2() < 0.5 ? 2 : 4 } : three, t).fire) fired++;
    eq("flickery readings still fire once", fired, 1);
}

// ---------- what a gesture does ----------
const C = (n: number): Gesture => ({ kind: "count", n });
eq("choice: 2 fingers picks the 2nd answer", actionFor(C(2), { kind: "choice", n: 4 }), { kind: "choose", index: 1 });
eq("choice: more fingers than answers explains", actionFor(C(5), { kind: "choice", n: 3 })?.kind, "say");
eq("choice: a fist does nothing", actionFor(C(0), { kind: "choice", n: 3 }), null);
eq("number: fingers type a digit", actionFor(C(7), { kind: "number", typed: "", maxDigits: 3 }), { kind: "type", typed: "7" });
eq("number: a second digit", actionFor(C(2), { kind: "number", typed: "1", maxDigits: 3 }), { kind: "type", typed: "12" });
eq("number: a fist types 0 after a digit", actionFor(C(0), { kind: "number", typed: "2", maxDigits: 3 }), { kind: "type", typed: "20" });
eq("number: a fist first does nothing", actionFor(C(0), { kind: "number", typed: "", maxDigits: 3 }), null);
eq("number: ten fingers is 10", actionFor(C(10), { kind: "number", typed: "", maxDigits: 3 }), { kind: "type", typed: "10" });
eq("number: ten fingers after a digit explains", actionFor(C(10), { kind: "number", typed: "3", maxDigits: 3 })?.kind, "say");
eq("number: thumbs up checks", actionFor({ kind: "thumbsUp" }, { kind: "number", typed: "12", maxDigits: 3 }), { kind: "submit" });
eq("number: thumbs up with nothing typed explains", actionFor({ kind: "thumbsUp" }, { kind: "number", typed: "", maxDigits: 3 })?.kind, "say");
eq("number: no more digits than allowed", actionFor(C(4), { kind: "number", typed: "123", maxDigits: 3 })?.kind, "say");
eq("next: thumbs up goes on", actionFor({ kind: "thumbsUp" }, { kind: "next" }), { kind: "next" });
eq("next: fingers do nothing", actionFor(C(3), { kind: "next" }), null);
eq("a pinch always clicks", [actionFor({ kind: "pinch" }, { kind: "idle" }), actionFor({ kind: "pinch" }, { kind: "choice", n: 2 })], [{ kind: "click" }, { kind: "click" }]);
eq("idle does nothing", actionFor(C(3), { kind: "idle" }), null);

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${hands} made-up hands (every finger combination, turned, near and far, left and right, with jitter) read correctly; thumbs up, pinch, the steady timer and the game actions behave`);
if (failed) {
    for (const [w, m] of [...problems].slice(0, 25)) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
