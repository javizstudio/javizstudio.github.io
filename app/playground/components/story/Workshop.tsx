"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, SPECS, isC, isHat, makeBlock, type Block, type BlockType, type Category, type Program } from "../../story-studio/blocks";
import { addAfter, addBlock, addScript, locate, moveBlock, nextIdNumber, nudge, removeBlock, setField, type Fail, type Res, type Where } from "../../story-studio/edit";
import { NAMES, type Kind, type SpriteSetup } from "../../story-studio/runtime";
import { sfx, unlockAudio } from "../../story-studio/sound";
import { SpriteArt } from "./art";
import { BlockFace, PaletteBlock, ScriptView } from "./Blocks";
import { FieldPanel } from "./FieldPanel";

const WHY: Record<Fail, string> = {
    full: "😮 This friend has too many blocks.",
    depth: "😮 Too many loops inside loops.",
    hat: "👆 Start blocks begin a new script.",
    loop: "🌀 A loop cannot go inside itself.",
    missing: "🤔 There is no place for it there.",
    scripts: "😮 This friend has too many scripts.",
};

type Props = {
    setups: SpriteSetup[];
    program: Program;
    onChange: (p: Program) => void;
    allow: BlockType[];
    /** True while the story is running. Editing is paused then. */
    running: boolean;
    active: Set<string>;
    sprite: string;
    onSprite: (id: string) => void;
    /** Called before every edit. Return false to refuse (the story is running). */
    canEdit: () => boolean;
};

type Src = { t: BlockType; id?: string };

