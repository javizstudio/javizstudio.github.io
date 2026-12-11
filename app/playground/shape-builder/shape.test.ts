// Checks Shape Builder: the geometry engine against independent truth (integer maths, brute force, textbook values),
// the cube nets against a rolling-die simulation and the known count of 11, and every level and practice question.
// Run with: npm run test:shape
import {
    angleAt, angleType, applyOps, cellsArea, cellsConnected, cellsFromRows, cellsPerimeter, classifyQuad, classifyTriangle, clockAngle, cellKey, foldNet, foldsToCube, interiorAngles, isProperPolygon, isRegular, isRight,
    isSymmetryLine, mirrorCells, missingInTriangle, missingOnLine, parseCell, perimeter, pickArea, pointAlong, pointInPolygon, polyArea, polyCells, polygonName, reflectInXAxis, reflectInYAxis, regularPolygon, rotate90, rotationalOrder, samePoints,
    sideLengths, signedArea, symmetryLines, translate, triangleFromAngles, turnToDegrees, type MoveOp, type Pt,
} from "./geometry";
import { LEVELS, WORLDS, solutionState, solved, startState, starsFor, type State } from "./levels";
import { PRACTICE_KINDS, makePractice, rng } from "./practice";
import { SOLIDS, countsOf, edgesOf, eulerEdges, project, type PolySolid } from "./solids";
import { SOUNDS } from "./sound";

let failed = 0;
let wrongRejected = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const close = (name: string, got: number, want: number, tol = 1e-6) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const P = (x: number, y: number): Pt => ({ x, y });
const rotatePts = (p: Pt[], deg: number, c = P(0, 0)): Pt[] => {
    const t = (deg * Math.PI) / 180;
    return p.map((q) => P(c.x + (q.x - c.x) * Math.cos(t) - (q.y - c.y) * Math.sin(t), c.y + (q.x - c.x) * Math.sin(t) + (q.y - c.y) * Math.cos(t)));
};

