"use client";

import { RADIUS, STAGE_X, STAGE_Y, type Snap, type SpriteSetup, type SpriteState } from "../../story-studio/runtime";
import type { Mark } from "../../story-studio/levels";
import { BackdropArt, SpriteArt } from "./art";

/** The sprites as they are before a run starts. */
export function initialSnap(setups: SpriteSetup[]): Snap {
    const sprites: Record<string, SpriteState> = {};
    for (const s of setups) sprites[s.id] = { id: s.id, x: s.x, y: s.y, dir: s.dir ?? 90, size: s.size ?? 100, costume: s.costume ?? 1, visible: s.visible ?? true, say: null };
    return { sprites, backdrop: 0, score: 0 };
}

function Bubble({ s }: { s: SpriteState }) {
    if (!s.say || !s.visible) return null;
    const text = s.say.text;
    const w = Math.min(330, 22 + text.length * 9.6);
    const h = 34;
    const r = (RADIUS[s.id] * s.size) / 100;
    const cx = Math.max(-STAGE_X + w / 2 + 4, Math.min(STAGE_X - w / 2 - 4, s.x));
    const top = Math.max(-STAGE_Y + 4, -s.y - r - h - 16);
    const bottom = top + h;
    const tailX = Math.max(cx - w / 2 + 16, Math.min(cx + w / 2 - 16, s.x));
    return (
        <g pointerEvents="none">
            {s.say.think ? (
                <g fill="#fff" stroke="#334155" strokeWidth="2.5">
                    <circle cx={tailX} cy={bottom + 12} r="4" />
                    <circle cx={tailX + 3} cy={bottom + 5} r="6" />
                    <rect x={cx - w / 2} y={top} width={w} height={h} rx={17} />
                </g>
            ) : (
                <g fill="#fff" stroke="#334155" strokeWidth="2.5" strokeLinejoin="round">
                    <polygon points={`${tailX - 8},${bottom - 2} ${tailX + 8},${bottom - 2} ${tailX + 2},${bottom + 14}`} />
                    <rect x={cx - w / 2} y={top} width={w} height={h} rx={14} />
                    <polygon points={`${tailX - 6},${bottom - 1} ${tailX + 6},${bottom - 1} ${tailX + 2},${bottom + 11}`} stroke="none" />
                </g>
            )}
            <text x={cx} y={top + h / 2 + 6} textAnchor="middle" fontSize="18" fontWeight="800" fill="#0f172a" fontFamily="system-ui, sans-serif">
                {text}
            </text>
        </g>
    );
}

/** The stage: backdrop, marks, sprites and speech bubbles. Tap a sprite to run its "when I am tapped" scripts. */
export function Stage({ snap, setups, marks = [], onTap, showScore = false }: { snap: Snap; setups: SpriteSetup[]; marks?: Mark[]; onTap?: (id: string) => void; showScore?: boolean }) {
    return (
        <svg viewBox={`${-STAGE_X} ${-STAGE_Y} ${STAGE_X * 2} ${STAGE_Y * 2}`} className="block w-full touch-manipulation select-none rounded-2xl" role="img" aria-label="The stage">
            <BackdropArt index={snap.backdrop} />
            {marks.map((m, i) => (
                <g key={i} opacity="0.9">
                    <circle cx={m.x} cy={-m.y} r="15" fill="#fff" fillOpacity="0.55" stroke="#475569" strokeWidth="2" strokeDasharray="5 4" />
                    <text x={m.x} y={-m.y + 7} textAnchor="middle" fontSize="20">
                        {m.icon}
                    </text>
                </g>
            ))}
            {setups.map((st) => {
                const s = snap.sprites[st.id];
                if (!s || !s.visible) return null;
                return (
                    <g key={st.id} transform={`translate(${s.x} ${-s.y})`} onPointerDown={onTap ? () => onTap(st.id) : undefined} style={onTap ? { cursor: "pointer" } : undefined}>
                        <ellipse cx="0" cy={(RADIUS[s.id] * s.size) / 100 + 6} rx={(RADIUS[s.id] * s.size) / 100} ry="5" fill="#0f172a" opacity="0.15" />
                        <g transform={`rotate(${s.dir - 90}) scale(${s.size / 100})`}>
                            <SpriteArt kind={s.id} costume={s.costume} />
                        </g>
                        <circle r={(RADIUS[s.id] * s.size) / 100 + 6} fill="transparent" />
                    </g>
                );
            })}
            {setups.map((st) => (snap.sprites[st.id] ? <Bubble key={st.id} s={snap.sprites[st.id]} /> : null))}
            {showScore && (
                <g pointerEvents="none">
                    <rect x="150" y="-172" width="86" height="32" rx="16" fill="#0f172a" opacity="0.8" />
                    <text x="193" y="-150" textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff" fontFamily="system-ui, sans-serif">
                        🏆 {snap.score}
                    </text>
                </g>
            )}
        </svg>
    );
}