/** The block editor: sprite tabs, the scripts of one sprite, a value panel and the palette. */
export function Workshop({ setups, program, onChange, allow, running, active, sprite, onSprite, canEdit }: Props) {
    const progRef = useRef(program);
    const counter = useRef(1);
    const [selected, setSelected] = useState<string | null>(null);
    const [activeScript, setActiveScript] = useState<string | null>(null);
    const [ghost, setGhost] = useState<{ t: BlockType; x: number; y: number } | null>(null);
    const [dragging, setDragging] = useState<string | null>(null);
    const [msg, setMsg] = useState("");
    const [shake, setShake] = useState(false);
    const cats = useMemo(() => CATEGORIES.filter((c) => allow.some((t) => SPECS[t].cat === c.id)), [allow]);
    const [cat, setCat] = useState<Category>(cats[0]?.id ?? "events");
    useEffect(() => {
        progRef.current = program;
    });

    const others = setups.map((s) => s.id).filter((id) => id !== sprite);
    const scripts = program.scripts[sprite] ?? [];
    const selLoc = selected ? locate(program, selected) : null;
    const picked = selLoc && selLoc.sprite === sprite ? selLoc.block : null;

    const newId = () => {
        counter.current = Math.max(counter.current, nextIdNumber(progRef.current));
        return `u${counter.current++}`;
    };
    const commit = (p: Program) => {
        progRef.current = p;
        onChange(p);
    };
    const refuse = (text: string) => {
        setMsg(text);
        setShake(true);
        sfx.nope();
        setTimeout(() => setShake(false), 450);
    };
    const accept = (res: Res, pickId?: string, scriptId?: string) => {
        if (!res.ok) {
            refuse(WHY[res.why]);
            return false;
        }
        commit(res.program);
        setMsg("");
        sfx.click();
        if (pickId !== undefined) setSelected(pickId);
        if (scriptId) setActiveScript(scriptId);
        return true;
    };

    const tapPalette = (t: BlockType) => {
        if (!canEdit()) return;
        const p = progRef.current;
        const nb = makeBlock(t, newId(), others);
        if (isHat(t)) {
            const sid = newId();
            accept(addScript(p, sprite, nb, sid), nb.id, sid);
            return;
        }
        const sel = selected ? locate(p, selected) : null;
        if (sel && sel.sprite === sprite) {
            const res = !sel.hat && isC(sel.block.t) ? addBlock(p, { script: sel.script, container: sel.block.id }, nb) : addAfter(p, sel.block.id, nb);
            accept(res, nb.id, sel.script);
            return;
        }
        const list = p.scripts[sprite] ?? [];
        const sc = list.find((s) => s.id === activeScript) ?? list[list.length - 1];
        if (!sc) {
            refuse("🚩 Start with a yellow block first.");
            return;
        }
        accept(addBlock(p, { script: sc.id }, nb), nb.id, sc.id);
    };

    const deleteBlock = (id: string) => {
        if (!canEdit()) return;
        commit(removeBlock(progRef.current, id));
        setSelected((s) => (s === id ? null : s));
        setMsg("");
        sfx.trash();
    };

    const drop = (src: Src, x: number, y: number) => {
        const els = document.elementsFromPoint(x, y);
        const has = (a: string) => els.find((el) => el.hasAttribute(a));
        if (has("data-trash")) {
            if (src.id) deleteBlock(src.id);
            return;
        }
        if (has("data-palette")) {
            if (src.id) deleteBlock(src.id); // dropped back on the palette: it goes away
            return;
        }
        const p = progRef.current;
        if (isHat(src.t)) {
            if (src.id || !has("data-panel")) return;
            const nb = makeBlock(src.t, newId(), others);
            const sid = newId();
            accept(addScript(p, sprite, nb, sid), nb.id, sid);
            return;
        }
        const body = has("data-body") as HTMLElement | undefined;
        const card = has("data-card") as HTMLElement | undefined;
        let where: Where | null = null;
        let index: number | undefined;
        if (body) {
            where = { script: body.dataset.script ?? "", container: body.dataset.body || undefined };
            const kids = Array.from(body.children).filter((c) => c.hasAttribute("data-bid") && c.getAttribute("data-bid") !== src.id);
            index = kids.length;
            for (let i = 0; i < kids.length; i++) {
                const r = kids[i].getBoundingClientRect();
                if (y < r.top + r.height / 2) {
                    index = i;
                    break;
                }
            }
        } else if (card) where = { script: card.dataset.card ?? "" };
        else if (has("data-panel")) {
            const list = p.scripts[sprite] ?? [];
            const sc = list.find((s) => s.id === activeScript) ?? list[list.length - 1];
            if (sc) where = { script: sc.id };
        }
        if (!where) {
            if (has("data-panel")) refuse("🚩 Start with a yellow block first.");
            return;
        }
        const nb = src.id ? null : makeBlock(src.t, newId(), others);
        const res = src.id ? moveBlock(p, src.id, where, index) : addBlock(p, where, nb as Block, index);
        accept(res, src.id ?? nb?.id, where.script);
    };

    const startDrag = (e: React.PointerEvent, src: Src) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        unlockAudio();
        if (!canEdit()) return;
        e.preventDefault();
        const sx = e.clientX;
        const sy = e.clientY;
        let moved = false;
        const move = (ev: PointerEvent) => {
            if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
                moved = true;
                setDragging(src.id ?? null);
            }
            if (moved) setGhost({ t: src.t, x: ev.clientX, y: ev.clientY });
        };
        const end = (ev: PointerEvent, cancelled: boolean) => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", cancel);
            setGhost(null);
            setDragging(null);
            if (cancelled) return;
            if (!moved) {
                if (src.id) {
                    const id = src.id;
                    setSelected((s) => (s === id ? null : id));
                    const loc = locate(progRef.current, id);
                    if (loc) setActiveScript(loc.script);
                    sfx.click();
                } else tapPalette(src.t);
            } else drop(src, ev.clientX, ev.clientY);
        };
        const up = (ev: PointerEvent) => end(ev, false);
        const cancel = (ev: PointerEvent) => end(ev, true);
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
    };

    const handlers = { onDown: (e: React.PointerEvent, b: Block) => startDrag(e, { t: b.t, id: b.id }) };
    const catBlocks = allow.filter((t) => SPECS[t].cat === cat);
    const curCat = cats.find((c) => c.id === cat) ?? cats[0];

    return (
        <div className="space-y-3">
            <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Friends">
                {setups.map((s) => {
                    const n = (program.scripts[s.id] ?? []).length;
                    const on = s.id === sprite;
                    return (
                        <button
                            key={s.id}
                            type="button"
                            role="tab"
                            aria-selected={on}
                            onClick={() => {
                                onSprite(s.id);
                                setSelected(null);
                                setActiveScript(null);
                                sfx.click();
                            }}
                            className={`relative flex shrink-0 items-center gap-1.5 rounded-2xl border-4 px-2 py-1 text-base font-black active:scale-95 ${on ? "border-[#0f172a] bg-[#fde68a]" : "border-[#cbd5e1] bg-white"}`}
                        >
                            <svg viewBox="-50 -50 100 100" width="38" height="38" aria-hidden>
                                <SpriteArt kind={s.id as Kind} costume={1} />
                            </svg>
                            {NAMES[s.id as Kind]}
                            {n > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0f172a] px-1 text-xs text-white">{n}</span>}
                        </button>
                    );
                })}
            </div>

            <div data-panel="" className={`min-h-[120px] space-y-2 rounded-3xl border-4 bg-[#f8fafc] p-2 ${shake ? "border-[#ef4444]" : "border-[#cbd5e1]"}`}>
                {scripts.length === 0 && (
                    <div className="flex min-h-[96px] items-center justify-center p-3 text-center text-base font-extrabold text-[#64748b]">
                        👇 Tap a yellow block to start {NAMES[sprite as Kind]}&apos;s script.
                    </div>
                )}
                {scripts.map((s) => (
                    <ScriptView key={s.id} script={s} handlers={handlers} selected={selected} active={active} dragging={dragging} disabled={running} picked={s.id === activeScript} />
                ))}
            </div>
            <div className="min-h-[24px] text-center text-sm font-black text-[#334155]" aria-live="polite">
                {msg}
            </div>

            {picked && (
                <FieldPanel
                    block={picked}
                    others={others}
                    onNudge={(key, d) => canEdit() && commit(nudge(progRef.current, picked.id, key, d))}
                    onSet={(patch) => {
                        if (!canEdit()) return;
                        commit(setField(progRef.current, picked.id, patch));
                        sfx.click();
                    }}
                    onDelete={() => deleteBlock(picked.id)}
                    onClose={() => setSelected(null)}
                />
            )}

            <div data-palette="" className="rounded-3xl border-4 border-[#cbd5e1] bg-white p-2">
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    {cats.map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            onClick={() => setCat(c.id)}
                            aria-pressed={c.id === curCat?.id}
                            className={`rounded-2xl border-b-4 px-2.5 py-1.5 text-sm font-black text-white active:scale-95 ${c.id === curCat?.id ? "ring-4 ring-[#0f172a]" : "opacity-80"}`}
                            style={{ background: c.color, borderColor: c.edge }}
                        >
                            {c.icon} {c.name}
                        </button>
                    ))}
                    <button
                        type="button"
                        data-trash=""
                        aria-label="Trash. Drop a block here, or tap to delete the picked block"
                        onClick={() => selected && deleteBlock(selected)}
                        className={`ml-auto h-11 w-14 rounded-2xl border-4 border-dashed text-2xl ${ghost && dragging ? "border-[#ef4444] bg-[#fee2e2]" : "border-[#94a3b8] bg-[#f1f5f9]"}`}
                    >
                        🗑
                    </button>
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                    {catBlocks.map((t) => (
                        <PaletteBlock key={t} t={t} block={makeBlock(t, `pal-${t}`, others)} disabled={running} onDown={(e) => startDrag(e, { t })} onKey={() => tapPalette(t)} />
                    ))}
                </div>
            </div>

            {ghost && (
                <div className="pointer-events-none fixed z-50 w-56" style={{ left: ghost.x, top: ghost.y, transform: "translate(-50%, -60%) scale(1.05)" }}>
                    <BlockFace b={makeBlock(ghost.t, "ghost", others)} />
                </div>
            )}
        </div>
    );
}
