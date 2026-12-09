// Emacs Dojo missions: moving, killing, the kill ring, search and replace, the mark, files and buffers, windows, repeat and macros,
// rectangles and registers, and M-x with help, in a simulated GNU Emacs.
//
// Checked against the GNU Emacs manual (key bindings, defaults and wording of the messages):
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Moving-Point.html           (C-f C-b C-n C-p C-a C-e M-f M-b M-< M-> C-v M-v M-g g)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Scrolling.html              (C-v / M-v keep two lines of overlap, End of buffer error)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Words.html                  (M-f M-b M-d M-DEL M-t)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Sentences.html              (M-a M-e, two spaces after a period)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Case.html                   (M-u M-l M-c, negative arguments)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Killing-by-Lines.html       (C-k at the end of a line, C-u N C-k, whitespace rule)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Yanking.html                (C-y, C-u C-y, Mark set)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Earlier-Kills.html          (M-y, the last-yank pointer, C-u 4 C-y)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Appending-Kills.html        (consecutive kills join; backward kills prepend; M-w does not join)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Basic-Undo.html             (C-/ C-x u C-_)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Basic-Isearch.html          (C-s C-r RET C-g, mark saved where the search started)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Repeat-Isearch.html         (C-s again, Wrapped, C-s C-s reuses the last string)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Error-in-Isearch.html       (Failing I-search, C-g removes the failed part first)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Query-Replace.html          (SPC y DEL n , . ! q RET, case-replace, other keys exit and run)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Setting-Mark.html           (C-SPC, C-x C-x, C-g, Mark set)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Mark-Ring.html              (C-SPC C-SPC, C-u C-SPC, ring of 16)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Select-Buffer.html          (C-x b, empty name = most recent not shown)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Misc-Buffer.html            (C-x C-q read-only, rename)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Kill-Buffer.html            (C-x k, "yes" for a modified buffer)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Save-Commands.html          (C-x C-s, C-x C-w, "(No changes need to be saved)", M-~)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Completion-Exit.html        (RET rules: strict for M-x, permissive with [Confirm] for files and buffers)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Split-Window.html           (C-x 2 C-x 3, the upper or left window is selected)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Other-Window.html           (C-x o order, numeric argument)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Change-Window.html          (C-x 0, C-x 1, window-min-height 4, window-min-width 10)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Arguments.html              (C-u, C-u C-u, M-5, M-- , C-u 6 4 C-u 1)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Basic-Keyboard-Macro.html   (F3 F4, C-x ( C-x ) C-x e then e, C-u 0)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Keyboard-Macro-Counter.html (the counter starts at 0, F3 while defining inserts it)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Rectangles.html             (C-x r k d y o c t, rectangles are not in the kill ring)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Text-Registers.html         (C-x r s r, C-x r i r puts point after the text)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Comment-Commands.html       (M-; on a region, on a blank line, on a code line)
//   https://www.gnu.org/software/emacs/manual/html_node/emacs/Help-Summary.html           (C-h k, C-h c, C-h f, C-h t)
//
// Where the dojo simplifies Emacs (also said in the cheat sheet): see SIMPLIFIED below.

import { rotateQuiz } from "../python-course/kit";
import type { SimMission } from "../components/sim";
import { DEFAULT_FILES, Emacs, play } from "./engine";
import { BINDINGS, DOC, GROUPS } from "./keymap";
import { emacsLabels, parseKeys } from "./keys";
import { colOf, lineOf, posOfLine } from "./text";

export const WORLDS = [
    { icon: "🧭", title: "Moving", summary: "Walk the cursor by characters, lines, words and sentences, and jump to a line number." },
    { icon: "✂", title: "Deleting and killing", summary: "Delete a character, kill a line or a word, and swap two letters." },
    { icon: "📋", title: "Kill ring and undo", summary: "Paste what you killed, cycle through older kills, and take changes back." },
    { icon: "🔍", title: "Search and replace", summary: "Incremental search forward and backward, cancel with C-g, and query-replace." },
    { icon: "🖍", title: "Mark and region", summary: "Mark a stretch of text, cut it or copy it, swap its ends, and jump back." },
    { icon: "📁", title: "Files and buffers", summary: "Open, save, switch, list and close buffers. Save a copy under a new name." },
    { icon: "🪟", title: "Windows", summary: "Split the frame, hop between windows and close them." },
    { icon: "🔁", title: "Repeat and macros", summary: "Repeat any command with C-u, and record your own commands as a keyboard macro." },
    { icon: "▭", title: "Rectangles and registers", summary: "Cut a column of text, add a string to many lines, and store text in a register." },
    { icon: "❓", title: "M-x and help", summary: "Run any command by name and ask Emacs what a key does." },
] as const;

const RANK_TITLES = [
    { icon: "🐣", title: "Fresh Install" },
    { icon: "🏃", title: "Cursor Runner" },
    { icon: "✂", title: "Killer" },
    { icon: "📋", title: "Yank Master" },
    { icon: "🔍", title: "Searcher" },
    { icon: "🖍", title: "Region Marker" },
    { icon: "📁", title: "Buffer Keeper" },
    { icon: "🪟", title: "Window Tiler" },
    { icon: "🎬", title: "Macro Maker" },
    { icon: "▭", title: "Rectangle Wizard" },
] as const;

/** A little picture next to the goal: target text (with ▮ where the cursor ends up) and/or a window layout such as h(notes.txt,todo.txt). */
export type Pic = { text?: string; shape?: string; caption?: string };
export type Mission = SimMission & {
    hint: string;
    /** Builds the starting state. Runs on a fresh Emacs. */
    setup: (e: Emacs) => void;
    /** One way to solve the mission. The "do it for me" button plays these. See play() in engine.ts. */
    steps: string[];
    check: (e: Emacs) => boolean;
    pic?: Pic;
    /** Finish in this many key presses or fewer for the extra star. */
    par?: number;
};

// ---------- helpers ----------
const FILE = (name: string, text: string, at = 0) => (e: Emacs) => {
    e.fs[name] = text;
    e.visit(name);
    e.pt = at;
};
const withKeys = (base: (e: Emacs) => void, keys: string[]) => (e: Emacs) => {
    base(e);
    play(e, keys);
};
const THREE = ["C-x 3", "C-x o", "C-x C-f", "type:todo.txt", "Enter", "C-x 2", "C-x o", "C-x C-f", "type:hello.py", "Enter"]; // h(notes.txt,v(todo.txt,hello.py)), bottom right selected
const NOTES = DEFAULT_FILES["notes.txt"];
const TODO = DEFAULT_FILES["todo.txt"];
const after = (text: string, s: string) => text.indexOf(s) + s.length;
const cursorPic = (text: string, pos: number): Pic => ({ text: text.slice(0, pos) + "▮" + text.slice(pos), caption: "▮ marks where the cursor should end up." });
const col = (e: Emacs) => colOf(e.text, e.pt);
const line = (e: Emacs) => lineOf(e.text, e.pt);
const numbered = Array.from({ length: 30 }, (_, i) => `Line ${i + 1}`).join("\n") + "\n";
const SEARCH_TEXT = "cat sat mat\nbat hat\n";
const THE_TEXT = "the big the small the end\n";

/** Build the starting Emacs for a mission. Messages, the command log and the key counter start clean. */
export function build(m: Mission): Emacs {
    const e = new Emacs();
    m.setup(e);
    e.msg = "";
    e.log = [];
    e.keyCount = 0;
    e.ensureVisible();
    return e;
}

