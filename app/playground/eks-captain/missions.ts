// Missions for EKS Captain. They run on the offline engine in lib/k8s-sim.
// Each mission has a check (is the goal met?) and solve steps (used by tests and by "jump to world").

import { Cluster, podActive, podReady, anyDeploymentReady, authorize, identityFor, infoFor, type ExecResult, type Obj } from "@/lib/k8s-sim";

export const WORLDS = [
    { icon: "🌱", title: "Basics" },
    { icon: "🛠", title: "Day-2 operations" },
    { icon: "📁", title: "Namespaces & YAML" },
    { icon: "🌐", title: "Ingress" },
    { icon: "⎈", title: "Helm" },
    { icon: "🔐", title: "RBAC" },
    { icon: "🚀", title: "Autoscaling & Karpenter" },
] as const;

export const RANKS = [
    { from: 0, icon: "🧒", title: "Deckhand" },
    { from: 6, icon: "⛵", title: "Sailor" },
    { from: 12, icon: "🧭", title: "Navigator" },
    { from: 18, icon: "🗺", title: "First Mate" },
    { from: 25, icon: "⚓", title: "Captain" },
    { from: 33, icon: "🎖", title: "Admiral" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Kubernetes Hero" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

/** A solve step is a command, or a function that returns a command (or edits a file and returns nothing). */
export type Step = string | ((c: Cluster) => string | void);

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
        story: "Final mission, Captain! Load balancers cost money every hour. Uninstall the blog, delete the shop namespace (that deletes everything inside it, including its ALB), and the web LoadBalancer Service.",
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
];

/** Index of the first mission in each world */
export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);
