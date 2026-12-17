"use client";

import { useEffect, useRef, useState } from "react";
import { GRID_H, GRID_W, KIND_NAMES, addWire, canPlace, findSpot, links, makePart, nextId, termId, termPos, termsOf, type Circuit, type Kind, type Part, type Result } from "../../circuit-lab/engine";
import { terminalPoint, wireRoute } from "../../circuit-lab/routes";
import { CELL, PartArt } from "./PartArt";

const VB = { x: -30, y: -34, w: GRID_W * CELL + 90, h: GRID_H * CELL + 44 };
export const KIND_ICON: Record<Kind, string> = {
    cell: "🔋",
    battery9: "🔋",
    supply: "🔌",
    switch: "🎚️",
    button: "🔘",
    switch2: "🔀",
    bulb: "💡",
    led: "🔴",
    resistor: "Ω",
    buzzer: "🔔",
    motor: "⚙️",
    fuse: "🧯",
    pot: "🎛️",
    ammeter: "Ⓐ",
    voltmeter: "Ⓥ",
    multimeter: "🔢",
};
const PREFIX: Record<Kind, string> = {
    cell: "bat",
    battery9: "bat",
    supply: "sup",
    switch: "sw",
    button: "btn",
    switch2: "sw",
    bulb: "bulb",
    led: "led",
    resistor: "r",
    buzzer: "buz",
    motor: "motor",
    fuse: "f",
    pot: "pot",
    ammeter: "am",
    voltmeter: "vm",
    multimeter: "mm",
};
const SHORT_NAME: Record<Kind, string> = {
    cell: "Cells",
    battery9: "9 V",
    supply: "Supply",
    switch: "Switch",
    button: "Button",
    switch2: "2-way",
    bulb: "Bulb",
    led: "LED",
    resistor: "Resistor",
    buzzer: "Buzzer",
    motor: "Motor",
    fuse: "Fuse",
    pot: "Pot",
    ammeter: "Ammeter",
    voltmeter: "Voltmeter",
    multimeter: "Multimeter",
};

const voltColor = (v: number, vMax: number) => {
    const t = vMax > 0.01 ? Math.max(0, Math.min(1, v / vMax)) : 0;
    return `hsl(${Math.round(200 - 190 * t)} 85% ${Math.round(58 - 6 * t)}%)`;
};

export interface WorkbenchProps {
    circuit: Circuit;
    onChange: (f: (c: Circuit) => Circuit) => void;
    res: Result;
    selected: string | null;
    onSelect: (id: string | null) => void;
    tray: Kind[];
    electrons: boolean;
    hideOhms: boolean;
    onClickSound: () => void;
    onGesture: () => void;
}

type WireDrag = { from: string; x: number; y: number };
interface PartDrag {
    id: string;
    ox: number;
    oy: number;
    sx: number;
    sy: number;
    moved: boolean;
}

