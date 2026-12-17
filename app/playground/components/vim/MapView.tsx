"use client";

import { DEFAULT_BLOCKED, type Game } from "../../vim-voyage/game";

const CELL = 32;

function Tile({ ch, x, y, game, id, chasm }: { ch: string | undefined; x: number; y: number; game: Game; id: string; chasm: boolean }) {
    const level = game.level;
    const cx = x + CELL / 2;
    const cy = y + CELL / 2;
    const checker = (Math.floor(x / CELL) + Math.floor(y / CELL)) % 2 === 0;
    const ground = chasm ? "#1b1736" : checker ? "#a8d878" : "#9fd06e";
    const base = <rect x={x} y={y} width={CELL} height={CELL} fill={ground} />;
    const custom = ch !== undefined && ch !== " " && (level.blocked ?? DEFAULT_BLOCKED).includes(ch) && !DEFAULT_BLOCKED.includes(ch);
    if (ch === undefined) {
        // past the end of the line: nothing there
        return <rect x={x} y={y} width={CELL} height={CELL} fill="#0f172a" opacity={0.55} />;
    }
    if (ch === " ") {
        if (!chasm) return base;
        return (
            <g>
                {base}
                <circle cx={x + 8} cy={y + 9} r={1.2} fill="#6d62b8" />
                <circle cx={x + 22} cy={y + 20} r={1.2} fill="#6d62b8" />
            </g>
        );
    }
    if (custom) {
        // a thorn: cannot be stood on
        return (
            <g>
                {chasm ? <rect x={x} y={y} width={CELL} height={CELL} fill="#2a2150" /> : base}
                <polygon points={`${x + 3},${y + 28} ${cx},${y + 4} ${x + 29},${y + 28}`} fill="#7f1d1d" />
                <polygon points={`${x + 9},${y + 28} ${cx},${y + 11} ${x + 23},${y + 28}`} fill="#dc2626" />
                <text x={cx} y={y + 24} textAnchor="middle" fontSize={11} fontFamily="monospace" fontWeight={700} fill="#fecaca">
                    {ch}
                </text>
            </g>
        );
    }
    switch (ch) {
        case "#":
            return (
                <g>
                    <rect x={x} y={y} width={CELL} height={CELL} fill="#64748b" />
                    <path d={`M${x} ${y + 10}H${x + CELL}M${x} ${y + 21}H${x + CELL}M${x + 10} ${y}V${y + 10}M${x + 22} ${y + 10}V${y + 21}M${x + 10} ${y + 21}V${y + CELL}`} stroke="#334155" strokeWidth={1.5} fill="none" />
                </g>
            );
        case "^":
            return (
                <g>
                    {base}
                    <rect x={cx - 2} y={y + 22} width={4} height={8} fill="#7c4a1e" />
                    <polygon points={`${cx},${y + 3} ${x + 25},${y + 17} ${x + 7},${y + 17}`} fill="#2f8f46" />
                    <polygon points={`${cx},${y + 10} ${x + 27},${y + 25} ${x + 5},${y + 25}`} fill="#237a3a" />
                </g>
            );
        case "~":
            return (
                <g>
                    <rect x={x} y={y} width={CELL} height={CELL} fill="#3b9be0" />
                    <path d={`M${x + 3} ${y + 11}q5 -5 10 0t10 0t6 0M${x + 3} ${y + 24}q5 -5 10 0t10 0t6 0`} stroke="#bfe3ff" strokeWidth={2} fill="none" strokeLinecap="round" />
                </g>
            );
        case "O":
            return (
                <g>
                    {base}
                    <ellipse cx={cx} cy={cy + 3} rx={13} ry={11} fill="#6b7280" />
                    <ellipse cx={cx - 3} cy={cy} rx={8} ry={6} fill="#9ca3af" />
                </g>
            );
        case "=":
            return (
                <g>
                    <rect x={x} y={y} width={CELL} height={CELL} fill="#9a6a33" />
                    <path d={`M${x} ${y + 8}H${x + CELL}M${x} ${y + 16}H${x + CELL}M${x} ${y + 24}H${x + CELL}`} stroke="#6b4423" strokeWidth={2} />
                    <circle cx={x + 6} cy={y + 12} r={2} fill="#6b4423" />
                    <circle cx={x + 24} cy={y + 20} r={2} fill="#6b4423" />
                </g>
            );
        case "_":
            return (
                <g>
                    <rect x={x} y={y} width={CELL} height={CELL} fill="#1e3a5f" />
                    <polygon points={`${x},${y + 8} ${x + 12},${y + 8} ${x + 9},${y + 24} ${x},${y + 24}`} fill="#9a6a33" />
                    <polygon points={`${x + CELL},${y + 8} ${x + 20},${y + 8} ${x + 23},${y + 24} ${x + CELL},${y + 24}`} fill="#9a6a33" />
                    <text x={cx} y={y + 29} textAnchor="middle" fontSize={11} fontFamily="monospace" fill="#bfdbfe">
                        _
                    </text>
                </g>
            );
        case ".":
            return (
                <g>
                    <rect x={x} y={y} width={CELL} height={CELL} fill="#e6d3a3" />
                    <circle cx={cx} cy={cy} r={2.5} fill="#b79b5c" />
                </g>
            );
        case ">":
            return (
                <g>
                    {base}
                    <rect x={x + 5} y={y + 3} width={22} height={27} rx={4} fill="#7c3aed" />
                    <rect x={x + 9} y={y + 7} width={14} height={23} rx={3} fill="#4c1d95" />
                    <circle cx={x + 20} cy={y + 19} r={2} fill="#fde047" />
                    <text x={cx} y={y + 9} textAnchor="middle" fontSize={9} fontFamily="monospace" fontWeight={700} fill="#fde047">
                        EXIT
                    </text>
                </g>
            );
        case "*":
            return game.gems.includes(id) ? (
                <g>{base}</g>
            ) : (
                <g>
                    {base}
                    <polygon points={`${cx},${y + 4} ${x + 26},${y + 12} ${cx},${y + 28} ${x + 6},${y + 12}`} fill="#22d3ee" stroke="#0e7490" strokeWidth={1.5} />
                    <polygon points={`${cx},${y + 4} ${x + 6},${y + 12} ${x + 26},${y + 12}`} fill="#a5f3fc" />
                </g>
            );
        case "!":
            return game.scrollsGot.includes(id) ? (
                <g>{base}</g>
            ) : (
                <g>
                    {base}
                    <rect x={x + 7} y={y + 6} width={18} height={20} rx={3} fill="#fef3c7" stroke="#b45309" strokeWidth={1.5} />
                    <path d={`M${x + 10} ${y + 11}H${x + 22}M${x + 10} ${y + 16}H${x + 22}M${x + 10} ${y + 21}H${x + 18}`} stroke="#b45309" strokeWidth={1.5} />
                    <circle cx={x + 7} cy={y + 6} r={3} fill="#f59e0b" />
                    <circle cx={x + 7} cy={y + 26} r={3} fill="#f59e0b" />
                </g>
            );
        case "+":
            return game.keysGot.includes(id) ? (
                <g>{base}</g>
            ) : (
                <g>
                    {base}
                    <circle cx={x + 11} cy={y + 12} r={6} fill="none" stroke="#f59e0b" strokeWidth={3.5} />
                    <path d={`M${x + 15} ${y + 16}L${x + 27} ${y + 28}M${x + 22} ${y + 23}L${x + 26} ${y + 19}`} stroke="#f59e0b" strokeWidth={3.5} strokeLinecap="round" />
                </g>
            );
    }
    // letters, digits and signs: a stone with the character on it
    const isUpper = /[A-Z]/.test(ch);
    const isLower = /[a-z]/.test(ch);
    const isDigit = /[0-9]/.test(ch);
    const fill = isLower ? "#fecdd3" : isUpper ? "#fde68a" : isDigit ? "#bfdbfe" : "#e2e8f0";
    const stroke = isLower ? "#be123c" : isUpper ? "#b45309" : isDigit ? "#1d4ed8" : "#64748b";
    return (
        <g>
            {chasm ? <rect x={x} y={y} width={CELL} height={CELL} fill="#2a2150" /> : base}
            <rect x={x + 2} y={y + 3} width={CELL - 4} height={CELL - 6} rx={6} fill={fill} stroke={stroke} strokeWidth={1.5} />
            <text x={cx} y={cy + 6} textAnchor="middle" fontSize={18} fontFamily="monospace" fontWeight={700} fill="#1e293b">
                {ch}
            </text>
        </g>
    );
}

