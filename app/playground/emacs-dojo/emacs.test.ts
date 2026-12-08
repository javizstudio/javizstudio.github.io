// Checks the Emacs Dojo: text helpers (words, sentences, fill, rectangles) on hand-worked cases, the editing engine (kill, kill ring, undo,
// search, query-replace, mark, minibuffer, files, buffers, windows, prefix arguments, macros, rectangles, registers, help), key mapping,
// the screen drawing, and every mission: solvable, not solved at the start, a valid quiz, and many wrong attempts that must be rejected.
// Run with: npm run test:emacs
import { Emacs, play, COLS, ROWS } from "./engine";
import { CMDS } from "./commands";
import { BINDINGS, COMMANDS, DOC, lookup } from "./keymap";
import { BROWSER_KEEPS, emacsLabel, fromEvent, normKey, parseKeys } from "./keys";
import { GLOSSARY, SIMPLIFIED, WORLDS, build, cheatGroups, missions, rankFor, worldStart } from "./missions";
import { frameLines, renderFrame } from "./render";
import { backwardSentence, backwardWord, changeCase, fillParagraph, findBackward, findForward, forwardSentence, forwardWord, matchCase, rectBetween, rectClear, rectDelete, rectExtract, rectInsert, rectOpen, rectString, sentenceBounds } from "./text";
import { canSplit, layout, leaf, order, parseShape, remove, shapeRects, split } from "./window-tree";

let failed = 0;
let checks = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (name: string, cond: boolean, msg = "was false") => {
    checks++;
    if (!cond) fail(name, msg);
};
/** An editor with one file buffer holding text, point at `at`. */
const mk = (text: string, at = 0, file = "t.txt") => {
    const e = new Emacs();
    e.fs[file] = text;
    e.visit(file);
    e.pt = at;
    e.msg = "";
    return e;
};
const keys = (e: Emacs, s: string) => {
    play(e, [s]);
    return e;
};
const typed = (e: Emacs, s: string) => {
    play(e, [`type:${s}`]);
    return e;
};

// ---------- text helpers ----------
{
    const t = "foo, bar-baz  qux";
    eq("M-f from 0 stops after foo", forwardWord(t, 0), 3);
    eq("M-f skips the comma and space", forwardWord(t, 3), 8);
    eq("M-f stops at the hyphen", forwardWord(t, 8), 12);
    eq("M-f across two spaces", forwardWord(t, 12), 17);
    eq("M-f at the end stays", forwardWord(t, 17), 17);
    eq("M-b from the end stops before qux", backwardWord(t, 17), 14);
    eq("M-b over spaces then baz", backwardWord(t, 14), 9);
    eq("M-b stops after the hyphen", backwardWord(t, 9), 5);
    eq("M-b to the start", backwardWord(t, 5), 0);
    eq("M-b in the middle of a word goes to its start", backwardWord(t, 6), 5);
    eq("M-f in the middle of a word goes to its end", forwardWord(t, 6), 8);
    eq("M-f with a count of 3", forwardWord(t, 0, 3), 12);
    eq("negative count goes backward", forwardWord(t, 17, -2), 9);
    eq("digits count as word characters", forwardWord("abc123 x", 0), 6);

    const s = "First one.  Second one?  Third!  Fourth";
    eq("M-e from the start", forwardSentence(s, 0), 10);
    eq("M-e again", forwardSentence(s, 10), 24 - 1);
    eq("M-e third", forwardSentence(s, 23), 31);
    eq("M-e last sentence ends at the end of the text", forwardSentence(s, 32), s.length);
    eq("M-a from the middle of sentence 2", backwardSentence(s, 20), 12);
    eq("M-a from the end of sentence 2 goes to its start", backwardSentence(s, 23), 12);
    eq("M-a from the start of sentence 2 goes to sentence 1", backwardSentence(s, 12), 0);
    eq("one space does not end a sentence", forwardSentence("Mr. Smith is here.  Yes.", 0), 18);
    eq("a line end ends a sentence", forwardSentence("Hello there.\nNext line.\n", 0), 12);
    eq("sentence ends before closing quotes", sentenceBounds('He said "go."  Then left.').ends[0], 13);
    const para = sentenceBounds("One.\n\nTwo three.");
    eq("a blank line separates paragraphs", para, { starts: [0, 6], ends: [4, 16] });

    const text = "The quick brown fox jumps over the lazy dog.  It was fun and we laughed a lot.\nmore text here\n\nNext paragraph.\n";
    const f = fillParagraph(text, 0, 40)!;
    eq("fill at 40 columns", f.text, "The quick brown fox jumps over the lazy\ndog.  It was fun and we laughed a lot.\nmore text here\n\nNext paragraph.\n");
    ok("fill never makes a line longer than 40", f.text.split("\n").every((l) => l.length <= 40));
    eq("fill keeps the blank line and the next paragraph", f.text.endsWith("\n\nNext paragraph.\n"), true);
    eq("fill keeps point after the same non-space characters", fillParagraph("aa bb\ncc dd\n", 6, 40)!.point, 6);
    eq("fill joins short lines", fillParagraph("aa\nbb\ncc\n", 0, 40)!.text, "aa bb cc\n");
    eq("fill on a blank line with no text after it", fillParagraph("a\n\n", 2, 40), null);
    eq("long word is not split", fillParagraph("abcdefghij klmnopqrst uvwxyz", 0, 12)!.text, "abcdefghij\nklmnopqrst\nuvwxyz");

    eq("upcase part of a word", changeCase("hello world", 2, 5, "up"), "heLLO world");
    eq("capitalize starts a word", changeCase("hello world", 6, 11, "capitalize"), "hello World");
    eq("capitalize in the middle of a word lowercases the rest", changeCase("hELLO", 2, 5, "capitalize"), "hEllo");
    eq("downcase", changeCase("ABC DEF", 0, 3, "down"), "abc DEF");
    eq("case-replace: lower", matchCase("foo", "bar"), "bar");
    eq("case-replace: Capitalized", matchCase("Foo", "bar"), "Bar");
    eq("case-replace: ALL CAPS", matchCase("FOO", "bar"), "BAR");
    eq("case-replace: one capital letter counts as capitalized", matchCase("A", "bee"), "Bee");
    eq("case-replace: two words", matchCase("Foo Bar", "ab cd"), "Ab Cd");
    eq("case-replace: mixed case stays as typed", matchCase("fOo", "bar"), "bar");

    eq("search forward finds the first match", findForward("abc abc", 0, "abc"), 0);
    eq("search forward from after a match", findForward("abc abc", 3, "abc"), 4);
    eq("search ignores case when the text is lower case", findForward("xx ABC", 0, "abc"), 3);
    eq("search is exact when the text has a capital", findForward("xx abc ABC", 0, "Abc"), -1);
    eq("search backward finds the last match that ends before the limit", findBackward("abc abc abc", 7, "abc"), 4);
    eq("search backward at the very start finds nothing", findBackward("abc", 0, "abc"), -1);
    eq("search backward with a short limit", findBackward("abcabc", 5, "abc"), 0);

    const grid = "abcdef\ngh\nijklmn\n";
    const r = rectBetween(grid, 2, 14);
    eq("rectangle corners", r, { l1: 0, l2: 2, c1: 2, c2: 4 });
    eq("rectangle between corners given in the other order", rectBetween(grid, 14, 2), r);
    eq("extract pads a short line with spaces", rectExtract(grid, r), ["cd", "  ", "kl"]);
    eq("delete leaves short lines alone", rectDelete(grid, r), "abef\ngh\nijmn\n");
    eq("clear fills with spaces but keeps a short line", rectClear(grid, r), "ab  ef\ngh\nij  mn\n");
    eq("open pushes the text right (short line untouched)", rectOpen(grid, r), "ab  cdef\ngh\nij  klmn\n");
    eq("string-rectangle at the end of a short line", rectString(grid, r, "XY"), "abXYef\nghXY\nijXYmn\n");
    eq("string-rectangle pads a line that ends before the rectangle", rectString("abcdef\na\n", { l1: 0, l2: 1, c1: 2, c2: 4 }, "XY"), "abXYef\na XY\n");
    eq("string-rectangle with a different width", rectString("abcd\nefgh\n", { l1: 0, l2: 1, c1: 1, c2: 2 }, "12345"), "a12345cd\ne12345gh\n");
    const ins = rectInsert("ab\ncd\n", 1, ["XX", "YY"]);
    eq("insert rectangle at a column", ins.text, "aXXb\ncYYd\n");
    eq("insert rectangle leaves point after the last piece", ins.point, 8);
    eq("insert rectangle pads short lines and adds lines at the end", rectInsert("abc", 3, ["1", "2", "3"]).text, "abc1\n   2\n   3");
}

// ---------- window tree ----------
{
    const area = { x: 0, y: 0, w: 64, h: 17 };
    let t = split(leaf(1), 1, 2, "v");
    let r = layout(t, area);
    eq("C-x 2 gives the upper window the larger half", [r.get(1)!.h, r.get(2)!.h], [9, 8]);
    eq("C-x 2 windows stay full width", [r.get(1)!.w, r.get(2)!.w], [64, 64]);
    t = split(leaf(1), 1, 2, "h");
    r = layout(t, area);
    eq("C-x 3: 32 columns, a divider, 31 columns", [r.get(1)!.w, r.get(2)!.x, r.get(2)!.w], [32, 33, 31]);
    t = split(split(leaf(1), 1, 2, "h"), 2, 3, "v");
    eq("order is top to bottom, left to right", order(t), [1, 2, 3]);
    const t2 = split(split(leaf(1), 1, 2, "v"), 1, 3, "h");
    eq("order with a split in the first window", order(t2), [1, 3, 2]);
    ok("a 4 row window cannot be split", !canSplit({ x: 0, y: 0, w: 64, h: 7 }, "v") && canSplit({ x: 0, y: 0, w: 64, h: 8 }, "v"));
    ok("a window narrower than 21 columns cannot be split", !canSplit({ x: 0, y: 0, w: 20, h: 17 }, "h") && canSplit({ x: 0, y: 0, w: 21, h: 17 }, "h"));
    const rm = remove(t, 2)!;
    eq("removing a window gives its space to the sibling", order(rm.tree), [1, 3]);
    eq("heir of a removed window is its sibling", rm.heir, 3);
    eq("remove a missing window", remove(leaf(1), 1), null);
    const parsed = shapeRects(parseShape("h(a.txt,v(b.txt,c.txt))"), { x: 0, y: 0, w: 64, h: 17 });
    eq("goal pictures use the same layout", parsed.map((p) => p.name), ["a.txt", "b.txt", "c.txt"]);
    eq("goal picture sizes", parsed.map((p) => p.r.h), [17, 9, 8]);
}

