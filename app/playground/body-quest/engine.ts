// Body Quest rules. Pure functions, no React, so they can be tested with tsx.
import type { AssignLevel, ChoicesLevel, JointLevel, JourneyLevel, Level, MuscleLevel } from "./levels";

// ---------- stars ----------
/** 0 or 1 wrong checks: 3 stars. 2 or 3: 2 stars. More: 1 star. */
export const starsFor = (wrongChecks: number) => (wrongChecks <= 1 ? 3 : wrongChecks <= 3 ? 2 : 1);

// ---------- drag and drop ----------
export type Placed = Record<string, string>;

/** Puts an item in a slot (or back in the tray when slotId is null). A one-item slot sends its old item back. */
export function place(level: AssignLevel, placed: Placed, itemId: string, slotId: string | null): Placed {
    if (!level.items.some((i) => i.id === itemId)) return placed;
    const next: Placed = { ...placed };
    delete next[itemId];
    if (slotId === null) return next;
    if (!level.slots.some((s) => s.id === slotId)) return placed;
    if (level.capacity === "one") for (const [k, v] of Object.entries(next)) if (v === slotId) delete next[k];
    next[itemId] = slotId;
    return next;
}

export function assignSolved(level: AssignLevel, placed: Placed): boolean {
    return level.items.every((i) => placed[i.id] === level.answer[i.id]) && Object.keys(placed).length === level.items.length;
}

/** Item ids that are in the wrong slot (used to nudge, never to give away the answer). */
export function wrongCount(level: AssignLevel, placed: Placed): number {
    return level.items.filter((i) => placed[i.id] !== undefined && placed[i.id] !== level.answer[i.id]).length;
}

// ---------- choices and journey ----------
export function choicesSolved(level: ChoicesLevel, picks: (number | null)[]): boolean {
    return level.questions.length === picks.length && level.questions.every((q, i) => picks[i] === q.answer);
}

/** Answer at a stop. A right answer moves the sandwich on. A wrong one leaves it where it is. */
export function journeyStep(level: JourneyLevel, stop: number, option: number): number {
    const s = level.stops[stop];
    return s && option === s.answer ? stop + 1 : stop;
}

// ---------- joints ----------
type Range = [number, number];
/** Range of each way a joint can move, in degrees. A hinge only moves one way. */
export const JOINTS: Record<"knee" | "shoulder", { type: "hinge" | "ball and socket"; axes: Record<string, Range> }> = {
    knee: { type: "hinge", axes: { bend: [0, 140], side: [0, 0] } },
    shoulder: { type: "ball and socket", axes: { forward: [0, 170], side: [0, 170] } },
};

export function jointClamp(joint: "knee" | "shoulder", axis: string, v: number): number {
    const r = JOINTS[joint].axes[axis];
    if (!r) return 0;
    return Math.max(r[0], Math.min(r[1], v));
}

/** Remember the furthest each axis has moved. */
export function jointReach(reached: Record<string, number>, axis: string, v: number): Record<string, number> {
    return { ...reached, [axis]: Math.max(reached[axis] ?? 0, v) };
}

export function jointSolved(level: JointLevel, reached: Record<string, number>, answer: number | null): boolean {
    return answer === level.answer && level.goals.every((g) => (reached[g.axis] ?? 0) >= g.reach);
}

// ---------- muscles ----------
/** Elbow angle: 180 is a straight arm, 30 is bent right up. */
export const ELBOW: Range = [30, 180];

const straightness = (angle: number) => (Math.max(ELBOW[0], Math.min(ELBOW[1], angle)) - ELBOW[0]) / (ELBOW[1] - ELBOW[0]);

/** Muscle lengths as a share of their longest. The biceps is shortest when bent. The triceps is shortest when straight. */
export function armMuscles(angle: number): { biceps: number; triceps: number } {
    const t = straightness(angle);
    return { biceps: 0.7 + 0.3 * t, triceps: 1 - 0.3 * t };
}

/** Which muscle gets shorter when the elbow goes from one angle to another. */
export function whichShortens(from: number, to: number): "biceps" | "triceps" | "none" {
    const a = armMuscles(from);
    const b = armMuscles(to);
    if (b.biceps < a.biceps - 1e-9) return "biceps";
    if (b.triceps < a.triceps - 1e-9) return "triceps";
    return "none";
}

