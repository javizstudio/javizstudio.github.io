// The pretend Docker Hub: which images exist, their layers (shared between tags, like the real ones),
// their config (CMD, ENTRYPOINT, ports…) and which programs they contain.

export type Layer = {
    /** Short digest, shared when two images share a layer */
    id: string;
    size: number;
    createdBy: string;
    /** Files this layer adds (path → content). Only the interesting ones are modelled. */
    files?: Record<string, string>;
};

export type ImageConfig = {
    Cmd?: string[];
    Entrypoint?: string[];
    Env: string[];
    ExposedPorts: number[];
    WorkingDir: string;
    User?: string;
    Healthcheck?: { Test: string[]; Interval?: number; Retries?: number };
};

export type BaseImage = {
    repo: string;
    tags: string[];
    layers: Layer[];
    config: ImageConfig;
    /** Programs available inside (for "executable file not found" errors) */
    bins: string[];
    /** Days since the tag was published (for the CREATED column) */
    ageDays: number;
};

const MB = 1024 * 1024;
const KB = 1024;

const DEBIAN_OS = 'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\nNAME="Debian GNU/Linux"\nVERSION_ID="12"\nID=debian\n';
const ALPINE_OS = 'NAME="Alpine Linux"\nID=alpine\nVERSION_ID=3.20.3\nPRETTY_NAME="Alpine Linux v3.20"\n';
const PASSWD = "root:x:0:0:root:/root:/bin/sh\n";
const debian = (n: number): Layer => ({ id: "a2318d6c47ec", size: 74.8 * MB + n, createdBy: "/bin/sh -c #(nop) ADD file:6b16f0ef in / ", files: { "/etc/os-release": DEBIAN_OS, "/etc/passwd": PASSWD } });
const alpineBase: Layer = { id: "43c4264eed91", size: 7.8 * MB, createdBy: "/bin/sh -c #(nop) ADD file:5758b97d in / ", files: { "/etc/os-release": ALPINE_OS, "/etc/passwd": PASSWD } };
const DEBIAN_BINS = ["sh", "bash", "ls", "cat", "echo", "sleep", "env", "hostname", "whoami", "id", "ps", "apt-get", "mkdir", "rm", "touch", "tar", "df", "du"];
const ALPINE_BINS = ["sh", "ash", "ls", "cat", "echo", "sleep", "env", "hostname", "whoami", "id", "ps", "apk", "wget", "mkdir", "rm", "touch", "tar", "df", "du", "ip", "adduser", "addgroup"];

const NGINX_HTML = `<!DOCTYPE html>
<html>
<head><title>Welcome to nginx!</title></head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and working.</p>
</body>
</html>
`;

const nginxLayers = (alpine: boolean): Layer[] => [
    alpine ? alpineBase : debian(0),
    { id: alpine ? "5e9f1b2c4d01" : "e4fff0779e6d", size: (alpine ? 38.2 : 112.4) * MB, createdBy: "RUN /bin/sh -c set -x && groupadd --system nginx … && apt-get install nginx" },
    { id: alpine ? "6a1c2e3f4b02" : "2a0cb278fd36", size: 1.2 * KB, createdBy: "COPY docker-entrypoint.sh / # buildkit" },
    { id: alpine ? "7b2d3f4a5c03" : "7045d6c32ae2", size: 4 * KB, createdBy: "COPY 10-listen-on-ipv6-by-default.sh /docker-entrypoint.d # buildkit", files: { "/usr/share/nginx/html/index.html": NGINX_HTML, "/etc/nginx/nginx.conf": "worker_processes auto;\nhttp { server { listen 80; root /usr/share/nginx/html; } }\n" } },
];

