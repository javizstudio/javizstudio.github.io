// The token lab (part 1 of the course). One Lab object holds a token, the server's rules and a fake clock.
// All the real work is in jwt.ts. The React component only draws a Lab and calls these methods, and the tests call the same methods.

import { decodeToken, encodeToken, crackHs256, isStrongSecret, signWithHeader, verifyJwt, type Claims, type CrackResult, type JwtHeader, type Reason } from "./jwt";
import { AUDIENCE, ISSUER, SIM_NOW } from "./consts";
import { JWKS, KID_CURRENT, KID_OLD, PUBLIC_PEM_CURRENT, PUBLIC_PEM_OLD, RS256_SAMPLE } from "./keys";

export type Policy = { algorithms: string[]; careless: boolean; requireExp: boolean; issuer: string; audience: string; leeway: number };

/** Which blocks of the lab a mission turns on. The rest stay hidden so each mission shows only what it needs. */
export type Control = "decode" | "claims" | "sign" | "policy" | "leeway" | "clock" | "crack" | "secret" | "jwks" | "publicKeySign" | "algEdit";

export type LabSeed = {
    /** How the starting token is made */
    token:
        | { kind: "hs256"; header?: JwtHeader; payload: Claims; secret?: string }
        | { kind: "none"; payload: Claims }
        | { kind: "rs256" };
    /** The secret the server checks HS256 signatures with */
    serverSecret: string;
    /** Is the player the issuer (knows the secret)? Then the "sign with" box starts with it. */
    playerKnowsSecret: boolean;
    serverKeys: "hmac" | "rsa";
    policy: Partial<Policy>;
    /** Seconds added to the start of the game clock */
    clockOffset?: number;
    controls: Control[];
    /** Start with the three parts already decoded */
    decoded: boolean;
};

export type Verdict = {
    ok: boolean;
    reason?: Reason;
    message: string;
    alg: string | null;
    role: unknown;
    payload: Claims | null;
    now: number;
    careless: boolean;
    algorithms: string[];
    leeway: number;
    keyUsed: string | null;
    token: string;
};

export const WORKSHOP_SECRET = "javiz-workshop-demo-secret-2026-0123456789";
export const DEFAULT_POLICY: Policy = { algorithms: ["HS256"], careless: false, requireExp: false, issuer: "", audience: "", leeway: 0 };

export const KEY_CHOICES = [
    { kid: KID_OLD, pem: PUBLIC_PEM_OLD },
    { kid: KID_CURRENT, pem: PUBLIC_PEM_CURRENT },
] as const;

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

export class Lab {
    seed: LabSeed;
    serverSecret: string;
    signWith: string;
    signWithPublicKey = false;
    token = "";
    headerText = "";
    payloadText = "";
    /** Set when the header or payload box does not hold valid JSON */
    jsonError: string | null = null;
    policy: Policy;
    now: number;
    decoded: boolean;
    verdicts: Verdict[] = [];
    crack: (CrackResult & { token: string; serverSecret: string }) | null = null;
    notes: string[] = [];
    flags: Record<string, boolean> = {};
    version = 0;

    constructor(seed: LabSeed) {
        this.seed = seed;
        this.serverSecret = seed.serverSecret;
        this.signWith = seed.playerKnowsSecret ? seed.serverSecret : "";
        this.policy = { ...DEFAULT_POLICY, ...seed.policy, algorithms: [...(seed.policy.algorithms ?? DEFAULT_POLICY.algorithms)] };
        this.now = SIM_NOW + (seed.clockOffset ?? 0);
        this.decoded = seed.decoded;
    }

    static async create(seed: LabSeed): Promise<Lab> {
        const lab = new Lab(seed);
        const t = seed.token;
        if (t.kind === "hs256") {
            const header: JwtHeader = { alg: "HS256", typ: "JWT", ...(t.header ?? {}) };
            lab.setToken(await signWithHeader(header, t.payload, t.secret ?? seed.serverSecret));
        } else if (t.kind === "none") {
            lab.setToken(encodeToken({ alg: "none", typ: "JWT" }, t.payload, ""));
        } else {
            lab.setToken(RS256_SAMPLE);
        }
        return lab;
    }

