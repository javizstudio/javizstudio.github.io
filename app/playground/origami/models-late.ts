// Harder models: jumping frog, fortune teller, crane, balloon, tulip.
import { extreme, lerp } from "./builder";
import { bisector, lineThrough, meetLine, side, type Pt } from "./geometry";
import { prelimMorph, PRELIM, waterbombMorph } from "./bases";
import { frameOfPaper, make, place, type Deco, type Model } from "./model-core";
import { foldPaper, reverseFoldPaper, splitAlong, squarePaper, type FoldSpec, type Paper } from "./paper";

const TL: Pt = [0, 0];
const TR: Pt = [100, 0];
const BL: Pt = [0, 100];
const BR: Pt = [100, 100];
const C: Pt = [50, 50];

const dot = (c: Pt, r: number, fill: string): Deco => ({ t: "circle", c, r, fill });
const at = (f: { c: Pt; w: number; h: number }, fx: number, fy: number): Pt => [f.c[0] + (fx - 0.5) * f.w, f.c[1] + (fy - 0.5) * f.h];

export const frog: Model = {
    id: "frog",
    name: "Jumping frog",
    icon: "🐸",
    group: "model",
    level: 3,
    colour: "#22c55e",
    blurb: "Press the back and the frog hops.",
    note: "A simple jumping frog. It hops best on a stiff square of paper.",
    steps: make(squarePaper(true), (b) => {
        b.along({ text: "Fold the left edge to the right edge, press, then open. This is the middle line.", tip: "Make the crease sharp." }, [50, 0], [50, 100], TL, { unfold: true });
        b.onto({ text: "Fold the top left corner to the middle line.", tip: "The top edge lies along the middle line." }, TL, C);
        b.onto({ text: "Fold the top right corner to the middle line too. The top is a point now.", tip: "Make both sides the same." }, TR, C);
        b.along({ text: "Fold the left side in to the middle line.", tip: "Fold from the top to the bottom in one straight line." }, [25, -10], [25, 110], [10, 80]);
        b.along({ text: "Fold the right side in to the middle line.", tip: "The two sides do not overlap. They just touch in the middle." }, [75, -10], [75, 110], [90, 80]);
        b.along({ text: "Fold the bottom edge up to the middle.", tip: "This makes the back legs. Fold the whole width." }, [-10, 75], [110, 75], BL);
        b.along({ text: "Fold the paper in half backwards. Fold the left half behind the right half.", tip: "A mountain fold. The frog stands on its folded edge." }, [50, -10], [50, 110], [30, 50], { kind: "mountain" });
        b.along({ text: "Fold the back edge up, to make a spring. The first fold of a Z.", tip: "Fold the whole width. Keep the edges level." }, [-10, 62], [110, 62], [60, 74]);
        b.along({ text: "Fold the tip of the back down again. Now the back is a Z shape. Slide a finger over the back to make the frog jump.", tip: "Make the Z fold with the back legs flat. The tip folds down over the spring." }, [-10, 55], [110, 55], [60, 52], { count: 1 });
    }),
    decor: (p) => {
        const f = frameOfPaper(p);
        return [dot(at(f, 0.36, 0.12), 3.2, "#1e293b"), dot(at(f, 0.64, 0.12), 3.2, "#1e293b")];
    },
};

export const teller: Model = {
    id: "fortune-teller",
    name: "Fortune teller",
    icon: "🔮",
    group: "model",
    level: 3,
    colour: "#a855f7",
    blurb: "A game you play with your fingers. Write colours, numbers and secret notes inside.",
    note: "The last step is a pre-drawn keyframe.",
    steps: make(squarePaper(true), (b) => {
        const sq = (t: Pt, desc: string) => b.onto({ text: `Fold the ${desc} corner to the middle.`, tip: "Match the tip of the corner exactly to the centre point. Press the edges flat." }, t, C);
        sq(TL, "top left");
        sq(TR, "top right");
        sq(BL, "bottom left");
        sq(BR, "bottom right");
        b.turnOver({ text: "Turn the paper over.", tip: "The smooth side is up now." });
        const t = extreme(b.paper, "top");
        const r = extreme(b.paper, "right");
        const bo = extreme(b.paper, "bottom");
        const l = extreme(b.paper, "left");
        b.onto({ text: "Fold the top corner to the middle again.", tip: "The same as before. All four corners meet in the middle." }, t, C);
        b.onto({ text: "Fold the right corner to the middle.", tip: "Press each fold flat." }, r, C);
        b.onto({ text: "Fold the bottom corner to the middle.", tip: "Take care that the edges meet and do not overlap." }, bo, C);
        b.onto({ text: "Fold the left corner to the middle. Now the square has four flaps on each side.", tip: "Here you can open the flaps and write secret notes under them." }, l, C);
        b.morph({ text: "Fold the square in half, then push your thumbs and fingers under the four corners. Pinch them together, and it opens into four points.", tip: "Slide a thumb and a finger of each hand under the flaps. Squeeze, and open and close the points." }, "open", (p) => ({
            from: p.layers,
            to: place(p, 1.1, [
                { poly: [[-30, -4], [0, -40], [30, -4], [0, 8]], front: true },
                { poly: [[-30, 4], [0, 40], [30, 4], [0, -8]], front: true },
                { poly: [[-40, 0], [0, -14], [0, 14]], front: false },
                { poly: [[40, 0], [0, -14], [0, 14]], front: false },
            ]),
        }));
    }),
};

