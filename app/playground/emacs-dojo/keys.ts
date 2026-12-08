// Key names for the Emacs Dojo. Canonical names: "a", "C-f", "M-x", "C-x", "C-Space", "M-<", "Enter", "BSpace", "Space", "Tab", "Escape",
// "Up", "Down", "Left", "Right", "Home", "End", "PPage", "NPage", "DC" (Delete), "F3", "F4". Emacs writes RET, DEL, SPC, ESC, TAB.

const NAMED = ["Up", "Down", "Left", "Right", "Home", "End", "PPage", "NPage", "DC", "Enter", "BSpace", "Space", "Tab", "Escape"];
const ALIAS: Record<string, string> = {
    RET: "Enter", Return: "Enter", Backspace: "BSpace", DEL: "BSpace", SPC: "Space", ESC: "Escape", Esc: "Escape", TAB: "Tab",
    PageUp: "PPage", PageDown: "NPage", Delete: "DC", "<up>": "Up", "<down>": "Down", "<left>": "Left", "<right>": "Right", "<f3>": "F3", "<f4>": "F4", "<f1>": "F1",
    "<prior>": "PPage", "<next>": "NPage", "<delete>": "DC", "<home>": "Home", "<end>": "End",
};

/** The canonical name of a key written by a person ("RET", "C-SPC", "M-%"). Null when it is not a key the dojo knows. */
export function normKey(raw: string): string | null {
    let s = raw.trim();
    if (!s) return null;
    if (s === " ") return "Space";
    const mods: string[] = [];
    while (/^[CM]-./.test(s) && s.length > 2) {
        mods.push(s[0]);
        s = s.slice(2);
    }
    s = ALIAS[s] ?? s;
    if (s === "@" && mods.includes("C")) s = "Space"; // C-@ is C-SPC
    if (s.length > 1 && !NAMED.includes(s) && !/^F\d{1,2}$/.test(s)) return null;
    if (s.length === 1 && mods.includes("C") && /[A-Z]/.test(s)) s = s.toLowerCase();
    return (mods.includes("C") ? "C-" : "") + (mods.includes("M") ? "M-" : "") + s;
}

/** "C-x C-f" into key names. Unknown names give null. */
export function parseKeys(s: string): string[] | null {
    const out: string[] = [];
    for (const part of s.trim().split(/\s+/)) {
        const k = normKey(part);
        if (!k) return null;
        out.push(k);
    }
    return out;
}

export type KeyEventLike = { key: string; code?: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean };

const SHIFTED_DIGITS = ")!@#$%^&*(";
const SHIFTED_PUNCT: Record<string, [string, string]> = { Comma: [",", "<"], Period: [".", ">"], Slash: ["/", "?"], Semicolon: [";", ":"], Backslash: ["\\", "|"], Minus: ["-", "_"], Equal: ["=", "+"] };

/** Turn a browser keyboard event into a key name. Null for modifier keys alone and for keys the dojo ignores. */
export function fromEvent(e: KeyEventLike): string | null {
    if (e.metaKey) return null;
    const named: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", " ": "Space", Enter: "Enter", Escape: "Escape", Backspace: "BSpace", Tab: "Tab", PageUp: "PPage", PageDown: "NPage", Home: "Home", End: "End", Delete: "DC", F1: "F1", F3: "F3", F4: "F4" };
    let base = named[e.key];
    if (!base) {
        if (e.key.length !== 1) return null;
        base = e.key;
        // With Alt held, some keyboards type another character (Option on a Mac): use the physical key instead.
        if (e.altKey && e.code && !/^[\x21-\x7e]$/.test(e.key)) {
            const k = /^Key([A-Z])$/.exec(e.code);
            const d = /^Digit(\d)$/.exec(e.code);
            const p = SHIFTED_PUNCT[e.code];
            if (k) base = e.shiftKey ? k[1] : k[1].toLowerCase();
            else if (d) base = e.shiftKey ? SHIFTED_DIGITS[Number(d[1])] : d[1];
            else if (p) base = e.shiftKey ? p[1] : p[0];
        }
    }
    if (e.ctrlKey && base.length === 1 && /[A-Za-z]/.test(base) && e.shiftKey) return null; // Ctrl-Shift-letter belongs to the browser
    const out = `${e.ctrlKey ? "C-" : ""}${e.altKey ? "M-" : ""}${e.ctrlKey && base.length === 1 ? base.toLowerCase() : base}`;
    if (out === "C-@" || out === "C-2") return "C-Space";
    return out;
}

/** Ctrl keys that browsers keep for themselves (new window, new tab, close tab). The dojo cannot take them, so the on-screen keys are there. */
export const BROWSER_KEEPS = /^C-[ntw]$/;

/** How Emacs writes a key: RET, DEL, SPC, ESC, TAB, <up>. */
export function emacsLabel(k: string): string {
    const m = /^((?:C-)?(?:M-)?)(.*)$/.exec(k)!;
    const base = m[2];
    const map: Record<string, string> = { Enter: "RET", BSpace: "DEL", Space: "SPC", Escape: "ESC", Tab: "TAB", Up: "<up>", Down: "<down>", Left: "<left>", Right: "<right>", Home: "<home>", End: "<end>", PPage: "<prior>", NPage: "<next>", DC: "<delete>", F1: "<f1>", F3: "<f3>", F4: "<f4>" };
    return m[1] + (map[base] ?? base);
}
export const emacsLabels = (keys: string[]) => keys.map(emacsLabel).join(" ");

/** A kid-friendly name: Ctrl-f, Alt-f, Enter, Backspace. */
export function friendlyLabel(k: string): string {
    const m = /^((?:C-)?)((?:M-)?)(.*)$/.exec(k)!;
    const map: Record<string, string> = { Space: "Space", BSpace: "Backspace", Escape: "Esc", PPage: "PageUp", NPage: "PageDown", DC: "Delete", Up: "↑", Down: "↓", Left: "←", Right: "→" };
    return (m[1] ? "Ctrl-" : "") + (m[2] ? "Alt-" : "") + (map[m[3]] ?? m[3]);
}
