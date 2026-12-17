"use client";

import { useEffect, useRef } from "react";
import type { SketchBoard } from "../../sketch-academy/board";
import { Paper, posterize, PH, PW, stepValue, type Box, type Grade, type SPoint, type Stroke, type Tool } from "../../sketch-academy/paper";
import type { Guide } from "../../sketch-academy/refs";
import type { SketchSound } from "./sound";
import { drawGuides, drawValues } from "./canvas-draw";

export type ValuesMode = 0 | 5 | 9;

type Props = {
    board: SketchBoard;
    /** changes whenever the paper changes by something other than a pen stroke (undo, redo, clear, a new drill) */
    version: number;
    tool: Tool;
    grade: Grade;
    size: number;
    /** the pressure used for a mouse or a finger. A pen reports its own. */
    pressure: number;
    guides: Guide[];
    showGuides: boolean;
    answer: Guide[] | null;
    valuesMode: ValuesMode;
    zoom: number;
    /** strokes to replay on a layer above the paper ("Watch me") */
    demo: Stroke[] | null;
    onDemoDone: () => void;
    onStrokeEnd: () => void;
    sound: SketchSound;
    label: string;
};

const union = (a: Box | null, b: Box | null): Box | null => (!a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

export default function DrawingBoard({ board, version, tool, grade, size, pressure, guides, showGuides, answer, valuesMode, zoom, demo, onDemoDone, onStrokeEnd, sound, label }: Props) {
    const baseRef = useRef<HTMLCanvasElement>(null);
    const guideRef = useRef<HTMLCanvasElement>(null);
    const valuesRef = useRef<HTMLCanvasElement>(null);
    const demoRef = useRef<HTMLCanvasElement>(null);
    const imgRef = useRef<ImageData | null>(null);
    const lastRef = useRef<{ x: number; y: number; t: number } | null>(null);

    function flush(box: Box | null) {
        const c = baseRef.current;
        const ctx = c?.getContext("2d");
        if (!c || !ctx) return;
        if (!imgRef.current) imgRef.current = ctx.createImageData(PW, PH);
        const img = imgRef.current;
        const b = box ?? { x0: 0, y0: 0, x1: PW, y1: PH };
        const x0 = Math.max(0, b.x0);
        const y0 = Math.max(0, b.y0);
        const x1 = Math.min(PW, b.x1);
        const y1 = Math.min(PH, b.y1);
        if (x1 <= x0 || y1 <= y0) return;
        board.paper.toRGBA(img.data, { x0, y0, x1, y1 });
        ctx.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0);
    }

    // the paper, after undo, redo, clear or a new drill
    useEffect(() => {
        flush(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [board, version]);

    // guides and the construction overlay
    useEffect(() => {
        const ctx = guideRef.current?.getContext("2d");
        if (!ctx) return;
        ctx.clearRect(0, 0, PW, PH);
        if (showGuides) drawGuides(ctx, guides, { color: "rgba(37,99,235,0.6)" });
        if (answer) drawGuides(ctx, answer, { color: "rgba(234,88,12,0.85)", width: 2 });
    }, [guides, showGuides, answer]);

    // "show my values"
    useEffect(() => {
        const ctx = valuesRef.current?.getContext("2d");
        if (!ctx) return;
        if (valuesMode === 0) {
            ctx.clearRect(0, 0, PW, PH);
            return;
        }
        const steps = posterize(board.paper.values(), valuesMode);
        const v = new Float32Array(PW * PH);
        for (let i = 0; i < v.length; i++) v[i] = stepValue(steps[i], valuesMode);
        drawValues(ctx, v, PW, PH);
    }, [valuesMode, board, version]);

    // replay a demonstration
    useEffect(() => {
        const c = demoRef.current;
        const ctx = c?.getContext("2d");
        if (!c || !ctx) return;
        ctx.clearRect(0, 0, PW, PH);
        if (!demo) return;
        const paper = new Paper(PW, PH);
        const img = ctx.createImageData(PW, PH);
        let si = 0;
        let pi = 0;
        let raf = 0;
        let done: ReturnType<typeof setTimeout> | undefined;
        const step = () => {
            let budget = 36;
            let box: Box | null = null;
            while (budget > 0 && si < demo.length) {
                const s = demo[si];
                const to = Math.min(s.pts.length, pi + budget + 1);
                box = union(box, paper.paintStroke(s, pi, to));
                budget -= to - 1 - pi || 1;
                if (to >= s.pts.length) {
                    si++;
                    pi = 0;
                } else pi = to - 1;
            }
            if (box) {
                paper.toRGBA(img.data, box);
                const x0 = Math.max(0, box.x0);
                const y0 = Math.max(0, box.y0);
                const x1 = Math.min(PW, box.x1);
                const y1 = Math.min(PH, box.y1);
                ctx.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0);
            }
            if (si < demo.length) raf = requestAnimationFrame(step);
            else done = setTimeout(onDemoDone, 1600);
        };
        raf = requestAnimationFrame(step);
        return () => {
            cancelAnimationFrame(raf);
            if (done) clearTimeout(done);
            ctx.clearRect(0, 0, PW, PH);
        };
    }, [demo, onDemoDone]);

    function pointOf(e: PointerEvent | React.PointerEvent): SPoint {
        const rect = baseRef.current!.getBoundingClientRect();
        const pen = e.pointerType === "pen";
        return {
            x: ((e.clientX - rect.left) * PW) / rect.width,
            y: ((e.clientY - rect.top) * PH) / rect.height,
            p: pen ? (e.pressure > 0 ? e.pressure : 0.5) : pressure,
            t: e.timeStamp,
            tx: pen ? e.tiltX : 0,
            ty: pen ? e.tiltY : 0,
        };
    }
    function down(e: React.PointerEvent<HTMLDivElement>) {
        if (valuesMode !== 0 || demo) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = pointOf(e);
        const box = board.begin(tool, grade, tool === "pencil" ? undefined : size, p);
        lastRef.current = { x: p.x, y: p.y, t: p.t };
        flush(box);
    }
    function move(e: React.PointerEvent<HTMLDivElement>) {
        if (!board.drawing) return;
        const native = e.nativeEvent;
        const events = typeof native.getCoalescedEvents === "function" && native.getCoalescedEvents().length ? native.getCoalescedEvents() : [native];
        let box: Box | null = null;
        let speed = 0;
        for (const ev of events) {
            const p = pointOf(ev);
            box = union(box, board.move(p));
            const last = lastRef.current;
            if (last && p.t > last.t) speed = (Math.hypot(p.x - last.x, p.y - last.y) / (p.t - last.t)) * 1000;
            lastRef.current = { x: p.x, y: p.y, t: p.t };
        }
        flush(box);
        if (tool === "pencil") sound.scratch(speed, pointOf(e).p);
    }
    function up() {
        sound.stopScratch();
        lastRef.current = null;
        if (board.end()) onStrokeEnd();
    }

    const cls = "pointer-events-none absolute inset-0 h-full w-full";
    return (
        <div className="max-h-[78vh] overflow-auto rounded-2xl border-4 border-[#1e293b] bg-[#e2e8f0]">
            <div
                role="img"
                aria-label={label}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                className="relative select-none"
                style={{ width: `${zoom * 100}%`, aspectRatio: `${PW} / ${PH}`, touchAction: "none", cursor: valuesMode === 0 && !demo ? "crosshair" : "default" }}
            >
                <canvas ref={baseRef} width={PW} height={PH} className="absolute inset-0 h-full w-full" />
                <canvas ref={guideRef} width={PW} height={PH} className={cls} />
                <canvas ref={demoRef} width={PW} height={PH} className={cls} style={{ opacity: demo ? 0.92 : 0 }} />
                <canvas ref={valuesRef} width={PW} height={PH} className={cls} style={{ opacity: valuesMode ? 1 : 0 }} />
            </div>
        </div>
    );
}
