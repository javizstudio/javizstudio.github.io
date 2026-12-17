/* eslint-disable @typescript-eslint/no-explicit-any */
// Billing and support: Cost Explorer (with cost allocation tags), AWS Budgets, the AWS Price List API,
// and the AWS Support API (Trusted Advisor), which needs a Business, Enterprise On-Ramp or Enterprise plan.

import type { AwsAccount } from "./account";
import { ACCOUNT_ID, REGIONS, isoTime, regionInfo } from "./data";
import { INSTANCE_TYPES } from "./ec2";
import { iamTime, required, shorthand, unknownOp, type Ctx, type Out, type R } from "./cli";
import type { BillRow } from "./mg-state";

// ---------- what the account has cost ----------
const monthOf = (t: number) => isoTime(t).slice(0, 7);
const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
/** Days of the current month so far (the simulated clock starts on 3 March 2025) */
const elapsedDays = (a: AwsAccount) => Number(isoTime(a.now).slice(8, 10)) - 1 + (a.now % 86400) / 86400 + 0.375;
/** Every bill line: earlier months, plus this month's seeded lines and what the account really used */
export function billRows(a: AwsAccount): BillRow[] {
    const cur = monthOf(a.now);
    const live = Object.entries(a.costBy).map(([k, usd]) => ({ month: cur, service: k.split("|")[0], region: k.split("|")[1], usd }));
    return [...a.mg.bill, ...live];
}
export const monthToDate = (a: AwsAccount) => billRows(a).filter((r) => r.month === monthOf(a.now)).reduce((s, r) => s + r.usd, 0);
export const forecastMonth = (a: AwsAccount) => {
    const mtd = monthToDate(a);
    return (mtd / elapsedDays(a)) * daysIn(monthOf(a.now));
};
const amount = (n: number) => n.toFixed(10);

const usage = (c: Ctx, msg: string): Out => ({ ok: false, verb: c.opName, lines: [{ kind: "err", text: `aws: error: ${msg}` }], extra: {} });
const period = (c: Ctx): { start: string; end: string } | Out => {
    const p = shorthand(c.one("time-period") ?? "");
    if (!p.Start || !p.End) return usage(c, "the following arguments are required: --time-period (Start=2025-02-01,End=2025-03-01)");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.Start) || !/^\d{4}-\d{2}-\d{2}$/.test(p.End)) return c.fail("ValidationException", "Start and End must be dates like 2025-02-01");
    if (p.End <= p.Start) return c.fail("ValidationException", "Start date (and hour) should be before end date (and hour)");
    return { start: p.Start, end: p.End };
};

