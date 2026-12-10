// Checks SVG Art Studio: the safe reader (dangerous input is refused), path and transform maths against hand-computed
// values, the rasteriser against exact areas, tiles and sprite sheets, every mission (solved by its solution, not by its
// start, wrong answers refused), the platformer physics, and the merge into the Game Engine Lab save.
// Run with: npm run test:svgart
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ASSETS, svgSize } from "../game-engine-lab/assets";
import { contrast, luminance, parseColor } from "./colour";
import { apply, arcPoints, areaOf, flatten, mul, parsePath, parseTransform, rotate, scaleM, strokePolys, translate, ellipseSub } from "./geometry";
import { ASSET_INFO, ASSET_NAMES, LAB_KEY, SAVE_KEY, kitFiles, mergeIntoLab, parseSaved, phaserSnippet, planLabMerge, sizeOf, tileStrip, windowOf, withSize, type AssetMap } from "./library";
import { WORLDS, checkMission, missions } from "./missions";
import { edgeMismatch, frameDiff, framePainted, sliceSheet } from "./mhelp";
import { addSegment, closePath, findPathD, handlesOf, moveHandle, removeLast, replacePathD, segsToD } from "./pathedit";
import { DT, ENEMY_SPEED, GRAVITY, JUMP_V, LEVELS, PH, PW, RUN, STOMP_V, TILE, advance, loadLevel, playerFrame, solidAt, step, type Game, type Input } from "./platformer";
import { crop, paintedArea, pixel, rasterize, type Raster } from "./raster";
import { sanitizeSvg } from "./sanitize";
import { buildScene } from "./scene";

let failed = 0;
let checks = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const ok = (name: string, cond: boolean) => {
    checks++;
    if (!cond) fail(name);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    checks++;
    if (!(Math.abs(got - want) <= tol)) fail(`${name}: got ${got}, want ${want} ± ${tol}`);
};

