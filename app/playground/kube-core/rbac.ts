/* eslint-disable @typescript-eslint/no-explicit-any */
// Who may do what: Roles, ClusterRoles and their bindings.

import type { Cluster } from "./cluster";
import { infoFor, KINDS, kindOf, type Obj } from "./model";

/** `undefined` means the admin who is typing the commands */
export type Who = string | undefined;

export const groupOf = (kind: string): string => {
    const v = infoFor(kind).apiVersion;
    return v.includes("/") ? v.split("/")[0] : "";
};

export const saName = (ns: string, name: string) => `system:serviceaccount:${ns}:${name}`;

function subjectMatches(s: any, who: string, whoNs?: string): boolean {
    if (s.kind === "User") return s.name === who;
    if (s.kind === "Group") return s.name === "system:authenticated" || (who.startsWith("system:serviceaccount:") && (s.name === "system:serviceaccounts" || s.name === `system:serviceaccounts:${who.split(":")[2]}`));
    if (s.kind === "ServiceAccount") return who === saName(s.namespace ?? whoNs ?? "default", s.name);
    return false;
}

function ruleAllows(rule: any, verb: string, resource: string, group: string, name?: string): boolean {
    const verbs: string[] = rule.verbs ?? [];
    const resources: string[] = rule.resources ?? [];
    const groups: string[] = rule.apiGroups ?? [""];
    if (!(verbs.includes("*") || verbs.includes(verb))) return false;
    if (!(resources.includes("*") || resources.includes(resource))) return false;
    if (!(groups.includes("*") || groups.includes(group))) return false;
    if (rule.resourceNames?.length && (name === undefined || !rule.resourceNames.includes(name))) return false;
    return true;
}

/** `resource` is the plural name, e.g. "pods" or "pods/log". */
export function authorize(c: Cluster, who: Who, verb: string, resource: string, ns?: string, name?: string): boolean {
    if (who === undefined || who === "system:admin") return true;
    const base = resource.split("/")[0];
    const kind = kindOf(base);
    const group = kind ? groupOf(kind.kind) : "";
    const bindings: Obj[] = [...c.list("ClusterRoleBinding"), ...(ns ? c.list("RoleBinding", ns) : [])];
    for (const b of bindings) {
        const bb = b as any;
        if (!bb.subjects.some((s: any) => subjectMatches(s, who, b.metadata.namespace))) continue;
        const role = c.objs.find((o) => o.kind === bb.roleRef.kind && o.metadata.name === bb.roleRef.name && (bb.roleRef.kind === "ClusterRole" || o.metadata.namespace === b.metadata.namespace));
        if (!role) continue;
        if (b.kind === "ClusterRoleBinding" && role.kind === "Role") continue;
        if (((role as any).rules ?? []).some((r: any) => ruleAllows(r, verb, resource, group, name))) return true;
    }
    return false;
}

export function forbiddenMessage(who: Who, verb: string, resource: string, ns?: string, name?: string): string {
    const kind = kindOf(resource.split("/")[0]);
    const group = kind ? groupOf(kind.kind) : "";
    const user = who ?? "admin";
    const scope = ns ? `in the namespace "${ns}"` : "at the cluster scope";
    const target = name ? `${resource} "${name}"` : resource;
    return `Error from server (Forbidden): ${target} is forbidden: User "${user}" cannot ${verb} resource "${resource}" in API group "${group}" ${scope}`;
}

export const KNOWN_RESOURCES = KINDS.map((k) => k.plural);
