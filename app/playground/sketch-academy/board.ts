// Sketch Academy: the drawing board. A paper, the list of strokes, and undo/redo. No React, so it is testable.

import { Paper, PH, PW, type Box, type Grade, type SPoint, type Stroke, type Tool } from "./paper";

export const UNDO_LIMIT = 30;
type Snap = { tone: Float32Array; strokes: Stroke[] };

export class SketchBoard {
    readonly paper: Paper;
    /** everything drawn so far: what is on the paper is the result of these strokes */
    strokes: Stroke[] = [];
    private undoStack: Snap[] = [];
    private redoStack: Snap[] = [];
    private current: Stroke | null = null;
    private before: Snap | null = null;
    /** a locked board ignores new strokes (used when a timed drill has run out) */
    locked = false;
    lock(v: boolean) {
        this.locked = v;
    }

    constructor(w = PW, h = PH) {
        this.paper = new Paper(w, h);
    }

    get drawing() {
        return this.current !== null;
    }
    get canUndo() {
        return this.undoStack.length > 0;
    }
    get canRedo() {
        return this.redoStack.length > 0;
    }
    private snap(): Snap {
        return { tone: this.paper.snapshot(), strokes: this.strokes.slice() };
    }
    private push(stack: Snap[], s: Snap) {
        stack.push(s);
        if (stack.length > UNDO_LIMIT) stack.shift();
    }

    begin(tool: Tool, grade: Grade, size: number | undefined, p: SPoint): Box | null {
        if (this.locked || this.current) return null;
        this.before = this.snap();
        this.current = { tool, grade, size, pts: [p] };
        return this.paper.paintStroke(this.current, 0, 1);
    }
    /** Add a sample. Returns the box that changed, or null. Samples closer than half a pixel are skipped. */
    move(p: SPoint): Box | null {
        const s = this.current;
        if (!s) return null;
        const last = s.pts[s.pts.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) < 0.5) return null;
        s.pts.push(p);
        return this.paper.paintStroke(s, s.pts.length - 2, s.pts.length);
    }
    end(): boolean {
        const s = this.current;
        if (!s || !this.before) return false;
        this.current = null;
        this.strokes.push(s);
        this.push(this.undoStack, this.before);
        this.redoStack = [];
        this.before = null;
        return true;
    }
    private restore(s: Snap) {
        this.paper.restore(s.tone);
        this.strokes = s.strokes;
    }
    undo(): boolean {
        const s = this.undoStack.pop();
        if (!s) return false;
        this.push(this.redoStack, this.snap());
        this.restore(s);
        return true;
    }
    redo(): boolean {
        const s = this.redoStack.pop();
        if (!s) return false;
        this.push(this.undoStack, this.snap());
        this.restore(s);
        return true;
    }
    /** Wipe the paper. This can be undone, like any other step. */
    clear(): boolean {
        if (this.strokes.length === 0 && this.paper.totalTone() === 0) return false;
        this.push(this.undoStack, this.snap());
        this.redoStack = [];
        this.paper.clear();
        this.strokes = [];
        return true;
    }
    /** Start over with a fresh paper and no history */
    reset() {
        this.paper.clear();
        this.strokes = [];
        this.undoStack = [];
        this.redoStack = [];
        this.current = null;
        this.before = null;
        this.locked = false;
    }
}
