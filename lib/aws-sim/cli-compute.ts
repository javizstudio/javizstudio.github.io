/* eslint-disable @typescript-eslint/no-explicit-any */
// aws ec2 (VPC, instances, EBS, Reachability Analyzer), aws elbv2, aws autoscaling, aws lambda and aws fis.

import { ACCOUNT_ID, azsOf } from "./data";
import { hashId, iamTime, required, shorthand, unknownOp, type Ctx, type R } from "./cli";
import { launchInstance, publicDns, publicIp, targetHealth, terminate, vpcBasics } from "./compute";
import { ebsExtra } from "./services";
import { AMIS, INSTANCE_TYPES, cidrInside, cidrOverlap, parseCidr, spotPrice, type Instance, type Rule } from "./ec2";

const STATE_CODES: Record<string, number> = { pending: 0, running: 16, "shutting-down": 32, terminated: 48, stopping: 64, stopped: 80 };
const tagsOut = (t: Record<string, string>) => (Object.keys(t).length ? { Tags: Object.entries(t).map(([Key, Value]) => ({ Key, Value })) } : {});
/** --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=web-1}]' */
const tagSpec = (c: Ctx): Record<string, string> => {
    const raw = (c.flags["tag-specifications"] ?? []).join(" ");
    const out: Record<string, string> = {};
    for (const m of raw.matchAll(/Key=([^,}\]]+),Value=([^,}\]]+)/g)) out[m[1]] = m[2];
    if (raw.trim().startsWith("[") || raw.trim().startsWith("{")) {
        try {
            const j = JSON.parse(raw);
            for (const spec of [j].flat()) for (const t of spec.Tags ?? []) out[t.Key] = t.Value;
        } catch {
            /* shorthand already handled */
        }
    }
    return out;
};
const filters = (c: Ctx) => (c.flags.filters ?? []).map((f) => {
    const s = shorthand(f);
    return { name: s.Name, values: (s.Values ?? "").split(",") };
});
const matchFilter = (fs: { name: string; values: string[] }[], get: (name: string) => string | string[] | undefined) =>
    fs.every((f) => {
        const v = get(f.name);
        const vs = Array.isArray(v) ? v : v === undefined ? [] : [v];
        return f.values.some((want) => vs.some((x) => (want.endsWith("*") ? x.startsWith(want.slice(0, -1)) : x === want)));
    });
