// The facts the engine host sends back about a scene (see public/tsanim-game/facts.js), and small
// helpers the missions use to check them. No DOM and no React, so the tests can run it.

export type MobFacts = {
    kind: string;
    x: number;
    y: number;
    rotY: number;
    rotZ: number;
    scale: number;
    opacity: number;
    /** 0 to 1: how much is drawn (create and write animate it) */
    draw: number;
    stroke: number[] | null;
    fill: number[] | null;
    fillOpacity: number;
    /** [left, bottom, right, top] */
    bbox: [number, number, number, number];
    text: string | null;
    children: number;
    points: number;
    value: number | null;
};

export type Frame = { t: number; mobs: Record<string, MobFacts> };

export type Facts = {
    duration: number;
    steps: number;
    /** The scene sampled every quarter second, and at its end */
    frames: Frame[];
    camera: { projection: string; phi: number; theta: number; zoom: number };
    background: number[];
    /** colour name to hex */
    palette: Record<string, string>;
    source: string;
};

/** One tick in a mission's checklist */
export type Rule = { label: string; test: (f: Facts) => boolean };

// ---------- reading facts ----------
/** The frame closest to time t */
export const frameAt = (f: Facts, t: number): Frame => f.frames.reduce((best, fr) => (Math.abs(fr.t - t) < Math.abs(best.t - t) ? fr : best));
/** Everything on screen when the scene ends */
export const endMobs = (f: Facts): Record<string, MobFacts> => f.frames[f.frames.length - 1].mobs;
export const mobAt = (f: Facts, id: string, t: number): MobFacts | undefined => frameAt(f, t).mobs[id];
export const endMob = (f: Facts, id: string): MobFacts | undefined => endMobs(f)[id];
export const some = (f: Facts, pred: (mobs: Record<string, MobFacts>, t: number) => boolean) => f.frames.some((fr) => pred(fr.mobs, fr.t));

export const near = (a: number, b: number, tol = 0.05) => Math.abs(a - b) <= tol;
export const width = (m: MobFacts) => m.bbox[2] - m.bbox[0];
export const height = (m: MobFacts) => m.bbox[3] - m.bbox[1];
export const cx = (m: MobFacts) => (m.bbox[0] + m.bbox[2]) / 2;
export const cy = (m: MobFacts) => (m.bbox[1] + m.bbox[3]) / 2;

// ---------- colours ----------
export function hexToRgb(hex: string): number[] {
    const h = hex.replace("#", "");
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
/** A palette name ("blue") or a hex ("#101820") as 0..1 components */
export const colorOf = (f: Facts, name: string): number[] => hexToRgb(f.palette[name] ?? name);
export const isColor = (f: Facts, rgb: number[] | null | undefined, name: string, tol = 0.04) => !!rgb && colorOf(f, name).every((c, i) => near(c, rgb[i], tol));
