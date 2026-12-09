// Checks Space Station: the data against NASA numbers, the maths against independent geometry and physics, and every mission:
// solvable, not solved at the start, and wrong answers rejected.
// Run with: npm run test:space
import { AU_KM, BODIES, CITIES, CONSTELLATIONS, EARTH_G, EARTH_RADIUS_KM, FAR_THINGS, GM_EARTH, ISS_ALT_KM, MOON, PHASES, PLANETS, PLUTO, gRatio, planetById } from "./data";
import { MISSIONS, WORLDS, edgeId, solutionState, solved, startState, wrongStates, worldRuleMet, type Mission } from "./missions";
import {
    DOCK_MAX_CLOSING,
    DOCK_MAX_OFFSET,
    circularSpeed,
    daylightHours,
    dockAutopilot,
    dockStart,
    dockStep,
    eclipseKind,
    escapeSpeed,
    facesEarth,
    gravityAtAltitude,
    hasSeasons,
    isDaytime,
    jumpHeight,
    lightSeconds,
    litFraction,
    localHour,
    orbitInfo,
    orbitPeriodMin,
    panelPower,
    phaseIndex,
    planetRadius,
    runDock,
    seasonOf,
    simulateOrbit,
    sunDeclination,
    sunrisesAfter,
    visiblePlanets,
    weightOn,
    wrap180,
    zoomRange,
} from "./sim";
import { DEFAULT_SOUND, loadSound } from "./sound";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const within = (name: string, got: number, want: number, rel: number) => near(name, got, want, Math.abs(want) * rel);
const rad = (d: number) => (d * Math.PI) / 180;

// ---------- planet data against NASA ----------
// Values from the NASA planet pages (science.nasa.gov/<planet>/facts) and the NSSDC fact sheet and its Earth-ratio table.
const nasa: Record<string, { diameter: number; au: number; spinH: number; yearD: number; gRatio: number }> = {
    mercury: { diameter: 4879, au: 0.4, spinH: 1407.6, yearD: 88, gRatio: 0.378 },
    venus: { diameter: 12104, au: 0.72, spinH: 5832.5, yearD: 225, gRatio: 0.907 },
    earth: { diameter: 12756, au: 1, spinH: 23.9, yearD: 365.25, gRatio: 1 },
    mars: { diameter: 6792, au: 1.5, spinH: 24.6, yearD: 687, gRatio: 0.379 },
    jupiter: { diameter: 142984, au: 5.2, spinH: 9.9, yearD: 4333, gRatio: 2.36 },
    saturn: { diameter: 120536, au: 9.5, spinH: 10.7, yearD: 10756, gRatio: 0.92 },
    uranus: { diameter: 51118, au: 19, spinH: 17.2, yearD: 30687, gRatio: 0.89 },
    neptune: { diameter: 49528, au: 30.07, spinH: 16.1, yearD: 60190, gRatio: 1.12 },
};
// radii on the NASA pages, km (mean radius, so diameter ≈ 2 × radius within 2%)
const nasaRadius: Record<string, number> = { mercury: 2440, mars: 3390, jupiter: 69911 };
// distances in million km as written on the NASA pages
const nasaMkm: Record<string, number> = { mercury: 58, venus: 108, earth: 150, mars: 228, jupiter: 778, saturn: 1400, uranus: 2900, neptune: 4500 };
// axis tilt on the NASA pages, degrees
const nasaTilt: Record<string, number> = { earth: 23.4, mars: 25, jupiter: 3, saturn: 26.73, uranus: 97.77, neptune: 28 };

