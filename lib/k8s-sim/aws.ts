/* eslint-disable @typescript-eslint/no-explicit-any */
// The AWS side of EKS: IAM identities, EKS access entries, Pod Identity, S3 buckets,
// cluster versions and upgrade insights, plus the `aws` command.

import type { Cluster } from "./cluster";
import type { Obj } from "./model";

export const ACCOUNT = "111122223333";
export const roleArn = (name: string) => `arn:aws:iam::${ACCOUNT}:role/${name}`;
export const POLICY_PREFIX = "arn:aws:eks::aws:cluster-access-policy/";

/** Local AWS CLI profiles. Each one signs in as an IAM role. */
export const PROFILES: Record<string, { role: string; session: string }> = {
    default: { role: "captain-admin", session: "captain" },
    priya: { role: "priya-dev", session: "priya" },
};

/** IAM roles in the account, and which S3 buckets each may read. "*" means all, plus listing buckets. */
export const ROLES: Record<string, { s3: string[]; eksAdmin: boolean; trust: string }> = {
    "captain-admin": { s3: ["*"], eksAdmin: true, trust: "users in this account" },
    "priya-dev": { s3: [], eksAdmin: false, trust: "users in this account" },
    "reports-s3-read": { s3: ["captain-reports"], eksAdmin: false, trust: "pods.eks.amazonaws.com" },
};

export const BUCKETS: Record<string, { files: [string, number][]; created: string }> = {
    "captain-reports": {
        created: "2024-11-02 10:14:51",
        files: [
            ["daily-2025-01-04.csv", 48213],
            ["daily-2025-01-05.csv", 47790],
            ["daily-2025-01-06.csv", 49102],
        ],
    },
    "captain-payroll": { created: "2024-06-20 08:01:12", files: [["salaries-2024.xlsx", 88001]] },
};

export type AccessPolicy = { policyArn: string; scope: { type: "cluster" | "namespace"; namespaces?: string[] } };
export type AccessEntry = { principalArn: string; username: string; kubernetesGroups: string[]; type: string; policies: AccessPolicy[]; createdAt: number };
export type PodIdentityAssociation = { associationId: string; namespace: string; serviceAccount: string; roleArn: string; createdAt: number };

export const initialAccessEntries = (): AccessEntry[] => [
    {
        // The IAM role that created the cluster gets cluster admin through an access entry
        principalArn: roleArn("captain-admin"),
        username: `arn:aws:sts::${ACCOUNT}:assumed-role/captain-admin/{{SessionName}}`,
        kubernetesGroups: [],
        type: "STANDARD",
        policies: [{ policyArn: POLICY_PREFIX + "AmazonEKSClusterAdminPolicy", scope: { type: "cluster" } }],
        createdAt: 0,
    },
];

/** EKS access policy → the built-in ClusterRole with the same permissions */
export const POLICY_ROLE: Record<string, string> = {
    AmazonEKSClusterAdminPolicy: "cluster-admin",
    AmazonEKSAdminPolicy: "admin",
    AmazonEKSEditPolicy: "edit",
    AmazonEKSViewPolicy: "view",
};

// ---------- Kubernetes versions ----------
export const VERSIONS = ["1.29", "1.30", "1.31", "1.32"];
export const KUBELET: Record<string, string> = { "1.29": "v1.29.8-eks-a737599", "1.30": "v1.30.4-eks-a737599", "1.31": "v1.31.2-eks-7f9249a", "1.32": "v1.32.0-eks-aeac579" };
export const SERVER: Record<string, string> = { "1.29": "v1.29.10-eks-7f9249a", "1.30": "v1.30.6-eks-7f9249a", "1.31": "v1.31.2-eks-7f9249a", "1.32": "v1.32.0-eks-5ca49cb" };
/** The add-on version EKS recommends for each Kubernetes version */
export const ADDON_VERSIONS: Record<string, Record<string, string>> = {
    "1.30": { coredns: "v1.11.1-eksbuild.9", "kube-proxy": "v1.30.0-eksbuild.3", "vpc-cni": "v1.18.3-eksbuild.1", "aws-ebs-csi-driver": "v1.35.0-eksbuild.1", "eks-pod-identity-agent": "v1.3.2-eksbuild.2" },
    "1.31": { coredns: "v1.11.3-eksbuild.1", "kube-proxy": "v1.31.2-eksbuild.3", "vpc-cni": "v1.19.0-eksbuild.1", "aws-ebs-csi-driver": "v1.37.0-eksbuild.1", "eks-pod-identity-agent": "v1.3.4-eksbuild.1" },
    "1.32": { coredns: "v1.11.4-eksbuild.2", "kube-proxy": "v1.32.0-eksbuild.2", "vpc-cni": "v1.19.2-eksbuild.1", "aws-ebs-csi-driver": "v1.38.1-eksbuild.1", "eks-pod-identity-agent": "v1.3.4-eksbuild.1" },
};
export const minor = (v: string) => Number(v.replace(/^v/, "").split(".")[1]);
export const kubeletMinorOf = (node: Obj) => minor(node.status.nodeInfo.kubeletVersion);

