// The files the learner starts with, and the "good" versions the missions (and the "do it for me" buttons) write.

import { COMPAT_DATE, WORKER_NAME } from "./consts";

export const WRANGLER_BROKEN = `{
    // The launch-api Worker: the small server for webhooks.
    "name": "${WORKER_NAME}",
    "main": "src/index.ts",
    "compatibility_date": "${COMPAT_DATE}"
}
`;

export const wranglerJsonc = (vars: Record<string, string>) => `{
    // The launch-api Worker: the small server for webhooks.
    "name": "${WORKER_NAME}",
    "main": "worker/src/index.ts",
    "compatibility_date": "${COMPAT_DATE}"${
        Object.keys(vars).length
            ? `,
    "vars": {
${Object.entries(vars)
    .map(([k, v]) => `        "${k}": "${v}"`)
    .join(",\n")}
    }`
            : ""
    }
}
`;

export const starterFiles = (): Record<string, string> => ({
    "package.json": `{
    "name": "javiz-games",
    "scripts": { "dev": "next dev", "build": "next build" },
    "dependencies": { "next": "latest", "react": "latest", "@supabase/supabase-js": "latest" }
}
`,
    "next.config.ts": `import type { NextConfig } from "next";

// "export" makes "next build" write a plain static site into the out/ folder.
const nextConfig: NextConfig = { output: "export" };

export default nextConfig;
`,
    ".gitignore": `node_modules
.next
out
.env*
.dev.vars*
`,
    "app/page.tsx": `export default function Home() {
    return <h1>Javiz Games</h1>;
}
`,
    "app/lib/supabase.ts": `import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
`,
    "app/lib/auth.ts": `import { supabase } from "./supabase";

// TODO: let players sign in.
`,
    "app/lib/progress.ts": `import { supabase } from "./supabase";

// TODO: save and load a player's progress.
`,
    "app/lib/checkout.ts": `// TODO: build the link that opens the Lemon Squeezy checkout.
`,
    "app/lib/entitlement.ts": `// Is this player allowed into the paid world?
// Quick version written on day one:
export function isPaid(): boolean {
    const params = new URLSearchParams(window.location.search);
    return params.get("paid") === "true" || localStorage.getItem("paid") === "yes";
}
`,
    "wrangler.jsonc": WRANGLER_BROKEN,
    "worker/src/index.ts": handlerSource({ stage: "stub" }),
    ".env": `# Read by Next.js when you run "npm run build". Only NEXT_PUBLIC_ values reach the browser.
`,
});

// ---------- the Worker ----------
export type HandlerOpts = {
    stage: "stub" | "broken" | "raw" | "safe";
    idempotent?: boolean;
    testMode?: boolean;
    refund?: boolean;
};

export function handlerSource(o: HandlerOpts): string {
    const head = `export interface Env {
    ENVIRONMENT: string;
    ADMIN_TOKEN: string;
    SUPABASE_URL: string;
    SUPABASE_SECRET_KEY: string;
    LEMONSQUEEZY_WEBHOOK_SECRET: string;
}

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url);
        if (url.pathname === "/api/health") return Response.json({ ok: true });
        if (url.pathname === "/api/config") return Response.json({ environment: env.ENVIRONMENT, hasAdminToken: Boolean(env.ADMIN_TOKEN) });
        if (url.pathname === "/webhooks/lemonsqueezy" && request.method === "POST") return handleWebhook(request, env);
        return new Response("Not found", { status: 404 });
    },
};
`;
    if (o.stage === "stub")
        return `${head}
async function handleWebhook(request: Request, env: Env): Promise<Response> {
    // TODO: check the signature, then give the player their paid world.
    return new Response("Not implemented yet", { status: 501 });
}
`;
    const imports = `import { createClient } from "@supabase/supabase-js";\n\n`;
    const hmac = `
async function hmacHex(secret: string, message: string): Promise<string> {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
    return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
`;
    const verify =
        o.stage === "broken"
            ? `    const payload = await request.json(); // the body is parsed first...
    const body = JSON.stringify(payload); // ...and written out again, so it no longer matches what was signed
    const signature = request.headers.get("X-Signature") ?? "";
    const expected = await hmacHex(env.LEMONSQUEEZY_WEBHOOK_SECRET, body);
    if (signature !== expected) return new Response("Invalid signature", { status: 401 });
`
            : o.stage === "raw"
              ? `    const raw = await request.text(); // read the raw body BEFORE parsing
    const signature = request.headers.get("X-Signature") ?? "";
    const expected = await hmacHex(env.LEMONSQUEEZY_WEBHOOK_SECRET, raw);
    if (signature !== expected) return new Response("Invalid signature", { status: 401 });
    const payload = JSON.parse(raw);
`
              : `    const raw = await request.text(); // read the raw body BEFORE parsing
    const signature = request.headers.get("X-Signature") ?? "";
    const expected = await hmacHex(env.LEMONSQUEEZY_WEBHOOK_SECRET, raw);
    const a = new TextEncoder().encode(signature);
    const b = new TextEncoder().encode(expected);
    if (a.byteLength !== b.byteLength || !crypto.subtle.timingSafeEqual(a, b)) return new Response("Invalid signature", { status: 401 });
    const payload = JSON.parse(raw);
`;
    const refund = o.refund
        ? `
    if (event === "order_refunded") {
        await supabase.from("entitlements").update({ status: "refunded" }).eq("order_id", String(payload.data.id));
        return new Response("ok");
    }
`
        : "";
    const testMode = o.testMode
        ? `
    // Test-mode orders must never unlock a production site.
    if (payload.data.attributes.test_mode && env.ENVIRONMENT === "production") {
        console.log("ignored a test-mode order");
        return new Response("ignored test order", { status: 200 });
    }
`
        : "";
    const write = o.idempotent
        ? `await supabase.from("entitlements").upsert(row, { onConflict: "order_id", ignoreDuplicates: true })`
        : `await supabase.from("entitlements").insert(row)`;
    return `${imports}${head}
async function handleWebhook(request: Request, env: Env): Promise<Response> {
${verify}
    const event = payload.meta.event_name;
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY);
${refund}
    if (event !== "order_created") return new Response("ignored");
${testMode}
    const userId = payload.meta.custom_data?.user_id;
    if (!userId) {
        console.error("order without a user_id in custom_data");
        return new Response("ok");
    }
    const row = { user_id: userId, order_id: String(payload.data.id), variant_id: String(payload.data.attributes.first_order_item.variant_id), status: "active", test_mode: payload.data.attributes.test_mode };
    const { error } = ${write};
    if (error) {
        console.error(error.message);
        return new Response("database error", { status: 500 });
    }
    console.log("order", row.order_id, "unlocked for", userId);
    return new Response("ok", { status: 200 });
}
${hmac}`;
}

