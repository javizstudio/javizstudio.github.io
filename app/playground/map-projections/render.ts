// Turns the world map data into SVG path text for any projection. Pure functions, no React.
// Data: Natural Earth 1:110m countries (public domain), already in this repo for World Explorer.
import { pointInRing, type Shape } from "../world-explorer/topo";
import { worldShapes } from "../world-explorer/geo";
import { fromVec, toVec, type Pt } from "./geodesy";
import { DEFAULT_CTX, PROJ, polarFromCentre, type Ctx, type ProjId, type Projection, type XY } from "./projections";
import { TISSOT_GRID, tissotCircle } from "./tissot";

/** Pixels per unit of the map (the Earth's radius is 1 unit). */
export const SCALE = 100;

export type Ring = { iso: string; pts: Pt[] };

let ringCache: Ring[] | null = null;
/** Outer rings of every country. Antarctica's ring is closed along the South Pole, so it fills correctly. */
export function landRings(shapes: Shape[] = worldShapes()): Ring[] {
    const out: Ring[] = [];
    for (const s of shapes) {
        for (const poly of s.polygons) {
            let pts = poly[0];
            if (s.iso2 === "AQ" && pts.length > 100 && pts[0][0] <= -179.99 && pts[pts.length - 2][0] >= 179.99) {
                pts = [...pts.slice(0, -1), [180, -90], [-180, -90], pts[0]];
            }
            out.push({ iso: s.iso2, pts });
        }
    }
    return out;
}
function cachedRings(): Ring[] {
    if (!ringCache) ringCache = landRings();
    return ringCache;
}

/** Adds points so that no step is longer than `step` degrees in longitude or latitude. */
export function densifyLinear(pts: Pt[], step: number): Pt[] {
    const out: Pt[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / step));
        for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    out.push(pts[pts.length - 1]);
    return out;
}

function slerp(a: Pt, b: Pt, t: number): Pt {
    const u = toVec(a);
    const v = toVec(b);
    const w = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
    if (w < 1e-9) return a;
    const s1 = Math.sin((1 - t) * w) / Math.sin(w);
    const s2 = Math.sin(t * w) / Math.sin(w);
    return fromVec([s1 * u[0] + s2 * v[0], s1 * u[1] + s2 * v[1], s1 * u[2] + s2 * v[2]]);
}
/** Adds points along great circles so that no step is longer than `stepDeg` degrees on the globe. */
export function densifyGreat(pts: Pt[], stepDeg: number): Pt[] {
    const out: Pt[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const u = toVec(a);
        const v = toVec(b);
        const w = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) * (180 / Math.PI);
        const n = Math.max(1, Math.ceil(w / stepDeg));
        for (let k = 0; k < n; k++) out.push(k === 0 ? a : slerp(a, b, k / n));
    }
    out.push(pts[pts.length - 1]);
    return out;
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString();
const toScreen = (p: XY): XY => [p[0] * SCALE, -p[1] * SCALE];
const pathOf = (pts: XY[], close: boolean) => (pts.length ? `M${pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join("L")}${close ? "Z" : ""}` : "");
function polylinePath(pts: (XY | null)[]): string {
    let d = "";
    let run: XY[] = [];
    const flush = () => {
        if (run.length > 1) d += pathOf(run, false);
        run = [];
    };
    for (const p of pts) {
        if (p) run.push(p);
        else flush();
    }
    flush();
    return d;
}

export type MapGeometry = {
    viewBox: string;
    /** the same box as numbers: x, y, width, height */
    box: [number, number, number, number];
    /** radius of the disc for azimuthal maps, in SVG units (0 for other maps) */
    rim: number;
    width: number;
    height: number;
    land: string;
    graticule: string;
    outline: string;
    tissot: string[];
    /** longitude and latitude to a point in the SVG, or null when the place is not drawn (for example the far side of the globe) */
    project: (lon: number, lat: number) => XY | null;
    /** a point in the SVG back to longitude and latitude, when the map has a formula for that */
    unproject: (x: number, y: number) => Pt | null;
};

export type MapOptions = { tissot?: boolean; graticule?: boolean; land?: boolean };

