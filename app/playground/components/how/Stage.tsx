"use client";

import { forwardRef, useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";

// Plays tsanim scene code in the engine page that Tsanim Captain also uses (public/tsanim-game/host.js).
//   page -> host: { type: "run", id, code }       host -> page: { type: "ready" } and { type: "result", id, ok, error?, line? }
// The host's own control bar sits at the bottom of the frame. The frame is a little taller than the box and the
// box hides the bar, so the page's own play, pause and replay buttons are the only controls.

const HOST = "/tsanim-game/game.html";
const LOAD_TIMEOUT_MS = 30000;
const RUN_TIMEOUT_MS = 10000;
const BAR_PX = 44;

export type StageHandle = {
    /** pause or resume the animation */
    toggle: () => void;
    /** run the scene again from the start */
    replay: () => void;
};

type Engine = "loading" | "ready" | "failed";
type HostMessage = { type: "ready" } | { type: "result"; id: number; ok: boolean; error?: string; line?: number };

const Stage = forwardRef<StageHandle, { code: string; label: string }>(function Stage({ code, label }, handle) {
    const frame = useRef<HTMLIFrameElement>(null);
    const [engine, setEngine] = useState<Engine>("loading");
    const [error, setError] = useState<string | null>(null);
    const [runs, setRuns] = useState(0);
    const engineRef = useRef<Engine>("loading");
    const runId = useRef(0);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    function send(source: string) {
        const win = frame.current?.contentWindow;
        if (!win || engineRef.current !== "ready") return;
        const id = ++runId.current;
        win.postMessage({ type: "run", id, code: source }, location.origin);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setError("The animation engine did not answer. Reload the page to try again."), RUN_TIMEOUT_MS);
    }

    const key = (k: string) => frame.current?.contentWindow?.dispatchEvent(new KeyboardEvent("keydown", { key: k }));

    useImperativeHandle(handle, () => ({
        toggle: () => key(" "),
        replay: () => setRuns((n) => n + 1),
    }));

    const onMessage = useEffectEvent((e: MessageEvent) => {
        if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
        const m = e.data as HostMessage;
        if (m?.type === "ready") {
            engineRef.current = "ready";
            setEngine("ready");
            send(code);
        } else if (m?.type === "result") {
            if (m.id !== runId.current) return;
            if (timer.current) clearTimeout(timer.current);
            setError(m.ok ? null : `${m.line ? `Line ${m.line}: ` : ""}${m.error ?? "Something went wrong."}`);
        }
    });

    useEffect(() => {
        const h = (e: MessageEvent) => onMessage(e);
        window.addEventListener("message", h);
        const fail = setTimeout(() => {
            if (engineRef.current === "loading") {
                engineRef.current = "failed";
                setEngine("failed");
            }
        }, LOAD_TIMEOUT_MS);
        return () => {
            window.removeEventListener("message", h);
            clearTimeout(fail);
            if (timer.current) clearTimeout(timer.current);
        };
    }, []);

    // run the scene whenever the step changes or Replay is pressed
    useEffect(() => {
        send(code);
    }, [code, runs]);

    return (
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border-4 border-[#1e293b] bg-[#0b1220]">
            <iframe ref={frame} src={HOST} title={label} className="absolute left-0 top-0 w-full border-0" style={{ height: `calc(100% + ${BAR_PX}px)` }} />
            {engine !== "ready" && (
                <p className="absolute inset-0 grid place-items-center bg-[#0b1220] p-4 text-center text-sm text-[#fde68a]">
                    {engine === "loading" ? "⏳ Starting the animation engine…" : "The animation engine did not start. Reload the page to try again."}
                </p>
            )}
            {error && (
                <p role="alert" className="absolute inset-x-2 bottom-2 rounded-xl bg-[#7f1d1d] px-3 py-2 text-xs text-white">
                    ❌ {error}
                </p>
            )}
        </div>
    );
});

export default Stage;