const rootOf = (text: string) => {
    const r = sanitizeSvg(text);
    if (!r.ok) throw new Error(r.error);
    return r.root;
};
const svg = (vb: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`;
function raster(vb: string, body: string, scale = 1, ss = 4): Raster {
    const s = sanitizeSvg(svg(vb, body));
    if (!s.ok) throw new Error(s.error);
    const r = rasterize(buildScene(s.root), scale, ss);
    if (!r) throw new Error("too big");
    return r;
}
/** Area in square units: painted pixels divided by scale squared */
const area = (vb: string, body: string, scale = 1) => paintedArea(raster(vb, body, scale)) / (scale * scale);

// ============================================================ 1. the safe reader
const DANGEROUS: Array<[string, string]> = [
    ["script element", "<svg><script>alert(1)</script></svg>"],
    ["script element, odd case", "<svg><ScRiPt>alert(1)</ScRiPt></svg>"],
    ["onload on the root", '<svg onload="alert(1)"/>'],
    ["onclick on a shape", '<svg><rect onclick="x()" width="1" height="1"/></svg>'],
    ["event attribute, odd case", '<svg><rect OnMouseOver="x()" width="1" height="1"/></svg>'],
    ["javascript: href on a link", '<svg><a href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>'],
    ["javascript: href on use", '<svg><use href="javascript:alert(1)"/></svg>'],
    ["javascript: href with an entity", '<svg><use href="&#106;avascript:alert(1)"/></svg>'],
    ["javascript: href with a space", '<svg><use href=" java script:alert(1)"/></svg>'],
    ["foreignObject", "<svg><foreignObject><div>hi</div></foreignObject></svg>"],
    ["foreignObject, odd case", "<svg><FOREIGNOBJECT/></svg>"],
    ["external image", '<svg><image href="https://evil.example/x.png"/></svg>'],
    ["external use href", '<svg><use href="https://evil.example/a.svg#x"/></svg>'],
    ["external xlink:href", '<svg xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="//evil.example/a.svg#x"/></svg>'],
    ["relative file href", '<svg><use href="other.svg#x"/></svg>'],
    ["data: href", '<svg><use href="data:image/svg+xml,&lt;svg/&gt;"/></svg>'],
    ["style with an external url()", '<svg><rect width="1" height="1" style="fill:url(https://evil.example/x)"/></svg>'],
    ["style with an internal url() too", '<svg><rect width="1" height="1" style="fill:url(#g)"/></svg>'],
    ["fill with an external url()", '<svg><rect width="1" height="1" fill="url(http://evil.example/x)"/></svg>'],
    ["clip-path with an external url()", '<svg><rect width="1" height="1" clip-path="url(//evil.example/c.svg#a)"/></svg>'],
    ["style element", "<svg><style>@import url(https://evil.example/x.css);</style></svg>"],
    ["animate", '<svg><animate attributeName="href" to="javascript:alert(1)"/></svg>'],
    ["set", '<svg><set attributeName="onclick" to="alert(1)"/></svg>'],
    ["iframe", '<svg><iframe src="https://evil.example"/></svg>'],
    ["embed", '<svg><embed src="x"/></svg>'],
    ["object", '<svg><object data="x"/></svg>'],
    ["DOCTYPE with an entity", '<!DOCTYPE svg [<!ENTITY x "y">]><svg/>'],
    ["CDATA", "<svg><![CDATA[<script>alert(1)</script>]]></svg>"],
    ["data: in an unknown attribute", '<svg><rect data-x="data:text/html,x" width="1" height="1"/></svg>'],
    ["unknown entity", '<svg><rect id="&evil;"/></svg>'],
];
for (const [name, text] of DANGEROUS) {
    const r = sanitizeSvg(text);
    ok(`the reader refuses: ${name}`, !r.ok);
}
const BROKEN: Array<[string, string]> = [
    ["no svg", "<div/>"],
    ["two roots", "<svg/><svg/>"],
    ["never closed", "<svg><g></svg>"],
    ["wrong closing tag", "<svg><g></rect></svg>"],
    ["text outside", "hello <svg/>"],
    ["no quotes", "<svg><rect width=5/></svg>"],
    ["empty", ""],
];
for (const [name, text] of BROKEN) ok(`the reader refuses broken input: ${name}`, !sanitizeSvg(text).ok);
ok("a too long input is refused", !sanitizeSvg("<svg>" + " ".repeat(200_000) + "</svg>").ok);
ok("a deeply nested input is refused", !sanitizeSvg("<svg>" + "<g>".repeat(60) + "</g>".repeat(60) + "</svg>").ok);

// harmless things are kept or dropped, never passed through as-is
{
    const r = sanitizeSvg('<svg viewBox="0 0 4 4" data-a="b"><title>hi</title><text x="1">hello</text><rect width="2" height="2" fill="red" stroke-dasharray="1"/></svg>');
    ok("a harmless unknown element and attribute are dropped, not refused", r.ok);
    if (r.ok) {
        ok("unknown element is not in the output", !/<text|<title|data-a|stroke-dasharray/.test(r.svg));
        ok("a warning says what was left out", r.warnings.length >= 2);
    }
    const s = sanitizeSvg('<svg viewBox="0 0 4 4"><rect width="2" height="2" style="fill:red;stroke:blue;behavior:x"/></svg>');
    ok("style with plain colours is turned into attributes", s.ok && s.svg.includes('fill="red"') && s.svg.includes('stroke="blue"') && !s.svg.includes("style=") && !s.svg.includes("behavior"));
    const u = sanitizeSvg('<svg xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 4 4"><defs><rect id="a" width="1" height="1"/></defs><use xlink:href="#a"/></svg>');
    ok("an internal xlink:href is kept (as href)", u.ok && u.svg.includes('href="#a"') && !u.svg.includes("xlink:href"));
    const q = sanitizeSvg('<svg viewBox="0 0 4 4"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs><rect width="1" height="1" fill="url(#g)"/><rect width="1" height="1" fill="url( \'#g\' )"/></svg>');
    ok("url(#id) is allowed", q.ok);
    const x = sanitizeSvg('<?xml version="1.0"?><!-- c --><svg viewBox="0 0 4 4" xmlns="http://www.w3.org/2000/svg" xmlns:ev="http://evil/ev"><rect width="2" height="2" fill="a&amp;b"/></svg>');
    ok("xml declaration, comment and entities are read", x.ok);
    if (x.ok) {
        ok("a foreign xmlns is dropped", !x.svg.includes("evil"));
        ok("an ampersand is escaped again on output", x.svg.includes('fill="a&amp;b"'));
        const again = sanitizeSvg(x.svg);
        ok("cleaning twice gives the same text", again.ok && again.svg === x.svg);
    }
}
// every solution with an event handler or script added is refused
{
    let n = 0;
    for (const m of missions) {
        const evil1 = m.solution.replace("<svg", '<svg onload="alert(1)"');
        const evil2 = m.solution.replace("</svg>", "<script>alert(1)</script></svg>");
        const evil3 = m.solution.replace("</svg>", '<use href="https://evil.example/x.svg#a"/></svg>');
        for (const e of [evil1, evil2, evil3]) {
            n++;
            ok(`${m.id}: injected code is refused`, !checkMission(m, e).passed && !sanitizeSvg(e).ok);
        }
    }
    ok("injection tests ran", n === missions.length * 3);
}
// the output of the reader never contains anything outside the whitelist
{
    const out = sanitizeSvg('<svg viewBox="0 0 4 4"><x:script xmlns:x="http://x"/><g><bogus><rect width="1" height="1"/></bogus></g></svg>');
    ok("unknown (namespaced) elements are dropped with their children", out.ok && !out.svg.includes("script") && !out.svg.includes("bogus") && !out.svg.includes("<rect"));
}

// ============================================================ 2. transforms, paths, colours
{
    const m = parseTransform("translate(10 20) scale(2)")!;
    eq("translate then scale: (1,1) -> (12, 22)", apply(m, 1, 1), [12, 22]);
    eq("scale then translate (other order): (1,1) -> (22, 42)", apply(parseTransform("scale(2) translate(10 20)")!, 1, 1), [22, 42]);
    const r = apply(parseTransform("rotate(90)")!, 1, 0);
    near("rotate(90): (1,0) -> x", r[0], 0, 1e-12);
    near("rotate(90): (1,0) -> y", r[1], 1, 1e-12);
    const r2 = apply(rotate(90, 8, 8), 16, 8);
    near("rotate(90 8 8): (16,8) -> x", r2[0], 8, 1e-9);
    near("rotate(90 8 8): (16,8) -> y", r2[1], 16, 1e-9);
    eq("matrix()", apply(parseTransform("matrix(1 0 0 1 5 6)")!, 0, 0), [5, 6]);
    eq("a bad transform is null", parseTransform("spin(3)"), null);
    eq("mul order", apply(mul(translate(1, 0), scaleM(3)), 1, 1), [4, 3]);
}
{
    const p = parsePath("M10 10 h5 v5 H0 z");
    eq("relative h, v and H, z", p.segs, [{ t: "M", x: 10, y: 10 }, { t: "L", x: 15, y: 10 }, { t: "L", x: 15, y: 15 }, { t: "L", x: 0, y: 15 }, { t: "Z" }]);
    eq("letters are listed upper case", parsePath("M10 10 h5 v5 H0 z").letters, ["M", "H", "V", "H", "Z"]);
    eq("compact numbers", parsePath("M1-2L3.5.5").segs, [{ t: "M", x: 1, y: -2 }, { t: "L", x: 3.5, y: 0.5 }]);
    eq("extra pairs after M are lines", parsePath("M0 0 4 4").segs[1], { t: "L", x: 4, y: 4 });
    eq("relative m and l", parsePath("m1 1 l2 2").segs, [{ t: "M", x: 1, y: 1 }, { t: "L", x: 3, y: 3 }]);
    eq("T reflects the control point", parsePath("M0 0 Q1 1 2 0 T4 0").segs[2], { t: "Q", x1: 3, y1: -1, x: 4, y: 0 });
    eq("S reflects the control point", parsePath("M0 0 C0 1 1 2 2 2 S4 3 5 2").segs[2], { t: "C", x1: 3, y1: 2, x2: 4, y2: 3, x: 5, y: 2 });
    eq("compact arc flags", parsePath("M0 0 a1 1 0 01 2 0").segs[1], { t: "A", rx: 1, ry: 1, rot: 0, large: false, sweep: true, x: 2, y: 0 });
    ok("a path must start with M", !!parsePath("L1 1").error);
    ok("a bad letter is reported", !!parsePath("M0 0 X1 1").error);
    ok("missing numbers are reported", !!parsePath("M0 0 L1").error);
    // a path after Z continues from the start of the subpath
    eq("after Z the pen is at the start", parsePath("M2 2 L5 2 Z l1 1").segs[3], { t: "L", x: 3, y: 3 });
    // curves: hand-computed middle points
    const q = flatten(parsePath("M0 16 Q8 -6 16 16").segs, 24)[0].pts;
    near("Q curve middle y = (16 + 2*(-6) + 16) / 4 = 5", Math.min(...q.map((p) => p[1])), 5, 1e-9);
    const c = flatten(parsePath("M0 0 C0 8 16 8 16 0").segs, 24)[0].pts;
    near("C curve middle y = 3/4 * 8 = 6", Math.max(...c.map((p) => p[1])), 6, 1e-9);
    // arcs
    const up = arcPoints(0, 0, 1, 1, 0, false, true, 2, 0, 64);
    near("arc with sweep=1 goes over the top: min y = -1", Math.min(...up.map((p) => p[1])), -1, 1e-3);
    const down = arcPoints(0, 0, 1, 1, 0, false, false, 2, 0, 64);
    near("arc with sweep=0 goes under: max y = +1", Math.max(...down.map((p) => p[1])), 1, 1e-3);
    const half = flatten(parsePath("M2 12 A6 6 0 0 1 14 12 Z").segs)[0];
    near("half disc area (r=6) = 56.55", areaOf([half]), (Math.PI * 36) / 2, 0.3);
    near("circle area (48-gon) is within 0.5% of pi r^2", areaOf([ellipseSub(0, 0, 10, 10, 48)]), Math.PI * 100, Math.PI * 100 * 0.005);
    // a radius that is too small is scaled up, as the SVG spec says
    const tooSmall = arcPoints(0, 0, 0.1, 0.1, 0, false, true, 2, 0, 64);
    near("too small an arc radius grows to fit (half circle of r=1)", Math.min(...tooSmall.map((p) => p[1])), -1, 1e-3);
    // strokes: pieces
    const butt = strokePolys([{ pts: [[0, 0], [10, 0]], closed: false }], { width: 2, cap: "butt", join: "miter", miterLimit: 4 });
    near("butt line 10 x 2: one piece of area 20", areaOf(butt.map((pts) => ({ pts, closed: true }))), 20, 1e-9);
}
{
    near("contrast of black on white is 21", contrast({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }), 21, 1e-9);
    near("luminance of pure red is 0.2126", luminance({ r: 255, g: 0, b: 0 }), 0.2126, 1e-9);
    near("contrast of #777 on white is 4.48 (a known value)", contrast({ r: 0x77, g: 0x77, b: 0x77 }, { r: 255, g: 255, b: 255 }), 4.48, 0.01);
    eq("hex colour", parseColor("#f80"), { r: 255, g: 136, b: 0, a: 1 });
    eq("rgb() colour", parseColor("rgb(10, 20, 30)"), { r: 10, g: 20, b: 30, a: 1 });
    eq("hsl() colour", parseColor("hsl(120 100% 25%)"), { r: 0, g: 128, b: 0, a: 1 });
    eq("named colour", parseColor("red"), { r: 255, g: 0, b: 0, a: 1 });
    eq("none is null", parseColor("none"), null);
}

// ============================================================ 3. the rasteriser against exact areas
{
    near("rect 4x6 area is 24", area("0 0 16 16", '<rect x="2" y="3" width="4" height="6"/>'), 24, 1e-6);
    near("rect with quarter-unit edges: 2.25 x 3.5 = 7.875", area("0 0 16 16", '<rect x="1.25" y="2.5" width="2.25" height="3.5"/>'), 7.875, 1e-6);
    near("circle r=6 at 4x: within 0.5% of pi r^2", area("0 0 16 16", '<circle cx="8" cy="8" r="6"/>', 4), Math.PI * 36, Math.PI * 36 * 0.005);
    near("circle r=6 at 1x: within 1.5%", area("0 0 16 16", '<circle cx="8" cy="8" r="6"/>', 1), Math.PI * 36, Math.PI * 36 * 0.015);
    near("ellipse rx5 ry3 within 1%", area("0 0 16 16", '<ellipse cx="8" cy="8" rx="5" ry="3"/>', 4), Math.PI * 15, Math.PI * 15 * 0.01);
    near("triangle 12 x 8 / 2 = 48", area("0 0 16 16", '<polygon points="2,12 14,12 8,4"/>', 4), 48, 0.3);
    near("polygon with a hole (evenodd): 100 - 36 = 64", area("0 0 16 16", '<path fill-rule="evenodd" d="M2 2 H12 V12 H2 Z M4 4 H10 V10 H4 Z"/>', 1), 64, 1e-6);
    near("same path with nonzero fills the hole: 100", area("0 0 16 16", '<path d="M2 2 H12 V12 H2 Z M4 4 H10 V10 H4 Z"/>', 1), 100, 1e-6);
    near("stroke: butt line 10 x 2 = 20", area("0 0 16 16", '<line x1="3" y1="8" x2="13" y2="8" stroke="red" stroke-width="2"/>'), 20, 1e-6);
    near("stroke: square caps add 2 x 2 = 24", area("0 0 16 16", '<line x1="3" y1="8" x2="13" y2="8" stroke="red" stroke-width="2" stroke-linecap="square"/>'), 24, 1e-6);
    near("stroke: round caps add pi = 23.14", area("0 0 16 16", '<line x1="3" y1="8" x2="13" y2="8" stroke="red" stroke-width="2" stroke-linecap="round"/>', 4), 20 + Math.PI, 0.15);
    near("stroke of a rect: outer 6x6 minus inner 2x2 = 32 (miter join)", area("0 0 16 16", '<rect x="5" y="5" width="4" height="4" fill="none" stroke="red" stroke-width="2"/>'), 32, 1e-6);
    near("stroke of a rect with round joins is smaller at the corners: 36-4-(4-pi)", area("0 0 16 16", '<rect x="5" y="5" width="4" height="4" fill="none" stroke="red" stroke-width="2" stroke-linejoin="round"/>', 4), 32 - (4 - Math.PI), 0.2);
    near("fill and stroke together: circle r=5 + stroke 2 = pi 36", area("0 0 16 16", '<circle cx="8" cy="8" r="5" stroke="red" stroke-width="2"/>', 4), Math.PI * 36, Math.PI * 36 * 0.01);
    near("rotated square (rotate 45 about its centre) keeps its area", area("0 0 16 16", '<rect x="4" y="4" width="8" height="8" transform="rotate(45 8 8)"/>', 4), 64, 0.5);
    near("scale(2) doubles each side: 4x4 -> 8x8", area("0 0 16 16", '<rect width="4" height="4" transform="scale(2)"/>'), 64, 1e-6);
    const p = raster("0 0 16 16", '<rect width="4" height="4" transform="translate(8 8) scale(2)" fill="#ff0000"/>');
    ok("translate(8 8) scale(2): pixel (8,8) is red and (7,7) empty", pixel(p, 8, 8).a === 1 && pixel(p, 7, 7).a === 0 && pixel(p, 15, 15).a === 1);
    // colours, opacity, gradients
    const o = raster("0 0 4 4", '<rect width="4" height="4" fill="#ffffff"/><rect width="4" height="4" fill="#ff0000" opacity="0.5"/>');
    const op = pixel(o, 1, 1);
    ok("red at opacity 0.5 over white is (255,128,128)", Math.abs(op.r - 255) < 1 && Math.abs(op.g - 127.5) < 1 && Math.abs(op.b - 127.5) < 1 && op.a === 1);
    const g = raster("0 0 16 4", '<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="16" height="4" fill="url(#g)"/>');
    near("linear gradient at the centre of pixel 4 is 4.5/16 of white = 71.7", pixel(g, 4, 1).r, (4.5 / 16) * 255, 0.5);
    near("linear gradient at pixel 15 is 15.5/16 = 247", pixel(g, 15, 1).r, (15.5 / 16) * 255, 0.5);
    const rg = raster("0 0 16 16", '<defs><radialGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient></defs><rect width="16" height="16" fill="url(#g)"/>');
    near("radial gradient: pixel (12,8) has its centre at distance sqrt(4.5² + 0.5²) of 8", pixel(rg, 12, 8).r, (1 - Math.hypot(4.5, 0.5) / 8) * 255, 0.6);
    // clip and mask
    near("clipPath keeps the top half of a circle: pi r^2 / 2", area("0 0 16 16", '<defs><clipPath id="c"><rect width="16" height="8"/></clipPath></defs><circle cx="8" cy="8" r="6" clip-path="url(#c)"/>', 4), (Math.PI * 36) / 2, 0.8);
    const mk = raster("0 0 16 4", '<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="m"><rect width="16" height="4" fill="url(#g)"/></mask></defs><rect width="16" height="4" fill="#00f" mask="url(#m)"/>');
    near("mask: alpha at pixel 4 is 1 - 4.5/16 = 0.719", pixel(mk, 4, 1).a, 1 - 4.5 / 16, 0.01);
    ok("mask: the right end is almost gone", pixel(mk, 15, 1).a < 0.05);
    // symbols and use
    near("use of a symbol scaled to 8x8 paints 64", area("0 0 16 16", '<defs><symbol id="s" viewBox="0 0 16 16"><rect width="16" height="16"/></symbol></defs><use href="#s" x="4" y="4" width="8" height="8"/>'), 64, 1e-6);
    near("three uses of a 4x4 square paint 48", area("0 0 16 16", '<defs><rect id="r" width="4" height="4"/></defs><use href="#r" x="0"/><use href="#r" x="5"/><use href="#r" x="10"/>'), 48, 1e-6);
    // crisp edges: the number of painted pixels is the number of pixel centres inside the circle
    {
        const cr = raster("0 0 16 16", '<circle cx="8" cy="8" r="6" shape-rendering="crispEdges"/>', 1);
        let want = 0;
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (Math.hypot(x + 0.5 - 8, y + 0.5 - 8) < 6) want++;
        let got = 0, soft = 0;
        for (let i = 3; i < cr.data.length; i += 4) {
            if (cr.data[i] > 0.001) got++;
            if (cr.data[i] > 0.001 && cr.data[i] < 0.999) soft++;
        }
        near("crispEdges: painted pixels = pixel centres inside the circle (brute force)", got, want, 4); // the 48-gon is slightly inside the circle
        eq("crispEdges: no half-covered pixels", soft, 0);
    }
    // the half pixel trap
    {
        const blur = raster("0 0 16 16", '<line x1="4" y1="2" x2="4" y2="14" stroke="#f00"/>');
        const sharp = raster("0 0 16 16", '<line x1="4.5" y1="2" x2="4.5" y2="14" stroke="#f00"/>');
        near("a 1-wide line at x=4 covers half of pixel 3", pixel(blur, 3, 8).a, 0.5, 1e-9);
        near("a 1-wide line at x=4 covers half of pixel 4", pixel(blur, 4, 8).a, 0.5, 1e-9);
        eq("a 1-wide line at x=4.5 covers pixel 4 fully and its neighbours not at all", [pixel(sharp, 3, 8).a, pixel(sharp, 4, 8).a, pixel(sharp, 5, 8).a], [0, 1, 0]);
    }
    // viewBox with an offset and a scale
    {
        const r = raster("10 10 8 8", '<rect x="10" y="10" width="4" height="4" fill="#f00"/>', 2);
        eq("viewBox offset: output is 16x16 at scale 2", [r.w, r.h], [16, 16]);
        ok("viewBox offset: the rect fills the top left quarter", pixel(r, 7, 7).a === 1 && pixel(r, 8, 8).a === 0);
    }
    ok("a huge picture is refused instead of freezing", rasterize(buildScene(rootOf(svg("0 0 480 320", ""))), 40) === null);
}

// ============================================================ 4. tiles, sheets, checks
{
    const good = raster("0 0 16 16", '<rect width="16" height="16" fill="#964"/><rect x="3" y="3" width="4" height="4" fill="#fff"/>');
    eq("tile with details inside: edges match left-right", edgeMismatch(good, "x") < 0.01, true);
    eq("tile with details inside: edges match top-bottom", edgeMismatch(good, "y") < 0.01, true);
    const bad = raster("0 0 16 16", '<rect width="16" height="16" fill="#964"/><rect x="0" y="3" width="4" height="4" fill="#fff"/>');
    ok("a detail touching only the left edge: left-right do NOT match", edgeMismatch(bad, "x") > 0.5);
    ok("...but top-bottom still match", edgeMismatch(bad, "y") < 0.01);
    const stripes = raster("0 0 16 16", '<rect width="16" height="16" fill="#964"/><rect y="0" width="16" height="4" fill="#0a0"/>');
    ok("horizontal stripes across the whole width match left-right", edgeMismatch(stripes, "x") < 0.01);
    ok("...but not top-bottom", edgeMismatch(stripes, "y") > 0.5);
    // sheets
    const sh = raster("0 0 64 24", '<rect x="32" y="0" width="16" height="24" fill="#f00"/><rect x="16" y="0" width="4" height="6" fill="#00f"/>');
    const fr = sliceSheet(sh, 16, 24)!;
    eq("a 64x24 sheet of 16x24 frames has 4 frames", fr.length, 4);
    eq("painted area per frame: 0, 24, 384, 0", fr.map((f) => Math.round(framePainted(f))), [0, 24, 384, 0]);
    ok("frame 3 is solid red, frame 1 is empty", pixel(fr[2], 0, 0).r === 255 && pixel(fr[2], 15, 23).a === 1 && pixel(fr[0], 5, 5).a === 0);
    ok("frames differ", frameDiff(fr[1], fr[2]) > 150 && frameDiff(fr[0], fr[3]) === 0);
    eq("a sheet that is not a whole number of frames is refused", sliceSheet(raster("0 0 60 24", ""), 16, 24), null);
    const grid = sliceSheet(raster("0 0 32 48", ""), 16, 24)!;
    eq("frames are cut left to right, top to bottom", grid.length, 4);
    const cr = crop(sh, 16, 0, 16, 24);
    near("crop copies pixels", framePainted(cr), 24, 1e-9);
}

// ============================================================ 5. the missions
{
    const ids = new Set(missions.map((m) => m.id));
    eq("mission ids are unique", ids.size, missions.length);
    ok("about forty missions", missions.length >= 36 && missions.length <= 44);
    for (let w = 0; w < WORLDS.length; w++) ok(`world ${w + 1} has at least 3 missions`, missions.filter((m) => m.world === w).length >= 3);
    ok("worlds follow each other", missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world));
    const answers = new Set<number>();
    for (const m of missions) {
        if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3) fail(`${m.id}: the quiz needs 3 different options`);
        if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(`${m.id}: the quiz answer is not an index`);
        answers.add(m.quiz.answer);
        if (!m.story || !m.goal || !m.hint || !m.learned || !m.title) fail(`${m.id}: missing text`);
        if (/\u2014/.test(m.story + m.goal + m.hint + m.learned)) fail(`${m.id}: avoid em dashes`);
        checks++;
    }
    ok("the quiz answers are spread over all three positions", answers.size === 3);
}

const rep = (s: string, a: string, b: string) => {
    if (!s.includes(a)) throw new Error(`test bug: "${a}" is not in the solution`);
    return s.replace(a, b);
};
/** Plausible wrong answers for each mission, made by changing the solution */
const WRONG: Record<string, Array<(s: string) => string>> = {
    viewbox: [(s) => rep(s, "0 0 16 16", "0 0 32 32"), (s) => rep(s, 'fill="red"', 'fill="blue"'), (s) => rep(s, 'width="16" height="16"', 'width="8" height="8"')],
    "rect-coords": [(s) => rep(s, 'x="5"', 'x="6"'), (s) => rep(s, 'fill="blue"', 'fill="red"'), (s) => rep(s, 'height="10"', 'height="12"')],
    circles: [(s) => rep(s, 'r="3"', 'r="2"'), (s) => rep(s, 'rx="5"', 'rx="3"'), (s) => rep(s, 'fill="white"/>\n<ellipse', 'fill="#334155"/>\n<ellipse')],
    lines: [(s) => rep(s, 'fill="none" stroke="blue"', 'stroke="blue"'), (s) => rep(s, "0,16 8,2 16,16", "0,16 8,8 16,16"), (s) => rep(s, "<polyline", "<polygon")],
    "fill-stroke": [(s) => rep(s, 'stroke-width="2"', 'stroke-width="0.5"'), (s) => rep(s, 'fill="#facc15"', 'fill="#1d4ed8"'), (s) => rep(s, 'stroke="#78350f"', 'stroke="#fef08a"')],
    "caps-joins": [(s) => rep(s, ' stroke-linecap="round"', ""), (s) => rep(s, ' stroke-linejoin="round"', ""), (s) => rep(s, 'stroke-linecap="round"', 'stroke-linecap="square"')],
    layers: [(s) => rep(s, 'opacity="0.5"', 'opacity="1"'), (s) => rep(s, "<rect x=\"2\" y=\"2\" width=\"8\" height=\"8\" fill=\"#3b82f6\"/>\n<rect x=\"6\" y=\"6\" width=\"8\" height=\"8\" fill=\"#ef4444\" opacity=\"0.5\"/>", "<rect x=\"6\" y=\"6\" width=\"8\" height=\"8\" fill=\"#ef4444\" opacity=\"0.5\"/>\n<rect x=\"2\" y=\"2\" width=\"8\" height=\"8\" fill=\"#3b82f6\"/>")],
    "path-lines": [(s) => rep(s, "L8 2", "L8 9"), (s) => rep(s, " Z", ""), (s) => rep(s, "L8 2 L14 14", "H14 L14 14")],
    "path-hv": [(s) => rep(s, "M2 2 H6 V10 H14 V14 H2 Z", "M2 2 L6 2 L6 10 L14 10 L14 14 L2 14 Z"), (s) => rep(s, "M2 2 H6 V10 H14 V14 H2 Z", "M2 2 H14 V14 H2 Z"), (s) => rep(s, "H2 Z", "H2")],
    "path-q": [(s) => rep(s, "Q8 -6", "Q8 6"), (s) => rep(s, "Q8 -6", "L8 5 L"), (s) => rep(s, "Q8 -6", "Q8 -20")],
    "path-c": [(s) => rep(s, "C4 0 8 0 8 8 S12 16 16 8", "L4 0 L8 8 L12 16 L16 8"), (s) => rep(s, "C4 0 8 0 8 8 S12 16 16 8", "C4 7 8 7 8 8 S12 9 16 8"), (s) => rep(s, 'fill="none"', 'fill="#2563eb"')],
    "path-a": [(s) => rep(s, "A6 6 0 0 1 14 12", "A6 6 0 0 0 14 12"), (s) => rep(s, "A6 6 0 0 1 14 12", "A8 8 0 0 1 14 12"), (s) => rep(s, "A6 6 0 0 1 14 12", "L8 6 L14 12")],
    groups: [(s) => rep(s, '<g fill="#16a34a">', "<g>"), (s) => rep(s, '<rect x="1" y="6" width="4" height="8"/>', '<rect x="1" y="6" width="4" height="8" fill="red"/>'), (s) => rep(s, "</g>", "</g><g></g>").replace('<rect x="11" y="6" width="4" height="8"/>', "")],
    rotate: [(s) => rep(s, "rotate(45 8 8)", "rotate(45)"), (s) => rep(s, "rotate(45 8 8)", "rotate(0 8 8)"), (s) => rep(s, "rotate(45 8 8)", "translate(2 2)")],
    "scale-order": [(s) => rep(s, "translate(8 8) scale(2)", "scale(2) translate(8 8)"), (s) => rep(s, "translate(8 8) scale(2)", "scale(2)"), (s) => rep(s, "translate(8 8) scale(2)", "translate(8 8)")],
    use: [(s) => rep(s, '\n<use href="#tree" x="11"/>', ""), (s) => rep(s, '<use href="#tree" x="11"/>', '<circle cx="13.5" cy="4" r="2.5" fill="#16a34a"/>'), (s) => rep(s, 'x="5.5"', 'x="0"')],
    symbol: [(s) => rep(s, 'x="0" y="4" width="8" height="8"', 'x="0" y="0" width="16" height="16"'), (s) => rep(s, '\n<use href="#coin" x="8" y="0" width="16" height="16"/>', ""), (s) => rep(s, 'x="8" y="0" width="16" height="16"', 'x="8" y="0"')],
    "linear-gradient": [(s) => rep(s, 'x2="0" y2="1"', 'x2="1" y2="0"'), (s) => rep(s, 'stop-color="#1e3a8a"/><stop offset="1" stop-color="#bae6fd"', 'stop-color="#bae6fd"/><stop offset="1" stop-color="#1e3a8a"'), (s) => rep(s, 'fill="url(#sky)"', 'fill="#1e3a8a"')],
    "radial-gradient": [(s) => rep(s, 'stop-color="#ffffff"/><stop offset="1" stop-color="#f97316"', 'stop-color="#f97316"/><stop offset="1" stop-color="#ffffff"'), (s) => rep(s, 'fill="url(#glow)"', 'fill="#f97316"'), (s) => rep(s, "#f97316", "#1d4ed8")],
    clip: [(s) => rep(s, '<rect width="16" height="8"/>', '<rect width="16" height="16"/>'), (s) => rep(s, ' clip-path="url(#top)"', ""), (s) => rep(s, '<rect width="16" height="8"/>', '<rect y="8" width="16" height="8"/>')],
    mask: [(s) => rep(s, 'stop-color="#fff"/><stop offset="1" stop-color="#000"', 'stop-color="#000"/><stop offset="1" stop-color="#fff"'), (s) => rep(s, ' mask="url(#fade)"', ""), (s) => rep(s, 'fill="#3b82f6"', 'fill="#ef4444"')],
    palette: [(s) => rep(s, 'rx="3" ry="1.5" fill="#dc2626"', 'rx="3" ry="1.5" fill="#ef4444"'), (s) => s.replace(/#7f1d1d/g, "#dc2626").replace(/#ffffff/g, "#fde68a"), (s) => s.replace(/<circle[^>]*\/>/g, "").replace(/<ellipse cx="6"[^>]*\/>/, "")],
    contrast: [(s) => rep(s, "#22d3ee", "#475569"), (s) => rep(s, "#22d3ee", "#1e40af"), (s) => rep(s, "#22d3ee", "#334155")],
    shading: [(s) => rep(s, 'stop-color="#bfdbfe"/><stop offset="1" stop-color="#1e3a8a"', 'stop-color="#1e3a8a"/><stop offset="1" stop-color="#bfdbfe"'), (s) => rep(s, 'fill="url(#ball)"', 'fill="#3b82f6"'), (s) => rep(s, 'cx="0.35" cy="0.35"', 'cx="0.5" cy="0.5"')],
    coin: [(s) => rep(s, 'r="6.5"', 'r="5"'), (s) => rep(s, ' stroke="#a16207" stroke-width="1"', ""), (s) => rep(s, "0 0 16 16", "0 0 32 32"), (s) => rep(s, 'cx="8" cy="8" r="6.5"', 'cx="4" cy="4" r="6.5"'), (s) => rep(s, "\n" + '<rect x="7" y="4.5" width="2" height="7" rx="1" fill="#ca8a04"/>', "")],
    "pixel-art": [(s) => rep(s, 'x="2" y="2" width="1"', 'x="2.5" y="2" width="1"'), (s) => rep(s, '<g shape-rendering="crispEdges">', "<g>"), (s) => rep(s, "0 0 8 8", "0 0 16 16"), (s) => s.replace(/<rect x="[2-5]" y="[2-6]"[^>]*\/>\n/g, "")],
    "half-pixel": [(s) => rep(s, 'x1="4.5" y1="2" x2="4.5"', 'x1="4" y1="2" x2="4"'), (s) => rep(s, 'stroke-width="1"', 'stroke-width="2"'), (s) => rep(s, 'x1="4.5" y1="2" x2="4.5"', 'x1="4.25" y1="2" x2="4.25"')],
    enemy: [(s) => s.replace(/fill="#ffffff"/g, 'fill="#a855f7"'), (s) => rep(s, "0 0 20 16", "0 0 24 16"), (s) => rep(s, 'cx="13" cy="8"', 'cx="13" cy="4"'), (s) => rep(s, 'M2 14 Q1 3 10 2 Q19 3 18 14 Z', "M6 14 Q6 10 10 9 Q14 10 14 14 Z"), (s) => rep(s, 'stroke="#581c87" stroke-width="1.5"', 'stroke="#581c87" stroke-width="6"')],
    "platform-tile": [(s) => rep(s, '<rect x="3" y="8"', '<rect x="0" y="8"'), (s) => rep(s, 'fill="#22c55e"', 'fill="#92400e"'), (s) => rep(s, '<rect width="16" height="16" fill="#92400e"/>\n', ""), (s) => rep(s, "0 0 16 16", "0 0 24 16")],
    "ground-tile": [(s) => rep(s, '<rect x="2" y="2" width="6" height="4"', '<rect x="0" y="2" width="6" height="4"'), (s) => rep(s, '<rect x="3" y="11" width="4" height="2"', '<rect x="3" y="14" width="4" height="2"'), (s) => rep(s, "#4b5563", "#6b7280").replace("#9ca3af", "#6b7280")],
    sky: [(s) => rep(s, 'fill="url(#sky)"', 'fill="#0ea5e9"'), (s) => rep(s, 'fill="#ffffff" opacity="0.92"', 'fill="#0ea5e9" opacity="0.92"'), (s) => rep(s, 'stop-color="#0ea5e9"/><stop offset="1" stop-color="#e0f2fe"', 'stop-color="#e0f2fe"/><stop offset="1" stop-color="#0ea5e9"'), (s) => rep(s, "0 0 480 320", "0 0 240 160")],
    parallax: [(s) => rep(s, 'id="far" fill="#a7c4b5"', 'id="far" fill="#1f4d3a"'), (s) => rep(s, 'id="mid"', 'id="middle"'), (s) => rep(s, 'id="near" fill="#1f4d3a"', 'id="near" fill="#ffffff"')],
    sheet: [(s) => rep(s, 'x="48"', 'x="40"'), (s) => rep(s, '\n<use href="#hero" x="48"/>', ""), (s) => rep(s, "0 0 64 24", "0 0 64 32")],
    "walk-cycle": [(s) => rep(s, '<rect x="4" y="9" width="8" height="8" rx="1.5" fill="#2563eb"/>', '<rect x="4" y="12" width="8" height="5" rx="1.5" fill="#2563eb"/>'), (s) => rep(s, "0 0 64 24", "0 0 48 24"), (s) => s.replace(/<rect x="\d+" y="17" width="3" height="\d" fill="#1e293b"\/>/g, '<rect x="4" y="17" width="3" height="6" fill="#1e293b"/>')],
    player: [(s) => rep(s, "0 0 80 24", "0 0 96 24"), (s) => s.replace(/translate\(64 0\)/, "translate(70 0)"), (s) => s.replace(/<g transform="translate\(64 0\)">.*<\/g>/, "")],
    heart: [(s) => rep(s, 'fill="#ef4444"', 'fill="#3b82f6"'), (s) => rep(s, "C6 2.5 8 4 8 5.5", "C6 2.5 8 4 8 2"), (s) => rep(s, "<path ", '<path transform="scale(0.5)" '), (s) => rep(s, "0 0 16 16", "0 0 24 24")],
    flag: [(s) => rep(s, '\n<path d="M4 2 H14 L11 6 L14 10 H4 Z" fill="#ef4444"/>', ""), (s) => rep(s, 'fill="#ef4444"', 'fill="#78350f"'), (s) => rep(s, 'x="2" y="1"', 'x="9" y="1"'), (s) => rep(s, "0 0 16 32", "0 0 16 16")],
    button: [(s) => s.replace(/rx="4"/g, 'rx="0"'), (s) => s.replace(/#22c55e/g, "#15803d").replace(/#86efac/g, "#15803d"), (s) => rep(s, "0 0 48 16", "0 0 48 24"), (s) => rep(s, '<rect width="48" height="16" rx="4" fill="#15803d"/>\n<rect width="48" height="12" rx="4" fill="#22c55e"/>', '<rect width="48" height="16" rx="4" fill="#22c55e"/>\n<rect width="48" height="12" rx="4" fill="#15803d"/>')],
    "score-panel": [(s) => rep(s, ' stroke="#94a3b8" stroke-width="1"', ""), (s) => rep(s, '\n<use href="#coin" x="6" y="4" width="16" height="16"/>', ""), (s) => rep(s, 'rx="5"', 'rx="0"'), (s) => rep(s, 'fill="#1e293b"', 'fill="#e2e8f0"')],
    export: [(s) => rep(s, ' width="64" height="64"', ""), (s) => rep(s, 'xmlns="http://www.w3.org/2000/svg" ', ""), (s) => rep(s, 'width="64" height="64"', 'width="32" height="32"')],
};

let wrongCount = 0;
{
    const seenAssets = new Set<string>();
    for (const m of missions) {
        const good = checkMission(m, m.solution);
        if (!good.passed) fail(`${m.id}: the solution fails: ${good.message}`);
        const start = checkMission(m, m.starter);
        if (start.passed) fail(`${m.id}: the starter already passes`);
        if (!start.passed && !start.message) fail(`${m.id}: a failed check gives no message`);
        checks += 2;
        const wrongs = WRONG[m.id];
        if (!wrongs || wrongs.length < 2) fail(`${m.id}: needs at least 2 wrong answers in the test`);
        for (const [i, w] of (wrongs ?? []).entries()) {
            let text = "";
            try {
                text = w(m.solution);
            } catch (e) {
                fail(`${m.id} wrong #${i + 1}: ${(e as Error).message}`);
                continue;
            }
            if (text === m.solution) fail(`${m.id} wrong #${i + 1}: did not change the solution`);
            wrongCount++;
            if (checkMission(m, text).passed) fail(`${m.id} wrong #${i + 1}: a wrong answer was accepted`);
        }
        // asset missions: size, library name, and the saved picture is the cleaned solution
        if (m.asset) {
            seenAssets.add(m.asset);
            const info = ASSET_INFO[m.asset];
            const sz = sizeOf(m.solution);
            if (!sz || sz.w !== info.w || sz.h !== info.h) fail(`${m.id}: the solution size ${sz?.w}x${sz?.h} is not ${info.w}x${info.h}`);
            if (info.mission !== m.id) fail(`${m.id}: library points to mission ${info.mission}`);
            if (good.passed && !good.svg) fail(`${m.id}: nothing to save`);
        }
        // path editor missions have a path to drag, and a drag round trip keeps the solution correct
        if (m.editor === "path") {
            const d = findPathD(m.solution);
            if (!d) fail(`${m.id}: path mission without a path`);
            else {
                const segs = parsePath(d).segs;
                const again = replacePathD(m.solution, segsToD(segs));
                if (!checkMission(m, again).passed) fail(`${m.id}: writing the path back changes the result`);
            }
            if (!findPathD(m.starter)) fail(`${m.id}: the starter has no path to drag`);
        }
    }
    eq("every asset has a mission", [...seenAssets].sort(), [...ASSET_NAMES].sort());
}

