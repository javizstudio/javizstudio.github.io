/* eslint-disable @typescript-eslint/no-explicit-any */
// Storage: StorageClasses, PersistentVolumeClaims and EBS-backed PersistentVolumes,
// plus the files that `kubectl exec` reads and writes (container layer, emptyDir, volumes).

import type { Cluster } from "./cluster";
import { TICK_SECONDS } from "./cluster";
import { KubeError, type Obj } from "./model";

const ZONE_KEY = "topology.kubernetes.io/zone";
export const DEFAULT_CLASS_ANNOTATION = "storageclass.kubernetes.io/is-default-class";
const SELECTED_NODE = "volume.kubernetes.io/selected-node";

export const claimsOf = (pod: Obj): { volume: string; claim: string }[] =>
    (pod.spec?.volumes ?? []).filter((v: any) => v.persistentVolumeClaim?.claimName).map((v: any) => ({ volume: v.name, claim: v.persistentVolumeClaim.claimName }));

export const defaultClass = (c: Cluster) => c.list("StorageClass").find((sc) => sc.metadata.annotations?.[DEFAULT_CLASS_ANNOTATION] === "true");

export const pvZone = (pv?: Obj): string | undefined => pv?.spec?.nodeAffinity?.required?.nodeSelectorTerms?.[0]?.matchExpressions?.find((e: any) => e.key === ZONE_KEY)?.values?.[0];

const csiUp = (c: Cluster) => c.list("Deployment").some((d) => d.metadata.name === "ebs-csi-controller" && (d.status?.readyReplicas ?? 0) >= 1);

/** EBS volumes need the EBS CSI driver. The old in-tree "kubernetes.io/aws-ebs" name is migrated to it too. */
function provisionerUp(c: Cluster, sc: Obj): boolean {
    return (sc.provisioner === "ebs.csi.aws.com" || sc.provisioner === "kubernetes.io/aws-ebs") && csiUp(c);
}

export const pvOf = (c: Cluster, pvc?: Obj) => (pvc?.spec?.volumeName ? c.get("PersistentVolume", undefined, pvc.spec.volumeName) : undefined);

/** Problems that stop a pod from being scheduled anywhere, because of its volumes. */
export function podVolumeProblem(c: Cluster, pod: Obj): string | null {
    for (const { claim } of claimsOf(pod)) {
        const pvc = c.get("PersistentVolumeClaim", pod.metadata.namespace, claim);
        if (!pvc) return `persistentvolumeclaim "${claim}" not found`;
        if (pvc.status?.phase === "Bound") continue;
        const sc = pvc.spec.storageClassName ? c.get("StorageClass", undefined, pvc.spec.storageClassName) : undefined;
        if (sc?.volumeBindingMode !== "WaitForFirstConsumer") return "pod has unbound immediate PersistentVolumeClaims";
    }
    return null;
}

/** Can the pod's volumes be used on this node? (EBS volumes live in one availability zone.) */
export function volumeFitsNode(c: Cluster, pod: Obj, node: Obj): string | null {
    for (const { claim } of claimsOf(pod)) {
        const zone = pvZone(pvOf(c, c.get("PersistentVolumeClaim", pod.metadata.namespace, claim)));
        if (zone && node.metadata.labels?.[ZONE_KEY] !== zone) return "node(s) had volume node affinity conflict";
    }
    return null;
}

/** The zone a pod must run in because of an existing volume (used by Karpenter). */
export function requiredZone(c: Cluster, pod: Obj): string | undefined {
    for (const { claim } of claimsOf(pod)) {
        const z = pvZone(pvOf(c, c.get("PersistentVolumeClaim", pod.metadata.namespace, claim)));
        if (z) return z;
    }
    return undefined;
}

/** After the scheduler picks a node, WaitForFirstConsumer claims learn which node (and zone) to use. */
export function markSelectedNode(c: Cluster, pod: Obj, node: Obj) {
    for (const { claim } of claimsOf(pod)) {
        const pvc = c.get("PersistentVolumeClaim", pod.metadata.namespace, claim);
        if (pvc && pvc.status?.phase !== "Bound" && !pvc.metadata.annotations?.[SELECTED_NODE]) {
            pvc.metadata.annotations = { ...(pvc.metadata.annotations ?? {}), [SELECTED_NODE]: node.metadata.name };
        }
    }
}

