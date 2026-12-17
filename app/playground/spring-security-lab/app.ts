// Turns the player's files into a model of the running Spring Boot app: the security chain, users, password encoder,
// controllers. This is the "compile and start the app" step. It reports compile errors and start-up failures in the
// words Java and Spring use, then the engine (engine.ts) runs requests against the model.

import { EncoderSpec, EncoderError, encode, validateStrength } from "./crypto-sim";
import { JavaError, parseJava, type Annotation, type ClassDecl, type Expr, type Member, type Stmt } from "./java-lite";

// ---------- model ----------
export type Access = { k: "permitAll" } | { k: "denyAll" } | { k: "authenticated" } | { k: "anonymous" } | { k: "hasRole"; roles: string[] } | { k: "hasAuthority"; auths: string[] };
export type Rule = { any: boolean; method?: string; patterns: string[]; access: Access; line: number; auto?: boolean };
export type CorsCfg = { origins: string[]; originPatterns: string[]; methods: string[]; headers: string[]; exposed: string[]; credentials: boolean; maxAge: number | null };
export type CorsSource = { mappings: { pattern: string; cfg: CorsCfg }[] };
export type FormLogin = { loginPage: string | null; processingUrl: string; defaultSuccessUrl: string; alwaysUse: boolean; failureUrl: string; permitAll: boolean };
export type JwtCfg = { claim: string | null; prefix: string | null };
export type Session = { policy: "IF_REQUIRED" | "ALWAYS" | "NEVER" | "STATELESS"; fixation: "changeSessionId" | "newSession" | "migrateSession" | "none"; maxSessions: number | null; preventsLogin: boolean };
export type Headers = { disabled: boolean; frame: "DENY" | "SAMEORIGIN" | "OFF"; csp: string | null; hsts: boolean; nosniff: boolean; cacheControl: boolean };
export type Logout = { url: string; successUrl: string; invalidate: boolean; deleteCookies: string[] };
export type Chain = {
    rules: Rule[] | null;
    formLogin: FormLogin | null;
    httpBasic: boolean;
    jwt: JwtCfg | null;
    session: Session;
    csrf: { enabled: boolean; repo: "session" | "cookie"; httpOnly: boolean; ignoring: string[] };
    cors: { on: boolean; source: CorsSource | null };
    headers: Headers;
    logout: Logout;
};
export type User = { name: string; password: string; authorities: string[]; disabled: boolean; locked: boolean };
export type Endpoint = { method: string; pattern: string; preAuthorize: string | null; params: Record<string, string>; body: string; file: string; line: number };
export type JwtProps = { issuerUri: string | null; jwkSetUri: string | null; audiences: string[] };

export type Auth0 = { name: string; authorities: string[]; anonymous: boolean; via: "session" | "form" | "basic" | "jwt" | "anonymous" };
export type Failure = { kind: "compile" | "startup"; message: string; file?: string; line?: number };

export type App = {
    failure: Failure | null;
    log: string[];
    chain: Chain;
    customChain: boolean;
    encoder: EncoderSpec;
    encoderIsDefault: boolean;
    users: User[];
    userSource: "memory" | "database" | "boot-default" | "none";
    generatedPassword: string | null;
    methodSecurity: boolean;
    endpoints: Endpoint[];
    jwt: JwtProps;
    files: string[];
};

export const GENERATED_PASSWORD = "8f2c1a7e-5d3b-4e90-a6c4-0b9d7e1f3a52";
export const ISSUER = "https://auth.example.com";

class AppFailure extends Error {
    constructor(
        public kind: Failure["kind"],
        message: string,
        public file?: string,
        public line?: number,
    ) {
        super(message);
    }
}

const compileErr = (file: string, line: number, msg: string) => new AppFailure("compile", msg, file, line);
const startupErr = (msg: string, file?: string, line?: number) => new AppFailure("startup", msg, file, line);
const factoryErr = (method: string, msg: string, file?: string, line?: number) => startupErr(`Error creating bean with name '${method}': Failed to instantiate: Factory method '${method}' threw exception with message: ${msg}`, file, line);

// ---------- helpers ----------
type Call = { name: string; args: Expr[]; line: number };

/** a.b(1).c(2) becomes root a with calls [b, c]. */
function flatten(e: Expr): { root: Expr; calls: Call[] } {
    const calls: Call[] = [];
    let cur = e;
    while (cur.k === "call" && cur.target) {
        calls.unshift({ name: cur.name, args: cur.args, line: cur.line });
        cur = cur.target;
    }
    if (cur.k === "call") {
        // bean call such as corsConfigurationSource(): treat as a root call
        return { root: cur, calls };
    }
    return { root: cur, calls };
}

const strArgs = (file: string, c: Call): string[] =>
    c.args.map((a) => {
        if (a.k !== "str") throw compileErr(file, c.line, `${c.name}(...) needs plain "text" values in this lab.`);
        return a.v;
    });

function oneStr(file: string, c: Call): string {
    const a = strArgs(file, c);
    if (a.length !== 1) throw compileErr(file, c.line, `${c.name}(...) takes exactly one text value here.`);
    return a[0];
}
function oneBool(file: string, c: Call, dflt = true): boolean {
    if (!c.args.length) return dflt;
    const a = c.args[0];
    if (a.k !== "bool") throw compileErr(file, c.line, `${c.name}(...) takes true or false.`);
    return a.v;
}

/** Ant-style path match, like Spring's PathPattern: ? * ** {var}. Case sensitive. No trailing-slash match. */
export function antMatch(pattern: string, path: string): Record<string, string> | null {
    const pSeg = pattern.split("/").filter((s, i) => !(i === 0 && s === ""));
    const xSeg = path.split("/").filter((s, i) => !(i === 0 && s === ""));
    const vars: Record<string, string> = {};
    function go(pi: number, xi: number): boolean {
        if (pi === pSeg.length) return xi === xSeg.length;
        const seg = pSeg[pi];
        if (seg === "**") {
            if (pi === pSeg.length - 1) return true;
            for (let k = xi; k <= xSeg.length; k++) if (go(pi + 1, k)) return true;
            return false;
        }
        if (xi >= xSeg.length) return false;
        const part = xSeg[xi];
        const names: string[] = [];
        const rx = new RegExp(
            "^" +
                seg
                    .replace(/[.+^$()|[\]\\]/g, "\\$&")
                    .replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_m, n: string) => {
                        names.push(n);
                        return "([^/]+)";
                    })
                    .replace(/\*/g, "[^/]*")
                    .replace(/\?/g, "[^/]") +
                "$",
        );
        const m = rx.exec(part);
        if (!m || (part === "" && seg !== "*")) return false;
        const snapshot = { ...vars };
        names.forEach((n, i) => (vars[n] = m[i + 1]));
        if (go(pi + 1, xi + 1)) return true;
        for (const k of Object.keys(vars)) delete vars[k];
        Object.assign(vars, snapshot);
        return false;
    }
    return go(0, 0) ? vars : null;
}

