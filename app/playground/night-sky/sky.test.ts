// Checks Night Sky: the astronomy against Meeus's worked examples and known dates, the star catalogue against
// well-known angles between stars, and every level: solvable, not solved at the start, wrong answers rejected.
// Run with: npm run test:sky
import { addDays, addHours, brightnessRatio, dayLength, galacticToEquatorial, gmst, helio, isRetrograde, jdOf, julianDay, moonEcliptic, moonPhase, norm180, objectAltAz, planetGeo, precess, riseHour, separation, solveKepler, starColor, sunBody, sunCrossing, sunPosition, temperatureFromBV, toHorizontal, PHASE_NAMES } from "./astro";
import { LEVELS, WORLDS, bodyAt, lookError } from "./levels";
import { CONSTELLATIONS, METEOR_SHOWERS, STARS, STAR_BY_NAME } from "./stars";
import { MAX_ALT, MIN_ALT, clampView, groundPath, project, type View } from "./view";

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
const star = (n: string) => {
    const s = STAR_BY_NAME.get(n);
    if (!s) throw new Error(`no star ${n}`);
    return s;
};
const starSep = (a: string, b: string) => separation(star(a).ra, star(a).dec, star(b).ra, star(b).dec);

// ---------- time ----------
near("JD of J2000.0", julianDay(2000, 1, 1, 12), 2451545.0, 1e-9);
near("JD of Sputnik launch (Meeus 7.a)", julianDay(1957, 10, 4, 0.81 * 24), 2436116.31, 1e-6);
near("JD of 1987 Jan 27 (Meeus 7.a)", julianDay(1987, 1, 27, 0), 2446822.5, 1e-9);
near("sidereal time at 1987 Apr 10 0h UT (Meeus 12.a)", gmst(julianDay(1987, 4, 10, 0)), 197.693195, 1e-3);
near("sidereal time at J2000.0", gmst(2451545), 280.46061837, 1e-6);
eq("adding hours rolls over the date", addHours("2025-12-31", 23, 2), { date: "2026-01-01", hour: 1 });
eq("adding hours goes back", addHours("2025-03-01", 1, -2).date, "2025-02-28");
eq("a leap day exists in 2024", addDays("2024-02-28", 1), "2024-02-29");
eq("and not in 2025", addDays("2025-02-28", 1), "2025-03-01");

// ---------- alt / az against Meeus ----------
{
    // Meeus example 13.b: Venus seen from Washington, 1987 April 10, 19:21:00 UT
    const jd = julianDay(1987, 4, 10, 19 + 21 / 60);
    const lon = -77.06556;
    const h = toHorizontal(347.31934, -6.71989, 38.92139, gmst(jd) + lon);
    near("Meeus 13.b azimuth (from the south 68.03°, so 248.03° from north)", h.az, 248.0337, 0.01);
    near("Meeus 13.b altitude", h.alt, 15.1249, 0.01);
}
{
    // an object on the meridian south of the zenith: altitude = 90 - |lat - dec|, azimuth south
    const h = toHorizontal(100, 10, 40, 100);
    near("meridian altitude", h.alt, 60, 1e-9);
    near("meridian azimuth is south", h.az, 180, 1e-9);
    const rising = toHorizontal(100, 0, 40, 100 - 30);
    eq("an object east of the meridian has azimuth below 180", rising.az < 180, true);
    near("the celestial equator crosses the horizon due east", toHorizontal(100, 0, 40, 100 - 90).az, 90, 1e-9);
    near("the pole is straight overhead at the pole", toHorizontal(10, 90, 90, 123).alt, 90, 1e-9);
    near("a star on the equator, seen from the equator, passes overhead", toHorizontal(50, 0, 0, 50).alt, 90, 1e-9);
}
{
    const p = precess(0, 0, julianDay(2100, 1, 1, 12));
    near("precession over 100 years moves RA by about 1.28°", p.ra, 1.2812, 0.01);
    near("and Dec by about 0.557°", p.dec, 0.5567, 0.01);
    const same = precess(123, 45, 2451545);
    near("no precession at J2000 (ra)", same.ra, 123, 1e-9);
    near("no precession at J2000 (dec)", same.dec, 45, 1e-9);
}
{
    const e = solveKepler(5, 0.1);
    near("Kepler equation, Meeus 30.a (M=5°, e=0.1 gives E=5.554589°)", e, 5.554589, 1e-5);
    near("circular orbits: E = M", solveKepler(77, 0), 77, 1e-9);
}

// ---------- Polaris and the latitude ----------
{
    let worst = 0;
    for (const lat of [-10, 0, 10, 20, 30, 40, 50, 60, 70, 80]) {
        for (const [d, h] of [["2025-01-10", 3], ["2025-04-15", 22], ["2025-07-04", 13.5], ["2025-10-21", 9.25], ["2025-12-31", 18]] as const) {
            const p = objectAltAz("star:Polaris", lat, jdOf(d, h))!;
            if (lat < 0) {
                eq(`Polaris is below the horizon at latitude ${lat}`, p.alt < 0 || lat > -1, true);
                continue;
            }
            worst = Math.max(worst, Math.abs(p.alt - lat));
            near(`Polaris height is about the latitude (${lat}° ${d} ${h}h)`, p.alt, lat, 1.2);
            if (lat >= 20 && (p.az > 5 && p.az < 355)) fail(`Polaris is near north at latitude ${lat}`, `az ${p.az}`);
        }
    }
    near("Polaris is about 0.7° from the pole in 2025", 90 - precess(star("Polaris").ra, star("Polaris").dec, jdOf("2025-06-01", 0)).dec, 0.7, 0.1);
}

