// The street model for the crossing games. Pure code, no React, so it can be tested.
// Units: metres and seconds. A car's position p is how far its front has gone past the
// near edge of the crossing along its own direction of travel (negative = still coming).
import type { Side } from "./countries";

export const ROAD_W = 6; // two lanes of 3 m
export const CROSS_W = 3; // the crossing is 3 m wide along the road
export const WALK = 1.2; // a child's walking speed, m/s
export const CROSS_TIME = ROAD_W / WALK; // 5 s to get across
export const MARGIN = 1.5; // extra seconds of space we want
export const VIEW = 40; // how far along the road the child can see, m
export const SPAWN_P = -VIEW;
export const STOP_P = -2.5; // cars stop this far before the crossing
export const CAR_LEN = 4.2;
const BRAKE = 4; // comfortable braking, m/s²
const MAX_BRAKE = 8;
const ACCEL = 2;
const SPEEDS = [4, 4.75, 5.5];

export type Lane = "near" | "far";
export type Mode = "free" | "lights";
export type Look = "left" | "right";

export type Car = { id: number; lane: Lane; p: number; v: number; vmax: number; runner: boolean; hue: number };

export type Traffic = {
    mode: Mode;
    t: number;
    rng: number;
    nextSpawn: number;
    nextId: number;
    cars: Car[];
    cycle: number; // seconds into the light cycle (lights mode)
    carRed: boolean;
};

export const CYCLE = 30;
export const CAR_GREEN_END = 14; // cars have green from 0 to 14, then red until 30
export const PED_WALK_START = 18; // the green person shows from 18 to 22
export const PED_WALK_END = 22;
export const PED_FLASH_END = 27; // then flashes until 27

/** Cars on the near lane (the one next to the child) come from this side. */
export function nearFrom(side: Side): Look {
    return side === "left" ? "right" : "left";
}

/** The order in which to look, as the look-both-ways rule: first towards the nearest traffic. */
export function lookOrder(side: Side): Look[] {
    const first = nearFrom(side);
    const other: Look = first === "left" ? "right" : "left";
    return [first, other, first];
}

/** Which side a car in this lane comes from */
export function carFrom(lane: Lane, side: Side): Look {
    const n = nearFrom(side);
    return lane === "near" ? n : n === "left" ? "right" : "left";
}

