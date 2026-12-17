/* eslint-disable @typescript-eslint/no-explicit-any */
// Amazon CloudWatch: metrics, alarms (with SNS actions) and CloudWatch Logs for Lambda functions.

import type { AwsAccount } from "./account";
import { ACCOUNT_ID, regionInfo } from "./data";
import { hashId, iamTime, required, shorthand, unknownOp, type Ctx, type R } from "./cli";
import { publish } from "./services";
import type { Alarm } from "./mg-state";

const OPS: Record<string, [string, (v: number, t: number) => boolean]> = {
    GreaterThanThreshold: ["greater than", (v, t) => v > t],
    GreaterThanOrEqualToThreshold: ["greater than or equal to", (v, t) => v >= t],
    LessThanThreshold: ["less than", (v, t) => v < t],
    LessThanOrEqualToThreshold: ["less than or equal to", (v, t) => v <= t],
};
const STATS = ["Average", "Maximum", "Minimum", "Sum", "SampleCount"];
const statOf = (stat: string, vs: number[]) =>
    stat === "Maximum" ? Math.max(...vs) : stat === "Minimum" ? Math.min(...vs) : stat === "Sum" ? vs.reduce((s, v) => s + v, 0) : stat === "SampleCount" ? vs.length : vs.reduce((s, v) => s + v, 0) / vs.length;
