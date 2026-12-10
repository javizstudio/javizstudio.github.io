// Sun, shade, air and insulation for House Architect. SIMPLIFIED for learning, not for real design.
import { rad } from "./geometry";

export const TILT = 23.44; // the tilt of the Earth's axis, in degrees

/** The sun's height above the horizon at noon: 90° − |latitude − declination|. Latitude and declination are positive in the north. */
export const noonAltitude = (latDeg: number, declDeg: number) => 90 - Math.abs(latDeg - declDeg);

/** How far below the edge of an overhang the shadow of its tip falls: depth × tan(sun height) */
export const shadowDrop = (depthM: number, altDeg: number) => depthM * Math.tan(rad(altDeg));

/** Declination on the summer solstice for this hemisphere */
export const summerDecl = (lat: number) => (lat >= 0 ? TILT : -TILT);

export type OverhangSpec = {
    lat: number;
    /** gap between the underside of the overhang and the top of the window (m) */
    topGap: number;
    /** window height (m) */
    winH: number;
    /** how much of the top of the window may still be in shade at winter noon (m) */
    winterShade: number;
};

export function overhangAltitudes(s: OverhangSpec) {
    const d = summerDecl(s.lat);
    return { summer: noonAltitude(s.lat, d), winter: noonAltitude(s.lat, -d) };
}

/** The shortest overhang that shades the whole window at summer noon, and the longest that still lets winter sun in */
export function overhangRange(s: OverhangSpec) {
    const a = overhangAltitudes(s);
    return { min: (s.topGap + s.winH) / Math.tan(rad(a.summer)), max: (s.topGap + s.winterShade) / Math.tan(rad(a.winter)) };
}

export function overhangNotes(s: OverhangSpec, depth: number): string[] {
    const a = overhangAltitudes(s);
    const out: string[] = [];
    const summerDrop = shadowDrop(depth, a.summer);
    const winterDrop = shadowDrop(depth, a.winter);
    if (summerDrop < s.topGap + s.winH) out.push(`In summer the shadow drops ${summerDrop.toFixed(2)} m. The window needs ${(s.topGap + s.winH).toFixed(2)} m. The sun still hits the glass.`);
    if (winterDrop > s.topGap + s.winterShade) out.push(`In winter the shadow drops ${winterDrop.toFixed(2)} m. That blocks the low winter sun you want.`);
    return out;
}

export const overhangOk = (s: OverhangSpec, depth: number) => overhangNotes(s, depth).length === 0;

/** The equator-facing side of a house gets the most winter sun */
export const solarSide = (lat: number): "N" | "S" => (lat >= 0 ? "S" : "N");

// ---------- walls and heat ----------
export type Layer = { name: string; mm: number; lambda: number };
export const R_SURFACES = 0.13 + 0.04; // inside + outside air film, m²K/W

/** U-value in W/m²K: one divided by the total resistance (thickness / conductivity of each layer, plus the air films) */
export const uValue = (layers: Layer[]) => 1 / (R_SURFACES + layers.reduce((sum, l) => sum + l.mm / 1000 / l.lambda, 0));

/** Insulation thickness (mm) that gives exactly the wanted U-value */
export function insulationNeededMm(targetU: number, fixed: Layer[], lambda: number) {
    const rFixed = R_SURFACES + fixed.reduce((sum, l) => sum + l.mm / 1000 / l.lambda, 0);
    return (1 / targetU - rFixed) * lambda * 1000;
}

// ---------- cross ventilation ----------
export type Side = "N" | "E" | "S" | "W";
export const OPPOSITE: Record<Side, Side> = { N: "S", S: "N", E: "W", W: "E" };

/** Good cross breeze: a window open on the side the wind comes from, one open on the opposite side, and no more than the limit open */
export const ventOk = (open: Side[], windFrom: Side, maxOpen: number) => open.includes(windFrom) && open.includes(OPPOSITE[windFrom]) && open.length <= maxOpen;
