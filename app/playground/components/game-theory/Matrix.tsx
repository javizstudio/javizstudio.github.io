"use client";

import { useState } from "react";
import { iterateDominance, type Game } from "../../game-theory/engine";
import { checkMarks, checkNash, emptyMarks, starsForTries, tryEliminate, type DominanceLevel, type Marks, type NashLevel } from "../../game-theory/levels";
import { LevelFrame } from "./common";

const ROW_COLOUR = "#60a5fa";
const COL_COLOUR = "#fb923c";
const CELL_W = 150;
const CELL_H = 78;
const LABEL_W = 118;
const HEAD_H = 56;

type Mode = "marks" | "nash" | "dominance" | "view";

/** A payoff table as SVG. Left number in each cell is the row player's, right number is the column player's. */
export function PayoffMatrix({
    game,
    marks,
    picked = [],
    crossedRows = [],
    crossedCols = [],
    mode,
    onMark,
    onCell,
    onLabel,
}: {
    game: Game;
    marks?: Marks;
    picked?: [number, number][];
    crossedRows?: number[];
    crossedCols?: number[];
    mode: Mode;
    onMark?: (side: "row" | "col", r: number, c: number) => void;
    onCell?: (r: number, c: number) => void;
    onLabel?: (who: 0 | 1, s: number) => void;
}) {
    const nr = game.rows.length;
    const nc = game.cols.length;
    const W = LABEL_W + nc * CELL_W + 12;
    const H = HEAD_H + nr * CELL_H + 12;
    const key = (e: React.KeyboardEvent, fn?: () => void) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fn?.();
        }
    };
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none rounded-xl bg-[#0f172a]" role="group" aria-label={`Payoff table: ${game.name}`}>
            <text x={LABEL_W + (nc * CELL_W) / 2} y="18" textAnchor="middle" fontSize="13" fill={COL_COLOUR} fontWeight="700">
                Column player picks →
            </text>
            <text x="8" y={HEAD_H - 10} fontSize="13" fill={ROW_COLOUR} fontWeight="700">
                Row player ↓
            </text>
            {game.cols.map((c, j) => {
                const gone = crossedCols.includes(j);
                const x = LABEL_W + j * CELL_W + CELL_W / 2;
                return (
                    <g key={c} opacity={gone ? 0.35 : 1} className={mode === "dominance" && !gone ? "cursor-pointer" : ""} role={mode === "dominance" ? "button" : undefined} tabIndex={mode === "dominance" && !gone ? 0 : undefined} aria-label={mode === "dominance" ? `${gone ? "Crossed out" : "Cross out"} column ${c}` : undefined} onClick={() => mode === "dominance" && !gone && onLabel?.(1, j)} onKeyDown={(e) => key(e, () => mode === "dominance" && !gone && onLabel?.(1, j))}>
                        <rect x={x - CELL_W / 2 + 4} y="26" width={CELL_W - 8} height="26" rx="8" fill={mode === "dominance" && !gone ? "#334155" : "#1e293b"} stroke={COL_COLOUR} strokeWidth="1.5" />
                        <text x={x} y="44" textAnchor="middle" fontSize="15" fill="#f1f5f9" fontWeight="700" textDecoration={gone ? "line-through" : undefined}>
                            {c}
                        </text>
                        {gone && <line x1={x - CELL_W / 2 + 14} x2={x + CELL_W / 2 - 14} y1="39" y2="39" stroke="#f87171" strokeWidth="3" />}
                    </g>
                );
            })}
            {game.rows.map((r, i) => {
                const gone = crossedRows.includes(i);
                const y = HEAD_H + i * CELL_H;
                return (
                    <g key={r}>
                        <g opacity={gone ? 0.35 : 1} className={mode === "dominance" && !gone ? "cursor-pointer" : ""} role={mode === "dominance" ? "button" : undefined} tabIndex={mode === "dominance" && !gone ? 0 : undefined} aria-label={mode === "dominance" ? `${gone ? "Crossed out" : "Cross out"} row ${r}` : undefined} onClick={() => mode === "dominance" && !gone && onLabel?.(0, i)} onKeyDown={(e) => key(e, () => mode === "dominance" && !gone && onLabel?.(0, i))}>
                            <rect x="6" y={y + 8} width={LABEL_W - 14} height={CELL_H - 16} rx="8" fill={mode === "dominance" && !gone ? "#334155" : "#1e293b"} stroke={ROW_COLOUR} strokeWidth="1.5" />
                            <text x={LABEL_W / 2 - 1} y={y + CELL_H / 2 + 5} textAnchor="middle" fontSize="15" fill="#f1f5f9" fontWeight="700">
                                {r}
                            </text>
                            {gone && <line x1="14" x2={LABEL_W - 16} y1={y + CELL_H / 2} y2={y + CELL_H / 2} stroke="#f87171" strokeWidth="3" />}
                        </g>
                        {game.cols.map((c, j) => {
                            const x = LABEL_W + j * CELL_W;
                            const dead = gone || crossedCols.includes(j);
                            const chosen = picked.some((p) => p[0] === i && p[1] === j);
                            const rowMark = marks?.row[i][j];
                            const colMark = marks?.col[i][j];
                            return (
                                <g key={c} opacity={dead ? 0.25 : 1}>
                                    <rect x={x + 4} y={y + 4} width={CELL_W - 8} height={CELL_H - 8} rx="10" fill={chosen ? "#14532d" : "#1e293b"} stroke={chosen ? "#4ade80" : "#334155"} strokeWidth={chosen ? 3 : 1.5} />
                                    <line x1={x + CELL_W / 2} x2={x + CELL_W / 2} y1={y + 16} y2={y + CELL_H - 16} stroke="#334155" />
                                    {mode === "nash" && (
                                        <rect x={x + 4} y={y + 4} width={CELL_W - 8} height={CELL_H - 8} rx="10" fill="transparent" className="cursor-pointer" role="button" tabIndex={0} aria-pressed={chosen} aria-label={`Equilibrium? ${game.rows[i]}, ${game.cols[j]}. Payoffs ${game.a[i][j]} and ${game.b[i][j]}`} onClick={() => onCell?.(i, j)} onKeyDown={(e) => key(e, () => onCell?.(i, j))} />
                                    )}
                                    {([
                                        ["row", x + CELL_W / 4 + 2, game.a[i][j], ROW_COLOUR, rowMark],
                                        ["col", x + (CELL_W * 3) / 4 - 2, game.b[i][j], COL_COLOUR, colMark],
                                    ] as const).map(([side, cx, v, colour, marked]) => (
                                        <g key={side}>
                                            <text x={cx} y={y + CELL_H / 2 + 8} textAnchor="middle" fontSize="26" fontWeight="700" fill={colour}>
                                                {v}
                                            </text>
                                            {marked && <line x1={cx - String(v).length * 8 - 2} x2={cx + String(v).length * 8 + 2} y1={y + CELL_H / 2 + 16} y2={y + CELL_H / 2 + 16} stroke={colour} strokeWidth="4" strokeLinecap="round" />}
                                            {mode === "marks" && (
                                                <rect x={cx - CELL_W / 4 + 2} y={y + 8} width={CELL_W / 2 - 8} height={CELL_H - 16} rx="8" fill="transparent" className="cursor-pointer" role="button" tabIndex={0} aria-pressed={!!marked} aria-label={`${side === "row" ? "Row" : "Column"} player's payoff ${v} when row is ${game.rows[i]} and column is ${game.cols[j]}. ${marked ? "Underlined" : "Not underlined"}`} onClick={() => onMark?.(side, i, j)} onKeyDown={(e) => key(e, () => onMark?.(side, i, j))} />
                                            )}
                                        </g>
                                    ))}
                                </g>
                            );
                        })}
                    </g>
                );
            })}
        </svg>
    );
}

