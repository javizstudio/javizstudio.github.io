// Compose missions (part 1). Each one starts with a stack that is broken in a realistic way.

import type { ComposeHost } from "./engine";
import type { Program } from "./programs";
import type { ComposeMission, ComposeRun, ComposeScenario } from "./types";

const DOCKERFILE = 'FROM node:22-alpine\nWORKDIR /app\nCOPY . .\nCMD ["node", "server.js"]\n';
const UP = "docker compose up -d";
const COMPOSE: { name: string } = { name: "compose.yaml" };

// ---------- programs inside the images ----------
const API_DB: Program = {
    kind: "app",
    listen: 3000,
    ready: 2,
    body: "Shop API: ok (database connected)",
    tools: ["wget", "curl"],
    connects: [{ host: "DB_HOST", port: "DB_PORT", defPort: 5432, pass: "DB_PASSWORD", passFile: "DB_PASSWORD_FILE", label: "postgres" }],
};
const API_ONLY: Program = { kind: "app", listen: 3000, ready: 2, body: "Shop API: ok", tools: ["wget", "curl"] };
const API_NOTE = "The api image runs a small Node program. It listens on port 3000, reads DB_HOST (required), DB_PORT (default 5432) and DB_PASSWORD (or DB_PASSWORD_FILE, a path to a file), and exits with an error if it cannot log in to Postgres.";
const PG_NOTE = "The postgres:16 image keeps its data in /var/lib/postgresql/data. It reads POSTGRES_PASSWORD (or POSTGRES_PASSWORD_FILE) only when that folder is empty. It accepts connections about 5 seconds after it starts.";

// ---------- helpers for the checks ----------
const state = (h: ComposeHost, svc: string, i = 1) => {
    const c = h.ctr(svc, i);
    if (!c) return `${svc} was never created`;
    const last = c.logs[c.logs.length - 1]?.text.split("\n")[0];
    const word = c.state === "running" ? `running${c.health === "unhealthy" ? " but unhealthy" : ""}` : c.state === "exited" ? `stopped (exit code ${c.exitCode})` : c.state === "restarting" ? `crash-looping (exit code ${c.exitCode}, ${c.restarts} restarts)` : "only created, never started";
    return `${svc} is ${word}${last ? `. Last log line: "${last}"` : ""}`;
};
const upFailed = (r: ComposeRun, i = 0) => (r.res[i].code === 0 ? null : `\`up\` failed: ${r.res[i].lines.filter((l) => l.kind === "err").map((l) => l.text).join(" / ") || r.res[i].text}`);
const serving = (r: ComposeRun, port: number, text: string, svc?: string, up = 0): string | null => {
    const f = upFailed(r, up);
    if (f) return f;
    const c = r.host.run(`curl localhost:${port}`);
    if (c.code === 0 && c.data?.status === 200 && c.data.body?.includes(text)) return null;
    const what = c.code === 0 ? `got "${(c.data?.body ?? "").slice(0, 60)}"` : c.text;
    return `curl localhost:${port} did not answer "${text}": ${what}.${svc ? " " + state(r.host, svc) : ""}`;
};
const stable = (r: ComposeRun, svc: string, maxRestarts = 99): string | null => {
    const c = r.host.ctr(svc);
    if (!c || c.state !== "running") return state(r.host, svc);
    if (c.restarts > maxRestarts) return `${svc} crashed ${c.restarts} time(s) before it worked. ${state(r.host, svc)}`;
    return null;
};
const first = (...xs: (string | null)[]) => xs.find((x) => x !== null) ?? null;
const sc = (title: string, cmds: string[], expect: ComposeScenario["expect"], extra: Partial<ComposeScenario> = {}): ComposeScenario => ({ title, cmds, expect, ...extra });
const sql = (q: string) => `docker compose exec db psql -U postgres -c "${q}"`;

// ---------- the missions ----------
const m = (x: ComposeMission) => x;

