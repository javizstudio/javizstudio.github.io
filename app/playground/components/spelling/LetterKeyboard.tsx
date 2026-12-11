"use client";

const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const KEY = "flex-1 min-w-0 h-12 sm:h-14 rounded-xl border-b-4 border-[#d97706] bg-[#fde68a] text-xl sm:text-2xl font-extrabold uppercase text-[#451a03] shadow-sm touch-manipulation select-none active:translate-y-0.5 active:border-b-2 hover:bg-[#fcd34d] disabled:opacity-50";

/** Big on-screen keys for phones and tablets. The page also listens to the real keyboard. */
export default function LetterKeyboard({
    onLetter,
    onBackspace,
    onEnter,
    enterLabel,
    disabled = false,
}: {
    onLetter: (ch: string) => void;
    onBackspace: () => void;
    onEnter: () => void;
    enterLabel: string;
    disabled?: boolean;
}) {
    // keep keyboard focus where it is: pressing a key must not steal it
    const keep = (e: React.MouseEvent) => e.preventDefault();
    return (
        <div className="mx-auto w-full max-w-xl select-none space-y-1.5" role="group" aria-label="Letter keyboard">
            {ROWS.map((row, r) => (
                <div key={row} className="flex gap-1 sm:gap-1.5" style={{ paddingInline: r === 1 ? "4%" : r === 2 ? "9%" : 0 }}>
                    {row.split("").map((ch) => (
                        <button key={ch} type="button" disabled={disabled} onMouseDown={keep} onClick={() => onLetter(ch)} className={KEY} aria-label={ch}>
                            {ch}
                        </button>
                    ))}
                </div>
            ))}
            <div className="flex gap-1 sm:gap-1.5">
                <button type="button" disabled={disabled} onMouseDown={keep} onClick={() => onLetter("'")} className={`${KEY} max-w-16`} aria-label="apostrophe">
                    &apos;
                </button>
                <button type="button" disabled={disabled} onMouseDown={keep} onClick={onBackspace} className={`${KEY} max-w-24 normal-case`} aria-label="Delete the last letter">
                    ⌫
                </button>
                <button type="button" disabled={disabled} onMouseDown={keep} onClick={onEnter} className="flex-[2] min-w-0 h-12 sm:h-14 rounded-xl border-b-4 border-[#15803d] bg-[#4ade80] text-lg sm:text-xl font-extrabold text-[#052e16] touch-manipulation select-none active:translate-y-0.5 active:border-b-2 hover:bg-[#22c55e] disabled:opacity-50">
                    {enterLabel}
                </button>
            </div>
        </div>
    );
}