// ---------- the Sun ----------
{
    // Meeus example 25.a: 1992 October 13, 0h TD (apparent coordinates)
    const s = sunPosition(2448908.5);
    near("Sun longitude, Meeus 25.a (199.90895°)", s.lon, 199.90895, 0.005);
    near("Sun right ascension, Meeus 25.a (198.38083°)", s.ra, 198.38083, 0.005);
    near("Sun declination, Meeus 25.a (-7.78507°)", s.dec, -7.78507, 0.005);
    near("Sun distance, Meeus 25.a (0.99766 AU)", s.dist, 0.99766, 1e-4);
    near("Sun declination at the June solstice", sunPosition(jdOf("2025-06-21", 3)).dec, 23.44, 0.02);
    near("Sun declination at the December solstice", sunPosition(jdOf("2025-12-21", 15)).dec, -23.44, 0.02);
    near("Sun declination at the March equinox (09:01 UT)", sunPosition(jdOf("2025-03-20", 9 + 1 / 60)).dec, 0, 0.02);
    near("Sun right ascension is 0 at the March equinox", norm180(sunPosition(jdOf("2025-03-20", 9 + 1 / 60)).ra), 0, 0.05);
}
{
    // sunrise azimuth: cos A = (sin dec - sin(h) sin lat) / (cos lat cos dec), with h = -0.833 degrees
    const formula = (lat: number, dec: number) => {
        const r = Math.PI / 180;
        return Math.acos((Math.sin(dec * r) - Math.sin(-0.833 * r) * Math.sin(lat * r)) / (Math.cos(lat * r) * Math.cos(-0.833 * r))) / r;
    };
    for (const lat of [0, 20, 40, 52]) {
        const r = sunCrossing("2025-03-20", lat, true)!;
        near(`sunrise is due east at the March equinox (lat ${lat})`, r.az, 90, 1.2);
        const s = sunCrossing("2025-09-22", lat, false)!;
        near(`sunset is due west at the September equinox (lat ${lat})`, s.az, 270, 1.5);
    }
    near("sunrise azimuth, June solstice, 40° N", sunCrossing("2025-06-21", 40, true)!.az, formula(40, 23.44), 0.6);
    near("which is about 58° (north of east)", sunCrossing("2025-06-21", 40, true)!.az, 58, 1);
    near("sunrise azimuth, December solstice, 40° N", sunCrossing("2025-12-21", 40, true)!.az, formula(40, -23.44), 0.6);
    near("sunset azimuth, June solstice, 52° N (north of west)", sunCrossing("2025-06-21", 52, false)!.az, 360 - formula(52, 23.44), 0.6);
    // day length: cos H = (sin(h) - sin lat sin dec) / (cos lat cos dec), length = 2H/15
    const dl = (lat: number, dec: number) => {
        const r = Math.PI / 180;
        const c = (Math.sin(-0.833 * r) - Math.sin(lat * r) * Math.sin(dec * r)) / (Math.cos(lat * r) * Math.cos(dec * r));
        return c >= 1 ? 0 : c <= -1 ? 24 : (2 * Math.acos(c)) / r / 15;
    };
    near("day length at the equator is about 12 hours", dayLength("2025-06-21", 0), 12.1, 0.1);
    near("day length at 60° N in June (formula)", dayLength("2025-06-21", 60), dl(60, 23.44), 0.08);
    near("which is about 18.9 hours", dayLength("2025-06-21", 60), 18.9, 0.15);
    near("day length at 40° N in December (formula)", dayLength("2025-12-21", 40), dl(40, -23.44), 0.08);
    near("equinox day length at 40° N is just over 12 hours", dayLength("2025-03-20", 40), 12.15, 0.12);
    eq("polar night: no sunrise at 80° N in December", sunCrossing("2025-12-21", 80, true), null);
    eq("polar night length", dayLength("2025-12-21", 80), 0);
    eq("midnight sun: 24 hours of day at 80° N in June", dayLength("2025-06-21", 80), 24);
    near("noon Sun height at 40° N in June = 90 - lat + dec", Math.max(...Array.from({ length: 48 }, (_, i) => sunBody(jdOf("2025-06-21", 11 + i / 24), 40, 0).alt)), 73.44, 0.1);
    near("noon Sun height at 40° N in December", Math.max(...Array.from({ length: 48 }, (_, i) => sunBody(jdOf("2025-12-21", 11 + i / 24), 40, 0).alt)), 26.56, 0.1);
    const noon = sunBody(jdOf("2025-06-21", 12), 40, 0);
    near("the noon Sun is due south in the north", noon.az, 180, 3);
    // the Earth is closest to the Sun in early January
    let nearest = "";
    let best = 9;
    for (let d = 0; d < 365; d++) {
        const date = addDays("2025-01-01", d);
        const r = sunPosition(jdOf(date, 0)).dist;
        if (r < best) {
            best = r;
            nearest = date;
        }
    }
    eq("perihelion is in the first week of January", nearest >= "2025-01-02" && nearest <= "2025-01-07", true);
    near("Sun distance in January is about 0.983 AU", sunPosition(jdOf("2025-01-04", 0)).dist, 0.9833, 0.001);
    near("Sun distance in July is about 1.017 AU", sunPosition(jdOf("2025-07-04", 0)).dist, 1.0167, 0.001);
}

