// The cheat sheet shown next to the terminal: commands, pod statuses, YAML snippets and how the practice images behave.

export type CheatSection = { title: string; icon: string; rows: { code: string; text: string }[] };

export const CHEAT: CheatSection[] = [
    {
        title: "Look around",
        icon: "👀",
        rows: [
            { code: "kubectl get pods -o wide", text: "Pods with their node and IP" },
            { code: "kubectl get pods --show-labels", text: "Show labels" },
            { code: "kubectl get pods -l app=web", text: "Pick by label (selector)" },
            { code: "kubectl get all -n dev", text: "Most things in a namespace" },
            { code: "kubectl get pods -A", text: "All namespaces" },
            { code: "kubectl describe pod <name>", text: "Details and Events (read the bottom first)" },
            { code: "kubectl logs <pod> [--previous]", text: "Output of the container, or of the one that crashed" },
            { code: "kubectl get events", text: "What happened lately" },
            { code: "kubectl get svc,endpoints", text: "Services and the pods behind them" },
            { code: "kubectl get pod web -o yaml", text: "The full object" },
        ],
    },
    {
        title: "Create and change",
        icon: "🛠",
        rows: [
            { code: "kubectl run web --image=nginx", text: "One pod" },
            { code: "kubectl run t --image=busybox -- sleep 3600", text: "A pod with a command" },
            { code: "kubectl create deployment web --image=nginx --replicas=3", text: "A Deployment" },
            { code: "kubectl apply -f file.yaml", text: "Create or update from YAML" },
            { code: "kubectl scale deployment web --replicas=5", text: "Change the number of pods" },
            { code: "kubectl set image deployment/web nginx=nginx:1.27", text: "New image, starts a rolling update" },
            { code: "kubectl set env deployment/web KEY=value", text: "Set an environment variable" },
            { code: "kubectl set resources deployment/web --requests=cpu=100m --limits=memory=256Mi", text: "Requests and limits" },
            { code: "kubectl patch deployment web -p '{\"spec\":{\"replicas\":2}}'", text: "Change one field" },
            { code: "kubectl label pod web tier=front --overwrite", text: "Add or change a label" },
            { code: "kubectl delete pod web | -l app=web | -f file.yaml", text: "Delete" },
            { code: "kubectl create deployment web --image=nginx --dry-run=client -o yaml > web.yaml", text: "Write YAML to a file" },
        ],
    },
    {
        title: "Rollouts",
        icon: "🔄",
        rows: [
            { code: "kubectl rollout status deployment/web", text: "Is the update finished?" },
            { code: "kubectl rollout history deployment/web", text: "Revisions" },
            { code: "kubectl rollout undo deployment/web", text: "Go back one revision" },
            { code: "kubectl rollout restart deployment/web", text: "Replace all pods (reads new ConfigMap values)" },
        ],
    },
    {
        title: "Services and traffic",
        icon: "🌐",
        rows: [
            { code: "kubectl expose deployment web --port=80", text: "ClusterIP Service" },
            { code: "kubectl expose deployment web --port=80 --type=NodePort", text: "Also open a port on every node" },
            { code: "kubectl exec <pod> -- wget -qO- http://web.default", text: "A request from inside the cluster" },
            { code: "kubectl exec <pod> -- nslookup web", text: "Look up a DNS name" },
            { code: "kubectl run t --rm -it --image=busybox -- wget -qO- http://web", text: "One-off test pod" },
            { code: "curl http://worker-1:30080", text: "A request from outside (NodePort)" },
            { code: "curl http://shop.local/blue", text: "A request from outside (Ingress host and path)" },
        ],
    },
    {
        title: "Scheduling",
        icon: "📦",
        rows: [
            { code: "kubectl label node worker-2 disktype=ssd", text: "Label a node (for nodeSelector)" },
            { code: "kubectl taint nodes worker-3 dedicated=batch:NoSchedule", text: "Repel pods without a toleration" },
            { code: "kubectl taint nodes worker-3 dedicated-", text: "Remove that taint" },
            { code: "kubectl cordon worker-1 | uncordon worker-1", text: "Stop or allow new pods on a node" },
            { code: "kubectl drain worker-1 --ignore-daemonsets", text: "Move pods away, for maintenance" },
            { code: "kubectl describe node worker-1", text: "Taints, capacity and what is requested" },
            { code: "kubectl top pods | nodes", text: "CPU and memory use (needs metrics-server)" },
        ],
    },
    {
        title: "Config, access, autoscaling",
        icon: "🔐",
        rows: [
            { code: "kubectl create configmap app --from-literal=KEY=value", text: "ConfigMap" },
            { code: "kubectl create secret generic db --from-literal=password=s3cr3t", text: "Secret" },
            { code: "kubectl get secret db -o jsonpath={.data.password} | base64 -d", text: "Read a Secret value" },
            { code: "kubectl create role r --verb=get,list --resource=pods -n dev", text: "Role" },
            { code: "kubectl create rolebinding b --role=r --serviceaccount=dev:sa -n dev", text: "Give the Role to a service account" },
            { code: "kubectl auth can-i list pods -n dev --as=system:serviceaccount:dev:sa", text: "Test permissions" },
            { code: "kubectl autoscale deployment web --cpu-percent=50 --min=1 --max=5", text: "HorizontalPodAutoscaler" },
            { code: "kubectl create job j --image=busybox -- echo hi", text: "Job" },
            { code: 'kubectl create cronjob c --image=busybox --schedule="*/1 * * * *" -- echo hi', text: "CronJob" },
            { code: "kubectl config set-context --current --namespace=dev", text: "Change the default namespace" },
        ],
    },
];

