// The global key bindings the dojo knows, and a one-line description of each command (shown by C-h k, C-h f and the cheat sheet).
// Key names come from keys.ts. A binding is written the way the Emacs manual writes it.
import { emacsLabels, parseKeys } from "./keys";

export type Binding = { keys: string; cmd: string; group: string };
const b = (keys: string, cmd: string, group: string): Binding => ({ keys, cmd, group });

export const GROUPS = ["Moving", "Deleting and killing", "Yanking and undo", "Search and replace", "Mark and region", "Files and buffers", "Windows", "Repeat", "Macros and rectangles", "Registers", "Help and M-x", "Text"] as const;

export const BINDINGS: Binding[] = [
    // moving
    b("C-f", "forward-char", "Moving"), b("Right", "forward-char", "Moving"),
    b("C-b", "backward-char", "Moving"), b("Left", "backward-char", "Moving"),
    b("C-n", "next-line", "Moving"), b("Down", "next-line", "Moving"),
    b("C-p", "previous-line", "Moving"), b("Up", "previous-line", "Moving"),
    b("C-a", "move-beginning-of-line", "Moving"), b("Home", "move-beginning-of-line", "Moving"),
    b("C-e", "move-end-of-line", "Moving"), b("End", "move-end-of-line", "Moving"),
    b("M-f", "forward-word", "Moving"), b("C-Right", "forward-word", "Moving"),
    b("M-b", "backward-word", "Moving"), b("C-Left", "backward-word", "Moving"),
    b("M-a", "backward-sentence", "Moving"), b("M-e", "forward-sentence", "Moving"),
    b("M-<", "beginning-of-buffer", "Moving"), b("M->", "end-of-buffer", "Moving"),
    b("C-v", "scroll-up-command", "Moving"), b("NPage", "scroll-up-command", "Moving"),
    b("M-v", "scroll-down-command", "Moving"), b("PPage", "scroll-down-command", "Moving"),
    b("C-l", "recenter-top-bottom", "Moving"),
    b("M-g g", "goto-line", "Moving"), b("M-g M-g", "goto-line", "Moving"),
    // deleting and killing
    b("C-d", "delete-char", "Deleting and killing"), b("DC", "delete-char", "Deleting and killing"),
    b("BSpace", "delete-backward-char", "Deleting and killing"),
    b("M-d", "kill-word", "Deleting and killing"), b("M-BSpace", "backward-kill-word", "Deleting and killing"),
    b("C-k", "kill-line", "Deleting and killing"), b("M-k", "kill-sentence", "Deleting and killing"),
    b("M-Space", "just-one-space", "Deleting and killing"), b("M-\\", "delete-horizontal-space", "Deleting and killing"),
    // yanking and undo
    b("C-w", "kill-region", "Yanking and undo"), b("M-w", "kill-ring-save", "Yanking and undo"),
    b("C-y", "yank", "Yanking and undo"), b("M-y", "yank-pop", "Yanking and undo"),
    b("C-/", "undo", "Yanking and undo"), b("C-_", "undo", "Yanking and undo"), b("C-x u", "undo", "Yanking and undo"),
    // search and replace
    b("C-s", "isearch-forward", "Search and replace"), b("C-r", "isearch-backward", "Search and replace"),
    b("M-%", "query-replace", "Search and replace"),
    // mark and region
    b("C-Space", "set-mark-command", "Mark and region"), b("C-x C-x", "exchange-point-and-mark", "Mark and region"),
    b("C-x h", "mark-whole-buffer", "Mark and region"), b("M-@", "mark-word", "Mark and region"),
    // files and buffers
    b("C-x C-f", "find-file", "Files and buffers"), b("C-x C-s", "save-buffer", "Files and buffers"), b("C-x C-w", "write-file", "Files and buffers"),
    b("C-x b", "switch-to-buffer", "Files and buffers"), b("C-x C-b", "list-buffers", "Files and buffers"), b("C-x k", "kill-buffer", "Files and buffers"),
    b("C-x C-q", "read-only-mode", "Files and buffers"), b("M-~", "not-modified", "Files and buffers"), b("C-x C-c", "save-buffers-kill-terminal", "Files and buffers"),
    // windows
    b("C-x 2", "split-window-below", "Windows"), b("C-x 3", "split-window-right", "Windows"), b("C-x o", "other-window", "Windows"),
    b("C-x 0", "delete-window", "Windows"), b("C-x 1", "delete-other-windows", "Windows"),
    // repeat
    b("C-u", "universal-argument", "Repeat"), b("M--", "negative-argument", "Repeat"),
    ...Array.from({ length: 10 }, (_, i) => b(`M-${i}`, "digit-argument", "Repeat")),
    // macros and rectangles
    b("F3", "kmacro-start-macro-or-insert-counter", "Macros and rectangles"), b("F4", "kmacro-end-or-call-macro", "Macros and rectangles"),
    b("C-x (", "kmacro-start-macro", "Macros and rectangles"), b("C-x )", "kmacro-end-macro", "Macros and rectangles"), b("C-x e", "kmacro-end-and-call-macro", "Macros and rectangles"),
    b("C-x r k", "kill-rectangle", "Macros and rectangles"), b("C-x r d", "delete-rectangle", "Macros and rectangles"), b("C-x r y", "yank-rectangle", "Macros and rectangles"),
    b("C-x r t", "string-rectangle", "Macros and rectangles"), b("C-x r o", "open-rectangle", "Macros and rectangles"), b("C-x r c", "clear-rectangle", "Macros and rectangles"),
    b("C-x r M-w", "copy-rectangle-as-kill", "Macros and rectangles"),
    // registers
    b("C-x r s", "copy-to-register", "Registers"), b("C-x r i", "insert-register", "Registers"),
    b("C-x r Space", "point-to-register", "Registers"), b("C-x r j", "jump-to-register", "Registers"),
    // help and M-x
    b("M-x", "execute-extended-command", "Help and M-x"), b("C-g", "keyboard-quit", "Help and M-x"),
    b("C-h k", "describe-key", "Help and M-x"), b("C-h c", "describe-key-briefly", "Help and M-x"), b("C-h f", "describe-function", "Help and M-x"), b("C-h t", "help-with-tutorial", "Help and M-x"),
    // text
    b("C-t", "transpose-chars", "Text"), b("M-t", "transpose-words", "Text"),
    b("M-u", "upcase-word", "Text"), b("M-l", "downcase-word", "Text"), b("M-c", "capitalize-word", "Text"),
    b("M-q", "fill-paragraph", "Text"), b("C-o", "open-line", "Text"), b("Enter", "newline", "Text"), b("C-j", "newline", "Text"),
    b("M-;", "comment-dwim", "Text"), b("Tab", "indent-for-tab-command", "Text"),
    b("C-z", "suspend-frame", "Text"),
];

