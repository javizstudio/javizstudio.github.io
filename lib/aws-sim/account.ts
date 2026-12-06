/* eslint-disable @typescript-eslint/no-explicit-any */
// The pretend AWS account: IAM, S3, security services, CloudTrail and the profiles in ~/.aws on your laptop.

import { ACCOUNT_ID, REGIONS, isoTime } from "./data";
import { newNet, type NetState } from "./ec2";
import { tickNet } from "./compute";
import { newSvc, tickSvc, type SvcState } from "./services";
import { newMg, tickMg, type MgState, type SupportPlan } from "./mg-state";
import { AWS_MANAGED, arnOf, evaluate, type Decision, type Identity, type ManagedPolicy, type PolicyDoc } from "./iam";

export type AccessKey = { id: string; secret: string; owner: Identity; status: "Active" | "Inactive"; created: number; lastUsed?: number };
export type MfaDevice = { serial: string; owner: Identity; enabled: boolean; created: number };
export type IamUser = { name: string; created: number; groups: string[]; attached: string[]; inline: Record<string, PolicyDoc>; console: boolean; tags: Record<string, string> };
export type IamGroup = { name: string; created: number; attached: string[]; inline: Record<string, PolicyDoc> };
export type IamRole = { name: string; created: number; trust: PolicyDoc; attached: string[]; inline: Record<string, PolicyDoc>; description?: string; maxSession: number };
export type S3Object = { key: string; size: number; body: string; modified: number; storageClass: string; sse: string; /** A temporary copy restored from an archive class */ restore?: { ongoing: boolean; readyAt: number; until?: number } };
export type ObjectVersion = { versionId: string; obj?: S3Object; marker: boolean; at: number };
export type Bucket = {
    name: string;
    region: string;
    created: number;
    objects: Record<string, S3Object>;
    /** Block Public Access (on by default for new buckets since April 2023) */
    bpa: { BlockPublicAcls: boolean; IgnorePublicAcls: boolean; BlockPublicPolicy: boolean; RestrictPublicBuckets: boolean };
    /** Default encryption (SSE-S3 for every bucket since January 2023) */
    encryption: { algorithm: "AES256" | "aws:kms"; kmsKey?: string };
    policy?: PolicyDoc;
    publicAcl?: boolean;
    tags: Record<string, string>;
    versioning?: "Enabled" | "Suspended";
    /** Every version of every key (oldest first), when versioning has been turned on */
    versions?: Record<string, ObjectVersion[]>;
    lifecycle?: { Rules: any[] };
};
export type KmsKey = { id: string; arn: string; description: string; manager: "CUSTOMER" | "AWS"; state: "Enabled" | "Disabled" | "PendingDeletion"; created: number; aliases: string[]; rotation: boolean };
export type Secret = { name: string; arn: string; value: string; created: number; versions: number; kmsKey: string; rotation: boolean };
export type TrailEvent = { id: string; time: number; name: string; source: string; region: string; identity: Identity; accessKey?: string; readOnly: boolean; resources: { type: string; name: string }[]; error?: string; ip: string; params?: Record<string, unknown> };
export type Finding = { id: string; type: string; severity: number; title: string; description: string; resource: string; created: number; region: string };

export const DEFAULT_BPA = { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true };
export { isoTime };

export class AwsAccount {
    now = 0;
    version = 0;
    rng: () => number;
    memo: Record<string, any> = {};
    /** Files on your laptop (the Files tab): ~/.aws/config, ~/.aws/credentials, policy documents… */
    files: Record<string, string> = {};
    /** Shell environment: AWS_PROFILE, AWS_REGION */
    env: Record<string, string> = {};
    /** Regions turned on for this account (opt-in Regions start off) */
    enabledRegions: string[] = REGIONS.filter((r) => !r.optIn).map((r) => r.name);

    // IAM
    users: IamUser[] = [];
    groups: IamGroup[] = [];
    roles: IamRole[] = [];
    policies: ManagedPolicy[] = [...AWS_MANAGED];
    keys: AccessKey[] = [];
    mfa: MfaDevice[] = [];
    passwordPolicy?: Record<string, unknown>;

    // Services
    buckets: Bucket[] = [];
    kms: KmsKey[] = [];
    secrets: Secret[] = [];
    trail: TrailEvent[] = [];
    guardduty: { detectorId?: string; enabledAt?: number; findings: Finding[] } = { findings: [] };
    /** AWS Config: the recorder and the managed rules turned on */
    config: { recording: boolean; rules: string[] } = { recording: false, rules: [] };
    /** EC2, VPC, load balancers, Auto Scaling, Lambda */
    net: NetState = newNet();
    /** Estimated charges so far this month, in USD */
    cost = 0;
    /** Storage, databases, messaging, analytics */
    svc: SvcState = newSvc();
    /** This month's charges by "service|region", for Cost Explorer */
    costBy: Record<string, number> = {};
    /** Monitoring, governance, architecture, billing and support */
    mg: MgState = newMg();

