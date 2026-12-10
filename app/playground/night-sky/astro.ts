// Night Sky: the astronomy. Pure functions, no React.
// Sidereal time, precession and Sun/Moon formulas follow Jean Meeus, "Astronomical Algorithms" (2nd ed.).
// Planets use the simplified Keplerian elements of E. M. Standish (JPL, valid 1800 to 2050).
// All times are UT. The game uses longitude 0, so "local solar time" equals UT.
import { DSOS, STAR_BY_NAME, type Star } from "./stars";

export const RAD = Math.PI / 180;
export const norm360 = (x: number) => ((x % 360) + 360) % 360;
export const norm180 = (x: number) => norm360(x + 180) - 180;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);

// ---------- time ----------
export function julianDay(y: number, m: number, d: number, hourUT = 0): number {
    if (m <= 2) {
        y -= 1;
        m += 12;
    }
    const A = Math.floor(y / 100);
    const B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + hourUT / 24 + B - 1524.5;
}
export function parseDate(s: string): [number, number, number] {
    const [y, m, d] = s.split("-").map(Number);
    return [y, m, d];
}
export const jdOf = (date: string, hour: number) => {
    const [y, m, d] = parseDate(date);
    return julianDay(y, m, d, hour);
};
const pad = (n: number) => String(n).padStart(2, "0");
/** Moves a date and hour forward (or back) by dh hours */
export function addHours(date: string, hour: number, dh: number): { date: string; hour: number } {
    const [y, m, d] = parseDate(date);
    const t = Date.UTC(y, m - 1, d) + (hour + dh) * 3600000;
    const day = new Date(t);
    const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
    return { date: `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`, hour: (t - start) / 3600000 };
}
export const addDays = (date: string, n: number) => addHours(date, 0, n * 24).date;
export const centuries = (jd: number) => (jd - 2451545) / 36525;
export const hhmm = (h: number) => {
    const t = Math.round(h * 60) % 1440;
    return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
};

/** Greenwich mean sidereal time in degrees (Meeus 12.4) */
export function gmst(jd: number): number {
    const T = centuries(jd);
    return norm360(280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * T * T - (T * T * T) / 38710000);
}
export const lst = (jd: number, lon: number) => norm360(gmst(jd) + lon);

// ---------- coordinates ----------
/** Equatorial (degrees) to horizontal. Azimuth is measured from north through east. */
export function toHorizontal(ra: number, dec: number, lat: number, sidereal: number): { az: number; alt: number } {
    const H = sidereal - ra;
    const sinAlt = sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H);
    const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / RAD;
    const az = Math.atan2(-cos(dec) * sin(H), sin(dec) * cos(lat) - cos(dec) * sin(lat) * cos(H)) / RAD;
    return { az: norm360(az), alt };
}
/** Precess J2000 coordinates to the date (Meeus 21.2 and 21.4) */
export function precess(ra: number, dec: number, jd: number): { ra: number; dec: number } {
    const T = centuries(jd);
    const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) / 3600;
    const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) / 3600;
    const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) / 3600;
    const A = cos(dec) * sin(ra + zeta);
    const B = cos(theta) * cos(dec) * cos(ra + zeta) - sin(theta) * sin(dec);
    const C = sin(theta) * cos(dec) * cos(ra + zeta) + cos(theta) * sin(dec);
    return { ra: norm360(Math.atan2(A, B) / RAD + z), dec: Math.asin(C) / RAD };
}
export const OBLIQUITY_J2000 = 23.439291;
export const meanObliquity = (jd: number) => OBLIQUITY_J2000 - 0.0130042 * centuries(jd);
export function eclipticToEquatorial(lon: number, lat: number, eps: number): { ra: number; dec: number } {
    return {
        ra: norm360(Math.atan2(sin(lon) * cos(eps) - Math.tan(lat * RAD) * sin(eps), cos(lon)) / RAD),
        dec: Math.asin(sin(lat) * cos(eps) + cos(lat) * sin(eps) * sin(lon)) / RAD,
    };
}
/** Galactic longitude and latitude to J2000 equatorial coordinates */
export function galacticToEquatorial(l: number, b: number): { ra: number; dec: number } {
    const raNGP = 192.85948;
    const decNGP = 27.12825;
    const lNCP = 122.93192;
    const dec = Math.asin(sin(b) * sin(decNGP) + cos(b) * cos(decNGP) * cos(lNCP - l)) / RAD;
    const y = cos(b) * sin(lNCP - l);
    const x = sin(b) * cos(decNGP) - cos(b) * sin(decNGP) * cos(lNCP - l);
    return { ra: norm360(raNGP + Math.atan2(y, x) / RAD), dec };
}
export function separation(az1: number, alt1: number, az2: number, alt2: number): number {
    const c = sin(alt1) * sin(alt2) + cos(alt1) * cos(alt2) * cos(az1 - az2);
    return Math.acos(Math.max(-1, Math.min(1, c))) / RAD;
}

