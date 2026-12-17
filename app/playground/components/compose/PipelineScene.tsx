"use client";

import type { RunResult, Status } from "../../compose-lab/ci";
import { layoutPipeline } from "../../compose-lab/scene-layout";
import { fmtTime } from "../sim";

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

const LOOK: Record<Status, { fill: string; stroke: string; mark: string }> = {
    success: { fill: "#bbf7d0", stroke: "#16a34a", mark: "✓" },
    failure: { fill: "#fecaca", stroke: "#dc2626", mark: "✗" },
    skipped: { fill: "#f1f5f9", stroke: "#94a3b8", mark: "–" },
    cancelled: { fill: "#fde68a", stroke: "#ca8a04", mark: "■" },
    waiting: { fill: "#bfdbfe", stroke: "#2563eb", mark: "…" },
    pending: { fill: "#f1f5f9", stroke: "#94a3b8", mark: "…" },
};

/** The jobs of one run as a graph (arrows are `needs`), plus a time line. */
export function PipelineScene({ run }: { run: RunResult }) {
    if (!run.jobs.length) {
        return (
            <svg viewBox="0 0 760 100" className="w-full" role="img" aria-label="No jobs ran">
                <rect x="8" y="8" width="744" height="84" rx="16" fill="#f8fafc" stroke="#cbd5e1" strokeDasharray="6 5" />
                <text x="380" y="56" textAnchor="middle" fontSize="14" fill="#475569">
                    {run.error ? "The workflow file is not valid. See the message below." : "No run started for this event."}
                </text>
            </svg>
        );
    }
    const s = layoutPipeline(run);
    const x = (t: number) => s.axisX + (t / s.total) * s.axisW;
    return (
        <svg viewBox={`0 0 ${s.width} ${s.height}`} className="w-full" role="img" aria-label={`Pipeline run: ${run.status}, total ${fmtTime(Math.round(run.total))}`}>
            <rect x="0" y="0" width={s.width} height={s.height} rx="14" fill="#f8fafc" />
            <text x={s.width - 16} y="18" textAnchor="end" fontSize="12.5" fontWeight="700" fill="#0f172a">
                Total {fmtTime(Math.round(run.total))} ({Math.round(run.total)} s)
            </text>
            {s.edges.map((e, i) => (
                <path key={i} d={`M ${e.x1} ${e.y1} C ${e.x1 + 20} ${e.y1}, ${e.x2 - 20} ${e.y2}, ${e.x2 - 4} ${e.y2}`} fill="none" stroke="#64748b" strokeWidth="1.8" markerEnd="url(#arrow)" />
            ))}
            <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
                </marker>
            </defs>
            {s.nodes.map((n, i) => {
                const lk = LOOK[n.job.status];
                const dur = Math.round(n.job.end - n.job.start);
                return (
                    <g key={i}>
                        <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="10" fill={lk.fill} stroke={lk.stroke} strokeWidth="2.2" strokeDasharray={n.job.status === "skipped" ? "5 4" : undefined} />
                        <text x={n.x + 10} y={n.y + 19} fontSize="12" fontWeight="700" fill="#0f172a">
                            {lk.mark} {clip(n.job.key, Math.max(10, Math.floor(n.w / 7.2)))}
                        </text>
                        <text x={n.x + 10} y={n.y + 35} fontSize="10.5" fill="#334155">
                            {n.job.status === "waiting" ? "waiting for review" : n.job.status === "skipped" ? "skipped" : n.job.status === "cancelled" ? `cancelled at ${fmtTime(Math.round(n.job.end))}` : `${fmtTime(Math.round(n.job.start))} → ${fmtTime(Math.round(n.job.end))} · ${dur} s`}
                        </text>
                    </g>
                );
            })}
            {/* time line */}
            <text x="16" y={s.axisY + 4} fontSize="11" fontWeight="700" fill="#475569">
                Time line
            </text>
            {s.ticks.map((t) => (
                <g key={t}>
                    <line x1={x(t)} x2={x(t)} y1={s.axisY - 4} y2={s.height - 20} stroke="#e2e8f0" />
                    <text x={x(t)} y={s.axisY + 4} textAnchor="middle" fontSize="9.5" fill="#64748b">
                        {t} s
                    </text>
                </g>
            ))}
            {s.bars.map((b, i) => {
                const lk = LOOK[b.job.status];
                const w = Math.max(2, x(b.job.end) - x(b.job.start));
                return (
                    <g key={i}>
                        <text x="16" y={b.y + 11} fontSize="10.5" fill="#334155">
                            {clip(b.job.key, 22)}
                        </text>
                        <rect x={x(b.job.start)} y={b.y} width={w} height="14" rx="4" fill={lk.fill} stroke={lk.stroke} />
                        {b.job.steps
                            .filter((st) => st.status !== "skipped" && st.dur > 0)
                            .map((st, k) => (
                                <line key={k} x1={x(st.start)} x2={x(st.start)} y1={b.y} y2={b.y + 14} stroke={lk.stroke} opacity="0.6" />
                            ))}
                    </g>
                );
            })}
        </svg>
    );
}
