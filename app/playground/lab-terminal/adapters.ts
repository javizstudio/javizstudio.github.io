// Lab Terminal: connects each lab's engine and missions to the text game (see session.ts). No React here.

import { HELP as AWS_HELP, REGIONS, type AwsAccount, type ExecResult as AwsExec } from "@/lib/aws-sim";
import { HELP as DOCKER_HELP, type DockerHost, type ExecResult as DockerExec } from "@/lib/docker-sim";
import { HELP as K8S_HELP, type Cluster, type ExecResult as K8sExec } from "@/lib/k8s-sim";
import { accountAt, prepareMission as prepareAws } from "../aws-captain/game";
import * as aws from "../aws-captain/missions";
import { questions } from "../aws-captain/questions";
import { hostAt, prepareMission as prepareDocker } from "../docker-captain/game";
import * as docker from "../docker-captain/missions";
import { clusterAt, prepareMission as prepareEks } from "../eks-captain/game";
import * as eks from "../eks-captain/missions";
import { COMMANDS as REDIS_COMMANDS, Redis } from "../redis-lab/engine";
import * as redis from "../redis-lab/missions";
import { COMMANDS as KAFKA_COMMANDS, Kafka } from "../kafka-lab/engine";
import * as kafka from "../kafka-lab/missions";
import { COMMANDS as SPRING_COMMANDS, Spring } from "../spring-integration/engine";
import { GIT_COMMANDS, Git } from "../git-lab/engine";
import * as git from "../git-lab/missions";
import * as spring from "../spring-integration/missions";
import type { CmdMission } from "../components/CommandCourse";
import type { Adapter, Runtime, SolveAction } from "./session";

type EngineLine = { kind: "cmd" | "out" | "err" | "info"; text: string };

/** Resolve the k-th step of a mission's solution against the running lab */
function solveAt<E>(steps: readonly unknown[], k: number, engine: E): SolveAction | undefined {
    const st = steps[k];
    if (st === undefined) return undefined;
    if (typeof st === "object" && st !== null && "waitFor" in st) return { kind: "wait", until: () => (st as { waitFor: (e: E) => boolean }).waitFor(engine) };
    const r = typeof st === "function" ? (st as (e: E) => unknown)(engine) : st;
    return typeof r === "string" ? { kind: "cmd", text: r } : { kind: "none" };
}

// ---------- Docker Captain ----------
function dockerRuntime(index: number): Runtime {
    const { host: h, shell } = hostAt(index);
    let last: DockerExec | undefined;
    const m = (i: number) => docker.missions[i];
    return {
        start(i) {
            last = undefined;
            const before = new Set(Object.keys(h.files));
            prepareDocker(h, m(i));
            const added = Object.keys(h.files).filter((f) => !before.has(f));
            return added.length ? [`📄 New in your project folder: ${added.join(", ")} (cat <file> to read it, edit <file> to change it)`] : [];
        },
        exec(line) {
            const r = shell.exec(line);
            last = r;
            return { lines: r.lines, clear: r.clear, file: r.file };
        },
        tick: () => h.tick(),
        done: (i) => m(i).check(h, last),
        hint: (i) => (typeof m(i).hint === "function" ? (m(i).hint as (x: DockerHost) => string)(h) : (m(i).hint as string)),
        fix: (i) => {
            const f = m(i).fix;
            return f ? { label: f.label, file: f.file, apply: () => f.apply(h) } : undefined;
        },
        files: { list: () => Object.keys(h.files), read: (n) => h.files[n], write: (n, t) => h.writeFile(n, t) },
        completions: () => [...h.containers.map((c) => c.name), ...h.images.flatMap((i) => i.tags), ...h.volumes.map((v) => v.name)],
        prompt: () => "captain@laptop ~",
        solveStep: (i, k) => solveAt(m(i).solve, k, h),
        solveTicks: () => 2,
    };
}

// ---------- EKS Captain ----------
function eksRuntime(index: number): Runtime {
    const { cluster: c, shell } = clusterAt(index);
    let last: K8sExec | undefined;
    const m = (i: number) => eks.missions[i];
    return {
        start(i) {
            last = undefined;
            const before = new Set(Object.keys(c.files));
            prepareEks(c, m(i));
            const added = Object.keys(c.files).filter((f) => !before.has(f));
            return added.length ? [`📄 New file: ${added.join(", ")} (cat <file> to read it, edit <file> to change it)`] : [];
        },
        exec(line) {
            const r = shell.exec(line);
            last = r;
            const open = r.extra?.openFile as string | undefined;
            if (open && c.files[open] === undefined) c.writeFile(open, "");
            return { lines: r.lines, clear: r.clear, file: r.file, openFile: open };
        },
        tick: () => c.tick(),
        done: (i) => m(i).check(c, last),
        hint: (i) => (typeof m(i).hint === "function" ? (m(i).hint as (x: Cluster) => string)(c) : (m(i).hint as string)),
        fix: () => undefined,
        files: { list: () => Object.keys(c.files), read: (n) => c.files[n], write: (n, t) => c.writeFile(n, t) },
        completions: () => c.objs.filter((o) => ["Pod", "Deployment", "Service", "Node"].includes(o.kind)).map((o) => o.metadata.name),
        prompt: () => `${c.awsProfile === "default" ? "captain" : c.awsProfile}@my-cluster (${c.currentNamespace})`,
        solveStep: (i, k) => solveAt(m(i).solve, k, c),
        solveTicks: (i) => m(i).solveTicks ?? 12,
    };
}

