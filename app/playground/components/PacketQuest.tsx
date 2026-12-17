"use client";

import { useEffect, useRef, useState } from "react";
import { WORLDS, missions, rankFor, worldStart } from "../packet-quest/missions";
import { fmtIp } from "../packet-quest/ip";
import { buildHome, cloneNet, ping, type Device, type Net } from "../packet-quest/net";
import { check, emptyAnswer, netWith, pendingCommand, type Answer } from "../packet-quest/tasks";
import { normalize, runCommand } from "../packet-quest/terminal";
import { scenario, simulateTcp, type TcpResult } from "../packet-quest/tcp";
import { BitsLab } from "./packet/BitsLab";
import { CheatSheet } from "./packet/CheatSheet";
import { DeviceInfo, NetMap, StepList, TraceControls } from "./packet/NetMap";
import { PacketInspector } from "./packet/PacketInspector";
import { chime, loadSoundSetting, nope, saveSoundSetting, setSoundEnabled, unlockSound } from "./packet/sound";
import { Term } from "./packet/Term";
import { SegDetail, TcpTimeline } from "./packet/TcpTimeline";
import { TaskPanel, type ConfigTest } from "./packet/TaskPanel";
import { useTrace } from "./packet/useTrace";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase, type SimLine } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Tab = "map" | "tcp" | "bits" | "cheat";
type TcpView = { result: TcpResult; client: string; server: string; note: string; steps: number[] | null };

const SAVE_KEY = "packet-quest-v1";
/** Positions and names only. The live network is made fresh for every mission. */
const LAYOUT: Net = buildHome();
const LABELS: Record<string, string> = Object.fromEntries(LAYOUT.order.map((id) => [id, LAYOUT.devices[id].label]));
const FREE_HOSTS = ["PC1", "PC2", "PC3"];

function addrsOf(net: Net): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const id of net.order) {
        const d = net.devices[id];
        if (d.kind === "switch") out[id] = [`${d.ifaces.length} ports`];
        else out[id] = d.ifaces.map((i) => (i.ip === null ? "no IP" : fmtIp(i.ip)));
    }
    return out;
}

const DEMOS: { id: string; label: string; scn: Parameters<typeof scenario>[0]; note: string }[] = [
    { id: "clean", label: "A page load", scn: { request: 120, response: 300 }, note: "A clean conversation: handshake, one request, one response, close." },
    { id: "lost", label: "A lost segment", scn: { request: 300, response: 100, lose: [5], close: false }, note: "The second data segment is lost. Watch the duplicate ACK and the retransmission." },
    { id: "fast", label: "Fast retransmit", scn: { request: 500, response: 1, lose: [5], close: false, rto: 3000 }, note: "With three duplicate ACKs the sender resends at once, long before the 3000 ms timer." },
    { id: "refused", label: "Closed port", scn: { portOpen: false, close: false }, note: "Nothing listens on the port: the server answers the SYN with RST." },
    { id: "window", label: "Small window", scn: { request: 600, response: 1, serverWin: 200, close: false }, note: "The server only accepts 200 bytes at a time, so the client waits for ACKs." },
];

