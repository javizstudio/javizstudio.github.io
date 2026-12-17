// The commands of the simulated Emacs. Each one takes the editor and the prefix argument.
// Behaviour follows the GNU Emacs manual. See the "Checked against" list in missions.ts.
import type { Arg, Emacs } from "./engine";
import { FILL_COLUMN, TUTORIAL_TEXT, modeForFile } from "./consts";
import { COMMANDS, DOC, keysFor } from "./keymap";
import { emacsLabels } from "./keys";
import {
    backwardSentence, backwardWord, changeCase, colOf, fillParagraph, forwardLine, forwardSentence, forwardWord, isWordCh, lineCount, lineEnd, lineOf, lineStart, posOfLine,
    rectBetween, rectClear, rectDelete, rectExtract, rectInsert, rectOpen, rectString, type Rect,
} from "./text";

type Cmd = (e: Emacs, a: Arg) => void;

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Replace the text with a new version, changing only the part that differs (so marks and points stay put). */
function replaceDiff(e: Emacs, next: string) {
    const old = e.text;
    let p = 0;
    while (p < old.length && p < next.length && old[p] === next[p]) p++;
    let s = 0;
    while (s < old.length - p && s < next.length - p && old[old.length - 1 - s] === next[next.length - 1 - s]) s++;
    if (old.length === next.length && p === old.length) return;
    e.edit(p, old.length - s, next.slice(p, next.length - s));
}

function killRange(e: Emacs, lo: number, hi: number, backward: boolean) {
    if (lo === hi) return;
    e.killNew(e.text.slice(lo, hi), backward);
    e.edit(lo, hi, "");
    e.pt = lo;
    e.deactivateMark();
}

function moveChars(e: Emacs, n: number) {
    const target = e.pt + n;
    if (target > e.text.length) {
        e.pt = e.text.length;
        e.err("End of buffer");
    }
    if (target < 0) {
        e.pt = 0;
        e.err("Beginning of buffer");
    }
    e.pt = target;
}

function vertical(e: Emacs, n: number) {
    const t = e.text;
    const keep = (e.last === "next-line" || e.last === "previous-line") && e.goalCol !== null;
    const col = keep ? e.goalCol! : colOf(t, e.pt);
    e.goalCol = col;
    const cur = lineOf(t, e.pt) - 1;
    let target = cur + n;
    if (n > 0 && target > lineCount(t) - 1) {
        if (e.pt === t.length) e.err("End of buffer");
        e.pt = t.length;
        return;
    }
    if (n < 0) {
        if (cur === 0) e.err("Beginning of buffer");
        target = Math.max(0, target);
    }
    const start = posOfLine(t, target + 1);
    e.pt = start + Math.min(col, lineEnd(t, start) - start);
}

function deleteChars(e: Emacs, a: Arg, n: number) {
    const t = e.text;
    const target = e.pt + n;
    if (target > t.length) e.err("End of buffer");
    if (target < 0) e.err("Beginning of buffer");
    const lo = Math.min(e.pt, target);
    const hi = Math.max(e.pt, target);
    if (a.given) killRange(e, lo, hi, n < 0);
    else {
        e.edit(lo, hi, "");
        e.pt = lo;
    }
}

function scrollLines(e: Emacs, lines: number) {
    const w = e.win;
    const t = e.text;
    const rows = e.rowsOf(e.sel);
    const total = lineCount(t);
    const col = colOf(t, e.pt);
    if (lines > 0) {
        if (w.top + rows >= total) e.err("End of buffer");
        w.top = Math.min(w.top + lines, total - 1);
        if (lineOf(t, e.pt) - 1 < w.top) {
            const start = posOfLine(t, w.top + 1);
            e.pt = start + Math.min(col, lineEnd(t, start) - start);
        }
    } else {
        if (w.top === 0) e.err("Beginning of buffer");
        w.top = Math.max(0, w.top + lines);
        if (lineOf(t, e.pt) - 1 >= w.top + rows) {
            const start = posOfLine(t, w.top + rows);
            e.pt = start + Math.min(col, lineEnd(t, start) - start);
        }
    }
}

const needRegion = (e: Emacs): [number, number] => {
    const b = e.cb;
    if (b.mark === null) e.err("The mark is not set now, so there is no region");
    if (!b.markActive) e.err("The mark is not active now");
    return [Math.min(b.mark, e.pt), Math.max(b.mark, e.pt)];
};
const needMark = (e: Emacs): number => {
    if (e.cb.mark === null) e.err("The mark is not set now, so there is no region");
    return e.cb.mark!;
};

