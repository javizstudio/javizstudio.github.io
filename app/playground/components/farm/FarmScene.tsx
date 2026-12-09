"use client";

import type { Level } from "../../farm-planner/levels";
import { effDur, jobById, type RunResult, type Schedule } from "../../farm-planner/schedule";
import { Barn, Cloud, Cow, Fence, Hen, Plant, Stall, Sun, Tractor, Truck, Worker } from "./art";

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, k: number) => {
    const x = hex(a);
    const y = hex(b);
    return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * Math.max(0, Math.min(1, k)))).join(",")})`;
};
const WORKER_COLORS = ["#2563eb", "#db2777", "#7c3aed", "#0d9488"];
const W = 640;
const H = 236;

export type SceneProps = { level: Level; schedule: Schedule; run: RunResult | null; t: number };

/** The farm. `t` is the time on the board in slots (0 = start of the board). Everything is drawn from t alone. */
export default function FarmScene({ level, schedule, run, t }: SceneProps) {
    const ids = level.jobs.filter((j) => schedule[j.id]).map((j) => j.id);
    const span = (id: string) => {
        const j = jobById(level, id)!;
        const e = schedule[id];
        return run && run.start[id] !== undefined ? [run.start[id], run.finish[id]] : [e.start, e.start + effDur(j, e)];
    };
    const active = ids.filter((id) => {
        const [a, b] = span(id);
        return t >= a && t < b;
    });
    const progress = (id: string) => {
        const [a, b] = span(id);
        return Math.max(0, Math.min(1, (t - a) / Math.max(1e-6, b - a)));
    };
    const kindActive = (k: string) => active.some((id) => jobById(level, id)!.kind === k);
    const wet = !!level.rain[Math.floor(t)];
    const k = t / Math.max(1, level.slots);
    const sky = wet ? "#94a3b8" : k < 0.5 ? mix("#fde68a", "#7dd3fc", k * 2) : mix("#7dd3fc", "#fdba74", (k - 0.5) * 2);

    // crops grow with the field jobs
    const field = ids.filter((id) => jobById(level, id)!.kind === "field");
    const grown = field.length ? field.reduce((a, id) => a + progress(id), 0) / field.length : 1;

    const tractorJob = active.find((id) => {
        const j = jobById(level, id)!;
        return j.needs?.includes("tractor") || j.icon === "🚜";
    });
    const truckJob = active.find((id) => {
        const j = jobById(level, id)!;
        return j.needs?.includes("cart") || j.icon === "🚚";
    });
    const tractorX = tractorJob ? 262 + 170 * (0.5 + 0.5 * Math.sin(t * 2.6)) : 258;
    const truckX = truckJob ? 480 + 120 * progress(truckJob) : 486;
    const hour = level.labels[Math.min(level.slots, Math.floor(t))] ?? "";

    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-3xl border-4 border-[#1e293b]" role="img" aria-label="The farm at work: barn, field, cows, hens, a tractor and a market stall">
            <rect width={W} height={H} fill={sky} />
            {!wet && <Sun x={60 + 520 * k} y={50 - 26 * Math.sin(Math.PI * k)} />}
            <Cloud x={150 + ((t * 6) % 60)} y={34} dark={wet} />
            <Cloud x={430 - ((t * 4) % 40)} y={50} dark={wet} />
            <path d="M0 140 Q120 96 240 130 T480 124 T640 134 V236 H0 Z" fill="#86efac" />
            <path d="M0 150 Q160 120 320 148 T640 142 V236 H0 Z" fill="#4ade80" />
            <rect x={0} y={170} width={W} height={66} fill="#65a30d" />
            <Barn x={18} y={74} open={kindActive("barn")} />
            <Stall x={508} y={98} busy={kindActive("market")} />
            <Fence x={140} y={168} n={4} />
            <Cow x={150} y={150} graze={!kindActive("barn")} />
            <Cow x={180} y={162} graze />
            {/* the field */}
            <rect x={214} y={160} width={260} height={64} rx={6} fill="#a16207" stroke="#78350f" strokeWidth={2} />
            {[0, 1, 2, 3].map((r) => (
                <g key={r}>
                    <path d={`M222 ${176 + r * 14} H466`} stroke="#854d0e" strokeWidth={1.5} />
                    {Array.from({ length: 9 }, (_, c) => (
                        <Plant key={c} x={232 + c * 27 + (r % 2) * 8} y={178 + r * 14} grow={Math.max(0, Math.min(1, grown * 1.15 - c * 0.02))} />
                    ))}
                </g>
            ))}
            <Hen x={74} y={206} peck={Math.sin(t * 9) > 0 && kindActive("barn")} />
            <Hen x={96} y={212} peck={Math.sin(t * 9 + 2) > 0} />
            <Hen x={52} y={214} peck={false} />
            <Tractor x={tractorX} y={tractorJob ? 160 : 156} spin={t * 9} />
            <Truck x={truckX} y={206} spin={t * 10} />
            {Array.from({ length: level.lanes }, (_, l) => {
                const id = active.find((x) => schedule[x].lane === l);
                const kind = id ? jobById(level, id)!.kind : "";
                const x = kind === "barn" ? 76 : kind === "field" ? 330 : kind === "market" ? 540 : kind === "office" || kind === "home" ? 30 : 170;
                return <Worker key={l} x={id ? x + l * 22 : 150 + l * 22} y={id ? 196 : 218} color={WORKER_COLORS[l % 4]} working={!!id} t={t} />;
            })}
            {wet &&
                Array.from({ length: 26 }, (_, i) => {
                    const x = (i * 53 + t * 40) % W;
                    const y = (i * 37 + t * 220) % H;
                    return <line key={i} x1={x} y1={y} x2={x - 5} y2={y + 12} stroke="#1d4ed8" strokeWidth={1.5} opacity={0.6} />;
                })}
            <rect x={W - 106} y={8} width={98} height={26} rx={13} fill="#0f172a" opacity={0.75} />
            <text x={W - 57} y={26} textAnchor="middle" fontSize={15} fontWeight={700} fill="#f8fafc">
                {hour.split(" ").pop()}
            </text>
        </svg>
    );
}