// ---------- crane ----------

/** The petal fold on the front layer: both lower edges go to the middle line, then the bottom point lifts up. All flat folds. */
function petal(p: Paper): Paper {
    const { t, l, r, b } = PRELIM;
    const lp: Pt = [50, b[1] - 50];
    const specs = (to: Pt, from: Pt): FoldSpec => {
        const line = bisector(from, to);
        return { line, moving: side(line, from) >= 0 ? 1 : -1, kind: "valley", count: 1 };
    };
    const fl = specs(lp, l);
    const fr = specs(lp, r);
    let q = foldPaper(p, fl);
    q = foldPaper(q, fr);
    const xl = meetLine(fl.line, t, l)!;
    const xr = meetLine(fr.line, t, r)!;
    const lift = lineThrough(xl, xr);
    return foldPaper(q, { line: lift, moving: side(lift, b) >= 0 ? 1 : -1, kind: "valley", count: 3 });
}

export const crane: Model = {
    id: "crane",
    name: "Crane",
    icon: "🦢",
    group: "model",
    level: 5,
    colour: "#ef4444",
    blurb: "The traditional paper crane. A thousand cranes make a wish come true, says the old story.",
    note: "Long but worth it. The collapses and the petal folds are shown as pre-drawn keyframes.",
    steps: make(squarePaper(false), (b) => {
        b.onto({ text: "Fold the bottom left corner to the top right corner, press, then open.", tip: "White side up for the diagonal creases. The colour is hidden inside the base." }, BL, TR, { unfold: true });
        b.onto({ text: "Fold the bottom right corner to the top left corner, press, then open.", tip: "Run your nail along each crease so it is sharp." }, BR, TL, { unfold: true });
        b.turnOver({ text: "Turn the paper over.", tip: "The coloured side is up now." });
        b.along({ text: "Fold the bottom edge to the top edge, press, then open.", tip: "Valley folds. Fold towards you." }, [0, 50], [100, 50], BL, { unfold: true });
        b.along({ text: "Fold the left edge to the right edge, press, then open.", tip: "Now you have eight creases that meet in the middle." }, [50, 0], [50, 100], TL, { unfold: true });
        b.morph({ text: "Push the three top corners down to the bottom corner. The paper collapses flat. This is the preliminary base.", tip: "The four corners meet at the bottom point, the middle of the paper is the top." }, "squash", prelimMorph, [[50, 50]]);
        const { t, l, r, b: bo } = PRELIM;
        const lp: Pt = [50, bo[1] - 50];
        const front = (n: number) => {
            const w2 = n === 0 ? "front" : "back";
            b.onto({ text: `Fold the lower left edge of the ${w2} flap to the middle line.`, tip: "Only the front layer. The fold starts at the bottom point." }, l, lp, { count: 1, unfold: true });
            b.onto({ text: `Fold the lower right edge of the ${w2} flap to the middle line too.`, tip: "Make both sides the same." }, r, lp, { count: 1, unfold: true });
            const a = meetLine(bisector(l, lp), t, l)!;
            const c2 = meetLine(bisector(r, lp), t, r)!;
            b.along({ text: `Fold the top point of the ${w2} flap down along the line where the two creases end.`, tip: "This crease is a guide. It joins the ends of the two creases." }, a, c2, t, { count: 1, unfold: true });
            b.composite({ text: n === 0 ? "Petal fold. Lift the bottom point of the front flap up as far as it goes, and the sides fold in. Press flat." : "Petal fold again on this side. Lift the bottom point up, let the sides fold in, and press flat.", tip: "Lift slowly. The sides come in by themselves. The top flap opens like a window." }, "squash", petal, [[50, 85]]);
        };
        front(0);
        b.turnOver({ text: "Turn the paper over.", tip: "Keep the closed point at the top." });
        front(1);
        // bird base. Now the legs: narrow the lower diamond.
        b.onto({ text: "This is the bird base. Fold the lower left edges to the middle line. Do the front and the back together.", tip: "The fold starts at the bottom point. It makes the two legs thin." }, l, lp, { count: 2 });
        b.onto({ text: "Fold the lower right edges to the middle line too.", tip: "Both sides must be the same." }, r, lp, { count: 2 });
        // The two legs: split the lower part down the middle, then reverse fold each half.
        const lowerLeg = (leftSide: boolean) => (l2: { poly: Pt[] }) => {
            const cx = l2.poly.reduce((a, q) => a + q[0], 0) / l2.poly.length;
            const cy = l2.poly.reduce((a, q) => a + q[1], 0) / l2.poly.length;
            return cy > 42 && (leftSide ? cx < 50 : cx > 50);
        };
        const NECK_A: Pt = [50, 50];
        const NECK_B: Pt = [32.7, 60];
        const TAIL_B: Pt = [67.3, 60];
        const legs = (p: Paper): Paper => {
            const sp = splitAlong(p, lineThrough([50, 0], [50, 100]));
            const neck = reverseFoldPaper(sp, { line: lineThrough(NECK_A, NECK_B), moving: side(lineThrough(NECK_A, NECK_B), [50, 85]) >= 0 ? 1 : -1, kind: "valley", only: lowerLeg(true) }, true);
            return reverseFoldPaper(neck, { line: lineThrough(NECK_A, TAIL_B), moving: side(lineThrough(NECK_A, TAIL_B), [50, 85]) >= 0 ? 1 : -1, kind: "valley", only: lowerLeg(false) }, true);
        };
        b.composite({ text: "Open the two legs. Fold one up for the neck and one up for the tail. These are inside reverse folds.", tip: "Crease first, then push the point up inside the leg. Fold it flat and sharp." }, "reverse", legs, [[50, 82]]);
        // the head: reverse fold the end of the neck
        const neckTip = (() => {
            const pts = b.paper.layers.flatMap((l2) => l2.poly).filter((q) => q[0] < 45);
            return pts.reduce((a, q) => (q[1] < a[1] ? q : a), [50, 99] as Pt);
        })();
        const hc: Pt = [neckTip[0] + 6, neckTip[1] + 6];
        const ha = (7.5 * Math.PI) / 180;
        const hb: Pt = [hc[0] + Math.cos(ha) * 10, hc[1] + Math.sin(ha) * 10];
        b.composite({ text: "Fold the tip of the neck down inside to make the head. This is a small inside reverse fold.", tip: "Make the head small. A big fold makes a big head!" }, "reverse", (p) => {
            const ln = lineThrough(hc, hb);
            return reverseFoldPaper(p, { line: ln, moving: side(ln, neckTip) >= 0 ? 1 : -1, kind: "valley", only: (l2) => Math.min(...l2.poly.map((q) => q[0])) < 27 }, true);
        }, [neckTip]);
        b.morph({ text: "Fold the wings down and pull them gently apart. The crane is ready!", tip: "Hold the body underneath and pull the wings out. Press the body flat on the bottom. The crane can stand." }, "open", (p) => ({
            from: p.layers,
            to: place(p, 0.9, [
                { poly: [[-2, 8], [44, -34], [14, 8]], front: false },
                { poly: [[-22, 10], [22, 6], [14, 26], [-16, 28]], front: true },
                { poly: [[-18, 12], [-34, -30], [-26, -30], [-8, 16]], front: true },
                { poly: [[-34, -30], [-48, -24], [-34, -22], [-26, -30]], front: false },
                { poly: [[18, 10], [50, 0], [16, 20]], front: true },
                { poly: [[-10, 10], [28, -40], [10, 10]], front: true },
            ]),
        }));
    }),
};