// ---------- identities ----------
export const stsArn = (role: string, session: string) => `arn:aws:sts::${ACCOUNT}:assumed-role/${role}/${session}`;

export function callerOf(c: Cluster): { role: string; session: string; arn: string; principal: string } {
    const p = PROFILES[c.awsProfile] ?? PROFILES.default;
    return { ...p, arn: stsArn(p.role, p.session), principal: roleArn(p.role) };
}

/** Credentials a pod gets from EKS Pod Identity, or the error the AWS CLI would print. */
export function podCredentials(c: Cluster, pod: Obj): { role: string; arn: string } | { error: string } {
    const env = Object.fromEntries((pod.spec.containers[0].env ?? []).map((e: any) => [e.name, e.value]));
    if (!env.AWS_CONTAINER_CREDENTIALS_FULL_URI) return { error: 'Unable to locate credentials. You can configure credentials by running "aws configure".' };
    const agent = c.list("Pod", "kube-system").find((p) => p.metadata.name.startsWith("eks-pod-identity-agent") && p.spec.nodeName === pod.spec.nodeName && p.status?.phase === "Running");
    if (!agent) return { error: 'Error when retrieving credentials from container-role: Error retrieving metadata: Could not connect to the endpoint URL: "http://169.254.170.23/v1/credentials"' };
    const assoc = c.podIdentity.find((a) => a.namespace === pod.metadata.namespace && a.serviceAccount === (pod.spec.serviceAccountName ?? "default"));
    if (!assoc) return { error: "Error when retrieving credentials from container-role: Error retrieving metadata: Received error when attempting to retrieve container-role credentials: no pod identity association" };
    const role = assoc.roleArn.split("/").pop()!;
    return { role, arn: stsArn(role, `eks-${c.clusterName}-${pod.metadata.name.slice(0, 20)}`) };
}

// ---------- the aws command ----------
type Out = { lines: { kind: "out" | "err" | "info"; text: string }[]; ok: boolean; verb: string; extra?: Record<string, any> };
const json = (v: unknown): Out["lines"] => JSON.stringify(v, null, 4).split("\n").map((text) => ({ kind: "out" as const, text }));
const fail = (verb: string, text: string, extra?: Record<string, any>): Out => ({ lines: ["", text].map((t) => ({ kind: "err" as const, text: t })), ok: false, verb, extra });
const isoDate = (sec: number) => new Date(Date.UTC(2025, 0, 6, 9, 0, 0) + sec * 1000).toISOString().replace(".000Z", "+00:00");

/** Read --flag value / --flag=value pairs the way the AWS CLI does. */
function awsArgs(tokens: string[]): { pos: string[]; f: Record<string, string> } {
    const pos: string[] = [];
    const f: Record<string, string> = {};
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t.startsWith("--")) {
            const eq = t.indexOf("=");
            if (eq > 0) f[t.slice(2, eq)] = t.slice(eq + 1);
            else {
                const vals: string[] = [];
                while (tokens[i + 1] !== undefined && !tokens[i + 1].startsWith("--")) vals.push(tokens[++i]);
                f[t.slice(2)] = vals.join(" ") || "true";
            }
        } else pos.push(t);
    }
    return { pos, f };
}

