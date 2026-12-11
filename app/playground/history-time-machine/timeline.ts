// The timeline ruler. It is a "piecewise" scale: the line is cut into six stretches and each stretch has its own ruler.
// Deep prehistory is squeezed into a short stretch and the last two centuries get a long one,
// so one picture holds three million years and still lets you see the year the Moon landing happened.
import { REF_YEAR, agoLabel, plain, toLine, fromLine } from "./dates";

export const TOTAL = 2600; // length of the whole line, in "position units"
export const MAX_ZOOM = 60;
export const START_YEAR = -3000000;
export const END_YEAR = REF_YEAR;

/** [year, position] pairs. Between two pairs the scale is a straight line. */
export const ANCHORS: [number, number][] = [
    [-3000000, 0],
    [-100000, 300],
    [-10000, 600],
    [-1000, 1200],
    [1000, 1800],
    [1800, 2200],
    [2025, 2600],
];

const anchorLine = ANCHORS.map(([y, p]) => [toLine(y), p] as [number, number]);

/** Position (0 to TOTAL) of a year. Years outside the line are held at the ends. */
export const toPos = (year: number) => {
    const v = toLine(year);
    if (v <= anchorLine[0][0]) return 0;
    for (let i = 1; i < anchorLine.length; i++) {
        const [y0, p0] = anchorLine[i - 1];
        const [y1, p1] = anchorLine[i];
        if (v <= y1) return p0 + ((v - y0) / (y1 - y0)) * (p1 - p0);
    }
    return TOTAL;
};

/** The number-line value (see toLine) at a position. Not rounded. */
export const posToLine = (pos: number) => {
    const p = Math.max(0, Math.min(TOTAL, pos));
    for (let i = 1; i < anchorLine.length; i++) {
        const [y0, p0] = anchorLine[i - 1];
        const [y1, p1] = anchorLine[i];
        if (p <= p1) return y0 + ((p - p0) / (p1 - p0)) * (y1 - y0);
    }
    return anchorLine[anchorLine.length - 1][0];
};

/** The year at a position, as a whole year with no year 0 */
export const fromPos = (pos: number) => fromLine(Math.round(posToLine(pos)));

/** How many position units one year takes on each stretch: the ruler gets finer towards today. */
export const density = (i: number) => (anchorLine[i + 1][1] - anchorLine[i][1]) / (anchorLine[i + 1][0] - anchorLine[i][0]);

export const SEGMENT_NOTES = [
    "Deep past: 3 million to 100,000 years ago",
    "Ice Age: 100,000 to 10,000 years ago",
    "Farms and cities: 10,000 BCE to 1000 BCE",
    "Ancient world: 1000 BCE to 1000 CE",
    "Middle ages on: 1000 to 1800",
    "Modern times: 1800 to today, the finest ruler",
];
/** The short name of a stretch, for small labels */
export const segmentName = (i: number) => SEGMENT_NOTES[i].split(":")[0];

// ---------- the camera ----------
export type Cam = { k: number; c: number }; // zoom and centre position
export const clampCam = (cam: Cam): Cam => {
    const k = Math.max(1, Math.min(MAX_ZOOM, cam.k));
    const half = TOTAL / k / 2;
    return { k, c: Math.max(half, Math.min(TOTAL - half, cam.c)) };
};
/** Camera that shows the years `a` to `b` with a little room around them */
export const camFor = (a: number, b: number): Cam => {
    const p0 = toPos(a);
    const p1 = toPos(b);
    const width = Math.max(30, (p1 - p0) * 1.4);
    return clampCam({ k: TOTAL / width, c: (p0 + p1) / 2 });
};
/** Zoom by `factor`, keeping the position under `anchorFrac` (0 to 1 across the view) where it is */
export const zoomCam = (cam: Cam, factor: number, anchorFrac: number): Cam => {
    const w = TOTAL / cam.k;
    const at = cam.c - w / 2 + anchorFrac * w;
    const k = Math.max(1, Math.min(MAX_ZOOM, cam.k * factor));
    const nw = TOTAL / k;
    return clampCam({ k, c: at - anchorFrac * nw + nw / 2 });
};

