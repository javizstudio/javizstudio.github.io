/* eslint-disable @typescript-eslint/no-explicit-any */
// AWS CloudFormation: templates (YAML or JSON) that create S3 buckets, SQS queues and SNS topics, as stacks.

import type { AwsAccount, Bucket } from "./account";
import { DEFAULT_BPA, TAKEN_BUCKETS } from "./account";
import { ACCOUNT_ID } from "./data";
import { iamTime, required, unknownOp, type Ctx, type R } from "./cli";
import type { Stack, StackResource } from "./mg-state";
import { lowerId } from "./mg-state";

// ---------- a small YAML reader (maps, lists, scalars, !Ref / !Sub / !GetAtt) ----------
type YLine = { ind: number; text: string; n: number };
class YamlError extends Error {}

function stripComment(s: string) {
    let q = "";
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (q) {
            if (ch === q) q = "";
        } else if (ch === '"' || ch === "'") q = ch;
        else if (ch === "#" && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
    }
    return s.trimEnd();
}
function scalar(raw: string): any {
    const v = raw.trim();
    const tag = /^!(Ref|Sub|GetAtt|Join)\s+(.*)$/.exec(v);
    if (tag) {
        const arg = scalar(tag[2]);
        if (tag[1] === "Ref") return { Ref: arg };
        if (tag[1] === "Sub") return { "Fn::Sub": arg };
        if (tag[1] === "GetAtt") return { "Fn::GetAtt": String(arg).split(".") };
        return { "Fn::Join": arg };
    }
    if (/^".*"$/.test(v)) return v.slice(1, -1).replace(/\\"/g, '"');
    if (/^'.*'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
    if (/^\[.*\]$/.test(v)) return v.slice(1, -1).split(",").map((x) => scalar(x)).filter((x) => x !== "");
    if (v === "true" || v === "false") return v === "true";
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    if (v === "" || v === "~" || v === "null") return null;
    return v;
}
function block(ls: YLine[], i: number, ind: number): [any, number] {
    if (ls[i].text.startsWith("- ") || ls[i].text === "-") {
        const list: any[] = [];
        while (i < ls.length && ls[i].ind === ind && (ls[i].text.startsWith("- ") || ls[i].text === "-")) {
            const item = ls[i].text.slice(2);
            if (/^[^"'\s][^:]*:(\s|$)/.test(item)) {
                // "- Key: value" starts a map indented under the dash
                ls[i] = { ind: ind + 2, text: item, n: ls[i].n };
                const [v, j] = block(ls, i, ind + 2);
                list.push(v);
                i = j;
            } else {
                list.push(scalar(item));
                i++;
            }
        }
        return [list, i];
    }
    const obj: Record<string, any> = {};
    while (i < ls.length && ls[i].ind === ind) {
        const l = ls[i];
        if (l.text.startsWith("- ")) throw new YamlError(`line ${l.n}`);
        const m = /^("[^"]+"|'[^']+'|[^:]+):(?:\s+(.*))?$/.exec(l.text);
        if (!m) throw new YamlError(`line ${l.n}`);
        const key = m[1].replace(/^["']|["']$/g, "").trim();
        i++;
        if (m[2] !== undefined && m[2] !== "") {
            obj[key] = scalar(m[2]);
        } else if (i < ls.length && (ls[i].ind > ind || (ls[i].ind === ind && ls[i].text.startsWith("- ")))) {
            const [v, j] = block(ls, i, ls[i].ind);
            obj[key] = v;
            i = j;
        } else obj[key] = null;
    }
    if (i < ls.length && ls[i].ind > ind) throw new YamlError(`line ${ls[i].n}`);
    return [obj, i];
}
export function parseTemplate(text: string): any {
    const t = text.trim();
    if (t.startsWith("{")) return JSON.parse(t);
    const ls: YLine[] = [];
    text.split("\n").forEach((raw, k) => {
        if (/\t/.test(raw.match(/^\s*/)![0])) throw new YamlError(`line ${k + 1}: tabs aren't allowed for indentation`);
        const s = stripComment(raw);
        if (!s.trim() || s.trim() === "---") return;
        ls.push({ ind: s.length - s.trimStart().length, text: s.trim(), n: k + 1 });
    });
    if (!ls.length) throw new YamlError("empty template");
    const [v, i] = block(ls, 0, ls[0].ind);
    if (i < ls.length) throw new YamlError(`line ${ls[i].n}`);
    return v;
}

// ---------- stacks ----------
const TYPES = ["AWS::S3::Bucket", "AWS::SQS::Queue", "AWS::SNS::Topic"];
const stackArn = (region: string, name: string, a: AwsAccount) => `arn:aws:cloudformation:${region}:${ACCOUNT_ID}:stack/${name}/${a.uuid()}`;

function resolve(v: any, ctx: { region: string; stack: string; params: Record<string, string>; phys: Record<string, string>; arns: Record<string, string> }): any {
    if (Array.isArray(v)) return v.map((x) => resolve(x, ctx));
    if (!v || typeof v !== "object") return v;
    const pseudo: Record<string, string> = { "AWS::Region": ctx.region, "AWS::AccountId": ACCOUNT_ID, "AWS::StackName": ctx.stack, "AWS::Partition": "aws", "AWS::URLSuffix": "amazonaws.com" };
    if ("Ref" in v) return pseudo[v.Ref] ?? ctx.params[v.Ref] ?? ctx.phys[v.Ref] ?? "";
    if ("Fn::Sub" in v) return String(v["Fn::Sub"]).replace(/\$\{([\w:]+)\}/g, (_, k) => pseudo[k] ?? ctx.params[k] ?? ctx.phys[k] ?? "");
    if ("Fn::GetAtt" in v) return ctx.arns[v["Fn::GetAtt"][0]] ?? "";
    if ("Fn::Join" in v) return (v["Fn::Join"][1] ?? []).map((x: any) => resolve(x, ctx)).join(v["Fn::Join"][0]);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x, ctx)]));
}

/** Does this physical resource exist? */
function exists(a: AwsAccount, type: string, physical: string, region: string) {
    if (type === "AWS::S3::Bucket") return !!a.bucket(physical);
    if (type === "AWS::SQS::Queue") return a.svc.queues.some((q) => q.url === physical && q.region === region);
    return a.svc.topics.some((t) => t.arn === physical);
}
function remove(a: AwsAccount, r: StackResource, region: string): string | undefined {
    if (r.type === "AWS::S3::Bucket") {
        const b = a.bucket(r.physical);
        if (b && Object.keys(b.objects).length) return "The bucket you tried to delete is not empty";
        a.buckets = a.buckets.filter((x) => x.name !== r.physical);
    } else if (r.type === "AWS::SQS::Queue") a.svc.queues = a.svc.queues.filter((q) => !(q.url === r.physical && q.region === region));
    else a.svc.topics = a.svc.topics.filter((t) => t.arn !== r.physical);
    return undefined;
}

type Plan = { ok: true; tpl: any; params: Record<string, string> } | { ok: false; out: ReturnType<Ctx["fail"]> };
function load(c: Ctx, body: string, overrides: Record<string, string>): Plan {
    let tpl: any;
    try {
        tpl = parseTemplate(body);
    } catch (e) {
        return { ok: false, out: c.fail("ValidationError", e instanceof YamlError ? `Template format error: YAML not well-formed. (${e.message})` : "Template format error: JSON not well-formed.") };
    }
    if (!tpl || typeof tpl !== "object" || !tpl.Resources || typeof tpl.Resources !== "object") return { ok: false, out: c.fail("ValidationError", "Template format error: At least one Resources member must be defined.") };
    const bad = Object.values(tpl.Resources).map((r: any) => r?.Type).filter((t) => !TYPES.includes(t));
    if (bad.length) return { ok: false, out: c.fail("ValidationError", `Template format error: Unrecognized resource types: [${bad.join(", ")}] (this practice account supports ${TYPES.join(", ")})`) };
    const params: Record<string, string> = {};
    for (const [k, p] of Object.entries((tpl.Parameters ?? {}) as Record<string, any>)) {
        const v = overrides[k] ?? (p?.Default !== undefined ? String(p.Default) : undefined);
        if (v === undefined) return { ok: false, out: c.fail("ValidationError", `Parameters: [${k}] must have values`) };
        if (p?.AllowedValues && !p.AllowedValues.map(String).includes(v)) return { ok: false, out: c.fail("ValidationError", `Parameter '${k}' must be one of AllowedValues`) };
        params[k] = v;
    }
    return { ok: true, tpl, params };
}

/** Create or update a stack in one go (deploy waits for it to finish) */
function apply(c: Ctx, name: string, body: string, plan: { tpl: any; params: Record<string, string> }, existing?: Stack): Stack {
    const { a, region } = c;
    const st: Stack = existing ?? { name, id: stackArn(region, name, a), region, status: "CREATE_IN_PROGRESS", created: a.now, template: body, params: plan.params, resources: [], outputs: [], events: [] };
    const updating = !!existing;
    const ev = (logical: string, type: string, status: string, reason?: string) => st.events.unshift({ time: a.now, logical, type, status, reason });
    st.status = updating ? "UPDATE_IN_PROGRESS" : "CREATE_IN_PROGRESS";
    ev(name, "AWS::CloudFormation::Stack", st.status, updating ? "User Initiated" : "User Initiated");
    const phys: Record<string, string> = Object.fromEntries(st.resources.map((r) => [r.logical, r.physical]));
    const arns: Record<string, string> = {};
    const made: StackResource[] = [];
    let failed: string | undefined;
    for (const [logical, spec] of Object.entries(plan.tpl.Resources as Record<string, any>)) {
        const ctx = { region, stack: name, params: plan.params, phys, arns };
        const props = resolve(spec.Properties ?? {}, ctx);
        const old = st.resources.find((r) => r.logical === logical);
        const verb = old ? "UPDATE" : "CREATE";
        ev(logical, spec.Type, `${verb}_IN_PROGRESS`);
        if (spec.Type === "AWS::S3::Bucket") {
            const bn = (props.BucketName as string | undefined) ?? old?.physical ?? `${name}-${logical.toLowerCase()}-${lowerId(a, 12)}`.slice(0, 63);
            if (old && old.physical !== bn) {
                failed = `${logical}: Requested update requires the creation of a new physical resource; hence creating one. (renaming a bucket isn't supported in this practice account)`;
            } else if (!old && (a.bucket(bn) || TAKEN_BUCKETS.includes(bn))) {
                failed = `${bn} already exists`;
            }
            if (failed) {
                ev(logical, spec.Type, `${verb}_FAILED`, failed);
                break;
            }
            const b: Bucket = a.bucket(bn) ?? { name: bn, region, created: a.now, objects: {}, bpa: { ...DEFAULT_BPA }, encryption: { algorithm: "AES256" }, tags: {} };
            if (!a.bucket(bn)) a.buckets.push(b);
            const vs = props.VersioningConfiguration?.Status;
            if (vs === "Enabled" || vs === "Suspended") {
                b.versioning = vs;
                b.versions = b.versions ?? {};
            }
            b.tags = { ...b.tags, "aws:cloudformation:stack-name": name, "aws:cloudformation:logical-id": logical };
            phys[logical] = bn;
            arns[logical] = `arn:aws:s3:::${bn}`;
        } else if (spec.Type === "AWS::SQS::Queue") {
            const qn = (props.QueueName as string | undefined) ?? old?.physical.split("/").pop() ?? `${name}-${logical}-${lowerId(a, 12).toUpperCase()}`;
            const url = `https://sqs.${region}.amazonaws.com/${ACCOUNT_ID}/${qn}`;
            if (!old && a.svc.queues.some((q) => q.url === url)) {
                failed = `Resource handler returned message: "${qn} already exists"`;
                ev(logical, spec.Type, "CREATE_FAILED", failed);
                break;
            }
            if (!a.svc.queues.some((q) => q.url === url)) a.svc.queues.push({ name: qn, region, url, arn: `arn:aws:sqs:${region}:${ACCOUNT_ID}:${qn}`, fifo: qn.endsWith(".fifo"), visibility: Number(props.VisibilityTimeout ?? 30), messages: [] });
            else a.svc.queues.find((q) => q.url === url)!.visibility = Number(props.VisibilityTimeout ?? 30);
            phys[logical] = url;
            arns[logical] = `arn:aws:sqs:${region}:${ACCOUNT_ID}:${qn}`;
        } else {
            const tn = (props.TopicName as string | undefined) ?? `${name}-${logical}-${lowerId(a, 12).toUpperCase()}`;
            const arn = `arn:aws:sns:${region}:${ACCOUNT_ID}:${tn}`;
            if (!a.svc.topics.some((t) => t.arn === arn)) a.svc.topics.push({ name: tn, arn, region, subs: [] });
            phys[logical] = arn;
            arns[logical] = arn;
        }
        ev(logical, spec.Type, `${verb}_COMPLETE`);
        made.push({ logical, type: spec.Type, physical: phys[logical], status: `${verb}_COMPLETE`, time: a.now });
    }
    if (failed) {
        // Roll back: remove what this attempt created
        for (const r of made.filter((x) => !st.resources.some((o) => o.logical === x.logical)).reverse()) {
            remove(a, r, region);
            ev(r.logical, r.type, "DELETE_COMPLETE");
        }
        st.status = updating ? "UPDATE_ROLLBACK_COMPLETE" : "ROLLBACK_COMPLETE";
        ev(name, "AWS::CloudFormation::Stack", st.status);
        if (!updating) st.resources = [];
        return st;
    }
    // Resources taken out of the template are deleted
    for (const r of st.resources.filter((x) => !(x.logical in plan.tpl.Resources))) {
        remove(a, r, region);
        ev(r.logical, r.type, "DELETE_COMPLETE");
    }
    st.resources = made;
    st.template = body;
    st.params = plan.params;
    st.description = plan.tpl.Description;
    st.outputs = Object.entries((plan.tpl.Outputs ?? {}) as Record<string, any>).map(([key, o]) => ({ key, value: String(resolve(o?.Value, { region, stack: name, params: plan.params, phys, arns })), description: o?.Description }));
    st.status = updating ? "UPDATE_COMPLETE" : "CREATE_COMPLETE";
    if (updating) st.updated = a.now;
    ev(name, "AWS::CloudFormation::Stack", st.status);
    return st;
}

export function cloudformation(c: Ctx, op: string): R {
    const { a, region } = c;
    const m = a.mg;
    const find = (n?: string) => m.stacks.find((s) => s.region === region && (s.name === n || s.id === n) && s.status !== "DELETE_COMPLETE");
    const notFound = (n?: string) => c.fail("ValidationError", `Stack with id ${n} does not exist`);
    const stackJson = (s: Stack) => ({ StackId: s.id, StackName: s.name, ...(s.description ? { Description: s.description } : {}), Parameters: Object.entries(s.params).map(([ParameterKey, ParameterValue]) => ({ ParameterKey, ParameterValue })), CreationTime: iamTime(s.created), ...(s.updated ? { LastUpdatedTime: iamTime(s.updated) } : {}), RollbackConfiguration: {}, StackStatus: s.status, DisableRollback: false, NotificationARNs: [], Outputs: s.outputs.map((o) => ({ OutputKey: o.key, OutputValue: o.value, ...(o.description ? { Description: o.description } : {}) })), Tags: [], EnableTerminationProtection: false, DriftInformation: { StackDriftStatus: "NOT_CHECKED" } });
    const overrides = () => Object.fromEntries((c.flags["parameter-overrides"] ?? []).map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]));
    switch (op) {
        case "deploy": {
            const miss = required(c, "template-file", "stack-name");
            if (miss) return miss;
            const path = c.one("template-file")!.replace(/^\.\//, "");
            const body = a.files[path];
            if (body === undefined) return { ok: false, verb: "cloudformation deploy", lines: [{ kind: "err", text: `Invalid template path ${c.one("template-file")}` }], extra: {} };
            const deny = c.need("cloudformation:CreateChangeSet", `arn:aws:cloudformation:${region}:${ACCOUNT_ID}:stack/${c.one("stack-name")}/*`);
            if (deny) return deny;
            const plan = load(c, body, overrides());
            if (!plan.ok) return plan.out;
            const name = c.one("stack-name")!;
            const ex = find(name);
            if (ex?.status === "ROLLBACK_COMPLETE") return c.fail("ValidationError", `Stack:${ex.id} is in ROLLBACK_COMPLETE state and can not be updated.`);
            if (ex && ex.template === body && JSON.stringify(ex.params) === JSON.stringify(plan.params)) return { data: undefined, lines: [{ kind: "out", text: "" }, { kind: "out", text: "Waiting for changeset to be created.." }, { kind: "out", text: "" }, { kind: "out", text: `No changes to deploy. Stack ${name} is up to date` }], extra: { stack: name, status: ex.status } };
            const st = apply(c, name, body, plan, ex);
            if (!ex) m.stacks.push(st);
            c.log(ex ? "UpdateStack" : "CreateStack", [{ type: "AWS::CloudFormation::Stack", name: st.id }]);
            const ok = st.status.endsWith("_COMPLETE") && !st.status.includes("ROLLBACK");
            const lines = ["", "Waiting for changeset to be created..", "Waiting for stack create/update to complete", ...(ok ? [`Successfully created/updated stack - ${name}`] : ["", "Failed to create/update the stack. Run the following command", "to fetch the list of events leading up to the failure", `aws cloudformation describe-stack-events --stack-name ${name}`])];
            return { data: undefined, lines: lines.map((t, i) => ({ kind: !ok && i > 3 ? ("err" as const) : ("out" as const), text: t })), extra: { stack: name, status: st.status, region } };
        }
        case "create-stack": {
            const miss = required(c, "stack-name", "template-body");
            if (miss) return miss;
            const f = c.file("template-body");
            if (f.error) return { ok: false, verb: "cloudformation create-stack", lines: [{ kind: "err", text: f.error }], extra: {} };
            const name = c.one("stack-name")!;
            if (find(name)) return c.fail("AlreadyExistsException", `Stack [${name}] already exists`);
            const params = Object.fromEntries((c.flags.parameters ?? []).map((p) => /ParameterKey=([^,]+),ParameterValue=(.*)/.exec(p)).filter(Boolean).map((x) => [x![1], x![2]]));
            const plan = load(c, f.text!, params);
            if (!plan.ok) return plan.out;
            const st = apply(c, name, f.text!, plan);
            m.stacks.push(st);
            c.log("CreateStack", [{ type: "AWS::CloudFormation::Stack", name: st.id }]);
            return { data: { StackId: st.id }, extra: { stack: name, status: st.status, region } };
        }
        case "validate-template": {
            const f = c.file("template-body");
            if (f.error) return { ok: false, verb: "cloudformation validate-template", lines: [{ kind: "err", text: f.error }], extra: {} };
            const plan = load(c, f.text!, {});
            if (!plan.ok && !/must have values/.test(plan.out.lines.map((l) => l.text).join(""))) return plan.out;
            const tpl = parseTemplate(f.text!);
            return { data: { Parameters: Object.entries((tpl.Parameters ?? {}) as Record<string, any>).map(([k, p]) => ({ ParameterKey: k, ...(p?.Default !== undefined ? { DefaultValue: String(p.Default) } : {}), NoEcho: false, ...(p?.Description ? { Description: p.Description } : {}) })), ...(tpl.Description ? { Description: tpl.Description } : {}) } };
        }
        case "describe-stacks": {
            const n = c.one("stack-name");
            if (n && !find(n)) return notFound(n);
            const list = m.stacks.filter((s) => s.region === region && s.status !== "DELETE_COMPLETE" && (!n || s.name === n || s.id === n));
            return { data: { Stacks: list.map(stackJson) }, extra: { stacks: list.map((s) => ({ name: s.name, status: s.status })) } };
        }
        case "list-stacks": {
            const list = m.stacks.filter((s) => s.region === region);
            return { data: { StackSummaries: list.map((s) => ({ StackId: s.id, StackName: s.name, CreationTime: iamTime(s.created), StackStatus: s.status, DriftInformation: { StackDriftStatus: "NOT_CHECKED" } })) } };
        }
        case "describe-stack-resources": {
            const n = c.one("stack-name");
            const s = find(n);
            if (!s) return notFound(n);
            return { data: { StackResources: s.resources.map((r) => ({ StackName: s.name, StackId: s.id, LogicalResourceId: r.logical, PhysicalResourceId: r.physical, ResourceType: r.type, Timestamp: iamTime(r.time), ResourceStatus: r.status, DriftInformation: { StackResourceDriftStatus: "NOT_CHECKED" } })) }, extra: { stack: s.name, resources: s.resources.map((r) => r.physical) } };
        }
        case "describe-stack-events": {
            const n = c.one("stack-name");
            const s = m.stacks.find((x) => x.region === region && (x.name === n || x.id === n));
            if (!s) return notFound(n);
            return { data: { StackEvents: s.events.map((e) => ({ StackId: s.id, EventId: `${e.logical}-CREATE-${e.time}`, StackName: s.name, LogicalResourceId: e.logical, ResourceType: e.type, Timestamp: iamTime(e.time), ResourceStatus: e.status, ...(e.reason ? { ResourceStatusReason: e.reason } : {}) })) } };
        }
        case "delete-stack": {
            const n = c.one("stack-name");
            const s = find(n);
            if (!s) return { data: undefined, lines: [] }; // deleting a stack that isn't there is not an error
            let problem: string | undefined;
            for (const r of [...s.resources].reverse()) {
                if (!exists(a, r.type, r.physical, region)) continue;
                const why = remove(a, r, region);
                if (why) {
                    problem = why;
                    s.events.unshift({ time: a.now, logical: r.logical, type: r.type, status: "DELETE_FAILED", reason: why });
                }
            }
            s.status = problem ? "DELETE_FAILED" : "DELETE_COMPLETE";
            if (!problem) s.resources = [];
            s.events.unshift({ time: a.now, logical: s.name, type: "AWS::CloudFormation::Stack", status: s.status });
            c.log("DeleteStack", [{ type: "AWS::CloudFormation::Stack", name: s.id }]);
            return { data: undefined, lines: [], extra: { stack: s.name, status: s.status } };
        }
    }
    return unknownOp(c, "cloudformation", op);
}
