// Missions for Git Lab. Each one sets up a small repository, asks for a goal, and checks the repository afterwards.
// `solve` is a list of commands that reaches the goal (used by the tests).

import type { CmdMission } from "../components/CommandCourse";
import { rotateQuiz } from "../python-course/kit";
import { Git } from "./engine";

export const WORLDS = [
    { icon: "📸", title: "Saving work", summary: "status, add, commit, log, diff and restore: the everyday loop." },
    { icon: "🌿", title: "Branches", summary: "Make branches, switch between them, fast-forward merge and clean up." },
    { icon: "🔀", title: "Merging", summary: "Merge commits, conflicts and how to fix them, and how to back out." },
    { icon: "⏪", title: "Undoing", summary: "Amend, unstage, reset (soft, mixed, hard), revert, and the reflog safety net." },
    { icon: "☁️", title: "Working with a team", summary: "push, fetch, pull, a rejected push, and pull --rebase." },
    { icon: "🧰", title: "Power tools", summary: "stash, cherry-pick, rebase for a clean history, and tags for releases." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🌿", title: "Brancher" },
    { from: 11, icon: "🔀", title: "Merger" },
    { from: 16, icon: "⏪", title: "Time Traveller" },
    { from: 20, icon: "☁️", title: "Team Player" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Git Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Mission = Omit<CmdMission<Git>, "solve"> & { setup: (g: Git) => void; allowFail?: boolean; /** a step can be a function, for ids only known once the mission is set up */ solve: (string | ((g: Git) => string))[] };

const START = { "README.md": "# Weather app", "app.js": "console.log('hello')" };
const base = (g: Git) => g.seed(START);
/** main has two commits, origin knows them */
const team = (g: Git) => {
    base(g);
    g.prepare('echo "console.log(\'v2\')" > app.js', "git add app.js", 'git commit -m "Say v2"');
    g.publish();
};
const msgs = (g: Git, ref = "HEAD") => g.ancestors(g.resolve(ref)).map((id) => g.commit(id)!.message);

const basics: Mission[] = [
    // ---------- 0: Saving work ----------
    {
        id: "status",
        world: 0,
        icon: "🔍",
        title: "Where am I?",
        story: "Git is a time machine for a folder. git status is the command you will type most: it tells you which branch you are on and what has changed since the last save (commit).",
        goal: "Run git status.",
        hint: "git status",
        learned: "git status shows the branch and three groups of files: staged (ready to commit), changed but not staged, and untracked (Git does not know them yet).",
        quiz: { question: "What does git status change?", options: ["Nothing, it only shows", "It saves your work", "It deletes untracked files"], answer: 0 },
        setup: base,
        check: (g) => g.ran("status"),
        solve: ["git status"],
        quick: ["git status", "ls", "cat README.md"],
    },
    {
        id: "first-commit",
        world: 0,
        icon: "📸",
        title: "Your first commit",
        story: "Saving in Git has two steps. git add puts a change on the stage (the index), like putting items in a box. git commit seals the box with a message. That two-step lets you choose exactly what goes into each save.",
        goal: "Create notes.txt with any text, add it, and commit it with a message.",
        hint: 'echo "buy milk" > notes.txt',
        learned: "echo, git add, git commit -m. A good message says WHY: \"Add notes for the release\" is better than \"stuff\".",
        quiz: { question: "What does git add do?", options: ["Puts the change on the stage, ready to commit", "Saves the commit", "Uploads to GitHub"], answer: 0 },
        setup: base,
        check: (g) => "notes.txt" in g.headTree() && g.clean(),
        solve: ['echo "buy milk" > notes.txt', "git add notes.txt", 'git commit -m "Add notes"'],
        quick: ['echo "buy milk" > notes.txt', "git add notes.txt", 'git commit -m "Add notes"', "git status"],
    },
    {
        id: "log",
        world: 0,
        icon: "📜",
        title: "Look at history",
        story: "Every commit has an id (a hash), a message, an author and a parent: the commit before it. git log --oneline shows the history, newest first.",
        goal: "Make a second commit that changes app.js, then look at the history with git log --oneline.",
        hint: 'echo "console.log(\'hi\')" > app.js',
        learned: "git log shows commits, newest first. --oneline is the short form. The id lets you name any commit: git show, git diff, git reset all take one.",
        quiz: { question: "What is a commit's parent?", options: ["The commit made just before it", "The person who wrote it", "The branch it is on"], answer: 0 },
        setup: base,
        check: (g) => g.ancestors(g.head()).length === 2 && g.history.some((h) => h.ok && h.args[0] === "log"),
        solve: ['echo "console.log(\'hi\')" > app.js', "git add app.js", 'git commit -m "Say hi"', "git log --oneline"],
        quick: ["git log --oneline", "git log", "git status"],
    },
    {
        id: "diff",
        world: 0,
        icon: "🔬",
        title: "What did I change?",
        story: "Before committing, check what you changed. git diff shows changes that are not staged yet; git diff --staged shows what is in the box, ready to commit.",
        goal: "Change README.md, look at git diff, stage it, look at git diff --staged, then commit.",
        hint: 'echo "# Weather app (beta)" > README.md',
        learned: "Read your diff before every commit: it catches debug lines and accidents. git diff = not staged yet; git diff --staged = going into the next commit.",
        quiz: { question: "Which shows what goes into the next commit?", options: ["git diff --staged", "git diff", "git log"], answer: 0 },
        setup: base,
        check: (g) => g.headTree()["README.md"] !== START["README.md"] && g.history.some((h) => h.ok && h.args[0] === "diff" && !h.args.includes("--staged")) && g.history.some((h) => h.ok && h.args[0] === "diff" && h.args.includes("--staged")) && g.clean(),
        solve: ['echo "# Weather app (beta)" > README.md', "git diff", "git add README.md", "git diff --staged", 'git commit -m "Mark as beta"'],
        quick: ["git diff", "git diff --staged", "git add README.md", "git status"],
    },
    {
        id: "restore",
        world: 0,
        icon: "🧽",
        title: "Throw away a change",
        story: "You edited app.js and broke it. You have not committed. git restore puts the file back as it was in the last commit. Careful: the change is gone for good.",
        goal: "app.js has a bad change. Restore it to the last committed version.",
        hint: "git restore app.js",
        learned: "git restore <file> discards changes you have not staged. git restore --staged <file> takes a file off the stage but keeps your edit.",
        quiz: { question: "Can you get back a change thrown away by git restore?", options: ["No, it was never saved", "Yes, from the reflog", "Yes, from the stash"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare('echo "console.log(oops" > app.js');
        },
        check: (g) => g.work["app.js"] === START["app.js"] && g.clean(),
        solve: ["git restore app.js"],
        quick: ["git status", "git diff", "git restore app.js", "cat app.js"],
    },

    // ---------- 1: Branches ----------
    {
        id: "branch",
        world: 1,
        icon: "🌿",
        title: "Make a branch",
        story: "A branch is just a name that points at a commit. Making one is instant and costs nothing. You work on a branch so main stays safe.",
        goal: "Create a branch called feature and switch to it (one command: git switch -c feature).",
        hint: "git switch -c feature",
        learned: "git switch -c name creates a branch and moves you onto it. git branch lists branches; the * shows where you are.",
        quiz: { question: "What is a branch?", options: ["A name that points at a commit", "A copy of all the files", "A separate folder"], answer: 0 },
        setup: base,
        check: (g) => g.headBranch === "feature" && !!g.branches.feature,
        solve: ["git switch -c feature"],
        quick: ["git switch -c feature", "git branch", "git status"],
    },
    {
        id: "commit-on-branch",
        world: 1,
        icon: "🧪",
        title: "Work on the branch",
        story: "Commits you make on feature move only the feature branch forward. main stays where it was, so the safe version is untouched.",
        goal: "On feature, add a file forecast.js and commit it. main must not change.",
        hint: 'echo "export const rain = true" > forecast.js',
        learned: "Each commit moves the branch you are on. Other branches do not notice. git log --oneline --all shows all of them.",
        quiz: { question: "You commit on feature. What happens to main?", options: ["Nothing", "It moves too", "It is deleted"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare("git switch -c feature");
        },
        check: (g) => g.headBranch === "feature" && "forecast.js" in g.commit(g.branches.feature)!.tree && !("forecast.js" in g.commit(g.branches.main)!.tree),
        solve: ['echo "export const rain = true" > forecast.js', "git add forecast.js", 'git commit -m "Add forecast"'],
        quick: ["git status", "git log --oneline --all"],
    },
    {
        id: "switch",
        world: 1,
        icon: "🔁",
        title: "Switch back and forth",
        story: "git switch moves HEAD (the 'you are here' marker) to another branch, and your folder changes to match that branch's files.",
        goal: "You are on feature, which has forecast.js. Switch to main and check that forecast.js is gone from the folder (ls). Then switch back to feature.",
        hint: "git switch main",
        learned: "HEAD points at the branch you are on, and your folder shows that branch's latest commit. Switching is safe when your work is committed.",
        quiz: { question: "What does HEAD mean?", options: ["Where you are now", "The newest commit on main", "The remote"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare("git switch -c feature", 'echo "x" > forecast.js', "git add .", 'git commit -m "Add forecast"');
        },
        check: (g) => g.headBranch === "feature" && g.history.some((h, i) => h.ok && h.cmd === "ls" && g.history.slice(0, i).reverse().find((x) => x.cmd === "git" && ["switch", "checkout"].includes(x.args[0]) && x.ok)?.args.includes("main")),
        solve: ["git switch main", "ls", "git switch feature"],
        quick: ["git switch main", "ls", "git switch feature", "git branch"],
    },
    {
        id: "fast-forward",
        world: 1,
        icon: "⏩",
        title: "A fast-forward merge",
        story: "feature has one new commit and main has not moved. Merging feature into main just slides main forward to feature's commit: a fast-forward. No new commit is needed.",
        goal: "Switch to main and merge feature into it.",
        hint: "git switch main",
        learned: "You merge INTO the branch you are on. When the other branch is simply ahead, Git fast-forwards: it only moves the name.",
        quiz: { question: "When is a merge a fast-forward?", options: ["When your branch has no new commits of its own", "Always", "When there are conflicts"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare("git switch -c feature", 'echo "x" > forecast.js', "git add .", 'git commit -m "Add forecast"');
        },
        check: (g) => g.headBranch === "main" && g.branches.main === g.branches.feature && g.commit(g.branches.main)!.parents.length === 1,
        solve: ["git switch main", "git merge feature"],
        quick: ["git switch main", "git merge feature", "git log --oneline --all"],
    },
    {
        id: "delete-branch",
        world: 1,
        icon: "🧹",
        title: "Clean up",
        story: "feature was merged into main, so the name is no longer needed. Deleting a merged branch removes only the name: the commits stay in main's history.",
        goal: "Delete the branch feature.",
        hint: "git branch -d feature",
        learned: "git branch -d refuses to delete work that is not merged (safe). -D forces it.",
        quiz: { question: "What does deleting a merged branch remove?", options: ["Only the name", "Its commits", "The files"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare("git switch -c feature", 'echo "x" > forecast.js', "git add .", 'git commit -m "Add forecast"', "git switch main", "git merge feature");
        },
        check: (g) => !g.branches.feature && msgs(g, "main").includes("Add forecast"),
        solve: ["git branch -d feature"],
        quick: ["git branch", "git branch -d feature", "git log --oneline"],
    },

    // ---------- 2: Merging ----------
    {
        id: "merge-commit",
        world: 2,
        icon: "🔀",
        title: "A merge commit",
        story: "This time both branches moved: main got a fix to README.md and feature added forecast.js. A fast-forward is impossible, so Git makes a merge commit with two parents.",
        goal: "On main, merge feature.",
        hint: "git merge feature",
        learned: "A three-way merge compares both branches with their common ancestor and combines the changes. The merge commit has two parents.",
        quiz: { question: "How many parents does a merge commit have?", options: ["Two", "One", "None"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare("git switch -c feature", 'echo "x" > forecast.js', "git add .", 'git commit -m "Add forecast"', "git switch main", 'echo "# Weather app, by the team" > README.md', "git add .", 'git commit -m "Credit the team"');
        },
        check: (g) => g.headBranch === "main" && g.commit(g.head())!.parents.length === 2 && "forecast.js" in g.headTree() && g.headTree()["README.md"].includes("team"),
        solve: ["git merge feature"],
        quick: ["git log --oneline --all", "git merge feature"],
    },
    {
        id: "conflict",
        world: 2,
        icon: "💥",
        title: "A merge conflict",
        story: "Both branches changed the same line of app.js. Git cannot guess which one you want, so it stops and writes both versions into the file between <<<<<<<, ======= and >>>>>>> markers. You decide, then add and commit.",
        goal: "Merge feature into main, fix app.js so it says console.log('hello world'), then add and commit.",
        hint: "git merge feature   (then: cat app.js)",
        learned: "A conflict is normal: Git is asking you. Edit the file to what it should be (remove the markers), git add it, then git commit to finish the merge.",
        quiz: { question: "What do you do after fixing a conflicted file?", options: ["git add it, then git commit", "git push", "git merge again"], answer: 0 },
        allowFail: false,
        setup: (g) => {
            base(g);
            g.prepare("git switch -c feature", 'echo "console.log(\'hello there\')" > app.js', "git commit -a -m \"Greet nicely\"", "git switch main", 'echo "console.log(\'hello you\')" > app.js', "git commit -a -m \"Greet you\"");
        },
        check: (g) => !g.merging && g.headBranch === "main" && g.commit(g.head())!.parents.length === 2 && g.headTree()["app.js"] === "console.log('hello world')",
        solve: ["git merge feature", "cat app.js", 'echo "console.log(\'hello world\')" > app.js', "git add app.js", 'git commit -m "Merge feature"'],
        quick: ["git merge feature", "cat app.js", "git status", "git merge --abort"],
    },
    {
        id: "merge-abort",
        world: 2,
        icon: "🛑",
        title: "Back out of a merge",
        story: "You started a merge, got conflicts, and you are not ready to deal with them. git merge --abort puts everything back as it was before the merge.",
        goal: "A merge with conflicts is in progress. Abort it, so main is clean again.",
        hint: "git merge --abort",
        learned: "--abort is the emergency exit for a merge (and git rebase --abort for a rebase). Nothing is lost.",
        quiz: { question: "After git merge --abort, your branch is...", options: ["As it was before the merge", "Merged", "Deleted"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare("git switch -c feature", 'echo "a" > app.js', "git commit -a -m \"A\"", "git switch main", 'echo "b" > app.js', "git commit -a -m \"B\"");
            g.exec("git merge feature");
            g.history = [];
        },
        check: (g) => !g.merging && g.clean() && g.headTree()["app.js"] === "b",
        solve: ["git merge --abort"],
        quick: ["git status", "cat app.js", "git merge --abort"],
    },

    // ---------- 3: Undoing ----------
    {
        id: "amend",
        world: 3,
        icon: "✏️",
        title: "Fix the last commit",
        story: "You just committed with a typo in the message: \"Add forcast\". git commit --amend replaces the last commit with a corrected one. Only do this before you push it.",
        goal: "Change the last commit's message to \"Add forecast\" (without making a new commit on top).",
        hint: 'git commit --amend -m "Add forecast"',
        learned: "--amend rewrites the last commit (new id). It is fine for commits nobody else has, but never amend something you already pushed.",
        quiz: { question: "Why not amend a pushed commit?", options: ["Others already have the old one: history would split", "It is not allowed", "It deletes the files"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare('echo "x" > forecast.js', "git add .", 'git commit -m "Add forcast"');
        },
        check: (g) => msgs(g)[0] === "Add forecast" && g.ancestors(g.head()).length === 2,
        solve: ['git commit --amend -m "Add forecast"'],
        quick: ["git log --oneline", 'git commit --amend -m "Add forecast"'],
    },
    {
        id: "unstage",
        world: 3,
        icon: "📤",
        title: "Take something off the stage",
        story: "You ran git add . and staged secrets.txt by mistake. git restore --staged takes it out of the box. The file stays in your folder.",
        goal: "Unstage secrets.txt, then commit only app.js.",
        hint: "git restore --staged secrets.txt",
        learned: "git restore --staged <file> unstages. Better still: add a .gitignore so secrets are never staged.",
        quiz: { question: "After git restore --staged secrets.txt, the file is...", options: ["Still in the folder, not staged", "Deleted", "Committed"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare('echo "console.log(\'v2\')" > app.js', 'echo "password=1234" > secrets.txt', "git add .");
        },
        check: (g) => !("secrets.txt" in g.headTree()) && g.headTree()["app.js"] === "console.log('v2')" && "secrets.txt" in g.work,
        solve: ["git restore --staged secrets.txt", 'git commit -m "Say v2"'],
        quick: ["git status", "git restore --staged secrets.txt", 'git commit -m "Say v2"'],
    },
    {
        id: "reset-soft",
        world: 3,
        icon: "🪶",
        title: "Undo a commit, keep the work",
        story: "Your last commit was too early. git reset --soft HEAD~1 moves the branch back one commit, but keeps the changes staged, so you can commit again properly.",
        goal: "Undo the last commit with reset --soft, keeping its changes staged.",
        hint: "git reset --soft HEAD~1",
        learned: "reset moves the branch. --soft: changes stay staged. --mixed (the default): changes stay in the folder, not staged. --hard: changes are thrown away.",
        quiz: { question: "With git reset --soft, where do the changes go?", options: ["They stay staged", "They are deleted", "Into the stash"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare('echo "x" > forecast.js', "git add .", 'git commit -m "WIP"');
        },
        check: (g) => g.ancestors(g.head()).length === 1 && g.index["forecast.js"] === "x" && g.changed().staged.includes("forecast.js"),
        solve: ["git reset --soft HEAD~1"],
        quick: ["git log --oneline", "git reset --soft HEAD~1", "git status"],
    },
    {
        id: "reset-hard",
        world: 3,
        icon: "🪓",
        title: "Throw away commits",
        story: "The last two commits were an experiment that failed. git reset --hard moves the branch back AND makes the folder match. Dangerous: uncommitted work is lost.",
        goal: "Move main back to the commit \"Initial commit\", throwing away the two experiment commits.",
        hint: "git reset --hard HEAD~2",
        learned: "reset --hard is the big eraser. Use it only on commits nobody else has. If you regret it, the reflog still knows where you were.",
        quiz: { question: "Which reset can lose uncommitted work?", options: ["--hard", "--soft", "--mixed"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare('echo "1" > try.js', "git add .", 'git commit -m "Experiment 1"', 'echo "2" > try.js', "git commit -a -m \"Experiment 2\"");
        },
        check: (g) => msgs(g)[0] === "Initial commit" && !("try.js" in g.work),
        solve: ["git reset --hard HEAD~2"],
        quick: ["git log --oneline", "git reset --hard HEAD~2", "ls"],
    },
    {
        id: "revert",
        world: 3,
        icon: "↩️",
        title: "Undo a pushed commit",
        story: "A bad commit, \"Break the app\", is already on origin: your teammates have it. Do not rewrite shared history. git revert makes a NEW commit that undoes it.",
        goal: "Revert the commit \"Break the app\" (it is HEAD).",
        hint: "git revert HEAD",
        learned: "revert = a new commit doing the opposite. History is kept, so it is safe for shared branches. reset rewrites history, so keep it for local work.",
        quiz: { question: "Which is safe for a commit that others already have?", options: ["git revert", "git reset --hard", "git commit --amend"], answer: 0 },
        setup: (g) => {
            team(g);
            g.prepare('echo "console.log(\'broken" > app.js', "git commit -a -m \"Break the app\"", "git push origin main");
        },
        check: (g) => msgs(g)[0] === 'Revert "Break the app"' && g.headTree()["app.js"] === "console.log('v2')" && msgs(g).includes("Break the app"),
        solve: ["git revert HEAD"],
        quick: ["git log --oneline", "git revert HEAD", "cat app.js"],
    },
    {
        id: "reflog",
        world: 3,
        icon: "🛟",
        title: "The safety net",
        story: "Oh no: someone ran git reset --hard and the commit \"Add forecast\" vanished from git log. But Git remembers every place HEAD has been: the reflog. Find the lost commit and bring it back.",
        goal: "Use git reflog to find the lost commit, and make main point at it again.",
        hint: "git reflog, then git reset --hard HEAD@{1}",
        learned: "The reflog records every move of HEAD for weeks. 'Lost' commits are almost never lost: git reflog, then reset or branch to the old id.",
        quiz: { question: "Where can you find commits that git log no longer shows?", options: ["git reflog", "git stash", "git status"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare('echo "x" > forecast.js', "git add .", 'git commit -m "Add forecast"', "git reset --hard HEAD~1");
        },
        check: (g) => msgs(g)[0] === "Add forecast" && g.ran("reflog"),
        solve: ["git reflog", "git reset --hard HEAD@{1}"],
        quick: ["git log --oneline", "git reflog"],
    },

    // ---------- 4: Team ----------
    {
        id: "push",
        world: 4,
        icon: "📤",
        title: "Share your work",
        story: "origin is the shared copy on a server (like GitHub). git push sends your new commits there so your team can get them.",
        goal: "Commit a change to app.js and push main to origin.",
        hint: "git commit -a -m \"...\" then git push origin main",
        learned: "git push origin main uploads your commits. git status tells you when you are ahead of origin (you have commits to push).",
        quiz: { question: "What does 'ahead of origin/main by 1 commit' mean?", options: ["You have 1 commit to push", "Origin has 1 new commit for you", "You must merge"], answer: 0 },
        setup: team,
        check: (g) => g.remote.branches.main === g.branches.main && g.ancestors(g.head()).length === 3,
        solve: ['echo "console.log(\'v3\')" > app.js', 'git commit -a -m "Say v3"', "git push origin main"],
        quick: ["git status", "git push origin main"],
    },
    {
        id: "fetch-pull",
        world: 4,
        icon: "📥",
        title: "Get your teammate's work",
        story: "Sam pushed a commit to origin. git fetch downloads it and shows it as origin/main, without touching your branch. git pull = fetch + merge.",
        goal: "Fetch, look at the difference with git log --oneline --all, then pull so your main has Sam's commit.",
        hint: "git fetch",
        learned: "fetch is always safe: it only updates origin/... names. pull also merges into your branch. Many people fetch first, look, then merge.",
        quiz: { question: "What does git fetch change in your branch?", options: ["Nothing: it only updates origin/main", "It merges the new commits", "It deletes your commits"], answer: 0 },
        setup: (g) => {
            team(g);
            g.teammatePushes("main", "Add icons (Sam)", { "icons.txt": "sun cloud rain" });
        },
        check: (g) => msgs(g)[0] === "Add icons (Sam)" && g.ran("fetch") && g.history.some((h) => h.ok && h.args[0] === "log" && h.args.includes("--all")),
        solve: ["git fetch", "git log --oneline --all", "git pull"],
        quick: ["git fetch", "git status", "git log --oneline --all", "git pull"],
    },
    {
        id: "rejected-push",
        world: 4,
        icon: "⛔",
        title: "A rejected push",
        story: "You made a commit, but Sam pushed first. Your push is rejected: origin has work you do not have, and Git will not throw it away. Pull (which merges Sam's commit into yours), then push again.",
        goal: "Push your commit to origin. When it is rejected, pull, then push again.",
        hint: "git push origin main",
        learned: "A rejected push protects your teammates. Never force-push a shared branch to 'fix' it: pull, then push.",
        quiz: { question: "Your push is rejected. What do you do?", options: ["Pull, then push again", "git push --force", "Delete origin"], answer: 0 },
        allowFail: true,
        setup: (g) => {
            team(g);
            g.teammatePushes("main", "Add icons (Sam)", { "icons.txt": "sun cloud rain" });
            g.prepare('echo "# Weather app v3" > README.md', 'git commit -a -m "Bump readme"');
        },
        check: (g) => g.history.some((h) => h.cmd === "git" && h.args[0] === "push" && !h.ok) && g.remote.branches.main === g.branches.main && msgs(g).includes("Add icons (Sam)") && msgs(g).includes("Bump readme"),
        solve: ["git push origin main", "git pull", "git push origin main"],
        quick: ["git push origin main", "git pull", "git log --oneline --all"],
    },
    {
        id: "pull-rebase",
        world: 4,
        icon: "📏",
        title: "Pull without a merge commit",
        story: "git pull --rebase fetches, then replays your local commits on top of origin's, so history stays a straight line instead of getting a merge commit.",
        goal: "Pull with --rebase so your commit sits on top of Sam's, with no merge commit, then push.",
        hint: "git pull --rebase",
        learned: "pull --rebase keeps history linear. Your commits get new ids (they are replayed), which is fine because you had not pushed them yet.",
        quiz: { question: "What does pull --rebase do with your local commits?", options: ["Replays them on top of origin's", "Deletes them", "Makes a merge commit"], answer: 0 },
        setup: (g) => {
            team(g);
            g.teammatePushes("main", "Add icons (Sam)", { "icons.txt": "sun cloud rain" });
            g.prepare('echo "# Weather app v3" > README.md', 'git commit -a -m "Bump readme"');
        },
        check: (g) => msgs(g).slice(0, 2).join("|") === "Bump readme|Add icons (Sam)" && g.ancestors(g.head()).every((id) => g.commit(id)!.parents.length <= 1) && g.remote.branches.main === g.branches.main,
        solve: ["git pull --rebase", "git push origin main"],
        quick: ["git pull --rebase", "git log --oneline", "git push origin main"],
    },

    // ---------- 5: Power tools ----------
    {
        id: "stash",
        world: 5,
        icon: "🗄",
        title: "Stash it for later",
        story: "You are halfway through a change on main when an urgent bug comes in. git stash puts your unfinished changes aside so the folder is clean. git stash pop brings them back.",
        goal: "Stash your changes, fix the bug in README.md and commit it, then pop the stash.",
        hint: "git stash",
        learned: "stash = a quick drawer for unfinished work. git stash list shows the drawer, pop takes the top item out again.",
        quiz: { question: "What does git stash do to your changes?", options: ["Saves them aside and cleans the folder", "Commits them", "Deletes them"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare('echo "console.log(\'half done\')" > app.js');
        },
        check: (g) => g.ran("stash") && g.headTree()["README.md"] !== START["README.md"] && g.work["app.js"] === "console.log('half done')" && g.stash.length === 0,
        solve: ["git stash", 'echo "# Weather app (fixed)" > README.md', "git commit -a -m \"Fix readme\"", "git stash pop"],
        quick: ["git stash", "git stash list", "git status", "git stash pop"],
    },
    {
        id: "cherry-pick",
        world: 5,
        icon: "🍒",
        title: "Take just one commit",
        story: "The branch experiment has three commits, but only one, \"Fix rounding\", is ready. git cherry-pick copies that single commit onto your branch.",
        goal: "On main, cherry-pick the commit \"Fix rounding\" from experiment (find its id with git log --oneline experiment).",
        hint: "git log --oneline experiment",
        learned: "cherry-pick copies a commit's change onto where you are, as a new commit. Handy for hotfixes; for whole branches, merge or rebase instead.",
        quiz: { question: "What does cherry-pick create?", options: ["A new commit with the same change", "A branch", "A merge commit"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare("git switch -c experiment", 'echo "wild" > try.js', "git add .", 'git commit -m "Try something wild"', 'echo "round(2)" > math.js', "git add .", 'git commit -m "Fix rounding"', 'echo "wilder" > try.js', 'git commit -a -m "Even wilder"', "git switch main");
        },
        check: (g) => g.headBranch === "main" && msgs(g)[0] === "Fix rounding" && g.headTree()["math.js"] === "round(2)" && !("try.js" in g.headTree()),
        solve: ["git log --oneline experiment", (g: Git) => `git cherry-pick ${g.ancestors(g.branches.experiment).find((id) => g.commit(id)!.message === "Fix rounding")}`],
        quick: ["git log --oneline experiment", "git log --oneline"],
    },
    {
        id: "rebase",
        world: 5,
        icon: "📐",
        title: "Rebase a branch",
        story: "feature was started from an old main. Rebasing it onto main replays its commits on top of the newest main, as if you had started today. The history becomes a straight line.",
        goal: "On feature, rebase onto main. Then main can fast-forward: switch to main and merge feature.",
        hint: "git rebase main",
        learned: "Rebase rewrites your branch's commits on a new base. Golden rule: only rebase commits that you have not shared.",
        quiz: { question: "The golden rule of rebase?", options: ["Do not rebase commits others already have", "Always rebase main", "Rebase only on Fridays"], answer: 0 },
        setup: (g) => {
            base(g);
            g.prepare("git switch -c feature", 'echo "x" > forecast.js', "git add .", 'git commit -m "Add forecast"', "git switch main", 'echo "# Weather app 2.0" > README.md', 'git commit -a -m "Version 2.0"', "git switch feature");
        },
        check: (g) => g.headBranch === "main" && msgs(g).slice(0, 2).join("|") === "Add forecast|Version 2.0" && g.ancestors(g.head()).every((id) => g.commit(id)!.parents.length <= 1),
        solve: ["git rebase main", "git switch main", "git merge feature"],
        quick: ["git log --oneline --all", "git rebase main", "git switch main", "git merge feature"],
    },
    {
        id: "tag",
        world: 5,
        icon: "🏷",
        title: "Tag a release",
        story: "A tag is a name for one commit that never moves, unlike a branch. Releases get tags like v1.0, so anyone can find exactly what was shipped.",
        goal: "Tag the current commit as v1.0.",
        hint: "git tag v1.0",
        learned: "git tag name marks a commit forever. Push tags with git push origin v1.0. Use branches for work in progress and tags for releases.",
        quiz: { question: "How is a tag different from a branch?", options: ["It never moves", "It holds more files", "It is private"], answer: 0 },
        setup: team,
        check: (g) => g.tags["v1.0"] === g.head(),
        solve: ["git tag v1.0"],
        quick: ["git tag v1.0", "git tag", "git log --oneline"],
    },
];

// cherry-pick's solve needs the id, which is only known at run time: the tests turn functions into commands
export const missions: Mission[] = rotateQuiz(basics);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
export const solveSteps = (m: Mission, g: Git): string[] => m.solve.map((s) => (typeof s === "function" ? s(g) : s));
