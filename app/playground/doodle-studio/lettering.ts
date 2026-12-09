// Doodle Studio, "Fun lettering": bubble letters, block letters with a drop shadow, and a name banner.
// The letters are polygons built from a few helpers (a thick line, a rounded corner), so each letter is one big shape to trace.
// The words are short and generic: FUN, HI, WOW.

import type { Pt, Shape } from "./geometry";
import type { Lesson } from "./lessons";
import { PINK, WHITE, YELLOW, bit, curve, line, oval, pen, poly, rect, solid, star, step, type World } from "./kit";

export const LETTER_WORLD: World = { icon: "🔤", title: "Fun lettering", blurb: "Round bubble letters, block letters with a shadow and a banner with a name." };

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The outline of a thick line along a path (a letter stroke). Very sharp corners are cut flat so they do not spike. */
export function thick(centre: Pt[], t: number): Pt[] {
    const norm = (a: Pt, b: Pt): Pt => {
        const l = dist(a, b) || 1;
        return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    };
    const left: Pt[] = [];
    const right: Pt[] = [];
    centre.forEach((p, i) => {
        const nPrev = i > 0 ? norm(centre[i - 1], p) : null;
        const nNext = i < centre.length - 1 ? norm(p, centre[i + 1]) : null;
        if (!nPrev || !nNext) {
            const n = (nPrev ?? nNext)!;
            left.push([p[0] + (n[0] * t) / 2, p[1] + (n[1] * t) / 2]);
            right.push([p[0] - (n[0] * t) / 2, p[1] - (n[1] * t) / 2]);
            return;
        }
        const m: Pt = [nPrev[0] + nNext[0], nPrev[1] + nNext[1]];
        const factor = 1 / (1 + nPrev[0] * nNext[0] + nPrev[1] * nNext[1]); // the miter vector is (n1 + n2) / (1 + n1.n2) * t/2
        const sharp = Math.hypot(m[0], m[1]) * factor > 1.7;
        // the outside of a turn is cut flat when it is very sharp, so it does not spike; the inside always meets in a point
        const turn = nPrev[0] * nNext[1] - nPrev[1] * nNext[0];
        const half = t / 2;
        const side = (s: 1 | -1, outer: boolean): Pt[] =>
            sharp && outer
                ? [[p[0] + s * nPrev[0] * half, p[1] + s * nPrev[1] * half], [p[0] + s * nNext[0] * half, p[1] + s * nNext[1] * half]]
                : [[p[0] + s * m[0] * factor * half, p[1] + s * m[1] * factor * half]];
        left.push(...side(1, turn < 0));
        right.push(...side(-1, turn > 0));
    });
    return [...left, ...right.reverse()];
}

/** Rounds every corner of a polygon (for bubble letters) */
export function rounded(pts: Pt[], r: number): Pt[] {
    const out: Pt[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
        const [a, p, b] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n]];
        const d = Math.min(r, dist(a, p) / 2.2, dist(p, b) / 2.2);
        const from: Pt = [p[0] + ((a[0] - p[0]) / dist(a, p)) * d, p[1] + ((a[1] - p[1]) / dist(a, p)) * d];
        const to: Pt = [p[0] + ((b[0] - p[0]) / dist(b, p)) * d, p[1] + ((b[1] - p[1]) / dist(b, p)) * d];
        for (let s = 0; s <= 5; s++) {
            const u = s / 5;
            out.push([(1 - u) ** 2 * from[0] + 2 * u * (1 - u) * p[0] + u * u * to[0], (1 - u) ** 2 * from[1] + 2 * u * (1 - u) * p[1] + u * u * to[1]]);
        }
    }
    return out;
}

type Letter = (x: number, y: number, w: number, h: number, t: number) => Pt[];
const move = (pts: Pt[], x: number, y: number): Pt[] => pts.map(([a, b]) => [a + x, b + y]);
/** keeps a letter inside its box: sharp corners are cut flat at the top and bottom, like in a font */
const boxed = (pts: Pt[], w: number, h: number): Pt[] => pts.map(([a, b]) => [Math.min(w, Math.max(0, a)), Math.min(h, Math.max(0, b))]);
export const LETTERS: Record<string, Letter> = {
    F: (x, y, w, h, t) => move([[0, 0], [w, 0], [w, t], [t, t], [t, h * 0.4], [w * 0.8, h * 0.4], [w * 0.8, h * 0.4 + t], [t, h * 0.4 + t], [t, h], [0, h]], x, y),
    H: (x, y, w, h, t) => move([[0, 0], [t, 0], [t, h * 0.4], [w - t, h * 0.4], [w - t, 0], [w, 0], [w, h], [w - t, h], [w - t, h * 0.4 + t], [t, h * 0.4 + t], [t, h], [0, h]], x, y),
    I: (x, y, w, h) => move([[0, 0], [w, 0], [w, h], [0, h]], x, y),
    U: (x, y, w, h, t) => move(boxed(thick([[t / 2, 0], [t / 2, h - t / 2], [w - t / 2, h - t / 2], [w - t / 2, 0]], t), w, h), x, y),
    N: (x, y, w, h, t) => move(boxed(thick([[t / 2, h], [t / 2, 0], [w - t / 2, h], [w - t / 2, 0]], t), w, h), x, y),
    W: (x, y, w, h, t) => move(boxed(thick([[t / 3, 0], [w * 0.25, h - t / 3], [w * 0.5, h * 0.3], [w * 0.75, h - t / 3], [w - t / 3, 0]], t), w, h), x, y),
};
const letter = (ch: string, x: number, y: number, w: number, h: number, t: number): Shape => poly(...LETTERS[ch](x, y, w, h, t));
const bubble = (ch: string, x: number, y: number, w: number, h: number, t: number): Shape => poly(...rounded(LETTERS[ch](x, y, w, h, t), t * 0.42));
const shifted = (s: Shape, dx: number, dy: number): Shape => (s.k === "poly" ? poly(...move(s.pts, dx, dy)) : s);

