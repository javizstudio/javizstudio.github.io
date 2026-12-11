// Shape Builder levels. Each level knows how to tell if it is solved, using the engine in geometry.ts.
import {
    angleType, applyOps, cellsArea, cellsConnected, cellsFromRows, cellsPerimeter, classifyQuad, classifyTriangle, clockAngle, foldsToCube, isSymmetryLine, mirrorCells, missingInTriangle, missingOnLine,
    perimeter, polyArea, polygonName, regularPolygon, rotationalOrder, samePoints, sameCells, symmetryLines, turnToDegrees, type MoveOp, type Pt,
} from "./geometry";
import { countsOf, eulerEdges, solidById } from "./solids";

export type Figure =
    | { kind: "poly"; pts: Pt[]; marks?: "corners" }
    | { kind: "circle" }
    | { kind: "solid"; id: string }
    | { kind: "clock"; h: number; m: number }
    | { kind: "line"; known: number }
    | { kind: "turn"; deg: number }
    | { kind: "tear"; angles: [number, number, number] }
    | { kind: "area"; poly: Pt[]; walk?: boolean; rect?: Pt[] }
    | { kind: "gridpoint"; p: Pt; max: number }
    | { kind: "angle"; deg: number };

export type Choice = { prompt: string; options: string[]; answer: number; figure?: Figure; explain?: string };

type Meta = { id: string; world: number; title: string; story: string; goal: string; hint: string; learned: string };
export type Level = Meta &
    (
        | ({ kind: "choice" } & Choice)
        | { kind: "build"; corners: number; start: Pt[]; solution: Pt[]; ok: (p: Pt[]) => boolean }
        | { kind: "angle"; start: number; solution: number; ok: (deg: number) => boolean; full: boolean }
        | { kind: "lines"; shape: Pt[]; cands: number[]; name: string }
        | { kind: "mirror"; n: number; axis: "v" | "h"; fixed: string[] }
        | { kind: "tiles"; cols: number; rows: number; area: number; perimeter: number; start: string[]; solution: string[] }
        | { kind: "netpick"; nets: string[][]; answer: number }
        | { kind: "net"; start: string[]; solution: string[] }
        | { kind: "plot"; max: number; targets: Pt[] }
        | { kind: "move"; range: number; start: Pt[]; target: Pt[]; ops: MoveOp[]; solution: MoveOp[] }
    );

export type State =
    | { k: "choice"; pick: number | null }
    | { k: "build"; pts: Pt[] }
    | { k: "angle"; deg: number }
    | { k: "lines"; on: boolean[] }
    | { k: "cells"; cells: string[] }
    | { k: "plot"; pts: Pt[] }
    | { k: "move"; pts: Pt[]; steps: MoveOp[] };

export const WORLDS = [
    { icon: "🔷", title: "Shape Park", blurb: "Name shapes, count corners and build them on a geoboard." },
    { icon: "📐", title: "Angle Alley", blurb: "Turn the arm, read the protractor and add up angles." },
    { icon: "🪞", title: "Mirror Maze", blurb: "Find lines of symmetry and finish mirror pictures." },
    { icon: "🟦", title: "Tile Town", blurb: "Count squares, walk round shapes and build with tiles." },
    { icon: "🧊", title: "Solid Space", blurb: "Faces, edges, corners and cube nets that fold." },
    { icon: "🧭", title: "Grid Island", blurb: "Plot points, then slide, flip and turn shapes." },
];

// ---------- helpers ----------
/** Put the right answer at a chosen spot among the wrong ones. */
function mk(correct: string, wrongs: string[], at: number): { options: string[]; answer: number } {
    const options = [...wrongs];
    options.splice(Math.min(at, options.length), 0, correct);
    return { options, answer: options.indexOf(correct) };
}
const P = (x: number, y: number): Pt => ({ x, y });
const num = (n: number) => String(n);