function checkPattern(file: string, line: number, p: string) {
    if (!p.startsWith("/") && p !== "") throw factoryErr("filterChain", `Pattern "${p}" is not a valid PathPattern: a path pattern must start with /`, file, line);
    const segs = p.split("/");
    const idx = segs.indexOf("**");
    if (idx >= 0 && idx < segs.length - 1) throw factoryErr("filterChain", `No more pattern data allowed after {*...} or ** pattern element (pattern "${p}")`, file, line);
}

// ---------- properties ----------
export function parseProperties(text: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith("#") || line.startsWith("!")) continue;
        const m = /^([^=:\s]+)\s*[=:]\s*(.*)$/.exec(line);
        if (m) out[m[1]] = m[2].trim();
    }
    return out;
}

// ---------- values the little interpreter knows ----------
type Obj = { type: string; [k: string]: unknown };
type Val = string | number | boolean | null | Val[] | Obj;
const isObj = (v: Val | undefined): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const newCors = (): CorsCfg => ({ origins: [], originPatterns: [], methods: [], headers: [], exposed: [], credentials: false, maxAge: null });

const defaultChainModel = (): Chain => ({
    rules: null,
    formLogin: null,
    httpBasic: false,
    jwt: null,
    session: { policy: "IF_REQUIRED", fixation: "changeSessionId", maxSessions: null, preventsLogin: false },
    csrf: { enabled: true, repo: "session", httpOnly: true, ignoring: [] },
    cors: { on: false, source: null },
    headers: { disabled: false, frame: "DENY", csp: null, hsts: true, nosniff: true, cacheControl: true },
    logout: { url: "/logout", successUrl: "/login?logout", invalidate: true, deleteCookies: [] },
});

export const bootDefaultChain = (): Chain => ({
    ...defaultChainModel(),
    rules: [{ any: true, patterns: [], access: { k: "authenticated" }, line: 0, auto: true }],
    formLogin: { loginPage: null, processingUrl: "/login", defaultSuccessUrl: "/", alwaysUse: false, failureUrl: "/login?error", permitAll: false },
    httpBasic: true,
});

const SUPPORTED_HTTP = "authorizeHttpRequests, formLogin, httpBasic, oauth2ResourceServer, sessionManagement, csrf, cors, headers, logout, build";

// ---------- the builder ----------
class Builder {
    log: string[] = [];
    configs: { cls: ClassDecl; file: string }[] = [];
    beanCache = new Map<string, Val>();
    encoder: EncoderSpec | null = null;
    props: Record<string, string> = {};
    methodSecurity = false;
    users: User[] | null = null;
    chain: Chain | null = null;
    jwtConverter: JwtCfg | null = null;

    constructor(private files: Record<string, string>) {}

    // ----- value evaluation -----
    findBean(name: string): { m: Extract<Member, { kind: "method" }>; file: string; cls: ClassDecl } | null {
        for (const c of this.configs) for (const m of c.cls.members) if (m.kind === "method" && m.name === name && m.annotations.some((a) => a.name === "Bean")) return { m, file: c.file, cls: c.cls };
        return null;
    }

    evalBean(name: string, file: string, line: number): Val {
        if (this.beanCache.has(name)) return this.beanCache.get(name)!;
        const b = this.findBean(name);
        if (!b) throw compileErr(file, line, `cannot find symbol: method ${name}()`);
        const v = this.runMethod(b.m, b.file, new Map());
        this.beanCache.set(name, v);
        return v;
    }

    runMethod(m: Extract<Member, { kind: "method" }>, file: string, env: Map<string, Val>): Val {
        let result: Val = null;
        let returned = false;
        if (!m.body) throw compileErr(file, m.line, `${m.name}() has no body.`);
        for (const p of m.params) {
            if (p.type === "PasswordEncoder") env.set(p.name, this.needEncoderBean(m, file));
        }
        for (const s of m.body) {
            if (s.k === "return") {
                if (s.e) result = this.eval(s.e, env, file);
                returned = true;
                break;
            }
            this.execStmt(s, env, file);
        }
        if (!returned && m.retType !== "void") throw compileErr(file, m.line, `missing return statement in ${m.name}()`);
        return result;
    }

    needEncoderBean(m: Extract<Member, { kind: "method" }>, file: string): Val {
        const bean = this.configs.flatMap((c) => c.cls.members.filter((x): x is Extract<Member, { kind: "method" }> => x.kind === "method" && x.retType === "PasswordEncoder" && x.annotations.some((a) => a.name === "Bean")).map((x) => ({ x, file: c.file })))[0];
        if (!bean) {
            throw startupErr(`Parameter ${m.params.findIndex((p) => p.type === "PasswordEncoder")} of method ${m.name} in ${file.replace(/\.java$/, "")} required a bean of type 'org.springframework.security.crypto.password.PasswordEncoder' that could not be found.`, file, m.line);
        }
        return this.evalBean(bean.x.name, bean.file, bean.x.line);
    }

    execStmt(s: Stmt, env: Map<string, Val>, file: string) {
        if (s.k === "decl") env.set(s.name, this.eval(s.e, env, file));
        else if (s.k === "expr") this.eval(s.e, env, file);
    }

    eval(e: Expr, env: Map<string, Val>, file: string): Val {
        switch (e.k) {
            case "str":
            case "num":
            case "bool":
                return e.v;
            case "null":
                return null;
            case "name":
                if (env.has(e.name)) return env.get(e.name)!;
                throw compileErr(file, e.line, `cannot find symbol: variable ${e.name}`);
            case "new":
                return this.evalNew(e.cls, e.args, e.line, env, file);
            case "call":
                return this.evalCall(e, env, file);
            case "field":
                return this.evalField(e, file);
            case "lambda":
            case "mref":
                throw compileErr(file, e.line, "A lambda is not expected here in this lab.");
        }
    }

    evalField(e: Extract<Expr, { k: "field" }>, file: string): Val {
        if (e.target.k === "name" && e.target.name === "HttpMethod") return { type: "httpMethod", name: e.name };
        if (e.target.k === "name" && e.target.name === "SessionCreationPolicy") return { type: "policy", name: e.name };
        throw compileErr(file, e.line, `cannot find symbol: ${e.name}`);
    }

