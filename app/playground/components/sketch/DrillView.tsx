"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SketchBoard } from "../../sketch-academy/board";
import type { Drill } from "../../sketch-academy/drill-types";
import { scoreDrill } from "../../sketch-academy/drills";
import { PH, PW, type Grade, type Stroke, type Tool } from "../../sketch-academy/paper";
import type { Result } from "../../sketch-academy/score";
import { PASS_SCORE } from "../../sketch-academy/score";
import DrawingBoard, { type ValuesMode } from "./DrawingBoard";
import ReferencePanel from "./ReferencePanel";
import ScorePanel from "./ScorePanel";
import type { SketchSound } from "./sound";
import Toolbar from "./Toolbar";

type Props = {
    drill: Drill;
    index: number;
    total: number;
    best: number;
    sound: SketchSound;
    soundOn: boolean;
    onSound: () => void;
    onResult: (score: number) => void;
    onSave: (values: Float32Array) => void;
    onBack: () => void;
    onPrev: (() => void) | null;
    onNext: (() => void) | null;
};

const btn = "rounded-full border-2 border-[#334155] px-4 py-1.5 text-sm font-semibold disabled:opacity-40";

/** A small top-down picture of where the light comes from */
function LightDial({ az, el }: { az: number; el: number }) {
    const a = (az * Math.PI) / 180;
    const r = 26 * Math.cos((el * Math.PI) / 180) + 4;
    const x = 36 - Math.cos(a) * r;
    const y = 36 + Math.sin(a) * r;
    return (
        <svg viewBox="0 0 72 72" className="h-16 w-16 shrink-0" role="img" aria-label={`Light from ${az < 60 ? "the left" : az > 120 ? "the right" : "the front"}, ${el} degrees high`}>
            <circle cx="36" cy="36" r="30" fill="#f1f5f9" stroke="#94a3b8" />
            <circle cx="36" cy="36" r="9" fill="#94a3b8" />
            <line x1="36" y1="36" x2={x} y2={y} stroke="#f59e0b" strokeWidth="2" />
            <circle cx={x} cy={y} r="6" fill="#fbbf24" stroke="#b45309" />
            <text x="36" y="70" textAnchor="middle" fontSize="8" fill="#64748b">
                you
            </text>
        </svg>
    );
}

