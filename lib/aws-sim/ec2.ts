/* eslint-disable @typescript-eslint/no-explicit-any */
// EC2, VPC networking, load balancers, Auto Scaling and Lambda: the state, and how packets get (or don't get) through.

import { azsOf } from "./data";

export type Rule = { proto: string; from: number; to: number; cidr?: string; sg?: string; description?: string };
export type Vpc = { id: string; region: string; cidr: string; isDefault: boolean; tags: Record<string, string> };
export type Subnet = { id: string; vpcId: string; region: string; cidr: string; az: string; mapPublicIp: boolean; isDefault: boolean; tags: Record<string, string> };
export type Igw = { id: string; region: string; vpcId?: string; tags: Record<string, string> };
export type Route = { dest: string; target: string };
export type RouteTable = { id: string; vpcId: string; region: string; main: boolean; routes: Route[]; subnets: string[]; tags: Record<string, string> };
export type Nat = { id: string; subnetId: string; vpcId: string; region: string; state: "pending" | "available" | "deleting" | "deleted"; publicIp: string; created: number };
export type SecurityGroup = { id: string; name: string; description: string; vpcId: string; region: string; ingress: Rule[]; egress: Rule[]; tags: Record<string, string> };
export type NaclEntry = { num: number; egress: boolean; action: "allow" | "deny"; proto: string; from: number; to: number; cidr: string };
export type Nacl = { id: string; vpcId: string; region: string; isDefault: boolean; entries: NaclEntry[]; subnets: string[] };
export type Volume = { id: string; region: string; az: string; size: number; type: string; state: "creating" | "available" | "in-use" | "deleted"; attachedTo?: string; device?: string; deleteOnTermination: boolean; created: number };
export type Instance = {
    id: string;
    region: string;
    type: string;
    ami: string;
    state: "pending" | "running" | "stopping" | "stopped" | "shutting-down" | "terminated";
    changedAt: number;
    launched: number;
    subnetId: string;
    vpcId: string;
    az: string;
    privateIp: string;
    publicIp?: string;
    sgIds: string[];
    keyName?: string;
    userData?: string;
    /** A web server started by the user data, on this port */
    web?: number;
    /** The web server process died (instance still running) */
    webDown?: boolean;
    profile?: string;
    market: "on-demand" | "spot";
    stateReason?: { code: string; message: string };
    tags: Record<string, string>;
    volumes: string[];
    asg?: string;
    /** Average CPU in percent, from the load generator */
    cpu: number;
};
export type TargetGroup = { arn: string; name: string; region: string; vpcId: string; port: number; protocol: string; path: string; targets: { id: string; registered: number }[] };
export type LoadBalancer = { arn: string; name: string; region: string; dns: string; scheme: string; subnets: string[]; sgIds: string[]; vpcId: string; state: "provisioning" | "active"; created: number; listeners: { arn: string; port: number; protocol: string; tg: string }[]; rr: number };
export type LaunchTemplate = { id: string; name: string; region: string; versions: any[] };
export type Asg = { name: string; region: string; lt: string; min: number; max: number; desired: number; subnets: string[]; tgArns: string[]; healthType: "EC2" | "ELB"; grace: number; activities: { id: string; time: number; description: string; cause: string; status: string }[]; policies: { name: string; target: number; metric: string }[]; lastScale: number; created: number };
export type LambdaFn = { name: string; arn: string; region: string; runtime: string; handler: string; role: string; code: Record<string, string>; memory: number; timeout: number; created: number; invocations: number };
export type Experiment = { id: string; template: string; state: "initiating" | "running" | "completed"; started: number; az: string; duration: number };

