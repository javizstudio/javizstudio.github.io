"use client";

import { useState } from "react";
import { decisions, layoutTree, readyNodes, solveTree, type Decision, type TNode } from "../../game-theory/engine";
import { chooseTreeMove, starsForTries, type TreeLevel } from "../../game-theory/levels";
import { LevelFrame } from "./common";

const PLAYER_COLOUR = ["#60a5fa", "#fb923c"];
const ROW_H = 58;
const LEFT = 56;
const RIGHT = 96;

/** A game tree drawn left to right. Click a move label on a glowing node to choose it. */
export function TreeScene({ tree, players, chosen, ready, onPick }: { tree: TNode; players: [string, string]; chosen: Record<string, number>; ready: string[]; onPick?: (id: string, move: number) => void }) {
    const lay = layoutTree(tree);
    const W = 760;
    const colW = (W - LEFT - RIGHT) / Math.max(lay.depth, 1);
    const H = 56 + lay.rows * ROW_H;
    const px = (d: number) => LEFT + d * colW;
    const py = (r: number) => 60 + r * ROW_H;
    const byNode = new Map<TNode, (typeof lay.placed)[number]>();
    lay.placed.forEach((p) => byNode.set(p.node, p));
    const readyNum = (id: string) => ready.indexOf(id) + 1;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label="A game tree. Read it from left to right, and solve it from the right.">
            <text x="14" y="22" fontSize="13" fontWeight="700">
                <tspan fill="#94a3b8">Payoffs: (</tspan>
                <tspan fill={PLAYER_COLOUR[0]}>{players[0]}</tspan>
                <tspan fill="#94a3b8">, </tspan>
                <tspan fill={PLAYER_COLOUR[1]}>{players[1]}</tspan>
                <tspan fill="#94a3b8">)</tspan>
            </text>
            {lay.placed.map((p, i) => {
                if (!p.parent) return null;
                const par = byNode.get(p.parent.node)!;
                const d = p.parent.node;
                const picked = chosen[d.id] === p.parent.move;
                const decided = d.id in chosen;
                const x1 = px(par.depth);
                const y1 = py(par.row);
                const x2 = px(p.depth);
                const y2 = py(p.row);
                const mx = x1 + (x2 - x1) * 0.55;
                const my = y1 + (y2 - y1) * 0.55;
                const label = d.moves[p.parent.move].label;
                const w = label.length * 7 + 16;
                const active = ready.includes(d.id);
                return (
                    <g key={i}>
                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={picked ? "#4ade80" : decided ? "#475569" : "#94a3b8"} strokeWidth={picked ? 5 : 2} strokeDasharray={decided && !picked ? "4 5" : undefined} />
                        <g
                            className={active ? "cursor-pointer" : ""}
                            role={active ? "button" : undefined}
                            tabIndex={active ? 0 : undefined}
                            aria-label={active ? `Node ${readyNum(d.id)}: choose ${label}` : undefined}
                            onClick={() => active && onPick?.(d.id, p.parent!.move)}
                            onKeyDown={(e) => {
                                if (active && (e.key === "Enter" || e.key === " ")) {
                                    e.preventDefault();
                                    onPick?.(d.id, p.parent!.move);
                                }
                            }}
                        >
                            <rect x={mx - w / 2} y={my - 12} width={w} height="24" rx="12" fill={picked ? "#14532d" : active ? "#312e81" : "#1e293b"} stroke={picked ? "#4ade80" : active ? "#818cf8" : "#334155"} strokeWidth="1.5" />
                            <text x={mx} y={my + 4} textAnchor="middle" fontSize="12" fill={decided && !picked ? "#64748b" : "#f1f5f9"} fontWeight="600">
                                {label}
                            </text>
                        </g>
                    </g>
                );
            })}
            {lay.placed.map((p, i) => {
                const x = px(p.depth);
                const y = py(p.row);
                if (p.node.kind === "leaf") {
                    const s = `(${p.node.pay[0]}, ${p.node.pay[1]})`;
                    return (
                        <g key={i}>
                            <rect x={x - 4} y={y - 15} width={s.length * 9 + 14} height="30" rx="8" fill="#1e293b" stroke="#475569" />
                            <text x={x + 3} y={y + 5} fontSize="15" fontWeight="700">
                                <tspan fill={PLAYER_COLOUR[0]}>({p.node.pay[0]}</tspan>
                                <tspan fill="#94a3b8">, </tspan>
                                <tspan fill={PLAYER_COLOUR[1]}>{p.node.pay[1]}</tspan>
                                <tspan fill="#94a3b8">)</tspan>
                            </text>
                        </g>
                    );
                }
                const d = p.node as Decision;
                const isReady = ready.includes(d.id);
                const decided = d.id in chosen;
                const colour = PLAYER_COLOUR[d.player];
                return (
                    <g key={i}>
                        {isReady && <circle cx={x} cy={y} r="22" fill="none" stroke="#818cf8" strokeWidth="3" className="animate-pulse" />}
                        <circle cx={x} cy={y} r="15" fill={colour} stroke="#0f172a" strokeWidth="2" />
                        <text x={x} y={y + 5} textAnchor="middle" fontSize="14" fontWeight="800" fill="#0f172a">
                            {isReady ? readyNum(d.id) : decided ? "✓" : players[d.player][0]}
                        </text>
                        <text x={x} y={y - 24} textAnchor="middle" fontSize="12" fill={colour} fontWeight="700">
                            {players[d.player]}
                        </text>
                        {decided && (
                            <text x={x} y={y + 34} textAnchor="middle" fontSize="11" fill="#4ade80" fontWeight="700">
                                → ({solveTree(d).value.join(", ")})
                            </text>
                        )}
                    </g>
                );
            })}
        </svg>
    );
}

