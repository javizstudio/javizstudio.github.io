// The simulated API server. It runs in the same sandbox as your code and speaks the same HTTP shapes as a real one.
// Access tokens are real HS256 JWTs made with jwt.ts. Refresh tokens are random opaque strings kept in a table
// (the refresh token is NOT a JWT here: the server looks it up, which is what makes rotation and revoking easy).

import { API_ORIGIN, APP_ORIGIN, AUDIENCE, CDN_HOST } from "./consts";
import { signHS256, verifyJwt, type Claims } from "./jwt";

export type SameSite = "None" | "Lax" | "Strict";

export type ServerConfig = {
    /** Seconds an access token lives */
    accessTtl: number;
    /** Seconds a refresh token lives */
    refreshTtl: number;
    /** Give a new refresh token (and retire the old one) on every refresh */
    rotate: boolean;
    /** If a retired refresh token comes back, revoke the whole session family */
    reuseDetect: boolean;
    sameSite: SameSite;
    /** Refuse POST /auth/refresh when the Origin header is not our app */
    checkOrigin: boolean;
};

export const DEFAULT_CONFIG: ServerConfig = { accessTtl: 300, refreshTtl: 7 * 86400, rotate: true, reuseDetect: false, sameSite: "Lax", checkOrigin: false };

export const ACCESS_SECRET = "api-signing-key-7d1f3e0b9c2a4d58a6e1f0b3c9d7a2e4";

export type HttpRequest = {
    method: string;
    path: string;
    headers: Record<string, string>;
    body: unknown;
    /** Cookies the browser decided to send (name to value) */
    cookies: Record<string, string>;
    origin?: string;
};
export type SetCookie = { name: string; value: string; httpOnly: boolean; secure: boolean; sameSite: SameSite; path: string; maxAge: number };
export type HttpResponse = { status: number; statusText: string; headers: Record<string, string>; body: unknown; setCookies: SetCookie[] };

type User = { id: string; email: string; password: string; name: string; role: string };
type RefreshRecord = { value: string; family: string; userId: string; used: boolean; expiresAt: number };

export const USERS: User[] = [{ id: "u_ada", email: "ada@example.com", password: "correct-horse", name: "Ada Lovelace", role: "user" }];
export const ORDERS = [
    { id: 1001, item: "Keyboard", total: 79 },
    { id: 1002, item: "Monitor", total: 219 },
    { id: 1003, item: "USB cable", total: 9 },
];

