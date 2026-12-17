// Earthquakes: P and S waves, locating an epicentre from three stations, and the magnitude scale.
export const VP = 6.0; // km/s, typical P wave speed in the crust
export const VS = 3.5; // km/s, typical S wave speed in the crust

/** Distance in km to the quake from the S minus P arrival gap in seconds */
export function distanceFromGap(sMinusP: number): number {
    return (sMinusP * VP * VS) / (VP - VS);
}

/** The gap in seconds that a station at this distance would see */
export function gapAtDistance(km: number): number {
    return km / VS - km / VP;
}

export interface Station {
    name: string;
    x: number;
    y: number;
    gap: number; // S minus P, seconds
}

export const MAP_W = 400;
export const MAP_H = 300;

/** Intersection of three distance circles. Returns null if the stations are in a straight line. */
export function locate(stations: Station[]): { x: number; y: number } | null {
    const [a, b, c] = stations;
    const da = distanceFromGap(a.gap);
    const db = distanceFromGap(b.gap);
    const dc = distanceFromGap(c.gap);
    // subtracting circle A from circles B and C leaves two straight lines
    const a1 = 2 * (b.x - a.x);
    const b1 = 2 * (b.y - a.y);
    const c1 = da * da - db * db + b.x * b.x - a.x * a.x + b.y * b.y - a.y * a.y;
    const a2 = 2 * (c.x - a.x);
    const b2 = 2 * (c.y - a.y);
    const c2 = da * da - dc * dc + c.x * c.x - a.x * a.x + c.y * c.y - a.y * a.y;
    const det = a1 * b2 - a2 * b1;
    if (Math.abs(det) < 1e-9) return null;
    return { x: (c1 * b2 - c2 * b1) / det, y: (a1 * c2 - a2 * c1) / det };
}

export const dist = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);

/** How far off a guess is, summed over the three circles (0 is perfect) */
export function circleError(stations: Station[], p: { x: number; y: number }): number {
    return stations.reduce((sum, s) => sum + Math.abs(dist(p, s) - distanceFromGap(s.gap)), 0);
}

// ---------- magnitude ----------
/** Energy in joules (Gutenberg-Richter): log10 E = 1.5 M + 4.8 */
export function energyJoules(magnitude: number): number {
    return Math.pow(10, 1.5 * magnitude + 4.8);
}

/** How many times more energy the bigger quake releases */
export function energyRatio(bigger: number, smaller: number): number {
    return Math.pow(10, 1.5 * (bigger - smaller));
}

/** Shaking amplitude on a seismograph grows 10 times for each step */
export function amplitudeRatio(bigger: number, smaller: number): number {
    return Math.pow(10, bigger - smaller);
}
