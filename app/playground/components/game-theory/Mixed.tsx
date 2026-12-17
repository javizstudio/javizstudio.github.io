"use client";

import { useState } from "react";
import { adaptiveProbs, mixed2x2, opponentLine } from "../../game-theory/engine";
import { adaptiveRun, indifferencePoint, starsFor, starsForTries, type AdaptiveLevel, type IndifferenceLevel } from "../../game-theory/levels";
import type { Game } from "../../game-theory/engine";
import { LevelFrame, Slider, fmt } from "./common";

const LINE_A = "#38bdf8";
const LINE_B = "#f472b6";

/** The opponent's expected payoff for each pure reply, as your mix p changes. Where the lines cross, they are indifferent. */
export function MixChart({ game, p, labels, yLabel, showCross }: { game: Game; p: number; labels: [string, string]; yLabel: string; showCross?: boolean }) {
    const W = 640;
    const H = 300;
    const L = 64;
    const R = 24;
    const T = 44;
    const B = 52;
    const ends = [opponentLine(game, 0, 0), opponentLine(game, 0, 1), opponentLine(game, 1, 0), opponentLine(game, 1, 1)];
    const lo = Math.min(...ends);
    const hi = Math.max(...ends);
    const pad = (hi - lo) * 0.12 || 0.1;
    const y0 = lo - pad;
    const y1 = hi + pad;
    const x = (v: number) => L + v * (W - L - R);
    const y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const ua = opponentLine(game, 0, p);
    const ub = opponentLine(game, 1, p);
    const star = showCross ? (mixed2x2(game)?.p ?? null) : null;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => y0 + ((y1 - y0) * t));
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label={`Chart. At your mix ${fmt(p, 2)}, the opponent earns ${fmt(ua, 3)} with their first move and ${fmt(ub, 3)} with their second.`}>
            {ticks.map((t) => (
                <g key={t}>
                    <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#1e293b" />
                    <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill="#94a3b8">
                        {fmt(t, 2)}
                    </text>
                </g>
            ))}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <g key={t}>
                    <line x1={x(t)} x2={x(t)} y1={H - B} y2={H - B + 5} stroke="#64748b" />
                    <text x={x(t)} y={H - B + 20} textAnchor="middle" fontSize="12" fill="#94a3b8">
                        {t}
                    </text>
                </g>
            ))}
            <text x={W / 2} y={H - 12} textAnchor="middle" fontSize="13" fill="#cbd5e1">
                p = your chance of playing your first move
            </text>
            <text x="14" y={H / 2} fontSize="12" fill="#cbd5e1" transform={`rotate(-90 14 ${H / 2})`} textAnchor="middle">
                {yLabel}
            </text>
            <line x1={x(0)} y1={y(opponentLine(game, 0, 0))} x2={x(1)} y2={y(opponentLine(game, 0, 1))} stroke={LINE_A} strokeWidth="3" />
            <line x1={x(0)} y1={y(opponentLine(game, 1, 0))} x2={x(1)} y2={y(opponentLine(game, 1, 1))} stroke={LINE_B} strokeWidth="3" />
            <line x1={x(p)} x2={x(p)} y1={T} y2={H - B} stroke="#fde047" strokeWidth="2" strokeDasharray="5 4" />
            <circle cx={x(p)} cy={y(ua)} r="6" fill={LINE_A} stroke="#fff" strokeWidth="2" />
            <circle cx={x(p)} cy={y(ub)} r="6" fill={LINE_B} stroke="#fff" strokeWidth="2" />
            {star !== null && (
                <g>
                    <circle cx={x(star)} cy={y(opponentLine(game, 0, star))} r="9" fill="none" stroke="#4ade80" strokeWidth="3" />
                    <text x={x(star) + 16} y={y(opponentLine(game, 0, star)) + 30} textAnchor={star > 0.6 ? "end" : "start"} dx={star > 0.6 ? -32 : 0} fontSize="13" fill="#4ade80" fontWeight="700">
                        indifferent at p = {fmt(star, 3)}
                    </text>
                </g>
            )}
            <g fontSize="12" fontWeight="700">
                <rect x={L + 8} y={12} width="12" height="12" fill={LINE_A} rx="2" />
                <text x={L + 26} y={22} fill={LINE_A}>
                    {labels[0]}
                </text>
                <rect x={L + 210} y={12} width="12" height="12" fill={LINE_B} rx="2" />
                <text x={L + 228} y={22} fill={LINE_B}>
                    {labels[1]}
                </text>
            </g>
        </svg>
    );
}

