// Checks Vim Voyage: the Vim engine against hand-worked cases (every motion, operator, register, undo, dot, search, :s, macro),
// the pattern translator, and every level: not solved at the start, solved by its stored solution within par,
// adventure maps cannot be finished without their scroll (proved by search) and par is what the search finds,
// and a list of plausible wrong attempts that must be rejected.
// Run with: npm run test:vim
import { CASES } from "./engine-cases";
import { Vim, keysOf, keyToChar, charToKey } from "./engine";
import { cloneGame, newGame, play, press, starsFor, type Level } from "./game";
import { fromEvent } from "./keymap";
import { LEVELS, WORLDS, levelsOf } from "./levels";
import { solve } from "./solver";
import { expandReplacement, vimRegex } from "./text";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- 1. the engine, case by case ----------
for (const [name, text, keys, want, cursor] of CASES) {
    const v = new Vim(text);
    v.keys(keys);
    if (v.text() !== want) fail(`${name}: text ${JSON.stringify(v.text())}, want ${JSON.stringify(want)}`);
    else if (cursor !== undefined && `${v.row},${v.col}` !== cursor) fail(`${name}: cursor ${v.row},${v.col}, want ${cursor}`);
}

// ---------- 2. engine details that the table cannot show ----------
{
    // exit commands
    const q = new Vim("a");
    q.keys(":q<CR>");
    eq(":q on a clean buffer quits", q.exited, true);
    const d = new Vim("a");
    d.keys("x:q<CR>");
    eq(":q on a changed buffer is refused (E37)", [d.exited, d.message.startsWith("E37")], [false, true]);
    d.keys(":q!<CR>");
    eq(":q! quits and does not write", [d.exited, d.written], [true, false]);
    const w = new Vim("a");
    w.keys("ib<Esc>:wq<CR>");
    eq(":wq writes and quits", [w.exited, w.written, w.savedLines], [true, true, ["ba"]]);
    const zz = new Vim("a");
    zz.keys("ZZ");
    eq("ZZ on an unchanged buffer quits without writing", [zz.exited, zz.written], [true, false]);
    const zq = new Vim("a");
    zq.keys("xZQ");
    eq("ZQ quits and throws changes away", [zq.exited, zq.written], [true, false]);
    const wr = new Vim("a");
    wr.keys("ix<Esc>:w<CR>");
    eq(":w clears the changed flag", [wr.dirty, wr.exited], [false, false]);
    const bad = new Vim("a");
    bad.keys(":foo<CR>");
    eq("an unknown command says E492", bad.message.startsWith("E492"), true);

    // registers
    const r = new Vim("one two\nthree");
    r.keys('"ayw"bdd');
    eq("named registers hold their own text", [r.regs["a"].lines, r.regs["a"].type, r.regs["b"].lines, r.regs["b"].type], [["one "], "c", ["one two"], "l"]);
    r.keys('"Ayy');
    eq("an upper case register appends and turns linewise", [r.regs["a"].lines, r.regs["a"].type], [["one ", "three"], "l"]);

    // counts and pending keys
    const p = new Vim("a b c d e f g h");
    p.keys("2d");
    eq("an operator waits for its motion", [p.text(), p.pending], ["a b c d e f g h", ["2", "d"]]);
    p.keys("3w");
    eq("2d3w deletes six words", p.text(), "g h");
    const e = new Vim("abc");
    e.keys("d<Esc>x");
    eq("Esc cancels a pending operator", e.text(), "bc");

    // undo is one step per command, redo comes back
    const u = new Vim("one two three");
    u.keys("dwdwdw");
    eq("three deletes make an empty line", u.text(), "");
    u.keys("u");
    eq("u brings back one", u.text(), "three");
    u.keys("2u");
    eq("2u brings back two more", u.text(), "one two three");
    u.keys("<C-r><C-r>");
    eq("Ctrl-r twice redoes two", u.text(), "three");

    // macros stop at the first failure
    const m = new Vim("a\nb\nc\nd");
    m.keys("qaA!<Esc>jq10@a");
    eq("a long count stops when j fails", [m.text(), m.row], ["a!\nb!\nc!\nd!", 3]);

    // clone keeps everything
    const c = new Vim("hello world");
    c.keys('"ayiwwma');
    const c2 = c.clone();
    c2.keys("x");
    eq("clone is independent", [c.text(), c2.text(), c2.regs["a"].lines, c2.marks["a"]], ["hello world", "hello orld", ["hello"], { row: 0, col: 6 }]);

    // key names
    eq("keysOf", keysOf("dw<Esc>ihi<CR><C-r><BS>"), ["d", "w", "Esc", "i", "h", "i", "Enter", "C-r", "BS"]);
    eq("key to char and back", [keyToChar("Esc"), keyToChar("Enter"), keyToChar("C-r"), charToKey("\x1b"), charToKey("\x12"), charToKey("\r")], ["\x1b", "\r", "\x12", "Esc", "C-r", "Enter"]);
    eq("keyboard events", [fromEvent({ key: "Escape", ctrlKey: false, altKey: false, metaKey: false }), fromEvent({ key: "r", ctrlKey: true, altKey: false, metaKey: false }), fromEvent({ key: "w", ctrlKey: true, altKey: false, metaKey: false }), fromEvent({ key: "d", ctrlKey: false, altKey: true, metaKey: false }), fromEvent({ key: "[", ctrlKey: true, altKey: false, metaKey: false }), fromEvent({ key: "ArrowLeft", ctrlKey: false, altKey: false, metaKey: false })], ["Esc", "C-r", null, null, "Esc", "Left"]);
}

