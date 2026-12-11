"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ASSET_INFO, type AssetMap } from "../../svg-art-studio/library";
import { LEVELS, VIEW_H, VIEW_W, advance, loadLevel, START_LIVES, type Game, type Input } from "../../svg-art-studio/platformer";
import { SOUND_KEY, playSound } from "../../svg-art-studio/sound";
import { SCALE, drawGame, loadSprites, missingAssets, type Sprites } from "./draw";

type Ui = { status: "play" | "clear" | "over"; level: number; won: boolean };

const KEYS: Record<string, keyof Input> = { ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right", ArrowUp: "jump", w: "jump", W: "jump", " ": "jump" };

/** Plays the built-in platformer. Everything on screen comes from the library, or is a labelled placeholder box. */
export default function GameView({ assets }: { assets: AssetMap }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const game = useRef<Game | null>(null);
    const sprites = useRef<Sprites>({});
    const input = useRef<Input>({ left: false, right: false, jump: false });
    const soundOn = useRef(true);
    const [ready, setReady] = useState(false);
    const [started, setStarted] = useState(false);
    const [ui, setUi] = useState<Ui>({ status: "play", level: 0, won: false });
    const [missing, setMissing] = useState<string[]>([]);
    const [sound, setSound] = useState(true);

    // draw the saved pictures once, at the game's scale
    useEffect(() => {
        let live = true;
        void loadSprites(assets).then((s) => {
            if (!live) return;
            sprites.current = s;
            setMissing(missingAssets(s));
            setReady(true);
        });
        return () => {
            live = false;
        };
    }, [assets]);

    useEffect(() => {
        const t = setTimeout(() => {
            const v = localStorage.getItem(SOUND_KEY);
            if (v === "off") {
                soundOn.current = false;
                setSound(false);
            }
        }, 0);
        return () => clearTimeout(t);
    }, []);

    const begin = useCallback((level: number, lives = START_LIVES, score = 0) => {
        game.current = loadLevel(level, lives, score);
        setUi({ status: "play", level, won: false });
    }, []);

    // the game loop: a fixed step for physics, any frame rate for drawing
    useEffect(() => {
        if (!started || !ready) return;
        const cv = canvas.current;
        const ctx = cv?.getContext("2d");
        if (!cv || !ctx) return;
        let raf = 0, last = 0, left = 0;
        const tick = (t: number) => {
            const g = game.current;
            if (g) {
                const dt = last ? (t - last) / 1000 : 0;
                last = t;
                if (g.status === "play") {
                    const lives = g.lives, status = g.status;
                    left = advance(g, input.current, left, dt);
                    for (const e of g.events) playSound(e, soundOn.current);
                    if (g.status !== status || g.lives !== lives) setUi((u) => ({ ...u, status: g.status, won: g.status === "clear" && g.level === LEVELS.length - 1 }));
                }
                drawGame(ctx, g, sprites.current);
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [started, ready]);

    // keyboard
    useEffect(() => {
        if (!started) return;
        const set = (e: KeyboardEvent, on: boolean) => {
            const k = KEYS[e.key];
            if (!k) return;
            const el = e.target as HTMLElement | null;
            if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
            input.current[k] = on;
            e.preventDefault();
        };
        const down = (e: KeyboardEvent) => set(e, true);
        const up = (e: KeyboardEvent) => set(e, false);
        window.addEventListener("keydown", down);
        window.addEventListener("keyup", up);
        return () => {
            window.removeEventListener("keydown", down);
            window.removeEventListener("keyup", up);
        };
    }, [started]);

    const hold = (k: keyof Input) => ({
        onPointerDown: (e: React.PointerEvent) => {
            e.preventDefault();
            input.current[k] = true;
        },
        onPointerUp: () => {
            input.current[k] = false;
        },
        onPointerLeave: () => {
            input.current[k] = false;
        },
        onPointerCancel: () => {
            input.current[k] = false;
        },
        onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    });

    function start(level = 0) {
        begin(level);
        setStarted(true);
    }
    function next() {
        const g = game.current;
        if (!g) return;
        if (g.level + 1 < LEVELS.length) begin(g.level + 1, g.lives, g.score);
        else start(0);
    }
    function toggleSound() {
        const on = !soundOn.current;
        soundOn.current = on;
        setSound(on);
        localStorage.setItem(SOUND_KEY, on ? "on" : "off");
        playSound("coin", on);
    }

    return (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
            <div className="card-pop p-4">
                <h2 className="text-xl font-bold">🎮 Play your game</h2>
                <p className="text-sm text-muted-foreground">
                    A small platformer. It draws only <strong>your</strong> art from the library. Anything you have not drawn yet shows as a labelled box. Arrow keys or A/D to move, up, W or space to jump. Jump on enemies to stomp them. Reach the flag.
                </p>
                {ready && missing.length > 0 && (
                    <p className="mt-2 rounded-xl bg-background px-3 py-2 text-sm">
                        📦 Still boxes: {missing.map((m) => ASSET_INFO[m as keyof typeof ASSET_INFO].label).join(", ")}. Finish those missions to draw them.
                    </p>
                )}
                {ready && missing.length === 0 && <p className="mt-2 rounded-xl bg-background px-3 py-2 text-sm">🌟 Every picture in this game is yours.</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    {!started ? (
                        <button type="button" className="btn-chunky btn-chunky-primary" disabled={!ready} onClick={() => start(0)}>
                            {ready ? "▶ Play" : "Loading your art…"}
                        </button>
                    ) : (
                        <>
                            {LEVELS.map((_, i) => (
                                <button key={i} type="button" onClick={() => start(i)} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${ui.level === i ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-accent"}`}>
                                    Level {i + 1}
                                </button>
                            ))}
                            <button type="button" onClick={() => start(ui.level)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                ↺ Restart
                            </button>
                        </>
                    )}
                    <button type="button" onClick={toggleSound} aria-pressed={sound} className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Sound effects on or off">
                        {sound ? "🔊 Sound on" : "🔇 Sound off"}
                    </button>
                </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl border-4 border-[#1e293b] bg-[#0f172a]">
                <canvas ref={canvas} width={VIEW_W * SCALE} height={VIEW_H * SCALE} className="block w-full" style={{ imageRendering: "pixelated" }} aria-label="The game" />
                {started && ui.status !== "play" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/55 p-4 text-center text-white">
                        <p className="text-2xl font-bold">{ui.status === "over" ? "💔 Game over" : ui.won ? "🏆 You finished your game!" : "🚩 Level clear!"}</p>
                        {ui.status === "over" ? (
                            <button type="button" className="btn-chunky btn-chunky-primary" onClick={() => start(ui.level)}>
                                ↺ Try again
                            </button>
                        ) : (
                            <button type="button" className="btn-chunky btn-chunky-primary" onClick={next}>
                                {ui.won ? "↺ Play again" : "Next level →"}
                            </button>
                        )}
                    </div>
                )}
            </div>

            <div className="flex select-none items-center justify-between gap-3" aria-label="Touch controls">
                <div className="flex gap-3">
                    <button type="button" className="btn-chunky btn-chunky-sunny touch-none px-6 text-2xl" aria-label="Move left" {...hold("left")}>
                        ◀
                    </button>
                    <button type="button" className="btn-chunky btn-chunky-sunny touch-none px-6 text-2xl" aria-label="Move right" {...hold("right")}>
                        ▶
                    </button>
                </div>
                <button type="button" className="btn-chunky btn-chunky-primary touch-none px-8 text-2xl" aria-label="Jump" {...hold("jump")}>
                    ⤴ Jump
                </button>
            </div>
        </div>
    );
}
