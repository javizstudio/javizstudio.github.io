"use client";

import { useState } from "react";
import { bestShade, curseProfit, firstPriceProfit, naiveOverpay, drawCommon, CURSE } from "../../game-theory/engine";
import { curseBest, curseDraws, firstDraws, secondDraws, secondOutcome, secondStars, starsFor, truthfulProfit, type CurseLevel, type FirstPriceLevel, type SecondPriceLevel } from "../../game-theory/levels";
import { LevelFrame, Slider, fmt } from "./common";

type Point = { x: number; y: number };

/** Sealed bids as bars. The winner is marked, and the dashed line is the price the winner pays. */
export function BidsChart({ bids, winner, price, value, names }: { bids: number[]; winner: number; price: number; value?: number; names: string[] }) {
    const W = 640;
    const H = 230;
    const base = 190;
    const top = 40;
    const y = (v: number) => base - (v / 100) * (base - top);
    const bw = 70;
    const gap = (W - 60 - bids.length * bw) / Math.max(bids.length - 1, 1);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label={`Bids: ${bids.map((b, i) => `${names[i]} ${fmt(b, 1)}`).join(", ")}. ${names[winner]} wins and pays ${fmt(price, 1)}.`}>
            <line x1="30" x2={W - 30} y1={base} y2={base} stroke="#475569" />
            {bids.map((b, i) => {
                const x = 30 + i * (bw + gap);
                const win = i === winner;
                return (
                    <g key={i}>
                        <rect x={x} y={y(b)} width={bw} height={base - y(b)} rx="6" fill={i === 0 ? "#fde047" : "#6366f1"} opacity={win ? 1 : 0.55} stroke={win ? "#4ade80" : "none"} strokeWidth="3" />
                        <text x={x + bw / 2} y={y(b) - 6} textAnchor="middle" fontSize="13" fill="#e2e8f0" fontWeight="700">
                            {fmt(b, 1)}
                        </text>
                        <text x={x + bw / 2} y={base + 18} textAnchor="middle" fontSize="12" fill={win ? "#4ade80" : "#cbd5e1"} fontWeight={win ? 700 : 400}>
                            {names[i]}
                            {win ? " 🏆" : ""}
                        </text>
                    </g>
                );
            })}
            <line x1="30" x2={W - 30} y1={y(price)} y2={y(price)} stroke="#4ade80" strokeDasharray="6 4" strokeWidth="2" />
            <text x="30" y="16" fontSize="12" fill="#4ade80" fontWeight="700">
                dashed line: price paid {fmt(price, 1)}
            </text>
            {value !== undefined && (
                <g>
                    <line x1="30" x2={W - 30} y1={y(value)} y2={y(value)} stroke="#fde047" strokeDasharray="2 4" />
                    <text x={W - 30} y="16" textAnchor="end" fontSize="12" fill="#fde047">
                        dotted line: your value {fmt(value, 1)}
                    </text>
                </g>
            )}
        </svg>
    );
}

/** Profit against a setting you choose. Dots are your runs; the curve appears when you solve it. */
export function RunChart({ runs, curve, xMax, xLabel, yLabel, mark }: { runs: Point[]; curve?: Point[]; xMax: number; xLabel: string; yLabel: string; mark?: number }) {
    const W = 640;
    const H = 280;
    const L = 64;
    const R = 20;
    const T = 20;
    const B = 48;
    const all = [...runs, ...(curve ?? [])];
    const hi = Math.max(1, ...all.map((p) => p.y)) * 1.1;
    const lo = Math.min(0, ...all.map((p) => p.y)) * 1.1;
    const x = (v: number) => L + (v / xMax) * (W - L - R);
    const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label={`${yLabel} against ${xLabel}. ${runs.length} runs so far.`}>
            <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#64748b" />
            <line x1={L} x2={L} y1={T} y2={H - B} stroke="#334155" />
            {[lo, (lo + hi) / 2, hi].map((t) => (
                <text key={t} x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill="#94a3b8">
                    {fmt(t, 1)}
                </text>
            ))}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <text key={t} x={x(t * xMax)} y={H - B + 18} textAnchor="middle" fontSize="12" fill="#94a3b8">
                    {fmt(t * xMax, 2)}
                </text>
            ))}
            <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="13" fill="#cbd5e1">
                {xLabel}
            </text>
            <text x="14" y={H / 2} fontSize="12" fill="#cbd5e1" textAnchor="middle" transform={`rotate(-90 14 ${H / 2})`}>
                {yLabel}
            </text>
            {curve && <polyline fill="none" stroke="#4ade80" strokeWidth="2.5" points={curve.map((p) => `${x(p.x)},${y(p.y)}`).join(" ")} />}
            {mark !== undefined && <line x1={x(mark)} x2={x(mark)} y1={T} y2={H - B} stroke="#fde047" strokeDasharray="5 4" />}
            {runs.map((p, i) => (
                <circle key={i} cx={x(p.x)} cy={y(p.y)} r="6" fill="#fde047" stroke="#0f172a" strokeWidth="2" />
            ))}
        </svg>
    );
}