export const composeMissions: ComposeMission[] = [
    // ===== World 0: first stack =====
    m({
        part: "compose",
        id: "first-ports",
        world: 0,
        icon: "🌐",
        title: "Open the door",
        story: "Your web server runs, but nobody can reach it. A container has its own little network. You must publish a port to your laptop. The file also starts with `version:`, an old habit.",
        goal: "Make http://localhost:8080 show the nginx page, and remove the obsolete `version:` line.",
        hint: "Under web, add `ports:` with a list item \"8080:80\". The format is HOST:CONTAINER. Delete the first line, `version: ...`.",
        learned: "ports: [\"8080:80\"] means laptop port 8080 goes to container port 80. The top-level `version:` is obsolete in the Compose Specification: Compose ignores it and warns.",
        quiz: { question: "In \"8080:80\", which number is the port on YOUR laptop?", options: ["The first one, 8080", "The second one, 80", "Both are the same port"], answer: 0 },
        files: [COMPOSE],
        start: { "compose.yaml": 'version: "3.8"\nservices:\n  web:\n    image: nginx:alpine\n' },
        solution: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n' },
        wrong: [
            { why: "ports the wrong way round", patch: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "80:8080"\n' } },
            { why: "container port is not 80", patch: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:8080"\n' } },
            { why: "published but version line kept", patch: { "compose.yaml": 'version: "3.8"\nservices:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n' } },
        ],
        quick: [UP, "docker compose ps", "curl localhost:8080", "docker compose down"],
        scenarios: [sc("The page opens on http://localhost:8080", [UP], (r) => serving(r, 8080, "Welcome to nginx!")), sc("No warning about `version:`", ["docker compose config -q"], (r) => (/obsolete/.test(r.res[0].text) ? "Compose still warns: the attribute `version` is obsolete." : null))],
    }),
    m({
        part: "compose",
        id: "yaml-indent",
        world: 0,
        icon: "📐",
        title: "Spaces matter",
        story: "A teammate pasted a change and now nothing starts. Compose files are YAML. Indentation shows which key belongs to which service.",
        goal: "Fix the file so `docker compose up -d` works and http://localhost:8080 answers.",
        hint: "`ports:` must line up with `image:`, 4 spaces from the left. Use spaces, never tabs. The error message names the line.",
        learned: "YAML uses indentation (spaces, never tabs) for structure. A key that is one space off belongs to the wrong parent, and Compose reports the line.",
        quiz: { question: "Which characters may you use to indent YAML?", options: ["Tabs only", "Spaces only", "Either, they are the same"], answer: 1 },
        files: [COMPOSE],
        start: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n   ports:\n      - "8080:80"\n' },
        solution: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n' },
        wrong: [
            { why: "a tab instead of spaces", patch: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n\tports:\n      - "8080:80"\n' } },
            { why: "still one space off", patch: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n   ports:\n   - "8080:80"\n' } },
        ],
        quick: [UP, "docker compose config", "curl localhost:8080"],
        scenarios: [sc("The file is valid and the page opens", [UP], (r) => serving(r, 8080, "Welcome to nginx!"))],
    }),
    m({
        part: "compose",
        id: "build-vs-image",
        world: 0,
        icon: "🛠",
        title: "Image or build?",
        story: "The api is your own code, in the ./api folder next to a Dockerfile. The file asks Docker to download an image that nobody ever published.",
        goal: "Make `up` work: build the api from ./api and reach it at http://localhost:3000.",
        hint: "Replace `image: acme/shop-api:1.0` with `build: ./api`. Use `image:` for ready-made images and `build:` for your own code.",
        learned: "`image:` pulls a ready-made image from a registry. `build:` builds one from a Dockerfile in a folder. Use build for your own code.",
        quiz: { question: "Your code is in ./api with a Dockerfile. Which key builds it?", options: ["image: ./api", "build: ./api", "volumes: ./api"], answer: 1 },
        apps: { "build:api": API_ONLY },
        files: [COMPOSE, { name: "api/Dockerfile", locked: true }],
        start: { "compose.yaml": 'services:\n  api:\n    image: acme/shop-api:1.0\n    ports:\n      - "3000:3000"\n', "api/Dockerfile": DOCKERFILE },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n' },
        wrong: [
            { why: "a different image name that does not exist either", patch: { "compose.yaml": 'services:\n  api:\n    image: shop-api\n    ports:\n      - "3000:3000"\n' } },
            { why: "build folder that does not exist", patch: { "compose.yaml": 'services:\n  api:\n    build: ./app\n    ports:\n      - "3000:3000"\n' } },
        ],
        quick: [UP, "docker compose ps", "curl localhost:3000"],
        scenarios: [sc("The api builds, starts and answers on port 3000", [UP], (r) => serving(r, 3000, "Shop API: ok", "api"))],
    }),
    m({
        part: "compose",
        id: "port-clash",
        world: 0,
        icon: "💥",
        title: "Two doors, one number",
        story: "You added an Adminer page for the team. Now `up` fails with \"port is already allocated\". Your laptop has only one port 8080, and two services asked for it.",
        goal: "Start both: the shop on http://localhost:8080 and Adminer on another published port.",
        hint: "Change the first number of one mapping, for example \"8081:8080\" for adminer. The container side stays the same.",
        learned: "Each published host port can belong to only one container. Change the HOST side of the mapping. The container side is fixed by the program inside.",
        quiz: { question: "Two services both publish \"8080:...\". What fails?", options: ["Compose renames one port", "The second container cannot start: port already allocated", "Both start and share the port"], answer: 1 },
        apps: { "build:api": API_ONLY },
        files: [COMPOSE],
        start: { "compose.yaml": 'services:\n  shop:\n    build: ./api\n    ports:\n      - "8080:3000"\n  adminer:\n    image: adminer\n    ports:\n      - "8080:8080"\n', "api/Dockerfile": DOCKERFILE },
        solution: { "compose.yaml": 'services:\n  shop:\n    build: ./api\n    ports:\n      - "8080:3000"\n  adminer:\n    image: adminer\n    ports:\n      - "8081:8080"\n' },
        wrong: [
            { why: "removing adminer", patch: { "compose.yaml": 'services:\n  shop:\n    build: ./api\n    ports:\n      - "8080:3000"\n' } },
            { why: "adminer without a published port", patch: { "compose.yaml": 'services:\n  shop:\n    build: ./api\n    ports:\n      - "8080:3000"\n  adminer:\n    image: adminer\n' } },
            { why: "changing the container side only", patch: { "compose.yaml": 'services:\n  shop:\n    build: ./api\n    ports:\n      - "8080:3000"\n  adminer:\n    image: adminer\n    ports:\n      - "8080:9090"\n' } },
        ],
        quick: [UP, "docker compose ps -a", "curl localhost:8080"],
        scenarios: [
            sc("Both services run", [UP], (r) => first(upFailed(r), r.host.ctr("shop")?.state === "running" ? null : state(r.host, "shop"), r.host.ctr("adminer")?.state === "running" ? null : state(r.host, "adminer"))),
            sc("The shop answers on 8080 and Adminer answers on its own port", [UP], (r) => {
                const f = serving(r, 8080, "Shop API: ok", "shop");
                if (f) return f;
                const port = r.host.ctr("adminer")?.ports[0]?.host;
                return port && port !== 8080 ? serving(r, port, "Adminer") : "adminer has no published port, so you cannot open it";
            }),
        ],
    }),
    m({
        part: "compose",
        id: "container-port",
        world: 0,
        icon: "🚪",
        title: "Right door, wrong room",
        story: "The port is published, but the browser gets an empty reply. The api listens on port 3000 inside its container. The file sends traffic to 8080 inside.",
        goal: "Make http://localhost:8080 answer with the api.",
        hint: "The second number must be the port the program listens on: \"8080:3000\".",
        learned: "The container side of a port mapping must match the port the program really listens on. Publishing a port nobody listens on gives an empty reply or a reset.",
        quiz: { question: "The app listens on 3000 inside. You want it on your laptop's 8080. Which mapping?", options: ["\"3000:8080\"", "\"8080:3000\"", "\"8080:8080\""], answer: 1 },
        apps: { "build:api": API_ONLY },
        files: [COMPOSE],
        start: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "8080:8080"\n', "api/Dockerfile": DOCKERFILE },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "8080:3000"\n' },
        wrong: [
            { why: "numbers swapped", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:8080"\n' } },
            { why: "publishing 3000 only", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n' } },
        ],
        quick: [UP, "curl localhost:8080", "docker compose ps"],
        scenarios: [sc("localhost:8080 answers", [UP], (r) => serving(r, 8080, "Shop API: ok", "api"))],
    }),

    // ===== World 1: networks =====
    m({
        part: "compose",
        id: "localhost-db",
        world: 1,
        icon: "🪞",
        title: "localhost is me",
        story: "The api cannot reach its database. The log says connection refused to 127.0.0.1. `restart: unless-stopped` hides the problem: the api keeps crashing and coming back.",
        goal: "Make the api connect to the database and answer on http://localhost:3000.",
        hint: "Inside a container, `localhost` is the container itself. Other services are reached by their service name. Set DB_HOST to `db`.",
        learned: "Inside a container, localhost means that same container. Compose gives every service a DNS name equal to its service name, so the api reaches the database at `db`.",
        quiz: { question: "Inside the api container, what does \"localhost\" mean?", options: ["The database container", "Your laptop", "The api container itself"], answer: 2 },
        apps: { "build:api": API_DB },
        appNote: `${API_NOTE} ${PG_NOTE}`,
        files: [COMPOSE],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: localhost\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n',
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' },
        wrong: [
            { why: "127.0.0.1 is the same as localhost", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: 127.0.0.1\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' } },
            { why: "a name that is not a service", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: postgres\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' } },
        ],
        quick: [UP, "docker compose ps", "docker compose logs api", "curl localhost:3000"],
        scenarios: [sc("The api connects to the database", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api", 4)))],
    }),
    m({
        part: "compose",
        id: "two-networks",
        world: 1,
        icon: "🧱",
        title: "Different networks, no DNS",
        story: "Someone split the stack into a front and a back network. Now the api says it cannot find the host `db`. Names only work between containers that share a network.",
        goal: "Let the api reach the database by name.",
        hint: "Put the api on both networks: `networks: [front, back]`. The database stays on `back`.",
        learned: "Service-name DNS only works between containers on a common network. A container on two networks can talk to both sides.",
        quiz: { question: "api is on `front` only. db is on `back` only. Can api resolve `db`?", options: ["Yes, always", "No, they share no network", "Yes, but only with depends_on"], answer: 1 },
        apps: { "build:api": API_DB },
        appNote: API_NOTE,
        files: [COMPOSE],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    networks: [front]\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    networks: [back]\nnetworks:\n  front:\n  back:\n',
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    networks: [front, back]\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    networks: [back]\nnetworks:\n  front:\n  back:\n' },
        wrong: [
            { why: "using the container IP instead of a name", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: 172.18.0.3\n      DB_PASSWORD: secret\n    networks: [front]\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    networks: [back]\nnetworks:\n  front:\n  back:\n' } },
            { why: "publishing the database port does not join networks", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    networks: [front]\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    networks: [back]\n    ports:\n      - "5432:5432"\nnetworks:\n  front:\n  back:\n' } },
        ],
        quick: [UP, "docker compose logs api", "docker compose exec api nslookup db", "curl localhost:3000"],
        scenarios: [sc("The api reaches db and answers", [UP], (r) => first(serving(r, 3000, "database connected", "api"), r.host.canReach("api", "db") ? null : "api and db do not share a network"))],
    }),
    m({
        part: "compose",
        id: "private-db",
        world: 1,
        icon: "🔒",
        title: "Keep the database private",
        story: "Everything shares one default network, and Postgres is published to the whole laptop network on 5432. The edge proxy has no reason to talk to the database. A leak in the proxy would reach it.",
        goal: "The edge can reach the api, the api can reach the db, the edge CANNOT reach the db, and the db has no published port. http://localhost:8080 still works.",
        hint: "Make two networks. `front` for edge and api. `back` for api and db. Remove `ports:` from db.",
        learned: "Separate networks are a cheap firewall. Put only the services that must talk on a shared network, and never publish a database port you do not need.",
        quiz: { question: "Which setup keeps the database away from the edge proxy?", options: ["edge on front, api on front and back, db on back", "All services on the default network", "Publish the db port only"], answer: 0 },
        apps: {
            "build:api": API_DB,
            "build:edge": { kind: "app", listen: 8080, ready: 1, body: "Edge: ok (api reachable)", tools: ["wget"], connects: [{ host: "UPSTREAM_HOST", defPort: 3000, label: "api" }] },
        },
        appNote: `${API_NOTE} The edge image is a proxy: it needs UPSTREAM_HOST (the api) and listens on 8080.`,
        files: [COMPOSE],
        start: {
            "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    restart: unless-stopped\n  api:\n    build: ./api\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "5432:5432"\n',
            "api/Dockerfile": DOCKERFILE,
            "edge/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    networks: [front]\n    restart: unless-stopped\n  api:\n    build: ./api\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    networks: [front, back]\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    networks: [back]\nnetworks:\n  front:\n  back:\n' },
        wrong: [
            { why: "only the port was removed, edge still shares a network with db", patch: { "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    restart: unless-stopped\n  api:\n    build: ./api\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' } },
            { why: "edge alone on its network, cannot reach the api", patch: { "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    networks: [front]\n    restart: unless-stopped\n  api:\n    build: ./api\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    networks: [back]\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    networks: [back]\nnetworks:\n  front:\n  back:\n' } },
            { why: "db port still published", patch: { "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    networks: [front]\n    restart: unless-stopped\n  api:\n    build: ./api\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    networks: [front, back]\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    networks: [back]\n    ports:\n      - "5432:5432"\nnetworks:\n  front:\n  back:\n' } },
        ],
        quick: [UP, "docker compose ps", "docker compose exec edge nc -z db 5432", "docker compose exec api nc -z db 5432", "curl localhost:8080"],
        scenarios: [
            sc("The edge answers on http://localhost:8080", [UP], (r) => serving(r, 8080, "Edge: ok", "edge")),
            sc("api reaches db, edge reaches api, edge cannot reach db", [UP], (r) =>
                first(
                    r.host.canReach("api", "db") ? null : "api cannot reach db",
                    r.host.canReach("edge", "api") ? null : "edge cannot reach api",
                    r.host.canReach("edge", "db") ? "edge can still reach db. Put them on different networks." : null,
                ),
            ),
            sc("The database publishes no port", [UP], (r) => (r.host.ctr("db")?.ports.length ? "db still publishes a port to your laptop" : null)),
        ],
    }),
    m({
        part: "compose",
        id: "host-vs-container-port",
        world: 1,
        icon: "🔢",
        title: "Which port number?",
        story: "The database is published as 5433:5432 because your laptop already has a Postgres on 5432. The api was told to use 5433, and it cannot connect.",
        goal: "Make the api connect to the database.",
        hint: "Inside the network, containers use the CONTAINER port. 5433 exists only on your laptop. Set DB_PORT to 5432, or remove the line.",
        learned: "Published ports are for the outside. Containers on the same network talk to each other on the container port, whatever you publish.",
        quiz: { question: "db is published as \"5433:5432\". Which port does the api use to reach it?", options: ["5433", "5432", "Either one"], answer: 1 },
        apps: { "build:api": API_DB },
        appNote: API_NOTE,
        files: [COMPOSE],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PORT: "5433"\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "127.0.0.1:5433:5432"\n',
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PORT: "5432"\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "127.0.0.1:5433:5432"\n' },
        wrong: [
            { why: "swapping the numbers of the published port", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PORT: "5433"\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "127.0.0.1:5432:5433"\n' } },
            { why: "pointing the api at localhost", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: localhost\n      DB_PORT: "5433"\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "127.0.0.1:5433:5432"\n' } },
        ],
        quick: [UP, "docker compose logs api", "curl localhost:3000"],
        scenarios: [sc("The api connects and answers", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api", 4)))],
    }),

    // ===== World 2: configuration =====
    m({
        part: "compose",
        id: "env-name",
        world: 2,
        icon: "🏷",
        title: "The wrong variable name",
        story: "The api wants its database address in an environment variable called DATABASE_URL. The compose file sets DB_URL. The api exits at once with a clear message.",
        goal: "Make the api start and answer on http://localhost:3000.",
        hint: "Read the log: `docker compose logs api`. Rename the key under environment to DATABASE_URL.",
        learned: "A program only sees the variable names you give it. A typo or a different name means the variable is simply missing. `docker compose exec api env` shows what the container really has.",
        quiz: { question: "How can you see the environment variables inside the api container?", options: ["docker compose exec api env", "docker compose config -q", "docker compose ps"], answer: 0 },
        apps: { "build:api": { kind: "app", listen: 3000, ready: 2, body: "Shop API: ok (database connected)", tools: ["wget", "curl"], requireEnv: ["DATABASE_URL"], connects: [{ host: "DATABASE_URL", url: "DATABASE_URL", defPort: 5432, label: "postgres" }] } },
        appNote: "This api reads ONE variable, DATABASE_URL, in the form postgres://user:password@host:port/name. It exits if the variable is missing. The database user is postgres.",
        files: [COMPOSE],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_URL: postgres://postgres:secret@db:5432/shop\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n',
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DATABASE_URL: postgres://postgres:secret@db:5432/shop\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' },
        wrong: [
            { why: "right name, but the host is localhost", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DATABASE_URL: postgres://postgres:secret@localhost:5432/shop\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' } },
            { why: "right name, wrong password", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DATABASE_URL: postgres://postgres:guess@db:5432/shop\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' } },
        ],
        quick: [UP, "docker compose logs api", "docker compose exec api env"],
        scenarios: [sc("The api reads DATABASE_URL and connects", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api", 4)))],
    }),
    m({
        part: "compose",
        id: "dotenv",
        world: 2,
        icon: "📄",
        title: "The .env file",
        story: "The compose file uses ${DB_PASSWORD}. Compose fills it from the .env file next to compose.yaml. The database now refuses to start with an empty password.",
        goal: "Fix the .env file so the stack starts. Keep ${DB_PASSWORD} in compose.yaml.",
        hint: "`docker compose config` shows a warning that DB_PASSWORD is not set. Look at the key name in .env. It has a typo.",
        learned: "Compose reads .env to fill ${VARIABLES} inside compose.yaml. It does NOT pass .env to the containers by itself. A missing variable becomes an empty string, with a warning.",
        quiz: { question: "Does Compose pass every line of .env into your containers?", options: ["Yes, always", "No, only as ${VARS} you use in compose.yaml", "Only for the database"], answer: 1 },
        apps: { "build:api": API_DB },
        appNote: API_NOTE,
        files: [COMPOSE, { name: ".env", note: "Compose reads this file automatically." }],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: ${DB_PASSWORD}\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: ${DB_PASSWORD}\n',
            ".env": "DB_PASWORD=s3cret-pass\n",
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { ".env": "DB_PASSWORD=s3cret-pass\n" },
        wrong: [
            { why: "an empty password", patch: { ".env": "DB_PASSWORD=\n" } },
            { why: "a colon instead of an equals sign", patch: { ".env": "DB_PASSWORD: s3cret\n" } },
            { why: "hard-coding the password in compose.yaml", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: s3cret-pass\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: s3cret-pass\n' } },
        ],
        quick: ["docker compose config", UP, "docker compose logs db"],
        scenarios: [
            sc("The stack starts and the api connects", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api", 4))),
            sc("No warning about a missing variable", ["docker compose config -q"], (r) => (/not set/.test(r.res[0].text) ? r.res[0].text : null)),
            sc("The password really comes from .env (try another value)", [UP, "docker compose exec db printenv POSTGRES_PASSWORD"], (r) => (r.res[1].text.trim() === "other-pass" ? null : `db got "${r.res[1].text.trim()}" instead of the value in .env`), { patch: { ".env": "DB_PASSWORD=other-pass\n" } }),
        ],
    }),
    m({
        part: "compose",
        id: "env-file",
        world: 2,
        icon: "🗂",
        title: "env_file",
        story: "The api settings live in api.env. Nobody told compose.yaml about that file, so the api sees none of them (DB_HOST and LOG_LEVEL are missing).",
        goal: "Load api.env into the api container. The password in `environment:` must still win over the one in the file.",
        hint: "Under api, add `env_file:` with `- api.env`. Values in `environment:` override values from env_file.",
        learned: "`env_file:` loads many variables from a file. When the same name is in both, `environment:` wins over `env_file:`.",
        quiz: { question: "A variable is in api.env AND under environment: with different values. Which one does the container get?", options: ["The one from api.env", "The one under environment:", "Compose stops with an error"], answer: 1 },
        apps: { "build:api": API_DB },
        appNote: API_NOTE,
        files: [COMPOSE, { name: "api.env" }],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n',
            "api.env": "DB_HOST=db\nDB_PASSWORD=old-password\nLOG_LEVEL=debug\n",
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    env_file:\n      - api.env\n    environment:\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' },
        wrong: [
            { why: "copying only DB_HOST by hand, not loading the file", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' } },
            { why: "wrong file name", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    env_file:\n      - .env\n    environment:\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n' } },
        ],
        quick: [UP, "docker compose exec api env", "docker compose logs api"],
        scenarios: [
            sc("The api connects", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api", 4))),
            sc("LOG_LEVEL from api.env is inside the container", [UP, "docker compose exec api printenv LOG_LEVEL"], (r) => (r.res[1].text.trim() === "debug" ? null : "LOG_LEVEL is missing in the api container. Is api.env loaded?")),
        ],
    }),
    m({
        part: "compose",
        id: "secrets",
        world: 2,
        icon: "🤫",
        title: "Passwords as files",
        story: "The database password sits in plain text under environment:. It shows up in `docker compose config` and in `docker inspect`. Compose secrets mount a file under /run/secrets instead. A file is not printed by those commands.",
        goal: "Use the secret db_password (file ./secrets/db_password.txt) for both services. No service may keep the password in environment:.",
        hint: "Add a top-level `secrets:` with `db_password: { file: ./secrets/db_password.txt }`. In each service add `secrets: [db_password]`. Use POSTGRES_PASSWORD_FILE and DB_PASSWORD_FILE set to /run/secrets/db_password.",
        learned: "Secrets mount a file at /run/secrets/NAME. Many images accept the _FILE form of a variable (POSTGRES_PASSWORD_FILE). The value stays out of `config`, `env` and the compose file. Never commit the secret file.",
        quiz: { question: "Where does Compose mount a secret inside the container?", options: ["/run/secrets/<name>", "As an environment variable", "In the image layers"], answer: 0 },
        apps: { "build:api": API_DB },
        appNote: API_NOTE,
        files: [COMPOSE, { name: "secrets/db_password.txt", note: "Add this file to .gitignore in a real project." }],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: pg-s3cret-42\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: pg-s3cret-42\n',
            "secrets/db_password.txt": "pg-s3cret-42\n",
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD_FILE: /run/secrets/db_password\n    secrets:\n      - db_password\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD_FILE: /run/secrets/db_password\n    secrets:\n      - db_password\nsecrets:\n  db_password:\n    file: ./secrets/db_password.txt\n' },
        wrong: [
            { why: "only the database uses the secret", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: pg-s3cret-42\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD_FILE: /run/secrets/db_password\n    secrets:\n      - db_password\nsecrets:\n  db_password:\n    file: ./secrets/db_password.txt\n' } },
            { why: "the secret is declared but never given to the services", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD_FILE: /run/secrets/db_password\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD_FILE: /run/secrets/db_password\nsecrets:\n  db_password:\n    file: ./secrets/db_password.txt\n' } },
        ],
        quick: ["docker compose config", UP, "docker compose exec db ls /run/secrets", "docker compose exec api env"],
        scenarios: [
            sc("The api connects with the password from the file", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api", 4))),
            sc("The password is not printed by `docker compose config`", ["docker compose config"], (r) => (r.res[0].text.includes("pg-s3cret-42") ? "`docker compose config` still prints the password. Remove it from environment:." : null)),
            sc("The secret file is mounted in the database", [UP, "docker compose exec db cat /run/secrets/db_password"], (r) => (r.res[1].text.trim() === "pg-s3cret-42" ? null : "db has no /run/secrets/db_password")),
        ],
    }),
    m({
        part: "compose",
        id: "old-password",
        world: 2,
        icon: "🧠",
        title: "The volume remembers",
        story: "Last year the database was created with the password `shop-2023` and a volume. Today someone changed POSTGRES_PASSWORD to `shop-2025` in compose.yaml. The api now fails to log in. Postgres only reads that variable when its data folder is EMPTY.",
        goal: "Make the api connect, without losing the data in the volume.",
        hint: "The volume still holds `shop-2023`. Give the api that password (DB_PASSWORD). `docker compose down -v` would also work, but it deletes the data.",
        learned: "POSTGRES_PASSWORD is used once, when the data folder is empty. After that the volume decides. To change a password later, change it inside Postgres (ALTER USER), or delete the volume and lose the data.",
        quiz: { question: "You change POSTGRES_PASSWORD in compose.yaml after the volume exists. What happens?", options: ["Postgres changes its password on next start", "Nothing: the volume keeps the old password", "Compose rebuilds the volume"], answer: 1 },
        apps: { "build:api": API_DB },
        appNote: `${API_NOTE} ${PG_NOTE}`,
        files: [COMPOSE],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: shop-2025\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: shop-2025\n    volumes:\n      - pgdata:/var/lib/postgresql/data\nvolumes:\n  pgdata:\n',
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: shop-2023\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: shop-2025\n    volumes:\n      - pgdata:/var/lib/postgresql/data\nvolumes:\n  pgdata:\n' },
        wrong: [
            { why: "a new guess", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: shop-2024\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: shop-2025\n    volumes:\n      - pgdata:/var/lib/postgresql/data\nvolumes:\n  pgdata:\n' } },
            { why: "dropping the volume throws the data away", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: shop-2025\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: shop-2025\n' } },
        ],
        quick: [UP, "docker compose logs api", "docker volume ls", "docker compose exec db psql -U postgres -c \"SELECT * FROM orders\""],
        scenarios: [
            sc(
                "The api connects and the old data (2 orders) is still there",
                [UP, sql("SELECT count(*) FROM orders")],
                (r) => first(serving(r, 3000, "database connected", "api"), / 2\b/.test(r.res[1].text) ? null : "The orders table lost its rows. The volume must stay."),
                {
                    before: {
                        files: { "compose.yaml": 'services:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: shop-2023\n    volumes:\n      - pgdata:/var/lib/postgresql/data\nvolumes:\n  pgdata:\n' },
                        cmds: [UP, sql("CREATE TABLE orders (item text)"), sql("INSERT INTO orders VALUES ('book'), ('pen')"), "docker compose down"],
                    },
                },
            ),
        ],
    }),

    // ===== World 3: data =====
    ...(() => {
        const pg = (vol: string) => `services:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n${vol}`;
        const persistScenario = sc("Notes written before `down` are still there after `up`", [UP, sql("CREATE TABLE notes (text text); INSERT INTO notes VALUES ('buy milk')"), "docker compose down", UP, sql("SELECT * FROM notes")], (r) => first(upFailed(r, 0), upFailed(r, 3), r.res[4].text.includes("buy milk") ? null : `After down and up the notes are gone. ${r.res[4].text.split("\n")[0]}`));
        const VOL = "    volumes:\n      - pgdata:/var/lib/postgresql/data\nvolumes:\n  pgdata:\n";
        return [
            m({
                part: "compose",
                id: "no-volume",
                world: 3,
                icon: "🫥",
                title: "Where did my data go?",
                story: "You saved a note in the database, ran `docker compose down` and `up` again. The note is gone. Data inside a container lives in its writable layer. `down` removes the container, and that layer goes with it.",
                goal: "Keep the database files in a named volume so the notes survive `down` and `up`.",
                hint: "Under db add `volumes:` with `- pgdata:/var/lib/postgresql/data`. At the very bottom of the file declare `volumes:` and `pgdata:`.",
                learned: "A container's own files die with the container. A named volume lives outside it: it survives `down`, and is deleted only by `down -v` or `docker volume rm`.",
                quiz: { question: "What does `docker compose down` remove by default?", options: ["Containers and networks, not named volumes", "Containers, networks and named volumes", "Only the images"], answer: 0 },
                appNote: PG_NOTE,
                files: [COMPOSE],
                start: { "compose.yaml": pg("") },
                solution: { "compose.yaml": pg(VOL) },
                wrong: [
                    { why: "a volume for the wrong folder", patch: { "compose.yaml": pg("    volumes:\n      - pgdata:/var/lib/postgresql/logs\nvolumes:\n  pgdata:\n") } },
                    { why: "mounting a read-only volume", patch: { "compose.yaml": pg("    volumes:\n      - pgdata:/var/lib/postgresql/data:ro\nvolumes:\n  pgdata:\n") } },
                ],
                quick: [UP, sql("CREATE TABLE notes (text text); INSERT INTO notes VALUES ('buy milk')"), "docker compose down", sql("SELECT * FROM notes"), "docker volume ls"],
                scenarios: [persistScenario],
            }),
            m({
                part: "compose",
                id: "wrong-mount-path",
                world: 3,
                icon: "🗺",
                title: "A volume in the wrong place",
                story: "There IS a volume, but the notes still vanish. Postgres writes to /var/lib/postgresql/data. The file mounts the volume at /var/lib/postgres/data, a folder Postgres never uses.",
                goal: "Fix the mount path so the notes survive `down` and `up`.",
                hint: "The path after the colon is the folder INSIDE the container. For this image it is /var/lib/postgresql/data.",
                learned: "A volume only helps if it is mounted exactly where the program writes. Check the image docs for the data folder, and test with `down` and `up`.",
                quiz: { question: "A volume is mounted at the wrong path. What happens to the data?", options: ["Compose finds the right path itself", "The data goes to the container layer and is lost on down", "The volume is filled anyway"], answer: 1 },
                appNote: PG_NOTE,
                files: [COMPOSE],
                start: { "compose.yaml": pg("    volumes:\n      - pgdata:/var/lib/postgres/data\nvolumes:\n  pgdata:\n") },
                solution: { "compose.yaml": pg(VOL) },
                wrong: [
                    { why: "another wrong folder", patch: { "compose.yaml": pg("    volumes:\n      - pgdata:/data\nvolumes:\n  pgdata:\n") } },
                    { why: "the mount is on the host folder name instead", patch: { "compose.yaml": pg("    volumes:\n      - pgdata:/var/lib/postgres/data\n      - other:/tmp\nvolumes:\n  pgdata:\n  other:\n") } },
                ],
                quick: [UP, "docker compose exec db ls /var/lib/postgresql/data", "docker compose down", "docker volume ls"],
                scenarios: [persistScenario],
            }),
            m({
                part: "compose",
                id: "undefined-volume",
                world: 3,
                icon: "❓",
                title: "Declare your volumes",
                story: "`up` stops at once with an error about an undefined volume. A named volume must be declared in the top-level `volumes:` section. Typing the name under the service is not enough.",
                goal: "Make `up` work and keep the notes after `down` and `up`.",
                hint: "At the bottom of the file add a top-level `volumes:` key with `pgdata:` below it, at the same indent as `services:`.",
                learned: "Named volumes are declared once at the top level (`volumes:`) and used by name in services. Compose reports `refers to undefined volume` when you forget.",
                quiz: { question: "Where do you declare a named volume?", options: ["Only under the service", "In the top-level volumes: section", "In .env"], answer: 1 },
                appNote: PG_NOTE,
                files: [COMPOSE],
                start: { "compose.yaml": pg("    volumes:\n      - pgdata:/var/lib/postgresql/data\n") },
                solution: { "compose.yaml": pg(VOL) },
                wrong: [
                    { why: "declaring a differently named volume", patch: { "compose.yaml": pg("    volumes:\n      - pgdata:/var/lib/postgresql/data\nvolumes:\n  data:\n") } },
                    { why: "declared under the service", patch: { "compose.yaml": pg("    volumes:\n      - pgdata:/var/lib/postgresql/data\n    pgdata:\n") } },
                ],
                quick: ["docker compose config", UP, "docker volume ls"],
                scenarios: [persistScenario],
            }),
            m({
                part: "compose",
                id: "bind-dev",
                world: 3,
                icon: "🔗",
                title: "Edit on your laptop, see it live",
                story: "You are building a static site. The web server shows the OLD page. The file mounts a named volume, which Docker filled once and then never touches. You want a bind mount: a folder from your laptop shown inside the container.",
                goal: "Make http://localhost:8080 show the page from ./site, and show edits at once without restarting.",
                hint: "Use a path that starts with ./ as the source: `./site:/usr/share/nginx/html:ro`. A name without ./ means a named volume.",
                learned: "A bind mount (`./site:/path`) shows a laptop folder inside the container, so edits appear at once. A named volume (`site:/path`) is managed by Docker. Use bind mounts for source code, named volumes for databases.",
                quiz: { question: "How does Compose tell a bind mount from a named volume?", options: ["The source starts with ./ or / for a bind mount", "A bind mount always ends with :ro", "It cannot tell"], answer: 0 },
                files: [COMPOSE, { name: "site/index.html" }],
                start: {
                    "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n    volumes:\n      - site:/usr/share/nginx/html\nvolumes:\n  site:\n',
                    "site/index.html": "<h1>Hello from my laptop, v1</h1>",
                },
                solution: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n    volumes:\n      - ./site:/usr/share/nginx/html:ro\n' },
                wrong: [
                    { why: "still a named volume", patch: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n    volumes:\n      - site:/usr/share/nginx/html\nvolumes:\n  site:\n' } },
                    { why: "bind mount in the wrong container folder", patch: { "compose.yaml": 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "8080:80"\n    volumes:\n      - ./site:/usr/share/nginx\n' } },
                ],
                quick: [UP, "curl localhost:8080", "docker compose exec web ls /usr/share/nginx/html"],
                scenarios: [
                    sc("The page from ./site is served", [UP], (r) => serving(r, 8080, "Hello from my laptop, v1")),
                    sc("A new edit shows up without restarting", [UP, "curl localhost:8080"], (r) => (r.res[1].data?.body === "<h1>Hello again, v2</h1>" ? null : "The page did not change after editing site/index.html. Is it a bind mount?"), { patch: { "site/index.html": "<h1>Hello again, v2</h1>" } }),
                ],
            }),
        ];
    })(),

    // ===== World 4: startup order =====
    ...(() => {
        const api = (extra: string, db = "") => `services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n${extra}  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n${db}`;
        const HC = (interval: string, more = "") => `    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n      interval: ${interval}\n${more}`;
        const files = { "api/Dockerfile": DOCKERFILE };
        return [
            m({
                part: "compose",
                id: "race",
                world: 4,
                icon: "🏁",
                title: "The startup race",
                story: "`depends_on: [db]` starts the database first. The api still crashes: Postgres needs about 5 seconds before it accepts connections, and the api asks after 1 second. There is no restart policy, so the api just stays dead.",
                goal: "Make the api stay up and answer on http://localhost:3000.",
                hint: "Quick fix: `restart: on-failure`. The api crashes, Compose starts it again, and the second or third try works. The clean fix comes in the next missions.",
                learned: "depends_on with the default condition (service_started) only waits for the container to START, not to be ready. A restart policy is a fast workaround: the app retries until the database is up.",
                quiz: { question: "What does a plain `depends_on: [db]` wait for?", options: ["Until db accepts connections", "Until the db container has started", "Until db is healthy"], answer: 1 },
                apps: { "build:api": API_DB },
                appNote: `${API_NOTE} ${PG_NOTE}`,
                files: [COMPOSE],
                start: { "compose.yaml": api("    depends_on:\n      - db\n"), ...files },
                solution: { "compose.yaml": api("    depends_on:\n      - db\n    restart: on-failure\n") },
                wrong: [
                    { why: "restart: no does nothing", patch: { "compose.yaml": api('    depends_on:\n      - db\n    restart: "no"\n') } },
                    { why: "only one retry is not enough", patch: { "compose.yaml": api("    depends_on:\n      - db\n    restart: on-failure:1\n") } },
                ],
                quick: [UP, "docker compose ps -a", "docker compose logs api"],
                scenarios: [sc("The api is running and answers", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api")))],
            }),
            m({
                part: "compose",
                id: "healthy-dep",
                world: 4,
                icon: "🩺",
                title: "Wait until it is healthy",
                story: "The restart policy hides the race: the api crashes twice before it works. That is noise in your logs and alerts. The clean way is a healthcheck on the database, and `condition: service_healthy` on the api.",
                goal: "The api must start only after the database is ready, so it never crashes (0 restarts).",
                hint: "Give db a `healthcheck:` with `test: [\"CMD-SHELL\", \"pg_isready -U postgres\"]` and `interval: 5s`. In api, write `depends_on:` as a map: `db:` with `condition: service_healthy`.",
                learned: "A healthcheck is a command Docker runs again and again. `depends_on: { db: { condition: service_healthy } }` makes Compose wait until it passes. pg_isready is the standard check for Postgres.",
                quiz: { question: "What must exist on db for `condition: service_healthy` to work?", options: ["A ports: entry", "A healthcheck:", "A restart: policy"], answer: 1 },
                apps: { "build:api": API_DB },
                appNote: `${API_NOTE} ${PG_NOTE}`,
                files: [COMPOSE],
                start: { "compose.yaml": api("    depends_on:\n      - db\n    restart: on-failure\n"), ...files },
                solution: { "compose.yaml": api("    depends_on:\n      db:\n        condition: service_healthy\n    restart: on-failure\n", HC("5s")) },
                wrong: [
                    { why: "a healthcheck, but the api does not wait for it", patch: { "compose.yaml": api("    depends_on:\n      - db\n    restart: on-failure\n", HC("5s")) } },
                    { why: "service_healthy with no healthcheck is an error", patch: { "compose.yaml": api("    depends_on:\n      db:\n        condition: service_healthy\n    restart: on-failure\n") } },
                ],
                quick: [UP, "docker compose ps", "docker compose logs"],
                scenarios: [sc("The api never crashes and answers", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api", 0)))],
            }),
            m({
                part: "compose",
                id: "slow-health",
                world: 4,
                icon: "⏱",
                title: "Thirty seconds is too long",
                story: "The healthcheck works, but `up` takes ages. The default interval is 30 seconds, so the first check happens after 30 seconds. The team wants the api up within 10 seconds.",
                goal: "Make the api start within 10 simulated seconds of `up`, still after the database is healthy.",
                hint: "Add `interval: 2s` to the healthcheck. Careful: a very short interval with the default retries can mark the db unhealthy while it is still starting. `start_period: 10s` gives it room.",
                learned: "interval sets how often the check runs (default 30s). start_period lets a slow starter fail checks without being marked unhealthy. Tune both so startup is quick but not flaky.",
                quiz: { question: "What is start_period for?", options: ["Delay before the container is created", "Failures during this time do not count against retries", "How long the container may run"], answer: 1 },
                apps: { "build:api": API_DB },
                appNote: `${API_NOTE} ${PG_NOTE}`,
                files: [COMPOSE],
                start: { "compose.yaml": api("    depends_on:\n      db:\n        condition: service_healthy\n", '    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n'), ...files },
                solution: { "compose.yaml": api("    depends_on:\n      db:\n        condition: service_healthy\n", HC("2s")) },
                wrong: [
                    { why: "interval 1s with the default retries marks db unhealthy before it is ready", patch: { "compose.yaml": api("    depends_on:\n      db:\n        condition: service_healthy\n", HC("1s")) } },
                    { why: "interval 20s is still too slow", patch: { "compose.yaml": api("    depends_on:\n      db:\n        condition: service_healthy\n", HC("20s")) } },
                ],
                quick: [UP, "docker compose ps", "docker compose logs"],
                scenarios: [
                    sc("The api starts within 10 seconds, after the database is up", [UP], (r) => {
                        const f = upFailed(r);
                        if (f) return f;
                        const a = r.host.ctr("api");
                        const d = r.host.ctr("db");
                        if (!a || !d) return "api or db is missing";
                        if (a.startedAt > 10) return `The api started after ${a.startedAt} seconds. It must be 10 or less.`;
                        return a.restarts === 0 ? null : `The api crashed ${a.restarts} time(s): it started before the database was ready.`;
                    }),
                ],
            }),
            m({
                part: "compose",
                id: "wrong-health-port",
                world: 4,
                icon: "🎯",
                title: "A healthcheck that checks the wrong thing",
                story: "The edge proxy waits for the api to be healthy. It never starts, and `up` says the api is unhealthy. But the api works! Its healthcheck asks port 8080, and the api listens on 3000.",
                goal: "Fix the healthcheck so the api becomes healthy and the edge starts. http://localhost:8080 must answer.",
                hint: "In the api healthcheck, the URL is `http://localhost:8080/health`. Inside the api container the app listens on 3000.",
                learned: "A healthcheck runs INSIDE the container, so it must use the container port. A wrong port makes a healthy app look broken, and everything that waits for it never starts.",
                quiz: { question: "Where does a healthcheck command run?", options: ["On your laptop", "Inside the container", "In the Docker registry"], answer: 1 },
                apps: {
                    "build:api": { kind: "app", listen: 3000, ready: 2, body: "Shop API: ok", tools: ["wget", "curl"] },
                    "build:edge": { kind: "app", listen: 8080, ready: 1, body: "Edge: ok (api reachable)", tools: ["wget"], connects: [{ host: "UPSTREAM_HOST", defPort: 3000, label: "api" }] },
                },
                appNote: "The api listens on port 3000. The edge listens on 8080 and needs UPSTREAM_HOST.",
                files: [COMPOSE],
                start: {
                    "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    depends_on:\n      api:\n        condition: service_healthy\n  api:\n    build: ./api\n    healthcheck:\n      test: ["CMD-SHELL", "wget -qO- http://localhost:8080/health"]\n      interval: 5s\n      retries: 3\n',
                    ...files,
                    "edge/Dockerfile": DOCKERFILE,
                },
                solution: { "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    depends_on:\n      api:\n        condition: service_healthy\n  api:\n    build: ./api\n    healthcheck:\n      test: ["CMD-SHELL", "wget -qO- http://localhost:3000/health"]\n      interval: 5s\n      retries: 3\n' },
                wrong: [
                    { why: "removing the healthcheck makes service_healthy invalid", patch: { "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    depends_on:\n      api:\n        condition: service_healthy\n  api:\n    build: ./api\n' } },
                    { why: "a tool that is not in the image", patch: { "compose.yaml": 'services:\n  edge:\n    build: ./edge\n    ports:\n      - "8080:8080"\n    environment:\n      UPSTREAM_HOST: api\n    depends_on:\n      api:\n        condition: service_healthy\n  api:\n    build: ./api\n    healthcheck:\n      test: ["CMD-SHELL", "nc -z localhost 3000"]\n      interval: 5s\n      retries: 3\n' } },
                ],
                quick: [UP, "docker compose ps -a", "docker compose exec api wget -qO- http://localhost:3000/health"],
                scenarios: [
                    sc("The edge starts and answers", [UP], (r) => serving(r, 8080, "Edge: ok", "edge")),
                    sc("The api is reported healthy", [UP], (r) => (r.host.ctr("api")?.health === "healthy" ? null : `api health is "${r.host.ctr("api")?.health}"`)),
                ],
            }),
            m({
                part: "compose",
                id: "migrate-job",
                world: 4,
                icon: "🧳",
                title: "Run the migration first",
                story: "The api needs a `users` table. A one-off `migrate` service creates it and then exits with code 0. The api starts too early and says the relation `users` does not exist.",
                goal: "Make the api wait until `migrate` finished successfully. The api must not crash.",
                hint: "In api, add `migrate:` under depends_on with `condition: service_completed_successfully`. Keep the db healthy condition too.",
                learned: "service_completed_successfully waits until a one-off container exits with code 0. It is the standard way to run migrations or seeding before an app.",
                quiz: { question: "Which condition waits for a job container to exit with code 0?", options: ["service_started", "service_healthy", "service_completed_successfully"], answer: 2 },
                apps: {
                    "build:api": { kind: "app", listen: 3000, ready: 2, body: "Shop API: ok (users table found)", tools: ["wget", "curl"], connects: [{ host: "DB_HOST", defPort: 5432, pass: "DB_PASSWORD", label: "postgres", table: "users" }] },
                    "build:migrate": { kind: "job", ready: 1, tools: [], job: { secs: 3, creates: "users" }, connects: [{ host: "DB_HOST", defPort: 5432, pass: "DB_PASSWORD", label: "postgres" }] },
                },
                appNote: "migrate connects to the database, creates the table `users` (it takes about 3 seconds) and exits with code 0. The api exits if `users` does not exist when it connects.",
                files: [COMPOSE],
                start: {
                    "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      db:\n        condition: service_healthy\n  migrate:\n    build: ./migrate\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      db:\n        condition: service_healthy\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n      interval: 5s\n',
                    ...files,
                    "migrate/Dockerfile": DOCKERFILE,
                },
                solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      db:\n        condition: service_healthy\n      migrate:\n        condition: service_completed_successfully\n  migrate:\n    build: ./migrate\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      db:\n        condition: service_healthy\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n      interval: 5s\n' },
                wrong: [
                    { why: "service_started does not wait for the job to finish", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      db:\n        condition: service_healthy\n      migrate:\n        condition: service_started\n  migrate:\n    build: ./migrate\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      db:\n        condition: service_healthy\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n      interval: 5s\n' } },
                    { why: "the migrate job itself starts too early", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    depends_on:\n      migrate:\n        condition: service_completed_successfully\n  migrate:\n    build: ./migrate\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n      interval: 5s\n' } },
                ],
                quick: [UP, "docker compose ps -a", "docker compose logs"],
                scenarios: [
                    sc("The migration ran and exited with 0", [UP], (r) => first(upFailed(r), r.host.ctr("migrate")?.state === "exited" && r.host.ctr("migrate")?.exitCode === 0 ? null : state(r.host, "migrate"))),
                    sc("The api starts after the migration and never crashes", [UP], (r) => first(serving(r, 3000, "users table found", "api"), stable(r, "api", 0))),
                ],
            }),
        ];
    })(),

    // ===== World 5: real projects =====
    m({
        part: "compose",
        id: "profiles",
        world: 5,
        icon: "🎚",
        title: "Optional services",
        story: "Adminer is a handy database page for developers. It starts every time, even in the shared test environment where nobody wants it. Profiles let a service start only when you ask.",
        goal: "A plain `up -d` starts api and db only. `docker compose --profile tools up -d` also starts adminer.",
        hint: "Under adminer add `profiles: [tools]`.",
        learned: "A service with `profiles:` is skipped unless you enable one of its profiles with `--profile NAME` (or COMPOSE_PROFILES). Services without profiles always start.",
        quiz: { question: "A service has `profiles: [debug]`. When does `docker compose up` start it?", options: ["Always", "Only with --profile debug", "Never"], answer: 1 },
        apps: { "build:api": API_ONLY },
        files: [COMPOSE],
        start: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n  adminer:\n    image: adminer\n    ports:\n      - "8081:8080"\n', ...{ "api/Dockerfile": DOCKERFILE } },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n  adminer:\n    image: adminer\n    ports:\n      - "8081:8080"\n    profiles: [tools]\n' },
        wrong: [
            { why: "removing adminer entirely", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n' } },
            { why: "profile put on the api", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    profiles: [tools]\n  adminer:\n    image: adminer\n    ports:\n      - "8081:8080"\n' } },
        ],
        quick: [UP, "docker compose ps", "docker compose down", "docker compose --profile tools up -d"],
        scenarios: [
            sc("Plain `up -d` starts the api but not adminer", [UP], (r) => first(upFailed(r), r.host.ctr("api")?.state === "running" ? null : state(r.host, "api"), r.host.ctr("adminer") ? "adminer started without its profile" : null)),
            sc("`--profile tools up -d` also starts adminer", ["docker compose --profile tools up -d"], (r) => first(upFailed(r), r.host.ctr("adminer")?.state === "running" ? null : "adminer did not start with --profile tools", r.host.ctr("api")?.state === "running" ? null : state(r.host, "api"))),
        ],
    }),
    m({
        part: "compose",
        id: "override",
        world: 5,
        icon: "🧩",
        title: "A dev override",
        story: "compose.yaml describes production: no source mounts, NODE_ENV=production, nothing published. Developers want their ./api folder mounted at /app, NODE_ENV=development and port 3000 open. Compose automatically merges compose.override.yaml on top of compose.yaml.",
        goal: "Write compose.override.yaml for development. The base compose.yaml must stay as production, so `-f compose.yaml` alone is still the production setup.",
        hint: "In the override, repeat the service name `api:` and add only what changes: `environment: NODE_ENV: development`, `volumes: [./api:/app]` and `ports: [\"3000:3000\"]`.",
        learned: "compose.override.yaml is merged automatically on top of compose.yaml. Maps merge, lists like ports and volumes are combined, single values are replaced. `-f compose.yaml` loads only the base. Write only the differences.",
        quiz: { question: "You run `docker compose up` with both compose.yaml and compose.override.yaml. What happens?", options: ["Only compose.yaml is used", "Both are merged, the override wins on conflicts", "Compose asks which one to use"], answer: 1 },
        apps: { "build:api": API_ONLY },
        files: [{ name: "compose.yaml", locked: true, note: "Production setup. Leave it as it is." }, { name: "compose.override.yaml", note: "Read automatically when you run `docker compose up`." }],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    environment:\n      NODE_ENV: production\n    restart: unless-stopped\n',
            "compose.override.yaml": "# Development settings go here.\n",
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.override.yaml": 'services:\n  api:\n    environment:\n      NODE_ENV: development\n    volumes:\n      - ./api:/app\n    ports:\n      - "3000:3000"\n' },
        wrong: [
            { why: "editing the production file instead", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    environment:\n      NODE_ENV: development\n    volumes:\n      - ./api:/app\n    ports:\n      - "3000:3000"\n    restart: unless-stopped\n' } },
            { why: "a source mount but no development mode", patch: { "compose.override.yaml": 'services:\n  api:\n    volumes:\n      - ./api:/app\n    ports:\n      - "3000:3000"\n' } },
        ],
        quick: ["docker compose config", "docker compose -f compose.yaml config", UP, "curl localhost:3000"],
        scenarios: [
            sc("Plain `docker compose up` gives the dev setup", ["docker compose config", UP, "curl localhost:3000"], (r) => {
                const a = r.host.ctr("api");
                if (!a) return first(upFailed(r, 1), "api was not created");
                if (a.env.NODE_ENV !== "development") return `NODE_ENV is "${a.env.NODE_ENV}", not development`;
                if (!a.mounts.some((x) => x.kind === "bind" && x.target === "/app")) return "./api is not bind-mounted at /app";
                return r.res[2].data?.status === 200 ? null : "localhost:3000 does not answer";
            }),
            sc("`-f compose.yaml` alone is still production", ["docker compose -f compose.yaml up -d"], (r) => {
                const a = r.host.ctr("api");
                if (!a) return first(upFailed(r), "api was not created");
                if (a.env.NODE_ENV !== "production") return `The base file now sets NODE_ENV to "${a.env.NODE_ENV}". Keep development settings in the override.`;
                return a.mounts.some((x) => x.kind === "bind") || a.ports.length ? "The base file got development settings (a bind mount or a port). Put them in the override." : null;
            }),
        ],
    }),
    m({
        part: "compose",
        id: "replicas",
        world: 5,
        icon: "👯",
        title: "Three copies of the api",
        story: "Traffic is growing. You asked for 3 replicas. Compose refuses: container_name must be unique, and three copies cannot share the same fixed container name. Port 3000 on your laptop cannot be shared either.",
        goal: "Run 3 api containers at the same time.",
        hint: "Remove `container_name`. For ports, publish a range for the host: \"3000-3002:3000\", or only the container port \"3000\" so Docker picks a free host port.",
        learned: "container_name forces one container, so it blocks scaling. Replicas also cannot share one fixed host port. Publish a host port range, or put a proxy in front and publish only the proxy.",
        quiz: { question: "Why does `deploy: replicas: 3` fail with `container_name: api`?", options: ["Names must be unique and 3 containers cannot share one", "container_name is obsolete", "replicas needs Swarm"], answer: 0 },
        apps: { "build:api": API_ONLY },
        files: [COMPOSE],
        start: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    container_name: api\n    ports:\n      - "3000:3000"\n    deploy:\n      replicas: 3\n', "api/Dockerfile": DOCKERFILE },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000-3002:3000"\n    deploy:\n      replicas: 3\n' },
        wrong: [
            { why: "name removed but all three still want port 3000", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    deploy:\n      replicas: 3\n' } },
            { why: "ports fixed but the container name is kept", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    container_name: api\n    ports:\n      - "3000-3002:3000"\n    deploy:\n      replicas: 3\n' } },
            { why: "only two replicas", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000-3002:3000"\n    deploy:\n      replicas: 2\n' } },
        ],
        quick: [UP, "docker compose ps", "docker compose up -d --scale api=5", "docker compose ps"],
        scenarios: [sc("Three api containers run", [UP], (r) => first(upFailed(r), r.host.running("api") === 3 ? null : `${r.host.running("api")} api container(s) are running, not 3`))],
    }),
    m({
        part: "compose",
        id: "busy-laptop-port",
        world: 5,
        icon: "🚧",
        title: "Port 5432 is taken on my laptop",
        story: "You installed Postgres on your laptop long ago. It already listens on 5432. `up` fails with \"address already in use\". Also, `5432:5432` opens the database to everyone on your Wi-Fi.",
        goal: "Start the stack. If you still publish the db, use a free port bound to 127.0.0.1 only.",
        hint: "Either remove `ports:` from db (the api reaches it by name anyway), or write \"127.0.0.1:5433:5432\".",
        learned: "A published port needs a free host port. Prefix the host IP (127.0.0.1:5433:5432) to keep it private to your laptop. Often the best choice is to publish nothing: other services use the network.",
        quiz: { question: "What does \"127.0.0.1:5433:5432\" do?", options: ["Opens port 5433 to the whole network", "Opens 5433 on your laptop only, mapped to 5432 inside", "Maps 5432 outside to 5433 inside"], answer: 1 },
        busyPorts: [5432],
        apps: { "build:api": API_DB },
        appNote: API_NOTE,
        files: [COMPOSE],
        start: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "5432:5432"\n', "api/Dockerfile": DOCKERFILE },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "127.0.0.1:5433:5432"\n' },
        wrong: [
            { why: "a free port, but open to the whole network", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "5433:5432"\n' } },
            { why: "the busy port again, only on localhost", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: secret\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    ports:\n      - "127.0.0.1:5432:5432"\n' } },
        ],
        quick: [UP, "docker compose ps -a", "curl localhost:3000"],
        scenarios: [
            sc("The whole stack starts", [UP], (r) => first(upFailed(r), r.host.ctr("db")?.state === "running" ? null : state(r.host, "db"), serving(r, 3000, "database connected", "api"))),
            sc("The database is not open to the whole network", [UP], (r) => (r.host.ctr("db")?.ports.some((p) => p.hostIp === "0.0.0.0") ? "db is published on 0.0.0.0, so anyone on your network can reach it. Use 127.0.0.1 or publish nothing." : null)),
        ],
    }),
    m({
        part: "compose",
        id: "required-var",
        world: 5,
        icon: "🚨",
        title: "Fail loudly",
        story: "A new teammate forgot to create .env. Compose only warned, used an empty password, and the database refused to start in a confusing way. You want a clear error that names the missing variable.",
        goal: "If DB_PASSWORD is missing, `docker compose config` must stop with an error that names DB_PASSWORD. With .env present, everything still works.",
        hint: "Write the variable as ${DB_PASSWORD:?Set DB_PASSWORD in .env}. The part after :? is the error message. Do it in both places.",
        learned: "${VAR:?message} stops Compose with your message when VAR is missing or empty. ${VAR:-default} uses a default instead. $$ writes a literal dollar sign.",
        quiz: { question: "What does ${TAG:-latest} do when TAG is not set?", options: ["Stops with an error", "Uses the text latest", "Uses an empty string"], answer: 1 },
        apps: { "build:api": API_DB },
        files: [COMPOSE, { name: ".env" }],
        start: {
            "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: ${DB_PASSWORD}\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: ${DB_PASSWORD}\n',
            ".env": "DB_PASSWORD=s3cret-pass\n",
            "api/Dockerfile": DOCKERFILE,
        },
        solution: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: ${DB_PASSWORD:?Set DB_PASSWORD in .env}\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: ${DB_PASSWORD:?Set DB_PASSWORD in .env}\n' },
        wrong: [
            { why: ":- gives a default instead of an error", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: ${DB_PASSWORD:-changeme}\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: ${DB_PASSWORD:-changeme}\n' } },
            { why: "hard-coded password", patch: { "compose.yaml": 'services:\n  api:\n    build: ./api\n    ports:\n      - "3000:3000"\n    environment:\n      DB_HOST: db\n      DB_PASSWORD: s3cret-pass\n    restart: unless-stopped\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: s3cret-pass\n' } },
        ],
        quick: ["docker compose config -q", UP],
        scenarios: [
            sc("With .env present the stack works", [UP], (r) => first(serving(r, 3000, "database connected", "api"), stable(r, "api", 4))),
            sc("Without .env, `config` fails and names DB_PASSWORD", ["docker compose config"], (r) => (r.res[0].code !== 0 && r.res[0].text.includes("DB_PASSWORD") ? null : "Without .env, `docker compose config` should fail with an error that names DB_PASSWORD."), { patch: { ".env": null } }),
        ],
    }),
];