function Legend() {
    return (
        <p className="text-sm">
            <span className="font-bold text-[#2563eb]">Blue (left)</span> = row player&apos;s payoff. <span className="font-bold text-[#ea580c]">Orange (right)</span> = column player&apos;s payoff.
        </p>
    );
}

export function NashLevelView({ level, onBack, onDone }: { level: NashLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const g = level.game;
    const [marks, setMarks] = useState<Marks>(() => emptyMarks(g));
    const [phase, setPhase] = useState<"marks" | "pick" | "done">("marks");
    const [picked, setPicked] = useState<[number, number][]>([]);
    const [wrong, setWrong] = useState(0);
    const [msg, setMsg] = useState("");
    const toggle = (side: "row" | "col", r: number, c: number) => {
        if (phase !== "marks") return;
        setMarks((m) => ({ ...m, [side]: m[side].map((row, i) => row.map((v, j) => (i === r && j === c ? !v : v))) }));
        setMsg("");
    };
    const checkM = () => {
        const res = checkMarks(g, marks);
        if (res.ok) {
            setPhase("pick");
            setMsg("Good. Now pick every cell where both numbers are underlined: those are the pure Nash equilibria.");
        } else {
            setWrong((w) => w + 1);
            setMsg(res.hint);
        }
    };
    const pick = (r: number, c: number) => {
        if (phase !== "pick") return;
        setPicked((p) => (p.some((x) => x[0] === r && x[1] === c) ? p.filter((x) => !(x[0] === r && x[1] === c)) : [...p, [r, c]]));
        setMsg("");
    };
    const checkN = (cells: [number, number][]) => {
        const res = checkNash(g, cells);
        if (res.ok) {
            setPhase("done");
            setMsg(cells.length ? "That is every pure equilibrium." : "Right: no cell has both numbers underlined, so there is no pure equilibrium.");
        } else {
            setWrong((w) => w + 1);
            setMsg(res.hint);
        }
    };
    const stars = phase === "done" ? starsForTries(wrong) : 0;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <Legend />
                <p className="text-sm font-semibold">{phase === "marks" ? "Step 1: tap a number to underline it when it is a best reply." : phase === "pick" ? "Step 2: tap the cells that are equilibria." : "Done."}</p>
                <PayoffMatrix game={g} marks={marks} picked={picked} mode={phase === "marks" ? "marks" : phase === "pick" ? "nash" : "view"} onMark={toggle} onCell={pick} />
                <div className="flex flex-wrap items-center gap-2">
                    {phase === "marks" && (
                        <button type="button" onClick={checkM} className="btn-chunky btn-chunky-primary">
                            ✅ Check my underlines
                        </button>
                    )}
                    {phase === "pick" && (
                        <>
                            <button type="button" onClick={() => checkN(picked)} className="btn-chunky btn-chunky-primary">
                                ✅ Check my equilibria
                            </button>
                            <button type="button" onClick={() => checkN([])} className="rounded-full border-2 border-border bg-card px-3 py-2 text-sm font-semibold hover:bg-accent">
                                There is none
                            </button>
                        </>
                    )}
                </div>
                {msg && (
                    <p className={`rounded-xl p-2 text-sm font-semibold ${phase === "done" || (phase === "pick" && !wrong) ? "bg-[#22c55e]/15" : "bg-[#f59e0b]/15"}`} aria-live="polite">
                        {msg}
                    </p>
                )}
            </section>
        </LevelFrame>
    );
}

