"use client";

import { useState } from "react";
import { HUNT, huntPay, publicGoodsPayoffs, type Hunt } from "../../game-theory/engine";
import { commonsRun, commonsStars, huntRun, publicTotal, starsFor, ultimatumRun, type CommonsLevel, type HuntLevel, type PublicLevel, type UltimatumLevel } from "../../game-theory/levels";
import { LevelFrame, Slider, fmt } from "./common";

const AGAIN = "rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent";

export function UltimatumView({ level, onBack, onDone }: { level: UltimatumLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [offers, setOffers] = useState<number[]>([]);
    const [offer, setOffer] = useState(5);
    const rounds = 8;
    const run = ultimatumRun(level, offers);
    const finished = offers.length >= rounds;
    const stars = finished ? starsFor(run.total, level.stars) : 0;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">Round {Math.min(offers.length + 1, rounds)} of {rounds}</p>
                    <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 font-bold">You have {run.total} coins</p>
                </div>
                <div className="flex flex-wrap gap-1" aria-label="Offers so far">
                    {offers.map((o, i) => (
                        <span key={i} className={`rounded-lg px-2 py-1 text-sm font-bold text-white ${run.accepted[i] ? "bg-[#22c55e]" : "bg-[#ef4444]"}`}>
                            {o} {run.accepted[i] ? "✓" : "✗"}
                        </span>
                    ))}
                </div>
                {!finished ? (
                    <>
                        <Slider label={`🪙 You offer ${offer} and keep ${level.pie - offer}`} value={offer} min={0} max={level.pie} step={1} format={(v) => `${v} of ${level.pie}`} onChange={setOffer} />
                        <button type="button" onClick={() => setOffers((o) => [...o, offer])} className="btn-chunky btn-chunky-primary self-start">
                            📨 Make the offer
                        </button>
                    </>
                ) : (
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="font-semibold">{stars > 0 ? `You earned ${run.total} coins.` : `You earned ${run.total}. You need ${level.stars[0]}.`}</p>
                        <button type="button" onClick={() => setOffers([])} className={AGAIN}>
                            🔄 Try again
                        </button>
                    </div>
                )}
                {offers.length > 0 && <p className="text-sm text-muted-foreground">Last offer: {offers[offers.length - 1]}, {run.accepted[offers.length - 1] ? "accepted" : "rejected, so both get nothing"}.</p>}
            </section>
        </LevelFrame>
    );
}

/** What each player gave in each round of the public goods game */
export function GiveChart({ gives, endowment, names }: { gives: number[][]; endowment: number; names: string[] }) {
    const W = 640;
    const H = 210;
    const base = 170;
    const top = 16;
    const colours = ["#fde047", "#6366f1", "#38bdf8", "#f472b6"];
    const groupW = (W - 60) / Math.max(gives.length, 1);
    const bw = Math.min(16, (groupW - 6) / (names.length || 1));
    const y = (v: number) => base - (v / endowment) * (base - top);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label={`What each player gave per round: ${gives.map((g, i) => `round ${i + 1}: ${g.join(", ")}`).join("; ")}`}>
            <line x1="30" x2={W - 20} y1={base} y2={base} stroke="#475569" />
            {gives.map((round, i) => (
                <g key={i}>
                    {round.map((g, k) => (
                        <rect key={k} x={36 + i * groupW + k * bw} y={y(g)} width={bw - 2} height={base - y(g)} rx="2" fill={colours[k % 4]} />
                    ))}
                    <text x={36 + i * groupW + (round.length * bw) / 2} y={base + 16} textAnchor="middle" fontSize="12" fill="#94a3b8">
                        {i + 1}
                    </text>
                </g>
            ))}
            <g fontSize="12">
                {names.map((n, k) => (
                    <g key={n}>
                        <rect x={36 + k * 120} y="190" width="10" height="10" fill={colours[k % 4]} rx="2" />
                        <text x={52 + k * 120} y="199" fill="#cbd5e1">
                            {n}
                        </text>
                    </g>
                ))}
            </g>
            <text x="30" y="12" fontSize="11" fill="#94a3b8">
                coins given (max {endowment})
            </text>
        </svg>
    );
}

