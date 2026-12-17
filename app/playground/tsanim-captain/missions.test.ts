// Runs every Tsanim Captain mission in the real tsanim engine: the starter code must NOT pass, the solution must.
// The engine is not part of this site's source (a built copy is in public/tsanim/), so the test reads the engine's
// own source: TSANIM_DIR=/path/to/clj-three-demo/ts (default ../../git/clj-three-demo/ts). Skipped if it is missing.
// Run with: npm run test:tsanim
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..", "..", "..");
const engine = resolve(process.env.TSANIM_DIR ?? join(site, "..", "..", "git", "clj-three-demo", "ts"));

async function main() {
    if (!existsSync(join(engine, "src", "clanim", "sandbox.ts"))) {
        console.log(`skipped: no tsanim engine at ${engine} (set TSANIM_DIR)`);
        return;
    }
    const load = (f: string) => import(pathToFileURL(join(engine, "src", "clanim", f)).href);
    const [api, sandbox, anim, color] = await Promise.all(["index.ts", "sandbox.ts", "anim.ts", "color.ts"].map(load));
    const { factsOf } = await import(pathToFileURL(join(site, "public", "tsanim-game", "facts.js")).href);
    const { missions } = await import("./missions");
    type F = import("./facts").Facts;

    let failed = 0;
    const fail = (msg: string) => {
        failed++;
        console.log(`✗ ${msg}`);
    };
    const run = (code: string): { facts?: F; error?: string } => {
        const r = sandbox.run(code);
        if (r.error) return { error: `${r.error} (line ${r.line})` };
        if (!r.scene) return { error: "no scene" };
        return { facts: factsOf(r.scene, { stateAt: anim.stateAt, bbox: api.bbox }, code, color.palette) };
    };

    const ids = missions.map((m: { id: string }) => m.id);
    for (const id of ids.filter((x: string, i: number) => ids.indexOf(x) !== i)) fail(`duplicate mission id ${id}`);

    for (const [i, m] of missions.entries()) {
        const label = `mission ${i + 1} ${m.id}`;
        let ok = true;
        const bad = (msg: string) => {
            ok = false;
            fail(`${label}: ${msg}`);
        };
        if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) bad("bad quiz");
        const labels = m.rules.map((r: { label: string }) => r.label);
        if (new Set(labels).size !== labels.length) bad("duplicate rule labels");

        const start = run(m.starter);
        if (start.error) bad(`the starter does not run: ${start.error}`);
        else if (m.rules.every((r: { test: (f: F) => boolean }) => r.test(start.facts!))) bad("the starter already passes");

        const done = run(m.solution);
        if (done.error) bad(`the solution does not run: ${done.error}`);
        else for (const r of m.rules) if (!r.test(done.facts!)) bad(`the solution fails the rule "${r.label}"`);
        if (ok) console.log(`✓ ${label}`);
    }

    // errors are reported with a line number, and a missing scene is reported
    const e1 = run("scene(\n  play(create('c', nope()))\n)");
    if (!e1.error || !/line 2/.test(e1.error)) fail(`error report: ${e1.error}`);
    const e2 = run("circle()");
    if (!e2.error) fail("a shape that is not a scene should be reported");
    const e3 = run("scene(");
    if (!e3.error) fail("a syntax error should be reported");

    console.log(failed ? `${failed} failure(s)` : `all ${missions.length} Tsanim missions pass with their solutions`);
    process.exitCode = failed ? 1 : 0;
}
main();