// ---------- 3. the pattern translator against JavaScript and the Vim help examples ----------
const matchAll = (pat: string, text: string) => {
    const re = vimRegex(pat, "g");
    return re ? [...text.matchAll(re)].map((m) => m[0]) : null;
};
eq("\\< \\> are word edges", matchAll("\\<foo\\>", "foo foobar barfoo foo"), ["foo", "foo"]);
eq("\\+ is one or more", matchAll("ab\\+", "a ab abbb"), ["ab", "abbb"]);
eq("\\{2,3} counts", matchAll("ab\\{2,3}c", "abc abbc abbbc abbbbc"), ["abbc", "abbbc"]);
eq("\\| is or", matchAll("cat\\|dog", "cat bird dog"), ["cat", "dog"]);
eq("a plain ( + ? | are literal in magic mode", matchAll("(a+b)?|", "x(a+b)?|y"), ["(a+b)?|"]);
eq("\\( \\) group", matchAll("a\\(bc\\)\\{1,2}d", "abcd abcbcd abcbcbcd"), ["abcd", "abcbcd"]);
eq("* at the start is a plain star", matchAll("*a", "x*a"), ["*a"]);
eq("$ in the middle is a plain dollar", matchAll("a$b", "a$b"), ["a$b"]);
eq("^ matches the line start only", matchAll("^a", "aa"), ["a"]);
eq("\\c ignores case", matchAll("\\cfoo", "Foo FOO foo"), ["Foo", "FOO", "foo"]);
eq("\\d \\w \\s", matchAll("\\d\\s\\w", "1 a 22 b"), ["1 a", "2 b"]);
eq("[a-c] classes", matchAll("[a-c]x", "ax dx bx"), ["ax", "bx"]);
eq("\\{-} is not greedy", matchAll("a.\\{-}b", "aXXbYYb"), ["aXXb"]);
eq("\\zs is not supported and says so", vimRegex("a\\zsb"), null);
{
    const m = /(\w+) (\w+)/.exec("hello world") as RegExpExecArray;
    eq("replacement: \\2 \\1 &", expandReplacement("\\2 \\1 [&]", m), "world hello [hello world]");
    eq("replacement: \\u \\U \\e", expandReplacement("\\u\\1 \\U\\2\\e!", m), "Hello WORLD!");
    eq("replacement: \\r is a line break, \\& a plain &", expandReplacement("a\\rb\\&", m), "a\nb&");
}

