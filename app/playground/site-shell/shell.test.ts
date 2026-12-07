// Checks the site terminal: that its list of pages matches the pages that really exist, and that cd, ls, open, find
// and the other commands go where a person expects. Run with: npm run test:shell  (from the project folder)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROUTES } from "./routes";
import { COMMANDS, SiteShell, nameOf, parentOf, type ShellResult } from "./shell";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const text = (r: ShellResult) => r.lines.map((l) => l.text).join("\n");

// ---------- the list of pages is the list of pages that exist ----------
function pagesOnDisk(dir: string, base = ""): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (!statSync(full).isDirectory()) continue;
        if (name === "components" || name.startsWith("_") || name.startsWith("(") === false && name.startsWith("[")) continue;
        const path = `${base}/${name}`;
        if (readdirSync(full).includes("page.tsx")) out.push(path);
        out.push(...pagesOnDisk(full, path));
    }
    return out;
}
const app = join(process.cwd(), "app");
const disk = ["/", ...pagesOnDisk(app).filter((p) => !p.startsWith("/components"))].sort();
const listed = ROUTES.map((r) => r.path).sort();
eq("every page on disk is in the list", disk.filter((p) => !listed.includes(p)), []);
eq("every page in the list exists", listed.filter((p) => !disk.includes(p)), []);
eq("paths are unique", new Set(listed).size, listed.length);
eq("every page's parent is a page", ROUTES.filter((r) => r.path !== "/").filter((r) => !listed.includes(parentOf(r.path))).map((r) => r.path), []);
eq("titles are unique", new Set(ROUTES.map((r) => r.title)).size, ROUTES.length);
eq("every page has an icon, a title and a description", ROUTES.filter((r) => !r.icon || !r.title || !r.description).length, 0);
// every card in the playground hub is a page in the list
const hub = readFileSync(join(app, "playground/components/PlaygroundHub.tsx"), "utf8");
const hubLinks = [...hub.matchAll(/href: "(\/[^"]+)"/g)].map((m) => m[1]);
eq("every hub card is in the list", hubLinks.filter((h) => !listed.includes(h)), []);
eq("the hub has cards", hubLinks.length > 20, true);
eq("the lab terminal's links point at pages", ["docker-captain", "eks-captain", "aws-captain", "redis-lab", "kafka-lab", "spring-integration"].every((p) => listed.includes(`/playground/${p}`)), true);

// ---------- moving around ----------
const sh = () => new SiteShell(ROUTES);
const go = (cwd: string, line: string) => sh().exec(line, cwd).go;
eq("pwd", text(sh().exec("pwd", "/playground")).includes("/playground"), true);
eq("ls at the top", text(sh().exec("ls", "/")).includes("playground/") && text(sh().exec("ls", "/")).includes("algorithms"), true);
const lsPlay = sh().exec("ls", "/playground");
eq("ls in the playground lists every game", lsPlay.lines.filter((l) => l.kind === "out").length, ROUTES.filter((r) => parentOf(r.path) === "/playground" && r.path !== "/playground").length);
eq("ls marks pages that have pages below them", text(lsPlay).includes("piano-notes/"), true);
eq("ls on a game shows its neighbours", text(sh().exec("ls", "/playground/docker-captain")).includes("kafka-lab"), true);
eq("ls with a path", text(sh().exec("ls /playground", "/")).includes("chess-kingdom"), true);
eq("dir works like ls", sh().exec("dir", "/playground").lines.length, lsPlay.lines.length);

eq("cd to a page by name", go("/playground", "cd docker"), "/playground/docker-captain");
eq("cd from the top finds a game anywhere", go("/", "cd redis"), "/playground/redis-lab");
eq("cd with a full path", go("/", "cd /playground/kafka-lab"), "/playground/kafka-lab");
eq("cd with a relative path", go("/", "cd playground/chess-kingdom"), "/playground/chess-kingdom");
eq("cd ..", go("/playground/docker-captain", "cd .."), "/playground");
eq("cd ../sibling", go("/playground/kafka-lab", "cd ../redis-lab"), "/playground/redis-lab");
eq("cd ../..", go("/playground/piano-notes/songs", "cd ../.."), "/playground");
eq("cd .. at the top stays at the top", go("/", "cd .."), "/");
eq("cd ~ and cd / and plain cd go home", [go("/playground", "cd ~"), go("/playground", "cd /"), go("/playground", "cd")], ["/", "/", "/"]);
eq("home", go("/playground/ielts", "home"), "/");
eq("cd into a page with pages below it", go("/playground", "cd piano-notes"), "/playground/piano-notes");
eq("cd songs finds the page below piano-notes", go("/playground", "open songs"), "/playground/piano-notes/songs");
eq("names ignore capitals, spaces and dashes", [go("/", "open Docker Captain"), go("/", "open docker-captain"), go("/", "go DOCKERCAPTAIN")], Array(3).fill("/playground/docker-captain"));
eq("a prefix is enough", [go("/", "open tsanim-p"), go("/", "open chinese-f"), go("/", "open flash"), go("/", "open chinese-w")], ["/playground/tsanim-playground", "/playground/chinese-flashcards", "/playground/chinese-flashcards", "/playground/chinese-words"]);
eq("a prefix that fits two pages does not guess", go("/", "open chin"), undefined);
eq("typing just a name goes there", go("/", "chess"), "/playground/chess-kingdom");
eq("a title with a different spelling than the path", go("/", "open maths with leo"), "/playground/math-p1");
eq("go to the home page by name", go("/playground", "open home"), undefined);
eq("an unknown page is an error", [go("/", "cd nowhere"), sh().exec("cd nowhere", "/").lines.some((l) => l.kind === "err")], [undefined, true]);
eq("an unknown command is an error", sh().exec("frobnicate", "/").lines.some((l) => /Unknown command/.test(l.text)), true);

