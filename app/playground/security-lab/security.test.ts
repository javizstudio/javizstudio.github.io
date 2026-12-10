// Checks Security Lab against independent truth: password maths against exact BigInt counting, the URL reader against
// Node's WHATWG `new URL`, the toy SQL engine against real SQLite, path resolving against node:path, and every
// mission of the fake web app: the vulnerable version is affected, the fixed one is not, wrong fixes are turned away.
// Run with: npm run test:security
import { posix } from "node:path";
import { checkTask, choicesOf, startAnswer } from "./check";
import { analyseEmail, attachmentRisk, EMAILS } from "./email";
import { averageCrackSeconds, BUCKETS, bitsChars, bitsWords, bucketOf, formatDuration, poolSize, SETS, type SetId } from "./entropy";
import { decodeEntities, encodeHtml, extras, inventory, textOf } from "./html";
import { runSql, SqlError, type Tables } from "./minisql";
import { missions, WORLDS } from "./missions";
import { evaluatePlan, FW_RULES, fwAllows, judgeAlert, judgeFirewall, LOGIN_LOG, ATTACK_MINUTES, SPOTS } from "./network";
import { APPS, cspAllowsScript, isFixed, playLogins, resolvePath, shopLogin, shopSearch } from "./sandbox";
import { editDistance, hostOf, impersonates, parseUrl, registrableDomain, urlTokens } from "./url";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, rel: number) => {
    if (!(Math.abs(got - want) <= rel * Math.abs(want))) fail(name, `got ${got}, want ${want}`);
};

// a small seeded random generator, so failures repeat
function rng(seed: number) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
}

// ---------- 1. password maths, against exact counting ----------
let entropyChecks = 0;
{
    const all: SetId[] = ["lower", "upper", "digits", "symbols"];
    eq("pool sizes", [poolSize(["lower"]), poolSize(["lower", "upper"]), poolSize(all), poolSize(["digits"])], [26, 52, 94, 10]);
    // the 32 symbols are exactly the printable ASCII that are not letters, digits or space
    let symbols = 0;
    for (let c = 33; c < 127; c++) if (!/[A-Za-z0-9]/.test(String.fromCharCode(c))) symbols++;
    eq("symbol count", [symbols, SETS.symbols.size], [32, 32]);
    // textbook values
    near("8 lowercase is about 37.6 bits", bitsChars(8, ["lower"]), 37.6, 0.002);
    near("6 digits is about 19.93 bits", bitsChars(6, ["digits"]), 19.93, 0.001);
    near("8 of 94 is about 52.4 bits", bitsChars(8, all), 52.44, 0.001);
    near("5 dice words is about 64.6 bits", bitsWords(5), 64.62, 0.001);
    const rand = rng(7);
    for (let i = 0; i < 400; i++) {
        const len = 1 + Math.floor(rand() * 20);
        const sets = all.filter(() => rand() < 0.5);
        if (!sets.length) sets.push("lower");
        const pool = BigInt(poolSize(sets));
        const space = pool ** BigInt(len); // exact number of possible passwords
        const bits = bitsChars(len, sets);
        // 2^floor(bits) <= space < 2^(floor(bits)+1) means floor(bits) is the bit length of space minus one
        const bitLength = space.toString(2).length;
        if (Math.floor(bits + 1e-9) !== bitLength - 1) fail("bits vs exact count", `${len} of ${pool}: bits ${bits}, exact bit length ${bitLength}`);
        // average time = half the space / rate, computed exactly with BigInt then converted
        const rate = [100, 10_000, 10_000_000_000][i % 3];
        const exact = Number(space) / 2 / rate;
        near(`crack time ${len} of ${pool} at ${rate}`, averageCrackSeconds(bits, rate), exact, 1e-9);
        entropyChecks += 2;
    }
    // a doubling of the guess rate halves the time; one more bit doubles it
    near("one more bit doubles the time", averageCrackSeconds(41, 1000), 2 * averageCrackSeconds(40, 1000), 1e-12);
    eq("durations", [formatDuration(0.0001), formatDuration(0.4), formatDuration(30), formatDuration(7200), formatDuration(3 * 86400), formatDuration(5 * 3.156e7), formatDuration(1e30)], ["less than a millisecond", "less than a second", "30 seconds", "2 hours", "3 days", "5 years", "longer than the age of the universe"]);
    eq("buckets", [bucketOf(59), bucketOf(60), bucketOf(86399), bucketOf(86400), bucketOf(3.1e7), bucketOf(3.2e7), bucketOf(3e9), bucketOf(3.2e9)], [0, 1, 1, 2, 2, 3, 3, 4]);
    // the mission with 10 billion guesses a second: independently computed with BigInt
    const crack = missions.find((m) => m.id === "crack-time")!;
    if (crack.task.kind === "assign") {
        const specs: [bigint, number][] = [[BigInt(10) ** BigInt(6), 0], [BigInt(26) ** BigInt(10), 1], [BigInt(94) ** BigInt(8), 2], [BigInt(94) ** BigInt(12), 4], [BigInt(7776) ** BigInt(6), 4]];
        specs.forEach(([space, want], i) => {
            const secs = Number(space) / 2 / 1e10;
            const bucket = secs < 60 ? 0 : secs < 86400 ? 1 : secs < 365.25 * 86400 ? 2 : secs < 100 * 365.25 * 86400 ? 3 : 4;
            if (bucket !== want || crack.task.kind !== "assign" || crack.task.rows[i].correct !== want) fail("crack-time answer", `row ${i}: expected bucket ${want} (${BUCKETS[want]}), independent says ${bucket}, mission says ${crack.task.kind === "assign" ? crack.task.rows[i].correct : "?"}`);
        });
    }
    entropyChecks += 7;
}

