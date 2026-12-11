// Bearer tokens for the lab. They look like real JWTs (three base64url parts) but the "signature" is a lab checksum,
// not a real cryptographic signature. Spring's real decoder (Nimbus) checks real signatures against the issuer's JWK set.

import { ISSUER } from "./app";
import { fakeSignature } from "./crypto-sim";

/** The lab's clock: tokens are valid or expired relative to this moment (seconds since 1970). */
export const NOW = 1_800_000_000;
export const AUDIENCE = "orders-api";
const IDP_KEY = "idp-signing-key";

export type TokenDef = {
    id: string;
    label: string;
    explain: string;
    alg: string;
    signedBy: "idp" | "attacker" | "none";
    claims: { iss: string; sub: string; aud: string[] | string; exp: number; iat: number; scope?: string; roles?: string[] };
};

const base = { iss: ISSUER, sub: "alice", aud: [AUDIENCE], iat: NOW - 60, exp: NOW + 3600 };

export const TOKEN_DEFS: TokenDef[] = [
    { id: "good", label: "Alice, valid, scope orders:read", explain: "Signed by the issuer, not expired, right issuer and audience.", alg: "RS256", signedBy: "idp", claims: { ...base, scope: "orders:read profile" } },
    { id: "writer", label: "Alice, valid, scope orders:read orders:write", explain: "Like the first token, plus permission to write.", alg: "RS256", signedBy: "idp", claims: { ...base, scope: "orders:read orders:write" } },
    { id: "admin", label: "Admin, valid, roles claim ADMIN", explain: "Has a custom roles claim: [\"ADMIN\"], and scope orders:read.", alg: "RS256", signedBy: "idp", claims: { ...base, sub: "admin", scope: "orders:read", roles: ["ADMIN"] } },
    { id: "expired", label: "Alice, expired an hour ago", explain: "Right issuer and signature, but exp is in the past.", alg: "RS256", signedBy: "idp", claims: { ...base, iat: NOW - 7200, exp: NOW - 3600, scope: "orders:read" } },
    { id: "other-issuer", label: "Valid signature, but another issuer", explain: "Signed with the same keys but iss is https://other-tenant.example.com (for example, another customer of the same identity provider).", alg: "RS256", signedBy: "idp", claims: { ...base, iss: "https://other-tenant.example.com", scope: "orders:read" } },
    { id: "other-audience", label: "Valid signature, but meant for another API", explain: "aud is [\"billing-api\"]. The token was issued for a different service.", alg: "RS256", signedBy: "idp", claims: { ...base, aud: ["billing-api"], scope: "orders:read" } },
    { id: "forged", label: "Forged: signed with the attacker's key", explain: "Claims look perfect, but the signature does not match the issuer's keys.", alg: "RS256", signedBy: "attacker", claims: { ...base, sub: "admin", scope: "orders:read orders:write", roles: ["ADMIN"] } },
    { id: "alg-none", label: "alg: none (no signature at all)", explain: "The classic trick: claim that no signature is needed.", alg: "none", signedBy: "none", claims: { ...base, sub: "admin", scope: "orders:read orders:write", roles: ["ADMIN"] } },
];

const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => atob(s.replace(/-/g, "+").replace(/_/g, "/"));

export function makeToken(def: TokenDef): string {
    const header = b64(JSON.stringify({ alg: def.alg, typ: "JWT" }));
    const payload = b64(JSON.stringify(def.claims));
    const key = def.signedBy === "idp" ? IDP_KEY : "attacker-key";
    const sig = def.signedBy === "none" ? "" : b64(fakeSignature(`${header}.${payload}`, key));
    return `${header}.${payload}.${sig}`;
}

export const tokenById = (id: string) => {
    const d = TOKEN_DEFS.find((t) => t.id === id);
    if (!d) throw new Error(`unknown token ${id}`);
    return makeToken(d);
};

export type JwtCheck = { ok: true; sub: string; claims: Record<string, unknown> } | { ok: false; message: string };

/** What Spring's JwtDecoder does: parse, check the signature, then run the validators (time, issuer, audience). */
export function checkJwt(token: string, opts: { issuerUri: string | null; audiences: string[] }): JwtCheck {
    const parts = token.split(".");
    const PREFIX = "An error occurred while attempting to decode the Jwt: ";
    if (parts.length !== 3) return { ok: false, message: `${PREFIX}Invalid JWT serialization: Missing dot delimiter(s)` };
    let header: { alg?: string };
    let claims: Record<string, unknown>;
    try {
        header = JSON.parse(unb64(parts[0]));
        claims = JSON.parse(unb64(parts[1]));
    } catch {
        return { ok: false, message: `${PREFIX}Malformed payload` };
    }
    if (header.alg === "none" || !parts[2]) return { ok: false, message: `${PREFIX}Unsupported algorithm of none` };
    const good = b64(fakeSignature(`${parts[0]}.${parts[1]}`, IDP_KEY));
    if (parts[2] !== good) return { ok: false, message: `${PREFIX}Signed JWT rejected: Invalid signature` };
    const errors: string[] = [];
    const exp = typeof claims.exp === "number" ? claims.exp : null;
    if (exp !== null && exp + 60 < NOW) errors.push(`Jwt expired at ${new Date(exp * 1000).toISOString().replace(".000Z", "Z")}`);
    if (opts.issuerUri && claims.iss !== opts.issuerUri) errors.push("The iss claim is not valid");
    if (opts.audiences.length) {
        const aud = Array.isArray(claims.aud) ? (claims.aud as string[]) : typeof claims.aud === "string" ? [claims.aud] : [];
        if (!aud.some((a) => opts.audiences.includes(a))) errors.push("The aud claim is not valid");
    }
    if (errors.length) return { ok: false, message: PREFIX + errors.join(", ") };
    return { ok: true, sub: String(claims.sub ?? ""), claims };
}
