"use client";

import { armMuscles } from "../../body-quest/engine";
import { SCENES, TRACT, type SceneId } from "../../body-quest/levels";

const SKIN = "#fde0bd";
const SKIN_EDGE = "#f0b27a";

function boneProps(on: boolean) {
    return on
        ? { fill: "#fffbeb", stroke: "#78350f", strokeWidth: 2, opacity: 1 }
        : { fill: "none", stroke: "#94a3b8", strokeWidth: 2, strokeDasharray: "4 3", opacity: 0.9 };
}

/** The body outline. Bones light up when they are placed. */
export function BodyScene({ filled, trunkDone = false }: { filled: string[]; trunkDone?: boolean }) {
    const on = (id: string) => filled.includes(id) || (trunkDone && ["skull", "ribs", "spine", "pelvis"].includes(id));
    const ribY = [84, 94, 104, 114, 124];
    return (
        <>
            {/* body */}
            <g fill={SKIN} stroke={SKIN_EDGE} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <circle cx={100} cy={38} r={28} />
                <rect x={92} y={62} width={16} height={16} rx={4} />
                <path d="M66 78 Q100 68 134 78 L138 192 Q100 210 62 192 Z" />
                <line x1={64} y1={90} x2={42} y2={176} strokeWidth={22} />
                <line x1={136} y1={90} x2={158} y2={176} strokeWidth={22} />
                <circle cx={40} cy={186} r={11} />
                <circle cx={160} cy={186} r={11} />
                <line x1={83} y1={200} x2={83} y2={316} strokeWidth={30} />
                <line x1={117} y1={200} x2={117} y2={316} strokeWidth={30} />
                <ellipse cx={80} cy={326} rx={18} ry={8} />
                <ellipse cx={120} cy={326} rx={18} ry={8} />
            </g>
            {/* little face, hidden behind the skull when it is placed */}
            {!on("skull") && (
                <g>
                    <circle cx={90} cy={34} r={3} fill="#334155" />
                    <circle cx={110} cy={34} r={3} fill="#334155" />
                    <path d="M90 46 Q100 54 110 46" fill="none" stroke="#334155" strokeWidth={2} strokeLinecap="round" />
                </g>
            )}
            {/* bones */}
            <g strokeLinecap="round" strokeLinejoin="round">
                <g {...boneProps(on("skull"))}>
                    <circle cx={100} cy={34} r={22} />
                    <rect x={88} y={52} width={24} height={9} rx={3} />
                    {on("skull") && (
                        <>
                            <circle cx={91} cy={34} r={5} fill="#334155" stroke="none" />
                            <circle cx={109} cy={34} r={5} fill="#334155" stroke="none" />
                            <path d="M100 41 L97 47 L103 47 Z" fill="#334155" stroke="none" />
                        </>
                    )}
                </g>
                <g {...boneProps(on("ribs"))} fill="none">
                    {ribY.map((y) => (
                        <g key={y}>
                            <path d={`M100 ${y} Q74 ${y - 6} 72 ${y + 16}`} />
                            <path d={`M100 ${y} Q126 ${y - 6} 128 ${y + 16}`} />
                        </g>
                    ))}
                    <line x1={100} y1={80} x2={100} y2={128} />
                </g>
                <g {...boneProps(on("spine"))}>
                    {[134, 144, 154, 164, 174, 184].map((y) => (
                        <rect key={y} x={94} y={y} width={12} height={8} rx={3} />
                    ))}
                </g>
                <g {...boneProps(on("pelvis"))}>
                    <path d="M72 186 Q100 176 128 186 L126 212 Q100 226 74 212 Z" />
                    <ellipse cx={100} cy={203} rx={10} ry={8} fill="#fde0bd" />
                </g>
                {[1, -1].map((side) => {
                    const x = (dx: number) => 100 + side * dx;
                    return (
                        <g key={side}>
                            <g {...boneProps(on("humerus"))}>
                                <line x1={x(-36)} y1={92} x2={x(-47)} y2={134} strokeWidth={8} />
                                <circle cx={x(-36)} cy={92} r={6} />
                            </g>
                            <g {...boneProps(on("humerus"))} opacity={on("humerus") ? 1 : 0.5}>
                                <line x1={x(-48)} y1={138} x2={x(-58)} y2={176} strokeWidth={6} />
                            </g>
                            <g {...boneProps(on("hand"))}>
                                <circle cx={x(-60)} cy={186} r={9} />
                                {[-6, -2, 2, 6].map((d) => (
                                    <line key={d} x1={x(-60) + d} y1={192} x2={x(-60) + d * 1.3} y2={202} strokeWidth={3} />
                                ))}
                            </g>
                            <g {...boneProps(on("femur"))}>
                                <line x1={x(-17)} y1={204} x2={x(-17)} y2={258} strokeWidth={10} />
                                <circle cx={x(-17)} cy={204} r={7} />
                                <circle cx={x(-17)} cy={260} r={7} />
                            </g>
                            <g {...boneProps(on("tibia"))}>
                                <line x1={x(-17)} y1={268} x2={x(-17)} y2={314} strokeWidth={8} />
                            </g>
                            <g {...boneProps(on("foot"))}>
                                <ellipse cx={x(-20)} cy={326} rx={15} ry={6} />
                                {[-8, -2, 4, 10].map((d) => (
                                    <line key={d} x1={x(-20) + d * (side === 1 ? 1 : -1)} y1={326} x2={x(-20) + d * (side === 1 ? 1 : -1)} y2={331} strokeWidth={2} />
                                ))}
                            </g>
                        </g>
                    );
                })}
            </g>
        </>
    );
}

