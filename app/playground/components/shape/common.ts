import { useEffect, useRef, useState } from "react";
import type { Sfx } from "../../shape-builder/sound";

/** A callback the labs use to make little sounds. */
export type PlaySfx = (kind: Sfx) => void;

/** Turn a pointer position into the units of the SVG picture (works with any size and with touch). */
export function svgPoint(svg: SVGSVGElement, e: { clientX: number; clientY: number }): { x: number; y: number } {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
}

/** Scale and move points so they fit inside a box, keeping their shape. */
export function fitPoints<T extends { x: number; y: number }>(pts: T[], width: number, height: number, pad: number, maxScale = Infinity) {
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const w = Math.max(...xs) - minX || 1;
    const h = Math.max(...ys) - minY || 1;
    const s = Math.min((width - 2 * pad) / w, (height - 2 * pad) / h, maxScale);
    const ox = (width - w * s) / 2 - minX * s;
    const oy = (height - h * s) / 2 - minY * s;
    return { scale: s, map: (p: { x: number; y: number }) => ({ x: p.x * s + ox, y: p.y * s + oy }) };
}

/** Moves a number from 0 to `target` smoothly. Call `go(1)` or `go(0)`. */
export function useTween(ms: number) {
    const [t, setT] = useState(0);
    const raf = useRef(0);
    const now = useRef(0);
    useEffect(() => () => cancelAnimationFrame(raf.current), []);
    const go = (target: number) => {
        cancelAnimationFrame(raf.current);
        const from = now.current;
        let t0: number | null = null;
        const tick = (time: number) => {
            t0 ??= time;
            const k = Math.min(1, (time - t0) / (ms * Math.max(0.2, Math.abs(target - from))));
            const v = from + (target - from) * k;
            now.current = v;
            setT(v);
            if (k < 1) raf.current = requestAnimationFrame(tick);
        };
        raf.current = requestAnimationFrame(tick);
    };
    const set = (v: number) => {
        cancelAnimationFrame(raf.current);
        now.current = v;
        setT(v);
    };
    return { t, go, set };
}