export function ce(c: Ctx, op: string): R {
    const { a } = c;
    const m = a.mg;
    switch (op) {
        case "get-cost-and-usage": {
            const per = period(c);
            if ("ok" in per) return per;
            const gran = c.one("granularity");
            if (!gran) return usage(c, "the following arguments are required: --granularity");
            if (!["MONTHLY", "DAILY"].includes(gran)) return c.fail("ValidationException", "Granularity must be MONTHLY or DAILY");
            const metrics = (c.flags.metrics ?? []).flatMap((x) => x.split(/[\s,]+/)).filter(Boolean);
            if (!metrics.length) return c.fail("ValidationException", "Metrics is required: --metrics UnblendedCost");
            const groups = (c.flags["group-by"] ?? []).map((g) => shorthand(g));
            if (groups.length > 2) return c.fail("ValidationException", "You can group by up to two dimensions or tags");
            for (const g of groups) if (g.Type === "DIMENSION" && !["SERVICE", "REGION", "LINKED_ACCOUNT", "USAGE_TYPE"].includes(g.Key)) return c.fail("ValidationException", `Dimension ${g.Key} is not allowed here. Try SERVICE, REGION or LINKED_ACCOUNT.`);
            const tagActive = (k: string) => m.costTags.some((t) => t.key === k && t.status === "Active");
            const keyOf = (r: BillRow, g: Record<string, string>) => {
                if (g.Type === "TAG") return `${g.Key}$${tagActive(g.Key) && r.month === monthOf(a.now) && g.Key === "Team" ? (r.team ?? "") : ""}`;
                if (g.Key === "SERVICE") return r.service;
                if (g.Key === "REGION") return r.region;
                if (g.Key === "LINKED_ACCOUNT") return ACCOUNT_ID;
                return `${(regionInfo(r.region)?.code ?? "").toUpperCase()}-${r.service.includes("Compute") ? "BoxUsage" : "Usage"}`;
            };
            const rows = billRows(a);
            const cur = monthOf(a.now);
            // Time buckets
            const buckets: { start: string; end: string; month: string; share: number; estimated: boolean }[] = [];
            const startMonth = per.start.slice(0, 7);
            for (let y = Number(startMonth.slice(0, 4)), mo = Number(startMonth.slice(5, 7)); ; ) {
                const month = `${y}-${String(mo).padStart(2, "0")}`;
                const first = `${month}-01`;
                if (first >= per.end || month > cur) break;
                const days = daysIn(month);
                const known = month === cur ? Math.floor(elapsedDays(a)) + 1 : days;
                if (gran === "MONTHLY") {
                    const s = per.start > first ? per.start : first;
                    const next = mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`;
                    const e = per.end < next ? per.end : next;
                    const dayS = Number(s.slice(8, 10)) - 1;
                    const dayE = e === next ? days : Number(e.slice(8, 10)) - 1;
                    const share = Math.max(0, Math.min(dayE, known) - dayS) / known;
                    buckets.push({ start: s, end: e, month, share, estimated: month === cur });
                } else {
                    for (let d = 1; d <= Math.min(days, known); d++) {
                        const day = `${month}-${String(d).padStart(2, "0")}`;
                        if (day < per.start || day >= per.end) continue;
                        const nd = d === days ? (mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`) : `${month}-${String(d + 1).padStart(2, "0")}`;
                        buckets.push({ start: day, end: nd, month, share: 1 / known, estimated: month === cur });
                    }
                }
                mo++;
                if (mo > 12) {
                    mo = 1;
                    y++;
                }
            }
            const metricObj = (n: number) => Object.fromEntries(metrics.map((k) => [k, { Amount: amount(k === "UsageQuantity" ? n * 9.3 : n), Unit: k === "UsageQuantity" ? "N/A" : "USD" }]));
            const results = buckets.map((b) => {
                const inB = rows.filter((r) => r.month === b.month);
                const base = { TimePeriod: { Start: b.start, End: b.end }, Estimated: b.estimated };
                if (!groups.length) return { ...base, Total: metricObj(inB.reduce((s, r) => s + r.usd, 0) * b.share), Groups: [] };
                const sums = new Map<string, number>();
                for (const r of inB) {
                    const k = groups.map((g) => keyOf(r, g)).join("\u0000");
                    sums.set(k, (sums.get(k) ?? 0) + r.usd * b.share);
                }
                return { ...base, Total: {}, Groups: [...sums.entries()].filter(([, v]) => v > 0.0000001).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ Keys: k.split("\u0000"), Metrics: metricObj(v) })) };
            });
            c.log("GetCostAndUsage", []);
            return { data: { GroupDefinitions: groups.map((g) => ({ Type: g.Type, Key: g.Key })), ResultsByTime: results, DimensionValueAttributes: [] }, extra: { groupBy: groups.map((g) => `${g.Type}:${g.Key}`), period: per, results } };
        }
        case "get-cost-forecast": {
            const per = period(c);
            if ("ok" in per) return per;
            const daily = forecastMonth(a) / daysIn(monthOf(a.now));
            const startT = Math.max(Date.parse(per.start), Date.UTC(2025, 2, 3, 9) + a.now * 1000);
            const days = Math.max(0, (Date.parse(per.end) - startT) / 86400000);
            return { data: { Total: { Amount: amount(daily * days), Unit: "USD" }, ForecastResultsByTime: [{ TimePeriod: { Start: per.start, End: per.end }, MeanValue: amount(daily * days) }] }, extra: { forecast: daily * days } };
        }
        case "list-cost-allocation-tags": {
            const st = c.one("status");
            const list = m.costTags.filter((t) => !st || t.status === st);
            return { data: { CostAllocationTags: list.map((t) => ({ TagKey: t.key, Type: t.type, Status: t.status, LastUpdatedDate: iamTime(t.updated), LastUsedDate: iamTime(a.now - 3600) })) }, extra: { tags: list.map((t) => ({ key: t.key, status: t.status })) } };
        }
        case "update-cost-allocation-tags-status": {
            const items = (c.flags["cost-allocation-tags-status"] ?? []).map((x) => shorthand(x));
            if (!items.length) return usage(c, "the following arguments are required: --cost-allocation-tags-status");
            const errors: any[] = [];
            for (const it of items) {
                const t = m.costTags.find((x) => x.key === it.TagKey);
                if (!t) errors.push({ TagKey: it.TagKey, Code: "TagKeysNotFoundException", Message: `Failed to update Cost Allocation Tag: ${it.TagKey}. The tag key isn't used on any resource in this account.` });
                else if (it.Status !== "Active" && it.Status !== "Inactive") errors.push({ TagKey: it.TagKey, Code: "ValidationException", Message: "Status must be Active or Inactive" });
                else {
                    t.status = it.Status;
                    t.updated = a.now;
                }
            }
            c.log("UpdateCostAllocationTagsStatus", []);
            return { data: { Errors: errors }, extra: { updated: items.map((i) => i.TagKey), errors: errors.length } };
        }
    }
    return unknownOp(c, "ce", op);
}

