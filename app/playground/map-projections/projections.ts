// Map projections on a sphere of radius 1. Input is longitude and latitude in DEGREES, output is x (east) and y (north)
// in units of the Earth's radius. Every formula here is the textbook one (Snyder, "Map Projections: A Working Manual").
// Pure TypeScript, no React, so it can be tested with `npx tsx`.

export type XY = [number, number];
/** Centre of the view in degrees. Only the azimuthal maps and the conic map use it. */
export type Ctx = { lon0: number; lat0: number };

export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const DEFAULT_CTX: Ctx = { lon0: 0, lat0: 0 };

export type ProjId = "equirect" | "mercator" | "lcea" | "gallpeters" | "mollweide" | "robinson" | "winkel" | "ortho" | "azeq" | "stereo" | "lcc";

export interface Projection {
    id: ProjId;
    name: string;
    family: string;
    conformal: boolean;
    equalArea: boolean;
    /** One plain sentence about what it keeps true. */
    blurb: string;
    /** What it is used for. */
    uses: string;
    /** The lowest and highest latitude (degrees) the map draws. */
    latMin: number;
    latMax: number;
    /** Azimuthal maps: the angular distance from the centre (radians) where the drawing stops. */
    maxC?: number;
    /** Azimuthal maps: map distance from the centre for an angular distance c. */
    rho?: (c: number) => number;
    /** Uses the centre the reader picks. */
    centred?: boolean;
    fwd: (lon: number, lat: number, ctx: Ctx) => XY | null;
    /** Back from the map to longitude and latitude, where a formula exists. */
    inv?: (x: number, y: number, ctx: Ctx) => XY | null;
}

/** Latitude where Web Mercator stops: atan(sinh(π)) = 85.0511°. The map is then a perfect square. */
export const WEB_MERCATOR_LIMIT = Math.atan(Math.sinh(Math.PI)) * R2D;

const wrapPi = (a: number) => {
    let x = a % (2 * Math.PI);
    if (x > Math.PI) x -= 2 * Math.PI;
    if (x < -Math.PI) x += 2 * Math.PI;
    return x;
};

// ---------- cylindrical ----------
const equirect: Projection = {
    id: "equirect",
    name: "Equirectangular",
    family: "Cylindrical",
    conformal: false,
    equalArea: false,
    blurb: "Longitude and latitude go straight to x and y. Easy to read, but shapes stretch sideways away from the equator.",
    uses: "Simple data maps and grids. Reading latitude and longitude.",
    latMin: -90,
    latMax: 90,
    fwd: (lon, lat) => [lon * D2R, lat * D2R],
    inv: (x, y) => [x * R2D, y * R2D],
};

