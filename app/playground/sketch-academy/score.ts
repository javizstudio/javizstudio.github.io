// Sketch Academy: scoring. Every function here measures ONE specific skill from the strokes and the paper: accuracy of a
// line, evenness of spacing, a tone against a target, convergence toward a vanishing point. None of them judges taste
// or "art quality". Pure functions, no React.

import { band, bandUp, clamp, deg, dist, distToSegment, drawn, ellipseError, fitEllipse, lineFit, mean, median, orient, orientDiff, pathLength, pointsOf, resample, stdev, strokeLength, strokeSpeed, wobble, xy, type Pt } from "./geom";
import { convergenceError, type VP } from "./refs";
import { Paper, posterize, type Stroke } from "./paper";
import { renderScene, zoneMean, ZONE, ZONE_NAMES, type Obj, type Render } from "./render3d";

export type Part = { label: string; score: number; note: string };
export type Result = { score: number; parts: Part[]; verdict: string };
export type Rect = { x: number; y: number; w: number; h: number };

export const part = (label: string, score: number, note: string): Part => ({ label, score: Math.round(clamp(score, 0, 100)), note });
export function verdictFor(score: number): string {
    return score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 50 ? "Getting there" : "Keep practising";
}
export function combine(parts: Part[], weights?: number[]): Result {
    const w = weights ?? parts.map(() => 1);
    const total = w.reduce((s, v) => s + v, 0) || 1;
    const score = Math.round(parts.reduce((s, p, i) => s + p.score * w[i], 0) / total);
    return { score, parts, verdict: verdictFor(score) };
}
/** Stars from a score: 3 for 90 and up, 2 for 75, 1 for 55 */
export const starsFor = (score: number) => (score >= 90 ? 3 : score >= 75 ? 2 : score >= 55 ? 1 : 0);
export const PASS_SCORE = 55;
const empty = (why: string): Result => combine([part("Something to score", 0, why)]);

// ---------- lines between dots ----------
export type LineTarget = { a: Pt; b: Pt };
export type LineMatch = { target: number; stroke: number; miss: number; devPct: number };
/** Match each target line to the stroke that starts and ends nearest to its dots. */
export function matchLines(strokes: Stroke[], targets: LineTarget[], tol = 40): LineMatch[] {
    const ds = drawn(strokes);
    const used = new Set<number>();
    const out: LineMatch[] = [];
    targets.forEach((t, ti) => {
        let best = -1;
        let bestCost = Infinity;
        let bestMiss = 0;
        ds.forEach((s, si) => {
            if (used.has(si)) return;
            const [p, q] = [xy(s.pts[0]), xy(s.pts[s.pts.length - 1])];
            const c1 = dist(p, t.a) + dist(q, t.b);
            const c2 = dist(p, t.b) + dist(q, t.a);
            const c = Math.min(c1, c2);
            if (c / 2 < bestCost && dist(p, q) > 0.5 * dist(t.a, t.b)) {
                bestCost = c / 2;
                best = si;
                bestMiss = c / 2;
            }
        });
        if (best >= 0 && bestMiss <= tol) {
            used.add(best);
            const pts = pointsOf(ds[best]);
            const len = dist(t.a, t.b);
            const rms = Math.sqrt(mean(pts.map((p) => distToSegment(p, t.a, t.b) ** 2)));
            out.push({ target: ti, stroke: strokes.indexOf(ds[best]), miss: bestMiss, devPct: (rms / len) * 100 });
        }
    });
    return out;
}

export function scoreStraightLines(strokes: Stroke[], targets: LineTarget[]): Result {
    const m = matchLines(strokes, targets);
    if (!m.length) return empty("No line starts and ends near the dots yet.");
    const missing = targets.length - m.length;
    return combine([
        part("Straightness", mean(m.map((x) => band(x.devPct, 0.5, 4))) * (m.length / targets.length), `Lines wander about ${mean(m.map((x) => x.devPct)).toFixed(1)}% of their length from the ideal line.`),
        part("Hits the dots", mean(m.map((x) => band(x.miss, 4, 26))) * (m.length / targets.length), `Your ends miss the dots by about ${Math.round(mean(m.map((x) => x.miss)))} px.`),
        part("Lines drawn", (m.length / targets.length) * 100, missing ? `${missing} line${missing > 1 ? "s" : ""} still to draw.` : "All lines drawn."),
    ]);
}

/** Confident strokes: quick, smooth, and still on the line */
export function scoreConfident(strokes: Stroke[], targets: LineTarget[]): Result {
    const base = scoreStraightLines(strokes, targets);
    const ds = drawn(strokes).filter((s) => strokeLength(s) > 40);
    if (!ds.length) return base;
    const speed = mean(ds.map(strokeSpeed));
    const wob = mean(ds.map(wobble));
    return combine([base.parts[0], base.parts[1], part("Speed", bandUp(speed, 100, 330), `Average speed ${Math.round(speed)} px per second. Confident strokes are quick.`), part("Smoothness", band(wob, 1.5, 12), `Your lines bend ${wob.toFixed(1)}° per 10 px. Pull from the shoulder for smooth lines.`)]);
}