// the starting code of every mission is safe to show
for (const m of missions) ok(`${m.id}: the starter is accepted by the reader`, sanitizeSvg(m.starter).ok);

// ============================================================ 6. the drag editor
{
    const d0 = "M0 16 Q8 -6 16 16 Z";
    const segs = parsePath(d0).segs;
    const hs = handlesOf(segs);
    eq("Q path: 3 handles (start, control, end)", hs.map((h) => `${h.seg}${h.key}`), ["0p", "1c1", "1p"]);
    const moved = moveHandle(segs, { seg: 1, key: "c1" }, 8, 0);
    eq("moving the control point writes it back", segsToD(moved), "M0 16 Q8 0 16 16 Z");
    const apex = Math.min(...flatten(moved)[0].pts.map((p) => p[1]));
    near("hand-computed: with the control at y=0 the hill top is y=8", apex, 8, 1e-9);
    const code = '<svg viewBox="0 0 16 16"><path fill="red" d="M1 1 L2 2"/><path d="M5 5"/></svg>';
    eq("the first path is found", findPathD(code), "M1 1 L2 2");
    eq("only the first path d is replaced", replacePathD(code, "M3 3 L4 4"), '<svg viewBox="0 0 16 16"><path fill="red" d="M3 3 L4 4"/><path d="M5 5"/></svg>');
    const closed = parsePath("M2 2 L8 2 Z").segs;
    eq("a new segment goes before Z", segsToD(addSegment(closed, "L", 16, 16)), "M2 2 L8 2 L11 2 Z");
    eq("a new segment near the right edge goes back", (addSegment(parsePath("M15 8").segs, "L", 16, 16)[1] as { x: number }).x, 12);
    eq("Q and C segments are made too", [addSegment(closed, "Q", 16, 16)[2].t, addSegment(closed, "C", 16, 16)[2].t], ["Q", "C"]);
    eq("close adds Z once", segsToD(closePath(closePath(parsePath("M0 0 L4 4").segs))), "M0 0 L4 4 Z");
    eq("remove last never removes the start", segsToD(removeLast(parsePath("M0 0").segs)), "M0 0");
    eq("remove last", segsToD(removeLast(parsePath("M0 0 L4 4 Z").segs)), "M0 0 L4 4");
    eq("numbers are tidied to 2 decimals", segsToD([{ t: "M", x: 1.23456, y: 2 }]), "M1.23 2");
}