// ---------- key names and key events ----------
{
    eq("RET", normKey("RET"), "Enter");
    eq("C-SPC", normKey("C-SPC"), "C-Space");
    eq("C-@ is C-SPC", normKey("C-@"), "C-Space");
    eq("capital with C- is lower case", normKey("C-X"), "C-x");
    eq("M-% stays", normKey("M-%"), "M-%");
    eq("C-M-v", normKey("C-M-v"), "C-M-v");
    eq("M-- is Alt and minus", normKey("M--"), "M--");
    eq("unknown name", normKey("Banana"), null);
    eq("<f3>", normKey("<f3>"), "F3");
    eq("parse a sequence", parseKeys("C-x C-f"), ["C-x", "C-f"]);
    eq("parse fails on nonsense", parseKeys("C-x Banana"), null);
    const ev = (key: string, o: Partial<{ code: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean }> = {}) => fromEvent({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...o });
    eq("plain letter", ev("a"), "a");
    eq("shifted letter", ev("A", { shiftKey: true }), "A");
    eq("Ctrl-f", ev("f", { ctrlKey: true }), "C-f");
    eq("Alt-f", ev("f", { altKey: true }), "M-f");
    eq("Alt-f on a Mac types another character: use the physical key", ev("ƒ", { altKey: true, code: "KeyF" }), "M-f");
    eq("Alt-Shift-5 on a Mac gives M-%", ev("‰", { altKey: true, shiftKey: true, code: "Digit5" }), "M-%");
    eq("Alt-Shift-comma gives M-<", ev("<", { altKey: true, shiftKey: true, code: "Comma" }), "M-<");
    eq("Alt-Shift-period gives M->", ev(">", { altKey: true, shiftKey: true, code: "Period" }), "M->");
    eq("Alt-5", ev("5", { altKey: true, code: "Digit5" }), "M-5");
    eq("Ctrl-space", ev(" ", { ctrlKey: true }), "C-Space");
    eq("Ctrl-slash", ev("/", { ctrlKey: true }), "C-/");
    eq("Ctrl-Alt-v", ev("v", { ctrlKey: true, altKey: true }), "C-M-v");
    eq("Ctrl-Shift-letter belongs to the browser", ev("F", { ctrlKey: true, shiftKey: true }), null);
    eq("Command key is ignored", ev("f", { metaKey: true }), null);
    eq("Shift alone is ignored", ev("Shift"), null);
    eq("arrow", ev("ArrowDown"), "Down");
    eq("Backspace", ev("Backspace"), "BSpace");
    eq("Alt-Backspace", ev("Backspace", { altKey: true }), "M-BSpace");
    eq("Enter", ev("Enter"), "Enter");
    eq("F3", ev("F3"), "F3");
    eq("Escape", ev("Escape"), "Escape");
    eq("Delete", ev("Delete"), "DC");
    ok("the browser keeps C-n C-t C-w", BROWSER_KEEPS.test("C-n") && BROWSER_KEEPS.test("C-t") && BROWSER_KEEPS.test("C-w"));
    ok("the browser does not keep C-f", !BROWSER_KEEPS.test("C-f") && !BROWSER_KEEPS.test("C-x") && !BROWSER_KEEPS.test("C-s"));
    eq("labels", ["Enter", "BSpace", "Space", "C-Space", "M-BSpace", "Up", "C-x"].map(emacsLabel), ["RET", "DEL", "SPC", "C-SPC", "M-DEL", "<up>", "C-x"]);
    // the key bindings table
    eq("C-x is a prefix", lookup(["C-x"]), "prefix");
    eq("C-x r is a prefix", lookup(["C-x", "r"]), "prefix");
    eq("C-x r k", lookup(["C-x", "r", "k"]), { cmd: "kill-rectangle" });
    eq("an unbound sequence", lookup(["C-x", "C-g"]), null);
    eq("F1 acts as C-h", (() => { const e = mk("x"); play(e, ["F1 k C-f"]); return (e.bufText("*Help*") ?? "").includes("forward-char"); })(), true);
    for (const b of BINDINGS) {
        ok(`binding ${b.keys} parses`, !!parseKeys(b.keys), "does not parse");
        ok(`binding ${b.keys} runs a command that exists and is documented`, !!CMDS[b.cmd] && !!DOC[b.cmd] || b.cmd === "digit-argument" || b.cmd === "universal-argument" || b.cmd === "negative-argument", b.cmd);
    }
    for (const c of COMMANDS) ok(`command ${c} is implemented`, typeof CMDS[c] === "function", "missing in commands.ts");
    for (const c of Object.keys(CMDS)) ok(`command ${c} is documented`, !!DOC[c], "missing in keymap.ts");
}

// ---------- killing ----------
{
    let e = mk("one two\nthree\n", 4);
    keys(e, "C-k");
    eq("C-k kills to the end of the line", [e.text, e.kr[0]], ["one \nthree\n", "two"]);
    keys(e, "C-k");
    eq("C-k at the end of a line kills the newline", [e.text, e.kr[0]], ["one three\n", "two\n"]);
    e = mk("ab   \nnext\n", 2);
    keys(e, "C-k");
    eq("C-k with only spaces left kills them and the newline", e.text, "abnext\n");
    e = mk("abc\n", 4);
    keys(e, "C-k");
    ok("C-k at the end of the buffer is an error", e.msg === "End of buffer" && e.errored);
    e = mk("abc", 3);
    keys(e, "C-k");
    eq("C-k at the end of a buffer without a final newline", e.msg, "End of buffer");
    e = mk("a\nb\nc\nd\n", 2);
    keys(e, "C-u 2 C-k");
    eq("C-u 2 C-k kills two lines with their newlines", [e.text, e.kr[0]], ["a\nd\n", "b\nc\n"]);
    e = mk("a\nbcd\ne\n", 4);
    keys(e, "C-u 0 C-k");
    eq("C-u 0 C-k kills back to the start of the line", [e.text, e.pt, e.kr[0]], ["a\nd\ne\n", 2, "bc"]);
    e = mk("a\nb\nc\nd\n", 6);
    keys(e, "C-u - 2 C-k");
    eq("C-u -2 C-k kills two lines before, plus text before point", [e.text, e.kr[0]], ["a\nd\n", "b\nc\n"]);
    e = mk("a\nb\nc\nd\ne\n", 4);
    keys(e, "C-u C-k");
    eq("C-u C-k kills four lines", e.text, "a\nb\n");
    e = mk("x\ny\nz\n", 0);
    keys(e, "C-k C-k C-k C-k");
    eq("consecutive kills make one kill ring entry", [e.kr.length, e.kr[0]], [1, "x\ny\n"]);
    e = mk("x\ny\nz\n", 0);
    keys(e, "C-k C-f C-k");
    eq("another command in between starts a new entry", e.kr.length, 2);
    e = mk("This is a line of sample text.", 15);
    keys(e, "M-d M-BSpace M-d M-BSpace");
    eq("manual example: alternate M-d and M-DEL", [e.kr[0], e.kr.length, e.text], ["a line of sample", 1, "This is  text."]);
    e = mk("one two three four", 0);
    keys(e, "M-f M-f M-f C-u 2 M-BSpace");
    eq("C-u 2 M-DEL kills two words back", [e.text, e.kr[0]], ["one  four", "two three"]);
    e = mk("alpha beta gamma", 0);
    keys(e, "M-d");
    eq("M-d kills from point to the end of the word", e.text, " beta gamma");
    e = mk("alpha, beta", 0);
    keys(e, "M-f M-d");
    eq("M-d takes the punctuation before the word", [e.text, e.kr[0]], ["alpha", ", beta"]);
    e = mk("FOO, BAR", 5);
    keys(e, "M-BSpace");
    eq("M-DEL kills FOO, (word and what is between)", [e.text, e.kr[0]], ["BAR", "FOO, "]);
    e = mk("kill me\n", 0);
    keys(e, "C-Space M-f M-w C-k");
    eq("a kill after M-w does not join M-w's text", [e.kr.length, e.kr[0], e.kr[1]], [2, " me", "kill"]);
    e = mk("abc", 1);
    keys(e, "C-d");
    eq("C-d deletes without the kill ring", [e.text, e.kr.length], ["ac", 0]);
    keys(e, "C-u 1 C-d");
    eq("C-d with a prefix argument kills", [e.text, e.kr[0]], ["a", "c"]);
    e = mk("abcdef", 3);
    keys(e, "BSpace");
    eq("DEL deletes the character before point", [e.text, e.pt], ["abdef", 2]);
    keys(e, "C-u 2 BSpace");
    eq("DEL with a prefix argument kills and prepends nothing special", [e.text, e.kr[0]], ["def", "ab"]);
    e = mk("abc", 0);
    keys(e, "BSpace");
    eq("DEL at the start of the buffer", e.msg, "Beginning of buffer");
    e = mk("one.  two", 0);
    keys(e, "M-k");
    eq("M-k kills to the end of the sentence", e.text, "  two");
    e = mk("a   b", 2);
    keys(e, "M-Space");
    eq("M-SPC leaves one space", [e.text, e.pt], ["a b", 2]);
    keys(e, "M-\\");
    eq("M-\\ deletes the spaces", e.text, "ab");
    e = mk("teh", 2);
    keys(e, "C-t");
    eq("C-t swaps the characters around point", [e.text, e.pt], ["the", 3]);
    e = mk("abc\n", 3);
    keys(e, "C-t");
    eq("C-t at the end of a line swaps the last two characters", [e.text, e.pt], ["acb\n", 3]);
    e = mk("abc", 0);
    keys(e, "C-t");
    eq("C-t at the start of the buffer is an error", e.msg, "Beginning of buffer");
    e = mk("foo, bar", 3);
    keys(e, "M-t");
    eq("M-t keeps the punctuation in place", [e.text, e.pt], ["bar, foo", 8]);
    e = mk("one two three", 5);
    keys(e, "M-t");
    eq("M-t inside a word swaps with the next word", e.text, "one three two");
    e = mk("hello world foo", 0);
    keys(e, "M-u");
    eq("M-u upcases the word and moves past it", [e.text, e.pt], ["HELLO world foo", 5]);
    keys(e, "M-c");
    eq("M-c capitalizes", e.text, "HELLO World foo");
    keys(e, "M-l");
    keys(e, "M-u M-l");
    eq("M-l downcases", e.text, "HELLO World foo");
    e = mk("hello world", 11);
    keys(e, "M-- M-u");
    eq("M-- M-u upcases the word before point and does not move", [e.text, e.pt], ["hello WORLD", 11]);
    e = mk("hello", 2);
    keys(e, "M-c");
    eq("M-c in the middle of a word only touches the rest", e.text, "hello");
    e = mk("a\nb\n", 1);
    keys(e, "C-o");
    eq("C-o opens a line and keeps point", [e.text, e.pt], ["a\n\nb\n", 1]);
    e = mk("ab", 1);
    keys(e, "Enter");
    eq("RET inserts a newline", [e.text, e.pt], ["a\nb", 2]);
}

