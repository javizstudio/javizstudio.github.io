// Code From Zero: the interpreter is compared with real JavaScript (Node) on a corpus of programs, friendly errors are checked,
// and every mission is played: the solution passes on the example and on hidden inputs (also in real JavaScript), the starter does not,
// and plausible wrong answers are turned away.
// Run with: npm run test:zero
import { readdirSync, readFileSync } from "node:fs";
import util from "node:util";
import vm from "node:vm";
import { checkMission } from "./check";
import { CORPUS } from "./corpus";
import { run } from "./interp";
import { sourceFor, missions, WORLDS } from "./missions";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

/** Run a program in real JavaScript and collect what console.log prints */
function inNode(src: string): string[] {
    const out: string[] = [];
    vm.runInNewContext(src, { console: { log: (...a: unknown[]) => out.push(util.format(...a)) } }, { timeout: 2000 });
    return out;
}

// ---------- 1. the interpreter against real JavaScript ----------
if (CORPUS.length < 80) fail(`the corpus has only ${CORPUS.length} programs`);
for (const [i, src] of CORPUS.entries()) {
    let want: string[];
    try {
        want = inNode(src);
    } catch (e) {
        fail(`corpus ${i}: real JavaScript failed: ${(e as Error).message}`);
        continue;
    }
    const r = run(src);
    if (r.error) {
        fail(`corpus ${i}: our interpreter stopped: ${r.error.message} (line ${r.error.line})`);
        continue;
    }
    if (r.output.join("\n") !== want.join("\n")) fail(`corpus ${i}: different output\n${src}\n--- ours\n${r.output.join("\n")}\n--- node\n${want.join("\n")}`);
}

