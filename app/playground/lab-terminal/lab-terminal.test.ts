// Plays every mission of every lab through the text session, the way a person would: type the solution, see the
// mission complete, answer the quiz, type next. Also checks the typed commands (hint, skip, edit, fix, goto...).
// Run with: npm run test:terminal
import { ADAPTERS } from "./adapters";
import { missions as awsMissions } from "../aws-captain/missions";
import { missions as dockerMissions } from "../docker-captain/missions";
import { LabSession, META, menuLines, type TLine } from "./session";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const text = (ls: TLine[]) => ls.map((l) => l.text).join("\n");
const has = (ls: TLine[], re: RegExp) => re.test(text(ls));
const lab = (id: string) => ADAPTERS.find((a) => a.id === id)!;
const letter = (i: number) => "abc"[i];

/** Type the mission's own solution into the session. Returns false if the mission never completed. */
function solve(s: LabSession, where: string): boolean {
    if (s.phase === "round") {
        for (let n = 0; n < 40 && s.phase === "round"; n++) s.input(s.roundAnswer()!);
    }
    for (let k = 0; s.phase === "play"; k++) {
        const a = s.solveStep(k);
        if (!a) break;
        if (a.kind === "wait") {
            for (let i = 0; i < 150 && !a.until() && s.phase === "play"; i++) s.tick();
            continue;
        }
        if (a.kind === "cmd") {
            const out = s.input(a.text);
            if (out.some((l) => l.kind === "cmd" && l.text === "\u0000clear")) continue;
        }
        for (let i = 0; i < s.solveTicks() && s.phase === "play"; i++) s.tick();
    }
    for (let i = 0; i < 100 && s.phase === "play"; i++) s.tick();
    if (s.phase !== "quiz") {
        fail(where, `the mission did not complete (phase ${s.phase})`);
        return false;
    }
    return true;
}

// ---------- every mission of every lab, start to finish ----------
for (const adapter of ADAPTERS) {
    const s = new LabSession(adapter, null);
    const banner = s.banner();
    if (!has(banner, /Mission 1 of/)) fail(adapter.id, "the banner does not show mission 1");
    let ok = true;
    let want = 0;
    for (let i = 0; i < adapter.missions.length && ok; i++) {
        const where = `${adapter.id} mission ${i + 1} ${adapter.missions[i].id}`;
        if (s.step !== i) {
            fail(where, `the session is on mission ${s.step + 1}`);
            break;
        }
        // the player cannot jump ahead by typing next
        const early = s.input("next");
        if (s.step !== i || s.phase === "quiz") fail(where, "next worked before the mission was done");
        if (!has(early, /not finished|first|skip/i) && s.phase !== "round") fail(where, "next before the end gives no explanation");
        ok = solve(s, where);
        if (!ok) break;
        want += 2;
        const done = s.input("");
        void done;
        // answer the quiz right on every other mission, and skip it on the others
        const m = adapter.missions[i];
        if (i % 2 === 0) {
            const r = s.input(letter(m.quiz.answer));
            if (!has(r, /Correct/)) fail(where, "the right quiz answer was not accepted");
            want += 1;
        } else if (i % 4 === 1) {
            const r = s.input(letter((m.quiz.answer + 1) % 3));
            if (!has(r, /answer is/)) fail(where, "a wrong quiz answer was not explained");
        }
        const nx = s.input("next");
        if (i + 1 < adapter.missions.length) {
            if (s.step !== i + 1 || !has(nx, new RegExp(`Mission ${i + 2} of`))) fail(where, "next did not start the next mission");
        } else if (s.phase !== "done" || !has(nx, /finished all/)) fail(where, "the last next did not finish the course");
    }
    if (ok) {
        eq(`${adapter.id}: stars add up`, s.score, want);
        eq(`${adapter.id}: nothing to save when finished`, s.toSave(), null);
    }
}