// ---------- hatching ----------
const inRect = (p: Pt, r: Rect, pad = 0) => p[0] >= r.x - pad && p[0] <= r.x + r.w + pad && p[1] >= r.y - pad && p[1] <= r.y + r.h + pad;
/** Drawn strokes that are mostly inside a rectangle and long enough to be a hatching line */
export function strokesIn(strokes: Stroke[], r: Rect, minLen = 20): Stroke[] {
    return drawn(strokes).filter((s) => {
        const pts = pointsOf(s);
        return strokeLength(s) >= minLen && mean(pts.map((p) => (inRect(p, r, 6) ? 1 : 0))) >= 0.7;
    });
}
/** Mean direction of lines (degrees, 0..180) */
export function meanOrient(angles: number[]): number {
    let sx = 0;
    let sy = 0;
    for (const a of angles) {
        sx += Math.cos((a * Math.PI) / 90);
        sy += Math.sin((a * Math.PI) / 90);
    }
    return ((deg(Math.atan2(sy, sx)) / 2) % 180 + 180) % 180;
}
export function hatchStats(strokes: Stroke[]) {
    const fits = strokes.map((s) => lineFit(pointsOf(s)));
    const ang = fits.map((f) => f.angle);
    const m = meanOrient(ang);
    const dev = mean(ang.map((a) => orientDiff(a, m)));
    // distance of every line across the hatching direction
    const nx = -Math.sin((m * Math.PI) / 180);
    const ny = Math.cos((m * Math.PI) / 180);
    const offs = fits.map((f) => f.c[0] * nx + f.c[1] * ny).sort((a, b) => a - b);
    const rawGaps = offs.slice(1).map((v, i) => v - offs[i]).filter((g) => g > 0.8);
    const medGap = median(rawGaps);
    // a missing line makes a double gap: do not punish that twice
    const gaps = rawGaps.filter((g) => g < medGap * 1.7);
    const cv = gaps.length > 1 ? stdev(gaps) / mean(gaps) : 1;
    return { angle: m, dev, cv, meanGap: mean(gaps), count: strokes.length };
}
export function scoreHatching(strokes: Stroke[], r: Rect): Result {
    const s = strokesIn(strokes, r);
    if (s.length < 3) return empty("Draw at least 3 hatching lines inside the box.");
    const h = hatchStats(s);
    return combine([
        part("Same angle", band(h.dev, 2.5, 14), `Your lines differ from their average direction by ${h.dev.toFixed(1)}°.`),
        part("Even spacing", band(h.cv, 0.15, 0.7), `The gaps vary by ${Math.round(h.cv * 100)}% of the average gap. Aim for a steady rhythm.`),
        part("Enough lines", bandUp(s.length, 3, 9), `${s.length} lines.`),
    ]);
}

/** Split line directions into two families (for cross-hatching). Returns the two mean angles, or null if they are one family. */
export function twoFamilies(angles: number[]): { a: number; b: number; na: number; nb: number } | null {
    if (angles.length < 4) return null;
    let a = Math.min(...angles);
    let b = a + 90;
    let ga: number[] = [];
    let gb: number[] = [];
    for (let it = 0; it < 12; it++) {
        ga = angles.filter((x) => orientDiff(x, a) <= orientDiff(x, b));
        gb = angles.filter((x) => orientDiff(x, a) > orientDiff(x, b));
        if (!ga.length || !gb.length) return null;
        a = meanOrient(ga);
        b = meanOrient(gb);
    }
    return { a, b, na: ga.length, nb: gb.length };
}
export function scoreCrossHatch(strokes: Stroke[], r: Rect): Result {
    const s = strokesIn(strokes, r);
    if (s.length < 6) return empty("Draw hatching lines one way, then another set across them.");
    const f = twoFamilies(s.map((x) => lineFit(pointsOf(x)).angle));
    if (!f || Math.min(f.na, f.nb) < 3) return combine([part("Two directions", 0, "All your lines run one way. Add a second set across the first."), part("Tidy sets", 0, "")]);
    const sep = orientDiff(f.a, f.b);
    const spread = (list: number[], m: number) => mean(list.map((x) => orientDiff(x, m)));
    const angles = s.map((x) => lineFit(pointsOf(x)).angle);
    const dev = (spread(angles.filter((x) => orientDiff(x, f.a) <= orientDiff(x, f.b)), f.a) + spread(angles.filter((x) => orientDiff(x, f.a) > orientDiff(x, f.b)), f.b)) / 2;
    return combine([
        part("Two directions", bandUp(sep, 15, 40), `The two sets cross at ${Math.round(sep)}°. 30° to 90° gives a good weave.`),
        part("Tidy sets", band(dev, 3, 14), `Each set stays within about ${dev.toFixed(1)}° of its own direction.`),
        part("Both sets used", bandUp(Math.min(f.na, f.nb), 2, 5), `${f.na} and ${f.nb} lines in the two sets.`),
    ]);
}

