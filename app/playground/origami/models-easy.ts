// Easy models: cup, dog face, cat face.
import { extreme, lerp } from "./builder";
import type { Pt } from "./geometry";
import { ellipse, frameOfPaper, make, place, type Deco, type Model } from "./model-core";
import { squarePaper } from "./paper";

const K = 2 / (2 + Math.SQRT2); // 0.5858: where the cup flaps touch the opposite side

export const cup: Model = {
    id: "cup",
    name: "Paper cup",
    icon: "🥤",
    group: "model",
    level: 1,
    colour: "#38bdf8",
    blurb: "A cup that really holds a few sips of water.",
    note: "The last step opens the cup. That picture is a pre-drawn keyframe.",
    steps: make(squarePaper(true, true), (b) => {
        const t = extreme(b.paper, "top");
        const bo = extreme(b.paper, "bottom");
        b.onto({ text: "Fold the bottom corner up to the top corner to make a triangle.", tip: "Line up the corners and the edges first. Then press the crease." }, bo, t);
        const L = extreme(b.paper, "left");
        const R = extreme(b.paper, "right");
        const A = extreme(b.paper, "top");
        const Lp = lerp(R, A, K);
        const Rp = lerp(L, A, K);
        b.onto({ text: "Fold the left corner across so its tip touches the right edge. The folded edge should lie flat across the triangle.", tip: "The tip touches the right edge, it does not go past it. The top edge of the flap is level." }, L, Lp, { dots: [Lp] });
        b.onto({ text: "Fold the right corner across so its tip touches the left edge.", tip: "Fold both layers. Make both flaps the same height so the cup stands straight." }, R, Rp, { dots: [Rp] });
        const y = Lp[1];
        const topPt = extreme(b.paper, "top");
        b.along({ text: "Fold the top point of the front layer down.", tip: "Fold only the front layer. The point goes down into the cup like a pocket." }, [-50, y], [150, y], topPt, { count: 1 });
        b.turnOver({ text: "Turn the cup over.", tip: "Turn it like a page of a book. Keep the flaps at the bottom." });
        b.along({ text: "Fold the top point of this layer down too.", tip: "Same as before. Fold only the front layer." }, [-50, y], [150, y], extreme(b.paper, "top"), { count: 1 });
        b.morph({ text: "Open the cup. Pull the two sides apart and press the bottom flat.", tip: "Gently open the top with both hands. Pinch the corners to give the cup a square base." }, "open", (p) => ({
            from: p.layers,
            to: place(p, 0.7, [
                { poly: [[-30, -28], [30, -28], [20, 32], [-20, 32]], front: true },
                { poly: ellipse(0, -28, 30, 9), front: false },
            ]),
        }));
    }),
};


const dot = (c: Pt, r: number, fill: string): Deco => ({ t: "circle", c, r, fill });
const seg = (a: Pt, b: Pt, w = 1.6, stroke = "#1e293b"): Deco => ({ t: "line", a, b, w, stroke });

/** A point in the final paper's box: fx, fy are 0..1 across the bounding box. */
const at = (f: { c: Pt; w: number; h: number }, fx: number, fy: number): Pt => [f.c[0] + (fx - 0.5) * f.w, f.c[1] + (fy - 0.5) * f.h];

export const dog: Model = {
    id: "dog",
    name: "Dog face",
    icon: "🐶",
    group: "model",
    level: 1,
    colour: "#f59e0b",
    blurb: "Floppy ears and a friendly nose, from three folds.",
    steps: make(squarePaper(true, true), (b) => {
        b.onto({ text: "Fold the top corner down to the bottom corner to make a triangle. The long edge is at the top.", tip: "Line up the corners and the edges. Then press the crease flat." }, extreme(b.paper, "top"), extreme(b.paper, "bottom"));
        const L = extreme(b.paper, "left");
        const R = extreme(b.paper, "right");
        const A = extreme(b.paper, "bottom");
        b.along({ text: "Fold the left corner down to make a floppy ear.", tip: "Fold from the top edge to the side. Make the ear a small triangle, not too big." }, lerp(L, R, 0.28), lerp(L, A, 0.45), L);
        b.along({ text: "Fold the right corner down to make the other ear.", tip: "Make the second ear the same size as the first. Count the fold from the corner." }, lerp(R, L, 0.28), lerp(R, A, 0.45), R);
        const y = A[1] - 14;
        b.along({ text: "Fold the bottom point up a little. This is the dog's chin.", tip: "Only a small fold. The point should not reach the ears." }, [-50, y], [150, y], A);
    }),
    decor: (p) => {
        const f = frameOfPaper(p);
        return [dot(at(f, 0.32, 0.4), 3.6, "#1e293b"), dot(at(f, 0.68, 0.4), 3.6, "#1e293b"), dot(at(f, 0.5, 0.62), 5.5, "#1e293b"), seg(at(f, 0.5, 0.68), at(f, 0.5, 0.78)), seg(at(f, 0.5, 0.78), at(f, 0.42, 0.84)), seg(at(f, 0.5, 0.78), at(f, 0.58, 0.84))];
    },
};

const EAR_PHI = (25 * Math.PI) / 180;

