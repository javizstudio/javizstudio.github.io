// Incident mode: a working production setup, one thing breaks, no hints unless you pay for one.
// Each incident has a break (what goes wrong), a check that it's fixed, and solve steps for the tests.

import { Cluster, Shell, authorize, curl, identityFor, infoFor, type Obj } from "@/lib/k8s-sim";
import type { Step } from "./missions";

export type Incident = {
    id: string;
    /** What the pager says. Symptoms only, never the cause. */
    alert: string;
    severity: "SEV1" | "SEV2" | "SEV3";
    breakSteps: Step[];
    fixed: (c: Cluster) => boolean;
    hint: string;
    /** Shown after it's fixed */
    cause: string;
    solve: Step[];
};

const NS = "shop";
const shopDep = (c: Cluster) => c.get("Deployment", NS, "shop");
const shopPods = (c: Cluster) => c.list("Pod", NS).filter((p) => p.metadata.labels?.app === "shop" && !p.metadata.deletionTimestamp);
const settled = (c: Cluster) => {
    const d = shopDep(c);
    const s = d?.status ?? {};
    return !!d && s.readyReplicas === d.spec.replicas && s.updatedReplicas === d.spec.replicas && s.replicas === d.spec.replicas;
};
/** A visitor's view: does https://shop.example.com answer? (curl advances the load balancer's round robin only) */
const siteUp = (c: Cluster) => curl(c, ["http://shop.example.com"], { inCluster: false, ns: NS }).http.status === 200;
const broken = (c: Cluster) => shopPods(c).some((p) => ["ImagePullBackOff", "ErrImagePull", "CrashLoopBackOff"].includes(p.status?.reason));
const tpl = (c: Cluster) => shopDep(c)?.spec.template.spec.containers[0];
const editTemplate = (c: Cluster, fn: (ctr: Record<string, unknown> & { resources?: { requests?: Record<string, string> }; livenessProbe?: unknown }) => void) =>
    c.update("Deployment", NS, "shop", (d) => fn(d.spec.template.spec.containers[0]));

/** The production setup every incident starts from */
export const SETUP: Step[] = [
    "kubectl create namespace shop",
    "helm repo add eks https://aws.github.io/eks-charts",
    "helm install aws-load-balancer-controller eks/aws-load-balancer-controller -n kube-system --set clusterName=my-cluster",
    "helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/",
    "helm install metrics-server metrics-server/metrics-server -n kube-system",
    "kubectl config set-context --current --namespace=shop",
    "kubectl create deployment shop --image=captain/shop:1.0 --replicas=3",
    "kubectl set resources deployment shop --requests=cpu=200m,memory=128Mi",
    "kubectl expose deployment shop --port=80",
    'kubectl create ingress shop --class=alb --rule="shop.example.com/=shop:80"',
    "kubectl autoscale deployment shop --min=3 --max=6 --cpu-percent=70",
    "kubectl create serviceaccount deployer",
    "kubectl create rolebinding deployer-edit --clusterrole=edit --serviceaccount=shop:deployer",
];