// ---------- ticks ----------
export type Tick = { year: number; pos: number; label: string; big: boolean };

const niceStep = (min: number) => {
    const pow = Math.pow(10, Math.floor(Math.log10(min)));
    for (const m of [1, 2, 5, 10]) if (m * pow >= min) return m * pow;
    return 10 * pow;
};

/** Tick marks for the stretch of the line between positions `p0` and `p1`, at least `gapPx` apart on screen. */
export const ticksFor = (p0: number, p1: number, pxPerPos: number, gapPx = 80): Tick[] => {
    const out: Tick[] = [];
    for (let i = 0; i < ANCHORS.length - 1; i++) {
        const [ya, pa] = ANCHORS[i];
        const [yb, pb] = ANCHORS[i + 1];
        const lo = Math.max(p0, pa);
        const hi = Math.min(p1, pb);
        if (hi < lo) continue;
        const yearsPerPx = 1 / (density(i) * pxPerPos);
        const step = niceStep(yearsPerPx * gapPx);
        const inAgo = yb <= -10000;
        // years of the visible part of this stretch
        const yLo = ya + ((lo - pa) / (pb - pa)) * (yb - ya);
        const yHi = ya + ((hi - pa) / (pb - pa)) * (yb - ya);
        if (inAgo) {
            const agoHi = REF_YEAR - yLo;
            const agoLo = REF_YEAR - yHi;
            for (let a = Math.ceil(agoLo / step) * step; a <= agoHi + 1e-6; a += step) {
                const year = REF_YEAR - a;
                if (year < ya - 1e-6 || year > yb + 1e-6) continue;
                out.push({ year, pos: toPos(year), label: agoLabel(a), big: a % (step * 5) === 0 });
            }
        } else {
            for (let y = Math.ceil(yLo / step) * step; y <= yHi + 1e-6; y += step) {
                if (y === 0) continue;
                if (y < ya - 1e-6 || y > yb + 1e-6) continue;
                out.push({ year: y, pos: toPos(y), label: y < 0 ? `${plain(-y)} BCE` : `${Math.round(y)} CE`, big: Math.round(y / step) % 5 === 0 });
            }
        }
    }
    // a tick on a stretch border can appear twice
    const seen = new Set<number>();
    return out.filter((t) => (seen.has(Math.round(t.pos * 100)) ? false : (seen.add(Math.round(t.pos * 100)), true))).sort((a, b) => a.pos - b.pos);
};

// ---------- markers ----------
export type MarkerIn = { id: string; pos: number; prio: number };
export type MarkerOut = { id: string; pos: number; lane: number };

/** Choose which markers to draw so that none sit closer than `gapPx` in the same lane. Important ones win. */
export const layoutMarkers = (items: MarkerIn[], pxPerPos: number, gapPx: number, lanes: number): MarkerOut[] => {
    const order = [...items].sort((a, b) => b.prio - a.prio || a.pos - b.pos);
    const taken: number[][] = Array.from({ length: lanes }, () => []);
    const out: MarkerOut[] = [];
    for (const m of order) {
        for (let lane = 0; lane < lanes; lane++) {
            if (taken[lane].every((p) => Math.abs(p - m.pos) * pxPerPos >= gapPx)) {
                taken[lane].push(m.pos);
                out.push({ id: m.id, pos: m.pos, lane });
                break;
            }
        }
    }
    return out.sort((a, b) => a.pos - b.pos);
};

// ---------- deep time ----------
/** The "deep time" ladder uses a logarithmic ruler: each step down is ten times further back. */
export const deepPos = (agoYears: number, top = 10) => {
    const v = Math.log10(Math.max(1, agoYears));
    return Math.max(0, Math.min(1, v / top));
};
