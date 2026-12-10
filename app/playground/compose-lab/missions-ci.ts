// CI/CD missions (part 2). The player edits .github/workflows/ci.yml and runs it on simulated events.

import { newWorld, parseWorkflow, type CiEvent, type JobResult, type RunResult } from "./ci";
import { WORKFLOW_FILE } from "./check";
import type { CiMission, CiScenario } from "./types";

const FILE = { name: WORKFLOW_FILE };
const W = WORKFLOW_FILE;
const push = (branch: string, sha: string, repo?: CiEvent["repo"], approve?: boolean): CiEvent => ({ event: "push", branch, sha, repo, approve });
const pr = (sha: string, repo?: CiEvent["repo"]): CiEvent => ({ event: "pull_request", branch: "feature-x", sha, repo });
const MAIN = push("main", "c0ffee1");

const job = (run: RunResult, id: string) => run.jobs.filter((j) => j.id === id);
const stepsOf = (run: RunResult) => run.jobs.flatMap((j) => j.steps);
const logOf = (run: RunResult) => stepsOf(run).flatMap((s) => s.log).join("\n");
const failedAt = (run: RunResult) => {
    const j = run.jobs.find((x) => x.status === "failure");
    const s = j?.steps.find((x) => x.status === "failure");
    return j ? `Job "${j.key}" failed${s ? ` at step "${s.name}": ${s.log[s.log.length - 1] ?? ""}` : ""}.` : `The run ended as ${run.status}.`;
};
const ok = (run: RunResult, what: string): string | null => (run.status === "success" ? null : `${what}: ${failedAt(run)}`);
const first = (...xs: (string | null)[]) => xs.find((x) => x !== null) ?? null;
const sc = (title: string, events: CiEvent[], expect: CiScenario["expect"], patch?: CiScenario["patch"]): CiScenario => ({ title, events, expect, patch });
const m = (x: CiMission) => x;
const st = (j: JobResult | undefined) => j?.status ?? "missing";

const HEAD = (on = "[push, pull_request]") => `name: CI\non: ${on}\njobs:\n`;
const CHECKOUT = "      - uses: actions/checkout@v4\n";
const jobYaml = (id: string, steps: string, extra = "") => `  ${id}:\n${extra}    runs-on: ubuntu-latest\n    steps:\n${steps}`;
const NODE = (extra = "") => `      - uses: actions/setup-node@v4\n        with:\n          node-version: 20\n${extra}`;
const TESTJOB = (extra = "") => jobYaml("test", `${CHECKOUT}${NODE("          cache: npm\n")}      - run: npm ci\n      - run: npm test\n`, extra);

