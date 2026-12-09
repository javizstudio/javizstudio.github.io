// Key names (the way tmux writes them) and the default key bindings of tmux.
// The binding table follows the "DEFAULT KEY BINDINGS" section of the tmux manual. See the "Checked against" list in missions.ts.

/** The canonical name of a key: "a", "%", "C-b", "M-Up", "Space", "Enter", "Escape", "BSpace", "PPage". Null when unknown. */
export function normKey(raw: string): string | null {
    if (raw === " ") return "Space";
    let s = raw.trim();
    if (!s) return null;
    if (/^\^[a-zA-Z]$/.test(s)) s = `C-${s[1]}`;
    const prefixes: string[] = [];
    while (/^(C|M|S)-./.test(s) && s.length > 2) {
        prefixes.push(s[0]);
        s = s.slice(2);
    }
    const alias: Record<string, string> = { Esc: "Escape", Return: "Enter", Backspace: "BSpace", PageUp: "PPage", PageDown: "NPage", Delete: "DC", " ": "Space", space: "Space", Enter: "Enter", Escape: "Escape", Tab: "Tab" };
    s = alias[s] ?? s;
    const named = ["Up", "Down", "Left", "Right", "Space", "Enter", "Escape", "BSpace", "PPage", "NPage", "Home", "End", "Tab", "DC"];
    if (s.length > 1 && !named.includes(s) && !/^F\d{1,2}$/.test(s)) return null;
    if (s.length === 1 && prefixes.includes("C") && /[A-Z]/.test(s)) s = s.toLowerCase();
    const mods = ["C", "M", "S"].filter((m) => prefixes.includes(m));
    return mods.map((m) => `${m}-`).join("") + s;
}

export type KeyEventLike = { key: string; code?: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean };

/** Turn a browser keyboard event into a tmux key name. Null for modifier keys alone and for keys the dojo ignores. */
export function fromEvent(e: KeyEventLike): string | null {
    if (e.metaKey) return null;
    const named: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", " ": "Space", Enter: "Enter", Escape: "Escape", Backspace: "BSpace", Tab: "Tab", PageUp: "PPage", PageDown: "NPage", Home: "Home", End: "End", Delete: "DC" };
    let base = named[e.key];
    if (!base) {
        if (e.key.length !== 1) return null;
        base = e.key;
        // With Alt held, some keyboards type another character: use the physical key instead.
        if (e.altKey && e.code) {
            const m = /^Key([A-Z])$/.exec(e.code) ?? /^Digit(\d)$/.exec(e.code);
            if (m) base = e.shiftKey ? m[1] : m[1].toLowerCase();
        }
    }
    let out = base;
    if (e.ctrlKey) out = `C-${base.length === 1 ? base.toLowerCase() : base}`;
    if (e.altKey) out = `M-${out}`;
    return out;
}

export type Binding = { key: string; cmd: string; desc: string; sim: boolean; group: string };

const b = (key: string, cmd: string, desc: string, group: string, sim = true): Binding => ({ key, cmd, desc, sim, group });

