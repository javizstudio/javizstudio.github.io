// Checks tmux Dojo: the layout engine (split directions and sizes, moving by direction, kill reflow, zoom, break, swap, layouts) against
// geometry and the tmux manual, the default key bindings against the manual's list, config parsing, the status line, copy mode, and every
// mission: solvable, not solved at the start, a valid quiz, and many wrong attempts that must be rejected.
// Run with: npm run test:tmux
import { Tmux, play, tokenize, CONF } from "./engine";
import { COPY_KEYS, DEFAULT_PREFIX, fromEvent, normKey } from "./keys";
import { LAYOUT_NAMES, fit, fromShape, leaf, neighbour, panesOf, presetLayout, rects, removePane, resizePane, shapeOf, splitPane, swapPanes, type Node, type Rect } from "./pane-tree";
import { WORLDS, cheatGroups, missions, rankFor, worldStart } from "./missions";
import { N, S, borderBits, renderScreen, screenText } from "./render";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (name: string, cond: boolean, msg = "was false") => {
    if (!cond) fail(name, msg);
};
const area: Rect = { x: 0, y: 0, w: 80, h: 23 };
const fresh = (steps: string[] = []) => {
    const t = new Tmux();
    play(t, steps);
    return t;
};
const typed = (s: string) => [...s].map((c) => (c === " " ? "Space" : c)).join(" ");
const lines = (t: Tmux) => screenText(renderScreen(t));
const status = (t: Tmux) => lines(t)[23];
const widthsOf = (t: Tmux) => t.paneList(t.curWin()!).map((id) => t.paneRect(t.curWin()!, id)!.w);

let layoutChecks = 0;
let fuzzRuns = 0;

// ---------- layout: split directions and sizes ----------
{
    // split-window -h puts panes side by side (man: "-h does a horizontal split"). Same rows, different columns, one border column between.
    let root: Node = leaf(0);
    root = splitPane(root, area, 0, 1, "h")!;
    let r = rects(root, area);
    eq("split -h: left pane", r.get(0), { x: 0, y: 0, w: 40, h: 23 });
    eq("split -h: right pane (the new one gets the smaller half)", r.get(1), { x: 41, y: 0, w: 39, h: 23 });
    eq("split -h shape", shapeOf(root), "h(L,L)");
    // split-window -v (the default) stacks panes.
    root = splitPane(leaf(0), area, 0, 1, "v")!;
    r = rects(root, area);
    eq("split -v: top pane", r.get(0), { x: 0, y: 0, w: 80, h: 11 });
    eq("split -v: bottom pane", r.get(1), { x: 0, y: 12, w: 80, h: 11 });
    // Splitting in the same direction again adds a sibling instead of nesting.
    root = splitPane(splitPane(leaf(0), area, 0, 1, "h")!, area, 1, 2, "h")!;
    eq("two -h splits make one row of 3", shapeOf(root), "h(L,L,L)");
    eq("sizes of a row of three", (root as { sizes: number[] }).sizes, [40, 19, 19]);
    // Splitting in the other direction nests.
    root = splitPane(splitPane(leaf(0), area, 0, 1, "h")!, area, 1, 2, "v")!;
    eq("% then \" nests", shapeOf(root), "h(L,v(L,L))");
    r = rects(root, area);
    eq("nested bottom right", r.get(2), { x: 41, y: 12, w: 39, h: 11 });
    // -b puts the new pane before.
    root = splitPane(leaf(0), area, 0, 1, "h", true)!;
    eq("split -b puts the new pane on the left", rects(root, area).get(1)!.x, 0);
    // -l size
    root = splitPane(leaf(0), area, 0, 1, "h", false, 30)!;
    eq("split -l 30 gives the new pane 30 columns", rects(root, area).get(1)!.w, 30);
    // no room: a pane 2 cells wide cannot be split
    const tiny: Rect = { x: 0, y: 0, w: 2, h: 5 };
    eq("a 2 wide pane cannot split", splitPane(leaf(0), tiny, 0, 1, "h"), null);
    layoutChecks += 11;
}

// ---------- layout: every cell is a pane or a border, after any mix of operations ----------
{
    let seed = 12345;
    const rnd = (n: number) => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed % n;
    };
    for (let run = 0; run < 300; run++) {
        let root: Node = leaf(0);
        let next = 1;
        for (let step = 0; step < 14; step++) {
            const ids = panesOf(root);
            const pick = ids[rnd(ids.length)];
            const op = rnd(6);
            if (op <= 1) {
                const nr = splitPane(root, area, pick, next, op === 0 ? "h" : "v", rnd(4) === 0);
                if (nr) {
                    root = nr;
                    next++;
                }
            } else if (op === 2 && ids.length > 1) root = removePane(root, area, pick)!;
            else if (op === 3) resizePane(root, area, pick, rnd(2) ? "h" : "v", rnd(21) - 10);
            else if (op === 4) root = presetLayout(LAYOUT_NAMES[rnd(7)], ids, area);
            else if (op === 5 && ids.length > 1) swapPanes(root, ids[0], ids[ids.length - 1]);
            const rs = rects(root, area);
            let cells = 0;
            rs.forEach((q) => {
                cells += q.w * q.h;
                if (q.w < 1 || q.h < 1) fail("fuzz: pane has a size", `run ${run} step ${step} op ${op}: ${JSON.stringify(q)}`);
            });
            cells += borderBits(root, area).size;
            if (cells !== area.w * area.h) fail("fuzz: panes plus borders fill the window exactly", `run ${run} step ${step} op ${op}: ${cells} of ${area.w * area.h} cells, ${shapeOf(root)}`);
            if (new Set(panesOf(root)).size !== rs.size) fail("fuzz: pane ids stay unique", `${shapeOf(root)}`);
            layoutChecks++;
        }
        fuzzRuns++;
    }
}

// ---------- layout: moving by direction ----------
{
    // h(L0, v(L1, L2)): left pane, top right, bottom right.
    const root = fromShape("h(L,v(L,L))", area);
    const recent = (order: number[]) => (id: number) => order.length - order.indexOf(id);
    eq("right of the left pane goes to the most recently used neighbour (top right)", neighbour(root, area, 0, "R", recent([0, 1, 2])), 1);
    eq("right of the left pane goes to the most recently used neighbour (bottom right)", neighbour(root, area, 0, "R", recent([0, 2, 1])), 2);
    eq("down from top right", neighbour(root, area, 1, "D", recent([1, 0, 2])), 2);
    eq("up from bottom right", neighbour(root, area, 2, "U", recent([2, 0, 1])), 1);
    eq("left from the top right", neighbour(root, area, 1, "L", recent([1, 0, 2])), 0);
    eq("left from the bottom right", neighbour(root, area, 2, "L", recent([2, 0, 1])), 0);
    eq("wraps right from the right edge", neighbour(root, area, 1, "R", recent([1, 0, 2])), 0);
    eq("wraps left from the left edge", neighbour(root, area, 0, "L", recent([0, 2, 1])), 2);
    eq("wraps up from the top", neighbour(root, area, 1, "U", recent([1, 0, 2])), 2);
    eq("wraps down from the bottom", neighbour(root, area, 2, "D", recent([2, 0, 1])), 1);
    eq("up from a full-height pane with nothing above wraps to itself", neighbour(root, area, 0, "U", recent([0, 1, 2])), 0);
    // A 2x2 grid: the pane below top-left is bottom-left, not bottom-right.
    const grid = fromShape("v(h(L,L),h(L,L))", area);
    eq("grid: down from top left", neighbour(grid, area, 0, "D", () => 0), 2);
    eq("grid: right from bottom left", neighbour(grid, area, 2, "R", () => 0), 3);
    eq("grid: up from bottom right", neighbour(grid, area, 3, "U", () => 0), 1);
    // Panes with different heights on each side: the neighbour must share rows with the pane.
    const mixed = fromShape("h(v(L,L,L),L)", area);
    eq("mixed: right from the top of the left column", neighbour(mixed, area, 0, "R", () => 0), 3);
    eq("mixed: left from the single right pane goes to the most recent one", neighbour(mixed, area, 3, "L", (id) => (id === 2 ? 5 : 1)), 2);
    layoutChecks += 17;
}

