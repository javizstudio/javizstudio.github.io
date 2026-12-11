"use client";

import type { KeyboardEvent, PointerEvent, Ref } from "react";
import { LANE_H, LEFT, HEAD, RAIN_H, RES_H, geometry, laneTop, slotX } from "../../farm-planner/geometry";
import type { Level } from "../../farm-planner/levels";
import { effDur, jobById, type Job, type Report, type Schedule } from "../../farm-planner/schedule";

export const KIND_FILL: Record<string, string> = { barn: "#fecaca", field: "#bbf7d0", market: "#bfdbfe", office: "#e9d5ff", home: "#fed7aa", task: "#e2e8f0" };
export const kindFill = (k: string) => KIND_FILL[k] ?? "#e2e8f0";
const WORKERS = ["Worker 1", "Worker 2", "Worker 3", "Worker 4"];
const RES_ICON: Record<string, string> = { tractor: "🚜", cart: "🛒" };

export type Ghost = { id: string; start: number; lane: number; ok: boolean };

export type BoardProps = {
    level: Level;
    schedule: Schedule;
    report: Report;
    selected: string | null;
    draggingId: string | null;
    ghost: Ghost | null;
    playhead: number | null;
    svgRef?: Ref<SVGSVGElement>;
    onCardDown?: (id: string, e: PointerEvent) => void;
    onCardKey?: (id: string, e: KeyboardEvent) => void;
    onCellTap?: (slot: number, lane: number) => void;
};

const short = (name: string, width: number) => {
    const max = Math.max(3, Math.floor(width / 6.4));
    return name.length > max ? `${name.slice(0, max - 1)}…` : name;
};

