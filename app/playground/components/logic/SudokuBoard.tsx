"use client";

import { useState } from "react";
import { sfx } from "../../logic-lab/sound";
import { completeUnits, hasClash, peersOf, sudokuHint, type SudokuPuzzle } from "../../logic-lab/sudoku";
import { ShapeGlyph, SUDOKU_SYMBOLS } from "./glyphs";
import { BoardBar, HintNote, pill, type BoardProps } from "./shared";

const SIZE = 360;

type Snap = { grid: number[]; notes: number[] };

export function SudokuScene({ puzzle, grid, notes, sel, pictures, hintCell, onCell }: { puzzle: SudokuPuzzle; grid: number[]; notes: number[]; sel: number | null; pictures: boolean; hintCell?: number | null; onCell?: (i: number) => void }) {
    const { spec } = puzzle;
    const n = spec.size;
    const cell = SIZE / n;
    const selValue = sel !== null ? grid[sel] : 0;
    const symbol = (v: number, cx: number, cy: number, r: number) => {
        const s = SUDOKU_SYMBOLS[v - 1];
        return <ShapeGlyph shape={s.shape} color={s.color} cx={cx} cy={cy} r={r} />;
    };
    return (
        <svg viewBox={`-3 -3 ${SIZE + 6} ${SIZE + 6}`} className="w-full touch-manipulation select-none" role="grid" aria-label={`${n} by ${n} sudoku`}>
            {grid.map((v, i) => {
                const r = Math.floor(i / n);
                const c = i % n;
                const given = puzzle.givens[i] !== 0;
                const clash = hasClash(spec, grid, i);
                let fill = given ? "#e2e8f0" : "#ffffff";
                if (selValue && v === selValue) fill = "#dbeafe";
                if (sel !== null && peersOf(spec)[sel].includes(i)) fill = given ? "#dbe4ef" : "#f0f9ff";
                if (clash) fill = "#fecaca";
                if (sel === i) fill = "#fde68a";
                if (hintCell === i) fill = "#bbf7d0";
                const x = c * cell;
                const y = r * cell;
                return (
                    <g key={i} onPointerDown={onCell ? () => onCell(i) : undefined} role="gridcell" aria-label={`row ${r + 1} column ${c + 1}${v ? `, ${pictures ? SUDOKU_SYMBOLS[v - 1].name : v}` : ", empty"}`} className={onCell ? "cursor-pointer" : ""}>
                        <rect x={x} y={y} width={cell} height={cell} fill={fill} stroke="#94a3b8" strokeWidth={1} />
                        {v > 0 &&
                            (pictures ? (
                                symbol(v, x + cell / 2, y + cell / 2, cell * 0.34)
                            ) : (
                                <text x={x + cell / 2} y={y + cell / 2 + cell * 0.14} textAnchor="middle" fontSize={cell * 0.48} fontWeight={given ? 800 : 600} fill={given ? "#0f172a" : clash ? "#b91c1c" : "#2563eb"} fontFamily="sans-serif">
                                    {v}
                                </text>
                            ))}
                        {v === 0 &&
                            notes[i] > 0 &&
                            Array.from({ length: n }, (_, k) => k + 1)
                                .filter((k) => notes[i] & (1 << (k - 1)))
                                .map((k) => {
                                    const per = spec.boxC;
                                    const nx = x + ((((k - 1) % per) + 0.5) * cell) / per;
                                    const ny = y + ((Math.floor((k - 1) / per) + 0.5) * cell) / Math.ceil(n / per);
                                    return pictures ? (
                                        <g key={k}>{symbol(k, nx, ny, cell * 0.12)}</g>
                                    ) : (
                                        <text key={k} x={nx} y={ny + cell * 0.07} textAnchor="middle" fontSize={cell * 0.2} fill="#64748b" fontFamily="sans-serif">
                                            {k}
                                        </text>
                                    );
                                })}
                    </g>
                );
            })}
            {Array.from({ length: n / spec.boxC + 1 }, (_, k) => (
                <line key={`v${k}`} x1={k * spec.boxC * cell} y1={0} x2={k * spec.boxC * cell} y2={SIZE} stroke="#1e293b" strokeWidth={3} strokeLinecap="round" />
            ))}
            {Array.from({ length: n / spec.boxR + 1 }, (_, k) => (
                <line key={`h${k}`} x1={0} y1={k * spec.boxR * cell} x2={SIZE} y2={k * spec.boxR * cell} stroke="#1e293b" strokeWidth={3} strokeLinecap="round" />
            ))}
        </svg>
    );
}

