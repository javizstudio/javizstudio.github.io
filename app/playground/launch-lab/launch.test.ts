// Run: npx tsx app/playground/launch-lab/launch.test.ts
// Every mission is solved through the real simulator. Wrong answers must be rejected. The signing code is compared with node:crypto.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { analyzeHandler, findSecretKey, keyRole, legacyKey, parseWrangler, stripComments } from "./analyze";
import { CUSTOM_DOMAIN, PAGES_PROJECT, PROJECT_REF, SUPABASE_URL, UID, WEBHOOK_PATH, WORKER_URL } from "./consts";
import { constantTimeEqual, hmacHex, sha256, toBase64, toHex, utf8 } from "./hmac";
import { LaunchHost, addDomain, confirmDns, setAnalytics } from "./host";
import { attackForged, attackTampered, lsApi, lsCheckout, lsCreateApiKey, lsCreateProduct, lsCreateWebhook, lsPublish, lsRefund, lsResend, lsSetTestMode, toLsJson, validateWebhook } from "./lemon";
import { hostAt, missions, prepareMission, runSteps, solveMission, WORLDS, type Mission, type Step } from "./missions";
import { ALICE, ANON, BOB, SERVICE, probe } from "./probes";
import { LaunchShell } from "./shell";
import { applyMigration, classifyExpr, emptyDb, insertRow, parsePolicy, restCall, splitSql, upsertRow } from "./sql";
import { sbCreateProject, sbRotateSecret, sbSignIn, tryOpen } from "./supabase";
import { AUTH_TS, ENTITLEMENT_TS, PROGRESS_TS, SQL_ENTITLEMENTS, SQL_PAID, SQL_PROGRESS, SQL_RLS_ENABLE, SQL_READ_POLICY, SQL_UNIQUE_ORDER, SQL_WRITE_POLICIES, checkoutTs, handlerSource, supabaseTsWithLiteral, wranglerJsonc } from "./templates";

let failed = 0;
let checks = 0;
const ok = (cond: unknown, msg: string) => {
    checks++;
    if (!cond) {
        failed++;
        console.log(`✗ ${msg}`);
    }
};

// ---------------------------------------------------------------- 1. HMAC against node:crypto
const samples: [string, string][] = [
    ["k", "m"],
    ["", ""],
    ["launch-lab-signing-secret-1", '{"meta":{"event_name":"order_created"},"data":{"id":"1001"}}'],
    ["secret", "x".repeat(55)],
    ["secret", "x".repeat(56)],
    ["secret", "y".repeat(64)],
    ["s".repeat(100), "héllo ✓ ångström".repeat(30)],
    ["abc", "a".repeat(5000)],
];
let hmacCases = 0;
for (const [secret, body] of samples) {
    ok(hmacHex(secret, body) === createHmac("sha256", secret).update(body).digest("hex"), `HMAC differs from node:crypto for secret ${secret.length} bytes, body ${body.length} chars`);
    ok(toHex(sha256(utf8(body))) === createHash("sha256").update(body).digest("hex"), "SHA-256 differs from node:crypto");
    ok(toBase64(utf8(body)) === Buffer.from(body).toString("base64"), "base64 differs from Buffer");
    hmacCases++;
}
{
    const body = '{"a":1}';
    const good = createHmac("sha256", "s3cret").update(body).digest("hex");
    const tampered = createHmac("sha256", "s3cret").update('{"a":2}').digest("hex");
    ok(constantTimeEqual(good, good), "equal strings must match");
    ok(!constantTimeEqual(good, tampered), "a tampered body's signature must not match");
    ok(!constantTimeEqual(good, good.slice(0, -1)), "different lengths never match");
    ok(timingSafeEqual(Buffer.from(good), Buffer.from(good)) === constantTimeEqual(good, good), "constantTimeEqual agrees with node timingSafeEqual");
    ok(hmacHex("s3cret", '{"a":2}') === tampered, "HMAC of the tampered body equals node's value");
    ok(hmacHex("s3cret", body) !== hmacHex("s3cret", '{"a": 1}'), "one space changes the signature");
}

// ---------------------------------------------------------------- 2. what Lemon Squeezy sends
{
    const h = new LaunchHost();
    const sh = new LaunchShell(h);
    for (let i = 0; i <= 23; i++) solveMission(h, sh, missions[i]);
    const wh = h.ls.webhooks[0];
    const res = lsCheckout(h, "alice@example.com");
    ok(res.ok && res.deliveries?.length === 1, "checkout makes one delivery");
    const d = res.deliveries![0];
    ok(d.signature === createHmac("sha256", wh.secret).update(d.body).digest("hex"), "delivery signature equals node HMAC of the raw body");
    ok(JSON.stringify(JSON.parse(d.body)) !== d.body, "re-writing the JSON changes the bytes (\\/ and \\uXXXX)");
    ok(d.body.includes("\\/") && d.body.includes("\\u00fc"), "payload is escaped like PHP JSON");
    ok(createHmac("sha256", wh.secret).update(JSON.stringify(JSON.parse(d.body))).digest("hex") !== d.signature, "signature of the re-written JSON differs");
    ok(JSON.parse(d.body).meta.custom_data.user_id === UID.alice, "meta.custom_data.user_id carries the player id");
    ok(JSON.parse(d.body).meta.event_name === "order_created" && JSON.parse(d.body).data.type === "orders", "payload has meta.event_name and data.type");
    ok(d.attempts.length === 3 && d.attempts.every((a) => a.status !== 200), "a failing endpoint gets 3 attempts (first, +5 s, +25 s)");
    ok(toLsJson({ u: "a/b", n: "é" }) === '{"u":"a\\/b","n":"\\u00e9"}', "toLsJson escapes slash and non-ASCII");
}

