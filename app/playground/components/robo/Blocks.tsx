"use client";

import type { Block, BlockKind } from "../../robo-lights/engine";

export const BLOCK_COLOR: Record<BlockKind, { bg: string; edge: string }> = {
    fwd: { bg: "#3b82f6", edge: "#1d4ed8" },
    left: { bg: "#a855f7", edge: "#7e22ce" },
    right: { bg: "#a855f7", edge: "#7e22ce" },
    jump: { bg: "#f97316", edge: "#c2410c" },
    light: { bg: "#eab308", edge: "#a16207" },
    rep: { bg: "#14b8a6", edge: "#0f766e" },
    p1: { bg: "#ec4899", edge: "#be185d" },
};

export const BLOCK_NAME: Record<BlockKind, string> = {
    fwd: "Go forward",
    left: "Turn left",
    right: "Turn right",
    jump: "Jump",
    light: "Light the bulb",
    rep: "Repeat",
    p1: "Run P1",
};

const PATHS: Record<Exclude<BlockKind, "p1">, string> = {
    fwd: "M12 21V4 M5 11l7-7 7 7",
    left: "M18 21v-8a5 5 0 0 0-5-5H5 M10 2.5 4.5 8l5.5 5.5",
    right: "M6 21v-8a5 5 0 0 1 5-5h8 M14 2.5 19.5 8 14 13.5",
    jump: "M3 19C5 6 15 6 19 16 M14 16l5.5 1.5 1.5-5.5",
    light: "M9.5 18.5h5 M10.5 21.5h3 M12 3a6.5 6.5 0 0 0-3.6 11.9c.7.5 1.1 1.2 1.1 2h5c0-.8.4-1.5 1.1-2A6.5 6.5 0 0 0 12 3z",
    rep: "M4 12a8 6 0 0 1 14-3.5 M19 3v5.5h-5.5 M20 12a8 6 0 0 1-14 3.5 M5 21v-5.5h5.5",
};

export function BlockIcon({ kind, size = 28 }: { kind: BlockKind; size?: number }) {
    if (kind === "p1")
        return (
            <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
                <text x="12" y="17.5" textAnchor="middle" fontSize="15" fontWeight="900" fill="#fff" fontFamily="system-ui, sans-serif">
                    P1
                </text>
            </svg>
        );
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} fill={kind === "light" ? "#fef9c3" : "none"} stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={PATHS[kind]} />
        </svg>
    );
}

/** A big picture block. */
export function BlockFace({ kind, size = 56, n, glow = false, selected = false, dim = false }: { kind: BlockKind; size?: number; n?: number; glow?: boolean; selected?: boolean; dim?: boolean }) {
    const c = BLOCK_COLOR[kind];
    return (
        <div
            className="relative flex shrink-0 items-center justify-center rounded-2xl transition-transform"
            style={{
                width: size,
                height: size,
                background: c.bg,
                boxShadow: `0 4px 0 ${c.edge}${glow ? ", 0 0 0 4px #fde047, 0 0 18px 6px #fde047" : selected ? ", 0 0 0 4px #0f172a" : ""}`,
                transform: glow ? "scale(1.12)" : undefined,
                opacity: dim ? 0.35 : 1,
            }}
        >
            <BlockIcon kind={kind} size={Math.round(size * 0.52)} />
            {n !== undefined && <span className="absolute -right-1 -top-1 rounded-full bg-white px-1.5 text-xs font-black text-[#0f766e] shadow">{n}</span>}
        </div>
    );
}

export type LaneHandlers = {
    /** Pointer went down on a placed block (to drag or tap it). */
    onDown: (e: React.PointerEvent, block: Block) => void;
    onRepDelta: (id: string, delta: number) => void;
};

export function EmptySlot({ size = 56 }: { size?: number }) {
    return <div className="shrink-0 rounded-2xl border-2 border-dashed border-[#94a3b8]/70 bg-white/40" style={{ width: size, height: size }} />;
}

