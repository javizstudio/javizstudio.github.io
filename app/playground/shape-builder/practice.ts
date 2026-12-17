// Seeded practice rounds for Shape Builder. The right answers all come from the engine in geometry.ts.
import { angleType, classifyQuad, missingInTriangle, missingOnLine, polygonName, regularPolygon, symmetryLines, TRAPEZIUM_NAME, type Pt } from "./geometry";
import type { Choice } from "./levels";
import { SOLIDS, countsOf, type PolySolid } from "./solids";

export function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
type Rand = () => number;
const int = (r: Rand, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pickOne = <T,>(r: Rand, list: T[]): T => list[Math.floor(r() * list.length)];
function shuffle<T>(r: Rand, list: T[]): T[] {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
/** The right answer plus two different wrong ones, in a random order. */
function three(r: Rand, correct: string, wrongs: string[]): { options: string[]; answer: number } {
    const w = [...new Set(wrongs)].filter((x) => x !== correct);
    const options = shuffle(r, [correct, ...shuffle(r, w).slice(0, 2)]);
    return { options, answer: options.indexOf(correct) };
}
const P = (x: number, y: number): Pt => ({ x, y });
const QUADS: Record<string, Pt[]> = {
    square: [P(0, 0), P(2, 0), P(2, 2), P(0, 2)],
    rectangle: [P(0, 0), P(3, 0), P(3, 2), P(0, 2)],
    rhombus: [P(1, 0), P(2, 1.5), P(1, 3), P(0, 1.5)],
    parallelogram: [P(0, 2), P(3, 2), P(4, 0), P(1, 0)],
    kite: [P(2, 0), P(3, 1), P(2, 4), P(1, 1)],
    trapezium: [P(0, 2), P(3, 2), P(4, 0), P(-1, 0)],
};
const QUAD_LABEL = (name: string) => (name === "trapezium" ? TRAPEZIUM_NAME : name);

const kinds: ((r: Rand) => Choice)[] = [
    (r) => {
        const n = int(r, 3, 8);
        const name = polygonName(n);
        return { prompt: "What is this shape called?", figure: { kind: "poly", pts: regularPolygon(n, 1, -90) }, ...three(r, name, [3, 5, 6, 7, 8].map(polygonName)), explain: `${n} sides make a ${name}.` };
    },
    (r) => {
        const n = int(r, 3, 8);
        return { prompt: "How many corners (vertices) does this shape have?", figure: { kind: "poly", pts: regularPolygon(n, 1, -90), marks: "corners" }, ...three(r, String(n), [String(n - 1), String(n + 1), String(n + 2), String(2 * n)]), explain: "A flat shape has as many corners as sides." };
    },
    (r) => {
        const name = pickOne(r, Object.keys(QUADS));
        const best = classifyQuad(QUADS[name]).best;
        return { prompt: "What is the best name for this shape?", figure: { kind: "poly", pts: QUADS[name] }, ...three(r, QUAD_LABEL(best), Object.keys(QUADS).map(QUAD_LABEL)), explain: `It is a ${QUAD_LABEL(best)}.` };
    },
    (r) => {
        const deg = pickOne(r, [20, 35, 45, 60, 90, 90, 110, 135, 150, 180, 200, 225, 270, 300]);
        const t = angleType(deg);
        return { prompt: "What kind of angle is this?", figure: { kind: "angle", deg }, ...three(r, t, ["acute", "right", "obtuse", "straight", "reflex"]), explain: `${deg}° is ${t}.` };
    },
    (r) => {
        const w = int(r, 2, 9);
        const h = int(r, 2, 9);
        const rect = [P(0, 0), P(w, 0), P(w, h), P(0, h)];
        return { prompt: `What is the area of this ${w} by ${h} rectangle?`, figure: { kind: "area", poly: rect }, ...three(r, String(w * h), [String(w + h), String(2 * (w + h)), String(w * h + w), String(w * h - h)]), explain: `${w} × ${h} = ${w * h}.` };
    },
    (r) => {
        const w = int(r, 2, 9);
        const h = int(r, 2, 9);
        const rect = [P(0, 0), P(w, 0), P(w, h), P(0, h)];
        return { prompt: `What is the perimeter of this ${w} by ${h} rectangle?`, figure: { kind: "area", poly: rect }, ...three(r, String(2 * (w + h)), [String(w * h), String(w + h), String(2 * (w + h) + 2), String(2 * (w + h) - 2)]), explain: `${w} + ${h} + ${w} + ${h} = ${2 * (w + h)}.` };
    },
    (r) => {
        const s = pickOne(r, SOLIDS.filter((x): x is PolySolid => x.type === "poly"));
        const q = pickOne(r, ["faces", "edges", "vertices"] as const);
        const c = countsOf(s)[q];
        return { prompt: `How many ${q} does a ${s.name} have?`, figure: { kind: "solid", id: s.id }, ...three(r, String(c), [String(c - 1), String(c + 1), String(c + 2), String(c * 2)]), explain: `A ${s.name} has ${countsOf(s).faces} faces, ${countsOf(s).edges} edges and ${countsOf(s).vertices} vertices.` };
    },
    (r) => {
        const x = int(r, 1, 6);
        const y = int(r, 1, 6);
        const wrongs = [`(${y}, ${x})`, `(${x}, ${(y % 6) + 1})`, `(${(x % 6) + 1}, ${y})`];
        return { prompt: "What are the coordinates of the star?", figure: { kind: "gridpoint", p: P(x, y), max: 6 }, ...three(r, `(${x}, ${y})`, wrongs), explain: "Go along first (x), then up (y)." };
    },
    (r) => {
        const shapes: [string, Pt[]][] = [["square", QUADS.square], ["rectangle", QUADS.rectangle], ["equilateral triangle", regularPolygon(3, 1, -90)], ["regular pentagon", regularPolygon(5, 1, -90)], ["parallelogram", QUADS.parallelogram], ["regular hexagon", regularPolygon(6, 1, 0)]];
        const [name, pts] = pickOne(r, shapes);
        const n = symmetryLines(pts).length;
        return { prompt: `How many lines of symmetry does this ${name} have?`, figure: { kind: "poly", pts }, ...three(r, String(n), ["0", "1", "2", "3", "4", "6"]), explain: `It has ${n}.` };
    },
    (r) => {
        const a = int(r, 3, 12) * 5;
        const b = int(r, 3, 12) * 5;
        const c = missingInTriangle([a, b]);
        return { prompt: `Two angles in a triangle are ${a}° and ${b}°. What is the third?`, figure: { kind: "tear", angles: [a, b, c] }, ...three(r, `${c}°`, [`${180 - a}°`, `${c + 10}°`, `${c - 10}°`, `${360 - a - b}°`]), explain: `180 − ${a} − ${b} = ${c}.` };
    },
    (r) => {
        const k = int(r, 4, 16) * 10;
        const o = missingOnLine([k]);
        return { prompt: `Two angles sit on a straight line. One is ${k}°. How big is the other?`, figure: { kind: "line", known: k }, ...three(r, `${o}°`, [`${90 - (k % 90)}°`, `${o + 10}°`, `${o - 10}°`, `${360 - k}°`]), explain: `180 − ${k} = ${o}.` };
    },
];
export const PRACTICE_KINDS = kinds.length;

/** `count` different practice questions from a seed. */
export function makePractice(seed: number, count = 8): Choice[] {
    const r = rng(seed);
    const order = shuffle(r, kinds.map((_, i) => i));
    return Array.from({ length: count }, (_, i) => kinds[order[i % kinds.length]](r));
}
