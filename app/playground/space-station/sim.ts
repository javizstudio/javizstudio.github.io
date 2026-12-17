// Space Station: the maths behind the scenes. No React in here, so it can be tested with tsx.
import { AU_KM, EARTH_G, EARTH_RADIUS_KM, GM_EARTH, ISS_PERIOD_MIN, LIGHT_KM_S, PLANETS, type Body, gRatio } from "./data";

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
/** any angle into (-180, 180] */
export const wrap180 = (a: number) => {
    const m = ((((a + 180) % 360) + 360) % 360) - 180;
    return m === -180 ? 180 : m;
};
/** any angle into [0, 360) */
export const wrap360 = (a: number) => ((a % 360) + 360) % 360;

// ---------- the planets, drawn ----------
/** radius in px for a planet. "to scale": Jupiter is r = 40 and everything else follows. "easy": squashed so you can see them all. */
export function planetRadius(diameterKm: number, toScale: boolean): number {
    const jupiter = PLANETS.find((p) => p.id === "jupiter")!.diameterKm;
    if (toScale) return Math.max(1.2, (40 * diameterKm) / jupiter);
    return 9 + 31 * Math.sqrt(diameterKm / jupiter);
}

/** the distance range (in AU) shown at a zoom slider position 0..1 (log scale from 0.45 AU to 35 AU) */
export const ZOOM_MIN_AU = 0.45;
export const ZOOM_MAX_AU = 35;
export const zoomRange = (t: number) => ZOOM_MIN_AU * Math.pow(ZOOM_MAX_AU / ZOOM_MIN_AU, Math.min(1, Math.max(0, t)));
export const visiblePlanets = (rangeAu: number) => PLANETS.filter((p) => p.au <= rangeAu).map((p) => p.id);
export const lightSeconds = (km: number) => km / LIGHT_KM_S;

// ---------- day and night ----------
/** Local solar time (0..24) for a city at `lon` degrees east when the Earth has been turned by `rot` degrees.
 *  Seen from above the North Pole the city sits at screen angle lon + rot (counter-clockwise), the Sun is at angle 0. */
export const localHour = (lon: number, rot: number) => (((12 + wrap180(lon + rot) / 15) % 24) + 24) % 24;
export const isDaytime = (hour: number) => hour >= 6 && hour < 18;
export type TimeWish = "day" | "night" | "sunrise";
export function timeMatches(hour: number, want: TimeWish): boolean {
    if (want === "day") return hour >= 8 && hour <= 16;
    if (want === "night") return hour >= 20 || hour <= 4;
    return hour >= 5.5 && hour <= 6.5;
}
export const formatHour = (h: number) => {
    const total = Math.round(h * 60) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

// ---------- seasons ----------
/** Sun's ecliptic longitude L as seen from Earth: 0 = March equinox, 90 = June solstice, 180 = September equinox, 270 = December solstice. */
export const sunDeclination = (L: number, tilt: number) => deg(Math.asin(Math.sin(rad(tilt)) * Math.sin(rad(L))));
export type Season = "spring" | "summer" | "autumn" | "winter";
export type Hemisphere = "north" | "south";
const NORTH: Season[] = ["spring", "summer", "autumn", "winter"];
export function seasonOf(L: number, hemi: Hemisphere): Season {
    const q = Math.floor(wrap360(L) / 90);
    return NORTH[hemi === "north" ? q : (q + 2) % 4];
}
/** length of daylight in hours at a latitude, from the Sun's declination (standard hour-angle formula) */
export function daylightHours(latDeg: number, declDeg: number): number {
    const c = -Math.tan(rad(latDeg)) * Math.tan(rad(declDeg));
    if (c >= 1) return 0;
    if (c <= -1) return 24;
    return (2 * deg(Math.acos(c))) / 15;
}
export const hasSeasons = (tilt: number) => tilt >= 3;

// ---------- the Moon ----------
/** α: angle of the Moon around the Earth, counter-clockwise from the Sun direction (0 = between Earth and Sun = new). */
export const litFraction = (alpha: number) => (1 - Math.cos(rad(alpha))) / 2;
/** 0 new, 1 waxing crescent, 2 first quarter, 3 waxing gibbous, 4 full, 5 waning gibbous, 6 last quarter, 7 waning crescent */
export const phaseIndex = (alpha: number) => Math.floor((wrap360(alpha) + 22.5) / 45) % 8;
export type EclipseKind = "solar" | "lunar" | "none";
export const ECLIPSE_TOL = 4;
export const eclipseKind = (alpha: number): EclipseKind => (Math.abs(wrap180(alpha)) <= ECLIPSE_TOL ? "solar" : Math.abs(wrap180(alpha - 180)) <= ECLIPSE_TOL ? "lunar" : "none");
/** direction the Moon's marked face points (same angle convention as α), if it spins `rate` times per orbit and starts facing Earth at α = 0 */
export const moonFaceAngle = (alpha: number, rate: number) => 180 + rate * alpha;
/** direction from the Moon to the Earth */
export const moonToEarth = (alpha: number) => 180 + alpha;
export const facesEarth = (alpha: number, rate: number) => Math.abs(wrap180(moonFaceAngle(alpha, rate) - moonToEarth(alpha))) < 1e-6;

// ---------- weight and jumping ----------
export const weightOn = (kg: number, body: { gravity: number }) => kg * gRatio(body);
export const jumpHeight = (earthJumpM: number, body: Body) => earthJumpM / gRatio(body);
/** gravity at an altitude, as a fraction of the surface value (inverse square law) */
export const gravityAtAltitude = (altKm: number) => Math.pow(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + altKm), 2);

