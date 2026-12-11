"use client";

import { CONTINENTS, CONTINENT_NAMES, ISOTOPES, positionsAt } from "../../rock-lab/time";
import { Frame, Slider, type SceneProps } from "./common";
import { Trace } from "./QuakeScenes";

function Dots({ percent, label }: { percent: number; label: string }) {
    return (
        <Frame viewBox="0 0 400 130" label={label}>
            <rect width={400} height={130} fill="#f0fdf4" />
            {Array.from({ length: 100 }, (_, i) => {
                const col = i % 25;
                const row = Math.floor(i / 25);
                const alive = i < Math.round(percent);
                return <circle key={i} cx={22 + col * 15.2} cy={20 + row * 22} r={6} fill={alive ? "#16a34a" : "#e5e7eb"} stroke={alive ? "#14532d" : "#cbd5e1"} strokeWidth={1.2} />;
            })}
            <text x={200} y={122} textAnchor="middle" fontSize={11} fill="#14532d">Each dot is 1% of the original atoms. Green = still there.</text>
        </Frame>
    );
}

function AgeBar({ value }: { value: number }) {
    const x = (v: number) => 20 + (v / 30000) * 360;
    return (
        <Frame viewBox="0 0 400 90" label="Time line with a mark at each half-life">
            <rect width={400} height={90} fill="#f8fafc" />
            <line x1={20} y1={50} x2={380} y2={50} stroke="#0f172a" strokeWidth={3} />
            {[0, 1, 2, 3, 4, 5].map((n) => (
                <g key={n}>
                    <line x1={x(n * 5730)} y1={42} x2={x(n * 5730)} y2={58} stroke="#0f172a" strokeWidth={2} />
                    <text x={x(n * 5730)} y={74} textAnchor="middle" fontSize={9}>{n} half-life{n === 1 ? "" : "s"}</text>
                </g>
            ))}
            <circle cx={x(value)} cy={50} r={9} fill="#ea580c" stroke="#0f172a" strokeWidth={2} />
            <text x={x(value)} y={30} textAnchor="middle" fontSize={11} fontWeight={800}>{value.toLocaleString("en-US")} years</text>
        </Frame>
    );
}

function Canyon({ depth }: { depth: number }) {
    const h = (depth / 4000) * 150;
    return (
        <Frame viewBox="0 0 400 220" label="A canyon cut by a river">
            <rect width={400} height={220} fill="#e0f2fe" />
            <rect y={50} width={400} height={170} fill="#c2410c" />
            <rect y={50} width={400} height={8} fill="#16a34a" />
            <polygon points={`120,50 ${200 - 20},${50 + h} ${200 + 20},${50 + h} 280,50`} fill="#e0f2fe" />
            <path d={`M${180},${50 + h} h40`} stroke="#2563eb" strokeWidth={6} />
            <line x1={330} y1={50} x2={330} y2={50 + h} stroke="#0f172a" strokeWidth={2} />
            <text x={326} y={50 + h / 2 + 4} textAnchor="end" fontSize={12} fontWeight={800}>{depth.toLocaleString("en-US")} m</text>
        </Frame>
    );
}

function Drift({ km }: { km: number }) {
    const x = (v: number) => 20 + (v / 1000) * 360;
    return (
        <Frame viewBox="0 0 400 110" label="A plate moving along a ruler">
            <rect width={400} height={110} fill="#f8fafc" />
            <line x1={20} y1={70} x2={380} y2={70} stroke="#0f172a" strokeWidth={3} />
            {[0, 250, 500, 750, 1000].map((v) => (
                <g key={v}>
                    <line x1={x(v)} y1={64} x2={x(v)} y2={76} stroke="#0f172a" strokeWidth={2} />
                    <text x={x(v)} y={94} textAnchor="middle" fontSize={10}>{v} km</text>
                </g>
            ))}
            <rect x={x(km) - 20} y={36} width={40} height={20} rx={4} fill="#a16207" stroke="#0f172a" strokeWidth={2} />
            <text x={x(km)} y={30} textAnchor="middle" fontSize={11} fontWeight={800}>{km.toLocaleString("en-US")} km</text>
        </Frame>
    );
}

