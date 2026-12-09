"use client";

import { useState } from "react";
import { labelOf } from "../../vim-voyage/keymap";

const LETTERS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const DIGITS = "1234567890";
const SYMBOLS = ["$", "^", "%", "&", "*", "(", ")", "-", "_", "+", "=", "{", "}", "[", "]", "|", "\\", ":", ";", '"', "'", "<", ">", ",", ".", "/", "?", "~", "`", "#", "@", "!"];

/** On-screen keys for phones, and for the keys a browser keeps for itself (Ctrl-w). Each button presses one key. */
export default function KeyPad({ onKey }: { onKey: (k: string) => void }) {
    const [shift, setShift] = useState(false);
    const btn = (k: string, label?: string, wide = false) => (
        <button
            key={`${k}-${label ?? ""}`}
            type="button"
            // keep the focus on the game so the real keyboard keeps working
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
                onKey(k);
                if (shift && /^[a-z]$/i.test(k)) setShift(false);
            }}
            aria-label={`Press ${labelOf(k)}`}
            className={`h-9 rounded-lg border-2 border-[#334155] bg-[#1e293b] font-mono text-sm font-bold text-[#e2e8f0] active:translate-y-px active:bg-[#334155] ${wide ? "min-w-14 px-2" : "min-w-8 px-1.5"}`}
        >
            {label ?? k}
        </button>
    );
    const letter = (ch: string) => btn(shift ? ch.toUpperCase() : ch);
    return (
        <div className="space-y-1.5 rounded-2xl bg-[#0f172a] p-2" aria-label="On-screen keys">
            <div className="flex flex-wrap gap-1">
                {btn("h", "h ←")}
                {btn("j", "j ↓")}
                {btn("k", "k ↑")}
                {btn("l", "l →")}
                {btn("Esc", "Esc", true)}
                {btn("Enter", "Enter", true)}
                {btn("BS", "⌫", true)}
                {btn(" ", "Space", true)}
            </div>
            <div className="flex flex-wrap gap-1">{DIGITS.split("").map((d) => btn(d))}</div>
            {LETTERS.map((row, i) => (
                <div key={row} className="flex flex-wrap gap-1">
                    {i === 2 && (
                        <button
                            type="button"
                            onPointerDown={(e) => e.preventDefault()}
                            onClick={() => setShift((s) => !s)}
                            aria-pressed={shift}
                            className={`h-9 min-w-12 rounded-lg border-2 px-2 text-sm font-bold ${shift ? "border-[#facc15] bg-[#facc15] text-[#0f172a]" : "border-[#334155] bg-[#1e293b] text-[#e2e8f0]"}`}
                        >
                            ⇧ Shift
                        </button>
                    )}
                    {row.split("").map(letter)}
                </div>
            ))}
            <div className="flex flex-wrap gap-1">{SYMBOLS.map((s) => btn(s))}</div>
            <div className="flex flex-wrap gap-1">
                {btn("C-r", "Ctrl-r", true)}
                {btn("C-v", "Ctrl-v", true)}
                {btn("C-w", "Ctrl-w", true)}
                {btn("C-u", "Ctrl-u", true)}
            </div>
        </div>
    );
}