    private bump() {
        this.version++;
    }
    has(c: Control) {
        return this.seed.controls.includes(c);
    }
    note(text: string) {
        this.notes = [...this.notes, text].slice(-20);
    }

    // ---------- reading ----------
    get decodedToken() {
        return decodeToken(this.token);
    }
    get payload(): Claims | null {
        const d = this.decodedToken;
        return d.ok ? d.payload : null;
    }
    get header(): JwtHeader | null {
        const d = this.decodedToken;
        return d.ok ? d.header : null;
    }
    get signature(): string {
        const d = this.decodedToken;
        return d.ok ? d.signature : (this.token.split(".")[2] ?? "");
    }
    get last(): Verdict | null {
        return this.verdicts[this.verdicts.length - 1] ?? null;
    }

    // ---------- editing ----------
    /** Paste a whole token. Header and payload boxes follow. */
    setToken(token: string) {
        this.token = token.trim();
        const d = decodeToken(this.token);
        if (d.ok) {
            this.headerText = pretty(d.header);
            this.payloadText = pretty(d.payload);
            this.jsonError = null;
        } else this.jsonError = d.message;
        this.bump();
    }

    private rebuild(headerText: string, payloadText: string) {
        this.headerText = headerText;
        this.payloadText = payloadText;
        let h: unknown;
        let p: unknown;
        try {
            h = JSON.parse(headerText);
            p = JSON.parse(payloadText);
        } catch (e) {
            this.jsonError = `Not valid JSON yet: ${(e as Error).message}`;
            this.bump();
            return;
        }
        if (!h || typeof h !== "object" || Array.isArray(h) || !p || typeof p !== "object" || Array.isArray(p)) {
            this.jsonError = "The header and the payload must be JSON objects.";
            this.bump();
            return;
        }
        this.jsonError = null;
        // Editing the text re-encodes the first two parts and keeps the OLD signature, like editing a token by hand.
        this.token = encodeToken(h as JwtHeader, p as Claims, this.signature);
        this.bump();
    }
    setHeaderText(text: string) {
        this.rebuild(text, this.payloadText);
    }
    setPayloadText(text: string) {
        this.rebuild(this.headerText, text);
    }
    /** Set (or remove, with undefined) one claim in the payload. */
    setClaim(name: string, value: unknown) {
        const p = { ...(this.payload ?? {}) };
        if (value === undefined) delete p[name];
        else p[name] = value;
        this.rebuild(this.headerText, pretty(p));
    }
    setHeaderField(name: string, value: unknown) {
        const h = { ...(this.header ?? {}) };
        if (value === undefined) delete h[name];
        else h[name] = value;
        this.rebuild(pretty(h), this.payloadText);
    }
    setAlg(alg: string) {
        this.setHeaderField("alg", alg);
    }

    setSignWith(text: string, usePublicKey = false) {
        this.signWith = text;
        this.signWithPublicKey = usePublicKey;
        this.bump();
    }
    setServerSecret(secret: string) {
        this.serverSecret = secret;
        this.bump();
    }
    setPolicy(patch: Partial<Policy>) {
        this.policy = { ...this.policy, ...patch };
        this.bump();
    }
    moveClock(seconds: number) {
        this.now += seconds;
        this.bump();
    }
    resetClock() {
        this.now = SIM_NOW + (this.seed.clockOffset ?? 0);
        this.bump();
    }
    markDecoded() {
        this.decoded = true;
        this.flags.decoded = true;
        this.bump();
    }

    // ---------- the things you can do ----------
    /** Sign the header and payload as they are now. HS256 uses the "sign with" box, "none" has no signature. */
    async sign(): Promise<boolean> {
        const d = this.decodedToken;
        if (!d.ok || this.jsonError) {
            this.note("Fix the JSON first.");
            return false;
        }
        const alg = d.header.alg;
        if (alg === "none") {
            this.token = encodeToken(d.header, d.payload, "");
            this.note('Signed with alg "none": the signature part is empty.');
        } else if (alg === "HS256") {
            const key = this.signWithPublicKey ? this.publicKeyText : this.signWith;
            if (!key) {
                this.note("Type a secret to sign with.");
                return false;
            }
            this.token = await signWithHeader(d.header, d.payload, key);
            this.note(this.signWithPublicKey ? "Signed with HS256 using the server's PUBLIC key text as the secret." : "Signed with HS256.");
        } else {
            this.note(`${String(alg)} needs a private key. Nobody here has it, and that is the point.`);
            return false;
        }
        this.setToken(this.token);
        return true;
    }