/** The food tube. */
export function TractScene() {
    const t = (id: string) => TRACT.find((p) => p.id === id)!;
    return (
        <>
            <g fill={SKIN} stroke={SKIN_EDGE} strokeWidth={2}>
                <circle cx={100} cy={34} r={28} />
                <path d="M58 82 Q100 66 142 82 L148 290 Q100 316 52 290 Z" />
            </g>
            <circle cx={90} cy={26} r={3} fill="#334155" />
            <circle cx={110} cy={26} r={3} fill="#334155" />
            <ellipse cx={t("mouth").x} cy={t("mouth").y} rx={13} ry={7} fill="#be123c" />
            <path d="M100 52 V128" stroke="#fb7185" strokeWidth={11} strokeLinecap="round" />
            <path d="M100 120 Q92 150 112 168 Q140 170 140 148 Q132 128 100 126 Z" fill="#fda4af" stroke="#e11d48" strokeWidth={2.5} strokeLinejoin="round" />
            <polyline points="80,184 120,184 120,196 80,196 80,208 120,208 120,220 80,220 80,232 120,232" fill="none" stroke="#f9a8d4" strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
            <polyline points="80,184 120,184 120,196 80,196 80,208 120,208 120,220 80,220 80,232 120,232" fill="none" stroke="#db2777" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
            <path d="M120 236 H138 V176 H64 V250 H66" fill="none" stroke="#fbbf24" strokeWidth={13} strokeLinejoin="round" strokeLinecap="round" />
            <path d="M120 236 H138 V176 H64 V250 H66" fill="none" stroke="#b45309" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        </>
    );
}

/** The five senses on a face. */
export function FaceScene() {
    return (
        <>
            <g fill={SKIN} stroke={SKIN_EDGE} strokeWidth={2.5}>
                <ellipse cx={34} cy={112} rx={11} ry={18} />
                <ellipse cx={186} cy={112} rx={11} ry={18} />
                <circle cx={110} cy={100} r={74} />
            </g>
            <ellipse cx={82} cy={88} rx={16} ry={11} fill="#fff" stroke="#334155" strokeWidth={2} />
            <ellipse cx={138} cy={88} rx={16} ry={11} fill="#fff" stroke="#334155" strokeWidth={2} />
            <circle cx={84} cy={88} r={6} fill="#2563eb" />
            <circle cx={140} cy={88} r={6} fill="#2563eb" />
            <path d="M104 100 Q98 126 110 128 Q122 126 116 100" fill="#f4b486" stroke={SKIN_EDGE} strokeWidth={2} />
            <ellipse cx={110} cy={160} rx={26} ry={13} fill="#9f1239" />
            <ellipse cx={110} cy={166} rx={13} ry={8} fill="#fb7185" />
            <g fill={SKIN} stroke={SKIN_EDGE} strokeWidth={2.5} strokeLinecap="round">
                <line x1={196} y1={250} x2={196} y2={222} strokeWidth={20} />
                <circle cx={196} cy={212} r={17} />
                {[-9, -3, 3, 9].map((d) => (
                    <line key={d} x1={196 + d} y1={200} x2={196 + d * 1.2} y2={188} strokeWidth={6} />
                ))}
            </g>
        </>
    );
}

