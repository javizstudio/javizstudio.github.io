"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Step } from "../../packet-quest/net";
import { blip, thud } from "./sound";

const TICK = 60;
const BASE: Record<Step["kind"], number> = { hop: 650, note: 520, drop: 800 };

type State = { steps: Step[]; pos: number; t: number; playing: boolean };

/** Plays a list of steps one by one: pos is the current step, t is how far along it is (0 to 1). */
export function useTrace() {
    const [s, setS] = useState<State>({ steps: [], pos: -1, t: 0, playing: false });
    const [speed, setSpeed] = useState(1);
    const speedRef = useRef(1);
    useEffect(() => {
        speedRef.current = speed;
    }, [speed]);

    useEffect(() => {
        if (!s.playing) return;
        const id = setInterval(() => {
            setS((cur) => {
                if (!cur.playing || cur.pos < 0) return cur;
                const dur = BASE[cur.steps[cur.pos].kind] / speedRef.current;
                const t = cur.t + TICK / dur;
                if (t < 1) return { ...cur, t };
                if (cur.pos + 1 >= cur.steps.length) return { ...cur, t: 1, playing: false };
                return { ...cur, pos: cur.pos + 1, t: 0 };
            });
        }, TICK);
        return () => clearInterval(id);
    }, [s.playing]);

    // a sound for every new step (blip per hop, thud for a drop)
    const { steps, pos } = s;
    useEffect(() => {
        const st = steps[pos];
        if (!st) return;
        if (st.kind === "drop") thud();
        else if (st.kind === "hop" && st.frame) {
            const f = st.frame;
            blip(f.arp ? "arp" : f.ip?.payload.kind === "tcp" ? "tcp" : f.ip?.payload.kind === "udp" ? "udp" : "icmp");
        }
    }, [steps, pos]);

    const load = useCallback((next: Step[], autoplay = true) => {
        setS({ steps: next, pos: next.length ? 0 : -1, t: 0, playing: autoplay && next.length > 0 });
    }, []);
    const seek = useCallback((i: number) => setS((c) => (c.steps.length ? { ...c, pos: Math.max(0, Math.min(c.steps.length - 1, i)), t: 1, playing: false } : c)), []);
    const toggle = useCallback(
        () =>
            setS((c) => {
                if (!c.steps.length) return c;
                if (c.playing) return { ...c, playing: false };
                if (c.pos >= c.steps.length - 1 && c.t >= 1) return { ...c, pos: 0, t: 0, playing: true };
                return { ...c, playing: true };
            }),
        [],
    );
    const step = useCallback((d: number) => setS((c) => (c.steps.length ? { ...c, pos: Math.max(0, Math.min(c.steps.length - 1, c.pos + d)), t: 1, playing: false } : c)), []);
    const skip = useCallback(() => setS((c) => (c.steps.length ? { ...c, pos: c.steps.length - 1, t: 1, playing: false } : c)), []);
    return { steps: s.steps, pos: s.pos, t: s.t, playing: s.playing, speed, setSpeed, load, seek, toggle, step, skip };
}