export const CATALOG: BaseImage[] = [
    {
        repo: "hello-world",
        tags: ["latest", "linux"],
        layers: [{ id: "c1ec31eb5944", size: 13.3 * KB, createdBy: "COPY hello / # buildkit" }],
        config: { Cmd: ["/hello"], Env: ["PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"], ExposedPorts: [], WorkingDir: "/" },
        bins: ["hello"],
        ageDays: 520,
    },
    {
        repo: "nginx",
        tags: ["latest", "1.27", "1.27.2", "1.26", "stable"],
        layers: nginxLayers(false),
        config: { Cmd: ["nginx", "-g", "daemon off;"], Entrypoint: ["/docker-entrypoint.sh"], Env: ["NGINX_VERSION=1.27.2", "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"], ExposedPorts: [80], WorkingDir: "/" },
        bins: [...DEBIAN_BINS, "nginx", "curl"],
        ageDays: 21,
    },
    {
        repo: "nginx",
        tags: ["alpine", "1.27-alpine", "stable-alpine"],
        layers: nginxLayers(true),
        config: { Cmd: ["nginx", "-g", "daemon off;"], Entrypoint: ["/docker-entrypoint.sh"], Env: ["NGINX_VERSION=1.27.2"], ExposedPorts: [80], WorkingDir: "/" },
        bins: [...ALPINE_BINS, "nginx", "curl"],
        ageDays: 21,
    },
    {
        repo: "alpine",
        tags: ["latest", "3.20", "3.19"],
        layers: [alpineBase],
        config: { Cmd: ["/bin/sh"], Env: ["PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"], ExposedPorts: [], WorkingDir: "/" },
        bins: ALPINE_BINS,
        ageDays: 60,
    },
    {
        repo: "busybox",
        tags: ["latest", "1.36"],
        layers: [{ id: "9ad63333ebc9", size: 4.3 * MB, createdBy: "ADD busybox.tar.xz / # buildkit" }],
        config: { Cmd: ["sh"], Env: [], ExposedPorts: [], WorkingDir: "/" },
        bins: ALPINE_BINS.filter((b) => b !== "apk"),
        ageDays: 300,
    },
    {
        repo: "ubuntu",
        tags: ["latest", "24.04", "22.04"],
        layers: [{ id: "ff65ddf9395b", size: 78.1 * MB, createdBy: "/bin/sh -c #(nop) ADD file:bcebbf in / ", files: { "/etc/os-release": 'PRETTY_NAME="Ubuntu 24.04.1 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nID=ubuntu\n', "/etc/passwd": PASSWD } }],
        config: { Cmd: ["/bin/bash"], Env: [], ExposedPorts: [], WorkingDir: "/" },
        bins: DEBIAN_BINS,
        ageDays: 30,
    },
    {
        repo: "node",
        tags: ["20", "latest", "20-bookworm"],
        layers: [debian(1), { id: "b8a35db46e38", size: 48.4 * MB, createdBy: "RUN apt-get install … buildpack-deps" }, { id: "d6a1d0d4b5c2", size: 1.02 * 1024 * MB, createdBy: "RUN /bin/sh -c set -ex … node toolchain, python3, gcc, make" }, { id: "2f3d7a9c8e14", size: 152 * MB, createdBy: "ENV NODE_VERSION=20.18.0 … install node" }],
        config: { Cmd: ["node"], Entrypoint: ["docker-entrypoint.sh"], Env: ["NODE_VERSION=20.18.0"], ExposedPorts: [], WorkingDir: "/" },
        bins: [...DEBIAN_BINS, "node", "npm", "npx", "python3", "gcc", "make", "curl"],
        ageDays: 14,
    },
    {
        repo: "node",
        tags: ["20-alpine", "alpine"],
        layers: [alpineBase, { id: "3c1d9e8f7a21", size: 128 * MB, createdBy: "ENV NODE_VERSION=20.18.0 … install node" }, { id: "4d2e0f9a8b32", size: 5.2 * MB, createdBy: "RUN apk add --no-cache yarn" }],
        config: { Cmd: ["node"], Entrypoint: ["docker-entrypoint.sh"], Env: ["NODE_VERSION=20.18.0"], ExposedPorts: [], WorkingDir: "/" },
        bins: [...ALPINE_BINS, "node", "npm", "npx"],
        ageDays: 14,
    },
    {
        repo: "python",
        tags: ["3.12", "latest"],
        layers: [debian(2), { id: "c4b9a1e2d3f4", size: 900 * MB, createdBy: "RUN apt-get install … build tools" }, { id: "e5c0b2f3a4d5", size: 58 * MB, createdBy: "ENV PYTHON_VERSION=3.12.7 … install python" }],
        config: { Cmd: ["python3"], Env: ["PYTHON_VERSION=3.12.7"], ExposedPorts: [], WorkingDir: "/" },
        bins: [...DEBIAN_BINS, "python", "python3", "pip", "curl"],
        ageDays: 20,
    },
    {
        repo: "python",
        tags: ["3.12-slim", "slim"],
        layers: [debian(3), { id: "f6d1c3a4b5e6", size: 46 * MB, createdBy: "ENV PYTHON_VERSION=3.12.7 … install python" }],
        config: { Cmd: ["python3"], Env: ["PYTHON_VERSION=3.12.7"], ExposedPorts: [], WorkingDir: "/" },
        bins: [...DEBIAN_BINS, "python", "python3", "pip"],
        ageDays: 20,
    },
    {
        repo: "redis",
        tags: ["7", "latest", "7.4", "7-alpine"],
        layers: [debian(4), { id: "a7e2d4b5c6f7", size: 42.5 * MB, createdBy: "RUN … build redis" }],
        config: { Cmd: ["redis-server"], Entrypoint: ["docker-entrypoint.sh"], Env: ["REDIS_VERSION=7.4.1"], ExposedPorts: [6379], WorkingDir: "/data" },
        bins: [...DEBIAN_BINS, "redis-server", "redis-cli"],
        ageDays: 10,
    },
    {
        repo: "postgres",
        tags: ["16", "latest", "16-alpine", "17"],
        layers: [debian(5), { id: "b8f3e5c6d7a8", size: 335 * MB, createdBy: "RUN … apt-get install postgresql-16" }, { id: "c9a4f6d7e8b9", size: 12 * KB, createdBy: "COPY docker-entrypoint.sh /usr/local/bin/ # buildkit" }],
        config: { Cmd: ["postgres"], Entrypoint: ["docker-entrypoint.sh"], Env: ["PG_MAJOR=16", "PGDATA=/var/lib/postgresql/data"], ExposedPorts: [5432], WorkingDir: "/" },
        bins: [...DEBIAN_BINS, "postgres", "psql", "pg_isready"],
        ageDays: 12,
    },
];

