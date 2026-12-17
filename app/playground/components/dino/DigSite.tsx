"use client";

import { useRef, useState } from "react";
import { CELL, allFound, digStars, makeSite, strike, totalCracks, type Bone, type Site, type Tool } from "../../dino-dig/dig";
import type { DigLevel } from "../../dino-dig/levels";
import { shapeOf, type Part, type Prim } from "../../dino-dig/skeleton";
import { play } from "../../dino-dig/sound";
import { Prims } from "./art";

const SAND = ["#e9d3a0", "#dcbc7f", "#cca463"];
const ROCK = ["#8d857c", "#6b645d"];
const W = 18 * CELL;
const H = 12 * CELL;

const PRACTICE_BONE: Prim[] = [
    { t: "l", x1: -26, y1: 0, x2: 26, y2: 0, w: 9 },
    { t: "c", x: -29, y: -5, r: 6 },
    { t: "c", x: -29, y: 5, r: 6 },
    { t: "c", x: 29, y: -5, r: 6 },
    { t: "c", x: 29, y: 5, r: 6 },
];

function BoneArt({ bone, part, hot }: { bone: Bone; part?: Part; hot: boolean }) {
    const cx = (bone.x + bone.w / 2) * CELL;
    const cy = (bone.y + bone.h / 2) * CELL;
    const k = part ? Math.min((bone.w * CELL - 6) / part.w, (bone.h * CELL - 2) / part.h) : 1;
    return (
        <g transform={`translate(${cx} ${cy}) scale(${k})`}>
            {hot && <ellipse rx={(bone.w * CELL) / 2 / k} ry={(bone.h * CELL) / 2 / k + 6} fill="#fde047" opacity={0.55} />}
            <Prims prims={part ? part.prims : PRACTICE_BONE} cracked={bone.cracks > 0} />
        </g>
    );
}

