"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { G, H, LEVELS, W, WORLDS, crossRiver, dampingRatio, launchSpeed, mirrorSeg, rangeFormula, solved, springMotion, springPeriod, startControls, throwPath, traceRay, type Controls, type Level, type Mirror, type Pt } from "../physics/physics";

type Progress = Record<string, number>;
const SAVE_KEY = "physics-playground-v1";
const starsFor = (tries: number) => (tries <= 2 ? 3 : tries <= 5 ? 2 : 1);

function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">
                    {Number(value.toFixed(3))} {unit}
                </span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#f97316]" />
        </label>
    );
}

/** Plays a list of frames over `ms` milliseconds after `go` changes */
function usePlayback(frames: number, ms: number, go: number) {
    const [i, setI] = useState(-1);
    useEffect(() => {
        if (!go || !frames) return;
        let raf = 0;
        const t0 = performance.now();
        const tick = (t: number) => {
            const k = Math.min(frames - 1, Math.floor(((t - t0) / ms) * frames));
            setI(k);
            if (k < frames - 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [go, frames, ms]);
    return i;
}

function Zigzag({ x, y1, y2 }: { x: number; y1: number; y2: number }) {
    const n = 12;
    const pts = Array.from({ length: n + 1 }, (_, i) => `${x + (i === 0 || i === n ? 0 : i % 2 ? 14 : -14)},${y1 + ((y2 - y1) * i) / n}`).join(" ");
    return <polyline points={pts} fill="none" stroke="#475569" strokeWidth={4} strokeLinejoin="round" />;
}

function MirrorLevel({ level, c, set }: { level: Level & { kind: "mirror" }; c: Controls; set: (c: Controls) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const drag = useRef<{ i: number; mode: "move" | "turn" } | null>(null);
    const mirrors = c.mirrors!;
    const ray = traceRay(level.laser, level.laser.angle, mirrors, level.walls, level.target);
    const at = (e: React.PointerEvent): Pt => {
        const r = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
    };
    const update = (i: number, m: Partial<Mirror>) => set({ mirrors: mirrors.map((x, k) => (k === i ? { ...x, ...m } : x)) });
    return (
        <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full touch-none rounded-3xl border-4 border-[#1e293b] bg-[#0f172a]"
            onPointerMove={(e) => {
                const d = drag.current;
                if (!d) return;
                const p = at(e);
                const m = mirrors[d.i];
                if (d.mode === "move") update(d.i, { x: Math.max(20, Math.min(W - 20, Math.round(p.x))), y: Math.max(20, Math.min(H - 20, Math.round(p.y))) });
                else update(d.i, { angle: Math.round((Math.atan2(p.y - m.y, p.x - m.x) * 180) / Math.PI) });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerLeave={() => (drag.current = null)}
            role="img"
            aria-label={ray.hit ? "The laser reaches the diamond!" : "Move and turn the mirrors to guide the laser to the diamond"}
        >
            {level.walls.map((w, i) => (
                <line key={i} x1={w.a.x} y1={w.a.y} x2={w.b.x} y2={w.b.y} stroke="#64748b" strokeWidth={10} strokeLinecap="round" />
            ))}
            <polyline points={ray.points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#f43f5e" strokeWidth={4} style={{ filter: "drop-shadow(0 0 6px #fb7185)" }} />
            <text x={level.laser.x - 22} y={level.laser.y + 10} fontSize="30">
                🔦
            </text>
            <circle cx={level.target.x} cy={level.target.y} r={level.target.r} fill={ray.hit ? "#22c55e55" : "#38bdf822"} stroke={ray.hit ? "#22c55e" : "#38bdf8"} strokeWidth={3} />
            <text x={level.target.x} y={level.target.y + 11} fontSize="30" textAnchor="middle">
                💎
            </text>
            {mirrors.map((m, i) => {
                const s = mirrorSeg(m);
                return (
                    <g key={i}>
                        <line x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke="#e2e8f0" strokeWidth={8} strokeLinecap="round" />
                        <line x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke="#93c5fd" strokeWidth={3} strokeLinecap="round" />
                        {m.movable && <circle cx={m.x} cy={m.y} r={12} fill="#f97316" stroke="#fff" strokeWidth={2} className="cursor-move" onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { i, mode: "move" }; }} />}
                        {m.turnable && <circle cx={s.b.x} cy={s.b.y} r={10} fill="#a855f7" stroke="#fff" strokeWidth={2} className="cursor-grab" onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = { i, mode: "turn" }; }} />}
                    </g>
                );
            })}
            {ray.hit && (
                <text x={W / 2} y={36} textAnchor="middle" fontSize="28" fill="#4ade80" fontWeight="bold">
                    ✨ You hit the diamond! ✨
                </text>
            )}
        </svg>
    );
}

function Stage({ level, c, go }: { level: Level; c: Controls; go: number }) {
    // springs: an endless bounce at the chosen period
    const [t, setT] = useState(0);
    useEffect(() => {
        if (level.kind !== "period") return;
        let raf = 0;
        const t0 = performance.now();
        const tick = (now: number) => {
            setT((now - t0) / 1000);
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [level.kind]);

    const throwInfo = level.kind === "throw" ? throwPath(c.v!, c.angle!, level.wind, level.wall) : level.kind === "launch" ? throwPath(launchSpeed(c.k!, level.m, c.x!), 45) : null;
    const flightFrames = throwInfo?.points.length ?? 0;
    const flight = usePlayback(flightFrames, Math.max(700, (throwInfo?.time ?? 1) * 500), level.kind === "throw" || level.kind === "launch" ? go : 0);
    const damp = level.kind === "damping" ? springMotion(level.m, level.k, c.c!, 1, 6) : null;
    const dampI = usePlayback(damp?.x.length ?? 0, 4000, level.kind === "damping" ? go : 0);
    const river = level.kind === "river" ? crossRiver(level.boat, c.heading!, level.current, level.width) : null;
    const boatI = usePlayback(60, 2500, level.kind === "river" ? go : 0);

    if (level.kind === "period") {
        const T = springPeriod(c.m!, c.k!);
        const y = 230 + 90 * Math.cos((2 * Math.PI * t) / T);
        const beat = t % level.target < 0.12;
        return (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#ecfeff]" role="img" aria-label={`A ball bouncing on a spring every ${T.toFixed(2)} seconds`}>
                <rect x="220" y="20" width="160" height="16" fill="#475569" rx="4" />
                <Zigzag x={300} y1={36} y2={y - 20 - c.m! * 6} />
                <circle cx={300} cy={y} r={20 + c.m! * 6} fill="#f97316" stroke="#1e293b" strokeWidth={3} />
                <circle cx={500} cy={200} r={beat ? 34 : 26} fill={beat ? "#facc15" : "#fde68a"} stroke="#1e293b" strokeWidth={3} />
                <text x={500} y={210} textAnchor="middle" fontSize="26">
                    🥁
                </text>
                <text x={500} y={260} textAnchor="middle" fontSize="14" fontWeight="bold">
                    beat every {level.target} s
                </text>
                <text x={90} y={200} textAnchor="middle" fontSize="16" fontWeight="bold">
                    T = {T.toFixed(2)} s
                </text>
            </svg>
        );
    }
    if (level.kind === "damping") {
        const i = Math.max(0, dampI);
        const x = damp!.x[i];
        const ζ = dampingRatio(c.c!, level.m, level.k);
        return (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#f0fdf4]" role="img" aria-label="A car bouncing on its spring">
                <Zigzag x={150} y1={330} y2={220 - x * 70} />
                <text x={150} y={210 - x * 70} textAnchor="middle" fontSize="70">
                    🚙
                </text>
                <rect x="60" y="330" width="180" height="14" fill="#475569" rx="4" />
                <polyline points={damp!.x.map((v, k) => `${280 + (k / damp!.x.length) * 300},${200 - v * 120}`).join(" ")} fill="none" stroke="#94a3b8" strokeWidth={2} />
                <line x1="280" x2="580" y1="200" y2="200" stroke="#cbd5e1" strokeDasharray="4 4" />
                {dampI >= 0 && <circle cx={280 + (i / damp!.x.length) * 300} cy={200 - x * 120} r={6} fill="#ef4444" />}
                <text x={430} y={360} textAnchor="middle" fontSize="14" fontWeight="bold">
                    damping ratio ζ = {ζ.toFixed(2)} {ζ < 0.9 ? "(wobbly)" : ζ > 1.1 ? "(sluggish)" : "(just right)"}
                </text>
            </svg>
        );
    }
    if (level.kind === "throw" || level.kind === "launch") {
        const goal = level.kind === "throw" ? level.target : level.basket;
        const span = Math.max(goal.x * 1.35, 10);
        const sx = (W - 60) / span;
        const toPx = (p: Pt) => ({ x: 40 + p.x * sx, y: 340 - p.y * sx });
        const pts = throwInfo!.points.map(toPx);
        const ball = flight >= 0 ? pts[flight] : toPx({ x: 0, y: 0 });
        const landed = flight === flightFrames - 1;
        const ok = solved(level, c);
        return (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#e0f2fe]" role="img" aria-label="The flight path">
                <rect x="0" y="340" width={W} height="60" fill="#86efac" />
                {level.kind === "throw" && level.wind !== 0 && (
                    <text x={W / 2} y={40} textAnchor="middle" fontSize="18" fontWeight="bold" fill="#0369a1">
                        {level.wind < 0 ? "⬅️ 💨 headwind 💨 ⬅️" : "➡️ tailwind ➡️"}
                    </text>
                )}
                {level.kind === "throw" && level.wall && <rect x={40 + level.wall.x * sx - 8} y={340 - level.wall.h * sx} width={16} height={level.wall.h * sx} fill="#78716c" stroke="#44403c" strokeWidth={2} />}
                {level.kind === "throw" && level.wall && (
                    <text x={40 + level.wall.x * sx} y={340 - level.wall.h * sx - 6} textAnchor="middle" fontSize="24">
                        🏰
                    </text>
                )}
                <rect x={40 + (goal.x - goal.w / 2) * sx} y={334} width={goal.w * sx} height={12} fill="#f43f5e" rx={3} />
                <text x={40 + goal.x * sx} y={330} textAnchor="middle" fontSize="30">
                    {level.kind === "throw" ? "🎯" : "🧺"}
                </text>
                {flight >= 0 && <polyline points={pts.slice(0, flight + 1).map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#f97316" strokeWidth={3} strokeDasharray="6 5" />}
                <text x={ball.x} y={ball.y + 10} textAnchor="middle" fontSize="28">
                    {level.kind === "throw" ? "🍉" : "🐸"}
                </text>
                <text x={30} y={360} fontSize="30">
                    {level.kind === "throw" ? "💣" : "🌀"}
                </text>
                {landed && (
                    <text x={W / 2} y={80} textAnchor="middle" fontSize="24" fontWeight="bold" fill={ok ? "#15803d" : "#b45309"}>
                        {throwInfo!.hitWall ? "Bonk! It hit the wall." : ok ? "🎉 Bullseye!" : `Landed at ${throwInfo!.landX.toFixed(1)} m (target ${goal.x} m)`}
                    </text>
                )}
            </svg>
        );
    }
    if (level.kind === "river") {
        const r = river!;
        const sx = 300 / level.width;
        const k = Math.max(0, boatI) / 59;
        const drift = Number.isFinite(r.drift) ? r.drift : 0;
        const bx = 120 + drift * k * sx;
        const by = 340 - k * level.width * sx;
        const ok = solved(level, c);
        return (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#86efac]" role="img" aria-label="A boat crossing the river">
                <rect x="0" y={40} width={W} height={300} fill="#38bdf8" />
                {[80, 160, 240].map((y) => (
                    <text key={y} x={W - 60} y={y + 60} fontSize="22" fill="#e0f2fe">
                        ➡️ ➡️
                    </text>
                ))}
                <text x={120 + level.dock * sx} y={34} textAnchor="middle" fontSize="30">
                    🏝
                </text>
                <rect x={120 + (level.dock - level.tol) * sx} y={34} width={2 * level.tol * sx} height={8} fill="#a16207" />
                {boatI >= 0 && <line x1={120} y1={340} x2={bx} y2={by} stroke="#ffffff" strokeWidth={2} strokeDasharray="5 5" />}
                <g transform={`translate(${bx} ${by}) rotate(${-c.heading!})`}>
                    <text x={0} y={10} textAnchor="middle" fontSize="34" transform="rotate(90)">
                        🚤
                    </text>
                </g>
                <text x={W / 2} y={390} textAnchor="middle" fontSize="14" fontWeight="bold">
                    current {level.current} m/s · boat {level.boat} m/s · crossing takes {Number.isFinite(r.time) ? r.time.toFixed(1) : "forever"} s
                </text>
                {boatI === 59 && (
                    <text x={W / 2} y={200} textAnchor="middle" fontSize="24" fontWeight="bold" fill={ok ? "#14532d" : "#7c2d12"}>
                        {ok ? "🎉 Docked!" : `Landed ${Math.abs(drift - level.dock).toFixed(1)} m ${drift > level.dock ? "downstream" : "upstream"} of the dock`}
                    </text>
                )}
            </svg>
        );
    }
    return null;
}

function Play({ level, onDone, onBack }: { level: Level; onDone: (stars: number) => void; onBack: () => void }) {
    const [c, setC] = useState<Controls>(() => startControls(level));
    const [go, setGo] = useState(0);
    const [tries, setTries] = useState(0);
    const [win, setWin] = useState(false);
    const isMirror = level.kind === "mirror";
    const ok = solved(level, c);
    useEffect(() => {
        if (isMirror && ok && !win) {
            const t = setTimeout(() => setWin(true), 400);
            return () => clearTimeout(t);
        }
    }, [isMirror, ok, win]);
    function launch() {
        setTries((n) => n + 1);
        setGo((n) => n + 1);
        if (ok) setTimeout(() => setWin(true), level.kind === "period" ? 300 : 2600);
    }
    const set = (p: Controls) => setC((x) => ({ ...x, ...p }));
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {WORLDS[level.world].icon} {level.title}
                </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
                {isMirror ? <MirrorLevel level={level} c={c} set={set} /> : <Stage level={level} c={c} go={go} />}
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                        {isMirror && <p className="mt-2 text-sm text-muted-foreground">🟠 drag the orange dot to move a mirror · 🟣 drag the purple dot to turn it</p>}
                    </section>
                    <section className="card-pop flex flex-col gap-3 p-4">
                        {level.kind === "period" && (
                            <>
                                <Slider label="⚖️ Mass" value={c.m!} min={0.2} max={4} step={0.05} unit="kg" onChange={(m) => set({ m })} />
                                <Slider label="🌀 Stiffness k" value={c.k!} min={5} max={120} step={0.5} unit="N/m" onChange={(k) => set({ k })} />
                            </>
                        )}
                        {level.kind === "launch" && (
                            <>
                                <Slider label="🌀 Spring stiffness k" value={c.k!} min={20} max={500} step={5} unit="N/m" onChange={(k) => set({ k })} />
                                <Slider label="✊ Squeeze" value={c.x!} min={0.05} max={0.6} step={0.01} unit="m" onChange={(x) => set({ x })} />
                                <p className="text-xs text-muted-foreground">Speed v = x√(k/m) = {launchSpeed(c.k!, level.m, c.x!).toFixed(1)} m/s → lands about {rangeFormula(launchSpeed(c.k!, level.m, c.x!), 45).toFixed(1)} m away</p>
                            </>
                        )}
                        {level.kind === "damping" && <Slider label="🛞 Damping c" value={c.c!} min={0} max={30} step={0.5} unit="N·s/m" onChange={(cc) => set({ c: cc })} />}
                        {level.kind === "throw" && (
                            <>
                                <Slider label="📐 Angle" value={c.angle!} min={5} max={85} step={1} unit="°" onChange={(angle) => set({ angle })} />
                                <Slider label="💨 Speed" value={c.v!} min={5} max={30} step={0.25} unit="m/s" onChange={(v) => set({ v })} />
                            </>
                        )}
                        {level.kind === "river" && <Slider label="🧭 Aim upstream by" value={c.heading!} min={-40} max={60} step={1} unit="°" onChange={(heading) => set({ heading })} />}
                        {!isMirror && (
                            <button type="button" onClick={launch} className="btn-chunky btn-chunky-primary">
                                {level.kind === "period" ? "✅ Check the beat" : "🚀 Go!"}
                            </button>
                        )}
                        {tries > 0 && !win && !ok && <p className="text-sm font-semibold text-[#b45309]">Not yet! Change something and try again. ({tries} tr{tries === 1 ? "y" : "ies"})</p>}
                        {level.kind === "period" && tries > 0 && !ok && <p className="text-xs">The ball takes {springPeriod(c.m!, c.k!).toFixed(2)} s per bounce: {springPeriod(c.m!, c.k!) > level.target ? "too slow. Make it lighter or the spring stiffer." : "too fast. Make it heavier or the spring softer."}</p>}
                    </section>
                    {win && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(isMirror ? 3 : starsFor(tries))}</p>
                            <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                            <button type="button" onClick={() => onDone(isMirror ? 3 : starsFor(tries))} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        </section>
                    )}
                    <p className="text-xs text-muted-foreground">g = {G} m/s²</p>
                </aside>
            </div>
        </div>
    );
}

export default function PhysicsPlayground() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                onBack={() => setLevelId(null)}
                onDone={(stars) => {
                    setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🧲 Physics Playground</h1>
                    <p className="text-muted-foreground">Move mirrors, squeeze springs, throw watermelons and steer boats. Every level is real physics!</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === wi).map((l) => {
                                const s = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">{l.title}</span>
                                        <span aria-label={`${s} of 3 stars`}>
                                            {"⭐".repeat(s)}
                                            <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}
