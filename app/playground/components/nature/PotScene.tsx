"use client";

import type { Light, PotSetting, PotStatus, Water } from "../../nature-lab/nature";

const SOIL_Y = 186;

function Sky({ light }: { light: Light }) {
    if (light === 2)
        return (
            <g>
                <rect x="0" y="0" width="200" height="260" fill="#e0f2fe" />
                <circle cx="165" cy="34" r="17" fill="#facc15" />
                {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
                    <line key={a} x1={165 + 22 * Math.cos((a * Math.PI) / 180)} y1={34 + 22 * Math.sin((a * Math.PI) / 180)} x2={165 + 30 * Math.cos((a * Math.PI) / 180)} y2={34 + 30 * Math.sin((a * Math.PI) / 180)} stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" />
                ))}
            </g>
        );
    if (light === 1)
        return (
            <g>
                <rect x="0" y="0" width="200" height="260" fill="#e2e8f0" />
                <circle cx="168" cy="30" r="12" fill="#fde68a" />
                <ellipse cx="150" cy="40" rx="30" ry="13" fill="#94a3b8" />
                <ellipse cx="170" cy="32" rx="20" ry="11" fill="#94a3b8" />
            </g>
        );
    return (
        <g>
            <rect x="0" y="0" width="200" height="260" fill="#1e293b" />
            <circle cx="165" cy="34" r="14" fill="#e2e8f0" />
            <circle cx="171" cy="30" r="12" fill="#1e293b" />
            <circle cx="30" cy="40" r="1.8" fill="#e2e8f0" />
            <circle cx="70" cy="20" r="1.5" fill="#e2e8f0" />
            <circle cx="110" cy="50" r="1.8" fill="#e2e8f0" />
        </g>
    );
}

function Leaf({ x, y, side, size, fill, droop }: { x: number; y: number; side: 1 | -1; size: number; fill: string; droop: boolean }) {
    const angle = droop ? side * 70 : side * -35;
    return <ellipse cx={x + side * size * 0.9} cy={y} rx={size} ry={size * 0.45} fill={fill} stroke="#14532d" strokeWidth="1.2" transform={`rotate(${angle} ${x} ${y})`} />;
}

/** One pot with a plant. status null = a fresh seedling before the test. */
export function PotScene({ setting, height, status, day }: { setting: PotSetting; height: number; status: PotStatus | null; day: number }) {
    const px = 18 + height * 10;
    const top = SOIL_Y - px;
    const look = status ?? "healthy";
    const stemColour = look === "dark" ? "#d9f99d" : look === "drowned" ? "#ca8a04" : look === "thirsty" ? "#a3a380" : "#16a34a";
    const stemW = look === "healthy" ? 6 : look === "weak" ? 4.5 : 3;
    const leafFill = { healthy: "#22c55e", weak: "#86efac", dark: "#ecfccb", thirsty: "#b5b27b", drowned: "#facc15" }[look];
    const leafSize = look === "healthy" ? 17 : look === "weak" ? 11 : 9;
    const droop = look === "thirsty" || look === "drowned";
    const pairs = Math.max(1, Math.floor((px - 10) / 28) + 1);
    const stem = droop ? `M100 ${SOIL_Y} L100 ${top + 8} Q100 ${top - 4} 116 ${top + 6}` : look === "dark" ? `M100 ${SOIL_Y} Q92 ${SOIL_Y - px / 2} 104 ${top}` : `M100 ${SOIL_Y} L100 ${top}`;
    return (
        <svg viewBox="0 0 200 260" className="w-full rounded-2xl" role="img" aria-label={`Pot with a plant, day ${day}${status ? `: ${status}` : ""}`}>
            <Sky light={setting.light} />
            {/* water coming in */}
            {setting.water > 0 && setting.water < 3 && (
                <g stroke="#38bdf8" strokeWidth="3" strokeLinecap="round">
                    {(setting.water === 1 ? [70] : [60, 85, 115, 140]).map((x, i) => (
                        <line key={x} x1={x} y1={96 + (i % 2) * 8} x2={x - 3} y2={110 + (i % 2) * 8} />
                    ))}
                </g>
            )}
            {/* plant */}
            <path d={stem} fill="none" stroke={stemColour} strokeWidth={stemW} strokeLinecap="round" />
            {Array.from({ length: pairs }, (_, i) => {
                const y = top + 10 + i * 28;
                if (y > SOIL_Y - 12) return null;
                return (
                    <g key={i}>
                        <Leaf x={100} y={y} side={-1} size={leafSize} fill={leafFill} droop={droop} />
                        <Leaf x={100} y={y} side={1} size={leafSize} fill={leafFill} droop={droop} />
                    </g>
                );
            })}
            {look === "healthy" && height >= 8 && (
                <g>
                    {[0, 72, 144, 216, 288].map((a) => (
                        <circle key={a} cx={100 + 9 * Math.cos((a * Math.PI) / 180)} cy={top - 4 + 9 * Math.sin((a * Math.PI) / 180)} r="6" fill="#f472b6" />
                    ))}
                    <circle cx="100" cy={top - 4} r="5" fill="#facc15" />
                </g>
            )}
            {/* pot */}
            <path d="M58 200 L70 250 L130 250 L142 200 Z" fill="#c2410c" stroke="#7c2d12" strokeWidth="2" />
            <rect x="50" y="184" width="100" height="18" rx="5" fill="#ea580c" stroke="#7c2d12" strokeWidth="2" />
            <rect x="56" y="184" width="88" height="6" rx="3" fill={setting.water === 3 ? "#38bdf8" : "#78350f"} />
            {setting.water === 3 && (
                <g fill="none" stroke="#e0f2fe" strokeWidth="1.6">
                    <circle cx="70" cy="182" r="3" />
                    <circle cx="128" cy="181" r="2.4" />
                    <circle cx="112" cy="178" r="1.8" />
                </g>
            )}
        </svg>
    );
}

export const LIGHT_ICONS: Record<Light, string> = { 0: "🌑", 1: "🌥️", 2: "☀️" };
export const WATER_ICONS: Record<Water, string> = { 0: "🚫", 1: "💧", 2: "💦", 3: "🌊" };