export function IndifferenceLevelView({ level, onBack, onDone }: { level: IndifferenceLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [p, setP] = useState(0.5);
    const [locked, setLocked] = useState(false);
    const [wrong, setWrong] = useState(0);
    const [msg, setMsg] = useState("");
    const star = indifferencePoint(level);
    const ua = opponentLine(level.game, 0, p);
    const ub = opponentLine(level.game, 1, p);
    const eqValue = opponentLine(level.game, 0, star);
    const lock = () => {
        if (Math.abs(p - star) <= level.tol) {
            setLocked(true);
            setMsg(`Yes. At p = ${fmt(star, 3)} both of their moves pay ${fmt(eqValue, 3)}. They cannot do better by choosing differently.`);
        } else {
            setWrong((w) => w + 1);
            const best = ua > ub ? level.lineLabels[0] : level.lineLabels[1];
            setMsg(`Not indifferent. "${best}" earns them ${fmt(Math.max(ua, ub), 3)}, more than the ${fmt(eqValue, 3)} they get when you mix correctly. They would exploit you.`);
        }
    };
    const stars = locked ? starsForTries(wrong) : 0;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <MixChart game={level.game} p={p} labels={level.lineLabels} yLabel={level.yLabel} showCross={locked} />
                <Slider label={`🎚️ Your chance of "${level.youLabels[0]}"`} value={p} min={0} max={1} step={0.01} disabled={locked} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => { setP(v); setMsg(""); }} />
                <div className="grid grid-cols-2 gap-2 text-center text-sm font-bold">
                    <div className="rounded-xl p-2" style={{ background: "#38bdf822" }}>
                        {level.lineLabels[0]}: {fmt(ua, 3)}
                    </div>
                    <div className="rounded-xl p-2" style={{ background: "#f472b622" }}>
                        {level.lineLabels[1]}: {fmt(ub, 3)}
                    </div>
                </div>
                <p className="text-sm text-muted-foreground">Gap between the two lines: {fmt(Math.abs(ua - ub), 3)}. You win when the gap is zero.</p>
                {!locked && (
                    <button type="button" onClick={lock} className="btn-chunky btn-chunky-primary self-start">
                        🔒 Lock in my mix
                    </button>
                )}
                {msg && (
                    <p className={`rounded-xl p-2 text-sm font-semibold ${locked ? "bg-[#22c55e]/15" : "bg-[#f59e0b]/15"}`} aria-live="polite">
                        {msg}
                    </p>
                )}
                {wrong >= 2 && !locked && <p className="text-sm">Hint: look where the blue and pink lines cross.</p>}
            </section>
        </LevelFrame>
    );
}

