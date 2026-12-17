// Missions for Launch Lab: ship a static Next.js site on Cloudflare, log players in with Supabase, get paid with Lemon Squeezy.
//
// Checked against (fetched while writing this course):
//   Cloudflare
//     https://developers.cloudflare.com/workers/wrangler/commands/general/        (login, whoami)
//     https://developers.cloudflare.com/workers/wrangler/commands/pages/          (pages project create, pages deploy [DIRECTORY] --project-name --branch, pages deployment list)
//     https://developers.cloudflare.com/workers/wrangler/commands/workers/        (deploy, secret put/list, tail, dev)
//     https://developers.cloudflare.com/workers/wrangler/configuration/           (wrangler.jsonc: name, main, compatibility_date, vars)
//     https://developers.cloudflare.com/workers/configuration/environment-variables/
//     https://developers.cloudflare.com/workers/configuration/secrets/            (.dev.vars for local secrets)
//     https://developers.cloudflare.com/workers/runtime-apis/web-crypto/          (crypto.subtle.timingSafeEqual)
//     https://developers.cloudflare.com/pages/get-started/direct-upload/          (production vs preview, --branch)
//     https://developers.cloudflare.com/pages/configuration/preview-deployments/  (hash URLs and branch aliases)
//     https://developers.cloudflare.com/pages/configuration/custom-domains/       (CNAME for subdomains, nameservers for apex)
//     https://developers.cloudflare.com/web-analytics/get-started/                (Pages: Metrics > Enable, snippet on the next deployment)
//     https://developers.cloudflare.com/speed/observatory/rum-beacon/             (the beacon stores nothing in the browser)
//   Supabase
//     https://supabase.com/docs/guides/api/api-keys                               (publishable sb_publishable_..., secret sb_secret_...; anon and service_role are the legacy keys)
//     https://supabase.com/docs/guides/database/postgres/row-level-security      (enable RLS, auth.uid(), USING vs WITH CHECK, grants)
//     https://supabase.com/docs/guides/cli/getting-started                        (supabase init makes supabase/config.jsonc)
//     https://supabase.com/llms/cli.txt                                           (CLI reference: login, init, link, migration new, db push --remote, secrets set, functions deploy)
//     https://supabase.com/docs/reference/javascript/initializing                 (createClient)
//     https://supabase.com/docs/reference/javascript/auth-signinwithotp           (email magic link, emailRedirectTo)
//     https://supabase.com/docs/reference/javascript/auth-signinwithoauth         (provider, redirectTo)
//     https://supabase.com/docs/reference/javascript/auth-getuser
//   Lemon Squeezy
//     https://docs.lemonsqueezy.com/help/webhooks                                 (callback URL, signing secret 6 to 40 characters, events)
//     https://docs.lemonsqueezy.com/help/webhooks/signing-requests                (X-Signature = HMAC-SHA256 hex of the raw body)
//     https://docs.lemonsqueezy.com/help/webhooks/event-types                     (order_created, order_refunded, subscription_*)
//     https://docs.lemonsqueezy.com/guides/developer-guide/webhooks               (200 = ok, retries after 5 s and 25 s, meta.custom_data)
//     https://docs.lemonsqueezy.com/help/checkout/passing-custom-data             (checkout[custom][user_id], checkout_data.custom)
//     https://docs.lemonsqueezy.com/help/getting-started/test-mode                (test mode, test card 4242 4242 4242 4242)
//     https://docs.lemonsqueezy.com/api/getting-started/requests                  (https://api.lemonsqueezy.com, Accept and Content-Type application/vnd.api+json, Bearer key)
//     https://docs.lemonsqueezy.com/api/getting-started/responses                 (errors array)
//     https://docs.lemonsqueezy.com/api/orders/the-order-object                   (status, refunded, test_mode)
//     https://docs.lemonsqueezy.com/api/checkouts/create-checkout                 (POST /v1/checkouts, checkout_data.custom)
//     https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy           (no new sign-ups, payments stop on 31 March 2027)
//   Next.js
//     node_modules/next/dist/docs/01-app/02-guides/environment-variables.md       (NEXT_PUBLIC_ values are inlined into the browser bundle at build time)
//
// Not checked word for word (written from memory, so the simulator may differ in small ways): the exact wording of some Wrangler
// and Supabase CLI messages, and PostgREST error bodies. The commands, flags, headers, event names and field names are the checked part.

import { analyzeAuth, analyzeCheckout, analyzeEntitlementClient, analyzeHandler, analyzeProgress, findSecretKey, parseDotenv } from "./analyze";
import { CUSTOM_DOMAIN, PAGES_PROJECT, PROJECT_REF, STORE_SLUG, SUPABASE_URL, UID, WEBHOOK_PATH, WORKER_URL } from "./consts";
import { addDomain, confirmDns, latestProduction, setAnalytics, LaunchHost, type ExecResult } from "./host";
import { lsCheckout, lsCreateApiKey, lsCreateProduct, lsCreateWebhook, lsPublish, lsRefund, lsResend, lsSetTestMode, attackForged, attackTampered } from "./lemon";
import { ALICE, ANON, entitlementsOk, paidGateOk, probe, progressReadOk, progressWriteOk, rowsOf, seedProgress } from "./probes";
import { LaunchShell } from "./shell";
import { insertRow, upsertRow } from "./sql";
import { migrationFiles, sbCreateProject, sbRotateSecret, sbSignIn, tryOpen } from "./supabase";
import { workerDeploy } from "./worker";
import {
    AUTH_TS, ENTITLEMENT_TS, PROGRESS_TS, SQL_ENTITLEMENTS, SQL_PAID, SQL_PROGRESS, SQL_READ_POLICY, SQL_RLS_ENABLE, SQL_UNIQUE_ORDER, SQL_WRITE_POLICIES,
    checkoutTs, handlerSource, starterFiles, supabaseTsWithLiteral, wranglerJsonc,
} from "./templates";
import type { SimMission, SimWorld } from "../components/sim/types";

