// Worlds 5 to 8: gradients, clips and masks, palettes and shading, pixel art, tiles and backgrounds.

import { contrast, hueSat, parseColor } from "./colour";
import { bright, edgeMismatch, first, insideViewBox, isBlue, isGreen, isLight, isYellow, needEmpty, needPoint, viewBoxIs } from "./mhelp";
import { pixel, resolvePaint } from "./raster";
import { svgWrap, type SvgMission } from "./types";

const NS = 'xmlns="http://www.w3.org/2000/svg"';

export const style: SvgMission[] = [
    // ------------------------------------------------------------ world 4: gradients, clips, masks
    {
        id: "linear-gradient",
        world: 4,
        icon: "🌅",
        title: "Linear gradients",
        editor: "code",
        story: "A gradient fades from one colour to another. Define a <linearGradient id=\"sky\"> in <defs> with two <stop> colours, then use it as fill=\"url(#sky)\". x1,y1 to x2,y2 is the direction: 0,0 to 0,1 goes from top to bottom.",
        goal: "Fill the square with a gradient from dark blue at the top (#1e3a8a) to light blue at the bottom (#bae6fd).",
        hint: '<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#bae6fd"/></linearGradient>',
        learned: "Gradients live in <defs> and are used with fill=\"url(#id)\". The stops set the colours, x1 y1 x2 y2 set the direction.",
        quiz: { question: "How do you use a gradient with id=\"sky\"?", options: ['fill="sky"', 'fill="url(#sky)"', 'gradient="sky"'], answer: 1 },
        starter: svgWrap("0 0 16 16", '<rect width="16" height="16" fill="#3b82f6"/>'),
        solution: svgWrap(
            "0 0 16 16",
            '<defs>\n<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#bae6fd"/></linearGradient>\n</defs>\n<rect width="16" height="16" fill="url(#sky)"/>',
        ),
        check: (c) => {
            const lg = c.all("linearGradient")[0];
            if (!lg) return "Add a <linearGradient> inside <defs>.";
            if (lg.children.filter((s) => s.tag === "stop").length < 2) return "A gradient needs at least two <stop> tags.";
            const top = c.at(8, 1), bot = c.at(8, 15);
            return first(
                c.items.some((i) => resolvePaint(i.style.fill, c.scene.ids)?.kind === "grad") ? null : 'Use the gradient: fill="url(#your-id)".',
                bright(top) <= bright(bot) - 60 ? null : "The top should be much darker than the bottom. Check the direction (x1 y1 x2 y2) and the stops.",
                Math.abs(bright(c.at(1, 8)) - bright(c.at(15, 8))) < 12 ? null : "The gradient should go from top to bottom, not sideways.",
                isBlue(top) ? null : "The top should be dark blue.",
            );
        },
    },
    {
        id: "radial-gradient",
        world: 4,
        icon: "🔮",
        title: "Radial gradients",
        editor: "code",
        story: "A <radialGradient> spreads colour outward from a centre, like a glow. offset 0 is the centre and offset 1 is the edge. Great for orbs, gems and shiny balls.",
        goal: "Fill the circle with a radialGradient: white in the centre (offset 0) fading to orange (#f97316) at the edge (offset 1).",
        hint: '<radialGradient id="glow"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f97316"/></radialGradient>',
        learned: "radialGradient fades outward from the centre. By default the centre is in the middle of the shape.",
        quiz: { question: "In a radialGradient, what is offset 0?", options: ["The centre", "The edge", "The top"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<circle cx="8" cy="8" r="7" fill="#f97316"/>'),
        solution: svgWrap(
            "0 0 16 16",
            '<defs>\n<radialGradient id="glow"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f97316"/></radialGradient>\n</defs>\n<circle cx="8" cy="8" r="7" fill="url(#glow)"/>',
        ),
        check: (c) => {
            if (!c.all("radialGradient").length) return "Add a <radialGradient> inside <defs>.";
            const mid = c.at(8, 8), edge = c.at(8, 14.5);
            return first(
                c.items.some((i) => resolvePaint(i.style.fill, c.scene.ids)?.kind === "grad") ? null : 'Use the gradient: fill="url(#your-id)".',
                bright(mid) >= bright(edge) + 50 ? null : "The middle should be much lighter than the edge.",
                isLight(mid) ? null : "The centre should be nearly white.",
                edge.a > 0.5 && hueSat(edge).h < 45 && hueSat(edge).h > 10 ? null : "The edge should be orange.",
            );
        },
    },
    {
        id: "clip",
        world: 4,
        icon: "✂",
        title: "Clipping",
        editor: "code",
        story: "A <clipPath> is a cookie cutter. Only the part of a shape inside the cutter is shown. Put shapes in <clipPath id=\"cut\"> and add clip-path=\"url(#cut)\" to what you want to cut.",
        goal: "Cut the orange circle so only its top half shows (a dome). Use a clipPath with a rect from 0,0 of size 16 by 8.",
        hint: '<clipPath id="top"><rect width="16" height="8"/></clipPath> then add clip-path="url(#top)" to the circle.',
        learned: "clipPath hides everything outside its shapes. It is a hard edge. Use mask for soft edges.",
        quiz: { question: "What does a clipPath do?", options: ["Shows only the part inside its shapes", "Makes shapes bigger", "Adds a border"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<circle cx="8" cy="8" r="7" fill="orange"/>'),
        solution: svgWrap(
            "0 0 16 16",
            '<defs>\n<clipPath id="top"><rect width="16" height="8"/></clipPath>\n</defs>\n<circle cx="8" cy="8" r="7" fill="orange" clip-path="url(#top)"/>',
        ),
        check: (c) =>
            first(
                c.all("clipPath").length ? null : "Add a <clipPath> inside <defs>.",
                c.items.some((i) => i.refs.some((r) => r.kind === "clip")) ? null : 'Use it: add clip-path="url(#your-id)" to the circle.',
                needPoint(c, 8, 3, "The top half is missing"),
                needPoint(c, 8, 7.5, "The dome should reach down to y=8"),
                needEmpty(c, 8, 10, "The bottom half is still there"),
                needEmpty(c, 8, 13, "The bottom half is still there"),
            ),
    },
    {
        id: "mask",
        world: 4,
        icon: "🌫",
        title: "Masks",
        editor: "code",
        story: "A <mask> is like a clipPath with soft edges. White parts of the mask show the shape. Black parts hide it. Grey is half. A gradient from white to black makes a smooth fade.",
        goal: "Make the blue square fade out from left (visible) to right (hidden). Mask it with a rect filled by a white-to-black gradient.",
        hint: '<mask id="fade"><rect width="16" height="16" fill="url(#g)"/></mask> with <linearGradient id="g"> from white (offset 0) to black (offset 1). Then mask="url(#fade)".',
        learned: "A mask uses brightness: white shows, black hides, grey is in between. Gradients make fades.",
        quiz: { question: "In a mask, what does black do?", options: ["Hides the shape", "Shows the shape", "Colours the shape black"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<rect width="16" height="16" fill="#3b82f6"/>'),
        solution: svgWrap(
            "0 0 16 16",
            '<defs>\n<linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>\n<mask id="fade"><rect width="16" height="16" fill="url(#g)"/></mask>\n</defs>\n<rect width="16" height="16" fill="#3b82f6" mask="url(#fade)"/>',
        ),
        check: (c) =>
            first(
                c.all("mask").length ? null : "Add a <mask> inside <defs>.",
                c.items.some((i) => i.refs.some((r) => r.kind === "mask")) ? null : 'Use it: add mask="url(#your-id)" to the square.',
                c.at(1, 8).a > 0.8 ? null : "The left side should still be visible.",
                c.at(15, 8).a < 0.25 ? null : "The right side should fade away.",
                c.at(8, 8).a > 0.3 && c.at(8, 8).a < 0.7 ? null : "The middle should be half visible.",
                isBlue({ ...c.at(1, 8), a: 1 }) ? null : "The square should stay blue.",
            ),
    },

    // ------------------------------------------------------------ world 5: palette and shading
    {
        id: "palette",
        world: 5,
        icon: "🎨",
        title: "A small palette",
        editor: "code",
        story: "Good game art uses few colours, and uses them again and again. A palette of 3 or 4 colours makes everything look like it belongs together. This mushroom uses too many.",
        goal: "Edit the mushroom so it uses 3 or 4 different colours in total (fills and strokes). It must still look like a mushroom: at least 4 shapes.",
        hint: 'Make the two stem colours the same. Make the two cap reds the same. Make the two white spots the same.',
        learned: "A small palette makes art match. Reuse the same few colours for fills and outlines.",
        quiz: { question: "Why do game artists limit their palette?", options: ["So the art looks consistent", "Because SVG only allows 4 colours", "To make files bigger"], answer: 0 },
        starter: svgWrap(
            "0 0 16 16",
            '<rect x="6" y="9" width="4" height="5" fill="#fde68a" stroke="#7f1d1d" stroke-width="1"/>\n<rect x="6.5" y="9.5" width="1.5" height="4" fill="#fcd34d"/>\n<ellipse cx="8" cy="7" rx="7" ry="5" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>\n<ellipse cx="6" cy="4.5" rx="3" ry="1.5" fill="#ef4444"/>\n<circle cx="5" cy="7" r="1.5" fill="#ffffff"/>\n<circle cx="11" cy="6" r="1.5" fill="#f5f5f5"/>',
        ),
        solution: svgWrap(
            "0 0 16 16",
            '<rect x="6" y="9" width="4" height="5" fill="#fde68a" stroke="#7f1d1d" stroke-width="1"/>\n<rect x="6.5" y="9.5" width="1.5" height="4" fill="#fde68a"/>\n<ellipse cx="8" cy="7" rx="7" ry="5" fill="#dc2626" stroke="#7f1d1d" stroke-width="1"/>\n<ellipse cx="6" cy="4.5" rx="3" ry="1.5" fill="#dc2626"/>\n<circle cx="5" cy="7" r="1.5" fill="#ffffff"/>\n<circle cx="11" cy="6" r="1.5" fill="#ffffff"/>',
        ),
        check: (c) => {
            const n = c.colors().length;
            return first(
                c.items.length >= 4 ? null : "Keep the mushroom: at least 4 shapes.",
                n > 4 ? `You use ${n} colours. Use at most 4.` : null,
                n < 3 ? `You use ${n} colours. Use at least 3 so it still looks like a mushroom.` : null,
                c.coverage() >= 0.25 ? null : "The mushroom is too small.",
            );
        },
    },
    {
        id: "contrast",
        world: 5,
        icon: "🌗",
        title: "Contrast",
        editor: "code",
        story: "Art must be easy to see. Contrast is the difference between a shape and what is behind it. A dim gem on a dark menu is hard to find. The web rule of thumb: a contrast ratio of at least 4.5 to 1.",
        goal: "The gem sits on a dark panel (#1e293b, the dark preview background). Change its fill so the contrast ratio is at least 4.5. Try a bright colour such as #22d3ee.",
        hint: 'fill="#22d3ee" is bright cyan, with a contrast of about 8 against the dark panel.',
        learned: "Contrast is the brightness gap between a shape and its background. Aim for 4.5 or more for things players must see.",
        quiz: { question: "Which gem is easiest to see on a very dark background?", options: ["Dark grey", "Bright cyan", "Dark blue"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<polygon points="8,1 14,8 8,15 2,8" fill="#334155"/>'),
        solution: svgWrap("0 0 16 16", '<polygon points="8,1 14,8 8,15 2,8" fill="#22d3ee"/>'),
        check: (c) => {
            const it = [...c.items].sort((a, b) => c.fillArea(b) - c.fillArea(a))[0];
            if (!it) return "Keep the gem.";
            const col = c.fillColor(it);
            const bg = parseColor("#1e293b")!;
            if (!col) return "The gem needs a fill colour.";
            const r = contrast(col, bg);
            return r >= 4.5 ? null : `The contrast ratio is ${r.toFixed(1)}. It needs to be 4.5 or more. Use a brighter colour.`;
        },
    },
    {
        id: "shading",
        world: 5,
        icon: "☀",
        title: "Light side and dark side",
        editor: "code",
        story: "Shapes look round when one side is light and the other is dark. Pick a light direction, for example from the top left. Then paint a lighter colour on the top left and a darker colour on the bottom right.",
        goal: "Shade the blue ball: light from the top left. The top left (5.5, 5.5) must be at least 50 brighter than the bottom right (10.5, 10.5). Use a radialGradient, or extra shapes.",
        hint: 'A radialGradient with cx="0.35" cy="0.35" r="0.8", going from a light blue to a dark blue, works well.',
        learned: "Pick one light direction. Light colours face the light, dark colours face away. It makes flat shapes look solid.",
        quiz: { question: "Light comes from the top left. Where is the shadow side of a ball?", options: ["Top left", "Bottom right", "The middle"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<circle cx="8" cy="8" r="7" fill="#3b82f6"/>'),
        solution: svgWrap(
            "0 0 16 16",
            '<defs>\n<radialGradient id="ball" cx="0.35" cy="0.35" r="0.8"><stop offset="0" stop-color="#bfdbfe"/><stop offset="1" stop-color="#1e3a8a"/></radialGradient>\n</defs>\n<circle cx="8" cy="8" r="7" fill="url(#ball)"/>',
        ),
        check: (c) => {
            const a = c.at(5.5, 5.5), b = c.at(10.5, 10.5);
            return first(
                a.a > 0.9 && b.a > 0.9 ? null : "Keep the ball shape.",
                bright(a) - bright(b) >= 50 ? null : `The top left is only ${Math.round(bright(a) - bright(b))} brighter than the bottom right. It needs 50.`,
                isBlue({ ...b, a: 1 }) || isBlue({ ...a, a: 1 }) ? null : "Keep the ball blue.",
                needEmpty(c, 0.5, 0.5, "Keep the ball round"),
            );
        },
    },
    {
        id: "coin",
        world: 5,
        icon: "🪙",
        title: "Asset: the coin",
        editor: "code",
        asset: "coin",
        story: "First real asset! A coin for your game: 16 by 16 units. A good game coin has a bright fill, a dark outline so it stands out on any background, and a mark inside.",
        goal: "Draw the coin in a 16×16 viewBox: a golden circle with radius 6 or more, centred near 8,8, with a darker outline (stroke, at least 1 wide), and at least one more shape inside (a shine or a slot). Everything stays inside the picture.",
        hint: 'A circle r="6.5" with stroke width 1 reaches 7 from the centre, and fits. Add a small rect or circle as a mark.',
        learned: "A game asset has a fixed size, a clear outline and stays inside its box. The coin is saved in your library for the game.",
        quiz: { question: "Why give a coin a dark outline?", options: ["It stands out on any background", "It makes the file smaller", "SVG needs one"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<circle cx="8" cy="8" r="4" fill="#facc15"/>'),
        solution: svgWrap(
            "0 0 16 16",
            '<circle cx="8" cy="8" r="6.5" fill="#facc15" stroke="#a16207" stroke-width="1"/>\n<rect x="7" y="4.5" width="2" height="7" rx="1" fill="#ca8a04"/>',
        ),
        check: (c) => {
            const circles = c.itemsOf("circle").sort((a, b) => c.fillArea(b) - c.fillArea(a));
            const big = circles[0];
            if (!big) return "Use a <circle> for the coin.";
            const b = c.fillBox(big)!;
            const r = (b[2] - b[0]) / 2, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
            const fill = c.fillColor(big), stroke = c.strokeColor(big);
            return first(
                viewBoxIs(c, 16, 16),
                r >= 6 ? null : `The coin radius is ${r.toFixed(1)}. It must be 6 or more.`,
                Math.abs(cx - 8) <= 1 && Math.abs(cy - 8) <= 1 ? null : `The coin is centred at ${cx.toFixed(1)}, ${cy.toFixed(1)}. Move it near 8, 8.`,
                fill && isYellow({ ...fill, a: 1 }) ? null : "Fill the coin with gold (yellow).",
                stroke && fill && bright(fill) - bright(stroke) >= 60 && big.style.sw >= 1 ? null : "Give the coin a darker outline: a stroke at least 1 wide.",
                c.items.length >= 2 ? null : "Add a mark inside the coin: a shine, a slot or a letter shape.",
                insideViewBox(c),
            );
        },
    },

    // ------------------------------------------------------------ world 6: pixel art and crisp edges
    {
        id: "pixel-art",
        world: 6,
        icon: "👾",
        title: "Pixel art with rects",
        editor: "code",
        story: "Pixel art has hard, square edges. In SVG: make the viewBox as small as the sprite (8 by 8 means 8 pixels), draw each pixel or block as a <rect> with whole numbers, and add shape-rendering=\"crispEdges\" so the browser does not blur the edges.",
        goal: "Draw a smiley in an 8×8 viewBox from at least 8 rects. All x, y, width and height must be whole numbers. Add shape-rendering=\"crispEdges\" on the <svg>. Use at least 2 colours.",
        hint: 'face: <rect x="1" y="1" width="6" height="6" fill="#facc15"/>. Eyes: 1×1 rects. Mouth: three small rects. Top and bottom rows: <rect x="2" y="0" width="4" height="1"/>.',
        learned: "Pixel art: small viewBox, whole-number rects and crispEdges. Then the sprite scales up with sharp pixels.",
        quiz: { question: "What does shape-rendering=\"crispEdges\" do?", options: ["Turns off smoothing, so edges are sharp", "Makes shapes bigger", "Adds a border"], answer: 0 },
        starter: svgWrap("0 0 8 8", '<rect x="1.5" y="1.5" width="5" height="5" fill="#facc15"/>'),
        solution: svgWrap(
            "0 0 8 8",
            '<g shape-rendering="crispEdges">\n<rect x="2" y="0" width="4" height="1" fill="#facc15"/>\n<rect x="1" y="1" width="6" height="6" fill="#facc15"/>\n<rect x="2" y="7" width="4" height="1" fill="#facc15"/>\n<rect x="2" y="2" width="1" height="1" fill="#1e293b"/>\n<rect x="5" y="2" width="1" height="1" fill="#1e293b"/>\n<rect x="2" y="5" width="1" height="1" fill="#1e293b"/>\n<rect x="3" y="6" width="2" height="1" fill="#1e293b"/>\n<rect x="5" y="5" width="1" height="1" fill="#1e293b"/>\n</g>',
        ),
        check: (c) => {
            const rects = c.itemsOf("rect");
            const whole = (v: string | undefined) => v === undefined || Number.isInteger(Number(v));
            const bad = rects.find((r) => !["x", "y", "width", "height"].every((k) => whole(r.el.attrs[k])));
            return first(
                viewBoxIs(c, 8, 8),
                rects.length >= 8 ? null : `You have ${rects.length} rects. Use at least 8.`,
                bad ? "Every rect needs whole numbers (no decimals) for x, y, width and height." : null,
                c.items.every((i) => i.style.crisp) ? null : 'Add shape-rendering="crispEdges" to the <svg> (or a <g>).',
                c.colors().length >= 2 ? null : "Use at least 2 colours.",
                insideViewBox(c),
            );
        },
    },
    {
        id: "half-pixel",
        world: 6,
        icon: "🔬",
        title: "The half-pixel trap",
        editor: "code",
        story: "A line 1 unit wide drawn at x=4 covers x from 3.5 to 4.5. That is half of pixel 3 and half of pixel 4, so you get two blurry grey columns. Move the line to x=4.5 and it fills exactly pixel 4. Zoom to 4× in the preview to see it.",
        goal: "Make the red vertical line one sharp pixel wide: exactly one fully red column, no blur next to it.",
        hint: 'Move the line to x1="4.5" x2="4.5". Or add shape-rendering="crispEdges".',
        learned: "Odd-width strokes must sit on x.5 to be sharp. Whole-number centres blur across two pixels. Or use crispEdges.",
        quiz: { question: "A 1 unit wide vertical line at x=4 looks blurry. Why?", options: ["It covers half of two pixel columns", "Red is a blurry colour", "SVG cannot draw lines"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<line x1="4" y1="2" x2="4" y2="14" stroke="#e11d48" stroke-width="1"/>'),
        solution: svgWrap("0 0 16 16", '<line x1="4.5" y1="2" x2="4.5" y2="14" stroke="#e11d48" stroke-width="1"/>'),
        check: (c) => {
            const r = c.raster(1);
            const cols: number[] = [];
            for (let x = 0; x < r.w; x++) {
                const a = pixel(r, x, 8).a;
                if (a > 0.01) cols.push(a);
            }
            return first(
                viewBoxIs(c, 16, 16),
                cols.length === 1 && cols[0] > 0.99 ? null : cols.length > 1 ? `The line is blurred across ${cols.length} pixel columns. Move it so it covers exactly one.` : "Keep the red line in the picture, one pixel wide.",
            );
        },
    },
    {
        id: "enemy",
        world: 6,
        icon: "👾",
        title: "Asset: the enemy",
        editor: "code",
        asset: "enemy",
        story: "Your game needs something to dodge! Draw a friendly-looking enemy 20 wide and 16 tall. Give it a body, two eyes side by side, and an outline. It should read clearly even when tiny.",
        goal: "In a 20×16 viewBox: a body shape bigger than 80 square units (not white), two light eyes (circles or ellipses) on the same height, an outline or dark details, 3 to 8 colours in total, and everything inside the picture.",
        hint: 'Body: <path d="M2 14 Q1 3 10 2 Q19 3 18 14 Z" fill="#a855f7" stroke="#581c87" stroke-width="1.5"/>. Eyes: two white circles at cx=7 and cx=13, cy=8, plus dark pupils.',
        learned: "Two eyes on one line make a face. A strong outline and a few colours keep small sprites readable.",
        quiz: { question: "What makes a small sprite readable?", options: ["A clear outline and few colours", "Hundreds of tiny details", "Thin grey lines"], answer: 0 },
        starter: svgWrap("0 0 20 16", '<ellipse cx="10" cy="9" rx="8" ry="6" fill="#a855f7"/>'),
        solution: svgWrap(
            "0 0 20 16",
            '<path d="M2 14 Q1 3 10 2 Q19 3 18 14 Z" fill="#a855f7" stroke="#581c87" stroke-width="1.5" stroke-linejoin="round"/>\n<circle cx="7" cy="8" r="2.5" fill="#ffffff"/>\n<circle cx="13" cy="8" r="2.5" fill="#ffffff"/>\n<circle cx="7.5" cy="8.5" r="1.2" fill="#1e293b"/>\n<circle cx="12.5" cy="8.5" r="1.2" fill="#1e293b"/>',
        ),
        check: (c) => {
            const eyes = c.items.filter((i) => (i.tag === "circle" || i.tag === "ellipse") && c.fillColor(i) && bright(c.fillColor(i)!) > 200);
            const body = c.items.filter((i) => c.fillArea(i) >= 80 && c.fillColor(i) && bright(c.fillColor(i)!) <= 200);
            let pair = false;
            for (let i = 0; i < eyes.length; i++) for (let j = i + 1; j < eyes.length; j++) {
                const a = c.fillBox(eyes[i])!, b = c.fillBox(eyes[j])!;
                const ay = (a[1] + a[3]) / 2, by = (b[1] + b[3]) / 2, ax = (a[0] + a[2]) / 2, bx = (b[0] + b[2]) / 2;
                if (Math.abs(ay - by) <= 1 && Math.abs(ax - bx) >= 3) pair = true;
            }
            const n = c.colors().length;
            const dark = c.items.some((i) => (c.strokeColor(i) && bright(c.strokeColor(i)!) < 100) || (c.fillColor(i) && bright(c.fillColor(i)!) < 80));
            return first(
                viewBoxIs(c, 20, 16),
                body.length ? null : "Draw a coloured body bigger than 80 square units (not white).",
                pair ? null : "Draw two light eyes (circles or ellipses) side by side, at the same height.",
                dark ? null : "Add an outline or dark details (pupils).",
                n >= 3 && n <= 8 ? null : `You use ${n} colours. Use 3 to 8.`,
                c.coverage() >= 0.3 ? null : "The enemy is too small in its box. Fill more of the 20×16 space.",
                insideViewBox(c),
            );
        },
    },

    // ------------------------------------------------------------ world 7: tiles and backgrounds
    {
        id: "platform-tile",
        world: 7,
        icon: "🟩",
        title: "Asset: the platform tile",
        editor: "code",
        asset: "platform",
        story: "Tiles are small squares that repeat to build a level. A tile joins seamlessly only if its left edge matches its right edge: the last column of pixels must look like the first. Stripes that run all the way across are safe. Details near the edge are not.",
        goal: "Draw a 16×16 platform tile: grass on top, dirt below. The left edge and the right edge must match, and the picture must be fully covered. Use at least 3 colours.",
        hint: 'Fill the whole tile with dirt. Then a grass <rect width="16" height="4"/>. Put pebbles in the middle, away from the left and right edges.',
        learned: "Seamless tiles: keep details away from the edges, or make the left and right edges identical.",
        quiz: { question: "What must be true so a tile repeats sideways without a visible seam?", options: ["Its left and right edges match", "It is exactly red", "It has a border all around"], answer: 0 },
        starter: svgWrap(
            "0 0 16 16",
            '<rect width="16" height="16" fill="#92400e"/>\n<rect width="16" height="4" fill="#22c55e"/>\n<rect x="0" y="8" width="5" height="3" fill="#78350f"/>',
        ),
        solution: svgWrap(
            "0 0 16 16",
            '<rect width="16" height="16" fill="#92400e"/>\n<rect width="16" height="4" fill="#22c55e"/>\n<rect y="4" width="16" height="1" fill="#15803d"/>\n<rect x="3" y="8" width="3" height="2" fill="#78350f"/>\n<rect x="10" y="11" width="3" height="2" fill="#78350f"/>',
        ),
        check: (c) => {
            const r = c.raster(1);
            const miss = edgeMismatch(r, "x");
            return first(
                viewBoxIs(c, 16, 16),
                c.coverage() >= 0.98 ? null : "The tile has gaps. Cover the whole 16×16.",
                miss <= 0.1 ? null : "The left edge and the right edge do not match, so the tile would show a seam. Move details away from the edges, or make them reach both sides.",
                c.colors().length >= 3 ? null : "Use at least 3 colours.",
                isGreen(pixel(r, 8, 1)) ? null : "The top of the tile should be green (grass).",
                (() => {
                    const d = pixel(r, 8, 14);
                    return d.r > d.g && d.r > d.b ? null : "The bottom should be brown (dirt).";
                })(),
            );
        },
    },
    {
        id: "ground-tile",
        world: 7,
        icon: "🪨",
        title: "Asset: the ground tile",
        editor: "code",
        asset: "ground",
        story: "Ground fills the space under the platforms. It repeats left, right, up and down, so ALL four edges must match: left with right, and top with bottom.",
        goal: "Draw a 16×16 stone tile that repeats in every direction. Left and right edges match, top and bottom edges match. Use at least 3 colours, and no single colour may cover more than 90% of the tile.",
        hint: 'Fill the tile with one stone colour, then put a few lighter and darker blocks in the middle, away from every edge.',
        learned: "A tile that repeats both ways needs matching edges on all four sides. Keep details inside.",
        quiz: { question: "A ground tile repeats up and down too. Which edges must match?", options: ["Top and bottom as well as left and right", "Only the corners", "None"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<rect width="16" height="16" fill="#6b7280"/>\n<rect width="16" height="3" fill="#9ca3af"/>'),
        solution: svgWrap(
            "0 0 16 16",
            '<rect width="16" height="16" fill="#6b7280"/>\n<rect x="2" y="2" width="6" height="4" fill="#4b5563"/>\n<rect x="9" y="9" width="5" height="4" fill="#9ca3af"/>\n<rect x="3" y="11" width="4" height="2" fill="#4b5563"/>',
        ),
        check: (c) => {
            const r = c.raster(1);
            const counts = new Map<string, number>();
            for (let i = 0; i < r.w * r.h; i++) {
                const k = [0, 1, 2, 3].map((j) => Math.round(r.data[i * 4 + j] * 8)).join(",");
                counts.set(k, (counts.get(k) ?? 0) + 1);
            }
            const top = Math.max(...counts.values()) / (r.w * r.h);
            return first(
                viewBoxIs(c, 16, 16),
                c.coverage() >= 0.98 ? null : "The tile has gaps. Cover the whole 16×16.",
                edgeMismatch(r, "x") <= 0.1 ? null : "The left and right edges do not match.",
                edgeMismatch(r, "y") <= 0.1 ? null : "The top and bottom edges do not match.",
                c.colors().length >= 3 ? null : "Use at least 3 colours.",
                top <= 0.9 ? null : "The tile is almost one flat colour. Add some blocks inside.",
            );
        },
    },
    {
        id: "sky",
        world: 7,
        icon: "☁",
        title: "Asset: the sky",
        editor: "code",
        asset: "sky",
        story: "The background sits behind everything. Make it big: 480 by 320 units. A gradient from deep blue at the top to pale blue near the ground looks like a real sky. Add some fluffy clouds.",
        goal: "In a 480×320 viewBox: a gradient sky (darker at the top, lighter at the bottom) filling the picture, and at least 2 white cloud shapes at least 30 wide, in the upper part.",
        hint: 'A <rect width="480" height="320"> with a vertical linearGradient. Clouds: a few overlapping white <ellipse> shapes with opacity 0.9.',
        learned: "A background is a big gradient plus a few soft shapes. Keep it calm so the game stays in front.",
        quiz: { question: "Why keep a background calm and simple?", options: ["So the player can see the game objects", "Because SVG is slow", "Backgrounds cannot have colour"], answer: 0 },
        starter: svgWrap("0 0 480 320", '<rect width="480" height="320" fill="#38bdf8"/>'),
        solution: svgWrap(
            "0 0 480 320",
            '<defs>\n<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#e0f2fe"/></linearGradient>\n</defs>\n<rect width="480" height="320" fill="url(#sky)"/>\n<g fill="#ffffff" opacity="0.92">\n<ellipse cx="90" cy="60" rx="38" ry="13"/><ellipse cx="115" cy="50" rx="24" ry="11"/>\n<ellipse cx="340" cy="95" rx="44" ry="14"/><ellipse cx="368" cy="84" rx="26" ry="11"/>\n</g>',
        ),
        check: (c) => {
            const clouds = c.items.filter((i) => {
                const col = c.fillColor(i);
                const b = c.fillBox(i);
                return col && b && bright(col) > 225 && b[2] - b[0] >= 30 && (b[1] + b[3]) / 2 < c.h * 0.7;
            });
            return first(
                viewBoxIs(c, 480, 320),
                c.all("linearGradient").length ? null : "Use a <linearGradient> for the sky.",
                c.coverage() >= 0.98 ? null : "The sky must fill the whole picture.",
                bright(c.at(240, 2)) < bright(c.at(240, 318)) - 30 ? null : "The sky should be darker at the top and lighter at the bottom.",
                clouds.length >= 2 ? null : `You have ${clouds.length} cloud shapes. Draw at least 2 white shapes, 30 wide or more, in the upper part.`,
            );
        },
    },
    {
        id: "parallax",
        world: 7,
        icon: "🏔",
        title: "Parallax layers",
        editor: "code",
        story: "Games make depth with layers that move at different speeds: far hills move slowly, near hills move fast. To draw them, make one <g> per layer. Far layers are lighter and bluer. Near layers are darker and stronger.",
        goal: "Give the picture three groups with ids far, mid and near, in this order (back to front). Each needs at least one shape. Colours get darker toward the front: far brightest, near darkest, each step at least 15 darker.",
        hint: 'The far group is done. Add <g id="mid" fill="#4d7c5c"> and <g id="near" fill="#1f4d3a"> with their own hills (ellipses or paths).',
        learned: "Layers (far, mid, near) give depth. Distant things are lighter, near things darker. The game can scroll each layer at its own speed.",
        quiz: { question: "In a parallax background, which layer scrolls fastest?", options: ["The farthest", "The nearest", "All the same"], answer: 1 },
        starter: svgWrap("0 0 480 320", '<g id="far" fill="#a7c4b5">\n<ellipse cx="120" cy="300" rx="180" ry="110"/><ellipse cx="400" cy="310" rx="200" ry="130"/>\n</g>'),
        solution: svgWrap(
            "0 0 480 320",
            '<g id="far" fill="#a7c4b5">\n<ellipse cx="120" cy="300" rx="180" ry="110"/><ellipse cx="400" cy="310" rx="200" ry="130"/>\n</g>\n<g id="mid" fill="#4d7c5c">\n<ellipse cx="250" cy="330" rx="220" ry="90"/>\n</g>\n<g id="near" fill="#1f4d3a">\n<ellipse cx="60" cy="350" rx="150" ry="70"/><ellipse cx="440" cy="350" rx="140" ry="60"/>\n</g>',
        ),
        check: (c) => {
            const ids = c.root.children.filter((g) => g.tag === "g").map((g) => g.attrs.id);
            const order = ["far", "mid", "near"].map((id) => ids.indexOf(id));
            if (order.some((i) => i < 0)) return 'You need three groups with the ids "far", "mid" and "near".';
            if (!(order[0] < order[1] && order[1] < order[2])) return "Write the groups in this order: far, then mid, then near.";
            const colour = (id: string) => {
                const g = c.root.children.find((x) => x.attrs.id === id)!;
                const its = c.items.filter((i) => {
                    let found = false;
                    const walkHas = (e: typeof g): void => {
                        if (e === i.el) found = true;
                        e.children.forEach(walkHas);
                    };
                    walkHas(g);
                    return found;
                });
                return its.length ? c.fillColor(its[0]) : null;
            };
            const cols = ["far", "mid", "near"].map(colour);
            if (cols.some((x) => !x)) return "Each layer needs at least one shape with a fill colour.";
            const b = cols.map((x) => bright(x!));
            return first(
                b[0] - b[1] >= 15 ? null : "The mid layer should be at least 15 darker than the far layer.",
                b[1] - b[2] >= 15 ? null : "The near layer should be at least 15 darker than the mid layer.",
            );
        },
    },
];

export { NS };