const STATUS: Record<number, string> = { 200: "OK", 204: "No Content", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found" };

function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export class ApiServer {
    cfg: ServerConfig;
    private now: () => number;
    private rt = new Map<string, RefreshRecord>();
    families = new Map<string, { revoked: boolean; userId: string }>();
    private rand = rng(20260101);
    private seq = 0;
    stats = { logins: 0, refreshOk: 0, refreshDenied: 0, reuseDetected: 0, logouts: 0, ordersServed: 0 };

    constructor(now: () => number, cfg: Partial<ServerConfig> = {}) {
        this.now = now;
        this.cfg = { ...DEFAULT_CONFIG, ...cfg };
    }

    private token(prefix: string): string {
        let s = "";
        for (let i = 0; i < 24; i++) s += Math.floor(this.rand() * 36).toString(36);
        return `${prefix}_${s}`;
    }

    private async accessToken(user: User): Promise<string> {
        const iat = this.now();
        const claims: Claims = { iss: API_ORIGIN, sub: user.id, aud: AUDIENCE, role: user.role, iat, exp: iat + this.cfg.accessTtl, jti: `at_${++this.seq}` };
        return signHS256(claims, ACCESS_SECRET);
    }

    private newRefresh(family: string, userId: string): SetCookie {
        const value = this.token("rt");
        this.rt.set(value, { value, family, userId, used: false, expiresAt: this.now() + this.cfg.refreshTtl });
        return this.cookie(value, this.cfg.refreshTtl);
    }

    private cookie(value: string, maxAge: number): SetCookie {
        return { name: "refresh_token", value, httpOnly: true, secure: true, sameSite: this.cfg.sameSite, path: "/auth", maxAge };
    }

    /** "Password changed on another device": every session of this user ends. */
    revokeUser(userId: string) {
        for (const f of this.families.values()) if (f.userId === userId) f.revoked = true;
    }

    /** The cookie value of the latest refresh token of a family (the tests and the "thief" use this to know what was leaked). */
    familyOf(value: string): string | undefined {
        return this.rt.get(value)?.family;
    }
    isFamilyRevoked(value: string): boolean {
        const r = this.rt.get(value);
        return !r || this.families.get(r.family)?.revoked === true;
    }

    private res(status: number, body: unknown = null, extra: Partial<HttpResponse> = {}): HttpResponse {
        return { status, statusText: STATUS[status] ?? "", headers: { "content-type": "application/json" }, body, setCookies: [], ...extra };
    }

    async handle(req: HttpRequest): Promise<HttpResponse> {
        const key = `${req.method.toUpperCase()} ${req.path}`;
        switch (key) {
            case "POST /auth/login":
                return this.login(req);
            case "POST /auth/refresh":
                return this.refresh(req);
            case "POST /auth/logout":
                return this.logout(req);
            case "GET /me":
                return this.guarded(req, (c) => this.res(200, { id: c.sub, email: USERS.find((u) => u.id === c.sub)?.email, name: USERS.find((u) => u.id === c.sub)?.name, role: c.role }));
            case "GET /orders":
                return this.guarded(req, () => {
                    this.stats.ordersServed++;
                    return this.res(200, ORDERS);
                });
            case "GET /admin/stats":
                return this.guarded(req, (c) => (c.role === "admin" ? this.res(200, { users: 1204, revenue: 99120 }) : this.res(403, { error: "forbidden", message: "Admins only." })));
            default:
                return this.res(404, { error: "not_found" });
        }
    }

    private async login(req: HttpRequest): Promise<HttpResponse> {
        const b = (req.body ?? {}) as { email?: unknown; password?: unknown };
        const user = USERS.find((u) => u.email === b.email && u.password === b.password);
        if (!user) return this.res(401, { error: "invalid_credentials", message: "Wrong email or password." });
        const family = this.token("fam");
        this.families.set(family, { revoked: false, userId: user.id });
        const cookie = this.newRefresh(family, user.id);
        this.stats.logins++;
        return this.res(200, { accessToken: await this.accessToken(user), expiresIn: this.cfg.accessTtl, user: { id: user.id, email: user.email, name: user.name } }, { setCookies: [cookie] });
    }

    private async refresh(req: HttpRequest): Promise<HttpResponse> {
        const deny = (error: string, message: string, extra: Partial<HttpResponse> = {}) => {
            this.stats.refreshDenied++;
            return this.res(401, { error, message }, extra);
        };
        if (this.cfg.checkOrigin && req.origin !== APP_ORIGIN) {
            this.stats.refreshDenied++;
            return this.res(403, { error: "bad_origin", message: `Origin ${req.origin ?? "(none)"} is not allowed.` });
        }
        const value = req.cookies.refresh_token;
        if (!value) return deny("no_refresh_cookie", "The browser sent no refresh cookie.");
        const rec = this.rt.get(value);
        if (!rec) return deny("invalid_refresh_token", "Unknown refresh token.");
        const fam = this.families.get(rec.family)!;
        if (fam.revoked) return deny("session_revoked", "This session was ended. Log in again.", { setCookies: [this.cookie("", 0)] });
        if (this.now() >= rec.expiresAt) return deny("refresh_expired", "The refresh token expired.");
        if (rec.used) {
            if (this.cfg.reuseDetect) {
                fam.revoked = true;
                this.stats.reuseDetected++;
                return deny("reuse_detected", "A retired refresh token was used again. The whole session was revoked.", { setCookies: [this.cookie("", 0)] });
            }
            return deny("invalid_refresh_token", "This refresh token was already used.");
        }
        const user = USERS.find((u) => u.id === rec.userId)!;
        const setCookies: SetCookie[] = [];
        if (this.cfg.rotate) {
            rec.used = true;
            setCookies.push(this.newRefresh(rec.family, rec.userId));
        }
        this.stats.refreshOk++;
        return this.res(200, { accessToken: await this.accessToken(user), expiresIn: this.cfg.accessTtl }, { setCookies });
    }

    private logout(req: HttpRequest): HttpResponse {
        const rec = req.cookies.refresh_token ? this.rt.get(req.cookies.refresh_token) : undefined;
        if (rec) this.families.get(rec.family)!.revoked = true;
        this.stats.logouts++;
        return this.res(204, null, { setCookies: [this.cookie("", 0)] });
    }

    private async guarded(req: HttpRequest, ok: (claims: Claims) => HttpResponse): Promise<HttpResponse> {
        const auth = req.headers["authorization"];
        const fail = (error: string, message: string) => this.res(401, { error, message }, { headers: { "content-type": "application/json", "www-authenticate": `Bearer error="${error}"` } });
        if (!auth) return fail("missing_token", "Send Authorization: Bearer <token>.");
        const m = /^Bearer (.+)$/.exec(auth);
        if (!m) return fail("invalid_token", "Use the Bearer scheme.");
        const v = await verifyJwt(m[1], { algorithms: ["HS256"], secret: ACCESS_SECRET, now: this.now(), leeway: 0, issuer: API_ORIGIN, audience: AUDIENCE, requireExp: true });
        if (!v.ok) return fail(v.reason === "expired" ? "token_expired" : "invalid_token", v.message);
        // An access token is valid until exp, even if the session was revoked (that is why it is short-lived).
        return ok(v.payload);
    }
}

/** A site that is not ours. If it ever sees an Authorization header, our token leaked. */
export class ThirdParty {
    host = CDN_HOST;
    seen: { path: string; authorization: string | null }[] = [];
    handle(req: HttpRequest): HttpResponse {
        this.seen.push({ path: req.path, authorization: req.headers["authorization"] ?? null });
        return { status: 200, statusText: "OK", headers: { "content-type": "application/json" }, body: { avatar: "🙂" }, setCookies: [] };
    }
    get leaks(): number {
        return this.seen.filter((s) => s.authorization !== null).length;
    }
}