export const MUSCLE_OPTIONS = [
    { id: "biceps", label: "Biceps (front of the upper arm)" },
    { id: "triceps", label: "Triceps (back of the upper arm)" },
    { id: "none", label: "Neither of them" },
] as const;

export function muscleSolved(level: MuscleLevel, angle: number, answer: string | null): boolean {
    const moved = level.dir === "bend" ? angle <= level.goal : angle >= level.goal;
    return moved && answer !== null && answer === whichShortens(level.start, angle);
}

// ---------- heart ----------
export const HEART_ACTIVITIES = [
    { id: "sleep", label: "Sleeping", icon: "😴", intensity: 0 },
    { id: "sit", label: "Sitting", icon: "🪑", intensity: 0.15 },
    { id: "walk", label: "Walking", icon: "🚶", intensity: 0.35 },
    { id: "jog", label: "Jogging", icon: "🏃", intensity: 0.6 },
    { id: "run", label: "Running", icon: "💨", intensity: 0.8 },
    { id: "sprint", label: "Sprinting", icon: "⚡", intensity: 1 },
];

/** Made-up numbers for the game: more effort means a faster heart. */
export const REST_BPM = 60;
export const MAX_BPM = 180;
export function heartRate(intensity: number): number {
    const i = Math.max(0, Math.min(1, intensity));
    return Math.round(REST_BPM + (MAX_BPM - REST_BPM) * i);
}
export const activityBpm = (id: string) => heartRate(HEART_ACTIVITIES.find((a) => a.id === id)?.intensity ?? 0);

/** Moves the heart rate towards its goal. It never goes past it. */
export function approachBpm(current: number, target: number, seconds: number): number {
    const k = 1 - Math.exp(-seconds / 2);
    const next = current + (target - current) * k;
    return target > current ? Math.min(target, next) : Math.max(target, next);
}

export const beatMs = (bpm: number) => 60000 / bpm;

export function activitySolved(level: { minBpm?: number; maxBpm?: number }, activity: string): boolean {
    const b = activityBpm(activity);
    return (level.minBpm === undefined || b >= level.minBpm) && (level.maxBpm === undefined || b <= level.maxBpm);
}

// ---------- pulse tapping ----------
/** Tap times are in milliseconds. Needs 8 taps. Every gap must be within a quarter of the beat. */
export function pulseScore(taps: number[], bpm: number): { ok: boolean; count: number; avgBpm: number } {
    const gaps = taps.slice(1).map((t, i) => t - taps[i]);
    const avgGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
    const want = beatMs(bpm);
    const steady = gaps.every((g) => Math.abs(g - want) <= want * 0.25);
    return { ok: taps.length >= 8 && steady, count: taps.length, avgBpm: avgGap ? Math.round(60000 / avgGap) : 0 };
}

// ---------- breathing ----------
export const lungFill = (diaphragm: number) => Math.max(0, Math.min(1, diaphragm));

export function breathSolved(dir: "in" | "out", d: number, goal: number): boolean {
    const f = lungFill(d);
    return dir === "in" ? f >= goal : f <= goal;
}

export type BreathEvent = { kind: "in" | "out"; t: number };
/** Taps alternate in, out, in, out. Each breath (in or out) lasts 3 to 6.5 seconds. */
export function exerciseOk(events: BreathEvent[], breaths: number): boolean {
    if (events.length < breaths * 2 + 1) return false;
    for (let i = 0; i < events.length; i++) if (events[i].kind !== (i % 2 === 0 ? "in" : "out")) return false;
    for (let i = 1; i < events.length; i++) {
        const len = events[i].t - events[i - 1].t;
        if (len < 3000 || len > 6500) return false;
    }
    return true;
}

