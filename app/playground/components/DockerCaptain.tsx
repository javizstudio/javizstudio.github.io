"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { DockerHost, DockerShell, HELP, ecsTaskStatus, fmtSize, platformsOf, statusOf, type Container, type ExecResult, type Image } from "@/lib/docker-sim";
import { WORLDS, missions, rankFor, worldStart } from "../docker-captain/missions";
import { hostAt, prepareMission } from "../docker-captain/game";
import { incidentHost, pickIncidents, scoreFor, type Incident } from "../docker-captain/incidents";
import { CourseDone, CourseOutline, CourseTopBar, FilesPanel, IncidentCard, MissionCard, SavedBanner, Terminal, fmtTime, type Phase, type SimIncidentRun, type SimLine } from "./sim";

type Game = { host: DockerHost; shell: DockerShell };
type IncidentRun = SimIncidentRun<Incident>;
const INCIDENT_ROUNDS = 5;
type Tab = "laptop" | "files";
type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "docker-captain-progress-v1";
const TICK_MS = 1000;
const WELCOME: SimLine[] = [
    { kind: "info", text: "Docker Desktop is running on your laptop (simulated in your browser: nothing real is downloaded or started)." },
    { kind: "info", text: "Type a command and press Enter. Type help for the list." },
];
const isCommand = (h: string) => /^(docker|curl|ls|cat|aws) /.test(h);
const newGame = (): Game => {
    const host = new DockerHost();
    return { host, shell: new DockerShell(host) };
};

