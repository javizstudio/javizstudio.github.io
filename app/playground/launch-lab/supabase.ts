// The Supabase side: project and keys, the CLI's migrations, sign-in, and the REST API (what curl and supabase-js talk to).

import type { SimLine } from "../components/sim/types";
import { analyzeAuth, analyzeEntitlementClient, keyRole, parseDotenv } from "./analyze";
import { KNOWN_USERS, PROJECT_REF, SUPABASE_URL } from "./consts";
import { err, hash8, info, out, type LaunchHost, type User } from "./host";
import { applyMigration, restCall, type Actor } from "./sql";

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const fakeKey = (prefix: string, n: number) => {
    let s = "";
    let x = hash8(n * 31 + prefix.length);
    for (let i = 0; i < 4; i++) x += hash8(n * 7 + i * 13 + prefix.length);
    for (let i = 0; i < 24; i++) s += ALPHABET[parseInt(x[i % x.length], 16) * 3 % ALPHABET.length];
    return `${prefix}${s}`;
};

export function sbCreateProject(h: LaunchHost, name: string): { ok: boolean; message: string } {
    if (h.sb.project) return { ok: false, message: "You already have a project in this course." };
    if (!name.trim()) return { ok: false, message: "Give the project a name." };
    h.sb.project = { name: name.trim(), ref: PROJECT_REF, url: SUPABASE_URL, keys: { publishable: fakeKey("sb_publishable_", 1), secret: fakeKey("sb_secret_", 2) }, revoked: [], keySeq: 2 };
    h.bump();
    return { ok: true, message: `Project "${name.trim()}" is ready. Its reference is ${PROJECT_REF}.` };
}

/** Dashboard: Settings > API Keys. Make a new secret key and delete the old one. */
export function sbRotateSecret(h: LaunchHost): { ok: boolean; message: string } {
    const p = h.sb.project;
    if (!p) return { ok: false, message: "No project yet." };
    p.revoked.push(p.keys.secret);
    p.keys.secret = fakeKey("sb_secret_", ++p.keySeq);
    h.bump();
    return { ok: true, message: "New secret key created. The old one no longer works. Update every place that used it (the Worker secret, .dev.vars)." };
}

export const migrationFiles = (h: LaunchHost) => Object.keys(h.files).filter((f) => /^supabase\/migrations\/\d+_.+\.sql$/.test(f)).sort();

export function migrationNew(h: LaunchHost, name: string): SimLine[] {
    const stamp = (20260105120000 + ++h.sb.migSeq * 100).toString();
    const path = `supabase/migrations/${stamp}_${name.replace(/[^\w]+/g, "_")}.sql`;
    h.write(path, "");
    return [out(`Created new migration at ${path}.`)];
}

const sqlstate = (msg: string) => (/already exists/.test(msg) ? " (SQLSTATE 42P07)" : /does not exist/.test(msg) ? (/^type/.test(msg) ? " (SQLSTATE 42704)" : " (SQLSTATE 42P01)") : /syntax error/.test(msg) ? " (SQLSTATE 42601)" : "");

/** supabase db push --remote */
export function dbPushRemote(h: LaunchHost): { ok: boolean; lines: SimLine[] } {
    const lines: SimLine[] = [out("Connecting to remote database...")];
    const pending = migrationFiles(h).filter((f) => !h.sb.applied.includes(f));
    if (pending.length === 0) return { ok: true, lines: [...lines, out("Remote database is up to date.")] };
    lines.push(out("Do you want to push these migrations to the remote database?"), ...pending.map((f) => out(` • ${f.split("/").pop()}`)), out(""), info("[Y/n] y   (the simulator answers the question for you)"));
    for (const f of pending) {
        const name = f.split("/").pop()!;
        lines.push(out(`Applying migration ${name}...`));
        const res = applyMigration(h.sb.db, h.files[f]);
        if (!res.ok) {
            lines.push(err(`ERROR: ${res.error}${sqlstate(res.error)}`), err(`At statement: ${res.statement.slice(0, 80)}`), err("Nothing from this file was applied: a migration runs all-or-nothing. Fix the file and push again."));
            return { ok: false, lines };
        }
        h.sb.db = res.db;
        h.sb.applied.push(f);
    }
    lines.push(out("Finished supabase db push."));
    h.pass(4);
    h.bump();
    return { ok: true, lines };
}

