// Reads the map data (TopoJSON, see topo-data.ts) and turns it into plain shapes in longitude/latitude.
// TopoJSON in one paragraph: every border line ("arc") is stored once and shared by both neighbours.
// A point is stored as the step from the point before it (delta encoding) in whole numbers (quantised).
// To get degrees: add up the steps, multiply by `scale`, add `translate`.
// A country ring lists arc numbers. A number n >= 0 means "use arc n". A number below 0 means "use arc ~n backwards".

export type Pt = [number, number]; // [longitude, latitude] in degrees
export type RawShape = [id: string, name: string, iso2: string, iso3: string, continent: string, polygons: number[][][]];
export type RawTopology = { scale: Pt; translate: Pt; arcs: number[][][]; shapes: RawShape[] };

export type Shape = {
    id: string; // numeric ISO 3166-1 code as text, or "" when the country has none
    name: string; // Natural Earth name
    iso2: string;
    iso3: string;
    continent: string; // AF AN AS EU NA OC SA
    polygons: Pt[][][]; // polygon -> ring -> point. Ring 0 is the outside, other rings are holes.
    bbox: [number, number, number, number]; // minLon minLat maxLon maxLat
    center: Pt; // a good spot for a label (middle of the biggest piece)
    tiny: boolean;
};

/** Delta decoding: add up the steps, then scale and shift. */
export function decodeArcs(raw: RawTopology): Pt[][] {
    const [sx, sy] = raw.scale;
    const [tx, ty] = raw.translate;
    return raw.arcs.map((arc) => {
        let x = 0;
        let y = 0;
        return arc.map(([dx, dy]): Pt => {
            x += dx;
            y += dy;
            return [x * sx + tx, y * sy + ty];
        });
    });
}

/** Joins arcs into one ring. A negative index means the arc is walked backwards. */
export function ringFromArcs(arcs: Pt[][], indexes: number[]): Pt[] {
    const ring: Pt[] = [];
    for (const i of indexes) {
        const a = i >= 0 ? arcs[i] : arcs[~i].slice().reverse();
        // the first point of an arc is the last point of the one before it
        for (let k = ring.length ? 1 : 0; k < a.length; k++) ring.push(a[k]);
    }
    return ring;
}

export const isClosed = (ring: Pt[]) => ring.length >= 4 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];

export function ringArea(ring: Pt[]): number {
    let s = 0;
    for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    return s / 2;
}

function ringCentroid(ring: Pt[]): Pt {
    const a = ringArea(ring);
    if (Math.abs(a) < 1e-12) return ring[0];
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < ring.length - 1; i++) {
        const f = ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
        cx += (ring[i][0] + ring[i + 1][0]) * f;
        cy += (ring[i][1] + ring[i + 1][1]) * f;
    }
    return [cx / (6 * a), cy / (6 * a)];
}

/** Makes longitudes continuous: a step from 179° to -179° becomes 179° to 181°. */
function unwrap(ring: Pt[]): Pt[] {
    const out: Pt[] = [ring[0]];
    let shift = 0;
    for (let i = 1; i < ring.length; i++) {
        const d = ring[i][0] - ring[i - 1][0];
        if (d > 180) shift -= 360;
        else if (d < -180) shift += 360;
        out.push([ring[i][0] + shift, ring[i][1]]);
    }
    return out;
}

/** Keeps the part of a closed ring where `inside` is true (Sutherland-Hodgman, one edge). */
function clipRing(ring: Pt[], inside: (p: Pt) => boolean, cut: (a: Pt, b: Pt) => Pt): Pt[] {
    const pts = ring.slice(0, -1);
    const out: Pt[] = [];
    for (let i = 0; i < pts.length; i++) {
        const cur = pts[i];
        const prev = pts[(i + pts.length - 1) % pts.length];
        if (inside(cur)) {
            if (!inside(prev)) out.push(cut(prev, cur));
            out.push(cur);
        } else if (inside(prev)) out.push(cut(prev, cur));
    }
    if (out.length < 3) return [];
    out.push(out[0]);
    return out;
}
const cutAtX = (x: number) => (a: Pt, b: Pt): Pt => [x, a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1])];

/**
 * The source data lets a few countries (Russia, Fiji) run over the 180° line, so a ring can jump from 179° to -179°.
 * Such a ring is cut in two at the edge of the map, so each piece stays between -180° and 180°.
 */
export function splitAtAntimeridian(ring: Pt[]): Pt[][] {
    const u = unwrap(ring);
    if (u[u.length - 1][0] !== u[0][0]) return [ring]; // goes right round a pole (Antarctica): leave it
    const xs = u.map((p) => p[0]);
    const min = Math.min(...xs);
    const max = Math.max(...xs);
    if (min >= -180 && max <= 180) return [u];
    const parts: Pt[][] = [];
    if (max > 180) {
        parts.push(clipRing(u, (p) => p[0] <= 180, cutAtX(180)));
        parts.push(clipRing(u, (p) => p[0] >= 180, cutAtX(180)).map((p): Pt => [p[0] - 360, p[1]]));
    } else {
        parts.push(clipRing(u, (p) => p[0] >= -180, cutAtX(-180)));
        parts.push(clipRing(u, (p) => p[0] <= -180, cutAtX(-180)).map((p): Pt => [p[0] + 360, p[1]]));
    }
    return parts.filter((p) => p.length >= 4);
}

export function decodeTopology(raw: RawTopology): Shape[] {
    const arcs = decodeArcs(raw);
    return raw.shapes.map(([id, name, iso2, iso3, continent, polys]) => {
        const polygons = polys.flatMap((rings) => {
            const decoded = rings.map((r) => ringFromArcs(arcs, r));
            return splitAtAntimeridian(decoded[0]).map((outer) => [outer, ...decoded.slice(1)]);
        });
        let minX = 1e9;
        let minY = 1e9;
        let maxX = -1e9;
        let maxY = -1e9;
        let best = polygons[0][0];
        for (const p of polygons) {
            for (const [x, y] of p[0]) {
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);
            }
            if (Math.abs(ringArea(p[0])) > Math.abs(ringArea(best))) best = p[0];
        }
        // "tiny" means the biggest piece fits in a box smaller than 8 square degrees: it needs a tap helper
        let bx0 = 1e9;
        let bx1 = -1e9;
        let by0 = 1e9;
        let by1 = -1e9;
        for (const [x, y] of best) {
            bx0 = Math.min(bx0, x);
            bx1 = Math.max(bx1, x);
            by0 = Math.min(by0, y);
            by1 = Math.max(by1, y);
        }
        const tiny = (bx1 - bx0) * (by1 - by0) < 8;
        return { id, name, iso2, iso3, continent, polygons, bbox: [minX, minY, maxX, maxY], center: ringCentroid(best), tiny };
    });
}

/** Even-odd test. Works for any ring, open or closed. */
export function pointInRing(lon: number, lat: number, ring: Pt[]): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

export function pointInShape(lon: number, lat: number, s: Shape): boolean {
    const [a, b, c, d] = s.bbox;
    if (lon < a || lon > c || lat < b || lat > d) return false;
    return s.polygons.some((p) => pointInRing(lon, lat, p[0]) && !p.slice(1).some((h) => pointInRing(lon, lat, h)));
}

export function shapeAt(shapes: Shape[], lon: number, lat: number): Shape | null {
    return shapes.find((s) => pointInShape(lon, lat, s)) ?? null;
}
