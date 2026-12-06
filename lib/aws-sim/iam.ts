/* eslint-disable @typescript-eslint/no-explicit-any */
// IAM policy evaluation, the way AWS does it (simplified):
// 1. An explicit Deny in any policy wins.  2. Otherwise an Allow is needed.  3. Otherwise it's an implicit deny.
// The root user can do everything in its own account.

import { ACCOUNT_ID } from "./data";

export type Statement = { Sid?: string; Effect: "Allow" | "Deny"; Action?: string | string[]; NotAction?: string | string[]; Resource?: string | string[]; Principal?: any; Condition?: Record<string, Record<string, unknown>> };
export type PolicyDoc = { Version?: string; Statement: Statement | Statement[] };
export type ManagedPolicy = { name: string; arn: string; doc: PolicyDoc; awsManaged: boolean; description?: string; created: number };

const P = (name: string, statements: Statement[], description: string): ManagedPolicy => ({ name, arn: `arn:aws:iam::aws:policy/${name}`, doc: { Version: "2012-10-17", Statement: statements }, awsManaged: true, description, created: 0 });

/** A few AWS managed policies, with the same names and roughly the same permissions as the real ones */
export const AWS_MANAGED: ManagedPolicy[] = [
    P("AdministratorAccess", [{ Effect: "Allow", Action: "*", Resource: "*" }], "Provides full access to AWS services and resources."),
    P("PowerUserAccess", [{ Effect: "Allow", NotAction: ["iam:*", "organizations:*", "account:*"], Resource: "*" }, { Effect: "Allow", Action: ["iam:CreateServiceLinkedRole", "iam:ListRoles", "organizations:DescribeOrganization"], Resource: "*" }], "Full access except managing users, groups and permissions."),
    P("ReadOnlyAccess", [{ Effect: "Allow", Action: ["*:Describe*", "*:Get*", "*:List*", "*:Lookup*", "s3:Get*", "s3:List*"], Resource: "*" }], "Read-only access to AWS services and resources."),
    P("AmazonS3FullAccess", [{ Effect: "Allow", Action: ["s3:*", "s3-object-lambda:*"], Resource: "*" }], "Full access to all buckets."),
    P("AmazonS3ReadOnlyAccess", [{ Effect: "Allow", Action: ["s3:Get*", "s3:List*", "s3:Describe*"], Resource: "*" }], "Read-only access to all buckets."),
    P("IAMUserChangePassword", [{ Effect: "Allow", Action: ["iam:ChangePassword"], Resource: [`arn:aws:iam::*:user/\${aws:username}`] }, { Effect: "Allow", Action: ["iam:GetAccountPasswordPolicy"], Resource: "*" }], "Lets users change their own password."),
    P("SecurityAudit", [{ Effect: "Allow", Action: ["*:Describe*", "*:Get*", "*:List*", "cloudtrail:LookupEvents", "guardduty:Get*", "guardduty:List*", "config:Describe*", "config:Get*"], Resource: "*" }], "Read access to security configuration, for auditors."),
    { ...P("AWSLambdaBasicExecutionRole", [{ Effect: "Allow", Action: ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"], Resource: "*" }], "Lets a Lambda function write its logs to CloudWatch Logs."), arn: "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole" },
    P("AmazonEC2FullAccess", [{ Effect: "Allow", Action: ["ec2:*", "elasticloadbalancing:*", "autoscaling:*", "cloudwatch:*"], Resource: "*" }], "Full access to Amazon EC2."),
    P("AmazonEC2ReadOnlyAccess", [{ Effect: "Allow", Action: ["ec2:Describe*"], Resource: "*" }], "Read-only access to Amazon EC2."),
];

export type Identity =
    | { kind: "root" }
    | { kind: "user"; name: string }
    | { kind: "role"; name: string; session: string; via?: string };

export const arnOf = (id: Identity) => (id.kind === "root" ? `arn:aws:iam::${ACCOUNT_ID}:root` : id.kind === "user" ? `arn:aws:iam::${ACCOUNT_ID}:user/${id.name}` : `arn:aws:sts::${ACCOUNT_ID}:assumed-role/${id.name}/${id.session}`);

const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const stmts = (d: PolicyDoc) => (Array.isArray(d.Statement) ? d.Statement : [d.Statement]);
/** IAM wildcards: * any characters, ? one character. Actions are case-insensitive. */
export const wild = (pattern: string, value: string, ci = false) => {
    const re = new RegExp("^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", ci ? "i" : "");
    return re.test(value);
};

export type Ctx = { mfa: boolean; region: string; username?: string };

function conditionOk(c: Statement["Condition"], ctx: Ctx): boolean {
    if (!c) return true;
    for (const [op, kv] of Object.entries(c)) {
        for (const [key, want] of Object.entries(kv)) {
            const have = key === "aws:MultiFactorAuthPresent" ? String(ctx.mfa) : key === "aws:RequestedRegion" ? ctx.region : undefined;
            const wants = list(want as string | string[]).map(String);
            if (op === "Bool" || op === "StringEquals") {
                if (have === undefined || !wants.includes(have)) return false;
            } else if (op === "BoolIfExists") {
                if (have !== undefined && !wants.includes(have)) return false;
            } else if (op === "StringNotEquals") {
                if (have !== undefined && wants.includes(have)) return false;
            } else if (op === "StringLike") {
                if (have === undefined || !wants.some((w) => wild(w, have))) return false;
            }
        }
    }
    return true;
}

/** Does this statement cover the action on the resource? */
function matches(s: Statement, action: string, resource: string, ctx: Ctx): boolean {
    const acts = s.NotAction ? !list(s.NotAction).some((a) => wild(a, action, true)) : list(s.Action).some((a) => wild(a, action, true));
    if (!acts) return false;
    const res = list(s.Resource ?? "*").map((r) => r.replace("${aws:username}", ctx.username ?? ""));
    if (!res.some((r) => wild(r, resource))) return false;
    return conditionOk(s.Condition, ctx);
}

export type Decision = { allowed: boolean; reason: "root" | "allow" | "explicit-deny" | "implicit-deny"; by?: string };

/** Evaluate identity-based policies (and optionally a resource-based policy) for one request */
export function evaluate(policies: { name: string; doc: PolicyDoc }[], action: string, resource: string, ctx: Ctx, resourcePolicy?: { name: string; doc: PolicyDoc; principalArn: string }): Decision {
    const all = [...policies];
    let allow: string | undefined;
    for (const p of all) {
        for (const s of stmts(p.doc)) {
            if (!matches(s, action, resource, ctx)) continue;
            if (s.Effect === "Deny") return { allowed: false, reason: "explicit-deny", by: p.name };
            allow = allow ?? p.name;
        }
    }
    if (resourcePolicy) {
        for (const s of stmts(resourcePolicy.doc)) {
            const who = s.Principal === "*" || (typeof s.Principal === "object" && list(s.Principal?.AWS).some((a) => a === "*" || a === resourcePolicy.principalArn || a === `arn:aws:iam::${ACCOUNT_ID}:root`));
            if (!who || !matches(s, action, resource, ctx)) continue;
            if (s.Effect === "Deny") return { allowed: false, reason: "explicit-deny", by: resourcePolicy.name };
            allow = allow ?? resourcePolicy.name;
        }
    }
    return allow ? { allowed: true, reason: "allow", by: allow } : { allowed: false, reason: "implicit-deny" };
}

/** Parse and sanity-check a policy document the way IAM does when you create a policy */
export function parsePolicy(text: string): { doc?: PolicyDoc; error?: string } {
    let doc: any;
    try {
        doc = JSON.parse(text);
    } catch {
        return { error: "MalformedPolicyDocument: This policy contains invalid Json" };
    }
    if (!doc || typeof doc !== "object" || !doc.Statement) return { error: "MalformedPolicyDocument: Syntax errors in policy." };
    for (const s of stmts(doc)) {
        if (s.Effect !== "Allow" && s.Effect !== "Deny") return { error: `MalformedPolicyDocument: Policy statement must contain a valid Effect (Allow or Deny).` };
        if (!s.Action && !s.NotAction) return { error: "MalformedPolicyDocument: Policy statement must contain actions." };
    }
    return { doc };
}