// ---------------------------------------------------------------- 3. SQL and RLS
{
    const e = (t: string) => classifyExpr(t);
    ok(e("auth.uid() = user_id").kind === "owner", "auth.uid() = user_id is owner");
    ok(e("(select auth.uid()) = user_id").kind === "owner", "(select auth.uid()) = user_id is owner");
    ok(e("user_id = (select auth.uid())").kind === "owner", "user_id = (select auth.uid()) is owner");
    ok(e("((select auth.uid()) = user_id)").kind === "owner", "extra parentheses are fine");
    ok(e("true").kind === "true" && e("(true)").kind === "true", "true");
    ok(e("auth.uid() is not null").kind === "authenticated", "is not null");
    ok(e("user_id = 'abc'").kind === "other", "a literal id is not an owner check");
    ok(e("exists (select 1 from public.entitlements e where e.user_id = (select auth.uid()) and e.status = 'active')").kind === "entitled", "entitlement exists-check");
    ok((e("exists (select 1 from entitlements e where e.user_id = auth.uid())") as { activeOnly: boolean }).activeOnly === false, "no status filter is noticed");
    const bad1 = parsePolicy('create policy "x" on t for insert to authenticated using (true)');
    ok("error" in bad1 && bad1.error === "only WITH CHECK expression allowed for INSERT", "insert policy with USING is an error");
    const bad2 = parsePolicy('create policy "x" on t for select to authenticated with check (true)');
    ok("error" in bad2 && bad2.error === "only USING expression allowed for SELECT, DELETE", "select policy with WITH CHECK is an error");
    const good = parsePolicy('create policy "x" on public.t for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)');
    ok("policy" in good && good.policy.command === "update" && good.policy.roles[0] === "authenticated" && good.policy.check?.kind === "owner", "update policy parses");
    ok(splitSql("select 1; -- note ;\n select 2 /* ; */;").length === 2, "splitSql ignores ; in comments");
    const m1 = applyMigration(emptyDb(), SQL_PROGRESS);
    ok(m1.ok && m1.db.tables.progress.uniques.some((u) => u.join() === "user_id,game") && m1.db.tables.progress.uniques.some((u) => u.join() === "id"), "progress table: unique (user_id, game) and primary key");
    ok(!applyMigration(emptyDb(), "alter table public.nope enable row level security;").ok, "unknown table is an error");
    const m2 = applyMigration(emptyDb(), "create table t (a uuid, b strng);");
    ok(!m2.ok && m2.error === 'type "strng" does not exist', "typo in a type");
    ok(!applyMigration(emptyDb(), "selct 1;").ok, "syntax error");
    const twice = m1.ok ? applyMigration(m1.db, SQL_PROGRESS) : null;
    ok(twice !== null && !twice.ok && twice.error === 'relation "progress" already exists', "create table twice");
    // Postgres runs a migration all or nothing
    const half = m1.ok ? applyMigration(m1.db, "alter table public.progress enable row level security; alter table public.zzz enable row level security;") : null;
    ok(half !== null && !half.ok && m1.ok && m1.db.tables.progress.rls === false, "a failed migration changes nothing");

    // a truth table, worked out by hand from the Supabase docs
    const full = [SQL_PROGRESS, SQL_RLS_ENABLE, SQL_READ_POLICY, SQL_WRITE_POLICIES];
    let db = emptyDb();
    for (const sql of full) {
        const r = applyMigration(db, sql);
        if (r.ok) db = r.db;
        else ok(false, `good migration failed: ${r.error}`);
    }
    insertRow(db, "progress", { user_id: UID.alice, game: "math", data: { level: 3 } }, SERVICE);
    insertRow(db, "progress", { user_id: UID.bob, game: "math", data: { level: 7 } }, SERVICE);
    const rows = (who: typeof ALICE) => (restCall(db, { method: "GET", table: "progress", query: { select: "*" }, actor: who }).body as { user_id: string }[]).map((r) => r.user_id);
    ok(rows(ALICE).join() === UID.alice, "alice reads only alice");
    ok(rows(BOB).join() === UID.bob, "bob reads only bob");
    ok(rows(ANON).length === 0, "anon reads nothing");
    ok(rows(SERVICE).length === 2, "the secret key bypasses RLS");
    const evil = restCall(db, { method: "POST", table: "progress", query: {}, body: { user_id: UID.bob, game: "x", data: {} }, actor: ALICE });
    ok(evil.status === 403 && (evil.body as { code: string }).code === "42501" && /row-level security policy for table "progress"/.test((evil.body as { message: string }).message), "alice cannot insert for bob (403, 42501)");
    ok(restCall(db, { method: "POST", table: "progress", query: {}, body: { game: "x", data: {} }, actor: ALICE }).status === 201, "default auth.uid() fills user_id");
    ok(restCall(db, { method: "POST", table: "progress", query: {}, body: { game: "x", data: {} }, actor: ALICE }).status === 409, "unique (user_id, game) gives 409");
    ok(restCall(db, { method: "GET", table: "progress", query: {}, actor: ANON }).status === 200, "anon select is 200 with no rows");
    ok(restCall(db, { method: "GET", table: "nope", query: {}, actor: ANON }).status === 404, "unknown table is 404");
    // RLS on, no policy: nothing
    const lonely = applyMigration(emptyDb(), SQL_PROGRESS);
    if (lonely.ok) {
        const l2 = applyMigration(lonely.db, SQL_RLS_ENABLE);
        if (l2.ok) {
            insertRow(l2.db, "progress", { user_id: UID.alice, game: "g", data: {} }, SERVICE);
            ok((restCall(l2.db, { method: "GET", table: "progress", query: {}, actor: ALICE }).body as unknown[]).length === 0, "RLS on without a policy hides every row, even from the owner");
        }
    }
    // upsert needs a unique key
    const up = upsertRow(db, "progress", { game: "x", data: { level: 2 } }, { onConflict: "user_id,game" }, ALICE);
    ok(!("error" in up) && up.created === false, "upsert on (user_id, game) updates the existing row");
    const up2 = upsertRow(db, "progress", { game: "x" }, { onConflict: "game" }, ALICE);
    ok("error" in up2 && up2.error.code === "42P10", "upsert on a column without a unique key is 42P10");
}

// ---------------------------------------------------------------- 4. analyzers
{
    const wr = parseWrangler('{ // note\n "name": "a", "main": "x.ts", "vars": { "A": "1", }, }');
    ok(wr.ok && wr.name === "a" && wr.vars.A === "1", "wrangler.jsonc with comments and trailing commas parses");
    ok(!parseWrangler("{ name: ").ok, "broken wrangler.jsonc is an error");
    ok(stripComments('const u = "https://x.dev"; // gone').includes("https://x.dev") && !stripComments("a // b").includes("b"), "stripComments keeps URLs in strings");
    ok(keyRole("sb_publishable_abc") === "anon" && keyRole("sb_secret_abc") === "service_role" && keyRole("nonsense") === null, "key roles from prefixes");
    ok(keyRole(legacyKey("service_role", "r")) === "service_role" && keyRole(legacyKey("anon", "r")) === "anon", "legacy JWT keys decode to their role");
    ok(findSecretKey(`x ${legacyKey("service_role", "r")} y`) !== null && findSecretKey(`x ${legacyKey("anon", "r")} y`) === null, "findSecretKey finds service_role JWTs only");
    const raw = analyzeHandler(handlerSource({ stage: "raw" }));
    ok(raw.verifies && !raw.parseBeforeVerify && raw.readsRawBody && raw.hex && raw.insecureCompare && !raw.constantTime, "raw handler: verifies, uses ===");
    const broken = analyzeHandler(handlerSource({ stage: "broken" }));
    ok(broken.parseBeforeVerify && broken.readsJsonFromRequest && !broken.readsRawBody, "broken handler: parses first");
    const safe = analyzeHandler(handlerSource({ stage: "safe", idempotent: true, testMode: true, refund: true }));
    ok(safe.constantTime && !safe.insecureCompare && safe.idempotent === "upsert" && safe.checksTestMode && safe.handlesRefund && safe.readsCustomUserId && safe.supabaseKeyEnv === "SUPABASE_SECRET_KEY", "safe handler facts");
    ok(analyzeHandler(handlerSource({ stage: "stub" })).handlesOrderCreated === false, "stub handler does nothing yet");
}

