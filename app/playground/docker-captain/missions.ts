// Missions for Docker Captain. They run on the offline engine in lib/docker-sim.

import { DockerShell, platformsOf, type Container, type DockerHost, type ExecResult, type Image } from "@/lib/docker-sim";
import type { SimMission, SimWorld } from "../components/sim";

export const WORLDS: readonly SimWorld[] = [
    { icon: "🐣", title: "First containers", summary: "docker run, ps and ps -a, detached containers, publishing ports, logs, exec, stop and rm." },
    { icon: "📦", title: "Images", summary: "Pulling tags, image IDs and layers, alpine vs full images, why stopped containers keep images, disk usage and prune." },
    { icon: "🛠", title: "Dockerfile", summary: "Build an image for a Node.js app, the layer cache and instruction order, .dockerignore, a non-root USER, multi-stage builds." },
    { icon: "💾", title: "Data", summary: "Environment variables, data lost with the container, named volumes, bind mounts to your laptop, backing up a volume." },
    { icon: "🕸", title: "Networking", summary: "No DNS on the default bridge, your own network with names, an app that finds its database by name, keeping databases private." },
    { icon: "🎼", title: "Compose", summary: "compose.yaml, up/ps/logs/down, startup races, health checks and depends_on, data that survives down, building with compose." },
    { icon: "🩺", title: "Debug & ops", summary: "Exit codes, restart policies and crash loops, OOMKilled and memory limits, health checks, finding a memory leak with docker stats." },
    { icon: "🚢", title: "Ship it", summary: "Tagging for Amazon ECR, logging in, pushing layers, scanning for vulnerabilities, and running the image from the registry." },
    { icon: "🧱", title: "Better builds", summary: "Build arguments vs environment variables, cache mounts, CPU architectures (arm64 vs amd64), multi-platform images with buildx, distroless images." },
    { icon: "🔐", title: "Security", summary: "Secrets that leak into image history, build secrets, read-only containers with dropped capabilities, the Docker socket, secrets as files instead of environment variables." },
    { icon: "🛑", title: "Processes & shutdown", summary: "PID 1, shell form vs exec form, why docker stop can take 10 seconds (exit 137), --init, and graceful shutdown with a SIGTERM handler." },
    { icon: "🏗", title: "Compose for real projects", summary: "${VARIABLES} and .env, docker compose config, override files for dev vs prod, profiles for optional tools, one-off jobs with compose run, scaling with port ranges." },
    { icon: "💽", title: "Disk & logs", summary: "Logs that fill the disk, log rotation with max-size and max-file, docker system df -v, pruning safely, docker diff and cp, and docker events." },
    { icon: "☁", title: "From Docker to AWS", summary: "Immutable tags and lifecycle policies in ECR, an ECS task definition, running on Fargate (and why an arm64 image fails there), and turning compose.yaml into Kubernetes YAML." },
    { icon: "🛰", title: "Networking, part 2", summary: "Publishing only on 127.0.0.1, the host and none networks, reaching your laptop with host.docker.internal, a reverse proxy in front of replicas, and separate front and back networks." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🐳", title: "Deckhand" },
    { from: 10, icon: "📦", title: "Packer" },
    { from: 15, icon: "🛠", title: "Builder" },
    { from: 20, icon: "⚓", title: "Docker Captain" },
    { from: 30, icon: "🎼", title: "Conductor" },
    { from: 38, icon: "🚢", title: "Harbor Master" },
    { from: 45, icon: "🧱", title: "Build Engineer" },
    { from: 50, icon: "🔐", title: "Security Officer" },
    { from: 55, icon: "🛑", title: "Process Wrangler" },
    { from: 60, icon: "🏗", title: "Stack Architect" },
    { from: 65, icon: "💽", title: "Disk Detective" },
    { from: 70, icon: "☁", title: "Cloud Shipper" },
    { from: 76, icon: "🛰", title: "Network Navigator" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Container Hero" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Step = string | ((h: DockerHost) => string | void) | { waitFor: (h: DockerHost) => boolean };

export type Mission = SimMission & {
    hint: string | ((h: DockerHost) => string);
    check: (h: DockerHost, last?: ExecResult) => boolean;
    /** Files put in the project folder when the mission starts */
    files?: Record<string, string>;
    /** Big folders on disk (bytes), e.g. node_modules */
    bulk?: Record<string, number>;
    /** Something already happened when the mission starts (e.g. a teammate's broken container) */
    setup?: (h: DockerHost) => void;
    /** A "do it for me" button for file edits */
    fix?: { label: string; file: string; apply: (h: DockerHost) => void };
    solve: Step[];
};

// ---------- helpers ----------
const ct = (h: DockerHost, name: string) => h.containers.find((c) => c.name === name);
const isRunning = (h: DockerHost, name: string) => ct(h, name)?.state === "running";
const http = (r?: ExecResult) => r?.extra?.http as { status: number; port?: number; container?: string; reset?: boolean; body?: string } | undefined;
const curlOk = (r: ExecResult | undefined, container: string) => r?.tool === "curl" && http(r)?.status === 200 && http(r)?.container === container;
const execOf = (r?: ExecResult) => (r?.verb === "exec" ? r.extra : undefined) as { container?: string; containerId?: string; read?: string; readOk?: boolean; whoami?: string; sql?: { ok: boolean; rows?: number; table?: string } } | undefined;
const platformsOfRemote = (h: DockerHost, ref: string) => {
    const img = h.registry[ref];
    return img ? platformsOf(img) : [];
};
const nextToRemove = (h: DockerHost, names: string[]) => names.map((n) => ct(h, n)).find(Boolean);
const PG = "docker run -d --name db -e POSTGRES_PASSWORD=secret postgres:16";
const PG_VOL = "docker run -d --name db -e POSTGRES_PASSWORD=secret -v pgdata:/var/lib/postgresql/data postgres:16";
const SQL_SETUP = `docker exec db psql -U postgres -c "CREATE TABLE notes (text TEXT); INSERT INTO notes VALUES ('buy milk'), ('call mum')"`;
const SQL_SELECT = `docker exec db psql -U postgres -c "SELECT * FROM notes"`;
const volumeHasNotes = (h: DockerHost) => {
    const v = h.volumes.find((x) => x.name === "pgdata");
    try {
        return !!JSON.parse(v?.files["base/tables.json"] ?? "{}").notes?.rows?.length;
    } catch {
        return false;
    }
};
const dfReordered = (h: DockerHost) => /COPY\s+package\*?\.json[^\n]*\n(?:[^\n]*\n)*?\s*RUN\s+npm\s+(install|ci)[^\n]*\n(?:[^\n]*\n)*?\s*COPY\s+\.\s+\./i.test(h.files.Dockerfile ?? "");


// ---------- helpers for worlds 5-8 ----------
const ECR = "111122223333.dkr.ecr.us-east-1.amazonaws.com";
const ECR_IMAGE = `${ECR}/myapp:1.4`;
const LOGIN = `aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin ${ECR}`;
const API_RUN = "docker run -d --name api --network shopnet -p 3002:3000 -e DB_HOST=db -e DB_PASSWORD=secret captain/notes-api:1.0";
const notesFrom = (r?: ExecResult) => {
    try {
        return JSON.parse(http(r)?.body ?? "{}").notes as number | undefined;
    } catch {
        return undefined;
    }
};
const inspectOut = (r?: ExecResult) => (r?.verb === "inspect" ? r.lines.map((l) => l.text).join(" ").trim() : undefined);
const onNet = (h: DockerHost, name: string, net: string) => !!ct(h, name)?.networks.includes(net) && isRunning(h, name);

// ---------- files ----------
const SERVER_JS = `// A tiny web app. It needs the "express" package from npm.
const express = require("express");
const app = express();

app.get("/", (req, res) => res.send("Hello from Captain's app v1"));

app.listen(3000);
`;

const PACKAGE_JSON = `{
  "name": "captain-app",
  "version": "1.0.0",
  "scripts": {
    "start": "node server.js",
    "build": "node build.js"
  },
  "dependencies": {
    "express": "^4.21.0"
  }
}
`;

const DOCKERFILE = `# Turn the app in this folder into an image.
FROM node:20-alpine
# Work in /app inside the image
WORKDIR /app
# Copy everything from this folder into /app
COPY . .
# Install the packages listed in package.json
RUN npm install
# The app listens on port 3000
EXPOSE 3000
# What runs when a container starts
CMD ["node", "server.js"]
`;

const DOCKERFILE_ORDERED = `FROM node:20-alpine
WORKDIR /app
# 1. Copy only package.json and install: this layer is reused until package.json changes
COPY package.json .
RUN npm install
# 2. Then copy the code, which changes all the time
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
`;

const DOCKERFILE_USER = `FROM node:20-alpine
WORKDIR /app
COPY package.json .
RUN npm install
COPY . .
# Create a normal user and run as that user instead of root
RUN addgroup -S app && adduser -S app -G app
USER app
EXPOSE 3000
CMD ["node", "server.js"]
`;

const DOCKERFILE_WEB = `# Stage 1: build the site with Node.js (a big image, only used while building)
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json .
RUN npm install
COPY . .
RUN npm run build

# Stage 2: serve the built files with nginx (a small image: this is what ships)
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
`;

const SITE_SRC = `<!DOCTYPE html>
<html>
<body>
<h1>Captain's site ({{BUILT}})</h1>
</body>
</html>
`;

const HOMEPAGE = `<h1>My homepage</h1>
<p>Served by nginx from a folder on my laptop.</p>
`;

const NODE_MODULES = 182 * 1024 * 1024;

const DOCKERFILE_ARG = `FROM node:20-alpine
WORKDIR /app
COPY package.json .
RUN npm install
COPY . .
# A build-time variable, set with --build-arg (default: dev).
# Declare it late: a new value rebuilds every RUN after this line.
ARG APP_VERSION=dev
# Copy it into an environment variable so the running app can read it
ENV APP_VERSION=$APP_VERSION
RUN addgroup -S app && adduser -S app -G app
USER app
EXPOSE 3000
CMD ["node", "server.js"]
`;

const SERVER_JS_VERSION = `const express = require("express");
const app = express();

// The version comes from the environment (ENV in the Dockerfile)
app.get("/", (req, res) => res.send(\`Hello from Captain's app v\${process.env.APP_VERSION}\`));

app.listen(3000);
`;

const PACKAGE_JSON_BIG = `{
  "name": "captain-app",
  "version": "1.0.0",
  "scripts": {
    "start": "node server.js"
  },
  "dependencies": {
    "express": "^4.21.0",
    "pg": "^8.13.0",
    "dayjs": "^1.11.13",
    "zod": "^3.23.8",
    "pino": "^9.5.0"
  }
}
`;

const DOCKERFILE_SLIM = `# Stage 1: install only the production packages
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json .
RUN npm install --omit=dev
COPY server.js .

# Stage 2: distroless has Node.js, but no shell and no package manager.
# (The :nonroot tag also runs as a normal user.)
FROM gcr.io/distroless/nodejs20-debian12
WORKDIR /app
COPY --from=build /app /app
ENV APP_VERSION=slim
EXPOSE 3000
# The image's ENTRYPOINT is already node, so CMD is just the script
CMD ["server.js"]
`;

const NPM_TOKEN = "ghp_c4pt41n5ecr3tT0k3n";
const ADMIN_PACKAGE = `{
  "name": "captain-admin",
  "version": "1.0.0",
  "dependencies": {
    "express": "^4.21.0",
    "@captain/ui": "^2.0.0"
  }
}
`;
const ADMIN_NPMRC = `# @captain/* packages come from GitHub Packages. npm reads the token from $NPM_TOKEN.
@captain:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=\${NPM_TOKEN}
`;
const ADMIN_SERVER = `const express = require("express");
const app = express();
app.get("/", (req, res) => res.send("Captain admin panel"));
app.listen(3000);
`;
const ADMIN_DOCKERFILE = `FROM node:20-alpine
WORKDIR /app
COPY package.json .npmrc ./
# The private package @captain/ui needs a token to download
ARG NPM_TOKEN
RUN npm install
COPY server.js .
USER node
CMD ["node", "server.js"]
`;
const ADMIN_DOCKERFILE_SECRET = `FROM node:20-alpine
WORKDIR /app
COPY package.json .npmrc ./
# The token is lent to this one step as $NPM_TOKEN. It's never written to a layer or the history.
RUN --mount=type=secret,id=npm_token,env=NPM_TOKEN npm install
COPY server.js .
USER node
CMD ["node", "server.js"]
`;
const BUILD_LEAKY = `docker build --build-arg NPM_TOKEN=${NPM_TOKEN} -t admin:leaky admin`;
const BUILD_SECRET = "docker build --secret id=npm_token,src=npm_token.txt -t admin:1.0 admin";
const RUN_LOCKED = "docker run -d --name locked --read-only --cap-drop ALL --security-opt no-new-privileges -p 3013:3000 myapp:2.1";
/** Does the token appear anywhere in the image: history, config or files? */
const tokenIn = (h: DockerHost, img?: Image) => !!img && (img.layers.some((l) => l.createdBy.includes(NPM_TOKEN)) || img.config.Env.some((e) => e.includes(NPM_TOKEN)) || Object.values(h.imageFiles(img)).some((v) => v.includes(NPM_TOKEN)));

const DOCKERFILE_SHELLFORM = `FROM node:20-alpine
WORKDIR /app
COPY package.json .
RUN npm install
COPY . .
ENV APP_VERSION=3.0
# Shell form: Docker runs this as /bin/sh -c "node server.js"
CMD node server.js
`;
const SERVER_JS_GRACEFUL = `const express = require("express");
const app = express();

app.get("/", (req, res) => res.send(\`Hello from Captain's app v\${process.env.APP_VERSION}\`));

const server = app.listen(3000);

// docker stop sends SIGTERM: stop taking new requests, let the current ones finish, then exit
process.on("SIGTERM", () => {
  console.log("SIGTERM received: closing the server");
  server.close(() => process.exit(0));
});
`;
/** ps output from docker exec … ps (or docker top) for a container */
const psOf = (r: ExecResult | undefined, name: string) => ((r?.verb === "exec" || r?.verb === "top") && r.extra?.container === name ? (r.extra.ps as { pid: number; cmd: string }[] | undefined) : undefined);
const stoppedBy = (r: ExecResult | undefined, name: string) => (r?.verb === "stop" ? (r.extra.stopped as { name: string; seconds: number; code: number }[] | undefined)?.find((x) => x.name === name) : undefined);
const toExecForm = (h: DockerHost) => h.writeFile("Dockerfile.shellform", (h.files["Dockerfile.shellform"] ?? DOCKERFILE_SHELLFORM).replace(/^# Shell form.*\n/m, "# Exec form: node itself is PID 1\n").replace(/^CMD node server\.js$/m, 'CMD ["node", "server.js"]'));

const CACHE_RUN = "RUN --mount=type=cache,target=/root/.npm npm install";
const ECR_MULTI = `${ECR}/myapp:2.3`;

const COMPOSE_WEB = `# One service: nginx, published on laptop port 8088.
services:
  web:
    image: nginx:alpine
    ports:
      - "8088:80"
`;

const COMPOSE_STACK = `# An API and its database. compose puts both on one network,
# where each service can be reached by its name (db, api).
services:
  api:
    image: captain/notes-api:1.0
    ports:
      - "3005:3000"
    environment:
      DB_HOST: db
      DB_PASSWORD: secret
    depends_on:
      - db
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: secret
    volumes:
      - pgdata:/var/lib/postgresql/data

volumes:
  pgdata:
`;

const COMPOSE_HEALTHY = `services:
  api:
    image: captain/notes-api:1.0
    ports:
      - "3005:3000"
    environment:
      DB_HOST: db
      DB_PASSWORD: secret
    depends_on:
      db:
        condition: service_healthy   # wait until the health check passes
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

volumes:
  pgdata:
`;

/** The compose stack with the database password as a secret file instead of environment variables */
const COMPOSE_SECRETS = () =>
    COMPOSE_BUILD(COMPOSE_HEALTHY)
        .replace("      DB_PASSWORD: secret\n", "      DB_PASSWORD_FILE: /run/secrets/db_password\n    secrets:\n      - db_password\n")
        .replace("      POSTGRES_PASSWORD: secret\n", "      POSTGRES_PASSWORD_FILE: /run/secrets/db_password\n    secrets:\n      - db_password\n")
        .concat("\n# Files mounted read-only at /run/secrets/<name> in the services that list them\nsecrets:\n  db_password:\n    file: ./db_password.txt\n");
const envOfName = (h: DockerHost, name: string) => {
    const c = h.containers.find((x) => x.name === name);
    return c ? Object.entries(h.envOf(c)).map(([k, v]) => `${k}=${v}`) : [];
};

/** Edit compose.yaml: apply `fn` to it, starting from the World 10 file if the expected text isn't there */
const editCompose = (h: DockerHost, needle: string, fn: (text: string) => string) => {
    const cur = h.files["compose.yaml"] ?? "";
    h.writeFile("compose.yaml", fn(cur.includes(needle) ? cur : COMPOSE_SECRETS()));
};
const useApiPortVar = (h: DockerHost) => editCompose(h, '"3005:3000"', (t) => t.replace('"3005:3000"', '"${API_PORT:-3005}:3000"'));
const ADMINER = `  adminer:
    image: adminer
    ports:
      - "8089:8080"
    profiles:          # only started with --profile debug
      - debug
`;
const addAdminer = (h: DockerHost) => editCompose(h, "\nvolumes:\n", (t) => (t.includes("adminer:") ? t : t.replace("\nvolumes:\n", `${ADMINER}\nvolumes:\n`)));
const usePortRange = (h: DockerHost) => editCompose(h, '"3006:3000"', (t) => t.replace('"3006:3000"', '"3006-3008:3000"'));
const COMPOSE_OVERRIDE = `# docker compose reads this file automatically (when you don't pass -f),
# and merges it into compose.yaml. Settings for your laptop only.
services:
  app:
    environment:
      APP_VERSION: local
`;
const configOf = (r?: ExecResult) => (r?.verb === "compose config" ? (r.extra.config as { services?: Record<string, { ports?: string[] }> } | undefined) : undefined);
const runOf = (r?: ExecResult) => (r?.verb === "compose run" ? (r.extra.run as { service?: string; code?: number; removed?: boolean } | undefined) : undefined);

const DU = "docker run --rm -v /var/lib/docker:/var/lib/docker alpine du -sh /var/lib/docker/containers/*";
const RUN_CHATTY_ROTATED = "docker run -d --name chatty --log-opt max-size=10m --log-opt max-file=3 captain/chatty:1.0";
const GB = 1024 ** 3;
const MB = 1024 ** 2;
const duOf = (h: DockerHost, name: string) => {
    const c = ct(h, name);
    return c ? (h.memo.lastDu?.sizes?.[c.id] as number | undefined) : undefined;
};
const HOTFIX_JS = `const express = require("express");
const app = express();
// HOTFIX 02:13 by on-call: skip the version lookup, it was timing out
app.get("/", (req, res) => res.send("Hello from Captain's app (hotfix)"));
app.listen(3000);
`;

const LIFECYCLE_JSON = `{
  "rules": [
    {
      "rulePriority": 1,
      "description": "Keep only the 2 newest images",
      "selection": { "tagStatus": "any", "countType": "imageCountMoreThan", "countNumber": 2 },
      "action": { "type": "expire" }
    }
  ]
}
`;
const TASKDEF_JSON = `{
  "family": "myapp",
  "requiresCompatibilities": ["FARGATE"],
  "networkMode": "awsvpc",
  "cpu": "256",
  "memory": "512",
  "executionRoleArn": "arn:aws:iam::111122223333:role/ecsTaskExecutionRole",
  "containerDefinitions": [
    {
      "name": "myapp",
      "image": "REPLACE_WITH_YOUR_IMAGE",
      "essential": true,
      "portMappings": [{ "containerPort": 3000, "protocol": "tcp" }],
      "environment": [{ "name": "APP_VERSION", "value": "ecs" }],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": { "awslogs-group": "/ecs/myapp", "awslogs-region": "us-east-1", "awslogs-stream-prefix": "myapp" }
      }
    }
  ]
}
`;
const IMMUTABLE = "aws ecr put-image-tag-mutability --repository-name myapp --image-tag-mutability IMMUTABLE";
const REGISTER = "aws ecs register-task-definition --cli-input-json file://taskdef.json";
const RUN_TASK = 'aws ecs run-task --cluster captain --task-definition myapp --launch-type FARGATE --network-configuration "awsvpcConfiguration={subnets=[subnet-0a1b2c3d],assignPublicIp=ENABLED}"';
const lastTaskId = (h: DockerHost) => h.aws.tasks[h.aws.tasks.length - 1]?.arn.split("/").pop();
const DESCRIBE = (h: DockerHost) => `aws ecs describe-tasks --cluster captain --tasks ${lastTaskId(h) ?? "<task ID>"}`;
const setTaskImage = (tag: string) => (h: DockerHost) => h.writeFile("taskdef.json", (h.files["taskdef.json"] ?? TASKDEF_JSON).replace(/"image": "[^"]*"/, `"image": "${ECR}/myapp:${tag}"`));
const tasksOf = (r?: ExecResult) => (r?.verb === "aws ecs describe-tasks" ? (r.extra.tasks as { status: string; revision: number; reason?: string }[] | undefined) : undefined);
const tdImage = (h: DockerHost) => h.aws.taskDefs.myapp?.[h.aws.taskDefs.myapp.length - 1]?.doc.containerDefinitions?.[0]?.image as string | undefined;

const LAN = "192.168.1.23";
const RUN_PUBLIC = "docker run -d --name public -p 8092:80 nginx";
const RUN_PRIVATE = "docker run -d --name private -p 127.0.0.1:8091:80 nginx";
const NGINX_CONF = `# nginx as a reverse proxy: one port in front, the app replicas behind it
server {
    listen 80;
    location / {
        proxy_pass http://app:3000;
        # Show which replica answered
        add_header X-Upstream $upstream_addr always;
    }
}
`;
const PROXY_SVC = `  proxy:
    image: nginx:alpine
    ports:
      - "8080:80"
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
    depends_on:
      - app
`;
const addProxy = (h: DockerHost) => editCompose(h, "\nvolumes:\n", (t) => (t.includes("  proxy:\n") ? t : t.replace("\nvolumes:\n", `${PROXY_SVC}\nvolumes:\n`)));
/** front: proxy and app. back: api, db and adminer. Only the app's side is reachable from the proxy. */
const addNetworks = (h: DockerHost) => {
    if (!(h.files["compose.yaml"] ?? "").includes("  proxy:\n")) addProxy(h);
    let t = h.files["compose.yaml"]!;
    if (/\nnetworks:\n/.test(t)) return;
    const nets: Record<string, string> = { proxy: "front", app: "front", api: "back", db: "back", adminer: "back" };
    for (const [svc, net] of Object.entries(nets)) t = t.replace(`\n  ${svc}:\n`, `\n  ${svc}:\n    networks:\n      - ${net}\n`);
    t = t.replace("\nvolumes:\n", "\n# Two networks: the proxy can reach the app, but not the database\nnetworks:\n  front:\n  back:\n\nvolumes:\n");
    h.writeFile("compose.yaml", t);
};
const upstreamOf = (r?: ExecResult) => (r?.tool === "curl" ? (http(r) as { headers?: Record<string, string> } | undefined)?.headers?.["X-Upstream"] : undefined);

const COMPOSE_BUILD = (stack: string) =>
    stack.replace(
        "\nvolumes:",
        `  app:
    build: .          # build the Dockerfile in this folder
    ports:
      - "3006:3000"

volumes:`
    );

export const missions: Mission[] = [
    // ================= World 1: First containers =================
    {
        id: "hello",
        world: 0,
        icon: "👋",
        title: "Hello, Docker",
        story: "Docker runs programs in containers: little boxes with everything the program needs. A container starts from an image, a packaged program. Run the classic first one.",
        goal: "Run the hello-world image.",
        hint: "docker run hello-world",
        check: (h, r) => r?.verb === "run" && h.containers.some((c) => c.imageRef.startsWith("hello-world") && c.state === "exited" && c.exitCode === 0),
        learned: "Docker didn't have the image, so it pulled it from Docker Hub, created a container, ran it, and the program printed its message and exited.",
        quiz: { question: "What is an image?", options: ["A package a container starts from", "A running program", "A screenshot"], answer: 0 },
        solve: ["docker run hello-world"],
    },
    {
        id: "psa",
        world: 0,
        icon: "👀",
        title: "Where did it go?",
        story: "docker ps lists running containers. Try it. Then add -a to see all containers, including stopped ones.",
        goal: "Run docker ps, then docker ps -a.",
        hint: (h) => (h.memo.sawPs ? "docker ps -a" : "docker ps"),
        check: (h, r) => {
            if (r?.verb === "ps" && !r.extra.all) h.memo.sawPs = true;
            return !!h.memo.sawPs && r?.verb === "ps" && !!r.extra.all;
        },
        learned: "docker ps was empty because hello-world had already finished. The container still exists with status Exited (0), and it keeps its logs until you remove it.",
        quiz: { question: "A container's program finished. The container is…", options: ["Stopped but still there", "Deleted automatically", "Still running"], answer: 0 },
        solve: ["docker ps", "docker ps -a"],
    },
    {
        id: "web",
        world: 0,
        icon: "🌐",
        title: "A web server",
        story: "Run nginx, a web server. -d runs it in the background, --name gives it a name, and -p 8080:80 connects port 8080 on your laptop to port 80 inside the container.",
        goal: "Run nginx as web with port 8080 published, then curl localhost:8080.",
        hint: (h) => (ct(h, "web") ? "curl localhost:8080" : "docker run -d --name web -p 8080:80 nginx"),
        check: (_h, r) => curlOk(r, "web"),
        learned: "Inside the container nginx listens on port 80. -p 8080:80 published it on your laptop's port 8080. Without -p, nothing outside the container can reach it.",
        quiz: { question: "In -p 8080:80, which number is the laptop's port?", options: ["8080", "80", "Both"], answer: 0 },
        solve: ["docker run -d --name web -p 8080:80 nginx", "curl localhost:8080"],
    },
    {
        id: "logs",
        world: 0,
        icon: "📜",
        title: "What happened?",
        story: "A container's output goes to its logs. That's where to look first.",
        goal: "Read the logs of web.",
        hint: "docker logs web",
        check: (_h, r) => r?.verb === "logs" && r.extra.container === "web" && r.ok,
        learned: "nginx printed its start-up lines, then one access line per request, including your curl. docker logs -f follows new lines as they come.",
        quiz: { question: "Where does a container's output go?", options: ["Its logs (docker logs)", "A file on your desktop", "Nowhere"], answer: 0 },
        solve: ["docker logs web"],
    },
    {
        id: "wrongport",
        world: 0,
        icon: "🔌",
        title: "The wrong door",
        story: "A teammate started web2 with -p 8081:8081. curl localhost:8081 fails. Find out why and fix it. Look at the PORTS column of docker ps, and remember which port nginx listens on inside.",
        goal: "Get a page from curl localhost:8081.",
        setup: (h) => {
            if (!h.imageByRef("nginx")) h.pull("nginx");
            const r = h.containers.find((c) => c.name === "web2");
            if (!r) {
                const img = h.imageByRef("nginx")!;
                h.containers.push({ id: h.hex(64), name: "web2", imageId: img.id, imageRef: "nginx", cmd: [...(img.config.Entrypoint ?? []), ...(img.config.Cmd ?? [])], state: "created", exitCode: 0, oomKilled: false, created: h.now, ports: [{ host: 8081, container: 8081 }], env: [], mounts: [], restart: "no", user: "root", workdir: "/", fs: {}, logs: [], networks: ["bridge"], ips: {}, restartCount: 0, autoRemove: false, labels: {} });
                h.start(h.containers[h.containers.length - 1]);
            }
        },
        hint: (h) => {
            const c = ct(h, "web2");
            if (c && c.ports.some((p) => p.container === 8081)) return h.memo.sawReset ? "docker rm -f web2" : "curl localhost:8081";
            if (!c) return "docker run -d --name web2 -p 8081:80 nginx";
            return "curl localhost:8081";
        },
        check: (h, r) => {
            if (http(r)?.reset) h.memo.sawReset = true;
            return curlOk(r, "web2") && http(r)?.port === 8081;
        },
        learned: '"Connection reset by peer": the port was published, but nothing inside listened on 8081. The second number must be the port the app uses inside the container.',
        quiz: { question: "nginx listens on 80 inside. Which flag is right for laptop port 8081?", options: ["-p 8081:80", "-p 80:8081", "-p 8081:8081"], answer: 0 },
        solve: ["curl localhost:8081", "docker rm -f web2", "docker run -d --name web2 -p 8081:80 nginx", "curl localhost:8081"],
    },
    {
        id: "box",
        world: 0,
        icon: "📦",
        title: "A box that stays open",
        story: "Try docker run alpine: it exits at once. Its default program is a shell, and with no terminal attached the shell has nothing to do. Give it something long to do (sleep infinity), then run commands inside it with docker exec.",
        goal: "Run alpine as box with sleep infinity, then read /etc/os-release inside it.",
        hint: (h) => (isRunning(h, "box") ? "docker exec box cat /etc/os-release" : ct(h, "box") ? "docker rm -f box" : "docker run -d --name box alpine sleep infinity"),
        check: (_h, r) => execOf(r)?.container === "box" && execOf(r)?.read === "/etc/os-release" && !!execOf(r)?.readOk,
        learned: "A container lives exactly as long as its main program. docker exec runs an extra command inside a running container. This box runs Alpine Linux, whatever your laptop runs.",
        quiz: { question: "Why does docker run alpine exit right away?", options: ["Its shell has nothing to read without a terminal", "Alpine is broken", "It needs -p"], answer: 0 },
        solve: ["docker run -d --name box alpine sleep infinity", "docker exec box cat /etc/os-release"],
    },
    {
        id: "cleanup1",
        world: 0,
        icon: "🧹",
        title: "Tidy up",
        story: "Stopped containers pile up. Stop the running ones and remove web, web2 and box. docker rm refuses to remove a running container unless you add -f.",
        goal: "Remove web, web2 and box.",
        hint: (h) => {
            const c = nextToRemove(h, ["web", "web2", "box"]);
            if (!c) return "docker ps -a";
            return c.state === "running" ? `docker stop ${c.name}` : `docker rm ${c.name}`;
        },
        check: (h) => !["web", "web2", "box"].some((n) => ct(h, n)),
        learned: "stop sends the program a signal to shut down, rm deletes the container. docker rm -f does both. docker container prune removes every stopped container.",
        quiz: { question: "docker rm on a running container…", options: ["Fails unless you add -f", "Stops it first", "Restarts it"], answer: 0 },
        solve: ["docker stop web web2 box", "docker rm web web2 box"],
    },

    // ================= World 2: Images =================
    {
        id: "tags",
        world: 1,
        icon: "🏷",
        title: "Tags",
        story: 'An image name has a tag after the colon: nginx:1.27. No tag means "latest", which just points at the newest release and moves over time. Pull a fixed version and list your images.',
        goal: "Pull nginx:1.27, then run docker images.",
        hint: (h) => (h.imageByRef("nginx:1.27") ? "docker images" : "docker pull nginx:1.27"),
        check: (h, r) => !!h.imageByRef("nginx:1.27") && r?.verb === "images",
        learned: "nginx:1.27 and nginx:latest show the same IMAGE ID: they're two labels for one image. Every layer already existed, so nothing new was downloaded. Pin versions like 1.27 in real projects.",
        quiz: { question: "Why pin nginx:1.27 instead of nginx:latest?", options: ["latest changes when a new version comes out", "1.27 is smaller", "latest is not allowed"], answer: 0 },
        solve: ["docker pull nginx:1.27", "docker images"],
    },
    {
        id: "layers",
        world: 1,
        icon: "🥞",
        title: "Layers",
        story: "An image is a stack of read-only layers, one per build step. Images can share layers, so they're downloaded and stored once.",
        goal: "Show the layers of nginx.",
        hint: "docker image history nginx",
        check: (_h, r) => r?.verb === "history" && !!r.ok,
        learned: "The bottom layer is the Debian base system (about 75MB). Above it come the nginx install and a few small files. A container adds one thin writable layer on top.",
        quiz: { question: "Two images share the same base layer. On disk it's stored…", options: ["Once", "Twice", "Never"], answer: 0 },
        solve: ["docker image history nginx"],
    },
    {
        id: "alpine",
        world: 1,
        icon: "🪶",
        title: "Small images",
        story: "nginx also comes in an alpine flavour, built on the tiny Alpine Linux. Pull it and compare the sizes.",
        goal: "Pull nginx:alpine and list the nginx images.",
        hint: (h) => (h.imageByRef("nginx:alpine") ? "docker images nginx" : "docker pull nginx:alpine"),
        check: (h, r) => !!h.imageByRef("nginx:alpine") && r?.verb === "images",
        learned: "About 46MB instead of 187MB, for the same web server. And the alpine base layer said \"Already exists\": you pulled alpine before. Smaller images download faster and contain less to attack.",
        quiz: { question: "Why prefer small base images?", options: ["Faster downloads and fewer things to attack", "They run more containers", "Docker requires it"], answer: 0 },
        solve: ["docker pull nginx:alpine", "docker images nginx"],
    },
    {
        id: "rmi",
        world: 1,
        icon: "🗑",
        title: "Remove an image",
        story: "You no longer need hello-world. Try docker rmi hello-world and read the error carefully.",
        goal: "Remove the hello-world image.",
        hint: (h) => {
            const user = h.containers.find((c) => c.imageRef.startsWith("hello-world"));
            return user ? (h.memo.sawRmiConflict ? `docker rm ${user.name}` : "docker rmi hello-world") : "docker rmi hello-world";
        },
        check: (h, r) => {
            if (r?.verb === "rmi" && !r.ok) h.memo.sawRmiConflict = true;
            return !h.imageByRef("hello-world");
        },
        learned: "A stopped container still uses its image, so Docker refused. Remove the container first (or use rmi -f, which leaves the container with a missing image).",
        quiz: { question: "docker rmi fails: a stopped container uses the image. Fix?", options: ["Remove the container first", "Restart Docker", "Pull it again"], answer: 0 },
        solve: ["docker rmi hello-world", (h) => `docker rm ${h.containers.filter((c) => c.imageRef.startsWith("hello-world")).map((c) => c.name).join(" ")}`, "docker rmi hello-world"],
    },
    {
        id: "df",
        world: 1,
        icon: "💽",
        title: "Where's my disk space?",
        story: "Images, containers, volumes and the build cache all take disk space. docker system df shows how much. Then remove every stopped container in one go.",
        goal: "Run docker system df, then docker container prune -f.",
        hint: (h) => (h.memo.sawDf ? "docker container prune -f" : "docker system df"),
        check: (h, r) => {
            if (r?.verb === "system-df") h.memo.sawDf = true;
            return !!h.memo.sawDf && !h.containers.some((c) => c.state === "exited" || c.state === "created");
        },
        learned: "prune commands clean up in bulk: container prune (stopped containers), image prune (dangling images, -a for all unused), volume prune, system prune (most of it). -f skips the question.",
        quiz: { question: "docker container prune removes…", options: ["All stopped containers", "All images", "Running containers"], answer: 0 },
        solve: ["docker system df", "docker container prune -f"],
    },

    // ================= World 3: Dockerfile =================
    {
        id: "build",
        world: 2,
        icon: "🧱",
        title: "Your first image",
        story:
            "The Files tab has a small Node.js app (server.js, package.json) and a Dockerfile: the recipe for an image. Read it line by line, then build it. The . at the end means: use this folder as the build context.",
        goal: "Build the image myapp:1.0.",
        hint: "docker build -t myapp:1.0 .",
        check: (h) => !!h.imageByRef("myapp:1.0"),
        learned: "Each instruction made a layer on top of node:20-alpine. Look at the build output: transferring context was 182MB, because your node_modules folder went along. Remember that.",
        quiz: { question: "What does the . in docker build -t myapp:1.0 . mean?", options: ["Use this folder as the build context", "Build everything", "Tag it as latest"], answer: 0 },
        files: { "server.js": SERVER_JS, "package.json": PACKAGE_JSON, Dockerfile: DOCKERFILE },
        bulk: { node_modules: NODE_MODULES },
        solve: ["docker build -t myapp:1.0 ."],
    },
    {
        id: "runapp",
        world: 2,
        icon: "🚀",
        title: "Run your image",
        story: "Your image works like any other. The app listens on port 3000.",
        goal: "Run myapp:1.0 as app with port 3000 published, then curl it.",
        hint: (h) => (ct(h, "app") ? "curl localhost:3000" : "docker run -d --name app -p 3000:3000 myapp:1.0"),
        check: (_h, r) => curlOk(r, "app"),
        learned: "Your code, its packages and Node.js now ship as one image. It runs the same on a teammate's laptop, a CI server or a cluster.",
        quiz: { question: "Your image runs on a teammate's laptop. What do they need installed?", options: ["Only Docker", "Node.js and npm", "Your node_modules folder"], answer: 0 },
        solve: ["docker run -d --name app -p 3000:3000 myapp:1.0", "curl localhost:3000"],
    },
    {
        id: "cache",
        world: 2,
        icon: "⏳",
        title: "Why so slow?",
        story: "Change v1 to v2 in server.js, save, and build myapp:1.1. Watch which steps say CACHED and which run again.",
        goal: "Change server.js and build myapp:1.1.",
        hint: (h) => (/v1/.test(h.files["server.js"] ?? "") ? 'In server.js change "v1" to "v2", Save, then build: docker build -t myapp:1.1 .' : "docker build -t myapp:1.1 ."),
        fix: { label: "✏️ Change server.js for me", file: "server.js", apply: (h) => h.writeFile("server.js", (h.files["server.js"] ?? SERVER_JS).replace("v1", "v2")) },
        check: (h) => !!h.imageByRef("myapp:1.1") && !/v1/.test(h.files["server.js"] ?? ""),
        learned: "A one-line change re-ran npm install. When a layer changes, every layer after it is rebuilt, and COPY . . changes whenever any file changes.",
        quiz: { question: "A layer changes. What happens to the layers after it?", options: ["They're rebuilt", "They stay cached", "They're deleted"], answer: 0 },
        solve: [(h) => void h.writeFile("server.js", h.files["server.js"].replace("v1", "v2")), "docker build -t myapp:1.1 ."],
    },
    {
        id: "order",
        world: 2,
        icon: "🔀",
        title: "Order matters",
        story:
            "Copy package.json first and install, then copy the rest. The npm install layer then only rebuilds when package.json changes. Reorder the Dockerfile, build, change server.js again (v2 to v3) and build once more.",
        goal: "Make a code change rebuild without running npm install again.",
        hint: (h) => {
            if (!dfReordered(h)) return "In the Dockerfile, put COPY package.json . and RUN npm install before COPY . . (or use the button below), Save.";
            if (!h.memo.lastBuild?.ranLabels?.some((l: string) => l.startsWith("COPY package.json"))) return "docker build -t myapp:1.2 .";
            return /v2/.test(h.files["server.js"] ?? "") ? 'Change "v2" to "v3" in server.js, Save, then: docker build -t myapp:1.3 .' : "docker build -t myapp:1.3 .";
        },
        fix: { label: "✏️ Reorder the Dockerfile for me", file: "Dockerfile", apply: (h) => h.writeFile("Dockerfile", DOCKERFILE_ORDERED) },
        check: (h) => dfReordered(h) && !!h.memo.lastBuild?.cachedLabels?.includes("RUN npm install") && !!h.memo.lastBuild?.ranLabels?.some((l: string) => l.startsWith("COPY . .")),
        learned: "npm install was CACHED and only COPY . . ran. Put the steps that change least at the top and the code at the bottom.",
        quiz: { question: "Which should come first in a Dockerfile?", options: ["Things that rarely change, like installing packages", "Copying all the code", "CMD"], answer: 0 },
        solve: [(h) => void h.writeFile("Dockerfile", DOCKERFILE_ORDERED), "docker build -t myapp:1.2 .", (h) => void h.writeFile("server.js", h.files["server.js"].replace("v2", "v3")), "docker build -t myapp:1.3 ."],
    },
    {
        id: "ignore",
        world: 2,
        icon: "🙈",
        title: ".dockerignore",
        story:
            "Every build sends the whole folder to Docker: 182MB, mostly node_modules from your laptop, which the image installs itself anyway. A .dockerignore file lists what to leave out, like .gitignore.",
        goal: "Create .dockerignore with node_modules in it, and build again.",
        hint: (h) => (/node_modules/.test(h.files[".dockerignore"] ?? "") ? "docker build -t myapp:1.4 ." : 'Type .dockerignore in the Files tab box and press ＋, write node_modules, Save. Then: docker build -t myapp:1.4 .'),
        fix: { label: "✏️ Create .dockerignore for me", file: ".dockerignore", apply: (h) => h.writeFile(".dockerignore", "node_modules\nnpm-debug.log\n.git\n") },
        check: (h) => /node_modules/.test(h.files[".dockerignore"] ?? "") && (h.memo.lastBuild?.contextBytes ?? Infinity) < 100 * 1024,
        learned: "The context went from 182MB to under 1kB. Builds are faster, and your laptop's node_modules (built for macOS or Windows) can't sneak into a Linux image.",
        quiz: { question: "What does .dockerignore change?", options: ["What is sent as the build context", "Which images to delete", "Which ports to open"], answer: 0 },
        solve: [(h) => void h.writeFile(".dockerignore", "node_modules\n"), "docker build -t myapp:1.4 ."],
    },
    {
        id: "nonroot",
        world: 2,
        icon: "👤",
        title: "Don't run as root",
        story: "Run docker exec app whoami: your app runs as root. If someone breaks into it, they're root in the container. Add a normal user to the Dockerfile and switch to it with USER.",
        goal: "Build myapp:2.0 with a non-root USER, run it as app2 on port 3001, and check whoami.",
        hint: (h) => {
            if (!/^\s*USER\s+(?!root)\w+/m.test(h.files.Dockerfile ?? "")) return "Add RUN addgroup -S app && adduser -S app -G app and USER app to the Dockerfile (or use the button below), Save.";
            if (!h.imageByRef("myapp:2.0")) return "docker build -t myapp:2.0 .";
            if (!ct(h, "app2")) return "docker run -d --name app2 -p 3001:3000 myapp:2.0";
            return "docker exec app2 whoami";
        },
        fix: { label: "✏️ Add a USER for me", file: "Dockerfile", apply: (h) => h.writeFile("Dockerfile", DOCKERFILE_USER) },
        check: (h, r) => execOf(r)?.container === "app2" && !!execOf(r)?.whoami && execOf(r)!.whoami !== "root" && !!h.imageByRef("myapp:2.0")?.config.User,
        learned: "The app now runs as the user app. Many companies reject images that run as root. Try apk add curl inside app2: Permission denied.",
        quiz: { question: "Why run containers as a non-root user?", options: ["Less damage if the app is attacked", "It's faster", "Docker needs it for ports"], answer: 0 },
        solve: [(h) => void h.writeFile("Dockerfile", DOCKERFILE_USER), "docker build -t myapp:2.0 .", "docker run -d --name app2 -p 3001:3000 myapp:2.0", "docker exec app2 whoami"],
    },
    {
        id: "multistage",
        world: 2,
        icon: "🪜",
        title: "Multi-stage builds",
        story:
            "A website needs Node.js to build but only nginx to serve. Dockerfile.web has two stages: build with node, then copy only the built files into nginx:alpine. Build it with -f Dockerfile.web.",
        goal: "Build site:1.0 from Dockerfile.web, run it as site on port 8090, and curl it.",
        hint: (h) => {
            if (!h.imageByRef("site:1.0")) return "docker build -f Dockerfile.web -t site:1.0 .";
            if (!ct(h, "site")) return "docker run -d --name site -p 8090:80 site:1.0";
            return "curl localhost:8090";
        },
        check: (h, r) => curlOk(r, "site") && (h.imageByRef("site:1.0") ? h.imageSize(h.imageByRef("site:1.0")!) < 80 * 1024 * 1024 : false),
        learned: "Compare docker images: site is about 46MB, while myapp (Node.js inside) is about 145MB. Build tools stay in the first stage and never ship.",
        quiz: { question: "What ends up in the final image of a multi-stage build?", options: ["Only the last stage", "Every stage", "Only the first stage"], answer: 0 },
        files: { "Dockerfile.web": DOCKERFILE_WEB, "src/index.html": SITE_SRC },
        solve: ["docker build -f Dockerfile.web -t site:1.0 .", "docker run -d --name site -p 8090:80 site:1.0", "curl localhost:8090"],
    },

    // ================= World 4: Data =================
    {
        id: "pgfail",
        world: 3,
        icon: "🐘",
        title: "A database that won't start",
        story: "Time for a database. Run postgres:16 in the background, then check on it.",
        goal: "Run postgres:16 as db, then find out from its logs why it stopped.",
        hint: (h) => (ct(h, "db") ? "docker logs db" : "docker run -d --name db postgres:16"),
        check: (h, r) => r?.verb === "logs" && r.extra.container === "db" && ct(h, "db")?.state === "exited" && ct(h, "db")?.exitCode === 1,
        learned: "Postgres refuses to start without a superuser password. Settings like this are passed as environment variables with -e.",
        quiz: { question: "How do you pass a setting like a password to a container?", options: ["-e NAME=value", "-p NAME=value", "Edit the image"], answer: 0 },
        solve: ["docker run -d --name db postgres:16", "docker logs db"],
    },
    {
        id: "pgrun",
        world: 3,
        icon: "📝",
        title: "Store some data",
        story: "Remove the failed db and run it again with a password. Then create a table and add two notes with psql, the Postgres client inside the container.",
        goal: "Run db with POSTGRES_PASSWORD, then create a notes table with two rows.",
        hint: (h) => {
            const c = ct(h, "db");
            if (c && c.state !== "running") return "docker rm db";
            if (!c) return PG;
            return SQL_SETUP;
        },
        check: (h, r) => execOf(r)?.container === "db" && !!execOf(r)?.sql?.ok && h.memo.sqlInsert?.container === "db",
        learned: "The database is running and has data. But where does that data live? Inside the container's writable layer…",
        quiz: { question: "Why did docker run need -e POSTGRES_PASSWORD?", options: ["The image reads its settings from environment variables", "To publish a port", "To name the container"], answer: 0 },
        solve: ["docker rm db", PG, { waitFor: (h) => h.now - (ct(h, "db")?.startedAt ?? 0) >= 2 }, SQL_SETUP],
    },
    {
        id: "lost",
        world: 3,
        icon: "😱",
        title: "Gone",
        story: "Containers are meant to be replaced, for example to upgrade. Remove db and run a fresh one the same way. Then look for your notes.",
        goal: "Replace db and SELECT the notes again.",
        hint: (h) => {
            const c = ct(h, "db");
            if (c && c.id === h.memo.sqlInsert?.id) return "docker rm -f db";
            if (!c) return PG;
            return SQL_SELECT;
        },
        check: (h, r) => execOf(r)?.container === "db" && execOf(r)?.sql?.ok === false && execOf(r)?.sql?.table === "notes" && execOf(r)?.containerId !== h.memo.sqlInsert?.id,
        learned: '"relation notes does not exist". The data lived in the old container\'s writable layer and was deleted with it. Anything you want to keep must live outside the container.',
        quiz: { question: "You remove a container without a volume. Its data is…", options: ["Deleted with it", "Kept in the image", "Moved to a volume"], answer: 0 },
        solve: ["docker rm -f db", PG, { waitFor: (h) => h.now - (ct(h, "db")?.startedAt ?? 0) >= 2 }, SQL_SELECT],
    },
    {
        id: "volume",
        world: 3,
        icon: "💾",
        title: "Volumes",
        story:
            "A named volume is storage that Docker manages and that outlives containers. Mount one at Postgres's data folder with -v pgdata:/var/lib/postgresql/data. Add notes, replace the container, and check again.",
        goal: "With the pgdata volume: add notes, replace db, and SELECT them back.",
        hint: (h) => {
            const c = ct(h, "db");
            const hasVol = !!c?.mounts.some((m) => m.source === "pgdata");
            if (c && !hasVol) return "docker rm -f db";
            if (!c) return PG_VOL;
            if (h.memo.sqlInsert?.id === c.id) return "docker rm -f db";
            return volumeHasNotes(h) ? SQL_SELECT : SQL_SETUP;
        },
        check: (h, r) => {
            const c = ct(h, "db");
            return execOf(r)?.container === "db" && !!execOf(r)?.sql?.ok && (execOf(r)?.sql?.rows ?? 0) > 0 && execOf(r)?.sql?.table === "notes" && !!c?.mounts.some((m) => m.source === "pgdata") && h.memo.sqlInsert?.id !== c?.id;
        },
        learned: 'The notes survived. The logs say "Skipping initialization": the new container found the old data on the volume. docker volume ls lists volumes, and they stay until you remove them.',
        quiz: { question: "Where should a database container keep its data?", options: ["On a volume", "In the image", "In its writable layer"], answer: 0 },
        solve: ["docker rm -f db", PG_VOL, { waitFor: (h) => h.now - (ct(h, "db")?.startedAt ?? 0) >= 2 }, SQL_SETUP, "docker rm -f db", PG_VOL, { waitFor: (h) => h.now - (ct(h, "db")?.startedAt ?? 0) >= 2 }, SQL_SELECT],
    },
    {
        id: "bind",
        world: 3,
        icon: "📁",
        title: "Live edits with a bind mount",
        story:
            "A bind mount shares a folder from your laptop with a container. site/index.html is in the Files tab. Serve it with nginx, then edit the page and curl again: no rebuild needed. :ro makes it read-only inside the container.",
        goal: "Run nginx as homepage with ./site mounted, curl it, edit index.html, and see the change.",
        hint: (h) => {
            if (!ct(h, "homepage")) return "docker run -d --name homepage -p 8082:80 -v ./site:/usr/share/nginx/html:ro nginx";
            return h.files["site/index.html"] === HOMEPAGE ? "Edit site/index.html in the Files tab (change the heading), Save, then: curl localhost:8082" : "curl localhost:8082";
        },
        fix: { label: "✏️ Edit the page for me", file: "site/index.html", apply: (h) => h.writeFile("site/index.html", "<h1>Edited on my laptop!</h1>\n") },
        check: (h, r) => curlOk(r, "homepage") && h.files["site/index.html"] !== HOMEPAGE && (http(r)?.body ?? "") === (h.files["site/index.html"] ?? "").replace(/\n$/, ""),
        learned: "nginx served the file straight from your laptop, so your edit showed up at once. Bind mounts are great while developing. For data that only containers need, use volumes.",
        quiz: { question: "Bind mount or volume for live-editing code?", options: ["Bind mount", "Volume", "Neither"], answer: 0 },
        files: { "site/index.html": HOMEPAGE },
        solve: ["docker run -d --name homepage -p 8082:80 -v ./site:/usr/share/nginx/html:ro nginx", "curl localhost:8082", (h) => void h.writeFile("site/index.html", "<h1>Edited on my laptop!</h1>\n"), "curl localhost:8082"],
    },
    {
        id: "backup",
        world: 3,
        icon: "🗄",
        title: "Back up a volume",
        story:
            "Volumes live inside Docker, so how do you back one up? Run a throwaway alpine container that mounts the volume and your laptop's ./backup folder, and tars one into the other. --rm deletes the container when it's done.",
        goal: "Create backup/pgdata.tgz from the pgdata volume.",
        hint: "docker run --rm -v pgdata:/data -v ./backup:/backup alpine tar czf /backup/pgdata.tgz /data",
        check: (h) => h.files["backup/pgdata.tgz"] !== undefined,
        learned: "backup/pgdata.tgz is on your laptop now (see the Files tab). The same trick works the other way round to restore it: tar xzf into a new volume. Next: connecting containers.",
        quiz: { question: "What did --rm do?", options: ["Removed the container after it finished", "Removed the volume", "Removed the image"], answer: 0 },
        solve: ["docker run --rm -v pgdata:/data -v ./backup:/backup alpine tar czf /backup/pgdata.tgz /data"],
    },
    // ================= World 5: Networking =================
    {
        id: "cleanslate",
        world: 4,
        icon: "🧼",
        title: "A clean slate",
        story: "New world, new apps. Remove every container you have, running or not. docker ps -a shows their names. docker rm -f removes several at once.",
        goal: "Remove all containers.",
        hint: (h) => (h.containers.length ? `docker rm -f ${h.containers.map((c) => c.name).join(" ")}` : "docker ps -a"),
        check: (h) => h.containers.length === 0,
        learned: "Containers are cheap to throw away and recreate. Your images and volumes are still there: docker images, docker volume ls.",
        quiz: { question: "You removed every container. Your pgdata volume is…", options: ["Still there", "Deleted too", "Moved into an image"], answer: 0 },
        solve: [(h) => (h.containers.length ? `docker rm -f ${h.containers.map((c) => c.name).join(" ")}` : "docker ps -a")],
    },
    {
        id: "nodns",
        world: 4,
        icon: "📞",
        title: "Who's there?",
        story:
            "Start nginx as web and an alpine box called client, without -p. Can client reach web by name? Try it, then find web's IP address with docker inspect and try the IP.",
        goal: "From client, fail to reach http://web, then reach web by its IP.",
        hint: (h) => {
            if (!isRunning(h, "web")) return "docker run -d --name web nginx";
            if (!isRunning(h, "client")) return "docker run -d --name client alpine sleep infinity";
            if (!h.memo.dnsFail) return "docker exec client wget -qO- http://web";
            return `docker inspect -f '{{.NetworkSettings.IPAddress}}' web    then: docker exec client wget -qO- http://${ct(h, "web")?.ips.bridge ?? "<ip>"}`;
        },
        check: (h, r) => {
            const e = r?.extra?.http as { status: number; host?: string; target?: string } | undefined;
            if (r?.verb === "exec" && e?.host === "web" && e.status === 0) h.memo.dnsFail = true;
            return !!h.memo.dnsFail && r?.verb === "exec" && e?.status === 200 && e.target === "web" && /^\d+\.\d+\.\d+\.\d+$/.test(e.host ?? "");
        },
        learned: '"bad address": the default bridge network has no DNS for container names. IPs work, but they change every time a container restarts. You want names.',
        quiz: { question: "On the default bridge network, containers can reach each other…", options: ["Only by IP address", "By name", "Not at all"], answer: 0 },
        solve: ["docker run -d --name web nginx", "docker run -d --name client alpine sleep infinity", "docker exec client wget -qO- http://web", (h) => `docker exec client wget -qO- http://${ct(h, "web")!.ips.bridge}`],
    },
    {
        id: "usernet",
        world: 4,
        icon: "🕸",
        title: "Your own network",
        story: "A network you create gets built-in DNS: containers on it find each other by name. Create shopnet and connect both containers to it.",
        goal: "Create shopnet, connect web and client, and reach http://web by name.",
        hint: (h) => {
            if (!h.networks.some((n) => n.name === "shopnet")) return "docker network create shopnet";
            if (!ct(h, "web")?.networks.includes("shopnet")) return "docker network connect shopnet web";
            if (!ct(h, "client")?.networks.includes("shopnet")) return "docker network connect shopnet client";
            return "docker exec client wget -qO- http://web";
        },
        check: (_h, r) => {
            const e = r?.extra?.http as { status: number; host?: string; target?: string } | undefined;
            return r?.verb === "exec" && e?.status === 200 && e.host === "web" && e.target === "web";
        },
        learned: "Same two containers, now on shopnet, and the name works. In real projects you'd start them with --network shopnet from the beginning.",
        quiz: { question: "Which networks give containers DNS by name?", options: ["Networks you create", "The default bridge", "None"], answer: 0 },
        solve: ["docker network create shopnet", "docker network connect shopnet web", "docker network connect shopnet client", "docker exec client wget -qO- http://web"],
    },
    {
        id: "appdb",
        world: 4,
        icon: "🔗",
        title: "App, meet database",
        story:
            "captain/notes-api reads notes from Postgres. It finds the database through the environment variables DB_HOST and DB_PASSWORD. Run Postgres as db on shopnet, then the API on shopnet with laptop port 3002.",
        goal: "Run db and api on shopnet, and get a connected reply from curl localhost:3002.",
        hint: (h) => {
            if (!onNet(h, "db", "shopnet")) return ct(h, "db") ? "docker rm -f db" : "docker run -d --name db --network shopnet -e POSTGRES_PASSWORD=secret postgres:16";
            if (ct(h, "api") && !isRunning(h, "api")) return "docker logs api    (then docker rm api and run it again)";
            if (!ct(h, "api")) return API_RUN;
            return "curl localhost:3002";
        },
        check: (_h, r) => curlOk(r, "api"),
        learned: "The API reached Postgres by the name db. Note that db has no -p: only containers on shopnet can reach it. Only publish the ports people outside should use.",
        quiz: { question: "Does the database need -p for the API to reach it on the same network?", options: ["No", "Yes", "Only for Postgres"], answer: 0 },
        solve: ["docker run -d --name db --network shopnet -e POSTGRES_PASSWORD=secret postgres:16", { waitFor: (h) => h.now - (ct(h, "db")?.startedAt ?? 0) >= 4 }, API_RUN, "curl localhost:3002"],
    },
    {
        id: "netinspect",
        world: 4,
        icon: "🔍",
        title: "Who's on the network?",
        story: "docker network inspect lists every container on a network with its IP. Look at shopnet.",
        goal: "Inspect the shopnet network.",
        hint: "docker network inspect shopnet",
        check: (_h, r) => r?.verb === "network-inspect" && !!r.ok,
        learned: "web, client, db and api are all on shopnet with their own IPs. Use one network per app (shop, billing…), so apps can only reach the containers they should.",
        quiz: { question: "Why give each app its own network?", options: ["Containers only reach what they should", "It's faster", "Docker needs it"], answer: 0 },
        solve: ["docker network inspect shopnet"],
    },

    // ================= World 6: Compose =================
    {
        id: "compose1",
        world: 5,
        icon: "🎼",
        title: "One file, one command",
        story: "Typing long docker run commands gets old. compose.yaml (in Files) describes the containers instead. docker compose up -d starts everything in it.",
        goal: "Start compose.yaml with docker compose up -d, then curl localhost:8088.",
        hint: (h) => (ct(h, "project-web-1") ? "curl localhost:8088" : "docker compose up -d"),
        check: (_h, r) => curlOk(r, "project-web-1"),
        learned: "compose created a network called project_default and a container called project-web-1 (project = this folder's name). The file can live in Git next to your code.",
        quiz: { question: "What does docker compose up -d read?", options: ["compose.yaml in this folder", "Every Dockerfile", "~/.docker/config.json"], answer: 0 },
        files: { "compose.yaml": COMPOSE_WEB },
        solve: ["docker compose up -d", "curl localhost:8088"],
    },
    {
        id: "race",
        world: 5,
        icon: "🏁",
        title: "A startup race",
        story:
            "compose.yaml now describes the notes API and its database. Bring it up and check docker compose ps -a. Something exited. Read its logs. depends_on: db only waits until db has started, not until it's ready.",
        goal: "Start the stack, then read the logs of the service that exited.",
        setup: (h) => {
            for (const c of h.containers.filter((x) => x.labels["com.docker.compose.project"])) h.remove(c);
            h.writeFile("compose.yaml", COMPOSE_STACK);
        },
        hint: (h) => (ct(h, "project-api-1") ? "docker compose logs api" : "docker compose up -d"),
        check: (h, r) => r?.verb === "compose logs" && ct(h, "project-api-1")?.state === "exited" && ct(h, "project-api-1")?.exitCode === 1,
        learned: '"ECONNREFUSED": the API started while Postgres was still starting up, couldn\'t connect, and exited. Started isn\'t the same as ready.',
        quiz: { question: "depends_on: [db] waits until db is…", options: ["Started", "Ready to accept connections", "Healthy"], answer: 0 },
        solve: ["docker compose up -d", "docker compose logs api"],
    },
    {
        id: "healthy",
        world: 5,
        icon: "❤️",
        title: "Wait until healthy",
        story: "Give db a health check (pg_isready) and make api wait for condition: service_healthy. Then run up -d again: compose recreates what changed.",
        goal: "Add the health check, bring the stack up, and curl localhost:3005.",
        hint: (h) => (/service_healthy/.test(h.files["compose.yaml"] ?? "") ? (isRunning(h, "project-api-1") ? "curl localhost:3005" : "docker compose up -d") : "Add a healthcheck to db and condition: service_healthy to api's depends_on (or use the button below), Save. Then: docker compose up -d"),
        fix: { label: "✏️ Add the health check for me", file: "compose.yaml", apply: (h) => h.writeFile("compose.yaml", COMPOSE_HEALTHY) },
        check: (_h, r) => curlOk(r, "project-api-1"),
        learned: "compose waited (Waiting… Healthy) before starting the API. docker compose ps now shows db as (healthy). A restart policy (restart: on-failure) is another safety net.",
        quiz: { question: "condition: service_healthy needs…", options: ["A healthcheck on the other service", "A volume", "A published port"], answer: 0 },
        solve: [(h) => void h.writeFile("compose.yaml", COMPOSE_HEALTHY), "docker compose up -d", "curl localhost:3005"],
    },
    {
        id: "keep",
        world: 5,
        icon: "📌",
        title: "down, then up again",
        story: "Add two notes with docker compose exec, then take the whole stack down and bring it up again. compose.yaml declares the pgdata volume.",
        goal: "Add notes, run down and up -d, and see the notes still counted by curl localhost:3005.",
        hint: (h) => {
            if (!h.memo.keepInserted) return `docker compose exec db psql -U postgres -c "INSERT INTO notes VALUES ('pack bags'), ('book hotel')"`;
            if (!h.memo.keepDown) return "docker compose down";
            if (!isRunning(h, "project-api-1")) return "docker compose up -d";
            return "curl localhost:3005";
        },
        check: (h, r) => {
            if (r?.verb === "compose exec" && (r.extra.sql as { ok?: boolean } | undefined)?.ok) h.memo.keepInserted = true;
            if (h.memo.keepInserted && r?.verb === "compose down" && !r.extra.volumesRemoved) h.memo.keepDown = true;
            return !!h.memo.keepDown && curlOk(r, "project-api-1") && (notesFrom(r) ?? 0) >= 2;
        },
        learned: "down removed the containers and the network, but kept the volume, so the notes survived. docker compose down -v also deletes the volumes: use it only when you want a fresh database.",
        quiz: { question: "docker compose down -v also removes…", options: ["The named volumes", "The images", "compose.yaml"], answer: 0 },
        solve: [`docker compose exec db psql -U postgres -c "INSERT INTO notes VALUES ('pack bags'), ('book hotel')"`, "docker compose down", "docker compose up -d", "curl localhost:3005"],
    },
    {
        id: "composebuild",
        world: 5,
        icon: "🏗",
        title: "Build with compose",
        story:
            "A service can be built from your own Dockerfile with build: . instead of image:. Add the app service, then up -d --build. Change the message in server.js and run up -d --build again to ship the change.",
        goal: "Run your app through compose on port 3006, change server.js, rebuild, and see the new message.",
        hint: (h) => {
            if (!/build:\s*\./.test(h.files["compose.yaml"] ?? "")) return "Add an app service with build: . and ports 3006:3000 (or use the button below), Save. Then: docker compose up -d --build";
            if (!ct(h, "project-app-1")) return "docker compose up -d --build";
            if ((h.memo.composeBuilds ?? 0) < 2) return 'Change the message in server.js (e.g. "v3" → "v4"), Save, then: docker compose up -d --build';
            return "curl localhost:3006";
        },
        fix: { label: "✏️ Add the app service for me", file: "compose.yaml", apply: (h) => h.writeFile("compose.yaml", COMPOSE_BUILD(h.files["compose.yaml"] ?? COMPOSE_HEALTHY)) },
        check: (h, r) => {
            const msg = /res\.send\(\s*["'`](.+?)["'`]/.exec(h.files["server.js"] ?? "")?.[1];
            return curlOk(r, "project-app-1") && (h.memo.composeBuilds ?? 0) >= 2 && !!msg && (http(r)?.body ?? "").includes(msg);
        },
        learned: "--build rebuilt the image and compose recreated only the app container: db and api kept running. This edit → build → run loop is how most teams develop.",
        quiz: { question: "You changed server.js. Which command ships it in compose?", options: ["docker compose up -d --build", "docker compose restart", "docker compose ps"], answer: 0 },
        solve: [
            (h) => void h.writeFile("compose.yaml", COMPOSE_BUILD(h.files["compose.yaml"] ?? COMPOSE_HEALTHY)),
            "docker compose up -d --build",
            (h) => void h.writeFile("server.js", (h.files["server.js"] ?? SERVER_JS).replace(/v\d+/, "v9")),
            "docker compose up -d --build",
            "curl localhost:3006",
        ],
    },

    // ================= World 7: Debug & ops =================
    {
        id: "exitcode",
        world: 6,
        icon: "🔢",
        title: "Exit codes",
        story: "When a container stops, its exit code tells you how: 0 is success, anything else is an error (137 means it was killed). Run a job that fails, then read its exit code.",
        goal: 'Run alpine as job with sh -c "echo working; exit 3", then show its exit code with docker inspect.',
        hint: (h) => (ct(h, "job") ? "docker inspect -f '{{.State.ExitCode}}' job" : 'docker run --name job alpine sh -c "echo working; exit 3"'),
        check: (h, r) => ct(h, "job")?.exitCode === 3 && inspectOut(r) === "3",
        learned: "docker ps -a shows Exited (3), and inspect -f picks one field out of the JSON. Scripts and CI use exit codes to decide whether a step failed.",
        quiz: { question: "A container shows Exited (0). That means…", options: ["Its program finished successfully", "It crashed", "It was killed"], answer: 0 },
        solve: ['docker run --name job alpine sh -c "echo working; exit 3"', "docker inspect -f '{{.State.ExitCode}}' job"],
    },
    {
        id: "restartloop",
        world: 6,
        icon: "🔁",
        title: "Crash loop",
        story: "--restart on-failure brings a container back when it exits with an error. Point the notes API at a database that doesn't exist and watch docker ps.",
        goal: "Run flaky with --restart on-failure, check its RestartCount, then remove it.",
        hint: (h) => {
            if (!ct(h, "flaky")) return h.memo.sawRestarts ? "docker ps -a" : "docker run -d --name flaky --restart on-failure -e DB_HOST=nowhere captain/notes-api:1.0";
            if (!h.memo.sawRestarts) return "docker inspect -f '{{.RestartCount}}' flaky";
            return "docker rm -f flaky";
        },
        check: (h, r) => {
            if (inspectOut(r) !== undefined && Number(inspectOut(r)) >= 2 && r!.raw.includes("flaky")) h.memo.sawRestarts = true;
            return !!h.memo.sawRestarts && !ct(h, "flaky");
        },
        learned: "Restarting (1), again and again, waiting longer each time. A restart policy helps with short hiccups, but it can't fix a wrong setting. The logs tell you why.",
        quiz: { question: "A container keeps restarting. First thing to check?", options: ["docker logs", "docker images", "docker network ls"], answer: 0 },
        solve: ["docker run -d --name flaky --restart on-failure -e DB_HOST=nowhere captain/notes-api:1.0", { waitFor: (h) => (ct(h, "flaky")?.restartCount ?? 0) >= 2 }, "docker inspect -f '{{.RestartCount}}' flaky", "docker rm -f flaky"],
    },
    {
        id: "oomkill",
        world: 6,
        icon: "💥",
        title: "OOMKilled",
        story: "-m limits a container's memory. captain/report needs about 300MB. Run it with -m 64m, find out what happened, then give it enough memory.",
        goal: "Run report with -m 64m, confirm OOMKilled with inspect, then run it again with -m 512m.",
        hint: (h) => {
            const c = ct(h, "report");
            if (!c) return h.memo.sawOOM ? "docker run -d --name report -m 512m captain/report:1.0" : "docker run -d --name report -m 64m captain/report:1.0";
            if (c.oomKilled && !h.memo.sawOOM) return "docker inspect -f '{{.State.OOMKilled}} {{.State.ExitCode}}' report";
            if (c.oomKilled || (c.memoryMi ?? 0) < 300) return "docker rm -f report";
            return "docker ps";
        },
        check: (h, r) => {
            if (/^true 137$/.test(inspectOut(r) ?? "")) h.memo.sawOOM = true;
            const c = ct(h, "report");
            return !!h.memo.sawOOM && !!c && c.state === "running" && (c.memoryMi ?? 0) >= 300;
        },
        learned: "Exit code 137 with OOMKilled true: the kernel killed it for going over its memory limit. Set limits so one container can't starve the others, but make them big enough.",
        quiz: { question: "Exit code 137 and OOMKilled: true mean…", options: ["It used more memory than its limit", "Its image is missing", "It exited normally"], answer: 0 },
        solve: ["docker run -d --name report -m 64m captain/report:1.0", "docker inspect -f '{{.State.OOMKilled}} {{.State.ExitCode}}' report", "docker rm -f report", "docker run -d --name report -m 512m captain/report:1.0"],
    },
    {
        id: "healthcmd",
        world: 6,
        icon: "🩺",
        title: "Healthy or not?",
        story: "Running doesn't mean working. A health check is a command Docker runs inside the container every few seconds. Run nginx with one and watch the STATUS in docker ps.",
        goal: "Run nginx as hw with a curl health check and see (healthy) in docker ps.",
        hint: (h) => (ct(h, "hw") ? "docker ps" : "docker run -d --name hw -p 8085:80 --health-cmd 'curl -f http://localhost/ || exit 1' --health-interval 5s nginx"),
        check: (h, r) => r?.verb === "ps" && ct(h, "hw")?.health?.status === "healthy",
        learned: "(health: starting) became (healthy). Compose, Swarm and orchestrators use health to decide when to send traffic or restart. Kubernetes has its own version: liveness and readiness probes.",
        quiz: { question: "What does a container health check run?", options: ["A command inside the container", "A ping from your laptop", "docker logs"], answer: 0 },
        solve: ["docker run -d --name hw -p 8085:80 --health-cmd 'curl -f http://localhost/ || exit 1' --health-interval 5s nginx", { waitFor: (h) => ct(h, "hw")?.health?.status === "healthy" }, "docker ps"],
    },
    {
        id: "leak",
        world: 6,
        icon: "🕳",
        title: "Who's eating memory?",
        story: "Your laptop fan is spinning. Three containers are running: cart, sessions and orders. One of them leaks memory. Find it with docker stats and stop it.",
        goal: "Find the leaking container with docker stats --no-stream and stop it.",
        setup: (h) => {
            const run = (name: string, ref: string) => {
                if (ct(h, name)) return;
                const img = h.imageByRef(ref) ?? h.pull(ref).image!;
                const c = { id: h.hex(64), name, imageId: img.id, imageRef: ref, cmd: [...(img.config.Entrypoint ?? []), ...(img.config.Cmd ?? [])], state: "created" as const, exitCode: 0, oomKilled: false, created: h.now, ports: [], env: [], mounts: [], restart: "no" as const, user: "root", workdir: img.config.WorkingDir, fs: {}, logs: [], networks: ["bridge"], ips: {}, restartCount: 0, autoRemove: false, labels: {} };
                h.containers.push(c);
                h.start(h.containers[h.containers.length - 1]);
            };
            run("cart", "nginx:alpine");
            run("sessions", "redis:7");
            run("orders", "captain/leaky:1.0");
        },
        hint: (h) => (h.memo.sawStats ? "docker stop orders" : "docker stats --no-stream"),
        check: (h, r) => {
            if (r?.verb === "stats") h.memo.sawStats = true;
            return !!h.memo.sawStats && ct(h, "orders")?.state !== "running" && isRunning(h, "cart") && isRunning(h, "sessions");
        },
        learned: "orders kept growing: run docker stats twice and compare. Its memory had no limit, so it could have used all of it. With -m 512m it would have been OOMKilled instead of slowing everything down.",
        quiz: { question: "Which command shows memory use per container?", options: ["docker stats", "docker ps", "docker images"], answer: 0 },
        solve: ["docker stats --no-stream", "docker stop orders"],
    },

    // ================= World 8: Ship it =================
    {
        id: "ecrtag",
        world: 7,
        icon: "🏷",
        title: "Name it for the registry",
        story: `To share an image, push it to a registry. Your company uses Amazon ECR. An image's name says where it goes: ${ECR}/myapp. Tag myapp:1.4 with that name.`,
        goal: `Tag myapp:1.4 as ${ECR_IMAGE}.`,
        hint: `docker tag myapp:1.4 ${ECR_IMAGE}`,
        check: (h) => !!h.imageByRef(ECR_IMAGE),
        learned: "A tag is just another name for the same image (same IMAGE ID in docker images). The part before the first / says which registry it belongs to. No registry part means Docker Hub.",
        quiz: { question: `Where does ${ECR}/myapp:1.4 get pushed?`, options: ["Your Amazon ECR registry", "Docker Hub", "Your laptop"], answer: 0 },
        solve: [`docker tag myapp:1.4 ${ECR_IMAGE}`],
    },
    {
        id: "ecrlogin",
        world: 7,
        icon: "🔐",
        title: "Log in to ECR",
        story: "Try to push. The registry will refuse you. ECR uses short-lived tokens: the AWS CLI gets one and pipes it straight into docker login. The username is always AWS.",
        goal: "See the push fail, then log in to ECR.",
        hint: (h) => (h.memo.pushAuthFail ? LOGIN : `docker push ${ECR_IMAGE}`),
        check: (h, r) => {
            if (r?.verb === "push" && (r.extra.push as { auth?: boolean } | undefined)?.auth) h.memo.pushAuthFail = true;
            return h.logins.includes(ECR);
        },
        learned: '"no basic auth credentials", then "Login Succeeded". The token lasts 12 hours. CI pipelines run this same line before every push.',
        quiz: { question: "Why pipe the password with --password-stdin?", options: ["It stays out of your shell history", "It's faster", "ECR requires a TTY"], answer: 0 },
        solve: [`docker push ${ECR_IMAGE}`, LOGIN],
    },
    {
        id: "push",
        world: 7,
        icon: "📤",
        title: "Push",
        story: "Logged in, push again. If it complains about the repository, create it first with the AWS CLI. Push a second time when it works, and compare the output.",
        goal: "Create the myapp repository and push myapp:1.4 to ECR.",
        hint: (h) => (h.ecrRepos.includes("myapp") ? `docker push ${ECR_IMAGE}` : h.memo.pushRepoFail ? "aws ecr create-repository --repository-name myapp" : `docker push ${ECR_IMAGE}`),
        check: (h, r) => {
            if (r?.verb === "push" && (r.extra.push as { repo?: boolean } | undefined)?.repo) h.memo.pushRepoFail = true;
            return !!h.registry[ECR_IMAGE];
        },
        learned: 'Each layer was uploaded once. Push again and every layer says "Layer already exists". Registries store layers by content, just like your laptop does.',
        quiz: { question: "You push a new version that only changed your code. What gets uploaded?", options: ["Only the changed layers", "Every layer again", "Nothing"], answer: 0 },
        solve: [`docker push ${ECR_IMAGE}`, "aws ecr create-repository --repository-name myapp", `docker push ${ECR_IMAGE}`],
    },
    {
        id: "scout",
        world: 7,
        icon: "🛡",
        title: "Scan before you ship",
        story: "Images contain hundreds of packages, and some have known vulnerabilities (CVEs). docker scout checks them. Scan your app, then the big node:20 image, and compare.",
        goal: "Run docker scout quickview on myapp:1.4 and on node:20.",
        hint: (h) => (h.memo.scoutMyapp ? (h.imageByRef("node:20") ? "docker scout quickview node:20" : "docker pull node:20") : "docker scout quickview myapp:1.4"),
        check: (h, r) => {
            const sc = r?.extra?.scout as { ref?: string } | undefined;
            if (sc?.ref === "myapp:1.4") h.memo.scoutMyapp = true;
            return !!h.memo.scoutMyapp && sc?.ref === "node:20";
        },
        learned: "Your alpine-based app has almost nothing to fix, and the full node:20 image has dozens of findings, mostly from its operating system. Small base images make security much easier.",
        quiz: { question: "Most vulnerabilities in an image usually come from…", options: ["The base image's OS packages", "Your own code", "The tag name"], answer: 0 },
        solve: ["docker scout quickview myapp:1.4", "docker pull node:20", "docker scout quickview node:20"],
    },
    {
        id: "fromregistry",
        world: 7,
        icon: "☁️",
        title: "Run it from the registry",
        story: "A server never sees your laptop: it pulls from the registry. Prove it works. Delete both local names of the image, then run it by its ECR name. Docker will pull it.",
        goal: `Remove myapp:1.4 and ${ECR_IMAGE} locally, then run the ECR image as prod on port 3010 and curl it.`,
        hint: (h) => {
            if (!ct(h, "prod") && (h.imageByRef("myapp:1.4") || h.imageByRef(ECR_IMAGE)) && h.memo.registryPull !== ECR_IMAGE) return `docker rmi myapp:1.4 ${ECR_IMAGE}`;
            if (!ct(h, "prod")) return `docker run -d --name prod -p 3010:3000 ${ECR_IMAGE}`;
            return "curl localhost:3010";
        },
        check: (h, r) => h.memo.registryPull === ECR_IMAGE && curlOk(r, "prod"),
        learned: `Docker pulled the image from ECR and ran it. That same name is what goes into Kubernetes: kubectl create deployment myapp --image=${ECR_IMAGE}. That's EKS Captain's world.`,
        quiz: { question: "How does a server get your image?", options: ["It pulls it from the registry", "From your laptop", "It builds it from Git every time"], answer: 0 },
        solve: [`docker rmi myapp:1.4 ${ECR_IMAGE}`, `docker run -d --name prod -p 3010:3000 ${ECR_IMAGE}`, "curl localhost:3010"],
    },

    // ================= World 9: Better builds =================
    {
        id: "buildarg",
        world: 8,
        icon: "🔖",
        title: "Build arguments",
        story:
            "CI gives every build a version number. ARG declares a variable that exists only while building, and --build-arg sets it. The Dockerfile (in Files) copies it into ENV so the running app can show it. server.js now prints process.env.APP_VERSION.",
        goal: "Build myapp:2.1 with --build-arg APP_VERSION=2.1, run it as v21 on port 3011, and curl it.",
        setup: (h) => {
            h.writeFile("Dockerfile", DOCKERFILE_ARG);
            h.writeFile("server.js", SERVER_JS_VERSION);
        },
        hint: (h) => {
            const img = h.imageByRef("myapp:2.1");
            if (!img || !img.config.Env.includes("APP_VERSION=2.1")) return "docker build --build-arg APP_VERSION=2.1 -t myapp:2.1 .";
            if (!ct(h, "v21")) return "docker run -d --name v21 -p 3011:3000 myapp:2.1";
            return "curl localhost:3011";
        },
        check: (_h, r) => curlOk(r, "v21") && (http(r)?.body ?? "").includes("v2.1"),
        learned:
            "The ARG only lived during the build; the ENV line baked its value into the image (docker inspect shows APP_VERSION=2.1 in Config.Env). Never pass secrets as build args: they end up in the image's history.",
        quiz: { question: "Which one is still there when the container runs?", options: ["ENV", "ARG", "Both"], answer: 0 },
        solve: ["docker build --build-arg APP_VERSION=2.1 -t myapp:2.1 .", "docker run -d --name v21 -p 3011:3000 myapp:2.1", "curl localhost:3011"],
    },
    {
        id: "cachemount",
        world: 8,
        icon: "📥",
        title: "Keep the downloads",
        story:
            "The app now uses 5 npm packages. Any change to package.json, even the version number, re-runs npm install, and every package is downloaded again: the layer cache is all or nothing. A cache mount keeps npm's download folder (/root/.npm) between builds, outside the image.",
        goal: "Add a cache mount to npm install and build myapp:2.2. Then change the version in package.json and build myapp:2.3: npm should reuse its downloads.",
        setup: (h) => h.writeFile("package.json", PACKAGE_JSON_BIG),
        hint: (h) => {
            if (!/--mount=type=cache/.test(h.files.Dockerfile ?? "")) return `Change the line RUN npm install to ${CACHE_RUN} (or use the button below), Save. Then: docker build -t myapp:2.2 .`;
            if (!h.cacheMounts["/root/.npm"]?.length) return "docker build -t myapp:2.2 .";
            return 'Change "version" in package.json (e.g. "1.0.0" → "1.0.1"), Save, then: docker build -t myapp:2.3 .';
        },
        fix: { label: "✏️ Add the cache mount for me", file: "Dockerfile", apply: (h) => h.writeFile("Dockerfile", (h.files.Dockerfile ?? DOCKERFILE_ARG).replace(/^RUN npm install$/m, CACHE_RUN)) },
        check: (h, r) => r?.verb === "build" && (h.memo.lastBuild?.npmFromCache ?? 0) >= 3,
        learned:
            "npm install ran again, but its 5 packages came from the cache mount: compare the seconds of the two builds. The cache isn't part of the image, so the image doesn't grow. pip, apt, Go and Maven have cache folders too. docker builder prune empties them.",
        quiz: { question: "Where does a cache mount's content end up?", options: ["In BuildKit's cache on the build machine, not in the image", "In a new image layer", "In the registry"], answer: 0 },
        solve: [
            (h) => void h.writeFile("Dockerfile", (h.files.Dockerfile ?? DOCKERFILE_ARG).replace(/^RUN npm install$/m, CACHE_RUN)),
            "docker build -t myapp:2.2 .",
            (h) => void h.writeFile("package.json", (h.files["package.json"] ?? PACKAGE_JSON_BIG).replace('"version": "1.0.0"', '"version": "1.0.1"')),
            "docker build -t myapp:2.3 .",
        ],
    },
    {
        id: "arch",
        world: 8,
        icon: "🖥",
        title: "It works on my Mac",
        story: `Ops ran ${ECR_IMAGE} (the image you pushed in World 8) on an amd64 server. It died at once: "exec /usr/local/bin/docker-entrypoint.sh: exec format error". Your Mac has an Apple chip (arm64), and an image is built for the CPU of the machine that builds it.`,
        goal: "Reproduce it with docker run --platform linux/amd64, then show the image's architecture with docker inspect.",
        hint: (h) => (h.memo.platformMismatch ? `docker inspect -f '{{.Architecture}}' ${ECR_IMAGE}` : `docker run --rm --platform linux/amd64 ${ECR_IMAGE}`),
        check: (h, r) => !!h.memo.platformMismatch && inspectOut(r) === "arm64",
        learned:
            "arm64 only. Most servers are amd64 (x86_64), and so is Fargate unless you choose otherwise. AWS Graviton instances are arm64. The fix: build for the platform you deploy to, or for both.",
        quiz: { question: "You build an image on a Mac with an Apple chip. By default it runs natively on…", options: ["arm64 machines", "Every CPU", "Only amd64 servers"], answer: 0 },
        solve: [`docker run --rm --platform linux/amd64 ${ECR_IMAGE}`, `docker inspect -f '{{.Architecture}}' ${ECR_IMAGE}`],
    },
    {
        id: "multiarch",
        world: 8,
        icon: "🧬",
        title: "One image, two CPUs",
        story:
            "docker buildx can build for several platforms at once and push them under one name. The registry stores an index that points to one image per platform, and every server pulls the one that matches its CPU.",
        goal: `Build for linux/amd64 and linux/arm64 and push it as ${ECR_MULTI}, then look at it with docker buildx imagetools inspect.`,
        hint: (h) => (platformsOfRemote(h, ECR_MULTI).length >= 2 ? `docker buildx imagetools inspect ${ECR_MULTI}` : `docker buildx build --platform linux/amd64,linux/arm64 -t ${ECR_MULTI} --push .`),
        check: (_h, r) => {
            const it = r?.extra?.imagetools as { ref?: string; platforms?: string[] } | undefined;
            return it?.ref === ECR_MULTI && (it.platforms?.length ?? 0) >= 2;
        },
        learned:
            "Manifests: one for linux/amd64, one for linux/arm64, under a single tag. The amd64 half was built under emulation (QEMU), which is slow; CI often builds each platform on a native runner instead.",
        quiz: { question: "What does a multi-platform push put in the registry?", options: ["An index pointing to one image per platform", "One image that runs on every CPU", "Two different tags"], answer: 0 },
        solve: [`docker buildx build --platform linux/amd64,linux/arm64 -t ${ECR_MULTI} --push .`, `docker buildx imagetools inspect ${ECR_MULTI}`],
    },
    {
        id: "distroless",
        world: 8,
        icon: "🫥",
        title: "No shell inside",
        story:
            "Distroless images contain your runtime (here Node.js) and almost nothing else: no shell, no package manager. Dockerfile.slim (in Files) installs the packages in an alpine stage, then copies the app into gcr.io/distroless/nodejs20-debian12.",
        goal: "Build myapp:slim from Dockerfile.slim, run it as slim on port 3012, try docker exec slim sh, and scan it with docker scout quickview.",
        files: { "Dockerfile.slim": DOCKERFILE_SLIM },
        hint: (h) => {
            if (!h.imageByRef("myapp:slim")) return "docker build -f Dockerfile.slim -t myapp:slim .";
            if (!ct(h, "slim")) return "docker run -d --name slim -p 3012:3000 myapp:slim";
            if (!h.memo.slimNoShell) return "docker exec slim sh";
            return "docker scout quickview myapp:slim";
        },
        check: (h, r) => {
            if (r?.verb === "exec" && !r.ok && /\bslim\b/.test(r.raw) && r.lines.some((l) => /executable file not found/.test(l.text))) h.memo.slimNoShell = true;
            return !!h.memo.slimNoShell && isRunning(h, "slim") && (r?.extra?.scout as { ref?: string } | undefined)?.ref === "myapp:slim";
        },
        learned:
            "No shell to exec into, and none for an attacker either. Scout finds almost nothing to patch. The size is close to alpine's: the win is fewer packages, not fewer megabytes. To debug, use the :debug tag (it has busybox) or docker debug.",
        quiz: { question: "Main reason to ship on a distroless base?", options: ["Fewer packages to patch and to attack", "Faster builds", "It includes debugging tools"], answer: 0 },
        solve: ["docker build -f Dockerfile.slim -t myapp:slim .", "docker run -d --name slim -p 3012:3000 myapp:slim", "docker exec slim sh", "docker scout quickview myapp:slim"],
    },

    // ================= World 10: Security =================
    {
        id: "historyleak",
        world: 9,
        icon: "🕵",
        title: "Secrets in the history",
        story:
            "The admin/ app (in Files) uses @captain/ui, a private npm package. npm needs a token to download it, and the Dockerfile takes it as a build arg. The token is in npm_token.txt. Build without it first if you like (npm says 401), then with it, and look at the image's history.",
        goal: "Build admin:leaky with --build-arg NPM_TOKEN=…, then find the token with docker history --no-trunc admin:leaky.",
        files: { "admin/package.json": ADMIN_PACKAGE, "admin/.npmrc": ADMIN_NPMRC, "admin/server.js": ADMIN_SERVER, "admin/Dockerfile": ADMIN_DOCKERFILE, "npm_token.txt": `${NPM_TOKEN}\n` },
        hint: (h) => (h.imageByRef("admin:leaky") ? "docker history --no-trunc admin:leaky" : BUILD_LEAKY),
        check: (h, r) => r?.verb === "history" && /admin:leaky/.test(r.raw) && tokenIn(h, h.imageByRef("admin:leaky")) && r.lines.some((l) => l.text.includes(NPM_TOKEN)),
        learned:
            "BuildKit records the build args each RUN step saw: RUN |1 NPM_TOKEN=ghp_… is part of the image. Anyone who can pull it can read the token. Deleting the token in a later step doesn't help either: older layers keep everything.",
        quiz: { question: "You pass a password with --build-arg. Who can read it?", options: ["Anyone who can pull the image", "Nobody, build args are hidden", "Only root on the build machine"], answer: 0 },
        solve: [BUILD_LEAKY, "docker history --no-trunc admin:leaky"],
    },
    {
        id: "buildsecret",
        world: 9,
        icon: "🤫",
        title: "Build secrets",
        story:
            "BuildKit can lend a secret to one RUN step: RUN --mount=type=secret,id=npm_token,env=NPM_TOKEN npm install, and docker build --secret id=npm_token,src=npm_token.txt. The step sees $NPM_TOKEN, and nothing is written to a layer.",
        goal: "Switch admin/Dockerfile to a secret mount, build admin:1.0 with --secret, delete admin:leaky, and check docker history --no-trunc admin:1.0.",
        fix: { label: "✏️ Use a secret mount for me", file: "admin/Dockerfile", apply: (h) => h.writeFile("admin/Dockerfile", ADMIN_DOCKERFILE_SECRET) },
        hint: (h) => {
            if (!/--mount=type=secret/.test(h.files["admin/Dockerfile"] ?? "")) return "Change admin/Dockerfile: remove the ARG line and use RUN --mount=type=secret,id=npm_token,env=NPM_TOKEN npm install (or use the button below), Save.";
            if (!h.imageByRef("admin:1.0")) return BUILD_SECRET;
            if (h.imageByRef("admin:leaky")) return "docker rmi admin:leaky";
            return "docker history --no-trunc admin:1.0";
        },
        check: (h, r) => r?.verb === "history" && /admin:1\.0/.test(r.raw) && !!h.imageByRef("admin:1.0") && !tokenIn(h, h.imageByRef("admin:1.0")) && !h.imageByRef("admin:leaky"),
        learned:
            "npm got its token, the image has no trace of it, and the leaky image is gone. In CI the secret usually comes from the pipeline's secret store (for example --secret id=npm_token,env=NPM_TOKEN). Also keep secret files out of the build context with .dockerignore.",
        quiz: { question: "Where does a RUN --mount=type=secret value end up?", options: ["Nowhere: only that step sees it", "In the next layer", "In docker history"], answer: 0 },
        solve: [(h) => void h.writeFile("admin/Dockerfile", ADMIN_DOCKERFILE_SECRET), BUILD_SECRET, "docker rmi admin:leaky", "docker history --no-trunc admin:1.0"],
    },
    {
        id: "readonly",
        world: 9,
        icon: "🔒",
        title: "Lock it down",
        story:
            "If an attacker gets into a container, they'll try to change your code or install tools. Take that away: --read-only makes the container's filesystem read-only, --cap-drop ALL removes the root powers Linux gives containers, and no-new-privileges stops programs from gaining more.",
        goal: "Run myapp:2.1 as locked with --read-only --cap-drop ALL --security-opt no-new-privileges on port 3013, then try to overwrite /app/server.js with docker exec.",
        hint: (h) => (ct(h, "locked") ? 'docker exec locked sh -c "echo hacked > /app/server.js"' : RUN_LOCKED),
        check: (h, r) => {
            if (r?.verb === "exec" && /\blocked\b/.test(r.raw) && r.lines.some((l) => /Read-only file system/.test(l.text))) h.memo.roBlocked = true;
            const c = ct(h, "locked");
            return !!h.memo.roBlocked && isRunning(h, "locked") && !!c?.readOnlyRoot && !!c.capDrop?.includes("ALL");
        },
        learned:
            '"Read-only file system": the app still runs and serves, but nothing in it can be changed. Apps that need to write somewhere get a volume or --tmpfs /tmp. In compose: read_only: true and cap_drop: [ALL]. Kubernetes has the same settings in securityContext.',
        quiz: { question: "With --read-only, where can the app still write?", options: ["Only in volumes and tmpfs mounts", "Anywhere under /app", "Nowhere, so it can't start"], answer: 0 },
        solve: [RUN_LOCKED, 'docker exec locked sh -c "echo hacked > /app/server.js"'],
    },
    {
        id: "socket",
        world: 9,
        icon: "🧨",
        title: "The Docker socket",
        story:
            "A teammate started a dashboard, dash, from an image they found online, with -v /var/run/docker.sock:/var/run/docker.sock so it can show your containers. That socket is the Docker daemon's API. See what dash can do with it.",
        goal: "Run docker ps inside dash with docker exec, then remove dash.",
        setup: (h) => {
            if (!ct(h, "dash")) new DockerShell(h).exec("docker run -d --name dash -v /var/run/docker.sock:/var/run/docker.sock docker:cli sleep infinity");
        },
        hint: (h) => (h.memo.socketExec?.container === "dash" ? "docker rm -f dash" : "docker exec dash docker ps"),
        check: (h) => h.memo.socketExec?.container === "dash" && !ct(h, "dash"),
        learned:
            "From inside dash you saw every container on the laptop, and you could have stopped them or started new ones. It could even run docker run -v /:/host alpine and read the whole disk: the socket is root on the host. Only give it to tools you fully trust.",
        quiz: { question: "A container has /var/run/docker.sock mounted. It can…", options: ["Control Docker, and so the whole host", "Only read its own logs", "Nothing, sockets are read-only"], answer: 0 },
        solve: ["docker exec dash docker ps", "docker rm -f dash"],
    },
    {
        id: "runsecret",
        world: 9,
        icon: "📄",
        title: "Secrets as files",
        story:
            "Environment variables are easy to leak: docker inspect shows them, and so do crash reports and debug pages. Look at the database's environment. Then use compose secrets: the password goes in db_password.txt and is mounted at /run/secrets/db_password. Postgres reads POSTGRES_PASSWORD_FILE, the API reads DB_PASSWORD_FILE.",
        goal: "See the password with docker inspect, move it to a compose secret, bring the stack up again, and curl localhost:3005.",
        files: { "db_password.txt": "secret\n" },
        fix: { label: "✏️ Use a secret in compose.yaml for me", file: "compose.yaml", apply: (h) => h.writeFile("compose.yaml", COMPOSE_SECRETS()) },
        hint: (h) => {
            if (!h.memo.sawEnvSecret) return "docker inspect -f '{{json .Config.Env}}' project-db-1";
            if (!/POSTGRES_PASSWORD_FILE/.test(h.files["compose.yaml"] ?? "")) return "Replace the passwords in compose.yaml with *_FILE variables and a secrets: section (or use the button below), Save. Then: docker compose up -d";
            if (envOfName(h, "project-db-1").some((e) => e.startsWith("POSTGRES_PASSWORD="))) return "docker compose up -d";
            return "curl localhost:3005";
        },
        check: (h, r) => {
            if (/POSTGRES_PASSWORD=secret/.test(inspectOut(r) ?? "")) h.memo.sawEnvSecret = true;
            const db = envOfName(h, "project-db-1");
            const api = envOfName(h, "project-api-1");
            return !!h.memo.sawEnvSecret && curlOk(r, "project-api-1") && db.includes("POSTGRES_PASSWORD_FILE=/run/secrets/db_password") && !db.some((e) => e.startsWith("POSTGRES_PASSWORD=")) && !api.some((e) => e.startsWith("DB_PASSWORD="));
        },
        learned:
            "docker inspect now only shows a file path. The password lives in a read-only file inside the containers that need it. Kubernetes Secrets mounted as volumes work the same way, and on AWS the value usually comes from Secrets Manager.",
        quiz: { question: "Why mount secrets as files instead of environment variables?", options: ["Env vars show up in inspect, logs and crash reports", "Files are encrypted by Docker", "Env vars can't hold passwords"], answer: 0 },
        solve: ["docker inspect -f '{{json .Config.Env}}' project-db-1", (h) => void h.writeFile("compose.yaml", COMPOSE_SECRETS()), "docker compose up -d", "curl localhost:3005"],
    },

    // ================= World 11: Processes & shutdown =================
    {
        id: "pid1",
        world: 10,
        icon: "1️⃣",
        title: "Who is PID 1?",
        story:
            "Inside a container, the first process gets PID 1. Dockerfile.shellform (in Files) ends with CMD node server.js, the shell form. Build it, run it, and look at the processes inside.",
        goal: "Build myapp:shellform from Dockerfile.shellform, run it as sf on port 3014, then run ps inside it.",
        files: { "Dockerfile.shellform": DOCKERFILE_SHELLFORM },
        hint: (h) => {
            if (!h.imageByRef("myapp:shellform")) return "docker build -f Dockerfile.shellform -t myapp:shellform .";
            if (!ct(h, "sf")) return "docker run -d --name sf -p 3014:3000 myapp:shellform";
            return "docker exec sf ps";
        },
        check: (_h, r) => !!psOf(r, "sf")?.some((p) => p.pid === 1 && /^\/bin\/sh -c node/.test(p.cmd)),
        learned: "PID 1 is /bin/sh -c node server.js, and node is its child. The shell form always wraps your command in a shell. docker top sf shows the same from the outside.",
        quiz: { question: "CMD node server.js (no brackets). What is PID 1?", options: ["/bin/sh", "node", "docker"], answer: 0 },
        solve: ["docker build -f Dockerfile.shellform -t myapp:shellform .", "docker run -d --name sf -p 3014:3000 myapp:shellform", "docker exec sf ps"],
    },
    {
        id: "slowstop",
        world: 10,
        icon: "🐢",
        title: "The 10-second stop",
        story: "Stop sf and watch how long it takes. Then check its exit code. docker stop sends SIGTERM to PID 1, waits up to 10 seconds, then sends SIGKILL.",
        goal: "Stop sf, then show its exit code with docker inspect.",
        hint: (h) => (isRunning(h, "sf") ? "docker stop sf" : "docker inspect -f '{{.State.ExitCode}}' sf"),
        check: (h, r) => ct(h, "sf")?.state === "exited" && ct(h, "sf")?.exitCode === 137 && inspectOut(r) === "137",
        learned:
            "10 seconds, then 137 (128 + 9 = SIGKILL). The shell got SIGTERM and ignored it: PID 1 ignores signals it has no handler for, and sh doesn't pass them on to node. The app never got a chance to finish its requests or close its connections.",
        quiz: { question: "Exit code 137 after docker stop means…", options: ["It ignored SIGTERM and was killed with SIGKILL", "It shut down cleanly", "It ran out of disk"], answer: 0 },
        solve: ["docker stop sf", "docker inspect -f '{{.State.ExitCode}}' sf"],
    },
    {
        id: "execform",
        world: 10,
        icon: "📐",
        title: "Exec form isn't enough",
        story: 'Switch Dockerfile.shellform to the exec form, CMD ["node", "server.js"], so node runs without a shell. Build myapp:execform, run it, check ps, and stop it. Is it fast now?',
        goal: "Use the exec form, build myapp:execform, run it as ef on port 3015, check ps, then stop it.",
        fix: { label: "✏️ Switch to the exec form for me", file: "Dockerfile.shellform", apply: toExecForm },
        hint: (h) => {
            if (!/^CMD \[/m.test(h.files["Dockerfile.shellform"] ?? "")) return 'Change the last line of Dockerfile.shellform to CMD ["node", "server.js"] (or use the button below), Save.';
            if (!h.imageByRef("myapp:execform")) return "docker build -f Dockerfile.shellform -t myapp:execform .";
            if (!ct(h, "ef")) return "docker run -d --name ef -p 3015:3000 myapp:execform";
            if (!h.memo.efPs) return "docker exec ef ps";
            return "docker stop ef";
        },
        check: (h, r) => {
            if (psOf(r, "ef")?.some((p) => p.pid === 1 && /^node /.test(p.cmd))) h.memo.efPs = true;
            return !!h.memo.efPs && stoppedBy(r, "ef")?.code === 137;
        },
        learned:
            "node is PID 1 now, and it still took 10 seconds and got killed. Node has no SIGTERM handler unless you write one, and PID 1 ignores signals without a handler. Exec form is needed, but not enough.",
        quiz: { question: 'With CMD ["node", "server.js"] and no handler, docker stop…', options: ["Still waits 10 s and kills it", "Stops it at once", "Fails"], answer: 0 },
        solve: [toExecForm, "docker build -f Dockerfile.shellform -t myapp:execform .", "docker run -d --name ef -p 3015:3000 myapp:execform", "docker exec ef ps", "docker stop ef"],
    },
    {
        id: "init",
        world: 10,
        icon: "🧹",
        title: "A tiny init",
        story: "docker run --init puts tini, a tiny init program, in as PID 1. It passes signals on to your app (where the default action, exit, applies again) and cleans up zombie processes.",
        goal: "Run myapp:execform with --init as ini on port 3016, look at ps, then stop it.",
        hint: (h) => {
            if (!ct(h, "ini")) return "docker run -d --init --name ini -p 3016:3000 myapp:execform";
            if (!h.memo.iniPs) return "docker exec ini ps";
            return "docker stop ini";
        },
        check: (h, r) => {
            if (psOf(r, "ini")?.some((p) => p.pid === 1 && /docker-init/.test(p.cmd))) h.memo.iniPs = true;
            return !!h.memo.iniPs && stoppedBy(r, "ini")?.code === 143;
        },
        learned:
            "PID 1 is /sbin/docker-init, node is PID 7. The stop took under a second, with exit code 143 (128 + 15 = SIGTERM). In compose it's init: true. Many teams use --init (or tini in the image) for every Node or Python app.",
        quiz: { question: "Exit code 143 means the app…", options: ["Exited because of SIGTERM", "Was killed with SIGKILL", "Crashed with an error"], answer: 0 },
        solve: ["docker run -d --init --name ini -p 3016:3000 myapp:execform", "docker exec ini ps", "docker stop ini"],
    },
    {
        id: "graceful",
        world: 10,
        icon: "🕊",
        title: "Graceful shutdown",
        story:
            "The best fix is in the app: handle SIGTERM, stop accepting requests, finish the ones in flight, then exit 0. Add a handler to server.js, build myapp:3.0 (the main Dockerfile uses the exec form), run it, and stop it.",
        goal: "Add a SIGTERM handler, build myapp:3.0, run it as graceful on port 3017, stop it, and read its logs.",
        fix: { label: "✏️ Add the SIGTERM handler for me", file: "server.js", apply: (h) => h.writeFile("server.js", SERVER_JS_GRACEFUL) },
        hint: (h) => {
            if (!/process\.on\(\s*["']SIGTERM/.test(h.files["server.js"] ?? "")) return 'Add process.on("SIGTERM", …) to server.js that closes the server and exits (or use the button below), Save.';
            const img = h.imageByRef("myapp:3.0");
            if (!img || !Object.values(h.imageFiles(img)).some((v) => v.includes("SIGTERM"))) return "docker build -t myapp:3.0 .";
            if (!ct(h, "graceful")) return "docker run -d --name graceful -p 3017:3000 myapp:3.0";
            if (isRunning(h, "graceful")) return "docker stop graceful";
            return "docker logs graceful";
        },
        check: (h, r) => {
            const c = ct(h, "graceful");
            return r?.verb === "logs" && r.extra?.container === "graceful" && c?.state === "exited" && c.exitCode === 0 && c.logs.some((l) => /SIGTERM received/.test(l.text));
        },
        learned:
            "Exit 0 in about a second, and the log says why. Kubernetes does the same dance: SIGTERM, then terminationGracePeriodSeconds (30 s) before SIGKILL. In compose, stop_grace_period sets the wait (docker stop -t for one container).",
        quiz: { question: "What should an app do when it gets SIGTERM?", options: ["Finish current work, close connections, exit", "Ignore it", "Restart itself"], answer: 0 },
        solve: [(h) => void h.writeFile("server.js", SERVER_JS_GRACEFUL), "docker build -t myapp:3.0 .", "docker run -d --name graceful -p 3017:3000 myapp:3.0", "docker stop graceful", "docker logs graceful"],
    },

    // ================= World 12: Compose for real projects =================
    {
        id: "envvars",
        world: 11,
        icon: "💲",
        title: "Variables",
        story:
            'compose.yaml can use ${VARIABLES}, filled in from a .env file next to it (now in Files). "${API_PORT:-3005}:3000" uses 3005 unless API_PORT is set. docker compose config shows the file the way compose really reads it.',
        goal: "Use ${API_PORT:-3005} for the API's port, check it with docker compose config, bring the stack up, and curl localhost:3027.",
        files: { ".env": "# Values for ${…} in compose.yaml (keep secrets out of Git)\nAPI_PORT=3027\n" },
        fix: { label: "✏️ Use the variable for me", file: "compose.yaml", apply: useApiPortVar },
        hint: (h) => {
            if (!/\$\{API_PORT/.test(h.files["compose.yaml"] ?? "")) return 'Change the API\'s port to "${API_PORT:-3005}:3000" in compose.yaml (or use the button below), Save. Then: docker compose config';
            if (!h.memo.sawConfigPort) return "docker compose config";
            if (!h.portOwner(3027)) return "docker compose up -d";
            return "curl localhost:3027";
        },
        check: (h, r) => {
            if (configOf(r)?.services?.api?.ports?.some((p) => String(p).startsWith("3027:"))) h.memo.sawConfigPort = true;
            return !!h.memo.sawConfigPort && curlOk(r, "project-api-1") && http(r)?.port === 3027;
        },
        learned:
            "config showed 3027:3000: the variable came from .env. Use this for anything that changes between machines (ports, tags, hostnames). A variable that isn't set gives a warning and an empty value, and ${NAME:?message} stops with an error instead.",
        quiz: { question: "Where does compose look for ${API_PORT}?", options: ["Your shell's environment, then .env", "Only in the Dockerfile", "In the image"], answer: 0 },
        solve: [useApiPortVar, "docker compose config", "docker compose up -d", "curl localhost:3027"],
    },
    {
        id: "override",
        world: 11,
        icon: "🧩",
        title: "Override files",
        story:
            "compose.override.yaml (in Files) sets APP_VERSION=local for the app. Compose reads it automatically and merges it in. Production runs compose.yaml alone, by naming the file with -f.",
        goal: "Bring the stack up with --build and curl localhost:3006 (v local). Then run docker compose -f compose.yaml up -d and curl again.",
        files: { "compose.override.yaml": COMPOSE_OVERRIDE },
        hint: (h) => {
            const local = envOfName(h, "project-app-1").includes("APP_VERSION=local");
            if (!h.memo.sawLocal) return local ? "curl localhost:3006" : "docker compose up -d --build";
            return local ? "docker compose -f compose.yaml up -d" : "curl localhost:3006";
        },
        check: (h, r) => {
            const body = http(r)?.body ?? "";
            if (curlOk(r, "project-app-1") && body.includes("vlocal")) h.memo.sawLocal = true;
            return !!h.memo.sawLocal && curlOk(r, "project-app-1") && body.includes("vdev");
        },
        learned:
            "With the override: v local. With -f compose.yaml only: v dev (the image's default). Mappings like environment are merged, lists like ports are combined. Typical overrides add bind mounts of your code, debug ports and dev settings.",
        quiz: { question: "docker compose -f compose.yaml up -d ignores…", options: ["compose.override.yaml", "compose.yaml", ".dockerignore"], answer: 0 },
        solve: ["docker compose up -d --build", "curl localhost:3006", "docker compose -f compose.yaml up -d", "curl localhost:3006"],
    },
    {
        id: "profiles",
        world: 11,
        icon: "🎛",
        title: "Profiles",
        story:
            "Adminer is a web page for looking inside databases: handy when debugging, not something to run every day. A service with profiles: only starts when you ask for one of its profiles.",
        goal: "Add an adminer service with the debug profile, see that up -d doesn't start it, then start it with --profile debug and curl localhost:8089.",
        fix: { label: "✏️ Add the adminer service for me", file: "compose.yaml", apply: addAdminer },
        hint: (h) => {
            if (!/adminer:/.test(h.files["compose.yaml"] ?? "")) return "Add an adminer service (image: adminer, ports 8089:8080, profiles: [debug]) to compose.yaml (or use the button below), Save. Then: docker compose up -d";
            if (!h.memo.upNoAdminer) return "docker compose up -d";
            if (!isRunning(h, "project-adminer-1")) return "docker compose --profile debug up -d";
            return "curl localhost:8089";
        },
        check: (h, r) => {
            if (r?.verb === "compose up" && r.ok && /adminer:/.test(h.files["compose.yaml"] ?? "") && !ct(h, "project-adminer-1")) h.memo.upNoAdminer = true;
            return !!h.memo.upNoAdminer && curlOk(r, "project-adminer-1");
        },
        learned: "Plain up -d skipped adminer; --profile debug started it. COMPOSE_PROFILES=debug in .env does the same. Profiles keep one compose.yaml for everything: tools, test runners, seed data.",
        quiz: { question: "A service has profiles: [debug]. docker compose up -d…", options: ["Doesn't start it", "Starts it", "Fails"], answer: 0 },
        solve: [addAdminer, "docker compose up -d", "docker compose --profile debug up -d", "curl localhost:8089"],
    },
    {
        id: "migrate",
        world: 11,
        icon: "🗃",
        title: "One-off jobs",
        story:
            "The next API release needs a new column in the notes table. Schema changes run once, before the release, as a one-off container: docker compose run uses a service's image, settings and network, but runs your command instead.",
        goal: "Run the migration with docker compose run --rm api notes-api migrate, then check the notes table with psql.",
        hint: (h) => (h.memo.migrated ? `docker compose exec db psql -U postgres -c "SELECT * FROM notes"` : "docker compose run --rm api notes-api migrate"),
        check: (h, r) => {
            const run = runOf(r);
            if (run?.service === "api" && run.code === 0 && run.removed) h.memo.migrated = true;
            const sql = r?.verb === "compose exec" ? (r.extra.sql as { ok?: boolean; table?: string } | undefined) : undefined;
            return !!h.memo.migrated && !!sql?.ok && sql.table === "notes" && r!.lines.some((l) => /\bdone\b/.test(l.text)) && !h.containers.some((c) => c.labels["com.docker.compose.oneoff"]);
        },
        learned:
            "The job got the API's environment, secret and network, printed its output, exited 0, and --rm removed it. The notes table now has a done column. CI pipelines run migrations like this before deploying the new version.",
        quiz: { question: "What does docker compose run --rm api … create?", options: ["A one-off container from the api service, removed after", "A new api replica", "A new image"], answer: 0 },
        solve: ["docker compose run --rm api notes-api migrate", `docker compose exec db psql -U postgres -c "SELECT * FROM notes"`],
    },
    {
        id: "scale",
        world: 11,
        icon: "📈",
        title: "Scale out",
        story: "Run three copies of the app with --scale app=3. They can't all have host port 3006. Give the app a port range instead, so each copy gets the next port.",
        goal: 'Try --scale app=3, change the app\'s port to "3006-3008:3000", scale again, and curl localhost:3008.',
        fix: { label: "✏️ Use a port range for me", file: "compose.yaml", apply: usePortRange },
        hint: (h) => {
            if (!h.memo.scaleFailed && !/3006-3008/.test(h.files["compose.yaml"] ?? "")) return "docker compose up -d --scale app=3";
            if (!/3006-3008/.test(h.files["compose.yaml"] ?? "")) return 'Change the app\'s port to "3006-3008:3000" in compose.yaml (or use the button below), Save.';
            if (!isRunning(h, "project-app-3")) return "docker compose up -d --scale app=3";
            return "curl localhost:3008";
        },
        check: (h, r) => {
            if (r?.verb === "compose up" && !r.ok && r.lines.some((l) => /port is already allocated/.test(l.text))) h.memo.scaleFailed = true;
            return ["project-app-1", "project-app-2", "project-app-3"].every((n) => isRunning(h, n)) && curlOk(r, "project-app-3");
        },
        learned:
            '"port is already allocated" for app-2, then three copies on 3006, 3007 and 3008. Real setups usually publish no port on the copies and put a load balancer or reverse proxy (nginx, Traefik) in front. That\'s what Kubernetes Services do for you.',
        quiz: { question: "Why did --scale app=3 fail at first?", options: ["Each copy tried to publish host port 3006", "Docker allows only one copy", "The image was too big"], answer: 0 },
        solve: ["docker compose up -d --scale app=3", usePortRange, "docker compose up -d --scale app=3", "curl localhost:3008"],
    },

    // ================= World 13: Disk & logs =================
    {
        id: "biglog",
        world: 12,
        icon: "📜",
        title: "Who filled the disk?",
        story:
            "Docker Desktop says its disk is almost full, but docker system df doesn't add up: it doesn't count container logs. Each container's log is a file in Docker's own folder, /var/lib/docker/containers/<container ID>/. Mount that folder into a throwaway alpine container and measure it.",
        goal: "List the log folders' sizes with du (see the hint), find the container with the huge one, and look at its last 5 log lines.",
        setup: (h) => {
            if (!ct(h, "chatty")) new DockerShell(h).exec("docker run -d --name chatty captain/chatty:1.0");
            const c = ct(h, "chatty");
            if (c) c.logBytes = 9.4 * GB;
        },
        hint: (h) => ((duOf(h, "chatty") ?? 0) >= GB ? "docker logs --tail 5 chatty   (the folder name is the container ID; docker ps shows its first 12 characters)" : DU),
        check: (h, r) => (duOf(h, "chatty") ?? 0) >= GB && r?.verb === "logs" && r.extra?.container === "chatty",
        learned:
            "9.4G of DEBUG lines from chatty. By default the json-file log driver keeps everything, forever, until the container is removed. A chatty app (or a crash loop) can fill a disk in days.",
        quiz: { question: "Does docker system df include container logs?", options: ["No, they're files under /var/lib/docker/containers", "Yes, under Containers", "Yes, under Build Cache"], answer: 0 },
        solve: [DU, "docker logs --tail 5 chatty"],
    },
    {
        id: "rotate",
        world: 12,
        icon: "♻",
        title: "Rotate the logs",
        story:
            "Removing the container deletes its log. Run it again with log rotation: --log-opt max-size=10m --log-opt max-file=3 keeps at most three 10 MB files. Give it a few seconds to write, then measure again.",
        goal: "Remove chatty, run it again with max-size=10m and max-file=3, and check its log size with du.",
        hint: (h) => {
            const c = ct(h, "chatty");
            if (c && !c.logOpts?.["max-size"]) return "docker rm -f chatty";
            if (!c) return RUN_CHATTY_ROTATED;
            return DU;
        },
        check: (h) => {
            const c = ct(h, "chatty");
            const size = duOf(h, "chatty");
            return !!c?.logOpts?.["max-size"] && isRunning(h, "chatty") && size !== undefined && size > 10 * MB && size <= 31 * MB;
        },
        learned:
            "It keeps writing, but the log stays under 30 MB: Docker rotates the file and deletes the oldest. Set it once for every container in Docker's daemon.json (log-opts), use the local log driver (it rotates by default), or in compose: logging: options: max-size: 10m.",
        quiz: { question: "max-size=10m with max-file=3 keeps at most…", options: ["About 30 MB of logs per container", "10 MB in total for all containers", "3 log lines"], answer: 0 },
        solve: ["docker rm -f chatty", RUN_CHATTY_ROTATED, { waitFor: (h) => (ct(h, "chatty")?.logBytes ?? 0) > 20 * MB }, DU],
    },
    {
        id: "prunesafe",
        world: 12,
        icon: "🧽",
        title: "Clean up, keep the data",
        story:
            "Time to free space without losing anything important. docker system df -v shows every image, container, volume and the build cache. Then prune only what's safe: dangling images and the build cache. docker system prune -a --volumes would also delete unused named volumes.",
        goal: "Look at docker system df -v, then remove dangling images and the build cache, keeping project_pgdata.",
        hint: (h) => {
            if (!h.memo.sawDfV) return "docker system df -v";
            const used = new Set(h.containers.map((c) => c.imageId));
            if (h.images.some((i) => !i.tags.length && !used.has(i.id))) return "docker image prune -f";
            if (Object.keys(h.buildCache).length) return "docker builder prune -f";
            return "docker system df";
        },
        check: (h, r) => {
            if (r?.verb === "system-df" && r.extra?.verbose) h.memo.sawDfV = true;
            const used = new Set(h.containers.map((c) => c.imageId));
            return !!h.memo.sawDfV && !h.images.some((i) => !i.tags.length && !used.has(i.id)) && Object.keys(h.buildCache).length === 0 && h.volumes.some((v) => v.name === "project_pgdata");
        },
        learned:
            "Dangling images (<none>) and build cache are always safe to delete: they come back with the next pull or build (just slower). Volumes hold data that doesn't come back. docker volume prune only removes anonymous volumes, unless you add -a.",
        quiz: { question: "Which of these can lose your database?", options: ["docker system prune -a --volumes", "docker image prune -f", "docker builder prune -f"], answer: 0 },
        solve: ["docker system df -v", "docker image prune -f", "docker builder prune -f"],
    },
    {
        id: "diffcp",
        world: 12,
        icon: "🔍",
        title: "What changed inside?",
        story:
            "At 2 a.m. someone fixed a bug by editing a file inside the running v21 container. That change lives only in v21's writable layer, and it's lost the next time the container is replaced. Find what changed and save the file to your project so it can go into Git.",
        goal: "See what changed in v21 with docker diff, then copy the changed file to ./hotfix.js with docker cp.",
        setup: (h) => {
            if (!ct(h, "v21")) new DockerShell(h).exec("docker run -d --name v21 -p 3011:3000 myapp:2.1");
            const c = ct(h, "v21");
            if (c) {
                c.fs["/app/server.js"] = HOTFIX_JS;
                c.fs["/tmp/hotfix-notes.txt"] = "edited server.js in place, restart not needed\n";
            }
        },
        hint: (h) => (h.memo.sawDiff ? "docker cp v21:/app/server.js ./hotfix.js" : "docker diff v21"),
        check: (h, r) => {
            if (r?.verb === "diff" && r.extra?.container === "v21") h.memo.sawDiff = true;
            return !!h.memo.sawDiff && (h.files["hotfix.js"] ?? "").includes("HOTFIX");
        },
        learned:
            "C /app/server.js (changed) and A /tmp/hotfix-notes.txt (added). hotfix.js is now in Files. The proper fix: put the change in the code, build a new image and deploy it. Containers should be cattle, not pets, and --read-only stops this from happening at all.",
        quiz: { question: "A file edited inside a running container is kept…", options: ["Only until that container is removed", "In the image", "In the registry"], answer: 0 },
        solve: ["docker diff v21", "docker cp v21:/app/server.js ./hotfix.js"],
    },
    {
        id: "events",
        world: 12,
        icon: "🗓",
        title: "What happened last night?",
        story:
            "The nightly report job, nightly, didn't produce a report. Its logs stop in the middle with no error. The Docker daemon records what happens to every container: created, started, killed, died. docker events can look back in time.",
        goal: "Show the last 24 hours of events for nightly with docker events --since 24h --until now --filter container=nightly.",
        setup: (h) => {
            if (ct(h, "nightly")) return;
            const img = h.imageByRef("captain/report:1.0") ?? h.pull("captain/report:1.0").image!;
            const t0 = h.now - 7 * 3600;
            const c: Container = { id: h.hex(64), name: "nightly", imageId: img.id, imageRef: "captain/report:1.0", cmd: ["report"], state: "exited", exitCode: 137, oomKilled: true, created: t0, startedAt: t0 + 1, finishedAt: t0 + 95, ports: [], env: [], mounts: [], restart: "no", memoryMi: 128, user: "root", workdir: "/app", fs: {}, logs: [{ t: t0 + 1, err: false, text: "building monthly report: loading 1.2 million rows into memory..." }], networks: ["bridge"], ips: {}, restartCount: 0, autoRemove: false, labels: {} };
            h.containers.push(c);
            const ev = (t: number, action: string, attrs: Record<string, string> = {}) => h.events.push({ t, type: "container", action, id: c.id, attrs: { image: c.imageRef, name: c.name, ...attrs } });
            ev(t0, "create");
            ev(t0 + 1, "start");
            ev(t0 + 95, "oom");
            ev(t0 + 95, "die", { exitCode: "137" });
            h.events.sort((a, b) => a.t - b.t);
        },
        hint: "docker events --since 24h --until now --filter container=nightly",
        check: (_h, r) => r?.verb === "events" && !!(r.extra.events as { action: string; name: string }[] | undefined)?.some((e) => e.action === "oom" && e.name === "nightly"),
        learned:
            "create, start, then oom and die with exitCode=137 a minute and a half later: the kernel killed it for going over its 128 MB limit, which is why the log just stops. docker inspect shows OOMKilled too. Monitoring tools read this same event stream.",
        quiz: { question: "A container's log stops with no error. A good next step is…", options: ["docker events (or inspect) to see how it died", "docker system prune", "docker pull"], answer: 0 },
        solve: ["docker events --since 24h --until now --filter container=nightly"],
    },

    // ================= World 14: From Docker to AWS =================
    {
        id: "immutable",
        world: 13,
        icon: "🔏",
        title: "Tags that don't move",
        story:
            "In ECR, anyone with push rights can push a different image under an existing tag, and production changes under you. An immutable repository refuses that: a tag means one image, forever. Turn it on, then try to overwrite myapp:1.4.",
        goal: "Make the myapp repository immutable, see a push of a different image as 1.4 fail, then push it as 1.5.",
        hint: (h) => {
            if (!h.aws.repos.myapp?.immutable) return IMMUTABLE;
            if (!h.memo.immutableRefused) return h.imageByRef(ECR_IMAGE)?.id === h.imageByRef("myapp:3.0")?.id ? `docker push ${ECR_IMAGE}` : `docker tag myapp:3.0 ${ECR_IMAGE}`;
            return h.imageByRef(`${ECR}/myapp:1.5`) ? `docker push ${ECR}/myapp:1.5` : `docker tag myapp:3.0 ${ECR}/myapp:1.5`;
        },
        check: (h, r) => {
            if (r?.verb === "push" && (r.extra.push as { immutable?: boolean } | undefined)?.immutable) h.memo.immutableRefused = true;
            return !!h.aws.repos.myapp?.immutable && !!h.memo.immutableRefused && !!h.registry[`${ECR}/myapp:1.5`];
        },
        learned:
            '"cannot be overwritten because the repository is immutable". Every release gets a new tag, and 1.4 always means the same image. For even more certainty, deploy by digest (myapp@sha256:…).',
        quiz: { question: "In an immutable repository you push a new image as an existing tag. What happens?", options: ["The push is refused", "The tag moves to the new image", "Both images keep the tag"], answer: 0 },
        solve: [IMMUTABLE, `docker tag myapp:3.0 ${ECR_IMAGE}`, `docker push ${ECR_IMAGE}`, `docker tag myapp:3.0 ${ECR}/myapp:1.5`, `docker push ${ECR}/myapp:1.5`],
    },
    {
        id: "lifecycle",
        world: 13,
        icon: "🗑",
        title: "Lifecycle policy",
        story:
            "Every build pushes another image, and ECR storage costs money. A lifecycle policy expires old images automatically. lifecycle.json (in Files) keeps the 2 newest. Preview it before you apply it: lifecycle rules don't ask which images are still in use.",
        goal: "List the images, preview lifecycle.json, then apply it with put-lifecycle-policy.",
        files: { "lifecycle.json": LIFECYCLE_JSON },
        hint: (h) => {
            if (!h.memo.lcPreviewed) return h.aws.repos.myapp?.preview ? "aws ecr get-lifecycle-policy-preview --repository-name myapp" : "aws ecr start-lifecycle-policy-preview --repository-name myapp --lifecycle-policy-text file://lifecycle.json";
            return "aws ecr put-lifecycle-policy --repository-name myapp --lifecycle-policy-text file://lifecycle.json";
        },
        check: (h, r) => {
            if (r?.verb === "aws ecr get-lifecycle-policy-preview" && r.ok) h.memo.lcPreviewed = true;
            return !!h.memo.lcPreviewed && !!h.aws.repos.myapp?.lifecycle && !h.registry[ECR_IMAGE];
        },
        learned:
            "The preview listed 1.4, the oldest, and the policy expired it. prod on your laptop still runs 1.4, but nothing could pull it again. Real policies keep more images, and use tagPrefixList to protect release tags while expiring untagged or dev images quickly.",
        quiz: { question: "Why preview a lifecycle policy first?", options: ["It may delete images that are still deployed", "Previews are required", "It's faster"], answer: 0 },
        solve: ["aws ecr describe-images --repository-name myapp", "aws ecr start-lifecycle-policy-preview --repository-name myapp --lifecycle-policy-text file://lifecycle.json", "aws ecr get-lifecycle-policy-preview --repository-name myapp", "aws ecr put-lifecycle-policy --repository-name myapp --lifecycle-policy-text file://lifecycle.json"],
    },
    {
        id: "taskdef",
        world: 13,
        icon: "📋",
        title: "An ECS task definition",
        story:
            "Amazon ECS runs containers for you, and Fargate means you don't manage any servers. A task definition is ECS's docker run: image, CPU and memory (-m), portMappings (-p), environment (-e), and logConfiguration (awslogs sends the logs to CloudWatch). taskdef.json (in Files) is ready except for the image.",
        goal: `Put your image (${ECR}/myapp:1.5) in taskdef.json and register it.`,
        files: { "taskdef.json": TASKDEF_JSON },
        fix: { label: "✏️ Fill in the image for me", file: "taskdef.json", apply: setTaskImage("1.5") },
        hint: (h) => (/REPLACE_WITH_YOUR_IMAGE/.test(h.files["taskdef.json"] ?? "") ? `Replace REPLACE_WITH_YOUR_IMAGE in taskdef.json with ${ECR}/myapp:1.5 (or use the button below), Save. Then: ${REGISTER}` : REGISTER),
        check: (h) => !!tdImage(h) && !!h.registry[tdImage(h)!],
        learned:
            "Revision 1 of the myapp family. Task definitions are versioned: every change registers a new revision, and you can roll back to an old one. cpu 256 is a quarter of a vCPU, memory 512 is MiB.",
        quiz: { question: "Which part of a task definition is like docker run -p 3000:3000?", options: ["portMappings", "environment", "cpu"], answer: 0 },
        solve: [setTaskImage("1.5"), REGISTER],
    },
    {
        id: "fargate",
        world: 13,
        icon: "🚀",
        title: "Run it on Fargate",
        story:
            "Start one task from the task definition. Fargate needs a network for it (a subnet in your VPC). The task goes PROVISIONING → PENDING → RUNNING, or it stops. Check on it after a few seconds, and if it stopped, read its logs in CloudWatch.",
        goal: "Run a task, check it with describe-tasks, and read why it stopped with aws logs tail /ecs/myapp.",
        hint: (h) => {
            if (!h.aws.tasks.length) return RUN_TASK;
            if (!h.memo.sawStopped) return DESCRIBE(h);
            return "aws logs tail /ecs/myapp";
        },
        check: (h, r) => {
            if (tasksOf(r)?.some((t) => t.status === "STOPPED")) h.memo.sawStopped = true;
            return !!h.memo.sawStopped && r?.verb === "aws logs tail" && r.lines.some((l) => /exec format error/.test(l.text));
        },
        learned:
            '"Essential container in task exited", and the log says "exec format error": World 9 all over again. 1.5 was built on your arm64 Mac, and Fargate runs X86_64 unless the task definition asks for ARM64 (runtimePlatform: cpuArchitecture).',
        quiz: { question: "Fargate's default CPU architecture is…", options: ["X86_64 (amd64)", "ARM64", "Whatever the image has"], answer: 0 },
        solve: [RUN_TASK, { waitFor: (h) => h.now - (h.aws.tasks[h.aws.tasks.length - 1]?.createdAt ?? h.now) >= 8 }, DESCRIBE, "aws logs tail /ecs/myapp"],
    },
    {
        id: "fargatefix",
        world: 13,
        icon: "✅",
        title: "Fix it and run again",
        story:
            "Build for both CPUs and push a new tag (the repository is immutable, so 1.5 can't be replaced). Point the task definition at it, register revision 2, and run again. (Setting runtimePlatform to ARM64 would work too: Graviton is cheaper.)",
        goal: `Push ${ECR}/myapp:1.6 for linux/amd64 and linux/arm64, use it in taskdef.json, register it, run a task and see it RUNNING.`,
        fix: { label: "✏️ Use 1.6 in taskdef.json for me", file: "taskdef.json", apply: setTaskImage("1.6") },
        hint: (h) => {
            if (!h.registry[`${ECR}/myapp:1.6`]) return `docker buildx build --platform linux/amd64,linux/arm64 -t ${ECR}/myapp:1.6 --push .`;
            if (!/myapp:1\.6/.test(h.files["taskdef.json"] ?? "")) return 'Change the image in taskdef.json to …/myapp:1.6 (or use the button below), Save.';
            if (tdImage(h) !== `${ECR}/myapp:1.6`) return REGISTER;
            const t = h.aws.tasks[h.aws.tasks.length - 1];
            if (!t || t.image !== `${ECR}/myapp:1.6`) return RUN_TASK;
            return DESCRIBE(h);
        },
        check: (_h, r) => !!tasksOf(r)?.some((t) => t.status === "RUNNING" && t.revision >= 2),
        learned:
            "RUNNING on Fargate: the same image you built and ran on your laptop, now on AWS. An ECS service would keep a number of these tasks running behind a load balancer and replace them on every deploy.",
        quiz: { question: "You changed the image in a task definition. What do you register?", options: ["A new revision of the same family", "A new cluster", "Nothing, ECS notices"], answer: 0 },
        solve: [`docker buildx build --platform linux/amd64,linux/arm64 -t ${ECR}/myapp:1.6 --push .`, setTaskImage("1.6"), REGISTER, RUN_TASK, { waitFor: (h) => h.now - (h.aws.tasks[h.aws.tasks.length - 1]?.createdAt ?? h.now) >= 8 }, DESCRIBE],
    },
    {
        id: "kompose",
        world: 13,
        icon: "☸",
        title: "From compose to Kubernetes",
        story:
            "Kubernetes (and Amazon EKS) is the other big way to run containers. kompose turns compose.yaml into Kubernetes files: each service becomes a Deployment (and a Service if it has ports), each volume a PersistentVolumeClaim, each secret a Secret.",
        goal: "Convert compose.yaml with kompose convert -o k8s/ and open one of the files.",
        hint: (h) => (Object.keys(h.files).some((f) => f.startsWith("k8s/")) ? "cat k8s/api-deployment.yaml" : "kompose convert -o k8s/"),
        check: (h, r) => r?.tool === "cat" && /^k8s\/.+\.yaml$/.test((r.args[0] ?? "").replace(/^\.\//, "")) && Object.keys(h.files).filter((f) => f.startsWith("k8s/") && f.endsWith("-deployment.yaml")).length >= 3,
        learned:
            "Deployments, Services, a PVC and a Secret, all in k8s/ (see Files). The ideas are the same: images, ports, environment, volumes, secrets. Kubernetes adds replicas, rolling updates, probes and self-healing. That's EKS Captain's world. You're a Container Hero! 🎉",
        quiz: { question: "A compose service with ports becomes, in Kubernetes…", options: ["A Deployment and a Service", "A Pod only", "A Namespace"], answer: 0 },
        solve: ["kompose convert -o k8s/", "cat k8s/api-deployment.yaml"],
    },

    // ================= World 15: Networking, part 2 =================
    {
        id: "loopback",
        world: 14,
        icon: "🏠",
        title: "Only on this machine",
        story: `-p 8092:80 listens on every network interface of your laptop, so anyone on the office Wi-Fi can open ${LAN}:8092. For a dev database or an admin page, listen only on 127.0.0.1 (loopback): -p 127.0.0.1:8091:80.`,
        goal: `Run nginx as public with -p 8092:80 and as private with -p 127.0.0.1:8091:80. Curl both on ${LAN} (your Wi-Fi address), then private on localhost.`,
        hint: (h) => {
            if (!ct(h, "public")) return RUN_PUBLIC;
            if (!ct(h, "private")) return RUN_PRIVATE;
            if (!h.memo.lanPublic) return `curl ${LAN}:8092`;
            if (!h.memo.lanRefused) return `curl ${LAN}:8091`;
            return "curl localhost:8091";
        },
        check: (h, r) => {
            const x = http(r) as { status?: number; host?: string; port?: number } | undefined;
            if (curlOk(r, "public") && x?.host === LAN) h.memo.lanPublic = true;
            if (r?.tool === "curl" && x?.host === LAN && x.port === 8091 && x.status === 0) h.memo.lanRefused = true;
            return !!h.memo.lanPublic && !!h.memo.lanRefused && curlOk(r, "private") && x?.host !== LAN;
        },
        learned:
            "public answered on the Wi-Fi address, private only on localhost. docker ps shows 0.0.0.0:8092 vs 127.0.0.1:8091. On a server with a public IP, -p 5432:5432 puts your database on the internet, and Docker's rules skip ufw-style firewalls.",
        quiz: { question: "-p 127.0.0.1:5432:5432 means the port can be reached…", options: ["Only from this machine", "From anywhere", "Only from other containers"], answer: 0 },
        solve: [RUN_PUBLIC, RUN_PRIVATE, `curl ${LAN}:8092`, `curl ${LAN}:8091`, "curl localhost:8091"],
    },
    {
        id: "hostnone",
        world: 14,
        icon: "🔌",
        title: "Host and none",
        story:
            "Two special networks. --network host: the container shares the host's network, so nginx's port 80 is the host's port 80, no -p needed (on Docker Desktop, turn on host networking in Settings; on Linux it just works). --network none: no network at all, only the loopback.",
        goal: "Run nginx as hostweb on the host network and curl localhost:80. Then list the interfaces of an alpine container on the none network.",
        hint: (h) => {
            if (!ct(h, "hostweb")) return "docker run -d --name hostweb --network host nginx";
            if (!h.memo.hostCurl) return "curl localhost:80";
            return "docker run --rm --network none alpine ip addr";
        },
        check: (h, r) => {
            if (curlOk(r, "hostweb")) h.memo.hostCurl = true;
            const ifs = h.memo.lastIfaces as { networks: string[]; ifaces: string[] } | undefined;
            return !!h.memo.hostCurl && !!ifs && ifs.networks.includes("none") && ifs.ifaces.length === 1;
        },
        learned:
            "hostweb answered on port 80 without any -p, and the none container only has lo. Host networking is fastest, but there's no isolation and ports can clash. none is for jobs that must not talk to anything, like processing untrusted files.",
        quiz: { question: "With --network host, what does -p 8080:80 do?", options: ["Nothing: published ports are ignored", "Maps 8080 to 80", "Fails to start"], answer: 0 },
        solve: ["docker run -d --name hostweb --network host nginx", "curl localhost:80", "docker run --rm --network none alpine ip addr"],
    },
    {
        id: "hostinternal",
        world: 14,
        icon: "🪞",
        title: "Back to the laptop",
        story:
            "You're running a payments mock on your laptop with npm run dev (port 4000), outside Docker. A container wants to call it. Inside a container, localhost is the container itself. Docker Desktop gives the laptop a name instead: host.docker.internal.",
        goal: "curl localhost:4000 on the laptop, then try localhost:4000 and host.docker.internal:4000 from the client container.",
        setup: (h) => {
            h.hostServices[4000] = { name: "payments-mock", body: '{"service":"payments-mock","status":"ok","note":"running on your laptop, not in Docker"}' };
            if (!ct(h, "client")) new DockerShell(h).exec("docker run -d --name client alpine sleep infinity");
        },
        hint: (h) => {
            if (!h.memo.localCurl) return "curl localhost:4000";
            if (!h.memo.ctLocalFail) return "docker exec client wget -qO- http://localhost:4000";
            return "docker exec client wget -qO- http://host.docker.internal:4000";
        },
        check: (h, r) => {
            if (r?.tool === "curl" && (http(r) as { local?: string } | undefined)?.local === "payments-mock") h.memo.localCurl = true;
            if (r?.verb === "exec" && /localhost:4000/.test(r.raw) && !r.ok) h.memo.ctLocalFail = true;
            return !!h.memo.localCurl && !!h.memo.ctLocalFail && r?.verb === "exec" && r.ok && (r.extra.http as { target?: string } | undefined)?.target === "payments-mock";
        },
        learned:
            'localhost in the container refused: nothing listens on port 4000 inside it. host.docker.internal reached your laptop. On Linux, add it yourself with --add-host=host.docker.internal:host-gateway (compose: extra_hosts).',
        quiz: { question: "Inside a container, localhost means…", options: ["The container itself", "Your laptop", "The Docker daemon"], answer: 0 },
        solve: ["curl localhost:4000", "docker exec client wget -qO- http://localhost:4000", "docker exec client wget -qO- http://host.docker.internal:4000"],
    },
    {
        id: "proxy",
        world: 14,
        icon: "🔀",
        title: "A reverse proxy",
        story:
            "The app runs as 3 replicas, each on its own port. Users want one address. Put nginx in front: it listens on 8080 and passes each request to app:3000, where Docker's DNS returns all three replicas. nginx.conf (in Files) also adds an X-Upstream header showing which replica answered.",
        goal: "Add the proxy service, bring the stack up with --scale app=3, and curl -i localhost:8080 until X-Upstream shows two different replicas.",
        files: { "nginx.conf": NGINX_CONF },
        fix: { label: "✏️ Add the proxy service for me", file: "compose.yaml", apply: addProxy },
        hint: (h) => {
            if (!/  proxy:\n/.test(h.files["compose.yaml"] ?? "")) return "Add a proxy service (nginx:alpine, ports 8080:80, ./nginx.conf mounted at /etc/nginx/conf.d/default.conf) to compose.yaml (or use the button below), Save.";
            if (!isRunning(h, "project-proxy-1") || !isRunning(h, "project-app-3")) return "docker compose up -d --scale app=3";
            return "curl -i localhost:8080";
        },
        check: (h, r) => {
            const up = upstreamOf(r);
            if (up && curlOk(r, "project-proxy-1")) h.memo.upstreams = [...new Set([...(h.memo.upstreams ?? []), up])];
            return (h.memo.upstreams?.length ?? 0) >= 2;
        },
        learned:
            "One port, three replicas, taking turns (round robin). nginx looks app up once, when it starts: after scaling, restart the proxy (docker compose restart proxy) or use its resolver setting. Traefik and Caddy watch Docker and update by themselves.",
        quiz: { question: "Why put a reverse proxy in front of replicas?", options: ["One address, with traffic spread across them", "It makes the image smaller", "Replicas can't publish ports"], answer: 0 },
        solve: [addProxy, "docker compose up -d --scale app=3", "curl -i localhost:8080", "curl -i localhost:8080"],
    },
    {
        id: "segment",
        world: 14,
        icon: "🧱",
        title: "Front and back networks",
        story:
            "Everything shares one network, so the proxy, which faces the internet, can reach the database directly. Split it: a front network for proxy and app, a back network for api, db and adminer. A container can only reach what shares a network with it.",
        goal: "Give the services front and back networks, bring the stack up again (--scale app=3), check that the proxy can't find db, and that localhost:8080 still works.",
        fix: { label: "✏️ Add the two networks for me", file: "compose.yaml", apply: addNetworks },
        hint: (h) => {
            if (!/\nnetworks:\n/.test(h.files["compose.yaml"] ?? "")) return "Add networks: front and back to compose.yaml, and a networks: list to each service (or use the button below), Save.";
            if (!ct(h, "project-proxy-1")?.networks.includes("project_front")) return "docker compose up -d --scale app=3";
            if (!h.memo.proxyNoDb) return "docker compose exec proxy wget -qO- http://db:5432";
            return "curl localhost:8080";
        },
        check: (h, r) => {
            if (r?.verb === "compose exec" && /\bdb\b/.test(r.raw) && r.lines.some((l) => /bad address 'db'/.test(l.text))) h.memo.proxyNoDb = true;
            const proxy = ct(h, "project-proxy-1");
            const db = ct(h, "project-db-1");
            return !!h.memo.proxyNoDb && !!proxy?.networks.includes("project_front") && !!db && !db.networks.includes("project_front") && curlOk(r, "project-proxy-1");
        },
        learned:
            "bad address 'db': from the proxy, the database doesn't exist. The site still works through front. If the proxy is ever broken into, the database is one hop further away. Kubernetes does the same with NetworkPolicies, and AWS with security groups.",
        quiz: { question: "Two containers share no network. Can one reach the other by name?", options: ["No", "Yes, through the default bridge", "Only with -p"], answer: 0 },
        solve: [addNetworks, "docker compose up -d --scale app=3", "docker compose exec proxy wget -qO- http://db:5432", "curl localhost:8080"],
    },
];

export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);