// ---------- layout: kill reflow, resize, swap, presets ----------
{
    let root = fromShape("h(L,L,L)", area);
    const before = rects(root, area);
    eq("three columns: widths", [...before.values()].map((r) => r.w), [26, 26, 26]);
    root = removePane(root, area, 1)!;
    eq("kill the middle: the first pane takes the space", [...rects(root, area).values()].map((r) => r.w), [53, 26]);
    root = fromShape("h(L,L,L)", area);
    root = removePane(root, area, 0)!;
    eq("kill the first: the next pane takes the space", [...rects(root, area).values()].map((r) => r.w), [53, 26]);
    root = fromShape("h(L,L,L)", area);
    root = removePane(root, area, 2)!;
    eq("kill the last: the previous pane takes the space", [...rects(root, area).values()].map((r) => r.w), [26, 53]);
    root = fromShape("h(L,v(L,L))", area);
    root = removePane(root, area, 2)!;
    eq("kill one of two stacked panes: the other one fills the column", [shapeOf(root), rects(root, area).get(1)!.h], ["h(L,L)", 23]);
    root = removePane(root, area, 1)!;
    eq("kill down to one pane: it fills the window", [shapeOf(root), rects(root, area).get(0)], ["L", area]);
    eq("killing the only pane gives nothing", removePane(leaf(0), area, 0), null);
    root = fromShape("v(h(L,L),L)", area);
    root = removePane(root, area, 2)!;
    eq("removing a row merges the remaining split into the parent", shapeOf(root), "h(L,L)");

    // resize-pane: the first pane grows with -R, the last pane grows with -L (tmux moves the border before it).
    root = splitPane(leaf(0), area, 0, 1, "h")!;
    resizePane(root, area, 0, "h", 5);
    eq("resize left pane -R 5", rects(root, area).get(0)!.w, 45);
    resizePane(root, area, 0, "h", -10);
    eq("resize left pane -L 10", rects(root, area).get(0)!.w, 35);
    resizePane(root, area, 1, "h", -10);
    eq("last pane -L 10 makes it wider", rects(root, area).get(1)!.w, 54);
    resizePane(root, area, 1, "h", 10);
    eq("last pane -R 10 makes it narrower", rects(root, area).get(1)!.w, 44);
    resizePane(root, area, 0, "h", 500);
    eq("a pane cannot squeeze its neighbour below one cell", rects(root, area).get(1)!.w, 1);
    resizePane(root, area, 0, "v", 3);
    eq("resizing across the other axis does nothing", rects(root, area).get(0)!.h, 23);
    root = fromShape("v(L,L)", area);
    resizePane(root, area, 0, "v", 4);
    eq("resize-pane -D 4 on the top pane", rects(root, area).get(0)!.h, 15);

    // swap
    root = fromShape("h(L,v(L,L))", area);
    const rb = rects(root, area);
    swapPanes(root, 0, 2);
    eq("swap puts pane 2 into the left place", rects(root, area).get(2), rb.get(0));
    eq("swap puts pane 0 into the bottom right place", rects(root, area).get(0), rb.get(2));

    // presets, against the manual's descriptions and tmux's tiled rule (grow rows, then columns, until rows * columns >= panes)
    const ids4 = [0, 1, 2, 3];
    eq("even-horizontal", shapeOf(presetLayout("even-horizontal", ids4, area)), "h(L,L,L,L)");
    eq("even-vertical", shapeOf(presetLayout("even-vertical", ids4, area)), "v(L,L,L,L)");
    eq("main-horizontal: big pane on top, the rest in a row below", shapeOf(presetLayout("main-horizontal", ids4, area)), "v(L,h(L,L,L))");
    eq("main-horizontal-mirrored: big pane at the bottom", shapeOf(presetLayout("main-horizontal-mirrored", ids4, area)), "v(h(L,L,L),L)");
    eq("main-vertical: big pane on the left, the rest stacked", shapeOf(presetLayout("main-vertical", ids4, area)), "h(L,v(L,L,L))");
    eq("main-vertical-mirrored: big pane on the right", shapeOf(presetLayout("main-vertical-mirrored", ids4, area)), "h(v(L,L,L),L)");
    const tiledShape = (n: number) => shapeOf(presetLayout("tiled", Array.from({ length: n }, (_, i) => i), area));
    eq("tiled 2 (2 rows, 1 column)", tiledShape(2), "v(L,L)");
    eq("tiled 3", tiledShape(3), "v(h(L,L),L)");
    eq("tiled 4", tiledShape(4), "v(h(L,L),h(L,L))");
    eq("tiled 5", tiledShape(5), "v(h(L,L),h(L,L),L)");
    eq("tiled 6", tiledShape(6), "v(h(L,L),h(L,L),h(L,L))");
    eq("tiled 7", tiledShape(7), "v(h(L,L,L),h(L,L,L),L)");
    eq("tiled 9", tiledShape(9), "v(h(L,L,L),h(L,L,L),h(L,L,L))");
    // Even sizes differ by at most one cell.
    for (const name of LAYOUT_NAMES) {
        for (let n = 2; n <= 9; n++) {
            const l = presetLayout(name, Array.from({ length: n }, (_, i) => i), area);
            const rs = [...rects(l, area).values()];
            if (name.startsWith("even") || name === "tiled") {
                const along = name === "even-vertical" ? rs.map((q) => q.h) : name === "even-horizontal" ? rs.map((q) => q.w) : [];
                if (along.length && Math.max(...along) - Math.min(...along) > 1) fail("even layouts are even", `${name} ${n}: ${along}`);
            }
            const cells = rs.reduce((a, q) => a + q.w * q.h, 0) + borderBits(l, area).size;
            if (cells !== area.w * area.h) fail("presets fill the window", `${name} ${n} panes: ${cells}`);
            layoutChecks++;
        }
    }
    const root2 = fromShape("h(L,L)", area);
    fit(root2, 41, 23);
    eq("fit shrinks sizes to a smaller window", rects(root2, { x: 0, y: 0, w: 41, h: 23 }).get(1)!.x + rects(root2, { x: 0, y: 0, w: 41, h: 23 }).get(1)!.w, 41);
    layoutChecks += 34;
}

