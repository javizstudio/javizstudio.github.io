/* eslint-disable @typescript-eslint/no-explicit-any */
// Architecture services: Amazon CloudFront in front of the load balancer, AWS Backup, and the AWS Well-Architected Tool.

import type { AwsAccount } from "./account";
import { ACCOUNT_ID } from "./data";
import { curlUrl } from "./compute";
import { iamTime, required, unknownOp, type Ctx, type R } from "./cli";
import { lowerId, upperId, type Distribution, type Workload } from "./mg-state";

// ---------- CloudFront ----------
const POPS = ["NRT57-P2", "NRT12-C1", "KIX50-P1"];
type Curl = ReturnType<typeof curlUrl> & { headers?: string[]; cache?: "Hit" | "Miss" };

/** curl to a *.cloudfront.net name: served from the edge cache, or fetched from the origin (a miss) */
export function cfCurl(a: AwsAccount, url: string): Curl | undefined {
    const m = /^(?:https?:\/\/)?([^/:]+)(\/[^?#]*)?/.exec(url);
    const d = m && a.mg.dists.find((x) => x.domain === m[1]);
    if (!m || !d) return undefined;
    // A new distribution's name doesn't resolve until it has been deployed
    if (d.status === "InProgress" && !Object.keys(d.cache).length && a.now - d.created < 20) return { ok: false, lines: [`curl: (6) Could not resolve host: ${d.domain}`], host: d.domain };
    const path = !m[2] || m[2] === "/" ? `/${d.rootObject ?? ""}` : m[2];
    const pop = POPS[d.domain.length % POPS.length];
    const hit = d.cache[path];
    const via = `1.1 ${lowerId(a, 32).slice(0, 32)}.cloudfront.net (CloudFront)`;
    if (hit && a.now - hit.at < 86400) {
        return { ok: true, status: 200, lines: hit.lines, served: hit.served, host: d.domain, cache: "Hit", headers: ["HTTP/2 200", "content-type: text/html", "server: nginx/1.26.2", `age: ${a.now - hit.at}`, "x-cache: Hit from cloudfront", `via: ${via}`, `x-amz-cf-pop: ${pop}`] };
    }
    const r = curlUrl(a, `http://${d.origin}${path === "/index.html" ? "/" : path}`);
    if (!r.ok) {
        const code = r.status ?? 502;
        return { ok: false, status: code, lines: ["<!DOCTYPE HTML PUBLIC \"-//W3C//DTD HTML 4.01 Transitional//EN\">", `<H1>${code} ERROR</H1>`, "<H2>The request could not be satisfied.</H2>", "CloudFront wasn't able to connect to the origin."], host: d.domain, cache: "Miss", headers: [`HTTP/2 ${code}`, "x-cache: Error from cloudfront", `x-amz-cf-pop: ${pop}`] };
    }
    d.cache[path] = { lines: r.lines, served: r.served, at: a.now };
    return { ...r, host: d.domain, cache: "Miss", headers: ["HTTP/2 200", "content-type: text/html", "server: nginx/1.26.2", "x-cache: Miss from cloudfront", `via: ${via}`, `x-amz-cf-pop: ${pop}`] };
}

export function cloudfront(c: Ctx, op: string): R {
    const { a } = c;
    const m = a.mg;
    const distJson = (d: Distribution) => ({ Id: d.id, ARN: d.arn, Status: d.status, LastModifiedTime: iamTime(d.changed), InProgressInvalidationBatches: m.invalidations.filter((v) => v.dist === d.id && v.status === "InProgress").length, DomainName: d.domain, DistributionConfig: { CallerReference: `cli-${d.created}`, Aliases: { Quantity: 0 }, DefaultRootObject: d.rootObject ?? "", Origins: { Quantity: 1, Items: [{ Id: d.origin, DomainName: d.origin, OriginPath: "", CustomOriginConfig: { HTTPPort: 80, HTTPSPort: 443, OriginProtocolPolicy: "http-only" } }] }, DefaultCacheBehavior: { TargetOriginId: d.origin, ViewerProtocolPolicy: "allow-all", CachePolicyId: "658327ea-f89d-4fab-a63d-7e88639e58f6" }, Comment: d.comment ?? "", PriceClass: "PriceClass_All", Enabled: true, ViewerCertificate: { CloudFrontDefaultCertificate: true }, HttpVersion: "http2" } });
    const find = () => m.dists.find((d) => d.id === (c.one("id") ?? c.one("distribution-id")));
    switch (op) {
        case "create-distribution": {
            const origin = c.one("origin-domain-name");
            if (!origin) return { ok: false, verb: "cloudfront create-distribution", lines: [{ kind: "err", text: "aws: error: the following arguments are required: --origin-domain-name (or --distribution-config)" }], extra: {} };
            const deny = c.need("cloudfront:CreateDistribution", "*");
            if (deny) return deny;
            const id = "E" + upperId(a, 13);
            const d: Distribution = { id, arn: `arn:aws:cloudfront::${ACCOUNT_ID}:distribution/${id}`, domain: `d${lowerId(a, 13)}.cloudfront.net`, origin, rootObject: c.one("default-root-object"), status: "InProgress", changed: a.now, created: a.now, cache: {} };
            m.dists.push(d);
            c.log("CreateDistribution", [{ type: "AWS::CloudFront::Distribution", name: d.arn }]);
            return { data: { Location: `https://cloudfront.amazonaws.com/2020-05-31/distribution/${id}`, ETag: upperId(a, 14), Distribution: distJson(d) }, extra: { dist: id, domain: d.domain } };
        }
        case "get-distribution": {
            const d = find();
            if (!d) return c.fail("NoSuchDistribution", "The specified distribution does not exist.");
            return { data: { ETag: upperId(a, 14), Distribution: distJson(d) }, extra: { status: d.status } };
        }
        case "list-distributions":
            return { data: { DistributionList: { Items: m.dists.map((d) => ({ Id: d.id, ARN: d.arn, Status: d.status, DomainName: d.domain, Origins: { Quantity: 1, Items: [{ Id: d.origin, DomainName: d.origin }] }, Enabled: true, PriceClass: "PriceClass_All" })), Quantity: m.dists.length } } };
        case "create-invalidation": {
            const d = find();
            if (!d) return c.fail("NoSuchDistribution", "The specified distribution does not exist.");
            const paths = (c.flags.paths ?? []).map((p) => p.replace(/^["']|["']$/g, ""));
            if (!paths.length) return { ok: false, verb: "cloudfront create-invalidation", lines: [{ kind: "err", text: "aws: error: the following arguments are required: --paths" }], extra: {} };
            for (const k of Object.keys(d.cache)) if (paths.some((p) => p === k || (p.endsWith("*") && k.startsWith(p.slice(0, -1))))) delete d.cache[k];
            const v = { id: "I" + upperId(a, 13), dist: d.id, paths, created: a.now, status: "InProgress" as const };
            m.invalidations.push(v);
            return { data: { Location: `https://cloudfront.amazonaws.com/2020-05-31/distribution/${d.id}/invalidation/${v.id}`, Invalidation: { Id: v.id, Status: v.status, CreateTime: iamTime(v.created), InvalidationBatch: { Paths: { Quantity: paths.length, Items: paths }, CallerReference: `cli-${a.now}` } } }, extra: { invalidated: paths } };
        }
    }
    return unknownOp(c, "cloudfront", op);
}

// ---------- AWS Backup ----------
/** What kind of resource an ARN is, and whether it exists */
function backupTarget(a: AwsAccount, arn: string): string | undefined {
    const rds = /^arn:aws:rds:([\w-]+):\d+:db:(.+)$/.exec(arn);
    if (rds) return a.svc.dbs.some((d) => d.id === rds[2] && d.region === rds[1]) ? "RDS" : undefined;
    const efs = /^arn:aws:elasticfilesystem:([\w-]+):\d+:file-system\/(fs-\w+)$/.exec(arn);
    if (efs) return a.svc.efs.some((f) => f.id === efs[2]) ? "EFS" : undefined;
    const ddb = /^arn:aws:dynamodb:([\w-]+):\d+:table\/(.+)$/.exec(arn);
    if (ddb) return a.svc.tables.some((t) => t.name === ddb[2]) ? "DynamoDB" : undefined;
    const vol = /^arn:aws:ec2:([\w-]+):\d+:volume\/(vol-\w+)$/.exec(arn);
    if (vol) return a.net.volumes.some((v) => v.id === vol[2] && v.state !== "deleted") ? "EBS" : undefined;
    return undefined;
}
const jsonFile = (c: Ctx, k: string): { v?: any; out?: R } => {
    const f = c.file(k);
    if (f.error) return { out: { ok: false, verb: c.opName, lines: [{ kind: "err", text: f.error }], extra: {} } };
    try {
        return { v: JSON.parse(f.text!) };
    } catch {
        return { out: { ok: false, verb: c.opName, lines: [{ kind: "err", text: `Error parsing parameter '--${k}': Invalid JSON` }], extra: {} } };
    }
};

export function backup(c: Ctx, op: string): R {
    const { a, region } = c;
    const m = a.mg;
    const vault = (n?: string) => m.vaults.find((v) => v.name === n && v.region === region);
    switch (op) {
        case "create-backup-vault": {
            const miss = required(c, "backup-vault-name");
            if (miss) return miss;
            const n = c.one("backup-vault-name")!;
            if (vault(n)) return c.fail("AlreadyExistsException", `Backup vault with the same name already exists`);
            const v = { name: n, arn: `arn:aws:backup:${region}:${ACCOUNT_ID}:backup-vault:${n}`, region, created: a.now };
            m.vaults.push(v);
            c.log("CreateBackupVault", [{ type: "AWS::Backup::BackupVault", name: v.arn }]);
            return { data: { BackupVaultName: n, BackupVaultArn: v.arn, CreationDate: iamTime(a.now) } };
        }
        case "list-backup-vaults":
            return { data: { BackupVaultList: [{ name: "Default", arn: `arn:aws:backup:${region}:${ACCOUNT_ID}:backup-vault:Default`, region, created: 0 }, ...m.vaults.filter((v) => v.region === region)].map((v) => ({ BackupVaultName: v.name, BackupVaultArn: v.arn, CreationDate: iamTime(v.created), EncryptionKeyArn: `arn:aws:kms:${region}:${ACCOUNT_ID}:key/aws-backup`, NumberOfRecoveryPoints: m.jobs.filter((j) => j.vault === v.name && j.state === "COMPLETED").length })) } };
        case "create-backup-plan": {
            const { v, out } = jsonFile(c, "backup-plan");
            if (out) return out;
            if (!v?.BackupPlanName || !Array.isArray(v.Rules) || !v.Rules.length) return c.fail("InvalidParameterValueException", "BackupPlanName and at least one rule are required");
            for (const r of v.Rules) if (!vault(r.TargetBackupVaultName) && r.TargetBackupVaultName !== "Default") return c.fail("InvalidParameterValueException", `Backup vault ${r.TargetBackupVaultName} does not exist in ${region}`);
            const id = a.uuid();
            const p = { id, arn: `arn:aws:backup:${region}:${ACCOUNT_ID}:backup-plan:${id}`, name: v.BackupPlanName, rules: v.Rules, created: a.now, version: lowerId(a, 48) };
            m.plans.push(p);
            c.log("CreateBackupPlan", [{ type: "AWS::Backup::BackupPlan", name: p.arn }]);
            return { data: { BackupPlanId: id, BackupPlanArn: p.arn, CreationDate: iamTime(a.now), VersionId: p.version }, extra: { plan: id } };
        }
        case "list-backup-plans":
            return { data: { BackupPlansList: m.plans.map((p) => ({ BackupPlanId: p.id, BackupPlanArn: p.arn, BackupPlanName: p.name, CreationDate: iamTime(p.created), VersionId: p.version })) } };
        case "create-backup-selection": {
            const miss = required(c, "backup-plan-id");
            if (miss) return miss;
            const p = m.plans.find((x) => x.id === c.one("backup-plan-id"));
            if (!p) return c.fail("ResourceNotFoundException", `Failed reading Backup plan with provided version`);
            const { v, out } = jsonFile(c, "backup-selection");
            if (out) return out;
            if (!v?.SelectionName || !v.IamRoleArn) return c.fail("InvalidParameterValueException", "SelectionName and IamRoleArn are required");
            if (!/^arn:aws:iam::\d{12}:role\//.test(v.IamRoleArn)) return c.fail("InvalidParameterValueException", `Invalid IAM role ARN: ${v.IamRoleArn}`);
            const s = { id: a.uuid(), planId: p.id, name: v.SelectionName, role: v.IamRoleArn, resources: v.Resources ?? [], created: a.now };
            m.selections.push(s);
            return { data: { SelectionId: s.id, BackupPlanId: p.id, CreationDate: iamTime(a.now) }, extra: { selection: s.id, resources: s.resources } };
        }
        case "start-backup-job": {
            const miss = required(c, "backup-vault-name", "resource-arn", "iam-role-arn");
            if (miss) return miss;
            if (!vault(c.one("backup-vault-name")) && c.one("backup-vault-name") !== "Default") return c.fail("ResourceNotFoundException", `Backup vault ${c.one("backup-vault-name")} does not exist`);
            const arn = c.one("resource-arn")!;
            const type = backupTarget(a, arn);
            if (!type) return c.fail("InvalidParameterValueException", `Invalid ARN: ${arn}. The resource doesn't exist, or this practice account can't back it up (RDS, EFS, DynamoDB and EBS work).`);
            const id = a.uuid().toUpperCase();
            const pointArn = type === "RDS" ? `arn:aws:rds:${region}:${ACCOUNT_ID}:snapshot:awsbackup:job-${id.toLowerCase()}` : `arn:aws:backup:${region}:${ACCOUNT_ID}:recovery-point:${a.uuid()}`;
            m.jobs.push({ id, vault: c.one("backup-vault-name")!, resourceArn: arn, resourceType: type, role: c.one("iam-role-arn")!, state: "CREATED", created: a.now, pointArn });
            c.log("StartBackupJob", [{ type: "AWS::Backup::BackupJob", name: id }]);
            return { data: { BackupJobId: id, RecoveryPointArn: pointArn, CreationDate: iamTime(a.now), IsParent: false }, extra: { job: id } };
        }
        case "list-backup-jobs": {
            const by = c.one("by-resource-arn");
            const st = c.one("by-state");
            const list = m.jobs.filter((j) => (!by || j.resourceArn === by) && (!st || j.state === st));
            return { data: { BackupJobs: list.map((j) => ({ AccountId: ACCOUNT_ID, BackupJobId: j.id, BackupVaultName: j.vault, BackupVaultArn: `arn:aws:backup:${region}:${ACCOUNT_ID}:backup-vault:${j.vault}`, RecoveryPointArn: j.pointArn, ResourceArn: j.resourceArn, CreationDate: iamTime(j.created), ...(j.state === "COMPLETED" ? { CompletionDate: iamTime(j.created + 12) } : {}), State: j.state, PercentDone: j.state === "COMPLETED" ? "100.0" : j.state === "RUNNING" ? "40.0" : "0.0", IamRoleArn: j.role, ResourceType: j.resourceType })) }, extra: { jobs: list.map((j) => ({ id: j.id, state: j.state, type: j.resourceType })) } };
        }
        case "list-recovery-points-by-backup-vault": {
            const miss = required(c, "backup-vault-name");
            if (miss) return miss;
            const n = c.one("backup-vault-name")!;
            if (!vault(n) && n !== "Default") return c.fail("ResourceNotFoundException", `Backup vault ${n} does not exist`);
            const list = m.jobs.filter((j) => j.vault === n && j.state === "COMPLETED");
            return { data: { RecoveryPoints: list.map((j) => ({ RecoveryPointArn: j.pointArn, BackupVaultName: n, ResourceArn: j.resourceArn, ResourceType: j.resourceType, CreatedBy: { BackupPlanId: j.planId ?? "" }, IamRoleArn: j.role, Status: "COMPLETED", CreationDate: iamTime(j.created), CompletionDate: iamTime(j.created + 12), EncryptionKeyArn: `arn:aws:kms:${region}:${ACCOUNT_ID}:key/aws-backup`, IsEncrypted: true, Lifecycle: { DeleteAfterDays: 35 } })) }, extra: { points: list.map((j) => ({ type: j.resourceType, arn: j.resourceArn })) } };
        }
    }
    return unknownOp(c, "backup", op);
}

// ---------- Well-Architected Tool (a few questions from each pillar) ----------
type WaQuestion = { id: string; pillar: string; title: string; choices: [string, string][]; best: string[] };
const none = (p: string): [string, string] => [`${p}_no`, "None of these"];
export const WA_PILLARS: [string, string][] = [
    ["operationalExcellence", "Operational Excellence"],
    ["security", "Security"],
    ["reliability", "Reliability"],
    ["performance", "Performance Efficiency"],
    ["costOptimization", "Cost Optimization"],
    ["sustainability", "Sustainability"],
];
export const WA_QUESTIONS: WaQuestion[] = [
    { id: "ops-health", pillar: "operationalExcellence", title: "OPS 8 How do you utilize workload observability in your organization?", choices: [["ops_health_kpis", "Identify key performance indicators"], ["ops_health_alerts", "Create actionable alerts"], ["ops_health_logs", "Analyze workload metrics and logs"], none("ops_health")], best: ["ops_health_kpis", "ops_health_alerts", "ops_health_logs"] },
    { id: "sec-identities", pillar: "security", title: "SEC 2 How do you manage authentication for people and machines?", choices: [["sec_id_mfa", "Use strong sign-in mechanisms (MFA)"], ["sec_id_temp", "Use temporary credentials"], ["sec_id_secrets", "Store and use secrets securely"], none("sec_id")], best: ["sec_id_mfa", "sec_id_temp", "sec_id_secrets"] },
    { id: "rel-backup", pillar: "reliability", title: "REL 9 How do you back up data?", choices: [["rel_backup_identified", "Identify and back up all data that needs to be backed up"], ["rel_backup_automated", "Perform data backup automatically"], ["rel_backup_secured", "Secure and encrypt backups"], ["rel_backup_tested", "Perform periodic recovery of the data to verify backup integrity and processes"], none("rel_backup")], best: ["rel_backup_identified", "rel_backup_automated", "rel_backup_secured", "rel_backup_tested"] },
    { id: "rel-fault-isolation", pillar: "reliability", title: "REL 10 How do you use fault isolation to protect your workload?", choices: [["rel_fi_multiaz", "Deploy the workload to multiple locations (Availability Zones)"], ["rel_fi_multiregion", "Select the appropriate locations for your multi-location deployment"], ["rel_fi_single", "Run in one Availability Zone"], none("rel_fi")], best: ["rel_fi_multiaz", "rel_fi_multiregion"] },
    { id: "rel-withstand", pillar: "reliability", title: "REL 11 How do you design your workload to withstand component failures?", choices: [["rel_wcf_monitor", "Monitor all components of the workload to detect failures"], ["rel_wcf_failover", "Fail over to healthy resources"], ["rel_wcf_autoheal", "Automate healing on all layers"], none("rel_wcf")], best: ["rel_wcf_monitor", "rel_wcf_failover", "rel_wcf_autoheal"] },
    { id: "perf-architecture", pillar: "performance", title: "PERF 1 How do you select appropriate cloud resources and architecture patterns?", choices: [["perf_arch_learn", "Learn about and understand available cloud services and features"], ["perf_arch_data", "Factor cost into architectural decisions"], ["perf_arch_benchmark", "Use benchmarking and load testing to drive decisions"], none("perf_arch")], best: ["perf_arch_learn", "perf_arch_data", "perf_arch_benchmark"] },
    { id: "cost-monitor", pillar: "costOptimization", title: "COST 3 How do you monitor your cost and usage?", choices: [["cost_mon_tags", "Add organization information to cost and usage (cost allocation tags)"], ["cost_mon_budgets", "Configure billing and cost management tools (budgets, alerts)"], ["cost_mon_decom", "Decommission resources you no longer need"], none("cost_mon")], best: ["cost_mon_tags", "cost_mon_budgets", "cost_mon_decom"] },
    { id: "sus-region", pillar: "sustainability", title: "SUS 1 How do you select Regions for your workload?", choices: [["sus_region_goals", "Choose Regions near Amazon renewable energy projects and where the grid has lower published carbon intensity"], ["sus_region_any", "Pick a Region at random"], none("sus_region")], best: ["sus_region_goals"] },
];
function risk(q: WaQuestion, picked?: string[]): "UNANSWERED" | "HIGH" | "MEDIUM" | "NONE" {
    if (!picked) return "UNANSWERED";
    if (!picked.length || picked.some((p) => p.endsWith("_no") || p === "rel_fi_single" || p === "sus_region_any")) return "HIGH";
    const got = q.best.filter((b) => picked.includes(b)).length;
    return got === q.best.length ? "NONE" : got * 2 >= q.best.length ? "MEDIUM" : "HIGH";
}
function pillarCounts(w: Workload, pillar?: string) {
    const counts: Record<string, number> = { UNANSWERED: 0, HIGH: 0, MEDIUM: 0, NONE: 0, NOT_APPLICABLE: 0 };
    for (const q of WA_QUESTIONS.filter((x) => !pillar || x.pillar === pillar)) counts[risk(q, w.answers[q.id])]++;
    return counts;
}
export const waRisk = (w: Workload, pillar: string) => pillarCounts(w, pillar);

export function wellarchitected(c: Ctx, op: string): R {
    const { a, region } = c;
    const m = a.mg;
    const w = () => m.workloads.find((x) => x.id === c.one("workload-id"));
    const notFound = () => c.fail("ResourceNotFoundException", `No workload found with id ${c.one("workload-id")}`);
    const lensOk = () => (c.one("lens-alias") ?? "wellarchitected") === "wellarchitected" || c.one("lens-alias") === "arn:aws:wellarchitected::aws:lens/wellarchitected";
    const answerJson = (wl: Workload, q: WaQuestion) => ({ QuestionId: q.id, PillarId: q.pillar, QuestionTitle: q.title, Choices: q.choices.map(([ChoiceId, Title]) => ({ ChoiceId, Title })), SelectedChoices: wl.answers[q.id] ?? [], IsApplicable: true, Risk: risk(q, wl.answers[q.id]) });
    switch (op) {
        case "create-workload": {
            const miss = required(c, "workload-name", "description", "environment");
            if (miss) return miss;
            if (!["PRODUCTION", "PREPRODUCTION"].includes(c.one("environment")!)) return c.fail("ValidationException", "Environment must be PRODUCTION or PREPRODUCTION");
            const lenses = c.flags.lenses ?? [];
            if (!lenses.includes("wellarchitected")) return c.fail("ValidationException", "Specify at least one lens: --lenses wellarchitected");
            if (m.workloads.some((x) => x.name === c.one("workload-name"))) return c.fail("ConflictException", `A workload with the name ${c.one("workload-name")} already exists`);
            const id = lowerId(a, 32);
            const wl: Workload = { id, arn: `arn:aws:wellarchitected:${region}:${ACCOUNT_ID}:workload/${id}`, name: c.one("workload-name")!, description: c.one("description")!, environment: c.one("environment")!, regions: c.flags["aws-regions"] ?? [region], owner: c.one("review-owner") ?? "", created: a.now, answers: {} };
            m.workloads.push(wl);
            c.log("CreateWorkload", [{ type: "AWS::WellArchitected::Workload", name: wl.arn }]);
            return { data: { WorkloadId: id, WorkloadArn: wl.arn }, extra: { workload: id } };
        }
        case "list-workloads":
            return { data: { WorkloadSummaries: m.workloads.map((x) => ({ WorkloadId: x.id, WorkloadArn: x.arn, WorkloadName: x.name, Owner: ACCOUNT_ID, UpdatedAt: iamTime(x.created), Lenses: ["wellarchitected"], RiskCounts: pillarCounts(x) })) } };
        case "list-answers": {
            const wl = w();
            if (!wl) return notFound();
            if (!lensOk()) return c.fail("ValidationException", "Lens alias must be wellarchitected");
            const p = c.one("pillar-id");
            if (p && !WA_PILLARS.some(([id]) => id === p)) return c.fail("ValidationException", `Invalid pillar id ${p}. Valid: ${WA_PILLARS.map(([id]) => id).join(", ")}`);
            const qs = WA_QUESTIONS.filter((q) => !p || q.pillar === p);
            return { data: { WorkloadId: wl.id, LensAlias: "wellarchitected", AnswerSummaries: qs.map((q) => answerJson(wl, q)) }, extra: { pillar: p, questions: qs.map((q) => q.id) } };
        }
        case "update-answer": {
            const miss = required(c, "workload-id", "question-id");
            if (miss) return miss;
            const wl = w();
            if (!wl) return notFound();
            const q = WA_QUESTIONS.find((x) => x.id === c.one("question-id"));
            if (!q) return c.fail("ResourceNotFoundException", `No question found with id ${c.one("question-id")}`);
            const picked = (c.flags["selected-choices"] ?? []).flatMap((x) => x.split(/[\s,]+/)).filter(Boolean);
            const bad = picked.filter((p) => !q.choices.some(([id]) => id === p));
            if (bad.length) return c.fail("ValidationException", `Invalid choice ids for question ${q.id}: ${bad.join(", ")}`);
            wl.answers[q.id] = picked;
            return { data: { WorkloadId: wl.id, LensAlias: "wellarchitected", Answer: answerJson(wl, q) }, extra: { question: q.id, risk: risk(q, picked) } };
        }
        case "get-lens-review": {
            const wl = w();
            if (!wl) return notFound();
            return { data: { WorkloadId: wl.id, LensReview: { LensAlias: "wellarchitected", LensName: "AWS Well-Architected Framework", LensStatus: "CURRENT", PillarReviewSummaries: WA_PILLARS.map(([PillarId, PillarName]) => ({ PillarId, PillarName, RiskCounts: pillarCounts(wl, PillarId) })), UpdatedAt: iamTime(a.now), RiskCounts: pillarCounts(wl) } }, extra: { review: Object.fromEntries(WA_PILLARS.map(([id]) => [id, pillarCounts(wl, id)])) } };
        }
    }
    return unknownOp(c, "wellarchitected", op);
}
