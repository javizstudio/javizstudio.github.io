// Turns browser keyboard events into the key names the Vim engine uses.
export type KeyEventLike = { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean };

// Ctrl keys the game uses. Ctrl-w, Ctrl-t and Ctrl-n close or open browser tabs and cannot be taken over, so the
// on-screen key pad has buttons for them (Ctrl-w is used in Insert mode).
const CTRL_KEYS = new Set(["r", "v", "u", "h", "c"]);

/** Null means "not a key for Vim: let the browser handle it". */
export function fromEvent(e: KeyEventLike): string | null {
    if (e.metaKey || e.altKey) return null;
    if (e.ctrlKey) {
        if (e.key === "[") return "Esc";
        const k = e.key.toLowerCase();
        if (k.length === 1 && CTRL_KEYS.has(k)) return k === "h" ? "BS" : `C-${k}`;
        return null;
    }
    switch (e.key) {
        case "Escape":
            return "Esc";
        case "Enter":
            return "Enter";
        case "Backspace":
            return "BS";
        case "ArrowLeft":
            return "Left";
        case "ArrowRight":
            return "Right";
        case "ArrowUp":
            return "Up";
        case "ArrowDown":
            return "Down";
        case "Home":
            return "Home";
        case "End":
            return "End";
        case " ":
            return " ";
    }
    return e.key.length === 1 ? e.key : null;
}

/** A short label for a key, for the key pad and the "keys pressed" line. */
export function labelOf(k: string): string {
    const map: Record<string, string> = { Esc: "Esc", Enter: "⏎", BS: "⌫", " ": "␣", Left: "←", Right: "→", Up: "↑", Down: "↓", Home: "Home", End: "End" };
    if (map[k]) return map[k];
    const m = /^C-(.)$/.exec(k);
    return m ? `^${m[1].toUpperCase()}` : k;
}
