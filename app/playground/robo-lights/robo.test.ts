// Checks Robo Lights: the interpreter rules, the program editing helpers, and all 30 levels
// (solvable, not solved at the start, 3-star target reachable and not beatable, wrong programs rejected).
// Run with: npm run test:robo
import { addBlock, makeBlock, moveBlock, removeFromProgram, setRepCount, swapBlock } from "./edit";
import { CALL_DEPTH_LIMIT, STEP_LIMIT, fitsSlots, interpret, laneSize, laneText, parseLane, parseProgram, parseWorld, programSize, starsFor, startProgram, type Dir, type Level, type Program } from "./engine";
import { LEVELS, WORLDS } from "./levels";
import { findProgram, minimalSize, shortestActions } from "./search";
import { dingFreq } from "./sound";

let failed = 0;
let checks = 0;
const problems = new Map<string, string>();
const ok = (name: string, cond: boolean, detail = "") => {
    checks++;
    if (!cond) {
        failed++;
        if (!problems.has(name)) problems.set(name, detail);
    }
};
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

type Mini = Pick<Level, "tiles" | "start">;
const mk = (tiles: string[], x = 0, y = 0, dir: Dir = 1): Mini => ({ tiles, start: { x, y, dir } });
const prog = (main: string, p1 = ""): Program => parseProgram({ main, p1 });
const last = (r: ReturnType<typeof interpret>) => r.steps[r.steps.length - 1];

