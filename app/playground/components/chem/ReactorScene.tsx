"use client";

import { pretty } from "../../chemistry-lab/engine";

const W = 600;
const H = 300;

function Tube({ x, label, grams, left, max, chosen, color }: { x: number; label: string; grams: number; left: number; max: number; chosen: boolean; color: string }) {
    const top = 70;
    const h = 150;
    const full = (h * grams) / max;
    const rest = (h * Math.max(0, left)) / max;
    return (
        <g>
            <rect x={x} y={top} width={70} height={h} rx={12} fill="#ffffff" stroke={chosen ? "#f97316" : "#1e293b"} strokeWidth={chosen ? 7 : 4} />
            <rect x={x + 5} y={top + h - full} width={60} height={full} rx={8} fill={color} opacity={0.35} />
            <rect x={x + 5} y={top + h - rest} width={60} height={rest} rx={8} fill={color} style={{ transition: "y 1.2s, height 1.2s" }} />
            <text x={x + 35} y={50} fontSize="22" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                {pretty(label)}
            </text>
            <text x={x + 35} y={245} fontSize="15" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                {grams} g
            </text>
        </g>
    );
}

/** Reactor: two reagent tubes pour into a flask. When `run` is true the reagents drop to what is left and the flask fills with product. */
export function ReactorScene({ reagents, product, productGrams, productMax, leftover, run, chosen }: { reagents: { formula: string; grams: number }[]; product: string; productGrams: number; productMax: number; leftover: number[]; run: boolean; chosen: number }) {
    const max = Math.max(...reagents.map((r) => r.grams), 1);
    const colors = ["#38bdf8", "#f472b6"];
    const fh = Math.max(0, Math.min(1, productGrams / productMax)) * 120;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#fff7ed]" role="img" aria-label={`Reactor: ${reagents.map((r) => `${r.grams} g of ${r.formula}`).join(" and ")} make ${product}`}>
            {reagents.map((r, i) => (
                <Tube key={i} x={40 + i * 120} label={r.formula} grams={r.grams} left={run ? leftover[i] : r.grams} max={max} chosen={chosen === i} color={colors[i % 2]} />
            ))}
            <path d="M 285 150 H 345" stroke="#1e293b" strokeWidth={6} strokeLinecap="round" />
            <path d="M 335 138 L 350 150 L 335 162" fill="none" stroke="#1e293b" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
            {/* flask */}
            <path d="M 450 70 H 510 V 130 L 560 220 Q 570 245 545 245 H 415 Q 390 245 400 220 L 450 130 Z" fill="#ffffff" stroke="#1e293b" strokeWidth={4} strokeLinejoin="round" />
            <clipPath id="flask-clip">
                <path d="M 450 70 H 510 V 130 L 560 220 Q 570 245 545 245 H 415 Q 390 245 400 220 L 450 130 Z" />
            </clipPath>
            <g clipPath="url(#flask-clip)">
                <rect x={390} y={245 - fh} width={190} height={fh} fill="#22c55e" opacity={0.85} style={{ transition: "y 1.2s, height 1.2s" }} />
            </g>
            <text x={480} y={50} fontSize="22" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                {pretty(product)}
            </text>
            <text x={480} y={272} fontSize="15" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                {productGrams > 0 ? `${Number(productGrams.toFixed(1))} g` : "? g"}
            </text>
            {run && leftover.some((l) => l > 0.05) && (
                <text x={140} y={285} fontSize="13" textAnchor="middle" fill="#9a3412">
                    {leftover.map((l, i) => (l > 0.05 ? `${Number(l.toFixed(1))} g of ${reagents[i].formula} left` : "")).filter(Boolean).join(", ")}
                </text>
            )}
        </svg>
    );
}
