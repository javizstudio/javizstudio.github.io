// Copy-ready snippets for the "Cheat sheet" tab. Spring Boot 3, Spring Security 6 (lambda DSL).
// The lab leaves imports out of its editor files. These snippets show the ones a real project needs.

export type Snippet = { title: string; note: string; code: string };
export type Section = { icon: string; title: string; snippets: Snippet[] };

const IMPORTS = `import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.web.SecurityFilterChain;`;

export const CHEATSHEET: Section[] = [
    {
        icon: "🧱",
        title: "A starting point",
        snippets: [
            {
                title: "SecurityConfig skeleton",
                note: "One SecurityFilterChain bean. It replaces Boot's default chain, so say what needs a login.",
                code: `${IMPORTS}

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/public/**").permitAll()
                .requestMatchers("/admin/**").hasRole("ADMIN")
                .anyRequest().authenticated()
            )
            .formLogin(Customizer.withDefaults())
            .httpBasic(Customizer.withDefaults());
        return http.build();
    }
}`,
            },
            {
                title: "Quick user for development",
                note: "In application.properties. Boot creates one user. Do not ship this.",
                code: `spring.security.user.name=dev
spring.security.user.password=dev123
spring.security.user.roles=USER`,
            },
        ],
    },
    {
        icon: "🚦",
        title: "Rules",
        snippets: [
            {
                title: "Matchers, methods and order",
                note: "First match wins. anyRequest() must be last. A request that matches no rule is denied.",
                code: `.authorizeHttpRequests(auth -> auth
    .requestMatchers(HttpMethod.DELETE, "/orders/**").hasRole("ADMIN")
    .requestMatchers("/orders/**").authenticated()
    .requestMatchers("/actuator/health").permitAll()
    .anyRequest().denyAll()
)`,
            },
            {
                title: "Roles and authorities",
                note: 'hasRole("ADMIN") checks ROLE_ADMIN. hasAuthority checks the text exactly. Never write ROLE_ inside hasRole.',
                code: `.requestMatchers("/admin/**").hasRole("ADMIN")                 // ROLE_ADMIN
.requestMatchers("/admin/**").hasAnyRole("ADMIN", "OPS")
.requestMatchers("/reports/**").hasAuthority("reports:read")   // exact text
.requestMatchers("/orders").hasAnyAuthority("orders:read", "SCOPE_orders:read")`,
            },
            {
                title: "Old name → new name",
                note: "Removed in Spring Security 6.",
                code: `// WebSecurityConfigurerAdapter  →  a SecurityFilterChain @Bean
// authorizeRequests()           →  authorizeHttpRequests(auth -> ...)
// antMatchers / mvcMatchers / regexMatchers  →  requestMatchers(...)
// http.csrf().disable()         →  http.csrf(csrf -> csrf.disable())
// .and() chains                 →  one lambda per section`,
            },
        ],
    },
    {
        icon: "🔑",
        title: "Users and passwords",
        snippets: [
            {
                title: "In-memory users with an encoder",
                note: "Always take the PasswordEncoder bean and encode. DelegatingPasswordEncoder writes {bcrypt}... and can read old formats too.",
                code: `@Bean
public PasswordEncoder passwordEncoder() {
    return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    // or: return new BCryptPasswordEncoder();   // strength 4 to 31, default 10
}

@Bean
public UserDetailsService users(PasswordEncoder encoder) {
    UserDetails alice = User.withUsername("alice")
        .password(encoder.encode("change-me"))
        .roles("USER")
        .build();
    return new InMemoryUserDetailsManager(alice);
}`,
            },
            {
                title: "Database users (JPA)",
                note: "Any @Service that implements UserDetailsService is picked up. Stored passwords need an {id} prefix with the delegating encoder.",
                code: `@Service
public class DbUserDetailsService implements UserDetailsService {
    private final UserRepository users;

    public DbUserDetailsService(UserRepository users) { this.users = users; }

    @Override
    public UserDetails loadUserByUsername(String username) {
        return users.findByUsername(username)
            .map(u -> User.withUsername(u.getUsername())
                .password(u.getPassword())          // {bcrypt}$2a$10$...
                .roles(u.getRole())
                .build())
            .orElseThrow(() -> new UsernameNotFoundException(username));
    }
}`,
            },
        ],
    },
    {
        icon: "🍪",
        title: "Login, sessions and logout",
        snippets: [
            {
                title: "Form login with your own page",
                note: "With your own page you must permit it, or the browser loops.",
                code: `.formLogin(form -> form
    .loginPage("/login")
    .defaultSuccessUrl("/dashboard", true)
    .permitAll()
)`,
            },
            {
                title: "Sessions",
                note: "changeSessionId is the default fixation protection. maximumSessions needs a HttpSessionEventPublisher bean in a real app.",
                code: `.sessionManagement(session -> session
    .sessionFixation(fixation -> fixation.changeSessionId())
    .maximumSessions(1)
    // .maxSessionsPreventsLogin(true)   // refuse the new login instead
)

@Bean
public HttpSessionEventPublisher httpSessionEventPublisher() {
    return new HttpSessionEventPublisher();
}`,
            },
            {
                title: "Logout",
                note: "With CSRF on, logout is a POST.",
                code: `.logout(logout -> logout
    .logoutUrl("/logout")
    .logoutSuccessUrl("/goodbye")
    .deleteCookies("JSESSIONID")
)`,
            },
        ],
    },
    {
        icon: "🎫",
        title: "JWT resource server",
        snippets: [
            {
                title: "Accept Bearer tokens",
                note: "Stateless API. Bearer requests skip CSRF checks.",
                code: `.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
.oauth2ResourceServer(oauth2 -> oauth2
    .jwt(Customizer.withDefaults())
)

# application.properties
spring.security.oauth2.resourceserver.jwt.issuer-uri=https://auth.example.com
spring.security.oauth2.resourceserver.jwt.audiences=orders-api`,
            },
            {
                title: "Scopes and a roles claim",
                note: "scope orders:read becomes SCOPE_orders:read. For a roles claim set the claim name and the prefix.",
                code: `.requestMatchers(HttpMethod.GET, "/orders/**").hasAuthority("SCOPE_orders:read")

@Bean
public JwtAuthenticationConverter jwtAuthenticationConverter() {
    JwtGrantedAuthoritiesConverter authorities = new JwtGrantedAuthoritiesConverter();
    authorities.setAuthoritiesClaimName("roles");
    authorities.setAuthorityPrefix("ROLE_");
    JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(authorities);
    return converter;
}
// .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(jwtAuthenticationConverter())))`,
            },
        ],
    },
    {
        icon: "🛡",
        title: "CSRF and CORS",
        snippets: [
            {
                title: "CSRF",
                note: "Keep it on for cookie sessions. Exempt only what you must.",
                code: `.csrf(csrf -> csrf
    .ignoringRequestMatchers("/webhooks/**")
)

// single-page app, same site, cookie login:
.csrf(csrf -> csrf
    .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
)

// stateless token API only:
.csrf(csrf -> csrf.disable())`,
            },
            {
                title: "CORS",
                note: "cors(withDefaults()) uses the CorsConfigurationSource bean. List origins, methods and headers. No * with credentials.",
                code: `.cors(Customizer.withDefaults())

@Bean
public UrlBasedCorsConfigurationSource corsConfigurationSource() {
    CorsConfiguration config = new CorsConfiguration();
    config.setAllowedOrigins(List.of("https://app.example.com"));
    config.setAllowedMethods(List.of("GET", "POST", "PUT"));
    config.setAllowedHeaders(List.of("Authorization", "Content-Type"));
    config.setAllowCredentials(true);
    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", config);
    return source;
}`,
            },
        ],
    },
    {
        icon: "🧰",
        title: "Method security and headers",
        snippets: [
            {
                title: "@PreAuthorize",
                note: "Needs @EnableMethodSecurity on a @Configuration class.",
                code: `@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig { ... }

@GetMapping("/users/{id}/profile")
@PreAuthorize("hasRole('ADMIN') or #id == authentication.name")
public String profile(@PathVariable String id) { ... }`,
            },
            {
                title: "Headers",
                note: "Defaults: nosniff, X-Frame-Options DENY, cache control, X-XSS-Protection 0, HSTS on HTTPS.",
                code: `.headers(headers -> headers
    .frameOptions(frame -> frame.sameOrigin())
    .contentSecurityPolicy(csp -> csp
        .policyDirectives("default-src 'self'")
    )
)`,
            },
        ],
    },
];