const basics: Mission[] = [
    // ---------- 0: Moving ----------
    {
        id: "first-steps", world: 0, icon: "🧭", title: "Your first steps",
        story: "Emacs works from the keyboard. Hold Ctrl and press a letter to move. C-f goes forward one character, C-b back, C-n to the next line, C-p to the previous line. The cursor is called point.",
        goal: "Put the cursor on the d of delta in line 2.",
        hint: "Press C-n once to go down to line 2. Then C-f six times to pass the word gamma and its space.",
        learned: "C-f and C-b move by character, C-n and C-p by line. Think: forward, backward, next, previous. Arrow keys work too, but your hands stay on the letters with Ctrl.",
        quiz: { question: "Which key moves the cursor to the next line?", options: ["C-n", "C-p", "C-f"], answer: 0 },
        setup: FILE("notes.txt", "alpha beta\ngamma delta\nepsilon zeta\n"),
        steps: ["C-n", "C-f C-f C-f C-f C-f C-f"],
        check: (e) => e.pt === 17,
        pic: cursorPic("alpha beta\ngamma delta\nepsilon zeta\n", 17),
        par: 7,
    },
    {
        id: "line-ends", world: 0, icon: "↔", title: "Start and end of a line",
        story: "Long lines take many C-f presses. C-a jumps to the beginning of the line (think: a is the first letter). C-e jumps to the end. The cursor starts in the middle of line 1.",
        goal: "Put the cursor at the very end of line 2 (after the word dog).",
        hint: "C-n goes down to line 2. Then C-e goes to the end of that line.",
        learned: "C-a goes to the beginning of the line and C-e to the end. The Home and End keys do the same.",
        quiz: { question: "You are in the middle of a line. Which key takes you to its end?", options: ["C-e", "C-a", "M-f"], answer: 0 },
        setup: FILE("notes.txt", "The quick brown fox jumps\nover the lazy dog\n", 10),
        steps: ["C-n", "C-e"],
        check: (e) => e.pt === e.text.indexOf("dog") + 3,
        pic: cursorPic("The quick brown fox jumps\nover the lazy dog\n", after("The quick brown fox jumps\nover the lazy dog\n", "dog")),
        par: 2,
    },
    {
        id: "word-jumps", world: 0, icon: "💨", title: "Jump by words",
        story: "Hold Alt (or press Esc first) to use M-keys. M- stands for Meta, which is the Alt key (Option on a Mac). M-f moves forward one word. M-b moves back one word. Forward motion stops right after the last letter of the word.",
        goal: "Put the cursor right after the word moving.",
        hint: "Press M-f once for each word: Emacs, has, many, commands, for, moving. That is six times.",
        learned: "M-f and M-b move by words, like C-f and C-b move by characters. The same pattern is everywhere: the Meta key does the bigger version of the Ctrl command.",
        quiz: { question: "Where does M-f leave the cursor?", options: ["Right after the end of the next word", "At the start of the next word", "At the end of the line"], answer: 0 },
        setup: FILE("notes.txt", "Emacs has many commands for moving by words\n"),
        steps: ["M-f M-f M-f M-f M-f M-f"],
        check: (e) => e.pt === e.text.indexOf("moving") + 6,
        pic: cursorPic("Emacs has many commands for moving by words\n", after("Emacs has many commands for moving by words\n", "moving")),
        par: 6,
    },
    {
        id: "sentences", world: 0, icon: "📖", title: "Jump by sentences",
        story: "M-e moves to the end of the sentence and M-a moves to its beginning. Emacs finds sentences by a period followed by two spaces (or the end of a line). The text below follows that rule.",
        goal: "Put the cursor right after flexible. (the period that ends sentence 2).",
        hint: "Press M-e twice. The first goes to the end of Emacs is old. The second goes to the end of the next sentence.",
        learned: "M-a and M-e move to the start and end of a sentence. Emacs expects two spaces after a period, so it can tell sentence ends from abbreviations like Dr.",
        quiz: { question: "Which text does Emacs see as the end of a sentence by default?", options: ["A period followed by two spaces", "Any period", "A capital letter"], answer: 0 },
        setup: FILE("notes.txt", "Emacs is old.  It is also very flexible.  Many people love it.\n"),
        steps: ["M-e M-e"],
        check: (e) => e.pt === e.text.indexOf("flexible.") + 9,
        pic: cursorPic("Emacs is old.  It is also very flexible.  Many people love it.\n", after("Emacs is old.  It is also very flexible.  Many people love it.\n", "flexible.")),
        par: 2,
    },
    {
        id: "go-to-line", world: 0, icon: "🎯", title: "Go to a line number",
        story: "This file has 30 lines. M-< jumps to the very top and M-> to the very bottom. To land on a certain line, type M-g g, then the number, then RET. RET means the Enter key.",
        goal: "Put the cursor at the start of line 17.",
        hint: "Press M-g, then g. The echo area at the bottom asks Goto line:. Type 17 and press Enter.",
        learned: "M-g g asks for a line number and goes there. M-< goes to the top of the buffer and M-> to the bottom.",
        quiz: { question: "What does M-> do?", options: ["Goes to the end of the buffer", "Goes to the end of the line", "Goes to the next word"], answer: 0 },
        setup: FILE("notes.txt", numbered),
        steps: ["M-g g", "type:17", "Enter"],
        check: (e) => line(e) === 17 && col(e) === 0,
        pic: { text: "Line 16\n▮Line 17\nLine 18", caption: "▮ marks where the cursor should end up." },
        par: 5,
    },

    // ---------- 1: Deleting and killing ----------
    {
        id: "delete-chars", world: 1, icon: "⌫", title: "Delete one character",
        story: "There is a typo in the first word: Emaccs has two c letters. C-d deletes the character under the cursor (the one after it). DEL, the Backspace key, deletes the one before.",
        goal: "Make the text read Emacs is fun.",
        hint: "Press C-f four times to stand before the second c. Then press C-d.",
        learned: "C-d deletes the character after the cursor. DEL (Backspace) deletes the one before. Deleting throws text away. Killing, coming next, keeps it.",
        quiz: { question: "Which key deletes the character after the cursor?", options: ["C-d", "C-b", "C-k"], answer: 0 },
        setup: FILE("notes.txt", "Emaccs is fun\n"),
        steps: ["C-f C-f C-f C-f", "C-d"],
        check: (e) => e.text === "Emacs is fun\n",
        pic: { text: "Emacs is fun\n" },
        par: 5,
    },
    {
        id: "kill-line", world: 1, icon: "🔪", title: "Kill a whole line",
        story: "C-k kills the text from the cursor to the end of the line. It does not remove the line break. At the end of a line, C-k kills the line break itself, so the next line moves up. Two C-k presses kill a whole line.",
        goal: "Remove the line delete this line completely, with no blank line left behind.",
        hint: "Go down one line with C-n. You are at the start of the line. Press C-k to kill the text, and C-k again to kill the line break.",
        learned: "C-k kills to the end of the line. Pressed again at the end of a line it kills the line break. To kill a whole line, go to its start and press C-k twice. Killed text is saved, so you can paste it back.",
        quiz: { question: "You press C-k at the very end of a line. What is killed?", options: ["The line break, so the next line moves up", "Nothing happens", "The whole next line"], answer: 0 },
        setup: FILE("todo.txt", "keep this line\ndelete this line\nkeep this too\n"),
        steps: ["C-n", "C-k C-k"],
        check: (e) => e.text === "keep this line\nkeep this too\n",
        pic: { text: "keep this line\nkeep this too\n" },
        par: 3,
    },
    {
        id: "kill-words", world: 1, icon: "🗑", title: "Kill words",
        story: "M-d kills from the cursor to the end of the next word. It also takes the space before that word. M-DEL (Alt and Backspace) does the same backwards.",
        goal: "Make the text read one five. Kill the three words in the middle.",
        hint: "Press M-f once to stand after one. Then press M-d three times, once for each word you want gone.",
        learned: "M-d kills forward by a word and M-DEL kills backward by a word. Killing several words in a row keeps them together in one entry of the kill ring.",
        quiz: { question: "Which key kills the word after the cursor?", options: ["M-d", "C-d", "M-DEL"], answer: 0 },
        setup: FILE("notes.txt", "one two three four five\n"),
        steps: ["M-f", "M-d M-d M-d"],
        check: (e) => e.text === "one five\n",
        pic: { text: "one five\n" },
        par: 4,
    },
    {
        id: "transpose", world: 1, icon: "🔀", title: "Swap two letters",
        story: "Typed the instead of teh? C-t (transpose) swaps the character before the cursor with the one after it, and moves the cursor along. It is the fix for the most common typo.",
        goal: "Change teh cat into the cat.",
        hint: "Press C-f twice to stand between e and h. Then press C-t.",
        learned: "C-t swaps the two characters around the cursor. At the end of a line it swaps the last two characters. M-t does the same for words.",
        quiz: { question: "What does C-t do?", options: ["Swaps the characters around the cursor", "Deletes a character", "Types a tab"], answer: 0 },
        setup: FILE("notes.txt", "teh cat\n"),
        steps: ["C-f C-f", "C-t"],
        check: (e) => e.text === "the cat\n",
        pic: { text: "the cat\n" },
        par: 3,
    },

    // ---------- 2: Kill ring and undo ----------
    {
        id: "move-line", world: 2, icon: "🚚", title: "Move a line",
        story: "Killed text goes on the kill ring, and C-y (yank) pastes it back. Kill a line, move, yank: that is a cut and paste. You are at the start of one. Put it after two.",
        goal: "Reorder the lines so the file reads two, one, three.",
        hint: "Press C-k twice to kill one and its line break. Press C-n to move down a line. Press C-y to paste.",
        learned: "C-y yanks (pastes) the last kill at the cursor. Cut and paste in Emacs is: kill, move, yank. The cursor ends after the pasted text.",
        quiz: { question: "Which key pastes the last killed text?", options: ["C-y", "C-w", "M-w"], answer: 0 },
        setup: FILE("notes.txt", "one\ntwo\nthree\n"),
        steps: ["C-k C-k", "C-n", "C-y"],
        check: (e) => e.text === "two\none\nthree\n",
        pic: { text: "two\none\nthree\n" },
        par: 4,
    },
    {
        id: "kill-append", world: 2, icon: "🧲", title: "Kill several lines as one",
        story: "Two or more kill commands in a row join into one entry of the kill ring. So one C-y brings them all back. Kill lines A, B and C with six C-k presses. Then paste them under D.",
        goal: "Make the file read D, A, B, C (one letter per line).",
        hint: "Press C-k six times: that is kill text and kill line break, three times. Then C-n to go to the empty line under D and C-y.",
        learned: "Consecutive kills append to the same kill ring entry (forward kills at the end, backward kills at the front). If you do something else in between, the next kill starts a new entry.",
        quiz: { question: "You press C-k six times in a row, then C-y. What do you get back?", options: ["All the killed text at once", "Only the last line", "Only the first line"], answer: 0 },
        setup: FILE("notes.txt", "A\nB\nC\nD\n"),
        steps: ["C-k C-k C-k C-k C-k C-k", "C-n", "C-y"],
        check: (e) => e.text === "D\nA\nB\nC\n",
        pic: { text: "D\nA\nB\nC\n" },
        par: 8,
    },
    {
        id: "yank-pop", world: 2, icon: "🎡", title: "Yank an older kill",
        story: "The kill ring remembers many kills. You killed one, then two, then three. C-y brings back the newest. Right after C-y, M-y swaps it for the one before, and again for the one before that.",
        goal: "Make the line read Pick: one by pasting the oldest kill.",
        hint: "Press C-y (pastes three). Then M-y (two). Then M-y again (one).",
        learned: "M-y works only right after C-y or another M-y. Each press replaces the pasted text with an older kill. When you reach the oldest, the next M-y goes round to the newest again.",
        quiz: { question: "When can you use M-y?", options: ["Right after C-y or M-y", "Any time", "Only after M-w"], answer: 0 },
        setup: (e) => {
            FILE("notes.txt", "Pick: \n", 6)(e);
            e.kr = ["three", "two", "one"];
        },
        steps: ["C-y", "M-y M-y"],
        check: (e) => e.text === "Pick: one\n",
        pic: { text: "Pick: one\n" },
        par: 3,
    },
    {
        id: "undo", world: 2, icon: "↩", title: "Take it back with undo",
        story: "Oops. The word oops got typed in front of keep. C-/ undoes the last change. C-x u does the same, in case your keyboard cannot send C-/. Undo goes back one step each time.",
        goal: "Undo the typing so the file reads keep again.",
        hint: "Press C-/ once. Typing a whole word is one undo step.",
        learned: "C-/ (also C-x u and C-_) undoes the last change. Repeat it to go further back. Emacs groups a run of typed letters into one step.",
        quiz: { question: "Which keys undo a change?", options: ["C-/ or C-x u", "C-u", "C-g"], answer: 0 },
        setup: withKeys(FILE("notes.txt", "keep\n"), ["type:oops"]),
        steps: ["C-/"],
        check: (e) => e.text === "keep\n" && e.log.includes("undo"),
        pic: { text: "keep\n" },
        par: 1,
    },
    {
        id: "redo", world: 2, icon: "↪", title: "Undo the undo",
        story: "You typed hello, then pressed C-/ and it vanished. In Emacs, undo is a change too. If you do anything else first (even C-g), the next C-/ undoes the undo and brings the text back. The dojo keeps this simple: any other command breaks the run of undos.",
        goal: "Bring the text hello back.",
        hint: "Press C-g to break the run of undos. Then press C-/ again. Pressing C-/ twice in a row would undo further back instead.",
        learned: "Repeated undos go further back. After any other command, undo reverses the undo, so you get your text back (redo). The dojo groups one command into one undo step, and a run of typed letters into one step.",
        quiz: { question: "You undid too much. What brings the text back?", options: ["Press another command, then C-/ again", "C-y", "C-x C-s"], answer: 0 },
        setup: withKeys(FILE("scratch.txt", ""), ["type:hello", "C-/"]),
        steps: ["C-g", "C-/"],
        check: (e) => e.text === "hello" && e.log.includes("undo"),
        pic: { text: "hello" },
        par: 2,
    },

    // ---------- 3: Search and replace ----------
    {
        id: "isearch-repeat", world: 3, icon: "🔎", title: "Search as you type",
        story: "C-s starts an incremental search: the cursor jumps to the first match while you type. Press C-s again to jump to the next match. RET (Enter) stops the search and leaves the cursor at the match. The letters at stand inside cat, sat, mat, bat and hat.",
        goal: "Stop the cursor right after the third at (in mat).",
        hint: "Press C-s, type at (it finds cat). Press C-s twice more to reach mat. Then press Enter to stop.",
        learned: "C-s then text finds the first match. C-s again finds the next one. RET stops with the cursor after the match. Searching ignores capitals unless you type one.",
        quiz: { question: "You are in a search. Which key finds the next match?", options: ["C-s", "C-n", "RET"], answer: 0 },
        setup: FILE("notes.txt", SEARCH_TEXT),
        steps: ["C-s", "type:at", "C-s C-s", "Enter"],
        check: (e) => e.pt === 11 && !e.isearch,
        pic: cursorPic(SEARCH_TEXT, 11),
        par: 7,
    },
    {
        id: "isearch-back", world: 3, icon: "⏪", title: "Search backward",
        story: "C-r searches backward, towards the top. The cursor starts at the end of the file. The word the shows up three times. A backward search leaves the cursor at the start of the match.",
        goal: "Stop at the start of the middle the (the second one).",
        hint: "Press C-r, type the, press C-r once more, then Enter. The first match is the last the, so the second press goes to the middle one.",
        learned: "C-r is the backward twin of C-s. In a backward search the cursor stops at the start of the match. You can also switch direction in the middle of a search by pressing the other key.",
        quiz: { question: "Which key searches backward?", options: ["C-r", "C-s", "C-b"], answer: 0 },
        setup: FILE("notes.txt", THE_TEXT, THE_TEXT.length),
        steps: ["C-r", "type:the", "C-r", "Enter"],
        check: (e) => e.pt === 8 && !e.isearch,
        pic: cursorPic(THE_TEXT, 8),
        par: 7,
    },
    {
        id: "isearch-quit", world: 3, icon: "🛑", title: "Cancel with C-g",
        story: "C-g is the panic button. It cancels whatever you started. In a search it takes you back to where you were. Search for bananas and then change your mind.",
        goal: "Search for bananas, then cancel, so the cursor ends where it started.",
        hint: "Press C-s, type bananas, then press C-g. The cursor jumps back.",
        learned: "C-g cancels a search and returns to where it began. If the search was failing, the first C-g only removes the part that was not found, and a second C-g cancels. Enter would have stopped at the match.",
        quiz: { question: "You started a search and want to go back to where you were. Which key?", options: ["C-g", "RET", "C-s"], answer: 0 },
        setup: FILE("notes.txt", "apples\nbananas\ncherries\n", 3),
        steps: ["C-s", "type:bananas", "C-g"],
        check: (e) => e.pt === 3 && !e.isearch && e.log.includes("isearch-forward") && e.msg === "Quit",
        pic: { text: "apples\nbananas\ncherries\n", caption: "The text stays the same. The cursor must be back where it began (after app)." },
        par: 9,
    },
    {
        id: "query-replace", world: 3, icon: "🔁", title: "Replace, but ask first",
        story: "M-% (query-replace) asks for the text to find and the text to put in its place. Then it stops at every match and waits. Press y to replace it, n to skip it, ! to replace all the rest, q to stop. Here, change the first and third cat, but not the second.",
        goal: "Make the line read cow dog cat bird cow.",
        hint: "Press M-%, type cat, Enter, type cow, Enter. Then answer y, then n, then y.",
        learned: "In query-replace: y replaces, n skips, ! replaces all the rest, q or RET quits, and . replaces this one and quits. When there are no more matches, it finishes and tells you how many it replaced.",
        quiz: { question: "In query-replace, which key skips this match?", options: ["n", "y", "!"], answer: 0 },
        setup: FILE("notes.txt", "cat dog cat bird cat\n"),
        steps: ["M-%", "type:cat", "Enter", "type:cow", "Enter", "y n y"],
        check: (e) => e.text === "cow dog cat bird cow\n" && !e.qr,
        pic: { text: "cow dog cat bird cow\n" },
        par: 15,
    },
    {
        id: "replace-all", world: 3, icon: "💥", title: "Replace everything",
        story: "When you want every match replaced and you are sure, answer the first question with !. It replaces this match and all the rest without asking again.",
        goal: "Change every foo into qux.",
        hint: "Press M-%, type foo, Enter, type qux, Enter. At the first match, press !.",
        learned: "! in query-replace means: do all the rest. M-x replace-string does the same without asking at all. Emacs keeps capital letters: replacing foo with bar turns Foo into Bar.",
        quiz: { question: "What does ! mean in query-replace?", options: ["Replace all the remaining matches", "Skip this one", "Undo the last one"], answer: 0 },
        setup: FILE("notes.txt", "foo bar foo baz foo\n"),
        steps: ["M-%", "type:foo", "Enter", "type:qux", "Enter", "!"],
        check: (e) => e.text === "qux bar qux baz qux\n" && !e.qr,
        pic: { text: "qux bar qux baz qux\n" },
        par: 12,
    },

    // ---------- 4: Mark and region ----------
    {
        id: "region-kill", world: 4, icon: "🖍", title: "Mark a region and cut it",
        story: "The mark is an invisible bookmark. Press C-SPC (Ctrl and space bar) to set it where the cursor is. Then move. The text between the mark and the cursor is the region, and it lights up. C-w kills the region.",
        goal: "Remove the word beta so the line reads alpha gamma.",
        hint: "M-f to stand after alpha. C-SPC to set the mark. M-f again to jump over beta. The region is now highlighted: press C-w.",
        learned: "C-SPC sets the mark and starts a region. Move, and the region follows the cursor. C-w kills it (cut). C-g would switch it off.",
        quiz: { question: "How do you start marking a region?", options: ["C-SPC", "C-w", "M-w"], answer: 0 },
        setup: FILE("notes.txt", "alpha beta gamma\n"),
        steps: ["M-f", "C-Space", "M-f", "C-w"],
        check: (e) => e.text === "alpha gamma\n",
        pic: { text: "alpha gamma\n" },
        par: 4,
    },
    {
        id: "region-copy", world: 4, icon: "📑", title: "Copy a region",
        story: "M-w copies the region without removing it. Then C-y pastes the copy. Copy the word echo and paste it after a space, to get it twice.",
        goal: "Make the line read echo echo.",
        hint: "C-SPC, then M-f to cover the word, then M-w. Type a space. Then C-y.",
        learned: "M-w copies the region onto the kill ring and switches the region off. C-y pastes it. C-w cuts, M-w copies.",
        quiz: { question: "Which key copies the region without deleting it?", options: ["M-w", "C-w", "C-y"], answer: 0 },
        setup: FILE("notes.txt", "echo\n"),
        steps: ["C-Space", "M-f", "M-w", "Space", "C-y"],
        check: (e) => e.text === "echo echo\n",
        pic: { text: "echo echo\n" },
        par: 5,
    },
    {
        id: "swap-ends", world: 4, icon: "🔃", title: "Swap the ends",
        story: "A region has two ends: the mark and the cursor. C-x C-x swaps them. That is handy when you want to move the other end of the region. First select two.",
        goal: "Select the word two with the cursor at its start (and the mark at its end).",
        hint: "M-f, C-f to stand before two. C-SPC. M-f to the end of two. Now the cursor is at the end. Press C-x C-x to swap.",
        learned: "C-x C-x exchanges the cursor and the mark and keeps the region lit. Use it to adjust the other end of a region.",
        quiz: { question: "What does C-x C-x do?", options: ["Swaps the cursor and the mark", "Cuts the region", "Exits Emacs"], answer: 0 },
        setup: FILE("notes.txt", "one two three\n"),
        steps: ["M-f C-f", "C-Space", "M-f", "C-x C-x"],
        check: (e) => !!e.region && e.pt === 4 && e.cb.mark === 7,
        pic: { text: "one ▮two⟩ three", caption: "▮ is the cursor. The region ends after two (the mark)." },
        par: 7,
    },
    {
        id: "mark-ring", world: 4, icon: "🔖", title: "Jump back to the mark",
        story: "Commands like M-> leave the mark behind where you were. The echo area says Mark set. So you can always return: C-u C-SPC (C-u then C-SPC) jumps back to the mark. Try it: fly to the end of the file, then come home.",
        goal: "Go to the end of the file with M->, then jump back to where you were with C-u C-SPC.",
        hint: "Press M->. The echo area says Mark set. Now press C-u and then C-SPC.",
        learned: "M-<, M->, searches and yanks set the mark where you were. C-u C-SPC jumps to the mark, and each repeat goes further back through the mark ring.",
        quiz: { question: "Which keys jump back to the previous mark?", options: ["C-u C-SPC", "C-x C-x C-x", "M-<"], answer: 0 },
        setup: FILE("notes.txt", numbered, posOfLine(numbered, 8)),
        steps: ["M->", "C-u C-Space"],
        check: (e) => e.pt === posOfLine(e.text, 8) && e.log.includes("end-of-buffer") && e.log.includes("set-mark-command"),
        pic: { text: "Line 7\n▮Line 8\nLine 9", caption: "▮ is where you started and must end." },
        par: 3,
    },

    // ---------- 5: Files and buffers ----------
    {
        id: "find-file", world: 5, icon: "📂", title: "Open a file",
        story: "A buffer holds the text you are editing. C-x C-f (find file) asks for a file name at the bottom and opens it in a new buffer. Press Tab to complete the name. Files here: notes.txt, todo.txt, hello.py, shopping.txt, init.el.",
        goal: "Open todo.txt.",
        hint: "Press C-x C-f. Type to and press Tab: Emacs completes todo.txt. Then press Enter.",
        learned: "C-x C-f opens a file, or switches to it if it is already open. Tab completes names. The name of the buffer shows in the mode line at the bottom of the window.",
        quiz: { question: "Which keys open a file?", options: ["C-x C-f", "C-x C-s", "C-x b"], answer: 0 },
        setup: FILE("notes.txt", NOTES),
        steps: ["C-x C-f", "type:to", "Tab", "Enter"],
        check: (e) => e.cb.file === "todo.txt",
        pic: { shape: "todo.txt", caption: "The window should show todo.txt." },
        par: 6,
    },
    {
        id: "save", world: 5, icon: "💾", title: "Save your work",
        story: "You typed Hello at the start. Look at the mode line: the ** means the buffer is modified and not saved yet. C-x C-s saves it to the file.",
        goal: "Save the file, so the ** in the mode line goes away.",
        hint: "Press C-x C-s. The echo area says Wrote ~/notes.txt.",
        learned: "C-x C-s saves the buffer to its file. ** in the mode line means unsaved changes, -- means saved. If nothing changed, Emacs says (No changes need to be saved).",
        quiz: { question: "What does ** in the mode line mean?", options: ["The buffer has unsaved changes", "The file is read-only", "The file is new"], answer: 0 },
        setup: withKeys(FILE("notes.txt", NOTES), ["type:Hello "]),
        steps: ["C-x C-s"],
        check: (e) => e.fs["notes.txt"].startsWith("Hello ") && !e.cb.mod,
        pic: { caption: "The mode line should read -- (not **), and the file holds your change." },
        par: 2,
    },
    {
        id: "switch-buffer", world: 5, icon: "🔄", title: "Switch buffers",
        story: "Two files are open: notes.txt and todo.txt. You are in todo.txt. C-x b switches to another buffer. If you press RET with nothing typed, you get the buffer you used most recently that is not on screen.",
        goal: "Switch back to the notes.txt buffer.",
        hint: "Press C-x b, then Enter. The default is shown in the prompt.",
        learned: "C-x b NAME switches to a buffer (a new name makes a new empty buffer). C-x b RET goes to the last one you used. Closing a window never closes its buffer.",
        quiz: { question: "You press C-x b and then RET with nothing typed. What happens?", options: ["You go to the most recent other buffer", "Emacs asks again", "The buffer is closed"], answer: 0 },
        setup: withKeys(FILE("notes.txt", NOTES), ["C-x C-f", "type:todo.txt", "Enter"]),
        steps: ["C-x b", "Enter"],
        check: (e) => e.cb.name === "notes.txt",
        pic: { shape: "notes.txt", caption: "The window should show notes.txt." },
        par: 3,
    },
    {
        id: "list-buffers", world: 5, icon: "🗒", title: "List the buffers",
        story: "C-x C-b shows a list of all buffers in a second window. The first columns show . for the current buffer, % for read-only and * for modified. The cursor stays in your own window.",
        goal: "Open the buffer list, look at it, then get back to a single window.",
        hint: "Press C-x C-b. Then press C-x 1, which keeps only the window you are in.",
        learned: "C-x C-b lists the buffers in another window. C-x o moves between windows, q closes the list window, and C-x 1 makes the window you are in fill the frame.",
        quiz: { question: "What does C-x C-b do?", options: ["Lists all buffers", "Saves the buffer", "Kills the buffer"], answer: 0 },
        setup: FILE("notes.txt", NOTES),
        steps: ["C-x C-b", "C-x 1"],
        check: (e) => e.log.includes("list-buffers") && e.windowOrder.length === 1 && e.cb.name === "notes.txt",
        pic: { shape: "notes.txt", caption: "At the end you have one window again." },
        par: 4,
    },
    {
        id: "kill-modified", world: 5, icon: "🚮", title: "Close a buffer without saving",
        story: "You typed junk into notes.txt by mistake and want to throw the change away. C-x k closes (kills) a buffer. Emacs asks for confirmation because it has unsaved changes. You must type the whole word yes.",
        goal: "Kill the notes.txt buffer without saving it. The file must stay as it was.",
        hint: "Press C-x k and Enter (the default is the current buffer). Type yes and press Enter.",
        learned: "C-x k kills a buffer. For a buffer with unsaved changes Emacs asks you to type yes. The file on disk keeps its old text. A buffer is just a copy in memory.",
        quiz: { question: "You kill a buffer with unsaved changes and confirm. What happens to the file?", options: ["It keeps its old content", "It is saved first", "It is deleted"], answer: 0 },
        setup: withKeys(FILE("notes.txt", NOTES), ["type:junk"]),
        steps: ["C-x k", "Enter", "type:yes", "Enter"],
        check: (e) => !e.bufByName("notes.txt") && e.fs["notes.txt"] === NOTES,
        par: 8,
    },
    {
        id: "write-file", world: 5, icon: "📝", title: "Save as a new file",
        story: "C-x C-w (write file) saves the buffer under a new name. The buffer then belongs to the new file, and its name changes. Make a backup copy of your notes.",
        goal: "Save the text as backup.txt.",
        hint: "Press C-x C-w, type backup.txt and press Enter.",
        learned: "C-x C-w writes the buffer to a file with the name you give, and the buffer visits that new file from now on. The old file is not touched.",
        quiz: { question: "Which keys save under a new name?", options: ["C-x C-w", "C-x C-s", "C-x C-f"], answer: 0 },
        setup: FILE("notes.txt", NOTES),
        steps: ["C-x C-w", "type:backup.txt", "Enter"],
        check: (e) => e.fs["backup.txt"] === NOTES && e.cb.name === "backup.txt" && e.cb.file === "backup.txt",
        par: 15,
    },

    // ---------- 6: Windows ----------
    {
        id: "side-by-side", world: 6, icon: "◫", title: "Two files side by side",
        story: "In Emacs, a window is a view of a buffer. C-x 3 splits the frame into two windows side by side (C-x 2 stacks them). C-x o moves the cursor to the other window. Show notes.txt and todo.txt next to each other.",
        goal: "Two windows side by side, showing notes.txt on the left and todo.txt on the right.",
        hint: "C-x 3 to split. C-x o to go to the right window. C-x C-f to open todo.txt there.",
        learned: "C-x 3 splits side by side and C-x 2 splits top and bottom. Both windows show the same buffer at first. C-x o jumps to the other window, and C-x C-f then opens a file in it.",
        quiz: { question: "Which keys split the window into a left and a right half?", options: ["C-x 3", "C-x 2", "C-x o"], answer: 0 },
        setup: FILE("notes.txt", NOTES),
        steps: ["C-x 3", "C-x o", "C-x C-f", "type:todo.txt", "Enter"],
        check: (e) => e.shape() === "h(notes.txt,todo.txt)",
        pic: { shape: "h(notes.txt,todo.txt)" },
        par: 15,
    },
    {
        id: "other-window", world: 6, icon: "🔀", title: "Work in the other window",
        story: "Both files are on screen, and you are in the left window (look for the brighter mode line). Whatever you type goes into the buffer of the window you are in. C-x o moves to the other window.",
        goal: "Type an X at the very start of todo.txt, in the right window.",
        hint: "Press C-x o to move right. The cursor is at the start of todo.txt. Type X.",
        learned: "C-x o selects the next window. The window with the brighter mode line is the selected one. Keys always act on the selected window.",
        quiz: { question: "How do you move to the other window?", options: ["C-x o", "C-x 0", "C-x 1"], answer: 0 },
        setup: withKeys(FILE("notes.txt", NOTES), ["C-x 3", "C-x o", "C-x C-f", "type:todo.txt", "Enter", "C-x o"]),
        steps: ["C-x o", "X"],
        check: (e) => e.bufText("todo.txt") === "X" + TODO && e.bufText("notes.txt") === NOTES,
        pic: { shape: "h(notes.txt,todo.txt)", caption: "todo.txt gets an X as its first letter." },
        par: 3,
    },
    {
        id: "delete-window", world: 6, icon: "❎", title: "Close one window",
        story: "Notes on top, todo below, and you are in todo. C-x 0 (zero) closes the window you are in. The buffer lives on, only the view goes away. The other window grows to fill the frame.",
        goal: "Close the todo window so only notes.txt remains on screen.",
        hint: "Press C-x 0. That is a zero, not the letter o.",
        learned: "C-x 0 deletes the selected window. C-x 1 deletes all the others. The buffers stay open and you can bring them back with C-x b.",
        quiz: { question: "What does C-x 0 do?", options: ["Closes the selected window", "Closes all other windows", "Closes the buffer"], answer: 0 },
        setup: withKeys(FILE("notes.txt", NOTES), ["C-x 2", "C-x o", "C-x C-f", "type:todo.txt", "Enter"]),
        steps: ["C-x 0"],
        check: (e) => e.shape() === "notes.txt" && !!e.bufByName("todo.txt"),
        pic: { shape: "notes.txt" },
        par: 2,
    },
    {
        id: "window-order", world: 6, icon: "🔢", title: "Hop to the third window",
        story: "Three windows: notes on the left, todo top right, hello.py bottom right. C-x o visits windows from top to bottom and left to right, then starts over. You are in the left one (notes).",
        goal: "Move to the window that shows hello.py.",
        hint: "Press C-x o to go to todo (top right). Press C-x o again to reach hello.py. A number in front also works: C-u 2 C-x o.",
        learned: "C-x o cycles through the windows in a fixed order: top to bottom, left to right. A number in front (C-u 2 C-x o) skips ahead that many windows.",
        quiz: { question: "In which order does C-x o visit windows?", options: ["Top to bottom, left to right", "Newest first", "Random"], answer: 0 },
        setup: withKeys(FILE("notes.txt", NOTES), [...THREE, "C-x o"]),
        steps: ["C-x o", "C-x o"],
        check: (e) => e.cb.name === "hello.py" && e.selIndex === 2 && e.log.includes("other-window"),
        pic: { shape: "h(notes.txt,v(todo.txt,hello.py))", caption: "The cursor should end in hello.py (bottom right)." },
        par: 4,
    },

    // ---------- 7: Repeat and macros ----------
    {
        id: "count-forward", world: 7, icon: "🔢", title: "Repeat with C-u",
        story: "C-u 8 C-f moves forward eight characters. C-u followed by a number repeats the next command that many times. Alt and a digit (M-8) does the same.",
        goal: "Put the cursor after the 7 in the digits (eight characters in).",
        hint: "Press C-u, then 8, then C-f.",
        learned: "C-u N before a command repeats it N times. M-5 (Alt and a digit) is a shortcut. C-u alone means four times, and C-u C-u means sixteen.",
        quiz: { question: "What does C-u 8 C-f do?", options: ["Moves forward 8 characters", "Moves forward 4 characters", "Types the number 8"], answer: 0 },
        setup: FILE("notes.txt", "0123456789 abcdef\n"),
        steps: ["C-u 8 C-f"],
        check: (e) => e.pt === 8,
        pic: cursorPic("0123456789 abcdef\n", 8),
        par: 3,
    },
    {
        id: "insert-repeat", world: 7, icon: "🟰", title: "Type it many times",
        story: "A number also repeats a typed character. M-5 = types five equals signs. Use it to underline the title: go to the next line (it is empty) and type five =.",
        goal: "Underline Title with five equals signs on the line below.",
        hint: "Press C-n to go to the empty second line. Press M-5 (Alt and 5), then type =.",
        learned: "A prefix number repeats typing too: M-5 = types ===== . To type the digit itself many times, end the number with C-u, like C-u 5 C-u 0.",
        quiz: { question: "What does M-5 = do?", options: ["Types five equals signs", "Types =5", "Moves five lines"], answer: 0 },
        setup: FILE("notes.txt", "Title\n"),
        steps: ["C-n", "M-5", "="],
        check: (e) => e.text === "Title\n=====",
        pic: { text: "Title\n=====" },
        par: 3,
    },
    {
        id: "kill-n-lines", world: 7, icon: "🧹", title: "Kill several lines",
        story: "With a number, C-k kills that many whole lines (with their line breaks). C-u 3 C-k kills three lines starting at the cursor. Remove b, c and d in one go.",
        goal: "Make the file read a, e, f (one per line).",
        hint: "Press C-n to stand on line b. Then press C-u, 3, C-k.",
        learned: "C-k with a count kills that many lines including the line breaks. C-u 0 C-k kills back to the start of the line. A negative count kills lines above.",
        quiz: { question: "What does C-u 3 C-k kill?", options: ["Three whole lines", "Three characters", "The next three words"], answer: 0 },
        setup: FILE("notes.txt", "a\nb\nc\nd\ne\nf\n"),
        steps: ["C-n", "C-u 3 C-k"],
        check: (e) => e.text === "a\ne\nf\n",
        pic: { text: "a\ne\nf\n" },
        par: 5,
    },
    {
        id: "macro-bang", world: 7, icon: "🎬", title: "Record a keyboard macro",
        story: "F3 starts recording your keys as a keyboard macro. F4 stops recording. After that, F4 replays it. Record: go to the end of the line, type !, go to the next line start. Then replay it for the rest.",
        goal: "Add an exclamation mark at the end of all four lines.",
        hint: "F3, C-e, !, C-n, C-a, F4. Line 1 is done. Then C-u 3 F4 replays the macro three more times.",
        learned: "F3 starts and F4 ends a macro. F4 again replays it, and C-u 3 F4 replays it three times. Make the macro finish where the next run can begin (here: the start of the next line). Def in the mode line means you are recording.",
        quiz: { question: "How do you replay the last keyboard macro?", options: ["F4", "F3", "C-g"], answer: 0 },
        setup: FILE("notes.txt", "apple\nbanana\ncherry\ndate\n"),
        steps: ["F3 C-e", "type:!", "C-n C-a F4", "C-u 3 F4"],
        check: (e) => e.text === "apple!\nbanana!\ncherry!\ndate!\n",
        pic: { text: "apple!\nbanana!\ncherry!\ndate!\n" },
        par: 12,
    },
    {
        id: "macro-counter", world: 7, icon: "🔟", title: "A macro with a counter",
        story: "While recording, pressing F3 again types the macro counter and adds one to it. The counter starts at 0. So the macro can number lines: 0. then 1. then 2.",
        goal: "Number the lines 0. 1. 2. 3. in front of alpha, beta, gamma, delta.",
        hint: "F3, C-a, F3 (types 0), type . and space, C-n, F4. Then press F4 three more times.",
        learned: "F3 inside a macro inserts the counter and counts up. Each replay inserts the next number. This is how you number a list in Emacs.",
        quiz: { question: "What does F3 do while you are recording a macro?", options: ["Types the counter and adds one", "Stops the macro", "Starts a new macro"], answer: 0 },
        setup: FILE("notes.txt", "alpha\nbeta\ngamma\ndelta\n"),
        steps: ["F3 C-a F3", "type:. ", "C-n F4 F4 F4 F4"],
        check: (e) => e.text === "0. alpha\n1. beta\n2. gamma\n3. delta\n",
        pic: { text: "0. alpha\n1. beta\n2. gamma\n3. delta\n" },
        par: 11,
    },
    {
        id: "macro-cx-e", world: 7, icon: "⏯", title: "The old way: C-x ( and C-x e",
        story: "Before F3 and F4 there were C-x ( to start, C-x ) to stop and C-x e to run. After C-x e, pressing e alone runs the macro again, and again. Capitalise the first word of each line.",
        goal: "Make every line start with a capital letter.",
        hint: "C-x (, M-c, C-n, C-a, C-x ). Line 1 is done. Then C-x e, e, e.",
        learned: "C-x ( starts and C-x ) stops a macro. C-x e runs it, and after that e runs it again. M-c capitalises the word. F3 and F4 are the shortcuts for the same job.",
        quiz: { question: "You just ran a macro with C-x e. How do you run it again quickly?", options: ["Press e", "Press C-x ( again", "Press F3"], answer: 0 },
        setup: FILE("notes.txt", "one\ntwo\nthree\nfour\n"),
        steps: ["C-x (", "M-c C-n C-a", "C-x )", "C-x e", "e e"],
        check: (e) => e.text === "One\nTwo\nThree\nFour\n",
        pic: { text: "One\nTwo\nThree\nFour\n" },
        par: 11,
    },

    // ---------- 8: Rectangles and registers ----------
    {
        id: "kill-rectangle", world: 8, icon: "▭", title: "Cut a column",
        story: "A rectangle is a block of text between two columns on several lines. Put the cursor at one corner, set the mark, move to the opposite corner, and C-x r k kills the rectangle between them. Cut out the b column.",
        goal: "Remove the b1 b2 b3 column.",
        hint: "C-f three times (before b1). C-SPC. C-n twice, C-f three times (before c1 on line 3). Then C-x r k.",
        learned: "C-x r k kills the rectangle between the cursor and the mark. C-x r y pastes it, with its top left corner at the cursor. Killed rectangles are kept apart from the normal kill ring.",
        quiz: { question: "Which keys kill a rectangle?", options: ["C-x r k", "C-x k", "C-w"], answer: 0 },
        setup: FILE("notes.txt", "a1 b1 c1\na2 b2 c2\na3 b3 c3\n"),
        steps: ["C-f C-f C-f", "C-Space", "C-n C-n C-f C-f C-f", "C-x r k"],
        check: (e) => e.text === "a1 c1\na2 c2\na3 c3\n",
        pic: { text: "a1 c1\na2 c2\na3 c3\n" },
        par: 12,
    },
    {
        id: "string-rectangle", world: 8, icon: "➕", title: "Add a string to many lines",
        story: "C-x r t (string rectangle) replaces the rectangle with a string on every line. If the rectangle is zero columns wide, it just adds the string at that column on each line. That makes bullet lists easy.",
        goal: "Put - (a dash and a space) at the start of all four lines.",
        hint: "C-SPC at the start. C-n three times to the last line (same column 0). C-x r t, type - and a space, Enter.",
        learned: "With the cursor and the mark in the same column, C-x r t STRING RET adds STRING to every line between them. With a wider rectangle it replaces the text inside.",
        quiz: { question: "What does C-x r t do?", options: ["Puts a string on every line of a rectangle", "Transposes two words", "Opens a terminal"], answer: 0 },
        setup: FILE("notes.txt", "one\ntwo\nthree\nfour\n"),
        steps: ["C-Space", "C-n C-n C-n", "C-x r t", "type:- ", "Enter"],
        check: (e) => e.text === "- one\n- two\n- three\n- four\n",
        pic: { text: "- one\n- two\n- three\n- four\n" },
        par: 11,
    },
    {
        id: "registers", world: 8, icon: "🗃", title: "Keep text in a register",
        story: "A register is a named pocket that holds text. C-x r s a copies the region into register a. C-x r i a inserts it again, as often as you like, and kills in between do not touch it. Make three copies of Sam.",
        goal: "Make the file read Sam on three lines.",
        hint: "C-SPC, M-f, C-x r s a (copy). C-n, C-x r i a. C-n, C-x r i a.",
        learned: "C-x r s R copies the region into register R (a single character). C-x r i R inserts it, with the cursor after the text. C-x r SPC R and C-x r j R do the same for a position in a buffer.",
        quiz: { question: "Which keys copy the region into register a?", options: ["C-x r s a", "C-x r i a", "C-x r j a"], answer: 0 },
        setup: FILE("notes.txt", "Sam\n\n\n"),
        steps: ["C-Space M-f", "C-x r s", "type:a", "C-n", "C-x r i", "type:a", "C-n", "C-x r i", "type:a"],
        check: (e) => e.text === "Sam\nSam\nSam\n",
        pic: { text: "Sam\nSam\nSam\n" },
        par: 16,
    },

    // ---------- 9: M-x and help ----------
    {
        id: "m-x", world: 9, icon: "⌨", title: "Run a command by name",
        story: "Every Emacs command has a name, and M-x runs any of them by name, even the ones with no key. Type part of the name and press Tab to complete. This text has spaces at the end of its lines. The command delete-trailing-whitespace cleans them.",
        goal: "Remove the trailing spaces so the text is tidy and up.",
        hint: "Press M-x. Type delete-t and press Tab: Emacs completes delete-trailing-whitespace. Press Enter.",
        learned: "M-x NAME RET runs a command by name. Tab completes. When a command has a key, Emacs tells you after the run (You can run the command with ...).",
        quiz: { question: "How do you run a command that has no key?", options: ["M-x and its name", "C-u and its name", "C-h and its name"], answer: 0 },
        setup: FILE("notes.txt", "tidy   \nup   \n"),
        steps: ["M-x", "type:delete-t", "Tab", "Enter"],
        check: (e) => e.text === "tidy\nup\n",
        pic: { text: "tidy\nup\n" },
        par: 12,
    },
    {
        id: "describe-key", world: 9, icon: "🔍", title: "What does this key do?",
        story: "C-h k, then press any key: Emacs shows the name of the command and its documentation in a Help window. It is the best way to learn Emacs. Ask about M-q.",
        goal: "Open the help for the key M-q.",
        hint: "Press C-h, then k. Then press M-q (Alt and q). A *Help* window opens.",
        learned: "C-h k KEY describes a key. C-h c KEY is shorter (it only names the command). C-h f NAME describes a command by name. In the Help window, q closes it.",
        quiz: { question: "Which keys show what a key does?", options: ["C-h k", "C-h t", "C-x k"], answer: 0 },
        setup: FILE("notes.txt", NOTES),
        steps: ["C-h k", "M-q"],
        check: (e) => (e.bufText("*Help*") ?? "").includes("fill-paragraph") && e.shown.includes("*Help*"),
        pic: { caption: "A *Help* window that mentions fill-paragraph." },
        par: 3,
    },
    {
        id: "tutorial", world: 9, icon: "🎓", title: "Open the tutorial and close it",
        story: "C-h t opens the built-in tutorial, a text file you can practise on. Real Emacs ships a long one, and the dojo has a tiny one. Open it, then close it with C-x k and Enter.",
        goal: "Open the tutorial with C-h t, then kill that buffer again.",
        hint: "Press C-h, then t. Then press C-x k and Enter.",
        learned: "C-h t opens the interactive tutorial. Help windows close with q, and any buffer closes with C-x k. You finished the dojo. Keep practising with C-h k on every key.",
        quiz: { question: "Which keys open the tutorial?", options: ["C-h t", "C-x t", "M-t"], answer: 0 },
        setup: FILE("notes.txt", NOTES),
        steps: ["C-h t", "C-x k", "Enter"],
        check: (e) => e.log.includes("help-with-tutorial") && !e.bufByName("TUTORIAL") && e.cb.name === "notes.txt",
        par: 5,
    },
];

