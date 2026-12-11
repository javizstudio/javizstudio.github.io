// Checks Simple Machines: lever balance and the mechanical advantage of every machine against hand-computed values,
// pulley rope counting, gear direction and speed, work in = work out, the contraption chain, and every level:
// solvable, not solved at the start, and wrong answers rejected.
// Run with: npm run test:machines
import { G, advantage, buildRope, flip, gearMA, gearTrain, leverClass, leverEffort, leverMA, leverTrade, plankTrade, pulleyTrade, pullsDown, rampMA, rampTrade, ropeSegments, screwMA, screwTrade, seesawBalanced, seesawNet, wedgeMA, wedgeTrade, wheelMA, wheelTrade, workIn, workOut, type RopeNode, type Trade } from "./physics";
import { PIECES, runChain } from "./contraption";
import { SCENES, itemsOf } from "./hunt-data";
import { LEVELS, MACHINES, WORLDS } from "./levels";
import { advantageOf, allCtl, gearChain, gearStates, hint, levelById, readout, sliderValues, solutions, solved, startCtl, starsFor, type Ctl } from "./game";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol = 1e-9) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
let checks = 0;

// ---------- levers: hand-computed ----------
{
    // 30 kg at 2 m balances 30 kg at 2 m; 40 kg at 1.5 m balances 20 kg at 3 m; 20 kg at 3 m vs 30 kg at 2 m
    eq("equal kids balance", seesawBalanced([{ w: 30, d: 2 }], [{ w: 30, d: 2 }]), true);
    eq("40@1.5 = 20@3", seesawBalanced([{ w: 40, d: 1.5 }], [{ w: 20, d: 3 }]), true);
    eq("20@3 = 30@2", seesawBalanced([{ w: 20, d: 3 }], [{ w: 30, d: 2 }]), true);
    eq("30@2 + 20@1 = 40@2", seesawBalanced([{ w: 30, d: 2 }, { w: 20, d: 1 }], [{ w: 40, d: 2 }]), true);
    eq("30@2 vs 30@3 does not balance", seesawBalanced([{ w: 30, d: 2 }], [{ w: 30, d: 3 }]), false);
    near("net is right minus left: 30@3 vs 30@2 = +30 kg m", seesawNet([{ w: 30, d: 2 }], [{ w: 30, d: 3 }]), 30);
    near("net is negative when the left side is stronger", seesawNet([{ w: 50, d: 2 }], [{ w: 30, d: 2 }]), -40);
    near("effort x effort dist = load x load dist: 100 N at 0.5 m, effort arm 2 m, push 25 N", leverEffort(100, 0.5, 2), 25);
    near("lever MA = effort arm / load arm = 4", leverMA(2, 0.5), 4);
    const t = plankTrade(4, 1, 400, 0.3); // load 1 m from the fulcrum, effort 3 m on the other side
    near("plank: push 400 x 1 / 3", t.effort, 400 / 3);
    near("plank: you move 0.3 x 3 = 0.9 m", t.effortDist, 0.9);
    near("plank: work 400 x 0.3 = 120 J in", workIn(t), 120, 1e-9);
    near("plank: work out is 120 J", workOut(t), 120, 1e-9);
    near("plank advantage 3", advantage(t), 3);
    checks += 14;
    // classes: pivot in the middle = 1, load in the middle = 2, effort in the middle = 3
    eq("seesaw is class 1", leverClass({ fulcrum: 5, effort: 9, load: 1 }), 1);
    eq("crowbar on a stone is class 1", leverClass({ fulcrum: 3, effort: 9, load: 0.5 }), 1);
    eq("wheelbarrow is class 2", leverClass({ fulcrum: 0, effort: 9, load: 3 }), 2);
    eq("nutcracker is class 2", leverClass({ fulcrum: 0, effort: 8, load: 2 }), 2);
    eq("tweezers are class 3", leverClass({ fulcrum: 0, effort: 5, load: 9 }), 3);
    eq("fishing rod is class 3", leverClass({ fulcrum: 1, effort: 3, load: 10 }), 3);
    eq("your arm is class 3", leverClass({ fulcrum: 0, effort: 1.5, load: 9 }), 3);
    eq("mirror image of a class 2 lever is still class 2", leverClass({ fulcrum: 10, effort: 1, load: 7 }), 2);
    checks += 8;
}