// ---------- the kill ring and yanking ----------
{
    let e = mk("", 0);
    e.kr = ["c", "b", "a"];
    keys(e, "C-y");
    eq("C-y yanks the newest kill", e.text, "c");
    keys(e, "M-y");
    eq("M-y replaces it with the next one", e.text, "b");
    keys(e, "M-y");
    eq("M-y again", e.text, "a");
    keys(e, "M-y");
    eq("M-y wraps around to the newest kill", e.text, "c");
    keys(e, "C-a");
    keys(e, "M-y");
    eq("M-y after another command is an error", e.msg, "Previous command was not a yank");
    e = mk("", 0);
    e.kr = ["c", "b", "a"];
    keys(e, "C-u 2 C-y");
    eq("C-u 2 C-y yanks the second newest kill", e.text, "b");
    keys(e, "C-y");
    eq("C-y after that yanks the same kill again", e.text, "bb");
    e = mk("ab", 1);
    e.kr = ["XY"];
    keys(e, "C-y");
    eq("C-y puts point after the text and the mark before", [e.text, e.pt, e.cb.mark, e.cb.markActive], ["aXYb", 3, 1, false]);
    e = mk("ab", 1);
    e.kr = ["XY"];
    keys(e, "C-u C-y");
    eq("C-u C-y puts point before the text and the mark after", [e.pt, e.cb.mark], [1, 3]);
    e = mk("x", 0);
    keys(e, "C-y");
    eq("C-y with an empty kill ring", e.msg, "Kill ring is empty");
    e = mk("one two", 0);
    keys(e, "C-Space M-f C-w");
    eq("C-w kills the region", [e.text, e.kr[0], e.cb.markActive], [" two", "one", false]);
    keys(e, "C-y");
    eq("and C-y brings it back", e.text, "one two");
    e = mk("one", 0);
    keys(e, "C-w");
    eq("C-w without a mark", e.msg, "The mark is not set now, so there is no region");
    e = mk("one two", 0);
    keys(e, "C-Space M-f C-g C-w");
    eq("C-w after C-g (mark inactive)", e.msg, "The mark is not active now");
    e = mk("one two", 0);
    keys(e, "C-Space M-f M-w");
    eq("M-w copies, keeps the text, deactivates the mark", [e.text, e.kr[0], e.cb.markActive], ["one two", "one", false]);
}

// ---------- undo ----------
{
    let e = mk("keep\n", 0);
    typed(e, "oops");
    eq("typed text", e.text, "oopskeep\n");
    keys(e, "C-/");
    eq("one undo takes back the typed word", [e.text, e.pt, e.cb.mod], ["keep\n", 0, false]);
    keys(e, "C-/");
    eq("nothing more to undo", e.msg, "No further undo information");
    e = mk("", 0);
    typed(e, "a");
    keys(e, "C-a");
    typed(e, "b");
    keys(e, "C-a");
    typed(e, "c");
    eq("three separate changes", e.text, "cba");
    keys(e, "C-/ C-/");
    eq("two undos in a row go back two steps", e.text, "a");
    keys(e, "C-g C-/");
    eq("another command, then undo, undoes the undo (redo)", e.text, "ba");
    keys(e, "C-/");
    eq("and a second undo continues redoing", e.text, "cba");
    e = mk("", 0);
    typed(e, "x".repeat(25));
    keys(e, "C-/");
    eq("typing is grouped in at most 20 letters", e.text.length, 20);
    e = mk("abc", 3);
    keys(e, "BSpace");
    keys(e, "C-x u");
    eq("C-x u is undo too", e.text, "abc");
    e = mk("abc\n", 0);
    typed(e, "Z");
    keys(e, "C-x C-s");
    eq("saved after typing: not modified", [e.cb.mod, e.fs["t.txt"]], [false, "Zabc\n"]);
    keys(e, "C-/");
    eq("undo after saving makes the buffer modified again", [e.text, e.cb.mod], ["abc\n", true]);
    keys(e, "C-g C-/");
    eq("redo gets back to the saved text: not modified", [e.text, e.cb.mod], ["Zabc\n", false]);
    e = mk("one two three", 0);
    keys(e, "M-d M-d");
    keys(e, "C-/");
    eq("undo of a kill restores text and point", [e.text, e.pt], [" two three", 0]);
}

// ---------- incremental search ----------
{
    let e = mk("abc abc", 0);
    keys(e, "C-s");
    typed(e, "abc");
    eq("search finds the first match and stops after it", [e.pt, e.isearchState!.failing, e.echo().text], [3, false, "I-search: abc"]);
    keys(e, "C-s");
    eq("C-s again finds the next one", e.pt, 7);
    keys(e, "C-s");
    eq("no more matches: Failing I-search", [e.pt, e.echo().text], [7, "Failing I-search: abc"]);
    keys(e, "C-s");
    eq("C-s once more wraps around", [e.pt, e.echo().text], [3, "Wrapped I-search: abc"]);
    keys(e, "Enter");
    eq("RET stops the search, saves the mark where it began, and remembers the text", [e.isearch, e.pt, e.cb.mark, e.lastSearch, e.msg], [null, 3, 0, "abc", "Mark saved where search started"]);
    keys(e, "C-s C-s");
    eq("C-s C-s repeats the last search string", [e.isearch !== null, e.pt], [true, 7]);
    keys(e, "C-g");
    eq("C-g in a successful search goes back to the start", [e.isearch, e.pt, e.msg], [null, 3, "Quit"]);
    e = mk("foobar foo", 0);
    keys(e, "C-s");
    typed(e, "foot");
    eq("a failing search keeps the cursor at the last match", [e.pt, e.echo().text], [3, "Failing I-search: foot"]);
    keys(e, "C-g");
    eq("first C-g removes the part that failed", [e.isearch !== null, e.isearchState!.text, e.pt], [true, "foo", 3]);
    keys(e, "C-g");
    eq("second C-g cancels the search", [e.isearch, e.pt], [null, 0]);
    e = mk("one two one", 0);
    keys(e, "C-s");
    typed(e, "on");
    keys(e, "BSpace");
    eq("DEL removes the last typed letter and goes back", [e.isearchState!.text, e.pt], ["o", 1]);
    e = mk("Foo foo FOO", 0);
    keys(e, "C-s");
    typed(e, "foo");
    keys(e, "C-s C-s");
    eq("lower case search finds all cases", e.pt, 11);
    keys(e, "Enter");
    e = mk("foo Foo foo", 0);
    keys(e, "C-s");
    typed(e, "Foo");
    eq("a capital letter makes the search exact", e.pt, 7);
    e = mk("a1 a2 a3", 8);
    keys(e, "C-r");
    typed(e, "a");
    eq("C-r finds the previous match and stays at its start", [e.pt, e.echo().text], [6, "I-search backward: a"]);
    keys(e, "C-r");
    eq("C-r again", e.pt, 3);
    keys(e, "C-s");
    eq("C-s switches direction and stays on the same match", [e.isearch!.fwd, e.pt], [true, 4]);
    keys(e, "Enter");
    e = mk("xax", 1);
    keys(e, "C-r");
    typed(e, "q");
    keys(e, "C-r");
    eq("failing backward search tries again from the end and says Wrapped", [e.isearchState!.failing, e.echo().text], [true, "Failing Wrapped I-search backward: q"]);
    e = mk("hello world", 0);
    keys(e, "C-s");
    typed(e, "wor");
    keys(e, "C-a");
    eq("another key ends the search and then runs", [e.isearch, e.pt], [null, 0]);
    e = mk("a b", 0);
    keys(e, "C-s");
    typed(e, "a b");
    eq("a space is part of the search", e.pt, 3);
    keys(e, "Enter");
    e = mk("x\nfoo\n", 0);
    play(e, ["M-<"]);
    keys(e, "C-s");
    typed(e, "foo");
    keys(e, "C-g");
    eq("C-g puts point back", e.pt, 0);
}

// ---------- query replace ----------
{
    const qr = (text: string, from: string, to: string, answers: string, at = 0) => {
        const e = mk(text, at);
        keys(e, "M-%");
        typed(e, from);
        keys(e, "Enter");
        typed(e, to);
        keys(e, "Enter");
        if (answers) keys(e, answers);
        return e;
    };
    let e = qr("a1 a2 a3", "a", "z", "y n y");
    eq("y n y", [e.text, e.msg, e.qr], ["z1 a2 z3", "Replaced 2 occurrences", null]);
    e = qr("a1 a2 a3", "a", "z", "!");
    eq("! replaces all", [e.text, e.msg], ["z1 z2 z3", "Replaced 3 occurrences"]);
    e = qr("a1 a2 a3", "a", "z", "y !");
    eq("y then !", e.text, "z1 z2 z3");
    e = qr("a1 a2 a3", "a", "z", "n !");
    eq("n then !", e.text, "a1 z2 z3");
    e = qr("a1 a2 a3", "a", "z", "y q");
    eq("q stops", [e.text, e.msg], ["z1 a2 a3", "Replaced 1 occurrence"]);
    e = qr("a1 a2 a3", "a", "z", "n Enter");
    eq("RET stops", [e.text, e.msg], ["a1 a2 a3", "Replaced 0 occurrences"]);
    e = qr("a1 a2 a3", "a", "z", "n .");
    eq(". replaces this one and stops", e.text, "a1 z2 a3");
    e = qr("a1 a2 a3", "a", "z", "Space BSpace Space");
    eq("SPC replaces and DEL skips", e.text, "z1 a2 z3");
    e = qr("a1 a2 a3", "a", "z", ", Space n");
    eq(", replaces and waits, then SPC goes on and n skips", [e.text, !!e.qr], ["z1 a2 a3", true]);
    e = qr("a1 a2 a3", "a", "z", "y C-g");
    eq("C-g quits", [e.text, e.qr, e.msg], ["z1 a2 a3", null, "Quit"]);
    e = qr("a1 a2 a3", "a", "z", "?");
    ok("? shows help and keeps asking", !!e.qr && e.msg.includes("Space"));
    e = qr("a1 a2 a3", "a", "z", "n C-e");
    eq("another key exits and then runs", [e.qr, e.pt], [null, 8]);
    e = qr("foo Foo FOO", "foo", "bar", "!");
    eq("case is kept", e.text, "bar Bar BAR");
    e = qr("foo Foo FOO", "Foo", "bar", "!");
    eq("a capital in the search text makes it exact and no case change", e.text, "foo bar FOO");
    e = qr("cat cat", "cat", "dog", "y", 3);
    eq("starts at point and stops at the end of the buffer", [e.text, e.msg], ["cat dog", "Replaced 1 occurrence"]);
    e = qr("ab ab ab", "ab", "abab", "!");
    eq("replacements are not searched again", e.text, "abab abab abab");
    e = mk("x1 x2 x3 x4", 0);
    keys(e, "M-f");
    keys(e, "C-Space");
    keys(e, "M-f M-f");
    keys(e, "M-%");
    typed(e, "x");
    keys(e, "Enter");
    typed(e, "y");
    keys(e, "Enter !");
    eq("with a region only the region is changed", e.text, "x1 y2 y3 x4");
    e = mk("a a a", 0);
    keys(e, "M-x");
    typed(e, "replace-str");
    keys(e, "Tab Enter");
    typed(e, "a");
    keys(e, "Enter");
    typed(e, "b");
    keys(e, "Enter");
    eq("M-x replace-string replaces without asking", [e.text, e.msg], ["b b b", "Replaced 3 occurrences"]);
    e = mk("abc", 0);
    keys(e, "M-%");
    keys(e, "Enter");
    eq("empty search string is an error", e.msg, "Empty search string");
    e = mk("a1 a2", 0);
    keys(e, "M-%");
    typed(e, "a");
    keys(e, "Enter");
    typed(e, "b");
    keys(e, "Enter y");
    keys(e, "C-/");
    eq("one undo takes back one replacement", e.text, "a1 a2");
}