// ---------- several matches ----------
{
    const s = sh();
    const r = s.exec("open dock", "/");
    eq("a name with one best match goes there", r.go, "/playground/docker-captain");
    const many = s.exec("open captain", "/");
    eq("a name with many matches offers a list", [many.go, /matches \d+ pages/.test(text(many)), s.pending.length > 3], [undefined, true, true]);
    const pick = s.exec("2", "/");
    eq("a number picks from the list", pick.go, s.route(many.lines.filter((l) => /^\s+2\)/.test(l.text)).length ? ROUTES.find((x) => text(many).includes(`2) ${x.icon} ${x.path}`))!.path : "")?.path);
    eq("the list is used up after picking", s.pending.length, 0);
    eq("a number with no list is an unknown command", sh().exec("7", "/").lines.some((l) => l.kind === "err"), true);
    eq("a number outside the list is refused", (() => { const t = sh(); t.exec("open captain", "/"); return t.exec("99", "/").go; })(), undefined);
    const f = sh().exec("find python", "/");
    eq("find lists pages and numbers them", [/1\)/.test(text(f)), text(f).includes("python-captain")], [true, true]);
    eq("find by tag", /Cloud|docker|aws|eks/.test(text(sh().exec("find cloud", "/"))), true);
    eq("find nothing", sh().exec("find zzzzqq", "/").lines.some((l) => l.kind === "err"), true);
    eq("find needs a word", sh().exec("find", "/").lines.some((l) => l.kind === "err"), true);
}

// ---------- the other commands ----------
eq("lab opens the text-only lab", [go("/", "lab docker"), go("/", "lab EKS")], ["/playground/terminal?lab=docker", "/playground/terminal?lab=eks"]);
eq("lab with a wrong name lists the labs", /Which lab/.test(text(sh().exec("lab nope", "/"))), true);
eq("back", sh().exec("back", "/playground").back, true);
eq("clear", sh().exec("clear", "/").clear, true);
eq("exit closes", [sh().exec("exit", "/").close, sh().exec("close", "/").close], [true, true]);
eq("help lists every command", ["cd", "ls", "open", "find", "tree", "pwd", "lab", "clear", "exit", "back", "home"].every((c) => text(sh().exec("help", "/")).includes(c)), true);
eq("tree shows nested pages", /piano-notes\n.*songs/.test(text(sh().exec("tree /playground", "/")).replace(/[├└─│ ]+/g, (m) => (m.includes(" ") ? " " : "")).replace(/\n\s+/g, "\n")) || text(sh().exec("tree /playground", "/")).includes("songs"), true);
eq("tree of a page with nothing below", /nothing below/.test(text(sh().exec("tree", "/playground/typing-shark"))), true);
eq("an empty line does nothing", sh().exec("   ", "/").lines.length, 0);
eq("every command in the list is known", COMMANDS.every((c) => !sh().exec(c === "cd" || c === "go" || c === "open" || c === "find" || c === "lab" || c === "theme" ? `${c} ${c === "theme" ? "dark" : "home"}` : c, "/").lines.some((l) => /Unknown command/.test(l.text))), true);

// ---------- themes ----------
eq("theme with a name", [sh().exec("theme terminal", "/").theme, sh().exec("theme DARK", "/").theme, sh().exec("theme light", "/").theme], ["terminal", "dark", "light"]);
eq("theme alone goes to the next one", sh().exec("theme", "/").theme, "next");
eq("an unknown theme is refused", [sh().exec("theme pink", "/").theme, sh().exec("theme pink", "/").lines.some((l) => l.kind === "err")], [undefined, true]);
eq("help mentions theme", text(sh().exec("help", "/")).includes("theme terminal"), true);
eq("Tab completes theme names", ["theme", "terminal"].every((w) => sh().completions("/").includes(w)), true);

// ---------- completion and paths ----------
{
    const c = sh().completions("/playground");
    eq("Tab can complete commands, pages and labs", ["cd", "docker-captain", "redis-lab", "docker", ".."].every((w) => c.includes(w)), true);
    eq("paths", [parentOf("/playground/a"), parentOf("/a"), parentOf("/"), nameOf("/playground/a"), nameOf("/")], ["/playground", "/", "/", "a", "/"]);
    eq("resolve", [sh().resolve("/playground", "../x"), sh().resolve("/", "./a//b/"), sh().resolve("/a/b", "~/c"), sh().resolve("/a", "../../..")], ["/x", "/a/b", "/c", "/"]);
}

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${ROUTES.length} pages match the files on disk and the hub; cd, ls, open, find, lab and the rest behave`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
