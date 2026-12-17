// Tests for the Spring Security Lab: the Java-subset reader, the app builder, the simulated filter chain
// (401 vs 403 vs 302, CSRF, CORS, JWT, sessions, headers, method security) and every mission.
// Run with: npm run test:springsec
import { antMatch, buildApp, parseProperties, type App } from "./app";
import { Browser } from "./browser";
import { bcryptEncode, bcryptMatches, describeStored, encode, EncoderError, matches, resetSalts } from "./crypto-sim";
import { Server } from "./engine";
import { JavaError, parseJava } from "./java-lite";
import { BASIC, EP, FORM, cfg, controller, usersBean } from "./javasrc";
import { applyEdit, checkMission, filesOf, missions, solutionFiles, WORLDS } from "./missions";
import { evalSpel, parseSpel, SpelError } from "./spel";
import { checkJwt, makeToken, NOW, TOKEN_DEFS, tokenById } from "./tokens";

let failed = 0;
let checks = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (name: string, cond: boolean, extra = "") => {
    checks++;
    if (!cond) fail(`${name}${extra ? ": " + extra : ""}`);
};

// ---------- helpers ----------
const authz = (rules: string) => `.authorizeHttpRequests(auth -> auth\n${rules.split("\n").map((l) => "    " + l).join("\n")}\n)`;
const ALL_EPS = [EP.login, EP.home, EP.info, EP.orders, EP.order, EP.create, EP.remove, EP.export, EP.admin, EP.me, EP.data, EP.hook, EP.dash, EP.profile];
function app(chain: string, beans = usersBean(), extra: Record<string, string> = {}, anno: string[] = []): App {
    return buildApp({ "SecurityConfig.java": cfg(chain, beans, { anno }), "ShopController.java": controller(ALL_EPS), ...extra });
}
const html = { Accept: "text/html" };
const json = { Accept: "application/json" };
function hit(a: App, method: string, path: string, headers: Record<string, string> = html, cookies: Record<string, string> = {}, body?: string) {
    return new Server(a).handle({ method, path, headers, cookies, body });
}
const status = (r: { resp: { status: number } }) => r.resp.status;
const header = (r: { resp: { headers: [string, string][] } }, n: string) => r.resp.headers.find(([k]) => k.toLowerCase() === n.toLowerCase())?.[1];

// ======================= 1. The Java-subset reader =======================
{
    const good = `package a.b;
import org.x.Y;
@Configuration
public class C extends Base implements I, J {
    private final int n = 5;
    @Bean // a comment
    public Foo foo(Bar bar, @Qualifier("q") Baz baz) throws Exception {
        /* block */
        Foo f = new Foo("a\\"b", 3L, true);
        f.set(x -> x.go().stop(), Customizer.withDefaults(), A::b);
        return f;
    }
    public C() { }
}`;
    const f = parseJava(good);
    eq("one class", f.classes.length, 1);
    eq("class name and supers", [f.classes[0].name, f.classes[0].extendsName, f.classes[0].implementsList], ["C", "Base", ["I", "J"]]);
    const m = f.classes[0].members.find((x) => x.kind === "method" && x.name === "foo");
    ok("bean method has a body", !!m && m.kind === "method" && m.body?.length === 3);
    ok("constructor is read", f.classes[0].members.some((x) => x.kind === "method" && x.name === "C" && x.retType === ""));
    ok("field is read", f.classes[0].members.some((x) => x.kind === "field" && x.name === "n"));
    const bad: [string, string, number][] = [
        ["missing semicolon", "class A { @Bean Foo f() { Foo x = new Foo() return x; } }", 1],
        ["unclosed string", 'class A {\n @Bean Foo f() {\n return "abc;\n }\n}', 3],
        ["unclosed class", "class A {\n  int x;\n", 2],
        ["unclosed bracket", "class A { @Bean Foo f() { return foo(1, 2; } }", 1],
        ["operators are outside the subset", 'class A { @Bean Foo f() { return a + b; } }', 1],
        ["if statements are outside the subset", "class A { @Bean Foo f() { if (x) { return a; } } }", 1],
        ["anonymous class", "class A { @Bean Foo f() { return new X() { }; } }", 1],
        ["interfaces", "interface A { }", 1],
        ["nested class", "class A { class B { } }", 1],
        ["unclosed comment", "class A { /* never ends", 1],
        ["strange character", "class A { # }", 1],
        ["text block", 'class A { @Bean Foo f() { return """x"""; } }', 1],
    ];
    for (const [name, src, line] of bad) {
        try {
            parseJava(src);
            fail(`parser accepted: ${name}`);
        } catch (e) {
            ok(`parser error for ${name} is a JavaError`, e instanceof JavaError);
            if (e instanceof JavaError) eq(`parser error line for ${name}`, e.line, line);
        }
    }
}

// ======================= 2. Path patterns =======================
{
    const cases: [string, string, boolean][] = [
        ["/admin/**", "/admin", true],
        ["/admin/**", "/admin/", true],
        ["/admin/**", "/admin/users", true],
        ["/admin/**", "/admin/users/1/edit", true],
        ["/admin/**", "/administrator", false],
        ["/admin/**", "/Admin/users", false],
        ["/admin", "/admin", true],
        ["/admin", "/admin/", false],
        ["/admin", "/admin/users", false],
        ["/orders/*", "/orders/1", true],
        ["/orders/*", "/orders/1/items", false],
        ["/orders/*", "/orders", false],
        ["/orders/{id}", "/orders/42", true],
        ["/orders/{id}", "/orders/42/x", false],
        ["/users/{id}/profile", "/users/alice/profile", true],
        ["/users/{id}/profile", "/users/alice/settings", false],
        ["/file?.txt", "/file1.txt", true],
        ["/file?.txt", "/file12.txt", false],
        ["/*.html", "/a.html", true],
        ["/*.html", "/a/b.html", false],
        ["/**", "/anything/at/all", true],
        ["/**", "/", true],
        ["/public/**", "/public/info", true],
        ["/public", "/public/info", false],
    ];
    for (const [p, path, want] of cases) eq(`antMatch(${p}, ${path})`, antMatch(p, path) !== null, want);
    eq("path variables are captured", antMatch("/users/{id}/profile", "/users/alice/profile"), { id: "alice" });
    // differential test against an independent regex translation for patterns made of literals, * and **
    const toRx = (p: string) => new RegExp("^" + p.replace(/\/\*\*$/, "@OPT@").replace(/\*\*/g, "@ANY@").replace(/\*/g, "[^/]*").replace("@OPT@", "(?:/.*)?").replace("@ANY@", ".*") + "$");
    const pats = ["/a/**", "/a/*", "/a/b", "/*/b", "/a/*/c", "/**"];
    const paths = ["/", "/a", "/a/", "/a/b", "/a/b/", "/a/b/c", "/a/b/c/d", "/x/b", "/a/x/c", "/ab"];
    let n = 0;
    for (const p of pats)
        for (const path of paths) {
            // the reference regex treats a trailing slash like a plain segment, Spring 6 does not: skip those ambiguous pairs
            if (path.length > 1 && path.endsWith("/")) continue;
            n++;
            eq(`differential ${p} vs ${path}`, antMatch(p, path) !== null, p === "/**" || toRx(p).test(path));
        }
    ok("differential cases ran", n > 40);
}