// ---------- mark and region ----------
{
    let e = mk("one two three", 4);
    keys(e, "C-Space");
    eq("C-SPC sets and activates the mark", [e.cb.mark, e.cb.markActive, e.msg], [4, true, "Mark set"]);
    keys(e, "M-f");
    eq("the region follows point", e.region, [4, 7]);
    keys(e, "C-x C-x");
    eq("C-x C-x swaps point and the mark and keeps the region", [e.pt, e.cb.mark, e.cb.markActive], [4, 7, true]);
    keys(e, "C-g");
    eq("C-g deactivates the region", [e.cb.markActive, e.msg], [false, "Quit"]);
    keys(e, "C-x C-x");
    eq("C-x C-x reactivates the old mark", [e.pt, e.cb.mark, e.cb.markActive], [7, 4, true]);
    keys(e, "C-u C-x C-x");
    eq("with a prefix it leaves the mark inactive", [e.pt, e.cb.markActive], [4, false]);
    e = mk("one two", 4);
    keys(e, "C-Space C-Space");
    eq("C-SPC C-SPC sets the mark and deactivates it", [e.cb.mark, e.cb.markActive, e.msg], [4, false, "Mark deactivated"]);
    keys(e, "C-Space");
    eq("a third C-SPC activates it again", [e.cb.markActive, e.msg], [true, "Mark activated"]);
    e = mk("abc", 0);
    keys(e, "C-x C-x");
    eq("C-x C-x without a mark", e.msg, "No mark set in this buffer");
    e = mk("abc\ndef\n", 2);
    keys(e, "C-x h");
    eq("C-x h: point at the start, mark at the end, active", [e.pt, e.cb.mark, e.cb.markActive], [0, 8, true]);
    e = mk("abc def", 0);
    keys(e, "M->");
    eq("M-> sets the mark and says so", [e.pt, e.cb.mark, e.msg], [7, 0, "Mark set"]);
    keys(e, "C-u C-Space");
    eq("C-u C-SPC jumps back to the mark", [e.pt, e.cb.markActive], [0, false]);
    e = mk("0123456789", 2);
    keys(e, "C-Space C-Space");
    keys(e, "C-f C-f C-f C-f C-Space C-Space");
    keys(e, "C-f C-f");
    eq("two marks are in the ring", [e.cb.mark, e.cb.markRing], [6, [2]]);
    keys(e, "C-u C-Space");
    eq("C-u C-SPC jumps to the newest mark and takes the older one", [e.pt, e.cb.mark], [6, 2]);
    keys(e, "C-u C-Space");
    eq("again: now to the older mark, and the other goes to the end of the ring", [e.pt, e.cb.mark, e.cb.markRing], [2, 6, [2]]);
    e = mk("one two", 4);
    keys(e, "M-@");
    eq("M-@ marks the next word", [e.cb.mark, e.pt], [7, 4]);
    e = mk("abc", 1);
    keys(e, "C-Space C-f");
    typed(e, "X");
    eq("typing with an active region just inserts (no delete-selection)", e.text, "abXc");
}

// ---------- scrolling and moving ----------
{
    const lines = Array.from({ length: 40 }, (_, i) => `Line ${i + 1}`).join("\n") + "\n";
    let e = mk(lines, 0);
    eq("a window of 17 rows has 16 text rows", e.rowsOf(e.sel), 16);
    keys(e, "C-v");
    eq("C-v scrolls by the window height minus 2", [e.win.top, e.text.slice(e.pt, e.pt + 7)], [14, "Line 15"]);
    keys(e, "C-v");
    eq("C-v again", e.win.top, 28);
    keys(e, "C-v");
    eq("C-v when the end is visible is an error", e.msg, "End of buffer");
    keys(e, "M-v");
    eq("M-v scrolls back", e.win.top, 14);
    keys(e, "M-v M-v");
    eq("M-v at the top", [e.win.top, e.msg], [0, "Beginning of buffer"]);
    e = mk(lines, 0);
    keys(e, "C-u 5 C-v");
    eq("C-v with a number scrolls that many lines", [e.win.top, e.pt >= 0], [5, true]);
    e = mk(lines, 0);
    e.pt = lines.indexOf("Line 20");
    keys(e, "C-l");
    eq("C-l centers the line", e.win.top, 19 - 8);
    keys(e, "C-l");
    eq("C-l again puts it at the top", e.win.top, 19);
    keys(e, "C-l");
    eq("C-l a third time puts it at the bottom", e.win.top, 19 - 15);
    keys(e, "C-l");
    eq("and then back to the center", e.win.top, 19 - 8);
    e = mk(lines, 0);
    for (let i = 0; i < 16; i++) keys(e, "C-n");
    eq("moving past the bottom recenters", [e.win.top], [16 - 8]);
    e = mk("abc\nde\nfghij\n", 3);
    keys(e, "C-n");
    eq("C-n goes to the same column or the end of a shorter line", e.pt, 6);
    keys(e, "C-n");
    eq("C-n remembers the goal column", e.pt, 10);
    keys(e, "C-p C-p");
    eq("C-p goes back to column 3", e.pt, 3);
    keys(e, "C-p");
    eq("C-p on the first line", [e.pt, e.msg], [3, "Beginning of buffer"]);
    e = mk("abc", 1);
    keys(e, "C-n");
    eq("C-n on the last line goes to its end", e.pt, 3);
    keys(e, "C-n");
    eq("and then it is an error", e.msg, "End of buffer");
    e = mk("abc\ndef\n", 1);
    keys(e, "C-a");
    eq("C-a", e.pt, 0);
    keys(e, "C-e");
    eq("C-e", e.pt, 3);
    keys(e, "C-u 2 C-e");
    eq("C-u 2 C-e goes to the end of the next line", e.pt, 7);
    keys(e, "C-u 2 C-a");
    eq("C-u 2 C-a goes to the start of the next line", e.pt, 8);
    e = mk("ab", 0);
    keys(e, "C-b");
    eq("C-b at the start", [e.pt, e.msg], [0, "Beginning of buffer"]);
    keys(e, "C-u 5 C-f");
    eq("C-f moves as far as it can, then reports", [e.pt, e.msg], [2, "End of buffer"]);
    e = mk("0123456789 abc", 0);
    keys(e, "M-g g");
    typed(e, "1");
    eq("goto-line prompt shows what you type", e.echo().text, "Goto line: 1");
    keys(e, "Enter");
    eq("goto line 1", e.pt, 0);
    e = mk("a\nb\nc\n", 0);
    keys(e, "M-g M-g");
    typed(e, "3");
    keys(e, "Enter");
    eq("M-g M-g goes to line 3", e.pt, 4);
    keys(e, "M-g g");
    typed(e, "x");
    keys(e, "Enter");
    eq("a non-number is refused", e.mini !== null && e.msg === "Please enter a number.", true);
    keys(e, "C-g");
    keys(e, "C-u 2 M-g g");
    eq("C-u 2 M-g g goes without asking", e.pt, 2);
    e = mk("0123456789", 0);
    keys(e, "M-3 M->");
    eq("M-3 M-> goes 3/10 from the end (then to a line start)", e.cb.mark, 0);
}

// ---------- prefix arguments ----------
{
    let e = mk("0123456789012345678901234567890123456789", 0);
    keys(e, "C-u 8 C-f");
    eq("C-u 8 C-f", e.pt, 8);
    keys(e, "C-u C-f");
    eq("C-u C-f is four", e.pt, 12);
    keys(e, "C-u C-u C-f");
    eq("C-u C-u C-f is sixteen", e.pt, 28);
    keys(e, "C-u - 3 C-f");
    eq("C-u -3 C-f goes back three", e.pt, 25);
    keys(e, "M-5 C-b");
    eq("M-5 C-b", e.pt, 20);
    keys(e, "M-- C-f");
    eq("M-- alone is -1", e.pt, 19);
    keys(e, "M-- 2 C-f");
    eq("M-- 2 is -2", e.pt, 17);
    keys(e, "M-1 0 C-f");
    eq("M-1 0 is ten", e.pt, 27);
    keys(e, "C-u 1 2 C-b");
    eq("C-u 1 2 is twelve", e.pt, 15);
    e = mk("", 0);
    keys(e, "C-u 6 4 a");
    eq("C-u 6 4 a inserts 64 letters a", e.text, "a".repeat(64));
    e = mk("", 0);
    keys(e, "C-u 6 4 C-u 1");
    eq("C-u 6 4 C-u 1 inserts 64 digits 1", e.text, "1".repeat(64));
    e = mk("", 0);
    keys(e, "M-5 C-u 0");
    eq("M-5 C-u 0 inserts five zeros", e.text, "00000");
    e = mk("", 0);
    keys(e, "C-u 0 a");
    eq("C-u 0 a inserts nothing", e.text, "");
    e = mk("a\nb\nc\nd\ne\nf\n", 0);
    keys(e, "M-5 C-n");
    eq("M-5 C-n", e.pt, 10);
    e = mk("", 0);
    keys(e, "C-u");
    eq("the echo area shows the pending argument", e.echo().text, "C-u-");
    keys(e, "5");
    eq("echo with digits", e.echo().text, "C-u 5-");
    keys(e, "C-g");
    eq("C-g cancels the argument", [e.echo().text, e.argState], ["Quit", null]);
    keys(e, "C-x");
    eq("echo with a half typed sequence", e.echo().text, "C-x-");
    keys(e, "C-g");
    eq("C-g cancels it", [e.pending, e.echo().text], [[], "Quit"]);
    keys(e, "Escape");
    eq("Esc waits for the next key", e.echo().text, "ESC-");
    keys(e, "x");
    eq("Esc x is M-x", e.mini?.prompt, "M-x ");
    keys(e, "C-g");
    e = mk("ab cd", 0);
    keys(e, "Escape f");
    eq("Esc f is M-f", e.pt, 2);
    keys(e, "C-x C-g");
    eq("C-x then C-g quits", e.msg, "Quit");
    keys(e, "C-x C-j");
    eq("an unbound sequence is reported", e.msg, "C-x C-j is undefined");
    keys(e, "C-z");
    eq("C-z does not suspend the page", e.msg, "The dojo cannot be suspended.");
}