export type NetState = {
    vpcs: Vpc[];
    subnets: Subnet[];
    igws: Igw[];
    routeTables: RouteTable[];
    nats: Nat[];
    sgs: SecurityGroup[];
    nacls: Nacl[];
    instances: Instance[];
    volumes: Volume[];
    keyPairs: { name: string; id: string; region: string; fingerprint: string }[];
    eips: { allocationId: string; publicIp: string; region: string; associated?: string }[];
    tgs: TargetGroup[];
    lbs: LoadBalancer[];
    lts: LaunchTemplate[];
    asgs: Asg[];
    fns: LambdaFn[];
    insightPaths: { id: string; source: string; destination: string; protocol: string; port?: number; region: string }[];
    analyses: { id: string; pathId: string; started: number; result?: { found: boolean; explanations: { code: string; detail: string }[] } }[];
    fisTemplates: { id: string; description: string; az: string; region: string; duration: number }[];
    experiments: Experiment[];
    /** Load from a load generator (hey): requests per second until a time */
    load?: { rps: number; until: number; url: string };
    /** Availability Zones that are down right now (FIS power interruption) */
    downAzs: Record<string, number>;
};
export const newNet = (): NetState => ({ vpcs: [], subnets: [], igws: [], routeTables: [], nats: [], sgs: [], nacls: [], instances: [], volumes: [], keyPairs: [], eips: [], tgs: [], lbs: [], lts: [], asgs: [], fns: [], insightPaths: [], analyses: [], fisTemplates: [], experiments: [], downAzs: {} });

/** Where your laptop is on the internet */
export const MY_IP = "203.0.113.24";

// ---------- Instance types and prices (On-Demand, Linux, ap-northeast-1, approximate USD per hour) ----------
export const INSTANCE_TYPES: Record<string, { family: string; vcpu: number; mem: number; arch: string; price: number; note: string }> = {
    "t3.micro": { family: "General purpose (burstable)", vcpu: 2, mem: 1, arch: "x86_64", price: 0.0136, note: "Free Tier eligible in many Regions" },
    "t3.small": { family: "General purpose (burstable)", vcpu: 2, mem: 2, arch: "x86_64", price: 0.0272, note: "" },
    "t4g.small": { family: "General purpose (burstable, Graviton)", vcpu: 2, mem: 2, arch: "arm64", price: 0.0216, note: "" },
    "m7i.large": { family: "General purpose", vcpu: 2, mem: 8, arch: "x86_64", price: 0.1294, note: "balanced CPU and memory" },
    "m7g.large": { family: "General purpose (Graviton)", vcpu: 2, mem: 8, arch: "arm64", price: 0.1061, note: "" },
    "c7i.large": { family: "Compute optimized", vcpu: 2, mem: 4, arch: "x86_64", price: 0.1121, note: "batch, gaming, encoding" },
    "c7g.xlarge": { family: "Compute optimized (Graviton)", vcpu: 4, mem: 8, arch: "arm64", price: 0.1848, note: "" },
    "r7i.large": { family: "Memory optimized", vcpu: 2, mem: 16, arch: "x86_64", price: 0.1638, note: "in-memory databases, caches" },
    "i4i.large": { family: "Storage optimized", vcpu: 2, mem: 16, arch: "x86_64", price: 0.2118, note: "fast local NVMe storage" },
    "p5.48xlarge": { family: "Accelerated computing (GPU)", vcpu: 192, mem: 2048, arch: "x86_64", price: 98.32, note: "machine learning training" },
};
export const AMIS: { id: string; name: string; description: string; platform: string; arch: string; owner: string }[] = [
    { id: "ami-0d52744d6551d851e", name: "al2023-ami-2023.6.20250303.0-kernel-6.1-x86_64", description: "Amazon Linux 2023 AMI", platform: "Linux/UNIX", arch: "x86_64", owner: "amazon" },
    { id: "ami-0a1b2c3d4e5f60718", name: "al2023-ami-2023.6.20250303.0-kernel-6.1-arm64", description: "Amazon Linux 2023 AMI (arm64)", platform: "Linux/UNIX", arch: "arm64", owner: "amazon" },
    { id: "ami-0b4c5d6e7f8091a2b", name: "ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-20250228", description: "Canonical, Ubuntu, 24.04, amd64 noble image", platform: "Linux/UNIX", arch: "x86_64", owner: "099720109477" },
    { id: "ami-0c6d7e8f9a0b1c2d3", name: "Windows_Server-2022-English-Full-Base-2025.02.12", description: "Microsoft Windows Server 2022 Full Locale English AMI", platform: "Windows", arch: "x86_64", owner: "amazon" },
];
/** Spot prices are often 60-90% below On-Demand */
export const spotPrice = (type: string) => +(INSTANCE_TYPES[type]?.price * 0.32).toFixed(4);

