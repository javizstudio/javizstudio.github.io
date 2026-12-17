// Cartoon skeletons, drawn from simple shapes (circles, ellipses, thick lines, polygons).
// Each dinosaur is split into six parts. Every part has a target spot on the outline.
// All shapes are stored in local coordinates around the centre of the part, so a part can be dragged around.

import type { DinoId } from "./data";

export type P = [number, number];
export type Prim =
    | { t: "c"; x: number; y: number; r: number; dark?: boolean }
    | { t: "e"; x: number; y: number; rx: number; ry: number; dark?: boolean }
    | { t: "l"; x1: number; y1: number; x2: number; y2: number; w: number; far?: boolean }
    | { t: "p"; pts: P[]; dark?: boolean; far?: boolean };

export type PartId = "skull" | "neck" | "body" | "arms" | "legs" | "tail";
export const PART_IDS: PartId[] = ["skull", "neck", "body", "arms", "legs", "tail"];

export type Part = { id: PartId; label: string; cx: number; cy: number; w: number; h: number; prims: Prim[] };

export const FRAME_W = 400;
export const FRAME_H = 240;
export const GROUND_Y = 218;
/** How close (in frame units) a bone must be dropped to its outline. */
export const TOL = 24;

type HeadKind = "rex" | "spino" | "raptor" | "horned" | "stego" | "long" | "beak" | "duck" | "armor";
type Decor = "none" | "plates" | "sail" | "armor";
type TailDecor = "none" | "spikes" | "club";

type Spec = {
    hip: P;
    sho: P;
    ribDepth: number;
    neck: P[];
    tail: P[];
    head: { at: P; s: number; kind: HeadKind };
    front: P[];
    hind: P[];
    fw: number;
    hw: number;
    neckR: [number, number];
    tailR: number;
    biped: boolean;
    decor: Decor;
    tailDecor: TailDecor;
    thumb?: boolean;
    sickle?: boolean;
};