// ---------- the minibuffer and M-x ----------
{
    let e = mk("abc", 0);
    keys(e, "M-x");
    typed(e, "kill-l");
    keys(e, "Tab");
    eq("Tab completes a unique name", [e.mini!.input, e.msg], ["kill-line", "[Sole completion]"]);
    keys(e, "C-g");
    eq("C-g leaves the minibuffer", [e.mini, e.msg], [null, "Quit"]);
    keys(e, "M-x");
    typed(e, "kill-re");
    keys(e, "Tab");
    eq("Tab on two names completes the common part and shows the choices", [e.mini!.input, e.completions], ["kill-re", ["kill-rectangle", "kill-region"]]);
    keys(e, "Enter");
    eq("RET on a name that is not complete does not run anything", [e.mini !== null, e.text], [true, "abc"]);
    keys(e, "C-a C-k");
    typed(e, "nonsense");
    keys(e, "Enter");
    eq("M-x refuses unknown names", [e.mini !== null, e.msg], [true, "[No match]"]);
    keys(e, "C-g");
    keys(e, "M-x");
    typed(e, "forward-cha");
    keys(e, "Enter");
    eq("RET completes a unique prefix and runs it", e.pt, 1);
    eq("Emacs tells you the key (when the command has no message)", e.msg, "You can run the command ‘forward-char’ with C-f");
    keys(e, "M-x");
    typed(e, "abd");
    keys(e, "BSpace");
    keys(e, "C-b C-d");
    eq("minibuffer editing keys", e.mini!.input, "a");
    keys(e, "C-g");
    keys(e, "M-x");
    typed(e, "what-line");
    keys(e, "Enter");
    eq("M-x what-line", e.msg, "Line 1");
    e = mk("one two", 0);
    keys(e, "M-x");
    typed(e, "forward-word");
    keys(e, "Enter");
    eq("M-x runs the command", e.pt, 3);
    e = mk("one two three", 0);
    keys(e, "M-3 M-x");
    typed(e, "forward-word");
    keys(e, "Enter");
    eq("M-x passes the prefix argument", e.pt, 13);
    ok("M-x offers every documented command", COMMANDS.length >= 80, `only ${COMMANDS.length}`);
}

// ---------- files and buffers ----------
{
    let e = new Emacs();
    keys(e, "C-x C-f");
    eq("find-file prompt", e.echo().text, "Find file: ~/");
    typed(e, "no");
    keys(e, "Tab");
    eq("Tab completes notes.txt", e.mini!.input, "notes.txt");
    keys(e, "Enter");
    eq("the file is open, mode Text, not modified", [e.cb.name, e.cb.mode, e.cb.mod, e.cb.file], ["notes.txt", "Text", false, "notes.txt"]);
    eq("opening a file shows its text", e.text, e.fs["notes.txt"]);
    keys(e, "C-x C-f");
    typed(e, "brand-new.txt");
    keys(e, "Enter");
    eq("a new file starts empty with a message", [e.cb.name, e.text, e.msg], ["brand-new.txt", "", "(New file)"]);
    typed(e, "hi");
    keys(e, "C-x C-s");
    eq("C-x C-s writes the file", [e.fs["brand-new.txt"], e.msg, e.cb.mod], ["hi", "Wrote ~/brand-new.txt", false]);
    keys(e, "C-x C-s");
    eq("saving again says nothing changed", e.msg, "(No changes need to be saved)");
    keys(e, "C-x C-f");
    typed(e, "notes.txt");
    keys(e, "Enter");
    eq("opening an open file switches to its buffer", [e.bufs.filter((b) => b.file === "notes.txt").length, e.cb.name], [1, "notes.txt"]);
    keys(e, "C-x b");
    eq("switch-to-buffer shows the default", e.echo().text, "Switch to buffer (default brand-new.txt): ");
    keys(e, "Enter");
    eq("RET takes the default", e.cb.name, "brand-new.txt");
    keys(e, "C-x b");
    typed(e, "*scratch*");
    keys(e, "Enter");
    eq("switch by name", [e.cb.name, e.cb.mode], ["*scratch*", "Lisp Interaction"]);
    keys(e, "C-x b");
    typed(e, "fresh");
    keys(e, "Enter");
    eq("a new name makes an empty buffer", [e.cb.name, e.text, e.cb.file, e.msg], ["fresh", "", null, "(New buffer)"]);
    typed(e, "words");
    keys(e, "C-x C-s");
    eq("a buffer without a file asks for a name", e.echo().text, "File to save in: ~/");
    typed(e, "words.txt");
    keys(e, "Enter");
    eq("saving it renames the buffer and sets the mode", [e.cb.name, e.cb.file, e.cb.mode, e.fs["words.txt"]], ["words.txt", "words.txt", "Text", "words"]);
    keys(e, "C-x C-w");
    typed(e, "notes.txt");
    keys(e, "Enter");
    eq("write-file onto an existing file asks first", e.echo().text, "File ‘~/notes.txt’ exists; overwrite? (y or n) ");
    keys(e, "n");
    eq("answering n cancels", [e.fs["notes.txt"] === "words", e.cb.name], [false, "words.txt"]);
    keys(e, "C-x C-w");
    typed(e, "notes.txt");
    keys(e, "Enter y");
    eq("answering y writes", [e.fs["notes.txt"], e.cb.file], ["words", "notes.txt"]);
    eq("the buffer got a unique name when notes.txt was already open", e.cb.name, "notes.txt<2>");
    keys(e, "C-x C-b");
    ok("C-x C-b opens the list in another window", e.shown.includes("*Buffer List*") && e.windowOrder.length === 2);
    ok("the list shows buffers, flags and files", /notes\.txt\s+\d+\s+Text\s+~\/notes\.txt/.test(e.bufText("*Buffer List*")!) && e.bufText("*Buffer List*")!.startsWith("CRM Buffer"));
    eq("the selected window did not change", e.cb.name, "notes.txt<2>");
    keys(e, "C-x o");
    eq("C-x o goes to the list", e.cb.name, "*Buffer List*");
    keys(e, "a");
    eq("typing in a read-only buffer is refused", e.msg, "Buffer is read-only: #<buffer *Buffer List*>");
    keys(e, "C-n C-n q");
    eq("q closes the list window", [e.windowOrder.length, e.cb.name], [1, "notes.txt<2>"]);
    e = mk("abc\n", 0);
    typed(e, "X");
    keys(e, "C-x k");
    eq("kill-buffer prompt", e.echo().text, "Kill buffer (default t.txt): ");
    keys(e, "Enter");
    eq("a modified buffer asks for yes", e.echo().text, "Buffer t.txt modified; kill anyway? (yes or no) ");
    typed(e, "y");
    keys(e, "Enter");
    eq("y is not enough", [e.mini !== null, e.msg], [true, "Please answer yes or no."]);
    typed(e, "es");
    keys(e, "Enter");
    eq("yes kills it and leaves the file alone", [e.bufByName("t.txt"), e.fs["t.txt"], e.cb.name], [undefined, "abc\n", "*scratch*"]);
    e = mk("abc\n", 0);
    keys(e, "C-x k Enter");
    eq("an unmodified buffer is killed without asking", [e.bufByName("t.txt"), e.cb.name], [undefined, "*scratch*"]);
    keys(e, "C-x k Enter");
    ok("killing the last buffer makes a new *scratch*", !!e.bufByName("*scratch*"));
    keys(e, "C-x k");
    typed(e, "nothing");
    keys(e, "Enter");
    eq("killing a buffer that does not exist", e.msg, "No such buffer: nothing");
    e = mk("abc", 0);
    keys(e, "C-x C-q");
    eq("C-x C-q makes the buffer read-only", e.cb.readOnly, true);
    typed(e, "z");
    eq("and typing is refused", [e.text, e.msg], ["abc", "Buffer is read-only: #<buffer t.txt>"]);
    keys(e, "C-x C-q");
    typed(e, "z");
    eq("C-x C-q again makes it writable", e.text, "zabc");
    keys(e, "M-~");
    eq("M-~ clears the modified flag without saving", [e.cb.mod, e.fs["t.txt"]], [false, "abc"]);
    e = mk("x", 0);
    keys(e, "C-x C-c");
    ok("C-x C-c does not close the page", e.msg.startsWith("The dojo stays open"));
    e = mk("x", 0);
    keys(e, "C-x C-f");
    keys(e, "Enter");
    eq("opening nothing (a directory) is not simulated", e.msg, "The dojo has no directory editor (Dired).");
    e = mk("abc", 0);
    keys(e, "M-x");
    typed(e, "rename-buffer");
    keys(e, "Enter");
    typed(e, "renamed");
    keys(e, "Enter");
    eq("rename-buffer", [e.cb.name, e.shown], ["renamed", ["renamed"]]);
}