export const ciMissions: CiMission[] = [
    // ===== World 6: pipelines =====
    m({
        part: "ci",
        id: "first-workflow",
        world: 6,
        icon: "🚦",
        title: "Your first workflow",
        story: "A workflow lives in .github/workflows/ci.yml. GitHub reads it and runs it when something happens (an event). This one is broken: GitHub says the file is not valid. It should also run on pull requests, not only on pushes.",
        goal: "Make the workflow valid, and run the tests on every push AND every pull request.",
        hint: "Every job needs `runs-on:` (the kind of machine, for example ubuntu-latest). For both events write `on: [push, pull_request]`.",
        learned: "A workflow has `on` (the events), `jobs`, and each job has `runs-on` and `steps`. A step is either `uses:` (a ready-made action) or `run:` (a shell command).",
        quiz: { question: "What does `runs-on: ubuntu-latest` choose?", options: ["The branch to build", "The kind of machine that runs the job", "The Node.js version"], answer: 1 },
        repo: () => newWorld(),
        files: [FILE],
        start: { [W]: "name: CI\non: push\njobs:\n  test:\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - run: npm test\n" },
        solution: { [W]: HEAD() + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) },
        wrong: [
            { why: "runs-on is still missing", patch: { [W]: HEAD() + "  test:\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - run: npm test\n" } },
            { why: "valid, but pull requests do not trigger it", patch: { [W]: HEAD("push") + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) } },
            { why: "a step with neither run nor uses", patch: { [W]: HEAD() + jobYaml("test", `${CHECKOUT}      - name: Tests\n`) } },
        ],
        play: [
            { label: "Push to main", event: MAIN },
            { label: "Open a pull request", event: pr("b2b2b2b") },
        ],
        scenarios: [
            sc("A push to main runs and passes", [MAIN], (r) => ok(r.runs[0], "Push")),
            sc("A pull request runs and passes", [pr("b2b2b2b")], (r) => (r.runs[0].triggered ? ok(r.runs[0], "Pull request") : "A pull request did not start the workflow. Add pull_request to `on:`.")),
        ],
    }),
    m({
        part: "ci",
        id: "fail-fast",
        world: 6,
        icon: "⚡",
        title: "Fail fast",
        story: "The tests are broken on this commit. The pipeline builds the app and a Docker image first (70 seconds), and only then runs the tests. You wait more than two minutes to learn something you could know in one.",
        goal: "When the tests fail, the run must end within 70 seconds and never reach the Docker build. When they pass, everything still runs.",
        hint: "Put the cheap, likely-to-fail steps first. Run `npm test` right after `npm ci`, before the build steps.",
        learned: "Order steps and jobs so the fastest, most informative checks run first. A failure stops the job at once, so the slow steps after it never run.",
        quiz: { question: "A step fails. What happens to the steps after it by default?", options: ["They still run", "They are skipped", "They run twice"], answer: 1 },
        repo: () => newWorld(),
        files: [FILE],
        start: { [W]: HEAD() + jobYaml("ci", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n      - run: docker build -t shop .\n      - run: npm test\n`) },
        solution: { [W]: HEAD() + jobYaml("ci", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n      - run: npm run build\n      - run: docker build -t shop .\n`) },
        wrong: [
            { why: "tests still after the Docker build", patch: { [W]: HEAD() + jobYaml("ci", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n      - run: npm test\n      - run: docker build -t shop .\n`) } },
            { why: "the tests were deleted", patch: { [W]: HEAD() + jobYaml("ci", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n      - run: docker build -t shop .\n`) } },
        ],
        play: [
            { label: "Push (tests pass)", event: push("main", "a1a1a1a") },
            { label: "Push (tests fail)", event: push("main", "b2b2b2b", { testsPass: false }) },
        ],
        scenarios: [
            sc("With failing tests the run ends within 70 seconds and no Docker build runs", [push("main", "b2b2b2b", { testsPass: false })], (r) => {
                const run = r.runs[0];
                if (run.status !== "failure") return "The run should fail when the tests fail.";
                const docker = stepsOf(run).find((s) => /docker build/.test(s.name) && s.status !== "skipped");
                if (docker) return "The Docker build still ran although the tests failed.";
                return run.total <= 70 ? null : `The run took ${run.total} seconds before it failed. It must be 70 or less.`;
            }),
            sc("With passing tests the tests, build and image all run", [push("main", "a1a1a1a")], (r) => first(ok(r.runs[0], "Push"), /Tests: 20 passed/.test(logOf(r.runs[0])) ? null : "The tests did not run.", stepsOf(r.runs[0]).some((s) => /docker build/.test(s.name) && s.status === "success") ? null : "The Docker build did not run.")),
        ],
    }),
    m({
        part: "ci",
        id: "needs-parallel",
        world: 6,
        icon: "🔀",
        title: "Jobs side by side",
        story: "Lint, test and build run one after another, like a chain: 198 seconds in total. Lint and test do not need each other. The build needs both of them to be green.",
        goal: "Run lint and test in parallel. The build waits for both. If lint or test fails, the build must be skipped. The whole run should take 150 seconds or less.",
        hint: "Remove `needs: lint` from the test job. Give build `needs: [lint, test]`.",
        learned: "Jobs run in parallel unless `needs:` links them. `needs: [a, b]` waits for both and the job is skipped when one of them fails. Total time is the longest path, not the sum.",
        quiz: { question: "Job build has `needs: [lint, test]` and lint fails. What happens to build?", options: ["It runs anyway", "It is skipped", "It runs twice"], answer: 1 },
        repo: () => newWorld(),
        files: [FILE],
        start: {
            [W]:
                HEAD() +
                jobYaml("lint", `${CHECKOUT}      - run: npm ci\n      - run: npm run lint\n`) +
                jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`, "    needs: lint\n") +
                jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n`, "    needs: test\n"),
        },
        solution: {
            [W]:
                HEAD() +
                jobYaml("lint", `${CHECKOUT}      - run: npm ci\n      - run: npm run lint\n`) +
                jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) +
                jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n`, "    needs: [lint, test]\n"),
        },
        wrong: [
            { why: "build does not wait for lint", patch: { [W]: HEAD() + jobYaml("lint", `${CHECKOUT}      - run: npm ci\n      - run: npm run lint\n`) + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n`, "    needs: test\n") } },
            { why: "build has no needs at all", patch: { [W]: HEAD() + jobYaml("lint", `${CHECKOUT}      - run: npm ci\n      - run: npm run lint\n`) + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n`) } },
        ],
        play: [
            { label: "Push (all green)", event: MAIN },
            { label: "Push (lint fails)", event: push("main", "b2b2b2b", { lintPass: false }) },
        ],
        scenarios: [
            sc("All green: the whole run takes 150 seconds or less", [MAIN], (r) => first(ok(r.runs[0], "Push"), r.runs[0].total <= 150 ? null : `The run took ${r.runs[0].total} seconds. Run lint and test in parallel.`)),
            sc("Lint fails: build is skipped", [push("main", "b2b2b2b", { lintPass: false })], (r) => (st(job(r.runs[0], "build")[0]) === "skipped" ? null : `build is "${st(job(r.runs[0], "build")[0])}". It must be skipped when lint fails.`)),
            sc("Tests fail: build is skipped", [push("main", "c3c3c3c", { testsPass: false })], (r) => (st(job(r.runs[0], "build")[0]) === "skipped" ? null : `build is "${st(job(r.runs[0], "build")[0])}". It must be skipped when the tests fail.`)),
        ],
    }),
    m({
        part: "ci",
        id: "deploy-main",
        world: 6,
        icon: "🎯",
        title: "Deploy only from main",
        story: "Every pull request deploys to production, even when it is just an experiment. Tests should run everywhere. Deploys should happen only for pushes to the main branch.",
        goal: "Run the tests on every push and pull request. Deploy only after a push to main.",
        hint: "Keep the triggers as they are. Add `if: github.ref == 'refs/heads/main'` to the deploy job.",
        learned: "`if:` on a job decides whether it runs. github.ref is the branch (refs/heads/main). For a pull request it is refs/pull/N/merge, so the check also keeps pull requests out.",
        quiz: { question: "Which condition limits a job to the main branch?", options: ["if: github.ref == 'refs/heads/main'", "if: github.branch == main", "on: main"], answer: 0 },
        repo: () => newWorld(),
        files: [FILE],
        start: {
            [W]: "name: CI\non:\n  push:\n  pull_request:\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n"),
        },
        solution: {
            [W]: "name: CI\non:\n  push:\n  pull_request:\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n    if: github.ref == 'refs/heads/main'\n"),
        },
        wrong: [
            { why: "only pushes to main trigger the workflow, so branches get no tests", patch: { [W]: "name: CI\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n") } },
            { why: "pushes to any branch still deploy", patch: { [W]: "name: CI\non:\n  push:\n  pull_request:\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n    if: github.event_name == 'push'\n") } },
            { why: "wrong branch name", patch: { [W]: "name: CI\non:\n  push:\n  pull_request:\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n    if: github.ref == 'refs/heads/master'\n") } },
        ],
        play: [
            { label: "Push to main", event: MAIN },
            { label: "Push to a branch", event: push("feature-x", "d4d4d4d") },
            { label: "Open a pull request", event: pr("b2b2b2b") },
        ],
        scenarios: [
            sc("A pull request tests but does not deploy", [pr("b2b2b2b")], (r) => first(job(r.runs[0], "test")[0]?.status === "success" ? null : "The tests did not run on the pull request.", st(job(r.runs[0], "deploy")[0]) === "skipped" ? null : `deploy is "${st(job(r.runs[0], "deploy")[0])}" on a pull request. It must be skipped.`)),
            sc("A push to another branch tests but does not deploy", [push("feature-x", "d4d4d4d")], (r) => first(r.runs[0].triggered ? null : "Pushes to other branches no longer start the workflow.", job(r.runs[0], "test")[0]?.status === "success" ? null : "The tests did not run.", st(job(r.runs[0], "deploy")[0]) === "skipped" ? null : "deploy ran for a branch that is not main.")),
            sc("A push to main deploys that commit", [MAIN], (r) => first(ok(r.runs[0], "Push to main"), r.world.deployed.production?.version === "c0ffee1" ? null : "Nothing was deployed after the push to main.")),
        ],
    }),

    // ===== World 7: faster pipelines =====
    m({
        part: "ci",
        id: "cache-deps",
        world: 7,
        icon: "🗃",
        title: "Cache the dependencies",
        story: "Every run downloads the same npm packages again. `npm ci` takes 40 seconds on a cold machine. With a cache it takes 10. The cache must change when package-lock.json changes, or you will test with old packages.",
        goal: "Make the second run with the same lock file take 55 seconds or less. A changed lock file must NOT reuse the old cache.",
        hint: "Under setup-node's `with:` add `cache: npm`. It builds the cache key from the hash of your lock file for you.",
        learned: "Cache the package folder with a key that includes the hash of the lock file (hashFiles). Same lock file: cache hit and a fast install. New lock file: new key, a fresh install. A fixed key would serve stale packages.",
        quiz: { question: "Why does the cache key include hashFiles('package-lock.json')?", options: ["So the cache is replaced when dependencies change", "To make the key shorter", "GitHub requires it"], answer: 0 },
        repo: () => newWorld(),
        files: [FILE],
        start: { [W]: HEAD() + jobYaml("test", `${CHECKOUT}${NODE()}      - run: npm ci\n      - run: npm test\n`) },
        solution: { [W]: HEAD() + TESTJOB() },
        wrong: [
            { why: "a cache with a fixed key never refreshes", patch: { [W]: HEAD() + jobYaml("test", `${CHECKOUT}      - uses: actions/cache@v4\n        with:\n          path: ~/.npm\n          key: npm-cache\n${NODE()}      - run: npm ci\n      - run: npm test\n`) } },
            { why: "setup-node cache before checkout cannot find the lock file", patch: { [W]: HEAD() + jobYaml("test", `${NODE("          cache: npm\n")}${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) } },
        ],
        play: [
            { label: "Push (same lock file)", event: push("main", "a1a1a1a") },
            { label: "Push (new lock file)", event: push("main", "b2b2b2b", { lockHash: "ffee11" }) },
        ],
        scenarios: [
            sc(
                "Run 1 is cold, run 2 (same lock file) takes 55 seconds or less",
                [push("main", "a1a1a1a"), push("main", "b2b2b2b")],
                (r) => first(ok(r.runs[0], "First run"), ok(r.runs[1], "Second run"), r.runs[1].total <= 55 ? null : `The second run took ${r.runs[1].total} seconds. The cache did not help.`),
            ),
            sc(
                "A changed lock file installs fresh (no stale cache)",
                [push("main", "a1a1a1a"), push("main", "b2b2b2b", { lockHash: "ffee11" })],
                (r) => first(ok(r.runs[1], "Run with the new lock file"), r.runs[1].total >= 70 ? null : `The run with a NEW lock file took only ${r.runs[1].total} seconds, so it reused the old cache. Put hashFiles(...) in the key.`),
            ),
        ],
    }),
    m({
        part: "ci",
        id: "matrix",
        world: 7,
        icon: "🧮",
        title: "One job, three Node versions",
        story: "The library must work on Node 18, 20 and 22. A bug shows only on Node 18. Copy-pasting three jobs is long. A matrix makes one job run once per version, in parallel.",
        goal: "Test on Node 18, 20 and 22 at the same time (the run must stay under 90 seconds). A failure on Node 18 must be reported.",
        hint: "Add `strategy:` with `matrix:` and `node: [18, 20, 22]` to the job. Then use `node-version: ${{ matrix.node }}` in setup-node.",
        learned: "`strategy.matrix` runs the job once per combination, in parallel, so the total time stays about the same. Use `${{ matrix.name }}` inside the job. `fail-fast` (default true) cancels the other runs after the first failure.",
        quiz: { question: "How do you read the current matrix value inside a step?", options: ["$matrix.node", "${{ matrix.node }}", "{{ node }}"], answer: 1 },
        repo: () => newWorld(),
        files: [FILE],
        start: { [W]: HEAD() + TESTJOB() },
        solution: { [W]: HEAD() + "  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        node: [18, 20, 22]\n    steps:\n" + `${CHECKOUT}      - uses: actions/setup-node@v4\n        with:\n          node-version: \${{ matrix.node }}\n          cache: npm\n      - run: npm ci\n      - run: npm test\n` },
        wrong: [
            { why: "the matrix exists but setup-node ignores it", patch: { [W]: HEAD() + "  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        node: [18, 20, 22]\n    steps:\n" + `${CHECKOUT}${NODE("          cache: npm\n")}      - run: npm ci\n      - run: npm test\n` } },
            { why: "only two versions", patch: { [W]: HEAD() + "  test:\n    runs-on: ubuntu-latest\n    strategy:\n      matrix:\n        node: [20, 22]\n    steps:\n" + `${CHECKOUT}      - uses: actions/setup-node@v4\n        with:\n          node-version: \${{ matrix.node }}\n          cache: npm\n      - run: npm ci\n      - run: npm test\n` } },
        ],
        play: [
            { label: "Push (all Node versions fine)", event: MAIN },
            { label: "Push (breaks on Node 18)", event: push("main", "b2b2b2b", { failingNode: ["18"] }) },
        ],
        scenarios: [
            sc("Three jobs run in parallel and finish within 90 seconds", [MAIN], (r) => {
                const names = job(r.runs[0], "test").map((j) => j.key).sort();
                if (names.join("|") !== "test (18)|test (20)|test (22)") return `The matrix made these jobs: ${names.join(", ") || "none"}. Expected test (18), test (20), test (22).`;
                return first(ok(r.runs[0], "Push"), r.runs[0].total <= 90 ? null : `The run took ${r.runs[0].total} seconds. Matrix jobs run in parallel.`);
            }),
            sc("A bug on Node 18 is reported", [push("main", "b2b2b2b", { failingNode: ["18"] })], (r) => {
                const j = job(r.runs[0], "test").find((x) => x.key === "test (18)");
                if (!j) return "There is no test (18) job.";
                return j.status === "failure" && r.runs[0].status === "failure" ? null : "The failure on Node 18 was not caught. Does setup-node use ${{ matrix.node }}?";
            }),
        ],
    }),
    m({
        part: "ci",
        id: "artifacts",
        world: 7,
        icon: "📦",
        title: "Hand files to the next job",
        story: "The build job makes the dist/ folder. The deploy job needs it, but it fails: dist/ not found. Each job runs on a brand new machine, so files do not travel by themselves. Artifacts carry them.",
        goal: "Upload dist/ at the end of the build job, and download it at the start of the deploy job.",
        hint: "Build job: `uses: actions/upload-artifact@v4` with `name: dist` and `path: dist`. Deploy job: `uses: actions/download-artifact@v4` with `name: dist`, before `./deploy.sh`.",
        learned: "Jobs do not share a disk. upload-artifact saves files from one job, download-artifact restores them in another that comes later (`needs:`). Use the same name in both.",
        quiz: { question: "Job build creates dist/. Why can't job deploy see it?", options: ["Every job runs on its own fresh machine", "dist/ is deleted by GitHub", "needs: hides files"], answer: 0 },
        repo: () => newWorld({ deployNeedsDist: true }),
        files: [FILE],
        start: {
            [W]: "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: build\n"),
        },
        solution: {
            [W]:
                "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" +
                jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n      - uses: actions/upload-artifact@v4\n        with:\n          name: dist\n          path: dist\n`) +
                jobYaml("deploy", "      - uses: actions/download-artifact@v4\n        with:\n          name: dist\n      - run: ./deploy.sh\n", "    needs: build\n"),
        },
        wrong: [
            { why: "download without an upload", patch: { [W]: "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n`) + jobYaml("deploy", "      - uses: actions/download-artifact@v4\n        with:\n          name: dist\n      - run: ./deploy.sh\n", "    needs: build\n") } },
            { why: "uploading a folder that does not exist", patch: { [W]: "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n      - uses: actions/upload-artifact@v4\n        with:\n          name: dist\n          path: build\n`) + jobYaml("deploy", "      - uses: actions/download-artifact@v4\n        with:\n          name: dist\n      - run: ./deploy.sh\n", "    needs: build\n") } },
            { why: "different artifact names", patch: { [W]: "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("build", `${CHECKOUT}      - run: npm ci\n      - run: npm run build\n      - uses: actions/upload-artifact@v4\n        with:\n          name: dist\n          path: dist\n`) + jobYaml("deploy", "      - uses: actions/download-artifact@v4\n        with:\n          name: site\n      - run: ./deploy.sh\n", "    needs: build\n") } },
        ],
        play: [{ label: "Push to main", event: MAIN }],
        scenarios: [sc("The release builds, passes the folder on and deploys", [MAIN], (r) => first(ok(r.runs[0], "Release"), r.world.deployed.production?.version === "c0ffee1" ? null : "Nothing was deployed."))],
    }),

    // ===== World 8: ship it =====
    m({
        part: "ci",
        id: "secrets-logs",
        world: 8,
        icon: "🙈",
        title: "Keep secrets out of the logs",
        story: "Someone added a \"debug\" step to see if the token is set. GitHub hides secrets in logs by replacing them with ***, but only when the text matches exactly. The debug step encodes the token with base64, so the log shows it in a form GitHub cannot recognise.",
        goal: "No form of DEPLOY_TOKEN may appear in the log, and the deploy must still log in. Pass the secret to the script through `env:`, not pasted into `run:`.",
        hint: "Delete the debug step. For the deploy step use `run: ./deploy.sh` with `env:` and `DEPLOY_TOKEN: ${{ secrets.DEPLOY_TOKEN }}`.",
        learned: "Masking only hides exact matches. Never print, encode or transform a secret. Give secrets to a step with `env:`, so they are not pasted into the script text (which is risky for shell injection and visible in the step header).",
        quiz: { question: "Why is the base64 of a secret dangerous in a log?", options: ["GitHub masks only the exact secret, not encoded forms", "base64 is slow", "It changes the secret"], answer: 0 },
        repo: () => newWorld({ secrets: { DEPLOY_TOKEN: "tok_live_9f8e7d6c5b4a" } }),
        files: [FILE],
        start: {
            [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - name: Debug the token\n        run: echo "\${{ secrets.DEPLOY_TOKEN }}" | base64\n      - run: ./deploy.sh --token \${{ secrets.DEPLOY_TOKEN }}\n`),
        },
        solution: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - run: ./deploy.sh\n        env:\n          DEPLOY_TOKEN: \${{ secrets.DEPLOY_TOKEN }}\n`) },
        wrong: [
            { why: "reversing the token still leaks it", patch: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - name: Debug the token\n        run: echo "\${{ secrets.DEPLOY_TOKEN }}" | rev\n      - run: ./deploy.sh\n        env:\n          DEPLOY_TOKEN: \${{ secrets.DEPLOY_TOKEN }}\n`) } },
            { why: "the token is not given to the deploy at all", patch: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - run: ./deploy.sh\n`) } },
            { why: "no leak, but the secret is still pasted into the script", patch: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - run: ./deploy.sh --token \${{ secrets.DEPLOY_TOKEN }}\n`) } },
        ],
        play: [{ label: "Push to main", event: MAIN }],
        scenarios: [
            sc("The deploy logs in and the log has no trace of the token", [MAIN], (r) => {
                const tok = "tok_live_9f8e7d6c5b4a";
                const text = logOf(r.runs[0]);
                const forms = [tok, btoa(tok), [...tok].reverse().join("")];
                const leak = forms.find((f) => text.includes(f));
                if (leak) return `The log contains the secret in a readable form: ${leak.slice(0, 12)}...`;
                return first(ok(r.runs[0], "Deploy"), r.world.deployed.production ? null : "The deploy did not happen.");
            }),
            sc("No secret is pasted into a run: script", [MAIN], (_r, wf) => {
                const p = parseWorkflow(wf);
                if (!p.ok) return p.error;
                const bad = p.wf.jobs.flatMap((j) => j.steps).find((s) => s.run && /secrets\./.test(s.run));
                return bad ? "A `run:` script contains ${{ secrets.… }}. Pass it with env: instead." : null;
            }),
        ],
    }),
    m({
        part: "ci",
        id: "build-push",
        world: 8,
        icon: "🐳",
        title: "Build and push the image",
        story: "The pipeline builds the Docker image but never pushes it, and the tag is `latest`, which changes meaning every time. You want one image per commit, tagged with the commit hash, pushed to GitHub's registry (ghcr.io) from main only.",
        goal: "On a push to main, push ghcr.io/acme/shop:<commit sha>. On a pull request, build only and push nothing.",
        hint: "Add `permissions: packages: write`, a docker/login-action step for ghcr.io (password: ${{ secrets.GITHUB_TOKEN }}), and set `push: ${{ github.event_name == 'push' }}` and `tags: ghcr.io/${{ github.repository }}:${{ github.sha }}`.",
        learned: "To push you need: a login, permission to write packages (for GITHUB_TOKEN), and a tag that names the registry. Tag with the commit SHA so every image is traceable. Push only from trusted events.",
        quiz: { question: "Why tag images with the commit SHA instead of latest?", options: ["It is shorter", "Each image can be traced back and never changes", "ghcr.io requires it"], answer: 1 },
        repo: () => newWorld(),
        files: [FILE],
        start: {
            [W]: "name: Image\non:\n  push:\n    branches: [main]\n  pull_request:\njobs:\n" + jobYaml("image", `${CHECKOUT}      - uses: docker/setup-buildx-action@v3\n      - uses: docker/build-push-action@v6\n        with:\n          context: .\n          push: false\n          tags: ghcr.io/acme/shop:latest\n`),
        },
        solution: {
            [W]:
                "name: Image\non:\n  push:\n    branches: [main]\n  pull_request:\npermissions:\n  contents: read\n  packages: write\njobs:\n" +
                jobYaml(
                    "image",
                    `${CHECKOUT}      - uses: docker/setup-buildx-action@v3\n      - uses: docker/login-action@v3\n        with:\n          registry: ghcr.io\n          username: \${{ github.actor }}\n          password: \${{ secrets.GITHUB_TOKEN }}\n      - uses: docker/build-push-action@v6\n        with:\n          context: .\n          push: \${{ github.event_name == 'push' }}\n          tags: ghcr.io/\${{ github.repository }}:\${{ github.sha }}\n`,
                ),
        },
        wrong: [
            {
                why: "push without logging in",
                patch: { [W]: "name: Image\non:\n  push:\n    branches: [main]\n  pull_request:\npermissions:\n  packages: write\njobs:\n" + jobYaml("image", `${CHECKOUT}      - uses: docker/build-push-action@v6\n        with:\n          push: true\n          tags: ghcr.io/\${{ github.repository }}:\${{ github.sha }}\n`) },
            },
            {
                why: "logged in, but GITHUB_TOKEN cannot write packages",
                patch: { [W]: "name: Image\non:\n  push:\n    branches: [main]\n  pull_request:\njobs:\n" + jobYaml("image", `${CHECKOUT}      - uses: docker/login-action@v3\n        with:\n          registry: ghcr.io\n          username: \${{ github.actor }}\n          password: \${{ secrets.GITHUB_TOKEN }}\n      - uses: docker/build-push-action@v6\n        with:\n          push: true\n          tags: ghcr.io/\${{ github.repository }}:\${{ github.sha }}\n`) },
            },
            {
                why: "pushes the moving latest tag",
                patch: { [W]: "name: Image\non:\n  push:\n    branches: [main]\n  pull_request:\npermissions:\n  packages: write\njobs:\n" + jobYaml("image", `${CHECKOUT}      - uses: docker/login-action@v3\n        with:\n          registry: ghcr.io\n          username: \${{ github.actor }}\n          password: \${{ secrets.GITHUB_TOKEN }}\n      - uses: docker/build-push-action@v6\n        with:\n          push: true\n          tags: ghcr.io/acme/shop:latest\n`) },
            },
            {
                why: "pull requests push images too",
                patch: { [W]: "name: Image\non:\n  push:\n    branches: [main]\n  pull_request:\npermissions:\n  packages: write\njobs:\n" + jobYaml("image", `${CHECKOUT}      - uses: docker/login-action@v3\n        with:\n          registry: ghcr.io\n          username: \${{ github.actor }}\n          password: \${{ secrets.GITHUB_TOKEN }}\n      - uses: docker/build-push-action@v6\n        with:\n          push: true\n          tags: ghcr.io/\${{ github.repository }}:\${{ github.sha }}\n`) },
            },
        ],
        play: [
            { label: "Push to main", event: MAIN },
            { label: "Open a pull request", event: pr("b2b2b2b") },
        ],
        scenarios: [
            sc("A push to main pushes ghcr.io/acme/shop:<sha>", [MAIN], (r) => first(ok(r.runs[0], "Push"), r.world.registry.includes("ghcr.io/acme/shop:c0ffee1") ? null : `The registry has: ${r.world.registry.join(", ") || "nothing"}. Expected ghcr.io/acme/shop:c0ffee1.`)),
            sc("A pull request builds but pushes nothing", [pr("b2b2b2b")], (r) => first(ok(r.runs[0], "Pull request"), r.world.registry.length === 0 ? null : `The pull request pushed ${r.world.registry.join(", ")}.`)),
        ],
    }),
    m({
        part: "ci",
        id: "approval",
        world: 8,
        icon: "🛂",
        title: "A human says yes",
        story: "Production deploys must wait for a person to approve. GitHub does this with environments: the repository owner has set up an environment called `production` that needs a reviewer. The deploy job does not use it yet, so it goes straight out.",
        goal: "The deploy job must pause with a review request. After approval it deploys.",
        hint: "Add `environment: production` to the deploy job.",
        learned: "A job with `environment: production` waits for the environment's rules (required reviewers, wait timer) before it starts. Secrets can also be limited to one environment.",
        quiz: { question: "Which job key makes a deploy wait for required reviewers?", options: ["needs: production", "environment: production", "if: approved"], answer: 1 },
        repo: () => newWorld({ environments: { production: { approval: true } } }),
        files: [FILE],
        start: { [W]: "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n") },
        solution: { [W]: "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n    environment: production\n") },
        wrong: [
            { why: "an environment without rules", patch: { [W]: "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n    environment: staging\n") } },
            { why: "a condition is not an approval", patch: { [W]: "name: Release\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("test", `${CHECKOUT}      - run: npm ci\n      - run: npm test\n`) + jobYaml("deploy", "      - run: ./deploy.sh\n", "    needs: test\n    if: github.ref == 'refs/heads/main'\n") } },
        ],
        play: [
            { label: "Push to main (nobody approves)", event: MAIN },
            { label: "Push to main (approved)", event: push("main", "c0ffee2", undefined, true) },
        ],
        scenarios: [
            sc("Nobody has approved yet: the run waits and nothing is deployed", [MAIN], (r) => first(r.runs[0].status === "waiting" ? null : `The run is "${r.runs[0].status}", it should be waiting for a review.`, r.world.deployed.production ? "Production was deployed without approval." : null)),
            sc("After approval the deploy runs", [push("main", "c0ffee2", undefined, true)], (r) => first(ok(r.runs[0], "Approved push"), job(r.runs[0], "deploy")[0]?.waitedFor === "production" ? null : "The deploy job never waited for the production environment.", r.world.deployed.production?.version === "c0ffee2" ? null : "Nothing was deployed after approval.")),
        ],
    }),
    m({
        part: "ci",
        id: "rollback",
        world: 8,
        icon: "⏪",
        title: "Roll back a bad deploy",
        story: "Production runs version v1. A new commit deploys fine as far as the pipeline can tell, but it is broken: the health check fails. The pipeline still ends green, and customers see errors.",
        goal: "After the deploy run ./smoke-test.sh. If it fails, roll back with ./deploy.sh --rollback. A bad commit must leave production on v1 and the run red. A good commit must stay deployed.",
        hint: "Add a step `run: ./smoke-test.sh` after the deploy. Then a step with `if: failure()` that runs `./deploy.sh --rollback`.",
        learned: "A deploy is not done until a health check says so. `if: failure()` runs a step only when an earlier step failed: perfect for rollback. The run stays red so people notice, while production is safe again.",
        quiz: { question: "A step has `if: failure()`. When does it run?", options: ["Always", "Only when an earlier step in the job failed", "Only when the job succeeded"], answer: 1 },
        repo: () => newWorld({ deployed: { production: { version: "v1" } }, versionHealth: { v1: true } }),
        files: [FILE],
        start: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - run: ./deploy.sh\n`) },
        solution: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - run: ./deploy.sh\n      - run: ./smoke-test.sh\n      - name: Roll back\n        if: failure()\n        run: ./deploy.sh --rollback\n`) },
        wrong: [
            { why: "no smoke test, so nothing fails", patch: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - run: ./deploy.sh\n      - name: Roll back\n        if: failure()\n        run: ./deploy.sh --rollback\n`) } },
            { why: "rollback always runs, even after a good deploy", patch: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - run: ./deploy.sh\n      - run: ./smoke-test.sh\n      - name: Roll back\n        if: always()\n        run: ./deploy.sh --rollback\n`) } },
            { why: "continue-on-error hides the failure, so the rollback never runs", patch: { [W]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n" + jobYaml("deploy", `${CHECKOUT}      - run: ./deploy.sh\n      - run: ./smoke-test.sh\n        continue-on-error: true\n      - name: Roll back\n        if: failure()\n        run: ./deploy.sh --rollback\n`) } },
        ],
        play: [
            { label: "Push a good commit", event: push("main", "good2", { healthy: true }) },
            { label: "Push a bad commit", event: push("main", "bad1", { healthy: false }) },
        ],
        scenarios: [
            sc("A bad commit: production is back on v1 and the run is red", [push("main", "bad1", { healthy: false })], (r) => first(r.runs[0].status === "failure" ? null : `The run is "${r.runs[0].status}". It should be red (failure) so the team notices.`, r.world.deployed.production?.version === "v1" ? null : `Production runs "${r.world.deployed.production?.version}". It should be back on v1.`)),
            sc("A good commit stays deployed and the run is green", [push("main", "good2", { healthy: true })], (r) => first(ok(r.runs[0], "Good commit"), r.world.deployed.production?.version === "good2" ? null : `Production runs "${r.world.deployed.production?.version}". The good commit should stay deployed.`)),
        ],
    }),
];
