// Doodle Studio, "Stick-figure poses": the things in a pose that are not the figure (a chair, a ball, a bike).
// They are drawn for the child, not traced, and they are placed from the joints of the pose.

import type { Pt, Shape } from "./geometry";
import { GROUND, dist, type Extra, type Joints } from "./poses";

const PI = Math.PI;
const INK = "#334155";
const line = (a: Pt, b: Pt, stroke = INK, weight = 4): Extra => ({ shape: { k: "line", a, b }, style: { stroke, weight } });
const curve = (stroke: string, weight: number, ...pts: Pt[]): Extra => ({ shape: { k: "curve", pts }, style: { stroke, weight } });
const ring = (c: Pt, d: number, fill?: string, stroke = INK, weight = 3): Extra => ({ shape: { k: "ellipse", cx: c[0], cy: c[1], w: d, h: d }, style: fill ? { stroke, fill, fillStyle: "solid", weight } : { stroke, weight } });
const poly = (fill: string, stroke: string, weight: number, ...pts: Pt[]): Extra => ({ shape: { k: "poly", pts }, style: { stroke, fill, fillStyle: "solid", weight } });
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const at = (p: Pt, dx: number, dy: number): Pt => [p[0] + dx, p[1] + dy];
const star = (c: Pt, R: number): Shape => ({ k: "poly", pts: Array.from({ length: 10 }, (_, i): Pt => [c[0] + (i % 2 ? R * 0.45 : R) * Math.cos(-PI / 2 + (i * PI) / 5), c[1] + (i % 2 ? R * 0.45 : R) * Math.sin(-PI / 2 + (i * PI) / 5)]) });
const ball = (c: Pt, d: number, fill: string, seams = true): Extra[] => [
    ring(c, d, fill),
    ...(seams ? [curve(INK, 1.8, at(c, -d / 2 + 2, 0), at(c, 0, d * 0.12), at(c, d / 2 - 2, 0)), line(at(c, 0, -d / 2 + 2), at(c, 0, d / 2 - 2), INK, 1.8)] : []),
];
const dir = (a: Pt, b: Pt): Pt => {
    const d = dist(a, b) || 1;
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
};
/** a rotated point: from `c`, `r` away in direction `deg` */
const polar = (c: Pt, deg: number, r: number): Pt => [c[0] + r * Math.cos((deg * PI) / 180), c[1] + r * Math.sin((deg * PI) / 180)];

export type Props = { /** drawn first, under the figure: a chair, a bed, wheels */ behind: Extra[]; /** drawn on top of the figure */ front: Extra[] };
const none: Props = { behind: [], front: [] };

/** Words that appear on the finished picture, if the pose has some */
export function wordsOf(id: string, j: Joints): { x: number; y: number; t: string; size?: number } | undefined {
    const above = (t: string, dx = 0, dy = 0, size = 20) => ({ x: Math.min(560, Math.max(40, j.head[0] + dx)), y: Math.max(26, j.head[1] - 56 + dy), t, size });
    switch (id) {
        case "sleep":
            return { x: j.head[0] - 6, y: Math.max(30, j.head[1] - 70), t: "z z z", size: 24 };
        case "scared":
            return above("!", 60, 0, 34);
        case "laugh":
            return above("ha ha!", 90, 6);
        case "cheer":
            return above("Yay!", 86, 6, 22);
        case "celebrate":
            return above("Hooray!", 100, 4, 22);
        case "angry":
            return above("Grr!", 80, 8, 22);
        default:
            return undefined;
    }
}