const list = (c: Ctx, k: string) => (c.flags[k] ?? []).flatMap((x) => x.split(",")).filter(Boolean);
const textArg = (c: Ctx, k: string): string | undefined => {
    const v = c.one(k);
    if (!v) return undefined;
    if (v.startsWith("file://") || v.startsWith("fileb://")) return c.a.files[v.replace(/^fileb?:\/\//, "").replace(/^\.\//, "")];
    return v;
};

function instanceJson(c: Ctx, i: Instance) {
    const net = c.a.net;
    return {
        InstanceId: i.id,
        ImageId: i.ami,
        InstanceType: i.type,
        KeyName: i.keyName,
        LaunchTime: iamTime(i.launched),
        Placement: { AvailabilityZone: i.az, Tenancy: "default" },
        PrivateIpAddress: i.privateIp,
        PublicIpAddress: i.state === "terminated" ? undefined : i.publicIp,
        PublicDnsName: i.state === "terminated" ? "" : publicDns(i),
        State: { Code: STATE_CODES[i.state], Name: i.state },
        ...(i.stateReason ? { StateReason: { Code: i.stateReason.code, Message: i.stateReason.message } } : {}),
        SubnetId: i.state === "terminated" ? undefined : i.subnetId,
        VpcId: i.state === "terminated" ? undefined : i.vpcId,
        Architecture: INSTANCE_TYPES[i.type]?.arch,
        SecurityGroups: i.sgIds.map((g) => ({ GroupId: g, GroupName: net.sgs.find((s) => s.id === g)?.name })),
        ...(i.market === "spot" ? { InstanceLifecycle: "spot" } : {}),
        ...(i.profile ? { IamInstanceProfile: { Arn: `arn:aws:iam::${ACCOUNT_ID}:instance-profile/${i.profile}` } } : {}),
        BlockDeviceMappings: i.volumes.map((v) => ({ DeviceName: "/dev/xvda", Ebs: { VolumeId: v, Status: "attached", DeleteOnTermination: true } })),
        ...tagsOut(i.tags),
    };
}
const ruleJson = (r: Rule) => ({ IpProtocol: r.proto, ...(r.proto === "-1" ? {} : { FromPort: r.from, ToPort: r.to }), IpRanges: r.cidr ? [{ CidrIp: r.cidr, ...(r.description ? { Description: r.description } : {}) }] : [], UserIdGroupPairs: r.sg ? [{ GroupId: r.sg, UserId: ACCOUNT_ID }] : [] });

// ---------- ec2: VPC, instances, EBS ----------
export function ec2Net(c: Ctx, op: string): R {
    const { a, region } = c;
    const net = a.net;
    const deny = c.need(`ec2:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const inRegion = <T extends { region: string }>(xs: T[]) => xs.filter((x) => x.region === region);
    const notFound = (code: string, what: string, v?: string) => c.fail(code, `The ${what} '${v}' does not exist`);
    const vpcOf = (vid?: string) => net.vpcs.find((v) => v.id === vid && v.region === region);

    switch (op) {
        // --- VPCs and subnets ---
        case "describe-vpcs": {
            const fs = filters(c);
            const ids = list(c, "vpc-ids");
            const vs = inRegion(net.vpcs).filter((v) => (!ids.length || ids.includes(v.id)) && matchFilter(fs, (n) => (n === "is-default" ? String(v.isDefault) : n === "vpc-id" ? v.id : n.startsWith("tag:") ? v.tags[n.slice(4)] : undefined)));
            return { data: { Vpcs: vs.map((v) => ({ CidrBlock: v.cidr, State: "available", VpcId: v.id, OwnerId: ACCOUNT_ID, InstanceTenancy: "default", IsDefault: v.isDefault, ...tagsOut(v.tags) })) } };
        }
        case "create-vpc": {
            const miss = required(c, "cidr-block");
            if (miss) return miss;
            const cidr = c.one("cidr-block")!;
            const p = parseCidr(cidr);
            if (!p) return c.fail("InvalidParameterValue", `Value (${cidr}) for parameter cidrBlock is invalid. This is not a valid CIDR block.`);
            if (p.bits < 16 || p.bits > 28) return c.fail("InvalidVpc.Range", `The CIDR '${cidr}' is invalid.`);
            const v = { id: `vpc-0${a.hex(16)}`, region, cidr, isDefault: false, tags: tagSpec(c) };
            net.vpcs.push(v);
            vpcBasics(a, v.id, region, cidr);
            c.log("CreateVpc", [{ type: "AWS::EC2::VPC", name: v.id }]);
            return { data: { Vpc: { CidrBlock: cidr, State: "pending", VpcId: v.id, OwnerId: ACCOUNT_ID, IsDefault: false, ...tagsOut(v.tags) } }, extra: { vpc: v.id } };
        }
        case "describe-subnets": {
            const fs = filters(c);
            const ids = list(c, "subnet-ids");
            const ss = inRegion(net.subnets).filter((s) => (!ids.length || ids.includes(s.id)) && matchFilter(fs, (n) => (n === "vpc-id" ? s.vpcId : n === "availability-zone" ? s.az : n === "default-for-az" ? String(s.isDefault) : n.startsWith("tag:") ? s.tags[n.slice(4)] : undefined)));
            return { data: { Subnets: ss.map((s) => ({ AvailabilityZone: s.az, AvailabilityZoneId: azsOf(region).find((z) => z.name === s.az)?.id, AvailableIpAddressCount: parseCidr(s.cidr)!.size - 5, CidrBlock: s.cidr, DefaultForAz: s.isDefault, MapPublicIpOnLaunch: s.mapPublicIp, State: "available", SubnetId: s.id, VpcId: s.vpcId, ...tagsOut(s.tags) })) } };
        }
        case "create-subnet": {
            const miss = required(c, "vpc-id", "cidr-block");
            if (miss) return miss;
            const v = vpcOf(c.one("vpc-id"));
            if (!v) return notFound("InvalidVpcID.NotFound", "vpc ID", c.one("vpc-id"));
            const cidr = c.one("cidr-block")!;
            if (!parseCidr(cidr) || !cidrInside(cidr, v.cidr)) return c.fail("InvalidSubnet.Range", `The CIDR '${cidr}' is invalid.`);
            if (net.subnets.some((s) => s.vpcId === v.id && cidrOverlap(s.cidr, cidr))) return c.fail("InvalidSubnet.Conflict", `The CIDR '${cidr}' conflicts with another subnet`);
            const az = c.one("availability-zone") ?? azsOf(region)[Math.floor(a.rng() * azsOf(region).length)].name;
            if (!azsOf(region).some((z) => z.name === az)) return c.fail("InvalidParameterValue", `Value (${az}) for parameter availabilityZone is invalid. Subnets can currently only be created in the following availability zones: ${azsOf(region).map((z) => z.name).join(", ")}.`);
            const s = { id: `subnet-0${a.hex(16)}`, vpcId: v.id, region, cidr, az, mapPublicIp: false, isDefault: false, tags: tagSpec(c) };
            net.subnets.push(s);
            c.log("CreateSubnet", [{ type: "AWS::EC2::Subnet", name: s.id }]);
            return { data: { Subnet: { AvailabilityZone: az, CidrBlock: cidr, MapPublicIpOnLaunch: false, State: "available", SubnetId: s.id, VpcId: v.id, AvailableIpAddressCount: parseCidr(cidr)!.size - 5, ...tagsOut(s.tags) } }, extra: { subnet: s.id } };
        }
        case "modify-subnet-attribute": {
            const s = net.subnets.find((x) => x.id === c.one("subnet-id"));
            if (!s) return notFound("InvalidSubnetID.NotFound", "subnet ID", c.one("subnet-id"));
            if (c.flags["map-public-ip-on-launch"]) s.mapPublicIp = true;
            if (c.flags["no-map-public-ip-on-launch"]) s.mapPublicIp = false;
            return { data: undefined, lines: [] };
        }
        case "delete-vpc": {
            const v = vpcOf(c.one("vpc-id"));
            if (!v) return notFound("InvalidVpcID.NotFound", "vpc ID", c.one("vpc-id"));
            if (net.subnets.some((s) => s.vpcId === v.id) || net.igws.some((g) => g.vpcId === v.id)) return c.fail("DependencyViolation", `The vpc '${v.id}' has dependencies and cannot be deleted.`);
            net.vpcs = net.vpcs.filter((x) => x !== v);
            if (v.isDefault) a.memo[`noDefaultVpc:${region}`] = true;
            return { data: undefined, lines: [] };
        }
        // --- gateways and routes ---
        case "create-internet-gateway": {
            const g = { id: `igw-0${a.hex(16)}`, region, tags: tagSpec(c) };
            net.igws.push(g);
            c.log("CreateInternetGateway", [{ type: "AWS::EC2::InternetGateway", name: g.id }]);
            return { data: { InternetGateway: { Attachments: [], InternetGatewayId: g.id, OwnerId: ACCOUNT_ID, ...tagsOut(g.tags) } }, extra: { igw: g.id } };
        }
        case "attach-internet-gateway": {
            const g = net.igws.find((x) => x.id === c.one("internet-gateway-id"));
            const v = vpcOf(c.one("vpc-id"));
            if (!g) return notFound("InvalidInternetGatewayID.NotFound", "internetGateway ID", c.one("internet-gateway-id"));
            if (!v) return notFound("InvalidVpcID.NotFound", "vpc ID", c.one("vpc-id"));
            if (g.vpcId) return c.fail("Resource.AlreadyAssociated", `resource ${g.id} is already attached to network ${g.vpcId}`);
            if (net.igws.some((x) => x.vpcId === v.id)) return c.fail("InvalidParameterValue", `Network ${v.id} already has an internet gateway attached`);
            g.vpcId = v.id;
            c.log("AttachInternetGateway", [{ type: "AWS::EC2::InternetGateway", name: g.id }]);
            return { data: undefined, lines: [] };
        }
        case "describe-internet-gateways":
            return { data: { InternetGateways: inRegion(net.igws).map((g) => ({ Attachments: g.vpcId ? [{ State: "available", VpcId: g.vpcId }] : [], InternetGatewayId: g.id, ...tagsOut(g.tags) })) } };
        case "create-route-table": {
            const v = vpcOf(c.one("vpc-id"));
            if (!v) return notFound("InvalidVpcID.NotFound", "vpc ID", c.one("vpc-id"));
            const rt = { id: `rtb-0${a.hex(16)}`, vpcId: v.id, region, main: false, routes: [{ dest: v.cidr, target: "local" }], subnets: [], tags: tagSpec(c) };
            net.routeTables.push(rt);
            return { data: { RouteTable: { RouteTableId: rt.id, VpcId: v.id, Routes: [{ DestinationCidrBlock: v.cidr, GatewayId: "local", State: "active" }], Associations: [], ...tagsOut(rt.tags) } }, extra: { routeTable: rt.id } };
        }
        case "create-route":
        case "replace-route": {
            const rt = net.routeTables.find((r) => r.id === c.one("route-table-id"));
            if (!rt) return notFound("InvalidRouteTableID.NotFound", "routeTable ID", c.one("route-table-id"));
            const dest = c.one("destination-cidr-block");
            if (!dest || !parseCidr(dest)) return c.fail("InvalidParameterValue", "Value for parameter destinationCidrBlock is invalid.");
            const target = c.one("gateway-id") ?? c.one("nat-gateway-id");
            if (!target) return c.fail("MissingParameter", "The request must contain exactly one of gatewayId, natGatewayId, networkInterfaceId, vpcPeeringConnectionId or instanceId");
            if (target.startsWith("igw-")) {
                const g = net.igws.find((x) => x.id === target);
                if (!g) return notFound("InvalidGatewayID.NotFound", "gateway ID", target);
                if (g.vpcId !== rt.vpcId) return c.fail("InvalidParameterValue", `route table ${rt.id} and network gateway ${target} belong to different networks`);
            } else if (!net.nats.some((n) => n.id === target)) return notFound("InvalidNatGatewayID.NotFound", "natGateway ID", target);
            const existing = rt.routes.find((r) => r.dest === dest);
            if (existing && op === "create-route") return c.fail("RouteAlreadyExists", `The route identified by ${dest} already exists.`);
            if (existing) existing.target = target;
            else rt.routes.push({ dest, target });
            c.log(op === "create-route" ? "CreateRoute" : "ReplaceRoute", [{ type: "AWS::EC2::RouteTable", name: rt.id }]);
            return { data: { Return: true }, extra: { route: { rt: rt.id, dest, target } } };
        }
        case "associate-route-table": {
            const rt = net.routeTables.find((r) => r.id === c.one("route-table-id"));
            const s = net.subnets.find((x) => x.id === c.one("subnet-id"));
            if (!rt) return notFound("InvalidRouteTableID.NotFound", "routeTable ID", c.one("route-table-id"));
            if (!s) return notFound("InvalidSubnetID.NotFound", "subnet ID", c.one("subnet-id"));
            for (const r of net.routeTables) r.subnets = r.subnets.filter((x) => x !== s.id);
            rt.subnets.push(s.id);
            return { data: { AssociationId: `rtbassoc-0${a.hex(16)}`, AssociationState: { State: "associated" } }, extra: { assoc: { rt: rt.id, subnet: s.id } } };
        }
        case "describe-route-tables": {
            const fs = filters(c);
            const rts = inRegion(net.routeTables).filter((r) => matchFilter(fs, (n) => (n === "vpc-id" ? r.vpcId : n === "association.subnet-id" ? r.subnets : n === "association.main" ? String(r.main) : undefined)));
            return { data: { RouteTables: rts.map((r) => ({ RouteTableId: r.id, VpcId: r.vpcId, Routes: r.routes.map((x) => ({ DestinationCidrBlock: x.dest, ...(x.target.startsWith("nat-") ? { NatGatewayId: x.target } : { GatewayId: x.target }), State: "active" })), Associations: [...(r.main ? [{ Main: true, RouteTableId: r.id }] : []), ...r.subnets.map((s) => ({ Main: false, SubnetId: s, RouteTableId: r.id }))], ...tagsOut(r.tags) })) } };
        }
        case "allocate-address": {
            const e = { allocationId: `eipalloc-0${a.hex(16)}`, publicIp: publicIp(a), region };
            net.eips.push(e);
            return { data: { PublicIp: e.publicIp, AllocationId: e.allocationId, Domain: "vpc" }, extra: { eip: e.allocationId } };
        }
        case "create-nat-gateway": {
            const miss = required(c, "subnet-id");
            if (miss) return miss;
            const s = net.subnets.find((x) => x.id === c.one("subnet-id"));
            if (!s) return notFound("InvalidSubnetID.NotFound", "subnet ID", c.one("subnet-id"));
            const eip = net.eips.find((e) => e.allocationId === c.one("allocation-id"));
            if (!eip) return c.fail("MissingParameter", "A public NAT gateway needs an Elastic IP: --allocation-id (from aws ec2 allocate-address).");
            eip.associated = "nat";
            const n = { id: `nat-0${a.hex(16)}`, subnetId: s.id, vpcId: s.vpcId, region, state: "pending" as const, publicIp: eip.publicIp, created: a.now };
            net.nats.push(n);
            c.log("CreateNatGateway", [{ type: "AWS::EC2::NatGateway", name: n.id }]);
            return { data: { NatGateway: { NatGatewayId: n.id, SubnetId: s.id, VpcId: s.vpcId, State: "pending", ConnectivityType: "public", NatGatewayAddresses: [{ AllocationId: eip.allocationId, PublicIp: eip.publicIp }] } }, extra: { nat: n.id } };
        }
        case "describe-nat-gateways":
            return { data: { NatGateways: inRegion(net.nats).map((n) => ({ NatGatewayId: n.id, SubnetId: n.subnetId, VpcId: n.vpcId, State: n.state, NatGatewayAddresses: [{ PublicIp: n.publicIp }] })) } };
        case "delete-nat-gateway": {
            const n = net.nats.find((x) => x.id === c.one("nat-gateway-id"));
            if (!n) return notFound("NatGatewayNotFound", "natGateway ID", c.one("nat-gateway-id"));
            n.state = "deleted";
            return { data: { NatGatewayId: n.id } };
        }
        // --- security groups and network ACLs ---
        case "create-security-group": {
            const miss = required(c, "group-name", "description");
            if (miss) return miss;
            const vid = c.one("vpc-id") ?? net.vpcs.find((v) => v.region === region && v.isDefault)?.id;
            const v = vpcOf(vid);
            if (!v) return notFound("InvalidVpcID.NotFound", "vpc ID", vid);
            if (net.sgs.some((g) => g.vpcId === v.id && g.name === c.one("group-name"))) return c.fail("InvalidGroup.Duplicate", `The security group '${c.one("group-name")}' already exists for VPC '${v.id}'`);
            const g = { id: `sg-0${a.hex(16)}`, name: c.one("group-name")!, description: c.one("description")!, vpcId: v.id, region, ingress: [], egress: [{ proto: "-1", from: 0, to: 65535, cidr: "0.0.0.0/0" }], tags: tagSpec(c) };
            net.sgs.push(g);
            c.log("CreateSecurityGroup", [{ type: "AWS::EC2::SecurityGroup", name: g.id }]);
            return { data: { GroupId: g.id }, extra: { sg: g.id } };
        }
        case "authorize-security-group-ingress":
        case "authorize-security-group-egress":
        case "revoke-security-group-ingress":
        case "revoke-security-group-egress": {
            const g = net.sgs.find((x) => x.id === c.one("group-id") || (x.name === c.one("group-name") && x.region === region));
            if (!g) return notFound("InvalidGroup.NotFound", "security group", c.one("group-id") ?? c.one("group-name"));
            const proto = c.one("protocol") ?? (c.one("ip-permissions") ? "" : "tcp");
            const port = c.one("port") ?? "0-65535";
            const [from, to] = port.includes("-") ? port.split("-").map(Number) : [Number(port), Number(port)];
            const rule: Rule = { proto: proto === "all" ? "-1" : proto, from, to, ...(c.one("cidr") ? { cidr: c.one("cidr")! } : {}), ...(c.one("source-group") ? { sg: c.one("source-group")! } : {}) };
            if (!rule.cidr && !rule.sg) return c.fail("MissingParameter", "Either --cidr or --source-group is required (who may connect).");
            const rules = op.endsWith("ingress") ? g.ingress : g.egress;
            const same = (r: Rule) => r.proto === rule.proto && r.from === rule.from && r.to === rule.to && r.cidr === rule.cidr && r.sg === rule.sg;
            if (op.startsWith("authorize")) {
                if (rules.some(same)) return c.fail("InvalidPermission.Duplicate", `the specified rule "peer: ${rule.cidr ?? rule.sg}, TCP, from port: ${from}, to port: ${to}, ALLOW" already exists`);
                rules.push(rule);
            } else {
                const k = rules.findIndex(same);
                if (k < 0) return c.fail("InvalidPermission.NotFound", "The specified rule does not exist in this security group.");
                rules.splice(k, 1);
            }
            c.log(op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(""), [{ type: "AWS::EC2::SecurityGroup", name: g.id }]);
            return { data: op.startsWith("authorize") ? { Return: true, SecurityGroupRules: [{ SecurityGroupRuleId: `sgr-0${a.hex(16)}`, GroupId: g.id, IsEgress: op.endsWith("egress"), IpProtocol: rule.proto, FromPort: from, ToPort: to, ...(rule.cidr ? { CidrIpv4: rule.cidr } : { ReferencedGroupInfo: { GroupId: rule.sg } }) }] } : { Return: true }, extra: { sgRule: { sg: g.id, op, rule } } };
        }
        case "describe-security-groups": {
            const ids = list(c, "group-ids");
            const fs = filters(c);
            const gs = inRegion(net.sgs).filter((g) => (!ids.length || ids.includes(g.id)) && matchFilter(fs, (n) => (n === "vpc-id" ? g.vpcId : n === "group-name" ? g.name : undefined)));
            return { data: { SecurityGroups: gs.map((g) => ({ GroupId: g.id, GroupName: g.name, Description: g.description, VpcId: g.vpcId, OwnerId: ACCOUNT_ID, IpPermissions: g.ingress.map(ruleJson), IpPermissionsEgress: g.egress.map(ruleJson), ...tagsOut(g.tags) })) } };
        }
        case "describe-network-acls": {
            const fs = filters(c);
            const ns = inRegion(net.nacls).filter((n) => matchFilter(fs, (k) => (k === "vpc-id" ? n.vpcId : k === "association.subnet-id" ? n.subnets : k === "default" ? String(n.isDefault) : undefined)));
            const assoc = (n: (typeof net.nacls)[number]) => (n.isDefault ? net.subnets.filter((s) => s.vpcId === n.vpcId && !net.nacls.some((x) => x !== n && x.subnets.includes(s.id))).map((s) => s.id) : n.subnets);
            const entry = (e: (typeof net.nacls)[number]["entries"][number]) => ({ RuleNumber: e.num, Egress: e.egress, RuleAction: e.action, Protocol: e.proto === "tcp" ? "6" : e.proto === "udp" ? "17" : "-1", CidrBlock: e.cidr, ...(e.proto !== "-1" ? { PortRange: { From: e.from, To: e.to } } : {}) });
            return { data: { NetworkAcls: ns.map((n) => ({ NetworkAclId: n.id, VpcId: n.vpcId, IsDefault: n.isDefault, Entries: [...n.entries.map(entry), { RuleNumber: 32767, Egress: false, RuleAction: "deny", Protocol: "-1", CidrBlock: "0.0.0.0/0" }, { RuleNumber: 32767, Egress: true, RuleAction: "deny", Protocol: "-1", CidrBlock: "0.0.0.0/0" }], Associations: assoc(n).map((s) => ({ SubnetId: s, NetworkAclId: n.id })) })) } };
        }
        case "create-network-acl-entry":
        case "replace-network-acl-entry":
        case "delete-network-acl-entry": {
            const n = net.nacls.find((x) => x.id === c.one("network-acl-id"));
            if (!n) return notFound("InvalidNetworkAclID.NotFound", "network ACL ID", c.one("network-acl-id"));
            const num = Number(c.one("rule-number"));
            const egress = !!c.flags.egress;
            if (op === "delete-network-acl-entry") {
                const k = n.entries.findIndex((e) => e.num === num && e.egress === egress);
                if (k < 0) return c.fail("InvalidNetworkAclEntry.NotFound", `The network ACL entry identified by ${num} does not exist.`);
                n.entries.splice(k, 1);
                c.log("DeleteNetworkAclEntry", [{ type: "AWS::EC2::NetworkAcl", name: n.id }]);
                return { data: undefined, lines: [], extra: { naclDeleted: { nacl: n.id, num, egress } } };
            }
            const pr = c.one("port-range") ? shorthand(c.one("port-range")!) : { From: "0", To: "65535" };
            const proto = c.one("protocol") === "6" ? "tcp" : c.one("protocol") === "17" ? "udp" : c.one("protocol") === "-1" || c.one("protocol") === "all" ? "-1" : (c.one("protocol") ?? "-1");
            const e = { num, egress, action: (c.one("rule-action") ?? "allow") as "allow" | "deny", proto, from: Number(pr.From), to: Number(pr.To), cidr: c.one("cidr-block") ?? "0.0.0.0/0" };
            const k = n.entries.findIndex((x) => x.num === num && x.egress === egress);
            if (op === "create-network-acl-entry" && k >= 0) return c.fail("NetworkAclEntryAlreadyExists", `The network acl entry identified by ${num} already exists.`);
            if (k >= 0) n.entries[k] = e;
            else n.entries.push(e);
            return { data: undefined, lines: [] };
        }
        // --- images, types, key pairs, instances ---
        case "describe-images": {
            const fs = filters(c);
            const ids = list(c, "image-ids");
            const owners = list(c, "owners");
            const imgs = AMIS.filter((i) => (!ids.length || ids.includes(i.id)) && (!owners.length || owners.some((o) => o === i.owner || (o === "amazon" && i.owner === "amazon"))) && matchFilter(fs, (n) => (n === "name" ? i.name : n === "architecture" ? i.arch : n === "platform-details" ? i.platform : undefined)));
            return { data: { Images: imgs.map((i) => ({ ImageId: i.id, Name: i.name, Description: i.description, Architecture: i.arch, PlatformDetails: i.platform, OwnerId: i.owner === "amazon" ? "137112412989" : i.owner, ImageOwnerAlias: i.owner === "amazon" ? "amazon" : undefined, State: "available", RootDeviceType: "ebs", VirtualizationType: "hvm", Public: true })) } };
        }
        case "describe-instance-types": {
            const want = list(c, "instance-types");
            const ts = Object.entries(INSTANCE_TYPES).filter(([k]) => !want.length || want.includes(k));
            return { data: { InstanceTypes: ts.map(([k, t]) => ({ InstanceType: k, CurrentGeneration: true, FreeTierEligible: k === "t3.micro", ProcessorInfo: { SupportedArchitectures: [t.arch] }, VCpuInfo: { DefaultVCpus: t.vcpu }, MemoryInfo: { SizeInMiB: t.mem * 1024 }, BurstablePerformanceSupported: k.startsWith("t"), Family: t.family })) }, lines: undefined };
        }
        case "describe-spot-price-history": {
            const want = list(c, "instance-types");
            const types = want.length ? want : ["c7i.large"];
            const rows = types.flatMap((t) => azsOf(region).slice(0, 3).map((z, k) => ({ AvailabilityZone: z.name, InstanceType: t, ProductDescription: "Linux/UNIX", SpotPrice: (spotPrice(t) * (1 + k * 0.03)).toFixed(6), Timestamp: iamTime(a.now - k * 600) })));
            return { data: { SpotPriceHistory: rows }, extra: { spot: types.map((t) => ({ type: t, spot: spotPrice(t), onDemand: INSTANCE_TYPES[t]?.price })) } };
        }
        case "create-key-pair": {
            const miss = required(c, "key-name");
            if (miss) return miss;
            const n = c.one("key-name")!;
            if (net.keyPairs.some((k) => k.name === n && k.region === region)) return c.fail("InvalidKeyPair.Duplicate", `The keypair already exists`);
            const k = { name: n, id: `key-0${a.hex(16)}`, region, fingerprint: Array.from({ length: 20 }, () => a.hex(2)).join(":") };
            net.keyPairs.push(k);
            return { data: { KeyFingerprint: k.fingerprint, KeyMaterial: `-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA${a.hex(48, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")}\n…(practice key)…\n-----END RSA PRIVATE KEY-----`, KeyName: n, KeyPairId: k.id }, extra: { keyPair: n } };
        }
        case "describe-key-pairs":
            return { data: { KeyPairs: inRegion(net.keyPairs).map((k) => ({ KeyPairId: k.id, KeyFingerprint: k.fingerprint, KeyName: k.name, KeyType: "rsa" })) } };
        case "run-instances": {
            const miss = required(c, "image-id");
            if (miss) return miss;
            const count = Number(c.one("count") ?? 1);
            const market = c.one("instance-market-options") && /spot/i.test(c.one("instance-market-options")!) ? "spot" : "on-demand";
            const prof = c.one("iam-instance-profile") ? (shorthand(c.one("iam-instance-profile")!).Name ?? c.one("iam-instance-profile")) : undefined;
            if (prof && !a.role(prof)) return c.fail("InvalidParameterValue", `Value (${prof}) for parameter iamInstanceProfile.name is invalid. Invalid IAM Instance Profile name`);
            const made: Instance[] = [];
            for (let k = 0; k < count; k++) {
                const r = launchInstance(a, { region, type: c.one("instance-type") ?? "t3.micro", ami: c.one("image-id")!, subnetId: c.one("subnet-id"), sgIds: list(c, "security-group-ids"), keyName: c.one("key-name"), userData: textArg(c, "user-data"), profile: prof, market, tags: tagSpec(c) });
                if ("code" in r) return c.fail(r.code, r.message);
                made.push(r);
            }
            c.log("RunInstances", made.map((i) => ({ type: "AWS::EC2::Instance", name: i.id })));
            return { data: { Groups: [], Instances: made.map((i) => instanceJson(c, i)), OwnerId: ACCOUNT_ID, ReservationId: `r-0${a.hex(16)}` }, extra: { launched: made.map((i) => i.id), market } };
        }
        case "describe-instances": {
            const ids = list(c, "instance-ids");
            const fs = filters(c);
            const is = inRegion(net.instances).filter((i) => (!ids.length || ids.includes(i.id)) && matchFilter(fs, (n) => (n === "instance-state-name" ? i.state : n === "instance-type" ? i.type : n === "subnet-id" ? i.subnetId : n === "vpc-id" ? i.vpcId : n === "availability-zone" ? i.az : n.startsWith("tag:") ? i.tags[n.slice(4)] : undefined)));
            const missing = ids.find((x) => !net.instances.some((i) => i.id === x));
            if (missing) return c.fail("InvalidInstanceID.NotFound", `The instance ID '${missing}' does not exist`);
            return { data: { Reservations: is.map((i) => ({ ReservationId: `r-0${hashId(i.id).toLowerCase().slice(0, 16)}`, OwnerId: ACCOUNT_ID, Instances: [instanceJson(c, i)] })) }, extra: { instances: is.map((i) => ({ id: i.id, state: i.state, reason: i.stateReason?.code })) } };
        }
        case "stop-instances":
        case "start-instances":
        case "terminate-instances": {
            const ids = list(c, "instance-ids");
            if (!ids.length) return required(c, "instance-ids")!;
            const rows = [];
            for (const iid of ids) {
                const i = net.instances.find((x) => x.id === iid);
                if (!i) return c.fail("InvalidInstanceID.NotFound", `The instance ID '${iid}' does not exist`);
                const prev = i.state;
                if (op === "terminate-instances") terminate(a, i);
                else if (op === "stop-instances") {
                    if (i.market === "spot") return c.fail("UnsupportedOperation", `The instance '${iid}' is a Spot Instance and cannot be stopped this way.`);
                    if (i.state === "running" || i.state === "pending") {
                        i.state = "stopping";
                        i.changedAt = a.now;
                        i.stateReason = { code: "Client.UserInitiatedShutdown", message: "Client.UserInitiatedShutdown: User initiated shutdown" };
                    }
                } else if (i.state === "stopped") {
                    if (net.downAzs[i.az] !== undefined) return c.fail("InsufficientInstanceCapacity", `We currently do not have sufficient ${i.type} capacity in the Availability Zone you requested (${i.az}).`);
                    i.state = "pending";
                    i.changedAt = a.now;
                    i.stateReason = undefined;
                    if (net.subnets.find((s) => s.id === i.subnetId)?.mapPublicIp) i.publicIp = publicIp(a);
                }
                rows.push({ InstanceId: iid, CurrentState: { Code: STATE_CODES[i.state], Name: i.state }, PreviousState: { Code: STATE_CODES[prev], Name: prev } });
            }
            c.log(op === "stop-instances" ? "StopInstances" : op === "start-instances" ? "StartInstances" : "TerminateInstances", ids.map((x) => ({ type: "AWS::EC2::Instance", name: x })));
            return { data: { [op === "stop-instances" ? "StoppingInstances" : op === "start-instances" ? "StartingInstances" : "TerminatingInstances"]: rows }, extra: { changed: ids, op } };
        }
        case "reboot-instances": {
            const ids = list(c, "instance-ids");
            for (const iid of ids) {
                const i = net.instances.find((x) => x.id === iid);
                if (!i) return c.fail("InvalidInstanceID.NotFound", `The instance ID '${iid}' does not exist`);
                // A reboot restarts the OS, and the web server with it
                if (i.state === "running") {
                    i.webDown = false;
                    i.changedAt = a.now;
                }
            }
            c.log("RebootInstances", ids.map((x) => ({ type: "AWS::EC2::Instance", name: x })));
            return { data: undefined, lines: [], extra: { rebooted: ids } };
        }
        case "describe-volumes": {
            const fs = filters(c);
            const vs = inRegion(net.volumes).filter((v) => v.state !== "deleted" && matchFilter(fs, (n) => (n === "attachment.instance-id" ? v.attachedTo : n === "status" ? v.state : undefined)));
            return { data: { Volumes: vs.map((v) => ({ VolumeId: v.id, Size: v.size, VolumeType: v.type, AvailabilityZone: v.az, State: v.state, Encrypted: false, CreateTime: iamTime(v.created), Attachments: v.attachedTo ? [{ InstanceId: v.attachedTo, Device: v.device, State: "attached", DeleteOnTermination: v.deleteOnTermination }] : [] })) }, extra: { volumes: vs.map((v) => ({ id: v.id, state: v.state, on: v.attachedTo })) } };
        }
        // --- launch templates ---
        case "create-launch-template": {
            const miss = required(c, "launch-template-name", "launch-template-data");
            if (miss) return miss;
            const text = textArg(c, "launch-template-data");
            let d: any;
            try {
                d = JSON.parse(text ?? "");
            } catch {
                return { ok: false, verb: op, lines: [{ kind: "err", text: "Error parsing parameter '--launch-template-data': Invalid JSON" }], extra: {} };
            }
            if (d.UserData && !/^[A-Za-z0-9+/=\s]+$/.test(d.UserData)) return c.fail("InvalidUserData.Malformed", "Invalid BASE64 encoding of user data.");
            const n = c.one("launch-template-name")!;
            if (net.lts.some((l) => l.name === n && l.region === region)) return c.fail("InvalidLaunchTemplateName.AlreadyExistsException", `Launch template name already in use.`);
            const lt = { id: `lt-0${a.hex(16)}`, name: n, region, versions: [d] };
            net.lts.push(lt);
            c.log("CreateLaunchTemplate", [{ type: "AWS::EC2::LaunchTemplate", name: lt.id }]);
            return { data: { LaunchTemplate: { LaunchTemplateId: lt.id, LaunchTemplateName: n, DefaultVersionNumber: 1, LatestVersionNumber: 1, CreateTime: iamTime(a.now) } }, extra: { lt: n } };
        }
        case "describe-launch-templates":
            return { data: { LaunchTemplates: inRegion(net.lts).map((l) => ({ LaunchTemplateId: l.id, LaunchTemplateName: l.name, LatestVersionNumber: l.versions.length })) } };
        // --- Reachability Analyzer ---
        case "create-network-insights-path": {
            const miss = required(c, "source", "destination", "protocol");
            if (miss) return miss;
            const p = { id: `nip-0${a.hex(16)}`, source: c.one("source")!, destination: c.one("destination")!, protocol: c.one("protocol")!, port: c.one("destination-port") ? Number(c.one("destination-port")) : undefined, region };
            net.insightPaths.push(p);
            return { data: { NetworkInsightsPath: { NetworkInsightsPathId: p.id, Source: p.source, Destination: p.destination, Protocol: p.protocol, DestinationPort: p.port } }, extra: { path: p.id } };
        }
        case "start-network-insights-analysis": {
            const p = net.insightPaths.find((x) => x.id === c.one("network-insights-path-id"));
            if (!p) return notFound("InvalidNetworkInsightsPathId.NotFound", "network insights path", c.one("network-insights-path-id"));
            const an = { id: `nia-0${a.hex(16)}`, pathId: p.id, started: a.now };
            net.analyses.push(an);
            return { data: { NetworkInsightsAnalysis: { NetworkInsightsAnalysisId: an.id, NetworkInsightsPathId: p.id, Status: "running", StartDate: iamTime(a.now) } }, extra: { analysis: an.id } };
        }
        case "describe-network-insights-analyses": {
            const ids = list(c, "network-insights-analysis-ids");
            const ans = net.analyses.filter((x) => !ids.length || ids.includes(x.id));
            return {
                data: { NetworkInsightsAnalyses: ans.map((x) => ({ NetworkInsightsAnalysisId: x.id, NetworkInsightsPathId: x.pathId, Status: x.result ? "succeeded" : "running", ...(x.result ? { NetworkPathFound: x.result.found, Explanations: x.result.explanations.map((e) => ({ ExplanationCode: e.code, Explanation: e.detail })) } : {}) })) },
                extra: { analyses: ans.map((x) => ({ id: x.id, path: net.insightPaths.find((p) => p.id === x.pathId), found: x.result?.found, done: !!x.result })) },
            };
        }
        default:
            return ebsExtra(c, op) ?? unknownOp(c, "ec2", op);
    }
}

// ---------- elbv2 ----------
export function elbv2(c: Ctx, op: string): R {
    const { a, region } = c;
    const net = a.net;
    const deny = c.need(`elasticloadbalancing:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const lbJson = (l: (typeof net.lbs)[number]) => ({ LoadBalancerArn: l.arn, DNSName: l.dns, LoadBalancerName: l.name, Scheme: l.scheme, VpcId: l.vpcId, State: { Code: l.state }, Type: "application", AvailabilityZones: l.subnets.map((s) => ({ ZoneName: net.subnets.find((x) => x.id === s)?.az, SubnetId: s })), SecurityGroups: l.sgIds });
    switch (op) {
        case "create-load-balancer": {
            const miss = required(c, "name");
            if (miss) return miss;
            const subs = list(c, "subnets").map((s) => net.subnets.find((x) => x.id === s));
            if (subs.some((s) => !s)) return c.fail("SubnetNotFound", `One or more subnets ('${list(c, "subnets").join(", ")}') not found`);
            if (new Set(subs.map((s) => s!.az)).size < 2) return c.fail("ValidationError", "At least two subnets in two different Availability Zones must be specified");
            const n = c.one("name")!;
            if (net.lbs.some((l) => l.name === n && l.region === region)) return c.fail("DuplicateLoadBalancerName", "A load balancer with the same name already exists");
            const vpcId = subs[0]!.vpcId;
            const sgIds = list(c, "security-groups").length ? list(c, "security-groups") : [net.sgs.find((g) => g.vpcId === vpcId && g.name === "default")!.id];
            const lb = { arn: `arn:aws:elasticloadbalancing:${region}:${ACCOUNT_ID}:loadbalancer/app/${n}/${a.hex(16)}`, name: n, region, dns: `${n}-${String(Math.floor(a.rng() * 9e9) + 1e9)}.${region}.elb.amazonaws.com`, scheme: c.one("scheme") ?? "internet-facing", subnets: subs.map((s) => s!.id), sgIds, vpcId, state: "provisioning" as const, created: a.now, listeners: [], rr: 0 };
            net.lbs.push(lb);
            c.log("CreateLoadBalancer", [{ type: "AWS::ElasticLoadBalancingV2::LoadBalancer", name: lb.arn }]);
            return { data: { LoadBalancers: [lbJson(lb)] }, extra: { lb: lb.arn, dns: lb.dns } };
        }
        case "describe-load-balancers": {
            const names = list(c, "names");
            const ls = net.lbs.filter((l) => l.region === region && (!names.length || names.includes(l.name)));
            return { data: { LoadBalancers: ls.map(lbJson) } };
        }
        case "create-target-group": {
            const miss = required(c, "name", "protocol", "port", "vpc-id");
            if (miss) return miss;
            const n = c.one("name")!;
            const tg = { arn: `arn:aws:elasticloadbalancing:${region}:${ACCOUNT_ID}:targetgroup/${n}/${a.hex(16)}`, name: n, region, vpcId: c.one("vpc-id")!, port: Number(c.one("port")), protocol: c.one("protocol")!, path: c.one("health-check-path") ?? "/", targets: [] };
            net.tgs.push(tg);
            return { data: { TargetGroups: [{ TargetGroupArn: tg.arn, TargetGroupName: n, Protocol: tg.protocol, Port: tg.port, VpcId: tg.vpcId, HealthCheckPath: tg.path, HealthCheckIntervalSeconds: 30, HealthyThresholdCount: 5, UnhealthyThresholdCount: 2, TargetType: "instance" }] }, extra: { tg: tg.arn } };
        }
        case "describe-target-groups":
            return { data: { TargetGroups: net.tgs.filter((t) => t.region === region).map((t) => ({ TargetGroupArn: t.arn, TargetGroupName: t.name, Port: t.port, Protocol: t.protocol, LoadBalancerArns: net.lbs.filter((l) => l.listeners.some((x) => x.tg === t.arn)).map((l) => l.arn) })) } };
        case "register-targets":
        case "deregister-targets": {
            const tg = net.tgs.find((t) => t.arn === c.one("target-group-arn"));
            if (!tg) return c.fail("TargetGroupNotFound", `Target groups '${c.one("target-group-arn")}' not found`);
            const ids = (c.flags.targets ?? []).map((t) => shorthand(t).Id ?? t);
            for (const iid of ids) {
                const i = net.instances.find((x) => x.id === iid);
                if (!i) return c.fail("InvalidTarget", `The following targets are not in a running state and cannot be registered: '${iid}'`);
                if (op === "register-targets") {
                    if (!tg.targets.some((t) => t.id === iid)) tg.targets.push({ id: iid, registered: a.now });
                } else tg.targets = tg.targets.filter((t) => t.id !== iid);
            }
            return { data: undefined, lines: [], extra: { targets: ids } };
        }
        case "describe-target-health": {
            const tg = net.tgs.find((t) => t.arn === c.one("target-group-arn"));
            if (!tg) return c.fail("TargetGroupNotFound", `Target groups '${c.one("target-group-arn")}' not found`);
            const hs = tg.targets.filter((t) => net.instances.find((i) => i.id === t.id)?.state !== "terminated").map((t) => ({ t, h: targetHealth(a, tg, t) }));
            return { data: { TargetHealthDescriptions: hs.map(({ t, h }) => ({ Target: { Id: t.id, Port: tg.port }, HealthCheckPort: String(tg.port), TargetHealth: { State: h.state, ...(h.reason ? { Reason: h.reason, Description: h.description } : {}) } })) }, extra: { health: hs.map(({ t, h }) => ({ id: t.id, state: h.state, reason: h.reason })) } };
        }
        case "create-listener": {
            const miss = required(c, "load-balancer-arn", "protocol", "port", "default-actions");
            if (miss) return miss;
            const lb = net.lbs.find((l) => l.arn === c.one("load-balancer-arn"));
            if (!lb) return c.fail("LoadBalancerNotFound", "One or more load balancers not found");
            const act = shorthand(c.one("default-actions")!);
            const tg = net.tgs.find((t) => t.arn === act.TargetGroupArn);
            if (!tg) return c.fail("TargetGroupNotFound", `Target groups '${act.TargetGroupArn}' not found`);
            const port = Number(c.one("port"));
            if (lb.listeners.some((x) => x.port === port)) return c.fail("DuplicateListener", "A listener already exists on this port for this load balancer");
            const ls = { arn: lb.arn.replace(":loadbalancer/", ":listener/") + "/" + a.hex(16), port, protocol: c.one("protocol")!, tg: tg.arn };
            lb.listeners.push(ls);
            return { data: { Listeners: [{ ListenerArn: ls.arn, LoadBalancerArn: lb.arn, Port: port, Protocol: ls.protocol, DefaultActions: [{ Type: "forward", TargetGroupArn: tg.arn }] }] }, extra: { listener: ls.arn } };
        }
        default:
            return unknownOp(c, "elbv2", op);
    }
}

// ---------- autoscaling ----------
export function autoscaling(c: Ctx, op: string): R {
    const { a, region } = c;
    const net = a.net;
    const deny = c.need(`autoscaling:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const g = net.asgs.find((x) => x.name === c.one("auto-scaling-group-name") && x.region === region);
    const noGroup = () => c.fail("ValidationError", `AutoScalingGroup name not found - AutoScalingGroup '${c.one("auto-scaling-group-name")}' not found`);
    switch (op) {
        case "create-auto-scaling-group": {
            const miss = required(c, "auto-scaling-group-name", "min-size", "max-size");
            if (miss) return miss;
            if (g) return c.fail("AlreadyExists", `AutoScalingGroup by this name already exists - A group with the name ${g.name} already exists`);
            const ltSpec = shorthand(c.one("launch-template") ?? "");
            const lt = net.lts.find((l) => (l.name === ltSpec.LaunchTemplateName || l.id === ltSpec.LaunchTemplateId) && l.region === region);
            if (!lt) return c.fail("ValidationError", "You must use a valid fully-formed launch template. The specified launch template does not exist.");
            const min = Number(c.one("min-size"));
            const max = Number(c.one("max-size"));
            const desired = Number(c.one("desired-capacity") ?? min);
            if (desired < min || desired > max) return c.fail("ValidationError", `Desired capacity:${desired} must be between the specified min size:${min} and max size:${max}`);
            const subnets = list(c, "vpc-zone-identifier");
            if (!subnets.length) return c.fail("ValidationError", "Either AvailabilityZones or VPCZoneIdentifier must be specified");
            for (const s of subnets) if (!net.subnets.some((x) => x.id === s)) return c.fail("ValidationError", `The subnet ID '${s}' does not exist`);
            const tgArns = list(c, "target-group-arns");
            net.asgs.push({ name: c.one("auto-scaling-group-name")!, region, lt: lt.name, min, max, desired, subnets, tgArns, healthType: (c.one("health-check-type") as "EC2" | "ELB") ?? "EC2", grace: Number(c.one("health-check-grace-period") ?? 300), activities: [], policies: [], lastScale: -99, created: a.now });
            c.log("CreateAutoScalingGroup", [{ type: "AWS::AutoScaling::AutoScalingGroup", name: c.one("auto-scaling-group-name")! }]);
            return { data: undefined, lines: [], extra: { asg: c.one("auto-scaling-group-name") } };
        }
        case "describe-auto-scaling-groups": {
            const names = list(c, "auto-scaling-group-names");
            const gs = net.asgs.filter((x) => x.region === region && (!names.length || names.includes(x.name)));
            return {
                data: {
                    AutoScalingGroups: gs.map((x) => ({
                        AutoScalingGroupName: x.name,
                        LaunchTemplate: { LaunchTemplateName: x.lt, Version: "$Latest" },
                        MinSize: x.min,
                        MaxSize: x.max,
                        DesiredCapacity: x.desired,
                        HealthCheckType: x.healthType,
                        HealthCheckGracePeriod: x.grace,
                        VPCZoneIdentifier: x.subnets.join(","),
                        TargetGroupARNs: x.tgArns,
                        Instances: net.instances.filter((i) => i.asg === x.name && i.state !== "terminated").map((i) => ({ InstanceId: i.id, AvailabilityZone: i.az, LifecycleState: i.state === "pending" ? "Pending" : i.state === "running" ? "InService" : "Terminating", HealthStatus: i.state === "running" || i.state === "pending" ? "Healthy" : "Unhealthy", InstanceType: i.type })),
                    })),
                },
                extra: { groups: gs.map((x) => ({ name: x.name, desired: x.desired })) },
            };
        }
        case "describe-scaling-activities": {
            if (!g) return noGroup();
            const n = Number(c.one("max-items") ?? 10);
            return { data: { Activities: g.activities.slice(0, n).map((x) => ({ ActivityId: x.id, AutoScalingGroupName: g.name, Description: x.description, Cause: x.cause, StartTime: iamTime(x.time), StatusCode: x.status, Progress: 100 })) }, extra: { activities: g.activities.slice(0, n).map((x) => x.cause) } };
        }
        case "set-desired-capacity":
        case "update-auto-scaling-group": {
            if (!g) return noGroup();
            const min = c.one("min-size") ? Number(c.one("min-size")) : g.min;
            const max = c.one("max-size") ? Number(c.one("max-size")) : g.max;
            const d = c.one("desired-capacity") ? Number(c.one("desired-capacity")) : g.desired;
            if (d < min || d > max) return c.fail("ValidationError", `New SetDesiredCapacity value ${d} is ${d < min ? "below min" : "above max"} value ${d < min ? min : max} for the AutoScalingGroup.`);
            Object.assign(g, { min, max, desired: d });
            return { data: undefined, lines: [] };
        }
        case "put-scaling-policy": {
            if (!g) return noGroup();
            const cfgText = c.one("target-tracking-configuration")?.startsWith("file://") ? a.files[c.one("target-tracking-configuration")!.slice(7).replace(/^\.\//, "")] : c.one("target-tracking-configuration");
            let cfg: any;
            try {
                cfg = JSON.parse(cfgText ?? "");
            } catch {
                return { ok: false, verb: op, lines: [{ kind: "err", text: "Error parsing parameter '--target-tracking-configuration': Invalid JSON" }], extra: {} };
            }
            const metric = cfg?.PredefinedMetricSpecification?.PredefinedMetricType;
            if (metric !== "ASGAverageCPUUtilization") return c.fail("ValidationError", "This practice account supports PredefinedMetricType ASGAverageCPUUtilization.");
            const name = c.one("policy-name") ?? "cpu-target";
            g.policies = [...g.policies.filter((p) => p.name !== name), { name, target: Number(cfg.TargetValue ?? 50), metric }];
            return { data: { PolicyARN: `arn:aws:autoscaling:${region}:${ACCOUNT_ID}:scalingPolicy:${a.uuid()}:autoScalingGroupName/${g.name}:policyName/${name}`, Alarms: [{ AlarmName: `TargetTracking-${g.name}-AlarmHigh-${a.uuid()}` }, { AlarmName: `TargetTracking-${g.name}-AlarmLow-${a.uuid()}` }] }, extra: { policy: name } };
        }
        case "delete-auto-scaling-group": {
            if (!g) return noGroup();
            for (const i of net.instances.filter((x) => x.asg === g.name)) terminate(a, i);
            net.asgs = net.asgs.filter((x) => x !== g);
            return { data: undefined, lines: [] };
        }
        default:
            return unknownOp(c, "autoscaling", op);
    }
}

// ---------- lambda ----------
/** Run a tiny Python handler: understands return {"statusCode": …, "body": f"…{event['name']}…"} */
function runHandler(code: string, event: Record<string, unknown>): { ok: true; result: unknown } | { ok: false; error: string } {
    const sub = (t: string) => t.replace(/\{event(?:\[['"](\w+)['"]\]|\.get\(\s*['"](\w+)['"]\s*(?:,\s*['"]([^'"]*)['"])?\s*\))\}/g, (_m, k1: string, k2: string, d: string) => String(event[k1 ?? k2] ?? (k2 ? d ?? "None" : `KeyError:${k1}`)));
    const body = /["']body["']\s*:\s*f?["'](.*?)["']\s*[,}]/.exec(code)?.[1];
    if (body !== undefined) {
        const b = sub(body);
        const ke = /KeyError:(\w+)/.exec(b);
        if (ke) return { ok: false, error: `'${ke[1]}'` };
        return { ok: true, result: { statusCode: Number(/["']statusCode["']\s*:\s*(\d+)/.exec(code)?.[1] ?? 200), body: b } };
    }
    const ret = /return\s+f?["'](.*?)["']/.exec(code)?.[1];
    return { ok: true, result: ret !== undefined ? sub(ret) : null };
}

export function lambda(c: Ctx, op: string): R {
    const { a, region } = c;
    const net = a.net;
    const deny = c.need(`lambda:${op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("")}`, "*");
    if (deny) return deny;
    const fn = net.fns.find((f) => f.name === c.one("function-name") && f.region === region);
    const fnJson = (f: (typeof net.fns)[number]) => ({ FunctionName: f.name, FunctionArn: f.arn, Runtime: f.runtime, Role: f.role, Handler: f.handler, CodeSize: JSON.stringify(f.code).length, Timeout: f.timeout, MemorySize: f.memory, LastModified: iamTime(f.created).replace("+00:00", ".000+0000"), State: "Active", Architectures: ["x86_64"], PackageType: "Zip" });
    const notFound = () => c.fail("ResourceNotFoundException", `Function not found: arn:aws:lambda:${region}:${ACCOUNT_ID}:function:${c.one("function-name")}`);
    switch (op) {
        case "create-function": {
            const miss = required(c, "function-name", "role", "runtime", "handler", "zip-file");
            if (miss) return miss;
            if (fn) return c.fail("ResourceConflictException", `Function already exist: ${fn.name}`);
            const roleName = c.one("role")!.split("/").pop()!;
            const role = a.role(roleName);
            const trustsLambda = role && [role.trust.Statement].flat().some((s) => s.Effect === "Allow" && [s.Principal?.Service].flat().includes("lambda.amazonaws.com"));
            if (!trustsLambda) return c.fail("InvalidParameterValueException", "The role defined for the function cannot be assumed by Lambda.");
            const zip = a.files[c.one("zip-file")!.replace(/^fileb?:\/\//, "").replace(/^\.\//, "")];
            if (zip === undefined) return { ok: false, verb: op, lines: [{ kind: "err", text: `Error parsing parameter '--zip-file': Unable to load paramfile ${c.one("zip-file")}: [Errno 2] No such file or directory` }], extra: {} };
            if (!zip.startsWith("PK-SIM:")) return c.fail("InvalidParameterValueException", "Could not unzip uploaded file. Please check your file, then try to upload again.");
            const f = { name: c.one("function-name")!, arn: `arn:aws:lambda:${region}:${ACCOUNT_ID}:function:${c.one("function-name")}`, region, runtime: c.one("runtime")!, handler: c.one("handler")!, role: c.one("role")!, code: JSON.parse(zip.slice(7)), memory: Number(c.one("memory-size") ?? 128), timeout: Number(c.one("timeout") ?? 3), created: a.now, invocations: 0 };
            net.fns.push(f);
            c.log("CreateFunction20150331", [{ type: "AWS::Lambda::Function", name: f.arn }]);
            return { data: fnJson(f), extra: { fn: f.name } };
        }
        case "list-functions":
            return { data: { Functions: net.fns.filter((f) => f.region === region).map(fnJson) } };
        case "get-function":
            if (!fn) return notFound();
            return { data: { Configuration: fnJson(fn), Code: { RepositoryType: "S3", Location: `https://awslambda-${region}-tasks.s3.${region}.amazonaws.com/snapshots/${ACCOUNT_ID}/${fn.name}-${a.hex(8)}?versionId=…` } } };
        case "delete-function":
            if (!fn) return notFound();
            net.fns = net.fns.filter((f) => f !== fn);
            return { data: undefined, lines: [] };
        case "invoke": {
            if (!fn) return notFound();
            // The outfile is positional; options before it take one value each
            let outFile = c.pos[c.pos.length - 1];
            for (const k of ["payload", "function-name", "cli-binary-format", "invocation-type", "log-type", "qualifier"]) if ((c.flags[k]?.length ?? 0) > 1) outFile = c.flags[k][c.flags[k].length - 1];
            if (!outFile) return { ok: false, verb: op, lines: [{ kind: "err", text: "aws: error: the following arguments are required: outfile" }], extra: {} };
            const raw = c.one("payload") ?? "{}";
            // CLI v2 expects base64 payloads unless you say the payload is raw JSON
            if (c.one("cli-binary-format") !== "raw-in-base64-out" && raw.trim().startsWith("{")) return { ok: false, verb: op, lines: [{ kind: "err", text: "" }, { kind: "err", text: "Invalid base64: \"" + raw + "\"" }, { kind: "info", text: "(AWS CLI v2 expects --payload in base64. Add --cli-binary-format raw-in-base64-out to send JSON as it is.)" }], extra: { base64: true } };
            let event: Record<string, unknown> = {};
            try {
                event = JSON.parse(raw);
            } catch {
                return c.fail("InvalidRequestContentException", "Could not parse request body into json");
            }
            const [mod, handler] = fn.handler.split(".");
            const code = fn.code[`${mod}.py`] ?? fn.code[`${mod}.mjs`] ?? fn.code[`${mod}.js`];
            fn.invocations++;
            a.memo[`lastInvoke:${fn.name}`] = a.now;
            let payload: unknown;
            let fnError: string | undefined;
            if (code === undefined) {
                payload = { errorMessage: `Unable to import module '${mod}': No module named '${mod}'`, errorType: "Runtime.ImportModuleError", requestId: a.uuid(), stackTrace: [] };
                fnError = "Unhandled";
            } else if (!new RegExp(`def\\s+${handler}\\s*\\(|(exports\\.|export\\s+const\\s+|async\\s+function\\s+)${handler}`).test(code)) {
                payload = { errorMessage: `Handler '${handler}' missing on module '${mod}'`, errorType: "Runtime.HandlerNotFound", requestId: a.uuid(), stackTrace: [] };
                fnError = "Unhandled";
            } else {
                const r = runHandler(code, event);
                if (r.ok) payload = r.result;
                else {
                    payload = { errorMessage: r.error, errorType: "KeyError", requestId: a.uuid(), stackTrace: [`  File "/var/task/${mod}.py", line 3, in ${handler}\n`] };
                    fnError = "Unhandled";
                }
            }
            a.writeFile(outFile.replace(/^\.\//, ""), JSON.stringify(payload) + "\n");
            return { data: { StatusCode: 200, ...(fnError ? { FunctionError: fnError } : {}), ExecutedVersion: "$LATEST" }, extra: { invoked: fn.name, payload, fnError, outFile } };
        }
        default:
            return unknownOp(c, "lambda", op);
    }
}

// ---------- fis (AWS Fault Injection Service) ----------
export function fis(c: Ctx, op: string): R {
    const { a, region } = c;
    const net = a.net;
    switch (op) {
        case "list-experiment-templates":
            return { data: { experimentTemplates: net.fisTemplates.filter((t) => t.region === region).map((t) => ({ id: t.id, description: t.description, creationTime: iamTime(0) })) } };
        case "start-experiment": {
            const deny = c.need("fis:StartExperiment", "*");
            if (deny) return deny;
            const t = net.fisTemplates.find((x) => x.id === c.one("experiment-template-id"));
            if (!t) return c.fail("ResourceNotFoundException", `Experiment template ${c.one("experiment-template-id")} not found.`);
            const e = { id: `EXP${a.hex(14, "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")}`, template: t.id, state: "initiating" as const, started: a.now, az: t.az, duration: t.duration };
            net.experiments.push(e);
            c.log("StartExperiment", [{ type: "AWS::FIS::Experiment", name: e.id }]);
            return { data: { experiment: { id: e.id, experimentTemplateId: t.id, state: { status: "initiating", reason: "Experiment is initiating." }, startTime: iamTime(a.now) } }, extra: { experiment: e.id, az: t.az } };
        }
        case "get-experiment": {
            const e = net.experiments.find((x) => x.id === c.one("id"));
            if (!e) return c.fail("ResourceNotFoundException", `Experiment ${c.one("id")} not found.`);
            return { data: { experiment: { id: e.id, experimentTemplateId: e.template, state: { status: e.state }, startTime: iamTime(e.started) } } };
        }
        default:
            return unknownOp(c, "fis", op);
    }
}
