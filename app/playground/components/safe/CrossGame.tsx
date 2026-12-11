"use client";

import { useEffect, useState } from "react";
import type { Country } from "../../stay-safe/countries";
import { crossSteps, type Move, type Result, type State } from "../../stay-safe/engine";
import { CROSS_TIME, clone, isSafeToCross, newTraffic, nearFrom, step, type Mode, type Traffic, type Verdict } from "../../stay-safe/road";
import { setHum, startHum, stopHum } from "../../stay-safe/sound";
import { StreetScene } from "./StreetScene";

type Props = {
    mode: Mode;
    country: Country;
    state: State;
    onMove: (m: Move, v?: Verdict) => Result;
    onBusy: (b: boolean) => void;
};

const STEP_LABEL: Record<string, string> = { stop: "Stop", "look-left": "Look", "look-right": "Look", listen: "Listen", go: "Go" };

export function CrossGame({ mode, country, state, onMove, onBusy }: Props) {
    const [traffic, setTraffic] = useState<Traffic>(() => newTraffic(mode === "lights" ? 7 : 3, mode));
    const [walk, setWalk] = useState<number | null>(null); // seconds walked, or null
    const [look, setLook] = useState<"up" | "left" | "right">("up");
    const [heard, setHeard] = useState("");
    const seq = crossSteps(country);
    const walking = walk !== null && walk < CROSS_TIME;
    const atKerb = state.done.length > 0;

    // the traffic and the walk move on every frame
    useEffect(() => {
        let raf = 0;
        let last = 0;
        const tick = (ts: number) => {
            const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
            last = ts;
            if (dt > 0) {
                setTraffic((prev) => {
                    const n = clone(prev);
                    step(n, dt);
                    return n;
                });
                setWalk((w) => (w === null || w >= CROSS_TIME ? w : Math.min(CROSS_TIME, w + dt)));
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, []);

    // the road hum gets louder when a car is close
    const nearest = traffic.cars.reduce((m, c) => (c.p < 0 ? Math.min(m, -c.p / Math.max(c.v, 1)) : m), 99);
    useEffect(() => {
        startHum();
        return () => stopHum();
    }, []);
    useEffect(() => {
        setHum(1 - nearest / 10);
    }, [nearest]);

    // the walk ends: let the page celebrate
    useEffect(() => {
        if (walk !== null && walk >= CROSS_TIME) onBusy(false);
    }, [walk, onBusy]);

    const press = (id: string) => {
        if (walking || walk !== null) return;
        if (id === "stop") setLook("up");
        if (id.startsWith("look-")) setLook(id === "look-left" ? "left" : "right");
        if (id === "listen") {
            setLook("up");
            setHeard(nearest < 7 ? "I can hear a car coming." : "It sounds quiet right now.");
        }
        if (id === "go") {
            const v = isSafeToCross(traffic);
            onBusy(true);
            const r = onMove({ id }, v);
            if (r.ok) setWalk(0);
            else onBusy(false);
            return;
        }
        onMove({ id });
    };

    const walkLook = walk === null ? look : Math.floor(walk * 1.4) % 2 === 0 ? "left" : "right";
    const buttons: { id: string; icon: string; label: string }[] = [
        { id: "stop", icon: "✋", label: "Stop at the kerb" },
        { id: "look-left", icon: "👈", label: "Look left" },
        { id: "look-right", icon: "👉", label: "Look right" },
        { id: "listen", icon: "👂", label: "Listen" },
        { id: "go", icon: "🚶", label: "Go!" },
    ];
    return (
        <div className="flex flex-col gap-3">
            <StreetScene traffic={traffic} side={country.side} walk={walk === null ? null : Math.min(1, walk / CROSS_TIME)} look={walkLook} atKerb={atKerb} />
            <p className="text-center text-sm font-semibold text-muted-foreground">
                In {country.name} cars drive on the {country.side}. Cars on the near lane come from the {nearFrom(country.side)}.
            </p>
            {walking && <p className="rounded-xl bg-[#ecfeff] p-3 text-center font-bold text-[#155e75]">Keep looking while you cross!</p>}
            {heard && !walking && <p className="text-center font-bold text-[#155e75]">👂 {heard}</p>}
            <ol className="flex flex-wrap justify-center gap-2" aria-label="Your steps">
                {seq.map((id, i) => (
                    <li key={i} className={`rounded-full border-2 px-3 py-1 text-sm font-bold ${i < state.done.length ? "border-[#16a34a] bg-[#f0fdf4] text-[#14532d]" : i === state.done.length ? "border-[#8b5cf6] bg-[#f5f3ff]" : "border-border text-muted-foreground"}`}>
                        {i < state.done.length ? "✓ " : ""}
                        {STEP_LABEL[id] ?? id}
                    </li>
                ))}
            </ol>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {buttons.map((b) => (
                    <button
                        key={b.id}
                        type="button"
                        disabled={walk !== null}
                        onClick={() => press(b.id)}
                        className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 py-3 text-base font-extrabold transition focus-visible:outline-2 focus-visible:outline-[#2563eb] disabled:opacity-50 ${b.id === "go" ? "border-[#16a34a] bg-[#22c55e] text-white hover:bg-[#16a34a]" : "border-border bg-card hover:bg-accent"}`}
                    >
                        <span className="text-3xl" aria-hidden>
                            {b.icon}
                        </span>
                        {b.label}
                    </button>
                ))}
            </div>
        </div>
    );
}
