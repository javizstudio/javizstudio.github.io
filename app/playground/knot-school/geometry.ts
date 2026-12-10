// Rope geometry for Knot School: smooth rope curves, crossings with over/under, and a tying timeline.
// A rope is a list of control points [x, y, z]. z is "height": at a crossing the strand with the higher z lies on top.

export type P3 = readonly [number, number, number];
export type StrandKind = "rope" | "post";

export type StrandDef = {
    id: string;
    /** what the player sees in hints, e.g. "the post" */
    label: string;
    kind: StrandKind;
    color: string;
    width: number;
    pts: P3[];
    /** colour of the working end (ropes that grow while the knot is tied) */
    tip?: string;
    /** control position from which the rope is already lying there at the start (a part of the rope that is not moved) */
    fixedFrom?: number;
};

export type StepDef = { text: string; to: number[] };

export type KnotDiagram = {
    strands: StrandDef[];
    /** how much of each strand is visible at the start (control index, may be fractional) */
    start: number[];
    steps: StepDef[];
};

export type Sample = { x: number; y: number; z: number; u: number; s: number };

const EPS = 1e-6;

function barry(p: P3[], t: number): [number, number, number] {
    // centripetal Catmull-Rom (Barry-Goldman) between p[1] and p[2]
    const d = (a: P3, b: P3) => Math.max(EPS, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])));
    const t0 = 0;
    const t1 = t0 + d(p[0], p[1]);
    const t2 = t1 + d(p[1], p[2]);
    const t3 = t2 + d(p[2], p[3]);
    const tau = t1 + (t2 - t1) * t;
    const mix = (a: number[], b: number[], ta: number, tb: number): number[] => {
        const w = (tau - ta) / (tb - ta);
        return a.map((v, i) => v * (1 - w) + b[i] * w);
    };
    const A1 = mix([...p[0]], [...p[1]], t0, t1);
    const A2 = mix([...p[1]], [...p[2]], t1, t2);
    const A3 = mix([...p[2]], [...p[3]], t2, t3);
    const B1 = mix(A1, A2, t0, t2);
    const B2 = mix(A2, A3, t1, t3);
    const C = mix(B1, B2, t1, t2);
    return [C[0], C[1], C[2]];
}

/** Dense samples along a strand. u runs from 0 to pts.length - 1 (the control index). s is the length along the rope. */
export function sampleStrand(pts: P3[]): Sample[] {
    const n = pts.length;
    const ext: P3[] = [
        [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1], 2 * pts[0][2] - pts[1][2]],
        ...pts,
        [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1], 2 * pts[n - 1][2] - pts[n - 2][2]],
    ];
    const out: Sample[] = [];
    let s = 0;
    for (let i = 0; i < n - 1; i++) {
        const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        const k = Math.max(4, Math.ceil(len / 5));
        for (let j = 0; j < k; j++) {
            const q = barry([ext[i], ext[i + 1], ext[i + 2], ext[i + 3]], j / k);
            const prev = out[out.length - 1];
            if (prev) s += Math.hypot(q[0] - prev.x, q[1] - prev.y);
            out.push({ x: q[0], y: q[1], z: q[2], u: i + j / k, s });
        }
    }
    const last = pts[n - 1];
    const prev = out[out.length - 1];
    out.push({ x: last[0], y: last[1], z: last[2], u: n - 1, s: s + Math.hypot(last[0] - prev.x, last[1] - prev.y) });
    return out;
}

export type Crossing = {
    /** strand index and control position of the two strands at the crossing (a <= b by strand index, then u) */
    a: { strand: number; u: number; s: number };
    b: { strand: number; u: number; s: number };
    x: number;
    y: number;
    /** which side is on top: "a" or "b" */
    over: "a" | "b";
    dz: number;
    /** sin of the angle between the strands (small = nearly parallel) */
    sin: number;
    /** +1 / -1 handedness (cross product of the over direction and the under direction) */
    sign: 1 | -1;
};

export type Prepared = { samples: Sample[][]; crossings: Crossing[] };

