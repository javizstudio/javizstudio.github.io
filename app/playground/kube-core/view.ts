/* eslint-disable @typescript-eslint/no-explicit-any */
// Where things go in the live picture of the cluster. Pure numbers, no React, so it can be tested.

import type { Cluster } from "./cluster";
import { controllerOf, isReady, podStatusText } from "./kubelet";
import { endpointsFor } from "./net";
import { matchSelector, type Obj } from "./model";

export const VIEW_W = 800;
const M = 14;
export const OWNER_COLORS = ["#2563eb", "#9333ea", "#ea580c", "#0d9488", "#db2777", "#65a30d", "#ca8a04", "#0891b2"];

export type Box = { x: number; y: number; w: number; h: number };
export type PodBox = Box & { uid: string; name: string; ns: string; label: string; status: string; fill: string; mark: string; stroke: string; dashed: boolean; ready: boolean; hit: boolean; restarts: number; faded: boolean };
export type NodeBox = Box & { name: string; zone: string; taints: string[]; cordoned: boolean; extraLabels: string[]; hidden: number };
export type RsBox = Box & { name: string; deploy: string; desired: number; ready: number; revision: number; color: string; old: boolean };
export type SvcBox = Box & { name: string; ns: string; kind: "Service" | "Ingress"; type: string; detail: string; endpoints: number; broken: boolean };
export type Link = { x1: number; y1: number; x2: number; y2: number; kind: "traffic" | "outside" | "route"; active: boolean };
export type Scene = { width: number; height: number; outside: Box; services: SvcBox[]; rs: RsBox[]; pending: PodBox[]; pendingBox: Box | null; nodes: NodeBox[]; pods: PodBox[]; links: Link[]; more: string[] };

export function podLook(p: Obj): { fill: string; mark: string; status: string; dashed: boolean } {
    const status = podStatusText(p);
    if (status === "Terminating") return { fill: "#cbd5e1", mark: "x", status, dashed: true };
    if (status === "Completed") return { fill: "#c7d2fe", mark: "■", status, dashed: false };
    if (isReady(p)) return { fill: "#86efac", mark: "✓", status, dashed: false };
    if (/Err|BackOff|OOM|Error|Failed/.test(status)) return { fill: "#fca5a5", mark: "!", status, dashed: false };
    if (status === "Running") return { fill: "#fde68a", mark: "•", status, dashed: false };
    if (status === "ContainerCreating" || status === "PodInitializing") return { fill: "#bae6fd", mark: "…", status, dashed: false };
    return { fill: "#e5e7eb", mark: "?", status, dashed: true };
}

const shortName = (p: Obj): string => {
    const owner = controllerOf(p);
    if (owner && (owner.kind === "ReplicaSet" || owner.kind === "DaemonSet" || owner.kind === "Job")) return p.metadata.name.slice(p.metadata.name.lastIndexOf("-") + 1);
    return p.metadata.name.length > 9 ? p.metadata.name.slice(0, 8) + "…" : p.metadata.name;
};

const SYSTEM = new Set(["kube-system", "kube-public"]);