// ---------- windows ----------
{
    let e = mk("abc", 0);
    keys(e, "C-x 2");
    eq("C-x 2 stacks two windows, the upper one stays selected", [e.shape(), e.selIndex], ["v(t.txt,t.txt)", 0]);
    eq("both windows have the same point", e.windowOrder.map((id) => e.wins.get(id)!.pt), [0, 0]);
    keys(e, "C-x o");
    eq("C-x o selects the lower window", e.selIndex, 1);
    keys(e, "C-x o");
    eq("and goes round again", e.selIndex, 0);
    keys(e, "C-x 3");
    eq("C-x 3 splits the selected window side by side", e.shape(), "v(h(t.txt,t.txt),t.txt)");
    eq("order is top-left, top-right, bottom", e.windowOrder.map((id) => e.rects().get(id)!.x + "," + e.rects().get(id)!.y), ["0,0", "33,0", "0,9"]);
    keys(e, "C-x o");
    eq("C-x o goes left to right", e.selIndex, 1);
    keys(e, "C-x o");
    eq("then to the bottom window", e.selIndex, 2);
    keys(e, "C-u - 1 C-x o");
    eq("a negative argument goes the other way", e.selIndex, 1);
    keys(e, "C-u 2 C-x o");
    eq("C-u 2 C-x o moves two windows on (and wraps)", e.selIndex, 0);
    keys(e, "C-x 0");
    eq("C-x 0 deletes the selected window", [e.shape(), e.windowOrder.length], ["v(t.txt,t.txt)", 2]);
    keys(e, "C-x 1");
    eq("C-x 1 keeps only the selected window", [e.shape(), e.rects().get(e.sel)!.h], ["t.txt", 17]);
    keys(e, "C-x 0");
    eq("the sole window cannot be deleted", e.msg, "Attempt to delete minibuffer or sole ordinary window");
    e = mk("abc", 0);
    keys(e, "C-x 2 C-x 2");
    eq("the upper half (9 rows) splits again", e.shape(), "v(v(t.txt,t.txt),t.txt)");
    eq("heights 5, 4 and 8", e.windowOrder.map((id) => e.rects().get(id)!.h), [5, 4, 8]);
    keys(e, "C-x 2");
    eq("a window with 5 rows is too small to split", e.msg.endsWith("too small for splitting"), true);
    keys(e, "C-x 3 C-x 3 C-x 3");
    ok("narrow windows stop splitting too", e.msg.endsWith("too small for splitting") || e.windowOrder.length >= 5);
    e = mk("abc", 0);
    keys(e, "C-x 3 C-x o C-x 0");
    eq("deleting the right window gives its space to the left one", [e.shape(), e.rects().get(e.sel)!.w], ["t.txt", 64]);
    // editing in one window moves point in the other
    e = mk("abcdef", 3);
    keys(e, "C-x 2 C-x o");
    keys(e, "C-a");
    typed(e, "XY");
    keys(e, "C-x o");
    eq("typing before point in another window moves this window's point", [e.text, e.pt], ["XYabcdef", 5]);
    // a long file in two windows scrolls separately
    const lines = Array.from({ length: 40 }, (_, i) => `L${i + 1}`).join("\n") + "\n";
    e = mk(lines, 0);
    keys(e, "C-x 2 C-x o M->");
    eq("each window scrolls by itself", [e.wins.get(e.windowOrder[0])!.top, e.win.top > 0], [0, true]);
    // other buffer in a split window
    e = mk("abc", 0);
    keys(e, "C-x 3 C-x o C-x C-f");
    typed(e, "todo.txt");
    keys(e, "Enter");
    eq("two files side by side", e.shape(), "h(t.txt,todo.txt)");
    keys(e, "C-x 0");
    eq("closing a window keeps its buffer", [e.shape(), !!e.bufByName("todo.txt")], ["t.txt", true]);
}

// ---------- registers, help, comments, misc ----------
{
    let e = mk("Sam\n\n", 0);
    keys(e, "C-Space M-f C-x r s");
    eq("register prompt", e.echo().text, "Copy to register: ");
    keys(e, "a");
    keys(e, "C-n C-x r i a");
    eq("C-x r i inserts the text, point after, mark before", [e.text, e.pt, e.cb.mark], ["Sam\nSam\n", 7, 4]);
    keys(e, "C-x r i z");
    eq("an empty register is an error", e.msg, "Register does not contain text");
    e = mk("Sam", 0);
    keys(e, "C-Space M-f C-u C-x r s a");
    eq("C-u C-x r s moves the text into the register", [e.text, e.registers.a], ["", { kind: "text", text: "Sam" }]);
    keys(e, "C-u C-x r i a");
    eq("C-u C-x r i puts point before the text", [e.pt, e.cb.mark], [0, 3]);
    e = mk("one\ntwo\nthree\n", 5);
    keys(e, "C-x r Space p");
    keys(e, "M-<");
    keys(e, "C-x r j p");
    eq("point to register and back", e.pt, 5);
    keys(e, "C-x r j q");
    eq("an unknown position register", e.msg, "Register doesn't contain a buffer position or configuration");
    keys(e, "C-x r s");
    keys(e, "C-g");
    eq("C-g cancels a register prompt", [e.readChar, e.msg], [null, "Quit"]);

    e = mk("abc", 0);
    keys(e, "C-h k");
    eq("describe-key prompt", e.echo().text, "Describe the following key, mouse click, or menu item: ");
    keys(e, "C-f");
    ok("C-h k C-f describes forward-char in a *Help* window", /^C-f runs the command forward-char/.test(e.bufText("*Help*")!) && /It is bound to C-f, <right>\./.test(e.bufText("*Help*")!) && e.shown.includes("*Help*"));
    eq("the help window is another window and the selection stays", [e.windowOrder.length, e.cb.name], [2, "t.txt"]);
    keys(e, "C-h k C-x C-f");
    ok("C-h k reads a whole key sequence", e.bufText("*Help*")!.startsWith("C-x C-f runs the command find-file"));
    keys(e, "C-h k a");
    ok("C-h k on a letter", e.bufText("*Help*")!.includes("self-insert-command"));
    keys(e, "C-h c C-k");
    eq("C-h c names the command in the echo area", e.msg, "C-k runs the command kill-line");
    keys(e, "C-h c C-x C-j");
    eq("an unbound key", e.msg, "C-x C-j is undefined");
    keys(e, "C-h f");
    typed(e, "kill-line");
    keys(e, "Enter");
    ok("C-h f describes a command", e.bufText("*Help*")!.includes("kill-line is an interactive command") && e.bufText("*Help*")!.includes("C-k"));
    keys(e, "C-x o q");
    eq("q closes the help window", e.windowOrder.length, 1);
    keys(e, "C-h t");
    eq("C-h t opens the tutorial", [e.cb.name, e.cb.mode, e.text.startsWith("Emacs Dojo tutorial")], ["TUTORIAL", "Text", true]);

    e = new Emacs();
    e.fs["a.py"] = "x = 1\n\ny = 2\n";
    e.visit("a.py");
    keys(e, "M-;");
    eq("M-; on a code line adds a comment after it", [e.text, e.pt], ["x = 1 # \n\ny = 2\n", 8]);
    keys(e, "M-;");
    eq("M-; again moves to the comment", e.pt, 8);
    keys(e, "C-n M-;");
    eq("M-; on a blank line inserts the comment mark", e.text.split("\n")[1], "# ");
    e = new Emacs();
    e.fs["b.py"] = "a = 1\n  b = 2\n\nc = 3\n";
    e.visit("b.py");
    keys(e, "C-Space C-n C-n M-;");
    eq("M-; on a region comments its lines at the smallest indentation", e.text, "# a = 1\n#   b = 2\n\nc = 3\n");
    keys(e, "C-Space C-n C-n M-;");
    eq("M-; on a commented region removes the marks", e.text, "a = 1\n  b = 2\n\nc = 3\n");
    e = mk("text", 0);
    keys(e, "M-;");
    eq("no comment syntax in Text mode", e.msg, "No comment syntax is defined.  Set `comment-start'");

    e = mk("one two three four five six seven eight nine ten eleven twelve\n", 0);
    keys(e, "M-q");
    eq("M-q fills the paragraph at 40 columns", e.text, "one two three four five six seven eight\nnine ten eleven twelve\n");
    e = mk("b\na\nc\n", 0);
    keys(e, "C-x h");
    keys(e, "M-x");
    typed(e, "sort-lines");
    keys(e, "Enter");
    eq("sort-lines", e.text, "a\nb\nc\n");
    e = mk("a  \nb\t\n", 0);
    keys(e, "M-x");
    typed(e, "delete-trailing-whitespace");
    keys(e, "Enter");
    eq("delete-trailing-whitespace", e.text, "a\nb\n");
    e = mk("a", 0);
    keys(e, "Tab");
    eq("TAB goes to the next multiple of four columns", e.text, "    a");
}

// ---------- keyboard macros ----------
{
    let e = mk("a\nb\nc\nd\n", 0);
    keys(e, "F3");
    eq("F3 starts recording and the mode line says Def", [e.defining, e.msg, frameLines(renderFrame(e))[16].includes("Def")], [true, "Defining kbd macro...", true]);
    keys(e, "C-e");
    typed(e, "!");
    keys(e, "C-n C-a F4");
    eq("F4 ends the definition", [e.defining, e.macro, e.msg], [false, ["C-e", "!", "C-n", "C-a"], "Keyboard macro defined"]);
    eq("the keys ran while recording", e.text, "a!\nb\nc\nd\n");
    keys(e, "F4");
    eq("F4 replays the macro", e.text, "a!\nb!\nc\nd\n");
    keys(e, "C-u 2 F4");
    eq("C-u 2 F4 replays it twice", e.text, "a!\nb!\nc!\nd!\n");
    keys(e, "C-u 0 F4");
    eq("C-u 0 F4 runs until an error and stops", [e.errored, e.msg, e.pt], [true, "End of buffer", e.text.length]);
    e = mk("one\ntwo\nthree\n", 0);
    keys(e, "C-x ( M-c C-n C-a C-x )");
    eq("C-x ( ... C-x ) defines the same macro", [e.macro, e.text], [["M-c", "C-n", "C-a"], "One\ntwo\nthree\n"]);
    keys(e, "C-x e");
    eq("C-x e runs it and offers e", [e.text, e.msg], ["One\nTwo\nthree\n", "(Type e to repeat macro)"]);
    keys(e, "e");
    eq("e repeats it", e.text, "One\nTwo\nThree\n");
    keys(e, "C-f");
    keys(e, "e");
    eq("any other key stops the e repeat (e is typed)", e.text.includes("e"), true);
    e = mk("x\n", 0);
    keys(e, "C-x e");
    eq("running with no macro", e.msg, "No kbd macro has been defined");
    e = mk("a\nb\nc\n", 0);
    keys(e, "F3 C-n F3");
    eq("F3 while defining inserts the counter", e.text, "a\n0b\nc\n");
    keys(e, "F4");
    keys(e, "F4");
    eq("a run of the macro inserts the next number", e.text, "a\n0b\nc1\n");
    e = mk("a\nb\nc\nd\n", 0);
    keys(e, "F3 C-a F3");
    typed(e, ". ");
    keys(e, "C-n F4 F4 F4");
    eq("a numbered list with the counter (manual example)", e.text, "0. a\n1. b\n2. c\nd\n");
    e = mk("ab", 0);
    keys(e, "F3 C-f");
    keys(e, "C-g");
    eq("C-g quits the macro definition", [e.defining, e.macro], [false, null]);
    e = mk("x\ny\nz\n", 0);
    keys(e, "C-x ( C-d C-g");
    eq("C-g also quits a definition started with C-x (", [e.defining, e.macro], [false, null]);
    e = mk("a b c d e f\n", 0);
    keys(e, "F3 M-d F4");
    keys(e, "C-u 3 F4");
    eq("a macro run a number of times", e.text, " e f\n");
    e = mk("ab\n", 0);
    keys(e, "F3 C-f C-f C-f F4");
    ok("an error while defining does not stop the definition from ending", !e.defining);
    e = mk("one two three four\n", 0);
    keys(e, "C-x ( M-f C-x ) C-u 3 C-x e");
    eq("C-u 3 C-x e runs three times", e.pt, 18);
    e = mk("one two three four\n", 0);
    keys(e, "C-x ( M-f C-x )");
    eq("keys of the end command are not in the macro", e.macro, ["M-f"]);
    e = mk("ab\nab\n", 0);
    keys(e, "F3 C-s");
    typed(e, "zz");
    keys(e, "Enter F4");
    keys(e, "F4");
    eq("a failing search inside a macro run stops it with an error", e.errored, true);
}

