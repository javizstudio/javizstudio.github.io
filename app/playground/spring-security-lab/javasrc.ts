// Java source text shared by the missions: the shop's controller, the security config template, user beans.

import { labBcrypt } from "./crypto-sim";

export type Ep = { method: "GET" | "POST" | "PUT" | "DELETE"; path: string; body: string; pre?: string };

export const EP = {
    home: { method: "GET", path: "/", body: "Welcome to the shop" },
    info: { method: "GET", path: "/public/info", body: "Opening hours: 9 to 5" },
    orders: { method: "GET", path: "/orders", body: "Your orders" },
    order: { method: "GET", path: "/orders/{id}", body: "One order" },
    create: { method: "POST", path: "/orders", body: "Order created" },
    remove: { method: "DELETE", path: "/orders/{id}", body: "Order deleted" },
    export: { method: "GET", path: "/orders/admin/export", body: "All orders as CSV" },
    admin: { method: "GET", path: "/admin/users", body: "User list" },
    me: { method: "GET", path: "/api/me", body: "Who am I" },
    data: { method: "GET", path: "/api/data", body: "Some data" },
    hook: { method: "POST", path: "/webhooks/payment", body: "Payment received" },
    dash: { method: "GET", path: "/dashboard", body: "Your dashboard" },
    profile: { method: "GET", path: "/users/{id}/profile", body: "A profile" },
    login: { method: "GET", path: "/login", body: "<h2>Our own login page</h2>" },
} satisfies Record<string, Ep>;

const NAMES: Record<string, string> = { GET: "get", POST: "post", PUT: "put", DELETE: "delete" };
const MAPPING: Record<string, string> = { GET: "GetMapping", POST: "PostMapping", PUT: "PutMapping", DELETE: "DeleteMapping" };

export function controller(eps: Ep[]): string {
    const used = new Set<string>();
    const methods = eps.map((e) => {
        let name = NAMES[e.method] + e.path.replace(/\{[^}]*\}/g, "").split("/").filter(Boolean).map((s) => s[0].toUpperCase() + s.slice(1)).join("");
        if (name === NAMES[e.method]) name += "Home";
        while (used.has(name)) name += "2";
        used.add(name);
        const vars = [...e.path.matchAll(/\{([^}]*)\}/g)].map((m) => `@PathVariable String ${m[1]}`).join(", ");
        const body = e.body.replace(/"/g, '\\"');
        return `    @${MAPPING[e.method]}("${e.path}")${e.pre ? `\n    @PreAuthorize("${e.pre}")` : ""}\n    public String ${name}(${vars}) {\n        return "${body}";\n    }\n`;
    });
    return `package com.example.shop.web;\n\n@RestController\npublic class ShopController {\n\n${methods.join("\n")}}\n`;
}

const indent = (t: string, n: number) =>
    t
        .split("\n")
        .map((l) => (l.trim() ? " ".repeat(n) + l : l))
        .join("\n");

/** The SecurityConfig.java file: `chain` holds the lines after `http`, `beans` the other @Bean methods. */
export function cfg(chain: string, beans = "", opts: { anno?: string[] } = {}): string {
    const annos = ["@Configuration", "@EnableWebSecurity", ...(opts.anno ?? [])].join("\n");
    const beanText = beans.trim() ? "\n" + beans.trim().split(/\n\n+/).map((b) => indent(b.trim(), 4)).join("\n\n") + "\n" : "";
    return `package com.example.shop.config;

// The imports are left out in this lab. A real file needs them (see the cheat sheet).

${annos}
public class SecurityConfig {

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
${indent(chain.trim(), 12)};
        return http.build();
    }
${beanText}}
`;
}

/** Three users. Passwords are "pw". alice and bob are USERs, admin is ADMIN and USER. */
export const usersBean = (pw = '"{noop}pw"', params = "") => `@Bean
public UserDetailsService users(${params}) {
    UserDetails alice = User.withUsername("alice").password(${pw}).roles("USER").build();
    UserDetails bob = User.withUsername("bob").password(${pw}).roles("USER").build();
    UserDetails admin = User.withUsername("admin").password(${pw}).roles("ADMIN", "USER").build();
    return new InMemoryUserDetailsManager(alice, bob, admin);
}`;

export const FORM = ".formLogin(Customizer.withDefaults())";
export const BASIC = ".httpBasic(Customizer.withDefaults())";

export const DB_SERVICE = `package com.example.shop.security;

@Service
public class DbUserDetailsService implements UserDetailsService {

    private final UserRepository users;

    public DbUserDetailsService(UserRepository users) {
        this.users = users;
    }

    @Override
    public UserDetails loadUserByUsername(String username) {
        // reads the row from the "users" table (see data.sql) and builds a UserDetails
        return users.findByUsername(username)
            .map(AppUser::toUserDetails)
            .orElseThrow(() -> new UsernameNotFoundException(username));
    }
}
`;

export const dataSql = () => `-- The "users" table, as loaded at start-up. Passwords were hashed by the sign-up code a year ago.
INSERT INTO users (username, password, role) VALUES ('alice', '{bcrypt}${labBcrypt("pw")}', 'USER');
INSERT INTO users (username, password, role) VALUES ('carol', '{noop}legacy', 'USER');
`;

export const JWT_PROPS = `# Where the identity provider lives
spring.security.oauth2.resourceserver.jwt.jwk-set-uri=https://auth.example.com/.well-known/jwks.json
`;