// ---------- 2. URL reading, against the WHATWG parser ----------
let urlChecks = 0;
{
    const tricky = [
        "https://example.com/",
        "https://login.example.com.evil.test/path",
        "https://example.com@evil.test/login",
        "https://user:pass@example.com:8443/a?b=c#d",
        "https://evil.test/https://example.com/",
        "https://evil.test/?next=https://example.com",
        "https://example.com.evil.test",
        "http://xn--exmple-cua.test/",
        "https://EXAMPLE.com/",
        "https://example.com:443@evil.test/",
        "https://[::1]:8080/path",
        "https://example.com\\@evil.test/",
        "https://a.b.c.d.example.co.uk/",
        "https://example.com#@evil.test/",
        "https://example.com?@evil.test",
        "https://exa%6Dple.com/",
        "https://example.com./",
        "https://evil.test:8080@example.com/",
        "https://user@name@example.com/",
        "  https://example.com/  ",
        "https://example.com:8080/",
        "http://example.com:80/",
        "https://xn--cobaltbnk-8xa.example/signin",
        "https://CobaltBank.example.login-help.test/",
        "https://secure-pay.test/?site=cobaltbank.example",
        "https://sub.example.com/a/b/c?x=y#z",
        "ftp://files.example.com/pub",
        "https://example.com:8443",
        "https://x.test//double//slash",
        "https:///example.com/",
        "https://exаmple.com/", // Cyrillic a
        "https://example.com\t/ta\nb",
    ];
    for (const u of tricky) {
        const mine = parseUrl(u);
        let truth: URL | null = null;
        try {
            truth = new URL(u);
        } catch {
            truth = null;
        }
        if (!truth) {
            if (mine) fail("url rejects", `${JSON.stringify(u)} is invalid for WHATWG but parsed`);
            continue;
        }
        if (!mine) {
            fail("url parses", `${JSON.stringify(u)} was not parsed`);
            continue;
        }
        // compare the host the browser connects to (the WHATWG parser turns look-alike letters into punycode)
        const mineHost = new URL(`https://${mine.host}/`).hostname;
        if (mineHost !== truth.hostname) fail("url host", `${JSON.stringify(u)}: mine ${mine.host}, WHATWG ${truth.hostname}`);
        const defaults: Record<string, string> = { "http:": "80", "https:": "443", "ftp:": "21" };
        const myPort = mine.port.replace(":", "");
        if ((myPort === defaults[truth.protocol] ? "" : myPort) !== truth.port) fail("url port", `${JSON.stringify(u)}: mine ${mine.port}, WHATWG ${truth.port}`);
        if (truth.protocol !== mine.scheme) fail("url scheme", `${JSON.stringify(u)}`);
        if (!!mine.userinfo !== !!(truth.username || truth.password)) fail("url userinfo", `${JSON.stringify(u)}: mine ${JSON.stringify(mine.userinfo)}, WHATWG ${truth.username}:${truth.password}`);
        urlChecks++;
    }
    // tricky ones with their expected host written by hand, so a bug cannot hide behind the parser agreeing with itself
    const hand: [string, string][] = [
        ["https://example.com@evil.test/login", "evil.test"],
        ["https://evil.test/https://example.com/", "evil.test"],
        ["https://login.example.com.evil.test/path", "login.example.com.evil.test"],
        ["https://example.com:443@evil.test/", "evil.test"],
        ["https://example.com#@evil.test/", "example.com"],
        ["https://example.com?@evil.test", "example.com"],
        ["https://user@name@example.com/", "example.com"],
        ["https://example.com\\@evil.test/", "example.com"],
        ["https://EXAMPLE.com/", "example.com"],
        ["https://[::1]:8080/path", "[::1]"],
    ];
    for (const [u, h] of hand) eq(`hand host of ${u}`, hostOf(u), h);
    // random links built from parts that contain traps
    const rand = rng(99);
    const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];
    for (let i = 0; i < 600; i++) {
        const u = `${pick(["http", "https"])}://${pick(["", "u@", "u:p@", "example.com@", "a@b@"])}${pick(["Example.COM", "a.b.test", "xn--abc.test", "x.co.uk", "[::1]", "10.0.0.1"])}${pick(["", ":81", ":8443", ":443"])}${pick(["", "/", "/p/q", "/https://good.test/", "/@evil.test", "?u=a@b.test", "#f@x.test", "//x"])}`;
        const mine = parseUrl(u);
        let truth: URL | null = null;
        try {
            truth = new URL(u);
        } catch {
            truth = null;
        }
        if (!truth || !mine) {
            if (!!truth !== !!mine) fail("random url validity", u);
            continue;
        }
        if (mine.host !== truth.hostname) fail("random url host", `${u}: mine ${mine.host}, WHATWG ${truth.hostname}`);
        urlChecks++;
    }
    // every link the missions show: the host token is the WHATWG hostname, and the tokens add up to the link
    for (const m of missions) {
        if (m.task.kind !== "select") continue;
        for (const g of m.task.groups) {
            if (g.view !== "url" || !g.url) continue;
            const t = urlTokens(g.url);
            const host = t.find((x) => x.role === "host")!.text;
            if (host !== new URL(g.url).hostname) fail(`mission ${m.id} host`, `${g.url}: ${host} vs ${new URL(g.url).hostname}`);
            if (t.map((x) => x.text).join("").toLowerCase() !== g.url.toLowerCase()) fail(`mission ${m.id} tokens`, g.url);
            urlChecks++;
        }
    }
    // owner of a host name
    const owners: [string, string][] = [
        ["shop.dappleshop.example", "dappleshop.example"],
        ["cobaltbank.example.secure-login.test", "secure-login.test"],
        ["www.fennel-forum.co.uk", "fennel-forum.co.uk"],
        ["a.b.c.dappleshop.example", "dappleshop.example"],
        ["support.birchstudio.example.help-desk.com", "help-desk.com"],
        ["example.com", "example.com"],
        ["10.1.2.3", "10.1.2.3"],
        ["x.com.au", "x.com.au"],
    ];
    for (const [h, o] of owners) eq(`owner of ${h}`, registrableDomain(h), o);
    eq("edit distance", [editDistance("kitten", "sitting"), editDistance("", "abc"), editDistance("same", "same")], [3, 3, 0]);
    eq("impersonation finds look-alikes", [impersonates("cobaltbnak.example", "cobaltbank.example") !== null, impersonates("cobaltbank-support.test", "cobaltbank.example") !== null, impersonates("cobaltbank.example.evil.test", "cobaltbank.example") !== null, impersonates("c0baltbank.example", "cobaltbank.example") !== null], [true, true, true, true]);
    eq("impersonation leaves real and unrelated names alone", [impersonates("links.cobaltbank.example", "cobaltbank.example"), impersonates("weather.test", "cobaltbank.example")], [null, null]);
}