const square2 = [P(2, 2), P(4, 2), P(4, 4), P(2, 4)];
const rect32 = [P(1, 2), P(4, 2), P(4, 4), P(1, 4)];
const parallelogram = [P(1, 5), P(4, 5), P(5, 3), P(2, 3)];
const acuteTri = [P(2, 5), P(6, 5), P(4, 2)];

const pentagon = regularPolygon(5, 1, -90);
const hexagon = regularPolygon(6, 1, 0);
const lShape = [P(0, 0), P(4, 0), P(4, 1), P(2, 1), P(2, 3), P(0, 3)];
const rect46 = [P(0, 0), P(6, 0), P(6, 4), P(0, 4)];
const rightTri = [P(0, 0), P(6, 0), P(0, 4)];
const eqTri = regularPolygon(3, 1, -90);

const quadOf = (name: string) => (p: Pt[]) => classifyQuad(p).names.includes(name as never);

export const LEVELS: Level[] = [
    // ---------- 1. Shape Park ----------
    {
        id: "sp-name", world: 0, title: "Name that shape", kind: "choice",
        story: "Welcome to Shape Park! A sign shows a shape, and the gate opens when you name it.",
        goal: "Pick the right name.", hint: "Count the straight sides. A triangle has 3, a quadrilateral 4, a pentagon 5, a hexagon 6.",
        learned: `A shape with ${pentagon.length} straight sides is a ${polygonName(pentagon.length)}.`,
        prompt: "What is this shape called?", figure: { kind: "poly", pts: pentagon }, ...mk(polygonName(5), [polygonName(6), polygonName(3)], 1),
    },
    {
        id: "sp-count", world: 0, title: "Sides and corners", kind: "choice",
        story: "A corner of a shape is called a vertex. Two or more are vertices.",
        goal: "Count the corners.", hint: "Tap around the shape and count each dot once. A closed flat shape has as many corners as sides.",
        learned: "A hexagon has 6 sides and 6 corners (vertices). The number of sides and corners is always the same.",
        prompt: "How many corners (vertices) does this hexagon have?", figure: { kind: "poly", pts: hexagon, marks: "corners" }, ...mk(num(hexagon.length), [num(5), num(8)], 1),
    },
    {
        id: "sp-square", world: 0, title: "Build a square", kind: "build", corners: 4,
        story: "On the geoboard, pegs sit on a grid. Move the 4 orange dots to make a shape.",
        goal: "Make a shape with 4 equal sides and 4 right angles.", hint: "Make it as wide as it is tall. A 2 by 2 box works.",
        learned: "4 equal sides and 4 right angles make a square.",
        start: rect32, solution: square2, ok: quadOf("square"),
    },
    {
        id: "sp-rect", world: 0, title: "Build a rectangle", kind: "build", corners: 4,
        story: "Now stretch it.",
        goal: "Make a rectangle that is NOT a square.", hint: "Keep 4 right angles, but make two sides longer than the other two.",
        learned: "A rectangle has 4 right angles and equal opposite sides. A square is a special rectangle with all 4 sides equal.",
        start: square2, solution: rect32, ok: (p) => classifyQuad(p).best === "rectangle",
    },
    {
        id: "sp-righttri", world: 0, title: "Right-angled triangle", kind: "build", corners: 3,
        story: "A triangle with a square corner is a favourite of builders.",
        goal: "Make a triangle with one right angle.", hint: "Put one dot above another, and the third dot straight across from the corner.",
        learned: "A right-angled triangle has one 90° corner. The other two corners add up to 90°.",
        start: acuteTri, solution: [P(2, 2), P(2, 5), P(6, 5)], ok: (p) => classifyTriangle(p)?.byAngles === "right",
    },
    {
        id: "sp-para", world: 0, title: "Slanted box", kind: "build", corners: 4,
        story: "Push a rectangle sideways, like a leaning book.",
        goal: "Make a parallelogram with no right angles.", hint: "Both pairs of opposite sides must be parallel. Slide the top two dots to the side.",
        learned: "A parallelogram has two pairs of parallel sides. It only counts as a rectangle if its angles are right angles.",
        start: rect32, solution: parallelogram, ok: (p) => classifyQuad(p).best === "parallelogram",
    },
    {
        id: "sp-trap", world: 0, title: "Trapezium", kind: "build", corners: 4,
        story: "In the UK this shape is a trapezium. In the US it is called a trapezoid. Same shape, two names!",
        goal: "Make a trapezium: exactly one pair of parallel sides.", hint: "Keep the top and bottom flat, but make the top shorter than the bottom.",
        learned: "A trapezium (US: trapezoid) has one pair of parallel sides.",
        start: parallelogram, solution: [P(1, 5), P(6, 5), P(5, 3), P(2, 3)], ok: (p) => classifyQuad(p).best === "trapezium",
    },
    {
        id: "sp-kite", world: 0, title: "Fly a kite", kind: "build", corners: 4,
        story: "A kite has two pairs of equal sides that sit next to each other.",
        goal: "Make a kite that is NOT a rhombus.", hint: "Make the top two sides short and the bottom two sides long, all meeting in a point.",
        learned: "A kite has two pairs of equal neighbouring sides. If all 4 are equal, it is a rhombus.",
        start: rect32, solution: [P(4, 1), P(6, 3), P(4, 7), P(2, 3)], ok: (p) => classifyQuad(p).best === "kite",
    },
    {
        id: "sp-family", world: 0, title: "The quad family", kind: "choice",
        story: "Some shapes belong to more than one family.",
        goal: "Pick the best description of this square.", hint: "A square has 4 right angles (like a rectangle) and 4 equal sides (like a rhombus).",
        learned: "A square is also a rectangle and a rhombus. Every square is a rectangle, but not every rectangle is a square.",
        prompt: "Which names fit this shape?", figure: { kind: "poly", pts: [P(0, 0), P(1, 0), P(1, 1), P(0, 1)] },
        ...mk("a square, a rectangle and a rhombus", ["only a square", "a square and a kite, but not a rectangle"], 2),
    },

    // ---------- 2. Angle Alley ----------
    {
        id: "aa-right", world: 1, title: "A right angle", kind: "angle", full: false, start: 40, solution: 90, ok: (d) => d === 90,
        story: "The corner of a book is a right angle. Turn the arm until the angle is just as square.",
        goal: "Make exactly 90°.", hint: "Drag the orange dot until the reading says 90° and the wedge looks like a book corner.",
        learned: "A right angle is 90°. It is a quarter of a full turn.",
    },
    {
        id: "aa-half", world: 1, title: "A half turn", kind: "angle", full: false, start: 90, solution: 180, ok: (d) => d === 180,
        story: "Turn all the way round to the other side, so the two arms make a straight line.",
        goal: "Make a half turn.", hint: "A half turn points the arm the opposite way: 180°.",
        learned: "A half turn is 180°. The arms make a straight line.",
    },
    {
        id: "aa-obtuse", world: 1, title: "Wide open", kind: "angle", full: false, start: 45, solution: 120, ok: (d) => angleType(d) === "obtuse",
        story: "An angle bigger than a right angle but smaller than a straight line is called obtuse.",
        goal: "Make an obtuse angle.", hint: "More than 90° and less than 180°.",
        learned: "Acute is less than 90°, right is 90°, obtuse is between 90° and 180°.",
    },
    {
        id: "aa-reflex", world: 1, title: "Past the line", kind: "angle", full: true, start: 120, solution: 250, ok: (d) => angleType(d) === "reflex",
        story: "Keep turning past the straight line. Now the angle is reflex.",
        goal: "Make a reflex angle.", hint: "More than 180° and less than 360°. Use the full circle ruler.",
        learned: "A reflex angle is bigger than 180° and smaller than a full turn (360°).",
    },
    {
        id: "aa-turns", world: 1, title: "Turns", kind: "choice",
        story: "A full turn is 360°. Fractions of a turn are fractions of 360°.",
        goal: "Work out the angle of a three-quarter turn.", hint: "A quarter turn is 90°. Three of them make…",
        learned: "A quarter turn is 90°, a half turn 180°, three quarters 270° and a full turn 360°.",
        prompt: "How many degrees is a three-quarter turn?", figure: { kind: "turn", deg: turnToDegrees(3, 4) }, ...mk(num(turnToDegrees(3, 4)), [num(turnToDegrees(1, 2)), num(300)], 1),
    },
    {
        id: "aa-line", world: 1, title: "Angles on a line", kind: "choice",
        story: "Two angles that sit side by side on a straight line fill up a half turn.",
        goal: "Find the missing angle.", hint: "Angles on a straight line add up to 180°. Do 180 − 65.",
        learned: "Angles on a straight line add up to 180°.",
        prompt: "One angle is 65°. How big is the other?", figure: { kind: "line", known: 65 }, ...mk(num(missingOnLine([65])), [num(25), num(105)], 2),
    },
    {
        id: "aa-tear", world: 1, title: "Tear off the corners", kind: "choice",
        story: "Tear the three corners off a paper triangle and put them side by side. They make a straight line!",
        goal: "Press the button, watch, then find the missing angle.", hint: "The three angles of a triangle add up to 180°. 50 + 60 + ? = 180.",
        learned: "The angles in any triangle add up to 180°.",
        prompt: "Two angles are 50° and 60°. How big is the third?", figure: { kind: "tear", angles: [50, 60, missingInTriangle([50, 60])] }, ...mk(num(missingInTriangle([50, 60])), [num(80), num(130)], 0),
    },
    {
        id: "aa-clock", world: 1, title: "Clock angles", kind: "choice",
        story: "The hands of a clock make an angle. A whole circle on the clock is 360°, and there are 12 hours.",
        goal: "Find the angle between the hands at 4 o'clock.", hint: "Each hour is 360 ÷ 12 = 30°. From 12 to 4 is 4 hours.",
        learned: "Each hour on a clock is 30°. At 4 o'clock the hands make 120°.",
        prompt: "What angle do the hands make at 4 o'clock?", figure: { kind: "clock", h: 4, m: 0 }, ...mk(`${clockAngle(4, 0)}°`, ["90°", "150°"], 1),
    },

    // ---------- 3. Mirror Maze ----------
    {
        id: "mm-rect", world: 2, title: "Fold a rectangle", kind: "lines", name: "rectangle",
        shape: [P(-2, -1), P(2, -1), P(2, 1), P(-2, 1)], cands: [0, 45, 90, 135],
        story: "A line of symmetry cuts a shape into two halves that match when you fold along it.",
        goal: "Tap every line that is a line of symmetry.", hint: "The two diagonals do NOT work for a rectangle. The lines that go straight across do.",
        learned: "A rectangle has 2 lines of symmetry. Its diagonals are not lines of symmetry.",
    },
    {
        id: "mm-tri", world: 2, title: "Triangle folds", kind: "lines", name: "equilateral triangle",
        shape: eqTri.map((p) => P(p.x * 2, p.y * 2)), cands: [0, 30, 60, 90, 120, 150],
        story: "This triangle has 3 equal sides.",
        goal: "Tap every line of symmetry.", hint: "Each line goes from a corner to the middle of the opposite side.",
        learned: "An equilateral triangle has 3 lines of symmetry.",
    },
    {
        id: "mm-hex", world: 2, title: "Count the folds", kind: "choice",
        story: "Regular shapes have lots of folds.",
        goal: "How many lines of symmetry does a regular hexagon have?", hint: "3 go through opposite corners, and 3 go through the middle of opposite sides.",
        learned: "A regular hexagon has 6 lines of symmetry. A regular polygon with n sides has n lines.",
        prompt: "How many lines of symmetry does a regular hexagon have?", figure: { kind: "poly", pts: hexagon }, ...mk(num(symmetryLines(hexagon).length), [num(3), num(12)], 1),
    },
    {
        id: "mm-circle", world: 2, title: "The round one", kind: "choice",
        story: "You can fold a round pizza along any line through the middle.",
        goal: "How many lines of symmetry does a circle have?", hint: "Spin the line round the middle. It always works.",
        learned: "A circle has infinitely many lines of symmetry.",
        prompt: "How many lines of symmetry does a circle have?", figure: { kind: "circle" }, ...mk("as many as you like (infinite)", ["4", "8"], 2),
    },
    {
        id: "mm-mirror-v", world: 2, title: "Mirror picture", kind: "mirror", n: 6, axis: "v",
        fixed: cellsFromRows(["#..", "##.", "#.#", "###", "#..", "##."]),
        story: "A mirror stands in the middle of the picture. Paint the other side so it matches.",
        goal: "Copy each painted square to the matching square on the other side.", hint: "Count how many squares the painted square is from the mirror. Go the same distance on the other side.",
        learned: "A mirror image is the same distance from the mirror, but on the other side.",
    },
    {
        id: "mm-mirror-h", world: 2, title: "Mirror below", kind: "mirror", n: 6, axis: "h",
        fixed: cellsFromRows(["..#...", ".###..", "#.#.#."]),
        story: "This time the mirror lies flat across the middle.",
        goal: "Finish the picture so the bottom half is a reflection of the top.", hint: "The row next to the mirror matches the row on the other side of it.",
        learned: "A reflection flips a picture. Left stays left, but up becomes down.",
    },
    {
        id: "mm-rot", world: 2, title: "Spin it round", kind: "choice",
        story: "Some shapes look the same after part of a turn. That is rotational symmetry.",
        goal: "Count how many times this triangle looks the same in one full turn.", hint: "Turn it by 120° and it fits again. 360 ÷ 120 = 3.",
        learned: "An equilateral triangle fits on itself 3 times in a full turn. We say its rotational symmetry has order 3.",
        prompt: "How many times does this triangle look the same in one full turn?", figure: { kind: "poly", pts: eqTri }, ...mk(num(rotationalOrder(eqTri)), [num(1), num(6)], 1),
    },

    // ---------- 4. Tile Town ----------
    {
        id: "tt-count", world: 3, title: "Count the squares", kind: "choice",
        story: "Area is how much flat space a shape covers. We count the unit squares inside.",
        goal: "Count the squares in this shape.", hint: "Count the long row of 4 first, then the column below.",
        learned: "Area is the number of unit squares that cover a shape.",
        prompt: "What is the area of this shape, in squares?", figure: { kind: "area", poly: lShape }, ...mk(num(polyArea(lShape)), [num(7), num(12)], 1),
    },
    {
        id: "tt-walk", world: 3, title: "Walk round it", kind: "choice",
        story: "Perimeter is the distance all the way round the edge. Walk once round the shape and count each step.",
        goal: "Press Walk and count the steps.", hint: "Add all the side lengths: 4 + 1 + 2 + 2 + 2 + 3.",
        learned: "Perimeter is the total length of all the sides.",
        prompt: "What is the perimeter of this shape?", figure: { kind: "area", poly: lShape, walk: true }, ...mk(num(perimeter(lShape)), [num(8), num(16)], 2),
    },
    {
        id: "tt-rect", world: 3, title: "Length times width", kind: "choice",
        story: "Counting is slow for big rectangles. Use rows and columns.",
        goal: "Find the area of the rectangle.", hint: "6 squares in each row, and 4 rows. 6 × 4.",
        learned: "Area of a rectangle = length × width.",
        prompt: "What is the area of this 6 by 4 rectangle?", figure: { kind: "area", poly: rect46 }, ...mk(num(polyArea(rect46)), [num(10), num(20)], 1),
    },
    {
        id: "tt-same-area", world: 3, title: "Same area, new shape", kind: "tiles", cols: 8, rows: 6, area: 12, perimeter: 14,
        story: "Different shapes can use the same number of tiles.",
        goal: "Use 12 tiles and make the distance round equal 14.", hint: "A fatter shape has a shorter way round. Try 3 rows of 4.",
        learned: "A 3 by 4 rectangle has area 12 and perimeter 14. A 2 by 6 rectangle also has area 12, but perimeter 16.",
        start: rowsToCells(2, 6), solution: rowsToCells(3, 4),
    },
    {
        id: "tt-long", world: 3, title: "Long and thin", kind: "tiles", cols: 8, rows: 6, area: 8, perimeter: 18,
        story: "Now go the other way and make the longest path round.",
        goal: "Use 8 tiles and make the distance round equal 18.", hint: "Put all the tiles in one straight line.",
        learned: "The same area can have different perimeters. A long thin shape has the longest way round.",
        start: rowsToCells(2, 4), solution: rowsToCells(1, 8),
    },
    {
        id: "tt-triangle", world: 3, title: "Half a rectangle", kind: "choice",
        story: "Cut a rectangle along its diagonal and you get two matching right triangles.",
        goal: "Find the area of the triangle.", hint: "The rectangle is 6 by 4, so its area is 24. The triangle is half.",
        learned: "The area of a right triangle is half of the rectangle around it: ½ × base × height.",
        prompt: "What is the area of the blue triangle?", figure: { kind: "area", poly: rightTri, rect: rect46 }, ...mk(num(polyArea(rightTri)), [num(24), num(10)], 0),
    },

    // ---------- 5. Solid Space ----------
    {
        id: "ss-faces", world: 4, title: "Faces of a cube", kind: "choice",
        story: "A face is a flat side of a solid. Spin the cube with your finger and count them.",
        goal: "Count the faces of a cube.", hint: "Top, bottom, and 4 around the sides.",
        learned: "A cube has 6 faces, 12 edges and 8 vertices.",
        prompt: "How many faces does a cube have?", figure: { kind: "solid", id: "cube" }, ...mk(num(countsOf(solidById("cube")).faces), [num(4), num(8)], 1),
    },
    {
        id: "ss-edges", world: 4, title: "Edges of a cube", kind: "choice",
        story: "An edge is where two faces meet.",
        goal: "Count the edges of a cube.", hint: "4 round the top, 4 round the bottom, and 4 going up.",
        learned: "A cube has 12 edges: 4 on top, 4 on the bottom and 4 standing up.",
        prompt: "How many edges does a cube have?", figure: { kind: "solid", id: "cube" }, ...mk(num(countsOf(solidById("cube")).edges), [num(6), num(8)], 2),
    },
    {
        id: "ss-euler", world: 4, title: "Euler's secret", kind: "choice",
        story: "A clever mathematician called Euler spotted that V − E + F = 2 for solids with flat faces. V is vertices, E is edges and F is faces.",
        goal: "Use the secret to find the edges of a square pyramid.", hint: "A square pyramid has 5 vertices and 5 faces. 5 − E + 5 = 2.",
        learned: "For solids with flat faces, V − E + F = 2. So E = V + F − 2.",
        prompt: `A square pyramid has ${countsOf(solidById("sq-pyramid")).vertices} vertices and ${countsOf(solidById("sq-pyramid")).faces} faces. How many edges?`, figure: { kind: "solid", id: "sq-pyramid" },
        ...mk(num(eulerEdges(countsOf(solidById("sq-pyramid")).vertices, countsOf(solidById("sq-pyramid")).faces)), [num(10), num(12)], 0),
    },
    {
        id: "ss-curved", world: 4, title: "Round solids", kind: "choice",
        story: "Some solids have curved faces and no straight edges on their sides.",
        goal: "Find the solid with 1 flat face, 1 curved face and 1 vertex.", hint: "Think of an ice cream cone.",
        learned: "A cone has 1 flat face, 1 curved face and 1 vertex. A cylinder has 2 flat faces, and a sphere has none.",
        prompt: "Which solid has 1 flat face, 1 curved face and 1 vertex?", figure: { kind: "solid", id: "cone" }, ...mk("cone", ["cylinder", "sphere"], 1),
    },
    {
        id: "ss-netpick", world: 4, title: "Which net folds?", kind: "netpick",
        nets: [cellsFromRows(["####", "#...", "#..."]), cellsFromRows([".#..", "####", ".#.."]), cellsFromRows(["###", "###"])], answer: 1,
        story: "A net is a flat pattern that folds up into a solid. Only some patterns of 6 squares fold into a cube.",
        goal: "Pick the net that folds into a cube.", hint: "Picture folding it. Squares must not land on top of each other. A cross shape is a good bet.",
        learned: "There are exactly 11 different nets of a cube. Nets with a 2 by 2 block, or 4 squares in a column with more, never fold.",
    },
    {
        id: "ss-netmake", world: 4, title: "Draw a cube net", kind: "net",
        start: cellsFromRows(["###", "###"]), solution: cellsFromRows([".#..", "####", ".#.."]),
        story: "Tap squares to draw your own net with exactly 6 squares. Then press Fold to see if it makes a cube.",
        goal: "Make a net that folds into a cube.", hint: "Try a row of 4 squares with one square above and one below.",
        learned: "A cube net has 6 squares joined along whole edges. A row of 4 with one square above and one below always works.",
    },

    // ---------- 6. Grid Island ----------
    {
        id: "gi-plot", world: 5, title: "Plot a point", kind: "plot", max: 6, targets: [P(3, 2)],
        story: "Coordinates tell you where a point is. Go along the corridor first (x), then up the stairs (y).",
        goal: "Plot the point (3, 2).", hint: "Start at 0. Go 3 across, then 2 up.",
        learned: "A point (x, y) is x steps across and y steps up. x comes first.",
    },
    {
        id: "gi-plot3", world: 5, title: "Three points", kind: "plot", max: 6, targets: [P(1, 1), P(4, 1), P(4, 3)],
        story: "Three points make a triangle.",
        goal: "Plot (1, 1), (4, 1) and (4, 3).", hint: "Tap a point again to remove it. (4, 1) is 4 across and 1 up.",
        learned: "These three points make a right-angled triangle.",
    },
    {
        id: "gi-read", world: 5, title: "Read the point", kind: "choice",
        story: "The star shows a spot on the map.",
        goal: "Say where the star is.", hint: "Go along first, then up.",
        learned: "The x number comes first, then the y number.",
        prompt: "What are the coordinates of the star?", figure: { kind: "gridpoint", p: P(5, 2), max: 6 }, ...mk("(5, 2)", ["(2, 5)", "(5, 5)"], 1),
    },
    {
        id: "gi-slide", world: 5, title: "Slide", kind: "move", range: 6,
        start: [P(1, 1), P(3, 1), P(1, 2)], target: [P(4, 3), P(6, 3), P(4, 4)], ops: ["L", "R", "U", "D"], solution: ["R", "R", "R", "U", "U"],
        story: "Slide the shape without turning it. This is called a translation.",
        goal: "Slide the shape onto the ghost shape.", hint: "The ghost is 3 steps to the right and 2 steps up.",
        learned: "A translation slides a shape. It keeps its size, shape and direction.",
    },
    {
        id: "gi-flip", world: 5, title: "Flip", kind: "move", range: 6,
        start: [P(1, 1), P(4, 1), P(1, 3)], target: [P(-1, 1), P(-4, 1), P(-1, 3)], ops: ["FY", "FX", "L", "R", "U", "D"], solution: ["FY"],
        story: "A reflection flips the shape over a mirror line. Here the mirror is the y-axis, the line that goes up the middle.",
        goal: "Flip the shape onto the ghost.", hint: "Use the flip over the y-axis. Left and right swap.",
        learned: "A reflection in the y-axis changes (x, y) to (−x, y).",
    },
    {
        id: "gi-turn", world: 5, title: "Turn", kind: "move", range: 6,
        start: [P(1, 1), P(4, 1), P(1, 3)], target: [P(1, -1), P(1, -4), P(3, -1)], ops: ["CW", "CCW", "FX", "FY", "U", "D"], solution: ["CW"],
        story: "A rotation turns the shape round a point. Here the point is the origin, where the axes cross.",
        goal: "Turn the shape onto the ghost.", hint: "The shape swings round like the hand of a clock. Try a quarter turn clockwise.",
        learned: "A quarter turn clockwise about (0, 0) changes (x, y) to (y, −x).",
    },
];