/** S3 for a caller with the given role */
export function s3(c: Cluster, role: string, arn: string, args: string[]): Out {
    const [sub, target] = args;
    const allowed = ROLES[role]?.s3 ?? [];
    if (sub !== "ls") return fail("s3", "usage: aws s3 ls [s3://bucket]  (only ls is available in this practice account)");
    if (!target) {
        if (!allowed.includes("*")) return fail("s3", `An error occurred (AccessDenied) when calling the ListBuckets operation: User: ${arn} is not authorized to perform: s3:ListAllMyBuckets because no identity-based policy allows the s3:ListAllMyBuckets action`);
        return { ok: true, verb: "s3", lines: Object.entries(BUCKETS).map(([b, v]) => ({ kind: "out" as const, text: `${v.created} ${b}` })) };
    }
    const bucket = target.replace(/^s3:\/\//, "").split("/")[0];
    if (!BUCKETS[bucket]) return fail("s3", "An error occurred (NoSuchBucket) when calling the ListObjectsV2 operation: The specified bucket does not exist");
    if (!allowed.includes("*") && !allowed.includes(bucket)) {
        return fail("s3", `An error occurred (AccessDenied) when calling the ListObjectsV2 operation: User: ${arn} is not authorized to perform: s3:ListBucket on resource: "arn:aws:s3:::${bucket}" because no identity-based policy allows the s3:ListBucket action`, { s3: { bucket, denied: true } });
    }
    return { ok: true, verb: "s3", extra: { s3: { bucket, ok: true } }, lines: BUCKETS[bucket].files.map(([n, size]) => ({ kind: "out" as const, text: `2025-01-05 02:00:12 ${String(size).padStart(10)} ${n}` })) };
}

function insights(c: Cluster) {
    const next = VERSIONS[VERSIONS.indexOf(c.k8sVersion) + 1] ?? c.k8sVersion;
    const nodes = c.list("Node");
    const cp = minor(c.k8sVersion);
    const skew = nodes.filter((n) => cp - kubeletMinorOf(n) > 2);
    const addonOk = c.addons.every((a) => !ADDON_VERSIONS[next]?.[a.name] || minor(a.version) >= minor(ADDON_VERSIONS[c.k8sVersion]?.[a.name] ?? a.version) || a.name === "aws-ebs-csi-driver");
    const behind = c.addons.filter((a) => ADDON_VERSIONS[c.k8sVersion]?.[a.name] && ADDON_VERSIONS[c.k8sVersion][a.name] !== a.version);
    const mk = (id: string, name: string, status: string, reason: string) => ({ id, name, category: "UPGRADE_READINESS", kubernetesVersion: next, lastRefreshTime: isoDate(c.now), insightStatus: { status, reason } });
    return [
        mk("a1b2c3d4-kubelet", "Kubelet version skew", skew.length ? "ERROR" : "PASSING", skew.length ? `${skew.length} node(s) are more than 2 minor versions behind the control plane.` : "Node kubelet versions are within the supported skew of the control plane."),
        mk("b2c3d4e5-addons", "Amazon EKS add-on version compatibility", behind.length ? "WARNING" : addonOk ? "PASSING" : "WARNING", behind.length ? `Add-ons not on the recommended version for ${c.k8sVersion}: ${behind.map((a) => a.name).join(", ")}` : "Add-on versions are compatible with the next Kubernetes version."),
        mk("c3d4e5f6-apis", `Deprecated APIs removed in Kubernetes v${next}`, "PASSING", "No deprecated API usage detected within the last 30 days."),
        mk("d4e5f6a7-health", "Cluster health issues", "PASSING", "No cluster health issues detected."),
    ];
}

export function aws(c: Cluster, tokens: string[]): Out {
    const { pos, f } = awsArgs(tokens);
    const [svc = "", op = ""] = pos;
    const me = callerOf(c);
    const admin = ROLES[me.role]?.eksAdmin;
    const verb = `${svc} ${op}`.trim();
    const denied = (action: string) => fail(verb, `An error occurred (AccessDeniedException) when calling the ${action} operation: User: ${me.arn} is not authorized to perform: eks:${action} on resource: arn:aws:eks:us-east-1:${ACCOUNT}:cluster/${c.clusterName}`);
    const clusterName = f["cluster-name"] ?? f.name;
    const needCluster = () => (clusterName === c.clusterName ? null : fail(verb, clusterName ? `An error occurred (ResourceNotFoundException) when calling the operation: No cluster found for name: ${clusterName}.` : "aws: error: the following arguments are required: --cluster-name"));
    const ok = (lines: Out["lines"], extra?: Record<string, any>): Out => ({ lines, ok: true, verb, extra });

    if (svc === "sts" && op === "get-caller-identity") return ok(json({ UserId: `AROAEXAMPLE${me.role.toUpperCase().replace(/-/g, "")}:${me.session}`, Account: ACCOUNT, Arn: me.arn }));
    if (svc === "configure" && op === "list-profiles") return ok(Object.keys(PROFILES).map((text) => ({ kind: "out" as const, text })));
    if (svc === "s3") return s3(c, me.role, me.arn, pos.slice(1));
    if (svc !== "eks") return fail(verb, `aws: this practice account supports: aws sts get-caller-identity, aws s3 ls, aws eks ...`);

    switch (op) {
        case "describe-cluster": {
            const bad = needCluster();
            if (bad) return bad;
            return ok(json({ cluster: { name: c.clusterName, arn: `arn:aws:eks:us-east-1:${ACCOUNT}:cluster/${c.clusterName}`, version: c.k8sVersion, status: c.controlPlane.status, platformVersion: "eks.12", accessConfig: { authenticationMode: "API_AND_CONFIG_MAP" } } }));
        }
        case "list-insights": {
            const bad = needCluster();
            if (bad) return bad;
            return ok(json({ insights: insights(c) }), { insights: true });
        }
        case "list-access-entries": {
            const bad = needCluster();
            if (bad) return bad;
            return ok(json({ accessEntries: c.accessEntries.map((e) => e.principalArn) }));
        }
        case "describe-access-entry":
        case "create-access-entry":
        case "delete-access-entry":
        case "associate-access-policy":
        case "list-associated-access-policies": {
            const bad = needCluster();
            if (bad) return bad;
            const principal = f["principal-arn"];
            if (!principal) return fail(verb, "aws: error: the following arguments are required: --principal-arn");
            const entry = c.accessEntries.find((e) => e.principalArn === principal);
            const action = op.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
            if (op !== "describe-access-entry" && op !== "list-associated-access-policies" && !admin) return denied(action);
            if (op === "create-access-entry") {
                if (entry) return fail(verb, `An error occurred (ResourceInUseException) when calling the CreateAccessEntry operation: The specified access entry resource is already in use on this cluster.`);
                const role = principal.split("/").pop()!;
                if (!principal.startsWith(`arn:aws:iam::${ACCOUNT}:role/`) || !ROLES[role]) return fail(verb, `An error occurred (InvalidParameterException) when calling the CreateAccessEntry operation: The specified principalArn is invalid: invalid principal ${principal}`);
                const e: AccessEntry = { principalArn: principal, username: f.username ?? `arn:aws:sts::${ACCOUNT}:assumed-role/${role}/{{SessionName}}`, kubernetesGroups: (f["kubernetes-groups"] ?? "").split(/[ ,]+/).filter(Boolean), type: f.type ?? "STANDARD", policies: [], createdAt: c.now };
                c.accessEntries.push(e);
                c.touch();
                return ok(json({ accessEntry: { clusterName: c.clusterName, principalArn: e.principalArn, kubernetesGroups: e.kubernetesGroups, username: e.username, type: e.type, createdAt: isoDate(c.now) } }));
            }
            if (!entry) return fail(verb, `An error occurred (ResourceNotFoundException) when calling the ${action} operation: The specified principalArn could not be found. You can view your available access entries with 'list-access-entries'.`);
            if (op === "describe-access-entry") return ok(json({ accessEntry: { clusterName: c.clusterName, principalArn: entry.principalArn, kubernetesGroups: entry.kubernetesGroups, username: entry.username, type: entry.type } }));
            if (op === "list-associated-access-policies") {
                return ok(json({ clusterName: c.clusterName, principalArn: principal, associatedAccessPolicies: entry.policies.map((p) => ({ policyArn: p.policyArn, accessScope: p.scope })) }));
            }
            if (op === "delete-access-entry") {
                c.accessEntries = c.accessEntries.filter((e) => e !== entry);
                c.touch();
                return ok([]);
            }
            const policyArn = f["policy-arn"] ?? "";
            if (!POLICY_ROLE[policyArn.replace(POLICY_PREFIX, "")]) return fail(verb, `An error occurred (InvalidParameterException) when calling the AssociateAccessPolicy operation: The policy ${policyArn} is invalid. Use one of: ${Object.keys(POLICY_ROLE).map((p) => POLICY_PREFIX + p).join(", ")}`);
            const scopeRaw = f["access-scope"] ?? "";
            const type = /type=(\w+)/.exec(scopeRaw)?.[1];
            const nss = /namespaces=([\w,-]+)/.exec(scopeRaw)?.[1]?.split(",").filter(Boolean);
            if (type !== "cluster" && type !== "namespace") return fail(verb, "aws: error: --access-scope must be type=cluster or type=namespace,namespaces=<ns>");
            if (type === "namespace" && !nss?.length) return fail(verb, "An error occurred (InvalidParameterException) when calling the AssociateAccessPolicy operation: namespaces must be set when type is namespace");
            entry.policies = [...entry.policies.filter((p) => p.policyArn !== policyArn), { policyArn, scope: type === "cluster" ? { type } : { type, namespaces: nss } }];
            c.touch();
            return ok(json({ clusterName: c.clusterName, principalArn: principal, associatedAccessPolicy: { policyArn, accessScope: type === "cluster" ? { type } : { type, namespaces: nss }, associatedAt: isoDate(c.now) } }));
        }
        case "create-pod-identity-association":
        case "list-pod-identity-associations":
        case "delete-pod-identity-association": {
            const bad = needCluster();
            if (bad) return bad;
            if (op === "list-pod-identity-associations") return ok(json({ associations: c.podIdentity.map((a) => ({ clusterName: c.clusterName, namespace: a.namespace, serviceAccount: a.serviceAccount, associationId: a.associationId })) }));
            if (!admin) return denied(op === "delete-pod-identity-association" ? "DeletePodIdentityAssociation" : "CreatePodIdentityAssociation");
            if (op === "delete-pod-identity-association") {
                c.podIdentity = c.podIdentity.filter((a) => a.associationId !== f["association-id"]);
                return ok([]);
            }
            const ns = f.namespace;
            const sa = f["service-account"];
            const arn = f["role-arn"];
            if (!ns || !sa || !arn) return fail(verb, "aws: error: the following arguments are required: --namespace, --service-account, --role-arn");
            const role = arn.split("/").pop()!;
            if (!ROLES[role]) return fail(verb, `An error occurred (InvalidParameterException) when calling the CreatePodIdentityAssociation operation: Role ${arn} does not exist`);
            if (ROLES[role].trust !== "pods.eks.amazonaws.com") return fail(verb, `An error occurred (InvalidParameterException) when calling the CreatePodIdentityAssociation operation: The role's trust policy must allow pods.eks.amazonaws.com to assume it`);
            if (c.podIdentity.some((a) => a.namespace === ns && a.serviceAccount === sa)) return fail(verb, "An error occurred (ResourceInUseException) when calling the CreatePodIdentityAssociation operation: Association already exists");
            const a: PodIdentityAssociation = { associationId: `a-${c.rand(17)}`, namespace: ns, serviceAccount: sa, roleArn: arn, createdAt: c.now };
            c.podIdentity.push(a);
            c.touch();
            return ok(json({ association: { clusterName: c.clusterName, namespace: ns, serviceAccount: sa, roleArn: arn, associationId: a.associationId, createdAt: isoDate(c.now) } }), { association: true });
        }
        default:
            return fail(verb, `aws eks: try describe-cluster, list-insights, list-access-entries, create-access-entry, associate-access-policy, create-pod-identity-association`);
    }
}
