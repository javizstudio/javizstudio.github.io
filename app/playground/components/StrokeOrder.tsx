"use client";

import { useEffect, useRef, useState } from "react";
import type HanziWriterType from "hanzi-writer";

type Mode = "watch" | "practise";

// Only real Chinese characters get a stroke box (skips "…" in 因为…所以…)
const isHanzi = (ch: string) => /\p{Script=Han}/u.test(ch);

// Stroke data is fetched per character from the jsDelivr CDN (works on a static site)
const loadCharData = (char: string) =>
    fetch(`https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/${encodeURIComponent(char)}.json`).then((r) => {
        if (!r.ok) throw new Error(`No stroke data for ${char}`);
        return r.json();
    });

// Hanzi Writer only understands hex/rgb colours, but the theme uses oklch,
// which browsers report back as oklch()/lab(). Paint the colour onto a 1px
// canvas and read the pixel to get plain rgb, whatever format the browser uses.
function toRgb(cssColor: string, fallback: string): string {
    const color = cssColor.trim();
    if (!color) return fallback;
    try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return fallback;
        ctx.fillStyle = fallback; // stays as fallback if the browser rejects `color`
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        return `rgb(${r}, ${g}, ${b})`;
    } catch {
        return fallback;
    }
}

type Props = { word: string; size?: number };

export default function StrokeOrder({ word, size = 140 }: Props) {
    const chars = Array.from(word).filter(isHanzi);
    const boxes = useRef<(HTMLDivElement | null)[]>([]);
    const writers = useRef<HanziWriterType[]>([]);
    const [mode, setMode] = useState<Mode>("watch");
    const [failed, setFailed] = useState(false);
    const [done, setDone] = useState<boolean[]>([]);

    // Create one writer per character. The parent remounts this component per word (key),
    // so mode/failed/done start fresh without resetting state inside the effect.
    useEffect(() => {
        let cancelled = false;
        const els = boxes.current;
        const created: HanziWriterType[] = [];
        writers.current = created;

        import("hanzi-writer").then(({ default: HanziWriter }) => {
            if (cancelled) return;
            const style = getComputedStyle(document.documentElement);
            const stroke = toRgb(style.getPropertyValue("--foreground"), "#1e2a44");
            const accent = toRgb(style.getPropertyValue("--primary"), "#2f6fa8");
            const outline = toRgb(style.getPropertyValue("--border"), "#c5d3e0");

            chars.forEach((ch, i) => {
                const el = els[i];
                if (!el) return;
                el.innerHTML = "";
                created[i] = HanziWriter.create(el, ch, {
                    width: size,
                    height: size,
                    padding: 8,
                    showOutline: true,
                    strokeColor: stroke,
                    radicalColor: accent,
                    outlineColor: outline,
                    highlightColor: accent,
                    drawingColor: accent,
                    strokeAnimationSpeed: 1,
                    delayBetweenStrokes: 250,
                    charDataLoader: (c, onLoad, onError) => {
                        loadCharData(c).then(onLoad).catch((e) => {
                            if (!cancelled) setFailed(true);
                            onError(e);
                        });
                    },
                });
            });
            // Play the first animation straight away so kids see it move
            void animateAll();
        });

        return () => {
            cancelled = true;
            created.forEach((wr) => wr?.cancelQuiz());
            els.forEach((el) => el && (el.innerHTML = ""));
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [word, size]);

    // Animate characters one after another (e.g. 熊 then 猫)
    async function animateAll() {
        writers.current.forEach((wr) => wr?.cancelQuiz());
        writers.current.forEach((wr) => wr?.showCharacter());
        for (const wr of writers.current) {
            if (!wr) continue;
            await wr.animateCharacter();
        }
    }

    function startPractise() {
        setMode("practise");
        setDone(chars.map(() => false));
        writers.current.forEach((wr, i) => {
            if (!wr) return;
            wr.quiz({
                showHintAfterMisses: 2, // flash the next stroke after 2 wrong tries
                highlightOnComplete: true,
                onComplete: () => setDone((d) => d.map((v, j) => (j === i ? true : v))),
            });
        });
    }

    function startWatch() {
        setMode("watch");
        void animateAll();
    }

    if (chars.length === 0) return null;

    const allDone = mode === "practise" && done.length > 0 && done.every(Boolean);

    return (
        <div className="card-pop p-4 sm:p-5">
            <div className="flex flex-wrap justify-center gap-3" style={{ touchAction: mode === "practise" ? "none" : "auto" }}>
                {chars.map((ch, i) => (
                    <div
                        key={`${word}-${i}`}
                        ref={(el) => {
                            boxes.current[i] = el;
                        }}
                        role="img"
                        aria-label={`Stroke order for ${ch}`}
                        className="hanzi-grid rounded-2xl bg-background"
                        style={{ width: size, height: size }}
                    />
                ))}
            </div>

            {failed ? (
                <p className="mt-3 text-center text-base text-muted-foreground">
                    😕 Couldn&apos;t load the strokes. Check your internet and try again.
                </p>
            ) : (
                <p className="mt-3 text-center text-base text-muted-foreground" aria-live="polite">
                    {mode === "watch"
                        ? "Watch the order of the strokes ✍️"
                        : allDone
                          ? "🎉 Well done, you wrote it!"
                          : "Your turn! Trace each stroke with your finger or mouse."}
                </p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                    type="button"
                    onClick={startWatch}
                    className={`rounded-full border-2 px-4 py-2.5 text-base font-semibold transition-colors ${
                        mode === "watch" ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:bg-accent"
                    }`}
                >
                    ▶️ {mode === "watch" ? "Replay" : "Watch"}
                </button>
                <button
                    type="button"
                    onClick={startPractise}
                    className={`rounded-full border-2 px-4 py-2.5 text-base font-semibold transition-colors ${
                        mode === "practise" ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:bg-accent"
                    }`}
                >
                    ✏️ {mode === "practise" ? "Try again" : "Practise"}
                </button>
            </div>
        </div>
    );
}
