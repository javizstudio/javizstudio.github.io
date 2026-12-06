// What happens to EC2, VPC, load balancers and Auto Scaling as time passes, plus the default VPC and launching instances.

import type { AwsAccount } from "./account";
import { azsOf, isoTime } from "./data";
import { emitEvent } from "./services";
import { AMIS, INSTANCE_TYPES, MY_IP, addrIn, instanceToInternet, internetToInstance, isPublicSubnet, sgAllows, toInstance, webFromUserData, webPage, webUp, type Asg, type Instance, type LoadBalancer, type Nacl, type RouteTable, type SecurityGroup, type TargetGroup } from "./ec2";

const id = (a: AwsAccount, prefix: string) => `${prefix}-0${a.hex(16)}`;

/** Every Region comes with a default VPC: 172.31.0.0/16, a public subnet per AZ, an internet gateway */
export function ensureDefaultVpc(a: AwsAccount, region: string) {
    const net = a.net;
    if (net.vpcs.some((v) => v.region === region && v.isDefault) || a.memo[`noDefaultVpc:${region}`]) return;
    const vpcId = id(a, "vpc");
    net.vpcs.push({ id: vpcId, region, cidr: "172.31.0.0/16", isDefault: true, tags: {} });
    const igw = id(a, "igw");
    net.igws.push({ id: igw, region, vpcId, tags: {} });
    const subnets = azsOf(region).map((z, i) => {
        const s = { id: id(a, "subnet"), vpcId, region, cidr: `172.31.${i * 16}.0/20`, az: z.name, mapPublicIp: true, isDefault: true, tags: {} };
        net.subnets.push(s);
        return s.id;
    });
    vpcBasics(a, vpcId, region, "172.31.0.0/16");
    const main = net.routeTables.find((r) => r.vpcId === vpcId && r.main)!;
    main.routes.push({ dest: "0.0.0.0/0", target: igw });
    void subnets;
}

/** What every new VPC gets: a main route table (local route), a default network ACL (allow all), a default security group */
export function vpcBasics(a: AwsAccount, vpcId: string, region: string, cidr: string) {
    const net = a.net;
    const rt: RouteTable = { id: id(a, "rtb"), vpcId, region, main: true, routes: [{ dest: cidr, target: "local" }], subnets: [], tags: {} };
    net.routeTables.push(rt);
    const nacl: Nacl = { id: id(a, "acl"), vpcId, region, isDefault: true, subnets: [], entries: [{ num: 100, egress: false, action: "allow", proto: "-1", from: 0, to: 65535, cidr: "0.0.0.0/0" }, { num: 100, egress: true, action: "allow", proto: "-1", from: 0, to: 65535, cidr: "0.0.0.0/0" }] };
    net.nacls.push(nacl);
    const sg: SecurityGroup = { id: id(a, "sg"), name: "default", description: "default VPC security group", vpcId, region, ingress: [], egress: [{ proto: "-1", from: 0, to: 65535, cidr: "0.0.0.0/0" }], tags: {} };
    sg.ingress.push({ proto: "-1", from: 0, to: 65535, sg: sg.id });
    net.sgs.push(sg);
}

const takenIps = (a: AwsAccount) => new Set(a.net.instances.filter((i) => i.state !== "terminated").map((i) => i.privateIp));
export function nextPrivateIp(a: AwsAccount, subnetId: string) {
    const s = a.net.subnets.find((x) => x.id === subnetId)!;
    const used = takenIps(a);
    for (let n = 0; n < 250; n++) {
        const ip = addrIn(s.cidr, n);
        if (!used.has(ip)) return ip;
    }
    return addrIn(s.cidr, 0);
}
export const publicIp = (a: AwsAccount) => `${[13, 18, 35, 52, 54][Math.floor(a.rng() * 5)]}.${Math.floor(a.rng() * 200) + 20}.${Math.floor(a.rng() * 250)}.${Math.floor(a.rng() * 250) + 1}`;
export const publicDns = (i: Instance) => (i.publicIp ? `ec2-${i.publicIp.replace(/\./g, "-")}.${i.region === "us-east-1" ? "compute-1" : `${i.region}.compute`}.amazonaws.com` : "");