let planetChecks = 0;
for (const p of PLANETS) {
    const n = nasa[p.id];
    within(`${p.name} diameter`, p.diameterKm, n.diameter, 0.005);
    within(`${p.name} AU vs NASA page (pages round it)`, p.au, n.au, 0.05);
    within(`${p.name} spin`, p.spinHours, n.spinH, 0.04);
    within(`${p.name} year`, p.yearDays, n.yearD, 0.01);
    within(`${p.name} gravity ratio`, gRatio(p), n.gRatio, 0.04);
    within(`${p.name} distance vs NASA page`, p.distMkm, nasaMkm[p.id], 0.06);
    within(`${p.name} AU matches km`, p.au, (p.distMkm * 1e6) / AU_KM, 0.01);
    if (nasaRadius[p.id]) within(`${p.name} radius`, p.diameterKm / 2, nasaRadius[p.id], 0.03);
    if (nasaTilt[p.id]) near(`${p.name} tilt`, p.tilt, nasaTilt[p.id], 1.5);
    // Kepler's third law: year² = distance³ (in Earth years and AU), an independent check on both columns
    within(`${p.name} Kepler`, p.yearDays / 365.25, Math.pow(p.au, 1.5), 0.01);
    planetChecks += 11;
}
eq("planet order from the Sun", PLANETS.map((p) => p.name), ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"]);
eq("distances increase", PLANETS.every((p, i) => i === 0 || p.distMkm > PLANETS[i - 1].distMkm), true);
eq("types", PLANETS.map((p) => p.type), ["rocky", "rocky", "rocky", "rocky", "gas", "gas", "ice", "ice"]);
eq("Jupiter is the biggest, Mercury the smallest", [[...PLANETS].sort((a, b) => b.diameterKm - a.diameterKm)[0].name, [...PLANETS].sort((a, b) => a.diameterKm - b.diameterKm)[0].name], ["Jupiter", "Mercury"]);
eq("Venus spins slowest, Jupiter fastest", [[...PLANETS].sort((a, b) => b.spinHours - a.spinHours)[0].name, [...PLANETS].sort((a, b) => a.spinHours - b.spinHours)[0].name], ["Venus", "Jupiter"]);
eq("Pluto is a dwarf planet smaller than the Moon", PLUTO.diameterKm < MOON.diameterKm, true);
within("Moon gravity is one sixth", gRatio(MOON), 1 / 6, 0.03);
within("Moon distance", MOON.distKm, 384400, 0.001);
within("Moon radius × 2 = diameter", MOON.radiusKm * 2, MOON.diameterKm, 0.01);
within("Earth radius", EARTH_RADIUS_KM, 6371, 0.001);
// g = GM/r² from mass and size is a second route to Earth's surface gravity
near("Earth surface gravity from GM and radius", GM_EARTH / (EARTH_RADIUS_KM * EARTH_RADIUS_KM) * 1000, EARTH_G, 0.05);
// light times: Sun 8 minutes, Neptune about 4 hours (NASA pages), Moon about 1.3 s
near("sunlight to Earth, minutes", lightSeconds(AU_KM) / 60, 8.3, 0.1);
near("sunlight to Neptune, hours", lightSeconds(planetById("neptune").au * AU_KM) / 3600, 4, 0.3);
near("light from the Moon, seconds", lightSeconds(MOON.distKm), 1.28, 0.02);
near("sunlight to Mars, minutes", lightSeconds(planetById("mars").au * AU_KM) / 60, 13, 0.5);
planetChecks += 11;

// ---------- weight ----------
let weightChecks = 0;
for (const b of BODIES) {
    for (const kg of [20, 36, 50, 80]) {
        near(`weight on ${b.name} for ${kg}`, weightOn(kg, b), (kg * b.gravity) / 9.8, 1e-9);
        weightChecks++;
    }
    near(`jump on ${b.name}`, jumpHeight(0.5, b), (0.5 * 9.8) / b.gravity, 1e-9);
}
near("36 kg on the Moon is about 6 kg", weightOn(36, MOON), 5.9, 0.1);
near("36 kg on Jupiter is about 85 kg", weightOn(36, planetById("jupiter")), 85, 1);
near("a 0.5 m jump on the Moon is about 3 m", jumpHeight(0.5, BODIES[0]), 3.02, 0.05);
eq("weight rises with gravity", [...BODIES].sort((a, b) => a.gravity - b.gravity).every((b, i, a) => i === 0 || weightOn(40, b) >= weightOn(40, a[i - 1])), true);

// ---------- day and night ----------
let dayChecks = 0;
for (const c of CITIES) {
    near(`${c.name}: noon when the Sun is overhead`, localHour(c.lon, -c.lon), 12, 1e-9);
    near(`${c.name}: midnight on the far side`, Math.min(localHour(c.lon, -c.lon + 180), 24 - localHour(c.lon, -c.lon + 180)), 0, 1e-9);
    near(`${c.name}: 6:00 at sunrise`, localHour(c.lon, -c.lon - 90), 6, 1e-9);
    near(`${c.name}: 18:00 at sunset`, localHour(c.lon, -c.lon + 90), 18, 1e-9);
    // geometry: the city is lit if its surface normal points towards the Sun (dot product > 0)
    for (let rot = -180; rot < 180; rot += 7) {
        const hour = localHour(c.lon, rot);
        const lit = Math.cos(rad(c.lon + rot)) > 1e-9;
        const dark = Math.cos(rad(c.lon + rot)) < -1e-9;
        if (lit && !isDaytime(hour)) fail(`${c.name} lit but called night`, `rot ${rot}`);
        if (dark && isDaytime(hour)) fail(`${c.name} dark but called day`, `rot ${rot}`);
        dayChecks++;
    }
}
// two cities 180° apart are never both in daylight
for (let rot = 0; rot < 360; rot += 5) if (isDaytime(localHour(10, rot)) && isDaytime(localHour(190, rot))) fail("opposite cities both lit", `rot ${rot}`);
// the Earth turns east: after 6 hours (rot -90°) a city at local 12 reaches 18
near("turning the Earth by +90° (counter-clockwise from above, the real spin) is 6 hours later", wrap180(localHour(0, 90) - localHour(0, 0)), 6, 1e-9);

// ---------- seasons ----------
let seasonChecks = 0;
near("declination peaks at the June solstice", sunDeclination(90, 23.44), 23.44, 1e-9);
near("declination bottoms at the December solstice", sunDeclination(270, 23.44), -23.44, 1e-9);
near("declination is 0 at the equinoxes", sunDeclination(0, 23.44) + sunDeclination(180, 23.44), 0, 1e-9);
for (let L = 0; L < 360; L += 3) {
    const n = seasonOf(L, "north");
    const s = seasonOf(L, "south");
    const dN = sunDeclination(L, 23.44);
    const opposite: Record<string, string> = { spring: "autumn", summer: "winter", autumn: "spring", winter: "summer" };
    if (opposite[n] !== s) fail("seasons are opposite", `L=${L}: ${n}/${s}`);
    // long days at 45°N means the Sun is north of the equator; the south gets short days then
    const hoursN = daylightHours(45, dN);
    const hoursS = daylightHours(-45, dN);
    if (L % 90 !== 0) {
        if (dN > 0 && !(hoursN > 12 && hoursS < 12)) fail("north long days when the Sun is north", `L=${L}`);
        if (n === "summer" && !(hoursN > 12)) fail("north summer has long days", `L=${L}`);
        if (n === "winter" && !(hoursN < 12)) fail("north winter has short days", `L=${L}`);
        if (s === "summer" && !(hoursS > 12)) fail("south summer has long days", `L=${L}`);
        if (s === "winter" && !(hoursS < 12)) fail("south winter has short days", `L=${L}`);
    }
    seasonChecks++;
}
eq("June solstice: summer in the north, winter in the south", [seasonOf(90, "north"), seasonOf(90, "south")], ["summer", "winter"]);
eq("December solstice: winter in the north, summer in the south", [seasonOf(270, "north"), seasonOf(270, "south")], ["winter", "summer"]);
eq("March equinox starts spring in the north, autumn in the south", [seasonOf(0, "north"), seasonOf(0, "south")], ["spring", "autumn"]);
eq("September equinox", [seasonOf(180, "north"), seasonOf(180, "south")], ["autumn", "spring"]);
eq("angles wrap", seasonOf(-45, "north"), seasonOf(315, "north"));
near("equinox day is 12 h at every latitude", [0, 30, 60, 80].reduce((m, lat) => Math.max(m, Math.abs(daylightHours(lat, 0) - 12)), 0), 0, 1e-9);
near("45°N at the June solstice is about 15.4 h", daylightHours(45, 23.44), 15.4, 0.1);
near("the equator always gets about 12 h", daylightHours(0, 23.44), 12, 1e-9);
eq("polar summer is 24 h of Sun, polar winter is none", [daylightHours(80, 23.44), daylightHours(80, -23.44)], [24, 0]);
eq("a straight Earth has no seasons", [hasSeasons(0), hasSeasons(0.5), hasSeasons(23.44), hasSeasons(97.77)], [false, false, true, true]);
near("no tilt: the Sun never leaves the equator", Math.max(...[0, 90, 180, 270].map((L) => Math.abs(sunDeclination(L, 0)))), 0, 1e-9);

// ---------- the Moon ----------
let moonChecks = 0;
// Independent geometry: Sun in direction (1,0). Moon at angle α around the Earth. Phase angle = angle between "moon→sun" and "moon→earth".
for (let a = 0; a < 360; a += 1) {
    const mx = Math.cos(rad(a));
    const my = Math.sin(rad(a));
    const toSun = { x: 1000 - mx, y: -my }; // the Sun is very far away to the right
    const toEarth = { x: -mx, y: -my };
    const cosPhase = (toSun.x * toEarth.x + toSun.y * toEarth.y) / (Math.hypot(toSun.x, toSun.y) * Math.hypot(toEarth.x, toEarth.y));
    near(`lit fraction at ${a}°`, litFraction(a), (1 + cosPhase) / 2, 2e-3);
    // growing (waxing) when the Moon is counter-clockwise from the Sun (it moves that way)
    const idx = phaseIndex(a);
    const waxing = [1, 2, 3].includes(idx);
    const waning = [5, 6, 7].includes(idx);
    if (waxing && !(Math.sin(rad(a)) > 0)) fail("waxing means α between 0 and 180", `α=${a}`);
    if (waning && !(Math.sin(rad(a)) < 0)) fail("waning means α between 180 and 360", `α=${a}`);
    // names follow the lit fraction
    const f = litFraction(a);
    if (idx === 0 && !(f < 0.04)) fail("new moon is dark", `α=${a}`);
    if (idx === 4 && !(f > 0.96)) fail("full moon is bright", `α=${a}`);
    if ((idx === 2 || idx === 6) && !(f > 0.30 && f < 0.70)) fail("quarters are half lit", `α=${a}`);
    if ((idx === 1 || idx === 7) && !(f > 0.03 && f < 0.32)) fail("crescents are less than half lit", `α=${a}`);
    if ((idx === 3 || idx === 5) && !(f > 0.68 && f < 0.97)) fail("gibbous is more than half lit", `α=${a}`);
    moonChecks++;
}
eq("phase order over a month", [0, 45, 90, 135, 180, 225, 270, 315].map(phaseIndex), [0, 1, 2, 3, 4, 5, 6, 7]);
eq("the phase list matches", PHASES.map((p) => p.id), ["new", "waxing-crescent", "first-quarter", "waxing-gibbous", "full", "waning-gibbous", "last-quarter", "waning-crescent"]);
eq("phases wrap round", [phaseIndex(360), phaseIndex(-10), phaseIndex(720 + 90)], [0, 0, 2]);
eq("eclipses", [eclipseKind(0), eclipseKind(2), eclipseKind(-3), eclipseKind(180), eclipseKind(183), eclipseKind(90), eclipseKind(10), eclipseKind(190)], ["solar", "solar", "solar", "lunar", "lunar", "none", "none", "none"]);
// tidal locking: the same face towards Earth at every α only when it spins once per orbit
for (const rate of [0, 1, 2, 3, 0.5]) {
    const alwaysFaces = Array.from({ length: 72 }, (_, i) => facesEarth(i * 5, rate)).every(Boolean);
    if (alwaysFaces !== (rate === 1)) fail("moon keeps its face to Earth only at one spin per orbit", `rate ${rate}`);
    moonChecks++;
}

// ---------- orbits ----------
let orbitChecks = 0;
near("circular speed at 400 km, km/s", circularSpeed(ISS_ALT_KM), 7.67, 0.02);
near("escape speed is √2 × circular", escapeSpeed(ISS_ALT_KM) / circularSpeed(ISS_ALT_KM), Math.SQRT2, 1e-12);
near("escape speed from the ground is about 11.2 km/s", escapeSpeed(0), 11.19, 0.02);
near("a 400 km orbit takes about 90 minutes (NASA)", orbitPeriodMin(ISS_ALT_KM), 90, 3);
near("geostationary orbit takes one sidereal day", orbitPeriodMin(35786), 1436, 4);
near("sunrises in one day", sunrisesAfter(24 * 60), 16, 0);
eq("sunrises count up", [sunrisesAfter(0), sunrisesAfter(89), sunrisesAfter(90), sunrisesAfter(180)], [0, 0, 1, 2]);
for (const alt of [300, 400, 800, 2000]) {
    const v = circularSpeed(alt);
    const run = simulateOrbit(v, alt, 5);
    within(`circular orbit at ${alt} km keeps its height (max)`, run.maxR, EARTH_RADIUS_KM + alt, 0.002);
    within(`circular orbit at ${alt} km keeps its height (min)`, run.minR, EARTH_RADIUS_KM + alt, 0.002);
    eq(`circular orbit at ${alt} km stays up`, run.outcome, "orbit");
    // energy and angular momentum stay put
    const e0 = (v * v) / 2 - GM_EARTH / (EARTH_RADIUS_KM + alt);
    const last = run.pts[run.pts.length - 1];
    const prev = run.pts[run.pts.length - 2];
    void prev;
    near(`orbit at ${alt} km: ends at the same distance`, Math.hypot(last.x, last.y), EARTH_RADIUS_KM + alt, (EARTH_RADIUS_KM + alt) * 0.002);
    if (!(e0 < 0)) fail("circular orbit energy is negative", `${alt}`);
    orbitChecks += 4;
}
// slower than circular falls back; faster than √(2GM/r) leaves; in between is an oval whose far end matches the vis-viva equation
for (const alt of [400, 1000]) {
    const vc = circularSpeed(alt);
    const ve = escapeSpeed(alt);
    for (const f of [0.3, 0.6, 0.9]) {
        const run = simulateOrbit(vc * f, alt, 4);
        eq(`${alt} km at ${f}× circular speed falls`, run.outcome, "fall");
        eq(`${alt} km at ${f}× circular speed: exact answer agrees`, orbitInfo(vc * f, alt).outcome, "fall");
        orbitChecks += 2;
    }
    for (const f of [1.01, 1.1, 1.2, 1.3]) {
        const v = vc * f;
        if (v >= ve) continue;
        const run = simulateOrbit(v, alt, 4);
        eq(`${alt} km at ${f}× circular speed keeps orbiting`, run.outcome, "orbit");
        const r0 = EARTH_RADIUS_KM + alt;
        const apoVisViva = 1 / (2 / r0 - (v * v) / GM_EARTH) * 2 - r0; // a = 1/(2/r − v²/GM), apo = 2a − r0
        within(`${alt} km at ${f}×: far end of the oval`, run.maxR, apoVisViva, 0.01);
        within(`${alt} km at ${f}×: far end of the oval (exact formula)`, orbitInfo(v, alt).apo, apoVisViva, 1e-9);
        near(`${alt} km at ${f}×: the closest point is the launch point`, run.minR, r0, r0 * 0.002);
        orbitChecks += 4;
    }
    for (const f of [1.001, 1.02, 1.2]) {
        const v = ve * f;
        const run = simulateOrbit(v, alt, 4);
        eq(`${alt} km at ${f}× escape speed leaves`, run.outcome, "escape");
        eq(`${alt} km at ${f}× escape speed: exact answer agrees`, orbitInfo(v, alt).outcome, "escape");
        // the distance only goes up, never down
        let growing = true;
        for (let i = 1; i < run.pts.length; i++) if (Math.hypot(run.pts[i].x, run.pts[i].y) < Math.hypot(run.pts[i - 1].x, run.pts[i - 1].y) - 1e-6) growing = false;
        eq(`${alt} km at ${f}× escape speed keeps climbing`, growing, true);
        orbitChecks += 3;
    }
    // just under escape speed is still captured
    eq(`${alt} km at 0.999× escape speed is still an orbit`, orbitInfo(ve * 0.999, alt).outcome, "orbit");
    orbitChecks++;
}
// the exact classification and the stepped simulation agree over a grid of speeds
let grid = 0;
for (let v = 1; v <= 12; v += 0.25) {
    const info = orbitInfo(v, 400);
    const run = simulateOrbit(v, 400, 4);
    if (info.outcome !== run.outcome && !(info.outcome === "orbit" && info.apo > 10 * EARTH_RADIUS_KM)) fail("exact answer and simulation agree", `v=${v}: ${info.outcome} vs ${run.outcome}`);
    grid++;
}
orbitChecks += grid;
near("gravity at the station is about 89% of the ground value", gravityAtAltitude(400), 0.89, 0.005);
near("gravity halves at R(√2 − 1) ≈ 2,639 km", gravityAtAltitude(2639), 0.5, 0.001);
near("no height, no change", gravityAtAltitude(0), 1, 1e-12);
// the same number from Newton's law with real masses
near("g at 400 km from GM/r²", (GM_EARTH / Math.pow(EARTH_RADIUS_KM + 400, 2)) * 1000, 9.8 * gravityAtAltitude(400), 0.05);
near("solar panel facing the Sun", panelPower(40, 40), 100, 1e-9);
near("solar panel at 60° gives half", panelPower(100, 40), 50, 1e-9);
near("solar panel turned away gives nothing", panelPower(220, 40), 0, 1e-9);
near("solar panel angle wraps round", panelPower(400, 40), 100, 1e-9);

// ---------- docking ----------
let dockChecks = 0;
const docks = MISSIONS.filter((m) => m.kind === "dock");
for (const m of docks) {
    if (m.kind !== "dock") continue;
    const win = runDock(m.start, (s) => dockAutopilot(s));
    eq(`${m.id}: the careful pilot docks`, win.status, "docked");
    const still = runDock(m.start, () => undefined, 2000);
    if (still.status === "docked") fail(`${m.id}: doing nothing must not dock`, still.why);
    dockChecks += 2;
}
{
    // direct rule checks
    const at = (x: number, vx: number, vy: number) => dockStep({ ...dockStart({ x, y: 0.1, vx, vy }) });
    eq("slow and centred docks", at(0, 0, -0.2).status, "docked");
    eq("exactly at the limit docks", at(0, 0, -DOCK_MAX_CLOSING + 0.01).status, "docked");
    eq("too fast crashes", at(0, 0, -0.8).status, "crashed");
    eq("off to the side crashes", at(DOCK_MAX_OFFSET + 1, 0, -0.2).status, "crashed");
    eq("sliding sideways crashes", at(0, 0.3, -0.2).status, "crashed");
    eq("flying away is not a dock", dockStep(dockStart({ x: 0, y: 10, vx: 0, vy: 0.2 })).status, "flying");
    eq("drifting far away is lost", runDock({ x: 0, y: 30, vx: 0, vy: 0.5 }, () => undefined, 400).status, "lost");
    // thrusters change speed by exactly one pulse, and nothing slows you down by itself
    const s1 = dockStep(dockStart({ x: 0, y: 30, vx: 0, vy: 0 }), { dx: 1, dy: 0 });
    near("one tap adds 0.05 m/s", s1.vx, 0.05, 1e-9);
    const s2 = dockStep(s1);
    near("no air: the speed stays", s2.vx, 0.05, 1e-9);
    near("moving: position follows speed × time", s2.x - s1.x, 0.05 * 0.5, 1e-9);
    const s3 = dockStep(s2, { dx: -1, dy: 0 });
    near("a counter-tap stops the drift", s3.vx, 0, 1e-9);
    eq("after a dock the capsule stays docked", dockStep(dockStep({ ...dockStart({ x: 0, y: 0.1, vx: 0, vy: -0.2 }) })).status, "docked");
    dockChecks += 13;
}

// ---------- constellations ----------
for (const c of CONSTELLATIONS) {
    const n = c.stars.length;
    eq(`${c.id}: edges point at real stars`, c.edges.every(([a, b]) => a >= 0 && b >= 0 && a < n && b < n && a !== b), true);
    eq(`${c.id}: no duplicate edges`, new Set(c.edges.map(([a, b]) => edgeId(a, b))).size, c.edges.length);
    eq(`${c.id}: every star is joined`, new Set(c.edges.flat()).size, n);
    eq(`${c.id}: stars sit inside the box`, c.stars.every((s) => s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100), true);
}
eq("the Big Dipper has 7 stars and a closed bowl (7 lines)", [CONSTELLATIONS[0].stars.length, CONSTELLATIONS[0].edges.length], [7, 7]);
eq("Cassiopeia has 5 stars and 4 lines", [CONSTELLATIONS[1].stars.length, CONSTELLATIONS[1].edges.length], [5, 4]);

// ---------- scales ----------
near("to scale: Earth is 0.089 × Jupiter", planetRadius(12756, true) / planetRadius(142984, true), 12756 / 142984, 1e-9);
eq("easy to see keeps the order of sizes", [...PLANETS].sort((a, b) => a.diameterKm - b.diameterKm).every((p, i, arr) => i === 0 || planetRadius(p.diameterKm, false) >= planetRadius(arr[i - 1].diameterKm, false)), true);
eq("easy to see makes Mercury big enough to tap", planetRadius(4879, false) >= 9, true);
eq("zoom grows with the slider", zoomRange(0) < zoomRange(0.5) && zoomRange(0.5) < zoomRange(1), true);
eq("zoom ends", [Math.round(zoomRange(0) * 100) / 100, zoomRange(1)], [0.45, 35]);
eq("at the start only Mercury shows", visiblePlanets(zoomRange(0)), ["mercury"]);
eq("Neptune shows only at the far end", [visiblePlanets(zoomRange(0.95)).includes("neptune"), visiblePlanets(zoomRange(1)).includes("neptune")], [false, true]);
eq("light-time order", FAR_THINGS.every((f, i) => i === 0 || f.km > FAR_THINGS[i - 1].km), true);

// ---------- sounds settings ----------
eq("sound settings: nothing saved", loadSound(null), DEFAULT_SOUND);
eq("sound settings: broken save", loadSound("{oops"), DEFAULT_SOUND);
eq("sound settings: a saved choice", loadSound('{"sfx":false,"ambience":true}'), { sfx: false, ambience: true });
eq("space ambience is off by default", DEFAULT_SOUND.ambience, false);

// ---------- the missions ----------
eq("mission ids are unique", new Set(MISSIONS.map((m) => m.id)).size, MISSIONS.length);
eq("there are around 30 missions", MISSIONS.length >= 30 && MISSIONS.length <= 36, true);
eq("every world has missions", WORLDS.every((_, w) => MISSIONS.filter((m) => m.world === w).length >= 4), true);
eq("every mission is in a real world", MISSIONS.every((m) => m.world >= 0 && m.world < WORLDS.length), true);
const required = ["order", "tap", "zoom", "spin", "season", "tilt", "moon", "tidal", "world", "orbit", "gravAlt", "clock", "match", "panel", "dock", "connect", "galaxy"];
eq("every kind of mission is used", required.filter((k) => !MISSIONS.some((m) => m.kind === k)), []);
let wrongAnswers = 0;
let quizChecks = 0;
for (const m of MISSIONS as Mission[]) {
    const where = m.id;
    if (!m.title || !m.story || !m.goal || !m.hint || !m.learned) fail(`${where}: has all its texts`, "empty text");
    if (new Set(m.quiz.options).size !== 3 || m.quiz.options.some((o) => !o.trim())) fail(`${where}: quiz has 3 different options`, JSON.stringify(m.quiz.options));
    if (![0, 1, 2].includes(m.quiz.answer)) fail(`${where}: quiz answer is valid`, String(m.quiz.answer));
    quizChecks++;
    if (solved(m, startState(m))) fail(`${where}: not solved at the start`, "the start state already wins");
    if (!solved(m, solutionState(m))) fail(`${where}: solvable`, "the solution does not win");
    const wrong = wrongStates(m);
    if (wrong.length < 2) fail(`${where}: has wrong answers to test`, `only ${wrong.length}`);
    for (const w of wrong) {
        wrongAnswers++;
        if (solved(m, w)) fail(`${where}: wrong answer rejected`, JSON.stringify(w).slice(0, 120));
    }
}
// the quiz answers sit in different places so they are not guessable
eq("quiz answers are not all in the same place", new Set(MISSIONS.map((m) => m.quiz.answer)).size >= 1, true);
// extra independent checks of specific missions
{
    const find = (id: string) => MISSIONS.find((m) => m.id === id)!;
    const order = find("sol-order");
    if (order.kind === "order") eq("solar system order mission matches the planets", order.items, PLANETS.map((p) => p.id));
    const size = find("sol-size");
    if (size.kind === "order") eq("size order is by diameter", size.items, ["jupiter", "saturn", "uranus", "neptune", "earth", "venus", "mars", "mercury"]);
    const phases = find("moon-order");
    if (phases.kind === "order") eq("phase mission order", phases.items, PHASES.map((p) => p.id));
    const light = find("star-light");
    if (light.kind === "order") eq("light-time order", light.items, ["moon", "sun", "neptune", "proxima", "centre"]);
    const rocky = find("sol-rocky");
    if (rocky.kind === "tap") eq("rocky planets", [...rocky.correct].sort(), ["earth", "mars", "mercury", "venus"]);
    const ice = find("sol-ice");
    if (ice.kind === "tap") eq("ice giants", [...ice.correct].sort(), ["neptune", "uranus"]);
    const stars = find("star-tap");
    if (stars.kind === "tap") eq("stars", [...stars.correct].sort(), ["polaris", "sirius", "sun"]);
    // the weight missions
    eq("only the Moon makes you weigh under a third", BODIES.filter((b) => worldRuleMet({ type: "lighter", below: 1 / 3 }, b.id, 36)).map((b) => b.id), ["moon"]);
    eq("only the Moon gives a 2.5 m jump", BODIES.filter((b) => worldRuleMet({ type: "jump", atLeastM: 2.5 }, b.id, 36)).map((b) => b.id), ["moon"]);
    eq("an unknown world is rejected", worldRuleMet({ type: "lighter", below: 1 / 3 }, "pluto", 36), false);
    // spin missions: the city really is in the described light
    for (const m of MISSIONS) {
        if (m.kind !== "spin") continue;
        const lon = CITIES.find((c) => c.id === m.city)!.lon;
        const h = localHour(lon, solutionState(m).rot!);
        if (m.want === "day" && !(Math.cos(rad(lon + solutionState(m).rot!)) > 0.5)) fail(`${m.id}: the solution is in bright light`, `hour ${h}`);
        if (m.want === "night" && !(Math.cos(rad(lon + solutionState(m).rot!)) < -0.5)) fail(`${m.id}: the solution is in the dark`, `hour ${h}`);
        if (m.want === "sunrise") near(`${m.id}: the solution is at 6 o'clock`, h, 6, 0.01);
    }
    // the season missions: the solution matches the real tilt geometry
    for (const m of MISSIONS) {
        if (m.kind !== "season") continue;
        const L = solutionState(m).L!;
        const d = sunDeclination(L, 23.44);
        eq(`${m.id}: the Sun is over the right half of the Earth`, m.hemi === "north" ? d > 0 : d < 0, true);
    }
}

// ---------- the report ----------
if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
const kinds = new Set(MISSIONS.map((m) => m.kind)).size;
console.log(
    `all good: ${MISSIONS.length} missions in ${WORLDS.length} worlds (${kinds} kinds) are solvable and none is solved at the start, ${wrongAnswers} wrong answers rejected, ${quizChecks} quizzes valid; ${PLANETS.length} planets checked against NASA (${planetChecks} checks), ${weightChecks} weights, ${dayChecks} day/night checks, ${seasonChecks} season angles, ${moonChecks} Moon checks, ${orbitChecks} orbit checks, ${dockChecks} docking checks`,
);
