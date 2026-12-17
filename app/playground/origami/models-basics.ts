// Basics lessons: the folds and bases every model uses.
import { extreme, lerp } from "./builder";
import { dist, type Pt } from "./geometry";
import { prelimMorph, waterbombMorph } from "./bases";
import { make, type Model } from "./model-core";
import { squarePaper } from "./paper";

const TL: Pt = [0, 0];
const TR: Pt = [100, 0];
const BL: Pt = [0, 100];
const BR: Pt = [100, 100];

export const valleyMountain: Model = {
    id: "valley-mountain",
    name: "Valley and mountain folds",
    icon: "⛰️",
    group: "basics",
    level: 0,
    colour: "#f97316",
    blurb: "The two folds that all origami is made of.",
    steps: make(squarePaper(true), (b) => {
        b.along({ text: "Valley fold. Fold the bottom edge up to the top edge. The crease makes a valley.", tip: "A valley fold is drawn with a dashed line. Press the crease flat with your thumbnail." }, [0, 50], [100, 50], BL);
        b.unfold({ text: "Open it again. The crease stays as a thin line.", tip: "Open the paper slowly. A sharp crease is easier to fold again." }, 0);
        b.turnOver({ text: "Turn the paper over, like turning a page.", tip: "The coloured side goes down. The white side is now on top." });
        b.along({ text: "Mountain fold. Fold the bottom half back and behind. The crease points up like a mountain.", tip: "A mountain fold is drawn with a dash and dot line. The paper goes behind, away from you." }, [0, 50], [100, 50], BL, { kind: "mountain" });
    }),
};

export const foldUnfold: Model = {
    id: "fold-unfold",
    name: "Fold and unfold",
    icon: "✚",
    group: "basics",
    level: 0,
    colour: "#ec4899",
    blurb: "Make guide creases so you know where to fold next.",
    steps: make(squarePaper(true), (b) => {
        b.along({ text: "Fold the bottom edge to the top edge, press, then open it again.", tip: "An arrow with two heads means fold and unfold. Only a crease is left." }, [0, 50], [100, 50], BL, { unfold: true });
        b.along({ text: "Fold the left edge to the right edge, press, then open it again.", tip: "Line up the edges first. Then press from the middle outwards." }, [50, 0], [50, 100], TL, { unfold: true });
        b.onto({ text: "Fold the bottom left corner to the top right corner, press, then open.", tip: "Corner to corner. Make sure the other two corners line up too." }, BL, TR, { unfold: true });
        b.onto({ text: "Fold the bottom right corner to the top left corner, press, then open.", tip: "Now the paper has four creases that cross in the middle. Many models start like this." }, BR, TL, { unfold: true });
    }),
};

export const kiteBase: Model = {
    id: "kite-base",
    name: "Kite base",
    icon: "🪁",
    group: "basics",
    level: 0,
    colour: "#14b8a6",
    blurb: "Two edges fold to the middle line. The paper looks like a kite.",
    steps: make(squarePaper(true, true), (b) => {
        const t = extreme(b.paper, "top");
        const bo = extreme(b.paper, "bottom");
        const l = extreme(b.paper, "left");
        const r = extreme(b.paper, "right");
        b.onto({ text: "Fold the left corner to the right corner, press, then open. This is the middle line.", tip: "Match the corners exactly. The middle line is your guide." }, l, r, { unfold: true });
        const k = 100 / dist(t, bo);
        b.onto({ text: "Fold the upper left edge down to the middle line.", tip: "The fold starts at the top corner. The edge and the middle line must touch all the way." }, l, lerp(t, bo, k));
        b.onto({ text: "Fold the upper right edge to the middle line too. This is the kite base.", tip: "Both folds start at the same top corner. The kite has a thin point at the top." }, r, lerp(t, bo, k));
    }),
};

export const preliminaryBase: Model = {
    id: "preliminary-base",
    name: "Preliminary base (square base)",
    icon: "◆",
    group: "basics",
    level: 0,
    colour: "#8b5cf6",
    blurb: "The start of the crane and many other models.",
    note: "The last step is a pre-drawn keyframe. The paper really does collapse like this.",
    steps: make(squarePaper(true), (b) => {
        b.onto({ text: "Fold the bottom left corner to the top right corner, press, then open.", tip: "Colour side up for the diagonal creases." }, BL, TR, { unfold: true });
        b.onto({ text: "Fold the bottom right corner to the top left corner, press, then open.", tip: "Run your nail along each crease so it is sharp." }, BR, TL, { unfold: true });
        b.turnOver({ text: "Turn the paper over.", tip: "Now the white side is up." });
        b.along({ text: "Fold the bottom edge to the top edge, press, then open.", tip: "These are valley folds. Fold towards you." }, [0, 50], [100, 50], BL, { unfold: true });
        b.along({ text: "Fold the left edge to the right edge, press, then open.", tip: "Now you have eight creases that meet in the middle." }, [50, 0], [50, 100], TL, { unfold: true });
        b.morph({ text: "Push the three top corners down to the bottom corner. The sides fold in and the paper collapses flat.", tip: "Pinch the sides together with the middle line pointing up. The four corners meet at the bottom point." }, "squash", prelimMorph, [[50, 50]]);
    }),
};

export const waterbombBase: Model = {
    id: "waterbomb-base",
    name: "Waterbomb base",
    icon: "🔺",
    group: "basics",
    level: 0,
    colour: "#ef4444",
    blurb: "A flat triangle that opens into the balloon.",
    note: "The last step is a pre-drawn keyframe. The paper really does collapse like this.",
    steps: make(squarePaper(true), (b) => {
        b.along({ text: "Fold the bottom edge to the top edge, press, then open.", tip: "Colour side up for the middle lines." }, [0, 50], [100, 50], BL, { unfold: true });
        b.along({ text: "Fold the left edge to the right edge, press, then open.", tip: "Press each crease flat." }, [50, 0], [50, 100], TL, { unfold: true });
        b.turnOver({ text: "Turn the paper over.", tip: "The white side is up now." });
        b.onto({ text: "Fold the bottom left corner to the top right corner, press, then open.", tip: "These diagonal creases are valley folds." }, BL, TR, { unfold: true });
        b.onto({ text: "Fold the bottom right corner to the top left corner, press, then open.", tip: "Now the paper has a star of eight creases." }, BR, TL, { unfold: true });
        b.morph({ text: "Push the left and right edges in and the top edge down. The paper folds flat into a triangle.", tip: "The middle lines go in like mountains, the diagonals fold like valleys. All four edges meet at the bottom." }, "squash", waterbombMorph, [[50, 50]]);
    }),
};

export const BASICS: Model[] = [valleyMountain, foldUnfold, kiteBase, preliminaryBase, waterbombBase];
