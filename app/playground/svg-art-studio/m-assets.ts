// Worlds 9 and 10: sprite sheets and animation, heart and flag, UI pieces and export.

import { bright, centreX, first, frameDiff, framePainted, insideViewBox, isRed, needEmpty, needPoint, sliceSheet, viewBoxIs } from "./mhelp";
import type { Ctx } from "./analyse";
import { hueSat } from "./colour";
import { pixel } from "./raster";
import { svgWrap, type SvgMission } from "./types";

const FW = 16;
const FH = 24;

/** One frame of the hero: head, body, two legs [x, height, x, height]. Cell coordinates, moved by `ox`. */
export const heroFrame = (ox: number, legs: [number, number, number, number]) =>
    `<g transform="translate(${ox} 0)">` +
    `<rect x="4" y="1" width="8" height="8" rx="2" fill="#fcd9b6"/><rect x="4" y="1" width="8" height="3" rx="1.5" fill="#7c3aed"/>` +
    `<rect x="6" y="5" width="1" height="2" fill="#1e293b"/><rect x="9" y="5" width="1" height="2" fill="#1e293b"/>` +
    `<rect x="4" y="9" width="8" height="8" rx="1.5" fill="#2563eb"/>` +
    `<rect x="${legs[0]}" y="17" width="3" height="${legs[1]}" fill="#1e293b"/><rect x="${legs[2]}" y="17" width="3" height="${legs[3]}" fill="#1e293b"/></g>`;

export const IDLE: [number, number, number, number] = [4, 6, 9, 6];
export const WALK: Array<[number, number, number, number]> = [
    [3, 6, 10, 5],
    [5, 6, 8, 6],
    [10, 5, 3, 6],
    [8, 4, 5, 6],
];

const sheet = (w: number, frames: Array<[number, number, number, number]>) => svgWrap(`0 0 ${w} ${FH}`, frames.map((l, i) => heroFrame(i * FW, l)).join("\n"));

/** Frames cut out of the sheet, or an error message */
function frames(c: Ctx, count: number): { fr: ReturnType<typeof sliceSheet> & object } | string {
    const r = c.raster(1);
    const fr = sliceSheet(r, FW, FH);
    if (!fr || fr.length !== count) return `The sheet must be ${count * FW} wide and ${FH} tall, so it holds ${count} frames of ${FW}×${FH}.`;
    return { fr };
}

/** No shape may cross from one frame into the next */
function stayInCells(c: Ctx): string | null {
    for (const it of c.items) {
        const b = c.box(it);
        if (!b) continue;
        const a = Math.floor((b[0] + 1e-6) / FW), z = Math.floor((b[2] - 1e-6) / FW);
        if (a !== z) return `A <${it.tag}> crosses the border between frame ${a + 1} and frame ${z + 1}. Each frame is ${FW} wide. Keep every shape inside its own frame.`;
    }
    return null;
}

const walkCheck = (c: Ctx, count: number, first0: number): string | null => {
    const f = frames(c, count);
    if (typeof f === "string") return f;
    const fr = f.fr;
    for (let i = 0; i < count; i++) if (framePainted(fr[i]) < 40) return `Frame ${i + 1} is empty or tiny. Draw the character in every frame.`;
    for (let i = 0; i < count; i++) {
        const cx = centreX(fr[i]);
        if (cx < 5.5 || cx > 10.5) return `The character in frame ${i + 1} is not in the middle of its frame (centre x is ${cx.toFixed(1)}, it should be near 8).`;
    }
    const up = framePainted(fr[0], 0, 14);
    for (let i = 1; i < count; i++) {
        if (frameDiff(fr[0], fr[i], 0, 14) > up * 0.12) return `The head and body in frame ${i + 1} do not match frame 1. In a walk cycle only the legs move.`;
    }
    const walk = fr.slice(first0);
    for (let i = 0; i < walk.length; i++) {
        const a = walk[i], b = walk[(i + 1) % walk.length];
        if (frameDiff(a, b, 14, 24) < 8) return `The legs look the same in walk frame ${i + 1} and walk frame ${((i + 1) % walk.length) + 1}. Change the legs so something moves.`;
    }
    return stayInCells(c);
};