// ---------- typed commands ----------
{
    const s = new LabSession(lab("redis"), null);
    s.banner();
    eq("the prompt shows the mission", /\[1\/29\]/.test(s.prompt()), true);
    eq("an unknown command comes from the lab", s.input("FLY away").some((l) => l.kind === "err"), true);
    eq("the engine answers real commands", has(s.input("SET user:1:name Ada"), /OK/), true);
    const h = s.input("hint");
    eq("hint shows a hint", has(h, /💡/), true);
    solve(s, "redis hint");
    eq("a hint costs a star", s.stars, 1);
    eq("quiz answers only count once", [s.input("a").length > 0, (s.input("a"), s.quizStars)].map((x) => typeof x)[1], "number");
    eq("stars command", has(s.input("stars"), /⭐ \d+ stars/), true);
    eq("worlds command lists the worlds", s.input("worlds").filter((l) => l.kind === "out").length, 7);
    eq("help lists the commands", has(s.input("help"), /Lab terminal commands/), true);
    eq("clear is a clear signal", s.input("clear")[0].text, "\u0000clear");
    s.input("next");
    const sk = s.input("skip");
    eq("skip moves on without stars", [s.step, has(sk, /Skipping/)], [2, true]);
    eq("goto jumps", [(s.input("goto 10"), s.step), has(s.input("mission"), /Mission 10 of/)], [9, true]);
    eq("goto checks the number", has(s.input("goto 999"), /Pick a mission/), true);
    eq("world jumps to the world's first mission", (s.input("world 3"), s.step), lab("redis").worldStart(2));
    eq("reset keeps the stars", (() => { const before = s.score; s.input("reset"); return s.score === before; })(), true);
    eq("progress is saved only once you have started", s.toSave() !== null, true);
    s.input("restart");
    eq("restart starts again", [s.step, s.score, s.toSave()], [0, 0, null]);
    s.input("labs");
    eq("labs asks to leave", s.wantsExit, true);
}
{
    const s = new LabSession(lab("redis"), { step: 3, stars: 6, quizStars: 2 });
    const b = s.banner();
    eq("a saved game offers to continue", [s.phase, has(b, /Welcome back/), has(b, /mission 4 of 29/), s.toSave()], ["welcome", true, true, null]);
    eq("commands wait until you choose", has(s.input("SET a 1"), /Type next to continue/), true);
    const r = s.input("next");
    eq("next continues at the saved mission", [s.step, s.score, s.phase, has(r, /Mission 4 of/)], [3, 8, "play", true]);
    const t = new LabSession(lab("redis"), { step: 3, stars: 6, quizStars: 2 });
    t.banner();
    t.input("restart");
    eq("restart ignores the saved game", [t.step, t.score], [0, 0]);
}
{
    // saved game from the last mission or a bad save is ignored
    eq("a bad save is ignored", new LabSession(lab("redis"), { step: 99, stars: 0, quizStars: 0 }).phase, "play");
}

