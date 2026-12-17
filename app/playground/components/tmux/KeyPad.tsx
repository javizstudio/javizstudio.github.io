"use client";

import { labelOf } from "../../tmux-dojo/keys";

type Btn = { key: string; label?: string; note: string };
const b = (key: string, note: string, label?: string): Btn => ({ key, note, label });

const MAIN: Btn[] = [
    b("%", "split ◫"), b('"', "split ⬓"), b("o", "next pane"), b("q", "numbers"), b("x", "kill pane"), b("z", "zoom"), b("!", "break out"), b("{", "swap ←"), b("}", "swap →"), b(";", "last pane"),
    b("c", "new window"), b(",", "name window"), b("$", "name session"), b("n", "next win"), b("p", "prev win"), b("l", "last win"), b("w", "windows"), b("s", "sessions"),
    b("d", "detach"), b("[", "copy mode"), b("]", "paste"), b(":", "command"), b("Space", "layout", "Space"), b("r", "redraw"),
];
const ARROWS: Btn[] = [b("Left", "pane ←", "←"), b("Down", "pane ↓", "↓"), b("Up", "pane ↑", "↑"), b("Right", "pane →", "→")];
const MORE: Btn[] = [
    ...["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => b(k, "window")),
    b("C-Left", "resize 1", "Ctrl-←"), b("C-Down", "resize 1", "Ctrl-↓"), b("C-Up", "resize 1", "Ctrl-↑"), b("C-Right", "resize 1", "Ctrl-→"),
    b("M-Left", "resize 5", "Alt-←"), b("M-Down", "resize 5", "Alt-↓"), b("M-Up", "resize 5", "Alt-↑"), b("M-Right", "resize 5", "Alt-→"),
    b("M-1", "even-h"), b("M-2", "even-v"), b("M-3", "main-h"), b("M-4", "main-h mir"), b("M-5", "main-v"), b("M-6", "main-v mir"), b("M-7", "tiled"),
    b("PPage", "page up", "PageUp"), b("NPage", "page down", "PageDown"), b("&", "kill window"), b("(", "prev session"), b(")", "next session"),
];
const EDIT: Btn[] = [b("Enter", "", "Enter"), b("Escape", "", "Esc"), b("BSpace", "", "⌫"), b("C-u", "clear", "Ctrl-u"), b("C-c", "", "Ctrl-c"), b("y", ""), b("n", ""), b("k", "vi up"), b("j", "vi down"), b("h", "vi left"), b("0", "vi start"), b("$", "vi end")];

/** On-screen keys for phones and for browsers that keep Ctrl-b. Each button presses ONE key: press Ctrl-b first, then the key. */
export default function KeyPad({ prefix, pending, onKey }: { prefix: string; pending: boolean; onKey: (k: string) => void }) {
    const btn = (x: Btn, i: number) => (
        <button
            key={`${x.key}-${i}`}
            type="button"
            // Keep the focus on the terminal so the real keyboard keeps working.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onKey(x.key)}
            title={`Press ${x.label ?? labelOf(x.key)}`}
            className="flex min-w-10 flex-col items-center rounded-lg border-2 border-border bg-card px-2 py-0.5 font-mono text-sm font-bold leading-tight hover:bg-accent active:translate-y-px"
        >
            <span>{x.label ?? x.key}</span>
            {x.note && <span className="font-sans text-[10px] font-normal text-muted-foreground">{x.note}</span>}
        </button>
    );
    return (
        <div className="space-y-2" aria-label="On-screen keys">
            <div className="flex flex-wrap items-center gap-1.5">
                <button
                    type="button"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => onKey(prefix)}
                    title="The prefix key. Press it first, then the next key."
                    className={`rounded-xl border-2 px-3 py-1.5 font-mono text-sm font-bold ${pending ? "border-sunny bg-sunny/40" : "border-primary bg-primary/15 hover:bg-primary/25"}`}
                >
                    {labelOf(prefix)}
                </button>
                <span className="text-xs text-muted-foreground">{pending ? "⏳ Prefix pressed. Now press the next key." : "Press this first, then a key."}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">{MAIN.map(btn)}</div>
            <div className="flex flex-wrap gap-1.5">{ARROWS.map(btn)}</div>
            <details className="text-sm">
                <summary className="cursor-pointer font-semibold text-primary">More keys: numbers, resize, layouts, copy mode</summary>
                <div className="mt-2 flex flex-wrap gap-1.5">{MORE.map(btn)}</div>
                <p className="mt-2 text-xs font-semibold text-muted-foreground">Typing keys (for prompts and copy mode)</p>
                <div className="mt-1 flex flex-wrap gap-1.5">{EDIT.map(btn)}</div>
            </details>
        </div>
    );
}