// ---------- balloon and tulip ----------

function waterbombSteps(b: import("./builder").Builder) {
    b.along({ text: "Fold the bottom edge to the top edge, press, then open.", tip: "Colour side up for the middle lines." }, [0, 50], [100, 50], BL, { unfold: true });
    b.along({ text: "Fold the left edge to the right edge, press, then open.", tip: "Press each crease flat." }, [50, 0], [50, 100], TL, { unfold: true });
    b.turnOver({ text: "Turn the paper over.", tip: "The white side is up now." });
    b.onto({ text: "Fold the bottom left corner to the top right corner, press, then open.", tip: "These diagonal creases are valley folds." }, BL, TR, { unfold: true });
    b.onto({ text: "Fold the bottom right corner to the top left corner, press, then open.", tip: "Now the paper has a star of eight creases." }, BR, TL, { unfold: true });
    b.morph({ text: "Push the left and right edges in and the top edge down. The paper folds flat into a triangle. This is the waterbomb base.", tip: "The middle lines go in like mountains. The diagonals fold like valleys." }, "squash", waterbombMorph, [[50, 50]]);
}

function cornersUp(b: import("./builder").Builder) {
    const apex = extreme(b.paper, "top");
    const l = extreme(b.paper, "left");
    const r = extreme(b.paper, "right");
    b.onto({ text: "Fold the left corner up to the top point. Fold all the layers together.", tip: "The corner lands exactly on the top point." }, l, apex);
    b.onto({ text: "Fold the right corner up to the top point too. The paper is a diamond now.", tip: "Both corners meet on the middle line." }, r, apex);
}

