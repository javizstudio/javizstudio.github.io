"use client";

import { useEffect, useRef, useState } from "react";
import { Steady, actionFor, classify, gestureLabel, pointer, type Action, type Ask, type Gesture, type Hand } from "../hand-control/gestures";

// MediaPipe's hand model runs in the browser. It is loaded from a CDN only when the child turns the camera on.
// The video never leaves the device: only the 21 points of each hand are used, here, to read gestures.
const VERSION = "1.3.0";
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/vision_bundle.mjs`;
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

type Landmarker = { detectForVideo: (v: HTMLVideoElement, t: number) => { landmarks: Hand[] }; close: () => void };
type Vision = {
    FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> };
    HandLandmarker: { createFromOptions: (files: unknown, options: Record<string, unknown>) => Promise<Landmarker> };
};
type Status = "off" | "loading" | "on" | "error";
/** The time for the camera model (kept outside the component: the lint rules do not allow clocks while rendering) */
const clock = () => performance.now();

async function loadLandmarker(): Promise<Landmarker> {
    const vision = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ LIB)) as Vision;
    const files = await vision.FilesetResolver.forVisionTasks(WASM);
    const make = (delegate: "GPU" | "CPU") => vision.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numHands: 2, minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
    try {
        return await make("GPU");
    } catch {
        return make("CPU");
    }
}

const HOW: Record<Ask["kind"], string> = {
    choice: "Hold up 1, 2, 3 or 4 fingers to choose an answer.",
    number: "Show each digit with your fingers, then thumbs up 👍 to check.",
    next: "Thumbs up 👍 for the next one.",
    idle: "Point with one finger and pinch 🤏 to press a button.",
};

/** Lets children answer with their hands in front of the camera. The game says what kind of answer it wants (`ask`).
 *  A game can explain its own point-and-pinch use (`idleHow`), name the button (`startLabel`), and hear when the
 *  camera turns on or off (`onActive`), e.g. to leave room so the panel does not cover the game. */
export default function HandControl({ ask, onAction, idleHow, startLabel = "✋ Answer with my hands", onActive }: { ask: Ask; onAction: (a: Action) => void; idleHow?: string; startLabel?: string; onActive?: (on: boolean) => void }) {
    const [status, setStatus] = useState<Status>("off");
    const [error, setError] = useState("");
    const [seen, setSeen] = useState<Gesture>({ kind: "none" });
    const [progress, setProgress] = useState(0);
    const [message, setMessage] = useState("");
    const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
    const video = useRef<HTMLVideoElement>(null);
    const landmarker = useRef<Landmarker | null>(null);
    const stream = useRef<MediaStream | null>(null);
    const frame = useRef(0);
    const steady = useRef(new Steady());
    const latest = useRef({ ask, onAction, onActive });
    useEffect(() => {
        latest.current = { ask, onAction, onActive };
    });

    function stop() {
        cancelAnimationFrame(frame.current);
        stream.current?.getTracks().forEach((t) => t.stop());
        stream.current = null;
        landmarker.current?.close();
        landmarker.current = null;
        steady.current.reset();
        setCursor(null);
        setSeen({ kind: "none" });
        setProgress(0);
        setStatus("off");
        latest.current.onActive?.(false);
    }
    useEffect(() => () => stop(), []);

    /** Press whatever is under the pointer, like a tap */
    function clickAt(x: number, y: number) {
        const el = document.elementFromPoint(x * window.innerWidth, y * window.innerHeight);
        const target = el?.closest("button, a, [role=button]") as HTMLElement | null;
        if (target && !(target as HTMLButtonElement).disabled) {
            target.click();
            setMessage("🤏 Pressed!");
        } else setMessage("Point at a button, then pinch.");
    }

    function loop() {
        const v = video.current;
        const lm = landmarker.current;
        if (!v || !lm) return;
        if (v.readyState >= 2) {
            const now = clock();
            let hands: Hand[] = [];
            try {
                hands = lm.detectForVideo(v, now).landmarks ?? [];
            } catch {
                /* a dropped frame: try the next one */
            }
            const g = classify(hands);
            const r = steady.current.update(g, now);
            setSeen(r.current);
            setProgress(r.progress);
            const p = hands[0] ? pointer(hands[0]) : null;
            setCursor(p);
            if (r.fire) {
                const a = actionFor(r.fire, latest.current.ask);
                if (a?.kind === "click") {
                    if (p) clickAt(p.x, p.y);
                } else if (a?.kind === "say") setMessage(a.text);
                else if (a) {
                    setMessage(a.kind === "choose" ? `✋ Answer ${a.index + 1}` : a.kind === "type" ? `✋ ${a.typed}` : a.kind === "submit" ? "👍 Checking…" : "👍 Next!");
                    latest.current.onAction(a);
                }
            }
        }
        frame.current = requestAnimationFrame(loop);
    }

    async function start() {
        setError("");
        setMessage("");
        setStatus("loading");
        latest.current.onActive?.(true);
        try {
            if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot use a camera.");
            const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
            stream.current = s;
            const v = video.current!;
            v.srcObject = s;
            await v.play();
            landmarker.current = await loadLandmarker();
            setStatus("on");
            frame.current = requestAnimationFrame(loop);
        } catch (e) {
            stop();
            const name = (e as { name?: string }).name;
            setError(name === "NotAllowedError" ? "The camera was not allowed. A grown-up can allow it in the browser's address bar." : name === "NotFoundError" ? "No camera was found." : `The hand camera could not start: ${(e as Error).message ?? e}`);
            setStatus("error");
        }
    }

    const on = status === "on";
    const ring = 2 * Math.PI * 22;
    return (
        <>
            {on && cursor && (
                <div aria-hidden="true" className="pointer-events-none fixed z-[70] size-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-[#f97316]/80 shadow-lg" style={{ left: `${cursor.x * 100}vw`, top: `${cursor.y * 100}vh`, transform: `translate(-50%, -50%) scale(${seen.kind === "pinch" ? 0.7 : 1})` }} />
            )}
            <aside aria-label="Hand control" className="fixed bottom-4 left-4 z-40 flex max-w-[16rem] flex-col gap-2 rounded-2xl border-4 border-[#1e293b] bg-card p-2 text-sm shadow-lg">
                <video ref={video} muted playsInline aria-hidden="true" className={`${on || status === "loading" ? "block" : "hidden"} aspect-[4/3] w-56 -scale-x-100 rounded-xl bg-black object-cover`} />
                {on && (
                    <div className="flex items-center gap-2" aria-live="polite">
                        <svg viewBox="0 0 50 50" className="size-12 shrink-0" aria-hidden="true">
                            <circle cx="25" cy="25" r="22" fill="none" stroke="#e2e8f0" strokeWidth="5" />
                            <circle cx="25" cy="25" r="22" fill="none" stroke="#22c55e" strokeWidth="5" strokeDasharray={ring} strokeDashoffset={ring * (1 - progress)} transform="rotate(-90 25 25)" strokeLinecap="round" />
                            <text x="25" y="30" textAnchor="middle" fontSize="16" fontWeight="bold" fill="currentColor">
                                {seen.kind === "count" ? seen.n : seen.kind === "thumbsUp" ? "👍" : seen.kind === "pinch" ? "🤏" : "–"}
                            </text>
                        </svg>
                        <div className="min-w-0">
                            <p className="font-bold">{seen.kind === "none" ? "Show me your hand" : gestureLabel(seen)}</p>
                            <p className="text-xs text-muted-foreground">{message || (ask.kind === "idle" && idleHow ? idleHow : HOW[ask.kind])}</p>
                        </div>
                    </div>
                )}
                {status === "loading" && <p className="text-xs text-muted-foreground">⏳ Starting the hand camera (about 10 MB the first time)…</p>}
                {status === "error" && <p className="text-xs font-semibold text-[#b91c1c]">{error}</p>}
                <button type="button" onClick={on || status === "loading" ? stop : start} aria-pressed={on} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
                    {on || status === "loading" ? "✋ Turn the camera off" : startLabel}
                </button>
                {!on && status !== "loading" && <p className="text-[11px] leading-snug text-muted-foreground">Uses the camera to see your fingers. The video stays on this device.</p>}
            </aside>
        </>
    );
}
