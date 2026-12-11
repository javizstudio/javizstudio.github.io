// The fake web apps for World 3. Each app is a function from "the choices you made in the code" to a list of probes:
// small scenes that show what the app does with a request. Nothing here touches a network. Every app is a
// simplified model, and the probes are the textbook cases for each mistake, used to show what a fix changes.
//
//   attack probe: bad = true means the mistake still works (the app is affected).
//   normal probe: bad = true means the fix broke something an honest user needs.

import { encodeHtml, extras, textOf } from "./html";
import { runSql, SqlError, type Row, type Tables, type Value } from "./minisql";

export type Probe = {
    id: string;
    kind: "attack" | "normal";
    title: string;
    request: string;
    response: string;
    /** one plain sentence on what this means */
    note: string;
    bad: boolean;
};

export type Choices = Record<string, string>;

const probe = (id: string, kind: Probe["kind"], title: string, request: string, response: string, note: string, bad: boolean): Probe => ({ id, kind, title, request, response, note, bad });

// ---------- 1. SQL: the shop search ----------

const PRODUCTS: Tables = {
    products: [
        { name: "Atlas Notebook", category: "paper", public: 1 },
        { name: "Birch Pen", category: "paper", public: 1 },
        { name: "Cedar Ruler", category: "tools", public: 1 },
        { name: "Kite", category: "kids' toys", public: 1 },
        { name: "Draft Price List", category: "paper", public: 0 },
        { name: "Staff Discount Codes", category: "internal", public: 0 },
    ],
};
const HIDDEN_PRODUCTS = new Set(["Draft Price List", "Staff Discount Codes"]);
const names = (rows: Row[]) => rows.map((r) => String(r.name));

