"use client";

type Props = {
    /** Number of eighth-note slots in the bar */
    slots: number;
    /** Slots per beat: 2 for 4/4, 3/4 and 2/4, 3 for 6/8 */
    beatSlots: number;
    value: boolean[];
    onToggle?: (index: number) => void;
    /** After the answer: the right pattern, so wrong squares can be coloured */
    expected?: boolean[];
};

/** One bar as a row of squares, one per eighth note. A lit square is a note that starts there. */
export function RhythmGrid({ slots, beatSlots, value, onToggle, expected }: Props) {
    const counts = Array.from({ length: slots }, (_, i) => (i % beatSlots === 0 ? String(i / beatSlots + 1) : beatSlots === 2 ? "+" : "·"));
    return (
        <div className="flex flex-wrap justify-center gap-y-2" role="group" aria-label="Rhythm grid">
            {Array.from({ length: slots }, (_, i) => {
                const on = value[i] ?? false;
                const wrong = expected !== undefined && on !== expected[i];
                const missed = expected !== undefined && expected[i] && !on;
                return (
                    <div key={i} className={`flex flex-col items-center ${i > 0 && i % beatSlots === 0 ? "ml-3" : "ml-1"}`}>
                        <span className="mb-1 text-xs font-bold text-muted-foreground">{counts[i]}</span>
                        <button
                            type="button"
                            disabled={!onToggle}
                            onClick={() => onToggle?.(i)}
                            aria-pressed={on}
                            aria-label={`Slot ${i + 1}, ${on ? "note" : "empty"}`}
                            className={`h-14 w-9 rounded-lg border-2 text-lg font-bold transition-colors sm:w-11 ${
                                wrong ? "border-[#ef4444] bg-[#fecaca] text-[#7f1d1d]" : missed ? "border-[#22c55e] bg-[#bbf7d0]" : on ? "border-[#ea580c] bg-[#fbbf24] text-[#1e293b]" : "border-border bg-card hover:bg-accent"
                            }`}
                        >
                            {on ? "♪" : ""}
                        </button>
                    </div>
                );
            })}
        </div>
    );
}
