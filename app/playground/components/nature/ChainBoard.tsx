"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { isBackwards, type Arrow, type Node } from "../../nature-lab/nature";
import type { BoardProps } from "./drag";

export const CHAIN_W = 600;
export const CHAIN_H = 360;
const R = 38;

const arrowId = (a: Arrow) => `${a[0]}>${a[1]}`;

/** Where an arrow starts and ends: on the edge of the two circles */
export function arrowLine(a: Node, b: Node) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    return { x1: a.x + ux * (R + 4), y1: a.y + uy * (R + 4), x2: b.x - ux * (R + 10), y2: b.y - uy * (R + 10) };
}

/** The picture only. The board below adds the pointer handling. */
export function ChainScene({ nodes, arrows, marks, win, sel, draft, onNodeKey, onArrow }: { nodes: Node[]; arrows: Arrow[]; marks: string[]; win: boolean; sel: string | null; draft: { from: string; x: number; y: number } | null; onNodeKey?: (e: KeyboardEvent, id: string) => void; onArrow?: (a: Arrow) => void }) {
    const get = (id: string) => nodes.find((n) => n.id === id)!;
    return (
        <>
            <defs>
                <marker id="nl-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                    <path d="M0 0 L10 5 L0 10 z" fill="#0f172a" />
                </marker>
                <marker id="nl-head-bad" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                    <path d="M0 0 L10 5 L0 10 z" fill="#ef4444" />
                </marker>
                <marker id="nl-head-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                    <path d="M0 0 L10 5 L0 10 z" fill="#15803d" />
                </marker>
            </defs>
            {arrows.map((a) => {
                const l = arrowLine(get(a[0]), get(a[1]));
                const bad = marks.includes(arrowId(a));
                return (
                    <g key={arrowId(a)}>
                        <line {...l} stroke={bad ? "#ef4444" : win ? "#15803d" : "#0f172a"} strokeWidth={5} strokeLinecap="round" markerEnd={`url(#${bad ? "nl-head-bad" : win ? "nl-head-ok" : "nl-head"})`} />
                        {!win && onArrow && <line {...l} stroke="transparent" strokeWidth={22} className="cursor-pointer" onClick={() => onArrow(a)} aria-label="Remove this arrow" />}
                        {win && (
                            <circle r={6} fill="#facc15" stroke="#a16207" strokeWidth={1.5}>
                                <animateMotion dur="2s" repeatCount="indefinite" path={`M${l.x1} ${l.y1} L${l.x2} ${l.y2}`} />
                            </circle>
                        )}
                    </g>
                );
            })}
            {draft && (
                <line x1={get(draft.from).x} y1={get(draft.from).y} x2={draft.x} y2={draft.y} stroke="#f97316" strokeWidth={4} strokeDasharray="8 6" strokeLinecap="round" />
            )}
            {nodes.map((n) => (
                <g key={n.id} role="button" tabIndex={0} aria-label={`${n.label}${sel === n.id ? ", selected" : ""}`} onKeyDown={onNodeKey ? (e) => onNodeKey(e, n.id) : undefined} data-node={n.id} className="cursor-grab outline-none focus-visible:[&>circle]:stroke-[#f97316]">
                    <circle cx={n.x} cy={n.y} r={R} fill={sel === n.id ? "#ffedd5" : "#ffffff"} stroke={sel === n.id ? "#f97316" : "#334155"} strokeWidth={4} />
                    <text x={n.x} y={n.y + 13} textAnchor="middle" fontSize={38} style={{ userSelect: "none" }}>
                        {n.art}
                    </text>
                    <text x={n.x} y={n.y + R + 20} textAnchor="middle" fontSize={15} fontWeight="bold" fill="#0f172a" style={{ userSelect: "none" }}>
                        {n.label}
                    </text>
                </g>
            ))}
        </>
    );
}

export default function ChainBoard({ level, state, setState, marks, win, sound }: BoardProps<"chain">) {
    const svg = useRef<SVGSVGElement>(null);
    const press = useRef<{ from: string; moved: boolean } | null>(null);
    const [draft, setDraft] = useState<{ from: string; x: number; y: number } | null>(null);
    const [sel, setSel] = useState<string | null>(null);

    const at = (e: PointerEvent) => {
        const r = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - r.left) * CHAIN_W) / r.width, y: ((e.clientY - r.top) * CHAIN_H) / r.height };
    };
    const nodeAt = (p: { x: number; y: number }) => level.nodes.find((n) => Math.hypot(n.x - p.x, n.y - p.y) <= R + 14)?.id ?? null;

    function add(from: string, to: string) {
        if (win || from === to || state.arrows.some((a) => a[0] === from && a[1] === to)) return;
        setState({ kind: "chain", arrows: [...state.arrows, [from, to]] });
        sound("pop");
    }
    function tapNode(id: string) {
        if (win) return;
        if (sel && sel !== id) {
            add(sel, id);
            setSel(null);
        } else setSel(sel === id ? null : id);
    }

    return (
        <div className="flex flex-col gap-2 rounded-3xl border-4 border-[#1e293b] bg-[#dcfce7] p-2 sm:p-3">
            <svg
                ref={svg}
                viewBox={`0 0 ${CHAIN_W} ${CHAIN_H}`}
                className="w-full touch-none select-none"
                role="img"
                aria-label="Food chain board. Drag from the food to the animal that eats it."
                onPointerDown={(e) => {
                    if (win) return;
                    const p = at(e);
                    const id = nodeAt(p);
                    if (id) {
                        svg.current!.setPointerCapture?.(e.pointerId);
                        press.current = { from: id, moved: false };
                    }
                }}
                onPointerMove={(e) => {
                    const s = press.current;
                    if (!s) return;
                    const p = at(e);
                    const from = level.nodes.find((n) => n.id === s.from)!;
                    if (Math.hypot(p.x - from.x, p.y - from.y) > 14) {
                        s.moved = true;
                        setDraft({ from: s.from, x: p.x, y: p.y });
                    }
                }}
                onPointerUp={(e) => {
                    const s = press.current;
                    press.current = null;
                    setDraft(null);
                    if (!s) return;
                    const to = nodeAt(at(e));
                    if (s.moved && to) {
                        add(s.from, to);
                        setSel(null);
                    } else if (!s.moved) tapNode(s.from);
                }}
                onPointerCancel={() => {
                    press.current = null;
                    setDraft(null);
                }}
            >
                <rect x="0" y="0" width={CHAIN_W} height={CHAIN_H} rx="18" fill="#bbf7d0" />
                <text x={CHAIN_W - 14} y={30} textAnchor="end" fontSize="13" fontWeight="bold" fill="#166534">
                    Arrow = where the energy goes
                </text>
                <ChainScene
                    nodes={level.nodes}
                    arrows={state.arrows}
                    marks={marks}
                    win={win}
                    sel={sel}
                    draft={draft}
                    onNodeKey={(e, id) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            tapNode(id);
                        }
                    }}
                    onArrow={(a) => {
                        setState({ kind: "chain", arrows: state.arrows.filter((x) => x[0] !== a[0] || x[1] !== a[1]) });
                        sound("pop");
                    }}
                />
            </svg>
            {!win && <p className="text-center text-xs font-semibold text-[#166534]">Drag from the food to its eater. Or tap the food, then tap the eater. Tap an arrow to remove it.</p>}
            {!win && marks.length > 0 && state.arrows.some((a) => marks.includes(arrowId(a)) && isBackwards(a)) && <p className="text-center text-sm font-bold text-[#b91c1c]">Red arrows point the wrong way. The arrow ends at the eater.</p>}
        </div>
    );
}
