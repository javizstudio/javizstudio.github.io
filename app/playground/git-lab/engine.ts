// Git Lab: a small Git you can type commands into. It keeps real Git's rules: a working tree, a staging area (index),
// commits with parents, branches, HEAD, fast-forward and three-way merges with conflict markers, reset, revert,
// rebase, cherry-pick, stash, tags, the reflog and a remote called origin with a teammate. No React here.

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
export type Files = Record<string, string>;
export type Commit = { id: string; parents: string[]; message: string; tree: Files; author: string };
export type Done = { cmd: string; args: string[]; ok: boolean };

class Oops extends Error {}
const oops = (m: string): never => {
    throw new Oops(m);
};

export const COMMANDS = ["git", "echo", "cat", "ls", "rm", "help"];
export const GIT_COMMANDS = ["status", "add", "commit", "log", "diff", "restore", "branch", "switch", "checkout", "merge", "rebase", "reset", "revert", "cherry-pick", "stash", "tag", "reflog", "push", "pull", "fetch", "remote"];

export function tokenize(line: string): string[] {
    const out: string[] = [];
    const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(>>|>)|(\S+)/g;
    for (let m = re.exec(line); m; m = re.exec(line)) out.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, "$1") : (m[2] ?? m[3] ?? m[4]));
    return out;
}

/** A short, stable id made from the commit's content (like Git's hashes, but shorter) */
function hashOf(text: string): string {
    let h1 = 0x811c9dc5;
    let h2 = 0x1234567;
    for (let i = 0; i < text.length; i++) {
        h1 = Math.imul(h1 ^ text.charCodeAt(i), 16777619);
        h2 = Math.imul(h2 ^ text.charCodeAt(i), 2246822519);
    }
    return ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).slice(0, 7);
}

const sameFiles = (a: Files, b: Files) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

type Remote = { branches: Record<string, string>; commits: Map<string, Commit> };

export class Git {
    commits = new Map<string, Commit>();
    branches: Record<string, string> = {};
    tags: Record<string, string> = {};
    /** the branch HEAD is on, or null when detached */
    headBranch: string | null = "main";
    detached: string | null = null;
    work: Files = {};
    index: Files = {};
    stash: { message: string; work: Files; index: Files; base: string }[] = [];
    /** set while a merge has conflicts */
    merging: { theirs: string; message: string } | null = null;
    reflog: string[] = [];
    remote: Remote = { branches: {}, commits: new Map() };
    /** what we last fetched: origin/<branch> */
    tracking: Record<string, string> = {};
    history: Done[] = [];
    version = 0;
    private clock = 0;

    // ---------- reading state ----------
    head(): string | null {
        return this.detached ?? (this.headBranch ? (this.branches[this.headBranch] ?? null) : null);
    }
    commit(id: string | null | undefined): Commit | undefined {
        return id ? this.commits.get(id) : undefined;
    }
    headTree(): Files {
        return this.commit(this.head())?.tree ?? {};
    }
    count(cmd: string) {
        return this.history.filter((h) => h.cmd === cmd && h.ok).length;
    }
    ran(sub: string) {
        return this.history.some((h) => h.cmd === "git" && h.ok && h.args[0] === sub);
    }
    /** Every commit reachable from `id`, newest first in walking order */
    ancestors(id: string | null, store = this.commits): string[] {
        const out: string[] = [];
        const seen = new Set<string>();
        const todo = id ? [id] : [];
        while (todo.length) {
            const c = todo.shift()!;
            if (seen.has(c)) continue;
            seen.add(c);
            out.push(c);
            todo.push(...(store.get(c)?.parents ?? []));
        }
        return out;
    }
    isAncestor(a: string, b: string) {
        return this.ancestors(b).includes(a);
    }
    mergeBase(a: string, b: string): string | null {
        const fromA = new Set(this.ancestors(a));
        return this.ancestors(b).find((c) => fromA.has(c)) ?? null;
    }
    changed() {
        const h = this.headTree();
        const all = new Set([...Object.keys(h), ...Object.keys(this.index), ...Object.keys(this.work)]);
        const staged: string[] = [];
        const unstaged: string[] = [];
        const untracked: string[] = [];
        for (const f of [...all].sort()) {
            if (this.index[f] !== h[f]) staged.push(f);
            if (f in this.work && !(f in this.index)) untracked.push(f);
            else if (this.work[f] !== this.index[f]) unstaged.push(f);
        }
        return { staged, unstaged, untracked };
    }
    clean() {
        const c = this.changed();
        return !c.staged.length && !c.unstaged.length;
    }

