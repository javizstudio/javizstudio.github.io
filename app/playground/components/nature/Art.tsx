"use client";

import type { Item } from "../../nature-lab/data";

/** Small drawings made in code, for things that have no good emoji. */
export function Glyph({ name }: { name: string }) {
    switch (name) {
        case "tadpole":
            return (
                <g>
                    <path d="M26 24 C34 14 40 34 46 22" fill="none" stroke="#14532d" strokeWidth="5" strokeLinecap="round" />
                    <ellipse cx="18" cy="24" rx="14" ry="10" fill="#166534" />
                    <circle cx="11" cy="20" r="3.4" fill="#fff" />
                    <circle cx="11" cy="20" r="1.6" fill="#0f172a" />
                    <circle cx="22" cy="19" r="1.5" fill="#4ade80" />
                </g>
            );
        case "froglet":
            return (
                <g>
                    <path d="M10 28 C4 30 2 36 4 40" fill="none" stroke="#15803d" strokeWidth="3.4" strokeLinecap="round" />
                    <path d="M34 28 C42 30 44 36 42 40" fill="none" stroke="#15803d" strokeWidth="3.4" strokeLinecap="round" />
                    <path d="M12 32 C6 36 6 42 10 44" fill="none" stroke="#16a34a" strokeWidth="3" strokeLinecap="round" />
                    <ellipse cx="22" cy="28" rx="13" ry="10" fill="#22c55e" />
                    <path d="M33 30 C38 34 42 34 45 32" fill="none" stroke="#14532d" strokeWidth="2.6" strokeLinecap="round" />
                    <circle cx="14" cy="19" r="4.2" fill="#fff" stroke="#15803d" strokeWidth="1.4" />
                    <circle cx="14" cy="19" r="1.9" fill="#0f172a" />
                    <circle cx="26" cy="19" r="4.2" fill="#fff" stroke="#15803d" strokeWidth="1.4" />
                    <circle cx="26" cy="19" r="1.9" fill="#0f172a" />
                </g>
            );
        case "chrysalis":
            return (
                <g>
                    <path d="M4 6 L44 6" stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
                    <path d="M24 6 L24 12" stroke="#4d7c0f" strokeWidth="2" />
                    <path d="M24 11 C14 18 15 36 24 44 C33 36 34 18 24 11 Z" fill="#84cc16" stroke="#3f6212" strokeWidth="2" />
                    <path d="M18 22 C22 24 26 24 30 22 M17 29 C22 32 26 32 31 29" fill="none" stroke="#3f6212" strokeWidth="1.4" />
                    <circle cx="27" cy="18" r="1.6" fill="#facc15" />
                </g>
            );
        case "roots":
            return (
                <g fill="none" strokeLinecap="round">
                    <path d="M24 4 L24 20" stroke="#78350f" strokeWidth="4" />
                    <path d="M24 20 C20 28 14 30 8 44 M24 20 C28 30 34 32 40 44 M24 20 L24 44 M17 30 L6 32 M31 31 L43 30" stroke="#a16207" strokeWidth="3" />
                </g>
            );
        case "stem":
            return (
                <g strokeLinecap="round">
                    <path d="M24 44 L24 6" stroke="#16a34a" strokeWidth="6" />
                    <path d="M24 30 C30 28 34 24 36 18" fill="none" stroke="#16a34a" strokeWidth="3" />
                    <path d="M24 22 C18 20 14 16 12 10" fill="none" stroke="#16a34a" strokeWidth="3" />
                </g>
            );
        default:
            return null;
    }
}

/** An emoji, or a drawing when the art starts with "svg:" */
export function Art({ art, size = 44 }: { art: string; size?: number }) {
    if (art.startsWith("svg:")) {
        return (
            <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0">
                <Glyph name={art.slice(4)} />
            </svg>
        );
    }
    return (
        <span aria-hidden="true" className="shrink-0 leading-none" style={{ fontSize: size * 0.82, width: size, height: size, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
            {art}
        </span>
    );
}

export function ItemLabel({ item, size = 36 }: { item: Item; size?: number }) {
    return (
        <span className="flex items-center gap-2">
            <Art art={item.art} size={size} />
            <span className="text-left text-sm font-bold leading-tight">{item.label}</span>
        </span>
    );
}
