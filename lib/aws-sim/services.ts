/* eslint-disable @typescript-eslint/no-explicit-any */
// Storage, databases, messaging, analytics and AI services: EBS snapshots, EFS, S3 versions/restores/lifecycle,
// RDS, DynamoDB, SQS, SNS, EventBridge, Athena (with a Glue table), Comprehend and Translate.

import type { AwsAccount, S3Object } from "./account";
import { ACCOUNT_ID, azsOf, isoTime } from "./data";
import { hashId, iamTime, required, shorthand, unknownOp, type Ctx, type R } from "./cli";

const iso = iamTime;
/** A stable 32-hex digest that looks like an MD5 */
const md5ish = (s: string) => [7, 13, 31, 101].map((seed) => {
    let h = seed;
    for (const ch of s) h = (Math.imul(h ^ ch.charCodeAt(0), 16777619) + seed) >>> 0;
    return h.toString(16).padStart(8, "0");
}).join("");

export type Snapshot = { id: string; volumeId: string; region: string; size: number; state: "pending" | "completed"; started: number; description: string; copiedFrom?: string };
export type FileSystem = { id: string; region: string; name: string; state: "creating" | "available"; created: number; mountTargets: { id: string; subnetId: string; az: string; ip: string; state: "creating" | "available"; created: number }[] };
export type DbSubnetGroup = { name: string; region: string; description: string; subnets: string[]; vpcId: string };
export type DbInstance = { id: string; region: string; engine: string; engineVersion: string; cls: string; storage: number; user: string; secretArn?: string; multiAz: boolean; az: string; secondaryAz?: string; status: string; changed: number; subnetGroup: string; sgIds: string[]; public: boolean; backupDays: number; replicaOf?: string; endpoint: string; port: number; created: number };
export type DbEvent = { time: number; source: string; message: string };
export type DdbTable = { name: string; region: string; hash: { name: string; type: string }; range?: { name: string; type: string }; billing: string; status: "CREATING" | "ACTIVE"; created: number; items: Record<string, any>[] };
export type Queue = { name: string; region: string; url: string; arn: string; fifo: boolean; visibility: number; messages: { id: string; body: string; sent: number; invisibleUntil: number; receipt?: string; receives: number }[] };
export type Topic = { name: string; arn: string; region: string; subs: { arn: string; protocol: string; endpoint: string; confirmed: boolean }[] };
export type Rule = { name: string; region: string; pattern?: any; schedule?: string; state: "ENABLED" | "DISABLED"; targets: { id: string; arn: string }[]; lastRun: number };
export type AthenaQuery = { id: string; sql: string; started: number; output?: string; state: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED"; error?: string; rows?: string[][]; scanned: number };
export type GlueTable = { db: string; name: string; location: string; columns: { name: string; type: string }[] };

export type SvcState = {
    snapshots: Snapshot[];
    efs: FileSystem[];
    dbSubnetGroups: DbSubnetGroup[];
    dbs: DbInstance[];
    dbEvents: DbEvent[];
    tables: DdbTable[];
    queues: Queue[];
    topics: Topic[];
    rules: Rule[];
    queries: AthenaQuery[];
    glue: GlueTable[];
};
export const newSvc = (): SvcState => ({ snapshots: [], efs: [], dbSubnetGroups: [], dbs: [], dbEvents: [], tables: [], queues: [], topics: [], rules: [], queries: [], glue: [] });

export const DB_PRICES: Record<string, number> = { "db.t3.micro": 0.026, "db.t4g.micro": 0.025, "db.t3.small": 0.052, "db.m7g.large": 0.204, "db.r7g.large": 0.312 };
const ARCHIVE = ["GLACIER", "DEEP_ARCHIVE"];
const STORAGE_CLASSES = ["STANDARD", "INTELLIGENT_TIERING", "STANDARD_IA", "ONEZONE_IA", "GLACIER_IR", "GLACIER", "DEEP_ARCHIVE", "REDUCED_REDUNDANCY", "EXPRESS_ONEZONE"];
export const validStorageClass = (s: string) => STORAGE_CLASSES.includes(s);
/** Archive objects must be restored before they can be read (Instant Retrieval doesn't need that) */
export const needsRestore = (o: S3Object, now: number) => ARCHIVE.includes(o.storageClass) && !(o.restore && !o.restore.ongoing && (o.restore.until ?? Infinity) > now);
export const ARCHIVE_WARNING = (b: string, k: string, cls: string) => `warning: Skipping file s3://${b}/${k}. Object is of storage class ${cls}. Unable to perform download operations on ${cls} objects. You must restore the object to be able to perform the operation. See aws s3 download help for additional parameter options to ignore or force these transfers.`;

const prop = (c: Ctx, k: string): any => {
    const v = c.one(k);
    if (v === undefined) return undefined;
    const text = v.startsWith("file://") ? c.a.files[v.slice(7).replace(/^\.\//, "")] : v;
    try {
        return JSON.parse(text ?? "");
    } catch {
        return undefined;
    }
};
const bad = (c: Ctx, k: string) => ({ ok: false, verb: c.opName, lines: [{ kind: "err" as const, text: `Error parsing parameter '--${k}': Invalid JSON` }], extra: {} });
const list = (c: Ctx, k: string) => (c.flags[k] ?? []).flatMap((x) => x.split(",")).filter(Boolean);

// ---------- the clock ----------
export function tickSvc(a: AwsAccount) {
    const s = a.svc;
    const now = a.now;
    for (const sn of s.snapshots) if (sn.state === "pending" && now - sn.started >= 8) sn.state = "completed";
    for (const f of s.efs) {
        if (f.state === "creating" && now - f.created >= 4) f.state = "available";
        for (const m of f.mountTargets) if (m.state === "creating" && now - m.created >= 6) m.state = "available";
    }
    for (const b of a.buckets) for (const o of Object.values(b.objects)) if (o.restore?.ongoing && now >= o.restore.readyAt) o.restore = { ...o.restore, ongoing: false };
    for (const d of s.dbs) {
        const age = now - d.changed;
        const ev = (m: string) => s.dbEvents.push({ time: now, source: d.id, message: m });
        if (d.status === "creating" && age >= 20) {
            d.status = "backing-up";
            d.changed = now;
        } else if (d.status === "backing-up" && age >= 6) {
            d.status = "available";
            d.changed = now;
            ev(d.replicaOf ? "DB instance created (read replica)" : "DB instance created");
        } else if (d.status === "rebooting" && age >= 10) {
            d.status = "available";
            d.changed = now;
            if (a.memo[`failover:${d.id}`]) {
                [d.az, d.secondaryAz] = [d.secondaryAz!, d.az];
                ev("Multi-AZ instance failover completed");
                delete a.memo[`failover:${d.id}`];
            } else ev("DB instance restarted");
        } else if (d.status === "deleting" && age >= 6) d.status = "deleted";
    }
    s.dbs = s.dbs.filter((d) => d.status !== "deleted");
    for (const t of s.tables) if (t.status === "CREATING" && now - t.created >= 4) t.status = "ACTIVE";
    for (const q of s.queries) {
        if (q.state === "QUEUED") q.state = "RUNNING";
        else if (q.state === "RUNNING" && now - q.started >= 4) runAthena(a, q);
    }
    // EventBridge schedules: rate(N minutes)
    for (const r of s.rules) {
        const m = /^rate\((\d+) minutes?\)$/.exec(r.schedule ?? "");
        if (!m || r.state !== "ENABLED" || now - r.lastRun < Number(m[1]) * 60) continue;
        r.lastRun = now;
        deliver(a, r, { version: "0", id: a.uuid(), "detail-type": "Scheduled Event", source: "aws.events", account: ACCOUNT_ID, time: isoTime(now), region: r.region, resources: [`arn:aws:events:${r.region}:${ACCOUNT_ID}:rule/${r.name}`], detail: {} });
    }
    // The bill: RDS by the hour (twice for Multi-AZ), snapshots and EFS by the GB-month
    for (const d of s.dbs) if (d.status !== "stopped") a.charge("Amazon Relational Database Service", d.region, ((DB_PRICES[d.cls] ?? 0.05) * (d.multiAz ? 2 : 1) * 2) / 3600);
    for (const sn of s.snapshots) a.charge("EC2 - Other", sn.region, ((sn.size * 0.05) / 730) * (2 / 3600));
}

// ---------- EventBridge: events from services, matched against rules ----------
function matches(pattern: any, ev: any): boolean {
    if (!pattern || typeof pattern !== "object") return false;
    return Object.entries(pattern).every(([k, want]) => {
        const have = ev?.[k];
        if (Array.isArray(want)) return want.some((w) => (typeof w === "object" && w?.prefix ? String(have ?? "").startsWith(w.prefix) : w === have));
        if (typeof want === "object") return matches(want, have);
        return want === have;
    });
}
/** Called by other parts of the account (EC2 state changes, …) */
export function emitEvent(a: AwsAccount, ev: { source: string; "detail-type": string; region: string; resources?: string[]; detail: any }) {
    const full = { version: "0", id: a.uuid(), account: ACCOUNT_ID, time: isoTime(a.now), resources: [], ...ev };
    for (const r of a.svc.rules) if (r.state === "ENABLED" && r.region === ev.region && r.pattern && matches(r.pattern, full)) deliver(a, r, full);
}
function deliver(a: AwsAccount, r: Rule, ev: any) {
    for (const t of r.targets) {
        if (t.arn.includes(":sns:")) publish(a, t.arn, JSON.stringify(ev), "EventBridge rule " + r.name);
        else if (t.arn.includes(":sqs:")) a.svc.queues.find((q) => q.arn === t.arn)?.messages.push({ id: a.uuid(), body: JSON.stringify(ev), sent: a.now, invisibleUntil: 0, receives: 0 });
        else if (t.arn.includes(":lambda:")) {
            const f = a.net.fns.find((x) => x.arn === t.arn);
            if (f) f.invocations++;
        }
    }
}
export function publish(a: AwsAccount, topicArn: string, message: string, subject?: string) {
    const t = a.svc.topics.find((x) => x.arn === topicArn);
    if (!t) return undefined;
    const id = a.uuid();
    for (const s of t.subs.filter((x) => x.confirmed)) {
        if (s.protocol === "sqs") {
            const q = a.svc.queues.find((x) => x.arn === s.endpoint);
            q?.messages.push({ id: a.uuid(), body: JSON.stringify({ Type: "Notification", MessageId: id, TopicArn: t.arn, ...(subject ? { Subject: subject } : {}), Message: message, Timestamp: isoTime(a.now) }), sent: a.now, invisibleUntil: 0, receives: 0 });
        } else if (s.protocol === "lambda") {
            const f = a.net.fns.find((x) => x.arn === s.endpoint);
            if (f) f.invocations++;
        }
    }
    return id;
}

// ---------- S3 extras (s3api) ----------
export function s3apiExtra(c: Ctx, op: string): R {
    const { a } = c;
    const bn = c.one("bucket");
    const b = bn ? a.bucket(bn) : undefined;
    if (!b && op !== "list-buckets") return c.fail("NoSuchBucket", "The specified bucket does not exist");
    const bk = b!;
    const deny = c.need(`s3:${op === "list-object-versions" ? "ListBucketVersions" : op === "head-object" || op === "get-object" ? "GetObject" : op === "restore-object" ? "RestoreObject" : op === "delete-object" ? "DeleteObject" : op === "put-object" ? "PutObject" : op.includes("lifecycle") ? (op.startsWith("put") ? "PutLifecycleConfiguration" : "GetLifecycleConfiguration") : op.includes("versioning") ? (op.startsWith("put") ? "PutBucketVersioning" : "GetBucketVersioning") : "ListBucket"}`, `arn:aws:s3:::${bn}`);
    if (deny) return deny;
    const key = c.one("key") ?? "";
    switch (op) {
        case "put-bucket-versioning": {
            const cfg = shorthand(c.one("versioning-configuration") ?? "");
            const st = cfg.Status ?? prop(c, "versioning-configuration")?.Status;
            if (st !== "Enabled" && st !== "Suspended") return c.fail("MalformedXML", "The XML you provided was not well-formed or did not validate against our published schema");
            bk.versioning = st;
            bk.versions = bk.versions ?? {};
            // What's already there becomes the "null" version
            for (const [k, o] of Object.entries(bk.objects)) if (!bk.versions[k]) bk.versions[k] = [{ versionId: "null", obj: o, marker: false, at: o.modified }];
            c.log("PutBucketVersioning", [{ type: "AWS::S3::Bucket", name: bk.name }]);
            return { data: undefined, lines: [], extra: { versioning: st } };
        }
        case "get-bucket-versioning":
            return { data: bk.versioning ? { Status: bk.versioning, MFADelete: "Disabled" } : {}, lines: bk.versioning ? undefined : [] };
        case "list-object-versions": {
            const prefix = c.one("prefix") ?? "";
            const vs = Object.entries(bk.versions ?? {}).filter(([k]) => k.startsWith(prefix));
            const latest = (k: string, i: number) => i === (bk.versions![k].length - 1);
            return {
                data: {
                    Versions: vs.flatMap(([k, list2]) => list2.map((v, i) => ({ v, i, k })).filter((x) => !x.v.marker).reverse().map((x) => ({ ETag: `"${hashId(x.v.versionId).toLowerCase()}"`, Size: x.v.obj!.size, StorageClass: x.v.obj!.storageClass, Key: x.k, VersionId: x.v.versionId, IsLatest: latest(x.k, x.i), LastModified: iso(x.v.at) }))),
                    DeleteMarkers: vs.flatMap(([k, list2]) => list2.map((v, i) => ({ v, i, k })).filter((x) => x.v.marker).map((x) => ({ Key: x.k, VersionId: x.v.versionId, IsLatest: latest(x.k, x.i), LastModified: iso(x.v.at) }))),
                },
                extra: { versions: vs.map(([k, l]) => ({ key: k, n: l.filter((v) => !v.marker).length, markers: l.filter((v) => v.marker).map((v) => v.versionId) })) },
            };
        }
        case "delete-object": {
            const vid = c.one("version-id");
            if (!vid) {
                if (bk.versioning === "Enabled") {
                    const m = { versionId: a.hex(32, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._"), marker: true, at: a.now };
                    (bk.versions![key] = bk.versions![key] ?? []).push(m);
                    delete bk.objects[key];
                    return { data: { DeleteMarker: true, VersionId: m.versionId }, extra: { deleted: key, marker: m.versionId } };
                }
                delete bk.objects[key];
                return { data: undefined, lines: [] };
            }
            const l = bk.versions?.[key] ?? [];
            const k2 = l.findIndex((v) => v.versionId === vid);
            if (k2 < 0) return c.fail("NoSuchVersion", "The specified version does not exist.");
            const wasMarker = l[k2].marker;
            l.splice(k2, 1);
            // The newest remaining version becomes the current object (removing a delete marker "undeletes")
            const top = l[l.length - 1];
            if (top && !top.marker) bk.objects[key] = top.obj!;
            else delete bk.objects[key];
            c.log("DeleteObject", [{ type: "AWS::S3::Object", name: `${bk.name}/${key}` }]);
            return { data: { ...(wasMarker ? { DeleteMarker: true } : {}), VersionId: vid }, extra: { removedVersion: vid, wasMarker, key } };
        }
        case "head-object":
        case "get-object": {
            const vid = c.one("version-id");
            const o = vid ? bk.versions?.[key]?.find((v) => v.versionId === vid)?.obj : bk.objects[key];
            if (!o) return c.fail(op === "head-object" ? "404" : "NoSuchKey", op === "head-object" ? "Not Found" : "The specified key does not exist.");
            const meta = { AcceptRanges: "bytes", LastModified: new Date(Date.UTC(2025, 2, 3, 9) + o.modified * 1000).toUTCString(), ContentLength: o.size, ETag: `"${hashId(o.body).toLowerCase()}"`, ...(vid || bk.versioning ? { VersionId: vid ?? bk.versions?.[key]?.slice(-1)[0]?.versionId } : {}), ContentType: "binary/octet-stream", ServerSideEncryption: o.sse, ...(o.storageClass !== "STANDARD" ? { StorageClass: o.storageClass } : {}), ...(o.restore ? { Restore: o.restore.ongoing ? 'ongoing-request="true"' : `ongoing-request="false", expiry-date="${new Date(Date.UTC(2025, 2, 3, 9) + (o.restore.until ?? 0) * 1000).toUTCString()}"` } : {}) };
            if (op === "head-object") return { data: meta, extra: { head: { key, storageClass: o.storageClass, restore: o.restore } } };
            const out = c.pos[c.pos.length - 1];
            if (!out) return { ok: false, verb: op, lines: [{ kind: "err", text: "aws: error: the following arguments are required: outfile" }], extra: {} };
            if (needsRestore(o, a.now)) return c.fail("InvalidObjectState", "The operation is not valid for the object's storage class");
            a.writeFile(out.replace(/^\.\//, ""), o.body);
            return { data: meta, extra: { got: { key, version: vid, file: out } } };
        }
        case "restore-object": {
            const o = bk.objects[key];
            if (!o) return c.fail("NoSuchKey", "The specified key does not exist.");
            if (!ARCHIVE.includes(o.storageClass)) return c.fail("InvalidObjectState", `Restore is not allowed for the object's current storage class (${o.storageClass})`);
            if (o.restore?.ongoing) return c.fail("RestoreAlreadyInProgress", "Object restore is already in progress");
            const req = prop(c, "restore-request") ?? {};
            const tier = req?.GlacierJobParameters?.Tier ?? "Standard";
            if (o.storageClass === "DEEP_ARCHIVE" && tier === "Expedited") return c.fail("InvalidArgument", "Expedited retrieval is not available for objects in the DEEP_ARCHIVE storage class.");
            // Expedited: 1-5 minutes, Standard: 3-5 hours, Bulk: 5-12 hours (sped up here)
            const wait = tier === "Expedited" ? 6 : tier === "Bulk" ? 40 : 20;
            o.restore = { ongoing: true, readyAt: a.now + wait, until: a.now + Number(req?.Days ?? 1) * 86400 };
            c.log("RestoreObject", [{ type: "AWS::S3::Object", name: `${bk.name}/${key}` }]);
            return { data: undefined, lines: [], extra: { restoring: key, tier } };
        }
        case "put-bucket-lifecycle-configuration": {
            const cfg = prop(c, "lifecycle-configuration");
            if (!cfg?.Rules?.length) return bad(c, "lifecycle-configuration");
            for (const r of cfg.Rules) {
                if (!r.ID || !["Enabled", "Disabled"].includes(r.Status) || (!r.Filter && r.Prefix === undefined)) return c.fail("MalformedXML", "The XML you provided was not well-formed or did not validate against our published schema");
                for (const t of r.Transitions ?? []) {
                    if (!validStorageClass(t.StorageClass)) return c.fail("InvalidArgument", `Invalid storage class: ${t.StorageClass}`);
                    if ((t.StorageClass === "STANDARD_IA" || t.StorageClass === "ONEZONE_IA") && Number(t.Days) < 30) return c.fail("InvalidArgument", `'Days' in Transition action must be greater than or equal to 30 for storageClass '${t.StorageClass}'`);
                }
            }
            bk.lifecycle = cfg;
            c.log("PutBucketLifecycle", [{ type: "AWS::S3::Bucket", name: bk.name }]);
            return { data: undefined, lines: [], extra: { lifecycle: cfg.Rules.map((r: any) => r.ID) } };
        }
        case "get-bucket-lifecycle-configuration":
            if (!bk.lifecycle) return c.fail("NoSuchLifecycleConfiguration", "The lifecycle configuration does not exist");
            return { data: { Rules: bk.lifecycle.Rules }, extra: { lifecycle: bk.lifecycle.Rules.map((r: any) => r.ID) } };
        case "list-objects-v2": {
            const prefix = c.one("prefix") ?? "";
            const os = Object.values(bk.objects).filter((o) => o.key.startsWith(prefix));
            return { data: { Contents: os.map((o) => ({ Key: o.key, LastModified: iso(o.modified), Size: o.size, StorageClass: o.storageClass })), KeyCount: os.length } };
        }
        default:
            return unknownOp(c, "s3api", op);
    }
}

// ---------- EBS snapshots (ec2) ----------
export function ebsExtra(c: Ctx, op: string): R | undefined {
    const { a, region } = c;
    const s = a.svc;
    const snapJson = (x: Snapshot) => ({ SnapshotId: x.id, VolumeId: x.volumeId, VolumeSize: x.size, State: x.state, Progress: x.state === "completed" ? "100%" : "42%", StartTime: iso(x.started), Description: x.description, OwnerId: ACCOUNT_ID, Encrypted: false, StorageTier: "standard" });
    switch (op) {
        case "create-snapshot": {
            const miss = required(c, "volume-id");
            if (miss) return miss;
            const v = a.net.volumes.find((x) => x.id === c.one("volume-id") && x.state !== "deleted");
            if (!v) return c.fail("InvalidVolume.NotFound", `The volume '${c.one("volume-id")}' does not exist.`);
            const sn: Snapshot = { id: `snap-0${a.hex(16)}`, volumeId: v.id, region: v.region, size: v.size, state: "pending", started: a.now, description: c.one("description") ?? "" };
            s.snapshots.push(sn);
            c.log("CreateSnapshot", [{ type: "AWS::EC2::Snapshot", name: sn.id }]);
            return { data: snapJson(sn), extra: { snapshot: sn.id } };
        }
        case "describe-snapshots": {
            const ids = list(c, "snapshot-ids");
            const ss = s.snapshots.filter((x) => x.region === region && (!ids.length || ids.includes(x.id)));
            return { data: { Snapshots: ss.map(snapJson) }, extra: { snapshots: ss.map((x) => ({ id: x.id, state: x.state, region: x.region, from: x.copiedFrom })) } };
        }
        case "copy-snapshot": {
            const miss = required(c, "source-region", "source-snapshot-id");
            if (miss) return miss;
            const src = s.snapshots.find((x) => x.id === c.one("source-snapshot-id") && x.region === c.one("source-region"));
            if (!src) return c.fail("InvalidSnapshot.NotFound", `The snapshot '${c.one("source-snapshot-id")}' does not exist.`);
            if (src.state !== "completed") return c.fail("IncorrectState", `Snapshot is in invalid state - pending`);
            const sn: Snapshot = { id: `snap-0${a.hex(16)}`, volumeId: "vol-ffffffff", region, size: src.size, state: "pending", started: a.now, description: c.one("description") ?? `Copied for DestinationAmi from ${src.id}`, copiedFrom: `${src.region}/${src.id}` };
            s.snapshots.push(sn);
            c.log("CopySnapshot", [{ type: "AWS::EC2::Snapshot", name: sn.id }]);
            return { data: { SnapshotId: sn.id }, extra: { copied: sn.id, to: region } };
        }
        case "create-volume": {
            const az = c.one("availability-zone");
            if (!az || !azsOf(region).some((z) => z.name === az)) return c.fail("InvalidParameterValue", `Invalid availability zone: [${az ?? ""}]`);
            const sn = c.one("snapshot-id") ? s.snapshots.find((x) => x.id === c.one("snapshot-id") && x.region === region) : undefined;
            if (c.one("snapshot-id") && !sn) return c.fail("InvalidSnapshot.NotFound", `The snapshot '${c.one("snapshot-id")}' does not exist.`);
            const v = { id: `vol-0${a.hex(16)}`, region, az, size: Number(c.one("size") ?? sn?.size ?? 8), type: c.one("volume-type") ?? "gp3", state: "available" as const, deleteOnTermination: false, created: a.now };
            a.net.volumes.push(v);
            return { data: { VolumeId: v.id, Size: v.size, AvailabilityZone: az, State: "creating", VolumeType: v.type, SnapshotId: sn?.id ?? "" }, extra: { volume: v.id } };
        }
        default:
            return undefined;
    }
}

// ---------- EFS ----------
export function efs(c: Ctx, op: string): R {
    const { a, region } = c;
    const fs = a.svc.efs;
    const fsJson = (f: FileSystem) => ({ FileSystemId: f.id, FileSystemArn: `arn:aws:elasticfilesystem:${region}:${ACCOUNT_ID}:file-system/${f.id}`, LifeCycleState: f.state, Name: f.name, NumberOfMountTargets: f.mountTargets.length, PerformanceMode: "generalPurpose", ThroughputMode: "elastic", Encrypted: true, SizeInBytes: { Value: 6144 } });
    switch (op) {
        case "create-file-system": {
            const name = (c.flags.tags ?? []).map(shorthand).find((t) => t.Key === "Name")?.Value ?? "";
            const f: FileSystem = { id: `fs-0${a.hex(16)}`, region, name, state: "creating", created: a.now, mountTargets: [] };
            fs.push(f);
            c.log("CreateFileSystem", [{ type: "AWS::EFS::FileSystem", name: f.id }]);
            return { data: fsJson(f), extra: { fs: f.id } };
        }
        case "describe-file-systems":
            return { data: { FileSystems: fs.filter((f) => f.region === region).map(fsJson) } };
        case "create-mount-target": {
            const miss = required(c, "file-system-id", "subnet-id");
            if (miss) return miss;
            const f = fs.find((x) => x.id === c.one("file-system-id"));
            if (!f) return c.fail("FileSystemNotFound", `File system '${c.one("file-system-id")}' does not exist.`);
            if (f.state !== "available") return c.fail("IncorrectFileSystemLifeCycleState", "File system is not in the available state.");
            const sn = a.net.subnets.find((x) => x.id === c.one("subnet-id"));
            if (!sn) return c.fail("SubnetNotFound", `The subnet ID '${c.one("subnet-id")}' does not exist`);
            if (f.mountTargets.some((m) => m.az === sn.az)) return c.fail("MountTargetConflict", `A mount target already exists in this AZ (${sn.az}).`);
            const m = { id: `fsmt-0${a.hex(16)}`, subnetId: sn.id, az: sn.az, ip: sn.cidr.replace(/\.0\/\d+$/, ".200"), state: "creating" as const, created: a.now };
            f.mountTargets.push(m);
            return { data: { MountTargetId: m.id, FileSystemId: f.id, SubnetId: sn.id, LifeCycleState: "creating", IpAddress: m.ip, AvailabilityZoneName: sn.az }, extra: { mountTarget: m.id } };
        }
        case "describe-mount-targets": {
            const f = fs.find((x) => x.id === c.one("file-system-id"));
            if (!f) return c.fail("FileSystemNotFound", `File system '${c.one("file-system-id")}' does not exist.`);
            return { data: { MountTargets: f.mountTargets.map((m) => ({ MountTargetId: m.id, FileSystemId: f.id, SubnetId: m.subnetId, LifeCycleState: m.state, IpAddress: m.ip, AvailabilityZoneName: m.az })) }, extra: { mountTargets: f.mountTargets.map((m) => ({ az: m.az, state: m.state })) } };
        }
        default:
            return unknownOp(c, "efs", op);
    }
}

// ---------- RDS ----------
export function rds(c: Ctx, op: string): R {
    const { a, region } = c;
    const s = a.svc;
    const deny = c.need(`rds:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const dbJson = (d: DbInstance) => ({
        DBInstanceIdentifier: d.id,
        DBInstanceClass: d.cls,
        Engine: d.engine,
        EngineVersion: d.engineVersion,
        DBInstanceStatus: d.status,
        MasterUsername: d.user,
        ...(d.status !== "creating" ? { Endpoint: { Address: d.endpoint, Port: d.port, HostedZoneId: "Z24O6O9L7SGTNB" } } : {}),
        AllocatedStorage: d.storage,
        BackupRetentionPeriod: d.backupDays,
        AvailabilityZone: d.az,
        ...(d.multiAz ? { SecondaryAvailabilityZone: d.secondaryAz } : {}),
        MultiAZ: d.multiAz,
        PubliclyAccessible: d.public,
        StorageEncrypted: true,
        DBSubnetGroup: { DBSubnetGroupName: d.subnetGroup },
        VpcSecurityGroups: d.sgIds.map((x) => ({ VpcSecurityGroupId: x, Status: "active" })),
        ...(d.secretArn ? { MasterUserSecret: { SecretArn: d.secretArn, SecretStatus: "active" } } : {}),
        ...(d.replicaOf ? { ReadReplicaSourceDBInstanceIdentifier: d.replicaOf } : { ReadReplicaDBInstanceIdentifiers: s.dbs.filter((x) => x.replicaOf === d.id).map((x) => x.id) }),
        InstanceCreateTime: iso(d.created),
    });
    const find = () => s.dbs.find((d) => d.id === c.one("db-instance-identifier") && d.region === region);
    const notFound = () => c.fail("DBInstanceNotFound", `DBInstance ${c.one("db-instance-identifier")} not found.`);
    switch (op) {
        case "create-db-subnet-group": {
            const miss = required(c, "db-subnet-group-name", "db-subnet-group-description", "subnet-ids");
            if (miss) return miss;
            const subs = list(c, "subnet-ids").map((x) => a.net.subnets.find((y) => y.id === x));
            if (subs.some((x) => !x)) return c.fail("InvalidSubnet", "Some of the subnets don't exist.");
            if (new Set(subs.map((x) => x!.az)).size < 2) return c.fail("DBSubnetGroupDoesNotCoverEnoughAZs", "The DB subnet group doesn't meet Availability Zone (AZ) coverage requirement. Current AZ coverage: " + subs[0]!.az.slice(-2) + ". Add subnets to cover at least 2 AZs.");
            const g = { name: c.one("db-subnet-group-name")!, region, description: c.one("db-subnet-group-description")!, subnets: subs.map((x) => x!.id), vpcId: subs[0]!.vpcId };
            s.dbSubnetGroups.push(g);
            return { data: { DBSubnetGroup: { DBSubnetGroupName: g.name, DBSubnetGroupDescription: g.description, VpcId: g.vpcId, SubnetGroupStatus: "Complete", Subnets: subs.map((x) => ({ SubnetIdentifier: x!.id, SubnetAvailabilityZone: { Name: x!.az }, SubnetStatus: "Active" })) } }, extra: { subnetGroup: g.name } };
        }
        case "create-db-instance": {
            const miss = required(c, "db-instance-identifier", "db-instance-class", "engine");
            if (miss) return miss;
            if (find()) return c.fail("DBInstanceAlreadyExists", "DB instance already exists");
            const g = s.dbSubnetGroups.find((x) => x.name === c.one("db-subnet-group-name"));
            if (c.one("db-subnet-group-name") && !g) return c.fail("DBSubnetGroupNotFoundFault", `DBSubnetGroup '${c.one("db-subnet-group-name")}' not found.`);
            if (!DB_PRICES[c.one("db-instance-class")!]) return c.fail("InvalidParameterCombination", `RDS does not support creating a DB instance with the following combination: DBInstanceClass=${c.one("db-instance-class")}, Engine=${c.one("engine")}.`);
            if (!c.one("master-user-password") && c.flags["manage-master-user-password"] === undefined) return c.fail("InvalidParameterValue", "The parameter MasterUserPassword is not a valid password because it is shorter than 8 characters, or use --manage-master-user-password.");
            const subs = (g?.subnets ?? []).map((x) => a.net.subnets.find((y) => y.id === x)!);
            const azs = [...new Set(subs.map((x) => x.az))];
            const id = c.one("db-instance-identifier")!;
            const engine = c.one("engine")!;
            let secretArn: string | undefined;
            if (c.flags["manage-master-user-password"] !== undefined) {
                // RDS stores (and can rotate) the master password in Secrets Manager
                const name = `rds!db-${a.uuid()}`;
                secretArn = `arn:aws:secretsmanager:${region}:${ACCOUNT_ID}:secret:${name}-${a.hex(6, "abcdefghijklmnopqrstuvwxyzABCDEFGH")}`;
                a.secrets.push({ name, arn: secretArn, value: JSON.stringify({ username: c.one("master-username") ?? "postgres", password: a.hex(20, "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789") }), created: a.now, versions: 1, kmsKey: "alias/aws/secretsmanager", rotation: true });
            }
            const d: DbInstance = { id, region, engine, engineVersion: engine.includes("postgres") ? "16.4" : engine.includes("mysql") ? "8.0.39" : "16.4", cls: c.one("db-instance-class")!, storage: Number(c.one("allocated-storage") ?? 20), user: c.one("master-username") ?? "postgres", secretArn, multiAz: c.flags["multi-az"] !== undefined && c.one("multi-az") !== "false", az: azs[0] ?? `${region}a`, secondaryAz: azs[1] ?? `${region}c`, status: "creating", changed: a.now, subnetGroup: g?.name ?? "default", sgIds: list(c, "vpc-security-group-ids"), public: c.flags["publicly-accessible"] !== undefined, backupDays: Number(c.one("backup-retention-period") ?? 1), endpoint: `${id}.c${a.hex(10, "abcdefghijklmnopqrstuvwxyz0123456789")}.${region}.rds.amazonaws.com`, port: engine.includes("mysql") ? 3306 : 5432, created: a.now };
            if (!d.multiAz) d.secondaryAz = undefined;
            s.dbs.push(d);
            c.log("CreateDBInstance", [{ type: "AWS::RDS::DBInstance", name: id }]);
            return { data: { DBInstance: dbJson(d) }, extra: { db: id } };
        }
        case "describe-db-instances": {
            const id = c.one("db-instance-identifier");
            const ds = s.dbs.filter((d) => d.region === region && (!id || d.id === id));
            if (id && !ds.length) return notFound();
            return { data: { DBInstances: ds.map(dbJson) }, extra: { dbs: ds.map((d) => ({ id: d.id, status: d.status, az: d.az, multiAz: d.multiAz, replicaOf: d.replicaOf })) } };
        }
        case "reboot-db-instance": {
            const d = find();
            if (!d) return notFound();
            if (d.status !== "available") return c.fail("InvalidDBInstanceState", `DB instance is not in available state (${d.status}).`);
            const failover = c.flags["force-failover"] !== undefined;
            if (failover && !d.multiAz) return c.fail("InvalidParameterCombination", "Reboot with failover option cannot be performed on a DB instance that isn't Multi-AZ.");
            d.status = "rebooting";
            d.changed = a.now;
            if (failover) {
                a.memo[`failover:${d.id}`] = true;
                s.dbEvents.push({ time: a.now, source: d.id, message: "Multi-AZ instance failover started" });
            }
            c.log("RebootDBInstance", [{ type: "AWS::RDS::DBInstance", name: d.id }]);
            return { data: { DBInstance: dbJson(d) }, extra: { rebooted: d.id, failover } };
        }
        case "create-db-instance-read-replica": {
            const miss = required(c, "db-instance-identifier", "source-db-instance-identifier");
            if (miss) return miss;
            const src = s.dbs.find((x) => x.id === c.one("source-db-instance-identifier"));
            if (!src) return c.fail("DBInstanceNotFound", `DBInstance ${c.one("source-db-instance-identifier")} not found.`);
            if (src.backupDays < 1) return c.fail("InvalidDBInstanceState", "Automated backups are not enabled for this database instance. To enable automated backups, use ModifyDBInstance to set the backup retention period to a non-zero value.");
            const id = c.one("db-instance-identifier")!;
            const d: DbInstance = { ...src, id, multiAz: false, secondaryAz: undefined, replicaOf: src.id, status: "creating", changed: a.now, created: a.now, cls: c.one("db-instance-class") ?? src.cls, endpoint: src.endpoint.replace(src.id, id), az: c.one("availability-zone") ?? src.secondaryAz ?? src.az, secretArn: undefined };
            s.dbs.push(d);
            c.log("CreateDBInstanceReadReplica", [{ type: "AWS::RDS::DBInstance", name: id }]);
            return { data: { DBInstance: dbJson(d) }, extra: { replica: id } };
        }
        case "describe-events": {
            const id = c.one("source-identifier");
            const es = s.dbEvents.filter((e) => !id || e.source === id).slice(-20);
            return { data: { Events: es.map((e) => ({ SourceIdentifier: e.source, SourceType: "db-instance", Message: e.message, Date: iso(e.time) })) }, extra: { events: es.map((e) => e.message) } };
        }
        case "delete-db-instance": {
            const d = find();
            if (!d) return notFound();
            if (c.flags["skip-final-snapshot"] === undefined && !c.one("final-db-snapshot-identifier")) return c.fail("InvalidParameterCombination", "FinalDBSnapshotIdentifier is required unless SkipFinalSnapshot is specified.");
            d.status = "deleting";
            d.changed = a.now;
            return { data: { DBInstance: dbJson(d) } };
        }
        default:
            return unknownOp(c, "rds", op);
    }
}

// ---------- DynamoDB ----------
const attrVal = (v: any): string => (v == null ? "" : String(v.S ?? v.N ?? v.BOOL ?? JSON.stringify(v)));
export function dynamodb(c: Ctx, op: string): R {
    const { a, region } = c;
    const s = a.svc;
    const deny = c.need(`dynamodb:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const t = s.tables.find((x) => x.name === c.one("table-name") && x.region === region);
    const noTable = () => c.fail("ResourceNotFoundException", "Requested resource not found");
    const tJson = (x: DdbTable) => ({ TableName: x.name, TableStatus: x.status, TableArn: `arn:aws:dynamodb:${region}:${ACCOUNT_ID}:table/${x.name}`, KeySchema: [{ AttributeName: x.hash.name, KeyType: "HASH" }, ...(x.range ? [{ AttributeName: x.range.name, KeyType: "RANGE" }] : [])], AttributeDefinitions: [x.hash, ...(x.range ? [x.range] : [])].map((k) => ({ AttributeName: k.name, AttributeType: k.type })), BillingModeSummary: { BillingMode: x.billing }, ItemCount: x.items.length, CreationDateTime: iso(x.created) });
    const keyOf = (x: DdbTable, item: any) => `${attrVal(item?.[x.hash.name])}|${x.range ? attrVal(item?.[x.range.name]) : ""}`;
    switch (op) {
        case "create-table": {
            const miss = required(c, "table-name", "attribute-definitions", "key-schema");
            if (miss) return miss;
            if (t) return c.fail("ResourceInUseException", `Table already exists: ${t.name}`);
            const defs = (c.flags["attribute-definitions"] ?? []).map(shorthand);
            const keys = (c.flags["key-schema"] ?? []).map(shorthand);
            const hk = keys.find((k) => k.KeyType === "HASH");
            if (!hk) return c.fail("ValidationException", "1 validation error detected: Invalid KeySchema: Some index key schema element is not valid");
            const type = (n: string) => defs.find((d) => d.AttributeName === n)?.AttributeType;
            if (!type(hk.AttributeName)) return c.fail("ValidationException", "One or more parameter values were invalid: Some index key attributes are not defined in AttributeDefinitions.");
            const rk = keys.find((k) => k.KeyType === "RANGE");
            const billing = c.one("billing-mode") ?? "PROVISIONED";
            if (billing === "PROVISIONED" && !c.one("provisioned-throughput")) return c.fail("ValidationException", "One or more parameter values were invalid: ReadCapacityUnits and WriteCapacityUnits must both be specified when BillingMode is PROVISIONED");
            const x: DdbTable = { name: c.one("table-name")!, region, hash: { name: hk.AttributeName, type: type(hk.AttributeName)! }, range: rk ? { name: rk.AttributeName, type: type(rk.AttributeName) ?? "S" } : undefined, billing, status: "CREATING", created: a.now, items: [] };
            s.tables.push(x);
            c.log("CreateTable", [{ type: "AWS::DynamoDB::Table", name: x.name }]);
            return { data: { TableDescription: tJson(x) }, extra: { table: x.name } };
        }
        case "describe-table":
            if (!t) return noTable();
            return { data: { Table: tJson(t) } };
        case "list-tables":
            return { data: { TableNames: s.tables.filter((x) => x.region === region).map((x) => x.name) } };
        case "put-item": {
            if (!t) return noTable();
            if (t.status !== "ACTIVE") return c.fail("ResourceNotFoundException", "Requested resource not found (the table is still CREATING)");
            const item = prop(c, "item");
            if (!item) return bad(c, "item");
            if (!item[t.hash.name]) return c.fail("ValidationException", `One or more parameter values were invalid: Missing the key ${t.hash.name} in the item`);
            t.items = [...t.items.filter((i) => keyOf(t, i) !== keyOf(t, item)), item];
            return { data: undefined, lines: [], extra: { put: keyOf(t, item) } };
        }
        case "get-item": {
            if (!t) return noTable();
            const key = prop(c, "key");
            if (!key) return bad(c, "key");
            const it = t.items.find((i) => keyOf(t, i) === keyOf(t, key));
            return { data: it ? { Item: it } : {}, extra: { item: it ?? null } };
        }
        case "scan":
            if (!t) return noTable();
            return { data: { Items: t.items, Count: t.items.length, ScannedCount: t.items.length } };
        case "query": {
            if (!t) return noTable();
            const vals = prop(c, "expression-attribute-values") ?? {};
            const m = /^\s*(\w+)\s*=\s*(:\w+)\s*$/.exec(c.one("key-condition-expression") ?? "");
            if (!m || m[1] !== t.hash.name) return c.fail("ValidationException", "Query condition missed key schema element: " + t.hash.name);
            const items = t.items.filter((i) => attrVal(i[t.hash.name]) === attrVal(vals[m[2]]));
            return { data: { Items: items, Count: items.length, ScannedCount: items.length } };
        }
        default:
            return unknownOp(c, "dynamodb", op);
    }
}

// ---------- SQS ----------
export function sqs(c: Ctx, op: string): R {
    const { a, region } = c;
    const s = a.svc;
    const deny = c.need(`sqs:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const q = s.queues.find((x) => x.url === c.one("queue-url") || (x.name === c.one("queue-name") && x.region === region));
    const noQ = () => c.fail("AWS.SimpleQueueService.NonExistentQueue", "The specified queue does not exist.");
    switch (op) {
        case "create-queue": {
            const miss = required(c, "queue-name");
            if (miss) return miss;
            const n = c.one("queue-name")!;
            const fifo = n.endsWith(".fifo");
            const ex = s.queues.find((x) => x.name === n && x.region === region);
            if (ex) return { data: { QueueUrl: ex.url } };
            const nq: Queue = { name: n, region, url: `https://sqs.${region}.amazonaws.com/${ACCOUNT_ID}/${n}`, arn: `arn:aws:sqs:${region}:${ACCOUNT_ID}:${n}`, fifo, visibility: 30, messages: [] };
            s.queues.push(nq);
            c.log("CreateQueue", [{ type: "AWS::SQS::Queue", name: nq.arn }]);
            return { data: { QueueUrl: nq.url }, extra: { queue: n } };
        }
        case "list-queues":
            return { data: { QueueUrls: s.queues.filter((x) => x.region === region).map((x) => x.url) } };
        case "get-queue-url":
            return q ? { data: { QueueUrl: q.url } } : noQ();
        case "get-queue-attributes":
            if (!q) return noQ();
            return { data: { Attributes: { QueueArn: q.arn, ApproximateNumberOfMessages: String(q.messages.filter((m) => m.invisibleUntil <= a.now).length), ApproximateNumberOfMessagesNotVisible: String(q.messages.filter((m) => m.invisibleUntil > a.now).length), VisibilityTimeout: String(q.visibility), FifoQueue: String(q.fifo) } } };
        case "send-message": {
            if (!q) return noQ();
            const miss = required(c, "message-body");
            if (miss) return miss;
            if (q.fifo && !c.one("message-group-id")) return c.fail("MissingParameter", "The request must contain the parameter MessageGroupId.");
            const m = { id: a.uuid(), body: c.one("message-body")!, sent: a.now, invisibleUntil: 0, receives: 0 };
            q.messages.push(m);
            return { data: { MD5OfMessageBody: md5ish(m.body), MessageId: m.id }, extra: { sent: m.id } };
        }
        case "receive-message": {
            if (!q) return noQ();
            const max = Number(c.one("max-number-of-messages") ?? 1);
            const vis = Number(c.one("visibility-timeout") ?? q.visibility);
            const got = q.messages.filter((m) => m.invisibleUntil <= a.now).slice(0, max);
            for (const m of got) {
                m.invisibleUntil = a.now + vis;
                m.receipt = "AQEB" + a.hex(80, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/");
                m.receives++;
            }
            return { data: got.length ? { Messages: got.map((m) => ({ MessageId: m.id, ReceiptHandle: m.receipt, MD5OfBody: md5ish(m.body), Body: m.body, Attributes: { ApproximateReceiveCount: String(m.receives) } })) } : {}, lines: got.length ? undefined : [], extra: { received: got.map((m) => ({ id: m.id, body: m.body, receives: m.receives })) } };
        }
        case "delete-message": {
            if (!q) return noQ();
            const k = q.messages.findIndex((m) => m.receipt === c.one("receipt-handle"));
            if (k < 0) return c.fail("ReceiptHandleIsInvalid", "The input receipt handle is invalid.");
            const [m] = q.messages.splice(k, 1);
            return { data: undefined, lines: [], extra: { deletedMessage: m.id } };
        }
        case "purge-queue":
            if (!q) return noQ();
            q.messages = [];
            return { data: undefined, lines: [] };
        default:
            return unknownOp(c, "sqs", op);
    }
}

// ---------- SNS ----------
export function sns(c: Ctx, op: string): R {
    const { a, region } = c;
    const s = a.svc;
    const deny = c.need(`sns:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const t = s.topics.find((x) => x.arn === c.one("topic-arn"));
    const noT = () => c.fail("NotFound", "Topic does not exist");
    switch (op) {
        case "create-topic": {
            const miss = required(c, "name");
            if (miss) return miss;
            const arn = `arn:aws:sns:${region}:${ACCOUNT_ID}:${c.one("name")}`;
            if (!s.topics.some((x) => x.arn === arn)) s.topics.push({ name: c.one("name")!, arn, region, subs: [] });
            c.log("CreateTopic", [{ type: "AWS::SNS::Topic", name: arn }]);
            return { data: { TopicArn: arn }, extra: { topic: arn } };
        }
        case "list-topics":
            return { data: { Topics: s.topics.filter((x) => x.region === region).map((x) => ({ TopicArn: x.arn })) } };
        case "subscribe": {
            if (!t) return noT();
            const miss = required(c, "protocol", "notification-endpoint");
            if (miss) return miss;
            const protocol = c.one("protocol")!;
            const endpoint = c.one("notification-endpoint")!;
            if (protocol === "sqs" && !s.queues.some((q) => q.arn === endpoint)) return c.fail("InvalidParameter", "Invalid parameter: SQS endpoint ARN");
            if (protocol === "lambda" && !a.net.fns.some((f) => f.arn === endpoint)) return c.fail("InvalidParameter", "Invalid parameter: Lambda endpoint ARN");
            // Email and HTTP subscriptions must be confirmed by the receiver; AWS endpoints are confirmed right away
            const confirmed = protocol === "sqs" || protocol === "lambda";
            const sub = { arn: confirmed ? `${t.arn}:${a.uuid()}` : "pending confirmation", protocol, endpoint, confirmed };
            t.subs.push(sub);
            return { data: { SubscriptionArn: sub.arn }, extra: { subscribed: { protocol, endpoint, confirmed } } };
        }
        case "list-subscriptions-by-topic":
            if (!t) return noT();
            return { data: { Subscriptions: t.subs.map((x) => ({ SubscriptionArn: x.arn === "pending confirmation" ? "PendingConfirmation" : x.arn, Protocol: x.protocol, Endpoint: x.endpoint, TopicArn: t.arn, Owner: ACCOUNT_ID })) } };
        case "publish": {
            if (!t) return noT();
            const miss = required(c, "message");
            if (miss) return miss;
            const id = publish(a, t.arn, c.one("message")!, c.one("subject"));
            return { data: { MessageId: id }, extra: { published: id } };
        }
        default:
            return unknownOp(c, "sns", op);
    }
}

// ---------- EventBridge ----------
export function events(c: Ctx, op: string): R {
    const { a, region } = c;
    const s = a.svc;
    const deny = c.need(`events:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const r = s.rules.find((x) => x.name === (c.one("name") ?? c.one("rule")) && x.region === region);
    switch (op) {
        case "put-rule": {
            const miss = required(c, "name");
            if (miss) return miss;
            const pattern = c.one("event-pattern") ? prop(c, "event-pattern") : undefined;
            if (c.one("event-pattern") && !pattern) return c.fail("InvalidEventPatternException", "Event pattern is not valid. Reason: Filter is not an object");
            const schedule = c.one("schedule-expression");
            if (!pattern && !schedule) return c.fail("ValidationException", "Parameter(s) EventPattern or ScheduleExpression must be specified.");
            if (schedule && !/^(rate\(\d+ (minute|minutes|hour|hours|day|days)\)|cron\(.+\))$/.test(schedule)) return c.fail("ValidationException", "Parameter ScheduleExpression is not valid.");
            const rule: Rule = r ?? { name: c.one("name")!, region, state: "ENABLED", targets: [], lastRun: a.now };
            rule.pattern = pattern;
            rule.schedule = schedule;
            if (!r) s.rules.push(rule);
            c.log("PutRule", [{ type: "AWS::Events::Rule", name: rule.name }]);
            return { data: { RuleArn: `arn:aws:events:${region}:${ACCOUNT_ID}:rule/${rule.name}` }, extra: { rule: rule.name } };
        }
        case "put-targets": {
            if (!r) return c.fail("ResourceNotFoundException", `Rule ${c.one("rule")} does not exist on EventBus default.`);
            const ts = (c.flags.targets ?? []).map(shorthand);
            for (const x of ts) {
                if (!x.Id || !x.Arn) return c.fail("ValidationException", "Targets need Id and Arn (Id=1,Arn=arn:aws:sns:…)");
                r.targets = [...r.targets.filter((y) => y.id !== x.Id), { id: x.Id, arn: x.Arn }];
            }
            return { data: { FailedEntryCount: 0, FailedEntries: [] }, extra: { targets: ts.map((x) => x.Arn) } };
        }
        case "list-rules":
            return { data: { Rules: s.rules.filter((x) => x.region === region).map((x) => ({ Name: x.name, State: x.state, ...(x.pattern ? { EventPattern: JSON.stringify(x.pattern) } : {}), ...(x.schedule ? { ScheduleExpression: x.schedule } : {}) })) } };
        case "list-targets-by-rule":
            if (!r) return c.fail("ResourceNotFoundException", `Rule ${c.one("rule")} does not exist.`);
            return { data: { Targets: r.targets.map((x) => ({ Id: x.id, Arn: x.arn })) } };
        default:
            return unknownOp(c, "events", op);
    }
}

// ---------- Athena (and the Glue Data Catalog) ----------
function runAthena(a: AwsAccount, q: AthenaQuery) {
    const sql = q.sql.trim().replace(/;$/, "");
    const m = /^select\s+(.+?)\s+from\s+([\w.]+)(?:\s+where\s+(\w+)\s*(>=|<=|=|>|<|!=)\s*('?[\w.-]+'?))?(?:\s+order\s+by\s+(\w+)(\s+desc)?)?(?:\s+limit\s+(\d+))?$/i.exec(sql);
    const fail = (e: string) => {
        q.state = "FAILED";
        q.error = e;
    };
    if (!m) return fail(`line 1:1: mismatched input. This practice Athena understands SELECT cols FROM table [WHERE col op value] [ORDER BY col [DESC]] [LIMIT n]`);
    const name = m[2].split(".").pop()!;
    const t = a.svc.glue.find((x) => x.name === name);
    if (!t) return fail(`TABLE_NOT_FOUND: line 1:${sql.toLowerCase().indexOf(name) + 1}: Table 'awsdatacatalog.default.${name}' does not exist`);
    const loc = /^s3:\/\/([^/]+)\/?(.*)$/.exec(t.location)!;
    const b = a.bucket(loc[1]);
    const files = b ? Object.values(b.objects).filter((o) => o.key.startsWith(loc[2]) && o.key.endsWith(".csv")) : [];
    let rows: Record<string, string>[] = [];
    let scanned = 0;
    for (const f of files) {
        scanned += f.body.length;
        const lines = f.body.trim().split("\n");
        const header = lines[0].split(",");
        for (const l of lines.slice(1)) {
            const cells = l.split(",");
            rows.push(Object.fromEntries(t.columns.map((col) => [col.name, cells[header.indexOf(col.name)] ?? ""])));
        }
    }
    const isNum = (col: string) => ["int", "bigint", "double"].includes(t.columns.find((x) => x.name === col)?.type ?? "");
    if (m[3]) {
        const col = m[3];
        if (!t.columns.some((x) => x.name === col)) return fail(`COLUMN_NOT_FOUND: line 1:1: Column '${col}' cannot be resolved`);
        const v = m[5].replace(/^'|'$/g, "");
        const cmp = (x: string) => {
            const [l, r] = isNum(col) ? [Number(x), Number(v)] : [x, v];
            return m[4] === "=" ? l === r : m[4] === "!=" ? l !== r : m[4] === ">" ? l > r : m[4] === "<" ? l < r : m[4] === ">=" ? l >= r : l <= r;
        };
        rows = rows.filter((r) => cmp(r[col]));
    }
    if (m[6]) rows.sort((x, y) => (isNum(m[6]) ? Number(x[m[6]]) - Number(y[m[6]]) : x[m[6]].localeCompare(y[m[6]])) * (m[7] ? -1 : 1));
    if (m[8]) rows = rows.slice(0, Number(m[8]));
    const sel = m[1].trim();
    const agg = /^(sum|count|avg|max|min)\((\*|\w+)\)(?:\s+as\s+(\w+))?$/i.exec(sel);
    let out: string[][];
    if (agg) {
        const f = agg[1].toLowerCase();
        const vals = rows.map((r) => Number(r[agg[2]] ?? 0));
        const v = f === "count" ? rows.length : f === "sum" ? vals.reduce((s, x) => s + x, 0) : f === "avg" ? vals.reduce((s, x) => s + x, 0) / (vals.length || 1) : f === "max" ? Math.max(...vals) : Math.min(...vals);
        out = [[agg[3] ?? "_col0"], [String(v)]];
    } else {
        const cols = sel === "*" ? t.columns.map((x) => x.name) : sel.split(",").map((x) => x.trim());
        const missing = cols.find((col) => !t.columns.some((x) => x.name === col));
        if (missing) return fail(`COLUMN_NOT_FOUND: line 1:8: Column '${missing}' cannot be resolved`);
        out = [cols, ...rows.map((r) => cols.map((col) => r[col]))];
    }
    q.rows = out;
    q.scanned = scanned;
    q.state = "SUCCEEDED";
    if (q.output) {
        const ol = /^s3:\/\/([^/]+)\/?(.*)$/.exec(q.output);
        const ob = ol && a.bucket(ol[1]);
        const body = out.map((r) => r.map((x) => `"${x}"`).join(",")).join("\n") + "\n";
        if (ob) ob.objects[`${ol![2].replace(/\/?$/, "/")}${q.id}.csv`] = { key: `${ol![2].replace(/\/?$/, "/")}${q.id}.csv`, size: body.length, body, modified: a.now, storageClass: "STANDARD", sse: ob.encryption.algorithm };
    }
}

export function athena(c: Ctx, op: string): R {
    const { a } = c;
    const s = a.svc;
    const deny = c.need(`athena:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const q = s.queries.find((x) => x.id === c.one("query-execution-id"));
    switch (op) {
        case "start-query-execution": {
            const miss = required(c, "query-string");
            if (miss) return miss;
            const output = c.one("result-configuration") ? shorthand(c.one("result-configuration")!).OutputLocation : undefined;
            if (!output) return c.fail("InvalidRequestException", "No output location provided. An output location is required either through the Workgroup result configuration setting or as an API input.");
            const nq: AthenaQuery = { id: a.uuid(), sql: c.one("query-string")!, started: a.now, output, state: "QUEUED", scanned: 0 };
            s.queries.push(nq);
            return { data: { QueryExecutionId: nq.id }, extra: { query: nq.id } };
        }
        case "get-query-execution":
            if (!q) return c.fail("InvalidRequestException", "QueryExecution was not found");
            return { data: { QueryExecution: { QueryExecutionId: q.id, Query: q.sql, ResultConfiguration: { OutputLocation: `${q.output?.replace(/\/?$/, "/")}${q.id}.csv` }, Status: { State: q.state, ...(q.error ? { StateChangeReason: q.error } : {}), SubmissionDateTime: iso(q.started) }, Statistics: { DataScannedInBytes: q.scanned, EngineExecutionTimeInMillis: 812 }, WorkGroup: "primary" } }, extra: { state: q.state } };
        case "get-query-results":
            if (!q) return c.fail("InvalidRequestException", "QueryExecution was not found");
            if (q.state !== "SUCCEEDED") return c.fail("InvalidRequestException", `Query has not yet finished. Current state: ${q.state}`);
            return { data: { ResultSet: { Rows: q.rows!.map((r) => ({ Data: r.map((x) => ({ VarCharValue: x })) })) }, UpdateCount: 0 }, extra: { rows: q.rows } };
        default:
            return unknownOp(c, "athena", op);
    }
}

export function glue(c: Ctx, op: string): R {
    const s = c.a.svc;
    if (op === "get-tables") return { data: { TableList: s.glue.filter((t) => t.db === (c.one("database-name") ?? "default")).map((t) => ({ Name: t.name, DatabaseName: t.db, StorageDescriptor: { Columns: t.columns.map((x) => ({ Name: x.name, Type: x.type })), Location: t.location, InputFormat: "org.apache.hadoop.mapred.TextInputFormat" }, TableType: "EXTERNAL_TABLE" })) } };
    if (op === "get-databases") return { data: { DatabaseList: [...new Set(s.glue.map((t) => t.db))].map((d) => ({ Name: d })) } };
    return unknownOp(c, "glue", op);
}

// ---------- AI services: Comprehend and Translate ----------
const POSITIVE = ["love", "great", "fast", "happy", "excellent", "amazing", "good", "thanks", "perfect", "friendly"];
const NEGATIVE = ["slow", "broken", "terrible", "late", "angry", "bad", "worst", "never", "refund", "disappointed"];
export function comprehend(c: Ctx, op: string): R {
    const deny = c.need(`comprehend:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const text = (c.one("text") ?? "").toLowerCase();
    if (op === "detect-sentiment") {
        if (!c.one("language-code")) return required(c, "language-code")!;
        const p = POSITIVE.filter((w) => text.includes(w)).length;
        const n = NEGATIVE.filter((w) => text.includes(w)).length;
        const sentiment = p && n ? "MIXED" : p ? "POSITIVE" : n ? "NEGATIVE" : "NEUTRAL";
        const score = (k: string) => +(k === sentiment ? 0.93 : 0.023).toFixed(4);
        return { data: { Sentiment: sentiment, SentimentScore: { Positive: score("POSITIVE"), Negative: score("NEGATIVE"), Neutral: score("NEUTRAL"), Mixed: score("MIXED") } }, extra: { sentiment } };
    }
    if (op === "detect-dominant-language") return { data: { Languages: [{ LanguageCode: /[\u3040-\u30ff]/.test(text) ? "ja" : /[ăâđêôơư]/.test(text) ? "vi" : "en", Score: 0.99 }] } };
    if (op === "detect-entities") {
        const ents = [...(c.one("text") ?? "").matchAll(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)*)\b/g)].map((m) => ({ Text: m[1], Type: /Tokyo|Japan|Singapore|London|Paris/.test(m[1]) ? "LOCATION" : "PERSON", Score: 0.97 }));
        return { data: { Entities: ents } };
    }
    return unknownOp(c, "comprehend", op);
}
const PHRASES: Record<string, Record<string, string>> = {
    "your order has shipped.": { ja: "ご注文の商品は発送されました。", vi: "Đơn hàng của bạn đã được gửi đi.", fr: "Votre commande a été expédiée.", es: "Su pedido ha sido enviado." },
    "thank you for shopping with us.": { ja: "ご利用いただきありがとうございます。", vi: "Cảm ơn bạn đã mua sắm cùng chúng tôi.", fr: "Merci d'avoir fait vos achats chez nous.", es: "Gracias por comprar con nosotros." },
    "hello": { ja: "こんにちは", vi: "Xin chào", fr: "Bonjour", es: "Hola" },
};
export function translate(c: Ctx, op: string): R {
    const deny = c.need("translate:TranslateText", "*");
    if (deny) return deny;
    if (op !== "translate-text") return unknownOp(c, "translate", op);
    const miss = required(c, "text", "source-language-code", "target-language-code");
    if (miss) return miss;
    const text = c.one("text")!;
    const target = c.one("target-language-code")!;
    const known = PHRASES[text.trim().toLowerCase()]?.[target];
    return { data: { TranslatedText: known ?? `[${target}] ${text}`, SourceLanguageCode: c.one("source-language-code") === "auto" ? "en" : c.one("source-language-code"), TargetLanguageCode: target }, extra: { translated: known ?? null, target } };
}