/** The adventure map: the buffer drawn as tiles, the cursor is the fox. */
export default function MapView({ game, focused }: { game: Game; focused: boolean }) {
    const v = game.vim;
    const start = game.level.text;
    const cols = Math.max(...start.map((l) => l.length), ...v.lines.map((l) => l.length));
    const rows = Math.max(start.length, v.lines.length);
    const sel = v.selection();
    const chasm = !!game.level.chasm;
    const insert = v.mode === "insert" || v.mode === "replace";
    const hx = v.col * CELL;
    const hy = v.row * CELL;
    return (
        <svg
            viewBox={`0 0 ${cols * CELL} ${rows * CELL}`}
            className={`w-full rounded-2xl border-4 bg-[#0f172a] ${focused ? "border-[#22c55e]" : "border-[#1e293b]"}`}
            role="img"
            aria-label="The adventure map. The fox is the cursor."
        >
            {Array.from({ length: rows }, (_, r) =>
                Array.from({ length: cols }, (_, c) => (
                    <Tile key={`${r}-${c}`} ch={v.lines[r]?.[c]} x={c * CELL} y={r * CELL} game={game} id={`${r},${c}`} chasm={chasm} />
                )),
            )}
            {sel.map((s) => (
                <rect key={s.row} x={s.c1 * CELL} y={s.row * CELL} width={(s.c2 - s.c1 + 1) * CELL} height={CELL} fill="#f59e0b" opacity={0.45} stroke="#fbbf24" strokeWidth={2} />
            ))}
            {v.confirm?.current && (
                <rect x={v.confirm.current.s * CELL} y={v.confirm.current.row * CELL} width={Math.max(1, v.confirm.current.e - v.confirm.current.s) * CELL} height={CELL} fill="#f43f5e" opacity={0.4} />
            )}
            {insert ? (
                <g>
                    <rect x={hx - 2} y={hy} width={5} height={CELL} fill="#facc15" />
                    <text x={hx + CELL / 2 + 2} y={hy + 6} textAnchor="middle" fontSize={11} fill="#fff">
                        ✏️
                    </text>
                </g>
            ) : (
                <g>
                    <rect x={hx + 1} y={hy + 1} width={CELL - 2} height={CELL - 2} rx={7} fill="#ffffff" opacity={0.55} stroke="#f97316" strokeWidth={3} />
                    <text x={hx + CELL / 2} y={hy + CELL / 2 + 1} textAnchor="middle" dominantBaseline="central" fontSize={22}>
                        🦊
                    </text>
                </g>
            )}
        </svg>
    );
}