export const cat: Model = {
    id: "cat",
    name: "Cat face",
    icon: "🐱",
    group: "model",
    level: 1,
    colour: "#a78bfa",
    blurb: "Two pointy ears that really stand up.",
    steps: make(squarePaper(true, true), (b) => {
        b.onto({ text: "Fold the top corner down to the bottom corner to make a triangle. The long edge is at the top.", tip: "Line up the corners and the edges. Then press the crease flat." }, extreme(b.paper, "top"), extreme(b.paper, "bottom"));
        const L = extreme(b.paper, "left");
        const R = extreme(b.paper, "right");
        const A = extreme(b.paper, "bottom");
        const d = 30;
        const s = d / (Math.cos(EAR_PHI) - Math.sin(EAR_PHI));
        const QL: Pt = [L[0] + d, L[1]];
        const PL: Pt = [QL[0] + s * Math.sin(EAR_PHI), QL[1] + s * Math.cos(EAR_PHI)];
        const QR: Pt = [R[0] - d, R[1]];
        const PR: Pt = [QR[0] - s * Math.sin(EAR_PHI), QR[1] + s * Math.cos(EAR_PHI)];
        b.along({ text: "Fold the left corner over. The fold leans in, so the corner pops up above the top edge. That is an ear.", tip: "Start the fold on the top edge, close to the corner, and lean it towards the middle." }, QL, PL, L);
        b.along({ text: "Fold the right corner over the same way to make the second ear.", tip: "Make both ears the same size. They should point up like a cat's." }, QR, PR, R);
        const y = A[1] - 16;
        b.along({ text: "Fold the bottom point up a little. This is the cat's chin.", tip: "A small fold is enough." }, [-50, y], [150, y], A);
    }),
    decor: (p) => {
        const f = frameOfPaper(p);
        return [dot(at(f, 0.33, 0.45), 3.6, "#1e293b"), dot(at(f, 0.67, 0.45), 3.6, "#1e293b"), dot(at(f, 0.5, 0.58), 3.8, "#ec4899"), seg(at(f, 0.25, 0.6), at(f, 0.05, 0.56), 1.2), seg(at(f, 0.25, 0.65), at(f, 0.05, 0.69), 1.2), seg(at(f, 0.75, 0.6), at(f, 0.95, 0.56), 1.2), seg(at(f, 0.75, 0.65), at(f, 0.95, 0.69), 1.2)];
    },
};

export const hat: Model = {
    id: "hat",
    name: "Paper hat (samurai helmet)",
    icon: "🪖",
    group: "model",
    level: 2,
    colour: "#dc2626",
    blurb: "A hat you can wear. Turn up the brim and it looks like a samurai helmet.",
    note: "A simple version of the classic paper hat. The last step is a pre-drawn keyframe.",
    steps: make(squarePaper(true), (b) => {
        b.along({ text: "Fold the top edge down to the bottom edge.", tip: "The folded edge is at the top, the open edges are at the bottom." }, [0, 50], [100, 50], [50, 0]);
        b.onto({ text: "Fold the top left corner down to the middle of the bottom edge.", tip: "The crease starts at the middle of the folded edge. Fold both layers together." }, [0, 50], [50, 100]);
        b.onto({ text: "Fold the top right corner down to the same point.", tip: "The two corners meet exactly in the middle. You now have a triangle." }, [100, 50], [50, 100]);
        const y = 82;
        const below = b.paper.layers.length;
        b.along({ text: "Fold the bottom edge of the front layers up. This is the brim.", tip: "Fold only the layers on the front. The back layer stays put." }, [-50, y], [150, y], [50, 100], { count: below - 1 });
        b.turnOver({ text: "Turn the hat over.", tip: "Turn it sideways like a page." });
        b.along({ text: "Fold the bottom edge up here too, to make the back brim.", tip: "Make the brim the same height as the front." }, [-50, y], [150, y], [50, 100]);
        b.morph({ text: "Put your thumbs inside the bottom and open the hat. Press the brim flat.", tip: "Open it gently so the paper does not rip. Turn the brim up like a samurai helmet." }, "open", (p) => ({
            from: p.layers,
            to: place(p, 0.8, [
                { poly: [[-34, 6], [-22, -30], [0, -40], [22, -30], [34, 6]], front: true },
                { poly: [[-44, 6], [44, 6], [38, 26], [-38, 26]], front: false },
                { poly: ellipse(0, 6, 44, 7), front: false },
            ]),
        }));
    }),
};

export const sailboat: Model = {
    id: "sailboat",
    name: "Sailboat",
    icon: "⛵",
    group: "model",
    level: 2,
    colour: "#0ea5e9",
    blurb: "A triangle sail on a little hull.",
    note: "A simplified boat made with four folds.",
    steps: make(squarePaper(true, true), (b) => {
        b.onto({ text: "Fold the bottom corner up to the top corner to make a triangle. The long edge is at the bottom.", tip: "Line up the corners and the edges. Then press the crease flat." }, extreme(b.paper, "bottom"), extreme(b.paper, "top"));
        const L = extreme(b.paper, "left");
        const R = extreme(b.paper, "right");
        const A = extreme(b.paper, "top");
        const base = L[1];
        b.along({ text: "Fold the bottom edge of the front layer up. This is the hull.", tip: "Make the fold level. Fold only the front layer." }, [-50, base - 14], [150, base - 14], [A[0], base], { count: 1 });
        b.turnOver({ text: "Turn the boat over.", tip: "Turn it sideways like a page." });
        b.along({ text: "Fold the bottom edge up here too.", tip: "Match the height of the first fold." }, [-50, base - 14], [150, base - 14], [A[0], base]);
        b.along({ text: "Fold the left corner behind to shape the end of the hull.", tip: "A mountain fold. Fold the corner away from you and keep it small.", }, [L[0] + 12, base], [L[0] + 12 + 15, base - 15], L, { kind: "mountain" });
        b.along({ text: "Fold the right corner behind too. Now your boat can sail.", tip: "Make both ends the same." }, [R[0] - 12, base], [R[0] - 12 - 15, base - 15], R, { kind: "mountain" });
    }),
};

export const EASY: Model[] = [cup, dog, cat, hat, sailboat];