/** A side view of the eye. Light comes in from the left and lands upside down. */
export function EyeScene() {
    return (
        <>
            <rect x={8} y={8} width={304} height={140} rx={16} fill="#f8fafc" />
            {/* the thing being looked at */}
            <line x1={26} y1={104} x2={26} y2={44} stroke="#16a34a" strokeWidth={6} strokeLinecap="round" />
            <path d="M18 54 L26 40 L34 54 Z" fill="#16a34a" />
            {/* eyeball */}
            <circle cx={160} cy={80} r={56} fill="#fff" stroke="#334155" strokeWidth={3} />
            <path d="M104 80 Q110 50 130 40" fill="none" stroke="#38bdf8" strokeWidth={5} strokeLinecap="round" />
            <path d="M104 80 Q110 110 130 120" fill="none" stroke="#38bdf8" strokeWidth={5} strokeLinecap="round" />
            <path d="M122 42 L126 62 M122 118 L126 98" stroke="#2563eb" strokeWidth={9} strokeLinecap="round" />
            <ellipse cx={134} cy={80} rx={8} ry={20} fill="#bae6fd" stroke="#0284c7" strokeWidth={2} />
            <path d="M200 40 Q222 80 200 120" fill="none" stroke="#ef4444" strokeWidth={5} strokeLinecap="round" />
            <path d="M214 108 L214 52" stroke="#16a34a" strokeWidth={5} strokeLinecap="round" opacity={0.7} />
            <path d="M208 98 L214 110 L220 98 Z" fill="#16a34a" opacity={0.7} />
            {/* light rays */}
            <path d="M30 44 L132 80 L204 108" fill="none" stroke="#f59e0b" strokeWidth={2.5} />
            <path d="M30 100 L132 80 L204 52" fill="none" stroke="#f59e0b" strokeWidth={2.5} />
            <path d="M214 80 Q260 80 290 110" fill="none" stroke="#a855f7" strokeWidth={5} strokeLinecap="round" />
            <ellipse cx={298} cy={112} rx={14} ry={10} fill="#f9a8d4" stroke="#db2777" strokeWidth={2} />
        </>
    );
}

const LOOP = {
    a: "M150 206 C60 210 50 130 112 124",
    b: "M112 112 C100 70 110 40 150 34",
    c: "M150 34 C190 40 200 70 188 112",
    d: "M188 124 C250 130 240 210 150 206",
};

/** The blood loop with moving dots. Dark red blood has used its oxygen. Bright red blood has fresh oxygen. */
export function LoopScene() {
    const dots = (path: string, color: string, key: string) =>
        [0, 1].map((i) => (
            <circle key={`${key}${i}`} r={4.5} fill={color} stroke="#fff" strokeWidth={1}>
                <animateMotion dur="3s" begin={`${-i * 1.5}s`} repeatCount="indefinite" path={path} />
            </circle>
        ));
    return (
        <>
            <defs>
                <marker id="bq-arrow-dark" viewBox="0 0 10 10" refX={6} refY={5} markerWidth={2.2} markerHeight={2.2} orient="auto-start-reverse">
                    <path d="M0 0 L10 5 L0 10 Z" fill="#7f1d1d" />
                </marker>
                <marker id="bq-arrow-bright" viewBox="0 0 10 10" refX={6} refY={5} markerWidth={2.2} markerHeight={2.2} orient="auto-start-reverse">
                    <path d="M0 0 L10 5 L0 10 Z" fill="#dc2626" />
                </marker>
            </defs>
            <ellipse cx={125} cy={30} rx={26} ry={19} fill="#fbcfe8" stroke="#db2777" strokeWidth={2} />
            <ellipse cx={175} cy={30} rx={26} ry={19} fill="#fbcfe8" stroke="#db2777" strokeWidth={2} />
            <rect x={96} y={192} width={108} height={28} rx={14} fill="#fef3c7" stroke="#d97706" strokeWidth={2} />
            <g fill="none" strokeWidth={7} strokeLinecap="round">
                <path d={LOOP.a} stroke="#991b1b" markerEnd="url(#bq-arrow-dark)" />
                <path d={LOOP.b} stroke="#991b1b" markerEnd="url(#bq-arrow-dark)" />
                <path d={LOOP.c} stroke="#ef4444" markerEnd="url(#bq-arrow-bright)" />
                <path d={LOOP.d} stroke="#ef4444" markerEnd="url(#bq-arrow-bright)" />
            </g>
            <ellipse cx={112} cy={118} rx={30} ry={25} fill="#b91c1c" stroke="#7f1d1d" strokeWidth={2.5} />
            <ellipse cx={188} cy={118} rx={30} ry={25} fill="#f87171" stroke="#b91c1c" strokeWidth={2.5} />
            {dots(LOOP.a, "#7f1d1d", "a")}
            {dots(LOOP.b, "#7f1d1d", "b")}
            {dots(LOOP.c, "#fecaca", "c")}
            {dots(LOOP.d, "#fecaca", "d")}
            <g fontSize={10} fontWeight="bold" fill="#334155" textAnchor="middle">
                <text x={42} y={96}>Dark red:</text>
                <text x={42} y={108}>used oxygen</text>
                <text x={262} y={96}>Bright red:</text>
                <text x={262} y={108}>fresh oxygen</text>
            </g>
        </>
    );
}

