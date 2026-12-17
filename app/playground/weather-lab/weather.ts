// Weather Lab: the pure rules. No React in here, so it can be tested with plain tsx.

// ---------- water and temperature ----------
export const MELT_C = 0;
export const BOIL_C = 100;
export type WaterState = "ice" | "melting" | "water" | "boiling" | "steam";

/** State of water at sea level. Exactly 0 °C is where ice melts, exactly 100 °C is where water boils. */
export function waterState(c: number): WaterState {
    if (c < MELT_C) return "ice";
    if (c === MELT_C) return "melting";
    if (c < BOIL_C) return "water";
    if (c === BOIL_C) return "boiling";
    return "steam";
}
export const cToF = (c: number) => (c * 9) / 5 + 32;
export const fToC = (f: number) => ((f - 32) * 5) / 9;
/** The standard air: it gets about 6.5 °C colder for every 1000 m you climb. */
export const COOLING_PER_KM = 6.5;
export const airTempAt = (seaLevelC: number, metres: number) => seaLevelC - (COOLING_PER_KM * metres) / 1000;

// ---------- the water cycle model (a simple game model, not a forecast) ----------
export const CLOUD_AT = 0.15;
export const RAIN_AT = 0.4;
export const RIVER_AT = 0.7;
export interface Cycle {
    evaporation: number;
    cloud: number;
    raining: boolean;
    river: number;
}
/** sun and cool are 0..100. More sun lifts more vapour. Cooler air turns more of it into cloud. */
export function cycleState(sun: number, cool: number): Cycle {
    const evaporation = Math.max(0, Math.min(1, sun / 100));
    const cloud = evaporation * Math.max(0, Math.min(1, cool / 100));
    return { evaporation, cloud, raining: cloud >= RAIN_AT, river: cloud >= RAIN_AT ? Math.min(1, (cloud - RAIN_AT) / (1 - RAIN_AT)) : 0 };
}

// ---------- clouds and rainbows ----------
export type CloudId = "cumulus" | "stratus" | "cirrus" | "cumulonimbus";
export const RAINBOW_COLOURS = ["red", "orange", "yellow", "green", "blue", "indigo", "violet"] as const;
/** The Sun must be behind you, the rain in front, and the Sun below about 42 degrees. */
export const RAINBOW_MAX_SUN_HEIGHT = 42;
export function rainbowVisible(sunSide: "behind" | "front", rainSide: "behind" | "front", sunHeight: number): boolean {
    return sunSide === "behind" && rainSide === "front" && sunHeight >= 0 && sunHeight < RAINBOW_MAX_SUN_HEIGHT;
}

// ---------- wind ----------
export type WindName = "calm" | "breeze" | "strong" | "gale";
export const WIND_LABEL: Record<WindName, string> = { calm: "Calm", breeze: "Breeze", strong: "Strong wind", gale: "Gale" };
/** Simple scale from the Beaufort force numbers, in km/h: 0-5 calm, 6-38 breeze, 39-61 strong wind, 62 and up gale. */
export function windScale(kmh: number): WindName {
    if (kmh < 6) return "calm";
    if (kmh < 39) return "breeze";
    if (kmh < 62) return "strong";
    return "gale";
}
/** A windsock hangs down in no wind and sticks straight out from about 28 km/h (15 knots). */
export const SOCK_FULL_KMH = 28;
export const sockExtension = (kmh: number) => Math.max(0, Math.min(1, kmh / SOCK_FULL_KMH));
export const pinwheelTurnsPerSecond = (kmh: number) => Math.max(0, kmh) / 20;

// ---------- thunder ----------
export const SPEED_OF_SOUND = 343; // metres per second in air
export const lightningKm = (seconds: number) => (seconds * SPEED_OF_SOUND) / 1000;
export const thunderDelaySeconds = (km: number) => (km * 1000) / SPEED_OF_SOUND;
/** The rhyme for kids: count the seconds and divide by 3. */
export const kidKm = (seconds: number) => seconds / 3;

// ---------- forecasting ----------
export type Pressure = "falling" | "steady" | "rising";
export type CloudsComing = "none" | "thin" | "thick";
export type Forecast = "sunny" | "cloudy" | "rain" | "storm" | "snow";
export const FORECASTS: Forecast[] = ["sunny", "cloudy", "rain", "storm", "snow"];
export interface Clues {
    pressure: Pressure;
    clouds: CloudsComing;
    strongWind: boolean;
    tempC: number;
}
export function forecastFor(c: Clues): Forecast {
    if (c.pressure === "falling" && c.clouds === "thick") {
        if (c.tempC <= 0) return "snow";
        return c.strongWind ? "storm" : "rain";
    }
    if (c.pressure === "falling") return "cloudy";
    if (c.pressure === "steady") return c.clouds === "none" ? "sunny" : "cloudy";
    return c.clouds === "thick" ? "cloudy" : "sunny";
}