const SPECS: Record<DinoId, Spec> = {
    trex: { hip: [150, 100], sho: [240, 92], ribDepth: 40, neck: [[240, 92], [262, 76], [282, 62]], tail: [[150, 100], [105, 108], [60, 124], [20, 146]], head: { at: [314, 62], s: 60, kind: "rex" }, front: [[250, 110], [265, 128], [280, 124]], hind: [[160, 115], [190, 150], [162, 186], [160, 216]], fw: 4, hw: 11, neckR: [10, 8], tailR: 10, biped: true, decor: "none", tailDecor: "none" },
    triceratops: { hip: [100, 110], sho: [250, 110], ribDepth: 50, neck: [[250, 110], [272, 118]], tail: [[100, 110], [60, 128], [25, 150]], head: { at: [308, 128], s: 74, kind: "horned" }, front: [[245, 140], [250, 180], [252, 216]], hind: [[115, 140], [110, 180], [108, 216]], fw: 12, hw: 12, neckR: [11, 10], tailR: 10, biped: false, decor: "none", tailDecor: "none" },
    stegosaurus: { hip: [110, 92], sho: [235, 118], ribDepth: 42, neck: [[235, 118], [265, 135], [288, 158]], tail: [[110, 92], [70, 100], [35, 112], [10, 122]], head: { at: [306, 174], s: 40, kind: "stego" }, front: [[235, 150], [240, 185], [240, 216]], hind: [[120, 125], [125, 175], [125, 216]], fw: 9, hw: 13, neckR: [9, 7], tailR: 9, biped: false, decor: "plates", tailDecor: "spikes" },
    brachiosaurus: { hip: [110, 115], sho: [230, 95], ribDepth: 45, neck: [[235, 95], [255, 62], [268, 38], [282, 24]], tail: [[110, 115], [75, 135], [45, 155], [15, 170]], head: { at: [299, 24], s: 34, kind: "long" }, front: [[228, 125], [232, 172], [232, 216]], hind: [[122, 140], [120, 180], [120, 216]], fw: 13, hw: 13, neckR: [8, 5], tailR: 9, biped: false, decor: "none", tailDecor: "none" },
    velociraptor: { hip: [130, 130], sho: [215, 120], ribDepth: 28, neck: [[215, 120], [235, 108], [252, 100]], tail: [[130, 130], [90, 134], [50, 140], [10, 146]], head: { at: [280, 99], s: 44, kind: "raptor" }, front: [[222, 140], [240, 158], [258, 152]], hind: [[140, 148], [165, 172], [140, 196], [138, 216]], fw: 5, hw: 8, neckR: [7, 6], tailR: 6, biped: true, decor: "none", tailDecor: "none", sickle: true },
    ankylosaurus: { hip: [100, 140], sho: [240, 142], ribDepth: 38, neck: [[240, 142], [262, 150]], tail: [[100, 140], [66, 150], [46, 160]], head: { at: [292, 160], s: 60, kind: "armor" }, front: [[235, 170], [238, 200], [238, 216]], hind: [[110, 170], [110, 200], [108, 216]], fw: 13, hw: 13, neckR: [10, 9], tailR: 8, biped: false, decor: "armor", tailDecor: "club" },
    spinosaurus: { hip: [150, 110], sho: [235, 110], ribDepth: 36, neck: [[235, 110], [262, 98], [285, 88]], tail: [[150, 110], [105, 118], [60, 128], [22, 142]], head: { at: [318, 90], s: 64, kind: "spino" }, front: [[245, 128], [262, 150], [280, 144]], hind: [[160, 128], [185, 160], [160, 192], [158, 216]], fw: 8, hw: 11, neckR: [9, 7], tailR: 9, biped: true, decor: "sail", tailDecor: "none" },
    diplodocus: { hip: [115, 110], sho: [205, 115], ribDepth: 42, neck: [[205, 115], [235, 95], [270, 70], [300, 50], [325, 40]], tail: [[115, 110], [70, 115], [35, 125], [8, 140]], head: { at: [342, 41], s: 28, kind: "long" }, front: [[205, 145], [208, 180], [208, 216]], hind: [[118, 140], [120, 180], [118, 216]], fw: 11, hw: 12, neckR: [7, 4], tailR: 9, biped: false, decor: "none", tailDecor: "none" },
    iguanodon: { hip: [140, 105], sho: [235, 95], ribDepth: 40, neck: [[235, 95], [255, 80], [272, 70]], tail: [[140, 105], [100, 112], [60, 125], [20, 140]], head: { at: [300, 72], s: 52, kind: "beak" }, front: [[245, 115], [258, 138], [272, 150]], hind: [[150, 125], [180, 160], [150, 190], [148, 216]], fw: 7, hw: 13, neckR: [10, 8], tailR: 10, biped: true, decor: "none", tailDecor: "none", thumb: true },
    parasaurolophus: { hip: [130, 105], sho: [235, 98], ribDepth: 40, neck: [[235, 98], [255, 85], [270, 75]], tail: [[130, 105], [90, 113], [55, 128], [18, 145]], head: { at: [300, 80], s: 54, kind: "duck" }, front: [[245, 125], [255, 150], [262, 172]], hind: [[140, 125], [170, 160], [145, 192], [143, 216]], fw: 8, hw: 12, neckR: [10, 8], tailR: 10, biped: false, decor: "none", tailDecor: "none" },
};

// ---------- shape helpers (absolute coordinates, later moved to local) ----------

const line = (a: P, b: P, w: number, far = false): Prim => ({ t: "l", x1: a[0], y1: a[1], x2: b[0], y2: b[1], w, far });
const poly = (pts: P[], extra: { dark?: boolean; far?: boolean } = {}): Prim => ({ t: "p", pts, ...extra });
const dot = (p: P, r: number, dark = false): Prim => ({ t: "c", x: p[0], y: p[1], r, dark });

