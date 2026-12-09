// The "Cheat sheet" tab. Readable without playing. The code blocks are the same the missions check (templates.ts,
// AUTH_FINAL + API_FINAL), so what you read here is what the tests run. Facts follow the docs listed in missions.ts.

import { apiJs, authJs, AUTH_FINAL, API_FINAL } from "./templates";

export type Block = { kind: "note" | "warn" | "cmd" | "code"; title?: string; text: string };
export type CheatSection = { id: string; icon: string; title: string; blocks: Block[]; links: { label: string; url: string }[] };

export const CHEAT: CheatSection[] = [
    {
        id: "anatomy",
        icon: "🔍",
        title: "Token anatomy",
        blocks: [
            { kind: "note", title: "Three parts", text: "header.payload.signature, each part base64url text (no padding, - and _ instead of + and /). The header says the algorithm (alg) and type (typ). The payload is the claims." },
            { kind: "note", title: "Encoded, not encrypted", text: "Anyone with the token can read the payload. Never put a password, card number or anything secret in it." },
            { kind: "note", title: "The signature", text: "HS256: HMAC-SHA-256 of \"header.payload\" with a shared secret. RS256/ES256: the issuer signs with a PRIVATE key; anyone can verify with the matching PUBLIC key. A signature proves the token was not changed and who made it; it does not hide the payload." },
            { kind: "warn", title: "Never decode without verifying first", text: "Reading the payload tells you nothing trustworthy until the signature check has passed. A tampered or forged token can say anything." },
        ],
        links: [
            { label: "RFC 7519: JSON Web Token", url: "https://www.rfc-editor.org/rfc/rfc7519.html" },
            { label: "RFC 7515: JSON Web Signature", url: "https://www.rfc-editor.org/rfc/rfc7515.html" },
        ],
    },
    {
        id: "claims",
        icon: "🏷",
        title: "Claims",
        blocks: [
            {
                kind: "note",
                title: "Registered claims (RFC 7519 section 4.1)",
                text: [
                    "iss  issuer: who made the token",
                    "sub  subject: who the token is about",
                    "aud  audience: who it is for. The server MUST reject a token that does not list itself",
                    "exp  expiration time: reject on or after this time",
                    "nbf  not before: reject before this time",
                    "iat  issued at: when it was made",
                    "jti  a unique id for this token",
                ].join("\n"),
            },
            { kind: "note", title: "Custom claims", text: "Anything else you need, like role. Keep them small and non-secret. The best current practice (RFC 8725) says: never trust a claim until the signature is verified, and check aud and iss, not just the signature." },
            { kind: "warn", title: "Clock skew", text: "Different servers' clocks drift a little. A leeway of a few tens of seconds on exp and nbf absorbs that. A leeway of an hour defeats the point of exp." },
        ],
        links: [{ label: "RFC 8725: JWT Best Current Practices", url: "https://www.rfc-editor.org/rfc/rfc8725.html" }],
    },
    {
        id: "attacks",
        icon: "🕵",
        title: "Attacks to block",
        blocks: [
            { kind: "warn", title: "alg: none", text: "An \"unsecured\" JWT has no signature. A server that reads alg from the token and believes it will accept a forged token signed with nothing. Keep a fixed allowlist of algorithms server-side; never let the token choose." },
            { kind: "warn", title: "Algorithm confusion (RS256 → HS256)", text: "If a server accepts both RS256 and HS256 for the same key, and uses the RSA public key TEXT as the HMAC secret for HS256 tokens, anyone can forge a token: the public key is public. Fix: pin each key to exactly one algorithm." },
            { kind: "warn", title: "Weak HS256 secret", text: "Anyone with one valid token can try candidate secrets offline (no access to your server needed) until a signature matches. Use 32+ random bytes from a secure generator, not a word or phrase." },
            { kind: "warn", title: "Missing exp", text: "A token with no expiry is valid forever. Always set exp and make the server require it." },
            { kind: "note", title: "Defence in one line", text: "Fix the algorithm, fix the key, verify the signature first, then check the claims. In that order." },
        ],
        links: [{ label: "RFC 8725 section 3.1: Perform Algorithm Verification", url: "https://www.rfc-editor.org/rfc/rfc8725.html" }],
    },
    {
        id: "axios",
        icon: "🧩",
        title: "The axios pattern (copy-ready)",
        blocks: [
            { kind: "note", title: "auth.js: where tokens live", text: "The access token lives in a plain JS variable (memory), not localStorage. The refresh token is an httpOnly cookie the server sets; JavaScript never touches it directly." },
            { kind: "code", title: "src/auth.js", text: authJs(AUTH_FINAL) },
            { kind: "note", title: "api.js: the interceptors", text: "A request interceptor adds the Bearer header, but only for calls to our own API. A response interceptor refreshes once on a 401, shares one refresh promise between parallel failed requests, retries each request once, and logs out if the refresh itself fails." },
            { kind: "code", title: "src/api.js", text: apiJs(API_FINAL) },
            { kind: "warn", title: "Interceptor order", text: "Request interceptors run in REVERSE order: the last one you add with .use() runs first. Response interceptors run in the order you added them. (axios.rest/pages/advanced/interceptors)" },
        ],
        links: [
            { label: "axios: Interceptors", url: "https://axios.rest/pages/advanced/interceptors" },
            { label: "axios: Handling errors", url: "https://axios.rest/pages/advanced/error-handling" },
        ],
    },
    {
        id: "security",
        icon: "🛡",
        title: "Security checklist",
        blocks: [
            {
                kind: "note",
                title: "Tokens",
                text: [
                    "1. Access token: short-lived (minutes), kept in memory, never in localStorage.",
                    "2. Refresh token: httpOnly, Secure, SameSite cookie, used only by /auth/refresh.",
                    "3. Refresh tokens rotate on every use, and reuse of an old one revokes the whole session.",
                    "4. Pin each verification key to exactly one algorithm. Reject alg: none always.",
                    "5. Check iss, aud and exp on every verification, not just the signature.",
                    "6. Attach the Authorization header only to requests to your own API.",
                    "7. Check the Origin header on /auth/refresh too: a cookie alone is not enough defence against CSRF.",
                    "8. Log out clears the token in memory, revokes the refresh token on the server, and tells every open tab.",
                    "9. Never base an authorization decision on a claim read client-side. Ask the server; it verifies the signature first.",
                ].join("\n"),
            },
            { kind: "warn", title: "One XSS reads all of localStorage", text: "A single injected script can read every key in localStorage and sessionStorage and call your API with whatever it finds. Keeping the access token in memory does not stop XSS entirely, but it removes the easiest thing to steal by name." },
        ],
        links: [
            { label: "OWASP: HTML5 Security Cheat Sheet (Storage APIs)", url: "https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html" },
            { label: "OWASP: CSRF Prevention Cheat Sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html" },
        ],
    },
];