// ---------- Budgets ----------
const jsonArg = (c: Ctx, k: string): { v?: any; out?: Out } => {
    const f = c.file(k);
    if (f.error) return { out: usage(c, f.error.replace(/^aws: error: /, "")) };
    try {
        return { v: JSON.parse(f.text!) };
    } catch {
        return { out: { ok: false, verb: c.opName, lines: [{ kind: "err", text: `Error parsing parameter '--${k}': Invalid JSON` }], extra: {} } };
    }
};

export function budgets(c: Ctx, op: string): R {
    const { a } = c;
    const m = a.mg;
    if (c.one("account-id") !== ACCOUNT_ID) return c.one("account-id") ? c.fail("AccessDeniedException", `User: ${ACCOUNT_ID} is not authorized to perform: budgets:ViewBudget on resource: arn:aws:budgets::${c.one("account-id")}:budget/*`) : usage(c, "the following arguments are required: --account-id");
    const budgetJson = (b: (typeof m.budgets)[number]) => ({ BudgetName: b.name, BudgetLimit: { Amount: b.amount.toFixed(1), Unit: b.unit }, CostTypes: { IncludeTax: true, IncludeSubscription: true, UseBlended: false, IncludeRefund: false, IncludeCredit: false, IncludeUpfront: true, IncludeRecurring: true, IncludeOtherSubscription: true, IncludeSupport: true, IncludeDiscount: true, UseAmortized: false }, TimeUnit: b.timeUnit, TimePeriod: { Start: `${monthOf(b.created)}-01T00:00:00+00:00`, End: "2087-06-15T00:00:00+00:00" }, CalculatedSpend: { ActualSpend: { Amount: monthToDate(a).toFixed(2), Unit: "USD" }, ForecastedSpend: { Amount: forecastMonth(a).toFixed(2), Unit: "USD" } }, BudgetType: b.type, LastUpdatedTime: iamTime(a.now) });
    switch (op) {
        case "create-budget": {
            const { v, out } = jsonArg(c, "budget");
            if (out) return out;
            if (!v?.BudgetName || !v.BudgetLimit?.Amount || !v.TimeUnit || !v.BudgetType) return c.fail("InvalidParameterException", "BudgetName, BudgetLimit, TimeUnit and BudgetType are required.");
            if (m.budgets.some((b) => b.name === v.BudgetName)) return c.fail("DuplicateRecordException", `Error creating budget: ${v.BudgetName} - the budget already exists.`);
            let notes: any[] = [];
            if (c.one("notifications-with-subscribers")) {
                const n = jsonArg(c, "notifications-with-subscribers");
                if (n.out) return n.out;
                notes = Array.isArray(n.v) ? n.v : [];
                for (const x of notes) {
                    if (!["ACTUAL", "FORECASTED"].includes(x?.Notification?.NotificationType)) return c.fail("InvalidParameterException", "NotificationType must be ACTUAL or FORECASTED");
                    if (!x.Subscribers?.length) return c.fail("InvalidParameterException", "Each notification needs at least one subscriber");
                }
            }
            m.budgets.push({ name: v.BudgetName, amount: Number(v.BudgetLimit.Amount), unit: v.BudgetLimit.Unit ?? "USD", timeUnit: v.TimeUnit, type: v.BudgetType, created: a.now, notifications: notes.map((x) => ({ type: x.Notification.NotificationType, op: x.Notification.ComparisonOperator ?? "GREATER_THAN", threshold: Number(x.Notification.Threshold), thresholdType: x.Notification.ThresholdType ?? "PERCENTAGE", subscribers: x.Subscribers.map((s: any) => ({ type: s.SubscriptionType, address: s.Address })) })) });
            c.log("CreateBudget", [{ type: "AWS::Budgets::Budget", name: v.BudgetName }]);
            return { data: undefined, lines: [], extra: { budget: v.BudgetName } };
        }
        case "describe-budgets":
            return { data: { Budgets: m.budgets.map(budgetJson) }, extra: { budgets: m.budgets.map((b) => ({ name: b.name, limit: b.amount, actual: monthToDate(a), forecast: forecastMonth(a), notifications: b.notifications.length })) } };
        case "describe-budget": {
            const b = m.budgets.find((x) => x.name === c.one("budget-name"));
            if (!b) return c.fail("NotFoundException", `Unable to get budget: ${c.one("budget-name")} - the budget doesn't exist.`);
            return { data: { Budget: budgetJson(b) } };
        }
        case "describe-notifications-for-budget": {
            const b = m.budgets.find((x) => x.name === c.one("budget-name"));
            if (!b) return c.fail("NotFoundException", `Unable to get budget: ${c.one("budget-name")} - the budget doesn't exist.`);
            const spend = (n: (typeof b.notifications)[number]) => (n.type === "ACTUAL" ? monthToDate(a) : forecastMonth(a));
            return { data: { Notifications: b.notifications.map((n) => ({ NotificationType: n.type, ComparisonOperator: n.op, Threshold: n.threshold, ThresholdType: n.thresholdType, NotificationState: spend(n) > (n.thresholdType === "PERCENTAGE" ? (b.amount * n.threshold) / 100 : n.threshold) ? "ALARM" : "OK" })) } };
        }
    }
    return unknownOp(c, "budgets", op);
}

