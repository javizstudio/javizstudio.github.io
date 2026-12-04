"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
    Cluster,
    HELP,
    Shell,
    instanceType,
    nodeAlloc,
    nodeReady,
    nodeUsage,
    podReady,
    podRequests,
    isDaemonPod,
    type ExecResult,
    type Line,
    type Obj,
} from "@/lib/k8s-sim";
import { WORLDS, missions, rankFor, worldStart } from "../eks-captain/missions";
import { clusterAt, prepareMission } from "../eks-captain/game";
import { incidentCluster, pickIncidents, scoreFor, type Incident } from "../eks-captain/incidents";

type IncidentRun = {
    list: Incident[];
    round: number;
    startedAt: number;
    hint: boolean;
    /** Set once this round is resolved (or given up) */
    endedAt?: number;
    gaveUp?: boolean;
    results: { id: string; alert: string; seconds: number; hint: boolean; points: number; gaveUp: boolean }[];
    finished?: boolean;
};
const INCIDENT_ROUNDS = 5;

type Phase = "play" | "quiz" | "done";
type Tab = "cluster" | "files";
type Highlight = "nodes" | "pods" | "deployments" | "services";
type Game = { cluster: Cluster; shell: Shell };

const SAVE_KEY = "eks-captain-progress-v2";
const TICK_MS = 1000;
const GET_TARGETS: Record<string, Highlight> = { nodes: "nodes", pods: "pods", deployments: "deployments", services: "services", ingresses: "services" };
const SYSTEM_NS = new Set(["kube-system", "kube-public", "kube-node-lease"]);

const WELCOME: Line[] = [
    { kind: "info", text: 'Connected to EKS cluster "my-cluster" in us-east-1 (simulated in your browser, nothing real is created).' },
    { kind: "info", text: "Type a command and press Enter. k is short for kubectl. Type help for the list." },
];

const APP_COLORS = ["#a7f3d0", "#bae6fd", "#fecaca", "#ddd6fe", "#fde68a", "#fbcfe8", "#c7d2fe", "#fed7aa"];

const newGame = (): Game => {
    const cluster = new Cluster();
    return { cluster, shell: new Shell(cluster) };
};

export const appOf = (o: Obj): string => {
    const l = o.metadata.labels ?? {};
    return l.app ?? l["app.kubernetes.io/instance"] ?? l["app.kubernetes.io/name"] ?? l["k8s-app"] ?? o.metadata.name.split("-")[0];
};

const podStatus = (p: Obj): string => (p.metadata.deletionTimestamp ? "Terminating" : p.status?.reason ?? p.status?.phase ?? "Pending");

/** A hint is a command when it starts with a tool name; otherwise it's an instruction. */
const isCommand = (h: string) => /^(kubectl|k|helm|eksctl|curl|traffic|cat|ls) /.test(h);

type Saved = { step: number; stars: number; quizStars: number };