/** One line of documentation for every command. The keys of this table are the commands you can run with M-x. */
export const DOC: Record<string, string> = {
    "self-insert-command": "Insert the character you typed. With a prefix argument, insert it that many times.",
    "quit-window": "Close this window (or switch back to the previous buffer). Press q in *Help* and *Buffer List*.",
    "buffer-menu-this-window": "In the buffer list, show the buffer on this line in this window (RET).",
    "forward-char": "Move point N characters forward (backward if N is negative).",
    "backward-char": "Move point N characters backward (forward if N is negative).",
    "next-line": "Move cursor vertically down N lines, keeping the column when it can.",
    "previous-line": "Move cursor vertically up N lines, keeping the column when it can.",
    "move-beginning-of-line": "Move point to the beginning of the line. With argument N not 1, move forward N - 1 lines first.",
    "move-end-of-line": "Move point to the end of the line. With argument N not 1, move forward N - 1 lines first.",
    "forward-word": "Move point forward ARG words (backward if ARG is negative). It stops right after the last letter of the word.",
    "backward-word": "Move point backward ARG words (forward if ARG is negative). It stops right before the first letter of the word.",
    "backward-sentence": "Move backward to the start of the sentence. A sentence ends at . ? or ! followed by two spaces or a line end.",
    "forward-sentence": "Move forward to the end of the sentence, right after the punctuation.",
    "beginning-of-buffer": "Move point to the beginning of the buffer and set the mark where you were.",
    "end-of-buffer": "Move point to the end of the buffer and set the mark where you were.",
    "scroll-up-command": "Scroll text of the selected window upward by nearly a whole window. Two lines overlap.",
    "scroll-down-command": "Scroll text of the selected window downward by nearly a whole window. Two lines overlap.",
    "recenter-top-bottom": "Move current line to the middle of the window. Press again to move it to the top, then the bottom.",
    "goto-line": "Go to a line number you type. Line 1 is the first line of the buffer.",
    "delete-char": "Delete the following N characters. With a prefix argument they are killed, not just deleted.",
    "delete-backward-char": "Delete the previous N characters (following if N is negative). With a prefix argument they are killed.",
    "kill-word": "Kill characters forward until the end of a word.",
    "backward-kill-word": "Kill characters backward until the beginning of a word.",
    "kill-line": "Kill the rest of the line. At the end of a line, kill the newline. With argument N, kill N lines.",
    "kill-whole-line": "Kill the whole line, including its newline, wherever point is on it.",
    "kill-sentence": "Kill from point to the end of the sentence.",
    "just-one-space": "Delete all spaces and tabs around point, leaving one space.",
    "delete-horizontal-space": "Delete all spaces and tabs around point.",
    "kill-region": "Kill (cut) the text between point and mark. The text goes onto the kill ring.",
    "kill-ring-save": "Save the region as if killed, but don't kill it (copy).",
    yank: "Reinsert (paste) the last stretch of killed text. Point goes to the end, the mark to the start. C-u puts point at the start.",
    "yank-pop": "Replace the text just yanked with an earlier kill. Only works right after C-y or M-y.",
    undo: "Undo some previous changes. Repeat the command to undo more. After a different command, undoing undoes the undo (redo).",
    "isearch-forward": "Do incremental search forward. C-s again finds the next match, RET stops, C-g goes back where you started.",
    "isearch-backward": "Do incremental search backward. C-r again finds the previous match.",
    "query-replace": "Replace some occurrences of FROM with TO, asking about each. Answer y, n, !, q or .",
    "replace-string": "Replace occurrences of FROM with TO from point to the end of the buffer, without asking.",
    "set-mark-command": "Set the mark where point is and activate it. C-u C-SPC jumps back to the previous mark.",
    "exchange-point-and-mark": "Put the mark where point is now, and point where the mark is now.",
    "mark-whole-buffer": "Put point at the beginning and the mark at the end of the buffer.",
    "mark-word": "Set mark at the end of the next word.",
    "find-file": "Edit a file. It reads the file name in the minibuffer. If it is already open, switch to its buffer.",
    "save-buffer": "Save the current buffer in its file. A buffer without a file asks for a name.",
    "write-file": "Write the current buffer into a file with the name you type, and visit that file from now on.",
    "switch-to-buffer": "Display a buffer in the selected window. A new name makes a new empty buffer.",
    "list-buffers": "Display a list of all buffers in another window.",
    "kill-buffer": "Kill a buffer (close it). Enter alone kills the current one. Asks first if it has unsaved changes.",
    "rename-buffer": "Change the name of the current buffer.",
    "read-only-mode": "Make the buffer read-only, or writable again.",
    "not-modified": "Mark the buffer as unmodified, so it counts as saved. The ** goes away.",
    "save-buffers-kill-terminal": "Exit Emacs. (Not in the dojo: the tab stays open.)",
    "split-window-below": "Split the selected window into two windows, one above the other.",
    "split-window-right": "Split the selected window into two windows side by side.",
    "other-window": "Select another window, in the order top to bottom, left to right. A numeric argument moves several steps.",
    "delete-window": "Remove the selected window from the frame. The buffer lives on.",
    "delete-other-windows": "Make the selected window fill the frame.",
    "universal-argument": "Begin a numeric argument. C-u alone means four times. C-u C-u means sixteen.",
    "digit-argument": "Part of the numeric argument for the next command, like M-5.",
    "negative-argument": "Begin a negative numeric argument for the next command.",
    "kmacro-start-macro-or-insert-counter": "Start defining a keyboard macro. While one is being defined, insert the macro counter.",
    "kmacro-end-or-call-macro": "End the macro being defined, or run the last macro. A numeric argument runs it that many times.",
    "kmacro-start-macro": "Start defining a keyboard macro.",
    "kmacro-end-macro": "Finish defining a keyboard macro.",
    "kmacro-end-and-call-macro": "Run the last keyboard macro (finishing one first, if one is being defined). Then e repeats it.",
    "kill-rectangle": "Delete the rectangle between point and mark and save it. Yank it with C-x r y.",
    "delete-rectangle": "Delete the text of the rectangle between point and mark (not saved).",
    "yank-rectangle": "Insert the last killed rectangle with its upper left corner at point.",
    "string-rectangle": "Replace the rectangle between point and mark with a string on every line.",
    "open-rectangle": "Blank out the rectangle and push the text on its right further right.",
    "clear-rectangle": "Fill the rectangle between point and mark with spaces.",
    "copy-rectangle-as-kill": "Copy the rectangle between point and mark without deleting it.",
    "copy-to-register": "Copy the region into a register you name with one character.",
    "insert-register": "Insert the text from a register. Point goes after the text, the mark before it.",
    "point-to-register": "Store the current position in a register.",
    "jump-to-register": "Go to the position stored in a register.",
    "execute-extended-command": "Read a command name in the minibuffer and run it. Tab completes.",
    "keyboard-quit": "Cancel the command in progress, or the region, or a half-typed key sequence.",
    "describe-key": "Say which command a key runs, and show its documentation.",
    "describe-key-briefly": "Show the name of the command a key runs, in the echo area.",
    "describe-function": "Show the documentation of a command or function.",
    "help-with-tutorial": "Open the dojo's little tutorial.",
    "transpose-chars": "Swap the characters before and after point. At the end of a line, swap the two before point.",
    "transpose-words": "Swap the word before point with the word after it. Punctuation stays where it is.",
    "upcase-word": "Convert to upper case from point to the end of the word, and move past it.",
    "downcase-word": "Convert to lower case from point to the end of the word, and move past it.",
    "capitalize-word": "Capitalize from point to the end of the word, and move past it.",
    "fill-paragraph": "Fill (re-wrap) the paragraph at point so no line is longer than the fill column.",
    "open-line": "Insert a newline after point and leave point before it.",
    newline: "Insert a newline, like pressing RET.",
    "comment-dwim": "Comment or uncomment the region, or add a comment to the current line.",
    "comment-region": "Add comment marks to every line of the region.",
    "uncomment-region": "Remove comment marks from every line of the region.",
    "indent-for-tab-command": "Indent. (The dojo just inserts spaces up to the next multiple of four columns.)",
    "suspend-frame": "Suspend Emacs. (Not in the dojo.)",
    "what-line": "Print the current line number.",
    "sort-lines": "Sort the lines in the region alphabetically.",
    "delete-trailing-whitespace": "Delete spaces at the end of every line in the buffer.",
    "text-mode": "Switch the buffer to Text mode.",
    "fundamental-mode": "Switch the buffer to Fundamental mode (no special rules).",
    "python-mode": "Switch the buffer to Python mode. M-; adds # comments.",
    "emacs-lisp-mode": "Switch the buffer to Emacs-Lisp mode. M-; adds ;; comments.",
};

export const COMMANDS = Object.keys(DOC).sort();

// ---------- lookup ----------
const MAP = new Map<string, string>();
const PREFIXES = new Set<string>();
for (const bd of BINDINGS) {
    const keys = parseKeys(bd.keys);
    if (!keys) throw new Error(`bad key binding ${bd.keys}`);
    MAP.set(keys.join(" "), bd.cmd);
    for (let i = 1; i < keys.length; i++) PREFIXES.add(keys.slice(0, i).join(" "));
}

/** What a typed key sequence means: a command, the start of a longer sequence, or nothing. */
export function lookup(seq: string[]): { cmd: string } | "prefix" | null {
    const s = seq.join(" ");
    const cmd = MAP.get(s);
    if (cmd) return { cmd };
    return PREFIXES.has(s) ? "prefix" : null;
}

/** Every key sequence bound to a command, as Emacs writes them ("C-f, <right>"). */
export function keysFor(cmd: string): string[] {
    return BINDINGS.filter((x) => x.cmd === cmd && !(cmd === "digit-argument")).map((x) => emacsLabels(parseKeys(x.keys)!));
}
