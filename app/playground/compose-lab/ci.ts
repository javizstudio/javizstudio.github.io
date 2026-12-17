// A pipeline simulator for a GitHub Actions-style workflow file.
//
// What it understands: on (push, pull_request, with branches / branches-ignore), env, permissions, jobs, runs-on, needs,
// if, strategy.matrix (cross product, include, exclude), fail-fast, environment (with approval), steps with name, uses,
// with, run, env, if, continue-on-error, ${{ }} expressions, secrets with log masking, caches, artifacts, docker login and
// build-push, and a tiny deploy / smoke test / rollback world.
// What it does NOT do: reusable workflows, services, containers, concurrency groups, schedules, step outputs, outputs of jobs,
// real shell. Step times are fixed numbers from STEP_TIMES below, so results are the same every run.

import { expand, evalExpr, isTrue, type Ctx, type Fns } from "./expr";
import { isObj, readYaml } from "./yaml-lite";

/** Seconds. Chosen to be plausible, and simple enough to add up by hand. */
export const T = {
    setupJob: 2,
    checkout: 3,
    setupNode: 4,
    setupBuildx: 3,
    login: 2,
    cacheHit: 2,
    cacheMiss: 1,
    cacheSave: 3,
    installCold: 40,
    installWarm: 10,
    lint: 8,
    test: 30,
    testFail: 20,
    build: 25,
    dockerBuild: 45,
    dockerBuildCached: 15,
    push: 10,
    upload: 3,
    download: 2,
    deploy: 15,
    smoke: 5,
    quick: 1,
    other: 2,
    approvalWait: 60,
} as const;

export type Status = "success" | "failure" | "skipped" | "cancelled" | "waiting" | "pending";

export type Repo = {
    lockHash: string;
    testsPass: boolean;
    lintPass: boolean;
    /** Node versions whose tests fail (a bug that only shows on old Node) */
    failingNode: string[];
    /** Does this commit work once deployed? */
    healthy: boolean;
};

export type CiEvent = {
    event: "push" | "pull_request";
    branch: string;
    sha: string;
    repo?: Partial<Repo>;
    /** Someone approves a waiting environment (after T.approvalWait seconds) */
    approve?: boolean;
};

export type Deployment = { version: string; previous?: string };

export type CiWorld = {
    /** cache key -> run number and second when it was saved */
    caches: Record<string, { run: number; at: number }>;
    registry: string[];
    deployed: Record<string, Deployment>;
    versionHealth: Record<string, boolean>;
    secrets: Record<string, string>;
    environments: Record<string, { approval: boolean }>;
    /** Does GITHUB_TOKEN get write access to packages by default? Real new repos: no. */
    tokenCanWritePackages: boolean;
    /** deploy.sh needs the built dist/ folder on the machine */
    deployNeedsDist: boolean;
    runs: number;
    repository: string;
};

export const newWorld = (over: Partial<CiWorld> = {}): CiWorld => ({
    caches: {},
    registry: [],
    deployed: {},
    versionHealth: {},
    secrets: {},
    environments: {},
    tokenCanWritePackages: false,
    deployNeedsDist: false,
    runs: 0,
    repository: "acme/shop",
    ...over,
});

export type StepResult = { name: string; status: "success" | "failure" | "skipped" | "cancelled"; start: number; dur: number; log: string[] };
export type JobResult = {
    key: string;
    id: string;
    name: string;
    matrix?: Record<string, string>;
    needs: string[];
    status: Status;
    start: number;
    end: number;
    steps: StepResult[];
    waitedFor?: string;
};
export type RunResult = {
    ok: boolean;
    /** a problem with the file itself (like GitHub's "Invalid workflow file") */
    error?: string;
    /** false when the workflow does not listen for this event */
    triggered: boolean;
    status: Status;
    jobs: JobResult[];
    total: number;
    artifacts: string[];
    /** every log line of the run, masked */
    log: string[];
};

const EVENTS = ["push", "pull_request", "workflow_dispatch", "schedule", "release", "workflow_call", "pull_request_target"];
const TOP_KEYS = ["name", "run-name", "on", "env", "permissions", "jobs", "defaults", "concurrency"];
const JOB_KEYS = ["name", "runs-on", "needs", "if", "strategy", "environment", "steps", "env", "permissions", "outputs", "timeout-minutes", "continue-on-error", "defaults", "concurrency", "services", "container"];
const STEP_KEYS = ["name", "id", "uses", "run", "with", "env", "if", "continue-on-error", "shell", "working-directory", "timeout-minutes"];