function segHit(p: Sample, p2: Sample, q: Sample, q2: Sample) {
    const rx = p2.x - p.x;
    const ry = p2.y - p.y;
    const sx = q2.x - q.x;
    const sy = q2.y - q.y;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((q.x - p.x) * sy - (q.y - p.y) * sx) / den;
    const v = ((q.x - p.x) * ry - (q.y - p.y) * rx) / den;
    if (t < 0 || t >= 1 || v < 0 || v >= 1) return null;
    return { t, v, den, rx, ry, sx, sy };
}

const cache = new WeakMap<KnotDiagram, Prepared>();

export function prepare(d: KnotDiagram): Prepared {
    const hit = cache.get(d);
    if (hit) return hit;
    const samples = d.strands.map((s) => sampleStrand(s.pts));
    const crossings: Crossing[] = [];
    for (let i = 0; i < samples.length; i++) {
        for (let j = i; j < samples.length; j++) {
            if (d.strands[i].kind === "post" && d.strands[j].kind === "post") continue;
            const A = samples[i];
            const B = samples[j];
            for (let p = 0; p < A.length - 1; p++) {
                for (let q = i === j ? p + 3 : 0; q < B.length - 1; q++) {
                    const h = segHit(A[p], A[p + 1], B[q], B[q + 1]);
                    if (!h) continue;
                    const za = A[p].z + (A[p + 1].z - A[p].z) * h.t;
                    const zb = B[q].z + (B[q + 1].z - B[q].z) * h.v;
                    const ua = A[p].u + (A[p + 1].u - A[p].u) * h.t;
                    const ub = B[q].u + (B[q + 1].u - B[q].u) * h.v;
                    const sa = A[p].s + (A[p + 1].s - A[p].s) * h.t;
                    const sb = B[q].s + (B[q + 1].s - B[q].s) * h.v;
                    const la = Math.hypot(h.rx, h.ry);
                    const lb = Math.hypot(h.sx, h.sy);
                    const over: "a" | "b" = za >= zb ? "a" : "b";
                    // directions along each strand
                    const cr = over === "a" ? h.rx * h.sy - h.ry * h.sx : h.sx * h.ry - h.sy * h.rx;
                    crossings.push({
                        a: { strand: i, u: ua, s: sa },
                        b: { strand: j, u: ub, s: sb },
                        x: A[p].x + h.rx * h.t,
                        y: A[p].y + h.ry * h.t,
                        over,
                        dz: Math.abs(za - zb),
                        sin: Math.abs(h.den) / (la * lb),
                        sign: cr >= 0 ? 1 : -1,
                    });
                }
            }
        }
    }
    const prep = { samples, crossings };
    cache.set(d, prep);
    return prep;
}

// ---------- timeline ----------
// Step i (0-based) plays during T in [i, i+1]. Strands that move in a step take turns, in index order.

function stepMoves(d: KnotDiagram, i: number): { strand: number; from: number; to: number }[] {
    const prev = i === 0 ? d.start : d.steps[i - 1].to;
    const out: { strand: number; from: number; to: number }[] = [];
    d.steps[i].to.forEach((to, strand) => {
        if (Math.abs(to - prev[strand]) > 1e-9) out.push({ strand, from: prev[strand], to });
    });
    return out;
}

/** How much of each strand is visible at time T (0 .. steps.length). */
export function visibleAt(d: KnotDiagram, T: number): number[] {
    const out = [...d.start];
    const whole = Math.min(d.steps.length, Math.max(0, T));
    for (let i = 0; i < d.steps.length; i++) {
        const moves = stepMoves(d, i);
        const prog = Math.min(1, Math.max(0, whole - i));
        const k = moves.length;
        moves.forEach((m, idx) => {
            const local = Math.min(1, Math.max(0, prog * k - idx));
            out[m.strand] = m.from + (m.to - m.from) * local;
        });
        if (prog < 1) break;
    }
    return out;
}

/** The time at which a strand first shows control position u (0 if it is visible from the start). */
export function timeOf(d: KnotDiagram, strand: number, u: number): number {
    if (u <= d.start[strand] + 1e-9) return 0;
    if (u >= (d.strands[strand].fixedFrom ?? Infinity) - 1e-9) return 0;
    for (let i = 0; i < d.steps.length; i++) {
        const moves = stepMoves(d, i);
        const k = moves.length;
        for (let idx = 0; idx < moves.length; idx++) {
            const m = moves[idx];
            if (m.strand !== strand) continue;
            if (u > m.from + 1e-9 && u <= m.to + 1e-9) return i + (idx + (u - m.from) / (m.to - m.from)) / k;
        }
    }
    return d.steps.length;
}

