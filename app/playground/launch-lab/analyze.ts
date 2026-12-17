// Focused readers for the code the learner edits. They look at what the code does, not how it is formatted,
// and each result is a small list of facts the simulator and the missions can act on.

import { toBase64, utf8 } from "./hmac";

/** Remove // and /* *\/ comments but leave strings alone ("https://..." keeps its slashes). */
export function stripComments(src: string): string {
    return src.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_m, str: string | undefined) => str ?? " ");
}

// ---------- keys ----------
const b64url = (s: string) => toBase64(utf8(s)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
/** Legacy JWT style keys: the middle part says which Postgres role the key maps to. */
export const legacyKey = (role: "anon" | "service_role", ref: string) => `${b64url('{"alg":"HS256","typ":"JWT"}')}.${b64url(JSON.stringify({ iss: "supabase", ref, role }))}.c2ltdWxhdGVkLXNpZ25hdHVyZQ`;

export type KeyRole = "anon" | "service_role" | null;
export function keyRole(key: string | undefined): KeyRole {
    if (!key) return null;
    if (key.startsWith("sb_publishable_")) return "anon";
    if (key.startsWith("sb_secret_")) return "service_role";
    const parts = key.split(".");
    if (parts.length === 3) {
        try {
            const json = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))) as { role?: string };
            if (json.role === "anon" || json.role === "service_role") return json.role;
        } catch {
            return null;
        }
    }
    return null;
}
/** A secret-key value hiding in text (a file, a bundle, a log). */
export const findSecretKey = (text: string): string | null => {
    const m = text.match(/sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) ?? [];
    return m.find((k) => keyRole(k) === "service_role") ?? null;
};

// ---------- .env ----------
export function parseDotenv(text: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const raw of text.split("\n")) {
        const line = raw.trim();
        if (!line || line.startsWith("#")) continue;
        const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
        if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
    return out;
}

// ---------- wrangler.jsonc ----------
export type WranglerConfig = { ok: true; name?: string; main?: string; compatibility_date?: string; vars: Record<string, string>; hasAssets: boolean } | { ok: false; error: string };

export function parseWrangler(text: string): WranglerConfig {
    const clean = stripComments(text).replace(/,(\s*[}\]])/g, "$1");
    try {
        const j = JSON.parse(clean) as Record<string, unknown>;
        const vars: Record<string, string> = {};
        if (j.vars && typeof j.vars === "object") for (const [k, v] of Object.entries(j.vars as Record<string, unknown>)) vars[k] = typeof v === "string" ? v : JSON.stringify(v);
        return { ok: true, name: typeof j.name === "string" ? j.name : undefined, main: typeof j.main === "string" ? j.main : undefined, compatibility_date: typeof j.compatibility_date === "string" ? j.compatibility_date : undefined, vars, hasAssets: j.assets !== undefined };
    } catch (e) {
        return { ok: false, error: `Could not parse wrangler.jsonc: ${(e as Error).message}` };
    }
}

// ---------- the Worker's webhook handler ----------
export type HandlerInfo = {
    hasRoute: boolean;
    handlesOrderCreated: boolean;
    readsRawBody: boolean;
    readsJsonFromRequest: boolean;
    /** the body is parsed (request.json() or JSON.parse) before the signature check */
    parseBeforeVerify: boolean;
    bodyReadTwice: boolean;
    hmacSha256: boolean;
    wrongAlgorithm: boolean;
    hex: boolean;
    base64: boolean;
    readsSignatureHeader: boolean;
    constantTime: boolean;
    insecureCompare: boolean;
    rejectsInvalid: boolean;
    non200Ok: boolean;
    secretFromEnv: boolean;
    hardcodedSecret: boolean;
    envReads: string[];
    readsCustomUserId: boolean;
    idempotent: "upsert" | "lookup" | "none";
    checksTestMode: boolean;
    onConflict: string | null;
    ignoreDuplicates: boolean;
    handlesRefund: boolean;
    /** env var holding the key used for createClient() */
    supabaseKeyEnv: string | null;
    /** every check a good handler needs to do before it trusts the body */
    verifies: boolean;
};

const REQ = String.raw`(?:request|req|c\.req)`;

