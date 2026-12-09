// The "Cheat sheet" tab. It is readable without playing. The code blocks come from the same templates the missions check,
// so what you read here is what the tests run. Facts follow the docs listed at the top of missions.ts.

import { AUTH_TS, ENTITLEMENT_TS, PROGRESS_TS, SQL_ENTITLEMENTS, SQL_PAID, SQL_PROGRESS, SQL_READ_POLICY, SQL_RLS_ENABLE, SQL_UNIQUE_ORDER, SQL_WRITE_POLICIES, checkoutTs, handlerSource, wranglerJsonc } from "./templates";

export type Block = { kind: "note" | "warn" | "cmd" | "code"; title?: string; text: string };
export type CheatSection = { id: string; icon: string; title: string; blocks: Block[]; links: { label: string; url: string }[] };

export const CHEAT: CheatSection[] = [
    {
        id: "plan",
        icon: "🗺",
        title: "The plan",
        blocks: [
            { kind: "note", title: "Ship it, log them in, get paid", text: "Cloudflare Pages hosts the static site (the out/ folder). Supabase holds players, progress and who has paid. Lemon Squeezy takes the money and tells a Cloudflare Worker with a signed webhook. The Worker writes a row. A database policy decides who may read the paid levels." },
            { kind: "note", title: "The one rule", text: "The browser never decides who paid. A verified webhook writes an entitlement with the secret key, and Row Level Security checks it on every request." },
            { kind: "warn", title: "Check the pricing pages", text: "Prices and free limits change. This sheet has no numbers on purpose. Use the pricing links at the end of each section." },
            {
                kind: "note",
                title: "Security checklist",
                text: [
                    "1. Only the publishable key (sb_publishable_...) goes in NEXT_PUBLIC_ variables and the browser. The secret key stays in Worker secrets and .dev.vars.",
                    "2. Secrets are set with wrangler secret put, never in vars and never in git.",
                    "3. Deploy the out/ folder, never the project root.",
                    "4. Every table in the public schema: RLS on, then policies. Revoke grants the app does not need.",
                    "5. Webhook handler: read request.text() first, HMAC-SHA256 hex, compare in constant time, then JSON.parse.",
                    "6. Answer 200 when you handled it (Lemon Squeezy retries anything else) and make repeats harmless with the order id.",
                    "7. Ignore test_mode orders in production, and handle order_refunded.",
                    "8. Never trust ?paid=true, localStorage or a redirect page. Ask the database.",
                ].join("\n"),
            },
        ],
        links: [],
    },
    {
        id: "pages",
        icon: "☁",
        title: "Cloudflare Pages",
        blocks: [
            {
                kind: "cmd",
                title: "Log in, build, deploy",
                text: `npx wrangler login
npx wrangler whoami
npm run build                # next.config.ts has output: "export", so this writes out/
npx wrangler pages project create javiz-games --production-branch main
npx wrangler pages deploy out --project-name javiz-games --branch main      # production
npx wrangler pages deploy out --project-name javiz-games --branch preview   # a preview deployment
npx wrangler pages deployment list --project-name javiz-games`,
            },
            { kind: "note", title: "Production and preview", text: "A deployment on the production branch updates javiz-games.pages.dev. Any other branch is a preview: it gets a hash address (HASH.javiz-games.pages.dev) and a branch alias (preview.javiz-games.pages.dev). Production does not change." },
            { kind: "warn", title: "Deploy out, not the project root", text: "The folder you deploy is the website. Deploying . publishes .env and .dev.vars too." },
            { kind: "note", title: "Custom domain", text: "Dashboard > Workers & Pages > your project > Custom domains > Set up a custom domain. A subdomain such as play.example.com needs a CNAME record pointing to javiz-games.pages.dev. An apex domain such as example.com needs your nameservers to point to Cloudflare." },
            { kind: "note", title: "Web Analytics", text: "Dashboard > your Pages project > Metrics > Enable under Web Analytics. Cloudflare adds the JavaScript snippet on the next deployment, so deploy again. The beacon is cookie-free: it does not store anything in the browser." },
        ],
        links: [
            { label: "Wrangler: Pages commands", url: "https://developers.cloudflare.com/workers/wrangler/commands/pages/" },
            { label: "Direct Upload and branches", url: "https://developers.cloudflare.com/pages/get-started/direct-upload/" },
            { label: "Preview deployments", url: "https://developers.cloudflare.com/pages/configuration/preview-deployments/" },
            { label: "Custom domains", url: "https://developers.cloudflare.com/pages/configuration/custom-domains/" },
            { label: "Web Analytics: get started", url: "https://developers.cloudflare.com/web-analytics/get-started/" },
            { label: "Pages limits (check before you rely on it)", url: "https://developers.cloudflare.com/pages/platform/limits/" },
        ],
    },
    {
        id: "workers",
        icon: "⚡",
        title: "Cloudflare Workers",
        blocks: [
            {
                kind: "cmd",
                title: "Everyday commands",
                text: `npx wrangler deploy                        # upload the Worker named in wrangler.jsonc
npx wrangler dev                           # run locally on http://localhost:8787
npx wrangler secret put NAME               # asks for the value
echo "value" | npx wrangler secret put NAME
npx wrangler secret list                   # names only, never values
npx wrangler tail                          # live logs of the deployed Worker`,
            },
            { kind: "code", title: "wrangler.jsonc (vars are plain text)", text: wranglerJsonc({ ENVIRONMENT: "staging", SUPABASE_URL: "https://YOUR-REF.supabase.co" }) },
            { kind: "code", title: ".dev.vars (local secrets, keep out of git)", text: "SUPABASE_SECRET_KEY=sb_secret_...\nLEMONSQUEEZY_WEBHOOK_SECRET=the-same-text-you-typed-in-Lemon-Squeezy\n" },
            { kind: "note", title: "Vars or secrets?", text: "Settings go in vars: they are plain text in your config and in the deploy output. Passwords, tokens and keys go in secrets: nobody can read them back. To your code both look the same: env.NAME." },
            { kind: "code", title: "worker/src/index.ts: the webhook handler (signature, raw body, idempotent, test mode, refunds)", text: handlerSource({ stage: "safe", idempotent: true, testMode: true, refund: true }) },
            { kind: "note", title: "Why it looks like this", text: "request.text() comes first because the signature covers the exact bytes Lemon Squeezy sent. crypto.subtle.timingSafeEqual is a Cloudflare Workers extension: it needs two buffers of the same length, so compare the lengths yourself. upsert with onConflict order_id and ignoreDuplicates makes a repeated delivery harmless." },
        ],
        links: [
            { label: "Wrangler: Workers commands (deploy, secret, tail)", url: "https://developers.cloudflare.com/workers/wrangler/commands/workers/" },
            { label: "Wrangler configuration", url: "https://developers.cloudflare.com/workers/wrangler/configuration/" },
            { label: "Environment variables", url: "https://developers.cloudflare.com/workers/configuration/environment-variables/" },
            { label: "Secrets", url: "https://developers.cloudflare.com/workers/configuration/secrets/" },
            { label: "Web Crypto (timingSafeEqual)", url: "https://developers.cloudflare.com/workers/runtime-apis/web-crypto/" },
            { label: "Workers pricing (check before you rely on it)", url: "https://developers.cloudflare.com/workers/platform/pricing/" },
        ],
    },
    {
        id: "supabase",
        icon: "🗄",
        title: "Supabase",
        blocks: [
            { kind: "note", title: "Two kinds of keys", text: "Publishable key (sb_publishable_...): safe in the browser, in git, in a bundle. It acts as the anon role, so Row Level Security applies.\nSecret key (sb_secret_...): servers only. It bypasses Row Level Security. If it ever reaches a browser, rotate it.\nOlder projects use the legacy keys anon (like publishable) and service_role (like secret). Supabase is deprecating them in favour of the new keys." },
            {
                kind: "cmd",
                title: "CLI: from zero to a pushed migration",
                text: `npx supabase login
npx supabase init                              # makes supabase/config.jsonc
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase migration new create_progress     # makes supabase/migrations/TIMESTAMP_create_progress.sql
npx supabase db push --remote                  # applies new migrations to the hosted project (older CLIs used --linked)

# if you would rather use Supabase Edge Functions than a Worker:
npx supabase secrets set NAME=value
npx supabase functions deploy FUNCTION_NAME`,
            },
            { kind: "code", title: "app/lib/supabase.ts (browser: publishable key only)", text: 'import { createClient } from "@supabase/supabase-js";\n\nexport const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);\n' },
            { kind: "code", title: "app/lib/auth.ts: magic link and GitHub", text: AUTH_TS },
            { kind: "code", title: "Who is signed in? (on a server, pass the player's JWT)", text: "const { data: { user } } = await supabase.auth.getUser();       // asks the Auth server, so the answer is authentic\nconst { data: { user: fromJwt } } = await supabase.auth.getUser(jwt);" },
            { kind: "code", title: "app/lib/progress.ts: one row per player and game", text: PROGRESS_TS },
            { kind: "code", title: "Migration 1: the table", text: SQL_PROGRESS },
            { kind: "code", title: "Migration 2: turn RLS on (no policy yet means no rows)", text: SQL_RLS_ENABLE },
            { kind: "code", title: "Migration 3: policies. USING picks rows, WITH CHECK validates the new row", text: `${SQL_READ_POLICY}\n${SQL_WRITE_POLICIES}` },
            { kind: "note", title: "USING vs WITH CHECK", text: "SELECT and DELETE policies have only USING. INSERT policies have only WITH CHECK. UPDATE policies have both: USING picks the rows you may touch, WITH CHECK says what they may become (this stops a player moving a row to someone else). Wrap auth.uid() as (select auth.uid()), as the Supabase docs do." },
            { kind: "code", title: "entitlements: players read their own, only the secret key writes", text: SQL_ENTITLEMENTS },
            { kind: "code", title: "Make repeats impossible: one row per order", text: SQL_UNIQUE_ORDER },
            { kind: "code", title: "paid_levels: the database checks the entitlement", text: SQL_PAID },
            { kind: "code", title: "app/lib/entitlement.ts: ask the database, never the URL", text: ENTITLEMENT_TS },
            { kind: "cmd", title: "Try the API with curl (as a signed-in player)", text: `curl 'https://YOUR_REF.supabase.co/rest/v1/progress?select=*' \\\n  -H 'apikey: sb_publishable_...' \\\n  -H 'Authorization: Bearer PLAYER_JWT'` },
            { kind: "warn", title: "Danger zones", text: "A table in the public schema without RLS is readable and writable with only the publishable key. Adding policies does not take back grants: revoke what the app does not need. Views bypass RLS by default." },
        ],
        links: [
            { label: "API keys", url: "https://supabase.com/docs/guides/api/api-keys" },
            { label: "Row Level Security", url: "https://supabase.com/docs/guides/database/postgres/row-level-security" },
            { label: "CLI: getting started", url: "https://supabase.com/docs/guides/cli/getting-started" },
            { label: "CLI reference (all commands, one page)", url: "https://supabase.com/llms/cli.txt" },
            { label: "JavaScript: createClient", url: "https://supabase.com/docs/reference/javascript/initializing" },
            { label: "JavaScript: signInWithOtp", url: "https://supabase.com/docs/reference/javascript/auth-signinwithotp" },
            { label: "JavaScript: signInWithOAuth", url: "https://supabase.com/docs/reference/javascript/auth-signinwithoauth" },
            { label: "JavaScript: getUser", url: "https://supabase.com/docs/reference/javascript/auth-getuser" },
            { label: "Pricing (check before you rely on it)", url: "https://supabase.com/pricing" },
        ],
    },
    {
        id: "lemon",
        icon: "🍋",
        title: "Lemon Squeezy",
        blocks: [
            { kind: "warn", title: "Heads up: Lemon Squeezy is shutting down", text: "Lemon Squeezy has closed new sign-ups and stops processing payments on 31 March 2027. Its announcement points existing stores to Stripe Managed Payments. The pattern below (a checkout that carries your user id, a signed webhook, an idempotent entitlement) applies to any payment provider. Look up each provider's own header names and event names in its docs." },
            { kind: "note", title: "Store, product, variant", text: "A store has products. A product has variants, and each variant has a price and a type: one-time or subscription. New stores start in test mode: fake cards, nothing real is charged. The dashboard has no command-line tool: use the dashboard or the HTTP API." },
            { kind: "code", title: "Checkout link with your user id (app/lib/checkout.ts)", text: checkoutTs("YOUR-STORE", "VARIANT-ID-FROM-THE-SHARE-DIALOG") },
            { kind: "note", title: "Where the custom data comes back", text: "Whatever you pass in checkout[custom][...] arrives in every Order, Subscription and License key webhook as meta.custom_data. Pass only what you need." },
            {
                kind: "cmd",
                title: "The HTTP API (https://api.lemonsqueezy.com)",
                text: `# Every request needs both headers and a Bearer key. A test-mode key only sees test-mode data.
curl "https://api.lemonsqueezy.com/v1/users/me" \\
  -H 'Accept: application/vnd.api+json' \\
  -H 'Content-Type: application/vnd.api+json' \\
  -H 'Authorization: Bearer YOUR_API_KEY'

curl "https://api.lemonsqueezy.com/v1/products" -H 'Accept: application/vnd.api+json' -H 'Content-Type: application/vnd.api+json' -H 'Authorization: Bearer YOUR_API_KEY'

# a checkout created by the API, with custom data
curl -X POST "https://api.lemonsqueezy.com/v1/checkouts" \\
  -H 'Accept: application/vnd.api+json' -H 'Content-Type: application/vnd.api+json' -H 'Authorization: Bearer YOUR_API_KEY' \\
  -d '{"data":{"type":"checkouts","attributes":{"checkout_data":{"custom":{"user_id":"PLAYER_ID"}}},"relationships":{"store":{"data":{"type":"stores","id":"STORE_ID"}},"variant":{"data":{"type":"variants","id":"VARIANT_ID"}}}}}'`,
            },
            {
                kind: "code",
                title: "A webhook request (shortened)",
                text: `POST /webhooks/lemonsqueezy
X-Signature: 3f1c...  (hex)

{
  "meta": { "event_name": "order_created", "custom_data": { "user_id": "a11ce000-..." } },
  "data": { "type": "orders", "id": "1002", "attributes": { "status": "paid", "refunded": false, "test_mode": true, "user_email": "...", "total": 900 } }
}`,
            },
            { kind: "note", title: "Events to subscribe to", text: "One-time sale: order_created, and order_refunded for refunds.\nSubscription: subscription_created, subscription_updated (it fires on every change, so it keeps you up to date), subscription_payment_success, and subscription_cancelled / subscription_expired to end access. An order_created is always sent alongside subscription_created." },
            {
                kind: "code",
                title: "How Lemon Squeezy signs: HMAC-SHA256 of the raw body, as hex, in X-Signature",
                text: `import crypto from "node:crypto";

const secret = "SIGNING_SECRET";
const hmac = crypto.createHmac("sha256", secret);
const digest = Buffer.from(hmac.update(request.rawBody).digest("hex"), "utf8");
const signature = Buffer.from(request.get("X-Signature") || "", "utf8");

if (!crypto.timingSafeEqual(digest, signature)) {
    throw new Error("Invalid signature.");
}`,
            },
            { kind: "note", title: "Answering and retrying", text: "Return HTTP 200 when you have handled it. Any other response counts as failed, and the event is sent again up to two more times, after 5 seconds and then 25 seconds. After that you can resend it from Settings > Webhooks in the dashboard. Because the same event can arrive twice, key your writes on the order id." },
            { kind: "note", title: "Test mode", text: "Use the test card Visa 4242 4242 4242 4242 with any future expiry (for example 12/35) and any three-digit CVC. Every object has test_mode. In test mode a subscription has a Simulate event option to trigger subscription webhooks. Products made in test mode are not copied to live mode automatically (use Copy to Live Mode)." },
        ],
        links: [
            { label: "Webhooks", url: "https://docs.lemonsqueezy.com/help/webhooks" },
            { label: "Signing requests", url: "https://docs.lemonsqueezy.com/help/webhooks/signing-requests" },
            { label: "Event types", url: "https://docs.lemonsqueezy.com/help/webhooks/event-types" },
            { label: "Sync with webhooks (guide)", url: "https://docs.lemonsqueezy.com/guides/developer-guide/webhooks" },
            { label: "Passing custom data", url: "https://docs.lemonsqueezy.com/help/checkout/passing-custom-data" },
            { label: "Test mode", url: "https://docs.lemonsqueezy.com/help/getting-started/test-mode" },
            { label: "API: requests", url: "https://docs.lemonsqueezy.com/api/getting-started/requests" },
            { label: "API: create a checkout", url: "https://docs.lemonsqueezy.com/api/checkouts/create-checkout" },
            { label: "API: the order object", url: "https://docs.lemonsqueezy.com/api/orders/the-order-object" },
            { label: "Saying goodbye to Lemon Squeezy", url: "https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy" },
            { label: "Pricing (check before you rely on it)", url: "https://www.lemonsqueezy.com/pricing" },
        ],
    },
];
