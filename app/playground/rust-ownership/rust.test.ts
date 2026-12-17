// Tests for Rust Ownership. The checker is run on a corpus of programs labelled with what rustc really says,
// then on every mission: the solution must pass, the starter must not, wrong fixes must be turned away.
// Run with: npx tsx app/playground/rust-ownership/rust.test.ts
import { checkProgram } from "./check";
import { CORPUS } from "./corpus";
import { codeView, defaultLine, snapshotAt } from "./diagram";
import { WORLDS, checkMission, missions } from "./missions";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- the corpus
const names = new Set<string>();
const codes = new Set<string>();
let okCases = 0;
for (const c of CORPUS) {
    if (names.has(c.name)) fail(`duplicate corpus name: ${c.name}`);
    names.add(c.name);
    const r = checkProgram(c.src);
    eq(`corpus "${c.name}"`, [...r.codes].sort(), [...c.want].sort());
    if (!c.want.length) okCases++;
    for (const w of c.want) codes.add(w);
}
for (const must of ["E0382", "E0499", "E0502", "E0505", "E0597", "E0384", "E0106"]) if (!codes.has(must)) fail(`the corpus has no case for ${must}`);
if (CORPUS.length < 60) fail("fewer than 60 corpus cases");

// ---------- non-lexical lifetimes: the same two lines are fine or not depending on the last use
const base = (mid: string) => `fn main() {\n    let mut s = String::from("a");\n    let r = &s;\n${mid}\n}\n`;
eq("NLL: reader finished before the write", checkProgram(base(`    println!("{}", r);\n    s.push_str("b");`)).codes, []);
eq("NLL: reader used after the write", checkProgram(base(`    s.push_str("b");\n    println!("{}", r);`)).codes, ["E0502"]);
eq("NLL: reader never used", checkProgram(base(`    s.push_str("b");`)).codes, []);

// ---------- messages look like rustc
const t = checkProgram(`fn main() {\n    let s1 = String::from("hi");\n    let s2 = s1;\n    println!("{}", s1);\n}\n`).text;
for (const part of ["error[E0382]: borrow of moved value: `s1`", "--> src/main.rs:4:20", "value moved here", "value borrowed here after move", "^^"]) if (!t.includes(part)) fail(`message lacks "${part}"`);

// ---------- never crash on broken code
for (const junk of ["", "fn", "fn main( {", "let x = ;", "fn main() { let x = 5 }", "fn main() { match x {} }", "fn main() { let c = || 1; }", "struct S { a: }"]) {
    try {
        checkProgram(junk);
    } catch (e) {
        fail(`crash on ${JSON.stringify(junk)}: ${(e as Error).message}`);
    }
}
eq("closures are reported as unsupported", checkProgram("fn main() { let c = || 1; }").unsupported, true);

// ---------- missions
eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
for (let w = 0; w < WORLDS.length; w++) if (missions.filter((m) => m.world === w).length < 3) fail(`world ${w} has fewer than 3 missions`);
let wrongCount = 0;
let altCount = 0;
const answers = new Set<number>();
for (const [i, m] of missions.entries()) {
    const label = `mission ${i + 1} ${m.id}`;
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3) fail(`${label}: bad quiz options`);
    if (m.quiz.answer < 0 || m.quiz.answer > 2) fail(`${label}: bad quiz answer`);
    answers.add(m.quiz.answer);
    if (!m.story || !m.goal || !m.hint || !m.learned || !m.why) fail(`${label}: missing text`);
    if (!m.wrong.length) fail(`${label}: no wrong answers listed`);
    const start = checkMission(m, m.starter);
    if (start.passed) fail(`${label}: the starter already passes`);
    eq(`${label} starter error`, checkProgram(m.starter).codes, [m.expect]);
    const sol = checkMission(m, m.solution);
    if (!sol.passed) fail(`${label}: the solution fails: ${sol.message} ${sol.res.text}`);
    for (const a of m.alts) {
        altCount++;
        const r = checkMission(m, a);
        if (!r.passed) fail(`${label}: an alternative fails: ${r.message} ${r.res.text}`);
    }
    for (const w of m.wrong) {
        wrongCount++;
        if (checkMission(m, w).passed) fail(`${label}: a wrong fix passes:\n${w}`);
    }
    // simple generic wrong answers: nothing, and only main with no body
    if (checkMission(m, "fn main() {}\n").passed) fail(`${label}: an empty main passes`);
    if (checkMission(m, "").passed) fail(`${label}: empty code passes`);
    wrongCount += 2;
    // the pictures work for the starter and the solution
    if (!checkProgram(m.solution).flows.length) fail(`${label}: no picture for the solution`);
    for (const src of [m.starter, m.solution]) {
        const res = checkProgram(src);
        if (!res.flows.length) continue; // type errors stop before the borrow checker, as in rustc
        const v = codeView(res, src);
        if (!v.bars.length) fail(`${label}: no bars`);
        const s = snapshotAt(res, src, defaultLine(res, src));
        if (!s || !s.stack.length) fail(`${label}: empty memory picture`);
    }
}
if (answers.size < 3) fail("quiz answers are not spread over the options");

if (failed) {
    console.log(`${failed} failure(s)`);
    process.exit(1);
}
console.log(`all good: ${CORPUS.length} labelled programs (${CORPUS.length - okCases} with errors in ${codes.size} error codes, ${okCases} that compile), ${missions.length} missions in ${WORLDS.length} worlds are solvable (${altCount} alternative fixes too), none solved at the start, ${wrongCount} wrong fixes rejected`);