// ---------- the AWS Price List API ----------
const PRICING_REGIONS = ["us-east-1", "eu-central-1", "ap-south-1"];
const US_EAST_1: Record<string, number> = { "t3.micro": 0.0104, "t3.small": 0.0208, "t4g.small": 0.0168, "m7i.large": 0.1008, "m7g.large": 0.0816, "c7i.large": 0.08925, "c7g.xlarge": 0.145, "r7i.large": 0.1323, "i4i.large": 0.172, "p5.48xlarge": 98.32 };
const FACTOR: Record<string, number> = { "us-east-1": 1, "us-east-2": 1, "us-west-2": 1, "us-west-1": 1.18, "eu-west-1": 1.1, "eu-central-1": 1.15, "eu-west-2": 1.13, "ap-southeast-1": 1.27, "ap-southeast-2": 1.25, "ap-south-1": 1.08, "sa-east-1": 1.6, "ca-central-1": 1.1, "ap-northeast-2": 1.25 };
const LOCATIONS: Record<string, string> = { "us-east-1": "US East (N. Virginia)", "us-east-2": "US East (Ohio)", "us-west-1": "US West (N. California)", "us-west-2": "US West (Oregon)", "eu-west-1": "EU (Ireland)", "eu-central-1": "EU (Frankfurt)", "eu-west-2": "EU (London)", "sa-east-1": "South America (Sao Paulo)" };
const location = (r: string) => LOCATIONS[r] ?? `${regionInfo(r)?.geo ?? ""} (${regionInfo(r)?.city ?? r})`;
/** On-Demand Linux price per hour (Tokyo prices are the ones this practice account charges) */
export function onDemand(type: string, region: string) {
    if (region === "ap-northeast-1") return INSTANCE_TYPES[type]?.price;
    const base = US_EAST_1[type] ?? (INSTANCE_TYPES[type] ? INSTANCE_TYPES[type].price / 1.3 : undefined);
    return base === undefined ? undefined : +(base * (FACTOR[region] ?? 1.2)).toFixed(4);
}