// ---------- the Sun (Meeus 25, low accuracy) ----------
export function sunPosition(jd: number): { lon: number; ra: number; dec: number; dist: number } {
    const T = centuries(jd);
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
    const trueLon = L0 + C;
    const nu = M + C;
    const dist = (1.000001018 * (1 - e * e)) / (1 + e * cos(nu));
    const omega = 125.04 - 1934.136 * T;
    const lon = norm360(trueLon - 0.00569 - 0.00478 * sin(omega));
    const eps = meanObliquity(jd) + 0.00256 * cos(omega);
    const eq = eclipticToEquatorial(lon, 0, eps);
    return { lon, ra: eq.ra, dec: eq.dec, dist };
}

// ---------- the Moon (Meeus 47, the largest terms only: good to about 0.2 degrees) ----------
// columns: D, M, M', F, longitude (1e-6 deg), distance (m)
const MOON_LON: [number, number, number, number, number, number][] = [
    [0, 0, 1, 0, 6288774, -20905355],
    [2, 0, -1, 0, 1274027, -3699111],
    [2, 0, 0, 0, 658314, -2955968],
    [0, 0, 2, 0, 213618, -569925],
    [0, 1, 0, 0, -185116, 48888],
    [0, 0, 0, 2, -114332, -3149],
    [2, 0, -2, 0, 58793, 246158],
    [2, -1, -1, 0, 57066, -152138],
    [2, 0, 1, 0, 53322, -170733],
    [2, -1, 0, 0, 45758, -204586],
    [0, 1, -1, 0, -40923, -129620],
    [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755],
    [2, 0, 0, -2, 15327, 10321],
    [0, 0, 1, 2, -12528, 0],
    [0, 0, 1, -2, 10980, 79661],
];
// columns: D, M, M', F, latitude (1e-6 deg)
const MOON_LAT: [number, number, number, number, number][] = [
    [0, 0, 0, 1, 5128122],
    [0, 0, 1, 1, 280602],
    [0, 0, 1, -1, 277693],
    [2, 0, 0, -1, 173237],
    [2, 0, -1, 1, 55413],
    [2, 0, -1, -1, 46271],
    [2, 0, 0, 1, 32573],
    [0, 0, 2, 1, 17198],
];
export function moonEcliptic(jd: number): { lon: number; lat: number; distKm: number } {
    const T = centuries(jd);
    const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
    const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
    const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T);
    const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
    const F = norm360(93.272095 + 483202.0175233 * T - 0.0036539 * T * T);
    const A1 = norm360(119.75 + 131.849 * T);
    const A2 = norm360(53.09 + 479264.29 * T);
    const A3 = norm360(313.45 + 481266.484 * T);
    const E = 1 - 0.002516 * T - 0.0000074 * T * T;
    const ef = (m: number) => (Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E * E : 1);
    let sl = 0;
    let sr = 0;
    for (const [d, m, mp, f, l, r] of MOON_LON) {
        const arg = d * D + m * M + mp * Mp + f * F;
        sl += l * ef(m) * sin(arg);
        sr += r * ef(m) * cos(arg);
    }
    let sb = 0;
    for (const [d, m, mp, f, b] of MOON_LAT) sb += b * ef(m) * sin(d * D + m * M + mp * Mp + f * F);
    sl += 3958 * sin(A1) + 1962 * sin(Lp - F) + 318 * sin(A2);
    sb += -2235 * sin(Lp) + 382 * sin(A3) + 175 * sin(A1 - F) + 175 * sin(A1 + F) + 127 * sin(Lp - Mp) - 115 * sin(Lp + Mp);
    return { lon: norm360(Lp + sl / 1e6), lat: sb / 1e6, distKm: 385000.56 + sr / 1000 };
}
export function moonPosition(jd: number): { lon: number; lat: number; ra: number; dec: number; distKm: number } {
    const m = moonEcliptic(jd);
    const eq = eclipticToEquatorial(m.lon, m.lat, meanObliquity(jd));
    return { ...m, ...eq };
}

