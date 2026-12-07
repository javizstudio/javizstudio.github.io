"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ACCOUNT_ID, AwsAccount, AwsShell, CONFIG_RULES, HELP, INSTANCE_TYPES, REGIONS, isPublicSubnet, publicDns, targetHealth, type ExecResult, type Instance } from "@/lib/aws-sim";
import { WORLDS, missions, rankFor, worldStart } from "../aws-captain/missions";
import { accountAt, prepareMission } from "../aws-captain/game";
import { questions } from "../aws-captain/questions";
import { CourseDone, CourseOutline, CourseTopBar, FilesPanel, MissionCard, QuestionRound, SavedBanner, Terminal, type Phase, type SimLine } from "./sim";

type Game = { account: AwsAccount; shell: AwsShell };
type Tab = "account" | "files";
type Saved = { step: number; stars: number; quizStars: number };

const SAVE_KEY = "aws-captain-progress-v1";
const TICK_MS = 1000;
const WELCOME: SimLine[] = [
    { kind: "info", text: "This is a practice AWS account, simulated in your browser: nothing real is created and nothing costs money." },
    { kind: "info", text: "Type a command and press Enter. Type help for the list." },
];
const isCommand = (h: string) => /^(aws|export|cat|ls|unset) /.test(h);
const newGame = (): Game => {
    const account = new AwsAccount();
    return { account, shell: new AwsShell(account) };
};

