// The maths of the three slider experiments. Plain functions, no React, so the tests can check them by hand.

// ---------- telescope ----------
/** Angular magnification of a two-lens telescope: focal length of the objective / focal length of the eyepiece (both in mm) */
export const magnification = (objectiveMm: number, eyepieceMm: number): number => objectiveMm / eyepieceMm;
export const OBJECTIVES = [500, 700, 900, 1000, 1200] as const;
export const EYEPIECES = [10, 12.5, 20, 25, 40] as const;
export const TELESCOPE_GOAL = 50;
export const telescopeSolved = (objectiveMm: number, eyepieceMm: number): boolean => Math.abs(magnification(objectiveMm, eyepieceMm) - TELESCOPE_GOAL) < 0.5;
/** How many times more light an opening of this width (mm) catches than the dark-adapted human pupil (about 7 mm) */
export const PUPIL_MM = 7;
export const lightGathering = (apertureMm: number, otherMm: number = PUPIL_MM): number => (apertureMm / otherMm) ** 2;

// ---------- GPS ----------
export const LIGHT_SPEED_KM_S = 299792.458;
export type Pt = { x: number; y: number };
/** Three satellites on a flat map and the point where the receiver really is (hidden from the player) */
export const GPS_SATS: Pt[] = [
    { x: 0, y: 0 },
    { x: 3, y: 10 },
    { x: -5, y: 4 },
];
export const GPS_TRUTH: Pt = { x: 3, y: 4 };
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
/** What each satellite's signal delay says: the distance to the receiver */
export const gpsRanges = (truth: Pt = GPS_TRUTH, sats: Pt[] = GPS_SATS): number[] => sats.map((s) => dist(s, truth));
/** How far the receiver at p is from each circle (positive: outside the circle) */
export const gpsMisses = (p: Pt, sats: Pt[] = GPS_SATS, ranges: number[] = gpsRanges()): number[] => sats.map((s, i) => dist(s, p) - ranges[i]);
export const GPS_TOLERANCE = 0.35;
export const gpsSolved = (p: Pt): boolean => gpsMisses(p).every((m) => Math.abs(m) <= GPS_TOLERANCE);
/** Distance in km for a signal delay in seconds */
export const rangeFromDelay = (seconds: number): number => seconds * LIGHT_SPEED_KM_S;
/** Position error in metres for a clock error in seconds */
export const clockErrorMetres = (seconds: number): number => seconds * LIGHT_SPEED_KM_S * 1000;
/** Exact position from three circles: subtract the circle equations to get two straight lines, then solve them */
export function trilaterate(sats: Pt[], ranges: number[]): Pt | null {
    const [a, b, c] = sats;
    const [ra, rb, rc] = ranges;
    const a1 = 2 * (b.x - a.x);
    const b1 = 2 * (b.y - a.y);
    const c1 = ra * ra - rb * rb + b.x * b.x - a.x * a.x + b.y * b.y - a.y * a.y;
    const a2 = 2 * (c.x - a.x);
    const b2 = 2 * (c.y - a.y);
    const c2 = ra * ra - rc * rc + c.x * c.x - a.x * a.x + c.y * c.y - a.y * a.y;
    const det = a1 * b2 - a2 * b1;
    if (Math.abs(det) < 1e-9) return null;
    return { x: (c1 * b2 - c2 * b1) / det, y: (a1 * c2 - a2 * c1) / det };
}

// ---------- air conditioner ----------
export const AIRCON_HEAT_IN_KW = 3;
export const AIRCON_GOAL_OUT_KW = 4;
/** Energy is conserved: the heat sent outside is the heat taken from the room plus the compressor's work */
export const outdoorHeatKw = (roomHeatKw: number, compressorKw: number): number => roomHeatKw + compressorKw;
export const WORK_CHOICES = [0, 0.5, 1, 1.5, 2] as const;
export const airconSolved = (compressorKw: number): boolean => Math.abs(outdoorHeatKw(AIRCON_HEAT_IN_KW, compressorKw) - AIRCON_GOAL_OUT_KW) < 1e-9;
/** Heat moved per unit of work (coefficient of performance) */
export const cop = (roomHeatKw: number, compressorKw: number): number => (compressorKw === 0 ? Infinity : roomHeatKw / compressorKw);