/** Kubelet: may this pod's containers start yet? Returns a reason to wait, or null. */
export function volumesReady(c: Cluster, pod: Obj): string | null {
    for (const { claim } of claimsOf(pod)) {
        const pvc = c.get("PersistentVolumeClaim", pod.metadata.namespace, claim);
        if (!pvc || pvc.status?.phase !== "Bound") return "waiting for the volume to be provisioned";
        if (!pvc.spec.accessModes?.includes("ReadWriteOnce")) continue;
        // An EBS volume can only be attached to one node at a time (pods still stopping count too)
        const holder = c
            .list("Pod", pod.metadata.namespace)
            .find((p) => p !== pod && p.spec.nodeName && p.spec.nodeName !== pod.spec.nodeName && p.status?._stage !== "done" && claimsOf(p).some((x) => x.claim === claim));
        if (holder) {
            c.event(pod, "Warning", "FailedAttachVolume", `Multi-Attach error for volume "${pvc.spec.volumeName}" Volume is already used by pod(s) ${holder.metadata.name}`, "attachdetach-controller");
            return "multi-attach";
        }
    }
    return null;
}

// ---------- the PV controller and the EBS CSI provisioner ----------
export function volumeController(c: Cluster) {
    const def = defaultClass(c);
    for (const pvc of c.list("PersistentVolumeClaim")) {
        const ns = pvc.metadata.namespace!;
        if (pvc.status?.phase === "Bound") continue;
        // Since Kubernetes 1.28, claims without a class get the default class once one exists
        if (pvc.spec.storageClassName === undefined && def) {
            pvc.spec.storageClassName = def.metadata.name;
            c.changed = true;
        }
        const scName = pvc.spec.storageClassName;
        const sc = scName ? c.get("StorageClass", undefined, scName) : undefined;
        if (!sc) {
            c.event(pvc, "Warning", scName ? "ProvisioningFailed" : "FailedBinding", scName ? `storageclass.storage.k8s.io "${scName}" not found` : "no persistent volumes available for this claim and no storage class is set", "persistentvolume-controller");
            continue;
        }
        const selected = pvc.metadata.annotations?.[SELECTED_NODE];
        if (sc.volumeBindingMode === "WaitForFirstConsumer" && !selected) {
            c.event(pvc, "Normal", "WaitForFirstConsumer", "waiting for first consumer to be created before binding", "persistentvolume-controller");
            continue;
        }
        if (!provisionerUp(c, sc)) {
            c.event(pvc, "Normal", "ExternalProvisioning", `Waiting for a volume to be created either by the external provisioner 'ebs.csi.aws.com' or manually by the system administrator. If volume creation is delayed, please verify that the provisioner is running and correctly registered.`, "persistentvolume-controller");
            continue;
        }
        pvc.status = pvc.status ?? {};
        if (pvc.status._provisionAt === undefined) {
            pvc.status._provisionAt = c.now + TICK_SECONDS;
            c.event(pvc, "Normal", "Provisioning", `External provisioner is provisioning volume for claim "${ns}/${pvc.metadata.name}"`, "ebs.csi.aws.com");
            c.changed = true;
            continue;
        }
        if (c.now < pvc.status._provisionAt) continue;
        const node = selected ? c.get("Node", undefined, selected) : undefined;
        const zone = node?.metadata.labels?.[ZONE_KEY] ?? ["us-east-1a", "us-east-1b", "us-east-1c"][Math.floor(c.rng() * 3)];
        const name = `pvc-${pvc.metadata.uid}`;
        c.create({
            apiVersion: "v1",
            kind: "PersistentVolume",
            metadata: { name, annotations: { "pv.kubernetes.io/provisioned-by": "ebs.csi.aws.com" } } as any,
            spec: {
                capacity: { storage: pvc.spec.resources.requests.storage },
                accessModes: pvc.spec.accessModes,
                persistentVolumeReclaimPolicy: sc.reclaimPolicy ?? "Delete",
                storageClassName: sc.metadata.name,
                claimRef: { kind: "PersistentVolumeClaim", namespace: ns, name: pvc.metadata.name, uid: pvc.metadata.uid },
                csi: { driver: "ebs.csi.aws.com", volumeHandle: `vol-0${c.rand(16)}`, fsType: sc.parameters?.fsType ?? "ext4" },
                nodeAffinity: { required: { nodeSelectorTerms: [{ matchExpressions: [{ key: ZONE_KEY, operator: "In", values: [zone] }] }] } },
            },
        }).status = { phase: "Bound", _files: {} };
        pvc.spec.volumeName = name;
        pvc.status = { phase: "Bound", accessModes: pvc.spec.accessModes, capacity: { storage: pvc.spec.resources.requests.storage } };
        c.event(pvc, "Normal", "ProvisioningSucceeded", `Successfully provisioned volume ${name}`, "ebs.csi.aws.com");
        c.changed = true;
    }
    // A volume whose claim is gone is deleted (reclaimPolicy Delete) or kept as Released (Retain)
    for (const pv of c.list("PersistentVolume")) {
        const ref = pv.spec.claimRef;
        if (!ref || pv.status?.phase === "Released") continue;
        const claim = c.get("PersistentVolumeClaim", ref.namespace, ref.name);
        if (claim && claim.metadata.uid === ref.uid) continue;
        if (pv.spec.persistentVolumeReclaimPolicy === "Retain") pv.status = { ...pv.status, phase: "Released" };
        else c.remove(pv);
        c.changed = true;
    }
}

