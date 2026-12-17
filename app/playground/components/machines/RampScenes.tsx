"use client";

import { useRef } from "react";
import { readout, sliderValues } from "../../simple-machines/game";
import { fmtN, screwMA } from "../../simple-machines/physics";
import { Arrow, Buddy, DragRing, H, W, keyStep, snapTo, svgClass, useDrag, type SceneProps } from "./shared";

// ---------- inclined plane ----------
export function RampScene({ level, c, set, prog, mood }: SceneProps<"ramp">) {
    const PX = 52; // pixels per metre
    const GY = 300;
    const TX = 480; // where the truck starts
    const hpx = level.height * PX;
    const L = c.d;
    const run = Math.sqrt(Math.max(L * L - level.height * level.height, 0));
    const fx = TX - run * PX;
    const values = sliderValues(level);
    const t = readout(level, c)!;
    const svg = useRef<SVGSVGElement>(null);
    const drag = useDrag(svg, (p) => {
        const r = Math.max((TX - p.x) / PX, 0);
        set({ d: snapTo(Math.hypot(r, level.height), values) });
    });
    const ang = Math.atan2(hpx, run * PX);
    const along = prog * (Math.hypot(run * PX, hpx) - 34);
    const cartX = fx + Math.cos(ang) * (along + 20);
    const cartY = GY - Math.sin(ang) * (along + 20);
    return (
        <svg ref={svg} {...drag.svgProps} viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label={`A ramp ${L} metres long going up ${level.height} metres. Pushing the cart takes ${fmtN(t.effort)} newtons.`}>
            <rect x={0} y={GY} width={W} height={H - GY} fill="#bbf7d0" />
            <rect x={TX} y={GY - hpx} width={W - TX} height={hpx} fill="#64748b" stroke="#1e293b" strokeWidth={3} />
            <rect x={TX + 20} y={GY - hpx - 70} width={90} height={70} rx={8} fill="#e2e8f0" stroke="#1e293b" strokeWidth={3} />
            <circle cx={TX + 40} cy={GY + 4} r={14} fill="#1e293b" />
            <circle cx={TX + 100} cy={GY + 4} r={14} fill="#1e293b" />
            <text x={TX + 66} y={GY - hpx - 30} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#1e293b">
                truck
            </text>
            <polygon points={`${fx},${GY} ${TX},${GY - hpx} ${TX},${GY}`} fill="#fcd34d" stroke="#92400e" strokeWidth={3} />
            <line x1={TX + 14} y1={GY} x2={TX + 14} y2={GY - hpx} stroke="#1e293b" strokeWidth={2} strokeDasharray="4 3" />
            <text x={TX - 6} y={GY + 20} textAnchor="end" fontSize="13" fontWeight="bold" fill="#1e293b">
                height {level.height} m
            </text>
            <text x={(fx + TX) / 2} y={GY + 36} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#92400e">
                ramp {L} m long
            </text>
            <g transform={`translate(${cartX} ${cartY}) rotate(${(-ang * 180) / Math.PI})`}>
                <rect x={-22} y={-34} width={44} height={28} rx={5} fill="#60a5fa" stroke="#1e3a8a" strokeWidth={3} />
                <text x={0} y={-15} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#fff">
                    {level.loadKg} kg
                </text>
                <circle cx={-12} cy={-3} r={5} fill="#1e293b" />
                <circle cx={12} cy={-3} r={5} fill="#1e293b" />
            </g>
            <Buddy x={60} y={110} mood={mood} scale={0.7} />
            <text x={100} y={70} fontSize="15" fontWeight="bold" fill="#f97316" stroke="#fff" strokeWidth={3} paintOrder="stroke">
                push {fmtN(t.effort)} N
            </text>
            <g
                tabIndex={0}
                role="slider"
                aria-label="Ramp length"
                aria-valuemin={level.min}
                aria-valuemax={level.max}
                aria-valuenow={L}
                aria-valuetext={`${L} metres`}
                onKeyDown={(e) => keyStep(e, level.step, (dd) => set({ d: snapTo(L + dd, values) }))}
                onPointerDown={drag.grab}
                className="cursor-grab outline-none"
            >
                <rect x={fx - 24} y={GY - 30} width={48} height={60} fill="transparent" />
                <DragRing cx={fx} cy={GY + 16} r={13} />
            </g>
            <text x={20} y={26} fontSize="14" fontWeight="bold" fill="#1e293b">
                Drag the orange dot to change the ramp.
            </text>
        </svg>
    );
}