// ---------- 3. the fake inbox ----------
let emailChecks = 0;
{
    const want: Record<string, string[]> = {
        bankFake: ["from", "l3", "t2"],
        shopFake: ["replyto", "t2", "attach"],
        bankReal: [],
        forumFake: ["l1"],
        forumReal: [],
        ceoFake: ["from", "replyto", "t1", "t2"],
    };
    for (const [id, parts] of Object.entries(want)) {
        const got = analyseEmail(EMAILS[id]).map((f) => f.id.split(":")[1]).sort();
        eq(`flags of ${id}`, got, [...parts].sort());
        emailChecks++;
    }
    eq("attachments", [attachmentRisk("a.pdf"), attachmentRisk("invoice.pdf.exe") !== null, attachmentRisk("x.html") !== null, attachmentRisk("noext"), attachmentRisk("photo.jpg")], [null, true, true, null, null]);
    // a fake can never score fewer flags than the real mail it copies: flipping the sender domain adds a flag
    const copy = { ...EMAILS.bankReal, fromAddr: "statements@cobaltbank.example.evil.test" };
    eq("a bad sender is flagged", analyseEmail(copy).some((f) => f.role === "from"), true);
    const copy2 = { ...EMAILS.bankReal, lines: [{ link: { text: "https://cobaltbank.example/x", href: "https://cobaltbank.example@evil.test/x" } }] };
    eq("user@ in a link is flagged", analyseEmail(copy2).some((f) => f.role === "link"), true);
}