export function propsOf(id: string, j: Joints): Props {
    const g = GROUND;
    switch (id) {
        case "wave": {
            const h = j.handNear;
            return { behind: [], front: [curve("#f59e0b", 3, at(h, 26, -18), at(h, 32, -4), at(h, 26, 10)), curve("#f59e0b", 3, at(h, 40, -26), at(h, 50, -4), at(h, 40, 18))] };
        }
        case "carry": {
            const [hx, hy] = [Math.max(j.handFar[0], j.handNear[0]), Math.min(j.handFar[1], j.handNear[1])];
            const x = hx - 60;
            const y = hy - 52;
            return { behind: [], front: [{ shape: { k: "rect", x, y, w: 70, h: 56 }, style: { stroke: "#7c4a1e", fill: "#d9a066", fillStyle: "solid", weight: 3 } }, line([x + 35, y], [x + 35, y + 22], "#7c4a1e", 3), line([x, y + 22], [x + 70, y + 22], "#7c4a1e", 3)] };
        }
        case "read": {
            const c = mid(j.handFar, j.handNear);
            return { behind: [], front: [poly("#ffffff", "#7c3aed", 3, at(c, -34, -22), at(c, 0, -14), at(c, 34, -22), at(c, 34, 14), at(c, 0, 24), at(c, -34, 14)), line(at(c, 0, -14), at(c, 0, 24), "#7c3aed", 2.4)] };
        }
        case "lookup":
            return { behind: [{ shape: star(at(j.neck, 110, -120), 18), style: { stroke: "#ca8a04", fill: "#fde047", fillStyle: "solid", weight: 2.4 } }], front: [] };
        case "kick": {
            const c = at(j.toeNear, 40, -4);
            return { behind: [], front: [...ball(c, 34, "#ffffff"), curve("#94a3b8", 3, at(c, 28, -12), at(c, 44, -12)), curve("#94a3b8", 3, at(c, 30, 10), at(c, 48, 10))] };
        }
        case "throw": {
            const c = at(j.handNear, 30, -22);
            return { behind: [], front: [...ball(c, 26, "#f97316"), curve("#94a3b8", 3, at(c, 22, -4), at(c, 44, 6))] };
        }
        case "catch": {
            const c = at(mid(j.handFar, j.handNear), 38, -16);
            return { behind: [], front: [...ball(c, 26, "#f97316"), curve("#94a3b8", 3, at(c, 22, -6), at(c, 44, -14))] };
        }
        case "bat": {
            const h = mid(j.handFar, j.handNear);
            const a = at(h, -26, 20);
            const b = at(h, 96, -24);
            const [ux, uy] = dir(a, b);
            const nx = -uy;
            const ny = ux;
            return { behind: [], front: [poly("#d9a066", "#7c4a1e", 2.6, [a[0] + nx * 3, a[1] + ny * 3], [b[0] + nx * 8, b[1] + ny * 8], [b[0] - nx * 8, b[1] - ny * 8], [a[0] - nx * 3, a[1] - ny * 3]), curve("#94a3b8", 3, at(b, -10, 38), at(b, -50, 62), at(b, -100, 62))] };
        }
        case "basket": {
            const c = at(mid(j.handFar, j.handNear), 6, -34);
            return { behind: [{ shape: { k: "line", a: [528, 120], b: [528, 210] }, style: { stroke: INK, weight: 6 } }, line([528, 196], [478, 196], "#ea580c", 5), curve("#94a3b8", 2, at([478, 196], 4, 2), at([486, 196], 4, 22), at([500, 196], 0, 28), at([518, 196], -6, 22), at([524, 196], -2, 2))], front: ball(c, 36, "#fb923c") };
        }
        case "swim": {
            const y = j.neck[1] + 16;
            return { behind: [], front: [curve("#3b82f6", 5, [30, y], [90, y - 14], [150, y + 4], [210, y - 14], [270, y + 4], [330, y - 14], [390, y + 4], [450, y - 14], [510, y + 2], [570, y - 12]), curve("#93c5fd", 4, [60, y + 40], [120, y + 26], [180, y + 44], [240, y + 28], [300, y + 44], [360, y + 28], [420, y + 44], [480, y + 28], [540, y + 40]), curve("#60a5fa", 3.5, at(j.handFar, 14, -8), at(j.handFar, 24, -34), at(j.handFar, 34, -6))] };
        }
        case "bike": {
            const R = 60;
            const rear: Pt = [j.hip[0] - 78, g - R];
            const front: Pt = [j.hip[0] + 92, g - R];
            const crank: Pt = [j.hip[0] + 10, j.hip[1] + 100];
            const bar: Pt = [front[0] + 12, j.hip[1] - 4];
            const saddle: Pt = [j.hip[0], j.hip[1] + 4];
            const spokes = (c: Pt) => [0, 1, 2, 3].map((i) => line(polar(c, i * 45, R - 3), polar(c, i * 45 + 180, R - 3), "#cbd5e1", 1.6));
            return {
                behind: [ring(rear, R * 2, undefined, INK, 4), ring(front, R * 2, undefined, INK, 4), ...spokes(rear), ...spokes(front), line(rear, crank, "#dc2626", 5), line(crank, saddle, "#dc2626", 5), line(saddle, bar, "#dc2626", 5), line(crank, [bar[0] - 4, bar[1] + 18], "#dc2626", 5), line(front, bar, "#dc2626", 5), line(rear, saddle, "#dc2626", 5), line(at(saddle, -18, -6), at(saddle, 24, -6), INK, 6), line(bar, at(bar, 14, -6), INK, 6)],
                front: [],
            };
        }
        case "ski": {
            const y = Math.max(j.toeFar[1], j.toeNear[1]) + 5;
            const left = Math.min(j.ankleFar[0], j.ankleNear[0]) - 70;
            const right = Math.max(j.toeFar[0], j.toeNear[0]) + 70;
            const pole = (h: Pt): Extra => line(h, at(h, -70, Math.max(30, g - h[1])), "#64748b", 3.5);
            return { behind: [line([left, y], [right, y], "#dc2626", 6), line([right, y], at([right, y], 12, -7), "#dc2626", 6)], front: [pole(j.handFar), pole(j.handNear)] };
        }
        case "skate": {
            const f = j.ankleFar;
            const y = Math.max(j.toeFar[1], f[1]) + 5;
            return { behind: [line([f[0] - 22, y], [f[0] + 40, y], "#475569", 4), line([f[0] - 12, y], [f[0] - 12, y - 6], "#475569", 3)], front: [] };
        }
        case "sit": {
            const hip = j.hip;
            const seatY = hip[1] + 6;
            return { behind: [line([hip[0] - 40, hip[1] - 110], [hip[0] - 40, g], "#92400e", 6), line([hip[0] - 40, seatY], [hip[0] + 56, seatY], "#92400e", 8), line([hip[0] + 50, seatY], [hip[0] + 50, g], "#92400e", 6)], front: [] };
        }
        case "lie":
        case "sleep": {
            const lo = Math.min(j.head[0], j.neck[0], j.ankleFar[0], j.ankleNear[0]) - 40;
            const hi = Math.max(j.hip[0], j.ankleFar[0], j.toeFar[0], j.ankleNear[0], j.toeNear[0]) + 40;
            // the mat lies on the ground; lying poses are lifted by its thickness (MAT_LIFT in pose-data.ts), so the body rests on it
            const top = g - 22;
            return { behind: [{ shape: { k: "rect", x: lo, y: top, w: hi - lo, h: 22 }, style: { stroke: "#7c3aed", fill: "#ddd6fe", fillStyle: "solid", weight: 3 } }, { shape: { k: "ellipse", cx: j.head[0], cy: top + 2, w: 84, h: 26 }, style: { stroke: "#7c3aed", fill: "#ffffff", fillStyle: "solid", weight: 2.6 } }], front: [] };
        }
        case "fly": {
            const n = j.neck;
            return { behind: [poly("#ef4444", "#b91c1c", 2.6, at(n, -6, -4), at(n, -78, -22), at(n, -112, 8), at(n, -90, 40), at(n, -10, 18)), curve("#94a3b8", 3.5, at(j.hip, -150, -10), at(j.hip, -190, -8)), curve("#94a3b8", 3.5, at(j.hip, -150, 30), at(j.hip, -200, 34))], front: [] };
        }
        case "hero": {
            const n = j.neck;
            return { behind: [poly("#ef4444", "#b91c1c", 2.6, at(n, -6, 0), at(n, -64, 20), at(n, -94, 100), at(n, -70, 140), at(n, -10, 120))], front: [] };
        }
        case "sad": {
            const h = j.head;
            return { behind: [], front: [ring(at(h, 22, 44), 11, "#7dd3fc", "#0284c7", 2), ring(at(h, 26, 64), 9, "#7dd3fc", "#0284c7", 2)] };
        }
        case "angry": {
            const f = j.ankleNear;
            return { behind: [], front: [line(at(f, 28, 40), at(f, 46, 50), "#94a3b8", 3.5), line(at(f, 20, 56), at(f, 44, 68), "#94a3b8", 3.5)] };
        }
        case "jump": {
            const y = g + 2;
            return { behind: [], front: [curve("#94a3b8", 3.5, [j.hip[0] - 24, y - 44], [j.hip[0] - 24, y - 26]), curve("#94a3b8", 3.5, [j.hip[0] + 24, y - 44], [j.hip[0] + 24, y - 26])] };
        }
        case "celebrate":
            return { behind: [{ shape: star(at(j.head, -130, -8), 14), style: { stroke: "#ca8a04", fill: "#fde047", fillStyle: "solid", weight: 2.2 } }, { shape: star(at(j.head, 120, 20), 12), style: { stroke: "#be185d", fill: "#f9a8d4", fillStyle: "solid", weight: 2.2 } }], front: [] };
        default:
            return none;
    }
}