    evalNew(cls: string, args: Expr[], line: number, env: Map<string, Val>, file: string): Val {
        const vals = args.map((a) => this.eval(a, env, file));
        switch (cls) {
            case "BCryptPasswordEncoder": {
                const strength = typeof vals[0] === "number" ? vals[0] : 10;
                const bad = validateStrength(strength);
                if (bad) throw factoryErr("passwordEncoder", `${bad}`, file, line);
                return { type: "encoder", spec: { kind: "bcrypt", strength } };
            }
            case "DelegatingPasswordEncoder":
                throw compileErr(file, line, "new DelegatingPasswordEncoder(...) is not supported in this lab. Use PasswordEncoderFactories.createDelegatingPasswordEncoder().");
            case "InMemoryUserDetailsManager": {
                const users: User[] = [];
                const add = (v: Val) => {
                    if (Array.isArray(v)) v.forEach(add);
                    else if (isObj(v) && v.type === "user") users.push(v.user as User);
                    else throw compileErr(file, line, "InMemoryUserDetailsManager(...) takes UserDetails values.");
                };
                vals.forEach(add);
                return { type: "manager", users };
            }
            case "CorsConfiguration":
                return { type: "corsConfig", cfg: newCors() };
            case "UrlBasedCorsConfigurationSource":
                return { type: "corsSource", mappings: [] };
            case "JwtGrantedAuthoritiesConverter":
                return { type: "grantedConv", claim: null, prefix: null };
            case "JwtAuthenticationConverter":
                return { type: "jwtConv", conv: null };
            case "CookieCsrfTokenRepository":
                return { type: "csrfRepo", kind: "cookie", httpOnly: true };
            case "HttpSessionCsrfTokenRepository":
                return { type: "csrfRepo", kind: "session", httpOnly: true };
            case "CsrfTokenRequestAttributeHandler":
            case "XorCsrfTokenRequestAttributeHandler":
            case "SpaCsrfTokenRequestHandler":
                return { type: "csrfHandler" };
            case "StandardPasswordEncoder":
                throw compileErr(file, line, "StandardPasswordEncoder (SHA-256) is deprecated and not supported in this lab. Use BCryptPasswordEncoder.");
        }
        throw compileErr(file, line, `cannot find symbol: class ${cls}. This lab does not know it, or it needs an import.`);
    }

    evalCall(e: Extract<Expr, { k: "call" }>, env: Map<string, Val>, file: string): Val {
        const { name, args, line } = e;
        if (!e.target) return this.evalBean(name, file, line);
        // static factories and fluent builders
        if (e.target.k === "name" && !env.has(e.target.name)) {
            const cls = e.target.name;
            const vals = () => args.map((a) => this.eval(a, env, file));
            if (cls === "PasswordEncoderFactories" && name === "createDelegatingPasswordEncoder") return { type: "encoder", spec: { kind: "delegating", strength: 10 } };
            if (cls === "NoOpPasswordEncoder" && name === "getInstance") return { type: "encoder", spec: { kind: "noop", strength: 0 } };
            if (cls === "Argon2PasswordEncoder" && name.startsWith("defaultsForSpringSecurity")) return { type: "encoder", spec: { kind: "argon2", strength: 0 } };
            if (cls === "Pbkdf2PasswordEncoder" && name.startsWith("defaultsForSpringSecurity")) return { type: "encoder", spec: { kind: "pbkdf2", strength: 0 } };
            if (cls === "SCryptPasswordEncoder" && name.startsWith("defaultsForSpringSecurity")) return { type: "encoder", spec: { kind: "scrypt", strength: 0 } };
            if (cls === "User" && (name === "withUsername" || name === "builder" || name === "withDefaultPasswordEncoder")) {
                if (name === "withDefaultPasswordEncoder") this.log.push("WARN  User.withDefaultPasswordEncoder() is deprecated and unsafe for production.");
                const b: Obj = { type: "userBuilder", username: "", password: "", authorities: [] as string[], disabled: false, locked: false, delegating: name === "withDefaultPasswordEncoder" };
                if (name === "withUsername") b.username = String(vals()[0]);
                return b;
            }
            if (cls === "CookieCsrfTokenRepository" && name === "withHttpOnlyFalse") return { type: "csrfRepo", kind: "cookie", httpOnly: false };
            if (cls === "List" && name === "of") return vals().flat() as Val[];
            if (cls === "Arrays" && name === "asList") return vals().flat() as Val[];
            if (cls === "Collections" && name === "singletonList") return vals() as Val[];
            if (cls === "Customizer" && name === "withDefaults") return { type: "customizer" };
            if (cls === "PasswordEncoderFactories" || cls === "User") throw compileErr(file, line, `cannot find symbol: method ${name}() in ${cls}`);
            throw compileErr(file, line, `cannot find symbol: ${cls}.${name}(). This lab does not know it.`);
        }
        const target = this.eval(e.target, env, file);
        const vals = args.map((a) => this.eval(a, env, file));
        if (!isObj(target)) throw compileErr(file, line, `cannot call ${name}() on this value.`);
        switch (target.type) {
            case "encoder":
                if (name === "encode") return encodeWith(target.spec as EncoderSpec, String(vals[0]));
                break;
            case "userBuilder":
                return this.userBuilderCall(target, name, vals, file, line);
            case "manager":
                if (name === "createUser") {
                    const u = vals[0];
                    if (isObj(u) && u.type === "user") (target.users as User[]).push(u.user as User);
                    return null;
                }
                break;
            case "corsConfig": {
                const cfg = target.cfg as CorsCfg;
                const list = () => (Array.isArray(vals[0]) ? vals[0].map(String) : []);
                if (name === "setAllowedOrigins") {
                    cfg.origins = list();
                    return null;
                }
                if (name === "setAllowedOriginPatterns") {
                    cfg.originPatterns = list();
                    return null;
                }
                if (name === "setAllowedMethods") {
                    cfg.methods = list().map((s) => s.toUpperCase());
                    return null;
                }
                if (name === "setAllowedHeaders") {
                    cfg.headers = list();
                    return null;
                }
                if (name === "setExposedHeaders") {
                    cfg.exposed = list();
                    return null;
                }
                if (name === "setAllowCredentials") {
                    cfg.credentials = vals[0] === true;
                    return null;
                }
                if (name === "setMaxAge") {
                    cfg.maxAge = typeof vals[0] === "number" ? vals[0] : null;
                    return null;
                }
                break;
            }
            case "corsSource":
                if (name === "registerCorsConfiguration") {
                    const c = vals[1];
                    if (!isObj(c) || c.type !== "corsConfig") throw compileErr(file, line, "registerCorsConfiguration(path, config) needs a CorsConfiguration.");
                    (target.mappings as CorsSource["mappings"]).push({ pattern: String(vals[0]), cfg: c.cfg as CorsCfg });
                    return null;
                }
                break;
            case "grantedConv":
                if (name === "setAuthoritiesClaimName") {
                    target.claim = String(vals[0]);
                    return null;
                }
                if (name === "setAuthorityPrefix") {
                    target.prefix = String(vals[0]);
                    return null;
                }
                break;
            case "jwtConv":
                if (name === "setJwtGrantedAuthoritiesConverter") {
                    target.conv = vals[0];
                    return null;
                }
                break;
        }
        throw compileErr(file, line, `cannot find symbol: method ${name}() in ${target.type === "encoder" ? "PasswordEncoder" : String(target.type)}`);
    }