export type LaunchOpts = { region: string; type: string; ami: string; subnetId?: string; sgIds?: string[]; keyName?: string; userData?: string; profile?: string; market?: "on-demand" | "spot"; tags?: Record<string, string>; asg?: string; publicIp?: boolean };

/** Launch one instance, or say why not (the error codes EC2 uses) */
export function launchInstance(a: AwsAccount, o: LaunchOpts): Instance | { code: string; message: string } {
    const net = a.net;
    ensureDefaultVpc(a, o.region);
    if (!INSTANCE_TYPES[o.type]) return { code: "InvalidParameterValue", message: `Invalid value '${o.type}' for InstanceType.` };
    const ami = AMIS.find((x) => x.id === o.ami);
    if (!ami) return { code: "InvalidAMIID.NotFound", message: `The image id '[${o.ami}]' does not exist` };
    if (ami.arch !== INSTANCE_TYPES[o.type].arch) return { code: "InvalidParameterValue", message: `The architecture '${INSTANCE_TYPES[o.type].arch}' of the specified instance type does not match the architecture '${ami.arch}' of the specified AMI. Specify an instance type and an AMI that have matching architectures, and try again.` };
    const subnet = o.subnetId ? net.subnets.find((s) => s.id === o.subnetId) : net.subnets.find((s) => s.region === o.region && s.isDefault);
    if (!subnet) return { code: "InvalidSubnetID.NotFound", message: `The subnet ID '${o.subnetId}' does not exist` };
    if (net.downAzs[subnet.az] !== undefined) return { code: "InsufficientInstanceCapacity", message: `We currently do not have sufficient ${o.type} capacity in the Availability Zone you requested (${subnet.az}). Our system will be working on provisioning additional capacity.` };
    const sgIds = o.sgIds?.length ? o.sgIds : [net.sgs.find((g) => g.vpcId === subnet.vpcId && g.name === "default")!.id];
    for (const g of sgIds) {
        const sg = net.sgs.find((x) => x.id === g);
        if (!sg) return { code: "InvalidGroup.NotFound", message: `The security group '${g}' does not exist` };
        if (sg.vpcId !== subnet.vpcId) return { code: "InvalidParameter", message: `Security group ${g} and subnet ${subnet.id} belong to different networks.` };
    }
    if (o.keyName && !net.keyPairs.some((k) => k.name === o.keyName && k.region === o.region)) return { code: "InvalidKeyPair.NotFound", message: `The key pair '${o.keyName}' does not exist` };
    const vol = { id: id(a, "vol"), region: o.region, az: subnet.az, size: 8, type: "gp3", state: "in-use" as const, attachedTo: "", device: "/dev/xvda", deleteOnTermination: true, created: a.now };
    const inst: Instance = {
        id: id(a, "i"),
        region: o.region,
        type: o.type,
        ami: o.ami,
        state: "pending",
        changedAt: a.now,
        launched: a.now,
        subnetId: subnet.id,
        vpcId: subnet.vpcId,
        az: subnet.az,
        privateIp: nextPrivateIp(a, subnet.id),
        publicIp: (o.publicIp ?? subnet.mapPublicIp) ? publicIp(a) : undefined,
        sgIds,
        keyName: o.keyName,
        userData: o.userData,
        web: webFromUserData(o.userData),
        profile: o.profile,
        market: o.market ?? "on-demand",
        tags: o.tags ?? {},
        volumes: [vol.id],
        asg: o.asg,
        cpu: 2,
    };
    vol.attachedTo = inst.id;
    net.volumes.push(vol);
    net.instances.push(inst);
    a.touch();
    return inst;
}

export function terminate(a: AwsAccount, i: Instance) {
    if (i.state === "terminated" || i.state === "shutting-down") return;
    i.state = "shutting-down";
    i.changedAt = a.now;
}