export function NumericScene({ level, state, set }: SceneProps<"numeric">) {
    const v = state.value ?? level.start;
    const picture =
        level.scene === "waves" ? (
            <Trace gap={level.param} />
        ) : level.scene === "decay" ? (
            <Dots percent={v} label="Atoms left after the half-lives" />
        ) : level.scene === "age" ? (
            <div className="flex flex-col gap-2">
                <Dots percent={level.param} label="The bone has 25 percent of its carbon-14 left" />
                <AgeBar value={v} />
            </div>
        ) : level.scene === "canyon" ? (
            <Canyon depth={v} />
        ) : (
            <Drift km={v} />
        );
    return (
        <div className="flex flex-col gap-3">
            {picture}
            <Slider label="Your answer" value={v} min={level.min} max={level.max} step={level.step} unit={level.unit} onChange={(n) => set({ value: n })} />
            {level.scene === "decay" && (
                <details className="rounded-xl border-2 border-border bg-card p-3 text-sm">
                    <summary className="cursor-pointer font-bold">Real half-lives</summary>
                    <ul className="mt-1 list-disc pl-5">
                        {ISOTOPES.map((i) => (
                            <li key={i.name}>
                                {i.name}: {i.halfLife}. Dates {i.use}.
                            </li>
                        ))}
                    </ul>
                </details>
            )}
        </div>
    );
}

export function StrataPicture() {
    const rows = [
        { y: 20, c: "#fcd34d", t: "Mammoth bones", f: "🦣" },
        { y: 70, c: "#a8a29e", t: "Ammonite shells", f: "🐚" },
        { y: 120, c: "#15803d", t: "Fern forest and coal", f: "🌿" },
        { y: 170, c: "#78716c", t: "Trilobites", f: "🪲" },
    ];
    return (
        <Frame viewBox="0 0 400 230" label="Four layers of rock, each with a fossil">
            {rows.map((r) => (
                <g key={r.t}>
                    <rect x={20} y={r.y} width={360} height={48} fill={r.c} stroke="#0f172a" strokeWidth={2} />
                    <text x={44} y={r.y + 32} fontSize={22}>{r.f}</text>
                    <text x={80} y={r.y + 30} fontSize={14} fontWeight={800} fill={r.c === "#fcd34d" ? "#0f172a" : "#ffffff"}>{r.t}</text>
                </g>
            ))}
            <text x={380} y={226} textAnchor="end" fontSize={11} fill="#334155">The layers are not folded or flipped.</text>
        </Frame>
    );
}

export function PangaeaScene({ level, state, set }: SceneProps<"timeline">) {
    const ma = state.ma ?? level.start;
    const pos = positionsAt(ma);
    return (
        <div className="flex flex-col gap-3">
            <Frame viewBox="0 0 400 220" label="Cartoon map of the continents at the chosen time">
                <rect width={400} height={220} fill="#bae6fd" />
                {CONTINENTS.map((c) => {
                    const p = pos[c];
                    const size = { "north-america": [46, 34], "south-america": [24, 40], africa: [32, 40], europe: [24, 16], asia: [56, 34], india: [14, 16], australia: [26, 18], antarctica: [48, 14] }[c];
                    return (
                        <g key={c}>
                            <ellipse cx={p.x} cy={p.y} rx={size[0]} ry={size[1]} fill={c === "india" ? "#f97316" : "#84cc16"} stroke="#365314" strokeWidth={2} opacity={0.92} />
                            <text x={p.x} y={p.y + 3} textAnchor="middle" fontSize={c === "india" ? 8 : 9} fontWeight={800} fill="#14532d">
                                {CONTINENT_NAMES[c]}
                            </text>
                        </g>
                    );
                })}
                <text x={394} y={214} textAnchor="end" fontSize={10} fill="#0c4a6e">Cartoon map: shapes and paths are simplified.</text>
            </Frame>
            <Slider label="Time" value={ma} min={0} max={300} step={5} unit="" shown={ma === 0 ? "Today" : `${ma} million years ago`} onChange={(v) => set({ ma: v })} />
            <p className="text-sm text-muted-foreground">Slide to the left for today, to the right for the past.</p>
        </div>
    );
}
