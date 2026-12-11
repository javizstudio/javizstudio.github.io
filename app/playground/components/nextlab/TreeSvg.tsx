"use client";

import { flatten, layoutTree, type CNode, type RenderResult } from "../../next-lab/render-sim";
import type { Val } from "../../next-lab/types";

const W = 118;
const H = 52;
const GX = 14;
const GY = 38;

function fmt(v: Val | undefined) {
    return typeof v === "boolean" ? (v ? "true" : "false") : String(v);
}

/** The component tree. Boxes that rendered in the last event are amber, memo skips are dashed blue, new boxes get a green edge. */
export function TreeSvg({ root, values, last, runId }: { root: CNode; values: Record<string, Val>; last: RenderResult | null; runId: number }) {
    const visible = (n: CNode) => !n.showIf || Boolean(values[n.showIf]);
    const { placed, width, height } = layoutTree(root, visible);
    const byId = new Map(flatten(root).map((n) => [n.id, n]));
    const px = (x: number) => 8 + x * (W + GX);
    const py = (y: number) => 8 + y * (H + GY);
    const vw = 16 + (width - 1) * (W + GX) + W;
    const vh = 16 + (height - 1) * (H + GY) + H;
    const pos = new Map(placed.map((p) => [p.id, p]));
    return (
        <svg viewBox={`0 0 ${vw} ${vh}`} className="w-full" role="img" aria-label="Component tree. Boxes that rendered are highlighted." style={{ maxHeight: 340 }}>
            {placed.map((p) => {
                if (!p.parent) return null;
                const a = pos.get(p.parent)!;
                return <path key={`l-${p.id}`} d={`M${px(a.x) + W / 2} ${py(a.y) + H} C${px(a.x) + W / 2} ${py(a.y) + H + GY / 2} ${px(p.x) + W / 2} ${py(p.y) - GY / 2} ${px(p.x) + W / 2} ${py(p.y)}`} fill="none" stroke="#94a3b8" strokeWidth={2} />;
            })}
            {placed.map((p) => {
                const n = byId.get(p.id)!;
                const rendered = last?.rendered.includes(p.id) ?? false;
                const skipped = last?.skipped.includes(p.id) ?? false;
                const fresh = last?.mounted.includes(p.id) ?? false;
                const own = [...Object.keys(n.state ?? {}), ...Object.keys(n.refs ?? {})];
                const refKeys = new Set(Object.keys(n.refs ?? {}));
                const reason = last?.reasons[p.id];
                const times = last?.renderCounts[p.id] ?? 0;
                const fill = rendered ? "#fde68a" : skipped ? "#dbeafe" : "#f1f5f9";
                const stroke = fresh ? "#16a34a" : rendered ? "#d97706" : skipped ? "#2563eb" : "#94a3b8";
                return (
                    <g key={`${p.id}-${rendered ? runId : 0}`} transform={`translate(${px(p.x)} ${py(p.y)})`}>
                        <rect width={W} height={H} rx={10} fill={fill} stroke={stroke} strokeWidth={rendered || skipped ? 3 : 2} strokeDasharray={skipped ? "6 4" : undefined}>
                            {rendered && <animate attributeName="fill" values="#f97316;#fde68a" dur="0.9s" fill="freeze" />}
                        </rect>
                        <text x={W / 2} y={19} textAnchor="middle" fontSize={15} fontWeight={700} fill="#0f172a">
                            {n.id}
                            {n.memo ? " ·memo" : ""}
                        </text>
                        <text x={W / 2} y={33} textAnchor="middle" fontSize={11} fill="#334155">
                            {own.length ? own.map((k) => `${refKeys.has(k) ? "ref " : ""}${k}=${fmt(values[`${p.id}.${k}`])}`).join("  ") : n.consumes ? "reads context" : n.provides ? "context provider" : " "}
                        </text>
                        <text x={W / 2} y={46} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={rendered ? "#92400e" : skipped ? "#1d4ed8" : "#64748b"}>
                            {rendered ? `rendered: ${reason}${times > 1 ? ` ×${times}` : ""}` : skipped ? "memo: skipped" : last ? "not rendered" : "—"}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}
