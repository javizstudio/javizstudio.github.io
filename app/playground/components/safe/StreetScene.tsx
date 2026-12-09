"use client";

import { CAR_LEN, CROSS_W, carFrom, pedSignal, type Car, type Traffic } from "../../stay-safe/road";
import type { Side } from "../../stay-safe/countries";
import { Kid } from "./Guide";

export const STREET_W = 480;
export const STREET_H = 280;
const CX = 240; // the crossing is in the middle
const S = 6; // pixels per metre along the road
const NEAR_Y = 172;
const FAR_Y = 132;
const KERB_Y = 228;
const BACK_Y = 266;
const FAR_KERB_Y = 98;
const CAR_COLOURS = ["#ef4444", "#3b82f6", "#f59e0b", "#22c55e", "#a855f7", "#14b8a6"];

function CarShape({ x, y, dir, colour }: { x: number; y: number; dir: 1 | -1; colour: string }) {
    const L = CAR_LEN * S * 1.4;
    return (
        <g transform={`translate(${x} ${y}) scale(${dir} 1)`}>
            <ellipse cx={-L / 2} cy="12" rx={L / 2} ry="3" fill="#0f172a" opacity="0.18" />
            <rect x={-L} y="-10" width={L} height="18" rx="6" fill={colour} />
            <path d={`M${-L * 0.72} -10 L${-L * 0.62} -19 H${-L * 0.28} L${-L * 0.16} -10Z`} fill={colour} />
            <path d={`M${-L * 0.66} -11 L${-L * 0.59} -17 H${-L * 0.4} V-11Z M${-L * 0.36} -11 V-17 H${-L * 0.3} L${-L * 0.2} -11Z`} fill="#dbeafe" />
            <circle cx={-L * 0.76} cy="8" r="4.5" fill="#1f2937" />
            <circle cx={-L * 0.24} cy="8" r="4.5" fill="#1f2937" />
            <circle cx="-2" cy="-3" r="2.2" fill="#fef08a" />
        </g>
    );
}

function carX(c: Car, side: Side): { x: number; dir: 1 | -1 } {
    const fromRight = carFrom(c.lane, side) === "right";
    if (fromRight) return { x: CX + (CROSS_W / 2) * S - c.p * S, dir: -1 };
    return { x: CX - (CROSS_W / 2) * S + c.p * S, dir: 1 };
}

function PedLight({ x, y, signal }: { x: number; y: number; signal: "stop" | "walk" | "flash" }) {
    const green = signal === "walk" || signal === "flash";
    return (
        <g>
            <rect x={x - 2} y={y} width="4" height="40" fill="#64748b" />
            <rect x={x - 14} y={y - 46} width="28" height="48" rx="6" fill="#1f2937" />
            {/* red person */}
            <g opacity={green ? 0.2 : 1} fill="#ef4444">
                <circle cx={x} cy={y - 36} r="3.2" />
                <rect x={x - 4} y={y - 32} width="8" height="12" rx="2" />
            </g>
            {/* green person */}
            <g opacity={signal === "walk" ? 1 : signal === "flash" ? 0.6 : 0.2} fill="#22c55e">
                <circle cx={x} cy={y - 14} r="3.2" />
                <path d={`M${x - 4} ${y - 10} h8 l2 10 h-3 l-3 -5 l-3 5 h-3Z`} />
            </g>
        </g>
    );
}

function CarLight({ x, y, red }: { x: number; y: number; red: boolean }) {
    return (
        <g>
            <rect x={x - 2} y={y} width="4" height="26" fill="#64748b" />
            <rect x={x - 8} y={y - 40} width="16" height="42" rx="5" fill="#1f2937" />
            <circle cx={x} cy={y - 31} r="4.5" fill={red ? "#ef4444" : "#4b1d1d"} />
            <circle cx={x} cy={y - 20} r="4.5" fill="#4a3b12" />
            <circle cx={x} cy={y - 9} r="4.5" fill={red ? "#14301d" : "#22c55e"} />
        </g>
    );
}

export function StreetScene({
    traffic,
    side,
    walk,
    look,
    atKerb,
    vest = false,
}: {
    traffic: Traffic;
    side: Side;
    walk: number | null; // 0 to 1 while crossing, null when waiting
    look: "up" | "left" | "right";
    atKerb: boolean;
    vest?: boolean;
}) {
    const lights = traffic.mode === "lights";
    const kidY = walk === null ? (atKerb ? KERB_Y : BACK_Y) : KERB_Y + (FAR_KERB_Y - KERB_Y) * walk;
    const kidX = CX - 6;
    const fan = look === "left" ? "M234 188 L8 112 L8 188Z" : look === "right" ? "M234 188 L472 112 L472 188Z" : "";
    return (
        <svg viewBox={`0 0 ${STREET_W} ${STREET_H}`} className="w-full rounded-2xl" role="img" aria-label="A street with a crossing and cars">
            <rect width={STREET_W} height="70" fill="#bae6fd" />
            <circle cx="420" cy="34" r="18" fill="#fde68a" />
            <g fill="#fca5a5">
                <rect x="20" y="22" width="70" height="52" rx="3" />
                <rect x="120" y="10" width="56" height="64" rx="3" fill="#fcd34d" />
                <rect x="210" y="26" width="64" height="48" rx="3" fill="#a5b4fc" />
                <rect x="300" y="14" width="60" height="60" rx="3" fill="#86efac" />
            </g>
            <g fill="#f8fafc" opacity="0.9">
                <rect x="32" y="34" width="12" height="12" />
                <rect x="60" y="34" width="12" height="12" />
                <rect x="134" y="26" width="12" height="12" />
                <rect x="156" y="26" width="12" height="12" />
                <rect x="224" y="38" width="12" height="12" />
                <rect x="314" y="28" width="12" height="12" />
                <rect x="336" y="28" width="12" height="12" />
            </g>
            <rect y="70" width={STREET_W} height="42" fill="#d6d3d1" />
            <rect y="108" width={STREET_W} height="82" fill="#475569" />
            <path d="M0 150 H480" stroke="#e2e8f0" strokeWidth="2" strokeDasharray="14 12" />
            <rect y="190" width={STREET_W} height="90" fill="#d6d3d1" />
            <rect y="188" width={STREET_W} height="4" fill="#a8a29e" />
            <rect y="108" width={STREET_W} height="4" fill="#a8a29e" />
            {/* the crossing */}
            {Array.from({ length: 7 }, (_, i) => (
                <rect key={i} x={CX - 17} y={112 + i * 11.4} width="34" height="7" fill="#f8fafc" />
            ))}
            {fan && <path d={fan} fill="#fde047" opacity="0.28" />}
            {lights && <PedLight x={CX + 46} y={246} signal={pedSignal(traffic)} />}
            {lights && <CarLight x={CX - 56} y={104} red={traffic.carRed} />}
            {/* cars */}
            {traffic.cars.map((c) => {
                const { x, dir } = carX(c, side);
                return <CarShape key={c.id} x={x} y={c.lane === "near" ? NEAR_Y : FAR_Y} dir={dir} colour={CAR_COLOURS[c.hue % CAR_COLOURS.length]} />;
            })}
            <Kid x={kidX} y={kidY} scale={walk === null ? 1.25 : 1.05} look={look} vest={vest} />
        </svg>
    );
}
