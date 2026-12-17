"use client";

import { useRef } from "react";
import { cellKey, cellsArea, cellsConnected, cellsPerimeter, parseCell } from "../../shape-builder/geometry";
import { svgPoint, type PlaySfx } from "./common";

/** Tap or drag across squares to place tiles. The board shows the area and the distance round. */
export default function TilesLab({ cols, rows, cells, onChange, sfx }: { cols: number; rows: number; cells: string[]; onChange: (c: string[]) => void; sfx: PlaySfx }) {
    const svg = useRef<SVGSVGElement>(null);
    const paint = useRef<boolean | null>(null);
    const cell = 44;
    const pad = 10;
    const set = new Set(cells);
    const at = (e: React.PointerEvent) => {
        const p = svgPoint(svg.current!, e);
        const x = Math.floor((p.x - pad) / cell);
        const y = Math.floor((p.y - pad) / cell);
        return x >= 0 && y >= 0 && x < cols && y < rows ? cellKey(x, y) : null;
    };
    const apply = (k: string | null) => {
        if (!k || paint.current === null || set.has(k) === paint.current) return;
        onChange(paint.current ? [...cells, k] : cells.filter((c) => c !== k));
        sfx("snap");
    };
    const edges: React.ReactNode[] = [];
    for (const k of set) {
        const { x, y } = parseCell(k);
        const X = pad + x * cell;
        const Y = pad + y * cell;
        if (!set.has(cellKey(x, y - 1))) edges.push(<line key={`${k}t`} x1={X} y1={Y} x2={X + cell} y2={Y} />);
        if (!set.has(cellKey(x, y + 1))) edges.push(<line key={`${k}b`} x1={X} y1={Y + cell} x2={X + cell} y2={Y + cell} />);
        if (!set.has(cellKey(x - 1, y))) edges.push(<line key={`${k}l`} x1={X} y1={Y} x2={X} y2={Y + cell} />);
        if (!set.has(cellKey(x + 1, y))) edges.push(<line key={`${k}r`} x1={X + cell} y1={Y} x2={X + cell} y2={Y + cell} />);
    }
    return (
        <div className="flex flex-col items-center gap-2">
            <svg
                ref={svg}
                viewBox={`0 0 ${cols * cell + pad * 2} ${rows * cell + pad * 2}`}
                className="w-full max-w-lg touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-white"
                role="group"
                aria-label="Tile board. Tap squares to add or remove tiles."
                onPointerDown={(e) => {
                    const k = at(e);
                    if (!k) return;
                    paint.current = !set.has(k);
                    apply(k);
                }}
                onPointerMove={(e) => paint.current !== null && apply(at(e))}
                onPointerUp={() => (paint.current = null)}
                onPointerCancel={() => (paint.current = null)}
                onPointerLeave={() => (paint.current = null)}
            >
                {Array.from({ length: cols * rows }, (_, i) => {
                    const x = i % cols;
                    const y = Math.floor(i / cols);
                    const on = set.has(cellKey(x, y));
                    return (
                        <rect
                            key={i}
                            x={pad + x * cell}
                            y={pad + y * cell}
                            width={cell}
                            height={cell}
                            fill={on ? "#38bdf8" : "#f8fafc"}
                            stroke="#cbd5e1"
                            strokeWidth={1.5}
                            tabIndex={0}
                            role="checkbox"
                            aria-checked={on}
                            aria-label={`Square ${x + 1} across, ${y + 1} down`}
                            onKeyDown={(e) => {
                                if (e.key === " " || e.key === "Enter") {
                                    e.preventDefault();
                                    const k = cellKey(x, y);
                                    onChange(on ? cells.filter((c) => c !== k) : [...cells, k]);
                                    sfx("snap");
                                }
                            }}
                        />
                    );
                })}
                <g stroke="#dc2626" strokeWidth={4} strokeLinecap="round">
                    {edges}
                </g>
            </svg>
            <p className="flex flex-wrap justify-center gap-x-5 text-lg font-extrabold">
                <span>Area: {cellsArea(cells)}</span>
                <span className="text-[#dc2626]">Way round: {cellsPerimeter(cells)}</span>
            </p>
            {cells.length > 0 && !cellsConnected(cells) && <p className="text-sm font-semibold text-[#b45309]">The tiles should all touch along their sides.</p>}
        </div>
    );
}