/** Points along a path every `step` units, with a value that goes from r0 to r1. */
function along(path: P[], step: number, r0: number, r1: number): { p: P; r: number }[] {
    const lens: number[] = [];
    let total = 0;
    for (let i = 1; i < path.length; i++) {
        const l = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
        lens.push(l);
        total += l;
    }
    const out: { p: P; r: number }[] = [];
    const n = Math.max(2, Math.round(total / step));
    for (let k = 0; k <= n; k++) {
        let d = (k / n) * total;
        let i = 0;
        while (i < lens.length - 1 && d > lens[i]) {
            d -= lens[i];
            i++;
        }
        const f = lens[i] ? Math.min(1, d / lens[i]) : 0;
        out.push({ p: [path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f], r: r0 + (r1 - r0) * (k / n) });
    }
    return out;
}

const spineY = (s: Spec, x: number) => s.hip[1] + ((s.sho[1] - s.hip[1]) * (x - s.hip[0])) / (s.sho[0] - s.hip[0]);

function chain(path: P[], r0: number, r1: number): Prim[] {
    const pts = along(path, Math.max(5, (r0 + r1) / 2 + 2), r0, r1);
    const out: Prim[] = [];
    for (let i = 1; i < pts.length; i++) out.push(line(pts[i - 1].p, pts[i].p, (pts[i].r + pts[i - 1].r) * 0.45));
    for (const q of pts) out.push(dot(q.p, q.r));
    return out;
}

function legPrims(path: P[], w: number, dx: number, toes: boolean, far: boolean): Prim[] {
    const pts = path.map((p) => [p[0] + dx, p[1]] as P);
    const out: Prim[] = [];
    for (let i = 1; i < pts.length; i++) out.push(line(pts[i - 1], pts[i], w, far));
    for (let i = 0; i < pts.length - 1; i++) out.push({ ...dot(pts[i], w * 0.75) });
    const foot = pts[pts.length - 1];
    if (toes) {
        for (const k of [-1, 0, 1]) out.push(line([foot[0] - 2, foot[1] - 2], [foot[0] + 16 + (k === 0 ? 4 : 0), foot[1] + k * 0], w * 0.55, far));
    } else {
        out.push({ t: "e", x: foot[0] + 4, y: foot[1] - 3, rx: w * 1.1, ry: 4 });
    }
    return out;
}

