// Space Station: the facts behind the game.
//
// Checked against (fetched with curl/web_fetch while building):
//   https://science.nasa.gov/mercury/facts/   radius 2,440 km, 0.4 AU, 59-day spin, solar day 176 days, no moons
//   https://science.nasa.gov/venus/facts/     0.72 AU, day 243 Earth days, year 225 Earth days, spins backwards
//   https://science.nasa.gov/earth/facts/     1 AU, 23.9 h spin, 365.25 days, tilt 23.4 degrees, Moon radius 1,738 km at 384,400 km
//   https://science.nasa.gov/mars/facts/      radius 3,390 km, 1.5 AU, 24.6 h, 687 days, tilt 25 degrees, two moons
//   https://science.nasa.gov/jupiter/facts/   radius 69,911 km, 5.2 AU, 9.9 h day, 4,333 Earth days, tilt 3 degrees
//   https://science.nasa.gov/saturn/facts/    diameter about 120,500 km, 9.5 AU, 10.7 h, 10,756 days, tilt 26.73 degrees
//   https://science.nasa.gov/uranus/facts/    diameter 51,118 km, 19 AU, about 17 h, 30,687 days, tilt 97.77 degrees
//   https://science.nasa.gov/neptune/facts/   30 AU, about 16 h, 60,190 days, tilt 28 degrees, Pluto's orbit crosses inside it
//   https://science.nasa.gov/moon/facts/      tidally locked (same side always faces Earth), gravity one-sixth of Earth's
//   https://www.nasa.gov/international-space-station/space-station-facts-and-figures/   orbits about every 90 minutes, 16 sunrises a day
//   https://nssdc.gsfc.nasa.gov/planetary/factsheet/   (the summary table: diameters, distances and surface gravity
//   3.7, 8.9, 9.8, 1.6 (Moon), 3.7, 23.1, 9.0, 8.7, 11.0, 0.7 (Pluto) m/s². For the giant planets it is the mean
//   gravity at the 1 bar level including rotation, see planetfact_ratio_notes.html. The page itself did not load
//   from the build machine; the values were confirmed from its indexed text.)
//   The 400 km space station height is a rounded typical value, not checked against a live page.
// Moon counts are left out on purpose: they change as astronomers find more.

export type PlanetType = "rocky" | "gas" | "ice";

export interface Planet {
    id: string;
    name: string;
    emoji: string;
    color: string;
    type: PlanetType;
    /** equatorial diameter, km */
    diameterKm: number;
    /** average distance from the Sun, million km */
    distMkm: number;
    /** distance in astronomical units (Earth = 1) */
    au: number;
    /** time to spin once, hours (a sidereal day) */
    spinHours: number;
    /** time to go once around the Sun, Earth days */
    yearDays: number;
    /** axis tilt, degrees */
    tilt: number;
    /** surface gravity, m/s² */
    gravity: number;
    moons: string;
    fact: string;
}

export const PLANETS: Planet[] = [
    { id: "mercury", name: "Mercury", emoji: "☿", color: "#9ca3af", type: "rocky", diameterKm: 4879, distMkm: 57.9, au: 0.387, spinHours: 1407.6, yearDays: 88, tilt: 0.03, gravity: 3.7, moons: "no moons", fact: "The smallest planet and the fastest around the Sun. It spins slowly, so one day-night cycle lasts 176 Earth days." },
    { id: "venus", name: "Venus", emoji: "♀", color: "#fcd34d", type: "rocky", diameterKm: 12104, distMkm: 108.2, au: 0.723, spinHours: 5832.5, yearDays: 225, tilt: 177.4, gravity: 8.9, moons: "no moons", fact: "The hottest planet. It spins backwards, so the Sun rises in the west. Its day is longer than its year." },
    { id: "earth", name: "Earth", emoji: "🌍", color: "#38bdf8", type: "rocky", diameterKm: 12756, distMkm: 149.6, au: 1, spinHours: 23.9, yearDays: 365.25, tilt: 23.44, gravity: 9.8, moons: "one Moon", fact: "Our home. The only place we know with life, liquid water on the surface and a Moon that makes eclipses." },
    { id: "mars", name: "Mars", emoji: "♂", color: "#f87171", type: "rocky", diameterKm: 6792, distMkm: 227.9, au: 1.524, spinHours: 24.6, yearDays: 687, tilt: 25.2, gravity: 3.7, moons: "two small moons, Phobos and Deimos", fact: "The red planet. Rovers roam its dusty desert. A Mars day is almost the same as ours." },
    { id: "jupiter", name: "Jupiter", emoji: "♃", color: "#fb923c", type: "gas", diameterKm: 142984, distMkm: 778.5, au: 5.204, spinHours: 9.9, yearDays: 4333, tilt: 3.1, gravity: 23.1, moons: "dozens of moons (the count keeps growing)", fact: "The biggest planet, a gas giant with the shortest day. Its Great Red Spot is a storm wider than Earth." },
    { id: "saturn", name: "Saturn", emoji: "♄", color: "#fde68a", type: "gas", diameterKm: 120536, distMkm: 1432, au: 9.573, spinHours: 10.7, yearDays: 10756, tilt: 26.73, gravity: 9.0, moons: "dozens of moons (the count keeps growing)", fact: "A gas giant with bright rings made of ice and rock. It is so light for its size that it would float in a giant bathtub." },
    { id: "uranus", name: "Uranus", emoji: "⛢", color: "#67e8f9", type: "ice", diameterKm: 51118, distMkm: 2867, au: 19.19, spinHours: 17.2, yearDays: 30687, tilt: 97.77, gravity: 8.7, moons: "many small moons", fact: "An ice giant that rolls around the Sun on its side. For nearly a quarter of its 84-year trip, the Sun shines almost straight down on one pole." },
    { id: "neptune", name: "Neptune", emoji: "♆", color: "#6366f1", type: "ice", diameterKm: 49528, distMkm: 4515, au: 30.07, spinHours: 16.1, yearDays: 60190, tilt: 28.3, gravity: 11.0, moons: "many moons", fact: "The farthest planet. A cold, windy ice giant. One year here lasts about 165 Earth years." },
];