export default function FarmBoard({ level, schedule, report, selected, draggingId, ghost, playhead, svgRef, onCardDown, onCardKey, onCellTap }: BoardProps) {
    const g = geometry(level);
    const sel = selected ? jobById(level, selected) : undefined;
    const bad = new Set(report.issues.filter((i) => i.blocking).flatMap((i) => [i.job, i.other ?? i.job]));
    const timeOf = (i: number) => (level.labels[i] ?? "").split(" ").pop() ?? "";
    const dayOf = (i: number) => ((level.labels[i] ?? "").includes(" ") ? (level.labels[i] ?? "").split(" ")[0] : "");
    const every = g.cw >= 50 ? 1 : 2;

    const card = (j: Job) => {
        const e = schedule[j.id];
        const d = effDur(j, e);
        const x = slotX(g, e.start) + 2;
        const y = laneTop(g, e.lane) + 5;
        const w = d * g.cw - 4;
        const h = LANE_H - 10;
        const late = (report.lateness[j.id] ?? 0) > 0;
        const isBad = bad.has(j.id);
        const isSel = selected === j.id;
        return (
            <g
                key={j.id}
                role="button"
                tabIndex={0}
                aria-label={`${j.name}, ${d} hour${d === 1 ? "" : "s"}, starts ${level.labels[e.start]}, worker ${e.lane + 1}${isBad ? ", has a problem" : ""}${late ? ", late" : ""}`}
                style={{ touchAction: "none", cursor: "grab", outline: "none", opacity: draggingId === j.id ? 0.35 : 1 }}
                onPointerDown={(ev) => onCardDown?.(j.id, ev)}
                onKeyDown={(ev) => onCardKey?.(j.id, ev)}
            >
                <title>{j.name}</title>
                <rect x={x} y={y} width={w} height={h} rx={9} fill={kindFill(j.kind)} stroke={isBad ? "#dc2626" : isSel ? "#2563eb" : "#334155"} strokeWidth={isBad || isSel ? 3 : 1.5} />
                {isBad && <rect x={x} y={y} width={w} height={h} rx={9} fill="url(#farm-hatch)" />}
                <text x={x + 6} y={y + 19} fontSize={17}>
                    {j.icon}
                </text>
                <text x={x + 28} y={y + 17} fontSize={11} fontWeight={700} fill="#0f172a">
                    {short(j.name, w - 30)}
                </text>
                <text x={x + 6} y={y + h - 6} fontSize={10} fill="#334155">
                    {d}h{j.flex ? " ↔" : ""}
                </text>
                {late && (
                    <text x={x + w - 5} y={y + h - 6} fontSize={10} fontWeight={700} fill="#b91c1c" textAnchor="end">
                        +{report.lateness[j.id]}h late
                    </text>
                )}
            </g>
        );
    };

    // idle slots: empty hours on a worker before its last job ends
    const idle: [number, number][] = [];
    for (let l = 0; l < level.lanes; l++) {
        const mine = report.placed.filter((id) => schedule[id].lane === l);
        if (!mine.length) continue;
        const end = Math.max(...mine.map((id) => report.finish[id]));
        for (let s = 0; s < end; s++) if (!mine.some((id) => report.start[id] <= s && s < report.finish[id])) idle.push([s, l]);
    }

    return (
        <svg ref={svgRef} viewBox={`0 0 ${g.W} ${g.H}`} className="w-full select-none rounded-2xl border-2 border-[#1e293b] bg-white" style={{ minWidth: Math.min(g.W, 560) }} role="group" aria-label="The timeline board">
            <defs>
                <pattern id="farm-hatch" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width={8} height={8} fill="#fecaca" opacity={0.35} />
                    <line x1={0} y1={0} x2={0} y2={8} stroke="#dc2626" strokeWidth={3} opacity={0.5} />
                </pattern>
            </defs>
            {/* time header */}
            <rect x={0} y={0} width={g.W} height={HEAD} fill="#f1f5f9" />
            {Array.from({ length: level.slots }, (_, i) => (
                <g key={i}>
                    {dayOf(i) && dayOf(i) !== dayOf(i - 1) && (
                        <text x={slotX(g, i) + 3} y={13} fontSize={11} fontWeight={700} fill="#334155">
                            {dayOf(i)}
                        </text>
                    )}
                    {i % every === 0 && (
                        <text x={slotX(g, i) + 3} y={30} fontSize={11} fill="#475569">
                            {timeOf(i)}
                        </text>
                    )}
                </g>
            ))}
            {/* rain row */}
            {g.hasRain && (
                <g>
                    <text x={6} y={g.rainY + 14} fontSize={11} fill="#1e3a8a" fontWeight={700}>
                        Forecast
                    </text>
                    {level.rain.map((r, i) => (
                        <g key={i}>
                            <rect x={slotX(g, i)} y={g.rainY} width={g.cw} height={RAIN_H} fill={r ? "#bfdbfe" : "#f0f9ff"} stroke="#e2e8f0" />
                            {r && (
                                <text x={slotX(g, i) + g.cw / 2} y={g.rainY + 15} fontSize={13} textAnchor="middle">
                                    🌧
                                </text>
                            )}
                        </g>
                    ))}
                </g>
            )}
            {/* worker rows and tap cells */}
            {Array.from({ length: level.lanes }, (_, l) => (
                <g key={l}>
                    <rect x={0} y={laneTop(g, l)} width={LEFT} height={LANE_H} fill="#f8fafc" stroke="#e2e8f0" />
                    <text x={8} y={laneTop(g, l) + 22} fontSize={12} fontWeight={700} fill="#0f172a">
                        👩‍🌾 {WORKERS[l]}
                    </text>
                    {level.lanes === 1 && (
                        <text x={8} y={laneTop(g, l) + 38} fontSize={10} fill="#64748b">
                            you
                        </text>
                    )}
                    {Array.from({ length: level.slots }, (_, s) => (
                        <rect key={s} x={slotX(g, s)} y={laneTop(g, l)} width={g.cw} height={LANE_H} fill={level.rain[s] ? "#eff6ff" : s % 2 ? "#ffffff" : "#fafafa"} stroke="#e2e8f0" style={{ cursor: onCellTap ? "pointer" : "default" }} onClick={() => onCellTap?.(s, l)} />
                    ))}
                </g>
            ))}
            {idle.map(([s, l]) => (
                <g key={`${s}-${l}`} pointerEvents="none">
                    <rect x={slotX(g, s) + 1} y={laneTop(g, l) + 1} width={g.cw - 2} height={LANE_H - 2} fill="#fef3c7" opacity={0.7} />
                    <text x={slotX(g, s) + g.cw / 2} y={laneTop(g, l) + LANE_H / 2 + 4} fontSize={10} textAnchor="middle" fill="#92400e">
                        idle
                    </text>
                </g>
            ))}
            {/* what the selected card is allowed */}
            {sel && (
                <g pointerEvents="none">
                    {(sel.window || sel.release !== undefined) && (
                        <rect x={slotX(g, sel.window?.[0] ?? sel.release ?? 0)} y={g.lanesY} width={((sel.window?.[1] ?? level.slots) - (sel.window?.[0] ?? sel.release ?? 0)) * g.cw} height={level.lanes * LANE_H} fill="#22c55e" opacity={0.16} stroke="#16a34a" strokeDasharray="4 3" />
                    )}
                    {sel.deadline !== undefined && (
                        <g>
                            <line x1={slotX(g, sel.deadline)} y1={HEAD - 6} x2={slotX(g, sel.deadline)} y2={g.resY} stroke="#dc2626" strokeWidth={2} strokeDasharray="5 3" />
                            <text x={slotX(g, sel.deadline) - 3} y={HEAD - 8} fontSize={10} fontWeight={700} fill="#dc2626" textAnchor="end">
                                due ⚑
                            </text>
                        </g>
                    )}
                </g>
            )}
            {/* shared resources */}
            {level.resources.map((r, i) => {
                const y = g.resY + i * RES_H;
                return (
                    <g key={r} pointerEvents="none">
                        <rect x={0} y={y} width={LEFT} height={RES_H} fill="#fffbeb" stroke="#e2e8f0" />
                        <text x={8} y={y + 16} fontSize={11} fontWeight={700} fill="#78350f">
                            {RES_ICON[r] ?? "🔧"} {r} (one)
                        </text>
                        <rect x={LEFT} y={y} width={level.slots * g.cw} height={RES_H} fill="#fffbeb" stroke="#e2e8f0" />
                        {report.placed
                            .filter((id) => jobById(level, id)!.needs?.includes(r))
                            .map((id) => {
                                const j = jobById(level, id)!;
                                return <rect key={id} x={slotX(g, report.start[id]) + 1} y={y + 3} width={(report.finish[id] - report.start[id]) * g.cw - 2} height={RES_H - 6} rx={5} fill={report.clashing.includes(id) ? "#fca5a5" : "#fcd34d"} stroke="#92400e"><title>{j.name}</title></rect>;
                            })}
                    </g>
                );
            })}
            {report.placed.map((id) => card(jobById(level, id)!))}
            {ghost &&
                (() => {
                    const j = jobById(level, ghost.id)!;
                    const d = schedule[ghost.id] ? effDur(j, schedule[ghost.id]) : (j.flex && level.expands ? j.flex[1] : j.dur);
                    return <rect x={slotX(g, ghost.start) + 2} y={laneTop(g, ghost.lane) + 5} width={d * g.cw - 4} height={LANE_H - 10} rx={9} fill={ghost.ok ? "#22c55e" : "#ef4444"} opacity={0.35} stroke={ghost.ok ? "#15803d" : "#b91c1c"} strokeWidth={2} strokeDasharray="5 3" pointerEvents="none" />;
                })()}
            {playhead !== null && <line x1={slotX(g, playhead)} y1={HEAD} x2={slotX(g, playhead)} y2={g.resY + level.resources.length * RES_H} stroke="#0f172a" strokeWidth={2.5} pointerEvents="none" />}
        </svg>
    );
}
