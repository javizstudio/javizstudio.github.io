"use client";

export type Mood = "happy" | "think" | "cheer";

/** Pip, the friendly owl who guides the child */
export function Pip({ mood = "happy", className = "" }: { mood?: Mood; className?: string }) {
    return (
        <svg viewBox="0 0 100 110" className={className} role="img" aria-label="Pip the owl">
            <ellipse cx="50" cy="104" rx="26" ry="4" fill="#0f172a" opacity="0.12" />
            <ellipse cx="50" cy="62" rx="33" ry="40" fill="#0ea5a4" />
            <ellipse cx="50" cy="72" rx="21" ry="26" fill="#fef3c7" />
            <path d="M30 70q4 6 8 0M42 80q4 6 8 0M54 70q4 6 8 0M50 88q4 6 8 0" stroke="#fcd34d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <path d="M24 30 L32 14 L42 28Z M76 30 L68 14 L58 28Z" fill="#0b8584" />
            <ellipse cx="38" cy="42" rx="12" ry="13" fill="#ffffff" />
            <ellipse cx="62" cy="42" rx="12" ry="13" fill="#ffffff" />
            <circle cx={mood === "think" ? 41 : 39} cy={mood === "think" ? 39 : 43} r="6" fill="#0f172a" />
            <circle cx={mood === "think" ? 65 : 61} cy={mood === "think" ? 39 : 43} r="6" fill="#0f172a" />
            <circle cx={mood === "think" ? 43 : 41} cy={mood === "think" ? 37 : 41} r="2" fill="#ffffff" />
            <circle cx={mood === "think" ? 67 : 63} cy={mood === "think" ? 37 : 41} r="2" fill="#ffffff" />
            <path d="M44 52 L56 52 L50 62Z" fill="#f59e0b" />
            {mood === "cheer" ? (
                <>
                    <path d="M18 60 Q4 40 10 28" stroke="#0b8584" strokeWidth="9" strokeLinecap="round" fill="none" />
                    <path d="M82 60 Q96 40 90 28" stroke="#0b8584" strokeWidth="9" strokeLinecap="round" fill="none" />
                </>
            ) : (
                <>
                    <path d="M18 60 Q10 74 20 86" stroke="#0b8584" strokeWidth="9" strokeLinecap="round" fill="none" />
                    <path d="M82 60 Q90 74 80 86" stroke="#0b8584" strokeWidth="9" strokeLinecap="round" fill="none" />
                </>
            )}
            <path d="M38 100 l-6 6 M38 100 l0 7 M38 100 l6 6 M62 100 l-6 6 M62 100 l0 7 M62 100 l6 6" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
        </svg>
    );
}

/** A simple child figure used in the street and fire scenes. x,y is the feet position. */
export function Kid({ x, y, scale = 1, look = "up", vest = false, helmet = false, lying = false }: { x: number; y: number; scale?: number; look?: "up" | "left" | "right"; vest?: boolean; helmet?: boolean; lying?: boolean }) {
    const dx = look === "left" ? -3 : look === "right" ? 3 : 0;
    if (lying) {
        // crawling low: drawn on hands and knees
        return (
            <g transform={`translate(${x} ${y}) scale(${scale})`}>
                <ellipse cx="0" cy="2" rx="22" ry="3" fill="#0f172a" opacity="0.12" />
                <rect x="-16" y="-20" width="30" height="12" rx="6" fill="#38bdf8" />
                <path d="M-12 -10 L-12 0 M10 -10 L10 0 M-18 -14 L-26 -2" stroke="#fcd9b6" strokeWidth="5" strokeLinecap="round" />
                <circle cx="20" cy="-22" r="9" fill="#fcd9b6" />
                <path d="M12 -27 Q20 -36 28 -27 Q22 -30 12 -27Z" fill="#7c3f1d" />
                <circle cx="23" cy="-23" r="1.6" fill="#0f172a" />
            </g>
        );
    }
    return (
        <g transform={`translate(${x} ${y}) scale(${scale})`}>
            <ellipse cx="0" cy="0" rx="12" ry="3" fill="#0f172a" opacity="0.15" />
            <path d="M-4 -16 L-5 -1 M4 -16 L5 -1" stroke="#1e3a8a" strokeWidth="5" strokeLinecap="round" />
            <rect x="-9" y="-36" width="18" height="21" rx="6" fill={vest ? "#facc15" : "#ef4444"} />
            {vest && <path d="M-9 -28 H9 M-9 -22 H9" stroke="#e5e7eb" strokeWidth="2.2" />}
            <path d="M-9 -33 L-14 -20 M9 -33 L14 -20" stroke="#fcd9b6" strokeWidth="4" strokeLinecap="round" />
            <circle cx={dx} cy="-44" r="9" fill="#fcd9b6" />
            {helmet ? <path d={`M${dx - 10} -44 Q${dx} -60 ${dx + 10} -44Z`} fill="#22c55e" /> : <path d={`M${dx - 9} -46 Q${dx} -58 ${dx + 9} -46 Q${dx} -50 ${dx - 9} -46Z`} fill="#7c3f1d" />}
            <circle cx={dx - 3 + (look === "right" ? 2 : 0)} cy="-43" r="1.4" fill="#0f172a" />
            <circle cx={dx + 3 + (look === "right" ? 2 : 0)} cy="-43" r="1.4" fill="#0f172a" />
        </g>
    );
}
