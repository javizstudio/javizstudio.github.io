"use client";

import { useRef, useState } from "react";
import { edgesOf, project, solidById, type PolySolid } from "../../shape-builder/solids";

const FACE_COLORS = ["#fca5a5", "#fdba74", "#fde047", "#86efac", "#7dd3fc", "#c4b5fd", "#f9a8d4", "#a5b4fc"];
type Mode = "none" | "faces" | "edges" | "vertices";

function Curved({ id }: { id: string }) {
    const stroke = "#1e3a8a";
    return (
        <g stroke={stroke} strokeWidth={3} strokeLinejoin="round">
            {id === "cylinder" && (
                <>
                    <path d="M70 55 V125 A50 16 0 0 0 170 125 V55" fill="#bfdbfe" />
                    <ellipse cx={120} cy={55} rx={50} ry={16} fill="#93c5fd" />
                </>
            )}
            {id === "cone" && (
                <>
                    <path d="M120 22 L70 125 A50 16 0 0 0 170 125 Z" fill="#bfdbfe" />
                    <path d="M70 125 A50 16 0 0 1 170 125" fill="none" strokeDasharray="5 4" />
                </>
            )}
            {id === "sphere" && (
                <>
                    <circle cx={120} cy={90} r={62} fill="#bfdbfe" />
                    <ellipse cx={120} cy={90} rx={62} ry={18} fill="none" strokeDasharray="5 4" />
                </>
            )}
        </g>
    );
}

/** A solid you can turn with your finger. Buttons light up the faces, edges or vertices. */
export default function SolidView({ id, compact = false }: { id: string; compact?: boolean }) {
    const solid = solidById(id);
    const [yaw, setYaw] = useState(0.7);
    const [pitch, setPitch] = useState(0.45);
    const [mode, setMode] = useState<Mode>("none");
    const drag = useRef<{ x: number; y: number } | null>(null);
    const S = 62;
    const cx = 120;
    const cy = 90;

    let body;
    if (solid.type === "poly") {
        const s: PolySolid = solid;
        const pv = s.verts.map((v) => project(v, yaw, pitch));
        const sx = (i: number) => cx + pv[i].x * S;
        const sy = (i: number) => cy + pv[i].y * S;
        const order = s.faces.map((f, i) => ({ f, i, z: f.reduce((a, v) => a + pv[v].z, 0) / f.length })).sort((a, b) => b.z - a.z);
        const edges = edgesOf(s);
        body = (
            <g strokeLinejoin="round">
                {order.map(({ f, i }) => (
                    <g key={i}>
                        <polygon points={f.map((v) => `${sx(v)},${sy(v)}`).join(" ")} fill={mode === "faces" ? FACE_COLORS[i % FACE_COLORS.length] : "#bfdbfe"} fillOpacity={mode === "faces" ? 0.8 : 0.55} stroke="none" />
                    </g>
                ))}
                {edges.map(([a, b], i) => (
                    <line key={i} x1={sx(a)} y1={sy(a)} x2={sx(b)} y2={sy(b)} stroke={mode === "edges" ? "#dc2626" : "#1e3a8a"} strokeWidth={mode === "edges" ? 3.5 : 2.5} />
                ))}
                {mode === "faces" &&
                    s.faces.map((f, i) => (
                        <text key={i} x={f.reduce((a, v) => a + sx(v), 0) / f.length} y={f.reduce((a, v) => a + sy(v), 0) / f.length + 4} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                            {i + 1}
                        </text>
                    ))}
                {mode === "edges" &&
                    edges.map(([a, b], i) => (
                        <text key={i} x={(sx(a) + sx(b)) / 2} y={(sy(a) + sy(b)) / 2 - 3} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#7f1d1d" stroke="#fff" strokeWidth={2.5} paintOrder="stroke">
                            {i + 1}
                        </text>
                    ))}
                {mode === "vertices" &&
                    s.verts.map((_, i) => (
                        <g key={i}>
                            <circle cx={sx(i)} cy={sy(i)} r={5} fill="#16a34a" stroke="#fff" strokeWidth={1.5} />
                            <text x={sx(i) + 7} y={sy(i) - 6} fontSize="11" fontWeight="bold" fill="#14532d" stroke="#fff" strokeWidth={2.5} paintOrder="stroke">
                                {i + 1}
                            </text>
                        </g>
                    ))}
            </g>
        );
    } else {
        body = <Curved id={solid.id} />;
    }

    return (
        <div className="flex flex-col items-center gap-2">
            <svg
                viewBox="0 0 240 180"
                className="w-full max-w-[17rem] touch-none select-none rounded-2xl border-2 border-[#cbd5e1] bg-white"
                role="img"
                aria-label={`A ${solid.name}. Drag to turn it.`}
                onPointerDown={(e) => {
                    if (solid.type !== "poly") return;
                    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                    drag.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerMove={(e) => {
                    const d = drag.current;
                    if (!d) return;
                    setYaw((v) => v + (e.clientX - d.x) * 0.012);
                    setPitch((v) => Math.max(-1.3, Math.min(1.3, v + (e.clientY - d.y) * 0.012)));
                    drag.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
            >
                {body}
            </svg>
            <p className="text-sm font-bold">{solid.name}</p>
            {!compact && (
                <div className="flex flex-wrap justify-center gap-1.5">
                    {(["faces", "edges", "vertices"] as const).map((m) => (
                        <button key={m} type="button" onClick={() => setMode(mode === m ? "none" : m)} className={`rounded-full border-2 px-3 py-1 text-xs font-bold ${mode === m ? "border-[#1d4ed8] bg-[#dbeafe]" : "border-border bg-card"}`}>
                            {m === "faces" ? "🟦 Faces" : m === "edges" ? "➖ Edges" : "🔴 Vertices"}
                        </button>
                    ))}
                </div>
            )}
            {!compact && <p className="text-center text-xs text-muted-foreground">{solid.type === "poly" ? "Drag the picture to turn it. " : ""}{solid.note}</p>}
        </div>
    );
}
