"use client";

import type { Pic } from "../../emacs-dojo/missions";
import { parseShape, shapeRects } from "../../emacs-dojo/window-tree";

const AREA = { x: 0, y: 0, w: 64, h: 17 };

/** The goal as a picture: the text the buffer should hold (▮ is the cursor) and/or the window layout. */
export default function TargetPic({ pic }: { pic: Pic }) {
    const W = 192;
    const H = 102;
    const wins = pic.shape ? shapeRects(parseShape(pic.shape), AREA) : [];
    const sx = (W - 8) / AREA.w;
    const sy = (H - 8) / AREA.h;
    return (
        <div className="flex flex-wrap items-start gap-3">
            {pic.text !== undefined && (
                <pre className="max-h-40 min-w-32 max-w-full overflow-auto rounded-lg border-2 border-border bg-[#f8fafc] px-3 py-2 font-mono text-xs leading-snug text-[#0f172a]" aria-label="Target text">
                    {pic.text}
                </pre>
            )}
            {pic.shape && (
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-56" role="img" aria-label={`Goal layout with ${wins.length} window${wins.length === 1 ? "" : "s"}: ${wins.map((w) => w.name).join(", ")}`}>
                    <rect width={W} height={H} rx={8} fill="#e2e8f0" />
                    {wins.map((w, i) => {
                        const x = 4 + w.r.x * sx;
                        const y = 4 + w.r.y * sy;
                        const bw = w.r.w * sx;
                        const bh = w.r.h * sy;
                        return (
                            <g key={i}>
                                <rect x={x + 0.5} y={y + 0.5} width={bw - 1} height={bh - 1} rx={2} fill="#f8fafc" stroke="#475569" />
                                <rect x={x + 0.5} y={y + bh - 12.5} width={bw - 1} height={12} fill="#1e293b" />
                                <text x={x + bw / 2} y={y + bh - 4} textAnchor="middle" fontSize={8.5} fontFamily="ui-monospace, Menlo, Consolas, monospace" fill="#f8fafc">
                                    {w.name.length > 12 ? `${w.name.slice(0, 11)}…` : w.name}
                                </text>
                            </g>
                        );
                    })}
                </svg>
            )}
        </div>
    );
}
