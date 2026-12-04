// Incident mode: a small production server running a compose stack. One thing breaks, you find it and fix it.
// Each incident has a break (what goes wrong), a check that it's fixed, and solve steps for the tests.

import { DockerHost, DockerShell, ECR_HOST, type Container } from "@/lib/docker-sim";
import type { Step } from "./missions";

export type Incident = {
    id: string;
    /** What the pager says. Symptoms only, never the cause. */
    alert: string;
    severity: "SEV1" | "SEV2" | "SEV3";
    breakSteps: Step[];
    fixed: (h: DockerHost) => boolean;
    hint: string;
    /** Shown after it's fixed */
    cause: string;
    solve: Step[];
};

const API_IMAGE = `${ECR_HOST}/notes-api`;
const LOGIN = `aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin ${ECR_HOST}`;
const BACKUP = "docker run --rm -v project_pgdata:/data -v ./backup:/backup alpine tar czf /backup/pgdata.tgz /data";

const COMPOSE = `# The notes service on prod-1. Deploy with: docker compose up -d
services:
  web:
    image: nginx:alpine
    ports:
      - "8080:80"
    volumes:
      - ./site:/usr/share/nginx/html:ro
  api:
    image: ${API_IMAGE}:1.0
    ports:
      - "3005:3000"
    env_file: .env
    environment:
      DB_HOST: db
    depends_on:
      db:
        condition: service_healthy
    restart: unless-stopped
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: secret
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 5
    volumes:
      - pgdata:/var/lib/postgresql/data
    restart: unless-stopped

volumes:
  pgdata:
`;

const ENV = `# Secrets for the API (never commit this file)
DB_PASSWORD=secret
`;

const SITE = `<h1>Captain's Notes</h1>
<p>Your notes, served by nginx. The API lives on :3005.</p>
`;

const RUNBOOK = `# prod-1 runbook

The notes service runs here with docker compose (compose.yaml).

- web: nginx on :8080, serves ./site
- api: notes-api from Amazon ECR on :3005, reads .env
- db:  postgres:16, data in the volume project_pgdata
- Nightly backup of the database: ./backup/pgdata.tgz

Useful: docker compose ps -a, docker compose logs <service>,
docker inspect, docker network inspect project_default, docker volume ls
`;

/** The production setup every incident starts from */
export const SETUP: Step[] = [
    (h) => {
        // notes-api 1.0 is in the team's ECR repository, and the server is logged in to it
        const img = h.imageByRef("captain/notes-api:1.0") ?? h.pull("captain/notes-api:1.0").image!;
        h.ecrRepos.push("notes-api");
        h.registry[`${API_IMAGE}:1.0`] = { ...img, tags: [`${API_IMAGE}:1.0`] };
        h.logins.push(ECR_HOST);
        h.images = h.images.filter((i) => i !== img);
        Object.assign(h.files, { "compose.yaml": COMPOSE, ".env": ENV, "site/index.html": SITE, "RUNBOOK.md": RUNBOOK });
    },
    "docker compose up -d",
    `docker compose exec db psql -U postgres -c "INSERT INTO notes VALUES ('buy milk'), ('call mum'), ('fix prod')"`,
    BACKUP,
];

const ct = (h: DockerHost, svc: string): Container | undefined => h.containers.find((c) => c.name === `project-${svc}-1`);
const editFile = (name: string, from: string | RegExp, to: string) => (h: DockerHost) => void h.writeFile(name, (h.files[name] ?? "").replace(from, to));

/** What curl localhost:<port> would get, without writing to any logs */
function probe(h: DockerHost, port: number): { status: number; body: string; container: string } | undefined {
    const owner = h.portOwner(port);
    if (!owner) return undefined;
    const r = h.request(owner.c, owner.containerPort, "/", true);
    return "error" in r ? undefined : { status: r.status, body: r.body.join("\n"), container: owner.c.name };
}
const apiUp = (h: DockerHost) => {
    const r = probe(h, 3005);
    return r?.status === 200 && r.container === "project-api-1";
};
const webUp = (h: DockerHost) => {
    const r = probe(h, 8080);
    return r?.status === 200 && r.container === "project-web-1";
};
const notes = (h: DockerHost) => Number(/"notes":(\d+)/.exec(probe(h, 3005)?.body ?? "")?.[1] ?? -1);
const healthy = (h: DockerHost) => ct(h, "db")?.health?.status === "healthy";

/** Simulate a server reboot: everything stops, Docker brings back what has a restart policy */
function reboot(h: DockerHost) {
    for (const c of h.containers) {
        c.state = "exited";
        c.exitCode = 0;
        c.finishedAt = h.now;
        c.exitAt = undefined;
        c.restartAt = undefined;
    }
    h.now += 300;
    for (const c of h.containers) if (c.restart === "always" || c.restart === "unless-stopped") h.start(c);
    h.touch();
}

