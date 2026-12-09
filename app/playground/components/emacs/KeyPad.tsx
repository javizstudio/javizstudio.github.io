"use client";

import { emacsLabel, friendlyLabel } from "../../emacs-dojo/keys";

type Btn = { key: string; note: string; label?: string };
const b = (key: string, note: string, label?: string): Btn => ({ key, note, label });

const CTRL: Btn[] = [
    b("C-f", "forward"), b("C-b", "back"), b("C-n", "next line"), b("C-p", "prev line"), b("C-a", "line start"), b("C-e", "line end"), b("C-v", "page down"),
    b("C-d", "delete"), b("C-k", "kill line"), b("C-w", "cut"), b("C-y", "paste"), b("C-t", "swap"), b("C-o", "open line"),
    b("C-Space", "set mark", "C-SPC"), b("C-/", "undo"), b("C-s", "search"), b("C-r", "search back"), b("C-l", "recenter"), b("C-g", "cancel"),
];
const PREFIX: Btn[] = [b("C-x", "prefix"), b("C-u", "repeat"), b("C-h", "help"), b("M-x", "run command")];
const ALT: Btn[] = [
    b("M-f", "word →"), b("M-b", "word ←"), b("M-d", "kill word"), b("M-BSpace", "kill word ←", "M-DEL"), b("M-w", "copy"), b("M-y", "older paste"), b("M-v", "page up"),
    b("M-<", "top"), b("M->", "bottom"), b("M-%", "replace"), b("M-g", "goto…"), b("M-q", "fill"), b("M-;", "comment"), b("M-u", "UPPER"), b("M-l", "lower"), b("M-c", "Capital"), b("M-a", "sentence ←"), b("M-e", "sentence →"), b("M-t", "swap words"),
];
const OTHER: Btn[] = [
    b("Enter", "", "RET"), b("Escape", "meta", "ESC"), b("Tab", "complete", "TAB"), b("BSpace", "", "DEL"), b("Space", "", "SPC"),
    b("Up", "", "↑"), b("Down", "", "↓"), b("Left", "", "←"), b("Right", "", "→"), b("F3", "macro start"), b("F4", "macro end/run"),
];
const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => b(d, ""));
const LETTERS = [..."abcdefghijklmnopqrstuvwxyz"].map((d) => b(d, ""));
const SYMBOLS = [..."()-=./,;:!'\"?*_+<>%&@#$"].map((d) => b(d, ""));

/** On-screen keys for phones and for the keys a browser keeps (Ctrl-n, Ctrl-t and Ctrl-w). Each button presses ONE key. */
export default function KeyPad({ pending, onKey }: { pending: string; onKey: (k: string) => void }) {
    const btn = (x: Btn, i: number) => (
        <button
            key={`${x.key}-${i}`}
            type="button"
            // Keep the focus on the screen so the real keyboard keeps working.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onKey(x.key)}
            title={`Press ${friendlyLabel(x.key)} (${emacsLabel(x.key)})`}
            className="flex min-w-10 flex-col items-center rounded-lg border-2 border-border bg-card px-2 py-0.5 font-mono text-sm font-bold leading-tight hover:bg-accent active:translate-y-px"
        >
            <span>{x.label ?? emacsLabel(x.key)}</span>
            {x.note && <span className="font-sans text-[10px] font-normal text-muted-foreground">{x.note}</span>}
        </button>
    );
    return (
        <div className="space-y-2" aria-label="On-screen keys">
            <p className="text-xs text-muted-foreground">
                {pending ? (
                    <strong className="rounded bg-sunny/40 px-1.5 py-0.5 font-mono text-foreground">⏳ {pending} … now press the next key</strong>
                ) : (
                    <>C- is Ctrl and M- is Alt. Press the buttons one after the other, for example C-x then C-s.</>
                )}
            </p>
            <div className="flex flex-wrap gap-1.5">{PREFIX.map(btn)}</div>
            <p className="text-xs font-semibold text-muted-foreground">Ctrl keys</p>
            <div className="flex flex-wrap gap-1.5">{CTRL.map(btn)}</div>
            <p className="text-xs font-semibold text-muted-foreground">Alt (Meta) keys</p>
            <div className="flex flex-wrap gap-1.5">{ALT.map(btn)}</div>
            <p className="text-xs font-semibold text-muted-foreground">Other keys</p>
            <div className="flex flex-wrap gap-1.5">{OTHER.map(btn)}</div>
            <details className="text-sm">
                <summary className="cursor-pointer font-semibold text-primary">Letters, digits and symbols (for after C-x, M-5 and typing)</summary>
                <div className="mt-2 flex flex-wrap gap-1.5">{DIGITS.map(btn)}</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{LETTERS.map(btn)}</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{SYMBOLS.map(btn)}</div>
            </details>
        </div>
    );
}
