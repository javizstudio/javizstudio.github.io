// Simple Machines: what the player controls, whether a level is solved, and what the meters show.
import { advantage, buildRope, fmtN, gearMA, gearTrain, plankTrade, pulleyTrade, pullsDown, rampTrade, ropeSegments, screwMA, screwTrade, seesawBalanced, seesawNet, wedgeMA, wedgeTrade, weightN, wheelMA, wheelTrade, type GearState, type RopeNode, type Trade } from "./physics";
import { pieceById, runChain } from "./contraption";
import { itemsOf, sceneById } from "./hunt-data";
import { LEVELS, type Level } from "./levels";

export type Ctl = {
    d: number; // the one number you slide: distance, radius, length, width, pitch or the chosen kid's weight
    m: number; // movable pulleys
    tie: "ceiling" | "load"; // where the rope end is tied
    down: boolean; // pull downwards over a fixed pulley
    list: number[]; // gear teeth (0 = no gear), or the class given to each lever example (0 = not chosen yet)
    ids: string[]; // chosen machines, tapped pictures, or contraption pieces ("" = empty slot)
};

const EPS = 1e-9;

export function startCtl(level: Level): Ctl {
    const c: Ctl = { d: 0, m: 0, tie: "ceiling", down: false, list: [], ids: [] };
    switch (level.kind) {
        case "seesaw":
        case "fulcrum":
        case "wheel":
        case "ramp":
        case "wedge":
        case "screw":
            c.d = level.start;
            break;
        case "pickkid":
            c.d = level.kids[0];
            break;
        case "sort":
            c.list = level.items.map(() => 0);
            break;
        case "gears":
            c.d = level.outs[0];
            c.list = Array.from({ length: level.slots }, () => 0);
            break;
        case "build":
            c.ids = Array.from({ length: level.slots }, () => "");
            break;
        default:
            break;
    }
    return c;
}

/** The numbers the slider can take */
export function sliderValues(level: Level): number[] {
    if (!("min" in level)) return [];
    const out: number[] = [];
    for (let v = level.min; v <= level.max + 1e-9; v += level.step) out.push(Math.round(v * 1000) / 1000);
    return out;
}

export const ropeOf = (c: Ctl): RopeNode[] => buildRope(c.m, c.tie, c.down);

export const gearChain = (level: Level & { kind: "gears" }, c: Ctl): number[] => [level.driver.teeth, ...c.list.filter((t) => t > 0), c.d];
export const gearStates = (level: Level & { kind: "gears" }, c: Ctl): GearState[] => gearTrain(gearChain(level, c), level.driver.rpm, level.driver.dir);

/** The trade for levels with forces. Lengths are in metres, forces in newtons. */
export function readout(level: Level, c: Ctl): Trade | null {
    switch (level.kind) {
        case "fulcrum":
            return plankTrade(level.plank, c.d, weightN(level.loadKg), 0.3);
        case "wheel":
            return wheelTrade(level.load, level.axle / 100, c.d / 100, 1);
        case "pulley":
            return pulleyTrade(weightN(level.loadKg), ropeSegments(ropeOf(c)), level.lift);
        case "ramp":
            return rampTrade(weightN(level.loadKg), c.d, level.height);
        case "wedge":
            return wedgeTrade(level.split, level.length / 100, c.d / 100);
        case "screw":
            return screwTrade(level.load, level.radius / 1000, c.d / 1000, level.depth / c.d);
        default:
            return null;
    }
}

/** The most force the helper can use, for levels with forces */
export const maxEffort = (level: Level): number | null => ("maxEffort" in level ? level.maxEffort : "maxPush" in level ? level.maxPush : null);