export default function AwsCaptain() {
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
    const [tab, setTab] = useState<Tab>("account");
    const [openFile, setOpenFile] = useState<string | null>(null);
    const [draft, setDraft] = useState("");
    const [saved, setSaved] = useState<Saved | null>(null);
    const [busy, setBusy] = useState(false);
    const [showOutline, setShowOutline] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    const mission = missions[Math.min(step, missions.length - 1)];
    const a = game.account;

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
        if (phase !== "play" || !mission.check(a, res)) return;
        setLines((l) => [...l, { kind: "info", text: `🎉 Mission complete! ${mission.learned}` }]);
        setStars((s) => s + (showHint ? 1 : 2));
        setPhase("quiz");
        setPicked(null);
    };

    const onTick = useEffectEvent(() => {
        a.tick();
        setVersion(a.version);
        complete(last);
    });

    useEffect(() => {
        const id = setInterval(() => onTick(), TICK_MS);
        return () => clearInterval(id);
    }, []);

    const onFirstLoad = useEffectEvent(() => startMission(game, 0));
    useEffect(() => {
        onFirstLoad();
    }, []);

    function startMission(g: Game, index: number) {
        const m = missions[index];
        if (!m) return;
        const before = new Set(Object.keys(g.account.files));
        prepareMission(g.account, m);
        const added = Object.keys(g.account.files).filter((f) => !before.has(f));
        if (added.length) {
            setLines((l) => [...l, { kind: "info", text: `📄 New in your home folder (Files tab): ${added.join(", ")}` }]);
            setOpenFile(added[0]);
            setDraft(g.account.files[added[0]]);
        }
    }

    // ---------- commands ----------
    function submit(raw: string) {
        const cmd = raw.trim();
        if (!cmd || phase !== "play") return;
        const res = game.shell.exec(cmd);
        setInput("");
        setVersion(a.version);
        if (res.clear) {
            setLines([]);
            return;
        }
        setLines((l) => [...l, { kind: "cmd" as const, text: cmd }, ...res.lines].slice(-500));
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
            const g = index === 0 ? newGame() : accountAt(index);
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
            setLines([...WELCOME, ...(index > 0 ? [{ kind: "info" as const, text: `⏩ Your account has been set up as if you finished missions 1 to ${index}.` }] : [])]);
            startMission(g, index);
            setBusy(false);
            setTimeout(() => inputRef.current?.focus(), 0);
        }, 20);
    }

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        jumpTo(0);
    }

    function roundPassed(score: number) {
        a.memo[`round:${mission.id}`] = score;
        setVersion(a.version + 1);
        complete(undefined);
    }

    const n = a.net;
    const completions = () => [...a.users.map((u) => u.name), ...a.groups.map((g) => g.name), ...a.roles.map((r) => r.name), ...a.buckets.map((b) => `s3://${b.name}`), ...REGIONS.map((r) => r.name), ...Object.keys(a.files).map((f) => `file://${f}`), ...n.instances.filter((i) => i.state !== "terminated").map((i) => i.id), ...n.vpcs.map((v) => v.id), ...n.subnets.map((x) => x.id), ...n.sgs.map((g) => g.id), ...n.igws.map((g) => g.id), ...n.routeTables.map((r) => r.id), ...n.nats.map((x) => x.id), ...n.lbs.map((l) => l.dns), ...n.tgs.map((t) => t.arn)];
    const hintText = typeof mission.hint === "function" ? mission.hint(a) : mission.hint;
    const maxStars = missions.length * 3;
    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const profile = a.env.AWS_PROFILE ?? "default";
    const region = a.env.AWS_REGION ?? a.ini(".aws/config")[profile]?.region ?? "no region";

    if (phase === "done") {
        return (
            <CourseDone
                heading="Worlds 1 to 12 done!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <button type="button" onClick={restart} className="btn-chunky btn-chunky-primary">
                        🔄 Play again
                    </button>
                }
            />
        );
    }

    const fix = mission.fix;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="☁"
                title="AWS Captain"
                terminalLab="aws"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={busy}
                onPickWorld={(w) => jumpTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. Your account is set up as if you finished the earlier missions."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={busy}
                    rebuildNote="Starting a world sets up your account as if you'd finished the worlds before it."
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
                    {mission.round && phase === "play" ? (
                        <section className="card-pop shrink-0 p-4 lg:max-h-[70%] lg:overflow-y-auto" aria-live="polite">
                            <div className="flex items-start gap-3">
                                <span aria-hidden="true" className="text-3xl leading-none">
                                    {mission.icon}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-muted-foreground">
                                        {WORLDS[mission.world].icon} World {mission.world + 1}: {WORLDS[mission.world].title} · Mission {step + 1}/{missions.length} · {mission.title}
                                    </p>
                                    <p className="text-base">{mission.story}</p>
                                </div>
                            </div>
                            <QuestionRound key={mission.id} title={mission.round.title} questions={questions(mission.round.ids)} pass={mission.round.pass} onPass={roundPassed} />
                        </section>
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
                                fix
                                    ? {
                                          label: fix.label,
                                          onClick: () => {
                                              fix.apply(a);
                                              setVersion(a.version);
                                              setOpenFile(fix.file);
                                              setDraft(a.files[fix.file] ?? "");
                                              setLines((l) => [...l, { kind: "info", text: "✏️ File updated. See the Files tab." }]);
                                          },
                                      }
                                    : undefined
                            }
                        />
                    )}
                    <Terminal
                        id="aws-cmd"
                        lines={lines}
                        input={input}
                        setInput={setInput}
                        onSubmit={submit}
                        inputRef={inputRef}
                        disabled={phase !== "play" || busy}
                        placeholder={phase === "play" ? "type a command… (Tab completes names)" : "answer the quiz to continue"}
                        quick={["aws sts get-caller-identity", "aws configure list", "aws s3 ls", "aws ec2 describe-instances --output table --query 'Reservations[].Instances[].[Tags[0].Value,State.Name,Placement.AvailabilityZone]'"]}
                        onHelp={() => setLines((l) => [...l, { kind: "cmd", text: "help" }, ...HELP])}
                        completions={completions}
                        prompt={
                            <>
                                captain@laptop <span className="text-[#7dd3fc]">~</span> <span className="text-[#fde047]">({profile} · {region})</span>
                            </>
                        }
                    />
                </div>

                <div className="flex min-h-0 flex-col gap-2">
                    <div role="tablist" className="flex gap-2">
                        {(["account", "files"] as const).map((t) => (
                            <button
                                key={t}
                                type="button"
                                role="tab"
                                aria-selected={tab === t}
                                onClick={() => setTab(t)}
                                className={`rounded-full border-2 px-4 py-1 text-sm font-bold ${tab === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
                            >
                                {t === "account" ? "☁ Account" : `📄 Files (${Object.keys(a.files).length})`}
                            </button>
                        ))}
                    </div>
                    {tab === "account" ? (
                        <AccountView
                            account={a}
                            region={region}
                            onRootMfa={() => {
                                a.consoleEnableRootMfa();
                                setVersion(a.version);
                                setLines((l) => [...l, { kind: "info", text: "🖥 Console: IAM → Security credentials → Assign MFA device → Authenticator app. Two codes in a row, and the root user now has MFA." }]);
                                complete(undefined);
                            }}
                            onSupportPlan={() => {
                                a.consoleSetSupportPlan("Business");
                                setVersion(a.version);
                                setLines((l) => [...l, { kind: "info", text: "🖥 Console: Support Center → Support plans → Business → Change plan. It applies right away and is billed monthly." }]);
                                complete(undefined);
                            }}
                        />
                    ) : (
                        <FilesPanel
                            files={a.files}
                            openFile={openFile}
                            setOpenFile={setOpenFile}
                            draft={draft}
                            setDraft={setDraft}
                            onSave={(n, t) => {
                                a.writeFile(n, t);
                                setVersion(a.version);
                            }}
                            onDelete={(n) => a.deleteFile(n)}
                            onCreate={(n) => {
                                if (a.files[n] === undefined) a.writeFile(n, "");
                                setOpenFile(n);
                                setDraft(a.files[n]);
                            }}
                            newPlaceholder="policy.json"
                            empty={
                                <>
                                    <p>Your home folder on the laptop. ~/.aws/config and ~/.aws/credentials are where the AWS CLI keeps its profiles. Policy documents you write go here too (use them with file://name.json).</p>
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

// ---------- the account picture ----------
const GEOS = ["North America", "South America", "Europe", "Middle East", "Africa", "Asia Pacific"] as const;

function AccountView({ account: a, region, onRootMfa, onSupportPlan }: { account: AwsAccount; region: string; onRootMfa: () => void; onSupportPlan: () => void }) {
    const rootMfa = a.mfaActive({ kind: "root" });
    const rootKeys = a.keys.filter((k) => k.owner.kind === "root").length;
    const keysOf = (name: string) => a.keys.filter((k) => k.owner.kind === "user" && k.owner.name === name).length;
    const enabling = (a.memo.enabling as Record<string, number> | undefined) ?? {};
    const recent = [...a.trail].sort((x, y) => y.time - x.time).slice(0, 4);
    const rules = a.config.recording ? a.config.rules : [];
    const who = (id: (typeof a.trail)[number]["identity"]) => (id.kind === "root" ? "root" : id.kind === "user" ? id.name : `role/${id.name}`);
    return (
        <section aria-label="Your AWS account" className="flex min-h-80 flex-1 flex-col overflow-y-auto rounded-3xl border-4 border-[#ff9900] bg-[linear-gradient(180deg,#161e2d,#232f3e)] p-4 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">☁ AWS account {ACCOUNT_ID}</h2>
                <span className="flex gap-1.5">
                    <span className="rounded-full bg-white/15 px-3 py-0.5 text-sm font-semibold" title="Estimated charges so far (simulated)">💲 {a.cost < 0.01 ? a.cost.toFixed(4) : a.cost.toFixed(2)}</span>
                    <span className="rounded-full bg-white/15 px-3 py-0.5 text-sm font-semibold">📍 {region}</span>
                </span>
            </div>

            {/* Regions */}
            <p className="mt-3 text-sm font-bold opacity-90">🌍 Regions · number = Availability Zones · grey = opt-in, not enabled</p>
            <div className="mt-1.5 grid gap-1.5 text-[11px] sm:grid-cols-2">
                {GEOS.map((g) => (
                    <div key={g} className="rounded-xl bg-white/5 p-1.5">
                        <p className="font-bold opacity-80">{g}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                            {REGIONS.filter((r) => r.geo === g).map((r) => {
                                const on = a.enabledRegions.includes(r.name);
                                const cur = r.name === region;
                                return (
                                    <span key={r.name} title={`${r.name} (${r.city}): ${r.azs} AZs${r.optIn ? ", opt-in Region" : ""}`} className={`rounded-md px-1.5 py-0.5 font-mono ${cur ? "bg-[#ff9900] font-bold text-[#161e2d]" : on ? "bg-[#3b82f6]/70" : enabling[r.name] !== undefined ? "animate-pulse bg-[#3b82f6]/40" : "border border-dashed border-white/30 opacity-60"}`}>
                                        {r.city} {r.azs}
                                    </span>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>

            {/* Support plan (changed in the console only) */}
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm font-bold opacity-90">
                🛟 Support plan: {a.mg.support}
                {a.mg.support === "Basic" && (
                    <button type="button" onClick={onSupportPlan} className="rounded-full bg-[#232f3e] px-2.5 py-0.5 text-xs font-bold text-white hover:bg-[#ff9900] hover:text-[#161e2d]">
                        🖥 Change to Business (console)
                    </button>
                )}
            </p>

            {/* IAM */}
            <p className="mt-3 text-sm font-bold opacity-90">🪪 IAM (global)</p>
            <div className="mt-1.5 grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-xl bg-[#fef3c7] p-2 text-[#1e293b]">
                    <p className="font-bold">👑 root user</p>
                    <p>{rootMfa ? "✅ MFA on" : "⚠️ no MFA"} · {rootKeys ? `⚠️ ${rootKeys} access key` : "✅ no access keys"}</p>
                    {!rootMfa && (
                        <button type="button" onClick={onRootMfa} className="mt-1 rounded-full bg-[#232f3e] px-2.5 py-0.5 text-xs font-bold text-white hover:bg-[#ff9900] hover:text-[#161e2d]">
                            🖥 Assign MFA (console)
                        </button>
                    )}
                </div>
                {a.users.map((u) => (
                    <div key={u.name} className="rounded-xl bg-[#e8f1fa] p-2 text-[#1e293b]">
                        <p className="font-bold">👤 {u.name}</p>
                        <p>
                            {u.groups.length ? `👥 ${u.groups.join(", ")}` : "no groups"} · {keysOf(u.name)} key{keysOf(u.name) === 1 ? "" : "s"}
                            {a.mfaActive({ kind: "user", name: u.name }) ? " · MFA" : ""}
                        </p>
                        {u.attached.length > 0 && <p className="truncate opacity-75">📜 {u.attached.map((p) => p.split("/").pop()).join(", ")}</p>}
                    </div>
                ))}
                {a.groups.map((g) => (
                    <div key={g.name} className="rounded-xl bg-[#e0e7ff] p-2 text-[#1e293b]">
                        <p className="font-bold">👥 {g.name}</p>
                        <p className="truncate">📜 {[...g.attached.map((p) => p.split("/").pop()), ...Object.keys(g.inline)].join(", ") || "no policies"}</p>
                    </div>
                ))}
                {a.roles.map((r) => (
                    <div key={r.name} className="rounded-xl bg-[#ede9fe] p-2 text-[#1e293b]">
                        <p className="font-bold">🎭 role {r.name}</p>
                        <p className="truncate">📜 {r.attached.map((p) => p.split("/").pop()).join(", ") || "no policies"}</p>
                    </div>
                ))}
            </div>

            {/* S3 */}
            {a.buckets.length > 0 && (
                <>
                    <p className="mt-3 text-sm font-bold opacity-90">🪣 S3 buckets</p>
                    <div className="mt-1.5 flex flex-col gap-1.5 text-xs">
                        {a.buckets.map((b) => {
                            const pub = a.bucketPublic(b);
                            const bpaAll = Object.values(b.bpa).every(Boolean);
                            return (
                                <div key={b.name} className={`flex flex-wrap items-center gap-1.5 rounded-xl px-2 py-1 ${pub ? "bg-[#dc2626]/80" : "bg-white/10"}`}>
                                    <span className="font-mono font-bold">{b.name}</span>
                                    <span className="opacity-75">{b.region} · {Object.keys(b.objects).length} objects</span>
                                    <span className="rounded bg-white/15 px-1.5">{bpaAll ? "🔒 Block Public Access" : "🔓 BPA off"}</span>
                                    <span className="rounded bg-white/15 px-1.5">🔑 {b.encryption.algorithm === "aws:kms" ? `SSE-KMS ${b.encryption.kmsKey ?? ""}` : "SSE-S3"}</span>
                                    {pub && <span className="rounded bg-white px-1.5 font-bold text-[#dc2626]">⚠️ PUBLIC</span>}
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            {/* Security services */}
            <p className="mt-3 text-sm font-bold opacity-90">🛡 Security</p>
            <div className="mt-1.5 grid gap-1.5 text-xs sm:grid-cols-2">
                <div className="rounded-xl bg-white/10 p-2">
                    <p className="font-bold">🕵 CloudTrail event history</p>
                    {recent.length ? recent.map((e) => (
                        <p key={e.id} className={`truncate font-mono text-[11px] ${e.error ? "text-[#fca5a5]" : "opacity-85"}`}>
                            {who(e.identity)} {e.name}
                            {e.error ? ` ✗ ${e.error}` : ""}
                        </p>
                    )) : <p className="opacity-70">No changes recorded yet.</p>}
                </div>
                <div className="rounded-xl bg-white/10 p-2">
                    <p className="font-bold">🐕 GuardDuty</p>
                    <p>{a.guardduty.detectorId ? (a.guardduty.findings.length ? `🚨 ${a.guardduty.findings.length} findings` : "✅ on, watching") : "off"}</p>
                    <p className="mt-1 font-bold">📏 AWS Config</p>
                    {rules.length ? rules.map((r) => {
                        const ok = CONFIG_RULES[r].check(a).every((x) => x.compliant);
                        return (
                            <p key={r} className="truncate text-[11px]">
                                {ok ? "✅" : "❌"} {r}
                            </p>
                        );
                    }) : <p className="opacity-70">not recording</p>}
                </div>
                {(a.kms.some((k) => k.manager === "CUSTOMER") || a.secrets.length > 0) && (
                    <div className="rounded-xl bg-white/10 p-2 sm:col-span-2">
                        {a.kms.filter((k) => k.manager === "CUSTOMER").map((k) => (
                            <p key={k.id} className="truncate">
                                🔑 KMS key {k.aliases[0] ?? k.id.slice(0, 8)} · {k.state}
                            </p>
                        ))}
                        {a.secrets.map((s) => (
                            <p key={s.arn} className="truncate">
                                🤐 secret {s.name}
                            </p>
                        ))}
                    </div>
                )}
            </div>

            <ComputeView account={a} region={region} />

            <p className="mt-3 text-xs opacity-80">Everything here is what the AWS APIs would show you. Hover a Region for its code and AZ count, or an instance for its details.</p>
        </section>
    );
}

// ---------- EC2, VPC, load balancers, Auto Scaling, Lambda in the current Region ----------
const STATE_STYLE: Record<string, string> = { running: "bg-[#22c55e] text-white", pending: "animate-pulse bg-[#60a5fa] text-white", stopping: "bg-[#f59e0b] text-white", stopped: "bg-[#94a3b8] text-white", "shutting-down": "animate-pulse bg-[#f97316] text-white", terminated: "bg-[#475569] text-white" };

function ComputeView({ account: a, region }: { account: AwsAccount; region: string }) {
    const n = a.net;
    const insts = n.instances.filter((i) => i.region === region && !(i.state === "terminated" && a.now - i.changedAt > 120));
    const vpcs = n.vpcs.filter((v) => v.region === region);
    const lbs = n.lbs.filter((l) => l.region === region);
    const fns = n.fns.filter((f) => f.region === region);
    const down = Object.keys(n.downAzs);
    if (!insts.length && !vpcs.some((v) => !v.isDefault) && !lbs.length && !fns.length) return null;
    const nameOf = (i: Instance) => i.tags.Name ?? i.id;
    return (
        <>
            {down.length > 0 && <p className="mt-3 animate-pulse rounded-xl bg-[#dc2626] px-3 py-1.5 text-sm font-bold">⚡ Availability Zone down: {down.join(", ")} (AWS FIS experiment)</p>}

            {insts.length > 0 && (
                <>
                    <p className="mt-3 text-sm font-bold opacity-90">🖥 EC2 instances ({region})</p>
                    <div className="mt-1.5 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                        {insts.map((i) => (
                            <div key={i.id} title={`${i.id} · ${i.type} · ${i.privateIp}${i.publicIp ? " · " + publicDns(i) : ""}${i.stateReason ? " · " + i.stateReason.code : ""}`} className={`rounded-xl bg-[#e8f1fa] p-2 text-[#1e293b] ${i.state === "terminated" ? "opacity-50" : ""}`}>
                                <div className="flex items-center justify-between gap-1">
                                    <span className="truncate font-bold">{nameOf(i)}</span>
                                    <span className={`shrink-0 rounded-full px-2 font-bold ${STATE_STYLE[i.state]}`}>{i.state}</span>
                                </div>
                                <p className="truncate font-mono text-[10px] opacity-75">
                                    {i.type} · {i.az.replace(region, "")} · {i.publicIp ?? i.privateIp}
                                </p>
                                <div className="mt-0.5 flex flex-wrap gap-1 text-[10px]">
                                    {i.market === "spot" && <span className="rounded bg-[#fde68a] px-1">🎰 Spot</span>}
                                    {i.asg && <span className="rounded bg-[#e9d5ff] px-1">♾ {i.asg}</span>}
                                    {i.web && <span className={`rounded px-1 ${i.webDown ? "bg-[#fecaca]" : "bg-[#bbf7d0]"}`}>🌐 nginx{i.webDown ? " crashed" : ""}</span>}
                                    {i.state === "running" && (
                                        <span className="flex items-center gap-1 rounded bg-white px-1">
                                            CPU
                                            <span className="h-1.5 w-12 overflow-hidden rounded bg-[#e2e8f0]">
                                                <span className={`block h-full ${i.cpu > 70 ? "bg-[#dc2626]" : "bg-[#22c55e]"}`} style={{ width: `${i.cpu}%` }} />
                                            </span>
                                            {i.cpu}%
                                        </span>
                                    )}
                                    <span className="opacity-60">${(INSTANCE_TYPES[i.type]?.price ?? 0).toFixed(4)}/h</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            )}

            {vpcs.filter((v) => !v.isDefault).map((v) => {
                const subs = n.subnets.filter((x) => x.vpcId === v.id);
                const igw = n.igws.find((g) => g.vpcId === v.id);
                const nats = n.nats.filter((x) => x.vpcId === v.id && x.state !== "deleted");
                return (
                    <div key={v.id} className="mt-3 rounded-xl border-2 border-dashed border-white/40 p-2 text-xs">
                        <p className="font-bold">
                            🌐 VPC {v.tags.Name ?? v.id} · {v.cidr} {igw ? "· 🚪 internet gateway" : "· no internet gateway"}
                            {nats.map((x) => ` · ↗ NAT ${x.state}`).join("")}
                        </p>
                        <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
                            {subs.map((x) => {
                                const pub = isPublicSubnet(n, x.id);
                                const here = n.instances.filter((i) => i.subnetId === x.id && i.state !== "terminated");
                                const acl = n.nacls.find((c) => c.subnets.includes(x.id) && !c.isDefault);
                                return (
                                    <div key={x.id} className={`rounded-lg p-1.5 ${pub ? "bg-[#16a34a]/40" : "bg-[#1d4ed8]/40"}`}>
                                        <p className="font-bold">
                                            {pub ? "🌍 public" : "🔒 private"} · {x.tags.Name ?? x.id} · {x.az.replace(region, "")}
                                        </p>
                                        <p className="font-mono text-[10px] opacity-80">
                                            {x.cidr}
                                            {acl ? ` · 🚧 NACL ${acl.entries.filter((e) => e.action === "deny").length} deny rule(s)` : ""}
                                        </p>
                                        {here.length > 0 && <p className="truncate text-[10px]">🖥 {here.map(nameOf).join(", ")}</p>}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                );
            })}

            {lbs.map((l) => (
                <div key={l.arn} className="mt-3 rounded-xl bg-white/10 p-2 text-xs">
                    <p className="font-bold">
                        ⚖ {l.name} · {l.state} · {l.subnets.length} AZs
                    </p>
                    <p className="truncate font-mono text-[10px] opacity-80">{l.dns}</p>
                    {l.listeners.map((ls) => {
                        const t = n.tgs.find((x) => x.arn === ls.tg);
                        return (
                            <div key={ls.arn} className="mt-1 flex flex-wrap gap-1">
                                <span className="opacity-80">:{ls.port} → {t?.name}</span>
                                {t?.targets.map((tt) => {
                                    const h = targetHealth(a, t, tt);
                                    if (h.state === "draining" && !n.instances.some((i) => i.id === tt.id && i.state !== "terminated")) return null;
                                    const i = n.instances.find((x) => x.id === tt.id);
                                    return (
                                        <span key={tt.id} title={h.reason ?? "healthy"} className={`rounded px-1.5 font-mono text-[10px] ${h.state === "healthy" ? "bg-[#22c55e]" : h.state === "unhealthy" ? "bg-[#dc2626]" : "bg-white/25"}`}>
                                            {i ? nameOf(i) : tt.id} {h.state}
                                        </span>
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>
            ))}

            {n.asgs.filter((g) => g.region === region).map((g) => (
                <p key={g.name} className="mt-2 rounded-xl bg-[#7c3aed]/40 px-2 py-1 text-xs">
                    ♾ <strong>{g.name}</strong> · desired {g.desired} (min {g.min}, max {g.max}) · {n.instances.filter((i) => i.asg === g.name && i.state === "running").length} running
                    {g.policies.map((p) => ` · 🎯 CPU ${p.target}%`).join("")}
                    {n.load && a.now < n.load.until ? " · 🔥 under load" : ""}
                </p>
            ))}

            {fns.length > 0 && (
                <p className="mt-2 rounded-xl bg-white/10 px-2 py-1 text-xs">
                    λ Lambda: {fns.map((f) => `${f.name} (${f.runtime}, ${f.invocations} invocations)`).join(", ")}
                </p>
            )}
        </>
    );
}
