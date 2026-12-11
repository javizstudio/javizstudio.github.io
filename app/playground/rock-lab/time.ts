// Deep time: radioactive decay, and the cartoon of continents drifting.
/** Fraction of a radioactive sample left after a time */
export function remaining(time: number, halfLife: number): number {
    return Math.pow(0.5, time / halfLife);
}

/** Age of a sample from the fraction still left */
export function ageFromFraction(fraction: number, halfLife: number): number {
    return halfLife * Math.log2(1 / fraction);
}

export interface Isotope {
    name: string;
    halfLife: string;
    use: string;
}

export const ISOTOPES: Isotope[] = [
    { name: "Carbon-14", halfLife: "5,730 years", use: "wood, bone and shells up to about 50,000 years old" },
    { name: "Potassium-40", halfLife: "1.25 billion years", use: "volcanic rock, from thousands to billions of years" },
    { name: "Uranium-238", halfLife: "4.47 billion years", use: "the oldest rocks and zircon crystals" },
];

export const C14_HALF_LIFE = 5730;

// ---------- continents (cartoon map) ----------
export const CONTINENTS = ["north-america", "south-america", "africa", "europe", "asia", "india", "australia", "antarctica"] as const;
export type ContinentId = (typeof CONTINENTS)[number];
export interface Pt {
    x: number;
    y: number;
}

export const CONTINENT_NAMES: Record<ContinentId, string> = {
    "north-america": "N. America",
    "south-america": "S. America",
    africa: "Africa",
    europe: "Europe",
    asia: "Asia",
    india: "India",
    australia: "Australia",
    antarctica: "Antarctica",
};

export const PANGAEA: Record<ContinentId, Pt> = {
    "north-america": { x: 150, y: 70 },
    "south-america": { x: 168, y: 128 },
    africa: { x: 202, y: 112 },
    europe: { x: 200, y: 62 },
    asia: { x: 248, y: 62 },
    india: { x: 226, y: 150 },
    australia: { x: 240, y: 178 },
    antarctica: { x: 208, y: 196 },
};

export const TODAY: Record<ContinentId, Pt> = {
    "north-america": { x: 89, y: 50 },
    "south-america": { x: 133, y: 117 },
    africa: { x: 222, y: 94 },
    europe: { x: 217, y: 44 },
    asia: { x: 300, y: 44 },
    india: { x: 287, y: 76 },
    australia: { x: 349, y: 128 },
    antarctica: { x: 200, y: 189 },
};

/** India sits close to Africa until about 100 million years ago, then races north */
const INDIA_PATH: { ma: number; at: Pt }[] = [
    { ma: 250, at: PANGAEA.india },
    { ma: 100, at: { x: 238, y: 152 } },
    { ma: 50, at: { x: 280, y: 96 } },
    { ma: 0, at: TODAY.india },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where each continent is, in millions of years ago. Before 250 the picture stays as Pangaea. */
export function positionsAt(ma: number): Record<ContinentId, Pt> {
    const m = Math.min(250, Math.max(0, ma));
    const t = 1 - m / 250; // 0 = Pangaea, 1 = today
    const out = {} as Record<ContinentId, Pt>;
    for (const id of CONTINENTS) out[id] = { x: lerp(PANGAEA[id].x, TODAY[id].x, t), y: lerp(PANGAEA[id].y, TODAY[id].y, t) };
    for (let i = 0; i < INDIA_PATH.length - 1; i++) {
        const a = INDIA_PATH[i];
        const b = INDIA_PATH[i + 1];
        if (m <= a.ma && m >= b.ma) {
            const k = (a.ma - m) / (a.ma - b.ma);
            out.india = { x: lerp(a.at.x, b.at.x, k), y: lerp(a.at.y, b.at.y, k) };
        }
    }
    return out;
}

/** The biggest distance between two continent centres: small means "one landmass" */
export function spread(ma: number): number {
    const p = Object.values(positionsAt(ma));
    let best = 0;
    for (const a of p) for (const b of p) best = Math.max(best, Math.hypot(a.x - b.x, a.y - b.y));
    return best;
}