/** 13/03/25 09:41:00, the way alarm reasons show times */
const shortTime = (t: number) => {
    const s = iamTime(t);
    return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(2, 4)} ${s.slice(11, 19)}`;
};
const one1 = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(+n.toFixed(4)));

/** Where an alarm's data comes from (only CPUUtilization is collected in this practice account) */
function samplesFor(a: AwsAccount, ns: string, metric: string, dims: Record<string, string>) {
    if (ns !== "AWS/EC2" || metric !== "CPUUtilization") return [];
    if (dims.AutoScalingGroupName) return a.mg.cpu[`asg:${dims.AutoScalingGroupName}`] ?? [];
    if (dims.InstanceId) return a.mg.cpu[`i:${dims.InstanceId}`] ?? [];
    return [];
}

function setState(a: AwsAccount, al: Alarm, next: Alarm["state"], reason: string) {
    if (al.state === next) return;
    const old = al.state;
    al.state = next;
    al.reason = reason;
    al.updated = a.now;
    al.history.unshift({ time: a.now, type: "StateUpdate", summary: `Alarm updated from ${old} to ${next}` });
    if (next !== "ALARM") return;
    for (const arn of al.actions) {
        const msg = JSON.stringify({ AlarmName: al.name, AlarmDescription: null, AWSAccountId: ACCOUNT_ID, NewStateValue: next, NewStateReason: reason, StateChangeTime: iamTime(a.now), Region: regionInfo(al.region)?.city, AlarmArn: al.arn, OldStateValue: old, Trigger: { MetricName: al.metric, Namespace: al.namespace, Statistic: al.stat.toUpperCase(), Period: al.period, EvaluationPeriods: al.evals, ComparisonOperator: al.op, Threshold: al.threshold } });
        const ok = arn.includes(":sns:") && publish(a, arn, msg, `ALARM: "${al.name}" in ${regionInfo(al.region)?.city}`) !== undefined;
        al.history.unshift({ time: a.now, type: "Action", summary: ok ? `Successfully executed action ${arn}` : `Failed to execute action ${arn}. Received error: "Resource not found"` });
    }
}

export function evalAlarms(a: AwsAccount) {
    for (const al of a.mg.alarms) {
        if (a.now - (a.memo[`alarmSet:${al.name}`] ?? -999) < al.period) continue; // a manual set-alarm-state holds for one period
        const samples = samplesFor(a, al.namespace, al.metric, al.dims);
        const points: { v: number; t: number }[] = [];
        for (let k = 0; k < al.evals; k++) {
            const end = a.now - k * al.period;
            const w = samples.filter((s) => s.t > end - al.period && s.t <= end);
            if (!w.length) break;
            points.push({ v: statOf(al.stat, w.map((s) => s.v)), t: end - al.period });
        }
        if (!points.length) {
            setState(a, al, "INSUFFICIENT_DATA", "Insufficient Data: 1 datapoint was unknown.");
            continue;
        }
        const [words, test] = OPS[al.op] ?? OPS.GreaterThanThreshold;
        const breach = points.length === al.evals && points.every((p) => test(p.v, al.threshold));
        const list = points.map((p) => `${one1(p.v)} (${shortTime(p.t)})`).join(", ");
        const n = points.length;
        setState(a, al, breach ? "ALARM" : "OK", breach ? `Threshold Crossed: ${n} datapoint${n > 1 ? "s" : ""} [${list}] ${n > 1 ? "were" : "was"} ${words} the threshold (${one1(al.threshold)}).` : `Threshold Crossed: ${n} datapoint${n > 1 ? "s" : ""} [${list}] ${n > 1 ? "were" : "was"} not ${words} the threshold (${one1(al.threshold)}).`);
    }
}

const dimsOf = (c: Ctx): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const d of c.flags.dimensions ?? []) {
        const s = shorthand(d);
        if (s.Name && s.Value) out[s.Name] = s.Value;
        else for (const [k, v] of Object.entries(s)) out[k] = v; // InstanceId=i-123 form
    }
    return out;
};
const dimsList = (d: Record<string, string>) => Object.entries(d).map(([Name, Value]) => ({ Name, Value }));
/** --start-time / --end-time as ISO dates; optional here (the last 10 minutes) */
const simTime = (s: string | undefined, dflt: number) => {
    if (!s) return dflt;
    const ms = Date.parse(s);
    return Number.isNaN(ms) ? dflt : Math.round((ms - Date.UTC(2025, 2, 3, 9, 0, 0)) / 1000);
};

export function cloudwatch(c: Ctx, op: string): R {
    const { a, region } = c;
    const m = a.mg;
    const alarmJson = (al: Alarm) => ({ AlarmName: al.name, AlarmArn: al.arn, AlarmActions: al.actions, StateValue: al.state, StateReason: al.reason, StateUpdatedTimestamp: iamTime(al.updated), MetricName: al.metric, Namespace: al.namespace, Statistic: al.stat, Dimensions: dimsList(al.dims), Period: al.period, EvaluationPeriods: al.evals, Threshold: al.threshold, ComparisonOperator: al.op, ActionsEnabled: true });
    switch (op) {
        case "list-metrics": {
            const ns = c.one("namespace");
            const name = c.one("metric-name");
            const list: any[] = [];
            for (const g of a.net.asgs.filter((x) => x.region === region)) for (const mn of ["CPUUtilization", "NetworkIn", "NetworkOut"]) list.push({ Namespace: "AWS/EC2", MetricName: mn, Dimensions: [{ Name: "AutoScalingGroupName", Value: g.name }] });
            for (const i of a.net.instances.filter((x) => x.region === region && x.state !== "terminated")) for (const mn of ["CPUUtilization", "StatusCheckFailed", "NetworkIn"]) list.push({ Namespace: "AWS/EC2", MetricName: mn, Dimensions: [{ Name: "InstanceId", Value: i.id }] });
            for (const l of a.net.lbs.filter((x) => x.region === region)) for (const mn of ["RequestCount", "TargetResponseTime", "HTTPCode_Target_5XX_Count"]) list.push({ Namespace: "AWS/ApplicationELB", MetricName: mn, Dimensions: [{ Name: "LoadBalancer", Value: l.arn.split(":loadbalancer/")[1] }] });
            for (const f of a.net.fns.filter((x) => x.region === region)) for (const mn of ["Invocations", "Errors", "Duration"]) list.push({ Namespace: "AWS/Lambda", MetricName: mn, Dimensions: [{ Name: "FunctionName", Value: f.name }] });
            for (const d of a.svc.dbs.filter((x) => x.region === region)) for (const mn of ["CPUUtilization", "DatabaseConnections", "FreeStorageSpace"]) list.push({ Namespace: "AWS/RDS", MetricName: mn, Dimensions: [{ Name: "DBInstanceIdentifier", Value: d.id }] });
            return { data: { Metrics: list.filter((x) => (!ns || x.Namespace === ns) && (!name || x.MetricName === name)) } };
        }
        case "get-metric-statistics": {
            const miss = required(c, "namespace", "metric-name");
            if (miss) return miss;
            const period = Number(c.one("period") ?? 60);
            const stats = (c.flags.statistics ?? ["Average"]).flatMap((s) => s.split(","));
            if (stats.some((s) => !STATS.includes(s))) return c.fail("InvalidParameterValue", `The parameter Statistics must be one of: ${STATS.join(", ")}`);
            const end = simTime(c.one("end-time"), a.now);
            const start = simTime(c.one("start-time"), end - 600);
            const samples = samplesFor(a, c.one("namespace")!, c.one("metric-name")!, dimsOf(c));
            const points: any[] = [];
            for (let t = start - (start % period); t < end; t += period) {
                const w = samples.filter((s) => s.t >= t && s.t < t + period).map((s) => s.v);
                if (!w.length) continue;
                const p: any = { Timestamp: iamTime(t), Unit: "Percent" };
                for (const s of stats) p[s] = +statOf(s, w).toFixed(2);
                points.push(p);
            }
            return { data: { Label: c.one("metric-name"), Datapoints: points }, extra: { datapoints: points.length } };
        }
        case "put-metric-alarm": {
            const miss = required(c, "alarm-name", "metric-name", "namespace", "period", "evaluation-periods", "threshold", "comparison-operator");
            if (miss) return miss;
            const opn = c.one("comparison-operator")!;
            if (!OPS[opn]) return c.fail("ValidationError", `1 validation error detected: Value '${opn}' at 'comparisonOperator' failed to satisfy constraint: Member must satisfy enum value set: [${Object.keys(OPS).join(", ")}]`);
            const stat = c.one("statistic") ?? "Average";
            if (!STATS.includes(stat)) return c.fail("ValidationError", `Value '${stat}' at 'statistic' failed to satisfy constraint: Member must satisfy enum value set: [${STATS.join(", ")}]`);
            const period = Number(c.one("period"));
            if (!(period === 10 || period === 30 || (period >= 60 && period % 60 === 0))) return c.fail("ValidationError", "The parameter Period must be 10, 30 or a multiple of 60.");
            const name = c.one("alarm-name")!;
            const actions = (c.flags["alarm-actions"] ?? []).flatMap((x) => x.split(" ")).filter(Boolean);
            const prev = m.alarms.find((x) => x.name === name && x.region === region);
            const al: Alarm = { name, arn: `arn:aws:cloudwatch:${region}:${ACCOUNT_ID}:alarm:${name}`, region, namespace: c.one("namespace")!, metric: c.one("metric-name")!, dims: dimsOf(c), stat, period, evals: Number(c.one("evaluation-periods")), threshold: Number(c.one("threshold")), op: opn, actions, state: "INSUFFICIENT_DATA", reason: "Unchecked: Initial alarm creation", updated: a.now, history: [{ time: a.now, type: "ConfigurationUpdate", summary: `Alarm "${name}" ${prev ? "updated" : "created"}` }, ...(prev?.history ?? [])] };
            m.alarms = [...m.alarms.filter((x) => x !== prev), al];
            c.log("PutMetricAlarm", [{ type: "AWS::CloudWatch::Alarm", name: al.arn }]);
            return { data: undefined, lines: [], extra: { alarm: name } };
        }
        case "describe-alarms": {
            const names = c.flags["alarm-names"];
            const st = c.one("state-value");
            const list = m.alarms.filter((x) => x.region === region && (!names || names.includes(x.name)) && (!st || x.state === st));
            return { data: { MetricAlarms: list.map(alarmJson), CompositeAlarms: [] }, extra: { alarms: list.map((x) => ({ name: x.name, state: x.state, actions: x.actions })) } };
        }
        case "describe-alarm-history": {
            const name = c.one("alarm-name");
            const items = m.alarms.filter((x) => x.region === region && (!name || x.name === name)).flatMap((x) => x.history.map((h) => ({ AlarmName: x.name, AlarmType: "MetricAlarm", Timestamp: iamTime(h.time), HistoryItemType: h.type, HistorySummary: h.summary })));
            return { data: { AlarmHistoryItems: items.slice(0, Number(c.one("max-records") ?? 100)) }, extra: { history: items.map((i) => i.HistorySummary) } };
        }
        case "set-alarm-state": {
            const miss = required(c, "alarm-name", "state-value", "state-reason");
            if (miss) return miss;
            const al = m.alarms.find((x) => x.name === c.one("alarm-name") && x.region === region);
            if (!al) return c.fail("ResourceNotFound", `Alarm ${c.one("alarm-name")} does not exist`);
            setState(a, al, c.one("state-value") as Alarm["state"], c.one("state-reason")!);
            a.memo[`alarmSet:${al.name}`] = a.now;
            return { data: undefined, lines: [] };
        }
        case "delete-alarms": {
            const names = c.flags["alarm-names"] ?? [];
            m.alarms = m.alarms.filter((x) => !(x.region === region && names.includes(x.name)));
            return { data: undefined, lines: [] };
        }
    }
    return unknownOp(c, "cloudwatch", op);
}

// ---------- CloudWatch Logs: Lambda writes START / END / REPORT for every invocation ----------
const RETENTION = [1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922, 3288, 3653];
const epochMs = (t: number) => Date.UTC(2025, 2, 3, 9, 0, 0) + t * 1000;
function lambdaLog(a: AwsAccount, fnName: string) {
    const f = a.net.fns.find((x) => x.name === fnName);
    if (!f || !f.invocations) return [];
    const stream = `${iamTime(f.created).slice(0, 10).replace(/-/g, "/")}/[$LATEST]${hashId(f.name + "stream").toLowerCase()}${hashId(f.arn).toLowerCase().slice(0, 15)}`;
    const ev: { t: number; stream: string; msg: string }[] = [];
    const last = (a.memo[`lastInvoke:${f.name}`] as number | undefined) ?? f.created + 30;
    for (let k = 0; k < f.invocations; k++) {
        const t = last - (f.invocations - 1 - k) * 15;
        const rid = hashId(`${f.name}-${k}`).toLowerCase();
        const req = `${rid.slice(0, 8)}-${rid.slice(8, 12)}-4${rid.slice(12, 15)}-a${rid.slice(13, 16)}-${(rid + rid).slice(2, 14)}`;
        if (k === 0) ev.push({ t, stream, msg: `INIT_START Runtime Version: ${f.runtime}.v24\tRuntime Version ARN: arn:aws:lambda:${f.region}::runtime:${hashId(f.runtime).toLowerCase()}` });
        ev.push({ t, stream, msg: `START RequestId: ${req} Version: $LATEST` });
        ev.push({ t, stream, msg: `END RequestId: ${req}` });
        ev.push({ t, stream, msg: `REPORT RequestId: ${req}\tDuration: ${(1.2 + (k % 5) * 0.31).toFixed(2)} ms\tBilled Duration: ${k === 0 ? 102 : 2} ms\tMemory Size: ${f.memory} MB\tMax Memory Used: 38 MB${k === 0 ? "\tInit Duration: 98.41 ms" : ""}` });
    }
    return ev;
}

export function logs(c: Ctx, op: string): R {
    const { a, region } = c;
    const groups = () => a.net.fns.filter((f) => f.region === region && f.invocations > 0).map((f) => ({ name: `/aws/lambda/${f.name}`, fn: f.name, created: f.created }));
    const group = (n?: string) => groups().find((g) => g.name === n);
    const notFound = () => c.fail("ResourceNotFoundException", "The specified log group does not exist.");
    switch (op) {
        case "describe-log-groups": {
            const prefix = c.one("log-group-name-prefix") ?? "";
            const list = groups().filter((g) => g.name.startsWith(prefix));
            return {
                data: { logGroups: list.map((g) => ({ logGroupName: g.name, creationTime: epochMs(g.created), ...(a.mg.logRetention[g.name] ? { retentionInDays: a.mg.logRetention[g.name] } : {}), metricFilterCount: 0, arn: `arn:aws:logs:${region}:${ACCOUNT_ID}:log-group:${g.name}:*`, storedBytes: 0, logGroupClass: "STANDARD", logGroupArn: `arn:aws:logs:${region}:${ACCOUNT_ID}:log-group:${g.name}` })) },
                extra: { groups: list.map((g) => ({ name: g.name, retention: a.mg.logRetention[g.name] })) },
            };
        }
        case "filter-log-events": {
            const miss = required(c, "log-group-name");
            if (miss) return miss;
            const g = group(c.one("log-group-name"));
            if (!g) return notFound();
            const pat = (c.one("filter-pattern") ?? "").replace(/^["']|["']$/g, "");
            const ev = lambdaLog(a, g.fn).filter((e) => !pat || e.msg.includes(pat));
            return { data: { events: ev.map((e, i) => ({ logStreamName: e.stream, timestamp: epochMs(e.t), message: e.msg + "\n", ingestionTime: epochMs(e.t) + 420, eventId: `${381044770 + i}${"0".repeat(47)}` })), searchedLogStreams: [] }, extra: { events: ev.length } };
        }
        case "tail": {
            const name = c.pos[0];
            if (!name) return { ok: false, verb: "logs tail", lines: [{ kind: "err", text: "aws: error: the following arguments are required: group_name" }], extra: {} };
            const g = group(name);
            if (!g) return notFound();
            const ev = lambdaLog(a, g.fn).slice(-40);
            return { data: undefined, lines: ev.map((e) => ({ kind: "out" as const, text: `${iamTime(e.t).replace("+00:00", ".000000+00:00")} ${e.stream} ${e.msg}` })), extra: { events: ev.length } };
        }
        case "put-retention-policy": {
            const miss = required(c, "log-group-name", "retention-in-days");
            if (miss) return miss;
            const g = group(c.one("log-group-name"));
            if (!g) return notFound();
            const d = Number(c.one("retention-in-days"));
            if (!RETENTION.includes(d)) return c.fail("InvalidParameterException", `1 validation error detected: Value '${c.one("retention-in-days")}' at 'retentionInDays' failed to satisfy constraint: Member must satisfy enum value set: [${RETENTION.join(", ")}]`);
            a.mg.logRetention[g.name] = d;
            c.log("PutRetentionPolicy", [{ type: "AWS::Logs::LogGroup", name: g.name }]);
            return { data: undefined, lines: [], extra: { retention: d } };
        }
        case "delete-retention-policy": {
            const g = group(c.one("log-group-name"));
            if (!g) return notFound();
            delete a.mg.logRetention[g.name];
            return { data: undefined, lines: [] };
        }
    }
    return unknownOp(c, "logs", op);
}
