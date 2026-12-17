"use client";

import { useEffect, useState } from "react";
import { CHEATS, WORLDS, missions, rankFor, worldStart, type Answer, type Mission } from "../bitcoin-lab/missions";
import { isMuted, loadMuted, setMuted, sfx, unlock } from "../bitcoin-lab/sound";
import { ByzLab, CopyLab, OrderLab } from "./bitcoin/WorldOne";
import { ChainLab, HashLab, MerkleLab, ProofLab } from "./bitcoin/HashLabs";
import { AddressLab, Bech32Lab, KeyLab, SignLab } from "./bitcoin/KeyLabs";
import { RejectsLab, ScriptLab, TxLab } from "./bitcoin/TxLabs";
import { AdjustLab, CoinbaseLab, HeaderLab, MineLab, SupplyLab, TargetLab } from "./bitcoin/MiningLabs";
import { AttackLab, ForkLab, ValidateLab, WorkLab } from "./bitcoin/ChainLabs";
import { ChannelLab, FeesLab, ScamsLab, SeedLab } from "./bitcoin/WalletLabs";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Saved = { step: number; stars: number; quizStars: number };
type Tab = "lab" | "cheat";
type Verdict = { ok: boolean; text: string } | null;

const SAVE_KEY = "bitcoin-lab-v1";

function Lab({ mission, onAnswer }: { mission: Mission; onAnswer: (a: Answer) => void }) {
    const p = { mission, onAnswer };
    switch (mission.lab) {
        case "copy":
            return <CopyLab {...p} />;
        case "order":
            return <OrderLab {...p} />;
        case "byz":
            return <ByzLab {...p} />;
        case "hash":
            return <HashLab {...p} />;
        case "chain":
            return <ChainLab {...p} />;
        case "merkle":
            return <MerkleLab {...p} />;
        case "proof":
            return <ProofLab {...p} />;
        case "key":
            return <KeyLab {...p} />;
        case "address":
            return <AddressLab {...p} />;
        case "bech32":
            return <Bech32Lab {...p} />;
        case "sign":
            return <SignLab {...p} />;
        case "tx":
            return <TxLab {...p} />;
        case "rejects":
            return <RejectsLab {...p} />;
        case "script":
            return <ScriptLab {...p} />;
        case "header":
            return <HeaderLab {...p} />;
        case "mine":
            return <MineLab {...p} />;
        case "target":
            return <TargetLab {...p} />;
        case "adjust":
            return <AdjustLab {...p} />;
        case "supply":
            return <SupplyLab {...p} />;
        case "coinbase":
            return <CoinbaseLab {...p} />;
        case "work":
            return <WorkLab {...p} />;
        case "fork":
            return <ForkLab {...p} />;
        case "attack":
            return <AttackLab {...p} />;
        case "validate":
            return <ValidateLab {...p} />;
        case "seed":
            return <SeedLab {...p} />;
        case "fees":
            return <FeesLab {...p} />;
        case "channel":
            return <ChannelLab {...p} />;
        case "scams":
            return <ScamsLab {...p} />;
    }
}

function CheatSheet() {
    return (
        <div className="space-y-4 p-1">
            {CHEATS.map((sec) => (
                <section key={sec.title}>
                    <h3 className="mb-1 text-sm font-bold uppercase tracking-wide text-muted-foreground">{sec.title}</h3>
                    <dl className="space-y-1.5 text-sm">
                        {sec.items.map((it) => (
                            <div key={it.term} className="rounded-xl border border-border bg-background px-3 py-1.5">
                                <dt className="font-bold">{it.term}</dt>
                                <dd className="text-muted-foreground">{it.text}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            ))}
            <p className="rounded-xl border-2 border-coral bg-coral/15 px-3 py-2 text-sm">
                🛡 <b>Safety.</b> Anyone who asks for your seed phrase or private key is a scammer. &quot;Guaranteed returns&quot;, &quot;doublers&quot; and unsolicited &quot;support&quot; are scams. This course explains how Bitcoin works. It is education, not financial advice, and it does not tell you what to buy or sell.
            </p>
        </div>
    );
}

export default function BitcoinLab() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [answer, setAnswer] = useState<Answer>(missions[0].start);
    const [verdict, setVerdict] = useState<Verdict>(null);
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [tab, setTab] = useState<Tab>("lab");
    const [muted, setMutedState] = useState(false);
    const [labKey, setLabKey] = useState(0);
    const mission = missions[Math.min(step, missions.length - 1)];

    // ---------- progress and sound preference in localStorage ----------
    useEffect(() => {
        const t = setTimeout(() => {
            setMutedState(loadMuted());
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

    function goTo(index: number, keep?: Saved) {
        setStep(index);
        setPhase("play");
        setAnswer(missions[index].start);
        setVerdict(null);
        setShowHint(false);
        setPicked(null);
        setTab("lab");
        setLabKey((k) => k + 1);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
    }

    function check() {
        const r = mission.check(answer);
        if (r === null) {
            sfx.chime();
            setVerdict({ ok: true, text: `🎉 Mission complete! ${mission.learned}` });
            setStars((n) => n + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        } else {
            sfx.thud();
            setVerdict({ ok: false, text: r });
        }
    }
    function pickAnswer(i: number) {
        if (picked !== null) return;
        setPicked(i);
        if (i === mission.quiz.answer) {
            setQuizStars((s) => s + 1);
            sfx.chime();
        } else sfx.thud();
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
    function toggleSound() {
        unlock();
        const next = !isMuted();
        setMuted(next);
        setMutedState(next);
        if (!next) sfx.click();
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You understand how Bitcoin works!"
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
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5" onPointerDown={unlock}>
            <CourseTopBar
                icon="🪙"
                title="Bitcoin Lab"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                extra={
                    <button type="button" onClick={toggleSound} aria-pressed={!muted} aria-label={muted ? "Sound is off. Turn it on" : "Sound is on. Turn it off"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg font-semibold hover:bg-accent">
                        {muted ? "🔇" : "🔊"}
                    </button>
                }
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
                    rebuildNote="Every mission is self-contained, so you can start any world."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}
            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:h-[calc(100vh-9.5rem)] lg:min-h-[36rem] lg:flex-none lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto">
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
                        onAnswer={pickAnswer}
                        onNext={nextMission}
                    />
                    {phase === "play" && (
                        <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                            ✅ Check my answer
                        </button>
                    )}
                    <section aria-label="Result" aria-live="polite" className="rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
                        {!verdict && <p className="text-[#94a3b8]">Play with the lab on the right. When you think the goal is met, press ✅ Check my answer.</p>}
                        {verdict && <p className={verdict.ok ? "text-[#86efac]" : "text-[#fde68a]"}>{verdict.ok ? verdict.text : `🤔 ${verdict.text}`}</p>}
                    </section>
                    <p className="text-xs text-muted-foreground">Education only, not financial advice. This course explains how the technology works. It says nothing about prices and never tells you to buy or sell.</p>
                </div>

                <section aria-label="Lab" className="card-pop flex min-h-80 flex-col overflow-hidden lg:min-h-0">
                    <div className="flex items-center gap-2 border-b-2 border-border bg-muted/60 px-3 py-2">
                        {(["lab", "cheat"] as const).map((t) => (
                            <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                                {t === "lab" ? "🧪 Lab" : "📖 Cheat sheet"}
                            </button>
                        ))}
                    </div>
                    <div className="flex-1 overflow-y-auto p-3">{tab === "lab" ? <Lab key={`${mission.id}-${labKey}`} mission={mission} onAnswer={setAnswer} /> : <CheatSheet />}</div>
                </section>
            </div>
        </div>
    );
}