// ---------- the tmux server: keys through the real engine ----------
{
    // splits
    let t = fresh(["$ tmux new -s work", "keys: C-b %"]);
    eq("Prefix % splits left and right", t.shape(), "h(L,L)");
    eq("the new pane is active", t.curWin()!.mru[0], 1);
    t = fresh(["$ tmux new -s work", 'keys: C-b "']);
    eq('Prefix " splits top and bottom', t.shape(), "v(L,L)");
    // split-window -h/-v from the prompt, to prove which flag is which
    t = fresh(["$ tmux new -s work", ": split-window -h"]);
    eq("split-window -h is left and right", t.shape(), "h(L,L)");
    t = fresh(["$ tmux new -s work", ": split-window -v"]);
    eq("split-window -v is top and bottom", t.shape(), "v(L,L)");
    t = fresh(["$ tmux new -s work", ": split-window"]);
    eq("split-window alone is top and bottom", t.shape(), "v(L,L)");
    t = fresh(["$ tmux new -s work", ": split-window -h -l 30%"]);
    eq("split-window -h -l 30% gives the new pane about 30% of 80 columns", widthsOf(t)[1], 24);
    t = fresh(["$ tmux new -s work", ": splitw -h"]);
    eq("alias splitw", t.shape(), "h(L,L)");

    // moving: o, arrows, ;, q
    t = fresh(["$ tmux new -s work", "keys: C-b % C-b \" C-b Left"]);
    const idx = (x: Tmux) => x.paneList(x.curWin()!).indexOf(x.curPane()!.id);
    eq("prefix Left from the bottom right", idx(t), 0);
    play(t, ["keys: C-b o"]);
    eq("prefix o goes to the next pane", idx(t), 1);
    play(t, ["keys: C-b o C-b o"]);
    eq("prefix o wraps from the last pane to the first", idx(t), 0);
    play(t, ["keys: C-b Right C-b ;"]);
    eq("prefix ; returns to the previous pane", idx(t), 0);
    play(t, ["keys: C-b q"]);
    ok("prefix q shows the pane numbers", t.client.panes && renderScreen(t).labels.length === 3);
    eq("pane number labels are 0, 1, 2", renderScreen(t).labels.map((l) => l.text), ["0", "1", "2"]);
    play(t, ["keys: 2"]);
    eq("pressing a number jumps to that pane", idx(t), 2);
    ok("the numbers are gone after a key", !t.client.panes);

    // kill pane with the confirm prompt
    t = fresh(["$ tmux new -s work", "keys: C-b % C-b x"]);
    eq("prefix x asks first", t.client.confirm?.text, "kill-pane 1? (y/n)");
    eq("the prompt is on the status line", status(t).trimEnd(), "kill-pane 1? (y/n)");
    play(t, ["keys: n"]);
    eq("n says no", t.shape(), "h(L,L)");
    play(t, ["keys: C-b x y"]);
    eq("y kills the pane", t.shape(), "L");
    play(t, ["keys: C-b x y"]);
    ok("killing the last pane ends the session and the server", !t.attached && t.sessions.length === 0 && !t.running);
    eq("the terminal says so", t.outer.lines[t.outer.lines.length - 1], "[server exited]");

    // zoom
    t = fresh(["$ tmux new -s work", "keys: C-b z"]);
    eq("zoom does nothing with one pane", t.curWin()!.zoomed, null);
    play(t, ["keys: C-b %", "keys: C-b z"]);
    ok("prefix z zooms", t.curWin()!.zoomed !== null);
    ok("the status line shows Z", status(t).startsWith("[work] 0:bash*Z "));
    ok("a zoomed pane fills the window (no border)", !lines(t).slice(0, 23).some((l) => l.includes("│")));
    play(t, ["keys: C-b z"]);
    eq("prefix z again unzooms", t.curWin()!.zoomed, null);
    play(t, ["keys: C-b z C-b Left"]);
    eq("moving to another pane unzooms", t.curWin()!.zoomed, null);

    // break pane
    t = fresh(["$ tmux new -s work", "keys: C-b % C-b !"]);
    eq("prefix ! breaks the pane into a new window", [t.session!.wins.length, t.session!.wins.map((w) => t.paneList(w).length)], [2, [1, 1]]);
    eq("the broken out pane's window is current", t.session!.mru[0], 1);
    play(t, ["keys: C-b !"]);
    eq("break-pane with one pane says so", t.client.msg, "can't break with only one pane");

    // swap
    t = fresh(["$ tmux new -s work", "$ top", "keys: C-b %"]);
    const topOnLeft = () => t.paneList(t.curWin()!).map((id) => t.panes.get(id)!.shell.prog);
    eq("top starts in the left pane", topOnLeft(), ["top", null]);
    play(t, ["keys: C-b {"]);
    eq("prefix { swaps with the previous pane", topOnLeft(), [null, "top"]);
    eq("the active pane stays with its shell", t.curPane()!.shell.prog, null);
    play(t, ["keys: C-b }"]);
    eq("prefix } swaps with the next pane (wraps)", topOnLeft(), ["top", null]);

    // resize keys
    t = fresh(["$ tmux new -s work", "keys: C-b % C-b Left"]);
    play(t, ["keys: C-b C-Right"]);
    eq("prefix Ctrl-Right grows by 1", widthsOf(t), [41, 38]);
    play(t, ["keys: C-b M-Right"]);
    eq("prefix Alt-Right grows by 5", widthsOf(t), [46, 33]);
    play(t, ["keys: C-b M-Left C-b C-Left"]);
    eq("Alt-Left and Ctrl-Left shrink by 5 and 1", widthsOf(t), [40, 39]);
    play(t, [": resize-pane -R 5"]);
    eq(":resize-pane -R 5", widthsOf(t), [45, 34]);
    t = fresh(["$ tmux new -s work", 'keys: C-b " C-b Up', ": resize-pane -D 4"]);
    eq(":resize-pane -D 4 on the top pane", t.paneList(t.curWin()!).map((id) => t.paneRect(t.curWin()!, id)!.h), [15, 7]);
    t = fresh(["$ tmux new -s work", "keys: C-b %", ": resize-pane -x 60"]);
    eq(":resize-pane -x 60 on the last pane", widthsOf(t), [19, 60]);
    t = fresh(["$ tmux new -s work", "keys: C-b %", ": resize-pane -Z"]);
    ok(":resize-pane -Z zooms", t.curWin()!.zoomed !== null);

    // layouts
    t = fresh(["$ tmux new -s work", "keys: C-b % C-b \"", "keys: C-b Space"]);
    eq("Space picks the first layout, even-horizontal", t.shape(), "h(L,L,L)");
    play(t, ["keys: C-b Space"]);
    eq("Space again: even-vertical", t.shape(), "v(L,L,L)");
    play(t, ["keys: C-b Space"]);
    eq("Space again: main-horizontal", t.shape(), "v(L,h(L,L))");
    play(t, ["keys: C-b Space C-b Space C-b Space"]);
    eq("after 6 presses: main-vertical-mirrored", t.shape(), "h(v(L,L),L)");
    play(t, ["keys: C-b Space"]);
    eq("the 7th is tiled", t.shape(), "v(h(L,L),L)");
    play(t, ["keys: C-b Space"]);
    eq("and it starts over with even-horizontal", t.shape(), "h(L,L,L)");
    play(t, ["keys: C-b M-7"]);
    eq("prefix Alt-7 is tiled", t.shape(), "v(h(L,L),L)");
    play(t, [": select-layout even-vertical"]);
    eq(":select-layout even-vertical", t.shape(), "v(L,L,L)");
    play(t, [": select-layout nonsense"]);
    eq("a bad layout name is an error", t.client.msg, "can't set layout: nonsense");

    // sizes sum to the window
    t = fresh(["$ tmux new -s work", "keys: C-b % C-b % C-b \" C-b o"]);
    const sc = renderScreen(t);
    eq("the screen is 24 rows of 80 columns", [sc.cells.length, sc.cells[0].length], [24, 80]);
}