function headPrims(h: Spec["head"]): Prim[] {
    const [x, y] = h.at;
    const s = h.s;
    const pt = (dx: number, dy: number): P => [x + dx * s, y + dy * s];
    const sk = (pts: [number, number][]) => poly(pts.map(([a, b]) => pt(a, b)));
    const out: Prim[] = [];
    const eye = (dx: number, dy: number, r = 0.09) => dot(pt(dx, dy), r * s, true);
    const sharp = (x0: number, x1: number, y0: number, n: number) => {
        for (let i = 0; i < n; i++) {
            const a = x0 + ((x1 - x0) * i) / n;
            const b = a + ((x1 - x0) / n) * 0.8;
            out.push(sk([[a, y0], [b, y0], [(a + b) / 2, y0 + 0.13]]));
        }
    };
    const flat = (x0: number, x1: number, y0: number, n: number) => {
        for (let i = 0; i < n; i++) {
            const a = x0 + ((x1 - x0) * i) / n;
            const b = a + ((x1 - x0) / n) * 0.7;
            out.push(sk([[a, y0], [b, y0], [b, y0 + 0.08], [a, y0 + 0.08]]));
        }
    };
    switch (h.kind) {
        case "rex":
            out.push(sk([[-0.5, -0.3], [0.1, -0.4], [0.6, -0.2], [0.62, 0.1], [0.5, 0.2], [-0.1, 0.28], [-0.45, 0.35], [-0.55, 0.1]]));
            out.push(sk([[-0.3, 0.3], [0.5, 0.2], [0.45, 0.42], [-0.2, 0.48]]));
            sharp(0.0, 0.52, 0.14, 6);
            out.push(eye(-0.05, -0.12, 0.1));
            break;
        case "spino":
            out.push(sk([[-0.3, -0.25], [0.1, -0.3], [0.85, -0.08], [0.9, 0.1], [0.05, 0.28], [-0.3, 0.28]]));
            out.push(sk([[-0.2, 0.26], [0.85, 0.1], [0.8, 0.28], [-0.1, 0.42]]));
            sharp(0.1, 0.8, 0.1, 7);
            out.push(poly([pt(-0.1, -0.28), pt(0.05, -0.5), pt(0.15, -0.28)]));
            out.push(eye(-0.1, -0.1, 0.08));
            break;
        case "raptor":
            out.push(sk([[-0.45, -0.25], [0.2, -0.25], [0.8, -0.05], [0.82, 0.12], [0.1, 0.25], [-0.4, 0.3]]));
            out.push(sk([[-0.2, 0.25], [0.75, 0.12], [0.65, 0.3], [-0.15, 0.4]]));
            sharp(0.15, 0.72, 0.11, 6);
            out.push(eye(-0.05, -0.08, 0.11));
            break;
        case "horned":
            out.push({ t: "e", x: x - 0.4 * s, y: y - 0.15 * s, rx: 0.5 * s, ry: 0.62 * s });
            out.push({ t: "e", x: x - 0.4 * s, y: y - 0.15 * s, rx: 0.34 * s, ry: 0.46 * s });
            out.push(sk([[-0.2, -0.2], [0.3, -0.25], [0.7, 0.0], [0.7, 0.22], [0.2, 0.36], [-0.2, 0.3]]));
            out.push(line(pt(0.1, -0.28), pt(0.62, -0.9), 0.12 * s));
            out.push(line(pt(0.0, -0.22), pt(0.45, -0.8), 0.12 * s, true));
            out.push(line(pt(0.62, -0.02), pt(0.8, -0.3), 0.1 * s));
            flat(0.25, 0.6, 0.2, 4);
            out.push(eye(0.1, -0.05, 0.08));
            break;
        case "stego":
            out.push(sk([[-0.4, -0.2], [0.3, -0.12], [0.62, 0.12], [0.3, 0.26], [-0.4, 0.26]]));
            flat(0.0, 0.3, 0.2, 3);
            out.push(eye(0.0, -0.05, 0.08));
            break;
        case "long":
            out.push(sk([[-0.45, -0.25], [0.3, -0.2], [0.55, 0.05], [0.3, 0.26], [-0.45, 0.3]]));
            out.push(dot(pt(0.3, -0.28), 0.1 * s));
            for (let i = 0; i < 4; i++) out.push(line(pt(0.28 + i * 0.07, 0.2), pt(0.28 + i * 0.07, 0.34), 0.04 * s));
            out.push(eye(0.0, -0.05, 0.09));
            break;
        case "beak":
            out.push(sk([[-0.5, -0.3], [0.1, -0.3], [0.6, -0.05], [0.66, 0.2], [0.2, 0.3], [-0.5, 0.36]]));
            flat(-0.1, 0.3, 0.26, 4);
            out.push(eye(-0.05, -0.1, 0.09));
            break;
        case "duck":
            out.push(sk([[-0.5, -0.25], [0.1, -0.3], [0.4, -0.2], [0.8, -0.1], [0.86, 0.14], [0.3, 0.25], [-0.5, 0.3]]));
            flat(-0.2, 0.3, 0.2, 5);
            out.push(line(pt(0.0, -0.3), pt(-0.35, -0.8), 0.15 * s));
            out.push(line(pt(-0.35, -0.8), pt(-0.85, -0.78), 0.15 * s));
            out.push(line(pt(-0.85, -0.78), pt(-1.05, -0.45), 0.15 * s));
            out.push(eye(-0.05, -0.08, 0.09));
            break;
        case "armor":
            out.push(sk([[-0.5, -0.25], [0.2, -0.3], [0.6, 0.0], [0.5, 0.2], [-0.5, 0.3]]));
            out.push(poly([pt(-0.5, -0.25), pt(-0.85, -0.5), pt(-0.7, -0.1)]));
            out.push(poly([pt(-0.3, 0.3), pt(-0.6, 0.55), pt(-0.55, 0.2)]));
            flat(0.0, 0.4, 0.14, 3);
            out.push(eye(0.0, -0.08, 0.08));
            break;
    }
    return out;
}

