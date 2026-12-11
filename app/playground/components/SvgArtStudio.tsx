"use client";

import { useEffect, useRef, useState } from "react";
import { ASSET_NAMES, SAVE_KEY, parseSaved, type AssetMap } from "../svg-art-studio/library";
import { WORLDS, checkMission, missions, rankFor, worldStart } from "../svg-art-studio/missions";
import CheatSheet from "./svgart/CheatSheet";
import ExportPanel from "./svgart/ExportPanel";
import GameView from "./svgart/GameView";
import Library from "./svgart/Library";
import PathEditor from "./svgart/PathEditor";
import Preview from "./svgart/Preview";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";

type Tab = "course" | "library" | "play" | "export";
type Shown = { kind: "idle" } | { kind: "result"; passed: boolean; message: string; warnings: string[]; savedAs?: string; again?: boolean };

const TABS: Array<{ id: Tab; label: string }> = [
    { id: "course", label: "🎓 Course" },
    { id: "library", label: "📚 Library" },
    { id: "play", label: "🎮 Play your game" },
    { id: "export", label: "🧰 Export" },
];

export default function SvgArtStudio() {
    const [tab, setTab] = useState<Tab>("course");
    const [step, setStep] = useState(0);
    const [reached, setReached] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [code, setCode] = useState(missions[0].starter);
    const [editor, setEditor] = useState<"code" | "drag">("code");
    const [shown, setShown] = useState<Shown>({ kind: "idle" });
    const [showHint, setShowHint] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [done, setDone] = useState<string[]>([]);
    const [assets, setAssets] = useState<AssetMap>({});
    const [loaded, setLoaded] = useState(false);
    const [saved, setSaved] = useState<{ step: number } | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [showCheat, setShowCheat] = useState(false);
    const textarea = useRef<HTMLTextAreaElement>(null);
    const mission = missions[Math.min(step, missions.length - 1)];

    // ---------- progress and library in localStorage ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = parseSaved(localStorage.getItem(SAVE_KEY));
                setStars(s.stars);
                setQuizStars(s.quizStars);
                setDone(s.done.filter((id) => missions.some((m) => m.id === id)));
                setAssets(s.assets);
                setReached(Math.min(s.step, missions.length - 1));
                if (s.step > 0 && s.step < missions.length) setSaved({ step: s.step });
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (!loaded) return;
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify({ step: reached, stars, quizStars, done, assets }));
        } catch {
            /* storage full or blocked: the game still works */
        }
    }, [loaded, reached, stars, quizStars, done, assets]);

    function goTo(index: number, opts?: { code?: string }) {
        const m = missions[index];
        setStep(index);
        setReached((r) => Math.max(r, index));
        setPhase("play");
        setCode(opts?.code ?? m.starter);
        setEditor(m.editor === "path" ? "drag" : "code");
        setShown({ kind: "idle" });
        setShowHint(false);
        setPicked(null);
        setSaved(null);
        setTab("course");
    }

    function run() {
        const at = step;
        const m = missions[at];
        const v = checkMission(m, code);
        if (!v.passed) {
            setShown({ kind: "result", passed: false, message: v.message, warnings: v.warnings });
            return;
        }
        const first = !done.includes(m.id);
        if (m.asset && v.svg) setAssets((a) => ({ ...a, [m.asset!]: v.svg }));
        if (first && phase === "play") {
            setDone((d) => [...d, m.id]);
            setStars((n) => n + (showHint ? 1 : 2));
            setPhase("quiz");
            setPicked(null);
        }
        setShown({
            kind: "result",
            passed: true,
            warnings: v.warnings,
            again: !first,
            message: first ? `🎉 Mission complete! ${m.learned}` : "✅ Still correct.",
            savedAs: m.asset ? `📚 Saved to your library as “${m.asset}”.` : undefined,
        });
    }

    function answer(i: number) {
        if (picked !== null) return;
        setPicked(i);
        if (i === mission.quiz.answer) setQuizStars((s) => s + 1);
    }
    function nextMission() {
        if (step + 1 >= missions.length) {
            setPhase("done");
            return;
        }
        goTo(step + 1);
    }
    function restart() {
        setStars(0);
        setQuizStars(0);
        setDone([]);
        setReached(0);
        goTo(0);
    }

    function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        const el = e.currentTarget;
        const { selectionStart: a, selectionEnd: b, value } = el;
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            run();
        } else if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            setCode(value.slice(0, a) + "  " + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
        }
    }

    const completed = phase === "done" ? missions.length : done.length;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;
    const drawn = ASSET_NAMES.filter((n) => assets[n]).length;

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're an SVG Game Artist!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <>
                        <button
                            type="button"
                            onClick={() => {
                                setPhase("play");
                                setStep(missions.length - 1);
                                setTab("play");
                            }}
                            className="btn-chunky btn-chunky-primary"
                        >
                            🎮 Play your game
                        </button>
                        <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                            🔄 Do the course again
                        </button>
                    </>
                }
            />
        );
    }

    const r = shown.kind === "result" ? shown : null;
    return (
        <div className="flex flex-1 flex-col px-3 py-4 sm:px-5">
            <CourseTopBar
                icon="🎨"
                title="SVG Art Studio"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w))}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. You keep your stars and your art."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
                extra={
                    <button type="button" onClick={() => setShowCheat(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        📖 Cheat sheet
                    </button>
                }
            />
            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="Each mission has its own starter code, so you can start anywhere. Your finished art stays in the library."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w));
                    }}
                />
            )}
            {showCheat && <CheatSheet onClose={() => setShowCheat(false)} />}
            {saved && tab === "course" && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step)} onDismiss={() => setSaved(null)} />}

            <div role="tablist" aria-label="Sections" className="mb-3 flex flex-wrap gap-2">
                {TABS.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.id}
                        onClick={() => setTab(t.id)}
                        className={`rounded-full border-2 px-4 py-1.5 text-sm font-bold ${tab === t.id ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-accent"}`}
                    >
                        {t.label}
                        {t.id === "library" ? ` (${drawn}/${ASSET_NAMES.length})` : ""}
                    </button>
                ))}
            </div>

            {tab === "library" && <Library assets={assets} onEdit={(i) => goTo(i, { code: assets[missions[i].asset ?? "coin"] })} />}
            {tab === "play" && <GameView assets={assets} />}
            {tab === "export" && <ExportPanel assets={assets} />}

            {tab === "course" && (
                <div className="grid flex-1 gap-4 lg:min-h-[36rem] lg:grid-cols-2">
                    <div className="flex min-h-0 flex-col gap-3">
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
                            hintAction={{ label: "✏ Write the SVG for me", onClick: () => setCode(mission.solution) }}
                        />
                        <Preview code={code} name={mission.asset ?? mission.id} />
                    </div>

                    <section aria-label="Editor" className="flex min-h-96 flex-col overflow-hidden rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] text-[#e2e8f0]">
                        <div className="flex items-center gap-2 bg-[#1e293b] px-3 py-2">
                            <button type="button" onClick={() => setEditor("code")} aria-pressed={editor === "code"} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${editor === "code" ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                ✏ art.svg
                            </button>
                            {mission.editor === "path" && (
                                <button type="button" onClick={() => setEditor("drag")} aria-pressed={editor === "drag"} className={`rounded-full px-3 py-0.5 text-sm font-semibold ${editor === "drag" ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                                    🖱 Drag points
                                </button>
                            )}
                            <span className="ml-auto text-xs text-[#64748b]">SVG</span>
                        </div>
                        {editor === "drag" && mission.editor === "path" ? (
                            <div className="flex-1 overflow-auto">
                                <PathEditor code={code} onChange={setCode} />
                            </div>
                        ) : (
                            <textarea
                                ref={textarea}
                                value={code}
                                onChange={(e) => setCode(e.target.value)}
                                onKeyDown={onKeyDown}
                                aria-label="SVG code"
                                autoCapitalize="off"
                                autoCorrect="off"
                                spellCheck={false}
                                className="min-h-60 flex-1 resize-none bg-transparent p-4 font-mono text-[13px] leading-relaxed outline-none"
                            />
                        )}
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] px-4 py-3">
                            <button type="button" onClick={run} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                                ✔ Check
                            </button>
                            <button type="button" onClick={() => setCode(mission.starter)} className="rounded-full border border-[#334155] px-3 py-1 text-sm hover:bg-[#1e293b]">
                                ↺ Reset
                            </button>
                            <span className="ml-auto text-xs text-[#64748b]">Ctrl+Enter checks</span>
                        </div>
                        <div aria-live="polite" className="max-h-48 min-h-14 overflow-auto border-t border-[#1e293b] px-4 py-3 text-sm">
                            {!r && <p className="text-[#94a3b8]">Change the SVG. The preview updates as you type. Press ✔ Check when you think it is right.</p>}
                            {r && !r.passed && <p className="text-[#fde68a]">🤔 {r.message}</p>}
                            {r && r.passed && (
                                <div className="space-y-1 text-[#86efac]">
                                    <p>{r.message}</p>
                                    {r.savedAs && <p>{r.savedAs}</p>}
                                    {r.again && (
                                        <button type="button" onClick={() => goTo(Math.min(reached + (done.includes(missions[reached]?.id) ? 1 : 0), missions.length - 1))} className="rounded-full border border-[#334155] px-3 py-1 text-[#e2e8f0] hover:bg-[#1e293b]">
                                            ↪ Back to where I stopped
                                        </button>
                                    )}
                                </div>
                            )}
                            {r && r.warnings.length > 0 && <p className="mt-1 text-xs text-[#fcd34d]">⚠ {r.warnings.join(" ")}</p>}
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}