// ---------- load balancers ----------
/** ALB health check: can the load balancer's nodes reach the target's web server? */
export function targetHealth(a: AwsAccount, tg: TargetGroup, t: { id: string; registered: number }): { state: string; reason?: string; description?: string } {
    const i = a.net.instances.find((x) => x.id === t.id);
    if (!i || i.state === "terminated" || i.state === "shutting-down") return { state: "draining", reason: "Target.DeregistrationInProgress", description: "Target deregistration is in progress" };
    if (i.state !== "running") return { state: "unused", reason: "Target.InvalidState", description: "Target is in the stopped state" };
    if (a.now - Math.max(t.registered, i.changedAt) < 6) return { state: "initial", reason: "Elb.RegistrationInProgress", description: "Target registration is in progress" };
    const lb = a.net.lbs.find((l) => l.listeners.some((x) => x.tg === tg.arn));
    if (!lb) return { state: "unused", reason: "Target.NotInUse", description: "Target group is not configured to receive traffic from the load balancer" };
    if (!lb.subnets.some((s) => a.net.subnets.find((x) => x.id === s)?.az === i.az)) return { state: "unused", reason: "Target.NotInUse", description: "Target is in an Availability Zone that is not enabled for the load balancer" };
    const from = { ip: "10.255.0.10", subnetId: lb.subnets.find((s) => a.net.subnets.find((x) => x.id === s)?.az === i.az) ?? lb.subnets[0], sgIds: lb.sgIds };
    const p = toInstance(a.net, from, i, tg.port);
    if (!p.ok) return { state: "unhealthy", reason: "Target.Timeout", description: "Request timed out" };
    if (!webUp(i, tg.port)) return { state: "unhealthy", reason: "Target.FailedHealthChecks", description: "Health checks failed" };
    return { state: "healthy" };
}

const lbFromInternet = (a: AwsAccount, lb: LoadBalancer, port: number) => lb.subnets.some((s) => isPublicSubnet(a.net, s)) && sgAllows(a.net, lb.sgIds, "in", "tcp", port, { ip: MY_IP });

/** curl from your laptop: an instance's public IP/DNS name, or a load balancer's DNS name */
export function curlUrl(a: AwsAccount, url: string): { ok: boolean; lines: string[]; status?: number; served?: string; host: string } {
    const m = /^(?:https?:\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url);
    if (!m) return { ok: false, lines: [`curl: (3) URL rejected: Malformed input to a URL function`], host: url };
    const [, host, portS] = m;
    const https = url.startsWith("https://");
    const port = Number(portS ?? (https ? 443 : 80));
    const lb = a.net.lbs.find((l) => l.dns === host);
    if (lb) {
        if (lb.state !== "active") return { ok: false, lines: [`curl: (6) Could not resolve host: ${host}`], host };
        const ls = lb.listeners.find((l) => l.port === port);
        if (!lbFromInternet(a, lb, port)) return { ok: false, lines: [`curl: (28) Failed to connect to ${host} port ${port} after 75002 ms: Timeout was reached`], host };
        if (!ls) return { ok: false, lines: [`curl: (7) Failed to connect to ${host} port ${port} after 120 ms: Couldn't connect to server`], host };
        const tg = a.net.tgs.find((t) => t.arn === ls.tg)!;
        const healthy = tg.targets.filter((t) => targetHealth(a, tg, t).state === "healthy").map((t) => a.net.instances.find((i) => i.id === t.id)!);
        if (!healthy.length) return { ok: false, status: 503, lines: ["<html>", "<head><title>503 Service Temporarily Unavailable</title></head>", "<body>", "<center><h1>503 Service Temporarily Unavailable</h1></center>", "</body>", "</html>"], host };
        const i = healthy[lb.rr++ % healthy.length];
        return { ok: true, status: 200, lines: [webPage(i)], served: i.id, host };
    }
    const i = a.net.instances.find((x) => x.state !== "terminated" && x.publicIp && (x.publicIp === host || publicDns(x) === host));
    if (!i) return { ok: false, lines: [/^\d+\.\d+\.\d+\.\d+$/.test(host) ? `curl: (28) Failed to connect to ${host} port ${port} after 75003 ms: Timeout was reached` : `curl: (6) Could not resolve host: ${host}`], host };
    const p = internetToInstance(a.net, i, port);
    // Security groups and NACLs drop packets silently: the client waits until it gives up
    if (!p.ok) return { ok: false, lines: [`curl: (28) Failed to connect to ${host} port ${port} after 75004 ms: Timeout was reached`], host, served: undefined };
    if (!webUp(i, port)) return { ok: false, lines: [`curl: (7) Failed to connect to ${host} port ${port} after 140 ms: Couldn't connect to server`], host };
    return { ok: true, status: 200, lines: [webPage(i)], served: i.id, host };
}

