// Night Sky: everything the planetarium draws for one place and time. Pure functions.
import { GALACTIC_CENTRE, PLANETS, galacticToEquatorial, jdOf, lst, moonBody, planetBody, precess, starBody, sunBody, temperatureFromBV, toHorizontal, type Body } from "./astro";
import { DSOS, STARS, type Dso, type Star } from "./stars";

export interface StarBody extends Body {
    star: Star;
}
export interface DsoBody extends Body {
    dso: Dso;
}
export interface Sky {
    jd: number;
    sunAlt: number;
    stars: StarBody[];
    sun: Body;
    moon: ReturnType<typeof moonBody>;
    planets: Body[];
    dsos: DsoBody[];
}

export function computeSky(lat: number, date: string, hour: number): Sky {
    const jd = jdOf(date, hour);
    const sidereal = lst(jd, 0);
    const sun = sunBody(jd, lat, 0);
    return {
        jd,
        sunAlt: sun.alt,
        stars: STARS.map((star) => ({ ...starBody(star, jd, lat, 0, sidereal), star })),
        sun,
        moon: moonBody(jd, lat, 0),
        planets: PLANETS.map((p) => planetBody(p, jd, lat, 0)),
        dsos: DSOS.map((dso) => {
            const p = precess(dso.ra, dso.dec, jd);
            return { id: `dso:${dso.id}`, name: dso.name, ...toHorizontal(p.ra, p.dec, lat, sidereal), ra: p.ra, dec: p.dec, mag: dso.mag, dso };
        }),
    };
}

const mix = (a: [number, number, number], b: [number, number, number], t: number) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const rgb = (c: number[]) => `rgb(${c.join(",")})`;
/** Sky colour from the Sun's height: blue by day, orange and then dark at dusk */
export function skyColor(sunAlt: number): string {
    const night: [number, number, number] = [4, 8, 24];
    const deep: [number, number, number] = [18, 28, 70];
    const dusk: [number, number, number] = [214, 112, 70];
    const day: [number, number, number] = [74, 144, 217];
    if (sunAlt <= -18) return rgb(night);
    if (sunAlt <= -6) return rgb(mix(night, deep, (sunAlt + 18) / 12));
    if (sunAlt <= 0) return rgb(mix(deep, dusk, (sunAlt + 6) / 6));
    if (sunAlt <= 10) return rgb(mix(dusk, day, sunAlt / 10));
    return rgb(day);
}
/** How visible the stars are: sunlight hides them */
export function starAlpha(sunAlt: number): number {
    return Math.max(0.08, Math.min(1, (-sunAlt - 2) / 12));
}
export const groundColor = (sunAlt: number) => (sunAlt > 0 ? "#2f5d3a" : sunAlt > -12 ? "#17301f" : "#08130d");

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const compassName = (az: number) => POINTS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];

/** Points along the plane of the Milky Way with a brightness weight (brightest toward the galactic centre) */
export function milkyWayPoints(lat: number, date: string, hour: number): { az: number; alt: number; w: number; r: number }[] {
    const jd = jdOf(date, hour);
    const sidereal = lst(jd, 0);
    const out: { az: number; alt: number; w: number; r: number }[] = [];
    for (let l = 0; l < 360; l += 4) {
        const centre = 0.55 + 0.45 * Math.cos((l * Math.PI) / 180);
        for (const b of [-9, -4.5, 0, 4.5, 9]) {
            const eq = galacticToEquatorial(l, b);
            const p = precess(eq.ra, eq.dec, jd);
            const h = toHorizontal(p.ra, p.dec, lat, sidereal);
            out.push({ az: h.az, alt: h.alt, w: centre * Math.exp(-(b * b) / 60), r: 7 + 4 * centre });
        }
    }
    return out;
}

/** Where a star will be over the next hours: used for the star trails */
export function trail(star: Star, lat: number, date: string, hour: number, hours = 8, stepMin = 20): { az: number; alt: number }[] {
    const pts: { az: number; alt: number }[] = [];
    for (let m = 0; m <= hours * 60; m += stepMin) {
        const b = starBody(star, jdOf(date, hour + m / 60), lat, 0);
        pts.push({ az: b.az, alt: b.alt });
    }
    return pts;
}

export { GALACTIC_CENTRE };

export function describeStar(s: Star, year: number): string[] {
    const t = Math.round(temperatureFromBV(s.bv) / 100) * 100;
    const color = s.bv < 0 ? "blue-white" : s.bv < 0.3 ? "white" : s.bv < 0.8 ? "yellow-white" : s.bv < 1.3 ? "orange" : "red";
    const dist = s.ly < 20 ? `${s.ly} light-years` : `about ${Math.round(s.ly)} light-years`;
    const left = Math.round(year - s.ly);
    const when = s.ly < 3000 ? (left > 0 ? `about the year ${left}` : `about ${-left} BC`) : "";
    return [
        `Brightness: magnitude ${s.mag.toFixed(2)} (smaller means brighter)`,
        `Colour: ${color}, surface about ${t.toLocaleString("en-US")} K`,
        `Distance: ${dist}`,
        when ? `Light you see now left it ${when}` : "",
    ].filter(Boolean);
}