export type PhaseName = "New Moon" | "Waxing crescent" | "First quarter" | "Waxing gibbous" | "Full Moon" | "Waning gibbous" | "Last quarter" | "Waning crescent";
export const PHASE_NAMES: PhaseName[] = ["New Moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full Moon", "Waning gibbous", "Last quarter", "Waning crescent"];
/** Elongation is the Moon's ecliptic longitude minus the Sun's: 0 new, 90 first quarter, 180 full, 270 last quarter */
export function moonPhase(jd: number): { elongation: number; lit: number; name: PhaseName; waxing: boolean } {
    const elongation = norm360(moonEcliptic(jd).lon - sunPosition(jd).lon);
    const lit = (1 - cos(elongation)) / 2;
    return { elongation, lit, name: PHASE_NAMES[Math.floor(((elongation + 22.5) % 360) / 45)], waxing: elongation < 180 };
}

// ---------- the planets (Standish, simplified) ----------
export const PLANETS = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"] as const;
export type PlanetName = (typeof PLANETS)[number];
// a, da, e, de, I, dI, L, dL, long.peri, dperi, long.node, dnode   (angles in degrees, rates per century)
const ELEMENTS: Record<PlanetName | "Earth", number[]> = {
    Mercury: [0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749, 252.2503235, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081],
    Venus: [0.72333566, 0.0000039, 0.00677672, -0.00004107, 3.39467605, -0.0007889, 181.9790995, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418],
    Earth: [1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0, 0],
    Mars: [1.52371034, 0.00001847, 0.0933941, 0.00007882, 1.84969142, -0.00813131, -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343],
    Jupiter: [5.202887, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714, 34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106],
    Saturn: [9.53667594, -0.0012506, 0.05386179, -0.00050991, 2.48599187, 0.00193609, 49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794],
};
/** Rough brightness, not computed: planets change a lot as they move */
export const PLANET_MAG: Record<PlanetName, number> = { Mercury: 0, Venus: -4, Mars: 0.5, Jupiter: -2.2, Saturn: 0.6 };
export const PLANET_COLOR: Record<PlanetName, string> = { Mercury: "#d6d3d1", Venus: "#fef3c7", Mars: "#fb7185", Jupiter: "#fde68a", Saturn: "#fcd34d" };