export default function EksCaptain() {
    const [game, setGame] = useState<Game>(newGame);
    const [, setVersion] = useState(0);
    const [lines, setLines] = useState<Line[]>(WELCOME);
    const [input, setInput] = useState("");
    const [history, setHistory] = useState<string[]>([]);
    const [histIdx, setHistIdx] = useState(-1);
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [last, setLast] = useState<ExecResult | undefined>(undefined);
    const [tab, setTab] = useState<Tab>("cluster");
    const [openFile, setOpenFile] = useState<string | null>(null);
    const [draft, setDraft] = useState("");
    const [newName, setNewName] = useState("");
    const [showSystem, setShowSystem] = useState(false);
    const [highlight, setHighlight] = useState<Highlight | null>(null);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [busy, setBusy] = useState(false);
    const [showOutline, setShowOutline] = useState(false);
    const [incident, setIncident] = useState<IncidentRun | null>(null);
    const [nowMs, setNowMs] = useState(0);
    /** Incident mode was started from the "course finished" screen */
    const [fromDone, setFromDone] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const termRef = useRef<HTMLDivElement>(null);
    const hlTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    const mission = missions[Math.min(step, missions.length - 1)];
    const c = game.cluster;

    // ---------- progress in localStorage ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Saved | null;
                if (s && s.step > 0 && s.step < missions.length) setSaved(s);
            } catch {
                /* ignore broken saves */
            }
        }, 0);
        return () => clearTimeout(t);
    }, []);

    useEffect(() => {
        if (step === 0 && stars === 0) return;
        localStorage.setItem(SAVE_KEY, JSON.stringify({ step, stars, quizStars }));
    }, [step, stars, quizStars]);

    // ---------- the cluster keeps running between commands ----------
    const complete = (lastRes: ExecResult | undefined) => {
        if (incident) return;
        if (phase !== "play" || !mission.check(c, lastRes)) return;
        setLines((l) => [...l, { kind: "info", text: `🎉 Mission complete! ${mission.learned}` }]);
        setStars((s) => s + (showHint ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
    };

    const onTick = useEffectEvent(() => {
        c.tick();
        setVersion(c.version);
        complete(last);
        if (incident && !incident.endedAt && !incident.finished) {
            const now = Date.now();
            setNowMs(now);
            const inc = incident.list[incident.round];
            if (inc.fixed(c)) resolveIncident(now, false);
        }
    });

    useEffect(() => {
        const id = setInterval(() => onTick(), TICK_MS);
        return () => clearInterval(id);
    }, []);

    useEffect(() => () => clearTimeout(hlTimer.current), []);

    useEffect(() => {
        termRef.current?.scrollTo({ top: termRef.current.scrollHeight });
    }, [lines]);

    function flash(target: Highlight) {
        clearTimeout(hlTimer.current);
        setHighlight(null);
        requestAnimationFrame(() => setHighlight(target));
        hlTimer.current = setTimeout(() => setHighlight(null), 2600);
    }

    function startMission(g: Game, index: number) {
        const m = missions[index];
        if (!m) return;
        const before = new Set(Object.keys(g.cluster.files));
        prepareMission(g.cluster, m);
        const added = Object.keys(g.cluster.files).filter((f) => !before.has(f));
        if (added.length) {
            setLines((l) => [...l, { kind: "info", text: `📄 New file in the Files tab: ${added.join(", ")}` }]);
            setOpenFile(added[0]);
            setDraft(g.cluster.files[added[0]]);
        }
    }

    // ---------- commands ----------
    function submit(raw: string) {
        const cmd = raw.trim();
        if (!cmd || (!incident && phase !== "play")) return;
        const res = game.shell.exec(cmd);
        setHistory((h) => [...h, cmd]);
        setHistIdx(-1);
        setInput("");
        setVersion(c.version);
        if (res.clear) {
            setLines([]);
            return;
        }
        const out: Line[] = [{ kind: "cmd", text: cmd }, ...res.lines];
        if (res.file) {
            out.push({ kind: "info", text: `Saved to ${res.file}. Open the Files tab to see or edit it.` });
            setOpenFile(res.file);
            setDraft(c.files[res.file] ?? "");
        }
        const toOpen = res.extra?.openFile as string | undefined;
        if (toOpen) {
            if (c.files[toOpen] === undefined) c.writeFile(toOpen, "");
            setOpenFile(toOpen);
            setDraft(c.files[toOpen]);
            setTab("files");
        }
        if (res.ok && res.tool === "kubectl" && res.verb === "get" && res.resource && GET_TARGETS[res.resource]) flash(GET_TARGETS[res.resource]);
        setLines((l) => [...l, ...out].slice(-400));
        setLast(res);
        complete(res);
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === "Enter") submit(input);
        else if (e.key === "ArrowUp" && history.length) {
            e.preventDefault();
            const i = histIdx < 0 ? history.length - 1 : Math.max(0, histIdx - 1);
            setHistIdx(i);
            setInput(history[i]);
        } else if (e.key === "ArrowDown" && histIdx >= 0) {
            e.preventDefault();
            const i = histIdx + 1;
            setHistIdx(i >= history.length ? -1 : i);
            setInput(i >= history.length ? "" : history[i]);
        } else if (e.key === "Tab") {
            // complete a pod, deployment or file name from the last word
            e.preventDefault();
            const words = input.split(" ");
            const lastWord = words[words.length - 1];
            if (!lastWord) return;
            const names = [...c.objs.filter((o) => ["Pod", "Deployment", "Service", "Node"].includes(o.kind)).map((o) => o.metadata.name), ...Object.keys(c.files)];
            const hits = names.filter((n) => n.startsWith(lastWord));
            if (hits.length === 1) setInput([...words.slice(0, -1), hits[0]].join(" ") + " ");
        }
    }

    function answer(i: number) {
        if (picked !== null) return;
        setPicked(i);
        if (i === mission.quiz.answer) setQuizStars((s) => s + 1);
    }

    function nextMission() {
        if (step + 1 >= missions.length) {
            setPhase("done");
            localStorage.removeItem(SAVE_KEY);
            return;
        }
        const next = step + 1;
        if (missions[next].world !== mission.world) {
            setLines((l) => [...l, { kind: "info", text: `${WORLDS[missions[next].world].icon} World ${missions[next].world + 1}: ${WORLDS[missions[next].world].title}` }]);
        }
        setStep(next);
        setPhase("play");
        setShowHint(false);
        setPicked(null);
        setLast(undefined);
        startMission(game, next);
        setTimeout(() => inputRef.current?.focus(), 0);
    }

    /** Rebuild the cluster as if every mission before `index` was done, then start there. */
    function jumpTo(index: number, keep?: Saved) {
        setBusy(true);
        setTimeout(() => {
            const g = index === 0 ? newGame() : clusterAt(index);
            setGame(g);
            setStep(index);
            setPhase("play");
            setShowHint(false);
            setPicked(null);
            setLast(undefined);
            setStars(keep?.stars ?? 0);
            setQuizStars(keep?.quizStars ?? 0);
            setHistory([]);
            setOpenFile(null);
            setSaved(null);
            setLines([
                ...WELCOME,
                ...(index > 0 ? [{ kind: "info" as const, text: `⏩ The cluster has been set up as if you finished missions 1 to ${index}.` }] : []),
            ]);
            startMission(g, index);
            setBusy(false);
            setTimeout(() => inputRef.current?.focus(), 0);
        }, 20);
    }

    // ---------- incident mode ----------
    function loadIncident(list: Incident[], round: number, results: IncidentRun["results"]) {
        setBusy(true);
        setTimeout(() => {
            const inc = list[round];
            const g = incidentCluster(inc);
            const now = Date.now();
            setGame(g);
            setIncident({ list, round, startedAt: now, hint: false, results });
            setNowMs(now);
            setHistory([]);
            setOpenFile(null);
            setTab("cluster");
            setLines([
                { kind: "info", text: `🚨 Incident ${round + 1}/${list.length} · ${inc.severity}` },
                { kind: "err", text: `📟 ${inc.alert}` },
                { kind: "info", text: "You're on call. The app lives in namespace shop (already your current namespace). Find the cause and fix it. The timer is running." },
            ]);
            setBusy(false);
            setTimeout(() => inputRef.current?.focus(), 0);
        }, 20);
    }

    function startIncidents() {
        setShowOutline(false);
        if (phase === "done") {
            setFromDone(true);
            setPhase("play");
        }
        loadIncident(pickIncidents(INCIDENT_ROUNDS), 0, []);
    }

    function resolveIncident(now: number, gaveUp: boolean) {
        if (!incident || incident.endedAt) return;
        const inc = incident.list[incident.round];
        const seconds = Math.round((now - incident.startedAt) / 1000);
        const points = gaveUp ? 0 : scoreFor(seconds, incident.hint);
        setIncident({ ...incident, endedAt: now, gaveUp, results: [...incident.results, { id: inc.id, alert: inc.alert, seconds, hint: incident.hint, points, gaveUp }] });
        setLines((l) => [...l, { kind: "info", text: gaveUp ? `🏳 Cause: ${inc.cause}` : `✅ Resolved in ${fmtTime(seconds)} (+${points} points). ${inc.cause}` }]);
    }

    function nextIncident() {
        if (!incident) return;
        if (incident.round + 1 >= incident.list.length) setIncident({ ...incident, finished: true });
        else loadIncident(incident.list, incident.round + 1, incident.results);
    }

    function leaveIncidents() {
        setIncident(null);
        if (fromDone) {
            setFromDone(false);
            setPhase("done");
            return;
        }
        jumpTo(step, { step, stars, quizStars });
    }

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        jumpTo(0);
    }

    // ---------- files ----------
    function saveFile(apply = false) {
        if (!openFile) return;
        c.writeFile(openFile, draft);
        setVersion(c.version);
        if (apply) {
            setTab("cluster");
            submit(`kubectl apply -f ${openFile}`);
        }
    }

    function createFile() {
        const name = newName.trim();
        if (!/^[\w.-]+$/.test(name)) return;
        if (c.files[name] === undefined) c.writeFile(name, "");
        setOpenFile(name);
        setDraft(c.files[name]);
        setNewName("");
    }

    const fillPod = (pod: Obj) => {
        if (phase !== "play") return;
        const ns = pod.metadata.namespace === c.currentNamespace ? "" : ` -n ${pod.metadata.namespace}`;
        setInput(`kubectl describe pod ${pod.metadata.name}${ns}`);
        inputRef.current?.focus();
    };

    const hintText = typeof mission.hint === "function" ? mission.hint(c) : mission.hint;
    const maxStars = missions.length * 3;
    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const dirty = openFile !== null && c.files[openFile] !== undefined && draft !== c.files[openFile];

    if (phase === "done") {
        const total = stars + quizStars;
        return (
            <div className="flex-1 px-4 sm:px-6 py-12">
                <div className="max-w-2xl mx-auto text-center">
                    <p aria-hidden="true" className="text-7xl mb-4 animate-float">{rank.icon}</p>
                    <h1 className="text-4xl font-bold mb-2">You&apos;re a Kubernetes Hero!</h1>
                    <p className="text-xl text-muted-foreground mb-6">
                        You earned <strong className="text-foreground">{total}</strong> of {maxStars} ⭐
                    </p>
                    <div className="card-pop p-5 mb-8 text-left">
                        <h2 className="text-xl font-bold mb-3">What you learned</h2>
                        {WORLDS.map((w, wi) => (
                            <div key={w.title} className="mb-4 last:mb-0">
                                <h3 className="mb-1 text-sm font-bold uppercase text-muted-foreground">
                                    {w.icon} World {wi + 1} · {w.title}
                                </h3>
                                <ul className="space-y-2 text-base">
                                    {missions
                                        .filter((m) => m.world === wi)
                                        .map((m) => (
                                            <li key={m.id}>
                                                <span aria-hidden="true">{m.icon}</span> <strong>{m.title}:</strong> {m.learned}
                                            </li>
                                        ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-4 justify-center">
                        <button type="button" onClick={startIncidents} className="btn-chunky btn-chunky-primary">
                            🚨 Try incident mode
                        </button>
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Play again
                        </button>
                        <Link href="/playground" className="btn-chunky btn-chunky-sunny">
                            🎮 More games
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col px-3 sm:px-5 py-4">
            {/* Top bar */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
                <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <h1 className="text-2xl font-bold">
                    <span aria-hidden="true">☸</span> EKS Captain
                </h1>
                <ol className="flex flex-1 min-w-40 gap-0.5" aria-label="Missions">
                    {missions.map((m, i) => (
                        <li
                            key={m.id}
                            title={`${WORLDS[m.world].title}: ${m.title}`}
                            aria-current={i === step ? "step" : undefined}
                            className={`h-2.5 flex-1 rounded-full ${i > 0 && missions[i - 1].world !== m.world ? "ml-1.5" : ""} ${
                                i < step ? "bg-primary" : i === step ? "bg-sunny" : "bg-muted"
                            }`}
                        />
                    ))}
                </ol>
                <label className="text-sm font-semibold">
                    <span className="sr-only">Jump to world</span>
                    <select
                        value={mission.world}
                        disabled={busy}
                        onChange={(e) => jumpTo(worldStart(Number(e.target.value)), { step: 0, stars, quizStars })}
                        className="rounded-full border-2 border-border bg-card px-3 py-1"
                        title="Jump to a world. The cluster is rebuilt as if you finished the earlier missions."
                    >
                        {WORLDS.map((w, i) => (
                            <option key={w.title} value={i}>
                                {w.icon} World {i + 1}: {w.title}
                            </option>
                        ))}
                    </select>
                </label>
                <button type="button" onClick={() => setShowOutline(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    📚 Outline
                </button>
                {incident ? (
                    <button type="button" disabled={busy} onClick={leaveIncidents} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ↩ Back to course
                    </button>
                ) : (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={startIncidents}
                        className="rounded-full border-2 border-[#dc2626] bg-[#fee2e2] px-3 py-1 text-sm font-semibold text-[#991b1b] hover:bg-[#fecaca]"
                        title="5 random production incidents. No hints unless you pay for them."
                    >
                        🚨 Incident mode
                    </button>
                )}
                <span className="text-base font-semibold" title="Your rank">
                    {rank.icon} {rank.title}
                </span>
                <span className="text-base font-semibold" aria-label={`${stars + quizStars} stars`}>
                    ⭐ {stars + quizStars}/{maxStars}
                </span>
            </div>

            {showOutline && (
                <Outline
                    step={step}
                    busy={busy}
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        jumpTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && (
                <div className="card-pop mb-3 flex flex-wrap items-center gap-3 p-3">
                    <span className="font-semibold">
                        Welcome back! You were on mission {saved.step + 1}: {missions[saved.step].title}.
                    </span>
                    <button type="button" className="btn-chunky btn-chunky-primary !py-1.5" disabled={busy} onClick={() => jumpTo(saved.step, saved)}>
                        {busy ? "Setting up…" : "▶ Continue"}
                    </button>
                    <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={() => setSaved(null)}>
                        Start fresh
                    </button>
                </div>
            )}

            <div className="grid flex-1 gap-4 lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)] lg:h-[calc(100vh-9.5rem)] lg:min-h-[36rem]">
                {/* LEFT: mission + terminal */}
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
                    {incident ? (
                        <IncidentCard
                            run={incident}
                            nowMs={nowMs}
                            busy={busy}
                            onHint={() => setIncident({ ...incident, hint: true })}
                            onGiveUp={() => resolveIncident(Date.now(), true)}
                            onNext={nextIncident}
                            onAgain={startIncidents}
                            onLeave={leaveIncidents}
                        />
                    ) : (
                    <section className="card-pop shrink-0 p-4 lg:max-h-[45%] lg:overflow-y-auto" aria-live="polite">
                            <div className="flex items-start gap-3">
                                <span aria-hidden="true" className="text-3xl leading-none">{mission.icon}</span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-muted-foreground">
                                        {WORLDS[mission.world].icon} World {mission.world + 1}: {WORLDS[mission.world].title} · Mission {step + 1}/{missions.length} · {mission.title}
                                    </p>
                                    <p className="text-base">{mission.story}</p>
                                    <p className="mt-2 font-semibold">🎯 {mission.goal}</p>
                                </div>
                            </div>
    
                            {phase === "play" &&
                                (showHint ? (
                                    isCommand(hintText) ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setInput(hintText);
                                                inputRef.current?.focus();
                                            }}
                                            className="mt-3 w-full rounded-xl bg-background px-3 py-2 text-left font-mono text-sm break-all hover:bg-muted"
                                            title="Tap to put this in the terminal"
                                        >
                                            💡 {hintText}
                                        </button>
                                    ) : (
                                        <p className="mt-3 rounded-xl bg-background px-3 py-2 text-sm">💡 {hintText}</p>
                                    )
                                ) : (
                                    <button type="button" onClick={() => setShowHint(true)} className="mt-2 text-sm font-semibold text-primary hover:underline">
                                        💡 Stuck? Show me the next step (1 ⭐ instead of 2)
                                    </button>
                                ))}
    
                            {phase === "quiz" && (
                                <div className="mt-3 border-t-2 border-border pt-3">
                                    <p className="font-bold">🧠 {mission.quiz.question}</p>
                                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                                        {mission.quiz.options.map((o, i) => {
                                            const right = picked !== null && i === mission.quiz.answer;
                                            const wrong = picked === i && i !== mission.quiz.answer;
                                            return (
                                                <button
                                                    key={o}
                                                    type="button"
                                                    onClick={() => answer(i)}
                                                    disabled={picked !== null}
                                                    className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold transition-colors ${
                                                        right ? "border-mint bg-mint/30" : wrong ? "border-coral bg-coral/25" : "border-border bg-card hover:bg-accent"
                                                    }`}
                                                >
                                                    {right ? "✅ " : wrong ? "❌ " : ""}
                                                    {o}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {picked !== null && (
                                        <button type="button" onClick={nextMission} className="btn-chunky btn-chunky-primary mt-3 w-full">
                                            {step + 1 >= missions.length ? "🏁 Finish" : "Next mission →"}
                                        </button>
                                    )}
                                </div>
                            )}
                        </section>
                    )}

                    <section aria-label="Terminal" className="flex min-h-80 flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] lg:min-h-0">
                        <div className="flex items-center gap-2 px-4 py-2 bg-[#1e293b]">
                            <span className="size-3 rounded-full bg-[#f87171]" />
                            <span className="size-3 rounded-full bg-[#fbbf24]" />
                            <span className="size-3 rounded-full bg-[#4ade80]" />
                            <span className="ml-2 font-mono text-sm text-[#94a3b8]">
                                {c.awsProfile === "default" ? "captain" : c.awsProfile}@my-cluster <span className="text-[#7dd3fc]">({c.currentNamespace})</span>
                                {c.awsProfile !== "default" && <span className="ml-2 rounded bg-[#f59e0b] px-1.5 text-[#0f172a]">AWS_PROFILE={c.awsProfile}</span>}
                            </span>
                        </div>
                        <div ref={termRef} onClick={() => inputRef.current?.focus()} className="min-h-0 max-h-[26rem] flex-1 overflow-y-auto p-4 font-mono text-[13px] leading-relaxed lg:max-h-none">
                            {lines.map((l, i) => (
                                <div
                                    key={i}
                                    className={`whitespace-pre-wrap break-words ${
                                        l.kind === "cmd" ? "text-[#7dd3fc] mt-2" : l.kind === "err" ? "text-[#fca5a5]" : l.kind === "info" ? "text-[#fde68a]" : ""
                                    }`}
                                >
                                    {l.kind === "cmd" ? `$ ${l.text}` : l.text}
                                </div>
                            ))}
                        </div>
                        <div className="flex items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                            <label htmlFor="eks-cmd" className="font-mono text-[#4ade80]">
                                $
                            </label>
                            <input
                                id="eks-cmd"
                                ref={inputRef}
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                onKeyDown={onKeyDown}
                                disabled={(!incident && phase !== "play") || busy}
                                autoFocus
                                autoComplete="off"
                                autoCapitalize="off"
                                autoCorrect="off"
                                spellCheck={false}
                                placeholder={incident || phase === "play" ? "type a command… (Tab completes names)" : "answer the quiz to continue"}
                                className="min-w-0 flex-1 bg-transparent font-mono text-base outline-none placeholder:text-[#64748b] disabled:opacity-50"
                            />
                            <button type="button" onClick={() => submit(input)} disabled={!incident && phase !== "play"} className="rounded-full bg-[#4ade80] px-4 py-1.5 font-semibold text-[#0f172a] disabled:opacity-40">
                                Run
                            </button>
                        </div>
                        <div className="flex flex-wrap gap-2 px-4 pb-3">
                            <button type="button" onClick={() => setLines((l) => [...l, { kind: "cmd", text: "help" }, ...HELP])} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                                ❓ help
                            </button>
                            {["kubectl get pods", "kubectl get nodes", "kubectl get deploy", "kubectl get svc,ing", "kubectl get events"].map((cmd) => (
                                <button
                                    key={cmd}
                                    type="button"
                                    onClick={() => submit(cmd)}
                                    disabled={!incident && phase !== "play"}
                                    className="rounded-full border border-[#334155] px-3 py-1 font-mono text-sm hover:bg-[#1e293b] disabled:opacity-40"
                                >
                                    {cmd}
                                </button>
                            ))}
                        </div>
                    </section>
                </div>

                {/* RIGHT: live cluster or files */}
                <div className="flex min-h-0 flex-col gap-2">
                    <div role="tablist" className="flex gap-2">
                        {(["cluster", "files"] as const).map((t) => (
                            <button
                                key={t}
                                type="button"
                                role="tab"
                                aria-selected={tab === t}
                                onClick={() => setTab(t)}
                                className={`rounded-full border-2 px-4 py-1 text-sm font-bold ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                            >
                                {t === "cluster" ? "🗺 Cluster" : `📄 Files (${Object.keys(c.files).length})`}
                            </button>
                        ))}
                    </div>
                    {tab === "cluster" ? (
                        <ClusterView cluster={c} highlight={highlight} showSystem={showSystem} onToggleSystem={() => setShowSystem((s) => !s)} onPodClick={fillPod} />
                    ) : (
                        <section aria-label="Files" className="flex min-h-80 flex-1 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
                            <div className="flex flex-wrap items-center gap-2 bg-[#1e293b] px-3 py-2">
                                {Object.keys(c.files)
                                    .sort()
                                    .map((f) => (
                                        <button
                                            key={f}
                                            type="button"
                                            onClick={() => {
                                                setOpenFile(f);
                                                setDraft(c.files[f]);
                                            }}
                                            className={`rounded-lg px-2.5 py-1 font-mono text-sm ${openFile === f ? "bg-[#0f172a] text-[#7dd3fc]" : "hover:bg-[#334155]"}`}
                                        >
                                            {f}
                                        </button>
                                    ))}
                                <form
                                    className="ml-auto flex gap-1"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        createFile();
                                    }}
                                >
                                    <input
                                        value={newName}
                                        onChange={(e) => setNewName(e.target.value)}
                                        placeholder="new-file.yaml"
                                        aria-label="New file name"
                                        className="w-36 rounded-lg bg-[#0f172a] px-2 py-1 font-mono text-sm outline-none placeholder:text-[#64748b]"
                                    />
                                    <button type="submit" className="rounded-lg bg-[#334155] px-2 py-1 text-sm">
                                        ＋
                                    </button>
                                </form>
                            </div>
                            {openFile === null || c.files[openFile] === undefined ? (
                                <div className="p-5 text-sm text-[#94a3b8]">
                                    <p>No file open.</p>
                                    <p className="mt-2">
                                        Save YAML from the terminal, e.g.{" "}
                                        <code className="text-[#7dd3fc]">kubectl create deployment web --image=nginx --dry-run=client -o yaml &gt; web.yaml</code>, or
                                        type a name above and press ＋.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <textarea
                                        value={draft}
                                        onChange={(e) => setDraft(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Tab") {
                                                // YAML uses spaces: insert two instead of leaving the box
                                                e.preventDefault();
                                                const t = e.currentTarget;
                                                const { selectionStart: a, selectionEnd: b } = t;
                                                setDraft(draft.slice(0, a) + "  " + draft.slice(b));
                                                requestAnimationFrame(() => t.setSelectionRange(a + 2, a + 2));
                                            } else if ((e.ctrlKey || e.metaKey) && e.key === "s") {
                                                e.preventDefault();
                                                saveFile();
                                            }
                                        }}
                                        spellCheck={false}
                                        aria-label={`Edit ${openFile}`}
                                        className="min-h-0 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none"
                                    />
                                    <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-3 py-2">
                                        <span className="font-mono text-sm text-[#94a3b8]">
                                            {openFile}
                                            {dirty ? " • unsaved" : ""}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                c.deleteFile(openFile);
                                                setOpenFile(null);
                                            }}
                                            className="ml-auto rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]"
                                        >
                                            🗑 Delete
                                        </button>
                                        <button type="button" onClick={() => saveFile()} className="rounded-full border border-[#334155] px-3 py-1 text-sm font-semibold hover:bg-[#1e293b]">
                                            💾 Save
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => saveFile(true)}
                                            disabled={phase !== "play"}
                                            className="rounded-full bg-[#4ade80] px-3 py-1 text-sm font-semibold text-[#0f172a] disabled:opacity-40"
                                        >
                                            Save &amp; kubectl apply
                                        </button>
                                    </div>
                                </>
                            )}
                        </section>
                    )}
                </div>
            </div>
        </div>
    );
}

// ---------- Incident mode ----------
const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

function IncidentCard({
    run,
    nowMs,
    busy,
    onHint,
    onGiveUp,
    onNext,
    onAgain,
    onLeave,
}: {
    run: IncidentRun;
    nowMs: number;
    busy: boolean;
    onHint: () => void;
    onGiveUp: () => void;
    onNext: () => void;
    onAgain: () => void;
    onLeave: () => void;
}) {
    const total = run.results.reduce((n, r) => n + r.points, 0);
    if (run.finished) {
        return (
            <section className="card-pop shrink-0 p-4 lg:max-h-[45%] lg:overflow-y-auto" aria-live="polite">
                <h2 className="text-xl font-bold">🏁 Shift over: {total} points</h2>
                <ol className="mt-2 space-y-1 text-sm">
                    {run.results.map((r, i) => (
                        <li key={r.id}>
                            {r.gaveUp ? "🏳" : "✅"} {i + 1}. {r.alert.slice(0, 80)}
                            {r.alert.length > 80 ? "…" : ""} · {fmtTime(r.seconds)}
                            {r.hint ? " · hint" : ""} · <strong>{r.points}</strong>
                        </li>
                    ))}
                </ol>
                <div className="mt-3 flex gap-2">
                    <button type="button" disabled={busy} onClick={onAgain} className="btn-chunky btn-chunky-primary !py-1.5">
                        🚨 New shift
                    </button>
                    <button type="button" disabled={busy} onClick={onLeave} className="btn-chunky btn-chunky-sunny !py-1.5">
                        ↩ Back to course
                    </button>
                </div>
            </section>
        );
    }
    const inc = run.list[run.round];
    const seconds = Math.max(0, Math.round(((run.endedAt ?? nowMs) - run.startedAt) / 1000));
    const last = run.results[run.results.length - 1];
    return (
        <section className="card-pop shrink-0 border-[#dc2626] p-4 lg:max-h-[45%] lg:overflow-y-auto" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#b91c1c]">
                    🚨 Incident {run.round + 1}/{run.list.length} · {inc.severity}
                </p>
                <p className="font-mono text-sm font-bold">
                    ⏱ {fmtTime(seconds)} · {total} pts
                </p>
            </div>
            <p className="mt-2 rounded-xl bg-[#fee2e2] px-3 py-2 font-semibold text-[#7f1d1d]">📟 {inc.alert}</p>
            {busy && <p className="mt-2 text-sm">Paging you… setting up the cluster.</p>}
            {!run.endedAt ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                    {run.hint ? (
                        <p className="w-full rounded-xl bg-background px-3 py-2 text-sm">💡 {inc.hint}</p>
                    ) : (
                        <button type="button" onClick={onHint} className="text-sm font-semibold text-primary hover:underline">
                            💡 Hint (−30 points)
                        </button>
                    )}
                    <button type="button" onClick={onGiveUp} className="text-sm font-semibold text-muted-foreground hover:underline">
                        🏳 Give up and show the cause
                    </button>
                    <span className="text-xs text-muted-foreground">It&apos;s checked automatically once fixed.</span>
                </div>
            ) : (
                <div className="mt-3">
                    <p className="font-bold">{run.gaveUp ? "🏳 The cause" : `✅ Resolved in ${fmtTime(last?.seconds ?? seconds)} · +${last?.points ?? 0} points`}</p>
                    <p className="mt-1 text-sm">{inc.cause}</p>
                    <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary mt-3 w-full !py-1.5">
                        {run.round + 1 >= run.list.length ? "🏁 See the results" : "Next incident →"}
                    </button>
                </div>
            )}
        </section>
    );
}

// ---------- Course outline ----------
function Outline({ step, busy, onClose, onJump }: { step: number; busy: boolean; onClose: () => void; onJump: (world: number) => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    const current = missions[step]?.world ?? 0;
    return (
        <div role="dialog" aria-modal="true" aria-label="Course outline" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            <div className="card-pop my-6 w-full max-w-3xl p-5" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-2xl font-bold">📚 Course outline</h2>
                    <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-label="Close outline">
                        ✕ Close
                    </button>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                    {WORLDS.length} worlds, {missions.length} missions. You&apos;re on mission {step + 1}. Starting a world rebuilds the cluster as if you&apos;d finished the worlds before it.
                </p>
                <ol className="mt-4 space-y-4">
                    {WORLDS.map((w, wi) => {
                        const list = missions.map((m, i) => ({ m, i })).filter(({ m }) => m.world === wi);
                        const doneCount = list.filter(({ i }) => i < step).length;
                        return (
                            <li key={w.title} className={`rounded-2xl border-2 p-4 ${wi === current ? "border-primary" : "border-border"}`}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-lg font-bold">
                                        {w.icon} World {wi + 1}: {w.title}
                                    </h3>
                                    <div className="flex items-center gap-2 text-sm">
                                        <span className="text-muted-foreground">
                                            {doneCount}/{list.length} done
                                        </span>
                                        <button type="button" disabled={busy} onClick={() => onJump(wi)} className="rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground disabled:opacity-50">
                                            {wi === current ? "Restart world" : "Start world"}
                                        </button>
                                    </div>
                                </div>
                                <p className="mt-1 text-sm text-muted-foreground">{w.summary}</p>
                                <ol className="mt-2 grid gap-1 sm:grid-cols-2">
                                    {list.map(({ m, i }) => (
                                        <li key={m.id} className={`rounded-lg px-2 py-1 text-sm ${i === step ? "bg-sunny/40 font-semibold" : ""}`} title={m.goal}>
                                            <span aria-hidden="true">{i < step ? "✅" : i === step ? "👉" : "⬜"}</span> {i + 1}. {m.icon} {m.title}
                                        </li>
                                    ))}
                                </ol>
                            </li>
                        );
                    })}
                </ol>
            </div>
        </div>
    );
}

// ---------- Live cluster picture ----------
const shortNode = (n: string) => n.replace(".ec2.internal", "");
const nsPrefix = (o: Obj) => (o.metadata.namespace && o.metadata.namespace !== "default" ? `${o.metadata.namespace}/` : "");

function ClusterView({
    cluster: c,
    highlight,
    showSystem,
    onToggleSystem,
    onPodClick,
}: {
    cluster: Cluster;
    highlight: Highlight | null;
    showSystem: boolean;
    onToggleSystem: () => void;
    onPodClick: (p: Obj) => void;
}) {
    const hl = (t: Highlight) => (highlight === t ? " eks-glow" : "");
    const visible = (o: Obj) => showSystem || !SYSTEM_NS.has(o.metadata.namespace ?? "");
    const apps = [...new Set(c.list("Pod").filter((p) => !isDaemonPod(p)).map(appOf))].sort();
    const colorOf = (p: Obj) => APP_COLORS[Math.max(0, apps.indexOf(appOf(p))) % APP_COLORS.length];
    const nodes = c.list("Node");
    const pods = c.list("Pod").filter(visible);
    const pending = pods.filter((p) => !p.spec.nodeName);
    const deployments = c.list("Deployment").filter(visible);
    const lbs = c.list("Service").filter((s) => s.spec.type === "LoadBalancer");
    const albs = c.list("Ingress").filter((i) => i.status?.loadBalancer?.ingress);
    const hpas = c.list("HorizontalPodAutoscaler");
    const statefulSets = c.list("StatefulSet").filter(visible);
    const cronJobs = c.list("CronJob").filter(visible);
    // Jobs made by a CronJob are shown on the CronJob instead
    const jobs = c.list("Job").filter((j) => visible(j) && !j.metadata.ownerReferences?.length);
    const configMaps = c.list("ConfigMap").filter(visible);
    // Helm keeps its release history in Secrets: hide those, they're noise here
    const secrets = c.list("Secret").filter((x) => visible(x) && x.type !== "helm.sh/release.v1");
    const claims = c.list("PersistentVolumeClaim").filter(visible);
    const netpols = c.list("NetworkPolicy").filter(visible);
    const userNs = c.list("Namespace").filter((n) => !SYSTEM_NS.has(n.metadata.name)).map((n) => n.metadata.name);

    // Rough AWS price per hour: EKS control plane + EC2 + load balancers
    const ec2 = nodes.reduce((sum, n) => {
        const t = instanceType(n.metadata.labels?.["node.kubernetes.io/instance-type"] ?? "");
        const spot = n.metadata.labels?.["karpenter.sh/capacity-type"] === "spot";
        return sum + (t ? t.price * (spot ? 0.35 : 1) : 0);
    }, 0);
    const cost = 0.1 + ec2 + (lbs.length + albs.length) * 0.0225;

    return (
        <section aria-label="Live view of your cluster" className="flex min-h-80 flex-1 flex-col overflow-y-auto rounded-3xl border-4 border-[oklch(0.45_0.1_245)] bg-[linear-gradient(180deg,#0d3b6e,#0a5c7a)] p-4 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">
                    ☁ AWS us-east-1 · EKS “{c.clusterName}” · v{c.k8sVersion}
                    {c.controlPlane.status === "UPDATING" && <span className="ml-2 animate-pulse rounded-full bg-[#fde68a] px-2 text-sm text-[#1e293b]">⬆ upgrading to {c.controlPlane.target}</span>}
                </h2>
                <span className="rounded-full bg-white/15 px-3 py-0.5 text-sm font-semibold" title="Rough price of everything running now">
                    💰 ${cost.toFixed(2)}/hour
                </span>
            </div>

            {/* Internet → load balancers */}
            <div className={`mt-3 flex flex-col gap-1.5 rounded-xl text-sm${hl("services")}`}>
                {lbs.length + albs.length === 0 ? (
                    <span className="opacity-75">🌍 Internet visitors → can&apos;t reach any app yet (no load balancer)</span>
                ) : (
                    <>
                        {lbs.map((s) => (
                            <span key={s.metadata.uid} className="flex flex-wrap items-center gap-2">
                                🌍 <span aria-hidden="true" className="eks-flow">→</span>
                                <span className="rounded-lg border-2 border-dashed border-white/70 px-2 py-0.5">
                                    ⚖ <strong>LB</strong> {s.status?.loadBalancer?.ingress ? "" : "(provisioning…)"}
                                </span>
                                <span aria-hidden="true" className="eks-flow">→</span>
                                <span>
                                    Service <strong>{s.metadata.name}</strong>
                                    {s.metadata.namespace !== "default" ? ` (${s.metadata.namespace})` : ""}
                                </span>
                            </span>
                        ))}
                        {albs.map((i) => (
                            <span key={i.metadata.uid} className="flex flex-wrap items-center gap-2">
                                🌍 <span aria-hidden="true" className="eks-flow">→</span>
                                <span className="rounded-lg border-2 border-dashed border-[#fde68a] px-2 py-0.5">
                                    🚪 <strong>ALB</strong> {(i.spec.rules ?? []).map((r: { host?: string }) => r.host).filter(Boolean).join(", ")}
                                </span>
                                <span aria-hidden="true" className="eks-flow">→</span>
                                <span>
                                    {(i.spec.rules ?? [])
                                        .flatMap((r: { http?: { paths?: { path: string; backend: { service: { name: string } } }[] } }) => r.http?.paths ?? [])
                                        .map((p: { path: string; backend: { service: { name: string } } }) => `${p.path} → ${p.backend.service.name}`)
                                        .join(" · ")}
                                </span>
                            </span>
                        ))}
                    </>
                )}
            </div>

            {/* Control plane */}
            <div className="mt-3 rounded-2xl border-2 border-dashed border-white/40 px-3 py-1.5 text-sm">
                <strong>🧠 Control plane</strong>
                <span className="opacity-80"> · run by AWS · scheduler, controllers, API server</span>
                <span className="opacity-80"> · namespaces: {userNs.join(", ")}</span>
            </div>

            {/* Workloads */}
            <div className={`mt-3 rounded-xl${hl("deployments")}`}>
                <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold opacity-90">📋 Deployments</p>
                    <label className="flex items-center gap-1.5 text-xs opacity-90">
                        <input type="checkbox" checked={showSystem} onChange={onToggleSystem} /> show kube-system
                    </label>
                </div>
                {deployments.length === 0 ? (
                    <p className="mt-1 text-sm opacity-70">None yet.</p>
                ) : (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {deployments.map((d) => {
                            const ready = d.status?.readyReplicas ?? 0;
                            const hpa = hpas.find((h) => h.metadata.namespace === d.metadata.namespace && h.spec.scaleTargetRef.name === d.metadata.name);
                            const helm = d.metadata.labels?.["app.kubernetes.io/managed-by"] === "Helm";
                            return (
                                <span key={d.metadata.uid} className="flex items-center gap-1.5 rounded-xl bg-white/15 px-2.5 py-1 text-xs" title={d.spec.template.spec.containers[0].image}>
                                    <span className="size-2.5 rounded-full" style={{ background: APP_COLORS[Math.max(0, apps.indexOf(appOf(d))) % APP_COLORS.length] }} />
                                    <strong>{d.metadata.namespace !== "default" ? `${d.metadata.namespace}/` : ""}{d.metadata.name}</strong>
                                    <span className={ready === d.spec.replicas ? "font-bold text-[#86efac]" : "font-bold text-[#fde68a]"}>
                                        {ready}/{d.spec.replicas}
                                    </span>
                                    {helm && <span title="Installed by Helm">⎈</span>}
                                    {hpa && (
                                        <span title="Horizontal Pod Autoscaler">
                                            🤖 {hpa.status?.currentCPU ?? "?"}%/{hpa.status?._target ?? 80}%
                                        </span>
                                    )}
                                </span>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* StatefulSets, Jobs and CronJobs */}
            {statefulSets.length + jobs.length + cronJobs.length > 0 && (
                <div className={`mt-2 flex flex-wrap gap-1.5 rounded-xl text-xs${hl("deployments")}`}>
                    {statefulSets.map((x) => (
                        <span key={x.metadata.uid} className="rounded-xl bg-white/15 px-2.5 py-1" title="StatefulSet: stable pod names, one disk per pod">
                            🗄 <strong>{nsPrefix(x)}{x.metadata.name}</strong>{" "}
                            <span className={x.status?.readyReplicas === x.spec.replicas ? "font-bold text-[#86efac]" : "font-bold text-[#fde68a]"}>
                                {x.status?.readyReplicas ?? 0}/{x.spec.replicas}
                            </span>
                        </span>
                    ))}
                    {cronJobs.map((x) => (
                        <span key={x.metadata.uid} className="rounded-xl bg-white/15 px-2.5 py-1" title="CronJob: makes a Job on a schedule">
                            ⏰ <strong>{nsPrefix(x)}{x.metadata.name}</strong> <span className="font-mono">{x.spec.schedule}</span> · {c.ownedBy(x, "Job").length} job
                            {c.ownedBy(x, "Job").length === 1 ? "" : "s"}
                        </span>
                    ))}
                    {jobs.map((x) => {
                        const done = x.status?.conditions?.find((k: { status: string }) => k.status === "True")?.type;
                        return (
                            <span key={x.metadata.uid} className="rounded-xl bg-white/15 px-2.5 py-1" title="Job: runs pods until they finish">
                                {done === "Complete" ? "✅" : done === "Failed" ? "❌" : "⏳"} <strong>{nsPrefix(x)}{x.metadata.name}</strong> job {x.status?.succeeded ?? 0}/{x.spec.completions}
                                {x.status?.failed ? ` · ${x.status.failed} failed` : ""}
                            </span>
                        );
                    })}
                </div>
            )}

            {/* Config and storage */}
            {configMaps.length + secrets.length + claims.length + netpols.length > 0 && (
                <div className="mt-3">
                    <p className="text-sm font-bold opacity-90">🔐 Config & storage</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                        {configMaps.map((x) => (
                            <span key={x.metadata.uid} className="rounded-xl bg-white/15 px-2.5 py-1" title={Object.keys(x.data ?? {}).join(", ") || "empty"}>
                                ⚙ ConfigMap <strong>{nsPrefix(x)}{x.metadata.name}</strong> · {Object.keys(x.data ?? {}).length} key{Object.keys(x.data ?? {}).length === 1 ? "" : "s"}
                            </span>
                        ))}
                        {secrets.map((x) => (
                            <span key={x.metadata.uid} className="rounded-xl bg-white/15 px-2.5 py-1" title={`Keys: ${Object.keys(x.data ?? {}).join(", ")} (values hidden)`}>
                                🔑 Secret <strong>{nsPrefix(x)}{x.metadata.name}</strong> · {Object.keys(x.data ?? {}).join(", ") || "empty"} = ••••
                            </span>
                        ))}
                        {netpols.map((x) => (
                            <span
                                key={x.metadata.uid}
                                className={`rounded-xl px-2.5 py-1 ${c.networkPolicyEnabled ? "bg-white/15" : "border-2 border-dashed border-white/50 opacity-80"}`}
                                title={c.networkPolicyEnabled ? "Enforced by the VPC CNI" : "Stored, but not enforced: enableNetworkPolicy is off in the vpc-cni add-on"}
                            >
                                🧱 <strong>{nsPrefix(x)}{x.metadata.name}</strong>{" "}
                                {Object.entries(x.spec.podSelector?.matchLabels ?? {}).map(([k, v]) => `${k}=${v}`).join(",") || "all pods"}
                                {!c.networkPolicyEnabled && <span className="text-[#fde68a]"> · not enforced</span>}
                            </span>
                        ))}
                        {claims.map((x) => {
                            const pv = x.spec.volumeName ? c.get("PersistentVolume", undefined, x.spec.volumeName) : undefined;
                            const zone = pv?.spec.nodeAffinity?.required?.nodeSelectorTerms?.[0]?.matchExpressions?.[0]?.values?.[0];
                            const bound = x.status?.phase === "Bound";
                            return (
                                <span key={x.metadata.uid} className={`rounded-xl px-2.5 py-1 ${bound ? "bg-white/15" : "border-2 border-dashed border-[#fde68a]"}`} title={bound ? `EBS volume ${pv?.spec.csi?.volumeHandle ?? ""}` : "Waiting for a volume"}>
                                    💾 <strong>{nsPrefix(x)}{x.metadata.name}</strong> {x.spec.resources?.requests?.storage}{" "}
                                    {bound ? (
                                        <span className="text-[#86efac]">
                                            Bound · {x.spec.storageClassName} · {zone}
                                        </span>
                                    ) : (
                                        <span className="text-[#fde68a]">Pending</span>
                                    )}
                                </span>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Nodes */}
            <div className="mt-3 flex-1">
                <p className="text-sm font-bold opacity-90">
                    🖥 Nodes · {nodes.length} EC2 instance{nodes.length === 1 ? "" : "s"}
                </p>
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {nodes.map((n) => {
                        const u = nodeUsage(c, n);
                        const a = nodeAlloc(n);
                        const karp = n.metadata.labels?.["karpenter.sh/nodepool"];
                        const spot = n.metadata.labels?.["karpenter.sh/capacity-type"] === "spot";
                        const mine = pods.filter((p) => p.spec.nodeName === n.metadata.name && (showSystem || !isDaemonPod(p)));
                        const pct = Math.min(100, Math.round((u.cpu / a.cpu) * 100));
                        const state = !nodeReady(n) ? "⏳ booting" : n.status._draining ? "🚧 draining" : n.spec.unschedulable ? "🚧 cordoned" : "";
                        return (
                            <div key={n.metadata.uid} className={`eks-pop rounded-2xl p-2.5 text-[#1e293b] ${state ? "bg-[#fde68a]" : "bg-[#e8f1fa]"}${hl("nodes")}`}>
                                <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-bold">
                                    <span className="truncate font-mono" title={n.metadata.name}>
                                        {shortNode(n.metadata.name)}
                                    </span>
                                    <span className="opacity-75">
                                        {n.metadata.labels?.["node.kubernetes.io/instance-type"]} · {n.metadata.labels?.["topology.kubernetes.io/zone"]?.slice(-2)} · {karp ? `Karpenter${spot ? " · spot" : ""}` : "node group"}
                                    </span>
                                </div>
                                <div className="mt-1 flex items-center gap-2 text-[11px]">
                                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#cbd5e1]" title={`CPU requested: ${u.cpu}m of ${a.cpu}m`}>
                                        <span className={`block h-full ${pct > 85 ? "bg-[#f97316]" : "bg-[#0ea5e9]"}`} style={{ width: `${pct}%` }} />
                                    </span>
                                    <span className="w-24 text-right font-mono">
                                        CPU {pct}%{state ? ` ${state}` : ""}
                                    </span>
                                </div>
                                <div className="mt-2 grid grid-cols-4 gap-1.5">
                                    {mine.map((p) => (
                                        <PodBox key={p.metadata.uid} pod={p} color={colorOf(p)} glow={highlight === "pods"} onClick={onPodClick} />
                                    ))}
                                    {mine.length === 0 && <span className="col-span-4 text-xs opacity-60">no app pods</span>}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {pending.length > 0 && (
                    <div className="mt-3 rounded-2xl border-2 border-dashed border-[#fde68a] p-2.5">
                        <p className="text-sm font-bold text-[#fde68a]">
                            ⏳ {pending.length} pod{pending.length === 1 ? "" : "s"} Pending: no node has room (tap one to see why)
                        </p>
                        <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                            {pending.map((p) => (
                                <PodBox key={p.metadata.uid} pod={p} color={colorOf(p)} glow={highlight === "pods"} onClick={onPodClick} />
                            ))}
                        </div>
                    </div>
                )}
            </div>

            <p className="mt-3 text-xs opacity-80">Pods: solid = running · pulsing = starting · red = broken · faded = pending or stopping. Tap a pod to describe it.</p>
        </section>
    );
}

function PodBox({ pod, color, glow, onClick }: { pod: Obj; color: string; glow: boolean; onClick: (p: Obj) => void }) {
    const status = podStatus(pod);
    const broken = ["ImagePullBackOff", "ErrImagePull", "CrashLoopBackOff", "Error"].includes(status);
    const state = podReady(pod) && status !== "Terminating" ? "" : broken ? "animate-pulse !bg-[#fecaca] !border-[#dc2626]" : status === "ContainerCreating" ? "animate-pulse" : "opacity-50 border-dashed";
    const cpu = podRequests(pod).cpu;
    return (
        <button
            type="button"
            onClick={() => onClick(pod)}
            title={`${pod.metadata.namespace}/${pod.metadata.name}\n${status} · ${pod.spec.containers[0].image}${cpu ? ` · ${cpu}m CPU` : ""}`}
            aria-label={`Pod ${pod.metadata.name}, ${status}`}
            className={`eks-pop flex h-11 w-full min-w-0 flex-col items-center justify-center rounded-lg border-2 border-[#334155]/40 px-0.5 text-[#1e293b] ${state}${glow ? " eks-glow" : ""}`}
            style={{ background: color }}
        >
            <span aria-hidden="true" className="text-sm leading-none">
                {broken ? "💥" : status === "Terminating" ? "💤" : status === "Completed" ? "✅" : "📦"}
            </span>
            <span className="w-full truncate font-mono text-[9px] leading-tight">{appOf(pod)}</span>
        </button>
    );
}