export default function DrillView({ drill, index, total, best, sound, soundOn, onSound, onResult, onSave, onBack, onPrev, onNext }: Props) {
    const timed = drill.seconds !== undefined;
    const [board] = useState(() => {
        const b = new SketchBoard();
        b.lock(timed);
        return b;
    });
    const [version, setVersion] = useState(0);
    const [tick, setTick] = useState(0);
    const [tool, setTool] = useState<Tool>("pencil");
    const [grade, setGrade] = useState<Grade>(drill.grade);
    // a mouse or finger has no pressure: 80% gives a clearly visible HB line (a pen uses its own pressure)
    const [pressure, setPressure] = useState(0.8);
    const [size, setSize] = useState(8);
    const [zoom, setZoom] = useState(1);
    const [valuesMode, setValuesMode] = useState<ValuesMode>(0);
    const [showGuides, setShowGuides] = useState(true);
    const [showAnswer, setShowAnswer] = useState(false);
    const [light, setLight] = useState(drill.light ?? { az: 20, el: 40 });
    const [draft, setDraft] = useState(light);
    const [poseIdx, setPoseIdx] = useState(0);
    const [result, setResult] = useState<Result | null>(null);
    const [demo, setDemo] = useState<Stroke[] | null>(null);
    const [running, setRunning] = useState(false);
    const [started, setStarted] = useState(false);
    const [left, setLeft] = useState(drill.seconds ?? 0);
    const startRef = useRef(0);
    const pose = drill.poses?.[poseIdx % (drill.poses?.length ?? 1)] ?? "run";
    const ctx = useMemo(() => ({ light, pose }), [light, pose]);
    const setup = useMemo(() => drill.setup(ctx), [drill, ctx]);

    const bump = useCallback(() => setVersion((v) => v + 1), []);
    const strokeEnd = useCallback(() => {
        setTick((t) => t + 1);
        setResult(null);
    }, []);

    // the clock of a timed gesture drill
    useEffect(() => {
        if (!running) return;
        const id = setInterval(() => {
            const rest = Math.max(0, (drill.seconds ?? 0) - (performance.now() - startRef.current) / 1000);
            setLeft(rest);
            if (rest <= 0) {
                board.lock(true);
                setRunning(false);
            }
        }, 200);
        return () => clearInterval(id);
    }, [running, drill.seconds, board]);

    function start() {
        board.reset();
        board.lock(false);
        startRef.current = performance.now();
        setLeft(drill.seconds ?? 0);
        setStarted(true);
        setRunning(true);
        setResult(null);
        bump();
    }
    function nextPose() {
        setPoseIdx((i) => i + 1);
        board.reset();
        board.lock(true);
        setRunning(false);
        setStarted(false);
        setLeft(drill.seconds ?? 0);
        setResult(null);
        bump();
    }
    function commitLight() {
        setLight(draft);
        setResult(null);
    }
    function undo() {
        if (board.undo()) {
            setResult(null);
            bump();
            setTick((t) => t + 1);
        }
    }
    function redo() {
        if (board.redo()) {
            setResult(null);
            bump();
            setTick((t) => t + 1);
        }
    }
    function clear() {
        if (board.clear()) {
            setResult(null);
            bump();
            setTick((t) => t + 1);
        }
    }
    function check() {
        if (running) {
            board.lock(true);
            setRunning(false);
        }
        const r = scoreDrill(drill, board.strokes, board.paper, ctx);
        setResult(r);
        onResult(r.score);
        if (r.score >= PASS_SCORE + 20) sound.chime();
    }
    function png() {
        const c = document.createElement("canvas");
        c.width = PW;
        c.height = PH;
        const g = c.getContext("2d");
        if (!g) return;
        const img = g.createImageData(PW, PH);
        board.paper.toRGBA(img.data);
        g.putImageData(img, 0, 0);
        c.toBlob((blob) => {
            if (!blob) return;
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = `sketch-${drill.id}.png`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }, "image/png");
    }
    function watch() {
        if (demo) {
            setDemo(null);
            return;
        }
        setDemo(drill.good(ctx));
    }
    function onKey(e: React.KeyboardEvent) {
        const mod = e.ctrlKey || e.metaKey;
        if (!mod) return;
        if (e.key.toLowerCase() === "z") {
            e.preventDefault();
            if (e.shiftKey) redo();
            else undo();
        } else if (e.key.toLowerCase() === "y") {
            e.preventDefault();
            redo();
        }
    }
    const demoDone = useCallback(() => setDemo(null), []);

    const refGuides = timed && !started ? [] : (setup.refGuides ?? setup.guides);
    const empty = board.strokes.length === 0;
    void tick;

    return (
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-3 py-4" onKeyDown={onKey}>
            <header className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← All lessons
                </button>
                <h1 className="text-xl font-extrabold sm:text-2xl">{drill.title}</h1>
                <p className="ml-auto text-sm text-muted-foreground">
                    Drill {index + 1} of {total}. Best: {best}
                </p>
            </header>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                <div className="order-2 flex flex-col gap-3 lg:order-1">
                    <Toolbar
                        tool={tool}
                        setTool={setTool}
                        grade={grade}
                        setGrade={setGrade}
                        pressure={pressure}
                        setPressure={setPressure}
                        size={size}
                        setSize={setSize}
                        zoom={zoom}
                        setZoom={setZoom}
                        valuesMode={valuesMode}
                        setValuesMode={setValuesMode}
                        showGuides={showGuides}
                        setShowGuides={setShowGuides}
                        canUndo={board.canUndo}
                        canRedo={board.canRedo}
                        onUndo={undo}
                        onRedo={redo}
                        onClear={clear}
                        soundOn={soundOn}
                        onSound={onSound}
                        onPng={png}
                    />
                    <DrawingBoard
                        board={board}
                        version={version}
                        tool={tool}
                        grade={grade}
                        size={size}
                        pressure={pressure}
                        guides={setup.guides}
                        showGuides={showGuides}
                        answer={showAnswer ? (setup.answer ?? null) : null}
                        valuesMode={valuesMode}
                        zoom={zoom}
                        demo={demo}
                        onDemoDone={demoDone}
                        onStrokeEnd={strokeEnd}
                        sound={sound}
                        label={`Drawing area for ${drill.title}`}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <button type="button" onClick={check} disabled={empty} className={`${btn} border-[#16a34a] bg-[#16a34a] text-white`}>
                            ✅ Check my drawing
                        </button>
                        {drill.demo && (
                            <button type="button" onClick={watch} className={`${btn} bg-white`}>
                                {demo ? "⏹ Stop" : "▶ Watch me"}
                            </button>
                        )}
                        {setup.answer && (
                            <button type="button" onClick={() => setShowAnswer((s) => !s)} aria-pressed={showAnswer} className={`${btn} ${showAnswer ? "bg-[#ea580c] text-white" : "bg-white"}`}>
                                🧱 Construction overlay
                            </button>
                        )}
                        <button type="button" onClick={() => onSave(board.paper.values())} disabled={empty} className={`${btn} bg-white`}>
                            🖼 Save to gallery
                        </button>
                        <span className="ml-auto flex gap-2">
                            <button type="button" onClick={() => onPrev?.()} disabled={!onPrev} className={`${btn} bg-white`}>
                                ← Previous
                            </button>
                            <button type="button" onClick={() => onNext?.()} disabled={!onNext} className={`${btn} bg-white`}>
                                Next →
                            </button>
                        </span>
                    </div>
                    {result && <ScorePanel result={result} best={best} />}
                </div>

                <div className="order-1 flex flex-col gap-3 lg:order-2">
                    <ReferencePanel values={setup.refValues} guides={refGuides} label={`Reference for ${drill.title}`} />
                    {drill.light && (
                        <div className="card-pop flex items-center gap-3 p-3">
                            <LightDial az={draft.az} el={draft.el} />
                            <div className="flex flex-1 flex-col gap-1 text-sm">
                                <label className="flex items-center gap-2">
                                    <span className="w-24 font-semibold">Light side</span>
                                    <input type="range" min={0} max={180} value={draft.az} onChange={(e) => setDraft({ ...draft, az: Number(e.target.value) })} onPointerUp={commitLight} onKeyUp={commitLight} onBlur={commitLight} aria-label="Light direction, left to right" className="flex-1" />
                                </label>
                                <label className="flex items-center gap-2">
                                    <span className="w-24 font-semibold">Light height</span>
                                    <input type="range" min={12} max={80} value={draft.el} onChange={(e) => setDraft({ ...draft, el: Number(e.target.value) })} onPointerUp={commitLight} onKeyUp={commitLight} onBlur={commitLight} aria-label="Light height" className="flex-1" />
                                </label>
                                <p className="text-xs text-muted-foreground">Move the light, then shade to match the new picture.</p>
                            </div>
                        </div>
                    )}
                    {timed && (
                        <div className="card-pop flex flex-wrap items-center gap-2 p-3 text-sm">
                            <p className="text-2xl font-extrabold tabular-nums">{Math.ceil(left)}s</p>
                            {!running && (
                                <button type="button" onClick={start} className={`${btn} border-[#16a34a] bg-[#16a34a] text-white`}>
                                    {started ? "↻ Again" : "▶ Start"}
                                </button>
                            )}
                            <button type="button" onClick={nextPose} className={`${btn} bg-white`}>
                                🎲 Next pose
                            </button>
                            <p className="w-full text-xs text-muted-foreground">{started ? (running ? "Draw now. One long line first." : "Time is up. Press Check my drawing.") : "Press Start. The pose appears and the clock runs."}</p>
                        </div>
                    )}
                    <section className="card-pop flex flex-col gap-2 p-4 text-sm">
                        <p>{drill.why}</p>
                        <ol className="list-decimal pl-5">
                            {drill.steps.map((s) => (
                                <li key={s}>{s}</li>
                            ))}
                        </ol>
                        <p className="rounded-lg bg-[#fef9c3] p-2 text-[#713f12]">💡 {drill.tip}</p>
                    </section>
                </div>
            </div>
        </div>
    );
}
