/* eslint-disable @typescript-eslint/no-explicit-any */
// Just enough AWS for World 14: ECR tag immutability and lifecycle policies, ECS on Fargate, CloudWatch logs,
// plus kompose (compose.yaml → Kubernetes YAML). Everything is offline and lives in the DockerHost.

import { stringifyYaml } from "@/lib/k8s-sim";
import { ECR_HOST, platformsOf, type DockerHost, type Image } from "./engine";
import { loadComposeProject } from "./compose";

type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
type Result = { ok: boolean; lines: Line[]; extra: Record<string, unknown> };
const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });
const info = (text: string): Line => ({ kind: "info", text });
const json = (v: unknown) => JSON.stringify(v, null, 4).split("\n").map(out);
const fail = (t: string): Result => ({ ok: false, lines: ["", t].map(err), extra: {} });
const ACCOUNT = "111122223333";
const REGION = "us-east-1";

export type TaskDef = { family: string; revision: number; doc: any; registeredAt: number };
export type EcsTask = { arn: string; cluster: string; family: string; revision: number; image: string; createdAt: number; logGroup?: string; outcome: { ok: boolean; reason?: string; logs: string[] } };
export type AwsState = {
    repos: Record<string, { immutable?: boolean; lifecycle?: any; preview?: string[] }>;
    taskDefs: Record<string, TaskDef[]>;
    tasks: EcsTask[];
    clusters: string[];
};