// ---------- 4. HTML reading ----------
let htmlChecks = 0;
{
    eq("inventory", inventory('<h2>Hi</h2><input name="q" value="x" onfocus=go()>').sort(), ["h2", "input", "input@name", "input@onfocus", "input@value"]);
    eq("quotes hide a tag", inventory('<a title="<b>">x</a>').sort(), ["a", "a@title"]);
    eq("a comment is not a tag", inventory("<!-- <b> -->x"), []);
    eq("a lone < is text", [inventory("a < b").length, textOf("a < b")], [0, "a < b"]);
    eq("entities", decodeEntities("&lt;b&gt; &amp; &quot;x&quot; &#39;y&#39;"), `<b> & "x" 'y'`);
    // property: encoded text never becomes elements and always reads back as the same text
    const rand = rng(5);
    const alphabet = ['<', '>', '&', '"', "'", "/", "=", "a", "b", " ", "!", "s", "c", "r", "i", "p", "t", "o", "n", "e", "(", ")", "x", "1"];
    const pageOf = (s: string) => `<p title="${s}">${s}</p>`;
    const baseline = pageOf("x");
    for (let i = 0; i < 1500; i++) {
        let s = "";
        const n = 1 + Math.floor(rand() * 24);
        for (let k = 0; k < n; k++) s += alphabet[Math.floor(rand() * alphabet.length)];
        const page = pageOf(encodeHtml(s));
        if (extras(page, baseline).length) fail("encoded text is inert", `${JSON.stringify(s)} made ${extras(page, baseline)}`);
        if (textOf(page) !== s) fail("encoded text reads back", `${JSON.stringify(s)} -> ${JSON.stringify(textOf(page))}`);
        htmlChecks += 2;
    }
    // and the known bad strings do make elements when not encoded
    for (const s of ["<script>x()</script>", "<img src=x onerror=x()>", '" onfocus="x()" autofocus="']) {
        if (!extras(pageOf(s), baseline).length) fail("raw payload is detected", s);
        if (extras(pageOf(encodeHtml(s)), baseline).length) fail("encoded payload is inert", s);
        htmlChecks += 2;
    }
}

// ---------- 5. the toy SQL engine, against real SQLite ----------
let sqlChecks = 0;
{
    const sqlite = (process as unknown as { getBuiltinModule: (n: string) => unknown }).getBuiltinModule("node:sqlite") as { DatabaseSync: new (p: string) => { exec: (s: string) => void; prepare: (s: string) => { all: (...a: unknown[]) => Record<string, unknown>[] } } };
    const db = new sqlite.DatabaseSync(":memory:");
    db.exec(`CREATE TABLE products (name TEXT, category TEXT, public INTEGER);
INSERT INTO products VALUES ('Atlas Notebook','paper',1),('Birch Pen','paper',1),('Cedar Ruler','tools',1),('Kite','kids'' toys',1),('Draft Price List','paper',0),('Staff Discount Codes','internal',0);
CREATE TABLE users (name TEXT, password TEXT);
INSERT INTO users VALUES ('admin','s3cret-admin'),('maya','tulip'),('joe','p''w');`);
    const tables: Tables = {
        products: [
            { name: "Atlas Notebook", category: "paper", public: 1 },
            { name: "Birch Pen", category: "paper", public: 1 },
            { name: "Cedar Ruler", category: "tools", public: 1 },
            { name: "Kite", category: "kids' toys", public: 1 },
            { name: "Draft Price List", category: "paper", public: 0 },
            { name: "Staff Discount Codes", category: "internal", public: 0 },
        ],
        users: [
            { name: "admin", password: "s3cret-admin" },
            { name: "maya", password: "tulip" },
            { name: "joe", password: "p'w" },
        ],
    };
    const inputs = ["paper", "tools", "kids' toys", "nothing", "x' OR public = 0 --", "x' or public = 0 or 'a'='b", "paper' --", "' OR '1'='1", "a''b", "'", "paper' AND public = 1 OR category = 'tools", "x' OR 1=1 --", "(", "x') OR ('1'='1"];
    for (const input of inputs) {
        const sql = `SELECT name FROM products WHERE category = '${input}' AND public = 1`;
        let real: string[] | string;
        try {
            real = db.prepare(sql).all().map((r) => String(r.name));
        } catch {
            real = "error";
        }
        let mine: string[] | string;
        try {
            mine = runSql(sql, tables).map((r) => String(r.name));
        } catch (e) {
            if (!(e instanceof SqlError)) throw e;
            mine = "error";
        }
        eq(`sql ${JSON.stringify(input)}`, mine, real);
        // a bound parameter is data, so it must equal the plain JavaScript filter, whatever it contains
        const bound = runSql("SELECT name FROM products WHERE category = ? AND public = 1", tables, [input]).map((r) => String(r.name));
        eq(`param ${JSON.stringify(input)}`, bound, tables.products.filter((r) => r.category === input && r.public === 1).map((r) => String(r.name)));
        sqlChecks += 2;
    }
    for (const [u, p] of [["maya", "tulip"], ["maya", "nope"], ["admin' --", "x"], ["x", "x' OR '1'='1"], ["joe", "p'w"], ["x", "x' OR name = 'admin"]] as const) {
        const sql = `SELECT name FROM users WHERE name = '${u}' AND password = '${p}'`;
        let real: string[] | string;
        try {
            real = db.prepare(sql).all().map((r) => String(r.name));
        } catch {
            real = "error";
        }
        let mine: string[] | string;
        try {
            mine = runSql(sql, tables).map((r) => String(r.name));
        } catch {
            mine = "error";
        }
        eq(`login sql ${u} / ${p}`, mine, real);
        sqlChecks++;
    }
}