// ---------- CIDR helpers ----------
const ip2n = (ip: string) => ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
const n2ip = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");
export const parseCidr = (c: string) => {
    const m = /^(\d+\.\d+\.\d+\.\d+)\/(\d+)$/.exec(c);
    if (!m) return undefined;
    const bits = Number(m[2]);
    const size = 2 ** (32 - bits);
    const base = Math.floor(ip2n(m[1]) / size) * size;
    return { base, size, bits };
};
export const inCidr = (ip: string, cidr: string) => {
    const c = parseCidr(cidr);
    if (!c) return false;
    const n = ip2n(ip);
    return n >= c.base && n < c.base + c.size;
};
export const cidrInside = (inner: string, outer: string) => {
    const i = parseCidr(inner);
    const o = parseCidr(outer);
    return !!i && !!o && i.base >= o.base && i.base + i.size <= o.base + o.size;
};
export const cidrOverlap = (x: string, y: string) => {
    const a = parseCidr(x);
    const b = parseCidr(y);
    return !!a && !!b && a.base < b.base + b.size && b.base < a.base + a.size;
};
/** The nth address in a subnet (AWS reserves the first four and the last) */
export const addrIn = (cidr: string, n: number) => n2ip(parseCidr(cidr)!.base + 4 + n);

// ---------- rule matching ----------
const protoOk = (ruleProto: string, proto: string) => ruleProto === "-1" || ruleProto === "all" || ruleProto === proto;
const portOk = (r: { from: number; to: number; proto: string }, port: number) => r.proto === "-1" || (port >= r.from && port <= r.to);

/** Security groups are stateful allow-lists: is there a rule that allows this source? */
export function sgAllows(net: NetState, sgIds: string[], dir: "in" | "out", proto: string, port: number, peer: { ip: string; sgIds?: string[] }): boolean {
    for (const id of sgIds) {
        const sg = net.sgs.find((s) => s.id === id);
        if (!sg) continue;
        for (const r of dir === "in" ? sg.ingress : sg.egress) {
            if (!protoOk(r.proto, proto) || !portOk(r, port)) continue;
            if (r.cidr && inCidr(peer.ip, r.cidr)) return true;
            if (r.sg && peer.sgIds?.includes(r.sg)) return true;
        }
    }
    return false;
}

/** Network ACLs are stateless and ordered: the lowest-numbered matching rule decides */
export function naclDecision(net: NetState, subnetId: string, egress: boolean, proto: string, port: number, ip: string): { allow: boolean; rule: string; naclId: string } {
    const nacl = net.nacls.find((n) => n.subnets.includes(subnetId)) ?? net.nacls.find((n) => n.isDefault && n.vpcId === net.subnets.find((s) => s.id === subnetId)?.vpcId);
    if (!nacl) return { allow: true, rule: "none", naclId: "" };
    for (const e of [...nacl.entries].filter((x) => x.egress === egress).sort((a, b) => a.num - b.num)) {
        if (protoOk(e.proto, proto) && portOk(e, port) && inCidr(ip, e.cidr)) return { allow: e.action === "allow", rule: String(e.num), naclId: nacl.id };
    }
    return { allow: false, rule: "*", naclId: nacl.id };
}

