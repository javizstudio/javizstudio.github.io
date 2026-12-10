"use client";

import type { Snap, StackBox } from "../../rust-ownership/diagram";

const SX = 96;
const SW = 210;
const HX = 410;
const HW = 190;
const TOP = 34;
const GAP = 14;

const boxH = (b: StackBox) => 46 + b.fields.length * 18;

/** Stack on the left, heap on the right. Solid white arrows show who owns what. Blue and orange arrows are borrows. */
export function MemoryView({ snap }: { snap: Snap }) {
    // stack positions
    const pos = new Map<string, { y: number; h: number }>();
    let y = TOP;
    for (const b of snap.stack) {
        const h = boxH(b);
        pos.set(b.id, { y, h });
        y += h + GAP;
    }
    const stackBottom = y;
    // heap positions: next to their first owner, pushed down when they would overlap
    const heapPos = new Map<string, number>();
    let lastEnd = TOP;
    const heapH = (h: Snap["heap"][number]) => (h.kind === "Rc" ? 74 : 56);
    const owned = snap.heap
        .map((h) => {
            const owner = snap.stack.find((s) => s.heap === h.id || s.fields.some((f) => f.heap === h.id));
            return { h, want: owner ? pos.get(owner.id)!.y : TOP };
        })
        .sort((a, b) => a.want - b.want);
    for (const { h, want } of owned) {
        const yy = Math.max(want, lastEnd);
        heapPos.set(h.id, yy);
        lastEnd = yy + heapH(h) + GAP;
    }
    const H = Math.max(stackBottom, lastEnd, 90) + 8;
    const W = HX + HW + 16;
    const arrowFor = (b: StackBox, field?: string) => {
        const p = pos.get(b.id)!;
        const id = field ? b.fields.find((f) => f.name === field)?.heap : b.heap;
        if (!id) return null;
        const hy = heapPos.get(id);
        const fi = field ? b.fields.findIndex((f) => f.name === field) : -1;
        const y1 = field ? p.y + 46 + fi * 18 + 8 : p.y + p.h / 2 + 4;
        if (hy === undefined) return null;
        return { id, x1: SX + SW, y1, x2: HX, y2: hy + 20 };
    };
    const arrows: { key: string; x1: number; y1: number; x2: number; y2: number; ghost: boolean }[] = [];
    for (const b of snap.stack) {
        if (b.isRef && !b.heap) continue;
        const a = arrowFor(b);
        if (a) arrows.push({ key: `${b.id}`, x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2, ghost: b.moved });
        for (const f of b.fields) {
            const fa = arrowFor(b, f.name);
            if (fa) arrows.push({ key: `${b.id}.${f.name}`, x1: fa.x1, y1: fa.y1, x2: fa.x2, y2: fa.y2, ghost: f.moved });
        }
    }
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Stack and heap after the chosen line">
            <defs>
                {(["own", "shared", "mut"] as const).map((k) => (
                    <marker key={k} id={`rs-arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                        <path d="M0 0 L10 5 L0 10 z" fill={k === "own" ? "#e2e8f0" : k === "shared" ? "#38bdf8" : "#fb923c"} />
                    </marker>
                ))}
            </defs>
            <rect x={0} y={0} width={W} height={H} rx={12} fill="#0f172a" />
            <text x={SX} y={22} fontSize={12} fontWeight="bold" fontFamily="sans-serif" fill="#94a3b8">
                STACK
            </text>
            <text x={HX} y={22} fontSize={12} fontWeight="bold" fontFamily="sans-serif" fill="#94a3b8">
                HEAP
            </text>
            {snap.stack.length === 0 && (
                <text x={SX} y={60} fontSize={13} fontFamily="sans-serif" fill="#64748b">
                    No variables yet on this line.
                </text>
            )}
            {arrows.map((a) => (
                <path key={a.key} d={`M${a.x1} ${a.y1} C${a.x1 + 60} ${a.y1} ${a.x2 - 60} ${a.y2} ${a.x2} ${a.y2}`} fill="none" stroke="#e2e8f0" strokeWidth={2} strokeDasharray={a.ghost ? "5 5" : undefined} opacity={a.ghost ? 0.3 : 0.95} markerEnd="url(#rs-arrow-own)" />
            ))}
            {snap.heap.map((h) => {
                const yy = heapPos.get(h.id)!;
                const hh = heapH(h);
                return (
                    <g key={h.id}>
                        <rect x={HX} y={yy} width={HW} height={hh} rx={8} fill="#0f3d36" stroke="#34d399" strokeWidth={2} />
                        <text x={HX + 10} y={yy + 20} fontSize={13} fontWeight="bold" fontFamily="sans-serif" fill="#6ee7b7">
                            {h.kind}
                            {h.kind === "Rc" ? ` (count ${h.owners.length})` : ""}
                        </text>
                        <text x={HX + 10} y={yy + 40} fontSize={13} fontFamily="monospace" fill="#d1fae5">
                            {h.label ? (h.label.length > 22 ? h.label.slice(0, 21) + "…" : h.label) : "…"}
                        </text>
                        {h.kind === "Rc" && (
                            <text x={HX + 10} y={yy + 62} fontSize={11} fontFamily="sans-serif" fill="#a7f3d0">
                                {h.owners.join(", ")}
                            </text>
                        )}
                    </g>
                );
            })}
            {snap.stack.map((b) => {
                const p = pos.get(b.id)!;
                const dim = b.moved || b.uninit;
                return (
                    <g key={b.id} opacity={dim ? 0.6 : 1}>
                        <rect x={SX} y={p.y} width={SW} height={p.h} rx={8} fill="#1e293b" stroke={dim ? "#f59e0b" : "#64748b"} strokeWidth={2} strokeDasharray={dim ? "5 4" : undefined} />
                        <text x={SX + 10} y={p.y + 20} fontSize={14} fontWeight="bold" fontFamily="monospace" fill="#f8fafc" textDecoration={b.moved ? "line-through" : undefined}>
                            {b.mut ? "mut " : ""}
                            {b.name}
                        </text>
                        <text x={SX + SW - 10} y={p.y + 20} textAnchor="end" fontSize={11} fontFamily="monospace" fill="#93c5fd">
                            {b.ty.length > 18 ? b.ty.slice(0, 17) + "…" : b.ty}
                        </text>
                        <text x={SX + 10} y={p.y + 40} fontSize={12} fontFamily="monospace" fill={dim ? "#fbbf24" : "#fde68a"}>
                            {b.moved ? "moved out" : b.uninit ? "not set yet" : b.val !== undefined ? b.val : b.heap ? "pointer" : b.isRef ? "reference" : ""}
                        </text>
                        {b.fields.map((f, i) => (
                            <g key={f.name}>
                                <text x={SX + 18} y={p.y + 58 + i * 18} fontSize={12} fontFamily="monospace" fill={f.moved ? "#fbbf24" : "#cbd5e1"} textDecoration={f.moved ? "line-through" : undefined}>
                                    {f.name}: {f.ty.length > 14 ? f.ty.slice(0, 13) + "…" : f.ty}
                                </text>
                                {f.heap && <circle cx={SX + SW - 12} cy={p.y + 54 + i * 18} r={4} fill={f.moved ? "#92400e" : "#e2e8f0"} />}
                            </g>
                        ))}
                        {b.heap && !b.fields.length && <circle cx={SX + SW - 12} cy={p.y + p.h / 2 + 4} r={4} fill={b.moved ? "#92400e" : "#e2e8f0"} />}
                    </g>
                );
            })}
            {snap.borrows.map((br, i) => {
                const a = pos.get(br.from);
                const t = pos.get(br.to);
                if (!a || !t) return null;
                const x1 = SX;
                const y1 = a.y + a.h / 2;
                const y2 = t.y + t.h / 2 + (i % 3) * 3;
                const out = 24 + (i % 4) * 16;
                const color = br.mut ? "#fb923c" : "#38bdf8";
                return (
                    <g key={`${br.from}-${br.to}-${br.mut}`} opacity={br.live ? 1 : 0.4}>
                        <path d={`M${x1} ${y1} C${x1 - out - 20} ${y1} ${x1 - out - 20} ${y2} ${x1} ${y2}`} fill="none" stroke={color} strokeWidth={2.4} strokeDasharray={br.live ? undefined : "4 4"} markerEnd={`url(#rs-arrow-${br.mut ? "mut" : "shared"})`} />
                        <text x={Math.max(2, x1 - out - 18)} y={(y1 + y2) / 2} fontSize={10} fontFamily="monospace" fill={color}>
                            {br.mut ? "&mut" : "&"}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

export const MEMORY_LEGEND = [
    { color: "#e2e8f0", text: "owner (white arrow)" },
    { color: "#38bdf8", text: "shared borrow &" },
    { color: "#fb923c", text: "mutable borrow &mut" },
] as const;