export function buildScene(c: Cluster, opts: { showSystem: boolean }): Scene {
    const visible = (o: Obj) => opts.showSystem || !SYSTEM.has(o.metadata.namespace ?? "");
    const more: string[] = [];

    // owners get a colour so old and new ReplicaSets can be told apart
    const ownerNames = [...new Set(c.list("ReplicaSet").filter(visible).map((r) => r.metadata.name))];
    const colorOf = (name: string) => OWNER_COLORS[Math.max(0, ownerNames.indexOf(name)) % OWNER_COLORS.length];
    const ownerColor = (p: Obj) => {
        const o = controllerOf(p);
        return o ? colorOf(o.kind === "ReplicaSet" ? o.name : `${o.kind}/${o.name}`) : "#64748b";
    };

    // ---- entry points and Services ----
    let y = M;
    const outside: Box = { x: M, y, w: 124, h: 30 };
    y += 44;
    const svcObjs: { o: Obj; kind: "Service" | "Ingress" }[] = [...c.list("Ingress").filter(visible).map((o) => ({ o, kind: "Ingress" as const })), ...c.list("Service").filter(visible).map((o) => ({ o, kind: "Service" as const }))];
    const shown = svcObjs.slice(0, 12);
    if (svcObjs.length > shown.length) more.push(`+${svcObjs.length - shown.length} more Services and Ingresses`);
    const perRow = 6;
    const sw = (VIEW_W - 2 * M - (perRow - 1) * 8) / perRow;
    const services: SvcBox[] = shown.map(({ o, kind }, i) => {
        const col = i % perRow;
        const row = Math.floor(i / perRow);
        const base: Box = { x: M + col * (sw + 8), y: y + row * 56, w: sw, h: 46 };
        if (kind === "Ingress") {
            const hosts = (o.spec.rules ?? []).map((r: any) => r.host ?? "*").join(",");
            const hasAddr = !!o.status?.loadBalancer?.ingress;
            return { ...base, name: o.metadata.name, ns: o.metadata.namespace as string, kind, type: "Ingress", detail: hosts || "*", endpoints: hasAddr ? 1 : 0, broken: !hasAddr };
        }
        const eps = (o.spec.ports ?? []).length ? endpointsFor(c, o, 0).ready.length : 0;
        const port = (o.spec.ports ?? []).map((p: any) => (p.nodePort ? `${p.port}:${p.nodePort}` : p.port)).join(",");
        return { ...base, name: o.metadata.name, ns: o.metadata.namespace as string, kind, type: o.spec.type, detail: `${o.spec.clusterIP === "None" ? "headless" : o.spec.clusterIP} :${port}`, endpoints: eps, broken: eps === 0 && !!o.spec.selector };
    });
    if (shown.length) y += Math.ceil(shown.length / perRow) * 56 + 6;

    // ---- ReplicaSets ----
    const rsAll = c.list("ReplicaSet").filter(visible).filter((r) => r.spec.replicas > 0 || (r.status?.replicas ?? 0) > 0 || r.metadata.ownerReferences?.length);
    const rsShown = rsAll.sort((a, b) => a.metadata.name.localeCompare(b.metadata.name)).slice(0, 10);
    if (rsAll.length > rsShown.length) more.push(`+${rsAll.length - rsShown.length} more ReplicaSets`);
    const rw = 148;
    const rs: RsBox[] = rsShown.map((r, i) => {
        const rev = Number(r.metadata.annotations?.["deployment.kubernetes.io/revision"] ?? 0);
        const col = i % 5;
        const row = Math.floor(i / 5);
        return {
            x: M + col * (rw + 6),
            y: y + row * 40,
            w: rw,
            h: 32,
            name: r.metadata.name,
            deploy: r.metadata.ownerReferences?.[0]?.name ?? "",
            desired: r.spec.replicas,
            ready: r.status?.readyReplicas ?? 0,
            revision: rev,
            color: colorOf(r.metadata.name),
            old: r.spec.replicas === 0,
        };
    });
    if (rs.length) y += Math.ceil(rs.length / 5) * 40 + 8;

    // ---- pods waiting for a node ----
    const allPods = c.list("Pod").filter(visible);
    const hitWindow = 15;
    const mkPod = (p: Obj, x: number, py: number): PodBox => {
        const look = podLook(p);
        const restarts = (p.status?.containerStatuses ?? []).reduce((s: number, cs: any) => s + cs.restartCount, 0);
        return { x, y: py, w: 34, h: 34, uid: p.metadata.uid, name: p.metadata.name, ns: p.metadata.namespace as string, label: shortName(p), status: look.status, fill: look.fill, mark: look.mark, stroke: ownerColor(p), dashed: look.dashed, ready: isReady(p), hit: c.now - (c.hits[p.metadata.uid] ?? -999) <= hitWindow, restarts, faded: look.status === "Terminating" };
    };
    const unscheduled = allPods.filter((p) => !p.spec.nodeName);
    const pending: PodBox[] = [];
    let pendingBox: Box | null = null;
    if (unscheduled.length) {
        const per = Math.floor((VIEW_W - 2 * M - 16) / 52);
        const list = unscheduled.slice(0, per * 2);
        if (unscheduled.length > list.length) more.push(`+${unscheduled.length - list.length} more waiting pods`);
        list.forEach((p, i) => pending.push(mkPod(p, M + 8 + (i % per) * 52, y + 22 + Math.floor(i / per) * 54)));
        pendingBox = { x: M, y, w: VIEW_W - 2 * M, h: 28 + Math.ceil(list.length / per) * 54 };
        y += pendingBox.h + 8;
    }

    // ---- nodes with their pods ----
    const nodeObjs = c.nodes();
    const gap = 8;
    const nw = (VIEW_W - 2 * M - (nodeObjs.length - 1) * gap) / nodeObjs.length;
    const perNodeRow = Math.max(1, Math.floor((nw - 12) / 40));
    const maxPods = perNodeRow * 4;
    const placed = nodeObjs.map((n) => {
        const mine = allPods.filter((p) => p.spec.nodeName === n.metadata.name).sort((a, b) => a.metadata.name.localeCompare(b.metadata.name));
        return { n, mine, list: mine.slice(0, maxPods) };
    });
    const rows = Math.max(1, ...placed.map((x) => Math.ceil(x.list.length / perNodeRow)));
    const nodeH = 58 + rows * 52 + 6;
    const nodes: NodeBox[] = [];
    const pods: PodBox[] = [];
    placed.forEach(({ n, mine, list }, i) => {
        const x = M + i * (nw + gap);
        const taints = (n.spec.taints ?? []).map((t: any) => `${t.key.replace("node-role.kubernetes.io/", "")}${t.value ? "=" + t.value : ""}:${t.effect}`);
        const extra = Object.entries(n.metadata.labels ?? {})
            .filter(([k]) => !k.startsWith("kubernetes.io/") && !k.startsWith("topology.") && !k.startsWith("node-role."))
            .map(([k, v]) => `${k}=${v}`);
        nodes.push({ x, y, w: nw, h: nodeH, name: n.metadata.name, zone: n.metadata.labels?.["topology.kubernetes.io/zone"] ?? "", taints, cordoned: !!n.spec.unschedulable, extraLabels: extra, hidden: Math.max(0, mine.length - list.length) });
        list.forEach((p, k) => pods.push(mkPod(p, x + 8 + (k % perNodeRow) * 40, y + 58 + Math.floor(k / perNodeRow) * 52)));
    });
    const height = y + nodeH + M + (more.length ? 16 : 0);

    // ---- lines: visitors to entry points, Ingress to Services, Services to ready pods ----
    const links: Link[] = [];
    const podBoxById = new Map(pods.map((p) => [p.uid, p]));
    const svcBoxByName = new Map(services.filter((s) => s.kind === "Service").map((s) => [`${s.ns}/${s.name}`, s]));
    for (const s of services) {
        const top = { x: s.x + s.w / 2, y: s.y };
        const bottom = { x: s.x + s.w / 2, y: s.y + s.h };
        const outsideBottom = { x: outside.x + outside.w / 2, y: outside.y + outside.h };
        if (s.kind === "Ingress") {
            links.push({ x1: outsideBottom.x, y1: outsideBottom.y, x2: top.x, y2: top.y, kind: "outside", active: false });
            const ing = c.find("Ingress", s.name, s.ns)!;
            for (const rule of ing.spec.rules ?? []) {
                for (const path of rule.http?.paths ?? []) {
                    const target = svcBoxByName.get(`${s.ns}/${path.backend.service.name}`);
                    if (target) links.push({ x1: bottom.x, y1: bottom.y, x2: target.x + target.w / 2, y2: target.y, kind: "route", active: false });
                }
            }
            continue;
        }
        const svc = c.find("Service", s.name, s.ns)!;
        if (svc.spec.type === "NodePort" || svc.spec.type === "LoadBalancer") links.push({ x1: outsideBottom.x, y1: outsideBottom.y, x2: top.x, y2: top.y, kind: "outside", active: false });
        if (!svc.spec.selector) continue;
        for (const e of c.livePods(s.ns).filter((p) => matchSelector(svc.spec.selector, p.metadata.labels ?? {}) && isReady(p))) {
            const pb = podBoxById.get(e.metadata.uid);
            if (pb) links.push({ x1: bottom.x, y1: bottom.y, x2: pb.x + pb.w / 2, y2: pb.y, kind: "traffic", active: pb.hit });
        }
    }
    return { width: VIEW_W, height, outside, services, rs, pending, pendingBox, nodes, pods, links, more };
}