// ---------- other machines: hand-computed ----------
{
    near("wheel MA 10 cm / 2 cm = 5", wheelMA(10, 2), 5);
    near("wheel: 40 N at the axle needs 8 N at the rim", wheelTrade(40, 0.02, 0.1, 1).effort, 8);
    near("wheel: one turn, rim moves 2 pi 0.1 m", wheelTrade(40, 0.02, 0.1, 1).effortDist, 2 * Math.PI * 0.1);
    near("wheel: rim moves 5 times further", wheelTrade(40, 0.02, 0.1, 1).effortDist / wheelTrade(40, 0.02, 0.1, 1).loadDist, 5);
    near("ramp MA 5 m / 1 m = 5", rampMA(5, 1), 5);
    near("ramp: 1000 N up 1 m on a 5 m ramp needs 200 N", rampTrade(1000, 5, 1).effort, 200);
    near("ramp: 392 N up 1.2 m on 4 m = 117.6 N", rampTrade(392, 4, 1.2).effort, 117.6, 1e-9);
    near("wedge MA 12 / 2 = 6", wedgeMA(12, 2), 6);
    near("wedge: 600 N split with 12 cm / 2 cm needs 100 N", wedgeTrade(600, 0.12, 0.02).effort, 100);
    near("screw MA = 2 pi 30 mm / 2 mm", screwMA(30, 2), 30 * Math.PI);
    near("screw MA 2 pi 10 / 2 = 31.4159", screwMA(10, 2), 31.4159, 1e-4);
    near("screw: 300 N, r 30 mm, pitch 2 mm needs 300 x 2 / (2 pi 30) = 3.183 N", screwTrade(300, 0.03, 0.002, 1).effort, 3.1831, 1e-4);
    near("pulley: 588 N on 2 pieces = 294 N", pulleyTrade(588, 2, 2).effort, 294);
    near("pulley: you pull 4 m of rope to lift 2 m with 2 pieces", pulleyTrade(588, 2, 2).effortDist, 4);
    checks += 14;
}

// ---------- pulleys: the segment count comes from the rope layout ----------
{
    const count = (nodes: RopeNode[]) => ropeSegments(nodes);
    eq("a rope over one fixed pulley: 1 piece", count(["load", "fixed", "hand"]), 1);
    eq("one movable pulley, tied to the beam: 2 pieces", count(["ceiling", "movable", "hand"]), 2);
    eq("movable + fixed, pulling down: 2 pieces", count(["ceiling", "movable", "fixed", "hand"]), 2);
    eq("tied to the load over a fixed and a movable: 3 pieces", count(["load", "fixed", "movable", "hand"]), 3);
    eq("block and tackle 2 + 2: 4 pieces", count(["ceiling", "movable", "fixed", "movable", "fixed", "hand"]), 4);
    eq("block and tackle tied to the load: 5 pieces", count(["load", "fixed", "movable", "fixed", "movable", "hand"]), 5);
    eq("three movable pulleys tied to the load: 7", count(["load", "fixed", "movable", "fixed", "movable", "fixed", "movable", "hand"]), 7);
    let n = 0;
    for (let m = 0; m <= 3; m++)
        for (const tie of ["ceiling", "load"] as const)
            for (const down of [false, true]) {
                const nodes = buildRope(m, tie, down);
                const want = m === 0 ? 1 : 2 * m + (tie === "load" ? 1 : 0); // two pieces per movable pulley, plus one tied to the load
                eq(`built rope m=${m} ${tie} down=${down}`, count(nodes), want);
                eq(`direction m=${m} ${tie} down=${down}`, pullsDown(nodes), m === 0 ? down : down);
                if (nodes[0] !== "load" && nodes[0] !== "ceiling") fail("rope start", `rope starts at ${nodes[0]}`);
                if (nodes.filter((x) => x === "movable").length !== m) fail("movable count", `m=${m}`);
                n++;
            }
    eq("pulling over a fixed pulley at the end is a downward pull", pullsDown(["ceiling", "movable", "fixed", "hand"]), true);
    eq("pulling straight from a movable pulley is an upward pull", pullsDown(["ceiling", "movable", "hand"]), false);
    checks += 9 + n * 2;
}