// ---------- reaction time ----------
export type Reaction = { falseStart: true } | { falseStart: false; ms: number };
export function reactionResult(changeAt: number | null, clickAt: number): Reaction {
    if (changeAt === null || clickAt < changeAt) return { falseStart: true };
    return { falseStart: false, ms: Math.round(clickAt - changeAt) };
}
export function reactionRating(ms: number): string {
    if (ms < 250) return "Lightning fast!";
    if (ms < 350) return "Very quick!";
    if (ms < 500) return "Nice and quick.";
    if (ms < 700) return "Good. Try again to go faster.";
    return "Take your time. Try again.";
}

// ---------- one state type for every level ----------
export type PlayState =
    | { kind: "assign"; placed: Placed }
    | { kind: "choices"; picks: (number | null)[] }
    | { kind: "journey"; stop: number }
    | { kind: "joint"; reached: Record<string, number>; answer: number | null }
    | { kind: "muscle"; angle: number; answer: string | null }
    | { kind: "breath"; d: number }
    | { kind: "exercise"; events: BreathEvent[] }
    | { kind: "pulse"; taps: number[] }
    | { kind: "activity"; activity: string }
    | { kind: "reaction"; ms: number | null };

export function startState(l: Level): PlayState {
    switch (l.kind) {
        case "assign": return { kind: "assign", placed: {} };
        case "choices": return { kind: "choices", picks: l.questions.map(() => null) };
        case "journey": return { kind: "journey", stop: 0 };
        case "joint": return { kind: "joint", reached: {}, answer: null };
        case "muscle": return { kind: "muscle", angle: l.start, answer: null };
        case "breath": return { kind: "breath", d: l.start };
        case "exercise": return { kind: "exercise", events: [] };
        case "pulse": return { kind: "pulse", taps: [] };
        case "activity": return { kind: "activity", activity: l.start };
        case "reaction": return { kind: "reaction", ms: null };
    }
}

export function solved(l: Level, s: PlayState): boolean {
    if (l.kind !== s.kind) return false;
    switch (l.kind) {
        case "assign": return assignSolved(l, (s as { placed: Placed }).placed);
        case "choices": return choicesSolved(l, (s as { picks: (number | null)[] }).picks);
        case "journey": return (s as { stop: number }).stop >= l.stops.length;
        case "joint": return jointSolved(l, (s as { reached: Record<string, number> }).reached, (s as { answer: number | null }).answer);
        case "muscle": return muscleSolved(l, (s as { angle: number }).angle, (s as { answer: string | null }).answer);
        case "breath": return breathSolved(l.dir, (s as { d: number }).d, l.goal);
        case "exercise": return exerciseOk((s as { events: BreathEvent[] }).events, l.breaths);
        case "pulse": return pulseScore((s as { taps: number[] }).taps, l.bpm).ok;
        case "activity": return activitySolved(l, (s as { activity: string }).activity);
        case "reaction": {
            const ms = (s as { ms: number | null }).ms;
            return ms !== null && ms > 0 && ms <= l.goalMs;
        }
    }
}

/** A state that solves the level. Used by the tests. */
export function solutionState(l: Level): PlayState {
    switch (l.kind) {
        case "assign": return { kind: "assign", placed: { ...l.answer } };
        case "choices": return { kind: "choices", picks: l.questions.map((q) => q.answer) };
        case "journey": return { kind: "journey", stop: l.stops.length };
        case "joint": return { kind: "joint", reached: Object.fromEntries(l.goals.map((g) => [g.axis, g.reach])), answer: l.answer };
        case "muscle": return { kind: "muscle", angle: l.goal, answer: whichShortens(l.start, l.goal) };
        case "breath": return { kind: "breath", d: l.goal };
        case "exercise": {
            const events: BreathEvent[] = [];
            for (let i = 0; i <= l.breaths * 2; i++) events.push({ kind: i % 2 === 0 ? "in" : "out", t: i * 4000 });
            return { kind: "exercise", events };
        }
        case "pulse": return { kind: "pulse", taps: Array.from({ length: 8 }, (_, i) => Math.round(i * beatMs(l.bpm))) };
        case "activity": {
            const a = HEART_ACTIVITIES.find((x) => activitySolved(l, x.id));
            return { kind: "activity", activity: a ? a.id : l.start };
        }
        case "reaction": return { kind: "reaction", ms: l.goalMs - 1 };
    }
}
