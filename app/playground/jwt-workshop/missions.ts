// Missions for JWT Workshop: read, break and fix JSON Web Tokens, then build a React + axios login that refreshes safely.
//
// Checked against (fetched while writing this course):
//   axios (the old axios-http.com/docs pages now redirect to axios.rest)
//     https://axios.rest/pages/advanced/interceptors      (request interceptors run in REVERSE order, response interceptors in the order added, runWhen, eject, clear)
//     https://axios.rest/pages/advanced/error-handling    (error.response.status, error.config, error.code ERR_BAD_REQUEST / ERR_BAD_RESPONSE / ERR_NETWORK, validateStatus, axios.isAxiosError)
//     https://axios.rest/pages/advanced/request-config    (baseURL, headers, withCredentials, validateStatus, data is request-specific)
//     https://raw.githubusercontent.com/axios/axios/v1.x/lib/core/Axios.js      (the interceptor chain: unshift for requests while transitional.legacyInterceptorReqResOrdering is true, which is the default)
//     https://raw.githubusercontent.com/axios/axios/v1.x/lib/defaults/transitional.js   (legacyInterceptorReqResOrdering: true)
//   JWT and JOSE
//     https://www.rfc-editor.org/rfc/rfc7519.html         (claims 4.1.1 to 4.1.7: iss sub aud exp nbf iat jti; exp "on or after" must be rejected; "small leeway, usually no more than a few minutes")
//     https://www.rfc-editor.org/rfc/rfc7515.html         (JWS: base64url without padding, the signing input is BASE64URL(header) "." BASE64URL(payload))
//     https://www.rfc-editor.org/rfc/rfc8725.html         (JWT best current practices: 3.1 algorithm verification, 3.2 appropriate algorithms and "none", 3.5 key entropy, 3.8 iss and sub, 3.9 aud, 3.10 do not trust received claims)
//     https://github.com/panva/jose  (docs/jwt/verify/interfaces/JWTVerifyOptions.md: algorithms, issuer, audience, clockTolerance, requiredClaims; "none" is never accepted)
//   Storage, cookies, CSRF
//     https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html   (do not store session identifiers in local storage; cookies can use httpOnly; one XSS can read all of it)
//     https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html   (SameSite, verifying the Origin header, defence in depth)
//
// Not checked word for word (written from memory, so the lab may differ in small ways): the exact wording of OWASP's JWT cheat sheet
// (its page redirected and could not be read), the browser rules for SameSite on cross-site requests (Lax: not sent on cross-site POST and
// sub-requests) and the numbers in the quizzes. Token lifetimes in the missions (5 to 15 minutes) are common practice, not a rule from an RFC.

import { Lab, baseClaims, hmacSeed, type LabSeed } from "./lab";
import { AUDIENCE, ISSUER, SIM_NOW } from "./consts";
import { KID_CURRENT, KID_OLD, PUBLIC_PEM_CURRENT } from "./keys";
import type { Action, Snapshot } from "./sandbox";
import { DEFAULT_CONFIG, type ServerConfig } from "./server";
import { API_FINAL, AUTH_FINAL, projectFiles, type ApiOpts, type AuthOpts, type Files } from "./templates";
import type { SimMission, SimWorld } from "../components/sim/types";

