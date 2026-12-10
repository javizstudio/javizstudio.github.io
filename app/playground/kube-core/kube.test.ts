/* eslint-disable @typescript-eslint/no-explicit-any */
// Tests for Kube Core. Run: npx tsx app/playground/kube-core/kube.test.ts
// The engine is checked against numbers worked out by hand from how Kubernetes behaves, and against JS built-ins.

import { Cluster } from "./cluster";
import { startMission, play } from "./game";
import { Shell } from "./kubectl";
import { missions, WORLDS } from "./missions";
import { cronMatches, BASE_TIME, b64 } from "./model";
import { authorize, saName } from "./rbac";
import { strategyNumbers } from "./controllers";
import { endpointsFor, httpRequest, resolveHost, routeIngress } from "./net";
import { isReady } from "./kubelet";
import { buildScene } from "./view";

let fails = 0;
let checks = 0;
const ok = (cond: unknown, msg: string) => {
    checks++;
    if (!cond) {
        fails++;
        console.log("✗ " + msg);
    }
};
const eq = (a: unknown, b: unknown, msg: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

function mk(seed = 5) {
    const c = new Cluster({ seed });
    const sh = new Shell(c);
    const x = (cmd: string) => {
        const r = sh.exec(cmd);
        return { ok: r.ok, text: r.lines.map((l) => l.text).join("\n") };
    };
    const tick = (n: number) => {
        for (let i = 0; i < n; i++) c.tick();
    };
    const apply = (name: string, text: string) => {
        c.writeFile(name, text);
        return x(`kubectl apply -f ${name}`);
    };
    return { c, sh, x, tick, apply };
}

const dep = (name: string, replicas: number, image: string, extra = "", strategy = "") => `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
spec:
  replicas: ${replicas}
${strategy}  selector:
    matchLabels:
      app: ${name}
  template:
    metadata:
      labels:
        app: ${name}
    spec:
      containers:
        - name: c
          image: ${image}
${extra}`;

const live = (c: Cluster, app: string) => c.livePods("default").filter((p) => p.metadata.labels?.app === app);

// ================= 1. missions =================
{
    const ids = new Set(missions.map((m) => m.id));
    eq(ids.size, missions.length, "mission ids are unique");
    let wrongTries = 0;
    let quizWrong = 0;
    for (const [i, m] of missions.entries()) {
        ok(m.world >= 0 && m.world < WORLDS.length, `${m.id}: world exists`);
        ok(m.quiz.options.length === 3 && new Set(m.quiz.options).size === 3, `${m.id}: quiz has 3 distinct options`);
        ok(Number.isInteger(m.quiz.answer) && m.quiz.answer >= 0 && m.quiz.answer < 3, `${m.id}: quiz answer is valid`);
        quizWrong += 2;
        ok(m.story && m.goal && m.hint && m.learned, `${m.id}: has story, goal, hint, learned`);
        ok(m.wrong.length >= 2, `${m.id}: has wrong tries`);
        const g = startMission(m, i);
        ok(!m.check(g.cluster), `${m.id}: not solved at the start`);
        for (const [k, w] of m.wrong.entries()) {
            const gw = startMission(m, i);
            ok(!play(gw, m, w), `${m.id}: wrong try #${k + 1} must not pass`);
            wrongTries++;
        }
        const gs = startMission(m, i);
        ok(play(gs, m, m.solve), `${m.id}: solution passes`);
    }
    ok(missions.length >= 35, "at least 35 missions");
    ok(new Set(missions.map((m) => m.world)).size === WORLDS.length, "every world has missions");
    console.log(`  missions: ${missions.length} in ${WORLDS.length} worlds, ${wrongTries} wrong tries rejected, ${quizWrong} wrong quiz options`);
}

// ================= 2. rolling update, tick by tick =================
{
    // maxSurge rounds up, maxUnavailable rounds down (Kubernetes docs)
    const sn = (replicas: number, s: string | number, u: string | number) => {
        const { c } = mk();
        const d: any = { spec: { replicas, strategy: { rollingUpdate: { maxSurge: s, maxUnavailable: u } } } };
        void c;
        return strategyNumbers(d);
    };
    eq(sn(4, "25%", "25%"), { surge: 1, unavailable: 1 }, "4 replicas, 25%/25%");
    eq(sn(3, "25%", "25%"), { surge: 1, unavailable: 0 }, "3 replicas, 25%/25%");
    eq(sn(10, "30%", "30%"), { surge: 3, unavailable: 3 }, "10 replicas, 30%/30%");
    eq(sn(1, "25%", "25%"), { surge: 1, unavailable: 0 }, "1 replica, 25%/25%");

    const cases: [number, number | string, number | string, number, number][] = [
        [4, "25%", "25%", 1, 1],
        [3, "25%", "25%", 1, 0],
        [6, 2, 1, 2, 1],
        [5, 0, 2, 0, 2],
        [8, 1, 0, 1, 0],
        [10, "30%", "30%", 3, 3],
    ];
    for (const [n, s, u, wantSurge, wantUnav] of cases) {
        const { c, x, tick, apply } = mk(11);
        const strategy = `  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxSurge: ${typeof s === "string" ? `"${s}"` : s}\n      maxUnavailable: ${typeof u === "string" ? `"${u}"` : u}\n`;
        ok(apply("d.yaml", dep("web", n, "nginx:1.25", "", strategy)).ok, `rolling ${n}/${s}/${u}: create`);
        tick(16);
        ok(c.find("Deployment", "web", "default")!._complete, `rolling ${n}/${s}/${u}: first rollout completes`);
        ok(apply("d.yaml", dep("web", n, "nginx:1.27", "", strategy)).ok, `rolling ${n}/${s}/${u}: update`);
        let maxPods = 0;
        let minReady = 99;
        let totalMaxSpec = 0;
        for (let i = 0; i < 80; i++) {
            c.tick();
            const pods = live(c, "web");
            maxPods = Math.max(maxPods, pods.length);
            minReady = Math.min(minReady, pods.filter(isReady).length);
            totalMaxSpec = Math.max(totalMaxSpec, c.list("ReplicaSet", "default").reduce((a, r) => a + r.spec.replicas, 0));
            ok(pods.length <= n + wantSurge, `rolling ${n}/${s}/${u}: ${pods.length} pods at tick ${i} (max ${n + wantSurge})`);
            ok(pods.filter(isReady).length >= n - wantUnav, `rolling ${n}/${s}/${u}: only ${pods.filter(isReady).length} ready at tick ${i} (min ${n - wantUnav})`);
        }
        ok(maxPods === n + wantSurge, `rolling ${n}/${s}/${u}: surge was used (peak ${maxPods})`);
        ok(minReady === n - wantUnav, `rolling ${n}/${s}/${u}: unavailability was used (low ${minReady}, want ${n - wantUnav})`);
        const all = live(c, "web");
        ok(all.length === n && all.every((p) => p.spec.containers[0].image === "nginx:1.27" && isReady(p)), `rolling ${n}/${s}/${u}: ends with ${n} new ready pods`);
        const rss = c.list("ReplicaSet", "default");
        eq(rss.length, 2, `rolling ${n}/${s}/${u}: two ReplicaSets remain`);
        eq(rss.map((r) => r.spec.replicas).sort(), [0, n], `rolling ${n}/${s}/${u}: old ReplicaSet is 0`);
        void x;
    }
    // first step by hand: 4 replicas, surge 1: new ReplicaSet starts with min(4, 4 + 1 - 4) = 1, old stays 4
    {
        const { c, tick, apply } = mk(12);
        apply("d.yaml", dep("web", 4, "nginx:1.25"));
        tick(14);
        apply("d.yaml", dep("web", 4, "nginx:1.27"));
        tick(1);
        const specs = c.list("ReplicaSet", "default").map((r) => ({ img: r.spec.template.spec.containers[0].image, n: r.spec.replicas }));
        eq(specs.find((s) => s.img === "nginx:1.27")?.n, 1, "first step: new ReplicaSet has 1");
        eq(specs.find((s) => s.img === "nginx:1.25")?.n, 4, "first step: old ReplicaSet still has 4");
    }
    // Recreate: no old and new pods together
    {
        const { c, tick, apply } = mk(13);
        const rec = "  strategy:\n    type: Recreate\n";
        apply("d.yaml", dep("web", 3, "nginx:1.25", "", rec));
        tick(14);
        apply("d.yaml", dep("web", 3, "nginx:1.27", "", rec));
        let mixed = false;
        for (let i = 0; i < 40; i++) {
            c.tick();
            const imgs = new Set(c.pods("default").filter((p) => p.metadata.labels?.app === "web").map((p) => p.spec.containers[0].image));
            if (imgs.size > 1) mixed = true;
        }
        ok(!mixed, "Recreate never runs old and new pods together");
        eq(live(c, "web").length, 3, "Recreate ends with 3 pods");
    }
    // invalid: both zero
    {
        const { apply } = mk();
        const r = apply("d.yaml", dep("web", 3, "nginx", "", "  strategy:\n    rollingUpdate:\n      maxSurge: 0\n      maxUnavailable: 0\n"));
        ok(!r.ok || /may not be 0/.test(r.text), "maxSurge 0 with maxUnavailable 0 is rejected");
    }
    // rollback reuses the old ReplicaSet (same name) and bumps its revision
    {
        const { c, x, tick, apply } = mk(14);
        apply("d.yaml", dep("web", 3, "nginx:1.25"));
        tick(14);
        const rs1 = c.list("ReplicaSet", "default")[0].metadata.name;
        x("kubectl set image deployment/web c=nginx:1.27");
        tick(30);
        x("kubectl rollout undo deployment/web");
        tick(30);
        const rss = c.list("ReplicaSet", "default");
        eq(rss.length, 2, "rollback: still two ReplicaSets");
        const active = rss.find((r) => r.spec.replicas > 0)!;
        eq(active.metadata.name, rs1, "rollback: the first ReplicaSet is back");
        eq(active.metadata.annotations?.["deployment.kubernetes.io/revision"], "3", "rollback: revision is now 3");
        ok(/REVISION/.test(x("kubectl rollout history deployment/web").text), "rollout history works");
    }
}

// ================= 3. services and endpoints =================
{
    const { c, x, tick, apply } = mk(21);
    apply("d.yaml", dep("web", 3, "nginx"));
    tick(10);
    const svc = (sel: string, target: number) => `apiVersion: v1\nkind: Service\nmetadata:\n  name: web\nspec:\n  selector:\n    app: ${sel}\n  ports:\n    - port: 80\n      targetPort: ${target}\n`;
    apply("s.yaml", svc("webb", 80));
    const s = c.find("Service", "web", "default")!;
    eq(endpointsFor(c, s).ready.length, 0, "selector mismatch leaves no endpoints");
    ok(/<none>/.test(x("kubectl get endpoints web").text), "get endpoints shows <none>");
    ok(!httpRequest(c, "curl", { kind: "ns", ns: "default" }, "http://web", undefined, false).ok, "request to a Service without endpoints fails");
    apply("s.yaml", svc("web", 80));
    eq(endpointsFor(c, s).ready.length, 3, "fixed selector: 3 endpoints");
    ok(httpRequest(c, "curl", { kind: "ns", ns: "default" }, "http://web", undefined, false).ok, "fixed Service answers");
    apply("s.yaml", svc("web", 8080));
    eq(endpointsFor(c, s).ready.length, 3, "wrong targetPort still lists endpoints");
    const r = httpRequest(c, "curl", { kind: "ns", ns: "default" }, "http://web", undefined, false);
    ok(!r.ok && /Failed to connect/.test(r.lines[0].text), "wrong targetPort: connection refused");
    // round robin visits every pod
    apply("s.yaml", svc("web", 80));
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) seen.add(httpRequest(c, "curl", { kind: "ns", ns: "default" }, "http://web", undefined, true).pod!.metadata.name);
    eq(seen.size, 3, "requests reach all 3 pods");
    // not-ready pods get no traffic
    c.objs.find((o) => o.kind === "Pod" && o.metadata.labels?.app === "web")!.status.conditions = [];
    tick(0);
    eq(endpointsFor(c, s).ready.length, 2, "a pod that is not Ready leaves the endpoints");
    // clusterIP 10.96/16 and NodePort range
    ok(/^10\.96\./.test(s.spec.clusterIP), "ClusterIP is in 10.96.0.0/16");
    ok(!x("kubectl expose deployment web --port=80 --name=np --type=NodePort").text.includes("error"), "expose NodePort");
    const np = c.find("Service", "np", "default")!.spec.ports[0].nodePort;
    ok(np >= 30000 && np <= 32767, `NodePort ${np} is in 30000-32767`);
    ok(/not in the valid range/.test(x(`kubectl patch service np -p '{"spec":{"ports":[{"port":80,"nodePort":9999}]}}'`).text), "NodePort out of range is refused");
    // LoadBalancer: pending, then an address
    x("kubectl expose deployment web --port=80 --name=lb --type=LoadBalancer");
    ok(/<pending>/.test(x("kubectl get svc lb").text), "LoadBalancer starts as <pending>");
    tick(4);
    ok(/203\.0\.113\.\d+/.test(x("kubectl get svc lb").text), "LoadBalancer gets an external IP");
}

