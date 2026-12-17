# k8s-sim: an offline Kubernetes (EKS) simulator

Runs fully in the browser (or Node). No server or network calls, so it works on GitHub Pages.
It is a teaching model, not real Kubernetes, but it follows the real control loops closely.

## What's inside

| File | What it does |
| --- | --- |
| `cluster.ts` | Object store, defaults and validation (like the API server), events, simulated clock (`tick()` = 5 s) |
| `controllers.ts` | Deployment (rolling updates, history), ReplicaSet, DaemonSet, scheduler (requests, taints, nodeSelector, priority preemption), kubelet (image pulls, crash loops), node group, HPA, Service/ALB controllers, garbage collection |
| `karpenter.ts` | NodePool / EC2NodeClass / NodeClaim, cheapest-fit provisioning, spot, limits, consolidation |
| `rbac.ts` | Roles, ClusterRoles, bindings, `--as` users, groups and service accounts |
| `helm.ts` | Repos, a small Go-template engine, built-in charts, releases, upgrade, rollback, history |
| `kubectl.ts` | `get/describe/create/apply/delete/scale/set/rollout/expose/logs/exec/label/patch/auth/config/drain…` |
| `http.ts` | `curl`: follows LB / Ingress → Service → pod, with real-looking failures (404, 503, refused) |
| `yaml.ts` | YAML reader/writer for manifests |
| `shell.ts` | The terminal: quotes, pipes (`grep`, `wc`, `head`, `tail`), `> file`, `ls`, `cat`, `traffic` |
| `registry.ts` | Which images exist (and how they behave) and EC2 instance types with prices |
| `apps.ts` | How demo apps answer HTTP and probes: warm-up time, freezing, memory use |
| `volumes.ts` | StorageClasses, PVCs, EBS PersistentVolumes (zones, WaitForFirstConsumer, Multi-Attach), files inside pods |
| `workloads.ts` | StatefulSets, Jobs, CronJobs, and how a busybox command runs over time |
| `podshell.ts` | Commands inside a pod for `kubectl exec`: `echo >`, `cat`, `ls`, `env`, `df`, `curl` |
| `eksctl.ts` | Node groups, EKS add-ons, cluster and node group upgrades |
| `aws.ts` | IAM profiles, EKS access entries and policies, Pod Identity, S3, versions and upgrade insights, the `aws` command |
| `topology.ts` | Node affinity, topology spread constraints (with minDomains), pod anti-affinity |
| `network.ts` | NetworkPolicy, enforced once the VPC CNI has `enableNetworkPolicy` on |

## Using it

```ts
import { Cluster, Shell } from "@/lib/k8s-sim";

const cluster = new Cluster();          // a 2-node EKS cluster with kube-system already running
const shell = new Shell(cluster);
shell.exec("kubectl create deployment web --image=nginx --replicas=3");
cluster.tick();                          // advance 5 simulated seconds (the UI does this every second)
shell.exec("kubectl get pods").lines;    // [{ kind: "out", text: "NAME  READY ..." }, ...]
```

## Adding a lesson

Missions live in `app/playground/eks-captain/missions.ts`. Each one has:

- `story`, `goal`, `hint`, `learned`, `quiz`: the text the player sees.
- `check(cluster, lastCommand)`: returns true when the goal is met. It runs after every command and every tick.
- `files` (optional): YAML files placed in the Files tab when the mission starts.
- `solve`: the commands that complete it. The test plays them, and "jump to world" uses them to rebuild the cluster.

Add the mission, then run `npm run test:k8s`. The test plays every mission from a fresh cluster
with several random seeds and fails if any goal can't be reached.

To teach something the engine doesn't model yet: add the kind to `KINDS` in `model.ts`, defaults and
validation in `Cluster.admit`, a controller in `controllers.ts`, and a printer in `kubectl.ts`.
New images go in `registry.ts`, new charts in `helm.ts`.

## Incident mode

`app/playground/eks-captain/incidents.ts` holds the incidents: a pager `alert` (symptoms only), `breakSteps`
that break a working production setup (`SETUP`), a `fixed(cluster)` check, a paid `hint`, the `cause`
shown afterwards, and `solve` steps. `npm run test:k8s` checks that every incident starts broken,
stays broken on its own, and is fixed by its solve steps.
