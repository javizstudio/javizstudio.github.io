// Distances, routes and areas on a sphere, plus time zones and map scale. Points are [longitude, latitude] in degrees.
import { D2R, R2D, type XY } from "./projections";

export type Pt = XY;
/** Mean radius of the Earth (IUGG), in km. */
export const EARTH_RADIUS_KM = 6371.0088;
/** The Earth is a little fat around the middle. WGS 84 numbers. */
export const EQUATORIAL_RADIUS_KM = 6378.137;
export const POLAR_RADIUS_KM = 6356.7523;
export const FLATTENING = 1 / 298.257223563;

export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** Great-circle distance in km (haversine formula). */
export function haversine(a: Pt, b: Pt, radius = EARTH_RADIUS_KM): number {
    const p1 = a[1] * D2R;
    const p2 = b[1] * D2R;
    const dp = p2 - p1;
    const dl = (b[0] - a[0]) * D2R;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distance along a rhumb line (a line of constant compass bearing), in km. */
export function rhumbDistance(a: Pt, b: Pt, radius = EARTH_RADIUS_KM): number {
    const p1 = a[1] * D2R;
    const p2 = b[1] * D2R;
    const dp = p2 - p1;
    let dl = (b[0] - a[0]) * D2R;
    if (Math.abs(dl) > Math.PI) dl -= Math.sign(dl) * 2 * Math.PI;
    const dpsi = Math.log(Math.tan(Math.PI / 4 + p2 / 2) / Math.tan(Math.PI / 4 + p1 / 2));
    const q = Math.abs(dpsi) > 1e-12 ? dp / dpsi : Math.cos(p1);
    return radius * Math.hypot(dp, q * dl);
}

/** The constant compass bearing (degrees from north) of the rhumb line from a to b. */
export function rhumbBearing(a: Pt, b: Pt): number {
    const p1 = a[1] * D2R;
    const p2 = b[1] * D2R;
    let dl = (b[0] - a[0]) * D2R;
    if (Math.abs(dl) > Math.PI) dl -= Math.sign(dl) * 2 * Math.PI;
    const dpsi = Math.log(Math.tan(Math.PI / 4 + p2 / 2) / Math.tan(Math.PI / 4 + p1 / 2));
    return (Math.atan2(dl, dpsi) * R2D + 360) % 360;
}

/** Bearing at the start of the great circle from a to b. */
export function initialBearing(a: Pt, b: Pt): number {
    const p1 = a[1] * D2R;
    const p2 = b[1] * D2R;
    const dl = (b[0] - a[0]) * D2R;
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) * R2D + 360) % 360;
}

export type Vec = [number, number, number];
export const toVec = (p: Pt): Vec => {
    const l = p[0] * D2R;
    const f = p[1] * D2R;
    return [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)];
};
export const fromVec = (v: Vec): Pt => [Math.atan2(v[1], v[0]) * R2D, Math.atan2(v[2], Math.hypot(v[0], v[1])) * R2D];

/** n+1 points along the great circle from a to b. */
export function greatCircle(a: Pt, b: Pt, n = 64): Pt[] {
    const u = toVec(a);
    const v = toVec(b);
    const dot = Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]));
    const w = Math.acos(dot);
    const out: Pt[] = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        if (w < 1e-9) {
            out.push([a[0], a[1]]);
            continue;
        }
        const s1 = Math.sin((1 - t) * w) / Math.sin(w);
        const s2 = Math.sin(t * w) / Math.sin(w);
        out.push(fromVec([s1 * u[0] + s2 * v[0], s1 * u[1] + s2 * v[1], s1 * u[2] + s2 * v[2]]));
    }
    return out;
}

/** n+1 points along the rhumb line from a to b. */
export function rhumbLine(a: Pt, b: Pt, n = 64): Pt[] {
    const p1 = a[1] * D2R;
    const p2 = b[1] * D2R;
    let dl = b[0] - a[0];
    if (Math.abs(dl) > 180) dl -= Math.sign(dl) * 360;
    const psi = (p: number) => Math.log(Math.tan(Math.PI / 4 + p / 2));
    const out: Pt[] = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        const dpsi = psi(p2) - psi(p1);
        // latitude moves evenly in φ, and longitude follows from the constant bearing
        const p = p1 + (p2 - p1) * t;
        const lon = Math.abs(dpsi) > 1e-12 ? a[0] + (dl * (psi(p) - psi(p1))) / dpsi : a[0] + dl * t;
        out.push([lon, p * R2D]);
    }
    return out;
}

