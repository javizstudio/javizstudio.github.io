// Compose Lab tests. The numbers below were worked out by hand (see the comments), not copied from the engine.
// Run with: npm run test:compose

import { checkMission, applyPatch, WORKFLOW_FILE } from "./check";
import { newWorld, parseWorkflow, runWorkflow, type CiEvent } from "./ci";
import { interpolate, loadConfig, parseEnvFile } from "./config";
import { ComposeHost } from "./engine";
import { evalExpr } from "./expr";
import { WORLDS, missions, rankFor, worldStart } from "./missions";
import type { Program } from "./programs";
import { readYaml, seconds, shellSplit } from "./yaml-lite";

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
const has = (name: string, text: string, part: string) => {
    checks++;
    if (!text.includes(part)) fail(`${name}: expected "${part}" in ${JSON.stringify(text.slice(0, 300))}`);
};

// ---------- YAML ----------
const y = (t: string) => {
    const r = readYaml(t);
    return r.ok ? r.value : `ERROR ${r.error}`;
};
eq("yaml map and list", y("a:\n  - 1\n  - x\nb: {c: d}\n"), { a: [1, "x"], b: { c: "d" } });
eq("yaml quoted port stays text", y('ports:\n  - "8080:80"\n  - 5432:5432\n'), { ports: ["8080:80", "5432:5432"] });
eq("yaml block text", y("run: |\n  echo a\n  echo b\n"), { run: "echo a\necho b\n" });
eq("yaml comment", y("a: 1 # note\n# whole line\nb: 2\n"), { a: 1, b: 2 });
eq("yaml flow list", y('test: ["CMD-SHELL", "pg_isready -U postgres"]\n'), { test: ["CMD-SHELL", "pg_isready -U postgres"] });
has("yaml tab is an error", String(y("a:\n\tb: 1\n")), "tab");
has("yaml duplicate key", String(y("a: 1\na: 2\n")), "duplicate key");
has("yaml bad indent names the line", String(y("services:\n  web:\n    image: x\n   ports: []\n")), "line 4");
has("yaml anchors are refused", String(y("a: &x 1\nb: *x\n")), "anchors");
eq("duration 5s", seconds("5s"), 5);
eq("duration 1m30s", seconds("1m30s"), 90);
eq("duration 500ms", seconds("500ms"), 0.5);
eq("duration nonsense", seconds("soon"), null);
eq("shell split", shellSplit(`psql -U postgres -c "SELECT 'a b'"`), ["psql", "-U", "postgres", "-c", "SELECT 'a b'"]);

// ---------- Compose config ----------
eq(".env parsing", parseEnvFile("# c\nA=1\nexport B = two\nC=\"x y\"\nD=z # tail\nbad line\n"), { A: "1", B: "two", C: "x y", D: "z" });
const warn: string[] = [];
const vars = { A: "1", E: "" };
eq("interpolate plain", interpolate("${A}-$A-$$A", vars, warn), "1-1-$A");
eq("interpolate default for unset", interpolate("${NOPE:-fallback}", vars, warn), "fallback");
eq("interpolate :- also for empty", interpolate("${E:-fb}", vars, warn), "fb");
eq("interpolate - keeps empty", interpolate("[${E-fb}]", vars, warn), "[]");
eq("interpolate unset warns and is blank", [interpolate("x${NOPE}y", vars, warn), warn.length], ["xy", 1]);
try {
    interpolate("${NOPE:?need NOPE}", vars, []);
    fail("interpolate :? should throw");
} catch (e) {
    has("interpolate :? message", (e as Error).message, "required variable NOPE is missing a value: need NOPE");
}
const cfg = (files: Record<string, string>, opts = {}) => loadConfig(files, opts);
const base = cfg({
    "compose.yaml": `version: "3"
services:
  web:
    image: nginx
    ports:
      - "8080:80"
      - 127.0.0.1:9000:90/udp
      - "3000"
      - "7000-7002:3000"
    volumes:
      - data:/d
      - ./site:/s:ro
      - /anon
    environment:
      - A=1
      - B
    networks:
      front:
        aliases: [www]
    depends_on:
      db:
        condition: service_healthy
    restart: on-failure:3
    deploy:
      replicas: 2
  db:
    image: postgres:16
    healthcheck:
      test: ["CMD-SHELL", "pg_isready"]
      interval: 5s
      retries: 2
      start_period: 1m
volumes:
  data:
networks:
  front:
`,
});
eq("config loads", base.error, undefined);
eq("config warns about version", base.warnings.some((w) => w.includes("`version` is obsolete")), true);
const web = base.services[0];
eq("ports parsed", web.ports.map((p) => [p.hostIp, p.host, p.hostEnd, p.container, p.proto]), [["0.0.0.0", 8080, null, 80, "tcp"], ["127.0.0.1", 9000, null, 90, "udp"], ["0.0.0.0", null, null, 3000, "tcp"], ["0.0.0.0", 7000, 7002, 3000, "tcp"]]);
eq("volume kinds", web.volumes.map((v) => [v.kind, v.source, v.target, v.ro]), [["named", "data", "/d", false], ["bind", "./site", "/s", true], ["anon", "", "/anon", false]]);
eq("environment list becomes a map", web.env, { A: "1", B: "" });
eq("network aliases", [web.networks, web.aliases], [["front"], { front: ["www"] }]);
eq("restart with count", [web.restart, web.maxRetries], ["on-failure", 3]);
eq("replicas", web.replicas, 2);
eq("healthcheck numbers", base.services[1].healthcheck, { test: "pg_isready", interval: 5, retries: 2, startPeriod: 60 });

const err = (files: Record<string, string>, opts = {}) => cfg(files, opts).error ?? "(no error)";
eq("unknown service in depends_on", err({ "compose.yaml": "services:\n  web:\n    image: x\n    depends_on: [db]\n" }), 'service "web" depends on undefined service "db": invalid compose project');
eq("service_healthy needs a healthcheck", err({ "compose.yaml": "services:\n  web:\n    image: x\n    depends_on:\n      db:\n        condition: service_healthy\n  db:\n    image: y\n" }), 'service "web" depends on "db" with condition service_healthy, but "db" has no healthcheck');
eq("undefined volume", err({ "compose.yaml": "services:\n  db:\n    image: x\n    volumes:\n      - pg:/d\n" }), 'service "db" refers to undefined volume pg: invalid compose project');
eq("undefined network", err({ "compose.yaml": "services:\n  db:\n    image: x\n    networks: [back]\n" }), 'service "db" refers to undefined network back: invalid compose project');
eq("neither image nor build", err({ "compose.yaml": "services:\n  db:\n    ports: []\n" }), 'service "db" has neither an image nor a build context specified: invalid compose project');
eq("container_name with replicas", err({ "compose.yaml": "services:\n  api:\n    image: x\n    container_name: api\n    deploy:\n      replicas: 3\n" }), "can't set container_name and api as container name must be unique: invalid compose project");
eq("dependency cycle", err({ "compose.yaml": "services:\n  a:\n    image: x\n    depends_on: [b]\n  b:\n    image: x\n    depends_on: [a]\n" }), "dependency cycle detected: a -> b -> a");
eq("typo in a service key", err({ "compose.yaml": "services:\n  a:\n    image: x\n    portz: []\n" }).includes("Additional property portz is not allowed"), true);
eq("no file", err({}), "no configuration file provided: not found");
eq("bad port", err({ "compose.yaml": 'services:\n  a:\n    image: x\n    ports:\n      - "abc:80"\n' }).includes("invalid containerPort: abc"), true);

