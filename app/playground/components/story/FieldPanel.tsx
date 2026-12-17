"use client";

import { CATEGORY, KEYS, KEY_ICON, MESSAGES, SOUNDS, SOUND_ICON, SPECS, TEXTS, type Block, type ChoiceField, type NumField } from "../../story-studio/blocks";
import { NAMES, type Kind } from "../../story-studio/runtime";
import { SpriteArt } from "./art";
import { blockText } from "./Blocks";

type Patch = Partial<Pick<Block, "a" | "b" | "c" | "s">>;

function Num({ f, value, onNudge }: { f: NumField; value: number; onNudge: (delta: number) => void }) {
    const small = f.step;
    const big = f.big && f.big > f.step ? f.big : 0;
    const btn = "h-12 min-w-12 rounded-2xl border-4 border-[#cbd5e1] bg-white px-2 text-xl font-black active:scale-95 disabled:opacity-30";
    return (
        <div>
            <div className="mb-1 text-sm font-bold text-[#475569]">{f.label}</div>
            <div className="flex items-center gap-1.5">
                {big > 0 && (
                    <button type="button" className={btn} onClick={() => onNudge(-big)} disabled={value <= f.min} aria-label={`${f.label}: minus ${big}`}>
                        −{big}
                    </button>
                )}
                <button type="button" className={btn} onClick={() => onNudge(-small)} disabled={value <= f.min} aria-label={`${f.label}: minus ${small}`}>
                    −
                </button>
                <div className="min-w-16 rounded-2xl bg-[#0f172a] px-3 py-2 text-center text-xl font-black text-white" aria-live="polite">
                    {value}
                </div>
                <button type="button" className={btn} onClick={() => onNudge(small)} disabled={value >= f.max} aria-label={`${f.label}: plus ${small}`}>
                    +
                </button>
                {big > 0 && (
                    <button type="button" className={btn} onClick={() => onNudge(big)} disabled={value >= f.max} aria-label={`${f.label}: plus ${big}`}>
                        +{big}
                    </button>
                )}
            </div>
        </div>
    );
}

function Choice({ f, value, others, onPick }: { f: ChoiceField; value: string; others: string[]; onPick: (v: string) => void }) {
    const chip = (on: boolean) => `rounded-2xl border-4 px-3 py-2 text-base font-extrabold active:scale-95 ${on ? "border-[#0f172a] bg-[#fde68a]" : "border-[#cbd5e1] bg-white"}`;
    let items: { v: string; label: React.ReactNode }[] = [];
    if (f.kind === "text") items = TEXTS.map((t) => ({ v: t, label: t }));
    else if (f.kind === "msg") items = MESSAGES.map((m) => ({ v: m, label: `📩 ${m}` }));
    else if (f.kind === "sound") items = SOUNDS.map((s) => ({ v: s, label: `${SOUND_ICON[s]} ${s}` }));
    else if (f.kind === "key") items = KEYS.map((k) => ({ v: k, label: `${KEY_ICON[k]} ${k}` }));
    else
        items = others.map((id) => ({
            v: id,
            label: (
                <span className="flex items-center gap-1.5">
                    <svg viewBox="-50 -50 100 100" width="30" height="30" aria-hidden>
                        <SpriteArt kind={id as Kind} costume={1} />
                    </svg>
                    {NAMES[id as Kind]}
                </span>
            ),
        }));
    return (
        <div>
            <div className="mb-1 text-sm font-bold text-[#475569]">{f.label}</div>
            <div className="flex flex-wrap gap-1.5">
                {items.length === 0 && <div className="text-sm font-bold text-[#64748b]">No other friend on this stage.</div>}
                {items.map((it) => (
                    <button key={it.v} type="button" className={chip(it.v === value)} onClick={() => onPick(it.v)} aria-pressed={it.v === value}>
                        {it.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Edit the values of the picked block with big buttons and pickers. */
export function FieldPanel({ block, others, onNudge, onSet, onDelete, onClose }: { block: Block; others: string[]; onNudge: (key: "a" | "b" | "c", delta: number) => void; onSet: (patch: Patch) => void; onDelete: () => void; onClose: () => void }) {
    const spec = SPECS[block.t];
    const cat = CATEGORY[spec.cat];
    return (
        <div className="rounded-3xl border-4 bg-white p-3" style={{ borderColor: cat.color }} aria-label="Edit the picked block">
            <div className="mb-2 flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-base font-black">
                    {spec.icon} {blockText(block)}
                </span>
                <button type="button" onClick={onDelete} aria-label="Delete this block" className="h-11 rounded-2xl border-4 border-[#fecaca] bg-[#fee2e2] px-3 text-xl active:scale-95">
                    🗑
                </button>
                <button type="button" onClick={onClose} aria-label="Close" className="h-11 rounded-2xl border-4 border-[#cbd5e1] bg-white px-3 text-lg font-black active:scale-95">
                    ✓
                </button>
            </div>
            {spec.fields.length === 0 ? (
                <div className="text-sm font-bold text-[#64748b]">Nothing to change here.</div>
            ) : (
                <div className="space-y-3">
                    {spec.fields.map((f) =>
                        f.kind === "num" ? (
                            <Num key={f.key + f.label} f={f} value={block[f.key] ?? f.min} onNudge={(d) => onNudge(f.key, d)} />
                        ) : (
                            <Choice key={f.label} f={f} value={block.s ?? ""} others={others} onPick={(v) => onSet({ s: v })} />
                        ),
                    )}
                </div>
            )}
        </div>
    );
}