// ---------- orbits ----------
/** below this height (km) the air is thick enough to bring a satellite down */
export const ATMOSPHERE_KM = 100;
export const circularSpeed = (altKm: number) => Math.sqrt(GM_EARTH / (EARTH_RADIUS_KM + altKm));
export const escapeSpeed = (altKm: number) => Math.sqrt((2 * GM_EARTH) / (EARTH_RADIUS_KM + altKm));
export const orbitPeriodMin = (altKm: number) => (2 * Math.PI * Math.sqrt(Math.pow(EARTH_RADIUS_KM + altKm, 3) / GM_EARTH)) / 60;

export type OrbitOutcome = "fall" | "orbit" | "escape";
export interface OrbitInfo {
    outcome: OrbitOutcome;
    /** lowest and highest distance from Earth's centre (km); apo is Infinity when escaping */
    peri: number;
    apo: number;
}
/** Exact answer for a sideways launch at height altKm with speed v (km/s), from energy and angular momentum. */
export function orbitInfo(speed: number, altKm: number): OrbitInfo {
    const r0 = EARTH_RADIUS_KM + altKm;
    const k = (speed * speed * r0) / GM_EARTH; // 1 = circular, 2 = escape
    if (k >= 2) return { outcome: "escape", peri: r0, apo: Infinity };
    const other = (r0 * k) / (2 - k); // the other end of the oval
    const peri = Math.min(r0, other);
    const apo = Math.max(r0, other);
    if (peri < EARTH_RADIUS_KM + ATMOSPHERE_KM) return { outcome: "fall", peri, apo };
    return { outcome: "orbit", peri, apo };
}
export const isOval = (info: OrbitInfo) => info.outcome === "orbit" && info.apo / info.peri >= 1.4;

export interface OrbitRun {
    /** points in km, Earth at (0,0) */
    pts: { x: number; y: number }[];
    /** what the numbers did: hit the air, kept going round, or flew away */
    outcome: OrbitOutcome;
    maxR: number;
    minR: number;
}
/** Step the real equation (velocity Verlet) for `orbits` circular periods. Stops early when it dips into the air. */
export function simulateOrbit(speed: number, altKm: number, orbits = 4, stepsPerOrbit = 2000): OrbitRun {
    const r0 = EARTH_RADIUS_KM + altKm;
    const T = (2 * Math.PI * Math.sqrt(r0 * r0 * r0 / GM_EARTH));
    const dt = T / stepsPerOrbit;
    let x = r0, y = 0, vx = 0, vy = speed;
    const acc = (px: number, py: number) => {
        const r2 = px * px + py * py;
        const f = -GM_EARTH / (r2 * Math.sqrt(r2));
        return { ax: f * px, ay: f * py };
    };
    let a = acc(x, y);
    const pts = [{ x, y }];
    let maxR = r0, minR = r0;
    let hit = false;
    const total = Math.round(orbits * stepsPerOrbit);
    for (let i = 1; i <= total; i++) {
        x += vx * dt + 0.5 * a.ax * dt * dt;
        y += vy * dt + 0.5 * a.ay * dt * dt;
        const b = acc(x, y);
        vx += 0.5 * (a.ax + b.ax) * dt;
        vy += 0.5 * (a.ay + b.ay) * dt;
        a = b;
        const r = Math.hypot(x, y);
        maxR = Math.max(maxR, r);
        minR = Math.min(minR, r);
        if (i % 4 === 0) pts.push({ x, y });
        if (r <= EARTH_RADIUS_KM + ATMOSPHERE_KM) {
            hit = true;
            pts.push({ x, y });
            break;
        }
        if (r > 60 * EARTH_RADIUS_KM) break;
    }
    const escaped = maxR > 12 * EARTH_RADIUS_KM && !hit;
    return { pts, outcome: hit ? "fall" : escaped ? "escape" : "orbit", maxR, minR };
}