export function SecondPriceView({ level, onBack, onDone }: { level: SecondPriceLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const draws = secondDraws(level);
    const [bids, setBids] = useState<number[]>([]);
    const [shown, setShown] = useState(false);
    const [bid, setBid] = useState(50);
    const round = shown ? bids.length - 1 : bids.length;
    const finished = bids.length >= level.rounds && shown;
    const results = bids.map((b, i) => secondOutcome(draws[i], b));
    const profit = results.reduce((s, r) => s + r.profit, 0);
    const truthful = truthfulProfit(level);
    const stars = finished ? secondStars(level, profit) : 0;
    const v = draws[Math.min(round, level.rounds - 1)];
    const names = ["You", ...v.slice(1).map((_, i) => `Bot ${i + 1}`)];
    const last = shown ? results[results.length - 1] : null;
    const lastBids = shown ? [bids[bids.length - 1], ...v.slice(1)] : [];
    const place = () => {
        setBids((b) => [...b, bid]);
        setShown(true);
    };
    const next = () => {
        setShown(false);
        setBid(50);
    };
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">Auction {Math.min(round + 1, level.rounds)} of {level.rounds}</p>
                    <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 font-bold">Profit so far: {fmt(profit, 1)}</p>
                </div>
                <p className="rounded-xl bg-[#fde047]/20 p-2 text-lg font-bold">💎 The item is worth {fmt(v[0], 1)} to you.</p>
                {!shown ? (
                    <>
                        <Slider label="✉️ Your sealed bid" value={bid} min={0} max={100} step={0.5} onChange={setBid} />
                        <button type="button" onClick={place} className="btn-chunky btn-chunky-primary self-start">
                            🔨 Place bid
                        </button>
                    </>
                ) : (
                    last && (
                        <>
                            <BidsChart bids={lastBids} winner={last.won ? 0 : lastBids.indexOf(Math.max(...lastBids))} price={last.price} value={v[0]} names={names} />
                            <p className="rounded-xl bg-[#6366f1]/10 p-2 text-sm font-semibold" aria-live="polite">
                                {last.won ? `You won and paid ${fmt(last.price, 1)} (the second-highest bid). Profit: ${fmt(last.profit, 1)}.` : `You lost. The winning bid was ${fmt(Math.max(...v.slice(1)), 1)}. Profit: 0.`} If you had bid your true value, you would have made {fmt(secondOutcome(draws[round], draws[round][0]).profit, 1)}.
                            </p>
                            {!finished && (
                                <button type="button" onClick={next} className="btn-chunky btn-chunky-primary self-start">
                                    Next auction →
                                </button>
                            )}
                        </>
                    )
                )}
                {finished && (
                    <p className="font-semibold">
                        Total profit {fmt(profit, 1)}. Bidding your true value every time would have earned {fmt(truthful, 1)}.{stars === 0 ? "" : ""}
                    </p>
                )}
                {finished && stars === 0 && (
                    <button type="button" onClick={() => { setBids([]); setShown(false); setBid(50); }} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent self-start">
                        🔄 Play again
                    </button>
                )}
                {results.length > 0 && (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-96 border-collapse text-sm">
                            <thead>
                                <tr className="text-left text-muted-foreground">
                                    <th className="px-2">#</th>
                                    <th className="px-2">Value</th>
                                    <th className="px-2">Your bid</th>
                                    <th className="px-2">Result</th>
                                    <th className="px-2">Profit</th>
                                    <th className="px-2">If truthful</th>
                                </tr>
                            </thead>
                            <tbody>
                                {results.map((r, i) => (
                                    <tr key={i} className="border-t border-border">
                                        <td className="px-2">{i + 1}</td>
                                        <td className="px-2 font-mono">{fmt(draws[i][0], 1)}</td>
                                        <td className="px-2 font-mono">{fmt(bids[i], 1)}</td>
                                        <td className="px-2">{r.won ? `won at ${fmt(r.price, 1)}` : "lost"}</td>
                                        <td className="px-2 font-mono">{fmt(r.profit, 1)}</td>
                                        <td className="px-2 font-mono">{fmt(secondOutcome(draws[i], draws[i][0]).profit, 1)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </LevelFrame>
    );
}

export function FirstPriceView({ level, onBack, onDone }: { level: FirstPriceLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [draws] = useState(() => firstDraws(level));
    const [best] = useState(() => bestShade(draws));
    const [shade, setShade] = useState(1);
    const [runs, setRuns] = useState<{ x: number; y: number; win: number }[]>([]);
    const [curve, setCurve] = useState<Point[] | undefined>(undefined);
    const topRatio = Math.max(0, ...runs.map((r) => r.y / best.profit));
    const stars = starsFor(topRatio, level.stars);
    const run = () => {
        const r = firstPriceProfit(draws, shade);
        const next = [...runs.filter((x) => x.x !== shade), { x: shade, y: r.profit, win: r.winRate }];
        setRuns(next);
        if (r.profit / best.profit >= level.stars[0]) setCurve(Array.from({ length: 51 }, (_, i) => ({ x: i / 50, y: firstPriceProfit(draws, i / 50).profit })));
    };
    const last = runs.find((r) => r.x === shade);
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <p className="text-sm">
                    {level.bidders} bidders, values between 0 and 100. You bid <b>share × your value</b>. The other {level.bidders - 1} bots bid {level.bidders - 1}/{level.bidders} of theirs.
                </p>
                <RunChart runs={runs} curve={curve} xMax={1} xLabel="your bid as a share of your value" yLabel="average profit per auction" mark={shade} />
                <Slider label="✉️ Your bid share" value={shade} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}% of value`} onChange={setShade} />
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={run} className="btn-chunky btn-chunky-primary">
                        🔨 Run {level.draws} auctions
                    </button>
                    {last && (
                        <p className="text-sm font-semibold" aria-live="polite">
                            At {Math.round(last.x * 100)}%: you win {Math.round(last.win * 100)}% of auctions and make {fmt(last.y, 2)} per auction.
                        </p>
                    )}
                </div>
                {runs.length > 0 && stars === 0 && <p className="text-sm text-muted-foreground">Bid too high and you win a lot but make little on each. Bid too low and you make a lot on each win but rarely win. Try a few shares.</p>}
                {curve && (
                    <p className="rounded-xl bg-[#22c55e]/15 p-2 text-sm font-semibold">
                        The green curve shows every share. The top is near {Math.round(best.shade * 100)}%, and the theory says {level.bidders - 1}/{level.bidders} = {Math.round(((level.bidders - 1) / level.bidders) * 100)}%.
                    </p>
                )}
            </section>
        </LevelFrame>
    );
}

export function CurseView({ level, onBack, onDone }: { level: CurseLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [draws] = useState(() => curseDraws(level));
    const [best] = useState(() => curseBest(level));
    const [margin, setMargin] = useState(0);
    const [runs, setRuns] = useState<{ x: number; y: number; win: number }[]>([]);
    const [curve, setCurve] = useState<Point[] | undefined>(undefined);
    const [watch, setWatch] = useState<{ over: number; n: number } | null>(null);
    const topRatio = Math.max(0, ...runs.map((r) => r.y / best.profit));
    const stars = starsFor(topRatio, level.stars);
    const run = () => {
        const r = curseProfit(draws, margin, level.botMargin);
        setRuns((x) => [...x.filter((q) => q.x !== margin), { x: margin, y: r.profit, win: r.winRate }]);
        if (r.profit > 0 && r.profit / best.profit >= level.stars[0]) setCurve(Array.from({ length: 41 }, (_, i) => ({ x: i, y: curseProfit(draws, i, level.botMargin).profit })));
    };
    const last = runs.find((r) => r.x === margin);
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={() => {
                            const d = drawCommon(5000, level.seed + 1);
                            setWatch({ over: naiveOverpay(d), n: d.length });
                        }}
                        className="rounded-full border-2 border-border bg-card px-3 py-2 text-sm font-semibold hover:bg-accent"
                    >
                        👀 Watch 5000 auctions where everybody bids their estimate
                    </button>
                    {watch && (
                        <p className="text-sm font-semibold" aria-live="polite">
                            The winner paid {fmt(watch.over, 1)} more than the jar was worth, on average. Theory: −{CURSE.noise} + {2 * CURSE.noise}·n/(n+1) = {fmt(-CURSE.noise + (2 * CURSE.noise * CURSE.bidders) / (CURSE.bidders + 1), 1)}.
                        </p>
                    )}
                </div>
                <RunChart runs={runs} curve={curve} xMax={40} xLabel="margin you take off your estimate" yLabel="average profit per auction" mark={margin} />
                <Slider label="✂️ Margin below your estimate" value={margin} min={0} max={40} step={0.5} onChange={setMargin} />
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={run} className="btn-chunky btn-chunky-primary">
                        🔨 Run {level.draws} auctions
                    </button>
                    {last && (
                        <p className="text-sm font-semibold" aria-live="polite">
                            With margin {margin}: you win {Math.round(last.win * 100)}% and make {fmt(last.y, 2)} per auction.
                        </p>
                    )}
                </div>
                {curve && <p className="rounded-xl bg-[#22c55e]/15 p-2 text-sm font-semibold">The best margin is about {fmt(best.margin, 1)}, close to the size of the estimation error ({CURSE.noise}).</p>}
            </section>
        </LevelFrame>
    );
}