const mercator: Projection = {
    id: "mercator",
    name: "Mercator",
    family: "Cylindrical",
    conformal: true,
    equalArea: false,
    blurb: "Keeps angles and shapes right on a small scale, so a compass bearing is a straight line. Areas swell towards the poles.",
    uses: "Sea and air navigation. Web maps (as Web Mercator).",
    latMin: -WEB_MERCATOR_LIMIT,
    latMax: WEB_MERCATOR_LIMIT,
    fwd: (lon, lat) => (Math.abs(lat) >= 89.99 ? null : [lon * D2R, Math.log(Math.tan(Math.PI / 4 + (lat * D2R) / 2))]),
    inv: (x, y) => [x * R2D, (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * R2D],
};

/** Cylindrical equal-area with standard parallel φs: x = λ cos φs, y = sin φ / cos φs. */
const cylEqualArea = (id: ProjId, name: string, phiS: number, blurb: string, uses: string): Projection => {
    const c = Math.cos(phiS * D2R);
    return {
        id,
        name,
        family: "Cylindrical",
        conformal: false,
        equalArea: true,
        blurb,
        uses,
        latMin: -90,
        latMax: 90,
        fwd: (lon, lat) => [lon * D2R * c, Math.sin(lat * D2R) / c],
        inv: (x, y) => {
            const s = y * c;
            if (Math.abs(s) > 1 + 1e-12) return null;
            return [(x / c) * R2D, Math.asin(Math.max(-1, Math.min(1, s))) * R2D];
        },
    };
};
const lcea = cylEqualArea("lcea", "Lambert cylindrical equal-area", 0, "Every area is true. Shapes get squashed flat near the poles and stretched sideways near the equator.", "Showing areas fairly. The idea behind many equal-area maps.");
const gallPeters = cylEqualArea("gallpeters", "Gall–Peters", 45, "Same idea as Lambert, tuned so the shapes look least bad around 45°. Every area is true.", "Fair-area world maps. Often used to argue against Mercator.");

// ---------- pseudo-cylindrical and compromise ----------
/** Solves t + sin t = π sin φ for t = 2θ (Newton's method, kept inside [-π, π]). */
export function mollweideTheta(latDeg: number): number {
    const lat = latDeg * D2R;
    if (Math.abs(Math.abs(lat) - Math.PI / 2) < 1e-9) return Math.sign(lat) * (Math.PI / 2);
    const target = Math.PI * Math.sin(lat);
    let t = 2 * lat;
    for (let i = 0; i < 100; i++) {
        const f = t + Math.sin(t) - target;
        const d = 1 + Math.cos(t);
        if (d < 1e-12) break;
        const next = Math.max(-Math.PI, Math.min(Math.PI, t - f / d));
        if (Math.abs(next - t) < 1e-14) {
            t = next;
            break;
        }
        t = next;
    }
    return t / 2;
}

const mollweide: Projection = {
    id: "mollweide",
    name: "Mollweide",
    family: "Pseudo-cylindrical",
    conformal: false,
    equalArea: true,
    blurb: "An oval world map where every area is true. Shapes squash near the edges.",
    uses: "World maps of climate, population and other data per area.",
    latMin: -90,
    latMax: 90,
    fwd: (lon, lat) => {
        const th = mollweideTheta(lat);
        return [((2 * Math.SQRT2) / Math.PI) * lon * D2R * Math.cos(th), Math.SQRT2 * Math.sin(th)];
    },
    inv: (x, y) => {
        const s = y / Math.SQRT2;
        if (Math.abs(s) > 1) return null;
        const th = Math.asin(s);
        const phi = Math.asin(Math.max(-1, Math.min(1, (2 * th + Math.sin(2 * th)) / Math.PI)));
        const c = Math.cos(th);
        if (c < 1e-12) return [0, phi * R2D];
        const lon = (Math.PI * x) / (2 * Math.SQRT2 * c);
        if (Math.abs(lon) > Math.PI + 1e-9) return null;
        return [lon * R2D, phi * R2D];
    },
};

/** Robinson's table (1974): length of the parallel (PLEN) and distance from the equator (PDFE) every 5° of latitude. */
export const ROBINSON_PLEN = [1.0, 0.9986, 0.9954, 0.99, 0.9822, 0.973, 0.96, 0.9427, 0.9216, 0.8962, 0.8679, 0.835, 0.7986, 0.7597, 0.7186, 0.6732, 0.6213, 0.5722, 0.5322];
export const ROBINSON_PDFE = [0.0, 0.062, 0.124, 0.186, 0.248, 0.31, 0.372, 0.434, 0.4958, 0.5571, 0.6176, 0.6769, 0.7346, 0.7903, 0.8435, 0.8936, 0.9394, 0.9761, 1.0];

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}
function interpTable(table: number[], i: number, t: number, odd: boolean): number {
    const n = table.length;
    const at = (k: number) => (k < 0 ? (odd ? -table[-k] : table[-k]) : k >= n ? 2 * table[n - 1] - table[2 * (n - 1) - k] : table[k]);
    return catmull(at(i - 1), at(i), at(i + 1), at(i + 2), t);
}
/** Interpolates the Robinson table at any latitude (degrees, 0 to 90) with a smooth cubic that passes through every table row. */
export function robinsonRow(absLat: number): { plen: number; pdfe: number } {
    const a = Math.min(90, Math.max(0, absLat)) / 5;
    const i = Math.min(17, Math.floor(a));
    const t = a - i;
    return { plen: interpTable(ROBINSON_PLEN, i, t, false), pdfe: interpTable(ROBINSON_PDFE, i, t, true) };
}
const robinson: Projection = {
    id: "robinson",
    name: "Robinson",
    family: "Compromise",
    conformal: false,
    equalArea: false,
    blurb: "Made by eye, not by one formula. It bends everything a little so no part looks too wrong.",
    uses: "General world maps. National Geographic used it from 1988 to 1998.",
    latMin: -90,
    latMax: 90,
    fwd: (lon, lat) => {
        const { plen, pdfe } = robinsonRow(Math.abs(lat));
        return [0.8487 * plen * lon * D2R, 1.3523 * pdfe * Math.sign(lat || 1)];
    },
};

const winkelPhi1 = Math.acos(2 / Math.PI);
const winkel: Projection = {
    id: "winkel",
    name: "Winkel tripel",
    family: "Compromise",
    conformal: false,
    equalArea: false,
    blurb: "The average of the equirectangular map and the Aitoff map. It keeps area, angle and distance errors all small.",
    uses: "National Geographic's world map since 1998.",
    latMin: -90,
    latMax: 90,
    fwd: (lon, lat) => {
        const l = lon * D2R;
        const p = lat * D2R;
        const alpha = Math.acos(Math.cos(p) * Math.cos(l / 2));
        const sinc = alpha < 1e-9 ? 1 : Math.sin(alpha) / alpha;
        const ax = (2 * Math.cos(p) * Math.sin(l / 2)) / sinc;
        const ay = Math.sin(p) / sinc;
        return [(l * Math.cos(winkelPhi1) + ax) / 2, (p + ay) / 2];
    },
};

// ---------- azimuthal ----------
/** Angular distance c from the view centre, and the direction (unit vector on the map) of the bearing from the centre. */
export function polarFromCentre(lon: number, lat: number, ctx: Ctx): { c: number; ux: number; uy: number } {
    const p = lat * D2R;
    const p0 = ctx.lat0 * D2R;
    const dl = (lon - ctx.lon0) * D2R;
    const cosc = Math.max(-1, Math.min(1, Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(dl)));
    const c = Math.acos(cosc);
    const x = Math.cos(p) * Math.sin(dl);
    const y = Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(dl);
    const h = Math.hypot(x, y);
    return h < 1e-12 ? { c, ux: 0, uy: 0 } : { c, ux: x / h, uy: y / h };
}