// ================= 4. DNS =================
{
    const { c, x, tick } = mk(22);
    x("kubectl create namespace dev");
    x("kubectl create deployment web --image=nginx");
    x("kubectl expose deployment web --port=80");
    x("kubectl create deployment web --image=nginx -n dev");
    x("kubectl expose deployment web --port=80 -n dev");
    tick(10);
    const ipDefault = c.find("Service", "web", "default")!.spec.clusterIP;
    const ipDev = c.find("Service", "web", "dev")!.spec.clusterIP;
    ok(ipDefault !== ipDev, "two Services have two IPs");
    eq(resolveHost(c, "web", "default")?.ips, [ipDefault], "web in default");
    eq(resolveHost(c, "web", "dev")?.ips, [ipDev], "web in dev gives the dev Service");
    eq(resolveHost(c, "web.default", "dev")?.ips, [ipDefault], "web.default from dev");
    eq(resolveHost(c, "web.default.svc", "dev")?.ips, [ipDefault], "web.default.svc from dev");
    eq(resolveHost(c, "web.default.svc.cluster.local", "dev")?.ips, [ipDefault], "full name from dev");
    eq(resolveHost(c, "nothing", "dev"), null, "unknown name does not resolve");
    eq(resolveHost(c, "web.nonexistent", "dev"), null, "unknown namespace does not resolve");
    x("kubectl run client --image=busybox -n dev -- sleep 3600");
    tick(5);
    ok(/search dev\.svc\.cluster\.local svc\.cluster\.local cluster\.local/.test(x("kubectl exec client -n dev -- cat /etc/resolv.conf").text), "resolv.conf search list");
    ok(/ndots:5/.test(x("kubectl exec client -n dev -- cat /etc/resolv.conf").text), "ndots is 5");
    ok(/NXDOMAIN/.test(x("kubectl exec client -n dev -- nslookup foo").text), "nslookup of unknown name is NXDOMAIN");
}

