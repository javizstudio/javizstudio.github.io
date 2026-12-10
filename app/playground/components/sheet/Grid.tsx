"use client";

import { useEffect, useRef, useState } from "react";
import { cfColor, dvList, type Book } from "../../sheet-school/book";
import { FORMAT_NAMES, type NumFmt } from "../../sheet-school/format";
import { addr, colName, cycleRef, inBounds, inRect, MAXC, MAXR, normRect, parseRange, rectStr, type Rect } from "../../sheet-school/refs";
import type { Buffer } from "../../sheet-school/sheet";
import { XErr } from "../../sheet-school/value";

export type Pos = { c: number; r: number };
export type Sel = { a: Pos; f: Pos };
/** Run a change on the book. Return a message to show it (and keep the editor open). */
export type Mutate = (fn: (b: Book) => string | null | void) => string | null;

export const selRect = (s: Sel): Rect => normRect(s.a.c, s.a.r, s.f.c, s.f.r);

type Edit = { c: number; r: number; text: string; src: "cell" | "bar" };

const pointMode = (t: string) => t.startsWith("=") && /[=+\-*/^&(,<>:]$/.test(t);

/** The grid, the formula bar and the toolbar. Selection can use the mouse, touch and the keyboard. */
export function SheetGrid({ book, mutate, sel, setSel, clip, setClip, onUndo, canUndo, hint }: { book: Book; mutate: Mutate; sel: Sel; setSel: (s: Sel) => void; clip: Buffer | null; setClip: (b: Buffer | null) => void; onUndo: () => void; canUndo: boolean; hint: string | null }) {
    const sheet = book.sheet;
    const [edit, setEdit] = useState<Edit | null>(null);
    const [msg, setMsg] = useState<string | null>(null);
    const [showFormulas, setShowFormulas] = useState(false);
    const [fillTo, setFillTo] = useState<Pos | null>(null);
    const [nameText, setNameText] = useState<string | null>(null);
    const box = useRef<HTMLDivElement>(null);
    const dragging = useRef<"select" | "fill" | null>(null);

    const used = sheet.used();
    const cols = Math.min(MAXC, Math.max(8, used.cols + 2));
    const rows = Math.min(MAXR, Math.max(14, used.rows + 4));
    const hidden = book.hidden();
    const rect = selRect(sel);
    const focusCell = addr(sel.f.c, sel.f.r);
    const single = rect.c1 === rect.c2 && rect.r1 === rect.r2;

    useEffect(() => {
        const up = () => {
            dragging.current = null;
        };
        window.addEventListener("pointerup", up);
        return () => window.removeEventListener("pointerup", up);
    }, []);

    const focusGrid = () => setTimeout(() => box.current?.focus({ preventScroll: true }), 0);
    const go = (c: number, r: number, extend = false) => {
        const p = { c: Math.max(0, Math.min(MAXC - 1, c)), r: Math.max(0, Math.min(MAXR - 1, r)) };
        setSel(extend ? { a: sel.a, f: p } : { a: p, f: p });
    };

    function commit(move?: "down" | "right" | "left" | "up" | "stay") {
        if (!edit) return true;
        const a = addr(edit.c, edit.r);
        const err = mutate((b) => b.enter(a, edit.text));
        if (err) {
            setMsg(err);
            return false;
        }
        setMsg(null);
        setEdit(null);
        if (move === "down") go(edit.c, edit.r + 1);
        else if (move === "right") go(edit.c + 1, edit.r);
        else if (move === "left") go(edit.c - 1, edit.r);
        else if (move === "up") go(edit.c, edit.r - 1);
        focusGrid();
        return true;
    }

    function startEdit(text: string, src: "cell" | "bar" = "cell") {
        setMsg(null);
        setEdit({ c: sel.f.c, r: sel.f.r, text, src });
    }

    function clearSelection() {
        mutate((b) => {
            for (let r = rect.r1; r <= rect.r2; r++) for (let c = rect.c1; c <= rect.c2; c++) b.sheet.cells.delete(addr(c, r));
            b.sheet.recalc();
        });
    }

    function doFill(dir: "down" | "right") {
        if (dir === "down" && rect.r2 > rect.r1) mutate((b) => b.sheet.fill({ ...rect, r2: rect.r1 }, rect));
        else if (dir === "right" && rect.c2 > rect.c1) mutate((b) => b.sheet.fill({ ...rect, c2: rect.c1 }, rect));
        else setMsg(dir === "down" ? "Select the cell with the formula and the cells below it, then fill down." : "Select the cell with the formula and the cells to its right, then fill right.");
    }

    function copy() {
        setClip(sheet.copyRect(rect));
    }
    function paste() {
        if (!clip) return;
        mutate((b) => b.sheet.paste(clip, rect.c1, rect.r1));
        setSel({ a: { c: rect.c1, r: rect.r1 }, f: { c: Math.min(MAXC - 1, rect.c1 + clip.raws[0].length - 1), r: Math.min(MAXR - 1, rect.r1 + clip.raws.length - 1) } });
    }

    function onKeyDown(e: React.KeyboardEvent) {
        if (edit) return;
        const k = e.key;
        const mod = e.ctrlKey || e.metaKey;
        if (mod) {
            const l = k.toLowerCase();
            if (l === "c") copy();
            else if (l === "v") paste();
            else if (l === "d") doFill("down");
            else if (l === "r") doFill("right");
            else if (l === "z") onUndo();
            else if (l === "a") setSel({ a: { c: 0, r: 0 }, f: { c: used.cols - 1, r: used.rows - 1 } });
            else return;
            e.preventDefault();
            return;
        }
        const step = (dc: number, dr: number) => {
            e.preventDefault();
            go(sel.f.c + dc, sel.f.r + dr, e.shiftKey);
        };
        if (k === "ArrowDown") step(0, 1);
        else if (k === "ArrowUp") step(0, -1);
        else if (k === "ArrowLeft") step(-1, 0);
        else if (k === "ArrowRight") step(1, 0);
        else if (k === "Enter") {
            e.preventDefault();
            go(sel.f.c, sel.f.r + (e.shiftKey ? -1 : 1));
        } else if (k === "Tab") {
            e.preventDefault();
            go(sel.f.c + (e.shiftKey ? -1 : 1), sel.f.r);
        } else if (k === "F2") {
            e.preventDefault();
            startEdit(sheet.raw(focusCell));
        } else if (k === "Delete" || k === "Backspace") {
            e.preventDefault();
            clearSelection();
        } else if (k === "Escape") setMsg(null);
        else if (k.length === 1 && !e.altKey) {
            e.preventDefault();
            startEdit(k);
        }
    }

    function onEditKey(e: React.KeyboardEvent) {
        e.stopPropagation();
        if (e.key === "F4") {
            e.preventDefault();
            if (edit) setEdit({ ...edit, text: cycleRef(edit.text) });
        } else if (e.key === "Enter") {
            e.preventDefault();
            commit(e.shiftKey ? "up" : "down");
        } else if (e.key === "Tab") {
            e.preventDefault();
            commit(e.shiftKey ? "left" : "right");
        } else if (e.key === "Escape") {
            e.preventDefault();
            setEdit(null);
            setMsg(null);
            focusGrid();
        }
    }

    function cellFromPoint(x: number, y: number): Pos | null {
        const el = document.elementFromPoint(x, y)?.closest("[data-c]") as HTMLElement | null;
        return el ? { c: Number(el.dataset.c), r: Number(el.dataset.r) } : null;
    }

    function onCellDown(e: React.PointerEvent, c: number, r: number) {
        if (e.button !== 0) return;
        if (edit && edit.text.startsWith("=") && pointMode(edit.text)) {
            e.preventDefault();
            setEdit({ ...edit, text: edit.text + addr(c, r) });
            return;
        }
        if (edit && !commit()) return;
        dragging.current = "select";
        setSel(e.shiftKey ? { a: sel.a, f: { c, r } } : { a: { c, r }, f: { c, r } });
        focusGrid();
    }

    function onMove(e: React.PointerEvent) {
        if (!dragging.current || e.buttons === 0) return;
        const p = cellFromPoint(e.clientX, e.clientY);
        if (!p) return;
        if (dragging.current === "select") {
            if (p.c !== sel.f.c || p.r !== sel.f.r) setSel({ a: sel.a, f: p });
        } else setFillTo(p);
    }

    function fillRect(to: Pos): Rect | null {
        const dr = to.r - rect.r2;
        const dc = to.c - rect.c2;
        if (dr <= 0 && dc <= 0) return null;
        return dr >= dc ? { ...rect, r2: to.r } : { ...rect, c2: to.c };
    }

    function endFill() {
        const to = fillTo;
        dragging.current = null;
        setFillTo(null);
        const dest = to && fillRect(to);
        if (!dest) return;
        mutate((b) => b.sheet.fill(rect, dest));
        setSel({ a: { c: dest.c1, r: dest.r1 }, f: { c: dest.c2, r: dest.r2 } });
    }

    const preview = fillTo ? fillRect(fillTo) : null;
    const raw = sheet.raw(focusCell);
    const barText = edit ? edit.text : raw;
    const spillOf = sheet.spillAnchor(focusCell);
    const list = dvList(book.dv, sel.f.c, sel.f.r);
    const fmt = sheet.fmt(focusCell);
    const fmtKind = fmt?.kind ?? "general";

    const setFormat = (f: NumFmt) => mutate((b) => b.format(rectStr(rect), f));
    const tool = "rounded-lg border-2 border-border bg-card px-2 py-1 text-xs font-semibold hover:bg-accent disabled:opacity-40 sm:text-sm";

    return (
        <section aria-label="Spreadsheet" className="flex min-h-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" className={tool} onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)">
                    ↩ Undo
                </button>
                <button type="button" className={tool} onClick={copy} title="Copy (Ctrl+C)">
                    Copy
                </button>
                <button type="button" className={tool} onClick={paste} disabled={!clip} title="Paste (Ctrl+V). Relative references move.">
                    Paste
                </button>
                <button type="button" className={tool} onClick={() => doFill("down")} title="Fill down (Ctrl+D)">
                    ⬇ Fill
                </button>
                <button type="button" className={tool} onClick={() => doFill("right")} title="Fill right (Ctrl+R)">
                    ➡ Fill
                </button>
                <select aria-label="Number format" value={fmtKind} onChange={(e) => setFormat({ kind: e.target.value as NumFmt["kind"] })} className={tool}>
                    {Object.entries(FORMAT_NAMES).map(([k, v]) => (
                        <option key={k} value={k}>
                            {v}
                        </option>
                    ))}
                </select>
                <button type="button" className={tool} title="More decimals" onClick={() => setFormat({ kind: fmtKind === "general" ? "number" : fmtKind, dp: Math.min(8, (fmt?.dp ?? (fmtKind === "percent" ? 0 : 2)) + 1) })}>
                    .0+
                </button>
                <button type="button" className={tool} title="Fewer decimals" onClick={() => setFormat({ kind: fmtKind === "general" ? "number" : fmtKind, dp: Math.max(0, (fmt?.dp ?? (fmtKind === "percent" ? 0 : 2)) - 1) })}>
                    .0−
                </button>
                <button type="button" className={tool} title="Sort the table A to Z by this column" onClick={() => setMsg(mutate((b) => b.sort(focusCell, true)))}>
                    A→Z
                </button>
                <button type="button" className={tool} title="Sort the table Z to A by this column" onClick={() => setMsg(mutate((b) => b.sort(focusCell, false)))}>
                    Z→A
                </button>
                <button type="button" className={`${tool} ${showFormulas ? "bg-sunny/40" : ""}`} aria-pressed={showFormulas} onClick={() => setShowFormulas((v) => !v)} title="Show the formulas instead of their results">
                    ƒx Show formulas
                </button>
            </div>

            <div className="flex items-center gap-1.5">
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        const g = parseRange(nameText ?? "");
                        if (g && inBounds(g.c2, g.r2)) setSel({ a: { c: g.c1, r: g.r1 }, f: { c: g.c2, r: g.r2 } });
                        setNameText(null);
                        focusGrid();
                    }}
                >
                    <input aria-label="Cell address. Type a range like A1:B6 and press Enter to select it." value={nameText ?? rectStr(rect)} onChange={(e) => setNameText(e.target.value)} onBlur={() => setNameText(null)} onFocus={(e) => e.target.select()} className="w-20 rounded-lg border-2 border-border bg-card px-2 py-1 text-center font-mono text-sm sm:w-28" />
                </form>
                <span aria-hidden="true" className="font-serif text-sm italic text-muted-foreground">
                    fx
                </span>
                {list && !edit ? (
                    <select aria-label="Pick a value from the list" value={raw} onChange={(e) => setMsg(mutate((b) => b.enter(focusCell, e.target.value)))} className="min-w-0 flex-1 rounded-lg border-2 border-border bg-card px-2 py-1 font-mono text-sm">
                        <option value="">(empty)</option>
                        {list.map((x) => (
                            <option key={x} value={x}>
                                {x}
                            </option>
                        ))}
                    </select>
                ) : (
                    <input
                        aria-label="Formula bar"
                        value={barText}
                        placeholder={spillOf ? `Spilled from ${spillOf}` : ""}
                        onFocus={() => !edit && startEdit(raw, "bar")}
                        onChange={(e) => (edit ? setEdit({ ...edit, text: e.target.value }) : setEdit({ c: sel.f.c, r: sel.f.r, text: e.target.value, src: "bar" }))}
                        onKeyDown={onEditKey}
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        className="min-w-0 flex-1 rounded-lg border-2 border-border bg-card px-2 py-1 font-mono text-sm"
                    />
                )}
                {edit && (
                    <>
                        <button type="button" className={tool} onClick={() => commit("stay")} aria-label="Accept" title="Accept (Enter)">
                            ✔
                        </button>
                        <button
                            type="button"
                            className={tool}
                            onClick={() => {
                                setEdit(null);
                                setMsg(null);
                                focusGrid();
                            }}
                            aria-label="Cancel"
                            title="Cancel (Esc)"
                        >
                            ✖
                        </button>
                    </>
                )}
            </div>

            {(msg || hint) && (
                <p role="status" className={`rounded-lg px-2 py-1 text-sm ${msg ? "bg-coral/25" : "bg-sunny/30"}`}>
                    {msg ? `⚠ ${msg}` : hint}
                </p>
            )}
            {sheet.circular.size > 0 && (
                <p role="status" className="rounded-lg bg-coral/25 px-2 py-1 text-sm">
                    ⚠ Circular reference: {[...sheet.circular].slice(0, 4).join(", ")} use themselves. They show #REF! until you fix the formula.
                </p>
            )}

            <div
                ref={box}
                tabIndex={0}
                role="grid"
                aria-label="Sheet. Use the arrow keys to move, type to enter, F2 to edit."
                aria-rowcount={rows + 1}
                aria-colcount={cols + 1}
                onKeyDown={onKeyDown}
                onPointerMove={onMove}
                onPointerUp={() => (dragging.current === "fill" ? endFill() : (dragging.current = null))}
                className="max-h-[26rem] overflow-auto rounded-xl border-2 border-border bg-white text-[#0f172a] outline-none focus-visible:ring-4 focus-visible:ring-primary/40 lg:max-h-[30rem]"
            >
                <table className="border-collapse select-none text-[13px]">
                    <thead className="sticky top-0 z-20">
                        <tr>
                            <th className="sticky left-0 z-30 h-6 w-10 min-w-10 border border-[#cbd5e1] bg-[#e2e8f0]" />
                            {Array.from({ length: cols }, (_, c) => (
                                <th key={c} className={`h-6 w-24 min-w-24 border border-[#cbd5e1] text-xs font-semibold ${c >= rect.c1 && c <= rect.c2 ? "bg-[#bfdbfe]" : "bg-[#e2e8f0]"}`}>
                                    {colName(c)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: rows }, (_, r) => {
                            if (hidden.has(r)) return null;
                            return (
                                <tr key={r}>
                                    <th className={`sticky left-0 z-10 h-7 border border-[#cbd5e1] text-xs font-semibold ${r >= rect.r1 && r <= rect.r2 ? "bg-[#bfdbfe]" : "bg-[#e2e8f0]"}`}>{r + 1}</th>
                                    {Array.from({ length: cols }, (_, c) => {
                                        const a = addr(c, r);
                                        const v = sheet.value(a);
                                        const isFocus = c === sel.f.c && r === sel.f.r;
                                        const inSel = inRect(rect, c, r);
                                        const bg = cfColor(sheet, book.cf, a, c, r);
                                        const editing = edit && edit.c === c && edit.r === r;
                                        const err = v instanceof XErr;
                                        const shown = showFormulas && sheet.isFormula(a) ? sheet.raw(a) : sheet.text(a);
                                        const align = typeof v === "number" && !showFormulas ? "text-right" : typeof v === "boolean" || err ? "text-center" : "text-left";
                                        const inClip = clip && inRect({ c1: clip.c, r1: clip.r, c2: clip.c + clip.raws[0].length - 1, r2: clip.r + clip.raws.length - 1 }, c, r);
                                        const inPrev = preview && inRect(preview, c, r) && !inSel;
                                        return (
                                            <td
                                                key={c}
                                                role="gridcell"
                                                aria-selected={inSel}
                                                data-c={c}
                                                data-r={r}
                                                onPointerDown={(e) => onCellDown(e, c, r)}
                                                onDoubleClick={() => startEdit(sheet.raw(a))}
                                                style={bg && !inSel ? { backgroundColor: bg } : undefined}
                                                className={`relative h-7 w-24 min-w-24 max-w-24 border border-[#e2e8f0] px-1 ${align} ${err ? "font-semibold text-[#b91c1c]" : ""} ${inSel && !isFocus ? "bg-[#dbeafe]" : ""} ${inClip ? "outline-dashed outline-2 -outline-offset-2 outline-[#16a34a]" : ""} ${inPrev ? "bg-[#dcfce7] outline-dashed outline-1 -outline-offset-1 outline-[#16a34a]" : ""} ${isFocus ? "z-10 outline outline-2 -outline-offset-1 outline-[#2563eb]" : ""}`}
                                            >
                                                {editing && edit.src === "cell" ? (
                                                    <input autoFocus value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} onKeyDown={onEditKey} onPointerDown={(e) => e.stopPropagation()} aria-label={`Edit ${a}`} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="absolute left-0 top-0 z-30 h-7 min-w-full bg-white px-1 font-mono text-[13px] outline outline-2 outline-[#2563eb]" style={{ width: `${Math.max(6, edit.text.length + 2)}ch` }} />
                                                ) : (
                                                    <span className={`block truncate ${showFormulas && sheet.isFormula(a) ? "font-mono text-xs" : ""}`}>{editing ? edit.text : shown}</span>
                                                )}
                                                {c === rect.c2 && r === rect.r2 && !edit && (
                                                    <span
                                                        data-handle
                                                        role="presentation"
                                                        title="Drag to fill down or right"
                                                        onPointerDown={(e) => {
                                                            e.stopPropagation();
                                                            e.preventDefault();
                                                            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                                                            dragging.current = "fill";
                                                        }}
                                                        className="absolute -bottom-1.5 -right-1.5 z-20 h-3.5 w-3.5 cursor-crosshair touch-none rounded-sm border-2 border-white bg-[#16a34a]"
                                                    />
                                                )}
                                            </td>
                                        );
                                    })}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            <p className="text-xs text-muted-foreground">
                {single ? "Click a cell and type. Enter moves down, Tab moves right, F2 edits." : `${(rect.r2 - rect.r1 + 1) * (rect.c2 - rect.c1 + 1)} cells selected.`} Drag the green square to fill. Type a range like A1:B6 in the address box to select it.
            </p>
        </section>
    );
}
