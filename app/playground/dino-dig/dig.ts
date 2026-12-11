// The dig site model. The ground is a grid of cells. Each cell has a hard rock layer on top and soft sand below it.
// A brush removes sand slowly and cannot touch rock. A pick breaks rock, and removes sand quickly,
// but a pick strike that lands on already cleared ground close to a fossil cracks the fossil.

export const CELL = 20;
export const COLS = 18;
export const ROWS = 12;
export const BRUSH_RADIUS = 1.6;
export const PICK_RADIUS = 1.2;
export const PICK_SAND = 3;
/** A pick strike this close (in cells) to a bone, on ground with no rock left, cracks the bone. */
export const CRACK_DIST = 0.8;
/** A pick strike this close to a bone shows a warning. */
export const WARN_DIST = 2.2;
/** A bone counts as found when this share of its cells is clear. */
export const FOUND_SHARE = 0.85;

export type Tool = "brush" | "pick";

export type Cell = { sand: number; rock: number };
export type Bone = { id: number; x: number; y: number; w: number; h: number; cracks: number; found: boolean };
export type Site = { cols: number; rows: number; cells: Cell[]; bones: Bone[] };

export type SiteConfig = { bones: number; sand: number; rock: number; seed: number };

export function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const BONE_W = 4;
const BONE_H = 2;
const SLOT_X = [1, 7, 13];
const SLOT_Y = [1, 5, 9];

/** Bones sit in a loose 3 by 3 pattern so that they are always at least two cells apart. */
export function makeSite(cfg: SiteConfig): Site {
    const r = rng(cfg.seed);
    const slots: [number, number][] = [];
    for (const y of SLOT_Y) for (const x of SLOT_X) slots.push([x, y]);
    for (let i = slots.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    const chosen = slots.slice(0, cfg.bones);
    const bones: Bone[] = chosen.map(([x, y], id) => ({ id, x, y, w: BONE_W, h: BONE_H, cracks: 0, found: false }));
    const cells: Cell[] = Array.from({ length: COLS * ROWS }, () => ({ sand: cfg.sand, rock: 0 }));
    if (cfg.rock > 0) {
        for (const b of bones) {
            for (let cy = b.y - 1; cy < b.y + b.h + 1; cy++) for (let cx = b.x - 1; cx < b.x + b.w + 1; cx++) if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS) cells[cy * COLS + cx].rock = cfg.rock;
        }
    }
    return { cols: COLS, rows: ROWS, cells, bones };
}

/** Distance in cells from a point to a bone's rectangle (0 inside it). */
export function distToBone(b: Bone, px: number, py: number): number {
    const dx = Math.max(b.x - px, 0, px - (b.x + b.w));
    const dy = Math.max(b.y - py, 0, py - (b.y + b.h));
    return Math.hypot(dx, dy);
}

export const cellAt = (s: Site, cx: number, cy: number): Cell | undefined => (cx < 0 || cy < 0 || cx >= s.cols || cy >= s.rows ? undefined : s.cells[cy * s.cols + cx]);
const clear = (c: Cell) => c.sand === 0 && c.rock === 0;

export function clearShare(s: Site, b: Bone): number {
    let n = 0;
    for (let cy = b.y; cy < b.y + b.h; cy++) for (let cx = b.x; cx < b.x + b.w; cx++) if (clear(cellAt(s, cx, cy)!)) n++;
    return n / (b.w * b.h);
}

export type Strike = { site: Site; changed: number; cracked: number[]; warn: boolean; found: number[] };

/** One brush stroke or pick strike at a point (in cells, 0..cols and 0..rows). Returns a new site. */
export function strike(site: Site, tool: Tool, px: number, py: number): Strike {
    const cells = site.cells.map((c) => ({ ...c }));
    const bones = site.bones.map((b) => ({ ...b }));
    const next: Site = { cols: site.cols, rows: site.rows, cells, bones };
    const radius = tool === "brush" ? BRUSH_RADIUS : PICK_RADIUS;
    const cracked: number[] = [];
    let warn = false;
    let changed = 0;
    if (tool === "pick") {
        const centre = cellAt(site, Math.floor(px), Math.floor(py));
        const onRock = !!centre && centre.rock > 0;
        for (const b of bones) {
            if (b.found) continue;
            const d = distToBone(b, px, py);
            if (d <= WARN_DIST) warn = true;
            if (d <= CRACK_DIST && !onRock) {
                b.cracks++;
                cracked.push(b.id);
            }
        }
    }
    for (let cy = Math.floor(py - radius); cy <= Math.ceil(py + radius); cy++) {
        for (let cx = Math.floor(px - radius); cx <= Math.ceil(px + radius); cx++) {
            const c = cellAt(next, cx, cy);
            if (!c || Math.hypot(cx + 0.5 - px, cy + 0.5 - py) > radius) continue;
            if (tool === "brush") {
                if (c.rock === 0 && c.sand > 0) {
                    c.sand--;
                    changed++;
                }
            } else if (c.rock > 0) {
                c.rock--;
                changed++;
            } else if (c.sand > 0) {
                c.sand = Math.max(0, c.sand - PICK_SAND);
                changed++;
            }
        }
    }
    const found: number[] = [];
    for (const b of bones) {
        if (!b.found && clearShare(next, b) >= FOUND_SHARE) {
            b.found = true;
            found.push(b.id);
        }
    }
    return { site: next, changed, cracked, warn, found };
}

export const allFound = (s: Site) => s.bones.every((b) => b.found);
export const totalCracks = (s: Site) => s.bones.reduce((n, b) => n + b.cracks, 0);
export const digStars = (cracks: number) => (cracks === 0 ? 3 : cracks <= 2 ? 2 : 1);

/** A careful player: pick rock above each bone, then brush the sand. Used to prove that every site can be dug. */
export function solveSite(site: Site): { site: Site; cracks: number; strikes: number } {
    let s = site;
    let strikes = 0;
    const go = (tool: Tool, x: number, y: number) => {
        s = strike(s, tool, x, y).site;
        strikes++;
    };
    for (const b of site.bones) {
        for (let cy = b.y; cy < b.y + b.h; cy++) {
            for (let cx = b.x; cx < b.x + b.w; cx++) {
                while (cellAt(s, cx, cy)!.rock > 0) go("pick", cx + 0.5, cy + 0.5);
            }
        }
        for (let guard = 0; guard < 200 && !s.bones[b.id].found; guard++) {
            let did = false;
            for (let cy = b.y; cy < b.y + b.h; cy++) {
                for (let cx = b.x; cx < b.x + b.w; cx++) {
                    const c = cellAt(s, cx, cy)!;
                    if (c.rock === 0 && c.sand > 0) {
                        go("brush", cx + 0.5, cy + 0.5);
                        did = true;
                    }
                }
            }
            if (!did) break;
        }
    }
    return { site: s, cracks: totalCracks(s), strikes };
}
