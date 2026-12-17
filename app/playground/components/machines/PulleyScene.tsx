"use client";

import { ropeOf } from "../../simple-machines/game";
import { ropeSegments, type RopeNode } from "../../simple-machines/physics";
import { Buddy, H, W, svgClass, type SceneProps } from "./shared";

const R = 18;
const CEIL = 30;
const GROUND = 322;
const BOX_W = 70;
const BOX_H = 50;

type Pt = { x: number; y: number };

export function PulleyScene({ level, c, prog, mood }: SceneProps<"pulley">) {
    const nodes = ropeOf(c);
    const inner = nodes.slice(1, -1);
    const segs = ropeSegments(nodes);
    const boxTop = GROUND - BOX_H - 120 * prog;
    const movY = boxTop - 44;
    const fixY = CEIL + 44;
    const x0 = 120;
    const cx = (i: number) => x0 + R + i * 2 * R;
    const startX = inner.length ? cx(0) - R : x0 + R;
    const startKind = nodes[0];
    const blockXs: number[] = [];
    inner.forEach((n, i) => n === "movable" && blockXs.push(cx(i)));
    if (startKind === "load") blockXs.push(startX);
    const boxX = blockXs.length ? (Math.min(...blockXs) + Math.max(...blockXs)) / 2 : startX;
    // the points where the rope touches each thing
    type Spot = { kind: RopeNode; enter: Pt; exit: Pt };
    const spots: Spot[] = nodes.map((kind, i) => {
        if (i === 0) {
            const p = kind === "ceiling" ? { x: startX, y: CEIL } : { x: startX, y: movY };
            return { kind, enter: p, exit: p };
        }
        if (i === nodes.length - 1) {
            const prev = inner.length ? cx(inner.length - 1) + R : startX;
            const last = inner.length ? inner[inner.length - 1] : null;
            const p = { x: prev, y: last === "fixed" ? 250 : last === "movable" ? 66 : 66 };
            return { kind, enter: p, exit: p };
        }
        const y = kind === "fixed" ? fixY : movY;
        return { kind, enter: { x: cx(i - 1) - R, y }, exit: { x: cx(i - 1) + R, y } };
    });
    const onBlock = (k: RopeNode) => k === "movable" || k === "load";
    let badge = 0;
    const strands = spots.slice(0, -1).map((a, i) => {
        const b = spots[i + 1];
        const holds = onBlock(a.kind) !== onBlock(b.kind);
        return { from: a.exit, to: b.enter, holds, n: holds ? ++badge : 0 };
    });
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label={`A pulley set-up where ${segs} rope pieces hold up the ${level.loadKg} kilogram load`}>
            <rect x={x0 - 30} y={CEIL - 14} width={Math.max(2 * R * inner.length + 70, 140)} height={14} rx={4} fill="#78716c" stroke="#44403c" strokeWidth={2} />
            <rect x={0} y={GROUND} width={W} height={H - GROUND} fill="#bbf7d0" />
            {/* movable block bar and the box */}
            {blockXs.length > 0 && <line x1={Math.min(...blockXs) - 2} y1={movY} x2={Math.max(...blockXs) + 2} y2={movY} stroke="#9a3412" strokeWidth={4} />}
            <rect x={boxX - BOX_W / 2} y={boxTop} width={BOX_W} height={BOX_H} rx={6} fill="#fbbf24" stroke="#92400e" strokeWidth={4} />
            <text x={boxX} y={boxTop + BOX_H / 2 + 5} textAnchor="middle" fontSize="15" fontWeight="bold" fill="#78350f">
                {level.loadKg} kg
            </text>
            {blockXs.length > 0 && <line x1={boxX} y1={movY} x2={boxX} y2={boxTop} stroke="#9a3412" strokeWidth={3} />}
            {/* arcs round the pulleys, then the strands on top */}
            {spots.map((s, i) => {
                if (s.kind !== "fixed" && s.kind !== "movable") return null;
                const top = s.kind === "fixed";
                return (
                    <g key={i}>
                        <circle cx={(s.enter.x + s.exit.x) / 2} cy={s.enter.y} r={R} fill={top ? "#cbd5e1" : "#fed7aa"} stroke={top ? "#475569" : "#c2410c"} strokeWidth={3} />
                        <circle cx={(s.enter.x + s.exit.x) / 2} cy={s.enter.y} r={3} fill="#1e293b" />
                        <path d={`M${s.enter.x} ${s.enter.y} A${R} ${R} 0 0 ${top ? 1 : 0} ${s.exit.x} ${s.exit.y}`} fill="none" stroke="#a16207" strokeWidth={4} />
                        {top && <line x1={(s.enter.x + s.exit.x) / 2} y1={s.enter.y - R} x2={(s.enter.x + s.exit.x) / 2} y2={CEIL} stroke="#475569" strokeWidth={3} />}
                        <text x={(s.enter.x + s.exit.x) / 2} y={s.enter.y + (top ? -R - 20 : R + 16)} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#475569">
                            {top ? "" : "moves"}
                        </text>
                    </g>
                );
            })}
            {strands.map((s, i) => (
                <g key={i}>
                    <line x1={s.from.x} y1={s.from.y} x2={s.to.x} y2={s.to.y} stroke={s.holds ? "#ea580c" : "#a16207"} strokeWidth={s.holds ? 5 : 4} strokeLinecap="round" />
                    {s.holds && (
                        <g>
                            <circle cx={(s.from.x + s.to.x) / 2 + 14} cy={(s.from.y + s.to.y) / 2} r={10} fill="#ea580c" stroke="#fff" strokeWidth={2} />
                            <text x={(s.from.x + s.to.x) / 2 + 14} y={(s.from.y + s.to.y) / 2 + 5} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#fff">
                                {s.n}
                            </text>
                        </g>
                    )}
                </g>
            ))}
            {/* the rope end and the helper */}
            <circle cx={spots[spots.length - 1].enter.x} cy={spots[spots.length - 1].enter.y} r={7} fill="#fde68a" stroke="#1e293b" strokeWidth={2} />
            <Buddy x={spots[spots.length - 1].enter.x + 70} y={GROUND - 22} mood={mood} />
            <text x={470} y={30} fontSize="14" fontWeight="bold" fill="#1e293b" textAnchor="middle">
                {segs} rope {segs === 1 ? "piece holds" : "pieces hold"} the load
            </text>
            <text x={470} y={50} fontSize="12" fill="#475569" textAnchor="middle">
                Orange numbers count them. Pull: {nodes.length >= 2 && nodes[nodes.length - 2] === "fixed" ? "down ↓" : "up ↑"}
            </text>
        </svg>
    );
}