export type Gear = "coat" | "scarf" | "gloves" | "tshirt" | "shorts" | "sunhat" | "sunglasses" | "umbrella" | "boots";
export const GEAR: Gear[] = ["coat", "scarf", "gloves", "tshirt", "shorts", "sunhat", "sunglasses", "umbrella", "boots"];
export interface Today {
    tempC: number;
    sunny: boolean;
    rain: boolean;
}
export function outfitFor(w: Today): { need: Gear[]; avoid: Gear[] } {
    const need = new Set<Gear>();
    const avoid = new Set<Gear>();
    if (w.tempC <= 8) {
        ["coat", "scarf", "gloves"].forEach((g) => need.add(g as Gear));
        ["shorts", "sunhat"].forEach((g) => avoid.add(g as Gear));
    } else if (w.tempC < 20) {
        need.add("coat");
        ["shorts", "gloves"].forEach((g) => avoid.add(g as Gear));
    } else {
        need.add("tshirt");
        ["coat", "scarf", "gloves"].forEach((g) => avoid.add(g as Gear));
        if (w.sunny) ["sunhat", "sunglasses"].forEach((g) => need.add(g as Gear));
    }
    if (w.rain) {
        need.add("umbrella");
        if (!w.sunny) avoid.add("sunhat");
    }
    return { need: [...need], avoid: [...avoid] };
}
export function outfitOk(w: Today, chosen: Gear[]): boolean {
    const { need, avoid } = outfitFor(w);
    return need.every((g) => chosen.includes(g)) && !avoid.some((g) => chosen.includes(g));
}

// ---------- levels ----------
interface Base {
    id: string;
    world: number;
    title: string;
    story: string;
    hint: string;
    tip: string;
}
export interface CycleLevel extends Base {
    kind: "cycle";
    goal: "evap" | "cloud" | "rain" | "river";
    start: { sun: number; cool: number };
}
export interface OrderItem {
    id: string;
    label: string;
    icon: string;
    note: string;
}
export interface OrderLevel extends Base {
    kind: "order";
    prompt: string;
    /** the correct order */
    items: OrderItem[];
    /** the order shown at the start */
    start: string[];
}
export type DialScene = "states" | "thermo" | "mountain" | "sock" | "trees" | "pinwheel" | "flash" | "flashback";
export interface DialLevel extends Base {
    kind: "dial";
    scene: DialScene;
    prompt: string;
    label: string;
    unit: string;
    min: number;
    max: number;
    step: number;
    start: number;
    /** the answer is right when lo <= value <= hi */
    lo: number;
    hi: number;
    /** thermo scene: reading shown (°C), and which scales are drawn. If drag is set, the slider moves the liquid. */
    shown?: number;
    scales?: "c" | "f" | "both";
    /** flash scenes: seconds between flash and thunder, or distance in km */
    seconds?: number;
    km?: number;
    /** mountain scene: temperature at sea level and the height in metres */
    seaLevelC?: number;
    metres?: number;
}
export interface Question {
    text: string;
    options: [string, string, string];
    answer: 0 | 1 | 2;
    scene?: string;
    why: string;
}
export interface QuizLevel extends Base {
    kind: "quiz";
    questions: Question[];
}
export interface RainbowLevel extends Base {
    kind: "rainbow";
    start: { sunSide: "behind" | "front"; rainSide: "behind" | "front"; height: number };
}
export interface ForecastLevel extends Base {
    kind: "forecast";
    clues: Clues;
}
export interface DressLevel extends Base {
    kind: "dress";
    today: Today;
}
export type Level = CycleLevel | OrderLevel | DialLevel | QuizLevel | RainbowLevel | ForecastLevel | DressLevel;

export interface Controls {
    sun?: number;
    cool?: number;
    order?: string[];
    value?: number;
    answers?: (number | null)[];
    sunSide?: "behind" | "front";
    rainSide?: "behind" | "front";
    height?: number;
    pick?: Forecast | null;
    chosen?: Gear[];
}

export function startControls(l: Level): Controls {
    switch (l.kind) {
        case "cycle":
            return { ...l.start };
        case "order":
            return { order: [...l.start] };
        case "dial":
            return { value: l.start };
        case "quiz":
            return { answers: l.questions.map(() => null) };
        case "rainbow":
            return { ...l.start };
        case "forecast":
            return { pick: null };
        case "dress":
            return { chosen: [] };
    }
}

export function solved(l: Level, c: Controls): boolean {
    switch (l.kind) {
        case "cycle": {
            const s = cycleState(c.sun ?? 0, c.cool ?? 0);
            if (l.goal === "evap") return s.evaporation >= 0.6;
            if (l.goal === "cloud") return s.cloud >= CLOUD_AT;
            if (l.goal === "rain") return s.raining;
            return s.river >= 0.5;
        }
        case "order": {
            const o = c.order ?? [];
            return o.length === l.items.length && l.items.every((it, i) => o[i] === it.id);
        }
        case "dial": {
            const v = c.value;
            return typeof v === "number" && v >= l.lo && v <= l.hi;
        }
        case "quiz": {
            const a = c.answers ?? [];
            return a.length === l.questions.length && l.questions.every((q, i) => a[i] === q.answer);
        }
        case "rainbow":
            return rainbowVisible(c.sunSide ?? "front", c.rainSide ?? "behind", c.height ?? 90);
        case "forecast":
            return c.pick === forecastFor(l.clues);
        case "dress":
            return outfitOk(l.today, c.chosen ?? []);
    }
}