const ov = cfg({
    "compose.yaml": "services:\n  web:\n    image: nginx\n    command: a b\n    ports:\n      - '80:80'\n    environment:\n      A: base\n      B: base\n",
    "compose.override.yaml": "services:\n  web:\n    command: c\n    ports:\n      - '8080:80'\n    environment:\n      B: over\n      C: new\n",
});
eq("override: ports are combined", ov.services[0].ports.map((p) => p.host), [80, 8080]);
eq("override: environment is merged, override wins", ov.services[0].env, { A: "base", B: "over", C: "new" });
eq("override: command is replaced", ov.services[0].command, "c");
eq("-f ignores the override file", cfg({ "compose.yaml": "services:\n  web:\n    image: n\n", "compose.override.yaml": "services:\n  x:\n    image: y\n" }, { fileArgs: ["compose.yaml"] }).services.length, 1);
eq("profiles: inactive service is left out", cfg({ "compose.yaml": "services:\n  a:\n    image: x\n  t:\n    image: y\n    profiles: [tools]\n" }).services.map((s) => s.name), ["a"]);
eq("profiles: enabled", cfg({ "compose.yaml": "services:\n  a:\n    image: x\n  t:\n    image: y\n    profiles: [tools]\n" }, { profiles: ["tools"] }).services.map((s) => s.name), ["a", "t"]);

// ---------- Engine: timelines (T=0 is the moment of `up`) ----------
const API: Program = { kind: "app", listen: 3000, ready: 2, body: "api ok", tools: ["wget", "curl"], connects: [{ host: "DB_HOST", port: "DB_PORT", defPort: 5432, pass: "DB_PASSWORD", passFile: "DB_PASSWORD_FILE", label: "postgres" }] };
const DF = { "api/Dockerfile": "FROM node" };
const stack = (api: string, db = "", top = "") => `services:\n  api:\n    build: ./api\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n${api}  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n${db}${top}`;
const host = (compose: string, extra: Record<string, string> = {}, busy: number[] = []) => new ComposeHost({ "compose.yaml": compose, ...DF, ...extra }, { apps: { "build:api": API }, busyPorts: busy });
const HC = (iv: string, more = "") => `    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n      interval: ${iv}\n${more}`;
const WAIT = "    depends_on:\n      db:\n        condition: service_healthy\n";

{
    // db is ready 5 s after it starts; the first probe (interval 5s) is at 5 and passes, so api starts at 5, connects at 6, ready at 7.
    const h = host(stack(WAIT, HC("5s")));
    const r = h.run("docker compose up -d");
    eq("healthy dependency: up works", r.code, 0);
    eq("db starts at 0", h.ctr("db")!.startedAt, 0);
    eq("api starts when db is healthy (5)", h.ctr("api")!.startedAt, 5);
    eq("api never restarted", h.ctr("api")!.restarts, 0);
    eq("clock = last start + 60", h.clock, 65);
    eq("health is healthy", h.ctr("db")!.health, "healthy");
    const ps = h.run("docker compose ps").text;
    has("ps shows db status", ps, "Up 65 seconds (healthy)");
    has("ps shows api status", ps, "Up 60 seconds");
    has("ps shows the port mapping column header", ps, "PORTS");
    eq("api answers inside the network (wget by service name)", h.run("docker compose exec api nc -z db 5432").code, 0);
}
{
    // default interval is 30 s: first probe at 30
    const h = host(stack(WAIT, '    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n'));
    h.run("docker compose up -d");
    eq("default interval 30s delays the api to 30", h.ctr("api")!.startedAt, 30);
}
{
    // interval 2s: probes at 2 and 4 fail (db ready at 5), the one at 6 passes
    const h = host(stack(WAIT, HC("2s")));
    h.run("docker compose up -d");
    eq("interval 2s: api starts at 6", h.ctr("api")!.startedAt, 6);
}
{
    // interval 1s, retries 3: probes 1,2,3 fail, so db is unhealthy at 3, before the pass at 5
    const h = host(stack(WAIT, HC("1s")));
    const r = h.run("docker compose up -d");
    eq("interval 1s: up fails", r.code, 1);
    has("interval 1s: message", r.text, "dependency failed to start: container myapp-db-1 is unhealthy");
    eq("interval 1s: api never started", h.ctr("api")!.state, "created");
}
{
    // start_period 10s: failures during the first 10 s do not count, probe at 5 passes
    const h = host(stack(WAIT, HC("1s", "      start_period: 10s\n")));
    h.run("docker compose up -d");
    eq("start_period: api starts at 5", h.ctr("api")!.startedAt, 5);
}
{
    // no depends_on, restart: no. api starts at 0, connects at 1 (db ready at 5), exits 1 at 1.
    const h = host(stack(""));
    h.run("docker compose up -d");
    const a = h.ctr("api")!;
    eq("race: api exited with 1", [a.state, a.exitCode, a.restarts], ["exited", 1, 0]);
    has("race: log", h.run("docker compose logs api").text, "connect ECONNREFUSED 172.18.0.");
    eq("race: ps hides exited, ps -a shows it", [h.run("docker compose ps").text.includes("myapp-api-1"), h.run("docker compose ps -a").text.includes("Exited (1)")], [false, true]);
}
{
    // restart: on-failure. Attempts start at 0 (fail at 1), 2 (fail at 3), 5 (connect at 6 >= 5: works). Delays 1 s, 2 s.
    const h = host(stack("    restart: on-failure\n"));
    h.run("docker compose up -d");
    const a = h.ctr("api")!;
    eq("on-failure: recovers on the third try", [a.state, a.restarts, a.startedAt], ["running", 2, 5]);
}
{
    // on-failure:1 allows one restart only: starts at 0 and 2, both fail
    const h = host(stack("    restart: on-failure:1\n"));
    h.run("docker compose up -d");
    const a = h.ctr("api")!;
    eq("on-failure:1 gives up", [a.state, a.restarts], ["exited", 1]);
}
{
    // localhost never works. Attempt starts: 0, 2, 5, 10, 19, 36, 69. At T=60 six have started (restarts 5); the last ended at 37, next start 69 is later, so it is "restarting".
    const h = host(stack("    restart: unless-stopped\n").replace("DB_HOST: db", "DB_HOST: localhost"));
    h.run("docker compose up -d");
    const a = h.ctr("api")!;
    eq("crash loop with localhost", [a.state, a.restarts], ["restarting", 5]);
    has("crash loop status", h.run("docker compose ps").text, "Restarting (1)");
    has("crash loop log", h.run("docker compose logs api").text, "connect ECONNREFUSED 127.0.0.1:5432");
}
{
    // Wrong things the api can do: unknown host, wrong password, wrong port
    const t = (patch: (s: string) => string) => {
        const h = host(patch(stack("")));
        h.run("docker compose up -d");
        h.run("docker compose restart api");
        return h.run("docker compose logs api").text;
    };
    has("unknown host", t((s) => s.replace("DB_HOST: db", "DB_HOST: postgres")), "getaddrinfo ENOTFOUND postgres");
    has("wrong password", t((s) => s.replace("DB_PASSWORD: secret", "DB_PASSWORD: nope")), 'password authentication failed for user "postgres"');
    has("wrong port", t((s) => s.replace("DB_HOST: db", "DB_HOST: db\n      DB_PORT: 5433")), "ECONNREFUSED");
}
{
    // the api is started 5s after db when it depends on it being started? No: started = same moment. A dependency on "started" gives start time 0.
    const h = host(stack("    depends_on:\n      - db\n"));
    h.run("docker compose up -d");
    eq("service_started does not wait", h.ctr("api")!.startedAt, 0);
}
{
    // migration job: db healthy at 5, migrate starts 5, connects at 6, runs 3 s: ends at 5+1+3 = 9. api starts at 9.
    const files = {
        "compose.yaml":
            'services:\n  api:\n    build: ./api\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      db:\n        condition: service_healthy\n      migrate:\n        condition: service_completed_successfully\n  migrate:\n    build: ./migrate\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      db:\n        condition: service_healthy\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready"]\n      interval: 5s\n',
        ...DF,
        "migrate/Dockerfile": "FROM node",
    };
    const h = new ComposeHost(files, {
        apps: {
            "build:api": { ...API, connects: [{ ...API.connects![0], table: "users" }] },
            "build:migrate": { kind: "job", ready: 1, tools: [], job: { secs: 3, creates: "users" }, connects: [{ host: "DB_HOST", defPort: 5432, pass: "DB_PASSWORD", label: "postgres" }] },
        },
    });
    const r = h.run("docker compose up -d");
    eq("migration: up works", r.code, 0);
    eq("migration: job starts at 5 and exits 0", [h.ctr("migrate")!.startedAt, h.ctr("migrate")!.state, h.ctr("migrate")!.exitCode], [5, "exited", 0]);
    eq("migration: api starts at 9 and never restarts", [h.ctr("api")!.startedAt, h.ctr("api")!.restarts, h.ctr("api")!.state], [9, 0, "running"]);
    // without the dependency the api (start 5, connect 6) is too early: the table appears at 9
    const h2 = new ComposeHost({ ...files, "compose.yaml": files["compose.yaml"].replace("      migrate:\n        condition: service_completed_successfully\n", "") }, { apps: h["apps"] });
    h2.run("docker compose up -d");
    eq("no wait for the job: api dies", [h2.ctr("api")!.state, h2.ctr("api")!.exitCode], ["exited", 1]);
    has("no wait for the job: log", h2.run("docker compose logs api").text, 'relation "users" does not exist');
}