// Demo apps for the later worlds (Node.js apps built on node:20-alpine)
const demo = (repo: string, cmd: string, id: string, ports: number[] = [3000], health?: string): BaseImage => ({
    repo,
    tags: ["1.0", "latest"],
    layers: [alpineBase, { id: "3c1d9e8f7a21", size: 128 * MB, createdBy: "ENV NODE_VERSION=20.18.0 … install node" }, { id, size: 6.4 * MB, createdBy: `COPY . /app # buildkit` }],
    config: { Cmd: [cmd], Env: ["NODE_ENV=production"], ExposedPorts: ports, WorkingDir: "/app", ...(health ? { Healthcheck: { Test: ["CMD-SHELL", health], Interval: 5 } } : {}) },
    bins: [...ALPINE_BINS, "node", "npm", cmd],
    ageDays: 7,
});
// Adminer: a web page to look inside databases (a handy dev/debug tool)
CATALOG.push({
    repo: "adminer",
    tags: ["latest", "4", "4.8.1"],
    layers: [alpineBase, { id: "f1a2b3c4d5e6", size: 98 * MB, createdBy: "RUN apk add --no-cache php83 php83-pdo_pgsql …" }, { id: "f2b3c4d5e6f7", size: 480 * KB, createdBy: "COPY adminer.php /var/www/html/index.php # buildkit" }],
    config: { Cmd: ["php", "-S", "[::]:8080", "-t", "/var/www/html"], Entrypoint: ["entrypoint.sh", "docker-php-entrypoint"], Env: ["PHP_VERSION=8.3.13"], ExposedPorts: [8080], WorkingDir: "/var/www/html", User: "adminer" },
    bins: [...ALPINE_BINS, "php", "entrypoint.sh", "docker-php-entrypoint"],
    ageDays: 30,
});