// ---------- wedge ----------
export function WedgeScene({ level, c, set, prog, mood }: SceneProps<"wedge">) {
    const CX = 250;
    const TOP = 250; // top of the log
    const LEN = 150; // blade length in pixels
    const k = LEN / level.length; // pixels per cm
    const w = c.d * k;
    const values = sliderValues(level);
    const t = readout(level, c)!;
    const svg = useRef<SVGSVGElement>(null);
    const drag = useDrag(svg, (p) => set({ d: snapTo((2 * Math.abs(p.x - CX)) / k, values) }));
    const sink = prog * 90;
    const apex = TOP + sink - 6;
    const gap = Math.min(w * prog, 70);
    const food = level.thing === "knife";
    return (
        <svg ref={svg} {...drag.svgProps} viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label={`A ${level.thing} blade ${level.length} centimetres long and ${c.d} centimetres wide. Pushing takes ${fmtN(t.effort)} newtons.`}>
            <rect x={0} y={TOP + 90} width={W} height={H} fill="#bbf7d0" />
            <rect x={CX - 110 - gap / 2} y={TOP} width={110} height={90} rx={6} fill={food ? "#f87171" : "#b45309"} stroke={food ? "#991b1b" : "#78350f"} strokeWidth={3} />
            <rect x={CX + gap / 2} y={TOP} width={110} height={90} rx={6} fill={food ? "#f87171" : "#b45309"} stroke={food ? "#991b1b" : "#78350f"} strokeWidth={3} />
            <text x={CX - 55 - gap / 2} y={TOP + 52} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#fff">
                {food ? "tomato" : "log"}
            </text>
            <polygon points={`${CX},${apex} ${CX - w / 2},${apex - LEN} ${CX + w / 2},${apex - LEN}`} fill="#cbd5e1" stroke="#334155" strokeWidth={3} />
            <line x1={CX} y1={apex - LEN} x2={CX} y2={apex - LEN - 40} stroke="#92400e" strokeWidth={9} strokeLinecap="round" />
            <line x1={CX - w / 2 - 14} y1={apex - LEN - 10} x2={CX + w / 2 + 14} y2={apex - LEN - 10} stroke="#1e293b" strokeWidth={1.5} />
            <text x={CX} y={apex - LEN - 56} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                width {Number(c.d.toFixed(1))} cm · length {level.length} cm
            </text>
            <Arrow x1={CX - 70} y1={apex - LEN - 50 + 20} x2={CX - 70} y2={apex - LEN + 10} color="#f97316" label={`push ${fmtN(t.effort)} N`} lx={CX - 70} ly={apex - LEN - 34} anchor="middle" />
            <Arrow x1={CX + 130} y1={TOP + 40} x2={CX + 170} y2={TOP + 40} color="#3b82f6" label={`split ${fmtN(level.split)} N`} lx={CX + 160} ly={TOP + 28} />
            <g
                tabIndex={0}
                role="slider"
                aria-label="Blade width"
                aria-valuemin={level.min}
                aria-valuemax={level.max}
                aria-valuenow={c.d}
                aria-valuetext={`${c.d} centimetres`}
                onKeyDown={(e) => keyStep(e, level.step, (dd) => set({ d: snapTo(c.d + dd, values) }))}
                onPointerDown={drag.grab}
                className="cursor-grab outline-none"
            >
                <rect x={CX + w / 2 - 20} y={apex - LEN - 24} width={40} height={40} fill="transparent" />
                <DragRing cx={CX + w / 2} cy={apex - LEN} r={12} />
            </g>
            <Buddy x={520} y={TOP + 66} mood={mood} />
        </svg>
    );
}