function PlacedBlock({ block, h, active, selected, dragging, disabled }: { block: Block; h: LaneHandlers; active: Set<string>; selected: string | null; dragging: string | null; disabled: boolean }) {
    if (block.t !== "rep") {
        return (
            <div data-bid={block.id} aria-label={BLOCK_NAME[block.t]} onPointerDown={(e) => h.onDown(e, block)} className={`touch-none ${disabled ? "" : "cursor-grab"}`}>
                <BlockFace kind={block.t} glow={active.has(block.id)} selected={selected === block.id} dim={dragging === block.id} />
            </div>
        );
    }
    const c = BLOCK_COLOR.rep;
    return (
        <div
            data-bid={block.id}
            aria-label={`Repeat ${block.n} times`}
            className="rounded-2xl p-1.5 transition-transform"
            style={{
                background: "#ccfbf1",
                border: `4px solid ${c.bg}`,
                opacity: dragging === block.id ? 0.35 : 1,
                boxShadow: active.has(block.id) ? "0 0 0 4px #fde047, 0 0 18px 6px #fde047" : selected === block.id ? "0 0 0 4px #0f172a" : `0 4px 0 ${c.edge}`,
            }}
        >
            <div className="flex touch-none items-center gap-1.5" onPointerDown={(e) => h.onDown(e, block)}>
                <BlockFace kind="rep" size={44} />
                <button
                    type="button"
                    aria-label="Fewer times"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => h.onRepDelta(block.id, -1)}
                    disabled={disabled}
                    className="h-9 w-9 rounded-full bg-white text-xl font-black text-[#0f766e] shadow active:scale-90"
                >
                    −
                </button>
                <span className="w-6 text-center text-2xl font-black text-[#0f766e]">{block.n}</span>
                <button
                    type="button"
                    aria-label="More times"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => h.onRepDelta(block.id, 1)}
                    disabled={disabled}
                    className="h-9 w-9 rounded-full bg-white text-xl font-black text-[#0f766e] shadow active:scale-90"
                >
                    +
                </button>
            </div>
            <div data-body={block.id} className="mt-1.5 flex min-h-[52px] flex-wrap items-center gap-1.5 rounded-xl border-2 border-dashed border-[#14b8a6]/60 bg-white/60 p-1">
                {block.body.map((b) => (
                    <PlacedBlock key={b.id} block={b} h={h} active={active} selected={selected} dragging={dragging} disabled={disabled} />
                ))}
                {block.body.length === 0 && <span className="px-2 text-sm font-bold text-[#0f766e]/70">⤵</span>}
            </div>
        </div>
    );
}

export function Lane({
    name,
    list,
    used,
    limit,
    handlers,
    active,
    selected,
    dragging,
    disabled,
    picked,
    onPick,
    shake,
}: {
    name: "main" | "p1";
    list: Block[];
    used: number;
    limit: number;
    handlers: LaneHandlers;
    active: Set<string>;
    selected: string | null;
    dragging: string | null;
    disabled: boolean;
    picked: boolean;
    onPick: () => void;
    shake: boolean;
}) {
    const empties = Math.max(0, limit - used);
    const isP1 = name === "p1";
    return (
        <div className={`rounded-3xl border-4 p-2 ${picked ? (isP1 ? "border-[#ec4899] bg-[#fdf2f8]" : "border-[#3b82f6] bg-[#eff6ff]") : "border-[#cbd5e1] bg-white"} ${shake ? "animate-pulse" : ""}`}>
            <button type="button" onClick={onPick} className="mb-1.5 flex w-full items-center gap-2 text-left" aria-label={isP1 ? "P1 lane" : "Main lane"}>
                <span className={`rounded-full px-3 py-0.5 text-sm font-black text-white ${isP1 ? "bg-[#ec4899]" : "bg-[#3b82f6]"}`}>{isP1 ? "P1" : "▶ Go"}</span>
                <span className="text-sm font-black text-[#475569]">
                    {used}/{limit}
                </span>
            </button>
            <div data-lane={name} className="flex min-h-[64px] flex-wrap items-center gap-2 rounded-2xl p-1">
                {list.map((b) => (
                    <PlacedBlock key={b.id} block={b} h={handlers} active={active} selected={selected} dragging={dragging} disabled={disabled} />
                ))}
                {Array.from({ length: Math.min(empties, 14) }, (_, i) => (
                    <EmptySlot key={i} />
                ))}
            </div>
        </div>
    );
}
