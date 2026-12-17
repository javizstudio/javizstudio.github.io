"use client";

import { useRef, useState } from "react";
import { extendPath, mazeHint, neighbours, type Maze, type Walk } from "../../logic-lab/maze";
import { sfx } from "../../logic-lab/sound";
import { BoardBar, HintNote, type BoardProps } from "./shared";

const CELL = 32;
const PAD = 6;

export function MazeScene({ maze, walk, hintCell, svgRef, handlers }: { maze: Maze; walk: Walk; hintCell?: number | null; svgRef?: React.Ref<SVGSVGElement>; handlers?: React.SVGProps<SVGSVGElement> }) {
    const { w, h } = maze;
    const cx = (i: number) => PAD + (i % w) * CELL + CELL / 2;
    const cy = (i: number) => PAD + Math.floor(i / w) * CELL + CELL / 2;
    const walls: string[] = [];
    for (let i = 0; i < w * h; i++) {
        const x = PAD + (i % w) * CELL;
        const y = PAD + Math.floor(i / w) * CELL;
        if (i < w) walls.push(`M${x} ${y}h${CELL}`);
        if (i % w === 0) walls.push(`M${x} ${y}v${CELL}`);
        if (i % w === w - 1 || !maze.right[i]) walls.push(`M${x + CELL} ${y}v${CELL}`);
        if (i >= w * (h - 1) || !maze.down[i]) walls.push(`M${x} ${y + CELL}h${CELL}`);
    }
    const end = walk.path[walk.path.length - 1];
    const door = maze.door;
    return (
        <svg ref={svgRef} viewBox={`0 0 ${w * CELL + PAD * 2} ${h * CELL + PAD * 2}`} className="w-full touch-none select-none" role="img" aria-label={`${w} by ${h} maze`} {...handlers}>
            <rect x={PAD} y={PAD} width={w * CELL} height={h * CELL} fill="#fefce8" />
            {hintCell !== null && hintCell !== undefined && <circle cx={cx(hintCell)} cy={cy(hintCell)} r={CELL * 0.42} fill="#bbf7d0" stroke="#16a34a" strokeWidth={2.5} />}
            {walk.path.length > 1 && <polyline points={walk.path.map((c) => `${cx(c)},${cy(c)}`).join(" ")} fill="none" stroke="#22c55e" strokeWidth={CELL * 0.4} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />}
            <path d={walls.join("")} stroke="#1e293b" strokeWidth={3} strokeLinecap="round" fill="none" />
            {/* start */}
            <circle cx={cx(maze.start)} cy={cy(maze.start)} r={CELL * 0.26} fill="#16a34a" stroke="#14532d" strokeWidth={2} />
            {/* exit flag */}
            <g transform={`translate(${cx(maze.exit) - 7} ${cy(maze.exit) - 11})`}>
                <line x1={2} y1={0} x2={2} y2={22} stroke="#1e293b" strokeWidth={2.5} strokeLinecap="round" />
                <polygon points="3,1 17,6 3,12" fill="#ef4444" stroke="#7f1d1d" strokeWidth={1.2} strokeLinejoin="round" />
            </g>
            {/* door */}
            {door && (() => {
                const a = door.a;
                const b = door.b;
                const mx = (cx(a) + cx(b)) / 2;
                const my = (cy(a) + cy(b)) / 2;
                const horizontal = Math.abs(a - b) === 1;
                const open = walk.held;
                return (
                    <g opacity={open ? 0.35 : 1}>
                        {horizontal ? (
                            <>
                                <rect x={mx - 3.5} y={my - CELL * 0.45} width={7} height={CELL * 0.9} rx={2} fill="#b45309" stroke="#78350f" strokeWidth={1.5} />
                                <circle cx={mx + 0.5} cy={my} r={1.8} fill="#fde68a" />
                            </>
                        ) : (
                            <>
                                <rect x={mx - CELL * 0.45} y={my - 3.5} width={CELL * 0.9} height={7} rx={2} fill="#b45309" stroke="#78350f" strokeWidth={1.5} />
                                <circle cx={mx} cy={my + 0.5} r={1.8} fill="#fde68a" />
                            </>
                        )}
                    </g>
                );
            })()}
            {/* key */}
            {maze.key !== undefined && !walk.held && (
                <g transform={`translate(${cx(maze.key)} ${cy(maze.key)})`}>
                    <circle cx={-5} cy={0} r={5} fill="#facc15" stroke="#854d0e" strokeWidth={1.8} />
                    <circle cx={-5} cy={0} r={1.8} fill="#fefce8" />
                    <path d="M0 0H10M7 0V5M10 0V4" stroke="#854d0e" strokeWidth={2.4} strokeLinecap="round" fill="none" />
                </g>
            )}
            {/* you */}
            <circle cx={cx(end)} cy={cy(end)} r={CELL * 0.3} fill="#2563eb" stroke="#1e3a8a" strokeWidth={2} />
            {walk.held && <circle cx={cx(end) + 9} cy={cy(end) - 9} r={4} fill="#facc15" stroke="#854d0e" strokeWidth={1.5} />}
        </svg>
    );
}

