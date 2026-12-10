// What the programs inside the simulated images do. Real images are far richer; these are just enough to teach Compose.

export type Connect = {
    /** Name of the environment variable that holds the host (or a full URL when `url` is set) */
    host: string;
    port?: string;
    defPort: number;
    user?: string;
    pass?: string;
    /** Env var holding the path of a file with the password (the "_FILE" convention) */
    passFile?: string;
    url?: string;
    /** The table that must exist in the database, else the program exits */
    table?: string;
    label: string;
};

export type Program = {
    kind: "postgres" | "redis" | "web" | "app" | "job" | "sleeper";
    /** The container port the program listens on */
    listen?: number;
    /** Seconds from start until it accepts connections */
    ready: number;
    /** Text answered to HTTP requests (apps) */
    body?: string;
    requireEnv?: string[];
    connects?: Connect[];
    job?: { secs: number; creates?: string };
    dataDir?: string;
    webRoot?: string;
    tools: string[];
};

export const BUILTIN: Record<string, Program> = {
    postgres: { kind: "postgres", listen: 5432, ready: 5, dataDir: "/var/lib/postgresql/data", tools: ["pg_isready", "psql"] },
    redis: { kind: "redis", listen: 6379, ready: 1, dataDir: "/data", tools: ["redis-cli"] },
    nginx: { kind: "web", listen: 80, ready: 1, webRoot: "/usr/share/nginx/html", tools: ["curl", "wget"] },
    adminer: { kind: "web", listen: 8080, ready: 2, body: "Adminer: database login page", tools: ["wget"] },
    alpine: { kind: "sleeper", ready: 0, tools: ["wget"] },
    busybox: { kind: "sleeper", ready: 0, tools: ["wget"] },
};

/** "acme/shop-api:1.0" -> "acme/shop-api", "postgres:16" -> "postgres" */
export function imageKey(ref: string): string {
    return ref.replace(/@sha256:.*$/, "").replace(/:[^/:]+$/, "");
}

export const NGINX_WELCOME = "Welcome to nginx!";