// ---------- Engine: reachability ----------
{
    // a: front; b: front+back; c: back; d: default network (no networks key)
    const h = host("services:\n  a:\n    image: alpine\n    command: sleep infinity\n    networks: [front]\n  b:\n    image: alpine\n    command: sleep infinity\n    networks: [front, back]\n  c:\n    image: alpine\n    command: sleep infinity\n    networks: [back]\n  d:\n    image: alpine\n    command: sleep infinity\nnetworks:\n  front:\n  back:\n");
    const r = h.run("docker compose up -d");
    eq("networks: up works", r.code, 0);
    const pairs: [string, string, boolean][] = [["a", "b", true], ["b", "a", true], ["b", "c", true], ["a", "c", false], ["c", "a", false], ["a", "d", false], ["d", "b", false]];
    for (const [x, z, want] of pairs) eq(`reach ${x} -> ${z}`, h.canReach(x, z), want);
    has("DNS works on a shared network", h.run("docker compose exec a getent hosts b").text, "b");
    eq("DNS fails across networks", h.run("docker compose exec a getent hosts c").code, 2);
    eq("ping by name on a shared network", h.run("docker compose exec b ping -c 1 c").code, 0);
    eq("ping fails across networks", h.run("docker compose exec a ping -c 1 c").code, 1);
    has("networks created", r.text, "Network myapp_front  Created");
    has("default network only when needed", r.text, "Network myapp_default  Created");
}

