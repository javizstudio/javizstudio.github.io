// The cheat sheet shown in the game, and the honest list of what the simulators leave out.

export type Sheet = { title: string; icon: string; rows: [string, string][] };

export const COMPOSE_SHEET: Sheet[] = [
    {
        title: "A service",
        icon: "🧱",
        rows: [
            ["image: postgres:16", "Use a ready-made image from a registry."],
            ["build: ./api", "Build an image from ./api/Dockerfile. Use it for your own code."],
            ['ports: ["8080:80"]', "HOST:CONTAINER. Port 8080 on your laptop goes to port 80 in the container."],
            ['ports: ["127.0.0.1:5433:5432"]', "Open the port on your laptop only, not on your network."],
            ['ports: ["3000-3002:3000"]', "A range of host ports, one per replica."],
            ["environment: { A: 1 }", "Variables inside the container. Also written as a list: - A=1."],
            ["env_file: [api.env]", "Load many variables from a file. `environment:` wins on a clash."],
            ["restart: unless-stopped", "no (default), always, on-failure[:N], unless-stopped. Retries wait 1, 2, 4 ... seconds."],
            ["profiles: [tools]", "Start only with --profile tools."],
            ["deploy: { replicas: 3 }", "Run 3 copies. Do not set container_name. Do not fix one host port."],
        ],
    },
    {
        title: "Networks and names",
        icon: "🕸",
        rows: [
            ["db  (the service name)", "Every service is reachable by its name, from containers on the same network."],
            ["localhost", "Inside a container this is the container itself, never another service."],
            ["networks: [front, back]", "Which networks a service joins. No key means the project's default network."],
            ["DB_PORT=5432", "Between containers use the container port, not the published one."],
            ["no shared network", "No DNS and no route: ENOTFOUND."],
        ],
    },
    {
        title: "Data",
        icon: "💾",
        rows: [
            ["pgdata:/var/lib/postgresql/data", "Named volume. Declare it under top-level volumes:. Survives down."],
            ["./site:/usr/share/nginx/html:ro", "Bind mount. A laptop folder. Edits show at once. Starts with ./ or /."],
            ["/data", "Anonymous volume. A new one after every down and up. Avoid."],
            ["container files", "Survive stop and start. Lost with down."],
            ["down", "Removes containers and networks. Keeps named volumes."],
            ["down -v", "Also removes named and anonymous volumes. The data is gone."],
        ],
    },
    {
        title: "Start order",
        icon: "⏳",
        rows: [
            ["depends_on: [db]", "Waits until db has STARTED. Not until it is ready."],
            ["condition: service_healthy", "Waits for a passing healthcheck. db needs a healthcheck:."],
            ["condition: service_completed_successfully", "Waits for a job to exit 0 (migrations)."],
            ['test: ["CMD-SHELL", "pg_isready -U postgres"]', "The check runs inside the container."],
            ["interval: 5s  retries: 3", "How often to check (default 30s), and how many fails mean unhealthy."],
            ["start_period: 10s", "Failures in the first 10 seconds do not count."],
        ],
    },
    {
        title: "Variables and secrets",
        icon: "🔐",
        rows: [
            ["${VAR}", "Filled from .env or your shell. Missing: empty string and a warning."],
            ["${VAR:-default}", "Use default when VAR is unset or empty."],
            ["${VAR:?message}", "Stop with the message when VAR is unset or empty."],
            ["$$", "A literal dollar sign."],
            [".env", "Fills ${VARS} in compose.yaml. It is NOT sent into containers."],
            ["secrets: { pw: { file: ./pw.txt } }", "A file mounted at /run/secrets/pw. Read it with POSTGRES_PASSWORD_FILE."],
            ["POSTGRES_PASSWORD", "Used only when the data folder is empty. After that the volume keeps the old one."],
            ["version: \"3.8\"", "Obsolete. Compose ignores it and warns. Leave it out."],
        ],
    },
    {
        title: "Commands",
        icon: "⌨",
        rows: [
            ["docker compose up -d", "Create and start everything, in the background."],
            ["docker compose up -d --scale api=3", "Change the number of copies."],
            ["docker compose --profile tools up -d", "Include services of a profile."],
            ["docker compose -f compose.yaml up -d", "Use only the named file (no override)."],
            ["docker compose ps [-a]", "List containers. -a includes stopped ones."],
            ["docker compose logs [svc]", "Show the logs."],
            ["docker compose exec svc cmd", "Run a command in a running container."],
            ["docker compose config [-q]", "Show the final merged file. -q only checks it."],
            ["docker compose stop | start | restart", "Keep the containers, change what runs."],
            ["docker compose down [-v]", "Remove it all. -v also removes volumes."],
        ],
    },
];