export const WORLDS: readonly SimWorld[] = [
    { icon: "🔍", title: "Inside a token", summary: "Split a JWT, read it, change it, sign it, and watch exp, nbf and clock skew work with a fake clock." },
    { icon: "🕵", title: "Attacks and mistakes", summary: "No exp, alg none, a weak secret, RS256 with a kid, and the RS256 to HS256 trick. Then block each one." },
    { icon: "🧩", title: "axios and the Bearer header", summary: "A React + axios app that really runs: login, a request interceptor, interceptor order, and not leaking the token to other sites." },
    { icon: "🔄", title: "Refresh without pain", summary: "Refresh once on a 401, retry the request, stop when the refresh fails, and share one refresh between parallel requests." },
    { icon: "🛡", title: "Where tokens live", summary: "Memory or localStorage, the httpOnly refresh cookie, CSRF on the refresh endpoint, and why the server decides, not the client." },
    { icon: "🔁", title: "Sessions and logout", summary: "Short access tokens, rotating refresh tokens, reuse detection, logout on the server and in every tab, and a final audit." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Token Rookie" },
    { from: 7, icon: "🔍", title: "Token Reader" },
    { from: 15, icon: "🕵", title: "Attack Spotter" },
    { from: 19, icon: "🧩", title: "Interceptor Builder" },
    { from: 23, icon: "🔄", title: "Refresh Pro" },
    { from: 28, icon: "🛡", title: "Session Guard" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "JWT Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

/** A step in the token lab. The label is what "do it for me" tells you it did. */
export type LabStep = { label: string; run: (lab: Lab) => Promise<void> };
const st = (label: string, run: (lab: Lab) => Promise<void> | void): LabStep => ({
    label,
    run: async (lab) => {
        await run(lab);
    },
});

type Base = SimMission & { hint: string; fixLabel: string };

export type TokenMission = Base & {
    kind: "token";
    seed: LabSeed;
    check: (lab: Lab) => boolean;
    steps: LabStep[];
    /** Plausible wrong attempts. None of them may solve the mission. */
    wrong: { name: string; steps: LabStep[] }[];
};

export type ConfigKey = keyof ServerConfig;

export type AppMission = Base & {
    kind: "app";
    start: { files: Files; config: Partial<ServerConfig> };
    /** Server settings the player may change in this mission */
    editable: ConfigKey[];
    /** Buttons shown in the preview */
    actions: Action["name"][];
    /** What the "check" scenario clicks, in order */
    steps: Action[];
    solution: { files?: Files; config?: Partial<ServerConfig> };
    check: (s: Snapshot) => boolean;
    wrong: { name: string; files?: Files; config?: Partial<ServerConfig>; steps?: Action[] }[];
    open: "files" | "settings";
};

export type Mission = TokenMission | AppMission;

/** Answers are spread over the three slots so "always pick the first one" does not work. */
const quiz = (question: string, right: string, wrong1: string, wrong2: string, at: 0 | 1 | 2) => {
    const options = [wrong1, wrong2];
    options.splice(at, 0, right);
    return { question, options, answer: at };
};

// ---------- helpers for the token lab ----------
const lastOf = <T>(a: T[]): T | undefined => a[a.length - 1];
const claimNum = (p: Record<string, unknown> | null | undefined, k: string) => (p && typeof p[k] === "number" ? (p[k] as number) : undefined);
const STRONG_SECRET = "Zq7h-Vd2LkP9xT4mWc8RyN1bGs6JaE3uHf5oXi0QeUw";
const NOW = SIM_NOW;

const decodedSeed = (over: Partial<LabSeed> & Pick<LabSeed, "token" | "controls">) => hmacSeed(over);
const verify = (key: string | null = null) => st(key ? `Verify with key ${key}` : "Press Verify", (l) => l.verify(key).then(() => undefined));
const sign = st("Sign the token", async (l) => {
    await l.sign();
});
const claim = (name: string, value: unknown) => st(value === undefined ? `Remove the ${name} claim` : `Set ${name} to ${JSON.stringify(value)}`, (l) => l.setClaim(name, value));
const claimNow = (name: string, plus: number) => st(`Set ${name} to now ${plus >= 0 ? "+" : "-"} ${Math.abs(plus)} s`, (l) => l.setClaim(name, l.now + plus));

// ---------- helpers for the app missions ----------
const BASE_NONE_API: ApiOpts = { bearer: "none", trace: false, refresh: "none", logoutOnFail: false, guard: false };
const EARLY_AUTH: AuthOpts = { store: "memory", credentials: true, login: "ok", refresh: "stub", restore: "none", logout: "clear-only", tabs: "none" };
const LATE_AUTH: AuthOpts = { ...AUTH_FINAL, logout: "clear-only", tabs: "none" };
const au = (over: Partial<AuthOpts>, base: AuthOpts = LATE_AUTH): AuthOpts => ({ ...base, ...over });
const ap = (over: Partial<ApiOpts>, base: ApiOpts = API_FINAL): ApiOpts => ({ ...base, ...over });
const files = (a: AuthOpts, p: ApiOpts): Files => projectFiles(a, p);

const A = (name: Action["name"], extra: Partial<Action> = {}): Action => ({ name, ...extra });
const wait = (sec: number) => A("wait", { arg: sec });

const hdr = (e: { reqHeaders: Record<string, string> }, name: string) => Object.entries(e.reqHeaders).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
const appNet = (s: Snapshot) => s.net.filter((e) => e.actor === "app");
const isJwt = (t: unknown) => typeof t === "string" && /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(t);
const refreshes = (s: Snapshot) => appNet(s).filter((e) => e.method === "POST" && e.path === "/auth/refresh");
const lastEvent = (s: Snapshot, prefix: string) => lastOf(s.events.filter((e) => e.startsWith(prefix)));

/** Everything the final audit looks for. An empty list means all good. */
export function auditProblems(s: Snapshot): string[] {
    const bad: string[] = [];
    if (s.cdnLeaks > 0) bad.push("The token was sent to a third-party site.");
    if (!s.events.includes("orders5:5")) bad.push("Five parallel requests did not all succeed after the token expired.");
    if (!s.events.includes("xss:stolen:0") || s.events.some((e) => /^xss:stolen:[1-9]/.test(e))) bad.push("An injected script found a token.");
    if (Object.keys(s.localStorage).length > 0) bad.push("Something is stored in localStorage.");
    if (!s.events.includes("restored:B")) bad.push("A reload did not restore the session from the cookie.");
    if (s.events.includes("evil:accepted") || !s.events.some((e) => e.startsWith("evil:blocked"))) bad.push("The evil page could call the refresh endpoint.");
    if (lastEvent(s, "thief-access:") !== "thief-access:rejected") bad.push("A stolen access token still worked after an hour.");
    if (!lastEvent(s, "thief-replay:")?.startsWith("thief-replay:") || lastEvent(s, "thief-replay:") === "thief-replay:ok") bad.push("A copied refresh cookie kept working after the session ended.");
    if (s.tabs[0].memToken !== null || s.tabs[1].memToken !== null) bad.push("A tab still has a token after logout.");
    const c = s.server.cfg;
    if (c.accessTtl > 900 || c.accessTtl < 60) bad.push("The access token lifetime is not between 1 and 15 minutes.");
    if (!c.rotate) bad.push("Refresh tokens do not rotate.");
    if (!c.reuseDetect) bad.push("Reuse of an old refresh token is not detected.");
    return bad;
}

const FINAL_FILES = files(AUTH_FINAL, API_FINAL);
const INSECURE: Partial<ServerConfig> = { accessTtl: 2592000, rotate: false, reuseDetect: false, sameSite: "None", checkOrigin: false };
const SECURE: Partial<ServerConfig> = { accessTtl: 300, rotate: true, reuseDetect: true, sameSite: "Lax", checkOrigin: true };

// ---------- the missions ----------

const tokenMissions: TokenMission[] = [
    // ===== World 1: Inside a token =====
    {
        kind: "token", id: "split", world: 0, icon: "✂",
        title: "Three parts",
        story: "A login gave you this string. It looks like noise, but a JWT is just three pieces joined by dots.",
        goal: "Press 🔍 Decode to cut the token at the dots and read the header and payload.",
        hint: "Press the Decode button in the Token tab. Then find the alg in the header and the role in the payload.",
        fixLabel: "Press Decode for me",
        learned: "A JWT is header.payload.signature, each part base64url text. Anyone can decode the first two without a key.",
        quiz: quiz("Which part tells the server which algorithm signed the token?", "The header (the alg field)", "The payload", "The signature", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims() }, controls: ["decode"], decoded: false }),
        check: (l) => l.decoded && l.flags.decoded === true,
        steps: [st("Press Decode", (l) => l.markDecoded())],
        wrong: [],
    },
    {
        kind: "token", id: "not-secret", world: 0, icon: "👀",
        title: "Encoded, not encrypted",
        story: "A teammate put the customer's card number into the token \"so we don't have to look it up\". Remember: you just read a payload without any key.",
        goal: "Remove the cardNumber claim, sign the token again with the secret, and press Verify until the server accepts it.",
        hint: "Edit the payload JSON and delete the cardNumber line. Then press Sign (HS256) and Verify.",
        fixLabel: "Fix the token for me",
        learned: "Base64url is an encoding, not encryption. Never put passwords, card numbers or other secrets in a JWT payload.",
        quiz: quiz("A JWT is signed but not encrypted. Who can read its payload?", "Anyone who has the token", "Only the server that signed it", "Only someone who knows the secret", 1),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims({ cardNumber: "4242 4242 4242 4242" }) }, controls: ["claims", "sign"] }),
        check: (l) => !!l.last && l.last.ok && !!l.last.payload && !("cardNumber" in l.last.payload),
        steps: [claim("cardNumber", undefined), sign, verify()],
        wrong: [
            { name: "removed the claim but forgot to sign again", steps: [claim("cardNumber", undefined), verify()] },
            { name: "signed again but left the card number in", steps: [sign, verify()] },
            { name: "hid the number with stars but kept the claim", steps: [claim("cardNumber", "************"), sign, verify()] },
        ],
    },
    {
        kind: "token", id: "tamper", world: 0, icon: "✏",
        title: "Change a claim",
        story: "You are a curious user. You edit your payload by hand and make yourself an admin. You keep the old signature, because you cannot make a new one.",
        goal: "Change role to \"admin\" in the payload. Do NOT sign. Press Verify and read the answer.",
        hint: "Edit role in the payload box, then press Verify. The signature part stays the same.",
        fixLabel: "Do it for me",
        learned: "The signature covers the exact header and payload text. Change one character and the old signature no longer matches.",
        quiz: quiz("You change one letter in the payload and keep the old signature. What does the server do?", "Rejects it: the signature does not match", "Accepts it: the claims look fine", "Accepts it if the token has not expired", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims() }, controls: ["claims"] }),
        check: (l) => !!l.last && l.last.reason === "bad-signature" && l.last.role === "admin",
        steps: [claim("role", "admin"), verify()],
        wrong: [
            { name: "pressed Verify without changing anything", steps: [verify()] },
            { name: "changed the role to editor, not admin", steps: [claim("role", "editor"), verify()] },
            { name: "changed the role and signed with the secret", steps: [claim("role", "admin"), sign, verify()] },
        ],
    },
    {
        kind: "token", id: "resign", world: 0, icon: "🔏",
        title: "Only the secret signs",
        story: "Now try to sign the admin token yourself. First guess a secret. Then use the real one, the way the real issuer does.",
        goal: "Make an admin token. Sign it with the guess \"letmein\" and Verify (rejected). Then sign with the server's real secret and Verify (accepted).",
        hint: "Set role to admin, press Sign with the guess, Verify. Then replace the box with the server secret (shown in the Server panel), Sign, Verify.",
        fixLabel: "Do it for me",
        learned: "A signature proves the sender knows the secret (HS256) or has the private key (RS256). A guess does not verify.",
        quiz: quiz("Why can an attacker not sign a token with a secret of their own choice?", "The server checks with ITS secret, so the signature will not match", "Because the payload is encrypted", "Because exp stops it", 2),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims() }, controls: ["claims", "sign", "secret"], playerKnowsSecret: false }),
        check: (l) => l.verdicts.some((v) => v.reason === "bad-signature" && v.role === "admin") && !!l.last && l.last.ok && l.last.role === "admin",
        steps: [claim("role", "admin"), st("Type the guess letmein", (l) => l.setSignWith("letmein")), sign, verify(), st("Use the server secret", (l) => l.setSignWith(l.serverSecret)), sign, verify()],
        wrong: [
            { name: "only tried the wrong secret", steps: [claim("role", "admin"), st("Type the guess letmein", (l) => l.setSignWith("letmein")), sign, verify()] },
            { name: "used the right secret first and never saw a rejection", steps: [claim("role", "admin"), st("Use the server secret", (l) => l.setSignWith(l.serverSecret)), sign, verify()] },
            { name: "signed with the right secret but kept role user", steps: [st("Type the guess letmein", (l) => l.setSignWith("letmein")), sign, verify(), st("Use the server secret", (l) => l.setSignWith(l.serverSecret)), sign, verify()] },
        ],
    },
    {
        kind: "token", id: "claims", world: 0, icon: "🏷",
        title: "The standard claims",
        story: "The orders API now checks who made the token (iss), who it is for (aud) and when it ends (exp). Your token only has sub and role.",
        goal: `Add iss "${ISSUER}", aud "${AUDIENCE}", exp (15 minutes from now), iat (now) and a jti. Sign and Verify.`,
        hint: "Use the claim form or edit the JSON. exp and iat are seconds. The clock in the lab says what \"now\" is. Do not forget to sign.",
        fixLabel: "Add the claims for me",
        learned: "iss = who issued it, sub = who it is about, aud = who it is for, exp = when it ends, nbf = not before, iat = issued at, jti = unique id. The server checks iss, aud and exp.",
        quiz: quiz("Which claim stops a token made for the billing API from working on the orders API?", "aud (audience)", "sub (subject)", "jti (token id)", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: { sub: "user-42", role: "user" } }, controls: ["claims", "sign", "policy", "clock"], policy: { issuer: ISSUER, audience: AUDIENCE, requireExp: true } }),
        check: (l) => {
            const p = l.last?.payload;
            const exp = claimNum(p, "exp");
            const iat = claimNum(p, "iat");
            return !!l.last && l.last.ok && p?.iss === ISSUER && p?.aud === AUDIENCE && exp !== undefined && exp > l.now && exp - l.now <= 900 && iat !== undefined && iat <= l.now && typeof p?.jti === "string" && p.jti.length > 0;
        },
        steps: [claim("iss", ISSUER), claim("aud", AUDIENCE), claimNow("exp", 900), claimNow("iat", 0), claim("jti", "tok-2026-0001"), sign, verify()],
        wrong: [
            { name: "forgot the jti", steps: [claim("iss", ISSUER), claim("aud", AUDIENCE), claimNow("exp", 900), claimNow("iat", 0), sign, verify()] },
            { name: "exp is a whole day away", steps: [claim("iss", ISSUER), claim("aud", AUDIENCE), claimNow("exp", 86400), claimNow("iat", 0), claim("jti", "x1"), sign, verify()] },
            { name: "wrong audience", steps: [claim("iss", ISSUER), claim("aud", "billing-api"), claimNow("exp", 900), claimNow("iat", 0), claim("jti", "x1"), sign, verify()] },
            { name: "did not sign after editing", steps: [claim("iss", ISSUER), claim("aud", AUDIENCE), claimNow("exp", 900), claimNow("iat", 0), claim("jti", "x1"), verify()] },
        ],
    },
    {
        kind: "token", id: "expiry", world: 0, icon: "⏰",
        title: "Time moves on",
        story: "This token ends in 60 seconds. The lab has a fake clock, so you do not have to wait.",
        goal: "Verify now (accepted). Then move the clock forward until the server says the token expired.",
        hint: "Press Verify. Then press +1 min in the clock box and Verify again. exp is a time in seconds.",
        fixLabel: "Do it for me",
        learned: "At or after exp the token must be rejected (RFC 7519). Short lifetimes limit the damage of a stolen token.",
        quiz: quiz("The token has exp = 1000 and the server's clock says 1000. Is it valid?", "No: on or after exp it is expired", "Yes, for one more second", "Yes, until the signature changes", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims({ exp: NOW + 60 }) }, controls: ["clock"] }),
        check: (l) => l.verdicts.some((v) => v.ok) && lastOf(l.verdicts)?.reason === "expired",
        steps: [verify(), st("Move the clock +60 s", (l) => l.moveClock(60)), verify()],
        wrong: [
            { name: "moved the clock but never verified", steps: [st("Move the clock +60 s", (l) => l.moveClock(60))] },
            { name: "moved only 59 seconds", steps: [verify(), st("Move the clock +59 s", (l) => l.moveClock(59)), verify()] },
            { name: "went straight to expired and skipped the first check", steps: [st("Move the clock +60 s", (l) => l.moveClock(60)), verify()] },
        ],
    },
    {
        kind: "token", id: "skew", world: 0, icon: "🕐",
        title: "Clock skew and leeway",
        story: "The auth server's clock is 30 seconds ahead of the API server, so fresh tokens say \"not before\" a moment in the future.",
        goal: "Verify (not yet valid). Then set a leeway that accepts the token but is at most 60 seconds, and Verify again.",
        hint: "Set leeway in the server box to 30 or 60 seconds. A leeway is for clock skew, not for keeping old tokens alive.",
        fixLabel: "Do it for me",
        learned: "Clocks differ a little. A small leeway (seconds) avoids false rejections. A big leeway keeps expired tokens alive.",
        quiz: quiz("Which leeway is reasonable for clock skew?", "30 to 60 seconds", "1 hour", "None, ever, even with several servers", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims({ nbf: NOW + 30 }) }, controls: ["clock", "leeway"] }),
        check: (l) => l.verdicts.some((v) => v.reason === "not-yet-valid") && !!l.last && l.last.ok && l.policy.leeway > 0 && l.policy.leeway <= 60,
        steps: [verify(), st("Set leeway to 60 s", (l) => l.setPolicy({ leeway: 60 })), verify()],
        wrong: [
            { name: "only pressed Verify", steps: [verify()] },
            { name: "leeway of one hour", steps: [verify(), st("Set leeway to 3600 s", (l) => l.setPolicy({ leeway: 3600 })), verify()] },
            { name: "leeway of 10 s is too small", steps: [verify(), st("Set leeway to 10 s", (l) => l.setPolicy({ leeway: 10 })), verify()] },
        ],
    },

    // ===== World 2: Attacks and mistakes =====
    {
        kind: "token", id: "missing-exp", world: 1, icon: "♾",
        title: "A token that never ends",
        story: "A developer forgot exp. The token works forever, even after the user leaves the company. The server now requires exp.",
        goal: "Verify (rejected: missing exp). Then add an exp within the next hour, sign, and Verify (accepted).",
        hint: "Add exp = now + 900 (seconds). Sign again, because you changed the payload.",
        fixLabel: "Do it for me",
        learned: "A token with no exp is valid forever. Always set exp, keep it short, and make the server require it.",
        quiz: quiz("What can someone do with a stolen token that has no exp?", "Use it forever, until the secret changes", "Nothing: tokens end after one use", "Use it until the next midnight", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: { sub: "user-42", role: "user", iat: NOW - 60 } }, controls: ["claims", "sign", "clock", "policy"], policy: { requireExp: true } }),
        check: (l) => l.verdicts.some((v) => v.reason === "missing-exp") && !!l.last && l.last.ok && claimNum(l.last.payload, "exp") !== undefined && claimNum(l.last.payload, "exp")! - l.now <= 3600,
        steps: [verify(), claimNow("exp", 900), sign, verify()],
        wrong: [
            { name: "added exp but did not sign", steps: [verify(), claimNow("exp", 900), verify()] },
            { name: "exp ten years away", steps: [verify(), claimNow("exp", 315360000), sign, verify()] },
            { name: "never saw the rejection", steps: [claimNow("exp", 900), sign, verify()] },
        ],
    },
    {
        kind: "token", id: "alg-none", world: 1, icon: "🚫",
        title: "alg: none",
        story: "A careless server reads the alg field from the token and trusts it. The spec has an \"unsecured\" algorithm called none. You do not know the secret.",
        goal: "Forge a token with role admin, alg none and no secret, and get the server to accept it.",
        hint: "Set role to admin, set alg to none in the header, press Sign (this makes the signature empty), then Verify.",
        fixLabel: "Do the attack for me",
        learned: "alg none means no signature. A server that believes the token's alg field accepts anyone's forged token. Never accept none.",
        quiz: quiz("Why did the careless server accept a token with no signature?", "It let the token choose the algorithm, and the token chose none", "The payload was encrypted", "The secret was too short", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims() }, controls: ["claims", "algEdit", "sign"], playerKnowsSecret: false, policy: { careless: true } }),
        check: (l) => !!l.last && l.last.ok && l.last.alg === "none" && l.last.role === "admin",
        steps: [claim("role", "admin"), st("Set alg to none", (l) => l.setAlg("none")), sign, verify()],
        wrong: [
            { name: "edited the role and kept the old signature", steps: [claim("role", "admin"), verify()] },
            { name: "switched to none but stayed a plain user", steps: [st("Set alg to none", (l) => l.setAlg("none")), sign, verify()] },
            { name: "only pressed Verify", steps: [verify()] },
        ],
    },
    {
        kind: "token", id: "block-none", world: 1, icon: "🧱",
        title: "Close the none door",
        story: "You are the server developer now. The forged admin token below is still accepted.",
        goal: "Turn careless mode off, allow only HS256, and Verify the forged token again. It must be rejected.",
        hint: "In the Server box: switch off \"trust the alg in the token\" and keep only HS256 ticked. Then Verify.",
        fixLabel: "Fix the server for me",
        learned: "The server keeps a short allowlist of algorithms and never lets the token choose (RFC 8725 section 3.1). none is never on the list.",
        quiz: quiz("Where should the list of allowed algorithms live?", "In the server's code or config", "In the token header", "In the payload", 0),
        seed: decodedSeed({ token: { kind: "none", payload: baseClaims({ role: "admin" }) }, controls: ["policy"], playerKnowsSecret: false, policy: { careless: true } }),
        check: (l) => !!l.last && l.last.reason === "alg-not-allowed" && l.last.alg === "none" && !l.policy.careless && l.policy.algorithms.includes("HS256") && !l.policy.algorithms.includes("none"),
        steps: [st("Switch careless mode off", (l) => l.setPolicy({ careless: false })), verify()],
        wrong: [
            { name: "did not change the server", steps: [verify()] },
            { name: "careless is off but none is on the allowlist", steps: [st("Allow HS256 and none", (l) => l.setPolicy({ careless: false, algorithms: ["HS256", "none"] })), verify()] },
            { name: "allowed no algorithm at all", steps: [st("Allow nothing", (l) => l.setPolicy({ careless: false, algorithms: [] })), verify()] },
        ],
    },
    {
        kind: "token", id: "weak-secret", world: 1, icon: "🔨",
        title: "A weak secret",
        story: "The API signs with HS256 and a secret that someone typed in a hurry. An attacker with one token can guess it offline, with no access to the server.",
        goal: "Crack the secret with the word list, then forge a token with role admin signed with it and Verify.",
        hint: "Press the crack button. Copy the secret it finds into the Sign box, set role to admin, Sign, Verify.",
        fixLabel: "Do the attack for me",
        learned: "A short or common HS256 secret can be guessed offline from any token. Use at least 32 random bytes (RFC 8725 section 3.5).",
        quiz: quiz("The attacker never touched your server. How did they find the secret?", "They tried words as the HMAC key until a signature matched", "They read it from the payload", "They asked the browser", 2),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims() }, controls: ["crack", "claims", "sign"], serverSecret: "sunshine", playerKnowsSecret: false }),
        check: (l) => l.crack?.found === l.serverSecret && !!l.last && l.last.ok && l.last.role === "admin",
        steps: [st("Crack with the word list", (l) => l.crackNow()), st("Sign with the cracked secret", (l) => l.setSignWith(l.crack?.found ?? "")), claim("role", "admin"), sign, verify()],
        wrong: [
            { name: "signed without a secret", steps: [claim("role", "admin"), sign, verify()] },
            { name: "guessed password, which is not it", steps: [claim("role", "admin"), st("Type password", (l) => l.setSignWith("password")), sign, verify()] },
            { name: "cracked it but never forged anything", steps: [st("Crack with the word list", (l) => l.crackNow())] },
        ],
    },
    {
        kind: "token", id: "strong-secret", world: 1, icon: "🎲",
        title: "A strong secret",
        story: "Fix it. The secret must be random and long. After you change it, the old tokens are useless and the attacker starts again from nothing.",
        goal: "Set a strong server secret (use 🎲), issue a new token with it, then run the crack again. It must fail.",
        hint: "Press 🎲 Generate in the secret box, then \"Issue a new token\", then Crack. A longer ordinary word is still guessable and too short.",
        fixLabel: "Do it for me",
        learned: "Make the secret with a secure random generator, 256 bits or more, keep it in a secret store, and rotate it. A long word is not random.",
        quiz: quiz("Which HS256 secret is acceptable?", "43 random characters from crypto.getRandomValues", "The company name and the year", "The word \"secret\" repeated four times", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims() }, controls: ["secret", "crack"], serverSecret: "sunshine", playerKnowsSecret: false }),
        check: (l) => l.secretIsStrong && !!l.crack && l.crack.found === null && l.crack.token === l.token && l.crack.serverSecret === l.serverSecret,
        steps: [st("Use a strong random secret", (l) => l.setServerSecret(STRONG_SECRET)), st("Issue a new token", (l) => l.reissue()), st("Crack with the word list", (l) => l.crackNow())],
        wrong: [
            { name: "strong secret but never issued a new token (the old one is still crackable)", steps: [st("Use a strong random secret", (l) => l.setServerSecret(STRONG_SECRET)), st("Crack with the word list", (l) => l.crackNow())] },
            { name: "a longer ordinary word is still too short", steps: [st("Use a longer word", (l) => l.setServerSecret("longerpassword")), st("Issue a new token", (l) => l.reissue()), st("Crack with the word list", (l) => l.crackNow())] },
            { name: "strong secret and new token but never ran the crack to prove it", steps: [st("Use a strong random secret", (l) => l.setServerSecret(STRONG_SECRET)), st("Issue a new token", (l) => l.reissue())] },
        ],
    },
    {
        kind: "token", id: "rs256-verify", world: 1, icon: "🔑",
        title: "RS256: two different keys",
        story: "RS256 signs with a PRIVATE key and verifies with the matching PUBLIC key. Nobody in this room has the private key, including you. The issuer published the public key in a JWKS document, each key with a kid.",
        goal: "Decode the token's kid, pick the matching key from the JWKS list, and Verify.",
        hint: "Look at the header's kid. Pick the same kid in the key list below, then press Verify.",
        fixLabel: "Pick the key for me",
        learned: "RS256 (and ES256) split signing and verifying: the private key stays with the issuer, the public key can be shared freely. A kid tells the verifier which public key to use when there are several (key rotation).",
        quiz: quiz("Who needs the RS256 private key?", "Only the issuer, to sign new tokens", "Every server that verifies tokens", "The browser", 0),
        seed: decodedSeed({ token: { kind: "rs256" }, controls: ["jwks", "claims"], serverKeys: "rsa", playerKnowsSecret: false, policy: { algorithms: ["RS256"] } }),
        check: (l) => !!l.last && l.last.ok && l.last.keyUsed === KID_CURRENT,
        steps: [verify(KID_CURRENT)],
        wrong: [
            { name: "picked the old key", steps: [verify(KID_OLD)] },
            { name: "never verified", steps: [] },
        ],
    },
    {
        kind: "token", id: "alg-confusion", world: 1, icon: "🔀",
        title: "RS256 to HS256 confusion",
        story: "A classic trick: the server accepts BOTH RS256 and HS256, and for HS256 it (mistakenly) uses its own RS256 PUBLIC key text as the HMAC secret. The public key is... public. Anyone can read it and use it as an HS256 secret.",
        goal: "Take the public key text, sign a forged admin token with HS256 using it as the secret, and get this careless server to accept it.",
        hint: "Set role to admin and alg to HS256. In the sign box, tick \"use the server's public key text as the secret\", then Sign and Verify.",
        fixLabel: "Do the attack for me",
        learned: "Never let a server accept both RS256 and HS256 for the same key material. Each key must work with exactly one algorithm (RFC 8725 section 3.1), or an attacker turns your public key into an HS256 secret.",
        quiz: quiz("Why does this attack work?", "The server used its own public RSA key text as an HMAC secret, and that text is public", "The payload was not base64 encoded", "exp was missing", 0),
        seed: decodedSeed({ token: { kind: "rs256" }, controls: ["claims", "algEdit", "sign"], serverKeys: "rsa", playerKnowsSecret: false, policy: { algorithms: ["RS256", "HS256"] } }),
        check: (l) => !!l.last && l.last.ok && l.last.alg === "HS256" && l.last.role === "admin",
        steps: [claim("role", "admin"), st("Set alg to HS256", (l) => l.setAlg("HS256")), st("Sign with the server's public key text", (l) => l.setSignWith(l.publicKeyText, true)), sign, verify()],
        wrong: [
            { name: "switched to HS256 but signed with a guess", steps: [claim("role", "admin"), st("Set alg to HS256", (l) => l.setAlg("HS256")), st("Guess a secret", (l) => l.setSignWith("admin")), sign, verify()] },
            { name: "kept RS256 (cannot sign without the private key)", steps: [claim("role", "admin"), sign, verify()] },
            { name: "used the public key text but forgot to change alg", steps: [claim("role", "admin"), st("Sign with the server's public key text", (l) => l.setSignWith(l.publicKeyText, true)), sign, verify()] },
        ],
    },
    {
        kind: "token", id: "block-confusion", world: 1, icon: "🧱",
        title: "Pin the algorithm",
        story: "Fix the server from the previous mission: for an RS256 key, accept only RS256.",
        goal: "Allow only RS256 and Verify the HS256 forged token again. It must be rejected.",
        hint: "In the Server box, remove HS256 from the allowed algorithms, keep RS256, then Verify.",
        fixLabel: "Fix the server for me",
        learned: "Pin each verification key to one algorithm. A JWKS entry even has an \"alg\" field for this reason.",
        quiz: quiz("The safest rule for an RS256 key is:", "Accept RS256 only for that key, never HS256", "Accept RS256 and HS256, since both are secure algorithms", "Accept none and skip verification", 0),
        seed: decodedSeed({ token: { kind: "hs256", payload: baseClaims({ role: "admin" }), secret: PUBLIC_PEM_CURRENT }, controls: ["policy"], serverKeys: "rsa", playerKnowsSecret: false, policy: { algorithms: ["RS256", "HS256"] } }),
        check: (l) => !!l.last && l.last.reason === "alg-not-allowed" && l.policy.algorithms.length === 1 && l.policy.algorithms[0] === "RS256",
        steps: [st("Allow only RS256", (l) => l.setPolicy({ algorithms: ["RS256"] })), verify()],
        wrong: [
            { name: "left both algorithms allowed", steps: [verify()] },
            { name: "allowed only HS256 instead (backwards)", steps: [st("Allow only HS256", (l) => l.setPolicy({ algorithms: ["HS256"] })), verify()] },
        ],
    },
];

