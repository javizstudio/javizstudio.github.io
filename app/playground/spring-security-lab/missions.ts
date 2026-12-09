// Spring Security Lab missions: 33 missions in 7 worlds, on a small online shop (Spring Boot 3, Spring Security 6).
// Each mission is checked by building the player's files into an app (app.ts) and sending real requests through the
// simulated filter chain (engine.ts). A mission is done when every probe passes.
//
// Checked against (Spring Security reference, fetched while building this lab):
//   https://docs.spring.io/spring-security/reference/servlet/authorization/authorize-http-requests.html  (matcher order, deny by default, HttpMethod matchers)
//   https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html                          (CsrfFilter flow, session vs cookie repository, X-XSRF-TOKEN, deferred token)
//   https://docs.spring.io/spring-security/reference/servlet/integrations/cors.html                      (CorsFilter before Spring Security, UrlBasedCorsConfigurationSource, cors(withDefaults()))
//   https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html             (issuer-uri, jwk-set-uri, audiences property, JwtAuthenticationToken)
//   https://docs.spring.io/spring-security/reference/servlet/authorization/method-security.html          (@EnableMethodSecurity, @PreAuthorize, 403 via ExceptionTranslationFilter)
//   https://docs.spring.io/spring-security/reference/features/authentication/password-storage.html       (DelegatingPasswordEncoder, {id}encodedPassword format, adaptive hashes)
//   https://docs.spring.io/spring-security/reference/servlet/authentication/session-management.html      (session fixation strategies, maximumSessions, deleteCookies)
//   https://docs.spring.io/spring-security/reference/servlet/exploits/headers.html                       (default headers, frameOptions)
// Not verified from the docs pages above, written from knowledge of the Spring Security source and marked as such in the lab:
// the exact 401/403 entry-point choice when both formLogin and httpBasic are on, bcrypt-like strings (simulated), and the status
// code of an expired concurrent session.

import { rotateQuiz } from "../python-course/kit";
import type { SimMission } from "../components/sim";
import { buildApp, type App, type Files } from "./app";
import { probe, req, runProbes, type Outcome, type Probe } from "./browser";
import { describeStored, isHashed } from "./crypto-sim";
import { BASIC, DB_SERVICE, EP, FORM, JWT_PROPS, cfg, controller, dataSql, usersBean, type Ep } from "./javasrc";