export const missions: Mission[] = rotateQuiz(basics);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🧙", title: "Emacs Master" };
    let done = 0;
    for (let w = 0; w < WORLDS.length; w++) {
        const end = missions.reduce((n, m, i) => (m.world === w ? i + 1 : n), 0);
        if (completed >= end) done = w + 1;
    }
    return RANK_TITLES[Math.min(done, RANK_TITLES.length - 1)];
}

// ---------- the cheat sheet ----------
export type CheatRow = { keys: string; what: string };

/** Key bindings the dojo runs, grouped, with several keys for one command joined (C-f and <right>). */
export function cheatGroups(): { group: string; rows: CheatRow[] }[] {
    return GROUPS.map((g) => {
        const rows: CheatRow[] = [];
        for (const bd of BINDINGS.filter((x) => x.group === g)) {
            if (bd.cmd === "digit-argument") continue;
            const keys = emacsLabels(parseKeys(bd.keys)!);
            const have = rows.find((r) => r.what === DOC[bd.cmd]);
            if (have) have.keys += `  or  ${keys}`;
            else rows.push({ keys, what: DOC[bd.cmd] });
        }
        if (g === "Repeat") rows.push({ keys: "M-0 ... M-9", what: "Same as C-u with that number, for example M-5 C-n moves down five lines." });
        return { group: g, rows };
    });
}

