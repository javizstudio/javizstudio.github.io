"use client";

import type { Spot } from "../../stay-safe/activities";

export const HAZARD_W = 400;
export const HAZARD_H = 260;

function Steam({ x, y }: { x: number; y: number }) {
    return <path d={`M${x} ${y} q-5 -6 0 -12 t0 -12 M${x + 8} ${y + 2} q-5 -6 0 -12 t0 -12`} stroke="#94a3b8" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.8" />;
}

/** One object in a picture. (x, y) is the middle of the object. */
function Thing({ kind, x, y }: { kind: string; x: number; y: number }) {
    const t = `translate(${x} ${y})`;
    switch (kind) {
        case "pan":
            return (
                <g transform={t}>
                    <rect x="-24" y="-8" width="40" height="16" rx="5" fill="#374151" />
                    <rect x="14" y="-3" width="28" height="7" rx="3" fill="#1f2937" transform="rotate(14 14 0)" />
                    <ellipse cx="-4" cy="-8" rx="19" ry="3" fill="#9ca3af" />
                    <Steam x={-10} y={-14} />
                </g>
            );
        case "kettle":
            return (
                <g transform={t}>
                    <path d="M-15 14 L-12 -10 Q0 -17 12 -10 L15 14Z" fill="#cbd5e1" />
                    <path d="M12 -2 L24 -12 L22 -4Z" fill="#cbd5e1" />
                    <path d="M-12 -8 Q-24 0 -12 10" stroke="#475569" strokeWidth="4" fill="none" />
                    <rect x="-4" y="-16" width="8" height="5" rx="2" fill="#475569" />
                    <Steam x={26} y={-14} />
                </g>
            );
        case "spray":
            return (
                <g transform={t}>
                    <rect x="-8" y="-6" width="16" height="22" rx="4" fill="#38bdf8" />
                    <rect x="-5" y="1" width="10" height="8" rx="2" fill="#f8fafc" />
                    <rect x="-5" y="-14" width="10" height="8" rx="2" fill="#0f766e" />
                    <rect x="2" y="-13" width="9" height="3" rx="1.5" fill="#0f766e" />
                </g>
            );
        case "pills":
            return (
                <g transform={t}>
                    <rect x="-7" y="-9" width="14" height="19" rx="3" fill="#f97316" />
                    <rect x="-8" y="-13" width="16" height="6" rx="2" fill="#f8fafc" />
                    <rect x="-5" y="-3" width="10" height="7" rx="1" fill="#fff7ed" />
                </g>
            );
        case "fruit":
            return (
                <g transform={t}>
                    <circle cx="-8" cy="-4" r="7" fill="#ef4444" />
                    <circle cx="6" cy="-6" r="7" fill="#facc15" />
                    <circle cx="0" cy="-10" r="6" fill="#22c55e" />
                    <path d="M-20 -2 H20 Q18 12 0 12 Q-18 12 -20 -2Z" fill="#fb923c" />
                </g>
            );
        case "teddy":
            return (
                <g transform={t}>
                    <circle cx="-8" cy="-12" r="5" fill="#a16207" />
                    <circle cx="8" cy="-12" r="5" fill="#a16207" />
                    <circle cx="0" cy="-6" r="10" fill="#ca8a04" />
                    <ellipse cx="0" cy="14" rx="11" ry="12" fill="#ca8a04" />
                    <circle cx="-3.5" cy="-8" r="1.3" fill="#0f172a" />
                    <circle cx="3.5" cy="-8" r="1.3" fill="#0f172a" />
                    <ellipse cx="0" cy="-3" rx="3.5" ry="2.6" fill="#fde68a" />
                </g>
            );
        case "cupboard":
            return (
                <g transform={t}>
                    <rect x="-38" y="-24" width="76" height="48" rx="3" fill="#d6a95b" stroke="#a16207" strokeWidth="2" />
                    <path d="M0 -24 V24" stroke="#a16207" strokeWidth="2" />
                    <circle cx="-6" cy="0" r="2.5" fill="#78350f" />
                    <circle cx="6" cy="0" r="2.5" fill="#78350f" />
                </g>
            );
        case "cat":
            return (
                <g transform={t}>
                    <ellipse cx="0" cy="6" rx="20" ry="12" fill="#fb923c" />
                    <circle cx="-16" cy="-4" r="9" fill="#fb923c" />
                    <path d="M-23 -10 L-21 -19 L-16 -12Z M-9 -10 L-11 -19 L-16 -12Z" fill="#fb923c" />
                    <path d="M18 8 Q34 4 28 -8" stroke="#fb923c" strokeWidth="5" fill="none" strokeLinecap="round" />
                    <circle cx="-19" cy="-5" r="1.4" fill="#0f172a" />
                    <circle cx="-13" cy="-5" r="1.4" fill="#0f172a" />
                </g>
            );
        case "clock":
            return (
                <g transform={t}>
                    <circle r="16" fill="#f8fafc" stroke="#475569" strokeWidth="3" />
                    <path d="M0 0 V-10 M0 0 L7 4" stroke="#0f172a" strokeWidth="2" strokeLinecap="round" />
                </g>
            );
        case "stairs":
            return (
                <g transform={t}>
                    <path d="M-40 40 V30 H-26 V18 H-12 V6 H2 V-6 H16 V-18 H44 V40Z" fill="#a16207" />
                    <path d="M-40 30 H-26 M-26 18 H-12 M-12 6 H2 M2 -6 H16" stroke="#78350f" strokeWidth="2" />
                    <circle cx="26" cy="-30" r="8" fill="#fcd9b6" />
                    <rect x="19" y="-24" width="14" height="10" rx="4" fill="#fda4af" />
                    <circle cx="23.5" cy="-31" r="1.2" fill="#0f172a" />
                    <circle cx="28.5" cy="-31" r="1.2" fill="#0f172a" />
                </g>
            );
        case "beads":
            return (
                <g transform={t}>
                    <circle cx="-10" cy="-4" r="4" fill="#ef4444" />
                    <circle cx="2" cy="6" r="4" fill="#3b82f6" />
                    <circle cx="10" cy="-6" r="4" fill="#22c55e" />
                    <circle cx="-4" cy="8" r="3.5" fill="#facc15" />
                    <circle cx="14" cy="6" r="3.5" fill="#a855f7" />
                    <circle cx="-14" cy="6" r="3" fill="#fb923c" />
                </g>
            );
        case "socket":
            return (
                <g transform={t}>
                    <rect x="-12" y="-14" width="24" height="28" rx="4" fill="#f1f5f9" stroke="#94a3b8" strokeWidth="2" />
                    <rect x="-6" y="-8" width="4" height="7" fill="#475569" />
                    <rect x="2" y="-8" width="4" height="7" fill="#475569" />
                    <rect x="-1.5" y="4" width="3" height="6" fill="#475569" />
                    <path d="M4 -4 L16 -16" stroke="#9ca3af" strokeWidth="3" strokeLinecap="round" />
                </g>
            );
        case "heater":
            return (
                <g transform={t}>
                    <rect x="-24" y="-12" width="48" height="28" rx="4" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2" />
                    <path d="M-16 -10 V14 M-8 -10 V14 M0 -10 V14 M8 -10 V14 M16 -10 V14" stroke="#cbd5e1" strokeWidth="3" />
                    <path d="M-20 -12 Q0 -26 20 -12 L20 -4 Q0 -14 -20 -4Z" fill="#60a5fa" />
                </g>
            );
        case "sofa":
            return (
                <g transform={t}>
                    <rect x="-36" y="-22" width="72" height="26" rx="10" fill="#fb7185" />
                    <rect x="-40" y="-8" width="80" height="26" rx="8" fill="#f43f5e" />
                    <rect x="-34" y="-6" width="68" height="14" rx="6" fill="#fda4af" />
                </g>
            );
        case "books":
            return (
                <g transform={t}>
                    <rect x="-28" y="-22" width="56" height="44" rx="2" fill="#d6a95b" stroke="#a16207" strokeWidth="2" />
                    <path d="M-28 0 H28" stroke="#a16207" strokeWidth="2" />
                    {[-22, -14, -6, 2, 10, 18].map((bx, i) => (
                        <rect key={bx} x={bx} y={-19} width="6" height="16" fill={["#ef4444", "#3b82f6", "#22c55e", "#facc15", "#a855f7", "#14b8a6"][i]} />
                    ))}
                    {[-22, -14, -6, 2, 10, 18].map((bx, i) => (
                        <rect key={bx} x={bx} y={3} width="6" height="16" fill={["#14b8a6", "#f97316", "#3b82f6", "#ef4444", "#22c55e", "#facc15"][i]} />
                    ))}
                </g>
            );
        case "frame":
            return (
                <g transform={t}>
                    <rect x="-14" y="-12" width="28" height="24" fill="#fef3c7" stroke="#92400e" strokeWidth="3" />
                    <circle cx="-3" cy="-3" r="4" fill="#facc15" />
                    <path d="M-10 9 L-2 1 L4 6 L10 -1 V9Z" fill="#4ade80" />
                </g>
            );
        case "toybox":
            return (
                <g transform={t}>
                    <rect x="-22" y="-6" width="44" height="20" rx="3" fill="#f59e0b" />
                    <rect x="-24" y="-14" width="48" height="9" rx="3" fill="#d97706" />
                    <circle cx="0" cy="3" r="3" fill="#fef3c7" />
                </g>
            );
        default:
            return null;
    }
}