export type Shape = { dino: DinoId; parts: Part[] };

function bbox(prims: Prim[]) {
    let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
    const add = (x: number, y: number, pad = 0) => {
        x0 = Math.min(x0, x - pad);
        y0 = Math.min(y0, y - pad);
        x1 = Math.max(x1, x + pad);
        y1 = Math.max(y1, y + pad);
    };
    for (const p of prims) {
        if (p.t === "c") add(p.x, p.y, p.r);
        else if (p.t === "e") add(p.x, p.y, Math.max(p.rx, p.ry));
        else if (p.t === "l") {
            add(p.x1, p.y1, p.w / 2);
            add(p.x2, p.y2, p.w / 2);
        } else for (const q of p.pts) add(q[0], q[1]);
    }
    return { x0, y0, x1, y1 };
}

function shift(p: Prim, dx: number, dy: number): Prim {
    if (p.t === "c" || p.t === "e") return { ...p, x: p.x - dx, y: p.y - dy };
    if (p.t === "l") return { ...p, x1: p.x1 - dx, y1: p.y1 - dy, x2: p.x2 - dx, y2: p.y2 - dy };
    return { ...p, pts: p.pts.map(([a, b]) => [a - dx, b - dy] as P) };
}

function makePart(id: PartId, label: string, prims: Prim[]): Part {
    const b = bbox(prims);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    return { id, label, cx, cy, w: b.x1 - b.x0, h: b.y1 - b.y0, prims: prims.map((p) => shift(p, cx, cy)) };
}