export function routeTableOf(net: NetState, subnetId: string): RouteTable | undefined {
    const s = net.subnets.find((x) => x.id === subnetId);
    return net.routeTables.find((r) => r.subnets.includes(subnetId)) ?? net.routeTables.find((r) => r.main && r.vpcId === s?.vpcId);
}
/** The most specific route for a destination address */
export function routeFor(net: NetState, subnetId: string, ip: string): Route | undefined {
    const rt = routeTableOf(net, subnetId);
    if (!rt) return undefined;
    return [...rt.routes].filter((r) => inCidr(ip, r.dest)).sort((a, b) => parseCidr(b.dest)!.bits - parseCidr(a.dest)!.bits)[0];
}
export const isPublicSubnet = (net: NetState, subnetId: string) => {
    const r = routeFor(net, subnetId, "8.8.8.8");
    return !!r && r.target.startsWith("igw-") && net.igws.some((g) => g.id === r.target && !!g.vpcId);
};

export type Hop = { ok: boolean; code?: string; detail: string };

/** Can someone on the internet reach this instance on a TCP port? */
export function internetToInstance(net: NetState, i: Instance, port: number, from = MY_IP): Hop {
    if (i.state !== "running") return { ok: false, code: "INSTANCE_NOT_RUNNING", detail: `Instance ${i.id} is ${i.state}.` };
    if (!i.publicIp) return { ok: false, code: "NO_PUBLIC_IP", detail: `Instance ${i.id} has no public IPv4 address.` };
    const r = routeFor(net, i.subnetId, from);
    if (!r || !r.target.startsWith("igw-")) return { ok: false, code: "NO_ROUTE_TO_INTERNET_GATEWAY", detail: `The route table of ${i.subnetId} has no route to an internet gateway (0.0.0.0/0 → igw-…).` };
    const nIn = naclDecision(net, i.subnetId, false, "tcp", port, from);
    if (!nIn.allow) return { ok: false, code: "NETWORK_ACL_INBOUND", detail: `Network ACL ${nIn.naclId} rule ${nIn.rule} denies inbound TCP ${port} from ${from}.` };
    if (!sgAllows(net, i.sgIds, "in", "tcp", port, { ip: from })) return { ok: false, code: "SECURITY_GROUP_INGRESS", detail: `None of the security groups ${i.sgIds.join(", ")} allows inbound TCP ${port} from ${from}.` };
    const nOut = naclDecision(net, i.subnetId, true, "tcp", 49152, from);
    if (!nOut.allow) return { ok: false, code: "NETWORK_ACL_OUTBOUND", detail: `Network ACL ${nOut.naclId} rule ${nOut.rule} denies the replies (outbound TCP 1024-65535 to ${from}). NACLs are stateless.` };
    return { ok: true, detail: "path found" };
}

/** Can this instance reach the internet (e.g. to download updates) on a TCP port? */
export function instanceToInternet(net: NetState, i: Instance, port: number): Hop {
    const dest = "52.94.236.248";
    if (i.state !== "running") return { ok: false, code: "INSTANCE_NOT_RUNNING", detail: `Instance ${i.id} is ${i.state}.` };
    if (!sgAllows(net, i.sgIds, "out", "tcp", port, { ip: dest })) return { ok: false, code: "SECURITY_GROUP_EGRESS", detail: `No outbound rule in ${i.sgIds.join(", ")} allows TCP ${port}.` };
    const nOut = naclDecision(net, i.subnetId, true, "tcp", port, dest);
    if (!nOut.allow) return { ok: false, code: "NETWORK_ACL_OUTBOUND", detail: `Network ACL ${nOut.naclId} rule ${nOut.rule} denies outbound TCP ${port}.` };
    const nIn = naclDecision(net, i.subnetId, false, "tcp", 49152, dest);
    if (!nIn.allow) return { ok: false, code: "NETWORK_ACL_INBOUND", detail: `Network ACL ${nIn.naclId} rule ${nIn.rule} denies the replies (inbound TCP 1024-65535).` };
    const r = routeFor(net, i.subnetId, dest);
    if (!r || r.target === "local") return { ok: false, code: "NO_ROUTE_TO_DESTINATION", detail: `The route table of ${i.subnetId} has no route to the internet (0.0.0.0/0).` };
    if (r.target.startsWith("igw-")) {
        if (!i.publicIp) return { ok: false, code: "NO_PUBLIC_IP", detail: `The subnet routes to an internet gateway, but ${i.id} has no public IP. Private instances use a NAT gateway.` };
        return { ok: true, detail: `via ${r.target}` };
    }
    if (r.target.startsWith("nat-")) {
        const nat = net.nats.find((n) => n.id === r.target);
        if (!nat || nat.state !== "available") return { ok: false, code: "NAT_GATEWAY_NOT_AVAILABLE", detail: `NAT gateway ${r.target} is ${nat?.state ?? "missing"}.` };
        const nr = routeFor(net, nat.subnetId, dest);
        if (!nr?.target.startsWith("igw-")) return { ok: false, code: "NAT_IN_PRIVATE_SUBNET", detail: `NAT gateway ${nat.id} is in ${nat.subnetId}, which has no route to an internet gateway. Put NAT gateways in a public subnet.` };
        return { ok: true, detail: `via ${nat.id} and ${nr.target}` };
    }
    return { ok: false, code: "NO_ROUTE_TO_DESTINATION", detail: `Route 0.0.0.0/0 points to ${r.target}.` };
}

