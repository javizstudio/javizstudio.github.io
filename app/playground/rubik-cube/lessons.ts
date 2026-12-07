// The course: worlds of lessons for the beginner layer-by-layer method.
// Every lesson starts a puzzle by applying `setup` to a solved cube. It passes when its goal check is true.
import {
    STAGE_CHECKS,
    applyMoves,
    cubesEqual,
    edgeAt,
    invertSeq,
    parseSeq,
    repeatSeq,
    scrambleMoves,
    solvedCube,
    yellowEdgesUp,
    type Cube,
    type StageName,
} from "./cube";
import { ALG, solveMoves, tidyMoves } from "./solver";

export type Goal = { kind: "state"; moves: string } | { kind: "stage"; stage: StageName };
export type Lesson = {
    id: string;
    world: number;
    icon: string;
    title: string;
    /** Short paragraphs shown before the puzzle. */
    story: string[];
    /** The algorithm this lesson teaches, with a "show me" playback. */
    alg?: { name: string; moves: string };
    /** The challenge in one sentence. */
    task: string;
    /** Moves applied to a solved cube to make the puzzle. */
    setup: string;
    goal: Goal;
    /** The puzzle only counts as passed after at least this many moves (default 1). */
    minMoves?: number;
    /** Moves that pass the goal from the setup. */
    solution: string[];
    /** Plausible wrong tries, used by the tests. Each must NOT pass. */
    wrong: string[];
};

export const WORLDS = [
    { id: 1, icon: "🧊", name: "Meet the cube", blurb: "Pieces, colours and the letters you turn with." },
    { id: 2, icon: "✚", name: "The white cross", blurb: "Build a white plus sign on the bottom." },
    { id: 3, icon: "⚪", name: "White corners", blurb: "Finish the whole white side." },
    { id: 4, icon: "🧱", name: "The middle layer", blurb: "Two layers done. Edges slide in left or right." },
    { id: 5, icon: "🟡", name: "The yellow side", blurb: "Cross, edges, corners. Four short moves finish it." },
    { id: 6, icon: "🏁", name: "Solve it all", blurb: "Full scrambles from start to finish." },
] as const;

/** Applies the setup to a solved cube. */
export const startCube = (l: Lesson): Cube => applyMoves(solvedCube(), l.setup);

/** The cube a "state" goal asks for. */
export const targetCube = (l: Lesson): Cube | null => (l.goal.kind === "state" ? applyMoves(startCube(l), l.goal.moves) : null);

/** Pure pass check: `movesDone` counts the moves you have made since the puzzle started. */
export function lessonPassed(l: Lesson, cube: Cube, movesDone: number): boolean {
    if (movesDone < (l.minMoves ?? 1)) return false;
    if (l.goal.kind === "stage") return STAGE_CHECKS[l.goal.stage](cube);
    return cubesEqual(cube, targetCube(l) as Cube);
}

// ---------- generated puzzles (seeded, so every visit is the same) ----------
/** A random scramble, then the solver finishes everything up to and including `upTo`. What is left is the next stage. */
function afterStage(seed: number, length: number, upTo: StageName | null): string {
    const scramble = scrambleMoves(seed, length);
    if (!upTo) return scramble.join(" ");
    const c = applyMoves(solvedCube(), scramble);
    return tidyMoves([...scramble, ...solveMoves(c, upTo)]).join(" ");
}
/** The first seed whose position after two layers matches a yellow cross shape. */
function yellowShape(shape: "dot" | "L" | "line"): string {
    for (let seed = 1; seed < 500; seed++) {
        const setup = afterStage(seed, 20, "twoLayers");
        const c = applyMoves(solvedCube(), setup);
        const up = (["F", "R", "B", "L"] as const).map((s) => edgeAt(c, ["U", s]).colours[0] === "U");
        const n = yellowEdgesUp(c);
        const ok = shape === "dot" ? n === 0 : n === 2 && (shape === "line" ? up[0] === up[2] : up[0] !== up[2]);
        if (ok) return setup;
    }
    throw new Error(`no ${shape} found`);
}