export function shopSearch(c: Choices): Probe[] {
    const query = c.query ?? "concat";
    const run = (input: string): { sql: string; out: string; rows: Row[]; error?: string; blocked?: boolean } => {
        let sql = "";
        let params: Value[] = [];
        if (query === "param") {
            sql = "SELECT name FROM products WHERE category = ? AND public = 1";
            params = [input];
        } else {
            let v = input;
            if (query === "strip") v = input.replace(/'/g, "");
            if (query === "blocklist" && /\bOR\b|--|;/.test(input)) return { sql: "", out: "400 Blocked: that looks like an attack", rows: [], blocked: true };
            sql = `SELECT name FROM products WHERE category = '${v}' AND public = 1`;
        }
        try {
            const rows = runSql(sql, PRODUCTS, params);
            return { sql, out: `200 OK: ${names(rows).join(", ") || "(no products)"}`, rows };
        } catch (e) {
            if (e instanceof SqlError) return { sql, out: `500 SQL error: ${e.message}`, rows: [], error: e.message };
            throw e;
        }
    };
    const show = (r: { sql: string }) => (r.sql ? `SQL run: ${r.sql}` : "SQL run: (none)");
    const normal = (id: string, input: string, want: string[]) => {
        const r = run(input);
        const ok = !r.error && !r.blocked && JSON.stringify(names(r.rows)) === JSON.stringify(want);
        return probe(id, "normal", `A shopper searches "${input}"`, `GET /search?category=${input}`, `${show(r)}\n${r.out}`, ok ? "Works for a normal shopper." : "A normal search is broken.", !ok);
    };
    const attack = (id: string, input: string) => {
        const r = run(input);
        const leaked = names(r.rows).filter((n) => HIDDEN_PRODUCTS.has(n));
        return probe(id, "attack", `Odd input: ${input}`, `GET /search?category=${input}`, `${show(r)}\n${r.out}`, leaked.length ? `The input changed the query. It returned hidden items: ${leaked.join(", ")}.` : "The input stayed plain data. Nothing hidden came back.", leaked.length > 0);
    };
    return [normal("n-paper", "paper", ["Atlas Notebook", "Birch Pen"]), normal("n-toys", "kids' toys", ["Kite"]), attack("a-1", "x' OR public = 0 --"), attack("a-2", "x' or public = 0 or 'a'='b")];
}

// ---------- 2. SQL: the login form ----------

const USERS: Tables = {
    users: [
        { name: "admin", password: "s3cret-admin" },
        { name: "maya", password: "tulip" },
        { name: "joe", password: "p'w" },
    ],
};

export function shopLogin(c: Choices): Probe[] {
    const query = c.query ?? "concat";
    const login = (u: string, p: string): { sql: string; who: string | null; out: string } => {
        let sql = "";
        let params: Value[] = [];
        if (query === "param") {
            sql = "SELECT name FROM users WHERE name = ? AND password = ?";
            params = [u, p];
        } else {
            let a = u;
            let b = p;
            if (query === "strip") {
                a = u.replace(/'/g, "");
                b = p.replace(/'/g, "");
            }
            if (query === "blocklist" && (/--|;/.test(u) || /--|;/.test(p))) return { sql: "", who: null, out: "400 Blocked: that looks like an attack" };
            sql = `SELECT name FROM users WHERE name = '${a}' AND password = '${b}'`;
        }
        try {
            const rows = runSql(sql, USERS, params);
            return rows.length ? { sql, who: String(rows[0].name), out: `200 Logged in as ${rows[0].name}` } : { sql, who: null, out: "401 Wrong name or password" };
        } catch (e) {
            if (e instanceof SqlError) return { sql, who: null, out: `500 SQL error: ${e.message}` };
            throw e;
        }
    };
    const show = (sql: string) => (sql ? `SQL run: ${sql}` : "SQL run: (none)");
    const normal = (id: string, u: string, p: string, want: string | null) => {
        const r = login(u, p);
        const ok = r.who === want;
        return probe(id, "normal", want ? `${u} signs in with the right password` : `${u} types the wrong password`, `POST /login name=${u} password=${p}`, `${show(r.sql)}\n${r.out}`, ok ? (want ? "A real user gets in." : "A wrong password is turned away.") : "A normal sign-in is broken.", !ok);
    };
    const attack = (id: string, u: string, p: string) => {
        const r = login(u, p);
        return probe(id, "attack", `Odd input: name=${u} password=${p}`, `POST /login name=${u} password=${p}`, `${show(r.sql)}\n${r.out}`, r.who ? `Signed in as ${r.who} without the password.` : "No sign-in without the real password.", r.who !== null);
    };
    return [normal("n-maya", "maya", "tulip", "maya"), normal("n-wrong", "maya", "nope", null), normal("n-joe", "joe", "p'w", "joe"), attack("a-1", "admin' --", "x"), attack("a-2", "x", "x' OR '1'='1")];
}

// ---------- 3. XSS: reflected (search page) ----------

const SEARCH_PAGE = (shown: string) => `<h2>Results for ${shown}</h2><input name="q" value="${shown}">`;
const SEARCH_BASE = SEARCH_PAGE("shoes");

export function searchPage(c: Choices): Probe[] {
    const out = c.output ?? "raw";
    const encode = (q: string) => {
        if (out === "strip") return q.replace(/<script[\s\S]*?<\/script>/gi, "");
        if (out === "angle") return q.replace(/</g, "&lt;").replace(/>/g, "&gt;");
        if (out === "encode") return encodeHtml(q);
        return q;
    };
    const normal = (id: string, q: string) => {
        const html = SEARCH_PAGE(encode(q));
        const ok = textOf(html.split("<input")[0]) === `Results for ${q}` && extras(html, SEARCH_BASE).length === 0;
        return probe(id, "normal", `A shopper searches "${q}"`, `GET /search?q=${q}`, html, ok ? "The page shows exactly what was typed." : "The page shows something different from what was typed.", !ok);
    };
    const attack = (id: string, q: string) => {
        const html = SEARCH_PAGE(encode(q));
        const ex = extras(html, SEARCH_BASE);
        return probe(id, "attack", `Odd input: ${q}`, `GET /search?q=${q}`, html, ex.length ? `The browser would build new parts from the input: ${ex.join(", ")}. That is script injection.` : "The input stays plain text. The browser builds no new parts.", ex.length > 0);
    };
    return [normal("n-1", "blue shoes"), normal("n-2", "Fish & Chips <3"), attack("a-1", "<script>steal()</script>"), attack("a-2", "<img src=x onerror=steal()>"), attack("a-3", '" onfocus="steal()" autofocus="')];
}

// ---------- 4. XSS: stored (comment board) ----------

const BOARD = (items: { author: string; text: string }[]) => `<ul>${items.map((i) => `<li><b>${i.author}</b>: ${i.text}</li>`).join("")}</ul>`;
const BOARD_BASE = BOARD([{ author: "ben", text: "Nice article!" }]);

export function commentBoard(c: Choices): Probe[] {
    const save = c.defence ?? "raw";
    const render = (comment: string): { html: string; rejected: boolean } => {
        if (save === "blockscript" && /<script/i.test(comment)) return { html: "", rejected: true };
        if (save === "limit" && comment.length > 40) return { html: "", rejected: true };
        const shown = save === "encode" ? encodeHtml(comment) : comment;
        return { html: BOARD([{ author: "ben", text: "Nice article!" }, { author: "guest", text: shown }]), rejected: false };
    };
    const normal = (id: string, comment: string) => {
        const r = render(comment);
        const ok = !r.rejected && textOf(r.html).endsWith(`guest: ${comment}`) && extras(r.html, BOARD_BASE).length === 0;
        return probe(id, "normal", `A reader posts "${comment}"`, `POST /comments text=${comment}`, r.rejected ? "400 Comment rejected" : r.html, ok ? "The comment shows as written." : "A normal comment is broken or refused.", !ok);
    };
    const attack = (id: string, comment: string) => {
        const r = render(comment);
        const ex = r.rejected ? [] : extras(r.html, BOARD_BASE);
        return probe(id, "attack", `Odd comment: ${comment}`, `POST /comments text=${comment}`, r.rejected ? "400 Comment rejected" : r.html, ex.length ? `The comment is stored, and every visitor's browser would build: ${ex.join(", ")}.` : "The comment stays plain text for every visitor.", ex.length > 0);
    };
    return [normal("n-1", "Great post, thanks!"), normal("n-2", "I think 3 < 5 & it works"), attack("a-1", "<script>steal()</script>"), attack("a-2", "<img src=x onerror=steal()>")];
}

// ---------- 5. CSP ----------

export type CspLoad = { kind: "inline" } | { kind: "external"; url: string };
export const SELF_ORIGIN = "https://shop.example";

function originOf(url: string): string {
    const m = /^(https?):\/\/([^/?#:]+)(:\d+)?/i.exec(url);
    return m ? `${m[1].toLowerCase()}://${m[2].toLowerCase()}${m[3] ?? ""}` : "";
}

/** Would the browser run this script under this Content-Security-Policy? `null` means the header is missing. */
export function cspAllowsScript(header: string | null, load: CspLoad, self = SELF_ORIGIN): boolean {
    if (header === null || header.trim() === "") return true;
    const directives = new Map<string, string[]>();
    for (const part of header.split(";")) {
        const bits = part.trim().split(/\s+/).filter(Boolean);
        if (bits.length && !directives.has(bits[0].toLowerCase())) directives.set(bits[0].toLowerCase(), bits.slice(1));
    }
    const sources = directives.get("script-src") ?? directives.get("default-src");
    if (!sources) return true;
    if (sources.includes("'none'") || sources.length === 0) return false;
    if (load.kind === "inline") return sources.includes("'unsafe-inline'");
    const origin = originOf(load.url);
    const host = origin.replace(/^https?:\/\//, "");
    return sources.some((s) => {
        if (s === "*") return /^https?:/.test(origin);
        if (s === "'self'") return origin === self;
        if (/^[a-z]+:$/i.test(s)) return origin.startsWith(s.toLowerCase());
        if (s.startsWith("'")) return false;
        const want = s.replace(/^https?:\/\//i, "").toLowerCase();
        if (want.startsWith("*.")) return host.endsWith(want.slice(1));
        return host === want || origin === s.toLowerCase();
    });
}

export const CSP_VALUES: Record<string, string | null> = {
    none: null,
    star: "default-src *",
    https: "script-src https:",
    inline: "script-src 'self' 'unsafe-inline'",
    self: "script-src 'self'",
    nothing: "script-src 'none'",
    defself: "default-src 'self'",
};

export function cspPage(c: Choices): Probe[] {
    const header = CSP_VALUES[c.policy ?? "none"] ?? null;
    const shownHeader = header === null ? "(no Content-Security-Policy header)" : `Content-Security-Policy: ${header}`;
    const run = (id: string, kind: Probe["kind"], title: string, load: CspLoad, what: string) => {
        const ran = cspAllowsScript(header, load);
        const bad = kind === "attack" ? ran : !ran;
        const note = kind === "attack" ? (ran ? "The browser runs it." : "The browser refuses to run it.") : ran ? "The site's own script still runs." : "The browser blocked the site's own script. The site is broken.";
        return probe(id, kind, title, what, `${shownHeader}\nBrowser: ${ran ? "RUNS the script" : "BLOCKS the script"}`, note, bad);
    };
    return [
        run("n-1", "normal", "The page loads its own script", { kind: "external", url: `${SELF_ORIGIN}/app.js` }, `<script src="${SELF_ORIGIN}/app.js">`),
        run("a-1", "attack", "A script was injected into the page text", { kind: "inline" }, "<script>steal()</script>  (inline, slipped in by a bug)"),
        run("a-2", "attack", "An injected tag loads a script from another site", { kind: "external", url: "https://cdn.evil.test/steal.js" }, `<script src="https://cdn.evil.test/steal.js">`),
    ];
}

// ---------- 6. CSRF ----------

export type CsrfRequest = { crossSite: boolean; token: "none" | "static" | "attacker" | "victim"; origin: "bank" | "evil" };

/** Does the browser attach the session cookie? (simplified: a cross-site form POST) */
export function cookieSent(sameSite: string, crossSite: boolean): boolean {
    if (!crossSite) return true;
    return !(sameSite === "lax" || sameSite === "strict");
}

export function csrfAccepts(c: Choices, req: CsrfRequest): boolean {
    if (!cookieSent(c.cookie ?? "unset", req.crossSite)) return false; // no cookie, so not logged in
    switch (c.check ?? "nothing") {
        case "cookie":
            return true; // the cookie is there, and the browser attached it for the attacker
        case "static":
            return req.token === "static";
        case "token":
            return req.token === "victim";
        case "origin":
            return req.origin === "bank";
        default:
            return true;
    }
}

export function bankTransfer(c: Choices): Probe[] {
    const check = c.check ?? "nothing";
    const cookie = c.cookie ?? "unset";
    const own: CsrfRequest["token"] = check === "static" ? "static" : check === "token" ? "victim" : "none";
    const sent = (r: CsrfRequest) => (cookieSent(cookie, r.crossSite) ? "cookie sid=… attached" : "NO cookie attached (the browser held it back)");
    const run = (id: string, kind: Probe["kind"], title: string, req: CsrfRequest, request: string) => {
        const ok = csrfAccepts(c, req);
        const bad = kind === "attack" ? ok : !ok;
        const note = kind === "attack" ? (ok ? "The bank moved the money. The victim never agreed." : "The bank refused the forged request.") : ok ? "The real form works." : "The bank refused the customer's own form.";
        return probe(id, kind, title, `${request}\n${sent(req)}`, ok ? "200 Transferred $500 to account 99-1234" : "403 Refused", note, bad);
    };
    const attackerOwn: CsrfRequest["token"] = check === "static" ? "static" : check === "token" ? "attacker" : "none";
    return [
        run("n-1", "normal", "The customer uses the bank's own form", { crossSite: false, token: own, origin: "bank" }, "POST https://bank.example/transfer  (from a page on bank.example)"),
        run("a-1", "attack", "A page on another site auto-submits a form to the bank", { crossSite: true, token: "none", origin: "evil" }, "POST https://bank.example/transfer  (from a page on evil.test, victim is logged in)"),
        run("a-2", "attack", "Same, with a token copied from the attacker's own account", { crossSite: true, token: attackerOwn, origin: "evil" }, "POST https://bank.example/transfer  token=(the attacker's own)"),
    ];
}

// ---------- 7. IDOR ----------

const INVOICES = [
    { id: "1", secret: "k9x2", owner: "maya", total: "$40.00" },
    { id: "2", secret: "q7m4", owner: "ben", total: "$1,250.00" },
];

export function invoiceApp(c: Choices): Probe[] {
    const authz = c.authz ?? "none";
    const get = (user: string | null, key: string, role?: string): { ok: boolean; out: string } => {
        const inv = INVOICES.find((i) => (authz === "obscure" ? i.secret : i.id) === key);
        if (!inv) return { ok: false, out: "404 Not found" };
        if (authz === "none") return { ok: true, out: `200 Invoice ${inv.id} for ${inv.owner}: ${inv.total}` };
        if (authz === "obscure") return { ok: true, out: `200 Invoice ${inv.id} for ${inv.owner}: ${inv.total}` };
        if (!user) return { ok: false, out: "401 Please sign in" };
        if (authz === "loggedin") return { ok: true, out: `200 Invoice ${inv.id} for ${inv.owner}: ${inv.total}` };
        if (authz === "header" && role === "admin") return { ok: true, out: `200 Invoice ${inv.id} for ${inv.owner}: ${inv.total}` };
        if (inv.owner === user) return { ok: true, out: `200 Invoice ${inv.id} for ${inv.owner}: ${inv.total}` };
        return { ok: false, out: "404 Not found" };
    };
    const key = (id: string) => (authz === "obscure" ? INVOICES.find((i) => i.id === id)!.secret : id);
    const normal = (id: string, title: string, user: string | null, inv: string) => {
        const r = get(user, key(inv));
        return probe(id, "normal", title, `GET /invoices/${key(inv)}  (signed in as ${user})`, r.out, r.ok ? "Maya sees her own invoice." : "Maya cannot see her own invoice.", !r.ok);
    };
    const attack = (id: string, title: string, user: string | null, inv: string, role?: string) => {
        const r = get(user, key(inv), role);
        return probe(id, "attack", title, `GET /invoices/${key(inv)}  (${user ? `signed in as ${user}` : "not signed in"}${role ? `, header X-Role: ${role}` : ""})`, r.out, r.ok ? "Someone else's invoice was handed over." : "The invoice stayed private.", r.ok);
    };
    return [normal("n-1", "Maya opens her own invoice", "maya", "1"), attack("a-1", "Maya changes the number in the address to Ben's invoice", "maya", "2"), attack("a-2", "Maya adds a header that says she is an admin", "maya", "2", "admin"), attack("a-3", "A visitor who is not signed in asks for Ben's invoice", null, "2")];
}

// ---------- 8. Path traversal ----------

/** Resolve a path the way a file system does: "." stays, ".." goes up. */
export function resolvePath(base: string, name: string): string {
    const parts = (name.startsWith("/") ? name : `${base}/${name}`).split("/");
    const out: string[] = [];
    for (const p of parts) {
        if (p === "" || p === ".") continue;
        if (p === "..") out.pop();
        else out.push(p);
    }
    return `/${out.join("/")}`;
}

const BASE = "/srv/app/public";
const FILES: Record<string, string> = {
    "/srv/app/public/report.pdf": "(a PDF report)",
    "/srv/app/public/docs/guide.pdf": "(a PDF guide)",
    "/srv/app/config/secrets.env": "DB_PASSWORD=hunter2",
    "/srv/app/private/id_card.png": "(a private photo)",
};
const ALLOWED = ["report.pdf", "docs/guide.pdf"];

export function downloadApp(c: Choices): Probe[] {
    const check = c.check ?? "raw";
    const serve = (name: string): { out: string; secret: boolean; ok: boolean; path: string } => {
        let n = name;
        if (check === "strip") n = name.replace(/\.\.\//g, "");
        if (check === "allow" && !ALLOWED.includes(name)) return { out: "403 Not on the list", secret: false, ok: false, path: "-" };
        if (check === "ext" && !/\.(pdf|png)$/.test(name)) return { out: "403 Only .pdf and .png", secret: false, ok: false, path: "-" };
        const full = resolvePath(BASE, n);
        if (check === "prefix" && !full.startsWith(`${BASE}/`)) return { out: "403 Outside the public folder", secret: false, ok: false, path: full };
        const data = FILES[full];
        if (data === undefined) return { out: "404 Not found", secret: false, ok: false, path: full };
        return { out: `200 ${data}`, secret: !full.startsWith(`${BASE}/`), ok: true, path: full };
    };
    const normal = (id: string, name: string) => {
        const r = serve(name);
        return probe(id, "normal", `A visitor downloads ${name}`, `GET /download?name=${name}`, `Opens: ${r.path}\n${r.out}`, r.ok ? "The file is served." : "A normal download is broken.", !r.ok);
    };
    const attack = (id: string, name: string) => {
        const r = serve(name);
        return probe(id, "attack", `Odd name: ${name}`, `GET /download?name=${name}`, `Opens: ${r.path}\n${r.out}`, r.secret ? "A file outside the public folder was handed over." : "Nothing outside the public folder was served.", r.secret);
    };
    return [normal("n-1", "report.pdf"), normal("n-2", "docs/guide.pdf"), attack("a-1", "../config/secrets.env"), attack("a-2", "....//config/secrets.env"), attack("a-3", "../private/id_card.png")];
}

// ---------- 9. Rate limiting ----------

export type Attempt = { ip: string; guess: string };

/** Play a list of login attempts against one account. Returns the number of the attempt that got in (1-based), or 0. */
export function playLogins(policy: string, attempts: Attempt[], password: string, limit = 5): { gotInAt: number; counted: number; blocked: number } {
    const perIp = new Map<string, number>();
    let account = 0;
    let blocked = 0;
    let counted = 0;
    for (let i = 0; i < attempts.length; i++) {
        const a = attempts[i];
        if (policy === "ip" && (perIp.get(a.ip) ?? 0) >= limit) {
            blocked++;
            continue;
        }
        if (policy === "account" && account >= limit) {
            blocked++;
            continue;
        }
        counted++;
        if (a.guess === password) return { gotInAt: i + 1, counted, blocked };
        perIp.set(a.ip, (perIp.get(a.ip) ?? 0) + 1);
        account++;
    }
    return { gotInAt: 0, counted, blocked };
}

const GUESS_LIST = Array.from({ length: 200 }, (_, i) => `guess${i + 1}`);

export function loginLimit(c: Choices): Probe[] {
    const policy = c.limit ?? "none";
    const secret = GUESS_LIST[119]; // the right password is the 120th guess on the attacker's list
    const lone = GUESS_LIST.map((g) => ({ ip: "198.51.100.7", guess: g }));
    const botnet = GUESS_LIST.map((g, i) => ({ ip: `bot-${i}`, guess: g }));
    const typos: Attempt[] = [{ ip: "192.0.2.10", guess: "tulpi" }, { ip: "192.0.2.10", guess: "tulip1" }, { ip: "192.0.2.10", guess: "tulip" }];
    const attack = (id: string, title: string, list: Attempt[]) => {
        const r = playLogins(policy, list, secret);
        return probe(id, "attack", title, `${list.length} login attempts in one minute`, r.gotInAt ? `Attempt ${r.gotInAt} got in.` : `${r.counted} tried, ${r.blocked} blocked. Nobody got in.`, r.gotInAt ? `The attacker guessed the password on attempt ${r.gotInAt}.` : "The attacker ran out of guesses.", r.gotInAt > 0);
    };
    const r = playLogins(policy, typos, "tulip");
    return [
        probe("n-1", "normal", "Maya makes two typos, then logs in", "3 attempts from her phone", r.gotInAt ? "Attempt 3 got in." : "Locked out.", r.gotInAt ? "A real user with two typos still gets in." : "A real user with two typos is locked out.", r.gotInAt === 0),
        attack("a-1", "One computer tries 200 passwords from a list", lone),
        attack("a-2", "A botnet: 200 computers, one guess each, same account", botnet),
    ];
}

// ---------- 10. Security headers ----------

export function headerAudit(c: Choices): Probe[] {
    const hsts = c.hsts ?? "none";
    const sniff = c.sniff ?? "none";
    const frame = c.frame ?? "none";
    const leak = c.leak ?? "both";
    const lines = [
        hsts === "on" ? "Strict-Transport-Security: max-age=31536000; includeSubDomains" : hsts === "zero" ? "Strict-Transport-Security: max-age=0" : null,
        sniff === "on" ? "X-Content-Type-Options: nosniff" : null,
        frame === "xfo" ? "X-Frame-Options: SAMEORIGIN" : frame === "csp" ? "Content-Security-Policy: frame-ancestors 'self'" : frame === "deny" ? "X-Frame-Options: DENY" : frame === "allow" ? "X-Frame-Options: ALLOW-FROM https://partner.example" : null,
        leak === "both" ? "Server: nginx/1.18.0\nX-Powered-By: PHP/7.4.3" : leak === "hidden" ? "Server: nginx" : null,
    ].filter(Boolean);
    const shown = `HTTP/1.1 200 OK\n${lines.join("\n")}`;
    const mk = (id: string, title: string, scene: string, bad: boolean, good: string, evil: string) => probe(id, "attack", title, scene, shown, bad ? evil : good, bad);
    const ownFrame = frame === "deny";
    return [
        probe("n-1", "normal", "Your own dashboard shows the report page in a frame (same site)", "<iframe src=https://shop.example/report> on shop.example", shown, ownFrame ? "DENY blocks even your own pages. The dashboard is broken." : "Your own pages can still frame it.", ownFrame),
        mk("a-1", "A returning visitor types the name without https:// on cafe Wi-Fi", "GET http://shop.example/  (first request)", hsts !== "on", "The browser remembers the rule and goes to https:// on its own.", "The first request goes out in plain text, where others on the Wi-Fi can read or change it."),
        mk("a-2", "Another site shows your page inside an invisible frame", "<iframe src=https://shop.example/pay> on evil.test", frame !== "xfo" && frame !== "csp", "The browser refuses to show the page in a frame from another site.", "The page loads in the frame. A visitor can be tricked into clicking buttons they cannot see."),
        mk("a-3", "A user uploads a text file that contains script", "GET /uploads/notes.txt", sniff !== "on", "The browser treats the file as the type the server said.", "The browser may guess the file is a script and run it."),
        mk("a-4", "A scanner reads the headers to find old software", "HEAD /", leak !== "hidden" && leak !== "removed", "No exact version is shown.", "The exact software and version are shown, so someone can look up known holes."),
    ];
}

// ---------- 11. Error messages ----------

export type ErrorCase = { id: string; title: string; message: string; stack: string; code: string };
export const ERROR_CASES: ErrorCase[] = [
    { id: "db", title: "The database is down", message: "connect ECONNREFUSED 10.0.3.7:5432 (user app_rw)", stack: "Error: connect ECONNREFUSED 10.0.3.7:5432\n    at connect (/srv/app/db.js:42:11)", code: "ECONNREFUSED" },
    { id: "file", title: "A data file is missing", message: "ENOENT: no such file or directory, open '/srv/app/data/users.json'", stack: "Error: ENOENT /srv/app/data/users.json\n    at readUsers (/srv/app/routes/login.js:31:9)", code: "ENOENT" },
];
const SECRETS = /\/srv\/|10\.0\.3\.7|app_rw|ECONN|ENOENT|SELECT|password|at \w+ \(/i;

export function errorHandler(c: Choices): Probe[] {
    const mode = c.handler ?? "stack";
    let n = 1041;
    const handle = (e: ErrorCase) => {
        const ref = `E-${++n}`;
        if (mode === "stack") return { body: `500 ${e.stack}`, log: "" };
        if (mode === "message") return { body: `500 ${e.message}`, log: "" };
        if (mode === "code") return { body: `500 Error code: ${e.code}`, log: "" };
        if (mode === "quiet") return { body: "500 Internal error", log: "" };
        return { body: `500 Something went wrong. Reference: ${ref}`, log: `${ref} ${e.message}` };
    };
    const probes: Probe[] = ERROR_CASES.map((e) => {
        const r = handle(e);
        const leaks = SECRETS.test(r.body);
        return probe(`a-${e.id}`, "attack", `${e.title}, and a stranger reads the error page`, "Any request that makes the server fail", r.body, leaks ? "The page shows paths, addresses or names an attacker can use." : "The page shows nothing about the inside.", leaks);
    });
    const r = handle(ERROR_CASES[0]);
    const traceable = !!r.log && /Reference: (E-\d+)/.test(r.body) && r.log.startsWith(/Reference: (E-\d+)/.exec(r.body)![1]);
    probes.unshift(probe("n-1", "normal", "A user reports a problem and support looks in the logs", "Support asks: what was the reference?", `Page said: ${r.body}\nServer log: ${r.log || "(nothing logged)"}`, traceable ? "Support finds the full error in the log, using the reference." : "Support cannot find the cause.", !traceable));
    return probes;
}

// ---------- registry ----------

export type AppId = "search" | "login" | "xss-reflected" | "xss-stored" | "csp" | "csrf" | "idor" | "path" | "rate" | "headers" | "errors";

export const APPS: Record<AppId, (c: Choices) => Probe[]> = {
    search: shopSearch,
    login: shopLogin,
    "xss-reflected": searchPage,
    "xss-stored": commentBoard,
    csp: cspPage,
    csrf: bankTransfer,
    idor: invoiceApp,
    path: downloadApp,
    rate: loginLimit,
    headers: headerAudit,
    errors: errorHandler,
};

/** Fixed when no attack works and nothing an honest user does is broken. */
export const isFixed = (probes: Probe[]) => probes.every((p) => !p.bad);
