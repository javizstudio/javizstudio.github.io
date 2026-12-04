// Missions for Docker Captain. They run on the offline engine in lib/docker-sim.

import type { DockerHost, ExecResult } from "@/lib/docker-sim";
import type { SimMission, SimWorld } from "../components/sim";

export const WORLDS: readonly SimWorld[] = [
    { icon: "🐣", title: "First containers", summary: "docker run, ps and ps -a, detached containers, publishing ports, logs, exec, stop and rm." },
    { icon: "📦", title: "Images", summary: "Pulling tags, image IDs and layers, alpine vs full images, why stopped containers keep images, disk usage and prune." },
    { icon: "🛠", title: "Dockerfile", summary: "Build an image for a Node.js app, the layer cache and instruction order, .dockerignore, a non-root USER, multi-stage builds." },
    { icon: "💾", title: "Data", summary: "Environment variables, data lost with the container, named volumes, bind mounts to your laptop, backing up a volume." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🐳", title: "Deckhand" },
    { from: 10, icon: "📦", title: "Packer" },
    { from: 15, icon: "🛠", title: "Builder" },
    { from: 20, icon: "⚓", title: "Docker Captain" },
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
        learned: "backup/pgdata.tgz is on your laptop now (see the Files tab). The same trick works the other way round to restore it: tar xzf into a new volume. You finished Docker Captain's first four worlds! 🎉",
        quiz: { question: "What did --rm do?", options: ["Removed the container after it finished", "Removed the volume", "Removed the image"], answer: 0 },
        solve: ["docker run --rm -v pgdata:/data -v ./backup:/backup alpine tar czf /backup/pgdata.tgz /data"],
    },
];

export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);