/** A block of tiles `r` rows by `c` columns in the corner. */
function rowsToCells(r: number, c: number): string[] {
    const out: string[] = [];
    for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) out.push(`${x},${y}`);
    return out;
}

// ---------- states and solving ----------
export function startState(l: Level): State {
    switch (l.kind) {
        case "choice":
        case "netpick":
            return { k: "choice", pick: null };
        case "build": return { k: "build", pts: l.start };
        case "angle": return { k: "angle", deg: l.start };
        case "lines": return { k: "lines", on: l.cands.map(() => false) };
        case "mirror": return { k: "cells", cells: [] };
        case "tiles": return { k: "cells", cells: l.start };
        case "net": return { k: "cells", cells: l.start };
        case "plot": return { k: "plot", pts: [] };
        case "move": return { k: "move", pts: l.start, steps: [] };
    }
}
export function solutionState(l: Level): State {
    switch (l.kind) {
        case "choice":
        case "netpick":
            return { k: "choice", pick: l.answer };
        case "build": return { k: "build", pts: l.solution };
        case "angle": return { k: "angle", deg: l.solution };
        case "lines": return { k: "lines", on: l.cands.map((a) => isSymmetryLine(l.shape, a)) };
        case "mirror": return { k: "cells", cells: mirrorCells(l.fixed, l.n, l.axis) };
        case "tiles": return { k: "cells", cells: l.solution };
        case "net": return { k: "cells", cells: l.solution };
        case "plot": return { k: "plot", pts: l.targets };
        case "move": return { k: "move", pts: applyOps(l.start, l.solution), steps: l.solution };
    }
}
export function solved(l: Level, s: State): boolean {
    switch (l.kind) {
        case "choice":
            return s.k === "choice" && s.pick === l.answer;
        case "netpick":
            return s.k === "choice" && s.pick !== null && foldsToCube(l.nets[s.pick]) && s.pick === l.answer;
        case "build": return s.k === "build" && s.pts.length === l.corners && l.ok(s.pts);
        case "angle": return s.k === "angle" && l.ok(s.deg);
        case "lines": return s.k === "lines" && s.on.length === l.cands.length && l.cands.every((a, i) => s.on[i] === isSymmetryLine(l.shape, a));
        case "mirror": return s.k === "cells" && sameCells(s.cells, mirrorCells(l.fixed, l.n, l.axis));
        case "tiles": return s.k === "cells" && cellsConnected(s.cells) && cellsArea(s.cells) === s.cells.length && s.cells.length === l.area && cellsPerimeter(s.cells) === l.perimeter;
        case "net": return s.k === "cells" && foldsToCube(s.cells);
        case "plot": return s.k === "plot" && samePoints(s.pts, l.targets);
        case "move": return s.k === "move" && samePoints(s.pts, l.target);
    }
}
export const starsFor = (wrong: number) => (wrong === 0 ? 3 : wrong <= 2 ? 2 : 1);