// ---------- Auto Scaling ----------
const activity = (a: AwsAccount, g: Asg, description: string, cause: string, status = "Successful") => {
    g.activities.unshift({ id: a.uuid(), time: a.now, description, cause: `At ${isoTime(a.now)} ${cause}`, status });
    if (g.activities.length > 40) g.activities.length = 40;
};
const members = (a: AwsAccount, g: Asg) => a.net.instances.filter((i) => i.asg === g.name && i.state !== "terminated" && i.state !== "shutting-down");

export function launchForAsg(a: AwsAccount, g: Asg): Instance | undefined {
    const lt = a.net.lts.find((l) => l.name === g.lt || l.id === g.lt);
    if (!lt) return undefined;
    const d = lt.versions[lt.versions.length - 1];
    // Balance across AZs: pick the subnet whose AZ has the fewest instances (and isn't down)
    const ms = members(a, g);
    const subnets = g.subnets.map((s) => a.net.subnets.find((x) => x.id === s)!).filter((s) => s && a.net.downAzs[s.az] === undefined).sort((x, y) => ms.filter((i) => i.az === x.az).length - ms.filter((i) => i.az === y.az).length);
    if (!subnets.length) {
        activity(a, g, "Launching a new EC2 instance.  Status Reason: We currently do not have sufficient capacity in the Availability Zones you requested.", "an instance was started in response to a difference between desired and actual capacity.", "Failed");
        return undefined;
    }
    const ud = d.UserData ? (typeof atob === "function" ? atob(d.UserData) : Buffer.from(d.UserData, "base64").toString()) : undefined;
    const r = launchInstance(a, { region: g.region, type: d.InstanceType ?? "t3.micro", ami: d.ImageId, subnetId: subnets[0].id, sgIds: d.SecurityGroupIds, userData: ud, asg: g.name, tags: { Name: `${g.name}`, "aws:autoscaling:groupName": g.name } });
    if ("code" in r) {
        activity(a, g, `Launching a new EC2 instance.  Status Reason: ${r.message}`, "an instance was started in response to a difference between desired and actual capacity.", "Failed");
        return undefined;
    }
    for (const arn of g.tgArns) a.net.tgs.find((t) => t.arn === arn)?.targets.push({ id: r.id, registered: a.now });
    return r;
}