function outlineRing(proj: Projection, ctx: Ctx): XY[] {
    if (proj.maxC !== undefined && proj.rho) {
        const r = proj.rho(proj.maxC);
        const out: XY[] = [];
        for (let i = 0; i < 120; i++) out.push([r * Math.cos((i / 120) * 2 * Math.PI), r * Math.sin((i / 120) * 2 * Math.PI)]);
        return out;
    }
    const lo = proj.latMin;
    const hi = proj.latMax;
    const edge: Pt[] = [];
    for (let lon = -180; lon <= 180; lon += 3) edge.push([lon, lo]);
    for (let lat = lo; lat <= hi; lat += 3) edge.push([180, lat]);
    for (let lon = 180; lon >= -180; lon -= 3) edge.push([lon, hi]);
    for (let lat = hi; lat >= lo; lat -= 3) edge.push([-180, lat]);
    return edge.map((p) => proj.fwd(p[0], Math.max(lo, Math.min(hi, p[1])), ctx)).filter((p): p is XY => p !== null);
}

/** Draws one ring of an azimuthal map. The far side is squeezed onto the rim of the disc, so the shapes stay closed. */
function azimuthalRing(proj: Projection, ctx: Ctx, ring: Pt[]): { pts: XY[]; encloses: boolean } | null {
    const maxC = proj.maxC as number;
    const rho = proj.rho as (c: number) => number;
    const info = ring.map((p) => polarFromCentre(p[0], p[1], ctx));
    const hidden = info.map((i) => i.c > maxC);
    const start = hidden.findIndex((h) => !h);
    if (start < 0) return null;
    const anyHidden = hidden.some(Boolean);
    // walk the ring starting at a visible point
    const idx: number[] = [];
    for (let k = 0; k < ring.length - 1; k++) idx.push((start + k) % (ring.length - 1));
    idx.push(start);
    const out: XY[] = [];
    let lastRim: number | null = null;
    const rimAt = (theta: number): XY => [rho(maxC) * Math.cos(theta), rho(maxC) * Math.sin(theta)];
    const pushRim = (theta: number) => {
        if (lastRim !== null) {
            let d = theta - lastRim;
            while (d > Math.PI) d -= 2 * Math.PI;
            while (d < -Math.PI) d += 2 * Math.PI;
            const n = Math.floor(Math.abs(d) / 0.08);
            for (let k = 1; k <= n; k++) out.push(rimAt(lastRim + (d * k) / (n + 1)));
        }
        out.push(rimAt(theta));
        lastRim = theta;
    };
    const pushVis = (p: XY) => {
        out.push(p);
        lastRim = null;
    };
    const visXY = (p: Pt): XY => {
        const i = polarFromCentre(p[0], p[1], ctx);
        const r = rho(Math.min(i.c, maxC));
        return [r * i.ux, r * i.uy];
    };
    for (let k = 0; k < idx.length; k++) {
        const i = idx[k];
        const p = ring[i];
        if (info[i].c > Math.PI - 1e-6) continue; // the point opposite the centre has no direction
        if (k > 0) {
            const pi = idx[k - 1];
            if (hidden[pi] !== hidden[i]) {
                // where the edge crosses the rim
                let lo = 0;
                let hi = 1;
                const aVisible = !hidden[pi];
                for (let it = 0; it < 24; it++) {
                    const mid = (lo + hi) / 2;
                    const m = slerp(ring[pi], p, mid);
                    const midHidden = polarFromCentre(m[0], m[1], ctx).c > maxC;
                    if (midHidden === aVisible) hi = mid;
                    else lo = mid;
                }
                const x = slerp(ring[pi], p, aVisible ? lo : hi);
                const xi = polarFromCentre(x[0], x[1], ctx);
                pushRim(Math.atan2(xi.uy, xi.ux));
            }
        }
        if (hidden[i]) pushRim(Math.atan2(info[i].uy, info[i].ux));
        else pushVis(visXY(p));
    }
    // does the outline circle the centre? (Antarctica around a north-polar map.) Then the land is outside the loop.
    let encloses = false;
    if (!anyHidden) {
        let wind = 0;
        for (let k = 0; k < out.length - 1; k++) {
            let d = Math.atan2(out[k + 1][1], out[k + 1][0]) - Math.atan2(out[k][1], out[k][0]);
            while (d > Math.PI) d -= 2 * Math.PI;
            while (d < -Math.PI) d += 2 * Math.PI;
            wind += d;
        }
        encloses = Math.abs(wind) > Math.PI && !pointInRing(ctx.lon0, ctx.lat0, ring);
    }
    return { pts: out, encloses };
}

