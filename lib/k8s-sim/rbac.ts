/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Cluster } from "./cluster";
import type { KindInfo, Obj } from "./model";
import { POLICY_PREFIX, POLICY_ROLE, callerOf } from "./aws";

export type Identity = { user: string; groups: string[]; /** IAM role ARN when the caller came from AWS */ principal?: string; arn?: string };

export const ADMIN: Identity = { user: "kubernetes-admin", groups: ["system:masters", "system:authenticated"] };

export function identityFor(user?: string, groups: string[] = []): Identity {
    if (!user) return ADMIN;
    const m = /^system:serviceaccount:([^:]+):(.+)$/.exec(user);
    const g = ["system:authenticated", ...groups];
    if (m) g.push("system:serviceaccounts", `system:serviceaccounts:${m[1]}`);
    return { user, groups: g };
}

function subjectMatches(s: any, id: Identity, bindingNs?: string): boolean {
    if (s.kind === "User") return s.name === id.user;
    if (s.kind === "Group") return id.groups.includes(s.name);
    if (s.kind === "ServiceAccount") return id.user === `system:serviceaccount:${s.namespace ?? bindingNs}:${s.name}`;
    return false;
}

function ruleAllows(rules: any[], verb: string, group: string, resource: string, name?: string): boolean {
    return rules.some(
        (r) =>
            (r.verbs ?? []).some((v: string) => v === "*" || v === verb) &&
            (r.apiGroups ?? [""]).some((g: string) => g === "*" || g === group) &&
            (r.resources ?? []).some((x: string) => x === "*" || x === resource) &&
            (!r.resourceNames?.length || (name !== undefined && r.resourceNames.includes(name)))
    );
}

/** Who is calling, based on the AWS profile. Null means EKS doesn't know this IAM principal (Unauthorized). */
export function identityFromAws(c: Cluster): Identity | null {
    const me = callerOf(c);
    const entry = c.accessEntries.find((e) => e.principalArn === me.principal);
    if (!entry) return null;
    return { user: entry.username.replace("{{SessionName}}", me.session), groups: ["system:authenticated", ...entry.kubernetesGroups], principal: me.principal, arn: me.arn };
}

/** EKS access policies on the caller's access entry (they work alongside RBAC). */
function accessPolicyAllows(c: Cluster, id: Identity, verb: string, info: KindInfo, ns?: string, name?: string): boolean {
    if (!id.principal) return false;
    const entry = c.accessEntries.find((e) => e.principalArn === id.principal);
    for (const p of entry?.policies ?? []) {
        const roleName = POLICY_ROLE[p.policyArn.replace(POLICY_PREFIX, "")];
        const role = roleName ? c.get("ClusterRole", undefined, roleName) : undefined;
        if (!role) continue;
        const inScope = p.scope.type === "cluster" || (info.namespaced && ns !== undefined && (p.scope.namespaces ?? []).includes(ns));
        if (inScope && ruleAllows(role.rules, verb, info.group, info.plural, name)) return true;
    }
    return false;
}

/** Would this identity be allowed to do `verb` on `resource` (optionally in a namespace)? */
export function authorize(c: Cluster, id: Identity, verb: string, info: KindInfo, ns?: string, name?: string): boolean {
    if (accessPolicyAllows(c, id, verb, info, ns, name)) return true;
    const rulesOf = (b: Obj): any[] => {
        const ref = b.roleRef;
        const role = ref.kind === "ClusterRole" ? c.get("ClusterRole", undefined, ref.name) : c.get("Role", b.metadata.namespace, ref.name);
        return role?.rules ?? [];
    };
    for (const b of c.list("ClusterRoleBinding")) {
        if (b.subjects.some((s: any) => subjectMatches(s, id))) {
            if (ruleAllows(rulesOf(b), verb, info.group, info.plural, name)) return true;
        }
    }
    if (info.namespaced && ns) {
        for (const b of c.list("RoleBinding", ns)) {
            if (b.subjects.some((s: any) => subjectMatches(s, id, b.metadata.namespace))) {
                if (ruleAllows(rulesOf(b), verb, info.group, info.plural, name)) return true;
            }
        }
    }
    return false;
}

export function forbiddenMessage(id: Identity, verb: string, info: KindInfo, ns?: string, name?: string): string {
    const where = info.namespaced && ns ? `in the namespace "${ns}"` : "at the cluster scope";
    return `${info.plural}${name ? ` "${name}"` : ""} is forbidden: User "${id.user}" cannot ${verb} resource "${info.plural}" in API group "${info.group}" ${where}`;
}