/** The default prefix table. sim is false for bindings the dojo shows a polite "not here" message for. */
export const DEFAULT_PREFIX: Binding[] = [
    b("C-b", "send-prefix", "Send the prefix key through to the program", "Basics"),
    b("C-o", "rotate-window", "Rotate the panes in the window forwards", "Panes", false),
    b("C-z", "suspend-client", "Suspend the tmux client", "Basics", false),
    b("!", "break-pane", "Break the current pane out into its own window", "Panes"),
    b('"', "split-window", "Split the pane into two, top and bottom", "Panes"),
    b("#", "list-buffers", "List all paste buffers", "Copy", false),
    b("$", `command-prompt -I "#S" "rename-session -- '%%'"`, "Rename the current session", "Sessions"),
    b("%", "split-window -h", "Split the pane into two, left and right", "Panes"),
    b("&", `confirm-before -p "kill-window #W? (y/n)" kill-window`, "Kill the current window (asks first)", "Windows"),
    b("'", `command-prompt -p index "select-window -t ':%%'"`, "Prompt for a window index to select", "Windows"),
    b("(", "switch-client -p", "Switch to the previous session", "Sessions"),
    b(")", "switch-client -n", "Switch to the next session", "Sessions"),
    b(",", `command-prompt -I "#W" "rename-window -- '%%'"`, "Rename the current window", "Windows"),
    b("-", "delete-buffer", "Delete the most recently copied text", "Copy"),
    b(".", `command-prompt "move-window -t '%%'"`, "Prompt for an index to move the window to", "Windows", false),
    ...Array.from({ length: 10 }, (_, i) => b(String(i), `select-window -t :=${i}`, `Select window ${i}`, "Windows")),
    b(":", "command-prompt", "Open the tmux command prompt", "Basics"),
    b(";", "last-pane", "Move to the previously active pane", "Panes"),
    b("=", "choose-buffer -Z", "Choose a paste buffer from a list", "Copy", false),
    b("?", "list-keys -N", "List all key bindings", "Basics", false),
    b("D", "choose-client -Z", "Choose a client to detach", "Sessions", false),
    b("L", "switch-client -l", "Switch back to the last session", "Sessions"),
    b("[", "copy-mode", "Enter copy mode (scroll, select and copy text)", "Copy"),
    b("]", "paste-buffer -p", "Paste the most recently copied text", "Copy"),
    b("c", "new-window", "Create a new window", "Windows"),
    b("d", "detach-client", "Detach from the session (it keeps running)", "Sessions"),
    b("f", `command-prompt "find-window -Z -- '%%'"`, "Search for text in the windows", "Windows", false),
    b("i", "display-message", "Show information about the window", "Basics", false),
    b("l", "last-window", "Move to the previously selected window", "Windows"),
    b("m", "select-pane -m", "Mark the current pane", "Panes", false),
    b("M", "select-pane -M", "Clear the marked pane", "Panes", false),
    b("n", "next-window", "Go to the next window", "Windows"),
    b("o", "select-pane -t :.+", "Go to the next pane", "Panes"),
    b("p", "previous-window", "Go to the previous window", "Windows"),
    b("q", "display-panes", "Briefly show the pane numbers", "Panes"),
    b("r", "refresh-client", "Redraw the screen", "Basics"),
    b("s", "choose-tree -Zs", "Choose a session from a list", "Sessions"),
    b("t", "clock-mode", "Show the time", "Basics", false),
    b("w", "choose-tree -Zw", "Choose a window from a list", "Windows"),
    b("x", `confirm-before -p "kill-pane #P? (y/n)" kill-pane`, "Kill the current pane (asks first)", "Panes"),
    b("z", "resize-pane -Z", "Zoom the pane to fill the window, or undo the zoom", "Panes"),
    b("{", "swap-pane -U", "Swap the pane with the previous pane", "Panes"),
    b("}", "swap-pane -D", "Swap the pane with the next pane", "Panes"),
    b("~", "show-messages", "Show earlier tmux messages", "Basics", false),
    b("PPage", "copy-mode -u", "Enter copy mode and scroll one page up", "Copy"),
    b("Up", "select-pane -U", "Go to the pane above", "Panes"),
    b("Down", "select-pane -D", "Go to the pane below", "Panes"),
    b("Left", "select-pane -L", "Go to the pane on the left", "Panes"),
    b("Right", "select-pane -R", "Go to the pane on the right", "Panes"),
    ...(["even-horizontal", "even-vertical", "main-horizontal", "main-horizontal-mirrored", "main-vertical", "main-vertical-mirrored", "tiled"] as const).map((n, i) => b(`M-${i + 1}`, `select-layout ${n}`, `Arrange the panes: ${n}`, "Layouts")),
    b("Space", "next-layout", "Arrange the panes in the next preset layout", "Layouts"),
    b("M-n", "next-window -a", "Next window with an alert", "Windows", false),
    b("M-o", "rotate-window -D", "Rotate the panes backwards", "Panes", false),
    b("M-p", "previous-window -a", "Previous window with an alert", "Windows", false),
    b("C-Up", "resize-pane -U", "Resize the pane up by 1", "Layouts"),
    b("C-Down", "resize-pane -D", "Resize the pane down by 1", "Layouts"),
    b("C-Left", "resize-pane -L", "Resize the pane left by 1", "Layouts"),
    b("C-Right", "resize-pane -R", "Resize the pane right by 1", "Layouts"),
    b("M-Up", "resize-pane -U 5", "Resize the pane up by 5", "Layouts"),
    b("M-Down", "resize-pane -D 5", "Resize the pane down by 5", "Layouts"),
    b("M-Left", "resize-pane -L 5", "Resize the pane left by 5", "Layouts"),
    b("M-Right", "resize-pane -R 5", "Resize the pane right by 5", "Layouts"),
];

/** Copy mode keys in the two key tables (mode-keys vi and mode-keys emacs). Names follow the manual's list of copy mode commands. */
export const COPY_KEYS = {
    vi: {
        h: "cursor-left", j: "cursor-down", k: "cursor-up", l: "cursor-right", Left: "cursor-left", Down: "cursor-down", Up: "cursor-up", Right: "cursor-right",
        "0": "start-of-line", $: "end-of-line", g: "history-top", G: "history-bottom", w: "next-word", b: "previous-word",
        PPage: "page-up", NPage: "page-down", "C-b": "page-up", "C-f": "page-down", Space: "begin-selection", Enter: "copy-selection-and-cancel",
        Escape: "clear-selection", q: "cancel",
    } as Record<string, string>,
    emacs: {
        Left: "cursor-left", Down: "cursor-down", Up: "cursor-up", Right: "cursor-right", "C-b": "cursor-left", "C-n": "cursor-down", "C-p": "cursor-up", "C-f": "cursor-right",
        "C-a": "start-of-line", "C-e": "end-of-line", "M-<": "history-top", "M->": "history-bottom", "M-f": "next-word", "M-b": "previous-word",
        PPage: "page-up", NPage: "page-down", "M-v": "page-up", "C-v": "page-down", "C-Space": "begin-selection", "M-w": "copy-selection-and-cancel",
        "C-g": "clear-selection", Escape: "cancel",
    } as Record<string, string>,
};

export const labelOf = (key: string) =>
    key
        .replace(/^C-/, "Ctrl-")
        .replace(/^M-/, "Alt-")
        .replace("PPage", "PageUp")
        .replace("NPage", "PageDown")
        .replace("BSpace", "Backspace");