export function solveKepler(Mdeg: number, e: number): number {
    const M = norm180(Mdeg);
    const es = e / RAD;
    let E = M + es * sin(M);
    for (let i = 0; i < 12; i++) {
        const dE = (M - (E - es * sin(E))) / (1 - e * cos(E));
        E += dE;
        if (Math.abs(dE) < 1e-10) break;
    }
    return E;
}
/** Heliocentric position in the J2000 ecliptic plane, in AU */
export function helio(name: PlanetName | "Earth", jd: number): { x: number; y: number; z: number } {
    const T = centuries(jd);
    const p = ELEMENTS[name];
    const a = p[0] + p[1] * T;
    const e = p[2] + p[3] * T;
    const I = p[4] + p[5] * T;
    const L = p[6] + p[7] * T;
    const peri = p[8] + p[9] * T;
    const node = p[10] + p[11] * T;
    const w = peri - node;
    const E = solveKepler(L - peri, e);
    const xp = a * (cos(E) - e);
    const yp = a * Math.sqrt(1 - e * e) * sin(E);
    return {
        x: (cos(w) * cos(node) - sin(w) * sin(node) * cos(I)) * xp + (-sin(w) * cos(node) - cos(w) * sin(node) * cos(I)) * yp,
        y: (cos(w) * sin(node) + sin(w) * cos(node) * cos(I)) * xp + (-sin(w) * sin(node) + cos(w) * cos(node) * cos(I)) * yp,
        z: sin(w) * sin(I) * xp + cos(w) * sin(I) * yp,
    };
}
export function planetGeo(name: PlanetName, jd: number) {
    const p = helio(name, jd);
    const e = helio("Earth", jd);
    const x = p.x - e.x;
    const y = p.y - e.y;
    const z = p.z - e.z;
    const dist = Math.hypot(x, y, z);
    const lon = norm360(Math.atan2(y, x) / RAD);
    const lat = Math.asin(z / dist) / RAD;
    const eq = eclipticToEquatorial(lon, lat, OBLIQUITY_J2000);
    const sunLon = norm360(Math.atan2(-e.y, -e.x) / RAD);
    return { lon, lat, dist, ra: eq.ra, dec: eq.dec, elongation: norm360(lon - sunLon), helio: p, earth: e };
}
/** True when the planet's sky longitude is going backwards on this day */
export function isRetrograde(name: PlanetName, jd: number): boolean {
    return norm180(planetGeo(name, jd + 0.5).lon - planetGeo(name, jd - 0.5).lon) < 0;
}

// ---------- everything in the sky ----------
export interface Body {
    id: string;
    name: string;
    az: number;
    alt: number;
    ra: number;
    dec: number;
    mag: number;
}
export function starBody(s: Star, jd: number, lat: number, lon: number, lstDeg = lst(jd, lon)): Body {
    const p = precess(s.ra, s.dec, jd);
    const h = toHorizontal(p.ra, p.dec, lat, lstDeg);
    return { id: `star:${s.name}`, name: s.name, ...h, ra: p.ra, dec: p.dec, mag: s.mag };
}
export function moonBody(jd: number, lat: number, lon: number): Body & { lit: number; waxing: boolean; phase: PhaseName; distKm: number } {
    const m = moonPosition(jd);
    const h = toHorizontal(m.ra, m.dec, lat, lst(jd, lon));
    // parallax: the Moon is so close that it shifts by up to about a degree
    const parallax = Math.asin(6378.14 / m.distKm) / RAD;
    const ph = moonPhase(jd);
    return { id: "moon", name: "Moon", az: h.az, alt: h.alt - parallax * cos(h.alt), ra: m.ra, dec: m.dec, mag: -12, lit: ph.lit, waxing: ph.waxing, phase: ph.name, distKm: m.distKm };
}
export function sunBody(jd: number, lat: number, lon: number): Body {
    const s = sunPosition(jd);
    return { id: "sun", name: "Sun", ...toHorizontal(s.ra, s.dec, lat, lst(jd, lon)), ra: s.ra, dec: s.dec, mag: -26.7 };
}
export function planetBody(name: PlanetName, jd: number, lat: number, lon: number): Body {
    const g = planetGeo(name, jd);
    const p = precess(g.ra, g.dec, jd);
    return { id: name.toLowerCase(), name, ...toHorizontal(p.ra, p.dec, lat, lst(jd, lon)), ra: p.ra, dec: p.dec, mag: PLANET_MAG[name] };
}
const DSO_BY_ID = new Map(DSOS.map((d) => [d.id, d]));
export const GALACTIC_CENTRE = galacticToEquatorial(0, 0);
export const SOUTH_POLE = { ra: 0, dec: -90 };
/** Position of anything a level can ask about. Ids: sun, moon, venus, star:Name, dso:M31, gc, scp, ncp. */
export function objectAltAz(id: string, lat: number, jd: number, lon = 0): { az: number; alt: number } | null {
    if (id === "sun") return sunBody(jd, lat, lon);
    if (id === "moon") return moonBody(jd, lat, lon);
    const planet = PLANETS.find((p) => p.toLowerCase() === id);
    if (planet) return planetBody(planet, jd, lat, lon);
    if (id.startsWith("star:")) {
        const s = STAR_BY_NAME.get(id.slice(5));
        return s ? starBody(s, jd, lat, lon) : null;
    }
    if (id.startsWith("dso:")) {
        const d = DSO_BY_ID.get(id.slice(4));
        if (!d) return null;
        const p = precess(d.ra, d.dec, jd);
        return toHorizontal(p.ra, p.dec, lat, lst(jd, lon));
    }
    if (id === "gc") {
        const p = precess(GALACTIC_CENTRE.ra, GALACTIC_CENTRE.dec, jd);
        return toHorizontal(p.ra, p.dec, lat, lst(jd, lon));
    }
    if (id === "scp") return toHorizontal(0, -90, lat, lst(jd, lon));
    if (id === "ncp") return toHorizontal(0, 90, lat, lst(jd, lon));
    return null;
}

