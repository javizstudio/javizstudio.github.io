/* eslint-disable @typescript-eslint/no-explicit-any */
// State and clock for management, architecture and billing services (Worlds 10-12):
// CloudWatch, CloudFormation, Systems Manager, Organizations, CloudFront, AWS Backup, the Well-Architected Tool,
// Cost Explorer, Budgets and AWS Support. The commands live in mg-*.ts.

import type { AwsAccount } from "./account";
import { evalAlarms } from "./mg-monitor";

export type Alarm = {
    name: string;
    arn: string;
    region: string;
    namespace: string;
    metric: string;
    dims: Record<string, string>;
    stat: string;
    period: number;
    evals: number;
    threshold: number;
    op: string;
    actions: string[];
    state: "INSUFFICIENT_DATA" | "OK" | "ALARM";
    reason: string;
    updated: number;
    history: { time: number; type: "StateUpdate" | "Action" | "ConfigurationUpdate"; summary: string }[];
};
export type StackResource = { logical: string; type: string; physical: string; status: string; time: number };
export type Stack = {
    name: string;
    id: string;
    region: string;
    status: string;
    created: number;
    updated?: number;
    description?: string;
    template: string;
    params: Record<string, string>;
    resources: StackResource[];
    outputs: { key: string; value: string; description?: string }[];
    events: { time: number; logical: string; type: string; status: string; reason?: string }[];
};
export type SsmCommand = { id: string; region: string; doc: string; commands: string[]; comment?: string; requested: number; targets: { Key: string; Values: string[] }[]; runs: { instanceId: string; name: string; status: "Pending" | "InProgress" | "Success" | "Failed"; output: string; code: number }[] };
export type OrgAccount = { id: string; name: string; email: string; joined: number; method: "CREATED" | "INVITED"; parent: string };
export type OrgPolicy = { id: string; name: string; description: string; content: string; type: string; awsManaged: boolean; targets: string[] };
export type Org = {
    id: string;
    rootId: string;
    created: number;
    scpEnabled: boolean;
    accounts: OrgAccount[];
    requests: { id: string; name: string; email: string; state: "IN_PROGRESS" | "SUCCEEDED" | "FAILED"; requested: number; accountId?: string; reason?: string }[];
    ous: { id: string; name: string; parent: string }[];
    policies: OrgPolicy[];
};
export type Distribution = { id: string; arn: string; domain: string; origin: string; rootObject?: string; status: "InProgress" | "Deployed"; changed: number; created: number; cache: Record<string, { lines: string[]; served?: string; at: number }>; comment?: string };
export type BackupJob = { id: string; vault: string; resourceArn: string; resourceType: string; role: string; state: "CREATED" | "RUNNING" | "COMPLETED"; created: number; pointArn: string; planId?: string };
export type Workload = { id: string; arn: string; name: string; description: string; environment: string; regions: string[]; owner: string; created: number; answers: Record<string, string[]> };
export type Budget = { name: string; amount: number; unit: string; timeUnit: string; type: string; created: number; notifications: { type: string; op: string; threshold: number; thresholdType: string; subscribers: { type: string; address: string }[] }[] };
/** One line of a past bill: what a service cost in a Region in a month (yyyy-mm) */
export type BillRow = { month: string; service: string; region: string; usd: number; team?: string };
export type SupportPlan = "Basic" | "Developer" | "Business" | "Enterprise On-Ramp" | "Enterprise";

export type MgState = {
    /** CPUUtilization samples: "asg:<name>" and "i:<instance-id>" → { t, v } */
    cpu: Record<string, { t: number; v: number }[]>;
    alarms: Alarm[];
    logRetention: Record<string, number>;
    stacks: Stack[];
    commands: SsmCommand[];
    org?: Org;
    dists: Distribution[];
    invalidations: { id: string; dist: string; paths: string[]; created: number; status: "InProgress" | "Completed" }[];
    vaults: { name: string; arn: string; region: string; created: number }[];
    plans: { id: string; arn: string; name: string; rules: any[]; created: number; version: string }[];
    selections: { id: string; planId: string; name: string; role: string; resources: string[]; created: number }[];
    jobs: BackupJob[];
    workloads: Workload[];
    budgets: Budget[];
    costTags: { key: string; type: "UserDefined" | "AWSGenerated"; status: "Active" | "Inactive"; updated: number }[];
    support: SupportPlan;
    /** Earlier months' bills (seeded by a mission); the current month adds what the account really used */
    bill: BillRow[];
};
export const newMg = (): MgState => ({ cpu: {}, alarms: [], logRetention: {}, stacks: [], commands: [], dists: [], invalidations: [], vaults: [], plans: [], selections: [], jobs: [], workloads: [], budgets: [], costTags: [], support: "Basic", bill: [] });

/** Shared id helpers */
export const lowerId = (a: AwsAccount, n: number) => a.hex(n, "abcdefghijklmnopqrstuvwxyz0123456789");
export const upperId = (a: AwsAccount, n: number) => a.hex(n, "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");

// ---------- the clock ----------
export function tickMg(a: AwsAccount) {
    const m = a.mg;
    const now = a.now;
    // CloudWatch collects CPUUtilization from every running instance, and the average per Auto Scaling group
    const sample = (k: string, v: number) => {
        const list = (m.cpu[k] = m.cpu[k] ?? []);
        list.push({ t: now, v });
        if (list.length > 900) list.splice(0, list.length - 900);
    };
    for (const i of a.net.instances) if (i.state === "running") sample(`i:${i.id}`, i.cpu);
    for (const g of a.net.asgs) {
        const run = a.net.instances.filter((i) => i.asg === g.name && i.state === "running");
        if (run.length) sample(`asg:${g.name}`, run.reduce((s, i) => s + i.cpu, 0) / run.length);
    }
    evalAlarms(a);
    // Run Command finishes on each instance after a few seconds
    for (const c of m.commands)
        for (const r of c.runs) {
            if (r.status === "Pending") r.status = "InProgress";
            else if (r.status === "InProgress" && now - c.requested >= 6) r.status = r.code === 0 ? "Success" : "Failed";
        }
    // New member accounts take a little while
    for (const r of m.org?.requests ?? []) {
        if (r.state !== "IN_PROGRESS" || now - r.requested < 8) continue;
        r.state = "SUCCEEDED";
        m.org!.accounts.push({ id: r.accountId!, name: r.name, email: r.email, joined: now, method: "CREATED", parent: m.org!.rootId });
        if (m.org!.scpEnabled) m.org!.policies.find((p) => p.id === "p-FullAWSAccess")?.targets.push(r.accountId!);
    }
    // CloudFront deploys to the edge locations
    for (const d of m.dists) if (d.status === "InProgress" && now - d.changed >= 20) d.status = "Deployed";
    for (const v of m.invalidations) if (v.status === "InProgress" && now - v.created >= 6) v.status = "Completed";
    // Backup jobs
    for (const j of m.jobs) {
        if (j.state === "CREATED" && now - j.created >= 2) j.state = "RUNNING";
        else if (j.state === "RUNNING" && now - j.created >= 12) j.state = "COMPLETED";
    }
}