export function pricing(c: Ctx, op: string): R {
    if (!PRICING_REGIONS.includes(c.region)) return { ok: false, verb: `pricing ${op}`, lines: [{ kind: "err", text: "" }, { kind: "err", text: `Could not connect to the endpoint URL: "https://api.pricing.${c.region}.amazonaws.com/"` }], extra: { endpoint: c.region } };
    if (op === "describe-services") return { data: { Services: [{ ServiceCode: "AmazonEC2", AttributeNames: ["instanceType", "regionCode", "location", "operatingSystem", "tenancy", "vcpu", "memory", "capacitystatus", "preInstalledSw"] }], FormatVersion: "aws_v1" } };
    if (op !== "get-products") return unknownOp(c, "pricing", op);
    const miss = required(c, "service-code");
    if (miss) return miss;
    if (c.one("service-code") !== "AmazonEC2") return { data: { FormatVersion: "aws_v1", PriceList: [] }, extra: {} };
    const f: Record<string, string> = {};
    for (const x of c.flags.filters ?? []) {
        const s = shorthand(x);
        if (s.Field) f[s.Field] = s.Value;
    }
    const os = f.operatingSystem ?? "Linux";
    if ((f.tenancy && f.tenancy !== "Shared") || (f.preInstalledSw && f.preInstalledSw !== "NA") || (f.capacitystatus && f.capacitystatus !== "Used") || !["Linux", "Windows"].includes(os)) return { data: { FormatVersion: "aws_v1", PriceList: [] }, extra: { products: [] } };
    const regions = REGIONS.map((r) => r.name).filter((r) => (!f.regionCode || f.regionCode === r) && (!f.location || f.location === location(r)));
    const types = Object.keys(INSTANCE_TYPES).filter((t) => !f.instanceType || f.instanceType === t);
    const found: { type: string; region: string; usd: number }[] = [];
    for (const r of regions) for (const t of types) {
        const p = onDemand(t, r);
        if (p !== undefined) found.push({ type: t, region: r, usd: +(p + (os === "Windows" ? 0.0092 * INSTANCE_TYPES[t].vcpu : 0)).toFixed(4) });
    }
    const max = Number(c.one("max-results") ?? 100);
    const list = found.slice(0, max).map((x) => {
        const sku = (x.type + x.region + os).split("").reduce((h, ch) => (Math.imul(h, 33) + ch.charCodeAt(0)) >>> 0, 5381).toString(36).toUpperCase().padStart(16, "X").slice(0, 16);
        const it = INSTANCE_TYPES[x.type];
        return JSON.stringify({ product: { productFamily: "Compute Instance", attributes: { instanceType: x.type, regionCode: x.region, location: location(x.region), operatingSystem: os, tenancy: "Shared", vcpu: String(it.vcpu), memory: `${it.mem} GiB`, capacitystatus: "Used", preInstalledSw: "NA", servicecode: "AmazonEC2" }, sku }, serviceCode: "AmazonEC2", terms: { OnDemand: { [`${sku}.JRTCKXETXF`]: { priceDimensions: { [`${sku}.JRTCKXETXF.6YS6EN2CT7`]: { unit: "Hrs", endRange: "Inf", description: `$${x.usd} per On Demand ${os} ${x.type} Instance Hour`, appliesTo: [], rateCode: `${sku}.JRTCKXETXF.6YS6EN2CT7`, beginRange: "0", pricePerUnit: { USD: x.usd.toFixed(10) } } }, sku, effectiveDate: "2025-03-01T00:00:00Z", offerTermCode: "JRTCKXETXF", termAttributes: {} } } }, version: "20250301000000", publicationDate: "2025-03-01T00:00:00Z" });
    });
    return { data: { FormatVersion: "aws_v1", PriceList: list }, extra: { products: found.slice(0, max) } };
}