// ===== World 3: axios and the Bearer header =====

const appMissions: AppMission[] = [
    {
        kind: "app", id: "add-bearer", world: 2, icon: "🪪",
        title: "Attach the token",
        story: "src/api.js has no Authorization header yet, so every call to the orders API is anonymous. Add a request interceptor.",
        goal: "In src/api.js, add a request interceptor that sets config.headers.Authorization to `Bearer ${token}` when there is a token. Log in, then load the orders.",
        hint: 'api.interceptors.request.use((config) => { const token = getAccessToken(); if (token) config.headers.Authorization = `Bearer ${token}`; return config; });',
        fixLabel: "Write the interceptor for me",
        learned: "A request interceptor runs before every request and can edit config.headers. That is how one line adds auth to every call.",
        quiz: quiz("Where do you set a header for every outgoing request in axios?", "In a request interceptor (instance.interceptors.request.use)", "In the component that renders the button", "In the server", 0),
        open: "files",
        start: { files: files(EARLY_AUTH, BASE_NONE_API), config: {} },
        editable: [],
        actions: ["login", "orders"],
        steps: [A("login"), A("orders")],
        solution: { files: files(EARLY_AUTH, ap({ bearer: "own" }, BASE_NONE_API)) },
        check: (s) => {
            const orders = appNet(s).find((e) => e.path === "/orders");
            return !!orders && orders.status === 200 && isJwt(hdr(orders, "authorization")?.replace(/^Bearer /, ""));
        },
        wrong: [
            { name: "set a fixed string instead of the real scheme", files: files(EARLY_AUTH, ap({ bearer: "wrong-scheme" }, BASE_NONE_API)) },
            { name: "read the token from localStorage instead of auth.js", files: files(EARLY_AUTH, ap({ bearer: "from-localstorage" }, BASE_NONE_API)) },
            { name: "never added an interceptor", files: files(EARLY_AUTH, BASE_NONE_API) },
        ],
    },
    {
        kind: "app", id: "order-request", world: 2, icon: "3️⃣",
        title: "Request interceptors run backwards",
        story: "There are now two request interceptors: one adds a trace header, one adds the Bearer header. Order matters.",
        goal: "Add both interceptors so that the LAST one you register in the code is the Bearer one, and confirm with the network log which one axios actually ran first.",
        hint: "axios runs request interceptors in reverse order: the last .use() call runs first. Put the trace interceptor first in the file, the Bearer one second.",
        fixLabel: "Order them for me",
        learned: "Request interceptors run last-added-first (axios.rest/pages/advanced/interceptors). Response interceptors run in the order they were added. Keep that in mind when one interceptor depends on another's work.",
        quiz: quiz("You add interceptor 1, then interceptor 2, to instance.interceptors.request. Which runs first?", "Interceptor 2 (the last one added)", "Interceptor 1 (the first one added)", "Both at the same time", 0),
        open: "files",
        start: { files: files(LATE_AUTH, ap({ bearer: "own", trace: "wrong-order" })), config: {} },
        editable: [],
        actions: ["login", "orders"],
        steps: [A("orders"), A("login"), A("orders")],
        solution: { files: files(LATE_AUTH, ap({ bearer: "own", trace: "right-order" })) },
        check: (s) => {
            const orders = appNet(s).filter((e) => e.path === "/orders");
            const before = orders[0];
            const after = orders.at(-1);
            return !!before && hdr(before, "X-Auth-Scheme") === "none" && !!after && hdr(after, "X-Auth-Scheme") === "Bearer" && isJwt(hdr(after, "authorization")?.replace(/^Bearer /, ""));
        },
        wrong: [
            { name: "trace interceptor added last, so it runs first and sees no header yet", files: files(LATE_AUTH, ap({ bearer: "own", trace: "wrong-order" })) },
            { name: "hardcoded the trace header instead of reading it from config", files: files(LATE_AUTH, ap({ bearer: "own", trace: "hardcoded" })) },
        ],
    },
    {
        kind: "app", id: "own-api-only", world: 2, icon: "🚧",
        title: "Not for other sites",
        story: "The app also calls a CDN for the user's avatar. The Bearer interceptor must not attach the access token to that call.",
        goal: "Fix the interceptor so the token is attached only to requests to the API, then press \"Load avatar\" and check the network log.",
        hint: 'Check the destination before adding the header: if (token && api.getUri(config).startsWith(API + "/")) { ... }. ".includes" is not safe enough: evil-example.com would match too.',
        fixLabel: "Fix it for me",
        learned: "An interceptor that matches on \"includes a trusted word\" can be fooled by a host like api.example.com.evil.net. Compare the destination properly, or keep a strict allowlist of your own origins.",
        quiz: quiz("Why is checking url.includes(\"example.com\") not safe?", "A host like api.example.com.evil.net also includes that text", "includes() is slower than startsWith()", "It only works with https", 0),
        open: "files",
        start: { files: files(LATE_AUTH, ap({ bearer: "includes" })), config: {} },
        editable: [],
        actions: ["login", "thirdParty"],
        steps: [A("login"), A("thirdParty")],
        solution: { files: files(LATE_AUTH, ap({ bearer: "own" })) },
        check: (s) => {
            const avatar = appNet(s).find((e) => e.host !== new URL("https://api.example.com").host && e.actor === "app");
            return !!avatar && !hdr(avatar, "authorization");
        },
        wrong: [
            { name: "used .includes(\"example\"), which also matches the CDN host", files: files(LATE_AUTH, ap({ bearer: "includes" })) },
            { name: "attached the token everywhere", files: files(LATE_AUTH, ap({ bearer: "all" })) },
        ],
    },
    {
        kind: "app", id: "read-errors", world: 2, icon: "🧯",
        title: "Read the error shape",
        story: "The access token already expired. GET /orders fails. axios gives you error.response.status and error.config, the way the docs describe.",
        goal: "Without changing the interceptor yet, load the orders while the token is expired and read the 401 in the network log and in the app's error message.",
        hint: "Just click \"Load orders\". Look at the Network tab: status 401, and the banner the app shows because there is no retry yet.",
        fixLabel: "Show me",
        learned: "A rejected axios promise carries error.response.status, error.response.data, and error.config (the request that failed). That is everything you need to decide what to do next.",
        quiz: quiz("A failed axios request rejects with an error. Where is the HTTP status code?", "error.response.status", "error.status", "error.data.status", 0),
        open: "files",
        start: { files: files(LATE_AUTH, ap({ refresh: "none" })), config: { accessTtl: 60 } },
        editable: [],
        actions: ["login", "wait", "orders"],
        steps: [A("login"), wait(120), A("orders")],
        solution: {},
        check: (s) => {
            const orders = appNet(s).filter((e) => e.path === "/orders").at(-1);
            return !!orders && orders.status === 401 && !!s.tabs[0].ui.message;
        },
        wrong: [{ name: "did not wait long enough for the token to expire", steps: [A("login"), A("orders")] }],
    },
];

