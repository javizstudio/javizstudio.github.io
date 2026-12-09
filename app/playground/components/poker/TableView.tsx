"use client";

import type { Hand } from "../../poker-school/table";
import { potOf } from "../../poker-school/table";
import { CardGroup } from "./CardView";

const CX = 400;
const CY = 250;

/** Where seat i sits. Seat 0 (you) is at the bottom, the others go clockwise around the table. */
export function seatXY(i: number, n: number): { x: number; y: number } {
    const a = (Math.PI / 2 + (i * 2 * Math.PI) / n) % (2 * Math.PI);
    return { x: CX + 345 * Math.cos(a), y: CY + 170 * Math.sin(a) };
}

/** The table as one SVG picture: seats, cards, bets, the pot and the dealer button */
export default function TableView({ hand, names, human = 0 }: { hand: Hand; names: string[]; human?: number }) {
    const n = hand.seats.length;
    const pot = potOf(hand);
    const showdown = hand.done && hand.result?.showdown;
    const winners = new Set(hand.result ? Object.entries(hand.result.won).filter(([, v]) => v > 0).map(([k]) => Number(k)) : []);
    return (
        <svg viewBox="0 0 800 500" className="w-full rounded-2xl bg-[#0b1220]" role="img" aria-label={`Poker table, ${n} players, pot ${pot} chips`}>
            <ellipse cx={CX} cy={CY} rx="372" ry="205" fill="#4b2e17" />
            <ellipse cx={CX} cy={CY} rx="352" ry="187" fill="#166534" stroke="#14532d" strokeWidth="4" />
            <ellipse cx={CX} cy={CY} rx="300" ry="145" fill="none" stroke="#22c55e" strokeOpacity="0.35" strokeWidth="2" />
            <text x={CX} y={CY - 62} textAnchor="middle" fontSize="20" fontWeight="700" fill="#fde68a" fontFamily="Arial, Helvetica, sans-serif">
                Pot {pot}
            </text>
            {Array.from({ length: 5 }, (_, k) => {
                const c = hand.board[k];
                const x = CX - 5 * 29 + k * 58;
                return c === undefined ? <rect key={k} x={x} y={CY - 42} width="56" height="78" rx="6" fill="none" stroke="#22c55e" strokeOpacity="0.4" strokeDasharray="4 4" /> : <CardGroup key={k} card={c} x={x} y={CY - 42} />;
            })}
            <text x={CX} y={CY + 62} textAnchor="middle" fontSize="13" fill="#bbf7d0" fontFamily="Arial, Helvetica, sans-serif">
                {hand.done ? (showdown ? "Showdown" : "Hand over") : hand.street === "preflop" ? "Before the flop" : `On the ${hand.street}`}
            </text>
            {hand.seats.map((s, i) => {
                const { x, y } = seatXY(i, n);
                const mine = i === human;
                const faceUp = mine || (showdown && !s.folded);
                const cardsAbove = y > CY - 20 || mine;
                const cy = cardsAbove ? y - 22 - 62 : y + 24;
                const win = winners.has(i);
                const turn = hand.toAct === i;
                const bx = x + (CX - x) * 0.32;
                const by = y + (CY - y) * 0.32;
                return (
                    <g key={i} opacity={s.folded ? 0.45 : 1}>
                        {!s.folded && (
                            <g transform={`translate(${x - 38} ${cy}) scale(0.78)`}>
                                <CardGroup card={s.hole[0]} faceDown={!faceUp} />
                                <CardGroup card={s.hole[1]} x={34} faceDown={!faceUp} />
                            </g>
                        )}
                        <rect x={x - 76} y={y - 22} width="152" height="44" rx="10" fill={mine ? "#1e3a8a" : "#1f2937"} stroke={win ? "#4ade80" : turn ? "#facc15" : "#475569"} strokeWidth={win || turn ? 3.5 : 1.5} />
                        <text x={x} y={y - 4} textAnchor="middle" fontSize="14" fontWeight="700" fill="#f8fafc" fontFamily="Arial, Helvetica, sans-serif">
                            {names[i]} · {s.pos}
                        </text>
                        <text x={x} y={y + 14} textAnchor="middle" fontSize="13" fill={s.allIn ? "#fca5a5" : "#fde68a"} fontFamily="Arial, Helvetica, sans-serif">
                            {s.folded ? "folded" : s.allIn ? `all-in` : `${s.stack} chips`}
                            {win && hand.result ? `  +${hand.result.won[i]}` : ""}
                        </text>
                        {s.bet > 0 && !hand.done && (
                            <g>
                                <circle cx={bx} cy={by} r="15" fill="#f59e0b" stroke="#fff7ed" strokeWidth="2" strokeDasharray="3 2" />
                                <text x={bx} y={by + 4.5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#1c1917" fontFamily="Arial, Helvetica, sans-serif">
                                    {s.bet}
                                </text>
                            </g>
                        )}
                        {i === hand.button && (
                            <g>
                                <circle cx={x + 82} cy={y - 14} r="11" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.5" />
                                <text x={x + 82} y={y - 9.5} textAnchor="middle" fontSize="13" fontWeight="800" fill="#0f172a" fontFamily="Arial, Helvetica, sans-serif">
                                    D
                                </text>
                            </g>
                        )}
                    </g>
                );
            })}
        </svg>
    );
}