// ---------------------------------------------------------------- 5. the shell
{
    const h = new LaunchHost();
    const sh = new LaunchShell(h);
    const text = (cmd: string) => sh.exec(cmd).lines.map((l) => l.text).join("\n");
    ok(/not logged in/i.test(text("npx wrangler pages project create x")), "wrangler asks you to log in first");
    ok(/command not found/.test(text("docker ps")) && /help/.test(text("docker ps")), "unknown command gives a helpful error");
    ok(/Unknown argument/.test(text("npx wrangler frobnicate")), "unknown wrangler command");
    ok(/Successfully logged in/.test(text("npx wrangler login")), "login works");
    ok(/Must specify a project name/.test(text("npx wrangler pages deploy out")), "deploy without --project-name");
    ok(/Project not found/.test(text("npx wrangler pages deploy out --project-name nope")), "deploy to a missing project");
    text("npx wrangler pages project create javiz-games --production-branch main");
    ok(/ENOENT/.test(text("npx wrangler pages deploy out --project-name javiz-games")), "deploy before build says no such folder");
    ok(/entry-point file at "src\/index.ts" was not found/.test(text("npx wrangler deploy")), "the entry-point error names the file");
    // secret prompt is hidden
    h.write("wrangler.jsonc", wranglerJsonc({}));
    text("npx wrangler deploy");
    const prompt = text("npx wrangler secret put TOKEN");
    ok(/Enter a secret value/.test(prompt) && sh.pending !== null, "secret put asks for the value");
    const typed = sh.exec("hunter2");
    ok(typed.echo === "***" && h.cf.secrets.TOKEN === "hunter2" && /Uploaded secret TOKEN/.test(typed.lines.map((l) => l.text).join("")), "the typed secret is masked and stored");
    ok(!/hunter2/.test(text("npx wrangler secret list")) && /"name": "TOKEN"/.test(text("npx wrangler secret list")), "secret list shows names, never values");
    text("echo x | npx wrangler secret put B");
    ok(h.cf.secrets.B === "x", "piped secret value is stored");
    ok(/Could not resolve host: example.org/.test(text("curl https://example.org")), "curl to an unknown host");
    ok(/Pushing to the local database/.test(text("npx supabase db push")), "db push without --remote targets the local database");
    ok(/logged in/.test(text("npx supabase db push --remote")), "db push --remote needs login and link");
    ok(/Accept: application\/vnd.api\+json/.test(text("curl https://api.lemonsqueezy.com/v1/products")), "Lemon Squeezy API needs the Accept header");
    const hh = new LaunchHost();
    const key = lsCreateApiKey(hh);
    const sh2 = new LaunchShell(hh);
    const api = (k: string) => sh2.exec(`curl https://api.lemonsqueezy.com/v1/products -H 'Accept: application/vnd.api+json' -H 'Content-Type: application/vnd.api+json' -H 'Authorization: Bearer ${k}'`).lines.map((l) => l.text).join("\n");
    ok(/"Unauthenticated."/.test(api("wrong")) && /"jsonapi"/.test(api("wrong")), "wrong API key gives the JSON:API errors array");
    ok(/"data":\[\]/.test(api(key)), "right API key lists products");
    ok(/\(HTTP 401\)/.test(api("wrong")), "non-2xx statuses are shown");
    ok((lsApi(hh, { method: "GET", path: "/v1/products", headers: { accept: "application/vnd.api+json", authorization: key }, body: "" }) as { status: number }).status === 401, "Authorization without the word Bearer is rejected");
    // grep finds a leaked key in the build
    const g = hostAt(13);
    g.shell.exec("npm run build");
    g.host.write("app/lib/supabase.ts", supabaseTsWithLiteral(g.host.sb.project!.keys.secret, g.host.sb.project!.url));
    g.shell.exec("npm run build");
    ok(/sb_secret_/.test(g.shell.exec("grep -r sb_secret out").lines.map((l) => l.text).join("\n")), "grep -r finds the leaked key in out/");
    ok(/no matches/.test(g.shell.exec("grep -r zzzzzz out").lines.map((l) => l.text).join("")), "grep with no hit says so");
    // Next.js inlines NEXT_PUBLIC_ values only
    const nb = new LaunchHost();
    nb.write(".env", "NEXT_PUBLIC_A=visible\nSECRET_B=hidden\n");
    nb.write("app/lib/x.ts", "export const a = process.env.NEXT_PUBLIC_A; export const b = process.env.SECRET_B;");
    new LaunchShell(nb).exec("npm run build");
    ok(nb.files["out/_next/static/chunks/app.js"].includes('"visible"') && !nb.files["out/_next/static/chunks/app.js"].includes("hidden"), "only NEXT_PUBLIC_ variables reach the bundle");
}

// ---------------------------------------------------------------- 6. mission shape
const ids = new Set<string>();
for (const m of missions) {
    ok(!ids.has(m.id), `duplicate mission id ${m.id}`);
    ids.add(m.id);
    ok(m.quiz.options.length === 3 && new Set(m.quiz.options).size === 3 && m.quiz.answer >= 0 && m.quiz.answer < 3, `quiz of ${m.id} needs 3 distinct options and a valid answer`);
    ok(m.story.length > 40 && m.goal.length > 10 && m.learned.length > 20 && m.title.length > 2, `${m.id} has story, goal, learned and title`);
    ok(m.world >= 0 && m.world < WORLDS.length, `${m.id} has a valid world`);
    ok(!new RegExp(["tpi", "cap"].join(""), "i").test(JSON.stringify(m)) && !/\r/.test(JSON.stringify(m)), `${m.id} has no forbidden text`);
    ok(!/—/.test(m.story + m.goal + m.learned), `${m.id} avoids em-dashes`);
}
ok(new Set(missions.map((m) => m.quiz.answer)).size === 3, "quiz answers are spread over all three slots");
ok(WORLDS.every((_, w) => missions.some((m) => m.world === w)), "every world has missions");

// ---------------------------------------------------------------- 7. every mission, straight through
const seq = new LaunchHost();
const seqShell = new LaunchShell(seq);
let notSolvedAtStart = 0;
let solvedByStar = 0;
for (const [i, m] of missions.entries()) {
    prepareMission(seq, seqShell, m);
    if (!m.check(seq)) notSolvedAtStart++;
    else ok(false, `mission ${i + 1} ${m.id} is already solved when it starts`);
    const last = runSteps(seq, seqShell, m);
    if (m.check(seq, last)) solvedByStar++;
    else ok(false, `mission ${i + 1} ${m.id}: its solution does not solve it`);
    const hint = typeof m.hint === "function" ? m.hint(seq) : m.hint;
    ok(hint.length > 5, `${m.id} has a hint`);
}

