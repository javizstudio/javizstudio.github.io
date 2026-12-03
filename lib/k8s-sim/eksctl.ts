import type { Cluster } from "./cluster";
import { fmtDate } from "./helm";
import { parseArgs, flag, table, type Line, type Out } from "./kubectl";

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
    return fail("Try: eksctl get cluster | eksctl get nodegroup | eksctl scale nodegroup --cluster=my-cluster --name=workers --nodes=3");
}