export type TieEvent = {
    index: number;
    /** time on the timeline when the working end reaches the crossing */
    time: number;
    x: number;
    y: number;
    /** the strand that is being laid down (the working end) and the strand it meets */
    mover: number;
    other: number;
    /** control position of the working end at the crossing */
    u: number;
    answer: "over" | "under";
    crossing: Crossing;
};

/** The crossings that happen while tying, in order. Each one is a choice: does the working end go over or under? */
export function tieEvents(d: KnotDiagram): TieEvent[] {
    const { crossings } = prepare(d);
    const ev: TieEvent[] = [];
    for (const c of crossings) {
        const ta = timeOf(d, c.a.strand, c.a.u);
        const tb = timeOf(d, c.b.strand, c.b.u);
        const t = Math.max(ta, tb);
        if (t <= 0) continue;
        const moverIsA = ta > tb || (ta === tb && c.a.s >= c.b.s);
        ev.push({
            index: 0,
            time: t,
            x: c.x,
            y: c.y,
            mover: moverIsA ? c.a.strand : c.b.strand,
            other: moverIsA ? c.b.strand : c.a.strand,
            u: moverIsA ? c.a.u : c.b.u,
            answer: (c.over === "a") === moverIsA ? "over" : "under",
            crossing: c,
        });
    }
    ev.sort((p, q) => p.time - q.time);
    ev.forEach((e, i) => (e.index = i));
    return ev;
}

/** The code of a knot: the over/under answers in tying order, as "OUOU". */
export const knotCode = (d: KnotDiagram) => tieEvents(d).map((e) => (e.answer === "over" ? "O" : "U")).join("");

/** Walking along one strand: "O" where it passes over another strand, "U" where it passes under. */
export function visitCode(d: KnotDiagram, strand: number): string {
    const v: { u: number; ch: string }[] = [];
    for (const c of prepare(d).crossings) {
        if (c.a.strand === strand) v.push({ u: c.a.u, ch: c.over === "a" ? "O" : "U" });
        if (c.b.strand === strand) v.push({ u: c.b.u, ch: c.over === "b" ? "O" : "U" });
    }
    return v.sort((p, q) => p.u - q.u).map((e) => e.ch).join("");
}

/** Sum of crossing handedness between rope strands (a quick fingerprint of how a knot twists). */
export const writhe = (d: KnotDiagram) => prepare(d).crossings.reduce((n, c) => n + c.sign, 0);

// ---------- drawing ----------

export type Piece = { pts: [number, number][]; color: string; s0: number; width: number; cap: "round" | "butt"; kind: "rope" | "post" };
export type Scene = { base: Piece[]; over: { halo: boolean; piece: Piece[] }[] };

function slice(samples: Sample[], s0: number, s1: number): { pts: [number, number][]; sa: number } {
    const pts: [number, number][] = [];
    const at = (i: number, j: number, s: number): [number, number] => {
        const a = samples[i];
        const b = samples[j];
        const w = b.s === a.s ? 0 : (s - a.s) / (b.s - a.s);
        return [a.x + (b.x - a.x) * w, a.y + (b.y - a.y) * w];
    };
    const lo = Math.max(0, s0);
    for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i];
        const b = samples[i + 1];
        if (b.s < lo || a.s > s1) continue;
        if (pts.length === 0) pts.push(at(i, i + 1, Math.max(lo, a.s)));
        if (b.s <= s1) pts.push([b.x, b.y]);
        else pts.push(at(i, i + 1, s1));
    }
    return { pts, sa: lo };
}

/** Where (as arc length) the strand is cut when only u of its control positions is visible. */
export function lengthAt(samples: Sample[], u: number): number {
    for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i];
        const b = samples[i + 1];
        if (u <= b.u + 1e-9) return a.s + ((b.s - a.s) * (u - a.u)) / (b.u - a.u || 1);
    }
    return samples[samples.length - 1].s;
}

const TIP = 26;