export function letterLessons(world: number): Lesson[] {
    const shine = (x: number, y: number) => bit(curve([x, y + 40], [x + 6, y + 14], [x + 34, y]), pen(WHITE, 7));
    const BUB = 66;
    return [
        {
            id: "le-bubble",
            world,
            icon: "🫧",
            title: "Bubble letters: FUN",
            skill: "Round, puffy letters",
            tip: "Bubble letters are fat letters with no sharp corners. Draw the letter fat, round every corner, then add a white shine. Keep all the letters the same height.",
            steps: [
                step("The letter F, nice and fat. Round every corner!", [bubble("F", 40, 100, 140, 230, BUB)], solid("#f472b6"), { extras: [shine(66, 124)] }),
                step("The letter U: a fat round cup.", [bubble("U", 225, 100, 140, 230, BUB)], solid("#60a5fa"), { extras: [shine(250, 124)] }),
                step("The letter N: two posts and a slide.", [bubble("N", 405, 100, 150, 230, 46)], solid("#facc15"), { extras: [shine(436, 124)] }),
                step("A line under the word, like a wave.", [curve([60, 375], [200, 358], [400, 380], [540, 362])], pen("#7c3aed", 8)),
                step("Two sparkly stars above.", [star(90, 50, 34), star(515, 50, 34)], solid(YELLOW, 2, "#ca8a04")),
                step("Two little hearts, one on each side.", [oval(40, 400, 36, 30), oval(560, 405, 36, 30)], solid(PINK, 2, "#be185d")),
            ],
        },
        {
            id: "le-block",
            world,
            icon: "🧱",
            title: "Block letters with a shadow: HI",
            skill: "A drop shadow makes letters pop off the page",
            tip: "A drop shadow is a copy of the letter, moved down and to the right and drawn FIRST, behind it. It makes the letters look like they float above the paper.",
            steps: [
                step("First the shadow of the H, a dark copy.", [letter("H", 108, 88, 180, 240, 56)], solid("#64748b")),
                step("Now the H itself, a little up and to the left, in front of its shadow.", [letter("H", 90, 70, 180, 240, 56)], solid("#fb923c")),
                step("The shadow of the I.", [shifted(letter("I", 348, 70, 56, 240, 56), 18, 18)], solid("#64748b")),
                step("The I in front of its shadow.", [letter("I", 348, 70, 56, 240, 56)], solid("#38bdf8")),
                step("A shine on each leg of the H: two short white lines.", [line(108, 92, 108, 140), line(232, 92, 232, 140)], pen("#fffbeb", 6)),
                step("A line under the word.", [line(70, 382, 530, 382)], pen("#334155", 8)),
            ],
        },
        {
            id: "le-banner",
            world,
            icon: "🎀",
            title: "A name banner: WOW",
            skill: "Letters that fit inside a banner",
            tip: "A banner is a long rectangle with notched ends. Plan the space first: draw the banner, then fit the letters in the middle, the same height. Use the same spacing between letters.",
            steps: [
                step("The two folded ends behind the banner.", [poly([30, 150], [120, 150], [120, 290], [30, 290], [62, 220]), poly([570, 150], [480, 150], [480, 290], [570, 290], [538, 220])], solid("#ea580c")),
                step("The banner itself: a long rectangle in front.", [rect(85, 110, 430, 220)], solid("#fde68a")),
                step("The first W: two valleys.", [letter("W", 100, 160, 150, 120, 36)], solid("#ef4444")),
                step("The O: first its outer oval.", [oval(300, 220, 112, 124)], solid("#3b82f6")),
                step("The hole in the O: a smaller oval inside.", [oval(300, 220, 44, 62)], solid("#fde68a")),
                step("The second W.", [letter("W", 350, 160, 150, 120, 36)], solid("#ef4444")),
                step("A star above and a star below.", [star(300, 60, 36), star(300, 392, 34)], solid(YELLOW, 2, "#ca8a04")),
            ],
        },
    ];
}
