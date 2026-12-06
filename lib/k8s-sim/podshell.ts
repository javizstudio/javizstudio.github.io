/* eslint-disable @typescript-eslint/no-explicit-any */
// The commands you can run inside a pod with `kubectl exec <pod> -- ...`.
// Files live where Kubernetes would keep them: the container layer, an emptyDir, or a volume.

import type { Cluster } from "./cluster";
import { curl } from "./http";
import type { Obj } from "./model";
import { storeFor } from "./volumes";
import { ACCOUNT, podCredentials, s3 } from "./aws";

type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });

export type ExecInfo = { pod: string; podUid: string; wrote: string[]; read?: string; readOk?: boolean; storage?: string; http?: any; aws?: any };

/** Split a shell line into words, keeping quoted text together and > / >> as their own words. */
function words(line: string): string[] {
    const outW: string[] = [];
    let cur = "";
    let has = false;
    let q = "";
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) {
            if (ch === q) q = "";
            else cur += ch;
        } else if (ch === '"' || ch === "'") {
            q = ch;
            has = true;
        } else if (/\s/.test(ch)) {
            if (has) outW.push(cur);
            cur = "";
            has = false;
        } else if (ch === ">") {
            if (has) outW.push(cur);
            cur = "";
            has = false;
            if (line[i + 1] === ">") {
                outW.push(">>");
                i++;
            } else outW.push(">");
        } else {
            cur += ch;
            has = true;
        }
    }
    if (has) outW.push(cur);
    return outW;
}