// ---------- circles and ellipses ----------
export function scoreCircles(strokes: Stroke[], want: number): Result {
    const fits = drawn(strokes)
        .filter((s) => strokeLength(s) > 90)
        .map((s) => ({ s, e: fitEllipse(pointsOf(s)) }))
        .filter((f) => f.e.ok && f.e.a > 15);
    if (!fits.length) return empty("Draw closed circles with one flowing stroke each.");
    const used = fits.slice(0, want);
    const shape = used.map((f) => band((f.e.err / ((f.e.a + f.e.b) / 2)) * 100, 2, 11));
    const round = used.map((f) => band(1 - f.e.b / f.e.a, 0.04, 0.3));
    const pad = (a: number[]) => [...a, ...new Array(Math.max(0, want - a.length)).fill(0)];
    return combine([
        part("Smooth outline", mean(pad(shape)), `Your outlines are about ${mean(used.map((f) => (f.e.err / ((f.e.a + f.e.b) / 2)) * 100)).toFixed(1)}% off a perfect ellipse.`),
        part("Round, not oval", mean(pad(round)), `Short side is ${Math.round(mean(used.map((f) => f.e.b / f.e.a)) * 100)}% of the long side. A circle is 100%.`),
        part("Circles drawn", (used.length / want) * 100, `${used.length} of ${want}.`),
    ], [1, 2, 1]);
}

export type EllipseTarget = { c: Pt; rx: number; ry: number; rot: number };
export function scoreEllipseTargets(strokes: Stroke[], targets: EllipseTarget[]): Result {
    const fits = drawn(strokes)
        .filter((s) => strokeLength(s) > 90)
        .map((s) => fitEllipse(pointsOf(s)))
        .filter((e) => e.ok);
    const used = new Set<number>();
    const parts = { size: [] as number[], ratio: [] as number[], angle: [] as number[], clean: [] as number[] };
    for (const t of targets) {
        let bi = -1;
        let bd = 70;
        fits.forEach((e, i) => {
            const d = dist([e.cx, e.cy], t.c);
            if (!used.has(i) && d < bd) {
                bd = d;
                bi = i;
            }
        });
        if (bi < 0) {
            parts.size.push(0);
            parts.ratio.push(0);
            parts.angle.push(0);
            parts.clean.push(0);
            continue;
        }
        used.add(bi);
        const e = fits[bi];
        const wantRatio = Math.min(t.rx, t.ry) / Math.max(t.rx, t.ry);
        const wantLong = t.rx >= t.ry ? t.rot : t.rot + 90;
        parts.size.push(band(Math.abs(e.a - Math.max(t.rx, t.ry)) / Math.max(t.rx, t.ry), 0.06, 0.4));
        parts.ratio.push(band(Math.abs(e.b / e.a - wantRatio), 0.04, 0.3));
        parts.angle.push(wantRatio > 0.85 ? 100 : band(orientDiff(e.angle, wantLong), 4, 30));
        parts.clean.push(band((e.err / ((e.a + e.b) / 2)) * 100, 2, 12));
    }
    if (!used.size) return empty("No ellipse found near the guide marks.");
    return combine([
        part("Right size", mean(parts.size), "How close the long side is to the guide."),
        part("Right roundness", mean(parts.ratio), "How close the short side is, compared with the long side."),
        part("Right tilt", mean(parts.angle), "Which way the long side points."),
        part("Smooth outline", mean(parts.clean), "How even the curve is."),
    ]);
}

// ---------- values on the paper ----------
export function boxMean(paper: Paper, r: Rect, pad = 4): number {
    return paper.meanValue(r.x + pad, r.y + pad, r.x + r.w - pad, r.y + r.h - pad);
}
/** Standard deviation of 10 x 10 block means inside a box: how even the tone is */
export function evenness(paper: Paper, r: Rect, pad = 4, cell = 10): number {
    const m: number[] = [];
    for (let y = r.y + pad; y + cell <= r.y + r.h - pad; y += cell) for (let x = r.x + pad; x + cell <= r.x + r.w - pad; x += cell) m.push(paper.meanValue(x, y, x + cell, y + cell));
    return stdev(m);
}
export function scoreValueBoxes(paper: Paper, rects: Rect[], targets: number[]): Result {
    const got = rects.map((r) => boxMean(paper, r));
    const errs = got.map((g, i) => Math.abs(g - targets[i]));
    let ordered = 0;
    for (let i = 1; i < got.length; i++) if (got[i] <= got[i - 1] - 0.03) ordered++;
    const worst = errs.indexOf(Math.max(...errs));
    return combine([
        part("Value match", mean(errs.map((e) => band(e, 0.05, 0.22))), `Average miss ${Math.round(mean(errs) * 100)} value points. Box ${worst + 1} is the furthest off (${got[worst] > targets[worst] ? "too light" : "too dark"}).`),
        part("Steps in order", ((ordered / (got.length - 1)) * 100) | 0, "Each box should be darker than the one before."),
        part("Even boxes", mean(rects.filter((_, i) => got[i] < 0.97).map((r) => band(evenness(paper, r), 0.025, 0.12))) || 0, "Each box that you shaded should have one flat tone."),
    ]);
}

