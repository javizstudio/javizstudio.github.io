"use client";

import { useEffect, useRef, useState } from "react";
import { KINDS } from "../../system-design-lab/config";
import type { Report } from "../../system-design-lab/engine";
import { ALLOWED, edgeId, flag, num, regionOf, str, type Design, type Node } from "../../system-design-lab/graph";

export const BOARD_W = 1000;
export const BOARD_H = 560;
export const NW = 112;
export const NH = 76;

export const fmtRps = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : n >= 10 ? `${Math.round(n)}` : n > 0 ? n.toFixed(1) : "0");

/** One short line that says how the component is set up */
export function summary(n: Node): string {
    switch (n.kind) {
        case "client": return `${fmtRps(num(n, "rps"))} req/s`;
        case "app": return `${num(n, "instances")} instance${num(n, "instances") === 1 ? "" : "s"}`;
        case "lb": case "search": return `${num(n, "instances")} instance${num(n, "instances") === 1 ? "" : "s"}`;
        case "cache": return `${num(n, "sizeK")}k items × ${num(n, "instances")}`;
        case "cdn": return `${num(n, "sizeK")}k edge items`;
        case "db": return `size ${num(n, "tier")}`;
        case "replica": return `${str(n, "mode")} · size ${num(n, "tier")}`;
        case "shard": return `${num(n, "shards")} shards · ${str(n, "key")}`;
        case "kv": return `${num(n, "nodes")} nodes`;
        case "queue": return `${num(n, "workers")} workers${flag(n, "dlq") ? " · DLQ" : ""}`;
        case "limiter": return `max ${fmtRps(num(n, "limit"))}/s`;
        default: return "";
    }
}

const SHORT: Record<string, string> = { "Load balancer": "Balancer", "NoSQL key-value": "NoSQL KV", "Third-party API": "3rd-party API", "Queue + workers": "Queue", "Object storage": "Objects", "SQL database": "SQL DB", "Rate limiter": "Limiter", "Search index": "Search", "Read replica": "Replica" };
const cut = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
const STATUS = { ok: "#4ade80", warm: "#fbbf24", hot: "#f87171", down: "#64748b", idle: "#475569" } as const;

type Drag = { kind: "move"; id: string; dx: number; dy: number; moved: boolean } | { kind: "connect"; from: string; x: number; y: number };