export default function MazeBoard({ puzzle, sound, onSolved }: BoardProps<Maze>) {
    const maze = puzzle;
    const [walk, setWalk] = useState<Walk>({ path: [maze.start], held: false });
    const [history, setHistory] = useState<Walk[]>([]);
    const [hints, setHints] = useState(0);
    const [note, setNote] = useState("");
    const [hintCell, setHintCell] = useState<number | null>(null);
    const [done, setDone] = useState(false);
    const svg = useRef<SVGSVGElement | null>(null);
    const dragging = useRef(false);

    function cellAt(e: React.PointerEvent): number | null {
        const box = svg.current?.getBoundingClientRect();
        if (!box) return null;
        const vw = maze.w * CELL + PAD * 2;
        const vh = maze.h * CELL + PAD * 2;
        const x = ((e.clientX - box.left) / box.width) * vw - PAD;
        const y = ((e.clientY - box.top) / box.height) * vh - PAD;
        const c = Math.floor(x / CELL);
        const r = Math.floor(y / CELL);
        return c >= 0 && c < maze.w && r >= 0 && r < maze.h ? r * maze.w + c : null;
    }

    function apply(next: Walk) {
        if (next.path.join() === walk.path.join() && next.held === walk.held) return;
        setWalk(next);
        setHintCell(null);
        if (next.held && !walk.held) sfx.chime(sound);
        else sfx.click(sound);
        if (next.path[next.path.length - 1] === maze.exit) {
            setDone(true);
            sfx.fanfare(sound);
            onSolved(hints);
        }
    }

    function down(e: React.PointerEvent) {
        if (done) return;
        const i = cellAt(e);
        if (i === null) return;
        const end = walk.path[walk.path.length - 1];
        if (!walk.path.includes(i) && !neighbours(maze, end).includes(i)) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        dragging.current = true;
        setHistory((hs) => [...hs, walk]);
        setNote("");
        apply(extendPath(maze, walk, i));
    }

    function move(e: React.PointerEvent) {
        if (!dragging.current || done) return;
        const i = cellAt(e);
        if (i === null) return;
        apply(extendPath(maze, walk, i));
    }

    function up() {
        dragging.current = false;
    }

    function undo() {
        const last = history[history.length - 1];
        if (!last || done) return;
        setWalk(last);
        setHistory(history.slice(0, -1));
        setNote("");
        setHintCell(null);
        sfx.click(sound);
    }

    function reset() {
        if (done) return;
        setHistory((hs) => [...hs, walk]);
        setWalk({ path: [maze.start], held: false });
        setHintCell(null);
        setNote("");
    }

    function hint() {
        if (done) return;
        const hh = mazeHint(maze, walk.path, walk.held);
        if (!hh) return;
        setHints((x) => x + 1);
        setHintCell(hh.next);
        setNote(hh.reason);
    }

    function onKey(e: React.KeyboardEvent) {
        if (done) return;
        const end = walk.path[walk.path.length - 1];
        const w = maze.w;
        const target = e.key === "ArrowLeft" ? end - 1 : e.key === "ArrowRight" ? end + 1 : e.key === "ArrowUp" ? end - w : e.key === "ArrowDown" ? end + w : -1;
        if (target < 0 || !neighbours(maze, end).includes(target)) return;
        e.preventDefault();
        setHistory((hs) => [...hs, walk]);
        apply(extendPath(maze, walk, target));
    }

    const needsKey = maze.door && !walk.held;
    return (
        <div className="flex flex-col items-center gap-3">
            <div tabIndex={0} onKeyDown={onKey} className="w-full max-w-[34rem] rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-[#93c5fd]" aria-label="Maze. Use the arrow keys to move.">
                <MazeScene maze={maze} walk={walk} hintCell={hintCell} svgRef={svg} handlers={{ onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up }} />
            </div>
            {maze.door && (
                <p className="text-sm font-semibold text-muted-foreground">
                    {needsKey ? "🔑 Find the key first. The brown door is locked." : "🔑 You have the key. The door is open now."}
                </p>
            )}
            <BoardBar onUndo={undo} canUndo={history.length > 0 && !done} onHint={hint} hintDisabled={done} onReset={walk.path.length > 1 ? reset : undefined} />
            <HintNote text={note} />
            {done && <p className="text-lg font-extrabold text-[#16a34a]">You found the way out!</p>}
        </div>
    );
}