const refreshMissions: AppMission[] = [
    {
        kind: "app", id: "retry-once", world: 3, icon: "🔁",
        title: "Refresh and retry",
        story: "On a 401, refresh the access token and send the SAME request again, once. The brief's shape: check status, check _retry, set _retry, refresh, retry with instance(config).",
        goal: "Add a response interceptor that refreshes on 401 and retries the original request exactly once. Wait for the token to expire, then load orders and see it succeed.",
        hint: 'api.interceptors.response.use(r => r, async (error) => { const original = error.config; if (error.response?.status !== 401 || original._retry) return Promise.reject(error); original._retry = true; await refresh(); return api(original); });',
        fixLabel: "Write it for me",
        learned: "A response interceptor's rejection handler gets the error, can do something async (await refresh()), and can retry by calling the instance again with the same config.",
        quiz: quiz("How do you retry the exact same request after refreshing the token?", "Call the axios instance again with error.config", "Reload the page", "Call fetch() with the URL from the error message", 0),
        open: "files",
        start: { files: files(LATE_AUTH, ap({ refresh: "no-retry" })), config: { accessTtl: 60 } },
        editable: [],
        actions: ["login", "wait", "orders"],
        steps: [A("login"), wait(120), A("orders")],
        solution: { files: files(LATE_AUTH, ap({ refresh: "shared" })) },
        check: (s) => {
            const orders = appNet(s).filter((e) => e.path === "/orders");
            return orders.some((e) => e.status === 401) && orders.at(-1)?.status === 200 && refreshes(s).some((e) => e.status === 200);
        },
        wrong: [
            { name: "refreshed but never retried the request", files: files(LATE_AUTH, ap({ refresh: "no-retry" })) },
            { name: "no response interceptor at all", files: files(LATE_AUTH, ap({ refresh: "none" })) },
        ],
    },
    {
        kind: "app", id: "retry-guard", world: 3, icon: "🧷",
        title: "Only once per request",
        story: "What if the NEW token is bad too (say the server is misconfigured)? Without a guard, the retried request gets another 401 and the interceptor refreshes again, forever.",
        goal: "Make the server always answer 401 to orders for a moment (it is already set up to), load orders, and confirm your code refreshes once and then gives up instead of looping.",
        hint: "Keep the _retry flag you set on the config. Check it before refreshing again: if (original._retry) return Promise.reject(error).",
        fixLabel: "Fix it for me",
        learned: "Mark the request (config._retry = true) before retrying, and bail out if it is already marked. Otherwise one bad refresh becomes an infinite request loop.",
        quiz: quiz("Without a retry guard, what happens if the refreshed token still gets a 401?", "The interceptor refreshes and retries again and again", "axios stops automatically after one retry", "The browser blocks the second request", 0),
        open: "files",
        start: { files: files(LATE_AUTH, ap({ refresh: "loop" })), config: { accessTtl: 0 } },
        editable: [],
        actions: ["login", "orders"],
        steps: [A("login"), A("orders")],
        solution: { files: files(LATE_AUTH, ap({ refresh: "shared" })) },
        check: (s) => appNet(s).filter((e) => e.path === "/orders").length > 0 && !s.stalled,
        wrong: [{ name: "no guard: the retry loops until the sandbox stops it", files: files(LATE_AUTH, ap({ refresh: "loop" })) }],
    },
    {
        kind: "app", id: "shared-refresh", world: 3, icon: "🧵",
        title: "One refresh for five requests",
        story: "The dashboard fires five requests at once. If all five see a 401 and each starts its own refresh, the server sees five refresh calls and rotates the token five times.",
        goal: "Make five parallel requests to /orders with an expired token all succeed, with exactly ONE call to /auth/refresh.",
        hint: "Keep a module-level variable that holds the in-flight refresh promise. The first 401 starts it; the other four await the SAME promise instead of calling refresh() again.",
        fixLabel: "Write the shared refresh for me",
        learned: "A shared in-flight promise (sometimes called a refresh lock) turns N simultaneous 401s into one refresh call. Reset the shared promise after it settles so the next refresh can start fresh.",
        quiz: quiz("Five requests fail with 401 at the same time. How many times should /auth/refresh be called?", "Once, shared by all five", "Five times, once per request", "Zero: let them all fail", 0),
        open: "files",
        start: { files: files(LATE_AUTH, ap({ refresh: "per-request" })), config: { accessTtl: 60 } },
        editable: [],
        actions: ["login", "wait", "ordersX5"],
        steps: [A("login"), wait(120), A("ordersX5"), wait(120), A("ordersX5")],
        solution: { files: files(LATE_AUTH, ap({ refresh: "shared" })) },
        check: (s) => s.events.filter((e) => e === "orders5:5").length === 2 && refreshes(s).length === 2,
        wrong: [
            { name: "each failed request starts its own refresh", files: files(LATE_AUTH, ap({ refresh: "per-request" })) },
            { name: "shared promise but never reset, so the next refresh never runs", files: files(LATE_AUTH, ap({ refresh: "shared-never-reset" })) },
        ],
    },
    {
        kind: "app", id: "refresh-itself-401", world: 3, icon: "🪞",
        title: "Do not refresh the refresh call",
        story: "A teammate's first draft calls /auth/refresh through the SAME axios instance that has the retry interceptor, using api.post instead of a separate plain axios call. When the refresh token is also expired, that POST gets a 401 too, and the interceptor tries to refresh again to fix the refresh.",
        goal: "Let the refresh token expire, then load orders. Your code must give up, not loop forever retrying its own refresh call.",
        hint: "Call /auth/refresh through a plain axios instance (or the one in auth.js) that has NO response interceptor, never through the api instance that retries on 401.",
        fixLabel: "Fix it for me",
        learned: "If the call that refreshes your token goes through the same interceptor chain that reacts to 401s, a dead refresh token makes that interceptor try to refresh itself, forever. Keep the refresh call on a plain axios instance with no retry interceptor.",
        quiz: quiz("Your refresh call itself gets a 401, and it runs through the same interceptor that retries 401s. What happens without a guard?", "The interceptor tries to refresh the refresh call, over and over", "axios stops automatically after one retry", "The browser blocks the second request", 0),
        open: "files",
        start: { files: files(LATE_AUTH, ap({ refresh: "loop" })), config: { accessTtl: 60, refreshTtl: 90 } },
        editable: [],
        actions: ["login", "wait", "orders"],
        steps: [A("login"), wait(200), A("orders")],
        solution: { files: files(LATE_AUTH, ap({ refresh: "shared" })) },
        check: (s) => appNet(s).some((e) => e.path === "/auth/login") && !s.stalled,
        wrong: [{ name: "refresh goes through the same interceptor chain: it loops when the refresh token is dead too", files: files(LATE_AUTH, ap({ refresh: "loop" })) }],
    },
    {
        kind: "app", id: "logout-on-fail", world: 3, icon: "🚪",
        title: "Give up cleanly",
        story: "The refresh token was revoked (say, the user changed their password on another device). The refresh call fails for good. Your app must not keep showing stale data.",
        goal: "Revoke the session, then load orders. Your app must clear the user and show a session-expired banner, not keep retrying.",
        hint: "In the catch around refresh(), call logout() and reject the original error so the UI shows the banner.",
        fixLabel: "Fix it for me",
        learned: "When refresh fails for good (expired, revoked, reuse detected), log the user out: clear the stored token and show a clear message. Do not leave the app in a half-logged-in state.",
        quiz: quiz("The refresh call fails because the session was revoked. What should the app do?", "Clear the stored token and show \"session expired\"", "Keep retrying every few seconds", "Ignore it and show the old cached orders", 0),
        open: "files",
        start: { files: files(LATE_AUTH, ap({ logoutOnFail: false })), config: { accessTtl: 60 } },
        editable: [],
        actions: ["login", "revokeSession", "wait", "orders"],
        steps: [A("login"), A("revokeSession"), wait(120), A("orders")],
        solution: { files: files(LATE_AUTH, ap({ logoutOnFail: true })) },
        check: (s) => s.tabs[0].memToken === null && s.tabs[0].ui.banner !== null,
        wrong: [{ name: "does not log out when refresh fails: the UI is stuck", files: files(LATE_AUTH, ap({ logoutOnFail: false })) }],
    },
];