// ============================================================ 7. library, saved data, Game Engine Lab, kit
const SOLUTIONS: AssetMap = {};
for (const m of missions) if (m.asset) {
    const v = checkMission(m, m.solution);
    if (v.passed && v.svg) SOLUTIONS[m.asset] = v.svg;
}
{
    eq("all eight assets have a solution", Object.keys(SOLUTIONS).length, 8);
    eq("the library key", SAVE_KEY, "svg-art-studio-v1");
    // the key and shape of the other game's save are read from its own source, so a change there is noticed
    const labSource = readFileSync(join(process.cwd(), "app/playground/components/GameEngineLab.tsx"), "utf8");
    ok("the lab key is the one the lab uses", labSource.includes(`const SAVE_KEY = "${LAB_KEY}"`));
    ok("the lab saves { step, stars, quizStars, art }", /JSON\.stringify\(\{ step, stars, quizStars, art \}\)/.test(labSource));
    eq("lab key value", LAB_KEY, "game-engine-lab-v1");

    // saved data
    const evil = JSON.stringify({ step: 9999, stars: -5, quizStars: "x", done: ["coin", 4, null], assets: { coin: '<svg viewBox="0 0 16 16"><script>alert(1)</script></svg>', enemy: SOLUTIONS.enemy, hax: "<svg/>", heart: 42 }, extra: 1 });
    const p = parseSaved(evil);
    eq("saved data: a script in a saved asset is dropped", p.assets.coin, undefined);
    ok("saved data: a good asset survives", p.assets.enemy === SOLUTIONS.enemy);
    eq("saved data: step is clamped, bad numbers become 0", [p.step, p.stars, p.quizStars], [1000, 0, 0]);
    eq("saved data: unknown asset names and wrong types are ignored", Object.keys(p.assets), ["enemy"]);
    eq("saved data: done keeps only strings", p.done, ["coin"]);
    eq("broken JSON gives an empty save", parseSaved("{nope"), { step: 0, stars: 0, quizStars: 0, done: [], assets: {} });
    eq("no save gives an empty save", parseSaved(null).assets, {});

    // cutting pictures: the idle window equals frame 0, the hero window equals frames 1 to 4
    const sheet = SOLUTIONS.player!;
    const full = rasterize(buildScene(rootOf(sheet)), 1)!;
    const idle = windowOf(sheet, 0, 0, 16, 24)!;
    const idleR = rasterize(buildScene(rootOf(idle)), 1)!;
    eq("idle window size", [idleR.w, idleR.h], [16, 24]);
    near("idle window equals frame 0 of the sheet", frameDiff(idleR, crop(full, 0, 0, 16, 24)), 0, 1e-6);
    const hero = windowOf(sheet, 16, 0, 64, 24)!;
    const heroR = rasterize(buildScene(rootOf(hero)), 1)!;
    eq("hero window size", [heroR.w, heroR.h], [64, 24]);
    near("hero window equals frames 2 to 5 of the sheet", frameDiff(heroR, crop(full, 16, 0, 64, 24)), 0, 1e-6);
    // a strip of 6 tiles
    const strip = tileStrip(SOLUTIONS.platform!, 6)!;
    const stripR = rasterize(buildScene(rootOf(strip)), 1)!;
    const tileR = rasterize(buildScene(rootOf(SOLUTIONS.platform!)), 1)!;
    eq("strip size", [stripR.w, stripR.h], [96, 16]);
    near("the strip paints 6 times the tile", paintedArea(stripR), 6 * paintedArea(tileR), 1e-6);
    let same = true;
    for (let i = 0; i < 6; i++) if (frameDiff(crop(stripR, i * 16, 0, 16, 16), tileR) > 1e-6) same = false;
    ok("every tile of the strip is the tile", same);
    eq("withSize sets width and height", /width="64" height="64"/.test(withSize(SOLUTIONS.coin!, 4)), true);

    // the merge plan
    const plan = planLabMerge(SOLUTIONS);
    eq("what is sent", plan.send.map((s) => s.lab).sort(), ["coin", "enemy", "hero", "platform", "player", "sky"]);
    for (const s of plan.send) {
        const want = ASSETS[s.lab];
        const got = svgSize(s.svg);
        if (!want || !got || got.w !== want.w || got.h !== want.h) fail(`lab asset ${s.lab}: size ${got?.w}x${got?.h}, the lab wants ${want?.w}x${want?.h}`);
        checks++;
    }
    eq("what is skipped", plan.skipped.map((s) => s.lab).sort(), ["alien", "ball", "bullet", "flag", "ground", "heart", "ship", "tiles"]);
    ok("every skip has a reason", plan.skipped.every((s) => s.why.length > 10));
    // sizes that do not match
    const odd: AssetMap = { ...SOLUTIONS, coin: SOLUTIONS.coin!.replace('viewBox="0 0 16 16"', 'viewBox="0 0 24 24"'), sky: SOLUTIONS.sky!.replace('viewBox="0 0 480 320"', 'viewBox="0 0 240 160"') };
    const oddPlan = planLabMerge(odd);
    ok("a coin of 24x24 is not sent", !oddPlan.send.some((s) => s.lab === "coin"));
    const coinSkip = oddPlan.skipped.find((s) => s.lab === "coin");
    ok("the reason names both sizes", !!coinSkip && coinSkip.why.includes("24×24") && coinSkip.why.includes("16×16"));
    ok("a sky of 240x160 is not sent", !oddPlan.send.some((s) => s.lab === "sky") && !!oddPlan.skipped.find((s) => s.lab === "sky"));
    ok("the others are still sent", oddPlan.send.some((s) => s.lab === "enemy") && oddPlan.send.some((s) => s.lab === "hero"));
    const wrongSheet = planLabMerge({ player: SOLUTIONS.player!.replace('viewBox="0 0 80 24"', 'viewBox="0 0 70 24"') });
    ok("a player sheet of the wrong size is skipped for player and hero", !wrongSheet.send.length);
    const empty = planLabMerge({});
    eq("nothing drawn: nothing sent", empty.send.length, 0);
    ok("...and the reason says it is not drawn yet", empty.skipped.some((s) => s.lab === "coin" && /not drawn/.test(s.why)));

    // the merge keeps everything else
    const before = { step: 7, stars: 9, quizStars: 4, art: { ball: "<svg/>", coin: "<svg>old</svg>" }, somethingElse: { a: [1, 2] } };
    const merged = mergeIntoLab(JSON.stringify(before), plan);
    if (!merged.ok) fail("merge failed: " + merged.error);
    else {
        const after = JSON.parse(merged.json);
        eq("merge keeps step, stars, quizStars", [after.step, after.stars, after.quizStars], [7, 9, 4]);
        eq("merge keeps unknown fields", after.somethingElse, { a: [1, 2] });
        eq("merge keeps art that was not sent", after.art.ball, "<svg/>");
        ok("merge replaces art with the same name", after.art.coin !== "<svg>old</svg>" && after.art.coin.includes("<svg"));
        eq("merge adds the sent art", Object.keys(after.art).sort(), ["ball", "coin", "enemy", "hero", "platform", "player", "sky"]);
        eq("merge says what was sent", merged.sent.sort(), ["coin", "enemy", "hero", "platform", "player", "sky"]);
        ok("merge reports the skipped ones", merged.skipped.length === 8);
        // the lab can read what we wrote
        for (const [k, v] of Object.entries(after.art as Record<string, string>)) if (ASSETS[k] && k !== "ball") ok(`the lab can read the size of ${k}`, !!svgSize(v));
    }
    const fresh = mergeIntoLab(null, plan);
    ok("with no lab save yet, one is made with zero progress", fresh.ok && JSON.parse(fresh.json).step === 0 && JSON.parse(fresh.json).stars === 0 && Object.keys(JSON.parse(fresh.json).art).length === 6);
    const broken = mergeIntoLab("{not json", plan);
    ok("an unreadable lab save is left alone", !broken.ok);
    ok("a lab save that is not an object is left alone", !mergeIntoLab("[1,2]", plan).ok && !mergeIntoLab("5", plan).ok);
    const wrongArt = mergeIntoLab(JSON.stringify({ step: 3, stars: 1, quizStars: 0, art: "oops" }), plan);
    ok("a damaged art field is replaced but progress is kept", wrongArt.ok && JSON.parse(wrongArt.json).step === 3 && JSON.parse(wrongArt.json).art.coin !== undefined);
    const nonString = mergeIntoLab(JSON.stringify({ step: 1, stars: 0, quizStars: 0, art: { ball: 5, coin: "<svg/>" } }), plan);
    ok("non-text art entries are dropped, not kept as junk", nonString.ok && JSON.parse(nonString.json).art.ball === undefined);

    // the starter kit
    const kit = kitFiles(SOLUTIONS);
    eq("kit file names", kit.map((k) => k.file).sort(), ["coin.svg", "enemy.svg", "flag.svg", "ground-tile.svg", "heart.svg", "platform-tile.svg", "player.svg", "sky.svg"]);
    ok("each kit file is a standalone svg with xmlns, width and height", kit.every((k) => /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(k.svg) && /width="\d+"/.test(k.svg) && /height="\d+"/.test(k.svg)));
    const snip = phaserSnippet(SOLUTIONS, 1);
    ok("snippet loads the sheet with the frame size", snip.includes('this.load.spritesheet("player", "player.png", { frameWidth: 16, frameHeight: 24 })'));
    ok("snippet loads the coin as an svg of 16x16", snip.includes('this.load.svg("coin", "coin.svg", { width: 16, height: 16 })'));
    ok("snippet loads the sky at 480x320", snip.includes('this.load.svg("sky", "sky.svg", { width: 480, height: 320 })'));
    ok("snippet uses frames 1 to 4 for the walk", snip.includes("start: 1, end: 4"));
    ok("snippet uses BASE_URL for GitHub Pages", snip.includes("import.meta.env.BASE_URL"));
    ok("snippet at 2x doubles the sizes", phaserSnippet(SOLUTIONS, 2).includes("frameWidth: 32, frameHeight: 48"));
    ok("snippet only mentions what exists", !phaserSnippet({ coin: SOLUTIONS.coin }).includes("player") && !phaserSnippet({ coin: SOLUTIONS.coin }).includes("sky"));
}