const flagOf = (args: string[], k: string) => {
    const i = args.indexOf(`--${k}`);
    if (i >= 0) return args[i + 1];
    const eq = args.find((x) => x.startsWith(`--${k}=`));
    return eq?.slice(k.length + 3);
};
/** file://x.json reads the project folder; anything else is the text itself */
const textArg = (h: DockerHost, v: string | undefined): string | undefined => (v?.startsWith("file://") ? h.files[v.slice(7).replace(/^\.\//, "")] : v);
const repoImages = (h: DockerHost, name: string) =>
    Object.entries(h.registry)
        .filter(([k]) => k.startsWith(`${ECR_HOST}/${name}:`))
        .map(([ref, img]) => ({ ref, tag: ref.slice(ref.lastIndexOf(":") + 1), img }))
        .sort((a, b) => (b.img.pushedAt ?? b.img.created) - (a.img.pushedAt ?? a.img.created));

/** Which tags a lifecycle policy would expire (only imageCountMoreThan rules are modelled) */
function expiredBy(h: DockerHost, repo: string, policy: any): string[] {
    const all = repoImages(h, repo);
    const gone = new Set<string>();
    for (const rule of [...(policy?.rules ?? [])].sort((a: any, b: any) => (a.rulePriority ?? 0) - (b.rulePriority ?? 0))) {
        const sel = rule.selection ?? {};
        if (rule.action?.type !== "expire" || sel.countType !== "imageCountMoreThan") continue;
        const prefixes: string[] = sel.tagPrefixList ?? [];
        const match = all.filter((x) => !gone.has(x.tag) && (sel.tagStatus === "any" || sel.tagStatus === "tagged") && (!prefixes.length || prefixes.some((p) => x.tag.startsWith(p))));
        for (const x of match.slice(Number(sel.countNumber ?? 0))) gone.add(x.tag);
    }
    return [...gone];
}

/** aws ecr … operations beyond the basics in shell.ts. Returns undefined when it doesn't know the op. */
export function ecrExtra(h: DockerHost, op: string, args: string[]): Result | undefined {
    const name = flagOf(args, "repository-name");
    const st = () => (h.aws.repos[name!] ??= {});
    const noRepo = (call: string) => fail(`An error occurred (RepositoryNotFoundException) when calling the ${call} operation: The repository with name '${name ?? ""}' does not exist in the registry with id '${ACCOUNT}'`);
    switch (op) {
        case "put-image-tag-mutability": {
            const v = flagOf(args, "image-tag-mutability");
            if (!name || !h.ecrRepos.includes(name)) return noRepo("PutImageTagMutability");
            if (v !== "IMMUTABLE" && v !== "MUTABLE") return fail(`An error occurred (InvalidParameterException) when calling the PutImageTagMutability operation: Invalid parameter at 'imageTagMutability' failed to satisfy constraint: 'Member must satisfy enum value set: [MUTABLE, IMMUTABLE]'`);
            st().immutable = v === "IMMUTABLE";
            return { ok: true, lines: json({ registryId: ACCOUNT, repositoryName: name, imageTagMutability: v }), extra: { mutability: v } };
        }
        case "describe-repositories":
            return { ok: true, lines: json({ repositories: h.ecrRepos.map((n) => ({ repositoryName: n, repositoryUri: `${ECR_HOST}/${n}`, imageTagMutability: h.aws.repos[n]?.immutable ? "IMMUTABLE" : "MUTABLE" })) }), extra: {} };
        case "describe-images": {
            if (!name || !h.ecrRepos.includes(name)) return noRepo("DescribeImages");
            const imgs = repoImages(h, name);
            const stamp = (t: number) => new Date(Date.UTC(2025, 0, 6, 9, 0, 0) + t * 1000).toISOString().replace(/\.\d+Z$/, "+00:00");
            return { ok: true, lines: json({ imageDetails: imgs.map((x) => ({ repositoryName: name, imageTags: [x.tag], imageSizeInBytes: Math.round(h.imageSize(x.img) * 0.45), imageDigest: `sha256:${x.img.id}`, imagePushedAt: stamp(x.img.pushedAt ?? x.img.created) })) }), extra: { images: imgs.map((x) => x.tag) } };
        }
        case "start-lifecycle-policy-preview":
        case "put-lifecycle-policy": {
            if (!name || !h.ecrRepos.includes(name)) return noRepo(op === "put-lifecycle-policy" ? "PutLifecyclePolicy" : "StartLifecyclePolicyPreview");
            const text = textArg(h, flagOf(args, "lifecycle-policy-text"));
            if (text === undefined) return fail("aws: error: the following arguments are required: --lifecycle-policy-text (e.g. file://lifecycle.json)");
            let policy: any;
            try {
                policy = JSON.parse(text);
            } catch (e) {
                return fail(`An error occurred (InvalidParameterException) when calling the PutLifecyclePolicy operation: Invalid parameter at 'LifecyclePolicyText' failed to satisfy constraint: 'Lifecycle policy validation failure: ${(e as Error).message}'`);
            }
            const gone = expiredBy(h, name, policy);
            if (op === "start-lifecycle-policy-preview") {
                st().preview = gone;
                return { ok: true, lines: json({ registryId: ACCOUNT, repositoryName: name, lifecyclePolicyText: JSON.stringify(policy), status: "IN_PROGRESS" }), extra: { preview: gone } };
            }
            st().lifecycle = policy;
            // ECR applies lifecycle policies within 24 hours; this practice registry does it right away
            for (const t of gone) delete h.registry[`${ECR_HOST}/${name}:${t}`];
            h.touch();
            return { ok: true, lines: [...json({ registryId: ACCOUNT, repositoryName: name, lifecyclePolicyText: JSON.stringify(policy) }), info(`(ECR runs lifecycle policies within 24 hours. Here it ran at once and expired: ${gone.length ? gone.join(", ") : "nothing"}.)`)], extra: { expired: gone } };
        }
        case "get-lifecycle-policy": {
            if (!name || !h.ecrRepos.includes(name)) return noRepo("GetLifecyclePolicy");
            const pol = h.aws.repos[name]?.lifecycle;
            if (!pol) return fail(`An error occurred (LifecyclePolicyNotFoundException) when calling the GetLifecyclePolicy operation: Lifecycle policy does not exist for the repository with name '${name}' in the registry with id '${ACCOUNT}'`);
            return { ok: true, lines: json({ registryId: ACCOUNT, repositoryName: name, lifecyclePolicyText: JSON.stringify(pol) }), extra: { lifecycle: pol } };
        }
        case "get-lifecycle-policy-preview": {
            if (!name || !h.ecrRepos.includes(name)) return noRepo("GetLifecyclePolicyPreview");
            const p = h.aws.repos[name]?.preview;
            if (!p) return fail(`An error occurred (LifecyclePolicyPreviewNotFoundException) when calling the GetLifecyclePolicyPreview operation: There is no preview for the repository '${name}'`);
            return { ok: true, lines: json({ registryId: ACCOUNT, repositoryName: name, status: "COMPLETE", previewResults: p.map((t) => ({ imageTags: [t], action: { type: "EXPIRE" }, appliedRulePriority: 1 })), summary: { expiringImageTotalCount: p.length } }), extra: { preview: p } };
        }
        default:
            return undefined;
    }
}

/** Can a pushed tag be written? (immutable repositories refuse to move an existing tag) */
export function pushRefused(h: DockerHost, ref: string, img: Image): string | undefined {
    const repo = ref.slice(ECR_HOST.length + 1, ref.lastIndexOf(":"));
    const tag = ref.slice(ref.lastIndexOf(":") + 1);
    const cur = h.registry[ref];
    if (h.aws.repos[repo]?.immutable && cur && cur.id !== img.id) return `tag invalid: The image tag '${tag}' already exists in the '${repo}' repository and cannot be overwritten because the repository is immutable.`;
    return undefined;
}

// ---------- ECS ----------
const FARGATE_SIZES: Record<string, number[]> = { "256": [512, 1024, 2048], "512": [1024, 2048, 3072, 4096], "1024": [2048, 3072, 4096, 5120, 6144, 7168, 8192] };
const taskId = (h: DockerHost) => h.hex(32);
const tdArn = (td: TaskDef) => `arn:aws:ecs:${REGION}:${ACCOUNT}:task-definition/${td.family}:${td.revision}`;

/** What happens when Fargate starts the task: pull the image for its CPU, then run it */
function outcomeFor(h: DockerHost, td: TaskDef): EcsTask["outcome"] {
    const c = td.doc.containerDefinitions?.[0] ?? {};
    const ref = String(c.image ?? "");
    const arch = String(td.doc.runtimePlatform?.cpuArchitecture ?? "X86_64").toUpperCase() === "ARM64" ? "linux/arm64" : "linux/amd64";
    const full = ref.includes(":") && ref.lastIndexOf(":") > ref.lastIndexOf("/") ? ref : `${ref}:latest`;
    const img = h.registry[full];
    if (!ref.startsWith(ECR_HOST) || !img) return { ok: false, reason: `CannotPullContainerError: pull image manifest has been retried 7 time(s): failed to resolve ref ${full}: ${full}: not found`, logs: [] };
    const plats = platformsOf(img);
    if (!plats.includes(arch)) {
        // An index without this platform can't be pulled; a single image for another CPU is pulled, then can't run
        if (plats.length > 1) return { ok: false, reason: `CannotPullContainerError: pull image manifest has been retried 7 time(s): image Manifest does not contain descriptor matching platform '${arch}'`, logs: [] };
        return { ok: false, reason: "Essential container in task exited", logs: ["exec /usr/local/bin/docker-entrypoint.sh: exec format error"] };
    }
    return { ok: true, logs: ["Server listening on port 3000"] };
}

export function ecsCli(h: DockerHost, op: string, args: string[]): Result {
    const cluster = flagOf(args, "cluster") ?? "default";
    const needCluster = (call: string) => (h.aws.clusters.includes(cluster) ? undefined : fail(`An error occurred (ClusterNotFoundException) when calling the ${call} operation: Cluster not found.`));
    switch (op) {
        case "list-clusters":
            return { ok: true, lines: json({ clusterArns: h.aws.clusters.map((c) => `arn:aws:ecs:${REGION}:${ACCOUNT}:cluster/${c}`) }), extra: {} };
        case "register-task-definition": {
            const text = textArg(h, flagOf(args, "cli-input-json"));
            if (text === undefined) return fail("aws: error: this practice CLI registers task definitions with --cli-input-json file://taskdef.json");
            let doc: any;
            try {
                doc = JSON.parse(text);
            } catch (e) {
                return fail(`Error parsing parameter '--cli-input-json': Invalid JSON: ${(e as Error).message}`);
            }
            if (!doc.family) return fail("Parameter validation failed:\nMissing required parameter in input: \"family\"");
            if (!Array.isArray(doc.containerDefinitions) || !doc.containerDefinitions.length) return fail('Parameter validation failed:\nMissing required parameter in input: "containerDefinitions"');
            if (doc.containerDefinitions.some((c: any) => !c.name || !c.image)) return fail('Parameter validation failed:\nMissing required parameter in input.containerDefinitions[0]: "image"');
            if ((doc.requiresCompatibilities ?? []).includes("FARGATE")) {
                if (doc.networkMode !== "awsvpc") return fail("An error occurred (ClientException) when calling the RegisterTaskDefinition operation: Fargate only supports network mode 'awsvpc'.");
                if (!FARGATE_SIZES[String(doc.cpu)]?.includes(Number(doc.memory))) return fail("An error occurred (ClientException) when calling the RegisterTaskDefinition operation: No Fargate configuration exists for given values: " + `${doc.cpu} CPU, ${doc.memory} memory. See the Amazon ECS documentation for the valid combinations.`);
            }
            const list = (h.aws.taskDefs[doc.family] ??= []);
            const td: TaskDef = { family: doc.family, revision: list.length + 1, doc, registeredAt: h.now };
            list.push(td);
            h.touch();
            return { ok: true, lines: json({ taskDefinition: { taskDefinitionArn: tdArn(td), family: td.family, revision: td.revision, status: "ACTIVE", containerDefinitions: doc.containerDefinitions.map((c: any) => ({ name: c.name, image: c.image })), cpu: String(doc.cpu), memory: String(doc.memory), runtimePlatform: doc.runtimePlatform ?? { cpuArchitecture: "X86_64", operatingSystemFamily: "LINUX" } } }), extra: { registered: { family: td.family, revision: td.revision, image: doc.containerDefinitions[0].image } } };
        }
        case "describe-task-definition": {
            const [family, rev] = String(flagOf(args, "task-definition") ?? "").split(":");
            const list = h.aws.taskDefs[family] ?? [];
            const td = rev ? list.find((x) => x.revision === Number(rev)) : list[list.length - 1];
            if (!td) return fail("An error occurred (ClientException) when calling the DescribeTaskDefinition operation: Unable to describe task definition.");
            return { ok: true, lines: json({ taskDefinition: { taskDefinitionArn: tdArn(td), ...td.doc, revision: td.revision, status: "ACTIVE" } }), extra: {} };
        }
        case "run-task": {
            const bad = needCluster("RunTask");
            if (bad) return bad;
            const [family, rev] = String(flagOf(args, "task-definition") ?? "").split(":");
            const list = h.aws.taskDefs[family] ?? [];
            const td = rev ? list.find((x) => x.revision === Number(rev)) : list[list.length - 1];
            if (!td) return fail("An error occurred (ClientException) when calling the RunTask operation: TaskDefinition not found.");
            if (td.doc.networkMode === "awsvpc" && !flagOf(args, "network-configuration")) return fail("An error occurred (InvalidParameterException) when calling the RunTask operation: Network Configuration must be provided when networkMode 'awsvpc' is specified.");
            const logGroup = td.doc.containerDefinitions[0].logConfiguration?.options?.["awslogs-group"];
            const task: EcsTask = { arn: `arn:aws:ecs:${REGION}:${ACCOUNT}:task/${cluster}/${taskId(h)}`, cluster, family: td.family, revision: td.revision, image: td.doc.containerDefinitions[0].image, createdAt: h.now, logGroup, outcome: outcomeFor(h, td) };
            h.aws.tasks.push(task);
            h.touch();
            return { ok: true, lines: [...json({ tasks: [{ taskArn: task.arn, clusterArn: `arn:aws:ecs:${REGION}:${ACCOUNT}:cluster/${cluster}`, taskDefinitionArn: tdArn(td), lastStatus: "PROVISIONING", desiredStatus: "RUNNING", launchType: "FARGATE", cpu: String(td.doc.cpu), memory: String(td.doc.memory) }], failures: [] }), info(`(the task ID is ${task.arn.split("/").pop()}: aws ecs describe-tasks --cluster ${cluster} --tasks <ID> shows how it's doing)`)], extra: { task: task.arn } };
        }
        case "list-tasks": {
            const bad = needCluster("ListTasks");
            if (bad) return bad;
            const want = flagOf(args, "desired-status") ?? "RUNNING";
            const list = h.aws.tasks.filter((t) => t.cluster === cluster && (statusOf(h, t) === "STOPPED" ? "STOPPED" : "RUNNING") === want);
            return { ok: true, lines: json({ taskArns: list.map((t) => t.arn) }), extra: {} };
        }
        case "describe-tasks": {
            const bad = needCluster("DescribeTasks");
            if (bad) return bad;
            const ids: string[] = [];
            const i = args.indexOf("--tasks");
            for (let k = i + 1; i >= 0 && k < args.length && !args[k].startsWith("--"); k++) ids.push(args[k]);
            if (!ids.length) return fail("aws: error: the following arguments are required: --tasks");
            const found = ids.map((id) => h.aws.tasks.find((t) => t.arn === id || t.arn.endsWith("/" + id)));
            const tasks = found.filter((t): t is EcsTask => !!t).map((t) => {
                const status = statusOf(h, t);
                return {
                    taskArn: t.arn,
                    taskDefinitionArn: `arn:aws:ecs:${REGION}:${ACCOUNT}:task-definition/${t.family}:${t.revision}`,
                    lastStatus: status,
                    desiredStatus: status === "STOPPED" ? "STOPPED" : "RUNNING",
                    ...(status === "STOPPED" ? { stopCode: t.outcome.reason?.startsWith("Cannot") ? "TaskFailedToStart" : "EssentialContainerExited", stoppedReason: t.outcome.reason } : {}),
                    containers: [{ name: t.family, image: t.image, lastStatus: status, ...(status === "STOPPED" && t.outcome.reason?.startsWith("Cannot") ? { reason: t.outcome.reason } : {}) }],
                };
            });
            const failures = ids.filter((_, k) => !found[k]).map((id) => ({ arn: id, reason: "MISSING" }));
            return { ok: true, lines: json({ tasks, failures }), extra: { tasks: tasks.map((t) => ({ arn: t.taskArn, status: t.lastStatus, revision: Number(t.taskDefinitionArn.split(":").pop()), reason: (t as { stoppedReason?: string }).stoppedReason })) } };
        }
        default:
            return fail(`aws ecs ${op}: this practice CLI supports register-task-definition, describe-task-definition, run-task, describe-tasks, list-tasks, list-clusters`);
    }
}

/** A Fargate task takes a few seconds to provision and pull before it runs (or stops) */
export function statusOf(h: DockerHost, t: EcsTask): string {
    const age = h.now - t.createdAt;
    if (age < 4) return "PROVISIONING";
    if (age < 8) return "PENDING";
    return t.outcome.ok ? "RUNNING" : "STOPPED";
}

export function logsCli(h: DockerHost, op: string, args: string[]): Result {
    if (op !== "tail") return fail("aws logs: this practice CLI supports: aws logs tail <log-group>");
    const group = args.find((a, i) => i > 1 && !a.startsWith("--"));
    if (!group) return fail("aws: error: the following arguments are required: group_name");
    // The group exists once a task using it was started; lines appear once its container has run
    const tasks = h.aws.tasks.filter((t) => t.logGroup === group);
    if (!tasks.length) return fail(`An error occurred (ResourceNotFoundException) when calling the FilterLogEvents operation: The specified log group does not exist.`);
    const stamp = (t: number) => new Date(Date.UTC(2025, 0, 6, 9, 0, 0) + t * 1000).toISOString();
    const lines = tasks.filter((t) => !["PROVISIONING", "PENDING"].includes(statusOf(h, t))).flatMap((t) => t.outcome.logs.map((l) => out(`${stamp(t.createdAt + 8)} ${t.family}/${t.family}/${t.arn.split("/").pop()} ${l}`)));
    return { ok: true, lines, extra: { logs: group } };
}

// ---------- kompose: compose.yaml → Kubernetes ----------
/** Kubernetes names: lowercase letters, digits and dashes (kompose turns db_password into db-password) */
const k8sName = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]/g, "-");
const b64 = (s: string) => (typeof btoa === "function" ? btoa(s) : Buffer.from(s).toString("base64"));

export function kompose(h: DockerHost, args: string[]): Result {
    if (args[0] !== "convert") return fail("Usage: kompose convert [-f compose.yaml] [-o folder/]");
    const files: string[] = [];
    let outDir = "";
    for (let i = 1; i < args.length; i++) {
        if ((args[i] === "-f" || args[i] === "--file") && args[i + 1]) files.push(args[++i]);
        else if ((args[i] === "-o" || args[i] === "--out") && args[i + 1]) outDir = args[++i].replace(/^\.\//, "").replace(/\/?$/, "/");
    }
    const p = loadComposeProject(h, files);
    if (p.error) return fail(`FATA ${p.error}`);
    const lines: Line[] = [];
    const write = (name: string, objs: unknown) => {
        const path = `${outDir}${name}`;
        h.files[path] = stringifyYaml(objs);
        lines.push(out(`INFO Kubernetes file "${path}" created`));
    };
    for (const s of p.services) {
        const labels = { "io.kompose.service": s.name };
        const image = s.image ?? `${s.name}:latest`;
        if (s.build && !s.image) lines.push(info(`WARN Service "${s.name}" is built from a Dockerfile: push the image to a registry (ECR) and set image: before deploying`));
        if (s.dependsOn.length) lines.push(info(`INFO Service "${s.name}" has depends_on: Kubernetes has no start order; readiness probes and retries do that job`));
        const env = s.environment.map((e) => ({ name: e.split("=")[0], value: e.slice(e.indexOf("=") + 1) }));
        const ports = s.ports.map((x) => Number(String(x).split(":").pop()));
        const volumeMounts = [
            ...s.volumes.filter((v) => v.includes(":") && !v.startsWith(".") && !v.startsWith("/")).map((v) => ({ name: k8sName(v.split(":")[0]), mountPath: v.split(":")[1] })),
            ...s.secrets.map((x) => ({ name: k8sName(x), mountPath: `/run/secrets/${x}`, subPath: x, readOnly: true })),
        ];
        const volumes = [
            ...s.volumes.filter((v) => v.includes(":") && !v.startsWith(".") && !v.startsWith("/")).map((v) => ({ name: k8sName(v.split(":")[0]), persistentVolumeClaim: { claimName: k8sName(v.split(":")[0]) } })),
            ...s.secrets.map((x) => ({ name: k8sName(x), secret: { secretName: k8sName(x), items: [{ key: x, path: x }] } })),
        ];
        write(`${s.name}-deployment.yaml`, {
            apiVersion: "apps/v1",
            kind: "Deployment",
            metadata: { name: s.name, labels },
            spec: {
                replicas: s.replicas,
                selector: { matchLabels: labels },
                template: {
                    metadata: { labels },
                    spec: {
                        containers: [{ name: s.name, image, ...(s.command ? { args: s.command } : {}), ...(env.length ? { env } : {}), ...(ports.length ? { ports: ports.map((x) => ({ containerPort: x, protocol: "TCP" })) } : {}), ...(volumeMounts.length ? { volumeMounts } : {}) }],
                        ...(volumes.length ? { volumes } : {}),
                        restartPolicy: "Always",
                    },
                },
            },
        });
        if (s.ports.length) {
            write(`${s.name}-service.yaml`, {
                apiVersion: "v1",
                kind: "Service",
                metadata: { name: s.name, labels },
                spec: { selector: labels, ports: s.ports.map((x) => ({ name: String(x).split(":")[0].split("-")[0], port: Number(String(x).split(":")[0].split("-")[0]), targetPort: Number(String(x).split(":").pop()) })) },
            });
        }
    }
    for (const v of p.volumes) write(`${k8sName(v)}-persistentvolumeclaim.yaml`, { apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: { name: k8sName(v), labels: { "io.kompose.service": k8sName(v) } }, spec: { accessModes: ["ReadWriteOnce"], resources: { requests: { storage: "100Mi" } } } });
    for (const [name, file] of Object.entries(p.secrets ?? {})) write(`${k8sName(name)}-secret.yaml`, { apiVersion: "v1", kind: "Secret", metadata: { name: k8sName(name) }, type: "Opaque", data: { [name]: b64(h.files[file] ?? "") } });
    h.touch();
    return { ok: true, lines, extra: { kompose: Object.keys(h.files).filter((f) => f.startsWith(outDir) && f.endsWith(".yaml")) } };
}
