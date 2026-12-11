"use client";

import type { Input, Question } from "../../fraction-pizza/generators";
import { VisualView } from "./Visuals";

export type Draft = { text: string; w: string; n: string; d: string; shaded: number[]; parts: number; tap: number | null };

export const EMPTY_DRAFT: Draft = { text: "", w: "", n: "", d: "", shaded: [], parts: 1, tap: null };

const num = (s: string): number | null => (/^\d{1,3}$/.test(s.trim()) ? Number(s.trim()) : null);

/** Turn what the player typed or tapped into something the engine can check. */
export function toInput(q: Question, d: Draft): Input {
    switch (q.answer.kind) {
        case "number":
            return num(d.text);
        case "fraction": {
            const n = num(d.n);
            const den = num(d.d);
            return n === null || den === null ? null : { n, d: den };
        }
        case "mixed": {
            const n = num(d.n);
            const den = num(d.d);
            const w = d.w.trim() === "" ? 0 : num(d.w);
            return n === null || den === null || w === null ? null : { w, n, d: den };
        }
        case "shade":
            return d.shaded;
        case "cut":
            return d.parts;
        case "tick":
            return d.tap;
        case "choice":
            return null;
    }
}

const box = "h-16 w-20 rounded-2xl border-4 border-border bg-card text-center text-3xl font-extrabold outline-none focus:border-primary disabled:opacity-60";

function Digits({ value, onChange, label, disabled, autoFocus }: { value: string; onChange: (v: string) => void; label: string; disabled?: boolean; autoFocus?: boolean }) {
    return <input className={box} inputMode="numeric" pattern="[0-9]*" maxLength={3} aria-label={label} value={value} disabled={disabled} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />;
}

/** The controls for one order: pick buttons, number boxes, a cutter slider, and so on. */
export function AnswerPanel({
    q,
    draft,
    setDraft,
    disabled,
    wrongPicks,
    onPick,
    onCut,
    revealed,
}: {
    q: Question;
    draft: Draft;
    setDraft: (d: Draft) => void;
    disabled: boolean;
    wrongPicks: number[];
    onPick: (i: number) => void;
    onCut: (parts: number) => void;
    revealed: boolean;
}) {
    const a = q.answer;
    const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
    switch (a.kind) {
        case "choice": {
            const cols = a.choices.some((c) => c.visual) ? "grid-cols-1 sm:grid-cols-3" : a.choices.length === 2 ? "grid-cols-2" : a.choices.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2";
            return (
                <div className={`grid gap-3 ${cols}`} role="group" aria-label="Answers">
                    {a.choices.map((c, i) => {
                        const right = revealed && i === a.correct;
                        const wrong = wrongPicks.includes(i);
                        return (
                            <button
                                key={i}
                                type="button"
                                disabled={disabled || wrong}
                                onClick={() => onPick(i)}
                                aria-label={c.visual ? `Picture ${c.text}` : undefined}
                                className={`grid min-h-20 place-items-center gap-1 rounded-3xl border-4 px-3 py-3 text-2xl font-extrabold transition-transform active:scale-95 ${right ? "border-mint bg-mint/40" : wrong ? "border-coral bg-coral/25 opacity-60" : "border-border bg-card hover:bg-accent"}`}
                            >
                                {c.visual && <VisualView v={c.visual} small />}
                                <span>{c.text}</span>
                            </button>
                        );
                    })}
                </div>
            );
        }
        case "number":
            return (
                <label className="flex flex-wrap items-center justify-center gap-3 text-2xl font-bold">
                    {a.prefix && <span>{a.prefix}</span>}
                    <input className={`${box} w-28`} inputMode="numeric" pattern="[0-9]*" maxLength={3} aria-label="Your answer" value={draft.text} disabled={disabled} onChange={(e) => set({ text: e.target.value.replace(/\D/g, "") })} />
                    {a.unit && <span className="text-xl">{a.unit}</span>}
                </label>
            );
        case "fraction":
        case "mixed":
            return (
                <div className="flex items-center justify-center gap-4">
                    {a.kind === "mixed" && <Digits value={draft.w} onChange={(w) => set({ w })} label="Whole pizzas" disabled={disabled} />}
                    <div className="flex flex-col items-center gap-1">
                        <Digits value={draft.n} onChange={(n) => set({ n })} label="Top number" disabled={disabled} />
                        <div className="h-1.5 w-24 rounded-full bg-foreground" aria-hidden="true" />
                        <Digits value={draft.d} onChange={(d) => set({ d })} label="Bottom number" disabled={disabled} />
                    </div>
                </div>
            );
        case "shade":
            return (
                <p className="text-center text-xl font-bold" aria-live="polite">
                    Coloured: {new Set(draft.shaded).size}
                </p>
            );
        case "cut":
            return (
                <div className="mx-auto flex w-full max-w-md items-center gap-3">
                    <button type="button" disabled={disabled || draft.parts <= 1} onClick={() => onCut(draft.parts - 1)} className="grid size-14 shrink-0 place-items-center rounded-full border-4 border-border bg-card text-3xl font-extrabold hover:bg-accent disabled:opacity-40" aria-label="Fewer slices">
                        −
                    </button>
                    <input type="range" min={1} max={12} step={1} value={draft.parts} disabled={disabled} onChange={(e) => onCut(Number(e.target.value))} className="h-10 w-full accent-[#ea580c]" aria-label="Cutter: number of slices" />
                    <button type="button" disabled={disabled || draft.parts >= 12} onClick={() => onCut(draft.parts + 1)} className="grid size-14 shrink-0 place-items-center rounded-full border-4 border-border bg-card text-3xl font-extrabold hover:bg-accent disabled:opacity-40" aria-label="More slices">
                        +
                    </button>
                    <span className="w-24 shrink-0 text-center text-lg font-bold">{draft.parts} {draft.parts === 1 ? "slice" : "slices"}</span>
                </div>
            );
        case "tick":
            return <p className="text-center text-lg font-bold">{draft.tap === null ? "Tap a mark on the line." : "Tap another mark to change."}</p>;
    }
}