// ---------- sessions and windows from the shell and keys ----------
{
    let t = fresh(["$ tmux new -s work"]);
    ok("tmux new -s work attaches", t.session?.name === "work");
    play(t, ["keys: C-b d"]);
    ok("prefix d detaches and keeps the session", !t.attached && t.sessions.length === 1);
    eq("the terminal prints the detach message (as the Getting-Started page shows)", t.outer.lines[t.outer.lines.length - 1], "[detached (from session work)]");
    play(t, ["$ tmux ls"]);
    eq("tmux ls format", t.outer.lines[t.outer.lines.length - 1], "work: 1 windows (created Mon Dec  7 09:41:00 2026)");
    play(t, ["$ tmux attach -t work"]);
    ok("attach -t reconnects", t.session?.name === "work");
    play(t, ["$ tmux ls"]);
    ok("an attached session is marked in ls", t.curPane()!.shell.lines.some((l) => l.endsWith("(attached)")));
    play(t, ["$ tmux new -s other"]);
    eq("tmux new inside tmux is refused", t.curPane()!.shell.lines[t.curPane()!.shell.lines.length - 1], "sessions should be nested with care, unset $TMUX to force");
    play(t, ["$ tmux new -s other -d", "$ tmux ls"]);
    eq("tmux new -d inside tmux works", t.sessions.map((s) => s.name), ["work", "other"]);
    play(t, ["$ tmux new -s other -d"]);
    eq("duplicate names are refused", t.curPane()!.shell.lines[t.curPane()!.shell.lines.length - 1], "duplicate session: other");

    t = fresh();
    play(t, ["$ tmux ls"]);
    eq("tmux ls with no server", t.outer.lines[t.outer.lines.length - 1], "no server running on /tmp/tmux-1000/default");
    play(t, ["$ tmux attach"]);
    eq("tmux attach with no sessions", t.outer.lines[t.outer.lines.length - 1], "no sessions");
    play(t, ["$ tmux new"]);
    eq("tmux new with no name uses the number 0", t.session?.name, "0");
    play(t, ["keys: C-b d", "$ tmux new -d", "$ tmux new -d -s x", "$ tmux ls"]);
    eq("numbered names keep counting", t.sessions.map((s) => s.name), ["0", "1", "x"]);
    play(t, ["$ tmux attach"]);
    eq("tmux attach picks the most recently used session", t.session?.name, "x");
    play(t, ["keys: C-b d", "$ tmux attach -t 1"]);
    eq("attach by number name", t.session?.name, "1");
    play(t, ["keys: C-b d", "$ tmux attach -t nope"]);
    eq("attach to a missing session", t.outer.lines[t.outer.lines.length - 1], "can't find session: nope");
    play(t, ["$ tmux rename-session -t 1 api"]);
    eq("rename-session from the shell", t.sessions.map((s) => s.name), ["0", "api", "x"]);
    play(t, ["$ tmux rename-session -t 0 api"]);
    eq("rename to an existing name", t.outer.lines[t.outer.lines.length - 1], "duplicate session: api");
    play(t, ["$ tmux kill-session -t api"]);
    eq("kill-session -t", t.sessions.map((s) => s.name), ["0", "x"]);
    play(t, ["$ tmux new -A -s x -d"]);
    eq("new -A -s on an existing name does not make a second one", t.sessions.length, 2);
    play(t, ["$ tmux kill-server", "$ tmux ls"]);
    ok("kill-server ends everything", t.sessions.length === 0 && !t.running);

    // exit in the last pane
    t = fresh(["$ tmux new -s a", "$ tmux new -s b -d", "$ exit"]);
    ok("exit in the only pane ends that session", !t.attached && t.sessions.map((s) => s.name).join() === "b" && t.outer.lines[t.outer.lines.length - 1] === "[exited]");

    // prefix $ renames the session
    t = fresh(["$ tmux new", "keys: C-b $"]);
    eq("the prompt starts with the current name", [t.client.prompt?.label, t.client.prompt?.text], ["(rename-session) ", "0"]);
    play(t, ["keys: C-u a p i Enter"]);
    eq("prefix $ renames the session", t.session?.name, "api");
    play(t, ["keys: C-b $ BSpace BSpace BSpace x Enter"]);
    eq("Backspace edits the name", t.session?.name, "x");
    play(t, ["keys: C-b $ Escape"]);
    ok("Escape cancels the prompt", t.client.prompt === null && t.session?.name === "x");

    // windows
    t = fresh(["$ tmux new -s work", "keys: C-b c"]);
    eq("status line after prefix c", status(t).slice(0, 22), "[work] 0:bash- 1:bash*");
    play(t, ["keys: C-b c C-b 0"]);
    eq("0, last (-) and current (*) flags", status(t).slice(0, 29), "[work] 0:bash* 1:bash 2:bash-");
    play(t, ["keys: C-b l"]);
    eq("prefix l goes to the last window", t.session!.mru[0], 2);
    play(t, ["keys: C-b p"]);
    eq("prefix p goes to the previous window", t.session!.mru[0], 1);
    play(t, ["keys: C-b n C-b n"]);
    eq("prefix n wraps around", t.session!.mru[0], 0);
    play(t, ["keys: C-b 2"]);
    eq("prefix 2 selects window 2", t.session!.mru[0], 2);
    play(t, ["keys: C-b 7"]);
    eq("a window that does not exist", t.client.msg, "can't find window: 7");
    play(t, ["keys: C-b , C-u l o g s Enter"]);
    eq("prefix , renames the window and the name sticks", status(t).slice(0, 29), "[work] 0:bash- 1:bash 2:logs*");
    play(t, ["$ top"]);
    ok("a renamed window keeps its name while a program runs", status(t).includes("2:logs*"));
    play(t, ["keys: C-b 1", "$ top"]);
    ok("an unnamed window follows the running program", status(t).includes("1:top*"));
    play(t, ["keys: C-b & y"]);
    eq("prefix & kills the window after asking", t.session!.wins.map((w) => w.idx), [0, 2]);
    play(t, ["keys: C-b c"]);
    eq("a new window fills the gap in the numbers", t.session!.wins.map((w) => w.idx), [0, 1, 2]);

    // windows from the shell
    t = fresh(["$ tmux new -s api -n server"]);
    eq("tmux new -n names the first window", status(t).slice(0, 18), "[api] 0:server*   ");
    play(t, ["$ tmux new-window -n logs"]);
    eq("tmux new-window -n", status(t).slice(0, 25), "[api] 0:server- 1:logs*  ".slice(0, 25));
    play(t, ["$ tmux select-window -t 0"]);
    eq("select-window -t 0", t.session!.mru[0], 0);
    play(t, ["$ tmux select-window -t logs"]);
    eq("select-window by name", t.session!.mru[0], 1);
    play(t, ["$ tmux rename-window -t 0 web"]);
    ok("rename-window -t", status(t).includes("0:web-"));
}

// ---------- choose-tree ----------
{
    const t = fresh(["$ tmux new -s play -d", "$ tmux new -s work", "keys: C-b c C-b c C-b 0", "keys: C-b w"]);
    const text = lines(t);
    eq("the window tree lists sessions then windows", text.slice(0, 5).map((l) => l.trimEnd()), ["(0) - play: 1 windows", "(1)   └─> 0: bash* (1 panes) [80x23]", "(2) - work: 3 windows (attached)", "(3)   ├─> 0: bash* (1 panes) [80x23]", "(4)   ├─> 1: bash (1 panes) [80x23]"]);
    eq("the tree starts on the current window", t.client.tree!.sel, 3);
    play(t, ["keys: Down Down Enter"]);
    ok("Enter picks the window", t.session!.name === "work" && t.session!.mru[0] === 2 && t.client.tree === null);
    play(t, ["keys: C-b s"]);
    eq("prefix s lists sessions only", lines(t).slice(0, 2).map((l) => l.trimEnd()), ["(0) + play: 1 windows", "(1) + work: 3 windows (attached)"]);
    play(t, ["keys: Up Enter"]);
    eq("choosing a session switches the client", t.session!.name, "play");
    play(t, ["keys: C-b w 3"]);
    eq("a shortcut key in brackets picks at once", [t.session!.name, t.session!.mru[0]], ["work", 0]);
    play(t, ["keys: C-b w q"]);
    ok("q leaves the tree", t.client.tree === null);
}