/** The point you reach by travelling `km` from `a` on the initial bearing (degrees). */
export function destination(a: Pt, bearingDeg: number, km: number): Pt {
    const d = km / EARTH_RADIUS_KM;
    const t = bearingDeg * D2R;
    const p1 = a[1] * D2R;
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(t));
    const l2 = a[0] * D2R + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return [wrapLon(l2 * R2D), p2 * R2D];
}

// ---------- moving a shape over the globe ----------
function rotZ(v: Vec, a: number): Vec {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}
function rotY(v: Vec, a: number): Vec {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
}
/**
 * Moves points on the sphere as one rigid piece, so that `from` lands on `to`. The shape keeps its true size and shape.
 * First it turns about the polar axis (a change of longitude), then it tips along the meridian (a change of latitude).
 */
export function moveOnSphere(points: Pt[], from: Pt, to: Pt): Pt[] {
    const dLon = (to[0] - from[0]) * D2R;
    const dLat = (to[1] - from[1]) * D2R;
    return points.map((p) => {
        // 1. turn about the polar axis
        let v = rotZ(toVec(p), dLon);
        // 2. bring the target meridian to longitude 0, tip it north by dLat, and turn it back
        v = rotZ(v, -to[0] * D2R);
        v = rotY(v, -dLat);
        v = rotZ(v, to[0] * D2R);
        return fromVec(v);
    });
}

// ---------- areas ----------
/** Area of a closed lon/lat ring on the sphere, in km². (Chamberlain-Duquette; good to about 1 percent for 1:110 000 000 data.) */
export function ringAreaKm2(ring: Pt[], radius = EARTH_RADIUS_KM): number {
    let s = 0;
    for (let i = 0; i < ring.length - 1; i++) {
        let dl = (ring[i + 1][0] - ring[i][0]) * D2R;
        if (dl > Math.PI) dl -= 2 * Math.PI;
        if (dl < -Math.PI) dl += 2 * Math.PI;
        s += dl * (2 + Math.sin(ring[i][1] * D2R) + Math.sin(ring[i + 1][1] * D2R));
    }
    return Math.abs((s * radius * radius) / 2);
}

/** Area of a ring after it is drawn on a map, in km² at the scale of the equator of a map with radius 1 (shoelace formula). */
export function flatAreaKm2(points: XY[], radius = EARTH_RADIUS_KM): number {
    let s = 0;
    for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i];
        const [x2, y2] = points[(i + 1) % points.length];
        s += x1 * y2 - x2 * y1;
    }
    return (Math.abs(s) / 2) * radius * radius;
}

/** Real areas people argue about, in million km². */
export const GREENLAND_MKM2 = 2.166;
export const AFRICA_MKM2 = 30.37;

// ---------- time zones ----------
/** The Sun crosses 15° of longitude every hour (360° in 24 hours). */
export const DEGREES_PER_HOUR = 15;
/** Hours the local mean (Sun) time differs from UTC. East is ahead. */
export const solarOffsetHours = (lon: number) => lon / DEGREES_PER_HOUR;
/** The nominal time zone of a longitude: whole hours from UTC. */
export const nominalZone = (lon: number) => Math.round(wrapLon(lon) / DEGREES_PER_HOUR);

// ---------- scale ----------
/** Real distance in km for a length on paper, given a scale of 1 : denominator. */
export const kmOnGround = (cm: number, denominator: number) => (cm * denominator) / 100000;
/** On a Mercator map the scale grows as 1 / cos(latitude): a km at latitude φ is drawn sec φ times longer than at the equator. */
export const mercatorScaleFactor = (lat: number) => 1 / Math.cos(lat * D2R);
/** Distance of one degree of latitude. */
export const KM_PER_DEGREE_LAT = (EARTH_RADIUS_KM * Math.PI) / 180;