// ---------- AWS Support (Trusted Advisor checks) ----------
const CHECKS = [
    { id: "Qch7DwouX1", name: "Low Utilization Amazon EC2 Instances", category: "cost_optimizing", description: "Checks the Amazon EC2 instances that were running at any time during the last 14 days and alerts you if the daily CPU utilization was 10% or less on 4 or more days.", metadata: ["Region/AZ", "Instance ID", "Instance Name", "Instance Type", "Estimated Monthly Savings", "Average CPU Utilization"] },
    { id: "HCP4007jGY", name: "Security Groups - Specific Ports Unrestricted", category: "security", description: "Checks security groups for rules that allow unrestricted access (0.0.0.0/0) to specific ports.", metadata: ["Region", "Security Group Name", "Security Group ID", "Protocol", "Status", "Ports"] },
    { id: "7DAFEmoDos", name: "MFA on Root Account", category: "security", description: "Checks the root account and warns if multi-factor authentication (MFA) is not enabled.", metadata: [] },
    { id: "Pfx0RwqBli", name: "Amazon S3 Bucket Permissions", category: "security", description: "Checks buckets in Amazon S3 that have open access permissions, or that allow access to any authenticated AWS user.", metadata: ["Region", "Bucket Name", "ACL Allows List", "Policy Allows Access", "Status"] },
    { id: "eW7HH0l7J9", name: "Service Limits", category: "service_limits", description: "Checks for usage that is more than 80% of the service limit.", metadata: ["Region", "Service", "Limit Name", "Limit Amount", "Current Usage", "Status"] },
];
const RISKY_PORTS = [20, 21, 22, 1433, 1434, 3306, 3389, 4333, 5432, 5500];

