"use client";

import { useEffect, useState } from "react";
import { BOTS, PD, botById, ruleStrategy, tournament, type Move, type Rules, type Standing, START_RULES } from "../../game-theory/engine";
import { buildStars, matchValue, starsFor, type BuildLevel, type MatchLevel } from "../../game-theory/levels";
import { LevelFrame, Slider, fmt } from "./common";

const moveStyle = (m: Move) => (m === "C" ? "bg-[#22c55e] text-white" : "bg-[#ef4444] text-white");

function Chip({ m, pts }: { m?: Move; pts?: number }) {
    return (
        <div className="flex flex-col items-center gap-0.5">
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-extrabold ${m ? moveStyle(m) : "border-2 border-dashed border-border text-muted-foreground"}`}>{m ?? "·"}</span>
            <span className="font-mono text-xs text-muted-foreground">{pts ?? ""}</span>
        </div>
    );
}

export function PayoffReminder() {
    return (
        <p className="text-xs text-muted-foreground">
            Both cooperate: {PD.R} each · You defect, they cooperate: you {PD.T}, they {PD.S} · Both defect: {PD.P} each
        </p>
    );
}

export function MatchLevelView({ level, onBack, onDone }: { level: MatchLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [mine, setMine] = useState<Move[]>([]);
    const bot = botById(level.bot);
    const r = matchValue(level, mine);
    const finished = mine.length >= level.rounds;
    const stars = finished ? starsFor(r.value, level.stars) : 0;
    const play = (m: Move) => setMine((x) => (x.length >= level.rounds ? x : [...x, m]));
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            if (e.key === "c" || e.key === "C") setMine((x) => (x.length >= level.rounds ? x : [...x, "C"]));
            if (e.key === "d" || e.key === "D") setMine((x) => (x.length >= level.rounds ? x : [...x, "D"]));
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [level.rounds]);
    const pay = (a: Move, b: Move) => (a === "C" ? (b === "C" ? PD.R : PD.S) : b === "C" ? PD.T : PD.P);
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">
                        🤖 {bot.name}
                        <span className="ml-2 text-sm font-normal text-muted-foreground">{bot.blurb}</span>
                    </p>
                    <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 font-bold">
                        Round {Math.min(mine.length + 1, level.rounds)} of {level.rounds}
                    </p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-xl bg-[#6366f1]/10 p-2">
                        <p className="text-sm font-semibold">You</p>
                        <p className="text-3xl font-extrabold">{r.you}</p>
                    </div>
                    <div className="rounded-xl bg-[#f97316]/10 p-2">
                        <p className="text-sm font-semibold">{bot.name}</p>
                        <p className="text-3xl font-extrabold">{r.bot}</p>
                    </div>
                </div>
                <div className="overflow-x-auto">
                    <div className="grid w-fit grid-flow-col gap-2" role="table" aria-label="Moves so far">
                        {Array.from({ length: level.rounds }, (_, i) => (
                            <div key={i} className="flex flex-col items-center gap-1">
                                <span className="text-[10px] text-muted-foreground">{i + 1}</span>
                                <Chip m={mine[i]} pts={mine[i] ? pay(mine[i], r.theirs[i]) : undefined} />
                                <Chip m={r.theirs[i]} pts={mine[i] ? pay(r.theirs[i], mine[i]) : undefined} />
                            </div>
                        ))}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Top row: you. Bottom row: {bot.name}. Numbers are points won in that round.</p>
                </div>
                {!finished ? (
                    <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => play("C")} className="btn-chunky btn-chunky-primary">
                            🤝 Cooperate (C)
                        </button>
                        <button type="button" onClick={() => play("D")} className="btn-chunky btn-chunky-sunny">
                            😈 Defect (D)
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="font-semibold">{stars > 0 ? "Goal reached!" : `Not yet. ${level.metric === "score" ? "You scored" : "Your lead was"} ${r.value}.`}</p>
                        <button type="button" onClick={() => setMine([])} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            🔄 Try again
                        </button>
                    </div>
                )}
                <PayoffReminder />
            </section>
        </LevelFrame>
    );
}

// ---------------------------------------------------------------- strategy builder

export function describe(r: Rules): string {
    const first = r.first === "C" ? "cooperate" : "defect";
    const parts = [`Round 1: ${first}.`, `If they cooperated last round: ${r.onCoop === "C" ? "cooperate" : "defect"}.`];
    parts.push(r.onDefect === "D" ? `If they defected: defect${r.forgive > 0 ? `, but cooperate ${Math.round(r.forgive * 100)}% of the time` : ""}.` : "If they defected: cooperate anyway.");
    if (r.grudge > 0) parts.push(`After ${r.grudge} defection${r.grudge > 1 ? "s" : ""} from them in total: defect forever.`);
    return parts.join(" ");
}

const PRESETS: { name: string; rules: Rules }[] = [
    { name: "Always Cooperate", rules: START_RULES },
    { name: "Always Defect", rules: { first: "D", onCoop: "D", onDefect: "D", forgive: 0, grudge: 0 } },
    { name: "Tit-for-Tat", rules: { first: "C", onCoop: "C", onDefect: "D", forgive: 0, grudge: 0 } },
    { name: "Forgiving Tit-for-Tat", rules: { first: "C", onCoop: "C", onDefect: "D", forgive: 0.2, grudge: 0 } },
];

function Pick({ label, value, onChange }: { label: string; value: Move; onChange: (m: Move) => void }) {
    return (
        <div className="flex items-center gap-2">
            <span className="flex-1 text-sm font-bold">{label}</span>
            {(["C", "D"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={value === m} onClick={() => onChange(m)} className={`h-10 min-w-24 rounded-xl border-2 px-3 font-bold ${value === m ? (m === "C" ? "border-[#22c55e] bg-[#22c55e]/20" : "border-[#ef4444] bg-[#ef4444]/20") : "border-border bg-card hover:bg-accent"}`}>
                    {m === "C" ? "🤝 Cooperate" : "😈 Defect"}
                </button>
            ))}
        </div>
    );
}

/** A leaderboard: one bar per player, scaled to the average points per round (0 to 5) */
export function Leaderboard({ rows }: { rows: Standing[] }) {
    const h = 40 + rows.length * 34;
    return (
        <svg viewBox={`0 0 640 ${h}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label={`Leaderboard. ${rows.map((r) => `${r.rank}. ${r.name} ${r.avg.toFixed(2)}`).join(", ")}`}>
            <text x="16" y="24" fontSize="14" fill="#94a3b8">
                Average points per round (the most you can get is 5)
            </text>
            {rows.map((r, i) => {
                const y = 38 + i * 34;
                const you = r.id === "you";
                return (
                    <g key={r.id + i}>
                        <text x="16" y={y + 19} fontSize="15" fill={you ? "#fde047" : "#e2e8f0"} fontWeight={you ? 700 : 400}>
                            {r.rank}. {r.name}
                        </text>
                        <rect x="210" y={y + 4} width={(r.avg / 5) * 340} height="22" rx="5" fill={you ? "#fde047" : "#6366f1"} />
                        <text x={210 + (r.avg / 5) * 340 + 8} y={y + 20} fontSize="14" fill="#e2e8f0">
                            {r.avg.toFixed(2)}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

export function BuildLevelView({ level, onBack, onDone }: { level: BuildLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [rules, setRules] = useState<Rules>(START_RULES);
    const [board, setBoard] = useState<{ rows: Standing[]; rules: Rules } | null>(null);
    const set = (p: Partial<Rules>) => setRules((r) => ({ ...r, ...p }));
    const run = () => {
        const rows = tournament([...BOTS, ruleStrategy(rules)], level.rounds, level.noise, level.seed, level.reps);
        setBoard({ rows, rules });
    };
    const me = board?.rows.find((r) => r.id === "you");
    const stars = me ? buildStars(level, me) : 0;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <p className="font-bold">🧩 Your strategy</p>
                <div className="flex flex-wrap gap-2">
                    {PRESETS.map((p) => (
                        <button key={p.name} type="button" onClick={() => setRules(p.rules)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            {p.name}
                        </button>
                    ))}
                </div>
                <Pick label="First move" value={rules.first} onChange={(first) => set({ first })} />
                <Pick label="After they cooperate" value={rules.onCoop} onChange={(onCoop) => set({ onCoop })} />
                <Pick label="After they defect" value={rules.onDefect} onChange={(onDefect) => set({ onDefect })} />
                <Slider label="Forgive: chance to cooperate after a defection" value={rules.forgive} min={0} max={0.5} step={0.05} disabled={rules.onDefect === "C"} format={(v) => `${Math.round(v * 100)}%`} onChange={(forgive) => set({ forgive })} />
                <Slider label="Grudge: after this many of their defections, defect forever (0 = never)" value={rules.grudge} min={0} max={5} step={1} onChange={(grudge) => set({ grudge })} />
                <p className="rounded-xl bg-[#6366f1]/10 p-2 text-sm">📖 {describe(rules)}</p>
                <button type="button" onClick={run} className="btn-chunky btn-chunky-primary">
                    🏁 Run the tournament
                </button>
                <p className="text-xs text-muted-foreground">
                    {level.rounds} rounds per match, {level.reps} repeats, {level.noise > 0 ? `${fmt(level.noise * 100, 0)}% of moves are mistakes` : "no mistakes"}. Everybody plays everybody, and themselves.
                </p>
            </section>
            {board && (
                <section className="card-pop flex flex-col gap-2 p-4" aria-live="polite">
                    <Leaderboard rows={board.rows} />
                    {me && (
                        <p className="font-semibold">
                            You finished {me.rank} of {board.rows.length} with {me.avg.toFixed(2)} points a round.
                            {stars === 0 && me.rank <= level.ranks[0] && me.avg < level.minAvg ? ` Your average needs to reach ${level.minAvg}.` : ""}
                            {stars === 0 && me.rank > level.ranks[0] ? " Change the rules and run it again." : ""}
                        </p>
                    )}
                </section>
            )}
        </LevelFrame>
    );
}