// ---------------------------------------------------------------- 8. jumping to a world rebuilds the right state
let jumps = 0;
for (let i = 0; i < missions.length; i++) {
    const { host, shell } = hostAt(i);
    prepareMission(host, shell, missions[i]);
    ok(!missions[i].check(host), `after a jump, mission ${i + 1} ${missions[i].id} must not be solved yet`);
    ok(solveMission(host, shell, missions[i]) === true, `after a jump, mission ${i + 1} ${missions[i].id} must be solvable`);
    jumps++;
}

// "Do it for me" buttons do their part of the solution: the steps they do not cover must finish the job
let fixes = 0;
for (const [i, m] of missions.entries()) {
    if (!m.fix) continue;
    const { host, shell } = hostAt(i);
    prepareMission(host, shell, m);
    m.fix.apply(host, shell);
    fixes++;
    let last;
    for (const s of m.solve.slice(m.fix.covers ?? 1)) {
        if (typeof s === "string") last = shell.exec(s);
        else s(host, shell);
    }
    ok(m.check(host, last), `${m.id}: the "do it for me" button plus the remaining steps does not solve it`);
}

// ---------------------------------------------------------------- 9. wrong answers
type Wrong = { at: string; name: string; steps: Step[] };
const file = (path: string, text: string): Step => (h) => h.write(path, text);
const mig = (name: string, sql: string): Step => (h, sh) => {
    sh.exec(`npx supabase migration new ${name}`);
    const f = Object.keys(h.files).filter((x) => /^supabase\/migrations\//.test(x)).sort().slice(-1)[0];
    h.write(f, sql);
};
const PUSH = "npx supabase db push --remote";
const DEPLOY = "npx wrangler deploy";
const OUT = `npx wrangler pages deploy out --project-name ${PAGES_PROJECT} --branch main`;
const RAW = handlerSource({ stage: "raw" });
const SAFE = handlerSource({ stage: "safe" });
const IDEM = handlerSource({ stage: "safe", idempotent: true });
const vars = (extra: Record<string, string>) => file("wrangler.jsonc", wranglerJsonc(extra));
const lastD = (h: LaunchHost) => [...h.ls.deliveries].reverse().find((d) => d.event === "order_created")!;
const wrongs: Wrong[] = [
    { at: "pages-project", name: "logged in but no project", steps: ["npx wrangler login"] },
    { at: "pages-project", name: "production branch master", steps: ["npx wrangler login", `npx wrangler pages project create ${PAGES_PROJECT} --production-branch master`] },
    { at: "pages-build", name: "ls out without building", steps: ["ls out"] },
    { at: "pages-build", name: "config without output export", steps: [file("next.config.ts", "export default {};"), "npm run build"] },
    { at: "pages-deploy", name: "deployed the .next folder", steps: ["npm run build", `npx wrangler pages deploy .next --project-name ${PAGES_PROJECT} --branch main`] },
    { at: "pages-deploy", name: "deployed the project root", steps: [`npx wrangler pages deploy . --project-name ${PAGES_PROJECT} --branch main`] },
    { at: "pages-deploy", name: "deployed out but only as a preview", steps: ["npm run build", `npx wrangler pages deploy out --project-name ${PAGES_PROJECT} --branch preview`] },
    { at: "pages-deploy", name: "wrong project name", steps: ["npm run build", "npx wrangler pages deploy out --project-name other --branch main"] },
    { at: "pages-preview", name: "deployed to main again (production)", steps: [OUT] },
    { at: "pages-preview", name: "preview of the wrong folder", steps: [`npx wrangler pages deploy .next --project-name ${PAGES_PROJECT} --branch preview`] },
    { at: "pages-wrong-folder", name: "fixed only a preview", steps: [`npx wrangler pages deploy out --project-name ${PAGES_PROJECT} --branch fix`] },
    { at: "pages-wrong-folder", name: "deployed the root again", steps: [`npx wrangler pages deploy . --project-name ${PAGES_PROJECT} --branch main`] },
    { at: "pages-wrong-folder", name: "folder that does not exist", steps: [`npx wrangler pages deploy public --project-name ${PAGES_PROJECT} --branch main`] },
    { at: "pages-domain", name: "apex domain only", steps: [(h) => { addDomain(h, "example.com"); confirmDns(h, "example.com"); }] },
    { at: "pages-domain", name: "domain added, CNAME not confirmed", steps: [(h) => { addDomain(h, CUSTOM_DOMAIN); }] },
    { at: "pages-analytics", name: "enabled but not redeployed", steps: [(h) => setAnalytics(h, true)] },
    { at: "pages-analytics", name: "redeployed without enabling", steps: [OUT] },
    { at: "worker-deploy", name: "deploy with the broken config", steps: [DEPLOY] },
    { at: "worker-deploy", name: "main points to a missing file", steps: [file("wrangler.jsonc", wranglerJsonc({}).replace("worker/src/index.ts", "worker/nope.ts")), DEPLOY] },
    { at: "worker-deploy", name: "deployed but never called the Worker", steps: [vars({}), DEPLOY] },
    { at: "worker-vars-secrets", name: "secret stored but the token is still in vars", steps: [`echo ${"demo-admin-token-1234"} | npx wrangler secret put ADMIN_TOKEN`, DEPLOY] },
    { at: "worker-vars-secrets", name: "config fixed, no deploy", steps: [vars({ ENVIRONMENT: "staging" }), "echo t | npx wrangler secret put ADMIN_TOKEN"] },
    { at: "worker-vars-secrets", name: "token moved but ENVIRONMENT missing", steps: [vars({}), "echo t | npx wrangler secret put ADMIN_TOKEN", DEPLOY] },
    { at: "worker-vars-secrets", name: "ENVIRONMENT set but the token stays in vars", steps: [vars({ ENVIRONMENT: "staging", ADMIN_TOKEN: "demo-admin-token-1234" }), "echo t | npx wrangler secret put ADMIN_TOKEN", DEPLOY] },
    { at: "worker-tail", name: "tail without any requests", steps: ["npx wrangler tail"] },
    { at: "worker-tail", name: "only one request", steps: [`curl ${WORKER_URL}/api/health`, "npx wrangler tail"] },
    { at: "sb-project", name: "no project", steps: [(h) => { sbCreateProject(h, ""); }] },
    { at: "sb-env-keys", name: "secret key still in a NEXT_PUBLIC variable", steps: [(h) => { const k = h.sb.project!.keys; h.write(".env", `NEXT_PUBLIC_SUPABASE_URL=${h.sb.project!.url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${k.publishable}\nNEXT_PUBLIC_SUPABASE_SERVICE=${k.secret}\n`); h.write(".dev.vars", `SUPABASE_SECRET_KEY=${k.secret}\n`); }] },
    { at: "sb-env-keys", name: "left as it was (secret as the browser key)", steps: [] },
    { at: "sb-env-keys", name: "publishable key set, secret not moved", steps: [(h) => { h.write(".env", `NEXT_PUBLIC_SUPABASE_URL=${h.sb.project!.url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${h.sb.project!.keys.publishable}\n`); }] },
    { at: "sb-env-keys", name: "made-up key value", steps: [(h) => { h.write(".env", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=abc\n"); h.write(".dev.vars", `SUPABASE_SECRET_KEY=${h.sb.project!.keys.secret}\n`); }] },
    { at: "sb-leak", name: "code fixed, nothing rebuilt or redeployed", steps: [file("app/lib/supabase.ts", 'import { createClient } from "@supabase/supabase-js";\nexport const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);\n')] },
    { at: "sb-leak", name: "key rotated but the code still has it", steps: [(h) => { sbRotateSecret(h); }] },
    { at: "sb-leak", name: "fixed and redeployed but not rotated", steps: [file("app/lib/supabase.ts", 'import { createClient } from "@supabase/supabase-js";\nexport const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);\n'), "npm run build", OUT] },
    { at: "sb-leak", name: "rebuilt but only a preview was deployed", steps: [file("app/lib/supabase.ts", 'import { createClient } from "@supabase/supabase-js";\nexport const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);\n'), "npm run build", `npx wrangler pages deploy out --project-name ${PAGES_PROJECT} --branch fix`, (h) => { sbRotateSecret(h); }] },
    { at: "sb-link", name: "login and init only", steps: ["npx supabase login", "npx supabase init"] },
    { at: "sb-link", name: "wrong project ref", steps: ["npx supabase login", "npx supabase init", "npx supabase link --project-ref aaaaaaaaaaaaaaaaaaaa"] },
    { at: "sb-link", name: "link without login", steps: ["npx supabase init", `npx supabase link --project-ref ${PROJECT_REF}`] },
    { at: "auth-signin", name: "v1 signIn API", steps: [file("app/lib/auth.ts", AUTH_TS.replace(/supabase\.auth\.signInWithOtp\(/, "supabase.auth.signIn(")), (h) => { sbSignIn(h, "alice@example.com"); }] },
    { at: "auth-signin", name: "magic link without emailRedirectTo", steps: [file("app/lib/auth.ts", AUTH_TS.replace(/\n\s*options: \{ emailRedirectTo[^\n]*/, "")), (h) => { sbSignIn(h, "alice@example.com"); }] },
    { at: "auth-signin", name: "no GitHub sign-in", steps: [file("app/lib/auth.ts", AUTH_TS.replace("signInWithOAuth", "signInWithPassword")), (h) => { sbSignIn(h, "alice@example.com"); }] },
    { at: "auth-signin", name: "correct code but nobody signed in", steps: [file("app/lib/auth.ts", AUTH_TS)] },
    { at: "db-progress", name: "no unique (user_id, game)", steps: [mig("p", SQL_PROGRESS.replace("    unique (user_id, game)\n", "    note text\n").replace("now(),", "now(),")), PUSH] },
    { at: "db-progress", name: "user_id without default auth.uid()", steps: [mig("p", SQL_PROGRESS.replace(" default auth.uid()", "")), PUSH] },
    { at: "db-progress", name: "migration written, not pushed", steps: [mig("p", SQL_PROGRESS)] },
    { at: "db-progress", name: "typo in a type fails the push", steps: [mig("p", SQL_PROGRESS.replace("jsonb not null default '{}'::jsonb", "jsno")), PUSH] },
    { at: "db-progress", name: "data as text", steps: [mig("p", SQL_PROGRESS.replace("data jsonb not null default '{}'::jsonb", "data text")), PUSH] },
    { at: "rls-enable", name: "migration written, not pushed", steps: [mig("r", SQL_RLS_ENABLE)] },
    { at: "rls-enable", name: "RLS on plus a policy for anon using (true)", steps: [mig("r", `${SQL_RLS_ENABLE}create policy "all" on public.progress for select to anon using (true);`), PUSH] },
    { at: "rls-enable", name: "RLS turned on then off", steps: [mig("r", `${SQL_RLS_ENABLE}alter table public.progress disable row level security;`), PUSH] },
    { at: "rls-read", name: "RLS on, no policy at all", steps: [] },
    { at: "rls-read", name: "using (true)", steps: [mig("r", 'create policy "p" on public.progress for select to authenticated using (true);'), PUSH] },
    { at: "rls-read", name: "policy only for anon", steps: [mig("r", 'create policy "p" on public.progress for select to anon using ((select auth.uid()) = user_id);'), PUSH] },
    { at: "rls-read", name: "any signed-in user (auth.uid() is not null)", steps: [mig("r", 'create policy "p" on public.progress for select to authenticated using (auth.uid() is not null);'), PUSH] },
    { at: "rls-read", name: "a hard-coded user id", steps: [mig("r", `create policy "p" on public.progress for select to authenticated using (user_id = '${UID.alice}');`), PUSH] },
    { at: "rls-write", name: "WITH CHECK (true) on insert", steps: [mig("w", `${SQL_WRITE_POLICIES.replace(/with check \(\(select auth\.uid\(\)\) = user_id\);\n\ncreate/, "with check (true);\n\ncreate")}`), PUSH] },
    { at: "rls-write", name: "update that allows moving the row to someone else", steps: [mig("w", SQL_WRITE_POLICIES.replace(/    with check \(\(select auth\.uid\(\)\) = user_id\);\n$/, "    with check (true);\n")), PUSH] },
    { at: "rls-write", name: "no write policies at all", steps: [] },
    { at: "rls-write", name: "INSERT policy written with USING (Postgres refuses)", steps: [mig("w", 'create policy "i" on public.progress for insert to authenticated using ((select auth.uid()) = user_id);'), PUSH] },
    { at: "rls-write", name: "for all using (true)", steps: [mig("w", 'create policy "a" on public.progress for all to authenticated using (true);'), PUSH] },
    { at: "progress-save", name: "plain insert fails the second save", steps: [file("app/lib/progress.ts", PROGRESS_TS.replace(/\.upsert\(\{ game, data \}, \{ onConflict: "user_id,game" \}\)/, ".insert({ game, data })"))] },
    { at: "progress-save", name: "upsert on a column that is not unique", steps: [file("app/lib/progress.ts", PROGRESS_TS.replace('"user_id,game"', '"game"'))] },
    { at: "progress-save", name: "never writes anything", steps: [file("app/lib/progress.ts", 'import { supabase } from "./supabase";\nexport const x = supabase.from("progress").select("data");\n')] },
    { at: "ls-store", name: "product left as a draft", steps: [(h) => { lsCreateProduct(h, { name: "Galaxy Pack", variantName: "Default", kind: "one_time", price: 9 }); }] },
    { at: "ls-store", name: "subscription instead of one-time", steps: [(h) => { lsCreateProduct(h, { name: "Galaxy Pack", variantName: "Default", kind: "subscription", price: 9 }); lsPublish(h, h.ls.products[0].id); }] },
    { at: "ls-store", name: "created in live mode", steps: [(h) => { lsSetTestMode(h, false); lsCreateProduct(h, { name: "Galaxy Pack", variantName: "Default", kind: "one_time", price: 9 }); lsPublish(h, h.ls.products[0].id); }] },
    { at: "ls-store", name: "price of zero", steps: [(h) => { lsCreateProduct(h, { name: "Galaxy Pack", variantName: "Default", kind: "one_time", price: 0 }); }] },
    { at: "ls-api", name: "no Accept header", steps: [(h, sh) => { const k = lsCreateApiKey(h); sh.exec(`curl https://api.lemonsqueezy.com/v1/products -H 'Authorization: Bearer ${k}'`); }] },
    { at: "ls-api", name: "wrong key", steps: [(h, sh) => { lsCreateApiKey(h); sh.exec("curl https://api.lemonsqueezy.com/v1/products -H 'Accept: application/vnd.api+json' -H 'Authorization: Bearer nope'"); }] },
    { at: "ls-api", name: "Authorization without Bearer", steps: [(h, sh) => { const k = lsCreateApiKey(h); sh.exec(`curl https://api.lemonsqueezy.com/v1/products -H 'Accept: application/vnd.api+json' -H 'Authorization: ${k}'`); }] },
    { at: "ls-api", name: "plain http", steps: [(h, sh) => { const k = lsCreateApiKey(h); sh.exec(`curl http://api.lemonsqueezy.com/v1/products -H 'Accept: application/vnd.api+json' -H 'Authorization: Bearer ${k}'`); }] },
    { at: "ls-checkout-link", name: "hard-coded user_id=123", steps: [(h) => h.write("app/lib/checkout.ts", `const L = "https://x.lemonsqueezy.com/checkout/buy/${h.ls.variants[0].slug}?checkout[custom][user_id]=123";\nexport const buildCheckoutUrl = (u: string) => L;\n`)] },
    { at: "ls-checkout-link", name: "link without custom data", steps: [(h) => h.write("app/lib/checkout.ts", `export const buildCheckoutUrl = (u: string) => "https://x.lemonsqueezy.com/checkout/buy/${h.ls.variants[0].slug}";\n`)] },
    { at: "ls-checkout-link", name: "variant id not in the file", steps: [(h) => h.write("app/lib/checkout.ts", checkoutTs("javiz-games", "PASTE-VARIANT-ID"))] },
    { at: "ls-webhook", name: "different secret on the Worker", steps: [(h) => { lsCreateWebhook(h, { url: `${WORKER_URL}${WEBHOOK_PATH}`, secret: "abcdef-1", events: ["order_created", "order_refunded"] }); }, "echo another-secret | npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET"] },
    { at: "ls-webhook", name: "wrong path", steps: [(h) => { lsCreateWebhook(h, { url: `${WORKER_URL}/hook`, secret: "abcdef-1", events: ["order_created", "order_refunded"] }); }, "echo abcdef-1 | npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET"] },
    { at: "ls-webhook", name: "order_refunded not subscribed", steps: [(h) => { lsCreateWebhook(h, { url: `${WORKER_URL}${WEBHOOK_PATH}`, secret: "abcdef-1", events: ["order_created"] }); }, "echo abcdef-1 | npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET"] },
    { at: "ls-webhook", name: "secret shorter than 6 characters", steps: [(h) => { lsCreateWebhook(h, { url: `${WORKER_URL}${WEBHOOK_PATH}`, secret: "abc", events: ["order_created", "order_refunded"] }); }, "echo abc | npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET"] },
    { at: "ls-webhook", name: "secret as a plain var instead of a secret", steps: [(h) => { lsCreateWebhook(h, { url: `${WORKER_URL}${WEBHOOK_PATH}`, secret: "abcdef-1", events: ["order_created", "order_refunded"] }); }, vars({ ENVIRONMENT: "staging", LEMONSQUEEZY_WEBHOOK_SECRET: "abcdef-1" }), DEPLOY] },
    { at: "ls-webhook", name: "http URL", steps: [(h) => { lsCreateWebhook(h, { url: `http://launch-api.javiz.workers.dev${WEBHOOK_PATH}`, secret: "abcdef-1", events: ["order_created", "order_refunded"] }); }, "echo abcdef-1 | npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET"] },
    { at: "worker-supabase", name: "publishable key as the secret key", steps: [(h) => h.write("wrangler.jsonc", wranglerJsonc({ ENVIRONMENT: "staging", SUPABASE_URL: h.sb.project!.url })), (h, sh) => { sh.exec(`echo ${h.sb.project!.keys.publishable} | npx wrangler secret put SUPABASE_SECRET_KEY`); }, DEPLOY] },
    { at: "worker-supabase", name: "secret key in vars", steps: [(h) => h.write("wrangler.jsonc", wranglerJsonc({ ENVIRONMENT: "staging", SUPABASE_URL: h.sb.project!.url, SUPABASE_SECRET_KEY: h.sb.project!.keys.secret })), DEPLOY] },
    { at: "worker-supabase", name: "everything set but not deployed", steps: [(h) => h.write("wrangler.jsonc", wranglerJsonc({ ENVIRONMENT: "staging", SUPABASE_URL: h.sb.project!.url })), (h, sh) => { sh.exec(`echo ${h.sb.project!.keys.secret} | npx wrangler secret put SUPABASE_SECRET_KEY`); }] },
    { at: "entitlements-table", name: "RLS never enabled", steps: [mig("e", SQL_ENTITLEMENTS.replace("alter table public.entitlements enable row level security;\n", "")), PUSH] },
    { at: "entitlements-table", name: "for all using owner (players can write)", steps: [mig("e", SQL_ENTITLEMENTS.replace("for select", "for all").replace("grant select on", "grant select, insert, update, delete on")), PUSH] },
    { at: "entitlements-table", name: "select using (true)", steps: [mig("e", SQL_ENTITLEMENTS.replace("using ((select auth.uid()) = user_id)", "using (true)")), PUSH] },
    { at: "entitlements-table", name: "RLS on, no policy at all", steps: [mig("e", SQL_ENTITLEMENTS.replace(/create policy[\s\S]*?user_id\);\n/, "")), PUSH] },
    { at: "entitlements-table", name: "insert policy with check (true)", steps: [mig("e", `${SQL_ENTITLEMENTS.replace("grant select on", "grant select, insert on")}create policy "i" on public.entitlements for insert to authenticated with check (true);`), PUSH] },
    { at: "hook-raw-body", name: "file fixed, not deployed", steps: [file("worker/src/index.ts", RAW), (h) => { h.bump(); }] },
    { at: "hook-raw-body", name: "fixed and deployed but the delivery was not resent", steps: [file("worker/src/index.ts", RAW), DEPLOY] },
    { at: "hook-raw-body", name: "JSON.parse before the check", steps: [file("worker/src/index.ts", RAW.replace("    const raw = await request.text(); // read the raw body BEFORE parsing", "    const early = JSON.parse(await request.clone().text());\n    const raw = await request.text();")), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-raw-body", name: "base64 digest", steps: [file("worker/src/index.ts", RAW.replace(/return \[\.\.\.new Uint8Array\(mac\)\][^\n]*/, "return btoa(String.fromCharCode(...new Uint8Array(mac)));")), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-raw-body", name: "SHA-1 instead of SHA-256", steps: [file("worker/src/index.ts", RAW.replace('"SHA-256"', '"SHA-1"')), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-raw-body", name: "request.json() after request.text()", steps: [file("worker/src/index.ts", RAW.replace("const payload = JSON.parse(raw);", "const payload = await request.json();")), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-raw-body", name: "no signature check at all", steps: [file("worker/src/index.ts", RAW.replace(/    const signature[\s\S]*?status: 401 \}\);\n/, "")), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-raw-body", name: "answers 201 (Lemon Squeezy wants 200)", steps: [file("worker/src/index.ts", RAW.replace('return new Response("ok", { status: 200 });', 'return new Response("ok", { status: 201 });')), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-raw-body", name: "reads a secret that does not exist", steps: [file("worker/src/index.ts", RAW.replace(/env\.LEMONSQUEEZY_WEBHOOK_SECRET/g, "env.LEMONSQUEEZY_SECRET")), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-raw-body", name: "hard-coded signing secret", steps: [file("worker/src/index.ts", RAW.replace(/env\.LEMONSQUEEZY_WEBHOOK_SECRET/g, '"launch-lab-signing-secret-1"')), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-constant-time", name: "still compares with !==", steps: [file("worker/src/index.ts", RAW), DEPLOY, (h) => { attackForged(h, false); attackTampered(h); }] },
    { at: "hook-constant-time", name: "safe code but the attacks were never run", steps: [file("worker/src/index.ts", SAFE), DEPLOY] },
    { at: "hook-constant-time", name: "handler that never verifies accepts forged orders", steps: [file("worker/src/index.ts", RAW.replace(/    const signature[\s\S]*?status: 401 \}\);\n/, "")), DEPLOY, (h) => { attackForged(h, false); attackTampered(h); }] },
    { at: "hook-idempotent", name: "unique constraint but a plain insert", steps: [mig("u", SQL_UNIQUE_ORDER), PUSH, DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-idempotent", name: "upsert without a unique constraint", steps: [file("worker/src/index.ts", IDEM), DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-idempotent", name: "upsert on user_id", steps: [file("worker/src/index.ts", IDEM.replace('onConflict: "order_id"', 'onConflict: "user_id"')), mig("u", SQL_UNIQUE_ORDER), PUSH, DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-idempotent", name: "all fixed but never resent", steps: [file("worker/src/index.ts", IDEM), mig("u", SQL_UNIQUE_ORDER), PUSH, DEPLOY] },
    { at: "hook-idempotent", name: "duplicate row already in the table blocks the constraint", steps: [(h) => { insertRow(h.sb.db, "entitlements", { user_id: UID.alice, order_id: lastD(h).orderId }, SERVICE); }, file("worker/src/index.ts", IDEM), mig("u", SQL_UNIQUE_ORDER), PUSH, DEPLOY, (h) => { lsResend(h, lastD(h).id); }] },
    { at: "hook-test-mode", name: "handler never looks at test_mode", steps: [vars({ ENVIRONMENT: "production", SUPABASE_URL: SUPABASE_URL }), DEPLOY, (h) => { lsCheckout(h, "bob@example.com"); }, vars({ ENVIRONMENT: "staging", SUPABASE_URL: SUPABASE_URL }), DEPLOY] },
    { at: "hook-test-mode", name: "left ENVIRONMENT on production", steps: [file("worker/src/index.ts", handlerSource({ stage: "safe", idempotent: true, testMode: true })), vars({ ENVIRONMENT: "production", SUPABASE_URL: SUPABASE_URL }), DEPLOY, (h) => { lsCheckout(h, "bob@example.com"); }] },
    { at: "hook-test-mode", name: "never made a test purchase", steps: [file("worker/src/index.ts", handlerSource({ stage: "safe", idempotent: true, testMode: true })), DEPLOY] },
    { at: "paid-gate", name: "using (true)", steps: [mig("g", SQL_PAID.replace(/using \([\s\S]*?\n    \);/, "using (true);")), PUSH] },
    { at: "paid-gate", name: "no status filter: refunded players keep access", steps: [mig("g", SQL_PAID.replace("              and e.status = 'active'\n", "")), PUSH] },
    { at: "paid-gate", name: "RLS never enabled", steps: [mig("g", SQL_PAID.replace("alter table public.paid_levels enable row level security;\n", "")), PUSH] },
    { at: "paid-gate", name: "any signed-in user", steps: [mig("g", SQL_PAID.replace(/using \([\s\S]*?\n    \);/, "using (auth.uid() is not null);")), PUSH] },
    { at: "paid-gate", name: "no levels in the table", steps: [mig("g", SQL_PAID.replace(/insert into[^\n]*/, "")), PUSH] },
    { at: "paid-client", name: "still trusts ?paid=true", steps: [(h) => { tryOpen(h, null, true); }] },
    { at: "paid-client", name: "reads the server but also trusts the URL", steps: [file("app/lib/entitlement.ts", `${ENTITLEMENT_TS}\nexport const hack = new URLSearchParams(window.location.search).get("paid");\n`), (h) => { tryOpen(h, null, true); }] },
    { at: "paid-client", name: "correct code, visitor never tested", steps: [file("app/lib/entitlement.ts", ENTITLEMENT_TS)] },
    { at: "paid-end-to-end", name: "paid but never opened the world", steps: [(h) => { lsCheckout(h, "alice@example.com"); }] },
    { at: "paid-end-to-end", name: "checkout link without custom data: nobody gets access", steps: [file("app/lib/checkout.ts", "export const buildCheckoutUrl = (u: string) => `https://javiz-games.lemonsqueezy.com/checkout/buy/x`;\n"), (h) => { lsCheckout(h, "alice@example.com"); tryOpen(h, "alice@example.com", false); tryOpen(h, "bob@example.com", false); }] },
    { at: "paid-end-to-end", name: "opened as alice without buying", steps: [(h) => { tryOpen(h, "alice@example.com", false); tryOpen(h, "bob@example.com", false); }] },
    { at: "paid-end-to-end", name: "bought as a visitor who is not signed in", steps: [(h) => { lsCheckout(h, "nobody@example.com"); tryOpen(h, "alice@example.com", false); tryOpen(h, "bob@example.com", false); }] },
    { at: "paid-refund", name: "refunded but the handler ignores order_refunded", steps: [(h) => { const o = h.ls.orders.find((x) => x.email === "alice@example.com"); if (o) lsRefund(h, o.id); tryOpen(h, "alice@example.com", false); }] },
    { at: "paid-refund", name: "handler fixed, nothing refunded", steps: [file("worker/src/index.ts", handlerSource({ stage: "safe", idempotent: true, testMode: true, refund: true })), DEPLOY, (h) => { tryOpen(h, "alice@example.com", false); }] },
    { at: "paid-refund", name: "handler fixed but not deployed", steps: [file("worker/src/index.ts", handlerSource({ stage: "safe", idempotent: true, testMode: true, refund: true })), (h) => { const o = h.ls.orders.find((x) => x.email === "alice@example.com"); if (o) lsRefund(h, o.id); tryOpen(h, "alice@example.com", false); }] },
];

const byId = (id: string): [number, Mission] => {
    const i = missions.findIndex((m) => m.id === id);
    if (i < 0) throw new Error(`no mission ${id}`);
    return [i, missions[i]];
};
let rejected = 0;
for (const w of wrongs) {
    const [idx, m] = byId(w.at);
    const { host, shell } = hostAt(idx);
    prepareMission(host, shell, m);
    let last;
    for (const s of w.steps) {
        if (typeof s === "string") last = shell.exec(s);
        else s(host, shell);
    }
    if (m.check(host, last)) ok(false, `wrong answer accepted at ${w.at}: ${w.name}`);
    else rejected++;
}
ok(wrongs.length >= 40, "at least 40 wrong answers are tested");

// ---------------------------------------------------------------- 10. the real flow, checked step by step against node:crypto
{
    const { host: h, shell: sh } = hostAt(missions.findIndex((m) => m.id === "hook-raw-body"));
    prepareMission(h, sh, missions.find((m) => m.id === "hook-raw-body")!);
    const failing = lastD(h);
    ok(failing.attempts.length === 3 && failing.attempts.every((a) => a.status === 401), "the incident: three 401s");
    h.write("worker/src/index.ts", RAW);
    sh.exec("npx wrangler deploy");
    const again = lsResend(h, failing.id)!;
    ok(again.attempts.length === 1 && again.attempts[0].status === 200 && again.kind === "resend", "after the fix a resend gets 200 on the first try");
    ok(h.sb.db.tables.entitlements.rows.length === 1, "one entitlement row was written");
    // a tampered body with the original signature
    h.write("worker/src/index.ts", SAFE);
    sh.exec("npx wrangler deploy");
    const t = attackTampered(h);
    ok(t.status === 401, "tampered body gets 401");
    ok(attackForged(h, false).status === 401 && attackForged(h, true).status === 401, "forged requests (no signature, wrong signature) get 401");
    // a replayed delivery with the plain-insert handler doubles the row (no unique constraint)
    lsResend(h, failing.id);
    ok(h.sb.db.tables.entitlements.rows.filter((r) => r.order_id === failing.orderId).length === 2, "without idempotency a resend doubles the entitlement");
    // curl against the Worker
    const forged = sh.exec(`curl -X POST ${WORKER_URL}${WEBHOOK_PATH} -H 'X-Signature: deadbeef' -d '{"meta":{"event_name":"order_created"}}'`).lines.map((l) => l.text).join("\n");
    ok(/\(HTTP 401\)/.test(forged) && /Invalid signature/.test(forged), "curl with a bad signature gets 401");
    const real = createHmac("sha256", h.ls.webhooks[0].secret).update('{"meta":{"event_name":"ping"}}').digest("hex");
    const okCurl = sh.exec(`curl -X POST ${WORKER_URL}${WEBHOOK_PATH} -H 'X-Signature: ${real}' -d '{"meta":{"event_name":"ping"}}'`).lines.map((l) => l.text).join("\n");
    ok(/ignored/.test(okCurl) && !/HTTP 401/.test(okCurl), "curl with a correct node:crypto signature is accepted");
    // the deployed code answers, not the file
    h.write("worker/src/index.ts", handlerSource({ stage: "broken" }));
    const noDeploy = sh.exec(`curl -X POST ${WORKER_URL}${WEBHOOK_PATH} -H 'X-Signature: ${real}' -d '{"meta":{"event_name":"ping"}}'`).lines.map((l) => l.text).join("\n");
    ok(/ignored/.test(noDeploy), "editing the file does nothing until you deploy");
}

// ---------------------------------------------------------------- 11. the browser side and keys
{
    const { host: h } = hostAt(missions.findIndex((m) => m.id === "paid-end-to-end"));
    const open = (who: string | null, p: boolean) => tryOpen(h, who, p);
    h.write("app/lib/entitlement.ts", "export const isPaid = () => new URLSearchParams(location.search).get('paid') === 'true';\n");
    ok(open(null, true).unlocked && open(null, true).insecure, "the naive entitlement.ts unlocks anyone with ?paid=true (and says so)");
    h.write("app/lib/entitlement.ts", ENTITLEMENT_TS);
    ok(!open(null, true).unlocked, "the server-checked version keeps a visitor out");
    // the secret key in the browser would open everything: that is why it must never be there
    h.write(".env", `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${h.sb.project!.keys.secret}\n`);
    ok(open(null, false).unlocked, "with the secret key in the browser, even a visitor reads the paid levels");
    ok(restCall(h.sb.db, { method: "GET", table: "paid_levels", query: {}, actor: ANON }).status !== 200 || (restCall(h.sb.db, { method: "GET", table: "paid_levels", query: {}, actor: ANON }).body as unknown[]).length === 0, "the publishable key alone reads nothing");
    // revoked keys stop working
    const sh = new LaunchShell(h);
    const oldSecret = h.sb.project!.keys.secret;
    sbRotateSecret(h);
    const call = (k: string) => sh.exec(`curl '${SUPABASE_URL}/rest/v1/paid_levels?select=*' -H 'apikey: ${k}'`).lines.map((l) => l.text).join("");
    ok(/Invalid API key/.test(call(oldSecret)), "a rotated key is rejected");
    ok(/No API key found/.test(sh.exec(`curl '${SUPABASE_URL}/rest/v1/paid_levels'`).lines.map((l) => l.text).join("")), "a request without an apikey header is rejected");
    ok(/Galaxy Gate/.test(call(h.sb.project!.keys.secret)), "the new secret key works");
    const p = probe(h);
    ok(p.get("paid_levels", ALICE).status === 200, "probe works on a copy");
    ok(validateWebhook("https://x.dev/h", "123456", ["order_created"]) === null && validateWebhook("https://x.dev/h", "12345", ["order_created"]) !== null && validateWebhook("https://x.dev/h", "x".repeat(41), ["order_created"]) !== null, "signing secret must be 6 to 40 characters");
    ok(lsCheckout(new LaunchHost(), "a@b.co").ok === false, "no product, no checkout");
    ok(parseWrangler(wranglerJsonc({ A: "1" })).ok, "generated wrangler.jsonc parses");
    ok(WORLDS.length === 7, "seven worlds");
}

const wrongCount = wrongs.length;
if (failed) {
    console.log(`\n${failed} of ${checks} checks failed`);
    process.exit(1);
}
console.log(`all good: ${missions.length} missions in ${WORLDS.length} worlds are solvable, none solved at the start (${notSolvedAtStart}/${solvedByStar} start/solve), ${jumps} world jumps rebuild the right state, ${fixes} "do it for me" buttons checked, ${rejected} of ${wrongCount} wrong answers rejected, ${hmacCases} HMAC samples match node:crypto, ${checks} checks`);
