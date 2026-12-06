// Missions for EKS Captain. They run on the offline engine in lib/k8s-sim.
// Each mission has a check (is the goal met?) and solve steps (used by tests and by "jump to world").

import { Cluster, podActive, podReady, podsOn, isDaemonPod, anyDeploymentReady, authorize, identityFor, infoFor, parseMem, upFor, ADDON_VERSIONS, type ExecResult, type Obj } from "@/lib/k8s-sim";

type ExecInfo = { pod: string; podUid: string; read?: string; readOk?: boolean; storage?: string };

export const WORLDS = [
    { icon: "🌱", title: "Basics", summary: "Nodes, pods and Deployments. Self-healing, resource requests, scheduling, node groups, LoadBalancer Services." },
    { icon: "🛠", title: "Day-2 operations", summary: "Logs, rolling updates, broken images, describe and events, rollback, CrashLoopBackOff, ConfigMaps and Secrets." },
    { icon: "📁", title: "Namespaces & YAML", summary: "Namespaces and contexts, writing YAML with --dry-run, kubectl apply, label selectors and endpoints." },
    { icon: "🌐", title: "Ingress", summary: "Ingress rules, the AWS Load Balancer Controller, one ALB for many apps." },
    { icon: "⎈", title: "Helm", summary: "Chart repositories, install, upgrade, rollback, path routing with Ingress." },
    { icon: "🔐", title: "RBAC", summary: "auth can-i, Roles and RoleBindings, ServiceAccounts, least privilege." },
    { icon: "🚀", title: "Autoscaling & Karpenter", summary: "metrics-server and HPA, CPU requests, Karpenter NodePools, spot, consolidation, cleanup." },
    { icon: "❤️", title: "Healthy apps", summary: "Readiness and liveness probes, OOMKilled and memory limits, PodDisruptionBudgets, ResourceQuota, LimitRange." },
    { icon: "💾", title: "Storage & batch", summary: "PVCs and StorageClasses, the EBS CSI driver, volumes and zones, StatefulSets, Jobs, CronJobs." },
    { icon: "🛡", title: "EKS security", summary: "IAM identities, EKS access entries and access policies, EKS Pod Identity for AWS access, NetworkPolicy with the VPC CNI." },
    { icon: "⬆", title: "Upgrade day", summary: "Versions and upgrade insights, removed APIs, control plane upgrade, add-on updates, rolling node upgrades and Karpenter drift." },
    { icon: "🧲", title: "Scheduling control", summary: "Taints and tolerations, nodeSelector and labels, NoExecute evictions, spreading across availability zones, pod anti-affinity." },
] as const;

