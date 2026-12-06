import type { Cluster } from "./cluster";
import type { Obj } from "./model";
import { fmtDate } from "./helm";
import { parseArgs, flag, hasFlag, table, type Line, type Out } from "./kubectl";
import { TICK_SECONDS } from "./cluster";
import { ADDON_VERSIONS, VERSIONS, kubeletMinorOf, minor } from "./aws";

const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });
const log = (c: Cluster, text: string) => out(`${fmtDate(c.now).slice(11, 19)} [ℹ]  ${text}`);

export function eksctl(c: Cluster, tokens: string[]): Out {
    const a = parseArgs(tokens);
    const [verb = "", what = ""] = a.pos;
    const ng = c.nodegroup;
    const base: Out = { lines: [], ok: true, verb, resource: what };
    const fail = (t: string): Out => ({ ...base, ok: false, lines: [err(t)] });
    const cluster = flag(a, "cluster");
    if (cluster && cluster !== c.clusterName) return fail(`Error: cluster "${cluster}" not found. Your cluster is called ${c.clusterName}.`);
    if (verb === "get" && what === "cluster") {
        return { ...base, lines: table([["NAME", "REGION", "EKSCTL CREATED"], [c.clusterName, "us-east-1", "True"]]) };
    }
    if (verb === "get" && (what === "nodegroup" || what === "nodegroups" || what === "ng")) {
        return { ...base, lines: table([["CLUSTER", "NODEGROUP", "STATUS", "MIN SIZE", "MAX SIZE", "DESIRED CAPACITY", "INSTANCE TYPE"], [c.clusterName, ng.name, "ACTIVE", String(ng.min), String(ng.max), String(ng.desired), ng.instanceType]]) };
    }
    if (verb === "scale" && (what === "nodegroup" || what === "ng")) {
        const name = flag(a, "name") ?? a.pos[2];
        if (!name) return fail("Error: --name must be set");
        if (name !== ng.name) return fail(`Error: nodegroup "${name}" not found. Your node group is ${ng.name}. (Karpenter nodes are not in a node group.)`);
        const nodes = flag(a, "nodes");
        const min = flag(a, "nodes-min");
        const max = flag(a, "nodes-max");
        if (nodes === undefined && min === undefined && max === undefined) return fail("Error: at least one of --nodes, --nodes-min or --nodes-max must be set");
        const next = { ...ng, min: min ? Number(min) : ng.min, max: max ? Number(max) : ng.max, desired: nodes ? Number(nodes) : ng.desired };
        if ([next.min, next.max, next.desired].some((n) => !Number.isInteger(n) || n < 0)) return fail("Error: --nodes, --nodes-min and --nodes-max must be whole numbers");
        if (next.min > next.max) return fail(`Error: minimum number of nodes (${next.min}) cannot be greater than the maximum (${next.max})`);
        if (nodes !== undefined && (next.desired > next.max || next.desired < next.min)) {
            const hint = next.desired > next.max ? `greater than max-size (${next.max}). Raise it with --nodes-max=${next.desired}` : `less than min-size (${next.min}). Lower it with --nodes-min=${next.desired}`;
            return fail(`Error: failed to scale nodegroup ${ng.name} for cluster ${c.clusterName}: given --nodes value (${next.desired}) is ${hint}`);
        }
        next.desired = Math.min(next.max, Math.max(next.min, next.desired));
        Object.assign(ng, next);
        return { ...base, lines: [log(c, `scaling nodegroup "${ng.name}" in cluster ${c.clusterName}`), log(c, "initiated scaling of nodegroup"), log(c, `to see the status of the scaling run: kubectl get nodes`)] };
    }
    if (what === "addon" || what === "addons") {
        if (!cluster) return fail("Error: --cluster must be set");
        if (verb === "get") {
            const rec = ADDON_VERSIONS[c.k8sVersion] ?? {};
            return {
                ...base,
                lines: table([
                    ["NAME", "VERSION", "STATUS", "ISSUES", "IAMROLE", "UPDATE AVAILABLE", "CONFIGURATION VALUES"],
                    ...c.addons.map((x) => [x.name, x.version, "ACTIVE", "0", x.name === "aws-ebs-csi-driver" ? "arn:aws:iam::111122223333:role/AmazonEKS_EBS_CSI_DriverRole" : "", rec[x.name] && rec[x.name] !== x.version ? rec[x.name] : "", x.name === "vpc-cni" && c.networkPolicyEnabled ? '{"enableNetworkPolicy":"true"}' : ""]),
                ]),
            };
        }
        const name = flag(a, "name");
        if (!name) return fail("Error: --name is required");
        const known = ADDONS[name];
        if (verb === "create") {
            if (!known) return fail(`Error: addon "${name}" is not available to install in this practice cluster. Try: aws-ebs-csi-driver or eks-pod-identity-agent`);
            if (c.addons.some((x) => x.name === name)) return fail(`Error: addon ${name} already exists`);
            known.install(c);
            c.addons.push({ name, version: ADDON_VERSIONS[c.k8sVersion]?.[name] ?? known.version });
            return {
                ...base,
                lines: [
                    log(c, `Kubernetes version "1.30" in use by cluster "${c.clusterName}"`),
                    log(c, `creating addon: ${name}`),
                    log(c, `successfully created addon: ${name}`),
                    ...(known.note ? [{ kind: "info" as const, text: known.note }] : []),
                ],
            };
        }
        if (verb === "update") {
            const addon = c.addons.find((x) => x.name === name);
            if (!addon) return fail(`Error: addon ${name} not found. Create it first with eksctl create addon`);
            const lines = [log(c, `Kubernetes version "${c.k8sVersion}" in use by cluster "${c.clusterName}"`)];
            const cfg = flag(a, "configuration-values");
            if (cfg) {
                let parsed: Record<string, unknown>;
                try {
                    parsed = JSON.parse(cfg);
                } catch {
                    return fail(`Error: --configuration-values must be JSON, e.g. '{"enableNetworkPolicy": "true"}'`);
                }
                if (name !== "vpc-cni" || !("enableNetworkPolicy" in parsed)) return fail(`Error: configuration for ${name} is not supported in this practice cluster. Try vpc-cni with '{"enableNetworkPolicy": "true"}'`);
                c.networkPolicyEnabled = String(parsed.enableNetworkPolicy) === "true";
                lines.push(log(c, `updating addon ${name} configuration`), { kind: "info", text: c.networkPolicyEnabled ? "The VPC CNI now runs its network policy agent on every node: NetworkPolicies are enforced from now on." : "NetworkPolicies are no longer enforced." });
            }
            const want = flag(a, "version");
            const rec = ADDON_VERSIONS[c.k8sVersion]?.[name];
            const target = !want || want === "latest" ? rec : want;
            if (want || !cfg) {
                if (!target) return fail(`Error: no version of ${name} is available for Kubernetes ${c.k8sVersion}`);
                const known = Object.values(ADDON_VERSIONS).map((m) => m[name]);
                if (!known.includes(target)) return fail(`Error: addon version ${target} is not available for ${name}. Recommended for ${c.k8sVersion}: ${rec}`);
                if (target === addon.version) lines.push(log(c, `addon ${name} is already at ${target}`));
                else {
                    addon.version = target;
                    setAddonImage(c, name, target);
                    lines.push(log(c, `updating addon ${name} to ${target}`), log(c, `addon "${name}" active`));
                }
            }
            c.touch();
            return { ...base, lines };
        }
        if (verb === "delete") {
            if (!c.addons.some((x) => x.name === name)) return fail(`Error: addon ${name} not found`);
            c.addons = c.addons.filter((x) => x.name !== name);
            for (const o of c.objs.filter((x) => x.metadata.labels?.["app.kubernetes.io/part-of"] === name)) c.remove(o);
            return { ...base, lines: [log(c, `deleting addon: ${name}`), log(c, `deleted addon: ${name}`)] };
        }
    }
    if (verb === "upgrade" && what === "cluster") {
        const name = flag(a, "name") ?? flag(a, "cluster");
        if (name !== c.clusterName) return fail(name ? `Error: cluster "${name}" not found` : "Error: --name must be set");
        if (c.controlPlane.status === "UPDATING") return fail(`Error: cluster "${c.clusterName}" is already being updated to ${c.controlPlane.target}`);
        const target = flag(a, "version") ?? VERSIONS[VERSIONS.indexOf(c.k8sVersion) + 1];
        if (!VERSIONS.includes(target ?? "")) return fail(`Error: Kubernetes version ${target} is not supported. Available: ${VERSIONS.join(", ")}`);
        if (minor(target) <= minor(c.k8sVersion)) return fail(`Error: cannot upgrade to ${target}: the cluster is already at ${c.k8sVersion}`);
        if (minor(target) - minor(c.k8sVersion) > 1) return fail(`Error: upgrading more than one Kubernetes version minor at a time is not supported. Upgrade to ${VERSIONS[VERSIONS.indexOf(c.k8sVersion) + 1]} first`);
        const old = c.list("Node").filter((n) => minor(c.k8sVersion) - kubeletMinorOf(n) >= 2);
        if (old.length) return fail(`Error: ${old.length} node(s) run kubelet more than 2 minor versions behind. Upgrade the nodes before the control plane, or the skew becomes unsupported`);
        if (!hasFlag(a, "approve")) {
            return { ...base, lines: [log(c, `(plan) would upgrade cluster "${c.clusterName}" control plane from current version "${c.k8sVersion}" to "${target}"`), { kind: "info", text: "no changes were applied, run again with '--approve' to apply the changes" }] };
        }
        c.controlPlane = { status: "UPDATING", target, readyAt: c.now + 8 * TICK_SECONDS };
        c.touch();
        return {
            ...base,
            lines: [
                log(c, `will upgrade cluster "${c.clusterName}" control plane from current version "${c.k8sVersion}" to "${target}"`),
                log(c, "waiting for the control plane to be upgraded (this takes about 10 minutes on AWS, much less here)..."),
                { kind: "info", text: "The API stays up during the upgrade: AWS replaces the control plane instances one at a time. Check progress with aws eks describe-cluster --name my-cluster." },
            ],
        };
    }
    if (verb === "upgrade" && (what === "nodegroup" || what === "ng")) {
        const name = flag(a, "name");
        if (name !== ng.name) return fail(name ? `Error: nodegroup "${name}" not found` : "Error: --name must be set");
        const target = flag(a, "kubernetes-version") ?? c.k8sVersion;
        if (!VERSIONS.includes(target)) return fail(`Error: Kubernetes version ${target} is not supported`);
        if (minor(target) > minor(c.k8sVersion)) return fail(`Error: nodegroup version ${target} can't be newer than the control plane (${c.k8sVersion}). Upgrade the cluster first`);
        if (c.controlPlane.status === "UPDATING") return fail("Error: the control plane is being upgraded. Wait until it's ACTIVE");
        if (target === ng.version) return { ...base, lines: [log(c, `nodegroup "${ng.name}" is already at version ${target}`)] };
        ng.version = target;
        c.touch();
        return {
            ...base,
            lines: [
                log(c, `upgrading nodegroup version: ${ng.name} to ${target}`),
                log(c, "managed nodegroup rolling update: launch a new node, drain an old one (PodDisruptionBudgets are respected), repeat"),
                { kind: "info", text: "Watch it with kubectl get nodes. Old nodes show SchedulingDisabled while they are drained." },
            ],
        };
    }
    return fail("Try: eksctl get cluster | eksctl get nodegroup | eksctl scale nodegroup --cluster=my-cluster --name=workers --nodes=3 | eksctl create addon --name aws-ebs-csi-driver --cluster my-cluster");
}