// ======================= 3. The app builder: good and bad configs =======================
{
    const a = app(`${authz('.requestMatchers("/public/**").permitAll()\n.requestMatchers(HttpMethod.DELETE, "/orders/**", "/x/**").hasAnyRole("ADMIN", "OPS")\n.anyRequest().authenticated()')}\n${FORM}\n${BASIC}`);
    eq("good config builds", a.failure, null);
    const rules = a.chain.rules!;
    eq("three rules in order", rules.length, 3);
    eq("rule 1", [rules[0].patterns, rules[0].access.k], [["/public/**"], "permitAll"]);
    eq("rule 2 method and patterns", [rules[1].method, rules[1].patterns], ["DELETE", ["/orders/**", "/x/**"]]);
    eq("rule 2 roles", rules[1].access, { k: "hasRole", roles: ["ADMIN", "OPS"] });
    eq("rule 3 is anyRequest", rules[2].any, true);
    ok("form login and basic are on", !!a.chain.formLogin && a.chain.httpBasic);
    eq("users built", a.users.map((u) => [u.name, u.authorities]), [["alice", ["ROLE_USER"]], ["bob", ["ROLE_USER"]], ["admin", ["ROLE_ADMIN", "ROLE_USER"]]]);
    eq("endpoints read from the controller", a.endpoints.length, ALL_EPS.length);

    const bads: [string, string, RegExp][] = [
        ["antMatchers", authz('.antMatchers("/a/**").permitAll()\n.anyRequest().authenticated()'), /antMatchers was removed in Spring Security 6/],
        ["mvcMatchers", authz('.mvcMatchers("/a/**").permitAll()'), /mvcMatchers was removed/],
        ["authorizeRequests", `.authorizeRequests(auth -> auth\n    .anyRequest().authenticated()\n)`, /authorizeRequests\(\) is deprecated/],
        ["matcher after anyRequest", authz('.anyRequest().authenticated()\n.requestMatchers("/a").permitAll()'), /Can't configure requestMatchers after anyRequest/],
        ["anyRequest twice", authz(".anyRequest().authenticated()\n.anyRequest().denyAll()"), /Can't configure anyRequest after itself/],
        ["hasRole with ROLE_", authz('.anyRequest().hasRole("ROLE_ADMIN")'), /should not start with ROLE_/],
        ["hasAnyRole with ROLE_", authz('.anyRequest().hasAnyRole("USER", "ROLE_ADMIN")'), /should not start with ROLE_/],
        ["incomplete mapping", authz('.requestMatchers("/a")'), /incomplete mapping/],
        ["** in the middle", authz('.requestMatchers("/a/**/b").permitAll()'), /No more pattern data allowed after/],
        ["unknown http method", ".foo(x -> x)", /cannot find symbol: method foo\(\) in HttpSecurity/],
        ["and()", `${authz(".anyRequest().authenticated()")}\n.and()`, /lambda style/],
        ["old csrf() with no lambda", ".csrf()", /needs an argument/],
        ["unknown sessionFixation strategy", ".sessionManagement(s -> s.sessionFixation(f -> f.bogus()))", /not a strategy/],
        ["lambda root mismatch", ".csrf(csrf -> other.disable())", /cannot find symbol/],
        ["opaque tokens", ".oauth2ResourceServer(o -> o.opaqueToken(Customizer.withDefaults()))", /Opaque tokens are not simulated/],
        ["multiple chains' securityMatcher", '.securityMatcher("/api/**")', /one SecurityFilterChain/],
        ["http.exceptionHandling", ".exceptionHandling(e -> e)", /does not simulate it/],
        ["missing role text", authz(".anyRequest().hasRole(roleName)"), /needs plain "text" values/],
    ];
    for (const [name, chain, rx] of bads) {
        const b = app(chain);
        ok(`rejected: ${name}`, !!b.failure && rx.test(b.failure.message), b.failure?.message ?? "no failure");
    }
    const noReturn = buildApp({ "SecurityConfig.java": "@Configuration\nclass S {\n @Bean\n SecurityFilterChain c(HttpSecurity http) throws Exception {\n  http.csrf(c -> c.disable());\n }\n}\n" });
    ok("missing return statement", /missing return statement/.test(noReturn.failure?.message ?? ""));
    const noBuild = buildApp({ "SecurityConfig.java": "@Configuration\nclass S {\n @Bean\n SecurityFilterChain c(HttpSecurity http) throws Exception {\n  return http.csrf(c -> c.disable());\n }\n}\n" });
    ok("return without build()", /incompatible types/.test(noBuild.failure?.message ?? ""));
    const adapter = buildApp({ "SecurityConfig.java": "@Configuration\nclass S extends WebSecurityConfigurerAdapter { }\n" });
    ok("WebSecurityConfigurerAdapter is gone", /WebSecurityConfigurerAdapter/.test(adapter.failure?.message ?? ""));
    const twoChains = buildApp({ "S.java": "@Configuration\nclass S {\n @Bean SecurityFilterChain a(HttpSecurity http) { return http.build(); }\n @Bean SecurityFilterChain b(HttpSecurity http) { return http.build(); }\n}\n" });
    ok("two chains are refused", !!twoChains.failure);
    const syntax = buildApp({ "SecurityConfig.java": cfg(".csrf(csrf -> csrf.disable()").replace(");\n        return", ")\n        return") });
    ok("a Java syntax error is a compile error with a line", syntax.failure?.kind === "compile" && typeof syntax.failure.line === "number");
    const noConfigAnno = buildApp({ "SecurityConfig.java": cfg(authz(".anyRequest().permitAll()")).replace("@Configuration\n", "") });
    eq("without @Configuration the beans are ignored: Boot's default chain stays", noConfigAnno.customChain, false);

    // properties
    eq("properties parser", parseProperties("# c\na.b=1\n c.d : two \n\n"), { "a.b": "1", "c.d": "two" });
    // Boot defaults
    const boot = buildApp({ "ShopController.java": controller([EP.orders]) });
    eq("Boot default: generated password", boot.generatedPassword !== null && boot.log.some((l) => l.startsWith("Using generated security password: ")), true);
    eq("Boot default: user is called user", boot.users[0].name, "user");
    const boot2 = buildApp({ "ShopController.java": controller([EP.orders]), "application.properties": "spring.security.user.name=dev\nspring.security.user.password=dev123\nspring.security.user.roles=ADMIN,OPS" });
    eq("Boot default with properties", [boot2.users[0].name, boot2.users[0].password, boot2.users[0].authorities, boot2.generatedPassword], ["dev", "{noop}dev123", ["ROLE_ADMIN", "ROLE_OPS"], null]);
    const jwtNoDecoder = app(`${authz(".anyRequest().authenticated()")}\n.oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))`);
    ok("a resource server without issuer or jwk-set-uri does not start", /JwtDecoder/.test(jwtNoDecoder.failure?.message ?? ""));
    const roles = buildApp({ "SecurityConfig.java": cfg(authz(".anyRequest().authenticated()"), `@Bean\nUserDetailsService u() {\n return new InMemoryUserDetailsManager(User.withUsername("a").password("{noop}x").roles("ROLE_X").build());\n}`) });
    ok('roles("ROLE_X") fails', /cannot start with ROLE_/.test(roles.failure?.message ?? ""));
    const noEncoder = buildApp({ "SecurityConfig.java": cfg(authz(".anyRequest().authenticated()"), usersBean('encoder.encode("pw")', "PasswordEncoder encoder")) });
    ok("a PasswordEncoder parameter without a bean fails like Spring", /required a bean of type 'org.springframework.security.crypto.password.PasswordEncoder'/.test(noEncoder.failure?.message ?? ""));
    const strength = buildApp({ "SecurityConfig.java": cfg(authz(".anyRequest().authenticated()"), "@Bean\nPasswordEncoder e() {\n return new BCryptPasswordEncoder(3);\n}") });
    ok("bcrypt strength 3 is refused", /Bad strength/.test(strength.failure?.message ?? ""));
    const strength31 = buildApp({ "SecurityConfig.java": cfg(authz(".anyRequest().authenticated()"), "@Bean\nPasswordEncoder e() {\n return new BCryptPasswordEncoder(12);\n}") });
    eq("bcrypt strength 12 is fine", strength31.failure, null);
    eq("an apps without failures has no files lost", a.files.length, 2);
}

// ======================= 4. Role prefix and authority checks =======================
{
    const chain = (rule: string) => `${authz(`${rule}\n.anyRequest().authenticated()`)}\n${FORM}`;
    const as = (a: App, user: string, path: string) => {
        const b = new Browser(new Server(a));
        b.login(user);
        return b.get(path);
    };
    const roleApp = app(chain('.requestMatchers("/admin/**").hasRole("ADMIN")'));
    eq("hasRole(ADMIN): admin passes", status(as(roleApp, "admin", "/admin/users")), 200);
    eq("hasRole(ADMIN): user gets 403", status(as(roleApp, "alice", "/admin/users")), 403);
    const authApp = app(chain('.requestMatchers("/admin/**").hasAuthority("ROLE_ADMIN")'));
    eq("hasAuthority(ROLE_ADMIN) equals hasRole(ADMIN)", [status(as(authApp, "admin", "/admin/users")), status(as(authApp, "alice", "/admin/users"))], [200, 403]);
    const wrongAuth = app(chain('.requestMatchers("/admin/**").hasAuthority("ADMIN")'));
    eq("hasAuthority(ADMIN) never matches a role", status(as(wrongAuth, "admin", "/admin/users")), 403);
    const anyRole = app(chain('.requestMatchers("/admin/**").hasAnyRole("OPS", "ADMIN")'));
    eq("hasAnyRole: one of two roles is enough", status(as(anyRole, "admin", "/admin/users")), 200);
    const denyAll = app(chain('.requestMatchers("/admin/**").denyAll()'));
    eq("denyAll blocks even admin", status(as(denyAll, "admin", "/admin/users")), 403);
    const custom = buildApp({
        "SecurityConfig.java": cfg(chain('.requestMatchers("/orders").hasAuthority("orders:read")'), `@Bean\nUserDetailsService u() {\n UserDetails a = User.withUsername("a").password("{noop}pw").authorities("orders:read").build();\n return new InMemoryUserDetailsManager(a);\n}`),
        "ShopController.java": controller(ALL_EPS),
    });
    eq("custom authority works", status(as(custom, "a", "/orders")), 200);
    eq("authorities are set exactly", custom.users[0].authorities, ["orders:read"]);
    // first match wins, and unmatched requests are denied
    const order1 = app(chain('.requestMatchers("/orders/**").authenticated()\n.requestMatchers("/orders/admin/**").hasRole("ADMIN")'));
    eq("first match wins: general rule first lets alice in", status(as(order1, "alice", "/orders/admin/export")), 200);
    const order2 = app(chain('.requestMatchers("/orders/admin/**").hasRole("ADMIN")\n.requestMatchers("/orders/**").authenticated()'));
    eq("first match wins: specific rule first blocks alice", status(as(order2, "alice", "/orders/admin/export")), 403);
    eq("first match wins: specific rule first lets admin in", status(as(order2, "admin", "/orders/admin/export")), 200);
    const deny = app(`${authz('.requestMatchers("/admin/**").hasRole("ADMIN")')}\n${FORM}`);
    eq("no matching rule denies a logged-in user", status(as(deny, "admin", "/orders")), 403);
    eq("no matching rule sends a visitor to /login", [status(hit(deny, "GET", "/orders")), header(hit(deny, "GET", "/orders"), "Location")], [302, "/login"]);
    const noAuthz = app(FORM);
    eq("no authorizeHttpRequests: everything is open", status(hit(noAuthz, "GET", "/orders")), 200);
    // method-specific rules
    const meth = app(chain('.requestMatchers(HttpMethod.GET, "/orders").permitAll()'));
    eq("HttpMethod.GET rule matches GET", status(hit(meth, "GET", "/orders")), 200);
    eq("HttpMethod.GET rule does not match POST", status(hit(meth, "POST", "/orders", html, {}, "")), 403);
}

// ======================= 5. Filter chain outcomes: 401 vs 403 vs 302 =======================
{
    const rules = authz(".requestMatchers(\"/public/**\").permitAll()\n.requestMatchers(\"/admin/**\").hasRole(\"ADMIN\")\n.anyRequest().authenticated()");
    const formOnly = app(`${rules}\n${FORM}`);
    const basicOnly = app(`${rules}\n${BASIC}`);
    const both = app(`${rules}\n${FORM}\n${BASIC}`);
    const neither = app(rules);
    const jwtApp = buildApp({ "SecurityConfig.java": cfg(`${rules}\n.oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))`), "ShopController.java": controller(ALL_EPS), "application.properties": "spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.example.com\n" });
    eq("form only: visitor gets 302 to /login", [status(hit(formOnly, "GET", "/orders", json)), header(hit(formOnly, "GET", "/orders", json), "Location")], [302, "/login"]);
    eq("basic only: visitor gets 401 + Basic", [status(hit(basicOnly, "GET", "/orders", html)), header(hit(basicOnly, "GET", "/orders", html), "WWW-Authenticate")], [401, 'Basic realm="Realm"']);
    eq("both: browser gets 302", status(hit(both, "GET", "/orders", html)), 302);
    eq("both: JSON client gets 401", status(hit(both, "GET", "/orders", json)), 401);
    eq("both: XHR gets 401", status(hit(both, "GET", "/orders", { Accept: "text/html", "X-Requested-With": "XMLHttpRequest" })), 401);
    eq("neither: visitor gets 403, not 401", status(hit(neither, "GET", "/orders")), 403);
    eq("jwt: visitor gets 401 + Bearer", [status(hit(jwtApp, "GET", "/orders", json)), header(hit(jwtApp, "GET", "/orders", json), "WWW-Authenticate")], [401, "Bearer"]);
    eq("permitAll path is open in every chain", [formOnly, basicOnly, both, neither, jwtApp].map((x) => status(hit(x, "GET", "/public/info"))), [200, 200, 200, 200, 200]);
    eq("404 only after security: visitor on an unknown path gets 302", status(hit(formOnly, "GET", "/nope")), 302);
    eq("404 for a logged-in user on an unknown path", status(((b) => (b.login("alice"), b.get("/nope")))(new Browser(new Server(formOnly)))), 404);
    eq("405 for a wrong method", status(((b) => (b.login("alice"), b.send({ method: "PATCH", path: "/orders", headers: { "X-CSRF-TOKEN": b.csrf() ?? "" } })))(new Browser(new Server(formOnly)))), 405);
    // basic credentials
    const basic = (u: string, p: string) => ({ Accept: "application/json", Authorization: `Basic ${btoa(`${u}:${p}`)}` });
    eq("basic: right password", status(hit(basicOnly, "GET", "/orders", basic("alice", "pw"))), 200);
    eq("basic: wrong password is 401, not 403", status(hit(basicOnly, "GET", "/orders", basic("alice", "bad"))), 401);
    eq("basic: unknown user is 401", status(hit(basicOnly, "GET", "/orders", basic("nobody", "pw"))), 401);
    eq("basic: a user without the role gets 403", status(hit(basicOnly, "GET", "/admin/users", basic("alice", "pw"))), 403);
    eq("basic: admin gets 200", status(hit(basicOnly, "GET", "/admin/users", basic("admin", "pw"))), 200);
    eq("basic: no session cookie", hit(basicOnly, "GET", "/orders", basic("alice", "pw")).resp.setCookies, []);
    // form login
    const b = new Browser(new Server(formOnly));
    const page = b.get("/login");
    eq("login page is public and has a hidden _csrf field", [status(page), /name="_csrf"/.test(page.resp.body)], [200, true]);
    const bad = b.send({ method: "POST", path: "/login", form: { username: "alice", password: "bad", _csrf: b.csrf()! } });
    eq("wrong password: 302 /login?error", [status(bad), header(bad, "Location")], [302, "/login?error"]);
    const good = b.login("alice");
    eq("right password: 302 to /", [status(good), header(good, "Location")], [302, "/"]);
    eq("after login /orders works", status(b.get("/orders")), 200);
    const locked = buildApp({ "SecurityConfig.java": cfg(`${rules}\n${FORM}`, `@Bean\nUserDetailsService u() {\n UserDetails a = User.withUsername("a").password("{noop}pw").roles("USER").accountLocked(true).build();\n UserDetails d = User.withUsername("d").password("{noop}pw").roles("USER").disabled(true).build();\n return new InMemoryUserDetailsManager(a, d);\n}`), "ShopController.java": controller(ALL_EPS) });
    eq("locked and disabled accounts cannot log in", [header(new Browser(new Server(locked)).login("a"), "Location"), header(new Browser(new Server(locked)).login("d"), "Location")], ["/login?error", "/login?error"]);
    // saved request: go back to the page you wanted
    const b2 = new Browser(new Server(formOnly));
    const first = b2.get("/orders");
    eq("a visitor's GET is saved in a new session", [status(first), first.resp.setCookies.length], [302, 1]);
    const back = b2.login("alice");
    eq("after login Spring returns to the saved page", header(back, "Location"), "/orders");
    const alwaysUse = app(`${authz(".anyRequest().authenticated()")}\n.formLogin(f -> f.defaultSuccessUrl(\"/dashboard\", true))`);
    const b3 = new Browser(new Server(alwaysUse));
    b3.get("/orders");
    eq("defaultSuccessUrl(url, true) ignores the saved page", header(b3.login("alice"), "Location"), "/dashboard");
    const custom = app(`${authz('.anyRequest().authenticated()')}\n.formLogin(f -> f.loginPage("/login"))`);
    const loop = hit(custom, "GET", "/login");
    eq("custom login page without permitAll redirects to itself", [status(loop), header(loop, "Location")], [302, "/login"]);
    const customOk = app(`${authz('.anyRequest().authenticated()')}\n.formLogin(f -> f.loginPage("/login").permitAll())`);
    eq("custom login page with permitAll is open", status(hit(customOk, "GET", "/login")), 200);
    eq("the default login page needs no permitAll", status(hit(formOnly, "GET", "/login")), 200);
    // headers
    const hd = hit(formOnly, "GET", "/public/info");
    eq("default headers", ["X-Content-Type-Options", "X-Frame-Options", "Cache-Control", "X-XSS-Protection"].map((n) => header(hd, n)), ["nosniff", "DENY", "no-cache, no-store, max-age=0, must-revalidate", "0"]);
    eq("headers are added to a 302 too", header(hit(formOnly, "GET", "/orders"), "X-Frame-Options"), "DENY");
    eq("no HSTS over http", header(hd, "Strict-Transport-Security"), undefined);
    const https = new Server(formOnly).handle({ method: "GET", path: "/public/info", headers: html, cookies: {}, https: true });
    eq("HSTS over https", header(https, "Strict-Transport-Security"), "max-age=31536000 ; includeSubDomains");
    const hdOff = app(`${rules}\n${FORM}\n.headers(h -> h.frameOptions(f -> f.disable()))`);
    eq("frameOptions disabled removes only that header", [header(hit(hdOff, "GET", "/public/info"), "X-Frame-Options"), header(hit(hdOff, "GET", "/public/info"), "X-Content-Type-Options")], [undefined, "nosniff"]);
    const hdAll = app(`${rules}\n${FORM}\n.headers(h -> h.disable())`);
    eq("headers.disable() removes all", hit(hdAll, "GET", "/public/info").resp.headers.length, 0);
    const csp = app(`${rules}\n${FORM}\n.headers(h -> h.contentSecurityPolicy(c -> c.policyDirectives("default-src 'self'")).frameOptions(f -> f.sameOrigin()))`);
    eq("CSP and SAMEORIGIN", [header(hit(csp, "GET", "/public/info"), "Content-Security-Policy"), header(hit(csp, "GET", "/public/info"), "X-Frame-Options")], ["default-src 'self'", "SAMEORIGIN"]);
    // every request records a full trace
    const t = hit(formOnly, "GET", "/orders");
    ok("the trace has every filter and stops at AuthorizationFilter", t.steps.length === 16 && t.stoppedAt === "AuthorizationFilter" && t.steps.find((s) => s.filter === "Controller")?.state === "unreached");
    eq("filters not in the chain are marked off", [t.steps.find((s) => s.filter === "BasicAuthenticationFilter")?.state, t.steps.find((s) => s.filter === "CorsFilter")?.state], ["off", "off"]);
    const down = buildApp({ "SecurityConfig.java": "class" });
    ok("a failed app answers nothing", new Server(down).handle({ method: "GET", path: "/", headers: {}, cookies: {} }).down);
}

// ======================= 6. CSRF =======================
{
    const base = `${authz(".requestMatchers(\"/webhooks/**\").permitAll()\n.anyRequest().authenticated()")}\n${FORM}`;
    const on = app(base);
    const b = new Browser(new Server(on));
    b.login("alice");
    const post = (br: Browser, headers: Record<string, string>, body?: string) => br.send({ method: "POST", path: "/orders", headers: { ...html, ...headers }, body });
    eq("POST without a token is rejected (403)", status(post(b, {})), 403);
    eq("POST with a wrong token is rejected", status(post(b, { "X-CSRF-TOKEN": "nope" })), 403);
    eq("POST with the right header token works", status(post(b, { "X-CSRF-TOKEN": b.csrf()! })), 200);
    eq("POST with the _csrf form field works", status(b.send({ method: "POST", path: "/orders", form: { _csrf: b.csrf()! }, headers: html })), 200);
    eq("PUT and DELETE need a token too", [b.send({ method: "DELETE", path: "/orders/1", headers: html }).resp.status, b.send({ method: "DELETE", path: "/orders/1", headers: { ...html, "X-CSRF-TOKEN": b.csrf()! } }).resp.status], [403, 200]);
    eq("GET never needs a token", status(b.get("/orders")), 200);
    const bad = hit(on, "POST", "/orders", html, {});
    eq("an anonymous POST gets 403 (CSRF) before the login check", status(bad), 403);
    ok("the trace names CsrfFilter", bad.stoppedAt === "CsrfFilter");
    const noSession = hit(on, "POST", "/orders", { ...html, "X-CSRF-TOKEN": "x" }, {});
    ok("no session means no token to compare with", /Missing/.test(noSession.steps.find((s) => s.filter === "CsrfFilter")?.note ?? ""));
    const hook = hit(on, "POST", "/webhooks/payment", html, {});
    eq("an unlisted webhook still fails CSRF", status(hook), 403);
    const off = app(`${base}\n.csrf(csrf -> csrf.disable())`);
    eq("csrf disabled: POST without token passes the filter", status(((br) => (br.login("alice"), br.send({ method: "POST", path: "/orders", headers: html })))(new Browser(new Server(off)))), 200);
    const ign = app(`${base}\n.csrf(csrf -> csrf.ignoringRequestMatchers("/webhooks/**"))`);
    eq("ignoringRequestMatchers: webhook passes", status(hit(ign, "POST", "/webhooks/payment", html, {})), 200);
    const bi = new Browser(new Server(ign));
    bi.login("alice");
    eq("ignoringRequestMatchers: other paths are still checked", status(bi.send({ method: "POST", path: "/orders", headers: html })), 403);
    eq("logout needs POST when CSRF is on: GET /logout is not a logout", status(((br) => (br.login("alice"), br.get("/logout")))(new Browser(new Server(on)))), 404);
    eq("logout with CSRF off accepts GET", ((br) => (br.login("alice"), header(br.get("/logout"), "Location")))(new Browser(new Server(off))), "/login?logout");
    // cookie repository
    const cookie = app(`${base}\n.csrf(csrf -> csrf.csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse()))`);
    const bc = new Browser(new Server(cookie));
    const first = bc.get("/login");
    const sc = first.resp.setCookies.find((c) => c.startsWith("XSRF-TOKEN="));
    ok("cookie repository sets XSRF-TOKEN without HttpOnly", !!sc && !/HttpOnly/.test(sc));
    bc.login("alice");
    eq("cookie repository: header must equal the cookie", [status(bc.send({ method: "POST", path: "/orders", headers: { ...html, "X-XSRF-TOKEN": bc.jar["XSRF-TOKEN"] } })), status(bc.send({ method: "POST", path: "/orders", headers: { ...html, "X-XSRF-TOKEN": "other" } })), status(bc.send({ method: "POST", path: "/orders", headers: html }))], [200, 403, 403]);
    const http = app(`${base}\n.csrf(csrf -> csrf.csrfTokenRepository(new CookieCsrfTokenRepository()))`);
    ok("new CookieCsrfTokenRepository() is HttpOnly", /HttpOnly/.test(new Browser(new Server(http)).get("/login").resp.setCookies.find((c) => c.startsWith("XSRF-TOKEN="))!));
    // a Bearer token request is exempt
    const jwtApp = buildApp({ "SecurityConfig.java": cfg(`${authz(".anyRequest().authenticated()")}\n.oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))`), "ShopController.java": controller(ALL_EPS), "application.properties": "spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.example.com\n" });
    eq("Bearer requests skip CSRF", status(hit(jwtApp, "POST", "/orders", { Accept: "application/json", Authorization: `Bearer ${tokenById("good")}` }, {})), 200);
    // stateless: sessions never hold the token
    const stateless = app(`${authz(".anyRequest().authenticated()")}\n${BASIC}\n.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))`);
    eq("STATELESS with CSRF on: POST gets 403", status(hit(stateless, "POST", "/orders", { Accept: "application/json", Authorization: `Basic ${btoa("alice:pw")}` }, {})), 403);
    const stateless2 = app(`${authz(".anyRequest().authenticated()")}\n${BASIC}\n.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))\n.csrf(csrf -> csrf.disable())`);
    eq("STATELESS with CSRF off: POST works", status(hit(stateless2, "POST", "/orders", { Accept: "application/json", Authorization: `Basic ${btoa("alice:pw")}` }, {})), 200);
}

// ======================= 7. CORS =======================
{
    const bean = (origins: string, methods: string, headers: string, creds = false, patterns = false) =>
        `@Bean\nUrlBasedCorsConfigurationSource corsConfigurationSource() {\n CorsConfiguration c = new CorsConfiguration();\n c.${patterns ? "setAllowedOriginPatterns" : "setAllowedOrigins"}(List.of(${origins}));\n c.setAllowedMethods(List.of(${methods}));\n c.setAllowedHeaders(List.of(${headers}));${creds ? "\n c.setAllowCredentials(true);" : ""}\n UrlBasedCorsConfigurationSource s = new UrlBasedCorsConfigurationSource();\n s.registerCorsConfiguration("/**", c);\n return s;\n}`;
    const mk = (corsLine: string, b: string) => app(`${authz(".anyRequest().authenticated()")}\n${BASIC}\n${corsLine}`, `${b}\n\n${usersBean()}`);
    const APP = "https://app.example.com";
    const pre = (a: App, origin: string, method = "GET", headers = "authorization") => new Server(a).handle({ method: "OPTIONS", path: "/api/data", headers: { Origin: origin, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": headers }, cookies: {} });
    const withCors = mk(".cors(Customizer.withDefaults())", bean(`"${APP}"`, '"GET", "POST"', '"Authorization", "Content-Type"'));
    const noCorsCall = mk("", bean(`"${APP}"`, '"GET", "POST"', '"Authorization"'));
    const r1 = pre(withCors, APP);
    eq("preflight: 200 with ACAO", [status(r1), header(r1, "Access-Control-Allow-Origin")], [200, APP]);
    eq("preflight is answered by CorsFilter", r1.stoppedAt, "CorsFilter");
    eq("preflight lists methods", header(r1, "Access-Control-Allow-Methods"), "GET,POST");
    eq("preflight: browser says ok", r1.browser?.ok, true);
    const r2 = pre(noCorsCall, APP);
    eq("without cors(): the preflight gets 401 and no CORS headers", [status(r2), header(r2, "Access-Control-Allow-Origin")], [401, undefined]);
    eq("without cors(): the browser blocks", r2.browser?.ok, false);
    eq("evil origin: 403 Invalid CORS request", [status(pre(withCors, "https://evil.example")), pre(withCors, "https://evil.example").resp.body], [403, "Invalid CORS request"]);
    eq("method not allowed: 403", status(pre(withCors, APP, "DELETE")), 403);
    eq("header not allowed: 403", status(pre(withCors, APP, "GET", "x-debug")), 403);
    eq("header names are case-insensitive", status(pre(withCors, APP, "GET", "Authorization, CONTENT-TYPE")), 200);
    eq("http is a different origin from https", status(pre(withCors, "http://app.example.com")), 403);
    eq("trailing slash on the origin is tolerated", status(pre(withCors, `${APP}/`)), 200);
    const real = new Server(withCors).handle({ method: "GET", path: "/api/data", headers: { Origin: APP, Accept: "application/json", Authorization: `Basic ${btoa("alice:pw")}` }, cookies: {} });
    eq("real request gets ACAO and Vary", [status(real), header(real, "Access-Control-Allow-Origin"), header(real, "Vary")], [200, APP, "Origin"]);
    const sameOrigin = new Server(withCors).handle({ method: "GET", path: "/api/data", headers: { Origin: "http://localhost:8080", Accept: "application/json", Authorization: `Basic ${btoa("alice:pw")}` }, cookies: {} });
    eq("same-origin request: no CORS headers", header(sameOrigin, "Access-Control-Allow-Origin"), undefined);
    const star = mk(".cors(Customizer.withDefaults())", bean('"*"', '"GET"', '"*"'));
    const rs = pre(star, "https://anything.example");
    eq('allowedOrigins "*" without credentials answers *', [status(rs), header(rs, "Access-Control-Allow-Origin")], [200, "*"]);
    const starCreds = mk(".cors(Customizer.withDefaults())", bean('"*"', '"GET"', '"*"', true));
    const rc = pre(starCreds, APP);
    ok('"*" with credentials is refused with Spring\'s message', status(rc) === 500 && /When allowCredentials is true, allowedOrigins cannot contain the special value "\*"/.test(rc.steps.find((s) => s.filter === "CorsFilter")!.note));
    const pat = mk(".cors(Customizer.withDefaults())", bean('"https://*.example.com"', '"GET"', '"*"', true, true));
    eq("allowedOriginPatterns with credentials is accepted", [status(pre(pat, APP)), header(pre(pat, APP), "Access-Control-Allow-Credentials")], [200, "true"]);
    eq("pattern does not match another domain", status(pre(pat, "https://app.example.org")), 403);
    const credReq = new Server(withCors).handle({ method: "GET", path: "/api/data", headers: { Origin: APP, Accept: "application/json", Authorization: `Basic ${btoa("alice:pw")}` }, cookies: {}, credentials: true });
    eq("a credentialed request without Allow-Credentials is blocked by the browser", credReq.browser?.ok, false);
    const disabled = mk(".cors(cors -> cors.disable())", bean(`"${APP}"`, '"GET"', '"*"'));
    eq("cors disabled: no CorsFilter", pre(disabled, APP).steps.find((s) => s.filter === "CorsFilter")?.state, "off");
}

// ======================= 8. JWT =======================
{
    const base = (props: string) => buildApp({ "SecurityConfig.java": cfg(`${authz(".anyRequest().authenticated()")}\n.oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))`), "ShopController.java": controller(ALL_EPS), "application.properties": props });
    const J = "spring.security.oauth2.resourceserver.jwt.";
    const jwkOnly = base(`${J}jwk-set-uri=https://auth.example.com/jwks\n`);
    const withIssuer = base(`${J}jwk-set-uri=https://auth.example.com/jwks\n${J}issuer-uri=https://auth.example.com\n`);
    const withAud = base(`${J}issuer-uri=https://auth.example.com\n${J}audiences=orders-api\n`);
    const call = (a: App, id: string) => hit(a, "GET", "/api/data", { Accept: "application/json", Authorization: `Bearer ${tokenById(id)}` });
    const want = (a: App, id: string, st: number, rx?: RegExp) => {
        const r = call(a, id);
        eq(`token ${id}: status`, status(r), st);
        if (rx) ok(`token ${id}: WWW-Authenticate`, rx.test(header(r, "WWW-Authenticate") ?? ""), header(r, "WWW-Authenticate"));
    };
    want(jwkOnly, "good", 200);
    want(jwkOnly, "expired", 401, /Jwt expired at/);
    want(jwkOnly, "forged", 401, /Invalid signature/);
    want(jwkOnly, "alg-none", 401, /Unsupported algorithm of none/);
    want(jwkOnly, "other-issuer", 200); // only the issuer property validates iss
    want(jwkOnly, "other-audience", 200); // only the audiences property validates aud
    want(withIssuer, "other-issuer", 401, /The iss claim is not valid/);
    want(withIssuer, "good", 200);
    want(withAud, "other-audience", 401, /The aud claim is not valid/);
    want(withAud, "good", 200);
    want(withAud, "expired", 401, /Jwt expired/);
    eq("no token: 401 Bearer", [status(hit(withAud, "GET", "/api/data", { Accept: "application/json" })), header(hit(withAud, "GET", "/api/data", { Accept: "application/json" }), "WWW-Authenticate")], [401, "Bearer"]);
    eq("garbage token: 401 invalid_token", [status(hit(withAud, "GET", "/api/data", { Authorization: "Bearer abc" })), /invalid_token/.test(header(hit(withAud, "GET", "/api/data", { Authorization: "Bearer abc" }), "WWW-Authenticate") ?? "")], [401, true]);
    // clock skew: Spring allows 60 seconds
    const exp = (secsAgo: number) => makeToken({ ...TOKEN_DEFS[0], claims: { ...TOKEN_DEFS[0].claims, exp: NOW - secsAgo } });
    eq("expired 30 seconds ago is still valid (60 s skew)", checkJwt(exp(30), { issuerUri: null, audiences: [] }).ok, true);
    eq("expired 120 seconds ago is rejected", checkJwt(exp(120), { issuerUri: null, audiences: [] }).ok, false);
    // the token is a real three-part JWT: check against Node's own base64url
    const tok = tokenById("good").split(".");
    eq("token has three parts", tok.length, 3);
    eq("payload decodes with Node's base64url", JSON.parse(Buffer.from(tok[1], "base64url").toString()).sub, "alice");
    eq("header decodes", JSON.parse(Buffer.from(tok[0], "base64url").toString()), { alg: "RS256", typ: "JWT" });
    // tampering with the payload breaks the signature
    const tampered = `${tok[0]}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(tok[1], "base64url").toString()), sub: "admin" })).toString("base64url")}.${tok[2]}`;
    eq("a changed payload fails the signature", checkJwt(tampered, { issuerUri: null, audiences: [] }).ok, false);
    // authorities from scope and from a custom claim
    const scopeApp = buildApp({
        "SecurityConfig.java": cfg(`${authz('.requestMatchers("/orders").hasAuthority("SCOPE_orders:read")\n.requestMatchers("/admin/**").hasRole("ADMIN")\n.anyRequest().denyAll()')}\n.oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))`),
        "ShopController.java": controller(ALL_EPS),
        "application.properties": `${J}issuer-uri=https://auth.example.com\n`,
    });
    const bearer = (id: string) => ({ Accept: "application/json", Authorization: `Bearer ${tokenById(id)}` });
    eq("scope orders:read becomes SCOPE_orders:read", status(hit(scopeApp, "GET", "/orders", bearer("good"))), 200);
    eq("the roles claim is ignored by default", status(hit(scopeApp, "GET", "/admin/users", bearer("admin"))), 403);
    const insufficient = hit(scopeApp, "GET", "/admin/users", bearer("good"));
    ok("403 for a valid token carries insufficient_scope", /insufficient_scope/.test(header(insufficient, "WWW-Authenticate") ?? ""));
    const conv = (claim: string, prefix: string | null) =>
        buildApp({
            "SecurityConfig.java": cfg(`${authz('.requestMatchers("/admin/**").hasRole("ADMIN")\n.anyRequest().authenticated()')}\n.oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(conv())))`, `@Bean\nJwtAuthenticationConverter conv() {\n JwtGrantedAuthoritiesConverter g = new JwtGrantedAuthoritiesConverter();\n g.setAuthoritiesClaimName("${claim}");\n${prefix === null ? "" : ` g.setAuthorityPrefix("${prefix}");\n`} JwtAuthenticationConverter c = new JwtAuthenticationConverter();\n c.setJwtGrantedAuthoritiesConverter(g);\n return c;\n}`),
            "ShopController.java": controller(ALL_EPS),
            "application.properties": `${J}issuer-uri=https://auth.example.com\n`,
        });
    eq("roles claim + ROLE_ prefix grants ROLE_ADMIN", status(hit(conv("roles", "ROLE_"), "GET", "/admin/users", bearer("admin"))), 200);
    eq("roles claim without the prefix gives SCOPE_ADMIN", status(hit(conv("roles", null), "GET", "/admin/users", bearer("admin"))), 403);
    eq("empty prefix gives ADMIN, not ROLE_ADMIN", status(hit(conv("roles", ""), "GET", "/admin/users", bearer("admin"))), 403);
    eq("wrong claim name grants nothing", status(hit(conv("role", "ROLE_"), "GET", "/admin/users", bearer("admin"))), 403);
}

// ======================= 9. SpEL and method security =======================
{
    const auth = (name: string, roles: string[], auths: string[] = []) => ({ name, authorities: [...roles.map((r) => `ROLE_${r}`), ...auths], anonymous: false });
    const cases: [string, ReturnType<typeof auth>, Record<string, string>, boolean][] = [
        ["hasRole('ADMIN')", auth("a", ["ADMIN"]), {}, true],
        ["hasRole('ADMIN')", auth("a", ["USER"]), {}, false],
        ["hasRole('ROLE_ADMIN')", auth("a", ["ADMIN"]), {}, true],
        ["hasAnyRole('A','B')", auth("a", ["B"]), {}, true],
        ["hasAnyRole('A','B')", auth("a", ["C"]), {}, false],
        ["hasAuthority('orders:read')", auth("a", [], ["orders:read"]), {}, true],
        ["hasAuthority('ADMIN')", auth("a", ["ADMIN"]), {}, false],
        ["hasAnyAuthority('x','y')", auth("a", [], ["y"]), {}, true],
        ["#id == authentication.name", auth("alice", []), { id: "alice" }, true],
        ["#id == authentication.name", auth("alice", []), { id: "bob" }, false],
        ["#id != authentication.name", auth("alice", []), { id: "bob" }, true],
        ["#missing == authentication.name", auth("alice", []), { id: "alice" }, false],
        ["hasRole('ADMIN') or #id == authentication.name", auth("alice", ["USER"]), { id: "alice" }, true],
        ["hasRole('ADMIN') or #id == authentication.name", auth("alice", ["USER"]), { id: "bob" }, false],
        ["hasRole('ADMIN') or #id == authentication.name", auth("root", ["ADMIN"]), { id: "bob" }, true],
        ["hasRole('ADMIN') and #id == authentication.name", auth("root", ["ADMIN"]), { id: "bob" }, false],
        ["hasRole('ADMIN') && #id == authentication.name", auth("bob", ["ADMIN"]), { id: "bob" }, true],
        ["!hasRole('ADMIN')", auth("a", ["USER"]), {}, true],
        ["not hasRole('ADMIN')", auth("a", ["ADMIN"]), {}, false],
        ["(hasRole('A') or hasRole('B')) and #id == 'x'", auth("a", ["B"]), { id: "x" }, true],
        ["(hasRole('A') or hasRole('B')) and #id == 'x'", auth("a", ["B"]), { id: "y" }, false],
        ["isAuthenticated()", auth("a", []), {}, true],
        ["permitAll", auth("a", []), {}, true],
        ["denyAll()", auth("a", ["ADMIN"]), {}, false],
        ["authentication.principal.username == #id", auth("alice", []), { id: "alice" }, true],
    ];
    for (const [e, a, p, want] of cases) eq(`SpEL ${e} (${a.name}, ${a.authorities.join("|")}, ${JSON.stringify(p)})`, evalSpel(e, a, p), want);
    eq("anonymous is not authenticated", evalSpel("isAuthenticated()", { name: "anonymousUser", authorities: ["ROLE_ANONYMOUS"], anonymous: true }, {}), false);
    // brute-force truth table against JavaScript for a boolean formula
    for (const a of [0, 1])
        for (const b of [0, 1])
            for (const c of [0, 1]) {
                const roles = [a ? "A" : "", b ? "B" : "", c ? "C" : ""].filter(Boolean);
                const js = (roles.includes("A") || roles.includes("B")) && !roles.includes("C");
                eq(`truth table A=${a} B=${b} C=${c}`, evalSpel("(hasRole('A') or hasRole('B')) and not hasRole('C')", auth("u", roles), {}), js);
            }
    for (const bad of ["hasRole(", "hasRole()", "foo()", "#", "hasRole('A') ||", "authentication.principal", "'open", "hasRole(A)", "1 + 1"]) {
        let threw = false;
        try {
            parseSpel(bad);
        } catch (e) {
            threw = e instanceof SpelError;
        }
        ok(`SpEL rejects ${bad}`, threw);
    }
    // method security inside the app
    const withMs = (anno: string[]) => app(`${authz(".anyRequest().authenticated()")}\n${FORM}`, usersBean(), { "ShopController.java": controller([EP.orders, { ...EP.remove, pre: "hasRole('ADMIN')" }, { ...EP.profile, pre: "hasRole('ADMIN') or #id == authentication.name" }]) }, anno);
    const on = withMs(["@EnableMethodSecurity"]);
    const off = withMs([]);
    const del = (a: App, u: string) => ((b) => (b.login(u), b.send({ method: "DELETE", path: "/orders/1", headers: { ...html, "X-CSRF-TOKEN": b.csrf()! } })))(new Browser(new Server(a)));
    eq("@PreAuthorize with @EnableMethodSecurity: user gets 403", status(del(on, "alice")), 403);
    eq("@PreAuthorize with @EnableMethodSecurity: admin gets 200", status(del(on, "admin")), 200);
    eq("@PreAuthorize without @EnableMethodSecurity is ignored", status(del(off, "alice")), 200);
    eq("@EnableGlobalMethodSecurity also works (deprecated)", status(del(withMs(["@EnableGlobalMethodSecurity(prePostEnabled = true)"]), "alice")), 403);
    const prof = (a: App, u: string, id: string) => ((b) => (b.login(u), b.get(`/users/${id}/profile`)))(new Browser(new Server(a)));
    eq("owner sees own profile", status(prof(on, "alice", "alice")), 200);
    eq("another user is refused", status(prof(on, "alice", "bob")), 403);
    eq("admin sees anyone", status(prof(on, "admin", "bob")), 200);
    const badSpel = withMs(["@EnableMethodSecurity"]);
    badSpel.endpoints.find((e) => e.pattern.includes("profile"))!.preAuthorize = "hasRole(";
    eq("an invalid expression is a 500", status(prof(badSpel, "alice", "alice")), 500);
    ok("method security denial is reported in the trace", /@PreAuthorize/.test(prof(on, "alice", "bob").steps.find((s) => s.filter === "Controller")!.note));
    eq("anonymous call hits the URL rule first (302)", status(hit(on, "GET", "/users/bob/profile")), 302);
}

// ======================= 10. Sessions =======================
{
    const base = (extra: string) => app(`${authz(".anyRequest().authenticated()")}\n${FORM}\n${extra}`);
    const idsAround = (a: App) => {
        const b = new Browser(new Server(a));
        b.get("/login");
        const before = b.jar["JSESSIONID"];
        b.login("alice");
        return [before, b.jar["JSESSIONID"]] as const;
    };
    const [b1, a1] = idsAround(base(""));
    ok("default: session id changes at login", !!b1 && !!a1 && b1 !== a1);
    const [b2, a2] = idsAround(base(".sessionManagement(s -> s.sessionFixation(f -> f.none()))"));
    ok("none(): id stays", !!b2 && b2 === a2);
    for (const s of ["newSession", "migrateSession", "changeSessionId"]) {
        const [x, y] = idsAround(base(`.sessionManagement(s -> s.sessionFixation(f -> f.${s}()))`));
        ok(`${s}(): id changes`, !!x && !!y && x !== y);
    }
    const fixation = (a: App) => {
        const b = new Browser(new Server(a));
        b.get("/login");
        const planted = b.jar["JSESSIONID"];
        b.login("alice");
        return status(b.fork({ JSESSIONID: planted }).get("/orders"));
    };
    eq("fixation: attacker with the planted id is anonymous by default", fixation(base("")), 302);
    eq("fixation: with none() the attacker is logged in", fixation(base(".sessionManagement(s -> s.sessionFixation(f -> f.none()))")), 200);
    // maximum sessions
    const one = base(".sessionManagement(s -> s.maximumSessions(1))");
    const sv = new Server(one.failure ? one : one);
    const A = new Browser(sv);
    const B = new Browser(sv);
    A.login("alice");
    eq("max 1: first session works", status(A.get("/orders")), 200);
    B.login("alice");
    eq("max 1: second login works", status(B.get("/orders")), 200);
    ok("max 1: first session is expired", /expired/.test(A.get("/orders").resp.body));
    const other = new Browser(sv);
    other.login("bob");
    eq("max 1 is per user: bob is unaffected", status(other.get("/orders")), 200);
    const two = base(".sessionManagement(s -> s.maximumSessions(2))");
    const sv2 = new Server(two);
    const [p, q] = [new Browser(sv2), new Browser(sv2)];
    p.login("alice");
    q.login("alice");
    eq("max 2: both sessions live", [status(p.get("/orders")), status(q.get("/orders"))], [200, 200]);
    const prevent = base(".sessionManagement(s -> s.maximumSessions(1).maxSessionsPreventsLogin(true))");
    const sv3 = new Server(prevent);
    const [m, n] = [new Browser(sv3), new Browser(sv3)];
    m.login("alice");
    const refused = n.login("alice");
    eq("preventsLogin: the second login is refused", header(refused, "Location"), "/login?error");
    eq("preventsLogin: the first session stays valid", status(m.get("/orders")), 200);
    // logout
    const lo = base('.logout(l -> l.logoutSuccessUrl("/goodbye").deleteCookies("JSESSIONID"))');
    const bl = new Browser(new Server(lo));
    bl.login("alice");
    const old = bl.jar["JSESSIONID"];
    const out = bl.send({ method: "POST", path: "/logout", headers: { ...html, "X-CSRF-TOKEN": bl.csrf()! } });
    eq("logout redirects", [status(out), header(out, "Location")], [302, "/goodbye"]);
    ok("logout deletes the cookie", out.resp.setCookies.some((c) => /^JSESSIONID=; Max-Age=0/.test(c)));
    eq("the old session id is dead", status(bl.fork({ JSESSIONID: old }).get("/orders")), 302);
    eq("the jar forgot the cookie", bl.jar["JSESSIONID"], undefined);
    const plainLogout = base("");
    const bp = new Browser(new Server(plainLogout));
    bp.login("alice");
    const outp = bp.send({ method: "POST", path: "/logout", headers: { ...html, "X-CSRF-TOKEN": bp.csrf()! } });
    eq("default logout goes to /login?logout", header(outp, "Location"), "/login?logout");
    ok("default logout does not delete the cookie", !outp.resp.setCookies.some((c) => c.startsWith("JSESSIONID=")));
    // stateless: logged in for one request, nothing remembered
    const st = app(`${authz(".anyRequest().authenticated()")}\n${FORM}\n.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))\n.csrf(c -> c.disable())`);
    const bs = new Browser(new Server(st));
    const lr = bs.send({ method: "POST", path: "/login", form: { username: "alice", password: "pw" }, headers: html });
    eq("stateless login redirects but sets no cookie", [status(lr), lr.resp.setCookies.filter((c) => c.startsWith("JSESSIONID")).length], [302, 0]);
}

// ======================= 11. Passwords =======================
{
    resetSalts();
    const h1 = bcryptEncode("pw");
    const h2 = bcryptEncode("pw");
    ok("bcrypt-like format: $2a$10$ + 53 chars", /^\$2a\$10\$[./A-Za-z0-9]{53}$/.test(h1) && h1.length === 60);
    ok("the same password gets a different hash each time (salt)", h1 !== h2);
    ok("both hashes match the password", bcryptMatches("pw", h1) && bcryptMatches("pw", h2));
    ok("a wrong password does not match", !bcryptMatches("pW", h1) && !bcryptMatches("", h1));
    ok("a plain string is not a bcrypt hash", !bcryptMatches("pw", "pw"));
    ok("a {bcrypt}-prefixed value is not read by a plain BCrypt encoder", !matches({ kind: "bcrypt", strength: 10 }, "pw", `{bcrypt}${h1}`));
    const del = { kind: "delegating", strength: 10 } as const;
    const enc = encode(del, "secret");
    ok("delegating encode gives {bcrypt}...", enc.startsWith("{bcrypt}$2a$10$"));
    ok("delegating matches its own output", matches(del, "secret", enc) && !matches(del, "other", enc));
    ok("delegating matches {noop}", matches(del, "x", "{noop}x") && !matches(del, "y", "{noop}x"));
    for (const [stored, msg] of [["plain", 'There is no PasswordEncoder mapped for the id "null"'], ["{unknown}abc", 'There is no PasswordEncoder mapped for the id "unknown"']] as const) {
        try {
            matches(del, "x", stored);
            fail(`delegating accepted ${stored}`);
        } catch (e) {
            eq(`delegating error for ${stored}`, e instanceof EncoderError && e.message, msg);
        }
    }
    ok("noop encoder compares plain text", matches({ kind: "noop", strength: 0 }, "a", "a") && !matches({ kind: "noop", strength: 0 }, "a", "b"));
    for (const kind of ["argon2", "pbkdf2", "scrypt"] as const) {
        const x = encode({ kind, strength: 0 }, "pw");
        ok(`${kind}: matches its own output only`, matches({ kind, strength: 0 }, "pw", x) && !matches({ kind, strength: 0 }, "no", x));
        ok(`${kind}: delegating reads its id`, matches(del, "pw", `{${kind}@SpringSecurity_v5_8}${x}`));
    }
    eq("describeStored", ["pw", "{noop}pw", h1, `{bcrypt}${h1}`].map(describeStored), ["plain", "noop", "bcrypt", "prefixed-bcrypt"]);
    // login behaviour per encoder/stored-value pair (the 12 combinations that matter)
    const login = (encoder: string, stored: string) => {
        const a = buildApp({
            "SecurityConfig.java": cfg(`${authz(".anyRequest().authenticated()")}\n${FORM}`, `${encoder ? `@Bean\nPasswordEncoder passwordEncoder() {\n return ${encoder};\n}\n\n` : ""}@Bean\nUserDetailsService users() {\n UserDetails a = User.withUsername("alice").password(${stored}).roles("USER").build();\n return new InMemoryUserDetailsManager(a);\n}`),
            "ShopController.java": controller(ALL_EPS),
        });
        const b = new Browser(new Server(a));
        const r = b.login("alice");
        return r.resp.status === 500 ? "500" : header(r, "Location") === "/login?error" ? "denied" : "ok";
    };
    eq("no bean, plain password: 500", login("", '"pw"'), "500");
    eq("no bean, {noop}: ok", login("", '"{noop}pw"'), "ok");
    eq("NoOp bean, plain: ok", login("NoOpPasswordEncoder.getInstance()", '"pw"'), "ok");
    eq("BCrypt bean, plain: denied", login("new BCryptPasswordEncoder()", '"pw"'), "denied");
    eq("BCrypt bean, {noop}: denied", login("new BCryptPasswordEncoder()", '"{noop}pw"'), "denied");
    eq("Delegating bean, plain: 500", login("PasswordEncoderFactories.createDelegatingPasswordEncoder()", '"pw"'), "500");
    eq("Delegating bean, {noop}: ok", login("PasswordEncoderFactories.createDelegatingPasswordEncoder()", '"{noop}pw"'), "ok");
    eq("Argon2 bean, plain: denied", login("Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8()", '"pw"'), "denied");
    eq("unknown {id}: 500", login("PasswordEncoderFactories.createDelegatingPasswordEncoder()", '"{md5}abc"'), "500");
}

// ======================= 12. Missions =======================
let wrongRejected = 0;
let probesRun = 0;
{
    eq("seven worlds", WORLDS.length, 7);
    ok("about 33 missions", missions.length >= 32 && missions.length <= 36, String(missions.length));
    eq("unique mission ids", new Set(missions.map((m) => m.id)).size, missions.length);
    for (let w = 0; w < WORLDS.length; w++) ok(`world ${w} has missions`, missions.some((m) => m.world === w));
    const sorted = missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world);
    ok("missions are ordered by world", sorted);
    for (const m of missions) {
        const tag = `mission ${m.id}`;
        ok(`${tag}: has story, goal, hint, learned`, [m.story, m.goal, m.hint, m.learned, m.title].every((t) => t.length > 10 || t === m.title));
        ok(`${tag}: quiz has 3 distinct options and a valid answer`, m.quiz.options.length === 3 && new Set(m.quiz.options).size === 3 && Number.isInteger(m.quiz.answer) && m.quiz.answer >= 0 && m.quiz.answer < 3);
        ok(`${tag}: has probes and at least one editable file`, m.probes.length >= 2 && m.files.some((f) => f.editable));
        ok(`${tag}: ids are lowercase words`, /^[a-z0-9-]+$/.test(m.id));
        ok(`${tag}: no plain language problems (no em dashes)`, !/\u2014/.test(m.story + m.goal + m.hint + m.learned));
        const start = checkMission(m, filesOf(m));
        ok(`${tag}: NOT solved at the start`, !start.passed, start.outcomes.map((o) => o.ok).join());
        const sol = checkMission(m, solutionFiles(m));
        ok(`${tag}: solved by its solution`, sol.passed, `${sol.app.failure?.message ?? ""} ${sol.outcomes.filter((o) => !o.ok).map((o) => o.label + " -> " + o.detail).join("; ")}`);
        probesRun += sol.outcomes.length;
        // the solution only edits editable files
        for (const name of Object.keys(m.fix)) ok(`${tag}: fix edits an editable file (${name})`, !!m.files.find((f) => f.name === name)?.editable);
        // every wrong config must change the file and be rejected
        const solved = solutionFiles(m);
        for (const w of m.wrong) {
            let text: string;
            try {
                text = applyEdit(solved[w.file], w.from, w.to);
            } catch (e) {
                fail(`${tag}: wrong edit does not apply (${w.why}): ${(e as Error).message}`);
                continue;
            }
            ok(`${tag}: wrong edit changes the file (${w.why})`, text !== solved[w.file]);
            const r = checkMission(m, { ...solved, [w.file]: text });
            ok(`${tag}: wrong config is rejected (${w.why})`, !r.passed);
            wrongRejected++;
        }
        ok(`${tag}: has at least 2 wrong configs`, m.wrong.length >= 2);
        // quiz answers are not always the first option (rotation works)
    }
    const answers = missions.map((m) => m.quiz.answer);
    ok("quiz answers are spread over all three positions", [0, 1, 2].every((i) => answers.filter((a) => a === i).length >= 5));
    ok("at least 40 wrong configs rejected", wrongRejected >= 40, String(wrongRejected));
    // an empty or garbage answer never solves anything
    let junk = 0;
    for (const m of missions) {
        for (const [name, text] of [["empty", ""], ["not java", "this is not java {"]] as const) {
            const files = filesOf(m);
            for (const f of m.files) if (f.editable) files[f.name] = text;
            // bcrypt-prefix: deleting the PasswordEncoder bean also works, because the default encoder is the delegating one
            const expectSolved = m.id === "bcrypt-prefix" && name === "empty";
            ok(`mission ${m.id}: ${name} files ${expectSolved ? "solve it (no bean means the default delegating encoder)" : "do not solve it"}`, checkMission(m, files).passed === expectSolved);
            junk++;
        }
    }
    // the hint text exists and the hint button replaces only editable files
    for (const m of missions) for (const f of m.files) if (!f.editable) ok(`mission ${m.id}: read-only ${f.name} is unchanged by the solution`, solutionFiles(m)[f.name] === f.text);
    // no one wrote the banned word anywhere in the lab's data: checked by the repository scan, not here
    // controller generator round trip
    const cc = buildApp({ "ShopController.java": controller([{ method: "GET", path: "/users/{id}/profile", body: 'He said "hi"', pre: "hasRole('X')" }]) });
    eq("controller generator round trip", [cc.endpoints[0].pattern, cc.endpoints[0].body, cc.endpoints[0].preAuthorize, cc.endpoints[0].params], ["/users/{id}/profile", 'He said "hi"', "hasRole('X')", { id: "id" }]);
    ok("junk answers were tried", junk === missions.length * 2);
}

if (failed) {
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(`all good: ${missions.length} missions in ${WORLDS.length} worlds are solvable and none is solved at the start (${probesRun} probes pass on the solutions), ${wrongRejected} wrong configs rejected, ${checks} checks on the parser, path patterns, filter chain (401/403/302), CSRF, CORS, JWT, SpEL and sessions`);
