// What each stage of the beginner method is, in plain words. Used by the coach and the lessons.
import {
    crossEdgesDone,
    currentStage,
    firstLayerCornersDone,
    middleEdgesDone,
    topCornersPlaced,
    topEdgesMatching,
    yellowEdgesUp,
    type Cube,
    type StageName,
} from "./cube";
import { ALG } from "./solver";

export type StageInfo = { name: StageName; title: string; goal: string; how: string; alg?: { name: string; moves: string } };

export const STAGE_INFO: Record<StageName, StageInfo> = {
    cross: {
        name: "cross",
        title: "1. White cross",
        goal: "Four white edges around the white centre. Each one also matches the side centre next to it.",
        how: "Find a white edge. Bring it up to the top layer, turn the top until its side colour sits above the matching centre, then turn that face twice.",
    },
    firstLayer: {
        name: "firstLayer",
        title: "2. White corners",
        goal: "All four white corners in place. The whole white side is done and the side colours match.",
        how: "Put a white corner in the top layer, above the slot where it belongs. Repeat the trigger until the white sticker faces down.",
        alg: { name: "The trigger", moves: ALG.trigger },
    },
    twoLayers: {
        name: "twoLayers",
        title: "3. Middle layer",
        goal: "The four middle edges are home. Two full layers are solved.",
        how: "Find a top edge with no yellow. Match its front colour to a centre, then send it right or left with the matching move.",
        alg: { name: "Edge to the right", moves: ALG.middleRight },
    },
    yellowCross: {
        name: "yellowCross",
        title: "4. Yellow cross",
        goal: "Four yellow stickers on top that form a plus sign.",
        how: "Hold the yellow dot, L or line the right way and do the move. Repeat until you see the plus.",
        alg: { name: "Yellow cross", moves: ALG.yellowCross },
    },
    yellowEdges: {
        name: "yellowEdges",
        title: "5. Match the yellow edges",
        goal: "Each yellow edge has a side colour that matches the centre below it.",
        how: "Turn the top until two edges match. Hold those at the back and right, then do the move. Check again.",
        alg: { name: "Edge swap", moves: ALG.edgeSwap },
    },
    cornersPlaced: {
        name: "cornersPlaced",
        title: "6. Yellow corners in place",
        goal: "Each yellow corner sits between the three centres that match its colours. They may still be twisted.",
        how: "Hold a correct corner at the front right (or any if none are right) and do the move. Repeat if needed.",
        alg: { name: "Corner cycle", moves: ALG.cornerCycle },
    },
    solved: {
        name: "solved",
        title: "7. Twist the yellow corners",
        goal: "Every face is one colour.",
        how: "Put a twisted corner at the front right of the top. Repeat the move until its yellow faces up. Then turn only the top to bring the next corner. Do not worry when the cube looks messy in between.",
        alg: { name: "Corner twist", moves: ALG.cornerTwist },
    },
};

/** A short progress line for the coach, such as "White cross: 2 of 4 edges". */
export function stageProgress(cube: Cube): string {
    const s = currentStage(cube);
    switch (s) {
        case "cross":
            return `White cross: ${crossEdgesDone(cube)} of 4 edges home`;
        case "firstLayer":
            return `White corners: ${firstLayerCornersDone(cube)} of 4 home`;
        case "twoLayers":
            return `Middle layer: ${middleEdgesDone(cube)} of 4 edges home`;
        case "yellowCross":
            return `Yellow cross: ${yellowEdgesUp(cube)} of 4 yellow edges on top`;
        case "yellowEdges":
            return `Yellow edges: ${topEdgesMatching(cube)} of 4 match`;
        case "cornersPlaced":
            return `Yellow corners: ${topCornersPlaced(cube)} of 4 in place`;
        default:
            return "Last step: twist the corners";
    }
}