function Kitchen() {
    return (
        <>
            <rect width={HAZARD_W} height="170" fill="#fef9c3" />
            <rect y="170" width={HAZARD_W} height="90" fill="#d9b98a" />
            <rect x="14" y="150" width="372" height="8" rx="2" fill="#e2e8f0" />
            <rect x="14" y="158" width="372" height="50" fill="#b7791f" />
            <path d="M104 158 V208 M200 158 V208" stroke="#92400e" strokeWidth="2" />
            <rect x="250" y="140" width="100" height="12" rx="3" fill="#1f2937" />
            <rect x="250" y="152" width="100" height="56" fill="#64748b" />
            <circle cx="268" cy="164" r="4" fill="#e2e8f0" />
            <circle cx="300" cy="164" r="4" fill="#e2e8f0" />
            <circle cx="332" cy="164" r="4" fill="#e2e8f0" />
            <rect x="314" y="226" width="56" height="8" rx="3" fill="#92400e" />
            <rect x="320" y="234" width="6" height="18" fill="#92400e" />
            <rect x="358" y="234" width="6" height="18" fill="#92400e" />
        </>
    );
}

function Living() {
    return (
        <>
            <rect width={HAZARD_W} height="172" fill="#e0f2fe" />
            <rect y="172" width={HAZARD_W} height="88" fill="#d9b98a" />
            <ellipse cx="140" cy="230" rx="120" ry="20" fill="#c4b5fd" opacity="0.6" />
            <rect x="280" y="40" width="110" height="132" fill="#bfdbfe" opacity="0.55" />
        </>
    );
}

