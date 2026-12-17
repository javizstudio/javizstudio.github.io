// Constants shared by the engine and the commands.
import type { Rect } from "./window-tree";

export const COLS = 64;
export const ROWS = 18;
export const AREA: Rect = { x: 0, y: 0, w: COLS, h: ROWS - 1 };
export const FILL_COLUMN = 40;

export const DEFAULT_FILES: Record<string, string> = {
    "notes.txt": "Emacs notes\n\nPoint is the cursor.\nThe mark is the other end of the region.\n",
    "todo.txt": "Things to do\n\nBuy milk\nWater the plants\nCall Sam\n",
    "hello.py": "def hello(name):\n    print('Hello,', name)\n\nhello('Emacs')\n",
    "shopping.txt": "apples\nbread\neggs\nmilk\n",
    "init.el": ";; My Emacs setup\n(setq inhibit-startup-screen t)\n",
};
export const SCRATCH_TEXT = ";; Scratch buffer: text here is not saved.\n;; Open a file with C-x C-f.\n\n";

export const TUTORIAL_TEXT = `Emacs Dojo tutorial

C- means hold Ctrl. M- means hold Alt (Option on a Mac),
or press Esc first and let go.

Move:    C-f C-b C-n C-p     (right, left, down, up)
Kill:    C-k kills to the end of the line
Yank:    C-y pastes the last kill
Undo:    C-/ (or C-x u)
Quit:    C-g cancels whatever you started
Save:    C-x C-s
Help:    C-h k then a key tells you what it does

Try them on this text. Press C-x k and RET to close it.
`;

export const modeForFile = (f: string) => (f.endsWith(".txt") ? "Text" : f.endsWith(".py") ? "Python" : f.endsWith(".el") ? "Emacs-Lisp" : "Fundamental");
export const baseName = (f: string) => f.slice(f.lastIndexOf("/") + 1);
