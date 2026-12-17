// A tiny builder that writes origami step lists against the real paper model.
// Each call applies the move to the current paper and records one step with its before and after state.
import { bisector, dist, lineThrough, lerp, mid, side, type Line, type Pt } from "./geometry";
import { creasePaper, foldPaper, outline, pickedLayers, reverseFoldPaper, rotatePaper, splitForFold, squarePaper, turnPaper, type FoldSpec, type Morph, type Paper, type Turn } from "./paper";

export type ArrowKind = "valley" | "mountain" | "fold-unfold" | "turn" | "rotate" | "squash" | "reverse" | "inflate" | "open" | "none";

export type Step = {
    text: string;
    tip: string;
    op: "fold" | "crease" | "unfold" | "turn" | "rotate" | "morph";
    arrow: ArrowKind;
    before: Paper;
    after: Paper;
    fold?: FoldSpec;
    /** The fold line as it is drawn: the part that lies on the paper. */
    chord?: [Pt, Pt];
    turn?: Turn;
    rotate?: number;
    morph?: Morph;
    /** Extra points to circle ("meet here"). */
    dots?: Pt[];
    /** Extra helper lines drawn thin and dotted. */
    guides?: [Pt, Pt][];
    /** For an unfold step: the paper before the fold that is being undone, and that fold. */
    undo?: { base: Paper; fold: FoldSpec };
    /** True when the animation is a pre-drawn keyframe, not a real fold. */
    keyframe: boolean;
};

export type Words = { text: string; tip: string };

export type FoldOpts = {
    kind?: "valley" | "mountain";
    count?: number;
    /** make a crease and open the paper again */
    unfold?: boolean;
    dots?: Pt[];
    guides?: [Pt, Pt][];
};

/** The part of a fold line that lies on the layers being folded. */
export function chordOf(p: Paper, f: FoldSpec): [Pt, Pt] | undefined {
    const { moved } = splitForFold(p, f);
    let lo = Infinity;
    let hi = -Infinity;
    for (const l of moved) {
        for (const q of l.poly) {
            if (Math.abs(side(f.line, q)) < 1e-6) {
                const t = (q[0] - f.line.p[0]) * f.line.d[0] + (q[1] - f.line.p[1]) * f.line.d[1];
                lo = Math.min(lo, t);
                hi = Math.max(hi, t);
            }
        }
    }
    if (!isFinite(lo) || hi - lo < 1e-6) return undefined;
    const at = (t: number): Pt => [f.line.p[0] + f.line.d[0] * t, f.line.p[1] + f.line.d[1] * t];
    return [at(lo), at(hi)];
}

export class Builder {
    paper: Paper;
    steps: Step[] = [];
    constructor(start: Paper) {
        this.paper = start;
    }

    private push(s: Omit<Step, "before" | "after" | "keyframe"> & { keyframe?: boolean }, after: Paper) {
        this.steps.push({ ...s, keyframe: s.keyframe ?? false, before: this.paper, after });
        this.paper = after;
    }

    private spec(line: Line, movingPt: Pt, kind: "valley" | "mountain", count?: number): FoldSpec {
        const s = side(line, movingPt);
        return { line, moving: s >= 0 ? 1 : -1, kind, count };
    }

    private doFold(w: Words, f: FoldSpec, o: FoldOpts) {
        const chord = chordOf(this.paper, f);
        const base = { ...w, fold: f, chord, dots: o.dots, guides: o.guides };
        if (o.unfold) this.push({ ...base, op: "crease", arrow: "fold-unfold" }, creasePaper(this.paper, f.line, f.count === undefined ? undefined : pickedLayers(this.paper, f)));
        else this.push({ ...base, op: "fold", arrow: f.kind }, foldPaper(this.paper, f));
    }

    /** Fold point a onto point b. */
    onto(w: Words, a: Pt, b: Pt, o: FoldOpts = {}) {
        this.doFold(w, this.spec(bisector(a, b), a, o.kind ?? "valley", o.count), o);
    }