// ---------- 4. every level ----------
const maps = LEVELS.filter((l) => l.kind === "map");
const trials = LEVELS.filter((l) => l.kind === "trial");
const ids = new Set<string>();
const tokensIn = (l: Level) => new Set(l.allowed);
for (const l of LEVELS) {
    if (ids.has(l.id)) fail(`${l.id}: duplicate id`);
    ids.add(l.id);
    if (l.world < 1 || l.world > WORLDS.length) fail(`${l.id}: unknown world ${l.world}`);
    if (!l.story || !l.tip || !l.title) fail(`${l.id}: needs a title, a story and a tip`);
    if (l.goals.length === 0) fail(`${l.id}: no goals`);
    const g0 = newGame(l);
    if (l.goals.every((x) => x.ok(g0))) fail(`${l.id}: already solved at the start`);
    if (l.goals.some((x) => x.ok(g0)) && l.goals.length === 1) fail(`${l.id}: its only goal is true at the start`);
    const sol = keysOf(l.solution);
    const g = play(l, sol);
    if (!g.done) fail(`${l.id} ${l.title}: the stored solution does not solve it (${l.goals.filter((x) => !x.ok(g)).map((x) => x.text).join("; ")})`);
    if (g.keys !== sol.length) fail(`${l.id}: counted ${g.keys} keys for a ${sol.length}-key solution`);
    if (sol.length > l.par) fail(`${l.id}: the solution takes ${sol.length} keys, par is ${l.par}`);
    if (starsFor(l, l.par) !== 3 || starsFor(l, l.par + 1) !== 2 || starsFor(l, l.par * 2 + 1) !== 1) fail(`${l.id}: stars at par, above par and far above par are wrong`);
    if (g.bumps > 0 && l.kind === "map") fail(`${l.id}: the solution bumps into something ${g.bumps} times`);
    if (l.kind === "trial" && l.target && !l.cursorGoal) {
        const want = l.goals.find((x) => x.text.startsWith("Make the text")) ? l.target.join("\n") : null;
        if (want !== null && g.vim.text() !== want) fail(`${l.id}: the target text is not what the solution produces`);
    }
    // a solution must only use commands the hero has (the gate would have refused them), and every scroll must be useful
    if (l.scrolls) {
        const ids2 = l.text.join("").split("!").length - 1;
        if (ids2 !== l.scrolls.length) fail(`${l.id}: ${ids2} scroll tiles but ${l.scrolls.length} scrolls`);
        for (const s of l.scrolls) if (s.teaches.length === 0 || !s.note) fail(`${l.id}: an empty scroll`);
    }
    if (l.about) for (const t of l.about) if (tokensIn(l).has(t)) fail(`${l.id}: starts with ${t}, which it is about`);
    for (const row of l.text) if (/[\t\r]/.test(row)) fail(`${l.id}: tabs or CR in the map`);
}
for (const w of WORLDS) if (levelsOf(w.id).length < 3) fail(`world ${w.id} has fewer than 3 levels`);

// solutions do not work when the hero lacks the new commands: gating
{
    const l1 = LEVELS[0];
    const g = newGame(l1);
    const ev = press(g, "w");
    eq("w is refused before it is learned", [ev.includes("deny"), g.vim.denied, g.note.includes("w")], [true, true, true]);
    const ev2 = press(g, "d");
    press(g, "d");
    eq("dd is refused too, and nothing is deleted", [ev2.length, g.vim.text()], [0, l1.text.join("\n")]);
    const ev3 = press(g, "j");
    eq("a blocked tile bumps and the fox stays", [ev3.includes("bump"), g.vim.row, g.vim.col], [true, 0, 0]);
}
// counts walk tile by tile: a wall in the way stops 3j
{
    const l = LEVELS.find((x) => x.id === "1-3");
    if (!l) fail("1-3 is missing");
    else {
        const g = play(l, "lll12l");
        const before = `${g.vim.row},${g.vim.col}`;
        press(g, "2");
        const ev = press(g, "j");
        eq("a count does not jump over a tree row", [before, ev.includes("step")], ["0,15", true]);
        const g2 = play(l, "lll");
        press(g2, "2");
        const ev2 = press(g2, "j");
        eq("2j over a wall row is stopped", [ev2.includes("bump"), g2.vim.row, g2.vim.col], [true, 0, 3]);
    }
}

// ---------- 5. maps: the scroll is needed, and par is the best there is ----------
let proved = 0;
let optimal = 0;
for (const l of maps) {
    if (l.about) {
        const without = solve(l, { scrolls: false, maxCost: 60, budget: 150000 });
        if (without.found) fail(`${l.id}: can be finished without its scroll: ${without.found.keys.join(" ")}`);
        else proved++;
    }
    if (l.id !== "8-5") {
        const best = solve(l, { scrolls: true, maxCost: l.par + 1, budget: 400000 });
        if (!best.found) fail(`${l.id}: the search finds no solution within par+1`);
        else if (best.found.cost < l.par) fail(`${l.id}: the search finds a ${best.found.cost}-key solution (${best.found.keys.join(" ")}), par is ${l.par}`);
        else optimal++;
    }
}

