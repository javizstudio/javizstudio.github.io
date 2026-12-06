/* eslint-disable @typescript-eslint/no-explicit-any */
// The aws command line (v2): global options, credentials from ~/.aws, IAM checks on every call,
// JSON output with --query and --output, and CloudTrail records for changes.

import { DEFAULT_BPA, TAKEN_BUCKETS, isoTime, type AwsAccount, type Bucket } from "./account";
import { ACCOUNT_ID, EXTRA_ZONES, REGIONS, azsOf, regionInfo } from "./data";
import { arnOf, parsePolicy, type Identity, type PolicyDoc } from "./iam";
import { query, toTable, toText } from "./query";
import { autoscaling, ec2Net, elbv2, fis, lambda } from "./cli-compute";
import { ensureDefaultVpc } from "./compute";
import { cloudwatch, logs } from "./mg-monitor";
import { cloudformation } from "./mg-cfn";
import { organizations, ssm } from "./mg-ops";
import { backup, cloudfront, wellarchitected } from "./mg-arch";
import { budgets, ce, pricing, support } from "./mg-billing";
import { ARCHIVE_WARNING, athena, comprehend, dynamodb, efs, events, glue, needsRestore, rds, s3apiExtra, sns, sqs, translate, validStorageClass } from "./services";

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
export type Out = { ok: boolean; lines: Line[]; verb: string; extra: Record<string, any> };
const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });
const info = (text: string): Line => ({ kind: "info", text });

export const CLI_VERSION = "aws-cli/2.24.5 Python/3.12.9 Darwin/24.3.0 exe/arm64";
export const iamTime = (t: number) => isoTime(t).replace("Z", "+00:00");
export const pascal = (op: string) => op.split("-").map((w) => w[0]?.toUpperCase() + w.slice(1)).join("");
/** Global services don't need a Region */
const GLOBAL = ["iam", "sts", "s3", "s3api", "configure", "account", "organizations", "cloudfront", "ce", "budgets"];

export type Flags = Record<string, string[]>;
function parseFlags(tokens: string[]): { flags: Flags; pos: string[] } {
    const flags: Flags = {};
    const pos: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t.startsWith("--")) {
            const eq = t.indexOf("=");
            const k = eq > 0 ? t.slice(2, eq) : t.slice(2);
            if (eq > 0) {
                flags[k] = [...(flags[k] ?? []), t.slice(eq + 1)];
                continue;
            }
            const vals: string[] = [];
            while (i + 1 < tokens.length && !tokens[i + 1].startsWith("--")) vals.push(tokens[++i]);
            flags[k] = [...(flags[k] ?? []), ...(vals.length ? vals : ["true"])];
        } else pos.push(t);
    }
    return { flags, pos };
}
/** "Name=zone-type,Values=local-zone" or "BlockPublicAcls=true,IgnorePublicAcls=true" */
export const shorthand = (s: string): Record<string, string> => Object.fromEntries(s.split(",").map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]));

type Who = { id: Identity; keyId?: string; mfa: boolean; profile: string; session?: string };

/** Find the credentials the CLI would use: --profile, then AWS_PROFILE, then default; roles are assumed automatically */
function resolveWho(a: AwsAccount, profile: string, depth = 0): Who | { error: string; code?: string; op?: string } {
    const creds = a.ini(".aws/credentials");
    const conf = a.ini(".aws/config");
    const c = conf[profile];
    if (c?.role_arn && depth < 3) {
        const src = c.source_profile ?? "default";
        const base = resolveWho(a, src, depth + 1);
        if ("error" in base) return base;
        const roleName = c.role_arn.split("/").pop()!;
        const role = a.role(roleName);
        if (!role) return { error: `User: ${arnOf(base.id)} is not authorized to perform: sts:AssumeRole on resource: ${c.role_arn}`, code: "AccessDenied", op: "AssumeRole" };
        const ok = assumeAllowed(a, base, role.name);
        if (ok !== true) return { error: ok, code: "AccessDenied", op: "AssumeRole" };
        const mfaNeeded = !!c.mfa_serial;
        return { id: { kind: "role", name: role.name, session: c.role_session_name ?? `botocore-session-${1741000000 + a.now}`, via: arnOf(base.id) }, mfa: mfaNeeded && a.mfaActive(base.id), profile };
    }
    const k = creds[profile];
    if (!k && !c) return { error: `The config profile (${profile}) could not be found` };
    if (!k?.aws_access_key_id) return { error: 'Unable to locate credentials. You can configure credentials by running "aws configure".' };
    const key = a.keys.find((x) => x.id === k.aws_access_key_id);
    if (!key || key.secret !== k.aws_secret_access_key || key.status !== "Active") return { error: "The security token included in the request is invalid.", code: "InvalidClientTokenId" };
    key.lastUsed = a.now;
    return { id: key.owner, keyId: key.id, mfa: false, profile };
}

function assumeAllowed(a: AwsAccount, base: Who, roleName: string): true | string {
    const role = a.role(roleName)!;
    const arn = `arn:aws:iam::${ACCOUNT_ID}:role/${roleName}`;
    // 1. The role's trust policy must name the caller (or the whole account)
    const st = Array.isArray(role.trust.Statement) ? role.trust.Statement : [role.trust.Statement];
    const callerArn = arnOf(base.id);
    const trusted = st.some((s) => s.Effect === "Allow" && [s.Action].flat().some((x) => x === "sts:AssumeRole") && [s.Principal?.AWS].flat().some((p: string) => p === callerArn || p === `arn:aws:iam::${ACCOUNT_ID}:root` || p === ACCOUNT_ID));
    if (!trusted) return `User: ${callerArn} is not authorized to perform: sts:AssumeRole on resource: ${arn}`;
    // 2. The caller needs permission to call sts:AssumeRole (root and admins have it)
    const d = a.authorize(base.id, "sts:AssumeRole", arn, { mfa: base.mfa, region: "us-east-1" });
    if (!d.allowed) return `User: ${callerArn} is not authorized to perform: sts:AssumeRole on resource: ${arn}`;
    return true;
}