function caseWord(mode: "up" | "down" | "capitalize"): Cmd {
    return (e, a) => {
        const t = e.text;
        if (a.n >= 0) {
            const end = forwardWord(t, e.pt, a.n);
            e.edit(e.pt, end, changeCase(t, e.pt, end, mode).slice(e.pt, end));
            e.pt = end;
        } else {
            const start = backwardWord(t, e.pt, -a.n);
            const at = e.pt;
            e.edit(start, at, changeCase(t, start, at, mode).slice(start, at));
            e.pt = at;
        }
    };
}

// ---------- rectangles ----------
/** The lines of the rectangle as one block, so text.ts can work on it. Returns where the block sits in the buffer. */
function rectBlock(e: Emacs) {
    const t = e.text;
    const r = rectBetween(t, needMark(e), e.pt);
    const a = posOfLine(t, r.l1 + 1);
    const b = lineEnd(t, posOfLine(t, r.l2 + 1));
    return { r, a, b, block: t.slice(a, b), rel: { ...r, l1: 0, l2: r.l2 - r.l1 } as Rect };
}
function rectEdit(e: Emacs, f: (block: string, rel: Rect) => string) {
    const { r, a, b, block, rel } = rectBlock(e);
    const next = f(block, rel);
    if (next !== block) e.edit(a, b, next);
    const start = posOfLine(e.text, r.l1 + 1);
    e.pt = start + Math.min(r.c1, lineEnd(e.text, start) - start);
    e.deactivateMark();
}