export function PublicView({ level, onBack, onDone }: { level: PublicLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [mine, setMine] = useState<number[]>([]);
    const [give, setGive] = useState(10);
    const run = publicTotal(level, mine);
    const value = level.measure === "you" ? run.total : run.group;
    const finished = mine.length >= level.rounds;
    const stars = finished ? starsFor(value, level.stars) : 0;
    const names = ["You", ...level.bots.map((b, i) => `${b === "freerider" ? "Free rider" : "Partner"} ${i + 1}`)];
    const lastI = mine.length - 1;
    const alt = lastI >= 0 ? publicGoodsPayoffs([0, ...run.gives[lastI].slice(1)], level.params)[0] : 0;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">Round {Math.min(mine.length + 1, level.rounds)} of {level.rounds}</p>
                    <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 font-bold">{level.measure === "you" ? `You: ${fmt(run.total, 1)}` : `Group total: ${fmt(run.group, 1)}`}</p>
                </div>
                <GiveChart gives={run.gives} endowment={level.params.endowment} names={names} />
                {!finished ? (
                    <>
                        <Slider label={`🪙 How many of your ${level.params.endowment} coins go in the pot?`} value={give} min={0} max={level.params.endowment} step={1} onChange={setGive} />
                        <p className="text-xs text-muted-foreground">Every coin in the pot becomes {level.params.multiplier} coins, shared equally by {level.params.players} players. So each coin you give brings back only {fmt(level.params.multiplier / level.params.players, 2)} to you.</p>
                        <button type="button" onClick={() => setMine((m) => [...m, give])} className="btn-chunky btn-chunky-primary self-start">
                            ✅ Play round {mine.length + 1}
                        </button>
                    </>
                ) : (
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="font-semibold">{stars > 0 ? "Goal reached!" : `You got ${fmt(value, 1)}. You need ${level.stars[0]}.`}</p>
                        <button type="button" onClick={() => setMine([])} className={AGAIN}>
                            🔄 Try again
                        </button>
                    </div>
                )}
                {lastI >= 0 && (
                    <p className="rounded-xl bg-[#6366f1]/10 p-2 text-sm font-semibold" aria-live="polite">
                        Last round you gave {mine[lastI]} and earned {fmt(run.you[lastI], 1)}. Giving nothing would have earned {fmt(alt, 1)}.
                    </p>
                )}
            </section>
        </LevelFrame>
    );
}

/** The lake over the seasons: fish left (line) and your catch (bars) */
export function LakeChart({ stocks, catches, capacity, keep }: { stocks: number[]; catches: number[]; capacity: number; keep: number }) {
    const W = 640;
    const H = 230;
    const L = 46;
    const B = 34;
    const T = 16;
    const seasons = Math.max(stocks.length - 1, 1);
    const x = (i: number) => L + (i / seasons) * (W - L - 20);
    const y = (v: number) => T + (1 - v / capacity) * (H - T - B);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#0c4a6e]" role="img" aria-label={`The lake holds ${fmt(stocks[stocks.length - 1], 0)} fish after ${stocks.length - 1} seasons.`}>
            <line x1={L} x2={W - 20} y1={y(keep)} y2={y(keep)} stroke="#4ade80" strokeDasharray="6 4" />
            <text x={W - 24} y={y(keep) - 5} textAnchor="end" fontSize="12" fill="#4ade80" fontWeight="700">
                keep at least {keep}
            </text>
            {[0, 50, 100].map((t) => (
                <text key={t} x={L - 6} y={y((t / 100) * capacity) + 4} textAnchor="end" fontSize="12" fill="#bae6fd">
                    {Math.round((t / 100) * capacity)}
                </text>
            ))}
            {catches.map((c, i) => (
                <rect key={i} x={x(i + 0.5) - 8} y={y(c)} width="16" height={H - B - y(c)} fill="#fde047" opacity="0.8" rx="2" />
            ))}
            <polyline fill="none" stroke="#e0f2fe" strokeWidth="3" points={stocks.map((s, i) => `${x(i)},${y(s)}`).join(" ")} />
            {stocks.map((s, i) => (
                <circle key={i} cx={x(i)} cy={y(s)} r="4" fill="#e0f2fe" />
            ))}
            <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="#bae6fd">
                season (line = fish in the lake, yellow bars = your catch)
            </text>
        </svg>
    );
}