export function scoreGradation(paper: Paper, r: Rect): Result {
    const bins = 16;
    const bw = r.w / bins;
    const m = Array.from({ length: bins }, (_, i) => paper.meanValue(r.x + i * bw, r.y + 4, r.x + (i + 1) * bw, r.y + r.h - 4));
    const steps = m.slice(1).map((v, i) => v - m[i]);
    const mono = steps.filter((s) => s <= 0.012).length / steps.length;
    const avgStep = mean(steps);
    const rough = mean(steps.map((s) => Math.abs(s - avgStep)));
    return combine([
        part("Light to dark", bandUp(m[0] - m[bins - 1], 0.15, 0.55), `Left end ${Math.round(m[0] * 100)}, right end ${Math.round(m[bins - 1] * 100)} (white is 100).`),
        part("Always getting darker", m[0] - m[bins - 1] < 0.1 ? 0 : bandUp(mono, 0.6, 0.95), `${Math.round(mono * 100)}% of the steps get darker, none lighter.`),
        part("Smooth steps", m[0] - m[bins - 1] < 0.1 ? 0 : band(rough, 0.012, 0.06), "Each step should be about the same size."),
        part("Even from top to bottom", m[0] - m[bins - 1] < 0.1 ? 0 : band(mean([0, 1, 2, 3].map((q) => stdev([0, 1, 2, 3].map((k) => paper.meanValue(r.x + (q * r.w) / 4, r.y + (k * r.h) / 4, r.x + ((q + 1) * r.w) / 4, r.y + ((k + 1) * r.h) / 4))))), 0.02, 0.1), "Columns of the ramp should not change from top to bottom."),
    ]);
}

/** Stipple: many tiny strokes */
export function scoreStipple(strokes: Stroke[], paper: Paper, r: Rect, target: number): Result {
    const inside = drawn(strokes).concat(strokes.filter((s) => s.tool === "pencil" && s.pts.length === 1)).filter((s) => inRect(xy(s.pts[0]), r, 2));
    const dots = inside.filter((s) => strokeLength(s) <= 7);
    const longOnes = inside.length - dots.length;
    const value = boxMean(paper, r);
    return combine([
        part("Dots, not lines", dots.length + longOnes === 0 ? 0 : (dots.length / (dots.length + longOnes)) * 100, `${dots.length} dots and ${longOnes} longer marks.`),
        part("Enough dots", bandUp(dots.length, 60, 220), `${dots.length} dots. Stippling builds tone slowly.`),
        part("Right value", band(Math.abs(value - target), 0.05, 0.25), `Average value ${Math.round(value * 100)}, target ${Math.round(target * 100)}.`),
        part("Even spread", band(evenness(paper, r, 4, 20), 0.03, 0.14), "No bald patches and no clumps."),
    ]);
}

/** Blending with the stump: smooth tone, no visible lines */
export function roughness(paper: Paper, r: Rect, pad = 4): number {
    let s = 0;
    let n = 0;
    for (let y = r.y + pad; y < r.y + r.h - pad; y++)
        for (let x = r.x + pad; x < r.x + r.w - pad - 1; x++) {
            s += Math.abs(paper.value(y * paper.w + x) - paper.value(y * paper.w + x + 1));
            n++;
        }
    return n ? s / n : 0;
}
export function scoreBlend(strokes: Stroke[], paper: Paper, r: Rect, target: number): Result {
    const stumps = strokes.filter((s) => s.tool === "stump" && s.pts.length >= 2).length;
    const rough = roughness(paper, r);
    const value = boxMean(paper, r);
    return combine([
        part("Smooth surface", paper.totalTone() === 0 ? 0 : band(rough, 0.02, 0.1), `Pixel-to-pixel roughness ${rough.toFixed(3)}. Blend until the grain and lines melt together.`),
        part("Used the stump", bandUp(stumps, 0, 4), `${stumps} stump strokes.`),
        part("Right value", band(Math.abs(value - target), 0.05, 0.25), `Average value ${Math.round(value * 100)}, target ${Math.round(target * 100)}.`),
    ]);
}

// ---------- contour (follow a reference outline) ----------
// see refs.ts: contourMatch and contourScore are used by the drills.