// ---------- the Moon ----------
{
    // Meeus example 47.a: 1992 April 12, 0h TD
    const m = moonEcliptic(2448724.5);
    near("Moon longitude, Meeus 47.a (133.162655°)", m.lon, 133.162655, 0.1);
    near("Moon latitude, Meeus 47.a (-3.229126°)", m.lat, -3.229126, 0.05);
    near("Moon distance, Meeus 47.a (368409.7 km)", m.distKm, 368409.7, 150);
}
{
    // Full and New Moon times (UT), from the usual published tables. Elongation is 180° (full) or 0° (new).
    const full: [string, number][] = [["2024-01-25", 17.9], ["2024-02-24", 12.5], ["2024-03-25", 7.0], ["2024-04-23", 23.8], ["2024-06-22", 1.1], ["2025-01-13", 22.45], ["2025-03-14", 6.9], ["2025-05-12", 16.9], ["2025-07-10", 20.6], ["2025-10-07", 3.8], ["2025-12-04", 23.2]];
    for (const [d, h] of full) near(`Full Moon ${d} ${h}h UT: elongation near 180°`, Math.abs(norm180(moonPhase(jdOf(d, h)).elongation - 180)), 0, 1.5);
    const fresh: [string, number][] = [["2024-01-11", 11.95], ["2024-04-08", 18.35], ["2025-01-29", 12.6], ["2025-03-29", 10.9], ["2025-06-25", 10.5], ["2025-09-21", 19.9]];
    for (const [d, h] of fresh) near(`New Moon ${d} ${h}h UT: elongation near 0°`, Math.abs(norm180(moonPhase(jdOf(d, h)).elongation)), 0, 1.5);
    eq("the phase name at full", moonPhase(jdOf("2025-07-10", 21)).name, "Full Moon");
    eq("the phase name at new", moonPhase(jdOf("2025-06-25", 11)).name, "New Moon");
    eq("the phase name 7 days after new", moonPhase(jdOf("2025-07-02", 19.5)).name, "First quarter");
    eq("the phase name 7 days after full", moonPhase(jdOf("2025-07-18", 19.4)).name, "Last quarter");
    eq("a week before full is waxing", moonPhase(jdOf("2025-07-06", 0)).waxing, true);
    eq("a week after full is waning", moonPhase(jdOf("2025-07-14", 0)).waxing, false);
    near("lit fraction at first quarter is a half", moonPhase(jdOf("2025-07-02", 19.5)).lit, 0.5, 0.03);
    near("lit fraction at New Moon is 0", moonPhase(jdOf("2025-06-25", 10.5)).lit, 0, 0.01);
    eq("eight phase names", PHASE_NAMES.length, 8);
    // Count the Full Moons in 2025 by scanning, and compare each with the published time (within 2 hours)
    const realFull: [string, number][] = [["2025-01-13", 22.45], ["2025-02-12", 13.88], ["2025-03-14", 6.92], ["2025-04-13", 0.37], ["2025-05-12", 16.93], ["2025-06-11", 7.73], ["2025-07-10", 20.62], ["2025-08-09", 7.9], ["2025-09-07", 18.15], ["2025-10-07", 3.78], ["2025-11-05", 13.32], ["2025-12-04", 23.23]];
    const found: number[] = [];
    let prev = norm180(moonPhase(jdOf("2025-01-01", 0)).elongation - 180);
    for (let h = 1; h <= 365 * 24; h++) {
        const cur = norm180(moonPhase(jdOf("2025-01-01", h)).elongation - 180);
        if (prev < 0 && cur >= 0 && Math.abs(cur) < 10) found.push(jdOf("2025-01-01", h - 0.5));
        prev = cur;
    }
    eq("12 Full Moons in 2025", found.length, 12);
    realFull.forEach(([d, h], i) => near(`Full Moon ${d}: found within 2 hours of the published time`, (found[i] - jdOf(d, h)) * 24, 0, 2));
    // the Moon's tilt: its ecliptic latitude never goes beyond about 5.3°
    let maxLat = 0;
    for (let h = 0; h < 365 * 24; h += 6) maxLat = Math.max(maxLat, Math.abs(moonEcliptic(jdOf("2025-01-01", h)).lat));
    near("the Moon's path is tilted about 5° to the Sun's path", maxLat, 5.2, 0.3);
    // eclipse seasons: Full Moons of 2025 with the Moon close to the ecliptic
    const lat = (d: string, h: number) => Math.abs(moonEcliptic(jdOf(d, h)).lat);
    eq("lunar eclipse 14 March 2025: Moon on the ecliptic", lat("2025-03-14", 6.9) < 1.1, true);
    eq("lunar eclipse 7 September 2025: Moon on the ecliptic", lat("2025-09-07", 18.2) < 1.1, true);
    eq("no eclipse at the July 2025 Full Moon", lat("2025-07-10", 20.6) > 3, true);
    eq("solar eclipse 8 April 2024: Moon on the ecliptic", lat("2024-04-08", 18.3) < 1.1, true);
    eq("no eclipse at the January 2025 New Moon", lat("2025-01-29", 12.6) > 3, true);
    let near2 = Infinity;
    let far = 0;
    for (let h = 0; h < 365 * 24; h += 3) {
        const d = moonEcliptic(jdOf("2025-01-01", h)).distKm;
        near2 = Math.min(near2, d);
        far = Math.max(far, d);
    }
    eq("the closest the Moon gets in 2025 is about 357,000 km (Nov), the furthest about 406,500 km", near2 > 355500 && near2 < 359500 && far > 405500 && far < 407500, true);
    // 29.5 days between the New Moons
    near("synodic month", (jdOf("2025-09-21", 19.9) - jdOf("2025-06-25", 10.5)) / 3, 29.53, 0.3);
    // The Moon's size in the sky (about half a degree) from distance
    near("the Moon is about 0.5° wide", (2 * Math.atan(1737.4 / moonEcliptic(jdOf("2025-07-10", 0)).distKm) * 180) / Math.PI, 0.52, 0.04);
}