function azimuthal(id: ProjId, name: string, rho: (c: number) => number, rhoInv: (r: number) => number, maxC: number, extra: Pick<Projection, "conformal" | "equalArea" | "blurb" | "uses">): Projection {
    return {
        id,
        name,
        family: "Azimuthal",
        ...extra,
        latMin: -90,
        latMax: 90,
        maxC,
        rho,
        centred: true,
        fwd: (lon, lat, ctx) => {
            const { c, ux, uy } = polarFromCentre(lon, lat, ctx);
            if (c > maxC + 1e-9) return null;
            const r = rho(c);
            return [r * ux, r * uy];
        },
        inv: (x, y, ctx) => {
            const r = Math.hypot(x, y);
            const p0 = ctx.lat0 * D2R;
            if (r < 1e-12) return [ctx.lon0, ctx.lat0];
            const c = rhoInv(r);
            if (!Number.isFinite(c) || c > maxC + 1e-9) return null;
            const phi = Math.asin(Math.max(-1, Math.min(1, Math.cos(c) * Math.sin(p0) + (y * Math.sin(c) * Math.cos(p0)) / r)));
            const lon = ctx.lon0 * D2R + Math.atan2(x * Math.sin(c), r * Math.cos(p0) * Math.cos(c) - y * Math.sin(p0) * Math.sin(c));
            return [wrapPi(lon) * R2D, phi * R2D];
        },
    };
}

const ortho = azimuthal("ortho", "Orthographic (globe view)", (c) => Math.sin(c), (r) => (r <= 1 ? Math.asin(r) : NaN), Math.PI / 2, {
    conformal: false,
    equalArea: false,
    blurb: "A view of the Earth from far away in space. Only one side shows. Shapes squash near the rim.",
    uses: "Pictures of the globe. Showing how the Earth really looks.",
});
const azeq = azimuthal("azeq", "Azimuthal equidistant", (c) => c, (r) => r, Math.PI, {
    conformal: false,
    equalArea: false,
    blurb: "Straight lines from the centre show true distance and true direction. The whole world fits in one disc.",
    uses: "Polar maps, radio and flight range maps centred on one place. The UN emblem uses a polar one.",
});
const stereo = azimuthal("stereo", "Stereographic", (c) => 2 * Math.tan(c / 2), (r) => 2 * Math.atan(r / 2), (120 * Math.PI) / 180, {
    conformal: true,
    equalArea: false,
    blurb: "Keeps angles and turns every small circle into a circle. Areas grow fast away from the centre, so it only shows part of the world.",
    uses: "Maps of the poles. Geology and crystal drawings.",
});

// ---------- conic ----------
const LCC_P1 = 30 * D2R;
const LCC_P2 = 60 * D2R;
const LCC_Y0 = 45 * D2R;
const tq = (p: number) => Math.tan(Math.PI / 4 + p / 2);
export const LCC_N = Math.log(Math.cos(LCC_P1) / Math.cos(LCC_P2)) / Math.log(tq(LCC_P2) / tq(LCC_P1));
const LCC_F = (Math.cos(LCC_P1) * Math.pow(tq(LCC_P1), LCC_N)) / LCC_N;
const lccRho = (p: number) => LCC_F / Math.pow(tq(p), LCC_N);
const LCC_RHO0 = lccRho(LCC_Y0);
const lcc: Projection = {
    id: "lcc",
    name: "Lambert conformal conic",
    family: "Conic",
    conformal: true,
    equalArea: false,
    blurb: "Wraps a cone round the Earth along two parallels (30° N and 60° N here). Angles are right, and the middle band is almost true to scale.",
    uses: "Aviation charts, weather maps and maps of countries that are wider than they are tall.",
    latMin: -40,
    latMax: 89,
    fwd: (lon, lat, ctx) => {
        if (lat < -60 || lat > 89.99) return null;
        const th = LCC_N * wrapPi((lon - ctx.lon0) * D2R);
        const r = lccRho(lat * D2R);
        return [r * Math.sin(th), LCC_RHO0 - r * Math.cos(th)];
    },
    inv: (x, y, ctx) => {
        const dy = LCC_RHO0 - y;
        const r = Math.hypot(x, dy);
        if (r < 1e-12) return null;
        const th = Math.atan2(x, dy);
        const phi = 2 * Math.atan(Math.pow(LCC_F / r, 1 / LCC_N)) - Math.PI / 2;
        return [wrapPi(ctx.lon0 * D2R + th / LCC_N) * R2D, phi * R2D];
    },
};

export const PROJECTIONS: Projection[] = [equirect, mercator, lcea, gallPeters, mollweide, robinson, winkel, ortho, azeq, stereo, lcc];
export const PROJ: Record<ProjId, Projection> = Object.fromEntries(PROJECTIONS.map((p) => [p.id, p])) as Record<ProjId, Projection>;