    userBuilderCall(b: Obj, name: string, vals: Val[], file: string, line: number): Val {
        const strs = vals.flat().map(String);
        switch (name) {
            case "username":
                b.username = strs[0];
                return b;
            case "password":
                b.password = b.delegating ? encode({ kind: "delegating", strength: 10 }, strs[0]) : strs[0];
                return b;
            case "roles":
                for (const r of strs) if (r.startsWith("ROLE_")) throw factoryErr("users", `${r} cannot start with ROLE_ (it is automatically added)`, file, line);
                b.authorities = strs.map((r) => `ROLE_${r}`);
                return b;
            case "authorities":
                b.authorities = strs;
                return b;
            case "disabled":
                b.disabled = vals[0] === true;
                return b;
            case "accountLocked":
                b.locked = vals[0] === true;
                return b;
            case "accountExpired":
            case "credentialsExpired":
                return b;
            case "build": {
                if (!b.username) throw factoryErr("users", "username cannot be empty", file, line);
                if (!b.password) throw factoryErr("users", "password cannot be empty", file, line);
                return { type: "user", user: { name: String(b.username), password: String(b.password), authorities: b.authorities as string[], disabled: !!b.disabled, locked: !!b.locked } };
            }
        }
        throw compileErr(file, line, `cannot find symbol: method ${name}() in User.UserBuilder`);
    }

    // ----- the security filter chain -----
    customizer(file: string, arg: Expr | undefined, what: string): { mode: "defaults" | "disable" | "calls"; calls: Call[]; param?: string } {
        if (!arg) throw compileErr(file, 0, `${what}() needs an argument: Customizer.withDefaults() or a lambda such as (x) -> x...`);
        if (arg.k === "mref") {
            if (arg.name === "disable") return { mode: "disable", calls: [] };
            throw compileErr(file, arg.line, `The method reference ${arg.target}::${arg.name} is not supported. Use AbstractHttpConfigurer::disable or a lambda.`);
        }
        if (arg.k === "call" && arg.target?.k === "name" && arg.target.name === "Customizer" && arg.name === "withDefaults") return { mode: "defaults", calls: [] };
        if (arg.k === "lambda") {
            if (arg.params.length !== 1) throw compileErr(file, arg.line, `${what}(...) takes a lambda with one parameter.`);
            const param = arg.params[0];
            const chains: Expr[] = Array.isArray(arg.body) ? arg.body.flatMap((s) => (s.k === "expr" ? [s.e] : s.k === "return" && s.e ? [s.e] : [])) : [arg.body];
            const calls: Call[] = [];
            for (const c of chains) {
                const f = flatten(c);
                if (f.root.k !== "name" || f.root.name !== param) {
                    throw compileErr(file, arg.line, `cannot find symbol: the lambda parameter is "${param}" but the chain does not start with it.`);
                }
                calls.push(...f.calls);
            }
            if (calls.length === 1 && calls[0].name === "disable" && !calls[0].args.length) return { mode: "disable", calls, param };
            return { mode: "calls", calls, param };
        }
        throw compileErr(file, arg.line, `${what}(...) takes Customizer.withDefaults() or a lambda in this lab.`);
    }

    buildChain(m: Extract<Member, { kind: "method" }>, file: string): Chain {
        const http = m.params.find((p) => p.type === "HttpSecurity");
        if (!http) throw compileErr(file, m.line, "cannot find symbol: HttpSecurity. The filterChain method needs a parameter: HttpSecurity http.");
        const chain = defaultChainModel();
        const env = new Map<string, Val>();
        let returned = false;
        let built = false;
        const directives: Call[] = [];
        for (const s of m.body ?? []) {
            if (s.k === "decl") {
                this.execStmt(s, env, file);
                continue;
            }
            const e = s.e;
            if (!e) continue;
            const f = flatten(e);
            if (f.root.k !== "name" || f.root.name !== http.name) throw compileErr(file, s.line, `This statement must start with "${http.name}" (the HttpSecurity parameter).`);
            for (const c of f.calls) {
                if (built) throw compileErr(file, c.line, `Nothing can come after build().`);
                if (c.name === "build") built = true;
                else directives.push(c);
            }
            if (s.k === "return") {
                returned = true;
                if (!built) throw compileErr(file, s.line, "incompatible types: HttpSecurity cannot be converted to SecurityFilterChain. End the chain with .build().");
                break;
            }
        }
        if (!returned) throw compileErr(file, m.line, `missing return statement. End ${m.name}() with: return http.build();`);

        for (const c of directives) this.applyDirective(chain, c, file);
        // permitAll() on formLogin and logout adds rules at the front
        if (chain.rules) {
            const front: Rule[] = [];
            const fl = chain.formLogin;
            if (fl?.permitAll) {
                for (const p of [fl.loginPage ?? "/login", fl.processingUrl, fl.failureUrl.split("?")[0]]) front.push({ any: false, patterns: [p], access: { k: "permitAll" }, line: 0, auto: true });
            }
            if (chain.logout.url && this.logoutPermit) front.push({ any: false, patterns: [chain.logout.url, chain.logout.successUrl.split("?")[0]], access: { k: "permitAll" }, line: 0, auto: true });
            chain.rules = [...front, ...chain.rules];
        }
        return chain;
    }
    logoutPermit = false;