// ---------- matching a rendered reference (form shading) ----------
export function blurred(values: ArrayLike<number>, w: number, h: number, rad = 5): Float32Array {
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    const k = rad * 2 + 1;
    for (let y = 0; y < h; y++) {
        let s = 0;
        for (let x = -rad; x <= rad; x++) s += values[y * w + clamp(x, 0, w - 1)];
        for (let x = 0; x < w; x++) {
            tmp[y * w + x] = s / k;
            s += values[y * w + clamp(x + rad + 1, 0, w - 1)] - values[y * w + clamp(x - rad, 0, w - 1)];
        }
    }
    for (let x = 0; x < w; x++) {
        let s = 0;
        for (let y = -rad; y <= rad; y++) s += tmp[clamp(y, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) {
            out[y * w + x] = s / k;
            s += tmp[clamp(y + rad + 1, 0, h - 1) * w + x] - tmp[clamp(y - rad, 0, h - 1) * w + x];
        }
    }
    return out;
}

/** The direction (degrees, screen coordinates) from the middle of the objects to the darkest quarter of their pixels, or null */
export function shadowDirection(values: ArrayLike<number>, r: Render): number | null {
    const idx: number[] = [];
    for (let i = 0; i < r.obj.length; i++) if (r.obj[i] >= 0) idx.push(i);
    if (idx.length < 100) return null;
    const cx = mean(idx.map((i) => i % r.w));
    const cy = mean(idx.map((i) => Math.floor(i / r.w)));
    const sorted = [...idx].sort((a, b) => values[a] - values[b]);
    const dark = sorted.slice(0, Math.floor(sorted.length / 4));
    const lightest = values[sorted[sorted.length - 1]];
    const darkest = values[sorted[0]];
    if (lightest - darkest < 0.12) return null;
    const dx = mean(dark.map((i) => i % r.w)) - cx;
    const dy = mean(dark.map((i) => Math.floor(i / r.w))) - cy;
    return deg(Math.atan2(dy, dx));
}
const angleGap = (a: number, b: number) => {
    let d = Math.abs(a - b) % 360;
    if (d > 180) d = 360 - d;
    return d;
};

export type MatchOpts = { zones?: boolean; objects?: number[] };
/** Compare the paper with a rendered reference: zone by zone, overall form, and where the shadow falls. */
export function scoreAgainstRender(paper: Paper, r: Render, o: { skipZones?: number[] } = {}): Result {
    const mine = paper.values();
    const parts: Part[] = [];
    const zs: number[] = [];
    const notes: string[] = [];
    for (const z of [ZONE.highlight, ZONE.light, ZONE.core, ZONE.reflected, ZONE.cast]) {
        if (o.skipZones?.includes(z)) continue;
        const want = zoneMean(r.value, r, z);
        const got = zoneMean(mine, r, z);
        if (want === null || got === null) continue;
        const e = Math.abs(want - got);
        zs.push(band(e, 0.06, 0.3));
        if (e > 0.1) notes.push(`${ZONE_NAMES[z]} is too ${got > want ? "light" : "dark"}`);
    }
    parts.push(part("Value in each zone", zs.length ? mean(zs) : 0, notes.length ? notes.join(". ") + "." : "Highlight, light, core shadow, reflected light and cast shadow are close to the reference."));
    // overall match inside the objects and their shadows
    const a = blurred(mine, r.w, r.h, 5);
    const b = blurred(r.value, r.w, r.h, 5);
    let s = 0;
    let n = 0;
    for (let i = 0; i < r.obj.length; i++)
        if (r.obj[i] >= 0 || r.zone[i] === ZONE.cast) {
            s += Math.abs(a[i] - b[i]);
            n++;
        }
    parts.push(part("Form match", n ? band(s / n, 0.05, 0.28) : 0, `Overall your tones are ${Math.round((s / Math.max(1, n)) * 100)} value points from the reference on average.`));
    const dr = shadowDirection(r.value, r);
    const dm = shadowDirection(mine, r);
    parts.push(part("Light direction", dr === null ? 100 : dm === null ? 0 : band(angleGap(dr, dm), 20, 90), dm === null ? "No clear dark side yet." : `Your dark side points ${Math.round(angleGap(dr ?? 0, dm ?? 0))}° away from the reference's.`));
    return combine(parts, [3, 3, 2]);
}
/** Keep the stray marks away from the white table: how much tone is outside the objects and their shadows */
export function scoreClean(paper: Paper, r: Render): Part {
    let s = 0;
    let n = 0;
    for (let i = 0; i < r.obj.length; i++) {
        if (r.obj[i] >= 0 || r.zone[i] === ZONE.cast) continue;
        if (r.value[i] > 0.97) {
            s += 1 - paper.value(i);
            n++;
        }
    }
    const stray = n ? s / n : 0;
    return part("Clean table", band(stray, 0.02, 0.2), "Keep the white table clean around the objects.");
}

/** Convenience for tests: render and score */
export function scoreScene(paper: Paper, objs: Obj[], light: { az: number; el: number }): Result {
    return scoreAgainstRender(paper, renderScene(objs, light));
}

// ---------- edges ----------
export type EdgeProfile = { contrast: number; width: number };
/** Profile across a vertical edge in the middle of a box, averaged over rows y0..y1. width is the 10% to 90% distance in pixels. */
export function edgeProfile(paper: Paper, r: Rect, y0: number, y1: number): EdgeProfile {
    const cols: number[] = [];
    for (let x = r.x + 6; x < r.x + r.w - 6; x++) cols.push(paper.meanValue(x, y0, x + 1, y1));
    const q = Math.floor(cols.length * 0.2);
    const left = mean(cols.slice(0, q));
    const right = mean(cols.slice(cols.length - q));
    const contrast = Math.abs(left - right);
    if (contrast < 0.02) return { contrast, width: 999 };
    const frac = cols.map((v) => (v - left) / (right - left));
    let a = 0;
    let b = frac.length - 1;
    while (a < frac.length && frac[a] < 0.1) a++;
    while (b > 0 && frac[b] > 0.9) b--;
    // last column that is below 90%, first above 10%: width = distance between them
    let first90 = frac.findIndex((f) => f >= 0.9);
    if (first90 < 0) first90 = frac.length - 1;
    const last10 = (() => {
        let k = 0;
        for (let i = 0; i < frac.length; i++) if (frac[i] < 0.1) k = i;
        return k;
    })();
    return { contrast, width: Math.max(1, first90 - last10) };
}

// ---------- perspective ----------
export type Anchor = { from: Pt; vp: VP };
export function scoreAnchors(strokes: Stroke[], anchors: Anchor[], tolStart = 34): Part[] {
    const ds = drawn(strokes).filter((s) => strokeLength(s) > 30);
    const used = new Set<number>();
    const errs: number[] = [];
    for (const a of anchors) {
        let best = -1;
        let bestErr = Infinity;
        let bestCost = Infinity;
        ds.forEach((st, i) => {
            if (used.has(i)) return;
            const ds0 = dist(xy(st.pts[0]), a.from);
            const de = dist(xy(st.pts[st.pts.length - 1]), a.from);
            const d = Math.min(ds0, 2 * de);
            if (d >= tolStart) return;
            // several lines can start at one corner: prefer the one that starts there and already points the right way
            const e = convergenceError(st, a.vp);
            const cost = d + 3 * e;
            if (cost < bestCost) {
                bestCost = cost;
                bestErr = e;
                best = i;
            }
        });
        if (best < 0) continue;
        used.add(best);
        errs.push(bestErr);
    }
    const n = errs.length;
    return [
        part("Lines aim at the vanishing point", n ? mean(errs.map((e) => band(e, 1.2, 8))) * (n / anchors.length) : 0, n ? `Your lines are ${mean(errs).toFixed(1)}° off the line to the vanishing point on average.` : "No line starts at the marked corners yet."),
        part("Edges drawn", (n / anchors.length) * 100, `${n} of ${anchors.length} edges.`),
    ];
}
export function scoreVerticals(strokes: Stroke[], need: number, tol = 4): Part {
    const v = drawn(strokes).filter((s) => strokeLength(s) > 30 && convergenceError(s, { kind: "dir", angle: 90 }) <= 20);
    const errs = v.map((s) => convergenceError(s, { kind: "dir", angle: 90 }));
    return part("Upright edges stay upright", errs.length ? mean(errs.map((e) => band(e, tol / 2, tol * 3))) * Math.min(1, errs.length / need) : 0, `${errs.length} upright edge${errs.length === 1 ? "" : "s"}, ${errs.length ? mean(errs).toFixed(1) : "-"}° off vertical.`);
}

// ---------- tone bands across an object (metal, glass) ----------
export type Band = { x0: number; x1: number; v: number };
export function scoreBands(paper: Paper, box: Rect, bands: Band[], sharp: boolean): Result {
    const errs = bands.map((b) => Math.abs(paper.meanValue(b.x0 + 2, box.y + 8, b.x1 - 2, box.y + box.h - 8) - b.v));
    const parts = [part("Bands match", mean(errs.map((e) => band(e, 0.07, 0.3))), `Average miss ${Math.round(mean(errs) * 100)} value points across the ${bands.length} bands.`)];
    // steepest edge between neighbouring bands
    const widths: number[] = [];
    for (let i = 1; i < bands.length; i++) {
        if (Math.abs(bands[i].v - bands[i - 1].v) < 0.3) continue;
        const x = bands[i].x0;
        const r: Rect = { x: x - 18, y: box.y + 8, w: 36, h: box.h - 16 };
        const e = edgeProfile(paper, r, box.y + 8, box.y + box.h - 8);
        widths.push(e.contrast < 0.15 ? 99 : e.width);
    }
    if (sharp && widths.length) parts.push(part("Crisp edges", band(median(widths), 5, 22), `The big jumps take about ${Math.round(median(widths))} px. Reflections on metal and glass have sharp edges.`));
    return combine(parts);
}

// ---------- the cloth ----------
export function scoreCloth(paper: Paper, ref: Float32Array, box: Rect): Result {
    const cols = (get: (x: number, y: number) => number) => Array.from({ length: box.w }, (_, i) => mean(Array.from({ length: Math.floor(box.h / 6) }, (_, k) => get(box.x + i, box.y + k * 6))));
    const a = cols((x, y) => paper.value(y * paper.w + x));
    const b = cols((x, y) => ref[y * paper.w + x]);
    const ma = mean(a);
    const mb = mean(b);
    let num = 0;
    let da = 0;
    let db = 0;
    for (let i = 0; i < a.length; i++) {
        num += (a[i] - ma) * (b[i] - mb);
        da += (a[i] - ma) ** 2;
        db += (b[i] - mb) ** 2;
    }
    const r = da > 1e-9 && db > 1e-9 ? num / Math.sqrt(da * db) : 0;
    const rangeA = Math.max(...a) - Math.min(...a);
    const rangeB = Math.max(...b) - Math.min(...b);
    return combine([
        part("Folds in the right places", bandUp(r, 0.25, 0.9), `Light and dark across the cloth matches the reference with correlation ${r.toFixed(2)}.`),
        part("Enough contrast", bandUp(rangeA / rangeB, 0.25, 0.8), `Your lights and darks span ${Math.round((rangeA / rangeB) * 100)}% of the reference's range.`),
    ]);
}

// ---------- composition ----------
export function levelsUsed(paper: Paper, r: Rect, levels = 5): { used: number; share: number[] } {
    const counts = new Array(levels).fill(0);
    let n = 0;
    const cell = 6;
    for (let y = r.y + 3; y + cell <= r.y + r.h - 3; y += cell)
        for (let x = r.x + 3; x + cell <= r.x + r.w - 3; x += cell) {
            const l = posterize([paper.meanValue(x, y, x + cell, y + cell)], levels, 0.1)[0];
            counts[l]++;
            n++;
        }
    const share = counts.map((c) => c / Math.max(1, n));
    return { used: share.filter((s) => s >= 0.1).length, share };
}
export function scoreThumbnails(paper: Paper, rects: Rect[]): Result {
    const per = rects.map((r) => levelsUsed(paper, r, 5).used);
    const sc = per.map((u) => (u >= 3 && u <= 4 ? 100 : u === 2 || u === 5 ? 45 : 0));
    return combine([part("3 or 4 values in each thumbnail", mean(sc), `Values used: ${per.join(", ")}. Aim for 3 or 4 in each.`)]);
}
/** Weighted centre of the dark tone on the paper (null if nothing drawn) */
export function toneCentre(paper: Paper, r?: Rect): { c: Pt; total: number } | null {
    let sx = 0;
    let sy = 0;
    let t = 0;
    const x0 = r ? r.x : 0;
    const y0 = r ? r.y : 0;
    const x1 = r ? r.x + r.w : paper.w;
    const y1 = r ? r.y + r.h : paper.h;
    for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
            const v = paper.tone[y * paper.w + x];
            if (v > 0.02) {
                sx += x * v;
                sy += y * v;
                t += v;
            }
        }
    return t > 5 ? { c: [sx / t, sy / t], total: t } : null;
}
export const THIRDS: Pt[] = [
    [200, 150],
    [400, 150],
    [200, 300],
    [400, 300],
];
export function scoreThirds(paper: Paper): Result {
    const t = toneCentre(paper);
    if (!t) return empty("Draw a bold dark shape for your focal point.");
    const nearest = Math.min(...THIRDS.map((p) => dist(p, t.c)));
    const fromCentre = dist(t.c, [300, 225]);
    return combine([
        part("Near a thirds point", band(nearest, 30, 150), `The weight of your drawing sits ${Math.round(nearest)} px from the nearest thirds point.`),
        part("Not dead centre", bandUp(fromCentre, 30, 110), `${Math.round(fromCentre)} px from the exact middle.`),
    ]);
}
/** The spread of 20 px blocks (max minus min of block means) inside a region */
export function blockRange(paper: Paper, r: Rect, cell = 16): number {
    const m: number[] = [];
    for (let y = r.y; y + cell <= r.y + r.h; y += cell) for (let x = r.x; x + cell <= r.x + r.w; x += cell) m.push(paper.meanValue(x, y, x + cell, y + cell));
    return m.length ? Math.max(...m) - Math.min(...m) : 0;
}
export function scoreFocalContrast(paper: Paper, focal: Rect, whole: Rect): Result {
    const inside = blockRange(paper, focal);
    // the best contrast anywhere else: slide a window of the same size over the picture
    let other = 0;
    for (let y = whole.y; y + focal.h <= whole.y + whole.h; y += 24)
        for (let x = whole.x; x + focal.w <= whole.x + whole.w; x += 24) {
            const overlap = Math.abs(x - focal.x) < focal.w * 0.8 && Math.abs(y - focal.y) < focal.h * 0.8;
            if (!overlap) other = Math.max(other, blockRange(paper, { x, y, w: focal.w, h: focal.h }));
        }
    return combine([
        part("Strong contrast at the focal point", bandUp(inside, 0.15, 0.55), `Light-to-dark range in the focal area: ${Math.round(inside * 100)} points.`),
        part("Calmer everywhere else", inside < 0.1 ? 0 : band(other / inside, 0.4, 1.0), `Strongest contrast elsewhere is ${Math.round(other * 100)} points. The focal point should win.`),
    ]);
}