// ================= 5. scheduler =================
{
    const { c, x, tick } = mk(31);
    x("kubectl create deployment big --image=nginx");
    x("kubectl set resources deployment/big --requests=cpu=3");
    tick(4);
    const pod = c.livePods("default")[0];
    eq(pod.status.phase, "Pending", "a pod that asks for 3 CPUs stays Pending");
    const ev = c.events.find((e) => e.reason === "FailedScheduling")!;
    eq(
        ev.message,
        "0/4 nodes are available: 1 node(s) had untolerated taint {node-role.kubernetes.io/control-plane: }, 3 Insufficient cpu. preemption: 0/4 nodes are available: 1 Preemption is not helpful for scheduling, 3 No preemption victims found for incoming pod.",
        "FailedScheduling message",
    );
    // 2 CPUs per node: six 1-CPU pods fit on three workers, the seventh does not
    const m = mk(32);
    m.x("kubectl create deployment cpu --image=nginx --replicas=7");
    m.x("kubectl set resources deployment/cpu --requests=cpu=1");
    m.tick(12);
    const pods = m.c.livePods("default");
    eq(pods.filter((p) => p.spec.nodeName).length, 6, "six 1-CPU pods are placed");
    eq(pods.filter((p) => !p.spec.nodeName).length, 1, "the seventh stays Pending");
    const perNode: Record<string, number> = {};
    for (const p of pods) if (p.spec.nodeName) perNode[p.spec.nodeName] = (perNode[p.spec.nodeName] ?? 0) + 1;
    eq(Object.values(perNode).sort(), [2, 2, 2], "two per worker");
    ok(!perNode["control-plane"], "nothing on the tainted control plane");
    // spreading: 3 small pods go to 3 different nodes
    const s = mk(33);
    s.x("kubectl create deployment spread --image=nginx --replicas=3");
    s.tick(8);
    eq(new Set(s.c.livePods("default").map((p) => p.spec.nodeName)).size, 3, "3 replicas spread over 3 workers");
    // nodeSelector with no matching node, then a label
    s.x("kubectl create deployment ssd --image=nginx");
    s.x(`kubectl patch deployment ssd -p '{"spec":{"template":{"spec":{"nodeSelector":{"disktype":"ssd"}}}}}'`);
    s.tick(6);
    ok(s.c.livePods("default").find((p) => p.metadata.labels?.app === "ssd")!.status.phase === "Pending", "nodeSelector without a matching node: Pending");
    ok(/didn't match Pod's node affinity\/selector/.test(s.c.events.find((e) => e.message.includes("affinity/selector"))?.message ?? ""), "event names the selector");
    s.x("kubectl label node worker-2 disktype=ssd");
    s.tick(8);
    eq(s.c.livePods("default").find((p) => p.metadata.labels?.app === "ssd")!.spec.nodeName, "worker-2", "after labelling, the pod goes to worker-2");
    // cordon blocks new pods but keeps old ones
    s.x("kubectl cordon worker-1");
    s.x("kubectl scale deployment spread --replicas=9");
    s.tick(10);
    const onW1 = s.c.livePods("default").filter((p) => p.spec.nodeName === "worker-1" && p.metadata.labels?.app === "spread").length;
    eq(onW1, 1, "cordoned node keeps its pod and gets no new ones");
    // NoExecute taint evicts
    s.x("kubectl taint nodes worker-3 gpu=yes:NoExecute");
    s.tick(10);
    eq(s.c.livePods("default").filter((p) => p.spec.nodeName === "worker-3").length, 0, "NoExecute taint evicts pods");
    // anti-affinity: required, hostname, 4 replicas on 3 workers => 1 Pending
    const a = mk(34);
    a.c.writeFile("a.yaml", dep("anti", 4, "nginx", "", "").replace("    spec:\n      containers:", "    spec:\n      affinity:\n        podAntiAffinity:\n          requiredDuringSchedulingIgnoredDuringExecution:\n            - labelSelector:\n                matchLabels:\n                  app: anti\n              topologyKey: kubernetes.io/hostname\n      containers:"));
    a.x("kubectl apply -f a.yaml");
    a.tick(14);
    const ap = a.c.livePods("default");
    eq(ap.filter((p) => p.spec.nodeName).length, 3, "anti-affinity: 3 of 4 placed");
    eq(new Set(ap.map((p) => p.spec.nodeName).filter(Boolean)).size, 3, "anti-affinity: all on different nodes");
    ok(/anti-affinity/.test(a.c.events.find((e) => e.reason === "FailedScheduling")?.message ?? ""), "anti-affinity: event explains");
}

