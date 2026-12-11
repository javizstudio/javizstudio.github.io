"use client";

import { useMemo, useRef, useState } from "react";
import { dataUrl, withSize } from "../../svg-art-studio/library";
import { addSegment, anchorBefore, closePath, findPathD, handlesOf, moveHandle, removeLast, replacePathD, segsToD, type AddKind, type Handle } from "../../svg-art-studio/pathedit";
import { parsePath } from "../../svg-art-studio/geometry";
import { sanitizeSvg } from "../../svg-art-studio/sanitize";

type Drag = { seg: number; key: Handle["key"] };

/** Point-and-drag editor for the first <path> in the code. Moving a point writes the new d="..." back into the markup. */
export default function PathEditor({ code, onChange }: { code: string; onChange: (code: string) => void }) {
    const d = findPathD(code);
    const parsed = useMemo(() => (d === null ? null : parsePath(d)), [d]);
    const clean = useMemo(() => sanitizeSvg(code), [code]);
    const vb = useMemo(() => {
        const n = clean.ok ? clean.root.attrs.viewBox?.split(/[\s,]+/).map(Number) : /viewBox\s*=\s*["']([^"']+)["']/.exec(code)?.[1].split(/[\s,]+/).map(Number);
        return n && n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? { x: n[0], y: n[1], w: n[2], h: n[3] } : { x: 0, y: 0, w: 16, h: 16 };
    }, [clean, code]);
    const svgRef = useRef<SVGSVGElement>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const [picked, setPicked] = useState<Drag | null>(null);
    const snap = vb.w <= 32 ? 0.5 : 1;
    const segs = parsed && !parsed.error ? parsed.segs : null;
    const r = vb.w / 40; // handle size in units

    if (d === null) return <p className="p-4 text-sm text-[#fca5a5]">There is no &lt;path d=&quot;…&quot;&gt; in your code. Add one in the code tab first, then come back to drag its points.</p>;
    if (!segs) return <p className="p-4 text-sm text-[#fde68a]">The path cannot be read yet: {parsed?.error}. Fix it in the code tab.</p>;

    const toUnits = (e: { clientX: number; clientY: number }) => {
        const b = svgRef.current!.getBoundingClientRect();
        const x = vb.x + ((e.clientX - b.left) / b.width) * vb.w;
        const y = vb.y + ((e.clientY - b.top) / b.height) * vb.h;
        return [Math.max(vb.x - vb.w * 0.25, Math.min(vb.x + vb.w * 1.25, Math.round(x / snap) * snap)), Math.max(vb.y - vb.h * 0.25, Math.min(vb.y + vb.h * 1.25, Math.round(y / snap) * snap))] as const;
    };
    const write = (next: typeof segs) => onChange(replacePathD(code, segsToD(next)));
    const handles = handlesOf(segs);
    const under = clean.ok ? dataUrl(withSize(clean.svg, 1)) : null;
    const nudge = (h: Drag, dx: number, dy: number) => {
        const cur = handles.find((k) => k.seg === h.seg && k.key === h.key);
        if (cur) write(moveHandle(segs, h, cur.x + dx * snap, cur.y + dy * snap));
    };
    const pad = vb.w * 0.25;

    return (
        <div className="flex flex-1 flex-col gap-2 p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#94a3b8]">Add:</span>
                {(["L", "Q", "C"] as AddKind[]).map((k) => (
                    <button key={k} type="button" onClick={() => write(addSegment(segs, k, vb.w, vb.h))} className="rounded-full border border-[#334155] px-3 py-1 hover:bg-[#1e293b]">
                        {k === "L" ? "＋ Line (L)" : k === "Q" ? "＋ Curve (Q)" : "＋ S-curve (C)"}
                    </button>
                ))}
                <button type="button" onClick={() => write(closePath(segs))} className="rounded-full border border-[#334155] px-3 py-1 hover:bg-[#1e293b]">
                    ⭕ Close (Z)
                </button>
                <button type="button" onClick={() => write(removeLast(segs))} className="rounded-full border border-[#334155] px-3 py-1 hover:bg-[#1e293b]">
                    ↶ Remove last
                </button>
            </div>
            <svg
                ref={svgRef}
                viewBox={`${vb.x - pad} ${vb.y - pad} ${vb.w + pad * 2} ${vb.h + pad * 2}`}
                className="w-full max-w-[34rem] touch-none select-none self-center rounded-xl bg-[#f1f5f9]"
                onPointerMove={(e) => {
                    if (!drag) return;
                    const [x, y] = toUnits(e);
                    write(moveHandle(segs, drag, x, y));
                }}
                onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)}
                role="group"
                aria-label="Path editor. Drag the dots. Select a dot and use the arrow keys to move it."
            >
                <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#ffffff" />
                {Array.from({ length: Math.floor(vb.w) + 1 }, (_, i) => (
                    <line key={`v${i}`} x1={vb.x + i} y1={vb.y} x2={vb.x + i} y2={vb.y + vb.h} stroke={i % 4 === 0 ? "#cbd5e1" : "#e2e8f0"} strokeWidth={r / 6} />
                ))}
                {Array.from({ length: Math.floor(vb.h) + 1 }, (_, i) => (
                    <line key={`h${i}`} x1={vb.x} y1={vb.y + i} x2={vb.x + vb.w} y2={vb.y + i} stroke={i % 4 === 0 ? "#cbd5e1" : "#e2e8f0"} strokeWidth={r / 6} />
                ))}
                {under && <image href={under} x={vb.x} y={vb.y} width={vb.w} height={vb.h} opacity={0.9} />}
                <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="none" stroke="#64748b" strokeWidth={r / 4} />
                {/* control lines */}
                {segs.map((s, i) => {
                    const a = anchorBefore(segs, i);
                    if (!a) return null;
                    if (s.t === "Q") return <polyline key={`q${i}`} points={`${a[0]},${a[1]} ${s.x1},${s.y1} ${s.x},${s.y}`} fill="none" stroke="#f97316" strokeWidth={r / 4} strokeDasharray={`${r / 2} ${r / 2}`} />;
                    if (s.t === "C")
                        return (
                            <g key={`c${i}`} stroke="#f97316" strokeWidth={r / 4} strokeDasharray={`${r / 2} ${r / 2}`} fill="none">
                                <line x1={a[0]} y1={a[1]} x2={s.x1} y2={s.y1} />
                                <line x1={s.x2} y1={s.y2} x2={s.x} y2={s.y} />
                            </g>
                        );
                    return null;
                })}
                {handles.map((h) => {
                    const control = h.key !== "p";
                    const active = drag?.seg === h.seg && drag.key === h.key;
                    const sel = picked?.seg === h.seg && picked.key === h.key;
                    return (
                        <g
                            key={`${h.seg}-${h.key}`}
                            tabIndex={0}
                            role="button"
                            aria-label={`${control ? "Control point" : "Point"} at ${h.x}, ${h.y}`}
                            style={{ cursor: "grab", outline: "none" }}
                            onPointerDown={(e) => {
                                svgRef.current?.setPointerCapture?.(e.pointerId);
                                setDrag({ seg: h.seg, key: h.key });
                                setPicked({ seg: h.seg, key: h.key });
                            }}
                            onFocus={() => setPicked({ seg: h.seg, key: h.key })}
                            onKeyDown={(e) => {
                                const k = e.key;
                                if (k === "ArrowLeft") nudge(h, -1, 0);
                                else if (k === "ArrowRight") nudge(h, 1, 0);
                                else if (k === "ArrowUp") nudge(h, 0, -1);
                                else if (k === "ArrowDown") nudge(h, 0, 1);
                                else return;
                                e.preventDefault();
                            }}
                        >
                            <circle cx={h.x} cy={h.y} r={r * 2.2} fill="transparent" />
                            {control ? (
                                <rect x={h.x - r} y={h.y - r} width={r * 2} height={r * 2} fill={active || sel ? "#fb923c" : "#f97316"} stroke="#7c2d12" strokeWidth={r / 4} />
                            ) : (
                                <circle cx={h.x} cy={h.y} r={r * 1.2} fill={active || sel ? "#60a5fa" : "#2563eb"} stroke="#1e3a8a" strokeWidth={r / 4} />
                            )}
                        </g>
                    );
                })}
            </svg>
            <p className="text-xs text-[#94a3b8]">
                Blue dots are points on the path. Orange squares are control points that bend curves. Drag them, or select one and press the arrow keys. Each move writes the d=&quot;…&quot; for you. Points snap to {snap === 1 ? "whole units" : "half units"}.
            </p>
            <code className="block overflow-x-auto rounded-lg bg-[#1e293b] p-2 text-xs text-[#93c5fd]">d=&quot;{segsToD(segs)}&quot;</code>
        </div>
    );
}