// ---------- proportion ----------
export function scoreRatio(strokes: Stroke[], from: Pt, refAngle: number, refLen: number, ratio: number, tol = 40): Part[] {
    const ds = drawn(strokes).filter((s) => dist(xy(s.pts[0]), from) < tol || dist(xy(s.pts[s.pts.length - 1]), from) < tol);
    if (!ds.length) return [part("Length ratio", 0, "Start a line at the dot."), part("Direction", 0, "")];
    const s = ds[ds.length - 1];
    const a = xy(s.pts[0]);
    const b = xy(s.pts[s.pts.length - 1]);
    const len = dist(a, b);
    const err = Math.abs(len / refLen - ratio) / ratio;
    return [part("Length ratio", band(err, 0.05, 0.4), `Your line is ${(len / refLen).toFixed(2)} times the reference. The target is ${ratio}.`), part("Direction", band(orientDiff(orient(a, b), refAngle), 3, 20), "Keep it parallel to the reference line.")];
}

// ---------- negative space ----------
export function scoreNegative(paper: Paper, hollows: Rect[], solid: Rect[], target = 0.45): Result {
    const inside = mean(hollows.map((r) => boxMean(paper, r, 3)));
    const outside = mean(solid.map((r) => boxMean(paper, r, 3)));
    return combine([
        part("Hollows filled", band(Math.abs(inside - target), 0.08, 0.35), `The gaps average value ${Math.round(inside * 100)}. Target about ${Math.round(target * 100)}.`),
        part("Object kept white", bandUp(outside, 0.7, 0.96), `The object itself averages value ${Math.round(outside * 100)}. Leave it light.`),
    ]);
}