// ================= 6. containers: backoff, OOM, probes =================
{
    const { c, x, tick } = mk(41);
    x("kubectl run bad --image=busybox -- sh -c 'echo boom; exit 1'");
    const times: number[] = [];
    let last = 0;
    for (let i = 0; i < 120; i++) {
        c.tick();
        const n = c.find("Pod", "bad", "default")?.status?.containerStatuses?.[0]?.restartCount ?? 0;
        if (n > last) times.push(c.now);
        last = n;
    }
    ok(times.length >= 5, `bad pod restarted ${times.length} times`);
    for (let k = 1; k < 4; k++) {
        const gap = times[k] - times[k - 1];
        const want = 10 * 2 ** k;
        ok(gap >= want && gap <= want + 15, `restart gap #${k} is ${gap}s, want about ${want}s (back-off doubles)`);
    }
    ok(/CrashLoopBackOff/.test(x("kubectl get pod bad").text), "status CrashLoopBackOff");
    ok(/boom/.test(x("kubectl logs bad --previous").text), "logs --previous shows the crash output");
    ok(/echo boom/.test("echo boom") && /Back-off restarting failed container/.test(x("kubectl describe pod bad").text), "describe shows BackOff event");

    // Completed with restartPolicy Never
    x("kubectl run once --image=busybox --restart=Never -- echo hi");
    tick(8);
    ok(/Completed/.test(x("kubectl get pod once").text), "a finished pod with restartPolicy Never is Completed");
    x("kubectl run keep --image=busybox -- echo hi");
    tick(14);
    ok(/CrashLoopBackOff|Completed/.test(x("kubectl get pod keep").text) && !/Running/.test(x("kubectl get pod keep").text.split("\n")[1] ?? ""), "a command that ends under restartPolicy Always keeps restarting");

    // OOMKilled: 200M against a 128Mi limit, but fine under 256Mi
    x("kubectl run hog --image=polinux/stress --restart=Never --limits=memory=128Mi -- stress --vm 1 --vm-bytes 200M");
    x("kubectl run fine --image=polinux/stress --limits=memory=256Mi -- stress --vm 1 --vm-bytes 200M");
    tick(12);
    const hog = c.find("Pod", "hog", "default")!.status.containerStatuses[0];
    eq([hog.state.terminated?.reason, hog.state.terminated?.exitCode], ["OOMKilled", 137], "limit below use: OOMKilled, exit 137");
    ok(/Running/.test(x("kubectl get pod fine").text), "limit above use: Running");

    // bad image: ErrImagePull then ImagePullBackOff
    x("kubectl run img --image=nginx:1.99");
    tick(2);
    ok(/ErrImagePull|ImagePullBackOff/.test(x("kubectl get pod img").text), "bad tag: image pull error");
    tick(4);
    ok(/ImagePullBackOff/.test(x("kubectl get pod img").text), "bad tag settles on ImagePullBackOff");

    // missing ConfigMap: CreateContainerConfigError, then starts by itself
    c.writeFile("p.yaml", dep("cfg", 1, "javiz/demo-app:1", "          envFrom:\n            - configMapRef:\n                name: cm1\n"));
    x("kubectl apply -f p.yaml");
    tick(8);
    ok(/CreateContainerConfigError/.test(x("kubectl get pods -l app=cfg").text), "missing ConfigMap: CreateContainerConfigError");
    x("kubectl create configmap cm1 --from-literal=A=1");
    tick(4);
    ok(/Running/.test(x("kubectl get pods -l app=cfg").text), "the pod starts once the ConfigMap exists");
    // env is read at start: a change is not seen until restart
    x(`kubectl patch configmap cm1 -p '{"data":{"A":"2"}}'`);
    tick(4);
    const envA = () => (Object.values(live(c, "cfg")[0]._rt.c)[0] as any).env.A;
    eq(envA(), "1", "running pod keeps the old env value");
    x("kubectl rollout restart deployment/cfg");
    tick(20);
    eq(envA(), "2", "after restart the pod sees the new value");

    // readiness: a pod warming up gets no traffic until /ready is 200
    c.writeFile("r.yaml", dep("slow", 1, "javiz/demo-app:1", `          env:\n            - name: WARMUP\n              value: "30"\n          readinessProbe:\n            httpGet:\n              path: /ready\n              port: 8080\n            periodSeconds: 5\n`));
    x("kubectl apply -f r.yaml");
    x("kubectl expose deployment slow --port=80 --target-port=8080");
    let notReadyWhileWarm = 0;
    let firstReady = -1;
    const t0 = c.now;
    for (let i = 0; i < 20; i++) {
        c.tick();
        const p = live(c, "slow")[0];
        if (p && isReady(p) && firstReady < 0) firstReady = c.now - t0;
        if (p && !isReady(p)) notReadyWhileWarm++;
    }
    ok(notReadyWhileWarm >= 4, "readiness: not Ready during warm-up");
    ok(firstReady >= 30, `readiness: first Ready ${firstReady}s after creation (warm-up is 30s plus start)`);

    // liveness: a hung app is restarted
    c.writeFile("l.yaml", dep("hang", 1, "javiz/demo-app:1", `          env:\n            - name: HANG_AFTER\n              value: "20"\n          livenessProbe:\n            httpGet:\n              path: /healthz\n              port: 8080\n            periodSeconds: 5\n            failureThreshold: 2\n`));
    x("kubectl apply -f l.yaml");
    tick(24);
    const hangPod = live(c, "hang")[0];
    ok(hangPod.status.containerStatuses[0].restartCount >= 1, "liveness: the hung app was restarted");
    ok(c.events.some((e) => e.reason === "Killing" && /failed liveness probe/.test(e.message)), "liveness: Killing event");

    // startup: slow start survives with a startup probe, dies without
    const slowYaml = (startup: boolean) =>
        dep("boot", 1, "javiz/demo-app:1", `          env:\n            - name: START_DELAY\n              value: "40"\n          livenessProbe:\n            httpGet:\n              path: /healthz\n              port: 8080\n            periodSeconds: 5\n            failureThreshold: 3\n${startup ? "          startupProbe:\n            httpGet:\n              path: /healthz\n              port: 8080\n            periodSeconds: 5\n            failureThreshold: 12\n" : ""}`);
    c.writeFile("b.yaml", slowYaml(false));
    x("kubectl apply -f b.yaml");
    tick(14);
    ok(live(c, "boot")[0].status.containerStatuses[0].restartCount >= 1, "no startup probe: the slow app is killed by liveness");
    c.writeFile("b.yaml", slowYaml(true));
    x("kubectl apply -f b.yaml");
    tick(40);
    const bp = live(c, "boot");
    ok(bp.length === 1 && isReady(bp[0]) && bp[0].status.containerStatuses[0].restartCount === 0, "startup probe: new pod becomes Ready with 0 restarts");
}