// ---------- screw ----------
export function ScrewScene({ level, c, set, prog, mood }: SceneProps<"screw">) {
    const BX = 330; // left end of the unrolled ramp
    const BW = 240;
    const BY = 290;
    const k = 110 / level.max; // pixels per mm of pitch
    const hpx = c.d * k;
    const values = sliderValues(level);
    const t = readout(level, c)!;
    const turns = level.depth / c.d;
    const svg = useRef<SVGSVGElement>(null);
    const drag = useDrag(svg, (p) => set({ d: snapTo((BY - p.y) / k, values) }));
    const sp = Math.max(hpx, 10); // thread gap on the pole
    const phase = (prog * turns * sp) % sp;
    const lines: number[] = [];
    for (let y = 70 - sp; y < 270 + sp; y += sp) lines.push(y + phase);
    return (
        <svg ref={svg} {...drag.svgProps} viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label={`A ${level.thing} thread with pitch ${c.d} millimetres. Twisting takes ${fmtN(t.effort)} newtons.`}>
            <defs>
                <clipPath id="pole">
                    <rect x={90} y={60} width={110} height={220} rx={10} />
                </clipPath>
            </defs>
            <rect x={90} y={60} width={110} height={220} rx={10} fill="#e2e8f0" stroke="#334155" strokeWidth={4} />
            <g clipPath="url(#pole)">
                {lines.map((y, i) => (
                    <line key={i} x1={90} y1={y + sp * 0.5} x2={200} y2={y - sp * 0.1} stroke="#475569" strokeWidth={4} />
                ))}
            </g>
            <text x={145} y={50} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                the {level.thing}
            </text>
            <path d={`M70 ${70 + sp * 0.4} v${sp}`} stroke="#3b82f6" strokeWidth={2} fill="none" />
            <text x={66} y={78 + sp * 0.4 + sp / 2} textAnchor="end" fontSize="12" fontWeight="bold" fill="#1d4ed8">
                pitch
            </text>
            <polygon points={`${BX},${BY} ${BX + BW},${BY} ${BX + BW},${BY - hpx}`} fill="#fcd34d" stroke="#92400e" strokeWidth={3} />
            <text x={BX + BW / 2} y={BY + 22} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                once round the pole: {Number((2 * Math.PI * level.radius).toFixed(0))} mm
            </text>
            <text x={BX + BW - 16} y={BY - hpx - 20} textAnchor="end" fontSize="13" fontWeight="bold" fill="#1d4ed8">
                pitch
                {Number(c.d.toFixed(2))} mm
            </text>
            <text x={BX} y={110} fontSize="13" fill="#475569">
                Unroll the thread: it is a ramp.
            </text>
            <text x={BX} y={130} fontSize="13" fill="#475569">
                (the ramp is drawn much shorter than it really is)
            </text>
            <text x={BX} y={160} fontSize="14" fontWeight="bold" fill="#1e293b">
                Advantage {Number(screwMA(level.radius, c.d).toFixed(1))}× · {Number(turns.toFixed(1))} turns
            </text>
            <Arrow x1={BX + 30} y1={BY - 36} x2={BX + 90} y2={BY - 36} color="#f97316" label={`twist ${fmtN(t.effort)} N`} lx={BX + 62} ly={BY - 46} />
            <g
                tabIndex={0}
                role="slider"
                aria-label="Thread pitch"
                aria-valuemin={level.min}
                aria-valuemax={level.max}
                aria-valuenow={c.d}
                aria-valuetext={`${c.d} millimetres`}
                onKeyDown={(e) => keyStep(e, level.step, (dd) => set({ d: snapTo(c.d + dd, values) }))}
                onPointerDown={drag.grab}
                className="cursor-grab outline-none"
            >
                <rect x={BX + BW - 24} y={BY - hpx - 24} width={48} height={48} fill="transparent" />
                <DragRing cx={BX + BW} cy={BY - hpx} r={12} />
            </g>
            <Buddy x={255} y={300} mood={mood} scale={0.6} />
        </svg>
    );
}