    constructor(opts: { seed?: number } = {}) {
        let a = (opts.seed ?? Math.floor(Math.random() * 1e9)) >>> 0;
        this.rng = () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        this.now = 3600 * 24 * 10;
        // A brand-new account: only the root user, and (bad idea) an access key for it on this laptop
        const rootKey = this.newKey({ kind: "root" });
        this.files[".aws/credentials"] = `[default]\naws_access_key_id = ${rootKey.id}\naws_secret_access_key = ${rootKey.secret}\n`;
        this.files[".aws/config"] = "[default]\nregion = us-east-1\noutput = json\n";
        this.kms.push({ id: this.uuid(), arn: "", description: "Default key that protects my S3 objects when no other key is defined", manager: "AWS", state: "Enabled", created: 0, aliases: ["alias/aws/s3"], rotation: true });
        this.kms[0].arn = `arn:aws:kms:us-east-1:${ACCOUNT_ID}:key/${this.kms[0].id}`;
    }

    touch() {
        this.version++;
    }
    tick() {
        this.now += 2;
        // Enabling an opt-in Region takes a few minutes
        for (const [r, at] of Object.entries((this.memo.enabling as Record<string, number> | undefined) ?? {})) {
            if (this.now - at >= 8) {
                this.enabledRegions = [...new Set([...this.enabledRegions, r])];
                delete this.memo.enabling[r];
            }
        }
        // GuardDuty needs a few minutes of data before the first findings show up
        if (this.guardduty.detectorId && this.guardduty.enabledAt !== undefined && this.now - this.guardduty.enabledAt >= 6 && this.memo.pendingFindings) {
            this.guardduty.findings.push(...(this.memo.pendingFindings as Finding[]).map((f) => ({ ...f, created: this.now })));
            this.memo.pendingFindings = undefined;
        }
        tickNet(this);
        tickSvc(this);
        tickMg(this);
        this.touch();
    }
    /** Add to the bill (and to Cost Explorer's view of it) */
    charge(service: string, region: string, usd: number) {
        this.cost += usd;
        const k = `${service}|${region}`;
        this.costBy[k] = (this.costBy[k] ?? 0) + usd;
    }
    hex(n: number, chars = "0123456789abcdef") {
        return Array.from({ length: n }, () => chars[Math.floor(this.rng() * chars.length)]).join("");
    }
    uuid() {
        return `${this.hex(8)}-${this.hex(4)}-4${this.hex(3)}-a${this.hex(3)}-${this.hex(12)}`;
    }
    newKey(owner: Identity): AccessKey {
        const k: AccessKey = { id: "AKIA" + this.hex(16, "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"), secret: this.hex(40, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/+"), owner, status: "Active", created: this.now };
        this.keys.push(k);
        return k;
    }
    writeFile(name: string, text: string) {
        this.files[name] = text;
        this.touch();
    }
    deleteFile(name: string) {
        delete this.files[name];
        this.touch();
    }

    // ---------- ~/.aws ----------
    /** INI sections: { "default": {...}, "dev": {...} } (config's "profile dev" becomes "dev") */
    ini(file: string): Record<string, Record<string, string>> {
        const out: Record<string, Record<string, string>> = {};
        let cur: Record<string, string> | undefined;
        for (const raw of (this.files[file] ?? "").split("\n")) {
            const l = raw.trim();
            if (!l || l.startsWith("#") || l.startsWith(";")) continue;
            const sec = /^\[(?:profile\s+)?([^\]]+)\]$/.exec(l);
            if (sec) {
                cur = out[sec[1].trim()] = out[sec[1].trim()] ?? {};
                continue;
            }
            const kv = /^([\w.]+)\s*=\s*(.*)$/.exec(l);
            if (kv && cur) cur[kv[1]] = kv[2].trim();
        }
        return out;
    }
    /** Write one value into ~/.aws/config or ~/.aws/credentials, like aws configure set */
    iniSet(file: string, profile: string, key: string, value: string) {
        const header = file.endsWith("credentials") || profile === "default" ? `[${profile}]` : `[profile ${profile}]`;
        const lines = (this.files[file] ?? "").replace(/\n$/, "").split("\n").filter((l, i, a) => l || i < a.length - 1);
        let start = lines.findIndex((l) => l.trim() === header);
        if (start < 0) {
            if (lines.length && lines[lines.length - 1] !== "") lines.push("");
            lines.push(header);
            start = lines.length - 1;
        }
        let end = start + 1;
        while (end < lines.length && !lines[end].trim().startsWith("[")) end++;
        const at = lines.slice(start + 1, end).findIndex((l) => l.trim().startsWith(key + " ") || l.trim().startsWith(key + "="));
        if (at >= 0) lines[start + 1 + at] = `${key} = ${value}`;
        else {
            let ins = end;
            while (ins > start + 1 && lines[ins - 1].trim() === "") ins--;
            lines.splice(ins, 0, `${key} = ${value}`);
        }
        this.writeFile(file, lines.join("\n").replace(/\n{3,}/g, "\n\n") + "\n");
    }

    // ---------- IAM helpers ----------
    user(name: string) {
        return this.users.find((u) => u.name === name);
    }
    role(name: string) {
        return this.roles.find((r) => r.name === name);
    }
    group(name: string) {
        return this.groups.find((g) => g.name === name);
    }
    policyByArn(arn: string) {
        return this.policies.find((p) => p.arn === arn);
    }
    /** All policies that apply to an identity (attached, inline, and its groups') */
    policiesOf(id: Identity): { name: string; doc: PolicyDoc }[] {
        const managed = (arns: string[]) => arns.map((a) => this.policyByArn(a)).filter((p): p is ManagedPolicy => !!p).map((p) => ({ name: p.name, doc: p.doc }));
        const inline = (m: Record<string, PolicyDoc>) => Object.entries(m).map(([name, doc]) => ({ name, doc }));
        if (id.kind === "user") {
            const u = this.user(id.name);
            if (!u) return [];
            return [...managed(u.attached), ...inline(u.inline), ...u.groups.flatMap((g) => {
                const gr = this.group(g);
                return gr ? [...managed(gr.attached), ...inline(gr.inline)] : [];
            })];
        }
        if (id.kind === "role") {
            const r = this.role(id.name);
            return r ? [...managed(r.attached), ...inline(r.inline)] : [];
        }
        return [];
    }
    mfaActive(id: Identity) {
        return this.mfa.some((m) => m.enabled && JSON.stringify(m.owner) === JSON.stringify(id));
    }
    /** Can this identity do the action? Root can do anything in its own account. */
    authorize(id: Identity, action: string, resource: string, ctx: { mfa: boolean; region: string }, resourcePolicy?: { name: string; doc: PolicyDoc }): Decision {
        if (id.kind === "root") return { allowed: true, reason: "root" };
        return evaluate(this.policiesOf(id), action, resource, { ...ctx, username: id.kind === "user" ? id.name : undefined }, resourcePolicy ? { ...resourcePolicy, principalArn: arnOf(id) } : undefined);
    }

    // ---------- CloudTrail ----------
    record(e: Omit<TrailEvent, "id" | "time" | "ip"> & { ip?: string }) {
        this.trail.push({ id: this.uuid(), time: this.now, ip: e.ip ?? "203.0.113.24", ...e });
        if (this.trail.length > 3000) this.trail.splice(0, this.trail.length - 3000);
    }

    /** The AWS Management Console: root MFA can only be set up there (not with the CLI) */
    consoleEnableRootMfa() {
        if (this.mfaActive({ kind: "root" })) return;
        this.mfa.push({ serial: `arn:aws:iam::${ACCOUNT_ID}:mfa/root-account-mfa-device`, owner: { kind: "root" }, enabled: true, created: this.now });
        this.record({ name: "EnableMFADevice", source: "iam.amazonaws.com", region: "us-east-1", identity: { kind: "root" }, readOnly: false, resources: [{ type: "AWS::IAM::MFADevice", name: "root-account-mfa-device" }], ip: "AWS Internal" });
        this.touch();
    }

    /** The console's Support Center: change the support plan (there's no API for this) */
    consoleSetSupportPlan(plan: SupportPlan) {
        if (this.mg.support === plan) return;
        this.mg.support = plan;
        this.record({ name: "UpdateSupportPlan", source: "supportplans.amazonaws.com", region: "us-east-1", identity: { kind: "root" }, readOnly: false, resources: [], ip: "AWS Internal" });
        this.touch();
    }

    bucket(name: string) {
        return this.buckets.find((b) => b.name === name);
    }
    /** Is a bucket readable by anyone on the internet? (a public policy or ACL that Block Public Access doesn't stop) */
    bucketPublic(b: Bucket): boolean {
        const policyPublic = !!b.policy && (Array.isArray(b.policy.Statement) ? b.policy.Statement : [b.policy.Statement]).some((s) => s.Effect === "Allow" && (s.Principal === "*" || (s.Principal as any)?.AWS === "*"));
        return (policyPublic && !b.bpa.RestrictPublicBuckets) || (!!b.publicAcl && !b.bpa.IgnorePublicAcls);
    }
}

/** Buckets that other AWS customers already own (bucket names are global) */
export const TAKEN_BUCKETS = ["test", "my-bucket", "backup", "data", "logs", "website", "images", "assets", "my-first-bucket"];