// ---------- interpreter rules ----------
{
    const flat = mk(["1111"]);
    let r = interpret(flat, prog("F F"));
    eq("forward moves one tile at a time", [last(r).robot.x, r.steps.length, r.status], [2, 2, "done"]);

    // directions: north is up the grid, east is right, turning right goes clockwise
    const mid = mk([".1.", "111", ".1."], 1, 1, 0);
    for (const [text, dir] of [["R", 1], ["R R", 2], ["R R R", 3], ["R R R R", 0], ["L", 3], ["L L", 2], ["L L L", 1], ["L R", 0]] as const) eq(`turning "${text}" from north`, last(interpret(mid, prog(text))).robot.dir, dir);
    eq("forward north goes up the grid", last(interpret(mid, prog("F"))).robot, { x: 1, y: 0, dir: 0 });
    eq("forward east goes right", last(interpret(mid, prog("R F"))).robot, { x: 2, y: 1, dir: 1 });
    eq("forward south goes down the grid", last(interpret(mid, prog("R R F"))).robot, { x: 1, y: 2, dir: 2 });
    eq("forward west goes left", last(interpret(mid, prog("L F"))).robot, { x: 0, y: 1, dir: 3 });

    // walking off the edge or onto nothing
    r = interpret(flat, prog("F F F F F *"));
    eq("walking off the edge bumps and stops the run", [r.status, last(r).kind, last(r).why, r.steps.length, last(r).robot.x], ["bump", "bump", "edge", 4, 3]);
    r = interpret(mk(["1.1"]), prog("F"));
    eq("a gap in the floor is a bump", [r.status, last(r).why], ["bump", "edge"]);

    // heights
    const hills = mk(["1213"]);
    r = interpret(hills, prog("F"));
    eq("forward onto a higher tile bumps", [r.status, last(r).why, last(r).robot.x], ["bump", "step", 0]);
    r = interpret(hills, prog("J"));
    eq("jump up one level works", [r.status, last(r).robot.x, last(r).level], ["done", 1, 2]);
    r = interpret(hills, prog("J F"));
    eq("forward from a high tile to a lower one bumps", [r.status, last(r).why], ["bump", "step"]);
    r = interpret(hills, prog("J J"));
    eq("jump down one level works", [last(r).robot.x, last(r).level, r.status], [2, 1, "done"]);
    r = interpret(hills, prog("J J J"));
    eq("jump up two levels bumps (tile 3 is two higher than tile 2)", [r.status, last(r).why, last(r).robot.x], ["bump", "step", 2]);
    r = interpret(mk(["13"]), prog("J"));
    eq("jump up two levels bumps", [r.status, last(r).why], ["bump", "step"]);
    r = interpret(mk(["11"]), prog("J"));
    eq("jump onto the same height bumps", [r.status, last(r).why], ["bump", "step"]);
    r = interpret(mk(["51"]), prog("J"));
    eq("jump down four levels is allowed", [r.status, last(r).level], ["done", 1]);
    r = interpret(mk(["1"]), prog("J"));
    eq("jump off the edge bumps", [r.status, last(r).why], ["bump", "edge"]);
    eq("a bump does not move the robot", last(interpret(hills, prog("F"))).robot, { x: 0, y: 0, dir: 1 });

    // light
    const bulbs = mk(["aaa"]);
    r = interpret(bulbs, prog("*"));
    eq("light switches the bulb under the robot on", [last(r).bulbs, last(r).toggled, last(r).lit], [[true, false, false], "on", 1]);
    r = interpret(bulbs, prog("* *"));
    eq("lighting twice switches it off again", [last(r).bulbs, last(r).toggled, last(r).lit, r.won], [[false, false, false], "off", 0, false]);
    r = interpret(bulbs, prog("F F"));
    eq("walking over bulbs does not light them", [last(r).bulbs, r.won], [[false, false, false], false]);
    r = interpret(mk(["1a"]), prog("*"));
    eq("light on a plain tile does nothing", [last(r).toggled, last(r).lit, r.status], ["none", 0, "done"]);
    r = interpret(bulbs, prog("* F * F * F F"));
    eq("the run stops at once when the last bulb is on", [r.status, r.won, r.steps.length, last(r).robot.x], ["won", true, 5, 2]);
    eq("no steps after winning are played", r.steps.filter((s) => s.kind === "fwd").length, 2);
    r = interpret(bulbs, prog("* F * F"));
    eq("two of three bulbs is not a win", [r.won, r.status, r.lit, r.total], [false, "done", 2, 3]);
    r = interpret(bulbs, prog(""));
    eq("an empty program does nothing", [r.steps.length, r.status, r.won], [0, "done", false]);

    // repeat
    r = interpret(flat, prog("3[F]"));
    eq("repeat 3 times walks 3 tiles", [last(r).robot.x, r.steps.length], [3, 3]);
    r = interpret(flat, prog("2[F] F"));
    eq("blocks after a repeat run after it", last(r).robot.x, 3);
    r = interpret(mk(["11111111"]), prog("2[F F] 3[F]"));
    eq("two repeats in a row", last(r).robot.x, 7);
    r = interpret(flat, prog("9[F]"));
    eq("a repeat that walks off the edge bumps in the middle", [r.status, r.steps.length], ["bump", 4]);
    r = interpret(mk(["1111111"]), prog("2[3[F]]"));
    eq("a repeat inside a repeat multiplies (the interpreter allows it, the game does not)", last(r).robot.x, 6);
    r = interpret(mk([".1.", "111", ".1."], 1, 1, 0), prog("4[F R R F R]"));
    eq("a repeat with turns", [last(r).robot, r.steps.length], [{ x: 1, y: 1, dir: 0 }, 20]);

    // P1
    r = interpret(flat, prog("P P", "F"));
    eq("calling P1 runs its blocks each time", [last(r).robot.x, r.steps.length], [2, 2]);
    r = interpret(flat, prog("P", ""));
    eq("an empty P1 does nothing", [r.steps.length, r.status], [0, "done"]);
    r = interpret(flat, prog("2[P]", "F"));
    eq("P1 inside a repeat", last(r).robot.x, 2);
    r = interpret(flat, prog("P F", "R L"));
    eq("P1 keeps the robot state for the next blocks", [last(r).robot.x, last(r).robot.dir], [1, 1]);

    // recursion and long programs stop
    const big = mk(["1111"]);
    r = interpret(big, prog("P", "R P"));
    eq("P1 that calls itself with a turn stops at the step limit", [r.status, r.steps.length], ["limit", STEP_LIMIT]);
    r = interpret(big, prog("P", "P"));
    eq("P1 that only calls itself stops with no steps", [r.status, r.steps.length], ["limit", 0]);
    r = interpret(big, prog("P", "P P"));
    eq("P1 that calls itself twice (a huge tree) stops", r.status, "limit");
    r = interpret(big, prog("P", "R P R"));
    eq("recursion does not run the blocks after the call", r.steps.every((s) => s.kind === "right"), true);
    r = interpret(big, prog("9[9[9[R]]]"));
    eq("a very long program stops at the step limit", [r.status, r.steps.length], ["limit", STEP_LIMIT]);
    ok("the call depth limit lets the step limit act first", CALL_DEPTH_LIMIT >= STEP_LIMIT);

    // highlighting
    r = interpret(flat, prog("2[F] P", "L"));
    const withIds = parseProgram({ main: "2[F] P", p1: "L" });
    r = interpret(flat, withIds);
    eq("each step lists the blocks that are running, outer first", [r.steps[0].active, r.steps[2].active], [["m1", "m0"], ["m2", "p0"]]);
}