// ---------- registers and files ----------
function saveAs(e: Emacs, name0: string) {
    const name = name0.replace(/^~\//, "").trim();
    if (!name) e.err("No file name given");
    const b = e.cb;
    const write = () => {
        b.file = name;
        const base = name.slice(name.lastIndexOf("/") + 1);
        if (b.name !== base) e.renameBuffer(b, e.uniqueName(base));
        b.mode = modeForFile(name);
        e.fs[name] = b.text;
        b.savedText = b.text;
        b.mod = false;
        e.say(`Wrote ~/${name}`);
    };
    if (Object.prototype.hasOwnProperty.call(e.fs, name) && b.file !== name) e.askYN(`File ‘~/${name}’ exists; overwrite? `, (yes) => (yes ? write() : e.say("Canceled")));
    else write();
}

function helpBuffer(e: Emacs, text: string) {
    const b = e.bufByName("*Help*") ?? e.newBuffer("*Help*", "", null, "Help");
    b.readOnly = true;
    b.mode = "Help";
    e.setRaw(b, text);
    const w = e.displayOther("*Help*");
    w.pt = 0;
}
const keyList = (cmd: string) => {
    const ks = keysFor(cmd);
    return ks.length ? `It is bound to ${ks.join(", ")}.` : `It is not bound to any key. Run it with M-x ${cmd}.`;
};
export function describeResult(e: Emacs, seq: string[], cmd: string | null, brief: boolean) {
    const label = emacsLabels(seq);
    if (!cmd) return e.say(`${label} is undefined`);
    if (brief) return e.say(`${label} runs the command ${cmd}`);
    const where = cmd === "self-insert-command" ? "It is bound to every printing key: a, b, c, 1, 2, ..." : keyList(cmd);
    helpBuffer(e, `${label} runs the command ${cmd} (found in global-map),\nwhich is an interactive command.\n\n${where}\n\n${DOC[cmd] ?? ""}\n`);
}

function bufferListText(e: Emacs): string {
    const cur = e.cb.name;
    const rows = e.bufs
        .filter((b) => !b.name.startsWith(" "))
        .map((b) => {
            const flags = `${b.name === cur ? "." : " "}${b.readOnly ? "%" : " "}${b.mod ? "*" : " "}`;
            return `${flags} ${b.name.padEnd(14).slice(0, 14)} ${String(b.text.length).padStart(5)} ${b.mode.padEnd(8).slice(0, 8)} ${b.file ? `~/${b.file}` : ""}`.trimEnd();
        });
    return ["CRM Buffer           Size Mode     File", "--- ------           ---- ----     ----", ...rows].join("\n") + "\n";
}

export const CMDS: Record<string, Cmd> = {
    // ---------- moving ----------
    "self-insert-command": (e, a) => {
        if (a.n < 0) e.err("Negative repetition argument " + a.n);
        if (a.n > 0) e.insert((e.typed === "Space" ? " " : e.typed).repeat(a.n));
    },
    "forward-char": (e, a) => moveChars(e, a.n),
    "backward-char": (e, a) => moveChars(e, -a.n),
    "next-line": (e, a) => vertical(e, a.n),
    "previous-line": (e, a) => vertical(e, -a.n),
    "move-beginning-of-line": (e, a) => {
        const p = a.n === 1 ? e.pt : forwardLine(e.text, e.pt, a.n - 1);
        e.pt = lineStart(e.text, p);
    },
    "move-end-of-line": (e, a) => {
        const p = a.n === 1 ? e.pt : forwardLine(e.text, e.pt, a.n - 1);
        e.pt = lineEnd(e.text, p);
    },
    "forward-word": (e, a) => {
        e.pt = forwardWord(e.text, e.pt, a.n);
    },
    "backward-word": (e, a) => {
        e.pt = backwardWord(e.text, e.pt, a.n);
    },
    "forward-sentence": (e, a) => {
        e.pt = forwardSentence(e.text, e.pt, a.n);
    },
    "backward-sentence": (e, a) => {
        e.pt = backwardSentence(e.text, e.pt, a.n);
    },
    "beginning-of-buffer": (e, a) => {
        if (!a.plain && !e.region) {
            e.setMark(e.pt, false);
            e.say("Mark set");
        }
        if (a.given && !a.plain) {
            e.pt = Math.floor((e.text.length * a.n) / 10);
            e.pt = forwardLine(e.text, e.pt, 1);
        } else e.pt = 0;
    },
    "end-of-buffer": (e, a) => {
        if (!a.plain && !e.region) {
            e.setMark(e.pt, false);
            e.say("Mark set");
        }
        if (a.given && !a.plain) {
            e.pt = e.text.length - Math.floor((e.text.length * a.n) / 10);
            e.pt = forwardLine(e.text, e.pt, 1);
        } else e.pt = e.text.length;
    },
    "scroll-up-command": (e, a) => scrollLines(e, a.given && !a.plain ? a.n : e.rowsOf(e.sel) - 2),
    "scroll-down-command": (e, a) => scrollLines(e, a.given && !a.plain ? -a.n : -(e.rowsOf(e.sel) - 2)),
    "recenter-top-bottom": (e, a) => {
        const rows = e.rowsOf(e.sel);
        const line = lineOf(e.text, e.pt) - 1;
        let top: number;
        if (a.given && !a.plain) top = a.n >= 0 ? line - a.n : line - (rows + a.n);
        else {
            e.recenterStep = a.plain ? 0 : e.last === "recenter-top-bottom" ? (e.recenterStep + 1) % 3 : 0;
            top = e.recenterStep === 0 ? line - Math.floor(rows / 2) : e.recenterStep === 1 ? line : line - (rows - 1);
        }
        e.win.top = Math.max(0, top);
    },
    "goto-line": (e, a) => {
        const go = (n: number) => {
            e.pt = posOfLine(e.text, n);
        };
        if (a.given && !a.plain) go(a.n);
        else e.openMini("Goto line: ", "number", (v) => go(parseInt(v, 10)));
    },

    // ---------- deleting and killing ----------
    "delete-char": (e, a) => deleteChars(e, a, a.n),
    "delete-backward-char": (e, a) => deleteChars(e, a, -a.n),
    "kill-word": (e, a) => {
        const t = e.text;
        if (a.n >= 0) {
            const end = forwardWord(t, e.pt, a.n);
            if (end === e.pt && a.n > 0) e.err("End of buffer");
            killRange(e, e.pt, end, false);
        } else {
            const start = backwardWord(t, e.pt, -a.n);
            if (start === e.pt) e.err("Beginning of buffer");
            killRange(e, start, e.pt, true);
        }
    },
    "backward-kill-word": (e, a) => CMDS["kill-word"](e, { ...a, n: -a.n }),
    "kill-line": (e, a) => {
        const t = e.text;
        const p = e.pt;
        if (!a.given) {
            if (p >= t.length) e.err("End of buffer");
            const le = lineEnd(t, p);
            const end = /^[ \t]*$/.test(t.slice(p, le)) ? Math.min(t.length, le + 1) : le;
            killRange(e, p, end, false);
        } else if (a.n > 0) {
            if (p >= t.length) e.err("End of buffer");
            killRange(e, p, forwardLine(t, p, a.n), false);
        } else if (a.n === 0) killRange(e, lineStart(t, p), p, true);
        else {
            if (lineStart(t, p) === 0) e.err("Beginning of buffer");
            killRange(e, forwardLine(t, lineStart(t, p), a.n), p, true);
        }
    },
    "kill-whole-line": (e) => {
        const t = e.text;
        const s = lineStart(t, e.pt);
        killRange(e, s, Math.min(t.length, lineEnd(t, e.pt) + 1), false);
    },
    "kill-sentence": (e, a) => {
        const end = forwardSentence(e.text, e.pt, a.n);
        killRange(e, Math.min(e.pt, end), Math.max(e.pt, end), a.n < 0);
    },
    "just-one-space": (e) => {
        const t = e.text;
        let s = e.pt;
        let f = e.pt;
        while (s > 0 && /[ \t]/.test(t[s - 1])) s--;
        while (f < t.length && /[ \t]/.test(t[f])) f++;
        e.edit(s, f, " ");
        e.pt = s + 1;
    },
    "delete-horizontal-space": (e) => {
        const t = e.text;
        let s = e.pt;
        let f = e.pt;
        while (s > 0 && /[ \t]/.test(t[s - 1])) s--;
        while (f < t.length && /[ \t]/.test(t[f])) f++;
        e.edit(s, f, "");
        e.pt = s;
    },

    // ---------- kill ring, yank, undo ----------
    "kill-region": (e) => {
        const [lo, hi] = needRegion(e);
        killRange(e, lo, hi, false);
        e.deactivateMark();
    },
    "kill-ring-save": (e) => {
        const [lo, hi] = needRegion(e);
        e.killNew(e.text.slice(lo, hi), false);
        e.killed = false; // a kill after M-w starts a new entry
        e.deactivateMark();
    },
    yank: (e, a) => {
        if (!e.kr.length) e.err("Kill ring is empty");
        if (a.given && !a.plain) e.krPtr = mod(e.krPtr + a.n - 1, e.kr.length);
        const text = e.kr[e.krPtr];
        const start = e.pt;
        e.insert(text);
        e.setMark(start, false);
        if (a.plain) {
            e.pt = start;
            e.cb.mark = start + text.length;
        }
        e.yankInfo = { start, end: start + text.length, plain: a.plain };
        e.say("Mark set");
    },
    "yank-pop": (e, a) => {
        if ((e.last !== "yank" && e.last !== "yank-pop") || !e.yankInfo) e.err("Previous command was not a yank");
        e.krPtr = mod(e.krPtr + a.n, e.kr.length);
        const text = e.kr[e.krPtr];
        const y = e.yankInfo!;
        e.edit(y.start, y.end, text);
        e.yankInfo = { ...y, end: y.start + text.length };
        e.pt = y.plain ? y.start : y.start + text.length;
        if (y.plain) e.cb.mark = y.start + text.length;
    },
    undo: (e, a) => {
        const b = e.cb;
        let p = e.last === "undo" && e.undoBuf === b.name ? e.undoPtr : b.hist.length - 1;
        for (let i = 0; i < Math.max(1, a.n); i++) {
            if (p < 0) e.err("No further undo information");
            const snap = b.hist[p];
            b.hist.push({ text: b.text, pt: e.pt });
            b.text = snap.text;
            b.mod = b.text !== b.savedText;
            if (b.mark !== null) b.mark = Math.min(b.mark, b.text.length);
            for (const w of e.wins.values()) if (w.buf === b.name) w.pt = Math.min(w.pt, b.text.length);
            e.pt = snap.pt;
            p--;
        }
        e.undoPtr = p;
        e.undoBuf = b.name;
        e.say("Undo");
    },

    // ---------- search and replace ----------
    "isearch-forward": (e) => e.startIsearch(true),
    "isearch-backward": (e) => e.startIsearch(false),
    "query-replace": (e) =>
        e.openMini("Query replace: ", "free", (from) => {
            if (!from) e.err("Empty search string");
            e.openMini(`Query replace ${from} with: `, "free", (to) => e.startQuery(from, to, true));
        }),
    "replace-string": (e) =>
        e.openMini("Replace string: ", "free", (from) => {
            if (!from) e.err("Empty search string");
            e.openMini(`Replace string ${from} with: `, "free", (to) => e.startQuery(from, to, false));
        }),

    // ---------- mark and region ----------
    "set-mark-command": (e, a) => {
        const b = e.cb;
        if (a.given) {
            if (b.mark === null) e.err("No mark set in this buffer");
            const target = b.mark!;
            b.markActive = false;
            if (b.markRing.length) {
                b.markRing.push(target);
                b.mark = b.markRing.shift()!;
            }
            e.pt = target;
            return;
        }
        if (e.last === "set-mark-command") {
            b.markActive = !b.markActive;
            e.say(b.markActive ? "Mark activated" : "Mark deactivated");
        } else if (b.mark === e.pt) {
            b.markActive = true;
            e.say("Mark activated");
        } else {
            e.setMark(e.pt, true);
            e.say("Mark set");
        }
    },
    "exchange-point-and-mark": (e, a) => {
        const b = e.cb;
        if (b.mark === null) e.err("No mark set in this buffer");
        const m = b.mark!;
        b.mark = e.pt;
        e.pt = m;
        b.markActive = !a.given;
    },
    "mark-whole-buffer": (e) => {
        e.setMark(e.pt, false);
        e.setMark(e.text.length, true);
        e.pt = 0;
    },
    "mark-word": (e, a) => {
        e.setMark(forwardWord(e.text, e.pt, a.n), true);
        e.say("Mark set");
    },

    // ---------- files and buffers ----------
    "find-file": (e) => e.openMini("Find file: ~/", "confirm", (v) => e.visit(v), { cands: Object.keys(e.fs) }),
    "save-buffer": (e) => {
        const b = e.cb;
        if (!b.file) {
            e.openMini("File to save in: ~/", "confirm", (v) => saveAs(e, v), { cands: Object.keys(e.fs) });
            return;
        }
        if (!b.mod) {
            e.say("(No changes need to be saved)");
            return;
        }
        e.fs[b.file] = b.text;
        b.savedText = b.text;
        b.mod = false;
        e.say(`Wrote ~/${b.file}`);
    },
    "write-file": (e) => e.openMini("Write file: ~/", "confirm", (v) => saveAs(e, v), { cands: Object.keys(e.fs) }),
    "switch-to-buffer": (e) => {
        const def = e.otherBuffer();
        e.openMini(def ? `Switch to buffer (default ${def}): ` : "Switch to buffer: ", "confirm", (v) => {
            const name = v || def;
            if (!name) return e.err("No other buffer");
            e.switchTo(name);
        }, { cands: e.bufs.map((b) => b.name), def: def ?? "" });
    },
    "list-buffers": (e) => {
        const b = e.bufByName("*Buffer List*") ?? e.newBuffer("*Buffer List*", "", null, "Buffer Menu");
        b.readOnly = true;
        b.mode = "Buffer Menu";
        e.setRaw(b, bufferListText(e));
        e.displayOther("*Buffer List*");
    },
    "buffer-menu-this-window": (e) => {
        const line = e.text.slice(lineStart(e.text, e.pt), lineEnd(e.text, e.pt));
        const name = line.slice(4, 18).trim();
        if (!name || !e.bufByName(name) || lineOf(e.text, e.pt) < 3) e.err("No buffer on this line");
        e.showBuffer(e.win, name);
    },
    "quit-window": (e) => {
        const w = e.win;
        if (w.popup && e.windowOrder.length > 1) return e.deleteWindow(w.id);
        const prev = [...w.prev].reverse().find((n) => e.bufByName(n)) ?? e.otherBuffer();
        if (prev) e.showBuffer(w, prev);
    },
    "kill-buffer": (e) => {
        const cur = e.cb.name;
        e.openMini(`Kill buffer (default ${cur}): `, "confirm", (v) => {
            const name = v || cur;
            const b = e.bufByName(name);
            if (!b) e.err(`No such buffer: ${name}`);
            if (b!.mod && b!.file) e.openMini(`Buffer ${name} modified; kill anyway? (yes or no) `, "yesno", (ans) => ans === "yes" && e.killBuffer(name));
            else e.killBuffer(name);
        }, { cands: e.bufs.map((b) => b.name), def: cur });
    },
    "rename-buffer": (e) =>
        e.openMini("Rename buffer (to new name): ", "free", (v) => {
            if (!v) e.err("No name given");
            if (e.bufByName(v) && v !== e.cb.name) e.err(`Buffer name ‘${v}’ is in use`);
            e.renameBuffer(e.cb, v);
        }),
    "read-only-mode": (e) => {
        e.cb.readOnly = !e.cb.readOnly;
        e.say(e.cb.readOnly ? "Read-only mode enabled" : "Read-only mode disabled");
    },
    "not-modified": (e, a) => {
        e.cb.mod = a.given;
        e.say(a.given ? "Modification-flag set" : "Modification-flag cleared");
    },
    "save-buffers-kill-terminal": (e) => e.say("The dojo stays open. Close the browser tab when you are done."),
    "suspend-frame": (e) => e.say("The dojo cannot be suspended."),

    // ---------- windows ----------
    "split-window-below": (e) => void e.splitSelected("v"),
    "split-window-right": (e) => void e.splitSelected("h"),
    "other-window": (e, a) => {
        const ord = e.windowOrder;
        e.selectWindow(ord[mod(ord.indexOf(e.sel) + a.n, ord.length)]);
    },
    "delete-window": (e) => e.deleteWindow(e.sel),
    "delete-other-windows": (e) => e.deleteOthers(),

    // ---------- prefix arguments (really handled before commands run) ----------
    "universal-argument": (e) => e.say("Type C-u before the command you want to repeat."),
    "digit-argument": (e) => e.say("Type M-5 (Alt and a digit) before the command you want to repeat."),
    "negative-argument": (e) => e.say("Type M-- (Alt and minus) before a command."),

    // ---------- keyboard macros ----------
    "kmacro-start-macro-or-insert-counter": (e) => {
        if (e.defining || e.replaying > 0) {
            e.insert(String(e.counter));
            e.counter++;
        } else e.startMacro();
    },
    "kmacro-start-macro": (e) => e.startMacro(),
    "kmacro-end-macro": (e, a) => {
        e.endMacro();
        if (a.given && a.n > 1) e.runMacro(a.n - 1);
    },
    "kmacro-end-or-call-macro": (e, a) => {
        if (e.defining) {
            e.endMacro();
            if (a.given && a.n > 1) e.runMacro(a.n - 1);
        } else e.runMacro(a.given ? a.n : 1);
    },
    "kmacro-end-and-call-macro": (e, a) => {
        if (e.defining) e.endMacro();
        e.runMacro(a.given ? a.n : 1);
        if (!e.errored) {
            e.say("(Type e to repeat macro)");
            e.macroRepeat = true;
        }
    },

    // ---------- rectangles ----------
    "kill-rectangle": (e) => {
        const { rel, block } = rectBlock(e);
        e.rectKill = rectExtract(block, rel);
        rectEdit(e, (bl, r) => rectDelete(bl, r));
    },
    "copy-rectangle-as-kill": (e) => {
        const { rel, block } = rectBlock(e);
        e.rectKill = rectExtract(block, rel);
        e.deactivateMark();
    },
    "delete-rectangle": (e) => rectEdit(e, (bl, r) => rectDelete(bl, r)),
    "clear-rectangle": (e) => rectEdit(e, (bl, r) => rectClear(bl, r)),
    "open-rectangle": (e) => rectEdit(e, (bl, r) => rectOpen(bl, r)),
    "string-rectangle": (e) => {
        needMark(e);
        e.openMini("String rectangle: ", "free", (s) => rectEdit(e, (bl, r) => rectString(bl, r, s)));
    },
    "yank-rectangle": (e) => {
        const rows = e.rectKill;
        if (!rows) return e.err("No rectangle has been killed");
        const t = e.text;
        const l1 = lineOf(t, e.pt);
        const lastLine = Math.min(l1 + rows.length - 1, lineCount(t));
        const a = posOfLine(t, l1);
        const b = lineEnd(t, posOfLine(t, lastLine));
        const start = e.pt;
        const res = rectInsert(t.slice(a, b), e.pt - a, rows);
        e.edit(a, b, res.text);
        e.pt = a + res.point;
        e.setMark(start, false);
    },

    // ---------- registers ----------
    "copy-to-register": (e, a) =>
        e.askChar("Copy to register: ", (ch) => {
            const [lo, hi] = [Math.min(needMark(e), e.pt), Math.max(needMark(e), e.pt)];
            e.registers[ch] = { kind: "text", text: e.text.slice(lo, hi) };
            if (a.given) {
                e.edit(lo, hi, "");
                e.pt = lo;
            }
            e.deactivateMark();
        }),
    "insert-register": (e, a) =>
        e.askChar("Insert register: ", (ch) => {
            const r = e.registers[ch];
            if (!r || r.kind !== "text") e.err("Register does not contain text");
            const text = (r as { text: string }).text;
            const start = e.pt;
            e.insert(text);
            if (a.given) {
                e.setMark(e.pt, false);
                e.pt = start;
            } else e.setMark(start, false);
        }),
    "point-to-register": (e) => e.askChar("Point to register: ", (ch) => void (e.registers[ch] = { kind: "point", buf: e.cb.name, pos: e.pt })),
    "jump-to-register": (e) =>
        e.askChar("Jump to register: ", (ch) => {
            const r = e.registers[ch];
            if (!r || r.kind !== "point") e.err("Register doesn't contain a buffer position or configuration");
            const pr = r as { buf: string; pos: number };
            if (pr.buf !== e.cb.name) {
                if (!e.bufByName(pr.buf)) e.err("That register's buffer no longer exists");
                e.switchTo(pr.buf);
            }
            e.pt = pr.pos;
        }),

    // ---------- minibuffer, quit, help ----------
    "execute-extended-command": (e, a) =>
        e.openMini("M-x ", "strict", (name) => {
            e.runNamed(name, a);
            const key = keysFor(name)[0];
            if (key && !e.mini && !e.msg && !e.readChar && !e.isearch && !e.qr) e.say(`You can run the command ‘${name}’ with ${key}`);
        }, { cands: COMMANDS, xcmd: true }),
    "keyboard-quit": (e) => {
        const wasDefining = e.defining;
        e.quit();
        e.defining = false;
        e.deactivateMark();
        if (e.replaying > 0 || wasDefining) e.err("Quit");
        e.say("Quit");
    },
    "describe-key": (e) => {
        e.describing = "full";
    },
    "describe-key-briefly": (e) => {
        e.describing = "brief";
    },
    "describe-function": (e) =>
        e.openMini("Describe function: ", "strict", (name) => {
            helpBuffer(e, `${name} is an interactive command.\n\n${keyList(name)}\n\n${DOC[name] ?? ""}\n`);
        }, { cands: COMMANDS }),
    "help-with-tutorial": (e) => {
        const b = e.bufByName("TUTORIAL") ?? e.newBuffer("TUTORIAL", TUTORIAL_TEXT, null, "Text");
        e.showBuffer(e.win, b.name);
    },

    // ---------- text ----------
    "transpose-chars": (e) => {
        const t = e.text;
        let p = e.pt;
        if (p === lineEnd(t, p) && p > 0) p--;
        if (p <= 0) e.err("Beginning of buffer");
        if (p >= t.length) e.err("End of buffer");
        e.edit(p - 1, p + 1, t[p] + t[p - 1]);
        e.pt = p + 1;
    },
    "transpose-words": (e) => {
        const t = e.text;
        const inside = isWordCh(t[e.pt - 1]) && isWordCh(t[e.pt]);
        let endA = e.pt;
        if (inside) endA = forwardWord(t, e.pt);
        else while (endA > 0 && !isWordCh(t[endA - 1])) endA--;
        if (endA === 0) e.err("Don't have two things to transpose");
        const startA = backwardWord(t, endA);
        const endB = forwardWord(t, endA);
        if (endB === endA) e.err("Don't have two things to transpose");
        let startB = endA;
        while (!isWordCh(t[startB])) startB++;
        e.edit(startA, endB, t.slice(startB, endB) + t.slice(endA, startB) + t.slice(startA, endA));
        e.pt = endB;
    },
    "upcase-word": caseWord("up"),
    "downcase-word": caseWord("down"),
    "capitalize-word": caseWord("capitalize"),
    "fill-paragraph": (e) => {
        const res = fillParagraph(e.text, e.pt, FILL_COLUMN);
        if (!res) {
            e.say("Nothing to fill here");
            return;
        }
        replaceDiff(e, res.text);
        e.pt = res.point;
    },
    "open-line": (e, a) => {
        const at = e.pt;
        e.edit(at, at, "\n".repeat(Math.max(0, a.n)));
        e.pt = at;
    },
    newline: (e, a) => e.insert("\n".repeat(Math.max(0, a.n))),
    "indent-for-tab-command": (e) => e.insert(" ".repeat(4 - (colOf(e.text, e.pt) % 4))),
    "comment-dwim": (e) => {
        const mode = e.cb.mode;
        const cs = mode === "Python" ? "# " : mode === "Emacs-Lisp" || mode === "Lisp Interaction" ? ";; " : null;
        if (!cs) e.err("No comment syntax is defined.  Set `comment-start'");
        if (e.region) return CMDS["comment-region"](e, { n: 1, given: false, plain: false });
        const t = e.text;
        const ls = lineStart(t, e.pt);
        const le = lineEnd(t, e.pt);
        const line = t.slice(ls, le);
        const mark = cs!.trim();
        if (/^\s*$/.test(line)) {
            e.edit(le, le, cs!);
            e.pt = le + cs!.length;
            return;
        }
        const at = mark === "#" ? line.indexOf("# ") : line.indexOf("; ");
        if (at >= 0) {
            e.pt = ls + at + 2;
            return;
        }
        const end = ls + line.replace(/\s+$/, "").length;
        const text = ` ${mark === "#" ? "# " : "; "}`;
        e.edit(end, le, text);
        e.pt = end + text.length;
    },
    "comment-region": (e) => {
        const t = e.text;
        const mode = e.cb.mode;
        const cs = mode === "Python" ? "# " : mode === "Emacs-Lisp" || mode === "Lisp Interaction" ? ";; " : null;
        if (!cs) e.err("No comment syntax is defined.  Set `comment-start'");
        const mk = needMark(e);
        const lo = Math.min(mk, e.pt);
        let hi = Math.max(mk, e.pt);
        if (hi > lo && hi === lineStart(t, hi)) hi--; // a region ending at the start of a line does not include that line
        const a = lineStart(t, lo);
        const b = lineEnd(t, hi);
        const lines = t.slice(a, b).split("\n");
        const marker = cs!.trim();
        const body = lines.filter((l) => l.trim());
        const all = body.length > 0 && body.every((l) => l.trimStart().startsWith(marker));
        let out: string[];
        if (all) out = lines.map((l) => l.replace(new RegExp(`^(\\s*)${marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}+ ?`), "$1"));
        else {
            const indent = Math.min(...body.map((l) => l.length - l.trimStart().length));
            out = lines.map((l) => (l.trim() ? l.slice(0, indent) + cs + l.slice(indent) : l));
        }
        e.edit(a, b, out.join("\n"));
        e.pt = a;
        e.deactivateMark();
    },
    "uncomment-region": (e) => {
        const t = e.text;
        const mk = needMark(e);
        const lo = Math.min(mk, e.pt);
        let hi = Math.max(mk, e.pt);
        if (hi > lo && hi === lineStart(t, hi)) hi--;
        const a = lineStart(t, lo);
        const b = lineEnd(t, hi);
        e.edit(a, b, t.slice(a, b).split("\n").map((l) => l.replace(/^(\s*)(#+|;+) ?/, "$1")).join("\n"));
        e.pt = a;
        e.deactivateMark();
    },
    "sort-lines": (e) => {
        const t = e.text;
        const mk = needMark(e);
        const lo = Math.min(mk, e.pt);
        let hi = Math.max(mk, e.pt);
        if (hi > lo && hi === lineStart(t, hi)) hi--;
        const a = lineStart(t, lo);
        const b = lineEnd(t, hi);
        e.edit(a, b, t.slice(a, b).split("\n").sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)).join("\n"));
        e.pt = a;
        e.deactivateMark();
    },
    "delete-trailing-whitespace": (e) => replaceDiff(e, e.text.split("\n").map((l) => l.replace(/[ \t]+$/, "")).join("\n")),
    "what-line": (e) => e.say(`Line ${lineOf(e.text, e.pt)}`),
    "text-mode": (e) => void (e.cb.mode = "Text"),
    "fundamental-mode": (e) => void (e.cb.mode = "Fundamental"),
    "python-mode": (e) => void (e.cb.mode = "Python"),
    "emacs-lisp-mode": (e) => void (e.cb.mode = "Emacs-Lisp"),
};