export const assets: SvgMission[] = [
    // ------------------------------------------------------------ world 8: sprites and animation
    {
        id: "sheet",
        world: 8,
        icon: "🎞",
        title: "Sprite sheets",
        editor: "code",
        story: "A sprite sheet puts animation frames side by side in one picture. Every frame has the same size. Four frames of 16 by 24 make a sheet 64 wide and 24 tall. The game cuts out frame 1 at x=0, frame 2 at x=16, frame 3 at x=32 and so on.",
        goal: "Make the sheet 64×24 with the same hero in all four frames. The hero is drawn once in <defs> (id \"hero\"). Add three more <use> tags at x=16, x=32 and x=48. No shape may cross into the next frame.",
        hint: '<use href="#hero" x="16"/> <use href="#hero" x="32"/> <use href="#hero" x="48"/>',
        learned: "A sprite sheet is frames of one fixed size, side by side. Frame n starts at x = n × frame width.",
        quiz: { question: "A sheet has 4 frames of 16 wide. Where does the third frame start?", options: ["x = 16", "x = 32", "x = 48"], answer: 1 },
        starter: svgWrap("0 0 64 24", `<defs><g id="hero">${heroFrame(0, IDLE)}</g></defs>\n<use href="#hero" x="0"/>`),
        solution: svgWrap("0 0 64 24", `<defs><g id="hero">${heroFrame(0, IDLE)}</g></defs>\n<use href="#hero" x="0"/>\n<use href="#hero" x="16"/>\n<use href="#hero" x="32"/>\n<use href="#hero" x="48"/>`),
        check: (c) => {
            const vb = viewBoxIs(c, 64, 24);
            if (vb) return vb;
            const f = frames(c, 4);
            if (typeof f === "string") return f;
            for (let i = 0; i < 4; i++) if (framePainted(f.fr[i]) < 40) return `Frame ${i + 1} is empty. Put the hero in every frame.`;
            for (let i = 1; i < 4; i++) if (frameDiff(f.fr[0], f.fr[i]) > 2) return `Frame ${i + 1} is not the same as frame 1. Use x=${i * 16} for the <use>.`;
            return stayInCells(c);
        },
    },
    {
        id: "walk-cycle",
        world: 8,
        icon: "🚶",
        title: "A walk cycle",
        editor: "code",
        story: "A walk is a loop of poses: legs apart, legs together, legs apart the other way, legs together again. Play the frames one after another and the hero walks. The head and body stay put. Only the legs change.",
        goal: "Change the legs in the four frames so every frame differs from the next one (and frame 4 differs from frame 1). Do not move the head or the body.",
        hint: 'Each frame has two leg rects. Move them apart in one frame, together in the next. Make a leg shorter (raised) to show a step. For example x=3 and x=10, then x=5 and x=8.',
        learned: "A walk cycle is a loop of leg poses. Keep the body steady, change the legs, and the last frame leads back to the first.",
        quiz: { question: "In a walk cycle, what should stay the same in every frame?", options: ["The legs", "The head and body position", "Nothing"], answer: 1 },
        starter: svgWrap("0 0 64 24", [IDLE, IDLE, IDLE, IDLE].map((l, i) => heroFrame(i * FW, l)).join("\n")),
        solution: sheet(64, WALK),
        check: (c) => first(viewBoxIs(c, 64, 24), walkCheck(c, 4, 0)),
    },
    {
        id: "player",
        world: 8,
        icon: "🧑",
        title: "Asset: the player",
        editor: "code",
        asset: "player",
        story: "Now your hero for real. The sheet has 5 frames of 16×24: frame 1 is standing still (idle), frames 2 to 5 are the walk. The game shows frame 1 when the hero stands, and loops 2 to 5 when it walks. Draw your own hero!",
        goal: "Make a sheet 80×24 with 5 frames of 16×24. Frame 1 is idle. In frames 2 to 5 only the legs change, and each differs from the next (and frame 5 from frame 2). Keep the hero near the middle of each frame. Nothing crosses a frame border.",
        hint: "Copy the sheet from the last mission and add one more frame at x=64. Then make frame 1 your idle pose, and the other four your walk. You can change colours and the face too.",
        learned: "One sheet, five frames: idle and walk. The game picks the frame to show. This is your player asset.",
        quiz: { question: "How wide is a sheet of 5 frames of 16 units?", options: ["64", "80", "96"], answer: 1 },
        starter: svgWrap("0 0 80 24", heroFrame(0, IDLE)),
        solution: sheet(80, [IDLE, ...WALK]),
        check: (c) => first(viewBoxIs(c, 80, 24), walkCheck(c, 5, 1), c.colors().length >= 3 ? null : "Use at least 3 colours."),
    },
    {
        id: "heart",
        world: 8,
        icon: "❤",
        title: "Asset: the heart",
        editor: "path",
        asset: "heart",
        story: "Hearts show how many lives you have left. A heart is two round bumps on top and a point at the bottom. Draw it with curves. Drag the dots to shape it, and keep it left-right symmetrical.",
        goal: "Draw a red heart in a 16×16 viewBox: a notch (dip) in the middle of the top, two round bumps, a point at the bottom. It must be about symmetrical, and fill 30% to 75% of the picture.",
        hint: 'd="M8 14 C2 10 1 6 4 4 C6 2.5 8 4 8 5.5 C8 4 10 2.5 12 4 C15 6 14 10 8 14 Z" fill="#ef4444"',
        learned: "A heart is two curves meeting at a notch on top and a point at the bottom. Mirror the left side onto the right.",
        quiz: { question: "How do you keep a heart symmetrical?", options: ["Mirror the left side onto the right", "Make it small", "Use only straight lines"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<path d="M8 14 L2 8 L14 8 Z" fill="#ef4444"/>'),
        solution: svgWrap("0 0 16 16", '<path d="M8 14 C2 10 1 6 4 4 C6 2.5 8 4 8 5.5 C8 4 10 2.5 12 4 C15 6 14 10 8 14 Z" fill="#ef4444"/>'),
        check: (c) => {
            const r = c.raster(1);
            let diff = 0, total = 0;
            for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w / 2; x++) {
                const a = r.data[(y * r.w + x) * 4 + 3], b = r.data[(y * r.w + (r.w - 1 - x)) * 4 + 3];
                diff += Math.abs(a - b);
                total += a + b;
            }
            const cov = c.coverage();
            return first(
                viewBoxIs(c, 16, 16),
                cov >= 0.3 && cov <= 0.75 ? null : `The heart fills ${Math.round(cov * 100)}% of the picture. It should fill 30% to 75%.`,
                needPoint(c, 4.5, 5, "The left bump is missing", isRed),
                needPoint(c, 11.5, 5, "The right bump is missing", isRed),
                needEmpty(c, 8, 3, "There is no notch in the middle of the top. A heart dips here"),
                needPoint(c, 8, 12.5, "The point at the bottom is missing"),
                needEmpty(c, 2, 14, "A heart ends in a point. The bottom left corner should be empty"),
                needEmpty(c, 14, 14, "A heart ends in a point. The bottom right corner should be empty"),
                total > 0 && diff / total <= 0.12 ? null : "The heart is not symmetrical. The left half should mirror the right half.",
                insideViewBox(c),
            );
        },
    },
    {
        id: "flag",
        world: 8,
        icon: "🚩",
        title: "Asset: the finish flag",
        editor: "code",
        asset: "flag",
        story: "Every level needs a goal. A flag on a pole is easy to see. Make it 16 wide and 32 tall: a thin pole on the left, and a bright cloth at the top.",
        goal: "In a 16×32 viewBox: a pole on the left (painted at x=3 from y=3 down to y=30, nothing at x=13 low down) and a bright coloured cloth (red, orange or similar, not the pole colour) attached near the top, covering x=6 to 11 at y=5.",
        hint: 'Pole: <rect x="2" y="1" width="2" height="30" fill="#78350f"/>. Cloth: <path d="M4 2 H14 L11 6 L14 10 H4 Z" fill="#ef4444"/>',
        learned: "A goal marker must be easy to spot: a tall shape and a bright colour. Fixed sizes make it simple to place in the level.",
        quiz: { question: "Why is the flag a bright colour?", options: ["So the player can spot the goal", "SVG needs bright colours", "To hide the pole"], answer: 0 },
        starter: svgWrap("0 0 16 32", '<rect x="2" y="1" width="2" height="30" fill="#78350f"/>'),
        solution: svgWrap("0 0 16 32", '<rect x="2" y="1" width="2" height="30" fill="#78350f"/>\n<path d="M4 2 H14 L11 6 L14 10 H4 Z" fill="#ef4444"/>'),
        check: (c) => {
            const pole = c.at(3, 20), cloth = c.at(8, 5);
            const sat = hueSat(cloth).s;
            return first(
                viewBoxIs(c, 16, 32),
                needPoint(c, 3, 3, "The pole should reach up to y=3"),
                needPoint(c, 3, 30, "The pole should reach down to y=30"),
                needEmpty(c, 13, 28, "Keep the lower right empty: only the pole is down there"),
                needPoint(c, 6, 5, "The cloth should cover x=6 at y=5"),
                needPoint(c, 11, 5, "The cloth should cover x=11 at y=5"),
                sat >= 0.45 && cloth.a > 0.9 ? null : "Use a bright, strong colour for the cloth.",
                Math.abs(bright(pole) - bright(cloth)) >= 20 || Math.abs(pole.r - cloth.r) + Math.abs(pole.g - cloth.g) + Math.abs(pole.b - cloth.b) > 80 ? null : "The cloth should look different from the pole.",
                insideViewBox(c),
            );
        },
    },

    // ------------------------------------------------------------ world 9: UI and export
    {
        id: "button",
        world: 9,
        icon: "🔘",
        title: "A button",
        editor: "code",
        story: "Buttons look pressable when they have a light top and a dark bottom, like a raised pad. Rounded corners (rx) feel friendly.",
        goal: "In a 48×16 viewBox: a rounded button (rx 2 or more) with a lighter top and a darker bottom. The corners must be see-through, the middle solid.",
        hint: 'Draw a dark rounded rect first, then a lighter rounded rect over the top part (height 12). Corner: rx="4".',
        learned: "Light on top and dark below makes a flat shape look raised. Rounded corners come from rx and ry.",
        quiz: { question: "Which attribute rounds the corners of a rect?", options: ["round", "rx", "corner"], answer: 1 },
        starter: svgWrap("0 0 48 16", '<rect width="48" height="16" fill="#22c55e"/>'),
        solution: svgWrap(
            "0 0 48 16",
            '<rect width="48" height="16" rx="4" fill="#15803d"/>\n<rect width="48" height="12" rx="4" fill="#22c55e"/>\n<rect x="3" y="2" width="42" height="3" rx="1.5" fill="#86efac" opacity="0.6"/>',
        ),
        check: (c) =>
            first(
                viewBoxIs(c, 48, 16),
                needEmpty(c, 0.3, 0.3, "The top left corner should be see-through. Round it with rx"),
                needEmpty(c, 47.7, 15.7, "The bottom right corner should be see-through. Round it with rx"),
                needPoint(c, 24, 8, "The middle of the button should be solid", (p) => p.a > 0.95),
                bright(c.at(24, 3)) >= bright(c.at(24, 14)) + 25 ? null : "The top of the button should be lighter than the bottom (by at least 25).",
                insideViewBox(c),
            ),
    },
    {
        id: "score-panel",
        world: 9,
        icon: "🏆",
        title: "A score panel",
        editor: "code",
        story: "A score panel is a dark rounded box with a lighter border so it stays readable on any background. Put a coin icon inside. The coin is already stored as a <symbol> in <defs>, so just <use> it.",
        goal: "In a 64×24 viewBox: a dark rounded panel (the middle is dark), a lighter border around it (a stroke), see-through corners, and the coin shown with a <use> inside the panel.",
        hint: '<rect x=".5" y=".5" width="63" height="23" rx="5" fill="#1e293b" stroke="#94a3b8"/> then <use href="#coin" x="6" y="4" width="16" height="16"/>',
        learned: "Panels use a dark fill and a light border. Icons come from <symbol> and <use>.",
        quiz: { question: "Why does the panel have a light border?", options: ["It keeps the panel visible on any background", "Borders are required by SVG", "It makes the panel dark"], answer: 0 },
        starter: svgWrap(
            "0 0 64 24",
            '<defs>\n<symbol id="coin" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="#facc15" stroke="#a16207"/></symbol>\n</defs>\n<rect width="64" height="24" fill="#1e293b"/>',
        ),
        solution: svgWrap(
            "0 0 64 24",
            '<defs>\n<symbol id="coin" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="#facc15" stroke="#a16207"/></symbol>\n</defs>\n<rect x="0.5" y="0.5" width="63" height="23" rx="5" fill="#1e293b" stroke="#94a3b8" stroke-width="1"/>\n<use href="#coin" x="6" y="4" width="16" height="16"/>',
        ),
        check: (c) => {
            const mid = c.at(48, 12);
            const edge = pixel(c.raster(1), 32, 0);
            return first(
                viewBoxIs(c, 64, 24),
                needEmpty(c, 0.2, 0.2, "The corners should be see-through. Round them with rx"),
                mid.a > 0.95 && bright(mid) < 90 ? null : "The middle of the panel should be a dark solid colour.",
                edge.a > 0.9 && bright(edge) >= bright(mid) + 50 ? null : "Add a lighter border: a stroke on the panel rect.",
                c.all("use").some((u) => u.attrs.href === "#coin") ? null : 'Show the coin with <use href="#coin" .../>.',
                needPoint(c, 14, 12, "The coin should be inside the panel on the left", (p) => p.a > 0.9 && p.r > 150 && p.g > 120),
            );
        },
    },
    {
        id: "export",
        world: 9,
        icon: "📦",
        title: "Make a file other programs can open",
        editor: "code",
        story: "To use an SVG outside this page (a game engine, a browser tab, an image viewer) the file needs xmlns=\"http://www.w3.org/2000/svg\" on the <svg>. Also give it a width and height, so it opens at a useful size: a 16 by 16 viewBox at width 64 is shown four times bigger. Engines that want PNG can get one from the Export panel at any scale.",
        goal: "Add the xmlns attribute, a width of 64 and a height of 64 to the <svg> tag. Keep the viewBox at 16 by 16.",
        hint: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 16 16">',
        learned: "A standalone SVG file needs xmlns. width and height set its display size. The viewBox keeps the drawing sharp at any size.",
        quiz: { question: "Which attribute must a standalone .svg file have?", options: ["xmlns=\"http://www.w3.org/2000/svg\"", "onload", "script"], answer: 0 },
        starter: '<svg viewBox="0 0 16 16">\n<circle cx="8" cy="8" r="6.5" fill="#facc15" stroke="#a16207"/>\n</svg>',
        solution: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 16 16">\n<circle cx="8" cy="8" r="6.5" fill="#facc15" stroke="#a16207"/>\n</svg>',
        check: (c) => {
            const tag = /<svg\b[^>]*>/i.exec(c.text)?.[0] ?? "";
            return first(
                viewBoxIs(c, 16, 16),
                /xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/.test(tag) ? null : 'Add xmlns="http://www.w3.org/2000/svg" to the <svg> tag.',
                c.root.attrs.width === "64" ? null : 'Add width="64".',
                c.root.attrs.height === "64" ? null : 'Add height="64".',
                c.items.length ? null : "Keep the coin drawing inside.",
            );
        },
    },
];