// ---------- the clock ----------
export function tickNet(a: AwsAccount) {
    const net = a.net;
    const now = a.now;
    // AZ outages end
    for (const [az, until] of Object.entries(net.downAzs)) if (now >= until) delete net.downAzs[az];
    for (const e of net.experiments) {
        if (e.state === "initiating" && now - e.started >= 2) {
            e.state = "running";
            net.downAzs[e.az] = now + e.duration;
            // Power interruption: instances in the AZ stop
            for (const i of net.instances.filter((x) => x.az === e.az && (x.state === "running" || x.state === "pending"))) {
                i.state = "stopped";
                i.changedAt = now;
                i.stateReason = { code: "Server.InternalError", message: "Server.InternalError: Internal error on launch (AZ power interruption)" };
            }
        }
        if (e.state === "running" && now - e.started >= e.duration + 2) e.state = "completed";
    }
    const before = new Map(net.instances.map((i) => [i.id, i.state]));
    for (const i of net.instances) {
        const age = now - i.changedAt;
        if (i.state === "pending" && age >= 8) {
            i.state = "running";
            i.changedAt = now;
        } else if (i.state === "stopping" && age >= 6) {
            i.state = "stopped";
            i.changedAt = now;
        } else if (i.state === "shutting-down" && age >= 6) {
            i.state = "terminated";
            i.changedAt = now;
            i.publicIp = undefined;
            for (const v of net.volumes.filter((x) => x.attachedTo === i.id)) {
                if (v.deleteOnTermination) v.state = "deleted";
                else {
                    v.state = "available";
                    v.attachedTo = undefined;
                }
            }
        } else if (i.state === "running" && i.market === "spot" && now - i.changedAt >= 20 && a.memo.spotInterrupts !== false) {
            // EC2 needs the capacity back: two-minute warning, then the Spot Instance is terminated
            i.state = "shutting-down";
            i.changedAt = now;
            i.stateReason = { code: "Server.SpotInstanceTermination", message: "Server.SpotInstanceTermination: Spot instance termination" };
        }
    }
    // EC2 tells EventBridge about every state change
    for (const i of net.instances) if (before.get(i.id) !== i.state) emitEvent(a, { source: "aws.ec2", "detail-type": "EC2 Instance State-change Notification", region: i.region, resources: [`arn:aws:ec2:${i.region}:111122223333:instance/${i.id}`], detail: { "instance-id": i.id, state: i.state } });
    for (const n of net.nats) if (n.state === "pending" && now - n.created >= 10) n.state = "available";
    for (const lb of net.lbs) if (lb.state === "provisioning" && now - lb.created >= 8) lb.state = "active";
    // Load from hey: spread over the healthy targets behind the load balancer it hits
    const loadOn = net.load && now < net.load.until ? net.load : undefined;
    for (const i of net.instances) i.cpu = i.state === "running" ? 2 + Math.floor(a.rng() * 3) : 0;
    if (loadOn) {
        const lb = net.lbs.find((l) => loadOn.url.includes(l.dns));
        const tg = lb && net.tgs.find((t) => lb.listeners.some((x) => x.tg === t.arn));
        const healthy = tg ? tg.targets.filter((t) => targetHealth(a, tg, t).state === "healthy").map((t) => net.instances.find((i) => i.id === t.id)!) : [];
        for (const i of healthy) i.cpu = Math.min(99, Math.round(loadOn.rps / (healthy.length * 4)));
    }
    // Auto Scaling groups
    for (const g of net.asgs) {
        const ms = members(a, g);
        // Health checks: replace stopped instances, and (with ELB checks) ones the load balancer says are unhealthy
        for (const i of ms) {
            const elbBad = g.healthType === "ELB" && now - i.launched > g.grace && g.tgArns.some((arn) => {
                const tg = net.tgs.find((t) => t.arn === arn);
                const t = tg?.targets.find((x) => x.id === i.id);
                return !!tg && !!t && targetHealth(a, tg, t).state === "unhealthy";
            });
            if (i.state === "stopped" || i.state === "stopping" || elbBad) {
                terminate(a, i);
                activity(a, g, `Terminating EC2 instance: ${i.id}`, elbBad ? `an instance was taken out of service in response to an ELB system health check failure.` : `an instance was taken out of service in response to an EC2 health check indicating it has been terminated or stopped.`);
            }
        }
        // Target tracking on average CPU
        const running = members(a, g).filter((i) => i.state === "running");
        const pol = g.policies.find((p) => p.metric === "ASGAverageCPUUtilization");
        if (pol && running.length) {
            const avg = running.reduce((s, i) => s + i.cpu, 0) / running.length;
            if (avg > pol.target && now - g.lastScale >= 10 && g.desired < g.max) {
                const want = Math.min(g.max, Math.ceil((running.length * avg) / pol.target));
                if (want > g.desired) {
                    activity(a, g, `Launching ${want - g.desired} new EC2 instance(s)`, `monitor alarm TargetTracking-${g.name}-AlarmHigh in state ALARM triggered policy ${pol.name} changing the desired capacity from ${g.desired} to ${want}.`);
                    g.desired = want;
                    g.lastScale = now;
                }
            } else if (avg < pol.target * 0.6 && now - g.lastScale >= 30 && g.desired > g.min) {
                activity(a, g, "Terminating 1 EC2 instance", `monitor alarm TargetTracking-${g.name}-AlarmLow in state ALARM triggered policy ${pol.name} changing the desired capacity from ${g.desired} to ${g.desired - 1}.`);
                g.desired--;
                g.lastScale = now;
            }
        }
        const live = members(a, g);
        if (live.length < g.desired && now - (a.memo[`asgTry:${g.name}`] ?? -99) >= 4) {
            a.memo[`asgTry:${g.name}`] = now;
            for (let k = live.length; k < g.desired; k++) {
                const i = launchForAsg(a, g);
                if (!i) break;
                activity(a, g, `Launching a new EC2 instance: ${i.id}`, `an instance was started in response to a difference between desired and actual capacity, increasing the capacity from ${k} to ${k + 1}.`);
            }
        } else if (live.length > g.desired) {
            const byAz = (az: string) => live.filter((i) => i.az === az).length;
            const victim = [...live].sort((x, y) => byAz(y.az) - byAz(x.az) || y.launched - x.launched)[0];
            terminate(a, victim);
            activity(a, g, `Terminating EC2 instance: ${victim.id}`, `an instance was taken out of service in response to a difference between desired and actual capacity, shrinking the capacity from ${live.length} to ${live.length - 1}.`);
        }
    }
    // Reachability analyses finish
    for (const an of net.analyses) if (!an.result && now - an.started >= 2) an.result = analyze(a, an.pathId);
    // The bill: instances, NAT gateways and load balancers by the hour, EBS by the GB-month
    const perSec = (perHour: number) => (perHour / 3600) * 2;
    for (const i of net.instances) if (i.state === "running" || i.state === "pending") a.charge("Amazon Elastic Compute Cloud - Compute", i.region, perSec(INSTANCE_TYPES[i.type]?.price ?? 0.02) * (i.market === "spot" ? 0.32 : 1));
    for (const v of net.volumes) if (v.state !== "deleted") a.charge("EC2 - Other", v.region, perSec((v.size * 0.096) / 730));
    for (const n of net.nats) if (n.state === "available" || n.state === "pending") a.charge("EC2 - Other", n.region, perSec(0.062));
    for (const l of net.lbs) a.charge("Amazon Elastic Load Balancing", l.region, perSec(0.0243));
}