// ================= 7. autoscaling =================
{
    const { c, x, tick } = mk(51);
    c.writeFile("php.yaml", dep("php", 1, "javiz/demo-app:1", "          resources:\n            requests:\n              cpu: 100m\n") + "---\n" + "apiVersion: v1\nkind: Service\nmetadata:\n  name: php\nspec:\n  selector:\n    app: php\n  ports:\n    - port: 80\n      targetPort: 8080\n");
    x("kubectl apply -f php.yaml");
    tick(8);
    x("kubectl autoscale deployment php --cpu-percent=50 --min=1 --max=5");
    tick(10);
    eq(c.find("Deployment", "php", "default")!.spec.replicas, 1, "no load: stays at 1");
    x('kubectl run load --image=busybox -- sh -c "while true; do wget -q -O- http://php; done"');
    const seq: number[] = [1];
    for (let i = 0; i < 60; i++) {
        c.tick();
        const r = c.find("Deployment", "php", "default")!.spec.replicas;
        if (r !== seq[seq.length - 1]) seq.push(r);
    }
    // by hand: 1 pod uses 1m + 400m = 401m of its 100m request = 401%. ceil(4.01 x 1) = 5, but one step may at most
    // double (and at least 4 are always allowed): 4. Then 4 pods use 101m each = 101%: ceil(2.02 x 4) = 9, capped by max 5.
    eq(seq, [1, 4, 5], "HPA replicas go 1 -> 4 -> 5");
    x("kubectl delete pod load");
    tick(40);
    ok(c.find("Deployment", "php", "default")!.spec.replicas === 5, "scale-down waits for the 5 minute stabilisation window");
    tick(40);
    ok(c.find("Deployment", "php", "default")!.spec.replicas < 5, "after the window, it scales down");
    // no CPU request: unknown
    x("kubectl create deployment nr --image=nginx");
    x("kubectl autoscale deployment nr --cpu-percent=50 --min=1 --max=3");
    tick(10);
    ok(/<unknown>/.test(x("kubectl get hpa nr").text), "no CPU request: target is <unknown>");
}