export function buildShape(dino: DinoId): Shape {
    const s = SPECS[dino];
    const skull = headPrims(s.head);
    const neck = chain(s.neck, s.neckR[0], s.neckR[1]);

    const body: Prim[] = [];
    const nRib = 6;
    for (let i = 0; i < nRib; i++) {
        const x = s.hip[0] + 12 + ((s.sho[0] - s.hip[0] - 24) * i) / (nRib - 1);
        const top = spineY(s, x);
        const d = s.ribDepth * (0.65 + 0.35 * Math.sin((Math.PI * (i + 0.5)) / nRib));
        body.push(line([x, top], [x + 5, top + d * 0.55], 5));
        body.push(line([x + 5, top + d * 0.55], [x - 2, top + d], 4));
    }
    body.push(...chain([s.hip, s.sho], 7, 7));
    body.push(poly([[s.hip[0] - 14, s.hip[1] - 4], [s.hip[0] + 16, s.hip[1] - 8], [s.hip[0] + 20, s.hip[1] + 22], [s.hip[0] - 6, s.hip[1] + 26]]));
    if (s.decor === "plates") {
        for (let i = 0; i < 6; i++) {
            const x = s.hip[0] + 14 + ((s.sho[0] - s.hip[0] - 28) * i) / 5;
            const hgt = 22 + 16 * Math.sin((Math.PI * (i + 0.5)) / 6);
            const base = spineY(s, x) - 5;
            body.push(poly([[x - 9, base], [x, base - hgt], [x + 9, base], [x, base + 2]]));
        }
    } else if (s.decor === "sail") {
        const tops: P[] = [];
        for (let i = 0; i < 10; i++) {
            const x = s.hip[0] + 6 + ((s.sho[0] - s.hip[0] - 12) * i) / 9;
            const hgt = 18 + 38 * Math.sin((Math.PI * (i + 0.5)) / 10);
            const base = spineY(s, x) - 4;
            body.push(line([x, base], [x, base - hgt], 4));
            tops.push([x, base - hgt]);
        }
        for (let i = 1; i < tops.length; i++) body.push(line(tops[i - 1], tops[i], 2.5));
    } else if (s.decor === "armor") {
        for (let i = 0; i < 8; i++) {
            const x = s.hip[0] + 10 + ((s.sho[0] - s.hip[0] - 20) * i) / 7;
            body.push({ t: "e", x, y: spineY(s, x) - 9, rx: 10, ry: 6 });
        }
    }

    const arms = legPrims(s.front, s.fw, s.biped ? 0 : -16, s.biped, true).concat(legPrims(s.front, s.fw, 0, s.biped, false));
    if (s.thumb) arms.push(line([s.front[2][0], s.front[2][1]], [s.front[2][0] + 8, s.front[2][1] - 12], 5));
    const legs = legPrims(s.hind, s.hw, s.biped ? 16 : 16, s.biped, true).concat(legPrims(s.hind, s.hw, 0, s.biped, false));
    if (s.sickle) legs.push(line([s.hind[3][0] + 6, s.hind[3][1] - 8], [s.hind[3][0] + 20, s.hind[3][1] - 24], 4));

    const tail = chain(s.tail, s.tailR, 2.5);
    const end = s.tail[s.tail.length - 1];
    if (s.tailDecor === "club") {
        tail.push({ t: "e", x: end[0] - 12, y: end[1] + 4, rx: 22, ry: 17 });
        tail.push(dot([end[0] - 18, end[1] - 10], 5));
        tail.push(dot([end[0] - 2, end[1] - 10], 5));
        tail.push(dot([end[0] - 12, end[1] + 22], 5));
    } else if (s.tailDecor === "spikes") {
        for (const k of [1, 2]) {
            const q = s.tail[k];
            tail.push(poly([[q[0] - 4, q[1] - 4], [q[0] - 20, q[1] - 34], [q[0] + 4, q[1] - 6]]));
            tail.push(poly([[q[0] - 6, q[1] + 6], [q[0] - 24, q[1] + 30], [q[0] + 2, q[1] + 8]]));
        }
    }
    const biped = s.biped;
    return {
        dino,
        parts: [
            makePart("skull", "Skull", skull),
            makePart("neck", "Neck bones", neck),
            makePart("body", "Backbone and ribs", body),
            makePart("arms", biped ? "Arms" : "Front legs", arms),
            makePart("legs", "Back legs", legs),
            makePart("tail", "Tail", tail),
        ],
    };
}

// ---------- assembling ----------

export type Place = { ok: true } | { ok: false; reason: "far" | "elsewhere"; other?: PartId };

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** Can this part be dropped here? It fits only within TOL of its own outline. */
export function tryPlace(shape: Shape, placed: PartId[], part: PartId, x: number, y: number): Place {
    const me = shape.parts.find((p) => p.id === part)!;
    if (dist(x, y, me.cx, me.cy) <= TOL) return { ok: true };
    for (const o of shape.parts) {
        if (o.id !== part && !placed.includes(o.id) && dist(x, y, o.cx, o.cy) <= TOL) return { ok: false, reason: "elsewhere", other: o.id };
    }
    return { ok: false, reason: "far" };
}

export const complete = (shape: Shape, placed: PartId[]) => shape.parts.every((p) => placed.includes(p.id));

// ---------- the bone tray under the outline ----------

export const TRAY_TOP = 246;
export const VIEW_H = 352;
export function trayPos(index: number, part: Part): { x: number; y: number; scale: number } {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const scale = Math.min(0.7, 116 / part.w, 44 / part.h);
    return { x: 67 + col * 133, y: TRAY_TOP + 26 + row * 52, scale };
}

export const shapeOf = (dino: DinoId) => buildShape(dino);