/** Instance (or load balancer) to instance inside a VPC */
export function toInstance(net: NetState, from: { ip: string; subnetId: string; sgIds: string[] }, i: Instance, port: number): Hop {
    if (i.state !== "running") return { ok: false, code: "INSTANCE_NOT_RUNNING", detail: `Instance ${i.id} is ${i.state}.` };
    const fs = net.subnets.find((s) => s.id === from.subnetId);
    if (!fs || fs.vpcId !== i.vpcId) return { ok: false, code: "NO_ROUTE_TO_DESTINATION", detail: "The source and the target are in different VPCs." };
    if (!sgAllows(net, from.sgIds, "out", "tcp", port, { ip: i.privateIp, sgIds: i.sgIds })) return { ok: false, code: "SECURITY_GROUP_EGRESS", detail: "The source's security groups don't allow this outbound traffic." };
    if (from.subnetId !== i.subnetId) {
        const no = naclDecision(net, from.subnetId, true, "tcp", port, i.privateIp);
        if (!no.allow) return { ok: false, code: "NETWORK_ACL_OUTBOUND", detail: `Network ACL ${no.naclId} rule ${no.rule} denies outbound TCP ${port}.` };
        const ni = naclDecision(net, i.subnetId, false, "tcp", port, from.ip);
        if (!ni.allow) return { ok: false, code: "NETWORK_ACL_INBOUND", detail: `Network ACL ${ni.naclId} rule ${ni.rule} denies inbound TCP ${port}.` };
    }
    if (!sgAllows(net, i.sgIds, "in", "tcp", port, { ip: from.ip, sgIds: from.sgIds })) return { ok: false, code: "SECURITY_GROUP_INGRESS", detail: `None of ${i.sgIds.join(", ")} allows inbound TCP ${port} from the source.` };
    return { ok: true, detail: "path found" };
}

/** Is the instance's web server answering on the port? */
export const webUp = (i: Instance, port: number) => i.state === "running" && i.web === port && !i.webDown;

/** What a user-data script starts: a web server if it installs and starts nginx or httpd */
export function webFromUserData(ud: string | undefined): number | undefined {
    if (!ud) return undefined;
    const installs = /(dnf|yum|apt-get|apt)\s+(-y\s+)?install[^\n]*(nginx|httpd|apache2)/.test(ud);
    const starts = /systemctl\s+(enable\s+--now|start)\s+(nginx|httpd|apache2)/.test(ud) || /service\s+(nginx|httpd|apache2)\s+start/.test(ud);
    return installs && starts ? 80 : undefined;
}

/** The page our pretend web servers serve */
export const webPage = (i: Instance) => `<h1>Hello from ${i.tags.Name ?? i.id}</h1><p>instance ${i.id} · ${i.az} · ${i.privateIp}</p>`;

export const defaultSubnetsFor = (region: string) => azsOf(region).slice(0, 3);
