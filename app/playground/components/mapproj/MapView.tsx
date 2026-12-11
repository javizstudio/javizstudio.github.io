"use client";

import { useId, useRef, type ReactNode } from "react";
import type { MapGeometry } from "../../map-projections/render";

export type Box = [number, number, number, number];

/** Turns a pointer position into SVG units, allowing for the picture being centred inside a taller or wider box. */
export function svgPoint(svg: SVGSVGElement, box: Box, e: { clientX: number; clientY: number }): [number, number] {
    const r = svg.getBoundingClientRect();
    const s = Math.min(r.width / box[2], r.height / box[3]);
    const ox = (r.width - box[2] * s) / 2;
    const oy = (r.height - box[3] * s) / 2;
    return [box[0] + (e.clientX - r.left - ox) / s, box[1] + (e.clientY - r.top - oy) / s];
}

/** Degrees of turn per pixel of drag, near the middle of a view where one map unit is one radian. */
const degPerPx = (svg: SVGSVGElement, box: Box) => {
    const r = svg.getBoundingClientRect();
    const s = Math.min(r.width / box[2], r.height / box[3]);
    return 57.2958 / (100 * s);
};

/**
 * The map picture: sea, grid, land, optional Tissot circles, and whatever the caller draws on top.
 * - onTap: a short press (not a drag) at a place on the map
 * - onTurn: dragging or arrow keys turn the view (globe style)
 * - onGrab: pointer down and move, for sliding things around
 */
export function MapView({
    g,
    tissot,
    label,
    children,
    onTap,
    onTurn,
    onGrab,
}: {
    g: MapGeometry;
    tissot?: boolean;
    label: string;
    children?: ReactNode;
    onTap?: (x: number, y: number) => void;
    onTurn?: (dLon: number, dLat: number) => void;
    onGrab?: (x: number, y: number) => void;
}) {
    const clipId = `map-clip-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
    const ref = useRef<SVGSVGElement>(null);
    const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
    const interactive = Boolean(onTap || onTurn || onGrab);
    return (
        <svg
            ref={ref}
            viewBox={g.viewBox}
            role="img"
            aria-label={label}
            tabIndex={onTurn || onGrab ? 0 : undefined}
            className={`w-full rounded-2xl bg-[#eff6ff] ${interactive ? "touch-none" : ""} ${onTurn ? "cursor-grab active:cursor-grabbing" : onGrab ? "cursor-move" : onTap ? "cursor-crosshair" : ""} select-none focus:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316]`}
            style={{ maxHeight: "70vh" }}
            onPointerDown={(e) => {
                if (!interactive || !ref.current) return;
                ref.current.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY, moved: 0 };
                if (onGrab) {
                    const [x, y] = svgPoint(ref.current, g.box, e);
                    onGrab(x, y);
                }
            }}
            onPointerMove={(e) => {
                const d = drag.current;
                if (!d || !ref.current) return;
                const dx = e.clientX - d.x;
                const dy = e.clientY - d.y;
                d.moved += Math.abs(dx) + Math.abs(dy);
                d.x = e.clientX;
                d.y = e.clientY;
                if (onTurn) {
                    const k = degPerPx(ref.current, g.box);
                    onTurn(-dx * k, dy * k);
                } else if (onGrab) {
                    const [x, y] = svgPoint(ref.current, g.box, e);
                    onGrab(x, y);
                }
            }}
            onPointerUp={(e) => {
                const d = drag.current;
                drag.current = null;
                if (d && ref.current && onTap && d.moved < 6) {
                    const [x, y] = svgPoint(ref.current, g.box, e);
                    onTap(x, y);
                }
            }}
            onPointerCancel={() => {
                drag.current = null;
            }}
            onKeyDown={(e) => {
                if (!onTurn) return;
                const k: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] };
                if (k[e.key]) {
                    e.preventDefault();
                    onTurn(k[e.key][0], k[e.key][1]);
                }
            }}
        >
            <defs>
                <clipPath id={clipId}>
                    <path d={g.outline} />
                </clipPath>
            </defs>
            <path d={g.outline} fill="#bfdbfe" />
            <g clipPath={`url(#${clipId})`}>
                <path d={g.graticule} fill="none" stroke="#60a5fa" strokeWidth={0.6} opacity={0.7} />
                <path d={g.land} fill="#86efac" fillRule="evenodd" stroke="#166534" strokeWidth={0.35} strokeLinejoin="round" />
                {tissot && g.tissot.map((d, i) => <path key={i} d={d} fill="#f97316" fillOpacity={0.55} stroke="#9a3412" strokeWidth={0.7} />)}
                {children}
            </g>
            <path d={g.outline} fill="none" stroke="#1e3a8a" strokeWidth={1.2} />
        </svg>
    );
}
