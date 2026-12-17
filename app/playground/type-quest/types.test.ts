// Type Quest test. The game ships a small TypeScript engine (no compiler in the browser). This test runs the real
// TypeScript compiler from node_modules next to it and checks that the two agree:
//   - on a corpus of snippets (which lines have errors, and the type the hover shows),
//   - on Equal and assignability questions,
//   - on every mission: starter, solution, wrong answers, cheat answers and the cheat sheet.
// Run with: npm run test:typequest
import { CHEAT_SHEET } from "./cheatsheet";
import { checkMission, programOf, runMission } from "./check";
import { CORPUS } from "./corpus";
import { checkProgram } from "./engine";
import { WORLDS, missions, rankFor, worldStart } from "./missions";
import { realCheck } from "./tsc-harness";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const lineSet = (errors: { line: number }[]) => [...new Set(errors.map((e) => e.line))].join(",");
const brief = (errors: { line: number; message: string }[]) => errors.map((e) => `${e.line}:${e.message.split("\n")[0]}`).join(" | ");

const started = Date.now();

// ---------- 1. the corpus: the engine and the real compiler must agree ----------
let corpusClean = 0;
let corpusBroken = 0;
let corpusShown = 0;
CORPUS.forEach((code, i) => {
    const mine = checkProgram(code);
    const real = realCheck(code, true);
    if (lineSet(mine.errors) !== lineSet(real.errors)) fail(`corpus #${i}: error lines differ. engine [${lineSet(mine.errors)}] real [${lineSet(real.errors)}]\n    engine: ${brief(mine.errors)}\n    real: ${brief(real.errors)}`);
    if (real.errors.length) corpusBroken++;
    else corpusClean++;
    const names = (/\/\/ show: (.*)/.exec(code)?.[1] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    for (const n of names) {
        corpusShown++;
        const a = mine.hover(n);
        const b = real.show(n);
        if (a !== b) fail(`corpus #${i}: hover of ${n}: engine ${a}, real ${b}`);
    }
});
if (CORPUS.length < 90 || corpusBroken < 30 || corpusClean < 20 || corpusShown < 90) fail(`the corpus is too small: ${CORPUS.length} snippets, ${corpusBroken} broken, ${corpusClean} clean, ${corpusShown} hovers`);

// ---------- 2. Equal and assignability against the real compiler ----------
const EQUAL: [string, string][] = [
    ["{ a: 1 } & { b: 2 }", "{ a: 1; b: 2 }"],
    ["{ a: 1 } & { b: 2 }", "{ b: 2 } & { a: 1 }"],
    ["string[]", "Array<string>"],
    ["readonly string[]", "string[]"],
    ["any", "unknown"],
    ["any", "number"],
    ["never", "never"],
    ['"a" | "b"', '"b" | "a"'],
    ["{ a?: number }", "{ a?: number | undefined }"],
    ["{ a?: number }", "{ a: number | undefined }"],
    ["{ readonly a: 1 }", "{ a: 1 }"],
    ["(x: number) => void", "(y: number) => void"],
    ["(x: number) => void", "(x: number) => undefined"],
    ["() => void", "(x?: number) => void"],
    ["[1, 2]", "[1, 2]"],
    ["[1, 2]", "readonly [1, 2]"],
    ["[a: string]", "[string]"],
    ["Partial<{ a: 1 }>", "{ a?: 1 }"],
    ["Required<{ a?: 1 }>", "{ a: 1 }"],
    ["boolean", "true | false"],
    ["1 | number", "number"],
    ["string | never", "string"],
    ["{}", "object"],
    ["{}", "unknown"],
    ["null", "undefined"],
    ["Pick<{ a: 1; b: 2 }, 'a'>", "{ a: 1 }"],
    ["Omit<{ a: 1; b: 2 }, 'a'>", "{ b: 2 }"],
    ["Record<'a' | 'b', 1>", "{ a: 1; b: 1 }"],
    ["Record<string, 1>", "{ [k: string]: 1 }"],
    ["Exclude<'a' | 'b', 'a'>", "'b'"],
    ["Extract<'a' | 1, string>", "'a'"],
    ["NonNullable<string | null>", "string"],
    ["ReturnType<() => number>", "number"],
    ["Parameters<(a: 1, b: 2) => void>", "[1, 2]"],
    ["Awaited<Promise<Promise<1>>>", "1"],
    ["keyof { a: 1; b: 2 }", "'a' | 'b'"],
    ["{ a: 1; b: 2 }['a']", "1"],
    ["`a${'x' | 'y'}`", "'ax' | 'ay'"],
    ["`${number}`", "string"],
    ["Capitalize<'abc'>", "'Abc'"],
    ["Promise<string>", "Promise<number>"],
    ["{ a: { b: 1 } }", "{ a: { b: 1 } }"],
    ["(string | number)[]", "Array<string | number>"],
    ["string[] | number[]", "(string | number)[]"],
    ["[string, ...number[]]", "[string, ...number[]]"],
    ["{ a: 1 } | { a: 1 }", "{ a: 1 }"],
];
let equalYes = 0;
EQUAL.forEach(([a, b], i) => {
    const code = `type R = Expect<Equal<${a}, ${b}>>;\n`;
    const mine = checkProgram(code).errors.length === 0;
    const real = realCheck(code, true).errors.length === 0;
    if (mine !== real) fail(`Equal #${i} <${a}, ${b}>: engine says ${mine}, real compiler says ${real}`);
    if (real) equalYes++;
});
if (equalYes < 15 || equalYes > EQUAL.length - 15) fail(`the Equal list needs both answers: ${equalYes} true of ${EQUAL.length}`);

const ASSIGN: [string, string][] = [
    ["string", "string | number"],
    ["string | number", "string"],
    ['"a"', "string"],
    ["string", '"a"'],
    ["1", "number"],
    ["number", "1 | 2"],
    ["true", "boolean"],
    ["boolean", "true"],
    ["null", "string | null"],
    ["undefined", "void"],
    ["void", "undefined"],
    ["never", "string"],
    ["string", "never"],
    ["string", "unknown"],
    ["unknown", "string"],
    ["any", "string"],
    ["string", "any"],
    ["{ a: 1; b: 2 }", "{ a: 1 }"],
    ["{ a: 1 }", "{ a: 1; b: 2 }"],
    ["{ a: 1 }", "{ a?: 1 }"],
    ["{ a?: 1 }", "{ a: 1 }"],
    ["{ readonly a: 1 }", "{ a: 1 }"],
    ["{ a: 1 }", "{}"],
    ["{ a: 1 }", "object"],
    ["string", "object"],
    ["string", "{}"],
    ["null", "{}"],
    ["{ a: 1 } & { b: 2 }", "{ a: 1; b: 2 }"],
    ["{ a: 1; b: 2 }", "{ a: 1 } & { b: 2 }"],
    ["{ a: 1 } | { b: 2 }", "{ a?: 1; b?: 2 }"],
    ["[1, 2]", "number[]"],
    ["number[]", "[1, 2]"],
    ["[1, 2]", "[number, number]"],
    ["[1]", "[1, 2]"],
    ["[1, 2, 3]", "[1, 2]"],
    ["readonly number[]", "number[]"],
    ["number[]", "readonly number[]"],
    ["[1, 2]", "readonly [1, 2]"],
    ["readonly [1, 2]", "[1, 2]"],
    ["(a: number) => void", "(a: number, b: string) => void"],
    ["(a: number, b: string) => void", "(a: number) => void"],
    ["(a: string) => void", "(a: 'x') => void"],
    ["(a: 'x') => void", "(a: string) => void"],
    ["() => number", "() => number | string"],
    ["() => number | string", "() => number"],
    ["() => string", "() => void"],
    ["{ m(x: 'a'): void }", "{ m(x: string): void }"],
    ["{ m: (x: 'a') => void }", "{ m: (x: string) => void }"],
    ["`a${string}`", "string"],
    ["string", "`a${string}`"],
    ["'abc'", "`a${string}`"],
    ["'xbc'", "`a${string}`"],
    ["'1.5'", "`${number}`"],
    ["'x'", "`${number}`"],
    ["{ [k: string]: number }", "{ a: number }"],
    ["{ a: number }", "{ [k: string]: number }"],
    ["Promise<1>", "Promise<number>"],
    ["Promise<number>", "Promise<1>"],
    ["{ kind: 'a' | 'b' }", "{ kind: 'a' } | { kind: 'b' }"],
    ["{ a: { b: 1 } }", "{ a: { b: number } }"],
    ["Partial<{ a: 1 }>", "{ a: 1 }"],
    ["{ a: 1 }", "Partial<{ a: 1 }>"],
];
let assignYes = 0;
ASSIGN.forEach(([a, b], i) => {
    const code = `declare const s: ${a};\nconst t: ${b} = s;\n`;
    const mine = checkProgram(code).errors.length === 0;
    const real = realCheck(code, true).errors.length === 0;
    if (mine !== real) fail(`assignable #${i} ${a} to ${b}: engine says ${mine}, real compiler says ${real}`);
    if (real) assignYes++;
});
if (assignYes < 20 || assignYes > ASSIGN.length - 20) fail(`the assignability list needs both answers: ${assignYes} true of ${ASSIGN.length}`);

// ---------- 3. the missions ----------
eq("35 missions", missions.length, 35);
eq("7 worlds", WORLDS.length, 7);
eq("ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
for (let w = 0; w < WORLDS.length; w++) {
    if (missions.filter((m) => m.world === w).length < 4) fail(`world ${w} has fewer than 4 missions`);
    eq(`worldStart(${w}) points into the world`, missions[worldStart(w)].world, w);
}
const kinds = { fix: 0, write: 0, hover: 0 };
const positions = new Set<number>();
let wrongCount = 0;
let cheatCount = 0;
let wrongAnswerSets = 0;
let linesAgreed = 0;
let hoversAgreed = 0;

for (const [i, m] of missions.entries()) {
    const label = `mission ${i + 1} ${m.id}`;
    kinds[m.kind]++;
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3) fail(`${label}: the quiz needs 3 different options`);
    if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(`${label}: the quiz answer is not an option`);
    positions.add(m.quiz.answer);
    if (!m.story || !m.goal || !m.hint || !m.learned || !m.title) fail(`${label}: missing text`);

    const compare = (what: string, code: string, expectErrors: boolean) => {
        const { text } = programOf(m, code);
        const mine = runMission(m, code).result.errors;
        const real = realCheck(text, true).errors;
        if (lineSet(mine) !== lineSet(real)) fail(`${label} ${what}: error lines differ. engine [${lineSet(mine)}] real [${lineSet(real)}]\n    engine: ${brief(mine)}\n    real: ${brief(real)}`);
        else linesAgreed++;
        if (expectErrors !== real.length > 0) fail(`${label} ${what}: the real compiler ${real.length ? "reports errors" : "reports none"}: ${brief(real)}`);
    };

    if (m.kind === "hover") {
        if (!m.asks || !m.answers || m.asks.length !== m.answers.length || m.asks.length < 1) fail(`${label}: asks and answers do not match`);
        const real = realCheck(m.starter, false);
        const mine = runMission(m, m.starter);
        if (real.errors.length || mine.problems.length) fail(`${label}: the code has errors: ${brief(real.errors)}`);
        (m.asks ?? []).forEach((name, k) => {
            const a = mine.result.hover(name);
            const b = real.show(name);
            if (a !== b) fail(`${label}: hover of ${name}: engine ${a}, real compiler ${b}`);
            else if (a !== m.answers![k]) fail(`${label}: hover of ${name} is ${a}, the mission says ${m.answers![k]}`);
            else hoversAgreed++;
        });
        if (!checkMission(m, "", m.answers ?? []).passed) fail(`${label}: the right answers are rejected: ${checkMission(m, "", m.answers ?? []).message}`);
        if (checkMission(m, "", (m.asks ?? []).map(() => "")).passed) fail(`${label}: empty answers are accepted`);
        for (const [k, w] of (m.wrongAnswers ?? []).entries()) {
            wrongAnswerSets++;
            if (checkMission(m, "", w).passed) fail(`${label}: wrong answers #${k} are accepted: ${JSON.stringify(w)}`);
        }
        if ((m.wrongAnswers ?? []).length < 2) fail(`${label}: needs at least 2 sets of wrong answers`);
        // naming the thing instead of writing its type is not an answer
        const name0 = (m.asks ?? [])[0];
        const cheat = (m.asks ?? []).map((n) => `typeof ${n}`);
        if (checkMission(m, "", cheat).passed) fail(`${label}: typeof answers are accepted`);
        if (name0 && checkMission(m, "", [name0, ...(m.answers ?? []).slice(1)]).passed) fail(`${label}: answering with the name itself is accepted`);
        continue;
    }

    compare("starter", m.starter, true);
    compare("solution", m.solution, false);
    if (checkMission(m, m.starter).passed) fail(`${label}: the starting code is accepted`);
    const ok = checkMission(m, m.solution);
    if (!ok.passed) fail(`${label}: the solution is rejected: ${ok.message}`);
    if (m.wrong.length < 2) fail(`${label}: needs at least 2 wrong answers`);
    for (const [k, w] of m.wrong.entries()) {
        wrongCount++;
        compare(`wrong #${k}`, w, true);
        if (checkMission(m, w).passed) fail(`${label}: wrong answer #${k} is accepted`);
    }
    if (m.cheats.length < 1) fail(`${label}: needs a cheat answer`);
    for (const [k, c] of m.cheats.entries()) {
        cheatCount++;
        // redefining Expect or Equal clashes with the helpers the real compiler is given, so only the rules are checked
        if (!/\btype (Equal|Expect)\b/.test(c)) compare(`cheat #${k}`, c, false);
        const v = checkMission(m, c);
        if (v.passed) fail(`${label}: cheat #${k} is accepted`);
        else if (v.problems.length) fail(`${label}: cheat #${k} should type-check but the rules should reject it, got problems: ${brief(v.problems)}`);
    }
    // the empty answer, and an answer that only silences the checker
    if (checkMission(m, "").passed) fail(`${label}: empty code is accepted`);
    if (checkMission(m, `${m.solution}\n// @ts-ignore\nconst z: number = "x";\n`).passed) fail(`${label}: ts-ignore is accepted`);
    if (checkMission(m, `${m.solution}\nlet z: any = 1;\n`).passed) fail(`${label}: any is accepted`);
    if (m.kind === "write" && checkMission(m, `${m.solution}\ntype Equal<X, Y> = true;\n`).passed) fail(`${label}: redefining Equal is accepted`);
    if (m.kind === "write" && !m.locked) fail(`${label}: a write mission needs locked tests`);
}
eq("mission kinds", kinds, { fix: 15, write: 13, hover: 7 });
if (positions.size < 3) fail(`the quiz answers are always in the same place: ${[...positions]}`);

// ranks
eq("rank at the start", rankFor(0, 35).title, "Newbie");
eq("rank at the end", rankFor(35, 35).title, "TypeScript Master");
eq("rank in the middle", rankFor(20, 35).title, "Narrower");

// ---------- 4. hover answers: other spellings of the same type are fine ----------
const hoverBasics = missions.find((m) => m.id === "hover-basics")!;
const okAnswers = ['"hello"', "string", "Array<number>", "{ tags: string[]; id: number }"];
if (!checkMission(hoverBasics, "", okAnswers).passed) fail(`other spellings are rejected: ${checkMission(hoverBasics, "", okAnswers).message}`);
const narrowed = missions.find((m) => m.id === "hover-narrowed")!;
if (!checkMission(narrowed, "", ["null", "string", "number", '"c" | "b"']).passed) fail("a union in another order is rejected");
if (checkMission(narrowed, "", ["null", "string", "number", "Light"]).passed) fail("an unknown name is accepted");
if (!/valid type|Not quite|Cannot find/.test(checkMission(narrowed, "", ["null", "string", "number", "(("]).message)) fail("a broken type gets no useful message");

// ---------- 5. the cheat sheet ----------
for (const s of CHEAT_SHEET) {
    const mine = checkProgram(s.code).errors;
    const real = realCheck(s.code, true).errors;
    if (mine.length || real.length) fail(`cheat sheet "${s.title}": engine ${brief(mine)}; real ${brief(real)}`);
}
if (CHEAT_SHEET.length < 15) fail("the cheat sheet is short");

// ---------- 6. nothing the player types may crash the engine ----------
let fuzzed = 0;
let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (const m of missions) {
    if (m.kind === "hover") continue;
    for (let k = 0; k < 25; k++) {
        const s = m.solution;
        const at = Math.floor(rnd() * s.length);
        const len = 1 + Math.floor(rnd() * 6);
        const variant = k % 3 === 0 ? s.slice(0, at) + s.slice(at + len) : k % 3 === 1 ? s.slice(0, at) : s.slice(0, at) + "<>[]{}()|&?:=;".charAt(Math.floor(rnd() * 14)) + s.slice(at);
        try {
            const v = checkMission(m, variant);
            if (typeof v.passed !== "boolean") fail(`${m.id}: no verdict for a broken input`);
            if (runMission(m, variant).result.errors.some((d) => d.code === 9999)) fail(`${m.id}: the engine failed inside on ${JSON.stringify(variant)}`);
        } catch (e) {
            fail(`${m.id}: the engine threw on ${JSON.stringify(variant)}: ${(e as Error).message}`);
        }
        fuzzed++;
    }
}
for (const junk of ["", "}", "const", "type = ;", "function (", "const x: = 1;", "type A<T> = A<T>;", "type A = A;", "interface I extends I {}", "const a = a;", "type T = { a: T }; const t: T = t;", "`", '"abc', "/* x", "type A<T> = A<T[]>; type B = A<1>;", "type Inf<T> = T extends unknown ? Inf<[T]> : never; type X = Inf<1>;", "type L = { next: L }; declare const l: L; const m: L = l.next.next.next;", "interface A { b: B } interface B { a: A } declare const a: A; const x: B = a.b.a.b;"]) {
    try {
        const r = checkProgram(junk);
        if (r.errors.some((d) => d.code === 9999) && !/A<T\[\]>|Inf</.test(junk)) fail(`the engine failed inside on ${JSON.stringify(junk)}`);
    } catch (e) {
        fail(`the engine threw on ${JSON.stringify(junk)}: ${(e as Error).message}`);
    }
}

// ---------- 7. speed: the game checks on every key press ----------
const t0 = Date.now();
for (const m of missions) if (m.kind !== "hover") runMission(m, m.solution);
const perRun = (Date.now() - t0) / missions.filter((m) => m.kind !== "hover").length;
if (perRun > 60) fail(`checking is slow: ${perRun.toFixed(1)} ms per mission`);

if (failed) {
    console.log(`\n${failed} problem${failed === 1 ? "" : "s"}`);
    process.exit(1);
}
console.log(
    `all good: ${CORPUS.length} snippets (${corpusBroken} with errors, ${corpusShown} hovers), ${EQUAL.length} Equal and ${ASSIGN.length} assignability questions agree with the real TypeScript compiler; ` +
        `${missions.length} missions in ${WORLDS.length} worlds (${kinds.fix} fix, ${kinds.write} write, ${kinds.hover} hover): solutions pass, starters fail, ${wrongCount} wrong code answers and ${wrongAnswerSets} wrong hover answers rejected, ` +
        `${cheatCount} cheats refused, ${linesAgreed} error-line comparisons and ${hoversAgreed} hover texts match tsc, ${CHEAT_SHEET.length} cheat sheet snippets compile, ${fuzzed} broken inputs handled, ${perRun.toFixed(1)} ms per check, ${((Date.now() - started) / 1000).toFixed(1)} s`,
);