export default function Workbench({ circuit, onChange, res, selected, onSelect, tray, electrons, hideOhms, onClickSound, onGesture }: WorkbenchProps) {
    const svgRef = useRef<SVGSVGElement>(null);
    const [wireDrag, setWireDrag] = useState<WireDrag | null>(null);
    const partDrag = useRef<PartDrag | null>(null);
    const held = useRef<string | null>(null);
    const [t, setT] = useState(0);
    const [ghost, setGhost] = useState<{ kind: Kind; x: number; y: number; sx: number; sy: number } | null>(null);
    const [hover, setHover] = useState<string | null>(null);

    // a clock for the moving dots and spinning parts
    useEffect(() => {
        let raf = 0;
        let t0 = -1;
        const tick = (now: number) => {
            if (t0 < 0) t0 = now;
            setT((now - t0) / 1000);
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, []);

    const toGrid = (e: { clientX: number; clientY: number }) => {
        const r = svgRef.current!.getBoundingClientRect();
        return { x: (((e.clientX - r.left) / r.width) * VB.w + VB.x) / CELL, y: (((e.clientY - r.top) / r.height) * VB.h + VB.y) / CELL };
    };
    const nearestTerm = (gx: number, gy: number): string | null => {
        let best: string | null = null;
        let bestD = 0.75 * 0.75;
        for (const p of circuit.parts)
            for (const tt of termsOf(p.kind)) {
                const q = termPos(p, tt);
                const d = (q.x - gx) ** 2 + (q.y - gy) ** 2;
                if (d < bestD) {
                    bestD = d;
                    best = termId(p.id, tt);
                }
            }
        return best;
    };
    const setPart = (id: string, f: (p: Part) => Part) => onChange((c) => ({ ...c, parts: c.parts.map((p) => (p.id === id ? f(p) : p)) }));

    // ----- adding parts from the tray (tap, or drag onto the bench) -----
    const addPart = (kind: Kind, gx: number | null, gy: number | null) => {
        const id = nextId(circuit, PREFIX[kind]);
        const spot = findSpot(circuit, kind, gx === null ? 7 : gx - 2, gy === null ? 4 : gy);
        if (!spot) return;
        onChange((c) => (canPlace(c, makePart(id, kind, spot.x, spot.y)) ? { ...c, parts: [...c.parts, makePart(id, kind, spot.x, spot.y)] } : c));
        onSelect(id);
    };
    useEffect(() => {
        if (!ghost) return;
        const move = (e: PointerEvent) => setGhost((g) => (g ? { ...g, x: e.clientX, y: e.clientY } : g));
        const up = (e: PointerEvent) => {
            const g = ghost;
            setGhost(null);
            const r = svgRef.current?.getBoundingClientRect();
            const inside = r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
            const moved = Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 8;
            if (inside && moved) {
                const p = toGrid(e);
                addPart(g.kind, Math.round(p.x), Math.round(p.y));
            } else if (!moved) addPart(g.kind, null, null);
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
    }, [ghost !== null]);

    // ----- pointer handling on the bench -----
    const onMove = (e: React.PointerEvent) => {
        const g = toGrid(e);
        if (wireDrag) setWireDrag({ ...wireDrag, x: g.x, y: g.y });
        const d = partDrag.current;
        if (!d) return;
        if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) d.moved = true;
        if (!d.moved) return;
        const part = circuit.parts.find((p) => p.id === d.id);
        if (!part || part.locked) return;
        const nx = Math.round(g.x - d.ox);
        const ny = Math.round(g.y - d.oy);
        if ((nx !== part.x || ny !== part.y) && canPlace(circuit, { ...part, x: nx, y: ny })) setPart(d.id, (p) => ({ ...p, x: nx, y: ny }));
    };
    const release = (e: React.PointerEvent) => {
        if (held.current) {
            const id = held.current;
            held.current = null;
            setPart(id, (p) => ({ ...p, p: { ...p.p, closed: false } }));
            onClickSound();
        }
        if (wireDrag) {
            const g = toGrid(e);
            const target = nearestTerm(g.x, g.y);
            if (target && target !== wireDrag.from) onChange((c) => addWire(c, wireDrag.from, target));
            setWireDrag(null);
        }
        const d = partDrag.current;
        partDrag.current = null;
        if (d && !d.moved) {
            const part = circuit.parts.find((p) => p.id === d.id);
            if (part?.kind === "switch") {
                setPart(d.id, (p) => ({ ...p, p: { ...p.p, closed: !p.p.closed } }));
                onClickSound();
            } else if (part?.kind === "switch2") {
                setPart(d.id, (p) => ({ ...p, p: { ...p.p, up: p.p.up === undefined ? false : !p.p.up } }));
                onClickSound();
            }
        }
    };
    const downPart = (e: React.PointerEvent, part: Part) => {
        e.stopPropagation();
        onGesture();
        onSelect(part.id);
        svgRef.current?.setPointerCapture(e.pointerId);
        const g = toGrid(e);
        partDrag.current = { id: part.id, ox: g.x - part.x, oy: g.y - part.y, sx: e.clientX, sy: e.clientY, moved: false };
        if (part.kind === "button") {
            held.current = part.id;
            setPart(part.id, (p) => ({ ...p, p: { ...p.p, closed: true } }));
            onClickSound();
        }
    };
    const downTerm = (e: React.PointerEvent, term: string, x: number, y: number) => {
        e.stopPropagation();
        onGesture();
        svgRef.current?.setPointerCapture(e.pointerId);
        setWireDrag({ from: term, x, y });
    };
    const keyPart = (e: React.KeyboardEvent, part: Part) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onGesture();
        onSelect(part.id);
        if (part.kind === "switch") setPart(part.id, (p) => ({ ...p, p: { ...p.p, closed: !p.p.closed } }));
        if (part.kind === "button") setPart(part.id, (p) => ({ ...p, p: { ...p.p, closed: !p.p.closed } }));
        if (part.kind === "switch2") setPart(part.id, (p) => ({ ...p, p: { ...p.p, up: p.p.up === undefined ? false : !p.p.up } }));
        onClickSound();
    };

    const lk = links(circuit).filter((l) => l.wire);
    const px = (g: { x: number; y: number }) => `${g.x * CELL},${g.y * CELL}`;

    return (
        <div className="flex flex-col gap-3">
            <svg
                ref={svgRef}
                viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
                className="w-full touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-[#0b1f2a]"
                onPointerMove={onMove}
                onPointerUp={release}
                onPointerCancel={release}
                onPointerDown={() => onSelect(null)}
                role="group"
                aria-label="Circuit workbench"
            >
                <defs>
                    <radialGradient id="cl-glow">
                        <stop offset="0%" stopColor="#fde047" stopOpacity={0.95} />
                        <stop offset="60%" stopColor="#facc15" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#facc15" stopOpacity={0} />
                    </radialGradient>
                    <pattern id="cl-dots" width={CELL} height={CELL} patternUnits="userSpaceOnUse">
                        <circle cx={0} cy={0} r={2.2} fill="#1e4a5c" />
                    </pattern>
                </defs>
                <rect x={VB.x} y={VB.y} width={VB.w} height={VB.h} fill="url(#cl-dots)" />

                {/* wires */}
                {lk.map((l, n) => {
                    const pts = wireRoute(circuit, l.a, l.b, n);
                    const d = `M${pts.map(px).join(" L")}`;
                    const cur = res.wireI[l.id] ?? 0;
                    const mA = Math.abs(cur) * 1000;
                    const dir = (cur >= 0 ? 1 : -1) * (electrons ? -1 : 1);
                    const speed = 20 + 30 * Math.log10(1 + mA);
                    const col = voltColor(res.termV[l.a] ?? 0, res.vMax);
                    const hot = res.shorts.length > 0 && mA > 1500;
                    return (
                        <g key={l.id}>
                            <path d={d} fill="none" stroke="#020617" strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
                            <path d={d} fill="none" stroke={hot ? "#ef4444" : col} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" />
                            {mA > 0.01 && (
                                <path
                                    d={d}
                                    fill="none"
                                    stroke={electrons ? "#67e8f9" : "#fff"}
                                    strokeWidth={5}
                                    strokeLinecap="round"
                                    strokeDasharray="0.1 18"
                                    strokeDashoffset={-dir * speed * t}
                                    style={{ pointerEvents: "none" }}
                                />
                            )}
                            <path
                                d={d}
                                fill="none"
                                stroke="transparent"
                                strokeWidth={18}
                                className="cursor-pointer"
                                onPointerDown={(e) => e.stopPropagation()}
                                onPointerEnter={() => setHover(l.id)}
                                onPointerLeave={() => setHover(null)}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onGesture();
                                    onChange((c) => ({ ...c, wires: c.wires.filter((w) => w.id !== l.id) }));
                                }}
                            >
                                <title>Tap to remove this wire</title>
                            </path>
                            {hover === l.id && <path d={d} fill="none" stroke="#f87171" strokeWidth={3} strokeDasharray="6 6" style={{ pointerEvents: "none" }} />}
                        </g>
                    );
                })}

                {/* parts */}
                {circuit.parts.map((part) => {
                    const st = res.parts[part.id];
                    const sel = selected === part.id;
                    const interactive = part.kind === "switch" || part.kind === "button" || part.kind === "switch2";
                    return (
                        <g key={part.id} transform={`translate(${part.x * CELL} ${part.y * CELL})`}>
                            {sel && <rect x={-14} y={-38} width={4 * CELL + 28} height={termsOf(part.kind).includes("w") ? 130 : 76} rx={14} fill="rgba(56,189,248,0.10)" stroke="#38bdf8" strokeWidth={2} strokeDasharray="6 5" style={{ pointerEvents: "none" }} />}
                            <g
                                className={part.locked ? "cursor-pointer" : "cursor-grab"}
                                tabIndex={0}
                                role={interactive ? "button" : "img"}
                                aria-label={`${KIND_NAMES[part.kind]}${part.kind === "switch" ? (part.p.closed ? ", on" : ", off") : ""}`}
                                onPointerDown={(e) => downPart(e, part)}
                                onKeyDown={(e) => keyPart(e, part)}
                                onFocus={() => onSelect(part.id)}
                                style={{ outline: "none" }}
                            >
                                <rect x={20} y={-34} width={120} height={termsOf(part.kind).includes("w") ? 86 : 68} fill="transparent" />
                                <PartArt part={part} st={st} t={t} hideOhms={hideOhms} />
                            </g>
                            {st?.burnt && (
                                <text x={80} y={-44} textAnchor="middle" fontSize={22} style={{ pointerEvents: "none" }}>
                                    💥
                                </text>
                            )}
                            {part.locked && (
                                <text x={140} y={-24} fontSize={11} fill="#64748b" style={{ pointerEvents: "none" }}>
                                    🔒
                                </text>
                            )}
                        </g>
                    );
                })}

                {/* terminals (drag from one to another to make a wire) */}
                {circuit.parts.flatMap((part) =>
                    termsOf(part.kind).map((tt) => {
                        const q = termPos(part, tt);
                        const id = termId(part.id, tt);
                        const x = q.x * CELL;
                        const y = q.y * CELL;
                        const wired = lk.some((l) => l.a === id || l.b === id);
                        const target = wireDrag && nearestTerm(wireDrag.x, wireDrag.y) === id;
                        return (
                            <g key={id} onPointerDown={(e) => downTerm(e, id, q.x, q.y)} className="cursor-crosshair">
                                <circle cx={x} cy={y} r={17} fill="transparent" />
                                <circle cx={x} cy={y} r={target ? 11 : 7} fill={wired ? "#fbbf24" : "#e2e8f0"} stroke={target ? "#22d3ee" : "#334155"} strokeWidth={target ? 4 : 2.5} />
                            </g>
                        );
                    }),
                )}

                {wireDrag && (
                    <line
                        x1={terminalPoint(circuit, wireDrag.from).x * CELL}
                        y1={terminalPoint(circuit, wireDrag.from).y * CELL}
                        x2={wireDrag.x * CELL}
                        y2={wireDrag.y * CELL}
                        stroke="#22d3ee"
                        strokeWidth={5}
                        strokeDasharray="8 7"
                        strokeLinecap="round"
                        style={{ pointerEvents: "none" }}
                    />
                )}
            </svg>

            <div className="rounded-2xl border-2 border-border bg-card p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Parts tray: tap a part or drag it onto the bench</p>
                <div className="flex flex-wrap gap-2">
                    {tray.length === 0 && <p className="text-sm text-muted-foreground">No extra parts in this level. Use wires and the parts on the bench.</p>}
                    {tray.map((k) => (
                        <button
                            key={k}
                            type="button"
                            title={KIND_NAMES[k]}
                            className="flex min-w-[4.2rem] touch-none flex-col items-center rounded-xl border-2 border-border bg-background px-2 py-1 text-xs font-bold hover:bg-accent"
                            onPointerDown={(e) => {
                                onGesture();
                                setGhost({ kind: k, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    onGesture();
                                    addPart(k, null, null);
                                }
                            }}
                        >
                            <span className="text-xl leading-6">{KIND_ICON[k]}</span>
                            {SHORT_NAME[k]}
                        </button>
                    ))}
                </div>
            </div>
            {ghost && (
                <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-[#38bdf8] bg-[#0f172a]/90 px-3 py-2 text-2xl" style={{ left: ghost.x, top: ghost.y }}>
                    {KIND_ICON[ghost.kind]}
                </div>
            )}
        </div>
    );
}