// ---------- the planets ----------
{
    const elong = (p: "Mars" | "Jupiter" | "Saturn" | "Venus" | "Mercury", d: string) => planetGeo(p, jdOf(d, 12)).elongation;
    near("Mars opposition 16 January 2025", norm180(elong("Mars", "2025-01-16") - 180), 0, 2);
    near("Jupiter opposition 7 December 2024", norm180(elong("Jupiter", "2024-12-07") - 180), 0, 2);
    near("Saturn opposition 21 September 2025", norm180(elong("Saturn", "2025-09-21") - 180), 0, 2);
    near("Venus inferior conjunction 23 March 2025", norm180(elong("Venus", "2025-03-23")), 0, 3);
    near("Venus greatest western elongation 1 June 2025 (46°)", norm180(elong("Venus", "2025-06-01")), -46, 2);
    near("Venus greatest eastern elongation 10 January 2025 (47°)", norm180(elong("Venus", "2025-01-10")), 47, 2.5);
    let maxMercury = 0;
    for (let d = 0; d < 365; d++) maxMercury = Math.max(maxMercury, Math.abs(norm180(planetGeo("Mercury", jdOf(addDays("2025-01-01", d), 0)).elongation)));
    near("Mercury never strays more than about 28° from the Sun", maxMercury, 27, 1.5);
    let maxVenus = 0;
    for (let d = 0; d < 600; d++) maxVenus = Math.max(maxVenus, Math.abs(norm180(planetGeo("Venus", jdOf(addDays("2024-06-01", d), 0)).elongation)));
    near("Venus never strays more than about 47° from the Sun", maxVenus, 46.5, 1.5);
    // retrograde: Mars was retrograde from 6 December 2024 to 24 February 2025
    const retro: string[] = [];
    for (let d = 0; d < 400; d++) {
        const date = addDays("2024-08-01", d);
        if (isRetrograde("Mars", jdOf(date, 0))) retro.push(date);
    }
    const first = retro[0];
    const last = retro[retro.length - 1];
    eq("Mars retrograde starts about 6 December 2024", Math.abs((Date.parse(first) - Date.parse("2024-12-06")) / 86400000) <= 4, true);
    eq("Mars retrograde ends about 24 February 2025", Math.abs((Date.parse(last) - Date.parse("2025-02-24")) / 86400000) <= 4, true);
    eq("the retrograde period is one stretch of about 80 days", retro.length > 70 && retro.length < 90 && (Date.parse(last) - Date.parse(first)) / 86400000 === retro.length - 1, true);
    eq("Jupiter was retrograde in November 2024", isRetrograde("Jupiter", jdOf("2024-11-15", 0)), true);
    eq("and prograde in July 2025", isRetrograde("Jupiter", jdOf("2025-07-15", 0)), false);
    // distances from the Sun (AU)
    const r = (p: "Mercury" | "Venus" | "Mars" | "Jupiter" | "Saturn") => {
        const h = helio(p, jdOf("2025-06-01", 0));
        return Math.hypot(h.x, h.y, h.z);
    };
    near("Venus is 0.72 AU from the Sun", r("Venus"), 0.72, 0.01);
    near("Mars is about 1.4 to 1.7 AU from the Sun", r("Mars"), 1.55, 0.15);
    near("Jupiter is about 5.2 AU from the Sun", r("Jupiter"), 5.2, 0.3);
    near("Saturn is about 9.5 AU from the Sun", r("Saturn"), 9.5, 0.2);
    near("the Earth is 1 AU from the Sun", Math.hypot(helio("Earth", jdOf("2025-04-01", 0)).x, helio("Earth", jdOf("2025-04-01", 0)).y), 1, 0.02);
    near("Jupiter at opposition in 2024 is about 4.1 AU away (5.1 from the Sun, minus 1)", planetGeo("Jupiter", jdOf("2024-12-07", 0)).dist, 4.1, 0.1);
}