function env(c: Cluster, pod: Obj): Record<string, string> {
    const ctr = pod.spec.containers[0];
    const e: Record<string, string> = { HOSTNAME: pod.metadata.name, KUBERNETES_SERVICE_HOST: "172.20.0.1", KUBERNETES_SERVICE_PORT: "443", PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" };
    for (const f of ctr.envFrom ?? []) {
        const src = f.configMapRef ? c.get("ConfigMap", pod.metadata.namespace, f.configMapRef.name) : f.secretRef ? c.get("Secret", pod.metadata.namespace, f.secretRef.name) : undefined;
        for (const [k, v] of Object.entries(src?.data ?? {})) e[k] = f.secretRef ? atob(String(v)) : String(v);
    }
    for (const x of ctr.env ?? []) e[x.name] = x.value ?? "";
    return e;
}

/** Run one command (argv) inside the pod. */
export function podExec(c: Cluster, pod: Obj, argv: string[], ns: string): { lines: Line[]; info: ExecInfo } {
    const info: ExecInfo = { pod: pod.metadata.name, podUid: pod.metadata.uid, wrote: [] };
    const lines: Line[] = [];
    const script = (argv[0] === "sh" || argv[0] === "/bin/sh" || argv[0] === "bash") && argv[1] === "-c" ? argv.slice(2).join(" ") : null;
    if ((argv[0] === "sh" || argv[0] === "bash") && script === null) {
        return { lines: [err("Interactive shells aren't available here. Run one command at a time, e.g.: kubectl exec <pod> -- sh -c \"echo hi > /data/a.txt\"")], info };
    }
    const commands = script !== null ? script.split(/;|&&/).map((x) => words(x.trim())).filter((x) => x.length) : [argv];
    for (const cmd of commands) {
        const ok = runOne(c, pod, cmd, ns, lines, info);
        if (!ok) break;
    }
    return { lines, info };
}

function runOne(c: Cluster, pod: Obj, cmd: string[], ns: string, lines: Line[], info: ExecInfo): boolean {
    const redirect = cmd.findIndex((w) => w === ">" || w === ">>");
    const target = redirect >= 0 ? cmd[redirect + 1] : undefined;
    const args = redirect >= 0 ? cmd.slice(0, redirect) : cmd;
    const [name, ...rest] = args;
    let output: string[] = [];
    switch (name) {
        case "echo":
            output = [rest.join(" ")];
            break;
        case "cat": {
            for (const path of rest) {
                const s = storeFor(c, pod, path);
                info.read = path;
                info.storage = s.kind;
                const text = s.files[s.key];
                info.readOk = text !== undefined;
                if (text === undefined) {
                    lines.push(err(`cat: can't open '${path}': No such file or directory`));
                    return false;
                }
                output.push(...text.replace(/\n$/, "").split("\n"));
            }
            break;
        }
        case "ls": {
            const path = (rest.find((x) => !x.startsWith("-")) ?? "/").replace(/\/$/, "") || "/";
            const s = storeFor(c, pod, path + "/x");
            const prefix = s.kind === "container" ? path + "/" : s.key.replace(/x$/, "");
            const names = Object.keys(s.files)
                .filter((k) => k.startsWith(prefix))
                .map((k) => k.slice(prefix.length).split("/")[0]);
            output = [...new Set(names)].sort();
            break;
        }
        case "rm": {
            for (const path of rest.filter((x) => !x.startsWith("-"))) {
                const s = storeFor(c, pod, path);
                if (s.readOnly) return void lines.push(err(`rm: can't remove '${path}': Read-only file system`)), false;
                delete s.files[s.key];
            }
            break;
        }
        case "touch":
            for (const path of rest) {
                const s = storeFor(c, pod, path);
                if (s.readOnly) return void lines.push(err(`touch: ${path}: Read-only file system`)), false;
                s.files[s.key] = s.files[s.key] ?? "";
                info.wrote.push(path);
            }
            break;
        case "mkdir":
        case "sleep":
        case "true":
            break;
        case "exit":
            return false;
        case "hostname":
            output = [pod.metadata.name];
            break;
        case "whoami":
            output = ["root"];
            break;
        case "date":
            output = [new Date(Date.UTC(2025, 0, 6, 9, 0, 0) + c.now * 1000).toUTCString()];
            break;
        case "env":
        case "printenv": {
            const e = env(c, pod);
            output = rest.length ? rest.map((k) => e[k] ?? "") : Object.entries(e).map(([k, v]) => `${k}=${v}`);
            break;
        }
        case "df": {
            const mounts = (pod.spec.containers[0].volumeMounts ?? []).map((m: any) => {
                const vol = (pod.spec.volumes ?? []).find((v: any) => v.name === m.name);
                const size = vol?.persistentVolumeClaim ? c.get("PersistentVolumeClaim", pod.metadata.namespace, vol.persistentVolumeClaim.claimName)?.spec.resources.requests.storage ?? "?" : "-";
                return `/dev/nvme1n1   ${String(size).padEnd(6)} 24K   ${m.mountPath}`;
            });
            output = ["Filesystem     Size   Used  Mounted on", "overlay        20G    4.1G  /", ...mounts];
            break;
        }
        case "aws": {
            const creds = podCredentials(c, pod);
            if ("error" in creds) {
                lines.push(err(creds.error));
                info.aws = { ok: false, noCreds: true };
                return false;
            }
            const [svc, ...more] = rest;
            if (svc === "sts" && more[0] === "get-caller-identity") {
                output = JSON.stringify({ UserId: `AROAEXAMPLEPOD:${creds.arn.split("/").pop()}`, Account: ACCOUNT, Arn: creds.arn }, null, 4).split("\n");
                info.aws = { ok: true, role: creds.role };
                break;
            }
            if (svc !== "s3") {
                lines.push(err("aws: inside a pod this practice CLI supports: aws sts get-caller-identity, aws s3 ls"));
                return false;
            }
            const r = s3(c, creds.role, creds.arn, more);
            info.aws = { ok: r.ok, role: creds.role, ...(r.extra?.s3 ?? {}) };
            for (const l of r.lines) if (l.text) lines.push(l.kind === "err" ? err(l.text) : out(l.text));
            return r.ok;
        }
        case "curl":
        case "wget": {
            const r = curl(c, name === "wget" ? rest.filter((x) => !x.startsWith("-")) : rest, { inCluster: true, ns, from: pod });
            info.http = r.http;
            lines.push(...r.lines);
            return r.http.status > 0;
        }
        default:
            lines.push(err(`sh: ${name}: not found (this practice shell has: echo, cat, ls, rm, touch, env, df, hostname, date, curl, aws)`));
            return false;
    }
    if (target) {
        const s = storeFor(c, pod, target);
        if (s.readOnly) {
            lines.push(err(`sh: can't create ${target}: Read-only file system`));
            return false;
        }
        const text = output.join("\n") + "\n";
        s.files[s.key] = cmd[redirect] === ">>" ? (s.files[s.key] ?? "") + text : text;
        info.wrote.push(target);
        info.storage = s.kind;
        c.memo.writes = { ...(c.memo.writes ?? {}), [target]: { pod: pod.metadata.name, podUid: pod.metadata.uid, storage: s.kind, at: c.now } };
    } else lines.push(...output.map(out));
    return true;
}
