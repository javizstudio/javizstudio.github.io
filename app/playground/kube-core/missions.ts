/* eslint-disable @typescript-eslint/no-explicit-any */
// The missions of Kube Core. Each one starts on a fresh cluster (setup), has a check on the cluster state,
// a solution (used by the tests and by nothing else), and some wrong tries that must not pass.

import type { SimMission, SimWorld } from "../components/sim/types";
import type { Cluster } from "./cluster";
import { isReady } from "./kubelet";
import { matchSelector, type Obj } from "./model";
import { endpointsFor, httpRequest, resolveHost, serviceWorks } from "./net";
import { authorize, saName } from "./rbac";

/** A command, a command built from the cluster, a file written to the Files tab, or time passing (ticks of 5 seconds). */
export type Step = string | ((c: Cluster) => string) | { file: string; text: string } | { wait: number };

export type Mission = SimMission & {
    hint: string;
    /** Commands run on a fresh cluster before the player starts */
    setup?: Step[];
    /** Files shown in the Files tab */
    files?: Record<string, string>;
    check: (c: Cluster) => boolean;
    solve: Step[];
    /** Plausible wrong attempts. None of them may pass the check. */
    wrong: Step[][];
};

export const WORLDS: readonly SimWorld[] = [
    { icon: "🫛", title: "First pods", summary: "Run a pod, use labels and selectors, fix a bad image, and meet namespaces." },
    { icon: "🚀", title: "Deployments", summary: "Deployments and ReplicaSets, self-healing, scaling, rolling updates with maxSurge and maxUnavailable, and rollback." },
    { icon: "🌐", title: "Services & traffic", summary: "ClusterIP, selectors and endpoints, targetPort, DNS names, NodePort, LoadBalancer and Ingress." },
    { icon: "🔐", title: "Config & secrets", summary: "ConfigMaps, Secrets, and why pods do not see new values until they restart." },
    { icon: "❤", title: "Healthy apps", summary: "Readiness, liveness and startup probes. Debug CrashLoopBackOff and OOMKilled." },
    { icon: "📦", title: "Scheduling", summary: "Resource requests, taints and tolerations, nodeSelector and labels, pod anti-affinity." },
    { icon: "🗓", title: "Batch & node agents", summary: "Jobs, CronJobs and DaemonSets." },
    { icon: "💾", title: "State & scale", summary: "StatefulSets, PersistentVolumeClaims and the Horizontal Pod Autoscaler." },
    { icon: "🔑", title: "Access & final test", summary: "RBAC with Roles and RoleBindings, then one broken shop to fix with everything you know." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Cluster Newbie" },
    { from: 4, icon: "🫛", title: "Pod Keeper" },
    { from: 10, icon: "🚀", title: "Deployer" },
    { from: 17, icon: "🌐", title: "Traffic Director" },
    { from: 20, icon: "🧰", title: "Config Wizard" },
    { from: 25, icon: "🩺", title: "Cluster Doctor" },
    { from: 30, icon: "🧭", title: "Scheduler" },
    { from: 34, icon: "🛠", title: "Platform Engineer" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Kubernetes Hero" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

// ---------- helpers for the checks ----------
const live = (c: Cluster, ns: string, sel: Record<string, string>) => c.livePods(ns).filter((p) => matchSelector(sel, p.metadata.labels ?? {}));
const readyPods = (c: Cluster, ns: string, sel: Record<string, string>) => live(c, ns, sel).filter(isReady);
/** exactly n pods match and all are ready */
const allReady = (c: Cluster, ns: string, sel: Record<string, string>, n: number) => live(c, ns, sel).length === n && readyPods(c, ns, sel).length === n;
const dep = (c: Cluster, name: string, ns = "default") => c.find("Deployment", name, ns);
const podEnv = (p: Obj, name: string): string | undefined => (Object.values(p._rt?.c ?? {}) as any[])[0]?.env?.[name];
const restarts = (p: Obj) => (p.status?.containerStatuses ?? []).reduce((s: number, x: any) => s + x.restartCount, 0);
const image = (d: Obj) => d.spec.template.spec.containers[0].image;
const rolledOut = (c: Cluster, name: string, ns = "default") => !!dep(c, name, ns)?._complete;

const deploymentYaml = (name: string, o: { replicas?: number; image?: string; port?: number; env?: Record<string, string>; extra?: string; strategy?: string; spec?: string; container?: string } = {}) =>
    `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
spec:
  replicas: ${o.replicas ?? 1}
${o.strategy ?? ""}  selector:
    matchLabels:
      app: ${name}
  template:
    metadata:
      labels:
        app: ${name}
    spec:
${o.spec ?? ""}      containers:
        - name: ${o.container ?? name}
          image: ${o.image ?? "nginx"}
${o.port ? `          ports:\n            - containerPort: ${o.port}\n` : ""}${o.env ? `          env:\n${Object.entries(o.env).map(([k, v]) => `            - name: ${k}\n              value: "${v}"\n`).join("")}` : ""}${o.extra ?? ""}`;

const serviceYaml = (name: string, o: { selector?: string; port?: number; target?: number | string } = {}) =>
    `apiVersion: v1
kind: Service
metadata:
  name: ${name}
spec:
  selector:
    app: ${o.selector ?? name}
  ports:
    - port: ${o.port ?? 80}
      targetPort: ${o.target ?? o.port ?? 80}
`;

const DEMO = "javiz/demo-app:1";

// ---------- starter files ----------
const WEB_POD_BAD = `apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  containers:
    - name: nginx
      image: nginx:1.99
      ports:
        - containerPort: 80
`;
const WEB_POD_OK = WEB_POD_BAD.replace("nginx:1.99", "nginx:1.27");

const SURGE_YAML = (image: string, surge: number, unavailable: number) =>
    deploymentYaml("web", { replicas: 4, image, strategy: `  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxSurge: ${surge}\n      maxUnavailable: ${unavailable}\n` });

const INGRESS_YAML = (green: boolean) => `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  ingressClassName: nginx
  rules:
    - host: shop.local
      http:
        paths:
          - path: /blue
            pathType: Prefix
            backend:
              service:
                name: blue
                port:
                  number: 80
${
    green
        ? `          - path: /green
            pathType: Prefix
            backend:
              service:
                name: green
                port:
                  number: 80
`
        : ""
}`;

const APP_CM_YAML = deploymentYaml("app", { replicas: 2, image: DEMO, port: 8080, extra: `          envFrom:\n            - configMapRef:\n                name: app-config\n` });

const DB_CLIENT_YAML = deploymentYaml("db-client", {
    replicas: 1,
    image: DEMO,
    port: 8080,
    extra: `          env:\n            - name: DB_PASSWORD\n              valueFrom:\n                secretKeyRef:\n                  name: db-creds\n                  key: password\n`,
});

const SHOP_YAML = (probe: boolean) =>
    deploymentYaml("shop", {
        replicas: 2,
        image: DEMO,
        port: 8080,
        env: { WARMUP: "40" },
        extra: probe ? `          readinessProbe:\n            httpGet:\n              path: /ready\n              port: 8080\n            periodSeconds: 5\n` : "",
    }) +
    "---\n" +
    serviceYaml("shop", { port: 80, target: 8080 });

const CRUNCH_YAML = (fixed: boolean) =>
    deploymentYaml("crunch", {
        replicas: 3,
        image: "nginx",
        extra: `          resources:\n            requests:\n              cpu: 500m\n`,
        spec: fixed ? `      nodeSelector:\n        kubernetes.io/hostname: worker-3\n      tolerations:\n        - key: dedicated\n          operator: Equal\n          value: batch\n          effect: NoSchedule\n` : "",
    });

const CACHE_STRATEGY = `  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxSurge: 1\n      maxUnavailable: 1\n`;
const CACHE_YAML = (fixed: boolean) =>
    deploymentYaml("cache", {
        replicas: 3,
        image: "nginx",
        strategy: CACHE_STRATEGY,
        spec: fixed ? `      affinity:\n        podAntiAffinity:\n          requiredDuringSchedulingIgnoredDuringExecution:\n            - labelSelector:\n                matchLabels:\n                  app: cache\n              topologyKey: kubernetes.io/hostname\n` : "",
    });

const FLAKY_YAML = (cmd: string) => `apiVersion: batch/v1
kind: Job
metadata:
  name: flaky
spec:
  backoffLimit: 2
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: task
          image: busybox
          command: ["sh", "-c", "${cmd}"]
`;

const AGENT_YAML = (tolerate: boolean) => `apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: log-agent
spec:
  selector:
    matchLabels:
      app: log-agent
  template:
    metadata:
      labels:
        app: log-agent
    spec:
${tolerate ? "      tolerations:\n        - operator: Exists\n" : ""}      containers:
        - name: agent
          image: busybox
          command: ["sleep", "infinity"]
`;

const DB_YAML = (replicas: number) => `apiVersion: v1
kind: Service
metadata:
  name: db
spec:
  clusterIP: None
  selector:
    app: db
  ports:
    - port: 80
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: db
spec:
  serviceName: db
  replicas: ${replicas}
  selector:
    matchLabels:
      app: db
  template:
    metadata:
      labels:
        app: db
    spec:
      containers:
        - name: db
          image: nginx
          ports:
            - containerPort: 80
          volumeMounts:
            - name: data
              mountPath: /data
  volumeClaimTemplates:
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 1Gi
`;

const SHOP_NS_YAML = `apiVersion: v1
kind: Namespace
metadata:
  name: shop
---
${deploymentYaml("api", { replicas: 2, image: DEMO, port: 8080, extra: `          envFrom:\n            - configMapRef:\n                name: api-config\n` }).replace("kind: Deployment\nmetadata:\n  name: api", "kind: Deployment\nmetadata:\n  name: api\n  namespace: shop")}---
apiVersion: v1
kind: Service
metadata:
  name: api
  namespace: shop
spec:
  selector:
    app: apii
  ports:
    - port: 80
      targetPort: 80
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: api
  namespace: shop
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  ingressClassName: nginx
  rules:
    - host: shop.local
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: api
                port:
                  number: 80
`;

const patch = (kind: string, name: string, json: string, ns = "") => `kubectl patch ${kind} ${name} ${ns ? `-n ${ns} ` : ""}-p '${json}'`;
const firstPod = (sel: string, ns = "default") => (c: Cluster) => `kubectl delete pod ${c.livePods(ns).find((p) => p.metadata.name.startsWith(sel))!.metadata.name}${ns === "default" ? "" : ` -n ${ns}`}`;

export const missions: Mission[] = [
    // ================= World 1: First pods =================
    {
        id: "first-pod",
        world: 0,
        icon: "🫛",
        title: "Your first pod",
        story: "A pod is the smallest thing Kubernetes runs. It wraps one or more containers. Let's start one web server by hand.",
        goal: "Run a pod named hello with the nginx image, and wait until it is Running and Ready (1/1).",
        hint: "kubectl run hello --image=nginx   then   kubectl get pods",
        learned: "kubectl run makes a single pod. A pod has a phase (Pending, Running...) and READY shows how many of its containers pass their checks.",
        quiz: { question: "What is a pod?", options: ["One or more containers that run together on one node", "A virtual machine that Kubernetes starts", "A group of nodes in the cluster"], answer: 0 },
        check: (c) => {
            const p = c.find("Pod", "hello", "default");
            return !!p && p.spec.containers[0].image.startsWith("nginx") && p.status?.phase === "Running" && isReady(p);
        },
        solve: ["kubectl run hello --image=nginx"],
        wrong: [["kubectl run hello --image=nginx:1.99"], ["kubectl run hello --image=busybox"], ["kubectl run hi --image=nginx"]],
    },
    {
        id: "labels-selectors",
        world: 0,
        icon: "🏷",
        title: "Labels and selectors",
        story: "Five pods run in the cluster. Some belong to a test environment and are no longer needed. Labels are how Kubernetes groups things, and a selector picks them out.",
        goal: "Delete every pod labeled env=test. Keep the pods labeled env=prod.",
        hint: "kubectl get pods --show-labels   then   kubectl delete pods -l env=test",
        learned: "Labels are key=value tags. A selector (-l env=test) picks every object with that label, so one command can act on a whole group.",
        setup: [
            'kubectl run shop-1 --image=nginx --labels="app=shop,env=prod"',
            'kubectl run shop-2 --image=nginx --labels="app=shop,env=test"',
            'kubectl run shop-3 --image=nginx --labels="app=shop,env=test"',
            'kubectl run db-1 --image=nginx --labels="app=db,env=test"',
            'kubectl run db-2 --image=nginx --labels="app=db,env=prod"',
        ],
        quiz: { question: "What does kubectl get pods -l app=db show?", options: ["Only pods whose label app is db", "All pods, with the db pods first", "Only pods whose name starts with db"], answer: 0 },
        check: (c) => c.livePods("default").every((p) => p.metadata.labels?.env !== "test") && c.livePods("default").some((p) => p.metadata.name === "shop-1") && c.livePods("default").some((p) => p.metadata.name === "db-2"),
        solve: ["kubectl get pods --show-labels", "kubectl delete pods -l env=test"],
        wrong: [["kubectl delete pods --all"], ["kubectl delete pods -l app=shop"], ["kubectl delete pods -l env=testing"]],
    },
    {
        id: "bad-image",
        world: 0,
        icon: "🖼",
        title: "ImagePullBackOff",
        story: "You applied web-pod.yaml but the pod never starts. The status says ErrImagePull, then ImagePullBackOff. Kubernetes cannot download the image.",
        goal: "Find out why with kubectl describe, fix web-pod.yaml in the Files tab, and apply it again so pod web is Running.",
        hint: "kubectl describe pod web shows the event. The tag nginx:1.99 does not exist. Change it to nginx:1.27, save, then kubectl apply -f web-pod.yaml",
        learned: "ImagePullBackOff means the image name or tag is wrong (or private). The Events at the bottom of kubectl describe tell you. You can change a pod's image in place with apply.",
        files: { "web-pod.yaml": WEB_POD_BAD },
        setup: [{ file: "web-pod.yaml", text: WEB_POD_BAD }, "kubectl apply -f web-pod.yaml"],
        quiz: { question: "Where do you look first when a pod is stuck in ImagePullBackOff?", options: ["The Events at the end of kubectl describe pod", "The node's CPU usage", "The Service's selector"], answer: 0 },
        check: (c) => {
            const p = c.find("Pod", "web", "default");
            return !!p && p.status?.phase === "Running" && isReady(p);
        },
        solve: [{ file: "web-pod.yaml", text: WEB_POD_OK }, "kubectl apply -f web-pod.yaml"],
        wrong: [["kubectl apply -f web-pod.yaml"], ["kubectl delete pod web"], ["kubectl rollout restart deployment/web"]],
    },
    {
        id: "namespaces",
        world: 0,
        icon: "🗂",
        title: "Namespaces",
        story: "Your team wants its own space in the cluster, so names do not clash with other teams. That is what a namespace is.",
        goal: "Create a namespace called dev, then run a pod called api (nginx) inside it. It must be Running.",
        hint: "kubectl create namespace dev   then   kubectl run api --image=nginx -n dev",
        learned: "Namespaces split one cluster into named areas. Most commands use -n <name> to say which one. Without -n, kubectl uses default.",
        quiz: { question: "You run kubectl get pods and do not see the pod you made in namespace dev. Why?", options: ["kubectl looks in the default namespace unless you add -n dev", "Pods in other namespaces are deleted after a minute", "You need to restart the node first"], answer: 0 },
        check: (c) => {
            const p = c.find("Pod", "api", "dev");
            return !!p && p.status?.phase === "Running" && isReady(p) && !c.find("Pod", "api", "default");
        },
        solve: ["kubectl create namespace dev", "kubectl run api --image=nginx -n dev"],
        wrong: [["kubectl create namespace dev", "kubectl run api --image=nginx"], ["kubectl run api --image=nginx -n dev"]],
    },

    // ================= World 2: Deployments =================
    {
        id: "first-deployment",
        world: 1,
        icon: "🚀",
        title: "A Deployment",
        story: "A bare pod is not replaced if it dies. A Deployment keeps a set number of identical pods running, and manages updates for you.",
        goal: "Create a Deployment named web with the nginx image and 3 replicas. All 3 pods must be Ready.",
        hint: "kubectl create deployment web --image=nginx --replicas=3",
        learned: "A Deployment owns a ReplicaSet, and the ReplicaSet owns the pods. You describe how many you want, and Kubernetes makes it so.",
        quiz: { question: "What does a Deployment create to manage its pods?", options: ["A ReplicaSet", "A Node", "A Namespace"], answer: 0 },
        check: (c) => !!dep(c, "web") && allReady(c, "default", { app: "web" }, 3),
        solve: ["kubectl create deployment web --image=nginx --replicas=3"],
        wrong: [["kubectl run web --image=nginx"], ["kubectl create deployment web --image=nginx --replicas=2"]],
    },
    {
        id: "self-healing",
        world: 1,
        icon: "🩹",
        title: "Self-healing",
        story: "The web Deployment runs 3 pods. Production pods die sometimes. Let's see what Kubernetes does about it.",
        goal: "Delete one web pod by name, and watch the Deployment bring the count back to 3 Ready pods.",
        hint: "kubectl get pods   then   kubectl delete pod <one of the web pod names>   then   kubectl get pods again",
        learned: "The ReplicaSet counts its pods all the time. If one disappears, it creates a new one. You asked for 3, so you get 3.",
        setup: ["kubectl create deployment web --image=nginx --replicas=3"],
        quiz: { question: "You delete one pod of a 3-replica Deployment. What happens?", options: ["A new pod is created to replace it", "The Deployment drops to 2 replicas", "All pods restart"], answer: 0 },
        check: (c) => (c.counters["deleted:Pod"] ?? 0) >= 1 && !!dep(c, "web") && allReady(c, "default", { app: "web" }, 3),
        solve: [firstPod("web-")],
        wrong: [["kubectl delete deployment web"], ["kubectl get pods"]],
    },
    {
        id: "scale",
        world: 1,
        icon: "📈",
        title: "Scaling",
        story: "Traffic is rising. The web Deployment has only 2 pods.",
        goal: "Scale the web Deployment to 5 replicas, and wait until all 5 are Ready.",
        hint: "kubectl scale deployment web --replicas=5",
        learned: "Scaling only changes spec.replicas. The ReplicaSet creates or removes pods to match, and the scheduler spreads the new ones over the nodes.",
        setup: ["kubectl create deployment web --image=nginx --replicas=2"],
        quiz: { question: "Which command changes the number of pods of a Deployment?", options: ["kubectl scale deployment web --replicas=5", "kubectl run web --replicas=5", "kubectl expose deployment web --replicas=5"], answer: 0 },
        check: (c) => allReady(c, "default", { app: "web" }, 5),
        solve: ["kubectl scale deployment web --replicas=5"],
        wrong: [["kubectl scale deployment web --replicas=3"], ["kubectl scale deployment web --replicas=0"]],
    },
    {
        id: "rolling-update",
        world: 1,
        icon: "🔄",
        title: "Rolling update",
        story: "Web runs nginx 1.25 on 4 pods. A new version, 1.27, is ready. You want to move over without stopping the site.",
        goal: "Update the image of web to nginx:1.27. Wait until the rollout is complete and all 4 pods run the new version.",
        hint: "kubectl set image deployment/web nginx=nginx:1.27   then   kubectl rollout status deployment/web",
        learned: "Changing the pod template makes a new ReplicaSet. Kubernetes moves pods over a few at a time, so the old and new versions run side by side for a while.",
        setup: ["kubectl create deployment web --image=nginx:1.25 --replicas=4"],
        quiz: { question: "What happens to the old ReplicaSet after a rolling update?", options: ["It stays with 0 replicas, so you can roll back", "It is deleted at once", "It keeps running half of the pods"], answer: 0 },
        check: (c) => !!dep(c, "web") && image(dep(c, "web")!) === "nginx:1.27" && rolledOut(c, "web") && allReady(c, "default", { app: "web" }, 4),
        solve: ["kubectl set image deployment/web nginx=nginx:1.27"],
        wrong: [["kubectl set image deployment/web nginx=nginx:1.99"], ["kubectl scale deployment web --replicas=6"]],
    },
    {
        id: "surge-unavailable",
        world: 1,
        icon: "🛡",
        title: "maxSurge and maxUnavailable",
        story: "The file web.yaml sets maxUnavailable: 2, so during an update only 2 of the 4 pods are sure to serve traffic. Your boss wants zero capacity loss.",
        goal: "Update web to nginx:1.27 so that at every moment during the rollout at least 4 pods are available. Edit web.yaml, then apply it.",
        hint: "Set maxSurge: 1 and maxUnavailable: 0, and change the image to nginx:1.27 in web.yaml. If you already rolled out with the wrong settings, kubectl rollout undo, fix the file, apply again.",
        learned: "maxSurge is how many extra pods may exist above replicas. maxUnavailable is how many may be missing. With maxUnavailable: 0 and maxSurge: 1, Kubernetes starts one new pod, waits until it is Ready, and only then removes an old one.",
        files: { "web.yaml": SURGE_YAML("nginx:1.25", 0, 2) },
        setup: [{ file: "web.yaml", text: SURGE_YAML("nginx:1.25", 0, 2) }, "kubectl apply -f web.yaml"],
        quiz: { question: "With replicas: 4, maxSurge: 1 and maxUnavailable: 0, what is the most pods that can exist during the update?", options: ["5", "4", "8"], answer: 0 },
        check: (c) => {
            const d = dep(c, "web");
            return !!d && image(d) === "nginx:1.27" && d.spec.strategy.rollingUpdate.maxUnavailable === 0 && rolledOut(c, "web") && (d._minAvail ?? 0) >= 4 && allReady(c, "default", { app: "web" }, 4);
        },
        solve: [{ file: "web.yaml", text: SURGE_YAML("nginx:1.27", 1, 0) }, "kubectl apply -f web.yaml"],
        wrong: [[{ file: "web.yaml", text: SURGE_YAML("nginx:1.27", 0, 2) }, "kubectl apply -f web.yaml"], ["kubectl set image deployment/web nginx=nginx:1.27"]],
    },
    {
        id: "rollback",
        world: 1,
        icon: "⏪",
        title: "Roll back a bad release",
        story: "Someone released a new image, nginx:1.27-broken. A new pod is stuck in ImagePullBackOff, and the rollout is not finishing. The old pods still serve traffic because Kubernetes never took them away.",
        goal: "Roll the web Deployment back to the working version, so 3 healthy pods run nginx:1.25 and the broken pod is gone.",
        hint: "kubectl rollout history deployment/web   then   kubectl rollout undo deployment/web",
        learned: "kubectl rollout undo points the Deployment back at the previous ReplicaSet. The old pods were never removed, so the site stayed up the whole time.",
        setup: ["kubectl create deployment web --image=nginx:1.25 --replicas=3", { wait: 8 }, "kubectl set image deployment/web nginx=nginx:1.27-broken"],
        quiz: { question: "Why did the site keep working while the new version was stuck?", options: ["The rolling update never removes old pods until new ones are Ready", "Kubernetes copied the old image to the new pod", "The broken pod served the traffic anyway"], answer: 0 },
        check: (c) => {
            const d = dep(c, "web");
            return !!d && image(d) === "nginx:1.25" && rolledOut(c, "web") && allReady(c, "default", { app: "web" }, 3);
        },
        solve: ["kubectl rollout history deployment/web", "kubectl rollout undo deployment/web"],
        wrong: [[firstPodNotReady()], ["kubectl scale deployment web --replicas=5"], ["kubectl rollout restart deployment/web"]],
    },

    // ================= World 3: Services & traffic =================
    {
        id: "expose",
        world: 2,
        icon: "🧭",
        title: "A ClusterIP Service",
        story: "Pods get new IP addresses every time they are replaced. A Service gives them one steady address and name, and spreads requests over the pods that match its selector.",
        goal: "Expose the web Deployment as a Service named web on port 80. A request to it must get an answer.",
        hint: "kubectl expose deployment web --port=80   then   kubectl get endpoints web",
        learned: "A ClusterIP Service has a stable virtual IP inside the cluster. It sends traffic to the Ready pods that match its selector.",
        setup: ["kubectl create deployment web --image=nginx --replicas=3"],
        quiz: { question: "Which pods does a Service send traffic to?", options: ["Ready pods whose labels match its selector", "All pods on the same node", "Every pod in the namespace"], answer: 0 },
        check: (c) => serviceWorks(c, "web", "default"),
        solve: ["kubectl expose deployment web --port=80"],
        wrong: [["kubectl expose deployment web --port=8080"], ["kubectl expose deployment web --port=80 --target-port=8080"]],
    },
    {
        id: "selector-mismatch",
        world: 2,
        icon: "🔎",
        title: "A Service with no endpoints",
        story: "The web Service exists, but every request fails. kubectl get endpoints web says <none>. The pods are all Running.",
        goal: "Find why the Service has no endpoints and fix it, so requests to the Service get an answer.",
        hint: 'Compare kubectl describe svc web (Selector) with kubectl get pods --show-labels. Fix with: kubectl patch service web -p \'{"spec":{"selector":{"app":"web"}}}\'',
        learned: "A Service finds pods only by label. If the selector matches no pod labels (here a typo), the endpoints list stays empty even though the pods are healthy.",
        files: { "svc.yaml": serviceYaml("web", { selector: "webb" }) },
        setup: ["kubectl create deployment web --image=nginx --replicas=2", { file: "svc.yaml", text: serviceYaml("web", { selector: "webb" }) }, "kubectl apply -f svc.yaml"],
        quiz: { question: "A Service has no endpoints but the pods are Ready. What is the most likely cause?", options: ["The selector does not match the pod labels", "The node has no CPU left", "The pods need a larger image"], answer: 0 },
        check: (c) => serviceWorks(c, "web", "default") && endpointsFor(c, c.find("Service", "web", "default")!).ready.length === 2,
        solve: [patch("service", "web", '{"spec":{"selector":{"app":"web"}}}')],
        wrong: [["kubectl scale deployment web --replicas=4"], [firstPodCmd("web-")], [patch("service", "web", '{"spec":{"selector":{"app":"webb2"}}}')]],
    },
    {
        id: "target-port",
        world: 2,
        icon: "🎯",
        title: "The wrong targetPort",
        story: "This Service has endpoints, but requests still fail with connection refused. nginx listens on port 80. Look at the Service ports.",
        goal: "Make requests to the web Service work again.",
        hint: "port is what clients use. targetPort is the port inside the pod. kubectl describe svc web shows TargetPort 8080. Patch it to 80.",
        learned: "port is the Service's own port. targetPort is where the container really listens. If targetPort is wrong, endpoints exist but connections are refused.",
        files: { "svc.yaml": serviceYaml("web", { port: 80, target: 8080 }) },
        setup: ["kubectl create deployment web --image=nginx --replicas=2", { file: "svc.yaml", text: serviceYaml("web", { port: 80, target: 8080 }) }, "kubectl apply -f svc.yaml"],
        quiz: { question: "Which field says on which port the container listens?", options: ["targetPort", "port", "nodePort"], answer: 0 },
        check: (c) => serviceWorks(c, "web", "default"),
        solve: [patch("service", "web", '{"spec":{"ports":[{"port":80,"targetPort":80}]}}')],
        wrong: [[patch("service", "web", '{"spec":{"ports":[{"port":8080,"targetPort":8080}]}}')], ["kubectl rollout restart deployment/web"]],
    },
    {
        id: "dns",
        world: 2,
        icon: "📛",
        title: "DNS names",
        story: "A pod called client lives in namespace dev. It needs to call the web Service, which lives in namespace default. The short name web does not work from dev.",
        goal: "From the client pod, fetch the page of the web Service in default with wget, using a name that works across namespaces.",
        hint: "kubectl exec client -n dev -- wget -qO- http://web.default",
        learned: "Service names are DNS names: <service>.<namespace>.svc.cluster.local. A short name only works inside the same namespace. From another namespace, add the namespace: web.default.",
        setup: ["kubectl create namespace dev", "kubectl run client --image=busybox -n dev -- sleep 3600", "kubectl create deployment web --image=nginx --replicas=2", "kubectl expose deployment web --port=80"],
        quiz: { question: "What is the full DNS name of Service web in namespace default?", options: ["web.default.svc.cluster.local", "default.web.cluster.local", "web.svc.default"], answer: 0 },
        check: (c) => (c.memo.reached?.["dev->default/web"] ?? 0) > 0,
        solve: ["kubectl exec client -n dev -- wget -qO- http://web.default"],
        wrong: [["kubectl exec client -n dev -- wget -qO- http://web"], ["kubectl exec client -n dev -- wget -qO- http://web.dev"], ["kubectl exec client -n dev -- wget -qO- http://default.web"]],
    },
    {
        id: "nodeport",
        world: 2,
        icon: "🚪",
        title: "NodePort",
        story: "Outside users cannot reach a ClusterIP. A NodePort Service opens the same port on every node, so you can reach the app at <node address>:<port>.",
        goal: "Change the web Service to type NodePort with nodePort 30080, so curl http://worker-1:30080 works from outside.",
        hint: 'kubectl patch service web -p \'{"spec":{"type":"NodePort","ports":[{"port":80,"nodePort":30080}]}}\'   then   curl http://worker-1:30080',
        learned: "NodePort ports are in the range 30000-32767. Every node listens on it, and forwards to the Service, even nodes that run none of its pods.",
        setup: ["kubectl create deployment web --image=nginx --replicas=2", "kubectl expose deployment web --port=80"],
        quiz: { question: "Which range do NodePort ports come from, by default?", options: ["30000-32767", "1-1023", "8000-9000"], answer: 0 },
        check: (c) => httpRequest(c, "curl", { kind: "outside" }, "http://worker-1:30080", undefined, false).ok,
        solve: [patch("service", "web", '{"spec":{"type":"NodePort","ports":[{"port":80,"nodePort":30080}]}}'), "curl http://worker-1:30080"],
        wrong: [[patch("service", "web", '{"spec":{"type":"NodePort"}}')], ["curl http://worker-1:80"], [patch("service", "web", '{"spec":{"type":"NodePort","ports":[{"port":80,"nodePort":8080}]}}')]],
    },
    {
        id: "loadbalancer",
        world: 2,
        icon: "⚖",
        title: "LoadBalancer",
        story: "NodePort is awkward for real users. A LoadBalancer Service asks the cloud (or a bare-metal helper like MetalLB) for a public address. In this practice cluster, one is pretended for you.",
        goal: "Make the web Service type LoadBalancer, wait for it to get an EXTERNAL-IP, and fetch the page with curl.",
        hint: 'kubectl patch service web -p \'{"spec":{"type":"LoadBalancer"}}\'   then   kubectl get svc web   (wait for the EXTERNAL-IP)   then   curl <that IP>',
        learned: "A LoadBalancer Service builds on a NodePort and adds an external address that the cloud provider fills in. Without a provider the EXTERNAL-IP stays <pending>.",
        setup: ["kubectl create deployment web --image=nginx --replicas=2", "kubectl expose deployment web --port=80"],
        quiz: { question: "A LoadBalancer Service shows EXTERNAL-IP <pending> forever on a plain cluster. Why?", options: ["Nothing is there to create the load balancer, like a cloud provider", "The pods are not Ready", "The port number is too low"], answer: 0 },
        check: (c) => {
            const ip = c.find("Service", "web", "default")?.status?.loadBalancer?.ingress?.[0]?.ip;
            return !!ip && httpRequest(c, "curl", { kind: "outside" }, `http://${ip}`, undefined, false).ok;
        },
        solve: [patch("service", "web", '{"spec":{"type":"LoadBalancer"}}'), { wait: 4 }],
        wrong: [[patch("service", "web", '{"spec":{"type":"NodePort"}}'), { wait: 6 }], ["kubectl scale deployment web --replicas=3"]],
    },
    {
        id: "ingress",
        world: 2,
        icon: "🛣",
        title: "Ingress",
        story: "One load balancer per app gets expensive. An Ingress sends many paths and hostnames through one entrance. The file ingress.yaml routes /blue to the blue Service. Add a route for /green.",
        goal: "Edit ingress.yaml so that http://shop.local/blue shows a blue pod and http://shop.local/green shows a green pod. Apply it and test with curl.",
        hint: "Copy the /blue path block, change the path to /green and the service name to green. kubectl apply -f ingress.yaml   then   curl http://shop.local/green",
        learned: "An Ingress holds routing rules (host and path to Service). An ingress controller, here nginx, reads them and does the routing. The rewrite-target annotation strips the path prefix.",
        files: { "ingress.yaml": INGRESS_YAML(false) },
        setup: [
            "kubectl create deployment blue --image=nginx:1.25 --replicas=2",
            "kubectl create deployment green --image=nginx:1.27 --replicas=2",
            "kubectl expose deployment blue --port=80",
            "kubectl expose deployment green --port=80",
            { file: "ingress.yaml", text: INGRESS_YAML(false) },
            "kubectl apply -f ingress.yaml",
        ],
        quiz: { question: "What does an Ingress need in the cluster to do anything?", options: ["An ingress controller that reads it", "A NodePort on every Service", "A ConfigMap named ingress"], answer: 0 },
        check: (c) => {
            const b = httpRequest(c, "curl", { kind: "outside" }, "http://shop.local/blue", undefined, false);
            const g = httpRequest(c, "curl", { kind: "outside" }, "http://shop.local/green", undefined, false);
            return b.ok && g.ok && !!b.body?.includes("pod blue-") && !!g.body?.includes("pod green-");
        },
        solve: [{ file: "ingress.yaml", text: INGRESS_YAML(true) }, "kubectl apply -f ingress.yaml", "curl http://shop.local/green"],
        wrong: [["kubectl apply -f ingress.yaml"], [{ file: "ingress.yaml", text: INGRESS_YAML(true).replace(/name: green/, "name: blue") }, "kubectl apply -f ingress.yaml"]],
    },

    // ================= World 4: Config & secrets =================
    {
        id: "configmap",
        world: 3,
        icon: "📝",
        title: "A ConfigMap",
        story: "The app Deployment takes its settings from a ConfigMap called app-config. That ConfigMap does not exist yet, so the pods show CreateContainerConfigError.",
        goal: "Create the ConfigMap app-config with GREETING=Hello. The pods should start and see GREETING=Hello.",
        hint: "kubectl describe pod <app pod> says the configmap is not found. kubectl create configmap app-config --from-literal=GREETING=Hello",
        learned: "A ConfigMap keeps settings outside the image. Pods that need a missing ConfigMap wait with CreateContainerConfigError, and start by themselves once it exists.",
        setup: [{ file: "app.yaml", text: APP_CM_YAML }, "kubectl apply -f app.yaml"],
        quiz: { question: "A pod shows CreateContainerConfigError. What should you check?", options: ["That the ConfigMap or Secret it references exists, with the right keys", "That the node has enough disk", "That the image tag is valid"], answer: 0 },
        check: (c) => allReady(c, "default", { app: "app" }, 2) && live(c, "default", { app: "app" }).every((p) => podEnv(p, "GREETING") === "Hello"),
        solve: ["kubectl create configmap app-config --from-literal=GREETING=Hello"],
        wrong: [["kubectl create configmap app-conf --from-literal=GREETING=Hello"], ["kubectl create configmap app-config --from-literal=greeting=Hello"], ["kubectl create configmap app-config --from-literal=GREETING=Hi"]],
    },
    {
        id: "configmap-update",
        world: 3,
        icon: "♻",
        title: "Changing a ConfigMap",
        story: "The app says Hello. Marketing wants it to say Howdy. You edit the ConfigMap, but the running pods still say Hello.",
        goal: "Change GREETING in the ConfigMap to Howdy, and make every app pod use the new value.",
        hint: 'kubectl patch configmap app-config -p \'{"data":{"GREETING":"Howdy"}}\'   then   kubectl rollout restart deployment/app',
        learned: "Environment variables from a ConfigMap are read once, when the container starts. A running pod does not see changes. Restart the pods (kubectl rollout restart) to pick up the new value.",
        setup: [{ file: "app.yaml", text: APP_CM_YAML }, "kubectl create configmap app-config --from-literal=GREETING=Hello", "kubectl apply -f app.yaml"],
        quiz: { question: "You change a ConfigMap used for env variables. When do running pods see the new value?", options: ["After the pod restarts", "At once", "After one hour"], answer: 0 },
        check: (c) => allReady(c, "default", { app: "app" }, 2) && live(c, "default", { app: "app" }).every((p) => podEnv(p, "GREETING") === "Howdy"),
        solve: [patch("configmap", "app-config", '{"data":{"GREETING":"Howdy"}}'), "kubectl rollout restart deployment/app"],
        wrong: [[patch("configmap", "app-config", '{"data":{"GREETING":"Howdy"}}')], ["kubectl rollout restart deployment/app"]],
    },
    {
        id: "secret",
        world: 3,
        icon: "🗝",
        title: "A Secret",
        story: "The db-client Deployment reads DB_PASSWORD from a Secret named db-creds, key password. The Secret is missing.",
        goal: "Create the Secret db-creds with password=s3cr3t. The pods must start with DB_PASSWORD=s3cr3t.",
        hint: "kubectl create secret generic db-creds --from-literal=password=s3cr3t   then   kubectl get secret db-creds -o yaml",
        learned: "A Secret is like a ConfigMap for sensitive values. Its data is only base64-encoded, which is not encryption. Anyone who can read the Secret can decode it, so use RBAC to protect it.",
        setup: [{ file: "db-client.yaml", text: DB_CLIENT_YAML }, "kubectl apply -f db-client.yaml"],
        quiz: { question: "A Secret value is shown as czNjcjN0 in kubectl get secret -o yaml. What is that?", options: ["The value in base64, which anyone can decode", "An encrypted value only the pod can read", "A random id"], answer: 0 },
        check: (c) => allReady(c, "default", { app: "db-client" }, 1) && live(c, "default", { app: "db-client" }).every((p) => podEnv(p, "DB_PASSWORD") === "s3cr3t"),
        solve: ["kubectl create secret generic db-creds --from-literal=password=s3cr3t", "kubectl get secret db-creds -o jsonpath={.data.password}"],
        wrong: [["kubectl create configmap db-creds --from-literal=password=s3cr3t"], ["kubectl create secret generic db-creds --from-literal=pass=s3cr3t"], ["kubectl create secret generic db-creds --from-literal=password=other"]],
    },

    // ================= World 5: Healthy apps =================
    {
        id: "readiness",
        world: 4,
        icon: "🚦",
        title: "Readiness probe",
        story: "The shop app needs 40 seconds to warm up after it starts. Without a readiness probe, Kubernetes sends it traffic right away, and users get 503 errors. Look at shop.yaml.",
        goal: "Add a readinessProbe on path /ready (port 8080) so a pod gets traffic only when it is ready. Apply, and wait until requests to the shop Service work.",
        hint: "In the container, add: readinessProbe: httpGet: path: /ready  port: 8080. Then kubectl apply -f shop.yaml and wait for the new pods.",
        learned: "A readiness probe decides whether a pod receives Service traffic. A failing pod stays Running but is removed from the endpoints until it passes.",
        files: { "shop.yaml": SHOP_YAML(false) },
        setup: [{ file: "shop.yaml", text: SHOP_YAML(false) }, "kubectl apply -f shop.yaml"],
        quiz: { question: "A pod fails its readiness probe. What happens?", options: ["It stays running, but gets no Service traffic", "It is restarted", "It is deleted and not replaced"], answer: 0 },
        check: (c) => {
            const d = dep(c, "shop");
            const p = d?.spec.template.spec.containers[0].readinessProbe?.httpGet;
            return !!p && (p.path === "/ready" || p.path === "/") && rolledOut(c, "shop") && allReady(c, "default", { app: "shop" }, 2) && serviceWorks(c, "shop", "default");
        },
        solve: [{ file: "shop.yaml", text: SHOP_YAML(true) }, "kubectl apply -f shop.yaml"],
        wrong: [[{ file: "shop.yaml", text: SHOP_YAML(true).replace("/ready", "/healthz") }, "kubectl apply -f shop.yaml"], ["kubectl scale deployment shop --replicas=4"]],
    },
    {
        id: "liveness",
        world: 4,
        icon: "💓",
        title: "Liveness probe",
        story: "The worker app freezes about 30 seconds after it starts. The pod still says Running 1/1, but it answers nothing. Kubernetes has no idea.",
        goal: "Add a livenessProbe (httpGet /healthz on port 8080) to the worker Deployment, so frozen pods are restarted automatically. Wait until a restart happened and the pods are Ready.",
        hint: 'kubectl patch deployment worker -p \'{"spec":{"template":{"spec":{"containers":[{"name":"worker","livenessProbe":{"httpGet":{"path":"/healthz","port":8080},"periodSeconds":5,"failureThreshold":2}}]}}}}\'',
        learned: "A liveness probe checks that the app still works. When it fails failureThreshold times in a row, the kubelet restarts the container. The RESTARTS column counts those restarts.",
        setup: [{ file: "worker.yaml", text: deploymentYaml("worker", { replicas: 2, image: DEMO, port: 8080, env: { HANG_AFTER: "30" } }) }, "kubectl apply -f worker.yaml"],
        quiz: { question: "A liveness probe fails 3 times in a row. What does the kubelet do?", options: ["Restarts the container", "Removes the pod from the Service only", "Marks the node as broken"], answer: 0 },
        check: (c) => {
            const d = dep(c, "worker");
            const probe = d?.spec.template.spec.containers[0].livenessProbe;
            const pods = live(c, "default", { app: "worker" });
            return !!probe && rolledOut(c, "worker") && pods.length === 2 && pods.every(isReady) && pods.reduce((s, p) => s + restarts(p), 0) >= 1;
        },
        solve: [patch("deployment", "worker", '{"spec":{"template":{"spec":{"containers":[{"name":"worker","livenessProbe":{"httpGet":{"path":"/healthz","port":8080},"periodSeconds":5,"failureThreshold":2}}]}}}}')],
        wrong: [[firstPodCmd("worker-")], ["kubectl scale deployment worker --replicas=4"], [patch("deployment", "worker", '{"spec":{"template":{"spec":{"containers":[{"name":"worker","readinessProbe":{"httpGet":{"path":"/ready","port":8080}}}]}}}}')]],
    },
    {
        id: "startup",
        world: 4,
        icon: "🐢",
        title: "Startup probe",
        story: "The slow app needs 60 seconds before it listens on its port. Its liveness probe starts at once, gives up after 15 seconds, and kills it again and again. The pod is stuck restarting.",
        goal: "Add a startupProbe so the app has up to 2 minutes to start. The new pod must be Ready with 0 restarts.",
        hint: 'Add a startupProbe (httpGet /healthz, port 8080) with periodSeconds: 10 and failureThreshold: 12. kubectl patch deployment slow -p \'{"spec":{"template":{"spec":{"containers":[{"name":"slow","startupProbe":{"httpGet":{"path":"/healthz","port":8080},"periodSeconds":10,"failureThreshold":12}}]}}}}\'',
        learned: "A startup probe runs first. Liveness and readiness probes wait until it succeeds. That way a slow starter is not killed, and a fast failure is still caught later by liveness.",
        setup: [
            {
                file: "slow.yaml",
                text: deploymentYaml("slow", { replicas: 1, image: DEMO, port: 8080, env: { START_DELAY: "60" }, extra: "          livenessProbe:\n            httpGet:\n              path: /healthz\n              port: 8080\n            periodSeconds: 5\n            failureThreshold: 3\n" }),
            },
            "kubectl apply -f slow.yaml",
            { wait: 12 },
        ],
        quiz: { question: "Why add a startupProbe to a slow-starting app?", options: ["Liveness checks wait until the app has started, so it is not killed while booting", "It makes the image download faster", "It gives the pod more CPU at start"], answer: 0 },
        check: (c) => {
            const d = dep(c, "slow");
            const pods = live(c, "default", { app: "slow" });
            return !!d?.spec.template.spec.containers[0].startupProbe && rolledOut(c, "slow") && pods.length === 1 && pods.every((p) => isReady(p) && restarts(p) === 0);
        },
        solve: [patch("deployment", "slow", '{"spec":{"template":{"spec":{"containers":[{"name":"slow","startupProbe":{"httpGet":{"path":"/healthz","port":8080},"periodSeconds":10,"failureThreshold":12}}]}}}}')],
        wrong: [[patch("deployment", "slow", '{"spec":{"template":{"spec":{"containers":[{"name":"slow","startupProbe":{"httpGet":{"path":"/healthz","port":8080},"periodSeconds":5,"failureThreshold":3}}]}}}}')], ["kubectl delete pod -l app=slow"]],
    },
    {
        id: "crashloop",
        world: 4,
        icon: "💥",
        title: "CrashLoopBackOff",
        story: "The orders pod keeps crashing. kubectl get pods shows CrashLoopBackOff and a growing RESTARTS count. The container starts, then exits at once.",
        goal: "Read the logs to learn why it crashes, fix it, and get orders Ready.",
        hint: "kubectl logs deployment/orders   says which variable is missing.   kubectl set env deployment/orders DB_HOST=db",
        learned: "CrashLoopBackOff means the container keeps exiting and Kubernetes waits longer (10s, 20s, 40s... up to 5 minutes) before each restart. kubectl logs (and --previous) tells you why it exits.",
        setup: [{ file: "orders.yaml", text: deploymentYaml("orders", { replicas: 1, image: DEMO, port: 8080, env: { REQUIRE: "DB_HOST" } }) }, "kubectl apply -f orders.yaml", { wait: 14 }],
        quiz: { question: "What does the back-off in CrashLoopBackOff mean?", options: ["Kubernetes waits longer between each restart of a crashing container", "The pod was moved back to the previous node", "The Deployment was rolled back"], answer: 0 },
        check: (c) => allReady(c, "default", { app: "orders" }, 1) && live(c, "default", { app: "orders" }).every((p) => !!podEnv(p, "DB_HOST")),
        solve: ["kubectl logs deployment/orders", "kubectl set env deployment/orders DB_HOST=db"],
        wrong: [["kubectl delete pod -l app=orders"], ["kubectl set env deployment/orders DB_PORT=5432"], ["kubectl scale deployment orders --replicas=3"]],
    },
    {
        id: "oomkilled",
        world: 4,
        icon: "🧠",
        title: "OOMKilled",
        story: "The cruncher pod keeps restarting. kubectl describe shows Last State: Terminated, Reason: OOMKilled, Exit Code: 137. The app uses 200 MiB, and its memory limit is 128Mi.",
        goal: "Raise the memory limit so that cruncher runs without being killed.",
        hint: "kubectl set resources deployment/cruncher --limits=memory=256Mi",
        learned: "A container that uses more memory than its limit is killed with OOMKilled (exit code 137). The limit is a hard ceiling. Requests are for scheduling, limits are for enforcement.",
        setup: [
            {
                file: "cruncher.yaml",
                text: deploymentYaml("cruncher", {
                    replicas: 1,
                    image: "polinux/stress",
                    extra: `          command: ["stress"]\n          args: ["--vm", "1", "--vm-bytes", "200M"]\n          resources:\n            limits:\n              memory: 128Mi\n`,
                }),
            },
            "kubectl apply -f cruncher.yaml",
            { wait: 14 },
        ],
        quiz: { question: "A container uses more memory than its limit. What happens?", options: ["It is killed with OOMKilled", "It is slowed down only", "It moves to a bigger node"], answer: 0 },
        check: (c) => {
            const pods = live(c, "default", { app: "cruncher" });
            return rolledOut(c, "cruncher") && pods.length === 1 && pods.every((p) => isReady(p) && restarts(p) === 0) && pods[0].spec.containers[0].resources.limits.memory !== "128Mi";
        },
        solve: ["kubectl describe deployment cruncher", "kubectl set resources deployment/cruncher --limits=memory=256Mi"],
        wrong: [["kubectl set resources deployment/cruncher --limits=memory=150Mi"], ["kubectl set resources deployment/cruncher --requests=memory=256Mi"], ["kubectl delete pod -l app=cruncher"]],
    },

    // ================= World 6: Scheduling =================
    {
        id: "requests-pending",
        world: 5,
        icon: "📏",
        title: "Requests and Pending pods",
        story: "The big Deployment asks for 3 CPUs per pod. Each node has only 2. The pods stay Pending, and the Events say Insufficient cpu.",
        goal: "Lower the CPU request so both big pods get scheduled and run.",
        hint: "kubectl describe pod <big pod>   shows 0/4 nodes are available.   kubectl set resources deployment/big --requests=cpu=500m",
        learned: "The scheduler only places a pod where the node still has enough unreserved CPU and memory for its requests. A pod that fits nowhere stays Pending.",
        setup: ["kubectl create deployment big --image=nginx --replicas=2", "kubectl set resources deployment/big --requests=cpu=3"],
        quiz: { question: "Why is a pod Pending with the message Insufficient cpu?", options: ["No node has enough free CPU for the pod's requests", "The image is missing", "The namespace is full"], answer: 0 },
        check: (c) => allReady(c, "default", { app: "big" }, 2) && rolledOut(c, "big"),
        solve: ["kubectl set resources deployment/big --requests=cpu=500m"],
        wrong: [["kubectl set resources deployment/big --requests=cpu=2500m"], ["kubectl scale deployment big --replicas=1"], [firstPodCmd("big-")]],
    },
    {
        id: "taints",
        world: 5,
        icon: "☣",
        title: "Taints and tolerations",
        story: "Node worker-3 is reserved for batch work: it has the taint dedicated=batch:NoSchedule. The crunch Deployment (in crunch.yaml) must run its 3 pods only on worker-3.",
        goal: "Edit crunch.yaml: let the pods tolerate the taint, and pin them to worker-3 with a nodeSelector. Apply it so all 3 pods run on worker-3.",
        hint: "Under spec.template.spec add tolerations (key: dedicated, operator: Equal, value: batch, effect: NoSchedule) and nodeSelector: kubernetes.io/hostname: worker-3",
        learned: "A taint repels pods. A toleration lets a pod ignore a taint, but does not attract it. To also keep a pod ON a node, add a nodeSelector or node affinity.",
        files: { "crunch.yaml": CRUNCH_YAML(false) },
        setup: ["kubectl taint nodes worker-3 dedicated=batch:NoSchedule"],
        quiz: { question: "A pod tolerates the taint of worker-3. Will it always run there?", options: ["No, it may still run on other nodes", "Yes, tolerations attract pods", "Only if it has no resource requests"], answer: 0 },
        check: (c) => {
            const pods = live(c, "default", { app: "crunch" });
            return pods.length === 3 && pods.every((p) => isReady(p) && p.spec.nodeName === "worker-3") && !!dep(c, "crunch")?.spec.template.spec.tolerations?.some((t: any) => t.key === "dedicated");
        },
        solve: [{ file: "crunch.yaml", text: CRUNCH_YAML(true) }, "kubectl apply -f crunch.yaml"],
        wrong: [["kubectl apply -f crunch.yaml"], [{ file: "crunch.yaml", text: CRUNCH_YAML(true).replace(/      nodeSelector:\n        kubernetes.io\/hostname: worker-3\n/, "") }, "kubectl apply -f crunch.yaml"], [{ file: "crunch.yaml", text: CRUNCH_YAML(true).replace(/      tolerations:\n(        .*\n){4}/, "") }, "kubectl apply -f crunch.yaml"]],
    },
    {
        id: "node-selector",
        world: 5,
        icon: "🏷",
        title: "nodeSelector and node labels",
        story: "The cache Deployment must run on nodes with fast disks (nodeSelector disktype=ssd). No node has that label, so its 2 pods are Pending.",
        goal: "Label one node disktype=ssd so the cache pods get scheduled there.",
        hint: "kubectl get nodes --show-labels   then   kubectl label node worker-2 disktype=ssd",
        learned: "A nodeSelector lists labels a node must have. Pods wait in Pending until some node has them all. Adding the label to a node is enough, no restart needed.",
        setup: ["kubectl create deployment cache --image=nginx --replicas=2", patch("deployment", "cache", '{"spec":{"template":{"spec":{"nodeSelector":{"disktype":"ssd"}}}}}')],
        quiz: { question: "How do you let Pending pods with nodeSelector disktype=ssd run?", options: ["Label a node with disktype=ssd", "Label the pods with disktype=ssd", "Restart the scheduler"], answer: 0 },
        check: (c) => {
            const pods = live(c, "default", { app: "cache" });
            return pods.length === 2 && pods.every((p) => isReady(p) && c.find("Node", p.spec.nodeName)?.metadata.labels?.disktype === "ssd");
        },
        solve: ["kubectl label node worker-2 disktype=ssd"],
        wrong: [["kubectl label node worker-2 disktype=sdd"], ["kubectl label pods -l app=cache disktype=ssd"], ["kubectl scale deployment cache --replicas=1"]],
    },
    {
        id: "anti-affinity",
        world: 5,
        icon: "🧲",
        title: "Pod anti-affinity",
        story: "All 3 cache pods ended up on worker-1 while the others were being repaired. If worker-1 dies, the cache is gone. You want one pod per node.",
        goal: "Edit cache.yaml and add a required podAntiAffinity with topologyKey kubernetes.io/hostname. Apply it so the 3 pods run on 3 different nodes.",
        hint: "Under spec.template.spec add affinity: podAntiAffinity: requiredDuringSchedulingIgnoredDuringExecution: with a labelSelector for app: cache and topologyKey: kubernetes.io/hostname",
        learned: "Pod anti-affinity keeps pods apart: with topologyKey hostname, no two matching pods may share a node. Required rules are hard. A pod that cannot follow them stays Pending.",
        files: { "cache.yaml": CACHE_YAML(false) },
        setup: ["kubectl cordon worker-2", "kubectl cordon worker-3", { file: "cache.yaml", text: CACHE_YAML(false) }, "kubectl apply -f cache.yaml", { wait: 8 }, "kubectl uncordon worker-2", "kubectl uncordon worker-3"],
        quiz: { question: "A pod has a required anti-affinity against its own label, and there are more pods than nodes. What happens to the extra pods?", options: ["They stay Pending", "They share a node anyway", "They go to the control plane"], answer: 0 },
        check: (c) => {
            const pods = live(c, "default", { app: "cache" });
            const rule = dep(c, "cache")?.spec.template.spec.affinity?.podAntiAffinity?.requiredDuringSchedulingIgnoredDuringExecution?.[0];
            return rule?.topologyKey === "kubernetes.io/hostname" && rolledOut(c, "cache") && pods.length === 3 && pods.every(isReady) && new Set(pods.map((p) => p.spec.nodeName)).size === 3;
        },
        solve: [{ file: "cache.yaml", text: CACHE_YAML(true) }, "kubectl apply -f cache.yaml"],
        wrong: [["kubectl rollout restart deployment/cache"], ["kubectl apply -f cache.yaml"], [{ file: "cache.yaml", text: CACHE_YAML(true).replace("requiredDuringSchedulingIgnoredDuringExecution", "preferredDuringSchedulingIgnoredDuringExecution") }, "kubectl apply -f cache.yaml"]],
    },

    // ================= World 7: Batch & node agents =================
    {
        id: "job",
        world: 6,
        icon: "📦",
        title: "A Job",
        story: "Some work runs once and ends, like a report. A Job starts pods, waits until they finish successfully, and records it.",
        goal: "Create a Job named report that runs busybox with the command echo done. Wait until it shows Complete 1/1.",
        hint: "kubectl create job report --image=busybox -- echo done   then   kubectl get jobs   and   kubectl logs job/report",
        learned: "A Job runs pods until the requested number have finished with success. Unlike a Deployment, finished pods are not restarted, they show Completed.",
        quiz: { question: "How is a Job different from a Deployment?", options: ["A Job runs until its work completes, a Deployment keeps pods running", "A Job needs a Service", "A Job can only use one node"], answer: 0 },
        check: (c) => {
            const j = c.find("Job", "report", "default");
            return !!j && j.status?.conditions?.[0]?.type === "Complete" && j.status.succeeded >= 1;
        },
        solve: ["kubectl create job report --image=busybox -- echo done"],
        wrong: [["kubectl run report --image=busybox -- echo done"], ["kubectl create job report --image=busybox -- sh -c 'exit 1'"], ["kubectl create deployment report --image=busybox"]],
    },
    {
        id: "failing-job",
        world: 6,
        icon: "🧯",
        title: "A Job that fails",
        story: "The Job flaky ran its pod, which failed again and again until backoffLimit was reached. The Job is now Failed. A Job's pod template cannot be edited, so you cannot just fix it in place.",
        goal: "Fix the command in flaky-job.yaml (make it exit with success), delete the failed Job, and apply the new one. It must end Complete.",
        hint: "kubectl logs on a failed pod tells the story. Change the command to echo ok. kubectl delete job flaky   then   kubectl apply -f flaky-job.yaml",
        learned: "A failed pod is retried with growing delays until backoffLimit. After that the Job is Failed. Job templates are immutable: delete the Job and create it again.",
        files: { "flaky-job.yaml": FLAKY_YAML("echo connecting to db; exit 1") },
        setup: [{ file: "flaky-job.yaml", text: FLAKY_YAML("echo connecting to db; exit 1") }, "kubectl apply -f flaky-job.yaml", { wait: 40 }],
        quiz: { question: "What does backoffLimit: 2 mean?", options: ["After more than 2 failed retries the Job is marked Failed", "The Job waits 2 seconds between runs", "The Job runs exactly 2 pods in parallel"], answer: 0 },
        check: (c) => {
            const j = c.find("Job", "flaky", "default");
            return !!j && j.status?.conditions?.[0]?.type === "Complete";
        },
        solve: [{ file: "flaky-job.yaml", text: FLAKY_YAML("echo ok") }, "kubectl delete job flaky", "kubectl apply -f flaky-job.yaml"],
        wrong: [[{ file: "flaky-job.yaml", text: FLAKY_YAML("echo ok") }, "kubectl apply -f flaky-job.yaml"], ["kubectl delete job flaky"], ["kubectl delete job flaky", "kubectl apply -f flaky-job.yaml"]],
    },
    {
        id: "cronjob",
        world: 6,
        icon: "⏰",
        title: "A CronJob",
        story: "A report must run every minute for a demo. A CronJob creates a new Job on a schedule written in cron format.",
        goal: 'Create a CronJob named tick that runs every minute (schedule "*/1 * * * *") with busybox and echo tick. Wait until at least 2 of its Jobs have completed.',
        hint: 'kubectl create cronjob tick --image=busybox --schedule="*/1 * * * *" -- echo tick   then wait, and kubectl get jobs',
        learned: "A CronJob creates a Job at each scheduled time. The five fields are minute, hour, day of month, month, day of week. Old finished Jobs are cleaned up by the history limits.",
        quiz: { question: 'What does the schedule "*/5 * * * *" mean?', options: ["Every 5 minutes", "At 5 past every hour", "Every 5 hours"], answer: 0 },
        check: (c) => !!c.find("CronJob", "tick", "default") && c.list("Job", "default").filter((j) => j.metadata.name.startsWith("tick-") && j.status?.conditions?.[0]?.type === "Complete").length >= 2,
        solve: ['kubectl create cronjob tick --image=busybox --schedule="*/1 * * * *" -- echo tick', { wait: 40 }],
        wrong: [['kubectl create cronjob tick --image=busybox --schedule="0 3 * * *" -- echo tick', { wait: 40 }], ["kubectl create job tick --image=busybox -- echo tick", { wait: 40 }]],
    },
    {
        id: "daemonset",
        world: 6,
        icon: "😈",
        title: "DaemonSet",
        story: "A log agent must run once on every node, including the control-plane node. That is the job of a DaemonSet. The control-plane has a taint, so a plain DaemonSet skips it.",
        goal: "Apply agent.yaml as a DaemonSet that runs a Ready pod on all 4 nodes. You will need a toleration.",
        hint: "Add under spec.template.spec:  tolerations:  - operator: Exists    then kubectl apply -f agent.yaml and kubectl get pods -o wide",
        learned: "A DaemonSet runs one pod on each (matching) node, and adds one when a node joins. It obeys taints like other pods, so it needs a toleration to run on tainted nodes such as the control plane.",
        files: { "agent.yaml": AGENT_YAML(false) },
        quiz: { question: "Which workload runs exactly one pod on every node?", options: ["DaemonSet", "Deployment", "Job"], answer: 0 },
        check: (c) => {
            const d = c.find("DaemonSet", "log-agent", "default");
            const pods = live(c, "default", { app: "log-agent" });
            return !!d && pods.length === 4 && pods.every(isReady) && new Set(pods.map((p) => p.spec.nodeName)).size === 4;
        },
        solve: [{ file: "agent.yaml", text: AGENT_YAML(true) }, "kubectl apply -f agent.yaml"],
        wrong: [["kubectl apply -f agent.yaml"], ["kubectl create deployment log-agent --image=busybox --replicas=4"]],
    },

    // ================= World 8: State & scale =================
    {
        id: "statefulset",
        world: 7,
        icon: "🗃",
        title: "StatefulSet",
        story: "A database needs steady names (db-0, db-1, db-2) and its own disk for each pod. A StatefulSet gives each pod a fixed identity and a PersistentVolumeClaim of its own. The file db.yaml has a headless Service and a StatefulSet.",
        goal: "Apply db.yaml. Wait until db-0, db-1 and db-2 are Ready, each with a Bound claim, and db-1 has its own DNS name.",
        hint: "kubectl apply -f db.yaml   then   kubectl get pods -w (they start one by one)   and   kubectl get pvc",
        learned: "StatefulSet pods start in order (db-0, then db-1...) and keep their names. volumeClaimTemplates make one PVC per pod. A headless Service (clusterIP: None) gives each pod a DNS name like db-1.db.",
        files: { "db.yaml": DB_YAML(3) },
        quiz: { question: "A StatefulSet has 3 replicas. In which order are the pods created?", options: ["db-0, then db-1, then db-2, each when the one before is Ready", "All three at once", "In random order"], answer: 0 },
        check: (c) => {
            const s = c.find("StatefulSet", "db", "default");
            const claims = ["data-db-0", "data-db-1", "data-db-2"].map((n) => c.find("PersistentVolumeClaim", n, "default"));
            return !!s && s.status?.readyReplicas === 3 && claims.every((p) => p?.status?.phase === "Bound") && !!resolveHost(c, "db-1.db.default.svc.cluster.local", "default");
        },
        solve: ["kubectl apply -f db.yaml"],
        wrong: [["kubectl create deployment db --image=nginx --replicas=3"], [{ file: "db.yaml", text: DB_YAML(3).replace("serviceName: db", "serviceName: dbs").replace(/^kind: Service[\s\S]*?---\n/m, "") }, "kubectl apply -f db.yaml"]],
    },
    {
        id: "pvc-persist",
        world: 7,
        icon: "💽",
        title: "Data that survives",
        story: "The db StatefulSet is running with a volume mounted at /data. Pods are disposable, but the claim is not. Let's prove that data outlives a pod.",
        goal: "Write a file /data/note.txt in pod db-0, delete the pod, and check that the new db-0 still has the file.",
        hint: 'kubectl exec db-0 -- sh -c "echo hello > /data/note.txt"   then   kubectl delete pod db-0   then (after it is back)   kubectl exec db-0 -- cat /data/note.txt',
        learned: "The pod is replaced, but it gets the same name and re-attaches the same PersistentVolumeClaim, so the files are still there. Files outside the volume vanish with the pod.",
        setup: [{ file: "db.yaml", text: DB_YAML(2) }, "kubectl apply -f db.yaml", { wait: 14 }],
        quiz: { question: "Pod db-0 is deleted. What happens to the PVC data-db-0?", options: ["It stays, and the new db-0 uses it again", "It is deleted with the pod", "It moves to db-1"], answer: 0 },
        check: (c) => {
            const pvc = c.find("PersistentVolumeClaim", "data-db-0", "default");
            const pod = c.find("Pod", "db-0", "default");
            return (c.counters["deleted:Pod"] ?? 0) >= 1 && !!pvc?._files?.["note.txt"] && !!pod && pod.status?.phase === "Running" && isReady(pod);
        },
        solve: ['kubectl exec db-0 -- sh -c "echo hello > /data/note.txt"', "kubectl delete pod db-0", { wait: 8 }, "kubectl exec db-0 -- cat /data/note.txt"],
        wrong: [['kubectl exec db-0 -- sh -c "echo hello > /tmp/note.txt"', "kubectl delete pod db-0", { wait: 8 }], ['kubectl exec db-0 -- sh -c "echo hello > /data/note.txt"']],
    },
    {
        id: "hpa",
        world: 7,
        icon: "📊",
        title: "Autoscaling with an HPA",
        story: "The php Deployment has 1 pod that asks for 100m CPU. When load grows, you want Kubernetes to add pods by itself. (A metrics server is assumed to be installed.)",
        goal: "Create a HorizontalPodAutoscaler for php (target 50% CPU, 1 to 5 pods). Then start a load generator that calls the php Service, and watch php scale to at least 3 pods.",
        hint: 'kubectl autoscale deployment php --cpu-percent=50 --min=1 --max=5   then   kubectl run load --image=busybox -- sh -c "while true; do wget -q -O- http://php; done"',
        learned: "The HPA compares the average CPU use with the target (as a percent of the request) and sets replicas = ceil(current x usage / target). It scales up quickly and down slowly (after about 5 minutes of low load).",
        setup: [
            { file: "php.yaml", text: deploymentYaml("php", { replicas: 1, image: DEMO, port: 8080, extra: "          resources:\n            requests:\n              cpu: 100m\n" }) + "---\n" + serviceYaml("php", { port: 80, target: 8080 }) },
            "kubectl apply -f php.yaml",
        ],
        quiz: { question: "An HPA targets 50% CPU. Pods use 100% of their request on average. What does it do?", options: ["Roughly doubles the replicas", "Halves the replicas", "Restarts the pods"], answer: 0 },
        check: (c) => !!c.list("HorizontalPodAutoscaler", "default").find((h) => h.spec.scaleTargetRef.name === "php") && (dep(c, "php")?.spec.replicas ?? 0) >= 3,
        solve: ["kubectl autoscale deployment php --cpu-percent=50 --min=1 --max=5", 'kubectl run load --image=busybox -- sh -c "while true; do wget -q -O- http://php; done"', { wait: 20 }],
        wrong: [["kubectl autoscale deployment php --cpu-percent=50 --min=1 --max=5", { wait: 30 }], ['kubectl run load --image=busybox -- sh -c "while true; do wget -q -O- http://php; done"', { wait: 30 }], ["kubectl autoscale deployment php --cpu-percent=50 --min=1 --max=1", 'kubectl run load --image=busybox -- sh -c "while true; do wget -q -O- http://php; done"', { wait: 30 }]],
    },

    // ================= World 9: Access & final test =================
    {
        id: "rbac",
        world: 8,
        icon: "🔑",
        title: "RBAC: least privilege",
        story: "A service account called reader in namespace dev must be able to look at pods in dev, and do nothing else. RBAC is deny by default: you give permissions with a Role and a RoleBinding.",
        goal: "Create a Role that allows get and list on pods in dev, and bind it to the reader service account. Check with kubectl auth can-i --as.",
        hint: "kubectl create role pod-reader --verb=get,list --resource=pods -n dev   then   kubectl create rolebinding reader-binding --role=pod-reader --serviceaccount=dev:reader -n dev",
        learned: "A Role lists allowed verbs on resources in one namespace. A RoleBinding gives that Role to users or service accounts. Anything not allowed is denied. Give the least you can.",
        setup: ["kubectl create namespace dev", "kubectl create serviceaccount reader -n dev", "kubectl run web --image=nginx -n dev"],
        quiz: { question: "A service account has no Role bound to it. Can it list pods?", options: ["No, RBAC denies everything that is not allowed", "Yes, reading is always allowed", "Only in the default namespace"], answer: 0 },
        check: (c) => {
            const me = saName("dev", "reader");
            return authorize(c, me, "get", "pods", "dev") && authorize(c, me, "list", "pods", "dev") && !authorize(c, me, "delete", "pods", "dev") && !authorize(c, me, "list", "pods", "default") && !authorize(c, me, "get", "secrets", "dev");
        },
        solve: ["kubectl create role pod-reader --verb=get,list --resource=pods -n dev", "kubectl create rolebinding reader-binding --role=pod-reader --serviceaccount=dev:reader -n dev", "kubectl auth can-i list pods -n dev --as=system:serviceaccount:dev:reader"],
        wrong: [["kubectl create rolebinding reader-binding --clusterrole=cluster-admin --serviceaccount=dev:reader -n dev"], ["kubectl create role pod-reader --verb=get,list,delete --resource=pods -n dev", "kubectl create rolebinding reader-binding --role=pod-reader --serviceaccount=dev:reader -n dev"], ["kubectl create clusterrolebinding reader-all --clusterrole=view --serviceaccount=dev:reader"], ["kubectl create role pod-reader --verb=get,list --resource=pods -n dev"]],
    },
    {
        id: "final-shop",
        world: 8,
        icon: "🏁",
        title: "Fix the shop",
        story: "The shop is down. You are in namespace shop. Visitors who call http://shop.local/api get errors. The api pods, the Service and the Ingress were all set up by someone in a hurry, and more than one thing is wrong.",
        goal: "Make curl http://shop.local/api return a page from an api pod.",
        hint: "Work from the pods outward. kubectl get pods (status?), kubectl describe pod, kubectl get endpoints api, kubectl describe svc api. There are three faults: a missing ConfigMap api-config (key GREETING), the Service selector, and the Service targetPort (pods listen on 8080).",
        learned: "Debugging Kubernetes is a walk from the pod to the outside: pod status and events, then Service selector and endpoints, then ports, then Ingress. Fix one layer at a time and test.",
        setup: [{ file: "shop.yaml", text: SHOP_NS_YAML }, "kubectl apply -f shop.yaml", "kubectl config set-context --current --namespace=shop"],
        quiz: { question: "The Service api has no endpoints. Which comes first?", options: ["Compare the Service selector with the pod labels, and check the pods are Ready", "Restart every node", "Delete the Ingress"], answer: 0 },
        check: (c) => {
            const r = httpRequest(c, "curl", { kind: "outside" }, "http://shop.local/api", undefined, false);
            return r.ok && !!r.body?.includes("pod api-");
        },
        solve: ["kubectl get pods", "kubectl create configmap api-config --from-literal=GREETING=welcome", patch("service", "api", '{"spec":{"selector":{"app":"api"},"ports":[{"port":80,"targetPort":8080}]}}')],
        wrong: [["kubectl create configmap api-config --from-literal=GREETING=welcome"], [patch("service", "api", '{"spec":{"selector":{"app":"api"}}}')], [patch("service", "api", '{"spec":{"selector":{"app":"api"},"ports":[{"port":80,"targetPort":8080}]}}')], ["kubectl create configmap api-config --from-literal=GREETING=welcome", patch("service", "api", '{"spec":{"selector":{"app":"api"}}}')]],
    },
];

function firstPodCmd(prefix: string, ns = "default") {
    return (c: Cluster) => `kubectl delete pod ${c.livePods(ns).find((p) => p.metadata.name.startsWith(prefix))!.metadata.name}`;
}
function firstPodNotReady() {
    return (c: Cluster) => `kubectl delete pod ${c.livePods("default").find((p) => !isReady(p))!.metadata.name}`;
}

export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);
