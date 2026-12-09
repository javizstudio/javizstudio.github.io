"use client";

import { fromShape, rects } from "../../tmux-dojo/pane-tree";
import type { Pic } from "../../tmux-dojo/missions";

const AREA = { x: 0, y: 0, w: 80, h: 23 };

/** A small picture of the goal: the pane layout, the pane to end in, and what the status line should say. */
export default function TargetPic({ pic }: { pic: Pic }) {
    const W = 168;
    const H = 96;
    const panes = pic.shape ? [...rects(fromShape(pic.shape, AREA), AREA)] : [];
    const sx = (W - 8) / AREA.w;
    const sy = 68 / AREA.h;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-60" role="img" aria-label={`Goal picture${pic.shape ? ` with ${panes.length} pane${panes.length === 1 ? "" : "s"}` : ""}${pic.status ? `, status line ${pic.status}` : ""}`}>
            <rect width={W} height={H} rx={8} fill="#0b1020" />
            {pic.shape &&
                panes.map(([id, r]) => (
                    <rect key={id} x={4 + r.x * sx + 0.5} y={4 + r.y * sy + 0.5} width={r.w * sx - 1} height={r.h * sy - 1} rx={2} fill="#111c33" stroke={pic.hl === id ? "#22c55e" : "#64748b"} strokeWidth={pic.hl === id ? 2 : 1} />
                ))}
            {!pic.shape && <text x={W / 2} y={40} textAnchor="middle" fontSize={11} fill="#94a3b8">no pane layout to match</text>}
            <rect x={4} y={76} width={W - 8} height={16} rx={2} fill="#22c55e" />
            <text x={8} y={87.5} fontSize={9} fontFamily="ui-monospace, Menlo, Consolas, monospace" fill="#0f172a">
                {pic.status ?? "(status line as usual)"}
            </text>
        </svg>
    );
}