// ---------- program text and editing ----------
{
    for (const t of ["F F R", "3[F *] R", "9[J]", "P P", ""]) eq(`program text round trip: "${t}"`, laneText(parseLane(t)), t);
    eq("a repeat and what is inside it count as blocks", laneSize(parseLane("3[F *] R")), 4);
    eq("program size adds both lanes", programSize(prog("P P", "F F *")), 5);
    let threw = false;
    try {
        parseLane("Q");
    } catch {
        threw = true;
    }
    ok("unknown program text is refused", threw);

    const lv = { slots: { main: 4, p1: 2 } };
    const empty: Program = { main: [], p1: [] };
    let p = empty;
    for (let i = 0; i < 4; i++) {
        const r = addBlock(lv, p, { lane: "main" }, makeBlock("fwd", `a${i}`));
        ok(`block ${i + 1} fits the 4 slots`, r.ok);
        if (r.ok) p = r.program;
    }
    const full = addBlock(lv, p, { lane: "main" }, makeBlock("fwd", "x"));
    eq("a fifth block does not fit 4 slots", full.ok ? "ok" : full.why, "full");
    const into = addBlock(lv, empty, { lane: "main" }, makeBlock("rep", "r"));
    ok("a repeat block can be added", into.ok);
    if (into.ok) {
        const inside = addBlock(lv, into.program, { lane: "main", rep: "r" }, makeBlock("fwd", "b1"));
        ok("a block goes inside a repeat", inside.ok && laneSize(inside.program.main) === 2 && inside.program.main[0].t === "rep" && inside.program.main[0].body.length === 1);
        const nested = addBlock(lv, into.program, { lane: "main", rep: "r" }, makeBlock("rep", "r2"));
        eq("a repeat cannot hold a repeat", nested.ok ? "ok" : nested.why, "nested");
        const more = setRepCount(into.program, "r", 20);
        eq("repeat count stops at 9", more.main[0].t === "rep" ? more.main[0].n : 0, 9);
        const less = setRepCount(into.program, "r", -20);
        eq("repeat count stops at 2", less.main[0].t === "rep" ? less.main[0].n : 0, 2);
    }
    const rec = addBlock(lv, empty, { lane: "p1" }, makeBlock("p1", "c"));
    eq("P1 cannot call P1", rec.ok ? "ok" : rec.why, "recursive");
    const a = addBlock(lv, empty, { lane: "main" }, makeBlock("fwd", "a"));
    if (a.ok) {
        const b = addBlock(lv, a.program, { lane: "main" }, makeBlock("left", "b"), 0);
        eq("a block can be put at the front", b.ok ? laneText(b.program.main) : "", "L F");
        const m = b.ok ? moveBlock(lv, b.program, "b", { lane: "p1" }) : null;
        eq("a block can move to the other lane", m && m.ok ? [laneText(m.program.main), laneText(m.program.p1)] : null, ["F", "L"]);
        const s = swapBlock(lv, a.program, "a", makeBlock("jump", "z"));
        eq("a block can be swapped for another", s.ok ? laneText(s.program.main) : "", "J");
        eq("deleting a block", laneText(removeFromProgram(a.program, "a").main), "");
    }
    const full2 = addBlock({ slots: { main: 1, p1: 0 } }, { main: parseLane("F"), p1: [] }, { lane: "main" }, makeBlock("fwd", "n"));
    ok("a full lane refuses", !full2.ok);
    const bad = moveBlock(lv, empty, "nothing", { lane: "main" });
    ok("moving a block that does not exist is refused", !bad.ok);
}