export default function Board({
    design,
    selected,
    onSelect,
    onMove,
    onConnect,
    onDeleteEdge,
    onDeleteNode,
    report,
    running,
    svgRef,
}: {
    design: Design;
    selected: string | null;
    onSelect: (id: string | null) => void;
    onMove: (id: string, x: number, y: number) => void;
    onConnect: (from: string, to: string) => void;
    onDeleteEdge: (from: string, to: string) => void;
    onDeleteNode: (id: string) => void;
    report: Report | null;
    running: boolean;
    svgRef: React.RefObject<SVGSVGElement | null>;
}) {
    const [drag, setDrag] = useState<Drag | null>(null);
    const dragRef = useRef<Drag | null>(null);
    const designRef = useRef(design);
    useEffect(() => {
        designRef.current = design;
    }, [design]);

    const toSvg = (cx: number, cy: number) => {
        const r = svgRef.current!.getBoundingClientRect();
        return { x: ((cx - r.left) * BOARD_W) / r.width, y: ((cy - r.top) * BOARD_H) / r.height };
    };

    useEffect(() => {
        if (!drag) return;
        const move = (e: PointerEvent) => {
            const d = dragRef.current;
            if (!d || !svgRef.current) return;
            const p = toSvg(e.clientX, e.clientY);
            if (d.kind === "move") {
                const x = Math.max(0, Math.min(BOARD_W - NW, p.x - d.dx));
                const y = Math.max(0, Math.min(BOARD_H - NH, p.y - d.dy));
                dragRef.current = { ...d, moved: true };
                onMove(d.id, Math.round(x), Math.round(y));
            } else {
                dragRef.current = { ...d, x: p.x, y: p.y };
                setDrag(dragRef.current);
            }
        };
        const up = (e: PointerEvent) => {
            const d = dragRef.current;
            dragRef.current = null;
            setDrag(null);
            if (!d || !svgRef.current) return;
            if (d.kind === "move") {
                if (!d.moved) onSelect(d.id);
                return;
            }
            const p = toSvg(e.clientX, e.clientY);
            const hit = designRef.current.nodes.find((n) => n.id !== d.from && p.x >= n.x - 8 && p.x <= n.x + NW + 8 && p.y >= n.y - 8 && p.y <= n.y + NH + 8);
            if (hit) onConnect(d.from, hit.id);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
        return () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", up);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [drag === null]);

    const begin = (d: Drag) => {
        dragRef.current = d;
        setDrag(d);
    };

    const byId = (id: string) => design.nodes.find((n) => n.id === id)!;
    const edgePath = (a: Node, b: Node) => {
        const x1 = a.x + NW;
        const y1 = a.y + NH / 2;
        const x2 = b.x;
        const y2 = b.y + NH / 2;
        const dx = Math.max(40, Math.abs(x2 - x1) / 2);
        return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
    };

    return (
        <svg ref={svgRef} viewBox={`0 0 ${BOARD_W} ${BOARD_H}`} className="block w-full touch-none select-none rounded-2xl border-4 border-[#1e293b] bg-[#0b1220]" role="group" aria-label="Design board" onPointerDown={() => onSelect(null)}>
            <defs>
                <pattern id="sd-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                    <path d="M40 0H0V40" fill="none" stroke="#16213a" strokeWidth="1" />
                </pattern>
                <marker id="sd-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                    <path d="M0 0L10 5L0 10z" fill="#94a3b8" />
                </marker>
                <marker id="sd-arrow-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                    <path d="M0 0L10 5L0 10z" fill="#f87171" />
                </marker>
                <marker id="sd-arrow-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                    <path d="M0 0L10 5L0 10z" fill="#38bdf8" />
                </marker>
            </defs>
            <rect width={BOARD_W} height={BOARD_H} fill="url(#sd-grid)" />
            {design.nodes.some((n) => regionOf(n) === "B") && <rect x="0" y={BOARD_H / 2} width={BOARD_W} height={BOARD_H / 2} fill="#0f1b33" opacity="0.5" pointerEvents="none" />}

            {design.edges.map((e) => {
                const a = byId(e.from);
                const b = byId(e.to);
                if (!a || !b) return null;
                const d = edgePath(a, b);
                const id = edgeId(e);
                const rps = report?.edges[id] ?? 0;
                const target = report?.nodes[e.to];
                const hot = target?.status === "hot" || target?.status === "down";
                const on = rps > 0;
                const color = hot ? "#f87171" : on ? "#38bdf8" : "#64748b";
                const w = on ? Math.min(5, 1.6 + Math.log10(rps + 1) * 0.8) : 1.5;
                const mx = (a.x + NW + b.x) / 2;
                const my = (a.y + b.y) / 2 + NH / 2;
                const dots = running && on ? (rps < 100 ? 1 : rps < 2000 ? 2 : 3) : 0;
                return (
                    <g key={id}>
                        <path d={d} fill="none" stroke={color} strokeWidth={w} markerEnd={`url(#${hot ? "sd-arrow-hot" : on ? "sd-arrow-on" : "sd-arrow"})`} opacity={on ? 0.9 : 0.6} />
                        {Array.from({ length: dots }, (_, i) => (
                            <circle key={i} r={3.4} fill={hot ? "#fecaca" : "#e0f2fe"}>
                                <animateMotion dur="1.8s" begin={`${(i * 0.6).toFixed(1)}s`} repeatCount="indefinite" path={d} />
                            </circle>
                        ))}
                        {report && on && Math.abs(b.x - (a.x + NW)) >= 70 && (
                            <text x={mx} y={my - 6} textAnchor="middle" fontSize="12" fill="#cbd5e1" stroke="#0b1220" strokeWidth="3" paintOrder="stroke">
                                {fmtRps(rps)}/s
                            </text>
                        )}
                        <path d={d} fill="none" stroke="transparent" strokeWidth={22} className="cursor-pointer" onPointerDown={(ev) => ev.stopPropagation()} onClick={() => onDeleteEdge(e.from, e.to)}>
                            <title>Tap to remove this arrow</title>
                        </path>
                    </g>
                );
            })}

            {drag?.kind === "connect" && (() => {
                const a = byId(drag.from);
                return <path d={`M${a.x + NW},${a.y + NH / 2} L${drag.x},${drag.y}`} stroke="#fde68a" strokeWidth="2.5" strokeDasharray="6 5" fill="none" pointerEvents="none" />;
            })()}

            {design.nodes.map((n) => {
                const k = KINDS[n.kind];
                const m = report?.nodes[n.id];
                const status = n.down ? "down" : m?.status ?? "idle";
                const stroke = selected === n.id ? "#fde68a" : STATUS[status];
                const util = m ? Math.min(1, m.util) : 0;
                const region = regionOf(n);
                const canOut = ALLOWED[n.kind].length > 0;
                return (
                    <g
                        key={n.id}
                        transform={`translate(${n.x},${n.y})`}
                        opacity={n.down ? 0.55 : 1}
                        tabIndex={0}
                        role="button"
                        aria-label={`${k.label}, ${summary(n)}`}
                        aria-pressed={selected === n.id}
                        onPointerDown={(ev) => {
                            ev.stopPropagation();
                            const p = toSvg(ev.clientX, ev.clientY);
                            begin({ kind: "move", id: n.id, dx: p.x - n.x, dy: p.y - n.y, moved: false });
                        }}
                        onKeyDown={(ev) => {
                            const step = ev.shiftKey ? 40 : 10;
                            if (ev.key === "Enter" || ev.key === " ") {
                                ev.preventDefault();
                                onSelect(n.id);
                            } else if (ev.key === "Delete" || ev.key === "Backspace") {
                                ev.preventDefault();
                                onDeleteNode(n.id);
                            } else if (ev.key.startsWith("Arrow")) {
                                ev.preventDefault();
                                const dx = ev.key === "ArrowLeft" ? -step : ev.key === "ArrowRight" ? step : 0;
                                const dy = ev.key === "ArrowUp" ? -step : ev.key === "ArrowDown" ? step : 0;
                                onMove(n.id, Math.max(0, Math.min(BOARD_W - NW, n.x + dx)), Math.max(0, Math.min(BOARD_H - NH, n.y + dy)));
                            }
                        }}
                        className="cursor-grab outline-none focus-visible:[&>rect]:stroke-[#fde68a] active:cursor-grabbing"
                    >
                        <rect width={NW} height={NH} rx="12" fill="#111c33" stroke={stroke} strokeWidth={selected === n.id ? 3 : 2.5} strokeDasharray={n.down ? "5 4" : undefined} />
                        <rect width="6" height={NH - 20} x="0" y="10" rx="3" fill={k.color} />
                        <text x="18" y="30" fontSize="22">
                            {k.icon}
                        </text>
                        <text x="40" y="24" fontSize="12" fontWeight="700" fill="#f1f5f9">
                            {cut(SHORT[k.label] ?? k.label, 12)}
                        </text>
                        <text x="40" y="40" fontSize="10" fill="#94a3b8">
                            {cut(summary(n), 14)}
                        </text>
                        {n.kind !== "client" && (
                            <text x="12" y="58" fontSize="10" fontWeight="600" fill={n.down ? "#fca5a5" : status === "hot" ? "#fca5a5" : status === "warm" ? "#fde68a" : "#a7f3d0"}>
                                {n.down ? "DOWN" : m && m.rps > 0 ? cut(`${Math.round(m.util * 100)}% busy${m.note ? " · " + m.note : ""}`, 19) : "no traffic"}
                            </text>
                        )}
                        {n.kind !== "client" && <rect x="12" y={NH - 10} width={NW - 24} height="4" rx="2" fill="#1e293b" />}
                        {n.kind !== "client" && util > 0 && <rect x="12" y={NH - 10} width={(NW - 24) * util} height="4" rx="2" fill={STATUS[status]} />}
                        {region !== "G" && (
                            <g>
                                <circle cx={NW - 11} cy="11" r="8" fill={region === "A" ? "#1d4ed8" : "#7c3aed"} />
                                <text x={NW - 11} y="15" fontSize="10" fontWeight="700" fill="#fff" textAnchor="middle">
                                    {region}
                                </text>
                            </g>
                        )}
                        {n.kind !== "client" && <circle cx="0" cy={NH / 2} r="6" fill="#0b1220" stroke="#94a3b8" strokeWidth="2" />}
                        {canOut && (
                            <circle
                                cx={NW}
                                cy={NH / 2}
                                r="9"
                                fill={drag?.kind === "connect" && drag.from === n.id ? "#fde68a" : k.color}
                                stroke="#0b1220"
                                strokeWidth="2.5"
                                className="cursor-crosshair"
                                onPointerDown={(ev) => {
                                    ev.stopPropagation();
                                    const p = toSvg(ev.clientX, ev.clientY);
                                    begin({ kind: "connect", from: n.id, x: p.x, y: p.y });
                                }}
                            >
                                <title>Drag from here to another component to send requests to it</title>
                            </circle>
                        )}
                    </g>
                );
            })}
            {design.nodes.length === 0 && (
                <text x={BOARD_W / 2} y={BOARD_H / 2} textAnchor="middle" fill="#64748b" fontSize="18">
                    Add components from the palette above.
                </text>
            )}
        </svg>
    );
}