// ---------- rectangles ----------
{
    const t = "abcdef\ngh\nijklmn\n";
    let e = mk(t, 2);
    keys(e, "C-Space C-n C-n C-f C-f");
    keys(e, "C-x r k");
    eq("C-x r k removes the rectangle", e.text, "abef\ngh\nijmn\n");
    eq("point goes to the upper left corner", e.pt, 2);
    eq("the rectangle is saved separately, padded", e.rectKill, ["cd", "  ", "kl"]);
    eq("not in the kill ring", e.kr.length, 0);
    keys(e, "M-> C-x r y");
    eq("C-x r y at the end of the buffer adds lines", e.text, "abef\ngh\nijmn\ncd\n  \nkl");
    e = mk("abef\ngh\nijmn\n", 0);
    e.rectKill = ["cd", "  ", "kl"];
    keys(e, "C-x r y");
    eq("yank at the start", e.text, "cdabef\n  gh\nklijmn\n");
    e = mk("abc\ndef\nghi\n", 1);
    keys(e, "C-Space C-n C-n C-f");
    keys(e, "C-x r d");
    eq("C-x r d deletes without saving", [e.text, e.rectKill], ["ac\ndf\ngi\n", null]);
    e = mk("abc\ndef\nghi\n", 1);
    keys(e, "C-Space C-n C-n C-f");
    keys(e, "C-x r c");
    eq("C-x r c clears with spaces", e.text, "a c\nd f\ng i\n");
    e = mk("abc\ndef\nghi\n", 1);
    keys(e, "C-Space C-n C-n C-f");
    keys(e, "C-x r o");
    eq("C-x r o opens space", e.text, "a bc\nd ef\ng hi\n");
    e = mk("abc\ndef\nghi\n", 1);
    keys(e, "C-Space C-n C-n C-f");
    keys(e, "C-x r M-w");
    eq("C-x r M-w copies the rectangle", [e.text, e.rectKill], ["abc\ndef\nghi\n", ["b", "e", "h"]]);
    e = mk("abc\ndef\nghi\n", 1);
    keys(e, "C-Space C-n C-n C-f");
    keys(e, "C-x r t");
    eq("C-x r t prompt", e.echo().text, "String rectangle: ");
    typed(e, "XYZ");
    keys(e, "Enter");
    eq("C-x r t replaces the rectangle on every line", e.text, "aXYZc\ndXYZf\ngXYZi\n");
    e = mk("one\ntwo\nthree\n", 0);
    keys(e, "C-Space C-n C-n C-x r t");
    typed(e, "> ");
    keys(e, "Enter");
    eq("zero width rectangle: the string is added to every line", e.text, "> one\n> two\n> three\n");
    e = mk("abc", 0);
    keys(e, "C-x r k");
    eq("a rectangle command needs a mark", e.msg, "The mark is not set now, so there is no region");
    keys(e, "C-x r y");
    eq("yank with nothing killed", e.msg, "No rectangle has been killed");
    e = mk("aaa\nbbb\n", 0);
    e.rectKill = ["1", "2", "3"];
    keys(e, "C-x r y");
    eq("yank-rectangle adds lines past the end", e.text, "1aaa\n2bbb\n3");
    e = mk("abc\ndef\n", 1);
    keys(e, "C-Space C-n C-x r k");
    keys(e, "C-/");
    eq("rectangle commands are one undo step", e.text, "abc\ndef\n");
}

// ---------- the screen ----------
{
    let e = new Emacs();
    e.fs["notes.txt"] = "alpha\nbeta\n";
    e.visit("notes.txt");
    let L = frameLines(renderFrame(e));
    eq("the frame is 64 x 18", [L.length, L.every((l) => l.length === COLS), ROWS], [18, true, 18]);
    eq("first rows show the text", [L[0].trimEnd(), L[1].trimEnd()], ["alpha", "beta"]);
    eq("the mode line (unmodified, All, line 1, Text)", L[16].startsWith("----  notes.txt  All L1  (Text) ---"), true);
    eq("the mode line shows ** after a change", (typed(e, "X"), frameLines(renderFrame(e))[16].startsWith("-**-  notes.txt  All L1  (Text) -")), true);
    keys(e, "C-n");
    eq("the mode line shows the line number", frameLines(renderFrame(e))[16].includes("L2"), true);
    eq("the echo area is the last row", frameLines(renderFrame(e))[17].trim(), "");
    keys(e, "C-x C-s");
    L = frameLines(renderFrame(e));
    eq("the echo area shows messages", L[17].trimEnd(), "Wrote ~/notes.txt");
    eq("and the mode line is clean again", L[16].startsWith("----  notes.txt"), true);
    keys(e, "C-x");
    eq("the echo area shows a half typed key sequence", frameLines(renderFrame(e))[17].trimEnd(), "C-x-");
    keys(e, "C-g");
    keys(e, "M-x");
    typed(e, "goto");
    L = frameLines(renderFrame(e));
    eq("the minibuffer takes the last row", L[17].trimEnd(), "M-x goto");
    const f = renderFrame(e);
    eq("the cursor is in the minibuffer", f.cursor, { x: 8, y: 17 });
    keys(e, "C-g");
    e = mk("alpha beta", 6);
    keys(e, "C-Space M-f");
    const fr = renderFrame(e);
    eq("the region is highlighted", fr.cells[0].map((c, i) => (c.k === "r" ? i : -1)).filter((i) => i >= 0), [6, 7, 8, 9]);
    eq("the cursor is at point", fr.cursor, { x: 10, y: 0 });
    e = mk("a very long line that is longer than the window should be cut off with a dollar sign at the end 0123456789", 0);
    L = frameLines(renderFrame(e));
    eq("long lines are cut with a $", [L[0].length, L[0][COLS - 1]], [COLS, "$"]);
    e = mk("alpha\n", 0);
    keys(e, "C-x 3");
    L = frameLines(renderFrame(e));
    eq("side by side windows have a divider column", [L[0][32], L[15][32], L[16][32]], ["|", "|", "|"]);
    eq("each window has its own mode line", [L[16].slice(0, 32).includes("t.txt"), L[16].slice(33).includes("t.txt")], [true, true]);
    const cells = renderFrame(e).cells;
    eq("the selected window's mode line is highlighted", [cells[16][0].k, cells[16][40].k], ["ml", "mi"]);
    keys(e, "C-x o");
    eq("moving to the other window swaps it", [renderFrame(e).cells[16][0].k, renderFrame(e).cells[16][40].k], ["mi", "ml"]);
    e = mk("alpha\n", 0);
    keys(e, "C-x 2");
    L = frameLines(renderFrame(e));
    eq("stacked windows: mode lines on rows 8 and 16", [L[8].includes("L1"), L[16].includes("L1")], [true, true]);
    e = mk("abc abc", 0);
    keys(e, "C-s");
    typed(e, "bc");
    eq("search match is highlighted", renderFrame(e).cells[0].map((c) => c.k).slice(0, 4), ["t", "m", "m", "t"]);
    e = mk("a", 0);
    keys(e, "F3");
    eq("Def shows in the mode line while recording", frameLines(renderFrame(e))[16].includes("(Text Def)"), true);
    e = mk("a", 0);
    keys(e, "C-x C-q");
    eq("read-only shows %%", frameLines(renderFrame(e))[16].startsWith("-%%-"), true);
    function positions(x: Emacs) {
        return /\b(All|Top|Bot|\d+%) L\d+/.exec(frameLines(renderFrame(x))[16])![1];
    }
    e = mk("Line\n".repeat(40), 0);
    eq("at the start of a long file: Top", positions(e), "Top");
    keys(e, "C-v");
    eq("after scrolling once: a percentage", /^\d+%$/.test(positions(e)), true);
    keys(e, "C-v C-v");
    eq("at the end: Bot", positions(e), "Bot");
}

// ---------- cheat sheet ----------
{
    const groups = cheatGroups();
    const all = groups.flatMap((g) => g.rows.map((r) => r.keys));
    for (const need of ["C-f  or  <right>", "C-x C-f", "C-x C-s", "M-%", "C-x r k", "C-x 2", "C-h k", "C-u", "M-x", "<f3>", "C-SPC", "C-x C-x", "M-y", "C-/  or  C-_  or  C-x u"]) ok(`cheat sheet lists ${need}`, all.includes(need), `missing; have ${all.slice(0, 5)}`);
    ok("every group has rows", groups.every((g) => g.rows.length > 0));
    ok("the glossary explains the Emacs words", ["point", "mark", "region", "kill", "yank", "buffer", "window", "frame", "minibuffer", "mode line"].every((w) => GLOSSARY.some((g) => g.keys === w)));
    ok("simplifications are listed", SIMPLIFIED.length >= 8);
}