export const STATUSES: { name: string; text: string }[] = [
    { name: "Pending", text: "Not placed on a node yet (see Events: Insufficient cpu, untolerated taint, no matching node) or still waiting for something." },
    { name: "ContainerCreating", text: "Placed on a node. The image is downloading or a volume is being mounted." },
    { name: "ErrImagePull / ImagePullBackOff", text: "The image cannot be downloaded. Wrong name or tag, or no access." },
    { name: "CreateContainerConfigError", text: "A ConfigMap or Secret that the pod uses is missing, or a key in it is." },
    { name: "Running 0/1", text: "The container runs but fails its readiness probe, so it gets no Service traffic." },
    { name: "CrashLoopBackOff", text: "The container keeps exiting. Read kubectl logs --previous. Waits 10s, 20s, 40s... up to 5 min." },
    { name: "OOMKilled", text: "The container used more memory than its limit (exit code 137)." },
    { name: "Completed", text: "The container finished with success (normal for Jobs)." },
    { name: "Terminating", text: "The pod is being deleted." },
];

export const YAML_SNIPPETS: { title: string; code: string }[] = [
    {
        title: "Deployment with probes and resources",
        code: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web          # must match the template labels
  strategy:
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
        - name: web
          image: nginx:1.27
          ports:
            - containerPort: 80
          resources:
            requests: { cpu: 100m, memory: 64Mi }
            limits: { memory: 128Mi }
          readinessProbe:
            httpGet: { path: /, port: 80 }
          livenessProbe:
            httpGet: { path: /, port: 80 }`,
    },
    {
        title: "Service",
        code: `apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  type: ClusterIP       # NodePort, LoadBalancer
  selector:
    app: web
  ports:
    - port: 80          # the Service port
      targetPort: 80    # the container port`,
    },
    {
        title: "Scheduling rules in a pod spec",
        code: `spec:
  nodeSelector:
    disktype: ssd
  tolerations:
    - key: dedicated
      operator: Equal
      value: batch
      effect: NoSchedule
  affinity:
    podAntiAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        - labelSelector:
            matchLabels: { app: web }
          topologyKey: kubernetes.io/hostname`,
    },
];

export const PRACTICE_IMAGES: string[] = [
    "nginx, httpd, caddy: web servers on port 80. They answer / and nothing else (other paths give 404).",
    "busybox, alpine, ubuntu: no server. They run the command you give them and stop. Without a command they exit at once.",
    "polinux/stress: eats memory. Arguments like --vm-bytes 200M say how much.",
    "javiz/demo-app (any unknown image acts like this): a web app on port 8080 with /, /healthz and /ready. Env vars steer it: START_DELAY (seconds before it listens), WARMUP (seconds of 503 after that), HANG_AFTER (it freezes after this many seconds), REQUIRE (it exits if a listed variable is missing), GREETING (shown in the page).",
    "Tags that contain typo, missing, broken, nonexistent or .99 do not exist in this pretend registry (ImagePullBackOff). Tags with crash exit at once. Tags with unready never become ready.",
];