// ---------- gears ----------
{
    const g = gearTrain([20, 10, 30], 60, "cw");
    eq("directions alternate", g.map((x) => x.dir), ["cw", "ccw", "cw"]);
    eq("speed = 60 x 20 / teeth", g.map((x) => x.rpm), [60, 120, 40]);
    const chain = gearTrain([12, 24, 12, 36, 18], 100, "ccw");
    eq("five gears alternate", chain.map((x) => x.dir), ["ccw", "cw", "ccw", "cw", "ccw"]);
    // the last gear's speed does not depend on the middle gears
    const direct = gearTrain([12, 18], 100, "cw")[1].rpm;
    near("middle gears do not change the final speed", chain[4].rpm, direct);
    near("100 x 12 / 18 by hand", direct, 66.6666666667, 1e-6);
    eq("flip twice is the same", flip(flip("cw")), "cw");
    near("gear MA (torque) = last / first teeth", gearMA([12, 24, 36]), 3);
    // power = torque x speed is the same at every gear (torque on gear i = 1 x teeth_i / teeth_0)
    for (const x of gearTrain([20, 10, 30, 45], 90, "cw")) near("torque x speed stays the same", ((x.teeth / 20) * x.rpm) / 90, 1, 1e-12);
    // meshing gears have the same tooth speed: teeth x rpm
    for (const x of gearTrain([20, 10, 30, 45], 90, "cw")) near("teeth passing per minute is equal", x.teeth * x.rpm, 1800, 1e-9);
    checks += 8 + 8;
}

// ---------- work in = work out ----------
{
    let n = 0;
    const same = (name: string, t: Trade) => {
        near(`work trade: ${name}`, workIn(t) / workOut(t), 1, 1e-12);
        if (!(t.effort > 0 && t.effortDist > 0)) fail(`work trade: ${name} positive`, JSON.stringify(t));
        n++;
    };
    for (const load of [10, 250, 980]) {
        for (const a of [0.2, 0.5, 1, 1.7]) {
            for (const b of [0.1, 0.5, 2, 3]) {
                same(`lever ${load} ${a} ${b}`, leverTrade(load, a, b, 0.4));
                same(`wheel ${load} ${a} ${b}`, wheelTrade(load, a / 10, b / 5, 2));
                same(`ramp ${load} ${a} ${b}`, rampTrade(load, a + b, a));
                same(`wedge ${load} ${a} ${b}`, wedgeTrade(load, b + 0.05, a / 20));
                same(`screw ${load} ${a} ${b}`, screwTrade(load, a / 10, b / 100, 7));
            }
        }
        for (const s of [1, 2, 3, 4, 5, 6, 7]) same(`pulley ${load} ${s}`, pulleyTrade(load, s, 1.5));
        // the rope: less force means more distance
        const two = pulleyTrade(load, 2, 1);
        const four = pulleyTrade(load, 4, 1);
        near("double the rope pieces: half the pull", four.effort * 2, two.effort, 1e-9);
        near("double the rope pieces: twice the rope", four.effortDist, two.effortDist * 2, 1e-9);
        n += 2;
    }
    // every level that shows a meter keeps work in = work out at every setting
    for (const level of LEVELS) {
        for (const c of allCtl(level)) {
            const t = readout(level, c);
            if (!t) continue;
            same(`level ${level.id} d=${c.d} m=${c.m} ${c.tie} ${c.down}`, t);
        }
    }
    checks += n;
}