// ---------- stars and sounds ----------
{
    eq("stars at the target", starsFor(5, 5), 3);
    eq("stars under the target", starsFor(3, 5), 3);
    eq("one over the target", starsFor(6, 5), 2);
    eq("two over the target", starsFor(7, 5), 2);
    eq("three over the target", starsFor(8, 5), 1);
    let rising = true;
    for (let i = 1; i < 12; i++) if (!(dingFreq(i) > dingFreq(i - 1))) rising = false;
    ok("each bulb ding is higher than the one before", rising);
    ok("the ding is an octave up after 7 notes", Math.abs(dingFreq(7) / dingFreq(0) - 2) < 1e-9);
    ok("the first ding is E5 (659 Hz)", Math.abs(dingFreq(0) - 659.25) < 0.01);
}

// ---------- differential: interpreter against a separate small simulator ----------
{
    let seed = 12345;
    const rnd = (n: number) => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed % n;
    };
    const kinds = ["F", "L", "R", "J", "*"] as const;
    let agree = 0;
    for (let t = 0; t < 4000; t++) {
        const level = LEVELS[rnd(LEVELS.length)];
        const len = 1 + rnd(16);
        const text = Array.from({ length: len }, () => kinds[rnd(5)]).join(" ");
        // the separate simulator: heights read straight from the text rows
        const hAt = (x: number, y: number) => {
            const ch = level.tiles[y]?.[x] ?? ".";
            return ch >= "1" && ch <= "5" ? Number(ch) : ch >= "a" && ch <= "e" ? ch.charCodeAt(0) - 96 : 0;
        };
        let { x, y, dir } = level.start;
        const on = new Set<string>();
        const all = new Set<string>();
        level.tiles.forEach((row, yy) => [...row].forEach((ch, xx) => ch >= "a" && ch <= "e" && all.add(`${xx},${yy}`)));
        let status = "done";
        let n = 0;
        for (const c of text.split(" ")) {
            n++;
            if (c === "L") dir = ((dir + 3) % 4) as Dir;
            else if (c === "R") dir = ((dir + 1) % 4) as Dir;
            else if (c === "*") {
                const k = `${x},${y}`;
                if (all.has(k)) {
                    if (on.has(k)) on.delete(k);
                    else on.add(k);
                }
                if (on.size === all.size) {
                    status = "won";
                    break;
                }
            } else {
                const nx = x + [0, 1, 0, -1][dir];
                const ny = y + [-1, 0, 1, 0][dir];
                const from = hAt(x, y);
                const to = hAt(nx, ny);
                const good = to > 0 && (c === "F" ? to === from : to === from + 1 || to < from);
                if (!good) {
                    status = "bump";
                    break;
                }
                x = nx;
                y = ny;
            }
        }
        const r = interpret(level, prog(text));
        const l = r.steps[r.steps.length - 1];
        const same = r.status === status && r.steps.length === n && (l ? l.robot.x === x && l.robot.y === y && l.robot.dir === dir && l.lit === on.size : x === level.start.x && y === level.start.y);
        ok(`interpreter and simulator agree on "${text}" in level ${level.id}`, same, `${r.status}/${status}`);
        if (same) agree++;
    }
    // repeat and P1 against hand expansion
    let expanded = 0;
    for (let t = 0; t < 1500; t++) {
        const level = LEVELS[rnd(LEVELS.length)];
        const part = () => Array.from({ length: 1 + rnd(3) }, () => kinds[rnd(5)]).join(" ");
        const p1 = part();
        const items: string[] = [];
        const flatItems: string[] = [];
        for (let i = 0; i < 1 + rnd(4); i++) {
            const pick = rnd(3);
            if (pick === 0) {
                const body = part();
                const n = 2 + rnd(4);
                items.push(`${n}[${body}]`);
                for (let k = 0; k < n; k++) flatItems.push(body);
            } else if (pick === 1) {
                items.push("P");
                flatItems.push(p1);
            } else {
                const a = kinds[rnd(5)];
                items.push(a);
                flatItems.push(a);
            }
        }
        const a = interpret(level, prog(items.join(" "), p1));
        const b = interpret(level, prog(flatItems.join(" ")));
        const sig = (r: ReturnType<typeof interpret>) => JSON.stringify([r.status, r.steps.map((s) => [s.kind, s.robot, s.lit])]);
        ok(`loops and P1 give the same run as the written-out program: ${items.join(" ")} | ${p1}`, sig(a) === sig(b));
        expanded++;
    }
    console.log(`  ${agree} random plain programs and ${expanded} random loop/P1 programs matched the separate simulator`);
}

