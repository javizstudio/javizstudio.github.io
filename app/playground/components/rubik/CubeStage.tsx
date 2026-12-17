"use client";

import { useEffect, useRef, useState } from "react";
import type { Cube } from "../../rubik-cube/cube";
import { CubeSvg, DEFAULT_PITCH, DEFAULT_YAW, NetSvg, type Anim } from "./CubeViews";

type Props = {
    cube: Cube;
    anim: Anim | null;
    /** Called for every move the player asks for (buttons or keys). */
    onTurn: (move: string) => void;
    /** Turn off the move pad and keys, for example while a timer is not ready. */
    locked?: boolean;
};

const FACE_ROWS = ["U", "D", "L", "R", "F", "B"];
const KEY_LETTERS = "udlrfbmesxyz";

const padBtn = "min-h-9 rounded-lg border border-[#334155] bg-[#1e293b] px-1 py-1 font-mono text-sm font-bold text-[#e2e8f0] transition hover:bg-[#334155] active:scale-95 disabled:opacity-40";
const viewBtn = "rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold hover:bg-muted";

/** The cube picture, view controls (drag, turn, flip, net), the move pad and keyboard keys. */
export default function CubeStage({ cube, anim, onTurn, locked = false }: Props) {
    const [yaw, setYaw] = useState(DEFAULT_YAW);
    const [pitch, setPitch] = useState(DEFAULT_PITCH);
    const [net, setNet] = useState<"3d" | "net" | "both">("3d");
    const [more, setMore] = useState(false);
    const [double, setDouble] = useState(false);
    const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
    const doubleRef = useRef(false);
    const turnRef = useRef(onTurn);
    useEffect(() => {
        turnRef.current = onTurn;
    });

    useEffect(() => {
        if (locked) return;
        const onKey = (e: KeyboardEvent) => {
            const t = e.target as HTMLElement | null;
            if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key === "2") {
                doubleRef.current = !doubleRef.current;
                setDouble(doubleRef.current);
                e.preventDefault();
                return;
            }
            const letter = e.key.toLowerCase();
            if (e.key.length !== 1 || !KEY_LETTERS.includes(letter)) return;
            const base = "xyz".includes(letter) ? letter : letter.toUpperCase();
            const suffix = doubleRef.current ? "2" : e.shiftKey ? "'" : "";
            doubleRef.current = false;
            setDouble(false);
            e.preventDefault();
            turnRef.current(base + suffix);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [locked]);

    const rows = more ? [...FACE_ROWS, "M", "E", "S"] : FACE_ROWS;
    const rotate = ["x", "y", "z"];

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
                <button className={viewBtn} onClick={() => setYaw((y) => y - 90)} aria-label="Turn the view left">
                    ⟲ View
                </button>
                <button className={viewBtn} onClick={() => setYaw((y) => y + 90)} aria-label="Turn the view right">
                    View ⟳
                </button>
                <button className={viewBtn} onClick={() => setPitch((p) => (p > 0 ? -DEFAULT_PITCH : DEFAULT_PITCH))} aria-label="Flip the view to the other side">
                    ⇅ Flip
                </button>
                <button
                    className={viewBtn}
                    onClick={() => {
                        setYaw(DEFAULT_YAW);
                        setPitch(DEFAULT_PITCH);
                    }}
                >
                    Reset view
                </button>
                <div className="ml-auto flex overflow-hidden rounded-lg border border-border text-xs font-semibold">
                    {(["3d", "net", "both"] as const).map((m) => (
                        <button key={m} onClick={() => setNet(m)} className={`px-2.5 py-1 ${net === m ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>
                            {m === "3d" ? "3D" : m === "net" ? "Flat" : "Both"}
                        </button>
                    ))}
                </div>
            </div>

            <div className={`grid items-center gap-3 ${net === "both" ? "sm:grid-cols-2" : ""}`}>
                {net !== "net" && (
                    <div
                        className="mx-auto w-full max-w-[380px] cursor-grab touch-none rounded-2xl bg-[#0f172a] p-2 active:cursor-grabbing"
                        onPointerDown={(e) => {
                            e.currentTarget.setPointerCapture(e.pointerId);
                            drag.current = { x: e.clientX, y: e.clientY, yaw, pitch };
                        }}
                        onPointerMove={(e) => {
                            const d = drag.current;
                            if (!d) return;
                            setYaw(d.yaw + (e.clientX - d.x) * 0.6);
                            setPitch(Math.max(-85, Math.min(85, d.pitch + (e.clientY - d.y) * 0.6)));
                        }}
                        onPointerUp={() => (drag.current = null)}
                        onPointerCancel={() => (drag.current = null)}
                    >
                        <CubeSvg cube={cube} yaw={yaw} pitch={pitch} anim={anim} />
                    </div>
                )}
                {net !== "3d" && (
                    <div className="mx-auto w-full max-w-[380px] rounded-2xl bg-[#0f172a] p-3">
                        <NetSvg cube={cube} />
                    </div>
                )}
            </div>
            <p className="text-center text-xs text-muted-foreground">Drag the cube to look around. This only changes your view.</p>

            <div className={`grid grid-cols-3 gap-1.5 sm:grid-cols-6 ${locked ? "pointer-events-none opacity-50" : ""}`}>
                {rows.map((f) => (
                    <div key={f} className="grid grid-cols-3 gap-1 sm:grid-cols-1">
                        {[f, `${f}'`, `${f}2`].map((m) => (
                            <button key={m} className={padBtn} disabled={locked} onClick={() => onTurn(m)} aria-label={`Move ${m}`}>
                                {m}
                            </button>
                        ))}
                    </div>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {rotate.map((r) => (
                    <div key={r} className="flex gap-1">
                        {[r, `${r}'`].map((m) => (
                            <button key={m} className={`${padBtn} px-3`} disabled={locked} onClick={() => onTurn(m)} aria-label={`Turn the whole cube ${m}`}>
                                {m}
                            </button>
                        ))}
                    </div>
                ))}
                <button className={viewBtn} onClick={() => setMore((v) => !v)}>
                    {more ? "Hide M E S" : "Show M E S"}
                </button>
                {double && <span className="rounded-full bg-[#facc15] px-2 py-0.5 text-xs font-bold text-[#0f172a]">next turn is a double (2)</span>}
            </div>
            <details className="rounded-xl border border-border bg-card px-3 py-2 text-sm">
                <summary className="cursor-pointer font-semibold">Keyboard keys</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                    <li>
                        <b>u d l r f b</b> turn that face clockwise. Hold <b>Shift</b> to turn it backwards (R&apos;).
                    </li>
                    <li>
                        Press <b>2</b> first for a double turn, such as 2 then r gives R2.
                    </li>
                    <li>
                        <b>m e s</b> turn the middle slices. <b>x y z</b> turn the whole cube. Shift makes them backwards too.
                    </li>
                </ul>
            </details>
        </div>
    );
}
