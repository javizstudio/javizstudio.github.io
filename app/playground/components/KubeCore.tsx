"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { CheatSheet } from "./kube/CheatSheet";
import { ClusterView } from "./kube/ClusterView";
import { CourseDone, CourseOutline, CourseTopBar, FilesPanel, MissionCard, SavedBanner, Terminal, type Phase } from "./sim";
import { startMission, type Game } from "../kube-core/game";
import { HELP } from "../kube-core/kubectl";
import { WORLDS, missions, rankFor, worldStart } from "../kube-core/missions";
import { info, type Line, type Obj } from "../kube-core/model";

type Tab = "cluster" | "files" | "cheat";
type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "kube-core-v1";
const TICK_MS = 1000;

const WELCOME: Line[] = [
    info('Connected to the practice cluster "kube-core" (a simulation in your browser, nothing real is created).'),
    info("Type a command and press Enter. k is short for kubectl. Type help for the list. The cluster keeps running while you read."),
];

function intro(index: number, files: string[]): Line[] {
    const lines: Line[] = [...WELCOME];
    if (files.length) lines.push(info(`📄 Starter files are in the Files tab: ${files.join(", ")}`));
    void index;
    return lines;
}

export default function KubeCore() {
    const [game, setGame] = useState<Game>(() => startMission(missions[0], 0));
    const [, setVersion] = useState(0);
    const [lines, setLines] = useState<Line[]>(() => intro(0, Object.keys(missions[0].files ?? {})));
    const [input, setInput] = useState("");
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [tab, setTab] = useState<Tab>("cluster");
    const [openFile, setOpenFile] = useState<string | null>(null);
    const [draft, setDraft] = useState("");
    const [showSystem, setShowSystem] = useState(false);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [paused, setPaused] = useState(false);
    const [fast, setFast] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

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
    const complete = () => {
        if (phase !== "play" || !mission.check(c)) return;
        setLines((l) => [...l, info(`🎉 Mission complete! ${mission.learned}`)]);
        setStars((s) => s + (showHint ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
    };

    const onTick = useEffectEvent(() => {
        if (paused) return;
        for (let i = 0; i < (fast ? 3 : 1); i++) c.tick();
        setVersion(c.version);
        complete();
    });

    useEffect(() => {
        const id = setInterval(() => onTick(), TICK_MS);
        return () => clearInterval(id);
    }, []);

    function skip() {
        for (let i = 0; i < 6; i++) c.tick();
        setVersion(c.version);
        setLines((l) => [...l, info(`⏩ 30 seconds passed (cluster time is now ${Math.floor(c.now / 60)}m${String(c.now % 60).padStart(2, "0")}s).`)]);
        complete();
    }

    // ---------- missions ----------
    function loadMission(index: number, keep?: Saved) {
        const m = missions[index];
        const g = startMission(m, index);
        setGame(g);
        setStep(index);
        setPhase("play");
        setShowHint(false);
        setPicked(null);
        setInput("");
        setOpenFile(null);
        setDraft("");
        setSaved(null);
        setTab("cluster");
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        const files = Object.keys(m.files ?? {});
        setLines([...intro(index, files), info(`${WORLDS[m.world].icon} World ${m.world + 1}: ${WORLDS[m.world].title}`)]);
        if (files.length) {
            setOpenFile(files[0]);
            setDraft(g.cluster.files[files[0]]);
        }
        setTimeout(() => inputRef.current?.focus(), 0);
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
        loadMission(step + 1);
    }

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        setStars(0);
        setQuizStars(0);
        loadMission(0);
    }

    // ---------- commands ----------
    function submit(raw: string) {
        const cmd = raw.trim();
        if (!cmd || phase !== "play") return;
        const res = game.shell.exec(cmd);
        setInput("");
        setVersion(c.version);
        if (res.clear) {
            setLines([]);
            return;
        }
        setLines((l) => [...l, { kind: "cmd" as const, text: cmd }, ...res.lines].slice(-500));
        const target = res.openFile ?? res.lines.map((x) => /^Saved to (\S+)\./.exec(x.text)?.[1]).find(Boolean);
        if (target) {
            setOpenFile(target);
            setDraft(c.files[target] ?? "");
            if (res.openFile) setTab("files");
        }
        complete();
    }

    function saveFile(name: string, text: string, apply = false) {
        c.writeFile(name, text);
        setVersion(c.version);
        if (apply) {
            setTab("cluster");
            submit(`kubectl apply -f ${name}`);
        }
    }

    const completions = () => [...c.objs.filter((o) => ["Pod", "Deployment", "Service", "Node", "Namespace", "ConfigMap", "Secret"].includes(o.kind)).map((o) => o.metadata.name), ...Object.keys(c.files)];

    const fillPod = (pod: Obj) => {
        if (phase !== "play") return;
        const ns = pod.metadata.namespace === c.currentNamespace ? "" : ` -n ${pod.metadata.namespace}`;
        setInput(`kubectl describe pod ${pod.metadata.name}${ns}`);
        inputRef.current?.focus();
    };

    const maxStars = missions.length * 3;
    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Kubernetes Hero!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                        🔄 Play again
                    </button>
                }
            />
        );
    }

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="☸"
                title="Kube Core"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => loadMission(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. You keep your stars."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Every mission starts on a fresh practice cluster that is already set up for it, so you can start any world."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        loadMission(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => loadMission(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[38rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                {/* LEFT: mission and terminal */}
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-hidden">
                    <MissionCard
                        mission={mission}
                        worlds={WORLDS}
                        step={step}
                        total={missions.length}
                        phase={phase}
                        hint={mission.hint}
                        hintIsCommand={false}
                        showHint={showHint}
                        onShowHint={() => setShowHint(true)}
                        onUseHint={() => {}}
                        picked={picked}
                        onAnswer={answer}
                        onNext={nextMission}
                    />
                    <Terminal
                        id="kube-cmd"
                        lines={lines}
                        input={input}
                        setInput={setInput}
                        onSubmit={submit}
                        inputRef={inputRef}
                        disabled={phase !== "play"}
                        placeholder={phase === "play" ? "type a command… (Tab completes names)" : "answer the quiz to continue"}
                        quick={["kubectl get pods", "kubectl get nodes", "kubectl get deploy,svc", "kubectl get events"]}
                        onHelp={() => setLines((l) => [...l, { kind: "cmd" as const, text: "help" }, ...HELP.map((t) => info(t))])}
                        completions={completions}
                        prompt={
                            <>
                                captain@kube-core <span className="text-[#7dd3fc]">({c.currentNamespace})</span>
                            </>
                        }
                    />
                </div>

                {/* RIGHT: live cluster, files, cheat sheet */}
                <div className="flex min-h-0 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <div role="tablist" className="flex gap-2">
                            {(["cluster", "files", "cheat"] as const).map((t) => (
                                <button
                                    key={t}
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === t}
                                    onClick={() => setTab(t)}
                                    className={`rounded-full border-2 px-3 py-1 text-sm font-bold ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                                >
                                    {t === "cluster" ? "🗺 Cluster" : t === "files" ? `📄 Files (${Object.keys(c.files).length})` : "📚 Cheat sheet"}
                                </button>
                            ))}
                        </div>
                        <div className="ml-auto flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => setPaused((p) => !p)} aria-pressed={paused} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Pause or resume cluster time">
                                {paused ? "▶ Resume" : "⏸ Pause"}
                            </button>
                            <button type="button" onClick={() => setFast((f) => !f)} aria-pressed={fast} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Run cluster time 3 times faster">
                                {fast ? "3× speed" : "1× speed"}
                            </button>
                            <button type="button" onClick={skip} disabled={phase !== "play"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40" title="Jump 30 seconds ahead">
                                ⏩ +30 s
                            </button>
                        </div>
                    </div>
                    {tab === "cluster" && <ClusterView cluster={c} showSystem={showSystem} onToggleSystem={() => setShowSystem((s) => !s)} onPodPick={fillPod} />}
                    {tab === "files" && (
                        <FilesPanel
                            files={c.files}
                            openFile={openFile}
                            setOpenFile={setOpenFile}
                            draft={draft}
                            setDraft={setDraft}
                            onSave={(n, t) => saveFile(n, t)}
                            onDelete={(n) => {
                                c.deleteFile(n);
                                setVersion(c.version);
                            }}
                            onCreate={(n) => {
                                if (c.files[n] === undefined) c.writeFile(n, "");
                                setOpenFile(n);
                                setDraft(c.files[n]);
                            }}
                            applyLabel={() => "Save & kubectl apply"}
                            onApply={(n, t) => saveFile(n, t, true)}
                            applyDisabled={phase !== "play"}
                            empty={
                                <>
                                    <p>No file open.</p>
                                    <p className="mt-2">
                                        Save YAML from the terminal, for example <code className="text-[#7dd3fc]">kubectl create deployment web --image=nginx --dry-run=client -o yaml &gt; web.yaml</code>, or type a name above and press ＋.
                                    </p>
                                </>
                            }
                        />
                    )}
                    {tab === "cheat" && (
                        <CheatSheet
                            onUse={(cmd) => {
                                setInput(cmd);
                                inputRef.current?.focus();
                            }}
                        />
                    )}
                </div>
            </div>
        </div>
    );
}