export default function DigSite({ level, sound, onFinish }: { level: DigLevel; sound: boolean; onFinish: (res: { stars: number; cracks: number }) => void }) {
    const [site, setSite] = useState<Site>(() => makeSite(level.site));
    const siteRef = useRef(site);
    const [tool, setTool] = useState<Tool>(level.tools[0]);
    const [msg, setMsg] = useState<{ text: string; kind: "info" | "warn" | "bad" | "good" }>({ text: level.hint, kind: "info" });
    const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
    const svg = useRef<SVGSVGElement>(null);
    const last = useRef<{ x: number; y: number } | null>(null);
    const down = useRef(false);

    const parts = level.dino ? shapeOf(level.dino).parts : null;
    const labelOf = (id: number) => (parts ? parts[id].label : "bone");

    const act = (px: number, py: number) => {
        const r = strike(siteRef.current, tool, px, py);
        if (tool === "brush") play("scratch", sound);
        else play("tap", sound);
        if (r.changed > 0 || r.cracked.length > 0) {
            siteRef.current = r.site;
            setSite(r.site);
        }
        if (r.cracked.length) {
            play("crack", sound);
            setMsg({ text: "Crack! The pick hit a fossil. Switch to the brush and go gently.", kind: "bad" });
        } else if (r.found.length) {
            play("found", sound);
            // tutorial bones have no part name (their label is just "bone"), so say it plainly then
            const names = r.found.map(labelOf).filter((n) => n && n.toLowerCase() !== "bone");
            setMsg({ text: names.length ? `You found a bone: ${names.join(", ")}!` : r.found.length > 1 ? "You found some bones!" : "You found a bone!", kind: "good" });
        } else if (r.warn) {
            setMsg({ text: "Careful! A fossil is close. Switch to the brush now.", kind: "warn" });
        }
    };

    const point = (e: React.PointerEvent) => {
        const b = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - b.left) / b.width) * site.cols, y: ((e.clientY - b.top) / b.height) * site.rows };
    };

    const found = site.bones.filter((b) => b.found).length;
    const cracks = totalCracks(site);
    const finished = allFound(site);
    const stepMin = tool === "brush" ? 0.45 : 1.1;

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
                {level.tools.map((t) => (
                    <button key={t} type="button" onClick={() => setTool(t)} aria-pressed={tool === t} className={`rounded-xl border-2 px-4 py-2 text-base font-extrabold ${tool === t ? "border-[#f59e0b] bg-[#fef3c7]" : "border-border bg-card"}`}>
                        {t === "brush" ? "🖌️ Brush" : "⛏️ Pick"}
                    </button>
                ))}
                <p className="ml-auto rounded-full bg-card px-3 py-1 text-sm font-bold">
                    🦴 {found} / {site.bones.length}
                    {cracks > 0 && <span className="ml-2">💥 {cracks}</span>}
                </p>
            </div>
            <svg
                ref={svg}
                viewBox={`0 0 ${W} ${H}`}
                className="w-full touch-none select-none rounded-2xl border-4 border-[#5b4128] bg-[#5b4128]"
                style={{ cursor: tool === "brush" ? "crosshair" : "cell" }}
                tabIndex={0}
                role="application"
                aria-label="Dig site. Drag to dig. With a keyboard, use the arrow keys to move and the space bar to dig."
                onPointerDown={(e) => {
                    if (finished) return;
                    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
                    down.current = true;
                    const p = point(e);
                    last.current = p;
                    act(p.x, p.y);
                }}
                onPointerMove={(e) => {
                    if (!down.current || finished) return;
                    const p = point(e);
                    const l = last.current!;
                    if (Math.hypot(p.x - l.x, p.y - l.y) >= stepMin) {
                        last.current = p;
                        act(p.x, p.y);
                    }
                }}
                onPointerUp={() => (down.current = false)}
                onPointerCancel={() => (down.current = false)}
                onKeyDown={(e) => {
                    const c = cursor ?? { x: 2.5, y: 2.5 };
                    const moves: Record<string, [number, number]> = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] };
                    if (moves[e.key]) {
                        e.preventDefault();
                        const n = { x: Math.max(0.5, Math.min(site.cols - 0.5, c.x + moves[e.key][0])), y: Math.max(0.5, Math.min(site.rows - 0.5, c.y + moves[e.key][1])) };
                        setCursor(n);
                        if (!finished && tool === "brush") act(n.x, n.y);
                    } else if (e.key === " " || e.key === "Enter") {
                        e.preventDefault();
                        setCursor(c);
                        if (!finished) act(c.x, c.y);
                    } else if (e.key === "b") setTool("brush");
                    else if (e.key === "p" && level.tools.includes("pick")) setTool("pick");
                }}
            >
                <rect width={W} height={H} fill="#5b4128" />
                {site.bones.map((b) => (
                    <BoneArt key={b.id} bone={b} part={parts?.[b.id]} hot={b.found} />
                ))}
                <g shapeRendering="crispEdges">
                    {site.cells.map((c, i) => {
                        if (c.sand === 0 && c.rock === 0) return null;
                        const x = (i % site.cols) * CELL;
                        const y = Math.floor(i / site.cols) * CELL;
                        const fill = c.rock > 0 ? ROCK[Math.min(c.rock, 2) - 1] : SAND[Math.min(c.sand, 3) - 1];
                        return <rect key={i} x={x} y={y} width={CELL + 0.5} height={CELL + 0.5} fill={fill} />;
                    })}
                </g>
                <g pointerEvents="none" opacity={0.28}>
                    {site.bones.map((b) =>
                        b.found ? null : (
                            <g key={b.id}>
                                <ellipse cx={(b.x + 1) * CELL} cy={(b.y + 1) * CELL} rx={9} ry={5} fill="#fff" />
                                <ellipse cx={(b.x + 3) * CELL} cy={(b.y + 1) * CELL} rx={9} ry={5} fill="#fff" />
                            </g>
                        ),
                    )}
                </g>
                {cursor && <rect x={cursor.x * CELL - 8} y={cursor.y * CELL - 8} width={16} height={16} fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="4 3" pointerEvents="none" />}
            </svg>
            <p role="status" className={`rounded-xl px-3 py-2 font-semibold ${msg.kind === "bad" ? "bg-[#fee2e2] text-[#7f1d1d]" : msg.kind === "warn" ? "bg-[#fef3c7] text-[#78350f]" : msg.kind === "good" ? "bg-[#dcfce7] text-[#14532d]" : "bg-[#e0f2fe] text-[#0c4a6e]"}`}>
                {msg.text}
            </p>
            <p className="text-xs text-muted-foreground">Drag to dig. Brush: soft sand only. Pick: rock and sand, but it can crack a fossil on bare ground. Keyboard: arrows to move, space to dig, B and P to change tool.</p>
            {finished && (
                <button type="button" onClick={() => onFinish({ stars: digStars(cracks), cracks })} className="rounded-xl bg-[#16a34a] px-4 py-3 text-lg font-extrabold text-white">
                    {level.dino ? "All bones found! Build the skeleton" : "All bones found! Continue"}
                </button>
            )}
        </div>
    );
}
