"use client";

import type { PointerEvent, Ref } from "react";
import type { Level } from "../../farm-planner/levels";
import type { Job, Quad } from "../../farm-planner/schedule";
import { QUAD_NAME, type MatrixAnswer } from "../../farm-planner/goal";

export const MW = 640;
export const MH = 452;
const X0 = 34;
const Y0 = 30;
const QW = 300;
const QH = 204;
const GAP = 4;
const CARD_W = 142;
const CARD_H = 38;

const POS: Record<Quad, [number, number]> = { do: [0, 0], plan: [1, 0], hand: [0, 1], drop: [1, 1] };
const FILL: Record<Quad, string> = { do: "#fee2e2", plan: "#dcfce7", hand: "#fef3c7", drop: "#e2e8f0" };
const EDGE: Record<Quad, string> = { do: "#dc2626", plan: "#16a34a", hand: "#d97706", drop: "#64748b" };
const TIP: Record<Quad, string> = { do: "Urgent and important: do it now", plan: "Important, not urgent: give it a date", hand: "Urgent, not important: hand it off", drop: "Neither: drop it" };
export const QUADS: Quad[] = ["do", "plan", "hand", "drop"];

const quadX = (q: Quad) => X0 + POS[q][0] * (QW + GAP);
const quadY = (q: Quad) => Y0 + POS[q][1] * (QH + GAP);

/** Which box is under a point (in SVG units), or null. */
export function quadAt(x: number, y: number): Quad | null {
    for (const q of QUADS) if (x >= quadX(q) && x < quadX(q) + QW && y >= quadY(q) && y < quadY(q) + QH) return q;
    return null;
}

const wrap = (text: string, per: number, lines: number) => {
    const words = text.split(" ");
    const out: string[] = [];
    let cur = "";
    for (const w of words) {
        if ((cur + " " + w).trim().length > per && cur) {
            out.push(cur);
            cur = w;
        } else cur = (cur + " " + w).trim();
    }
    if (cur) out.push(cur);
    if (out.length > lines) {
        const keep = out.slice(0, lines);
        keep[lines - 1] = `${keep[lines - 1].slice(0, per - 1)}…`;
        return keep;
    }
    return out;
};

export type MatrixProps = {
    level: Level;
    answer: MatrixAnswer;
    selected: string | null;
    hover: Quad | null;
    reveal: boolean; // mark right and wrong after "Check"
    svgRef?: Ref<SVGSVGElement>;
    onCardDown?: (id: string, e: PointerEvent) => void;
    onQuadTap?: (q: Quad) => void;
};

export default function MatrixBoard({ level, answer, selected, hover, reveal, svgRef, onCardDown, onQuadTap }: MatrixProps) {
    return (
        <svg ref={svgRef} viewBox={`0 0 ${MW} ${MH}`} className="w-full select-none rounded-2xl border-2 border-[#1e293b] bg-white" role="group" aria-label="The Eisenhower matrix">
            <text x={X0 + QW / 2} y={20} fontSize={13} fontWeight={700} textAnchor="middle" fill="#0f172a">
                Urgent
            </text>
            <text x={X0 + QW + GAP + QW / 2} y={20} fontSize={13} fontWeight={700} textAnchor="middle" fill="#0f172a">
                Not urgent
            </text>
            <text transform={`translate(16 ${Y0 + QH / 2}) rotate(-90)`} fontSize={13} fontWeight={700} textAnchor="middle" fill="#0f172a">
                Important
            </text>
            <text transform={`translate(16 ${Y0 + QH + GAP + QH / 2}) rotate(-90)`} fontSize={13} fontWeight={700} textAnchor="middle" fill="#0f172a">
                Not important
            </text>
            {QUADS.map((q) => {
                const mine = level.jobs.filter((j) => answer[j.id] === q);
                return (
                    <g key={q}>
                        <rect x={quadX(q)} y={quadY(q)} width={QW} height={QH} rx={12} fill={FILL[q]} stroke={hover === q ? "#2563eb" : EDGE[q]} strokeWidth={hover === q ? 4 : 2} style={{ cursor: onQuadTap ? "pointer" : "default" }} onClick={() => onQuadTap?.(q)} />
                        <text x={quadX(q) + 12} y={quadY(q) + 22} fontSize={15} fontWeight={800} fill={EDGE[q]} pointerEvents="none">
                            {QUAD_NAME[q]}
                        </text>
                        <text x={quadX(q) + 12} y={quadY(q) + 37} fontSize={10} fill="#475569" pointerEvents="none">
                            {TIP[q]}
                        </text>
                        {mine.map((j, i) => card(j, q, i))}
                    </g>
                );
            })}
        </svg>
    );

    function card(j: Job, q: Quad, i: number) {
        const x = quadX(q) + 8 + (i % 2) * (CARD_W + 6);
        const y = quadY(q) + 46 + Math.floor(i / 2) * (CARD_H + 5);
        const right = j.quad === q;
        const lines = wrap(j.name, 20, 2);
        return (
            <g key={j.id} role="button" tabIndex={0} aria-label={`${j.name}, in ${QUAD_NAME[q]}`} style={{ touchAction: "none", cursor: "grab", outline: "none" }} onPointerDown={(e) => onCardDown?.(j.id, e)}>
                <title>{j.name}</title>
                <rect x={x} y={y} width={CARD_W} height={CARD_H} rx={8} fill="#ffffff" stroke={reveal ? (right ? "#16a34a" : "#dc2626") : selected === j.id ? "#2563eb" : "#334155"} strokeWidth={reveal || selected === j.id ? 3 : 1.5} />
                <text x={x + 6} y={y + 24} fontSize={16}>
                    {j.icon}
                </text>
                {lines.map((ln, k) => (
                    <text key={k} x={x + 28} y={y + (lines.length === 1 ? 23 : 16 + k * 12)} fontSize={10} fontWeight={600} fill="#0f172a">
                        {ln}
                    </text>
                ))}
                {reveal && (
                    <text x={x + CARD_W - 6} y={y + 12} fontSize={11} textAnchor="end">
                        {right ? "✅" : "❌"}
                    </text>
                )}
            </g>
        );
    }
}
