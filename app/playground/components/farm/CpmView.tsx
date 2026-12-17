"use client";

import { cpm, type Act } from "../../farm-planner/cpm";
import type { Job } from "../../farm-planner/schedule";

const NW = 120;
const NH = 58;
const GX = 44;
const GY = 16;

export type CpmViewProps = {
    jobs: Job[];
    chosen?: string[]; // jobs the player marked as critical
    reveal: boolean; // show earliest/latest times, slack and the real critical jobs
    focus?: string | null; // the job selected for the delay test
    delay?: number; // hours added to the focus job
    onPick?: (id: string) => void;
};

/** Where each job sits: column = how many jobs must come before it in the longest chain of steps. */
export function layout(jobs: Job[]) {
    const col: Record<string, number> = {};
    const place = (id: string): number => {
        if (col[id] !== undefined) return col[id];
        const j = jobs.find((x) => x.id === id)!;
        col[id] = (j.deps ?? []).length ? Math.max(...(j.deps ?? []).map(place)) + 1 : 0;
        return col[id];
    };
    jobs.forEach((j) => place(j.id));
    const rows: Record<number, number> = {};
    const pos: Record<string, { x: number; y: number }> = {};
    for (const j of jobs) {
        const c = col[j.id];
        const r = rows[c] ?? 0;
        rows[c] = r + 1;
        pos[j.id] = { x: 10 + c * (NW + GX), y: 10 + r * (NH + GY) };
    }
    const cols = Math.max(...Object.values(col)) + 1;
    const maxRows = Math.max(...Object.values(rows));
    return { pos, W: 20 + cols * NW + (cols - 1) * GX, H: 20 + maxRows * NH + (maxRows - 1) * GY };
}

export default function CpmView({ jobs, chosen = [], reveal, focus = null, delay = 0, onPick }: CpmViewProps) {
    const acts: Act[] = jobs.map((j) => ({ id: j.id, dur: j.dur + (j.id === focus ? delay : 0), deps: j.deps }));
    const r = cpm(acts);
    const { pos, W, H } = layout(jobs);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-2xl border-2 border-[#1e293b] bg-[#f8fafc]" style={{ minWidth: Math.min(W, 520) }} role="group" aria-label="The job network">
            <defs>
                <marker id="farm-arrow" viewBox="0 0 10 10" refX={9} refY={5} markerWidth={9} markerHeight={9} markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                    <path d="M0 0 L10 5 L0 10 z" fill="#475569" />
                </marker>
            </defs>
            {jobs.flatMap((j) =>
                (j.deps ?? []).map((d) => {
                    const a = pos[d];
                    const b = pos[j.id];
                    const crit = reveal && r.ok && r.critical.includes(d) && r.critical.includes(j.id) && r.ef[d] === r.es[j.id];
                    const x1 = a.x + NW;
                    const y1 = a.y + NH / 2;
                    const x2 = b.x;
                    const y2 = b.y + NH / 2;
                    return <path key={`${d}-${j.id}`} d={`M${x1} ${y1} C${x1 + GX / 2} ${y1} ${x2 - GX / 2} ${y2} ${x2} ${y2}`} fill="none" stroke={crit ? "#dc2626" : "#475569"} strokeWidth={crit ? 3 : 1.6} markerEnd="url(#farm-arrow)" />;
                }),
            )}
            {jobs.map((j) => {
                const p = pos[j.id];
                const crit = reveal && r.ok && r.critical.includes(j.id);
                const picked = chosen.includes(j.id);
                const dur = j.dur + (j.id === focus ? delay : 0);
                return (
                    <g key={j.id} role={onPick ? "button" : undefined} tabIndex={onPick ? 0 : undefined} aria-label={`${j.name}, ${dur} hours${picked ? ", marked critical" : ""}`} style={{ cursor: onPick ? "pointer" : "default", outline: "none" }} onClick={() => onPick?.(j.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPick?.(j.id)}>
                        <rect x={p.x} y={p.y} width={NW} height={NH} rx={10} fill={crit ? "#fee2e2" : picked ? "#fed7aa" : j.id === focus ? "#e0f2fe" : "#ffffff"} stroke={crit ? "#dc2626" : picked ? "#ea580c" : "#334155"} strokeWidth={crit || picked ? 3 : 1.5} />
                        <text x={p.x + 8} y={p.y + 20} fontSize={15}>
                            {j.icon}
                        </text>
                        <text x={p.x + 30} y={p.y + 19} fontSize={10.5} fontWeight={700} fill="#0f172a">
                            {j.name.length > 16 ? `${j.name.slice(0, 15)}…` : j.name}
                        </text>
                        <text x={p.x + 8} y={p.y + 37} fontSize={11} fill="#334155">
                            {dur} hour{dur === 1 ? "" : "s"}
                            {j.id === focus && delay ? ` (+${delay})` : ""}
                        </text>
                        {reveal && r.ok && (
                            <text x={p.x + 8} y={p.y + 51} fontSize={10} fill={crit ? "#b91c1c" : "#15803d"} fontWeight={700}>
                                start {r.es[j.id]} · slack {r.slack[j.id]}
                            </text>
                        )}
                    </g>
                );
            })}
        </svg>
    );
}