    // ---------- building state (used by mission setups) ----------
    private newCommit(parents: string[], message: string, tree: Files, author = "you", store = this.commits): string {
        const id = hashOf(JSON.stringify([parents, message, tree, author, this.clock++]));
        store.set(id, { id, parents, message, tree: { ...tree }, author });
        return id;
    }
    private moveHead(to: string, why: string) {
        if (this.headBranch && !this.detached) this.branches[this.headBranch] = to;
        else this.detached = to;
        this.reflog.unshift(`${to} HEAD@{0}: ${why}`);
    }
    private checkoutTree(tree: Files) {
        this.work = { ...tree };
        this.index = { ...tree };
    }
    /** Make the first commit (for setups) */
    seed(files: Files, message = "Initial commit") {
        this.work = { ...files };
        this.index = { ...files };
        const id = this.newCommit([], message, files);
        this.branches.main = id;
        this.headBranch = "main";
        this.reflog.unshift(`${id} HEAD@{0}: commit (initial): ${message}`);
        return id;
    }
    /** Run commands as the player would, but forget them in the history (for setups) */
    prepare(...cmds: string[]) {
        for (const c of cmds) {
            const r = this.exec(c);
            if (!r.ok) throw new Error(`setup failed: ${c}: ${r.lines.at(-1)?.text}`);
        }
        this.history = [];
        this.version = 0;
    }
    /** Copy this repository to origin, as if it had been pushed before */
    publish() {
        for (const [id, c] of this.commits) this.remote.commits.set(id, c);
        this.remote.branches = { ...this.branches };
        this.tracking = { ...this.branches };
    }
    /** A teammate pushes a commit to origin's branch */
    teammatePushes(branch: string, message: string, change: Files) {
        const base = this.remote.branches[branch];
        const tree = { ...(this.remote.commits.get(base)?.tree ?? {}), ...change };
        for (const [k, v] of Object.entries(change)) if (v === "") delete tree[k];
        const id = this.newCommit(base ? [base] : [], message, tree, "sam", this.remote.commits);
        this.remote.branches[branch] = id;
        return id;
    }

    // ---------- resolving names ----------
    resolve(ref: string | undefined): string {
        if (!ref || ref === "HEAD") return this.head() ?? oops("There are no commits yet.");
        const m = /^(.*?)(~(\d*)|\^+)$/.exec(ref);
        if (m) {
            let id = this.resolve(m[1] || "HEAD");
            const n = m[2].startsWith("~") ? Number(m[3] || 1) : m[2].length;
            for (let i = 0; i < n; i++) id = this.commit(id)?.parents[0] ?? oops(`${ref} goes back further than the first commit.`);
            return id;
        }
        if (/^HEAD@\{(\d+)\}$/.test(ref)) {
            const n = Number(/\d+/.exec(ref)![0]);
            return this.reflog[n]?.split(" ")[0] ?? oops(`The reflog has no entry ${ref}.`);
        }
        if (this.branches[ref]) return this.branches[ref];
        if (this.tags[ref]) return this.tags[ref];
        if (ref.startsWith("origin/") && this.tracking[ref.slice(7)]) return this.tracking[ref.slice(7)];
        const hits = [...this.commits.keys()].filter((id) => id.startsWith(ref));
        if (hits.length === 1 && ref.length >= 4) return hits[0];
        return oops(`Unknown revision "${ref}". Use a branch name, a tag, a commit id (see git log --oneline) or HEAD~1.`);
    }