// ---------- day length, rising and setting ----------
export const SUNRISE_ALT = -0.833;
/** First time (hours, UT, same date) the Sun crosses the rising or setting altitude, found by scanning every minute */
export function sunCrossing(date: string, lat: number, rising: boolean): { hour: number; az: number } | null {
    let prev = sunBody(jdOf(date, 0), lat, 0).alt;
    for (let m = 1; m <= 1440; m++) {
        const h = m / 60;
        const cur = sunBody(jdOf(date, h), lat, 0);
        if (rising ? prev < SUNRISE_ALT && cur.alt >= SUNRISE_ALT : prev >= SUNRISE_ALT && cur.alt < SUNRISE_ALT) return { hour: h, az: cur.az };
        prev = cur.alt;
    }
    return null;
}
/** Hours of daylight in a day (scans every 2 minutes) */
export function dayLength(date: string, lat: number): number {
    let n = 0;
    for (let m = 0; m < 720; m++) if (sunBody(jdOf(date, m / 30), lat, 0).alt > SUNRISE_ALT) n++;
    return n / 30;
}
/** Hour when an object next rises through the horizon (0 to 24), or null */
export function riseHour(id: string, date: string, lat: number): number | null {
    let prev = objectAltAz(id, lat, jdOf(date, 0))!.alt;
    for (let m = 1; m <= 1440; m++) {
        const a = objectAltAz(id, lat, jdOf(date, m / 60))!.alt;
        if (prev < 0 && a >= 0) return m / 60;
        prev = a;
    }
    return null;
}

// ---------- star colour and brightness ----------
/** Surface temperature in kelvin from the B-V colour index (Ballesteros 2012) */
export const temperatureFromBV = (bv: number) => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
export function starColor(bv: number): string {
    const stops: [number, [number, number, number]][] = [
        [-0.3, [155, 176, 255]],
        [0, [202, 215, 255]],
        [0.35, [248, 247, 255]],
        [0.65, [255, 244, 214]],
        [1.0, [255, 210, 161]],
        [1.5, [255, 180, 110]],
        [2.0, [255, 150, 90]],
    ];
    const v = Math.max(stops[0][0], Math.min(stops[stops.length - 1][0], bv));
    for (let i = 1; i < stops.length; i++) {
        if (v <= stops[i][0]) {
            const [x0, c0] = stops[i - 1];
            const [x1, c1] = stops[i];
            const t = (v - x0) / (x1 - x0);
            return `rgb(${c0.map((c, k) => Math.round(c + (c1[k] - c) * t)).join(",")})`;
        }
    }
    return "#fff";
}
/** How much brighter star A looks than star B: 5 magnitudes is exactly 100 times */
export const brightnessRatio = (magA: number, magB: number) => Math.pow(100, (magB - magA) / 5);