export const INCIDENTS: Incident[] = [
    {
        id: "portclash",
        severity: "SEV1",
        alert: 'localhost:3005 shows "Welcome to nginx!" instead of the notes API. A redeploy with docker compose up -d fails.',
        breakSteps: ["docker compose stop api", "docker run -d --name hotfix -p 3005:80 nginx", "docker compose up -d"],
        fixed: apiUp,
        hint: "Run docker compose up -d and read the error. Then docker ps: who owns port 3005?",
        cause: "Someone tested a hotfix with docker run -p 3005:80 nginx while the API was stopped. Only one container can publish a host port, so the API couldn't start: \"port is already allocated\". Fix: docker rm -f hotfix, then docker compose up -d.",
        solve: ["docker rm -f hotfix", "docker compose up -d"],
    },
    {
        id: "password",
        severity: "SEV1",
        alert: "The notes API keeps restarting since the secrets were rotated this morning. localhost:3005 doesn't answer.",
        breakSteps: [editFile(".env", "DB_PASSWORD=secret", "DB_PASSWORD=Rotated-2025!"), "docker compose up -d"],
        fixed: apiUp,
        hint: "A container that keeps restarting writes the reason in its logs: docker compose logs api",
        cause: 'The password in .env was changed, but the database still uses "secret", so the API got "password authentication failed" and exited (and its restart policy started it again and again). Fix: make .env match the database (DB_PASSWORD=secret), then docker compose up -d.',
        solve: [editFile(".env", /DB_PASSWORD=.*/, "DB_PASSWORD=secret"), "docker compose up -d"],
    },
    {
        id: "network",
        severity: "SEV1",
        alert: "After maintenance on the database container, the notes API is in a restart loop. The db container is Up and (healthy).",
        breakSteps: ["docker network disconnect project_default project-db-1", "docker compose restart api"],
        fixed: apiUp,
        hint: "Read the API's logs. Then check who's on the network: docker network inspect project_default",
        cause: 'The db container was disconnected from project_default, so the name db no longer resolved ("getaddrinfo ENOTFOUND db"). Docker\'s DNS only finds containers on a shared network. Fix: docker network connect project_default project-db-1. The restart policy then brings the API back.',
        solve: ["docker network connect project_default project-db-1"],
    },
    {
        id: "dbmemory",
        severity: "SEV1",
        alert: 'The API returns 500 "lost connection to the database" since the change that put memory limits on every service.',
        breakSteps: [editFile("compose.yaml", "    image: postgres:16\n", "    image: postgres:16\n    mem_limit: 32m\n"), "docker compose up -d"],
        fixed: (h) => apiUp(h) && ct(h, "db")?.state === "running" && !ct(h, "db")?.oomKilled,
        hint: "What state is db in? docker compose ps -a, then docker inspect -f '{{.State.OOMKilled}} {{.State.ExitCode}}' project-db-1",
        cause: "db got mem_limit: 32m, but Postgres needs about 40MB here, so the kernel killed it (exit code 137, OOMKilled true) every time it started. Fix: raise the limit (for example mem_limit: 256m) or remove it, then docker compose up -d.",
        solve: [editFile("compose.yaml", "mem_limit: 32m", "mem_limit: 256m"), "docker compose up -d"],
    },
    {
        id: "healthcheck",
        severity: "SEV2",
        alert: "Deploys are blocked: docker compose up -d fails with \"dependency failed to start: container project-db-1 is unhealthy\". The site still works.",
        breakSteps: [editFile("compose.yaml", "pg_isready -U postgres", "pg_ready -U postgres"), "docker compose up -d"],
        fixed: (h) => healthy(h) && apiUp(h),
        hint: "Docker keeps the output of the last health checks: docker inspect -f '{{json .State.Health}}' project-db-1",
        cause: 'A typo in the health check: pg_ready instead of pg_isready. The check always failed ("command not found"), so db was marked unhealthy and compose refused to start what depends on it. Fix the test in compose.yaml, then docker compose up -d.',
        solve: [editFile("compose.yaml", "pg_ready -U postgres", "pg_isready -U postgres"), "docker compose up -d"],
    },
    {
        id: "portmap",
        severity: "SEV1",
        alert: 'localhost:3005 fails with "curl: (56) Recv failure: Connection reset by peer" after a tidy-up of compose.yaml. The api container is Up.',
        breakSteps: [editFile("compose.yaml", '"3005:3000"', '"3005:8080"'), "docker compose up -d"],
        fixed: apiUp,
        hint: "The container is Up, so the problem is the path to it. Compare docker compose ps (PORTS) with the port the API logs say it listens on.",
        cause: 'The port mapping was changed to 3005:8080, but the API listens on 3000 inside the container. Traffic reached the container and found nothing on 8080. Fix: ports "3005:3000", then docker compose up -d.',
        solve: [editFile("compose.yaml", '"3005:8080"', '"3005:3000"'), "docker compose up -d"],
    },
    {
        id: "mount",
        severity: "SEV2",
        alert: "localhost:8080 returns 404 Not Found since the repository was reorganised this morning. nginx is Up.",
        breakSteps: [
            (h) => {
                h.files["public/index.html"] = h.files["site/index.html"] ?? SITE;
                h.deleteFile("site/index.html");
            },
        ],
        fixed: webUp,
        hint: "What does nginx see? docker exec project-web-1 ls /usr/share/nginx/html, then compare with the folders in Files (or ls).",
        cause: "The page moved from site/ to public/, but compose.yaml still bind-mounts ./site, which is now empty. Fix: mount ./public:/usr/share/nginx/html:ro and run docker compose up -d (or put index.html back in site/).",
        solve: [editFile("compose.yaml", "./site:/usr/share/nginx/html:ro", "./public:/usr/share/nginx/html:ro"), "docker compose up -d"],
    },
    {
        id: "ecr",
        severity: "SEV2",
        alert: `The release of notes-api 1.1 failed: docker compose up -d stops with "no basic auth credentials". Production still runs 1.0.`,
        breakSteps: [
            (h) => {
                const old = h.registry[`${API_IMAGE}:1.0`];
                h.registry[`${API_IMAGE}:1.1`] = { ...old, id: h.hex(64), tags: [`${API_IMAGE}:1.1`], layers: [...old.layers.slice(0, -1), { ...old.layers[old.layers.length - 1], id: h.hex(12) }], created: h.now };
                h.logins = [];
            },
            editFile("compose.yaml", `${API_IMAGE}:1.0`, `${API_IMAGE}:1.1`),
            "docker compose up -d",
        ],
        fixed: (h) => apiUp(h) && ct(h, "api")?.imageRef === `${API_IMAGE}:1.1`,
        hint: "The image lives in Amazon ECR. Can this server still pull from it? ECR login tokens only last 12 hours.",
        cause: "The server's ECR login had expired (tokens last 12 hours), so the pull of 1.1 was refused. Fix: log in again with aws ecr get-login-password | docker login --username AWS --password-stdin <registry>, then docker compose up -d. On real servers a credential helper (amazon-ecr-credential-helper) does this for you.",
        solve: [LOGIN, "docker compose up -d"],
    },
    {
        id: "reboot",
        severity: "SEV2",
        alert: "After last night's server reboot, localhost:8080 is down. The API came back on its own. Bring the site back, and make sure the next reboot doesn't take it down again.",
        breakSteps: [reboot],
        fixed: (h) => webUp(h) && !!ct(h, "web") && ct(h, "web")!.restart !== "no",
        hint: "Compare web with api and db in compose.yaml. What makes Docker start a container again after a reboot?",
        cause: "web had no restart policy, so Docker didn't start it after the reboot. api and db have restart: unless-stopped. Fix: add restart: unless-stopped to web, then docker compose up -d.",
        solve: [editFile("compose.yaml", "      - ./site:/usr/share/nginx/html:ro\n", "      - ./site:/usr/share/nginx/html:ro\n    restart: unless-stopped\n"), "docker compose up -d"],
    },
    {
        id: "dataloss",
        severity: "SEV1",
        alert: 'Users say all their notes are gone: localhost:3005 shows "notes":0. Someone ran a "cleanup" on this server an hour ago.',
        breakSteps: ["docker compose down -v", "docker compose up -d"],
        fixed: (h) => apiUp(h) && notes(h) >= 3,
        hint: "Is the volume new? docker volume inspect project_pgdata (look at CreatedAt). Then read RUNBOOK.md: is there a backup?",
        cause: "Someone ran docker compose down -v, which also deletes the named volumes, so the database started empty. Fix: restore last night's backup into the volume: docker run --rm -v project_pgdata:/data -v ./backup:/backup alpine tar xzf /backup/pgdata.tgz -C /",
        solve: ["docker run --rm -v project_pgdata:/data -v ./backup:/backup alpine tar xzf /backup/pgdata.tgz -C /"],
    },
];