    // ---------- commands ----------
    exec(line: string, opts: { sandbox?: boolean } = {}): { ok: boolean; lines: Line[] } {
        void opts;
        const words = tokenize(line.trim());
        if (!words.length) return { ok: true, lines: [] };
        const [cmd, ...args] = words;
        const out: Line[] = [];
        try {
            if (cmd === "git") this.git(args, out);
            else if (cmd === "echo") this.echo(args, out);
            else if (cmd === "cat") for (const f of args) out.push(...(this.work[f] ?? oops(`cat: ${f}: No such file`)).split("\n").map((t) => ({ kind: "out" as const, text: t })));
            else if (cmd === "ls") out.push({ kind: "out", text: Object.keys(this.work).sort().join("  ") || "(empty folder)" });
            else if (cmd === "rm")
                for (const f of args) {
                    if (!(f in this.work)) oops(`rm: ${f}: No such file`);
                    delete this.work[f];
                }
            else oops(`Unknown command "${cmd}". Use git ..., or echo, cat, ls and rm to work with files.`);
            this.history.push({ cmd, args, ok: true });
            this.version++;
            return { ok: true, lines: out };
        } catch (e) {
            if (!(e instanceof Oops)) throw e;
            this.history.push({ cmd, args, ok: false });
            this.version++;
            return { ok: false, lines: [...out, { kind: "err", text: e.message }] };
        }
    }

    private echo(args: string[], out: Line[]) {
        const op = args.findIndex((a) => a === ">" || a === ">>");
        if (op < 0) return void out.push({ kind: "out", text: args.join(" ") });
        const file = args[op + 1] ?? oops("Which file? For example: echo \"hello\" > notes.txt");
        const text = args.slice(0, op).join(" ");
        this.work[file] = args[op] === ">>" && file in this.work ? `${this.work[file]}\n${text}` : text;
    }