    /** Fold along the line through a and b. The side holding `movingPt` moves. */
    along(w: Words, a: Pt, b: Pt, movingPt: Pt, o: FoldOpts = {}) {
        this.doFold(w, this.spec(lineThrough(a, b), movingPt, o.kind ?? "valley", o.count), o);
    }

    /** Fold along a line as a reverse fold (keyframe animation). */
    reverse(w: Words, a: Pt, b: Pt, movingPt: Pt, inside = true, dots?: Pt[], only?: (l: import("./paper").Layer) => boolean) {
        const f = { ...this.spec(lineThrough(a, b), movingPt, "valley"), only };
        const chord = chordOf(this.paper, f);
        const after = reverseFoldPaper(this.paper, f, inside);
        this.push({ ...w, op: "morph", arrow: "reverse", fold: f, chord, morph: { from: this.paper.layers, to: after.layers }, keyframe: true, dots }, after);
    }

    /** Run flat folds on a scratch paper and show the result as one keyframe step (petal fold, collapse). */
    composite(w: Words, arrow: ArrowKind, fn: (p: Paper) => Paper, dots?: Pt[]) {
        const after = fn(this.paper);
        this.push({ ...w, op: "morph", arrow, morph: { from: this.paper.layers, to: after.layers }, keyframe: true, dots }, after);
    }

    /** Open the last fold again (the fold of step `index`). The crease stays. Animated as a real unfold. */
    unfold(w: Words, index: number) {
        const st = this.steps[index];
        const f = st.fold!;
        this.push({ ...w, op: "unfold", arrow: "none", undo: { base: st.before, fold: f } }, creasePaper(st.before, f.line, f.count === undefined ? undefined : pickedLayers(st.before, f)));
    }

    /** Open the paper out to the state before step `index`, keeping every fold from there on as a crease. */
    unfoldTo(w: Words, index: number) {
        let p = this.steps[index].before;
        for (const s of this.steps.slice(index)) {
            if (s.fold) p = creasePaper(p, s.fold.line, s.fold.count === undefined ? undefined : pickedLayers(p, s.fold));
        }
        this.push({ ...w, op: "morph", arrow: "none", morph: { from: this.paper.layers, to: p.layers }, keyframe: true }, p);
    }

    turnOver(w: Words, how: Turn = "horizontal") {
        const seen = this.steps.filter((s) => s.op === "turn").length;
        const text = seen === 0 ? w.text : w.text.replace(/\.$/, seen === 1 ? " again." : " once more.");
        this.push({ ...w, text, op: "turn", arrow: "turn", turn: how }, turnPaper(this.paper, how));
    }

    rotate(w: Words, deg: number) {
        this.push({ ...w, op: "rotate", arrow: "rotate", rotate: deg }, rotatePaper(this.paper, deg));
    }

    /** A pre-drawn keyframe step. `make` builds from/to layers for the current paper. */
    morph(w: Words, arrow: ArrowKind, make: (p: Paper) => Morph, dots?: Pt[]) {
        const m = make(this.paper);
        this.push({ ...w, op: "morph", arrow, morph: m, keyframe: true, dots }, { layers: m.to });
    }
}

export type Corners = { t: Pt; r: Pt; b: Pt; l: Pt };

/** Hull vertices, handy for choosing fold points. */
export const verts = (p: Paper) => outline(p);

export const extreme = (p: Paper, dir: "top" | "bottom" | "left" | "right"): Pt => {
    const v = verts(p);
    const key = (q: Pt) => (dir === "top" ? -q[1] : dir === "bottom" ? q[1] : dir === "left" ? -q[0] : q[0]);
    return v.reduce((a, b) => (key(b) > key(a) + 1e-9 ? b : a));
};

export { dist, lerp, mid, squarePaper };