export const CI_SHEET: Sheet[] = [
    {
        title: "Workflow file",
        icon: "🚦",
        rows: [
            ["on: [push, pull_request]", "Events that start the workflow. `push: { branches: [main] }` filters."],
            ["jobs: { test: { ... } }", "Jobs run in parallel, each on its own fresh machine."],
            ["runs-on: ubuntu-latest", "The machine type. Required."],
            ["needs: [lint, test]", "Wait for these jobs. They must succeed, or this job is skipped."],
            ["if: github.ref == 'refs/heads/main'", "Run the job or step only when this is true."],
            ["steps: - uses: ... / - run: ...", "uses runs an action, run runs shell commands (stops at the first failure)."],
            ["continue-on-error: true", "A failing step does not fail the job."],
        ],
    },
    {
        title: "Expressions",
        icon: "🧮",
        rows: [
            ["${{ github.ref }}", "refs/heads/main for a push to main. refs/pull/N/merge for a pull request."],
            ["${{ github.sha }}", "The commit hash."],
            ["${{ github.event_name }}", "push or pull_request."],
            ["${{ matrix.node }}", "The current matrix value."],
            ["${{ secrets.NAME }}", "A secret. Masked as *** in logs, but only when it matches exactly."],
            ["== != && || ! ( )", "Comparisons and logic. Text compares without caring about case."],
            ["success() failure() always()", "Status checks. if: failure() runs after a failed step. A plain if means success() && ..."],
            ["contains() startsWith() hashFiles()", "Helpers. hashFiles('**/package-lock.json') is the hash of the lock file."],
        ],
    },
    {
        title: "Speed and reuse",
        icon: "⚡",
        rows: [
            ["setup-node with cache: npm", "Cache npm downloads, keyed by the lock file hash."],
            ["actions/cache with key: ...", "Cache any folder. Put hashFiles(...) in the key, so changes refresh it."],
            ["strategy: { matrix: { node: [18, 20, 22] } }", "One job per value, in parallel."],
            ["fail-fast: false", "Let the other matrix jobs finish after one fails (default is to cancel them)."],
            ["upload-artifact / download-artifact", "Pass files between jobs. Same name in both."],
            ["npm ci in every job", "Each job starts empty. Install what the job needs."],
        ],
    },
    {
        title: "Ship it",
        icon: "🚢",
        rows: [
            ["env: { TOKEN: ${{ secrets.TOKEN }} }", "Give a secret to a step. Do not paste secrets into run: text."],
            ["never echo, base64 or rev a secret", "Masking catches only the exact text."],
            ["docker/login-action", "Log in to a registry before pushing."],
            ["permissions: { packages: write }", "Needed for GITHUB_TOKEN to push to ghcr.io."],
            ["tags: ghcr.io/${{ github.repository }}:${{ github.sha }}", "One image per commit."],
            ["environment: production", "Waits for the environment's rules, such as required reviewers."],
            ["smoke test, then if: failure() rollback", "Check after deploying. Roll back when the check fails. Keep the run red."],
        ],
    },
];

export const COMPOSE_SIMPLIFIED = [
    "Time is simulated. `up` plays a timeline in seconds, then the clock jumps 60 seconds ahead. `ps` and `logs` show that moment.",
    "Programs inside images are tiny scripts: Postgres takes 5 seconds to be ready, and your api connects to its database 1 second after it starts.",
    "Restarts wait 1, 2, 4, 8 ... seconds (up to 60). Real Docker starts near 100 ms and doubles, and resets after a container runs for 10 seconds.",
    "`up` is always detached. There is no image pulling, no real build, and `run`, `pull`, `push` are missing.",
    "Postgres and Redis are simulated: psql knows CREATE TABLE, INSERT INTO ... VALUES and SELECT. Redis writes to /data at once (real Redis saves on a timer or on shutdown).",
    "Only variables in .env fill ${VARS}. Your shell's variables are not read. Anchors (&a, *a) and `extends`/`include` are not supported.",
    "Error messages follow the real ones, but are shortened.",
];

export const CI_SIMPLIFIED = [
    "This is a GitHub Actions-style subset, not the real service. Nothing leaves your browser.",
    "Supported: on (push, pull_request, branches), env, permissions, jobs, runs-on, needs, if, strategy.matrix (with include, exclude, fail-fast), environment, steps with uses, run, with, env, if, continue-on-error, ${{ }} expressions.",
    "Not supported: reusable workflows, services and containers, concurrency, schedules, step and job outputs, `[ ]` in expressions, < and > comparisons.",
    "Step times are fixed (checkout 3 s, setup-node 4 s, npm ci 40 s cold or 10 s with a cache, npm test 30 s, build 25 s, Docker build 45 s, push 10 s ...), so every run gives the same numbers.",
    "Commands are pretend: npm, docker, ./deploy.sh and ./smoke-test.sh follow simple rules. Other commands take 2 seconds and succeed.",
    "A cache is saved only when the job succeeds, and only becomes visible to later runs (or later jobs).",
    "A secret is masked when its exact text appears. Encoded or reversed text is not masked, as in real life.",
];