function checkResult(a: AwsAccount, id: string) {
    const flagged: { status: string; region?: string; resourceId: string; metadata: string[] }[] = [];
    let savings = 0;
    if (id === "Qch7DwouX1") {
        for (const i of a.net.instances.filter((x) => x.state === "running")) {
            const s = a.mg.cpu[`i:${i.id}`] ?? [];
            const avg = s.length ? s.reduce((n, x) => n + x.v, 0) / s.length : i.cpu;
            if (avg > 10) continue;
            const save = (INSTANCE_TYPES[i.type]?.price ?? 0.02) * 730;
            savings += save;
            flagged.push({ status: "warning", region: i.region, resourceId: i.id, metadata: [i.az, i.id, i.tags.Name ?? "", i.type, `$${save.toFixed(2)}`, `${avg.toFixed(1)}%`] });
        }
    } else if (id === "HCP4007jGY") {
        for (const g of a.net.sgs)
            for (const r of g.ingress)
                if (r.cidr === "0.0.0.0/0" && RISKY_PORTS.some((p) => p >= r.from && p <= r.to)) flagged.push({ status: "error", region: g.region, resourceId: g.id, metadata: [g.region, g.name, g.id, r.proto, "Red", r.from === r.to ? String(r.from) : `${r.from}-${r.to}`] });
    } else if (id === "7DAFEmoDos") {
        if (!a.mfaActive({ kind: "root" })) flagged.push({ status: "error", resourceId: ACCOUNT_ID, metadata: [] });
    } else if (id === "Pfx0RwqBli") {
        for (const b of a.buckets.filter((x) => a.bucketPublic(x))) flagged.push({ status: "error", region: b.region, resourceId: b.name, metadata: [b.region, b.name, b.publicAcl ? "Yes" : "No", b.policy ? "Yes" : "No", "Red"] });
    }
    const status = flagged.some((f) => f.status === "error") ? "error" : flagged.length ? "warning" : "ok";
    return { checkId: id, timestamp: isoTime(a.now), status, resourcesSummary: { resourcesProcessed: id === "Qch7DwouX1" ? a.net.instances.filter((x) => x.state === "running").length : 0, resourcesFlagged: flagged.length, resourcesIgnored: 0, resourcesSuppressed: 0 }, categorySpecificSummary: { costOptimizing: { estimatedMonthlySavings: +savings.toFixed(2), estimatedPercentMonthlySavings: 0 } }, flaggedResources: flagged.map((f) => ({ status: f.status, ...(f.region ? { region: f.region } : {}), resourceId: f.resourceId, isSuppressed: false, metadata: f.metadata })) };
}

export function support(c: Ctx, op: string): R {
    const { a } = c;
    if (c.region !== "us-east-1") return { ok: false, verb: `support ${op}`, lines: [{ kind: "err", text: "" }, { kind: "err", text: `Could not connect to the endpoint URL: "https://support.${c.region}.amazonaws.com/"` }], extra: { endpoint: c.region } };
    if (!["Business", "Enterprise On-Ramp", "Enterprise"].includes(a.mg.support)) return c.fail("SubscriptionRequiredException", "AWS Premium Support Subscription is required to use this service.", { plan: a.mg.support });
    const lang = () => (c.one("language") ? undefined : usage(c, "the following arguments are required: --language"));
    switch (op) {
        case "describe-trusted-advisor-checks": {
            const miss = lang();
            if (miss) return miss;
            return { data: { checks: CHECKS }, extra: { checks: CHECKS.map((x) => x.id) } };
        }
        case "describe-trusted-advisor-check-result": {
            const miss = required(c, "check-id") ?? lang();
            if (miss) return miss;
            if (!CHECKS.some((x) => x.id === c.one("check-id"))) return c.fail("InvalidParameterValueException", `Check Id ${c.one("check-id")} does not exist`);
            const r = checkResult(a, c.one("check-id")!);
            return { data: { result: r }, extra: { check: r.checkId, status: r.status, flagged: r.flaggedResources.map((f) => f.resourceId) } };
        }
        case "describe-trusted-advisor-check-summaries": {
            const ids = (c.flags["check-ids"] ?? []).flatMap((x) => x.split(/[\s,]+/)).filter(Boolean);
            return { data: { summaries: ids.map((id) => checkResult(a, id)).map((r) => ({ checkId: r.checkId, timestamp: r.timestamp, status: r.status, hasFlaggedResources: r.resourcesSummary.resourcesFlagged > 0, resourcesSummary: r.resourcesSummary, categorySpecificSummary: r.categorySpecificSummary })) } };
        }
        case "describe-severity-levels":
            return { data: { severityLevels: [{ code: "low", name: "Low" }, { code: "normal", name: "Normal" }, { code: "high", name: "High" }, { code: "urgent", name: "Urgent" }, ...(a.mg.support.startsWith("Enterprise") ? [{ code: "critical", name: "Critical" }] : [])] } };
    }
    return unknownOp(c, "support", op);
}