export default function DockerCaptain() {
    const [game, setGame] = useState<Game>(newGame);
    const [, setVersion] = useState(0);
    const [lines, setLines] = useState<SimLine[]>(WELCOME);
    const [input, setInput] = useState("");
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [last, setLast] = useState<ExecResult | undefined>(undefined);
    const [tab, setTab] = useState<Tab>("laptop");
    const [openFile, setOpenFile] = useState<string | null>(null);
    const [draft, setDraft] = useState("");
    const [saved, setSaved] = useState<Saved | null>(null);
    const [busy, setBusy] = useState(false);
    const [showOutline, setShowOutline] = useState(false);
    const [incident, setIncident] = useState<IncidentRun | null>(null);
    const [nowMs, setNowMs] = useState(0);
    /** Incident mode was started from the "course finished" screen */
    const [fromDone, setFromDone] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const mission = missions[Math.min(step, missions.length - 1)];
    const h = game.host;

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

    // ---------- time keeps passing ----------
    const complete = (res: ExecResult | undefined) => {
        if (incident) return;
        if (phase !== "play" || !mission.check(h, res)) return;
        setLines((l) => [...l, { kind: "info", text: `🎉 Mission complete! ${mission.learned}` }]);
        setStars((s) => s + (showHint ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
    };

    const onTick = useEffectEvent(() => {
        h.tick();
        setVersion(h.version);
        complete(last);
        if (incident && !incident.endedAt && !incident.finished) {
            const now = Date.now();
            setNowMs(now);
            if (incident.list[incident.round].fixed(h)) resolveIncident(now, false);
        }
    });

    useEffect(() => {
        const id = setInterval(() => onTick(), TICK_MS);
        return () => clearInterval(id);
    }, []);

    // Start the first mission's files once
    const onFirstLoad = useEffectEvent(() => startMission(game, 0));
    useEffect(() => {
        onFirstLoad();
    }, []);

    function startMission(g: Game, index: number) {
        const m = missions[index];
        if (!m) return;
        const before = new Set(Object.keys(g.host.files));
        prepareMission(g.host, m);
        const added = Object.keys(g.host.files).filter((f) => !before.has(f));
        if (added.length) {
            setLines((l) => [...l, { kind: "info", text: `📄 New in your project folder (Files tab): ${added.join(", ")}` }]);
            setOpenFile(added.includes("Dockerfile") ? "Dockerfile" : added[0]);
            setDraft(g.host.files[added.includes("Dockerfile") ? "Dockerfile" : added[0]]);
        }
    }

    // ---------- commands ----------
    function submit(raw: string) {
        const cmd = raw.trim();
        if (!cmd || (!incident && phase !== "play")) return;
        const res = game.shell.exec(cmd);
        setInput("");
        setVersion(h.version);
        if (res.clear) {
            setLines([]);
            return;
        }
        const out: SimLine[] = [{ kind: "cmd", text: cmd }, ...res.lines];
        if (res.file) out.push({ kind: "info", text: `Saved to ${res.file} (Files tab).` });
        setLines((l) => [...l, ...out].slice(-500));
        setLast(res);
        complete(res);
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
        if (missions[next].world !== mission.world) setLines((l) => [...l, { kind: "info", text: `${WORLDS[missions[next].world].icon} World ${missions[next].world + 1}: ${WORLDS[missions[next].world].title}` }]);
        setStep(next);
        setPhase("play");
        setShowHint(false);
        setPicked(null);
        setLast(undefined);
        startMission(game, next);
        setTimeout(() => inputRef.current?.focus(), 0);
    }

    function jumpTo(index: number, keep?: Saved) {
        setBusy(true);
        setTimeout(() => {
            const g = index === 0 ? newGame() : (() => {
                const r = hostAt(index);
                return { host: r.host, shell: r.shell };
            })();
            setGame(g);
            setStep(index);
            setPhase("play");
            setShowHint(false);
            setPicked(null);
            setLast(undefined);
            setStars(keep?.stars ?? 0);
            setQuizStars(keep?.quizStars ?? 0);
            setOpenFile(null);
            setSaved(null);
            setLines([...WELCOME, ...(index > 0 ? [{ kind: "info" as const, text: `⏩ Your laptop has been set up as if you finished missions 1 to ${index}.` }] : [])]);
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
            const g = incidentHost(inc);
            const now = Date.now();
            setGame(g);
            setIncident({ list, round, startedAt: now, hint: false, results });
            setNowMs(now);
            setOpenFile("compose.yaml");
            setDraft(g.host.files["compose.yaml"] ?? "");
            setTab("laptop");
            setLast(undefined);
            setLines([
                { kind: "info", text: `🚨 Incident ${round + 1}/${list.length} · ${inc.severity}` },
                { kind: "err", text: `📟 ${inc.alert}` },
                { kind: "info", text: "You're on call for prod-1, an amd64 Linux server that runs the notes service with docker compose (web on :8080, api on :3005, db). Its project folder is in the Files tab: compose.yaml, .env and RUNBOOK.md. Find the cause and fix it. The timer is running." },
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

    const completions = () => [...h.containers.map((c) => c.name), ...h.images.flatMap((i) => i.tags), ...h.volumes.map((v) => v.name), ...Object.keys(h.files)];
    const hintText = typeof mission.hint === "function" ? mission.hint(h) : mission.hint;
    const maxStars = missions.length * 3;
    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Container Hero!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <>
                        <button type="button" onClick={startIncidents} className="btn-chunky btn-chunky-primary">
                            🚨 Try incident mode
                        </button>
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Play again
                        </button>
                    </>
                }
            />
        );
    }

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🐳"
                title="Docker Captain"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={busy}
                onPickWorld={(w) => jumpTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. Your laptop is set up as if you finished the earlier missions."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
                terminalLab="docker"
                extra={
                    incident ? (
                        <button type="button" disabled={busy} onClick={leaveIncidents} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                            ↩ Back to course
                        </button>
                    ) : (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={startIncidents}
                            className="rounded-full border-2 border-[#dc2626] bg-[#fee2e2] px-3 py-1 text-sm font-semibold text-[#991b1b] hover:bg-[#fecaca]"
                            title="5 random production incidents on a compose server. No hints unless you pay for them."
                        >
                            🚨 Incident mode
                        </button>
                    )
                }
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={busy}
                    rebuildNote="Starting a world sets up your laptop as if you'd finished the worlds before it."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        jumpTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={busy} onContinue={() => jumpTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[36rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
                    {incident ? (
                        <IncidentCard
                            run={incident}
                            settingUp="setting up the server"
                            nowMs={nowMs}
                            busy={busy}
                            onHint={() => setIncident({ ...incident, hint: true })}
                            onGiveUp={() => resolveIncident(Date.now(), true)}
                            onNext={nextIncident}
                            onAgain={startIncidents}
                            onLeave={leaveIncidents}
                        />
                    ) : (
                        <MissionCard
                            mission={mission}
                            worlds={WORLDS}
                            step={step}
                            total={missions.length}
                            phase={phase}
                            hint={hintText}
                            hintIsCommand={isCommand(hintText)}
                            showHint={showHint}
                            onShowHint={() => setShowHint(true)}
                            onUseHint={(cmd) => {
                                setInput(cmd);
                                inputRef.current?.focus();
                            }}
                            picked={picked}
                            onAnswer={answer}
                            onNext={nextMission}
                            hintAction={
                                mission.fix
                                    ? {
                                          label: mission.fix.label,
                                          onClick: () => {
                                              mission.fix!.apply(h);
                                              setVersion(h.version);
                                              const f = mission.fix!.file;
                                              setOpenFile(f);
                                              setDraft(h.files[f] ?? "");
                                              setLines((l) => [...l, { kind: "info", text: "✏️ File updated. See the Files tab." }]);
                                          },
                                      }
                                    : undefined
                            }
                        />
                    )}
                    <Terminal
                        id="docker-cmd"
                        lines={lines}
                        input={input}
                        setInput={setInput}
                        onSubmit={submit}
                        inputRef={inputRef}
                        disabled={(!incident && phase !== "play") || busy}
                        placeholder={incident || phase === "play" ? "type a command… (Tab completes names)" : "answer the quiz to continue"}
                        quick={incident ? ["docker compose ps -a", "docker compose logs", "curl localhost:3005", "curl localhost:8080"] : ["docker ps -a", "docker images", "docker volume ls", "docker system df"]}
                        onHelp={() => setLines((l) => [...l, { kind: "cmd", text: "help" }, ...HELP])}
                        completions={completions}
                        prompt={
                            <>
                                captain@{incident ? "prod-1" : "laptop"} <span className="text-[#7dd3fc]">~/project</span>
                            </>
                        }
                    />
                </div>

                <div className="flex min-h-0 flex-col gap-2">
                    <div role="tablist" className="flex gap-2">
                        {(["laptop", "files"] as const).map((t) => (
                            <button
                                key={t}
                                type="button"
                                role="tab"
                                aria-selected={tab === t}
                                onClick={() => setTab(t)}
                                className={`rounded-full border-2 px-4 py-1 text-sm font-bold ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                            >
                                {t === "laptop" ? (incident ? "🖥 prod-1" : "💻 Laptop") : `📄 Files (${Object.keys(h.files).length})`}
                            </button>
                        ))}
                    </div>
                    {tab === "laptop" ? (
                        <LaptopView
                            host={h}
                            title={incident ? "🖥 Server prod-1" : "💻 Your laptop"}
                            onContainerClick={(c) => {
                                if (!incident && phase !== "play") return;
                                setInput(`docker logs ${c.name}`);
                                inputRef.current?.focus();
                            }}
                        />
                    ) : (
                        <FilesPanel
                            files={h.files}
                            openFile={openFile}
                            setOpenFile={setOpenFile}
                            draft={draft}
                            setDraft={setDraft}
                            onSave={(n, t) => {
                                h.writeFile(n, t);
                                setVersion(h.version);
                            }}
                            onDelete={(n) => h.deleteFile(n)}
                            onCreate={(n) => {
                                if (h.files[n] === undefined) h.writeFile(n, "");
                                setOpenFile(n);
                                setDraft(h.files[n]);
                            }}
                            newPlaceholder=".dockerignore"
                            empty={
                                <>
                                    <p>This is your project folder on the laptop. It&apos;s also the build context for docker build . (minus what .dockerignore leaves out).</p>
                                    <p className="mt-2">Open a file above, or type a name and press ＋.</p>
                                </>
                            }
                        />
                    )}
                </div>
            </div>
        </div>
    );
}

// ---------- the laptop picture ----------
const LAYER_COLORS = ["#93c5fd", "#86efac", "#fcd34d", "#f9a8d4", "#c4b5fd", "#fdba74", "#67e8f9", "#bef264", "#fda4af", "#a5b4fc"];
/** "arm64" or "amd64+arm64" */
const cpuLabel = (img: Image) => platformsOf(img).map((p) => p.split("/")[1]).join("+");
const colorFor = (id: string) => LAYER_COLORS[parseInt(id.slice(0, 6), 16) % LAYER_COLORS.length] ?? "#e5e7eb";

function stateStyle(c: Container): { label: string; cls: string } {
    if (c.state === "running") return { label: "Up", cls: "bg-[#22c55e] text-white" };
    if (c.state === "restarting") return { label: "Restarting", cls: "animate-pulse bg-[#f97316] text-white" };
    if (c.state === "exited") return { label: `Exited (${c.exitCode})`, cls: c.exitCode === 0 ? "bg-[#94a3b8] text-white" : "bg-[#dc2626] text-white" };
    if (c.state === "paused") return { label: "Paused", cls: "bg-[#a78bfa] text-white" };
    return { label: "Created", cls: "bg-[#60a5fa] text-white" };
}

function LaptopView({ host: h, title, onContainerClick }: { host: DockerHost; title: string; onContainerClick: (c: Container) => void }) {
    const published = h.containers.filter((c) => c.state === "running").flatMap((c) => c.ports.map((p) => ({ c, p })));
    const imgTotal = h.images.reduce((n, i) => n + h.imageSize(i), 0);
    const containers = [...h.containers].sort((a, b) => b.created - a.created);
    const maxSize = Math.max(1, ...h.images.map((i) => h.imageSize(i)));
    return (
        <section aria-label="Your laptop" className="flex min-h-80 flex-1 flex-col overflow-y-auto rounded-3xl border-4 border-[#1d63ed] bg-[linear-gradient(180deg,#0b2a5b,#0f3d7a)] p-4 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">{title} · 🐳 Docker Engine 27.3</h2>
                <span className="rounded-full bg-white/15 px-3 py-0.5 text-sm font-semibold" title="Disk used by images">
                    💽 images {fmtSize(imgTotal)}
                </span>
            </div>

            {/* Published ports */}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="font-bold">🔌 localhost</span>
                {published.length === 0 ? (
                    <span className="opacity-75">no ports published (nothing is reachable from the laptop)</span>
                ) : (
                    published.map(({ c, p }) => (
                        <span key={`${c.id}-${p.host}`} className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-xs">
                            {p.ip ?? ""}:{p.host} <span className="eks-flow">→</span> {c.name}:{p.container}
                        </span>
                    ))
                )}
            </div>

            {/* Containers */}
            <p className="mt-3 text-sm font-bold opacity-90">📦 Containers ({h.containers.length})</p>
            {containers.length === 0 ? (
                <p className="mt-1 text-sm opacity-70">None. docker run creates one.</p>
            ) : (
                <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {containers.map((c) => {
                        const st = stateStyle(c);
                        const lastLog = c.logs[c.logs.length - 1];
                        return (
                            <button key={c.id} type="button" onClick={() => onContainerClick(c)} title={`${statusOf(h, c)}. Tap to see its logs.`} className="eks-pop rounded-2xl bg-[#e8f1fa] p-2.5 text-left text-[#1e293b] hover:ring-2 hover:ring-[#fde047]">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="truncate font-bold">{c.name}</span>
                                    <span className={`shrink-0 rounded-full px-2 text-xs font-bold ${st.cls}`}>{st.label}</span>
                                </div>
                                <p className="truncate font-mono text-xs opacity-75">
                                    {c.imageRef} · {c.cmd.join(" ").slice(0, 40)}
                                </p>
                                <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
                                    {c.ports.map((p) => (
                                        <span key={p.host} className="rounded bg-[#bfdbfe] px-1.5">
                                            🔌 {p.host}→{p.container}
                                        </span>
                                    ))}
                                    {c.mounts.map((m) => (
                                        <span key={m.target} className="rounded bg-[#fde68a] px-1.5" title={m.target}>
                                            {m.type === "volume" ? "💾" : "📁"} {m.type === "volume" ? (m.source.length > 16 ? m.source.slice(0, 8) + "…" : m.source) : m.source.startsWith("/") ? m.source : `./${m.source}`}
                                            {m.readOnly ? " (ro)" : ""}
                                        </span>
                                    ))}
                                    {c.user !== "root" && <span className="rounded bg-[#bbf7d0] px-1.5">👤 {c.user}</span>}
                                    {(c.readOnlyRoot || c.capDrop?.includes("ALL")) && (
                                        <span className="rounded bg-[#bbf7d0] px-1.5" title={`${c.readOnlyRoot ? "read-only filesystem" : ""}${c.readOnlyRoot && c.capDrop?.length ? ", " : ""}${c.capDrop?.length ? `cap-drop ${c.capDrop.join(",")}` : ""}`}>
                                            🔒 locked down
                                        </span>
                                    )}
                                    {c.restart !== "no" && <span className="rounded bg-[#e9d5ff] px-1.5">🔁 {c.restart}</span>}
                                    {(c.networks.includes("host") || c.networks.includes("none")) && <span className="rounded bg-[#e0e7ff] px-1.5">🕸 {c.networks.includes("host") ? "host network" : "no network"}</span>}
                                    {c.oomKilled && <span className="rounded bg-[#fecaca] px-1.5">💥 OOMKilled</span>}
                                    {c.health && c.state === "running" && (
                                        <span className={`rounded px-1.5 ${c.health.status === "healthy" ? "bg-[#bbf7d0]" : c.health.status === "unhealthy" ? "bg-[#fecaca]" : "bg-[#fef9c3]"}`}>
                                            {c.health.status === "healthy" ? "❤️ healthy" : c.health.status === "unhealthy" ? "🤒 unhealthy" : "⏳ starting"}
                                        </span>
                                    )}
                                    {c.labels["com.docker.compose.project"] && <span className="rounded bg-[#e0e7ff] px-1.5">🎼 {c.labels["com.docker.compose.service"]}</span>}
                                </div>
                                {lastLog && <p className={`mt-1 truncate font-mono text-[10px] ${lastLog.err ? "text-[#b91c1c]" : "opacity-70"}`}>📜 {lastLog.text || " "}</p>}
                            </button>
                        );
                    })}
                </div>
            )}

            {/* Images */}
            <p className="mt-3 text-sm font-bold opacity-90">🗂 Images ({h.images.length}) · same colour = shared layer</p>
            <div className="mt-1.5 flex flex-col gap-1.5">
                {h.images.length === 0 && <p className="text-sm opacity-70">None yet. docker pull or docker run downloads them.</p>}
                {[...h.images]
                    .sort((a, b) => b.created - a.created)
                    .map((img) => {
                        const size = h.imageSize(img);
                        return (
                            <div key={img.id} className="flex items-center gap-2 text-xs">
                                <span className="w-36 shrink-0 truncate font-mono" title={img.tags.join(", ") || "<none>"}>
                                    {img.tags[0] ?? "<none>"}
                                    {img.tags.length > 1 ? ` +${img.tags.length - 1}` : ""}
                                </span>
                                <span className="flex h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10" title={`${img.layers.filter((l) => l.size > 0).length} layers`}>
                                    <span className="flex h-full" style={{ width: `${Math.max(4, Math.sqrt(size / maxSize) * 100)}%` }}>
                                        {img.layers
                                            .filter((l) => l.size > 0)
                                            .map((l, i) => (
                                                <span key={`${l.id}-${i}`} className="h-full border-r border-[#0b2a5b]" style={{ width: `${Math.max(3, (l.size / size) * 100)}%`, background: colorFor(l.id) }} title={`${l.createdBy.slice(0, 60)} (${fmtSize(l.size)})`} />
                                            ))}
                                    </span>
                                </span>
                                {img.built && (
                                    <span className="shrink-0 rounded bg-white/15 px-1 font-mono text-[10px]" title="CPU platforms this image can run on natively">
                                        {cpuLabel(img)}
                                    </span>
                                )}
                                <span className="w-14 shrink-0 text-right font-mono">{fmtSize(size)}</span>
                            </div>
                        );
                    })}
            </div>

            {/* Volumes and networks */}
            {(h.volumes.length > 0 || h.networks.some((n) => !n.builtin)) && (
                <div className="mt-3">
                    <p className="text-sm font-bold opacity-90">💾 Volumes & networks</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                        {h.volumes.map((v) => {
                            const users = h.containers.filter((c) => c.mounts.some((m) => m.source === v.name)).map((c) => c.name);
                            return (
                                <span key={v.name} className="rounded-xl bg-white/15 px-2.5 py-1" title={`${Object.keys(v.files).length} files`}>
                                    💾 <strong>{v.name.length > 20 ? v.name.slice(0, 12) + "…" : v.name}</strong> {users.length ? `· used by ${users.join(", ")}` : "· not in use"}
                                </span>
                            );
                        })}
                        {h.networks
                            .filter((n) => !n.builtin)
                            .map((n) => (
                                <span key={n.name} className="rounded-xl bg-white/15 px-2.5 py-1">
                                    🕸 <strong>{n.name}</strong> · {h.containers.filter((c) => c.networks.includes(n.name)).length} containers
                                </span>
                            ))}
                    </div>
                </div>
            )}

            {Object.keys(h.registry).length > 0 && (
                <div className="mt-3 text-xs">
                    <p className="text-sm font-bold opacity-90">☁️ Amazon ECR (111122223333, us-east-1)</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {Object.entries(h.registry).map(([ref, img]) => (
                            <span key={ref} className="rounded-xl bg-white/15 px-2.5 py-1 font-mono" title="CPU platforms in this image">
                                {ref.split("/").slice(1).join("/")} · {cpuLabel(img)}
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {h.aws.tasks.length > 0 && (
                <div className="mt-3 text-xs">
                    <p className="text-sm font-bold opacity-90">🚀 Amazon ECS · cluster captain (Fargate)</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {h.aws.tasks.slice(-6).map((t) => {
                            const st = ecsTaskStatus(h, t);
                            return (
                                <span key={t.arn} className={`rounded-xl px-2.5 py-1 font-mono ${st === "RUNNING" ? "bg-[#22c55e]/80" : st === "STOPPED" ? "bg-[#dc2626]/80" : "bg-white/15"}`} title={t.outcome.reason ?? t.image}>
                                    {t.family}:{t.revision} · {st}
                                </span>
                            );
                        })}
                    </div>
                </div>
            )}

            <p className="mt-3 text-xs opacity-80">Tap a container to see its logs. The layer bar shows each image&apos;s layers; images that share a layer store it once.</p>
        </section>
    );
}
