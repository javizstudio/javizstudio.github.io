// Middle models: paper plane, heart, fox, jumping frog, fortune teller.
import { extreme, lerp } from "./builder";
import type { Pt } from "./geometry";
import { frameOfPaper, make, place, type Deco, type Model } from "./model-core";
import { squarePaper } from "./paper";

const TL: Pt = [0, 0];
const TR: Pt = [100, 0];
const C: Pt = [50, 50];

const dot = (c: Pt, r: number, fill: string): Deco => ({ t: "circle", c, r, fill });
const at = (f: { c: Pt; w: number; h: number }, fx: number, fy: number): Pt => [f.c[0] + (fx - 0.5) * f.w, f.c[1] + (fy - 0.5) * f.h];

export const plane: Model = {
    id: "plane",
    name: "Paper plane (dart)",
    icon: "✈️",
    group: "model",
    level: 2,
    colour: "#3b82f6",
    blurb: "The classic dart. It flies far when the folds are neat.",
    note: "The last step opens the wings. That picture is a pre-drawn keyframe.",
    steps: make(squarePaper(true), (b) => {
        b.along({ text: "Fold the left edge to the right edge, press, then open. This is the middle line.", tip: "A neat middle line makes the plane fly straight." }, [50, 0], [50, 100], TL, { unfold: true });
        b.onto({ text: "Fold the top left corner to the middle line.", tip: "The top edge lies along the middle line. The corner lands on the middle line." }, TL, C);
        b.onto({ text: "Fold the top right corner to the middle line too.", tip: "Now the top is a sharp point. Press the creases flat." }, TR, C);
        const d = Math.hypot(50, 50);
        b.onto({ text: "Fold the slanted left edge to the middle line.", tip: "The fold starts at the nose. The edge lies exactly along the middle line." }, [0, 50], [50, d]);
        b.onto({ text: "Fold the slanted right edge to the middle line.", tip: "Both sides must be the same, so the plane is balanced." }, [100, 50], [50, d]);
        b.along({ text: "Fold the plane in half backwards. The middle line is the top of the plane.", tip: "A mountain fold. Fold the left half behind the right half." }, [50, -10], [50, 110], [20, 60], { kind: "mountain" });
        const xr = extreme(b.paper, "right")[0];
        const apex = extreme(b.paper, "top");
        const bottom = extreme(b.paper, "bottom")[1];
        const cb: Pt = [50 + (xr - 50) * 0.55, bottom];
        b.along({ text: "Fold the wing down. The fold starts at the nose.", tip: "Keep the top edge of the wing straight along the bottom edge of the body." }, apex, cb, [50.5, bottom - 1], { count: 1 });
        b.turnOver({ text: "Turn the plane over.", tip: "Keep the nose pointing up." });
        b.along({ text: "Fold the other wing down the same way.", tip: "Make the wings match. Then open them flat." }, apex, cb, [50.5, bottom - 1], { count: 1 });
        b.morph({ text: "Open both wings out flat, like a letter T from the front. Ready to fly!", tip: "Bend the wing tips up a little. Throw gently, nose slightly up." }, "open", (p) => ({
            from: p.layers,
            to: place(p, 0.9, [
                { poly: [[0, -48], [-46, 30], [-6, 22], [0, 40]], front: true },
                { poly: [[0, -48], [46, 30], [6, 22], [0, 40]], front: true },
                { poly: [[-5, 22], [5, 22], [0, 44]], front: false },
            ]),
        }));
    }),
};

export const heart: Model = {
    id: "heart",
    name: "Heart",
    icon: "❤️",
    group: "model",
    level: 2,
    colour: "#f43f5e",
    blurb: "Two round lobes and a pointed tip.",
    note: "A simple folded heart with two lobes. The lobes are small flaps.",
    steps: make(squarePaper(false, true), (b) => {
        b.onto({ text: "White side up. Fold the top corner down to the bottom corner to make a triangle. The long edge is at the top.", tip: "Line up the corners and the edges. Then press the crease flat." }, extreme(b.paper, "top"), extreme(b.paper, "bottom"));
        const L = extreme(b.paper, "left");
        const R = extreme(b.paper, "right");
        const phi = (22 * Math.PI) / 180;
        const d = 36;
        const s = d / (Math.cos(phi) - Math.sin(phi));
        const QL: Pt = [L[0] + d, L[1]];
        const QR: Pt = [R[0] - d, R[1]];
        b.along({ text: "Fold the left corner over so it pops up above the top edge. This makes one lobe.", tip: "The fold leans in a little. The corner should stand up, not lie flat." }, QL, [QL[0] + s * Math.sin(phi), QL[1] + s * Math.cos(phi)], L);
        b.along({ text: "Fold the right corner over the same way to make the second lobe.", tip: "Make both lobes the same size." }, QR, [QR[0] - s * Math.sin(phi), QR[1] + s * Math.cos(phi)], R);
        b.turnOver({ text: "Turn the heart over. The colour is on the front now.", tip: "Turn it sideways like a page." });
    }),
};

export const fox: Model = {
    id: "fox",
    name: "Fox face",
    icon: "🦊",
    group: "model",
    level: 3,
    colour: "#f97316",
    blurb: "Tall ears, white cheeks and a pointy nose.",
    steps: make(squarePaper(false, true), (b) => {
        b.onto({ text: "White side up. Fold the top corner down to the bottom corner to make a triangle.", tip: "Line up the corners and the edges. Then press the crease flat." }, extreme(b.paper, "top"), extreme(b.paper, "bottom"));
        const L = extreme(b.paper, "left");
        const R = extreme(b.paper, "right");
        const A = extreme(b.paper, "bottom");
        const phi = (22 * Math.PI) / 180;
        const d = 34;
        const s = d / (Math.cos(phi) - Math.sin(phi));
        const QL: Pt = [L[0] + d, L[1]];
        const QR: Pt = [R[0] - d, R[1]];
        b.along({ text: "Fold the left corner over so it stands up as an ear.", tip: "Lean the fold in a little. The white inside of the ear shows." }, QL, [QL[0] + s * Math.sin(phi), QL[1] + s * Math.cos(phi)], L);
        b.along({ text: "Fold the right corner over the same way to make the other ear.", tip: "Make both ears the same height." }, QR, [QR[0] - s * Math.sin(phi), QR[1] + s * Math.cos(phi)], R);
        const t = 60;
        const up: Pt = [A[0], A[1] - t];
        b.onto({ text: "Fold the lower left edge in to the middle line. The white cheek shows.", tip: "The fold starts at the bottom point. Keep it neat so the cheek is a triangle." }, lerp(A, L, t / 100), up);
        b.onto({ text: "Fold the lower right edge in to the middle line.", tip: "Match the left cheek." }, lerp(A, R, t / 100), up);
    }),
    decor: (p) => {
        const f = frameOfPaper(p);
        return [dot(at(f, 0.36, 0.5), 3.4, "#1e293b"), dot(at(f, 0.64, 0.5), 3.4, "#1e293b"), dot(at(f, 0.5, 0.95), 4, "#1e293b")];
    },
};

export const MID: Model[] = [plane, heart, fox];
