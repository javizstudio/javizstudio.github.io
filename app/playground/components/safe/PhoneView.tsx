"use client";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0"];

/** A pretend phone drawn in SVG. It only reports key presses. It never calls anyone. */
export function PhoneView({ digits, status, disabled = false, onKey, onCall }: { digits: string; status: string; disabled?: boolean; onKey: (k: string) => void; onCall: () => void }) {
    const press = (fn: () => void) => ({
        role: "button" as const,
        tabIndex: disabled ? -1 : 0,
        onClick: () => {
            if (!disabled) fn();
        },
        onKeyDown: (e: React.KeyboardEvent) => {
            if (!disabled && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                fn();
            }
        },
    });
    return (
        <svg viewBox="0 0 240 424" className="mx-auto w-full max-w-[260px] touch-manipulation select-none" role="group" aria-label="A pretend phone. It does not call anyone.">
            <rect width="240" height="424" rx="28" fill="#1e293b" />
            <rect x="52" y="10" width="136" height="20" rx="10" fill="#facc15" />
            <text x="120" y="24.5" textAnchor="middle" fontSize="11" fontWeight="800" fill="#422006">
                PRETEND PHONE
            </text>
            <rect x="16" y="40" width="208" height="76" rx="12" fill="#dcfce7" />
            <text x="120" y="82" textAnchor="middle" fontSize="38" fontWeight="800" fontFamily="monospace" fill="#14532d">
                {digits || "_ _ _"}
            </text>
            <text x="120" y="104" textAnchor="middle" fontSize="11" fontWeight="700" fill="#166534">
                {status}
            </text>
            {KEYS.map((k, i) => {
                const col = i % 3;
                const row = Math.floor(i / 3);
                const x = 22 + col * 68;
                const y = 128 + row * 56;
                return (
                    <g key={k} {...press(() => onKey(k))} aria-label={k === "del" ? "Delete" : `Number ${k}`} className="cursor-pointer outline-none focus-visible:opacity-80">
                        <rect x={x} y={y} width="60" height="48" rx="12" fill={k === "del" ? "#475569" : "#334155"} />
                        <text x={x + 30} y={y + 32} textAnchor="middle" fontSize={k === "del" ? 15 : 24} fontWeight="700" fill="#f8fafc">
                            {k === "del" ? "Delete" : k}
                        </text>
                    </g>
                );
            })}
            <g {...press(onCall)} aria-label="Call (pretend)" className="cursor-pointer outline-none focus-visible:opacity-80">
                <rect x="22" y="360" width="196" height="50" rx="14" fill="#22c55e" />
                <path d="M84 374 q-6 3 -2 12 q8 14 22 20 q6 -2 4 -8 l-6 -5 l-5 3 q-6 -4 -10 -10 l3 -5 l-4 -6Z" fill="#052e16" />
                <text x="140" y="392" textAnchor="middle" fontSize="20" fontWeight="800" fill="#052e16">
                    Call
                </text>
            </g>
        </svg>
    );
}
