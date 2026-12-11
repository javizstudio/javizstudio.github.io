"use client";

import { useRef, useState } from "react";
import { flatten, matchStroke, strokesFor, type Pt } from "../../kana-dojo/strokes";

const COLOURS = ["#e03131", "#1971c2", "#2f9e44", "#f08c00", "#9c36b5", "#0c8599", "#d6336c"];
const INK = "#1e293b";

/** Where a stroke begins, for the little number badge */
const startOf = (d: string): Pt => flatten(d)[0];

/** A kana drawn stroke by stroke. "watch" plays the stroke order. "draw" lets you trace it with a finger or mouse. */
export default function TraceBoard({ kana, mode, onDone }: { kana: string; mode: "watch" | "draw"; onDone?: (misses: number) => void }) {
    const guide = strokesFor(kana);
    const [done, setDone] = useState(0);
    const [misses, setMisses] = useState(0);
    const [live, setLive] = useState<Pt[]>([]);
    const [message, setMessage] = useState("");
    const [hint, setHint] = useState(false);
    const [replay, setReplay] = useState(0);
    const svgRef = useRef<SVGSVGElement>(null);
    const pts = useRef<Pt[]>([]);
    const drawing = useRef(false);

    const toBoard = (e: React.PointerEvent): Pt => {
        const r = svgRef.current!.getBoundingClientRect();
        return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
    };
    const finished = done >= guide.length;
    function down(e: React.PointerEvent) {
        if (mode !== "draw" || finished) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        pts.current = [toBoard(e)];
        setLive(pts.current);
        setMessage("");
    }
    function move(e: React.PointerEvent) {
        if (!drawing.current) return;
        pts.current = [...pts.current, toBoard(e)];
        setLive(pts.current);
    }
    function up() {
        if (!drawing.current) return;
        drawing.current = false;
        const drawn = pts.current;
        setLive([]);
        if (drawn.length < 2) return;
        if (matchStroke(drawn, guide[done])) {
            setDone(done + 1);
            setHint(false);
            setMessage(done + 1 === guide.length ? "Well done!" : "Good. Next stroke.");
            if (done + 1 === guide.length) onDone?.(misses);
        } else {
            setMisses(misses + 1);
            setHint(true);
            setMessage(`Not quite. Follow the dotted stroke ${done + 1}. Start at the number.`);
        }
    }
    function reset() {
        setDone(0);
        setMisses(0);
        setHint(false);
        setMessage("");
        setReplay((n) => n + 1);
    }
    const linePath = live.length ? "M" + live.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L") : "";

    return (
        <div className="w-full max-w-xs mx-auto">
            <style>{"@keyframes kana-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}} @keyframes kana-pop{from{opacity:0}to{opacity:1}}"}</style>
            <svg
                ref={svgRef}
                viewBox="0 0 100 100"
                role="img"
                aria-label={`Stroke order of ${kana}, ${guide.length} strokes`}
                className={`w-full aspect-square rounded-2xl border-2 border-border bg-[#fffdf7] ${mode === "draw" && !finished ? "cursor-crosshair" : ""}`}
                style={{ touchAction: "none" }}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
            >
                <line x1="50" y1="2" x2="50" y2="98" stroke="#e2d9c5" strokeWidth="0.6" strokeDasharray="2 2" />
                <line x1="2" y1="50" x2="98" y2="50" stroke="#e2d9c5" strokeWidth="0.6" strokeDasharray="2 2" />
                {mode === "watch" ? (
                    <g key={replay}>
                        {guide.map((d, i) => (
                            <g key={i}>
                                <path d={d} fill="none" stroke="#e5e7eb" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
                                <path
                                    d={d}
                                    pathLength={1}
                                    fill="none"
                                    stroke={COLOURS[i % COLOURS.length]}
                                    strokeWidth="5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeDasharray="1"
                                    style={{ strokeDashoffset: 1, animation: `kana-draw 0.8s ease-in-out ${i * 0.95}s forwards` }}
                                />
                                <g style={{ opacity: 0, animation: `kana-pop 0.2s ${i * 0.95}s forwards` }}>
                                    <circle cx={startOf(d).x} cy={startOf(d).y} r="4.5" fill="#fff" stroke={COLOURS[i % COLOURS.length]} strokeWidth="1" />
                                    <text x={startOf(d).x} y={startOf(d).y + 2.3} textAnchor="middle" fontSize="6.5" fontWeight="700" fill={COLOURS[i % COLOURS.length]}>
                                        {i + 1}
                                    </text>
                                </g>
                            </g>
                        ))}
                    </g>
                ) : (
                    <g>
                        {guide.map((d, i) => (
                            <path key={i} d={d} fill="none" stroke={i < done ? COLOURS[i % COLOURS.length] : "#e5e7eb"} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
                        ))}
                        {!finished && hint && (
                            <path d={guide[done]} fill="none" stroke={COLOURS[done % COLOURS.length]} strokeWidth="2" strokeDasharray="1.5 3" strokeLinecap="round" />
                        )}
                        {!finished && (
                            <g>
                                <circle cx={startOf(guide[done]).x} cy={startOf(guide[done]).y} r="4.5" fill="#fff" stroke={COLOURS[done % COLOURS.length]} strokeWidth="1" />
                                <text x={startOf(guide[done]).x} y={startOf(guide[done]).y + 2.3} textAnchor="middle" fontSize="6.5" fontWeight="700" fill={COLOURS[done % COLOURS.length]}>
                                    {done + 1}
                                </text>
                            </g>
                        )}
                        {linePath && <path d={linePath} fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />}
                    </g>
                )}
            </svg>
            <div className="mt-2 flex items-center gap-2 min-h-9">
                <p className="text-sm flex-1" aria-live="polite">
                    {mode === "watch" ? `${guide.length} stroke${guide.length === 1 ? "" : "s"}. Watch the order of the numbers.` : message || `Draw stroke ${Math.min(done + 1, guide.length)} of ${guide.length}.`}
                </p>
                {mode === "watch" ? (
                    <button type="button" onClick={() => setReplay((n) => n + 1)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ▶ Replay
                    </button>
                ) : (
                    <>
                        {!finished && (
                            <button type="button" onClick={() => setHint(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                💡 Hint
                            </button>
                        )}
                        <button type="button" onClick={reset} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            ↺ Clear
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