export function HazardScene({ scene, spots, found, wrong, onTap }: { scene: "kitchen" | "living"; spots: Spot[]; found: string[]; wrong: string | null; onTap: (id: string) => void }) {
    return (
        <svg viewBox={`0 0 ${HAZARD_W} ${HAZARD_H}`} className="w-full touch-manipulation rounded-2xl" role="group" aria-label={scene === "kitchen" ? "A kitchen picture" : "A living room picture"}>
            {scene === "kitchen" ? <Kitchen /> : <Living />}
            {spots.map((s) => (
                <Thing key={s.id} kind={s.thing} x={s.x} y={s.y} />
            ))}
            {spots.map((s) => {
                const isFound = found.includes(s.id);
                const isWrong = wrong === s.id;
                return (
                    <g key={`hit-${s.id}`}>
                        {(isFound || isWrong) && <circle cx={s.x} cy={s.y} r={s.r} fill="none" stroke={isFound ? "#16a34a" : "#f59e0b"} strokeWidth="4" strokeDasharray={isFound ? undefined : "6 4"} />}
                        {isFound && (
                            <g transform={`translate(${s.x + s.r * 0.7} ${s.y - s.r * 0.7})`}>
                                <circle r="9" fill="#16a34a" />
                                <path d="M-4 0 L-1 3 L5 -3" stroke="#ffffff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
                            </g>
                        )}
                        <circle
                            cx={s.x}
                            cy={s.y}
                            r={s.r}
                            fill="transparent"
                            className="cursor-pointer outline-none focus-visible:stroke-[#2563eb] focus-visible:stroke-[3]"
                            tabIndex={0}
                            role="button"
                            aria-label={s.label}
                            onClick={() => onTap(s.id)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    onTap(s.id);
                                }
                            }}
                        />
                    </g>
                );
            })}
        </svg>
    );
}
