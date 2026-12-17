// Checks Git Lab: the engine follows Git's rules (staging, commits, branches, merges and conflicts, reset modes,
// revert, rebase, cherry-pick, stash, remote and rejected pushes, reflog), then every mission is solved and
// half-solved. Run with: npm run test:git
import { Git, tokenize } from "./engine";
import { WORLDS, missions, solveSteps } from "./missions";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const repo = (...cmds: string[]) => {
    const g = new Git();
    g.seed({ "a.txt": "one" });
    for (const c of cmds) {
        const r = g.exec(c);
        if (!r.ok) throw new Error(`${c}: ${r.lines.at(-1)?.text}`);
    }
    return g;
};
const msgs = (g: Git, ref = "HEAD") => g.ancestors(g.resolve(ref)).map((id) => g.commit(id)!.message);
const fails = (g: Git, c: string) => !g.exec(c).ok;

// ---------- the command line ----------
eq("tokenize", tokenize(`git commit -m "two words" && echo 'x' > f.txt >> g`), ["git", "commit", "-m", "two words", "&&", "echo", "x", ">", "f.txt", ">>", "g"]);

// ---------- staging and committing ----------
{
    const g = repo('echo "two" > a.txt', 'echo "new" > b.txt');
    eq("status before add", g.changed(), { staged: [], unstaged: ["a.txt"], untracked: ["b.txt"] });
    g.exec("git add a.txt");
    eq("add stages one file", g.changed(), { staged: ["a.txt"], unstaged: [], untracked: ["b.txt"] });
    g.exec('git commit -m "Two"');
    eq("commit takes only what is staged", [g.headTree(), g.changed().untracked], [{ "a.txt": "two" }, ["b.txt"]]);
    eq("commit with nothing staged fails", fails(g, 'git commit -m "x"'), true);
    eq("commit needs a message", (g.exec("git add ."), fails(g, "git commit")), true);
    g.exec('git commit -m "B"');
    eq("history", msgs(g), ["B", "Two", "Initial commit"]);
    eq("commit -a stages tracked files only", (() => { const h = repo('echo "x" > a.txt', 'echo "y" > new.txt', 'git commit -a -m "A"'); return [h.headTree()["a.txt"], "new.txt" in h.headTree()]; })(), ["x", false]);
    eq("add . also stages deletions", (() => { const h = repo("rm a.txt", "git add .", 'git commit -m "Remove"'); return "a.txt" in h.headTree(); })(), false);
    eq("ids are unique", new Set([...repo('echo 1 > a.txt', 'git commit -a -m "x"', 'echo 2 > a.txt', 'git commit -a -m "x"').commits.keys()]).size, 3);
}
// ---------- restore ----------
{
    const g = repo('echo "bad" > a.txt');
    g.exec("git restore a.txt");
    eq("restore puts the committed file back", g.work["a.txt"], "one");
    g.exec('echo "good" > a.txt');
    g.exec("git add a.txt");
    g.exec("git restore --staged a.txt");
    eq("restore --staged unstages but keeps the edit", [g.index["a.txt"], g.work["a.txt"]], ["one", "good"]);
}
// ---------- branches ----------
{
    const g = repo("git switch -c f", 'echo "f" > f.txt', "git add .", 'git commit -m "F"');
    eq("commits move only the current branch", [msgs(g, "f")[0], msgs(g, "main")[0]], ["F", "Initial commit"]);
    g.exec("git switch main");
    eq("switching changes the folder", "f.txt" in g.work, false);
    eq("switch to a missing branch fails", fails(g, "git switch nope"), true);
    eq("an existing branch cannot be created again", fails(g, "git switch -c f"), true);
    eq("deleting an unmerged branch is refused", fails(g, "git branch -d f"), true);
    g.exec("git merge f");
    eq("fast-forward", [g.branches.main === g.branches.f, g.commit(g.head())!.parents.length], [true, 1]);
    eq("delete merged branch", (g.exec("git branch -d f"), "f" in g.branches), false);
    eq("cannot delete the current branch", fails(g, "git branch -d main"), true);
    const d = repo('echo "x" > a.txt');
    eq("a local change that clashes blocks switching", (d.exec("git branch other"), d.exec('git add .'), d.exec('git commit -m "x"'), d.exec('echo "y" > a.txt'), fails(d, "git switch -c tmp HEAD~1")), true);
    const k = repo('echo "draft" > notes.txt');
    eq("untracked files come along when switching", (k.exec("git switch -c side"), k.work["notes.txt"]), "draft");
    eq("checkout a commit detaches HEAD", (() => { const h = repo('echo 2 > a.txt', 'git commit -a -m "2"'); h.exec("git checkout HEAD~1"); return [h.detached !== null, h.headBranch]; })(), [true, null]);
}
// ---------- merges ----------
{
    const g = repo("git switch -c f", 'echo "f" > f.txt', "git add .", 'git commit -m "F"', "git switch main", 'echo "b" > b.txt', "git add .", 'git commit -m "B"', "git merge f");
    eq("three-way merge", [g.commit(g.head())!.parents.length, Object.keys(g.headTree()).sort()], [2, ["a.txt", "b.txt", "f.txt"]]);
    eq("merging again is up to date", g.exec("git merge f").lines[0].text, "Already up to date.");
    const c = repo("git switch -c f", 'echo "theirs" > a.txt', 'git commit -a -m "T"', "git switch main", 'echo "ours" > a.txt', 'git commit -a -m "O"');
    const r = c.exec("git merge f");
    eq("a conflict is reported", [r.ok, /CONFLICT/.test(r.lines.map((l) => l.text).join()), !!c.merging], [true, true, true]);
    eq("the file has conflict markers", c.work["a.txt"], "<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> f");
    eq("cannot add a file with markers", fails(c, "git add a.txt"), true);
    eq("other commands wait during a merge", fails(c, "git switch f"), true);
    c.exec('echo "both" > a.txt');
    c.exec("git add a.txt");
    c.exec('git commit -m "Merge"');
    eq("fixing finishes the merge", [c.merging, c.headTree()["a.txt"], c.commit(c.head())!.parents.length], [null, "both", 2]);
    const ab = repo("git switch -c f", 'echo "t" > a.txt', 'git commit -a -m "T"', "git switch main", 'echo "o" > a.txt', 'git commit -a -m "O"', "git merge f", "git merge --abort");
    eq("abort", [ab.merging, ab.work["a.txt"], ab.clean()], [null, "o", true]);
    eq("a merge with uncommitted changes is refused", fails(repo("git branch f", 'echo "z" > a.txt'), "git merge f"), true);
    const del = repo('echo "x" > b.txt', "git add .", 'git commit -m "B"', "git switch -c f", "rm b.txt", "git add .", 'git commit -m "rm"', "git switch main", 'echo "c" > c.txt', "git add .", 'git commit -m "C"', "git merge f");
    eq("a file deleted on one side is deleted by the merge", "b.txt" in del.headTree(), false);
}
// ---------- undo ----------
{
    const g = repo('echo 2 > a.txt', 'git commit -a -m "Two"', 'echo 3 > a.txt', 'git commit -a -m "Three"');
    const soft = repo('echo 2 > a.txt', 'git commit -a -m "Two"', "git reset --soft HEAD~1");
    eq("reset --soft keeps the change staged", [msgs(soft)[0], soft.index["a.txt"], soft.work["a.txt"]], ["Initial commit", "2", "2"]);
    const mixed = repo('echo 2 > a.txt', 'git commit -a -m "Two"', "git reset HEAD~1");
    eq("reset (mixed) keeps the change unstaged", [mixed.index["a.txt"], mixed.work["a.txt"]], ["one", "2"]);
    g.exec("git reset --hard HEAD~2");
    eq("reset --hard throws everything away", [msgs(g), g.work["a.txt"]], [["Initial commit"], "one"]);
    g.exec("git reset --hard HEAD@{1}");
    eq("the reflog brings it back", msgs(g)[0], "Three");
    const rv = repo('echo 2 > a.txt', 'echo b > b.txt', "git add .", 'git commit -m "Two"', 'echo c > c.txt', "git add .", 'git commit -m "C"', "git revert HEAD~1");
    eq("revert undoes an older commit and keeps later ones", [rv.headTree(), msgs(rv)[0]], [{ "a.txt": "one", "c.txt": "c" }, 'Revert "Two"']);
    const am = repo('echo 2 > a.txt', 'git commit -a -m "Tow"', 'git commit --amend -m "Two"');
    eq("amend replaces the last commit", [msgs(am), am.ancestors(am.head()).length], [["Two", "Initial commit"], 2]);
    eq("reset with a file name unstages it", (() => { const h = repo('echo 2 > a.txt', "git add a.txt", "git reset a.txt"); return [h.index["a.txt"], h.work["a.txt"]]; })(), ["one", "2"]);
}
// ---------- rebase, cherry-pick, stash, tag ----------
{
    const g = repo("git switch -c f", 'echo "f" > f.txt', "git add .", 'git commit -m "F"', "git switch main", 'echo "m" > m.txt', "git add .", 'git commit -m "M"', "git switch f", "git rebase main");
    eq("rebase replays on top", [msgs(g), g.ancestors(g.head()).every((id) => g.commit(id)!.parents.length <= 1)], [["F", "M", "Initial commit"], true]);
    const rc = repo("git switch -c f", 'echo "f" > a.txt', 'git commit -a -m "F"', "git switch main", 'echo "m" > a.txt', 'git commit -a -m "M"', "git switch f");
    const before = rc.head();
    eq("a conflicting rebase changes nothing", [fails(rc, "git rebase main"), rc.head() === before], [true, true]);
    const cp = repo("git switch -c x", 'echo "1" > one.txt', "git add .", 'git commit -m "One"', 'echo "2" > two.txt', "git add .", 'git commit -m "Two"', "git switch main");
    cp.exec(`git cherry-pick ${cp.ancestors(cp.branches.x).find((id) => cp.commit(id)!.message === "Two")}`);
    eq("cherry-pick copies one commit", [msgs(cp)[0], Object.keys(cp.headTree()).sort()], ["Two", ["a.txt", "two.txt"]]);
    const st = repo('echo "wip" > a.txt', "git stash");
    eq("stash cleans the folder", [st.work["a.txt"], st.stash.length], ["one", 1]);
    st.exec("git stash pop");
    eq("stash pop brings it back", [st.work["a.txt"], st.stash.length], ["wip", 0]);
    eq("stash with nothing to save fails", fails(repo(), "git stash"), true);
    const tg = repo("git tag v1", 'echo 2 > a.txt', 'git commit -a -m "2"');
    eq("a tag does not move", [tg.tags.v1 === tg.resolve("HEAD~1"), msgs(tg, "v1")[0]], [true, "Initial commit"]);
    eq("names: HEAD~1, HEAD^, short ids", (() => { const h = repo('echo 2 > a.txt', 'git commit -a -m "2"'); const first = h.resolve("HEAD~1"); return [h.resolve("HEAD^") === first, h.resolve(first.slice(0, 5)) === first]; })(), [true, true]);
    eq("an unknown name fails", fails(repo(), "git reset --hard nope"), true);
}
// ---------- remote ----------
{
    const g = repo();
    g.publish();
    g.teammatePushes("main", "Sam", { "s.txt": "s" });
    eq("fetch does not change the branch", (g.exec("git fetch"), [msgs(g)[0], g.commit(g.tracking.main)!.message]), ["Initial commit", "Sam"]);
    eq("status says behind", g.exec("git status").lines.map((l) => l.text).join("\n").includes("behind 'origin/main' by 1 commit"), true);
    g.exec("git pull");
    eq("pull fast-forwards", msgs(g)[0], "Sam");
    g.exec('echo 2 > a.txt');
    g.exec('git commit -a -m "Mine"');
    g.teammatePushes("main", "Sam 2", { "t.txt": "t" });
    eq("a push behind origin is rejected", fails(g, "git push origin main"), true);
    g.exec("git pull");
    eq("pull makes a merge commit", g.commit(g.head())!.parents.length, 2);
    eq("then the push works", [g.exec("git push origin main").ok, g.remote.branches.main === g.branches.main], [true, true]);
    eq("force push is allowed when asked", (() => { const h = repo(); h.publish(); h.teammatePushes("main", "x", { "x": "1" }); h.exec('echo 3 > a.txt'); h.exec('git commit -a -m "y"'); return h.exec("git push --force origin main").ok; })(), true);
}
eq("unknown commands fail", [fails(repo(), "git frobnicate"), fails(repo(), "make coffee")], [true, true]);