// ---------- quadrilateral families ----------
const SHAPES = {
    square: [P(0, 0), P(2, 0), P(2, 2), P(0, 2)],
    rectangle: [P(0, 0), P(4, 0), P(4, 2), P(0, 2)],
    rhombus: [P(2, 0), P(4, 3), P(2, 6), P(0, 3)],
    parallelogram: [P(0, 0), P(4, 0), P(5, 2), P(1, 2)],
    kite: [P(2, 0), P(3, 1), P(2, 4), P(1, 1)],
    trapezium: [P(0, 0), P(5, 0), P(4, 2), P(1, 2)],
    rightTrapezium: [P(0, 0), P(5, 0), P(3, 2), P(0, 2)],
    scalene: [P(0, 0), P(5, 0), P(4, 3), P(1, 1)],
};
{
    const names = (p: Pt[]) => classifyQuad(p).names.slice().sort();
    eq("a square is a square, rectangle, rhombus, parallelogram, kite and trapezium", names(SHAPES.square), ["kite", "parallelogram", "rectangle", "rhombus", "square", "trapezium"]);
    eq("a rectangle is a parallelogram and a trapezium but not a rhombus or kite", names(SHAPES.rectangle), ["parallelogram", "rectangle", "trapezium"]);
    eq("a rhombus is a parallelogram and a kite", names(SHAPES.rhombus), ["kite", "parallelogram", "rhombus", "trapezium"]);
    eq("a parallelogram", names(SHAPES.parallelogram), ["parallelogram", "trapezium"]);
    eq("a kite", names(SHAPES.kite), ["kite"]);
    eq("a trapezium", names(SHAPES.trapezium), ["trapezium"]);
    eq("a right trapezium", names(SHAPES.rightTrapezium), ["trapezium"]);
    eq("a scalene quad has no family", names(SHAPES.scalene), []);
    eq("best names", Object.values(SHAPES).map((p) => classifyQuad(p).best), ["square", "rectangle", "rhombus", "parallelogram", "kite", "trapezium", "trapezium", "quadrilateral"]);
    for (const deg of [10, 33, 45, 90, 137, 200, 271]) {
        eq(`a square turned ${deg}° is still a square`, classifyQuad(rotatePts(SHAPES.square, deg, P(1, 1))).best, "square");
        eq(`a rectangle turned ${deg}° is still a rectangle`, classifyQuad(rotatePts(SHAPES.rectangle, deg)).best, "rectangle");
        eq(`a kite turned ${deg}° is still a kite`, classifyQuad(rotatePts(SHAPES.kite, deg)).best, "kite");
    }
    eq("a dent is not a kite", classifyQuad([P(0, 0), P(2, 1), P(4, 0), P(2, 4)]).best, "dart");
    eq("a bow-tie is not a polygon", [isProperPolygon([P(0, 0), P(2, 2), P(2, 0), P(0, 2)]), classifyQuad([P(0, 0), P(2, 2), P(2, 0), P(0, 2)]).names.length], [false, 0]);
    eq("three points on a line are not a triangle", [isProperPolygon([P(0, 0), P(1, 1), P(2, 2)]), classifyTriangle([P(0, 0), P(1, 1), P(2, 2)])], [false, null]);
    eq("a square with a corner on a side is rejected", isProperPolygon([P(0, 0), P(2, 0), P(4, 0), P(4, 2), P(0, 2)]), false);

    // Fuzz: random grid quadrilaterals against an independent whole-number test.
    const r = rng(7);
    let checked = 0;
    for (let i = 0; i < 30000; i++) {
        const q = Array.from({ length: 4 }, () => P(Math.floor(r() * 5), Math.floor(r() * 5)));
        const e = q.map((v, k) => [q[(k + 1) % 4].x - v.x, q[(k + 1) % 4].y - v.y]);
        const cr = e.map((v, k) => v[0] * e[(k + 1) % 4][1] - v[1] * e[(k + 1) % 4][0]);
        const convex = cr.every((c) => c > 0) || cr.every((c) => c < 0);
        const got = classifyQuad(q).names;
        if (!convex) {
            if (got.length) fail("fuzz: only convex shapes get a family", JSON.stringify(q));
            continue;
        }
        checked++;
        const l2 = e.map((v) => v[0] * v[0] + v[1] * v[1]);
        const right = e.every((v, k) => v[0] * e[(k + 1) % 4][0] + v[1] * e[(k + 1) % 4][1] === 0);
        const rhombus = l2.every((x) => x === l2[0]);
        const par = (a: number, b: number) => e[a][0] * e[b][1] - e[a][1] * e[b][0] === 0;
        const want = new Set<string>();
        if (right && rhombus) want.add("square");
        if (right) want.add("rectangle");
        if (rhombus) want.add("rhombus");
        if (par(0, 2) && par(1, 3)) want.add("parallelogram");
        if ((l2[0] === l2[1] && l2[2] === l2[3]) || (l2[1] === l2[2] && l2[3] === l2[0])) want.add("kite");
        if (par(0, 2) || par(1, 3)) want.add("trapezium");
        if (JSON.stringify([...want].sort()) !== JSON.stringify([...got].sort())) fail("fuzz: quadrilateral families agree with whole-number maths", JSON.stringify(q));
    }
    eq("the fuzz covered plenty of convex quads", checked > 3000, true);
}
// ---------- triangles ----------
{
    const t = (p: Pt[]) => classifyTriangle(p);
    eq("3-4-5 is scalene and right", t([P(0, 0), P(3, 0), P(0, 4)]), { bySides: "scalene", byAngles: "right" });
    eq("equilateral", t(regularPolygon(3, 1)), { bySides: "equilateral", byAngles: "acute" });
    eq("isosceles acute", t([P(0, 0), P(4, 0), P(2, 3)]), { bySides: "isosceles", byAngles: "acute" });
    eq("isosceles right", t([P(0, 0), P(2, 0), P(0, 2)]), { bySides: "isosceles", byAngles: "right" });
    eq("obtuse", t([P(0, 0), P(6, 0), P(1, 1)]), { bySides: "scalene", byAngles: "obtuse" });
}
// ---------- polygon names, regular polygons ----------
{
    eq("names", [3, 4, 5, 6, 7, 8, 9, 10].map(polygonName), ["triangle", "quadrilateral", "pentagon", "hexagon", "heptagon", "octagon", "nonagon", "decagon"]);
    for (let n = 3; n <= 12; n++) {
        const p = regularPolygon(n, 3, 17);
        eq(`regular ${n}-gon is regular`, isRegular(p), true);
        close(`regular ${n}-gon inside angles`, interiorAngles(p)[0], ((n - 2) * 180) / n, 1e-9);
        close(`regular ${n}-gon perimeter = 2 n r sin(π/n)`, perimeter(p), 2 * n * 3 * Math.sin(Math.PI / n), 1e-9);
        close(`regular ${n}-gon area = ½ n r² sin(2π/n)`, polyArea(p), 0.5 * n * 9 * Math.sin((2 * Math.PI) / n), 1e-9);
        eq(`regular ${n}-gon has ${n} lines of symmetry`, symmetryLines(p).length, n);
        eq(`regular ${n}-gon has rotational order ${n}`, rotationalOrder(p), n);
    }
    eq("a rectangle is not regular", isRegular(SHAPES.rectangle), false);
    eq("a rhombus is not regular", isRegular(SHAPES.rhombus), false);
    eq("a square is regular", isRegular(SHAPES.square), true);
    eq("a stretched hexagon is not regular", isRegular(regularPolygon(6, 1).map((q) => P(q.x * 2, q.y))), false);
}
// ---------- angles ----------
{
    close("a right angle", angleAt(P(1, 0), P(0, 0), P(0, 1)), 90, 1e-9);
    close("a straight angle", angleAt(P(-1, 0), P(0, 0), P(1, 0)), 180, 1e-9);
    close("45°", angleAt(P(1, 0), P(0, 0), P(1, 1)), 45, 1e-9);
    close("60° in an equilateral triangle", interiorAngles(regularPolygon(3, 1))[1], 60, 1e-9);
    eq("right test", [isRight(90), isRight(89.9), isRight(90.5)], [true, false, false]);
    eq("angle types", [10, 89, 90, 91, 179, 180, 181, 359, 360].map(angleType), ["acute", "acute", "right", "obtuse", "obtuse", "straight", "reflex", "reflex", "full turn"]);
    eq("a 0° angle", angleType(0), "zero");
    eq("turns", [turnToDegrees(1, 4), turnToDegrees(1, 2), turnToDegrees(3, 4), turnToDegrees(1, 1)], [90, 180, 270, 360]);
    eq("on a line", [missingOnLine([65]), missingOnLine([30, 50]), missingOnLine([90])], [115, 100, 90]);
    eq("in a triangle", [missingInTriangle([50, 60]), missingInTriangle([90, 45]), missingInTriangle([60, 60])], [70, 45, 60]);
    // textbook clock angles
    eq("clocks", [[3, 0], [6, 0], [12, 0], [4, 0], [9, 0], [1, 0], [3, 30], [12, 30], [6, 30], [2, 0]].map(([h, m]) => clockAngle(h, m)), [90, 180, 0, 120, 90, 30, 75, 165, 15, 60]);
    // The angles of a random triangle on a grid always add up to 180° and those of an n-gon to (n − 2) × 180°.
    const r = rng(11);
    let tri = 0;
    for (let i = 0; i < 400; i++) {
        const p = Array.from({ length: 3 }, () => P(Math.floor(r() * 9), Math.floor(r() * 9)));
        if (!isProperPolygon(p)) continue;
        tri++;
        close("triangle angles add to 180", interiorAngles(p).reduce((a, b) => a + b, 0), 180, 1e-7);
        const [a, b, c] = interiorAngles(p);
        close("missing angle gives the third", missingInTriangle([a, b]), c, 1e-7);
    }
    eq("random triangles tested", tri > 250, true);
    for (const p of [[P(0, 0), P(4, 0), P(4, 3), P(0, 3)], [P(0, 0), P(2, 1), P(4, 0), P(2, 4)], [P(0, 0), P(4, 0), P(5, 2), P(3, 4), P(1, 3)]]) close("n-gon angle sum (also with a dent)", interiorAngles(p).reduce((a, b) => a + b, 0), (p.length - 2) * 180, 1e-7);
    eq("a dent gives a reflex inside angle", interiorAngles([P(0, 0), P(2, 1), P(4, 0), P(2, 4)]).some((a) => a > 180), true);
    const tf = triangleFromAngles(50, 60, 70);
    eq("a triangle built from its angles has those angles", interiorAngles(tf).map((a) => Math.round(a)).sort(), [50, 60, 70]);
}
// ---------- symmetry ----------
{
    const lines = (p: Pt[]) => symmetryLines(p).length;
    const table: [string, Pt[], number, number][] = [
        ["square", SHAPES.square, 4, 4],
        ["rectangle", SHAPES.rectangle, 2, 2],
        ["rhombus", SHAPES.rhombus, 2, 2],
        ["parallelogram", SHAPES.parallelogram, 0, 2],
        ["kite", SHAPES.kite, 1, 1],
        ["isosceles trapezium", SHAPES.trapezium, 1, 1],
        ["right trapezium", SHAPES.rightTrapezium, 0, 1],
        ["scalene triangle", [P(0, 0), P(4, 0), P(1, 3)], 0, 1],
        ["isosceles triangle", [P(0, 0), P(4, 0), P(2, 5)], 1, 1],
        ["a dart", [P(0, 0), P(2, 1), P(4, 0), P(2, 4)], 1, 1],
        ["an L shape", [P(0, 0), P(4, 0), P(4, 1), P(1, 1), P(1, 4), P(0, 4)], 1, 1],
        ["a plus sign", [P(1, 0), P(2, 0), P(2, 1), P(3, 1), P(3, 2), P(2, 2), P(2, 3), P(1, 3), P(1, 2), P(0, 2), P(0, 1), P(1, 1)], 4, 4],
        ["an S shape", [P(0, 0), P(2, 0), P(2, 1), P(3, 1), P(3, 2), P(1, 2), P(1, 1), P(0, 1)], 0, 2],
    ];
    for (const [name, p, wantLines, wantRot] of table) {
        eq(`${name}: lines of symmetry`, lines(p), wantLines);
        eq(`${name}: rotational order`, rotationalOrder(p), wantRot);
        // brute force: try a line every 0.5° through the middle
        let brute = 0;
        for (let d = 0; d < 180; d += 0.5) if (isSymmetryLine(p, d)) brute++;
        // every real line is found by the sweep (it hits angles that are multiples of 0.5° only, so shapes with other angles are skipped)
        if (["square", "rectangle", "rhombus"].includes(name)) eq(`${name}: brute-force sweep agrees`, brute, wantLines);
    }
    eq("rectangle lines are horizontal and vertical", symmetryLines(SHAPES.rectangle).map((d) => Math.round(d)), [0, 90]);
    eq("a diagonal is not a line of symmetry of a rectangle", [isSymmetryLine(SHAPES.rectangle, 45), isSymmetryLine(SHAPES.rectangle, 0), isSymmetryLine(SHAPES.rectangle, 90), isSymmetryLine(SHAPES.rectangle, 30)], [false, true, true, false]);
    eq("a square's diagonals are lines", [isSymmetryLine(SHAPES.square, 45), isSymmetryLine(SHAPES.square, 135)], [true, true]);
    eq("hexagon lines every 30°", symmetryLines(regularPolygon(6, 1)).map((d) => Math.round(d)), [0, 30, 60, 90, 120, 150]);
    // Mirror pictures
    eq("mirror across a vertical mirror", mirrorCells(["0,0", "1,2"], 6, "v"), ["5,0", "4,2"]);
    eq("mirror across a flat mirror", mirrorCells(["0,0", "1,2"], 6, "h"), ["0,5", "1,3"]);
    const m = ["0,1", "2,3", "1,1"];
    eq("mirroring twice gives the same picture back", mirrorCells(mirrorCells(m, 6, "v"), 6, "v"), m);
}
// ---------- perimeter and area ----------
{
    close("3-4-5 perimeter", perimeter([P(0, 0), P(3, 0), P(0, 4)]), 12);
    eq("side lengths of a 3 by 2 rectangle", sideLengths([P(0, 0), P(3, 0), P(3, 2), P(0, 2)]), [3, 2, 3, 2]);
    close("shoelace: 3 by 2 rectangle", polyArea([P(0, 0), P(3, 0), P(3, 2), P(0, 2)]), 6);
    close("shoelace: triangle is half a rectangle", polyArea([P(0, 0), P(6, 0), P(0, 4)]), 12);
    eq("signed area turns negative when the corners go the other way", [signedArea([P(0, 0), P(1, 0), P(1, 1), P(0, 1)]), signedArea([P(0, 0), P(0, 1), P(1, 1), P(1, 0)])], [1, -1]);
    // shoelace against counting unit squares, rectilinear shapes
    const rects: Pt[][] = [[P(0, 0), P(4, 0), P(4, 1), P(2, 1), P(2, 3), P(0, 3)], [P(0, 0), P(3, 0), P(3, 2), P(0, 2)], [P(1, 1), P(5, 1), P(5, 2), P(4, 2), P(4, 4), P(1, 4)], [P(0, 0), P(5, 0), P(5, 5), P(0, 5)]];
    for (const p of rects) {
        eq(`counting squares matches shoelace for area ${polyArea(p)}`, polyCells(p).length, polyArea(p));
        eq("Pick's theorem matches too", pickArea(p), polyArea(p));
        eq("unit squares in the polygon are not repeated", new Set(polyCells(p)).size, polyCells(p).length);
    }
    // random simple lattice polygons: shoelace against Pick's theorem and against a fine sample
    const r = rng(5);
    let polys = 0;
    for (let i = 0; i < 600 && polys < 120; i++) {
        const n = 3 + Math.floor(r() * 4);
        const c = P(5, 5);
        const pts = Array.from({ length: n }, () => P(Math.floor(r() * 11), Math.floor(r() * 11))).sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
        if (!isProperPolygon(pts)) continue;
        polys++;
        close("shoelace = Pick's theorem on a random lattice polygon", polyArea(pts), pickArea(pts), 1e-9);
        let fine = 0;
        const k = 8;
        for (let y = 0; y < 11 * k; y++) for (let x = 0; x < 11 * k; x++) if (pointInPolygon(P((x + 0.5) / k, (y + 0.5) / k), pts)) fine++;
        if (Math.abs(fine / (k * k) - polyArea(pts)) > 0.05 * Math.max(4, polyArea(pts))) fail("shoelace agrees with fine sampling", JSON.stringify(pts));
    }
    eq("many random lattice polygons were tested", polys >= 100, true);
    close("regular hexagon area, 3√3/2 r²", polyArea(regularPolygon(6, 2)), (3 * Math.sqrt(3) / 2) * 4, 1e-9);
    // tiles
    const block = (c: number, rw: number) => cellsFromRows(Array.from({ length: rw }, () => "#".repeat(c)));
    eq("tiles: 3 by 4 has perimeter 14", [cellsArea(block(4, 3)), cellsPerimeter(block(4, 3))], [12, 14]);
    eq("tiles: 2 by 6 has perimeter 16", [cellsArea(block(6, 2)), cellsPerimeter(block(6, 2))], [12, 16]);
    eq("tiles: 1 by 12 has perimeter 26", [cellsArea(block(12, 1)), cellsPerimeter(block(12, 1))], [12, 26]);
    eq("tiles: a fat L (4 on top, 2 below twice) has area 8 and perimeter 14", [cellsArea(cellsFromRows(["####", "##..", "##.."])), cellsPerimeter(cellsFromRows(["####", "##..", "##.."]))], [8, 14]);
    const lPoly = [P(0, 0), P(4, 0), P(4, 1), P(2, 1), P(2, 3), P(0, 3)];
    eq("tiles agree with the outline of the same L shape", [cellsPerimeter(polyCells(lPoly)), cellsArea(polyCells(lPoly))], [perimeter(lPoly), polyArea(lPoly)]);
    // random polyominoes: perimeter = 4 × tiles − 2 × touching pairs
    for (let i = 0; i < 200; i++) {
        const cells = new Set<string>(["0,0"]);
        while (cells.size < 3 + Math.floor(r() * 8)) {
            const { x, y } = parseCell([...cells][Math.floor(r() * cells.size)]);
            const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)];
            cells.add(cellKey(x + dx, y + dy));
        }
        const list = [...cells];
        let pairs = 0;
        for (const a of list) for (const b of list) {
            const pa = parseCell(a);
            const pb = parseCell(b);
            if (Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y) === 1) pairs++;
        }
        pairs /= 2;
        eq("polyomino perimeter = 4n − 2 × touching pairs", cellsPerimeter(list), 4 * list.length - 2 * pairs);
        eq("a grown polyomino is connected", cellsConnected(list), true);
    }
    eq("two separate tiles are not connected", cellsConnected(["0,0", "2,0"]), false);
    // walking round the outline
    const walkPoly = [P(0, 0), P(4, 0), P(4, 1), P(2, 1), P(2, 3), P(0, 3)];
    eq("walking 0 steps and a whole lap is the start", [pointAlong(walkPoly, 0), pointAlong(walkPoly, 14)], [P(0, 0), P(0, 0)]);
    eq("walking 5 steps", pointAlong(walkPoly, 5), P(4, 1));
    eq("walking 7 steps", pointAlong(walkPoly, 7), P(2, 1));
}
// ---------- moves ----------
{
    const tri = [P(1, 1), P(4, 1), P(1, 3)];
    eq("slide", translate(tri, 3, 2), [P(4, 3), P(7, 3), P(4, 5)]);
    eq("flip in the y-axis", reflectInYAxis(tri), [P(-1, 1), P(-4, 1), P(-1, 3)]);
    eq("flip in the x-axis", reflectInXAxis(tri), [P(1, -1), P(4, -1), P(1, -3)]);
    eq("a clockwise quarter turn sends (1,0) to (0,-1)", rotate90([P(1, 0)], P(0, 0), true), [P(0, -1)]);
    eq("an anticlockwise quarter turn sends (1,0) to (0,1)", rotate90([P(1, 0)], P(0, 0), false), [P(0, 1)]);
    eq("clockwise turn of a triangle", rotate90(tri, P(0, 0), true), [P(1, -1), P(1, -4), P(3, -1)]);
    // against cos and sin
    for (const p of tri) {
        const a = rotatePts([p], -90)[0];
        const b = rotate90([p], P(0, 0), true)[0];
        close("quarter turn agrees with cos/sin (x)", b.x, a.x, 1e-9);
        close("quarter turn agrees with cos/sin (y)", b.y, a.y, 1e-9);
    }
    eq("four quarter turns bring it home", samePoints(rotate90(rotate90(rotate90(rotate90(tri, P(2, 3), true), P(2, 3), true), P(2, 3), true), P(2, 3), true), tri), true);
    eq("clockwise then anticlockwise is nothing", samePoints(rotate90(rotate90(tri, P(1, 1), true), P(1, 1), false), tri), true);
    eq("two flips bring it home", samePoints(reflectInYAxis(reflectInYAxis(tri)), tri), true);
    eq("a half turn is flipping both ways", samePoints(rotate90(rotate90(tri, P(0, 0), true), P(0, 0), true), reflectInXAxis(reflectInYAxis(tri))), true);
    eq("the turn point stays still", rotate90([P(2, 3)], P(2, 3), true), [P(2, 3)]);
    for (const f of [(p: Pt[]) => translate(p, 2, -3), reflectInXAxis, reflectInYAxis, (p: Pt[]) => rotate90(p, P(0, 0), true)]) {
        close("moves keep the area", polyArea(f(tri)), polyArea(tri), 1e-9);
        close("moves keep the perimeter", perimeter(f(tri)), perimeter(tri), 1e-9);
    }
    eq("applyOps", applyOps(tri, ["R", "R", "R", "U", "U"] as MoveOp[]), translate(tri, 3, 2));
    eq("a flip is the opposite way round", polyArea(tri) > 0 && signedArea(reflectInYAxis(tri)) === -signedArea(tri), true);
}
// ---------- cube nets ----------
{
    // all hexominoes, by growing squares one at a time
    const norm = (cells: string[]) => {
        const ps = cells.map(parseCell);
        const mx = Math.min(...ps.map((p) => p.x));
        const my = Math.min(...ps.map((p) => p.y));
        return ps.map((p) => cellKey(p.x - mx, p.y - my)).sort();
    };
    const orientations = (cells: string[]) => {
        const ps = cells.map(parseCell);
        const out: string[][] = [];
        for (let f = 0; f < 2; f++) {
            let cur = ps.map((p) => ({ x: f ? -p.x : p.x, y: p.y }));
            for (let k = 0; k < 4; k++) {
                out.push(norm(cur.map((p) => cellKey(p.x, p.y))));
                cur = cur.map((p) => ({ x: -p.y, y: p.x }));
            }
        }
        return out;
    };
    const canon = (cells: string[]) => orientations(cells).map((o) => o.join(";")).sort()[0];
    let fixed = new Map<string, string[]>([["0,0", ["0,0"]]]);
    for (let size = 2; size <= 6; size++) {
        const next = new Map<string, string[]>();
        for (const cells of fixed.values()) {
            for (const k of cells) {
                const { x, y } = parseCell(k);
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const m = cellKey(x + dx, y + dy);
                    if (cells.includes(m)) continue;
                    const n = norm([...cells, m]);
                    next.set(n.join(";"), n);
                }
            }
        }
        fixed = next;
    }
    eq("there are 216 fixed hexominoes", fixed.size, 216);
    const free = new Map<string, string[]>();
    for (const cells of fixed.values()) free.set(canon(cells), cells);
    eq("there are 35 free hexominoes", free.size, 35);

    // a rolling die, as a second opinion: a net is good when the 6 squares touch 6 different faces on every path
    const roll = (d: number[], dx: number, dy: number): number[] => {
        const [bottom, top, north, south, east, west] = d;
        if (dx === 1) return [east, west, north, south, top, bottom];
        if (dx === -1) return [west, east, north, south, bottom, top];
        if (dy === -1) return [north, south, top, bottom, east, west];
        return [south, north, bottom, top, east, west];
    };
    const rolls = (cells: string[]): boolean => {
        const set = new Set(cells);
        const faceAt = new Map<string, number>();
        const seen = new Set<string>();
        const todo: [string, number[]][] = [[cells[0], [0, 1, 2, 3, 4, 5]]];
        while (todo.length) {
            const [k, d] = todo.pop()!;
            const id = `${k}|${d.join("")}`;
            if (seen.has(id)) continue;
            seen.add(id);
            if (faceAt.has(k) && faceAt.get(k) !== d[0]) return false;
            faceAt.set(k, d[0]);
            const { x, y } = parseCell(k);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (set.has(cellKey(x + dx, y + dy))) todo.push([cellKey(x + dx, y + dy), roll(d, dx, dy)]);
        }
        return new Set(faceAt.values()).size === 6;
    };
    let nets = 0;
    let nonNets = 0;
    let fixedNets = 0;
    for (const cells of fixed.values()) {
        const a = foldsToCube(cells);
        const b = rolls(cells);
        if (a !== b) fail("folding and rolling agree on every hexomino", cells.join(" "));
        if (a) fixedNets++;
    }
    for (const cells of free.values()) {
        const ok = foldsToCube(cells);
        if (ok) nets++;
        else {
            nonNets++;
            wrongRejected++;
        }
        // flipping or turning the picture never changes the answer
        for (const o of orientations(cells)) if (foldsToCube(o) !== ok) fail("turning or flipping a net does not change the answer", o.join(" "));
        if (cells.length !== 6) fail("hexominoes have 6 squares", "");
        // facts that can be checked by eye
        const set = new Set(cells);
        const hasBlock = cells.some((k) => { const { x, y } = parseCell(k); return set.has(cellKey(x + 1, y)) && set.has(cellKey(x, y + 1)) && set.has(cellKey(x + 1, y + 1)); });
        if (hasBlock && ok) fail("a 2 by 2 block never folds into a cube", cells.join(" "));
        const longRow = cells.some((k) => [0, 1, 2, 3, 4].every((i) => set.has(cellKey(parseCell(k).x + i, parseCell(k).y)) || set.has(cellKey(parseCell(k).x, parseCell(k).y + i))));
        if (longRow && ok) fail("5 in a row never folds into a cube", cells.join(" "));
    }
    eq("exactly 11 of the 35 hexominoes fold into a cube", nets, 11);
    eq("the other 24 are rejected", nonNets, 24);
    eq("64 of the 216 fixed pictures are cube nets (11 shapes, counting turns and flips; the rolling die gives the same)", fixedNets, 64);
    // not hexominoes
    eq("5 squares", foldsToCube(cellsFromRows([".#..", "####"])), false);
    eq("7 squares", foldsToCube(cellsFromRows([".#..", "####", ".##."])), false);
    eq("6 squares that are not joined", foldsToCube(["0,0", "1,0", "2,0", "5,5", "6,5", "7,5"]), false);
    eq("6 squares touching only at a corner", foldsToCube(["0,0", "1,0", "2,0", "3,1", "4,1", "5,1"]), false);
    eq("a repeated square", foldsToCube(["0,0", "0,0", "1,0", "2,0", "3,0", "1,1"]), false);
    eq("a row of six", foldsToCube(cellsFromRows(["######"])), false);
    eq("2 by 3 block", foldsToCube(cellsFromRows(["###", "###"])), false);
    eq("5 in a row and one more", foldsToCube(cellsFromRows(["#####", "#...."])), false);
    eq("a column of 4 with two squares on one side", foldsToCube(cellsFromRows(["#.", "#.", "##", "##"])), false);
    wrongRejected += 9;
    // the named nets
    eq("the cross folds", foldsToCube(cellsFromRows([".#..", "####", ".#.."])), true);
    eq("the staircase folds", foldsToCube(cellsFromRows(["##..", ".##.", "..##"])), true);
    eq("two rows of three, shifted by two, fold", foldsToCube(cellsFromRows(["###..", "..###"])), true);
    eq("the column of 4 with one square each side is the cross", foldsToCube(cellsFromRows([".#.", "###", ".#.", ".#."])), true);
    // folding picture
    const flat = foldNet(cellsFromRows([".#..", "####", ".#.."]), 0).faces;
    eq("flat net lies on the table", flat.every((f) => f.every((p) => Math.abs(p.z) < 1e-12)), true);
    const half = foldNet(cellsFromRows([".#..", "####", ".#.."]), 0.5).faces;
    eq("half way folded, some squares are in the air", half.some((f) => f.some((p) => p.z > 0.1)), true);
    const full = foldNet(cellsFromRows([".#..", "####", ".#.."]), 1).faces;
    const xs = full.flatMap((f) => f.map((p) => p.x));
    const ys = full.flatMap((f) => f.map((p) => p.y));
    const zs = full.flatMap((f) => f.map((p) => p.z));
    eq("fully folded, every corner is a corner of one 1 × 1 × 1 box", [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), Math.max(...zs) - Math.min(...zs)].map((v) => Math.round(v * 1e6) / 1e6), [1, 1, 1]);
    const corner = new Set(full.flatMap((f) => f.map((p) => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)},${Math.round(p.z * 1e6)}`)));
    eq("a folded cube has 8 different corners", corner.size, 8);
}
// ---------- 3D solids ----------
{
    const poly = SOLIDS.filter((s): s is PolySolid => s.type === "poly");
    for (const s of poly) {
        const c = countsOf(s);
        eq(`Euler V − E + F = 2 for the ${s.name}`, c.vertices - c.edges + c.faces, 2);
        eq(`${s.name}: every edge belongs to exactly 2 faces`, edgesOf(s).every(([a, b]) => s.faces.filter((f) => f.some((v, i) => (v === a && f[(i + 1) % f.length] === b) || (v === b && f[(i + 1) % f.length] === a))).length === 2), true);
        eq(`${s.name}: E = V + F − 2`, eulerEdges(c.vertices, c.faces), c.edges);
    }
    const want: Record<string, [number, number, number]> = { cube: [6, 12, 8], cuboid: [6, 12, 8], "tri-prism": [5, 9, 6], "pent-prism": [7, 15, 10], "sq-pyramid": [5, 8, 5], tetra: [4, 6, 4] };
    for (const [id, [f, e, v]] of Object.entries(want)) eq(`${id} faces, edges, vertices`, (({ faces, edges, vertices }) => [faces, edges, vertices])(countsOf(SOLIDS.find((s) => s.id === id)!)), [f, e, v]);
    eq("cylinder", countsOf(SOLIDS.find((s) => s.id === "cylinder")!), { faces: 3, edges: 2, vertices: 0 });
    eq("cone", countsOf(SOLIDS.find((s) => s.id === "cone")!), { faces: 2, edges: 1, vertices: 1 });
    eq("sphere", countsOf(SOLIDS.find((s) => s.id === "sphere")!), { faces: 1, edges: 0, vertices: 0 });
    const cube = poly.find((s) => s.id === "cube")!;
    eq("each cube face is a square (4 corners)", cube.faces.every((f) => f.length === 4), true);
    const sideOf = (a: number, b: number) => Math.hypot(cube.verts[a].x - cube.verts[b].x, cube.verts[a].y - cube.verts[b].y, cube.verts[a].z - cube.verts[b].z);
    eq("all 12 cube edges are the same length", new Set(edgesOf(cube).map(([a, b]) => sideOf(a, b).toFixed(6))).size, 1);
    const p0 = project({ x: 1, y: 0, z: 0 }, 0, 0);
    close("looking straight on keeps x", p0.x, 1, 1e-12);
    eq("turning a quarter moves x to depth", Math.abs(project({ x: 1, y: 0, z: 0 }, Math.PI / 2, 0).z) > 0.99 || Math.abs(project({ x: 1, y: 0, z: 0 }, Math.PI / 2, 0).x) < 1e-9, true);
}
// ---------- sounds ----------
{
    for (const [name, notes] of Object.entries(SOUNDS)) {
        eq(`sound ${name} is short`, notes.every(([, s, l]) => s + l < 0.6), true);
        eq(`sound ${name} is quiet`, notes.every(([, , , , v]) => v <= 0.1), true);
    }
}

// ---------- the levels ----------
const ids = LEVELS.map((l) => l.id);
eq("level ids are unique", new Set(ids).size, ids.length);
eq("there are at least 30 levels", LEVELS.length >= 30, true);
eq("every world has levels", WORLDS.every((_, w) => LEVELS.some((l) => l.world === w)), true);
eq("levels are in world order", LEVELS.every((l, i) => i === 0 || l.world >= LEVELS[i - 1].world), true);
eq("stars", [starsFor(0), starsFor(1), starsFor(2), starsFor(3), starsFor(9)], [3, 2, 2, 1, 1]);

const reject = (where: string, l: (typeof LEVELS)[number], s: State) => {
    if (solved(l, s)) fail(where, "a wrong answer was accepted");
    else wrongRejected++;
};
const WRONG_SHAPES: Record<string, Pt[][]> = {
    "sp-square": [[P(1, 2), P(4, 2), P(4, 4), P(1, 4)], [P(1, 5), P(4, 5), P(5, 3), P(2, 3)], [P(2, 1), P(4, 3), P(2, 5), P(0, 3)].map((p) => P(p.x, p.y)).slice(0, 3), [P(0, 0), P(3, 0), P(3, 3), P(1, 3)]],
    "sp-rect": [[P(2, 2), P(4, 2), P(4, 4), P(2, 4)], [P(1, 5), P(4, 5), P(5, 3), P(2, 3)], [P(1, 1), P(5, 1), P(4, 3), P(2, 3)]],
    "sp-righttri": [[P(2, 5), P(6, 5), P(4, 2)], [P(1, 1), P(7, 1), P(3, 2)], [P(1, 1), P(1, 4), P(1, 6)]],
    "sp-para": [[P(1, 2), P(4, 2), P(4, 4), P(1, 4)], [P(1, 5), P(6, 5), P(5, 3), P(2, 3)], [P(2, 2), P(4, 2), P(4, 4), P(2, 4)], [P(0, 0), P(3, 0), P(4, 2), P(0, 2)]],
    "sp-trap": [[P(1, 5), P(4, 5), P(5, 3), P(2, 3)], [P(1, 2), P(4, 2), P(4, 4), P(1, 4)], [P(0, 0), P(3, 1), P(4, 4), P(0, 3)]],
    "sp-kite": [[P(2, 2), P(4, 2), P(4, 4), P(2, 4)], [P(4, 1), P(6, 4), P(4, 7), P(2, 4)], [P(1, 2), P(4, 2), P(4, 4), P(1, 4)], [P(1, 5), P(4, 5), P(5, 3), P(2, 3)]],
};
for (const l of LEVELS) {
    const where = `level ${l.id}`;
    for (const f of ["title", "story", "goal", "hint", "learned"] as const) if (!l[f] || l[f].length < 4) fail(where, `missing ${f}`);
    eq(`${where}: solution is accepted`, solved(l, solutionState(l)), true);
    eq(`${where}: the starting state is not solved`, solved(l, startState(l)), false);
    wrongRejected += solved(l, startState(l)) ? 0 : 1;
    if (l.kind === "choice") {
        eq(`${where}: three different options`, new Set(l.options).size, 3);
        eq(`${where}: answer is one of them`, l.answer >= 0 && l.answer < 3, true);
        l.options.forEach((_, i) => i !== l.answer && reject(where, l, { k: "choice", pick: i }));
    }
    if (l.kind === "build") {
        eq(`${where}: solution has ${l.corners} corners`, l.solution.length, l.corners);
        eq(`${where}: solution is a proper polygon`, isProperPolygon(l.solution), true);
        eq(`${where}: all corners are on the 8 by 8 board`, [...l.solution, ...l.start].every((p) => Number.isInteger(p.x) && Number.isInteger(p.y) && p.x >= 0 && p.x <= 8 && p.y >= 0 && p.y <= 8), true);
        eq(`${where}: start has the right number of corners`, l.start.length, l.corners);
        for (const w of WRONG_SHAPES[l.id] ?? []) reject(where, l, { k: "build", pts: w });
        reject(where, l, { k: "build", pts: l.solution.slice(0, l.corners - 1) });
    }
    if (l.kind === "angle") {
        for (const d of [l.solution + 90, l.solution - 85, l.start, 360 - l.solution, 0]) if (d !== l.solution && !l.ok(d)) reject(where, l, { k: "angle", deg: d });
        const sol = l.solution;
        eq(`${where}: the answer is a multiple of 5° so the arm can land on it`, sol % 5, 0);
    }
    if (l.kind === "lines") {
        const truth = l.cands.map((a) => isSymmetryLine(l.shape, a));
        eq(`${where}: has real and false lines`, [truth.some(Boolean), truth.some((t) => !t)], [true, true]);
        truth.forEach((_, i) => reject(where, l, { k: "lines", on: truth.map((t, j) => (i === j ? !t : t)) }));
        eq(`${where}: line count agrees with the engine`, truth.filter(Boolean).length, symmetryLines(l.shape).filter((d) => l.cands.some((c) => Math.abs(c - d) < 1e-6)).length);
    }
    if (l.kind === "mirror") {
        const want = mirrorCells(l.fixed, l.n, l.axis);
        eq(`${where}: the painted half is only on one side`, l.fixed.every((k) => (l.axis === "v" ? parseCell(k).x < l.n / 2 : parseCell(k).y < l.n / 2)), true);
        reject(where, l, { k: "cells", cells: want.slice(1) });
        reject(where, l, { k: "cells", cells: [...want, ...Array.from({ length: l.n * l.n }, (_, i) => cellKey(i % l.n, Math.floor(i / l.n))).filter((c) => !want.includes(c) && !l.fixed.includes(c) && (l.axis === "v" ? parseCell(c).x >= l.n / 2 : parseCell(c).y >= l.n / 2)).slice(0, 1)] });
        reject(where, l, { k: "cells", cells: l.fixed.map((k) => cellKey(parseCell(k).x + (l.axis === "v" ? l.n / 2 : 0), parseCell(k).y + (l.axis === "h" ? l.n / 2 : 0))) });
        reject(where, l, { k: "cells", cells: mirrorCells(l.fixed, l.n, l.axis === "v" ? "h" : "v").filter((k) => (l.axis === "v" ? parseCell(k).x >= l.n / 2 : parseCell(k).y >= l.n / 2)) });
    }
    if (l.kind === "tiles") {
        eq(`${where}: solution has the right area`, cellsArea(l.solution), l.area);
        eq(`${where}: solution has the right perimeter`, cellsPerimeter(l.solution), l.perimeter);
        reject(where, l, { k: "cells", cells: l.solution.slice(1) });
        reject(where, l, { k: "cells", cells: [...l.solution, "7,5"] });
        reject(where, l, { k: "cells", cells: l.solution.map((k) => cellKey(parseCell(k).x * 1, parseCell(k).y)).slice(0, -1).concat(["7,5"]) });
    }
    if (l.kind === "netpick") {
        eq(`${where}: three nets of 6 squares`, l.nets.map((n) => n.length), [6, 6, 6]);
        eq(`${where}: only the answer folds`, l.nets.map(foldsToCube), l.nets.map((_, i) => i === l.answer));
        l.nets.forEach((_, i) => i !== l.answer && reject(where, l, { k: "choice", pick: i }));
    }
    if (l.kind === "net") {
        reject(where, l, { k: "cells", cells: cellsFromRows(["####", "#...", "#..."]) });
        reject(where, l, { k: "cells", cells: l.solution.slice(1) });
        reject(where, l, { k: "cells", cells: [...l.solution, "0,4"] });
    }
    if (l.kind === "plot") {
        eq(`${where}: targets inside the grid`, l.targets.every((p) => p.x >= 0 && p.y >= 0 && p.x <= l.max && p.y <= l.max), true);
        reject(where, l, { k: "plot", pts: l.targets.slice(1) });
        reject(where, l, { k: "plot", pts: [...l.targets, P(0, 0)] });
        if (l.targets.some((p) => p.x !== p.y)) reject(where, l, { k: "plot", pts: l.targets.map((p) => P(p.y, p.x)) });
    }
    if (l.kind === "move") {
        eq(`${where}: the solution only uses the buttons given`, l.solution.every((o) => l.ops.includes(o)), true);
        eq(`${where}: the ghost is not on top of the start`, samePoints(l.start, l.target), false);
        for (const o of l.ops.filter((x) => !(l.solution.length === 1 && l.solution[0] === x))) reject(where, l, { k: "move", pts: applyOps(l.start, [o]), steps: [o] });
        reject(where, l, { k: "move", pts: applyOps(l.start, [...l.solution, l.ops.find((o) => o === "U" || o === "FX") ?? l.ops[0]]), steps: [] });
    }
}

// ---------- practice ----------
{
    let n = 0;
    for (let seed = 1; seed <= 60; seed++) {
        const qs = makePractice(seed, 8);
        eq("a round has 8 questions", qs.length, 8);
        for (const q of qs) {
            n++;
            if (new Set(q.options).size !== 3) fail("practice: 3 different options", `${q.prompt} ${q.options}`);
            if (!(q.answer >= 0 && q.answer < 3)) fail("practice: valid answer", q.prompt);
            if (!q.prompt || !q.explain) fail("practice: has a question and an explanation", q.prompt);
        }
        eq("a round has no repeated kind of question until the kinds run out", new Set(qs.map((q) => q.prompt.split(" ").slice(0, 3).join(" "))).size >= 4, true);
    }
    eq("same seed, same round", JSON.stringify(makePractice(5)), JSON.stringify(makePractice(5)));
    eq("different seeds, different rounds", JSON.stringify(makePractice(5)) !== JSON.stringify(makePractice(6)), true);
    // independent check of a few answers by hand
    for (const q of makePractice(3, PRACTICE_KINDS)) {
        const a = q.options[q.answer];
        let m = /area of this (\d+) by (\d+) rectangle/.exec(q.prompt);
        if (m) eq("practice area", a, String(Number(m[1]) * Number(m[2])));
        m = /perimeter of this (\d+) by (\d+) rectangle/.exec(q.prompt);
        if (m) eq("practice perimeter", a, String(2 * (Number(m[1]) + Number(m[2]))));
        m = /Two angles in a triangle are (\d+)° and (\d+)°/.exec(q.prompt);
        if (m) eq("practice triangle", a, `${180 - Number(m[1]) - Number(m[2])}°`);
        m = /One is (\d+)°/.exec(q.prompt);
        if (m) eq("practice line", a, `${180 - Number(m[1])}°`);
    }
    eq("practice questions were made", n, 480);
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(`all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable and none is solved at the start, 11 of 35 hexominoes fold into a cube (24 rejected, rolling die agrees on all 216), ${wrongRejected} wrong answers rejected`);