export function CommonsView({ level, onBack, onDone }: { level: CommonsLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [mine, setMine] = useState<number[]>([]);
    const [ask, setAsk] = useState(6);
    const run = commonsRun(level, mine);
    const finished = mine.length >= level.rounds;
    const stars = finished ? commonsStars(level, mine) : 0;
    const left = run.stocks[run.stocks.length - 1];
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">Season {Math.min(mine.length + 1, level.rounds)} of {level.rounds}</p>
                    <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 font-bold">
                        🐟 {fmt(left, 0)} in the lake · you caught {fmt(run.total, 0)}
                    </p>
                </div>
                <LakeChart stocks={run.stocks} catches={run.catches} capacity={level.params.capacity} keep={level.keep} />
                {!finished ? (
                    <>
                        <Slider label="🎣 How many fish do you ask for this season?" value={ask} min={0} max={30} step={1} onChange={setAsk} />
                        <p className="text-xs text-muted-foreground">The other 3 fishers ask for {level.others[0]} each. The fish left in the lake breed fastest when the lake is about half full: at most {fmt((level.params.growth * level.params.capacity) / 4, 0)} new fish per season in total.</p>
                        <button type="button" onClick={() => setMine((m) => [...m, ask])} className="btn-chunky btn-chunky-primary self-start">
                            🎣 Fish!
                        </button>
                    </>
                ) : (
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="font-semibold">
                            {stars > 0 ? "Goal reached!" : left < level.keep ? `The lake is down to ${fmt(left, 0)} fish. You need to leave ${level.keep}.` : `You caught ${fmt(run.total, 0)}. You need ${level.stars[0]}.`}
                        </p>
                        <button type="button" onClick={() => setMine([])} className={AGAIN}>
                            🔄 Try again
                        </button>
                    </div>
                )}
            </section>
        </LevelFrame>
    );
}

export function HuntView({ level, onBack, onDone }: { level: HuntLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [mine, setMine] = useState<Hunt[]>([]);
    const run = huntRun(mine);
    const finished = mine.length >= level.rounds;
    const stars = finished ? starsFor(run.total, level.stars) : 0;
    const play = (m: Hunt) => setMine((x) => (x.length >= level.rounds ? x : [...x, m]));
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">Round {Math.min(mine.length + 1, level.rounds)} of {level.rounds}</p>
                    <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 font-bold">Your points: {run.total} (hare all the way = {level.rounds * HUNT.HH})</p>
                </div>
                <div className="overflow-x-auto">
                    <div className="grid w-fit grid-flow-col gap-2">
                        {Array.from({ length: level.rounds }, (_, i) => (
                            <div key={i} className="flex flex-col items-center gap-1">
                                <span className="text-[10px] text-muted-foreground">{i + 1}</span>
                                {[mine[i], run.partner[i]].map((m, k) => (
                                    <span key={k} className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-extrabold ${m === "S" ? "bg-[#a855f7] text-white" : m === "H" ? "bg-[#f59e0b] text-white" : "border-2 border-dashed border-border text-muted-foreground"}`}>
                                        {m ?? "·"}
                                    </span>
                                ))}
                                <span className="font-mono text-xs text-muted-foreground">{mine[i] ? huntPay(mine[i], run.partner[i]) : ""}</span>
                            </div>
                        ))}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">Top: you. Bottom: your partner. S = stag, H = hare.</p>
                </div>
                {!finished ? (
                    <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => play("S")} className="btn-chunky btn-chunky-primary">
                            🦌 Hunt stag
                        </button>
                        <button type="button" onClick={() => play("H")} className="btn-chunky btn-chunky-sunny">
                            🐇 Hunt hare
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="font-semibold">{stars > 0 ? "Goal reached!" : `You got ${run.total}. You need more than ${level.rounds * HUNT.HH}.`}</p>
                        <button type="button" onClick={() => setMine([])} className={AGAIN}>
                            🔄 Try again
                        </button>
                    </div>
                )}
                <p className="text-xs text-muted-foreground">Stag with stag: {HUNT.SS} each. Hare is always {HUNT.HH}. Stag while your partner hunts hare: {HUNT.SH}.</p>
            </section>
        </LevelFrame>
    );
}