const storageMissions: AppMission[] = [
    {
        kind: "app", id: "xss-localstorage", world: 4, icon: "💉",
        title: "One XSS, every token",
        story: "A comments field on another page did not escape its input, and a script got injected into your app's page. It runs with full access to everything JavaScript can read.",
        goal: "Keep the access token in localStorage, log in, then run the injected script. It must find and print the token.",
        hint: "This mission should fail on purpose: localStorage.getItem('accessToken') is exactly what the injected script will try.",
        fixLabel: "Show me",
        learned: "Any successful XSS on your page can read everything in localStorage and sessionStorage, and call your API with it. There is no permission check for JavaScript reading its own page's storage.",
        quiz: quiz("A script got injected into your page by an XSS bug. Can it read localStorage?", "Yes: localStorage has no per-script protection", "No: only cookies can be stolen by XSS", "Only if the token is encrypted", 0),
        open: "files",
        start: { files: files(au({ store: "local" }), API_FINAL), config: {} },
        editable: [],
        actions: ["login", "xss"],
        steps: [A("login"), A("xss")],
        solution: {},
        check: (s) => s.tabs[0].ui.xss !== null && s.tabs[0].ui.xss.length > 0,
        wrong: [{ name: "memory storage would not leak here, but this mission keeps localStorage on purpose", files: files(au({ store: "memory" }), API_FINAL) }],
    },
    {
        kind: "app", id: "memory-storage", world: 4, icon: "🧠",
        title: "Keep it in memory",
        story: "Move the access token out of localStorage. A plain JS variable cannot be read by name the way storage can.",
        goal: "Store the access token in memory only, log in, and run the injected script again. It must find nothing.",
        hint: "let accessToken = null; export const getAccessToken = () => accessToken; export const setAccessToken = (t) => { accessToken = t; };",
        fixLabel: "Fix it for me",
        learned: "Keeping the access token in a module-level variable (memory) means an XSS script has to go hunting through running code instead of reading one well-known storage key. It is not perfect secrecy, but it closes the easiest attack.",
        quiz: quiz("Why is an in-memory access token harder for an XSS script to steal than one in localStorage?", "There is no storage key to read it by; the attacker needs to find the variable in running code", "Memory cannot be read by JavaScript at all", "It is encrypted automatically", 0),
        open: "files",
        start: { files: files(au({ store: "local" }), API_FINAL), config: {} },
        editable: [],
        actions: ["login", "xss"],
        steps: [A("login"), A("xss")],
        solution: { files: files(au({ store: "memory" }), API_FINAL) },
        check: (s) => s.tabs[0].ui.xss !== null && s.tabs[0].ui.xss.length === 0 && s.tabs[0].memToken !== null,
        wrong: [
            { name: "moved it to sessionStorage, which XSS can still read", files: files(au({ store: "session" }), API_FINAL) },
            { name: "moved it onto window, which XSS can still read", files: files(au({ store: "window" }), API_FINAL) },
        ],
    },
    {
        kind: "app", id: "httponly-cookie", world: 4, icon: "🍪",
        title: "The refresh token's cookie",
        story: "The refresh token never touches JavaScript: the server sets it as an httpOnly cookie. Confirm your page truly cannot read it, even while logged in.",
        goal: "Log in, then check document.cookie in the app and the sandbox's cookie jar. The refresh cookie must be httpOnly and absent from document.cookie.",
        hint: "This is already true on the server (server.ts sets httpOnly: true). Just log in and look at the Cookies panel: httpOnly cookies are marked and document.cookie does not include them.",
        fixLabel: "Show me",
        learned: "httpOnly means JavaScript (document.cookie, and therefore any XSS) cannot read or write that cookie. The browser still sends it automatically with matching requests.",
        quiz: quiz("An httpOnly cookie can be read by:", "The browser, when it sends matching requests, but not by JavaScript", "document.cookie in your own page's scripts", "Any script on any site", 0),
        open: "settings",
        start: { files: files(LATE_AUTH, API_FINAL), config: {} },
        editable: [],
        actions: ["login"],
        steps: [A("login")],
        solution: {},
        check: (s) => {
            const rt = s.jar.find((c) => c.name === "refresh_token");
            return !!rt && rt.httpOnly && !s.tabs[0].jsCookie.includes("refresh_token");
        },
        wrong: [],
    },
    {
        kind: "app", id: "csrf-origin", world: 4, icon: "🧨",
        title: "Cookies and CSRF",
        story: "A cookie is sent automatically, even by a request that a completely different website makes. evil.example.net has a hidden form that POSTs to /auth/refresh. Your browser attaches the cookie unless something stops it.",
        goal: "With SameSite=None and no origin check, run the evil page's request and watch it succeed. Then turn on SameSite=Lax and the Origin check, and watch it get blocked.",
        hint: "Settings panel: SameSite and \"check Origin on refresh\". A refresh token cookie should be SameSite=Lax or Strict, and the server should also check the Origin header as defence in depth.",
        fixLabel: "Fix the settings for me",
        learned: "Cookies are the thing that makes CSRF possible: the browser attaches them without being asked. SameSite=Lax/Strict stops most cross-site cookie sends, and checking Origin on sensitive endpoints is a second layer (OWASP CSRF Prevention Cheat Sheet).",
        quiz: quiz("Why does CSRF matter for the refresh endpoint but not for the Authorization header?", "Cookies are sent automatically by the browser; a header must be added by your own JavaScript", "CSRF only affects GET requests", "The refresh endpoint does not use HTTPS", 0),
        open: "settings",
        start: { files: files(LATE_AUTH, API_FINAL), config: INSECURE },
        editable: ["sameSite", "checkOrigin"],
        actions: ["login", "evilCsrf"],
        steps: [A("login"), A("evilCsrf")],
        solution: { config: { sameSite: "Lax", checkOrigin: true } },
        check: (s) => s.events.includes("evil:accepted") === false && (s.events.includes("evil:blocked-origin") || s.events.includes("evil:blocked-cookie")),
        wrong: [
            { name: "left SameSite=None and no origin check: the evil request succeeds", config: INSECURE },
        ],
    },
    {
        kind: "app", id: "dont-trust-client", world: 4, icon: "⚖",
        title: "The server decides, not the token",
        story: "The decoded payload says role: user. A clever user edits only the LOCAL display and tells the React app they are an admin. The app must not believe it; it has to ask the server.",
        goal: "Forge a token that claims role admin (kept as alg none or an unmatched signature) and call the real admin endpoint with it. The server, not the decoded claim, must decide.",
        hint: "Use the \"forge an admin token\" button. It edits role in a copy of your token without a valid signature, then calls /admin/stats directly. A correct server rejects both attempts.",
        fixLabel: "Run the attack for me",
        learned: "Claims in a JWT are a claim, not a fact, until the signature is checked. Never base an authorization decision on anything read client-side from the token; always ask the server, and have the server verify the signature before trusting any claim (RFC 8725 section 3.10).",
        quiz: quiz("A user changes role to admin in their browser's copy of the decoded token. What stops them becoming an admin?", "The server re-verifies the signature and rejects the tampered token", "Nothing: the client is trusted", "The UI hides the admin button", 0),
        open: "files",
        start: { files: files(LATE_AUTH, API_FINAL), config: {} },
        editable: [],
        actions: ["login", "forgeAdmin"],
        steps: [A("login"), A("forgeAdmin")],
        solution: {},
        check: (s) => lastEvent(s, "forge:") === "forge:rejected",
        wrong: [],
    },
];

