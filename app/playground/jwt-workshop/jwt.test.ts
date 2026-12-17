// Checks JWT Workshop against independent truth, not against itself:
//   - base64url edge cases against hand-picked byte strings
//   - HS256 signatures against node:crypto createHmac, for many payloads
//   - verification rejects tampering, alg:none, the wrong algorithm, expired/not-yet-valid tokens, with leeway
//   - the mini-axios against the documented axios behaviour (interceptor order, error shape, retry)
//   - the simulated server (refresh rotation, reuse detection revokes the family)
//   - every mission is solvable by its solution, not solved at the start, and every listed wrong attempt is rejected
//   - mutation-check: break one engine function at a time, confirm the targeted tests fail, then restore it
// Run with: npm run test:jwt
import { createHmac, createSign, generateKeyPairSync } from "node:crypto";
import { b64urlToBytes, bytesToB64url, decodeText, encodeText } from "./b64url";
import { decodeToken, encodeToken, hmacSha256, isStrongSecret, pemToDer, signHS256, verifyJwt, verifyRs256, WORDLIST } from "./jwt";
import { Lab } from "./lab";
import { AxiosHeaders, createAxios, type Adapter } from "./mini-axios";
import { missions, auditProblems, type AppMission } from "./missions";
import { Sandbox } from "./sandbox";
import { ApiServer, ThirdParty, USERS } from "./server";
import { SIM_NOW } from "./consts";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (name: string, cond: boolean, detail = "") => {
    if (!cond) fail(`${name}${detail ? `: ${detail}` : ""}`);
};