export const GLOSSARY: CheatRow[] = [
    { keys: "point", what: "The cursor position. Point sits between two characters." },
    { keys: "mark", what: "An invisible bookmark you set with C-SPC. Point and the mark are the two ends of the region." },
    { keys: "region", what: "The text between point and the mark. It is highlighted while the mark is active." },
    { keys: "kill", what: "Cut. Killed text goes on the kill ring, a list of the latest kills." },
    { keys: "yank", what: "Paste. C-y yanks the latest kill, and M-y swaps it for an older one." },
    { keys: "buffer", what: "A piece of text in memory, usually a copy of a file. Closing a window does not close the buffer." },
    { keys: "window", what: "A view of a buffer inside the frame. Two windows can show the same buffer." },
    { keys: "frame", what: "The whole Emacs screen (what other programs call a window)." },
    { keys: "minibuffer", what: "The line at the bottom where Emacs asks you questions, such as the name of a file." },
    { keys: "echo area", what: "The same bottom line, used for short messages like Mark set." },
    { keys: "mode line", what: "The bar under each window: -**- notes.txt All L3 (Text). ** is modified, -- is saved, %% is read-only. Then the buffer name, All, Top, Bot or a percentage for where you are, the line number, and the major mode." },
    { keys: "C-  and  M-", what: "C- means hold Ctrl, so C-f is Ctrl and f. M- means Meta: hold Alt (Option on a Mac), or press Esc and let go, then press the key. M-f is Alt and f, or Esc then f." },
    { keys: "RET, SPC, DEL", what: "The Enter key, the space bar and the Backspace key." },
];