// ---------- contraption chain ----------
{
    const run = (start: Parameters<typeof runChain>[0], ids: string[]) => runChain(start, ids);
    eq("ramp then lever rings the bell", run("push", ["ramp", "lever"]).rang, true);
    eq("an empty chain does not ring (start is a push, bell wants a push) only if there are slots", run("push", [""]).rang, false);
    eq("the lever cannot take a push directly", run("push", ["lever", "ramp"]).rang, false);
    eq("pulley needs a drop first", run("push", ["pulley"]).rang, false);
    eq("the whole simple-machine chain rings", run("push", ["ramp", "lever", "wedge", "pulley", "wheel", "gears", "screw"]).rang, true);
    eq("without the screw the chain ends in a spin", run("push", ["wedge", "pulley", "wheel"]).rang, false);
    eq("a gap breaks the chain", run("push", ["ramp", "", "lever"]).rang, false);
    eq("a gap is reported at the right slot", run("push", ["ramp", "", "lever"]).brokenAt, 1);
    eq("wrong order is reported at the first bad piece", run("push", ["ramp", "wedge"]).brokenAt, 1);
    eq("dominoes pass a push on", run("push", ["dominoes", "dominoes"]).rang, true);
    eq("a start that is a spin can use gears", run("spin", ["gears", "screw"]).rang, true);
    eq("steps are recorded", run("push", ["ramp", "lever"]).steps.map((s) => s.ok), [true, true]);
    // brute force: a chain rings exactly when the signals line up (independent walk over the table)
    const table: Record<string, [string, string]> = { ramp: ["push", "roll"], lever: ["roll", "push"], wedge: ["push", "drop"], pulley: ["drop", "pull"], wheel: ["pull", "spin"], gears: ["spin", "spin"], screw: ["spin", "push"], dominoes: ["push", "push"] };
    const ids = Object.keys(table);
    let seqs = 0;
    let rings = 0;
    const walk = (cur: string[]) => {
        let sig = "push";
        let ok = true;
        for (const id of cur) {
            if (table[id][0] !== sig) {
                ok = false;
                break;
            }
            sig = table[id][1];
        }
        if (sig !== "push") ok = false;
        if (cur.length > 0) {
            eq(`chain ${cur.join(">")}`, runChain("push", cur).rang, ok);
            seqs++;
            if (ok) rings++;
        }
        if (cur.length < 4) for (const id of ids) walk([...cur, id]);
    };
    walk([]);
    eq("piece table matches the engine", PIECES.map((p) => [p.id, [p.takes, p.gives]]), Object.entries(table));
    checks += 13 + seqs;
    if (rings < 5) fail("chain brute force", "too few ringing chains");
}

// ---------- hunt scenes ----------
{
    for (const s of SCENES) {
        const ids = s.items.map((i) => i.id);
        eq(`scene ${s.id} item ids unique`, new Set(ids).size, ids.length);
        for (const i of s.items) if (!i.name || !i.why || !i.emoji) fail(`scene ${s.id} item text`, i.id);
        if (s.items.length !== 12) fail(`scene ${s.id} size`, `${s.items.length}`);
    }
    eq("kitchen levers", itemsOf("kitchen", "lever").sort(), ["nutcracker", "opener", "scissors"]);
    eq("playground ramps", itemsOf("playground", "ramp").sort(), ["slide", "wramp"]);
    eq("garage screws", itemsOf("garage", "screw").sort(), ["bolt", "bulb", "clamp"]);
    checks += SCENES.length * 2 + 3;
}

