"use client";

import type { ReactNode } from "react";

export const pill = "rounded-full border-2 border-border bg-card px-3 py-1.5 text-sm font-semibold hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40";

export type BoardProps<P> = {
    puzzle: P;
    sound: boolean;
    /** show pictures instead of numbers (sudoku) */
    pictures?: boolean;
    /** called once when the puzzle is solved, with the number of hints and mistakes */
    onSolved: (hints: number) => void;
};

export function BoardBar({ onUndo, canUndo, onHint, hintDisabled, onReset, children }: { onUndo?: () => void; canUndo?: boolean; onHint?: () => void; hintDisabled?: boolean; onReset?: () => void; children?: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-center gap-2">
            {onUndo && (
                <button type="button" onClick={onUndo} disabled={!canUndo} className={pill}>
                    ↩ Undo
                </button>
            )}
            {onHint && (
                <button type="button" onClick={onHint} disabled={hintDisabled} className={`${pill} !border-[#f59e0b] !bg-[#fef3c7] text-[#92400e] hover:!bg-[#fde68a]`}>
                    💡 Hint
                </button>
            )}
            {onReset && (
                <button type="button" onClick={onReset} className={pill}>
                    🔄 Start again
                </button>
            )}
            {children}
        </div>
    );
}

export function HintNote({ text }: { text: string }) {
    if (!text) return <p className="min-h-6" aria-live="polite" />;
    return (
        <p className="w-full max-w-md rounded-2xl border-2 border-[#fcd34d] bg-[#fffbeb] px-3 py-2 text-center text-sm font-semibold text-[#78350f]" aria-live="polite">
            💡 {text}
        </p>
    );
}