export const SIMPLIFIED = [
    "The frame is a fixed 64 x 18 text screen. Lines longer than a window are cut off with a $ at the end. C-n and C-p move by logical lines, and there is no horizontal scrolling.",
    "Undo keeps whole snapshots. One command is one undo step, and up to 20 typed letters in a row are one step. Any command other than undo ends a run of undos, so the next undo is a redo. Real Emacs has more detail (undo in a region, undo-redo).",
    "Fill (M-q) uses a fill column of 40, not 70. It drops indentation, keeps two spaces after a sentence end and joins everything else with one space.",
    "Completion in the minibuffer lists the choices under the screen. Real Emacs opens a *Completions* window. History (M-p), recursive edits and other minibuffer commands are not there.",
    "The mark ring works in one buffer at a time with 16 entries. Rectangles (C-x r ...) use one saved rectangle and shift the mark like text. Rectangle mark mode (C-x SPC) is not simulated.",
    "isearch supports typing, C-s, C-r, DEL, RET and C-g. Word and regexp search, M-p history, C-w and C-y inside a search are not simulated. Any other key ends the search and then runs.",
    "query-replace supports y n SPC DEL , . ! q RET C-g and ?. The keys ^ u U e E d C-r C-w are not simulated. Any other key ends it and then runs.",
    "Files live in a small made-up file system: notes.txt, todo.txt, hello.py, shopping.txt, init.el and anything you write. There are no folders (no Dired). New files start empty.",
    "Major modes are only a name in the mode line, plus comment marks for M-; in Python and Emacs-Lisp. TAB inserts spaces up to the next multiple of four. There is no syntax colouring.",
    "M-x offers about ninety commands. Commands that need other Emacs parts (shell, packages, Org, Dired, C-x C-c) are not there. C-x C-c just says so.",
    "M-y after a command that is not a yank asks nothing here. Real Emacs then lets you pick from the kill ring. C-M-w (append-next-kill) is not simulated.",
    "Not simulated: C-x C-u and C-x C-l (they are disabled commands in real Emacs), C-q, sort and replace with regexps, narrowing, bookmarks, tabs, frames and the mouse.",
];