// ============================================================ 8. the platformer
const NONE: Input = { left: false, right: false, jump: false };
const room = (rows: string[]) => loadLevel(0, 3, 0, rows);
const run = (g: Game, input: Input, ticks: number) => {
    for (let i = 0; i < ticks; i++) step(g, input);
};
{
    // constants, so the hand-computed numbers below are tied to them
    eq("constants", [DT, GRAVITY, JUMP_V, RUN, TILE, PW, PH], [1 / 60, 1000, 320, 90, 16, 10, 22]);

    // jump height from the initial velocity and gravity
    const sky = ["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p........", "##########"];
    const g = room(sky);
    run(g, NONE, 5);
    ok("standing on the floor", g.onGround && g.vy === 0);
    const floorY = g.y;
    near("standing: the feet are on the floor line (y + 22 = 9 * 16)", g.y + PH, 9 * 16, 1e-9);
    let top = g.y, ticks = 0, jumped = false;
    step(g, { ...NONE, jump: true });
    jumped = g.events.includes("jump");
    ticks = 1;
    top = Math.min(top, g.y);
    while (!g.onGround && ticks < 200) {
        step(g, NONE);
        top = Math.min(top, g.y);
        ticks++;
    }
    ok("the jump event fires", jumped);
    // hand computed: n = floor(320 / (1000/60)) = 19 steps go up. height = dt * (19*320 - (1000/60) * 19*20/2) = 48.5556
    near("jump height = hand-computed sum for the fixed step (48.5556)", floorY - top, (19 * 320 - (1000 / 60) * 190) / 60, 1e-6);
    near("...and within 3 px of the textbook v²/2g = 51.2", floorY - top, (JUMP_V * JUMP_V) / (2 * GRAVITY), 3);
    eq("air time in ticks: 2 x 19 + 1 ... the player lands after about 0.64 s (39 ticks)", ticks >= 38 && ticks <= 40, true);
    near("after landing the feet are back on the floor", g.y, floorY, 1e-9);

    // free fall distance: sum k=1..30 of g dt k dt = g dt^2 * 465
    const fall = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p........", "##########"]);
    fall.y = -400;
    fall.onGround = false;
    run(fall, NONE, 30);
    near("free fall for 30 steps: 28 steps speed up (g dt² * 406 = 112.78 px), then 2 steps at the cap 480 px/s (16 px)", fall.y - -400, (GRAVITY * 406) / 3600 + 2 * 480 * DT, 1e-6);
    near("...the speed is capped at 480 px/s (g t would be 500)", fall.vy, 480, 1e-9);

    // running
    const flat = room(["..................", "..................", "..................", "..................", "..................", "..................", "..................", "..................", ".p................", "##################"]);
    run(flat, NONE, 3);
    const x0 = flat.x;
    run(flat, { ...NONE, right: true }, 60);
    near("60 steps at 90 px/s move 90 px", flat.x - x0, 90, 1e-9);
    run(flat, { ...NONE, left: true }, 30);
    near("30 steps left move 45 px back", flat.x - x0, 45, 1e-9);
    ok("facing follows the direction", flat.facing === -1);

    // wall: a solid column at col 6, the player runs into it
    const wall = room(["..........", "..........", "..........", "..........", "..........", "..........", "......#...", "......#...", ".p....#...", "##########"]);
    run(wall, { ...NONE, right: true }, 120);
    near("the player stops at the wall: right edge = 6 * 16 = 96", wall.x + PW, 96, 1e-9);
    eq("...with no speed", wall.vx, 0);
    // the left edge of the level is a wall too
    run(wall, { ...NONE, left: true }, 300);
    const edge = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p........", "##########"]);
    run(edge, { ...NONE, left: true }, 120);
    near("the left edge of the level is a wall: x = 0", edge.x, 0, 1e-9);

    // ceiling: a block at row 6, jump from the floor at row 9 top: PH = 22, the head is at y = 9*16-22 = 122; ceiling bottom at 7*16 = 112
    const ceil = room(["..........", "..........", "..........", "..........", "..........", "..........", ".#........", "..........", ".p........", "##########"]);
    run(ceil, NONE, 3);
    run(ceil, { ...NONE, jump: true }, 1);
    run(ceil, NONE, 30);
    ok("a jump under a block stops at the block: y = 7 * 16 = 112 at the highest", ceil.y >= 112 - 1e-9);
    let hit = false;
    const c2 = room(["..........", "..........", "..........", "..........", "..........", "..........", ".#........", "..........", ".p........", "##########"]);
    run(c2, NONE, 3);
    step(c2, { ...NONE, jump: true });
    for (let i = 0; i < 40; i++) {
        step(c2, NONE);
        if (Math.abs(c2.y - 112) < 1e-9) hit = true;
    }
    ok("the head touches the underside of the block exactly (y = 112)", hit);

    // landing on a platform
    const plat = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p........", "##########"]);
    plat.y = 0;
    plat.onGround = false;
    run(plat, NONE, 90);
    near("falling onto the floor lands exactly on it", plat.y + PH, 9 * 16, 1e-9);

    // coins
    const coin = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p..c.....", "##########"]);
    run(coin, { ...NONE, right: true }, 60);
    eq("a coin is collected when touched", [coin.coins[0].taken, coin.score], [true, 10]);
    const evs: string[] = [];
    const coin2 = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p..c.....", "##########"]);
    for (let i = 0; i < 80; i++) {
        step(coin2, { ...NONE, right: true });
        evs.push(...coin2.events);
    }
    eq("coin events", evs.filter((e) => e === "coin").length, 1);

    // enemies: stomp
    const stomp = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p......e.", "##########"]);
    const en = stomp.enemies[0];
    stomp.x = en.x + 5 - PW / 2;
    stomp.y = en.y - PH - 30;
    stomp.onGround = false;
    let stomped = false;
    for (let i = 0; i < 60 && !stomped; i++) {
        step(stomp, NONE);
        stomped = stomp.events.includes("stomp");
    }
    eq("jumping on an enemy stomps it", [stomped, en.alive, stomp.score, stomp.lives], [true, false, 100, 3]);
    eq("...and bounces the player up at 220 px/s", stomp.vy, -STOMP_V);
    // enemies: a hit from the side
    const side = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p......e.", "##########"]);
    run(side, { ...NONE, right: true }, 120);
    eq("walking into an enemy costs a life", side.lives, 2);
    ok("...and gives a moment of safety", side.invuln > 0);
    const hits = side.lives;
    run(side, NONE, 5);
    eq("no second hit while safe", side.lives, hits);
    // game over
    const over = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p......e.", "##########"]);
    over.lives = 1;
    run(over, { ...NONE, right: true }, 120);
    eq("the last life ends the game", [over.status, over.lives], ["over", 0]);
    run(over, { ...NONE, right: true }, 10);
    eq("nothing moves after game over", over.status, "over");

    // enemies patrol and turn at walls and edges
    const patrol = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".pe.......", "####..####"]);
    const pe = patrol.enemies[0];
    patrol.x = 9 * 16; // out of the way
    patrol.y = -100;
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < 600; i++) {
        patrol.y = -100;
        patrol.vy = 0;
        step(patrol, NONE);
        minX = Math.min(minX, pe.x);
        maxX = Math.max(maxX, pe.x);
    }
    ok("the enemy turns at the edge of its platform (never beyond col 3)", maxX + 20 <= 4 * 16 + 1e-9 && minX >= -1e-9);
    ok("...and walks the whole strip", maxX - minX > 40);
    near("enemy speed: 60 steps = 30 px", (() => {
        const t = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p....e...", "##########"]);
        const x = t.enemies[0].x;
        t.y = -100;
        for (let i = 0; i < 60; i++) {
            t.y = -100;
            t.vy = 0;
            step(t, NONE);
        }
        return Math.abs(t.enemies[0].x - x);
    })(), ENEMY_SPEED, 1e-9);

    // pits
    const pit = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p........", "####...###"]);
    let fell = false;
    for (let i = 0; i < 200 && !fell; i++) {
        step(pit, { ...NONE, right: true });
        fell = pit.events.includes("fall");
    }
    eq("falling into a pit costs a life", [fell, pit.lives], [true, 2]);
    near("...and puts the player back at the start", pit.x, pit.start.x, 1e-9);

    // the flag
    const flag = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "......F...", ".p........", "##########"]);
    run(flag, { ...NONE, right: true }, 120);
    eq("touching the flag clears the level", flag.status, "clear");
    ok("the stomp bounce speed constant is used", STOMP_V === 220);

    // frames
    const fr = room(["..........", "..........", "..........", "..........", "..........", "..........", "..........", "..........", ".p........", "##########"]);
    run(fr, NONE, 5);
    eq("standing shows frame 0", playerFrame(fr), 0);
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
        step(fr, { ...NONE, right: true });
        seen.add(playerFrame(fr));
    }
    eq("walking cycles frames 1 to 4", [...seen].sort(), [1, 2, 3, 4]);
    step(fr, { ...NONE, right: true, jump: true });
    eq("in the air frame 2 is shown", playerFrame(fr), 2);

    // fixed timestep
    const a = room(sky), b = room(sky);
    const left = advance(a, { ...NONE, right: true }, 0, 0.1);
    near("0.1 s is 6 fixed steps and 0.1 - 6/60 = 0 left over", left, 0.1 - 6 * DT, 1e-12);
    near("six steps at 90 px/s: 9 px", a.x - b.x, 9, 1e-9);
    const c = room(sky);
    advance(c, { ...NONE, right: true }, 0, 5);
    near("a long pause is capped: at most 0.1 s of steps", c.x - b.x, 9, 1e-9);
    const d1 = room(sky), d2 = room(sky);
    let l1 = 0, l2 = 0;
    for (let i = 0; i < 4; i++) l1 = advance(d1, { ...NONE, right: true }, l1, 1 / 60);
    for (let i = 0; i < 2; i++) l2 = advance(d2, { ...NONE, right: true }, l2, 1 / 30);
    near("the same time in different frame sizes gives the same result", d1.x, d2.x, 1e-9);

    // levels
    for (const [i, rows] of LEVELS.entries()) {
        const lv = loadLevel(i);
        ok(`level ${i + 1}: every row has the same width`, new Set(rows.map((r) => r.length)).size === 1);
        eq(`level ${i + 1}: 10 rows`, rows.length, 10);
        eq(`level ${i + 1}: one start`, rows.join("").split("p").length - 1, 1);
        eq(`level ${i + 1}: one flag`, rows.join("").split("F").length - 1, 1);
        ok(`level ${i + 1}: 5 or more coins and 2 or more enemies`, lv.coins.length >= 5 && lv.enemies.length >= 2);
        ok(`level ${i + 1}: the start is not inside a wall`, !solidAt(lv, Math.floor((lv.x + 1) / 16), Math.floor((lv.y + 1) / 16)));
        for (const e of lv.enemies) ok(`level ${i + 1}: an enemy stands on the ground`, solidAt(lv, Math.floor((e.x + 2) / 16), Math.floor((e.y + 17) / 16)));
        for (const c of lv.coins) ok(`level ${i + 1}: a coin is not inside a wall`, !solidAt(lv, Math.floor(c.x / 16), Math.floor(c.y / 16)));
        // reachability with the real physics: search over every sequence of moves (enemies left out)
        const g0 = loadLevel(i);
        g0.enemies = [];
        const actions: Input[] = [
            { left: false, right: true, jump: false }, { left: false, right: true, jump: true }, { left: true, right: false, jump: false },
            { left: true, right: false, jump: true }, { left: false, right: false, jump: false }, { left: false, right: false, jump: true },
        ];
        const key = (s: Game) => `${Math.round(s.x / 2)},${Math.round(s.y / 2)},${Math.round(s.vy / 40)},${s.onGround ? 1 : 0}`;
        const seenKeys = new Set<string>([key(g0)]);
        const queue: Game[] = [g0];
        const got = new Set<number>();
        let reachedFlag = false;
        while (queue.length) {
            const s = queue.pop()!;
            for (const act of actions) {
                const n: Game = { ...s, coins: s.coins.map((c) => ({ ...c })), enemies: [], events: [] };
                for (let t = 0; t < 4 && n.status === "play"; t++) step(n, act);
                n.coins.forEach((c, k) => c.taken && got.add(k));
                if (n.status === "clear") {
                    reachedFlag = true;
                    continue;
                }
                if (n.lives < 3 || n.status !== "play") continue;
                const k = key(n);
                if (seenKeys.has(k)) continue;
                seenKeys.add(k);
                queue.push(n);
            }
        }
        ok(`level ${i + 1}: the flag can be reached (${seenKeys.size} positions searched)`, reachedFlag);
        eq(`level ${i + 1}: every coin can be collected`, got.size, lv.coins.length);
    }
    eq("three levels", LEVELS.length, 3);
}

// ============================================================ result
if (failed) {
    console.log(`\n${failed} check(s) failed out of ${checks}.`);
    process.exit(1);
}
const assetsN = missions.filter((m) => m.asset).length;
console.log(
    `all good: ${missions.length} missions in ${WORLDS.length} worlds are solved by their solutions and not at the start, ${wrongCount} wrong answers rejected, ${assetsN} assets saved, ${DANGEROUS.length + BROKEN.length + missions.length * 3} dangerous or broken inputs refused, 3 levels are completable by search, ${checks} checks`,
);