// The Docker CLI in a container (CI jobs use it to talk to the host's Docker through the socket)
CATALOG.push({
    repo: "docker",
    tags: ["cli", "27-cli", "latest"],
    layers: [alpineBase, { id: "e8a2b3c4d5f6", size: 38.6 * MB, createdBy: "COPY /usr/local/bin/docker /usr/local/bin/ # buildkit" }],
    config: { Cmd: ["sh"], Entrypoint: ["docker-entrypoint.sh"], Env: ["DOCKER_VERSION=27.3.1"], ExposedPorts: [], WorkingDir: "/" },
    bins: [...ALPINE_BINS, "docker"],
    ageDays: 9,
});

// Google's distroless Node.js image: Node and its libraries, no shell, no package manager
CATALOG.push({
    repo: "gcr.io/distroless/nodejs20-debian12",
    tags: ["latest", "nonroot"],
    layers: [
        { id: "d1570a5e0b17", size: 2.4 * MB, createdBy: "bazel build //base:static (distroless static base)", files: { "/etc/os-release": 'PRETTY_NAME="Distroless"\nNAME="Debian GNU/Linux"\nVERSION_ID="12"\nID=debian\nHOME_URL="https://github.com/GoogleContainerTools/distroless"\n', "/etc/passwd": "root:x:0:0:root:/root:/sbin/nologin\nnonroot:x:65532:65532:nonroot:/home/nonroot:/sbin/nologin\n" } },
        { id: "d2681b6f1c28", size: 17.9 * MB, createdBy: "bazel build //base:cc (glibc, libssl, libstdc++)" },
        { id: "d3792c7a2d39", size: 98.6 * MB, createdBy: "bazel build //nodejs:nodejs20", files: { "/nodejs/bin/node": "\u007fELF (node 20.18.0)" } },
    ],
    config: { Entrypoint: ["/nodejs/bin/node"], Env: ["PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"], ExposedPorts: [], WorkingDir: "/" },
    bins: [],
    ageDays: 3,
});

CATALOG.push(
    // Connects to Postgres at $DB_HOST with $DB_PASSWORD, then serves the number of notes on :3000
    demo("captain/notes-api", "notes-api", "a1b2c3d4e5f6"),
    // Builds a report and needs about 300 MiB of memory
    demo("captain/report", "report", "b2c3d4e5f6a7", []),
    // Leaks memory: grows by about 25 MiB every few seconds
    demo("captain/leaky", "leaky", "c3d4e5f6a7b8"),
    // Logs every request at debug level: its log file grows fast
    demo("captain/chatty", "chatty", "d4e5f6a7b8c9"),
);

export function findBase(ref: string): { base: BaseImage; tag: string; repo: string } | undefined {
    const { repo, tag } = splitRef(ref);
    const base = CATALOG.find((b) => b.repo === repo && b.tags.includes(tag));
    return base ? { base, tag, repo } : undefined;
}

/** "nginx" → nginx:latest, "docker.io/library/nginx:1.27" → nginx:1.27 */
export function splitRef(ref: string): { repo: string; tag: string } {
    let r = ref.replace(/^docker\.io\//, "").replace(/^library\//, "");
    const at = r.indexOf("@");
    if (at >= 0) r = r.slice(0, at);
    const colon = r.lastIndexOf(":");
    if (colon > r.lastIndexOf("/")) return { repo: r.slice(0, colon), tag: r.slice(colon + 1) };
    return { repo: r, tag: "latest" };
}

export const fmtSize = (bytes: number): string => {
    if (bytes >= 1000 * MB) return `${(bytes / (1024 * MB)).toFixed(2)}GB`;
    if (bytes >= MB) return `${(bytes / MB).toFixed(bytes >= 100 * MB ? 0 : 1)}MB`;
    if (bytes >= KB) return `${(bytes / KB).toFixed(1)}kB`;
    return `${Math.round(bytes)}B`;
};

export const SIZES = { MB, KB };