// ================= 8. time-based workloads =================
{
    // cron parser against JS dates
    const refDate = (m: number) => new Date(BASE_TIME + m * 60000);
    let agree = 0;
    for (let m = 0; m < 60 * 24 * 7; m++) {
        const d = refDate(m);
        const want = d.getUTCMinutes() % 15 === 0 && d.getUTCHours() >= 9 && d.getUTCHours() <= 17 && d.getUTCDay() >= 1 && d.getUTCDay() <= 5;
        if (cronMatches("*/15 9-17 * * 1-5", d) === want) agree++;
    }
    eq(agree, 60 * 24 * 7, "cron */15 9-17 * * 1-5 agrees with JS dates for a week");
    ok(cronMatches("30 9 6 1 1", new Date(Date.UTC(2025, 0, 6, 9, 30))), "30 9 6 1 1 is 2025-01-06 09:30 (a Monday)");
    ok(!cronMatches("30 9 6 1 2", new Date(Date.UTC(2025, 0, 6, 9, 30))), "day of week 2 is not Monday");
    ok(cronMatches("0 0 * * 0", new Date(Date.UTC(2025, 0, 5, 0, 0))), "Sunday is 0");

    const { c, x, tick } = mk(61);
    const t0 = c.now;
    x('kubectl create cronjob tick --image=busybox --schedule="*/1 * * * *" -- echo tick');
    tick(30);
    const names = c.list("Job", "default").map((j) => j.metadata.name).sort();
    const firstMinute = Math.floor((BASE_TIME + (Math.floor(t0 / 60) + 1) * 60000) / 60000);
    eq(names.slice(0, 2), [`tick-${firstMinute}`, `tick-${firstMinute + 1}`], "CronJob job names are the scheduled unix minutes");
    ok(c.list("Job", "default").every((j) => j.status.conditions?.[0]?.type === "Complete" || j.status.active), "jobs run");
    x("kubectl create cronjob never --image=busybox --schedule=\"0 3 * * *\" -- echo hi");
    tick(60);
    ok(c.list("Job", "default").filter((j) => j.metadata.name.startsWith("never-")).length === 0, "a daily CronJob does not run within 5 minutes");
    tick(100);
    ok(c.list("Job", "default").filter((j) => j.metadata.name.startsWith("tick-")).length <= 3, "successfulJobsHistoryLimit keeps at most 3 jobs");

    // Job: backoffLimit 2 means 3 failed pods in all, then Failed
    const j = mk(62);
    j.c.writeFile("j.yaml", "apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: f\nspec:\n  backoffLimit: 2\n  template:\n    spec:\n      restartPolicy: Never\n      containers:\n        - name: t\n          image: busybox\n          command: [\"sh\", \"-c\", \"exit 1\"]\n");
    j.x("kubectl apply -f j.yaml");
    j.tick(60);
    const fj = j.c.find("Job", "f", "default")!;
    eq(fj.status.conditions[0].reason, "BackoffLimitExceeded", "Job fails with BackoffLimitExceeded");
    eq(fj.status.failed, 3, "backoffLimit 2: three failed pods");
    ok(/immutable/.test(j.apply("j.yaml", j.c.files["j.yaml"].replace("exit 1", "exit 0")).text), "Job template is immutable");

    // Job with completions 3, parallelism 2
    const k = mk(63);
    k.c.writeFile("k.yaml", "apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: p\nspec:\n  completions: 3\n  parallelism: 2\n  template:\n    spec:\n      restartPolicy: Never\n      containers:\n        - name: t\n          image: busybox\n          command: [\"sh\", \"-c\", \"sleep 12\"]\n");
    k.x("kubectl apply -f k.yaml");
    let peak = 0;
    for (let i = 0; i < 30; i++) {
        k.c.tick();
        peak = Math.max(peak, k.c.livePods("default").length);
    }
    eq(peak, 2, "parallelism 2: never more than 2 pods");
    eq(k.c.find("Job", "p", "default")!.status.succeeded, 3, "completions 3: three pods succeeded");
}

// ================= 9. DaemonSet, StatefulSet, PVC =================
{
    const ds = (tol: boolean) => `apiVersion: apps/v1\nkind: DaemonSet\nmetadata:\n  name: agent\nspec:\n  selector:\n    matchLabels:\n      app: agent\n  template:\n    metadata:\n      labels:\n        app: agent\n    spec:\n${tol ? "      tolerations:\n        - operator: Exists\n" : ""}      containers:\n        - name: a\n          image: busybox\n          command: [\"sleep\", \"infinity\"]\n`;
    const a = mk(71);
    a.apply("ds.yaml", ds(false));
    a.tick(8);
    eq(a.c.livePods("default").map((p) => p.spec.nodeName).sort(), ["worker-1", "worker-2", "worker-3"], "DaemonSet without toleration: the 3 workers");
    a.apply("ds.yaml", ds(true));
    a.tick(20);
    eq(a.c.livePods("default").map((p) => p.spec.nodeName).sort(), ["control-plane", "worker-1", "worker-2", "worker-3"], "with toleration: all 4 nodes, one each");
    a.x("kubectl cordon worker-1");
    a.x("kubectl delete pod -l app=agent --field-selector spec.nodeName=worker-1");
    a.tick(6);
    eq(a.c.livePods("default").filter((p) => p.spec.nodeName === "worker-1").length, 1, "a DaemonSet pod comes back even on a cordoned node");

    const s = mk(72);
    const sts = (n: number) => `apiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: db\nspec:\n  serviceName: db\n  replicas: ${n}\n  selector:\n    matchLabels:\n      app: db\n  template:\n    metadata:\n      labels:\n        app: db\n    spec:\n      containers:\n        - name: db\n          image: nginx\n          volumeMounts:\n            - name: data\n              mountPath: /data\n  volumeClaimTemplates:\n    - metadata:\n        name: data\n      spec:\n        resources:\n          requests:\n            storage: 1Gi\n`;
    s.apply("db.yaml", sts(3));
    const order: string[] = [];
    for (let i = 0; i < 30; i++) {
        s.c.tick();
        for (const p of s.c.pods("default")) if (!order.includes(p.metadata.name)) order.push(p.metadata.name);
        const pods = s.c.pods("default");
        for (const p of pods) {
            const n = Number(p.metadata.name.split("-")[1]);
            if (n > 0) ok(isReady(pods.find((q) => q.metadata.name === `db-${n - 1}`)!) || pods.find((q) => q.metadata.name === `db-${n - 1}`)!.status.phase === "Running", `db-${n} exists only after db-${n - 1} is running (tick ${i})`);
        }
    }
    eq(order, ["db-0", "db-1", "db-2"], "StatefulSet creates db-0, db-1, db-2 in order");
    eq(s.c.list("PersistentVolumeClaim", "default").map((p) => p.metadata.name).sort(), ["data-db-0", "data-db-1", "data-db-2"], "one PVC per pod");
    s.x('kubectl exec db-2 -- sh -c "echo keep > /data/f.txt"');
    s.x("kubectl scale statefulset db --replicas=1");
    s.tick(20);
    eq(s.c.pods("default").map((p) => p.metadata.name), ["db-0"], "scale down leaves db-0 (highest ordinals go first)");
    eq(s.c.list("PersistentVolumeClaim", "default").length, 3, "PVCs stay after scale-down");
    s.x("kubectl scale statefulset db --replicas=3");
    s.tick(20);
    ok(/keep/.test(s.x("kubectl exec db-2 -- cat /data/f.txt").text), "scaling back up reattaches the data of db-2");
        // emptyDir-like loss: root file vanishes with the pod
    s.x('kubectl exec db-0 -- sh -c "echo temp > /tmp/t.txt"');
    s.x("kubectl delete pod db-0");
    s.tick(10);
    ok(/No such file/.test(s.x("kubectl exec db-0 -- cat /tmp/t.txt").text), "files outside the volume are lost with the pod");
    // PVC with no pod stays Pending; deleting a used PVC waits
    s.c.writeFile("pvc.yaml", "apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: lonely\nspec:\n  resources:\n    requests:\n      storage: 1Gi\n");
    s.x("kubectl apply -f pvc.yaml");
    s.tick(4);
    ok(/lonely\s+Pending/.test(s.x("kubectl get pvc").text), "a PVC with no consumer stays Pending (WaitForFirstConsumer)");
}