// ---------- gesture ----------
export function scoreGesture(strokes: Stroke[], wantAngle: number, seconds: number, usedSeconds: number): Result {
    const ds = drawn(strokes);
    if (!ds.length) return empty("Draw the long flowing line of the pose first.");
    let best = ds[0];
    for (const s of ds) if (strokeLength(s) > strokeLength(best)) best = s;
    const a = xy(best.pts[0]);
    const b = xy(best.pts[best.pts.length - 1]);
    const ang = orient(a, b);
    const len = dist(a, b);
    const all = pointsOf({ ...best, pts: ds.flatMap((s) => s.pts) });
    const spanY = Math.max(...all.map((p) => p[1])) - Math.min(...all.map((p) => p[1]));
    return combine([
        part("Line of action", band(orientDiff(ang, wantAngle), 8, 40), `Your main line leans ${Math.round(ang)}°. The pose's line of action is ${Math.round(wantAngle)}°.`),
        part("Long first line", bandUp(len, 60, 160), `Your longest line spans ${Math.round(len)} px from end to end.`),
        part("Fills the page", bandUp(spanY, 120, 300), "Draw the whole figure big."),
        part("Kept to time", usedSeconds <= seconds * 1.15 ? 100 : band(usedSeconds / seconds, 1.15, 2.2), `${Math.round(usedSeconds)} s of ${seconds} s.`),
    ], [4, 1, 1, 1]);
}

