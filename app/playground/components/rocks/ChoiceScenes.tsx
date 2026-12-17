"use client";

import type { ChoiceScene } from "../../rock-lab/levels";
import { Frame, type SceneProps } from "./common";
import { EarthDiagram } from "./EarthScenes";
import { MagnitudeBars, Trace } from "./QuakeScenes";
import { StrataPicture } from "./TimeScenes";

function Valley({ u }: { u: boolean }) {
    return (
        <Frame viewBox="0 0 400 200" label={u ? "A valley shaped like the letter U" : "A valley shaped like the letter V"}>
            <rect width={400} height={200} fill="#e0f2fe" />
            <path d={u ? "M0,60 L110,60 C125,60 128,150 150,170 L250,170 C272,150 275,60 290,60 L400,60 L400,200 L0,200 Z" : "M0,50 L110,50 L190,168 L210,168 L290,50 L400,50 L400,200 L0,200 Z"} fill="#a16207" stroke="#0f172a" strokeWidth={2} />
            {u ? <path d="M150,170 L250,170 L250,160 L150,160 Z" fill="#e0f2fe" stroke="#94a3b8" /> : <path d="M190,168 q10,-8 20,0" stroke="#2563eb" strokeWidth={6} fill="none" />}
            <text x={200} y={110} textAnchor="middle" fontSize={26} fontWeight={800} fill="#fff">{u ? "U" : "V"}</text>
            <text x={200} y={192} textAnchor="middle" fontSize={11} fill="#fff">{u ? "Flat floor, steep walls" : "Narrow bottom, steep sides"}</text>
        </Frame>
    );
}

function Dunes() {
    return (
        <Frame viewBox="0 0 400 200" label="Sand dunes and a mushroom-shaped rock in a desert">
            <rect width={400} height={200} fill="#fef3c7" />
            <path d="M0,150 C60,100 120,100 180,150 C240,110 300,110 400,150 L400,200 L0,200 Z" fill="#f59e0b" stroke="#92400e" strokeWidth={2} />
            <path d="M300,170 L304,110 C290,104 285,84 305,76 C335,70 345,95 322,108 L324,170 Z" fill="#78716c" stroke="#0f172a" strokeWidth={2} />
            {[0, 1, 2, 3, 4].map((i) => (
                <g key={i} stroke="#92400e" strokeWidth={2}>
                    <line x1={20 + i * 30} y1={40 + i * 10} x2={60 + i * 30} y2={40 + i * 10} />
                </g>
            ))}
            <text x={20} y={26} fontSize={12} fill="#92400e" fontWeight={700}>wind →</text>
        </Frame>
    );
}

export function ChoiceVisual({ scene }: { scene: ChoiceScene }) {
    switch (scene) {
        case "earth":
            return <EarthDiagram />;
        case "magnitude":
            return <MagnitudeBars />;
        case "waves":
            return <Trace gap={0} showS={false} />;
        case "strata":
            return <StrataPicture />;
        case "valley-v":
            return <Valley u={false} />;
        case "valley-u":
            return <Valley u />;
        case "dunes":
            return <Dunes />;
    }
}

export function ChoiceScene({ level, state, set }: SceneProps<"choice">) {
    return (
        <div className="flex flex-col gap-3">
            <ChoiceVisual scene={level.scene} />
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={level.goal}>
                {level.options.map((o) => (
                    <button key={o.id} type="button" role="radio" aria-checked={state.pick === o.id} onClick={() => set({ pick: o.id })} className={`rounded-xl border-2 px-4 py-3 text-left font-semibold ${state.pick === o.id ? "border-[#ea580c] bg-[#ffedd5]" : "border-border bg-card hover:bg-accent"}`}>
                        {o.label}
                    </button>
                ))}
            </div>
        </div>
    );
}
