// A Cloudflare Worker, simulated. "wrangler deploy" takes a snapshot of the code and the vars.
// When a request arrives, the DEPLOYED snapshot answers it. What the code does is read from its source
// (see analyze.ts), and the real HMAC and database rules are applied to the request.

import type { SimLine } from "../components/sim/types";
import { analyzeHandler, keyRole, parseWrangler, type HandlerInfo } from "./analyze";
import { WEBHOOK_PATH } from "./consts";
import { err, hash8, out, workerUrlOf, type LaunchHost } from "./host";
import { constantTimeEqual, hmacHex, hmacSha256, toBase64, utf8 } from "./hmac";
import { insertRow, upsertRow, type Actor } from "./sql";

export type WorkerReq = { method: string; path: string; headers: Record<string, string>; body: string };
export type WorkerRes = { status: number; body: string };

export function workerDeploy(h: LaunchHost): { ok: boolean; lines: SimLine[] } {
    if (!h.cf.loggedIn) return { ok: false, lines: [err("✘ [ERROR] You are not logged in. Run npx wrangler login first.")] };
    const raw = h.files["wrangler.jsonc"];
    if (raw === undefined) return { ok: false, lines: [err("✘ [ERROR] Missing entry-point to Worker script or to assets directory")] };
    const cfg = parseWrangler(raw);
    if (!cfg.ok) return { ok: false, lines: [err(`✘ [ERROR] ${cfg.error}`)] };
    if (!cfg.name) return { ok: false, lines: [err('✘ [ERROR] Missing top-level field "name" in configuration file.')] };
    if (!cfg.main && !cfg.hasAssets) return { ok: false, lines: [err("✘ [ERROR] Missing entry-point to Worker script or to assets directory")] };
    if (cfg.main && h.files[cfg.main] === undefined) return { ok: false, lines: [err(`✘ [ERROR] The entry-point file at "${cfg.main}" was not found.`)] };
    const version = (h.cf.worker?.version ?? 0) + 1;
    h.cf.worker = { name: cfg.name, source: cfg.main ? h.files[cfg.main] : "", vars: cfg.vars, deployedAt: h.stamp(), version };
    h.pass(6);
    h.bump();
    const names = Object.keys(cfg.vars);
    return {
        ok: true,
        lines: [
            out(" ⛅️ wrangler 4 (simulated)"),
            out("───────────────────────────"),
            out("Total Upload: 1.62 KiB / gzip: 0.80 KiB"),
            ...(names.length ? [out("Your Worker has access to the following bindings:"), ...names.map((n) => out(`  - Vars: ${n} ("${cfg.vars[n].length > 24 ? cfg.vars[n].slice(0, 21) + "..." : cfg.vars[n]}")`))] : []),
            out(`Uploaded ${cfg.name} (1.2 sec)`),
            out(`Deployed ${cfg.name} triggers (0.5 sec)`),
            out(`  ${workerUrlOf(h)}`),
            out(`Current Version ID: ${hash8(version)}-${hash8(version + 1)}`),
        ],
    };
}

export const workerEnv = (h: LaunchHost): Record<string, string> => ({ ...(h.cf.worker?.vars ?? {}), ...h.cf.secrets });

function logLine(h: LaunchHost, req: WorkerReq, status: number, extra: string[]) {
    const ok = status < 500;
    h.cf.logs.push(`${req.method} ${workerUrlOf(h)}${req.path} - ${ok ? "Ok" : "Exception Thrown"} @ ${h.localStamp()}`, ...extra);
    if (h.cf.logs.length > 200) h.cf.logs.splice(0, h.cf.logs.length - 200);
}

export function workerFetch(h: LaunchHost, req: WorkerReq): WorkerRes {
    const w = h.cf.worker;
    h.pass(1);
    if (!w) return { status: 404, body: "There is nothing here yet." };
    const src = w.source;
    const env = workerEnv(h);
    let res: WorkerRes;
    const extra: string[] = [];
    if (req.path === "/api/health" && src.includes("/api/health")) {
        h.inc("healthHits");
        res = { status: 200, body: '{"ok":true}' };
    } else if (req.path === "/api/config" && src.includes("/api/config")) {
        res = { status: 200, body: JSON.stringify({ environment: env.ENVIRONMENT, hasAdminToken: Boolean(env.ADMIN_TOKEN) }) };
    } else if (req.path === WEBHOOK_PATH && req.method === "POST") {
        const info2 = analyzeHandler(src);
        res = info2.hasRoute ? webhook(h, info2, env, req, extra) : { status: 404, body: "Not found" };
    } else res = { status: 404, body: "Not found" };
    logLine(h, req, res.status, extra);
    h.bump();
    return res;
}

const rowsForOrder = (h: LaunchHost, orderId: string) => (h.sb.db.tables.entitlements?.rows ?? []).filter((r) => r.order_id === orderId);