// ---------- sign-in ----------
export function sbSignIn(h: LaunchHost, email: string): { ok: boolean; message: string } {
    if (!h.sb.project) return { ok: false, message: "Create the Supabase project first." };
    const a = analyzeAuth(h.files["app/lib/auth.ts"] ?? "");
    const e = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e)) return { ok: false, message: "Type a valid email address." };
    if (a.removedV1Api) return { ok: false, message: "auth.ts calls supabase.auth.signIn(), which was removed in supabase-js v2. Use signInWithOtp({ email })." };
    if (!a.magicLink) return { ok: false, message: "Nothing happened. app/lib/auth.ts never calls supabase.auth.signInWithOtp({ email, ... })." };
    if (!a.magicLinkRedirect) return { ok: false, message: "The email link would not know where to send the player back to. Add options: { emailRedirectTo: ... }." };
    let user = h.sb.users.find((u) => u.email === e);
    if (!user) {
        const known = KNOWN_USERS[e];
        const id = known?.id ?? `00000000-0000-4000-8000-${hash8(h.sb.users.length + 99)}0000`;
        user = { id, email: e, name: known?.name ?? e.split("@")[0], token: `jwt-${e.split("@")[0]}` } as User;
        h.sb.users.push(user);
    }
    h.sb.session = e;
    h.bump();
    return { ok: true, message: `Magic link sent to ${e}. (Simulated: you clicked it.) Signed in as ${user.name}. Their id is ${user.id}.` };
}

export const userByEmail = (h: LaunchHost, email: string | null) => (email ? h.sb.users.find((u) => u.email === email) : undefined);

// ---------- the REST API ----------
export type HttpRes = { status: number; body: unknown };

export function actorFor(h: LaunchHost, headers: Record<string, string>): { actor: Actor } | { error: HttpRes } {
    const apikey = headers["apikey"];
    if (!apikey) return { error: { status: 401, body: { message: "No API key found in request", hint: "No `apikey` request header or url param was found." } } };
    const p = h.sb.project;
    const role = p && !p.revoked.includes(apikey) && (apikey === p.keys.publishable || apikey === p.keys.secret) ? keyRole(apikey) : null;
    if (!role) return { error: { status: 401, body: { message: "Invalid API key", hint: "Double check your Supabase `anon` or `service_role` API key." } } };
    if (role === "service_role") return { actor: { role: "service_role", uid: null } };
    const bearer = headers["authorization"]?.replace(/^Bearer\s+/i, "");
    const user = bearer ? h.sb.users.find((u) => u.token === bearer) : undefined;
    return { actor: user ? { role: "authenticated", uid: user.id } : { role: "anon", uid: null } };
}

export function restFetch(h: LaunchHost, method: string, table: string, query: Record<string, string>, headers: Record<string, string>, body: unknown): HttpRes {
    const a = actorFor(h, headers);
    if ("error" in a) return a.error;
    h.inc("restCalls");
    return restCall(h.sb.db, { method, table, query, body, actor: a.actor });
}

// ---------- the game in the browser ----------
export type OpenResult = { unlocked: boolean; insecure: boolean; levels: string[]; note: string };

/** What the paid world does for a visitor, using the learner's own app/lib/entitlement.ts. */
export function openPaidWorld(h: LaunchHost, who: string | null, paidParam: boolean): OpenResult {
    const c = analyzeEntitlementClient(h.files["app/lib/entitlement.ts"] ?? "");
    if (c.trustsBrowser) {
        const ok = paidParam;
        return { unlocked: ok, insecure: true, levels: [], note: ok ? "Unlocked, but only because the browser said so. Anyone can type ?paid=true. This is not a real check." : "Locked (for now). entitlement.ts only trusts the browser, so adding ?paid=true would open it." };
    }
    if (!c.readsServer) return { unlocked: false, insecure: false, levels: [], note: "entitlement.ts does not load the paid levels from Supabase yet." };
    const key = parseDotenv(h.files[".env"] ?? "")["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"];
    const user = userByEmail(h, who);
    const role = keyRole(key);
    const actor: Actor = role === "service_role" ? { role: "service_role", uid: null } : user ? { role: "authenticated", uid: user.id } : { role: "anon", uid: null };
    if (!h.sb.project) return { unlocked: false, insecure: false, levels: [], note: "No Supabase project yet." };
    const res = restCall(h.sb.db, { method: "GET", table: "paid_levels", query: { select: "id,title" }, actor });
    if (res.status !== 200) return { unlocked: false, insecure: false, levels: [], note: `Supabase said no: ${(res.body as { message?: string }).message ?? res.status}` };
    const rows = res.body as { title: string }[];
    if (rows.length === 0) return { unlocked: false, insecure: false, levels: [], note: user ? "The database returned no levels for this player. Locked." : "Visitors who are not signed in get no levels. Locked." };
    return { unlocked: true, insecure: false, levels: rows.map((r) => r.title), note: `The database returned ${rows.length} paid levels.` };
}

/** The buttons in the Game tab. They set the flags the missions look for. */
export function tryOpen(h: LaunchHost, who: string | null, paidParam: boolean): OpenResult {
    const r = openPaidWorld(h, who, paidParam);
    const user = userByEmail(h, who);
    if (!r.insecure) {
        if (user && r.unlocked) h.flags[`unlocked:${user.email}`] = true;
        if (user && !r.unlocked) h.flags[`locked:${user.email}`] = true;
        if (!user && paidParam && !r.unlocked) h.flags.visitorBlocked = true;
        const ent = h.sb.db.tables.entitlements?.rows.find((x) => x.user_id === user?.id);
        if (user && !r.unlocked && ent?.status === "refunded") h.flags.lockedAfterRefund = true;
    }
    h.bump();
    return r;
}