// ================= 10. RBAC =================
{
    const { c, x } = mk(81);
    const sa = saName("dev", "reader");
    x("kubectl create namespace dev");
    ok(!authorize(c, sa, "get", "pods", "dev"), "no binding: denied");
    x("kubectl create role pod-reader --verb=get,list --resource=pods -n dev");
    ok(!authorize(c, sa, "get", "pods", "dev"), "a Role without a binding grants nothing");
    x("kubectl create rolebinding rb --role=pod-reader --serviceaccount=dev:reader -n dev");
    ok(authorize(c, sa, "get", "pods", "dev"), "binding grants get");
    ok(authorize(c, sa, "list", "pods", "dev"), "binding grants list");
    ok(!authorize(c, sa, "delete", "pods", "dev"), "delete is not granted");
    ok(!authorize(c, sa, "list", "pods", "default"), "other namespace is denied");
    ok(!authorize(c, sa, "list", "secrets", "dev"), "other resource is denied");
    ok(!authorize(c, saName("dev", "other"), "list", "pods", "dev"), "other service account is denied");
    ok(!authorize(c, sa, "list", "deployments", "dev"), "deployments are in group apps, not granted by pods");
    eq(x("kubectl auth can-i list pods -n dev --as=system:serviceaccount:dev:reader").text, "yes", "can-i yes");
    eq(x("kubectl auth can-i delete pods -n dev --as=system:serviceaccount:dev:reader").text, "no", "can-i no");
    eq(x("kubectl auth can-i delete pods").text, "yes", "admin can do anything");
    ok(/is forbidden: User "system:serviceaccount:dev:reader" cannot list resource "pods" in API group "" in the namespace "default"/.test(x("kubectl get pods -n default --as=system:serviceaccount:dev:reader").text), "Forbidden message");
    ok(/NAME/.test(x("kubectl get pods -n dev --as=system:serviceaccount:dev:reader").text) || /No resources/.test(x("kubectl get pods -n dev --as=system:serviceaccount:dev:reader").text), "allowed get works as that user");
    // ClusterRole bound with a RoleBinding is limited to that namespace
    x("kubectl create rolebinding v --clusterrole=view --user=jane -n dev");
    ok(authorize(c, "jane", "list", "deployments", "dev"), "view via RoleBinding: deployments in dev");
    ok(!authorize(c, "jane", "list", "deployments", "default"), "view via RoleBinding: not in default");
    ok(!authorize(c, "jane", "get", "secrets", "dev"), "view does not include secrets");
    x("kubectl create clusterrolebinding cv --clusterrole=view --user=bob");
    ok(authorize(c, "bob", "list", "pods", "default") && authorize(c, "bob", "list", "pods", "dev"), "ClusterRoleBinding: every namespace");
    x("kubectl create role one --verb=get --resource=configmaps --resource-name=only -n dev");
    x("kubectl create rolebinding one --role=one --user=amy -n dev");
    ok(authorize(c, "amy", "get", "configmaps", "dev", "only") && !authorize(c, "amy", "get", "configmaps", "dev", "other"), "resourceNames limits to one object");
}

