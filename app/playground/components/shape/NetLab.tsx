"use client";

import { cellKey, foldNet, parseCell } from "../../shape-builder/geometry";
import { project } from "../../shape-builder/solids";
import { useTween, type PlaySfx } from "./common";

const COLORS = ["#fca5a5", "#fdba74", "#fde047", "#86efac", "#7dd3fc", "#c4b5fd"];

/** A paper net that folds up. `t` is 0 (flat) to 1 (folded). */
export function FoldView({ cells, t }: { cells: string[]; t: number }) {
    const fold = foldNet(cells, t);
    const list = cells.map(parseCell).sort((a, b) => a.y - b.y || a.x - b.x);
    const n = list.length || 1;
    const net = { x: list.reduce((a, c) => a + c.x + 0.5, 0) / n, y: list.reduce((a, c) => a + c.y + 0.5, 0) / n };
    const root = list[0] ?? { x: 0, y: 0 };
    const cube = { x: root.x + 0.5, y: root.y + 0.5 };
    const mid = { x: net.x + (cube.x - net.x) * t, y: net.y + (cube.y - net.y) * t, z: 0.5 * t };
    const S = 44;
    const faces = fold.faces
        .map((f, i) => {
            const q = f.map((p) => project({ x: p.x - mid.x, y: -(p.z - mid.z), z: p.y - mid.y }, 0.5, 0.85));
            return { i, q, z: q.reduce((a, p) => a + p.z, 0) / q.length };
        })
        .sort((a, b) => b.z - a.z);
    return (
        <div className="flex flex-col items-center gap-1">
            <svg viewBox="0 0 300 220" className="w-full max-w-sm rounded-3xl border-4 border-[#1e293b] bg-[#f0f9ff]" role="img" aria-label="A paper net folding into a cube">
                <ellipse cx={150} cy={196} rx={90} ry={10} fill="#0f172a" opacity={0.08} />
                {faces.map(({ i, q }) => (
                    <polygon key={i} points={q.map((p) => `${150 + p.x * S},${105 + p.y * S}`).join(" ")} fill={COLORS[i % 6]} fillOpacity={0.95} stroke="#334155" strokeWidth={2} strokeLinejoin="round" />
                ))}
            </svg>
            {t >= 0.999 && cells.length > 0 && (
                <p className={`text-center text-sm font-bold ${fold.ok ? "text-[#15803d]" : "text-[#b45309]"}`} aria-live="polite">
                    {fold.ok ? "🎉 It makes a cube!" : fold.reason}
                </p>
            )}
        </div>
    );
}

function FoldControls({ t, go, set, sfx }: { t: number; go: (v: number) => void; set: (v: number) => void; sfx: PlaySfx }) {
    return (
        <div className="flex w-full max-w-sm items-center gap-3">
            <button
                type="button"
                onClick={() => {
                    sfx("ruler");
                    go(t < 0.5 ? 1 : 0);
                }}
                className="rounded-full border-2 border-border bg-card px-4 py-1 text-sm font-bold hover:bg-accent"
            >
                {t < 0.5 ? "▶ Fold it!" : "↩ Unfold"}
            </button>
            <input type="range" min={0} max={1} step={0.01} value={t} onChange={(e) => set(Number(e.target.value))} className="flex-1 accent-[#f97316]" aria-label="How folded" />
        </div>
    );
}

/** Draw your own net on a small grid, then fold it. */
export function NetLab({ cells, onChange, sfx }: { cells: string[]; onChange: (c: string[]) => void; sfx: PlaySfx }) {
    const { t, go, set } = useTween(1400);
    const size = 5;
    const cell = 40;
    // Changing the net starts it flat again.
    const change = (c: string[]) => {
        set(0);
        onChange(c);
    };
    return (
        <div className="flex flex-col items-center gap-3">
            <svg viewBox={`0 0 ${size * cell + 12} ${size * cell + 12}`} className="w-full max-w-xs touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-white" role="group" aria-label="Net grid. Tap squares to add or remove them.">
                {Array.from({ length: size * size }, (_, i) => {
                    const x = i % size;
                    const y = Math.floor(i / size);
                    const k = cellKey(x, y);
                    const on = cells.includes(k);
                    const toggle = () => {
                        change(on ? cells.filter((c) => c !== k) : [...cells, k]);
                        sfx("snap");
                    };
                    return (
                        <rect
                            key={k}
                            x={6 + x * cell}
                            y={6 + y * cell}
                            width={cell}
                            height={cell}
                            fill={on ? "#38bdf8" : "#f8fafc"}
                            stroke="#94a3b8"
                            strokeWidth={1.5}
                            className="cursor-pointer"
                            tabIndex={0}
                            role="checkbox"
                            aria-checked={on}
                            aria-label={`Square ${x + 1} across, ${y + 1} down`}
                            onClick={toggle}
                            onKeyDown={(e) => {
                                if (e.key === " " || e.key === "Enter") {
                                    e.preventDefault();
                                    toggle();
                                }
                            }}
                        />
                    );
                })}
            </svg>
            <p className="text-sm font-bold">Squares: {cells.length} / 6</p>
            <FoldView cells={cells} t={t} />
            <FoldControls t={t} go={go} set={set} sfx={sfx} />
        </div>
    );
}

function MiniNet({ cells }: { cells: string[] }) {
    const ps = cells.map(parseCell);
    const w = Math.max(...ps.map((p) => p.x)) + 1;
    const h = Math.max(...ps.map((p) => p.y)) + 1;
    const c = 20;
    return (
        <svg viewBox={`0 0 ${w * c + 4} ${h * c + 4}`} className="h-auto w-full max-w-[9rem]" aria-hidden>
            {ps.map((p, i) => (
                <rect key={i} x={2 + p.x * c} y={2 + p.y * c} width={c} height={c} fill="#7dd3fc" stroke="#0369a1" strokeWidth={1.5} />
            ))}
        </svg>
    );
}

/** Pick the net that folds into a cube. The chosen net can be folded to look. */
export function NetPick({ nets, pick, onPick, sfx }: { nets: string[][]; pick: number | null; onPick: (i: number) => void; sfx: PlaySfx }) {
    const { t, go, set } = useTween(1400);
    return (
        <div className="flex flex-col items-center gap-3">
            <div className="grid w-full max-w-lg grid-cols-3 gap-2">
                {nets.map((n, i) => (
                    <button
                        key={i}
                        type="button"
                        aria-pressed={pick === i}
                        onClick={() => {
                            onPick(i);
                            set(0);
                            sfx("snap");
                        }}
                        className={`flex flex-col items-center gap-1 rounded-2xl border-4 p-2 ${pick === i ? "border-[#f97316] bg-[#fff7ed]" : "border-border bg-card hover:bg-accent"}`}
                    >
                        <MiniNet cells={n} />
                        <span className="text-sm font-bold">Net {"ABC"[i]}</span>
                    </button>
                ))}
            </div>
            {pick !== null ? (
                <>
                    <FoldView cells={nets[pick]} t={t} />
                    <FoldControls t={t} go={go} set={set} sfx={sfx} />
                </>
            ) : (
                <p className="text-sm text-muted-foreground">Tap a net to look at it. Then fold it to test it.</p>
            )}
        </div>
    );
}
