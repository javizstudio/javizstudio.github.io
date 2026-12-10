import { analyse } from "./analyse";
import { assets } from "./m-assets";
import { basics } from "./m-basics";
import { style } from "./m-style";
import type { SvgMission } from "./types";

export type { SvgMission } from "./types";

export const WORLDS = [
    { icon: "🖼", title: "The canvas", summary: "viewBox, coordinates, rect, circle, ellipse, polygon and polyline." },
    { icon: "🎨", title: "Paint", summary: "fill, stroke, line ends and corners, layers and opacity." },
    { icon: "✒", title: "Paths", summary: "M, L, H, V, Z, curves with Q and C, and arcs with A. Drag the points." },
    { icon: "📦", title: "Groups and reuse", summary: "<g>, transform (rotate, scale, order), <defs>, <use> and <symbol>." },
    { icon: "🌈", title: "Gradients and masks", summary: "linear and radial gradients, clipPath and mask." },
    { icon: "🎯", title: "Palette and shading", summary: "Few colours, contrast, a light side and a dark side. Your first asset: the coin." },
    { icon: "👾", title: "Pixel art and crisp edges", summary: "Whole-number rects, crispEdges, the half-pixel trap. Asset: the enemy." },
    { icon: "🧱", title: "Tiles and backgrounds", summary: "Tiles that join, a sky, parallax layers. Assets: platform, ground, sky." },
    { icon: "🎞", title: "Sprites and animation", summary: "Sprite sheets, walk cycles. Assets: player, heart, flag." },
    { icon: "🧰", title: "UI and export", summary: "Buttons, a score panel, and files other programs can open." },
] as const;

export const RANKS = [
    { from: 0, icon: "✏", title: "Doodler" },
    { from: 4, icon: "🖍", title: "Shape Maker" },
    { from: 12, icon: "✒", title: "Path Drawer" },
    { from: 22, icon: "🎨", title: "Colour Artist" },
    { from: 30, icon: "👾", title: "Sprite Artist" },
    { from: 38, icon: "🏅", title: "Game Artist" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏆", title: "SVG Game Artist" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export const missions: SvgMission[] = [...basics, ...style, ...assets];

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);

export type Verdict = { passed: boolean; message: string; svg?: string; warnings: string[] };

/** Runs a mission's check on the player's SVG. */
export function checkMission(m: SvgMission, code: string): Verdict {
    const a = analyse(code);
    if (!a.ok) return { passed: false, message: a.error, warnings: [] };
    const problem = m.check(a.ctx);
    if (problem) return { passed: false, message: problem, warnings: a.warnings, svg: a.svg };
    return { passed: true, message: "", warnings: a.warnings, svg: a.svg };
}