    private git(args: string[], out: Line[]) {
        const [sub, ...a] = args;
        const flag = (f: string) => a.includes(f);
        const opt = (f: string) => {
            const i = a.indexOf(f);
            return i >= 0 ? (a[i + 1] ?? oops(`${f} needs a value.`)) : undefined;
        };
        // the words that are not flags, and not the value right after a flag that takes one (like -m "message")
        const plain = a.filter((x, i) => !x.startsWith("-") && !(i > 0 && ["-m", "-b", "-c", "-d", "-D"].includes(a[i - 1])));
        const say = (t: string, kind: Line["kind"] = "out") => out.push({ kind, text: t });
        const short = (id: string) => `${id} ${this.commit(id)?.message ?? ""}`;
        if (this.merging && !["status", "add", "commit", "merge", "diff", "log", "restore"].includes(sub)) oops("You are in the middle of a merge with conflicts. Fix the files, git add them and git commit (or git merge --abort).");
        switch (sub) {
            case "status": {
                const c = this.changed();
                say(this.detached ? `HEAD detached at ${this.detached}` : `On branch ${this.headBranch}`);
                if (this.headBranch && this.tracking[this.headBranch]) {
                    const mine = this.branches[this.headBranch];
                    const theirs = this.tracking[this.headBranch];
                    const ahead = this.ancestors(mine).filter((x) => !this.ancestors(theirs).includes(x)).length;
                    const behind = this.ancestors(theirs).filter((x) => !this.ancestors(mine).includes(x)).length;
                    say(ahead || behind ? `Your branch is ${ahead ? `ahead of 'origin/${this.headBranch}' by ${ahead} commit${ahead === 1 ? "" : "s"}` : ""}${ahead && behind ? " and " : ""}${behind ? `behind 'origin/${this.headBranch}' by ${behind} commit${behind === 1 ? "" : "s"}` : ""}.` : `Your branch is up to date with 'origin/${this.headBranch}'.`);
                }
                if (this.merging) say(`You have unmerged paths. Fix the conflicts, then git add and git commit.`, "info");
                if (c.staged.length) say(`Changes to be committed:\n${c.staged.map((f) => `\t${f in this.index ? (f in this.headTree() ? "modified" : "new file") : "deleted"}:   ${f}`).join("\n")}`);
                if (c.unstaged.length) say(`Changes not staged for commit:\n${c.unstaged.map((f) => `\t${f in this.work ? "modified" : "deleted"}:   ${f}`).join("\n")}`);
                if (c.untracked.length) say(`Untracked files:\n${c.untracked.map((f) => `\t${f}`).join("\n")}`);
                if (!c.staged.length && !c.unstaged.length && !c.untracked.length) say("nothing to commit, working tree clean");
                return;
            }
            case "add": {
                const paths = a.filter((x) => !x.startsWith("-"));
                if (!paths.length) oops("Nothing specified. Use git add <file> or git add . for everything.");
                const all = paths.includes(".") || flag("-A");
                const files = all ? new Set([...Object.keys(this.work), ...Object.keys(this.index)]) : new Set(paths);
                for (const f of files) {
                    if (f in this.work) {
                        if (/^<<<<<<< /m.test(this.work[f])) oops(`${f} still has conflict markers (<<<<<<<). Edit it first: echo "the text you want" > ${f}`);
                        this.index[f] = this.work[f];
                    } else if (f in this.index) delete this.index[f];
                    else oops(`pathspec '${f}' did not match any files`);
                }
                return;
            }
            case "commit": {
                const msg = opt("-m");
                const amend = flag("--amend");
                if (flag("-a")) for (const f of Object.keys(this.index)) if (f in this.work) this.index[f] = this.work[f];
                const head = this.head();
                if (this.merging) {
                    if (Object.values(this.index).some((t) => /^<<<<<<< /m.test(t))) oops("Some files still have conflict markers.");
                    const id = this.newCommit([head!, this.merging.theirs], msg ?? this.merging.message, this.index);
                    this.merging = null;
                    this.moveHead(id, "commit (merge)");
                    say(`[${this.headBranch ?? "detached"} ${id}] ${this.commit(id)!.message}`);
                    return;
                }
                if (amend) {
                    const old = this.commit(head) ?? oops("There is no commit to amend.");
                    const id = this.newCommit(old.parents, msg ?? old.message, this.index);
                    this.moveHead(id, "commit (amend)");
                    say(`[${this.headBranch} ${id}] ${this.commit(id)!.message}`);
                    return;
                }
                if (!msg) oops('Give a message: git commit -m "what you changed"');
                if (sameFiles(this.index, this.headTree())) oops(`nothing to commit (use "git add" to stage changes first)`);
                const id = this.newCommit(head ? [head] : [], msg!, this.index);
                this.moveHead(id, `commit: ${msg}`);
                say(`[${this.headBranch ?? "detached HEAD"} ${id}] ${msg}`);
                return;
            }
            case "log": {
                const start = plain.length ? plain.map((r) => this.resolve(r)) : flag("--all") ? [...Object.values(this.branches), ...Object.values(this.tracking)] : [this.resolve("HEAD")];
                const ids = [...new Set(start.flatMap((s) => this.ancestors(s)))];
                const labels = (id: string) => {
                    const l = [...Object.entries(this.branches).filter(([, v]) => v === id).map(([k]) => (k === this.headBranch && !this.detached ? `HEAD -> ${k}` : k)), ...Object.entries(this.tracking).filter(([, v]) => v === id).map(([k]) => `origin/${k}`), ...Object.entries(this.tags).filter(([, v]) => v === id).map(([k]) => `tag: ${k}`)];
                    if (this.detached === id) l.unshift("HEAD");
                    return l.length ? ` (${l.join(", ")})` : "";
                };
                for (const id of ids) {
                    const c = this.commit(id)!;
                    if (flag("--oneline") || flag("--graph")) say(`${flag("--graph") ? (c.parents.length > 1 ? "*   " : "* ") : ""}${id}${labels(id)} ${c.message}`);
                    else say(`commit ${id}${labels(id)}\nAuthor: ${c.author}\n${c.parents.length > 1 ? `Merge: ${c.parents.join(" ")}\n` : ""}\n    ${c.message}\n`);
                }
                return;
            }
            case "diff": {
                const staged = flag("--staged") || flag("--cached");
                const [from, to] = staged ? [this.headTree(), this.index] : plain.length === 2 ? [this.commit(this.resolve(plain[0]))!.tree, this.commit(this.resolve(plain[1]))!.tree] : plain.length === 1 ? [this.commit(this.resolve(plain[0]))!.tree, this.work] : [this.index, this.work];
                const files = [...new Set([...Object.keys(from), ...Object.keys(to)])].sort().filter((f) => from[f] !== to[f]);
                if (!files.length) say(staged ? "(nothing staged)" : "(no changes)");
                for (const f of files) {
                    say(`diff --git a/${f} b/${f}`, "info");
                    for (const l of (from[f] ?? "").split("\n").filter((x) => from[f] !== undefined && !(to[f] ?? "").split("\n").includes(x))) say(`- ${l}`, "err");
                    for (const l of (to[f] ?? "").split("\n").filter((x) => to[f] !== undefined && !(from[f] ?? "").split("\n").includes(x))) say(`+ ${l}`);
                }
                return;
            }
            case "restore": {
                const files = a.filter((x) => !x.startsWith("-"));
                if (!files.length) oops("Which file? git restore <file> (or --staged <file>)");
                for (const f of files) {
                    if (flag("--staged")) {
                        if (f in this.headTree()) this.index[f] = this.headTree()[f];
                        else delete this.index[f];
                    } else {
                        if (!(f in this.index) && !(f in this.work)) oops(`error: pathspec '${f}' did not match any file(s) known to git`);
                        if (f in this.index) this.work[f] = this.index[f];
                        else delete this.work[f];
                    }
                }
                return;
            }
            case "branch": {
                if (flag("-d") || flag("-D")) {
                    const name = opt(flag("-d") ? "-d" : "-D")!;
                    if (!this.branches[name]) oops(`error: branch '${name}' not found.`);
                    if (name === this.headBranch) oops(`error: Cannot delete branch '${name}' checked out. Switch to another branch first.`);
                    if (flag("-d") && !this.isAncestor(this.branches[name], this.head()!)) oops(`error: The branch '${name}' is not fully merged. If you are sure, use git branch -D ${name}.`);
                    delete this.branches[name];
                    say(`Deleted branch ${name}.`);
                    return;
                }
                if (plain.length) {
                    const name = plain[0];
                    if (!/^[\w./-]+$/.test(name)) oops(`'${name}' is not a valid branch name.`);
                    if (this.branches[name]) oops(`fatal: a branch named '${name}' already exists`);
                    this.branches[name] = this.resolve(plain[1]);
                    return;
                }
                for (const b of Object.keys(this.branches).sort()) say(`${b === this.headBranch && !this.detached ? "* " : "  "}${b}`);
                if (flag("-a") || flag("-r")) for (const b of Object.keys(this.tracking).sort()) say(`  remotes/origin/${b}`);
                return;
            }
            case "switch":
            case "checkout": {
                const create = opt(sub === "switch" ? "-c" : "-b");
                if (create) {
                    if (this.branches[create]) oops(`fatal: a branch named '${create}' already exists`);
                    this.branches[create] = this.resolve(plain.find((x) => x !== create));
                    this.goTo(create, out);
                    return;
                }
                const target = plain[0] ?? oops(`Which branch? git ${sub} <branch>`);
                if (sub === "checkout" && plain.length > 1 && plain[0] === "--") {
                    for (const f of plain.slice(1)) this.work[f] = this.index[f] ?? oops(`error: pathspec '${f}' did not match`);
                    return;
                }
                if (!this.branches[target] && this.tracking[target]) {
                    this.branches[target] = this.tracking[target];
                    say(`branch '${target}' set up to track 'origin/${target}'.`, "info");
                }
                if (this.branches[target]) return this.goTo(target, out);
                if (sub === "switch" && !flag("--detach")) oops(`fatal: invalid reference: ${target}. To create it: git switch -c ${target}`);
                this.goTo(null, out, this.resolve(target));
                return;
            }
            case "merge": {
                if (flag("--abort")) {
                    if (!this.merging) oops("There is no merge to abort.");
                    this.merging = null;
                    this.checkoutTree(this.headTree());
                    say("Merge aborted: your files are back as they were.");
                    return;
                }
                if (this.merging) oops("A merge is already in progress. Commit the fix, or git merge --abort.");
                if (!this.clean()) oops("error: Your local changes would be overwritten by merge. Commit or stash them first.");
                const name = plain[0] ?? oops("Merge what? git merge <branch>");
                const theirs = this.resolve(name);
                const ours = this.head()!;
                if (this.isAncestor(theirs, ours)) return say("Already up to date.");
                if (this.isAncestor(ours, theirs) && !flag("--no-ff")) {
                    this.moveHead(theirs, `merge ${name}: Fast-forward`);
                    this.checkoutTree(this.commit(theirs)!.tree);
                    say(`Updating ${ours}..${theirs}\nFast-forward`);
                    return;
                }
                const base = this.commit(this.mergeBase(ours, theirs))?.tree ?? {};
                const [o, t] = [this.commit(ours)!.tree, this.commit(theirs)!.tree];
                const merged: Files = {};
                const conflicts: string[] = [];
                for (const f of new Set([...Object.keys(base), ...Object.keys(o), ...Object.keys(t)])) {
                    const [b, x, y] = [base[f], o[f], t[f]];
                    // three-way: if only one side changed the file, take that side; if both changed it differently, conflict
                    const take = x === y ? x : x === b ? y : y === b ? x : null;
                    if (take === null) {
                        conflicts.push(f);
                        merged[f] = `<<<<<<< HEAD\n${x ?? ""}\n=======\n${y ?? ""}\n>>>>>>> ${name}`;
                    } else if (take !== undefined) merged[f] = take;
                }
                const message = opt("-m") ?? `Merge branch '${name}'`;
                if (conflicts.length) {
                    this.work = { ...merged };
                    this.index = { ...o };
                    for (const f of Object.keys(merged)) if (!conflicts.includes(f)) this.index[f] = merged[f];
                    this.merging = { theirs, message };
                    say(`Auto-merging ${conflicts.join(", ")}\nCONFLICT (content): Merge conflict in ${conflicts.join(", ")}\nAutomatic merge failed; fix conflicts and then commit the result.`, "err");
                    return;
                }
                const id = this.newCommit([ours, theirs], message, merged);
                this.moveHead(id, `merge ${name}`);
                this.checkoutTree(merged);
                say(`Merge made by the 'ort' strategy. New merge commit ${id}.`);
                return;
            }
            case "rebase": {
                if (!this.clean()) oops("error: cannot rebase: You have unstaged changes. Commit or stash them first.");
                const onto = this.resolve(plain[0] ?? oops("Rebase onto what? git rebase <branch>"));
                const ours = this.head()!;
                if (this.isAncestor(ours, onto)) {
                    this.moveHead(onto, `rebase: fast-forward`);
                    this.checkoutTree(this.commit(onto)!.tree);
                    return say(`Successfully rebased and updated ${this.headBranch}.`);
                }
                if (this.isAncestor(onto, ours)) return say("Current branch is up to date.");
                const base = this.mergeBase(ours, onto)!;
                const mine = this.ancestors(ours).filter((c) => !this.isAncestor(c, base) && c !== base && this.commit(c)!.parents.length === 1).reverse();
                let tip = onto;
                for (const c of mine) {
                    const tree = this.apply(this.commit(c)!, this.commit(tip)!.tree);
                    if (!tree) oops(`CONFLICT while replaying "${this.commit(c)!.message}". This lab keeps rebases conflict-free: nothing was changed. Use git merge instead, or fix the files first.`);
                    tip = this.newCommit([tip], this.commit(c)!.message, tree!);
                }
                this.moveHead(tip, `rebase onto ${plain[0]}`);
                this.checkoutTree(this.commit(tip)!.tree);
                say(`Successfully rebased and updated ${this.headBranch}: replayed ${mine.length} commit${mine.length === 1 ? "" : "s"} on top of ${plain[0]}.`);
                return;
            }
            case "cherry-pick": {
                if (!this.clean()) oops("Commit or stash your changes first.");
                const c = this.commit(this.resolve(plain[0] ?? oops("Which commit? git cherry-pick <id>"))) ?? oops("Unknown commit.");
                const tree = this.apply(c, this.headTree()) ?? oops(`CONFLICT: the change in "${c.message}" does not fit here.`);
                const id = this.newCommit([this.head()!], c.message, tree);
                this.moveHead(id, `cherry-pick: ${c.message}`);
                this.checkoutTree(tree);
                say(`[${this.headBranch} ${id}] ${c.message}`);
                return;
            }
            case "reset": {
                const mode = flag("--hard") ? "hard" : flag("--soft") ? "soft" : "mixed";
                // git reset <file> unstages a file; anything else is a commit to move to
                const files = mode === "mixed" ? plain.filter((p) => p in this.index || p in this.headTree() || p in this.work) : [];
                if (files.length && plain.length === files.length) {
                    for (const f of files) {
                        if (f in this.headTree()) this.index[f] = this.headTree()[f];
                        else delete this.index[f];
                    }
                    return say(`Unstaged ${files.join(", ")}.`);
                }
                const to = this.resolve(plain[0] ?? "HEAD");
                this.moveHead(to, `reset: moving to ${plain[0] ?? "HEAD"}`);
                const tree = this.commit(to)!.tree;
                if (mode !== "soft") this.index = { ...tree };
                if (mode === "hard") this.work = { ...tree };
                say(mode === "hard" ? `HEAD is now at ${short(to)}` : mode === "soft" ? `HEAD is now at ${to}. Your changes are still staged.` : `HEAD is now at ${to}. Your changes are kept, but not staged.`);
                return;
            }
            case "revert": {
                if (!this.clean()) oops("Commit or stash your changes first.");
                const c = this.commit(this.resolve(plain[0] ?? oops("Which commit? git revert <id>")))!;
                const parent = this.commit(c.parents[0])?.tree ?? {};
                const undo: Commit = { ...c, tree: parent, parents: [c.id] };
                const tree = this.apply(undo, this.headTree(), c.tree) ?? oops("CONFLICT: that change cannot be undone automatically here.");
                const id = this.newCommit([this.head()!], `Revert "${c.message}"`, tree);
                this.moveHead(id, `revert: ${c.message}`);
                this.checkoutTree(tree);
                say(`[${this.headBranch} ${id}] Revert "${c.message}"`);
                return;
            }
            case "stash": {
                const what = plain[0] ?? "push";
                if (what === "push" || what === "save") {
                    if (this.clean() && !this.changed().untracked.length) oops("No local changes to save");
                    this.stash.unshift({ message: opt("-m") ?? `WIP on ${this.headBranch}`, work: { ...this.work }, index: { ...this.index }, base: this.head()! });
                    this.checkoutTree(this.headTree());
                    // untracked files stay, like real git without -u
                    return say(`Saved working directory and index state ${this.stash[0].message}`);
                }
                if (what === "list") return this.stash.forEach((s, i) => say(`stash@{${i}}: ${s.message}`));
                if (what === "pop" || what === "apply") {
                    const s = this.stash[0] ?? oops("No stash entries found.");
                    if (!this.clean()) oops("Your local changes would be overwritten. Commit them first.");
                    const head = this.headTree();
                    const base = this.commit(s.base)!.tree;
                    for (const f of new Set([...Object.keys(s.work), ...Object.keys(base)])) {
                        if (s.work[f] === base[f]) continue;
                        if (head[f] !== base[f] && head[f] !== s.work[f]) oops(`CONFLICT in ${f}: the stash does not fit on top of the current commit.`);
                        if (s.work[f] === undefined) delete this.work[f];
                        else this.work[f] = s.work[f];
                    }
                    if (what === "pop") this.stash.shift();
                    return say(what === "pop" ? "Your changes are back (and the stash entry was dropped)." : "Your changes are back.");
                }
                if (what === "drop") return void (this.stash.shift() ?? oops("No stash entries found."));
                return oops("Use git stash, git stash list, git stash pop.");
            }
            case "tag": {
                if (!plain.length) return Object.keys(this.tags).sort().forEach((t) => say(t));
                const name = plain[0];
                if (this.tags[name]) oops(`fatal: tag '${name}' already exists`);
                this.tags[name] = this.resolve(plain[1]);
                return;
            }
            case "reflog":
                return this.reflog.forEach((r, i) => say(r.replace("HEAD@{0}", `HEAD@{${i}}`)));
            case "remote":
                return say("origin\thttps://example.com/team/project.git");
            case "fetch": {
                for (const [id, c] of this.remote.commits) if (!this.commits.has(id)) this.commits.set(id, c);
                const before = { ...this.tracking };
                this.tracking = { ...this.remote.branches };
                const moved = Object.keys(this.tracking).filter((b) => before[b] !== this.tracking[b]);
                return say(moved.length ? `From origin\n${moved.map((b) => `   ${before[b] ?? "(new)"}..${this.tracking[b]}  ${b} -> origin/${b}`).join("\n")}` : "Already up to date with origin.");
            }
            case "pull": {
                this.git(["fetch"], out);
                const b = this.headBranch ?? oops("You are not on a branch.");
                if (!this.tracking[b]) oops(`There is no origin/${b} to pull from.`);
                this.git(flag("--rebase") ? ["rebase", `origin/${b}`] : ["merge", `origin/${b}`, "-m", `Merge branch '${b}' of origin`], out);
                return;
            }
            case "push": {
                const b = plain.filter((p) => p !== "origin")[0] ?? this.headBranch ?? oops("Which branch? git push origin <branch>");
                const mine = this.branches[b] ?? oops(`error: src refspec ${b} does not match any`);
                const theirs = this.remote.branches[b];
                if (theirs && !this.isAncestor(theirs, mine) && !flag("--force") && !flag("--force-with-lease")) oops(`! [rejected] ${b} -> ${b} (fetch first)\nerror: failed to push: the remote has work you do not have. Pull first (git pull), then push again.`);
                for (const id of this.ancestors(mine)) this.remote.commits.set(id, this.commit(id)!);
                this.remote.branches[b] = mine;
                this.tracking[b] = mine;
                return say(`To origin\n   ${theirs ?? "(new branch)"}..${mine}  ${b} -> ${b}`);
            }
            default:
                return oops(`git: '${sub ?? ""}' is not a git command here. Try: ${GIT_COMMANDS.join(", ")}`);
        }
    }