export default function SudokuBoard({ puzzle, sound, pictures = true, onSolved }: BoardProps<SudokuPuzzle>) {
    const n = puzzle.spec.size;
    const [grid, setGrid] = useState<number[]>(puzzle.givens);
    const [notes, setNotes] = useState<number[]>(() => new Array(n * n).fill(0));
    const [sel, setSel] = useState<number | null>(null);
    const [pencil, setPencil] = useState(false);
    const [history, setHistory] = useState<Snap[]>([]);
    const [hints, setHints] = useState(0);
    const [note, setNote] = useState("");
    const [hintCell, setHintCell] = useState<number | null>(null);
    const [done, setDone] = useState(false);

    const label = (v: number) => (pictures ? `the ${SUDOKU_SYMBOLS[v - 1].name}` : String(v));

    function commit(nextGrid: number[], nextNotes: number[]) {
        setHistory((h) => [...h, { grid, notes }]);
        setGrid(nextGrid);
        setNotes(nextNotes);
        if (nextGrid.every((v, i) => v === puzzle.solution[i])) {
            setDone(true);
            sfx.fanfare(sound);
            onSolved(hints);
        } else if (completeUnits(puzzle.spec, nextGrid) > completeUnits(puzzle.spec, grid)) sfx.chime(sound);
        else sfx.click(sound);
    }

    function put(value: number) {
        if (done || sel === null || puzzle.givens[sel]) return;
        setNote("");
        setHintCell(null);
        if (pencil && value > 0) {
            if (grid[sel]) return;
            const nextNotes = notes.slice();
            nextNotes[sel] ^= 1 << (value - 1);
            commit(grid, nextNotes);
            return;
        }
        const nextGrid = grid.slice();
        nextGrid[sel] = value;
        const nextNotes = notes.slice();
        nextNotes[sel] = 0;
        if (value) for (const p of peersOf(puzzle.spec)[sel]) nextNotes[p] &= ~(1 << (value - 1));
        const clash = value > 0 && peersOf(puzzle.spec)[sel].some((p) => nextGrid[p] === value);
        commit(nextGrid, nextNotes);
        if (clash) sfx.oops(sound);
    }

    function undo() {
        const last = history[history.length - 1];
        if (!last || done) return;
        setGrid(last.grid);
        setNotes(last.notes);
        setHistory(history.slice(0, -1));
        setNote("");
        setHintCell(null);
        sfx.click(sound);
    }

    function hint() {
        if (done) return;
        const h = sudokuHint(puzzle, grid, label);
        if (!h) return;
        setHints((x) => x + 1);
        setSel(h.index);
        setHintCell(h.index);
        setNote(h.reason);
        const nextGrid = grid.slice();
        nextGrid[h.index] = h.value;
        const nextNotes = notes.slice();
        nextNotes[h.index] = 0;
        commit(nextGrid, nextNotes);
    }

    function onKey(e: React.KeyboardEvent) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const s = sel ?? 0;
        const moves: Record<string, number> = { ArrowLeft: s % n > 0 ? s - 1 : s, ArrowRight: s % n < n - 1 ? s + 1 : s, ArrowUp: s >= n ? s - n : s, ArrowDown: s < n * (n - 1) ? s + n : s };
        if (e.key in moves) {
            e.preventDefault();
            setSel(sel === null ? 0 : moves[e.key]);
        } else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) {
            e.preventDefault();
            put(Number(e.key));
        } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
            e.preventDefault();
            put(0);
        } else if (e.key.toLowerCase() === "n") {
            setPencil((p) => !p);
        }
    }

    return (
        <div className="flex flex-col items-center gap-3">
            <div tabIndex={0} onKeyDown={onKey} className="w-full max-w-[26rem] rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-[#93c5fd]" aria-label="Sudoku board. Use the arrow keys and number keys.">
                <SudokuScene puzzle={puzzle} grid={grid} notes={notes} sel={sel} pictures={pictures} hintCell={hintCell} onCell={(i) => { setSel(i); sfx.click(sound); }} />
            </div>
            <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Choose a value">
                {Array.from({ length: n }, (_, k) => k + 1).map((v) => (
                    <button key={v} type="button" onClick={() => put(v)} disabled={done} aria-label={pictures ? SUDOKU_SYMBOLS[v - 1].name : String(v)} className="flex size-12 items-center justify-center rounded-2xl border-2 border-[#1e293b] bg-card text-xl font-extrabold hover:bg-accent disabled:opacity-40 sm:size-14">
                        {pictures ? (
                            <svg viewBox="-1.2 -1.2 2.4 2.4" className="size-8" aria-hidden="true">
                                <ShapeGlyph shape={SUDOKU_SYMBOLS[v - 1].shape} color={SUDOKU_SYMBOLS[v - 1].color} cx={0} cy={0} r={1} />
                            </svg>
                        ) : (
                            v
                        )}
                    </button>
                ))}
                <button type="button" onClick={() => put(0)} disabled={done} aria-label="Erase" className="flex size-12 items-center justify-center rounded-2xl border-2 border-[#1e293b] bg-card text-xl hover:bg-accent disabled:opacity-40 sm:size-14">
                    ⌫
                </button>
            </div>
            <BoardBar onUndo={undo} canUndo={history.length > 0 && !done} onHint={hint} hintDisabled={done}>
                <button type="button" onClick={() => setPencil((p) => !p)} aria-pressed={pencil} className={`${pill} ${pencil ? "!border-[#2563eb] !bg-[#dbeafe]" : ""}`}>
                    ✏️ Pencil {pencil ? "on" : "off"}
                </button>
            </BoardBar>
            <HintNote text={note} />
        </div>
    );
}