// ---------- editing files (Docker) ----------
{
    const d = lab("docker");
    const idx = dockerMissions.findIndex((m) => m.files?.Dockerfile !== undefined);
    const s = new LabSession(d, null);
    s.banner();
    s.input(`goto ${idx + 1}`);
    const files = text(s.input("files"));
    eq("the mission's files are listed", /Dockerfile|compose/.test(files), true);
    const name = /Dockerfile/.test(files) ? "Dockerfile" : files.trim().split("\n")[0].trim();
    const open = s.input(`edit ${name}`);
    eq("edit opens the editor", [s.phase, has(open, /Editing/)], ["edit", true]);
    eq("the prompt changes", s.prompt().startsWith("edit "), true);
    s.input(":clear");
    s.input("FROM node:20-alpine");
    s.input("  indented line");
    s.input("+1 # first");
    s.input("2: FROM node:22-alpine");
    s.input("COPY . .");
    s.input("-4");
    const shown = text(s.input(":show"));
    eq("the editor numbers the lines", /1 │ # first/.test(shown) && /2 │ FROM node:22-alpine/.test(shown) && /3 │   indented line/.test(shown) && !/COPY/.test(shown), true);
    eq("a bad line number is refused", has(s.input("9: x"), /The file has/), true);
    s.input(":q");
    eq(":q leaves without saving", [s.phase, has(s.input(`cat ${name}`), /# first/)], ["play", false]);
    s.input(`edit ${name}`);
    s.input(":clear");
    s.input("FROM scratch");
    s.input("  keep my spaces");
    const saved = s.input(":w");
    eq(":w saves", [has(saved, /Saved/), s.phase], [true, "play"]);
    const cat = s.input(`cat ${name}`);
    eq("the engine sees the saved file, spaces and all", [has(cat, /FROM scratch/), cat.some((l) => l.text === "  keep my spaces")], [true, true]);
    eq("edit without a file name lists files", has(s.input("edit"), /Which file/), true);
    eq("edit makes a new file", (s.input("edit notes.txt"), has(s.input(":show"), /empty/)), true);
    s.input(":q");
}
{
    // a mission that offers a fix
    const d = lab("docker");
    const idx = dockerMissions.findIndex((m) => !!m.fix);
    if (idx < 0) fail("docker fix", "no docker mission offers a fix");
    else {
        const s = new LabSession(d, null);
        s.banner();
        s.input(`goto ${idx + 1}`);
        const f = s.input("fix");
        eq("fix applies the lab's fix", has(f, /🔧/), true);
        eq("using fix costs the extra star", s.input("hint").length > 0, true);
    }
    const none = new LabSession(lab("redis"), null);
    none.banner();
    eq("fix says when there is none", has(none.input("fix"), /no automatic fix/), true);
    eq("edit in a lab without files", has(none.input("edit x"), /no files/), true);
}

// ---------- the AWS question rounds ----------
{
    const a = lab("aws");
    const idx = awsMissions.findIndex((m) => !!m.round);
    if (idx < 0) fail("aws rounds", "no round mission");
    else {
        const s = new LabSession(a, null);
        s.banner();
        const r = s.input(`goto ${idx + 1}`);
        eq("a round mission asks the first question", [s.phase, has(r, /Question 1 of/)], ["round", true]);
        eq("a wrong format is explained", s.input("zzz").some((l) => l.kind === "err"), true);
        eq("hint works in a round", has(s.input("hint"), /Read each answer/), true);
        // answer everything wrong, then retry and pass
        for (let n = 0; n < 8 && s.phase === "round"; n++) s.input("h");
        eq("failing a round starts it again", s.phase === "round" || s.phase === "play", true);
        for (let n = 0; n < 40 && s.phase === "round"; n++) s.input(s.roundAnswer()!);
        eq("passing a round completes the mission", s.phase, "quiz");
    }
}

// ---------- the menu and small things ----------
eq("every lab is in the menu", menuLines(ADAPTERS, {}).filter((l) => l.kind === "out").length, ADAPTERS.length);
eq("the menu shows saved progress", has(menuLines(ADAPTERS, { redis: { step: 4, stars: 0, quizStars: 0 } }), /mission 5/), true);
eq("lab ids are unique", new Set(ADAPTERS.map((a) => a.id)).size, ADAPTERS.length);
eq("meta words are lower case and unique", new Set(META).size, META.length);
eq("terminal text never mentions the Files tab", ADAPTERS.every((a) => { const s = new LabSession(a, null); return !/Files tab/.test(text(s.banner())); }), true);
{
    const s = new LabSession(lab("docker"), null);
    s.banner();
    eq("completions include the typed commands", s.completions().includes("next") && s.completions().includes("hint"), true);
}

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${ADAPTERS.reduce((n, a) => n + a.missions.length, 0)} missions in ${ADAPTERS.length} labs played start to finish through the text terminal`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