function rand(t: Traffic): number {
    // mulberry32
    t.rng = (t.rng + 0x6d2b79f5) | 0;
    let x = Math.imul(t.rng ^ (t.rng >>> 15), 1 | t.rng);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

function gap(t: Traffic): number {
    return t.mode === "free" ? 8 + rand(t) * 14 : 3 + rand(t) * 4;
}

export function newTraffic(seed: number, mode: Mode): Traffic {
    const t: Traffic = { mode, t: 0, rng: seed | 0, nextSpawn: 1, nextId: 1, cars: [], cycle: 3 + (seed % 5), carRed: false };
    t.carRed = t.cycle >= CAR_GREEN_END;
    for (let i = 0; i < 25 / 0.05; i++) step(t, 0.05);
    t.nextSpawn -= t.t;
    t.t = 0;
    return t;
}

export function clone(t: Traffic): Traffic {
    return { ...t, cars: t.cars.map((c) => ({ ...c })) };
}

export function pedSignal(t: Traffic): "stop" | "walk" | "flash" {
    if (t.mode !== "lights") return "stop";
    if (t.cycle >= PED_WALK_START && t.cycle < PED_WALK_END) return "walk";
    if (t.cycle >= PED_WALK_END && t.cycle < PED_FLASH_END) return "flash";
    return "stop";
}

export function step(t: Traffic, dt: number): void {
    t.t += dt;
    if (t.mode === "lights") {
        t.cycle = (t.cycle + dt) % CYCLE;
        const wasRed = t.carRed;
        t.carRed = t.cycle >= CAR_GREEN_END;
        if (t.carRed && !wasRed) {
            // the light just turned red: cars that cannot stop in time keep going
            for (const c of t.cars) c.runner = c.p < STOP_P && STOP_P - c.p < (c.v * c.v) / (2 * BRAKE);
        }
        if (!t.carRed) for (const c of t.cars) c.runner = false;
    }
    // spawn
    if (t.t >= t.nextSpawn) {
        const lane: Lane = rand(t) < 0.5 ? "near" : "far";
        const lead = t.cars.filter((c) => c.lane === lane).reduce<Car | null>((a, c) => (a === null || c.p < a.p ? c : a), null);
        if (lead && lead.p - CAR_LEN < SPAWN_P + 10) {
            t.nextSpawn = t.t + 0.5;
        } else {
            const vmax = SPEEDS[Math.floor(rand(t) * SPEEDS.length)];
            t.cars.push({ id: t.nextId++, lane, p: SPAWN_P, v: vmax, vmax, runner: false, hue: Math.floor(rand(t) * 6) });
            t.nextSpawn = t.t + gap(t);
        }
    }
    for (const lane of ["near", "far"] as Lane[]) {
        const cars = t.cars.filter((c) => c.lane === lane).sort((a, b) => b.p - a.p);
        cars.forEach((car, i) => {
            const leader = i > 0 ? cars[i - 1] : undefined;
            let limit = Infinity;
            if (t.mode === "lights" && t.carRed && !car.runner && car.p <= STOP_P + 1e-6) limit = STOP_P;
            if (leader) limit = Math.min(limit, leader.p - CAR_LEN - 2);
            let v = car.v;
            const dist = limit - car.p;
            if (dist <= 0.01) v = 0;
            else if (limit !== Infinity && dist < (v * v) / (2 * BRAKE) + v * 0.3 + 2) {
                const a = Math.min(MAX_BRAKE, (v * v) / (2 * Math.max(dist - 0.3, 0.2)));
                v = Math.max(0, v - a * dt);
            } else v = Math.min(car.vmax, v + ACCEL * dt);
            car.v = v;
            car.p += v * dt;
            if (limit !== Infinity && car.p > limit) {
                car.p = limit;
                car.v = 0;
            }
        });
    }
    t.cars = t.cars.filter((c) => c.p < 60);
}

/** A car is on the crossing patch right now */
export function onCrossing(c: Car): boolean {
    return c.p >= 0 && c.p - CAR_LEN <= CROSS_W;
}

/** A car is held back by a red light: it is before the stop line and will stop there. */
function held(t: Traffic, c: Car): boolean {
    return t.mode === "lights" && t.carRed && !c.runner && c.p <= STOP_P + 0.01;
}

export type Verdict = { safe: boolean; reason: "ok" | "car-on-crossing" | "car-close" | "light-red" | "light-flash" };

/** Is it safe to start walking right now? */
export function isSafeToCross(t: Traffic): Verdict {
    if (t.mode === "lights") {
        const s = pedSignal(t);
        if (s === "stop") return { safe: false, reason: "light-red" };
        if (s === "flash") return { safe: false, reason: "light-flash" };
    }
    for (const c of t.cars) {
        if (onCrossing(c)) return { safe: false, reason: "car-on-crossing" };
        if (c.p >= 0) continue; // already past the crossing
        if (held(t, c)) continue;
        const speed = Math.max(c.v, c.vmax);
        if (-c.p / speed < CROSS_TIME + MARGIN) return { safe: false, reason: "car-close" };
    }
    return { safe: true, reason: "ok" };
}

/** Which lane of the road the walking child is in after `w` seconds (null once across) */
export function childLane(w: number): Lane | null {
    if (w < 0) return null;
    if (w < ROAD_W / 2 / WALK) return "near";
    if (w < ROAD_W / WALK) return "far";
    return null;
}

/**
 * Brute force check used by the tests: start walking now, run the traffic forward and see
 * whether any car is ever on the crossing in the same lane as the child (with half a second of space).
 */
export function walkCollides(start: Traffic): boolean {
    const t = clone(start);
    const dt = 0.02;
    let w = 0;
    while (w <= CROSS_TIME + 0.5) {
        const near = childLane(w - 0.5) === "near" || childLane(w + 0.5) === "near" || childLane(w) === "near";
        const far = childLane(w - 0.5) === "far" || childLane(w + 0.5) === "far" || childLane(w) === "far";
        for (const c of t.cars) {
            if (!onCrossing(c)) continue;
            if ((c.lane === "near" && near) || (c.lane === "far" && far)) return true;
        }
        step(t, dt);
        w += dt;
    }
    return false;
}

/** The gentle sentence that goes with a "not yet" */
export function verdictText(v: Verdict): string {
    switch (v.reason) {
        case "light-red":
            return "The red person says wait. We cross when the green person shows.";
        case "light-flash":
            return "The green person is flashing. Do not start now. Wait for the next green.";
        case "car-on-crossing":
            return "A car is on the crossing. Wait until it has gone.";
        case "car-close":
            return "A car is close. Wait until the road is clear, then go.";
        default:
            return "The road is clear. Off we go!";
    }
}
