// Simple structure rules for House Architect.
// SIMPLIFIED for learning: a beam is checked for deflection only (sag), under an even load, with one timber stiffness.
// This is NOT engineering advice and must not be used to build anything real.

export const E_TIMBER = 11000; // N/mm², a typical softwood stiffness, simplified
export const SAG_LIMIT = 360; // sag must stay under span / 360 (a common comfort limit for floors)

export type Section = { id: string; b: number; h: number };

/** Second moment of area of a rectangle: I = b h³ / 12 (mm⁴) */
export const secondMoment = (b: number, h: number) => (b * h ** 3) / 12;

/** Mid-span sag of a simply supported beam under an even load: 5 w L⁴ / (384 E I). w in N/mm (= kN/m), L in mm. */
export const sagMm = (w: number, spanMm: number, s: { b: number; h: number }, E = E_TIMBER) => (5 * w * spanMm ** 4) / (384 * E * secondMoment(s.b, s.h));

export const sagOk = (w: number, spanMm: number, s: { b: number; h: number }) => sagMm(w, spanMm, s) <= spanMm / SAG_LIMIT;

/** Longest span (mm) where the sag is still within span / 360. Solves 5 w L⁴ / (384 E I) = L / 360 for L. */
export const maxSpanMm = (w: number, s: { b: number; h: number }, E = E_TIMBER) => Math.cbrt((384 * E * secondMoment(s.b, s.h)) / (5 * w * SAG_LIMIT));

/** The smallest (least stiff) section that passes, or null */
export function smallestPassing(sections: Section[], w: number, spanMm: number): Section | null {
    const sorted = [...sections].sort((a, b) => secondMoment(a.b, a.h) - secondMoment(b.b, b.h));
    return sorted.find((s) => sagOk(w, spanMm, s)) ?? null;
}

/** The widest joist spacing (mm) that still passes. Load on one joist = floor load (kN/m²) × spacing (m). */
export function widestSpacing(spacings: number[], floorKnM2: number, spanMm: number, s: { b: number; h: number }): number | null {
    const ok = spacings.filter((sp) => sagOk(floorKnM2 * (sp / 1000), spanMm, s));
    return ok.length ? Math.max(...ok) : null;
}

/** A square pad footing: area = load / soil strength, side = √area */
export const padSideM = (loadKn: number, soilKpa: number) => Math.sqrt(loadKn / soilKpa);

/** A lintel should rest on the wall at least this much each side of the opening (simplified) */
export const LINTEL_BEARING = 150;
export const lintelMinMm = (openMm: number) => openMm + 2 * LINTEL_BEARING;

// ---------- load-bearing walls ----------
export type Wall = { id: string; x1: number; y1: number; x2: number; y2: number; exterior: boolean };
export type WallPlan = { w: number; h: number; joist: "x" | "y"; walls: Wall[] };

/** The direction a wall runs along */
export const wallRuns = (w: Wall): "x" | "y" => (w.y1 === w.y2 ? "x" : "y");

/** Simplified rule: outside walls carry load. An inside wall carries load when it crosses the joists (they rest on it). */
export const carriesLoad = (plan: WallPlan, w: Wall) => w.exterior || wallRuns(w) !== plan.joist;

/** The inside walls the player has to sort out */
export const insideWalls = (plan: WallPlan) => plan.walls.filter((w) => !w.exterior);

export const correctWalls = (plan: WallPlan, want: "bearing" | "free") => insideWalls(plan).filter((w) => carriesLoad(plan, w) === (want === "bearing")).map((w) => w.id);