export const PLUTO = { name: "Pluto", emoji: "🪨", diameterKm: 2376, distMkm: 5906.4, au: 39.5, gravity: 0.7, fact: "Pluto is a dwarf planet, smaller than our Moon. It is in the Kuiper Belt beyond Neptune. Its orbit is so oval that for 20 years of its 248-year trip it is closer to the Sun than Neptune." };

export const MOON = { id: "moon", name: "Moon", emoji: "🌙", diameterKm: 3475, distKm: 384400, gravity: 1.6, radiusKm: 1738 };
export const EARTH_G = 9.8;
export const EARTH_RADIUS_KM = 6371;
/** GM of the Earth, km³/s² */
export const GM_EARTH = 398600.4418;
export const ISS_ALT_KM = 400;
export const ISS_PERIOD_MIN = 90;
export const LIGHT_KM_S = 299792.458;
export const AU_KM = 149597870.7;
export const LIGHT_YEAR_KM = 9.4607e12;

/** Sun first, then the eight planets in order. */
export const PLANET_ORDER = PLANETS.map((p) => p.id);

export const planetById = (id: string): Planet => {
    const p = PLANETS.find((x) => x.id === id);
    if (!p) throw new Error(`unknown planet ${id}`);
    return p;
};

/** A place you can weigh yourself. */
export interface Body {
    id: string;
    name: string;
    emoji: string;
    gravity: number;
}
export const BODIES: Body[] = [{ id: "moon", name: "the Moon", emoji: "🌙", gravity: MOON.gravity }, ...PLANETS.map((p) => ({ id: p.id, name: p.name, emoji: p.emoji, gravity: p.gravity }))];
/** gravity compared with Earth */
export const gRatio = (b: { gravity: number }) => b.gravity / EARTH_G;

export interface City {
    id: string;
    name: string;
    lon: number;
}
export const CITIES: City[] = [
    { id: "cairo", name: "Cairo", lon: 31.2 },
    { id: "sydney", name: "Sydney", lon: 151.2 },
    { id: "newyork", name: "New York", lon: -74 },
    { id: "london", name: "London", lon: -0.1 },
    { id: "tokyo", name: "Tokyo", lon: 139.7 },
    { id: "rio", name: "Rio", lon: -43.2 },
];
export const cityById = (id: string): City => {
    const c = CITIES.find((x) => x.id === id);
    if (!c) throw new Error(`unknown city ${id}`);
    return c;
};

export const PHASES = [
    { id: "new", name: "New Moon", emoji: "🌑" },
    { id: "waxing-crescent", name: "Waxing Crescent", emoji: "🌒" },
    { id: "first-quarter", name: "First Quarter", emoji: "🌓" },
    { id: "waxing-gibbous", name: "Waxing Gibbous", emoji: "🌔" },
    { id: "full", name: "Full Moon", emoji: "🌕" },
    { id: "waning-gibbous", name: "Waning Gibbous", emoji: "🌖" },
    { id: "last-quarter", name: "Last Quarter", emoji: "🌗" },
    { id: "waning-crescent", name: "Waning Crescent", emoji: "🌘" },
];

/** Things at different distances, for the light-travel mission. */
export const FAR_THINGS = [
    { id: "moon", name: "The Moon", emoji: "🌙", km: MOON.distKm, say: "about 1 second" },
    { id: "sun", name: "The Sun", emoji: "☀️", km: AU_KM, say: "about 8 minutes" },
    { id: "neptune", name: "Neptune", emoji: "♆", km: 30.07 * AU_KM, say: "about 4 hours" },
    { id: "proxima", name: "Proxima Centauri (nearest other star)", emoji: "⭐", km: 4.25 * LIGHT_YEAR_KM, say: "about 4 years" },
    { id: "centre", name: "Centre of the Milky Way", emoji: "🌌", km: 26000 * LIGHT_YEAR_KM, say: "about 26,000 years" },
];

export interface ConstellationStar {
    name: string;
    x: number;
    y: number;
}
export interface Constellation {
    id: string;
    name: string;
    stars: ConstellationStar[];
    /** pairs of star indexes */
    edges: [number, number][];
    story: string;
}
export const CONSTELLATIONS: Constellation[] = [
    {
        id: "dipper",
        name: "The Big Dipper",
        story: "Seven bright stars shaped like a big spoon. It is part of the Great Bear.",
        stars: [
            { name: "Alkaid", x: 8, y: 22 },
            { name: "Mizar", x: 22, y: 30 },
            { name: "Alioth", x: 36, y: 34 },
            { name: "Megrez", x: 50, y: 40 },
            { name: "Phecda", x: 55, y: 62 },
            { name: "Merak", x: 80, y: 66 },
            { name: "Dubhe", x: 82, y: 42 },
        ],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]],
    },
    {
        id: "cassiopeia",
        name: "Cassiopeia",
        story: "Five stars that make a big letter W (or M). It is named after a queen in an old Greek story.",
        stars: [
            { name: "Caph", x: 10, y: 35 },
            { name: "Schedar", x: 30, y: 62 },
            { name: "Gamma Cas", x: 50, y: 38 },
            { name: "Ruchbah", x: 70, y: 60 },
            { name: "Segin", x: 90, y: 28 },
        ],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4]],
    },
];