// ---------- levels ----------
const HAND: Record<string, Partial<Ctl>> = {
    "see-1": { d: 2 },
    "see-2": { d: 3 },
    "see-3": { d: 24 },
    "see-4": { d: 2 },
    "ful-1": { d: 0.5 },
    "ful-2": { d: 0.25 },
    "cls-1": { list: [1, 2, 3] },
    "cls-2": { list: [1, 2, 3, 3] },
    "whl-1": { d: 5 },
    "whl-2": { d: 10 },
    "whl-3": { d: 4 },
    "pul-1": { m: 0, down: true },
    "pul-2": { m: 1 },
    "pul-3": { m: 2 },
    "pul-4": { m: 3, tie: "load" },
    "rmp-1": { d: 5 },
    "rmp-2": { d: 7 },
    "wdg-1": { d: 2 },
    "wdg-2": { d: 1 },
    "scr-1": { d: 2 },
    "scr-2": { d: 1 },
    "gear-1": { list: [20] },
    "gear-2": { d: 10, list: [20, 0] },
    "gear-3": { d: 36, list: [0, 0] },
    bike: { ids: ["wheel", "gears", "lever"] },
    opener: { ids: ["lever", "wedge", "wheel"] },
    "hunt-k": { ids: ["scissors", "nutcracker", "opener"] },
    "hunt-p": { ids: ["slide", "wramp"] },
    "hunt-g": { ids: ["bolt", "clamp", "bulb"] },
    "con-1": { ids: ["ramp", "lever"] },
    "con-2": { ids: ["wedge", "pulley", "wheel", "screw"] },
    "con-3": { ids: ["ramp", "lever", "wedge", "pulley", "wheel", "gears", "screw"] },
};
const WRONG: Record<string, Partial<Ctl>[]> = {
    "see-1": [{ d: 1 }, { d: 1.5 }, { d: 3 }, { d: 4 }],
    "see-2": [{ d: 2 }, { d: 2.5 }, { d: 4 }],
    "see-3": [{ d: 20 }, { d: 30 }, { d: 36 }],
    "see-4": [{ d: 1.5 }, { d: 3 }],
    "ful-1": [{ d: 2 }, { d: 1 }, { d: 3.5 }],
    "ful-2": [{ d: 0.5 }, { d: 1 }, { d: 2 }],
    "cls-1": [{ list: [0, 0, 0] }, { list: [1, 2, 2] }, { list: [3, 2, 1] }, { list: [1, 1, 1] }],
    "cls-2": [{ list: [1, 2, 3, 2] }, { list: [2, 2, 3, 3] }, { list: [1, 2, 3, 0] }],
    "whl-1": [{ d: 1 }, { d: 4.5 }],
    "whl-2": [{ d: 9 }, { d: 5 }],
    "whl-3": [{ d: 3.5 }, { d: 0.5 }],
    "pul-1": [{ m: 0, down: false }, { m: 1, down: false }, { m: 3, down: false }],
    "pul-2": [{ m: 0 }, { m: 0, down: true }],
    "pul-3": [{ m: 1 }, { m: 1, tie: "load" }, { m: 0 }],
    "pul-4": [{ m: 3, tie: "ceiling" }, { m: 2, tie: "load" }, { m: 0 }],
    "rmp-1": [{ d: 1.5 }, { d: 4.5 }],
    "rmp-2": [{ d: 6.5 }, { d: 1.5 }],
    "wdg-1": [{ d: 8 }, { d: 2.5 }],
    "wdg-2": [{ d: 4 }, { d: 1.5 }],
    "scr-1": [{ d: 10 }, { d: 3 }],
    "scr-2": [{ d: 4 }, { d: 2 }],
    "gear-1": [{ list: [0] }, { d: 40, list: [20] }, { d: 10, list: [20] }, { d: 10, list: [0] }],
    "gear-2": [{ d: 15, list: [20, 0] }, { d: 10, list: [0, 0] }, { d: 10, list: [20, 10] }, { d: 30, list: [20, 0] }],
    "gear-3": [{ d: 36, list: [12, 0] }, { d: 24, list: [0, 0] }, { d: 12, list: [0, 0] }, { d: 36, list: [24, 0] }],
    bike: [{ ids: [] }, { ids: ["wheel", "gears"] }, { ids: ["wheel", "gears", "lever", "wedge"] }, { ids: ["pulley", "ramp"] }],
    opener: [{ ids: [] }, { ids: ["lever", "wedge"] }, { ids: ["lever", "wedge", "screw"] }, { ids: ["wheel", "lever", "wedge", "pulley"] }],
    "hunt-k": [{ ids: [] }, { ids: ["scissors", "nutcracker"] }, { ids: ["scissors", "nutcracker", "opener", "knife"] }, { ids: ["knife", "tap", "jar"] }],
    "hunt-p": [{ ids: ["slide"] }, { ids: ["slide", "wramp", "seesaw"] }, { ids: ["seesaw"] }],
    "hunt-g": [{ ids: ["bolt", "clamp"] }, { ids: ["bolt", "clamp", "bulb", "axe"] }, { ids: ["axe", "driver", "hoist"] }],
    "con-1": [{ ids: ["lever", "ramp"] }, { ids: ["ramp", "pulley"] }, { ids: ["dominoes", "dominoes"] }, { ids: ["dominoes", "ramp"] }, { ids: ["ramp", ""] }],
    "con-2": [{ ids: ["wedge", "pulley", "wheel", "gears"] }, { ids: ["wedge", "pulley", "wheel", ""] }, { ids: ["ramp", "lever", "wedge", "pulley"] }, { ids: ["screw", "wheel", "pulley", "wedge"] }],
    "con-3": [{ ids: ["ramp", "lever", "wedge", "pulley", "wheel", "gears", ""] }, { ids: ["dominoes", "ramp", "lever", "wedge", "pulley", "wheel", "gears"] }, { ids: ["ramp", "lever", "wedge", "pulley", "wheel", "screw", "screw"] }],
};
{
    eq("32 levels", LEVELS.length, 32);
    const ids = LEVELS.map((l) => l.id);
    eq("level ids unique", new Set(ids).size, ids.length);
    eq("HAND has every level", Object.keys(HAND).sort(), [...ids].sort());
    for (let w = 0; w < WORLDS.length; w++) if (!LEVELS.some((l) => l.world === w)) fail("worlds", `world ${w} has no levels`);
    let wrongRejected = 0;
    let solvedChecks = 0;
    for (const level of LEVELS) {
        const id = level.id;
        if (!(level.world >= 0 && level.world < WORLDS.length)) fail(`${id} world`, "bad world");
        if (!level.title || !level.story || !level.tip) fail(`${id} text`, "missing text");
        if (level.story.length > 330) fail(`${id} story length`, "story too long for a kid");
        const start = startCtl(level);
        if (solved(level, start)) fail(`${id} start`, "solved at the start");
        const full: Ctl = { ...start, ...HAND[id] };
        if (!solved(level, full)) fail(`${id} hand solution`, "the known solution is rejected");
        else solvedChecks++;
        const sols = solutions(level);
        if (sols.length === 0) fail(`${id} solvable`, "no solution found");
        const all = allCtl(level);
        if (sols.length >= all.length) fail(`${id} too easy`, "every setting solves it");
        const norm = (c: Ctl) => JSON.stringify({ ...c, ids: [...c.ids].sort() });
        if (level.kind !== "build" && !sols.some((c) => norm(c) === norm(full))) fail(`${id} hand solution in brute force`, "not found among solutions");
        for (const w of WRONG[id] ?? []) {
            if (solved(level, { ...start, ...w })) fail(`${id} wrong answer`, `accepted ${JSON.stringify(w)}`);
            else wrongRejected++;
            if (!hint(level, { ...start, ...w })) fail(`${id} hint`, "empty hint");
        }
        if ((WRONG[id] ?? []).length < 2) fail(`${id} wrong list`, "need at least 2 wrong answers");
        // per kind facts
        switch (level.kind) {
            case "seesaw":
                if (level.left.length === 0) fail(`${id} kids`, "no kids");
                if (!sliderValues(level).includes(level.min)) fail(`${id} slider`, "bad slider");
                break;
            case "pickkid":
                if (new Set(level.kids).size < 3 || !level.kids.includes(HAND[id].d!)) fail(`${id} kids`, "need 3 distinct kids including the answer");
                eq(`${id} only one kid balances`, sols.length, 1);
                break;
            case "fulcrum": {
                const pushStart = readout(level, start)!.effort;
                const best = Math.min(...sols.map((c) => readout(level, c)!.effort));
                if (!(best < pushStart / 3)) fail(`${id} smallest push`, "best push should be much smaller than at the start");
                break;
            }
            case "sort":
                for (const it of level.items) eq(`${id} ${it.name} class from positions`, leverClass(it.parts), it.cls);
                eq(`${id} one solution`, sols.length, 1);
                break;
            case "pulley": {
                // lifting needs at least load / maxEffort rope pieces
                const need = Math.ceil((level.loadKg * G) / level.maxEffort - 1e-9);
                for (const c of sols) if (ropeSegments(buildRope(c.m, c.tie, c.down)) < need) fail(`${id} pieces`, "a solution with too few rope pieces");
                if (id === "pul-4") eq("pul-4 needs 7 pieces: only 3 movable tied to the load", sols.map((c) => [c.m, c.tie, c.down]), [[3, "load", false], [3, "load", true]]);
                break;
            }
            case "gears": {
                const gs = gearStates(level, full);
                const lastTeeth = gearChain(level, full).at(-1)!;
                near(`${id} out speed by hand`, gs.at(-1)!.rpm, (level.driver.rpm * level.driver.teeth) / lastTeeth, 1e-9);
                break;
            }
            case "multi":
                if (new Set(level.options).size !== level.options.length || !level.answer.every((a) => level.options.includes(a))) fail(`${id} options`, "bad options");
                if (!level.answer.every((a) => a in MACHINES)) fail(`${id} machine names`, "bad name");
                break;
            case "hunt":
                if (itemsOf(level.scene, level.target).length < 2) fail(`${id} hunt`, "needs 2 or more targets");
                break;
            case "build":
                for (const p of level.pool) if (!PIECES.some((q) => q.id === p)) fail(`${id} pool`, `unknown piece ${p}`);
                if (level.slots > level.pool.length) fail(`${id} pool size`, "fewer pieces than slots");
                if (id === "con-2") eq("con-2 has one solution", sols.map((c) => c.ids), [["wedge", "pulley", "wheel", "screw"]]);
                break;
            default:
                break;
        }
        // advantage shown on screen matches the formulas
        const adv = advantageOf(level, full);
        if (level.kind === "wheel") near(`${id} advantage`, adv!, full.d / level.axle, 1e-9);
        if (level.kind === "ramp") near(`${id} advantage`, adv!, full.d / level.height, 1e-9);
        if (level.kind === "wedge") near(`${id} advantage`, adv!, level.length / full.d, 1e-9);
        if (level.kind === "screw") near(`${id} advantage`, adv!, (2 * Math.PI * level.radius) / full.d, 1e-9);
    }
    // hand-computed meter numbers for four levels
    near("ful-1 push at 0.5 m: 490 x 0.5 / 3.5", readout(levelById("ful-1")!, { ...startCtl(levelById("ful-1")!), d: 0.5 })!.effort, 70, 1e-9);
    near("whl-1 push at 5 cm: 6 N", readout(levelById("whl-1")!, { ...startCtl(levelById("whl-1")!), d: 5 })!.effort, 6, 1e-9);
    near("pul-2 pull with one movable pulley: 588 / 2", readout(levelById("pul-2")!, { ...startCtl(levelById("pul-2")!), m: 1 })!.effort, 294, 1e-9);
    near("rmp-1 push on a 5 m ramp: 392 x 1.2 / 5", readout(levelById("rmp-1")!, { ...startCtl(levelById("rmp-1")!), d: 5 })!.effort, 94.08, 1e-9);
    eq("stars", [starsFor(0), starsFor(1), starsFor(2), starsFor(3), starsFor(9)], [3, 2, 2, 1, 1]);
    checks += 5;
    // the first rock: only fulcrum spots at or under 0.75 m work
    eq("ful-1 solutions", solutions(levelById("ful-1")!).map((c) => c.d), [0.25, 0.5, 0.75]);
    eq("ful-2 solution", solutions(levelById("ful-2")!).map((c) => c.d), [0.25]);
    eq("rmp-1 solutions start at 5 m", solutions(levelById("rmp-1")!).map((c) => c.d)[0], 5);
    eq("whl-3 solutions start at 4 cm", solutions(levelById("whl-3")!).map((c) => c.d)[0], 4);
    eq("gear-2 needs exactly one middle gear", solutions(levelById("gear-2")!).every((c) => c.list.filter((t) => t > 0).length === 1 && c.d === 10), true);
    eq("gear-3 final gear is 36", solutions(levelById("gear-3")!).every((c) => c.d === 36), true);
    if (failed === 0) {
        const kinds = new Set(LEVELS.map((l) => l.kind)).size;
        console.log(`all good: ${LEVELS.length} levels in ${WORLDS.length} worlds (${kinds} kinds) are solvable, none solved at the start, ${wrongRejected} wrong answers rejected, ${solvedChecks} hand solutions confirmed, ${checks} formula checks`);
    }
}

for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
if (failed) {
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
