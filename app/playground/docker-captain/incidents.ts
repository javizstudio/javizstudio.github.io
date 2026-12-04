// Incident mode: a small production server running a compose stack. One thing breaks, you find it and fix it.
// Each incident has a break (what goes wrong), a check that it's fixed, and solve steps for the tests.

import { DockerHost, DockerShell, ECR_HOST, type Container, type Image } from "@/lib/docker-sim";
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

/** A copy of notes-api 1.0 in ECR under a new tag (new id), optionally only for some CPUs */
function pushApiTag(h: DockerHost, tag: string, platforms?: string[], ageSec = 0) {
    const old = h.registry[`${API_IMAGE}:1.0`] ?? Object.values(h.registry)[0];
    const img: Image = { ...old, id: h.hex(64), tags: [`${API_IMAGE}:${tag}`], layers: [...old.layers.slice(0, -1), { ...old.layers[old.layers.length - 1], id: h.hex(12) }], created: h.now - ageSec, pushedAt: h.now - ageSec, ...(platforms ? { platforms, built: true } : {}) };
    h.registry[`${API_IMAGE}:${tag}`] = img;
}
/** Nothing on prod-1 answers on 5432 from the outside */
const dbHidden = (h: DockerHost) => !h.containers.some((c) => c.state === "running" && c.ports.some((p) => p.host === 5432 && (!p.ip || p.ip === "0.0.0.0")));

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
    {
        id: "archdeploy",
        severity: "SEV1",
        alert: "Since the release of notes-api 1.1 the API keeps restarting, and localhost:3005 doesn't answer. The developer says it works fine on their laptop.",
        breakSteps: [(h) => pushApiTag(h, "1.1", ["linux/arm64"]), editFile("compose.yaml", `${API_IMAGE}:1.0`, `${API_IMAGE}:1.1`), "docker compose up -d"],
        fixed: apiUp,
        hint: "Read the API's logs. Then compare docker image inspect -f '{{.Architecture}}' of the new image with this server's CPU (docker version).",
        cause: '"exec format error": 1.1 was built on an Apple-silicon Mac, so it\'s an arm64-only image, and prod-1 is an amd64 server without emulation. Fix now: roll back to 1.0 in compose.yaml and docker compose up -d. Fix for good: build with docker buildx --platform linux/amd64,linux/arm64.',
        solve: [editFile("compose.yaml", `${API_IMAGE}:1.1`, `${API_IMAGE}:1.0`), "docker compose up -d"],
    },
    {
        id: "diskfull",
        severity: "SEV1",
        alert: 'The API returns 500 "lost connection to the database", and db keeps restarting. Nobody deployed anything today.',
        breakSteps: [
            "docker run -d --name metrics-agent --restart unless-stopped captain/chatty:1.0",
            (h) => {
                const c = h.containers.find((x) => x.name === "metrics-agent")!;
                c.logBytes = (h.diskBytes ?? 0) - h.diskUsed() + (c.logBytes ?? 0) + 1024 * 1024;
            },
        ],
        fixed: (h) => !h.diskFull() && apiUp(h) && ct(h, "db")?.state === "running",
        hint: "The database's logs say why it stops. Then look for what fills the disk: docker run --rm alpine df -h, and container logs live in /var/lib/docker/containers (mount it into a container and use du -sh).",
        cause: '"No space left on device": the metrics-agent container logged at DEBUG level with no log rotation until its json log filled the 40 GB disk, and Postgres can\'t run without disk. Fix: docker rm -f metrics-agent (that deletes its log), then run it again with --log-opt max-size=10m --log-opt max-file=3, or set log-opts in daemon.json for every container.',
        solve: ["docker rm -f metrics-agent"],
    },
    {
        id: "slowstop",
        severity: "SEV3",
        alert: "Deploys of the API got slow: every restart of api waits 10 seconds, and the API now exits with code 137 instead of 0 when it's stopped.",
        breakSteps: [editFile("compose.yaml", `    image: ${API_IMAGE}:1.0\n`, `    image: ${API_IMAGE}:1.0\n    command: sh -c "notes-api"   # added while debugging\n`), "docker compose up -d"],
        fixed: (h) => {
            const c = ct(h, "api");
            return !!c && apiUp(h) && h.stopOutcome(c).code !== 137;
        },
        hint: "What is PID 1 in the api container? docker top project-api-1 (or docker exec project-api-1 ps)",
        cause: 'Someone added command: sh -c "notes-api". The shell became PID 1, it ignores SIGTERM and doesn\'t pass it on, so Docker waits 10 seconds and kills the API (exit 137) on every stop. Fix: remove the command line (or use init: true), then docker compose up -d.',
        solve: [editFile("compose.yaml", `    command: sh -c "notes-api"   # added while debugging\n`, ""), "docker compose up -d"],
    },
    {
        id: "expiredimage",
        severity: "SEV1",
        alert: `prod-1 was rebuilt after patching. docker compose up -d now fails with "manifest for ${API_IMAGE}:1.0 not found", and the whole site is down.`,
        breakSteps: [
            "docker compose down",
            (h) => {
                pushApiTag(h, "1.2", undefined, 3 * 86400);
                pushApiTag(h, "1.3", undefined, 86400);
                delete h.registry[`${API_IMAGE}:1.0`];
                h.aws.repos["notes-api"] = { ...(h.aws.repos["notes-api"] ?? {}), lifecycle: { rules: [{ rulePriority: 1, description: "Keep only the 2 newest images", selection: { tagStatus: "any", countType: "imageCountMoreThan", countNumber: 2 }, action: { type: "expire" } }] } };
                // A rebuilt server starts without any images
                h.images = h.images.filter((i) => !i.tags.some((t) => t.startsWith(API_IMAGE)));
            },
            "docker compose up -d",
        ],
        fixed: apiUp,
        hint: "Which tags does the registry still have? aws ecr describe-images --repository-name notes-api. And who deletes images there? aws ecr get-lifecycle-policy --repository-name notes-api",
        cause: "A lifecycle policy keeps only the 2 newest images, so 1.0, still running in production, was expired when 1.2 and 1.3 were pushed. The old server had it cached; the rebuilt one couldn't pull it. Fix: deploy a tag that exists (1.3) and docker compose up -d. Then protect release tags in the policy (tagPrefixList) or keep more of them.",
        solve: [editFile("compose.yaml", `${API_IMAGE}:1.0`, `${API_IMAGE}:1.3`), "docker compose up -d"],
    },
    {
        id: "exposeddb",
        severity: "SEV1",
        alert: "Security alert: an internet scanner found PostgreSQL answering on prod-1's public address, port 5432.",
        breakSteps: [editFile("compose.yaml", "    image: postgres:16\n", '    image: postgres:16\n    ports:\n      - "5432:5432"   # temporary, for a migration script\n'), "docker compose up -d"],
        fixed: (h) => dbHidden(h) && apiUp(h) && ct(h, "db")?.state === "running",
        hint: "Which container publishes 5432, and on which address? docker ps (look at PORTS). Does anything outside Docker need it?",
        cause: 'ports: "5432:5432" published Postgres on every interface (0.0.0.0), including the public one. The API reaches db over the compose network and doesn\'t need it. Fix: remove the ports lines (or use "127.0.0.1:5432:5432" for local tools), then docker compose up -d. And rotate the password: assume it was tried.',
        solve: [editFile("compose.yaml", '    ports:\n      - "5432:5432"   # temporary, for a migration script\n', ""), "docker compose up -d"],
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
    // prod-1: an amd64 Linux server (no emulation for other CPUs) with a 40 GB disk for Docker
    const host = new DockerHost({ seed, platform: "linux/amd64", emulation: false, diskBytes: 40 * 1024 ** 3 });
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