export function analyzeHandler(source: string): HandlerInfo {
    const s = stripComments(source);
    const readsRawBody = new RegExp(`\\b${REQ}\\.(?:text|arrayBuffer)\\(\\)`).test(s);
    const readsJsonFromRequest = new RegExp(`\\b${REQ}\\.json\\(\\)`).test(s);
    const jsonIdx = s.search(new RegExp(`\\b${REQ}\\.json\\(\\)`));
    const parseIdx = s.search(/JSON\.parse\(/);
    const verifyIdx = Math.min(
        ...[s.search(/timingSafeEqual\(/), s.search(/\b\w*(?:sig|digest|hmac|expected|hex)\w*\s*(?:===|!==|==|!=)|(?:===|!==|==|!=)\s*\w*(?:sig|digest|hmac|expected|hex)/i)].map((i) => (i < 0 ? Infinity : i)),
    );
    const headerIdx = s.search(/headers\.get\(\s*["'`]x-signature["'`]\s*\)/i) < 0 ? Infinity : s.search(/headers\.get\(\s*["'`]x-signature["'`]\s*\)/i);
    const firstParse = Math.min(...[jsonIdx, parseIdx].map((i) => (i < 0 ? Infinity : i)));
    const hmacSha256 = (/["']HMAC["']/.test(s) && /["']SHA-256["']/.test(s) && /\.sign\(/.test(s)) || /createHmac\(\s*["']sha256["']/.test(s);
    const constantTime = /timingSafeEqual\(/.test(s) || /\|=\s*[\w.[\]]+\s*\^/.test(s);
    const strict = /\b\w*(?:sig|digest|hmac|expected|hex)\w*\s*(?:===|!==|==|!=)|(?:===|!==|==|!=)\s*\w*(?:sig|digest|hmac|expected|hex)/i.test(s);
    const env = [...s.matchAll(/\benv\.([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]);
    const conflict = s.match(/onConflict:\s*["'`]([\w, ]+)["'`]/);
    const client = s.match(/createClient\(\s*env\.(\w+)\s*,\s*env\.(\w+)/);
    const readsSignatureHeader = /headers\.get\(\s*["'`]x-signature["'`]\s*\)/i.test(s);
    const rejectsInvalid = /\b(?:401|403|400)\b/.test(s);
    const verifies = hmacSha256 && readsSignatureHeader && (constantTime || strict) && rejectsInvalid;
    return {
        hasRoute: /["'`]\/webhooks\/lemonsqueezy["'`]/.test(s),
        handlesOrderCreated: /["'`]order_created["'`]/.test(s),
        readsRawBody,
        readsJsonFromRequest,
        parseBeforeVerify: Number.isFinite(firstParse) && firstParse < Math.min(verifyIdx, headerIdx),
        bodyReadTwice: readsRawBody && readsJsonFromRequest,
        hmacSha256,
        wrongAlgorithm: /["']SHA-1["']|["']SHA-512["']|createHmac\(\s*["']sha(?:1|512)["']/.test(s),
        hex: /toString\(\s*["']hex["']\s*\)|toString\(16\)|\bhex\b/i.test(s),
        base64: /btoa\(|base64/i.test(s),
        readsSignatureHeader,
        constantTime,
        insecureCompare: strict && !constantTime,
        rejectsInvalid,
        non200Ok: /status:\s*(?:201|202|204)\b/.test(s),
        secretFromEnv: /\benv\.(?:\w*WEBHOOK\w*SECRET|LEMON\w*SECRET)\b/.test(s),
        hardcodedSecret: /(?:secret|signing)\w*\s*=\s*["'`][^"'`]{6,}["'`]/i.test(s),
        envReads: [...new Set(env)],
        readsCustomUserId: /custom_data/.test(s) && /user_id/.test(s),
        idempotent: /\.upsert\(/.test(s) && /order_id/.test(conflict?.[1] ?? "") ? "upsert" : /\.from\(\s*["']entitlements["']\s*\)\s*\.select\(/.test(s) && /\.eq\(\s*["']order_id["']/.test(s) ? "lookup" : "none",
        checksTestMode:
            /test_mode[^;{}]{0,80}(?:&&|\|\|)[^;{}]{0,80}env\.ENVIRONMENT|env\.ENVIRONMENT[^;{}]{0,80}(?:&&|\|\|)[^;{}]{0,80}test_mode|if\s*\([^)]*test_mode[^)]*\)\s*\{[^}]{0,160}env\.ENVIRONMENT/.test(s),
        onConflict: conflict?.[1] ?? null,
        ignoreDuplicates: /ignoreDuplicates:\s*true/.test(s),
        handlesRefund: /["']order_refunded["']/.test(s) && /\.(?:update|delete)\(/.test(s),
        supabaseKeyEnv: client?.[2] ?? null,
        verifies,
    };
}

// ---------- browser-side files ----------
export type SupabaseClientInfo = { createsClient: boolean; keySource: "env" | "literal" | "none"; keyEnvName: string | null; literalSecret: string | null; literalKeyRole: KeyRole };

export function analyzeSupabaseClient(source: string): SupabaseClientInfo {
    const s = stripComments(source);
    const m = s.match(/createClient\(\s*([^,]+),\s*([^,)]+)/);
    if (!m) return { createsClient: false, keySource: "none", keyEnvName: null, literalSecret: null, literalKeyRole: null };
    const arg = m[2].trim();
    const env = arg.match(/process\.env\.([A-Z0-9_]+)/);
    const lit = arg.match(/^["'`]([^"'`]+)["'`]/);
    return {
        createsClient: true,
        keySource: env ? "env" : lit ? "literal" : "none",
        keyEnvName: env?.[1] ?? null,
        literalSecret: lit && keyRole(lit[1]) === "service_role" ? lit[1] : null,
        literalKeyRole: lit ? keyRole(lit[1]) : null,
    };
}

export type AuthInfo = { magicLink: boolean; magicLinkRedirect: boolean; oauth: string | null; oauthRedirect: boolean; removedV1Api: boolean; usesClient: boolean };
export function analyzeAuth(source: string): AuthInfo {
    const s = stripComments(source);
    const otp = s.match(/\.auth\.signInWithOtp\(\s*\{([\s\S]*?)\}\s*\)/);
    const oauth = s.match(/\.auth\.signInWithOAuth\(\s*\{([\s\S]*?)\}\s*\)/);
    return {
        magicLink: !!otp && /\bemail\b/.test(otp[1]),
        magicLinkRedirect: !!otp && /emailRedirectTo\s*:/.test(otp[1]),
        oauth: oauth?.[1].match(/provider\s*:\s*["'`](\w+)["'`]/)?.[1] ?? null,
        oauthRedirect: !!oauth && /redirectTo\s*:/.test(oauth[1]),
        removedV1Api: /\.auth\.signIn\(/.test(s),
        usesClient: /import\s+[^;]*\bsupabase\b[^;]*from/.test(s) || /createClient\(/.test(s),
    };
}

export type CheckoutInfo = { buyUrl: boolean; customUserId: boolean; hardcodedUser: boolean };
export function analyzeCheckout(source: string): CheckoutInfo {
    const s = stripComments(source);
    return {
        buyUrl: /\/checkout\/buy\//.test(s),
        customUserId: /checkout(?:\[|%5B)custom(?:\]|%5D)(?:\[|%5B)user_id(?:\]|%5D)/i.test(s),
        hardcodedUser: /user_id(?:\]|%5D)=(?:\d|[a-f0-9]{8}-)/i.test(s),
    };
}

export type ProgressInfo = { table: boolean; writes: boolean; usesUpsert: boolean; onConflict: string | null; reads: boolean };
export function analyzeProgress(source: string): ProgressInfo {
    const s = stripComments(source);
    return {
        table: /\.from\(\s*["']progress["']\s*\)/.test(s),
        writes: /\.(?:upsert|insert)\(/.test(s),
        usesUpsert: /\.upsert\(/.test(s),
        onConflict: s.match(/onConflict:\s*["'`]([\w, ]+)["'`]/)?.[1].replace(/\s+/g, "") ?? null,
        reads: /\.select\(/.test(s),
    };
}

export type EntitlementClientInfo = { trustsBrowser: boolean; readsServer: boolean };
export function analyzeEntitlementClient(source: string): EntitlementClientInfo {
    const s = stripComments(source);
    return {
        trustsBrowser: /URLSearchParams|location\.search|searchParams|localStorage|sessionStorage|document\.cookie/.test(s),
        readsServer: /\.from\(\s*["']paid_levels["']\s*\)/.test(s),
    };
}