export default function PacketQuest() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [answer, setAnswer] = useState<Answer>(() => emptyAnswer(missions[0].task));
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
    const [tab, setTab] = useState<Tab>("map");
    const [soundOn, setSoundOn] = useState(true);
    const [tests, setTests] = useState<ConfigTest[]>([]);
    const [lines, setLines] = useState<Record<string, SimLine[]>>({});
    const [input, setInput] = useState("");
    const [history, setHistory] = useState<string[]>([]);
    const [freeHost, setFreeHost] = useState("PC1");
    const [addrs, setAddrs] = useState<Record<string, string[]>>(() => addrsOf(LAYOUT));
    const [info, setInfo] = useState<{ id: string; d: Device } | null>(null);
    const [tcp, setTcp] = useState<TcpView | null>(null);
    const [segSel, setSegSel] = useState<number | null>(null);
    const net = useRef<Net | null>(null);
    const trace = useTrace();
    const mission = missions[Math.min(step, missions.length - 1)];
    const task = mission.task;
    const play = phase === "play";

    function getNet(): Net {
        if (!net.current) net.current = buildHome();
        return net.current;
    }

    // ---------- sound setting and saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            const on = loadSoundSetting();
            setSoundOn(on);
            setSoundEnabled(on);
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

    function toggleSound() {
        unlockSound();
        const on = !soundOn;
        setSoundOn(on);
        setSoundEnabled(on);
        saveSoundSetting(on);
    }

    function goTo(index: number, keep?: Saved) {
        net.current = buildHome();
        setStep(index);
        setPhase("play");
        setAnswer(emptyAnswer(missions[index].task));
        setMessage(null);
        setShowHint(false);
        setPicked(null);
        setTests([]);
        setLines({});
        setInput("");
        setHistory([]);
        setInfo(null);
        setTcp(null);
        setSegSel(null);
        setAddrs(addrsOf(LAYOUT));
        setTab("map");
        trace.load([], false);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
    }

    // ---------- terminal ----------
    function run(host: string, line: string, counts: boolean) {
        unlockSound();
        const n = getNet();
        const text = normalize(line);
        setInput("");
        if (text === "clear") {
            setLines((l) => ({ ...l, [host]: [] }));
            return;
        }
        const r = runCommand(n, host, line);
        setLines((l) => ({ ...l, [host]: [...(l[host] ?? []), { kind: "cmd", text: line.trim() }, ...r.lines] }));
        setHistory((h) => [...h, line.trim()]);
        if (counts) setAnswer((a) => ({ ...a, cmds: [...(a.cmds ?? []), line.trim()] }));
        setAddrs(addrsOf(n));
        if (info) setInfo({ id: info.id, d: structuredClone(n.devices[info.id]) });
        if (r.steps.length) {
            trace.load(r.steps);
            setTab("map");
        }
        if (r.tcp) {
            setTcp({ result: r.tcp.result, client: r.tcp.client, server: r.tcp.server, note: "The TCP conversation of your curl command. Click an arrow to see its packet on the map.", steps: r.steps.map((s) => s.seg ?? -1) });
            setSegSel(null);
        }
    }

    function openDevice(id: string) {
        setInfo({ id, d: structuredClone(getNet().devices[id]) });
    }

    // ---------- tasks ----------
    function submit() {
        if (!play) return;
        unlockSound();
        const v = check(task, answer);
        if (v.ok) {
            setStars((n) => n + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
            setMessage({ ok: true, text: `🎉 Mission complete! ${mission.learned}` });
            chime();
        } else {
            setMessage({ ok: false, text: v.why });
            nope();
        }
    }

    function testConfig() {
        if (task.kind !== "config") return;
        unlockSound();
        const cfg = answer.cfg ?? task.start;
        const base = netWith(cfg);
        const out: ConfigTest[] = [];
        let shown = null as ReturnType<typeof ping> | null;
        for (const [from, to] of task.pings) {
            const toIp = base.devices[to].ifaces[0].ip;
            if (toIp === null) {
                out.push({ ok: false, text: `${LABELS[to]} has no address.` });
                continue;
            }
            const r = ping(cloneNet(base), from, toIp);
            const bad = r.kind !== "reply";
            out.push({ ok: !bad, text: `${LABELS[from]} → ${LABELS[to]}: ${r.kind === "reply" ? `reply (ttl ${r.ttl})` : r.kind === "noroute" ? "no route (check the gateway and mask)" : r.kind === "timeout" ? "no answer" : r.kind}` });
            if (!shown || (bad && shown.kind === "reply")) shown = r;
        }
        setTests(out);
        setAddrs(addrsOf(base));
        if (shown) {
            trace.load(shown.steps);
            setTab("map");
        }
    }

    function hintDo() {
        if (task.kind === "terminal") {
            const next = pendingCommand(task, answer.cmds ?? []);
            if (next) setInput(next);
            else setAnswer((a) => ({ ...a, ask: mission.solution.ask ?? "" }));
            return;
        }
        setAnswer(mission.solution);
        if (task.kind === "config") setTests([]);
    }

    function answerQuiz(i: number) {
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
        goTo(step + 1);
    }
    function restart() {
        localStorage.removeItem(SAVE_KEY);
        setStars(0);
        setQuizStars(0);
        goTo(0);
    }

    function showTcpDemo(scn: Parameters<typeof scenario>[0], note: string) {
        setTcp({ result: simulateTcp(scenario(scn)), client: "Client", server: "Server", note, steps: null });
        setSegSel(null);
    }
    function pickSeg(i: number) {
        setSegSel(i);
        if (!tcp?.steps) return;
        const at = trace.steps.findIndex((s) => s.seg === i && s.kind === "hop");
        if (at >= 0) trace.seek(at);
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Network Master!"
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

    // the packet to open: the frame of the current step, or of the last hop before it
    let frame = trace.steps[trace.pos]?.frame;
    for (let i = trace.pos; !frame && i >= 0; i--) frame = trace.steps[i]?.frame;

    const termHost = task.kind === "terminal" ? task.host : freeHost;
    const terminal = (
        <Term
            host={termHost}
            hosts={task.kind === "terminal" ? [task.host] : FREE_HOSTS}
            labels={LABELS}
            lines={lines[termHost] ?? []}
            input={input}
            history={history}
            onInput={setInput}
            onRun={(c) => run(termHost, c, task.kind === "terminal" && play)}
            onHost={task.kind === "terminal" ? undefined : setFreeHost}
            onClear={() => setLines((l) => ({ ...l, [termHost]: [] }))}
            compact
        />
    );

    const tabBtn = (t: Tab, label: string) => (
        <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`min-h-10 rounded-full border-2 px-3 text-sm font-semibold ${tab === t ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}>
            {label}
        </button>
    );

    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="📦"
                title="Packet Quest"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. You keep your stars."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
                extra={
                    <button type="button" onClick={toggleSound} aria-pressed={soundOn} className="min-h-9 rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Sound on or off">
                        {soundOn ? "🔊 Sound" : "🔇 Muted"}
                    </button>
                }
            />
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Each mission starts with a fresh network, so you can start anywhere."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid items-start gap-4 lg:grid-cols-2">
                <div className="space-y-3">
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
                        onAnswer={answerQuiz}
                        onNext={nextMission}
                        hintAction={{ label: task.kind === "terminal" ? "⌨ Type the next command for me" : "✏ Fill it in for me", onClick: hintDo }}
                    />
                    <section className="card-pop space-y-3 p-4" aria-label="Task">
                        <TaskPanel task={task} answer={answer} setAnswer={setAnswer} off={!play} seed={step + 1} terminal={task.kind === "terminal" ? terminal : undefined} tests={tests} onTest={testConfig} onSubmit={submit} />
                        {play && (
                            <button type="button" onClick={submit} className="btn-chunky btn-chunky-primary w-full">
                                ✔ Check my answer
                            </button>
                        )}
                        {message && (
                            <p role="status" aria-live="polite" className={`rounded-xl px-3 py-2 text-sm font-semibold ${message.ok ? "bg-mint/30" : "bg-sunny/30"}`}>
                                {message.ok ? message.text : `🤔 ${message.text}`}
                            </p>
                        )}
                    </section>
                </div>

                <div className="space-y-3">
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Views">
                        {tabBtn("map", "🗺 Network")}
                        {tabBtn("tcp", "⏱ TCP timeline")}
                        {tabBtn("bits", "🔌 Cable lab")}
                        {tabBtn("cheat", "📖 Cheat sheet")}
                    </div>

                    {tab === "map" && (
                        <div className="space-y-3">
                            <NetMap layout={LAYOUT} addrs={addrs} trace={trace} selected={info?.id ?? null} onDevice={openDevice} />
                            <TraceControls trace={trace} />
                            {trace.steps[trace.pos] && (
                                <p aria-live="polite" className="rounded-xl bg-card px-3 py-2 text-sm font-semibold">
                                    {trace.steps[trace.pos].text}
                                </p>
                            )}
                            <StepList trace={trace} layout={LAYOUT} />
                            <div className="rounded-2xl bg-[#111c33] p-3">
                                <p className="mb-2 text-sm font-bold text-[#93c5fd]">📦 Inside the packet</p>
                                <PacketInspector frame={frame} />
                            </div>
                            {info && <DeviceInfo d={info.d} />}
                            {!info && <p className="text-xs text-muted-foreground">Tip: click a device on the map to see its MAC table, ARP cache, NAT table or DNS cache.</p>}
                            {task.kind !== "terminal" && terminal}
                        </div>
                    )}

                    {tab === "tcp" && (
                        <div className="space-y-3">
                            <div className="flex flex-wrap gap-2">
                                {task.kind === "tcpseq" && (
                                    <button type="button" onClick={() => showTcpDemo(task.scenario, "This is the conversation of the mission. Study the numbers, then answer on the left.")} className="min-h-10 rounded-full border-2 border-primary bg-primary/15 px-3 text-sm font-semibold">
                                        👀 Watch this mission&apos;s conversation
                                    </button>
                                )}
                                {DEMOS.map((d) => (
                                    <button key={d.id} type="button" onClick={() => showTcpDemo(d.scn, d.note)} className="min-h-10 rounded-full border-2 border-border bg-card px-3 text-sm font-semibold hover:bg-accent">
                                        {d.label}
                                    </button>
                                ))}
                            </div>
                            {tcp ? (
                                <>
                                    <p className="text-sm">{tcp.note}</p>
                                    <TcpTimeline result={tcp.result} selected={segSel} onSelect={pickSeg} clientName={tcp.steps ? LABELS[tcp.client] : tcp.client} serverName={tcp.steps ? LABELS[tcp.server] : tcp.server} />
                                    <SegDetail s={segSel === null ? undefined : tcp.result.segs[segSel]} />
                                    <p className="text-xs text-muted-foreground">
                                        Outcome: {tcp.result.outcome}. Retransmissions: {tcp.result.retransmissions}. Solid arrows arrived, dashed arrows are resends, ✖ is a lost segment. The yellow words are the TCP states.
                                    </p>
                                </>
                            ) : (
                                <p className="text-sm text-muted-foreground">Pick a demo above, or run curl in the terminal to see its TCP conversation here.</p>
                            )}
                        </div>
                    )}

                    {tab === "bits" && (
                        <div className="rounded-2xl bg-[#111c33] p-4">
                            <BitsLab />
                        </div>
                    )}

                    {tab === "cheat" && (
                        <div className="rounded-2xl bg-[#111c33] p-3">
                            <CheatSheet />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