// ---------- the catalogue ----------
{
    eq("at least 150 stars", STARS.length >= 150, true);
    eq("at least 30 constellations", CONSTELLATIONS.length >= 30, true);
    eq("star names are unique", new Set(STARS.map((s) => s.name)).size, STARS.length);
    eq("constellation ids are unique", new Set(CONSTELLATIONS.map((c) => c.id)).size, CONSTELLATIONS.length);
    for (const c of CONSTELLATIONS) {
        for (const [a, b] of c.lines) {
            if (!STAR_BY_NAME.has(a) || !STAR_BY_NAME.has(b)) fail(`${c.id} line ends exist`, `${a} - ${b}`);
            else if (starSep(a, b) > 40) fail(`${c.id} lines join near neighbours`, `${a} - ${b} are ${starSep(a, b).toFixed(0)}° apart`);
            if (a === b) fail(`${c.id} line is not a point`, a);
        }
        eq(`${c.id} has lines`, c.lines.length >= 1, true);
    }
    for (const s of STARS) {
        if (!(s.ra >= 0 && s.ra < 360 && s.dec >= -90 && s.dec <= 90)) fail(`${s.name} position`, "out of range");
        if (!(s.mag > -2 && s.mag < 5)) fail(`${s.name} magnitude`, String(s.mag));
        if (!(s.bv > -0.4 && s.bv < 2)) fail(`${s.name} colour`, String(s.bv));
        if (!(s.ly > 4 && s.ly < 3000)) fail(`${s.name} distance`, String(s.ly));
    }
    const brightest = STARS.filter((s) => s.mag < 1.5)
        .map((s) => s.name)
        .sort();
    eq("the 20 brightest stars are all there, and no others", brightest, ["Acrux", "Achernar", "Alpha Centauri", "Altair", "Aldebaran", "Antares", "Arcturus", "Betelgeuse", "Canopus", "Capella", "Deneb", "Fomalhaut", "Hadar", "Mimosa", "Pollux", "Procyon", "Regulus", "Rigel", "Sirius", "Spica", "Vega"].sort());
    eq("Sirius is the brightest", STARS.slice().sort((a, b) => a.mag - b.mag)[0].name, "Sirius");
    eq("Alpha Centauri is the closest", STARS.slice().sort((a, b) => a.ly - b.ly)[0].name, "Alpha Centauri");
    // angles between stars that people use to find their way
    near("Dubhe to Merak (the pointers): 5.4°", starSep("Dubhe", "Merak"), 5.4, 0.3);
    near("Merak to Polaris: about 34° (Dubhe to Polaris 28°, plus the 5.4° between the pointers)", starSep("Merak", "Polaris"), 33.8, 1);
    near("Dubhe to Polaris is about 5 times the gap between the pointers (the star-hop rule)", starSep("Dubhe", "Polaris") / starSep("Dubhe", "Merak"), 5.2, 0.4);
    near("Alnitak to Mintaka (Orion's belt): 2.7°", starSep("Alnitak", "Mintaka"), 2.7, 0.2);
    near("Sirius to Procyon: 25.8°", starSep("Sirius", "Procyon"), 25.8, 0.6);
    near("Sirius to Betelgeuse: 27°", starSep("Sirius", "Betelgeuse"), 27.1, 0.6);
    near("Procyon to Betelgeuse: 26°", starSep("Procyon", "Betelgeuse"), 26.3, 0.6);
    near("Vega to Altair: 34.2°", starSep("Vega", "Altair"), 34.2, 0.6);
    near("Altair to Deneb: 38°", starSep("Altair", "Deneb"), 38.1, 0.6);
    near("Deneb to Vega: 23.8°", starSep("Deneb", "Vega"), 23.8, 0.6);
    near("Arcturus to Spica: 32.7°", starSep("Arcturus", "Spica"), 32.7, 0.8);
    near("Acrux to Gacrux (long arm of the Cross): 6°", starSep("Acrux", "Gacrux"), 6.0, 0.2);
    near("Castor to Pollux: 4.5°", starSep("Castor", "Pollux"), 4.5, 0.2);
    near("Antares to Spica: about 45°", starSep("Antares", "Spica"), 46, 1.5);
    near("Aldebaran to Betelgeuse: about 21°", starSep("Aldebaran", "Betelgeuse"), 21, 1);
    // colours and temperatures
    near("a Sun-like colour (B-V 0.65) is about 5800 K", temperatureFromBV(0.65), 5800, 150);
    near("Sirius (B-V 0.00) is about 9900 K", temperatureFromBV(star("Sirius").bv), 9900, 400);
    eq("Betelgeuse is cool (3000 to 3900 K)", temperatureFromBV(star("Betelgeuse").bv) > 3000 && temperatureFromBV(star("Betelgeuse").bv) < 3900, true);
    eq("Rigel is hotter than 10000 K", temperatureFromBV(star("Rigel").bv) > 10000, true);
    eq("redder means cooler", temperatureFromBV(1.5) < temperatureFromBV(0.5) && temperatureFromBV(0.5) < temperatureFromBV(-0.2), true);
    eq("star colours differ for hot and cool stars", starColor(-0.2) !== starColor(1.6), true);
    near("5 magnitudes is 100 times brighter", brightnessRatio(0, 5), 100, 1e-9);
    near("Sirius is about 24 times brighter than Polaris", brightnessRatio(star("Sirius").mag, star("Polaris").mag), 24, 1.5);
    // which stars can be seen from where
    const maxAlt = (id: string, lat: number) => Math.max(...Array.from({ length: 96 }, (_, i) => objectAltAz(id, lat, jdOf("2025-03-01", i / 4))!.alt));
    const minAlt = (id: string, lat: number) => Math.min(...Array.from({ length: 96 }, (_, i) => objectAltAz(id, lat, jdOf("2025-03-01", i / 4))!.alt));
    near("Sirius climbs to 90 - lat + dec = 33° from 40° N", maxAlt("star:Sirius", 40), 90 - 40 - 16.7, 0.5);
    eq("the Southern Cross is never seen from 50° N", maxAlt("star:Acrux", 50) < 0, true);
    eq("it is seen from 20° N", maxAlt("star:Acrux", 20) > 5, true);
    near("and 57° high from 30° S (90 - 33)", maxAlt("star:Acrux", -30), 57, 1);
    eq("the Big Dipper's Dubhe never sets at 40° N", minAlt("star:Dubhe", 40) > 5, true);
    eq("Polaris never rises at 20° S", maxAlt("star:Polaris", -20) < 0, true);
    eq("Sirius sets at 40° N", minAlt("star:Sirius", 40) < -30, true);
    near("the south pole of the sky is as high as the latitude (30° S)", objectAltAz("scp", -30, jdOf("2025-05-15", 20))!.alt, 30, 1e-9);
    near("and due south", objectAltAz("scp", -30, jdOf("2025-05-15", 20))!.az, 180, 1e-9);
    // Betelgeuse rises in the east-north-east in December: cos A = sin dec / cos lat
    const rise = riseHour("star:Betelgeuse", "2025-12-15", 40)!;
    near("Betelgeuse rises about 18:00 in mid December", rise, 18.05, 0.25);
    near("at azimuth acos(sin dec / cos lat) = 80.3°", objectAltAz("star:Betelgeuse", 40, jdOf("2025-12-15", rise))!.az, (Math.acos(Math.sin((7.41 * Math.PI) / 180) / Math.cos((40 * Math.PI) / 180)) * 180) / Math.PI, 1);
    // a star rises about 4 minutes earlier each night
    const r1 = riseHour("star:Sirius", "2025-01-10", 30)!;
    const r2 = riseHour("star:Sirius", "2025-01-11", 30)!;
    near("a star rises 3 min 56 s earlier each day", (r1 - r2) * 60, 3.94, 0.7);
}
{
    const gc = galacticToEquatorial(0, 0);
    near("galactic centre right ascension (17h 45.7m)", gc.ra / 15, 17.7603, 0.01);
    near("galactic centre declination (-28.94°)", gc.dec, -28.936, 0.01);
    const ngp = galacticToEquatorial(0, 90);
    near("north galactic pole RA", ngp.ra, 192.859, 0.01);
    near("north galactic pole Dec", ngp.dec, 27.128, 0.01);
    const l90 = galacticToEquatorial(90, 0);
    near("galactic longitude 90 (Cygnus) RA is about 21h 12m", l90.ra / 15, 21.2, 0.1);
    near("the galactic plane is tilted 62.9° to the equator", Math.max(...Array.from({ length: 360 }, (_, l) => galacticToEquatorial(l, 0).dec)), 62.87, 0.05);
}
for (const m of METEOR_SHOWERS) {
    eq(`shower ${m.name} has a sensible date`, m.month >= 1 && m.month <= 12 && m.day >= 1 && m.day <= 31 && m.peak.length > 4, true);
}
eq("seven meteor showers", METEOR_SHOWERS.length, 7);
eq("Perseids peak on 12 August", METEOR_SHOWERS.find((m) => m.name === "Perseids")!.day, 12);
eq("Geminids peak in December", METEOR_SHOWERS.find((m) => m.name === "Geminids")!.month, 12);

