// The cheat sheet: every SVG piece taught in this game.

export type CheatRow = { group: string; code: string; what: string };

export const CHEAT: CheatRow[] = [
    { group: "Canvas", code: '<svg viewBox="0 0 16 16">', what: "The graph paper: x y width height. The top left is 0,0. Y grows downward." },
    { group: "Canvas", code: 'xmlns="http://www.w3.org/2000/svg" width="64" height="64"', what: "Needed in a standalone .svg file. width and height set the display size." },
    { group: "Shapes", code: '<rect x y width height rx>', what: "A rectangle. x,y is the top left corner. rx rounds the corners." },
    { group: "Shapes", code: '<circle cx cy r>', what: "A circle: centre and radius." },
    { group: "Shapes", code: '<ellipse cx cy rx ry>', what: "An ellipse: centre and two radii." },
    { group: "Shapes", code: '<line x1 y1 x2 y2 stroke>', what: "A line. It needs a stroke to be seen." },
    { group: "Shapes", code: '<polygon points="0,0 8,2 4,9">', what: "Straight sides, closed." },
    { group: "Shapes", code: '<polyline points="…" fill="none">', what: "Straight sides, open. Add fill=\"none\"." },
    { group: "Paint", code: 'fill, stroke, stroke-width', what: "Inside colour, outline colour, outline thickness. The outline is centred on the edge." },
    { group: "Paint", code: 'stroke-linecap="round"', what: "Line ends: butt, round or square." },
    { group: "Paint", code: 'stroke-linejoin="round"', what: "Corners: miter, round or bevel." },
    { group: "Paint", code: 'opacity="0.5" fill-opacity stroke-opacity', what: "See-through. Later shapes are painted on top of earlier ones." },
    { group: "Paths", code: 'M x y   (m)', what: "Move the pen. Capital letters use exact positions, small letters are relative to the last point." },
    { group: "Paths", code: 'L x y   H x   V y   Z', what: "Line, horizontal line, vertical line, close the shape." },
    { group: "Paths", code: 'Q cx cy x y', what: "Quadratic curve with one control point. The curve never reaches the control point." },
    { group: "Paths", code: 'C x1 y1 x2 y2 x y   S x2 y2 x y', what: "Cubic curve with two control points. S continues smoothly." },
    { group: "Paths", code: 'A rx ry rot large sweep x y', what: "Arc of an ellipse. The two flags (0 or 1) choose which arc." },
    { group: "Groups", code: '<g fill="…" transform="…">', what: "Groups shapes. Children inherit fill and stroke, and move together." },
    { group: "Groups", code: 'translate(x y) rotate(a cx cy) scale(s)', what: "Transforms run right to left. rotate(a) turns around 0,0 unless you give the centre." },
    { group: "Reuse", code: '<defs> … </defs>', what: "Things stored for later. They are not drawn on their own." },
    { group: "Reuse", code: '<use href="#id" x y>', what: "Draw a copy of something with that id." },
    { group: "Reuse", code: '<symbol id viewBox> + <use width height>', what: "A drawing that scales to the size you give it." },
    { group: "Gradients", code: '<linearGradient id x1 y1 x2 y2> <stop offset stop-color>', what: "Fade between colours along a line. 0,0 to 0,1 is top to bottom. Use fill=\"url(#id)\"." },
    { group: "Gradients", code: '<radialGradient id cx cy r>', what: "Fade outward from a centre." },
    { group: "Gradients", code: '<clipPath id> … </clipPath>  clip-path="url(#id)"', what: "A cookie cutter with hard edges." },
    { group: "Gradients", code: '<mask id> … </mask>  mask="url(#id)"', what: "White shows, black hides, grey is half. Soft edges." },
    { group: "Style", code: 'shape-rendering="crispEdges"', what: "No smoothing: sharp pixel-art edges. Use whole-number coordinates." },
    { group: "Style", code: 'Contrast ratio ≥ 4.5', what: "A rule of thumb for things players must see." },
    { group: "Games", code: '16×24 frames side by side', what: "A sprite sheet: frame n starts at x = n × frame width." },
    { group: "Games", code: 'left edge = right edge', what: "A tile that repeats sideways has matching left and right edges." },
    { group: "Games", code: 'this.load.svg(key, url, { width, height })', what: "Phaser: load an SVG at a size." },
    { group: "Games", code: 'this.load.spritesheet(key, url, { frameWidth, frameHeight })', what: "Phaser: load a sheet and cut it into frames. Use a PNG for sheets." },
];

export const SAFETY_NOTE =
    "For your safety, this page reads your SVG with its own small reader. It keeps only drawing elements (shapes, groups, gradients, clips, masks and <use> of things inside the file). Scripts, event attributes (like onclick), <style>, <image>, <foreignObject>, <a> and links to other files are refused.";