function webhook(h: LaunchHost, info2: HandlerInfo, env: Record<string, string>, req: WorkerReq, log: string[]): WorkerRes {
    const fail = (status: number, body: string, line?: string): WorkerRes => {
        if (line) log.push(`  (error) ${line}`);
        return { status, body };
    };
    if (!info2.handlesOrderCreated) return { status: info2.non200Ok ? 202 : /501/.test(h.cf.worker?.source ?? "") ? 501 : 200, body: /501/.test(h.cf.worker?.source ?? "") ? "Not implemented yet" : "ok" };
    // ---- 1. is this really from Lemon Squeezy? ----
    if (info2.verifies) {
        const secretName = info2.envReads.find((k) => /WEBHOOK.*SECRET|LEMON.*SECRET/.test(k));
        if (!secretName || env[secretName] === undefined) return fail(500, "Internal error", `Missing env.${secretName ?? "LEMONSQUEEZY_WEBHOOK_SECRET"}. Set it with: npx wrangler secret put ${secretName ?? "LEMONSQUEEZY_WEBHOOK_SECRET"}`);
        if (info2.bodyReadTwice) return fail(500, "Internal error", "TypeError: Body has already been consumed. Read it once with request.text() and use JSON.parse on that string.");
        let signed = req.body;
        if (!info2.readsRawBody || info2.readsJsonFromRequest) {
            try {
                signed = JSON.stringify(JSON.parse(req.body)); // what you get after parse + stringify: no \/ and no \uXXXX any more
            } catch {
                return fail(400, "Bad JSON");
            }
        }
        const mac = hmacSha256(utf8(env[secretName]), utf8(signed));
        const expected = info2.wrongAlgorithm ? "not-a-sha256-digest" : info2.base64 && !info2.hex ? toBase64(mac) : hmacHex(env[secretName], signed);
        const given = req.headers["x-signature"] ?? "";
        const same = info2.constantTime ? constantTimeEqual(given, expected) : given === expected;
        if (!same) return fail(401, "Invalid signature", "Invalid signature");
    } else log.push("  (warn) this handler never checks X-Signature");
    // ---- 2. read the event ----
    let payload: { meta?: { event_name?: string; custom_data?: Record<string, unknown> }; data?: { id?: string; attributes?: Record<string, unknown> } };
    try {
        payload = JSON.parse(req.body);
    } catch {
        return fail(400, "Bad JSON");
    }
    const event = payload.meta?.event_name;
    const orderId = String(payload.data?.id ?? "");
    const t = h.sb.db.tables.entitlements;
    if (event === "order_refunded") {
        if (!info2.handlesRefund) return { status: 200, body: "ok" };
        for (const r of rowsForOrder(h, orderId)) r.status = "refunded";
        log.push(`  (log) order ${orderId} refunded, access removed`);
        return { status: 200, body: "ok" };
    }
    if (event !== "order_created") return { status: 200, body: "ignored" };
    const attrs = payload.data?.attributes ?? {};
    if (info2.checksTestMode && attrs.test_mode && env.ENVIRONMENT === "production") {
        h.flags.testOrderIgnored = true;
        log.push("  (log) ignored a test-mode order");
        return { status: 200, body: "ignored test order" };
    }
    const userId = info2.readsCustomUserId ? payload.meta?.custom_data?.user_id : undefined;
    if (typeof userId !== "string" || !userId) return fail(200, "ok", "order without a user_id in custom_data");
    // ---- 3. write the entitlement ----
    const keyEnv = info2.supabaseKeyEnv;
    const key = keyEnv ? env[keyEnv] : undefined;
    if (!keyEnv || key === undefined) return fail(500, "Internal error", `Missing env.${keyEnv ?? "SUPABASE_SECRET_KEY"} (the key that createClient() uses)`);
    if (env.SUPABASE_URL !== h.sb.project?.url) return fail(500, "Internal error", `fetch failed: env.SUPABASE_URL is ${env.SUPABASE_URL ?? "not set"}`);
    const role = h.sb.project && !h.sb.project.revoked.includes(key) ? keyRole(key) : null;
    if (!role || (key !== h.sb.project?.keys.publishable && key !== h.sb.project?.keys.secret)) return fail(500, "Internal error", "Invalid API key");
    const actor: Actor = role === "service_role" ? { role: "service_role", uid: null } : { role: "anon", uid: null };
    const row: Record<string, unknown> = { user_id: userId, order_id: orderId, variant_id: String((attrs.first_order_item as { variant_id?: string } | undefined)?.variant_id ?? ""), status: "active", test_mode: Boolean(attrs.test_mode) };
    if (t) for (const k of Object.keys(row)) if (k !== "user_id" && k !== "order_id" && !t.columns.some((c) => c.name === k)) delete row[k];
    const before = rowsForOrder(h, orderId).length;
    let result: { error: { code: string; message: string } } | object;
    if (info2.idempotent === "upsert") result = upsertRow(h.sb.db, "entitlements", row, { onConflict: info2.onConflict!, ignoreDuplicates: info2.ignoreDuplicates }, actor);
    else if (info2.idempotent === "lookup" && before > 0) result = {};
    else result = insertRow(h.sb.db, "entitlements", row, actor);
    if ("error" in result) return fail(500, "database error", `${result.error.message} (${result.error.code})`);
    const after = rowsForOrder(h, orderId).length;
    if (before > 0 && after === 1) h.flags.duplicateHandled = true;
    log.push(`  (log) order ${orderId} unlocked for ${userId}`);
    // Lemon Squeezy only treats HTTP 200 as success: anything else is retried
    return { status: info2.non200Ok ? 201 : 200, body: "ok" };
}