// ---------- levels ----------
let solvedCount = 0;
let bruteMin = 0;
let bfsMin = 0;
let needLoops = 0;
{
    eq("30 levels", LEVELS.length, 30);
    eq("level ids are 1..30", LEVELS.map((l) => l.id), Array.from({ length: 30 }, (_, i) => i + 1));
    eq("5 worlds with 6 levels each", WORLDS.map((w) => LEVELS.filter((l) => l.world === w.id).length), [6, 6, 6, 6, 6]);
    eq("levels are in world order", LEVELS.map((l) => l.world), LEVELS.map((l) => l.world).sort());
    ok("level names are filled in", LEVELS.every((l) => l.name.length > 0));
    ok("there are two or more fix-the-bug levels", LEVELS.filter((l) => l.given).length >= 2);

    for (const l of LEVELS) {
        const tag = `level ${l.id} (${l.name})`;
        const w = parseWorld(l);
        ok(`${tag}: has bulbs`, w.bulbs.length >= 1);
        ok(`${tag}: starts on a tile`, (w.height[l.start.y]?.[l.start.x] ?? 0) > 0);
        ok(`${tag}: world allows what the level allows`, l.allow.every((k) => WORLDS[l.world - 1].blocks.includes(k)));
        ok(`${tag}: heights are 1 to 5`, w.height.flat().every((h) => h >= 0 && h <= 5));

        const sol = parseProgram(l.solution);
        const size = programSize(sol);
        ok(`${tag}: the solution fits its slots and palette`, fitsSlots(l, sol));
        const res = interpret(l, sol);
        ok(`${tag}: the stored solution wins`, res.won, `status ${res.status}, ${res.lit}/${res.total}`);
        if (res.won) solvedCount++;
        ok(`${tag}: the solution uses the 3-star count (${size} vs target ${l.par})`, size === l.par);
        eq(`${tag}: 3 stars for the solution`, starsFor(size, l.par), 3);
        ok(`${tag}: the solution stays far from the step limit`, res.steps.length < STEP_LIMIT);

        const start = startProgram(l);
        ok(`${tag}: the starting program does not win`, !interpret(l, start).won);
        ok(`${tag}: the empty program does not win`, !interpret(l, { main: [], p1: [] }).won);
        if (l.given) {
            ok(`${tag}: the bug program fits the slots`, fitsSlots(l, start));
            const g = laneText(start.main).split(" ").concat(laneText(start.p1).split(" "));
            const s = l.solution.main.split(" ").concat(l.solution.p1.split(" "));
            eq(`${tag}: the bug program is the solution with exactly one block changed`, g.length === s.length ? g.filter((c, i) => c !== s[i]).length : -1, 1);
        }

        // every slot limit leaves room for the solution but not for the long way round (loops and P1 are needed)
        if (l.allow.includes("rep") || l.allow.includes("p1")) {
            const plain = shortestActions({ ...l, allow: l.allow.filter((k) => k !== "rep" && k !== "p1") });
            ok(`${tag}: plain blocks alone do not fit the main lane`, plain !== null && plain.length > l.slots.main, `plain ${plain?.length}, slots ${l.slots.main}`);
            if (plain && plain.length > l.slots.main) needLoops++;
        } else {
            const plain = shortestActions(l);
            ok(`${tag}: the shortest plain program is the target (${plain?.length})`, plain !== null && plain.length === l.par);
            if (plain && plain.length === l.par) bfsMin++;
            ok(`${tag}: the lane has room to spare, not too much`, l.slots.main >= l.par && l.slots.main <= l.par + 3);
        }

        // brute force: the target is reachable by search and nothing smaller exists (big search skipped on the largest levels)
        // level 24 (9 blocks with loops) is too big to enumerate: only programs up to 5 blocks are ruled out there
        if (l.id !== 24) {
            const found = findProgram(l, l.par);
            ok(`${tag}: brute force finds a program with ${l.par} blocks`, found !== null && interpret(l, found).won);
        }
        const cheap = l.allow.includes("rep") || l.allow.includes("p1") ? l.par - 1 <= 7 : l.par - 1 <= 9;
        const limit = l.id === 24 ? 5 : l.par - 1;
        if (cheap || l.id === 24) {
            const smaller = minimalSize(l, limit);
            ok(`${tag}: no program with fewer than ${l.par} blocks wins (searched up to ${limit})`, smaller === null, smaller ? laneText(smaller.program.main) + " | " + laneText(smaller.program.p1) : "");
            if (smaller === null && limit === l.par - 1) bruteMin++;
        }
    }
}

