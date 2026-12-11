// The paper model: a stack of flat convex polygon layers, each with a colour side and a white side.
// A fold mirrors the polygons on one side of a line and stacks them on top (valley) or underneath (mountain).
import { area, centroid, clip, clipSegToPoly, hull, inside, lerp, reflect, rotatePt, side, type Line, type Poly, type Pt } from "./geometry";

export type Seg = [Pt, Pt];

export type Layer = {
    poly: Poly;
    /** true when the coloured side faces the viewer */
    front: boolean;
    /** thin crease lines already made on this layer */
    creases: Seg[];
};

/** Layers from the bottom of the stack to the top. */
export type Paper = { layers: Layer[] };

export type FoldSpec = {
    line: Line;
    /** which side of the line moves: +1 where side(line, p) > 0, or -1 */
    moving: 1 | -1;
    kind: "valley" | "mountain";
    /** fold only this many layers (top ones for a valley fold, bottom ones for a mountain fold). Default: all. */
    count?: number;
    /** only layers that pass this test can move (used for the two legs of the crane) */
    only?: (l: Layer) => boolean;
};

export const SIZE = 100;

export function squarePaper(front = true, diamond = false): Paper {
    let poly: Poly = [
        [0, 0],
        [SIZE, 0],
        [SIZE, SIZE],
        [0, SIZE],
    ];
    if (diamond) poly = poly.map((p) => rotatePt(p, [SIZE / 2, SIZE / 2], 45));
    return { layers: [{ poly, front, creases: [] }] };
}

export const totalArea = (p: Paper) => p.layers.reduce((s, l) => s + area(l.poly), 0);
export const allPoints = (p: Paper): Pt[] => p.layers.flatMap((l) => l.poly);
export const outline = (p: Paper): Poly => hull(allPoints(p));

export function bbox(p: Paper) {
    const pts = allPoints(p);
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/** Area of the silhouette (union of all layers), estimated on a grid. */
export function silhouetteArea(p: Paper, n = 200): number {
    const b = bbox(p);
    const dx = (b.x1 - b.x0) / n;
    const dy = (b.y1 - b.y0) / n;
    let c = 0;
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            const q: Pt = [b.x0 + (i + 0.5) * dx, b.y0 + (j + 0.5) * dy];
            if (p.layers.some((l) => inside(l.poly, q))) c++;
        }
    }
    return c * dx * dy;
}

function splitCreases(creases: Seg[], ln: Line, sign: 1 | -1): Seg[] {
    const out: Seg[] = [];
    for (const [a, b] of creases) {
        const s = clipSegLine(a, b, ln, sign);
        if (s) out.push(s);
    }
    return out;
}

function clipSegLine(a: Pt, b: Pt, ln: Line, sign: 1 | -1): Seg | null {
    const da = sign * side(ln, a);
    const db = sign * side(ln, b);
    if (da < 1e-7 && db < 1e-7) return null;
    if (da >= -1e-7 && db >= -1e-7) return [a, b];
    const t = da / (da - db);
    const x = lerp(a, b, t);
    return da > 0 ? [a, x] : [x, b];
}

export type Split = {
    /** layers that stay put or were not picked, in stack order */
    rest: Layer[];
    /** the pieces that move, in their old stack order, not yet mirrored */
    moved: Layer[];
};

/** Cut the paper along the fold line and decide which pieces move. */
export function pickedLayers(p: Paper, f: FoldSpec): number[] {
    const cands: number[] = [];
    p.layers.forEach((l, i) => {
        if (clip(l.poly, f.line, f.moving).length && (!f.only || f.only(l))) cands.push(i);
    });
    if (f.count === undefined) return cands;
    return f.kind === "valley" ? cands.slice(-f.count) : cands.slice(0, f.count);
}

export function splitForFold(p: Paper, f: FoldSpec): Split {
    const picked = pickedLayers(p, f);
    const rest: Layer[] = [];
    const moved: Layer[] = [];
    p.layers.forEach((l, i) => {
        if (!picked.includes(i)) {
            rest.push(l);
            return;
        }
        const mv = clip(l.poly, f.line, f.moving);
        const st = clip(l.poly, f.line, f.moving === 1 ? -1 : 1);
        if (st.length) rest.push({ poly: st, front: l.front, creases: splitCreases(l.creases, f.line, f.moving === 1 ? -1 : 1) });
        if (mv.length) moved.push({ poly: mv, front: l.front, creases: splitCreases(l.creases, f.line, f.moving) });
    });
    return { rest, moved };
}

const mirrorLayer = (l: Layer, ln: Line): Layer => ({
    poly: l.poly.map((q) => reflect(ln, q)),
    front: !l.front,
    creases: l.creases.map(([a, b]) => [reflect(ln, a), reflect(ln, b)] as Seg),
});

export function foldPaper(p: Paper, f: FoldSpec): Paper {
    const { rest, moved } = splitForFold(p, f);
    const flipped = moved.map((l) => mirrorLayer(l, f.line)).reverse();
    return { layers: f.kind === "valley" ? [...rest, ...flipped] : [...flipped, ...rest] };
}

/** Add a crease along the line to every layer it crosses (fold and unfold). */
export function creasePaper(p: Paper, ln: Line, only?: number[]): Paper {
    const far = 1000;
    const a: Pt = [ln.p[0] - ln.d[0] * far, ln.p[1] - ln.d[1] * far];
    const b: Pt = [ln.p[0] + ln.d[0] * far, ln.p[1] + ln.d[1] * far];
    return {
        layers: p.layers.map((l, i) => {
            if (only && !only.includes(i)) return l;
            const s = clipSegToPoly(a, b, l.poly);
            return s ? { ...l, creases: [...l.creases, s] } : l;
        }),
    };
}

