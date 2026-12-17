// Kotlin Quest tests. Run with: npm run test:kotlin  (or: npx tsx app/playground/kotlin-quest/kotlin.test.ts)
// 1. The interpreter must print what real Kotlin prints on a corpus of hand-checked programs and error cases.
// 2. Integer arithmetic is compared with BigInt, string and list functions with JS built-ins, on seeded random input.
// 3. Every mission: the solution passes, the starter does not, plausible wrong answers are rejected, the quiz is valid.
import { CHEAT, JAVA_TABLE } from "../components/kotlin/cheat";
import { gradeMission, norm } from "../components/kotlin/grade";
import { missions, RANKS, WORLDS, rankFor, worldStart } from "../components/kotlin/missions";
import { runKotlin } from "../components/kotlin/run";
import { CASES, ERRORS } from "./kotlin.cases";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- 1. the corpus ----------
const names = new Set<string>();
for (const c of CASES) {
    if (names.has(c.name)) fail(`duplicate case name: ${c.name}`);
    names.add(c.name);
    const r = runKotlin(c.code, { stdin: c.stdin });
    if (r.error) fail(`${c.name}: unexpected ${r.error.kind} error: ${r.error.message} (line ${r.error.line})`);
    else if (norm(r.out) !== norm(c.out)) fail(`${c.name}:\n   got:  ${JSON.stringify(r.out)}\n   want: ${JSON.stringify(c.out)}`);
}
for (const c of ERRORS) {
    if (names.has(c.name)) fail(`duplicate case name: ${c.name}`);
    names.add(c.name);
    const r = runKotlin(c.code);
    if (!r.error) {
        fail(`${c.name}: expected ${c.kind} error "${c.msg}", but the program ran and printed ${JSON.stringify(r.out)}`);
        continue;
    }
    const kindOk = r.error.kind === c.kind || (c.kind === "syntax" && r.error.kind === "unsupported");
    if (!kindOk) fail(`${c.name}: kind ${r.error.kind}, want ${c.kind} (${r.error.message})`);
    if (!r.error.message.includes(c.msg)) fail(`${c.name}: message "${r.error.message}" does not contain "${c.msg}"`);
    if (c.kind !== "runtime" && r.out !== "") fail(`${c.name}: a compile error must not print anything, got ${JSON.stringify(r.out)}`);
}
// the output before an uncaught exception is kept
{
    const r = runKotlin('fun main() {\n    println("before")\n    error("boom")\n}\n');
    eq("output before a crash is kept", r.out, "before\n");
    eq("a crash reports the line", r.error?.line, 3);
}
// errors point at the right line
{
    const r = runKotlin('fun main() {\n    val a = 1\n    val b: String = a\n}\n');
    eq("type mismatch line", [r.error?.kind, r.error?.line], ["compile", 3]);
}

// ---------- 2. random checks against independent truth ----------
let seed = 12345;
const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
};
const rint = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
const wrap32 = (x: bigint) => Number(BigInt.asIntN(32, x));
let arith = 0;
for (let i = 0; i < 60; i++) {
    const a = i % 3 === 0 ? rint(-2147483648, 2147483647) : rint(-1000, 1000);
    const b = i % 4 === 0 ? rint(-2147483648, 2147483647) : rint(1, 50) * (rnd() < 0.5 ? -1 : 1);
    const code = `fun main() {\n    val a = ${a}\n    val b = ${b}\n    println(a + b)\n    println(a - b)\n    println(a * b)\n    println(a / b)\n    println(a % b)\n}\n`;
    const r = runKotlin(code);
    const A = BigInt(a);
    const B = BigInt(b);
    // BigInt division truncates toward zero and % takes the sign of the dividend, like Kotlin
    const want = [wrap32(A + B), wrap32(A - B), wrap32(A * B), wrap32(A / B), wrap32(A % B)].join("\n") + "\n";
    if (r.out !== want) fail(`int arithmetic for a=${a} b=${b}: got ${JSON.stringify(r.out)} want ${JSON.stringify(want)}`);
    arith++;
}
let lists = 0;
for (let i = 0; i < 25; i++) {
    const xs = Array.from({ length: rint(0, 12) }, () => rint(-20, 20));
    const lit = `listOf<Int>(${xs.join(", ")})`;
    const code = `fun main() {\n    val xs = ${lit}\n    println(xs.sorted())\n    println(xs.filter { it % 2 == 0 }.map { it * it })\n    println(xs.fold(0) { a, b -> a + b })\n    println(xs.distinct())\n    println(xs.reversed().take(3))\n    println(xs.groupBy { it % 3 }.mapValues { it.value.size })\n    println(xs.count { it > 0 })\n}\n`;
    const r = runKotlin(code);
    const sorted = [...xs].sort((p, q) => p - q);
    const grp = new Map<number, number>();
    for (const x of xs) grp.set(x % 3, (grp.get(x % 3) ?? 0) + 1);
    const fmt = (l: number[]) => "[" + l.join(", ") + "]";
    const want = [fmt(sorted), fmt(xs.filter((x) => x % 2 === 0).map((x) => x * x)), String(xs.reduce((a, b) => a + b, 0)), fmt([...new Set(xs)]), fmt([...xs].reverse().slice(0, 3)), "{" + [...grp].map(([k, v]) => `${k}=${v}`).join(", ") + "}", String(xs.filter((x) => x > 0).length)].join("\n") + "\n";
    if (r.out !== want) fail(`list functions on ${lit}:\n   got:  ${JSON.stringify(r.out)}\n   want: ${JSON.stringify(want)}`);
    lists++;
}
let strs = 0;
for (let i = 0; i < 20; i++) {
    const w = Array.from({ length: rint(1, 9) }, () => String.fromCharCode(97 + rint(0, 25))).join("");
    const w2 = Array.from({ length: rint(1, 4) }, () => String.fromCharCode(97 + rint(0, 25))).join("");
    const code = `fun main() {\n    val s = "${w}"\n    println(s.uppercase())\n    println(s.reversed())\n    println(s.length)\n    println(s + "${w2}")\n    println(s.contains("${w2}"))\n    println(s.indexOf("${w2}"))\n    println(s.take(3))\n    println(s.padStart(10, '*'))\n    println(s.replace("${w2}", "_"))\n}\n`;
    const r = runKotlin(code);
    const want = [w.toUpperCase(), [...w].reverse().join(""), String(w.length), w + w2, String(w.includes(w2)), String(w.indexOf(w2)), w.slice(0, 3), w.padStart(10, "*"), w.split(w2).join("_")].join("\n") + "\n";
    if (r.out !== want) fail(`string functions on "${w}"/"${w2}":\n   got:  ${JSON.stringify(r.out)}\n   want: ${JSON.stringify(want)}`);
    strs++;
}
let dbls = 0;
for (let i = 0; i < 20; i++) {
    const a = rint(-500, 500);
    const b = rint(1, 40);
    const r = runKotlin(`fun main() {\n    println(${a}.toDouble() / ${b})\n    println(${a} / ${b}.toDouble())\n    println(${a} * 1.5)\n}\n`);
    const show = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
    const want = [show(a / b), show(a / b), show(a * 1.5)].join("\n") + "\n";
    if (r.out !== want) fail(`double printing for ${a}, ${b}: got ${JSON.stringify(r.out)} want ${JSON.stringify(want)}`);
    dbls++;
}