export function SceneArt({ scene, filled, trunkDone }: { scene: SceneId; filled: string[]; trunkDone: boolean }) {
    if (scene === "body") return <BodyScene filled={filled} trunkDone={trunkDone} />;
    if (scene === "tract") return <TractScene />;
    if (scene === "face") return <FaceScene />;
    if (scene === "eye") return <EyeScene />;
    if (scene === "loop") return <LoopScene />;
    return null;
}

export const sceneBox = (s: SceneId) => `0 0 ${SCENES[s].w} ${SCENES[s].h}`;

// ---------- limbs ----------
/** Side view of an arm (with muscles) or a leg (a knee that bends back). angle: 180 straight, smaller is more bent. */
export function LimbScene({ angle, mode, muscles }: { angle: number; mode: "arm" | "leg"; muscles: boolean }) {
    const S = { x: 110, y: 40 };
    const E = { x: 110, y: 132 };
    const rad = (angle * Math.PI) / 180;
    const dir = mode === "arm" ? { x: Math.sin(rad), y: -Math.cos(rad) } : { x: -Math.sin(rad), y: -Math.cos(rad) };
    const H = { x: E.x + 84 * dir.x, y: E.y + 84 * dir.y };
    const m = armMuscles(angle);
    const squeeze = (len: number) => (1 - len) / 0.3; // 0 relaxed, 1 tight
    const bi = squeeze(m.biceps);
    const tri = squeeze(m.triceps);
    const biEnd = { x: E.x + 26 * dir.x + 10, y: E.y + 26 * dir.y };
    const biPath = `M${S.x + 8} ${S.y + 12} Q${S.x + 22 + bi * 10} ${(S.y + E.y) / 2 - 6} ${biEnd.x} ${biEnd.y}`;
    const triPath = `M${S.x - 8} ${S.y + 12} Q${S.x - 26 - tri * 10} ${(S.y + E.y) / 2 + 4} ${E.x - 8} ${E.y + 2}`;
    return (
        <>
            <g stroke={SKIN_EDGE} strokeWidth={2} fill="none" strokeLinecap="round">
                <line x1={S.x} y1={S.y} x2={E.x} y2={E.y} stroke={SKIN_EDGE} strokeWidth={52} />
                <line x1={E.x} y1={E.y} x2={H.x} y2={H.y} stroke={SKIN_EDGE} strokeWidth={42} />
                <line x1={S.x} y1={S.y} x2={E.x} y2={E.y} stroke={SKIN} strokeWidth={48} />
                <line x1={E.x} y1={E.y} x2={H.x} y2={H.y} stroke={SKIN} strokeWidth={38} />
                <circle cx={H.x} cy={H.y} r={mode === "arm" ? 15 : 12} fill={SKIN} />
            </g>
            <g stroke="#64748b" strokeWidth={1.5} strokeLinecap="round">
                <line x1={S.x} y1={S.y} x2={E.x} y2={E.y} stroke="#64748b" strokeWidth={12} />
                <line x1={E.x} y1={E.y} x2={H.x} y2={H.y} stroke="#64748b" strokeWidth={10} />
                <line x1={S.x} y1={S.y} x2={E.x} y2={E.y} stroke="#f8fafc" strokeWidth={9} />
                <line x1={E.x} y1={E.y} x2={H.x} y2={H.y} stroke="#f8fafc" strokeWidth={7} />
            </g>
            <circle cx={E.x} cy={E.y} r={9} fill="#fde68a" stroke="#d97706" strokeWidth={2.5} />
            {muscles && (
                <>
                    <path d={biPath} fill="none" stroke="#ef4444" strokeOpacity={0.4 + 0.6 * bi} strokeWidth={14 + 14 * bi} strokeLinecap="round" />
                    <path d={triPath} fill="none" stroke="#3b82f6" strokeOpacity={0.4 + 0.6 * tri} strokeWidth={14 + 14 * tri} strokeLinecap="round" />
                    <g fontSize={13} fontWeight="bold">
                        <text x={S.x + 46} y={S.y + 34} fill="#b91c1c">Biceps</text>
                        <text x={S.x - 46} y={S.y + 34} fill="#1d4ed8" textAnchor="end">Triceps</text>
                    </g>
                </>
            )}
        </>
    );
}