export const WORLDS: readonly SimWorld[] = [
    { icon: "☁", title: "Ship the site", summary: "Cloudflare Pages: log in with Wrangler, build the out/ folder, deploy to production, try a preview deployment, fix a wrong-folder deploy, add a custom domain and Web Analytics." },
    { icon: "⚡", title: "A tiny Worker", summary: "Cloudflare Workers: wrangler.jsonc, deploy a small server, environment variables vs secrets, and live logs with wrangler tail." },
    { icon: "🗄", title: "Supabase: project and keys", summary: "Create a project, tell the publishable key from the secret key, clean up a leaked secret key, and link the Supabase CLI." },
    { icon: "🔐", title: "Players and Row Level Security", summary: "Magic-link and GitHub sign-in, a progress table made with a migration, RLS on, policies with auth.uid(), USING vs WITH CHECK, and saving progress." },
    { icon: "🍋", title: "Lemon Squeezy: the store", summary: "A test-mode store and product, the HTTP API with curl, a checkout link that carries your user id, and a webhook with a signing secret." },
    { icon: "🛡", title: "The webhook handler", summary: "Wire the Worker to Supabase, an entitlements table only the server can write, the raw body and the HMAC check, constant-time compare, duplicate deliveries, and test-mode orders." },
    { icon: "🚀", title: "Go paid", summary: "A paid world the database protects, no trusting the browser, a full test purchase from checkout to unlocked level, and what a refund does." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Launch Cadet" },
    { from: 7, icon: "☁", title: "Cloud Shipper" },
    { from: 11, icon: "🗄", title: "Key Keeper" },
    { from: 17, icon: "🔐", title: "Policy Writer" },
    { from: 21, icon: "🍋", title: "Store Owner" },
    { from: 25, icon: "🛡", title: "Webhook Guard" },
    { from: 30, icon: "🚀", title: "Launch Pilot" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Launch Commander" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Step = string | ((h: LaunchHost, sh: LaunchShell) => void);
export type Panel = "cloudflare" | "supabase" | "lemon" | "game";

export type Mission = SimMission & {
    hint: string | ((h: LaunchHost) => string);
    check: (h: LaunchHost, last?: ExecResult) => boolean;
    /** Runs when the mission starts: sets the scene (a teammate's mistake, seed data) */
    prepare?: (h: LaunchHost, sh: LaunchShell) => void;
    /** "Do it for me": writes a file or clicks the dashboard for you */
    fix?: { label: string; apply: (h: LaunchHost, sh: LaunchShell) => void; file?: string; panel?: Panel; /** how many leading solve steps this button does for you (default 1) */ covers?: number };
    /** Where to look first */
    open?: { file?: string; panel?: Panel };
    solve: Step[];
};

// ---------- little helpers ----------
const DEPLOY_OUT = `npx wrangler pages deploy out --project-name ${PAGES_PROJECT} --branch main`;
const PUSH = "npx supabase db push --remote";
const WEBHOOK_URL = `${WORKER_URL}${WEBHOOK_PATH}`;
const SIGNING_SECRET = "launch-lab-signing-secret-1";
const ADMIN_TOKEN = "demo-admin-token-1234";

/** Answers are spread over the three slots so "always pick the first one" does not work. */
const quiz = (question: string, right: string, wrong1: string, wrong2: string, at: 0 | 1 | 2) => {
    const options = [wrong1, wrong2];
    options.splice(at, 0, right);
    return { question, options, answer: at };
};

const secrets = (h: LaunchHost) => h.sb.project!.keys;
const latestMigration = (h: LaunchHost) => migrationFiles(h).slice(-1)[0];
const newMigration = (name: string, sql: string) => (h: LaunchHost, sh: LaunchShell) => {
    sh.exec(`npx supabase migration new ${name}`);
    h.write(latestMigration(h), sql);
};
const workerVars = (h: LaunchHost, environment: string) => wranglerJsonc({ ENVIRONMENT: environment, ...(h.sb.project ? { SUPABASE_URL: h.sb.project.url } : {}) });
const curlAs = (h: LaunchHost, token: string | null, table: string) => `curl '${SUPABASE_URL}/rest/v1/${table}?select=*' -H 'apikey: ${h.sb.project?.keys.publishable ?? "<publishable key>"}'${token ? ` -H 'Authorization: Bearer ${token}'` : ""}`;
const lastDelivery = (h: LaunchHost) => [...h.ls.deliveries].reverse().find((d) => d.event === "order_created");
const alice = (h: LaunchHost) => h.sb.users.find((u) => u.email === "alice@example.com");
const entRows = (h: LaunchHost) => h.sb.db.tables.entitlements?.rows ?? [];
const deployedInfo = (h: LaunchHost) => analyzeHandler(h.cf.worker?.source ?? "");

const handlerFix = (label: string, o: Parameters<typeof handlerSource>[0]) => ({ label, file: "worker/src/index.ts", apply: (h: LaunchHost) => h.write("worker/src/index.ts", handlerSource(o)) });

export const missions: Mission[] = [
    // ================= World 1: Ship the site =================
    {
        id: "pages-project",
        world: 0,
        icon: "☁",
        title: "Log in and make a project",
        story: "You own a static Next.js site of learning games. Cloudflare Pages can host it. First, let the terminal talk to your Cloudflare account, then make a Pages project to hold your deployments.",
        goal: "Log in with Wrangler, then create a Pages project named javiz-games with production branch main.",
        hint: (h) => (h.cf.loggedIn ? `npx wrangler pages project create ${PAGES_PROJECT} --production-branch main` : "npx wrangler login"),
        learned: "npx wrangler login connects the terminal to your Cloudflare account. A Pages project is the home for all deployments of one site.",
        quiz: quiz("What does npx wrangler login do?", "It opens your browser so you can allow Wrangler to use your Cloudflare account", "It creates a new Cloudflare account", "It uploads your site", 1),
        check: (h) => h.cf.loggedIn && h.cf.project?.name === PAGES_PROJECT && h.cf.project.productionBranch === "main",
        solve: ["npx wrangler login", `npx wrangler pages project create ${PAGES_PROJECT} --production-branch main`],
    },
    {
        id: "pages-build",
        world: 0,
        icon: "🏗",
        title: "Build the static site",
        story: "Pages serves plain files. Your next.config.ts says output: \"export\", so npm run build writes the finished site into a folder called out/.",
        goal: "Build the site. Then look at the out/ folder.",
        hint: "npm run build",
        learned: "With output: \"export\", next build writes a plain static site into out/. That folder, and only that folder, is what you upload.",
        quiz: quiz("Which folder holds the finished static site?", "out", ".next", "node_modules", 2),
        open: { file: "next.config.ts" },
        check: (h) => h.files["out/index.html"] !== undefined,
        solve: ["npm run build", "ls out"],
    },
    {
        id: "pages-deploy",
        world: 0,
        icon: "🚀",
        title: "Deploy to production",
        story: "Time to go live. pages deploy takes a directory. The branch decides the environment: your production branch (main) becomes the production site.",
        goal: "Deploy the out folder to production on branch main. Then open the site with curl.",
        hint: DEPLOY_OUT,
        learned: "npx wrangler pages deploy out --project-name NAME uploads the folder. A deployment on the production branch updates NAME.pages.dev.",
        quiz: quiz("Which deployments update the production site?", "Deployments on the production branch you chose, here main", "Every deployment, whatever the branch", "Only deployments made from the dashboard", 0),
        check: (h) => {
            const d = latestProduction(h);
            return !!d && d.bundle["index.html"] !== undefined && d.dir === "out";
        },
        solve: [DEPLOY_OUT, `curl https://${PAGES_PROJECT}.pages.dev/`],
    },
    {
        id: "pages-preview",
        world: 0,
        icon: "🔎",
        title: "Try a preview deployment",
        story: "You want to show a friend a change before it goes live. Any branch that is not the production branch gets a preview deployment with its own address.",
        goal: "Deploy out again, this time with --branch preview. Production must stay as it is.",
        hint: `npx wrangler pages deploy out --project-name ${PAGES_PROJECT} --branch preview`,
        learned: "A preview deployment gets a hash URL like abc123.NAME.pages.dev and a branch alias like preview.NAME.pages.dev. The production URL does not change.",
        quiz: quiz("A preview deployment finishes. What happens to NAME.pages.dev?", "Nothing, the preview has its own address", "It is replaced by the preview", "It is deleted", 1),
        check: (h) => !!h.cf.project?.deployments.some((d) => d.env === "preview" && d.bundle["index.html"] !== undefined),
        solve: [`npx wrangler pages deploy out --project-name ${PAGES_PROJECT} --branch preview`],
    },
    {
        id: "pages-wrong-folder",
        world: 0,
        icon: "🚨",
        title: "Incident: the wrong folder",
        story: "A teammate ran pages deploy . from the project folder. The live site now shows 404, and the private files next to your code are on the internet.",
        goal: "Try curl https://javiz-games.pages.dev/ and curl https://javiz-games.pages.dev/.dev.vars. Then deploy the right folder to production.",
        hint: DEPLOY_OUT,
        learned: "The folder you deploy IS the website. Deploy out/, never the project root: the root has .env and .dev.vars in it.",
        quiz: quiz("Why is deploying the project root dangerous?", "It publishes private files like .env and .dev.vars", "It makes the build slower", "Cloudflare refuses it", 2),
        prepare: (h) => {
            if (h.files[".dev.vars"] === undefined) h.write(".dev.vars", `ADMIN_TOKEN=${ADMIN_TOKEN}\n`);
            h.cf.project?.deployments.push({ id: "badbad01", n: 99, env: "production", branch: "main", url: `https://badbad01.${PAGES_PROJECT}.pages.dev`, dir: ".", bundle: Object.fromEntries(Object.entries(h.files).filter(([k]) => !k.startsWith(".next/"))), analytics: false });
            h.bump();
        },
        check: (h) => {
            const d = latestProduction(h);
            return !!d && d.dir === "out" && d.bundle["index.html"] !== undefined && d.bundle[".env"] === undefined && d.bundle[".dev.vars"] === undefined;
        },
        solve: [`curl https://${PAGES_PROJECT}.pages.dev/.dev.vars`, DEPLOY_OUT],
    },
    {
        id: "pages-domain",
        world: 0,
        icon: "🌐",
        title: "A custom domain",
        story: "javiz-games.pages.dev works, but players should visit play.example.com. For a subdomain you add the domain in the dashboard and a CNAME record at your DNS provider.",
        goal: "In Services > Cloudflare add the domain play.example.com, then confirm the CNAME record.",
        hint: "Services > Cloudflare > Custom domain: type play.example.com, press Set up, then \"I added the CNAME\".",
        learned: "A subdomain needs a CNAME record pointing to NAME.pages.dev. An apex domain (example.com) needs your nameservers moved to Cloudflare.",
        quiz: quiz("play.example.com should point at your Pages site. What do you add?", "A CNAME record pointing to javiz-games.pages.dev", "An A record with your laptop's IP", "Nothing, Cloudflare guesses", 0),
        open: { panel: "cloudflare" },
        fix: { label: "Add the domain for me", panel: "cloudflare", apply: (h) => { addDomain(h, CUSTOM_DOMAIN); confirmDns(h, CUSTOM_DOMAIN); } },
        check: (h) => !!h.cf.project?.domains.some((d) => d.status === "active"),
        solve: [(h) => { addDomain(h, CUSTOM_DOMAIN); confirmDns(h, CUSTOM_DOMAIN); }],
    },
    {
        id: "pages-analytics",
        world: 0,
        icon: "📈",
        title: "Web Analytics without cookies",
        story: "How many people play? Cloudflare Web Analytics counts visits and speed without storing anything in the browser. For Pages it is one switch. The snippet is added on the next deployment.",
        goal: "Enable Web Analytics in Services > Cloudflare. Then deploy again, and check with curl that the page contains cloudflareinsights.",
        hint: (h) => (h.cf.project?.analytics ? DEPLOY_OUT : "Services > Cloudflare > Enable Web Analytics. Then redeploy."),
        learned: "In the Pages project, Metrics > Enable turns on Web Analytics. Cloudflare adds the snippet on the next deployment. The beacon does not use cookies.",
        quiz: quiz("You switch Web Analytics on. When does the snippet appear on your Pages site?", "On the next deployment", "Immediately, with no deployment", "Never, you must paste it by hand", 2),
        open: { panel: "cloudflare" },
        fix: { label: "Enable it for me", panel: "cloudflare", apply: (h) => setAnalytics(h, true) },
        check: (h) => latestProduction(h)?.analytics === true,
        solve: [(h) => setAnalytics(h, true), DEPLOY_OUT, `curl https://${PAGES_PROJECT}.pages.dev/`],
    },

    // ================= World 2: A tiny Worker =================
    {
        id: "worker-deploy",
        world: 1,
        icon: "⚡",
        title: "Deploy your first Worker",
        story: "Payments need a small server. A Cloudflare Worker is a function that runs at Cloudflare. Its settings live in wrangler.jsonc. The deploy fails right now. Read the error.",
        goal: "Fix wrangler.jsonc so npx wrangler deploy works. Then call /api/health on your Worker with curl.",
        hint: (h) => (h.cf.worker ? `curl ${WORKER_URL}/api/health` : "Open wrangler.jsonc. main must point to worker/src/index.ts. Then: npx wrangler deploy"),
        learned: "wrangler.jsonc has the Worker's name, main (the file to upload) and compatibility_date. npx wrangler deploy uploads it to NAME.SUBDOMAIN.workers.dev.",
        quiz: quiz("What is \"main\" in wrangler.jsonc?", "The file Wrangler uploads as the Worker's code", "The name of your Pages project", "The production branch", 1),
        open: { file: "wrangler.jsonc" },
        fix: { label: "Fix wrangler.jsonc for me", file: "wrangler.jsonc", apply: (h) => h.write("wrangler.jsonc", wranglerJsonc({})) },
        check: (h) => !!h.cf.worker && h.flag("healthHits") > 0,
        solve: [(h) => h.write("wrangler.jsonc", wranglerJsonc({})), "npx wrangler deploy", `curl ${WORKER_URL}/api/health`],
    },
    {
        id: "worker-vars-secrets",
        world: 1,
        icon: "🔑",
        title: "Variables and secrets",
        story: "A teammate put ADMIN_TOKEN in vars. Look at the deploy output: Wrangler prints vars in plain text, and wrangler.jsonc is in git. Settings go in vars. Passwords and tokens go in secrets.",
        goal: "Take ADMIN_TOKEN out of vars and store it with wrangler secret put. Add the var ENVIRONMENT with the value staging. Deploy.",
        hint: (h) => (h.cf.secrets.ADMIN_TOKEN ? "npx wrangler deploy" : `echo ${ADMIN_TOKEN} | npx wrangler secret put ADMIN_TOKEN`),
        learned: "vars are plain text in your config. Secrets are set with npx wrangler secret put NAME, and nobody can read them back. For local runs, put secrets in .dev.vars and keep that file out of git.",
        quiz: quiz("What is the difference between a var and a secret?", "A secret's value is hidden after you set it. A var is plain text in your config", "A var is faster", "Secrets only work on your laptop", 0),
        open: { file: "wrangler.jsonc" },
        prepare: (h) => {
            h.write("wrangler.jsonc", wranglerJsonc({ ADMIN_TOKEN }));
            workerDeploy(h);
        },
        fix: { label: "Edit wrangler.jsonc for me", file: "wrangler.jsonc", apply: (h) => h.write("wrangler.jsonc", wranglerJsonc({ ENVIRONMENT: "staging" })) },
        check: (h) => {
            const w = h.cf.worker;
            return !!w && w.vars.ENVIRONMENT === "staging" && w.vars.ADMIN_TOKEN === undefined && h.cf.secrets.ADMIN_TOKEN !== undefined && !h.files["wrangler.jsonc"].includes(ADMIN_TOKEN);
        },
        solve: [(h) => h.write("wrangler.jsonc", wranglerJsonc({ ENVIRONMENT: "staging" })), `echo ${ADMIN_TOKEN} | npx wrangler secret put ADMIN_TOKEN`, "npx wrangler deploy", `curl ${WORKER_URL}/api/config`],
    },
    {
        id: "worker-tail",
        world: 1,
        icon: "📜",
        title: "Watch the logs",
        story: "A player says the API feels slow. Before you guess, look. npx wrangler tail shows the requests your deployed Worker is handling, and any errors.",
        goal: "Call your Worker at least twice with curl, then run npx wrangler tail and find your requests in it.",
        hint: (h) => (h.flag("healthHits") > 1 ? "npx wrangler tail" : `curl ${WORKER_URL}/api/health`),
        learned: "npx wrangler tail streams live logs from the deployed Worker: every request, console.log lines and errors. It is the first thing to open when something fails in production.",
        quiz: quiz("What does npx wrangler tail show?", "Live logs and errors from your deployed Worker", "The files in your project", "Your monthly bill", 1),
        prepare: (h) => {
            h.flags.tailRan = false;
            h.flags.tailLines = 0;
            h.cf.logs = [];
        },
        check: (h) => h.flags.tailRan === true && h.flag("tailLines") >= 2,
        solve: [`curl ${WORKER_URL}/api/health`, `curl ${WORKER_URL}/api/config`, "npx wrangler tail"],
    },

    // ================= World 3: Supabase project and keys =================
    {
        id: "sb-project",
        world: 2,
        icon: "🗄",
        title: "Create the project",
        story: "Players need accounts and a place to save progress. Supabase gives you Postgres, sign-in and an API in one project. In the Supabase dashboard you make a project and get two kinds of keys.",
        goal: "In Services > Supabase create a project. Then look at its two keys.",
        hint: "Services > Supabase > Create project.",
        learned: "A Supabase project has a URL and API keys. The publishable key (sb_publishable_...) is safe in the browser. The secret key (sb_secret_...) is for servers only. Older projects call them anon and service_role.",
        quiz: quiz("Where do you find your project's API keys?", "In the project's dashboard under Settings, API Keys", "In your .gitignore", "In the browser's address bar", 0),
        open: { panel: "supabase" },
        fix: { label: "Create it for me", panel: "supabase", apply: (h) => { sbCreateProject(h, "javiz-games"); } },
        check: (h) => !!h.sb.project,
        solve: [(h) => { sbCreateProject(h, "javiz-games"); }],
    },
    {
        id: "sb-env-keys",
        world: 2,
        icon: "🧩",
        title: "Which key goes where",
        story: "Your teammate pasted the SECRET key as the browser key in .env. Next.js copies every NEXT_PUBLIC_ value into the JavaScript that every visitor downloads. The secret key bypasses all your access rules.",
        goal: "In .env set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to the publishable key. Move the secret key to .dev.vars as SUPABASE_SECRET_KEY.",
        hint: (h) => `.env gets the publishable key: ${h.sb.project?.keys.publishable}. .dev.vars gets SUPABASE_SECRET_KEY=${h.sb.project?.keys.secret}`,
        learned: "Only the publishable key may live in a NEXT_PUBLIC_ variable. The secret key bypasses Row Level Security, so it stays on servers (Worker secrets, .dev.vars locally).",
        quiz: quiz("Which key may be inside the browser bundle?", "The publishable key (sb_publishable_...)", "The secret key (sb_secret_...)", "Both, if the code is minified", 2),
        open: { file: ".env" },
        prepare: (h) => {
            const k = secrets(h);
            h.write(".env", `# Read by Next.js when you run "npm run build". Only NEXT_PUBLIC_ values reach the browser.\nNEXT_PUBLIC_SUPABASE_URL=${h.sb.project!.url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${k.secret}\n`);
        },
        fix: {
            label: "Fix .env and .dev.vars for me",
            file: ".env",
            apply: (h) => {
                const k = secrets(h);
                h.write(".env", `# Read by Next.js when you run "npm run build". Only NEXT_PUBLIC_ values reach the browser.\nNEXT_PUBLIC_SUPABASE_URL=${h.sb.project!.url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${k.publishable}\n`);
                h.write(".dev.vars", `${(h.files[".dev.vars"] ?? "").replace(/^SUPABASE_SECRET_KEY=.*\n?/m, "")}SUPABASE_SECRET_KEY=${k.secret}\n`);
            },
        },
        check: (h) => {
            const env = h.env();
            const p = h.sb.project;
            if (!p) return false;
            const publicVars = Object.entries(env).filter(([k]) => k.startsWith("NEXT_PUBLIC_"));
            return env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY === p.keys.publishable && publicVars.every(([, v]) => findSecretKey(v) === null) && parseDotenv(h.files[".dev.vars"] ?? "").SUPABASE_SECRET_KEY === p.keys.secret;
        },
        solve: [
            (h) => {
                const k = secrets(h);
                h.write(".env", `NEXT_PUBLIC_SUPABASE_URL=${h.sb.project!.url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${k.publishable}\n`);
                h.write(".dev.vars", `${h.files[".dev.vars"] ?? ""}SUPABASE_SECRET_KEY=${k.secret}\n`);
            },
        ],
    },
    {
        id: "sb-leak",
        world: 2,
        icon: "🚨",
        title: "Incident: a secret key on the internet",
        story: "A player emails you: \"Your site ships a key that starts with sb_secret_.\" Someone pasted it into app/lib/supabase.ts, and it is live in the bundle. Find it, remove it, redeploy, and make the old key useless.",
        goal: "Find it with grep -r sb_secret out. Fix app/lib/supabase.ts to use the env key, rebuild, redeploy to production, and rotate the secret key in Services > Supabase.",
        hint: (h) => {
            if (h.files["app/lib/supabase.ts"]?.includes("sb_secret_")) return "Open app/lib/supabase.ts and use process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.";
            if (!latestProduction(h) || Object.values(latestProduction(h)!.bundle).some((t) => findSecretKey(t))) return "npm run build, then the deploy command, then rotate the key.";
            return "Services > Supabase > Rotate secret key.";
        },
        learned: "A key that reached the browser is burned, even after you delete it: rotate it. Make a new secret key, delete the old one, and update every place that used it.",
        quiz: quiz("A secret key was published in your site. What now?", "Rotate it: create a new key and delete the old one", "Delete the commit and hope nobody saw it", "Nothing, secret and publishable keys are the same", 1),
        open: { file: "app/lib/supabase.ts" },
        prepare: (h, sh) => {
            h.write("app/lib/supabase.ts", supabaseTsWithLiteral(secrets(h).secret, h.sb.project!.url));
            sh.exec("npm run build");
            sh.exec(DEPLOY_OUT);
        },
        fix: { label: "Fix supabase.ts for me", file: "app/lib/supabase.ts", apply: (h) => h.write("app/lib/supabase.ts", starterFiles()["app/lib/supabase.ts"]) },
        check: (h) => {
            const d = latestProduction(h);
            const p = h.sb.project;
            return !!d && !!p && p.revoked.length > 0 && Object.values(d.bundle).every((t) => findSecretKey(t) === null) && !(h.files["app/lib/supabase.ts"] ?? "").includes("sb_secret_") && d.bundle["index.html"] !== undefined;
        },
        solve: [(h) => h.write("app/lib/supabase.ts", starterFiles()["app/lib/supabase.ts"]), "npm run build", DEPLOY_OUT, (h) => { sbRotateSecret(h); }],
    },
    {
        id: "sb-link",
        world: 2,
        icon: "🔗",
        title: "Link the Supabase CLI",
        story: "Database changes should be files in your repo, not clicks. The Supabase CLI applies them to your project, but first it must know who you are and which project you mean.",
        goal: "Run supabase login, supabase init, and supabase link with your project ref.",
        hint: (h) => (!h.sb.cli.loggedIn ? "npx supabase login" : h.files["supabase/config.jsonc"] === undefined ? "npx supabase init" : `npx supabase link --project-ref ${PROJECT_REF}`),
        learned: "supabase login stores an access token, supabase init makes the supabase/ folder, and supabase link --project-ref REF ties the folder to your hosted project. The ref is the 20-letter id in your project URL.",
        quiz: quiz("What is the project ref?", "The 20-letter id of your Supabase project", "Your Git branch name", "Your secret key", 2),
        check: (h) => h.sb.cli.loggedIn && h.files["supabase/config.jsonc"] !== undefined && h.sb.cli.linkedRef === h.sb.project?.ref,
        solve: ["npx supabase login", "npx supabase init", `npx supabase link --project-ref ${PROJECT_REF}`],
    },

    // ================= World 4: Players and RLS =================
    {
        id: "auth-signin",
        world: 3,
        icon: "✉",
        title: "Let players sign in",
        story: "Players should not need a password. A magic link is an email with a sign-in link. GitHub sign-in is OAuth. Both are one call in supabase-js.",
        goal: "Write app/lib/auth.ts with supabase.auth.signInWithOtp({ email, options: { emailRedirectTo } }) and signInWithOAuth({ provider: \"github\", options: { redirectTo } }). Then try the magic link in Services > Supabase.",
        hint: "Open app/lib/auth.ts. Both calls need a redirect URL so the player comes back to your site. Then use the sign-in box in Services > Supabase.",
        learned: "signInWithOtp({ email }) sends a magic link. signInWithOAuth({ provider }) starts a login with GitHub and others. The redirect option says where the player lands afterwards.",
        quiz: quiz("What does signInWithOtp({ email }) do?", "It emails a magic link so the player signs in without a password", "It creates a Postgres table", "It checks a payment", 0),
        open: { file: "app/lib/auth.ts" },
        fix: { label: "Write auth.ts for me", file: "app/lib/auth.ts", apply: (h) => h.write("app/lib/auth.ts", AUTH_TS) },
        check: (h) => {
            const a = analyzeAuth(h.files["app/lib/auth.ts"] ?? "");
            return a.magicLink && a.magicLinkRedirect && a.oauth === "github" && a.oauthRedirect && !a.removedV1Api && h.sb.session !== null;
        },
        solve: [(h) => h.write("app/lib/auth.ts", AUTH_TS), (h) => { sbSignIn(h, "bob@example.com"); sbSignIn(h, "alice@example.com"); }],
    },
    {
        id: "db-progress",
        world: 3,
        icon: "📦",
        title: "A table, made with a migration",
        story: "Each player saves progress per game. That is a table: progress(user_id, game, data) with one row per player and game. You create it with a migration, a SQL file in supabase/migrations that the CLI applies in order.",
        goal: "Run supabase migration new, write create table public.progress in the new file, and push it with supabase db push --remote.",
        hint: (h) => (migrationFiles(h).length === 0 ? "npx supabase migration new create_progress" : h.sb.applied.length === 0 && (h.files[latestMigration(h)] ?? "") === "" ? "Open the new file in supabase/migrations and write the create table." : PUSH),
        learned: "A migration is a SQL file. supabase migration new NAME makes it, supabase db push --remote applies the new ones to your project. Defaults like auth.uid() fill in user_id for you.",
        quiz: quiz("Why use migration files instead of clicking in the dashboard?", "The changes are files you can review, repeat and keep in git", "Clicking cannot create tables", "Migrations are always faster", 1),
        open: { file: "supabase/migrations" },
        fix: { label: "Write the table for me", file: "supabase/migrations", apply: (h, sh) => newMigration("create_progress", SQL_PROGRESS)(h, sh) },
        check: (h) => {
            const t = h.sb.db.tables.progress;
            const col = (n: string) => t?.columns.find((c) => c.name === n);
            return !!t && col("user_id")?.type === "uuid" && /auth\.uid\(\)/i.test(col("user_id")?.default ?? "") && !!col("game") && col("data")?.type === "jsonb" && t.uniques.some((u) => u.length === 2 && u.includes("user_id") && u.includes("game"));
        },
        solve: [newMigration("create_progress", SQL_PROGRESS), PUSH],
    },
    {
        id: "rls-enable",
        world: 3,
        icon: "🚪",
        title: "Incident: everyone can read everything",
        story: "Alice and Bob have saved progress. Try the curl in the hint: with only the publishable key, anyone on the internet reads every player's rows. Row Level Security is off.",
        goal: "Run the curl to see the leak. Then enable RLS on progress with a new migration and push it. The same curl must return [].",
        hint: (h) => curlAs(h, null, "progress"),
        learned: "alter table ... enable row level security closes the table. With RLS on and no policy, the publishable key sees no rows at all. Policies then open exactly what you choose.",
        quiz: quiz("RLS is on and the table has no policies. What can the publishable key read?", "Nothing: zero rows", "Everything", "Only the newest row", 2),
        open: { file: "supabase/migrations" },
        prepare: (h) => seedProgress(h),
        fix: { label: "Write the migration for me", file: "supabase/migrations", apply: (h, sh) => newMigration("enable_rls_progress", SQL_RLS_ENABLE)(h, sh) },
        check: (h) => !!h.sb.db.tables.progress?.rls && rowsOf(probe(h).get("progress", ANON)).length === 0 && h.sb.applied.length >= 2,
        solve: [newMigration("enable_rls_progress", SQL_RLS_ENABLE), PUSH],
    },
    {
        id: "rls-read",
        world: 3,
        icon: "👀",
        title: "A policy to read your own rows",
        story: "Now Alice cannot even read her own progress. A policy is a rule attached to the table. This one says: a signed-in player may SELECT a row when its user_id equals their own id, auth.uid().",
        goal: "Add a SELECT policy for signed-in players (to authenticated) using auth.uid() = user_id. Push it. Alice must see only Alice's rows.",
        hint: (h) => `${curlAs(h, "jwt-alice", "progress")}   (should show only Alice)`,
        learned: "create policy ... for select to authenticated using ((select auth.uid()) = user_id) adds a hidden WHERE clause to every read. Wrap auth.uid() in (select ...) as the Supabase docs do.",
        quiz: quiz("What does using ((select auth.uid()) = user_id) mean?", "Only rows whose user_id is the signed-in user's id are visible", "Everyone can read every row", "Only the project owner can read", 0),
        open: { file: "supabase/migrations" },
        fix: { label: "Write the policy for me", file: "supabase/migrations", apply: (h, sh) => newMigration("read_own_progress", SQL_READ_POLICY)(h, sh) },
        check: (h) => progressReadOk(h),
        solve: [newMigration("read_own_progress", SQL_READ_POLICY), PUSH],
    },
    {
        id: "rls-write",
        world: 3,
        icon: "✍",
        title: "USING vs WITH CHECK",
        story: "Reading is safe. Writing needs more care. USING says which existing rows a player may touch. WITH CHECK says what the new row is allowed to look like. Without it, Alice could save a row that belongs to Bob.",
        goal: "Add an INSERT policy (WITH CHECK) and an UPDATE policy (USING and WITH CHECK) for the owner. Push them. Alice must not be able to write Bob's rows.",
        hint: (h) => `Try as Alice: curl -X POST '${SUPABASE_URL}/rest/v1/progress' -H 'apikey: ${h.sb.project?.keys.publishable}' -H 'Authorization: Bearer jwt-alice' -H 'Content-Type: application/json' -d '{"user_id":"${UID.bob}","game":"chess","data":{}}'`,
        learned: "INSERT policies only have WITH CHECK. UPDATE policies have USING (which rows) and WITH CHECK (what they may become). An UPDATE without WITH CHECK reuses USING, but writing both makes the rule clear.",
        quiz: quiz("What is the difference between USING and WITH CHECK?", "USING picks the existing rows you may touch, WITH CHECK validates the row being written", "They are the same", "USING is only for inserts", 1),
        open: { file: "supabase/migrations" },
        fix: { label: "Write the policies for me", file: "supabase/migrations", apply: (h, sh) => newMigration("write_own_progress", SQL_WRITE_POLICIES)(h, sh) },
        check: (h) => progressWriteOk(h),
        solve: [newMigration("write_own_progress", SQL_WRITE_POLICIES), PUSH],
    },
    {
        id: "progress-save",
        world: 3,
        icon: "💾",
        title: "Save progress from the game",
        story: "The database is locked down properly. Now the game itself can save and load progress with supabase-js. One row per player and game means the save must be an upsert, not a plain insert.",
        goal: "Write app/lib/progress.ts: saveProgress with .upsert(..., { onConflict: \"user_id,game\" }) and loadProgress with .select().",
        hint: "Open app/lib/progress.ts. supabase.from(\"progress\").upsert({ game, data }, { onConflict: \"user_id,game\" }). user_id fills in by itself (default auth.uid()).",
        learned: "upsert inserts the first save and updates later ones. onConflict names the unique key (user_id, game). With RLS, the browser can use the publishable key safely.",
        quiz: quiz("Why upsert instead of insert?", "The second save of a game updates the row instead of failing on the unique key", "Upsert encrypts the data", "Insert is not allowed by RLS", 2),
        open: { file: "app/lib/progress.ts" },
        fix: { label: "Write progress.ts for me", file: "app/lib/progress.ts", apply: (h) => h.write("app/lib/progress.ts", PROGRESS_TS) },
        check: (h) => {
            const a = analyzeProgress(h.files["app/lib/progress.ts"] ?? "");
            if (!a.table || !a.writes || !a.reads) return false;
            const p = probe(h);
            const save = () => (a.usesUpsert ? upsertRow(p.db, "progress", { game: "chess", data: { level: 1 } }, { onConflict: a.onConflict ?? "" }, ALICE) : insertRow(p.db, "progress", { game: "chess", data: { level: 1 } }, ALICE));
            return !("error" in save()) && !("error" in save());
        },
        solve: [(h) => h.write("app/lib/progress.ts", PROGRESS_TS)],
    },

    // ================= World 5: Lemon Squeezy store =================
    {
        id: "ls-store",
        world: 4,
        icon: "🍋",
        title: "A test-mode product",
        story: "Heads up: Lemon Squeezy has stopped new sign-ups and will stop processing payments on 31 March 2027, so you cannot open a brand new store there. The steps you learn here (signed webhooks, custom data, entitlements) are the same with other payment providers, so treat it as a worked example.",
        goal: "In Services > Lemon Squeezy stay in Test mode. Create the product Galaxy Pack with one one-time variant, and publish it.",
        hint: "Services > Lemon Squeezy: product name, variant name, type One-time, a price, then Create. Then press Publish.",
        learned: "A product holds one or more variants, and each variant has a price and a type: one-time or subscription. Test mode lets you try everything with fake cards. Check the Lemon Squeezy pricing page for fees.",
        quiz: quiz("Why start in test mode?", "Test orders use fake cards, so you can try webhooks without real money", "It is cheaper per sale", "Live mode has no webhooks", 0),
        open: { panel: "lemon" },
        fix: { label: "Create and publish it for me", panel: "lemon", apply: (h) => { lsSetTestMode(h, true); lsCreateProduct(h, { name: "Galaxy Pack", variantName: "Default", kind: "one_time", price: 9 }); lsPublish(h, h.ls.products[h.ls.products.length - 1].id); } },
        check: (h) => h.ls.testMode && h.ls.products.some((p) => p.status === "published" && p.testMode && h.ls.variants.some((v) => v.productId === p.id && v.kind === "one_time" && v.price > 0)),
        solve: [(h) => { lsSetTestMode(h, true); lsCreateProduct(h, { name: "Galaxy Pack", variantName: "Default", kind: "one_time", price: 9 }); lsPublish(h, h.ls.products[h.ls.products.length - 1].id); }],
    },
    {
        id: "ls-api",
        world: 4,
        icon: "🔌",
        title: "Talk to the API with curl",
        story: "Lemon Squeezy has no command-line tool. Everything beyond the dashboard goes through its HTTP API at https://api.lemonsqueezy.com. It follows JSON:API, so two headers are required, and you prove who you are with a Bearer API key.",
        goal: "Create a test-mode API key in Services > Lemon Squeezy. Then list your products with curl, with both headers.",
        hint: (h) => (h.ls.apiKeys.length === 0 ? "Services > Lemon Squeezy > Create API key." : `curl https://api.lemonsqueezy.com/v1/products -H 'Accept: application/vnd.api+json' -H 'Content-Type: application/vnd.api+json' -H 'Authorization: Bearer ${h.ls.apiKeys[0]}'`),
        learned: "Every request to https://api.lemonsqueezy.com needs Accept: application/vnd.api+json and Content-Type: application/vnd.api+json, plus Authorization: Bearer YOUR_KEY. A test-mode key only sees test-mode data. Never put the key in browser code.",
        quiz: quiz("Which header makes the API answer in its JSON:API format?", "Accept: application/vnd.api+json", "X-Format: json", "Content-Type: text/plain", 1),
        open: { panel: "lemon" },
        fix: { label: "Create a key for me", panel: "lemon", apply: (h) => { lsCreateApiKey(h); } },
        check: (h) => h.flags.lsApiOk === true,
        solve: [(h) => { lsCreateApiKey(h); }, (h, sh) => { sh.exec(`curl https://api.lemonsqueezy.com/v1/products -H 'Accept: application/vnd.api+json' -H 'Content-Type: application/vnd.api+json' -H 'Authorization: Bearer ${h.ls.apiKeys[0]}'`); }],
    },
    {
        id: "ls-checkout-link",
        world: 4,
        icon: "🛒",
        title: "A checkout link that knows the player",
        story: "A purchase must unlock the right player. Lemon Squeezy lets you add custom data to the checkout link. Whatever you pass comes back in every webhook for that order, under meta.custom_data.",
        goal: "Write app/lib/checkout.ts so buildCheckoutUrl(userId) adds checkout[custom][user_id] to the link of your variant.",
        hint: (h) => `Link format: https://${STORE_SLUG}.lemonsqueezy.com/checkout/buy/<variant>?checkout[custom][user_id]=<id>. Your variant is ${h.ls.variants[0]?.slug}.`,
        learned: "Add ?checkout[custom][user_id]=THE_ID to the checkout link. The webhook then carries it in meta.custom_data.user_id. Pass only what you need, and never a secret.",
        quiz: quiz("Where does your custom user_id show up in the webhook?", "In meta.custom_data.user_id", "In the X-Signature header", "In data.attributes.user_name", 2),
        open: { file: "app/lib/checkout.ts" },
        fix: { label: "Write checkout.ts for me", file: "app/lib/checkout.ts", apply: (h) => h.write("app/lib/checkout.ts", checkoutTs(STORE_SLUG, h.ls.variants[0].slug)) },
        check: (h) => {
            const c = analyzeCheckout(h.files["app/lib/checkout.ts"] ?? "");
            const v = h.ls.variants[0];
            return c.buyUrl && c.customUserId && !c.hardcodedUser && !!v && h.files["app/lib/checkout.ts"].includes(v.slug);
        },
        solve: [(h) => h.write("app/lib/checkout.ts", checkoutTs(STORE_SLUG, h.ls.variants[0].slug))],
    },
    {
        id: "ls-webhook",
        world: 4,
        icon: "📨",
        title: "Create the webhook",
        story: "When someone pays, Lemon Squeezy calls a URL you choose: a webhook. It signs each call with a secret that you pick. Your Worker needs the very same secret to check the signature, so it goes in both places.",
        goal: "In Services > Lemon Squeezy create a webhook to your Worker URL + /webhooks/lemonsqueezy with the events order_created and order_refunded and a signing secret. Put the same secret on the Worker: npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET.",
        hint: (h) => (h.ls.webhooks.length === 0 ? `URL: ${WEBHOOK_URL}  (secret: 6 to 40 characters, for example ${SIGNING_SECRET})` : `echo ${h.ls.webhooks[0].secret} | npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET`),
        learned: "A webhook needs a callback URL, a signing secret of 6 to 40 characters and a list of events. For one-time sales subscribe to order_created and order_refunded. For subscriptions add subscription_created, subscription_updated and subscription_cancelled.",
        quiz: quiz("What is the signing secret for?", "It lets your Worker prove a call really came from Lemon Squeezy", "It logs you in to Lemon Squeezy", "It encrypts the checkout page", 0),
        open: { panel: "lemon" },
        fix: { label: "Set it up for me", panel: "lemon", apply: (h, sh) => { lsCreateWebhook(h, { url: WEBHOOK_URL, secret: SIGNING_SECRET, events: ["order_created", "order_refunded"] }); sh.exec(`echo ${SIGNING_SECRET} | npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET`); } },
        check: (h) => {
            const w = h.ls.webhooks[0];
            return !!w && w.url === WEBHOOK_URL && w.events.includes("order_created") && w.events.includes("order_refunded") && h.cf.secrets.LEMONSQUEEZY_WEBHOOK_SECRET === w.secret && h.cf.worker?.vars.LEMONSQUEEZY_WEBHOOK_SECRET === undefined;
        },
        solve: [(h, sh) => { lsCreateWebhook(h, { url: WEBHOOK_URL, secret: SIGNING_SECRET, events: ["order_created", "order_refunded"] }); sh.exec(`echo ${SIGNING_SECRET} | npx wrangler secret put LEMONSQUEEZY_WEBHOOK_SECRET`); }],
    },

    // ================= World 6: The webhook handler =================
    {
        id: "worker-supabase",
        world: 5,
        icon: "🔌",
        title: "Give the Worker its keys",
        story: "The Worker will write who paid into Supabase. It needs the project URL and the secret key, which bypasses RLS. The URL is not secret. The key is.",
        goal: "Add SUPABASE_URL as a var in wrangler.jsonc, store the secret key with wrangler secret put SUPABASE_SECRET_KEY, and deploy.",
        hint: (h) => (h.cf.secrets.SUPABASE_SECRET_KEY ? "npx wrangler deploy" : `echo ${h.sb.project?.keys.secret} | npx wrangler secret put SUPABASE_SECRET_KEY`),
        learned: "Settings that are not secret go in vars. The secret key goes in a Worker secret, so it never touches git or the browser.",
        quiz: quiz("Why is SUPABASE_URL a var but the secret key a secret?", "The URL is public, the secret key must stay hidden", "Both should be vars", "Both should be secrets", 1),
        open: { file: "wrangler.jsonc" },
        fix: { label: "Do it for me", file: "wrangler.jsonc", covers: 3, apply: (h, sh) => { h.write("wrangler.jsonc", workerVars(h, "staging")); sh.exec(`echo ${h.sb.project!.keys.secret} | npx wrangler secret put SUPABASE_SECRET_KEY`); sh.exec("npx wrangler deploy"); } },
        check: (h) => h.cf.worker?.vars.SUPABASE_URL === h.sb.project?.url && h.cf.secrets.SUPABASE_SECRET_KEY === h.sb.project?.keys.secret && h.cf.worker?.vars.SUPABASE_SECRET_KEY === undefined,
        solve: [(h) => h.write("wrangler.jsonc", workerVars(h, "staging")), (h, sh) => { sh.exec(`echo ${h.sb.project!.keys.secret} | npx wrangler secret put SUPABASE_SECRET_KEY`); }, "npx wrangler deploy"],
    },
    {
        id: "entitlements-table",
        world: 5,
        icon: "🎟",
        title: "A table only the server can write",
        story: "An entitlement row means \"this player paid\". Players may read their own rows. Nobody in a browser may write one, or they could give themselves the paid world. Only the Worker, with the secret key, writes here.",
        goal: "Write a migration: table entitlements (user_id, order_id, status ...), RLS on, a SELECT-own policy, and no insert, update or delete policy. Push it.",
        hint: "create table public.entitlements (...); alter table ... enable row level security; create policy ... for select to authenticated using ((select auth.uid()) = user_id); no other policies.",
        learned: "With RLS on, a table with no INSERT, UPDATE or DELETE policy cannot be changed with the publishable key. Only the secret key (service_role) can, because it bypasses RLS. That is exactly what the webhook needs.",
        quiz: quiz("Why does entitlements have no INSERT policy?", "Then only the secret key can insert, so players cannot grant themselves access", "Postgres does not allow insert policies", "Insert policies are slow", 2),
        open: { file: "supabase/migrations" },
        fix: { label: "Write the migration for me", file: "supabase/migrations", apply: (h, sh) => newMigration("create_entitlements", SQL_ENTITLEMENTS)(h, sh) },
        check: (h) => entitlementsOk(h),
        solve: [newMigration("create_entitlements", SQL_ENTITLEMENTS), PUSH],
    },
    {
        id: "hook-raw-body",
        world: 5,
        icon: "🚨",
        title: "Incident: webhooks fail with 401",
        story: "In Lemon Squeezy every delivery is red: 401 Invalid signature, three attempts each. Alice paid, but her paid world is still locked. A teammate's handler parses the JSON first and signs a re-written copy.",
        goal: "Fix handleWebhook in worker/src/index.ts: read the raw body with request.text(), check the signature on it, only then JSON.parse. Deploy, then Resend the failed delivery in Services > Lemon Squeezy.",
        hint: "const raw = await request.text(); ... hmacHex(secret, raw) ... then const payload = JSON.parse(raw);  Then: npx wrangler deploy, and Resend.",
        learned: "The signature is an HMAC-SHA256 of the exact bytes Lemon Squeezy sent. Parsing the JSON and writing it out again changes those bytes (escaped slashes, unicode), so the hash no longer matches. Read request.text() first.",
        quiz: quiz("Why must you check the signature on the raw body?", "Parsing and re-writing JSON can change the bytes, so the hash would not match", "Raw text is faster", "JSON.parse is unsafe", 1),
        open: { file: "worker/src/index.ts" },
        prepare: (h, sh) => {
            h.write("worker/src/index.ts", handlerSource({ stage: "broken" }));
            sh.exec("npx wrangler deploy");
            const a = alice(h);
            if (a) lsCheckout(h, a.email);
        },
        fix: handlerFix("Fix the handler for me", { stage: "raw" }),
        check: (h) => {
            const i = deployedInfo(h);
            const d = lastDelivery(h);
            return i.verifies && !i.parseBeforeVerify && !i.bodyReadTwice && i.secretFromEnv && i.hex && !!d && d.attempts.some((a) => a.status === 200) && entRows(h).some((r) => r.order_id === d.orderId && r.user_id === UID.alice);
        },
        solve: [(h) => h.write("worker/src/index.ts", handlerSource({ stage: "raw" })), "npx wrangler deploy", (h) => { const d = lastDelivery(h); if (d) lsResend(h, d.id); }],
    },
    {
        id: "hook-constant-time",
        world: 5,
        icon: "⏱",
        title: "Compare in constant time, then attack yourself",
        story: "signature !== expected stops at the first different character. With enough tries an attacker can measure that and guess a signature. A constant-time compare always takes the same time. Then try to fool your own endpoint.",
        goal: "Use crypto.subtle.timingSafeEqual (check the lengths first), deploy, then run both attacks in Services > Cloudflare > Attack your own endpoint. Both must answer 401.",
        hint: "const a = new TextEncoder().encode(signature); const b = new TextEncoder().encode(expected); if (a.byteLength !== b.byteLength || !crypto.subtle.timingSafeEqual(a, b)) return 401",
        learned: "In a Worker, crypto.subtle.timingSafeEqual(a, b) compares two buffers without leaking where they differ. Compare lengths yourself first. A forged request or a tampered body must always get 401.",
        quiz: quiz("What does a constant-time comparison protect against?", "Timing attacks that guess a signature one character at a time", "Slow servers", "Duplicate webhooks", 0),
        open: { file: "worker/src/index.ts" },
        prepare: (h) => {
            h.flags.forgedRejected = 0;
            h.flags.tamperedRejected = 0;
            h.flags.forgedAccepted = 0;
        },
        fix: handlerFix("Write the safe handler for me", { stage: "safe" }),
        check: (h) => {
            const i = deployedInfo(h);
            return i.verifies && i.constantTime && !i.insecureCompare && h.flag("forgedRejected") >= 1 && h.flag("tamperedRejected") >= 1 && h.flag("forgedAccepted") === 0;
        },
        solve: [(h) => h.write("worker/src/index.ts", handlerSource({ stage: "safe" })), "npx wrangler deploy", (h) => { attackForged(h, false); attackForged(h, true); attackTampered(h); }],
    },
    {
        id: "hook-idempotent",
        world: 5,
        icon: "♻",
        title: "The same webhook, twice",
        story: "Lemon Squeezy retries any answer that is not 200, and sometimes a 200 gets lost. So the same event can arrive twice. Try Resend on the last delivery: a handler that blindly inserts either doubles the row or crashes on a second delivery.",
        goal: "Make the handler idempotent: upsert on order_id with ignoreDuplicates, plus a unique constraint on entitlements.order_id (new migration). Push, deploy, then Resend a delivery. There must still be exactly one row per order.",
        hint: "supabase.from(\"entitlements\").upsert(row, { onConflict: \"order_id\", ignoreDuplicates: true })  and  alter table public.entitlements add constraint entitlements_order_id_key unique (order_id);",
        learned: "Use the order id as the idempotency key. A unique constraint makes the database refuse duplicates, and upsert with ignoreDuplicates turns a repeat into a harmless no-op that still answers 200.",
        quiz: quiz("What identifies a purchase so you can ignore repeats?", "The order id", "The time the webhook arrived", "The customer's name", 1),
        open: { file: "worker/src/index.ts" },
        prepare: (h) => {
            h.flags.duplicateHandled = false;
        },
        fix: handlerFix("Write the handler for me", { stage: "safe", idempotent: true }),
        check: (h) => {
            const i = deployedInfo(h);
            const t = h.sb.db.tables.entitlements;
            const perOrder = new Map<string, number>();
            for (const r of entRows(h)) perOrder.set(String(r.order_id), (perOrder.get(String(r.order_id)) ?? 0) + 1);
            return i.idempotent === "upsert" && !!t?.uniques.some((u) => u.length === 1 && u[0] === "order_id") && h.flags.duplicateHandled === true && [...perOrder.values()].every((n) => n === 1);
        },
        solve: [(h) => h.write("worker/src/index.ts", handlerSource({ stage: "safe", idempotent: true })), newMigration("unique_order_id", SQL_UNIQUE_ORDER), PUSH, "npx wrangler deploy", (h) => { const d = lastDelivery(h); if (d) lsResend(h, d.id); }],
    },
    {
        id: "hook-test-mode",
        world: 5,
        icon: "🧪",
        title: "Test orders must not unlock production",
        story: "In test mode every order is fake, and every webhook says test_mode: true. A Worker running as production must not give real access for those.",
        goal: "Make the handler ignore orders with test_mode when env.ENVIRONMENT is \"production\". Deploy with ENVIRONMENT=production, make a test purchase as Bob (Services > Lemon Squeezy) and see it ignored. Then set ENVIRONMENT back to staging and deploy.",
        hint: "if (payload.data.attributes.test_mode && env.ENVIRONMENT === \"production\") return new Response(\"ignored test order\", { status: 200 });",
        learned: "Every order and webhook carries test_mode. Test and live data must never mix: a production Worker ignores test orders (and still answers 200, so nothing is retried).",
        quiz: quiz("A test-mode webhook reaches your production Worker. What should it do?", "Ignore it and answer 200", "Unlock the player anyway", "Answer 500 so it is retried", 2),
        open: { file: "worker/src/index.ts" },
        prepare: (h) => {
            h.flags.testOrderIgnored = false;
        },
        fix: handlerFix("Write the handler for me", { stage: "safe", idempotent: true, testMode: true }),
        check: (h) => deployedInfo(h).checksTestMode && h.flags.testOrderIgnored === true && h.cf.worker?.vars.ENVIRONMENT === "staging",
        solve: [
            (h) => h.write("worker/src/index.ts", handlerSource({ stage: "safe", idempotent: true, testMode: true })),
            (h) => h.write("wrangler.jsonc", workerVars(h, "production")),
            "npx wrangler deploy",
            (h) => { lsCheckout(h, "bob@example.com"); },
            (h) => h.write("wrangler.jsonc", workerVars(h, "staging")),
            "npx wrangler deploy",
        ],
    },

    // ================= World 7: Go paid =================
    {
        id: "paid-gate",
        world: 6,
        icon: "🔒",
        title: "A paid world the database protects",
        story: "The levels of the paid world must not be in your JavaScript, because anyone can read JavaScript. Put them in a table. A policy then returns them only to players who have an active entitlement.",
        goal: "Write a migration: table paid_levels with RLS and a SELECT policy that checks for an active row in entitlements for auth.uid(). Add a few levels. Push it.",
        hint: "using ( exists ( select 1 from public.entitlements e where e.user_id = (select auth.uid()) and e.status = 'active' ) )",
        learned: "A policy can look at another table. Here the question \"did this player pay and is it still active?\" is answered inside the database, for every request, with no code in the browser to trick.",
        quiz: quiz("Why does the policy check status = 'active'?", "So a refunded player loses access", "Postgres requires it", "It makes the query faster", 0),
        open: { file: "supabase/migrations" },
        fix: { label: "Write the migration for me", file: "supabase/migrations", apply: (h, sh) => newMigration("create_paid_levels", SQL_PAID)(h, sh) },
        check: (h) => paidGateOk(h),
        solve: [newMigration("create_paid_levels", SQL_PAID), PUSH],
    },
    {
        id: "paid-client",
        world: 6,
        icon: "🕵",
        title: "Never trust the browser",
        story: "Open app/lib/entitlement.ts. It unlocks the paid world when the address has ?paid=true or localStorage says so. Anyone can type that. Try it as a visitor in Services > Your game.",
        goal: "Rewrite app/lib/entitlement.ts to load paid_levels from Supabase instead. Then, as a visitor with ?paid=true, the world must stay locked.",
        hint: "supabase.from(\"paid_levels\").select(\"id, title\"). No URL parameters, no localStorage.",
        learned: "Anything the browser says about itself can be faked: query parameters, localStorage, cookies you set yourself. Only a check the server (here the database policy) makes counts.",
        quiz: quiz("Why is ?paid=true not a real check?", "Anyone can type it, only the server can be trusted", "It is too long for a URL", "Browsers block it", 1),
        open: { file: "app/lib/entitlement.ts" },
        prepare: (h) => {
            h.flags.visitorBlocked = false;
        },
        fix: { label: "Rewrite entitlement.ts for me", file: "app/lib/entitlement.ts", apply: (h) => h.write("app/lib/entitlement.ts", ENTITLEMENT_TS) },
        check: (h) => {
            const c = analyzeEntitlementClient(h.files["app/lib/entitlement.ts"] ?? "");
            return c.readsServer && !c.trustsBrowser && h.flags.visitorBlocked === true;
        },
        solve: [(h) => h.write("app/lib/entitlement.ts", ENTITLEMENT_TS), (h) => { tryOpen(h, null, true); }],
    },
    {
        id: "paid-end-to-end",
        world: 6,
        icon: "🎉",
        title: "The full loop",
        story: "Everything is in place. Old test data is cleared. Now run it for real, in test mode: Alice pays, Lemon Squeezy signs a webhook, your Worker verifies it and writes an entitlement, and the database opens the paid world for Alice only.",
        goal: "In Services > Lemon Squeezy use Test checkout as Alice. Check that the delivery shows 200. Then in Your game open the paid world as Alice (unlocked) and as Bob (locked).",
        hint: "Services > Lemon Squeezy > Test checkout > Alice pays. Then Services > Your game > Open as Alice, and Open as Bob.",
        learned: "Paid access exists only because a verified webhook wrote a row that the database checks. The browser never decides. This is the whole pattern: signed webhook, entitlement table, policy.",
        quiz: quiz("What unlocked Alice's paid world?", "A verified webhook wrote an entitlement that the database checks", "The redirect after checkout", "A value in localStorage", 2),
        open: { panel: "lemon" },
        prepare: (h) => {
            h.ls.orders = [];
            h.ls.deliveries = [];
            if (h.sb.db.tables.entitlements) h.sb.db.tables.entitlements.rows = [];
            for (const k of Object.keys(h.flags)) if (k.startsWith("unlocked:") || k.startsWith("locked:")) delete h.flags[k];
            h.bump();
        },
        fix: { label: "Run the purchase for me", panel: "lemon", apply: (h) => { lsCheckout(h, "alice@example.com"); tryOpen(h, "alice@example.com", false); tryOpen(h, "bob@example.com", false); } },
        check: (h) => {
            const d = lastDelivery(h);
            return !!d && d.attempts.some((a) => a.status === 200) && entRows(h).some((r) => r.order_id === d.orderId && r.user_id === UID.alice && r.status === "active") && h.flags["unlocked:alice@example.com"] === true && h.flags["locked:bob@example.com"] === true;
        },
        solve: [(h) => { lsCheckout(h, "alice@example.com"); tryOpen(h, "alice@example.com", false); tryOpen(h, "bob@example.com", false); }],
    },
    {
        id: "paid-refund",
        world: 6,
        icon: "↩",
        title: "A refund takes the world away",
        story: "Alice asks for her money back. Lemon Squeezy sends order_refunded. If your handler ignores that event, she keeps the paid world for free.",
        goal: "Handle order_refunded in the Worker: set the entitlement's status to refunded. Deploy. Refund Alice's order in Services > Lemon Squeezy, then open the paid world as Alice. It must be locked again.",
        hint: "if (event === \"order_refunded\") { await supabase.from(\"entitlements\").update({ status: \"refunded\" }).eq(\"order_id\", String(payload.data.id)); return new Response(\"ok\"); }",
        learned: "A refund is just another event. Update the entitlement and the policy (status = 'active') closes the door. For subscriptions the same idea applies to subscription_cancelled and subscription_expired.",
        quiz: quiz("An order is refunded. What should the Worker do?", "Mark the entitlement refunded so the policy stops returning levels", "Nothing, the player already paid once", "Delete the player's account", 0),
        open: { file: "worker/src/index.ts" },
        prepare: (h) => {
            h.flags.lockedAfterRefund = false;
        },
        fix: handlerFix("Add refund handling for me", { stage: "safe", idempotent: true, testMode: true, refund: true }),
        check: (h) => deployedInfo(h).handlesRefund && entRows(h).some((r) => r.user_id === UID.alice && r.status === "refunded") && h.flags.lockedAfterRefund === true,
        solve: [
            (h) => h.write("worker/src/index.ts", handlerSource({ stage: "safe", idempotent: true, testMode: true, refund: true })),
            "npx wrangler deploy",
            (h) => { const o = h.ls.orders.find((x) => x.email === "alice@example.com"); if (o) lsRefund(h, o.id); },
            (h) => { tryOpen(h, "alice@example.com", false); },
        ],
    },
];

export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);

// ---------- running solutions (the tests and "jump to world" use these) ----------
export function runSteps(h: LaunchHost, sh: LaunchShell, m: Mission): ExecResult | undefined {
    let last: ExecResult | undefined;
    for (const s of m.solve) {
        if (typeof s === "string") last = sh.exec(s);
        else s(h, sh);
    }
    return last;
}

export function prepareMission(h: LaunchHost, sh: LaunchShell, m: Mission) {
    m.prepare?.(h, sh);
}

/** A world as it is when mission `index` starts (every earlier mission done). */
export function hostAt(index: number): { host: LaunchHost; shell: LaunchShell } {
    const host = new LaunchHost();
    const shell = new LaunchShell(host);
    for (let i = 0; i < index; i++) {
        prepareMission(host, shell, missions[i]);
        runSteps(host, shell, missions[i]);
    }
    return { host, shell };
}

export function solveMission(h: LaunchHost, sh: LaunchShell, m: Mission): boolean {
    prepareMission(h, sh, m);
    const last = runSteps(h, sh, m);
    return m.check(h, last);
}
