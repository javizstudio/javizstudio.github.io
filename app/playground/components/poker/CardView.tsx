"use client";

import { RANKS, rankOf, suitOf } from "../../poker-school/cards";

// Suits are drawn as shapes (not text), so they look the same on every device.
const SUIT_PATH = [
    // clubs, diamonds, hearts, spades (each in a 20 x 20 box)
    "M10 1.5a3.6 3.6 0 0 1 2.6 6.1a3.6 3.6 0 1 1-1.4 6.7l1 5.2H7.8l1-5.2a3.6 3.6 0 1 1-1.4-6.7A3.6 3.6 0 0 1 10 1.5z",
    "M10 1L18 10L10 19L2 10Z",
    "M10 18C2 12 1 6.5 4.8 3.8C7.5 2 9.5 3.4 10 5.6C10.5 3.4 12.5 2 15.2 3.8C19 6.5 18 12 10 18Z",
    "M10 1.5C17 8 19 11 16 14C13.5 16 11.5 14.5 10.8 13.5C11 16 11.5 17.5 13 18.5H7C8.5 17.5 9 16 9.2 13.5C8.5 14.5 6.5 16 4 14C1 11 3 8 10 1.5Z",
];
const RED = "#dc2626";
const INK = "#0f172a";

export function SuitShape({ suit, x, y, size }: { suit: number; x: number; y: number; size: number }) {
    const color = suit === 1 || suit === 2 ? RED : INK;
    return (
        <g transform={`translate(${x} ${y}) scale(${size / 20})`}>
            <path d={SUIT_PATH[suit]} fill={color} />
        </g>
    );
}

/** A card drawn inside an SVG, 56 wide and 78 tall, at (x, y) */
export function CardGroup({ card, x = 0, y = 0, faceDown = false, dim = false, ring = false }: { card: number; x?: number; y?: number; faceDown?: boolean; dim?: boolean; ring?: boolean }) {
    const rank = RANKS[rankOf(card)].replace("T", "10");
    const suit = suitOf(card);
    const color = suit === 1 || suit === 2 ? RED : INK;
    return (
        <g transform={`translate(${x} ${y})`} opacity={dim ? 0.45 : 1}>
            <rect width="56" height="78" rx="6" fill={faceDown ? "#1e3a8a" : "#ffffff"} stroke={ring ? "#facc15" : "#0f172a"} strokeWidth={ring ? 3 : 1.2} />
            {faceDown ? (
                <>
                    <rect x="5" y="5" width="46" height="68" rx="4" fill="none" stroke="#93c5fd" strokeWidth="1.5" />
                    <path d="M10 10L46 68M46 10L10 68" stroke="#3b82f6" strokeWidth="1.5" />
                </>
            ) : (
                <>
                    <text x="6" y="22" fontSize={rank.length > 1 ? 18 : 21} fontWeight="700" fontFamily="Arial, Helvetica, sans-serif" fill={color}>
                        {rank}
                    </text>
                    <SuitShape suit={suit} x={6} y={26} size={14} />
                    <SuitShape suit={suit} x={16} y={37} size={34} />
                </>
            )}
        </g>
    );
}

/** One card as its own small image */
export function PlayingCard({ card, faceDown, size = "md", dim, ring, selected, onClick, label }: { card: number; faceDown?: boolean; size?: "xs" | "sm" | "md"; dim?: boolean; ring?: boolean; selected?: boolean; onClick?: () => void; label?: string }) {
    const w = size === "xs" ? "w-8" : size === "sm" ? "w-11" : "w-14";
    const svg = (
        <svg viewBox="-2 -2 60 82" className={`${w} shrink-0`} role="img" aria-label={label ?? (faceDown ? "face-down card" : cardLabel(card))}>
            <CardGroup card={card} faceDown={faceDown} dim={dim} ring={ring || selected} />
        </svg>
    );
    if (!onClick) return svg;
    return (
        <button type="button" onClick={onClick} aria-pressed={selected} aria-label={label} className={`rounded-md transition ${selected ? "-translate-y-1" : "hover:-translate-y-0.5"}`}>
            {svg}
        </button>
    );
}

export const SUIT_NAMES = ["clubs", "diamonds", "hearts", "spades"];
export const cardLabel = (c: number) => `${RANKS[rankOf(c)].replace("T", "10")} of ${SUIT_NAMES[suitOf(c)]}`;