// ---------- SQL ----------
export const SQL_PROGRESS = `create table public.progress (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    game text not null,
    data jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now(),
    unique (user_id, game)
);
`;
export const SQL_RLS_ENABLE = `alter table public.progress enable row level security;
`;
export const SQL_READ_POLICY = `create policy "Players read their own progress"
    on public.progress for select
    to authenticated
    using ((select auth.uid()) = user_id);
`;
export const SQL_WRITE_POLICIES = `create policy "Players save their own progress"
    on public.progress for insert
    to authenticated
    with check ((select auth.uid()) = user_id);

create policy "Players update their own progress"
    on public.progress for update
    to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);
`;
export const SQL_ENTITLEMENTS = `create table public.entitlements (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    order_id text not null,
    variant_id text,
    status text not null default 'active',
    test_mode boolean not null default false,
    created_at timestamptz not null default now()
);

alter table public.entitlements enable row level security;
revoke all on table public.entitlements from anon, authenticated;
grant select on table public.entitlements to authenticated;

create policy "Players read their own entitlements"
    on public.entitlements for select
    to authenticated
    using ((select auth.uid()) = user_id);

-- No insert, update or delete policy: only the webhook (with the secret key) writes here.
`;
export const SQL_UNIQUE_ORDER = `alter table public.entitlements add constraint entitlements_order_id_key unique (order_id);
`;
export const SQL_PAID = `create table public.paid_levels (
    id int primary key,
    title text not null,
    data jsonb not null default '{}'::jsonb
);

alter table public.paid_levels enable row level security;
revoke all on table public.paid_levels from anon, authenticated;
grant select on table public.paid_levels to authenticated;

create policy "Paying players read the paid levels"
    on public.paid_levels for select
    to authenticated
    using (
        exists (
            select 1 from public.entitlements e
            where e.user_id = (select auth.uid())
              and e.status = 'active'
        )
    );

insert into public.paid_levels (id, title) values (1, 'Galaxy Gate'), (2, 'Nebula Run'), (3, 'Black Hole Boss');
`;

// ---------- browser code ----------
export const AUTH_TS = `import { supabase } from "./supabase";

// Magic link: Supabase emails the player a link, no password needed.
export async function signInWithEmail(email: string) {
    const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: \`\${window.location.origin}/playground/launch-lab\` },
    });
    if (error) throw error;
}

export async function signInWithGitHub() {
    const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo: \`\${window.location.origin}/playground/launch-lab\` },
    });
    if (error) throw error;
}
`;

export const PROGRESS_TS = `import { supabase } from "./supabase";

// user_id is filled in by the database (default auth.uid()), so the browser never sends it.
export async function saveProgress(game: string, data: object) {
    const { error } = await supabase.from("progress").upsert({ game, data }, { onConflict: "user_id,game" });
    if (error) throw error;
}

export async function loadProgress(game: string) {
    const { data, error } = await supabase.from("progress").select("data").eq("game", game).maybeSingle();
    if (error) throw error;
    return data?.data ?? null;
}
`;

export const checkoutTs = (store: string, variantSlug: string) => `const STORE = "${store}";
const VARIANT = "${variantSlug}";

// Lemon Squeezy copies checkout[custom][...] into meta.custom_data of every webhook for this order.
export function buildCheckoutUrl(userId: string): string {
    const url = new URL(\`https://\${STORE}.lemonsqueezy.com/checkout/buy/\${VARIANT}\`);
    url.searchParams.set("checkout[custom][user_id]", userId);
    return url.toString();
}
`;

export const ENTITLEMENT_TS = `import { supabase } from "./supabase";

// The database decides. The policy on paid_levels only returns rows to players with an active entitlement.
export async function loadPaidLevels() {
    const { data, error } = await supabase.from("paid_levels").select("id, title").order("id");
    if (error) throw error;
    return data;
}
`;

export const supabaseTsWithLiteral = (secret: string, url: string) => `import { createClient } from "@supabase/supabase-js";

// pasted from the dashboard so it "just works"
export const supabase = createClient("${url}", "${secret}");
`;