function pathText(tree: TNode): string {
    const sol = solveTree(tree);
    const parts: string[] = [];
    let n: TNode = tree;
    while (n.kind === "move") {
        const m = n.moves[sol.choice[n.id]];
        parts.push(m.label);
        n = m.to;
    }
    return parts.join(" → ");
}

export function TreeLevelView({ level, onBack, onDone }: { level: TreeLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const [chosen, setChosen] = useState<Record<string, number>>({});
    const [wrong, setWrong] = useState(0);
    const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const done = new Set(Object.keys(chosen));
    const ready = readyNodes(level.tree, done);
    const all = decisions(level.tree);
    const finished = done.size === all.length;
    const pick = (id: string, move: number) => {
        if (finished) return;
        const res = chooseTreeMove(level.tree, done, id, move, level.players);
        setMsg({ ok: res.ok, text: res.message });
        if (res.ok) setChosen((c) => ({ ...c, [id]: move }));
        else setWrong((w) => w + 1);
    };
    const stars = finished ? starsForTries(wrong) : 0;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <TreeScene tree={level.tree} players={level.players} chosen={chosen} ready={ready} onPick={pick} />
                {!finished && (
                    <div className="flex flex-col gap-2">
                        <p className="text-sm font-semibold">Pick the best move for whoever decides at each glowing node. Start from the right.</p>
                        {ready.map((id, i) => {
                            const d = all.find((x) => x.id === id)!;
                            return (
                                <div key={id} className="flex flex-wrap items-center gap-2">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-full text-sm font-extrabold text-[#0f172a]" style={{ background: PLAYER_COLOUR[d.player] }}>
                                        {i + 1}
                                    </span>
                                    <span className="text-sm font-bold">{level.players[d.player]} chooses:</span>
                                    {d.moves.map((m, k) => (
                                        <button key={k} type="button" onClick={() => pick(id, k)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                            {m.label}
                                        </button>
                                    ))}
                                </div>
                            );
                        })}
                    </div>
                )}
                {msg && (
                    <p className={`rounded-xl p-2 text-sm font-semibold ${msg.ok ? "bg-[#22c55e]/15" : "bg-[#f59e0b]/15"}`} aria-live="polite">
                        {msg.ok ? "✅ " : "🚫 "}
                        {msg.text}
                    </p>
                )}
                {finished && <p className="rounded-xl bg-[#6366f1]/10 p-2 text-sm font-semibold">With best play, the game goes: {pathText(level.tree)}.</p>}
            </section>
        </LevelFrame>
    );
}