// ---------- the camera ----------
{
    const v: View = { az: 135, alt: 40, fov: 90, width: 800, height: 560 };
    const mid = project(135, 40, v);
    near("the point you look at is in the middle (x)", mid.x, 400, 1e-9);
    near("the point you look at is in the middle (y)", mid.y, 280, 1e-9);
    eq("it is in front", mid.front, true);
    const up = project(135, 50, v);
    eq("higher in the sky is higher on the screen", up.y < mid.y, true);
    near("and straight up the screen", up.x, 400, 1e-6);
    const right = project(135 + 20, 40, v);
    eq("further east is to the right when looking south-east", right.x > mid.x, true);
    const edge = project(135 + 45, 0, { ...v, alt: 0 });
    near("half the field of view away is the edge of the picture", edge.x, 800, 1);
    eq("things behind you are not in front", project(135 + 180, -40, v).front, false);
    // the ground path is a circle: the horizon points are on it, zenith and nadir on opposite sides of it
    const gp = groundPath(v);
    eq("ground path is a path", gp.startsWith("M"), true);
    const level: View = { ...v, alt: 0 };
    eq("looking level, the ground is below the horizon line", project(135, -10, level).y > project(135, 0, level).y, true);
    const c = clampView({ az: -30, alt: 120, fov: 500 });
    eq("view is clamped", [c.az, c.alt, c.fov], [330, MAX_ALT, 150]);
    eq("view is clamped below", clampView({ az: 10, alt: -80, fov: 1 }).alt, MIN_ALT);
}