    applyDirective(chain: Chain, c: Call, file: string) {
        const arg = c.args[0];
        switch (c.name) {
            case "authorizeHttpRequests":
                return this.applyAuthorize(chain, c, file);
            case "authorizeRequests":
                throw compileErr(file, c.line, "authorizeRequests() is deprecated (since 5.8) and removed in Spring Security 7. This lab only accepts authorizeHttpRequests(...).");
            case "and":
                throw compileErr(file, c.line, "and() belongs to the old chained style. This lab only accepts the lambda style: each section takes its own lambda, e.g. http.csrf(csrf -> ...).");
            case "formLogin": {
                const z = this.customizer(file, arg, "formLogin");
                const fl: FormLogin = { loginPage: null, processingUrl: "/login", defaultSuccessUrl: "/", alwaysUse: false, failureUrl: "/login?error", permitAll: false };
                if (z.mode === "disable") {
                    chain.formLogin = null;
                    return;
                }
                let processing: string | null = null;
                let failure: string | null = null;
                for (const k of z.calls) {
                    if (k.name === "loginPage") fl.loginPage = oneStr(file, k);
                    else if (k.name === "loginProcessingUrl") processing = oneStr(file, k);
                    else if (k.name === "defaultSuccessUrl") {
                        fl.defaultSuccessUrl = String((k.args[0] as { v?: string })?.v ?? "/");
                        fl.alwaysUse = k.args[1]?.k === "bool" && k.args[1].v;
                    } else if (k.name === "failureUrl") failure = oneStr(file, k);
                    else if (k.name === "permitAll") fl.permitAll = oneBool(file, k);
                    else if (k.name === "usernameParameter" || k.name === "passwordParameter") continue;
                    else throw compileErr(file, k.line, `formLogin: ${k.name}() is outside what this lab understands. Supported: loginPage, loginProcessingUrl, defaultSuccessUrl, failureUrl, permitAll.`);
                }
                fl.processingUrl = processing ?? fl.loginPage ?? "/login";
                fl.failureUrl = failure ?? `${fl.loginPage ?? "/login"}?error`;
                chain.formLogin = fl;
                return;
            }
            case "httpBasic": {
                const z = this.customizer(file, arg, "httpBasic");
                chain.httpBasic = z.mode !== "disable";
                for (const k of z.calls) if (k.name !== "realmName" && k.name !== "disable") throw compileErr(file, k.line, `httpBasic: ${k.name}() is outside what this lab understands. Supported: realmName.`);
                return;
            }
            case "oauth2ResourceServer": {
                const z = this.customizer(file, arg, "oauth2ResourceServer");
                if (z.mode === "disable") return;
                let jwt: JwtCfg | null = null;
                for (const k of z.calls) {
                    if (k.name === "jwt") {
                        const jz = this.customizer(file, k.args[0], "jwt");
                        jwt = { claim: null, prefix: null };
                        for (const jk of jz.calls) {
                            if (jk.name === "jwtAuthenticationConverter") {
                                const v = this.eval(jk.args[0], new Map(), file);
                                if (!isObj(v) || v.type !== "jwtConv") throw compileErr(file, jk.line, "jwtAuthenticationConverter(...) needs a JwtAuthenticationConverter bean method.");
                                const gc = v.conv as Val;
                                if (isObj(gc) && gc.type === "grantedConv") jwt = { claim: (gc.claim as string | null) ?? null, prefix: (gc.prefix as string | null) ?? null };
                            } else throw compileErr(file, jk.line, `jwt: ${jk.name}() is outside what this lab understands. Supported: jwtAuthenticationConverter. Put issuer-uri and audiences in application.properties.`);
                        }
                    } else if (k.name === "opaqueToken") throw compileErr(file, k.line, "Opaque tokens are not simulated in this lab. Use jwt(...).");
                    else throw compileErr(file, k.line, `oauth2ResourceServer: ${k.name}() is outside what this lab understands. Supported: jwt.`);
                }
                chain.jwt = jwt;
                return;
            }
            case "sessionManagement": {
                const z = this.customizer(file, arg, "sessionManagement");
                for (const k of z.calls) {
                    if (k.name === "sessionCreationPolicy") {
                        const v = this.eval(k.args[0], new Map(), file);
                        if (!isObj(v) || v.type !== "policy") throw compileErr(file, k.line, "sessionCreationPolicy(...) takes SessionCreationPolicy.STATELESS, IF_REQUIRED, ALWAYS or NEVER.");
                        const nm = String(v.name);
                        if (!["STATELESS", "IF_REQUIRED", "ALWAYS", "NEVER"].includes(nm)) throw compileErr(file, k.line, `cannot find symbol: SessionCreationPolicy.${nm}`);
                        chain.session.policy = nm as Session["policy"];
                    } else if (k.name === "sessionFixation") {
                        const fz = this.customizer(file, k.args[0], "sessionFixation");
                        for (const fk of fz.calls) {
                            if (["none", "newSession", "migrateSession", "changeSessionId"].includes(fk.name)) chain.session.fixation = fk.name as Session["fixation"];
                            else throw compileErr(file, fk.line, `sessionFixation: ${fk.name}() is not a strategy. Use none(), newSession(), migrateSession() or changeSessionId().`);
                        }
                    } else if (k.name === "maximumSessions" || k.name === "maxSessionsPreventsLogin") {
                        this.concurrency(chain, [k], file);
                    } else if (k.name === "sessionConcurrency") {
                        const cz = this.customizer(file, k.args[0], "sessionConcurrency");
                        this.concurrency(chain, cz.calls, file);
                    } else throw compileErr(file, k.line, `sessionManagement: ${k.name}() is outside what this lab understands. Supported: sessionCreationPolicy, sessionFixation, sessionConcurrency, maximumSessions.`);
                }
                return;
            }
            case "csrf": {
                const z = this.customizer(file, arg, "csrf");
                if (z.mode === "disable") {
                    chain.csrf.enabled = false;
                    return;
                }
                for (const k of z.calls) {
                    if (k.name === "disable") chain.csrf.enabled = false;
                    else if (k.name === "csrfTokenRepository") {
                        const v = this.eval(k.args[0], new Map(), file);
                        if (!isObj(v) || v.type !== "csrfRepo") throw compileErr(file, k.line, "csrfTokenRepository(...) takes CookieCsrfTokenRepository.withHttpOnlyFalse() or new HttpSessionCsrfTokenRepository().");
                        chain.csrf.repo = v.kind as "session" | "cookie";
                        chain.csrf.httpOnly = v.httpOnly !== false;
                    } else if (k.name === "ignoringRequestMatchers") {
                        const ps = strArgs(file, k);
                        ps.forEach((p) => checkPattern(file, k.line, p));
                        chain.csrf.ignoring.push(...ps);
                    } else if (k.name === "csrfTokenRequestHandler") this.eval(k.args[0], new Map(), file);
                    else throw compileErr(file, k.line, `csrf: ${k.name}() is outside what this lab understands. Supported: disable, csrfTokenRepository, ignoringRequestMatchers, csrfTokenRequestHandler.`);
                }
                return;
            }
            case "cors": {
                const z = this.customizer(file, arg, "cors");
                if (z.mode === "disable") {
                    chain.cors = { on: false, source: null };
                    return;
                }
                chain.cors = { on: true, source: null };
                for (const k of z.calls) {
                    if (k.name === "configurationSource") {
                        const v = this.eval(k.args[0], new Map(), file);
                        if (!isObj(v) || v.type !== "corsSource") throw compileErr(file, k.line, "configurationSource(...) needs a CorsConfigurationSource (UrlBasedCorsConfigurationSource).");
                        chain.cors.source = { mappings: v.mappings as CorsSource["mappings"] };
                    } else throw compileErr(file, k.line, `cors: ${k.name}() is outside what this lab understands. Supported: configurationSource, disable.`);
                }
                if (!chain.cors.source) chain.cors.source = this.autoCorsSource();
                return;
            }
            case "headers": {
                const z = this.customizer(file, arg, "headers");
                if (z.mode === "disable") {
                    chain.headers.disabled = true;
                    return;
                }
                for (const k of z.calls) this.applyHeader(chain, k, file);
                return;
            }
            case "logout": {
                const z = this.customizer(file, arg, "logout");
                for (const k of z.calls) {
                    if (k.name === "logoutUrl") chain.logout.url = oneStr(file, k);
                    else if (k.name === "logoutSuccessUrl") chain.logout.successUrl = oneStr(file, k);
                    else if (k.name === "invalidateHttpSession") chain.logout.invalidate = oneBool(file, k);
                    else if (k.name === "deleteCookies") chain.logout.deleteCookies.push(...strArgs(file, k));
                    else if (k.name === "permitAll") this.logoutPermit = oneBool(file, k);
                    else if (k.name === "clearAuthentication") continue;
                    else throw compileErr(file, k.line, `logout: ${k.name}() is outside what this lab understands. Supported: logoutUrl, logoutSuccessUrl, invalidateHttpSession, deleteCookies, permitAll.`);
                }
                return;
            }
            case "securityMatcher":
            case "securityMatchers":
                throw compileErr(file, c.line, "This lab runs one SecurityFilterChain for the whole app. securityMatcher(...) is not supported.");
            case "exceptionHandling":
            case "requiresChannel":
            case "rememberMe":
            case "anonymous":
            case "x509":
            case "oauth2Login":
            case "saml2Login":
            case "requestCache":
            case "securityContext":
            case "servletApi":
            case "passwordManagement":
                throw compileErr(file, c.line, `http.${c.name}(...) is real Spring Security, but this lab does not simulate it. Supported: ${SUPPORTED_HTTP}.`);
        }
        throw compileErr(file, c.line, `cannot find symbol: method ${c.name}() in HttpSecurity. Supported here: ${SUPPORTED_HTTP}.`);
    }