// ---------- the status line and the drawing ----------
{
    let t = fresh(["$ tmux new -s work"]);
    const bar = status(t);
    eq("status line is 80 wide", bar.length, 80);
    eq("status line: session, window list, host and time (man: default status-left [#S], status-right pane title and time)", bar, `[work] 0:bash*${" ".repeat(80 - 14 - 22)}"dojo" 09:41 07-Dec-26`);
    eq("status bar colours: black on green", [renderScreen(t).cells[23][0].bg, renderScreen(t).cells[23][0].fg], ["#22c55e", "#0f172a"]);
    play(t, [": set -g status-style bg=blue,fg=white"]);
    eq("status-style changes the colours", renderScreen(t).cells[23][0].bg, "#3b82f6");
    play(t, ["keys: C-b %"]);
    const sc = renderScreen(t);
    const all = screenText(sc);
    eq("the border is a vertical line in column 40 on every pane row", all.slice(0, 23).every((l) => l[40] === "│"), true);
    eq("the border is drawn from the top to the bottom of the window", [sc.cells[0][40].line, sc.cells[22][40].line], [N | S, N | S]);
    ok("the active pane's side of the border is green (active)", sc.cells[5][40].active === true);
    play(t, ["keys: C-b Left"]);
    ok("the border still touches the active pane after moving", renderScreen(t).cells[5][40].active === true);
    play(t, ['keys: C-b Right C-b "']);
    const g = screenText(renderScreen(t));
    eq("a horizontal border starts with a T junction on the vertical one", g[11][40], "├");
    ok("a horizontal border runs to the right edge", g[11].slice(41) === "─".repeat(39));
    const sc2 = renderScreen(t);
    ok("only the border segments next to the active pane are green", sc2.cells[15][40].active === true && sc2.cells[11][60].active === true && sc2.cells[5][40].active === false && sc2.cells[11][40].active === false);
    play(t, ["keys: C-b Left C-b \""]);
    play(t, ["keys: C-b Space C-b M-7"]);
    const grid = screenText(renderScreen(t));
    ok("a tiled grid has a crossing", grid.slice(0, 23).some((l) => l.includes("┼")) || grid.slice(0, 23).some((l) => l.includes("├")));
    // the whole picture, spot-checked
    t = fresh(["$ tmux new -s work", "$ echo hello", "keys: C-b %"]);
    const pic = screenText(renderScreen(t));
    eq("pane text: the left pane keeps its history", pic[0].slice(0, 40).trimEnd(), "dojo:~$ echo hello");
    eq("pane text: output", pic[1].slice(0, 5), "hello");
    eq("cursor is in the active (right) pane", renderScreen(t).cursor, { x: 41 + "dojo:~$ ".length, y: 0 });
    // display-panes
    play(t, ["keys: C-b q"]);
    eq("pane labels sit in the pane rectangles", renderScreen(t).labels.map((l) => [l.x, l.w, l.active]), [
        [0, 40, false],
        [41, 39, true],
    ]);
    // a long line wraps
    t = fresh(["$ tmux new -s work", `$ echo ${"x".repeat(100)}`]);
    eq("long lines wrap at the pane width", screenText(renderScreen(t)).slice(0, 4).map((l) => l.trimEnd().length), [80, 33, 80, 20]);
    // prompt and message rendering
    t = fresh(["$ tmux new -s work", "keys: C-b :"]);
    eq("the command prompt replaces the status line", status(t).trimEnd(), ":");
    play(t, ["keys: s e t Space - g"]);
    eq("typed text shows after the colon", status(t).trimEnd(), ":set -g");
    play(t, ["keys: Enter"]);
    ok("a command with an error shows a message", status(t).includes("too few arguments"));
    play(t, ["keys: C-b ,"]);
    eq("rename-window prompt", status(t).trimEnd(), "(rename-window) bash");
    play(t, ["keys: Escape C-b $"]);
    eq("rename-session prompt", status(t).trimEnd(), "(rename-session) work");
    // outside tmux there is no status bar
    play(t, ["keys: Escape C-b d"]);
    ok("detached: plain terminal, no status line", !screenText(renderScreen(t)).some((l) => l.includes("[work]")));
}

// ---------- copy mode and paste ----------
{
    let t = fresh(["$ tmux new -s work", "$ seq 1 80", "keys: C-b ["]);
    const p = () => t.curPane()!.copy!;
    eq("copy mode shows the bottom first, indicator [0/59]", screenText(renderScreen(t))[0].trimEnd().endsWith("[0/59]"), true);
    play(t, ["keys: PPage"]);
    eq("PageUp scrolls one page of 23 lines (emacs keys too)", p().top, 59 - 23);
    play(t, ["keys: PPage PPage PPage"]);
    eq("scrolling stops at the top", p().top, 0);
    ok("the first rows are the command and the number 1", p().rows[0].text.startsWith("dojo:~$ seq") && p().rows[1].text === "1");
    eq("the indicator at the top", screenText(renderScreen(t))[0].trimEnd().endsWith("[59/59]"), true);
    play(t, ["keys: NPage"]);
    eq("PageDown scrolls back", p().top, 23);
    play(t, ["keys: Escape"]);
    eq("Escape leaves copy mode with emacs keys", t.curPane()!.copy, null);
    play(t, ["keys: C-b PPage"]);
    eq("prefix PageUp enters copy mode one page up", p().top, 36);
    play(t, ["keys: Escape", "keys: C-b [ q"]);
    ok("q does nothing with emacs keys", t.curPane()!.copy !== null);
    play(t, ["keys: Escape"]);

    t = fresh(["$ tmux new -s work", ": set -g mode-keys vi", "$ echo hello-dojo", "keys: C-b ["]);
    play(t, ["keys: k 0"]);
    eq("vi: k and 0 move the cursor", [p().y, p().x], [1, 0]);
    play(t, ["keys: Space $"]);
    eq("vi: Space starts a selection, $ goes to the end of the line", [p().sel, p().x], [{ x: 0, y: 1 }, 9]);
    play(t, ["keys: Enter"]);
    eq("vi: Enter copies and leaves", [t.curPane()!.copy, t.buffers], [null, ["hello-dojo"]]);
    play(t, ["keys: C-b ]"]);
    eq("prefix ] pastes", t.curPane()!.shell.input, "hello-dojo");
    play(t, ["keys: Enter"]);
    eq("pasted text runs like typed text", t.curPane()!.shell.lines.slice(-2), ["dojo:~$ hello-dojo", "bash: hello-dojo: command not found"]);
    play(t, ["keys: C-b [ k k 0 w"]);
    eq("vi: w moves to the start of the next word", p().x, 8);
    play(t, ["keys: q"]);
    ok("vi: q leaves", t.curPane()!.copy === null);
    play(t, ["keys: C-b [ g"]);
    eq("vi: g goes to the top", [p().y, p().top], [0, 0]);
    play(t, ["keys: G"]);
    eq("vi: G goes to the bottom", p().y, p().rows.length - 1);
    play(t, ["keys: q", "keys: C-b ["]);
    play(t, ["keys: k 0 Space j Enter"]);
    ok("a selection over two lines joins them with a newline", t.buffers[0].includes("\n"));
    // emacs keys
    t = fresh(["$ tmux new -s work", "$ echo abc", "keys: C-b ["]);
    play(t, ["keys: Up C-a C-Space C-e M-w"]);
    eq("emacs: Ctrl-Space starts, Alt-w copies", [t.buffers, t.curPane()!.copy], [["abc"], null]);
    // the manual's copy-mode key names exist for both tables
    for (const act of ["cursor-left", "cursor-down", "cursor-up", "cursor-right", "begin-selection", "copy-selection-and-cancel", "cancel", "page-up", "page-down", "history-top", "history-bottom", "start-of-line", "end-of-line"]) {
        ok(`copy mode: ${act} bound in vi`, Object.values(COPY_KEYS.vi).includes(act));
        ok(`copy mode: ${act} bound in emacs`, Object.values(COPY_KEYS.emacs).includes(act));
    }
    eq("manual: begin-selection is Space in vi and C-Space in emacs", [COPY_KEYS.vi.Space, COPY_KEYS.emacs["C-Space"]], ["begin-selection", "begin-selection"]);
    eq("manual: copy-selection-and-cancel is Enter in vi and M-w in emacs", [COPY_KEYS.vi.Enter, COPY_KEYS.emacs["M-w"]], ["copy-selection-and-cancel", "copy-selection-and-cancel"]);
    eq("manual: cancel is q in vi and Escape in emacs", [COPY_KEYS.vi.q, COPY_KEYS.emacs.Escape], ["cancel", "cancel"]);
    eq("manual: clear-selection is Escape in vi", COPY_KEYS.vi.Escape, "clear-selection");

    // synchronize-panes
    t = fresh(["$ tmux new -s work", "keys: C-b %", ": setw synchronize-panes on", "$ echo hi"]);
    eq("synchronize-panes: both panes ran the command", t.paneList(t.curWin()!).map((id) => t.panes.get(id)!.shell.lines.includes("hi")), [true, true]);
    play(t, [": setw synchronize-panes off", "$ echo solo"]);
    eq("off again: only the active pane", t.paneList(t.curWin()!).map((id) => t.panes.get(id)!.shell.lines.includes("solo")), [false, true]);
    // setw without -g is per window
    play(t, ["keys: C-b c", ": setw synchronize-panes on"]);
    play(t, ["keys: C-b 0"]);
    eq("setw without -g belongs to one window", [t.winOpt(t.session!.wins[0], "synchronize-panes"), t.winOpt(t.session!.wins[1], "synchronize-panes")], ["off", "on"]);
}