export const WORLDS = [
    { icon: "🔒", title: "Locked by default", summary: "What Spring Boot does the moment you add the starter, and what your own chain changes." },
    { icon: "🚦", title: "Rules and roles", summary: "authorizeHttpRequests: matcher order, anyRequest last, HTTP methods, ROLE_ and authorities." },
    { icon: "🔑", title: "Passwords", summary: "Never plain text: password encoders, {bcrypt} prefixes and the DelegatingPasswordEncoder." },
    { icon: "🍪", title: "Login and sessions", summary: "Custom login pages, session fixation, one session per user, and logging out properly." },
    { icon: "🎫", title: "Tokens and JWT", summary: "A resource server: stateless APIs, issuer, audience, scopes and a roles claim." },
    { icon: "🛡", title: "CSRF and CORS", summary: "Why POSTs need a token, webhooks, single-page apps, preflight requests and cookies across origins." },
    { icon: "🧰", title: "Methods, headers and old APIs", summary: "@PreAuthorize, security headers, and moving off antMatchers and WebSecurityConfigurerAdapter." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 4, icon: "🚪", title: "Door Keeper" },
    { from: 10, icon: "🔑", title: "Password Keeper" },
    { from: 17, icon: "🍪", title: "Session Guard" },
    { from: 23, icon: "🎫", title: "Token Guard" },
    { from: 29, icon: "🛡", title: "Security Engineer" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏰", title: "Spring Security Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type FileSpec = { name: string; text: string; editable: boolean };
/** [from, to]: replace the first `from`. In `to`, ⏎ means "new line with the same indent as the line of `from`". An empty `to` removes that line. */
export type Edit = [string, string];
export type Wrong = { file: string; from: string; to: string; why: string };

export type Mission = SimMission & {
    hint: string;
    files: FileSpec[];
    /** How to turn the starting files into a solution: a list of edits, or the whole new text */
    fix: Record<string, Edit[] | string>;
    wrong: Wrong[];
    probes: Probe[];
};

export function applyEdit(text: string, from: string, to: string): string {
    const i = text.indexOf(from);
    if (i < 0) throw new Error(`edit: "${from}" not found`);
    const lineStart = text.lastIndexOf("\n", i) + 1;
    const indent = /^ */.exec(text.slice(lineStart))![0];
    if (to === "") {
        let lineEnd = text.indexOf("\n", i);
        if (lineEnd < 0) lineEnd = text.length - 1;
        return text.slice(0, lineStart) + text.slice(lineEnd + 1);
    }
    return text.slice(0, i) + to.replace(/⏎/g, "\n" + indent) + text.slice(i + from.length);
}

export const filesOf = (m: Mission): Files => Object.fromEntries(m.files.map((f) => [f.name, f.text]));

export function solutionFiles(m: Mission): Files {
    const out = filesOf(m);
    for (const [name, fix] of Object.entries(m.fix)) {
        if (typeof fix === "string") out[name] = fix;
        else out[name] = fix.reduce((t, [a, b]) => applyEdit(t, a, b), out[name]);
    }
    return out;
}

export function checkMission(m: Mission, files: Files): { app: App; outcomes: Outcome[]; passed: boolean } {
    const app = buildApp(files);
    const outcomes = app.failure ? m.probes.map((p) => ({ label: p.label, ok: false, detail: "the app does not start", req: null, result: null })) : runProbes(app, m.probes);
    return { app, outcomes, passed: !app.failure && outcomes.every((o) => o.ok) };
}

// ---------- building blocks ----------
const SEC = "SecurityConfig.java";
const CTL = "ShopController.java";
const PROPS = "application.properties";
const sec = (text: string, editable = true): FileSpec => ({ name: SEC, text, editable });
const ctl = (eps: Ep[], editable = false): FileSpec => ({ name: CTL, text: controller(eps), editable });
const users = usersBean();
const authz = (rules: string) => `.authorizeHttpRequests(auth -> auth\n${rules.trim().split("\n").map((l) => "    " + l.trim()).join("\n")}\n)`;
const AUTH_ONLY = authz(".anyRequest().authenticated()");
const PUBLIC_AUTH = authz(`.requestMatchers("/public/**").permitAll()\n.anyRequest().authenticated()`);
const lines = (...l: string[]) => l.join("\n");

const loggedIn = (label: string, as: string, path: string, body?: string) => req(label, path, { status: 200, ...(body ? { body } : {}) }, { as });
const mission = (m: Omit<Mission, "world"> & { world: number }): Mission => m;

const CORS_BEAN = (origins: string, methods: string, headers: string, creds = false) => `@Bean
public UrlBasedCorsConfigurationSource corsConfigurationSource() {
    CorsConfiguration config = new CorsConfiguration();
    config.setAllowedOrigins(List.of(${origins}));
    config.setAllowedMethods(List.of(${methods}));
    config.setAllowedHeaders(List.of(${headers}));${creds ? "\n    config.setAllowCredentials(true);" : ""}
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", config);
    return source;
}`;

const APP = "https://app.example.com";
const EVIL = "https://evil.example";

const JWT_RES = `.oauth2ResourceServer(oauth2 -> oauth2\n    .jwt(Customizer.withDefaults())\n)`;
const JWT_FULL_PROPS = `${JWT_PROPS}spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.example.com\n`;
const JWT_AUD_PROPS = `${JWT_FULL_PROPS}spring.security.oauth2.resourceserver.jwt.audiences=orders-api\n`;

const bcryptUsers = usersBean('encoder.encode("pw")', "PasswordEncoder encoder");

// ---------- the missions ----------
const basics: Mission[] = [
    // ======================= World 0: Locked by default =======================
    mission({
        id: "generated-user",
        world: 0,
        icon: "🔒",
        title: "The generated password",
        story: "You add spring-boot-starter-security and start the app. Nothing is public any more. The console prints a line: \"Using generated security password: …\" for a user called user. A new password every start is not much fun for a team.",
        goal: "Set your own user in application.properties: name dev, password dev123. Log in as dev and open /orders.",
        hint: "Two lines: spring.security.user.name=dev and spring.security.user.password=dev123.",
        learned: "With only the starter, Boot protects everything with a login page and HTTP Basic, and makes one user with a random password. spring.security.user.* changes that user. It is for demos. Real apps define a UserDetailsService.",
        quiz: { question: "What does Spring Boot do when you add the security starter and write no configuration?", options: ["Requires a login for every request and creates one generated user", "Leaves every URL open until you add rules", "Only protects URLs that start with /admin"], answer: 0 },
        files: [
            { name: PROPS, text: "# spring-boot-starter-security is on the classpath. Nothing else is configured.\n# Boot makes one user called \"user\" with a random password (see the console).\n# Set your own user here:\n\n", editable: true },
            ctl([EP.home, EP.orders]),
        ],
        fix: { [PROPS]: "# spring-boot-starter-security is on the classpath. Nothing else is configured.\n# Boot makes one user called \"user\" with a random password (see the console).\n# Set your own user here:\nspring.security.user.name=dev\nspring.security.user.password=dev123\n" },
        wrong: [
            { file: PROPS, from: "spring.security.user.password=dev123", to: "spring.security.user.pasword=dev123", why: "A typo in the property name is silently ignored: the password stays random." },
            { file: PROPS, from: "spring.security.user.name=dev", to: "spring.security.user.name=developer", why: "Wrong user name." },
            { file: PROPS, from: "spring.security.user.password=dev123", to: "spring.security.user.password=dev321", why: "Wrong password." },
        ],
        probes: [req("dev logs in and opens /orders", "/orders", { status: 200, body: "Your orders" }, { as: "dev", pw: "dev123" }), req("Visitors are still sent to the login page", "/orders", { status: 302, location: "/login" })],
    }),
    mission({
        id: "permit-public",
        world: 0,
        icon: "🚪",
        title: "Open the front door",
        story: "The shop's opening hours page is locked too. Visitors must log in just to read when you are open. You have a SecurityFilterChain bean, but every request must be authenticated.",
        goal: "Let everyone open /public/** without logging in. Everything else still needs a login.",
        hint: "Add .requestMatchers(\"/public/**\").permitAll() above anyRequest().",
        learned: "requestMatchers(\"/public/**\").permitAll() opens a path for everybody. The pattern must match the path: \"/public\" does not match /public/info, \"/public/**\" does.",
        quiz: { question: "Which pattern matches /public/info?", options: ["/public/**", "/public", "/pubic/**"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM, BASIC), users)), ctl([EP.info, EP.orders])],
        fix: { [SEC]: [[".anyRequest().authenticated()", '.requestMatchers("/public/**").permitAll()⏎.anyRequest().authenticated()']] },
        wrong: [
            { file: SEC, from: '"/public/**"', to: '"/public"', why: "/public does not match /public/info." },
            { file: SEC, from: '"/public/**"', to: '"/pubic/**"', why: "A typo in the path." },
            { file: SEC, from: ".anyRequest().authenticated()", to: ".anyRequest().permitAll()", why: "That opens the whole app, including /orders." },
        ],
        probes: [req("A visitor can read /public/info", "/public/info", { status: 200, body: "Opening hours" }), req("A visitor is sent to the login page for /orders", "/orders", { status: 302, location: "/login" }), loggedIn("alice logs in and opens /orders", "alice", "/orders", "Your orders")],
    }),
    mission({
        id: "api-401",
        world: 0,
        icon: "🔔",
        title: "401 for scripts, login page for browsers",
        story: "A mobile app calls /api/me and sends no cookies. Today it gets a redirect to an HTML login page, which it cannot use. It should get 401 and a hint about how to log in.",
        goal: "Let API clients log in with HTTP Basic (401 with WWW-Authenticate: Basic when they send nothing), and keep the login page for browsers.",
        hint: "Add .httpBasic(Customizer.withDefaults()) next to formLogin.",
        learned: "formLogin redirects to /login (302). httpBasic answers 401 with WWW-Authenticate: Basic. With both, Spring picks by the request: browsers (Accept: text/html) get the redirect, API clients get 401.",
        quiz: { question: "An unauthenticated JSON client calls a chain that has only formLogin. What does it get?", options: ["302 redirect to /login", "401 with WWW-Authenticate", "200 with an empty body"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM), users)), ctl([EP.me, EP.orders])],
        fix: { [SEC]: [[FORM, `${FORM}⏎${BASIC}`]] },
        wrong: [
            { file: SEC, from: BASIC, to: ".httpBasic(basic -> basic.disable())", why: "disable() turns Basic off again." },
            { file: SEC, from: FORM, to: "", why: "Without formLogin the browser gets 401 instead of the login page." },
        ],
        probes: [
            req("An API client without credentials gets 401 and a Basic challenge", "/api/me", { status: 401, header: ["WWW-Authenticate", /^Basic/] }, { accept: "application/json" }),
            req("alice calls the API with Basic credentials", "/api/me", { status: 200 }, { basic: ["alice", "pw"] }),
            req("A wrong Basic password gets 401", "/api/me", { status: 401 }, { basic: ["alice", "nope"] }),
            req("A browser is still sent to the login page", "/api/me", { status: 302, location: "/login" }),
        ],
    }),
    mission({
        id: "forgot-rules",
        world: 0,
        icon: "🕳",
        title: "The chain with no rules",
        story: "You wrote your own SecurityFilterChain with formLogin. Then someone opens /orders without logging in and sees the data. Boot's default protection is gone: your bean replaced it, and you never said which requests need a login.",
        goal: "Make /orders require a login again.",
        hint: "Add .authorizeHttpRequests(auth -> auth.anyRequest().authenticated()).",
        learned: "A SecurityFilterChain bean replaces Boot's default chain. Without authorizeHttpRequests there is no AuthorizationFilter at all, so every request is allowed. Rules that do not match a request deny it, so end with anyRequest().",
        quiz: { question: "Your chain has formLogin but no authorizeHttpRequests. Who may open /orders?", options: ["Everybody", "Only logged-in users", "Nobody"], answer: 0 },
        files: [sec(cfg(FORM, users)), ctl([EP.home, EP.orders])],
        fix: { [SEC]: [[FORM, `.authorizeHttpRequests(auth -> auth⏎    .anyRequest().authenticated()⏎)⏎${FORM}`]] },
        wrong: [
            { file: SEC, from: ".anyRequest().authenticated()", to: ".anyRequest().permitAll()", why: "permitAll() lets everybody in." },
            { file: SEC, from: ".anyRequest().authenticated()", to: ".anyRequest().denyAll()", why: "Nobody could log in and see anything." },
            { file: SEC, from: ".anyRequest().authenticated()", to: '.requestMatchers("/admin/**").authenticated()', why: "A request that matches no rule is denied, so alice gets 403 on /orders." },
        ],
        probes: [req("A visitor is sent to the login page for /orders", "/orders", { status: 302, location: "/login" }), loggedIn("alice logs in and opens /orders", "alice", "/orders", "Your orders"), req("A visitor cannot open / either", "/", { status: 302, location: "/login" })],
    }),

    // ======================= World 1: Rules and roles =======================
    mission({
        id: "admin-only",
        world: 1,
        icon: "👑",
        title: "Admins only",
        story: "The page /admin/users lists every customer. Right now any logged-in user can open it. alice is a USER, admin is an ADMIN.",
        goal: "Only users with the role ADMIN may open /admin/**. Visitors still go to the login page. Other pages stay as they are.",
        hint: 'Add .requestMatchers("/admin/**").hasRole("ADMIN") above anyRequest().',
        learned: 'hasRole("ADMIN") checks for the authority ROLE_ADMIN. A logged-in user without it gets 403 (Forbidden). A visitor gets the login redirect or a 401, because logging in could help.',
        quiz: { question: "alice is logged in but lacks the role. What does she get?", options: ["403 Forbidden", "401 Unauthorized", "302 to /login"], answer: 0 },
        files: [sec(cfg(lines(PUBLIC_AUTH, FORM), users)), ctl([EP.info, EP.orders, EP.admin])],
        fix: { [SEC]: [[".anyRequest().authenticated()", '.requestMatchers("/admin/**").hasRole("ADMIN")⏎.anyRequest().authenticated()']] },
        wrong: [
            { file: SEC, from: 'hasRole("ADMIN")', to: 'hasRole("USER")', why: "alice has USER too." },
            { file: SEC, from: 'hasRole("ADMIN")', to: 'hasAuthority("ADMIN")', why: "The authority is ROLE_ADMIN, not ADMIN, so even admin gets 403." },
            { file: SEC, from: 'hasRole("ADMIN")', to: "authenticated()", why: "Any logged-in user passes." },
        ],
        probes: [
            req("alice (USER) gets 403 on /admin/users", "/admin/users", { status: 403 }, { as: "alice" }),
            req("admin gets 200", "/admin/users", { status: 200, body: "User list" }, { as: "admin" }),
            req("A visitor is sent to the login page", "/admin/users", { status: 302, location: "/login" }),
            loggedIn("alice can still open /orders", "alice", "/orders"),
        ],
    }),
    mission({
        id: "first-match",
        world: 1,
        icon: "🥇",
        title: "The first match wins",
        story: "Only admins may open /orders/admin/export. The rules are there, but alice can still download the file. Spring checks the rules from the top and uses the first one that matches.",
        goal: "Only admins may open /orders/admin/**. Other /orders pages stay open to every logged-in user.",
        hint: "Put the more specific rule (/orders/admin/**) above the general one (/orders/**).",
        learned: "authorizeHttpRequests rules are checked top to bottom and the first match decides. Write the most specific rules first and the general ones last.",
        quiz: { question: "Rules: /orders/** authenticated(), then /orders/admin/** hasRole(ADMIN). Who can open /orders/admin/export?", options: ["Any logged-in user, the first rule matches", "Only admins, the second rule is more specific", "Nobody, the rules conflict"], answer: 0 },
        files: [
            sec(cfg(lines(authz(`.requestMatchers("/orders/**").authenticated()\n.requestMatchers("/orders/admin/**").hasRole("ADMIN")\n.anyRequest().authenticated()`), FORM), users)),
            ctl([EP.orders, EP.order, EP.export]),
        ],
        fix: { [SEC]: cfg(lines(authz(`.requestMatchers("/orders/admin/**").hasRole("ADMIN")\n.requestMatchers("/orders/**").authenticated()\n.anyRequest().authenticated()`), FORM), users) },
        wrong: [
            { file: SEC, from: 'hasRole("ADMIN")', to: "permitAll()", why: "Everybody could download the export." },
            { file: SEC, from: '"/orders/admin/**"', to: '"/orders/admin"', why: "/orders/admin does not match /orders/admin/export, so the general rule wins." },
        ],
        probes: [
            req("alice gets 403 on /orders/admin/export", "/orders/admin/export", { status: 403 }, { as: "alice" }),
            req("admin gets 200", "/orders/admin/export", { status: 200 }, { as: "admin" }),
            loggedIn("alice can open /orders/1", "alice", "/orders/1"),
            req("A visitor is sent to the login page", "/orders/admin/export", { status: 302, location: "/login" }),
        ],
    }),
    mission({
        id: "any-last",
        world: 1,
        icon: "🏁",
        title: "anyRequest goes last",
        story: "The app does not even start. The console says: Can't configure requestMatchers after anyRequest. anyRequest() means \"everything else\", so nothing can come after it.",
        goal: "Fix the order so the app starts: /admin/** is for ADMIN, everything else needs a login.",
        hint: "Move the anyRequest() line to the end of the rules.",
        learned: "anyRequest() must be the last rule. Spring throws an IllegalStateException at start-up if you add a matcher after it. Be careful with a catch-all pattern like \"/**\" too: it is allowed anywhere, and it hides every rule below it.",
        quiz: { question: "What happens if requestMatchers(...) comes after anyRequest()?", options: ["The app fails to start", "The later rule is ignored quietly", "The later rule wins"], answer: 0 },
        files: [sec(cfg(lines(authz(`.anyRequest().authenticated()\n.requestMatchers("/admin/**").hasRole("ADMIN")`), FORM), users)), ctl([EP.orders, EP.admin])],
        fix: { [SEC]: cfg(lines(authz(`.requestMatchers("/admin/**").hasRole("ADMIN")\n.anyRequest().authenticated()`), FORM), users) },
        wrong: [
            { file: SEC, from: '.requestMatchers("/admin/**").hasRole("ADMIN")', to: '.requestMatchers("/**").authenticated()⏎.requestMatchers("/admin/**").hasRole("ADMIN")', why: 'The pattern "/**" matches everything, so the admin rule below it is never reached.' },
            { file: SEC, from: ".anyRequest().authenticated()", to: ".anyRequest().authenticated()⏎.anyRequest().denyAll()", why: "anyRequest() twice is also an error." },
        ],
        probes: [req("alice gets 403 on /admin/users", "/admin/users", { status: 403 }, { as: "alice" }), req("admin gets 200", "/admin/users", { status: 200 }, { as: "admin" }), loggedIn("alice can open /orders", "alice", "/orders")],
    }),
    mission({
        id: "http-methods",
        world: 1,
        icon: "🔀",
        title: "Same URL, different method",
        story: "Every logged-in user may list and create orders. But DELETE /orders/{id} must be for admins only.",
        goal: "Keep GET and POST on /orders open to logged-in users. Only ADMIN may send DELETE to /orders/**.",
        hint: 'Add .requestMatchers(HttpMethod.DELETE, "/orders/**").hasRole("ADMIN") above the /orders/** rule.',
        learned: 'requestMatchers(HttpMethod.DELETE, "/orders/**") matches one method only. Use it to give reading, writing and deleting different rules on the same path.',
        quiz: { question: 'What does requestMatchers(HttpMethod.GET, "/orders/**") match?', options: ["Only GET requests under /orders", "Every method under /orders", "Only requests with a ?GET parameter"], answer: 0 },
        files: [sec(cfg(lines(authz(`.requestMatchers("/orders/**").authenticated()\n.anyRequest().authenticated()`), FORM), users)), ctl([EP.orders, EP.create, EP.remove])],
        fix: { [SEC]: [['.requestMatchers("/orders/**").authenticated()', '.requestMatchers(HttpMethod.DELETE, "/orders/**").hasRole("ADMIN")⏎.requestMatchers("/orders/**").authenticated()']] },
        wrong: [
            { file: SEC, from: "HttpMethod.DELETE", to: "HttpMethod.GET", why: "That locks reading instead of deleting." },
            { file: SEC, from: '.requestMatchers(HttpMethod.DELETE, "/orders/**").hasRole("ADMIN")', to: '.requestMatchers("/orders/**").hasRole("ADMIN")', why: "Without the method, alice cannot even read her orders." },
        ],
        probes: [loggedIn("alice lists her orders", "alice", "/orders"), req("alice creates an order (with the CSRF token)", "/orders", { status: 200, body: "Order created" }, { as: "alice", method: "POST" }), req("alice cannot DELETE: 403", "/orders/1", { status: 403 }, { as: "alice", method: "DELETE" }), req("admin can DELETE", "/orders/1", { status: 200, body: "Order deleted" }, { as: "admin", method: "DELETE" })],
    }),
    mission({
        id: "role-prefix",
        world: 1,
        icon: "🏷",
        title: "ROLE_ is added for you",
        story: 'You wrote hasRole("ROLE_ADMIN"). The app refuses to start with an IllegalArgumentException. Spring adds the ROLE_ prefix by itself.',
        goal: "Fix the rule so the app starts and admin (role ADMIN) can open /admin/users while alice cannot.",
        hint: 'Write hasRole("ADMIN"). The role is ADMIN, the stored authority is ROLE_ADMIN.',
        learned: 'A role is an authority with the ROLE_ prefix. hasRole("ADMIN") checks for the authority ROLE_ADMIN. hasAuthority("ROLE_ADMIN") means the same. In the DSL, hasRole("ROLE_ADMIN") is rejected. (In @PreAuthorize expressions, a ROLE_ prefix you add is tolerated.)',
        quiz: { question: 'Which authority does hasRole("EDITOR") check for?', options: ["ROLE_EDITOR", "EDITOR", "ROLE_ROLE_EDITOR"], answer: 0 },
        files: [sec(cfg(lines(authz(`.requestMatchers("/admin/**").hasRole("ROLE_ADMIN")\n.anyRequest().authenticated()`), FORM), users)), ctl([EP.orders, EP.admin])],
        fix: { [SEC]: [['hasRole("ROLE_ADMIN")', 'hasRole("ADMIN")']] },
        wrong: [
            { file: SEC, from: 'hasRole("ADMIN")', to: 'hasRole("ROLE_ADMIN")', why: "Spring refuses ROLE_ inside hasRole(...)." },
            { file: SEC, from: 'hasRole("ADMIN")', to: 'hasRole("Admin")', why: "Authorities are case sensitive." },
            { file: SEC, from: 'hasRole("ADMIN")', to: 'hasAuthority("ADMIN")', why: "The authority is ROLE_ADMIN." },
        ],
        probes: [req("alice gets 403 on /admin/users", "/admin/users", { status: 403 }, { as: "alice" }), req("admin gets 200", "/admin/users", { status: 200 }, { as: "admin" })],
    }),
    mission({
        id: "authorities",
        world: 1,
        icon: "🎟",
        title: "Fine-grained authorities",
        story: "Instead of roles, this app gives users permissions: alice has orders:read, writer has orders:read and orders:write. The rules use hasRole, so nobody gets in.",
        goal: "alice may read orders but not create them. writer may do both.",
        hint: "Permissions are not roles: use hasAuthority(...) instead of hasRole(...).",
        learned: 'Use hasAuthority("orders:write") for plain permissions. hasRole adds ROLE_ in front, so hasRole("orders:write") looks for ROLE_orders:write, which nobody has.',
        quiz: { question: 'Which call checks for the permission "orders:read" exactly as written?', options: ['hasAuthority("orders:read")', 'hasRole("orders:read")', 'hasRole("ROLE_orders:read")'], answer: 0 },
        files: [
            sec(
                cfg(
                    lines(authz(`.requestMatchers(HttpMethod.GET, "/orders/**").hasRole("orders:read")\n.requestMatchers(HttpMethod.POST, "/orders").hasRole("orders:write")\n.anyRequest().denyAll()`), FORM),
                    `@Bean
public UserDetailsService users() {
    UserDetails alice = User.withUsername("alice").password("{noop}pw").authorities("orders:read").build();
    UserDetails writer = User.withUsername("writer").password("{noop}pw").authorities("orders:read", "orders:write").build();
    return new InMemoryUserDetailsManager(alice, writer);
}`,
                ),
            ),
            ctl([EP.orders, EP.create]),
        ],
        fix: { [SEC]: [['hasRole("orders:read")', 'hasAuthority("orders:read")'], ['hasRole("orders:write")', 'hasAuthority("orders:write")']] },
        wrong: [
            { file: SEC, from: 'hasAuthority("orders:write")', to: 'hasAnyAuthority("orders:read", "orders:write")', why: "That lets alice write too." },
            { file: SEC, from: 'hasAuthority("orders:read")', to: 'hasAuthority("orders:write")', why: "alice could no longer read." },
        ],
        probes: [loggedIn("alice reads orders", "alice", "/orders"), req("alice cannot create orders: 403", "/orders", { status: 403 }, { as: "alice", method: "POST" }), req("writer creates an order", "/orders", { status: 200 }, { as: "writer", method: "POST" }), loggedIn("writer reads orders", "writer", "/orders")],
    }),

    // ======================= World 2: Passwords =======================
    mission({
        id: "no-plain-text",
        world: 2,
        icon: "🔑",
        title: "No plain text, ever",
        story: "The shop stores passwords as plain text with NoOpPasswordEncoder. If the database leaks, every password leaks with it, and people reuse passwords.",
        goal: "Store passwords hashed with BCrypt, and keep login working.",
        hint: "Make the PasswordEncoder bean return new BCryptPasswordEncoder(), take it as a parameter in users(), and call encoder.encode(\"pw\") for each password.",
        learned: "Store passwords with a slow, salted one-way hash such as BCrypt. The same password gives a different hash each time (random salt), and the encoder checks a login with matches(raw, stored). NoOpPasswordEncoder is for tests only. (This lab simulates BCrypt. It is not real bcrypt.)",
        quiz: { question: "Why is bcrypt a better choice than SHA-256 for passwords?", options: ["It is deliberately slow and salted, so guessing is expensive", "It produces shorter output", "It can be reversed if you lose the password"], answer: 0 },
        files: [
            sec(cfg(lines(AUTH_ONLY, FORM), `@Bean\npublic PasswordEncoder passwordEncoder() {\n    return NoOpPasswordEncoder.getInstance();\n}\n\n${usersBean('"pw"')}`)),
            ctl([EP.orders]),
        ],
        fix: { [SEC]: cfg(lines(AUTH_ONLY, FORM), `@Bean\npublic PasswordEncoder passwordEncoder() {\n    return new BCryptPasswordEncoder();\n}\n\n${bcryptUsers}`) },
        wrong: [
            { file: SEC, from: "new BCryptPasswordEncoder()", to: "NoOpPasswordEncoder.getInstance()", why: "A hash stored for a no-op encoder never matches the typed password." },
            { file: SEC, from: 'encoder.encode("pw")', to: '"pw"', why: "BCrypt cannot read a plain password, so login fails." },
            { file: SEC, from: "new BCryptPasswordEncoder()", to: "new BCryptPasswordEncoder(2)", why: "BCrypt strength must be 4 to 31." },
        ],
        probes: [
            loggedIn("alice logs in with her password", "alice", "/orders"),
            probe("No stored password is plain text", (b) => {
                const bad = b.app.users.filter((u) => describeStored(u.password) !== "bcrypt");
                return { ok: b.app.users.length > 0 && bad.length === 0, detail: b.app.users.length ? b.app.users.map((u) => `${u.name}: ${u.password.slice(0, 14)}…`).join(", ") : "no users" };
            }),
            probe("A wrong password is refused", (b) => {
                const r = b.login("alice", "nope");
                return { ok: r.resp.headers.some(([k, v]) => k === "Location" && v === "/login?error"), detail: `got ${r.resp.status}` };
            }),
        ],
    }),
    mission({
        id: "no-encoder-bean",
        world: 2,
        icon: "💥",
        title: "There is no PasswordEncoder mapped",
        story: 'You store plain passwords in the user list and define no PasswordEncoder bean. Login ends in a 500 with: There is no PasswordEncoder mapped for the id "null".',
        goal: "Make login work, and make sure no password is stored as plain text.",
        hint: "Define a PasswordEncoder bean (BCrypt, or PasswordEncoderFactories.createDelegatingPasswordEncoder()) and encode the passwords with it.",
        learned: "With no PasswordEncoder bean, Spring uses a DelegatingPasswordEncoder. It expects stored passwords like {bcrypt}$2a$... and throws when the {id} prefix is missing. Define the encoder bean yourself and encode the passwords with it.",
        quiz: { question: "A stored password has no {id} prefix and the encoder is the default DelegatingPasswordEncoder. What happens at login?", options: ["IllegalArgumentException, a 500 error", "It is treated as plain text", "It is treated as bcrypt"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM), usersBean('"pw"'))), ctl([EP.orders])],
        fix: { [SEC]: cfg(lines(AUTH_ONLY, FORM), `@Bean\npublic PasswordEncoder passwordEncoder() {\n    return PasswordEncoderFactories.createDelegatingPasswordEncoder();\n}\n\n${bcryptUsers}`) },
        wrong: [
            { file: SEC, from: "PasswordEncoderFactories.createDelegatingPasswordEncoder()", to: "NoOpPasswordEncoder.getInstance()", why: "That works but stores the password as it is." },
            { file: SEC, from: 'encoder.encode("pw")', to: '"{noop}pw"', why: "{noop} means plain text." },
            { file: SEC, from: 'encoder.encode("pw")', to: '"pw"', why: "No {id} prefix: the delegating encoder throws." },
        ],
        probes: [
            loggedIn("alice logs in", "alice", "/orders"),
            probe("No stored password is plain text", (b) => ({ ok: b.app.users.length > 0 && b.app.users.every((u) => isHashed(u.password)), detail: b.app.users.map((u) => `${u.name}: ${describeStored(u.password)}`).join(", ") })),
        ],
    }),
    mission({
        id: "bcrypt-prefix",
        world: 2,
        icon: "🧬",
        title: "{bcrypt} in the database",
        story: "Users live in a database table. Their passwords were saved as {bcrypt}$2a$... by older code, and one legacy user has {noop}legacy. After you added a BCryptPasswordEncoder bean, nobody can log in any more.",
        goal: "Let alice (a {bcrypt} hash) and carol (a {noop} legacy password) both log in. Do not touch the database.",
        hint: "Use PasswordEncoderFactories.createDelegatingPasswordEncoder() in the bean.",
        learned: "A plain BCryptPasswordEncoder does not understand the {bcrypt} prefix. DelegatingPasswordEncoder reads {id} and picks the matching encoder, so old and new formats live side by side and you can migrate hashes later. (With no PasswordEncoder bean at all, Spring already uses the delegating encoder.)",
        quiz: { question: "What does the {bcrypt} part of {bcrypt}$2a$10$... tell Spring?", options: ["Which PasswordEncoder checks this password", "That the password is stored in bcrypt.db", "That the hash is 10 rounds"], answer: 0 },
        files: [
            sec(cfg(lines(AUTH_ONLY, FORM), `@Bean\npublic PasswordEncoder passwordEncoder() {\n    return new BCryptPasswordEncoder();\n}`)),
            { name: "DbUserDetailsService.java", text: DB_SERVICE, editable: false },
            { name: "data.sql", text: dataSql(), editable: false },
            ctl([EP.orders]),
        ],
        fix: { [SEC]: [["new BCryptPasswordEncoder()", "PasswordEncoderFactories.createDelegatingPasswordEncoder()"]] },
        wrong: [
            { file: SEC, from: "PasswordEncoderFactories.createDelegatingPasswordEncoder()", to: "Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8()", why: "Argon2 cannot check bcrypt hashes." },
            { file: SEC, from: "PasswordEncoderFactories.createDelegatingPasswordEncoder()", to: "NoOpPasswordEncoder.getInstance()", why: "Plain comparison with a hash never matches." },
        ],
        probes: [loggedIn("alice (bcrypt) logs in", "alice", "/orders"), req("carol (legacy {noop}) logs in", "/orders", { status: 200 }, { as: "carol", pw: "legacy" }), probe("A wrong password is refused", (b) => ({ ok: b.login("alice", "nope").resp.headers.some(([k, v]) => k === "Location" && v === "/login?error"), detail: "login with a wrong password" }))],
    }),

    // ======================= World 3: Login and sessions =======================
    mission({
        id: "login-loop",
        world: 3,
        icon: "🔁",
        title: "Too many redirects",
        story: "You built your own login page at /login. Now the browser says ERR_TOO_MANY_REDIRECTS. The login page itself needs a login, so the browser is sent to /login again and again.",
        goal: "Let everybody open /login, and still protect the rest.",
        hint: "Add .permitAll() to the formLogin lambda (or permit /login in the rules).",
        learned: "With the default login page, Spring generates it before the authorization step. With your own page, /login goes through authorization like any other URL, so you must permit it. formLogin(...).permitAll() permits the login page, the login POST and the failure URL.",
        quiz: { question: "Why does a custom loginPage(\"/login\") loop when /login is not permitted?", options: ["The login page needs a login, so it redirects to itself", "Spring keeps the old session", "The browser caches the redirect"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, ".formLogin(form -> form\n    .loginPage(\"/login\")\n)"), users)), ctl([EP.orders, EP.login])],
        fix: { [SEC]: [['.loginPage("/login")', '.loginPage("/login")⏎.permitAll()']] },
        wrong: [
            { file: SEC, from: ".permitAll()", to: ".permitAll(false)", why: "permitAll(false) permits nothing." },
            { file: SEC, from: '.loginPage("/login")', to: '.loginPage("/signin")', why: "The page is at /login, so /login is not permitted." },
        ],
        probes: [req("A visitor can open /login", "/login", { status: 200, body: "Our own login page" }), req("A visitor opening /orders goes to /login", "/orders", { status: 302, location: "/login" }), loggedIn("alice logs in and opens /orders", "alice", "/orders")],
    }),
    mission({
        id: "fixation",
        world: 3,
        icon: "📌",
        title: "Session fixation",
        story: 'An attacker visits the site, gets a session id, and sends the victim a link that carries it. If the id stays the same after the victim logs in, the attacker is logged in too. Someone set sessionFixation to none().',
        goal: "The session id must change at login, so an id planted before login is useless.",
        hint: "Replace none() with changeSessionId() (the default), or remove the whole sessionFixation setting.",
        learned: "By default Spring changes the session id at login (changeSessionId). newSession() makes a clean session and migrateSession() copies the attributes into a new one. none() keeps the old id and leaves the door open.",
        quiz: { question: "Which setting leaves the app open to session fixation?", options: ["sessionFixation().none()", "sessionFixation().changeSessionId()", "sessionFixation().newSession()"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM, ".sessionManagement(session -> session\n    .sessionFixation(fixation -> fixation\n        .none()\n    )\n)"), users)), ctl([EP.orders])],
        fix: { [SEC]: [[".none()", ".changeSessionId()"]] },
        wrong: [
            { file: SEC, from: ".changeSessionId()", to: ".none()", why: "none() keeps the planted id." },
            { file: SEC, from: ".changeSessionId()", to: ".keepSession()", why: "There is no such strategy." },
        ],
        probes: [
            probe("The session id changes at login", (b) => {
                b.get("/login");
                const before = b.jar["JSESSIONID"];
                b.login("alice");
                const after = b.jar["JSESSIONID"];
                return { ok: !!before && !!after && before !== after, detail: `before ${before?.slice(0, 6)}…, after ${after?.slice(0, 6)}…` };
            }),
            probe("A planted id gives an attacker nothing", (b) => {
                b.get("/login");
                const planted = b.jar["JSESSIONID"];
                b.login("alice");
                const attacker = b.fork({ JSESSIONID: planted });
                const r = attacker.get("/orders");
                return { ok: r.resp.status === 302, detail: `the attacker got ${r.resp.status}` };
            }),
            loggedIn("alice can still log in", "alice", "/orders"),
        ],
    }),
    mission({
        id: "one-session",
        world: 3,
        icon: "👥",
        title: "One session per user",
        story: "Customers share accounts and the company wants each account to be used from one place at a time. When alice logs in a second time, the first session should end.",
        goal: "Allow one session per user. The newest login wins and the older session is expired.",
        hint: "Add .sessionManagement(session -> session.maximumSessions(1)).",
        learned: "maximumSessions(1) expires the oldest session when the same user logs in again. maxSessionsPreventsLogin(true) does the opposite: it refuses the new login. (In a real app also register a HttpSessionEventPublisher bean so Spring learns when sessions end.)",
        quiz: { question: "What does maxSessionsPreventsLogin(true) change?", options: ["A new login is refused while the old session is alive", "The old session is expired earlier", "Sessions never time out"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM), users)), ctl([EP.orders])],
        fix: { [SEC]: [[FORM, `${FORM}⏎.sessionManagement(session -> session⏎    .maximumSessions(1)⏎)`]] },
        wrong: [
            { file: SEC, from: ".maximumSessions(1)", to: ".maximumSessions(2)", why: "Two sessions are still allowed." },
            { file: SEC, from: ".maximumSessions(1)", to: ".maximumSessions(1)⏎.maxSessionsPreventsLogin(true)", why: "This refuses the new login instead of expiring the old session." },
        ],
        probes: [
            probe("The newest login works", (b) => {
                b.login("alice");
                const second = b.fork();
                second.login("alice");
                const r = second.get("/orders");
                return { ok: r.resp.status === 200 && r.resp.body === "Your orders", detail: `second browser: ${r.resp.status}` };
            }),
            probe("The older session is expired", (b) => {
                b.login("alice");
                b.fork().login("alice");
                const r = b.get("/orders");
                return { ok: /expired/.test(r.resp.body), detail: `first browser: ${r.resp.status} ${r.resp.body.slice(0, 40)}` };
            }),
        ],
    }),
    mission({
        id: "logout",
        world: 3,
        icon: "👋",
        title: "Log out properly",
        story: "Logging out must end the session, send people to a goodbye page, and tell the browser to forget the session cookie.",
        goal: "POST /logout must redirect to /goodbye and delete the JSESSIONID cookie.",
        hint: 'In the logout lambda add .logoutSuccessUrl("/goodbye") and .deleteCookies("JSESSIONID").',
        learned: "Logout invalidates the session and clears the security context. The cookie stays in the browser unless you add deleteCookies(\"JSESSIONID\"). With CSRF on, logout only accepts POST, so a link on another site cannot log users out.",
        quiz: { question: "With CSRF protection on, which request logs a user out at /logout?", options: ["POST with a CSRF token", "Any GET request", "Only DELETE"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM, ".logout(logout -> logout\n    .logoutUrl(\"/logout\")\n)"), users)), ctl([EP.orders])],
        fix: { [SEC]: [['.logoutUrl("/logout")', '.logoutUrl("/logout")⏎.logoutSuccessUrl("/goodbye")⏎.deleteCookies("JSESSIONID")']] },
        wrong: [
            { file: SEC, from: '.deleteCookies("JSESSIONID")', to: '.deleteCookies("SESSION")', why: "The session cookie is called JSESSIONID." },
            { file: SEC, from: '.logoutSuccessUrl("/goodbye")', to: '.logoutSuccessUrl("/bye")', why: "Wrong page." },
            { file: SEC, from: '.logoutUrl("/logout")', to: '.logoutUrl("/signout")', why: "The test posts to /logout." },
        ],
        probes: [
            req("POST /logout goes to /goodbye and deletes the cookie", "/logout", { status: 302, location: "/goodbye", cookie: /^JSESSIONID=; Max-Age=0/ }, { as: "alice", method: "POST" }),
            probe("The old session id stops working", (b) => {
                b.login("alice");
                const old = b.jar["JSESSIONID"];
                const t = b.csrf();
                b.send({ method: "POST", path: "/logout", headers: t ? { "X-CSRF-TOKEN": t } : {} });
                const r = b.fork({ JSESSIONID: old }).get("/orders");
                return { ok: r.resp.status === 302, detail: `the old cookie got ${r.resp.status}` };
            }),
        ],
    }),

    // ======================= World 4: Tokens and JWT =======================
    mission({
        id: "resource-server",
        world: 4,
        icon: "🎫",
        title: "Accept Bearer tokens",
        story: "A single-page app and a mobile app send a JWT in the Authorization header. Your API only knows logins, so every call is anonymous and gets 403.",
        goal: "Turn the app into an OAuth2 resource server that accepts JWTs. Missing or bad tokens get 401.",
        hint: "Add .oauth2ResourceServer(oauth2 -> oauth2.jwt(Customizer.withDefaults())). The issuer settings are already in application.properties.",
        learned: "oauth2ResourceServer(...jwt...) adds BearerTokenAuthenticationFilter. It checks the signature against the issuer's keys and validates the token, then builds the user from it. Failures give 401 with WWW-Authenticate: Bearer and an error code. (Lab tokens use a lab checksum, not real signatures.)",
        quiz: { question: "A request has no Authorization header and the resource server needs a login. What does it answer?", options: ["401 with WWW-Authenticate: Bearer", "302 to /login", "200 with an empty body"], answer: 0 },
        files: [sec(cfg(PUBLIC_AUTH)), { name: PROPS, text: JWT_FULL_PROPS, editable: true }, ctl([EP.info, EP.data])],
        fix: { [SEC]: cfg(lines(PUBLIC_AUTH, JWT_RES)) },
        wrong: [
            { file: SEC, from: ".jwt(Customizer.withDefaults())", to: ".opaqueToken(Customizer.withDefaults())", why: "Opaque tokens are a different mode (and not simulated here)." },
            { file: SEC, from: ".jwt(Customizer.withDefaults())", to: ".jwt(jwt -> jwt.jwkSetUri(\"x\"))", why: "Put the issuer in application.properties." },
        ],
        probes: [
            req("A valid token opens /api/data", "/api/data", { status: 200 }, { token: "good" }),
            req("No token: 401 with WWW-Authenticate: Bearer", "/api/data", { status: 401, header: ["WWW-Authenticate", /^Bearer$/] }, { accept: "application/json" }),
            req("A forged token: 401 invalid_token", "/api/data", { status: 401, header: ["WWW-Authenticate", /invalid_token.*Invalid signature/] }, { token: "forged" }),
            req("An expired token: 401", "/api/data", { status: 401, header: ["WWW-Authenticate", /Jwt expired/] }, { token: "expired" }),
            req("alg: none: 401", "/api/data", { status: 401 }, { token: "alg-none" }),
            req("/public/info needs no token", "/public/info", { status: 200 }, { accept: "application/json" }),
        ],
    }),
    mission({
        id: "stateless",
        world: 4,
        icon: "🪶",
        title: "Stateless means no session, no CSRF cookie",
        story: "An API uses HTTP Basic on every call and keeps no browser state. It still has the defaults: sessions allowed and CSRF on. A POST from a script is rejected with 403 because it has no CSRF token.",
        goal: "Make the API stateless: no session at all, and POST works with Basic credentials alone.",
        hint: "Add sessionCreationPolicy(SessionCreationPolicy.STATELESS) in sessionManagement, and disable csrf.",
        learned: "STATELESS tells Spring Security never to read or write a session. The default CSRF token lives in the session, so with STATELESS you must turn CSRF off (or use another repository). That is safe for APIs that send credentials in a header, because a browser does not add those on its own. Browser apps with cookie logins must keep CSRF on.",
        quiz: { question: "Why is it usually fine to disable CSRF in a stateless token API?", options: ["The browser never adds the credentials by itself", "Tokens cannot be stolen", "CSRF only affects GET requests"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, BASIC), users)), ctl([EP.orders, EP.create])],
        fix: { [SEC]: [[BASIC, `${BASIC}⏎.sessionManagement(session -> session⏎    .sessionCreationPolicy(SessionCreationPolicy.STATELESS)⏎)⏎.csrf(csrf -> csrf.disable())`]] },
        wrong: [
            { file: SEC, from: "SessionCreationPolicy.STATELESS", to: "SessionCreationPolicy.IF_REQUIRED", why: "Sessions are still allowed." },
            { file: SEC, from: ".csrf(csrf -> csrf.disable())", to: ".csrf(Customizer.withDefaults())", why: "With STATELESS there is nowhere to keep the token, so every POST gets 403." },
            { file: SEC, from: ".csrf(csrf -> csrf.disable())", to: "", why: "Without disabling CSRF, POST with Basic is rejected." },
        ],
        probes: [
            req("alice POSTs with Basic credentials alone", "/orders", { status: 200, body: "Order created" }, { basic: ["alice", "pw"], method: "POST", csrf: false }),
            req("A GET with Basic creates no session cookie", "/orders", { status: 200, noCookie: "JSESSIONID" }, { basic: ["alice", "pw"] }),
            req("A wrong password: 401", "/orders", { status: 401 }, { basic: ["alice", "x"] }),
            probe("The session policy is STATELESS", (b) => ({ ok: b.app.chain.session.policy === "STATELESS", detail: `policy is ${b.app.chain.session.policy}` })),
        ],
    }),
    mission({
        id: "issuer",
        world: 4,
        icon: "🏢",
        title: "Check who issued the token",
        story: 'The resource server only knows the identity provider\'s key set (jwk-set-uri). A token signed with the same keys but issued for another customer ("tenant") is accepted. Only the signature and expiry are checked.',
        goal: "Reject tokens whose iss is not https://auth.example.com.",
        hint: "Add spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.example.com to application.properties.",
        learned: "A valid signature is not enough. issuer-uri makes Spring Boot check the iss claim too (jwk-set-uri alone does not, it only stops Spring contacting the provider at start-up). Without it, a token from another tenant of the same provider can be accepted.",
        quiz: { question: "Which property makes Boot validate the iss claim?", options: ["spring.security.oauth2.resourceserver.jwt.issuer-uri", "spring.security.oauth2.resourceserver.jwt.jwk-set-uri", "spring.security.oauth2.resourceserver.jwt.audiences"], answer: 0 },
        files: [sec(cfg(lines(PUBLIC_AUTH, JWT_RES)), false), { name: PROPS, text: JWT_PROPS, editable: true }, ctl([EP.info, EP.data])],
        fix: { [PROPS]: `${JWT_PROPS}spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.example.com\n` },
        wrong: [
            { file: PROPS, from: "jwt.issuer-uri=https://auth.example.com", to: "jwt.issuer-uri=https://auth.example.org", why: "A different issuer: even the good token is rejected." },
            { file: PROPS, from: "jwt.issuer-uri=", to: "jwt.issuer-url=", why: "A wrong property name is silently ignored." },
        ],
        probes: [req("The good token works", "/api/data", { status: 200 }, { token: "good" }), req("A token from another issuer is rejected", "/api/data", { status: 401, header: ["WWW-Authenticate", /iss claim is not valid/] }, { token: "other-issuer" }), req("A forged token is still rejected", "/api/data", { status: 401 }, { token: "forged" })],
    }),
    mission({
        id: "audience",
        world: 4,
        icon: "🎯",
        title: "Check who the token is for",
        story: "The orders API and the billing API trust the same identity provider. A token that was issued for billing-api also opens the orders API.",
        goal: "Accept only tokens meant for orders-api (the aud claim).",
        hint: "Add spring.security.oauth2.resourceserver.jwt.audiences=orders-api.",
        learned: "iss says who sent the token. aud says who it is for. Boot validates aud when you set the audiences property. Without it, a token for one API works on every API that trusts the same provider.",
        quiz: { question: "Which claim says which API a JWT is meant for?", options: ["aud", "iss", "sub"], answer: 0 },
        files: [sec(cfg(lines(PUBLIC_AUTH, JWT_RES)), false), { name: PROPS, text: JWT_FULL_PROPS, editable: true }, ctl([EP.info, EP.data])],
        fix: { [PROPS]: JWT_AUD_PROPS },
        wrong: [
            { file: PROPS, from: "audiences=orders-api", to: "audiences=billing-api", why: "That accepts the wrong API's tokens and rejects the right ones." },
            { file: PROPS, from: "jwt.audiences=", to: "jwt.audience=", why: "The property is called audiences." },
        ],
        probes: [req("A token for orders-api works", "/api/data", { status: 200 }, { token: "good" }), req("A token for billing-api is rejected", "/api/data", { status: 401, header: ["WWW-Authenticate", /aud claim is not valid/] }, { token: "other-audience" }), req("A token from another issuer is still rejected", "/api/data", { status: 401 }, { token: "other-issuer" })],
    }),
    mission({
        id: "scopes",
        world: 4,
        icon: "🔭",
        title: "Scopes become SCOPE_ authorities",
        story: 'The token carries scope: "orders:read orders:write". The rules ask for the authority orders:read, but nobody is let in. Spring turns each scope into an authority with the SCOPE_ prefix.',
        goal: "A token with orders:read may GET /orders. Only a token with orders:write may POST.",
        hint: 'Use hasAuthority("SCOPE_orders:read") and hasAuthority("SCOPE_orders:write").',
        learned: "JwtGrantedAuthoritiesConverter maps the scope (or scp) claim to authorities named SCOPE_<scope>. Match them with hasAuthority(\"SCOPE_...\"). A logged-in token without enough scope gets 403, with WWW-Authenticate: Bearer error=\"insufficient_scope\".",
        quiz: { question: 'Token scope: "orders:read". Which authority does Spring create?', options: ["SCOPE_orders:read", "ROLE_orders:read", "orders:read"], answer: 0 },
        files: [
            sec(cfg(lines(authz(`.requestMatchers(HttpMethod.GET, "/orders/**").hasAuthority("orders:read")\n.requestMatchers(HttpMethod.POST, "/orders").hasAuthority("orders:write")\n.anyRequest().denyAll()`), JWT_RES))),
            { name: PROPS, text: JWT_AUD_PROPS, editable: false },
            ctl([EP.orders, EP.create]),
        ],
        fix: { [SEC]: [['hasAuthority("orders:read")', 'hasAuthority("SCOPE_orders:read")'], ['hasAuthority("orders:write")', 'hasAuthority("SCOPE_orders:write")']] },
        wrong: [
            { file: SEC, from: 'hasAuthority("SCOPE_orders:read")', to: 'hasRole("orders:read")', why: "hasRole looks for ROLE_orders:read." },
            { file: SEC, from: 'hasAuthority("SCOPE_orders:write")', to: 'hasAuthority("orders:write")', why: "Without SCOPE_ nobody can write." },
            { file: SEC, from: 'hasAuthority("SCOPE_orders:write")', to: 'hasAuthority("SCOPE_orders:read")', why: "A read-only token could then write." },
        ],
        probes: [
            req("A read token opens GET /orders", "/orders", { status: 200 }, { token: "good" }),
            req("A read token cannot POST: 403 insufficient_scope", "/orders", { status: 403, header: ["WWW-Authenticate", /insufficient_scope/] }, { token: "good", method: "POST" }),
            req("A write token can POST (no CSRF token needed with Bearer)", "/orders", { status: 200 }, { token: "writer", method: "POST", csrf: false }),
        ],
    }),
    mission({
        id: "roles-claim",
        world: 4,
        icon: "🧩",
        title: "A roles claim from the identity provider",
        story: 'The identity provider puts roles in a claim called roles: ["ADMIN"]. Your rule says hasRole("ADMIN") but the admin token is refused: by default only the scope claim is read, and with the SCOPE_ prefix.',
        goal: "Make the roles claim give ROLE_ authorities, so the admin token opens /admin/users and an ordinary token gets 403.",
        hint: "Add a JwtAuthenticationConverter bean with setAuthoritiesClaimName(\"roles\") and setAuthorityPrefix(\"ROLE_\"), and wire it with jwt.jwtAuthenticationConverter(...).",
        learned: "JwtGrantedAuthoritiesConverter has two knobs: the claim name (default scope or scp) and the prefix (default SCOPE_). Set the claim to roles and the prefix to ROLE_ to get authorities that hasRole understands. Setting only the claim name gives SCOPE_ADMIN, which hasRole(\"ADMIN\") ignores.",
        quiz: { question: 'You set setAuthoritiesClaimName("roles") only. What authority does the role "ADMIN" become?', options: ["SCOPE_ADMIN", "ROLE_ADMIN", "ADMIN"], answer: 0 },
        files: [sec(cfg(lines(authz(`.requestMatchers("/admin/**").hasRole("ADMIN")\n.anyRequest().authenticated()`), JWT_RES))), { name: PROPS, text: JWT_AUD_PROPS, editable: false }, ctl([EP.admin, EP.data])],
        fix: {
            [SEC]: cfg(
                lines(authz(`.requestMatchers("/admin/**").hasRole("ADMIN")\n.anyRequest().authenticated()`), `.oauth2ResourceServer(oauth2 -> oauth2\n    .jwt(jwt -> jwt\n        .jwtAuthenticationConverter(jwtAuthenticationConverter())\n    )\n)`),
                `@Bean
public JwtAuthenticationConverter jwtAuthenticationConverter() {
    JwtGrantedAuthoritiesConverter authorities = new JwtGrantedAuthoritiesConverter();
    authorities.setAuthoritiesClaimName("roles");
    authorities.setAuthorityPrefix("ROLE_");
    JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(authorities);
    return converter;
}`,
            ),
        },
        wrong: [
            { file: SEC, from: 'authorities.setAuthorityPrefix("ROLE_");', to: 'authorities.setAuthorityPrefix("");', why: "The authority becomes ADMIN, not ROLE_ADMIN." },
            { file: SEC, from: 'authorities.setAuthoritiesClaimName("roles");', to: 'authorities.setAuthoritiesClaimName("role");', why: "The claim is called roles." },
            { file: SEC, from: "jwtAuthenticationConverter())", to: "jwtAuthConverter())", why: "That method does not exist: compile error." },
        ],
        probes: [req("The admin token opens /admin/users", "/admin/users", { status: 200 }, { token: "admin" }), req("An ordinary token gets 403", "/admin/users", { status: 403 }, { token: "good" }), req("A forged admin token gets 401", "/admin/users", { status: 401 }, { token: "forged" })],
    }),

    // ======================= World 5: CSRF and CORS =======================
    mission({
        id: "csrf-off",
        world: 5,
        icon: "🎭",
        title: "CSRF protection is off",
        story: "Someone disabled CSRF \"because POST did not work\". But this app logs people in with a session cookie. A hostile page can make the browser send a POST to your shop, and the browser attaches the cookie on its own.",
        goal: "Turn CSRF protection back on: a POST with a cookie but no token must get 403. A POST with the token still works.",
        hint: "Delete the .csrf(csrf -> csrf.disable()) line.",
        learned: "With cookie sessions the browser adds the credentials to every request, even those started by another site. CSRF protection requires an unpredictable token that the other site cannot read. It is on by default for POST, PUT, PATCH and DELETE. Do not turn it off for cookie-session apps.",
        quiz: { question: "Why does CSRF work against cookie sessions?", options: ["The browser sends the cookie on requests started by other sites", "Cookies are stored without encryption", "POST requests are never logged"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, ".csrf(csrf -> csrf.disable())", FORM), users)), ctl([EP.orders, EP.create])],
        fix: { [SEC]: [[".csrf(csrf -> csrf.disable())", ""]] },
        wrong: [
            { file: SEC, from: FORM, to: `${FORM}⏎.csrf(csrf -> csrf.disable())`, why: "That is the starting problem." },
            { file: SEC, from: FORM, to: `${FORM}⏎.csrf(csrf -> csrf.ignoringRequestMatchers("/orders/**"))`, why: "Ignoring /orders/** leaves the order form open to forged requests." },
            { file: SEC, from: FORM, to: `${FORM}⏎.csrf(AbstractHttpConfigurer::disable)`, why: "Same as disable()." },
        ],
        probes: [
            req("A forged POST (cookie, no token) gets 403", "/orders", { status: 403 }, { as: "alice", method: "POST", csrf: false, origin: EVIL }),
            req("A real form POST with the token works", "/orders", { status: 200, body: "Order created" }, { as: "alice", method: "POST" }),
            loggedIn("GET needs no token", "alice", "/orders"),
        ],
    }),
    mission({
        id: "webhook",
        world: 5,
        icon: "🪝",
        title: "The payment webhook",
        story: "The payment provider calls POST /webhooks/payment. It has no session and cannot send a CSRF token, so it gets 403. You must not turn CSRF off for the whole shop just for this.",
        goal: "The webhook accepts POST without a token. POST /orders still needs the token.",
        hint: 'Add .csrf(csrf -> csrf.ignoringRequestMatchers("/webhooks/**")).',
        learned: "ignoringRequestMatchers(...) exempts specific paths from CSRF checks. Keep the exception as narrow as you can, and protect those endpoints another way (a shared secret or a signature header).",
        quiz: { question: "Best way to let one webhook skip CSRF checks?", options: ["ignoringRequestMatchers for that path only", "csrf.disable() for the whole app", "Make the webhook a GET request"], answer: 0 },
        files: [sec(cfg(lines(authz(`.requestMatchers("/webhooks/**").permitAll()\n.anyRequest().authenticated()`), FORM), users)), ctl([EP.orders, EP.create, EP.hook])],
        fix: { [SEC]: [[FORM, `${FORM}⏎.csrf(csrf -> csrf⏎    .ignoringRequestMatchers("/webhooks/**")⏎)`]] },
        wrong: [
            { file: SEC, from: '.ignoringRequestMatchers("/webhooks/**")', to: '.ignoringRequestMatchers("/webhook/**")', why: "A typo: the real path is /webhooks/payment." },
            { file: SEC, from: '.ignoringRequestMatchers("/webhooks/**")', to: ".disable()", why: "That turns CSRF off for everything." },
            { file: SEC, from: '.ignoringRequestMatchers("/webhooks/**")', to: '.ignoringRequestMatchers("/**")', why: "Ignoring everything is the same as disabling it." },
        ],
        probes: [
            req("The webhook accepts POST without a token", "/webhooks/payment", { status: 200, body: "Payment received" }, { method: "POST", csrf: false }),
            req("POST /orders without a token still gets 403", "/orders", { status: 403 }, { as: "alice", method: "POST", csrf: false }),
            req("POST /orders with the token works", "/orders", { status: 200 }, { as: "alice", method: "POST" }),
        ],
    }),
    mission({
        id: "spa-csrf",
        world: 5,
        icon: "📦",
        title: "A single-page app and the XSRF-TOKEN cookie",
        story: "Your JavaScript front end (same site as the API, cookie login) must send the CSRF token with each POST. By default the token lives in the session and JavaScript cannot see it.",
        goal: "Send the token in a cookie called XSRF-TOKEN that JavaScript can read. POSTs must send it back in the X-XSRF-TOKEN header.",
        hint: "Use CookieCsrfTokenRepository.withHttpOnlyFalse().",
        learned: "CookieCsrfTokenRepository writes a cookie XSRF-TOKEN and expects the same value in the X-XSRF-TOKEN header (Angular does this by itself). It must not be HttpOnly, or JavaScript cannot read it. The cookie is not a secret from your own page. It only has to be unreadable for other sites. Note: in Spring Security 6 the cookie is written when the token is first used. Single-page apps often add a small filter or a /csrf endpoint for that (see the reference). This lab writes the cookie on the first response.",
        quiz: { question: "Why does withHttpOnlyFalse() matter?", options: ["JavaScript can read the cookie and copy it into a header", "It makes the cookie secure over HTTPS", "It stops the cookie from expiring"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM), users)), ctl([EP.orders, EP.create, EP.me])],
        fix: { [SEC]: [[FORM, `${FORM}⏎.csrf(csrf -> csrf⏎    .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())⏎)`]] },
        wrong: [
            { file: SEC, from: "CookieCsrfTokenRepository.withHttpOnlyFalse()", to: "new CookieCsrfTokenRepository()", why: "That cookie is HttpOnly: JavaScript cannot read it." },
            { file: SEC, from: "CookieCsrfTokenRepository.withHttpOnlyFalse()", to: "new HttpSessionCsrfTokenRepository()", why: "The token stays in the session." },
        ],
        probes: [
            probe("The first response sets XSRF-TOKEN, readable by JavaScript", (b) => {
                const r = b.get("/login");
                const c = r.resp.setCookies.find((x) => x.startsWith("XSRF-TOKEN="));
                return { ok: !!c && !/HttpOnly/i.test(c), detail: c ? `Set-Cookie: ${c.slice(0, 40)}…` : "no XSRF-TOKEN cookie" };
            }),
            req("A POST with X-XSRF-TOKEN works", "/orders", { status: 200 }, { as: "alice", method: "POST" }),
            req("A POST without the header gets 403", "/orders", { status: 403 }, { as: "alice", method: "POST", csrf: false }),
        ],
    }),
    mission({
        id: "preflight",
        world: 5,
        icon: "✈",
        title: "The preflight gets 401",
        story: `Your front end at ${APP} calls the API with an Authorization header. The browser first sends an OPTIONS "preflight" request without any credentials. Your API answers 401 and the browser gives up. The CORS settings exist, but Spring Security does not use them.`,
        goal: "Make the browser's preflight succeed (200 with CORS headers) and keep requests from other sites out.",
        hint: "Add .cors(Customizer.withDefaults()) to the chain: it picks up the CorsConfigurationSource bean.",
        learned: "The browser sends OPTIONS first and attaches no cookies or tokens, so authentication would fail. cors(...) adds CorsFilter before the security filters. It answers the preflight itself and adds Access-Control-Allow-Origin to real responses. Opening OPTIONS with permitAll() does not work: the answer still has no CORS headers.",
        quiz: { question: "Why does a preflight request not need a login?", options: ["CorsFilter answers it before authentication runs", "Browsers log in for you", "OPTIONS requests are always public in Spring"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, BASIC), `${CORS_BEAN(`"${APP}"`, '"GET", "POST"', '"Authorization", "Content-Type"')}\n\n${users}`)), ctl([EP.data])],
        fix: { [SEC]: [[BASIC, `${BASIC}⏎.cors(Customizer.withDefaults())`]] },
        wrong: [
            { file: SEC, from: ".cors(Customizer.withDefaults())", to: ".cors(cors -> cors.disable())", why: "disable() removes Spring Security's CORS support." },
            { file: SEC, from: ".cors(Customizer.withDefaults())", to: ".authorizeHttpRequests(a -> a.anyRequest().permitAll())", why: "No CORS headers are added, and the app is open." },
            { file: SEC, from: `List.of("${APP}")`, to: 'List.of("https://app.example.org")', why: "Another origin." },
            { file: SEC, from: '"Authorization", "Content-Type"', to: '"Content-Type"', why: "The preflight asks for the Authorization header, which is no longer allowed." },
        ],
        probes: [
            req("The preflight succeeds", "/api/data", { status: 200, header: ["Access-Control-Allow-Origin", APP], browser: "ok" }, { method: "OPTIONS", origin: APP, preflight: { method: "GET", headers: "authorization" } }),
            req("The real call works and carries the CORS header", "/api/data", { status: 200, header: ["Access-Control-Allow-Origin", APP], browser: "ok" }, { basic: ["alice", "pw"], origin: APP }),
            req("A preflight from another site is rejected", "/api/data", { status: 403 }, { method: "OPTIONS", origin: EVIL, preflight: { method: "GET", headers: "authorization" } }),
        ],
    }),
    mission({
        id: "cors-specific",
        world: 5,
        icon: "🎯",
        title: "Only my front end",
        story: `CORS is configured with allowedOrigins "*", only GET, and any header. That allows every site to call the API. Your single-page app at ${APP} also needs PUT, with the Authorization and Content-Type headers, and nothing else.`,
        goal: `Allow only ${APP}, with GET, POST and PUT, and only the headers Authorization and Content-Type.`,
        hint: `Use setAllowedOrigins(List.of("${APP}")), setAllowedMethods(List.of("GET", "POST", "PUT")), setAllowedHeaders(List.of("Authorization", "Content-Type")).`,
        learned: 'Be specific: list the origins, the methods and the headers your front end uses. "*" for origins lets any site read responses for requests made without cookies. The preflight asks for a method and for headers, and the server must allow all of them.',
        quiz: { question: "What does the Access-Control-Request-Headers header in a preflight list?", options: ["The headers the real request will send", "The headers the server will return", "The cookies of the user"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, BASIC, ".cors(Customizer.withDefaults())"), `${CORS_BEAN('"*"', '"GET"', '"*"')}\n\n${users}`)), ctl([EP.data])],
        fix: {
            [SEC]: [
                ['config.setAllowedOrigins(List.of("*"))', `config.setAllowedOrigins(List.of("${APP}"))`],
                ['config.setAllowedMethods(List.of("GET"))', 'config.setAllowedMethods(List.of("GET", "POST", "PUT"))'],
                ['config.setAllowedHeaders(List.of("*"))', 'config.setAllowedHeaders(List.of("Authorization", "Content-Type"))'],
            ],
        },
        wrong: [
            { file: SEC, from: `List.of("${APP}")`, to: 'List.of("http://app.example.com")', why: "http and https are different origins." },
            { file: SEC, from: 'List.of("GET", "POST", "PUT")', to: 'List.of("GET", "POST")', why: "The front end needs PUT." },
            { file: SEC, from: 'List.of("Authorization", "Content-Type")', to: 'List.of("*")', why: "Any header is allowed again." },
        ],
        probes: [
            req("PUT with Authorization is allowed from the front end", "/api/data", { status: 200, header: ["Access-Control-Allow-Origin", APP], browser: "ok" }, { method: "OPTIONS", origin: APP, preflight: { method: "PUT", headers: "authorization, content-type" } }),
            req("Another site is rejected", "/api/data", { status: 403 }, { method: "OPTIONS", origin: EVIL, preflight: { method: "GET", headers: "authorization" } }),
            req("An unexpected header is rejected", "/api/data", { status: 403 }, { method: "OPTIONS", origin: APP, preflight: { method: "GET", headers: "x-debug-admin" } }),
        ],
    }),
    mission({
        id: "cors-credentials",
        world: 5,
        icon: "🍪",
        title: "Cookies and the star",
        story: `The front end at ${APP} calls the API with cookies (fetch with credentials: "include"). The CORS config combines allowedOrigins "*" with allowCredentials(true). Spring refuses that and every cross-origin call fails with a 500. Browsers also forbid "*" with credentials.`,
        goal: `Let ${APP} call the API with cookies. Other sites are rejected.`,
        hint: `Replace "*" with the real origin: List.of("${APP}").`,
        learned: 'When credentials (cookies) are allowed, Access-Control-Allow-Origin must name one origin, and Access-Control-Allow-Credentials must be true. "*" is not allowed with credentials, in Spring and in browsers. Use explicit origins, or allowedOriginPatterns for something like https://*.example.com.',
        quiz: { question: 'Can a response with credentials use Access-Control-Allow-Origin: *?', options: ["No, the browser blocks it", "Yes, if the cookie is HttpOnly", "Yes, for GET requests"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM, ".cors(Customizer.withDefaults())"), `${CORS_BEAN('"*"', '"GET", "POST"', '"Content-Type"', true)}\n\n${users}`)), ctl([EP.me])],
        fix: { [SEC]: [['List.of("*")', `List.of("${APP}")`]] },
        wrong: [
            { file: SEC, from: "config.setAllowCredentials(true);", to: "config.setAllowCredentials(false);", why: "Without Allow-Credentials the browser blocks a request that sent cookies." },
            { file: SEC, from: `List.of("${APP}")`, to: 'List.of("https://www.example.com")', why: "Another origin." },
        ],
        probes: [
            req("The front end calls with cookies and the browser accepts", "/api/me", { status: 200, header: ["Access-Control-Allow-Origin", APP], browser: "ok" }, { as: "alice", origin: APP, credentials: true }),
            req("The response allows credentials", "/api/me", { status: 200, header: ["Access-Control-Allow-Credentials", "true"] }, { as: "alice", origin: APP, credentials: true }),
            req("Another site is rejected", "/api/me", { status: 403 }, { as: "alice", origin: EVIL, credentials: true }),
        ],
    }),

    // ======================= World 6: Methods, headers and old APIs =======================
    mission({
        id: "enable-method-security",
        world: 6,
        icon: "🧷",
        title: "@PreAuthorize does nothing",
        story: 'The controller has @PreAuthorize("hasRole(\'ADMIN\')") on DELETE /orders/{id}, but alice deletes orders anyway. The annotation is there. Nothing checks it.',
        goal: "Make the annotation count: only admins may delete orders.",
        hint: "Add @EnableMethodSecurity on the SecurityConfig class.",
        learned: "@PreAuthorize, @PostAuthorize and friends are only enforced when you add @EnableMethodSecurity. Without it the annotations are plain text and nothing complains. Denied calls throw AccessDeniedException, which the ExceptionTranslationFilter turns into 403.",
        quiz: { question: "You use @PreAuthorize but forgot @EnableMethodSecurity. What happens?", options: ["The annotation is ignored and the method runs", "The app fails to start", "Every call is denied"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM), users)), ctl([EP.orders, { ...EP.remove, pre: "hasRole('ADMIN')" }])],
        fix: { [SEC]: [["@EnableWebSecurity", "@EnableWebSecurity⏎@EnableMethodSecurity"]] },
        wrong: [
            { file: SEC, from: "@EnableMethodSecurity", to: "", why: "No @EnableMethodSecurity: the annotation is ignored." },
            { file: SEC, from: "@EnableMethodSecurity", to: "@EnableMethodSecurty", why: "A typo in the annotation name." },
        ],
        probes: [req("alice cannot delete: 403", "/orders/1", { status: 403 }, { as: "alice", method: "DELETE" }), req("admin can delete", "/orders/1", { status: 200, body: "Order deleted" }, { as: "admin", method: "DELETE" }), loggedIn("alice can still list orders", "alice", "/orders")],
    }),
    mission({
        id: "owner-or-admin",
        world: 6,
        icon: "🪪",
        title: "Owner or admin",
        story: "GET /users/{id}/profile uses @PreAuthorize(\"hasRole('USER')\"), so alice can read bob's profile. People should only see their own profile. Admins may see all.",
        goal: "alice may open /users/alice/profile but not /users/bob/profile. admin may open any profile.",
        hint: "@PreAuthorize(\"hasRole('ADMIN') or #id == authentication.name\")",
        learned: "In @PreAuthorize you can use the method arguments (#id) and the logged-in user (authentication.name). hasRole('ADMIN') or #id == authentication.name reads: an admin, or the owner. The parameter name must match the Java parameter, and and/or work like Java's && and ||.",
        quiz: { question: "What does #id refer to in @PreAuthorize?", options: ["The method parameter named id", "The user's database id", "The session id"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM), users, { anno: ["@EnableMethodSecurity"] }), false), ctl([{ ...EP.profile, pre: "hasRole('USER')" }], true)],
        fix: { [CTL]: [["hasRole('USER')", "hasRole('ADMIN') or #id == authentication.name"]] },
        wrong: [
            { file: CTL, from: "hasRole('ADMIN') or #id == authentication.name", to: "hasRole('ADMIN') and #id == authentication.name", why: "and: an admin could only open their own profile." },
            { file: CTL, from: "#id == authentication.name", to: "#id == authentication.principal", why: "The principal is an object, not a name: this lab cannot evaluate it." },
            { file: CTL, from: "#id == authentication.name", to: "#id != authentication.name", why: "Reversed: everyone sees other people's profiles." },
            { file: CTL, from: "#id == authentication.name", to: "#name == authentication.name", why: "There is no parameter called name." },
        ],
        probes: [
            req("alice opens her own profile", "/users/alice/profile", { status: 200 }, { as: "alice" }),
            req("alice cannot open bob's profile: 403", "/users/bob/profile", { status: 403 }, { as: "alice" }),
            req("admin opens bob's profile", "/users/bob/profile", { status: 200 }, { as: "admin" }),
            req("A visitor goes to the login page", "/users/alice/profile", { status: 302, location: "/login" }),
        ],
    }),
    mission({
        id: "headers",
        world: 6,
        icon: "📋",
        title: "Security headers",
        story: "Spring Security adds several response headers by default, such as X-Frame-Options: DENY and X-Content-Type-Options: nosniff. Your dashboard is shown inside an iframe on your own site, so DENY breaks it. You also want a Content-Security-Policy.",
        goal: "Send X-Frame-Options: SAMEORIGIN and Content-Security-Policy: default-src 'self', and keep the other default headers.",
        hint: "Add .headers(headers -> headers.frameOptions(frame -> frame.sameOrigin()).contentSecurityPolicy(csp -> csp.policyDirectives(\"default-src 'self'\"))).",
        learned: "By default you get X-Content-Type-Options: nosniff, X-Frame-Options: DENY, cache-control headers, X-XSS-Protection: 0, and (over HTTPS only) Strict-Transport-Security. Change one header at a time. headers.disable() would remove all of them, and frameOptions(f -> f.disable()) removes the protection.",
        quiz: { question: "Which header stops other sites from putting your page in an iframe?", options: ["X-Frame-Options (or CSP frame-ancestors)", "X-Content-Type-Options", "Cache-Control"], answer: 0 },
        files: [sec(cfg(lines(AUTH_ONLY, FORM), users)), ctl([EP.dash])],
        fix: { [SEC]: [[FORM, `${FORM}⏎.headers(headers -> headers⏎    .frameOptions(frame -> frame.sameOrigin())⏎    .contentSecurityPolicy(csp -> csp⏎        .policyDirectives("default-src 'self'")⏎    )⏎)`]] },
        wrong: [
            { file: SEC, from: "frame.sameOrigin()", to: "frame.disable()", why: "disable() removes X-Frame-Options completely." },
            { file: SEC, from: "frame.sameOrigin()", to: "frame.deny()", why: "DENY is the default and blocks your own iframe." },
            { file: SEC, from: "default-src 'self'", to: "default-src *", why: "That policy allows everything." },
            { file: SEC, from: ".headers(headers -> headers", to: ".headers(headers -> headers⏎.disable()", why: "disable() removes all default headers." },
        ],
        probes: [
            req("X-Frame-Options is SAMEORIGIN", "/dashboard", { status: 200, header: ["X-Frame-Options", "SAMEORIGIN"] }, { as: "alice" }),
            req("Content-Security-Policy is set", "/dashboard", { status: 200, header: ["Content-Security-Policy", /default-src 'self'/] }, { as: "alice" }),
            req("X-Content-Type-Options: nosniff stays", "/dashboard", { status: 200, header: ["X-Content-Type-Options", "nosniff"] }, { as: "alice" }),
            req("Over HTTPS the browser is told to keep using HTTPS (HSTS)", "/dashboard", { status: 200, header: ["Strict-Transport-Security", /max-age=31536000/] }, { as: "alice", https: true }),
            req("Over plain HTTP there is no HSTS header", "/dashboard", { status: 200, noHeader: "Strict-Transport-Security" }, { as: "alice" }),
        ],
    }),
    mission({
        id: "old-api",
        world: 6,
        icon: "🧓",
        title: "Out with WebSecurityConfigurerAdapter",
        story: "You copied a config from a blog post. It extends WebSecurityConfigurerAdapter and uses antMatchers. Spring Security 6 removed both: the code does not compile.",
        goal: "Write the same rules the Spring Security 6 way: a SecurityFilterChain bean, authorizeHttpRequests and requestMatchers. /public/** is open, /admin/** is for ADMIN, the rest needs a login.",
        hint: "Rewrite: @Bean SecurityFilterChain filterChain(HttpSecurity http) with http.authorizeHttpRequests(auth -> auth.requestMatchers(...)...).formLogin(Customizer.withDefaults()); return http.build();",
        learned: "Since Spring Security 5.7 you declare a SecurityFilterChain bean instead of extending WebSecurityConfigurerAdapter (removed in 6.0). antMatchers, mvcMatchers and regexMatchers became requestMatchers, and authorizeRequests became authorizeHttpRequests. The lambda DSL replaced .and() chains.",
        quiz: { question: "What replaces antMatchers(...) in Spring Security 6?", options: ["requestMatchers(...)", "pathMatchers(...)", "urlMatchers(...)"], answer: 0 },
        files: [
            sec(
                `package com.example.shop.config;

// The imports are left out in this lab. A real file needs them (see the cheat sheet).

@Configuration
@EnableWebSecurity
public class SecurityConfig extends WebSecurityConfigurerAdapter {

    @Override
    protected void configure(HttpSecurity http) throws Exception {
        http.authorizeRequests()
            .antMatchers("/public/**").permitAll()
            .antMatchers("/admin/**").hasRole("ADMIN")
            .anyRequest().authenticated()
            .and()
            .formLogin();
    }

    @Bean
    public UserDetailsService users() {
        UserDetails alice = User.withUsername("alice").password("{noop}pw").roles("USER").build();
        UserDetails admin = User.withUsername("admin").password("{noop}pw").roles("ADMIN", "USER").build();
        return new InMemoryUserDetailsManager(alice, admin);
    }
}
`,
            ),
            ctl([EP.info, EP.orders, EP.admin]),
        ],
        fix: { [SEC]: cfg(lines(authz(`.requestMatchers("/public/**").permitAll()\n.requestMatchers("/admin/**").hasRole("ADMIN")\n.anyRequest().authenticated()`), FORM), users) },
        wrong: [
            { file: SEC, from: '.requestMatchers("/public/**")', to: '.antMatchers("/public/**")', why: "antMatchers no longer exists." },
            { file: SEC, from: '.requestMatchers("/admin/**")', to: '.mvcMatchers("/admin/**")', why: "mvcMatchers no longer exists." },
            { file: SEC, from: ".authorizeHttpRequests(auth -> auth", to: ".authorizeRequests(auth -> auth", why: "This lab only accepts authorizeHttpRequests (authorizeRequests is deprecated and removed in 7)." },
            { file: SEC, from: "public class SecurityConfig {", to: "public class SecurityConfig extends WebSecurityConfigurerAdapter {", why: "WebSecurityConfigurerAdapter was removed in 6.0." },
        ],
        probes: [
            req("A visitor can read /public/info", "/public/info", { status: 200 }),
            req("alice gets 403 on /admin/users", "/admin/users", { status: 403 }, { as: "alice" }),
            req("admin gets 200 on /admin/users", "/admin/users", { status: 200 }, { as: "admin" }),
            req("A visitor opening /orders is sent to /login", "/orders", { status: 302, location: "/login" }),
        ],
    }),
];

export const missions: Mission[] = rotateQuiz(basics);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