    concurrency(chain: Chain, calls: Call[], file: string) {
        for (const k of calls) {
            if (k.name === "maximumSessions") {
                const a = k.args[0];
                if (!a || a.k !== "num") throw compileErr(file, k.line, "maximumSessions(...) takes a number, for example maximumSessions(1).");
                chain.session.maxSessions = a.v;
            } else if (k.name === "maxSessionsPreventsLogin") chain.session.preventsLogin = oneBool(file, k);
            else throw compileErr(file, k.line, `${k.name}() is outside what this lab understands. Supported: maximumSessions, maxSessionsPreventsLogin.`);
        }
    }

    autoCorsSource(): CorsSource | null {
        // Spring Security uses a CorsConfigurationSource bean when exactly one exists
        const beans = this.configs.flatMap((c) => c.cls.members.filter((m): m is Extract<Member, { kind: "method" }> => m.kind === "method" && m.annotations.some((a) => a.name === "Bean") && /CorsConfigurationSource$/.test(m.retType)).map((m) => ({ m, file: c.file })));
        if (!beans.length) {
            return null;
        }
        const v = this.evalBean(beans[0].m.name, beans[0].file, beans[0].m.line);
        return isObj(v) && v.type === "corsSource" ? { mappings: v.mappings as CorsSource["mappings"] } : null;
    }

    applyHeader(chain: Chain, k: Call, file: string) {
        switch (k.name) {
            case "frameOptions": {
                const z = this.customizer(file, k.args[0], "frameOptions");
                if (z.mode === "disable") chain.headers.frame = "OFF";
                for (const fk of z.calls) {
                    if (fk.name === "sameOrigin") chain.headers.frame = "SAMEORIGIN";
                    else if (fk.name === "deny") chain.headers.frame = "DENY";
                    else if (fk.name === "disable") chain.headers.frame = "OFF";
                    else throw compileErr(file, fk.line, `frameOptions: ${fk.name}() is not supported. Use deny(), sameOrigin() or disable().`);
                }
                return;
            }
            case "contentSecurityPolicy": {
                const z = this.customizer(file, k.args[0], "contentSecurityPolicy");
                for (const ck of z.calls) {
                    if (ck.name === "policyDirectives") chain.headers.csp = oneStr(file, ck);
                    else throw compileErr(file, ck.line, `contentSecurityPolicy: ${ck.name}() is not supported. Use policyDirectives("...").`);
                }
                return;
            }
            case "httpStrictTransportSecurity": {
                const z = this.customizer(file, k.args[0], "httpStrictTransportSecurity");
                chain.headers.hsts = z.mode !== "disable";
                return;
            }
            case "contentTypeOptions": {
                const z = this.customizer(file, k.args[0], "contentTypeOptions");
                chain.headers.nosniff = z.mode !== "disable";
                return;
            }
            case "cacheControl": {
                const z = this.customizer(file, k.args[0], "cacheControl");
                chain.headers.cacheControl = z.mode !== "disable";
                return;
            }
            case "disable":
                chain.headers.disabled = true;
                return;
        }
        throw compileErr(file, k.line, `headers: ${k.name}() is outside what this lab understands. Supported: frameOptions, contentSecurityPolicy, httpStrictTransportSecurity, contentTypeOptions, cacheControl.`);
    }