/** VPC Reachability Analyzer */
function analyze(a: AwsAccount, pathId: string): { found: boolean; explanations: { code: string; detail: string }[] } {
    const net = a.net;
    const p = net.insightPaths.find((x) => x.id === pathId);
    if (!p) return { found: false, explanations: [{ code: "PATH_NOT_FOUND", detail: "The path doesn't exist." }] };
    const src = net.instances.find((i) => i.id === p.source);
    if (!src) return { found: false, explanations: [{ code: "SOURCE_NOT_FOUND", detail: `${p.source} isn't an instance.` }] };
    if (p.destination.startsWith("igw-")) {
        const h = instanceToInternet(net, src, p.port ?? 443);
        return { found: h.ok, explanations: h.ok ? [] : [{ code: h.code!, detail: h.detail }] };
    }
    const dst = net.instances.find((i) => i.id === p.destination);
    if (!dst) return { found: false, explanations: [{ code: "DESTINATION_NOT_FOUND", detail: `${p.destination} isn't an instance or internet gateway.` }] };
    const h = toInstance(net, { ip: src.privateIp, subnetId: src.subnetId, sgIds: src.sgIds }, dst, p.port ?? 80);
    return { found: h.ok, explanations: h.ok ? [] : [{ code: h.code!, detail: h.detail }] };
}
