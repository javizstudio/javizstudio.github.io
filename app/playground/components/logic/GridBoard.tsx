"use client";

import { useState } from "react";
import { displayMarks, gridHint, isGridSolved, type GridPuzzle, type Marks } from "../../logic-lab/gridlogic";
import { sfx } from "../../logic-lab/sound";
import { BoardBar, HintNote, pill, type BoardProps } from "./shared";

const LEFT = 64;
const TOP = 72;
const CELL = 56;

export function GridScene({ puzzle, shown, manual, hintCell, onCell }: { puzzle: GridPuzzle; shown: Marks; manual: Marks; hintCell?: number | null; onCell?: (p: number, x: number) => void }) {
    const { n, theme } = puzzle;
    const size = LEFT + n * CELL;
    return (
        <svg viewBox={`0 0 ${size + 4} ${TOP + n * CELL + 4}`} className="w-full touch-manipulation select-none" role="grid" aria-label="Logic grid: people down the side, things across the top">
            {theme.things.slice(0, n).map((t, x) => (
                <g key={`t${x}`}>
                    <text x={LEFT + x * CELL + CELL / 2} y={36} textAnchor="middle" fontSize={26}>
                        {t.emoji}
                    </text>
                    <text x={LEFT + x * CELL + CELL / 2} y={58} textAnchor="middle" fontSize={12} fontWeight={700} fontFamily="sans-serif" fill="#334155">
                        {t.name}
                    </text>
                </g>
            ))}
            {theme.people.slice(0, n).map((name, p) => (
                <text key={`p${p}`} x={LEFT - 8} y={TOP + p * CELL + CELL / 2 + 5} textAnchor="end" fontSize={15} fontWeight={800} fontFamily="sans-serif" fill="#0f172a">
                    {name}
                </text>
            ))}
            {shown.map((m, i) => {
                const p = Math.floor(i / n);
                const x = i % n;
                const cx = LEFT + x * CELL;
                const cy = TOP + p * CELL;
                const auto = m === "no" && manual[i] !== "no";
                return (
                    <g key={i} onPointerDown={onCell ? () => onCell(p, x) : undefined} role="gridcell" aria-label={`${theme.people[p]} and the ${theme.things[x].name}: ${m === "yes" ? "yes" : m === "no" ? "no" : "not marked"}`} className={onCell ? "cursor-pointer" : ""}>
                        <rect x={cx} y={cy} width={CELL} height={CELL} fill={hintCell === i ? "#bbf7d0" : m === "yes" ? "#dcfce7" : "#ffffff"} stroke="#94a3b8" strokeWidth={1.2} />
                        {m === "no" && <path d={`M${cx + 16} ${cy + 16} L${cx + CELL - 16} ${cy + CELL - 16} M${cx + CELL - 16} ${cy + 16} L${cx + 16} ${cy + CELL - 16}`} stroke={auto ? "#cbd5e1" : "#ef4444"} strokeWidth={4} strokeLinecap="round" />}
                        {m === "yes" && <path d={`M${cx + 13} ${cy + 29} L${cx + 24} ${cy + 40} L${cx + 44} ${cy + 15}`} stroke="#16a34a" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
                    </g>
                );
            })}
            <rect x={LEFT} y={TOP} width={n * CELL} height={n * CELL} fill="none" stroke="#1e293b" strokeWidth={2.5} />
        </svg>
    );
}

export default function GridBoard({ puzzle, sound, onSolved }: BoardProps<GridPuzzle>) {
    const { n } = puzzle;
    const [manual, setManual] = useState<Marks>(() => new Array(n * n).fill(""));
    const [history, setHistory] = useState<Marks[]>([]);
    const [auto, setAuto] = useState(true);
    const [struck, setStruck] = useState<number[]>([]);
    const [hints, setHints] = useState(0);
    const [note, setNote] = useState("");
    const [hintCell, setHintCell] = useState<number | null>(null);
    const [done, setDone] = useState(false);

    const shown = displayMarks(n, manual, auto);

    function commit(next: Marks) {
        setHistory((h) => [...h, manual]);
        setManual(next);
        setHintCell(null);
        const nextShown = displayMarks(n, next, auto);
        if (isGridSolved(puzzle, nextShown)) {
            setDone(true);
            sfx.fanfare(sound);
            onSolved(hints);
            return;
        }
        const rowsDone = (m: Marks) => Array.from({ length: n }, (_, p) => m.slice(p * n, p * n + n).filter((v) => v === "yes").length).filter((c) => c === 1).length;
        if (rowsDone(nextShown) > rowsDone(shown)) sfx.chime(sound);
        else sfx.click(sound);
    }

    function tap(p: number, x: number) {
        if (done) return;
        const i = p * n + x;
        const cur = manual[i];
        const nextValue: Marks[number] = cur === "" ? "no" : cur === "no" ? "yes" : "";
        const next = manual.slice();
        next[i] = nextValue;
        setNote("");
        commit(next);
    }

    function undo() {
        const last = history[history.length - 1];
        if (!last || done) return;
        setManual(last);
        setHistory(history.slice(0, -1));
        setNote("");
        setHintCell(null);
        sfx.click(sound);
    }

    function hint() {
        if (done) return;
        const hh = gridHint(puzzle, shown);
        if (!hh) return;
        setHints((x) => x + 1);
        setNote(hh.reason);
        const next = manual.slice();
        next[hh.p * n + hh.x] = hh.value;
        commit(next);
        setHintCell(hh.p * n + hh.x);
    }

    return (
        <div className="flex w-full flex-col items-center gap-3">
            <div className="w-full max-w-[28rem]">
                <GridScene puzzle={puzzle} shown={shown} manual={manual} hintCell={hintCell} onCell={tap} />
            </div>
            <p className="text-center text-sm text-muted-foreground">
                Tap a square: <b className="text-[#ef4444]">✗</b> means no, <b className="text-[#16a34a]">✓</b> means yes. Tap again to change it.
            </p>
            <BoardBar onUndo={undo} canUndo={history.length > 0 && !done} onHint={hint} hintDisabled={done}>
                <button type="button" onClick={() => setAuto((a) => !a)} aria-pressed={auto} className={`${pill} ${auto ? "!border-[#16a34a] !bg-[#dcfce7]" : ""}`}>
                    ✨ Auto ✗ {auto ? "on" : "off"}
                </button>
            </BoardBar>
            <HintNote text={note} />
            <section className="w-full max-w-xl rounded-3xl border-2 border-[#1e293b] bg-card p-3" aria-label="Clues">
                <h3 className="mb-1 font-extrabold">🔎 Clues</h3>
                <ol className="flex flex-col gap-1">
                    {puzzle.texts.map((t, i) => (
                        <li key={i}>
                            <button type="button" onClick={() => setStruck((s) => (s.includes(i) ? s.filter((k) => k !== i) : [...s, i]))} aria-pressed={struck.includes(i)} className={`w-full rounded-xl px-2 py-1 text-left text-base hover:bg-accent ${struck.includes(i) ? "text-muted-foreground line-through" : "font-semibold"}`}>
                                {i + 1}. {t}
                            </button>
                        </li>
                    ))}
                </ol>
                <p className="mt-1 text-xs text-muted-foreground">Tap a clue to cross it out when you have used it.</p>
            </section>
        </div>
    );
}