    applyAuthorize(chain: Chain, c: Call, file: string) {
        const z = this.customizer(file, c.args[0], "authorizeHttpRequests");
        if (z.mode === "defaults") throw compileErr(file, c.line, "authorizeHttpRequests(Customizer.withDefaults()) does nothing useful. Pass a lambda with your rules.");
        const rules: Rule[] = [];
        let pending: { any: boolean; method?: string; patterns: string[]; line: number; text: string } | null = null;
        let sawAny = false;
        for (const k of z.calls) {
            if (k.name === "requestMatchers" || k.name === "anyRequest") {
                if (pending) throw factoryErr("filterChain", `An incomplete mapping was found for ${pending.text}. Try completing it with something like requestUrls().<something>.hasRole('USER')`, file, k.line);
                if (sawAny) throw factoryErr("filterChain", k.name === "anyRequest" ? "Can't configure anyRequest after itself" : `Can't configure requestMatchers after anyRequest`, file, k.line);
                if (k.name === "anyRequest") {
                    pending = { any: true, patterns: [], line: k.line, text: "[any request]" };
                } else {
                    let method: string | undefined;
                    const patterns: string[] = [];
                    for (const a of k.args) {
                        if (a.k === "str") patterns.push(a.v);
                        else {
                            const v = this.eval(a, new Map(), file);
                            if (isObj(v) && v.type === "httpMethod") method = String(v.name).toUpperCase();
                            else throw compileErr(file, k.line, "requestMatchers(...) takes \"/paths\" and optionally an HttpMethod first, for example requestMatchers(HttpMethod.GET, \"/orders/**\").");
                        }
                    }
                    if (!patterns.length && !method) throw compileErr(file, k.line, 'requestMatchers() needs at least one "/path" or an HttpMethod.');
                    if (!patterns.length) patterns.push("/**");
                    patterns.forEach((p) => checkPattern(file, k.line, p));
                    pending = { any: false, method, patterns, line: k.line, text: `[${method ? method + " " : ""}${patterns.join(", ")}]` };
                }
                continue;
            }
            if (["antMatchers", "mvcMatchers", "regexMatchers"].includes(k.name)) {
                throw compileErr(file, k.line, `cannot find symbol: method ${k.name}(String...). ${k.name} was removed in Spring Security 6. Use requestMatchers(...) instead.`);
            }
            if (!pending) {
                throw compileErr(file, k.line, `cannot find symbol: method ${k.name}() here. Start a rule with requestMatchers("/path") or anyRequest(), then say who may enter, for example .hasRole("ADMIN").`);
            }
            const access = this.accessOf(k, file);
            if (!access) throw compileErr(file, k.line, `authorizeHttpRequests: ${k.name}() is outside what this lab understands. Supported: permitAll, denyAll, authenticated, anonymous, hasRole, hasAnyRole, hasAuthority, hasAnyAuthority.`);
            rules.push({ any: pending.any, method: pending.method, patterns: pending.patterns, access, line: pending.line });
            if (pending.any) sawAny = true;
            pending = null;
        }
        if (pending) throw factoryErr("filterChain", `An incomplete mapping was found for ${pending.text}. Try completing it with something like requestUrls().<something>.hasRole('USER')`, file, pending.line);
        chain.rules = rules;
    }

    accessOf(k: Call, file: string): Access | null {
        const roleCheck = (r: string) => {
            if (r.startsWith("ROLE_")) throw factoryErr("filterChain", `${r} should not start with ROLE_ since ROLE_ is automatically prepended when using hasRole. Consider using hasAuthority instead.`, file, k.line);
        };
        switch (k.name) {
            case "permitAll":
                return { k: "permitAll" };
            case "denyAll":
                return { k: "denyAll" };
            case "authenticated":
                return { k: "authenticated" };
            case "anonymous":
                return { k: "anonymous" };
            case "hasRole": {
                const r = strArgs(file, k);
                if (r.length !== 1) throw compileErr(file, k.line, 'hasRole(...) takes one role. For several, use hasAnyRole("A", "B").');
                roleCheck(r[0]);
                return { k: "hasRole", roles: r };
            }
            case "hasAnyRole": {
                const r = strArgs(file, k);
                if (!r.length) throw compileErr(file, k.line, "hasAnyRole() needs at least one role.");
                r.forEach(roleCheck);
                return { k: "hasRole", roles: r };
            }
            case "hasAuthority": {
                const r = strArgs(file, k);
                if (r.length !== 1) throw compileErr(file, k.line, 'hasAuthority(...) takes one authority. For several, use hasAnyAuthority("a", "b").');
                return { k: "hasAuthority", auths: r };
            }
            case "hasAnyAuthority": {
                const r = strArgs(file, k);
                if (!r.length) throw compileErr(file, k.line, "hasAnyAuthority() needs at least one authority.");
                return { k: "hasAuthority", auths: r };
            }
            case "access":
                throw compileErr(file, k.line, "access(...) with an expression is real Spring Security, but this lab does not simulate it. Use hasRole, hasAuthority, authenticated, permitAll or denyAll.");
        }
        return null;
    }
}

function encodeWith(spec: EncoderSpec, raw: string): string {
    return encode(spec, raw);
}

// ---------- controllers ----------
function annoArg(a: Annotation | undefined, names: string[] = ["value", "path"]): string | null {
    if (!a) return null;
    const x = a.args.find((g) => !g.name || names.includes(g.name));
    if (!x) return "";
    return x.value.k === "str" ? x.value.v : null;
}

