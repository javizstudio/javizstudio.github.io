// Checks Story Studio: the thread scheduler, motion maths, collisions, every level (solution wins, start does not,
// wrong programs are rejected), the step limit, block editing and save/load.
// Run with: npm run test:story
import { SPECS, blk, cloneProgram, makeBlock, program, script, type Block, type Program } from "./blocks";
import { MAX_BLOCKS, MAX_DEPTH, MAX_SCRIPTS, addAfter, addBlock, addScript, locate, moveBlock, nextIdNumber, nudge, programSize, removeBlock, sanitizeProgram, setField, spriteSize } from "./edit";
import { FPS, MAX_FRAMES, Runtime, bounceOnEdge, directionTo, normDir, runProgram, touching, type SpriteSetup, type SpriteState } from "./runtime";
import { LEVELS, WORLDS, levelsOfWorld, starsFor, type Level } from "./levels";
import { EMPTY_SAVE, parseSave, serializeSave } from "./save";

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
const near = (name: string, got: number, want: number, tol = 1e-4) => {
    checks++;
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const ok = (name: string, cond: boolean, msg = "was false") => {
    checks++;
    if (!cond) fail(name, msg);
};

const S = (id: SpriteSetup["id"], x = 0, y = 0, extra: Partial<SpriteSetup> = {}): SpriteSetup => ({ id, x, y, ...extra });
const flag = () => blk("flag");
const sayB = (s: string, a = 1) => blk("say", { s, a });
const run = (setups: SpriteSetup[], p: Program, frames: number, inputs: Parameters<typeof runProgram>[3] = []) => runProgram(setups, p, frames, inputs);
const state = (x: number, y: number, dir: number, id: SpriteState["id"] = "cat", size = 100): SpriteState => ({ id, x, y, dir, size, costume: 1, visible: true, say: null });

// ---------- scheduler ----------
{
    // two forever loops take turns, one step each per frame
    const p = program({
        cat: [script(flag(), blk("forever", { body: [blk("sound", { s: "beep" })] }))],
        robot: [script(flag(), blk("forever", { body: [blk("sound", { s: "drum" })] }))],
    });
    const r = run([S("cat"), S("robot")], p, 20);
    eq("two forever loops interleave fairly", r.events.filter((e) => e.k === "sound").map((e) => (e.k === "sound" ? e.s : "")), Array.from({ length: 40 }, (_, i) => (i % 2 ? "drum" : "beep")));
    eq("each loop runs once per frame", [r.events.filter((e) => e.k === "sound" && e.s === "beep").map((e) => e.f).join(), r.events.filter((e) => e.k === "sound" && e.s === "beep").length], [Array.from({ length: 20 }, (_, i) => i).join(), 20]);
    // two scripts of the same sprite interleave too
    const same = run([S("cat")], program({ cat: [script(flag(), blk("forever", { body: [blk("sound", { s: "pop" })] })), script(flag(), blk("forever", { body: [blk("sound", { s: "magic" })] }))] }), 6);
    eq("two scripts of one sprite alternate", same.events.map((e) => (e.k === "sound" ? e.s : "")).join(","), "pop,magic,pop,magic,pop,magic,pop,magic,pop,magic,pop,magic");
}
{
    // wait yields: the other thread keeps going while one waits
    const p = program({
        cat: [script(flag(), blk("wait", { a: 0.5 }), sayB("late"))],
        robot: [script(flag(), blk("repeat", { a: 40, body: [blk("move", { a: 1 })] }))],
    });
    const r = run([S("cat"), S("robot")], p, 30);
    eq("wait 0.5 s is 15 frames, then the next block runs in that frame", r.events.find((e) => e.k === "say")?.f, 15);
    eq("nothing is said while waiting", r.snaps.slice(0, 15).every((s) => s.sprites.cat.say === null), true);
    near("the other sprite moved while the first waited", r.snaps[14].sprites.robot.x, 15);
    eq("wait does not stop the wait-free thread", r.snaps[14].sprites.robot.x > 0, true);
    eq("the wait length follows the clock", FPS, 30);
    const w2 = run([S("cat")], program({ cat: [script(flag(), blk("wait", { a: 2 }), blk("show"), sayB("x"))] }), 100);
    eq("wait 2 s is 60 frames", w2.events.find((e) => e.k === "say")?.f, 60);
}
{
    // repeat counts, one round per frame
    const r = run([S("cat")], program({ cat: [script(flag(), blk("repeat", { a: 7, body: [blk("move", { a: 1 })] }), blk("say", { s: "done", a: 1 }))] }), 20);
    near("repeat 7 moves 6 times after 6 frames", r.snaps[5].sprites.cat.x, 6);
    near("repeat 7 moves exactly 7 times", r.snaps[6].sprites.cat.x, 7);
    near("repeat 7 never moves an 8th time", r.snaps[19].sprites.cat.x, 7);
    eq("the block after repeat runs when the last round ends", r.events.find((e) => e.k === "say")?.f, 6);
    const none = run([S("cat")], program({ cat: [script(flag(), blk("repeat", { a: 1, body: [] }), blk("move", { a: 5 }))] }), 3);
    near("an empty repeat does not hang and continues", none.snaps[2].sprites.cat.x, 5);
    const nested = run([S("cat")], program({ cat: [script(flag(), blk("repeat", { a: 3, body: [blk("repeat", { a: 2, body: [blk("move", { a: 1 })] })] }))] }), 30);
    near("repeat 3 of repeat 2 moves 6 times", nested.snaps[29].sprites.cat.x, 6);
    const forever = run([S("cat")], program({ cat: [script(flag(), blk("forever", { body: [blk("move", { a: 1 })] }))] }), 50);
    near("forever keeps going", forever.snaps[49].sprites.cat.x, 50);
}
{
    // broadcast starts every receiver in the same frame
    const recvSay = (m: string, t: string) => script(blk("recv", { s: m }), sayB(t, 3));
    const p = program({
        robot: [recvSay("go", "R")],
        dragon: [recvSay("go", "D"), recvSay("stop", "never")],
        cat: [script(flag(), blk("broadcast", { s: "go" }))],
    });
    const r = run([S("robot"), S("dragon"), S("cat")], p, 3);
    eq("broadcast starts all receivers in the same frame", r.events.filter((e) => e.k === "say").map((e) => (e.k === "say" ? `${e.sprite}@${e.f}` : "")), ["robot@0", "dragon@0"]);
    eq("the receiver's bubble is on screen in that frame", [r.snaps[0].sprites.robot.say?.text, r.snaps[0].sprites.dragon.say?.text, r.snaps[0].sprites.cat.say], ["R", "D", null]);
    // a receiver that comes before the sender in order
    const r2 = run([S("cat"), S("robot")], program({ cat: [script(flag(), blk("broadcast", { s: "go" }))], robot: [recvSay("go", "R")] }), 2);
    eq("broadcast also reaches a receiver listed after the sender", r2.events.find((e) => e.k === "say")?.f, 0);
    // broadcast again: the script starts over
    const again = run(
        [S("cat"), S("robot")],
        program({ cat: [script(flag(), blk("broadcast", { s: "go" }), blk("wait", { a: 1 }), blk("broadcast", { s: "go" }))], robot: [recvSay("go", "R")] }),
        100,
    );
    eq("a second message restarts the receiving script", again.events.filter((e) => e.k === "say").map((e) => e.f), [0, 30]);
    // a message nobody listens to does nothing bad
    const lone = run([S("cat")], program({ cat: [script(flag(), blk("broadcast", { s: "go" }), sayB("after"))] }), 3);
    eq("broadcast with no receiver continues", lone.events.some((e) => e.k === "say" && e.f === 0), true);
}
{
    // glide
    const r = run([S("cat", 0, 0)], program({ cat: [script(flag(), blk("glide", { a: 2, b: 100, c: 50 }), sayB("arrived"))] }), 90);
    near("glide starts from where it was", r.snaps[0].sprites.cat.x, 0);
    near("glide is half way at half the time", r.snaps[30].sprites.cat.x, 50);
    near("glide y is half way at half the time", r.snaps[30].sprites.cat.y, 25);
    ok("glide is not there one frame early", r.snaps[59].sprites.cat.x < 100);
    near("glide reaches x exactly at the end time", r.snaps[60].sprites.cat.x, 100, 1e-9);
    near("glide reaches y exactly at the end time", r.snaps[60].sprites.cat.y, 50, 1e-9);
    eq("the block after a glide runs in the frame it ends", r.events.find((e) => e.k === "say")?.f, 60);
    let monotone = true;
    for (let i = 1; i <= 60; i++) if (r.snaps[i].sprites.cat.x < r.snaps[i - 1].sprites.cat.x) monotone = false;
    ok("glide never goes backwards", monotone);
    const half = run([S("cat")], program({ cat: [script(flag(), blk("glide", { a: 0.5, b: -40, c: 0 }))] }), 20);
    near("glide 0.5 s ends after 15 frames", half.snaps[15].sprites.cat.x, -40, 1e-9);
    ok("glide 0.5 s is not done at frame 14", half.snaps[14].sprites.cat.x > -40);
}
{
    // speech bubbles
    const r = run([S("cat")], program({ cat: [script(flag(), blk("say", { s: "Hi", a: 1 }), blk("think", { s: "Hmm", a: 1 }))] }), 70);
    eq("say lasts one second", [r.snaps[0].sprites.cat.say, r.snaps[29].sprites.cat.say?.text, r.snaps[30].sprites.cat.say?.think], [{ text: "Hi", think: false }, "Hi", true]);
    eq("the bubble goes away after the second block", r.snaps[60].sprites.cat.say, null);
    // a new say replaces the old one, and a restarted script does not leave a bubble behind
    const rs = run(
        [S("cat"), S("robot")],
        program({ cat: [script(blk("recv", { s: "go" }), sayB("long", 10))], robot: [script(flag(), blk("broadcast", { s: "go" }), blk("wait", { a: 1 }), blk("broadcast", { s: "go" }))] }),
        40,
    );
    eq("restarting a talking script keeps one bubble", rs.snaps[35].sprites.cat.say?.text, "long");
    const sc = run([S("ball")], program({ ball: [script(flag(), blk("setscore", { a: 4 }), blk("sayscore", { a: 1 }))] }), 5);
    eq("say score shows the number", sc.snaps[0].sprites.ball.say?.text, "4");
}
{
    // step limit and determinism
    const spin = run([S("cat")], program({ cat: [script(flag(), blk("forever", { body: [] }))] }), 5000);
    eq("an empty forever stops at the frame limit and does not hang", [spin.snaps.length, spin.stopped], [MAX_FRAMES, null]);
    const pingPong = program({
        cat: [script(flag(), blk("broadcast", { s: "go" })), script(blk("recv", { s: "go" }), blk("broadcast", { s: "your turn" })), script(blk("recv", { s: "your turn" }), blk("broadcast", { s: "go" }))],
    });
    const pp = run([S("cat")], pingPong, 100);
    eq("messages that call each other forever are stopped", pp.stopped, "limit");
    ok("the ping-pong run is short", pp.snaps.length <= 1);
    const longLoop = run([S("cat")], program({ cat: [script(flag(), blk("forever", { body: [blk("repeat", { a: 50, body: [blk("move", { a: 1 })] })] }))] }), 400);
    eq("a forever with a long repeat inside is fine", longLoop.stopped, null);
    const prog = program({ cat: [script(flag(), blk("forever", { body: [blk("move", { a: 7 }), blk("turn", { a: 20 }), blk("bounce")] }))], robot: [script(flag(), blk("forever", { body: [blk("nextcostume"), blk("wait", { a: 0.5 })] }))] });
    const one = run([S("cat"), S("robot", 50, 50)], prog, 300);
    const two = run([S("cat"), S("robot", 50, 50)], prog, 300);
    eq("the same program and inputs give the same run", JSON.stringify(one) === JSON.stringify(two), true);
}
{
    // taps and keys
    const p = program({ cat: [script(blk("tap"), blk("addscore", { a: 1 }))] });
    const r = run([S("cat")], p, 10, [{ frame: 3, kind: "tap", sprite: "cat" }]);
    eq("a tap runs the tap script", [r.snaps[2].score, r.snaps[3].score], [0, 1]);
    const h = run([S("cat", 0, 0, { visible: false })], p, 10, [{ frame: 3, kind: "tap", sprite: "cat" }]);
    eq("a hidden sprite cannot be tapped", h.snaps[9].score, 0);
    const k = program({ cat: [script(flag(), blk("forever", { body: [blk("ifkey", { s: "right", body: [blk("changex", { a: 10 })] })] }))] });
    const kr = run([S("cat")], k, 20, [{ frame: 5, kind: "key", key: "right", down: true }, { frame: 10, kind: "key", key: "right", down: false }]);
    eq("a key moves only while it is held", [kr.snaps[4].sprites.cat.x, kr.snaps[9].sprites.cat.x, kr.snaps[19].sprites.cat.x], [0, 50, 50]);
    const rt = new Runtime([S("cat")], p);
    rt.step();
    rt.tap("cat");
    rt.step();
    eq("a live tap between frames works", rt.score, 1);
}

// ---------- motion maths ----------
{
    const prog = (...b: Block[]) => program({ cat: [script(flag(), ...b)] });
    const at = (...b: Block[]) => run([S("cat")], prog(...b), 1).snaps[0].sprites.cat;
    const m = at(blk("move", { a: 10 }));
    eq("move goes right at the start", [m.x, m.y], [10, 0]);
    const t = at(blk("turn", { a: 90 }), blk("move", { a: 10 }));
    near("after turn right 90, move goes down (x)", t.x, 0);
    near("after turn right 90, move goes down (y)", t.y, -10);
    const l = at(blk("turn", { a: -90 }), blk("move", { a: 10 }));
    eq("turn left 90 then move: dir is 0 and it moves up", [l.dir, Math.round(l.x), Math.round(l.y)], [0, 0, 10]);
    // independent truth: standard trigonometry with angle = 90 - dir
    let bad = 0;
    for (const [turn, steps] of [[0, 10], [30, 25], [-45, 17], [135, 40], [200, 33], [-170, 12], [360, 9], [15, -20], [75, 100]]) {
        const s = at(blk("turn", { a: turn }), blk("move", { a: steps }));
        const theta = ((90 - (90 + turn)) * Math.PI) / 180;
        if (Math.abs(s.x - steps * Math.cos(theta)) > 1e-4 || Math.abs(s.y - steps * Math.sin(theta)) > 1e-4) bad++;
    }
    eq("move after turn matches cos and sin for 9 angles", bad, 0);
    eq("turn wraps: 90 + 180 is -90", at(blk("turn", { a: 180 })).dir, -90);
    eq("turn wraps: 90 + 100 is -170", at(blk("turn", { a: 100 })).dir, -170);
    eq("turn -100 from 90 is -10", at(blk("turn", { a: -100 })).dir, -10);
    eq("normDir keeps 180 and not -180", [normDir(180), normDir(-180), normDir(540), normDir(-270)], [180, 180, 180, 90]);
    eq("the edge of the stage fences the centre", [at(blk("repeat", { a: 1, body: [] }), blk("move", { a: 100 }), blk("move", { a: 100 }), blk("move", { a: 100 })).x], [240]);
    eq("go to is fenced too", [at(blk("goto", { a: 20, b: -20 })).x, at(blk("goto", { a: 20, b: -20 })).y], [20, -20]);
    eq("slide moves without turning", [at(blk("changex", { a: -30 })).x, at(blk("changey", { a: 40 })).y], [-30, 40]);
    const big = at(...Array.from({ length: 10 }, () => blk("size", { a: 50 })));
    eq("size stops at 300", big.size, 300);
    eq("size stops at 20", at(...Array.from({ length: 10 }, () => blk("size", { a: -50 }))).size, 20);
    eq("costume wraps after 3", at(blk("nextcostume"), blk("nextcostume"), blk("nextcostume")).costume, 1);
    eq("costume number is kept in range", [at(blk("costume", { a: 3 })).costume, at(blk("costume", { a: 9 })).costume], [3, 3]);
    eq("hide then show", [at(blk("hide")).visible, at(blk("hide"), blk("show")).visible], [false, true]);
    // point towards
    near("point at 45°", directionTo(0, 0, 100, 100) ?? NaN, 45);
    near("point down is 180", directionTo(0, 0, 0, -50) ?? NaN, 180);
    near("point left is -90", directionTo(0, 0, -50, 0) ?? NaN, -90);
    near("point up is 0", directionTo(0, 0, 0, 50) ?? NaN, 0);
    near("point at -135°", directionTo(10, 10, 0, 0) ?? NaN, -135);
    eq("point at yourself gives no direction", directionTo(5, 5, 5, 5), null);
    const pt = run([S("robot", -100, -100), S("ball", 100, 100)], program({ robot: [script(flag(), blk("point", { s: "ball" }))] }), 1).snaps[0].sprites.robot;
    eq("the point block turns towards the other sprite", pt.dir, 45);
    const pm = run([S("robot", -100, -100), S("ball", 100, 100)], program({ robot: [script(flag(), blk("point", { s: "ball" }), blk("move", { a: 100 }))] }), 1).snaps[0].sprites.robot;
    near("then move goes along the diagonal", pm.x, -100 + 100 * Math.SQRT1_2);
    eq("point at a sprite that is not there changes nothing", run([S("robot")], program({ robot: [script(flag(), blk("point", { s: "dragon" }))] }), 1).snaps[0].sprites.robot.dir, 90);
    // bounce
    const bounce = (s: SpriteState) => (bounceOnEdge(s), s);
    const right = bounce(state(230, 0, 90));
    eq("bounce off the right wall", [right.x, right.dir], [206, -90]);
    const left = bounce(state(-230, 0, -90));
    eq("bounce off the left wall", [left.x, left.dir], [-206, 90]);
    const top = bounce(state(0, 170, 0, "dragon"));
    eq("bounce off the top (the dragon is bigger)", [top.y, top.dir], [140, 180]);
    const bottom = bounce(state(0, -170, 180));
    eq("bounce off the bottom", [bottom.y, bottom.dir], [-146, 0]);
    const diag = bounce(state(230, 0, 45));
    eq("a slanted hit keeps its up-and-down", Math.round(diag.dir), -45);
    const corner = bounce(state(235, 175, 45));
    eq("a corner turns both ways", Math.round(corner.dir), -135);
    const mid = bounce(state(0, 0, 33));
    eq("no edge, no bounce", [mid.x, mid.y, mid.dir], [0, 0, 33]);
    const bigBall = bounce(state(190, 0, 90, "ball", 200));
    eq("a bigger sprite bounces earlier", [bigBall.x, bigBall.dir], [188, -90]);
}

// ---------- collisions ----------
{
    const cat = state(0, 0, 90, "cat");
    const ball = (x: number, y = 0) => state(x, y, 90, "ball");
    eq("circles 59 apart touch (34 + 26 = 60)", touching(cat, ball(59)), true);
    eq("circles 60 apart do not", touching(cat, ball(60)), false);
    eq("diagonal distance counts", [touching(cat, ball(40, 40)), touching(cat, ball(43, 43))], [true, false]);
    eq("a bigger sprite reaches further", touching({ ...cat, size: 200 }, ball(90)), true);
    eq("a smaller sprite reaches less", touching({ ...cat, size: 50 }, ball(45)), false);
    eq("hidden sprites never touch", touching({ ...cat, visible: false }, ball(0)), false);
    eq("a sprite does not touch itself", touching(cat, cat), false);
    eq("a missing sprite is not touched", touching(cat, undefined), false);
    const p = program({ cat: [script(flag(), blk("forever", { body: [blk("iftouch", { s: "ball", body: [blk("addscore", { a: 1 })] })] }))] });
    eq("if touching runs its blocks every round while touching", run([S("cat"), S("ball", 50, 0)], p, 10).snaps[9].score, 10);
    eq("if touching skips them when apart", run([S("cat"), S("ball", 100, 0)], p, 10).snaps[9].score, 0);
    eq("if touching a hidden sprite skips them", run([S("cat"), S("ball", 50, 0, { visible: false })], p, 10).snaps[9].score, 0);
    const moving = program({ ball: [script(flag(), blk("goto", { a: 30, b: 0 }))], cat: [script(flag(), blk("wait", { a: 1 }), blk("iftouch", { s: "ball", body: [blk("addscore", { a: 5 })] }))] });
    eq("touching follows the sprite's real place", run([S("cat"), S("ball", 200, 100)], moving, 40).snaps[39].score, 5);
}

// ---------- levels ----------
let wrongRejected = 0;
{
    eq("levels are numbered 1..25 in order", LEVELS.map((l) => l.id), Array.from({ length: 25 }, (_, i) => i + 1));
    eq("there are five worlds with five levels", WORLDS.map((w) => levelsOfWorld(w.id).length), [5, 5, 5, 5, 5]);
    eq("level names are unique", new Set(LEVELS.map((l) => l.name)).size, LEVELS.length);
    eq("stars", [starsFor(5, 5), starsFor(7, 5), starsFor(8, 5)], [3, 2, 1]);
    const typesOf = (p: Program) => {
        const out = new Set<string>();
        const walk = (list: Block[]) => list.forEach((b) => (out.add(b.t), walk(b.body ?? [])));
        for (const scripts of Object.values(p.scripts)) {
            for (const s of scripts) {
                out.add(s.hat.t);
                walk(s.body);
            }
        }
        return out;
    };
    const idsOf = (p: Program) => {
        const ids: string[] = [];
        const walk = (list: Block[]) => list.forEach((b) => (ids.push(b.id), walk(b.body ?? [])));
        for (const scripts of Object.values(p.scripts)) {
            for (const s of scripts) {
                ids.push(s.id, s.hat.id);
                walk(s.body);
            }
        }
        return ids;
    };
    let wonAt = 0;
    for (const l of LEVELS) {
        const nm = `level ${l.id} ${l.name}`;
        const solved = run(l.sprites, l.solution, l.frames, l.inputs);
        ok(`${nm}: the stored solution wins`, l.check(solved));
        ok(`${nm}: the starting state does not win`, !l.check(run(l.sprites, l.start, l.frames, l.inputs)));
        ok(`${nm}: the solution did not hit the step limit`, solved.stopped === null);
        // it must be seen as won before the run ends: find the first frame where the goal holds
        let first = -1;
        for (let f = 1; f <= solved.snaps.length; f++) {
            if (l.check({ ...solved, snaps: solved.snaps.slice(0, f), events: solved.events.filter((e) => e.f < f) })) {
                first = f;
                break;
            }
        }
        ok(`${nm}: the goal is seen while the game runs`, first > 0 && first <= l.frames, `first win frame ${first}`);
        wonAt = Math.max(wonAt, first);
        const startTypes = typesOf(l.start);
        const bad = [...typesOf(l.solution)].filter((t) => !l.allow.includes(t as never) && !startTypes.has(t));
        ok(`${nm}: the solution only uses blocks in the palette`, bad.length === 0, bad.join());
        ok(`${nm}: palette has no duplicates`, new Set(l.allow).size === l.allow.length);
        ok(`${nm}: palette blocks exist`, l.allow.every((t) => !!SPECS[t]));
        const ids = idsOf(l.solution);
        ok(`${nm}: block ids are unique`, new Set(ids).size === ids.length);
        ok(`${nm}: sprites in the program are on the stage`, Object.keys(l.solution.scripts).every((id) => l.sprites.some((s) => s.id === id)) && Object.keys(l.start.scripts).every((id) => l.sprites.some((s) => s.id === id)));
        const targets: string[] = [];
        const walkT = (list: Block[]) => list.forEach((b) => ((b.t === "point" || b.t === "iftouch") && targets.push(b.s ?? ""), walkT(b.body ?? [])));
        for (const scripts of Object.values(l.solution.scripts)) for (const s of scripts) walkT(s.body);
        ok(`${nm}: point and touch targets exist`, targets.every((t) => l.sprites.some((s) => s.id === t)));
        ok(`${nm}: par is the size of the solution`, l.par === programSize(l.solution) && l.par >= 2);
        ok(`${nm}: the solution fits the block limit`, Object.keys(l.solution.scripts).every((id) => spriteSize(l.solution, id) <= MAX_BLOCKS));
        ok(`${nm}: marks and sprites are on the stage`, [...l.sprites, ...(l.marks ?? [])].every((m) => Math.abs(m.x) <= 240 && Math.abs(m.y) <= 180));
        ok(`${nm}: story, hint and name are filled in`, l.story.length > 10 && l.hint.length > 5 && l.name.length > 2);
        const clean = sanitizeProgram(JSON.parse(JSON.stringify(l.solution)));
        ok(`${nm}: the solution survives save and load`, !!clean && l.check(run(l.sprites, clean, l.frames, l.inputs)) && programSize(clean) === l.par);
    }
    // the variable blocks only appear in the last world
    for (const l of LEVELS.filter((x) => x.world < 5)) ok(`level ${l.id}: no score blocks before the last world`, !l.allow.some((t) => ["setscore", "addscore", "sayscore"].includes(t)));
    ok("the last world teaches the score", LEVELS.filter((x) => x.world === 5).some((x) => x.allow.includes("addscore")));
    ok("the slowest win is within the longest run", wonAt <= Math.max(...LEVELS.map((l) => l.frames)));

    // wrong programs: each one must NOT satisfy its level
    type Wrong = [number, string, Program];
    const L = (id: number): Level => LEVELS.find((l) => l.id === id)!;
    const cat = (...b: Block[]) => program({ cat: [script(flag(), ...b)] });
    const withStart = (id: number, extra: Record<string, ReturnType<typeof script>[]>): Program => {
        const base = cloneProgram(L(id).start);
        for (const [k, v] of Object.entries(extra)) base.scripts[k] = [...(base.scripts[k] ?? []).filter((s) => s.body.length > 0 || s.hat.t !== "flag"), ...v];
        return base;
    };
    const repeat = (a: number, ...body: Block[]) => blk("repeat", { a, body });
    const forever = (...body: Block[]) => blk("forever", { body });
    const wrongs: Wrong[] = [
        [1, "says Hi! instead", cat(sayB("Hi!"))],
        [1, "thinks instead of saying", cat(blk("think", { s: "Hello!", a: 2 }))],
        [2, "lines in the wrong order", cat(sayB("I am Cat"), sayB("Hi!"))],
        [2, "only the first line", cat(sayB("Hi!"))],
        [3, "too few steps", cat(repeat(5, blk("move", { a: 10 })))],
        [3, "one move", cat(blk("move", { a: 20 }))],
        [3, "walks backwards", cat(repeat(20, blk("move", { a: -20 })))],
        [4, "one turn", cat(blk("turn", { a: 90 }))],
        [4, "half a circle", cat(repeat(2, blk("turn", { a: 90 })))],
        [5, "wrong y", cat(blk("goto", { a: 140, b: -100 }))],
        [5, "wrong x", cat(blk("goto", { a: -140, b: 100 }))],
        [6, "one costume change", program({ robot: [script(flag(), blk("nextcostume"))] })],
        [6, "the same costume again", program({ robot: [script(flag(), repeat(4, blk("costume", { a: 2 }), blk("wait", { a: 0.5 })))] })],
        [7, "misses a corner", program({ robot: [script(flag(), blk("glide", { a: 1, b: 120, c: 100 }), blk("glide", { a: 1, b: 120, c: -100 }))] })],
        [7, "glides to the middle", program({ robot: [script(flag(), blk("glide", { a: 1, b: 0, c: 0 }))] })],
        [8, "no wall reached", program({ dragon: [script(flag(), repeat(5, blk("move", { a: 10 }), blk("bounce")))] })],
        [8, "no bounce", program({ dragon: [script(flag(), forever(blk("move", { a: 10 })))] })],
        [9, "no aiming", program({ robot: [script(flag(), repeat(40, blk("move", { a: 10 })))] })],
        [9, "aims but stops short", program({ robot: [script(flag(), blk("point", { s: "ball" }), repeat(5, blk("move", { a: 10 })))] })],
        [10, "never shows again", program({ dragon: [script(flag(), blk("hide"), sayB("Boo!"))] })],
        [10, "boo before showing", program({ dragon: [script(flag(), blk("hide"), sayB("Boo!"), blk("show"))] })],
        [11, "drum before meow", cat(blk("sound", { s: "drum" }), blk("sound", { s: "meow" }))],
        [11, "only a beep", cat(blk("sound", { s: "beep" }))],
        [12, "no message, both talk at once", program({ cat: [script(flag(), sayB("Hello!"))], robot: [script(flag(), sayB("Hi!"))] })],
        [12, "message nobody hears", program({ cat: [script(flag(), sayB("Hello!"), blk("broadcast", { s: "go" }))], robot: [script(blk("recv", { s: "your turn" }), sayB("Hi!"))] })],
        [13, "the robot never calls back", program({ cat: [script(flag(), sayB("Hello!"), blk("broadcast", { s: "your turn" })), script(blk("recv", { s: "my turn" }), sayB("Wow!"))], robot: [script(blk("recv", { s: "your turn" }), sayB("Hi!"))] })],
        [13, "no message at all", program({ cat: [script(flag(), sayB("Hello!"), blk("wait", { a: 2 }), sayB("Wow!"))], robot: [script(flag(), blk("wait", { a: 1 }), sayB("Hi!"))] })],
        [14, "says it at the start, not on tap", cat(sayB("Ouch!"))],
        [14, "taps but says Hi!", program({ cat: [script(blk("tap"), sayB("Hi!"))] })],
        [15, "dragon talks, cat stays", program({ dragon: [script(blk("tap"), sayB("Boo!"))] })],
        [15, "cat runs the wrong way", program({ dragon: [script(blk("tap"), sayB("Boo!"), blk("broadcast", { s: "run" }))], cat: [script(blk("recv", { s: "run" }), repeat(10, blk("move", { a: 20 })))] })],
        [16, "changes at once", cat(blk("nextbackdrop"))],
        [16, "only waits", cat(blk("wait", { a: 1 }))],
        [17, "talks but never changes the scene", cat(sayB("Once upon a time..."), sayB("Boo!"), sayB("Yay!"))],
        [17, "nobody speaks in the last scene", program({ cat: [script(flag(), sayB("Once upon a time..."), blk("nextbackdrop"), blk("broadcast", { s: "scene 2" }))], dragon: [script(blk("recv", { s: "scene 2" }), sayB("Boo!"), blk("nextbackdrop"))] })],
        [18, "only three rounds", program({ robot: [script(flag(), repeat(3, blk("nextcostume"), blk("turn", { a: 30 }), blk("wait", { a: 0.5 })))] })],
        [18, "dances but never spins", program({ robot: [script(flag(), forever(blk("nextcostume"), blk("wait", { a: 0.5 })))] })],
        [19, "walks first, dances after", cat(repeat(20, blk("move", { a: 10 })), repeat(6, blk("nextcostume"), blk("wait", { a: 0.5 })))],
        [19, "dances only", cat(repeat(6, blk("nextcostume"), blk("wait", { a: 0.5 })))],
        [20, "says it without checking", withStart(20, { cat: [script(flag(), sayB("Got you!"))] })],
        [20, "checks for a sprite that is not there", withStart(20, { cat: [script(flag(), forever(blk("iftouch", { s: "dragon", body: [sayB("Got you!")] })))] })],
        [21, "only the right key", cat(forever(blk("ifkey", { s: "right", body: [blk("changex", { a: 10 })] })))],
        [21, "keys swapped", cat(forever(blk("ifkey", { s: "right", body: [blk("changex", { a: -10 })] }), blk("ifkey", { s: "left", body: [blk("changex", { a: 10 })] })))],
        [22, "says it without touching", withStart(22, { cat: [script(flag(), sayB("Got you!"))] })],
        [22, "can only go right", withStart(22, { cat: [script(flag(), forever(blk("ifkey", { s: "right", body: [blk("changex", { a: 10 })] }), blk("iftouch", { s: "ball", body: [sayB("Got you!", 1)] })))] })],
        [23, "two points a tap", withStart(23, { ball: [script(blk("tap"), blk("addscore", { a: 2 }), blk("sayscore", { a: 1 }))] })],
        [23, "counts but never says", withStart(23, { ball: [script(blk("tap"), blk("addscore", { a: 1 }))] })],
        [24, "a point every frame", withStart(24, { cat: [script(flag(), forever(blk("iftouch", { s: "ball", body: [blk("addscore", { a: 1 })] })))] })],
        [24, "never scores", withStart(24, { cat: [script(flag(), blk("setscore", { a: 0 }), forever(blk("iftouch", { s: "ball", body: [sayB("Hi!", 1)] })))] })],
        [25, "only one friend talks", program({ cat: [script(flag(), sayB("Hello!"), blk("sound", { s: "meow" }), blk("nextbackdrop"), blk("broadcast", { s: "go" }))] })],
        [25, "no sound", program({ cat: [script(flag(), sayB("Hello!"), blk("broadcast", { s: "go" }))], dragon: [script(blk("recv", { s: "go" }), blk("nextbackdrop"), sayB("Boo!"))] })],
    ];
    ok("at least 30 wrong programs are tried", wrongs.length >= 30);
    for (const [id, why, p] of wrongs) {
        const l = L(id);
        const good = l.check(run(l.sprites, p, l.frames, l.inputs));
        ok(`level ${id} must reject: ${why}`, !good);
        if (!good) wrongRejected++;
    }
    ok("every level has a wrong program tried", LEVELS.every((l) => wrongs.some((w) => w[0] === l.id)));
}

// ---------- block editing ----------
{
    const base = (): Program => program({ cat: [script(flag(), blk("move", { a: 10 }), blk("say", { s: "Hi!", a: 1 }))] });
    const p0 = base();
    const sc = p0.scripts.cat[0];
    const frozen = JSON.stringify(p0);
    const res = (r: ReturnType<typeof addBlock>) => {
        if (!r.ok) throw new Error(`edit failed: ${r.why}`);
        return r.program;
    };
    // insert
    const ins = res(addBlock(p0, { script: sc.id }, blk("turn", { a: 15 }), 1));
    eq("insert in the middle", ins.scripts.cat[0].body.map((b) => b.t), ["move", "turn", "say"]);
    eq("insert at the end by default", res(addBlock(p0, { script: sc.id }, blk("show"))).scripts.cat[0].body.map((b) => b.t), ["move", "say", "show"]);
    eq("insert at the start", res(addBlock(p0, { script: sc.id }, blk("show"), 0)).scripts.cat[0].body[0].t, "show");
    eq("an index too big goes to the end", res(addBlock(p0, { script: sc.id }, blk("show"), 99)).scripts.cat[0].body.length, 3);
    eq("editing never changes the old program", JSON.stringify(p0), frozen);
    // nest
    const rep = blk("repeat", { a: 3 });
    const withRep = res(addBlock(p0, { script: sc.id }, rep, 0));
    const inRep = res(addBlock(withRep, { script: sc.id, container: rep.id }, blk("wait", { a: 1 })));
    eq("put a block inside repeat", inRep.scripts.cat[0].body[0].body?.map((b) => b.t), ["wait"]);
    const inIf = res(addBlock(inRep, { script: sc.id, container: rep.id }, blk("iftouch", { s: "ball" })));
    const ifId = inIf.scripts.cat[0].body[0].body![1].id;
    const inIf2 = res(addBlock(inIf, { script: sc.id, container: ifId }, blk("hide")));
    eq("nest if inside repeat", inIf2.scripts.cat[0].body[0].body![1].body?.map((b) => b.t), ["hide"]);
    eq("locate finds a nested block", [locate(inIf2, ifId)?.container, locate(inIf2, ifId)?.index], [rep.id, 1]);
    // limits
    const deep = (): Program => {
        let p = program({ cat: [script(flag())] });
        const id = p.scripts.cat[0].id;
        let container: string | undefined;
        for (let i = 0; i < MAX_DEPTH; i++) {
            const c = blk("repeat", { a: 2 });
            p = res(addBlock(p, { script: id, container }, c));
            container = c.id;
        }
        p.scripts.cat[0].hat.id = "deep"; // marker, ids stay unique
        return p;
    };
    const dp = deep();
    const innerId = locate(dp, dp.scripts.cat[0].body[0].body![0].body![0].id)!.block.id;
    const tooDeep = addBlock(dp, { script: dp.scripts.cat[0].id, container: innerId }, blk("forever"));
    eq("a fourth nested loop is refused", tooDeep.ok ? "ok" : tooDeep.why, "depth");
    eq("a plain block still fits in the deepest loop", addBlock(dp, { script: dp.scripts.cat[0].id, container: innerId }, blk("move")).ok, true);
    let full: Program = program({ cat: [script(flag())] });
    for (let i = 0; i < MAX_BLOCKS - 1; i++) full = res(addBlock(full, { script: full.scripts.cat[0].id }, blk("move")));
    eq("a sprite can hold exactly the block limit", spriteSize(full, "cat"), MAX_BLOCKS);
    const over = addBlock(full, { script: full.scripts.cat[0].id }, blk("move"));
    eq("one more block is refused", over.ok ? "ok" : over.why, "full");
    eq("a hat cannot go in a body", (() => { const r = addBlock(p0, { script: sc.id }, blk("flag")); return r.ok ? "ok" : r.why; })(), "hat");
    eq("a missing script is reported", (() => { const r = addBlock(p0, { script: "nope" }, blk("move")); return r.ok ? "ok" : r.why; })(), "missing");
    eq("a missing container is reported", (() => { const r = addBlock(p0, { script: sc.id, container: "nope" }, blk("move")); return r.ok ? "ok" : r.why; })(), "missing");
    let many: Program = program({ cat: [] });
    for (let i = 0; i < MAX_SCRIPTS; i++) many = (() => { const r = addScript(many, "cat", blk("flag"), `s${i}`); if (!r.ok) throw new Error(r.why); return r.program; })();
    eq("a sprite can hold six scripts, not seven", (() => { const r = addScript(many, "cat", blk("flag"), "s9"); return r.ok ? "ok" : r.why; })(), "scripts");
    eq("only hats start a script", (() => { const r = addScript(p0, "cat", blk("move"), "z"); return r.ok ? "ok" : r.why; })(), "hat");
    // move
    const [b1, b2, b3] = (() => {
        const x = blk("move"), y = blk("turn"), z = blk("say");
        return [x, y, z];
    })();
    const three = program({ cat: [script(flag(), b1, b2, b3)] });
    const sid = three.scripts.cat[0].id;
    eq("move the last block to the front", res(moveBlock(three, b3.id, { script: sid }, 0)).scripts.cat[0].body.map((b) => b.id), [b3.id, b1.id, b2.id]);
    eq("move the first block to the end (index counts without it)", res(moveBlock(three, b1.id, { script: sid }, 2)).scripts.cat[0].body.map((b) => b.id), [b2.id, b3.id, b1.id]);
    eq("move to the same place changes nothing", res(moveBlock(three, b2.id, { script: sid }, 1)).scripts.cat[0].body.map((b) => b.id), [b1.id, b2.id, b3.id]);
    const r3 = blk("repeat", { a: 2 });
    const wr = res(addBlock(three, { script: sid }, r3));
    const moved = res(moveBlock(wr, b2.id, { script: sid, container: r3.id }));
    eq("move a block into a repeat", [moved.scripts.cat[0].body.map((b) => b.t), moved.scripts.cat[0].body[2].body?.map((b) => b.t)], [["move", "say", "repeat"], ["turn"]]);
    const out = res(moveBlock(moved, b2.id, { script: sid }, 0));
    eq("move a block out of a repeat", [out.scripts.cat[0].body.map((b) => b.t), out.scripts.cat[0].body[3].body?.length], [["turn", "move", "say", "repeat"], 0]);
    eq("a loop cannot move into itself", (() => { const r = moveBlock(moved, r3.id, { script: sid, container: r3.id }); return r.ok ? "ok" : r.why; })(), "loop");
    const nestedIn = res(addBlock(moved, { script: sid, container: r3.id }, blk("forever")));
    const fid = nestedIn.scripts.cat[0].body[2].body![1].id;
    eq("a loop cannot move into its own child", (() => { const r = moveBlock(nestedIn, r3.id, { script: sid, container: fid }); return r.ok ? "ok" : r.why; })(), "loop");
    eq("a moved C block takes its inside along", res(moveBlock(nestedIn, r3.id, { script: sid }, 0)).scripts.cat[0].body[0].body?.length, 2);
    eq("a hat cannot be moved", (() => { const r = moveBlock(three, three.scripts.cat[0].hat.id, { script: sid }); return r.ok ? "ok" : r.why; })(), "hat");
    eq("moving a missing block is reported", (() => { const r = moveBlock(three, "ghost", { script: sid }); return r.ok ? "ok" : r.why; })(), "missing");
    const failedMove = moveBlock(three, b1.id, { script: "nope" });
    eq("a failed move leaves the old program alone", [failedMove.ok, three.scripts.cat[0].body.length], [false, 3]);
    // move between two scripts
    const two = program({ cat: [script(flag(), b1, b2), script(blk("tap"))] });
    eq("move between scripts", (() => { const r = res(moveBlock(two, b1.id, { script: two.scripts.cat[1].id })); return [r.scripts.cat[0].body.length, r.scripts.cat[1].body.length]; })(), [1, 1]);
    // delete
    const del = removeBlock(wr, r3.id);
    eq("delete a block", del.scripts.cat[0].body.map((b) => b.id), [b1.id, b2.id, b3.id]);
    eq("delete a loop and what is inside", programSize(removeBlock(nestedIn, r3.id)), 3);
    eq("delete a block deep inside", locate(removeBlock(nestedIn, fid), fid), null);
    eq("delete a hat deletes the script", removeBlock(two, two.scripts.cat[1].hat.id).scripts.cat.length, 1);
    eq("delete something missing changes nothing", JSON.stringify(removeBlock(two, "ghost")), JSON.stringify(two));
    // tap-to-add after a block
    const afterB1 = res(addAfter(three, b1.id, blk("show")));
    eq("add after a block", afterB1.scripts.cat[0].body.map((b) => b.t), ["move", "show", "turn", "say"]);
    eq("add after a hat goes first", res(addAfter(three, three.scripts.cat[0].hat.id, blk("show"))).scripts.cat[0].body[0].t, "show");
    eq("add after a block inside a loop stays in the loop", res(addAfter(moved, b2.id, blk("show"))).scripts.cat[0].body[2].body?.map((b) => b.t), ["turn", "show"]);
    // fields
    const w = blk("wait", { a: 1 });
    const wp = program({ cat: [script(flag(), w, blk("turn", { a: 90 }), blk("move", { a: 10 }), blk("say", { s: "Hi!", a: 2 }))] });
    const val = (p: Program, i: number, k: "a" | "s") => p.scripts.cat[0].body[i][k];
    eq("set a number", val(setField(wp, w.id, { a: 3 }), 0, "a"), 3);
    eq("numbers stay in range (too big)", val(setField(wp, w.id, { a: 99 }), 0, "a"), 10);
    eq("numbers stay in range (too small)", val(setField(wp, w.id, { a: 0 }), 0, "a"), 0.5);
    eq("numbers snap to the step", val(setField(wp, w.id, { a: 1.3 }), 0, "a"), 1.5);
    const turnId = wp.scripts.cat[0].body[1].id;
    eq("turn snaps to 15 degrees", val(setField(wp, turnId, { a: 22 }), 1, "a"), 15);
    eq("turn can be negative", val(setField(wp, turnId, { a: -90 }), 1, "a"), -90);
    eq("nudge up by one step", val(nudge(wp, w.id, "a", 0.5), 0, "a"), 1.5);
    eq("nudge down by a big step", val(nudge(wp, w.id, "a", -2), 0, "a"), 0.5);
    eq("nudge stops at the top", val(nudge(wp, turnId, "a", 5000), 1, "a"), 360);
    const sayId = wp.scripts.cat[0].body[3].id;
    eq("set the words", val(setField(wp, sayId, { s: "Wow!" }), 3, "s"), "Wow!");
    eq("words do not clamp numbers", val(setField(wp, sayId, { s: "Wow!" }), 3, "a"), 2);
    const recvScript = script(blk("recv", { s: "go" }));
    eq("a hat's message can change", setField(program({ cat: [recvScript] }), recvScript.hat.id, { s: "run" }).scripts.cat[0].hat.s, "run");
    // ids
    eq("next id number is above every id", nextIdNumber(program({ cat: [script(blk("flag"), blk("move"))] })) > 0, true);
    eq("next id reads u-numbers", nextIdNumber({ scripts: { cat: [{ id: "u7", hat: { id: "u12", t: "flag" }, body: [{ id: "u30", t: "move" }] }] } }), 31);
    ok("makeBlock fills in the defaults", (() => { const b = makeBlock("say", "x"); return b.s === "Hello!" && b.a === 2; })());
    ok("makeBlock picks the first other sprite as target", makeBlock("point", "x", ["ball", "robot"]).s === "ball" && makeBlock("iftouch", "y", ["robot"]).s === "robot");
    ok("C blocks start with an empty body", Array.isArray(makeBlock("repeat", "x").body) && makeBlock("repeat", "x").body?.length === 0);
}

// ---------- save and load ----------
{
    const free = program({
        cat: [script(blk("tap"), blk("say", { s: "Ouch!", a: 1 }), blk("sound", { s: "pop" })), script(flag(), blk("forever", { body: [blk("move", { a: 20 }), blk("bounce")] }))],
        ball: [script(blk("recv", { s: "go" }), blk("addscore", { a: 2 }))],
    });
    const save = { stars: { 1: 3, 4: 2, 25: 1 }, sound: false, project: free };
    const back = parseSave(serializeSave(save));
    eq("stars and sound come back", [back.stars, back.sound], [save.stars, false]);
    const sameRun = (p: Program) => JSON.stringify(run([S("cat"), S("ball", 100, 0)], p, 60, [{ frame: 4, kind: "tap", sprite: "cat" }]));
    eq("the saved project runs exactly as before", sameRun(back.project!), sameRun(free));
    eq("the saved project has the same size", programSize(back.project!), programSize(free));
    eq("loading twice changes nothing more", JSON.stringify(sanitizeProgram(back.project)), JSON.stringify(back.project));
    eq("no save gives the empty save", JSON.stringify(parseSave(null)), JSON.stringify(EMPTY_SAVE));
    eq("broken JSON gives the empty save", JSON.stringify(parseSave("{nope")), JSON.stringify(EMPTY_SAVE));
    eq("stars out of range are dropped", parseSave(JSON.stringify({ stars: { 1: 9, 2: 0, 3: 2.5, 4: "x", 5: 3, 99: 3 } })).stars, { 5: 3 });
    eq("a save without sound keeps sound on", parseSave("{}").sound, true);
    const dirty = {
        scripts: {
            cat: [
                { id: "a", hat: { id: "h", t: "flag" }, body: [{ id: "b", t: "move", a: 99999 }, { id: "b", t: "flag" }, { id: "c", t: "hack" }, { id: "d", t: "say", s: 5, a: "x" }, null] },
                { id: "a", hat: { id: "h", t: "move" }, body: [] },
                { id: "e", hat: { id: "q", t: "tap" }, body: [{ id: "r1", t: "repeat", a: 3, body: [{ id: "r2", t: "repeat", body: [{ id: "r3", t: "repeat", body: [{ id: "r4", t: "repeat", body: [] }, { id: "m", t: "move" }] }] }] }] },
            ],
            wizard: [{ id: "w", hat: { id: "wh", t: "flag" }, body: [] }],
        },
    };
    const clean = sanitizeProgram(dirty)!;
    eq("a damaged save is cleaned: numbers, unknown blocks, hats in bodies", clean.scripts.cat[0].body.map((b) => [b.t, b.s ?? b.a]), [["move", 100], ["say", "Hello!"]]);
    eq("a script that starts with a non-hat is dropped, the rest stays", clean.scripts.cat.length, 2);
    eq("unknown sprites are dropped", Object.keys(clean.scripts).includes("wizard"), false);
    const ids = new Set<string>();
    let dup = false;
    for (const s of clean.scripts.cat) {
        for (const id of [s.id, s.hat.id]) {
            if (ids.has(id)) dup = true;
            ids.add(id);
        }
        const walk = (list: Block[]) => list.forEach((b) => (ids.has(b.id) && (dup = true), ids.add(b.id), walk(b.body ?? [])));
        walk(s.body);
    }
    eq("duplicate ids are made unique", dup, false);
    const deepest = clean.scripts.cat[1].body[0].body![0].body![0];
    eq("loops nested too deep are cut", [deepest.t, deepest.body?.map((b) => b.t)], ["repeat", ["move"]]);
    eq("nothing to load gives null", [sanitizeProgram(null), sanitizeProgram("x"), sanitizeProgram({}), sanitizeProgram({ scripts: 4 })], [null, null, null, null]);
    eq("an empty project loads as empty scripts", JSON.stringify(parseSave(JSON.stringify({ project: { scripts: {} } })).project), JSON.stringify({ scripts: {} }));
}

if (failed > 0) {
    for (const [k, v] of problems) console.log(`✗ ${k}: ${v}`);
    console.log(`${failed} checks failed (${problems.size} different)`);
    process.exit(1);
}
console.log(`all good: ${LEVELS.length} levels in ${WORLDS.length} worlds: every stored solution wins, no starting state wins, ${wrongRejected} wrong programs are rejected; scheduler, motion, collision, editing and save checks passed (${checks} checks in all)`);