/** The mechanical advantage shown to the player, or null */
export function advantageOf(level: Level, c: Ctl): number | null {
    switch (level.kind) {
        case "wheel":
            return wheelMA(c.d, level.axle);
        case "screw":
            return screwMA(level.radius, c.d);
        case "wedge":
            return wedgeMA(level.length, c.d);
        default: {
            const t = readout(level, c);
            return t ? advantage(t) : null;
        }
    }
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

export function mustUseOk(level: Level & { kind: "build" }, ids: string[]) {
    const machines = ids.map((id) => pieceById(id)?.machine);
    return level.mustUse.every((m) => ids.includes(m) || machines.includes(m as never));
}

export function solved(level: Level, c: Ctl): boolean {
    switch (level.kind) {
        case "seesaw":
            return seesawBalanced(level.left, [{ w: level.rightW, d: c.d }]);
        case "pickkid":
            return seesawBalanced([level.left], [{ w: c.d, d: level.rightD }]);
        case "fulcrum":
        case "wheel":
        case "ramp":
        case "wedge":
        case "screw": {
            const t = readout(level, c)!;
            return t.effort <= maxEffort(level)! + EPS;
        }
        case "pulley": {
            const nodes = ropeOf(c);
            const t = readout(level, c)!;
            return t.effort <= level.maxEffort + EPS && (!level.needDown || pullsDown(nodes));
        }
        case "sort":
            return c.list.every((v, i) => v === level.items[i].cls);
        case "gears": {
            const last = gearStates(level, c).at(-1)!;
            return last.dir === level.goal.dir && Math.abs(last.rpm - level.goal.rpm) < 0.5;
        }
        case "multi":
            return sameSet(c.ids, level.answer);
        case "hunt":
            return sameSet(c.ids, itemsOf(level.scene, level.target));
        case "build": {
            if (c.ids.some((id) => !id) || new Set(c.ids).size !== c.ids.length) return false;
            return runChain(level.start, c.ids).rang && mustUseOk(level, c.ids);
        }
    }
}

/** A friendly nudge after a wrong try */
export function hint(level: Level, c: Ctl): string {
    switch (level.kind) {
        case "seesaw": {
            const net = seesawNet(level.left, [{ w: level.rightW, d: c.d }]);
            return net > 0 ? `${level.who}'s side is too strong and drops. Slide ${level.who} closer to the middle.` : `The other side is stronger. Slide ${level.who} further out.`;
        }
        case "pickkid": {
            const net = seesawNet([level.left], [{ w: c.d, d: level.rightD }]);
            return net > 0 ? "That kid is too heavy for this spot. Try a lighter one." : "That kid is too light. Try a heavier one.";
        }
        case "fulcrum":
            return "Still too hard to push. Slide the fulcrum closer to the rock.";
        case "wheel":
            return "Still too hard to turn. A bigger wheel gives you more advantage.";
        case "pulley":
            if (level.needDown && !pullsDown(ropeOf(c)) && readout(level, c)!.effort <= level.maxEffort) return "Nice and light, but you must pull down. Add a fixed pulley at the top.";
            return "Still too heavy to pull. Add pulleys so that more rope pieces hold the load.";
        case "ramp":
            return "Too steep to push. A longer ramp is a gentler slope.";
        case "wedge":
            return "Too hard to push in. A thinner wedge works better.";
        case "screw":
            return "Too hard to twist. A finer thread (smaller pitch) helps.";
        case "sort":
            return c.list.some((v) => !v) ? "Give every example a class first." : "Some classes are wrong. Which part is in the middle: the pivot, the load or your effort?";
        case "gears": {
            const last = gearStates(level, c).at(-1)!;
            const dirOk = last.dir === level.goal.dir;
            const speedOk = Math.abs(last.rpm - level.goal.rpm) < 0.5;
            if (!dirOk && speedOk) return "The speed is right, but the last gear turns the wrong way. Add or remove a middle gear.";
            if (dirOk && !speedOk) return `The way is right, but the speed is ${Number(last.rpm.toFixed(1))} and you need ${level.goal.rpm}. Change the size of the last gear.`;
            return "Wrong way and wrong speed. Fix the size of the last gear, then the number of gears.";
        }
        case "multi":
            return c.ids.length === 0 ? "Pick the machines you can see." : "Not quite. Some picks are missing or do not belong.";
        case "hunt": {
            const want = itemsOf(level.scene, level.target);
            const wrong = c.ids.filter((id) => !want.includes(id)).length;
            const missed = want.filter((id) => !c.ids.includes(id)).length;
            return wrong > 0 ? `${wrong} of your picks ${wrong === 1 ? "is" : "are"} not right.${missed ? " You also missed some." : ""}` : `Good so far. You missed ${missed}.`;
        }
        case "build": {
            if (c.ids.every((id) => !id)) return "Fill the slots with pieces first.";
            const r = runChain(level.start, c.ids);
            if (!r.rang) return r.reason;
            if (new Set(c.ids).size !== c.ids.length) return "Each piece can be used only once.";
            return "It rings, but this level needs particular machines in the chain. Read the story again.";
        }
    }
}

/** Stars for a level: fewer wrong tries earn more */
export const starsFor = (wrongTries: number) => (wrongTries === 0 ? 3 : wrongTries <= 2 ? 2 : 1);

// ---------- used by the tests ----------

/** Every possible setting of the controls for a level (small spaces only) */
export function allCtl(level: Level): Ctl[] {
    const base = startCtl(level);
    const out: Ctl[] = [];
    switch (level.kind) {
        case "seesaw":
        case "fulcrum":
        case "wheel":
        case "ramp":
        case "wedge":
        case "screw":
            for (const d of sliderValues(level)) out.push({ ...base, d });
            break;
        case "pickkid":
            for (const d of level.kids) out.push({ ...base, d });
            break;
        case "sort": {
            const n = level.items.length;
            for (let k = 0; k < 3 ** n; k++) out.push({ ...base, list: Array.from({ length: n }, (_, i) => 1 + (Math.floor(k / 3 ** i) % 3)) });
            break;
        }
        case "pulley":
            for (let m = 0; m <= 3; m++) for (const tie of ["ceiling", "load"] as const) for (const down of [false, true]) out.push({ ...base, m, tie, down });
            break;
        case "gears": {
            const opts = [0, ...level.idlers];
            const n = level.slots;
            for (const d of level.outs) for (let k = 0; k < opts.length ** n; k++) out.push({ ...base, d, list: Array.from({ length: n }, (_, i) => opts[Math.floor(k / opts.length ** i) % opts.length]) });
            break;
        }
        case "multi":
            for (let k = 0; k < 2 ** level.options.length; k++) out.push({ ...base, ids: level.options.filter((_, i) => (k >> i) & 1) });
            break;
        case "hunt": {
            const items = sceneById(level.scene)!.items;
            for (let k = 0; k < 2 ** items.length; k++) out.push({ ...base, ids: items.filter((_, i) => (k >> i) & 1).map((i) => i.id) });
            break;
        }
        case "build": {
            const rec = (cur: string[]) => {
                if (cur.length === level.slots) return void out.push({ ...base, ids: cur });
                for (const id of level.pool) if (!cur.includes(id)) rec([...cur, id]);
            };
            rec([]);
            break;
        }
    }
    return out;
}

export const solutions = (level: Level) => allCtl(level).filter((c) => solved(level, c));
export const levelById = (id: string) => LEVELS.find((l) => l.id === id);
export { fmtN, gearMA };
