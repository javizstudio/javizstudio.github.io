// Map maths: the flat map, distances on the real Earth, directions and routes.
import { decodeTopology, shapeAt, type Pt, type Shape } from "./topo";
import { TOPO } from "./topo-data";

// ---------- the flat map (equirectangular: longitude and latitude go straight to x and y) ----------
// Chosen because a kid can read latitude and longitude straight off the grid, and the maths is exact both ways.
export const SCALE = 5; // map units per degree
export const LAT_TOP = 84; // the data stops near 83.6 °N
export const MAP_W = 360 * SCALE;
export const MAP_H = (LAT_TOP + 90) * SCALE;

export const project = (lon: number, lat: number): Pt => [(lon + 180) * SCALE, (LAT_TOP - lat) * SCALE];
export const unproject = (x: number, y: number): Pt => [x / SCALE - 180, LAT_TOP - y / SCALE];

// ---------- the shapes ----------
let cache: Shape[] | null = null;
export function worldShapes(): Shape[] {
    if (!cache) cache = decodeTopology(TOPO);
    return cache;
}
export const shapeByIso = (iso2: string) => worldShapes().find((s) => s.iso2 === iso2) ?? null;
export const shapeById = (id: string) => worldShapes().find((s) => s.id === id && id !== "") ?? null;
export const landAt = (lon: number, lat: number) => shapeAt(worldShapes(), lon, lat);

/** Which continent is this spot on? Russia is cut at the Ural mountains (about 60 °E). Null in the sea. */
export function continentAt(lon: number, lat: number): string | null {
    const s = landAt(lon, lat);
    if (!s) return null;
    if (s.iso2 === "RU") return lon >= 60 ? "AS" : "EU";
    return s.continent;
}

// ---------- SVG paths ----------
const num = (n: number) => String(Math.round(n * 10) / 10);
export function ringPath(ring: Pt[]): string {
    let d = "";
    let last = "";
    for (const [lon, lat] of ring) {
        const [x, y] = project(lon, lat);
        const p = `${num(x)} ${num(y)}`;
        if (p === last) continue;
        d += `${d ? "L" : "M"}${p}`;
        last = p;
    }
    return d + "Z";
}
const paths = new Map<string, string>();
export function shapePath(s: Shape): string {
    const key = s.id + s.name;
    let d = paths.get(key);
    if (d === undefined) {
        d = s.polygons.map((p) => p.map(ringPath).join("")).join("");
        paths.set(key, d);
    }
    return d;
}

// ---------- distances on a ball ----------
export const EARTH_RADIUS_KM = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance (haversine formula). Points are [lon, lat]. */
export function haversine(a: Pt, b: Pt): number {
    const dLat = rad(b[1] - a[1]);
    const dLon = rad(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** n+1 points along the shortest way round the globe, from a to b. */
export function greatCircle(a: Pt, b: Pt, n = 48): Pt[] {
    const vec = ([lon, lat]: Pt) => [Math.cos(rad(lat)) * Math.cos(rad(lon)), Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat))];
    const va = vec(a);
    const vb = vec(b);
    const dot = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
    const w = Math.acos(dot);
    if (w < 1e-9) return [a, b];
    const out: Pt[] = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        const f = Math.sin((1 - t) * w) / Math.sin(w);
        const g = Math.sin(t * w) / Math.sin(w);
        const v = [f * va[0] + g * vb[0], f * va[1] + g * vb[1], f * va[2] + g * vb[2]];
        out.push([deg(Math.atan2(v[1], v[0])), deg(Math.asin(Math.max(-1, Math.min(1, v[2]))))]);
    }
    return out;
}

/** SVG path for a list of points on the flat map. The line is broken where it crosses the edge of the map. */
export function polylinePath(points: Pt[]): string {
    let d = "";
    let prev: Pt | null = null;
    for (const p of points) {
        const [x, y] = project(p[0], p[1]);
        const jump = prev !== null && Math.abs(p[0] - prev[0]) > 180;
        d += `${prev === null || jump ? "M" : "L"}${num(x)} ${num(y)}`;
        prev = p;
    }
    return d;
}

export const routeLength = (stops: Pt[]) => stops.slice(1).reduce((s, p, i) => s + haversine(stops[i], p), 0);

function permutations<T>(items: T[]): T[][] {
    if (items.length <= 1) return [items];
    return items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/** Shortest way to visit all `others` after `start`, without coming home. Tries every order. */
export function shortestRoute(start: Pt, others: Pt[]): { order: number[]; km: number } {
    let best = { order: [] as number[], km: Infinity };
    for (const perm of permutations(others.map((_, i) => i))) {
        const km = routeLength([start, ...perm.map((i) => others[i])]);
        if (km < best.km) best = { order: perm, km };
    }
    return best;
}

// ---------- directions ----------
export type Dir = "north" | "south" | "east" | "west";
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** The compass direction you read on the map from a to b. Null when it is a diagonal (no clear answer). */
export function mapDirection(a: Pt, b: Pt): Dir | null {
    const dx = wrap(b[0] - a[0]);
    const dy = b[1] - a[1];
    if (Math.abs(dx) >= 2 * Math.abs(dy)) return dx > 0 ? "east" : "west";
    if (Math.abs(dy) >= 2 * Math.abs(dx)) return dy > 0 ? "north" : "south";
    return null;
}
export const hemisphereNS = (lat: number) => (lat > 0 ? "northern" : lat < 0 ? "southern" : "on the equator");
export const hemisphereEW = (lon: number) => (lon > 0 ? "eastern" : lon < 0 ? "western" : "on the prime meridian");

export function formatLatLon(lon: number, lat: number): string {
    return `${Math.abs(Math.round(lat))}°${lat >= 0 ? "N" : "S"}  ${Math.abs(Math.round(lon))}°${lon >= 0 ? "E" : "W"}`;
}

// ---------- the camera ----------
export type View = { lon: number; lat: number; k: number };
export const WORLD_VIEW: View = { lon: 0, lat: (LAT_TOP - 90) / 2, k: 1 };
export const MAX_ZOOM = 30;
/** A view that shows all the points with some room around them. */
export function fitView(points: Pt[]): View {
    if (!points.length) return WORLD_VIEW;
    const lons = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    const spanLon = Math.max(...lons) - Math.min(...lons);
    const spanLat = Math.max(...lats) - Math.min(...lats);
    const k = Math.max(1, Math.min(12, Math.min(360 / (spanLon * 1.5 + 14), (LAT_TOP + 90) / (spanLat * 1.5 + 10))));
    if (k < 1.6) return WORLD_VIEW;
    return { lon: (Math.max(...lons) + Math.min(...lons)) / 2, lat: (Math.max(...lats) + Math.min(...lats)) / 2, k };
}