// ---------- 3. missions ----------
const ids = new Set<string>();
let wrongRejected = 0;
let rotated = 0;
for (const [i, m] of missions.entries()) {
    if (ids.has(m.id)) fail(`duplicate mission id ${m.id}`);
    ids.add(m.id);
    if (m.world < 0 || m.world >= WORLDS.length) fail(`${m.id}: bad world`);
    if (i > 0 && m.world < missions[i - 1].world) fail(`${m.id}: worlds must be in order`);
    for (const f of ["title", "story", "goal", "hint", "learned", "starter", "solution", "icon"] as const) if (!m[f] || !String(m[f]).trim()) fail(`${m.id}: empty ${f}`);
    const q = m.quiz;
    if (q.options.length !== 3 || new Set(q.options).size !== 3) fail(`${m.id}: quiz needs 3 distinct options`);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 2) fail(`${m.id}: quiz answer out of range`);
    if (q.answer !== 0) rotated++;
    if (m.cases.length === 0) fail(`${m.id}: no tests`);
    if (m.wrong.length === 0) fail(`${m.id}: needs at least one wrong answer`);
    if (m.kind === "fn" && m.cases.some((c) => !c.main || !c.main.includes("fun main"))) fail(`${m.id}: fn missions need a main in every test`);
    if (m.kind === "prog" && m.cases.some((c) => c.main)) fail(`${m.id}: prog missions must not have a hidden main`);
    // the solution passes
    const sol = gradeMission(m, m.solution);
    if (!sol.passed) fail(`${m.id}: the solution does not pass: ${sol.message} ${JSON.stringify(sol.failed)}`);
    // the starting state does not
    const start = gradeMission(m, m.starter);
    if (start.passed) fail(`${m.id}: solved at the start`);
    // an empty answer does not
    if (gradeMission(m, "").passed) fail(`${m.id}: an empty answer passes`);
    // wrong answers are rejected
    m.wrong.forEach((w, j) => {
        if (gradeMission(m, w).passed) fail(`${m.id}: wrong answer #${j} was accepted`);
        else wrongRejected++;
    });
    // tests are not all the same output (a hard-coded answer would not pass)
    if (m.cases.length > 1 && new Set(m.cases.map((c) => c.out)).size < 2) fail(`${m.id}: tests must differ`);
    // the solution's own source must not contain a fixed copy of every expected output
    if (m.kind === "prog" && m.cases.length > 1 && m.cases.every((c) => m.solution.includes(c.out) && c.out.length > 3)) fail(`${m.id}: solution hard-codes its output`);
}
eq("worlds all have missions", WORLDS.map((_, w) => missions.some((m) => m.world === w)), WORLDS.map(() => true));
eq("worldStart finds the first mission", WORLDS.map((_, w) => missions[worldStart(w)].world), WORLDS.map((_, w) => w));
if (rotated < missions.length / 4) fail("the right quiz answer should move around");
eq("rank at start", rankFor(0, missions.length).title, RANKS[0].title);
eq("rank at the end", rankFor(missions.length, missions.length).title, "Kotlin Master");
if (CHEAT.length < 8 || JAVA_TABLE.length < 8) fail("cheat sheet is too short");
if (missions.length < 40) fail(`want about 40 missions, have ${missions.length}`);
if (CASES.length + ERRORS.length < 80) fail(`want at least 80 corpus programs, have ${CASES.length + ERRORS.length}`);
const javaNotes = missions.filter((m) => m.java).length;
if (javaNotes < 20) fail(`only ${javaNotes} missions have a coming-from-Java note`);

// ---------- the verdict ----------
if (failed > 0) {
    console.log(`\n${failed} check(s) failed`);
    process.exit(1);
}
console.log(`all good: ${CASES.length} programs matched real Kotlin output and ${ERRORS.length} error cases gave kotlinc-style messages, ${arith} random Int arithmetic, ${lists} list, ${strs} string and ${dbls} Double checks agree with BigInt/JS, ${missions.length} missions in ${WORLDS.length} worlds are solvable, none solved at the start, ${wrongRejected} wrong answers rejected`);
