"use client";

import { MAX_BPM, MIN_BPM } from "../../beat-maker/clock";

/** Play button, tempo, swing and master volume. */
export function Transport({
    playing,
    onPlay,
    bpm,
    onBpm,
    swing,
    onSwing,
    master,
    onMaster,
    muted,
    onMute,
    playLabel = "Play",
    tempoLocked = false,
}: {
    playing: boolean;
    onPlay: () => void;
    bpm: number;
    onBpm: (v: number) => void;
    swing?: number;
    onSwing?: (v: number) => void;
    master: number;
    onMaster: (v: number) => void;
    muted: boolean;
    onMute: () => void;
    playLabel?: string;
    tempoLocked?: boolean;
}) {
    return (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border-2 border-border bg-card p-3">
            <button type="button" onClick={onPlay} className={`min-w-28 rounded-full border-2 border-[#0f172a] px-5 py-2 text-lg font-extrabold text-white ${playing ? "bg-[#ef4444]" : "bg-[#16a34a]"}`}>
                {playing ? "■ Stop" : `▶ ${playLabel}`}
            </button>
            <label className="flex min-w-64 flex-[2] items-center gap-2 text-sm font-bold">
                <span className="w-24 whitespace-nowrap">🐢 Tempo</span>
                <input type="range" min={MIN_BPM} max={MAX_BPM} value={bpm} disabled={tempoLocked} onChange={(e) => onBpm(Number(e.target.value))} className="min-w-0 flex-1 accent-[#f97316]" aria-label="Tempo in beats per minute" />
                <span className="w-20 whitespace-nowrap text-right tabular-nums">{bpm} BPM</span>
            </label>
            {onSwing && swing !== undefined && (
                <label className="flex min-w-36 items-center gap-2 text-sm font-bold">
                    <span>🎢 Swing</span>
                    <input type="range" min={0} max={1} step={0.1} value={swing} onChange={(e) => onSwing(Number(e.target.value))} className="min-w-0 flex-1 accent-[#8b5cf6]" aria-label="Swing" />
                </label>
            )}
            <label className="flex min-w-36 items-center gap-2 text-sm font-bold">
                <span>🔈 Volume</span>
                <input type="range" min={0} max={1} step={0.05} value={master} onChange={(e) => onMaster(Number(e.target.value))} className="min-w-0 flex-1 accent-[#0ea5e9]" aria-label="Master volume" />
            </label>
            <button type="button" onClick={onMute} aria-pressed={muted} title={muted ? "Sound is off" : "Sound is on"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent">
                {muted ? "🔇" : "🔊"}
            </button>
        </div>
    );
}
