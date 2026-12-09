// tmux Dojo missions: sessions, panes, moving around, windows, layouts, copy mode and ~/.tmux.conf, in a simulated tmux.
//
// Checked against (key bindings, flags, defaults and status line details):
//   https://man7.org/linux/man-pages/man1/tmux.1.html   (DEFAULT KEY BINDINGS, split-window, resize-pane, select-layout, swap-pane, break-pane,
//                                                       choose-tree, display-panes, copy mode commands, STATUS LINE flags, options, bind-key, send-prefix)
//   https://github.com/tmux/tmux/wiki/Getting-Started   (sessions, windows, panes, attach/detach, ls output, new-window index rules, kill-server)
//
// Where the dojo simplifies tmux (also said in the cheat sheet):
//   - One client, one fixed 80 x 24 screen. The clock in the status line is frozen at 09:41.
//   - Keys that repeat (the arrow keys and resize keys keep working for half a second in real tmux) are not repeated: press the prefix each time.
//   - The "main" layouts use half the window for the main pane (real tmux uses main-pane-width / main-pane-height).
//   - The active pane border is green on the sides touching the active pane (real tmux can also split the colour of a shared border in two).
//   - display-panes keeps the numbers until you press a key (real tmux hides them after one second).
//   - The shell in each pane only knows a few commands. Windows are named bash, or top / tail while a program runs there.
//   - Not simulated: rotate-window, buffers list/choose, clock-mode, find-window, move-window, list-keys, marked panes, floating panes, several clients.

import { rotateQuiz } from "../python-course/kit";
import type { SimMission } from "../components/sim";
import { SCREEN, type Tmux } from "./engine";
import { DEFAULT_PREFIX, labelOf } from "./keys";