    /** The server (issuer) makes a fresh token with its own secret. */
    async reissue(): Promise<void> {
        const d = this.decodedToken;
        if (!d.ok) return;
        const header = { ...d.header, alg: "HS256" };
        this.setToken(await signWithHeader(header, d.payload, this.serverSecret));
        this.note("The server signed the token with its secret.");
    }

    get publicKeyText() {
        return PUBLIC_PEM_CURRENT;
    }
    get jwks() {
        return JWKS.keys;
    }

    /** Ask the server to check the token. keyChoice: a kid from the key set, or null to let the server look it up by the kid in the header. */
    async verify(keyChoice: string | null = null): Promise<Verdict> {
        const rsa = this.seed.serverKeys === "rsa";
        const choice = keyChoice ? KEY_CHOICES.find((k) => k.kid === keyChoice) : undefined;
        // A careless server that accepts both RS256 and HS256 for the same RSA key uses the public key TEXT
        // as if it were an HMAC secret. That text is public, which is exactly the algorithm-confusion bug.
        const confusable = rsa && this.policy.algorithms.includes("HS256");
        const res = await verifyJwt(this.token, {
            algorithms: this.policy.algorithms,
            careless: this.policy.careless,
            secret: rsa ? (confusable ? PUBLIC_PEM_CURRENT : undefined) : this.serverSecret,
            publicKeyPem: rsa ? (choice ? choice.pem : PUBLIC_PEM_CURRENT) : undefined,
            jwks: rsa && !choice ? JWKS.keys : undefined,
            now: this.now,
            leeway: this.policy.leeway,
            issuer: this.policy.issuer || undefined,
            audience: this.policy.audience || undefined,
            requireExp: this.policy.requireExp,
        });
        const payload = res.ok ? res.payload : (res.payload ?? null);
        const header = res.ok ? res.header : res.header;
        const v: Verdict = {
            ok: res.ok,
            reason: res.ok ? undefined : res.reason,
            message: res.ok ? "Accepted: the signature and the claims are fine." : res.message,
            alg: header && typeof header.alg === "string" ? header.alg : null,
            role: payload ? payload.role : undefined,
            payload,
            now: this.now,
            careless: this.policy.careless,
            algorithms: [...this.policy.algorithms],
            leeway: this.policy.leeway,
            keyUsed: choice ? choice.kid : null,
            token: this.token,
        };
        this.verdicts = [...this.verdicts, v].slice(-30);
        this.bump();
        return v;
    }

    async crackNow(): Promise<void> {
        const r = await crackHs256(this.token);
        this.crack = { ...r, token: this.token, serverSecret: this.serverSecret };
        this.note(r.found !== null ? `Found the secret after ${r.tries} tries: "${r.found}"` : `Tried ${r.tries} words. No luck.`);
        this.bump();
    }

    get secretIsStrong() {
        return isStrongSecret(this.serverSecret);
    }
}

// ---------- shared seeds ----------

export const baseClaims = (extra: Claims = {}): Claims => ({ sub: "user-42", name: "Ada", role: "user", iat: SIM_NOW - 60, exp: SIM_NOW + 900, ...extra });
export const fullClaims = (extra: Claims = {}): Claims => ({ iss: ISSUER, aud: AUDIENCE, ...baseClaims(), jti: "tok-1", ...extra });

export const hmacSeed = (over: Partial<LabSeed> & Pick<LabSeed, "token" | "controls">): LabSeed => ({
    serverSecret: WORKSHOP_SECRET,
    playerKnowsSecret: true,
    serverKeys: "hmac",
    policy: {},
    decoded: true,
    ...over,
});
