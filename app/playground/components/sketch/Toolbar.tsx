"use client";

import { GRADES, GRADE_INFO, type Grade, type Tool } from "../../sketch-academy/paper";
import type { ValuesMode } from "./DrawingBoard";

type Props = {
    tool: Tool;
    setTool: (t: Tool) => void;
    grade: Grade;
    setGrade: (g: Grade) => void;
    pressure: number;
    setPressure: (n: number) => void;
    size: number;
    setSize: (n: number) => void;
    zoom: number;
    setZoom: (n: number) => void;
    valuesMode: ValuesMode;
    setValuesMode: (m: ValuesMode) => void;
    showGuides: boolean;
    setShowGuides: (b: boolean) => void;
    canUndo: boolean;
    canRedo: boolean;
    onUndo: () => void;
    onRedo: () => void;
    onClear: () => void;
    soundOn: boolean;
    onSound: () => void;
    onPng: () => void;
};

const TOOLS: { id: Tool; icon: string; name: string; hint: string }[] = [
    { id: "pencil", icon: "✏️", name: "Pencil", hint: "Graphite pencil. Pressure and tilt change the mark." },
    { id: "kneaded", icon: "🩶", name: "Kneaded eraser", hint: "Lifts tone gently. It never makes a hard white." },
    { id: "hard", icon: "⬜", name: "Hard eraser", hint: "Removes graphite with a crisp edge." },
    { id: "stump", icon: "🌫️", name: "Blending stump", hint: "Smooths and spreads tone." },
];
const btn = "rounded-full border-2 border-[#334155] px-3 py-1 text-sm font-semibold disabled:opacity-40";
const on = "bg-[#1e293b] text-white";
const off = "bg-white text-[#1e293b] hover:bg-[#e2e8f0]";

export default function Toolbar(p: Props) {
    return (
        <div className="flex flex-col gap-2 rounded-2xl border-2 border-border bg-card p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tools">
                {TOOLS.map((t) => (
                    <button key={t.id} type="button" title={t.hint} aria-pressed={p.tool === t.id} onClick={() => p.setTool(t.id)} className={`${btn} ${p.tool === t.id ? on : off}`}>
                        {t.icon} {t.name}
                    </button>
                ))}
            </div>
            {p.tool === "pencil" ? (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Pencil grade">
                    <span className="font-semibold">Grade</span>
                    {GRADES.map((g) => (
                        <button key={g} type="button" title={GRADE_INFO[g].blurb} aria-pressed={p.grade === g} onClick={() => p.setGrade(g)} className={`${btn} ${p.grade === g ? on : off}`}>
                            {g}
                        </button>
                    ))}
                    <span className="text-xs text-muted-foreground">{GRADE_INFO[p.grade].blurb}</span>
                </div>
            ) : (
                <label className="flex items-center gap-2">
                    <span className="font-semibold">Size</span>
                    <input type="range" min={3} max={16} value={p.size} onChange={(e) => p.setSize(Number(e.target.value))} aria-label="Tool size" />
                    <span className="text-xs text-muted-foreground">{p.size}px</span>
                </label>
            )}
            <label className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Pressure</span>
                <input type="range" min={5} max={100} value={Math.round(p.pressure * 100)} onChange={(e) => p.setPressure(Number(e.target.value) / 100)} aria-label="Pressure for mouse and finger" />
                <span className="text-xs text-muted-foreground">{Math.round(p.pressure * 100)}%. A pen uses its own pressure and tilt. A mouse or finger uses this slider.</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={p.onUndo} disabled={!p.canUndo} className={`${btn} ${off}`}>
                    ↶ Undo
                </button>
                <button type="button" onClick={p.onRedo} disabled={!p.canRedo} className={`${btn} ${off}`}>
                    ↷ Redo
                </button>
                <button type="button" onClick={p.onClear} className={`${btn} ${off}`}>
                    🗑 Clear
                </button>
                <span className="mx-1 h-5 w-px bg-border" aria-hidden />
                {[1, 1.5, 2].map((z) => (
                    <button key={z} type="button" aria-pressed={p.zoom === z} onClick={() => p.setZoom(z)} className={`${btn} ${p.zoom === z ? on : off}`} title="Zoom the drawing area">
                        🔍 {z}×
                    </button>
                ))}
                <span className="mx-1 h-5 w-px bg-border" aria-hidden />
                {([0, 5, 9] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={p.valuesMode === m} onClick={() => p.setValuesMode(m)} className={`${btn} ${p.valuesMode === m ? on : off}`} title="Squash your drawing into flat steps to check its value structure">
                        {m === 0 ? "👁 Normal" : `🎚 ${m} values`}
                    </button>
                ))}
                <button type="button" aria-pressed={p.showGuides} onClick={() => p.setShowGuides(!p.showGuides)} className={`${btn} ${p.showGuides ? on : off}`}>
                    📐 Guides
                </button>
                <button type="button" onClick={p.onSound} aria-pressed={p.soundOn} title="Quiet pencil scratch and a soft chime" className={`${btn} ${p.soundOn ? on : off}`}>
                    {p.soundOn ? "🔊 Sound on" : "🔇 Sound off"}
                </button>
                <button type="button" onClick={p.onPng} className={`${btn} ${off}`}>
                    ⬇ PNG
                </button>
            </div>
        </div>
    );
}