export const INCIDENTS: Incident[] = [
    {
        id: "selector",
        severity: "SEV1",
        alert: "shop.example.com returns 503 Service Unavailable for every visitor. All shop pods show Running.",
        breakSteps: [(c) => void c.update("Service", NS, "shop", (s) => (s.spec.selector = { app: "shop-v2" }))],
        fixed: siteUp,
        hint: "Pods are fine, so look at what sits in front of them. Does the Service find any pods? kubectl get endpoints",
        cause: "Someone changed the Service selector to app=shop-v2. No pod has that label, so the Service had no endpoints and the ALB had nowhere to send traffic.",
        solve: [`kubectl patch service shop -p '{"spec":{"selector":{"app":"shop"}}}'`],
    },
    {
        id: "badimage",
        severity: "SEV3",
        alert: "The release of shop 2.1 started 15 minutes ago and still isn't finished. The site is up.",
        breakSteps: ["kubectl set image deployment shop shop=captain/shop:2.1"],
        fixed: (c) => settled(c) && !broken(c),
        hint: "Which pods are new, and what state are they in? kubectl get pods, then describe the odd one.",
        cause: "Image captain/shop:2.1 doesn't exist (only 1.0 and 2.0 do), so the new pod sat in ImagePullBackOff. The rollout waited, which kept the site up. Fix: roll back, or set a real tag.",
        solve: ["kubectl rollout undo deployment shop"],
    },
    {
        id: "capacity",
        severity: "SEV2",
        alert: "A config change to shop is stuck: some new pods have been waiting for 10 minutes.",
        breakSteps: ["kubectl set resources deployment shop --requests=cpu=900m"],
        fixed: (c) => settled(c) && !shopPods(c).some((p) => !p.spec.nodeName),
        hint: "Waiting pods are Pending. describe one and read the FailedScheduling event.",
        cause: "The new requests (900m CPU per pod) don't fit on 2 t3.medium nodes. Fix: add nodes (eksctl scale nodegroup --nodes=4), or ask for less CPU.",
        solve: ["eksctl scale nodegroup --cluster=my-cluster --name=workers --nodes=4"],
    },
    {
        id: "ingressport",
        severity: "SEV1",
        alert: "shop.example.com returns 503. The shop Service and pods look healthy, and curl from inside the cluster works.",
        breakSteps: [
            (c) =>
                void c.update("Ingress", NS, "shop", (i) => {
                    i.spec.rules[0].http.paths[0].backend.service.port = { number: 8080 };
                }),
        ],
        fixed: siteUp,
        hint: "Inside works, outside doesn't, so check the path in between. kubectl describe ingress shop",
        cause: "The Ingress pointed at port 8080 of the shop Service, which only has port 80. Fix the backend port (kubectl get ingress shop -o yaml > ing.yaml, edit, apply), or patch it.",
        solve: [`kubectl patch ingress shop -p '{"spec":{"rules":[{"host":"shop.example.com","http":{"paths":[{"path":"/","pathType":"Prefix","backend":{"service":{"name":"shop","port":{"number":80}}}}]}}]}}'`],
    },
    {
        id: "hpa",
        severity: "SEV2",
        alert: "Flash sale traffic! The shop is slow and is still running only 3 pods. The autoscaler isn't adding any.",
        breakSteps: [
            (c) =>
                void editTemplate(c, (ctr) => {
                    ctr.resources = {};
                }),
            "traffic high",
        ],
        fixed: (c) => typeof c.get("HorizontalPodAutoscaler", NS, "shop")?.status?.currentCPU === "number",
        hint: "What does the autoscaler think the CPU usage is? kubectl get hpa, then kubectl describe hpa shop",
        cause: "A change removed the CPU requests, so the HPA couldn't compute a percentage (TARGETS <unknown>). Fix: kubectl set resources deployment shop --requests=cpu=200m",
        solve: ["kubectl set resources deployment shop --requests=cpu=200m,memory=128Mi"],
    },
    {
        id: "serviceaccount",
        severity: "SEV3",
        alert: "A restart of shop was started an hour ago, but no new pods ever appeared. The old ones are still running.",
        breakSteps: ["kubectl create serviceaccount shop-sa", "kubectl set serviceaccount deployment/shop shop-sa", { waitFor: settled }, "kubectl delete serviceaccount shop-sa", "kubectl rollout restart deployment shop"],
        fixed: (c) => settled(c) && !!tpl(c),
        hint: "No new pods at all means the ReplicaSet can't create them. kubectl describe rs, then read its events.",
        cause: 'The ServiceAccount shop-sa was deleted, so creating pods failed: "error looking up service account shop/shop-sa". Fix: recreate it (kubectl create serviceaccount shop-sa), or use another one.',
        solve: ["kubectl create serviceaccount shop-sa"],
    },
    {
        id: "netpol",
        severity: "SEV1",
        alert: "shop.example.com times out (504 Gateway Timeout) since the security team's change this morning.",
        breakSteps: [
            `eksctl update addon --name vpc-cni --cluster my-cluster --configuration-values '{"enableNetworkPolicy": "true"}'`,
            (c) => void c.create({ apiVersion: "networking.k8s.io/v1", kind: "NetworkPolicy", metadata: { name: "lockdown", namespace: NS } as Obj["metadata"], spec: { podSelector: {}, policyTypes: ["Ingress"] } }),
        ],
        fixed: siteUp,
        hint: "A timeout (not a 503) means packets are dropped on the way. What filters traffic between pods? kubectl get networkpolicies",
        cause: "A NetworkPolicy called lockdown denies all incoming traffic in shop, including from the ALB. Fix: delete it, or allow traffic to app=shop (from the VPC with ipBlock, or with an empty from).",
        solve: ["kubectl delete networkpolicy lockdown"],
    },
    {
        id: "rbac",
        severity: "SEV2",
        alert: 'CI pipeline failed: deployments.apps "shop" is forbidden: User "system:serviceaccount:shop:deployer" cannot patch resource "deployments" in API group "apps" in the namespace "shop"',
        breakSteps: ["kubectl delete rolebinding deployer-edit"],
        fixed: (c) => authorize(c, identityFor("system:serviceaccount:shop:deployer"), "patch", infoFor("Deployment"), NS),
        hint: "Check what the deployer may do: kubectl auth can-i patch deployments --as=system:serviceaccount:shop:deployer, then look at the rolebindings.",
        cause: "The RoleBinding deployer-edit was deleted, so the CI ServiceAccount lost its permissions. Fix: kubectl create rolebinding deployer-edit --clusterrole=edit --serviceaccount=shop:deployer",
        solve: ["kubectl create rolebinding deployer-edit --clusterrole=edit --serviceaccount=shop:deployer"],
    },
    {
        id: "liveness",
        severity: "SEV2",
        alert: "Shop pods keep restarting every minute or so. Visitors see errors now and then.",
        breakSteps: [
            (c) =>
                void editTemplate(c, (ctr) => {
                    ctr.livenessProbe = { httpGet: { path: "/health", port: 80 }, periodSeconds: 5, failureThreshold: 3 };
                }),
        ],
        fixed: (c) => {
            const lp = tpl(c)?.livenessProbe as { httpGet?: { path?: string } } | undefined;
            return settled(c) && (!lp || lp.httpGet?.path === "/");
        },
        hint: "Restarts with no crash in the logs? Read the Events in kubectl describe pod for the reason the kubelet gives.",
        cause: "A liveness probe was added on /health, but the app doesn't serve that path (404), so the kubelet kept killing healthy containers. Fix the probe path to /, or remove the probe.",
        solve: [`kubectl patch deployment shop -p '{"spec":{"template":{"spec":{"containers":[{"name":"shop","image":"captain/shop:1.0","livenessProbe":{"httpGet":{"path":"/","port":80},"periodSeconds":5,"failureThreshold":3},"resources":{"requests":{"cpu":"200m","memory":"128Mi"}}}]}}}}'`],
    },
    {
        id: "cordoned",
        severity: "SEV2",
        alert: "The shop restart after last night's patching is stuck: the new pods are Pending.",
        breakSteps: [(c) => void c.list("Node").forEach((n) => c.update("Node", undefined, n.metadata.name, (x) => (x.spec.unschedulable = true))), "kubectl rollout restart deployment shop"],
        fixed: (c) => settled(c) && !c.list("Node").some((n) => n.spec.unschedulable),
        hint: "Pending pods: describe one. Then look at the STATUS column of kubectl get nodes.",
        cause: "Every node was left cordoned (SchedulingDisabled) after maintenance, so nothing new could be scheduled. Fix: kubectl uncordon each node.",
        solve: [(c) => c.list("Node").map((n) => `kubectl uncordon ${n.metadata.name}`).join(" && ")],
    },
];