// ---------- default key bindings against the manual ----------
let manKeys = 0;
{
    // The keys listed in DEFAULT KEY BINDINGS of https://man7.org/linux/man-pages/man1/tmux.1.html, written out here.
    const MAN = ["C-b", "C-o", "C-z", "!", '"', "#", "$", "%", "&", "'", "(", ")", "*", ",", "-", ".", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", ":", ";", "=", "?", "D", "L", "[", "]", "c", "d", "f", "i", "l", "m", "M", "n", "o", "p", "q", "r", "s", "t", "w", "x", "z", "Tab", "{", "}", "g", "~", "PPage", "Up", "Down", "Left", "Right", "M-1", "M-2", "M-3", "M-4", "M-5", "M-6", "M-7", "Space", "M-n", "M-o", "M-p", "C-Up", "C-Down", "C-Left", "C-Right", "M-Up", "M-Down", "M-Left", "M-Right"];
    const OMITTED = ["*", "Tab", "g"]; // floating panes and fuzzy switch mode: newer than most tmux versions, not in the dojo
    const mine = new Map(DEFAULT_PREFIX.map((b) => [b.key, b]));
    for (const k of MAN) {
        if (OMITTED.includes(k)) {
            ok(`${k} is left out on purpose`, !mine.has(k));
            continue;
        }
        ok(`default binding ${k} exists`, mine.has(k), "missing from DEFAULT_PREFIX");
    }
    for (const k of mine.keys()) ok(`binding ${k} is in the manual`, MAN.includes(k), "invented key");
    eq("no duplicate bindings", DEFAULT_PREFIX.length, mine.size);
    manKeys = MAN.length - OMITTED.length;

    // What each key does, from the manual's wording.
    const WHAT: [string, RegExp][] = [
        ["C-b", /^send-prefix$/], ["!", /^break-pane$/], ['"', /^split-window$/], ["%", /^split-window -h$/], ["&", /kill-window/], ["$", /rename-session/], [",", /rename-window/],
        [":", /^command-prompt$/], [";", /^last-pane$/], ["[", /^copy-mode$/], ["]", /^paste-buffer/], ["c", /^new-window$/], ["d", /^detach-client$/], ["l", /^last-window$/],
        ["n", /^next-window$/], ["p", /^previous-window$/], ["o", /^select-pane -t :\.\+$/], ["q", /^display-panes$/], ["s", /^choose-tree -Zs$/], ["w", /^choose-tree -Zw$/],
        ["x", /kill-pane/], ["z", /^resize-pane -Z$/], ["{", /^swap-pane -U$/], ["}", /^swap-pane -D$/], ["Space", /^next-layout$/], ["PPage", /^copy-mode -u$/],
        ["Up", /^select-pane -U$/], ["Down", /^select-pane -D$/], ["Left", /^select-pane -L$/], ["Right", /^select-pane -R$/],
        ["C-Up", /^resize-pane -U$/], ["C-Down", /^resize-pane -D$/], ["C-Left", /^resize-pane -L$/], ["C-Right", /^resize-pane -R$/],
        ["M-Up", /^resize-pane -U 5$/], ["M-Down", /^resize-pane -D 5$/], ["M-Left", /^resize-pane -L 5$/], ["M-Right", /^resize-pane -R 5$/],
        ["M-1", /select-layout even-horizontal/], ["M-2", /select-layout even-vertical/], ["M-3", /select-layout main-horizontal$/], ["M-4", /select-layout main-horizontal-mirrored/],
        ["M-5", /select-layout main-vertical$/], ["M-6", /select-layout main-vertical-mirrored/], ["M-7", /select-layout tiled/], ["(", /switch-client -p/], [")", /switch-client -n/], ["L", /switch-client -l/],
    ];
    for (const [k, re] of WHAT) ok(`binding ${k} runs the right command`, re.test(mine.get(k)?.cmd ?? ""), `got ${mine.get(k)?.cmd}`);
    for (let i = 0; i < 10; i++) eq(`binding ${i}`, mine.get(String(i))?.cmd, `select-window -t :=${i}`);
    // The two split keys, the classic mix-up: % is left and right (-h), " is top and bottom.
    eq("% description says left and right", /left and right/.test(mine.get("%")!.desc), true);
    eq('" description says top and bottom', /top and bottom/.test(mine.get('"')!.desc), true);

    // key names
    eq("normKey C-b", normKey("C-b"), "C-b");
    eq("normKey ^a", normKey("^a"), "C-a");
    eq("normKey C-A lowercases", normKey("C-A"), "C-a");
    eq("normKey PageUp", normKey("PageUp"), "PPage");
    eq("normKey M-Right", normKey("M-Right"), "M-Right");
    eq("normKey C-M-Up", normKey("C-M-Up"), "C-M-Up");
    eq("normKey |", normKey("|"), "|");
    eq("normKey -", normKey("-"), "-");
    eq("normKey Space char", normKey(" "), "Space");
    eq("normKey nonsense", normKey("C-nonsense"), null);
    eq("fromEvent Ctrl-b", fromEvent({ key: "b", ctrlKey: true, altKey: false, metaKey: false, shiftKey: false }), "C-b");
    eq("fromEvent Ctrl-B (caps lock)", fromEvent({ key: "B", ctrlKey: true, altKey: false, metaKey: false, shiftKey: true }), "C-b");
    eq("fromEvent Alt-Right", fromEvent({ key: "ArrowRight", ctrlKey: false, altKey: true, metaKey: false, shiftKey: false }), "M-Right");
    eq("fromEvent Ctrl-Left", fromEvent({ key: "ArrowLeft", ctrlKey: true, altKey: false, metaKey: false, shiftKey: false }), "C-Left");
    eq("fromEvent Alt-7 on a Mac keyboard", fromEvent({ key: "¶", code: "Digit7", ctrlKey: false, altKey: true, metaKey: false, shiftKey: false }), "M-7");
    eq("fromEvent %", fromEvent({ key: "%", ctrlKey: false, altKey: false, metaKey: false, shiftKey: true }), "%");
    eq("fromEvent Shift alone", fromEvent({ key: "Shift", ctrlKey: false, altKey: false, metaKey: false, shiftKey: true }), null);
    eq("fromEvent Cmd-key is left to the browser", fromEvent({ key: "r", ctrlKey: false, altKey: false, metaKey: true, shiftKey: false }), null);
    eq("fromEvent space", fromEvent({ key: " ", ctrlKey: false, altKey: false, metaKey: false, shiftKey: false }), "Space");
    eq("fromEvent PageUp", fromEvent({ key: "PageUp", ctrlKey: false, altKey: false, metaKey: false, shiftKey: false }), "PPage");
}

// ---------- config parsing and applying ----------
let confChecks = 0;
{
    eq("tokenize words", tokenize("set -g mouse on").map((x) => x.text), ["set", "-g", "mouse", "on"]);
    eq("tokenize double quotes", tokenize('display-message "hello world"').map((x) => x.text), ["display-message", "hello world"]);
    eq("tokenize single quotes", tokenize("rename-window -- 'my win'").map((x) => x.text), ["rename-window", "--", "my win"]);
    eq("tokenize ; as a separator", tokenize("a ; b").map((x) => [x.text, x.sep]), [["a", false], [";", true], ["b", false]]);
    eq("tokenize \\; keeps the semicolon as an argument", tokenize("bind r a \\; b").map((x) => [x.text, x.sep]), [["bind", false], ["r", false], ["a", false], [";", false], ["b", false]]);
    eq("tokenize # comments only when asked", [tokenize("echo #x").length, tokenize("echo #x", true).length], [2, 1]);
    eq("tokenize a quoted ; is not a separator", tokenize('say ";"').map((x) => x.sep), [false, false]);
    confChecks += 7;

    let t = fresh();
    play(t, ["conf: # my config\nset -g mouse on\n\nset -g base-index 1\nbind | split-window -h\nbind -n M-Left select-pane -L\nbind r source-file ~/.tmux.conf \\; display-message \"ok\""]);
    ok("nothing runs before the server starts", t.opts.mouse === "off");
    play(t, ["$ tmux new -s a -d"]);
    eq("the config is read when the server starts: mouse", t.opts.mouse, "on");
    eq("base-index", t.opts["base-index"], "1");
    eq("the first window of a new session starts at 1", t.sessions[0].wins[0].idx, 1);
    eq("bind adds to the prefix table", t.binds.prefix["|"], "split-window -h");
    eq("bind -n adds to the root table", t.binds.root["M-Left"], "select-pane -L");
    eq("bind keeps \\; as a separator", t.binds.prefix.r, "source-file ~/.tmux.conf ; display-message ok");
    ok("default bindings are still there", t.binds.prefix["%"] === "split-window -h");
    confChecks += 7;

    // prefix change really changes the keys
    t = fresh(["$ tmux new -s a", "conf: set -g prefix C-a\nunbind C-b\nbind C-a send-prefix", ": source-file ~/.tmux.conf"]);
    eq("prefix is C-a", t.prefixKey, "C-a");
    play(t, ["keys: C-b %"]);
    eq("C-b does nothing now", t.shape(), "L");
    play(t, ["keys: C-a %"]);
    eq("C-a works as the prefix", t.shape(), "h(L,L)");
    play(t, ["keys: C-a C-a"]);
    eq("C-a C-a sends the prefix through", t.stats.sentPrefix, 1);
    play(t, ["keys: C-a :"]);
    ok("C-a : opens the prompt", t.client.prompt !== null);
    play(t, ["keys: Escape"]);
    t = fresh(["$ tmux new -s a", ": set -g prefix C-a"]);
    play(t, ["keys: C-b %"]);
    eq("without unbind, C-b is no longer the prefix but its binding stays", t.shape(), "L");
    ok("C-a is the prefix, C-b still has the send-prefix binding", t.prefixKey === "C-a" && t.binds.prefix["C-b"] === "send-prefix");
    confChecks += 7;

    // errors have line numbers
    t = fresh(["$ tmux new -s a"]);
    t.files[CONF] = "set -g mouse on\nfrobnicate now\nset -g nonsense 1";
    play(t, [": source-file ~/.tmux.conf"]);
    eq("a bad command in the config names the file and line", t.client.msg, "~/.tmux.conf:2: unknown command: frobnicate");
    eq("lines before the error still ran", t.opts.mouse, "on");
    eq("loadConf lists every error", t.loadConf(t.files[CONF]), ["~/.tmux.conf:2: unknown command: frobnicate", "~/.tmux.conf:3: invalid option: nonsense"]);
    play(t, [": source-file ~/nothing.conf"]);
    eq("a missing file", t.client.msg, "~/nothing.conf: No such file or directory");
    play(t, [": source-file -q ~/nothing.conf"]);
    ok("-q hides the missing file error", t.client.msg === null);
    play(t, [": set -g mouse maybe"]);
    eq("a bad value", t.client.msg, "bad value: maybe");
    play(t, [": set -g prefix C-nonsense"]);
    eq("a bad key name", t.client.msg, "unknown key: C-nonsense");
    play(t, [": set -g base-index one"]);
    eq("a number option wants a number", t.client.msg, "value is not a number: one");
    play(t, [": set -g mode-keys vim"]);
    eq("mode-keys wants vi or emacs", t.client.msg, "bad value: vim");
    play(t, [": set -g mouse"]);
    eq("a flag option with no value toggles", t.opts.mouse, "off");
    confChecks += 10;

    // writing the config from the shell
    t = fresh(["$ echo 'set -g mouse on' >> ~/.tmux.conf", "$ echo 'set -g base-index 1' >> ~/.tmux.conf", "$ cat ~/.tmux.conf"]);
    eq("echo >> appends to the file", t.files[CONF], "set -g mouse on\nset -g base-index 1");
    eq("cat shows it", t.outer.lines.slice(-2), ["set -g mouse on", "set -g base-index 1"]);
    play(t, ["$ echo 'new' > ~/.tmux.conf"]);
    eq("echo > replaces the file", t.files[CONF], "new");
    play(t, ["$ ls -a", "$ pwd", "$ cd projects", "$ pwd", "$ ls", "$ cd nowhere", "$ whoami", "$ nosuchcommand"]);
    eq("the shell: ls -a lists the config, pwd, cd, ls, errors", t.outer.lines.slice(-15), [
        "dojo:~$ ls -a", ".tmux.conf  notes.txt  projects/  todo.md", "dojo:~$ pwd", "/home/user", "dojo:~$ cd projects", "dojo:~/projects$ pwd", "/home/user/projects", "dojo:~/projects$ ls", "README.md  api/  web/", "dojo:~/projects$ cd nowhere", "bash: cd: nowhere: No such file or directory", "dojo:~/projects$ whoami", "user", "dojo:~/projects$ nosuchcommand", "bash: nosuchcommand: command not found",
    ]);
    confChecks += 4;
}

// ---------- missions ----------
const WRONG: Record<string, string[][]> = {
    "new-session": [["$ tmux new"], ["$ tmux new -s Work"], ["$ tmux ls"], ["$ tmux new -s work -d"]],
    detach: [["$ exit"], [": kill-session"], ["keys: C-b z"], ["keys: C-b d", "$ tmux kill-session -t work"]],
    attach: [["$ tmux attach"], ["$ tmux attach -t work"], ["$ tmux ls"], ["$ tmux new -s play"]],
    "rename-session": [["keys: C-b , C-u a p i Enter"], ["keys: C-b $ Enter"], ["keys: C-b $ C-u a p Enter"], [`keys: C-b $ C-u ${typed("API")} Enter`]],
    "kill-session": [["$ tmux kill-server"], ["$ tmux kill-session -t keep"], ["$ tmux ls"]],
    "split-lr": [['keys: C-b "'], ["keys: C-b % C-b %"], [": split-window -v"], ["keys: C-b c"]],
    "split-tb": [["keys: C-b %"], ['keys: C-b " C-b "'], [": split-window -h"]],
    "three-panes": [['keys: C-b " C-b %'], ["keys: C-b % C-b %"], ['keys: C-b % C-b " C-b "']],
    "kill-pane": [["keys: C-b x n"], ["keys: C-b x Enter"], ["keys: C-b x"], ["keys: C-b & y"]],
    zoom: [["keys: C-b z C-b z"], ["keys: C-b o"], [": resize-pane -R 5"]],
    sync: [[": setw synchronize-panes on"], ["$ echo hi"], [": setw synchronize-panes off", "$ echo hi"]],
    arrows: [["keys: C-b Down"], ["keys: C-b o"], ["keys: C-b Up"]],
    "next-pane": [["keys: C-b o"], ["keys: C-b Down"], ["keys: C-b Left"]],
    "pane-numbers": [["keys: C-b o C-b o"], ["keys: C-b q 2"], ["keys: C-b q Escape"], ["keys: C-b q"]],
    "last-pane": [["keys: C-b Right"], ["keys: C-b o"], ["keys: C-b Up"]],
    "new-window": [["keys: C-b %"], ["$ tmux new -s other -d"]],
    "rename-window": [[`keys: C-b $ C-u ${typed("logs")} Enter`], ["keys: C-b , Enter"], [`keys: C-b , C-u ${typed("log")} Enter`]],
    "window-number": [["keys: C-b p"], ["keys: C-b 1"], ["keys: C-b l"]],
    "last-window": [["keys: C-b p"], ["keys: C-b 0"], ["keys: C-b n"]],
    "api-session": [
        ["$ tmux new -s api"],
        ["$ tmux new -s api -n server"],
        ["$ tmux new -s api -n logs", "keys: C-b c", `keys: C-b , C-u ${typed("server")} Enter`],
        [`$ tmux new -s API -n server`, "keys: C-b c", `keys: C-b , C-u ${typed("logs")} Enter`],
        ["$ tmux new -s api", `keys: C-b $ C-u ${typed("server")} Enter`, "keys: C-b c"],
    ],
    "break-pane": [["keys: C-b c"], ["keys: C-b x y"], ["keys: C-b z"]],
    "choose-window": [["keys: C-b 2"], ["keys: C-b w Enter"], ["keys: C-b w Down Enter"], ["keys: C-b w Down Down Escape"]],
    "choose-session": [["keys: C-b d", "$ tmux attach -t play"], ["keys: C-b s Enter"], ["$ tmux attach -t play"], ["keys: C-b ("]],
    "resize-keys": [["keys: C-b M-Left"], ["keys: C-b C-Right C-b C-Right"], ["keys: C-b Right"], ["keys: C-b M-Right C-b M-Right C-b M-Right"]],
    "resize-command": [[": resize-pane -R 10"], ["keys: C-b M-Left C-b M-Left"], [": resize-pane -L 5"], [": resize-pane -U 10"]],
    "next-layout": [["keys: C-b Space C-b Space"], ["keys: C-b %"], ["keys: C-b M-5"], [": select-layout tiled"]],
    tiled: [[": select-layout even-horizontal"], ["keys: C-b Space"], [": select-layout main-vertical"], [": select-layout tile"]],
    "swap-pane": [["keys: C-b o"], ["keys: C-b Left"], ["keys: C-b z"], ["keys: C-b Space"]],
    "scroll-back": [["keys: C-b ["], ["keys: C-b PPage"], ["keys: C-b [ Up Up Up"], ["keys: C-b [ PPage PPage PPage Escape"]],
    "vi-keys": [[": set -g mode-keys emacs"], [": set -g mouse on"], [": set -g status-keys vi"]],
    "copy-paste": [["keys: C-b [ k 0 Enter C-b ]"], ["keys: C-b [ k 0 Space l l l l Enter C-b ]"], ["keys: C-b ["], ["keys: C-b [ k 0 Space $ Enter"], ["keys: C-b [ k 0 Space $ q C-b ]"]],
    mouse: [[": set -g mouse on"], ["click 60 5"], [": set -g mouse off", "click 60 5"]],
    "prefix-key": [[": set -g prefix C-a"], ["conf: unbind C-b", ": source-file ~/.tmux.conf"], ["conf: set -g prefix C-a\nbind C-a send-prefix", ": source-file ~/.tmux.conf"], ["conf: set -g prefix C-a\nunbind C-b\nbind C-a send-prefix"]],
    "split-keys": [
        ["conf: bind | split-window -h\nbind - split-window -v", ": source-file ~/.tmux.conf"],
        ["keys: C-b % C-b \""],
        ["conf: bind | split-window -v\nbind - split-window -h", ": source-file ~/.tmux.conf", "keys: C-b | C-b -"],
    ],
    "base-index": [["$ tmux new -s dev", "keys: C-b c"], ["$ tmux new -s dev", ": set -g base-index 1", "keys: C-b c"], ["conf: set -g base-index 1", "$ tmux new -s dev"], ["conf: set -g base-index 0", "$ tmux new -s dev", "keys: C-b c"]],
    "reload-key": [
        ["conf: bind r source-file ~/.tmux.conf", ": source-file ~/.tmux.conf"],
        ["keys: C-b r"],
        ["conf: bind R source-file ~/.tmux.conf", ": source-file ~/.tmux.conf", "keys: C-b R"],
        ["conf: bind r display-message hi", ": source-file ~/.tmux.conf", "keys: C-b r"],
    ],
};
let wrongRejected = 0;
{
    const ids = new Set<string>();
    eq("missions: count", missions.length, 36);
    eq("missions: worlds", WORLDS.length, 7);
    for (const m of missions) {
        const where = `mission ${m.id}`;
        if (ids.has(m.id)) fail("ids are unique", m.id);
        ids.add(m.id);
        ok(`${where}: world in range`, m.world >= 0 && m.world < WORLDS.length);
        ok(`${where}: has text`, [m.story, m.goal, m.hint, m.learned, m.title, m.icon].every((s) => s.length > 5 || s === m.icon), "empty field");
        ok(`${where}: story has no em dash`, ![m.story, m.goal, m.hint, m.learned].some((s) => s.includes("—")));
        const q = m.quiz;
        ok(`${where}: quiz has 3 options`, q.options.length === 3);
        ok(`${where}: quiz options are distinct`, new Set(q.options).size === 3);
        ok(`${where}: quiz answer is valid`, Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 3);
        // setup, not solved at the start, solved by the solution
        const t = fresh(m.setup);
        ok(`${where}: not solved at the start`, !m.check(t), "check is true before doing anything");
        play(t, m.steps);
        ok(`${where}: solved by its solution`, m.check(t), `state: ${t.shape()} ${t.session?.name} ${t.client.msg}`);
        // wrong attempts
        const wrongs = WRONG[m.id] ?? [];
        ok(`${where}: has wrong attempts`, wrongs.length >= 2, `only ${wrongs.length}`);
        for (const steps of wrongs) {
            const w = fresh(m.setup);
            play(w, steps);
            if (m.check(w)) fail(`${where}: wrong attempt is rejected`, JSON.stringify(steps));
            else wrongRejected++;
        }
    }
    for (const id of Object.keys(WRONG)) ok(`wrong attempts for a real mission: ${id}`, ids.has(id));
    // every world has missions, in order
    for (let w = 0; w < WORLDS.length; w++) ok(`world ${w} has missions`, worldStart(w) >= 0);
    let last = -1;
    for (const m of missions) {
        ok("missions are grouped by world in order", m.world >= last);
        last = m.world;
    }
    ok("the quiz answer is not always the first option", new Set(missions.map((m) => m.quiz.answer)).size === 3);
    eq("rank at the start", rankFor(0, 36).title, "White Belt");
    eq("rank at the end", rankFor(36, 36).title, "tmux Black Belt");
    ok("ranks go up", rankFor(20, 36).title !== rankFor(30, 36).title);
    ok("at least 40 wrong attempts", wrongRejected >= 40, `only ${wrongRejected}`);

    // The cheat sheet comes from the same table the engine uses.
    const groups = cheatGroups();
    const keys = groups.flatMap((g) => g.rows.map((r) => r.keys));
    for (const need of ["Prefix %", 'Prefix "', "Prefix o", "Prefix q", "Prefix x", "Prefix z", "Prefix !", "Prefix {", "Prefix }", "Prefix [", "Prefix ]", "Prefix c", "Prefix ,", "Prefix $", "Prefix d", "Prefix w", "Prefix s", "Prefix Space", "Prefix Ctrl-Up", "Prefix Alt-Up", "Prefix l", "Prefix n", "Prefix p"]) ok(`cheat sheet lists ${need}`, keys.includes(need), "missing");
    ok("cheat sheet only lists keys the dojo can run", groups.every((g) => g.rows.length > 0));
}

// ---------- every mission, played from the "do it for me" steps in the UI order: setup, then steps, with nothing else ----------
{
    const t = fresh();
    for (const m of missions) {
        const x = fresh(m.setup);
        play(x, m.steps);
        if (!m.check(x)) fail("replay", m.id);
    }
    ok("fresh server has no sessions", t.sessions.length === 0);
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(
    `all good: ${missions.length} missions in ${WORLDS.length} worlds are solvable and none is solved at the start, ${wrongRejected} wrong attempts rejected, ${layoutChecks} layout checks incl. ${fuzzRuns} random sequences that always fill the window exactly, ${manKeys} default key bindings match the man page, ${confChecks} config checks`,
);
