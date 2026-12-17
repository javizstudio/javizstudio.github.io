// Quick checks of the simulation engine. Run with: npm run test:k8s
import { Cluster, Shell, parseYaml, stringifyYaml } from "./index";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
    console.log(`${ok ? "✓" : "✗"} ${name}${ok || !detail ? "" : `\n    ${detail}`}`);
    if (!ok) failures++;
}
const settle = (c: Cluster, n = 20) => {
    for (let i = 0; i < n; i++) c.tick();
};
const text = (r: { lines: { text: string }[] }) => r.lines.map((l) => l.text).join("\n");

// --- YAML ---
const doc = parseYaml("a: 1\nlist:\n- x: [1, 'two']\n  y: |\n    hi\n    there\n---\nb: true\n");
check("yaml: multi-doc, flow lists, block text", JSON.stringify(doc) === JSON.stringify([{ a: 1, list: [{ x: [1, "two"], y: "hi\nthere\n" }] }, { b: true }]), JSON.stringify(doc));
check("yaml: round trip", JSON.stringify(parseYaml(stringifyYaml(doc[0]))[0]) === JSON.stringify(doc[0]));

// --- a fresh EKS cluster ---
const c = new Cluster({ seed: 42 });
const sh = new Shell(c);
check("fresh cluster has 2 Ready nodes", c.list("Node").length === 2 && /Ready/.test(text(sh.exec("kubectl get nodes"))));
check("kube-system pods are running", c.list("Pod", "kube-system").every((p) => p.status.phase === "Running"));
check("empty default namespace explains itself", /kube-system/.test(text(sh.exec("k get pods"))));

// --- rolling update, bad image, rollback ---
sh.exec("k create deployment web --image=nginx --replicas=3");
settle(c);
sh.exec("k set image deployment web nginx=nginx:1.99");
settle(c);
const pods = c.list("Pod", "default");
check("bad image: old pods keep running", pods.filter((p) => p.status.phase === "Running" && p.spec.containers[0].image === "nginx").length === 3);
check("bad image: new pod in ImagePullBackOff", pods.some((p) => p.status.reason === "ImagePullBackOff"));
sh.exec("k rollout undo deployment web");
settle(c);
check("rollback restores healthy pods", c.list("Pod", "default").length === 3 && c.list("Pod", "default").every((p) => p.status.phase === "Running" && p.spec.containers[0].image === "nginx"));

// --- scheduling ---
sh.exec("k set resources deployment web --requests=cpu=500m");
sh.exec("k scale deployment web --replicas=10");
settle(c);
check("pods beyond node capacity are Pending", c.list("Pod", "default").some((p) => !p.spec.nodeName));
check("describe shows Insufficient cpu", /Insufficient cpu/.test(text(sh.exec(`k describe pod ${c.list("Pod", "default").find((p) => !p.spec.nodeName)!.metadata.name}`))));

// --- YAML apply ---
c.writeFile("cm.yaml", "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: settings\ndata:\n  COLOR: blue\n");
check("apply creates", /created/.test(text(sh.exec("k apply -f cm.yaml"))));
check("apply again is unchanged", /unchanged/.test(text(sh.exec("k apply -f cm.yaml"))));
c.writeFile("bad.yaml", "kind: Pod\n  name: x\n");
check("bad YAML gives a parse error", /error parsing bad.yaml/.test(text(sh.exec("k apply -f bad.yaml"))));

// --- RBAC ---
sh.exec("k create role reader --verb=get,list --resource=pods");
sh.exec("k create rolebinding jane --role=reader --user=jane");
check("jane can list pods in default", sh.exec("k get pods --as=jane").ok);
check("jane cannot delete pods", /Forbidden/.test(text(sh.exec("k delete pod x --as=jane"))));
check("jane cannot read kube-system", /Forbidden/.test(text(sh.exec("k get pods -n kube-system --as=jane"))));

// --- Helm ---
sh.exec("helm repo add captain https://javizstudio.github.io/helm-charts");
sh.exec("helm install blog captain/webapp");
sh.exec("helm upgrade blog captain/webapp --set replicaCount=4");
settle(c);
check("helm upgrade changes replicas", c.get("Deployment", "default", "blog")?.spec.replicas === 4);
sh.exec("helm rollback blog 1");
settle(c);
check("helm rollback restores and adds revision 3", c.get("Deployment", "default", "blog")?.spec.replicas === 2 && c.releases[0].revisions.length === 3);

// --- shell ---
check("pipes work", text(sh.exec("k get pods -A | grep coredns | wc")) === "2");
check("redirect writes a file", (sh.exec("k get deploy web -o yaml > web.yaml"), /kind: Deployment/.test(c.files["web.yaml"])));

console.log(failures ? `\n${failures} check(s) failed` : "\nAll engine checks passed");
process.exit(failures ? 1 : 0);