/** Run steps (commands or functions) and let the cluster react, like a player would. */
export function runSteps(shell: Shell, steps: Step[], ticksPerStep = 6) {
    const c = shell.c;
    for (const step of steps) {
        if (typeof step === "object") {
            for (let i = 0; i < 120 && !step.waitFor(c); i++) c.tick();
            continue;
        }
        const cmd = typeof step === "function" ? step(c) : step;
        if (typeof cmd === "string") for (const part of cmd.split(" && ")) shell.exec(part);
        for (let i = 0; i < ticksPerStep; i++) c.tick();
    }
}

/** A fresh production cluster with the incident already happening. */
export function incidentCluster(inc: Incident, seed?: number): { cluster: Cluster; shell: Shell } {
    const cluster = new Cluster({ seed });
    const shell = new Shell(cluster);
    runSteps(shell, SETUP);
    for (let i = 0; i < 60 && !(settled(cluster) && siteUp(cluster)); i++) cluster.tick();
    runSteps(shell, inc.breakSteps);
    cluster.files = {};
    return { cluster, shell };
}

export function pickIncidents(n: number, rand = Math.random): Incident[] {
    const pool = [...INCIDENTS];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, n);
}

/** Points for one incident: faster is better, a hint costs 30. */
export const scoreFor = (seconds: number, hint: boolean) => Math.max(20, 100 - Math.floor(seconds / 6)) - (hint ? 30 : 0);
