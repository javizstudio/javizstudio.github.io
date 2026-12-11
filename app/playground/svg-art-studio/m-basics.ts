// Worlds 1 to 4: the canvas, paint, paths, groups and reuse.

import { parsePath } from "./geometry";
import { bright, first, insideViewBox, isBlue, isGreen, isRed, isYellow, needEmpty, needPoint, viewBoxIs } from "./mhelp";
import { paintedArea } from "./raster";
import { svgWrap, type SvgMission } from "./types";

const NS = 'xmlns="http://www.w3.org/2000/svg"';

export const basics: SvgMission[] = [
    // ------------------------------------------------------------ world 0: the canvas
    {
        id: "viewbox",
        world: 0,
        icon: "🖼",
        title: "The viewBox",
        editor: "code",
        story: "An SVG is a picture made of numbers, not pixels. The viewBox is its graph paper: viewBox=\"0 0 16 16\" means x runs from 0 to 16 and y runs from 0 to 16. The top left corner is 0,0. Y grows downward.",
        goal: "Make the viewBox 16 by 16, and cover all of it with a red rectangle (width 16, height 16).",
        hint: 'Write viewBox="0 0 16 16" in the <svg> tag. Then <rect width="16" height="16" fill="red"/>.',
        learned: "viewBox=\"x y width height\" sets the graph paper. The picture then scales to any size. The y axis points down.",
        quiz: { question: "In an SVG, which way does the y axis grow?", options: ["Down, from the top", "Up, from the bottom", "To the right"], answer: 0 },
        starter: `<svg ${NS} viewBox="0 0 100 100">\n  <!-- change the viewBox, then add a red rect that covers it -->\n</svg>`,
        solution: svgWrap("0 0 16 16", '<rect width="16" height="16" fill="red"/>'),
        check: (c) =>
            first(
                viewBoxIs(c, 16, 16),
                needPoint(c, 1, 1, "The top left is not red", isRed),
                needPoint(c, 15, 15, "The bottom right is not red", isRed),
                needPoint(c, 8, 8, "The middle is not red", isRed),
            ),
    },
    {
        id: "rect-coords",
        world: 0,
        icon: "🚪",
        title: "Rectangles and coordinates",
        editor: "code",
        story: "A <rect> needs x and y (its top left corner), width and height. Let's draw a door for a tiny house.",
        goal: "Draw a blue door: top left corner at x=5, y=3, width 6, height 10. (It covers x from 5 to 11, and y from 3 to 13.)",
        hint: '<rect x="5" y="3" width="6" height="10" fill="blue"/>',
        learned: "x and y are the top left corner of a rect. width and height go right and down from there.",
        quiz: { question: "A rect has x=5 and width=6. Where is its right edge?", options: ["x = 6", "x = 11", "x = 30"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<rect x="0" y="0" width="4" height="4" fill="blue"/>'),
        solution: svgWrap("0 0 16 16", '<rect x="5" y="3" width="6" height="10" fill="blue"/>'),
        check: (c) =>
            first(
                viewBoxIs(c, 16, 16),
                needPoint(c, 5.5, 3.5, "The top left corner of the door is missing or not blue", isBlue),
                needPoint(c, 10.5, 12.5, "The bottom right corner of the door is missing or not blue", isBlue),
                needEmpty(c, 4.5, 8, "The door starts too far left"),
                needEmpty(c, 11.5, 8, "The door is too wide"),
                needEmpty(c, 8, 2.5, "The door starts too high"),
                needEmpty(c, 8, 13.5, "The door is too tall"),
            ),
    },
    {
        id: "circles",
        world: 0,
        icon: "⛄",
        title: "Circles and ellipses",
        editor: "code",
        story: "<circle> takes cx, cy (the centre) and r (the radius). <ellipse> takes cx, cy, rx and ry. Let's build a snowman.",
        goal: "Draw a white circle head (centre 8,4, radius 3) and a white ellipse body (centre 8,11, rx 5, ry 4).",
        hint: '<circle cx="8" cy="4" r="3" fill="white"/> and <ellipse cx="8" cy="11" rx="5" ry="4" fill="white"/>',
        learned: "A circle needs its centre and radius. An ellipse has two radii: rx across and ry up and down.",
        quiz: { question: "What does r mean in a <circle>?", options: ["The radius: centre to edge", "The diameter", "The red colour"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<circle cx="8" cy="8" r="2" fill="white"/>'),
        solution: svgWrap("0 0 16 16", '<circle cx="8" cy="4" r="3" fill="white"/>\n<ellipse cx="8" cy="11" rx="5" ry="4" fill="white"/>'),
        check: (c) =>
            first(
                c.itemsOf("circle").length ? null : "Use a <circle> for the head.",
                c.itemsOf("ellipse").length ? null : "Use an <ellipse> for the body.",
                needPoint(c, 8, 4, "The head is missing"),
                needPoint(c, 5.5, 4, "The head is too small (radius 3)"),
                needEmpty(c, 4.5, 4, "The head is too big"),
                needEmpty(c, 8, 0.5, "The head is too high"),
                needPoint(c, 3.5, 11, "The body is too narrow (rx 5)"),
                needEmpty(c, 2.5, 11, "The body is too wide"),
                needPoint(c, 8, 14.5, "The body is too short (ry 4)"),
                needPoint(c, 8, 4, "The head is missing", (p) => bright(p) > 215),
            ),
    },
    {
        id: "lines",
        world: 0,
        icon: "⛰",
        title: "Polygons and polylines",
        editor: "code",
        story: "<polygon points=\"x,y x,y x,y\"> joins the points and closes the shape. <polyline> joins them but stays open. Time for a mountain and a river.",
        goal: "Draw a grey polygon mountain with points 0,16 8,2 16,16. Then draw a blue zigzag river with a polyline through 0,13 4,11 8,13 12,11 16,13, with fill=\"none\".",
        hint: 'A polyline is filled with black unless you write fill="none". Give it stroke="blue".',
        learned: "polygon closes itself, polyline does not. Use fill=\"none\" so an open line is not filled in.",
        quiz: { question: "What is the difference between polygon and polyline?", options: ["A polygon is closed, a polyline is open", "A polyline is always straight", "There is no difference"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<polygon points="0,16 8,12 16,16" fill="gray"/>'),
        solution: svgWrap("0 0 16 16", '<polygon points="0,16 8,2 16,16" fill="gray"/>\n<polyline points="0,13 4,11 8,13 12,11 16,13" fill="none" stroke="blue" stroke-width="1"/>'),
        check: (c) => {
            const pl = c.itemsOf("polyline")[0];
            return first(
                c.itemsOf("polygon").length ? null : "Use a <polygon> for the mountain.",
                pl ? null : "Use a <polyline> for the river.",
                pl && pl.style.fill !== "none" ? 'The river is filled in. Add fill="none" to the polyline.' : null,
                pl && !(c.strokeColor(pl) && isBlue({ ...c.strokeColor(pl)!, a: 1 })) ? "Give the river a blue stroke." : null,
                needPoint(c, 8, 5, "The mountain peak is missing"),
                needEmpty(c, 2, 5, "The mountain is too wide at the top"),
                needEmpty(c, 14, 5, "The mountain is too wide at the top"),
                needPoint(c, 2, 15.5, "The mountain base is missing"),
            );
        },
    },

    // ------------------------------------------------------------ world 1: paint
    {
        id: "fill-stroke",
        world: 1,
        icon: "🎨",
        title: "Fill and stroke",
        editor: "code",
        story: "fill paints the inside of a shape. stroke paints its outline, and stroke-width says how thick. The outline is centred on the edge: half goes inside, half goes outside.",
        goal: "Make the circle yellow (fill) with a dark brown stroke 2 wide.",
        hint: 'fill="#facc15" stroke="#78350f" stroke-width="2"',
        learned: "fill is the inside, stroke is the outline. A stroke sits half inside and half outside the edge.",
        quiz: { question: "A circle has r=6 and stroke-width=2. How far out does the paint reach from the centre?", options: ["6", "7", "8"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<circle cx="8" cy="8" r="6"/>'),
        solution: svgWrap("0 0 16 16", '<circle cx="8" cy="8" r="6" fill="#facc15" stroke="#78350f" stroke-width="2"/>'),
        check: (c) => {
            const it = c.itemsOf("circle")[0];
            if (!it) return "Keep the <circle>.";
            return first(
                needPoint(c, 8, 8, "The middle of the circle is not yellow", isYellow),
                it.style.sw < 1.5 ? "The stroke is too thin. Use stroke-width 2." : null,
                needPoint(c, 8, 2.5, "The outline is missing or not dark", (p) => p.a > 0.8 && bright(p) < 110),
                insideViewBox(c),
            );
        },
    },
    {
        id: "caps-joins",
        world: 1,
        icon: "✏",
        title: "Line ends and corners",
        editor: "code",
        story: "A thick line has ends and corners. stroke-linecap decides the ends: butt (flat, the default), round or square. stroke-linejoin decides the corners: miter (sharp), round or bevel (cut).",
        goal: "Make the line at the bottom have round ends. Make the corner of the roof polyline round.",
        hint: 'Add stroke-linecap="round" to the <line> and stroke-linejoin="round" to the <polyline>.',
        learned: "stroke-linecap shapes the ends of lines. stroke-linejoin shapes the corners. Round looks friendly.",
        quiz: { question: "Which linecap makes a thick line end in a half circle?", options: ["butt", "round", "square"], answer: 1 },
        starter: svgWrap(
            "0 0 16 16",
            '<line x1="3" y1="12" x2="13" y2="12" stroke="#7c3aed" stroke-width="4"/>\n<polyline points="3,7 8,2 13,7" fill="none" stroke="#7c3aed" stroke-width="2"/>',
        ),
        solution: svgWrap(
            "0 0 16 16",
            '<line x1="3" y1="12" x2="13" y2="12" stroke="#7c3aed" stroke-width="4" stroke-linecap="round"/>\n<polyline points="3,7 8,2 13,7" fill="none" stroke="#7c3aed" stroke-width="2" stroke-linejoin="round"/>',
        ),
        check: (c) => {
            const ln = c.itemsOf("line")[0], pl = c.itemsOf("polyline")[0];
            if (!ln || !pl) return "Keep the <line> and the <polyline>.";
            return first(
                ln.style.cap !== "round" ? "The line still has flat ends. Add stroke-linecap=\"round\"." : null,
                needPoint(c, 2.2, 12, "The round end should reach out to x=1"),
                needEmpty(c, 1.3, 10.3, "The end is square, not round"),
                pl.style.join !== "round" ? "The roof corner is still sharp. Add stroke-linejoin=\"round\" to the polyline." : null,
            );
        },
    },
    {
        id: "layers",
        world: 1,
        icon: "🥞",
        title: "Layers and opacity",
        editor: "code",
        story: "SVG paints in the order you write: the last shape is on top, like stickers. opacity (0 to 1) makes a shape see-through, so the colours below mix with it.",
        goal: "Draw the blue square first (behind). Then draw the red square on top of it, half see-through (opacity 0.5). Where they overlap, the colour should look purple.",
        hint: 'Put the blue <rect> before the red <rect>. Add opacity="0.5" to the red one.',
        learned: "Later shapes are painted on top. opacity lets what is below show through.",
        quiz: { question: "Two shapes overlap. Which one is on top?", options: ["The one written first", "The one written last", "The bigger one"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<rect x="6" y="6" width="8" height="8" fill="#ef4444"/>\n<rect x="2" y="2" width="8" height="8" fill="#3b82f6"/>'),
        solution: svgWrap("0 0 16 16", '<rect x="2" y="2" width="8" height="8" fill="#3b82f6"/>\n<rect x="6" y="6" width="8" height="8" fill="#ef4444" opacity="0.5"/>'),
        check: (c) => {
            const o = c.at(8, 8);
            return first(
                needPoint(c, 4, 4, "The blue square is missing", isBlue),
                c.at(12, 12).a > 0.4 && c.at(12, 12).a < 0.6 ? null : "The red square should be half see-through (opacity 0.5).",
                o.a > 0.9 && o.r > 100 && o.b > 100 && o.g < 125 ? null : "Where the squares overlap it should look purple. Draw the red square after the blue one.",
            );
        },
    },

    // ------------------------------------------------------------ world 2: paths
    {
        id: "path-lines",
        world: 2,
        icon: "🏠",
        title: "Path: move and line",
        editor: "path",
        story: "<path d=\"...\"> can draw anything. The d attribute is a list of commands. M x y moves the pen. L x y draws a straight line. Z closes the shape. You can drag the dots below to move the points.",
        goal: "Draw a red roof (a triangle): the peak at the top middle (about 8,2), the base along y=14 from x=2 to x=14. Use M, L and Z.",
        hint: 'd="M2 14 L8 2 L14 14 Z" with fill="red"',
        learned: "M moves, L draws a line, Z closes the path. Capital letters use exact positions.",
        quiz: { question: "What does Z do at the end of a path?", options: ["Zooms in", "Closes the shape back to the start", "Erases the path"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<path d="M2 14 L14 14 Z" fill="red"/>'),
        solution: svgWrap("0 0 16 16", '<path d="M2 14 L8 2 L14 14 Z" fill="red"/>'),
        check: (c) => {
            const it = c.itemsOf("path")[0];
            if (!it) return "Use a <path>.";
            const letters = parsePath(it.el.attrs.d ?? "").letters;
            return first(
                letters.includes("L") && letters.includes("Z") ? null : "Use M, L and Z in the path.",
                needPoint(c, 8, 3, "The peak is missing", isRed),
                needPoint(c, 3, 13, "The left corner of the base is missing", isRed),
                needPoint(c, 13, 13, "The right corner of the base is missing", isRed),
                needEmpty(c, 2, 4, "The roof is too wide at the top"),
                needEmpty(c, 14, 4, "The roof is too wide at the top"),
            );
        },
    },
    {
        id: "path-hv",
        world: 2,
        icon: "🧱",
        title: "Path: H and V",
        editor: "code",
        story: "For straight horizontal and vertical lines there are shortcuts. H x draws a horizontal line to x. V y draws a vertical line to y. They need only one number.",
        goal: "Draw an orange L-shaped block using only M, H, V and Z (no L): a tall bar and a foot. Its area must be between 40 and 110.",
        hint: 'd="M2 2 H6 V10 H14 V14 H2 Z" draws an L shape.',
        learned: "H and V are shortcuts for horizontal and vertical lines. Fewer numbers, fewer mistakes.",
        quiz: { question: "What does V 10 do?", options: ["Draws a line down or up to y=10", "Draws a line right to x=10", "Draws 10 lines"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<path d="M2 2 L14 2 L14 14 L2 14 Z" fill="orange"/>'),
        solution: svgWrap("0 0 16 16", '<path d="M2 2 H6 V10 H14 V14 H2 Z" fill="orange"/>'),
        check: (c) => {
            const it = c.itemsOf("path")[0];
            if (!it) return "Use a <path>.";
            const p = parsePath(it.el.attrs.d ?? "");
            const area = c.fillArea(it);
            const b = c.fillBox(it)!;
            const boxArea = (b[2] - b[0]) * (b[3] - b[1]);
            return first(
                p.error ?? null,
                p.letters.includes("H") && p.letters.includes("V") ? null : "Use H and V in the path.",
                p.letters.includes("L") ? "Do not use L this time. Use only H and V." : null,
                p.letters.includes("Z") ? null : "Close the path with Z.",
                area < 40 || area > 110 ? `The area is ${Math.round(area)}. It should be between 40 and 110.` : null,
                area > boxArea * 0.8 ? "That is a plain rectangle. Make an L shape with a corner cut out." : null,
            );
        },
    },
    {
        id: "path-q",
        world: 2,
        icon: "⛰",
        title: "Path: a quadratic curve",
        editor: "path",
        story: "Q cx cy x y draws a curve to x,y. The control point cx,cy pulls the curve towards it, but the curve never touches it. Drag the control point (the big dot) and watch.",
        goal: "Make a green hill: start M0 16, curve to 16,16 with Q, then Z. The top of the hill must reach up to y=5, and the whole hill must stay inside the picture.",
        hint: 'The top of a Q curve is halfway between the end points and the control point. Try d="M0 16 Q8 -6 16 16 Z".',
        learned: "A curve bends toward its control point but does not reach it. For Q, the middle of the curve is halfway to the control point.",
        quiz: { question: "A Q curve goes from y=16 to y=16 with the control point at y=0. How high does the curve get?", options: ["y = 0", "y = 8", "y = 16"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<path d="M0 16 Q8 8 16 16 Z" fill="#16a34a"/>'),
        solution: svgWrap("0 0 16 16", '<path d="M0 16 Q8 -6 16 16 Z" fill="#16a34a"/>'),
        check: (c) => {
            const it = c.itemsOf("path")[0];
            if (!it) return "Use a <path>.";
            const letters = parsePath(it.el.attrs.d ?? "").letters;
            return first(
                letters.includes("Q") ? null : "Use a Q curve.",
                needPoint(c, 8, 5.5, "The hill is not high enough yet. Pull the control point up", isGreen),
                needEmpty(c, 8, 4.5, "The hill is too high"),
                insideViewBox(c),
            );
        },
    },
    {
        id: "path-c",
        world: 2,
        icon: "🌊",
        title: "Path: a cubic curve",
        editor: "path",
        story: "C x1 y1 x2 y2 x y has two control points, so it can make S shapes and waves. S continues a smooth curve for you.",
        goal: "Draw a blue wave from the left edge to the right edge: it must go up and down at least twice. Use C (or C then S). Keep fill=\"none\" and a stroke.",
        hint: 'd="M0 8 C4 0 8 0 8 8 S12 16 16 8"',
        learned: "C has two control points for S-shaped curves. S repeats the last control point for a smooth join.",
        quiz: { question: "How many control points does a C curve have?", options: ["1", "2", "3"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<path d="M0 8 L16 8" fill="none" stroke="#2563eb" stroke-width="2"/>'),
        solution: svgWrap("0 0 16 16", '<path d="M0 8 C4 0 8 0 8 8 S12 16 16 8" fill="none" stroke="#2563eb" stroke-width="2"/>'),
        check: (c) => {
            const it = c.itemsOf("path")[0];
            if (!it) return "Use a <path>.";
            const p = parsePath(it.el.attrs.d ?? "");
            const sub = it.subs[0];
            const b = c.box(it);
            let turns = 0, dir = 0;
            if (sub) for (let i = 1; i < sub.pts.length; i++) {
                const dy = sub.pts[i][1] - sub.pts[i - 1][1];
                if (Math.abs(dy) < 1e-6) continue;
                const d = dy > 0 ? 1 : -1;
                if (dir !== 0 && d !== dir) turns++;
                dir = d;
            }
            return first(
                p.letters.includes("C") ? null : "Use a C curve.",
                it.style.fill !== "none" ? 'Add fill="none" so the wave is a line, not a blob.' : null,
                b && b[0] <= 1 && b[2] >= 15 ? null : "The wave should run from the left edge to the right edge.",
                turns >= 2 ? null : "Make the wave go up and down at least twice.",
                b && b[3] - b[1] >= 5 ? null : "The wave is too flat. Move the control points further apart.",
                insideViewBox(c, 1),
            );
        },
    },
    {
        id: "path-a",
        world: 2,
        icon: "🌈",
        title: "Path: arcs",
        editor: "path",
        story: "A rx ry rotation large-arc sweep x y draws a piece of an ellipse. Set large-arc and sweep to 0 or 1 to choose which of the four possible arcs you get. sweep=1 turns clockwise on the screen.",
        goal: "Draw a half disc (a dome) with radius 6: start at 2,12, arc to 14,12 over the top, then close with Z. Fill it purple.",
        hint: 'd="M2 12 A6 6 0 0 1 14 12 Z"',
        learned: "A draws an elliptical arc. The two flags choose the long or short way round, and the direction.",
        quiz: { question: "What does the sweep flag change?", options: ["The direction the arc turns", "The colour", "The radius"], answer: 0 },
        starter: svgWrap("0 0 16 16", '<path d="M2 12 L14 12 Z" fill="#7c3aed"/>'),
        solution: svgWrap("0 0 16 16", '<path d="M2 12 A6 6 0 0 1 14 12 Z" fill="#7c3aed"/>'),
        check: (c) => {
            const it = c.itemsOf("path")[0];
            if (!it) return "Use a <path>.";
            const letters = parsePath(it.el.attrs.d ?? "").letters;
            const area = paintedArea(c.raster(1));
            return first(
                letters.includes("A") ? null : "Use an A command.",
                area >= 50 && area <= 62 ? null : `The area is ${Math.round(area)}. A half disc of radius 6 has an area of about 56.5. Check the radius and the flags.`,
                needPoint(c, 8, 7, "The dome should be above the line y=12"),
                needEmpty(c, 8, 13, "The dome is below the line. Flip the sweep flag"),
            );
        },
    },

    // ------------------------------------------------------------ world 3: groups, transforms, reuse
    {
        id: "groups",
        world: 3,
        icon: "📦",
        title: "Groups",
        editor: "code",
        story: "<g> is a box for shapes. Settings like fill are inherited: the shapes inside use the group's fill unless they set their own. Change one place, change all.",
        goal: "Move the fill from each rect onto a <g> that holds all three. The rects should have no fill of their own.",
        hint: '<g fill="#16a34a"> ... three rects ... </g>',
        learned: "<g> groups shapes. Children inherit fill, stroke and opacity from it, and transform moves them together.",
        quiz: { question: "A <g> has fill=\"green\". A rect inside has no fill. What colour is it?", options: ["Black", "Green", "Transparent"], answer: 1 },
        starter: svgWrap(
            "0 0 16 16",
            '<rect x="1" y="6" width="4" height="8" fill="#16a34a"/>\n<rect x="6" y="3" width="4" height="11" fill="#16a34a"/>\n<rect x="11" y="6" width="4" height="8" fill="#16a34a"/>',
        ),
        solution: svgWrap(
            "0 0 16 16",
            '<g fill="#16a34a">\n<rect x="1" y="6" width="4" height="8"/>\n<rect x="6" y="3" width="4" height="11"/>\n<rect x="11" y="6" width="4" height="8"/>\n</g>',
        ),
        check: (c) => {
            const g = c.all("g")[0];
            if (!g || g.attrs.fill === undefined) return 'Put fill="..." on a <g>.';
            const rects = g.children.filter((r) => r.tag === "rect");
            return first(
                rects.length >= 3 ? null : "Put all three rects inside the <g>.",
                rects.some((r) => r.attrs.fill !== undefined) ? "Remove fill from the rects. The group sets it." : null,
                needPoint(c, 3, 10, "The first bar is missing", isGreen),
                needPoint(c, 8, 8, "The second bar is missing", isGreen),
                needPoint(c, 13, 10, "The third bar is missing", isGreen),
            );
        },
    },
    {
        id: "rotate",
        world: 3,
        icon: "💎",
        title: "Transform: rotate",
        editor: "code",
        story: "transform=\"rotate(45)\" turns a shape around the origin, the point 0,0 at the top left of the picture. That usually throws it out of the picture! To turn around its own centre, add the centre: rotate(angle cx cy).",
        goal: "Turn the orange square 45 degrees around its own centre (8,8) so it becomes a diamond that stays in the middle.",
        hint: 'transform="rotate(45 8 8)"',
        learned: "rotate(angle) spins around 0,0. rotate(angle cx cy) spins around the point you choose.",
        quiz: { question: "Where does rotate(45) turn a shape, if you give no centre?", options: ["Around its own middle", "Around the point 0,0", "Around the bottom"], answer: 1 },
        starter: svgWrap("0 0 16 16", '<rect x="4" y="4" width="8" height="8" fill="orange"/>'),
        solution: svgWrap("0 0 16 16", '<rect x="4" y="4" width="8" height="8" fill="orange" transform="rotate(45 8 8)"/>'),
        check: (c) =>
            first(
                needPoint(c, 8, 3, "The top of the diamond is missing"),
                needPoint(c, 8, 13, "The bottom of the diamond is missing"),
                needPoint(c, 3, 8, "The left of the diamond is missing"),
                needEmpty(c, 4.5, 4.5, "The corner is still there. Turn the square 45 degrees"),
                needEmpty(c, 11.5, 11.5, "The corner is still there. Turn the square 45 degrees"),
            ),
    },
    {
        id: "scale-order",
        world: 3,
        icon: "🔍",
        title: "Transform: scale and order",
        editor: "code",
        story: "scale(2) doubles everything, including positions: a shape at x=4 moves to x=8. Transforms also run from right to left. translate(8 8) scale(2) first scales the shape, then moves it.",
        goal: "The purple square is 4×4 at the top left. Make it twice as big (8×8) and put its top left corner at 8,8, in the bottom right quarter. Change only the transform.",
        hint: 'transform="translate(8 8) scale(2)". The other order, scale(2) translate(8 8), pushes it out of the picture!',
        learned: "scale also scales positions. Transforms apply right to left, so the order matters.",
        quiz: { question: "A rect at x=4 gets transform=\"scale(2)\". Where does its left edge end up?", options: ["x = 2", "x = 4", "x = 8"], answer: 2 },
        starter: svgWrap("0 0 16 16", '<rect width="4" height="4" fill="#7c3aed" transform="scale(1)"/>'),
        solution: svgWrap("0 0 16 16", '<rect width="4" height="4" fill="#7c3aed" transform="translate(8 8) scale(2)"/>'),
        check: (c) =>
            first(
                needPoint(c, 8.5, 8.5, "The top left of the big square is missing"),
                needPoint(c, 15.5, 15.5, "The square is not big enough (8×8)"),
                needEmpty(c, 7.5, 7.5, "The square starts too early"),
                needEmpty(c, 2, 2, "The small square is still at the top left"),
                insideViewBox(c),
            ),
    },
    {
        id: "use",
        world: 3,
        icon: "🌲",
        title: "Reuse with defs and use",
        editor: "code",
        story: "Draw once, use many times. Shapes inside <defs> are not shown. <use href=\"#id\"> draws a copy, and x and y move it. Change the original and every copy changes.",
        goal: "Add three <use> tags that draw the tree (id \"tree\") at x=0, x=5.5 and x=11. Do not draw a second tree by hand.",
        hint: '<use href="#tree" x="0"/> <use href="#tree" x="5.5"/> <use href="#tree" x="11"/>',
        learned: "<defs> stores shapes. <use href=\"#id\" x y> draws copies. It keeps files small and edits easy.",
        quiz: { question: "Do shapes inside <defs> appear on their own?", options: ["Yes, always", "No, only when used", "Only circles do"], answer: 1 },
        starter: svgWrap(
            "0 0 16 16",
            '<defs>\n<g id="tree"><circle cx="2.5" cy="4" r="2.5" fill="#16a34a"/><rect x="2" y="6" width="1" height="5" fill="#78350f"/></g>\n</defs>',
        ),
        solution: svgWrap(
            "0 0 16 16",
            '<defs>\n<g id="tree"><circle cx="2.5" cy="4" r="2.5" fill="#16a34a"/><rect x="2" y="6" width="1" height="5" fill="#78350f"/></g>\n</defs>\n<use href="#tree" x="0"/>\n<use href="#tree" x="5.5"/>\n<use href="#tree" x="11"/>',
        ),
        check: (c) => {
            const uses = c.all("use").filter((u) => u.attrs.href === "#tree");
            return first(
                uses.length >= 3 ? null : `You have ${uses.length} <use> of the tree. You need 3.`,
                c.all("circle").length === 1 ? null : "Draw the tree only once. The other copies must be <use>.",
                needPoint(c, 2.5, 4, "The first tree is missing", isGreen),
                needPoint(c, 8, 4, "The second tree is missing (x=5.5)", isGreen),
                needPoint(c, 13.5, 4, "The third tree is missing (x=11)", isGreen),
            );
        },
    },
    {
        id: "symbol",
        world: 3,
        icon: "🪙",
        title: "Symbols at any size",
        editor: "code",
        story: "A <symbol> is like a group in <defs>, but it has its own viewBox. When you <use> it with width and height, it stretches to fit. One coin drawing, any size.",
        goal: "Use the coin symbol twice: a small one (width 8, height 8) at x=0,y=4 and a big one (width 16, height 16) at x=8,y=0.",
        hint: '<use href="#coin" x="0" y="4" width="8" height="8"/> and <use href="#coin" x="8" y="0" width="16" height="16"/>',
        learned: "<symbol viewBox> plus <use width height> scales a drawing to any size.",
        quiz: { question: "Which tag lets you scale a drawing to different sizes with <use>?", options: ["<symbol> with a viewBox", "<line>", "<title>"], answer: 0 },
        starter: svgWrap(
            "0 0 24 16",
            '<defs>\n<symbol id="coin" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#facc15" stroke="#a16207" stroke-width="2"/></symbol>\n</defs>',
        ),
        solution: svgWrap(
            "0 0 24 16",
            '<defs>\n<symbol id="coin" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#facc15" stroke="#a16207" stroke-width="2"/></symbol>\n</defs>\n<use href="#coin" x="0" y="4" width="8" height="8"/>\n<use href="#coin" x="8" y="0" width="16" height="16"/>',
        ),
        check: (c) => {
            const uses = c.all("use").filter((u) => u.attrs.href === "#coin");
            if (uses.length < 2) return `You have ${uses.length} <use> of the coin. You need 2.`;
            const sizes = new Set(uses.map((u) => `${u.attrs.width}x${u.attrs.height}`));
            if (sizes.size < 2) return "Give the two coins different sizes with width and height.";
            for (const u of uses) {
                const w = Number(u.attrs.width), h = Number(u.attrs.height);
                if (!(w > 0 && h > 0)) return "Each <use> needs width and height.";
                const cx = Number(u.attrs.x ?? 0) + w / 2, cy = Number(u.attrs.y ?? 0) + h / 2;
                const m = needPoint(c, cx, cy, `A coin is missing at the middle of its box (${cx}, ${cy}). Check x, y, width and height`, (p) => isYellow(p));
                if (m) return m;
            }
            return insideViewBox(c);
        },
    },
];