// ---------- 6. paths, CSP, login limits, backups, firewall, alerts ----------
let modelChecks = 0;
{
    // resolvePath against node:path
    const base = "/srv/app/public";
    const rand = rng(11);
    const parts = ["a", "b", "..", ".", "....", "docs", "x.pdf", "", "...", "secrets.env"];
    for (let i = 0; i < 800; i++) {
        const name = Array.from({ length: 1 + Math.floor(rand() * 6) }, () => parts[Math.floor(rand() * parts.length)]).join("/");
        const want = posix.resolve(base, name);
        const got = resolvePath(base, name);
        if (want !== got) fail("resolvePath", `${JSON.stringify(name)}: mine ${got}, node ${want}`);
        modelChecks++;
    }
    eq("resolvePath climbs out", resolvePath(base, "../config/secrets.env"), "/srv/app/config/secrets.env");
    eq("the 'strip ../ once' bypass", resolvePath(base, "....//config/secrets.env".replace(/\.\.\//g, "")), "/srv/app/config/secrets.env");

    // CSP, by hand
    const self = "https://shop.example";
    const csp: [string | null, boolean, boolean, boolean][] = [
        // header, own script, inline, evil script
        [null, true, true, true],
        ["default-src *", true, false, true],
        ["script-src https:", true, false, true],
        ["script-src 'self' 'unsafe-inline'", true, true, false],
        ["script-src 'self'", true, false, false],
        ["script-src 'none'", false, false, false],
        ["default-src 'self'", true, false, false],
        ["default-src 'self'; script-src 'self' https://cdn.evil.test", true, false, true],
        ["script-src *.shop.example", false, false, false],
        ["img-src *", true, true, true],
    ];
    for (const [h, own, inline, evil] of csp) {
        eq(`csp own ${h}`, cspAllowsScript(h, { kind: "external", url: `${self}/app.js` }), own);
        eq(`csp inline ${h}`, cspAllowsScript(h, { kind: "inline" }), inline);
        eq(`csp evil ${h}`, cspAllowsScript(h, { kind: "external", url: "https://cdn.evil.test/steal.js" }), evil);
        modelChecks += 3;
    }

    // login limits, by counting
    const list = Array.from({ length: 200 }, (_, i) => ({ ip: "1.1.1.1", guess: `g${i + 1}` }));
    eq("no limit: the 120th guess gets in", playLogins("none", list, "g120").gotInAt, 120);
    eq("per account: five tries then locked", playLogins("account", list, "g120"), { gotInAt: 0, counted: 5, blocked: 195 });
    eq("per IP stops one address", playLogins("ip", list, "g120").gotInAt, 0);
    eq("per IP does not stop many addresses", playLogins("ip", list.map((a, i) => ({ ...a, ip: `h${i}` })), "g120").gotInAt, 120);
    eq("the 5th guess still counts", playLogins("account", list, "g5").gotInAt, 5);
    eq("the 6th guess is blocked", playLogins("account", list, "g6").gotInAt, 0);
    modelChecks += 5;

    // backup plans: brute force every subset against a differently written rule
    let solutions = 0;
    const optional = SPOTS.filter((s) => !s.locked);
    for (let mask = 0; mask < 1 << optional.length; mask++) {
        const ids = optional.filter((_, i) => mask & (1 << i)).map((s) => s.id);
        const set = [SPOTS[0], ...optional.filter((_, i) => mask & (1 << i))];
        const media = new Set(set.map((s) => s.medium));
        const independent = set.length >= 3 && media.size >= 2 && set.some((s) => s.offsite) && set.some((s) => s.protectedFromRansomware);
        if (evaluatePlan(ids).ok !== independent) fail("backup rule", `${ids.join(",")}`);
        if (independent) solutions++;
        modelChecks++;
    }
    if (solutions < 2) fail("backup solutions", `only ${solutions} plans are right`);
    eq("the classic bad plan (two always-connected copies)", evaluatePlan(["usb", "nas"]).ok, false);
    eq("the plan the mission teaches", evaluatePlan(["drawer", "versioned"]).ok, true);

    // firewall: default deny
    eq("default deny with no rules", fwAllows([], { port: 443, from: "internet" }), false);
    eq("the answer", judgeFirewall(["https", "ssh-office"]).ok, true);
    eq("port 80 is optional", judgeFirewall(["https", "http", "ssh-office"]).ok, true);
    eq("ssh from anywhere is a hole", judgeFirewall(["https", "ssh-any"]).ok, false);
    eq("allow-all is a hole", judgeFirewall(["all"]).openHoles.length >= 4, true);
    eq("HTTPS only locks the office out", judgeFirewall(["https"]).blockedNeeded.length, 1);
    let fwOk = 0;
    for (let mask = 0; mask < 1 << FW_RULES.length; mask++) if (judgeFirewall(FW_RULES.filter((_, i) => mask & (1 << i)).map((r) => r.id)).ok) fwOk++;
    eq("exactly two firewall rule sets work (with or without port 80)", fwOk, 2);
    modelChecks += 7;

    // alert: the working thresholds are exactly the gap between the busiest normal minute and the weakest attack minute
    const normalMax = Math.max(...LOGIN_LOG.filter((_, i) => !ATTACK_MINUTES.includes(i)));
    const attackMin = Math.min(...ATTACK_MINUTES.map((i) => LOGIN_LOG[i]));
    const good: number[] = [];
    for (let t = 0; t <= 120; t++) if (judgeAlert(t).ok) good.push(t);
    eq("alert thresholds that work", [good[0], good[good.length - 1], good.length], [normalMax + 1, attackMin, attackMin - normalMax]);
    modelChecks++;
}

// ---------- 7. the sandbox apps: vulnerable is affected, fixed is not ----------
let appChecks = 0;
let wrongFixes = 0;
{
    // the first inputs of the shop search, by hand
    const probes = shopSearch({ query: "concat" });
    eq("concat search is affected by both attacks", probes.filter((p) => p.kind === "attack").map((p) => p.bad), [true, true]);
    eq("concat search breaks on an honest apostrophe", probes.find((p) => p.id === "n-toys")!.bad, true);
    eq("parameterised search is fine", shopSearch({ query: "param" }).every((p) => !p.bad), true);
    eq("login by param is fine", shopLogin({ query: "param" }).every((p) => !p.bad), true);
    let multi = "no error";
    try {
        runSql("SELECT name FROM products WHERE category = 'x'; DROP TABLE products; --' AND public = 1", { products: [] });
    } catch (e) {
        multi = e instanceof SqlError ? "error" : "other";
    }
    // CSRF: each defence on its own, written out by hand
    const csrfFixed = (cookie: string, check: string) => isFixed(APPS.csrf({ cookie, check }));
    eq("SameSite=Lax alone stops the forged form", csrfFixed("lax", "nothing"), true);
    eq("SameSite=Strict alone stops it", csrfFixed("strict", "nothing"), true);
    eq("a per-session token alone stops it", csrfFixed("unset", "token"), true);
    eq("an Origin check alone stops it", csrfFixed("none", "origin"), true);
    eq("a login check is not a CSRF check", csrfFixed("unset", "cookie"), false);
    eq("one token for everybody is not a CSRF token", csrfFixed("none", "static"), false);
    eq("SameSite=None is not a fix", csrfFixed("none", "nothing"), false);
    appChecks += 7;
    eq("a second statement is refused, not run", multi, "error");
    eq("login by concat lets odd input in", shopLogin({ query: "concat" }).filter((p) => p.kind === "attack").every((p) => p.bad), true);
    appChecks += 4;

    for (const m of missions) {
        if (m.task.kind !== "fix") continue;
        const t = m.task;
        const probesOf = (picks: number[]) => APPS[t.app](choicesOf(t, picks));
        const start = probesOf(startAnswer(t).kind === "fix" ? (startAnswer(t) as { picks: number[] }).picks : []);
        const sol = probesOf((m.solution as { picks: number[] }).picks);
        // the vulnerable start is affected, and every attack probe works against at least one wrong version
        if (!start.some((x) => x.kind === "attack" && x.bad)) fail(`${m.id} start`, "no attack affects the vulnerable version");
        // no attack works against the fixed version, and every normal use works
        for (const p of sol) if (p.bad) fail(`${m.id} solution`, `probe ${p.id} (${p.kind}) is still bad: ${p.note}`);
        if (!sol.some((p) => p.kind === "attack") || !sol.some((p) => p.kind === "normal")) fail(`${m.id} probes`, "needs at least one attack and one normal probe");
        // brute force: every combination of choices; the solution is in the fixed set, the start is not, every listed wrong answer is not
        const total = t.slots.reduce((n, s) => n * s.variants.length, 1);
        let fixedCount = 0;
        const everBad = new Set<string>();
        for (let k = 0; k < total; k++) {
            let rest = k;
            const picks = t.slots.map((s) => {
                const i = rest % s.variants.length;
                rest = Math.floor(rest / s.variants.length);
                return i;
            });
            const ps = probesOf(picks);
            for (const p of ps) if (p.bad) everBad.add(p.id);
            if (isFixed(ps)) fixedCount++;
        }
        for (const p of sol) if (p.kind === "attack" && !everBad.has(p.id)) fail(`${m.id} probe ${p.id}`, "this probe never catches any wrong version");
        if (fixedCount === 0) fail(`${m.id} fixable`, "no combination fixes it");
        for (const w of m.wrong) {
            const pk = (w as { picks: number[] }).picks;
            if (isFixed(probesOf(pk))) fail(`${m.id} wrong`, `a wrong answer fixes it: ${pk}`);
            if (checkTask(t, w).ok) fail(`${m.id} wrong check`, "checkTask accepts a wrong fix");
        }
        // each variant explains itself, and variant codes differ
        for (const s of t.slots) {
            if (new Set(s.variants.map((v) => v.value)).size !== s.variants.length) fail(`${m.id} slot ${s.id}`, "duplicate values");
            if (new Set(s.variants.map((v) => v.code)).size !== s.variants.length) fail(`${m.id} slot ${s.id}`, "duplicate code");
            for (const v of s.variants) if (!v.why) fail(`${m.id} slot ${s.id}`, "a variant has no explanation");
        }
        for (const s of t.slots) if (!t.code.some((l) => l.includes(`{{${s.id}}}`))) fail(`${m.id} code`, `no placeholder for ${s.id}`);
        appChecks += 4 + total;
    }
}

// ---------- 8. every mission ----------
{
    eq("six worlds", WORLDS.length, 6);
    eq("ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
    if (missions.length < 35) fail("mission count", `${missions.length} missions, want about 35 or more`);
    for (let w = 0; w < WORLDS.length; w++) if (missions.filter((m) => m.world === w).length < 4) fail(`world ${w}`, "fewer than 4 missions");
    const answers = new Set<number>();
    const kinds = new Set<string>();
    const worldsOrder = missions.map((m) => m.world);
    eq("missions are grouped by world in order", worldsOrder, [...worldsOrder].sort((a, b) => a - b));
    for (const [i, m] of missions.entries()) {
        const label = `mission ${i + 1} ${m.id}`;
        kinds.add(m.task.kind);
        if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3) fail(label, "quiz needs 3 distinct options");
        if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(label, "quiz answer out of range");
        answers.add(m.quiz.answer);
        if (!m.story || !m.goal || !m.hint || !m.learned || !m.title) fail(label, "missing text");
        const ok = checkTask(m.task, m.solution);
        if (!ok.ok) fail(label, `the solution fails: ${ok.message}`);
        const start = checkTask(m.task, startAnswer(m.task));
        if (start.ok) fail(label, "the starting state already solves it");
        if (!m.wrong.length) fail(label, "needs wrong answers");
        for (const w of m.wrong) {
            if (checkTask(m.task, w).ok) fail(label, `a wrong answer is accepted: ${JSON.stringify(w)}`);
            wrongFixes++;
        }
        // an answer of the wrong kind is never accepted
        const other = missions.find((x) => x.task.kind !== m.task.kind)!;
        if (checkTask(m.task, other.solution).ok) fail(label, "an answer of another kind is accepted");
        // select tasks: every id in the answer exists, and ids are unique
        if (m.task.kind === "select") {
            const ids = m.task.groups.flatMap((g) => g.items.map((x) => x.id));
            if (new Set(ids).size !== ids.length) fail(label, "duplicate item ids");
            for (const id of (m.solution as { picked: string[] }).picked) if (!ids.includes(id)) fail(label, `solution id ${id} does not exist`);
            for (const w of m.wrong) for (const id of (w as { picked: string[] }).picked) if (!ids.includes(id)) fail(label, `wrong id ${id} does not exist (a typo would hide a bug)`);
            for (const g of m.task.groups) if (g.view === "email" && !g.email) fail(label, "email group without an email");
            if (m.task.correct) for (const id of m.task.correct) if (!ids.includes(id)) fail(label, `correct id ${id} does not exist`);
        }
        if (m.task.kind === "assign") {
            for (const r of m.task.rows) if (r.correct < 0 || r.correct >= r.options.length || new Set(r.options).size !== r.options.length) fail(label, `row ${r.id} has bad options`);
            // the owner rows agree with the domain function
            if (m.id === "url-owner") for (const r of m.task.rows) if (r.options[r.correct] !== registrableDomain(r.text)) fail(label, `${r.text}: owner is ${registrableDomain(r.text)}`);
        }
        if (m.task.kind === "order") {
            if (new Set(m.task.correct).size !== m.task.steps.length || m.task.start.join() === m.task.correct.join()) fail(label, "bad order task");
            if ([...m.task.start].sort().join() !== [...m.task.correct].sort().join()) fail(label, "start order has different steps");
        }
        // the first mission of each kind must not be answerable by doing nothing, and empty answers must fail
        if (m.task.kind === "select") if (checkTask(m.task, { kind: "select", picked: [] }).ok) fail(label, "picking nothing solves it");
        if (m.task.kind === "assign" && checkTask(m.task, { kind: "assign", picks: {} }).ok) fail(label, "an empty table solves it");
    }
    if (answers.size < 3) fail("quiz answers", `the right answer is always in the same place (${[...answers]})`);
    for (const k of ["gen", "select", "assign", "order", "fix", "alert"]) if (!kinds.has(k)) fail("task kinds", `no mission uses ${k}`);
    // password missions: wrong settings are turned away for the right reason
    const length = missions.find((m) => m.id === "length")!;
    const L = (n: number, sets: SetId[]) => checkTask(length.task, { kind: "gen", mode: "chars", length: n, sets, words: 3 });
    eq("12 lowercase is not enough, 13 is", [L(12, ["lower"]).ok, L(13, ["lower"]).ok], [false, true]);
    eq("the site refuses other characters", L(20, ["lower", "digits"]).ok, false);
    const pass = missions.find((m) => m.id === "passphrase")!;
    const P = (n: number) => checkTask(pass.task, { kind: "gen", mode: "words", length: 0, sets: [], words: n }).ok;
    eq("4 words is not enough, 5 is", [P(4), P(5), P(6)], [false, true, true]);
    // a passphrase beats the same-length string of letters
    eq("5 words are stronger than 8 random symbols", bitsWords(5) > bitsChars(8, ["lower", "upper", "digits", "symbols"]), true);
    eq("12 lowercase beat 8 of everything", bitsChars(12, ["lower"]) > bitsChars(8, ["lower", "upper", "digits", "symbols"]), true);
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} problem${failed === 1 ? "" : "s"} found`);
    process.exit(1);
}
const fixMissions = missions.filter((m) => m.task.kind === "fix").length;
console.log(
    `all good: ${missions.length} missions in ${WORLDS.length} worlds are solvable, none solved at the start, ${wrongFixes} wrong answers rejected; ${fixMissions} fake-app fixes checked with every combination (vulnerable affected, fixed not); ${entropyChecks} password-maths, ${urlChecks} URL (vs new URL), ${emailChecks} inbox, ${htmlChecks} HTML, ${sqlChecks} SQL (vs SQLite), ${modelChecks} model and ${appChecks} app checks`,
);
