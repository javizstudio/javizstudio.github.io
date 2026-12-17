// Every Tailwind Captain mission: the starter must NOT pass, the solution must, and every class in the solution
// must be real Tailwind (compiled with the installed tailwindcss v4).
// Run with: npm run test:tailwind
import { compile } from "@tailwindcss/node";
import { classesOf, evaluate, missions } from "./missions";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};

async function main() {
    const ids = missions.map((m) => m.id);
    for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) fail(`duplicate mission id ${id}`);

    for (const [i, m] of missions.entries()) {
        const label = `mission ${i + 1} ${m.id}`;
        let ok = true;
        const bad = (msg: string) => {
            ok = false;
            fail(`${label}: ${msg}`);
        };
        if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) bad("bad quiz");
        if (evaluate(m, m.starter).every((r) => r.ok)) bad("the starter already passes");
        for (const r of evaluate(m, m.solution)) if (!r.ok) bad(`solution fails rule "${r.rule.label}"`);
        const labels = m.rules.map((r) => r.label);
        if (new Set(labels).size !== labels.length) bad("duplicate rule labels");

        // every class on the solution's elements is real Tailwind (the page's own @theme is added to the compiler)
        const theme = [...m.solution.matchAll(/<style type="text\/tailwindcss">([\s\S]*?)<\/style>/g)].map((x) => x[1]).join("\n");
        const compiler = await compile(`@import "tailwindcss";\n${theme}`, { base: process.cwd(), onDependency() {} });
        const empty = compiler.build([]);
        for (const tag of m.solution.matchAll(/<[a-zA-Z][\w-]*\b[^>]*\sclass="([^"]*)"/g)) {
            for (const token of tag[1].split(/\s+/).filter(Boolean)) {
                if (token === "group") continue; // a marker class that has no CSS of its own
                if (compiler.build([token]) === empty) bad(`"${token}" is not a Tailwind class`);
            }
        }
        if (ok) console.log(`✓ ${label}`);
    }

    // the class reader handles quotes, other attributes and missing elements
    if (classesOf(`<p data-id="x" id='x' class='a  b'>`, "x")?.join() !== "a,b") fail("classesOf with single quotes");
    if (classesOf(`<p id="x">`, "x")?.length !== 0) fail("classesOf with no class attribute");
    if (classesOf(`<p id="y" class="a">`, "x") !== null) fail("classesOf for a missing element");
    if (classesOf(`<p data-class="no" id="x" class="yes">`, "x")?.join() !== "yes") fail("classesOf must not read data-class");

    console.log(failed ? `${failed} failure(s)` : `all ${missions.length} Tailwind missions pass with their solutions`);
    process.exit(failed ? 1 : 0);
}
main();