// ---------- the missions ----------
eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
for (const w of WORLDS.keys()) if (missions.filter((m) => m.world === w).length < 3) fail("worlds", `world ${w} has fewer than 3 missions`);
const answers = new Set<number>();
for (const [i, m] of missions.entries()) {
    const where = `mission ${i + 1} ${m.id}`;
    const fresh = () => {
        const g = new Git();
        m.setup(g);
        g.history = [];
        return g;
    };
    if (m.check(fresh())) fail(where, "already solved before the player does anything");
    const g = fresh();
    const steps = solveSteps(m, g);
    for (const c of steps) {
        const r = g.exec(c);
        if (!r.ok && !m.allowFail) fail(where, `solve command failed: ${c}: ${r.lines.at(-1)?.text}`);
    }
    if (!m.check(g)) fail(where, "the solve commands do not satisfy the check");
    for (let n = 0; n < steps.length; n++) {
        const part = fresh();
        for (const c of solveSteps(m, part).slice(0, n)) part.exec(c);
        if (m.check(part)) fail(where, `passes after only ${n} of ${steps.length} commands`);
    }
    if (!m.hint || !m.story || !m.goal || !m.learned || !m.quick.length) fail(where, "missing text");
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3) fail(where, "bad quiz");
    answers.add(m.quiz.answer);
}
eq("quiz answers are spread", answers.size, 3);
// plausible wrong attempts
const tryIt = (id: string, cmds: string[]) => {
    const m = missions.find((x) => x.id === id)!;
    const g = new Git();
    m.setup(g);
    g.history = [];
    for (const c of cmds) g.exec(c);
    return m.check(g);
};
eq("first-commit: not committed", tryIt("first-commit", ['echo "x" > notes.txt', "git add notes.txt"]), false);
eq("commit-on-branch: committed on main", tryIt("commit-on-branch", ["git switch main", 'echo "x" > forecast.js', "git add .", 'git commit -m "x"']), false);
eq("fast-forward: merged the wrong way", tryIt("fast-forward", ["git merge main"]), false);
eq("merge-commit: merged main into feature", tryIt("merge-commit", ["git switch feature", "git merge main"]), false);
eq("conflict: committed with markers is impossible", tryIt("conflict", ["git merge feature", "git add app.js", 'git commit -m "x"']), false);
eq("conflict: wrong text", tryIt("conflict", ["git merge feature", 'echo "console.log(\'hello you\')" > app.js', "git add .", 'git commit -m "x"']), false);
eq("reset-soft: --hard loses the changes", tryIt("reset-soft", ["git reset --hard HEAD~1"]), false);
eq("reset-soft: mixed leaves them unstaged", tryIt("reset-soft", ["git reset HEAD~1"]), false);
eq("revert: reset instead of revert", tryIt("revert", ["git reset --hard HEAD~1"]), false);
eq("unstage: committed the secret", tryIt("unstage", ['git commit -m "x"']), false);
eq("reflog: no reflog used", tryIt("reflog", ['echo "x" > forecast.js', "git add .", 'git commit -m "Add forecast"']), false);
eq("rejected-push: force push", tryIt("rejected-push", ["git push --force origin main"]), false);
eq("pull-rebase: plain pull makes a merge commit", tryIt("pull-rebase", ["git pull", "git push origin main"]), false);
eq("stash: fix committed together with the half-done work", tryIt("stash", ['echo "# Weather app (fixed)" > README.md', 'git commit -a -m "x"']), false);
eq("cherry-pick: merged the whole experiment", tryIt("cherry-pick", ["git merge experiment"]), false);
eq("rebase: merged instead of rebasing", tryIt("rebase", ["git switch main", "git merge feature"]), false);

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${missions.length} missions in ${WORLDS.length} worlds; the engine follows Git's rules for staging, branches, merges, conflicts, reset, revert, rebase, stash and remotes`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