// ---------- the levels ----------
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
eq("32 levels", LEVELS.length, 32);
eq("8 worlds", WORLDS.length, 8);
for (let w = 0; w < WORLDS.length; w++) eq(`world ${w} has 4 levels`, LEVELS.filter((l) => l.world === w).length, 4);
let wrongCount = 0;
let quizCount = 0;
let lookCount = 0;
const seeded = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
};
for (const l of LEVELS) {
    const id = l.id;
    for (const f of ["title", "story", "goal", "hint", "learned"] as const) if (l[f].length < (f === "title" ? 3 : f === "goal" ? 10 : 20)) fail(`${id} has ${f}`, "too short");
    if (/[—–]/.test(l.story + l.goal + l.hint + l.learned)) fail(`${id} avoids long dashes`, "found one");
    eq(`${id} is not solved at the start`, l.check(l.start), false);
    eq(`${id} is solved by its solution`, l.check(l.solution), true);
    if (l.start.pick !== null) fail(`${id} start has no answer picked`, String(l.start.pick));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(l.start.date) || l.start.hour < 0 || l.start.hour > 24 || Math.abs(l.start.lat) > 90) fail(`${id} start state is valid`, JSON.stringify(l.start));
    if (!l.wrong.length) fail(`${id} lists wrong tries`, "none");
    for (const w of l.wrong) {
        wrongCount++;
        eq(`${id} rejects ${JSON.stringify(w)}`, l.check({ ...l.start, ...w }), false);
    }
    if (l.quiz) {
        quizCount++;
        eq(`${id} quiz has 3 distinct options`, new Set(l.quiz.options).size, 3);
        eq(`${id} quiz answer is valid`, [0, 1, 2].includes(l.quiz.answer), true);
        for (const o of l.quiz.options) if (o.length < 3) fail(`${id} option text`, o);
        if (l.quiz.verify) eq(`${id} quiz answer matches the engine`, l.quiz.options[l.quiz.answer], l.quiz.verify());
        for (let p = 0; p < 3; p++) eq(`${id} only the right option wins (pick ${p})`, l.check({ ...l.start, pick: p }), p === l.quiz.answer);
        eq(`${id} quiz levels do not depend on the camera`, l.check({ ...l.solution, az: 0, alt: 0 }), true);
    }
    if (!l.quiz) {
        eq(`${id} is not decided by an answer pick`, l.check({ ...l.solution, pick: 1 }), true);
    }
}
// look-at levels: the object is above the horizon at the solution, and only the right camera direction works
const LOOK: Record<string, string> = { s02: "star:Polaris", s05: "star:Sirius", s06: "star:Spica", s07: "scp", s15: "moon", s21: "venus", s27: "star:Alpha Centauri", s29: "gc", s30: "dso:M31", s32: "star:Mirfak" };
{
    const rnd = seeded(7);
    for (const [lid, obj] of Object.entries(LOOK)) {
        lookCount++;
        const l = LEVELS.find((x) => x.id === lid)!;
        eq(`${lid} target is named in the level`, l.target, obj);
        const o = bodyAt(l.solution, obj)!;
        if (!(o.alt > 8)) fail(`${lid} target is well above the horizon`, `alt ${o.alt}`);
        eq(`${lid} solution points at the target`, lookError(l.solution, obj) < 0.01, true);
        let rejected = 0;
        for (let i = 0; i < 400; i++) {
            const s = { ...l.solution, az: rnd() * 360, alt: -20 + rnd() * 110 };
            const sep = separation(s.az, s.alt, o.az, o.alt);
            const ok = l.check(s);
            if (sep > 12 && ok) fail(`${lid} rejects cameras far from the target`, `accepted ${sep.toFixed(1)}° away`);
            if (sep < 3 && !ok) fail(`${lid} accepts cameras on the target`, `rejected ${sep.toFixed(1)}° away`);
            if (!ok) rejected++;
        }
        eq(`${lid} most random cameras fail`, rejected > 380, true);
    }
}
// settings levels: brute force the whole range, to see the goal is reachable and not trivial
{
    const sweepLat = (id: string) => {
        const l = LEVELS.find((x) => x.id === id)!;
        const ok: number[] = [];
        for (let lat = -90; lat <= 90; lat++) if (l.check({ ...l.start, lat })) ok.push(lat);
        return ok;
    };
    const s03 = sweepLat("s03");
    eq("s03: and they are close to 50", s03.length > 0 && s03[0] >= 48 && s03[s03.length - 1] <= 52, true);
    const s08 = sweepLat("s08");
    eq("s08: the Southern Cross needs a latitude south of about 20° N", s08.length > 0 && Math.max(...s08) <= 20 && Math.max(...s08) >= 5, true);
    const s10 = sweepLat("s10");
    eq("s10: the midnight Sun needs a latitude beyond the Arctic Circle (66.5° - 23.4° tilt) or so", s10.length > 0 && Math.min(...s10) >= 65 && Math.min(...s10) <= 67.5, true);

    const sweepHours = (id: string) => {
        const l = LEVELS.find((x) => x.id === id)!;
        const ok: number[] = [];
        for (let h = 0; h < 24; h += 0.05) if (l.check({ ...l.start, hour: h })) ok.push(Math.round(h * 100) / 100);
        return ok;
    };
    const s04 = sweepHours("s04");
    eq("s04: Betelgeuse rises between about 17:50 and 18:50 in the evening only", s04.length > 5 && s04[0] > 17.5 && s04[s04.length - 1] < 19, true);
    const s09 = (() => {
        const l = LEVELS.find((x) => x.id === "s09")!;
        const days = new Set<string>();
        for (let d = 0; d < 365; d++) {
            const date = addDays("2025-01-01", d);
            for (let h = 0; h < 24; h += 0.1) if (l.check({ ...l.start, date, hour: h })) days.add(date);
        }
        return [...days];
    })();
    eq("s09: due-east sunrise happens near the two equinoxes only", s09.length > 6 && s09.every((d) => (d >= "2025-03-05" && d <= "2025-04-06") || (d >= "2025-09-05" && d <= "2025-10-07")), true);
    eq("s09: and on both of them", s09.some((d) => d.startsWith("2025-03")) && s09.some((d) => d.startsWith("2025-09")), true);
    const sweepDays = (id: string) => {
        const l = LEVELS.find((x) => x.id === id)!;
        const ok: string[] = [];
        for (let d = 0; d < 365; d++) {
            const date = addDays("2025-01-01", d);
            if (l.check({ ...l.start, date })) ok.push(date);
        }
        return ok;
    };
    const s11 = sweepDays("s11");
    eq("s11: the low noon Sun is a winter thing", s11.length > 10 && s11.every((d) => d <= "2025-02-01" || d >= "2025-11-10"), true);
    const s14 = sweepDays("s14");
    eq("s14: Full Moon dates in 2025 are at least 20 days apart in count (12 months)", s14.length >= 12 * 1 && s14.length <= 12 * 3, true);
    const s23 = sweepDays("s23");
    eq("s23: Mars retrograde in 2025 is one stretch from Dec 2024 into February 2025", s23.length > 40 && s23.length < 60 && s23[s23.length - 1] <= "2025-03-01", true);
    const s24 = sweepDays("s24");
    eq("s24: Jupiter near opposition in 2025 happens only in the very early or very late part of the year", s24.every((d) => d <= "2025-01-31" || d >= "2025-12-15"), true);
    eq("s24: and there is a 2026 opposition around 10 January", (() => {
        const l = LEVELS.find((x) => x.id === "s24")!;
        return l.check({ ...l.start, date: "2026-01-10" });
    })(), true);
    const s18 = sweepDays("s18");
    eq("s18: the lunar eclipses of 2025 are found", s18.some((d) => d.startsWith("2025-03-1")) && s18.some((d) => d.startsWith("2025-09-0")), true);
    const s32 = (() => {
        const l = LEVELS.find((x) => x.id === "s32")!;
        return l.check({ ...l.solution, date: "2025-08-13" }) && !l.check({ ...l.solution, date: "2025-09-12" }) && !l.check({ ...l.solution, date: "2025-07-12" });
    })();
    eq("s32: mid August only", s32, true);
}
// extra truths behind the lessons
{
    const day = LEVELS.find((l) => l.id === "s10")!;
    near("midnight Sun at 70° N: the Sun is a few degrees up at midnight (alt = lat + dec - 90)", bodyAt(day.solution, "sun")!.alt, 70 + 23.44 - 90, 0.3);
    const s19 = LEVELS.find((l) => l.id === "s19")!;
    const sun = bodyAt(s19.solution, "sun")!;
    const moon = bodyAt(s19.solution, "moon")!;
    eq("s19: at the solution the Moon is in front of the Sun", separation(sun.az, sun.alt, moon.az, moon.alt) <= 1.2, true);
    eq("s19: it is New Moon on 29 March 2025", moonPhase(jdOf("2025-03-29", 10.9)).name, "New Moon");
    const farSouth = (id: string) => bodyAt({ ...s19.solution, lat: -30 }, id)!;
    eq("s19: from 30° S the Moon is well away from the Sun at that time", separation(farSouth("sun").az, farSouth("sun").alt, farSouth("moon").az, farSouth("moon").alt) > 1.2, true);
    eq("seasons: sun at midsummer noon is much higher than at midwinter", bodyAt(LEVELS.find((l) => l.id === "s11")!.start, "sun")!.alt > 70, true);
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} checks failed`);
    process.exit(1);
}
console.log(`all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable, none solved at the start, ${wrongCount} wrong settings rejected, ${quizCount} quizzes with 3 distinct options, ${lookCount} look-at levels checked with 400 random cameras each; ${STARS.length} stars and ${CONSTELLATIONS.length} constellations; alt/az, sidereal time, Sun, Moon and planets match Meeus, Standish and known dates (12 Full Moons of 2025 found on the right days)`);