// ---------- AWS Captain ----------
function awsRuntime(index: number): Runtime {
    const { account: a, shell } = accountAt(index);
    let last: AwsExec | undefined;
    const m = (i: number) => aws.missions[i];
    return {
        start(i) {
            last = undefined;
            const before = new Set(Object.keys(a.files));
            prepareAws(a, m(i));
            const added = Object.keys(a.files).filter((f) => !before.has(f));
            return added.length ? [`📄 New in your home folder: ${added.join(", ")} (cat <file> to read it, edit <file> to change it)`] : [];
        },
        exec(line) {
            const r = shell.exec(line);
            last = r;
            return { lines: r.lines, clear: r.clear };
        },
        tick: () => a.tick(),
        done: (i) => m(i).check(a, last),
        hint: (i) => (typeof m(i).hint === "function" ? (m(i).hint as (x: AwsAccount) => string)(a) : (m(i).hint as string)),
        fix: (i) => {
            const f = m(i).fix;
            return f ? { label: f.label, file: f.file, apply: () => f.apply(a) } : undefined;
        },
        files: { list: () => Object.keys(a.files), read: (n) => a.files[n], write: (n, t) => a.writeFile(n, t) },
        completions: () => [...a.users.map((u) => u.name), ...a.groups.map((g) => g.name), ...a.roles.map((r) => r.name), ...a.buckets.map((b) => `s3://${b.name}`), ...REGIONS.map((r) => r.name), ...a.net.instances.filter((i) => i.state !== "terminated").map((i) => i.id)],
        prompt: () => {
            const profile = a.env.AWS_PROFILE ?? "default";
            return `captain@laptop (${profile} · ${a.env.AWS_REGION ?? a.ini(".aws/config")[profile]?.region ?? "no region"})`;
        },
        round: (i) => {
            const r = m(i).round;
            return r ? { title: r.title, pass: r.pass, questions: questions(r.ids), record: (score) => void (a.memo[`round:${m(i).id}`] = score) } : undefined;
        },
        solveStep: (i, k) => solveAt(m(i).solve, k, a),
    };
}

// ---------- the labs built on CommandCourse: a fresh engine for every mission ----------
type CmdEngine = { exec: (line: string, opts?: { sandbox?: boolean }) => { ok: boolean; lines: EngineLine[] }; version: number };
function commandRuntime<E extends CmdEngine>(missions: CmdMission<E>[], create: (i: number) => E, prompt: string, completions: (e: E) => string[]): Runtime {
    let e = create(0);
    return {
        start(i) {
            e = create(i);
            return [];
        },
        exec(line) {
            const r = e.exec(line, {});
            return { lines: r.lines };
        },
        tick() {},
        done: (i) => missions[i].check(e),
        hint: (i) => missions[i].hint,
        fix: () => undefined,
        completions: () => completions(e),
        prompt: () => prompt,
        solveStep: (i, k) => {
            const st = missions[i].solve[k];
            return st === undefined ? undefined : { kind: "cmd", text: st };
        },
    };
}

// ---------- Git Lab: like the command labs, but a solution step can need an id known only after setup ----------
function gitRuntime(): Runtime {
    let g = new Git();
    const make = (i: number) => {
        const x = new Git();
        git.missions[i].setup(x);
        x.history = [];
        return x;
    };
    return {
        start(i) {
            g = make(i);
            return [];
        },
        exec: (line) => g.exec(line),
        tick() {},
        done: (i) => git.missions[i].check(g),
        hint: (i) => git.missions[i].hint,
        fix: () => undefined,
        files: { list: () => Object.keys(g.work), read: (n) => g.work[n], write: (n, t) => void (g.work[n] = t.replace(/\n$/, "")) },
        completions: () => [...GIT_COMMANDS, ...Object.keys(g.branches), ...Object.keys(g.work)],
        prompt: () => `you@repo (${g.detached ? "detached" : g.headBranch})`,
        solveStep: (i, k) => {
            const st = git.missions[i].solve[k];
            return st === undefined ? undefined : { kind: "cmd", text: typeof st === "function" ? st(g) : st };
        },
    };
}

const info = (text: string): EngineLine => ({ kind: "info", text });
const out = (text: string): EngineLine => ({ kind: "out", text });

