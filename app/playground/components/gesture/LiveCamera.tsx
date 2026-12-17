"use client";

import { useEffect, useRef, useState } from "react";
import { FINGER_NAMES, type Hand } from "../../gesture-lab/hand-model";
import { readHand, realHand, type Reading } from "../../gesture-lab/reference";
import { LiveDebounce, fingersOut, matches, type Rule } from "../../gesture-lab/rules";

// The hand model (MediaPipe tasks-vision) is loaded from a CDN only when the player turns the camera on, the same way
// the Hand control component does it. The video never leaves the device: only the 21 points of the hand are used, here.
const VERSION = "1.3.0";
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/vision_bundle.mjs`;
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

type Detection = { landmarks: Hand[]; handedness?: { score: number; categoryName: string }[][] };
type Landmarker = { detectForVideo: (v: HTMLVideoElement, t: number) => Detection; close: () => void };
type Vision = {
    FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> };
    HandLandmarker: { createFromOptions: (files: unknown, options: Record<string, unknown>) => Promise<Landmarker> };
};
type Status = "off" | "loading" | "on" | "error";
/** The clock for the camera loop (kept outside the component: the lint rules do not allow clocks while rendering) */
const clock = () => performance.now();

async function loadLandmarker(): Promise<Landmarker> {
    const vision = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ LIB)) as Vision;
    const files = await vision.FilesetResolver.forVisionTasks(WASM);
    const make = (delegate: "GPU" | "CPU") => vision.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: "VIDEO", numHands: 1, minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
    try {
        return await make("GPU");
    } catch {
        return make("CPU");
    }
}

export type SavedRule = { id: string; title: string; rule: Rule };
type Live = { has: boolean; reading: Reading; raw: boolean; steady: boolean; out: boolean[]; label: string; real: string; score: number };
const NONE: Live = { has: false, reading: "unknown", raw: false, steady: false, out: [false, false, false, false, false], label: "", real: "", score: 0 };

const LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];

/** Runs the rules the player built in Part B on their real hand. Optional: everything else works without a camera. */
export default function LiveCamera({ rules, onClose }: { rules: SavedRule[]; onClose: () => void }) {
    const [status, setStatus] = useState<Status>("off");
    const [error, setError] = useState("");
    const [live, setLive] = useState<Live>(NONE);
    const [pick, setPick] = useState(rules[0]?.id ?? "");
    const video = useRef<HTMLVideoElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const landmarker = useRef<Landmarker | null>(null);
    const stream = useRef<MediaStream | null>(null);
    const frame = useRef(0);
    const debouncer = useRef(new LiveDebounce());
    const chosen = rules.find((r) => r.id === pick) ?? rules[0];
    const latest = useRef<{ rule: Rule | null }>({ rule: null });
    useEffect(() => {
        latest.current = { rule: chosen?.rule ?? null };
        debouncer.current.reset();
    }, [chosen]);

    function stop() {
        cancelAnimationFrame(frame.current);
        stream.current?.getTracks().forEach((t) => t.stop());
        stream.current = null;
        landmarker.current?.close();
        landmarker.current = null;
        debouncer.current.reset();
        setLive(NONE);
        setStatus("off");
    }
    useEffect(() => () => stop(), []);

    function draw(h: Hand | null, w: number, hgt: number) {
        const c = canvas.current;
        const ctx = c?.getContext("2d");
        if (!c || !ctx) return;
        if (c.width !== w) c.width = w;
        if (c.height !== hgt) c.height = hgt;
        ctx.clearRect(0, 0, w, hgt);
        if (!h) return;
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#22c55e";
        for (const [a, b] of LINKS) {
            ctx.beginPath();
            ctx.moveTo(h[a].x * w, h[a].y * hgt);
            ctx.lineTo(h[b].x * w, h[b].y * hgt);
            ctx.stroke();
        }
        ctx.fillStyle = "#f97316";
        for (const p of h) {
            ctx.beginPath();
            ctx.arc(p.x * w, p.y * hgt, 4, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function loop() {
        const v = video.current;
        const lm = landmarker.current;
        if (!v || !lm) return;
        if (v.readyState >= 2 && v.videoWidth) {
            let result: Detection = { landmarks: [] };
            try {
                result = lm.detectForVideo(v, clock());
            } catch {
                /* a dropped frame: try the next one */
            }
            const aspect = v.videoWidth / v.videoHeight;
            const h = result.landmarks?.[0] ?? null;
            draw(h, v.videoWidth, v.videoHeight);
            const rule = latest.current.rule;
            if (h) {
                const cat = result.handedness?.[0]?.[0];
                const score = cat?.score ?? 0;
                const raw = rule ? matches(rule, { landmarks: h, score }, aspect) : false;
                const steady = rule ? debouncer.current.push(raw, rule.holdFrames, rule.releaseFrames) : false;
                const label = cat?.categoryName === "Right" ? "Right" : "Left";
                setLive({ has: true, reading: readHand(h, aspect), raw, steady, out: fingersOut(rule ?? { method: "angle", threshold: 146 }, h, aspect), label: cat ? label : "", real: cat ? realHand(label, false) : "", score });
            } else {
                // no hand: the rule sees nothing, which counts as "no"
                const steady = rule ? debouncer.current.push(false, rule.holdFrames, rule.releaseFrames) : false;
                setLive({ ...NONE, steady });
            }
        }
        frame.current = requestAnimationFrame(loop);
    }

    async function start() {
        setError("");
        setStatus("loading");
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
            setError(name === "NotAllowedError" ? "The camera was not allowed. You can allow it in the browser's address bar." : name === "NotFoundError" ? "No camera was found." : `The hand camera could not start: ${(e as Error).message ?? e}`);
            setStatus("error");
        }
    }

    const on = status === "on";
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-3">
                <button type="button" onClick={() => { stop(); onClose(); }} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <h2 className="text-xl font-extrabold">📷 Live camera: your rules on your hand</h2>
            </div>
            <p className="card-pop p-3 text-sm leading-relaxed">
                🔒 The camera is <b>optional</b> and starts only when you press the button. Your video <b>never leaves this device</b>: it is not uploaded or saved. Only the 21 hand points are used, here in your browser. The first time, the hand model (about 10 MB) is downloaded from a public CDN.
            </p>
            <div className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <div className="card-pop p-2">
                    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#0f172a]">
                        <video ref={video} muted playsInline aria-label="Your camera, mirrored" className="absolute inset-0 size-full -scale-x-100 object-cover" />
                        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full -scale-x-100 object-cover" />
                        {!on && <p className="absolute inset-0 flex items-center justify-center p-4 text-center font-semibold text-white">{status === "loading" ? "⏳ Starting the hand camera…" : "The camera is off."}</p>}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">The picture you see is mirrored like a selfie. The hand model gets the straight frame, so its Left and Right are swapped. This page swaps them back.</p>
                </div>
                <div className="card-pop flex flex-col gap-3 p-4">
                    {rules.length === 0 ? (
                        <p className="text-sm font-semibold">You have no saved rules yet. Solve a rule level in Part B (level 6 or later) and your rule will show up here.</p>
                    ) : (
                        <label className="block text-sm font-bold">
                            Your rule
                            <select value={chosen?.id ?? ""} onChange={(e) => setPick(e.target.value)} className="mt-1 w-full rounded-lg border-2 border-border bg-card p-2">
                                {rules.map((r) => (
                                    <option key={r.id} value={r.id}>
                                        {r.title}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <button type="button" onClick={on || status === "loading" ? stop : start} aria-pressed={on} className="btn-chunky btn-chunky-primary">
                        {on || status === "loading" ? "✋ Turn the camera off" : "📷 Turn the camera on"}
                    </button>
                    {status === "error" && <p className="text-sm font-semibold text-[#b91c1c]">{error}</p>}
                    {on && (
                        <div className="flex flex-col gap-2 text-sm" aria-live="polite">
                            <div className={`flex items-center justify-center rounded-2xl border-4 p-3 text-xl font-extrabold ${live.steady ? "border-[#16a34a] bg-[#dcfce7]" : "border-border bg-card"}`}>{live.steady ? "🟢 Your gesture is ON" : "⚪ Off"}</div>
                            <p>
                                Rule says (this frame): <b>{live.raw ? "yes" : "no"}</b>
                            </p>
                            <p>
                                Reference reader: <b>{live.has ? live.reading : "no hand"}</b>
                            </p>
                            <p>
                                Fingers out ({chosen?.rule.method ?? "angle"}):{" "}
                                <b>
                                    {live.has
                                        ? FINGER_NAMES.filter((_, i) => live.out[i])
                                              .join(", ") || "none"
                                        : "-"}
                                </b>
                            </p>
                            <p>
                                Tracker says <b>{live.label || "-"}</b>, real hand <b>{live.real || "-"}</b>, score <b>{live.has ? live.score.toFixed(2) : "-"}</b>
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