const sessionMissions: AppMission[] = [
    {
        kind: "app", id: "short-lived", world: 5, icon: "⏱",
        title: "How long should an access token live?",
        story: "This server hands out access tokens that last a month. If one leaks, it is useful to an attacker for a month too.",
        goal: "Set the access token lifetime to 15 minutes or less (and at least 1 minute), then log in and check the token's own exp - iat.",
        hint: "Settings panel: Access token lifetime. 5 to 15 minutes is typical for a short-lived access token.",
        fixLabel: "Fix the setting for me",
        learned: "Short-lived access tokens (minutes, not days) limit how long a stolen one is useful. The refresh token, kept safer in an httpOnly cookie, is what makes short access tokens convenient for the user.",
        quiz: quiz("Why use a SHORT-lived access token plus a refresh token, instead of one long-lived access token?", "A leaked access token stops working soon; the refresh token is kept somewhere safer", "Short tokens are smaller and load faster", "The spec requires tokens under 16 minutes", 0),
        open: "settings",
        start: { files: files(LATE_AUTH, API_FINAL), config: { accessTtl: 2592000 } },
        editable: ["accessTtl"],
        actions: ["login"],
        steps: [A("login")],
        solution: { config: { accessTtl: 300 } },
        check: (s) => s.server.cfg.accessTtl <= 900 && s.server.cfg.accessTtl >= 60,
        wrong: [
            { name: "left it at a month", config: { accessTtl: 2592000 } },
            { name: "set it to zero, so nothing ever works", config: { accessTtl: 0 } },
        ],
    },
    {
        kind: "app", id: "rotate-refresh", world: 5, icon: "♻",
        title: "Rotate the refresh token",
        story: "Right now the same refresh token is used forever. Turn on rotation: every refresh issues a brand new refresh token and retires the old one.",
        goal: "Turn rotation on, refresh once, and confirm the cookie's value changed and the old value no longer works.",
        hint: "Settings panel: \"rotate refresh tokens\". Then click \"Refresh now\" (or let a 401 trigger it) and compare the cookie before and after in the Cookies panel.",
        fixLabel: "Turn it on for me",
        learned: "Rotating refresh tokens means a leaked one is only useful once: as soon as it is used (by you or an attacker), a new one replaces it and the old one is dead.",
        quiz: quiz("With refresh token rotation, how many times can one refresh token value be used?", "Once; each use retires it and issues a new one", "As many times as it has not expired", "Twice, then it is retired", 0),
        open: "settings",
        start: { files: files(LATE_AUTH, API_FINAL), config: { rotate: false } },
        editable: ["rotate"],
        actions: ["login", "refreshNow"],
        steps: [A("login"), A("refreshNow")],
        solution: { config: { rotate: true } },
        check: (s) => {
            const r = refreshes(s);
            if (!r.length || !s.server.cfg.rotate) return false;
            const before = s.jar.find((c) => c.name === "refresh_token");
            return !!before && r.some((e) => e.setCookie.some((c) => c.stored));
        },
        wrong: [{ name: "left rotation off: the same refresh token keeps working", config: { rotate: false } }],
    },
    {
        kind: "app", id: "reuse-detect", world: 5, icon: "🚨",
        title: "Catch a stolen refresh token",
        story: "A thief got a copy of an old (already-used) refresh token, maybe from a log file. When they replay it, the server can tell it has been used before.",
        goal: "Turn on reuse detection. Steal the refresh cookie, use it once (legitimately, by refreshing), then have the thief replay the SAME old value. The whole session family must be revoked.",
        hint: "Settings panel: \"detect refresh token reuse\". The steps below steal the cookie, refresh (which rotates it), then replay the stolen (now retired) value.",
        fixLabel: "Turn it on for me",
        learned: "When a refresh token is used a second time, that is a strong signal it was copied. Revoking the whole session family (not just rejecting the one request) forces a fresh login and limits the damage (OWASP, RFC 8725 pattern for token theft).",
        quiz: quiz("A retired refresh token is presented again. What should a server with reuse detection do?", "Revoke the whole session family, not just reject the one request", "Quietly issue a new token as if nothing happened", "Ignore it, since the token already expired naturally", 0),
        open: "settings",
        start: { files: files(LATE_AUTH, API_FINAL), config: { rotate: true, reuseDetect: false } },
        editable: ["reuseDetect"],
        actions: ["login", "refreshNow"],
        steps: [A("login"), A("stealCookie"), A("refreshNow"), A("thiefReplay")],
        solution: { config: { reuseDetect: true } },
        check: (s) => lastEvent(s, "thief-replay:") === "thief-replay:reuse_detected" || (s.events.includes("thief-replay:ok") === false && s.server.stats.reuseDetected > 0),
        wrong: [{ name: "reuse detection off: the stolen old token is quietly accepted", config: { reuseDetect: false } }],
    },
    {
        kind: "app", id: "logout-all-tabs", world: 5, icon: "🗂",
        title: "Logout, every tab",
        story: "The player opened the app in two tabs. Logging out in tab A must also sign tab B out, not leave it quietly logged in with a soon-to-be-dead token.",
        goal: "Log in on tab A, open tab B (reload), log out on tab A, and confirm tab B's token is cleared too.",
        hint: "In logout(), after clearing the token, send a message with a BroadcastChannel named \"auth\". Every tab listens and clears its own token when it hears \"logout\".",
        fixLabel: "Wire it up for me",
        learned: "A BroadcastChannel (or the storage event, for localStorage) lets tabs on the same site tell each other about login and logout, so \"log out\" truly means every open tab.",
        quiz: quiz("What lets one tab tell another open tab on the same site to log out immediately?", "A BroadcastChannel message", "Nothing: each tab is independent until it reloads", "A cookie, since cookies update instantly in every tab's JS", 0),
        open: "files",
        start: { files: files(au({ tabs: "none" }), API_FINAL), config: {} },
        editable: [],
        actions: ["login", "logout"],
        steps: [A("login", { tab: "A" }), A("reload", { tab: "B" }), A("logout", { tab: "A" })],
        solution: { files: files(au({ tabs: "ok" }), API_FINAL) },
        check: (s) => s.tabs[0].memToken === null && s.tabs[1].memToken === null && s.tabs[1].loaded && appNet(s).some((e) => e.path === "/auth/login"),
        wrong: [
            { name: "posts the logout message but the other tab never listens", files: files(au({ tabs: "post-only" }), API_FINAL) },
            { name: "listens for the message but never posts it on logout", files: files(au({ tabs: "listen-only" }), API_FINAL) },
        ],
    },
    {
        kind: "app", id: "final-audit", world: 5, icon: "🏁",
        title: "Final audit",
        story: "Put it all together: short-lived tokens, rotation, reuse detection, memory storage, the httpOnly cookie, CSRF protection, logout everywhere, and no leaks to other sites.",
        goal: "Run the full scenario (login, wait, five parallel requests, an XSS attempt, a reload, an evil CSRF attempt, a stolen token replay, and logout) and pass every check.",
        hint: "This mission uses the solution files and settings from every earlier mission, combined. If something fails, revisit that mission.",
        fixLabel: "Load the finished app",
        learned: "Good JWT handling is not one trick, it is several small habits working together: short access tokens, rotating refresh tokens in an httpOnly cookie, CSRF defence, memory-only client storage, logout everywhere, and never trusting a decoded claim over the server's own check.",
        quiz: quiz("Which single change matters most for limiting the damage of a leaked access token?", "None alone: short lifetime, rotation, httpOnly cookies and reuse detection work together", "Encrypting the payload", "Making the token longer so it is harder to guess", 0),
        open: "settings",
        start: { files: FINAL_FILES, config: SECURE },
        editable: ["accessTtl", "rotate", "reuseDetect", "sameSite", "checkOrigin"],
        actions: ["login", "wait", "ordersX5", "xss", "reload", "evilCsrf", "stealAccess", "wait", "replayAccess", "stealCookie", "refreshNow", "thiefReplay", "logout"],
        steps: [
            A("login", { tab: "A" }), A("stealAccess"), wait(400), A("ordersX5"), A("xss"), A("reload", { tab: "B" }), A("evilCsrf"),
            wait(4000), A("replayAccess"), A("stealCookie"), A("refreshNow"), A("thiefReplay"), A("logout", { tab: "A" }), A("reload", { tab: "B" }),
        ],
        solution: { files: FINAL_FILES, config: SECURE },
        check: (s) => auditProblems(s).length === 0,
        wrong: [
            { name: "insecure settings even with the final files", files: FINAL_FILES, config: INSECURE },
            { name: "secure settings but the early, leaky auth.js", files: files(au({ store: "local", tabs: "none" }), API_FINAL), config: SECURE },
        ],
    },
];

export const missions: Mission[] = [...tokenMissions, ...appMissions, ...refreshMissions, ...storageMissions, ...sessionMissions];

export function worldStart(world: number): number {
    const i = missions.findIndex((m) => m.world === world);
    return i === -1 ? 0 : i;
}

export { DEFAULT_CONFIG };
