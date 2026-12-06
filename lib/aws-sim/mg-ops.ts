// AWS Systems Manager Run Command, and AWS Organizations with service control policies (SCPs).

import type { AwsAccount } from "./account";
import { ACCOUNT_ID } from "./data";
import type { Instance } from "./ec2";
import { iamTime, required, shorthand, unknownOp, type Ctx, type R } from "./cli";
import { lowerId, type Org, type SsmCommand } from "./mg-state";

// ---------- Systems Manager ----------
/** Instances from Amazon's AMIs have the SSM Agent; in this practice account they also have a role that lets it connect */
const managed = (a: AwsAccount, region: string) => a.net.instances.filter((i) => i.region === region && i.state === "running");
const hostName = (i: Instance) => `ip-${i.privateIp.replace(/\./g, "-")}.${i.region}.compute.internal`;

/** What a shell command prints on an Amazon Linux 2023 web server */
function runOn(i: Instance, cmds: string[], now: number): { output: string; code: number } {
    const out: string[] = [];
    for (const raw of cmds) {
        const cmd = raw.trim();
        if (!cmd) continue;
        if (/^(sudo )?(dnf|yum)( -y)? (upgrade|update)( -y)?/.test(cmd)) {
            out.push("Last metadata expiration check: 0:12:44 ago on Thu Mar 13 09:02:11 2025.", "Dependencies resolved.", "================================================================================", " Package          Arch     Version                      Repository        Size", "================================================================================", "Upgrading:", " openssl-libs     x86_64   1:3.2.2-1.amzn2023.0.2       amazonlinux      2.3 M", " nginx            x86_64   1:1.26.3-1.amzn2023.0.1      amazonlinux       33 k", "", "Transaction Summary", "================================================================================", "Upgrade  2 Packages", "", "Upgraded:", "  nginx-1:1.26.3-1.amzn2023.0.1.x86_64   openssl-libs-1:3.2.2-1.amzn2023.0.2.x86_64", "", "Complete!");
        } else if (cmd === "uptime") out.push(` ${iamTime(now).slice(11, 19)} up ${Math.max(1, Math.round((now - i.launched) / 60))} min,  0 users,  load average: 0.00, 0.01, 0.00`);
        else if (cmd === "hostname") out.push(hostName(i));
        else if (/^cat \/etc\/os-release/.test(cmd)) out.push('NAME="Amazon Linux"', 'VERSION="2023"', 'ID="amzn"', 'PRETTY_NAME="Amazon Linux 2023.6.20250303"');
        else if (/^systemctl is-active nginx/.test(cmd)) out.push("active");
        else if (/^curl -s(?:S)? (http:\/\/)?localhost/.test(cmd)) out.push(`<h1>Hello from ${i.tags.Name ?? i.id}</h1>`);
        else if (/^echo /.test(cmd)) out.push(cmd.slice(5).replace(/^["']|["']$/g, ""));
        else if (/^(whoami|id -un)$/.test(cmd)) out.push("root");
        else if (/^df -h/.test(cmd)) out.push("Filesystem      Size  Used Avail Use% Mounted on", "/dev/nvme0n1p1  8.0G  1.9G  6.1G  24% /");
        else {
            out.push(`/var/lib/amazon/ssm/${i.id}/document/orchestration/script/_script.sh: line 1: ${cmd.split(" ")[0]}: command not found`, "failed to run commands: exit status 127");
            return { output: out.join("\n"), code: 127 };
        }
    }
    return { output: out.join("\n"), code: 0 };
}

function parseCommands(raw: string | undefined): string[] | undefined {
    if (!raw) return undefined;
    const t = raw.trim();
    try {
        if (t.startsWith("{")) return [JSON.parse(t).commands].flat();
    } catch {
        return undefined;
    }
    const m = /^commands=([\s\S]*)$/.exec(t);
    if (!m) return undefined;
    const v = m[1].trim();
    if (v.startsWith("[")) {
        try {
            return JSON.parse(v);
        } catch {
            return v.slice(1, -1).split(",").map((x) => x.trim().replace(/^["']|["']$/g, ""));
        }
    }
    return [v.replace(/^["']|["']$/g, "")];
}

export function ssm(c: Ctx, op: string): R {
    const { a, region } = c;
    const m = a.mg;
    const cmdJson = (x: SsmCommand) => ({ CommandId: x.id, DocumentName: x.doc, DocumentVersion: "$DEFAULT", Comment: x.comment ?? "", Parameters: { commands: x.commands }, InstanceIds: x.targets.length ? [] : x.runs.map((r) => r.instanceId), Targets: x.targets, RequestedDateTime: iamTime(x.requested), Status: x.runs.every((r) => r.status === "Success") ? "Success" : x.runs.some((r) => r.status === "Pending" || r.status === "InProgress") ? "InProgress" : "Failed", TargetCount: x.runs.length, CompletedCount: x.runs.filter((r) => r.status === "Success" || r.status === "Failed").length, ErrorCount: x.runs.filter((r) => r.status === "Failed").length, TimeoutSeconds: 3600 });
    switch (op) {
        case "describe-instance-information": {
            const list = managed(a, region);
            return { data: { InstanceInformationList: list.map((i) => ({ InstanceId: i.id, PingStatus: "Online", LastPingDateTime: iamTime(a.now), AgentVersion: "3.3.1611.0", IsLatestVersion: true, PlatformType: "Linux", PlatformName: "Amazon Linux", PlatformVersion: "2023", ResourceType: "EC2Instance", IPAddress: i.privateIp, ComputerName: hostName(i), SourceId: i.id, SourceType: "AWS::EC2::Instance" })) }, extra: { managed: list.map((i) => i.id) } };
        }
        case "send-command": {
            const miss = required(c, "document-name");
            if (miss) return miss;
            const doc = c.one("document-name")!;
            if (doc !== "AWS-RunShellScript") return c.fail("InvalidDocument", `Document ${doc} does not exist in your account (this practice account has AWS-RunShellScript)`);
            const cmds = parseCommands((c.flags.parameters ?? []).join(" "));
            if (!cmds?.length) return c.fail("InvalidParameters", 'The commands parameter is required: --parameters \'commands=["uptime"]\'');
            const targets = (c.flags.targets ?? []).map((t) => shorthand(t)).map((t) => ({ Key: t.Key, Values: (t.Values ?? "").split(",").filter(Boolean) }));
            const ids = c.flags["instance-ids"] ?? [];
            let list = managed(a, region);
            if (ids.length) list = list.filter((i) => ids.includes(i.id));
            else if (targets.length) {
                list = list.filter((i) => targets.every((t) => (t.Key === "InstanceIds" ? t.Values.includes(i.id) : t.Key.startsWith("tag:") ? t.Values.includes(i.tags[t.Key.slice(4)] ?? "") : false)));
            } else return c.fail("ValidationException", "Specify --instance-ids or --targets.");
            if (!list.length) return c.fail("InvalidInstanceId", "Instances not in a valid state for account");
            const x: SsmCommand = { id: a.uuid(), region, doc, commands: cmds, comment: c.one("comment"), requested: a.now, targets, runs: list.map((i) => ({ instanceId: i.id, name: i.tags.Name ?? "", status: "Pending", ...runOn(i, cmds, a.now) })) };
            m.commands.push(x);
            c.log("SendCommand", list.map((i) => ({ type: "AWS::EC2::Instance", name: i.id })));
            return { data: { Command: { ...cmdJson(x), Status: "Pending" } }, extra: { command: x.id, targets: list.length } };
        }
        case "list-commands": {
            const id = c.one("command-id");
            return { data: { Commands: m.commands.filter((x) => x.region === region && (!id || x.id === id)).map(cmdJson) } };
        }
        case "list-command-invocations": {
            const id = c.one("command-id");
            const x = m.commands.find((y) => y.id === id && y.region === region);
            if (id && !x) return c.fail("InvalidCommandId", "");
            const details = c.one("details") === "true";
            const list = (x ? [x] : m.commands.filter((y) => y.region === region)).flatMap((y) => y.runs.map((r) => ({ y, r })));
            return {
                data: { CommandInvocations: list.map(({ y, r }) => ({ CommandId: y.id, InstanceId: r.instanceId, InstanceName: hostName(a.net.instances.find((i) => i.id === r.instanceId)!), Comment: y.comment ?? "", DocumentName: y.doc, RequestedDateTime: iamTime(y.requested), Status: r.status, StatusDetails: r.status, ...(details ? { CommandPlugins: [{ Name: "aws:runShellScript", Status: r.status, ResponseCode: r.status === "Success" || r.status === "Failed" ? r.code : -1, Output: r.status === "Success" || r.status === "Failed" ? r.output : "" }] } : {}) })) },
                extra: { invocations: list.map(({ r }) => ({ id: r.instanceId, status: r.status })), details },
            };
        }
        case "get-command-invocation": {
            const miss = required(c, "command-id", "instance-id");
            if (miss) return miss;
            const r = m.commands.find((y) => y.id === c.one("command-id"))?.runs.find((z) => z.instanceId === c.one("instance-id"));
            if (!r) return c.fail("InvocationDoesNotExist", "");
            const done = r.status === "Success" || r.status === "Failed";
            return { data: { CommandId: c.one("command-id"), InstanceId: r.instanceId, Status: r.status, StatusDetails: r.status, ResponseCode: done ? r.code : -1, StandardOutputContent: done ? r.output : "", StandardErrorContent: "" } };
        }
    }
    return unknownOp(c, "ssm", op);
}

// ---------- Organizations ----------
const FULL_ACCESS = { id: "p-FullAWSAccess", name: "FullAWSAccess", description: "Allows access to every operation", content: JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] }), type: "SERVICE_CONTROL_POLICY", awsManaged: true, targets: [] as string[] };

export function organizations(c: Ctx, op: string): R {
    const { a } = c;
    const m = a.mg;
    const org = m.org;
    const no = () => c.fail("AWSOrganizationsNotInUseException", "Your account is not a member of an organization.");
    const orgArn = (o: Org) => `arn:aws:organizations::${ACCOUNT_ID}:organization/${o.id}`;
    const accountArn = (o: Org, id: string) => `arn:aws:organizations::${ACCOUNT_ID}:account/${o.id}/${id}`;
    const rootJson = (o: Org) => ({ Id: o.rootId, Arn: `arn:aws:organizations::${ACCOUNT_ID}:root/${o.id}/${o.rootId}`, Name: "Root", PolicyTypes: o.scpEnabled ? [{ Type: "SERVICE_CONTROL_POLICY", Status: "ENABLED" }] : [] });
    const ouArn = (o: Org, id: string) => `arn:aws:organizations::${ACCOUNT_ID}:ou/${o.id}/${id}`;
    const parentOk = (o: Org, id: string) => id === o.rootId || o.ous.some((u) => u.id === id);
    const targetOk = (o: Org, id: string) => parentOk(o, id) || o.accounts.some((x) => x.id === id);
    const policySummary = (p: Org["policies"][number], o: Org) => ({ Id: p.id, Arn: p.awsManaged ? `arn:aws:organizations::aws:policy/service_control_policy/${p.id}` : `arn:aws:organizations::${ACCOUNT_ID}:policy/${o.id}/service_control_policy/${p.id}`, Name: p.name, Description: p.description, Type: p.type, AwsManaged: p.awsManaged });
    const accountJson = (o: Org, x: Org["accounts"][number]) => ({ Id: x.id, Arn: accountArn(o, x.id), Email: x.email, Name: x.name, Status: "ACTIVE", JoinedMethod: x.method, JoinedTimestamp: iamTime(x.joined) });
    if (op === "create-organization") {
        const deny = c.need("organizations:CreateOrganization", "*");
        if (deny) return deny;
        if (org) return c.fail("AlreadyInOrganizationException", "The AWS account is already a member of an organization.");
        const o: Org = { id: `o-${lowerId(a, 10)}`, rootId: `r-${lowerId(a, 4)}`, created: a.now, scpEnabled: false, accounts: [], requests: [], ous: [], policies: [] };
        o.accounts.push({ id: ACCOUNT_ID, name: "captain-inc", email: "captain@example.com", joined: a.now, method: "INVITED", parent: o.rootId });
        m.org = o;
        c.log("CreateOrganization", [{ type: "AWS::Organizations::Organization", name: o.id }]);
        return { data: { Organization: { Id: o.id, Arn: orgArn(o), FeatureSet: (c.one("feature-set") ?? "ALL"), MasterAccountArn: accountArn(o, ACCOUNT_ID), MasterAccountId: ACCOUNT_ID, MasterAccountEmail: "captain@example.com", AvailablePolicyTypes: [] } }, extra: { org: o.id } };
    }
    if (!org) return no();
    const deny = c.need(`organizations:${c.opName}`, "*");
    if (deny) return deny;
    switch (op) {
        case "describe-organization":
            return { data: { Organization: { Id: org.id, Arn: orgArn(org), FeatureSet: "ALL", MasterAccountArn: accountArn(org, ACCOUNT_ID), MasterAccountId: ACCOUNT_ID, MasterAccountEmail: "captain@example.com", AvailablePolicyTypes: org.scpEnabled ? [{ Type: "SERVICE_CONTROL_POLICY", Status: "ENABLED" }] : [] } } };
        case "list-roots":
            return { data: { Roots: [rootJson(org)] }, extra: { root: org.rootId } };
        case "create-account": {
            const miss = required(c, "email", "account-name");
            if (miss) return miss;
            const email = c.one("email")!;
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return c.fail("ConstraintViolationException", "You specified an invalid email address.");
            if (org.accounts.some((x) => x.email === email) || org.requests.some((r) => r.email === email)) return c.fail("DuplicateAccountException", "That email address is already associated with an AWS account.");
            const r = { id: `car-${lowerId(a, 32)}`, name: c.one("account-name")!, email, state: "IN_PROGRESS" as const, requested: a.now, accountId: String(100000000000 + Math.floor(a.rng() * 899999999999)) };
            org.requests.push(r);
            c.log("CreateAccount", [{ type: "AWS::Organizations::Account", name: r.name }]);
            return { data: { CreateAccountStatus: { Id: r.id, AccountName: r.name, State: r.state, RequestedTimestamp: iamTime(r.requested) } }, extra: { request: r.id } };
        }
        case "describe-create-account-status": {
            const r = org.requests.find((x) => x.id === c.one("create-account-request-id"));
            if (!r) return c.fail("CreateAccountStatusNotFoundException", "We can't find a create account request with the CreateAccountRequestId that you specified.");
            return { data: { CreateAccountStatus: { Id: r.id, AccountName: r.name, State: r.state, RequestedTimestamp: iamTime(r.requested), ...(r.state === "SUCCEEDED" ? { CompletedTimestamp: iamTime(r.requested + 8), AccountId: r.accountId } : {}) } }, extra: { state: r.state } };
        }
        case "list-accounts":
            return { data: { Accounts: org.accounts.map((x) => accountJson(org, x)) }, extra: { accounts: org.accounts.map((x) => x.name) } };
        case "create-organizational-unit": {
            const miss = required(c, "parent-id", "name");
            if (miss) return miss;
            if (!parentOk(org, c.one("parent-id")!)) return c.fail("ParentNotFoundException", "We can't find a root or OU with the ParentId that you specified.");
            if (org.ous.some((u) => u.parent === c.one("parent-id") && u.name === c.one("name"))) return c.fail("DuplicateOrganizationalUnitException", "An OU with the same name already exists.");
            const u = { id: `ou-${org.rootId.slice(2)}-${lowerId(a, 8)}`, name: c.one("name")!, parent: c.one("parent-id")! };
            org.ous.push(u);
            c.log("CreateOrganizationalUnit", [{ type: "AWS::Organizations::OrganizationalUnit", name: u.id }]);
            return { data: { OrganizationalUnit: { Id: u.id, Arn: ouArn(org, u.id), Name: u.name } }, extra: { ou: u.id } };
        }
        case "list-organizational-units-for-parent": {
            const p = c.one("parent-id");
            return { data: { OrganizationalUnits: org.ous.filter((u) => u.parent === p).map((u) => ({ Id: u.id, Arn: ouArn(org, u.id), Name: u.name })) } };
        }
        case "list-accounts-for-parent": {
            const p = c.one("parent-id");
            return { data: { Accounts: org.accounts.filter((x) => x.parent === p).map((x) => accountJson(org, x)) } };
        }
        case "move-account": {
            const miss = required(c, "account-id", "source-parent-id", "destination-parent-id");
            if (miss) return miss;
            const x = org.accounts.find((y) => y.id === c.one("account-id"));
            if (!x) return c.fail("AccountNotFoundException", "You specified an account that doesn't exist.");
            if (x.parent !== c.one("source-parent-id")) return c.fail("SourceParentNotFoundException", "You specified a source parent that doesn't exist.");
            if (!parentOk(org, c.one("destination-parent-id")!)) return c.fail("DestinationParentNotFoundException", "You specified a destination parent that doesn't exist.");
            x.parent = c.one("destination-parent-id")!;
            c.log("MoveAccount", [{ type: "AWS::Organizations::Account", name: x.id }]);
            return { data: undefined, lines: [], extra: { moved: x.id, to: x.parent } };
        }
        case "enable-policy-type": {
            const miss = required(c, "root-id", "policy-type");
            if (miss) return miss;
            if (c.one("root-id") !== org.rootId) return c.fail("RootNotFoundException", "You specified a root that doesn't exist.");
            if (c.one("policy-type") !== "SERVICE_CONTROL_POLICY") return c.fail("InvalidInputException", "This practice account supports SERVICE_CONTROL_POLICY.");
            if (org.scpEnabled) return c.fail("PolicyTypeAlreadyEnabledException", "The specified policy type is already enabled.");
            org.scpEnabled = true;
            // FullAWSAccess is attached everywhere, so nothing changes until you attach a deny
            org.policies.unshift({ ...FULL_ACCESS, targets: [org.rootId, ...org.ous.map((u) => u.id), ...org.accounts.map((x) => x.id)] });
            c.log("EnablePolicyType", [{ type: "AWS::Organizations::Root", name: org.rootId }]);
            return { data: { Root: rootJson(org) } };
        }
        case "create-policy": {
            const miss = required(c, "content", "name", "type");
            if (miss) return miss;
            if (c.one("type") !== "SERVICE_CONTROL_POLICY") return c.fail("InvalidInputException", "This practice account supports SERVICE_CONTROL_POLICY.");
            const f = c.file("content");
            if (f.error) return { ok: false, verb: "organizations create-policy", lines: [{ kind: "err", text: f.error }], extra: {} };
            try {
                JSON.parse(f.text!);
            } catch {
                return c.fail("MalformedPolicyDocumentException", "The provided policy document doesn't meet the requirements of the specified policy type.");
            }
            const p = { id: `p-${lowerId(a, 8)}`, name: c.one("name")!, description: c.one("description") ?? "", content: f.text!, type: "SERVICE_CONTROL_POLICY", awsManaged: false, targets: [] as string[] };
            org.policies.push(p);
            c.log("CreatePolicy", [{ type: "AWS::Organizations::Policy", name: p.id }]);
            return { data: { Policy: { PolicySummary: policySummary(p, org), Content: p.content } }, extra: { policy: p.id } };
        }
        case "list-policies": {
            if (c.one("filter") !== "SERVICE_CONTROL_POLICY") return { ok: false, verb: "organizations list-policies", lines: [{ kind: "err", text: "aws: error: the following arguments are required: --filter" }], extra: {} };
            return { data: { Policies: org.policies.map((p) => policySummary(p, org)) } };
        }
        case "attach-policy": {
            const miss = required(c, "policy-id", "target-id");
            if (miss) return miss;
            if (!org.scpEnabled) return c.fail("PolicyTypeNotEnabledException", "This operation can be performed only for enabled policy types.");
            const p = org.policies.find((x) => x.id === c.one("policy-id"));
            if (!p) return c.fail("PolicyNotFoundException", "We can't find a policy with the PolicyId that you specified.");
            if (!targetOk(org, c.one("target-id")!)) return c.fail("TargetNotFoundException", "We can't find a root, OU, account, or email that you specified.");
            if (p.targets.includes(c.one("target-id")!)) return c.fail("DuplicatePolicyAttachmentException", "A policy with the same name is already attached.");
            p.targets.push(c.one("target-id")!);
            c.log("AttachPolicy", [{ type: "AWS::Organizations::Policy", name: p.id }]);
            return { data: undefined, lines: [], extra: { attached: p.id, target: c.one("target-id") } };
        }
        case "list-policies-for-target": {
            const miss = required(c, "target-id", "filter");
            if (miss) return miss;
            const t = c.one("target-id")!;
            const list = org.policies.filter((p) => p.targets.includes(t));
            return { data: { Policies: list.map((p) => policySummary(p, org)) }, extra: { target: t, policies: list.map((p) => p.name) } };
        }
        case "list-targets-for-policy": {
            const p = org.policies.find((x) => x.id === c.one("policy-id"));
            if (!p) return c.fail("PolicyNotFoundException", "We can't find a policy with the PolicyId that you specified.");
            return { data: { Targets: p.targets.map((t) => ({ TargetId: t, Type: t.startsWith("r-") ? "ROOT" : t.startsWith("ou-") ? "ORGANIZATIONAL_UNIT" : "ACCOUNT", Name: t.startsWith("r-") ? "Root" : (org.ous.find((u) => u.id === t)?.name ?? org.accounts.find((x) => x.id === t)?.name ?? t) })) } };
        }
        case "describe-policy": {
            const p = org.policies.find((x) => x.id === c.one("policy-id"));
            if (!p) return c.fail("PolicyNotFoundException", "We can't find a policy with the PolicyId that you specified.");
            return { data: { Policy: { PolicySummary: policySummary(p, org), Content: p.content } } };
        }
    }
    return unknownOp(c, "organizations", op);
}