export function awsCli(a: AwsAccount, argv: string[]): Out {
    const { flags, pos } = parseFlags(argv);
    const [svc = "", op = ""] = pos;
    const verb = `${svc} ${op}`.trim();
    const res = (ok: boolean, lines: Line[], extra: Record<string, any> = {}): Out => ({ ok, lines, verb, extra });
    const usage = (msg: string) => res(false, ["usage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]", "To see help text, you can run:", "", "  aws help", "  aws <command> help", "  aws <command> <subcommand> help", "", `aws: error: ${msg}`].map(err));
    if (flags.version) return res(true, [out(CLI_VERSION)]);
    if (!svc || svc === "help") return res(true, [info("Try: aws sts get-caller-identity, aws ec2 describe-regions, aws iam list-users, aws s3 ls (or type help)")]);
    const one = (k: string) => flags[k]?.[0];
    const profile = one("profile") ?? a.env.AWS_PROFILE ?? "default";

    // ---------- aws configure (works without credentials) ----------
    if (svc === "configure") return configure(a, op, pos.slice(2), flags, profile, res);

    const who = resolveWho(a, profile);
    if ("error" in who) {
        if (!who.code) return res(false, [err(""), err(who.error)]);
        return res(false, [err(""), err(`An error occurred (${who.code}) when calling the ${who.op ?? pascal(op)} operation: ${who.error}`)], { authError: who.code });
    }
    const conf = a.ini(".aws/config");
    const region = one("region") ?? a.env.AWS_REGION ?? a.env.AWS_DEFAULT_REGION ?? conf[profile]?.region ?? (GLOBAL.includes(svc) ? "us-east-1" : undefined);
    if (!region) return res(false, [err(""), err('You must specify a region. You can also configure your region by running "aws configure".')]);
    if (!regionInfo(region)) return res(false, [err(""), err(`Could not connect to the endpoint URL: "https://${svc === "s3" ? "s3" : svc}.${region}.amazonaws.com/"`)]);
    if (!GLOBAL.includes(svc) && !a.enabledRegions.includes(region)) {
        // Opt-in Regions that aren't enabled reject your credentials
        return res(false, [err(""), err(`An error occurred (AuthFailure) when calling the ${pascal(op)} operation: AWS was not able to validate the provided access credentials`)], { regionDisabled: region });
    }

    // The API operation behind each command (s3 ls, mb… are wrappers around S3 API calls)
    const s3ops: Record<string, string> = { ls: pos[2] ? "ListObjectsV2" : "ListBuckets", mb: "CreateBucket", rb: "DeleteBucket", cp: pos[2]?.startsWith("s3://") ? "GetObject" : "PutObject", rm: "DeleteObject" };
    const opName = svc === "s3" ? (s3ops[op] ?? pascal(op)) : pascal(op);
    const fail = (code: string, msg: string, extra: Record<string, any> = {}) => res(false, [err(""), err(`An error occurred (${code}) when calling the ${opName} operation: ${msg}`)], { error: code, ...extra });
    const ctx: Ctx = {
        a,
        who,
        region,
        flags,
        pos: pos.slice(2),
        one,
        opName,
        fail,
        file: (k) => {
            const v = one(k);
            if (v === undefined) return { error: `aws: error: the following arguments are required: --${k}` };
            if (!v.startsWith("file://") && !v.startsWith("fileb://")) return { text: v };
            const path = v.replace(/^fileb?:\/\//, "").replace(/^~\//, "").replace(/^\.\//, "");
            const text = a.files[path];
            return text === undefined ? { error: `Error parsing parameter '--${k}': Unable to load paramfile ${v}: [Errno 2] No such file or directory: '${path}'` } : { text };
        },
        need: (action, resource, resourcePolicy) => {
            const d = a.authorize(who.id, action, resource, { mfa: who.mfa, region }, resourcePolicy);
            if (d.allowed) return undefined;
            const why = d.reason === "explicit-deny" ? `with an explicit deny in an identity-based policy` : `because no identity-based policy allows the ${action} action`;
            a.record({ name: opName, source: `${svc === "s3api" ? "s3" : svc}.amazonaws.com`, region, identity: who.id, accessKey: who.keyId, readOnly: false, resources: [], error: "AccessDenied" });
            return fail("AccessDenied", `User: ${arnOf(who.id)} is not authorized to perform: ${action} on resource: ${resource} ${why}`, { denied: { action, resource, reason: d.reason, by: d.by } });
        },
        log: (name, resources = [], params) => a.record({ name, source: `${svc === "s3api" ? "s3" : svc}.amazonaws.com`, region, identity: who.id, accessKey: who.keyId, readOnly: false, resources, params }),
    };

    const handlers: Record<string, (c: Ctx, op: string) => Out | { data: any; extra?: Record<string, any>; lines?: Line[] }> = { sts, ec2, account, iam, s3, s3api, cloudtrail, kms, secretsmanager, guardduty, configservice, elbv2, autoscaling, lambda, fis, efs, rds, dynamodb, sqs, sns, events, athena, glue, comprehend, translate, cloudwatch, logs, cloudformation, ssm, organizations, cloudfront, backup, wellarchitected, ce, budgets, pricing, support };
    if (["ec2", "elbv2", "autoscaling"].includes(svc)) ensureDefaultVpc(a, region);
    const h = handlers[svc];
    if (!h) return usage(`argument command: Invalid choice, valid choices are: account | athena | autoscaling | backup | budgets | ce | cloudformation | cloudfront | cloudtrail | cloudwatch | comprehend | configservice | configure | dynamodb | ec2 | efs | elbv2 | events | fis | glue | guardduty | iam | kms | lambda | logs | organizations | pricing | rds | s3 | s3api | secretsmanager | sns | sqs | ssm | sts | support | translate | wellarchitected`);
    const r = h(ctx, op);
    if ("verb" in r) return r;
    a.touch();
    // Output: --query, then --output json (default) | text | table
    let data = r.data;
    const q = one("query");
    if (q && data !== undefined) {
        try {
            data = query(data, q.replace(/^['"]|['"]$/g, ""));
        } catch (e) {
            return res(false, [err(""), err((e as Error).message)]);
        }
    }
    const fmt = one("output") ?? conf[profile]?.output ?? "json";
    const lines = r.lines ?? (data === undefined ? [] : fmt === "text" ? toText(data).map(out) : fmt === "table" ? toTable(data, opName).map(out) : JSON.stringify(data, null, 4).split("\n").map(out));
    return res(true, lines, { ...(r.extra ?? {}), data: r.data, region, identity: who.id, profile });
}

export type Ctx = {
    a: AwsAccount;
    who: Who;
    region: string;
    flags: Flags;
    pos: string[];
    one: (k: string) => string | undefined;
    opName: string;
    fail: (code: string, msg: string, extra?: Record<string, any>) => Out;
    file: (k: string) => { text?: string; error?: string };
    need: (action: string, resource: string, resourcePolicy?: { name: string; doc: PolicyDoc }) => Out | undefined;
    log: (name: string, resources?: { type: string; name: string }[], params?: Record<string, unknown>) => void;
};
export type R = Out | { data: any; extra?: Record<string, any>; lines?: Line[] };
export const required = (c: Ctx, ...keys: string[]): Out | undefined => {
    const miss = keys.filter((k) => !c.one(k));
    return miss.length ? { ok: false, verb: c.opName, lines: [err(`aws: error: the following arguments are required: ${miss.map((k) => "--" + k).join(", ")}`)], extra: {} } : undefined;
};
export const unknownOp = (c: Ctx, svc: string, op: string): Out => ({ ok: false, verb: `${svc} ${op}`, lines: [err(`aws: error: argument operation: Invalid choice: '${op}' (this practice CLI doesn't have it yet)`)], extra: {} });

// ---------- configure ----------
function configure(a: AwsAccount, op: string, rest: string[], flags: Flags, profile: string, res: (ok: boolean, lines: Line[], extra?: Record<string, any>) => Out): Out {
    const credKeys = ["aws_access_key_id", "aws_secret_access_key", "aws_session_token"];
    if (!op) return res(false, [info("aws configure asks four questions (key, secret, Region, output format). This practice terminal can't answer prompts: use aws configure set <name> <value> [--profile NAME].")]);
    if (op === "set") {
        const [k, v] = rest;
        if (!k || v === undefined) return res(false, [err("aws: error: the following arguments are required: varname, value")]);
        const name = k.includes(".") ? k.split(".").pop()! : k;
        a.iniSet(credKeys.includes(name) ? ".aws/credentials" : ".aws/config", profile, name, v);
        return res(true, [], { set: { profile, key: name, value: v } });
    }
    if (op === "get") {
        const k = rest[0];
        const v = (credKeys.includes(k) ? a.ini(".aws/credentials") : a.ini(".aws/config"))[profile]?.[k];
        return v === undefined ? res(false, []) : res(true, [out(v)], { get: { key: k, value: v } });
    }
    if (op === "list-profiles") return res(true, [...new Set([...Object.keys(a.ini(".aws/config")), ...Object.keys(a.ini(".aws/credentials"))])].map(out));
    if (op === "list") {
        const c = a.ini(".aws/config")[profile] ?? {};
        const k = a.ini(".aws/credentials")[profile] ?? {};
        const mask = (s?: string) => (s ? "****************" + s.slice(-4) : "<not set>");
        return res(true, ["      Name                    Value             Type    Location", "      ----                    -----             ----    --------", `   profile    ${(flags.profile ? profile : a.env.AWS_PROFILE ? profile : "<not set>").padEnd(24)}${flags.profile ? "manual    --profile" : a.env.AWS_PROFILE ? "env    ['AWS_PROFILE']" : "None    None"}`, `access_key     ${mask(k.aws_access_key_id).padEnd(24)}${k.aws_access_key_id ? "shared-credentials-file" : c.role_arn ? "assume-role" : "None"}`, `secret_key     ${mask(k.aws_secret_access_key).padEnd(24)}${k.aws_secret_access_key ? "shared-credentials-file" : c.role_arn ? "assume-role" : "None"}`, `    region     ${(a.env.AWS_REGION ?? c.region ?? "<not set>").padEnd(24)}${a.env.AWS_REGION ? "env    ['AWS_REGION']" : c.region ? "config-file    ~/.aws/config" : "None"}`].map(out));
    }
    return res(false, [err(`aws: error: argument operation: Invalid choice: '${op}', valid choices are: list | get | set | list-profiles`)]);
}

// ---------- sts ----------
function sts(c: Ctx, op: string): R {
    const { a, who } = c;
    if (op === "get-caller-identity") {
        const id = who.id;
        const userId = id.kind === "root" ? ACCOUNT_ID : id.kind === "user" ? "AIDA" + hashId(id.name) : `AROA${hashId(id.name)}:${id.session}`;
        return { data: { UserId: userId, Account: ACCOUNT_ID, Arn: arnOf(id) }, extra: { caller: id } };
    }
    if (op === "assume-role") {
        const miss = required(c, "role-arn", "role-session-name");
        if (miss) return miss;
        const roleName = c.one("role-arn")!.split("/").pop()!;
        if (!a.role(roleName)) return c.fail("AccessDenied", `User: ${arnOf(who.id)} is not authorized to perform: sts:AssumeRole on resource: ${c.one("role-arn")}`);
        const ok = assumeAllowed(a, who, roleName);
        if (ok !== true) return c.fail("AccessDenied", ok);
        const secs = Number(c.one("duration-seconds") ?? 3600);
        c.log("AssumeRole", [{ type: "AWS::IAM::Role", name: c.one("role-arn")! }]);
        return { data: { Credentials: { AccessKeyId: "ASIA" + a.hex(16, "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"), SecretAccessKey: a.hex(40, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"), SessionToken: "IQoJb3JpZ2luX2VjE" + a.hex(60, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"), Expiration: iamTime(a.now + secs) }, AssumedRoleUser: { AssumedRoleId: `AROA${hashId(roleName)}:${c.one("role-session-name")}`, Arn: `arn:aws:sts::${ACCOUNT_ID}:assumed-role/${roleName}/${c.one("role-session-name")}` } }, extra: { assumed: roleName } };
    }
    return unknownOp(c, "sts", op);
}
export const hashId = (s: string) => {
    let h = 7;
    for (const ch of s) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    return (h.toString(36).toUpperCase() + "QW3RTY7UIOPAS2DF").slice(0, 17);
};

// ---------- account (Regions) ----------
function account(c: Ctx, op: string): R {
    const { a } = c;
    const status = (r: string) => (!regionInfo(r)!.optIn ? "ENABLED_BY_DEFAULT" : a.enabledRegions.includes(r) ? "ENABLED" : (a.memo.enabling as Record<string, number> | undefined)?.[r] !== undefined ? "ENABLING" : "DISABLED");
    if (op === "list-regions") {
        const deny = c.need("account:ListRegions", "*");
        if (deny) return deny;
        return { data: { Regions: REGIONS.map((r) => ({ RegionName: r.name, RegionOptStatus: status(r.name) })) } };
    }
    if (op === "get-region-opt-status" || op === "enable-region" || op === "disable-region") {
        const miss = required(c, "region-name");
        if (miss) return miss;
        const r = c.one("region-name")!;
        if (!regionInfo(r)) return c.fail("ValidationException", `Region ${r} is not a valid AWS Region`);
        if (op === "get-region-opt-status") return { data: { RegionName: r, RegionOptStatus: status(r) } };
        const deny = c.need(op === "enable-region" ? "account:EnableRegion" : "account:DisableRegion", "*");
        if (deny) return deny;
        if (!regionInfo(r)!.optIn) return c.fail("ValidationException", `${r} is enabled by default and can't be ${op === "enable-region" ? "enabled" : "disabled"}`);
        if (op === "enable-region") a.memo.enabling = { ...(a.memo.enabling ?? {}), [r]: a.now };
        else a.enabledRegions = a.enabledRegions.filter((x) => x !== r);
        c.log(pascal(op), [{ type: "AWS::Account::Region", name: r }]);
        return { data: undefined, lines: [], extra: { region: r } };
    }
    return unknownOp(c, "account", op);
}

// ---------- ec2 (Regions and AZs for now) ----------
function ec2(c: Ctx, op: string): R {
    const { a, region } = c;
    if (op === "describe-regions") {
        const deny = c.need("ec2:DescribeRegions", "*");
        if (deny) return deny;
        const names = c.flags["region-names"];
        const all = c.one("all-regions") === "true";
        const list = REGIONS.filter((r) => (all || a.enabledRegions.includes(r.name)) && (!names || names.includes(r.name)));
        return { data: { Regions: list.map((r) => ({ OptInStatus: r.optIn ? (a.enabledRegions.includes(r.name) ? "opted-in" : "not-opted-in") : "opt-in-not-required", RegionName: r.name, Endpoint: `ec2.${r.name}.amazonaws.com` })) }, extra: { regions: list.map((r) => r.name), all } };
    }
    if (op === "describe-availability-zones") {
        const deny = c.need("ec2:DescribeAvailabilityZones", "*");
        if (deny) return deny;
        const all = c.one("all-availability-zones") === "true";
        const filters = (c.flags.filters ?? []).map(shorthand);
        const typeFilter = filters.find((f) => f.Name === "zone-type")?.Values;
        const base = azsOf(region).map((z) => ({ State: "available", OptInStatus: "opt-in-not-required", Messages: [], RegionName: region, ZoneName: z.name, ZoneId: z.id, GroupName: region, NetworkBorderGroup: region, ZoneType: "availability-zone" }));
        const extra = EXTRA_ZONES.filter((z) => z.region === region).map((z) => ({ State: "available", OptInStatus: "not-opted-in", Messages: [], RegionName: region, ZoneName: z.zone, ZoneId: z.id, GroupName: z.zone.replace(/[a-z]$/, "").replace(/-\d+$/, "-1"), NetworkBorderGroup: z.zone.replace(/[a-z]$/, ""), ZoneType: z.type, ParentZoneName: `${region}a` }));
        let zones = [...base, ...(all || typeFilter ? extra : [])];
        if (typeFilter) zones = zones.filter((z) => typeFilter.split(",").includes(z.ZoneType));
        const zn = c.flags["zone-names"];
        if (zn) zones = zones.filter((z) => zn.includes(z.ZoneName));
        return { data: { AvailabilityZones: zones }, extra: { zones: zones.map((z) => ({ name: z.ZoneName, type: z.ZoneType })), region } };
    }
    return ec2Net(c, op);
}

// ---------- iam ----------
function iam(c: Ctx, op: string): R {
    const { a, who } = c;
    const acct = `arn:aws:iam::${ACCOUNT_ID}`;
    const U = (n: string) => `${acct}:user/${n}`;
    const G = (n: string) => `${acct}:group/${n}`;
    const RO = (n: string) => `${acct}:role/${n}`;
    const userJson = (u: { name: string; created: number }) => ({ Path: "/", UserName: u.name, UserId: "AIDA" + hashId(u.name), Arn: U(u.name), CreateDate: iamTime(u.created) });
    const name = (k: string) => c.one(k);
    const noUser = (n: string) => c.fail("NoSuchEntity", `The user with name ${n} cannot be found.`);
    const policyArn = () => c.one("policy-arn") ?? "";
    // Which user an operation is about: --user-name, or the caller (for keys and MFA)
    const target = (): { user?: string; root?: boolean } => {
        const n = name("user-name");
        if (n) return { user: n };
        return who.id.kind === "user" ? { user: who.id.name } : who.id.kind === "root" ? { root: true } : {};
    };

    switch (op) {
        case "get-account-summary": {
            const deny = c.need("iam:GetAccountSummary", "*");
            if (deny) return deny;
            const rootKeys = a.keys.filter((k) => k.owner.kind === "root" && k.status === "Active").length;
            return { data: { SummaryMap: { Users: a.users.length, UsersQuota: 5000, Groups: a.groups.length, GroupsQuota: 300, Roles: a.roles.length, RolesQuota: 1000, Policies: a.policies.filter((p) => !p.awsManaged).length, PoliciesQuota: 1500, MFADevices: a.mfa.length, MFADevicesInUse: a.mfa.filter((m) => m.enabled).length, AccountMFAEnabled: a.mfaActive({ kind: "root" }) ? 1 : 0, AccountAccessKeysPresent: rootKeys > 0 ? 1 : 0, AccountSigningCertificatesPresent: 0 } }, extra: { summary: true } };
        }
        case "list-users": {
            const deny = c.need("iam:ListUsers", `${acct}:user/`);
            if (deny) return deny;
            return { data: { Users: a.users.map(userJson) } };
        }
        case "get-user": {
            const n = name("user-name") ?? (who.id.kind === "user" ? who.id.name : undefined);
            if (!n) return { data: { User: { UserId: ACCOUNT_ID, Arn: `${acct}:root`, CreateDate: iamTime(0), PasswordLastUsed: iamTime(a.now - 600) } } };
            const deny = c.need("iam:GetUser", U(n));
            if (deny) return deny;
            const u = a.user(n);
            return u ? { data: { User: userJson(u) } } : noUser(n);
        }
        case "create-user": {
            const miss = required(c, "user-name");
            if (miss) return miss;
            const n = name("user-name")!;
            const deny = c.need("iam:CreateUser", U(n));
            if (deny) return deny;
            if (a.user(n)) return c.fail("EntityAlreadyExists", `User with name ${n} already exists.`);
            if (!/^[\w+=,.@-]{1,64}$/.test(n)) return c.fail("ValidationError", `The specified value for userName is invalid. It must contain only alphanumeric characters and/or the following: +=,.@_-`);
            const u = { name: n, created: a.now, groups: [], attached: [], inline: {}, console: false, tags: {} };
            a.users.push(u);
            c.log("CreateUser", [{ type: "AWS::IAM::User", name: n }]);
            return { data: { User: userJson(u) }, extra: { created: n } };
        }
        case "delete-user": {
            const n = name("user-name")!;
            const deny = c.need("iam:DeleteUser", U(n));
            if (deny) return deny;
            const u = a.user(n);
            if (!u) return noUser(n);
            if (u.groups.length || u.attached.length || Object.keys(u.inline).length || a.keys.some((k) => k.owner.kind === "user" && k.owner.name === n)) return c.fail("DeleteConflict", "Cannot delete entity, must remove users from group first, detach policies and delete access keys first.");
            a.users = a.users.filter((x) => x !== u);
            c.log("DeleteUser", [{ type: "AWS::IAM::User", name: n }]);
            return { data: undefined, lines: [] };
        }
        case "create-group":
        case "delete-group": {
            const miss = required(c, "group-name");
            if (miss) return miss;
            const n = name("group-name")!;
            const deny = c.need(op === "create-group" ? "iam:CreateGroup" : "iam:DeleteGroup", G(n));
            if (deny) return deny;
            if (op === "delete-group") {
                if (!a.group(n)) return c.fail("NoSuchEntity", `The group with name ${n} cannot be found.`);
                a.groups = a.groups.filter((g) => g.name !== n);
                return { data: undefined, lines: [] };
            }
            if (a.group(n)) return c.fail("EntityAlreadyExists", `Group with name ${n} already exists.`);
            a.groups.push({ name: n, created: a.now, attached: [], inline: {} });
            c.log("CreateGroup", [{ type: "AWS::IAM::Group", name: n }]);
            return { data: { Group: { Path: "/", GroupName: n, GroupId: "AGPA" + hashId(n), Arn: G(n), CreateDate: iamTime(a.now) } }, extra: { group: n } };
        }
        case "list-groups": {
            const deny = c.need("iam:ListGroups", `${acct}:group/`);
            if (deny) return deny;
            return { data: { Groups: a.groups.map((g) => ({ Path: "/", GroupName: g.name, GroupId: "AGPA" + hashId(g.name), Arn: G(g.name), CreateDate: iamTime(g.created) })) } };
        }
        case "get-group": {
            const n = name("group-name")!;
            const deny = c.need("iam:GetGroup", G(n));
            if (deny) return deny;
            const g = a.group(n);
            if (!g) return c.fail("NoSuchEntity", `The group with name ${n} cannot be found.`);
            return { data: { Users: a.users.filter((u) => u.groups.includes(n)).map(userJson), Group: { Path: "/", GroupName: n, GroupId: "AGPA" + hashId(n), Arn: G(n), CreateDate: iamTime(g.created) } } };
        }
        case "add-user-to-group":
        case "remove-user-from-group": {
            const miss = required(c, "user-name", "group-name");
            if (miss) return miss;
            const [u, g] = [a.user(name("user-name")!), a.group(name("group-name")!)];
            const deny = c.need(op === "add-user-to-group" ? "iam:AddUserToGroup" : "iam:RemoveUserFromGroup", G(name("group-name")!));
            if (deny) return deny;
            if (!u) return noUser(name("user-name")!);
            if (!g) return c.fail("NoSuchEntity", `The group with name ${name("group-name")} cannot be found.`);
            if (op === "add-user-to-group") u.groups = [...new Set([...u.groups, g.name])];
            else u.groups = u.groups.filter((x) => x !== g.name);
            c.log(pascal(op), [{ type: "AWS::IAM::Group", name: g.name }, { type: "AWS::IAM::User", name: u.name }]);
            return { data: undefined, lines: [], extra: { membership: { user: u.name, group: g.name } } };
        }
        case "list-groups-for-user": {
            const n = name("user-name")!;
            const u = a.user(n);
            if (!u) return noUser(n);
            return { data: { Groups: u.groups.map((g) => ({ Path: "/", GroupName: g, Arn: G(g) })) } };
        }
        case "attach-user-policy":
        case "detach-user-policy":
        case "attach-group-policy":
        case "detach-group-policy":
        case "attach-role-policy":
        case "detach-role-policy": {
            const kind = op.split("-")[1] as "user" | "group" | "role";
            const miss = required(c, `${kind}-name`, "policy-arn");
            if (miss) return miss;
            const n = name(`${kind}-name`)!;
            const arn = policyArn();
            const deny = c.need(`iam:${pascal(op).replace(/Policy$/, "Policy")}`, kind === "user" ? U(n) : kind === "group" ? G(n) : RO(n));
            if (deny) return deny;
            const target2 = kind === "user" ? a.user(n) : kind === "group" ? a.group(n) : a.role(n);
            if (!target2) return c.fail("NoSuchEntity", `The ${kind} with name ${n} cannot be found.`);
            if (!a.policyByArn(arn)) return c.fail("NoSuchEntity", `Policy ${arn} does not exist or is not attachable.`);
            if (op.startsWith("attach")) target2.attached = [...new Set([...target2.attached, arn])];
            else target2.attached = target2.attached.filter((x) => x !== arn);
            c.log(pascal(op), [{ type: `AWS::IAM::${kind[0].toUpperCase() + kind.slice(1)}`, name: n }, { type: "AWS::IAM::Policy", name: arn }]);
            return { data: undefined, lines: [], extra: { attach: { kind, name: n, arn, attached: op.startsWith("attach") } } };
        }
        case "list-attached-user-policies":
        case "list-attached-group-policies":
        case "list-attached-role-policies": {
            const kind = op.split("-")[2] as "user" | "group" | "role";
            const n = name(`${kind}-name`)!;
            const t = kind === "user" ? a.user(n) : kind === "group" ? a.group(n) : a.role(n);
            if (!t) return c.fail("NoSuchEntity", `The ${kind} with name ${n} cannot be found.`);
            return { data: { AttachedPolicies: t.attached.map((arn) => ({ PolicyName: arn.split("/").pop(), PolicyArn: arn })) } };
        }
        case "put-user-policy":
        case "put-group-policy":
        case "put-role-policy": {
            const kind = op.split("-")[1] as "user" | "group" | "role";
            const miss = required(c, `${kind}-name`, "policy-name", "policy-document");
            if (miss) return miss;
            const f = c.file("policy-document");
            if (f.error) return { ok: false, verb: op, lines: [err(f.error)], extra: {} };
            const p = parsePolicy(f.text!);
            if (p.error) return c.fail("MalformedPolicyDocument", p.error.replace(/^MalformedPolicyDocument: /, ""));
            const n = name(`${kind}-name`)!;
            const t = kind === "user" ? a.user(n) : kind === "group" ? a.group(n) : a.role(n);
            const deny = c.need(`iam:${pascal(op)}`, kind === "user" ? U(n) : kind === "group" ? G(n) : RO(n));
            if (deny) return deny;
            if (!t) return c.fail("NoSuchEntity", `The ${kind} with name ${n} cannot be found.`);
            t.inline[name("policy-name")!] = p.doc!;
            c.log(pascal(op), [{ type: `AWS::IAM::${kind}`, name: n }]);
            return { data: undefined, lines: [], extra: { inline: { kind, name: n, policy: name("policy-name") } } };
        }
        case "create-policy": {
            const miss = required(c, "policy-name", "policy-document");
            if (miss) return miss;
            const f = c.file("policy-document");
            if (f.error) return { ok: false, verb: op, lines: [err(f.error)], extra: {} };
            const p = parsePolicy(f.text!);
            if (p.error) return c.fail("MalformedPolicyDocument", p.error.replace(/^MalformedPolicyDocument: /, ""));
            const n = name("policy-name")!;
            const arn = `${acct}:policy/${n}`;
            const deny = c.need("iam:CreatePolicy", arn);
            if (deny) return deny;
            if (a.policyByArn(arn)) return c.fail("EntityAlreadyExists", `A policy called ${n} already exists. Duplicate names are not allowed.`);
            a.policies.push({ name: n, arn, doc: p.doc!, awsManaged: false, created: a.now, description: c.one("description") });
            c.log("CreatePolicy", [{ type: "AWS::IAM::Policy", name: arn }]);
            return { data: { Policy: { PolicyName: n, PolicyId: "ANPA" + hashId(n), Arn: arn, Path: "/", DefaultVersionId: "v1", AttachmentCount: 0, PermissionsBoundaryUsageCount: 0, IsAttachable: true, CreateDate: iamTime(a.now), UpdateDate: iamTime(a.now) } }, extra: { policy: arn } };
        }
        case "list-policies": {
            const scope = c.one("scope") ?? "All";
            const list = a.policies.filter((p) => scope === "All" || (scope === "AWS") === p.awsManaged);
            return { data: { Policies: list.map((p) => ({ PolicyName: p.name, Arn: p.arn, DefaultVersionId: "v1", AttachmentCount: [...a.users, ...a.groups, ...a.roles].filter((x) => x.attached.includes(p.arn)).length, IsAttachable: true })) } };
        }
        case "get-policy": {
            const p = a.policyByArn(policyArn());
            if (!p) return c.fail("NoSuchEntity", `Policy ${policyArn()} was not found.`);
            return { data: { Policy: { PolicyName: p.name, Arn: p.arn, DefaultVersionId: "v1", Description: p.description, IsAttachable: true } } };
        }
        case "get-policy-version": {
            const p = a.policyByArn(policyArn());
            if (!p) return c.fail("NoSuchEntity", `Policy ${policyArn()} was not found.`);
            return { data: { PolicyVersion: { Document: p.doc, VersionId: c.one("version-id") ?? "v1", IsDefaultVersion: true, CreateDate: iamTime(p.created) } } };
        }
        case "create-access-key": {
            const t = target();
            const deny = c.need("iam:CreateAccessKey", t.user ? U(t.user) : `${acct}:root`);
            if (deny) return deny;
            if (t.user && !a.user(t.user)) return noUser(t.user);
            const owner: Identity = t.user ? { kind: "user", name: t.user } : { kind: "root" };
            if (a.keys.filter((k) => JSON.stringify(k.owner) === JSON.stringify(owner)).length >= 2) return c.fail("LimitExceeded", "Cannot exceed quota for AccessKeysPerUser: 2");
            const k = a.newKey(owner);
            c.log("CreateAccessKey", [{ type: "AWS::IAM::AccessKey", name: k.id }]);
            return { data: { AccessKey: { UserName: t.user ?? undefined, AccessKeyId: k.id, Status: "Active", SecretAccessKey: k.secret, CreateDate: iamTime(a.now) } }, extra: { accessKey: { id: k.id, secret: k.secret, user: t.user } }, lines: undefined };
        }
        case "list-access-keys": {
            const t = target();
            const owner: Identity = t.user ? { kind: "user", name: t.user } : { kind: "root" };
            const deny = c.need("iam:ListAccessKeys", t.user ? U(t.user) : `${acct}:root`);
            if (deny) return deny;
            return { data: { AccessKeyMetadata: a.keys.filter((k) => JSON.stringify(k.owner) === JSON.stringify(owner)).map((k) => ({ UserName: t.user, AccessKeyId: k.id, Status: k.status, CreateDate: iamTime(k.created) })) } };
        }
        case "update-access-key":
        case "delete-access-key": {
            const miss = required(c, "access-key-id");
            if (miss) return miss;
            const k = a.keys.find((x) => x.id === c.one("access-key-id"));
            const t = target();
            const deny = c.need(op === "delete-access-key" ? "iam:DeleteAccessKey" : "iam:UpdateAccessKey", t.user ? U(t.user) : `${acct}:root`);
            if (deny) return deny;
            if (!k || (t.user ? !(k.owner.kind === "user" && k.owner.name === t.user) : k.owner.kind !== "root")) return c.fail("NoSuchEntity", `The Access Key with id ${c.one("access-key-id")} cannot be found.`);
            if (op === "delete-access-key") a.keys = a.keys.filter((x) => x !== k);
            else k.status = (c.one("status") as "Active" | "Inactive") ?? "Inactive";
            c.log(pascal(op), [{ type: "AWS::IAM::AccessKey", name: k.id }]);
            return { data: undefined, lines: [], extra: { key: { id: k.id, deleted: op === "delete-access-key", owner: k.owner } } };
        }
        case "create-virtual-mfa-device": {
            const miss = required(c, "virtual-mfa-device-name");
            if (miss) return miss;
            const serial = `${acct}:mfa/${name("virtual-mfa-device-name")}`;
            const deny = c.need("iam:CreateVirtualMFADevice", serial);
            if (deny) return deny;
            if (a.mfa.some((m) => m.serial === serial)) return c.fail("EntityAlreadyExists", "MFADevice entity at the same path and name already exists.");
            a.mfa.push({ serial, owner: { kind: "user", name: "" }, enabled: false, created: a.now });
            return { data: { VirtualMFADevice: { SerialNumber: serial, Base32StringSeed: a.hex(32, "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567") } }, lines: [out(JSON.stringify({ VirtualMFADevice: { SerialNumber: serial } }, null, 4)), info("(Scan the QR code (--outfile, --bootstrap-method QRCodePNG) with an authenticator app, then enable the device with two codes in a row.)")] };
        }
        case "enable-mfa-device": {
            const miss = required(c, "user-name", "serial-number", "authentication-code1", "authentication-code2");
            if (miss) return miss;
            const u = a.user(name("user-name")!);
            if (!u) return noUser(name("user-name")!);
            const deny = c.need("iam:EnableMFADevice", U(u.name));
            if (deny) return deny;
            const m = a.mfa.find((x) => x.serial === c.one("serial-number"));
            if (!m) return c.fail("NoSuchEntity", `VirtualMFADevice with serial number ${c.one("serial-number")} doesn't exist.`);
            if (!/^\d{6}$/.test(c.one("authentication-code1")!) || !/^\d{6}$/.test(c.one("authentication-code2")!) || c.one("authentication-code1") === c.one("authentication-code2")) return c.fail("InvalidAuthenticationCode", "Authentication code for device is not valid.");
            m.owner = { kind: "user", name: u.name };
            m.enabled = true;
            c.log("EnableMFADevice", [{ type: "AWS::IAM::User", name: u.name }]);
            return { data: undefined, lines: [], extra: { mfa: u.name } };
        }
        case "list-mfa-devices": {
            const t = target();
            const owner: Identity = t.user ? { kind: "user", name: t.user } : { kind: "root" };
            return { data: { MFADevices: a.mfa.filter((m) => m.enabled && JSON.stringify(m.owner) === JSON.stringify(owner)).map((m) => ({ UserName: t.user, SerialNumber: m.serial, EnableDate: iamTime(m.created) })) } };
        }
        case "create-login-profile": {
            const miss = required(c, "user-name", "password");
            if (miss) return miss;
            const u = a.user(name("user-name")!);
            if (!u) return noUser(name("user-name")!);
            const deny = c.need("iam:CreateLoginProfile", U(u.name));
            if (deny) return deny;
            const pw = c.one("password")!;
            const pp = a.passwordPolicy as { MinimumPasswordLength?: number; RequireSymbols?: boolean; RequireNumbers?: boolean } | undefined;
            if (pw.length < (pp?.MinimumPasswordLength ?? 8) || (pp?.RequireSymbols && !/[^\w]/.test(pw)) || (pp?.RequireNumbers && !/\d/.test(pw))) return c.fail("PasswordPolicyViolation", "Password does not conform to the account password policy.");
            u.console = true;
            c.log("CreateLoginProfile", [{ type: "AWS::IAM::User", name: u.name }]);
            return { data: { LoginProfile: { UserName: u.name, CreateDate: iamTime(a.now), PasswordResetRequired: c.one("password-reset-required") === "true" } } };
        }
        case "update-account-password-policy": {
            const deny = c.need("iam:UpdateAccountPasswordPolicy", "*");
            if (deny) return deny;
            const pp: Record<string, unknown> = { MinimumPasswordLength: Number(c.one("minimum-password-length") ?? 8), RequireSymbols: c.one("require-symbols") === "true", RequireNumbers: c.one("require-numbers") === "true", RequireUppercaseCharacters: c.one("require-uppercase-characters") === "true", RequireLowercaseCharacters: c.one("require-lowercase-characters") === "true", AllowUsersToChangePassword: c.one("allow-users-to-change-password") === "true", MaxPasswordAge: c.one("max-password-age") ? Number(c.one("max-password-age")) : undefined, PasswordReusePrevention: c.one("password-reuse-prevention") ? Number(c.one("password-reuse-prevention")) : undefined };
            a.passwordPolicy = pp;
            c.log("UpdateAccountPasswordPolicy");
            return { data: undefined, lines: [], extra: { passwordPolicy: pp } };
        }
        case "get-account-password-policy":
            if (!a.passwordPolicy) return c.fail("NoSuchEntity", `The Password Policy with domain name ${ACCOUNT_ID} cannot be found.`);
            return { data: { PasswordPolicy: a.passwordPolicy } };
        case "create-role": {
            const miss = required(c, "role-name", "assume-role-policy-document");
            if (miss) return miss;
            const f = c.file("assume-role-policy-document");
            if (f.error) return { ok: false, verb: op, lines: [err(f.error)], extra: {} };
            const p = parsePolicy(f.text!);
            if (p.error) return c.fail("MalformedPolicyDocument", p.error.replace(/^MalformedPolicyDocument: /, ""));
            const n = name("role-name")!;
            const deny = c.need("iam:CreateRole", RO(n));
            if (deny) return deny;
            if (a.role(n)) return c.fail("EntityAlreadyExists", `Role with name ${n} already exists.`);
            a.roles.push({ name: n, created: a.now, trust: p.doc!, attached: [], inline: {}, description: c.one("description"), maxSession: 3600 });
            c.log("CreateRole", [{ type: "AWS::IAM::Role", name: n }]);
            return { data: { Role: { Path: "/", RoleName: n, RoleId: "AROA" + hashId(n), Arn: RO(n), CreateDate: iamTime(a.now), AssumeRolePolicyDocument: p.doc } }, extra: { role: n } };
        }
        case "get-role": {
            const r = a.role(name("role-name") ?? "");
            if (!r) return c.fail("NoSuchEntity", `The role with name ${name("role-name")} cannot be found.`);
            return { data: { Role: { Path: "/", RoleName: r.name, RoleId: "AROA" + hashId(r.name), Arn: RO(r.name), CreateDate: iamTime(r.created), AssumeRolePolicyDocument: r.trust, MaxSessionDuration: r.maxSession } } };
        }
        case "list-roles":
            return { data: { Roles: a.roles.map((r) => ({ RoleName: r.name, Arn: RO(r.name), CreateDate: iamTime(r.created) })) } };
        case "simulate-principal-policy": {
            const miss = required(c, "policy-source-arn", "action-names");
            if (miss) return miss;
            const src = c.one("policy-source-arn")!;
            const m = /:(user|role)\/(.+)$/.exec(src);
            if (!m) return c.fail("InvalidInput", "Invalid ARN in policy-source-arn");
            const id: Identity = m[1] === "user" ? { kind: "user", name: m[2] } : { kind: "role", name: m[2], session: "simulation" };
            const resources = c.flags["resource-arns"] ?? ["*"];
            const results = (c.flags["action-names"] ?? []).flatMap((action) =>
                resources.map((r) => {
                    const d = a.authorize(id, action, r, { mfa: false, region: c.region });
                    return { EvalActionName: action, EvalResourceName: r, EvalDecision: d.allowed ? "allowed" : d.reason === "explicit-deny" ? "explicitDeny" : "implicitDeny", MatchedStatements: d.by ? [{ SourcePolicyId: d.by, SourcePolicyType: "IAM Policy" }] : [] };
                })
            );
            return { data: { EvaluationResults: results, IsTruncated: false }, extra: { simulated: results.map((r) => ({ action: r.EvalActionName, decision: r.EvalDecision })), source: src } };
        }
        default:
            return unknownOp(c, "iam", op);
    }
}

// ---------- s3 (high-level commands) ----------
const bucketNameOk = (n: string) => /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(n) && !/\.\./.test(n) && !/^\d+\.\d+\.\d+\.\d+$/.test(n);
const s3uri = (u: string) => {
    const m = /^s3:\/\/([^/]+)\/?(.*)$/.exec(u);
    return m ? { bucket: m[1], key: m[2] } : undefined;
};
function newBucket(a: AwsAccount, name: string, region: string): Bucket {
    const b: Bucket = { name, region, created: a.now, objects: {}, bpa: { ...DEFAULT_BPA }, encryption: { algorithm: "AES256" }, tags: {} };
    a.buckets.push(b);
    return b;
}

function s3(c: Ctx, op: string): R {
    const { a, region } = c;
    const args = c.pos;
    const fmtDate = (t: number) => isoTime(t).replace("T", " ").replace("Z", "");
    const s3fail = (verbWord: string, target: string, code: string, msg: string, extra: Record<string, any> = {}): Out => ({ ok: false, verb: `s3 ${op}`, lines: [err(`${verbWord} failed: ${target} An error occurred (${code}) when calling the ${c.opName} operation: ${msg}`)], extra: { error: code, ...extra } });
    const denied = (r: Out | undefined, word: string, target: string, apiOp: string) => (r ? ({ ...r, lines: [err(`${word} failed: ${target} An error occurred (AccessDenied) when calling the ${apiOp} operation: ${r.lines[r.lines.length - 1].text.replace(/^.*operation: /, "")}`)] } as Out) : undefined);
    switch (op) {
        case "ls": {
            const u = args[0] ? s3uri(args[0]) : undefined;
            if (!u) {
                const deny = c.need("s3:ListAllMyBuckets", "arn:aws:s3:::*");
                if (deny) return deny;
                return { data: undefined, lines: a.buckets.map((b) => out(`${fmtDate(b.created)} ${b.name}`)), extra: { listed: a.buckets.map((b) => b.name) } };
            }
            const b = a.bucket(u.bucket);
            const deny = c.need("s3:ListBucket", `arn:aws:s3:::${u.bucket}`, b?.policy ? { name: "bucket policy", doc: b.policy } : undefined);
            if (deny) return deny;
            if (!b) return { ok: false, verb: "s3 ls", lines: [err(""), err("An error occurred (NoSuchBucket) when calling the ListObjectsV2 operation: The specified bucket does not exist")], extra: { error: "NoSuchBucket" } };
            return { data: undefined, lines: Object.values(b.objects).filter((o) => o.key.startsWith(u.key)).map((o) => out(`${fmtDate(o.modified)} ${String(o.size).padStart(10)} ${o.key}`)), extra: { listed: Object.keys(b.objects), bucket: b.name } };
        }
        case "mb": {
            const u = args[0] ? s3uri(args[0]) : undefined;
            if (!u) return { ok: false, verb: "s3 mb", lines: [err("aws: error: the following arguments are required: path")], extra: {} };
            const deny = denied(c.need("s3:CreateBucket", `arn:aws:s3:::${u.bucket}`), "make_bucket", args[0], "CreateBucket");
            if (deny) return deny;
            if (!bucketNameOk(u.bucket)) return s3fail("make_bucket", args[0], "InvalidBucketName", "The specified bucket is not valid.");
            if (a.bucket(u.bucket)) return s3fail("make_bucket", args[0], "BucketAlreadyOwnedByYou", "Your previous request to create the named bucket succeeded and you already own it.");
            if (TAKEN_BUCKETS.includes(u.bucket)) return s3fail("make_bucket", args[0], "BucketAlreadyExists", "The requested bucket name is not available. The bucket namespace is shared by all users of the system. Please select a different name and try again.");
            newBucket(a, u.bucket, region);
            c.log("CreateBucket", [{ type: "AWS::S3::Bucket", name: u.bucket }]);
            return { data: undefined, lines: [out(`make_bucket: ${u.bucket}`)], extra: { bucket: u.bucket, region } };
        }
        case "rb": {
            const u = args[0] ? s3uri(args[0]) : undefined;
            if (!u) return { ok: false, verb: "s3 rb", lines: [err("aws: error: the following arguments are required: path")], extra: {} };
            const b = a.bucket(u.bucket);
            const deny = denied(c.need("s3:DeleteBucket", `arn:aws:s3:::${u.bucket}`, b?.policy ? { name: "bucket policy", doc: b.policy } : undefined), "remove_bucket", args[0], "DeleteBucket");
            if (deny) return deny;
            if (!b) return s3fail("remove_bucket", args[0], "NoSuchBucket", "The specified bucket does not exist");
            const lines: Line[] = [];
            if (Object.keys(b.objects).length) {
                if (c.one("force") !== "true") return s3fail("remove_bucket", args[0], "BucketNotEmpty", "The bucket you tried to delete is not empty");
                for (const k of Object.keys(b.objects)) lines.push(out(`delete: s3://${b.name}/${k}`));
            }
            a.buckets = a.buckets.filter((x) => x !== b);
            c.log("DeleteBucket", [{ type: "AWS::S3::Bucket", name: b.name }]);
            return { data: undefined, lines: [...lines, out(`remove_bucket: ${b.name}`)], extra: { removed: b.name } };
        }
        case "cp": {
            const [src, dst] = args;
            if (!src || !dst) return { ok: false, verb: "s3 cp", lines: [err("aws: error: the following arguments are required: paths")], extra: {} };
            const su = s3uri(src);
            const du = s3uri(dst);
            if (!su && du) {
                const path = src.replace(/^~\//, "").replace(/^\.\//, "");
                const body = a.files[path];
                if (body === undefined) return { ok: false, verb: "s3 cp", lines: [err(`The user-provided path ${src} does not exist.`)], extra: {} };
                const b = a.bucket(du.bucket);
                const key = !du.key || du.key.endsWith("/") ? du.key + path.split("/").pop() : du.key;
                const deny = denied(c.need("s3:PutObject", `arn:aws:s3:::${du.bucket}/${key}`, b?.policy ? { name: "bucket policy", doc: b.policy } : undefined), "upload", `${src} to s3://${du.bucket}/${key}`, "PutObject");
                if (deny) return deny;
                if (!b) return { ok: false, verb: "s3 cp", lines: [err(`upload failed: ${src} to s3://${du.bucket}/${key} An error occurred (NoSuchBucket) when calling the PutObject operation: The specified bucket does not exist`)], extra: {} };
                const cls = c.one("storage-class") ?? "STANDARD";
                if (!validStorageClass(cls)) return { ok: false, verb: "s3 cp", lines: [err(`upload failed: ${src} to s3://${du.bucket}/${key} An error occurred (InvalidStorageClass) when calling the PutObject operation: The storage class you specified is not valid`)], extra: {} };
                const obj = { key, size: body.length, body, modified: a.now, storageClass: cls, sse: b.encryption.algorithm };
                b.objects[key] = obj;
                // With versioning on, every upload is a new version; the old ones are kept
                if (b.versioning === "Enabled") (b.versions![key] = b.versions![key] ?? []).push({ versionId: a.hex(32, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._"), obj, marker: false, at: a.now });
                return { data: undefined, lines: [out(`upload: ${src} to s3://${b.name}/${key}`)], extra: { uploaded: { bucket: b.name, key } } };
            }
            if (su && !du) {
                const b = a.bucket(su.bucket);
                const deny = denied(c.need("s3:GetObject", `arn:aws:s3:::${su.bucket}/${su.key}`, b?.policy ? { name: "bucket policy", doc: b.policy } : undefined), "download", `s3://${su.bucket}/${su.key} to ${dst}`, "GetObject");
                if (deny) return deny;
                const o = b?.objects[su.key];
                if (!o) return { ok: false, verb: "s3 cp", lines: [err(`fatal error: An error occurred (404) when calling the HeadObject operation: Key "${su.key}" does not exist`)], extra: {} };
                if (needsRestore(o, a.now)) return { ok: false, verb: "s3 cp", lines: [err(ARCHIVE_WARNING(su.bucket, su.key, o.storageClass))], extra: { archived: su.key } };
                const path = dst === "." || dst.endsWith("/") ? dst.replace(/^\.\/?/, "") + su.key.split("/").pop() : dst.replace(/^\.\//, "");
                a.writeFile(path, o.body);
                return { data: undefined, lines: [out(`download: s3://${su.bucket}/${su.key} to ${path}`)], extra: { downloaded: { bucket: su.bucket, key: su.key } } };
            }
            return { ok: false, verb: "s3 cp", lines: [err("Copying between buckets isn't available in this practice CLI yet.")], extra: {} };
        }
        case "rm": {
            const u = args[0] ? s3uri(args[0]) : undefined;
            const b = u ? a.bucket(u.bucket) : undefined;
            if (!u || !b) return { ok: false, verb: "s3 rm", lines: [err("An error occurred (NoSuchBucket) when calling the DeleteObject operation: The specified bucket does not exist")], extra: {} };
            const deny = c.need("s3:DeleteObject", `arn:aws:s3:::${u.bucket}/${u.key}`, b.policy ? { name: "bucket policy", doc: b.policy } : undefined);
            if (deny) return deny;
            const keys = c.one("recursive") === "true" ? Object.keys(b.objects).filter((k) => k.startsWith(u.key)) : [u.key];
            for (const k of keys) {
                // With versioning, a delete only adds a delete marker: the versions are still there
                if (b.versioning === "Enabled") (b.versions![k] = b.versions![k] ?? []).push({ versionId: a.hex(32, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._"), marker: true, at: a.now });
                delete b.objects[k];
            }
            return { data: undefined, lines: keys.map((k) => out(`delete: s3://${b.name}/${k}`)) };
        }
        default:
            return unknownOp(c, "s3", op);
    }
}

// ---------- s3api ----------
function s3api(c: Ctx, op: string): R {
    const { a, region } = c;
    const bn = c.one("bucket");
    const b = bn ? a.bucket(bn) : undefined;
    const noBucket = () => c.fail("NoSuchBucket", "The specified bucket does not exist");
    const rp = b?.policy ? { name: "bucket policy", doc: b.policy } : undefined;
    switch (op) {
        case "list-buckets": {
            const deny = c.need("s3:ListAllMyBuckets", "arn:aws:s3:::*");
            if (deny) return deny;
            return { data: { Buckets: a.buckets.map((x) => ({ Name: x.name, CreationDate: iamTime(x.created) })), Owner: { DisplayName: "captain", ID: hashId("owner").toLowerCase() } } };
        }
        case "create-bucket": {
            const miss = required(c, "bucket");
            if (miss) return miss;
            const deny = c.need("s3:CreateBucket", `arn:aws:s3:::${bn}`);
            if (deny) return deny;
            const loc = c.one("create-bucket-configuration") ? shorthand(c.one("create-bucket-configuration")!).LocationConstraint ?? (JSON.parse(c.one("create-bucket-configuration")!).LocationConstraint as string) : undefined;
            // Outside us-east-1 you must say where; in us-east-1 you must not
            if (region !== "us-east-1" && !loc) return c.fail("IllegalLocationConstraintException", "The unspecified location constraint is incompatible for the region specific endpoint this request was sent to.");
            if (!bucketNameOk(bn!)) return c.fail("InvalidBucketName", "The specified bucket is not valid.");
            if (a.bucket(bn!)) return c.fail("BucketAlreadyOwnedByYou", "Your previous request to create the named bucket succeeded and you already own it.");
            if (TAKEN_BUCKETS.includes(bn!)) return c.fail("BucketAlreadyExists", "The requested bucket name is not available. The bucket namespace is shared by all users of the system. Please select a different name and try again.");
            newBucket(a, bn!, loc ?? region);
            c.log("CreateBucket", [{ type: "AWS::S3::Bucket", name: bn! }]);
            return { data: { Location: region === "us-east-1" ? `/${bn}` : `http://${bn}.s3.amazonaws.com/` }, extra: { bucket: bn } };
        }
        case "get-bucket-location":
            if (!b) return noBucket();
            return { data: { LocationConstraint: b.region === "us-east-1" ? null : b.region } };
        case "get-public-access-block": {
            if (!b) return noBucket();
            const deny = c.need("s3:GetBucketPublicAccessBlock", `arn:aws:s3:::${bn}`, rp);
            if (deny) return deny;
            return { data: { PublicAccessBlockConfiguration: b.bpa } };
        }
        case "put-public-access-block": {
            const miss = required(c, "bucket", "public-access-block-configuration");
            if (miss) return miss;
            if (!b) return noBucket();
            const deny = c.need("s3:PutBucketPublicAccessBlock", `arn:aws:s3:::${bn}`, rp);
            if (deny) return deny;
            const raw = c.one("public-access-block-configuration")!;
            const cfg = raw.trim().startsWith("{") ? JSON.parse(raw) : shorthand(raw);
            for (const k of Object.keys(DEFAULT_BPA) as (keyof typeof DEFAULT_BPA)[]) b.bpa[k] = String(cfg[k] ?? b.bpa[k]) === "true";
            c.log("PutBucketPublicAccessBlock", [{ type: "AWS::S3::Bucket", name: b.name }]);
            return { data: undefined, lines: [], extra: { bpa: { bucket: b.name, ...b.bpa } } };
        }
        case "get-bucket-encryption": {
            if (!b) return noBucket();
            const deny = c.need("s3:GetEncryptionConfiguration", `arn:aws:s3:::${bn}`, rp);
            if (deny) return deny;
            return { data: { ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: b.encryption.algorithm, ...(b.encryption.kmsKey ? { KMSMasterKeyID: b.encryption.kmsKey } : {}) }, BucketKeyEnabled: b.encryption.algorithm === "aws:kms" }] } }, extra: { encryption: { bucket: b.name, ...b.encryption } } };
        }
        case "put-bucket-encryption": {
            const miss = required(c, "bucket", "server-side-encryption-configuration");
            if (miss) return miss;
            if (!b) return noBucket();
            const deny = c.need("s3:PutEncryptionConfiguration", `arn:aws:s3:::${bn}`, rp);
            if (deny) return deny;
            const f = c.file("server-side-encryption-configuration");
            let cfg: any;
            try {
                cfg = JSON.parse(f.text ?? "");
            } catch {
                return { ok: false, verb: op, lines: [err("Error parsing parameter '--server-side-encryption-configuration': Invalid JSON")], extra: {} };
            }
            const rule = cfg?.Rules?.[0]?.ApplyServerSideEncryptionByDefault;
            if (!rule || !["AES256", "aws:kms", "aws:kms:dsse"].includes(rule.SSEAlgorithm)) return c.fail("MalformedXML", "The XML you provided was not well-formed or did not validate against our published schema");
            if (rule.SSEAlgorithm.startsWith("aws:kms") && rule.KMSMasterKeyID) {
                const k = findKey(a, rule.KMSMasterKeyID, b.region);
                if (!k) return c.fail("KMS.NotFoundException", `Key '${rule.KMSMasterKeyID}' does not exist`);
            }
            b.encryption = { algorithm: rule.SSEAlgorithm.startsWith("aws:kms") ? "aws:kms" : "AES256", kmsKey: rule.KMSMasterKeyID };
            c.log("PutBucketEncryption", [{ type: "AWS::S3::Bucket", name: b.name }]);
            return { data: undefined, lines: [], extra: { encryption: { bucket: b.name, ...b.encryption } } };
        }
        case "get-bucket-policy":
            if (!b) return noBucket();
            if (!b.policy) return c.fail("NoSuchBucketPolicy", "The bucket policy does not exist");
            return { data: { Policy: JSON.stringify(b.policy) } };
        case "put-bucket-policy": {
            const miss = required(c, "bucket", "policy");
            if (miss) return miss;
            if (!b) return noBucket();
            const deny = c.need("s3:PutBucketPolicy", `arn:aws:s3:::${bn}`, rp);
            if (deny) return deny;
            const f = c.file("policy");
            if (f.error) return { ok: false, verb: op, lines: [err(f.error)], extra: {} };
            const p = parsePolicy(f.text!);
            if (p.error) return c.fail("MalformedPolicy", "Policies must be valid JSON and the first byte must be '{'");
            const isPublic = (Array.isArray(p.doc!.Statement) ? p.doc!.Statement : [p.doc!.Statement]).some((s) => s.Effect === "Allow" && (s.Principal === "*" || (s.Principal as any)?.AWS === "*"));
            if (isPublic && b.bpa.BlockPublicPolicy) return c.fail("AccessDenied", "User: " + arnOf(c.who.id) + " is not authorized to perform: s3:PutBucketPolicy on resource: \"arn:aws:s3:::" + b.name + "\" because public policies are blocked by the BlockPublicPolicy block public access setting.");
            b.policy = p.doc;
            c.log("PutBucketPolicy", [{ type: "AWS::S3::Bucket", name: b.name }]);
            return { data: undefined, lines: [] };
        }
        case "delete-bucket-policy":
            if (!b) return noBucket();
            b.policy = undefined;
            c.log("DeleteBucketPolicy", [{ type: "AWS::S3::Bucket", name: b.name }]);
            return { data: undefined, lines: [] };
        default:
            return s3apiExtra(c, op);
    }
}

// ---------- CloudTrail ----------
function cloudtrail(c: Ctx, op: string): R {
    const { a } = c;
    if (op === "lookup-events") {
        const deny = c.need("cloudtrail:LookupEvents", "*");
        if (deny) return deny;
        const attrs = (c.flags["lookup-attributes"] ?? []).map(shorthand);
        let list = a.trail.filter((e) => e.region === c.region || e.source === "iam.amazonaws.com" || e.source === "s3.amazonaws.com" || e.source === "sts.amazonaws.com");
        for (const at of attrs) {
            const v = at.AttributeValue;
            if (at.AttributeKey === "EventName") list = list.filter((e) => e.name === v);
            else if (at.AttributeKey === "Username") list = list.filter((e) => (e.identity.kind === "user" ? e.identity.name : e.identity.kind === "role" ? e.identity.session : "root") === v);
            else if (at.AttributeKey === "ResourceName") list = list.filter((e) => e.resources.some((r) => r.name === v));
            else if (at.AttributeKey === "EventSource") list = list.filter((e) => e.source === v);
            else if (at.AttributeKey === "ReadOnly") list = list.filter((e) => String(e.readOnly) === v);
        }
        list = [...list].sort((x, y) => y.time - x.time).slice(0, Number(c.one("max-results") ?? 50));
        const uname = (id: Identity) => (id.kind === "user" ? id.name : id.kind === "role" ? id.session : "root");
        return {
            data: {
                Events: list.map((e) => ({
                    EventId: e.id,
                    EventName: e.name,
                    ReadOnly: String(e.readOnly),
                    AccessKeyId: e.accessKey,
                    EventTime: iamTime(e.time),
                    EventSource: e.source,
                    Username: uname(e.identity),
                    Resources: e.resources.map((r) => ({ ResourceType: r.type, ResourceName: r.name })),
                    CloudTrailEvent: JSON.stringify({ eventVersion: "1.09", userIdentity: { type: e.identity.kind === "root" ? "Root" : e.identity.kind === "user" ? "IAMUser" : "AssumedRole", arn: arnOf(e.identity), accountId: ACCOUNT_ID, ...(e.identity.kind === "user" ? { userName: e.identity.name } : {}) }, eventTime: isoTime(e.time), eventSource: e.source, eventName: e.name, awsRegion: e.region, sourceIPAddress: e.ip, ...(e.error ? { errorCode: e.error } : {}), readOnly: e.readOnly }),
                })),
            },
            extra: { events: list.map((e) => ({ name: e.name, user: uname(e.identity), resources: e.resources.map((r) => r.name) })) },
        };
    }
    if (op === "describe-trails") return { data: { trailList: [] }, lines: [out('{\n    "trailList": []\n}'), info("(No trails yet. Event history still keeps 90 days of management events for free; a trail stores them longer, in an S3 bucket.)")] };
    return unknownOp(c, "cloudtrail", op);
}

// ---------- KMS ----------
const findKey = (a: AwsAccount, ref: string, region: string) => a.kms.find((k) => k.id === ref || k.arn === ref || k.aliases.includes(ref) || k.aliases.some((al) => ref === `arn:aws:kms:${region}:${ACCOUNT_ID}:${al}`));
function kms(c: Ctx, op: string): R {
    const { a, region } = c;
    const meta = (k: (typeof a.kms)[number]) => ({ AWSAccountId: ACCOUNT_ID, KeyId: k.id, Arn: k.arn, CreationDate: iamTime(k.created), Enabled: k.state === "Enabled", Description: k.description, KeyUsage: "ENCRYPT_DECRYPT", KeyState: k.state, Origin: "AWS_KMS", KeyManager: k.manager, CustomerMasterKeySpec: "SYMMETRIC_DEFAULT", KeySpec: "SYMMETRIC_DEFAULT", EncryptionAlgorithms: ["SYMMETRIC_DEFAULT"], MultiRegion: false });
    switch (op) {
        case "create-key": {
            const deny = c.need("kms:CreateKey", "*");
            if (deny) return deny;
            const id = a.uuid();
            const k = { id, arn: `arn:aws:kms:${region}:${ACCOUNT_ID}:key/${id}`, description: c.one("description") ?? "", manager: "CUSTOMER" as const, state: "Enabled" as const, created: a.now, aliases: [], rotation: false };
            a.kms.push(k);
            c.log("CreateKey", [{ type: "AWS::KMS::Key", name: k.arn }]);
            return { data: { KeyMetadata: meta(k) }, extra: { key: id } };
        }
        case "list-keys":
            return { data: { Keys: a.kms.map((k) => ({ KeyId: k.id, KeyArn: k.arn })) } };
        case "describe-key": {
            const k = findKey(a, c.one("key-id") ?? "", region);
            if (!k) return c.fail("NotFoundException", `Key '${c.one("key-id")}' does not exist`);
            return { data: { KeyMetadata: meta(k) } };
        }
        case "create-alias": {
            const miss = required(c, "alias-name", "target-key-id");
            if (miss) return miss;
            const al = c.one("alias-name")!;
            if (!al.startsWith("alias/") || al.startsWith("alias/aws/")) return c.fail("ValidationException", "Alias must start with the prefix \"alias/\". Please see https://docs.aws.amazon.com/kms/latest/developerguide/kms-alias.html");
            const k = findKey(a, c.one("target-key-id")!, region);
            if (!k) return c.fail("NotFoundException", `Key '${c.one("target-key-id")}' does not exist`);
            if (a.kms.some((x) => x.aliases.includes(al))) return c.fail("AlreadyExistsException", `An alias with the name ${al} already exists`);
            const deny = c.need("kms:CreateAlias", k.arn);
            if (deny) return deny;
            k.aliases.push(al);
            c.log("CreateAlias", [{ type: "AWS::KMS::Key", name: k.arn }]);
            return { data: undefined, lines: [], extra: { alias: al, key: k.id } };
        }
        case "list-aliases":
            return { data: { Aliases: a.kms.flatMap((k) => k.aliases.map((al) => ({ AliasName: al, AliasArn: `arn:aws:kms:${region}:${ACCOUNT_ID}:${al}`, TargetKeyId: k.id }))) } };
        case "enable-key-rotation":
        case "get-key-rotation-status": {
            const k = findKey(a, c.one("key-id") ?? "", region);
            if (!k) return c.fail("NotFoundException", `Key '${c.one("key-id")}' does not exist`);
            if (op === "enable-key-rotation") {
                k.rotation = true;
                c.log("EnableKeyRotation", [{ type: "AWS::KMS::Key", name: k.arn }]);
                return { data: undefined, lines: [] };
            }
            return { data: { KeyRotationEnabled: k.rotation, RotationPeriodInDays: 365 } };
        }
        case "schedule-key-deletion": {
            const k = findKey(a, c.one("key-id") ?? "", region);
            if (!k) return c.fail("NotFoundException", `Key '${c.one("key-id")}' does not exist`);
            const days = Number(c.one("pending-window-in-days") ?? 30);
            if (days < 7 || days > 30) return c.fail("ValidationException", "1 validation error detected: Value at 'pendingWindowInDays' failed to satisfy constraint: Member must have value between 7 and 30");
            if (k.manager === "AWS") return c.fail("AccessDeniedException", "You cannot delete an AWS managed key");
            k.state = "PendingDeletion";
            c.log("ScheduleKeyDeletion", [{ type: "AWS::KMS::Key", name: k.arn }]);
            return { data: { KeyId: k.arn, DeletionDate: iamTime(a.now + days * 86400), KeyState: "PendingDeletion", PendingWindowInDays: days } };
        }
        default:
            return unknownOp(c, "kms", op);
    }
}

// ---------- Secrets Manager ----------
function secretsmanager(c: Ctx, op: string): R {
    const { a, region } = c;
    const find = (id?: string) => a.secrets.find((s) => s.name === id || s.arn === id);
    switch (op) {
        case "create-secret": {
            const miss = required(c, "name");
            if (miss) return miss;
            const n = c.one("name")!;
            const deny = c.need("secretsmanager:CreateSecret", `arn:aws:secretsmanager:${region}:${ACCOUNT_ID}:secret:${n}-*`);
            if (deny) return deny;
            if (find(n)) return c.fail("ResourceExistsException", `The operation failed because the secret ${n} already exists.`);
            const s = { name: n, arn: `arn:aws:secretsmanager:${region}:${ACCOUNT_ID}:secret:${n}-${a.hex(6, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ")}`, value: c.file("secret-string").text ?? "", created: a.now, versions: 1, kmsKey: c.one("kms-key-id") ?? "alias/aws/secretsmanager", rotation: false };
            a.secrets.push(s);
            c.log("CreateSecret", [{ type: "AWS::SecretsManager::Secret", name: s.arn }]);
            return { data: { ARN: s.arn, Name: n, VersionId: a.uuid() }, extra: { secret: n } };
        }
        case "get-secret-value": {
            const s = find(c.one("secret-id"));
            const deny = c.need("secretsmanager:GetSecretValue", s?.arn ?? `arn:aws:secretsmanager:${region}:${ACCOUNT_ID}:secret:${c.one("secret-id")}`);
            if (deny) return deny;
            if (!s) return c.fail("ResourceNotFoundException", "Secrets Manager can't find the specified secret.");
            return { data: { ARN: s.arn, Name: s.name, VersionId: a.uuid(), SecretString: s.value, VersionStages: ["AWSCURRENT"], CreatedDate: iamTime(s.created) }, extra: { read: s.name } };
        }
        case "list-secrets":
            return { data: { SecretList: a.secrets.map((s) => ({ ARN: s.arn, Name: s.name, LastChangedDate: iamTime(s.created), RotationEnabled: s.rotation })) } };
        case "describe-secret": {
            const s = find(c.one("secret-id"));
            if (!s) return c.fail("ResourceNotFoundException", "Secrets Manager can't find the specified secret.");
            return { data: { ARN: s.arn, Name: s.name, KmsKeyId: s.kmsKey, RotationEnabled: s.rotation, CreatedDate: iamTime(s.created) } };
        }
        case "delete-secret": {
            const s = find(c.one("secret-id"));
            if (!s) return c.fail("ResourceNotFoundException", "Secrets Manager can't find the specified secret.");
            const days = Number(c.one("recovery-window-in-days") ?? 30);
            a.secrets = a.secrets.filter((x) => x !== s);
            c.log("DeleteSecret", [{ type: "AWS::SecretsManager::Secret", name: s.arn }]);
            return { data: { ARN: s.arn, Name: s.name, DeletionDate: iamTime(a.now + days * 86400) } };
        }
        default:
            return unknownOp(c, "secretsmanager", op);
    }
}

// ---------- GuardDuty ----------
function guardduty(c: Ctx, op: string): R {
    const { a } = c;
    const gd = a.guardduty;
    const needDetector = () => (c.one("detector-id") !== gd.detectorId || !gd.detectorId ? c.fail("BadRequestException", "The request is rejected because the input detectorId is not owned by the current account.") : undefined);
    switch (op) {
        case "create-detector": {
            const deny = c.need("guardduty:CreateDetector", "*");
            if (deny) return deny;
            if (gd.detectorId) return c.fail("BadRequestException", "The request is rejected because a detector already exists for the current account.");
            gd.detectorId = a.hex(32);
            gd.enabledAt = a.now;
            c.log("CreateDetector");
            return { data: { DetectorId: gd.detectorId }, extra: { detector: gd.detectorId } };
        }
        case "list-detectors":
            return { data: { DetectorIds: gd.detectorId ? [gd.detectorId] : [] } };
        case "list-findings": {
            const bad = needDetector();
            if (bad) return bad;
            return { data: { FindingIds: gd.findings.map((f) => f.id) }, lines: gd.findings.length ? undefined : [out('{\n    "FindingIds": []\n}'), info("(Nothing yet. GuardDuty needs a few minutes of CloudTrail, VPC Flow Log and DNS data. Try again shortly.)")], extra: { findings: gd.findings.length } };
        }
        case "get-findings": {
            const bad = needDetector();
            if (bad) return bad;
            const ids = c.flags["finding-ids"] ?? [];
            const list = gd.findings.filter((f) => ids.includes(f.id));
            return { data: { Findings: list.map((f) => ({ AccountId: ACCOUNT_ID, Id: f.id, Type: f.type, Severity: f.severity, Title: f.title, Description: f.description, Region: f.region, Resource: { ResourceType: f.resource.startsWith("i-") ? "Instance" : "AccessKey", ...(f.resource.startsWith("i-") ? { InstanceDetails: { InstanceId: f.resource } } : { AccessKeyDetails: { UserName: f.resource } }) }, CreatedAt: isoTime(f.created), UpdatedAt: isoTime(f.created) })) }, extra: { got: list.map((f) => f.type) } };
        }
        default:
            return unknownOp(c, "guardduty", op);
    }
}

// ---------- AWS Config ----------
export const CONFIG_RULES: Record<string, { description: string; check: (a: AwsAccount) => { id: string; type: string; compliant: boolean }[] }> = {
    "s3-bucket-public-read-prohibited": { description: "Checks that your S3 buckets do not allow public read access.", check: (a) => a.buckets.map((b) => ({ id: b.name, type: "AWS::S3::Bucket", compliant: !a.bucketPublic(b) })) },
    "root-account-mfa-enabled": { description: "Checks whether the root user of your AWS account requires multi-factor authentication for console sign-in.", check: (a) => [{ id: ACCOUNT_ID, type: "AWS::::Account", compliant: a.mfaActive({ kind: "root" }) }] },
    "iam-root-access-key-check": { description: "Checks whether the root user access key is available.", check: (a) => [{ id: ACCOUNT_ID, type: "AWS::::Account", compliant: !a.keys.some((k) => k.owner.kind === "root") }] },
    "s3-bucket-server-side-encryption-enabled": { description: "Checks if your S3 bucket has default encryption enabled.", check: (a) => a.buckets.map((b) => ({ id: b.name, type: "AWS::S3::Bucket", compliant: !!b.encryption.algorithm })) },
};
function configservice(c: Ctx, op: string): R {
    const { a } = c;
    const rules = a.config.rules;
    const status = (r: string) => (CONFIG_RULES[r].check(a).every((x) => x.compliant) ? "COMPLIANT" : "NON_COMPLIANT");
    switch (op) {
        case "describe-config-rules":
            return { data: { ConfigRules: rules.map((r) => ({ ConfigRuleName: r, ConfigRuleArn: `arn:aws:config:${c.region}:${ACCOUNT_ID}:config-rule/config-rule-${hashId(r).toLowerCase().slice(0, 6)}`, Description: CONFIG_RULES[r].description, Source: { Owner: "AWS", SourceIdentifier: r.toUpperCase().replace(/-/g, "_") }, ConfigRuleState: "ACTIVE" })) } };
        case "describe-compliance-by-config-rule": {
            const deny = c.need("config:DescribeComplianceByConfigRule", "*");
            if (deny) return deny;
            if (!a.config.recording) return { data: { ComplianceByConfigRules: [] }, lines: [out('{\n    "ComplianceByConfigRules": []\n}'), info("(AWS Config isn't recording in this Region yet.)")] };
            return { data: { ComplianceByConfigRules: rules.map((r) => ({ ConfigRuleName: r, Compliance: { ComplianceType: status(r), ...(status(r) === "NON_COMPLIANT" ? { ComplianceContributorCount: { CappedCount: CONFIG_RULES[r].check(a).filter((x) => !x.compliant).length, CapExceeded: false } } : {}) } })) }, extra: { compliance: Object.fromEntries(rules.map((r) => [r, status(r)])) } };
        }
        case "get-compliance-details-by-config-rule": {
            const miss = required(c, "config-rule-name");
            if (miss) return miss;
            const r = c.one("config-rule-name")!;
            if (!rules.includes(r)) return c.fail("NoSuchConfigRuleException", `The ConfigRule '${r}' provided in the request is invalid. Please check the configRule name.`);
            return { data: { EvaluationResults: CONFIG_RULES[r].check(a).map((x) => ({ EvaluationResultIdentifier: { EvaluationResultQualifier: { ConfigRuleName: r, ResourceType: x.type, ResourceId: x.id } }, ComplianceType: x.compliant ? "COMPLIANT" : "NON_COMPLIANT", ResultRecordedTime: iamTime(a.now) })) }, extra: { details: CONFIG_RULES[r].check(a) } };
        }
        default:
            return unknownOp(c, "configservice", op);
    }
}