/** The shoulder from the front (arm out to the side) and from the side (arm swung forward). */
export function ShoulderScene({ forward, side }: { forward: number; side: number }) {
    const arm = (sx: number, sy: number, deg: number, flip: number) => {
        const r = (deg * Math.PI) / 180;
        const e = { x: sx + flip * 64 * Math.sin(r), y: sy + 64 * Math.cos(r) };
        return (
            <g strokeLinecap="round">
                <line x1={sx} y1={sy} x2={e.x} y2={e.y} stroke={SKIN_EDGE} strokeWidth={30} />
                <line x1={sx} y1={sy} x2={e.x} y2={e.y} stroke={SKIN} strokeWidth={26} />
                <line x1={sx} y1={sy} x2={e.x} y2={e.y} stroke="#64748b" strokeWidth={10} />
                <line x1={sx} y1={sy} x2={e.x} y2={e.y} stroke="#f8fafc" strokeWidth={7} />
                <circle cx={e.x} cy={e.y} r={11} fill={SKIN} stroke={SKIN_EDGE} strokeWidth={2} />
            </g>
        );
    };
    return (
        <>
            <g fontSize={12} fontWeight="bold" fill="#475569" textAnchor="middle">
                <text x={80} y={16}>From the front</text>
                <text x={220} y={16}>From the side</text>
            </g>
            <rect x={62} y={66} width={36} height={110} rx={14} fill={SKIN} stroke={SKIN_EDGE} strokeWidth={2} />
            <rect x={200} y={66} width={36} height={110} rx={14} fill={SKIN} stroke={SKIN_EDGE} strokeWidth={2} />
            {arm(80, 84, side, 1)}
            {arm(218, 84, forward, 1)}
            <circle cx={80} cy={84} r={11} fill="#fde68a" stroke="#d97706" strokeWidth={2.5} />
            <circle cx={218} cy={84} r={11} fill="#fde68a" stroke="#d97706" strokeWidth={2.5} />
        </>
    );
}

/** Lungs and the diaphragm. d: 0 is the diaphragm up (air out), 1 is down (air in). */
export function LungsScene({ d }: { d: number }) {
    const f = Math.max(0, Math.min(1, d));
    const y = 186 + 30 * f;
    const ctrl = y - 40 + 26 * f;
    const w = 22 + 10 * f;
    const bottom = y - 8;
    const ry = (bottom - 54) / 2;
    return (
        <>
            <rect x={36} y={20} width={168} height={y + 40 - 20} rx={40} fill={SKIN} stroke={SKIN_EDGE} strokeWidth={2.5} />
            <path d="M120 24 V54" stroke="#94a3b8" strokeWidth={9} strokeLinecap="round" />
            <path d="M120 52 Q100 60 90 72 M120 52 Q140 60 150 72" fill="none" stroke="#94a3b8" strokeWidth={6} strokeLinecap="round" />
            {[0, 1].map((i) => (
                <ellipse key={i} cx={i ? 162 : 78} cy={54 + ry} rx={w} ry={ry} fill="#fbcfe8" stroke="#db2777" strokeWidth={2.5} />
            ))}
            <path d={`M44 ${y + 14} Q120 ${ctrl} 196 ${y + 14}`} fill="none" stroke="#7c3aed" strokeWidth={9} strokeLinecap="round" />
            <text x={120} y={y + 36} textAnchor="middle" fontSize={13} fontWeight="bold" fill="#5b21b6">
                Diaphragm
            </text>
        </>
    );
}