export const WORLDS = [
    { icon: "🖥", title: "Sessions", summary: "Start tmux, leave it running, come back, rename and close sessions." },
    { icon: "🧩", title: "Panes", summary: "Split a window into panes, close one, zoom in and type into all of them." },
    { icon: "🧭", title: "Moving around", summary: "Jump between panes with arrows, o, pane numbers and the previous-pane key." },
    { icon: "🗂", title: "Windows", summary: "Tabs inside a session: create, rename, switch, break a pane out and use the tree lists." },
    { icon: "📐", title: "Layouts and resizing", summary: "Resize with keys and commands, preset layouts, and swapping panes." },
    { icon: "📋", title: "Copy mode", summary: "Scroll back, switch to vi keys, copy text and paste it." },
    { icon: "⚙", title: "Your .tmux.conf", summary: "Mouse, a new prefix key, handy split keys, window numbers from 1, and a reload key." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "White Belt" },
    { from: 5, icon: "🟡", title: "Session Keeper" },
    { from: 11, icon: "🧩", title: "Pane Splitter" },
    { from: 15, icon: "🧭", title: "Navigator" },
    { from: 23, icon: "🗂", title: "Window Master" },
    { from: 28, icon: "📐", title: "Layout Artist" },
    { from: 31, icon: "📋", title: "Copy Ninja" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🥋", title: "tmux Black Belt" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

/** The little picture next to the goal: a layout shape such as "h(L,v(L,L))", the pane to highlight and a status line. */
export type Pic = { shape?: string; hl?: number; status?: string };
export type Mission = SimMission & {
    hint: string;
    /** Steps that build the starting state. See play() in engine.ts. */
    setup: string[];
    /** One way to solve the mission. The "do it for me" button plays these. */
    steps: string[];
    check: (t: Tmux) => boolean;
    pic?: Pic;
};

// ---------- helpers for checks ----------
const named = (t: Tmux, n: string) => t.sessionByName(n);
const activeIndex = (t: Tmux) => {
    const w = t.curWin();
    const p = w && t.curPane(w);
    return w && p ? t.paneList(w).indexOf(p.id) : -1;
};
const widths = (t: Tmux) => {
    const w = t.curWin();
    return w ? t.paneList(w).map((id) => t.paneRect(w, id)!.w) : [];
};
const onlyWindows = (t: Tmux, s: string) => named(t, s)?.wins.map((w) => w.idx).join(",");
const NEW = "$ tmux new -s work";
const THREE = ["keys: C-b %", 'keys: C-b "'];
const prompted = (t: Tmux, re: RegExp) => t.stats.promptCmds.some((c) => re.test(c));

const basics: Mission[] = [
    // ---------- 0: Sessions ----------
    {
        id: "new-session",
        world: 0,
        icon: "🖥",
        title: "Start a session",
        story: "tmux keeps your terminal work alive. Everything lives in a session, and a session has a name. You are in a plain terminal right now.",
        goal: "Start tmux with a new session named work.",
        hint: "Type: tmux new -s work   (new means new-session, -s gives the session name). Then press Enter.",
        learned: "tmux new -s NAME starts a session with a name you choose. The green bar at the bottom is the status line: it shows [work] and the window list.",
        quiz: { question: "What does the -s flag do in tmux new -s work?", options: ["Sets the session name", "Splits the window", "Starts silently"], answer: 0 },
        setup: [],
        steps: [NEW],
        check: (t) => t.session?.name === "work",
        pic: { shape: "L", status: "[work] 0:bash*" },
    },
    {
        id: "detach",
        world: 0,
        icon: "🚪",
        title: "Leave it running",
        story: "You are in session work. You want to close your laptop but keep the programs running. Detaching leaves the session alive in the background.",
        goal: "Detach from the session, so you are back in the plain terminal and work is still running.",
        hint: "Press Ctrl-b, let go, then press d. (Use the Ctrl-b button under the screen if your browser keeps Ctrl-b.)",
        learned: "Prefix then d detaches. The session and its programs keep running. exit would have closed the last pane and ended the session.",
        quiz: { question: "You press Ctrl-b then d. What happens to the programs in the session?", options: ["They keep running in the background", "They stop", "They are saved to a file"], answer: 0 },
        setup: [NEW],
        steps: ["keys: C-b d"],
        check: (t) => !t.attached && !!named(t, "work"),
        pic: { status: "[detached (from session work)]" },
    },
    {
        id: "attach",
        world: 0,
        icon: "🔌",
        title: "Come back",
        story: "Two sessions are running, play and work. You last used work, so a plain tmux attach would bring you there. You want play.",
        goal: "Look at the session list, then attach to the session named play.",
        hint: "Type: tmux ls   to see the list. Then: tmux attach -t play   (-t means target).",
        learned: "tmux ls lists sessions. tmux attach -t NAME reconnects to one. Without -t, attach picks the most recently used session.",
        quiz: { question: "You type tmux attach with no -t. Which session do you get?", options: ["The most recently used one", "The oldest one", "A new empty one"], answer: 0 },
        setup: ["$ tmux new -s play -d", NEW, "keys: C-b d"],
        steps: ["$ tmux ls", "$ tmux attach -t play"],
        check: (t) => t.session?.name === "play",
        pic: { status: "[play] 0:bash*" },
    },
    {
        id: "rename-session",
        world: 0,
        icon: "🏷",
        title: "Give the session a better name",
        story: "You started tmux with just tmux new, so the session is called 0. Numbers are hard to remember.",
        goal: "Rename the current session to api. Do not rename a window.",
        hint: "Press the prefix, then $ (Shift-4). A prompt shows the old name. Press Ctrl-u to clear it, type api and press Enter.",
        learned: "Prefix then $ renames the session. Prefix then , renames the window, which is a different thing. From a shell you can also run tmux rename-session -t 0 api.",
        quiz: { question: "Which key renames the SESSION?", options: ["Prefix then $", "Prefix then ,", "Prefix then r"], answer: 0 },
        setup: ["$ tmux new"],
        steps: ["keys: C-b $ C-u a p i Enter"],
        check: (t) => !!named(t, "api") && t.sessions.length === 1,
        pic: { status: "[api] 0:bash*" },
    },
    {
        id: "kill-session",
        world: 0,
        icon: "🧹",
        title: "Close a session",
        story: "Two sessions are running in the background: old and keep. You are in the plain terminal. old is finished.",
        goal: "Close the session old and keep the session keep.",
        hint: "Type: tmux kill-session -t old",
        learned: "tmux kill-session -t NAME ends that session and everything in it. There is no key for it, so it is hard to do by accident. tmux kill-server ends all sessions.",
        quiz: { question: "How do you end only the session called old?", options: ["tmux kill-session -t old", "tmux kill-server", "tmux detach"], answer: 0 },
        setup: ["$ tmux new -s old -d", "$ tmux new -s keep -d"],
        steps: ["$ tmux kill-session -t old"],
        check: (t) => t.sessions.length === 1 && t.sessions[0].name === "keep",
        pic: { status: "keep: 1 windows" },
    },

    // ---------- 1: Panes ----------
    {
        id: "split-lr",
        world: 1,
        icon: "◫",
        title: "Split left and right",
        story: "You are in session work with one pane. You want a second pane next to the first one, side by side.",
        goal: "Split the window into two panes: one on the left, one on the right.",
        hint: "Press the prefix, then % (Shift-5). The percent sign looks like a line with a dot on each side.",
        learned: "Prefix then % splits left and right. It runs split-window -h. The -h means the panes sit side by side, which can feel backwards: the line between them is vertical.",
        quiz: { question: "Which command does Prefix then % run?", options: ["split-window -h", "split-window -v", "new-window"], answer: 0 },
        setup: [NEW],
        steps: ["keys: C-b %"],
        check: (t) => t.shape() === "h(L,L)",
        pic: { shape: "h(L,L)", hl: 1 },
    },
    {
        id: "split-tb",
        world: 1,
        icon: "⬓",
        title: "Split top and bottom",
        story: "Now you want one pane on top and one below, like an editor above and a log below.",
        goal: "Split the window into two panes: one on top, one on the bottom.",
        hint: 'Press the prefix, then " (the double quote key, Shift-apostrophe).',
        learned: 'Prefix then " splits top and bottom. It runs split-window, which is the same as split-window -v, because vertical is the default.',
        quiz: { question: 'Which keys split the pane into a top part and a bottom part?', options: ['Prefix then "', "Prefix then %", "Prefix then -"], answer: 0 },
        setup: [NEW],
        steps: ['keys: C-b "'],
        check: (t) => t.shape() === "v(L,L)",
        pic: { shape: "v(L,L)", hl: 1 },
    },
    {
        id: "three-panes",
        world: 1,
        icon: "🧱",
        title: "Three panes",
        story: "A new split always cuts the active pane in two, and the new pane becomes the active one.",
        goal: "Make 3 panes: one on the left, and two stacked on the right.",
        hint: 'First split left and right with Prefix %. The new right pane is now active. Split that one top and bottom with Prefix ".',
        learned: "Each split cuts the active pane. The order matters: % then \" gives one left and two on the right. \" then % would give one on top and two below.",
        quiz: { question: "You split with % and then with \". Where are the panes?", options: ["One left, two stacked on the right", "One top, two side by side below", "Three in a row"], answer: 0 },
        setup: [NEW],
        steps: THREE,
        check: (t) => t.shape() === "h(L,v(L,L))",
        pic: { shape: "h(L,v(L,L))", hl: 2 },
    },
    {
        id: "kill-pane",
        world: 1,
        icon: "✖",
        title: "Close a pane",
        story: "You have three panes. The bottom right one is active and you are done with it.",
        goal: "Close the active pane, so two panes are left, side by side.",
        hint: "Press the prefix, then x. tmux asks kill-pane 2? (y/n). Press y. Any other key says no.",
        learned: "Prefix then x closes the pane after you confirm with y. Typing exit in the pane does the same without asking. The space of the closed pane goes to its neighbour.",
        quiz: { question: "tmux asks kill-pane 2? (y/n). You press Enter. What happens?", options: ["Nothing is closed", "The pane closes", "The window closes"], answer: 0 },
        setup: [NEW, ...THREE],
        steps: ["keys: C-b x y"],
        check: (t) => t.shape() === "h(L,L)",
        pic: { shape: "h(L,L)" },
    },
    {
        id: "zoom",
        world: 1,
        icon: "🔍",
        title: "Zoom in",
        story: "Two panes share the window. You want to read the right pane's output in full size for a moment.",
        goal: "Zoom the active pane so it fills the whole window. The window list shows a Z.",
        hint: "Press the prefix, then z. Press it again to zoom back out.",
        learned: "Prefix then z toggles zoom (resize-pane -Z). The other panes keep running. A Z after the window name in the status line tells you the window is zoomed.",
        quiz: { question: "What does the Z in 0:bash*Z mean?", options: ["The active pane is zoomed", "The window is locked", "There is a zombie process"], answer: 0 },
        setup: [NEW, "keys: C-b %"],
        steps: ["keys: C-b z"],
        check: (t) => t.curWin()?.zoomed != null && t.paneList(t.curWin()!).length === 2,
        pic: { shape: "L", status: "[work] 0:bash*Z" },
    },
    {
        id: "sync",
        world: 1,
        icon: "⌨",
        title: "Type in every pane",
        story: "Two panes, two servers. You want to run the same command in both without typing it twice.",
        goal: "Turn on synchronize-panes with the command prompt, then run echo hi so both panes show hi.",
        hint: "Press the prefix, then : (colon) and type  setw synchronize-panes on  then Enter. Now type  echo hi  and Enter.",
        learned: "setw synchronize-panes on sends everything you type to every pane in the window. Turn it off again with setw synchronize-panes off. Do not forget it is on!",
        quiz: { question: "What does setw synchronize-panes on do?", options: ["Sends your typing to all panes in the window", "Makes all panes the same size", "Saves all panes to disk"], answer: 0 },
        setup: [NEW, "keys: C-b %"],
        steps: [": setw synchronize-panes on", "$ echo hi"],
        check: (t) => {
            const w = t.curWin();
            return !!w && t.winOpt(w, "synchronize-panes") === "on" && t.paneList(w).every((id) => t.panes.get(id)!.shell.lines.includes("hi"));
        },
        pic: { shape: "h(L,L)", hl: 1 },
    },

    // ---------- 2: Moving around ----------
    {
        id: "arrows",
        world: 2,
        icon: "⬅",
        title: "Move with the arrow keys",
        story: "Three panes: one on the left, two on the right. You are in the top right pane.",
        goal: "Move to the pane on the left.",
        hint: "Press the prefix, let go, then press the Left arrow key.",
        learned: "Prefix then an arrow key moves to the pane in that direction (select-pane -L, -R, -U, -D). At the edge of the window it wraps around to the other side.",
        quiz: { question: "Which key moves to the pane on the left?", options: ["Prefix then Left arrow", "Ctrl-Left", "Prefix then l"], answer: 0 },
        setup: [NEW, ...THREE, "keys: C-b Up"],
        steps: ["keys: C-b Left"],
        check: (t) => {
            const w = t.curWin();
            const p = w && t.curPane(w);
            return !!w && !!p && t.paneRect(w, p.id)!.x === 0 && t.paneList(w).length === 3;
        },
        pic: { shape: "h(L,v(L,L))", hl: 0 },
    },
    {
        id: "next-pane",
        world: 2,
        icon: "🔄",
        title: "Next pane with o",
        story: "Three panes. You are in the left one. The o key goes to the next pane in order: left, top right, bottom right, and then around again.",
        goal: "Use Prefix then o to reach the bottom right pane (the last one).",
        hint: "From the left pane, press Prefix o to go to the top right pane. Press Prefix o once more.",
        learned: "Prefix then o cycles through the panes in order (select-pane -t :.+). It works in any layout, so you do not need to think about directions.",
        quiz: { question: "You are in the last pane and press Prefix o. Where do you go?", options: ["Around to the first pane", "Nowhere, the key stops", "Out of the window"], answer: 0 },
        setup: [NEW, ...THREE, "keys: C-b Left"],
        steps: ["keys: C-b o C-b o"],
        check: (t) => activeIndex(t) === 2 && (t.stats.keyRuns.o ?? 0) >= 2,
        pic: { shape: "h(L,v(L,L))", hl: 2 },
    },
    {
        id: "pane-numbers",
        world: 2,
        icon: "🔢",
        title: "Jump by number",
        story: "Four panes in a grid. Counting arrow presses is slow. tmux can show a big number on each pane.",
        goal: "Show the pane numbers, then press the number of the bottom right pane to jump there.",
        hint: "Press Prefix then q. Numbers appear on the panes. Pick the bottom right one and press its number. Numbers go top to bottom in each column, left column first.",
        learned: "Prefix then q shows the pane numbers (display-panes). Press a digit to jump to that pane. In real tmux the numbers vanish after about one second, so be quick.",
        quiz: { question: "What does Prefix then q do?", options: ["Shows pane numbers you can press", "Quits tmux", "Closes the pane"], answer: 0 },
        setup: [NEW, ...THREE, 'keys: C-b Left C-b "'],
        steps: ["keys: C-b q 3"],
        check: (t) => activeIndex(t) === 3 && t.stats.jumped,
        pic: { shape: "h(v(L,L),v(L,L))", hl: 3 },
    },
    {
        id: "last-pane",
        world: 2,
        icon: "↩",
        title: "Back to the last pane",
        story: "You were typing in the bottom right pane, then went to the left pane to look something up. Now you want to go straight back.",
        goal: "Go back to the previous pane (the bottom right one) with the previous-pane key.",
        hint: "Press the prefix, then ; (semicolon).",
        learned: "Prefix then ; goes to the previously active pane (last-pane). It is like Alt-Tab for panes. Prefix then l does the same for windows.",
        quiz: { question: "Which key returns to the previously active pane?", options: ["Prefix then ;", "Prefix then p", "Prefix then ."], answer: 0 },
        setup: [NEW, ...THREE, "keys: C-b Left"],
        steps: ["keys: C-b ;"],
        check: (t) => activeIndex(t) === 2 && (t.stats.keyRuns[";"] ?? 0) >= 1,
        pic: { shape: "h(L,v(L,L))", hl: 2 },
    },

    // ---------- 3: Windows ----------
    {
        id: "new-window",
        world: 3,
        icon: "➕",
        title: "A new window",
        story: "Windows are like tabs. Each has its own panes. They are listed in the status line.",
        goal: "Create a second window in session work.",
        hint: "Press the prefix, then c (for create).",
        learned: "Prefix then c makes a new window (new-window). It becomes the current window. The status line shows 0:bash- 1:bash* where * is the current window and - is the last one.",
        quiz: { question: "In 0:bash- 1:bash*, which window are you in?", options: ["Window 1", "Window 0", "Both"], answer: 0 },
        setup: [NEW],
        steps: ["keys: C-b c"],
        check: (t) => named(t, "work")?.wins.length === 2,
        pic: { status: "[work] 0:bash- 1:bash*" },
    },
    {
        id: "rename-window",
        world: 3,
        icon: "✏",
        title: "Name the window",
        story: "Window names default to the running program, so every tab says bash. A name like logs is easier to find.",
        goal: "Rename the current window to logs. The session keeps its name.",
        hint: "Press the prefix, then , (comma). Press Ctrl-u to clear the old name, type logs and press Enter.",
        learned: "Prefix then , renames the window. Once you rename it, tmux stops changing the name by itself.",
        quiz: { question: "Which key renames the current WINDOW?", options: ["Prefix then ,", "Prefix then $", "Prefix then n"], answer: 0 },
        setup: [NEW, "keys: C-b c"],
        steps: ["keys: C-b , C-u l o g s Enter"],
        check: (t) => {
            const w = t.curWin();
            return !!w && t.winName(w) === "logs" && t.session?.name === "work";
        },
        pic: { status: "[work] 0:bash- 1:logs*" },
    },
    {
        id: "window-number",
        world: 3,
        icon: "0️⃣",
        title: "Switch windows",
        story: "Three windows, and you are in window 2. The number keys jump straight to a window. n and p go to the next and the previous one.",
        goal: "Go to window 0.",
        hint: "Press the prefix, then the digit 0.",
        learned: "Prefix then 0 to 9 jumps to that window. Prefix n is next, Prefix p is previous. Prefix ' asks for an index when you have more than ten windows.",
        quiz: { question: "How do you go to window 3?", options: ["Prefix then 3", "Prefix then w3", "Ctrl-3"], answer: 0 },
        setup: [NEW, "keys: C-b c C-b c"],
        steps: ["keys: C-b 0"],
        check: (t) => t.session?.mru[0] === 0,
        pic: { status: "[work] 0:bash* 1:bash 2:bash" },
    },
    {
        id: "last-window",
        world: 3,
        icon: "⏮",
        title: "Flip between two windows",
        story: "You were in window 0, then went to window 2. The status line marks window 0 with a minus: it is the last window.",
        goal: "Go back to window 0 with the last-window key.",
        hint: "Press the prefix, then l (the letter L, for last).",
        learned: "Prefix then l toggles between the current and the last window (last-window). The - in the status line marks the window it will take you to.",
        quiz: { question: "What does the - mean in 0:bash- 2:bash*?", options: ["Window 0 is the last window", "Window 0 is closed", "Window 0 has an error"], answer: 0 },
        setup: [NEW, "keys: C-b c C-b c C-b 0 C-b 2"],
        steps: ["keys: C-b l"],
        check: (t) => t.session?.mru[0] === 0 && (t.stats.keyRuns.l ?? 0) >= 1,
        pic: { status: "[work] 0:bash* 1:bash 2:bash-" },
    },
    {
        id: "api-session",
        world: 3,
        icon: "🏗",
        title: "Build a tidy workspace",
        story: "Time to put it together. You are in the plain terminal. You want one session for your API project, with a window for the server and a window for the logs.",
        goal: "Create a session named api with two windows, named server and logs (in that order).",
        hint: "tmux new -s api   then Prefix , Ctrl-u server Enter   then Prefix c   then Prefix , Ctrl-u logs Enter.   (tmux new -s api -n server names the first window at once.)",
        learned: "A session holds windows, a window holds panes. Name the session and the windows, and you can find your way around in a second.",
        quiz: { question: "Which flag of tmux new names the first window?", options: ["-n", "-w", "-t"], answer: 0 },
        setup: [],
        steps: ["$ tmux new -s api", "keys: C-b , C-u s e r v e r Enter", "keys: C-b c", "keys: C-b , C-u l o g s Enter"],
        check: (t) => {
            const s = named(t, "api");
            return !!s && t.winNames(s).join(",") === "server,logs" && t.sessions.length === 1;
        },
        pic: { status: "[api] 0:server- 1:logs*" },
    },
    {
        id: "break-pane",
        world: 3,
        icon: "💥",
        title: "Pop a pane out",
        story: "Two panes share a window, but the right one deserves a window of its own.",
        goal: "Break the pane out so there are 2 windows, each with one pane.",
        hint: "Press the prefix, then ! (Shift-1).",
        learned: "Prefix then ! breaks the active pane out into a new window of its own (break-pane). It only works when the window has more than one pane.",
        quiz: { question: "What does Prefix then ! do?", options: ["Moves the pane into its own new window", "Kills the pane", "Zooms the pane"], answer: 0 },
        setup: [NEW, "keys: C-b %"],
        steps: ["keys: C-b !"],
        check: (t) => {
            const s = named(t, "work");
            return !!s && s.wins.length === 2 && s.wins.every((w) => t.paneList(w).length === 1);
        },
        pic: { status: "[work] 0:bash- 1:bash*" },
    },
    {
        id: "choose-window",
        world: 3,
        icon: "🌳",
        title: "Pick a window from a list",
        story: "Many windows, and you forgot which number is which. Prefix w shows a list.",
        goal: "Open the window list with Prefix w and choose window 2.",
        hint: "Press Prefix then w. Use the Down arrow to move to the line for window 2, then press Enter.",
        learned: "Prefix then w (choose-tree) lists sessions and windows. Move with the arrows, press Enter to jump there, q to leave. Each line also has a key in brackets for a quick jump.",
        quiz: { question: "Which key shows a list of windows to choose from?", options: ["Prefix then w", "Prefix then l", "Prefix then ?"], answer: 0 },
        setup: [NEW, "keys: C-b c C-b c C-b 0"],
        steps: ["keys: C-b w Down Down Enter"],
        check: (t) => t.session?.mru[0] === 2 && t.stats.treeChosen,
        pic: { status: "[work] 0:bash 1:bash 2:bash*" },
    },
    {
        id: "choose-session",
        world: 3,
        icon: "🔀",
        title: "Switch sessions",
        story: "Sessions play and work are both running and you are in work. You can switch without detaching.",
        goal: "Use Prefix s to switch to the session play.",
        hint: "Press Prefix then s. The list shows play above work. Move to play with the Up arrow and press Enter.",
        learned: "Prefix then s lists the sessions and switches the client to the one you pick. Prefix ( and ) go to the previous and next session. Starting tmux new inside tmux is refused, to stop nesting by accident.",
        quiz: { question: "How do you switch to another session without leaving tmux?", options: ["Prefix then s", "Prefix then d", "tmux new inside tmux"], answer: 0 },
        setup: ["$ tmux new -s play -d", NEW],
        steps: ["keys: C-b s Up Enter"],
        check: (t) => t.session?.name === "play" && t.stats.treeChosen,
        pic: { status: "[play] 0:bash*" },
    },

    // ---------- 4: Layouts and resizing ----------
    {
        id: "resize-keys",
        world: 4,
        icon: "↔",
        title: "Make a pane wider",
        story: "Two panes side by side, 40 and 39 columns wide. You are in the left pane and want more room for code.",
        goal: "Make the left pane at least 60 columns wide.",
        hint: "Hold Alt and press the Right arrow after the prefix: Prefix then Alt-Right moves the border 5 columns. Do it 4 times. (Ctrl-Right moves it by 1.)",
        learned: "Prefix then Ctrl-arrow resizes by 1 cell, Prefix then Alt-arrow by 5 cells. They run resize-pane -L, -R, -U or -D.",
        quiz: { question: "Which key makes the pane 5 columns wider to the right?", options: ["Prefix then Alt-Right", "Prefix then Right", "Prefix then Ctrl-Left"], answer: 0 },
        setup: [NEW, "keys: C-b % C-b Left"],
        steps: ["keys: C-b M-Right C-b M-Right C-b M-Right C-b M-Right"],
        check: (t) => widths(t)[0] >= 60 && widths(t).length === 2,
        pic: { shape: "h(L,L)", hl: 0 },
    },
    {
        id: "resize-command",
        world: 4,
        icon: "⌨",
        title: "Resize with a command",
        story: "Two panes side by side. You are in the RIGHT pane, 39 columns wide, and want it wider. The command prompt can do exact sizes.",
        goal: "Use the command prompt (Prefix then :) to make the right pane at least 49 columns wide.",
        hint: "Prefix then : and type  resize-pane -L 10  then Enter. The border between the panes moves left, so the right pane grows. (-R would push it right and make the pane smaller.)",
        learned: "The prompt runs any tmux command. resize-pane -L 10 moves the border to the left by 10. For the pane at the right edge there is only one border to move: the one on its left.",
        quiz: { question: "You are in the right pane. Which command makes it wider by 10?", options: ["resize-pane -L 10", "resize-pane -R 10", "resize-pane -D 10"], answer: 0 },
        setup: [NEW, "keys: C-b %"],
        steps: [": resize-pane -L 10"],
        check: (t) => {
            const w = t.curWin();
            const p = w && t.curPane(w);
            return !!w && !!p && t.paneRect(w, p.id)!.w >= 49 && prompted(t, /^resize-pane/);
        },
        pic: { shape: "h(L,L)", hl: 1 },
    },
    {
        id: "next-layout",
        world: 4,
        icon: "▥",
        title: "Even columns",
        story: "Three panes, one left and two stacked on the right. You would like three equal columns instead.",
        goal: "Arrange the 3 panes side by side with the same width.",
        hint: "Press Prefix then Space once: the first preset layout is even-horizontal. Or use the prompt: select-layout even-horizontal.",
        learned: "Prefix then Space cycles through the preset layouts: even-horizontal, even-vertical, main-horizontal, main-horizontal-mirrored, main-vertical, main-vertical-mirrored and tiled. Prefix Alt-1 to Alt-7 pick one directly.",
        quiz: { question: "Which layout puts panes evenly from left to right?", options: ["even-horizontal", "even-vertical", "tiled"], answer: 0 },
        setup: [NEW, ...THREE],
        steps: ["keys: C-b Space"],
        check: (t) => t.shape() === "h(L,L,L)" && Math.max(...widths(t)) - Math.min(...widths(t)) <= 1,
        pic: { shape: "h(L,L,L)" },
    },
    {
        id: "tiled",
        world: 4,
        icon: "🔲",
        title: "A tidy grid",
        story: "Four panes in a row, each too narrow. A grid would fit better.",
        goal: "Arrange the 4 panes in a 2 by 2 grid.",
        hint: "Press the prefix, then : and type  select-layout tiled  then Enter.",
        learned: "select-layout NAME applies a layout by name: tiled makes a grid. Cycling with Space gets there too, but naming it is faster.",
        quiz: { question: "Which command makes a grid of panes?", options: ["select-layout tiled", "select-layout grid", "resize-pane -T"], answer: 0 },
        setup: [NEW, "keys: C-b % C-b % C-b %"],
        steps: [": select-layout tiled"],
        check: (t) => t.shape() === "v(h(L,L),h(L,L))",
        pic: { shape: "v(h(L,L),h(L,L))" },
    },
    {
        id: "swap-pane",
        world: 4,
        icon: "⇄",
        title: "Swap two panes",
        story: "The left pane runs top and the right pane is a shell. You would like top on the right, and the shell on the left.",
        goal: "Swap the two panes so the pane running top is on the right.",
        hint: "You are in the right pane. Press the prefix, then { (swap with the previous pane). } swaps with the next one.",
        learned: "Prefix then { swaps the active pane with the previous one (swap-pane -U), Prefix then } with the next one (swap-pane -D). The panes trade places, and your cursor stays with your pane.",
        quiz: { question: "Which key swaps the active pane with the next pane?", options: ["Prefix then }", "Prefix then o", "Prefix then ]"], answer: 0 },
        setup: [NEW, "$ top", "keys: C-b %"],
        steps: ["keys: C-b {"],
        check: (t) => {
            const w = t.curWin();
            return !!w && t.paneList(w).length === 2 && t.paneList(w).some((id) => t.panes.get(id)!.shell.prog === "top" && t.paneRect(w, id)!.x > 0);
        },
        pic: { shape: "h(L,L)", hl: 1 },
    },

    // ---------- 5: Copy mode ----------
    {
        id: "scroll-back",
        world: 5,
        icon: "📜",
        title: "Scroll back",
        story: "You printed 80 numbers with seq 1 80 and the top scrolled away. Your mouse wheel does not help yet. Copy mode lets you scroll with the keyboard.",
        goal: "Enter copy mode and scroll up until the line with just 1 is on screen.",
        hint: "Press Prefix then [ to enter copy mode. Then press Page Up (the PageUp key) until the top shows. The top right corner shows [scrolled/total].",
        learned: "Prefix then [ enters copy mode (copy-mode). Page Up, the arrow keys and so on scroll. Prefix then PageUp enters it and scrolls one page at once. q or Escape leaves, depending on mode-keys.",
        quiz: { question: "Which key enters copy mode?", options: ["Prefix then [", "Prefix then ]", "Prefix then c"], answer: 0 },
        setup: [NEW, "$ seq 1 80"],
        steps: ["keys: C-b [ PPage PPage PPage"],
        check: (t) => {
            const p = t.curPane();
            return !!p?.copy && p.copy.rows.slice(p.copy.top, p.copy.top + p.copy.h).some((r) => r.text === "1");
        },
        pic: { status: "[0/59] scrolled to the top" },
    },
    {
        id: "vi-keys",
        world: 5,
        icon: "🅥",
        title: "Switch to vi keys",
        story: "Copy mode has two key sets. The default is emacs keys (Ctrl-Space starts a selection, Alt-w copies), unless your EDITOR contains vi. Many people prefer vi keys: Space starts a selection and Enter copies.",
        goal: "Set the copy mode keys to vi.",
        hint: "Press the prefix, then : and type  set -g mode-keys vi  then Enter.",
        learned: "set -g mode-keys vi switches copy mode (and the other list modes) to vi keys: h j k l move, Space starts a selection, Enter copies and leaves. Put this line in your .tmux.conf to keep it.",
        quiz: { question: "Which option switches copy mode to vi keys?", options: ["mode-keys vi", "copy-keys vi", "status-keys vi"], answer: 0 },
        setup: [NEW],
        steps: [": set -g mode-keys vi"],
        check: (t) => !!t.curWin() && t.winOpt(t.curWin()!, "mode-keys") === "vi",
        pic: { status: "mode-keys vi" },
    },
    {
        id: "copy-paste",
        world: 5,
        icon: "📎",
        title: "Copy and paste",
        story: "The pane shows hello-dojo as output. You want that word as input at the prompt. vi keys are on already.",
        goal: "Copy the output line hello-dojo with copy mode, then paste it at the prompt.",
        hint: "Prefix [ to enter copy mode. k goes up one line. 0 goes to the start of the line. Space starts the selection. $ goes to the end of the line. Enter copies. Then Prefix ] pastes.",
        learned: "In copy mode (vi keys) move with h j k l, press Space to start a selection, move to the end, then Enter to copy and leave. Prefix then ] pastes the most recent copy.",
        quiz: { question: "In vi copy mode, which key copies the selection and leaves copy mode?", options: ["Enter", "y", "Escape"], answer: 0 },
        setup: [NEW, ": set -g mode-keys vi", "$ echo hello-dojo"],
        steps: ["keys: C-b [ k 0 Space $ Enter C-b ]"],
        check: (t) => t.curPane()?.shell.input === "hello-dojo",
        pic: { status: "dojo:~$ hello-dojo" },
    },

    // ---------- 6: .tmux.conf ----------
    {
        id: "mouse",
        world: 6,
        icon: "🖱",
        title: "Turn on the mouse",
        story: "Two panes, and you are in the left one. Clicking the right pane does nothing yet, because tmux ignores the mouse by default.",
        goal: "Turn the mouse on with the command prompt, then click the right pane to select it.",
        hint: "Prefix then : and type  set -g mouse on  then Enter. Now click inside the right pane.",
        learned: "set -g mouse on lets you click to pick a pane or a window in the status line, drag borders and scroll with the wheel. Add the line to .tmux.conf to keep it.",
        quiz: { question: "Which line turns the mouse on for every session?", options: ["set -g mouse on", "mouse = true", "set mouse enable"], answer: 0 },
        setup: [NEW, "keys: C-b % C-b Left"],
        steps: [": set -g mouse on", "click 60 5"],
        check: (t) => t.opts.mouse === "on" && activeIndex(t) === 1,
        pic: { shape: "h(L,L)", hl: 1 },
    },
    {
        id: "prefix-key",
        world: 6,
        icon: "🅰",
        title: "A prefix that is easier to reach",
        story: "Many people move the prefix from Ctrl-b to Ctrl-a, closer to the home row. Three lines do it. tmux reads ~/.tmux.conf when it starts, and source-file loads it later.",
        goal: "Make C-a the prefix key: set prefix C-a, unbind C-b, and bind C-a to send-prefix. Load the file with source-file.",
        hint: "Open the config tab, write the three lines, save, then use the prompt: source-file ~/.tmux.conf. The lines are:  set -g prefix C-a   unbind C-b   bind C-a send-prefix",
        learned: "set -g prefix C-a changes the key. unbind C-b frees the old one. bind C-a send-prefix lets you press C-a twice to send a real Ctrl-a to a program inside. The file is read at server start. In a running server, use source-file.",
        quiz: { question: "What does bind C-a send-prefix do?", options: ["Pressing the prefix twice sends it to the program", "Binds Ctrl-a to a new window", "Disables the prefix"], answer: 0 },
        setup: [NEW],
        steps: ["conf: set -g prefix C-a\nunbind C-b\nbind C-a send-prefix", ": source-file ~/.tmux.conf"],
        check: (t) => t.opts.prefix === "C-a" && !t.binds.prefix["C-b"] && t.binds.prefix["C-a"] === "send-prefix",
        pic: { status: "prefix: C-a" },
    },
    {
        id: "split-keys",
        world: 6,
        icon: "✂",
        title: "Splits you can remember",
        story: "Nobody remembers that % means left and right. Many configs bind | and - instead, which look like the line they draw.",
        goal: "Bind | to split-window -h and - to split-window -v in your config, load it, then use the new keys to make one pane on the left and two stacked on the right.",
        hint: "Config lines:  bind | split-window -h   and   bind - split-window -v.  Save, run  source-file ~/.tmux.conf  at the prompt, then press Prefix | and Prefix -.",
        learned: "bind KEY COMMAND adds a key to the prefix table. | splits left and right (-h), - splits top and bottom (-v). The old % and \" keep working.",
        quiz: { question: "Which flag makes split-window put the panes side by side?", options: ["-h", "-v", "-s"], answer: 0 },
        setup: [NEW],
        steps: ["conf: bind | split-window -h\nbind - split-window -v", ": source-file ~/.tmux.conf", "keys: C-b | C-b -"],
        check: (t) => t.binds.prefix["|"] === "split-window -h" && t.binds.prefix["-"] === "split-window -v" && (t.stats.keyRuns["|"] ?? 0) >= 1 && (t.stats.keyRuns["-"] ?? 0) >= 1 && t.shape() === "h(L,v(L,L))",
        pic: { shape: "h(L,v(L,L))", hl: 2 },
    },
    {
        id: "base-index",
        world: 6,
        icon: "1️⃣",
        title: "Windows that start at 1",
        story: "On the keyboard, 0 is far from 1. Many people number windows from 1 so Prefix 1 is the first window. The config is read when the tmux server starts, and no server is running now.",
        goal: "Set base-index to 1 in your config, then start a session named dev and add a second window, so the windows are numbered 1 and 2.",
        hint: "In the terminal:  echo 'set -g base-index 1' >> ~/.tmux.conf   then  tmux new -s dev   then Prefix c. (Or write the line in the config tab.)",
        learned: "base-index 1 makes new windows start at 1. It only affects windows created after it is set, so put it in .tmux.conf before the server starts. The window list is then 1:bash- 2:bash*.",
        quiz: { question: "You set base-index 1 inside a running session. What happens to the existing window 0?", options: ["It stays 0", "It becomes 1", "It is closed"], answer: 0 },
        setup: [],
        steps: ["conf: set -g base-index 1", "$ tmux new -s dev", "keys: C-b c"],
        check: (t) => onlyWindows(t, "dev") === "1,2",
        pic: { status: "[dev] 1:bash- 2:bash*" },
    },
    {
        id: "reload-key",
        world: 6,
        icon: "🔁",
        title: "Reload with one key",
        story: "Every config change needs source-file. A key for it saves typing. This is the last mission, and your config has to do three things in one go.",
        goal: "Bind r to source-file ~/.tmux.conf, load the config once with source-file, then press Prefix r to reload it.",
        hint: "Config line:  bind r source-file ~/.tmux.conf.  Save, run  source-file ~/.tmux.conf  at the prompt, then press Prefix r.",
        learned: "bind r source-file ~/.tmux.conf gives you Prefix r to reload. Add \\; display-message \"Reloaded\" after it to see a message. A running tmux never re-reads the file by itself.",
        quiz: { question: "You edit .tmux.conf in a running tmux. When do the changes apply?", options: ["After source-file or a restart of the server", "Right away", "Only after a reboot"], answer: 0 },
        setup: [NEW],
        steps: ['conf: bind r source-file ~/.tmux.conf \\; display-message "Reloaded!"', ": source-file ~/.tmux.conf", "keys: C-b r"],
        check: (t) => (t.binds.prefix.r ?? "").startsWith("source-file") && (t.stats.keyRuns.r ?? 0) >= 1 && t.stats.reloads >= 2,
        pic: { status: "Reloaded!" },
    },
];

export const missions: Mission[] = rotateQuiz(basics);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);

// ---------- the cheat sheet ----------
export type CheatRow = { keys: string; what: string };
const label = (k: string) => labelOf(k);

/** Default bindings the dojo simulates, grouped for the cheat sheet. Taken from the same table the engine uses. */
export function cheatGroups(): { group: string; rows: CheatRow[] }[] {
    const order = ["Sessions", "Panes", "Windows", "Layouts", "Copy", "Basics"];
    return order.map((g) => ({
        group: g,
        rows: DEFAULT_PREFIX.filter((b) => b.group === g && b.sim && !/^[0-9]$/.test(b.key) && b.key !== "C-b").map((b) => ({ keys: `Prefix ${label(b.key)}`, what: b.desc })),
    }));
}

export const CHEAT_COMMANDS: CheatRow[] = [
    { keys: "tmux new -s NAME", what: "Start a session with a name (tmux new-session -s NAME). Add -d to start it in the background, -n for the first window's name." },
    { keys: "tmux ls", what: "List sessions (tmux list-sessions)." },
    { keys: "tmux attach -t NAME", what: "Attach to a session. With no -t, the most recently used one." },
    { keys: "tmux new -A -s NAME", what: "Attach to NAME, or create it when it does not exist yet." },
    { keys: "tmux rename-session -t OLD NEW", what: "Rename a session from the shell." },
    { keys: "tmux kill-session -t NAME", what: "End a session." },
    { keys: "tmux kill-server", what: "End tmux and every session." },
    { keys: ":split-window -h / -v", what: "-h puts the new pane beside the old one (left and right). -v (the default) puts it below (top and bottom). -l 30% sets the size." },
    { keys: ":resize-pane -L 5", what: "Move a border by 5 cells: -L -R -U -D. For the last pane in a row, -L makes it wider. Also -Z toggles zoom and -x 60 -y 10 set a size." },
    { keys: ":select-layout NAME", what: "even-horizontal, even-vertical, main-horizontal, main-horizontal-mirrored, main-vertical, main-vertical-mirrored, tiled." },
    { keys: ":setw synchronize-panes on", what: "Send typing to every pane in the window. Use off to stop." },
    { keys: ":set -g mouse on", what: "Mouse support: click panes and windows, drag borders, scroll with the wheel." },
    { keys: ":set -g mode-keys vi", what: "vi keys in copy mode: h j k l, Space starts a selection, Enter copies. The default is emacs keys: Ctrl-Space and Alt-w." },
    { keys: ":source-file ~/.tmux.conf", what: "Load the config file into the running tmux." },
];

export const CONF_LINES: CheatRow[] = [
    { keys: "set -g mouse on", what: "Turn the mouse on." },
    { keys: "set -g prefix C-a", what: "Change the prefix key." },
    { keys: "unbind C-b", what: "Free the old prefix key." },
    { keys: "bind C-a send-prefix", what: "Press the new prefix twice to send it to the program." },
    { keys: "bind | split-window -h", what: "Prefix | splits left and right." },
    { keys: "bind - split-window -v", what: "Prefix - splits top and bottom." },
    { keys: "set -g base-index 1", what: "Number windows from 1." },
    { keys: "bind r source-file ~/.tmux.conf", what: "Prefix r reloads the config." },
];

export const SIMPLIFIED = [
    "The dojo has one client and a fixed 80 x 24 screen. The clock is frozen at 09:41.",
    "Resize and arrow keys do not repeat when held, as they do in real tmux for half a second. Press the prefix each time.",
    "The main-* layouts give the main pane half the window. Real tmux uses main-pane-width and main-pane-height.",
    "The numbers from Prefix q stay until you press a key. Real tmux hides them after one second.",
    "The shell in each pane knows only a few commands: echo, ls, cd, pwd, cat, seq, clear, top, tail -f, tmux and exit.",
    "Not included: rotate-window, paste buffer lists, clock mode, find-window, list-keys, marked panes, floating panes and several clients.",
];

export const SCREEN_SIZE = SCREEN;
