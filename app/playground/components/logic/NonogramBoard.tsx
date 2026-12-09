"use client";

import { useRef, useState } from "react";
import { colDone, isNonogramSolved, nonogramHint, rowDone, type Nonogram } from "../../logic-lab/nonogram";
import { sfx } from "../../logic-lab/sound";
import { BoardBar, HintNote, pill, type BoardProps } from "./shared";

const CELL = 30;
const STEP = 15;

function geometry(p: Nonogram) {
    const left = Math.max(...p.rows.map((r) => r.length)) * STEP + 10;
    const top = Math.max(...p.cols.map((c) => c.length)) * STEP + 8;
    return { left, top, width: left + p.w * CELL + 3, height: top + p.h * CELL + 3 };
}

export function NonogramScene({ puzzle, marks, hintCell, solved, svgRef, handlers }: { puzzle: Nonogram; marks: number[]; hintCell?: number | null; solved?: boolean; svgRef?: React.Ref<SVGSVGElement>; handlers?: React.SVGProps<SVGSVGElement> }) {
    const g = geometry(puzzle);
    const { w, h } = puzzle;
    const colourOn = solved ? "#2563eb" : "#1e293b";
    return (
        <svg ref={svgRef} viewBox={`0 0 ${g.width} ${g.height}`} className="w-full touch-none select-none" role="img" aria-label={`${w} by ${h} picture puzzle`} {...handlers}>
            {puzzle.rows.map((clue, r) => (
                <text key={`r${r}`} x={g.left - 6} y={g.top + r * CELL + CELL / 2 + 5} textAnchor="end" fontSize={14} fontWeight={700} fontFamily="sans-serif" fill={rowDone(puzzle, marks, r) ? "#94a3b8" : "#0f172a"}>
                    {clue.join(" ")}
                </text>
            ))}
            {puzzle.cols.map((clue, c) =>
                clue.map((v, k) => (
                    <text key={`c${c}-${k}`} x={g.left + c * CELL + CELL / 2} y={g.top - 6 - (clue.length - 1 - k) * STEP} textAnchor="middle" fontSize={14} fontWeight={700} fontFamily="sans-serif" fill={colDone(puzzle, marks, c) ? "#94a3b8" : "#0f172a"}>
                        {v}
                    </text>
                )),
            )}
            {marks.map((m, i) => {
                const x = g.left + (i % w) * CELL;
                const y = g.top + Math.floor(i / w) * CELL;
                return (
                    <g key={i}>
                        <rect x={x} y={y} width={CELL} height={CELL} fill={m === 1 ? colourOn : hintCell === i ? "#bbf7d0" : "#ffffff"} stroke="#94a3b8" strokeWidth={1} />
                        {m === 2 && <path d={`M${x + 9} ${y + 9} L${x + CELL - 9} ${y + CELL - 9} M${x + CELL - 9} ${y + 9} L${x + 9} ${y + CELL - 9}`} stroke="#94a3b8" strokeWidth={2.5} strokeLinecap="round" />}
                        {hintCell === i && <rect x={x + 1.5} y={y + 1.5} width={CELL - 3} height={CELL - 3} fill="none" stroke="#16a34a" strokeWidth={3} />}
                    </g>
                );
            })}
            {Array.from({ length: Math.floor(w / 5) + 1 }, (_, k) => (
                <line key={`v${k}`} x1={g.left + Math.min(k * 5, w) * CELL} y1={g.top} x2={g.left + Math.min(k * 5, w) * CELL} y2={g.top + h * CELL} stroke="#1e293b" strokeWidth={2} />
            ))}
            {Array.from({ length: Math.floor(h / 5) + 1 }, (_, k) => (
                <line key={`h${k}`} x1={g.left} y1={g.top + Math.min(k * 5, h) * CELL} x2={g.left + w * CELL} y2={g.top + Math.min(k * 5, h) * CELL} stroke="#1e293b" strokeWidth={2} />
            ))}
            <rect x={g.left} y={g.top} width={w * CELL} height={h * CELL} fill="none" stroke="#1e293b" strokeWidth={2.5} />
        </svg>
    );
}