export function DominanceLevelView({ level, onBack, onDone }: { level: DominanceLevel; onBack: () => void; onDone: (stars: number) => void }) {
    const g = level.game;
    const truth = iterateDominance(g);
    const [rows, setRows] = useState(() => g.rows.map((_, i) => i));
    const [cols, setCols] = useState(() => g.cols.map((_, i) => i));
    const [wrong, setWrong] = useState(0);
    const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const finished = rows.length === truth.rows.length && cols.length === truth.cols.length;
    const click = (who: 0 | 1, s: number) => {
        if (finished) return;
        const res = tryEliminate(g, who, s, rows, cols);
        setMsg({ ok: res.ok, text: res.message });
        if (res.ok) {
            if (who === 0) setRows((x) => x.filter((r) => r !== s));
            else setCols((x) => x.filter((c) => c !== s));
        } else setWrong((w) => w + 1);
    };
    const stars = finished ? starsForTries(wrong) : 0;
    return (
        <LevelFrame level={level} earned={stars} onBack={onBack} onNext={() => onDone(stars)}>
            <section className="card-pop flex flex-col gap-3 p-4">
                <Legend />
                <p className="text-sm font-semibold">Tap a row name or a column name to cross it out.</p>
                <PayoffMatrix game={g} mode="dominance" crossedRows={g.rows.map((_, i) => i).filter((i) => !rows.includes(i))} crossedCols={g.cols.map((_, i) => i).filter((i) => !cols.includes(i))} onLabel={click} />
                {msg && (
                    <p className={`rounded-xl p-2 text-sm font-semibold ${msg.ok ? "bg-[#22c55e]/15" : "bg-[#f59e0b]/15"}`} aria-live="polite">
                        {msg.ok ? "✂️ " : "🚫 "}
                        {msg.text}
                    </p>
                )}
                {finished && rows.length === 1 && cols.length === 1 && (
                    <p className="rounded-xl bg-[#6366f1]/10 p-2 text-sm font-semibold">
                        One cell is left: ({g.rows[rows[0]]}, {g.cols[cols[0]]}) paying ({g.a[rows[0]][cols[0]]}, {g.b[rows[0]][cols[0]]}). It is the Nash equilibrium.
                    </p>
                )}
                {finished && (rows.length > 1 || cols.length > 1) && <p className="rounded-xl bg-[#6366f1]/10 p-2 text-sm font-semibold">Nothing left is dominated.</p>}
            </section>
        </LevelFrame>
    );
}