function pieces(d: KnotDiagram, prep: Prepared, strand: number, s0: number, s1: number, vis: number[]): Piece[] {
    const def = d.strands[strand];
    const samples = prep.samples[strand];
    const end = lengthAt(samples, vis[strand]);
    if (def.fixedFrom !== undefined) {
        const fs = lengthAt(samples, def.fixedFrom);
        if (end >= fs - 1e-6) return piecesRange(d, def, samples, s0, s1, s1, end, def.tip);
        const a = piecesRange(d, def, samples, s0, Math.min(s1, end), s1, end, def.tip);
        const b = piecesRange(d, def, samples, Math.max(s0, fs), s1, s1, -1, undefined);
        return [...a, ...b];
    }
    return piecesRange(d, def, samples, s0, s1, s1, end, def.tip);
}

function piecesRange(d: KnotDiagram, def: StrandDef, samples: Sample[], s0: number, s1: number, _s1: number, end: number, tipColor: string | undefined): Piece[] {
    void d;
    void _s1;
    const hi = Math.min(s1, end < 0 ? s1 : end);
    if (hi <= s0) return [];
    const tipFrom = tipColor && end >= 0 ? end - TIP : Infinity;
    const out: Piece[] = [];
    const cut = (a: number, b: number, color: string, cap: "round" | "butt") => {
        if (b <= a) return;
        const sl = slice(samples, a, b);
        if (sl.pts.length >= 2) out.push({ pts: sl.pts, color, s0: sl.sa, width: def.width, cap, kind: def.kind });
    };
    if (tipColor && hi > tipFrom) {
        cut(s0, Math.min(hi, tipFrom), def.color, "butt");
        cut(Math.max(s0, tipFrom), hi, tipColor, "butt");
    } else cut(s0, hi, def.color, "butt");
    return out;
}

const seen = (d: KnotDiagram, vis: number[], strand: number, u: number) => u <= vis[strand] || u >= (d.strands[strand].fixedFrom ?? Infinity);

/** Everything needed to draw the diagram at time T: the base strands and the "over" pieces that sit on top at crossings. */
export function buildScene(d: KnotDiagram, T: number): Scene {
    const prep = prepare(d);
    const vis = visibleAt(d, T);
    const base: Piece[] = [];
    const order = d.strands.map((s, i) => i).sort((p, q) => (d.strands[p].kind === d.strands[q].kind ? p - q : d.strands[p].kind === "post" ? 1 : -1));
    for (const i of order) {
        const total = prep.samples[i][prep.samples[i].length - 1].s;
        base.push(...pieces(d, prep, i, 0, total, vis));
    }
    const over: Scene["over"] = [];
    const list = prep.crossings
        .filter((c) => seen(d, vis, c.a.strand, c.a.u) && seen(d, vis, c.b.strand, c.b.u))
        .map((c) => {
            const top = c.over === "a" ? c.a : c.b;
            const bot = c.over === "a" ? c.b : c.a;
            return { c, top, bot };
        })
        .filter((e) => d.strands[e.top.strand].kind === "rope");
    list.sort((p, q) => {
        const zp = prep.samples[p.top.strand].find((s) => s.u >= p.top.u)?.z ?? 0;
        const zq = prep.samples[q.top.strand].find((s) => s.u >= q.top.u)?.z ?? 0;
        return zp - zq;
    });
    for (const e of list) {
        const wt = d.strands[e.top.strand].width;
        const wb = d.strands[e.bot.strand].width;
        const m = Math.min(70, (wt + wb) * 0.75 / Math.max(e.c.sin, 0.35) + 4);
        const ps = pieces(d, prep, e.top.strand, e.top.s - m, e.top.s + m, vis);
        if (ps.length) over.push({ halo: d.strands[e.bot.strand].kind === "rope", piece: ps });
    }
    return { base, over };
}

export const pathOf = (pts: [number, number][]) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");

/** The position of the working end of a strand at time T (for the handle). */
export function endPoint(d: KnotDiagram, strand: number, T: number): { x: number; y: number } {
    const prep = prepare(d);
    const vis = visibleAt(d, T);
    const smp = prep.samples[strand];
    const s = lengthAt(smp, vis[strand]);
    const sl = slice(smp, Math.max(0, s - 0.01), s);
    const p = sl.pts[sl.pts.length - 1] ?? [smp[0].x, smp[0].y];
    return { x: p[0], y: p[1] };
}