const seqStr = (s: readonly string[]) => s.join(" ");
const inv = (s: string) => seqStr(invertSeq(s));
/** Solution that undoes the setup, written out. */
const undo = (setup: string) => invertSeq(setup);

const tri = repeatSeq(ALG.trigger, 6);
const trigger3 = seqStr(repeatSeq("U R U' R'", 3));
const trigger5 = seqStr(repeatSeq("U R U' R'", 5));

export const LESSONS: Lesson[] = [
    // ---------- world 1 ----------
    {
        id: "faces",
        world: 1,
        icon: "🎨",
        title: "Centres, edges and corners",
        story: [
            "A cube has 6 faces. Each face has 9 stickers. The middle sticker of a face is a centre. Centres never move. They tell you the colour of that face.",
            "Colours sit in pairs on opposite sides: white and yellow, green and blue, red and orange. Here we hold the cube with white at the bottom and green in front.",
            "Edges have 2 colours and sit between two centres. Corners have 3 colours. There are 12 edges and 8 corners. Solving the cube means moving them home.",
        ],
        task: "Turn the top layer a quarter turn clockwise. The move is called U.",
        setup: "",
        goal: { kind: "state", moves: "U" },
        solution: ["U"],
        wrong: ["U'", "D", "R", "U2"],
    },
    {
        id: "notation",
        world: 1,
        icon: "🔤",
        title: "Reading the letters",
        story: [
            "Each letter is a face: U up, D down, L left, R right, F front, B back. A letter alone means a quarter turn clockwise, as if you look straight at that face.",
            "A moves list is read from left to right. Do each move in order.",
        ],
        alg: { name: "Trigger", moves: ALG.trigger },
        task: "Do R U R' U' (right, up, right back, up back).",
        setup: "",
        goal: { kind: "state", moves: ALG.trigger },
        solution: parseSeq(ALG.trigger),
        wrong: ["R U R' U", "R' U R U'", "R U' R' U", "R U R'"],
    },
    {
        id: "primes",
        world: 1,
        icon: "↩️",
        title: "Backwards and double turns",
        story: [
            "A little tick like R' (say \"R prime\") means turn that face the other way, anticlockwise.",
            "A 2 like F2 means turn it twice. Half a turn looks the same either way.",
            "On your keyboard: hold Shift and press the letter to turn backwards. Press 2 first for a double turn (see the key list below the cube).",
        ],
        task: "Do F2, then L', then D.",
        setup: "",
        goal: { kind: "state", moves: "F2 L' D" },
        solution: ["F2", "L'", "D"],
        wrong: ["F L D", "F2 L D", "F2 L' D'", "F L' D"],
    },
    {
        id: "rotate",
        world: 1,
        icon: "🔄",
        title: "Turning the whole cube",
        story: [
            "Three more letters turn the whole cube, not one layer. x turns it like R. y turns it like U. z turns it like F.",
            "These moves do not scramble anything. They just change how you hold the cube. You can use them any time.",
            "The coach always knows how you hold the cube. Checks still work after you turn it.",
        ],
        task: "Do y and then x' to change how you hold the cube.",
        setup: "",
        goal: { kind: "state", moves: "y x'" },
        solution: ["y", "x'"],
        wrong: ["x y", "y x", "y' x'", "y U"],
    },
    {
        id: "sexy",
        world: 1,
        icon: "🔁",
        title: "The trigger comes home",
        story: [
            "R U R' U' is the most used move on the cube. Cubers call it the trigger. You will use it again and again.",
            "Do it 6 times in a row and the cube goes back to where it started. That is a good way to learn it by heart.",
        ],
        alg: { name: "Trigger", moves: ALG.trigger },
        task: "Do R U R' U' six times. That is 24 moves. The cube must end up solved.",
        setup: "",
        goal: { kind: "state", moves: "" },
        minMoves: 24,
        solution: tri,
        wrong: [seqStr(repeatSeq(ALG.trigger, 3)), seqStr(repeatSeq(ALG.trigger, 5)), seqStr(repeatSeq(ALG.trigger, 4))],
    },
    // ---------- world 2 ----------
    {
        id: "cross-drop",
        world: 2,
        icon: "⬇️",
        title: "Drop an edge down",
        story: [
            "The white cross is four white edges around the white centre. Each one must also match the side centre next to it. Green with green, red with red.",
            "Here a white edge sits on top with its white sticker facing up. Its other colour is green and the green centre is right below it.",
            "Turn the front face twice and the edge drops into place.",
        ],
        task: "Make the white cross.",
        setup: "F2",
        goal: { kind: "stage", stage: "cross" },
        solution: ["F2"],
        wrong: ["F", "U", "F' U"],
    },
    {
        id: "cross-flip",
        world: 2,
        icon: "🙃",
        title: "White on the side",
        story: [
            "Sometimes the white sticker of an edge faces sideways. If you drop it straight down, white ends up on the side, which is wrong.",
            "Park it next to the face it belongs to, then use three turns: the side face backwards, the front face, the side face again.",
        ],
        task: "Make the white cross.",
        setup: inv("U' R' F R"),
        goal: { kind: "stage", stage: "cross" },
        solution: parseSeq("U' R' F R"),
        wrong: ["F2", "U", "R' F R"],
    },
    {
        id: "cross-middle",
        world: 2,
        icon: "↕️",
        title: "An edge in the middle",
        story: [
            "A white edge can also hide in the middle layer, between two side faces.",
            "Turn one of its faces so the edge goes up to the top layer. Turn the top to move it away. Turn the face back. Now it sits on top and you know what to do.",
        ],
        task: "Make the white cross.",
        setup: "R",
        goal: { kind: "stage", stage: "cross" },
        solution: ["R'"],
        wrong: ["R", "U", "R U"],
    },
    {
        id: "cross-short",
        world: 2,
        icon: "🧩",
        title: "Cross with a short scramble",
        story: ["Now mix the ideas. Find a white edge, bring it to the top, line it up, and send it home. Do the four edges one by one. Do not break the ones you finished."],
        task: "Make the white cross. Use the hint if you get stuck.",
        setup: afterStage(11, 6, null),
        goal: { kind: "stage", stage: "cross" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
    {
        id: "cross-full",
        world: 2,
        icon: "🌀",
        title: "Cross from a full scramble",
        story: ["A real scramble. Take your time. Four edges is all you need."],
        task: "Make the white cross.",
        setup: afterStage(12, 20, null),
        goal: { kind: "stage", stage: "cross" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
    // ---------- world 3 ----------
    {
        id: "corner-trigger",
        world: 3,
        icon: "🔱",
        title: "One trigger puts a corner home",
        story: [
            "Now the white corners. A white corner sits in the top layer, right above the slot where it belongs, at the front right.",
            "The trigger R U R' U' moves it down. Repeat it until the white sticker faces down and the other two colours match their centres.",
            "The cross stays safe the whole time.",
        ],
        alg: { name: "Trigger", moves: ALG.trigger },
        task: "Finish the white side (cross and four corners).",
        setup: inv(ALG.trigger),
        goal: { kind: "stage", stage: "firstLayer" },
        solution: parseSeq(ALG.trigger),
        wrong: ["R", "U", "F2"],
    },
    {
        id: "corner-three",
        world: 3,
        icon: "3️⃣",
        title: "White facing the front",
        story: ["When the white sticker faces front, the trigger needs 3 turns, not 1. Do it again and again until the corner is home. Do not stop halfway."],
        alg: { name: "Trigger x3", moves: seqStr(repeatSeq(ALG.trigger, 3)) },
        task: "Finish the white side.",
        setup: trigger3,
        goal: { kind: "stage", stage: "firstLayer" },
        solution: repeatSeq(ALG.trigger, 3),
        wrong: [seqStr(repeatSeq(ALG.trigger, 2)), ALG.trigger],
    },
    {
        id: "corner-five",
        world: 3,
        icon: "5️⃣",
        title: "White facing the top",
        story: ["When white faces up, you need 5 triggers. The cube will look messy in the middle. That is normal. Keep going until the corner drops in."],
        alg: { name: "Trigger x5", moves: seqStr(repeatSeq(ALG.trigger, 5)) },
        task: "Finish the white side.",
        setup: trigger5,
        goal: { kind: "stage", stage: "firstLayer" },
        solution: repeatSeq(ALG.trigger, 5),
        wrong: [seqStr(repeatSeq(ALG.trigger, 4)), seqStr(repeatSeq(ALG.trigger, 3))],
    },
    {
        id: "corner-full",
        world: 3,
        icon: "⚪",
        title: "All four white corners",
        story: [
            "Your cross is done and four corners are loose. For each one: turn the top until it is above its slot, then repeat the trigger.",
            "A corner stuck in the bottom layer in the wrong spot? Use R U R' once to pull it up first. Then it is a top corner again.",
        ],
        alg: { name: "Trigger", moves: ALG.trigger },
        task: "Finish the white side.",
        setup: afterStage(21, 20, "cross"),
        goal: { kind: "stage", stage: "firstLayer" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
    // ---------- world 4 ----------
    {
        id: "mid-right",
        world: 4,
        icon: "➡️",
        title: "Edge goes right",
        story: [
            "For the middle layer, find a top edge with no yellow. Turn the top until the colour on its front matches the front centre.",
            "Look at the colour on top of the edge. If it matches the right centre, use this move to send the edge right.",
        ],
        alg: { name: "Edge to the right", moves: ALG.middleRight },
        task: "Get two full layers.",
        setup: inv(ALG.middleRight),
        goal: { kind: "stage", stage: "twoLayers" },
        solution: parseSeq(ALG.middleRight),
        wrong: [ALG.trigger, "U R U' R'", "R U R'"],
    },
    {
        id: "mid-left",
        world: 4,
        icon: "⬅️",
        title: "Edge goes left",
        story: ["If the top colour matches the left centre, use the mirror move. It is the same idea with left and right swapped."],
        alg: { name: "Edge to the left", moves: ALG.middleLeft },
        task: "Get two full layers.",
        setup: inv(ALG.middleLeft),
        goal: { kind: "stage", stage: "twoLayers" },
        solution: parseSeq(ALG.middleLeft),
        wrong: [ALG.middleRight, "U' L' U L"],
    },
    {
        id: "mid-stuck",
        world: 4,
        icon: "🪤",
        title: "An edge in the wrong slot",
        story: [
            "What if a middle edge is in the wrong place, or flipped? You cannot reach it from the top.",
            "Use the right-hand move on it anyway. It pushes that edge up to the top layer, where you can fix it. Here the edge in the front right slot is wrong.",
        ],
        alg: { name: "Edge to the right", moves: ALG.middleRight },
        task: "Get two full layers.",
        setup: ALG.middleRight,
        goal: { kind: "stage", stage: "twoLayers" },
        solution: undo(ALG.middleRight),
        wrong: [ALG.middleRight, "U"],
    },
    {
        id: "mid-full",
        world: 4,
        icon: "🧱",
        title: "The whole middle layer",
        story: ["The white side is done. Four middle edges are loose. Find them one by one. If none are on top, push a wrong one out with the right-hand move and try again."],
        alg: { name: "Edge to the right", moves: ALG.middleRight },
        task: "Get two full layers.",
        setup: afterStage(31, 20, "firstLayer"),
        goal: { kind: "stage", stage: "twoLayers" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
    // ---------- world 5 ----------
    {
        id: "ycross-dot",
        world: 5,
        icon: "⚫",
        title: "Yellow cross: the dot",
        story: [
            "Look at the top. You see a yellow dot, an L shape, a line, or the full cross. We want the cross.",
            "With a dot, do the move once. You get an L. Then follow the next lessons.",
        ],
        alg: { name: "Yellow cross", moves: ALG.yellowCross },
        task: "Make the yellow cross on top. Use the hint if you are not sure how to hold the cube.",
        setup: yellowShape("dot"),
        goal: { kind: "stage", stage: "yellowCross" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
    {
        id: "ycross-L",
        world: 5,
        icon: "🪝",
        title: "Yellow cross: the L",
        story: ["Hold the L so its two arms point to the back and to the left. Then do the move. You get a line."],
        alg: { name: "Yellow cross", moves: ALG.yellowCross },
        task: "Make the yellow cross on top.",
        setup: yellowShape("L"),
        goal: { kind: "stage", stage: "yellowCross" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
    {
        id: "ycross-line",
        world: 5,
        icon: "➖",
        title: "Yellow cross: the line",
        story: ["Hold the line left to right. Do the move. The cross appears. The same move did all three jobs."],
        alg: { name: "Yellow cross", moves: ALG.yellowCross },
        task: "Make the yellow cross on top.",
        setup: yellowShape("line"),
        goal: { kind: "stage", stage: "yellowCross" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
    {
        id: "yedges",
        world: 5,
        icon: "🎯",
        title: "Match the yellow edges",
        story: [
            "Turn the top layer until at least two yellow edges match the side centres below them.",
            "Hold the cube so the two matches are at the back and the right. Do this move. Look again. Repeat if needed. Then turn the top to line them all up.",
        ],
        alg: { name: "Edge swap", moves: ALG.edgeSwap },
        task: "Match all four yellow edges to their centres.",
        setup: inv(ALG.edgeSwap),
        goal: { kind: "stage", stage: "yellowEdges" },
        solution: parseSeq(ALG.edgeSwap),
        wrong: ["U", "R U R' U'", ALG.yellowCross],
    },
    {
        id: "ycorners",
        world: 5,
        icon: "📍",
        title: "Yellow corners into place",
        story: [
            "Now find the corners that sit between the right three centres. They may be twisted. That is fine for now.",
            "If one corner is in place, hold it at the front right. If none is, any hold works. Do this move. Repeat until all four corners are in place.",
        ],
        alg: { name: "Corner cycle", moves: ALG.cornerCycle },
        task: "Put every yellow corner between its three centres.",
        setup: inv(ALG.cornerCycle),
        goal: { kind: "stage", stage: "cornersPlaced" },
        solution: parseSeq(ALG.cornerCycle),
        wrong: ["U", ALG.edgeSwap, ALG.trigger],
    },
    {
        id: "ytwist",
        world: 5,
        icon: "🌪️",
        title: "Twist the last corners",
        story: [
            "The last step. Hold a twisted corner at the front right of the top. Repeat R' D' R D until its yellow sticker faces up. Two or four times.",
            "The cube looks wrecked while you do this. Do not worry. Then turn only the top layer to bring the next corner to the front right. Do not turn the whole cube.",
            "At the end, one last turn of the top layer finishes the cube.",
        ],
        alg: { name: "Corner twist", moves: ALG.cornerTwist },
        task: "Solve the cube.",
        setup: afterStage(41, 20, "cornersPlaced"),
        goal: { kind: "stage", stage: "solved" },
        solution: [],
        wrong: ["U", "R U R'", ALG.cornerTwist],
    },
    // ---------- world 6 ----------
    {
        id: "full-easy",
        world: 6,
        icon: "🥉",
        title: "A short scramble",
        story: ["Put everything together on a scramble of 10 moves. Ask the coach tab for the step you are on."],
        task: "Solve the cube.",
        setup: afterStage(51, 10, null),
        goal: { kind: "stage", stage: "solved" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
    {
        id: "full-real",
        world: 6,
        icon: "🥇",
        title: "A real scramble",
        story: ["20 random moves, like a real cube. No hints needed. You know all the steps. Go through them in order and the cube will fall."],
        task: "Solve the cube.",
        setup: afterStage(52, 20, null),
        goal: { kind: "stage", stage: "solved" },
        solution: [],
        wrong: ["U", "R", "F2"],
    },
];

// lessons without a written solution get the solver's moves for their goal
for (const l of LESSONS) {
    if (l.solution.length) continue;
    const stage: StageName = l.goal.kind === "stage" ? l.goal.stage : "solved";
    l.solution = tidyMoves(solveMoves(startCube(l), stage));
}

export const lessonIndex = (id: string) => LESSONS.findIndex((l) => l.id === id);
export const lessonsOf = (world: number) => LESSONS.filter((l) => l.world === world);
