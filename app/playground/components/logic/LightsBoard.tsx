"use client";

import { useState } from "react";
import { lightsHint, press, type LightsPuzzle } from "../../logic-lab/lights";
import { sfx } from "../../logic-lab/sound";
import { BoardBar, HintNote, type BoardProps } from "./shared";

const CELL = 60;

export function LightsScene({ n, lights, hintCell, onPress }: { n: number; lights: boolean[]; hintCell?: number | null; onPress?: (i: number) => void }) {
    const size = n * CELL;
    return (
        <svg viewBox={`-6 -6 ${size + 12} ${size + 12}`} className="w-full touch-manipulation select-none" role="group" aria-label={`${n} by ${n} lights`}>
            <rect x={-4} y={-4} width={size + 8} height={size + 8} rx={14} fill="#1e293b" />
            {lights.map((on, i) => {
                const x = (i % n) * CELL + CELL / 2;
                const y = Math.floor(i / n) * CELL + CELL / 2;
                return (
                    <g key={i} onPointerDown={onPress ? () => onPress(i) : undefined} className={onPress ? "cursor-pointer" : ""} role="button" aria-label={`light ${Math.floor(i / n) + 1}, ${(i % n) + 1} is ${on ? "on" : "off"}`}>
                        {hintCell === i && <circle cx={x} cy={y} r={CELL * 0.48} fill="none" stroke="#4ade80" strokeWidth={4} />}
                        {on && <circle cx={x} cy={y} r={CELL * 0.44} fill="#fde047" opacity={0.35} />}
                        <circle cx={x} cy={y} r={CELL * 0.33} fill={on ? "#facc15" : "#475569"} stroke={on ? "#fef9c3" : "#334155"} strokeWidth={3} />
                        {on && <circle cx={x - 6} cy={y - 7} r={5} fill="#fffbeb" opacity={0.9} />}
                    </g>
                );
            })}
        </svg>
    );
}

export default function LightsBoard({ puzzle, sound, onSolved }: BoardProps<LightsPuzzle>) {
    const { n } = puzzle;
    const [lights, setLights] = useState<boolean[]>(puzzle.lights);
    const [history, setHistory] = useState<boolean[][]>([]);
    const [hints, setHints] = useState(0);
    const [note, setNote] = useState("");
    const [hintCell, setHintCell] = useState<number | null>(null);
    const [done, setDone] = useState(false);

    function doPress(i: number) {
        if (done) return;
        const next = press(n, lights, i);
        setHistory((h) => [...h, lights]);
        setLights(next);
        setHintCell(null);
        setNote("");
        if (next.every((l) => !l)) {
            setDone(true);
            sfx.fanfare(sound);
            onSolved(hints);
        } else sfx.click(sound);
    }

    function undo() {
        const last = history[history.length - 1];
        if (!last || done) return;
        setLights(last);
        setHistory(history.slice(0, -1));
        setHintCell(null);
        setNote("");
        sfx.click(sound);
    }

    function hint() {
        if (done) return;
        const h = lightsHint(n, lights);
        if (!h) return;
        setHints((x) => x + 1);
        setHintCell(h.index);
        setNote(h.reason);
    }

    return (
        <div className="flex flex-col items-center gap-3">
            <div className="w-full max-w-[24rem]">
                <LightsScene n={n} lights={lights} hintCell={hintCell} onPress={doPress} />
            </div>
            <p className="text-sm font-semibold text-muted-foreground">
                Lights on: {lights.filter(Boolean).length} · Presses: {history.length}
            </p>
            <BoardBar onUndo={undo} canUndo={history.length > 0 && !done} onHint={hint} hintDisabled={done} />
            <HintNote text={note} />
        </div>
    );
}