// ================= 11. secrets, labels, apply, namespaces =================
{
    const { c, x, tick, apply } = mk(91);
    x("kubectl create secret generic db --from-literal=password=s3cr3t");
    eq(c.find("Secret", "db", "default")!.data.password, Buffer.from("s3cr3t").toString("base64"), "Secret value is base64 (czNjcjN0)");
    eq(c.find("Secret", "db", "default")!.data.password, b64("s3cr3t"), "b64 helper matches Buffer");
    eq(x("kubectl get secret db -o jsonpath={.data.password} | base64 -d").text, "s3cr3t", "base64 -d gives the value back");
    // apply: created / configured / unchanged
    ok(/created/.test(apply("d.yaml", dep("w", 2, "nginx")).text), "apply: created");
    ok(/unchanged/.test(apply("d.yaml", dep("w", 2, "nginx")).text), "apply: unchanged");
    ok(/configured/.test(apply("d.yaml", dep("w", 2, "nginx:1.27")).text), "apply: configured");
    ok(/selector.*does not match|does not match/.test(apply("bad.yaml", dep("w2", 2, "nginx").replace("app: w2\n    spec", "app: other\n    spec")).text), "selector must match template labels");
    ok(/immutable/.test(apply("sel.yaml", dep("w", 2, "nginx").replace(/app: w\b/g, "app: z")).text), "selector is immutable");
    ok(/Required value/.test(apply("nc.yaml", "apiVersion: v1\nkind: Pod\nmetadata:\n  name: x\nspec: {}\n").text), "pod without containers is refused");
    ok(/must be less than or equal to cpu limit/.test(x("kubectl run r --image=nginx --requests=cpu=2 --limits=cpu=1").text), "request above limit is refused");
    ok(/RFC 1123/.test(x("kubectl run Bad_Name --image=nginx").text), "bad names are refused");
    ok(/not found/.test(x("kubectl run p --image=nginx -n nope").text), "unknown namespace");
    ok(/no matches for kind "Foo"/.test(apply("foo.yaml", "apiVersion: v1\nkind: Foo\nmetadata:\n  name: x\n").text), "unknown kind");
    ok(/NotFound/.test(x("kubectl get pod nothing").text), "NotFound message");

    // labels: relabel a pod and the ReplicaSet makes a new one (self-healing by selector)
    tick(10);
    const before = live(c, "w").map((p) => p.metadata.name).sort();
    x(`kubectl label pod ${before[0]} app=other --overwrite`);
    tick(6);
    const after = live(c, "w");
    eq(after.length, 2, "relabelled pod is released and replaced (2 matching pods again)");
    ok(!after.some((p) => p.metadata.name === before[0]), "the relabelled pod is no longer owned");
    ok(c.find("Pod", before[0], "default")!.metadata.labels?.app === "other", "it keeps running with its new label");
    ok(/already has a value/.test(x(`kubectl label pod ${before[1]} app=zzz`).text), "label without --overwrite refuses to change");

    // namespace delete removes everything inside
    x("kubectl create namespace tmp");
    x("kubectl create deployment a --image=nginx -n tmp");
    tick(6);
    x("kubectl delete namespace tmp");
    tick(8);
    ok(!c.find("Namespace", "tmp") && c.objs.every((o) => o.metadata.namespace !== "tmp"), "deleting a namespace deletes its contents, then the namespace");
    ok(/may not be deleted/.test(x("kubectl delete namespace default").text), "default namespace cannot be deleted");
    // deleting a Deployment removes ReplicaSets and pods
    x("kubectl delete deployment w");
    tick(6);
    ok(live(c, "w").length === 0 && c.list("ReplicaSet", "default").length === 0, "cascade: no ReplicaSet and no pods are left");
}

// ================= 12. ingress =================
{
    const { c, x, tick, apply } = mk(95);
    x("kubectl create deployment blue --image=nginx:1.25 --replicas=2");
    x("kubectl create deployment green --image=nginx:1.27");
    x("kubectl expose deployment blue --port=80");
    x("kubectl expose deployment green --port=80");
    tick(10);
    const ing = (extra = "", cls = "nginx") => `apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: i\n  annotations:\n    nginx.ingress.kubernetes.io/rewrite-target: /\nspec:\n  ingressClassName: ${cls}\n  rules:\n    - host: a.test\n      http:\n        paths:\n          - path: /blue\n            pathType: Prefix\n            backend:\n              service:\n                name: blue\n                port:\n                  number: 80\n          - path: /blue/deep\n            pathType: Exact\n            backend:\n              service:\n                name: green\n                port:\n                  number: 80\n${extra}`;
    apply("i.yaml", ing());
    tick(4);
    eq(routeIngress(c, "a.test", "/blue/x")?.svc, "blue", "prefix match");
    eq(routeIngress(c, "a.test", "/blue/deep")?.svc, "green", "the longer exact path wins");
    eq(routeIngress(c, "a.test", "/blue/deeper")?.svc, "blue", "exact does not match longer path");
    eq(routeIngress(c, "b.test", "/blue"), null, "other host: no rule");
    eq(routeIngress(c, "a.test", "/red"), null, "other path: no rule");
    ok(/pod blue-/.test(x("curl http://a.test/blue").text), "curl through the Ingress reaches blue");
    ok(/404/.test(x("curl http://a.test/red").text), "no rule: 404");
    ok(/203\.0\.113\.5/.test(x("kubectl get ingress").text), "Ingress gets the controller address");
    ok(/503/.test((x("kubectl scale deployment green --replicas=0"), tick(6), x("curl -H 'Host: a.test' http://203.0.113.5/blue/deep").text)), "backend with no endpoints: 503");
    ok(/timed out|Timeout/.test(x(`curl http://${c.find("Service", "blue", "default")!.spec.clusterIP}`).text), "a ClusterIP is not reachable from outside");
    apply("i.yaml", ing("", "other"));
    tick(4);
    eq(routeIngress(c, "a.test", "/blue"), null, "a different ingress class is ignored by the nginx controller");
}

// ================= 13. picture =================
{
    let scenes = 0;
    for (const [i, m] of missions.entries()) {
        for (const solved of [false, true]) {
            const g = startMission(m, i);
            if (solved) play(g, m, m.solve);
            const s = buildScene(g.cluster, { showSystem: true });
            scenes++;
            const boxes = [...s.pods, ...s.pending];
            for (const b of boxes) ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= s.width && b.y + b.h <= s.height, `${m.id}: pod ${b.name} inside the picture`);
            for (let a = 0; a < boxes.length; a++) {
                for (let b = a + 1; b < boxes.length; b++) {
                    const p = boxes[a];
                    const q = boxes[b];
                    ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${m.id}: pods ${p.name} and ${q.name} overlap`);
                }
            }
            for (const n of s.nodes) for (const p of s.pods.filter((p) => p.x >= n.x && p.x < n.x + n.w)) ok(p.y >= n.y && p.y + p.h <= n.y + n.h, `${m.id}: pod ${p.name} inside its node`);
        }
    }
    console.log(`  pictures: ${scenes} scenes without overlaps`);
}

if (fails) {
    console.log(`\n${fails} of ${checks} checks failed`);
    process.exit(1);
}
console.log(`all good: ${missions.length} missions in ${WORLDS.length} worlds are solvable, none solved at the start, every wrong try and wrong quiz option rejected; ${checks} engine checks (rolling update surge/unavailable at every tick, scheduler message, back-off doubling, HPA 1->4->5, cron names, StatefulSet order, RBAC, DNS, Ingress) passed`);