// EKS add-ons the game knows how to install
const ADDONS: Record<string, { version: string; install: (c: Cluster) => void; note?: string }> = {
    "aws-ebs-csi-driver": {
        version: "v1.35.0-eksbuild.1",
        note: "In a real cluster the driver also needs an IAM role so it may create EBS volumes (--service-account-role-arn, or EKS Pod Identity). World 10 covers that. Here it's done for you.",
        install: (c) => {
            const labels = { "app.kubernetes.io/name": "aws-ebs-csi-driver", "app.kubernetes.io/part-of": "aws-ebs-csi-driver" };
            const tpl = (app: string, cpu: string) => ({
                metadata: { labels: { ...labels, app } },
                spec: { containers: [{ name: "ebs-plugin", image: "public.ecr.aws/ebs-csi-driver/aws-ebs-csi-driver:v1.35.0", resources: { requests: { cpu, memory: "40Mi" } } }] },
            });
            c.create({ apiVersion: "apps/v1", kind: "Deployment", metadata: { name: "ebs-csi-controller", namespace: "kube-system", labels } as unknown as Obj["metadata"], spec: { replicas: 2, selector: { matchLabels: { app: "ebs-csi-controller" } }, template: tpl("ebs-csi-controller", "10m") } });
            c.create({ apiVersion: "apps/v1", kind: "DaemonSet", metadata: { name: "ebs-csi-node", namespace: "kube-system", labels } as unknown as Obj["metadata"], spec: { selector: { matchLabels: { app: "ebs-csi-node" } }, template: tpl("ebs-csi-node", "10m") } });
        },
    },
    "eks-pod-identity-agent": {
        version: "v1.3.2-eksbuild.2",
        install: (c) => {
            const labels = { "app.kubernetes.io/name": "eks-pod-identity-agent", "app.kubernetes.io/part-of": "eks-pod-identity-agent" };
            c.create({ apiVersion: "apps/v1", kind: "DaemonSet", metadata: { name: "eks-pod-identity-agent", namespace: "kube-system", labels } as unknown as Obj["metadata"], spec: { selector: { matchLabels: { app: "eks-pod-identity-agent" } }, template: { metadata: { labels: { ...labels, app: "eks-pod-identity-agent" } }, spec: { containers: [{ name: "agent", image: "public.ecr.aws/eks/eks-pod-identity-agent:v0.1.10", resources: { requests: { cpu: "25m" } } }] } } } });
        },
    },
};

/** Updating an add-on rolls out its new image (kube-proxy and vpc-cni are DaemonSets, coredns a Deployment). */
function setAddonImage(c: Cluster, name: string, version: string) {
    const tag = version.split("-")[0];
    const targets: Record<string, [string, string, string]> = {
        "kube-proxy": ["DaemonSet", "kube-proxy", `public.ecr.aws/eks/kube-proxy:${tag}`],
        "vpc-cni": ["DaemonSet", "aws-node", `public.ecr.aws/eks/aws-node:${tag}`],
        coredns: ["Deployment", "coredns", `public.ecr.aws/eks/coredns:${tag}`],
    };
    const t = targets[name];
    if (!t) return;
    const [kind, objName, image] = t;
    if (c.get(kind, "kube-system", objName)) c.update(kind, "kube-system", objName, (o) => (o.spec.template.spec.containers[0].image = image));
}