export default function NonogramBoard({ puzzle, sound, onSolved }: BoardProps<Nonogram>) {
    const { w, h } = puzzle;
    const [marks, setMarks] = useState<number[]>(() => new Array(w * h).fill(0));
    const [history, setHistory] = useState<number[][]>([]);
    const [tool, setTool] = useState<1 | 2>(1);
    const [hints, setHints] = useState(0);
    const [note, setNote] = useState("");
    const [hintCell, setHintCell] = useState<number | null>(null);
    const [done, setDone] = useState(false);
    const svg = useRef<SVGSVGElement | null>(null);
    const drag = useRef<{ value: number; last: number } | null>(null);

    function cellAt(e: React.PointerEvent): number | null {
        const box = svg.current?.getBoundingClientRect();
        if (!box) return null;
        const g = geometry(puzzle);
        const x = ((e.clientX - box.left) / box.width) * g.width - g.left;
        const y = ((e.clientY - box.top) / box.height) * g.height - g.top;
        const c = Math.floor(x / CELL);
        const r = Math.floor(y / CELL);
        return c >= 0 && c < w && r >= 0 && r < h ? r * w + c : null;
    }

    function finish(next: number[], before: number[]) {
        if (isNonogramSolved(puzzle, next)) {
            setDone(true);
            sfx.fanfare(sound);
            onSolved(hints);
            return;
        }
        let lines = 0;
        for (let r = 0; r < h; r++) if (rowDone(puzzle, next, r) && !rowDone(puzzle, before, r)) lines++;
        for (let c = 0; c < w; c++) if (colDone(puzzle, next, c) && !colDone(puzzle, before, c)) lines++;
        if (lines > 0) sfx.chime(sound);
    }

    function down(e: React.PointerEvent) {
        if (done) return;
        const i = cellAt(e);
        if (i === null) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const value = marks[i] === tool ? 0 : tool;
        drag.current = { value, last: i };
        setHistory((hs) => [...hs, marks]);
        const next = marks.slice();
        next[i] = value;
        setMarks(next);
        setNote("");
        setHintCell(null);
        sfx.click(sound);
        finish(next, marks);
    }

    function move(e: React.PointerEvent) {
        const d = drag.current;
        if (!d || done) return;
        const i = cellAt(e);
        if (i === null || i === d.last) return;
        d.last = i;
        if (marks[i] === d.value) return;
        const next = marks.slice();
        next[i] = d.value;
        setMarks(next);
        finish(next, marks);
    }

    function up() {
        drag.current = null;
    }

    function undo() {
        const last = history[history.length - 1];
        if (!last || done) return;
        setMarks(last);
        setHistory(history.slice(0, -1));
        setNote("");
        setHintCell(null);
        sfx.click(sound);
    }

    function hint() {
        if (done) return;
        const hh = nonogramHint(puzzle, marks);
        if (!hh) return;
        setHints((x) => x + 1);
        setHintCell(hh.index);
        setNote(hh.reason);
        setHistory((hs) => [...hs, marks]);
        const next = marks.slice();
        next[hh.index] = hh.value === 1 ? 1 : 2;
        setMarks(next);
        finish(next, marks);
    }

    return (
        <div className="flex flex-col items-center gap-3">
            <div className="w-full max-w-[26rem]">
                <NonogramScene puzzle={puzzle} marks={marks} hintCell={hintCell} solved={done} svgRef={svg} handlers={{ onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up }} />
            </div>
            <div className="flex gap-2" role="group" aria-label="Pen">
                <button type="button" onClick={() => setTool(1)} aria-pressed={tool === 1} className={`${pill} ${tool === 1 ? "!border-[#1e293b] !bg-[#1e293b] !text-white" : ""}`}>
                    ■ Fill
                </button>
                <button type="button" onClick={() => setTool(2)} aria-pressed={tool === 2} className={`${pill} ${tool === 2 ? "!border-[#1e293b] !bg-[#e2e8f0]" : ""}`}>
                    ✕ Empty
                </button>
            </div>
            <BoardBar onUndo={undo} canUndo={history.length > 0 && !done} onHint={hint} hintDisabled={done} />
            <HintNote text={note} />
            {done && <p className="text-lg font-extrabold text-[#2563eb]">{puzzle.name === "mystery picture" ? "You uncovered the picture!" : `It is a ${puzzle.name.toLowerCase()}!`}</p>}
        </div>
    );
}
