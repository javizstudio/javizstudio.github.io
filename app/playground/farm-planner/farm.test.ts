// Checks Farm Planner: schedule validation on hand-made plans, the critical path method on textbook networks and
// against path enumeration, EDD / SPT / WSPT against brute force, list scheduling, the optimiser against a plain
// brute force, the seeded weather, and every level (solvable, not solved at the start, wrong answers rejected).
// Run with: npm run test:farm
import { cpm, withDelay, type Act } from "./cpm";
import { check, solutionFor, bestValue, type Answer } from "./goal";
import { LEVELS, formatSchedule, parseSchedule, WORLDS } from "./levels";
import { optimize } from "./optimize";
import { SOL } from "./solutions";
import { earliestSlot, inOrder, listSchedule, objectiveValue, overrun, runWeek, validate, type Job, type Problem, type Rule, type Schedule } from "./schedule";
import { expectedRainShare, mulberry32, weather } from "./weather";

let failed = 0;
let checks = 0;
const fail = (where: string, msg: string) => {
    failed++;
    console.log(`✗ ${where}: ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const yes = (name: string, cond: boolean, extra = "") => {
    checks++;
    if (!cond) fail(name, extra || "was false");
};

const job = (id: string, dur: number, extra: Partial<Job> = {}): Job => ({ id, name: id, icon: "x", dur, kind: "a", value: 1, ...extra });
const prob = (jobs: Job[], extra: Partial<Problem> = {}): Problem => ({ slots: 10, lanes: 1, jobs, rain: new Array<boolean>(10).fill(false), switchCost: 0, resources: [], seed: 1, ...extra });
const kinds = (s: Schedule, p: Problem) => validate(p, s).issues.filter((i) => i.blocking).map((i) => i.kind);

// ---------- 1. validation on hand-made schedules ----------
let hand = 0;
const c0 = checks;
{
    const p = prob([job("a", 2), job("b", 2), job("c", 1, { deps: ["a"] })]);
    eq("a clean plan is valid", validate(p, { a: { start: 0, lane: 0 }, b: { start: 2, lane: 0 }, c: { start: 4, lane: 0 } }).valid, true);
    eq("overlap on one worker", kinds({ a: { start: 0, lane: 0 }, b: { start: 1, lane: 0 } }, p), ["clash"]);
    eq("same time on two workers is fine", validate(prob([job("a", 2), job("b", 2)], { lanes: 2 }), { a: { start: 0, lane: 0 }, b: { start: 0, lane: 1 } }).valid, true);
    eq("touching jobs do not overlap", validate(p, { a: { start: 0, lane: 0 }, b: { start: 2, lane: 0 } }).valid, true);
    eq("job starts before its prerequisite ends", kinds({ a: { start: 0, lane: 0 }, c: { start: 1, lane: 0 } }, p), ["dependency"]);
    eq("job without its prerequisite planned", kinds({ c: { start: 3, lane: 0 } }, p), ["dependency"]);
    eq("a prerequisite planned after the job", kinds({ a: { start: 5, lane: 0 }, c: { start: 2, lane: 0 } }, p), ["dependency"]);
    eq("outside the board", kinds({ a: { start: 9, lane: 0 } }, p), ["bounds"]);
    eq("negative start", kinds({ a: { start: -1, lane: 0 } }, p), ["bounds"]);
    eq("worker that does not exist", kinds({ a: { start: 0, lane: 1 } }, p), ["bounds"]);
    eq("wrong length for a fixed card", kinds({ a: { start: 0, lane: 0, dur: 3 } }, p), ["size"]);
    const w = prob([job("m", 1, { window: [2, 4] }), job("r", 1, { release: 3 })]);
    eq("window: too early", kinds({ m: { start: 1, lane: 0 } }, w), ["window"]);
    eq("window: too late (ends after the window)", kinds({ m: { start: 4, lane: 0 } }, w), ["window"]);
    eq("window: inside", validate(w, { m: { start: 3, lane: 0 } }).valid, true);
    eq("release: before it", kinds({ r: { start: 2, lane: 0 } }, w), ["window"]);
    const d = prob([job("a", 2, { deadline: 3, value: 10, decay: 4 }), job("b", 1, { deadline: 9 })]);
    const late = validate(d, { a: { start: 2, lane: 0 }, b: { start: 4, lane: 0 } });
    eq("deadline: late job is a warning, not an error", [late.valid, late.lateJobs, late.lateness.a, late.maxLateness, late.totalTardiness], [true, ["a"], 1, 1, 1]);
    eq("deadline: points drop with lateness", late.score, 10 - 4 + 1);
    eq("deadline: on time keeps all points", validate(d, { a: { start: 0, lane: 0 }, b: { start: 4, lane: 0 } }).score, 11);
    eq("deadline: tardiness never makes points negative", validate(d, { a: { start: 8, lane: 0 }, b: { start: 0, lane: 0 } }).score, 1);
    const r = prob([job("o", 2, { outdoor: true }), job("i", 2)], { rain: [false, false, true, true, false, false, false, false, false, false] });
    eq("outdoor job in the rain", kinds({ o: { start: 1, lane: 0 } }, r), ["rain"]);
    eq("outdoor job before the rain", validate(r, { o: { start: 0, lane: 0 } }).valid, true);
    eq("indoor job in the rain is fine", validate(r, { i: { start: 2, lane: 0 } }).valid, true);
    const sw = prob([job("x", 1, { kind: "barn" }), job("y", 1, { kind: "field" }), job("z", 1, { kind: "barn" })], { switchCost: 1 });
    eq("switching place needs a gap", kinds({ x: { start: 0, lane: 0 }, y: { start: 1, lane: 0 } }, sw), ["switch"]);
    eq("switching place with a gap is fine", validate(sw, { x: { start: 0, lane: 0 }, y: { start: 2, lane: 0 } }).valid, true);
    eq("same place needs no gap", validate(sw, { x: { start: 0, lane: 0 }, z: { start: 1, lane: 0 } }).valid, true);
    const t = prob([job("p", 2, { needs: ["tractor"] }), job("q", 2, { needs: ["tractor"] }), job("n", 2)], { lanes: 3, resources: ["tractor"] });
    eq("one tractor, two jobs at once", kinds({ p: { start: 0, lane: 0 }, q: { start: 1, lane: 1 } }, t), ["resource"]);
    eq("one tractor, taking turns", validate(t, { p: { start: 0, lane: 0 }, q: { start: 2, lane: 1 }, n: { start: 0, lane: 2 } }).valid, true);
    const f = prob([job("f", 1, { flex: [1, 3] })]);
    eq("flexible card inside its range", validate(f, { f: { start: 0, lane: 0, dur: 3 } }).valid, true);
    eq("flexible card too long", kinds({ f: { start: 0, lane: 0, dur: 4 } }, f), ["size"]);
    eq("flexible card too short", kinds({ f: { start: 0, lane: 0, dur: 0 } }, f), ["size"]);
    // idle time and utilisation: worker 0 works 0-1 and 3-4 (idle 1,2), worker 1 works 0-2
    const u = prob([job("a", 1), job("b", 1), job("c", 3)], { lanes: 2 });
    const ur = validate(u, { a: { start: 0, lane: 0 }, b: { start: 3, lane: 0 }, c: { start: 0, lane: 1 } });
    eq("idle slots between jobs on a worker", ur.idle, 2);
    eq("makespan, busy and utilisation", [ur.makespan, ur.busy, Math.round(ur.utilisation * 1000) / 1000], [4, 5, 0.625]);
    eq("completion sums", [ur.totalCompletion, ur.weightedCompletion], [1 + 4 + 3, 1 + 4 + 3]);
    hand = checks - c0;
}

// ---------- 2. critical path method ----------
const hillier: Act[] = [
    { id: "A", dur: 2 }, { id: "B", dur: 4, deps: ["A"] }, { id: "C", dur: 10, deps: ["B"] }, { id: "D", dur: 6, deps: ["C"] }, { id: "E", dur: 4, deps: ["C"] },
    { id: "F", dur: 5, deps: ["E"] }, { id: "G", dur: 7, deps: ["D", "E"] }, { id: "H", dur: 9, deps: ["E", "G"] }, { id: "I", dur: 7, deps: ["C"] }, { id: "J", dur: 8, deps: ["F", "I"] },
    { id: "K", dur: 4, deps: ["J"] }, { id: "L", dur: 5, deps: ["J"] }, { id: "M", dur: 2, deps: ["H"] }, { id: "N", dur: 6, deps: ["K", "L"] },
];
let cpmChecks = 0;
{
    // Reliable Construction Co. (Hillier & Lieberman, Introduction to Operations Research): 44 weeks, path A-B-C-E-F-J-L-N
    const r = cpm(hillier);
    if (!r.ok) fail("textbook network", "reported a cycle");
    else {
        eq("textbook: project length is 44", r.length, 44);
        eq("textbook: critical activities", [...r.critical].sort(), ["A", "B", "C", "E", "F", "J", "L", "N"]);
        eq("textbook: slack of the exterior jobs is 4", ["D", "G", "H", "M"].map((x) => r.slack[x]), [4, 4, 4, 4]);
        eq("textbook: slack of I and K", [r.slack.I, r.slack.K], [2, 1]);
        eq("textbook: earliest start of J and N", [r.es.J, r.es.N], [25, 38]);
        eq("textbook: latest start of K and L", [r.ls.K, r.ls.L], [34, 33]);
        eq("delaying a critical job (L by 3) delays the project by 3", withDelay(hillier, "L", 3), 47);
        eq("delaying a job inside its slack (M by 4) changes nothing", withDelay(hillier, "M", 4), 44);
        eq("delaying a job beyond its slack (M by 5) adds 1", withDelay(hillier, "M", 5), 45);
    }
    const small = cpm([{ id: "A", dur: 3 }, { id: "B", dur: 4, deps: ["A"] }, { id: "C", dur: 2, deps: ["A"] }, { id: "D", dur: 5, deps: ["B", "C"] }]);
    eq("small network", small.ok && [small.length, small.critical, small.slack.C], [12, ["A", "B", "D"], 2]);
    const cyc = cpm([{ id: "A", dur: 1, deps: ["C"] }, { id: "B", dur: 1, deps: ["A"] }, { id: "C", dur: 1, deps: ["B"] }, { id: "D", dur: 1 }]);
    eq("a loop is reported with exactly its jobs", !cyc.ok && [...cyc.cycle].sort(), ["A", "B", "C"]);
    eq("a job that waits for itself", !cpm([{ id: "A", dur: 1, deps: ["A"] }]).ok, true);
    let threw = false;
    try {
        cpm([{ id: "A", dur: 1, deps: ["Z"] }]);
    } catch {
        threw = true;
    }
    eq("unknown dependency throws", threw, true);
    cpmChecks = 14;
    // random DAGs: the critical jobs are exactly the jobs that lie on some longest path
    const rnd = mulberry32(2024);
    for (let n = 0; n < 300; n++) {
        const size = 3 + Math.floor(rnd() * 6);
        const acts: Act[] = [];
        for (let i = 0; i < size; i++) {
            const deps: string[] = [];
            for (let j = 0; j < i; j++) if (rnd() < 0.35) deps.push(`j${j}`);
            acts.push({ id: `j${i}`, dur: 1 + Math.floor(rnd() * 6), deps });
        }
        const res = cpm(acts);
        if (!res.ok) {
            fail("random DAG", "reported a cycle");
            continue;
        }
        // enumerate all paths from each job to the end
        const next = (id: string) => acts.filter((a) => a.deps?.includes(id)).map((a) => a.id);
        const dur = (id: string) => acts.find((a) => a.id === id)!.dur;
        const paths: string[][] = [];
        const walk = (path: string[]) => {
            const ns = next(path[path.length - 1]);
            if (!ns.length) paths.push(path);
            for (const x of ns) walk([...path, x]);
        };
        for (const a of acts) if (!a.deps?.length) walk([a.id]);
        const total = (p: string[]) => p.reduce((s, id) => s + dur(id), 0);
        const longest = Math.max(...paths.map(total));
        const onLongest = new Set(paths.filter((p) => total(p) === longest).flat());
        if (longest !== res.length) fail("random DAG length", `${res.length} vs ${longest}`);
        if ([...onLongest].sort().join() !== [...res.critical].sort().join()) fail("random DAG critical set", `${res.critical} vs ${[...onLongest]}`);
        cpmChecks += 2;
    }
}

// ---------- 3. EDD, SPT, WSPT against brute force ----------
function perms<T>(a: T[]): T[][] {
    if (a.length <= 1) return [a];
    return a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r]));
}
let rules = 0;
{
    const rnd = mulberry32(77);
    for (let n = 0; n < 250; n++) {
        const size = 2 + Math.floor(rnd() * 5);
        const jobs: Job[] = Array.from({ length: size }, (_, i) => job(`j${i}`, 1 + Math.floor(rnd() * 5), { deadline: 1 + Math.floor(rnd() * 14), weight: 1 + Math.floor(rnd() * 4) }));
        const p = prob(jobs, { slots: 40 });
        // independent arithmetic, not the engine
        let bestL = Infinity;
        let bestC = Infinity;
        let bestW = Infinity;
        for (const order of perms(jobs)) {
            let t = 0;
            let lmax = -Infinity;
            let c = 0;
            let w = 0;
            for (const j of order) {
                t += j.dur;
                lmax = Math.max(lmax, t - j.deadline!);
                c += t;
                w += j.weight! * t;
            }
            bestL = Math.min(bestL, lmax);
            bestC = Math.min(bestC, c);
            bestW = Math.min(bestW, w);
        }
        const run = (rule: Rule) => validate(p, listSchedule(p, rule));
        const edd = run("edd");
        const spt = run("spt");
        const wspt = run("wspt");
        if (edd.maxLateness !== bestL) fail("EDD minimises maximum lateness", `${edd.maxLateness} vs best ${bestL}`);
        if (spt.totalCompletion !== bestC) fail("SPT minimises total completion", `${spt.totalCompletion} vs best ${bestC}`);
        if (wspt.weightedCompletion !== bestW) fail("WSPT minimises weighted completion", `${wspt.weightedCompletion} vs best ${bestW}`);
        rules += 3;
    }
    // and the rules are not interchangeable: SPT is not optimal for lateness, EDD not for total completion
    const p = prob([job("long", 6, { deadline: 6 }), job("short", 1, { deadline: 12 })], { slots: 20 });
    eq("EDD and SPT really differ on this pair", [validate(p, listSchedule(p, "edd")).totalCompletion, validate(p, listSchedule(p, "spt")).totalCompletion], [6 + 7, 1 + 7]);
    eq("a bad order is worse (longest first)", validate(p, inOrder(p, ["long", "short"])).totalCompletion > validate(p, inOrder(p, ["short", "long"])).totalCompletion, true);
}

// ---------- 4. list scheduling respects resources and dependencies ----------
let listed = 0;
{
    const rnd = mulberry32(5);
    for (let n = 0; n < 150; n++) {
        const size = 3 + Math.floor(rnd() * 6);
        const jobs: Job[] = [];
        for (let i = 0; i < size; i++) {
            const deps: string[] = [];
            for (let j = 0; j < i; j++) if (rnd() < 0.2) deps.push(`j${j}`);
            jobs.push(job(`j${i}`, 1 + Math.floor(rnd() * 3), { deps, needs: rnd() < 0.4 ? ["tractor"] : [], kind: rnd() < 0.5 ? "barn" : "field", deadline: 4 + Math.floor(rnd() * 10) }));
        }
        const p = prob(jobs, { slots: 40, lanes: 1 + Math.floor(rnd() * 3), switchCost: Math.floor(rnd() * 2), resources: ["tractor"] });
        for (const rule of ["edd", "spt", "wspt", "lpt", "value", "fifo"] as Rule[]) {
            const s = listSchedule(p, rule);
            const r = validate(p, s);
            if (!r.valid) fail(`list scheduling (${rule}) breaks a rule`, r.issues.map((i) => i.msg).join("; "));
            if (r.placed.length !== size) fail("list scheduling places every job when the board is long", `${r.placed.length}/${size}`);
            // independent check of the tractor: the intervals of tractor jobs never overlap
            const iv = jobs.filter((j) => j.needs?.length && s[j.id]).map((j) => [s[j.id].start, s[j.id].start + j.dur]);
            for (let a = 0; a < iv.length; a++) for (let b = a + 1; b < iv.length; b++) if (iv[a][0] < iv[b][1] && iv[b][0] < iv[a][1]) fail("tractor used twice at once", `${iv[a]} ${iv[b]}`);
            // independent check of the order of dependencies
            for (const j of jobs) for (const d of j.deps ?? []) if (s[j.id].start < s[d].start + jobs.find((x) => x.id === d)!.dur) fail("dependency order broken", `${j.id} before ${d}`);
            listed++;
        }
    }
    // a bottleneck: with one tractor, ten workers cannot beat the tractor's total time
    const jobs = [job("t1", 3, { needs: ["tractor"] }), job("t2", 2, { needs: ["tractor"] }), job("t3", 4, { needs: ["tractor"] }), job("h", 1)];
    const p = prob(jobs, { lanes: 10, resources: ["tractor"], slots: 20 });
    eq("tractor bottleneck: ten workers still need 9 hours", validate(p, listSchedule(p, "lpt")).makespan, 9);
    eq("without the tractor limit, longest job only", validate(prob(jobs.map((j) => ({ ...j, needs: [] })), { lanes: 10, slots: 20 }), listSchedule(prob(jobs.map((j) => ({ ...j, needs: [] })), { lanes: 10, slots: 20 }), "lpt")).makespan, 4);
    eq("earliestSlot finds the first gap", earliestSlot(prob([job("a", 2), job("b", 1)]), { a: { start: 0, lane: 0 } }, "b")?.start, 2);
}

// ---------- 5. the optimiser against a plain brute force ----------
let optChecks = 0;
{
    const rnd = mulberry32(99);
    const objectives = ["makespan", "maxLateness", "totalCompletion", "score"] as const;
    for (let n = 0; n < 80; n++) {
        const size = 3 + Math.floor(rnd() * 2);
        const jobs: Job[] = [];
        for (let i = 0; i < size; i++) {
            const extra: Partial<Job> = { deadline: 2 + Math.floor(rnd() * 6), value: 3 + Math.floor(rnd() * 8), kind: rnd() < 0.5 ? "barn" : "field" };
            if (rnd() < 0.5) extra.decay = extra.value;
            if (i > 0 && rnd() < 0.3) extra.deps = [`j${Math.floor(rnd() * i)}`];
            if (rnd() < 0.3) extra.needs = ["tractor"];
            if (rnd() < 0.2) extra.window = [1, 6];
            jobs.push(job(`j${i}`, 1 + Math.floor(rnd() * 2), extra));
        }
        const p = prob(jobs, { slots: 7, lanes: 1 + Math.floor(rnd() * 2), switchCost: Math.floor(rnd() * 2), resources: ["tractor"], rain: new Array<boolean>(7).fill(false) });
        const obj = objectives[n % objectives.length];
        const max = obj === "score";
        // brute force: every start, every worker, every "not planned" for score
        let best: number | null = null;
        const s: Schedule = {};
        const go = (i: number) => {
            if (i === jobs.length) {
                const r = validate(p, s);
                if (!r.valid) return;
                const v = objectiveValue(p, s, obj, r);
                if (!Number.isFinite(v)) return;
                if (best === null || (max ? v > best : v < best)) best = v;
                return;
            }
            if (max) go(i + 1);
            for (let t = 0; t + jobs[i].dur <= 7; t++)
                for (let l = 0; l < p.lanes; l++) {
                    s[jobs[i].id] = { start: t, lane: l };
                    go(i + 1);
                }
            delete s[jobs[i].id];
        };
        go(0);
        const got = optimize(p, obj, max ? [] : jobs.map((j) => j.id));
        if ((got?.value ?? null) !== best) fail(`optimiser vs brute force (${obj}, instance ${n})`, `optimiser ${got?.value ?? "none"}, brute force ${best}`);
        else if (got) {
            // the schedule it returns is itself valid and has that value
            const r = validate(p, got.schedule);
            if (!r.valid || objectiveValue(p, got.schedule, obj, r) !== got.value) fail("optimiser schedule", "returned plan is invalid or has another value");
        }
        optChecks++;
    }
}

// ---------- 6. the weather ----------
let weatherChecks = 0;
const w0 = checks;
{
    eq("same seed, same weather", weather(7, 60), weather(7, 60));
    yes("different seeds differ", JSON.stringify(weather(7, 60)) !== JSON.stringify(weather(8, 60)));
    eq("a longer forecast starts like the shorter one", weather(7, 60).slice(0, 20), weather(7, 20));
    const long = weather(1, 40000, 0.15, 0.6);
    const share = long.filter(Boolean).length / long.length;
    yes("long-run rain share matches the model", Math.abs(share - expectedRainShare(0.15, 0.6)) < 0.02, `share ${share}`);
    // rain comes in spells: after a wet hour the next is wet more often than after a dry hour
    let wetAfterWet = 0;
    let wet = 0;
    let wetAfterDry = 0;
    let dry = 0;
    for (let i = 1; i < long.length; i++) {
        if (long[i - 1]) {
            wet++;
            if (long[i]) wetAfterWet++;
        } else {
            dry++;
            if (long[i]) wetAfterDry++;
        }
    }
    yes("rain comes in spells", wetAfterWet / wet > 0.5 && wetAfterDry / dry < 0.25);
    eq("no rain when the chance is zero", weather(3, 30, 0, 0).some(Boolean), false);
    eq("rain every hour when it always rains", weather(3, 30, 1, 1).every(Boolean), true);
    const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
    yes("seeds give many different weeks", new Set(seeds.map((x) => weather(x, 12).join())).size > 15);
    // run-time surprises are deterministic per seed too
    const risky = job("r", 1, { risk: 3 });
    eq("overrun is repeatable", [overrun(risky, 4), overrun(risky, 4)], [overrun(risky, 4), overrun(risky, 4)]);
    yes("overrun stays within the risk", seeds.every((x) => overrun(risky, x) >= 0 && overrun(risky, x) <= 3));
    yes("overrun varies with the seed", new Set(seeds.map((x) => overrun(risky, x))).size > 1);
    eq("no risk, no overrun", overrun(job("q", 1), 5), 0);
    const p = prob([job("a", 2, { risk: 2 }), job("b", 1, { deps: ["a"], deadline: 3 })], { seed: 3 });
    const s: Schedule = { a: { start: 0, lane: 0 }, b: { start: 2, lane: 0 } };
    const oa = overrun(p.jobs[0], 3);
    const run = runWeek(p, s);
    eq("an overrun pushes the next job", [run.finish.a, run.start.b, run.finish.b], [2 + oa, 2 + oa, 3 + oa]);
    eq("late after the run when it was pushed", run.late.length, oa > 0 ? 1 : 0);
    const calm = runWeek(prob([job("a", 2), job("b", 1, { deps: ["a"] })]), s);
    eq("no risk: the run equals the plan", [calm.finish.a, calm.finish.b, calm.late.length], [2, 3, 0]);
    const boxed = prob([job("a", 1, { flex: [1, 4], need: 2 })]);
    eq("a box shorter than the need overruns", runWeek(boxed, { a: { start: 0, lane: 0, dur: 1 } }).finish.a, 2);
    eq("a longer box holds the whole box", runWeek(boxed, { a: { start: 0, lane: 0, dur: 4 } }).finish.a, 4);
    weatherChecks = checks - w0;
}

// ---------- 7. every level ----------
let solvable = 0;
let notAtStart = 0;
let quizzes = 0;
{
    const ids = new Set<string>();
    for (const l of LEVELS) {
        yes(`${l.id}: unique id`, !ids.has(l.id));
        ids.add(l.id);
        yes(`${l.id}: world exists`, l.world >= 0 && l.world < WORLDS.length);
        yes(`${l.id}: has story, goal, hint, lesson`, [l.story, l.goalText, l.hint, l.learned].every((t) => t.length > 10));
        yes(`${l.id}: quiz has 3 distinct options and a valid answer`, new Set(l.quiz.options).size === 3 && l.quiz.answer >= 0 && l.quiz.answer <= 2 && l.quiz.q.length > 5);
        quizzes++;
        yes(`${l.id}: job ids unique`, new Set(l.jobs.map((j) => j.id)).size === l.jobs.length);
        for (const j of l.jobs) for (const d of j.deps ?? []) yes(`${l.id}: dependency ${d} exists`, l.jobs.some((x) => x.id === d));
        yes(`${l.id}: no loop in the dependencies`, cpm(l.jobs.map((j) => ({ id: j.id, dur: j.dur, deps: j.deps }))).ok);
        yes(`${l.id}: labels match the board`, l.kind !== "schedule" || l.labels.length === l.slots + 1);
        yes(`${l.id}: rain row matches the board`, l.rain.length === l.slots);
        const sol = solutionFor(l);
        const v = check(l, sol);
        if (!v.ok) fail(`${l.id}: stored solution`, v.reasons.join(" "));
        else solvable++;
        const empty = check(l, { schedule: {}, matrix: {}, cpm: { critical: [], length: null } });
        if (empty.ok) fail(`${l.id}: empty answer`, "should not be solved");
        else notAtStart++;
        if (l.start) {
            const st = check(l, { schedule: l.start });
            if (st.ok) fail(`${l.id}: starting plan`, "should not already be solved");
            if (st.reasons.length === 0) fail(`${l.id}: starting plan`, "no reason given");
        }
        if (l.kind === "schedule") {
            const stored = SOL[l.id];
            yes(`${l.id}: stored solution exists`, !!stored);
            yes(`${l.id}: stored text round-trips`, formatSchedule(parseSchedule(stored.solution)) === formatSchedule(sol.schedule!));
            if (l.objective !== "robust") {
                const must = l.must === "all" ? l.jobs.map((j) => j.id) : l.must;
                const best = optimize(l, l.objective, must);
                if (!best || best.value !== stored.best) fail(`${l.id}: optimiser best`, `got ${best?.value}, stored ${stored.best}`);
                if (v.stars !== 3) fail(`${l.id}: stored solution is the best`, `${v.stars} stars`);
            } else {
                yes(`${l.id}: robust level has a hand-set best`, bestValue(l) === stored.best);
            }
            // the passing target is reachable and the best value meets it
            yes(`${l.id}: target no stricter than the best`, l.objective === "score" ? l.target <= stored.best : l.target >= stored.best);
            // the stored solution leaves no unnecessary clash
            eq(`${l.id}: stored solution has no blocking issue`, validate(l, sol.schedule!).issues.filter((i) => i.blocking).length, 0);
        }
    }
    eq("every world has levels", WORLDS.map((_, w) => LEVELS.some((l) => l.world === w)), WORLDS.map(() => true));
    yes("about thirty levels", LEVELS.length >= 30, `${LEVELS.length}`);
}

// ---------- 8. wrong answers must be rejected, each with a reason ----------
let rejected = 0;
{
    const L = (id: string) => LEVELS.find((l) => l.id === id)!;
    const wrong: [string, string, string][] = [
        // [level, schedule text, a word the reason must contain]
        ["plan-list", "milk:0:0 hens:0:0 eggs:2:0 water:3:0 fence:5:0", "same worker"],
        ["plan-list", "milk:0:0 hens:1:0 eggs:2:0 water:3:0", "Mend the fence"],
        ["plan-list", "milk:0:0 hens:1:0 eggs:2:0 water:3:0 fence:6:0", "board"],
        ["plan-list", "milk:0:0 hens:1:0 eggs:2:0 water:3:1 fence:5:0", "worker"],
        ["plan-list", "", "not on the board"],
        ["plan-blocks", "milk:3:0 pigs:1:0 hay:2:0 stall:4:0 eggs:6:0 weeds:7:0", "between"],
        ["plan-blocks", "milk:0:0 pigs:1:0 hay:2:0 stall:3:0 eggs:5:0 weeds:7:0", "same worker"],
        ["plan-blocks", "milk:0:0 pigs:1:0 hay:2:0 stall:6:0 eggs:4:0 weeds:7:0", "between"],
        ["plan-blocks", "milk:0:0 pigs:1:0 hay:2:0 stall:2:0 eggs:6:0 weeds:7:0", "between"],
        ["plan-helpers", "a:0:0 b:0:0 c:2:0 d:2:1 e:3:1 f:4:0 g:4:1", "same worker"],
        ["plan-helpers", "a:0:0 b:0:1 c:2:0 d:2:1 e:3:1 f:4:0 g:6:1", "board"],
        ["plan-helpers", "a:0:0 b:2:0 c:4:0 d:6:0 e:7:0 f:8:0 g:9:0", "board"],
        ["plan-market", "milk:0:0 bottle:0:0 shop:2:0 eggs:3:0 garden:4:0 fence:6:0", "finished"],
        ["plan-market", "milk:1:0 bottle:0:0 shop:2:0 eggs:3:0 garden:4:0 fence:6:0", "finished"],
        ["plan-market", "milk:0:0 bottle:1:0 shop:5:0 eggs:2:0 garden:3:0 fence:6:0", "points"],
        ["plan-market", "bottle:1:0 shop:2:0 eggs:3:0 garden:4:0 fence:6:0 milk:5:0", "Milk the cows"],
        ["pri-first", "mail:0:0 gnome:2:0 feed:4:0 seeds:5:0", "points"],
        ["pri-first", "roof:0:0 cow:3:0 feed:4:0 seeds:5:0", "points"],
        ["pri-first", "cow:0:0 roof:0:0", "same worker"],
        ["pri-8020", "barn:0:0 tools:2:0 sign:4:0", "points"],
        ["pri-8020", "cheese:0:0 pump:2:0 barn:4:0 tools:6:0", "board"],
        ["pri-no", "e:0:0 f:5:0", "board"],
        ["pri-no", "e:0:0 g:5:0 d:6:0", "points"],
        ["ord-chain", "water:0:0 plant:1:0 plough:2:0 seeds:4:0 fence:5:0", "finished"],
        ["ord-chain", "plough:0:0 seeds:2:0 plant:2:0 water:3:0 fence:4:0", "finished"],
        ["ord-chain", "plough:0:0 seeds:2:0 plant:3:0 water:2:0 fence:4:0", "finished"],
        ["ord-chain", "plough:0:0 seeds:2:0 plant:3:0 water:4:0 fence:6:0", "board"],
        ["ord-workers", "hay:0:0 door:3:0 dry:5:0 stack:9:0", "board"],
        ["ord-workers", "hay:0:0 dry:2:1 door:3:0 stack:7:0", "finished"],
        ["ord-workers", "hay:0:0 dry:3:0 door:3:1 stack:6:0", "finished"],
        ["ord-slack", "pick:0:0 jars:0:1 wash:2:1 boil:3:0 label:3:1 pack:8:0", "ends after"],
        ["ord-slack", "pick:0:0 jars:0:1 wash:1:1 boil:3:0 label:3:1 pack:7:0", "finished"],
        ["ord-slack", "pick:0:0 jars:0:0 wash:2:0 boil:3:0 label:5:0 pack:9:0", "board"],
        ["dl-edd", "mow:0:0 straw:3:0 eggs:5:0 fence:6:0 milk:10:0", "late"],
        ["dl-edd", "fence:0:0 mow:4:0 straw:7:0 eggs:9:0 milk:10:0", "late"],
        ["dl-spt", "a:0:0 b:3:0 c:4:0 d:6:0 e:7:0 f:9:0", "add up"],
        ["dl-spt", "a:0:0 b:0:0 c:4:0 d:6:0 e:7:0 f:9:0", "same worker"],
        ["dl-wspt", "b:0:0 e:1:0 d:2:0 c:5:0 a:7:0", "weighted total"],
        ["dl-spoil", "corn:0:0 tomato:3:0 peas:6:0 straw:8:0", "points"],
        ["dl-late", "c:0:0 a:4:0 e:7:0", "points"],
        ["hand-two", "a:0:0 c:5:0 g:8:0 e:11:0 b:0:1 d:4:1 f:7:1", "ends after"],
        ["hand-tractor", "plough:0:0 harrow:1:1 drill:5:0 hay:7:0 feed:0:2 fence:1:2 eggs:3:2 clean:4:2", "tractor"],
        ["hand-bottleneck", "plough:0:0 sow:2:1 harrow:3:2 rake:5:0 spray:5:1 wash:7:0 haul:7:2 stack:8:0", "finished"],
        ["hand-batch", "b1:0:0 f1:1:0 m1:2:0 b2:3:0 f2:4:0 m2:5:0", "takes 1 hour"],
        ["hand-batch", "b1:0:0 b2:1:0 f1:2:0 f2:3:0 m1:4:0 m2:5:0", "takes 1 hour"],
        ["hand-cart", "eggs:0:0 cheese:0:1 bread:2:0 load:3:1 drive:3:0", "cart"],
        ["hand-cart", "eggs:0:0 cheese:0:1 load:2:1 drive:4:1", "finished"],
        ["unx-rain", "hay:3:0 spray:0:0 plant:1:0 cheese:5:0 clean:7:0 books:8:0", "rain"],
        ["unx-rain", "hay:0:0 spray:2:0 plant:5:0 cheese:3:0 clean:7:0 books:8:0", "rain"],
        ["unx-replan", "plough:0:0 plant:2:0 hay:3:0 clean:5:0 feed:6:0", "rain"],
        ["unx-replan", "plough:0:0 plant:1:0 hay:6:0 clean:3:0 feed:4:0", "finished"],
        ["unx-buffer", "fix:4:0 load:6:0 deliver:8:0", "late"],
        ["unx-buffer", "fix:3:0 load:5:0 deliver:8:0", "late"],
        ["unx-buffer", "fix:0:0 load:2:0 deliver:7:0", "between"],
        ["unx-parkinson", "mail:0:0 diary:4:0 milk:7:0 fence:3:0 feed:5:0", "same worker"],
        ["unx-parkinson", "mail:0:0:4 diary:4:0:4 milk:8:0 fence:3:0 feed:5:0", "board"],
        ["unx-timebox", "milk:0:0 feed:1:0 report:3:0:1 vet:4:0 shed:5:0:2", "late"],
        ["unx-timebox", "milk:0:0 feed:1:0 report:2:0:4 vet:4:0 shed:5:0:2", "same worker"],
        ["hab-routine", "m1:1:0 m2:12:0 feed:0:0 eggs:3:0 stall:4:0 lunch:7:0 fix:8:0 plan:13:0", "between"],
        ["hab-routine", "m1:0:0 m2:11:0 feed:1:0 eggs:3:0 stall:4:0 lunch:7:0 fix:8:0 plan:13:0", "between"],
        ["hab-energy", "books:5:0 pump:0:0 apples:2:0 clean:4:0 chat:6:0 feed:7:0", "between"],
        ["hab-days", "m1:0:0 m2:6:0 m3:12:0 cheese:1:0 pack:5:0 market:14:0 plough:7:0", "between"],
        ["hab-days", "m1:0:0 m2:6:0 m3:12:0 cheese:1:0 pack:4:0 market:15:0 plough:8:0", "finished"],
        ["hab-review", "clean:0:0 cheese:2:0 order:5:0 hay:6:0 books:9:0", "late"],
    ];
    for (const [id, text, word] of wrong) {
        const l = L(id);
        const v = check(l, { schedule: parseSchedule(text) });
        if (v.ok && word !== "") fail(`wrong plan for ${id} accepted`, text);
        else if (!v.ok) {
            const msg = v.reasons.join(" ");
            if (!msg.toLowerCase().includes(word.toLowerCase())) fail(`reason for ${id}`, `"${msg}" does not mention "${word}"`);
            rejected++;
        } else if (word === "") fail(`plan for ${id}`, "test table has an empty expectation that was accepted; remove it");
    }
    // matrix and critical path answers
    const m1 = L("pri-matrix-1");
    const good = solutionFor(m1).matrix!;
    const swap = (a: string, b: string): Answer => ({ matrix: { ...good, [a]: good[b], [b]: good[a] } });
    const matrixWrong: Answer[] = [swap("cow", "memes"), swap("seed", "parcel"), swap("roof", "tractor"), { matrix: { ...good, cow: undefined } }, { matrix: {} }, { matrix: { ...good, memes: "do" } }];
    for (const a of matrixWrong) {
        const v = check(m1, a);
        if (v.ok || v.reasons.length === 0) fail("wrong matrix accepted", JSON.stringify(a));
        else rejected++;
    }
    const m2 = L("pri-matrix-2");
    const good2 = solutionFor(m2).matrix!;
    for (const id of Object.keys(good2)) {
        const other = good2[id] === "do" ? "drop" : "do";
        const v = check(m2, { matrix: { ...good2, [id]: other } });
        if (v.ok || !v.reasons.some((r) => r.includes(m2.jobs.find((j) => j.id === id)!.name))) fail("wrong matrix card", id);
        else rejected++;
    }
    const c1 = L("ord-cpm-1");
    const cWrong: Answer[] = [
        { cpm: { critical: ["hay", "dry", "stack"], length: 11 } },
        { cpm: { critical: ["hay", "door", "stack"], length: 10 } },
        { cpm: { critical: ["hay", "dry", "door", "stack"], length: 12 } },
        { cpm: { critical: ["hay", "dry"], length: 12 } },
        { cpm: { critical: ["hay", "dry", "stack"], length: null } },
    ];
    for (const a of cWrong) {
        const v = check(c1, a);
        if (v.ok || v.reasons.length === 0) fail("wrong critical path accepted", JSON.stringify(a));
        else rejected++;
    }
    const c2 = L("ord-cpm-2");
    eq("jam day has two tied critical routes", check(c2, { cpm: { critical: ["pick", "jars", "wash", "boil", "pack"], length: 9 } }).ok, true);
    eq("jam day: forgetting the second route fails", check(c2, { cpm: { critical: ["pick", "boil", "pack"], length: 9 } }).ok, false);
    rejected += 1;
    const c3 = L("ord-cpm-3");
    eq("barn: critical path", check(c3, { cpm: { critical: ["site", "found", "frame", "roof", "paint"], length: 16 } }).ok, true);
    eq("barn: delivery has slack 3", withDelay(c3.jobs.map((j) => ({ id: j.id, dur: j.dur, deps: j.deps })), "deliver", 3), 16);
    eq("barn: delivery late by 4 delays the project by 1", withDelay(c3.jobs.map((j) => ({ id: j.id, dur: j.dur, deps: j.deps })), "deliver", 4), 17);
}
yes("at least 40 wrong answers rejected", rejected >= 40, `${rejected}`);

if (failed) {
    console.log(`${failed} problem${failed === 1 ? "" : "s"} found`);
    process.exit(1);
}
console.log(
    `all good: ${hand} hand-made validation checks, ${cpmChecks} critical-path checks (textbook 44-week network, loops, 300 random networks against path enumeration), ${rules} EDD/SPT/WSPT checks against brute force, ${listed} list-scheduling runs respect tractor and order, ${optChecks} optimiser runs match brute force, ${weatherChecks} weather checks, ${LEVELS.length} levels in ${WORLDS.length} worlds (${solvable} solvable, ${notAtStart} unsolved when empty, ${quizzes} quizzes), ${rejected} wrong answers rejected with a reason`,
);