export type Turn = "horizontal" | "vertical";

export function turnPaper(p: Paper, how: Turn): Paper {
    const b = bbox(p);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const m = (q: Pt): Pt => (how === "horizontal" ? [2 * cx - q[0], q[1]] : [q[0], 2 * cy - q[1]]);
    return {
        layers: p.layers
            .map((l) => ({ poly: [...l.poly].reverse().map(m), front: !l.front, creases: l.creases.map(([a, c]) => [m(a), m(c)] as Seg) }))
            .reverse(),
    };
}

export function rotatePaper(p: Paper, deg: number): Paper {
    const b = bbox(p);
    const c: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const r = (q: Pt) => rotatePt(q, c, deg);
    return { layers: p.layers.map((l) => ({ ...l, poly: l.poly.map(r), creases: l.creases.map(([a, d]) => [r(a), r(d)] as Seg) })) };
}

// ---------- drawing frames ----------

/** What the renderer draws: polygons in stack order (bottom first). */
export type Frame = { layers: (Layer & { shade: number; alpha?: number })[] };

export const frameOf = (p: Paper): Frame => ({ layers: p.layers.map((l) => ({ ...l, shade: 0 })) });

/**
 * A fold in progress. a = 0 is flat before the fold, a = 1 is flat after.
 * The moving flap turns about the fold line in 3D, seen from above:
 * a point at distance d from the line lands d * cos(angle) from it. That is the foreshortening.
 */
export function foldFrame(p: Paper, f: FoldSpec, a: number): Frame {
    const { rest, moved } = splitForFold(p, f);
    const th = Math.PI * Math.min(1, Math.max(0, a));
    const k = (1 - Math.cos(th)) / 2; // 0 at the start, 1 at the end
    const over = a >= 0.5;
    const fl = moved.map((l) => ({
        poly: l.poly.map((q) => lerp(q, reflect(f.line, q), k)),
        front: over ? !l.front : l.front,
        creases: l.creases.map(([x, y]) => [lerp(x, reflect(f.line, x), k), lerp(y, reflect(f.line, y), k)] as Seg),
        shade: Math.sin(th),
    }));
    const ordered = over ? [...fl].reverse() : fl;
    const rs = rest.map((l) => ({ ...l, shade: 0 }));
    return { layers: f.kind === "valley" ? [...rs, ...ordered] : [...ordered, ...rs] };
}

export type Morph = { from: Layer[]; to: Layer[] };

/** Keyframe animation for steps the flat-fold model cannot do (squash, reverse fold, inflate). */
export function morphFrame(m: Morph, a: number): Frame {
    const u = Math.min(1, Math.max(0, a));
    const ease = u * u * (3 - 2 * u);
    const matched = m.from.length === m.to.length && m.to.every((t, i) => m.from[i].poly.length === t.poly.length);
    if (matched) {
        return {
            layers: m.to.map((t, i) => {
                const f = m.from[i];
                return { poly: t.poly.map((q, j) => lerp(f.poly[j], q, ease)), front: u < 0.5 ? f.front : t.front, creases: u < 0.5 ? f.creases : t.creases, shade: 0 };
            }),
        };
    }
    // different shapes: cross-fade the old picture into the new one
    return { layers: [...m.from.map((l) => ({ ...l, shade: 0, alpha: 1 - ease })), ...m.to.map((l) => ({ ...l, shade: 0, alpha: ease }))] };
}

/** Moves a whole stack so it turns over or rotates smoothly. */
export function turnFrame(p: Paper, how: Turn, a: number): Frame {
    const b = bbox(p);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const s = Math.cos(Math.PI * a);
    const over = a >= 0.5;
    const m = (q: Pt): Pt => (how === "horizontal" ? [cx + (q[0] - cx) * s, q[1]] : [q[0], cy + (q[1] - cy) * s]);
    const layers = p.layers.map((l) => ({ poly: l.poly.map(m), front: over ? !l.front : l.front, creases: l.creases.map(([x, y]) => [m(x), m(y)] as Seg), shade: Math.sin(Math.PI * a) }));
    return { layers: over ? layers.reverse() : layers };
}

export function rotateFrame(p: Paper, deg: number): Frame {
    const b = bbox(p);
    const c: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const r = (q: Pt) => rotatePt(q, c, deg);
    return { layers: p.layers.map((l) => ({ ...l, poly: l.poly.map(r), creases: l.creases.map(([x, y]) => [r(x), r(y)] as Seg), shade: 0 })) };
}

export const layerCentre = (l: Layer) => centroid(l.poly);

/**
 * A reverse fold of a narrow point (like the crane's neck). The flat result has the same outline as a normal fold,
 * but the moved pieces end up between the other layers, so the outside colour keeps showing.
 * inside = true pushes the point inside, false wraps it round the outside.
 */
export function reverseFoldPaper(p: Paper, f: FoldSpec, inside: boolean): Paper {
    const { rest, moved } = splitForFold(p, f);
    const m = moved.map((l) => ({ poly: l.poly.map((q) => reflect(f.line, q)), front: inside ? l.front : !l.front, creases: [] as Seg[] }));
    if (!inside || rest.length < 2) return { layers: inside ? [...m, ...rest] : [...rest, ...m.reverse()] };
    return { layers: [...rest.slice(0, rest.length - 1), ...m, rest[rest.length - 1]] };
}

/** Split every layer along a line into its two pieces (they stay next to each other in the stack). */
export function splitAlong(p: Paper, ln: Line): Paper {
    const out: Layer[] = [];
    for (const l of p.layers) {
        for (const sg of [1, -1] as const) {
            const poly = clip(l.poly, ln, sg);
            if (poly.length) out.push({ poly, front: l.front, creases: splitCreases(l.creases, ln, sg) });
        }
    }
    return { layers: out };
}