/** Run steps (commands or functions) and let time pass, like a player would. */
export function runSteps(shell: DockerShell, steps: Step[], ticksPerStep = 3) {
    const h = shell.h;
    for (const step of steps) {
        if (typeof step === "object") {
            for (let i = 0; i < 120 && !step.waitFor(h); i++) h.tick();
            continue;
        }
        const cmd = typeof step === "function" ? step(h) : step;
        if (typeof cmd === "string") for (const part of cmd.split(" && ")) shell.exec(part);
        for (let i = 0; i < ticksPerStep; i++) h.tick();
    }
}

/** A fresh production server with the incident already happening. */
export function incidentHost(inc: Incident, seed?: number): { host: DockerHost; shell: DockerShell } {
    const host = new DockerHost({ seed });
    const shell = new DockerShell(host);
    runSteps(shell, SETUP);
    if (!(apiUp(host) && webUp(host) && notes(host) >= 3)) throw new Error("incident setup failed: the stack isn't serving");
    // The stack has been running happily for a few days
    host.now += 3 * 24 * 3600;
    host.tick();
    runSteps(shell, inc.breakSteps);
    // Let the break play out (crash loops, health checks) before the pager goes off
    for (let i = 0; i < 10; i++) host.tick();
    return { host, shell };
}

export function pickIncidents(n: number, rand = Math.random): Incident[] {
    const pool = [...INCIDENTS];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, n);
}

/** Points for one incident: faster is better, a hint costs 30. */
export const scoreFor = (seconds: number, hint: boolean) => Math.max(20, 100 - Math.floor(seconds / 6)) - (hint ? 30 : 0);