    private goTo(branch: string | null, out: Line[], commit?: string) {
        const c = this.changed();
        const target = branch ? this.branches[branch] : commit!;
        const tree = this.commit(target)!.tree;
        // like git: local changes may come along unless they clash with the target
        for (const f of [...c.staged, ...c.unstaged]) if (tree[f] !== this.headTree()[f]) oops(`error: Your local changes to ${f} would be overwritten by checkout. Commit or stash them first.`);
        const keepWork: Files = {};
        const keepIndex: Files = {};
        for (const f of [...c.staged, ...c.unstaged, ...c.untracked]) {
            if (f in this.work) keepWork[f] = this.work[f];
            if (f in this.index) keepIndex[f] = this.index[f];
        }
        this.work = { ...tree, ...keepWork };
        this.index = { ...tree, ...keepIndex };
        for (const f of c.staged) if (!(f in this.index)) delete this.index[f];
        this.headBranch = branch;
        this.detached = branch ? null : target;
        this.reflog.unshift(`${target} HEAD@{0}: checkout: moving to ${branch ?? target}`);
        out.push({ kind: "out", text: branch ? `Switched to branch '${branch}'` : `HEAD is now at ${target} (detached HEAD: make a branch if you want to keep work here)` });
    }

    /** Apply the change made by commit c (from its parent, or from `from`) on top of `onto`. null on a conflict. */
    private apply(c: Commit, onto: Files, from?: Files): Files | null {
        const before = from ?? this.commit(c.parents[0])?.tree ?? {};
        const tree = { ...onto };
        for (const f of new Set([...Object.keys(before), ...Object.keys(c.tree)])) {
            if (before[f] === c.tree[f]) continue;
            if (onto[f] !== before[f] && onto[f] !== c.tree[f]) return null;
            if (c.tree[f] === undefined) delete tree[f];
            else tree[f] = c.tree[f];
        }
        return tree;
    }
}