// ---------- the space station ----------
/** sunrises seen by a station that goes round every `period` minutes, after `minutes` minutes */
export const sunrisesAfter = (minutes: number, period = ISS_PERIOD_MIN) => Math.floor(minutes / period);
/** how much power a solar panel makes: 100% when it faces the Sun straight on */
export const panelPower = (panelDeg: number, sunDeg: number) => Math.max(0, Math.cos(rad(wrap180(panelDeg - sunDeg)))) * 100;
export const PANEL_GOAL = 97;

// ---------- docking ----------
export const DOCK_DT = 0.5; // seconds per step
export const DOCK_PULSE = 0.05; // m/s per thruster tap
export const DOCK_MAX_CLOSING = 0.4; // m/s
export const DOCK_MAX_SIDE = 0.15; // m/s
export const DOCK_MAX_OFFSET = 0.6; // m from the centre of the port
export interface DockState {
    x: number;
    y: number;
    vx: number;
    vy: number;
    steps: number;
    status: "flying" | "docked" | "crashed" | "lost";
    why: string;
}
export interface DockStart {
    x: number;
    y: number;
    vx: number;
    vy: number;
}
export const dockStart = (s: DockStart): DockState => ({ ...s, steps: 0, status: "flying", why: "" });
/** one tap on a thruster: dx/dy are -1, 0 or 1. y is the distance to the port, so a tap of dy = -1 pushes towards it. */
export function dockStep(s: DockState, pulse?: { dx: number; dy: number }): DockState {
    if (s.status !== "flying") return s;
    let { vx, vy } = s;
    if (pulse) {
        vx += pulse.dx * DOCK_PULSE;
        vy += pulse.dy * DOCK_PULSE;
    }
    vx = Math.round(vx * 1e6) / 1e6;
    vy = Math.round(vy * 1e6) / 1e6;
    const x = s.x + vx * DOCK_DT;
    const y = s.y + vy * DOCK_DT;
    const next: DockState = { x, y, vx, vy, steps: s.steps + 1, status: "flying", why: "" };
    if (y <= 0) {
        const closing = -vy;
        if (Math.abs(x) > DOCK_MAX_OFFSET) return { ...next, status: "crashed", why: "You missed the port and hit the station wall." };
        if (closing > DOCK_MAX_CLOSING) return { ...next, status: "crashed", why: "Too fast! Dock gently." };
        if (Math.abs(vx) > DOCK_MAX_SIDE) return { ...next, status: "crashed", why: "You were sliding sideways." };
        return { ...next, status: "docked", why: "Soft dock. Clamps closed!" };
    }
    if (Math.abs(x) > 40 || y > 70) return { ...next, status: "lost", why: "You drifted too far away." };
    return next;
}
/** A steady hand: what a careful pilot would tap this step. Used to prove the missions can be won. */
export function dockAutopilot(s: DockState): { dx: number; dy: number } {
    const want = (v: number, target: number) => (v < target - DOCK_PULSE / 2 ? 1 : v > target + DOCK_PULSE / 2 ? -1 : 0);
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const tx = Math.abs(s.x) < 0.15 ? 0 : clamp(-s.x * 0.1, -0.3, 0.3);
    const ty = -clamp(s.y * 0.03, 0.1, 0.3);
    // sort out the sideways move first, then close in
    const dx = want(s.vx, tx);
    const dy = Math.abs(s.x) > 1.5 && s.y < 8 ? want(s.vy, 0) : want(s.vy, ty);
    return { dx, dy };
}
export function runDock(start: DockStart, pilot: (s: DockState, step: number) => { dx: number; dy: number } | undefined, maxSteps = 3000): DockState {
    let s = dockStart(start);
    for (let i = 0; i < maxSteps && s.status === "flying"; i++) s = dockStep(s, pilot(s, i));
    return s;
}

// ---------- the Milky Way ----------
export const GALAXY_RADIUS_LY = 50000;
export const SUN_FROM_CENTRE_LY = 26000;
/** distance from the centre as a fraction of the galaxy's radius */
export const galaxyFraction = (x: number, y: number) => Math.hypot(x, y);
export const sunZone = { min: 0.4, max: 0.65 };

export const auToKm = (au: number) => au * AU_KM;
export { EARTH_G };
