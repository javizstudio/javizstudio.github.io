// The pretend outside world: which container images exist and what EC2 instance types cost.

export type ImageBehavior = "ok" | "exits" | "crashes";
/** How a demo app behaves once it's running. Seconds are simulated seconds since the container started. */
export type AppProfile = {
    /** Seconds before it can serve requests (answers 503 until then) */
    warmup?: number;
    /** Seconds after which it hangs: still running, but requests time out */
    freezeAfter?: number;
    /** Memory it uses, in MiB. Above the container's memory limit it gets OOMKilled. */
    memMi?: number;
    /** HTTP paths it answers (others give 404). Defaults to "/" only, like nginx. */
    paths?: string[];
    /** Port it listens on */
    port?: number;
};
export type ImageCheck = { ok: true; behavior: ImageBehavior; app: AppProfile } | { ok: false; error: string };

const anyVersion = /^(latest|v?\d+(\.\d+){0,2}([-.][\w.]+)?)$/;

type Repo = { tags: string[] | RegExp; behavior: ImageBehavior; app?: AppProfile };
const REPOS: Record<string, Repo> = {
    nginx: { tags: ["latest", "alpine", "1.25", "1.26", "1.27", "stable"], behavior: "ok" },
    httpd: { tags: ["latest", "2.4"], behavior: "ok" },
    redis: { tags: ["latest", "7", "7.2"], behavior: "ok" },
    // busybox is a toolbox: with no command the container exits at once
    busybox: { tags: ["latest", "1.36"], behavior: "exits" },
    // a demo app that always fails on start, for debugging practice
    "captain/broken-app": { tags: ["latest", "1.0"], behavior: "crashes" },
    "captain/shop": { tags: ["latest", "1.0", "2.0"], behavior: "ok" },
    // An API that needs 90 s to load its cache before it can answer
    "captain/slow-api": { tags: ["latest", "1.0"], behavior: "ok", app: { warmup: 90, paths: ["/", "/ready", "/healthz"] } },
    // A cart service with a bug: after 60 s it deadlocks and stops answering
    "captain/stuck-app": { tags: ["latest", "1.0"], behavior: "ok", app: { freezeAfter: 60, paths: ["/", "/ready", "/healthz"] } },
    // A report builder that needs about 300 MiB of memory
    "captain/report": { tags: ["latest", "1.0"], behavior: "ok", app: { memMi: 300, paths: ["/", "/healthz"] } },
    "eks/aws-load-balancer-controller": { tags: anyVersion, behavior: "ok" },
    "metrics-server/metrics-server": { tags: anyVersion, behavior: "ok" },
    "karpenter/controller": { tags: anyVersion, behavior: "ok" },
    "eks/aws-node": { tags: anyVersion, behavior: "ok" },
    "eks/kube-proxy": { tags: anyVersion, behavior: "ok" },
    "coredns/coredns": { tags: anyVersion, behavior: "ok" },
    "eks/coredns": { tags: anyVersion, behavior: "ok" },
    "ebs-csi-driver/aws-ebs-csi-driver": { tags: anyVersion, behavior: "ok" },
    "eks/eks-pod-identity-agent": { tags: anyVersion, behavior: "ok" },
    // The AWS CLI image: a toolbox, it runs its command and exits
    "amazon/aws-cli": { tags: anyVersion, behavior: "exits" },
};

/** Registry hosts are ignored: "public.ecr.aws/eks/foo" and "eks/foo" are the same repo here. */
function splitImage(image: string): { repo: string; tag: string } {
    const lastColon = image.lastIndexOf(":");
    const hasTag = lastColon > image.lastIndexOf("/");
    const name = hasTag ? image.slice(0, lastColon) : image;
    const tag = hasTag ? image.slice(lastColon + 1) : "latest";
    const parts = name.split("/");
    if (parts.length > 1 && /[.:]/.test(parts[0])) parts.shift();
    if (parts[0] === "library") parts.shift();
    return { repo: parts.join("/"), tag };
}

export function checkImage(image: string): ImageCheck {
    const { repo, tag } = splitImage(image);
    const r = REPOS[repo];
    if (!r) return { ok: false, error: `repository does not exist or may require authorization: server message: insufficient_scope: authorization failed (${repo})` };
    const good = Array.isArray(r.tags) ? r.tags.includes(tag) : r.tags.test(tag);
    if (!good) return { ok: false, error: `manifest for ${repo}:${tag} not found: manifest unknown: manifest unknown` };
    return { ok: true, behavior: r.behavior, app: r.app ?? {} };
}

export const imageRepo = (image: string) => splitImage(image).repo;

// ---------- EC2 ----------
export type InstanceType = {
    name: string;
    category: string;
    family: string;
    vcpu: number;
    memGiB: number;
    maxPods: number;
    /** USD per hour, on-demand */
    price: number;
};

export const INSTANCE_TYPES: InstanceType[] = [
    { name: "t3.medium", category: "t", family: "t3", vcpu: 2, memGiB: 4, maxPods: 17, price: 0.0416 },
    { name: "t3.large", category: "t", family: "t3", vcpu: 2, memGiB: 8, maxPods: 35, price: 0.0832 },
    { name: "c5.large", category: "c", family: "c5", vcpu: 2, memGiB: 4, maxPods: 29, price: 0.085 },
    { name: "c5.xlarge", category: "c", family: "c5", vcpu: 4, memGiB: 8, maxPods: 58, price: 0.17 },
    { name: "c5.2xlarge", category: "c", family: "c5", vcpu: 8, memGiB: 16, maxPods: 58, price: 0.34 },
    { name: "m5.large", category: "m", family: "m5", vcpu: 2, memGiB: 8, maxPods: 29, price: 0.096 },
    { name: "m5.xlarge", category: "m", family: "m5", vcpu: 4, memGiB: 16, maxPods: 58, price: 0.192 },
    { name: "m5.2xlarge", category: "m", family: "m5", vcpu: 8, memGiB: 32, maxPods: 58, price: 0.384 },
    { name: "r5.large", category: "r", family: "r5", vcpu: 2, memGiB: 16, maxPods: 29, price: 0.126 },
    { name: "r5.xlarge", category: "r", family: "r5", vcpu: 4, memGiB: 32, maxPods: 58, price: 0.252 },
];

export const instanceType = (name: string) => INSTANCE_TYPES.find((t) => t.name === name);
export const SPOT_DISCOUNT = 0.35; // spot costs about 35% of on-demand

/** Allocatable resources after the OS and kubelet take their share (close to what real EKS nodes report). */
export function allocatable(t: InstanceType) {
    return {
        cpu: t.vcpu * 1000 - 70,
        memory: Math.floor(t.memGiB * 1024 * 0.9) - 255,
        pods: t.maxPods,
    };
}

export const ZONES = ["us-east-1a", "us-east-1b", "us-east-1c"];
