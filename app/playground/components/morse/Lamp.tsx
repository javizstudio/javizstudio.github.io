"use client";

/** A light that blinks with the Morse signal. Works without sound. */
export default function Lamp({ lit, size = 96, label = "Light" }: { lit: boolean; size?: number; label?: string }) {
    return (
        <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`${label} is ${lit ? "on" : "off"}`} className="shrink-0">
            <circle cx={50} cy={50} r={44} fill={lit ? "#fde68a" : "#1e293b"} opacity={lit ? 0.35 : 0} style={{ transition: "opacity 30ms" }} />
            <circle cx={50} cy={50} r={30} fill={lit ? "#fbbf24" : "#334155"} stroke={lit ? "#fef3c7" : "#475569"} strokeWidth={4} />
            <circle cx={42} cy={42} r={8} fill="#ffffff" opacity={lit ? 0.7 : 0.12} />
        </svg>
    );
}