function collectEndpoints(file: string, cls: ClassDecl): Endpoint[] {
    if (!cls.annotations.some((a) => a.name === "RestController" || a.name === "Controller")) return [];
    const base = annoArg(cls.annotations.find((a) => a.name === "RequestMapping")) ?? "";
    const classPre = cls.annotations.find((a) => a.name === "PreAuthorize");
    const out: Endpoint[] = [];
    const MAP: Record<string, string> = { GetMapping: "GET", PostMapping: "POST", PutMapping: "PUT", DeleteMapping: "DELETE", PatchMapping: "PATCH" };
    for (const m of cls.members) {
        if (m.kind !== "method") continue;
        const map = m.annotations.find((a) => MAP[a.name]);
        if (!map) continue;
        const sub = annoArg(map) ?? "";
        const pre = m.annotations.find((a) => a.name === "PreAuthorize") ?? classPre;
        const params: Record<string, string> = {};
        for (const p of m.params) {
            const pv = p.annotations.find((a) => a.name === "PathVariable");
            if (pv) params[p.name] = annoArg(pv, ["value", "name"]) || p.name;
        }
        const ret = /return\s+"((?:[^"\\]|\\.)*)"/.exec(m.bodyText);
        const pattern = (base + sub).replace(/\/+/g, "/") || "/";
        out.push({ method: MAP[map.name], pattern, preAuthorize: pre ? annoArg(pre) : null, params, body: ret ? ret[1].replace(/\\"/g, '"') : "OK", file, line: m.line });
    }
    return out;
}

// ---------- the whole app ----------
export type Files = Record<string, string>;

export function buildApp(files: Files): App {
    const b = new Builder(files);
    const app: App = {
        failure: null,
        log: b.log,
        chain: bootDefaultChain(),
        customChain: false,
        encoder: { kind: "delegating", strength: 10 },
        encoderIsDefault: true,
        users: [],
        userSource: "none",
        generatedPassword: null,
        methodSecurity: false,
        endpoints: [],
        jwt: { issuerUri: null, jwkSetUri: null, audiences: [] },
        files: Object.keys(files),
    };
    try {
        run(b, files, app);
    } catch (e) {
        if (e instanceof AppFailure) app.failure = { kind: e.kind, message: e.message, file: e.file, line: e.line };
        else if (e instanceof JavaError) app.failure = { kind: "compile", message: e.message, file: e.file, line: e.line };
        else if (e instanceof EncoderError) app.failure = { kind: "startup", message: e.message };
        else throw e;
    }
    return app;
}

function run(b: Builder, files: Files, app: App) {
    // 1. read the .java files (this is the compile step)
    const classes: { cls: ClassDecl; file: string }[] = [];
    for (const [name, text] of Object.entries(files)) {
        if (!name.endsWith(".java")) continue;
        const jf = parseJava(text, name);
        for (const cls of jf.classes) classes.push({ cls, file: name });
    }
    const propFile = files["application.properties"];
    b.props = propFile ? parseProperties(propFile) : {};

    // 2. configuration classes
    for (const { cls, file } of classes) {
        if (cls.extendsName === "WebSecurityConfigurerAdapter") {
            throw compileErr(file, cls.line, "cannot find symbol: class WebSecurityConfigurerAdapter. It was removed in Spring Security 6. Declare a SecurityFilterChain @Bean instead (see the cheat sheet).");
        }
        const hasBeans = cls.members.some((m) => m.kind === "method" && m.annotations.some((a) => a.name === "Bean"));
        if (!hasBeans && !cls.annotations.some((a) => a.name === "EnableMethodSecurity" || a.name === "EnableGlobalMethodSecurity")) continue;
        if (!cls.annotations.some((a) => a.name === "Configuration")) {
            continue;
        }
        b.configs.push({ cls, file });
        if (cls.annotations.some((a) => a.name === "EnableMethodSecurity")) app.methodSecurity = true;
        if (cls.annotations.some((a) => a.name === "EnableGlobalMethodSecurity")) {
            app.methodSecurity = true;
            b.log.push("WARN  @EnableGlobalMethodSecurity is deprecated. Use @EnableMethodSecurity.");
        }
    }

    // 3. controllers
    for (const { cls, file } of classes) app.endpoints.push(...collectEndpoints(file, cls));

    // 4. beans: password encoder first (users may need it), then users, then the chain
    const beanMethods = b.configs.flatMap((c) => c.cls.members.filter((m): m is Extract<Member, { kind: "method" }> => m.kind === "method" && m.annotations.some((a) => a.name === "Bean")).map((m) => ({ m, file: c.file })));
    const chains = beanMethods.filter((x) => x.m.retType === "SecurityFilterChain");
    if (chains.length > 1) throw startupErr("This lab runs one SecurityFilterChain bean. Remove the extra ones.", chains[1].file, chains[1].m.line);
    for (const x of beanMethods) {
        if (x.m.retType === "PasswordEncoder") {
            const v = b.evalBean(x.m.name, x.file, x.m.line);
            if (isObj(v) && v.type === "encoder") {
                app.encoder = v.spec as EncoderSpec;
                app.encoderIsDefault = false;
            } else throw compileErr(x.file, x.m.line, `${x.m.name}() must return a PasswordEncoder, for example new BCryptPasswordEncoder().`);
        }
    }
    let userBeanSeen = false;
    for (const x of beanMethods) {
        if (["UserDetailsService", "InMemoryUserDetailsManager", "UserDetailsManager"].includes(x.m.retType)) {
            const v = b.evalBean(x.m.name, x.file, x.m.line);
            if (isObj(v) && v.type === "manager") {
                app.users = v.users as User[];
                app.userSource = "memory";
                userBeanSeen = true;
            } else throw compileErr(x.file, x.m.line, `${x.m.name}() must return new InMemoryUserDetailsManager(...).`);
        }
    }
    // a @Service/@Component implementing UserDetailsService is the database-backed user source
    const dbSvc = classes.find((c) => c.cls.implementsList.includes("UserDetailsService") && c.cls.annotations.some((a) => a.name === "Service" || a.name === "Component"));
    if (dbSvc && !userBeanSeen) {
        const sql = files["data.sql"] ?? "";
        const users: User[] = [];
        const rx = /INSERT\s+INTO\s+users\s*\([^)]*\)\s*VALUES\s*\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*\)/gi;
        let m: RegExpExecArray | null;
        while ((m = rx.exec(sql))) users.push({ name: m[1], password: m[2], authorities: m[3].split(",").map((r) => `ROLE_${r.trim()}`), disabled: false, locked: false });
        app.users = users;
        app.userSource = "database";
        userBeanSeen = true;
    }

    // 5. properties: JWT settings and Boot's default user
    const P = "spring.security.oauth2.resourceserver.jwt.";
    const audiences = Object.entries(b.props)
        .filter(([k]) => k === `${P}audiences` || k.startsWith(`${P}audiences[`))
        .flatMap(([, v]) => v.split(",").map((s) => s.trim()))
        .filter(Boolean);
    app.jwt = { issuerUri: b.props[`${P}issuer-uri`] ?? null, jwkSetUri: b.props[`${P}jwk-set-uri`] ?? null, audiences };

    // 6. the chain
    if (chains.length === 1) {
        const x = chains[0];
        app.chain = b.buildChain(x.m, x.file);
        app.customChain = true;
    } else {
        // Boot's default chain, or the resource server default when JWT properties exist
        app.chain = bootDefaultChain();
        if (app.jwt.issuerUri || app.jwt.jwkSetUri) {
            app.chain.formLogin = null;
            app.chain.httpBasic = false;
            app.chain.jwt = { claim: null, prefix: null };
        }
    }
    if (app.chain.jwt && !app.jwt.issuerUri && !app.jwt.jwkSetUri) {
        throw startupErr(
            "APPLICATION FAILED TO START\nDescription: A component required a bean of type 'org.springframework.security.oauth2.jwt.JwtDecoder' that could not be found.\nAction: Set spring.security.oauth2.resourceserver.jwt.issuer-uri (or jwk-set-uri) in application.properties, or define a JwtDecoder bean.",
        );
    }
    if (app.chain.cors.on && app.chain.cors.source) {
        // checked when a CORS request arrives, see engine.ts
    }

    // 7. the default user, when nobody defined a UserDetailsService
    if (!userBeanSeen && !app.chain.jwt) {
        const name = b.props["spring.security.user.name"] ?? "user";
        let pw = b.props["spring.security.user.password"];
        if (!pw) {
            pw = GENERATED_PASSWORD;
            app.generatedPassword = GENERATED_PASSWORD;
            b.log.push(`Using generated security password: ${GENERATED_PASSWORD}`);
            b.log.push("This generated password is for development use only. Your security configuration must be updated before running your application in production.");
        }
        const roles = (b.props["spring.security.user.roles"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
        app.users = [{ name, password: pw.startsWith("{") ? pw : `{noop}${pw}`, authorities: roles.map((r) => `ROLE_${r}`), disabled: false, locked: false }];
        app.userSource = "boot-default";
    } else if (!userBeanSeen) app.userSource = "none";
    const port = 8080;
    b.log.push(`Started ShopApplication. Tomcat is listening on port ${port}.`);
}
