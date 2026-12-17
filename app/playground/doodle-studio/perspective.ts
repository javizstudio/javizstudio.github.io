// Doodle Studio, "One-point perspective": a horizon line and ONE vanishing point. Lines that go away from us all
// point at that dot. A road, train tracks, a hallway and 3D block letters. Dashed guide lines to the dot are drawn for the child.
// A step with `toVp` has every straight line (traced or dashed) on a line through the lesson's vanishing point; the test checks it.

import type { Pt, Shape } from "./geometry";
import type { Lesson, Step } from "./lessons";
import { LETTERS } from "./lettering";
import { INK, WHITE, YELLOW, bit, circle, dashed, dot, line, oval, pen, poly, rect, solid, star, step, type World } from "./kit";

export const PERSPECTIVE_WORLD: World = { icon: "🛤", title: "One-point perspective", blurb: "Everything that goes away from you points at one dot on the horizon. Roads, tracks, a hallway and 3D letters." };

const TIP = "Draw the horizon line, then a vanishing point on it. Every line that goes away from you must point at that dot. Things get smaller as they get close to it.";
const VP_DOT = (p: Pt) => dot(p[0], p[1], 14, "#ef4444");
/** the point `k` of the way from the vanishing point to `p` */
const toward = (vp: Pt, p: Pt, k: number): Pt => [vp[0] + (p[0] - vp[0]) * k, vp[1] + (p[1] - vp[1]) * k];
/** the point on the line a-b at this x */
const atX = (a: Pt, b: Pt, x: number): Pt => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];