// ---------- files inside pods (for kubectl exec) ----------
export type FileStore = { files: Record<string, string>; kind: "container" | "emptyDir" | "pv" | "configMap" | "secret"; readOnly: boolean; key: string; label: string };

/** Where a path inside the pod's first container is stored. */
export function storeFor(c: Cluster, pod: Obj, path: string): FileStore {
    const ctr = pod.spec.containers[0];
    const mounts: any[] = ctr.volumeMounts ?? [];
    const m = mounts.filter((x) => path === x.mountPath || path.startsWith(x.mountPath.replace(/\/$/, "") + "/")).sort((a, b) => b.mountPath.length - a.mountPath.length)[0];
    const st = (pod.status = pod.status ?? {});
    if (!m) return { files: (st._fs = st._fs ?? {}), kind: "container", readOnly: false, key: path, label: "the container's own filesystem" };
    const vol = (pod.spec.volumes ?? []).find((v: any) => v.name === m.name);
    const rel = path.slice(m.mountPath.replace(/\/$/, "").length).replace(/^\//, "");
    if (vol?.persistentVolumeClaim) {
        const pv = pvOf(c, c.get("PersistentVolumeClaim", pod.metadata.namespace, vol.persistentVolumeClaim.claimName));
        if (!pv) throw new KubeError(`volume "${m.name}" is not mounted`, "BadRequest");
        pv.status._files = pv.status._files ?? {};
        return { files: pv.status._files, kind: "pv", readOnly: !!m.readOnly, key: rel, label: `EBS volume ${pv.metadata.name}` };
    }
    if (vol?.configMap || vol?.secret) {
        const src = vol.configMap ? c.get("ConfigMap", pod.metadata.namespace, vol.configMap.name) : c.get("Secret", pod.metadata.namespace, vol.secret.secretName);
        const data: Record<string, string> = Object.fromEntries(Object.entries(src?.data ?? {}).map(([k, v]) => [k, vol.secret ? atob(String(v)) : String(v)]));
        return { files: data, kind: vol.configMap ? "configMap" : "secret", readOnly: true, key: rel, label: vol.configMap ? `ConfigMap ${vol.configMap.name}` : `Secret ${vol.secret.secretName}` };
    }
    st._vols = st._vols ?? {};
    st._vols[m.name] = st._vols[m.name] ?? {};
    return { files: st._vols[m.name], kind: "emptyDir", readOnly: !!m.readOnly, key: rel, label: `emptyDir ${m.name}` };
}