export function AdaptiveLevelView({ level, onBack, onDone }: { level: AdaptiveLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [moves, setMoves] = useState<number[]>([]);
    const [attempt, setAttempt] = useState(0);
    const g = level.game;
    const run = adaptiveRun(level, moves, attempt);
    const counts = g.youMoves.map((_, k) => moves.filter((m) => m === k).length);
    const next = adaptiveProbs(g.bot, counts, level.prior, level.sharpness);
    const belief = counts.map((c, k) => (c + level.prior[k]) / (moves.length + level.prior.reduce((s, v) => s + v, 0)));
    const finished = moves.length >= level.rounds;
    const stars = finished ? starsFor(run.score, level.stars) : 0;
    const play = (m: number) => {
        if (!finished) setMoves((x) => [...x, m]);
    };
    const coin = () => play(Math.floor(Math.random() * g.youMoves.length));
    const lastI = moves.length - 1;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold">🤖 The tracker</p>
                    <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 font-bold">
                        Round {Math.min(moves.length + 1, level.rounds)} of {level.rounds} · score {run.score > 0 ? "+" : ""}
                        {run.score}
                    </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                        <p className="mb-1 text-sm font-bold">What the bot believes about you</p>
                        {g.youMoves.map((m, k) => (
                            <div key={m} className="mb-1 flex items-center gap-2 text-sm">
                                <span className="w-20">{m}</span>
                                <div className="h-4 flex-1 overflow-hidden rounded bg-[#1e293b]">
                                    <div className="h-4 bg-[#6366f1]" style={{ width: `${belief[k] * 100}%` }} />
                                </div>
                                <span className="w-10 text-right font-mono">{Math.round(belief[k] * 100)}%</span>
                            </div>
                        ))}
                    </div>
                    <div>
                        <p className="mb-1 text-sm font-bold">What the bot will probably play next</p>
                        {g.botMoves.map((m, k) => (
                            <div key={m} className="mb-1 flex items-center gap-2 text-sm">
                                <span className="w-20">{m}</span>
                                <div className="h-4 flex-1 overflow-hidden rounded bg-[#1e293b]">
                                    <div className="h-4 bg-[#f97316]" style={{ width: `${next[k] * 100}%` }} />
                                </div>
                                <span className="w-10 text-right font-mono">{Math.round(next[k] * 100)}%</span>
                            </div>
                        ))}
                    </div>
                </div>
                {lastI >= 0 && (
                    <p className="rounded-xl bg-[#6366f1]/10 p-2 text-sm font-semibold" aria-live="polite">
                        Last round: you played {g.youMoves[moves[lastI]]}, the bot played {g.botMoves[run.bots[lastI]]}. {g.you[moves[lastI]][run.bots[lastI]] > 0 ? "You win." : g.you[moves[lastI]][run.bots[lastI]] < 0 ? "The bot wins." : "A draw."}
                    </p>
                )}
                <div className="flex flex-wrap gap-1" aria-label="Round results">
                    {moves.map((m, i) => {
                        const v = g.you[m][run.bots[i]];
                        return (
                            <span key={i} title={`${g.youMoves[m]} vs ${g.botMoves[run.bots[i]]}`} className={`flex h-6 w-6 items-center justify-center rounded text-xs font-bold text-white ${v > 0 ? "bg-[#22c55e]" : v < 0 ? "bg-[#ef4444]" : "bg-[#64748b]"}`}>
                                {v > 0 ? "+" : v < 0 ? "−" : "="}
                            </span>
                        );
                    })}
                </div>
                {!finished ? (
                    <div className="flex flex-wrap gap-2">
                        {g.youMoves.map((m, k) => (
                            <button key={m} type="button" onClick={() => play(k)} className="btn-chunky btn-chunky-primary">
                                {m}
                            </button>
                        ))}
                        <button type="button" onClick={coin} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                            🎲 Pick for me at random
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="font-semibold">{stars > 0 ? "Goal reached!" : `You finished on ${run.score}. You need ${level.stars[0]} or better.`}</p>
                        <button
                            type="button"
                            onClick={() => {
                                setMoves([]);
                                setAttempt((a) => a + 1);
                            }}
                            className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent"
                        >
                            🔄 Play again
                        </button>
                    </div>
                )}
                <p className="text-xs text-muted-foreground">Win = +1, lose = −1. The bot picks its move with the odds shown, based on your counts so far. Every try uses fresh luck.</p>
            </section>
        </LevelFrame>
    );
}