// ---------- Engine: what survives down and down -v ----------
{
    const sqlW = `docker compose exec db psql -U postgres -c "CREATE TABLE notes (t text); INSERT INTO notes VALUES ('milk')"`;
    const sqlR = `docker compose exec db psql -U postgres -c "SELECT * FROM notes"`;
    const mk = (vol: string, top = "") => host(`services:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n${vol}${top}`);
    const cycle = (h: ComposeHost, down: string) => {
        h.run("docker compose up -d");
        h.run(sqlW);
        h.run(down);
        h.run("docker compose up -d");
        return h.run(sqlR);
    };
    // named volume: survives down, lost with down -v
    let h = mk("    volumes:\n      - pg:/var/lib/postgresql/data\n", "volumes:\n  pg:\n");
    has("named volume survives down", cycle(h, "docker compose down").text, "milk");
    eq("named volume listed", h.run("docker volume ls").text.includes("myapp_pg"), true);
    h = mk("    volumes:\n      - pg:/var/lib/postgresql/data\n", "volumes:\n  pg:\n");
    let r = cycle(h, "docker compose down -v");
    has("named volume is gone after down -v", r.text, 'relation "notes" does not exist');
    // no volume: lost with plain down
    h = mk("");
    has("no volume: lost after down", cycle(h, "docker compose down").text, 'relation "notes" does not exist');
    // no volume: stop and start keep the container layer
    h = mk("");
    h.run("docker compose up -d");
    h.run(sqlW);
    h.run("docker compose stop");
    eq("stop: container exited", h.ctr("db")!.state, "exited");
    h.run("docker compose start");
    has("no volume: survives stop and start", h.run(sqlR).text, "milk");
    h.run("docker compose restart db");
    has("no volume: survives restart", h.run(sqlR).text, "milk");
    // bind mount: always survives, even down -v, and the files are on the laptop
    h = mk("    volumes:\n      - ./pgdata:/var/lib/postgresql/data\n");
    has("bind mount survives down -v", cycle(h, "docker compose down -v").text, "milk");
    eq("bind mount files are host files", Object.keys(h.files).filter((f) => f.startsWith("pgdata/")).sort(), ["pgdata/PG_VERSION", "pgdata/auth", "pgdata/tables.json", "pgdata/user"]);
    // wrong mount path: data is lost
    h = mk("    volumes:\n      - pg:/var/lib/postgres/data\n", "volumes:\n  pg:\n");
    has("volume at the wrong path does not help", cycle(h, "docker compose down").text, 'relation "notes" does not exist');
    // anonymous volume: a new one every time, the old one is left behind until down -v
    h = mk("    volumes:\n      - /var/lib/postgresql/data\n");
    has("anonymous volume does not come back", cycle(h, "docker compose down").text, 'relation "notes" does not exist');
    eq("anonymous volumes pile up (one orphan + one in use)", h.volumes.filter((v) => v.anon).length, 2);
    h.run("docker compose down -v");
    eq("down -v removes anonymous volumes too", h.volumes.length, 0);
    // POSTGRES_PASSWORD is only read on first init: the volume remembers
    h = mk("    volumes:\n      - pg:/var/lib/postgresql/data\n", "volumes:\n  pg:\n");
    h.run("docker compose up -d");
    h.run("docker compose down");
    h.files["compose.yaml"] = h.files["compose.yaml"].replace("POSTGRES_PASSWORD: secret", "POSTGRES_PASSWORD: changed");
    h.run("docker compose up -d");
    eq("old password stays in the volume", h.fsRead(h.ctr("db")!, "/var/lib/postgresql/data/auth"), "secret");
    // empty password: postgres refuses
    h = new ComposeHost({ "compose.yaml": "services:\n  db:\n    image: postgres:16\n" });
    r = h.run("docker compose up -d");
    eq("no password: db exits 1", [h.ctr("db")!.state, h.ctr("db")!.exitCode], ["exited", 1]);
    has("no password: log", h.run("docker compose logs db").text, "Database is uninitialized and superuser password is not specified");
}