export function buildMap(id: ProjId, ctxIn: Ctx = DEFAULT_CTX, opts: MapOptions = {}): MapGeometry {
    const proj = PROJ[id];
    const ctx = proj.centred ? ctxIn : DEFAULT_CTX;
    const az = proj.maxC !== undefined;
    const clampLat = (lat: number) => Math.max(proj.latMin, Math.min(proj.latMax, lat));

    // outline and viewBox
    const outlineXY = outlineRing(proj, ctx).map(toScreen);
    const xs = outlineXY.map((p) => p[0]);
    const ys = outlineXY.map((p) => p[1]);
    const pad = 6;
    const x0 = Math.min(...xs) - pad;
    const y0 = Math.min(...ys) - pad;
    const width = Math.max(...xs) - Math.min(...xs) + 2 * pad;
    const height = Math.max(...ys) - Math.min(...ys) + 2 * pad;

    // land
    let land = "";
    if (opts.land !== false) {
        const parts: string[] = [];
        let rimCircle = false;
        for (const { pts } of cachedRings()) {
            if (az) {
                const r = azimuthalRing(proj, ctx, densifyGreat(pts, 2));
                if (!r) continue;
                if (r.encloses) rimCircle = true;
                parts.push(pathOf(r.pts.map(toScreen), true));
            } else {
                if (Math.max(...pts.map((p) => p[1])) < proj.latMin) continue;
                const xy: XY[] = [];
                for (const p of densifyLinear(pts, 3)) {
                    const q = proj.fwd(p[0], clampLat(p[1]), ctx);
                    if (q) xy.push(toScreen(q));
                }
                if (xy.length > 2) parts.push(pathOf(xy, true));
            }
        }
        if (rimCircle) parts.unshift(pathOf(outlineXY, true));
        land = parts.join("");
    }

    // graticule every 30 degrees
    let graticule = "";
    if (opts.graticule !== false) {
        const lines: (XY | null)[][] = [];
        for (let lon = -180; lon <= 180; lon += 30) {
            const line: (XY | null)[] = [];
            for (let lat = Math.ceil(proj.latMin); lat <= proj.latMax; lat += 2) {
                const q = proj.fwd(lon, lat, ctx);
                line.push(q ? toScreen(q) : null);
            }
            lines.push(line);
        }
        for (let lat = -60; lat <= 60; lat += 30) {
            if (lat < proj.latMin || lat > proj.latMax) continue;
            const line: (XY | null)[] = [];
            for (let lon = -180; lon <= 180; lon += 2) {
                const q = proj.fwd(lon, lat, ctx);
                line.push(q ? toScreen(q) : null);
            }
            lines.push(line);
        }
        graticule = lines.map(polylinePath).join("");
    }

    const tissot: string[] = [];
    if (opts.tissot) {
        for (const [lon, lat] of TISSOT_GRID) {
            const c = tissotCircle(proj, lon, lat, 4, ctx);
            if (c) tissot.push(pathOf(c.map(toScreen), true));
        }
    }

    const project = (lon: number, lat: number): XY | null => {
        const q = proj.fwd(lon, clampLat(lat), ctx);
        return q ? toScreen(q) : null;
    };
    const unproject = (x: number, y: number): Pt | null => (proj.inv ? proj.inv(x / SCALE, -y / SCALE, ctx) : null);
    const rim = proj.maxC !== undefined && proj.rho ? proj.rho(proj.maxC) * SCALE : 0;
    return { viewBox: `${f1(x0)} ${f1(y0)} ${f1(width)} ${f1(height)}`, box: [x0, y0, width, height], rim, width, height, land, graticule, outline: pathOf(outlineXY, true), tissot, project, unproject };
}

/** A line (such as a route) as SVG path text. It breaks where the line leaves the map or jumps across it. */
export function routePath(g: MapGeometry, pts: Pt[]): string {
    const run: XY[][] = [[]];
    let last: XY | null = null;
    for (const [lon, lat] of pts) {
        const p = g.project(lon, lat);
        if (!p || (last && Math.hypot(p[0] - last[0], p[1] - last[1]) > g.width * 0.3)) {
            if (run[run.length - 1].length) run.push([]);
        }
        if (p) run[run.length - 1].push(p);
        last = p;
    }
    return run.filter((r) => r.length > 1).map((r) => pathOf(r, false)).join("");
}
