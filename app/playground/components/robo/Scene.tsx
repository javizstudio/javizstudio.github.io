"use client";

import type { Dir, StepKind, World } from "../../robo-lights/engine";

export const TW = 64;
export const TH = 32;
export const HH = 20;

const TOP = ["", "#bbf7d0", "#a5f3fc", "#ddd6fe", "#fbcfe8", "#fde68a"];
const LEFT = ["", "#4ade80", "#22d3ee", "#a78bfa", "#f472b6", "#fbbf24"];
const RIGHT = ["", "#22c55e", "#06b6d4", "#8b5cf6", "#ec4899", "#f59e0b"];

/** Screen offset of one step in each direction (north, east, south, west) on the iso grid. */
const UNIT: [number, number][] = [
    [TW / 4, -TH / 4],
    [TW / 4, TH / 4],
    [-TW / 4, TH / 4],
    [-TW / 4, -TH / 4],
];

export function project(x: number, y: number, height: number): [number, number] {
    return [((x - y) * TW) / 2, ((x + y) * TH) / 2 - height * HH];
}

export function sceneBox(world: World) {
    const maxH = Math.max(1, ...world.height.flat());
    const minX = (-(world.h - 1) * TW) / 2 - TW / 2 - 6;
    const maxX = ((world.w - 1) * TW) / 2 + TW / 2 + 6;
    const minY = -maxH * HH - TH / 2 - 62;
    const maxY = ((world.w + world.h - 2) * TH) / 2 + TH / 2 + 14;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function Bulb({ on }: { on: boolean }) {
    return (
        <g>
            <ellipse cx={0} cy={0} rx={15} ry={7.5} fill={on ? "#fef08a" : "#1e3a8a"} stroke={on ? "#facc15" : "#1d4ed8"} strokeWidth={2} />
            {on && <circle cx={0} cy={-9} r={20} fill="#fef08a" opacity={0.45} />}
            <circle cx={0} cy={-9} r={8} fill={on ? "#fde047" : "#2563eb"} stroke={on ? "#eab308" : "#1e40af"} strokeWidth={2} />
            <circle cx={-2.5} cy={-11.5} r={2.6} fill={on ? "#fffbeb" : "#93c5fd"} />
            {on && [0, 1, 2, 3, 4, 5, 6, 7].map((i) => <line key={i} x1={Math.cos((i * Math.PI) / 4) * 12} y1={-9 + Math.sin((i * Math.PI) / 4) * 12} x2={Math.cos((i * Math.PI) / 4) * 17} y2={-9 + Math.sin((i * Math.PI) / 4) * 17} stroke="#facc15" strokeWidth={2.4} strokeLinecap="round" />)}
        </g>
    );
}

/** The robot, drawn with its feet at (0, 0). Eyes show for the two directions that face the player. */
export function RobotSprite({ dir }: { dir: Dir }) {
    const [ux, uy] = UNIT[dir];
    const [sx, sy] = UNIT[(dir + 1) % 4];
    const tip = [ux * 1.2, uy * 1.2];
    const b1 = [ux * 0.4 + sx * 0.4, uy * 0.4 + sy * 0.4];
    const b2 = [ux * 0.4 - sx * 0.4, uy * 0.4 - sy * 0.4];
    const front = dir === 1 || dir === 2;
    const shift = dir === 1 || dir === 0 ? 4.5 : -4.5;
    return (
        <g>
            <ellipse cx={0} cy={1} rx={17} ry={8} fill="#0f172a" opacity={0.28} />
            <polygon points={`${tip[0]},${tip[1]} ${b1[0]},${b1[1]} ${b2[0]},${b2[1]}`} fill="#f43f5e" stroke="#9f1239" strokeWidth={1.5} strokeLinejoin="round" />
            <rect x={-10} y={-24} width={20} height={20} rx={5} fill="#0ea5e9" stroke="#075985" strokeWidth={2} />
            <rect x={-6} y={-19} width={12} height={4} rx={2} fill="#bae6fd" />
            <rect x={-14} y={-48} width={28} height={25} rx={9} fill="#38bdf8" stroke="#075985" strokeWidth={2.4} />
            <line x1={0} y1={-48} x2={0} y2={-56} stroke="#075985" strokeWidth={2.4} strokeLinecap="round" />
            <circle cx={0} cy={-58} r={3.8} fill="#fb923c" stroke="#9a3412" strokeWidth={1.6} />
            {front ? (
                <g transform={`translate(${shift},0)`}>
                    <circle cx={-5.5} cy={-36} r={4.4} fill="#fff" stroke="#075985" strokeWidth={1.4} />
                    <circle cx={5.5} cy={-36} r={4.4} fill="#fff" stroke="#075985" strokeWidth={1.4} />
                    <circle cx={-5.5 + shift * 0.22} cy={-36} r={2} fill="#0f172a" />
                    <circle cx={5.5 + shift * 0.22} cy={-36} r={2} fill="#0f172a" />
                    <path d="M -4 -29 Q 0 -26 4 -29" fill="none" stroke="#075985" strokeWidth={1.8} strokeLinecap="round" />
                </g>
            ) : (
                <g transform={`translate(${shift},0)`}>
                    <rect x={-8} y={-40} width={16} height={7} rx={3} fill="#0369a1" opacity={0.55} />
                </g>
            )}
        </g>
    );
}

export type SceneAnim = { kind: StepKind | null; key: number };

export function Scene({
    world,
    robot,
    bulbs,
    anim,
    ms,
    cheer = false,
}: {
    world: World;
    robot: { x: number; y: number; dir: Dir };
    bulbs: boolean[];
    anim: SceneAnim;
    ms: number;
    cheer?: boolean;
}) {
    const box = sceneBox(world);
    const cells: { x: number; y: number; h: number }[] = [];
    for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) if (world.height[y][x]) cells.push({ x, y, h: world.height[y][x] });
    cells.sort((a, b) => a.x + a.y - (b.x + b.y) || a.h - b.h);
    const here = world.height[robot.y]?.[robot.x] ?? 1;
    const [rx, ry] = project(robot.x, robot.y, here);
    const hop = anim.kind === "jump";
    const bump = anim.kind === "bump";
    return (
        <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="w-full select-none" role="img" aria-label="The robot and the bulbs">
            <style>{`
                @keyframes rl-hop { 0% { transform: translateY(0); } 45% { transform: translateY(-26px); } 100% { transform: translateY(0); } }
                @keyframes rl-bump { 0%,100% { transform: translateX(0) rotate(0); } 20% { transform: translateX(-7px) rotate(-8deg); } 45% { transform: translateX(6px) rotate(7deg); } 70% { transform: translateX(-4px) rotate(-4deg); } }
                @keyframes rl-cheer { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-12px); } }
            `}</style>
            {cells.map(({ x, y, h }) => {
                const [cx, cy] = project(x, y, h);
                const drop = h * HH;
                const bi = world.bulbAt.get(y * world.w + x);
                return (
                    <g key={`${x},${y}`}>
                        <polygon points={`${cx - TW / 2},${cy} ${cx},${cy + TH / 2} ${cx},${cy + TH / 2 + drop} ${cx - TW / 2},${cy + drop}`} fill={LEFT[h]} stroke="#0f172a" strokeOpacity={0.25} strokeWidth={1} />
                        <polygon points={`${cx + TW / 2},${cy} ${cx},${cy + TH / 2} ${cx},${cy + TH / 2 + drop} ${cx + TW / 2},${cy + drop}`} fill={RIGHT[h]} stroke="#0f172a" strokeOpacity={0.25} strokeWidth={1} />
                        <polygon points={`${cx},${cy - TH / 2} ${cx + TW / 2},${cy} ${cx},${cy + TH / 2} ${cx - TW / 2},${cy}`} fill={TOP[h]} stroke="#0f172a" strokeOpacity={0.3} strokeWidth={1.4} strokeLinejoin="round" />
                        {h > 1 && Array.from({ length: h - 1 }, (_, k) => <line key={k} x1={cx - TW / 2} y1={cy + (k + 1) * HH} x2={cx} y2={cy + TH / 2 + (k + 1) * HH} stroke="#0f172a" strokeOpacity={0.18} strokeWidth={1} />)}
                        {h > 1 && Array.from({ length: h - 1 }, (_, k) => <line key={`r${k}`} x1={cx + TW / 2} y1={cy + (k + 1) * HH} x2={cx} y2={cy + TH / 2 + (k + 1) * HH} stroke="#0f172a" strokeOpacity={0.18} strokeWidth={1} />)}
                        {bi !== undefined && (
                            <g transform={`translate(${cx},${cy})`}>
                                <Bulb on={!!bulbs[bi]} />
                            </g>
                        )}
                    </g>
                );
            })}
            <g style={{ transform: `translate(${rx}px, ${ry}px)`, transition: `transform ${Math.round(ms * 0.85)}ms ease-in-out` }}>
                <g key={anim.key} style={hop ? { animation: `rl-hop ${Math.round(ms * 0.85)}ms ease-in-out` } : bump ? { animation: "rl-bump 600ms ease-in-out" } : cheer ? { animation: "rl-cheer 700ms ease-in-out infinite" } : undefined}>
                    <RobotSprite dir={robot.dir} />
                </g>
            </g>
        </svg>
    );
}