// ---------- Engine: bind vs named volume for static files ----------
{
    const files = { "site/index.html": "v1" };
    let h = new ComposeHost({ "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports: ["8080:80"]\n    volumes:\n      - ./site:/usr/share/nginx/html:ro\n', ...files });
    h.run("docker compose up -d");
    eq("bind mount serves the host file", h.run("curl localhost:8080").data?.body, "v1");
    h.files["site/index.html"] = "v2";
    eq("bind mount shows edits at once", h.run("curl localhost:8080").data?.body, "v2");
    eq("read-only bind mount refuses writes", h.run("docker compose exec web sh -c 'echo x > /usr/share/nginx/html/a.txt'").code, 1);
    h = new ComposeHost({ "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports: ["8080:80"]\n    volumes:\n      - site:/usr/share/nginx/html\nvolumes:\n  site:\n', ...files });
    h.run("docker compose up -d");
    eq("named volume starts with the image's files", h.run("curl localhost:8080").data?.body, "Welcome to nginx!");
    h.files["site/index.html"] = "v2";
    eq("named volume ignores laptop edits", h.run("curl localhost:8080").data?.body, "Welcome to nginx!");
    h = new ComposeHost({ "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports: ["8080:80"]\n    volumes:\n      - ./empty:/usr/share/nginx/html\n' });
    h.run("docker compose up -d");
    eq("empty bind mount hides the default page (403)", h.run("curl localhost:8080").data?.status, 403);
}

// ---------- Engine: ports ----------
{
    const two = host('services:\n  a:\n    image: nginx\n    ports: ["8080:80"]\n  b:\n    image: adminer\n    ports: ["8080:8080"]\n');
    const r = two.run("docker compose up -d");
    eq("port clash: up fails", r.code, 1);
    has("port clash: message", r.text, "Bind for 0.0.0.0:8080 failed: port is already allocated");
    eq("port clash: first service runs, second only created", [two.ctr("a")!.state, two.ctr("b")!.state], ["running", "created"]);
    const busy = host('services:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: x\n    ports: ["5432:5432"]\n', {}, [5432]);
    has("busy laptop port", busy.run("docker compose up -d").text, "listen tcp 0.0.0.0:5432: bind: address already in use");
    const range = host('services:\n  web:\n    image: nginx\n    ports: ["8000-8002:80"]\n    deploy:\n      replicas: 3\n');
    range.run("docker compose up -d");
    eq("port range gives each replica its own port", [1, 2, 3].map((i) => range.ctr("web", i)!.ports[0].host), [8000, 8001, 8002]);
    eq("three replicas run, names follow compose", [range.running("web"), range.ctr("web", 3)!.name], [3, "myapp-web-3"]);
    const r4 = range.run("docker compose up -d --scale web=4");
    eq("a fourth replica has no free port", r4.code, 1);
    has("a fourth replica: message", r4.text, "no free host port in range 8000-8002");
    const down = range.run("docker compose up -d --scale web=1");
    eq("scaling down removes replicas", [range.running("web"), range.containers.filter((c) => c.service === "web").length], [1, 1]);
    void down;
    const eph = host('services:\n  web:\n    image: nginx\n    ports: ["80"]\n    deploy:\n      replicas: 2\n');
    eph.run("docker compose up -d");
    eq("publishing only the container port picks free host ports", [eph.ctr("web", 1)!.ports[0].host, eph.ctr("web", 2)!.ports[0].host], [32768, 32769]);
    const wrong = host('services:\n  a:\n    image: nginx\n    ports: ["8080:8080"]\n');
    eq("a port nothing listens on: empty reply", [wrong.run("docker compose up -d").code, wrong.run("curl localhost:8080").code], [0, 52]);
    eq("a port nobody published: connection refused", wrong.run("curl localhost:9999").code, 7);
    eq("a stopped container does not hold its port", (() => {
        const h = host('services:\n  a:\n    image: nginx\n    ports: ["8080:80"]\n');
        h.run("docker compose up -d");
        h.run("docker compose stop");
        return h.run("curl localhost:8080").code;
    })(), 7);
}

// ---------- Engine: profiles, config, recreate, errors ----------
{
    const files = "services:\n  api:\n    image: nginx\n  tool:\n    image: adminer\n    profiles: [tools]\n";
    let h = host(files);
    h.run("docker compose up -d");
    eq("profile: not started by default", h.containers.map((c) => c.service), ["api"]);
    h = host(files);
    h.run("docker compose --profile tools up -d");
    eq("profile: started with --profile", h.containers.map((c) => c.service), ["api", "tool"]);
    h = host(files);
    h.run("docker compose up -d tool");
    eq("profile: naming the service starts it", h.containers.map((c) => c.service), ["tool"]);
    h = host(files, { ".env": "COMPOSE_PROFILES=tools\n" });
    h.run("docker compose up -d");
    eq("profile: COMPOSE_PROFILES in .env", h.containers.length, 2);

    h = host("services:\n  w:\n    image: nginx\n    environment:\n      A: one\n");
    h.run("docker compose up -d");
    const id1 = h.ctr("w")!.id;
    eq("up again changes nothing", [h.run("docker compose up -d").text.includes("Running"), h.ctr("w")!.id], [true, id1]);
    h.files["compose.yaml"] = h.files["compose.yaml"].replace("one", "two");
    h.run("docker compose up -d");
    eq("changed config recreates the container", [h.ctr("w")!.id !== id1, h.ctr("w")!.env.A], [true, "two"]);

    eq("config is sorted YAML like the real one", host("services:\n  w:\n    image: nginx\n    ports: ['8080:80']\n").run("docker compose config").text.split("\n").slice(0, 3), ["name: myapp", "networks:", "  default:"]);
    eq("config --services", host(files).run("docker compose config --services").text, "api");
    const bad = host("services:\n  w:\n    image: nginx\n   ports: []\n").run("docker compose up -d");
    eq("yaml error: up fails and names the line", [bad.code, bad.text.includes("line 4")], [1, true]);
    const pull = host("services:\n  a:\n    image: acme/private:1\n  b:\n    image: nginx\n");
    const pr = pull.run("docker compose up -d");
    eq("unknown image stops up before anything starts", [pr.code, pull.containers.length], [1, 0]);
    has("pull access denied", pr.text, "pull access denied for acme/private");
    has("missing build folder", host("services:\n  a:\n    build: ./nope\n").run("docker compose up -d").text, 'unable to prepare context: path "~/myapp/nope" not found');
    has("missing env_file", host("services:\n  a:\n    image: nginx\n    env_file: [x.env]\n").run("docker compose up -d").text, "env file ~/myapp/x.env not found");
    has("missing secret file", host("services:\n  a:\n    image: nginx\n    secrets: [s]\nsecrets:\n  s:\n    file: ./s.txt\n").run("docker compose up -d").text, "bind source path does not exist: ~/myapp/s.txt");
    has("legacy docker-compose hint", host(files).run("docker-compose up -d").text, "docker-compose (with a dash) is the old Compose v1");
    has("version warning in config", host('version: "3.8"\nservices:\n  a:\n    image: nginx\n').run("docker compose config").text, "`version` is obsolete");
    has("exec on a stopped service", host(files).run("docker compose exec api ls").text, 'service "api" is not running');
}
{
    // env: environment beats env_file, secrets are files, .env is not passed to containers
    const h = new ComposeHost({
        "compose.yaml": "services:\n  a:\n    image: alpine\n    command: sleep infinity\n    env_file: [a.env]\n    environment:\n      X: from-environment\n      FROM_DOTENV: ${DOT}\n    secrets: [pw]\nsecrets:\n  pw:\n    file: ./pw.txt\n",
        "a.env": "X=from-file\nY=only-file\n",
        ".env": "DOT=dotenv-value\nNOT_PASSED=1\n",
        "pw.txt": "hunter2\n",
    });
    h.run("docker compose up -d");
    eq("environment wins over env_file", h.run("docker compose exec a printenv X").text, "from-environment");
    eq("env_file values arrive", h.run("docker compose exec a printenv Y").text, "only-file");
    eq(".env fills ${VARS}", h.run("docker compose exec a printenv FROM_DOTENV").text, "dotenv-value");
    eq(".env is NOT passed to the container", h.run("docker compose exec a printenv NOT_PASSED").code, 1);
    eq("secret is a file", h.run("docker compose exec a cat /run/secrets/pw").text, "hunter2");
    eq("secret is not in env", h.run("docker compose exec a env").text.includes("hunter2"), false);
    eq("secret is not in config", h.run("docker compose config").text.includes("hunter2"), false);
}

// ---------- CI: expressions ----------
{
    const ctx = { github: { ref: "refs/heads/main", event_name: "push" }, matrix: { node: "20" }, needs: { build: { result: "success" } } };
    const f = { hashFiles: (p: string[]) => `h(${p.join(",")})`, status: "success" as const };
    const ev = (s: string, status: "success" | "failure" = "success") => evalExpr(s, ctx, { ...f, status });
    eq("== true", ev("github.ref == 'refs/heads/main'"), true);
    eq("== false", ev("github.ref == 'refs/heads/dev'"), false);
    eq("== is case-insensitive", ev("github.event_name == 'PUSH'"), true);
    eq("!=", ev("github.event_name != 'pull_request'"), true);
    eq("&&", ev("github.event_name == 'push' && github.ref == 'refs/heads/main'"), true);
    eq("|| returns the first truthy", ev("'' || 'x'"), "x");
    eq("! and parentheses", ev("!(github.ref == 'a' || github.ref == 'b')"), true);
    eq("contains", ev("contains(github.ref, 'heads')"), true);
    eq("startsWith", ev("startsWith(github.ref, 'refs/tags/')"), false);
    eq("endsWith", ev("endsWith(github.ref, 'main')"), true);
    eq("format", ev("format('{0}-{1}', 'a', matrix.node)"), "a-20");
    eq("hashFiles", ev("hashFiles('**/package-lock.json')"), "h(**/package-lock.json)");
    eq("unknown context is empty", ev("github.nothing"), "");
    eq("success() on success", ev("success()"), true);
    eq("failure() on failure", ev("failure()", "failure"), true);
    eq("always()", ev("always()", "failure"), true);
    eq("needs result", ev("needs.build.result == 'success'"), true);
    eq("number equals text", ev("matrix.node == 20"), true);
    for (const bad of ["github.ref ==", "foo(", "1 < 2", "unknown()"]) {
        checks++;
        try {
            ev(bad);
            fail(`expression "${bad}" should be an error`);
        } catch {
            /* expected */
        }
    }
}

// ---------- CI: workflow files ----------
const wfErr = (t: string) => {
    const r = parseWorkflow(t);
    return r.ok ? "(valid)" : r.error;
};
eq("no jobs", wfErr("on: push\n"), "Invalid workflow file: Required property is missing: jobs");
eq("no triggers", wfErr("jobs:\n  a:\n    runs-on: x\n    steps:\n      - run: ls\n"), "Invalid workflow file: No event triggers defined in `on`");
eq("missing runs-on", wfErr("on: push\njobs:\n  a:\n    steps:\n      - run: ls\n"), "Invalid workflow file: Required property is missing: runs-on (job 'a')");
eq("missing steps", wfErr("on: push\njobs:\n  a:\n    runs-on: x\n"), "Invalid workflow file: Required property is missing: steps (job 'a')");
eq("unknown needs", wfErr("on: push\njobs:\n  a:\n    runs-on: x\n    needs: nope\n    steps:\n      - run: ls\n"), "Invalid workflow file: Job 'a' depends on unknown job 'nope'.");
eq("needs cycle", wfErr("on: push\njobs:\n  a:\n    runs-on: x\n    needs: b\n    steps:\n      - run: ls\n  b:\n    runs-on: x\n    needs: a\n    steps:\n      - run: ls\n"), "Invalid workflow file: Circular dependency between jobs: a -> b -> a");
has("step without run or uses", wfErr("on: push\njobs:\n  a:\n    runs-on: x\n    steps:\n      - name: nothing\n"), "Each step must run a script or an action");
has("unknown trigger", wfErr("on: pushh\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: ls\n"), "Unexpected value 'pushh'");
has("unknown top key", wfErr("on: push\njobz: {}\n"), "Unexpected value 'jobz'");
has("yaml error passes through", wfErr("on: push\njobs:\n  a:\n   runs-on: x\n    steps: []\n"), "yaml:");
eq("on as a string, list or map", ["on: push", "on: [push, pull_request]", "on:\n  push:\n    branches: [main]\n"].map((o) => wfErr(`${o}\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: ls\n`)), ["(valid)", "(valid)", "(valid)"]);

// ---------- CI: runs, hand-computed times ----------
const SETUP = 2; // "set up job"
const wf = (jobs: string, on = "[push, pull_request]") => `name: t\non: ${on}\njobs:\n${jobs}`;
const job = (id: string, steps: string, extra = "") => `  ${id}:\n${extra}    runs-on: ubuntu-latest\n    steps:\n${steps}`;
const CO = "      - uses: actions/checkout@v4\n";
const mainPush: CiEvent = { event: "push", branch: "main", sha: "c0ffee1" };
const PR: CiEvent = { event: "pull_request", branch: "feat", sha: "b2" };
{
    // one job: setup 2 + checkout 3 + setup-node 4 + npm ci 40 (cold) + test 30 = 79, then saving the cache 3 = 82
    const cached = wf(job("test", `${CO}      - uses: actions/setup-node@v4\n        with:\n          node-version: 20\n          cache: npm\n      - run: npm ci\n      - run: npm test\n`));
    const w = newWorld();
    const r1 = runWorkflow(cached, mainPush, w);
    eq("cold run: 2+3+4+40+30+3", [r1.status, r1.total], ["success", SETUP + 3 + 4 + 40 + 30 + 3]);
    eq("cold run: step starts", r1.jobs[0].steps.map((s) => [s.start, s.dur]), [[2, 3], [5, 4], [9, 40], [49, 30]]);
    const r2 = runWorkflow(cached, { ...mainPush, sha: "c0ffee2" }, w);
    eq("warm run: 2+3+4+10+30", r2.total, SETUP + 3 + 4 + 10 + 30);
    const r3 = runWorkflow(cached, { ...mainPush, sha: "c0ffee3", repo: { lockHash: "other" } }, w);
    eq("new lock file: cold again", r3.total, 82);
    // jobs on a PR run too
    eq("pull_request triggers", runWorkflow(cached, PR, w).triggered, true);
    // a cache restored from a key written in the SAME run is not visible to a job that started earlier (needs nothing)
}
{
    // chain lint(8) -> test(30) -> build(25): each job = 2 + 3 + 40 + step. lint 53, test 75, build 70. Chain: 53+75+70 = 198. Parallel: max(53,75)+70 = 145.
    const J = (id: string, run: string, needs = "") => job(id, `${CO}      - run: npm ci\n      - run: ${run}\n`, needs);
    const chain = wf(J("lint", "npm run lint") + J("test", "npm test", "    needs: lint\n") + J("build", "npm run build", "    needs: test\n"));
    const par = wf(J("lint", "npm run lint") + J("test", "npm test") + J("build", "npm run build", "    needs: [lint, test]\n"));
    const rc = runWorkflow(chain, mainPush, newWorld());
    eq("chain: 53 + 75 + 70", [rc.total, rc.jobs.map((j) => [j.id, j.start, j.end])], [198, [["lint", 0, 53], ["test", 53, 128], ["build", 128, 198]]]);
    const rp = runWorkflow(par, mainPush, newWorld());
    eq("parallel: 75 + 70", [rp.total, rp.jobs.map((j) => [j.id, j.start, j.end])], [145, [["lint", 0, 53], ["test", 0, 75], ["build", 75, 145]]]);
    const lintFails = runWorkflow(par, { ...mainPush, repo: { lintPass: false } }, newWorld());
    eq("lint fails (after 2+3+40+8 = 53): build is skipped, run is red", [lintFails.jobs.map((j) => j.status), lintFails.status, lintFails.total], [["failure", "success", "skipped"], "failure", 75]);
    const testFails = runWorkflow(par, { ...mainPush, repo: { testsPass: false } }, newWorld());
    eq("test fails after 2+3+40+20 = 65", [testFails.jobs[1].end, testFails.jobs[2].status], [65, "skipped"]);
    // fail fast inside one job: test (20 s to fail) first, then build and docker never run
    const one = wf(job("ci", `${CO}      - run: npm ci\n      - run: npm test\n      - run: npm run build\n      - run: docker build -t x .\n`));
    const rf = runWorkflow(one, { ...mainPush, repo: { testsPass: false } }, newWorld());
    eq("fail fast: 2+3+40+20 = 65, later steps skipped", [rf.total, rf.jobs[0].steps.map((s) => s.status)], [65, ["success", "success", "failure", "skipped", "skipped"]]);
    const needsInstall = runWorkflow(wf(job("t", `${CO}      - run: npm test\n`)), mainPush, newWorld());
    has("each job starts on a fresh machine: tests without npm ci fail", needsInstall.log.join("\n"), "Run `npm ci` in this job first");
}
{
    // matrix: three instances run in parallel, all start at 0 and take 82 (cold). fail-fast cancels the others when 18 fails at 2+3+4+40+20 = 69
    const m = (extra = "") => wf(job("test", `${CO}      - uses: actions/setup-node@v4\n        with:\n          node-version: \${{ matrix.node }}\n          cache: npm\n      - run: npm ci\n      - run: npm test\n`, `    strategy:\n${extra}      matrix:\n        node: [18, 20, 22]\n`));
    const ok = runWorkflow(m(), mainPush, newWorld());
    eq("matrix names and parallel times", [ok.jobs.map((j) => j.key), ok.jobs.map((j) => [j.start, j.end]), ok.total], [["test (18)", "test (20)", "test (22)"], [[0, 82], [0, 82], [0, 82]], 82]);
    const bad = runWorkflow(m(), { ...mainPush, repo: { failingNode: ["18"] } }, newWorld());
    eq("fail-fast: 18 fails at 69, the others are cancelled at 69", [bad.jobs.map((j) => j.status), bad.jobs.map((j) => j.end), bad.status], [["failure", "cancelled", "cancelled"], [69, 69, 69], "failure"]);
    const slow = runWorkflow(m("      fail-fast: false\n"), { ...mainPush, repo: { failingNode: ["18"] } }, newWorld());
    eq("fail-fast: false lets the others finish", [slow.jobs.map((j) => j.status), slow.jobs.map((j) => j.end)], [["failure", "success", "success"], [69, 79 + 3, 79 + 3]]);
    // include / exclude
    const inc = parseWorkflow(wf(job("t", `${CO}`, "    strategy:\n      matrix:\n        os: [a, b]\n        v: [1, 2]\n        exclude:\n          - os: b\n            v: 2\n        include:\n          - os: c\n            v: 9\n")));
    eq("matrix exclude and include", inc.ok ? inc.wf.jobs[0].matrix : null, [{ os: "a", v: "1" }, { os: "a", v: "2" }, { os: "b", v: "1" }, { os: "c", v: "9" }]);
}
{
    // branch filters
    const onMain = wf(job("t", CO), "\n  push:\n    branches: [main, 'release/**']\n");
    const t = (e: CiEvent, text = onMain) => runWorkflow(text, e, newWorld()).triggered;
    eq("branch filter", [t(mainPush), t({ ...mainPush, branch: "dev" }), t({ ...mainPush, branch: "release/1.2" }), t(PR)], [true, false, true, false]);
    eq("branches-ignore", [t({ ...mainPush, branch: "wip" }, wf(job("t", CO), "\n  push:\n    branches-ignore: [wip]\n")), t(mainPush, wf(job("t", CO), "\n  push:\n    branches-ignore: [wip]\n"))], [false, true]);
}
{
    // job if + needs: deploy only on main push
    const text = wf(job("test", `${CO}      - run: npm test\n`.replace("npm test", "echo hi")) + job("deploy", "      - run: ./deploy.sh\n", "    needs: test\n    if: github.ref == 'refs/heads/main'\n"));
    const w1 = newWorld();
    eq("deploy skipped on a pull request", [runWorkflow(text, PR, w1).jobs[1].status, w1.deployed.production], ["skipped", undefined]);
    const w2 = newWorld();
    eq("deploy runs on main", [runWorkflow(text, mainPush, w2).jobs[1].status, w2.deployed.production?.version], ["success", "c0ffee1"]);
    // if: failure() job runs after a failed need
    const cleanup = wf(job("a", "      - run: exit 1\n") + job("b", "      - run: echo cleanup\n", "    needs: a\n    if: failure()\n") + job("c", "      - run: echo x\n", "    needs: a\n"));
    eq("failure() job runs, plain dependent is skipped", runWorkflow(cleanup, mainPush, newWorld()).jobs.map((j) => j.status), ["failure", "success", "skipped"]);
}
{
    // approval: test 2+3+40+30 = 75, wait 60, deploy 2 + 15 = 17 -> starts at 135 and ends at 152
    const text = wf(job("test", `${CO}      - run: npm ci\n      - run: npm test\n`) + job("deploy", "      - run: ./deploy.sh\n", "    needs: test\n    environment: production\n"), "push");
    const w = newWorld({ environments: { production: { approval: true } } });
    const waiting = runWorkflow(text, mainPush, w);
    eq("no approval: the run waits and deploys nothing", [waiting.status, waiting.jobs[1].status, w.deployed.production], ["waiting", "waiting", undefined]);
    const approved = runWorkflow(text, { ...mainPush, approve: true }, w);
    eq("approved: 75 + 60 wait + 17", [approved.status, approved.jobs[1].start, approved.jobs[1].end, approved.total, approved.jobs[1].waitedFor], ["success", 135, 152, 152, "production"]);
    const free = newWorld();
    eq("environment without rules does not wait", runWorkflow(text, mainPush, free).total, 75 + 17);
}
{
    // secrets: masking, encoded forms leak
    const w = newWorld({ secrets: { DEPLOY_TOKEN: "tok_live_9f8e7d6c5b4a" } });
    const text = wf(job("d", `      - run: echo "\${{ secrets.DEPLOY_TOKEN }}"\n      - run: echo "$T"\n        env:\n          T: \${{ secrets.DEPLOY_TOKEN }}\n      - run: echo "$T" | base64\n        env:\n          T: \${{ secrets.DEPLOY_TOKEN }}\n      - run: echo "$T" | rev\n        env:\n          T: \${{ secrets.DEPLOY_TOKEN }}\n`));
    const r = runWorkflow(text, mainPush, w);
    const logs = r.jobs[0].steps.map((s) => s.log.join("\n"));
    const tok = "tok_live_9f8e7d6c5b4a";
    eq("exact secret is masked (inline and env)", [logs[0].includes(tok), logs[1].includes(tok), logs[1].includes("***")], [false, false, true]);
    eq("base64 of a secret is NOT masked", logs[2].includes(btoa(tok)), true);
    eq("reversed secret is NOT masked", logs[3].includes([...tok].reverse().join("")), true);
    // deploy token
    const dep = (steps: string) => runWorkflow(wf(job("d", steps), "push"), mainPush, newWorld({ secrets: { DEPLOY_TOKEN: "tok" + "_abc123" } }));
    eq("deploy with the right token", dep("      - run: ./deploy.sh\n        env:\n          DEPLOY_TOKEN: ${{ secrets.DEPLOY_TOKEN }}\n").status, "success");
    eq("deploy without token", dep("      - run: ./deploy.sh\n").status, "failure");
}
{
    // docker: login, permissions, tags
    const push = (extra: string, perms = "permissions:\n  packages: write\n") =>
        `name: i\non: push\n${perms}jobs:\n  i:\n    runs-on: ubuntu-latest\n    steps:\n${CO}${extra}      - uses: docker/build-push-action@v6\n        with:\n          push: true\n          tags: ghcr.io/\${{ github.repository }}:\${{ github.sha }}\n`;
    const login = "      - uses: docker/login-action@v3\n        with:\n          registry: ghcr.io\n          username: dev\n          password: ${{ secrets.GITHUB_TOKEN }}\n";
    const w = newWorld();
    const noLogin = runWorkflow(push(""), mainPush, w);
    eq("push without login is denied", [noLogin.status, w.registry], ["failure", []]);
    has("push without login: message", noLogin.jobs[0].steps.at(-1)!.log.join(" "), "denied: requested access to the resource is denied");
    const noPerm = runWorkflow(push(login, ""), mainPush, w);
    has("GITHUB_TOKEN without packages: write", noPerm.jobs[0].steps.at(-1)!.log.join(" "), "permission_denied: write_package");
    const good = runWorkflow(push(login), mainPush, w);
    eq("login + permission: image is in the registry", [good.status, w.registry], ["success", ["ghcr.io/acme/shop:c0ffee1"]]);
    eq("build 45 + push 10", good.jobs[0].steps.at(-1)!.dur, 55);
    const w2 = newWorld({ tokenCanWritePackages: true });
    eq("a repository whose token can write packages needs no permissions block", runWorkflow(push(login, ""), mainPush, w2).status, "success");
}
{
    // artifacts and the deploy/rollback world
    const withArt = (up: string, down: string) => wf(job("build", `${CO}      - run: npm ci\n      - run: npm run build\n${up}`) + job("deploy", `${down}      - run: ./deploy.sh\n`, "    needs: build\n"), "push");
    const UP = "      - uses: actions/upload-artifact@v4\n        with:\n          name: dist\n          path: dist\n";
    const DOWN = "      - uses: actions/download-artifact@v4\n        with:\n          name: dist\n";
    const w = () => newWorld({ deployNeedsDist: true });
    eq("artifact travels to the next job", runWorkflow(withArt(UP, DOWN), mainPush, w()).status, "success");
    eq("no artifact: dist/ not found", runWorkflow(withArt("", ""), mainPush, w()).status, "failure");
    eq("download of a missing artifact fails", runWorkflow(withArt("", DOWN), mainPush, w()).jobs[1].steps[0].log.join(" ").includes("Artifact not found for name: dist"), true);
    eq("upload of a missing folder warns and uploads nothing", runWorkflow(withArt(UP.replace("path: dist", "path: build"), DOWN), mainPush, w()).artifacts, []);
    // rollback
    const rb = (extra: string) => wf(job("d", `      - run: ./deploy.sh\n${extra}`), "push");
    const world = () => newWorld({ deployed: { production: { version: "v1" } }, versionHealth: { v1: true } });
    const guard = "      - run: ./smoke-test.sh\n      - name: back\n        if: failure()\n        run: ./deploy.sh --rollback\n";
    let w3 = world();
    let rr = runWorkflow(rb(guard), { ...mainPush, sha: "bad1", repo: { healthy: false } }, w3);
    eq("bad deploy: smoke test fails, rollback runs, run is red, production is v1", [rr.status, rr.jobs[0].steps.map((s) => s.status), w3.deployed.production.version], ["failure", ["success", "failure", "success"], "v1"]);
    w3 = world();
    rr = runWorkflow(rb(guard), { ...mainPush, sha: "good2" }, w3);
    eq("good deploy: rollback step is skipped", [rr.status, rr.jobs[0].steps.map((s) => s.status), w3.deployed.production.version], ["success", ["success", "success", "skipped"], "good2"]);
    w3 = world();
    runWorkflow(rb(""), { ...mainPush, sha: "bad1", repo: { healthy: false } }, w3);
    eq("without a smoke test the bad version stays", w3.deployed.production.version, "bad1");
}

// ---------- the missions ----------
eq("mission ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
eq("nine worlds", WORLDS.length, 9);
for (let w = 0; w < WORLDS.length; w++) eq(`world ${w + 1} has at least 3 missions`, missions.filter((m) => m.world === w).length >= 3, true);
eq("missions are in world order", missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world), true);
eq("worldStart finds the first mission of each world", WORLDS.map((_, w) => missions[worldStart(w)].world), WORLDS.map((_, w) => w));
eq("rank at the end", rankFor(missions.length, missions.length).title, "Ship-It Hero");
eq("rank at the start", rankFor(0, missions.length).title, "Newbie");
const answers = new Set<number>();
let wrongTried = 0;
let scenarios = 0;
for (const [i, m] of missions.entries()) {
    const label = `mission ${i + 1} ${m.id}`;
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3) fail(`${label}: the quiz needs 3 different options`);
    if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(`${label}: bad quiz answer`);
    answers.add(m.quiz.answer);
    if (!m.story || !m.goal || !m.hint || !m.learned || !m.title) fail(`${label}: missing text`);
    if (m.files.length === 0 || m.files.some((f) => m.start[f.name] === undefined)) fail(`${label}: a file tab has no starting content`);
    if (m.files.filter((f) => !f.locked).length === 0) fail(`${label}: nothing to edit`);
    for (const k of Object.keys(m.solution)) if (!m.files.some((f) => f.name === k && !f.locked)) fail(`${label}: the solution changes "${k}", which the player cannot edit`);
    if (m.wrong.length < 1) fail(`${label}: no wrong answers listed`);
    const solved = checkMission(m, applyPatch(m.start, m.solution));
    if (!solved.passed) fail(`${label}: the model answer fails: ${solved.items.filter((x) => !x.ok).map((x) => `${x.title} -> ${x.message}`).join(" | ")}`);
    const startReport = checkMission(m, m.start);
    if (startReport.passed) fail(`${label}: it is already solved at the start`);
    if (startReport.items.every((x) => x.ok)) fail(`${label}: no scenario fails at the start`);
    scenarios += m.scenarios.length;
    for (const w of m.wrong) {
        wrongTried++;
        const rep = checkMission(m, applyPatch(m.start, w.patch));
        if (rep.passed) fail(`${label}: the wrong fix "${w.why}" was accepted`);
    }
    eq(`${label}: scenario titles are distinct`, new Set(m.scenarios.map((s) => s.title)).size, m.scenarios.length);
    if (m.part === "ci") {
        if (m.files.length !== 1 || m.files[0].name !== WORKFLOW_FILE) fail(`${label}: a CI mission edits the workflow file`);
        if (m.play.length < 1) fail(`${label}: no play buttons`);
    }
}
eq("answers are spread over the three positions", answers.size, 3);
const compose = missions.filter((m) => m.part === "compose").length;
const ci = missions.filter((m) => m.part === "ci").length;

// ---------- no ban-list words or absolute paths in the course text ----------
{
    const text = JSON.stringify(missions.map((m) => [m.title, m.story, m.goal, m.hint, m.learned, m.quiz, m.start, m.solution]));
    eq("no absolute home paths in the course", /\/(home|mnt|Users)\//.test(text), false);
}

console.log(failed ? `\n${failed} failure(s) in ${checks} checks` : `all good: ${checks} checks. ${missions.length} missions (${compose} Compose + ${ci} CI/CD) in ${WORLDS.length} worlds are solvable, none is solved at the start, ${wrongTried} wrong fixes are rejected, ${scenarios} scenarios run`);
if (failed) process.exit(1);