export const balloon: Model = {
    id: "balloon",
    name: "Balloon (water bomb)",
    icon: "🎈",
    group: "model",
    level: 4,
    colour: "#fb7185",
    blurb: "Fold it flat, then blow it up like a real balloon.",
    note: "The inflating step is a pre-drawn keyframe. Use stiff paper that is not too thin.",
    steps: make(squarePaper(true), (b) => {
        waterbombSteps(b);
        cornersUp(b);
        const apex = extreme(b.paper, "top");
        const l = extreme(b.paper, "left");
        const r = extreme(b.paper, "right");
        b.along({ text: "Fold the top point of the front layer down. Tuck it into the pocket.", tip: "Tuck the flap into the pocket so it stays shut. A snug flap holds the air." }, [l[0] - 5, apex[1] + (l[1] - apex[1]) * 0.5], [r[0] + 5, apex[1] + (l[1] - apex[1]) * 0.5], apex, { count: 1 });
        b.turnOver({ text: "Turn the paper over.", tip: "Keep the top point at the top." });
        b.along({ text: "Do the same on this side. Fold the top down and tuck it in.", tip: "Tuck it in neatly." }, [l[0] - 5, apex[1] + (l[1] - apex[1]) * 0.5], [r[0] + 5, apex[1] + (l[1] - apex[1]) * 0.5], extreme(b.paper, "top"), { count: 1 });
        b.morph({ text: "Blow into the little hole at the bottom. The balloon puffs up into a cube-like ball.", tip: "Blow gently. Bat it into the air and keep it up!" }, "inflate", (p) => ({
            from: p.layers,
            to: place(p, 0.9, [
                { poly: [[-36, -22], [0, -42], [36, -22], [36, 20], [0, 40], [-36, 20]], front: true },
                { poly: [[-36, -22], [0, -2], [0, 40], [-36, 20]], front: true },
                { poly: [[36, -22], [0, -2], [0, 40], [36, 20]], front: true },
                { poly: [[-36, -22], [0, -42], [36, -22], [0, -2]], front: true },
            ]),
        }));
    }),
};

export const tulip: Model = {
    id: "tulip",
    name: "Tulip",
    icon: "🌷",
    group: "model",
    level: 4,
    colour: "#f43f5e",
    blurb: "A tulip bud made from the waterbomb base.",
    note: "A simplified tulip. The bud is the waterbomb shape. The last step is a pre-drawn keyframe.",
    steps: make(squarePaper(true), (b) => {
        waterbombSteps(b);
        cornersUp(b);
        const sideFold = (which: "left" | "right", text: string, tip: string) => {
            const c = extreme(b.paper, which);
            const top = extreme(b.paper, "top");
            const bot = extreme(b.paper, "bottom");
            b.along({ text, tip }, lerp(c, top, 0.3), lerp(c, bot, 0.3), c, { count: 1 });
        };
        sideFold("left", "Fold the left point of the front flap in a little. This shapes one side of the bud.", "A small fold. Keep the crease straight and up and down.");
        sideFold("right", "Fold the right point of the front flap in the same way.", "Make both sides match, so the tulip is balanced.");
        b.morph({ text: "Blow into the hole at the bottom to puff up the bud. Add a green stem and a leaf.", tip: "Draw a stem with a green pen, or tape the tulip to a straw." }, "inflate", (p) => ({
            from: p.layers,
            to: place(p, 0.9, [
                { poly: [[-4, 10], [4, 10], [4, 48], [-4, 48]], front: false },
                { poly: [[-30, -34], [-14, -10], [-10, 20], [0, 32], [10, 20], [14, -10], [30, -34], [14, -26], [0, -38], [-14, -26]], front: true },
                { poly: [[0, -38], [-14, -26], [-10, 18], [0, 30], [10, 18], [14, -26]], front: true },
            ]),
        }));
    }),
};

export const LATE: Model[] = [frog, teller, balloon, tulip, crane];