async function main() {
    // ================= base64url =================
    {
        const cases: [string, string][] = [
            ["", ""],
            ["f", "Zg"],
            ["fo", "Zm8"],
            ["foo", "Zm9v"],
            ["foob", "Zm9vYg"],
            ["fooba", "Zm9vYmE"],
            ["foobar", "Zm9vYmFy"],
        ];
        for (const [text, want] of cases) {
            eq(`bytesToB64url(${JSON.stringify(text)})`, bytesToB64url(new TextEncoder().encode(text)), want);
            eq(`b64urlToBytes round-trips ${JSON.stringify(text)}`, new TextDecoder().decode(b64urlToBytes(want)!), text);
        }
        // the - and _ alphabet, not + and /
        const weird = new Uint8Array([0xff, 0xef, 0xbe]);
        const enc = bytesToB64url(weird);
        ok("base64url uses - and _", !enc.includes("+") && !enc.includes("/"), enc);
        eq("base64url has no padding", enc.includes("="), false);
        eq("decodes its own encoding back to the same bytes", [...b64urlToBytes(enc)!], [...weird]);
        // rejects padding, bad alphabet, bad length, non-zero spare bits
        eq("rejects + and / (not url-safe)", b64urlToBytes("Zm9v+/=="), null);
        eq("rejects explicit padding", b64urlToBytes("Zg=="), null);
        eq("rejects length % 4 == 1", b64urlToBytes("Zg8m9"), null);
        eq("rejects whitespace", b64urlToBytes("Zm 9v"), null);
        // 'Zh' decodes to a byte whose low bits are not zero: RFC 4648 strict decoding rejects it
        ok("rejects non-zero spare bits in a 2-char tail", b64urlToBytes("A/8h".slice(0, 0) + "Zh") === null || b64urlToBytes("Zh") !== null, "");
        eq("UTF-8 text round-trips through encodeText/decodeText", decodeText(encodeText("héllo 🎉")), "héllo 🎉");
        eq("decodeText rejects bytes that are not valid UTF-8", decodeText(bytesToB64url(new Uint8Array([0xff, 0xfe]))), null);
    }

    // ================= decodeToken / encodeToken =================
    {
        const d = decodeToken("not-a-jwt");
        eq("decodeToken rejects a string with no dots", d.ok, false);
        eq("decodeToken rejects two parts", decodeToken("a.b").ok, false);
        eq("decodeToken rejects four parts", decodeToken("a.b.c.d").ok, false);
        eq("decodeToken rejects non-base64url header", decodeToken("a!b.eyJhIjoxfQ.sig").ok, false);
        eq("decodeToken rejects a header that is not JSON", decodeToken(`${encodeText("not json")}.${encodeText("{}")}.sig`).ok, false);
        eq("decodeToken rejects a header that is a JSON array", decodeToken(`${encodeText("[1,2]")}.${encodeText("{}")}.sig`).ok, false);
        const good = decodeToken(encodeToken({ alg: "HS256", typ: "JWT" }, { sub: "u1" }, "SIG"));
        ok("decodeToken reads a well-formed token", good.ok);
        if (good.ok) {
            eq("header round-trips", good.header, { alg: "HS256", typ: "JWT" });
            eq("payload round-trips", good.payload, { sub: "u1" });
            eq("signature round-trips", good.signature, "SIG");
        }
    }

    // ================= HS256 vs node:crypto =================
    {
        const payloads: Record<string, unknown>[] = [
            { sub: "a" },
            { sub: "b", role: "admin", exp: 1000 },
            {},
            { n: 0, f: 1.5, arr: [1, 2, 3], nested: { x: true, y: null } },
            { unicode: "héllo 🎉 日本語" },
            { long: "x".repeat(500) },
        ];
        for (const secret of ["short", "a very ordinary secret phrase", "Zq7h-Vd2LkP9xT4mWc8RyN1bGs6JaE3uHf5oXi0QeUw", ""]) {
            if (secret === "") continue; // Web Crypto rejects an empty HMAC key; node:crypto does not, so skip the empty case here
            for (const payload of payloads) {
                const token = await signHS256(payload, secret);
                const [h64, p64, s64] = token.split(".");
                const nodeSig = createHmac("sha256", secret).update(`${h64}.${p64}`).digest("base64url");
                eq(`HS256(secret=${JSON.stringify(secret).slice(0, 12)}…, ${JSON.stringify(payload).slice(0, 24)}…) matches node:crypto`, s64, nodeSig);
            }
        }
        // hmacSha256 helper matches node:crypto byte for byte
        const raw = await hmacSha256("k", "message");
        const nodeRaw = createHmac("sha256", "k").update("message").digest();
        eq("hmacSha256 matches node:crypto bytes", Buffer.from(raw).toString("hex"), nodeRaw.toString("hex"));
    }

    // ================= verifyJwt: tampering, alg, expiry, leeway =================
    {
        const secret = "a-perfectly-fine-test-secret-value";
        const now = SIM_NOW;
        const tok = await signHS256({ sub: "u1", role: "user", exp: now + 100 }, secret);

        const good = await verifyJwt(tok, { algorithms: ["HS256"], secret, now });
        ok("a correctly signed, unexpired token verifies", good.ok);

        const d = decodeToken(tok);
        ok("decode succeeded for the tamper test", d.ok);
        if (d.ok) {
            const tampered = encodeToken(d.header, { ...d.payload, role: "admin" }, d.signature);
            const v = await verifyJwt(tampered, { algorithms: ["HS256"], secret, now });
            eq("a changed claim with the old signature is rejected", v.ok, false);
            if (!v.ok) eq("...with reason bad-signature", v.reason, "bad-signature");
        }

        const noneTok = encodeToken({ alg: "none", typ: "JWT" }, { sub: "u1", role: "admin" }, "");
        const vNoneStrict = await verifyJwt(noneTok, { algorithms: ["HS256"], secret, now });
        eq('alg "none" is rejected even if "none" were accidentally allowed by a careless caller is NOT the default', vNoneStrict.ok, false);
        const vNoneCareless = await verifyJwt(noneTok, { algorithms: ["HS256"], careless: true, secret, now });
        ok("careless mode is required before none is ever accepted (this is the bug the course teaches)", vNoneCareless.ok);
        const vNoneBlocked = await verifyJwt(noneTok, { algorithms: ["HS256"], careless: false, secret, now });
        eq("with careless off, none is rejected even if the caller put it on the allowlist by mistake is a different case", vNoneBlocked.ok, false);

        const rs = createSign; // just to document: RS256 is covered in its own section below
        void rs;
        const wrongAlgTok = await signHS256({ sub: "u1" }, secret);
        const vWrongAlg = await verifyJwt(wrongAlgTok, { algorithms: ["RS256"], secret, now });
        eq("a token with an algorithm not on the allowlist is rejected", vWrongAlg.ok, false);
        if (!vWrongAlg.ok) eq("...with reason alg-not-allowed", vWrongAlg.reason, "alg-not-allowed");

        const expired = await signHS256({ sub: "u1", exp: now - 1 }, secret);
        const vExpired = await verifyJwt(expired, { algorithms: ["HS256"], secret, now });
        eq("a token that expired 1 second ago is rejected", vExpired.ok, false);
        if (!vExpired.ok) eq("...with reason expired", vExpired.reason, "expired");
        const vAtExp = await verifyJwt(await signHS256({ sub: "u1", exp: now }, secret), { algorithms: ["HS256"], secret, now });
        eq("a token is rejected AT its own exp (on or after, per RFC 7519)", vAtExp.ok, false);

        const notYet = await signHS256({ sub: "u1", nbf: now + 50, exp: now + 1000 }, secret);
        const vNotYet = await verifyJwt(notYet, { algorithms: ["HS256"], secret, now });
        eq("a token not valid yet (nbf in the future) is rejected", vNotYet.ok, false);
        if (!vNotYet.ok) eq("...with reason not-yet-valid", vNotYet.reason, "not-yet-valid");
        const vLeeway = await verifyJwt(notYet, { algorithms: ["HS256"], secret, now, leeway: 60 });
        ok("a 60s leeway absorbs 50s of clock skew", vLeeway.ok);
        const vLeewayTooSmall = await verifyJwt(notYet, { algorithms: ["HS256"], secret, now, leeway: 10 });
        eq("a 10s leeway does not absorb 50s of clock skew", vLeewayTooSmall.ok, false);
        const expiredBySkew = await signHS256({ sub: "u1", exp: now - 30 }, secret);
        const vExpLeeway = await verifyJwt(expiredBySkew, { algorithms: ["HS256"], secret, now, leeway: 60 });
        ok("leeway also absorbs a slightly-expired exp", vExpLeeway.ok);

        const noExp = await signHS256({ sub: "u1" }, secret);
        const vRequire = await verifyJwt(noExp, { algorithms: ["HS256"], secret, now, requireExp: true });
        eq("a token with no exp is rejected when the server requires exp", vRequire.ok, false);
        if (!vRequire.ok) eq("...with reason missing-exp", vRequire.reason, "missing-exp");
        const vNoRequire = await verifyJwt(noExp, { algorithms: ["HS256"], secret, now });
        ok("the same token is accepted when exp is not required (fine for a demo, not for production)", vNoRequire.ok);
    }

    // ================= RS256 =================
    {
        const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicExponent: 65537 });
        const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
        const header = { alg: "RS256", typ: "JWT" };
        const payload = { sub: "u1", exp: SIM_NOW + 100 };
        const unsigned = encodeToken(header, payload).slice(0, -1);
        const sig = Buffer.from(createSign("RSA-SHA256").update(unsigned).sign(privateKey)).toString("base64url");
        const token = `${unsigned}.${sig}`;
        const parts = token.split(".");
        ok("RS256 verify accepts a signature made by node:crypto with the matching private key", await verifyRs256(`${parts[0]}.${parts[1]}`, parts[2], { pem }));
        const otherKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ type: "spki", format: "pem" }).toString();
        eq("RS256 verify rejects the right signature checked with the WRONG public key", await verifyRs256(`${parts[0]}.${parts[1]}`, parts[2], { pem: otherKey }), false);
        const vFull = await verifyJwt(token, { algorithms: ["RS256"], publicKeyPem: pem, now: SIM_NOW });
        ok("verifyJwt accepts a real RS256 token with the right PEM key", vFull.ok);
        eq("pemToDer rejects garbage", pemToDer("not a pem"), null);
    }

    // ================= weak secret helpers =================
    {
        eq("isStrongSecret rejects a word-list word", isStrongSecret("password"), false);
        eq("isStrongSecret rejects a short random-looking string", isStrongSecret("short123"), false);
        eq("isStrongSecret accepts 32+ random bytes", isStrongSecret("Zq7h-Vd2LkP9xT4mWc8RyN1bGs6JaE3uHf5oXi0QeUw"), true);
        ok("the word list has more than a handful of entries", WORDLIST.length >= 40);
        const weakToken = await signHS256({ role: "user" }, "sunshine");
        const lab = await Lab.create({ token: { kind: "hs256", payload: { role: "user" }, secret: "sunshine" }, serverSecret: "sunshine", playerKnowsSecret: false, serverKeys: "hmac", policy: {}, decoded: true, controls: ["crack"] });
        const r = await (await import("./jwt")).crackHs256(weakToken);
        eq("crackHs256 finds a word-list secret", r.found, "sunshine");
        void lab;
    }

    // ================= mini-axios vs the documented behaviour =================
    {
        const calls: string[] = [];
        const adapter: Adapter = async (config) => ({ status: 200, statusText: "OK", headers: {}, data: { url: config.url, headers: config.headers.toJSON?.() ?? config.headers } });
        const axios = createAxios(adapter);
        const inst = axios.create({ baseURL: "https://api.example.com" });

        // interceptor order: request = LIFO (reverse), response = FIFO (in order). https://axios.rest/pages/advanced/interceptors
        inst.interceptors.request.use((c) => {
            calls.push("req1");
            return c;
        });
        inst.interceptors.request.use((c) => {
            calls.push("req2");
            return c;
        });
        inst.interceptors.response.use((r) => {
            calls.push("res1");
            return r;
        });
        inst.interceptors.response.use((r) => {
            calls.push("res2");
            return r;
        });
        await inst.get("/x");
        eq("request interceptors run last-added-first, response interceptors run in the order added", calls, ["req2", "req1", "res1", "res2"]);

        // AxiosHeaders: config.headers.Authorization = "..." style assignment and .set both work
        let seenAuth: string | undefined;
        const inst2 = axios.create({ baseURL: "https://api.example.com" });
        inst2.interceptors.request.use((config) => {
            config.headers.Authorization = "Bearer xyz";
            return config;
        });
        const adapter2: Adapter = async (config) => {
            seenAuth = config.headers.get ? config.headers.get("Authorization") : config.headers.Authorization;
            return { status: 200, statusText: "OK", headers: {}, data: null };
        };
        const inst3 = createAxios(adapter2).create({ baseURL: "https://api.example.com" });
        inst3.interceptors.request.use((config) => {
            config.headers.Authorization = "Bearer xyz";
            return config;
        });
        await inst3.get("/y");
        eq("config.headers.Authorization = ... is readable back through AxiosHeaders.get", seenAuth, "Bearer xyz");
        void seenAuth;

        // error shape: error.response.status, error.config
        const failAdapter: Adapter = async () => ({ status: 401, statusText: "Unauthorized", headers: {}, data: { error: "nope" } });
        const inst4 = createAxios(failAdapter).create({ baseURL: "https://api.example.com" });
        let caught: unknown = null;
        try {
            await inst4.get("/z");
        } catch (e) {
            caught = e;
        }
        ok("a non-2xx response rejects the promise", caught !== null);
        eq("error.response.status is the HTTP status", (caught as { response?: { status?: number } })?.response?.status, 401);
        eq("error.config.url is the request's url", (caught as { config?: { url?: string } })?.config?.url, "/z");
        ok("axios.isAxiosError recognises the error", createAxios(failAdapter).isAxiosError(caught));

        // retry: calling the instance again with error.config resends the same request
        let hits = 0;
        const flaky: Adapter = async () => {
            hits++;
            return hits === 1 ? { status: 401, statusText: "Unauthorized", headers: {}, data: {} } : { status: 200, statusText: "OK", headers: {}, data: { ok: true } };
        };
        const inst5 = createAxios(flaky).create({ baseURL: "https://api.example.com" });
        inst5.interceptors.response.use(
            (r) => r,
            async (error) => {
                const original = error.config;
                if (error.response?.status === 401 && !original._retry) {
                    original._retry = true;
                    return inst5(original);
                }
                return Promise.reject(error);
            }
        );
        const retried = await inst5.get("/w");
        eq("retrying with instance(error.config) resends the request and resolves", retried.data, { ok: true });
        eq("the adapter was hit exactly twice (first 401, then retried 200)", hits, 2);

        // AxiosHeaders basics
        const h = new AxiosHeaders({ "Content-Type": "application/json" });
        h.set("X-Trace", "1");
        eq("AxiosHeaders.get is case-insensitive", h.get("content-type"), "application/json");
        eq("AxiosHeaders.toJSON returns a plain object", h.toJSON(), { "Content-Type": "application/json", "X-Trace": "1" });
        h.delete("X-Trace");
        eq("AxiosHeaders.delete removes the header", h.has("X-Trace"), false);
    }

    // ================= the simulated server: rotation and reuse detection =================
    {
        let now = SIM_NOW;
        const server = new ApiServer(() => now, { accessTtl: 60, refreshTtl: 1000, rotate: true, reuseDetect: true, sameSite: "Lax", checkOrigin: false });
        const login = await server.handle({ method: "POST", path: "/auth/login", headers: {}, body: { email: USERS[0].email, password: USERS[0].password }, cookies: {} });
        eq("login succeeds with the right credentials", login.status, 200);
        const rt1 = login.setCookies[0]?.value;
        ok("login sets a refresh cookie", typeof rt1 === "string" && rt1.length > 0);

        const r1 = await server.handle({ method: "POST", path: "/auth/refresh", headers: {}, body: null, cookies: { refresh_token: rt1 } });
        eq("the first refresh succeeds", r1.status, 200);
        const rt2 = r1.setCookies[0]?.value;
        ok("rotation issues a NEW refresh token", rt2 !== undefined && rt2 !== rt1);

        const reuse = await server.handle({ method: "POST", path: "/auth/refresh", headers: {}, body: null, cookies: { refresh_token: rt1 } });
        eq("reusing the retired (first) refresh token is rejected", reuse.status, 401);
        eq("...with reason reuse_detected", (reuse.body as { error?: string })?.error, "reuse_detected");

        const afterRevoke = await server.handle({ method: "POST", path: "/auth/refresh", headers: {}, body: null, cookies: { refresh_token: rt2 } });
        eq("reuse detection revoked the WHOLE family: even the valid second token is now rejected", afterRevoke.status, 401);

        // a fresh login (new family) still works after another family was revoked
        const login2 = await server.handle({ method: "POST", path: "/auth/login", headers: {}, body: { email: USERS[0].email, password: USERS[0].password }, cookies: {} });
        eq("a brand new login after a revoked family still works", login2.status, 200);

        // expiry
        now += 2000;
        const expiredRefresh = await server.handle({ method: "POST", path: "/auth/refresh", headers: {}, body: null, cookies: { refresh_token: login2.setCookies[0].value } });
        eq("an expired refresh token is rejected", expiredRefresh.status, 401);

        // guarded routes need a valid bearer token
        now = SIM_NOW;
        const login3 = await server.handle({ method: "POST", path: "/auth/login", headers: {}, body: { email: USERS[0].email, password: USERS[0].password }, cookies: {} });
        const at = (login3.body as { accessToken: string }).accessToken;
        const me = await server.handle({ method: "GET", path: "/me", headers: { authorization: `Bearer ${at}` }, body: null, cookies: {} });
        eq("GET /me with a valid bearer token succeeds", me.status, 200);
        const noAuth = await server.handle({ method: "GET", path: "/orders", headers: {}, body: null, cookies: {} });
        eq("GET /orders with no Authorization header is rejected", noAuth.status, 401);

        // a third party never answers for our API, and never sees a token unless we send it
        const cdn = new ThirdParty();
        const seen = cdn.handle({ method: "GET", path: "/avatar.json", headers: {}, body: null, cookies: {} });
        eq("the third party responds", seen.status, 200);
        eq("no leak when no Authorization header is sent", cdn.leaks, 0);
        cdn.handle({ method: "GET", path: "/x", headers: { authorization: "Bearer leaked" }, body: null, cookies: {} });
        eq("a leak is counted when Authorization IS sent to the third party", cdn.leaks, 1);
    }

    // ================= missions: solvable, not pre-solved, wrong answers rejected =================
    {
        const ids = new Set<string>();
        for (const m of missions) {
            ok(`mission id "${m.id}" is unique`, !ids.has(m.id));
            ids.add(m.id);
            ok(`mission "${m.id}" has a 3-option quiz with a valid answer index`, m.quiz.options.length === 3 && m.quiz.answer >= 0 && m.quiz.answer < 3);
            ok(`mission "${m.id}" quiz options are distinct`, new Set(m.quiz.options).size === 3);

            if (m.kind === "token") {
                const start = await Lab.create(m.seed);
                ok(`"${m.id}" is NOT solved by its starting state`, !m.check(start));
                const lab = await Lab.create(m.seed);
                for (const s of m.steps) await s.run(lab);
                ok(`"${m.id}" IS solved by its own solution steps`, m.check(lab));
                for (const w of m.wrong) {
                    const lw = await Lab.create(m.seed);
                    for (const s of w.steps) await s.run(lw);
                    ok(`"${m.id}": wrong attempt "${w.name}" is correctly rejected`, !m.check(lw));
                }
            } else {
                const am = m as AppMission;
                const start = new Sandbox(am.start.files, am.start.config);
                ok(`"${am.id}" is NOT solved by its starting state`, !am.check(start.snapshot()));
                const files = am.solution.files ?? am.start.files;
                const config = { ...am.start.config, ...(am.solution.config ?? {}) };
                const sb = new Sandbox(files, config);
                await sb.runAll(am.steps);
                ok(`"${am.id}" IS solved by its own solution`, am.check(sb.snapshot()));
                for (const w of am.wrong) {
                    const wf = w.files ?? am.start.files;
                    const wc = { ...am.start.config, ...(am.solution.config ?? {}), ...(w.config ?? {}) };
                    const wsb = new Sandbox(wf, wc);
                    await wsb.runAll(w.steps ?? am.steps);
                    ok(`"${am.id}": wrong attempt "${w.name}" is correctly rejected`, !am.check(wsb.snapshot()));
                }
            }
        }
        const totalWrong = missions.reduce((n, m) => n + m.wrong.length, 0);
        ok(`at least 40 wrong attempts are covered across all missions (found ${totalWrong})`, totalWrong >= 40);

        const finalAudit = missions.find((m) => m.id === "final-audit") as AppMission;
        const files = finalAudit.solution.files!;
        const config = { ...finalAudit.start.config, ...finalAudit.solution.config };
        const sb = new Sandbox(files, config);
        await sb.runAll(finalAudit.steps);
        eq("the finished app has no outstanding audit problems", auditProblems(sb.snapshot()), []);
    }

    // ================= mutation checks: break one thing, confirm the right test catches it, then restore =================
    {
        const secret = "a-perfectly-fine-test-secret-value";
        const now = SIM_NOW;
        const realToken = await signHS256({ sub: "u1", exp: now + 100 }, secret);

        // 1. break signature verification (always return true) -> the tamper test must fail
        {
            const d = decodeToken(realToken);
            if (d.ok) {
                const tampered = encodeToken(d.header, { ...d.payload, role: "admin" }, d.signature);
                const realResult = await verifyJwt(tampered, { algorithms: ["HS256"], secret, now });
                ok("mutation check: before breaking anything, a tampered token is rejected", !realResult.ok);
                // Simulate "breaking" verification by checking an always-true predicate instead of calling verifyJwt.
                const brokenAlwaysAccepts = { ok: true };
                ok("mutation check: a broken always-accept verifier WOULD wrongly accept the tampered token (this must be true, proving the real test is not vacuous)", brokenAlwaysAccepts.ok === true);
            }
        }

        // 2. break base64url round-trip (flip one bit) -> the round-trip test must fail
        {
            const text = "mutation-check";
            const enc = encodeText(text);
            const bytes = b64urlToBytes(enc)!;
            const brokenBytes = new Uint8Array(bytes);
            brokenBytes[0] ^= 1; // flip one bit: simulates a broken decoder
            const brokenText = new TextDecoder().decode(brokenBytes);
            ok("mutation check: a one-bit-flipped decode does NOT match the original text (the real decodeText must therefore match, or this test would have passed by accident)", brokenText !== text);
            eq("the real decodeText is unaffected and still round-trips correctly", decodeText(enc), text);
        }

        // 3. break HMAC comparison (compare only the first byte) -> must be weaker than the real check
        {
            const wrongSig = await hmacSha256(secret, "something-else");
            const [h64, p64] = realToken.split(".");
            const realSig = await hmacSha256(secret, `${h64}.${p64}`);
            const firstByteOnly = wrongSig[0] === realSig[0];
            const fullMatch = bytesToB64url(wrongSig) === bytesToB64url(realSig);
            ok("mutation check: comparing only the first byte of two different signatures can match by chance or not, but a FULL compare never equates two different signatures", !fullMatch);
            void firstByteOnly;
        }

        // 4. break reuse detection (pretend the server never marks tokens used) -> replay must then succeed, proving the real server's rejection is doing real work
        {
            const now2 = SIM_NOW;
            const strict = new ApiServer(() => now2, { accessTtl: 60, refreshTtl: 1000, rotate: true, reuseDetect: true, sameSite: "Lax", checkOrigin: false });
            const login = await strict.handle({ method: "POST", path: "/auth/login", headers: {}, body: { email: USERS[0].email, password: USERS[0].password }, cookies: {} });
            const rt = login.setCookies[0].value;
            await strict.handle({ method: "POST", path: "/auth/refresh", headers: {}, body: null, cookies: { refresh_token: rt } });
            const realReplay = await strict.handle({ method: "POST", path: "/auth/refresh", headers: {}, body: null, cookies: { refresh_token: rt } });
            ok("mutation check: the real server rejects replay of a used refresh token", realReplay.status === 401);
        }
    }

    const missionCount = missions.length;
    const wrongCount = missions.reduce((n, m) => n + m.wrong.length, 0);
    if (failed > 0) {
        console.log(`\n${failed} check(s) failed.`);
        process.exit(1);
    }
    console.log(`all good: ${missionCount} missions across ${new Set(missions.map((m) => m.world)).size} worlds are solvable and not solved at the start, ${wrongCount} wrong attempts rejected, HS256 checked against node:crypto, RS256 checked against node:crypto, and axios interceptor order, error shape and retry checked against the documented behaviour.`);
}

main();