// ---------- missions ----------
const WRONG: Record<string, string[][]> = {
    "first-steps": [["C-n"], ["C-n C-f C-f C-f C-f C-f"], ["C-n C-n C-f C-f C-f C-f C-f C-f"], ["C-f C-f C-f C-f C-f C-f"]],
    "line-ends": [["C-e"], ["C-n C-a"], ["C-n"]],
    "word-jumps": [["M-f M-f M-f M-f M-f"], ["M-f M-f M-f M-f M-f M-f M-f"], ["C-f C-f C-f C-f C-f C-f"]],
    sentences: [["M-e"], ["M-e M-e M-e"], ["M-f M-f"]],
    "go-to-line": [["M-g g", "type:7", "Enter"], ["M->"], ["M-g g", "type:17"]],
    "delete-chars": [["C-f C-f C-f", "BSpace"], ["C-d"], ["C-f C-f C-f C-f C-f", "C-d"]],
    "kill-line": [["C-n", "C-k"], ["C-k C-k"], ["C-n", "C-k C-k C-k"]],
    "kill-words": [["M-f", "M-d M-d"], ["M-d M-d M-d"], ["M-f", "M-d M-d M-d M-d"]],
    transpose: [["C-f C-f C-f", "C-t"], ["C-t"], ["C-f C-f"]],
    "move-line": [["C-k C-k", "C-y"], ["C-k C-k", "C-n", "C-n", "C-y"], ["C-k", "C-n", "C-y"]],
    "kill-append": [["C-k C-k C-k C-k", "C-n", "C-y"], ["C-k C-k C-k C-k C-k C-k", "C-y"]],
    "yank-pop": [["C-y"], ["C-y M-y"], ["C-y M-y M-y M-y"]],
    undo: [["C-g"], ["BSpace"]],
    redo: [["C-/"], ["C-g"], ["C-g C-g"]],
    "isearch-repeat": [["C-s", "type:at", "Enter"], ["C-s", "type:at", "C-s", "Enter"], ["C-s", "type:at", "C-s C-s"], ["C-s", "type:at", "C-s C-s C-s", "Enter"]],
    "isearch-back": [["C-r", "type:the", "Enter"], ["C-r", "type:the", "C-r C-r", "Enter"], ["C-s", "type:the", "Enter"]],
    "isearch-quit": [["C-s", "type:bananas", "Enter"], ["C-g"], ["C-s", "type:bananas"]],
    "query-replace": [["M-%", "type:cat", "Enter", "type:cow", "Enter", "y y y"], ["M-%", "type:cat", "Enter", "type:cow", "Enter", "!"], ["M-%", "type:cat", "Enter", "type:cow", "Enter", "y n n"], ["M-%", "type:cat", "Enter", "type:cow", "Enter", "n y n"]],
    "replace-all": [["M-%", "type:foo", "Enter", "type:qux", "Enter", "y y n"], ["M-%", "type:foo", "Enter", "type:qux", "Enter", "q"], ["M-%", "type:foo", "Enter", "type:qux", "Enter", "."]],
    "region-kill": [["M-f", "C-Space", "M-f"], ["M-f M-f", "C-Space", "M-f", "C-w"], ["C-Space", "M-f", "C-w"]],
    "region-copy": [["C-Space", "M-f", "M-w"], ["C-Space", "M-f", "C-w", "Space", "C-y"]],
    "swap-ends": [["M-f C-f", "C-Space", "M-f"], ["M-f C-f", "C-Space", "M-f", "C-x C-x C-x C-x"]],
    "mark-ring": [["M->"], ["M-> M-<"], ["M->", "C-x C-x"]],
    "find-file": [["C-x C-f", "type:to", "Tab"], ["C-x C-f", "type:notes.txt", "Enter"], ["C-x C-f", "type:shopping.txt", "Enter"]],
    save: [["C-g"], ["C-x C-w", "type:other.txt", "Enter"], ["M-~"]],
    "switch-buffer": [["C-x b"], ["C-x C-b"], ["C-x b", "type:todo.txt", "Enter"]],
    "list-buffers": [["C-x C-b"], ["C-x 1"], ["C-x C-b", "C-x o"]],
    "kill-modified": [["C-x k", "Enter"], ["C-x k", "Enter", "type:no", "Enter"], ["C-x C-s"]],
    "write-file": [["C-x C-w", "type:backup.txt"], ["C-x C-s"], ["C-x C-w", "type:other.txt", "Enter"]],
    "side-by-side": [["C-x 3"], ["C-x 2", "C-x o", "C-x C-f", "type:todo.txt", "Enter"], ["C-x 3", "C-x C-f", "type:todo.txt", "Enter"]],
    "other-window": [["X"], ["C-x o", "C-x o", "X"], ["C-x 1", "X"]],
    "delete-window": [["C-x 1"], ["C-x o"], ["C-x 3"]],
    "window-order": [["C-x o"], ["C-x o C-x o C-x o"]],
    "count-forward": [["C-u 7 C-f"], ["C-u C-f"], ["C-u 8 C-b"]],
    "insert-repeat": [["C-n", "="], ["C-n", "M-4", "="], ["M-5", "="]],
    "kill-n-lines": [["C-n", "C-u 2 C-k"], ["C-n", "C-k C-k C-k"], ["C-u 3 C-k"]],
    "macro-bang": [["F3 C-e", "type:!", "C-n C-a F4"], ["F3 C-e", "type:!", "C-n C-a F4", "F4"], ["C-e", "type:!"]],
    "macro-counter": [["F3 C-a F3", "type:. ", "C-n F4"], ["F3 C-a F3", "type:. ", "C-n F4 F4 F4"], ["F3 C-a", "type:. ", "C-n F4 F4 F4 F4"]],
    "macro-cx-e": [["C-x (", "M-c C-n C-a", "C-x )"], ["C-x (", "M-c C-n C-a", "C-x )", "C-x e"], ["C-x (", "M-c C-n C-a", "C-x )", "C-x e", "e"]],
    "kill-rectangle": [["C-f C-f C-f", "C-Space", "C-n C-n C-f C-f C-f", "C-w"], ["C-f C-f C-f", "C-Space", "C-n C-n C-f C-f", "C-x r k"]],
    "string-rectangle": [["C-Space", "C-n C-n C-n", "C-x r t", "type:- ", "C-g"], ["C-Space", "C-n C-n", "C-x r t", "type:- ", "Enter"]],
    registers: [["C-Space M-f", "C-x r s", "type:a"], ["C-Space M-f", "C-x r s", "type:a", "C-n", "C-x r i", "type:a"], ["C-Space M-f", "C-x r s", "type:a", "C-n", "C-x r i", "type:b"]],
    "m-x": [["M-x", "type:delete-t", "Tab"], ["M-x", "type:delete-", "Tab", "Enter"], ["M-x", "type:kill-line", "Enter"]],
    "describe-key": [["C-h k", "M-w"], ["C-h c", "M-q"], ["C-h k"]],
    tutorial: [["C-h t"], ["C-h t", "C-x k"], ["C-x k", "Enter"]],
};
const countKeys = (steps: string[]) => steps.reduce((n, s) => n + (s.startsWith("type:") ? s.length - 5 : s.trim().split(/\s+/).length), 0);
let wrongRejected = 0;
{
    const ids = new Set<string>();
    for (const m of missions) {
        ok(`unique id ${m.id}`, !ids.has(m.id));
        ids.add(m.id);
        // the starting state does not meet the goal
        const start = build(m);
        ok(`${m.id}: not solved at the start`, !m.check(start), "check passes before anything was done");
        // the solution solves it
        const e = build(m);
        play(e, m.steps);
        ok(`${m.id}: solution solves it`, m.check(e), `text=${JSON.stringify(e.text)} pt=${e.pt} msg=${e.msg} shape=${e.shape()}`);
        // and does not leave the editor in an error
        ok(`${m.id}: solution has no error`, !e.errored, e.msg);
        if (m.par !== undefined) ok(`${m.id}: the solution fits the par of ${m.par} keys (it takes ${countKeys(m.steps)})`, countKeys(m.steps) <= m.par, "par is too small");
        if (m.par !== undefined) ok(`${m.id}: par is not much looser than the solution`, m.par - countKeys(m.steps) <= 12, `par ${m.par}, solution ${countKeys(m.steps)}`);
        // the goal is not met half way through the solution (a key-by-key replay)
        const f = build(m);
        let early = -1;
        const all = m.steps.flatMap((s) => (s.startsWith("type:") ? [...s.slice(5)].map((c) => `type:${c}`) : s.trim().split(/\s+/)));
        all.forEach((k, i) => {
            play(f, [k]);
            if (i < all.length - 1 && early < 0 && m.check(f)) early = i;
        });
        ok(`${m.id}: goal not met before the last key`, early < 0, `met after key ${early + 1} of ${all.length}`);
        // quiz
        ok(`${m.id}: quiz has 3 distinct options`, m.quiz.options.length === 3 && new Set(m.quiz.options).size === 3);
        ok(`${m.id}: quiz answer in range`, Number.isInteger(m.quiz.answer) && m.quiz.answer >= 0 && m.quiz.answer < 3);
        ok(`${m.id}: story, goal, hint and learned are filled in`, [m.story, m.goal, m.hint, m.learned, m.title].every((s) => s.length > 10 || s === m.title));
        ok(`${m.id}: world is valid`, m.world >= 0 && m.world < WORLDS.length);
        ok(`${m.id}: wrong attempts are listed`, (WRONG[m.id] ?? []).length >= 2, "needs at least two wrong attempts");
        for (const attempt of WRONG[m.id] ?? []) {
            const w = build(m);
            play(w, attempt);
            if (m.check(w)) fail(`wrong attempt ${m.id}`, `accepted ${JSON.stringify(attempt)}`);
            wrongRejected++;
        }
    }
    for (const id of Object.keys(WRONG)) ok(`wrong attempts belong to a real mission: ${id}`, ids.has(id));
    for (let w = 0; w < WORLDS.length; w++) ok(`world ${w} has missions`, worldStart(w) >= 0);
    let last = -1;
    for (const m of missions) {
        ok("missions are grouped by world in order", m.world >= last);
        last = m.world;
    }
    ok("the quiz answer is not always in the same place", new Set(missions.map((m) => m.quiz.answer)).size === 3);
    ok("at least 40 wrong attempts", wrongRejected >= 40, `only ${wrongRejected}`);
    ok("about 40 or more missions", missions.length >= 40, `${missions.length}`);
    eq("rank at the start", rankFor(0, missions.length).title, "Fresh Install");
    eq("rank at the end", rankFor(missions.length, missions.length).title, "Emacs Master");
    ok("ranks go up", rankFor(10, missions.length).title !== rankFor(30, missions.length).title);
    // a goal that only needs the setup must not be possible by mistake: every setup leaves a clean message and key count
    for (const m of missions) {
        const e = build(m);
        ok(`${m.id}: setup leaves a clean start`, e.msg === "" && e.keyCount === 0 && e.log.length === 0 && !e.mini && !e.isearch && !e.qr);
    }
    // the same mission played twice gives the same result (the "do it for me" button builds again)
    for (const m of missions) {
        const a = build(m);
        play(a, m.steps);
        const b = build(m);
        play(b, m.steps);
        ok(`${m.id}: playing twice gives the same text`, a.text === b.text && a.pt === b.pt);
    }
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(
    `all good: ${missions.length} missions in ${WORLDS.length} worlds are solvable and none is solved at the start, ${wrongRejected} wrong attempts rejected, ${checks} checks on words, sentences, filling, kill ring, undo, search, query-replace, mark, windows, macros, rectangles, registers, help and the screen, ${BINDINGS.length} key bindings and ${COMMANDS.length} commands wired up`,
);