export const ADAPTERS: Adapter[] = [
    {
        id: "docker",
        name: "Docker Captain",
        icon: "🐳",
        saveKey: "docker-captain-progress-v1",
        intro: ["Docker Desktop on your laptop (simulated in your browser: nothing real is downloaded or started).", "Type docker commands. Files such as the Dockerfile are in your project folder: ls, cat <file>, edit <file>."],
        help: DOCKER_HELP,
        worlds: docker.WORLDS,
        missions: docker.missions,
        rankFor: docker.rankFor,
        worldStart: docker.worldStart,
        create: dockerRuntime,
    },
    {
        id: "eks",
        name: "EKS Captain",
        icon: "☸️",
        saveKey: "eks-captain-progress-v2",
        intro: ["A practice Kubernetes cluster on Amazon EKS (simulated in your browser).", "Type kubectl commands (k works too). YAML files are in your project folder: ls, cat <file>, edit <file>, then kubectl apply -f <file>."],
        help: K8S_HELP,
        worlds: eks.WORLDS,
        missions: eks.missions,
        rankFor: eks.rankFor,
        worldStart: eks.worldStart,
        create: eksRuntime,
    },
    {
        id: "aws",
        name: "AWS Captain",
        icon: "☁️",
        saveKey: "aws-captain-progress-v1",
        intro: ["A practice AWS account, simulated in your browser: nothing real is created and nothing costs money.", "Type aws commands. Files are in your home folder: ls, cat <file>, edit <file>."],
        help: AWS_HELP,
        worlds: aws.WORLDS,
        missions: aws.missions,
        rankFor: aws.rankFor,
        worldStart: aws.worldStart,
        create: awsRuntime,
    },
    {
        id: "redis",
        name: "Redis Lab",
        icon: "🧰",
        saveKey: "redis-lab-progress-v1",
        intro: ["A small Redis in your browser. Type commands as in redis-cli. Names are not case sensitive.", "Every reply shows what the command costs (its Big-O). wait N lets N seconds pass."],
        help: [out(`Commands: ${REDIS_COMMANDS.join(", ")}`), info('Put values with spaces in quotes: SET greeting "hello world". wait N lets N seconds pass.')],
        worlds: redis.WORLDS,
        missions: redis.missions,
        rankFor: redis.rankFor,
        worldStart: redis.worldStart,
        create: () => commandRuntime(redis.missions, (i) => new Redis(redis.missions[i].setup), "redis", () => REDIS_COMMANDS),
    },
    {
        id: "kafka",
        name: "Kafka Lab",
        icon: "📨",
        saveKey: "kafka-lab-progress-v1",
        intro: ["A small Kafka cluster with 3 brokers. Keys are mapped to partitions with Kafka's real hash (murmur2)."],
        help: [out(`Commands: ${KAFKA_COMMANDS.join(", ")}`), info('Put messages with spaces in quotes: produce orders "order 1" key=ann. Options: key=, partition=, acks=all|1|0.')],
        worlds: kafka.WORLDS,
        missions: kafka.missions,
        rankFor: kafka.rankFor,
        worldStart: kafka.worldStart,
        create: () => commandRuntime(kafka.missions, (i) => new Kafka(kafka.missions[i].setup), "kafka", () => KAFKA_COMMANDS),
    },
    {
        id: "spring",
        name: "Spring Integration Lab",
        icon: "🌱",
        saveKey: "spring-integration-progress-v1",
        intro: ["Wire channels and endpoints with short commands, then send messages through them. Every hop of a message is printed."],
        help: [out(`Commands: ${SPRING_COMMANDS.join(", ")}`), info('Quote values with spaces: send orders "two words". Headers go after the payload: send orders pizza priority=high.')],
        worlds: spring.WORLDS,
        missions: spring.missions,
        rankFor: spring.rankFor,
        worldStart: spring.worldStart,
        create: () => commandRuntime(spring.missions, (i) => new Spring(spring.missions[i].setup), "spring", () => SPRING_COMMANDS),
    },
    {
        id: "git",
        name: "Git Lab",
        icon: "🌳",
        saveKey: "git-lab-progress-v1",
        intro: ["A small Git in your browser. Type git commands; change files with echo \"text\" > file, cat, ls and rm (or edit <file>)."],
        help: [out(`git ${GIT_COMMANDS.join(" | ")}`), info('Files: echo "text" > file, echo "more" >> file, cat, ls, rm. Names: a branch, a tag, HEAD~1, HEAD@{1}, or an id.')],
        worlds: git.WORLDS,
        missions: git.missions,
        rankFor: git.rankFor,
        worldStart: git.worldStart,
        create: () => gitRuntime(),
    },
];

export const adapterById = (id: string | null | undefined) => ADAPTERS.find((a) => a.id === id?.toLowerCase());
