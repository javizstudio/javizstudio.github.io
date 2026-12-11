"use client";

import { CATEGORY, SPECS, describe, isC, isHat, type Block, type BlockType, type Script } from "../../story-studio/blocks";
import { NAMES, type Kind } from "../../story-studio/runtime";

export type DragHandlers = {
    onDown: (e: React.PointerEvent, b: Block) => void;
};

/** The words on a block. Sprite ids become friendly names. */
export function blockText(b: Block): string {
    const text = describe(b);
    if ((b.t === "point" || b.t === "iftouch") && b.s && b.s in NAMES) return text.replace(b.s, NAMES[b.s as Kind]);
    return text;
}

export function BlockFace({ b, selected = false, active = false, faded = false, header = false }: { b: Block; selected?: boolean; active?: boolean; faded?: boolean; header?: boolean }) {
    const spec = SPECS[b.t];
    const cat = CATEGORY[spec.cat];
    const hat = isHat(b.t);
    return (
        <div
            className={`flex min-h-[40px] items-center gap-2 border-b-4 px-3 py-1.5 text-[15px] font-extrabold leading-tight text-white shadow-sm ${hat ? "rounded-t-[22px] rounded-b-xl pt-2" : header ? "rounded-t-xl rounded-b-sm" : "rounded-xl"} ${faded ? "opacity-40" : ""} ${selected ? "ring-4 ring-[#0f172a]" : ""} ${active ? "ring-4 ring-[#fde047]" : ""}`}
            style={{ background: cat.color, borderColor: cat.edge }}
        >
            <span className="text-lg" aria-hidden>
                {spec.icon}
            </span>
            <span className="min-w-0 break-words">{blockText(b)}</span>
        </div>
    );
}

type ListProps = {
    list: Block[];
    scriptId: string;
    container?: string;
    handlers: DragHandlers;
    selected: string | null;
    active: Set<string>;
    dragging: string | null;
    disabled: boolean;
};

function BlockList({ list, scriptId, container, handlers, selected, active, dragging, disabled }: ListProps) {
    return (
        <div data-body={container ?? ""} data-script={scriptId} className="min-h-[14px] space-y-1">
            {list.map((b) => {
                const faded = dragging === b.id;
                if (!isC(b.t)) {
                    return (
                        <div key={b.id} data-bid={b.id} onPointerDown={(e) => handlers.onDown(e, b)} className={`touch-none ${disabled ? "" : "cursor-grab"}`}>
                            <BlockFace b={b} selected={selected === b.id} active={active.has(b.id)} faded={faded} />
                        </div>
                    );
                }
                const cat = CATEGORY[SPECS[b.t].cat];
                return (
                    <div key={b.id} data-bid={b.id} className={faded ? "opacity-40" : ""}>
                        <div onPointerDown={(e) => handlers.onDown(e, b)} className={`touch-none ${disabled ? "" : "cursor-grab"}`}>
                            <BlockFace b={b} header selected={selected === b.id} active={active.has(b.id)} />
                        </div>
                        <div className="ml-3 border-l-[12px] pl-2 pt-1" style={{ borderColor: cat.color }}>
                            <BlockList list={b.body ?? []} scriptId={scriptId} container={b.id} handlers={handlers} selected={selected} active={active} dragging={dragging} disabled={disabled} />
                        </div>
                        <div className="h-3 rounded-b-xl border-b-4" style={{ background: cat.color, borderColor: cat.edge }} />
                    </div>
                );
            })}
        </div>
    );
}

export function ScriptView({ script, handlers, selected, active, dragging, disabled, picked }: { script: Script; handlers: DragHandlers; selected: string | null; active: Set<string>; dragging: string | null; disabled: boolean; picked: boolean }) {
    return (
        <div data-card={script.id} className={`rounded-2xl border-2 bg-white p-2 ${picked ? "border-[#38bdf8]" : "border-[#e2e8f0]"}`}>
            <div data-bid={script.hat.id} onPointerDown={(e) => handlers.onDown(e, script.hat)} className={`touch-none ${disabled ? "" : "cursor-grab"}`}>
                <BlockFace b={script.hat} selected={selected === script.hat.id} active={active.has(script.hat.id)} />
            </div>
            <div className="ml-2 border-l-4 border-[#e2e8f0] pl-2 pt-1">
                <BlockList list={script.body} scriptId={script.id} handlers={handlers} selected={selected} active={active} dragging={dragging} disabled={disabled} />
            </div>
        </div>
    );
}

/** A block in the palette. */
export function PaletteBlock({ t, block, onDown, onKey, disabled }: { t: BlockType; block: Block; onDown: (e: React.PointerEvent) => void; onKey: () => void; disabled: boolean }) {
    return (
        <div
            role="button"
            tabIndex={0}
            aria-label={SPECS[t].name}
            onPointerDown={onDown}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onKey();
                }
            }}
            className={`touch-none ${disabled ? "opacity-40" : "cursor-grab"}`}
        >
            <BlockFace b={block} header={isC(t)} />
        </div>
    );
}
