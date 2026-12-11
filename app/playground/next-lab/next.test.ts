// Tests for the React and Next.js lab. Run: npx tsx app/playground/next-lab/next.test.ts
// Truth comes from hand-worked React rules, the doc tables in node_modules/next/dist/docs, and the missions' own solutions.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { analyse, BOUNDARY_SCENES, boundaryScene } from "./boundary-sim";
import { cacheCfgFor, cacheScene, CACHE_SCENES, fmtSeconds, LIFE, outcomes, runCache, toCacheCfg } from "./cache-sim";
import { addFile, addFolder, errorBoundaryFor, fsOf, listRoutes, parseSeg, removePath, resolveUrl, routeProblems, specialOf, treeRows, validName } from "./file-router";
import { missions, rankFor, RANKS, WORLDS, worldStart } from "./missions";
import { CHEAT_SHEET, QUESTIONS, QUIZ } from "./questions";
import { applyListEvent, reconcile, runBatch, simulateList, startList, tickedItems } from "./reconcile";
import { createWorld, fire, flatten, layoutTree, mountWorld, runEvents, MAX_PASSES } from "./render-sim";
import { SCENES, sceneById, sceneDefaults } from "./scenes";
import { defaultsOf } from "./types";

let failures = 0;
const fail = (msg: string) => {
    failures++;
    console.log(`✗ ${msg}`);
};
const eq = (label: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const DOCS = join(process.cwd(), "node_modules/next/dist/docs");
const doc = (p: string) => readFileSync(join(DOCS, p), "utf8");

// ---------- 1. the render simulator, against rules worked out by hand ----------
const sim = (sceneId: string, cfg: Record<string, string>, ids: string[]) => {
    const s = sceneById(sceneId);
    const b = s.build({ ...sceneDefaults(s), ...cfg });
    return runEvents(b.root, b.events, ids);
};
{
    const r = sim("counter", {}, ["inc"]);
    eq("mount renders all four", r.mount.rendered, ["App", "Header", "Counter", "Footer"]);
    eq("every mount reason", Object.values(r.mount.reasons), ["mount", "mount", "mount", "mount"]);
    eq("state change renders owner and all children", r.history[0].rendered, ["App", "Header", "Counter", "Footer"]);
    eq("owner reason is state, children reason is parent", [r.history[0].reasons.App, r.history[0].reasons.Footer], ["state", "parent"]);
    eq("count is 1", r.history[0].values["App.count"], 1);
}
{
    const r = sim("colocate", { where: "clock" }, ["tick"]);
    eq("state in Clock renders only Clock", r.history[0].rendered, ["Clock"]);
    const a = sim("colocate", { where: "app" }, ["tick"]);
    eq("state in App renders App and everything", a.history[0].rendered.length, 5);
}
{
    // setting the same value is a no-op
    const w = createWorld({ id: "A", state: { x: 1 } });
    mountWorld(w);
    const same = fire(w, { id: "s", label: "", key: "A.x", op: "set", value: 1 });
    eq("same value bails out", [same.bailed, same.rendered.length, same.passes], [true, 0, 0]);
    const diff = fire(w, { id: "t", label: "", key: "A.x", op: "set", value: 2 });
    eq("new value renders", [diff.bailed, diff.rendered], [false, ["A"]]);
}
{
    const m1 = sim("memo1", { memo: "on" }, ["inc"]);
    eq("memo with equal props skips and saves the subtree", [m1.history[0].skipped, m1.history[0].rendered], [["Heavy"], ["App", "Counter"]]);
    const m0 = sim("memo1", { memo: "off" }, ["inc"]);
    eq("without memo Heavy and Chart render", m0.history[0].rendered, ["App", "Counter", "Heavy", "Chart"]);
    const f = sim("memo2", { memo: "on", callback: "off" }, ["inc", "inc"]);
    eq("an inline function defeats memo (twice)", [f.history[0].rendered.includes("Heavy"), f.history[1].rendered.includes("Heavy")], [true, true]);
    const g = sim("memo2", { memo: "on", callback: "on" }, ["inc", "inc"]);
    eq("useCallback lets memo skip (twice)", [g.history[0].skipped, g.history[1].skipped], [["Heavy"], ["Heavy"]]);
}
{
    const p = sim("context", { share: "props" }, ["theme"]);
    eq("props: every level between renders", p.history[0].rendered, ["App", "Layout", "Toolbar", "Button"]);
    const c = sim("context", { share: "context" }, ["theme"]);
    eq("context: only the reader renders", [c.history[0].rendered, c.history[0].skipped, c.history[0].reasons.Button], [["App", "Button"], ["Layout"], "context"]);
    const t = sim("context", { share: "context" }, ["theme", "theme"]);
    eq("toggle twice goes back", t.history[1].values["App.dark"], false);
}
{
    const l = sim("effectloop", { deps: "every" }, []);
    eq("effect with no deps that sets state loops", [l.mount.loop, l.mount.passes], [true, MAX_PASSES]);
    eq("a loop is stopped before the count runs away", Number(l.mount.values["Counter.count"]) <= MAX_PASSES, true);
    const k = sim("effectloop", { deps: "count" }, []);
    eq("[count] loops too", k.mount.loop, true);
    const m = sim("effectloop", { deps: "mount" }, []);
    eq("[] runs once and settles", [m.mount.loop, m.mount.effectsRun.length, m.mount.values["Counter.count"], m.mount.passes], [false, 1, 1, 2]);
}
{
    const e = (deps: string) => sim("effectdeps", { deps }, ["like", "next", "like"]);
    eq("no array: effect runs every render", [e("every").history.map((h) => h.effectsRun.length), e("every").mount.effectsRun.length], [[1, 1, 1], 1]);
    eq("[]: effect runs only at mount", e("mount").history.map((h) => h.effectsRun.length), [0, 0, 0]);
    eq("[userId]: effect runs when userId changes", e("user").history.map((h) => h.effectsRun.length), [0, 1, 0]);
}
{
    const on = sim("cleanup", { cleanup: "on" }, ["room", "room", "close"]);
    eq("with cleanup the connections do not pile up", [on.mount.activeSubs, ...on.history.map((h) => h.activeSubs)], [1, 1, 1, 0]);
    eq("cleanup runs before the next effect", on.history[0].cleanupsRun, ["Chat:connect"]);
    eq("closing unmounts Chat", on.history[2].unmounted, ["Chat"]);
    const off = sim("cleanup", { cleanup: "off" }, ["room", "room", "close"]);
    eq("without cleanup they leak", [off.mount.activeSubs, ...off.history.map((h) => h.activeSubs)], [1, 2, 3, 3]);
    // hide, show again: a fresh mount connects once more
    const re = sim("cleanup", { cleanup: "on" }, ["close", "close"]);
    eq("showing again mounts and connects again", [re.history[1].mounted, re.history[1].activeSubs], [["Chat"], 1]);
}
{
    const s = sim("lift", { where: "child" }, ["plus"]);
    eq("state inside Plus: the sibling Badge does not render", s.history[0].rendered, ["Plus"]);
    const u = sim("lift", { where: "parent" }, ["plus"]);
    eq("state in Page: Badge renders", u.history[0].rendered.includes("Badge"), true);
}
{
    const r = sim("refs", { store: "ref" }, ["click", "click"]);
    eq("ref changes without any render", [r.history[0].rendered, r.history[1].values["Tracker.clicks"]], [[], 2]);
    const s = sim("refs", { store: "state" }, ["click"]);
    eq("state renders the tracker (its sibling Chart is not below it)", s.history[0].rendered, ["Tracker"]);
}
{
    // unmount loses state
    const w = createWorld({ id: "P", state: { show: true }, children: [{ id: "C", showIf: "P.show", state: { n: 0 } }] });
    mountWorld(w);
    fire(w, { id: "n", label: "", key: "C.n", op: "inc" });
    fire(w, { id: "h", label: "", key: "P.show", op: "toggle" });
    const back = fire(w, { id: "h", label: "", key: "P.show", op: "toggle" });
    eq("an unmounted component starts again with its first state", back.values["C.n"], 0);
    const none = fire(w, { id: "x", label: "", key: "Nope.v", op: "inc" });
    eq("an event for a component that is not there does nothing", none.bailed, true);
    // duplicate ids are a bug in a scene
    let threw = false;
    try {
        createWorld({ id: "A", children: [{ id: "A" }] });
    } catch {
        threw = true;
    }
    eq("duplicate component ids are rejected", threw, true);
}
{
    // layout: parents centred over children, no overlap on one row
    let ok = 0;
    for (const s of SCENES) {
        const { root } = s.build(sceneDefaults(s));
        const { placed, width } = layoutTree(root, () => true);
        const rows = new Map<number, number[]>();
        for (const p of placed) rows.set(p.depth, [...(rows.get(p.depth) ?? []), p.x]);
        for (const xs of rows.values()) if (new Set(xs).size !== xs.length) fail(`${s.id}: two boxes share a spot`);
        for (const p of placed) {
            const kids = placed.filter((k) => k.parent === p.id);
            if (kids.length && Math.abs(p.x - (kids[0].x + kids[kids.length - 1].x) / 2) > 1e-9) fail(`${s.id}: ${p.id} is not centred`);
        }
        if (placed.length !== flatten(root).length) fail(`${s.id}: layout lost a component`);
        if (width < 1) fail(`${s.id}: no width`);
        ok++;
    }
    eq("layouts checked", ok, SCENES.length);
}

// ---------- 2. keys and batching ----------
{
    const idKeys = simulateList("id", ["remove"]);
    eq("id keys: the tick stays with Banana after a removal", tickedItems(idKeys[0].state), ["Banana"]);
    const ix = simulateList("index", ["remove"]);
    eq("index keys: the tick slides to Cherry", tickedItems(ix[0].state), ["Cherry"]);
    const ix2 = simulateList("index", ["addtop"]);
    eq("index keys: adding on top moves the tick to Apple", tickedItems(ix2[0].state), ["Apple"]);
    const rnd = simulateList("random", ["rerender"]);
    eq("random keys: a plain render rebuilds every row and loses the tick", [rnd[0].mounted, rnd[0].reused, tickedItems(rnd[0].state)], [3, 0, []]);
    const id2 = simulateList("id", ["rerender"]);
    eq("id keys: a plain render rebuilds nothing", [id2[0].mounted, id2[0].reused], [0, 3]);
    const add = simulateList("id", ["addtop"]);
    eq("id keys: adding one row mounts exactly one", [add[0].mounted, add[0].reused, add[0].unmounted], [1, 3, 0]);
    const rm = simulateList("id", ["remove"]);
    eq("id keys: removing one row unmounts exactly one", [rm[0].unmounted, rm[0].mounted], [1, 0]);
    const ixrm = simulateList("index", ["remove"]);
    eq("index keys: removing the first row unmounts the LAST row's instance", [ixrm[0].unmounted, ixrm[0].reused], [1, 2]);
    eq("start list has Banana ticked", tickedItems(startList("id")), ["Banana"]);
    eq("applyListEvent returns the items", applyListEvent(startList("id"), "remove", "id").items, ["Banana", "Cherry"]);
    eq("reconcile counts renders", reconcile(startList("id"), ["Apple"], "id").renders, 2);
}
{
    const set = (d: number) => ({ kind: "value" as const, delta: d });
    const upd = (d: number) => ({ kind: "updater" as const, delta: d });
    eq("three setScore(score+1) from 10", runBatch(10, [set(1), set(1), set(1)]), 11);
    eq("three updaters from 10", runBatch(10, [upd(1), upd(1), upd(1)]), 13);
    eq("two updaters then a value (value uses the old snapshot)", runBatch(10, [upd(1), upd(1), set(1)]), 11);
    eq("a value then two updaters", runBatch(10, [set(1), upd(1), upd(1)]), 13);
    eq("score + 3", runBatch(10, [set(3)]), 13);
    eq("no calls", runBatch(10, []), 10);
}

// ---------- 3. the file router ----------
const R = (files: string[], url: string) => resolveUrl(fsOf(files), url);
{
    const docs = ["app/layout.tsx", "app/shop/[...slug]/page.tsx"];
    const a = R(docs, "/shop/a/b/c");
    eq("catch-all gets an array (doc table)", a.ok && a.params, { slug: ["a", "b", "c"] });
    eq("catch-all needs one part (doc table)", R(docs, "/shop").ok, false);
    const o = R(["app/layout.tsx", "app/shop/[[...slug]]/page.tsx"], "/shop");
    eq("optional catch-all matches the bare path (doc table)", o.ok && o.params, { slug: [] });
    eq("dynamic matches one part only", R(["app/layout.tsx", "app/blog/[slug]/page.tsx"], "/blog/a/b").ok, false);
    eq("a folder without a page is not public", R(["app/layout.tsx", "app/team/layout.tsx"], "/team").ok, false);
    const g = R(["app/layout.tsx", "app/(shop)/cart/page.tsx"], "/cart");
    eq("a route group is left out of the URL", g.ok && g.pattern, "/cart");
    eq("the group name is not a URL part", R(["app/layout.tsx", "app/(shop)/cart/page.tsx"], "/shop/cart").ok, false);
    eq("private folders are never routes", R(["app/layout.tsx", "app/_lib/page.tsx"], "/_lib").ok, false);
    eq("private folders hide what is below them", R(["app/layout.tsx", "app/_lib/blog/page.tsx"], "/blog").ok, false);
    eq("a slot is not a URL part", R(["app/layout.tsx", "app/page.tsx", "app/@stats/page.tsx"], "/stats").ok, false);
    const slot = R(["app/layout.tsx", "app/page.tsx", "app/@stats/page.tsx", "app/@stats/default.tsx"], "/");
    eq("a slot page fills its slot", slot.ok && Object.keys(slot.slots), ["stats"]);
    // static beats dynamic beats catch-all
    const files = ["app/layout.tsx", "app/blog/new/page.tsx", "app/blog/[slug]/page.tsx", "app/blog/[...rest]/page.tsx"];
    const pat = (u: string) => {
        const r = R(files, u);
        return r.ok ? r.pattern : "404";
    };
    eq("static wins", pat("/blog/new"), "/blog/new");
    eq("dynamic is next", pat("/blog/hello"), "/blog/[slug]");
    eq("catch-all is last", pat("/blog/a/b"), "/blog/[...rest]");
    eq("query strings are ignored", (R(files, "/blog/new?x=1") as { pattern?: string }).pattern, "/blog/new");
    eq("a URL must start with /", R(files, "blog").ok, false);
    eq("root page", R(["app/layout.tsx", "app/page.tsx"], "/").ok, true);
}
{
    // layers: the hierarchy from the docs, outside in
    const f = ["app/layout.tsx", "app/blog/layout.tsx", "app/blog/template.tsx", "app/blog/error.tsx", "app/blog/loading.tsx", "app/blog/not-found.tsx", "app/blog/page.tsx"];
    const r = R(f, "/blog");
    eq("component hierarchy", r.ok && r.layers.map((l) => `${l.dir}:${l.role}`), ["app:layout", "app/blog:layout", "app/blog:template", "app/blog:error", "app/blog:loading", "app/blog:not-found", "app/blog:page"]);
    eq("a route handler has no layers", (R(["app/layout.tsx", "app/api/x/route.ts"], "/api/x") as { layers?: unknown[] }).layers, []);
    eq("root layout is detected", r.ok && r.hasRootLayout, true);
    eq("missing root layout is reported", routeProblems(fsOf(["app/page.tsx"])).some((p) => /no layout/.test(p.text)), true);
    eq("group layouts count as root layouts", routeProblems(fsOf(["app/(a)/layout.tsx", "app/(a)/page.tsx"])).filter((p) => p.level === "error").length, 0);
    // who catches errors
    const e = fsOf(["app/layout.tsx", "app/dashboard/layout.tsx", "app/dashboard/page.tsx", "app/dashboard/error.tsx"]);
    eq("page error is caught in its own folder", errorBoundaryFor(e, "/dashboard", "page"), "app/dashboard/error.tsx");
    eq("a layout error is NOT caught by the error file in its own folder", errorBoundaryFor(e, "/dashboard", { layoutIn: "app/dashboard" }), null);
    const e2 = fsOf([...e.files, "app/error.tsx"]);
    eq("it is caught one level up", errorBoundaryFor(e2, "/dashboard", { layoutIn: "app/dashboard" }), "app/error.tsx");
    const deep = fsOf(["app/layout.tsx", "app/dashboard/layout.tsx", "app/dashboard/stats/page.tsx", "app/dashboard/stats/error.tsx"]);
    eq("an error file below a layout never catches that layout", errorBoundaryFor(deep, "/dashboard/stats", { layoutIn: "app/dashboard" }), null);
    eq("but it catches its own page", errorBoundaryFor(deep, "/dashboard/stats", "page"), "app/dashboard/stats/error.tsx");
    eq("nearest not-found wins", (R([...f, "app/not-found.tsx"], "/blog") as { notFoundFile?: string }).notFoundFile, "app/blog/not-found.tsx");
    eq("no not-found file means the built-in one", (R(["app/layout.tsx", "app/page.tsx"], "/") as { notFoundFile?: string | null }).notFoundFile, null);
}
{
    const err = (files: string[]) => routeProblems(fsOf(files)).filter((p) => p.level === "error").map((p) => p.text);
    eq("page and route in one folder conflict", err(["app/layout.tsx", "app/x/page.tsx", "app/x/route.ts"]).length, 1);
    eq("page and route in different folders are fine", err(["app/layout.tsx", "app/page.tsx", "app/api/route.ts"]), []);
    eq("two groups with the same URL conflict", err(["app/layout.tsx", "app/(a)/about/page.tsx", "app/(b)/about/page.tsx"]).length, 1);
    eq("different dynamic names in one folder conflict", err(["app/layout.tsx", "app/b/[id]/page.tsx", "app/b/[slug]/page.tsx"]).length >= 1, true);
    eq("optional catch-all conflicts with the page of its parent path", err(["app/layout.tsx", "app/docs/page.tsx", "app/docs/[[...s]]/page.tsx"]).length, 1);
    eq("a slot without default is a warning", routeProblems(fsOf(["app/layout.tsx", "app/page.tsx", "app/@a/page.tsx"])).filter((p) => p.level === "warning").length, 1);
    eq("route list", listRoutes(fsOf(["app/layout.tsx", "app/page.tsx", "app/blog/[slug]/page.tsx"])).map((r) => r.url), ["/", "/blog/[slug]"]);
    eq("special files", ["page.tsx", "route.ts", "route.tsx", "not-found.tsx", "Button.tsx", "page", "layout.js"].map((f) => specialOf(f)), ["page", "route", null, "not-found", null, null, "layout"]);
    eq("segments", ["blog", "[a]", "[...a]", "[[...a]]", "(g)", "@s", "_p", "(.)x"].map((n) => parseSeg(n).kind), ["static", "dynamic", "catchall", "optional", "group", "slot", "private", "intercept"]);
}
{
    // editing the tree
    let fs = fsOf([]);
    eq("empty app", fs.folders, ["app"]);
    const a = addFolder(fs, "app", "blog");
    eq("add folder", a.fs.folders, ["app", "app/blog"]);
    eq("duplicate folder rejected", addFolder(a.fs, "app", "blog").error !== undefined, true);
    const b = addFile(a.fs, "app/blog", "page.tsx");
    eq("add file", b.fs.files, ["app/blog/page.tsx"]);
    eq("duplicate file rejected", addFile(b.fs, "app/blog", "page.tsx").error !== undefined, true);
    eq("folder that looks like a file rejected", addFolder(fs, "app", "page.tsx").error !== undefined, true);
    eq("unknown parent rejected", addFolder(fs, "app/nope", "x").error !== undefined, true);
    eq("remove a folder removes what is inside", removePath(b.fs, "app/blog").files, []);
    eq("app cannot be removed", removePath(b.fs, "app").folders.includes("app"), true);
    for (const bad of ["", "a/b", "..", "a b", "[x", "x".repeat(50)]) if (!validName(bad)) fail(`name "${bad}" should be rejected`);
    for (const good of ["blog", "[slug]", "(group)", "@slot", "_private", "[[...s]]", "Button.tsx"]) if (validName(good)) fail(`name "${good}" should be accepted`);
    const rows = treeRows(fsOf(["app/layout.tsx", "app/blog/[slug]/page.tsx"]));
    eq("tree rows: folders before files, depth", rows.map((r) => `${r.depth}${r.isDir ? "d" : "f"}:${r.name}`), ["0d:app", "1d:blog", "2d:[slug]", "3f:page.tsx", "1f:layout.tsx"]);
    fs = fsOf([]);
}

// ---------- 4. server and client boundary ----------
{
    const run = (id: string, cfg: Record<string, string>) => {
        const s = boundaryScene(id);
        return analyse(s.build({ ...defaultsOf(s.switches, s.start), ...cfg }));
    };
    eq("basics: LikeButton on the server breaks (useState and onClick)", run("basics", {}).errors.length, 2);
    eq("basics: fixed", run("basics", { "client:LikeButton": "on" }).errors, []);
    eq("basics: client bundle is just LikeButton", run("basics", { "client:LikeButton": "on" }).bundle, ["LikeButton"]);
    eq("basics: marking the page puts the database in the browser", run("basics", { "client:Page": "on", "client:LikeButton": "on" }).errors.length, 1);
    eq("pushdown: everything imported joins the bundle", run("pushdown", {}).bundle, ["Page", "Chart", "Counter"]);
    eq("pushdown: bundle size adds up", run("pushdown", {}).kb, 125);
    eq("pushdown: fixed bundle", run("pushdown", { "client:Page": "off", "client:Counter": "on" }).bundle, ["Counter"]);
    eq("serializable: function from server to client is an error", run("serializable", { save: "function" }).errors.length, 1);
    eq("serializable: string is fine", run("serializable", { save: "id" }).errors, []);
    eq("serializable: server action is fine", run("serializable", { save: "action" }).errors, []);
    eq("a function from a client parent to a client child is fine", analyse({ mods: [{ id: "A", file: "A.tsx", client: true, uses: [], kb: 1 }, { id: "B", file: "B.tsx", client: true, uses: [], kb: 1 }], edges: [{ from: "A", to: "B", props: [{ name: "f", type: "function" }] }] }).errors, []);
    eq("children: importing pulls Panel into the browser", run("children", { panel: "import" }).bundle, ["Modal", "Panel"]);
    eq("children: importing breaks (database in the browser)", run("children", { panel: "import" }).errors.length, 1);
    eq("children: as children Panel stays on the server", run("children", { panel: "children" }).bundle, ["Modal"]);
    eq("children: no errors as children", run("children", { panel: "children" }).errors, []);
    eq("scenes", BOUNDARY_SCENES.length, 4);
}

// ---------- 5. the cache ----------
{
    // the cacheLife table in the docs is the truth for the profiles
    const text = doc("01-app/03-api-reference/04-functions/cacheLife.md");
    const toSec = (s: string) => {
        const m = s.trim().match(/^(\d+) (second|minute|hour|day|week|year)s?$/);
        if (!m) throw new Error(`cannot read "${s}"`);
        return Number(m[1]) * { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, year: 31536000 }[m[2] as "second"];
    };
    let rows = 0;
    for (const line of text.split("\n")) {
        const m = line.match(/^\| `?(seconds|minutes|hours|days|weeks|max)`?\s*\|[^|]*\|([^|]*)\|([^|]*)\|([^|]*)\|/);
        if (!m) continue;
        const p = LIFE[m[1] as keyof typeof LIFE];
        const [reval, expire] = [toSec(m[3]), toSec(m[4])];
        if (p.revalidate !== reval) fail(`cacheLife ${m[1]}: revalidate ${p.revalidate}, docs say ${reval}`);
        if (p.expire !== expire) fail(`cacheLife ${m[1]}: expire ${p.expire}, docs say ${expire}`);
        rows++;
    }
    eq("cacheLife profiles read from the docs table", rows, 6);
    const o = (cfg: Record<string, string>, id: string) => {
        const s = cacheScene(id);
        const c = cacheCfgFor(s, cfg);
        return runCache(toCacheCfg(c), s.steps);
    };
    eq("no cache: every request does the work", outcomes(o({ cached: "off" }, "basics")), ["NOCACHE", "NOCACHE", "NOCACHE"]);
    eq("cached: arguments are the key", outcomes(o({ cached: "on" }, "basics")), ["MISS", "HIT", "MISS"]);
    eq("cacheLife after 2 hours (seconds, minutes, hours, days)", ["seconds", "minutes", "hours", "days"].map((l) => outcomes(o({ life: l }, "life")).join("/")), ["MISS/MISS", "MISS/MISS", "MISS/STALE", "MISS/HIT"]);
    eq("updateTag: next request is fresh", o({ tagged: "on", invalidate: "updateTag" }, "update").filter((l) => l.outcome).map((l) => [l.outcome, l.fresh]), [["MISS", true], ["MISS", true]]);
    eq("revalidateTag: next request is stale", o({ tagged: "on", invalidate: "revalidateTag" }, "update").filter((l) => l.outcome).map((l) => [l.outcome, l.fresh]), [["MISS", true], ["STALE", false]]);
    eq("no tag: the cache is not told", o({ tagged: "off", invalidate: "updateTag" }, "update").filter((l) => l.outcome).map((l) => l.outcome), ["MISS", "HIT"]);
    eq("swr sequence", outcomes(o({ tagged: "on", invalidate: "revalidateTag" }, "swr")), ["MISS", "STALE", "HIT"]);
    eq("swr: the HIT after is fresh", o({ tagged: "on", invalidate: "revalidateTag" }, "swr").filter((l) => l.outcome).at(-1)?.fresh, true);
    eq("expire: after the expire time it is a MISS", outcomes(runCache({ cached: true, life: "seconds", tagged: false, invalidate: "none" }, [{ kind: "req" }, { kind: "wait", seconds: 61 }, { kind: "req" }])), ["MISS", "MISS"]);
    eq("stale window: between revalidate and expire", outcomes(runCache({ cached: true, life: "seconds", tagged: false, invalidate: "none" }, [{ kind: "req" }, { kind: "wait", seconds: 30 }, { kind: "req" }, { kind: "req" }])), ["MISS", "STALE", "HIT"]);
    eq("time labels", [fmtSeconds(7200), fmtSeconds(86400), fmtSeconds(90), fmtSeconds(120)], ["2 hours", "1 day", "90 s", "2 min"]);
    eq("cache scenes", CACHE_SCENES.length, 4);
}

// ---------- 6. every mission: solvable, not solved at the start, wrong tries rejected ----------
let solved = 0;
let wrongs = 0;
const ids = new Set<string>();
const kinds: Record<string, number> = {};
for (const m of missions) {
    const label = m.id;
    if (ids.has(m.id)) fail(`${label}: duplicate id`);
    ids.add(m.id);
    kinds[m.lab.kind] = (kinds[m.lab.kind] ?? 0) + 1;
    if (m.world < 0 || m.world >= WORLDS.length) fail(`${label}: bad world`);
    if (new Set(m.quiz.options).size !== 3) fail(`${label}: the quiz needs 3 different options`);
    if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(`${label}: bad quiz answer`);
    for (const f of ["story", "goal", "hint", "learned", "title", "icon"] as const) if (!String(m[f]).trim()) fail(`${label}: empty ${f}`);
    if (m.doc) {
        if (!existsSync(join(DOCS, m.doc))) fail(`${label}: the doc file ${m.doc} does not exist`);
    } else if (m.world >= 3) fail(`${label}: a Next.js mission must cite its doc file`);
    const lab = m.lab;
    if (lab.kind === "render") {
        const s = sceneById(lab.scene);
        const go = (a: { cfg: Record<string, string>; events: string[] }) => {
            const r = sim(lab.scene, a.cfg, a.events);
            return lab.check(r.mount, r.history);
        };
        if (!go(lab.solution)) fail(`${label}: the solution does not solve it`);
        else solved++;
        if (go({ cfg: {}, events: [] })) fail(`${label}: solved at the start, with no events`);
        const evs = s.build(sceneDefaults(s)).events.map((e) => e.id);
        if (s.switches.length && !lab.onlyEvents) {
            for (const e of evs) if (go({ cfg: {}, events: [e] })) fail(`${label}: solved by only pressing ${e}`);
            if (evs.length && go({ cfg: {}, events: evs })) fail(`${label}: solved by pressing everything on the default switches`);
        }
        if (lab.onlyEvents && s.switches.length === 0 && go({ cfg: {}, events: [] })) fail(`${label}: solved with no events`);
        for (const w of lab.wrong) {
            wrongs++;
            if (go(w)) fail(`${label}: a wrong try passes: ${JSON.stringify(w)}`);
        }
        for (const sw of s.switches) if (new Set(sw.options.map((o) => o.value)).size !== sw.options.length) fail(`${label}: switch ${sw.id} has repeated options`);
    } else if (lab.kind === "list") {
        if (!lab.check(simulateList(lab.solution.mode, lab.solution.events))) fail(`${label}: the solution does not solve it`);
        else solved++;
        if (lab.check([])) fail(`${label}: solved at the start`);
        for (const mode of ["index", "id", "random"] as const) {
            if (mode !== lab.solution.mode && lab.check(simulateList(mode, lab.solution.events))) fail(`${label}: key mode ${mode} also solves it`);
        }
        for (const w of lab.wrong) {
            wrongs++;
            if (lab.check(simulateList(w.mode, w.events))) fail(`${label}: a wrong try passes: ${JSON.stringify(w)}`);
        }
    } else if (lab.kind === "batch") {
        const results = lab.choices.map((c) => runBatch(lab.start, c.ops));
        const good = results.filter((r) => r === lab.target).length;
        if (good < 1) fail(`${label}: no choice reaches the target`);
        else solved++;
        if (lab.start === lab.target) fail(`${label}: solved at the start`);
        if (good === lab.choices.length) fail(`${label}: every choice is right`);
        wrongs += lab.choices.length - good;
        // the code text shows as many calls as the ops
        lab.choices.forEach((c, i) => {
            const calls = (c.code.match(/setScore\(/g) ?? []).length;
            if (calls !== c.ops.length) fail(`${label}: choice ${i} shows ${calls} calls but models ${c.ops.length}`);
        });
    } else if (lab.kind === "fix") {
        const n = (lab.code.match(/⟦\d+⟧/g) ?? []).length;
        if (n !== lab.blanks.length) fail(`${label}: ${n} gaps in the code, ${lab.blanks.length} blanks`);
        const right = lab.blanks.map((b) => b.answer);
        const check = (pick: number[]) => pick.length === lab.blanks.length && pick.every((p, i) => p === lab.blanks[i].answer);
        if (!check(right)) fail(`${label}: the answers do not solve it`);
        else solved++;
        if (check(lab.blanks.map(() => -1))) fail(`${label}: solved with nothing chosen`);
        lab.blanks.forEach((b, i) => {
            if (new Set(b.options).size !== b.options.length) fail(`${label}: gap ${i} has repeated options`);
            if (b.options.length < 3) fail(`${label}: gap ${i} needs 3 or more options`);
            if (b.answer < 0 || b.answer >= b.options.length) fail(`${label}: gap ${i} has a bad answer`);
            b.options.forEach((_, j) => {
                if (j === b.answer) return;
                wrongs++;
                const p = [...right];
                p[i] = j;
                if (check(p)) fail(`${label}: gap ${i} option ${j} passes`);
            });
        });
        if (lab.blanks.some((b) => b.answer !== 0) === false && lab.blanks.length > 0) {
            // answers are first in the source; the screen shuffles them (checked in the component through shuffleOptions)
        }
    } else if (lab.kind === "pick") {
        const ok = (sel: number[]) => sel.length === lab.correct.length && sel.every((x) => lab.correct.includes(x));
        if (!ok(lab.correct)) fail(`${label}: the answer does not solve it`);
        else solved++;
        if (ok([])) fail(`${label}: solved with nothing picked`);
        const all = lab.options.map((_, i) => i);
        if (ok(all)) fail(`${label}: picking everything passes`);
        for (const i of all) {
            wrongs++;
            const flipped = lab.correct.includes(i) ? lab.correct.filter((x) => x !== i) : [...lab.correct, i];
            if (ok(flipped)) fail(`${label}: flipping option ${i} still passes`);
        }
        if (new Set(lab.options).size !== lab.options.length) fail(`${label}: repeated options`);
    } else if (lab.kind === "files") {
        const apply = (a: { files: string[]; folders?: string[] }) => fsOf([...lab.start.files, ...a.files], [...lab.start.folders, ...(a.folders ?? [])]);
        const v = lab.check(apply(lab.solution));
        if (!v.ok) fail(`${label}: the solution does not solve it: ${v.text}`);
        else solved++;
        if (lab.check(lab.start).ok) fail(`${label}: solved at the start`);
        for (const w of lab.wrong) {
            wrongs++;
            if (lab.check(apply(w)).ok) fail(`${label}: a wrong try passes: ${JSON.stringify(w)}`);
        }
        const sol = apply(lab.solution);
        for (const f of lab.solution.files) if (!sol.files.includes(f)) fail(`${label}: solution file ${f} vanished`);
        // no solution file may add a needless extra: removing any one must break it
        for (const f of lab.solution.files) {
            if (lab.start.files.includes(f)) continue;
            const less = fsOf(sol.files.filter((x) => x !== f), sol.folders);
            if (lab.check(less).ok) fail(`${label}: the solution file ${f} is not needed`);
        }
    } else if (lab.kind === "boundary") {
        const s = boundaryScene(lab.scene);
        const go = (cfg: Record<string, string>) => lab.check(analyse(s.build({ ...defaultsOf(s.switches, s.start), ...cfg })));
        if (!go(lab.solution)) fail(`${label}: the solution does not solve it`);
        else solved++;
        if (go({})) fail(`${label}: solved at the start`);
        for (const w of lab.wrong) {
            wrongs++;
            if (go(w)) fail(`${label}: a wrong try passes: ${JSON.stringify(w)}`);
        }
    } else if (lab.kind === "cache") {
        const s = cacheScene(lab.scene);
        const go = (cfg: Record<string, string>) => lab.check(runCache(toCacheCfg(cacheCfgFor(s, cfg)), s.steps));
        if (!go(lab.solution)) fail(`${label}: the solution does not solve it`);
        else solved++;
        if (go({})) fail(`${label}: solved at the start`);
        for (const w of lab.wrong) {
            wrongs++;
            if (go(w)) fail(`${label}: a wrong try passes: ${JSON.stringify(w)}`);
        }
    }
}
eq("every mission has a world", WORLDS.every((_, w) => missions.some((m) => m.world === w)), true);
eq("worlds come in order", missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world), true);
eq("worldStart", WORLDS.map((_, w) => worldStart(w)).every((i, w) => missions[i].world === w && (i === 0 || missions[i - 1].world < w)), true);
eq("ranks are in order and end with the top rank", [RANKS.every((r, i) => i === 0 || r.from > RANKS[i - 1].from), rankFor(missions.length, missions.length).title, rankFor(0, missions.length).title], [true, "Next.js Master", "Newcomer"]);
if (RANKS[RANKS.length - 1].from >= missions.length) fail("the last rank is out of reach");
if (missions.length < 34 || missions.length > 40) fail(`expected about 35 missions, got ${missions.length}`);
// the quiz answers are spread around
const spread = new Set(missions.map((m) => m.quiz.answer));
if (spread.size < 3) fail("the quiz answer is always in the same place");

// ---------- 7. the practice quiz and the cheat sheet ----------
{
    const seen = new Set<string>();
    for (const q of QUIZ) {
        if (seen.has(q.id)) fail(`${q.id}: duplicate id`);
        seen.add(q.id);
        const a = Array.isArray(q.answer) ? q.answer : [q.answer];
        if (new Set(q.options).size !== q.options.length || q.options.length < 3) fail(`${q.id}: options`);
        if (!a.length || a.some((x) => x < 0 || x >= q.options.length) || new Set(a).size !== a.length) fail(`${q.id}: bad answer`);
        if (!q.why.trim()) fail(`${q.id}: no explanation`);
    }
    QUESTIONS.forEach((r, i) => {
        const o = QUIZ[i];
        const right = (Array.isArray(r.answer) ? r.answer : [r.answer]).map((x) => r.options[x]).sort();
        const was = (Array.isArray(o.answer) ? o.answer : [o.answer]).map((x) => o.options[x]).sort();
        if (JSON.stringify(right) !== JSON.stringify(was)) fail(`${o.id}: shuffling changed the right answer`);
    });
    const firsts = new Set(QUESTIONS.filter((q) => !Array.isArray(q.answer)).map((q) => q.answer));
    if (firsts.size < 3) fail("quiz answers are not spread out");
    if (QUIZ.length < 24) fail("quiz is short");
    eq("cheat sheet has content", CHEAT_SHEET.every((s) => s.items.length >= 4 && s.items.every((i) => i.code && i.text)), true);
}

// ---------- 8. the claims we teach, checked against the shipped Next.js docs ----------
{
    const claims: [string, string, RegExp][] = [
        ["middleware is now proxy", "01-app/01-getting-started/16-proxy.md", /Middleware is now called Proxy/],
        ["proxy file name", "01-app/01-getting-started/16-proxy.md", /Create a `proxy\.ts`/],
        ["proxy matcher syntax", "01-app/01-getting-started/16-proxy.md", /matcher: '\/about\/:path\*'/],
        ["sync params removed", "01-app/02-guides/upgrading/version-16.md", /synchronous access is fully removed/],
        ["params is a Promise", "01-app/01-getting-started/03-layouts-and-pages.md", /params: Promise<\{ slug: string \}>/],
        ["searchParams opts in to dynamic", "01-app/01-getting-started/03-layouts-and-pages.md", /opts your page into \[\*\*dynamic rendering\*\*\]/],
        ["use cache needs cacheComponents", "01-app/03-api-reference/01-directives/use-cache.md", /`use cache` is a Cache Components feature/],
        ["args are in the cache key", "01-app/03-api-reference/01-directives/use-cache.md", /Serializable arguments/],
        ["updateTag only in Server Actions", "01-app/03-api-reference/04-functions/updateTag.md", /can \*\*only\*\* be called from within \[Server Actions\]/],
        ["updateTag is read-your-own-writes", "01-app/03-api-reference/04-functions/updateTag.md", /read-your-own-writes/],
        ["revalidateTag is stale-while-revalidate", "01-app/01-getting-started/09-revalidating.md", /stale-while-revalidate/],
        ["revalidateTag takes a profile", "01-app/01-getting-started/09-revalidating.md", /revalidateTag\('user', 'max'\)/],
        ["error is a client component", "01-app/03-api-reference/03-file-conventions/error.md", /Error boundaries must be Client Components/],
        ["error does not wrap its own layout", "01-app/03-api-reference/03-file-conventions/error.md", /does \*\*not\*\* wrap the `layout\.js` or `template\.js` above it/],
        ["hierarchy order", "01-app/01-getting-started/02-project-structure.md", /`layout\.js`\n- `template\.js`\n- `error\.js` \(React error boundary\)\n- `loading\.js` \(React suspense boundary\)\n- `not-found\.js`/],
        ["route handler cannot share page", "01-app/01-getting-started/15-route-handlers.md", /There \*\*cannot\*\* be a `route\.js` file at the same route as `page\.js`/],
        ["route groups leave the URL", "01-app/03-api-reference/03-file-conventions/route-groups.md", /should \*\*not be included\*\* in the route's URL path/],
        ["slots are not URL segments", "01-app/03-api-reference/03-file-conventions/parallel-routes.md", /slots are \*\*not\*\* route segments and do not affect the URL structure/],
        ["optional catch-all", "01-app/03-api-reference/03-file-conventions/dynamic-routes.md", /\[\[\.\.\.folderName\]\]/],
        ["private folders", "01-app/01-getting-started/02-project-structure.md", /prefixing a folder with an underscore: `_folderName`/],
        ["function props are not serializable", "01-app/03-api-reference/01-directives/use-client.md", /Function is not serializable/],
        ["children pattern", "01-app/01-getting-started/05-server-and-client-components.md", /use `children` to create a _slot_/],
        ["Server Actions use POST", "01-app/01-getting-started/07-mutating-data.md", /actions use the `POST` method/],
        ["Server Actions need auth checks", "01-app/01-getting-started/07-mutating-data.md", /Always verify authentication and authorization inside every Server Function/],
        ["metadata only in Server Components", "01-app/03-api-reference/04-functions/generate-metadata.md", /only supported in Server Components/],
        ["static export: Server Actions unsupported", "01-app/02-guides/static-exports.md", /Server Actions\]\(\/docs\/app\/getting-started\/mutating-data\)/],
        ["static export: Proxy unsupported", "01-app/02-guides/static-exports.md", /\[Proxy\]\(\/docs\/app\/api-reference\/file-conventions\/proxy\)/],
        ["static export: dynamic needs generateStaticParams", "01-app/02-guides/static-exports.md", /without `generateStaticParams\(\)`/],
        ["static export: Server Components run at build", "01-app/02-guides/static-exports.md", /will run during the build/],
    ];
    for (const [what, file, re] of claims) if (!re.test(doc(file))) fail(`docs no longer say: ${what} (${file})`);
    eq("claims checked", claims.length, 29);
    // the static-export unsupported list sits under the "Unsupported Features" heading
    const un = doc("01-app/02-guides/static-exports.md").split("## Unsupported Features")[1] ?? "";
    for (const w of ["Cookies", "Server Actions", "Proxy", "Route Handlers"]) if (!un.includes(w)) fail(`static export unsupported list lost ${w}`);
}

// ---------- 9. hygiene ----------
{
    const root = join(process.cwd(), "app/playground");
    const bad = /^(layout|page|template|loading|error|not-found|route|default|head|middleware|instrumentation)\.(t|j)sx?$/;
    const folders = [join(root, "next-lab"), join(root, "components/nextlab")];
    for (const dir of folders) {
        if (!existsSync(dir)) continue;
        for (const f of readdirSync(dir)) {
            if (bad.test(f) && !(f === "page.tsx" && dir.endsWith("next-lab"))) fail(`${dir}/${f} has a name that Next.js treats as special`);
            if (!/^[\w.-]+$/.test(f)) fail(`odd file name ${f}`);
        }
    }
}

if (failures) {
    console.log(`\n${failures} failure(s)`);
    process.exit(1);
}
console.log(
    `all good: ${solved} of ${missions.length} missions in ${WORLDS.length} worlds (${Object.entries(kinds).map(([k, v]) => `${v} ${k}`).join(", ")}) are solvable and none is solved at the start, ${wrongs} wrong tries rejected, ` +
        `${SCENES.length} render scenes, ${QUIZ.length} quiz questions, ${29} doc claims checked against Next.js 16 docs, cacheLife table matches the docs`,
);