export const RANKS = [
    { from: 0, icon: "🧒", title: "Deckhand" },
    { from: 6, icon: "⛵", title: "Sailor" },
    { from: 12, icon: "🧭", title: "Navigator" },
    { from: 20, icon: "🗺", title: "First Mate" },
    { from: 30, icon: "⚓", title: "Captain" },
    { from: 40, icon: "🎖", title: "Admiral" },
    { from: 49, icon: "🌟", title: "Fleet Admiral" },
    { from: 62, icon: "🛰", title: "Cloud Commander" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Kubernetes Hero" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

/** A solve step is a command, or a function that returns a command (or edits a file and returns nothing). */
export type Step = string | ((c: Cluster) => string | void) | { waitFor: (c: Cluster) => boolean };

export type Mission = {
    id: string;
    world: number;
    icon: string;
    title: string;
    story: string;
    goal: string;
    hint: string | ((c: Cluster) => string);
    /** Checked after every command and every tick. `last` is the most recent command. */
    check: (c: Cluster, last?: ExecResult) => boolean;
    learned: string;
    quiz: { question: string; options: string[]; answer: number };
    /** Files put in the Files tab when the mission starts */
    files?: Record<string, string>;
    solve: Step[];
    /** Ticks to wait after each solve step (default 12). Lower it when timing matters. */
    solveTicks?: number;
};

// ---------- helpers ----------
const dep = (c: Cluster, ns: string, name: string) => c.get("Deployment", ns, name);
/** The deployment exists and every pod is updated and ready (optionally with exactly n replicas). */
function settled(c: Cluster, ns: string, name: string, n?: number): boolean {
    const d = dep(c, ns, name);
    if (!d) return false;
    const want = d.spec.replicas;
    const s = d.status ?? {};
    return (n === undefined || want === n) && s.readyReplicas === want && s.updatedReplicas === want && s.replicas === want;
}
const podsOf = (c: Cluster, ns: string, app: string) => c.list("Pod", ns).filter((p) => podActive(p) && (p.metadata.labels?.app === app || p.metadata.labels?.["app.kubernetes.io/instance"] === app));
const pending = (c: Cluster, ns: string, app: string) => podsOf(c, ns, app).filter((p) => !p.spec.nodeName);
const broken = (c: Cluster, ns: string, app: string) => podsOf(c, ns, app).filter((p) => ["ImagePullBackOff", "ErrImagePull", "CrashLoopBackOff", "Error"].includes(p.status?.reason));
const image = (c: Cluster, ns: string, name: string) => dep(c, ns, name)?.spec.template.spec.containers[0].image as string | undefined;
const firstPod = (c: Cluster, ns: string, app: string, ok = true) => (podsOf(c, ns, app).find((p) => (ok ? podReady(p) : true)) ?? podsOf(c, ns, app)[0])?.metadata.name ?? "<pod-name>";
const lbHost = (o?: Obj): string | undefined => o?.status?.loadBalancer?.ingress?.[0]?.hostname;
const isGet = (r: ExecResult | undefined, res: string) => !!r && r.ok && r.tool === "kubectl" && r.verb === "get" && r.resource === res;
const httpOk = (r?: ExecResult) => r?.extra?.http?.status === 200;
const groupNodes = (c: Cluster) => c.list("Node").filter((n) => n.metadata.labels?.["eks.amazonaws.com/nodegroup"]);
const karpenterNodes = (c: Cluster) => c.list("Node").filter((n) => n.metadata.labels?.["karpenter.sh/nodepool"]);
const can = (c: Cluster, user: string, verb: string, kind: string, ns: string) => authorize(c, identityFor(user), verb, infoFor(kind), ns);

const tpl = (c: Cluster, ns: string, name: string) => dep(c, ns, name)?.spec.template.spec.containers[0];
const webPod = (c: Cluster) => firstPod(c, "default", "web");
const restarts = (c: Cluster, ns: string, app: string) => Math.max(0, ...podsOf(c, ns, app).map((p) => p.status?.restartCount ?? 0));
/** The node running the most web pods: draining it is the interesting case. */
function busiestWebNode(c: Cluster): string {
    const count: Record<string, number> = {};
    for (const p of podsOf(c, "default", "web")) if (p.spec.nodeName) count[p.spec.nodeName] = (count[p.spec.nodeName] ?? 0) + 1;
    return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "<node-name>";
}
const cordoned = (c: Cluster) => c.list("Node").find((n) => n.spec.unschedulable && !n.status._draining);

const execOf = (r?: ExecResult) => r?.extra?.exec as ExecInfo | undefined;
const lastWrite = (c: Cluster, path: string) => c.memo.writes?.[path] as { pod: string; podUid: string; storage: string } | undefined;
/** The file was read back in a different pod from the one that wrote it. */
const readInNewPod = (c: Cluster, r: ExecResult | undefined, path: string) => {
    const e = execOf(r);
    const w = lastWrite(c, path);
    return r?.verb === "exec" && e?.read === path && !!w && w.podUid !== e.podUid;
};
const writerAlive = (c: Cluster, path: string) => c.objs.some((o) => o.kind === "Pod" && o.metadata.uid === lastWrite(c, path)?.podUid && !o.metadata.deletionTimestamp);
const pvc = (c: Cluster, ns: string, name: string) => c.get("PersistentVolumeClaim", ns, name);
const jobDone = (c: Cluster, ns: string, name: string) => c.get("Job", ns, name)?.status?.conditions?.find((x: { status: string }) => x.status === "True")?.type as string | undefined;
const notesPod = (c: Cluster) => firstPod(c, "default", "notes");

const PRIYA_ROLE = "arn:aws:iam::111122223333:role/priya-dev";
const REPORTS_ROLE = "arn:aws:iam::111122223333:role/reports-s3-read";
const VIEW = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSViewPolicy";
const priyaEntry = (c: Cluster) => c.accessEntries.find((e) => e.principalArn === PRIYA_ROLE);
const reportsPod = (c: Cluster) => podsOf(c, "default", "reports").find((p) => p.status?._stage === "running") ?? podsOf(c, "default", "reports")[0];
const hasCreds = (p?: Obj) => !!p?.spec.containers[0].env?.some((e: { name: string }) => e.name === "AWS_CONTAINER_CREDENTIALS_FULL_URI");
const backToDefault = (c: Cluster) => (c.awsProfile !== "default" ? "unset AWS_PROFILE" : null);
const allNodesOn = (c: Cluster, v: string) => c.list("Node").every((n) => n.status.nodeInfo.kubeletVersion.startsWith(`v${v}.`));
const addonAt = (c: Cluster, name: string, k8s: string) => c.addons.find((a) => a.name === name)?.version === ADDON_VERSIONS[k8s]?.[name];

/** The node group node used for batch work in World 12 */
const batchNode = (c: Cluster) => c.list("Node").find((n) => n.metadata.labels?.dedicated === "batch") ?? c.list("Node").find((n) => (n.spec.taints ?? []).some((t: { key: string }) => t.key === "dedicated"));
const pickNode = (c: Cluster) => batchNode(c)?.metadata.name ?? groupNodes(c).find((n) => !n.spec.unschedulable)?.metadata.name ?? "<node-name>";
const hasTaint = (n: Obj | undefined, key: string, effect?: string) => !!(n?.spec.taints ?? []).some((t: { key: string; effect: string }) => t.key === key && (!effect || t.effect === effect));
const zoneOf = (c: Cluster, p: Obj) => c.get("Node", undefined, p.spec.nodeName)?.metadata.labels?.["topology.kubernetes.io/zone"];

// ---------- files the missions hand to the player ----------
const SHOP_SVC = `# A teammate wrote this Service for the shop. Apply it, then test it.
apiVersion: v1
kind: Service
metadata:
  name: shop
  namespace: shop
spec:
  type: ClusterIP
  selector:
    app: shopp
  ports:
  - port: 80
    targetPort: 80
`;

const WORKER = `# The worker from Day-2 keeps crashing. busybox has nothing to do, so it exits.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: worker
  namespace: default
  labels:
    app: worker
spec:
  replicas: 2
  selector:
    matchLabels:
      app: worker
  template:
    metadata:
      labels:
        app: worker
    spec:
      containers:
      - name: busybox
        image: busybox:1.36
        # Give it a job: remove the # at the start of the next line, Save, then apply.
        # command: ["sleep", "infinity"]
`;

const INGRESS_PATHS = `# One load balancer, two apps: / goes to the shop, /blog goes to the blog.
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
  namespace: shop
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
spec:
  ingressClassName: alb
  rules:
  - host: shop.example.com
    http:
      paths:
      - path: /blog
        pathType: Prefix
        backend:
          service:
            name: blog
            port:
              number: 80
      - path: /
        pathType: Prefix
        backend:
          service:
            name: shop
            port:
              number: 80
`;

const KARPENTER = `# Karpenter needs a NodePool (what kind of nodes it may create)
# and an EC2NodeClass (how to start them in AWS).
apiVersion: karpenter.sh/v1
kind: NodePool
metadata:
  name: default
spec:
  template:
    spec:
      nodeClassRef:
        group: karpenter.k8s.aws
        kind: EC2NodeClass
        name: default
      requirements:
      - key: karpenter.sh/capacity-type
        operator: In
        values: ["spot", "on-demand"]
      - key: karpenter.k8s.aws/instance-category
        operator: In
        values: ["c", "m"]
  limits:
    cpu: 16
  disruption:
    consolidationPolicy: WhenEmptyOrUnderutilized
    consolidateAfter: 10s
---
apiVersion: karpenter.k8s.aws/v1
kind: EC2NodeClass
metadata:
  name: default
spec:
  role: KarpenterNodeRole-my-cluster
  amiSelectorTerms:
  - alias: al2023@latest
  subnetSelectorTerms:
  - tags:
      karpenter.sh/discovery: my-cluster
  securityGroupSelectorTerms:
  - tags:
      karpenter.sh/discovery: my-cluster
`;


const API_PROBE = `# The api with a readiness probe: Kubernetes asks /ready before sending traffic.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  labels:
    app: api
spec:
  replicas: 2
  selector:
    matchLabels:
      app: api
  template:
    metadata:
      labels:
        app: api
    spec:
      containers:
      - name: slow-api
        image: captain/slow-api:1.0
        ports:
        - containerPort: 80
        readinessProbe:
          httpGet:
            path: /ready
            port: 80
          periodSeconds: 5
          failureThreshold: 3
`;

const CART_PROBES = `# The cart with two probes:
#   readiness: stop sending traffic while it doesn't answer
#   liveness:  restart the container when it stops answering
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cart
  labels:
    app: cart
spec:
  replicas: 2
  selector:
    matchLabels:
      app: cart
  template:
    metadata:
      labels:
        app: cart
    spec:
      containers:
      - name: stuck-app
        image: captain/stuck-app:1.0
        ports:
        - containerPort: 80
        readinessProbe:
          httpGet:
            path: /ready
            port: 80
          periodSeconds: 5
          failureThreshold: 1
        livenessProbe:
          httpGet:
            path: /healthz
            port: 80
          initialDelaySeconds: 5
          periodSeconds: 5
          failureThreshold: 3
`;

const REPORT = `# The nightly report builder. It needs about 300Mi of memory.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: report
  labels:
    app: report
spec:
  replicas: 1
  selector:
    matchLabels:
      app: report
  template:
    metadata:
      labels:
        app: report
    spec:
      containers:
      - name: report
        image: captain/report:1.0
        resources:
          requests:
            cpu: 100m
            memory: 64Mi
          limits:
            memory: 128Mi
`;

const LIMITS = `# Defaults for every container in team-a that doesn't set its own.
apiVersion: v1
kind: LimitRange
metadata:
  name: defaults
  namespace: team-a
spec:
  limits:
  - type: Container
    defaultRequest:
      cpu: 250m
      memory: 64Mi
    default:
      cpu: 500m
      memory: 128Mi
`;

const NOTES = `# A tiny notes app. It writes to /tmp, which lives inside the container.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: notes
  labels:
    app: notes
spec:
  replicas: 1
  selector:
    matchLabels:
      app: notes
  template:
    metadata:
      labels:
        app: notes
    spec:
      containers:
      - name: notes
        image: busybox:1.36
        command: ["sh", "-c", "sleep infinity"]
`;

const PVC = `# Ask for a 1Gi disk. No storageClassName: use the cluster's default class.
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: notes-data
spec:
  accessModes:
  - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
`;

const GP3 = `# EBS gp3 disks through the EBS CSI driver, marked as the default class.
# WaitForFirstConsumer: create the disk only when a pod needs it, in that pod's zone.
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: gp3
  annotations:
    storageclass.kubernetes.io/is-default-class: "true"
provisioner: ebs.csi.aws.com
volumeBindingMode: WaitForFirstConsumer
reclaimPolicy: Delete
allowVolumeExpansion: true
parameters:
  type: gp3
  encrypted: "true"
`;

const NOTES_PVC = `# notes, now with its data on the EBS disk at /data.
# Recreate: stop the old pod before starting the new one. An EBS disk
# (ReadWriteOnce) can only be attached to one node at a time.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: notes
  labels:
    app: notes
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels:
      app: notes
  template:
    metadata:
      labels:
        app: notes
    spec:
      containers:
      - name: notes
        image: busybox:1.36
        command: ["sh", "-c", "sleep infinity"]
        volumeMounts:
        - name: data
          mountPath: /data
      volumes:
      - name: data
        persistentVolumeClaim:
          claimName: notes-data
`;

const REDIS = `# A headless Service (clusterIP: None) gives each pod a stable DNS name: redis-0.redis
apiVersion: v1
kind: Service
metadata:
  name: redis
spec:
  clusterIP: None
  selector:
    app: redis
  ports:
  - port: 6379
---
# A StatefulSet: pods named redis-0, redis-1, started in order, each with its own disk.
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: redis
spec:
  serviceName: redis
  replicas: 2
  selector:
    matchLabels:
      app: redis
  template:
    metadata:
      labels:
        app: redis
    spec:
      containers:
      - name: redis
        image: redis:7.2
        ports:
        - containerPort: 6379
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

const JOB_FAIL = `# A database migration that can't reach the database.
# backoffLimit: 2 means try again at most 2 times.
apiVersion: batch/v1
kind: Job
metadata:
  name: migrate
spec:
  backoffLimit: 2
  template:
    spec:
      restartPolicy: Never
      containers:
      - name: migrate
        image: busybox:1.36
        command: ["sh", "-c", "echo connecting to database...; sleep 5; echo ERROR connection refused; exit 1"]
`;

const REPORTS = `# The reports app reads yesterday's files from S3 with the AWS CLI.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: reports
  labels:
    app: reports
spec:
  replicas: 1
  selector:
    matchLabels:
      app: reports
  template:
    metadata:
      labels:
        app: reports
    spec:
      containers:
      - name: reports
        image: amazon/aws-cli:2.17.0
        command: ["sh", "-c", "sleep infinity"]
`;

const DENY_ALL = `# Deny all incoming traffic to every pod in the default namespace.
# podSelector: {} selects all pods. No ingress rules means nothing is allowed in.
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-ingress
spec:
  podSelector: {}
  policyTypes:
  - Ingress
`;

const ALLOW_API = `# Let only the web pods talk to the api pods, on port 80.
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: api-allow-web
spec:
  podSelector:
    matchLabels:
      app: api
  policyTypes:
  - Ingress
  ingress:
  - from:
    - podSelector:
        matchLabels:
          app: web
    ports:
    - protocol: TCP
      port: 80
`;

const OLD_CRON = `# A weekly report CronJob from an old Git repo, written for Kubernetes 1.20.
apiVersion: batch/v1beta1
kind: CronJob
metadata:
  name: weekly-report
spec:
  schedule: "0 6 * * 1"
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
          - name: report
            image: busybox:1.36
            command: ["sh", "-c", "echo building weekly report"]
`;

const BATCH = `# Batch workers belong on the reserved node.
# The toleration lets them onto the tainted node. The nodeSelector sends them there.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: batch
  labels:
    app: batch
spec:
  replicas: 2
  selector:
    matchLabels:
      app: batch
  template:
    metadata:
      labels:
        app: batch
    spec:
      nodeSelector:
        dedicated: batch
      tolerations:
      - key: dedicated
        operator: Equal
        value: batch
        effect: NoSchedule
      containers:
      - name: batch
        image: busybox:1.36
        command: ["sh", "-c", "sleep infinity"]
        resources:
          requests:
            cpu: 100m
`;

const FRONTEND = `# 6 frontend pods spread evenly over 3 availability zones.
# maxSkew: 1 means zones may differ by at most one pod.
# minDomains: 3 means: don't settle for fewer than 3 zones.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: frontend
  labels:
    app: frontend
spec:
  replicas: 6
  selector:
    matchLabels:
      app: frontend
  template:
    metadata:
      labels:
        app: frontend
    spec:
      topologySpreadConstraints:
      - maxSkew: 1
        topologyKey: topology.kubernetes.io/zone
        whenUnsatisfiable: DoNotSchedule
        minDomains: 3
        labelSelector:
          matchLabels:
            app: frontend
      containers:
      - name: nginx
        image: nginx:1.27
        resources:
          requests:
            cpu: 100m
            memory: 64Mi
`;

const CACHE = `# Never put two cache pods on the same node: if a node dies, only one copy is lost.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cache
  labels:
    app: cache
spec:
  replicas: 3
  selector:
    matchLabels:
      app: cache
  template:
    metadata:
      labels:
        app: cache
    spec:
      affinity:
        podAntiAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
          - labelSelector:
              matchLabels:
                app: cache
            topologyKey: kubernetes.io/hostname
      containers:
      - name: redis
        image: redis:7.2
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
`;

export const missions: Mission[] = [
    // ================= World 1: Basics =================
    {
        id: "nodes",
        world: 0,
        icon: "👋",
        title: "Meet your cluster",
        story:
            "You're the captain of an EKS cluster! EKS is Amazon's service that runs Kubernetes for you. AWS looks after the brain (the control plane). Your job is the worker computers, called nodes. They are EC2 instances.",
        goal: "List your worker nodes.",
        hint: "kubectl get nodes",
        check: (_c, r) => isGet(r, "nodes"),
        learned: "Nodes are EC2 computers that run your apps. In EKS, AWS runs the control plane and you run the nodes.",
        quiz: { question: "Who runs the Kubernetes control plane in EKS?", options: ["You do", "AWS does", "Nobody needs to"], answer: 1 },
        solve: ["kubectl get nodes"],
    },
    {
        id: "system",
        world: 0,
        icon: "🔎",
        title: "Who's already here?",
        story:
            "Your cluster looks empty, but it isn't. EKS runs helper pods for networking (aws-node, kube-proxy) and name lookups (coredns). They live in a namespace called kube-system, kept apart from your apps.",
        goal: "List the pods in the kube-system namespace.",
        hint: "kubectl get pods -n kube-system",
        check: (_c, r) => isGet(r, "pods") && (r!.ns === "kube-system" || "all-namespaces" in r!.args.flags),
        learned: "A namespace is a folder for resources. -n picks one and -A shows them all. EKS keeps its own pods in kube-system.",
        quiz: { question: "What does -n kube-system do?", options: ["Deletes kube-system", "Looks inside the kube-system namespace", "Creates a new node"], answer: 1 },
        solve: ["kubectl get pods -n kube-system"],
    },
    {
        id: "deploy",
        world: 0,
        icon: "🚀",
        title: "Launch your app",
        story:
            "Let's run a website called web. Apps run inside pods. A Deployment tells Kubernetes which container image to run and how many pods you want. nginx is a popular web server image.",
        goal: "Create a deployment called web with 3 pods, then wait until all 3 are Running.",
        hint: "kubectl create deployment web --image=nginx --replicas=3",
        check: (c) => settled(c, "default", "web", 3),
        learned: "kubectl create deployment made a Deployment, which made a ReplicaSet, which made 3 pods. The scheduler put each pod on a node.",
        quiz: { question: "What does a Deployment do?", options: ["Keeps the right number of pods running", "Buys new computers", "Deletes your app"], answer: 0 },
        solve: ["kubectl create deployment web --image=nginx --replicas=3"],
    },
    {
        id: "heal",
        world: 0,
        icon: "🩹",
        title: "Self-healing",
        story: "Let's pretend a pod crashes. Delete one web pod and watch what Kubernetes does.",
        goal: "Delete any web pod. Tip: tap a pod in the picture to fill in its name.",
        hint: (c) => `kubectl delete pod ${firstPod(c, "default", "web")}`,
        check: (c, r) => r?.verb === "delete" && r.resource === "pods" && r.ok && settled(c, "default", "web", 3),
        learned: "The ReplicaSet saw only 2 pods and started a new one straight away. This is self-healing.",
        quiz: { question: "You asked for 3 pods and one dies. What happens?", options: ["You have 2 forever", "Kubernetes starts a new one", "The cluster stops"], answer: 1 },
        solve: [(c) => `kubectl delete pod ${firstPod(c, "default", "web")}`],
    },
    {
        id: "requests",
        world: 0,
        icon: "📏",
        title: "How big is a pod?",
        story:
            "Each node is a t3.medium with 2 vCPU. To pack pods onto nodes, the scheduler needs to know how much each pod needs. You declare it with resource requests. 500m means half a CPU.",
        goal: "Give web pods a request of 500m CPU and 128Mi memory.",
        hint: "kubectl set resources deployment web --requests=cpu=500m,memory=128Mi",
        check: (c) => image(c, "default", "web") !== undefined && dep(c, "default", "web")!.spec.template.spec.containers[0].resources?.requests?.cpu === "500m" && settled(c, "default", "web"),
        learned: "Changing the pod template started a rolling update: new pods with the requests replaced the old ones one by one.",
        quiz: { question: "What does cpu=500m mean?", options: ["500 CPUs", "Half a CPU", "500 MB of memory"], answer: 1 },
        solve: ["kubectl set resources deployment web --requests=cpu=500m,memory=128Mi"],
    },
    {
        id: "scale",
        world: 0,
        icon: "📈",
        title: "So many visitors!",
        story: "Your website is getting popular. More pods means more copies of your app sharing the work.",
        goal: "Scale web to 10 pods and look for pods stuck in Pending.",
        hint: "kubectl scale deployment web --replicas=10",
        check: (c) => dep(c, "default", "web")?.spec.replicas >= 10 && pending(c, "default", "web").length > 0,
        learned: "Some pods are Pending: 10 × 500m is more CPU than 2 small nodes have. The scheduler won't overfill a node.",
        quiz: { question: "Why are some pods Pending?", options: ["They're broken", "No node has enough free CPU", "They're asleep"], answer: 1 },
        solve: ["kubectl scale deployment web --replicas=10"],
    },
    {
        id: "why",
        world: 0,
        icon: "🕵",
        title: "Ask why",
        story: "Never guess. kubectl describe shows the full story of a pod. The Events at the bottom tell you what Kubernetes tried.",
        goal: "Describe one of the Pending pods.",
        hint: (c) => `kubectl describe pod ${pending(c, "default", "web")[0]?.metadata.name ?? "<pending-pod>"}`,
        check: (c, r) => r?.verb === "describe" && r.resource === "pods" && r.ok && pending(c, "default", "web").some((p) => p.metadata.name === r.name),
        learned: 'The FailedScheduling event says "Insufficient cpu". describe + Events is how you debug almost anything.',
        quiz: { question: "Where does describe explain what went wrong?", options: ["In the Events at the bottom", "In the pod's name", "It doesn't"], answer: 0 },
        solve: [(c) => `kubectl describe pod ${pending(c, "default", "web")[0]?.metadata.name}`],
    },
    {
        id: "nodegroup",
        world: 0,
        icon: "🖥",
        title: "More computers",
        story: "Give the waiting pods somewhere to run. Your nodes belong to an EKS managed node group called workers. eksctl can resize it, and AWS starts new EC2 instances.",
        goal: "Grow the node group until no web pod is Pending.",
        hint: "eksctl scale nodegroup --cluster=my-cluster --name=workers --nodes=4",
        check: (c) => dep(c, "default", "web")?.spec.replicas >= 10 && settled(c, "default", "web"),
        learned: "New nodes took a moment to boot and become Ready. Then the scheduler placed the Pending pods on them.",
        quiz: { question: "What is a node group?", options: ["A group of EC2 worker nodes", "A list of pod names", "A password"], answer: 0 },
        solve: ["eksctl scale nodegroup --cluster=my-cluster --name=workers --nodes=4"],
    },
    {
        id: "expose",
        world: 0,
        icon: "🌍",
        title: "Open to the world",
        story: "Visitors can't reach your pods yet. A Service of type LoadBalancer asks AWS for a load balancer with a public address. It takes a little while to be ready.",
        goal: "Expose web on port 80 with a LoadBalancer, then curl its EXTERNAL-IP.",
        hint: (c) => {
            const s = c.get("Service", "default", "web");
            if (!s) return "kubectl expose deployment web --type=LoadBalancer --port=80";
            return lbHost(s) ? `curl http://${lbHost(s)}` : "kubectl get services";
        },
        check: (c, r) => r?.tool === "curl" && httpOk(r) && r.extra?.http?.via === "web",
        learned: "The load balancer spreads visitors over all ready pods. Run curl again and a different pod answers.",
        quiz: { question: "What does a LoadBalancer Service do?", options: ["Shares visitors between pods", "Makes pods smaller", "Turns nodes off"], answer: 0 },
        solve: ["kubectl expose deployment web --type=LoadBalancer --port=80", (c) => `curl http://${lbHost(c.get("Service", "default", "web"))}`],
    },
    {
        id: "save",
        world: 0,
        icon: "🌙",
        title: "Quiet night",
        story: "Night time, most visitors are asleep. You pay for every EC2 node by the hour, so scale down.",
        goal: "Scale web to 3 pods and the node group back to 2 nodes.",
        hint: (c) => (dep(c, "default", "web")?.spec.replicas !== 3 ? "kubectl scale deployment web --replicas=3" : "eksctl scale nodegroup --cluster=my-cluster --name=workers --nodes=2"),
        check: (c) => settled(c, "default", "web", 3) && c.nodegroup.desired === 2 && groupNodes(c).length === 2,
        learned: "AWS drained the extra nodes first: their pods moved before the instances were turned off. Paying only for what you use is a big idea of the cloud.",
        quiz: { question: "Why scale down when it's quiet?", options: ["To save money", "It makes the app faster", "Kubernetes forces you"], answer: 0 },
        solve: ["kubectl scale deployment web --replicas=3", "eksctl scale nodegroup --cluster=my-cluster --name=workers --nodes=2"],
    },

    // ================= World 2: Day-2 operations =================
    {
        id: "logs",
        world: 1,
        icon: "📜",
        title: "Read the diary",
        story: "Now you keep things healthy. Every app prints a diary of what it did, called logs. They're the first place to look when something seems off.",
        goal: "Read the logs of a web pod.",
        hint: (c) => `kubectl logs ${firstPod(c, "default", "web")}`,
        check: (_c, r) => r?.verb === "logs" && r.ok,
        learned: "kubectl logs <pod> shows what the container printed. Each line here is one visitor asking for a page.",
        quiz: { question: "Where do you look first when an app acts strangely?", options: ["Delete the cluster", "The pod's logs", "Buy more nodes"], answer: 1 },
        solve: [(c) => `kubectl logs ${firstPod(c, "default", "web")}`],
    },
    {
        id: "update",
        world: 1,
        icon: "✨",
        title: "Ship version 2",
        story: "A new nginx version is out. Release it without any visitor seeing an error. Kubernetes swaps pods a few at a time: a rolling update.",
        goal: "Change the web image to nginx:1.27 and wait for the rollout to finish.",
        hint: (c) => (image(c, "default", "web") !== "nginx:1.27" ? "kubectl set image deployment web nginx=nginx:1.27" : "kubectl rollout status deployment web"),
        check: (c) => image(c, "default", "web") === "nginx:1.27" && settled(c, "default", "web"),
        learned: "A new ReplicaSet grew while the old one shrank, so the site never went down. Check with kubectl get rs.",
        quiz: { question: "Why is a rolling update safe?", options: ["Old pods serve while new ones start", "It's cheaper", "It skips testing"], answer: 0 },
        solve: ["kubectl set image deployment web nginx=nginx:1.27"],
    },
    {
        id: "badupdate",
        world: 1,
        icon: "💥",
        title: "Oops, a typo!",
        story: "A teammate wants to release nginx:1.99. That version doesn't exist! Try it and watch the picture. A good rollout notices trouble.",
        goal: "Set the web image to nginx:1.99.",
        hint: "kubectl set image deployment web nginx=nginx:1.99",
        check: (c) => image(c, "default", "web") === "nginx:1.99" && broken(c, "default", "web").length > 0,
        learned: "The new pod is stuck in ImagePullBackOff, but the old pods keep serving. Kubernetes only replaces old pods when new ones become ready.",
        quiz: { question: "What does ImagePullBackOff mean?", options: ["The pod is too big", "The image can't be downloaded", "The node is off"], answer: 1 },
        solve: ["kubectl set image deployment web nginx=nginx:1.99"],
    },
    {
        id: "describe",
        world: 1,
        icon: "🔍",
        title: "Detective work",
        story: "Find the stuck pod with kubectl get pods, then ask Kubernetes what's wrong.",
        goal: "Describe the stuck pod.",
        hint: (c) => `kubectl describe pod ${broken(c, "default", "web")[0]?.metadata.name ?? "<stuck-pod>"}`,
        check: (c, r) => r?.verb === "describe" && r.resource === "pods" && broken(c, "default", "web").some((p) => p.metadata.name === r.name),
        learned: 'The Events say "manifest unknown": the tag doesn\'t exist in the registry.',
        quiz: { question: "Which command explains why a pod is stuck?", options: ["kubectl describe pod", "kubectl delete node", "eksctl get cluster"], answer: 0 },
        solve: [(c) => `kubectl describe pod ${broken(c, "default", "web")[0]?.metadata.name}`],
    },
    {
        id: "rollback",
        world: 1,
        icon: "⏪",
        title: "Undo!",
        story: "You found the problem. The fastest fix is to go back to the version that worked.",
        goal: "Roll web back to the previous version.",
        hint: "kubectl rollout undo deployment web",
        check: (c) => image(c, "default", "web") === "nginx:1.27" && settled(c, "default", "web") && broken(c, "default", "web").length === 0,
        learned: "Kubernetes keeps old ReplicaSets as history. rollout undo switched back to one of them. See kubectl rollout history deployment web.",
        quiz: { question: "A release is broken. Quickest fix?", options: ["Roll back to the last good version", "Wait and hope", "Delete the cluster"], answer: 0 },
        solve: ["kubectl rollout undo deployment web"],
    },
    {
        id: "crashloop",
        world: 1,
        icon: "🔄",
        title: "The pod that won't stay up",
        story: "A teammate launched a worker from the busybox image. busybox is a toolbox, not a server: it starts, has nothing to do and exits. Kubernetes restarts it again and again.",
        goal: "Create worker (image busybox, 2 pods) and read the logs of one of its pods.",
        hint: (c) => (dep(c, "default", "worker") ? `kubectl logs ${firstPod(c, "default", "worker", false)}` : "kubectl create deployment worker --image=busybox --replicas=2"),
        check: (c, r) => broken(c, "default", "worker").length > 0 && r?.verb === "logs" && r.ok,
        learned: "CrashLoopBackOff means the container keeps exiting. The logs are empty and describe shows exit code 0. You'll fix it with YAML soon.",
        quiz: { question: "What does CrashLoopBackOff mean?", options: ["It keeps crashing and restarting", "The image is missing", "The node is full"], answer: 0 },
        solve: ["kubectl create deployment worker --image=busybox --replicas=2", (c) => `kubectl logs ${firstPod(c, "default", "worker", false)}`],
    },
    {
        id: "config",
        world: 1,
        icon: "🔑",
        title: "Settings and secrets",
        story: "Apps need settings, like a theme colour, and secrets, like a database password. Don't bake them into the image. Use a ConfigMap and a Secret, then hand the settings to the pods.",
        goal: "Create configmap app-config and secret db-pass, then load app-config into web with set env.",
        hint: (c) => {
            if (!c.get("ConfigMap", "default", "app-config")) return "kubectl create configmap app-config --from-literal=COLOR=blue";
            if (!c.get("Secret", "default", "db-pass")) return "kubectl create secret generic db-pass --from-literal=password=s3cret";
            return "kubectl set env deployment web --from=configmap/app-config";
        },
        check: (c) =>
            !!c.get("ConfigMap", "default", "app-config") &&
            !!c.get("Secret", "default", "db-pass") &&
            (dep(c, "default", "web")?.spec.template.spec.containers[0].envFrom ?? []).some((e: { configMapRef?: { name: string } }) => e.configMapRef?.name === "app-config") &&
            settled(c, "default", "web"),
        learned: "Changing env is a template change, so pods rolled again. Secrets are stored base64-encoded: hidden from view, not encrypted, so lock them down with RBAC.",
        quiz: { question: "Where should a database password live?", options: ["In a Secret", "In the image", "In the app's code on GitHub"], answer: 0 },
        solve: ["kubectl create configmap app-config --from-literal=COLOR=blue", "kubectl create secret generic db-pass --from-literal=password=s3cret", "kubectl set env deployment web --from=configmap/app-config"],
    },

    // ================= World 3: Namespaces & YAML =================
    {
        id: "ns",
        world: 2,
        icon: "📁",
        title: "A home for the shop",
        story: "You're launching a second product: a shop. Give it its own namespace so its resources don't mix with web.",
        goal: "Create a namespace called shop.",
        hint: "kubectl create namespace shop",
        check: (c) => c.namespaceExists("shop"),
        learned: "Namespaces separate teams and apps. Names only need to be unique inside a namespace.",
        quiz: { question: "Why use namespaces?", options: ["To keep apps and teams apart", "To make pods faster", "To add nodes"], answer: 0 },
        solve: ["kubectl create namespace shop"],
    },
    {
        id: "context",
        world: 2,
        icon: "🧭",
        title: "Move in",
        story: "Typing -n shop every time is tiring. Tell kubectl to use shop as your default namespace.",
        goal: "Switch your current namespace to shop.",
        hint: "kubectl config set-context --current --namespace=shop",
        check: (c) => c.currentNamespace === "shop",
        learned: "Now kubectl get pods looks in shop. Use -n default to look at web. Real tip: always check where you are before deleting!",
        quiz: { question: "After switching, where does kubectl get pods look?", options: ["default", "shop", "kube-system"], answer: 1 },
        solve: ["kubectl config set-context --current --namespace=shop"],
    },
    {
        id: "dryrun",
        world: 2,
        icon: "📝",
        title: "Write it down",
        story: "Real teams keep resources as YAML files in Git. That's the desired state, written down. kubectl can write the YAML for you without creating anything: --dry-run=client -o yaml.",
        goal: "Save a Deployment for shop (image captain/shop:1.0, 2 replicas) to shop.yaml.",
        hint: "kubectl create deployment shop --image=captain/shop:1.0 --replicas=2 --dry-run=client -o yaml > shop.yaml",
        check: (c) => /kind: Deployment/.test(c.files["shop.yaml"] ?? "") && /captain\/shop/.test(c.files["shop.yaml"] ?? ""),
        learned: "Nothing was created yet. The YAML is in the Files tab. Every object has apiVersion, kind, metadata and spec.",
        quiz: { question: "What does --dry-run=client do?", options: ["Shows what would be created without creating it", "Deletes the app", "Runs it twice"], answer: 0 },
        solve: ["kubectl create deployment shop --image=captain/shop:1.0 --replicas=2 --dry-run=client -o yaml > shop.yaml"],
    },
    {
        id: "apply",
        world: 2,
        icon: "✅",
        title: "Edit and apply",
        story: "Open shop.yaml in the Files tab. Change replicas: 2 to replicas: 3, press Save, then apply it. apply makes the cluster match the file, and you can run it again any time.",
        goal: "Edit shop.yaml to 3 replicas and apply it.",
        hint: "kubectl apply -f shop.yaml",
        check: (c) => settled(c, "shop", "shop", 3),
        learned: "kubectl apply is declarative: you say what you want, Kubernetes works out the changes. Apply again and it says unchanged.",
        quiz: { question: "You apply the same file twice. What happens?", options: ["Two copies are made", "Nothing changes the second time", "It errors"], answer: 1 },
        solve: [(c) => void (c.files["shop.yaml"] = (c.files["shop.yaml"] ?? "").replace("replicas: 2", "replicas: 3")), "kubectl apply -f shop.yaml"],
    },
    {
        id: "selector",
        world: 2,
        icon: "🧲",
        title: "The Service that finds nobody",
        story:
            "A teammate wrote shop-svc.yaml (see Files). Apply it, then test it from inside the cluster: kubectl exec runs a command in a pod. Service names work as addresses inside the cluster. Something is off. kubectl get endpoints shows which pods a Service found.",
        goal: "Apply shop-svc.yaml, fix the mistake, then get a 200 from curl http://shop inside a pod.",
        hint: (c) => {
            const s = c.get("Service", "shop", "shop");
            if (!s) return "kubectl apply -f shop-svc.yaml";
            if (s.spec.selector?.app !== "shop") return "Fix the selector in shop-svc.yaml (app: shopp → app: shop), Save, then: kubectl apply -f shop-svc.yaml";
            return `kubectl exec ${firstPod(c, "shop", "shop")} -- curl http://shop`;
        },
        check: (_c, r) => r?.verb === "exec" && httpOk(r),
        learned: "A Service finds pods by labels. One typo (shopp) meant no endpoints. ClusterIP Services are private: only reachable inside the cluster.",
        quiz: { question: "A Service has no endpoints. Most likely cause?", options: ["Its selector doesn't match the pod labels", "The node is too big", "The image is new"], answer: 0 },
        files: { "shop-svc.yaml": SHOP_SVC },
        solve: [
            "kubectl apply -f shop-svc.yaml",
            (c) => void (c.files["shop-svc.yaml"] = c.files["shop-svc.yaml"].replace("app: shopp", "app: shop")),
            "kubectl apply -f shop-svc.yaml",
            (c) => `kubectl exec ${firstPod(c, "shop", "shop")} -- curl http://shop`,
        ],
    },
    {
        id: "fixworker",
        world: 2,
        icon: "🧰",
        title: "Fix the worker",
        story: "Remember the crashing worker? worker.yaml in Files describes it. busybox needs a command to run, or it exits. Uncomment the command line and apply. The file says namespace: default, so it goes there even though you're in shop.",
        goal: "Fix worker.yaml and apply it so both worker pods are Running.",
        hint: (c) => (/^\s*command:/m.test(c.files["worker.yaml"] ?? "") ? "kubectl apply -f worker.yaml" : 'Open worker.yaml, remove the "# " before command:, Save, then: kubectl apply -f worker.yaml'),
        check: (c) => settled(c, "default", "worker") && broken(c, "default", "worker").length === 0,
        learned: "A container runs its command until it ends. Servers like nginx never end. busybox needed a job (sleep). The namespace in a file wins over your current one.",
        quiz: { question: "Why did busybox keep restarting?", options: ["It had no long-running command", "The node was full", "It had no Service"], answer: 0 },
        files: { "worker.yaml": WORKER },
        solve: [(c) => void (c.files["worker.yaml"] = c.files["worker.yaml"].replace('# command: ["sleep"', 'command: ["sleep"')), "kubectl apply -f worker.yaml"],
    },

    // ================= World 4: Ingress =================
    {
        id: "ingress",
        world: 3,
        icon: "🚪",
        title: "One front door",
        story:
            "A LoadBalancer per app gets expensive. An Ingress is a set of routing rules: which website name and path goes to which Service. On EKS, one AWS Application Load Balancer (ALB) can serve many apps.",
        goal: "Create an Ingress shop with class alb that sends shop.example.com to the shop Service on port 80, then look at it.",
        hint: (c) => (c.get("Ingress", "shop", "shop") ? "kubectl get ingress" : 'kubectl create ingress shop --class=alb --rule="shop.example.com/=shop:80"'),
        check: (c, r) => !!c.get("Ingress", "shop", "shop") && isGet(r, "ingresses"),
        learned: "The ADDRESS is empty! An Ingress is only rules. Something has to read them and build the load balancer: an ingress controller.",
        quiz: { question: "Why has the Ingress no address yet?", options: ["No ingress controller is installed", "The pods are broken", "DNS is slow"], answer: 0 },
        solve: ['kubectl create ingress shop --class=alb --rule="shop.example.com/=shop:80"', "kubectl get ingress"],
    },
    {
        id: "alb",
        world: 3,
        icon: "⎈",
        title: "Install the controller",
        story:
            "On EKS that controller is the AWS Load Balancer Controller. Install it with Helm, the package manager for Kubernetes: add the chart repository, then install. Try without --set first and read the error.",
        goal: "Install eks/aws-load-balancer-controller into kube-system (it needs clusterName=my-cluster).",
        hint: (c) =>
            !c.repos.eks
                ? "helm repo add eks https://aws.github.io/eks-charts"
                : "helm install aws-load-balancer-controller eks/aws-load-balancer-controller -n kube-system --set clusterName=my-cluster",
        check: (c) => anyDeploymentReady(c, "aws-load-balancer-controller"),
        learned: "Helm installed a whole app from a chart. The controller now watches Ingresses and asks AWS for an ALB.",
        quiz: { question: "What is a Helm chart?", options: ["A package of Kubernetes YAML templates", "A graph of CPU use", "A node type"], answer: 0 },
        solve: ["helm repo add eks https://aws.github.io/eks-charts", "helm install aws-load-balancer-controller eks/aws-load-balancer-controller -n kube-system --set clusterName=my-cluster"],
    },
    {
        id: "visit",
        world: 3,
        icon: "🛍",
        title: "Open the shop",
        story: "Watch kubectl get ingress until the ADDRESS appears. Pretend DNS already points shop.example.com at it, then visit.",
        goal: "Get a 200 from curl http://shop.example.com",
        hint: (c) => (lbHost(c.get("Ingress", "shop", "shop")) ? "curl http://shop.example.com" : "kubectl get ingress"),
        check: (_c, r) => r?.tool === "curl" && httpOk(r),
        learned: "Internet → ALB → Ingress rule → Service → pod. curl the ALB address without the host name and you get a 404, because no rule matches.",
        quiz: { question: "What decides which Service gets a request?", options: ["The Ingress rules (host and path)", "The pod name", "The node size"], answer: 0 },
        solve: ["kubectl get ingress", "curl http://shop.example.com"],
    },

    // ================= World 5: Helm =================
    {
        id: "repo",
        world: 4,
        icon: "📦",
        title: "Find a chart",
        story: "Helm charts come from repositories, like an app store. Your team publishes a webapp chart. Add their repo and search it.",
        goal: "Add the captain repo (https://javizstudio.github.io/helm-charts) and search it.",
        hint: (c) => (c.repos.captain ? "helm search repo webapp" : "helm repo add captain https://javizstudio.github.io/helm-charts"),
        check: (c, r) => !!c.repos.captain && r?.tool === "helm" && r.verb === "search",
        learned: "helm search repo lists charts and versions. helm show values captain/webapp shows what you can configure.",
        quiz: { question: "What does helm repo add do?", options: ["Remembers where to download charts", "Installs every chart", "Creates a namespace"], answer: 0 },
        solve: ["helm repo add captain https://javizstudio.github.io/helm-charts", "helm search repo webapp"],
    },
    {
        id: "install",
        world: 4,
        icon: "📰",
        title: "Install a blog",
        story: "Install the webapp chart as a release called blog. One command creates the Deployment and the Service.",
        goal: "Install captain/webapp as blog in the shop namespace and wait until it's ready.",
        hint: "helm install blog captain/webapp",
        check: (c) => c.releases.some((r) => r.name === "blog" && r.namespace === "shop") && settled(c, "shop", "blog"),
        learned: "A release is one installed copy of a chart. helm list shows releases, and kubectl get all shows what they made.",
        quiz: { question: "What's a Helm release?", options: ["An installed copy of a chart", "A new Kubernetes version", "A pod restart"], answer: 0 },
        solve: ["helm install blog captain/webapp"],
    },
    {
        id: "upgrade",
        world: 4,
        icon: "⬆",
        title: "Change a value",
        story: "The blog needs 4 pods. With Helm you don't edit the Deployment directly. You change a value and upgrade the release.",
        goal: "Upgrade blog with replicaCount=4.",
        hint: "helm upgrade blog captain/webapp --set replicaCount=4",
        check: (c) => settled(c, "shop", "blog", 4) && (c.releases.find((r) => r.name === "blog")?.revisions.length ?? 0) >= 2,
        learned: "Each upgrade is a new revision (helm history blog). Careful: upgrade without --reuse-values forgets the earlier --set values.",
        quiz: { question: "How do you change settings of a Helm release?", options: ["helm upgrade with new values", "Delete the namespace", "Edit the node"], answer: 0 },
        solve: ["helm upgrade blog captain/webapp --set replicaCount=4"],
    },
    {
        id: "hrollback",
        world: 4,
        icon: "↩",
        title: "Helm undo",
        story: "The boss says 4 blog pods cost too much. Go back to revision 1.",
        goal: "Roll the blog release back to revision 1.",
        hint: "helm rollback blog 1",
        check: (c) => settled(c, "shop", "blog", 2) && (c.releases.find((r) => r.name === "blog")?.revisions.at(-1)?.description ?? "").startsWith("Rollback"),
        learned: "helm rollback re-applies an old revision as a new one. History is never lost: run helm history blog.",
        quiz: { question: "After rolling back from revision 2 to 1, the new revision number is…", options: ["1", "3", "0"], answer: 1 },
        solve: ["helm rollback blog 1"],
    },
    {
        id: "paths",
        world: 4,
        icon: "🔀",
        title: "Two apps, one door",
        story: "Send shop.example.com/blog to the blog and everything else to the shop. ingress.yaml in Files has the rules. The longest matching path wins.",
        goal: "Apply ingress.yaml and get the blog from curl http://shop.example.com/blog",
        hint: (c) => (c.get("Ingress", "shop", "shop")?.spec.rules?.[0]?.http?.paths?.length > 1 ? "curl http://shop.example.com/blog" : "kubectl apply -f ingress.yaml"),
        check: (_c, r) => r?.tool === "curl" && httpOk(r) && String(r.extra?.http?.pod ?? "").startsWith("blog-"),
        learned: "One ALB now serves two apps by path. That's cheaper than a LoadBalancer per app, and how most EKS teams route traffic.",
        quiz: { question: "Which path rule handles /blog/post-1?", options: ["/blog (Prefix)", "/ only", "Neither"], answer: 0 },
        files: { "ingress.yaml": INGRESS_PATHS },
        solve: ["kubectl apply -f ingress.yaml", "curl http://shop.example.com/blog"],
    },

    // ================= World 6: RBAC =================
    {
        id: "cani",
        world: 5,
        icon: "🚫",
        title: "Who can do what?",
        story: "Jane joins the shop team. You're cluster admin, but Jane starts with no permissions. RBAC (role-based access control) decides who can do what. kubectl can check for you.",
        goal: "Ask whether jane can list pods in shop.",
        hint: "kubectl auth can-i list pods --as=jane -n shop",
        check: (_c, r) => r?.verb === "auth" && r.extra?.answer === false && r.args.flags.as?.[0] === "jane",
        learned: "No. Kubernetes denies everything unless a Role allows it. --as lets admins test as another user.",
        quiz: { question: "A new user with no roles can…", options: ["Do nothing", "Do everything", "Only delete"], answer: 0 },
        solve: ["kubectl auth can-i list pods --as=jane -n shop"],
    },
    {
        id: "role",
        world: 5,
        icon: "📜",
        title: "Give Jane read access",
        story: "A Role lists allowed verbs on resources in one namespace. A RoleBinding gives that Role to a user. Jane should see pods in shop, but not delete them.",
        goal: "Create Role pod-reader (get,list pods) and bind it to jane in shop, then run kubectl get pods --as=jane.",
        hint: (c) => {
            if (!c.get("Role", "shop", "pod-reader")) return "kubectl create role pod-reader --verb=get,list --resource=pods -n shop";
            if (!c.get("RoleBinding", "shop", "jane-reads")) return "kubectl create rolebinding jane-reads --role=pod-reader --user=jane -n shop";
            return "kubectl get pods -n shop --as=jane";
        },
        check: (c, r) => can(c, "jane", "list", "Pod", "shop") && !can(c, "jane", "delete", "Pod", "shop") && isGet(r, "pods") && r!.args.flags.as?.[0] === "jane",
        learned: "Jane can read pods in shop only. Try kubectl get pods -n default --as=jane: Forbidden. Give the least access people need.",
        quiz: { question: "A RoleBinding connects…", options: ["A Role to users or service accounts", "A pod to a node", "A Service to an Ingress"], answer: 0 },
        solve: ["kubectl create role pod-reader --verb=get,list --resource=pods -n shop", "kubectl create rolebinding jane-reads --role=pod-reader --user=jane -n shop", "kubectl get pods -n shop --as=jane"],
    },
    {
        id: "sa",
        world: 5,
        icon: "🤖",
        title: "A robot that deploys",
        story: "Your CI pipeline deploys the shop. Programs use ServiceAccounts instead of users. Give one the built-in ClusterRole edit, but only inside shop, using a RoleBinding.",
        goal: "Create serviceaccount deployer and bind ClusterRole edit to it in shop.",
        hint: (c) =>
            !c.get("ServiceAccount", "shop", "deployer") ? "kubectl create serviceaccount deployer -n shop" : "kubectl create rolebinding deployer-edit --clusterrole=edit --serviceaccount=shop:deployer -n shop",
        check: (c) => can(c, "system:serviceaccount:shop:deployer", "create", "Deployment", "shop") && !can(c, "system:serviceaccount:shop:deployer", "create", "Deployment", "default"),
        learned: "A ClusterRole is a reusable list of permissions. Bound with a RoleBinding, it only works in that namespace. Check: kubectl auth can-i create deployments --as=system:serviceaccount:shop:deployer -n default",
        quiz: { question: "ClusterRole edit + RoleBinding in shop gives access to…", options: ["Only the shop namespace", "The whole cluster", "Nothing"], answer: 0 },
        solve: ["kubectl create serviceaccount deployer -n shop", "kubectl create rolebinding deployer-edit --clusterrole=edit --serviceaccount=shop:deployer -n shop"],
    },

    // ================= World 7: Autoscaling & Karpenter =================
    {
        id: "hpa",
        world: 6,
        icon: "📊",
        title: "Measure the load",
        story: "An autoscaler needs CPU numbers, and those come from metrics-server, an add-on. Install it with Helm, then create a Horizontal Pod Autoscaler (HPA) for shop.",
        goal: "Install metrics-server into kube-system, then autoscale shop (min 2, max 12, 50% CPU).",
        hint: (c) => {
            if (!c.repos["metrics-server"]) return "helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/";
            if (!c.releases.some((r) => r.chart === "metrics-server")) return "helm install metrics-server metrics-server/metrics-server -n kube-system";
            return c.get("HorizontalPodAutoscaler", "shop", "shop") ? "kubectl get hpa" : "kubectl autoscale deployment shop --min=2 --max=12 --cpu-percent=50";
        },
        check: (c) => anyDeploymentReady(c, "metrics-server") && !!c.get("HorizontalPodAutoscaler", "shop", "shop"),
        learned: "Run kubectl get hpa: TARGETS shows <unknown>. Something is still missing…",
        quiz: { question: "What does the HPA need to work?", options: ["CPU metrics from metrics-server", "A LoadBalancer", "A new namespace"], answer: 0 },
        solve: [
            "helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/",
            "helm install metrics-server metrics-server/metrics-server -n kube-system",
            "kubectl autoscale deployment shop --min=2 --max=12 --cpu-percent=50",
        ],
    },
    {
        id: "unknown",
        world: 6,
        icon: "❓",
        title: "<unknown>%",
        story: "The HPA can't compute a percentage. Percent of what? kubectl describe hpa shop explains it.",
        goal: "Fix it so kubectl get hpa shows a real CPU percentage.",
        hint: (c) => (c.get("HorizontalPodAutoscaler", "shop", "shop")?.status?.conditions?.some((x: { reason?: string }) => x.reason === "FailedGetResourceMetric") && !dep(c, "shop", "shop")?.spec.template.spec.containers[0].resources?.requests?.cpu ? "kubectl set resources deployment shop --requests=cpu=250m,memory=128Mi" : "kubectl get hpa"),
        check: (c) => typeof c.get("HorizontalPodAutoscaler", "shop", "shop")?.status?.currentCPU === "number",
        learned: "HPA CPU % is measured against the pod's CPU request. No request means no percentage. Always set requests.",
        quiz: { question: "HPA utilization is a percentage of…", options: ["The pod's CPU request", "The node's CPU", "The cluster's CPU"], answer: 0 },
        solve: ["kubectl describe hpa shop", "kubectl set resources deployment shop --requests=cpu=250m,memory=128Mi"],
    },
    {
        id: "rush",
        world: 6,
        icon: "🔥",
        title: "Black Friday",
        story: "A sale starts and shoppers pour in. Simulate it with the game command traffic high, then watch kubectl get hpa and kubectl get pods.",
        goal: "Run traffic high and watch shop scale up until pods run out of room.",
        hint: (c) => (c.traffic["shop/shop"] === "high" ? "kubectl get hpa" : "traffic high"),
        check: (c) => c.traffic["shop/shop"] === "high" && dep(c, "shop", "shop")?.spec.replicas >= 8 && pending(c, "shop", "shop").length > 0,
        learned: "The HPA added pods, but the node group is full, so new pods are Pending. Pod autoscaling needs node autoscaling too.",
        quiz: { question: "The HPA adds pods but nodes are full. What happens?", options: ["New pods wait in Pending", "Old pods are deleted", "Nodes get bigger"], answer: 0 },
        solve: ["traffic high"],
    },
    {
        id: "karpenter",
        world: 6,
        icon: "🪄",
        title: "Hire Karpenter",
        story: "Karpenter watches for Pending pods and starts the right EC2 instance in seconds. Install it with Helm from an OCI registry (no repo add needed).",
        goal: "Install karpenter into kube-system with settings.clusterName=my-cluster.",
        hint: "helm install karpenter oci://public.ecr.aws/karpenter/karpenter --version 1.0.0 -n kube-system --set settings.clusterName=my-cluster",
        check: (c) => anyDeploymentReady(c, "karpenter"),
        learned: "The nodes were full, so how did Karpenter start? Its chart sets priorityClassName: system-cluster-critical, and the scheduler evicted a few shop pods to make room (see kubectl get events). Pods are still Pending: Karpenter doesn't know which nodes it may create yet.",
        quiz: { question: "What does Karpenter react to?", options: ["Pods that can't be scheduled", "Slow websites", "New namespaces"], answer: 0 },
        solve: ["helm install karpenter oci://public.ecr.aws/karpenter/karpenter --version 1.0.0 -n kube-system --set settings.clusterName=my-cluster"],
    },
    {
        id: "nodepool",
        world: 6,
        icon: "🏭",
        title: "NodePool",
        story: "karpenter.yaml in Files holds a NodePool (spot or on-demand, c or m families, at most 16 CPUs) and an EC2NodeClass. Apply it and watch kubectl get nodeclaims.",
        goal: "Apply karpenter.yaml so every shop pod gets a node.",
        hint: (c) => (c.get("NodePool", undefined, "default") ? "kubectl get nodeclaims" : "kubectl apply -f karpenter.yaml"),
        check: (c) => karpenterNodes(c).length > 0 && dep(c, "shop", "shop")?.spec.replicas >= 8 && settled(c, "shop", "shop"),
        learned: "Karpenter packed the Pending pods into the cheapest instance that fits, and picked spot because the NodePool allows it. Spot costs about 65% less.",
        quiz: { question: "Why did Karpenter pick spot?", options: ["The NodePool allows it and it's cheaper", "Spot is faster", "On-demand was sold out"], answer: 0 },
        files: { "karpenter.yaml": KARPENTER },
        solve: ["kubectl apply -f karpenter.yaml"],
    },
    {
        id: "consolidate",
        world: 6,
        icon: "🧹",
        title: "Consolidation",
        story: "The sale is over. Run traffic low. The HPA removes pods, then Karpenter notices its node is empty or underused and removes it.",
        goal: "Run traffic low and wait until Karpenter's nodes are gone.",
        hint: (c) => (c.traffic["shop/shop"] === "low" ? "kubectl get nodes" : "traffic low"),
        check: (c) => c.traffic["shop/shop"] === "low" && karpenterNodes(c).length === 0 && settled(c, "shop", "shop"),
        learned: "Pods scale in, then nodes scale in. That's the whole autoscaling story: HPA for pods, Karpenter for nodes.",
        quiz: { question: "What does consolidation do?", options: ["Removes empty or underused nodes", "Merges namespaces", "Deletes pods"], answer: 0 },
        solve: ["traffic low"],
    },
    {
        id: "cleanup",
        world: 6,
        icon: "🏁",
        title: "Leave it tidy",
        story: "Last mission of this world, Captain! Load balancers cost money every hour. Uninstall the blog, delete the shop namespace (that deletes everything inside it, including its ALB), and the web LoadBalancer Service.",
        goal: "Uninstall blog, delete namespace shop and delete Service web in default.",
        hint: (c) => {
            if (c.releases.some((r) => r.name === "blog")) return "helm uninstall blog -n shop";
            if (c.get("Namespace", undefined, "shop")) return "kubectl delete namespace shop";
            return "kubectl delete service web -n default";
        },
        check: (c) => !c.releases.some((r) => r.name === "blog") && !c.get("Namespace", undefined, "shop") && !c.list("Service").some((s) => s.spec.type === "LoadBalancer") && c.list("Ingress").length === 0,
        learned: "Deleting a namespace deletes everything inside it. Clean up what you don't need: it's the habit that keeps cloud bills small.",
        quiz: { question: "Deleting a namespace also deletes…", options: ["Everything inside it", "Only its pods", "Nothing"], answer: 0 },
        solve: ["helm uninstall blog -n shop", "kubectl delete namespace shop", "kubectl delete service web -n default"],
    },
    // ================= World 8: Healthy apps =================
    {
        id: "notready",
        world: 7,
        icon: "🐢",
        title: "Not ready yet",
        story:
            "You deleted the shop namespace, so switch kubectl back to default first. Then launch a new api. It needs about 90 seconds to load its cache, and until then it answers 503. Watch what Kubernetes does with it.",
        goal: "Create deployment api (image captain/slow-api:1.0, 2 pods), expose it on port 80, and curl it from a web pod straight away.",
        hint: (c) => {
            if (c.currentNamespace !== "default") return "kubectl config set-context --current --namespace=default";
            if (!dep(c, "default", "api")) return "kubectl create deployment api --image=captain/slow-api:1.0 --replicas=2";
            if (!c.get("Service", "default", "api")) return "kubectl expose deployment api --port=80";
            if (podsOf(c, "default", "api").every((p) => upFor(c, p) >= 90)) return "kubectl rollout restart deployment api";
            return `kubectl exec ${webPod(c)} -- curl http://api`;
        },
        check: (_c, r) => r?.verb === "exec" && r.extra?.http?.status === 503 && String(r.extra?.http?.pod ?? "").startsWith("api-"),
        learned: "kubectl get pods said READY 1/1, yet the api answered 503. Without a readiness probe, Kubernetes counts a pod as ready the moment its process starts.",
        quiz: { question: "Without a readiness probe, a pod gets traffic…", options: ["As soon as its container starts", "Only after it's warmed up", "Never"], answer: 0 },
        solve: ["kubectl config set-context --current --namespace=default", "kubectl create deployment api --image=captain/slow-api:1.0 --replicas=2", "kubectl expose deployment api --port=80", (c) => `kubectl exec ${webPod(c)} -- curl http://api`],
        solveTicks: 2,
    },
    {
        id: "readiness",
        world: 7,
        icon: "🚦",
        title: "Readiness probe",
        story:
            "Teach Kubernetes to ask before sending traffic. api.yaml adds a readinessProbe: every 5 s the kubelet calls /ready. Apply it and watch the rollout: each new pod shows 0/1 until its cache is loaded, and only then is an old pod removed.",
        goal: "Apply api.yaml and wait for the rollout to finish.",
        hint: (c) => (tpl(c, "default", "api")?.readinessProbe ? "kubectl get pods -l app=api" : "kubectl apply -f api.yaml"),
        check: (c) => !!tpl(c, "default", "api")?.readinessProbe && settled(c, "default", "api"),
        learned: "Not-ready pods are left out of the Service's endpoints, so no visitor ever hit a cold pod. Rollouts wait for readiness too.",
        quiz: { question: "A pod fails its readiness probe. What happens?", options: ["It stops getting traffic", "It's restarted", "The node is replaced"], answer: 0 },
        files: { "api.yaml": API_PROBE },
        solve: ["kubectl apply -f api.yaml"],
    },
    {
        id: "frozen",
        world: 7,
        icon: "🥶",
        title: "Frozen",
        story:
            "The cart service has a bug: after about a minute it deadlocks. The process keeps running but never answers. Launch it, wait a minute, then try it.",
        goal: "Create deployment cart (image captain/stuck-app:1.0, 2 pods), expose it on port 80, wait, then curl http://cart from a web pod until it times out.",
        hint: (c) => {
            if (!dep(c, "default", "cart")) return "kubectl create deployment cart --image=captain/stuck-app:1.0 --replicas=2";
            if (!c.get("Service", "default", "cart")) return "kubectl expose deployment cart --port=80";
            return `kubectl exec ${webPod(c)} -- curl http://cart`;
        },
        check: (_c, r) => r?.verb === "exec" && !!r.extra?.http?.timeout && String(r.extra?.http?.pod ?? "").startsWith("cart-"),
        learned: "kubectl get pods shows Running, READY 1/1, 0 restarts. As far as Kubernetes knows, everything is fine. It needs a way to check that the app still answers.",
        quiz: { question: "Why didn't Kubernetes restart the frozen app?", options: ["The process was still running", "It was out of memory", "The node was full"], answer: 0 },
        solve: ["kubectl create deployment cart --image=captain/stuck-app:1.0 --replicas=2", "kubectl expose deployment cart --port=80", (c) => `kubectl exec ${webPod(c)} -- curl http://cart`],
    },
    {
        id: "liveness",
        world: 7,
        icon: "💓",
        title: "Liveness probe",
        story:
            "cart.yaml adds two probes. The readiness probe takes a frozen pod out of the Service. The liveness probe restarts it after 3 failed checks. Apply it, wait for a freeze, and watch the RESTARTS column.",
        goal: "Apply cart.yaml and wait until a cart pod has been restarted by its liveness probe.",
        hint: (c) => (tpl(c, "default", "cart")?.livenessProbe ? "kubectl get pods -l app=cart" : "kubectl apply -f cart.yaml"),
        check: (c) => !!tpl(c, "default", "cart")?.livenessProbe && podsOf(c, "default", "cart").some((p) => p.spec.containers[0].livenessProbe && (p.status?.restartCount ?? 0) >= 1),
        learned: "The kubelet killed and restarted the stuck container (see the Unhealthy and Killing events in describe). Liveness buys time, but RESTARTS climbing means the bug still needs fixing.",
        quiz: { question: "What does a failing liveness probe do?", options: ["Restarts the container", "Deletes the Deployment", "Adds a node"], answer: 0 },
        files: { "cart.yaml": CART_PROBES },
        solve: ["kubectl apply -f cart.yaml", { waitFor: (c) => restarts(c, "default", "cart") >= 1 }],
    },
    {
        id: "oom",
        world: 7,
        icon: "🧠",
        title: "OOMKilled",
        story:
            "The nightly report needs about 300Mi of memory, but report.yaml caps it at 128Mi. A memory limit is a hard wall: cross it and the kernel kills the process. Apply it, find out why it crashes, and fix it.",
        goal: "Apply report.yaml, find the reason with describe, then raise limits.memory to 512Mi and apply again.",
        hint: (c) => {
            if (!dep(c, "default", "report")) return "kubectl apply -f report.yaml";
            if (parseMem(tpl(c, "default", "report")?.resources?.limits?.memory) < 300) {
                const p = broken(c, "default", "report")[0];
                return p ? `kubectl describe pod ${p.metadata.name}  (then change memory: 128Mi to memory: 512Mi under limits in report.yaml, Save, apply)` : "kubectl get pods -l app=report";
            }
            return "kubectl apply -f report.yaml";
        },
        check: (c) => parseMem(tpl(c, "default", "report")?.resources?.limits?.memory) >= 300 && settled(c, "default", "report") && broken(c, "default", "report").length === 0,
        learned: "Last State said OOMKilled, exit code 137. Requests are for scheduling (how much to reserve). Limits are the ceiling: going over the memory limit kills the container.",
        quiz: { question: "Exit code 137 with reason OOMKilled means…", options: ["The container used more memory than its limit", "The image is missing", "The probe failed"], answer: 0 },
        files: { "report.yaml": REPORT },
        solve: [
            "kubectl apply -f report.yaml",
            (c) => `kubectl describe pod ${broken(c, "default", "report")[0]?.metadata.name ?? firstPod(c, "default", "report", false)}`,
            (c) => void c.writeFile("report.yaml", c.files["report.yaml"].replace("memory: 128Mi", "memory: 512Mi")),
            "kubectl apply -f report.yaml",
        ],
    },
    {
        id: "pdb",
        world: 7,
        icon: "🛡",
        title: "Disruption budget",
        story:
            "Time to patch a node. kubectl drain evicts every pod on it. If web has 2 pods there, both could vanish at once. A PodDisruptionBudget says how many must stay up, and drain respects it.",
        goal: "Create PDB web-pdb (app=web, min 2 available), drain the node with the most web pods, then uncordon it.",
        hint: (c) => {
            if (!c.get("PodDisruptionBudget", "default", "web-pdb")) return "kubectl create pdb web-pdb --selector=app=web --min-available=2";
            const n = cordoned(c);
            if (n && n.status._evicting) return "kubectl get pdb";
            if (n) return `kubectl uncordon ${n.metadata.name}`;
            return `kubectl drain ${busiestWebNode(c)} --ignore-daemonsets`;
        },
        check: (c) => !!c.get("PodDisruptionBudget", "default", "web-pdb") && (c.counters.drains ?? 0) >= 1 && !c.list("Node").some((n) => n.spec.unschedulable && !n.status._draining) && settled(c, "default", "web"),
        learned: "drain waited: it evicted one web pod, waited for its replacement to become Ready on another node, then evicted the next. Karpenter and managed node groups also respect PDBs when they remove nodes.",
        quiz: { question: "With 3 web pods and minAvailable 2, how many can drain evict at once?", options: ["1", "2", "3"], answer: 0 },
        solve: [
            "kubectl create pdb web-pdb --selector=app=web --min-available=2",
            (c) => `kubectl drain ${busiestWebNode(c)} --ignore-daemonsets`,
            { waitFor: (c) => !c.list("Node").some((n) => n.status._evicting && !n.status._draining) },
            (c) => `kubectl uncordon ${cordoned(c)?.metadata.name}`,
        ],
    },
    {
        id: "quota",
        world: 7,
        icon: "💳",
        title: "Team budget",
        story:
            "Team A gets its own namespace with a budget: at most 4 pods and 2 CPUs of requests. A ResourceQuota enforces it when pods are created. Then deploy 6 nginx pods there and see what happens.",
        goal: "Create namespace team-a, quota team-quota (pods=4, requests.cpu=2), deployment app with 6 nginx pods, then find out why no pods exist.",
        hint: (c) => {
            if (!c.namespaceExists("team-a")) return "kubectl create namespace team-a";
            if (!c.get("ResourceQuota", "team-a", "team-quota")) return "kubectl create quota team-quota --hard=pods=4,requests.cpu=2 -n team-a";
            if (!dep(c, "team-a", "app")) return "kubectl create deployment app --image=nginx --replicas=6 -n team-a";
            return "kubectl describe rs -n team-a";
        },
        check: (c, r) =>
            !!c.get("ResourceQuota", "team-a", "team-quota") &&
            !!dep(c, "team-a", "app") &&
            podsOf(c, "team-a", "app").length === 0 &&
            !!r?.ok &&
            r.ns === "team-a" &&
            ((r.verb === "describe" && r.resource === "replicasets") || (r.verb === "get" && r.resource === "events")),
        learned: 'FailedCreate: "must specify requests.cpu". When a quota limits CPU, every pod must say how much CPU it needs, and these nginx pods don\'t.',
        quiz: { question: "Why were no pods created?", options: ["The quota needs every pod to set a CPU request", "The image is wrong", "The nodes are full"], answer: 0 },
        solve: [
            "kubectl create namespace team-a",
            "kubectl create quota team-quota --hard=pods=4,requests.cpu=2 -n team-a",
            "kubectl create deployment app --image=nginx --replicas=6 -n team-a",
            "kubectl describe rs -n team-a",
        ],
    },
    {
        id: "limitrange",
        world: 7,
        icon: "📐",
        title: "Sensible defaults",
        story: "You could add requests to every Deployment, or give the namespace defaults. A LimitRange fills in requests and limits for containers that leave them out. limits.yaml is ready.",
        goal: "Apply limits.yaml and get app pods running in team-a.",
        hint: (c) => (c.get("LimitRange", "team-a", "defaults") ? "kubectl describe quota -n team-a" : "kubectl apply -f limits.yaml"),
        check: (c) => podsOf(c, "team-a", "app").filter(podReady).length === 4 && dep(c, "team-a", "app")?.spec.replicas === 6,
        learned: "Pods got cpu 250m by default, and 4 started. The other 2 are blocked by pods=4: describe quota shows 4/4 used. Quotas plus LimitRanges let many teams share one cluster safely.",
        quiz: { question: "What does a LimitRange do here?", options: ["Fills in default requests and limits", "Deletes big pods", "Adds nodes"], answer: 0 },
        files: { "limits.yaml": LIMITS },
        solve: ["kubectl apply -f limits.yaml"],
    },
    // ================= World 9: Storage & batch =================
    {
        id: "vanish",
        world: 8,
        icon: "🫥",
        title: "Data that vanishes",
        story:
            "A container's files live in a scratch layer that is thrown away with the container. Run the notes app from notes.yaml, save a note inside its pod, replace the pod, and look for the note.",
        goal: "Apply notes.yaml, write a note to /tmp/notes.txt, delete the pod, then cat the file in the new pod.",
        hint: (c) => {
            if (!dep(c, "default", "notes")) return "kubectl apply -f notes.yaml";
            if (!lastWrite(c, "/tmp/notes.txt")) return `kubectl exec ${notesPod(c)} -- sh -c "echo buy milk > /tmp/notes.txt"`;
            if (writerAlive(c, "/tmp/notes.txt")) return `kubectl delete pod ${lastWrite(c, "/tmp/notes.txt")!.pod}`;
            return `kubectl exec ${notesPod(c)} -- cat /tmp/notes.txt`;
        },
        check: (c, r) => readInNewPod(c, r, "/tmp/notes.txt") && execOf(r)?.readOk === false,
        learned: "The note is gone. Pods are disposable: anything a pod must keep has to live on a volume outside the container.",
        quiz: { question: "You write a file inside a container. The pod is replaced. The file is…", options: ["Gone", "Copied to the new pod", "Saved in etcd"], answer: 0 },
        files: { "notes.yaml": NOTES },
        solve: ["kubectl apply -f notes.yaml", (c) => `kubectl exec ${notesPod(c)} -- sh -c "echo buy milk > /tmp/notes.txt"`, (c) => `kubectl delete pod ${notesPod(c)}`, (c) => `kubectl exec ${notesPod(c)} -- cat /tmp/notes.txt`],
    },
    {
        id: "claim",
        world: 8,
        icon: "🧾",
        title: "Ask for a disk",
        story:
            "A PersistentVolumeClaim (PVC) asks for storage: 'I need 1Gi'. Kubernetes finds or creates a disk to match. Apply pvc.yaml and see what happens on a fresh EKS 1.30 cluster.",
        goal: "Apply pvc.yaml, then describe the claim to find out why it stays Pending.",
        hint: (c) => (pvc(c, "default", "notes-data") ? "kubectl describe pvc notes-data" : "kubectl apply -f pvc.yaml"),
        check: (c, r) => !!pvc(c, "default", "notes-data") && pvc(c, "default", "notes-data")!.status?.phase !== "Bound" && r?.verb === "describe" && r.resource === "persistentvolumeclaims",
        learned: '"no storage class is set". kubectl get sc shows gp2, but since EKS 1.30 it isn\'t the default, and it needs the EBS CSI driver anyway.',
        quiz: { question: "What does a PVC do?", options: ["Asks for storage of a size and access mode", "Creates a node", "Backs up a pod"], answer: 0 },
        files: { "pvc.yaml": PVC },
        solve: ["kubectl apply -f pvc.yaml", "kubectl describe pvc notes-data"],
    },
    {
        id: "csi",
        world: 8,
        icon: "🔌",
        title: "The EBS CSI driver",
        story:
            "On EKS, disks are EBS volumes, and Kubernetes creates them through the EBS CSI driver, an EKS add-on. Install it, then add gp3.yaml: a default StorageClass for gp3 disks.",
        goal: "Install the aws-ebs-csi-driver add-on and apply gp3.yaml.",
        hint: (c) => (!c.addons.some((a) => a.name === "aws-ebs-csi-driver") ? "eksctl create addon --name aws-ebs-csi-driver --cluster my-cluster" : c.get("StorageClass", undefined, "gp3") ? "kubectl get pvc" : "kubectl apply -f gp3.yaml"),
        check: (c) => anyDeploymentReady(c, "ebs-csi-controller") && c.get("StorageClass", undefined, "gp3")?.metadata.annotations?.["storageclass.kubernetes.io/is-default-class"] === "true" && pvc(c, "default", "notes-data")?.spec.storageClassName === "gp3",
        learned: "The waiting claim picked up the new default class by itself. It's still Pending, on purpose: WaitForFirstConsumer waits for a pod, so the disk is made in that pod's availability zone.",
        quiz: { question: "Why wait for the first pod before creating the EBS disk?", options: ["An EBS disk only works in one availability zone", "It's cheaper to wait", "Pods can't start without it"], answer: 0 },
        files: { "gp3.yaml": GP3 },
        solve: ["eksctl create addon --name aws-ebs-csi-driver --cluster my-cluster", "kubectl apply -f gp3.yaml"],
    },
    {
        id: "mount",
        world: 8,
        icon: "💽",
        title: "Data that stays",
        story: "notes-pvc.yaml mounts the claim at /data. Apply it, save a note in /data, replace the pod again, and read the note.",
        goal: "Apply notes-pvc.yaml, write to /data/notes.txt, delete the pod, then cat the file in the new pod.",
        hint: (c) => {
            if (!tpl(c, "default", "notes")?.volumeMounts) return "kubectl apply -f notes-pvc.yaml";
            if (lastWrite(c, "/data/notes.txt")?.storage !== "pv") return `kubectl exec ${notesPod(c)} -- sh -c "echo buy milk > /data/notes.txt"`;
            if (writerAlive(c, "/data/notes.txt")) return `kubectl delete pod ${lastWrite(c, "/data/notes.txt")!.pod}`;
            return `kubectl exec ${notesPod(c)} -- cat /data/notes.txt`;
        },
        check: (c, r) => readInNewPod(c, r, "/data/notes.txt") && execOf(r)?.readOk === true && execOf(r)?.storage === "pv",
        learned: "The note survived: it lives on an EBS volume (kubectl get pv), not in the pod. Delete the pod as often as you like and the data stays.",
        quiz: { question: "Where did the note live this time?", options: ["On an EBS volume", "In the container image", "In a ConfigMap"], answer: 0 },
        files: { "notes-pvc.yaml": NOTES_PVC },
        solve: [
            "kubectl apply -f notes-pvc.yaml",
            { waitFor: (c) => podsOf(c, "default", "notes").length === 1 && podsOf(c, "default", "notes").every(podReady) && !!tpl(c, "default", "notes")?.volumeMounts },
            (c) => `kubectl exec ${notesPod(c)} -- sh -c "echo buy milk > /data/notes.txt"`,
            (c) => `kubectl delete pod ${notesPod(c)}`,
            { waitFor: (c) => podsOf(c, "default", "notes").some(podReady) },
            (c) => `kubectl exec ${notesPod(c)} -- cat /data/notes.txt`,
        ],
    },
    {
        id: "statefulset",
        world: 8,
        icon: "🗄",
        title: "StatefulSet",
        story: "Databases need more than a disk: each copy needs its own disk and a name that never changes. That's a StatefulSet. redis.yaml runs 2 Redis pods. Watch them start one after the other.",
        goal: "Apply redis.yaml and wait until both Redis pods are Ready.",
        hint: (c) => (c.get("StatefulSet", "default", "redis") ? "kubectl get pods,pvc -l app=redis" : "kubectl apply -f redis.yaml"),
        check: (c) => c.get("StatefulSet", "default", "redis")?.status?.readyReplicas === 2 && ["data-redis-0", "data-redis-1"].every((n) => pvc(c, "default", n)?.status?.phase === "Bound"),
        learned: "redis-0 started first, and redis-1 only once redis-0 was Ready. Each got its own claim (data-redis-0, data-redis-1). The headless Service gives them DNS names like redis-0.redis.",
        quiz: { question: "What's special about StatefulSet pods?", options: ["Stable names and their own disks", "They never restart", "They skip the scheduler"], answer: 0 },
        files: { "redis.yaml": REDIS },
        solve: ["kubectl apply -f redis.yaml"],
    },
    {
        id: "identity",
        world: 8,
        icon: "🪪",
        title: "Same name, same disk",
        story: "Mark redis-0 as the leader by writing a file to its disk. Then delete redis-0. A Deployment would make a pod with a new random name. What does the StatefulSet do?",
        goal: 'Write "leader" to /data/role.txt in redis-0, delete redis-0, then read the file again in the new redis-0.',
        hint: (c) => {
            if (lastWrite(c, "/data/role.txt")?.pod !== "redis-0") return 'kubectl exec redis-0 -- sh -c "echo leader > /data/role.txt"';
            if (writerAlive(c, "/data/role.txt")) return "kubectl delete pod redis-0";
            return "kubectl exec redis-0 -- cat /data/role.txt";
        },
        check: (c, r) => readInNewPod(c, r, "/data/role.txt") && execOf(r)?.pod === "redis-0" && execOf(r)?.readOk === true,
        learned: "The new pod got the same name, redis-0, and the same disk, data-redis-0. That's why databases run as StatefulSets.",
        quiz: { question: "redis-0 is deleted. The new pod is called…", options: ["redis-0", "redis-2", "a random name"], answer: 0 },
        solve: ['kubectl exec redis-0 -- sh -c "echo leader > /data/role.txt"', "kubectl delete pod redis-0", { waitFor: (c) => !!c.get("Pod", "default", "redis-0") && podReady(c.get("Pod", "default", "redis-0")!) }, "kubectl exec redis-0 -- cat /data/role.txt"],
    },
    {
        id: "job",
        world: 8,
        icon: "📦",
        title: "Run to completion",
        story: "Not everything runs forever. A backup should run once, finish, and stop. A Job runs pods until they succeed.",
        goal: "Create a Job called backup, wait for it to complete, then read its logs.",
        hint: (c) => (c.get("Job", "default", "backup") ? (jobDone(c, "default", "backup") ? "kubectl logs job/backup" : "kubectl get jobs") : 'kubectl create job backup --image=busybox -- sh -c "echo backing up the database; sleep 10; echo backup done"'),
        check: (c, r) => jobDone(c, "default", "backup") === "Complete" && r?.verb === "logs" && !!r.ok,
        learned: "The pod ran its command and stopped with status Completed. The Job shows 1/1 completions. Unlike a Deployment, nothing restarts it.",
        quiz: { question: "When the Job's pod finishes successfully…", options: ["It stays Completed", "It's restarted", "The Job runs it again"], answer: 0 },
        solve: ['kubectl create job backup --image=busybox -- sh -c "echo backing up the database; sleep 10; echo backup done"', { waitFor: (c) => jobDone(c, "default", "backup") === "Complete" }, "kubectl logs job/backup"],
    },
    {
        id: "jobfail",
        world: 8,
        icon: "🔁",
        title: "When jobs fail",
        story: "job-fail.yaml is a migration that can't reach the database. A Job retries failed pods, but only up to backoffLimit times. Apply it and watch the attempts.",
        goal: "Apply job-fail.yaml, wait until the Job gives up, then describe it.",
        hint: (c) => (c.get("Job", "default", "migrate") ? (jobDone(c, "default", "migrate") ? "kubectl describe job migrate" : "kubectl get pods -l job-name=migrate") : "kubectl apply -f job-fail.yaml"),
        check: (c, r) => jobDone(c, "default", "migrate") === "Failed" && r?.verb === "describe" && r.resource === "jobs",
        learned: "3 pods failed (the first try plus 2 retries), then the Job stopped with BackoffLimitExceeded. kubectl logs on a failed pod shows the real error.",
        quiz: { question: "With backoffLimit: 2, how many pods run before the Job gives up?", options: ["3", "2", "Forever"], answer: 0 },
        files: { "job-fail.yaml": JOB_FAIL },
        solve: ["kubectl apply -f job-fail.yaml", { waitFor: (c) => jobDone(c, "default", "migrate") === "Failed" }, "kubectl describe job migrate"],
    },
    {
        id: "cronjob",
        world: 8,
        icon: "⏰",
        title: "Every night (or every minute)",
        story: 'A CronJob makes a Job on a schedule, written in cron format. "0 2 * * *" means every day at 02:00. For practice, use "*/1 * * * *": every minute.',
        goal: "Create CronJob nightly-backup that runs every minute, and wait for 2 runs to complete.",
        hint: (c) => (c.get("CronJob", "default", "nightly-backup") ? "kubectl get cronjobs,jobs" : 'kubectl create cronjob nightly-backup --image=busybox --schedule="*/1 * * * *" -- sh -c "echo backup done"'),
        check: (c) => {
            const cj = c.get("CronJob", "default", "nightly-backup");
            return !!cj && c.ownedBy(cj, "Job").filter((j) => j.status?.conditions?.some((x: { type: string }) => x.type === "Complete")).length >= 2;
        },
        learned: "Each run is a new Job named after the scheduled minute. Old Jobs are cleaned up (successfulJobsHistoryLimit: 3). Run one now with kubectl create job --from=cronjob/nightly-backup manual-run.",
        quiz: { question: 'What does the schedule "0 2 * * *" mean?', options: ["Every day at 02:00", "Every 2 minutes", "Twice a day"], answer: 0 },
        solve: ['kubectl create cronjob nightly-backup --image=busybox --schedule="*/1 * * * *" -- sh -c "echo backup done"', { waitFor: (c) => c.ownedBy(c.get("CronJob", "default", "nightly-backup")!, "Job").filter((j) => j.status?.conditions?.some((x: { type: string }) => x.type === "Complete")).length >= 2 }],
    },
    // ================= World 10: EKS security =================
    {
        id: "whoami",
        world: 9,
        icon: "🪪",
        title: "Who am I?",
        story:
            "kubectl never asks for a password. On EKS, it signs every request with your AWS identity, and EKS maps that IAM identity to a Kubernetes user with an access entry. Look at both sides.",
        goal: "Run aws sts get-caller-identity, then kubectl auth whoami.",
        hint: (c) => (c.memo.sawCaller ? "kubectl auth whoami" : "aws sts get-caller-identity"),
        check: (c, r) => {
            if (r?.tool === "aws" && r.verb === "sts get-caller-identity" && r.ok) c.memo.sawCaller = true;
            return !!c.memo.sawCaller && r?.verb === "auth" && r.args.pos[1] === "whoami" && !!r.ok;
        },
        learned: "You're the IAM role captain-admin. It has an access entry with AmazonEKSClusterAdminPolicy, because it created the cluster. No kubeconfig passwords, just IAM.",
        quiz: { question: "How does EKS know who you are?", options: ["From your AWS IAM identity", "From a password in kubeconfig", "From your IP address"], answer: 0 },
        solve: ["aws sts get-caller-identity", "kubectl auth whoami"],
    },
    {
        id: "unauthorized",
        world: 9,
        icon: "⛔",
        title: "A new teammate",
        story: "Priya joined the team. She has her own AWS profile with the IAM role priya-dev. Switch to her profile and try kubectl as her.",
        goal: "Run export AWS_PROFILE=priya, then kubectl get pods.",
        hint: (c) => (c.awsProfile === "priya" ? "kubectl get pods" : "export AWS_PROFILE=priya"),
        check: (c, r) => c.awsProfile === "priya" && r?.tool === "kubectl" && !!r.extra?.unauthorized,
        learned: `Unauthorized (not Forbidden): EKS doesn't know this IAM role at all. Unauthorized means "who are you?", Forbidden means "I know you, but no".`,
        quiz: { question: "Priya gets Unauthorized. Why?", options: ["Her IAM role has no access entry", "Her pod is broken", "The cluster is down"], answer: 0 },
        solve: ["export AWS_PROFILE=priya", "kubectl get pods"],
    },
    {
        id: "accessentry",
        world: 9,
        icon: "🎫",
        title: "Let Priya in",
        story:
            "Only the admin may change access, so go back to your own profile first. Create an access entry for Priya's role, then attach the AmazonEKSViewPolicy, limited to the default namespace. Then test as Priya.",
        goal: "Give priya-dev view access to default, then run kubectl get pods as Priya.",
        hint: (c) => {
            const e = priyaEntry(c);
            const ready = e?.policies.some((p) => p.policyArn === VIEW);
            if (!ready && c.awsProfile !== "default") return "unset AWS_PROFILE";
            if (!e) return `aws eks create-access-entry --cluster-name my-cluster --principal-arn ${PRIYA_ROLE} --username priya`;
            if (!ready) return `aws eks associate-access-policy --cluster-name my-cluster --principal-arn ${PRIYA_ROLE} --policy-arn ${VIEW} --access-scope type=namespace,namespaces=default`;
            return c.awsProfile === "priya" ? "kubectl get pods" : "export AWS_PROFILE=priya";
        },
        check: (c, r) => c.awsProfile === "priya" && !!priyaEntry(c)?.policies.some((p) => p.policyArn === VIEW) && isGet(r, "pods") && r!.ns === "default",
        learned: "Priya can read pods in default. Try kubectl delete pod <name> or kubectl get pods -n kube-system as her: Forbidden. Access policies are scoped, like RBAC (and they work together with it).",
        quiz: { question: "What does an EKS access entry do?", options: ["Lets an IAM principal into the cluster", "Creates an IAM user", "Opens a port"], answer: 0 },
        solve: [
            "unset AWS_PROFILE",
            `aws eks create-access-entry --cluster-name my-cluster --principal-arn ${PRIYA_ROLE} --username priya`,
            `aws eks associate-access-policy --cluster-name my-cluster --principal-arn ${PRIYA_ROLE} --policy-arn ${VIEW} --access-scope type=namespace,namespaces=default`,
            "export AWS_PROFILE=priya",
            "kubectl get pods",
        ],
    },
    {
        id: "nocreds",
        world: 9,
        icon: "🪣",
        title: "No credentials",
        story: "Back to your own profile. The reports app reads files from the S3 bucket captain-reports. Run it from reports.yaml and try listing the bucket from inside its pod.",
        goal: "Apply reports.yaml and run aws s3 ls s3://captain-reports inside the reports pod.",
        hint: (c) => backToDefault(c) ?? (dep(c, "default", "reports") ? `kubectl exec ${reportsPod(c)?.metadata.name ?? "<reports-pod>"} -- aws s3 ls s3://captain-reports` : "kubectl apply -f reports.yaml"),
        check: (_c, r) => r?.verb === "exec" && !!r.extra?.exec?.aws?.noCreds && String(r.extra.exec.pod).startsWith("reports-"),
        learned: "Unable to locate credentials. Never bake AWS keys into images or Secrets. On EKS, a pod gets a short-lived IAM role through its ServiceAccount.",
        quiz: { question: "Best way to give a pod access to S3 on EKS?", options: ["An IAM role through its ServiceAccount", "Access keys in the image", "The node's admin role"], answer: 0 },
        files: { "reports.yaml": REPORTS },
        solve: ["unset AWS_PROFILE", "kubectl apply -f reports.yaml", { waitFor: (c) => reportsPod(c)?.status?._stage === "running" }, (c) => `kubectl exec ${reportsPod(c)!.metadata.name} -- aws s3 ls s3://captain-reports`],
    },
    {
        id: "podidentity",
        world: 9,
        icon: "🔑",
        title: "EKS Pod Identity",
        story:
            "Four steps: install the eks-pod-identity-agent add-on, create a ServiceAccount, link it to the IAM role reports-s3-read with a pod identity association, and run the app as that ServiceAccount. Credentials are added when a pod starts, so it must start after the association.",
        goal: "Set up Pod Identity for reports, then list s3://captain-reports from its pod.",
        hint: (c) => {
            const b = backToDefault(c);
            if (b) return b;
            if (!c.addons.some((a) => a.name === "eks-pod-identity-agent")) return "eksctl create addon --name eks-pod-identity-agent --cluster my-cluster";
            if (!c.get("ServiceAccount", "default", "reports-sa")) return "kubectl create serviceaccount reports-sa";
            if (!c.podIdentity.some((a) => a.serviceAccount === "reports-sa")) return `aws eks create-pod-identity-association --cluster-name my-cluster --namespace default --service-account reports-sa --role-arn ${REPORTS_ROLE}`;
            if (tpl(c, "default", "reports") && dep(c, "default", "reports")!.spec.template.spec.serviceAccountName !== "reports-sa") return "kubectl set serviceaccount deployment/reports reports-sa";
            if (!hasCreds(reportsPod(c))) return "kubectl rollout restart deployment reports";
            return `kubectl exec ${reportsPod(c)?.metadata.name} -- aws s3 ls s3://captain-reports`;
        },
        check: (_c, r) => r?.verb === "exec" && r.extra?.exec?.aws?.ok === true && r.extra.exec.aws.bucket === "captain-reports",
        learned: "The pod is now the role reports-s3-read (try aws sts get-caller-identity in it). Try s3://captain-payroll: AccessDenied. Least privilege: each app gets only what it needs.",
        quiz: { question: "Which object links an IAM role to a pod's identity?", options: ["A pod identity association (for a ServiceAccount)", "A ConfigMap", "A NetworkPolicy"], answer: 0 },
        solve: [
            "eksctl create addon --name eks-pod-identity-agent --cluster my-cluster",
            "kubectl create serviceaccount reports-sa",
            `aws eks create-pod-identity-association --cluster-name my-cluster --namespace default --service-account reports-sa --role-arn ${REPORTS_ROLE}`,
            "kubectl set serviceaccount deployment/reports reports-sa",
            { waitFor: (c) => hasCreds(reportsPod(c)) && reportsPod(c)?.status?._stage === "running" && podsOf(c, "default", "reports").length === 1 },
            (c) => `kubectl exec ${reportsPod(c)!.metadata.name} -- aws s3 ls s3://captain-reports`,
        ],
    },
    {
        id: "netpol",
        world: 9,
        icon: "🧱",
        title: "A wall that isn't there",
        story:
            "Inside a cluster every pod can reach every other pod. deny-all.yaml blocks all incoming traffic in default. Apply it and curl the api from a web pod. Surprised? On EKS the VPC CNI only enforces NetworkPolicies after you turn it on.",
        goal: 'Apply deny-all.yaml, enable network policy in the vpc-cni add-on, and see the web → api curl time out.',
        hint: (c) => {
            if (!c.get("NetworkPolicy", "default", "default-deny-ingress")) return "kubectl apply -f deny-all.yaml";
            if (!c.networkPolicyEnabled) return c.memo.sawUnenforced ? `eksctl update addon --name vpc-cni --cluster my-cluster --configuration-values '{"enableNetworkPolicy": "true"}'` : `kubectl exec ${webPod(c)} -- curl http://api`;
            return `kubectl exec ${webPod(c)} -- curl http://api`;
        },
        check: (c, r) => {
            if (r?.verb === "exec" && r.extra?.http?.status === 200 && c.get("NetworkPolicy", "default", "default-deny-ingress") && !c.networkPolicyEnabled) c.memo.sawUnenforced = true;
            return c.networkPolicyEnabled && !!c.get("NetworkPolicy", "default", "default-deny-ingress") && r?.verb === "exec" && !!r.extra?.http?.blocked;
        },
        learned: "Before you turned it on, the policy was just stored and ignored. Now the packets are dropped, so curl waits and times out. Always test a NetworkPolicy; don't assume it works.",
        quiz: { question: "On EKS, a NetworkPolicy does nothing until…", options: ["Network policy is enabled in the VPC CNI", "You restart the node", "You add a LoadBalancer"], answer: 0 },
        files: { "deny-all.yaml": DENY_ALL },
        solve: [
            "kubectl apply -f deny-all.yaml",
            (c) => `kubectl exec ${webPod(c)} -- curl http://api`,
            `eksctl update addon --name vpc-cni --cluster my-cluster --configuration-values '{"enableNetworkPolicy": "true"}'`,
            (c) => `kubectl exec ${webPod(c)} -- curl http://api`,
        ],
    },
    {
        id: "allow",
        world: 9,
        icon: "🚪",
        title: "Only web may call api",
        story: "Now open exactly one door. allow-api.yaml lets pods labelled app=web reach pods labelled app=api on port 80. Everything else stays blocked.",
        goal: "Apply allow-api.yaml and curl http://api from a web pod again.",
        hint: (c) => (c.get("NetworkPolicy", "default", "api-allow-web") ? `kubectl exec ${webPod(c)} -- curl http://api` : "kubectl apply -f allow-api.yaml"),
        check: (c, r) => c.networkPolicyEnabled && !!c.get("NetworkPolicy", "default", "api-allow-web") && r?.verb === "exec" && r.extra?.http?.status === 200 && String(r.extra?.exec?.pod ?? "").startsWith("web-") && r.extra.http.via === "api",
        learned: "web → api works. Try the same curl from the notes pod: still blocked. Policies add up: deny everything, then allow only the paths you need.",
        quiz: { question: "Two policies select the api pods: deny-all and allow-from-web. Result?", options: ["Only web can reach api", "Nothing can reach api", "Everything can reach api"], answer: 0 },
        files: { "allow-api.yaml": ALLOW_API },
        solve: ["kubectl apply -f allow-api.yaml", (c) => `kubectl exec ${webPod(c)} -- curl http://api`],
    },

    // ================= World 11: Upgrade day =================
    {
        id: "versions",
        world: 10,
        icon: "🔢",
        title: "Where are we?",
        story:
            "A new Kubernetes version comes out about 3 times a year, and EKS supports each one for about 14 months. Before upgrading, check what you run and ask EKS whether anything would break.",
        goal: "Run kubectl version, then aws eks list-insights --cluster-name my-cluster.",
        hint: (c) => (c.memo.sawVersion ? "aws eks list-insights --cluster-name my-cluster" : "kubectl version"),
        check: (c, r) => {
            if (r?.verb === "version" && r.ok) c.memo.sawVersion = true;
            return !!c.memo.sawVersion && !!r?.extra?.insights;
        },
        learned: "The server runs 1.30. Upgrade insights check for removed APIs, kubelet version skew and add-on compatibility before you upgrade.",
        quiz: { question: "How many minor versions can you upgrade the EKS control plane at once?", options: ["One", "Two", "Any number"], answer: 0 },
        solve: ["kubectl version", "aws eks list-insights --cluster-name my-cluster"],
    },
    {
        id: "oldapi",
        world: 10,
        icon: "🦕",
        title: "Old manifests",
        story: "Upgrades remove old API versions. old-cronjob.yaml uses batch/v1beta1, removed back in Kubernetes 1.25. Apply it, read the error, fix the apiVersion, and apply again.",
        goal: "Get weekly-report created from old-cronjob.yaml (change apiVersion to batch/v1).",
        hint: (c) => (/apiVersion: batch\/v1\s*$/m.test(c.files["old-cronjob.yaml"] ?? "") ? "kubectl apply -f old-cronjob.yaml" : c.memo.oldApiFailed ? "Edit old-cronjob.yaml: change apiVersion: batch/v1beta1 to apiVersion: batch/v1, Save, then apply" : "kubectl apply -f old-cronjob.yaml"),
        check: (c, r) => {
            if (r?.verb === "apply" && !r.ok) c.memo.oldApiFailed = true;
            return !!c.get("CronJob", "default", "weekly-report");
        },
        learned: '"no matches for kind CronJob in version batch/v1beta1". Removed APIs break old YAML, Helm charts and tools. Find them before you upgrade (upgrade insights, or tools like kubent and pluto).',
        quiz: { question: "An API version was removed. Your old YAML…", options: ["Fails until you update its apiVersion", "Still works forever", "Is converted silently"], answer: 0 },
        files: { "old-cronjob.yaml": OLD_CRON },
        solve: ["kubectl apply -f old-cronjob.yaml", (c) => void c.writeFile("old-cronjob.yaml", c.files["old-cronjob.yaml"].replace("apiVersion: batch/v1beta1", "apiVersion: batch/v1")), "kubectl apply -f old-cronjob.yaml"],
    },
    {
        id: "controlplane",
        world: 10,
        icon: "🧠",
        title: "Upgrade the control plane",
        story: "Control plane first, always. eksctl shows a plan, and only changes things with --approve. AWS replaces the API servers one at a time, so the cluster keeps working.",
        goal: "Upgrade the control plane from 1.30 to 1.31.",
        hint: (c) => (c.controlPlane.status === "UPDATING" ? "aws eks describe-cluster --name my-cluster" : "eksctl upgrade cluster --name my-cluster --version 1.31 --approve"),
        check: (c) => c.k8sVersion === "1.31" && c.controlPlane.status === "ACTIVE",
        learned: "The control plane is 1.31 and the nodes are still 1.30. That's fine: kubelets may be up to 3 minor versions behind the API server, but never ahead of it.",
        quiz: { question: "Which goes first in an EKS upgrade?", options: ["The control plane", "The nodes", "The pods"], answer: 0 },
        solve: ["eksctl upgrade cluster --name my-cluster --version 1.31 --approve", { waitFor: (c) => c.k8sVersion === "1.31" }],
    },
    {
        id: "addons",
        world: 10,
        icon: "🧩",
        title: "Update the add-ons",
        story: "kube-proxy, CoreDNS and the VPC CNI ship with each Kubernetes version. eksctl get addons shows which have an update. Update the three core add-ons to the versions for 1.31.",
        goal: "Update kube-proxy, coredns and vpc-cni to the recommended versions.",
        hint: (c) => {
            const next = ["kube-proxy", "coredns", "vpc-cni"].find((a) => !addonAt(c, a, c.k8sVersion));
            return next ? `eksctl update addon --name ${next} --cluster my-cluster` : "eksctl get addons --cluster my-cluster";
        },
        check: (c) => c.k8sVersion === "1.31" && ["kube-proxy", "coredns", "vpc-cni"].every((a) => addonAt(c, a, "1.31")),
        learned: "Each add-on rolled out its new image: DaemonSets one node at a time, CoreDNS like any Deployment. Your network policy setting on vpc-cni was kept.",
        quiz: { question: "Why update kube-proxy after a control plane upgrade?", options: ["It should match the cluster's Kubernetes version", "It's free", "It deletes old pods"], answer: 0 },
        solve: ["eksctl update addon --name kube-proxy --cluster my-cluster", "eksctl update addon --name coredns --cluster my-cluster", "eksctl update addon --name vpc-cni --cluster my-cluster"],
    },
    {
        id: "upgrade-nodes",
        world: 10,
        icon: "🔄",
        title: "Upgrade the nodes",
        story:
            "Last step. The managed node group replaces nodes one by one: launch a 1.31 node, drain an old one, repeat. Your web-pdb keeps 2 web pods up the whole time. Karpenter nodes, if you have any, drift and are replaced automatically.",
        goal: "Upgrade the workers node group to 1.31 and wait until every node runs 1.31.",
        hint: (c) => (c.nodegroup.version === "1.31" ? "kubectl get nodes" : "eksctl upgrade nodegroup --cluster my-cluster --name workers --kubernetes-version 1.31"),
        check: (c) => c.nodegroup.version === "1.31" && allNodesOn(c, "1.31") && !c.list("Node").some((n) => n.status._draining) && settled(c, "default", "web"),
        learned: "Every node now runs 1.31, and web never dropped below 2 pods. Control plane, then add-ons, then nodes, one minor version at a time. You've upgraded a cluster! 🎉",
        quiz: { question: "What protected web during the node upgrade?", options: ["Its PodDisruptionBudget", "Its LoadBalancer", "Its ConfigMap"], answer: 0 },
        solve: ["eksctl upgrade nodegroup --cluster my-cluster --name workers --kubernetes-version 1.31", { waitFor: (c) => allNodesOn(c, "1.31") && !c.list("Node").some((n) => n.status._draining) }],
    },
    // ================= World 12: Scheduling control =================
    {
        id: "taint",
        world: 11,
        icon: "🚫",
        title: "Reserve a node",
        story:
            "The data team wants a node only for batch work. A taint on a node repels pods: only pods that tolerate it may be scheduled there. Taint one node, then scale web to 6 and watch where the new pods go.",
        goal: "Taint a node with dedicated=batch:NoSchedule, then scale web to 6 pods.",
        hint: (c) => (!c.list("Node").some((n) => hasTaint(n, "dedicated", "NoSchedule")) ? `kubectl taint nodes ${pickNode(c)} dedicated=batch:NoSchedule` : "kubectl scale deployment web --replicas=6"),
        check: (c) => {
            const n = c.list("Node").find((x) => hasTaint(x, "dedicated", "NoSchedule"));
            const at = n ? c.memo.taintedAt?.[`${n.metadata.name}/dedicated`] : undefined;
            if (!n || at === undefined || !settled(c, "default", "web") || dep(c, "default", "web")!.spec.replicas < 6) return false;
            return podsOf(c, "default", "web").every((p) => p.metadata.creationTimestamp <= at || p.spec.nodeName !== n.metadata.name);
        },
        learned: "No new web pod landed on the tainted node. NoSchedule doesn't move pods that were already there; it only stops new ones. kubectl describe node shows the taint.",
        quiz: { question: "A node has a NoSchedule taint. Pods already running there…", options: ["Keep running", "Are evicted", "Are restarted"], answer: 0 },
        solve: [(c) => `kubectl taint nodes ${pickNode(c)} dedicated=batch:NoSchedule`, "kubectl scale deployment web --replicas=6"],
    },
    {
        id: "noexecute",
        world: 11,
        icon: "⚡",
        title: "Clear the node",
        story:
            "The reserved node is still full of old pods: NoSchedule never moves running pods, and a t3.medium on EKS holds at most 17 pods. A NoExecute taint evicts every pod that doesn't tolerate it, right away. Add one to clear the node, then remove it. The dedicated taint keeps new pods out.",
        goal: "Add maintenance=true:NoExecute to the tainted node, then remove it again.",
        hint: (c) => {
            if (!c.memo.noExecuteEvictions) return `kubectl taint nodes ${pickNode(c)} maintenance=true:NoExecute`;
            if (c.list("Node").some((n) => hasTaint(n, "maintenance"))) return `kubectl taint nodes ${pickNode(c)} maintenance=true:NoExecute-`;
            return `kubectl describe node ${pickNode(c)}`;
        },
        check: (c) => {
            const n = batchNode(c);
            return (c.memo.noExecuteEvictions ?? 0) > 0 && !!n && !c.list("Node").some((x) => hasTaint(x, "maintenance")) && podsOn(c, n).filter((p) => !isDaemonPod(p) && !p.metadata.deletionTimestamp).length === 0;
        },
        learned: "Every pod without a matching toleration was evicted at once, even past PodDisruptionBudgets, and moved elsewhere. Only DaemonSet pods stayed. For planned maintenance, kubectl drain is gentler because it respects PDBs.",
        quiz: { question: "How is a NoExecute taint different from NoSchedule?", options: ["It also evicts running pods", "It only affects new pods", "It deletes the node"], answer: 0 },
        solve: [(c) => `kubectl taint nodes ${pickNode(c)} maintenance=true:NoExecute`, (c) => `kubectl taint nodes ${pickNode(c)} maintenance=true:NoExecute-`, { waitFor: (c) => podsOn(c, batchNode(c)!).every((p) => isDaemonPod(p)) }],
    },
    {
        id: "toleration",
        world: 11,
        icon: "🎟",
        title: "Batch only there",
        story:
            "The node is empty and reserved. A toleration lets a pod onto a tainted node, but doesn't send it there. To pin batch pods to that node, label the node and use a nodeSelector. batch.yaml has both.",
        goal: "Label the tainted node dedicated=batch, then apply batch.yaml.",
        hint: (c) => (batchNode(c)?.metadata.labels?.dedicated !== "batch" ? `kubectl label node ${pickNode(c)} dedicated=batch` : "kubectl apply -f batch.yaml"),
        check: (c) => {
            const n = batchNode(c);
            return !!n && hasTaint(n, "dedicated") && settled(c, "default", "batch") && podsOf(c, "default", "batch").every((p) => p.spec.nodeName === n.metadata.name);
        },
        learned: "Taint plus toleration keeps other pods off. Label plus nodeSelector pulls these pods in. Real setups use both, for GPU nodes and for nodes with licences or special hardware.",
        quiz: { question: "A pod tolerates a taint but has no nodeSelector. Where can it run?", options: ["On the tainted node or any other node", "Only on the tainted node", "Nowhere"], answer: 0 },
        files: { "batch.yaml": BATCH },
        solve: [(c) => `kubectl label node ${pickNode(c)} dedicated=batch`, "kubectl apply -f batch.yaml"],
    },
    {
        id: "spread",
        world: 11,
        icon: "🗺",
        title: "Spread across zones",
        story:
            "An AWS availability zone can fail. If all your pods sit in one zone, so does your app. frontend.yaml spreads 6 pods over 3 zones. Your nodes might not cover all 3, but Karpenter will see why pods are Pending and launch nodes in the right zones.",
        goal: "Apply frontend.yaml and wait until 6 frontend pods run in 3 zones, 2 per zone.",
        hint: (c) => (dep(c, "default", "frontend") ? "kubectl get pods -l app=frontend -o wide" : "kubectl apply -f frontend.yaml"),
        check: (c) => {
            if (!settled(c, "default", "frontend", 6)) return false;
            const counts: Record<string, number> = {};
            for (const p of podsOf(c, "default", "frontend")) counts[zoneOf(c, p) ?? "?"] = (counts[zoneOf(c, p) ?? "?"] ?? 0) + 1;
            const v = Object.values(counts);
            return v.length === 3 && Math.max(...v) - Math.min(...v) <= 1;
        },
        learned: "2 pods per zone. If a zone goes down, 4 of 6 keep serving. Use kubectl get nodes -L topology.kubernetes.io/zone to see where your nodes are.",
        quiz: { question: "maxSkew: 1 over zones means…", options: ["Zones differ by at most 1 pod", "Only 1 pod per zone", "1 zone at most"], answer: 0 },
        files: { "frontend.yaml": FRONTEND },
        solve: ["kubectl apply -f frontend.yaml", { waitFor: (c) => settled(c, "default", "frontend", 6) }],
    },
    {
        id: "antiaffinity",
        world: 11,
        icon: "🧩",
        title: "One per node",
        story: "Three cache copies on one node would all die together. cache.yaml uses pod anti-affinity on kubernetes.io/hostname: no two cache pods on the same node.",
        goal: "Apply cache.yaml and wait until 3 cache pods run on 3 different nodes.",
        hint: (c) => (dep(c, "default", "cache") ? "kubectl get pods -l app=cache -o wide" : "kubectl apply -f cache.yaml"),
        check: (c) => settled(c, "default", "cache", 3) && new Set(podsOf(c, "default", "cache").map((p) => p.spec.nodeName)).size === 3,
        learned: "Each cache pod has its own node. When there weren't enough nodes, Karpenter launched one per Pending pod. Required rules can leave pods Pending, so use preferred rules when 'nice to have' is enough. You've finished the course! 🎉",
        quiz: { question: "What does pod anti-affinity on kubernetes.io/hostname do?", options: ["Keeps matching pods on different nodes", "Puts them on the same node", "Spreads them over namespaces"], answer: 0 },
        files: { "cache.yaml": CACHE },
        solve: ["kubectl apply -f cache.yaml", { waitFor: (c) => settled(c, "default", "cache", 3) }],
    },
];

/** Index of the first mission in each world */
export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);