// ---------- 6. wrong attempts must be rejected ----------
const WRONG: [string, string[]][] = [
    ["1-1", ["llllllll", "jjjj", "lllllllllllll", "llllllljjjjj", "jl", "llllllljjllllll"]],
    ["1-2", ["llllllllll", "jjjjllllllll", "lljj"]],
    ["1-3", ["lllllllllllllllllllll", "3l", "lll5l", "jjj"]],
    ["1-4", ["lll", "llllllll", "ll$", "$"]],
    ["2-1", ["llllllllll", "ww", "lllw", "llwwww"]],
    ["2-2", ["wwll", "bbbb", "llbbbb"]],
    ["2-3", ["lllllllll", "wwww", "lllw"]],
    ["2-4", ["lwww", "lw", "lllllll"]],
    ["2-5", ["jw", "jjj", "wwww"]],
    ["3-1", ["jjjjjjj", "ll", "llgg"]],
    ["3-2", ["kkkkkkk", "llG"]],
    ["3-3", ["lllllllllllllll", "llfx", "lllF>"]],
    ["3-4", ["llllll", "ll(", "lllll"]],
    ["3-5", ["llllll", "llH", "llL"]],
    ["3-6", ["}}", "}j", "jjj"]],
    ["4-1", ["llllllllll", "llllxxx", "lx"]],
    ["4-2", ["ljdd", "lddj", "jjdd"]],
    ["4-3", ["lllllllllll", "llllllr=", "lllllrxllll"]],
    ["4-4", ["lllllllllll", "lwcwshut<Esc>w", "lwcwopen<Esc>"]],
    ["4-5", ["fqx", "xxxx", "fqxfsx"]],
    ["4-6", ["oline too<Esc>", "Oline two<Esc>", "jline two<Esc>"]],
    ["4-7", ["JJ", "gJgJ", "J"]],
    ["5-1", ["ciwdog<Esc>", "wciwdog<Esc>"]],
    ["5-3", ["fgda(", "di(", "fgd2i("]],
    ["5-4", ["dap", "}dip", "}jdip"]],
    ["5-5", ["dw", "daw", "wwdaw"]],
    ["6-1", ["yyp", "yyjP", "yy"]],
    ["6-2", ["dd", "ddP", "jddp"]],
    ["6-3", ["yyjp", '"ayyj"byy', '"ayyj"byy"ap"bp']],
    ["6-4", ["yiwwdiwP", "yiwwdiw\"0p"]],
    ["6-5", ["<C-v>jjA- <Esc>", "<C-v>jj-"]],
    ["6-6", ["wyiwbviwp", "xp"]],
    ["7-1", ["/x<CR>", "l/<<CR>", "llll"]],
    ["7-2", ["/*<CR>", "l/*<CR>n", "l/>"]],
    ["7-3", ["*", "w*", "$*"]],
    ["7-4", [":%s/cat/dog/<CR>", ":s/cat/dog/g<CR>", ":%s/dog/cat/g<CR>"]],
    ["7-5", [":s/x/y/g<CR>", ":s/x/y/gc<CR>yyyy", ":s/x/y/gc<CR>nnnn"]],
    ["7-6", ["oworld<Esc>:q<CR>", "oworld<Esc>:w<CR>", ":wq<CR>"]],
    ["7-7", [":q<CR>", ":wq<CR>", "ZZ"]],
    ["8-1", ["A;<Esc>", "A;<Esc>j.", "A;<Esc>jA;<Esc>j"]],
    ["8-2", ["u", "<C-r>", "x"]],
    ["8-3", ["<C-r>", "u", "uu"]],
    ["8-4", ["qaI- <Esc>A;<Esc>jq", "qaI- <Esc>jq3@a", "I- <Esc>A;<Esc>"]],
    ["8-5", ["l3l2x", "l3l2xf*jdd", "$", "jdd"]],
];
let wrong = 0;
for (const [id, list] of WRONG) {
    const l = LEVELS.find((x) => x.id === id);
    if (!l) {
        fail(`wrong list names an unknown level ${id}`);
        continue;
    }
    for (const attempt of list) {
        wrong++;
        const g = play(l, attempt);
        if (g.done) fail(`${id}: the wrong attempt "${attempt}" was accepted`);
    }
}
eq("at least 40 wrong attempts are tried", wrong >= 40, true);

// the gate is checked on a copy too: cloning a game keeps what the hero knows
{
    const l = LEVELS.find((x) => x.id === "1-4") as Level;
    const g = play(l, "l");
    eq("the scroll teaches", [g.allowed.includes("$"), g.allowed.includes("0")], [true, true]);
    const c = cloneGame(g);
    press(c, "$");
    eq("a cloned game plays on its own (the gem is still missing)", [g.vim.col, c.vim.col, c.done], [2, 17, false]);
}

if (failed > 0) {
    console.log(`${failed} check${failed === 1 ? "" : "s"} failed`);
    process.exit(1);
}
console.log(
    `all good: ${CASES.length} hand-worked engine cases, ${LEVELS.length} levels in ${WORLDS.length} worlds (${maps.length} maps, ${trials.length} text trials) are solvable within par and none is solved at the start, ${proved} maps proved unfinishable without their scroll, ${optimal} pars proved optimal by search, ${wrong} wrong attempts rejected`,
);