// ---------- Loomis head ----------
export function scoreLoomis(strokes: Stroke[], cx: number, cy: number, R: number, m: { hairline: number; brow: number; nose: number; chin: number; u: number }): Result {
    const ds = drawn(strokes);
    const horiz = ds.filter((s) => strokeLength(s) > R * 0.6 && orientDiff(orient(xy(s.pts[0]), xy(s.pts[s.pts.length - 1])), 0) < 14);
    const vert = ds.filter((s) => strokeLength(s) > R * 1.2 && orientDiff(orient(xy(s.pts[0]), xy(s.pts[s.pts.length - 1])), 90) < 18);
    const levels: [string, number][] = [["hairline", m.hairline], ["brow", m.brow], ["nose", m.nose], ["chin", m.chin]];
    const errs = levels.map(([, y]) => {
        let best = Infinity;
        for (const s of horiz) best = Math.min(best, Math.abs(mean(pointsOf(s).map((p) => p[1])) - y));
        return best;
    });
    const worst = errs.indexOf(Math.max(...errs));
    const vErr = vert.length ? Math.min(...vert.map((s) => Math.abs(mean(pointsOf(s).map((p) => p[0])) - cx))) : Infinity;
    return combine([
        part("Four cross lines in place", mean(errs.map((e) => band(e, 0.1 * m.u, 0.55 * m.u))), Number.isFinite(errs[worst]) ? `The ${levels[worst][0]} line is ${Math.round(errs[worst])} px from where the Loomis thirds put it.` : "Draw hairline, brow, nose and chin lines across the face."),
        part("Centre line", Number.isFinite(vErr) ? band(vErr, 0.06 * R, 0.4 * R) : 0, Number.isFinite(vErr) ? `${Math.round(vErr)} px from the middle of the ball.` : "Draw a vertical centre line through the ball."),
    ]);
}

// ---------- textures ----------
export function scoreWood(strokes: Stroke[], paper: Paper, r: Rect): Result {
    const s = strokesIn(strokes, r, 90);
    if (s.length < 5) return empty("Draw at least 5 long grain lines along the board.");
    const angs = s.map((x) => lineFit(pointsOf(x)).angle);
    const dev = mean(angs.map((a) => orientDiff(a, 0)));
    const offs = s.map((x) => mean(pointsOf(x).map((p) => p[1]))).sort((a, b) => a - b);
    const gaps = offs.slice(1).map((v, i) => v - offs[i]).filter((g) => g > 1.5);
    const cv = gaps.length > 1 ? stdev(gaps) / mean(gaps) : 0;
    const bends = mean(s.map(wobble));
    const value = boxMean(paper, r);
    return combine([
        part("Lines follow the board", band(dev, 5, 25), `Your lines are ${dev.toFixed(1)}° from the board's length.`),
        part("Uneven spacing, like real wood", cv >= 0.15 && cv <= 0.9 ? 100 : cv < 0.15 ? bandUp(cv, 0, 0.15) : band(cv, 0.9, 1.8), `Spacing varies by ${Math.round(cv * 100)}%. Real grain is never evenly spaced.`),
        part("Gentle, flowing lines", band(bends, 1, 8) , "Grain lines curve softly. No sharp kinks."),
        part("Tone", band(Math.abs(value - 0.94), 0.04, 0.2), `Average value ${Math.round(value * 100)}. Keep the board light, with the grain in darker lines.`),
    ]);
}
export function scoreFur(strokes: Stroke[], centre: Pt, r: Rect): Result {
    const s = strokesIn(strokes, r, 6).filter((x) => strokeLength(x) < 90);
    if (s.length < 25) return empty("Draw at least 25 short fur strokes.");
    const dev = mean(s.map((x) => {
        const f = lineFit(pointsOf(x));
        const mid = f.c;
        return orientDiff(f.angle, orient(centre, mid));
    }));
    const lens = s.map(strokeLength);
    const med = median(lens);
    const lenVar = stdev(lens) / mean(lens);
    return combine([
        part("Strokes follow the fur flow", band(dev, 8, 40), `Your strokes are ${dev.toFixed(1)}° off the flow growing away from the centre mark.`),
        part("Short, quick strokes", med >= 8 && med <= 45 ? 100 : med < 8 ? bandUp(med, 2, 8) : band(med, 45, 90), `Typical stroke ${Math.round(med)} px.`),
        part("Varied lengths", band(Math.abs(lenVar - 0.35), 0.2, 0.5), "Fur has short and long hairs mixed together."),
        part("Enough strokes", bandUp(s.length, 25, 90), `${s.length} strokes.`),
    ], [3, 1, 1, 1]);
}

export { pathLength, resample, ellipseError };