type Step = { name: string; uses?: string; run?: string; with: Record<string, string>; env: Record<string, string>; if?: string; continueOnError: boolean };
type JobDef = {
    id: string;
    name: string;
    runsOn: string;
    needs: string[];
    ifExpr?: string;
    environment?: string;
    steps: Step[];
    env: Record<string, string>;
    permissions: Record<string, string> | "write-all" | "read-all" | undefined;
    matrix: Record<string, string>[] | null;
    failFast: boolean;
};

const strMap = (v: unknown): Record<string, string> => (isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === null ? "" : String(x)])) : {});

export type Workflow = { name: string; triggers: Record<string, { branches?: string[]; branchesIgnore?: string[] }>; env: Record<string, string>; permissions: JobDef["permissions"]; jobs: JobDef[] };

/** Read and check a workflow file. The messages follow what GitHub shows. */
export function parseWorkflow(text: string): { ok: true; wf: Workflow } | { ok: false; error: string } {
    const bad = (m: string) => ({ ok: false as const, error: m });
    const r = readYaml(text);
    if (!r.ok) return bad(r.error);
    const doc = r.value;
    if (!isObj(doc)) return bad("Invalid workflow file: the file must be a YAML mapping with `on` and `jobs`.");
    for (const k of Object.keys(doc)) if (!TOP_KEYS.includes(k)) return bad(`Invalid workflow file: Unexpected value '${k}'`);
    if (doc.on === undefined || doc.on === null) return bad("Invalid workflow file: No event triggers defined in `on`");
    const triggers: Workflow["triggers"] = {};
    const on = doc.on;
    const addTrigger = (name: string, cfg: unknown) => {
        if (!EVENTS.includes(name)) throw new Error(`Invalid workflow file: Unexpected value '${name}' in \`on\`. Known events here: push, pull_request, workflow_dispatch`);
        const o = isObj(cfg) ? cfg : {};
        const list = (k: string) => (Array.isArray(o[k]) ? (o[k] as unknown[]).map(String) : typeof o[k] === "string" ? [String(o[k])] : undefined);
        triggers[name] = { branches: list("branches"), branchesIgnore: list("branches-ignore") };
    };
    try {
        if (typeof on === "string") addTrigger(on, null);
        else if (Array.isArray(on)) on.forEach((n) => addTrigger(String(n), null));
        else if (isObj(on)) Object.entries(on).forEach(([n, c]) => addTrigger(n, c));
        else return bad("Invalid workflow file: `on` must be an event name, a list or a mapping");
    } catch (e) {
        return bad((e as Error).message);
    }
    if (!isObj(doc.jobs) || !Object.keys(doc.jobs).length) return bad("Invalid workflow file: Required property is missing: jobs");
    const jobs: JobDef[] = [];
    for (const [id, jv] of Object.entries(doc.jobs)) {
        if (!isObj(jv)) return bad(`Invalid workflow file: job '${id}' must be a mapping`);
        for (const k of Object.keys(jv)) if (!JOB_KEYS.includes(k)) return bad(`Invalid workflow file: Unexpected value '${k}' in job '${id}'`);
        if (jv["runs-on"] === undefined) return bad(`Invalid workflow file: Required property is missing: runs-on (job '${id}')`);
        if (!Array.isArray(jv.steps) || !jv.steps.length) return bad(`Invalid workflow file: Required property is missing: steps (job '${id}')`);
        const steps: Step[] = [];
        for (const [i, sv] of jv.steps.entries()) {
            if (!isObj(sv)) return bad(`Invalid workflow file: step ${i + 1} of job '${id}' must be a mapping`);
            for (const k of Object.keys(sv)) if (!STEP_KEYS.includes(k)) return bad(`Invalid workflow file: Unexpected value '${k}' in step ${i + 1} of job '${id}'`);
            if (sv.uses === undefined && sv.run === undefined) return bad(`Invalid workflow file: Each step must run a script or an action: add \`run:\` or \`uses:\` (job '${id}', step ${i + 1})`);
            if (sv.uses !== undefined && sv.run !== undefined) return bad(`Invalid workflow file: A step cannot have both \`uses\` and \`run\` (job '${id}', step ${i + 1})`);
            steps.push({
                name: sv.name !== undefined ? String(sv.name) : sv.uses !== undefined ? String(sv.uses).split("@")[0] : String(sv.run).trim().split("\n")[0],
                uses: sv.uses === undefined ? undefined : String(sv.uses),
                run: sv.run === undefined ? undefined : String(sv.run),
                with: strMap(sv.with),
                env: strMap(sv.env),
                if: sv.if === undefined ? undefined : String(sv.if),
                continueOnError: sv["continue-on-error"] === true,
            });
        }
        const needs = jv.needs === undefined ? [] : Array.isArray(jv.needs) ? jv.needs.map(String) : [String(jv.needs)];
        let matrix: Record<string, string>[] | null = null;
        let failFast = true;
        if (isObj(jv.strategy)) {
            if (jv.strategy["fail-fast"] === false) failFast = false;
            if (isObj(jv.strategy.matrix)) {
                const m = jv.strategy.matrix;
                const axes = Object.entries(m).filter(([k, v]) => k !== "include" && k !== "exclude" && Array.isArray(v)) as [string, unknown[]][];
                let combos: Record<string, string>[] = axes.length ? [{}] : [];
                for (const [k, vals] of axes) combos = combos.flatMap((c) => vals.map((v) => ({ ...c, [k]: String(v) })));
                const ex = Array.isArray(m.exclude) ? m.exclude.map(strMap) : [];
                combos = combos.filter((c) => !ex.some((e) => Object.entries(e).every(([k, v]) => c[k] === v)));
                const inc = Array.isArray(m.include) ? m.include.map(strMap) : [];
                for (const i of inc) {
                    const hit = combos.filter((c) => axes.every(([k]) => i[k] === undefined || c[k] === i[k]) && axes.some(([k]) => i[k] !== undefined));
                    if (hit.length) hit.forEach((c) => Object.assign(c, i));
                    else combos.push(i);
                }
                if (!combos.length) return bad(`Invalid workflow file: the matrix of job '${id}' has no combinations`);
                matrix = combos;
            }
        }
        const perms = jv.permissions;
        jobs.push({
            id,
            name: jv.name !== undefined ? String(jv.name) : id,
            runsOn: String(jv["runs-on"]),
            needs,
            ifExpr: jv.if === undefined ? undefined : String(jv.if),
            environment: isObj(jv.environment) ? String(jv.environment.name ?? "") : jv.environment === undefined ? undefined : String(jv.environment),
            steps,
            env: strMap(jv.env),
            permissions: perms === "write-all" || perms === "read-all" ? perms : isObj(perms) ? strMap(perms) : undefined,
            matrix,
            failFast,
        });
    }
    for (const j of jobs) for (const n of j.needs) if (!jobs.some((x) => x.id === n)) return bad(`Invalid workflow file: Job '${j.id}' depends on unknown job '${n}'.`);
    // cycles
    const state = new Map<string, number>();
    const cyc = (id: string, path: string[]): string | null => {
        if (state.get(id) === 2) return null;
        if (state.get(id) === 1) return [...path.slice(path.indexOf(id)), id].join(" -> ");
        state.set(id, 1);
        for (const n of jobs.find((j) => j.id === id)!.needs) {
            const c = cyc(n, [...path, id]);
            if (c) return c;
        }
        state.set(id, 2);
        return null;
    };
    for (const j of jobs) {
        const c = cyc(j.id, []);
        if (c) return bad(`Invalid workflow file: Circular dependency between jobs: ${c}`);
    }
    const wperm = doc.permissions;
    return {
        ok: true,
        wf: {
            name: doc.name !== undefined ? String(doc.name) : "workflow",
            triggers,
            env: strMap(doc.env),
            permissions: wperm === "write-all" || wperm === "read-all" ? wperm : isObj(wperm) ? strMap(wperm) : undefined,
            jobs,
        },
    };
}