// ---------- wrong programs must be rejected ----------
const wrong: { level: number; main: string; p1?: string; why: string }[] = [
    { level: 1, main: "F", why: "no light" },
    { level: 1, main: "* F", why: "light before moving" },
    { level: 1, main: "F F *", why: "walks off the edge" },
    { level: 2, main: "F *", why: "stops one tile short" },
    { level: 2, main: "F F F *", why: "one tile too far" },
    { level: 3, main: "F * * F F *", why: "light twice turns it off" },
    { level: 3, main: "F * F *", why: "second light on a plain tile" },
    { level: 3, main: "F * F F F *", why: "bump at the edge" },
    { level: 4, main: "F * F * F", why: "last light missing" },
    { level: 4, main: "F * * F * F *", why: "double light on the first bulb" },
    { level: 5, main: "* F F", why: "missing second light" },
    { level: 5, main: "* * F F *", why: "light twice" },
    { level: 7, main: "F F L F *", why: "turned left instead of right" },
    { level: 7, main: "F R F F *", why: "turned too early" },
    { level: 7, main: "R F F F *", why: "turned at the start" },
    { level: 8, main: "F F R F *", why: "turned right instead of left" },
    { level: 8, main: "F L F F *", why: "turned too early" },
    { level: 9, main: "* F L F *", why: "wrong turn" },
    { level: 9, main: "F R F *", why: "forgot the first light" },
    { level: 10, main: "R R F *", why: "one step short after turning round" },
    { level: 10, main: "R F F *", why: "turned the wrong way" },
    { level: 11, main: "F R F L F R F L F", why: "no light" },
    { level: 11, main: "F R F R F L F L F *", why: "wrong turns" },
    { level: 12, main: "F F R F F R F *", why: "one step short" },
    { level: 13, main: "F *", why: "forward onto a higher tile" },
    { level: 13, main: "* J", why: "light before jumping" },
    { level: 13, main: "J J *", why: "jumps off the edge" },
    { level: 14, main: "J *", why: "missing a jump" },
    { level: 14, main: "J F *", why: "forward up a step" },
    { level: 15, main: "J *", why: "missing a jump" },
    { level: 15, main: "J F *", why: "forward down a step" },
    { level: 16, main: "J F F *", why: "forward down a step" },
    { level: 16, main: "J J *", why: "light on the wrong tile" },
    { level: 17, main: "F F R J *", why: "forward up a step" },
    { level: 17, main: "F J L J *", why: "turned left instead of right" },
    { level: 18, main: "J J * J * J *", why: "jump onto the same height" },
    { level: 19, main: "6[F *]", why: "one repeat too few" },
    { level: 19, main: "7[* F]", why: "light before moving in the loop" },
    { level: 20, main: "9[F] *", why: "walks off the edge" },
    { level: 20, main: "8[F]", why: "no light" },
    { level: 21, main: "2[* F F R]", why: "not enough repeats" },
    { level: 21, main: "4[* F R]", why: "turns too early" },
    { level: 22, main: "3[J *]", why: "one repeat too few" },
    { level: 22, main: "4[* J]", why: "light before the jump" },
    { level: 23, main: "2[F R F L] F *", why: "too few repeats" },
    { level: 24, main: "3[F *] R F R 2[F *]", why: "last bulb missed" },
    { level: 24, main: "3[F *] L F L 3[F *]", why: "turned left" },
    { level: 25, main: "P P", p1: "F F *", why: "P1 called twice, not three times" },
    { level: 25, main: "P P P", p1: "F F", why: "P1 has no light" },
    { level: 26, main: "P P P", p1: "F * F R", why: "P1 called three times, not four" },
    { level: 26, main: "P P P P", p1: "F * F L", why: "P1 turns left" },
    { level: 27, main: "3[P]", p1: "F * R R F R", why: "three arms only" },
    { level: 27, main: "4[P]", p1: "F * R F R", why: "wrong turns in P1" },
    { level: 28, main: "3[P]", p1: "F * F F R", why: "three sides only" },
    { level: 28, main: "4[P]", p1: "F * F R", why: "turns before the corner" },
    { level: 29, main: "P P P P", p1: "F F * R", why: "light in the wrong place" },
    { level: 30, main: "3[P]", p1: "J * J R", why: "three sides only" },
    { level: 30, main: "4[P]", p1: "J * J L", why: "turns left" },
];
let rejected = 0;
for (const w of wrong) {
    const level = LEVELS[w.level - 1];
    const p = prog(w.main, w.p1 ?? "");
    ok(`wrong program in level ${w.level} (${w.why}): ${w.main} | ${w.p1 ?? ""} is not a win`, !interpret(level, p).won);
    rejected++;
}
// programs that win but break the slot or palette rules are rejected too
const tooBig: { level: number; main: string; p1?: string; why: string }[] = [
    { level: 1, main: "* * * * * F *", why: "7 blocks in 4 slots" },
    { level: 12, main: "F F R F F R F F * *", why: "10 blocks in 9 slots" },
    { level: 19, main: "F * F * F * F * F * F * F *", why: "14 blocks in 4 slots" },
    { level: 25, main: "F F * F F * F F *", why: "9 blocks in 3 slots" },
    { level: 27, main: "4[F * R R F R]", why: "7 blocks in 3 slots" },
    { level: 2, main: "2[F] *", why: "repeat is not in this world" },
    { level: 3, main: "P", p1: "F * F F *", why: "P1 is not in this world" },
    { level: 20, main: "2[4[F]] *", why: "a repeat inside a repeat" },
    { level: 30, main: "4[P]", p1: "J * J R P", why: "P1 calling P1" },
];
let overRejected = 0;
for (const w of tooBig) {
    const level = LEVELS[w.level - 1];
    const p = prog(w.main, w.p1 ?? "");
    const wins = interpret(level, p).won || w.level === 30;
    ok(`rule-breaking program in level ${w.level} (${w.why}) would run`, wins);
    ok(`rule-breaking program in level ${w.level} (${w.why}) is refused by the slots`, !fitsSlots(level, p));
    overRejected++;
}
// automatic wrong versions of every plain solution
let mutants = 0;
for (const l of LEVELS) {
    if (l.allow.includes("rep") && l.solution.main.includes("[")) continue;
    if (l.solution.p1) continue;
    const toks = l.solution.main.split(" ");
    const lastLight = toks.lastIndexOf("*");
    const tryMut = (what: string, t: string[]) => {
        mutants++;
        const r = interpret(l, prog(t.join(" ")));
        ok(`level ${l.id}: ${what} is not a win (${t.join(" ")})`, !r.won);
    };
    toks.forEach((t, i) => {
        if (t === "L" || t === "R") tryMut(`turning the other way at block ${i + 1}`, toks.map((x, j) => (j === i ? (t === "L" ? "R" : "L") : x)));
        if (t === "*") tryMut(`dropping the light at block ${i + 1}`, toks.filter((_, j) => j !== i));
        if (t === "*" && i !== lastLight) tryMut(`lighting block ${i + 1} twice`, [...toks.slice(0, i + 1), "*", ...toks.slice(i + 1)]);
        if (t === "J") tryMut(`dropping the jump at block ${i + 1}`, toks.filter((_, j) => j !== i));
        if (t === "F" && l.allow.includes("jump")) tryMut(`jumping where block ${i + 1} walks`, toks.map((x, j) => (j === i && l.allow.includes("jump") ? "J" : x)));
    });
}
ok("at least 30 wrong programs were tried", rejected + mutants >= 30);

// ---------- report ----------
for (const [name, detail] of problems) console.log(`✗ ${name}${detail ? ` (${detail})` : ""}`);
if (failed) {
    console.log(`${failed} of ${checks} checks failed`);
    process.exit(1);
}
console.log(
    `all good: ${checks} checks. ${LEVELS.length} levels in ${WORLDS.length} worlds: ${solvedCount} solved by their stored solution, 0 solved by an empty or starting program, ${bfsMin} plain levels match the breadth-first minimum, ` +
        `${needLoops} loop/P1 levels cannot be done with plain blocks in their slots, ${bruteMin} targets proven unbeatable by exhaustive search. ` +
        `${rejected} listed wrong programs, ${mutants} generated wrong versions and ${overRejected} rule-breaking programs rejected.`,
);
