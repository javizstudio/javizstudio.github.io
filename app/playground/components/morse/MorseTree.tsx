"use client";

import { treeNodes } from "../../morse-code/morse";

const NODES = treeNodes(4);
const SLOT = 26;
const ROW = 64;
const PAD_X = 20;
const PAD_Y = 30;
export const TREE_W = NODES.length * SLOT + PAD_X * 2;
export const TREE_H = 4 * ROW + PAD_Y + 52;

const pos = (n: { slot: number; depth: number }) => ({ x: PAD_X + n.slot * SLOT + SLOT / 2, y: PAD_Y + n.depth * ROW });
const byCode = new Map(NODES.map((n) => [n.code, n]));

/** The alphabet as a binary tree. Follow a dot to the left and a dash to the right. `path` highlights one letter. */
export default function MorseTree({ path = "", onPick }: { path?: string; onPick?: (ch: string) => void }) {
    const on = (code: string) => path !== "" && path.startsWith(code);
    return (
        <svg viewBox={`0 0 ${TREE_W} ${TREE_H}`} className="w-full rounded-2xl border-2 border-[#1e293b] bg-[#0f172a]" role="img" aria-label="Binary tree of the alphabet. A dot goes left, a dash goes right.">
            {NODES.filter((n) => n.depth > 0).map((n) => {
                const parent = byCode.get(n.code.slice(0, -1))!;
                const a = pos(parent);
                const b = pos(n);
                const hot = on(n.code);
                const dot = n.code.endsWith(".");
                return (
                    <g key={`e${n.code}`}>
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={hot ? "#fbbf24" : "#475569"} strokeWidth={hot ? 3.5 : 1.8} />
                        {dot ? <circle cx={(a.x + b.x) / 2 - 7} cy={(a.y + b.y) / 2 - 2} r={3.6} fill={hot ? "#fde68a" : "#94a3b8"} /> : <rect x={(a.x + b.x) / 2 + 1} y={(a.y + b.y) / 2 - 5} width={13} height={5} rx={2.5} fill={hot ? "#fde68a" : "#94a3b8"} />}
                    </g>
                );
            })}
            {NODES.map((n) => {
                const p = pos(n);
                const hot = on(n.code);
                const isLetter = n.char !== null;
                return (
                    <g key={`n${n.code}`} onClick={isLetter && onPick ? () => onPick(n.char!) : undefined} style={{ cursor: isLetter && onPick ? "pointer" : "default" }}>
                        <circle cx={p.x} cy={p.y} r={11} fill={hot ? "#f59e0b" : isLetter ? "#1e3a5f" : "#1e293b"} stroke={hot ? "#fde68a" : "#64748b"} strokeWidth={hot ? 2.5 : 1.2} />
                        <text x={p.x} y={p.y + 4.5} textAnchor="middle" fontSize={13} fontWeight={700} fill={hot ? "#1c1917" : "#e2e8f0"} fontFamily="ui-sans-serif, system-ui, sans-serif">
                            {n.code === "" ? "▶" : (n.char ?? "")}
                        </text>
                    </g>
                );
            })}
            <text x={PAD_X} y={TREE_H - 10} fontSize={12} fill="#94a3b8" fontFamily="ui-sans-serif, system-ui, sans-serif">
                · dot = go left
            </text>
            <text x={TREE_W - PAD_X - 100} y={TREE_H - 10} fontSize={12} fill="#94a3b8" fontFamily="ui-sans-serif, system-ui, sans-serif">
                − dash = go right
            </text>
        </svg>
    );
}