const glob = (pattern: string, s: string) => new RegExp("^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*") + "$").test(s);

function triggers(wf: Workflow, ev: CiEvent): boolean {
    const t = wf.triggers[ev.event];
    if (!t) return false;
    const branch = ev.event === "pull_request" ? "main" : ev.branch;
    if (t.branches && !t.branches.some((p) => glob(p, branch))) return false;
    if (t.branchesIgnore && t.branchesIgnore.some((p) => glob(p, branch))) return false;
    return true;
}

const b64 = (s: string) => {
    try {
        return btoa(s);
    } catch {
        return btoa(encodeURIComponent(s));
    }
};
const defaultRepo: Repo = { lockHash: "a1b2c3", testsPass: true, lintPass: true, failingNode: [], healthy: true };

/** Run a whole workflow for one event. The world (caches, registry, deployments) is updated, like a real repository. */
export function runWorkflow(text: string, ev: CiEvent, world: CiWorld): RunResult {
    const empty: RunResult = { ok: false, triggered: false, status: "skipped", jobs: [], total: 0, artifacts: [], log: [] };
    const p = parseWorkflow(text);
    if (!p.ok) return { ...empty, error: p.error, status: "failure" };
    const wf = p.wf;
    if (!triggers(wf, ev)) return { ...empty, ok: true, log: [`No run started: this workflow does not listen for ${ev.event} on ${ev.event === "pull_request" ? "pull requests to main" : ev.branch}.`] };
    world.runs++;
    const run = world.runs;
    const repo: Repo = { ...defaultRepo, ...ev.repo };
    world.versionHealth[ev.sha] = repo.healthy;
    const secrets: Record<string, string> = { GITHUB_TOKEN: "ghs_TOKEN0123456789", ...world.secrets };
    const secretValues = Object.values(secrets).filter((v) => v.length >= 3);
    const mask = (s: string) => secretValues.reduce((acc, v) => acc.split(v).join("***"), s);
    const github = {
        event_name: ev.event,
        ref: ev.event === "pull_request" ? "refs/pull/7/merge" : `refs/heads/${ev.branch}`,
        ref_name: ev.event === "pull_request" ? "7/merge" : ev.branch,
        head_ref: ev.event === "pull_request" ? ev.branch : "",
        base_ref: ev.event === "pull_request" ? "main" : "",
        sha: ev.sha,
        repository: world.repository,
        actor: "dev",
    };
    const artifacts: Record<string, number> = {};
    const finished = new Map<string, { status: Status; end: number }>();
    const results: JobResult[] = [];
    const runLog: string[] = [];

    // each job's instances (a matrix makes several)
    type Inst = { def: JobDef; matrix?: Record<string, string>; key: string };
    const label = (d: JobDef, m?: Record<string, string>) => (m ? `${d.name} (${Object.values(m).join(", ")})` : d.name);
    const insts = new Map<string, Inst[]>();
    for (const d of wf.jobs) insts.set(d.id, (d.matrix ?? [undefined]).map((m) => ({ def: d, matrix: m, key: label(d, m) })));

    const order: JobDef[] = [];
    const placed = new Set<string>();
    while (order.length < wf.jobs.length) {
        for (const d of wf.jobs) {
            if (!placed.has(d.id) && d.needs.every((n) => placed.has(n))) {
                order.push(d);
                placed.add(d.id);
            }
        }
    }

    const jobStart = (d: JobDef) => Math.max(0, ...d.needs.map((n) => finished.get(n)?.end ?? 0));
    const pending = [...order];
    while (pending.length) {
        // run next the ready job that can start soonest (so effects happen in time order)
        const ready = pending.filter((x) => x.needs.every((n) => finished.has(n)));
        ready.sort((a, b) => jobStart(a) - jobStart(b) || order.indexOf(a) - order.indexOf(b));
        const d = ready[0];
        pending.splice(pending.indexOf(d), 1);
        const start = jobStart(d);
        const needsCtx: Ctx = Object.fromEntries(d.needs.map((n) => [n, { result: finished.get(n)!.status, outputs: {} }]));
        const needsOk = d.needs.every((n) => finished.get(n)!.status === "success");
        const mk = (i: Inst, status: Status, steps: StepResult[], s: number, e: number, waitedFor?: string): JobResult => ({ key: i.key, id: d.id, name: i.key, matrix: i.matrix, needs: d.needs, status, start: s, end: e, steps, waitedFor });
        const list = insts.get(d.id)!;
        const baseFns = (status: Fns["status"]): Fns => ({ hashFiles: (pats) => (pats.some((x) => /lock|yarn|pnpm/.test(x)) ? repo.lockHash : "0000"), status });
        const jobStatusNow = needsOk ? "success" : d.needs.some((n) => finished.get(n)!.status === "cancelled") ? "cancelled" : "failure";
        let cond = needsOk;
        if (d.ifExpr !== undefined) {
            try {
                const e = d.ifExpr.replace(/^\$\{\{([\s\S]*)\}\}$/, "$1").trim();
                const fnsJob = baseFns(jobStatusNow);
                const v = isTrue(evalExpr(e, { github, needs: needsCtx, env: wf.env, vars: {} }, fnsJob));
                // an `if` with no status function means success() && (...)
                cond = /\b(always|failure|cancelled|success)\s*\(/.test(e) ? v : needsOk && v;
            } catch (err) {
                return { ...empty, error: `Invalid workflow file: ${(err as Error).message} (in the \`if\` of job '${d.id}')`, status: "failure" };
            }
        }
        if (!cond) {
            const st: Status = "skipped";
            list.forEach((i) => results.push(mk(i, st, [], start, start)));
            finished.set(d.id, { status: st, end: start });
            continue;
        }
        // environment approval
        let begin = start;
        let waited: string | undefined;
        if (d.environment && world.environments[d.environment]?.approval) {
            if (!ev.approve) {
                list.forEach((i) => results.push(mk(i, "waiting", [], start, start, d.environment)));
                finished.set(d.id, { status: "waiting", end: start });
                continue;
            }
            begin = start + T.approvalWait;
            waited = d.environment;
        }
        const ran = list.map((i) => simulateJob(i, begin));
        // fail-fast: the first failure cancels the other instances that are still running
        const firstFail = Math.min(Infinity, ...ran.filter((r) => r.res.status === "failure").map((r) => r.res.end));
        if (d.matrix && d.failFast && firstFail < Infinity) {
            for (const r of ran) {
                if (r.res.status !== "failure" && r.res.end > firstFail) {
                    r.res.status = "cancelled";
                    r.res.end = firstFail;
                    r.res.steps = r.res.steps.filter((s) => s.start < firstFail).map((s) => (s.start + s.dur > firstFail ? { ...s, status: "cancelled" as const, dur: firstFail - s.start } : s));
                }
            }
        }
        for (const r of ran) {
            results.push(r.res);
            runLog.push(...r.log);
        }
        const statuses = ran.map((r) => r.res.status);
        const final: Status = statuses.includes("failure") ? "failure" : statuses.includes("cancelled") ? "cancelled" : "success";
        finished.set(d.id, { status: final, end: Math.max(...ran.map((r) => r.res.end)) });
        function simulateJob(i: Inst, s0: number): { res: JobResult; log: string[] } {
            const log: string[] = [];
            const steps: StepResult[] = [];
            let t = s0 + T.setupJob;
            const matrixCtx = i.matrix ?? {};
            const env: Record<string, string> = { ...wf.env };
            const ctx = (): Ctx => ({ github, matrix: matrixCtx, secrets, env, needs: needsCtx, vars: {}, runner: { os: "Linux" } });
            const ex = (s: string, status: Fns["status"]) => expand(s, ctx(), baseFns(status));
            for (const [k, v] of Object.entries(d.env)) env[k] = ex(v, "success");
            let status: "success" | "failure" = "success";
            let installed = false;
            let checkedOut = false;
            const loggedIn: string[] = [];
            let ghTokenLogin = false;
            let trace = false;
            let depsCached = false;
            let nodeVersion = "20";
            const workspace = new Set<string>();
            const files: Record<string, string> = {};
            const saves: { key: string; at: number }[] = [];
            const perms = d.permissions ?? wf.permissions;
            const canWritePackages = perms === "write-all" || (isObj(perms) && perms.packages === "write") || (perms === undefined && world.tokenCanWritePackages);
            const jobName = i.key;
            log.push(`── ${jobName}`);
            for (const st of d.steps) {
                const res: StepResult = { name: st.name, status: "success", start: t, dur: 0, log: [] };
                const say = (l: string) => {
                    const m = mask(l);
                    res.log.push(m);
                    log.push(`[${jobName}] ${m}`);
                };
                // condition
                let doRun: boolean;
                try {
                    const e = st.if?.replace(/^\$\{\{([\s\S]*)\}\}$/, "$1").trim();
                    const hasFn = !!e && /\b(always|failure|cancelled|success)\s*\(/.test(e);
                    const v = e ? isTrue(evalExpr(e, ctx(), baseFns(status))) : true;
                    doRun = e ? (hasFn ? v : status === "success" && v) : status === "success";
                } catch (err) {
                    res.status = "failure";
                    say(`Error: ${(err as Error).message}`);
                    steps.push(res);
                    status = "failure";
                    continue;
                }
                if (!doRun) {
                    res.status = "skipped";
                    steps.push(res);
                    continue;
                }
                const stepEnv: Record<string, string> = { ...env };
                for (const [k, v] of Object.entries(st.env)) stepEnv[k] = ex(v, status);
                const withs: Record<string, string> = {};
                for (const [k, v] of Object.entries(st.with)) withs[k] = ex(v, status);
                let dur = 0;
                let failed = false;
                const fail = (msg: string, d2: number) => {
                    say(`Error: ${msg}`);
                    failed = true;
                    dur += d2;
                };
                if (st.uses) {
                    const [action] = st.uses.split("@");
                    switch (action) {
                        case "actions/checkout":
                            checkedOut = true;
                            workspace.add("src");
                            dur = T.checkout;
                            say("Checked out the repository");
                            break;
                        case "actions/setup-node": {
                            dur = T.setupNode;
                            const mgr = withs.cache;
                            if (withs["node-version"]) nodeVersion = withs["node-version"].replace(/\.x$/, "");
                            say(`Node ${nodeVersion} is ready`);
                            if (mgr) {
                                if (!checkedOut) {
                                    fail("Dependencies lock file is not found in the workspace. Supported file patterns: package-lock.json, npm-shrinkwrap.json, yarn.lock. Add an actions/checkout step before setup-node.", 0);
                                    break;
                                }
                                const key = `node-cache-Linux-${mgr}-${repo.lockHash}`;
                                const hit = world.caches[key] && (world.caches[key].run < run || world.caches[key].at <= t);
                                if (hit) {
                                    depsCached = true;
                                    say(`Cache restored from key: ${key}`);
                                } else {
                                    say(`${mgr} cache is not found`);
                                    saves.push({ key, at: 0 });
                                }
                            }
                            break;
                        }
                        case "actions/cache": {
                            const key = withs.key;
                            if (!withs.path || !key) {
                                fail("Input required and not supplied: " + (!withs.path ? "path" : "key"), T.quick);
                                break;
                            }
                            const entry = world.caches[key];
                            const hit = entry && (entry.run < run || entry.at <= t);
                            const prefixes = (withs["restore-keys"] ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
                            const partial = !hit && prefixes.some((pre) => Object.entries(world.caches).some(([k, e]) => k.startsWith(pre) && (e.run < run || e.at <= t)));
                            if (hit) {
                                dur = T.cacheHit;
                                depsCached = true;
                                say(`Cache restored from key: ${key}`);
                            } else {
                                dur = T.cacheMiss;
                                if (partial) {
                                    depsCached = true;
                                    say(`Cache restored from a restore-keys match (not exact). A new cache will be saved under ${key}`);
                                } else say(`Cache not found for input keys: ${key}`);
                                saves.push({ key, at: 0 });
                            }
                            break;
                        }
                        case "actions/upload-artifact": {
                            const path = (withs.path ?? "").replace(/^\.\//, "").replace(/\/(\*\*)?$/, "");
                            if (!withs.name || !withs.path) {
                                fail("Input required and not supplied: " + (!withs.name ? "name" : "path"), T.quick);
                                break;
                            }
                            dur = T.upload;
                            if (!workspace.has(path.split("/")[0])) say(`Warning: No files were found with the provided path: ${withs.path}. No artifacts will be uploaded.`);
                            else {
                                artifacts[withs.name] = t + dur;
                                say(`Artifact ${withs.name} was uploaded`);
                            }
                            break;
                        }
                        case "actions/download-artifact": {
                            dur = T.download;
                            const n = withs.name;
                            if (!n || artifacts[n] === undefined || artifacts[n] > t) fail(`Unable to download artifact(s): Artifact not found for name: ${n ?? "(all)"}`, 0);
                            else {
                                workspace.add(withs.path?.replace(/^\.\//, "").replace(/\/$/, "").split("/")[0] || n);
                                workspace.add(n);
                                say(`Downloaded artifact ${n}`);
                            }
                            break;
                        }
                        case "docker/setup-buildx-action":
                            dur = T.setupBuildx;
                            say("Docker Buildx is ready");
                            break;
                        case "docker/login-action": {
                            dur = T.login;
                            const reg = withs.registry || "docker.io";
                            if (!withs.username || !withs.password) fail("Username and password required", 0);
                            else {
                                loggedIn.push(reg);
                                ghTokenLogin = ghTokenLogin || /secrets\.GITHUB_TOKEN/.test(st.with.password ?? "");
                                say(`Login Succeeded (${reg})`);
                            }
                            break;
                        }
                        case "docker/build-push-action": {
                            const tags = (withs.tags ?? "").split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
                            const cached = /type=gha/.test(withs["cache-from"] ?? "") && !!world.caches["docker-layers"];
                            dur = cached ? T.dockerBuildCached : T.dockerBuild;
                            say(cached ? "Build finished using cached layers" : "Build finished");
                            if (/type=gha/.test(withs["cache-to"] ?? "")) saves.push({ key: "docker-layers", at: 0 });
                            if (withs.push === "true") {
                                if (!tags.length) {
                                    fail("push needs at least one tag", 0);
                                    break;
                                }
                                const reg = (r: string) => (/^[^/]+[.:][^/]*\//.test(r) ? r.split("/")[0] : "docker.io");
                                const missing = tags.find((x) => !loggedIn.includes(reg(x)));
                                if (missing) {
                                    fail(`failed to push ${missing}: denied: requested access to the resource is denied (not logged in to ${reg(missing)})`, 0);
                                    break;
                                }
                                if (ghTokenLogin && tags.some((x) => reg(x) === "ghcr.io") && !canWritePackages) {
                                    fail(`failed to push ${tags[0]}: denied: permission_denied: write_package. The GITHUB_TOKEN needs \`permissions: packages: write\`.`, 0);
                                    break;
                                }
                                dur += T.push;
                                for (const tg of tags) {
                                    if (!world.registry.includes(tg)) world.registry.push(tg);
                                    say(`Pushed ${tg}`);
                                }
                            }
                            break;
                        }
                        default:
                            fail(`Unable to resolve action \`${st.uses}\`, repository not found`, 0);
                    }
                } else {
                    // a shell script: lines run one after the other and stop at the first failure (bash -e)
                    const script = ex(st.run!, status).replace(/\\\n/g, " ");
                    say(`Run ${script.trim().split("\n")[0]}${script.trim().includes("\n") ? " ..." : ""}`);
                    for (const rawLine of script.split("\n")) {
                        const line = rawLine.trim();
                        if (!line || line.startsWith("#")) continue;
                        if (failed) break;
                        const [cmdPart, ...pipes] = line.split("|").map((x) => x.trim());
                        const w = cmdPart.split(/\s+/);
                        const sub = (s: string) => s.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (_, n: string) => stepEnv[n] ?? "");
                        if (trace) say(`+ ${sub(line)}`);
                        const redirect = />\s*(\S+)$/.exec(cmdPart);
                        const text = (s: string) => {
                            let o = s;
                            for (const pp of pipes) {
                                if (pp.startsWith("base64")) o = b64(o);
                                else if (pp.startsWith("rev")) o = [...o].reverse().join("");
                                else if (pp.startsWith("tr")) o = o.toUpperCase();
                            }
                            return o;
                        };
                        const cmd = w[0];
                        if (cmd === "set" && w[1] === "-x") {
                            trace = true;
                            dur += T.quick;
                        } else if (cmd === "echo") {
                            const arg = sub(cmdPart.replace(/^echo\s+(-n\s+)?/, "").replace(/\s*>\s*\S+$/, "")).replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
                            if (redirect) {
                                files[redirect[1]] = arg;
                                workspace.add(redirect[1].split("/")[0]);
                            } else say(text(arg));
                            dur += T.quick;
                        } else if (cmd === "cat") {
                            const f = files[w[1]];
                            if (f === undefined) fail(`cat: ${w[1]}: No such file or directory`, T.quick);
                            else say(text(f));
                            dur += T.quick;
                        } else if (cmd === "env" || cmd === "printenv") {
                            for (const k of Object.keys(stepEnv).sort()) say(`${k}=${stepEnv[k]}`);
                            dur += T.quick;
                        } else if (/^(npm (ci|install|i)|yarn( install)?|pnpm install)$/.test(cmdPart.replace(/\s+--.*$/, ""))) {
                            dur += depsCached ? T.installWarm : T.installCold;
                            installed = true;
                            say(depsCached ? "added 312 packages (from the cache)" : "added 312 packages (downloaded)");
                        } else if (/^(npm (run )?test|npx (jest|vitest))/.test(cmdPart)) {
                            if (!installed) fail("sh: 1: jest: not found. Run `npm ci` in this job first: every job starts on a fresh machine.", T.other);
                            else if (!repo.testsPass || repo.failingNode.includes(nodeVersion)) fail("Tests failed: 2 failed, 18 passed (exit code 1)", T.testFail);
                            else {
                                dur += T.test;
                                say("Tests: 20 passed");
                            }
                        } else if (/^npm run lint/.test(cmdPart)) {
                            if (!installed) fail("sh: 1: eslint: not found. Run `npm ci` in this job first.", T.other);
                            else if (!repo.lintPass) fail("Lint failed: 3 errors", T.lint);
                            else {
                                dur += T.lint;
                                say("Lint: no problems");
                            }
                        } else if (/^npm run build/.test(cmdPart)) {
                            if (!installed) fail("sh: 1: vite: not found. Run `npm ci` in this job first.", T.other);
                            else {
                                dur += T.build;
                                workspace.add("dist");
                                say("Built dist/ (4 files)");
                            }
                        } else if (cmd === "docker" && w[1] === "login") {
                            dur += T.login;
                            loggedIn.push(w.find((x) => /\./.test(x) && !x.startsWith("-")) ?? "docker.io");
                            say("Login Succeeded");
                        } else if (cmd === "docker" && w[1] === "build") {
                            dur += T.dockerBuild;
                            say("Successfully built the image");
                        } else if (cmd === "docker" && w[1] === "push") {
                            const ref = w[w.length - 1];
                            const reg = /^[^/]+[.:][^/]*\//.test(ref) ? ref.split("/")[0] : "docker.io";
                            if (!loggedIn.includes(reg)) fail(`denied: requested access to the resource is denied (not logged in to ${reg})`, T.quick);
                            else {
                                dur += T.push;
                                world.registry.push(ref);
                                say(`Pushed ${ref}`);
                            }
                        } else if (cmd === "./deploy.sh") {
                            const envName = d.environment ?? "production";
                            const cur = world.deployed[envName];
                            const token = w.includes("--token") ? w[w.indexOf("--token") + 1] : stepEnv.DEPLOY_TOKEN;
                            const needsToken = world.secrets.DEPLOY_TOKEN !== undefined;
                            if (world.deployNeedsDist && !workspace.has("dist")) fail("dist/ not found: the build output is not on this machine. Every job starts on a fresh runner.", T.quick);
                            else if (needsToken && token !== world.secrets.DEPLOY_TOKEN) fail("401 Unauthorized: the deploy token is missing or wrong", T.quick);
                            else if (w[1] === "--rollback") {
                                if (!cur?.previous) fail("nothing to roll back to", T.quick);
                                else {
                                    dur += T.deploy;
                                    world.deployed[envName] = { version: cur.previous, previous: cur.version };
                                    say(`Rolled ${envName} back to ${cur.previous}`);
                                }
                            } else {
                                const arg = w.slice(1).find((x) => !x.startsWith("-") && x !== token);
                                const version = arg ?? ev.sha;
                                if (arg && !world.registry.some((r) => r === arg || r.endsWith(`:${arg}`)) && world.versionHealth[arg] === undefined && arg !== cur?.version && arg !== cur?.previous) fail(`image ${arg} was not found in the registry`, T.quick);
                                else {
                                    dur += T.deploy;
                                    world.deployed[envName] = { version, previous: cur?.version };
                                    say(`Deployed ${version} to ${envName}`);
                                }
                            }
                        } else if (cmd === "./smoke-test.sh") {
                            const cur = world.deployed[d.environment ?? "production"];
                            if (!cur) fail("nothing is deployed", T.quick);
                            else if (world.versionHealth[cur.version] === false) fail(`curl: (22) The requested URL returned error: 503 (version ${cur.version} is not healthy)`, T.smoke);
                            else {
                                dur += T.smoke;
                                say(`Health check OK for ${cur.version}`);
                            }
                        } else if (cmd === "sleep") {
                            dur += Number(w[1]) || 1;
                        } else if (cmd === "exit") {
                            if (Number(w[1] ?? 0) !== 0) fail(`Process completed with exit code ${w[1]}`, T.quick);
                        } else {
                            dur += T.other;
                            say("(simulated)");
                        }
                    }
                }
                res.dur = dur;
                t += dur;
                if (failed) {
                    res.status = "failure";
                    if (!st.continueOnError) status = "failure";
                }
                steps.push(res);
            }
            // post steps: caches are saved only when the job succeeded
            if (status === "success") {
                for (const s of saves) {
                    const dur = s.key === "docker-layers" ? 0 : T.cacheSave;
                    t += dur;
                    world.caches[s.key] = { run, at: t };
                }
            }
            return { res: { key: i.key, id: d.id, name: i.key, matrix: i.matrix, needs: d.needs, status, start: s0, end: t, steps, waitedFor: waited }, log };
        }
    }
    const jobs = results;
    const alive = jobs.filter((j) => j.status !== "waiting" && j.status !== "pending");
    const total = Math.max(0, ...alive.map((j) => j.end));
    const all = jobs.map((j) => j.status);
    const status: Status = all.includes("failure") ? "failure" : all.includes("waiting") ? "waiting" : all.includes("cancelled") ? "cancelled" : "success";
    return { ok: true, triggered: true, status, jobs, total, artifacts: Object.keys(artifacts), log: runLog };
}
