// Tissot's indicatrix: a tiny circle on the globe turns into an ellipse on the map. The ellipse shows the distortion.
// Everything here is computed numerically from the projection formulas, so it works for any projection.
import { destination, type Pt } from "./geodesy";
import { D2R, R2D, type Ctx, type Projection, type XY } from "./projections";

export type Distortion = {
    /** Map area divided by true area, for a map of a sphere of radius 1. 1 = no change. */
    area: number;
    /** Longest and shortest stretch of the little circle. */
    major: number;
    minor: number;
    /** Biggest angle error in degrees. 0 means the map is conformal here. */
    angle: number;
    /** Stretch along a meridian (north-south) and along a parallel (east-west). */
    meridianScale: number;
    parallelScale: number;
};

/** Distortion at one place, from central differences of the map formula. Null at places the map cannot draw. */
export function distortionAt(proj: Projection, lon: number, lat: number, ctx: Ctx, step = 0.05): Distortion | null {
    const lo = Math.max(lat - step, -89.9);
    const hi = Math.min(lat + step, 89.9);
    const n = proj.fwd(lon, hi, ctx);
    const s = proj.fwd(lon, lo, ctx);
    const e = proj.fwd(lon + step, lat, ctx);
    const w = proj.fwd(lon - step, lat, ctx);
    if (!n || !s || !e || !w) return null;
    const dphi = (hi - lo) * D2R;
    const dlam = 2 * step * D2R;
    const cosPhi = Math.cos(lat * D2R);
    // columns: change per radian of latitude, and change per radian of travel along the parallel
    const a = (n[0] - s[0]) / dphi;
    const b = (n[1] - s[1]) / dphi;
    const c = (e[0] - w[0]) / dlam / cosPhi;
    const d = (e[1] - w[1]) / dlam / cosPhi;
    const det = a * d - b * c;
    const p = a * a + b * b + c * c + d * d;
    const q = Math.abs(det);
    const major = (Math.sqrt(p + 2 * q) + Math.sqrt(Math.max(0, p - 2 * q))) / 2;
    const minor = (Math.sqrt(p + 2 * q) - Math.sqrt(Math.max(0, p - 2 * q))) / 2;
    const angle = major + minor < 1e-12 ? 0 : 2 * Math.asin(Math.min(1, (major - minor) / (major + minor))) * R2D;
    return { area: q, major, minor, angle, meridianScale: Math.hypot(a, b), parallelScale: Math.hypot(c, d) };
}

/** Points of a small circle of angular radius `radiusDeg` on the globe, drawn on the map. Null if any part cannot be drawn. */
export function tissotCircle(proj: Projection, lon: number, lat: number, radiusDeg: number, ctx: Ctx, n = 36): XY[] | null {
    const km = radiusDeg * D2R * 6371.0088;
    const out: XY[] = [];
    for (let i = 0; i < n; i++) {
        const p: Pt = destination([lon, lat], (360 * i) / n, km);
        const q = proj.fwd(p[0], p[1], ctx);
        if (!q) return null;
        out.push(q);
    }
    return out;
}

/** The grid of places where circles are drawn. */
export const TISSOT_GRID: Pt[] = (() => {
    const out: Pt[] = [];
    for (const lat of [-60, -30, 0, 30, 60]) for (let lon = -160; lon <= 160; lon += 40) out.push([lon, lat]);
    return out;
})();

/** Average distortion over a latitude band, area-weighted by cos(latitude). Handy for ranking maps. */
export function meanDistortion(proj: Projection, ctx: Ctx, latLimit = 80): { meanArea: number; meanAngle: number } {
    let wsum = 0;
    let a = 0;
    let g = 0;
    for (let lat = -latLimit; lat <= latLimit; lat += 5) {
        for (let lon = -170; lon <= 170; lon += 10) {
            const d = distortionAt(proj, lon, lat, ctx);
            if (!d) continue;
            const w = Math.cos(lat * D2R);
            wsum += w;
            a += w * Math.abs(Math.log(d.area));
            g += w * d.angle;
        }
    }
    return { meanArea: Math.exp(a / wsum), meanAngle: g / wsum };
}