export function perspectiveLessons(world: number): Lesson[] {
    const horizon = (vp: Pt, say: string) => step(say, [line(20, vp[1], 580, vp[1])], pen("#475569", 4), { extras: [VP_DOT(vp)], text: { x: vp[0], y: vp[1] - 26, t: "vanishing point", size: 17 } });
    const dash = (a: Pt, b: Pt) => bit(line(a[0], a[1], b[0], b[1]), dashed());
    const hills = (y: number) => step("Two hills far away, sitting on the horizon.", [poly([20, y], [110, y - 70], [210, y]), poly([390, y], [480, y - 80], [580, y])], solid("#bbf7d0"));

    // ----- a road -----
    const R: Pt = [300, 185];
    const poleBase: Pt = [545, 440];
    const poleTop: Pt = [545, 70];
    const pole = (s: number): Shape => {
        const b = toward(R, poleBase, s);
        const t = toward(R, poleTop, s);
        return line(b[0], b[1], t[0], t[1]);
    };
    const road: Lesson = {
        id: "pe-road",
        world,
        icon: "🛣",
        title: "A road to the horizon",
        skill: "A road narrows to the vanishing point",
        tip: TIP + " A road looks like a long triangle with its point at the dot.",
        vp: R,
        steps: [
            horizon(R, "The horizon: a flat line across. The red dot is the vanishing point."),
            step("Two road edges: start at the bottom and go up to the dot.", [line(100, 440, R[0], R[1]), line(500, 440, R[0], R[1])], pen(INK, 5), { toVp: true }),
            hills(R[1]),
            step("Colour the road grey.", [poly([100, 440], R, [500, 440])], solid("#94a3b8")),
            step("The white line in the middle: one dashed line to the dot.", [line(300, 440, R[0], R[1])], dashed(WHITE, 6), { toVp: true }),
            step("A pole near us. Dashed lines show where the other poles go!", [pole(1)], pen("#92400e", 8), { extras: [dash(poleTop, R), dash(poleBase, R)] }),
            step("Two more poles, smaller and closer to the dot. Stay between the dashes.", [pole(0.7), pole(0.5)], pen("#92400e", 8)),
        ],
    };

    // ----- train tracks -----
    const T: Pt = [300, 200];
    const rail = (x: number): Pt => [x, 440];
    const tieAt = (y: number): Shape => {
        const k = (y - T[1]) / (440 - T[1]);
        return line(T[0] + (150 - T[0]) * k, y, T[0] + (450 - T[0]) * k, y);
    };
    const tracks: Lesson = {
        id: "pe-tracks",
        world,
        icon: "🚂",
        title: "Train tracks",
        skill: "Equal things get closer together as they go away",
        tip: TIP + " The wooden ties are the same distance apart in real life, but in your picture they bunch up as they go away.",
        vp: T,
        steps: [
            horizon(T, "The horizon, with the vanishing point."),
            step("The stones under the tracks: a long triangle with its point at the dot.", [poly([60, 440], T, [540, 440])], solid("#d6d3d1")),
            step("Two rails. Start at the bottom, go to the dot.", [line(...rail(150), T[0], T[1]), line(...rail(450), T[0], T[1])], pen("#475569", 6), { toVp: true }),
            step("Two wooden ties across the rails. The rest appear, closer and closer!", [tieAt(430), tieAt(350)], pen("#92400e", 9), { extras: [300, 266, 244, 230, 220].map((y) => bit(tieAt(y), pen("#92400e", 5))) }),
            hills(T[1]),
            step("Two bushes beside the track.", [oval(95, 232, 140, 70), oval(505, 228, 120, 60)], solid("#4ade80")),
            step("The sun in the sky.", [circle(300, 80, 80)], solid(YELLOW, 3, "#ca8a04")),
        ],
    };

    // ----- a hallway -----
    const V: Pt = [300, 215];
    const K = 0.3;
    const outer = { l: 20, t: 20, r: 580, b: 430 };
    const corners: Pt[] = [[outer.l, outer.t], [outer.r, outer.t], [outer.r, outer.b], [outer.l, outer.b]];
    const back = corners.map((c) => toward(V, c, K));
    const [bTL, bTR, bBR, bBL] = back;
    // a window on the left wall: its corners sit on the lines that run to the dot
    const wallY = (fromTop: boolean, x: number) => atX(fromTop ? corners[0] : corners[3], fromTop ? bTL : bBL, x)[1];
    const win = (x: number, f0: number, f1: number): [Pt, Pt] => [[x, wallY(true, x) + (wallY(false, x) - wallY(true, x)) * f0], [x, wallY(true, x) + (wallY(false, x) - wallY(true, x)) * f1]];
    const [w1a, w1b] = win(70, 0.25, 0.6);
    const [w2a, w2b] = win(150, 0.25, 0.6);
    const hall: Lesson = {
        id: "pe-hallway",
        world,
        icon: "🚪",
        title: "A long hallway",
        skill: "The corners of a room all line up with the dot",
        tip: TIP + " In a hallway, the edge where the floor meets the wall is a line that goes to the dot.",
        vp: V,
        steps: [
            step("The near end of the hallway: a big rectangle.", [rect(outer.l, outer.t, outer.r - outer.l, outer.b - outer.t)], pen(INK, 5)),
            step("The far end: a small rectangle in the middle. The dashes lead to the red dot.", [rect(bTL[0], bTL[1], bTR[0] - bTL[0], bBL[1] - bTL[1])], pen(INK, 5), { toVp: true, extras: [VP_DOT(V), ...back.map((b) => dash(b, V))] }),
            step("Join the top corners to the far end. These lines go to the dot.", [line(...corners[0], ...bTL), line(...corners[1], ...bTR)], pen(INK, 5), { toVp: true }),
            step("Join the bottom corners too.", [line(...corners[3], ...bBL), line(...corners[2], ...bBR)], pen(INK, 5), { toVp: true }),
            step("The floor and the ceiling.", [poly(corners[3], bBL, bBR, corners[2]), poly(corners[0], bTL, bTR, corners[1])], solid("#fcd9a0")),
            step("The two side walls.", [poly(corners[0], bTL, bBL, corners[3]), poly(corners[1], bTR, bBR, corners[2])], solid("#e0e7ff")),
            step("A door at the far end.", [rect(268, 196, 64, 82)], solid("#b9835a")),
            step("A window on the left wall: its edges follow the dashes to the dot.", [poly(w1a, w2a, w2b, w1b)], solid("#7cc4f5"), { fine: true }),
        ],
    };

    // ----- 3D letters -----
    const L: Pt = [300, 90];
    const KL = 0.8;
    const frontH = LETTERS.H(80, 200, 170, 190, 50);
    const frontI = LETTERS.I(340, 200, 50, 190, 50);
    const letter3d = (front: Pt[], name: string, color: string, sides: string): Step[] => {
        const backPts = front.map((p) => toward(L, p, KL));
        const quads = front.map((p, i) => bit(poly(p, front[(i + 1) % front.length], backPts[(i + 1) % front.length], backPts[i]), solid(sides, 2)));
        return [
            step(`The back of the ${name}: a smaller copy, closer to the dot. The sides appear!`, [poly(...backPts)], solid(sides, 3), { toVp: true, extras: quads }),
            step(`The front of the ${name}: bigger and lower. It covers the sides.`, [poly(...front)], solid(color, 3), { toVp: true }),
        ];
    };
    const letters: Lesson = {
        id: "pe-letters",
        world,
        icon: "🔠",
        title: "3D block letters",
        skill: "Letters that go back towards the dot",
        tip: TIP + " Draw the BACK of the letter first, small, then the front on top, bigger. The sides fill in the space between.",
        vp: L,
        steps: [
            horizon(L, "The horizon and the vanishing point, high up."),
            ...letter3d(frontH, "H", "#fb923c", "#c2410c"),
            ...letter3d(frontI, "I", "#38bdf8", "#0369a1"),
            step("A flat line for the ground.", [line(50, 415, 550, 415)], pen("#475569", 5)),
            step("Two stars in the sky.", [star(70, 40, 24), star(530, 40, 24)], solid(YELLOW, 2, "#ca8a04")),
        ],
    };
    return [road, tracks, hall, letters];
}
