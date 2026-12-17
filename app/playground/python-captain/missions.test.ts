// Runs every Python Captain mission with real python3: the starter code must NOT pass, the solution must.
// Run with: npm run test:python  (needs python3 on the PATH)
import { spawnSync } from "node:child_process";
import { HARNESS, type RunRequest, type RunResult } from "./harness";
import { missions } from "./missions";
import { BUGS, pickBugs, scoreFor } from "./bugs";

function run(req: RunRequest): RunResult {
    const script = `${HARNESS}\nimport sys\nprint(run_mission_json(sys.stdin.read()))`;
    const p = spawnSync("python3", ["-c", script], { input: JSON.stringify(req), encoding: "utf8", timeout: 10_000 });
    if (p.status !== 0) throw new Error(`python3 failed: ${p.stderr || p.error}`);
    return JSON.parse(p.stdout) as RunResult;
}

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};

const ids = missions.map((m) => m.id);
for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) fail(`duplicate mission id ${id}`);

for (const [i, m] of missions.entries()) {
    const label = `mission ${i + 1} ${m.id}`;
    const quizOk = m.quiz.answer >= 0 && m.quiz.answer < m.quiz.options.length && new Set(m.quiz.options).size === m.quiz.options.length && m.quiz.options.length === 3;
    if (!quizOk) fail(`${label}: bad quiz`);
    const starter = run({ code: m.starter, check: m.check, stdin: m.stdin });
    if (starter.passed) fail(`${label}: the starter code already passes`);
    const solved = run({ code: m.solution, check: m.check, stdin: m.stdin });
    if (!solved.passed) fail(`${label}: solution fails. ${solved.error || solved.message}`);
    else if (quizOk && !starter.passed) console.log(`✓ ${label}`);
}

// bug hunt: every buggy starter fails its test, and the fixed code passes
const bugIds = BUGS.map((b) => b.id);
for (const id of bugIds.filter((x, i) => bugIds.indexOf(x) !== i)) fail(`duplicate bug id ${id}`);
for (const b of BUGS) {
    const broken = run({ code: b.starter, check: b.check, stdin: b.stdin });
    const fixed = run({ code: b.solution, check: b.check, stdin: b.stdin });
    if (broken.passed) fail(`bug ${b.id}: the buggy code already passes`);
    else if (!fixed.passed) fail(`bug ${b.id}: the fix fails. ${fixed.error || fixed.message}`);
    else console.log(`✓ bug ${b.id}`);
}
if (new Set(pickBugs(5).map((b) => b.id)).size !== 5) fail("pickBugs should give 5 different bugs");
if (scoreFor(0, false) !== 100 || scoreFor(0, true) !== 70 || scoreFor(9999, false) !== 20) fail("scoreFor");

// the harness reports errors with a line number and never crashes
const bad = run({ code: "x = 1\nprint(y)", check: "", stdin: [] });
if (!bad.error.startsWith("line 2: NameError")) fail(`error report: ${bad.error}`);
const syntax = run({ code: "print('hi'", check: "", stdin: [] });
if (!syntax.error.includes("SyntaxError")) fail(`syntax error report: ${syntax.error}`);
const crash = run({ code: "def f():\n    return {}['a']", check: 'ns["f"]()', stdin: [] });
if (crash.passed || !crash.message.startsWith("Your code crashed") || !crash.message.includes("line 2")) fail(`crash report: ${crash.message}`);
const noInput = run({ code: "input()", check: "", stdin: [] });
if (!noInput.error.includes("EOFError")) fail(`input report: ${noInput.error}`);
const missing = run({ code: "x = 1", check: 'ns["nope"]', stdin: [] });
if (missing.passed || !missing.message.includes("nope")) fail(`missing name report: ${missing.message}`);

console.log(failed ? `${failed} failure(s)` : `all ${missions.length} Python missions pass with their solutions`);
process.exit(failed ? 1 : 0);