// ---------- 2. friendly errors ----------
const errCase = (name: string, src: string, kind: string, mentions: RegExp) => {
    const r = run(src);
    if (!r.error) return fail(`error ${name}: no error`);
    if (r.error.kind !== kind) fail(`error ${name}: kind ${r.error.kind}, want ${kind} (${r.error.message})`);
    if (!mentions.test(r.error.message)) fail(`error ${name}: message "${r.error.message}" does not match ${mentions}`);
    if (!r.error.means || r.error.means.length < 20) fail(`error ${name}: missing "what this means" line`);
    if (!(r.error.line >= 1)) fail(`error ${name}: bad line ${r.error.line}`);
};
errCase("missing quote", 'console.log("Hello);', "missing-quote", /closing/);
errCase("missing quote single", "let a = 'x;\nconsole.log(a)", "missing-quote", /closing/);
errCase("curly quote", "console.log(“Hi”);", "curly-quote", /curly/);
errCase("= in if", "let a = 1;\nif (a = 2) {\n  console.log(a);\n}", "equals-in-condition", /single =/);
errCase("= in while", "let a = 1;\nwhile (a = 2) {\n}", "equals-in-condition", /single =/);
errCase("==", "if (1 == 1) {\n}", "double-equals", /===/);
errCase("!=", "if (1 != 2) {\n}", "double-equals", /!==/);
errCase("misspelt name", "let price = 5;\nconsole.log(prce);", "unknown-name", /Did you mean "price"/);
errCase("wrong capital", "let totalPrice = 5;\nconsole.log(totalprice);", "unknown-name", /Did you mean "totalPrice"/);
errCase("Console", 'Console.log("x");', "unknown-name", /Did you mean "console"/);
errCase("print", 'print("x");', "unknown-name", /console\.log/);
errCase("function not called (print)", "function f() { return 1; }\nconsole.log(f);", "not-called", /function/);
errCase("function not called (maths)", "function f() { return 1; }\nconsole.log(f + 1);", "not-called", /function/);
errCase("function not called (if)", "function ok() { return true; }\nif (ok) {\n}", "not-called", /function/);
errCase("function not called (statement)", "function f() {}\nf;", "not-called", /function/);
errCase("const change", "const a = 1;\na = 2;", "const-change", /const/);
errCase("const increment", "const a = 1;\na++;", "const-change", /const/);
errCase("not a function", "let n = 5;\nn();", "not-a-function", /not a function/);
errCase("length()", 'const s = "abc";\nconsole.log(s.length());', "not-a-function", /number/);
errCase("misspelt method", 'const s = "abc";\nconsole.log(s.toUppercase());', "wrong-use", /Did you mean "toUpperCase"/);
errCase("misspelt property", "const l = [1];\nconsole.log(l.lenght);", "wrong-use", /Did you mean "length"/);
errCase("console.Log", 'console.Log("x");', "wrong-use", /Did you mean "log"/);
errCase("undefined parts", "const l = [1, 2];\nconsole.log(l[5].name);", "nothing-has-parts", /undefined/);
errCase("null parts", "let x = null;\nconsole.log(x.length);", "nothing-has-parts", /null/);
errCase("infinite loop", "let i = 0;\nwhile (i < 10) {\n}", "too-long", /stopped it/);
errCase("endless recursion", "function f() { return f(); }\nf();", "too-deep", /too many times/);
errCase("missing )", 'console.log("a";', "syntax", /expected/);
errCase("missing }", "if (true) {\n  console.log(1);\n", "unexpected-end", /ends too soon/);
errCase("extra }", "console.log(1);\n}", "syntax", /does not match/);
errCase("else alone", "else {\n}", "syntax", /else/);
errCase("already exists", "let a = 1;\nlet a = 2;", "already-exists", /already exists/);
errCase("used before created", "console.log(a);\nlet a = 1;", "out-of-scope", /somewhere else/);
errCase("block scope", "{\n  let inner = 1;\n}\nconsole.log(inner);", "out-of-scope", /inner/);
errCase("never created", "x = 5;", "unknown-name", /does not exist/);
errCase("unsupported", "switch (1) {}", "not-in-course", /switch/);
errCase("return outside", "return 5;", "wrong-use", /outside/);
errCase("bad target", "5 = x;", "bad-target", /named box/);
errCase("bad character", "let a = 5 # 3;", "bad-character", /#/);
errCase("const without value", "const a;", "syntax", /needs a value/);
errCase("text assign", 'const s = "ab";\nlet t = s;\nt[0] = "x";', "wrong-use", /Text cannot be changed/);
errCase("number then letters", "let a = 5x;", "syntax", /not a valid/);
// a few runtime errors must report the right line
eq("error line", run('let a = 1;\nlet b = 2;\nconsole.log(c);').error?.line, 3);
// tips are kept for the player but never stop a program
eq("tip for NaN", run('console.log(Number("x"));').tips.length, 1);
eq("tip for undefined", run("let a;\nconsole.log(a);").tips.length, 1);
eq("no tip for normal output", run('console.log("fine");').tips.length, 0);

// ---------- 3. safety: nothing reaches the real machine ----------
for (const src of [
    'console.log("".constructor.constructor("return 1")());',
    "console.log([].constructor);",
    'console.log({}.__proto__);',
    'console.log(eval("1 + 1"));',
    'console.log(Function("return 1")());',
    "console.log(process.version);",
    'console.log(require("fs"));',
    "console.log(globalThis);",
    "console.log(window);",
    "console.log(this);",
    'console.log("x".__proto__);',
    "console.log(console.log.constructor);",
    'import("fs");',
    "console.log(new Date());",
]) {
    const r = run(src);
    // either an error, or at most the harmless value undefined
    if (!r.error && r.output.join("|") !== "undefined") fail(`safety: this ran and showed something: ${src} -> ${r.output.join("|")}`);
}
const loopy = run("const a = [];\nwhile (true) { a.push(1); }");
if (!loopy.error) fail("safety: an endless push loop was not stopped");
const big = run('let s = "x";\nwhile (true) { s = s + s; }');
if (!big.error) fail("safety: text that doubles forever was not stopped");
const spam = run("while (true) { console.log(1); }");
if (!spam.error) fail("safety: endless printing was not stopped");
// the source of the engine must not contain the host's dynamic code tools
const dir = new URL(".", import.meta.url).pathname;
const banned = [/\beval\s*\(/, /new\s+Function\s*\(/, /\bFunction\s*\(\s*["'`]/];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts") && !x.endsWith(".test.ts") && x !== "corpus.ts" && x !== "missions.ts")) {
    const text = readFileSync(dir + f, "utf8");
    for (const re of banned) if (re.test(text)) fail(`${f} uses ${re}`);
}

// ---------- 4. the step-by-step trace ----------
{
    const src = "let total = 0;\nfor (let i = 1; i <= 3; i++) {\n  total = total + i;\n}\nconsole.log(total);";
    const r = run(src, { trace: true });
    eq("trace output", r.output, ["6"]);
    if (r.trace.length < 8) fail(`trace too short: ${r.trace.length}`);
    for (const s of r.trace) if (s.line < 1 || s.line > 5) fail(`trace line out of range: ${s.line}`);
    eq("trace starts on line 1", r.trace[0].line, 1);
    const totals = r.trace.map((s) => s.frames[0].vars.find((v) => v.name === "total")?.text).filter((x) => x !== undefined);
    eq("the total box grows", totals.filter((x, i) => x !== totals[i - 1]), ["0", "1", "3", "6"]);
    eq("output grows with the steps", r.trace.map((s) => s.out).every((n, i, a) => i === 0 || n >= a[i - 1]), true);
    eq("last step shows the output", r.trace[r.trace.length - 1].out, 1);
    const f = run("function dbl(n) {\n  return n * 2;\n}\nconsole.log(dbl(4));", { trace: true });
    const inside = f.trace.find((s) => s.frames.length === 2);
    if (!inside) fail("trace never shows the inside of a function");
    else {
        eq("function frame title", /dbl\(4\)/.test(inside.frames[1].title), true);
        eq("parameter box", inside.frames[1].vars.map((v) => `${v.name}=${v.text}`), ["n=4"]);
    }
    const e = run("let a = 1;\nconsole.log(b);", { trace: true });
    eq("error step is last", [e.trace[e.trace.length - 1].error, e.trace[e.trace.length - 1].line], [true, 2]);
    const longRun = run("let n = 0;\nwhile (n < 5000) { n++; }\nconsole.log(n);", { trace: true });
    eq("long runs keep going without the trace", [longRun.output, longRun.truncated, longRun.trace.length <= 1500], [["5000"], true, true]);
}

// ---------- 5. every mission ----------
{
    // errors are reported with the line of the player's own code, even when given lines come first
    const cb = missions.find((m) => m.id === "change-box")!;
    const v = checkMission(cb, "// first\nconsole.log(mlk);");
    eq("player's error line", [v.passed, v.error?.kind, v.errorLine], [false, "unknown-name", 2]);
    eq("a hidden-case error is still an error", checkMission(cb, "console.log(milk);").passed, false);
    const gv = checkMission(cb, "let milk = 3;");
    eq("making the given box again is explained", gv.error?.kind, "already-exists");
}
eq("ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
if (missions.length < 40) fail(`only ${missions.length} missions`);
for (let w = 0; w < WORLDS.length; w++) if (missions.filter((m) => m.world === w).length < 2) fail(`world ${w} has fewer than 2 missions`);
let wrongCount = 0;
let hiddenCases = 0;
let nodeChecks = 0;
const answers = new Set<number>();
for (const [i, m] of missions.entries()) {
    const label = `mission ${i + 1} ${m.id}`;
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3) fail(`${label}: the quiz needs 3 different options`);
    if (!(m.quiz.answer >= 0 && m.quiz.answer <= 2)) fail(`${label}: bad quiz answer`);
    answers.add(m.quiz.answer);
    if (!m.story || !m.goal || !m.learned || !m.lesson.length || !m.example) fail(`${label}: missing text`);
    if (m.hints.length < 3) fail(`${label}: needs at least 3 hint steps`);
    if (m.wrong.length < 3) fail(`${label}: needs at least 3 wrong answers`);
    if (m.cases.length === 0) fail(`${label}: no cases`);
    hiddenCases += Math.max(0, m.cases.length - 1);
    // the solution passes on every case, here and in real JavaScript
    const v = checkMission(m, m.solution);
    if (!v.passed) fail(`${label}: the solution fails: ${v.message}`);
    for (const [ci, c] of m.cases.entries()) {
        try {
            const got = inNode(sourceFor(c, m.solution).src);
            nodeChecks++;
            if (got.join("\n") !== c.out.join("\n")) fail(`${label}: case ${ci}: real JavaScript prints ${JSON.stringify(got)}, the mission expects ${JSON.stringify(c.out)}`);
        } catch (e) {
            fail(`${label}: case ${ci}: real JavaScript failed on the solution: ${(e as Error).message}`);
        }
    }
    // the starting code does not solve it
    if (checkMission(m, m.starter).passed) fail(`${label}: solved at the start`);
    if (checkMission(m, "").passed) fail(`${label}: empty code passes`);
    // wrong answers are rejected
    for (const w of m.wrong) {
        wrongCount++;
        if (checkMission(m, w).passed) fail(`${label}: a wrong answer passes:\n${w}`);
    }
    // printing the example's answer straight away is not enough when hidden cases exist
    if (m.cases.length > 1 && m.cases[0].out.length) {
        const hard = m.cases[0].out.map((l) => `console.log(${JSON.stringify(l)});`).join("\n");
        if (checkMission(m, hard).passed) fail(`${label}: a hard-coded answer passes`);
    }
}
if (answers.size < 3) fail("quiz answers always sit at the same positions");
if (hiddenCases < 60) fail(`only ${hiddenCases} hidden cases`);

if (failed) {
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
const codeCount = missions.filter((m) => m.cases.length > 1).length;
console.log(`all good: ${CORPUS.length} programs give the same output in our interpreter and in real JavaScript, ${missions.length} missions in ${WORLDS.length} worlds are solvable (${nodeChecks} runs also checked in real JavaScript), none solved at the start, ${wrongCount} wrong answers rejected, ${hiddenCases} hidden cases in ${codeCount} missions`);
