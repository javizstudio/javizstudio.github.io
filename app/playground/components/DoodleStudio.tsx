"use client";

import rough from "roughjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DAB, DIRECTION_WORD, H, W, levelFor, dotsNeeded, matchStroke, outline, shadeProgress, stippleProgress, type Pt, type ShadeResult, type StippleResult } from "../doodle-studio/geometry";
import { LESSONS, WORLDS, lessonsOf, type Lesson, type Step } from "../doodle-studio/lessons";
import { layoutMeme } from "../doodle-studio/meme";
import { guide, sceneParts, stepDrawables } from "../doodle-studio/render";
import { POSE_WORLD } from "../doodle-studio/pose-lessons";
import PoseMaker from "./doodle/PoseMaker";
import PoseWorld from "./doodle/PoseWorld";

type Progress = { stars: Record<string, number>; sound: boolean };
const SAVE_KEY = "doodle-studio-v1";
const EMPTY: Progress = { stars: {}, sound: true };
const SCALE = 2;
const PAPER = "#fffbeb";
const CHEERS = ["Lovely line!", "Great tracing!", "Nice and smooth!", "You drew it!", "Beautiful!", "Super!"];
const FONT = '"Comic Sans MS", "Chalkboard SE", "Segoe Print", cursive';
const starsFor = (helps: number) => (helps === 0 ? 3 : helps <= 2 ? 2 : 1);

function Thumb({ lesson, colour }: { lesson: Lesson; colour: boolean }) {
    const parts = useMemo(() => sceneParts(lesson.steps), [lesson]);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="aspect-[4/3] w-full rounded-xl border-2 border-border bg-[#fffbeb]" style={colour ? undefined : { filter: "grayscale(1)", opacity: 0.45 }} aria-hidden="true">
            {parts.map((p, i) => (
                <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={p.dash} />
            ))}
        </svg>
    );
}

function Play({ lesson, sound, onExit, onDone, onNext }: { lesson: Lesson; sound: boolean; onExit: () => void; onDone: (stars: number) => void; onNext?: () => void }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const audio = useRef<AudioContext | null>(null);
    const stroke = useRef<Pt[]>([]);
    /** the pencil lines drawn so far in the shading step */
    const lines = useRef<Pt[][]>([]);
    const drawing = useRef(false);
    const [stepIdx, setStepIdx] = useState(0);
    const [matched, setMatched] = useState<boolean[]>(() => lesson.steps[0].shapes.map(() => false));
    const [helps, setHelps] = useState(0);
    const [message, setMessage] = useState("");
    const [done, setDone] = useState(false);
    const [caption, setCaption] = useState<number | null>(null);
    const [cheer, setCheer] = useState(0);
    const [shadeResult, setShadeResult] = useState<ShadeResult | null>(null);
    const [dotResult, setDotResult] = useState<StippleResult | null>(null);
    const [rev, setRev] = useState(0);

    const drawn = useMemo(() => lesson.steps.map((st, i) => stepDrawables(st, i)), [lesson]);
    const guides = useMemo(() => lesson.steps.map((st) => (st.shade ? [guide(st.shade.region, 9)] : st.stipple ? [guide(st.stipple.region, 9)] : st.shapes.map((sh, j) => guide(sh, 9 + j)))), [lesson]);
    const step = lesson.steps[Math.min(stepIdx, lesson.steps.length - 1)];

    const tone = useCallback(
        (notes: number[]) => {
            if (!sound) return;
            const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return;
            const ctx = (audio.current ??= new Ctx());
            void ctx.resume();
            notes.forEach((hz, i) => {
                const t0 = ctx.currentTime + i * 0.1;
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.type = "triangle";
                osc.frequency.value = hz;
                g.gain.setValueAtTime(0.0001, t0);
                g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
                osc.connect(g).connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.35);
            });
        },
        [sound],
    );

    // ---------- painting ----------
    const paint = useCallback(() => {
        const cv = canvas.current;
        const ctx = cv?.getContext("2d");
        if (!cv || !ctx) return;
        void rev; // repaint when the pencil lines change
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
        ctx.fillStyle = PAPER;
        ctx.fillRect(0, 0, W, H);
        const rc = rough.canvas(cv);
        const text = (t: NonNullable<Step["text"]>) => {
            ctx.font = `${t.size ?? 18}px ${FONT}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#475569";
            ctx.fillText(t.t, t.x, t.y);
        };
        // every finished step (all of them once the picture is done, so the last step shows too)
        for (let i = 0; i < (done ? lesson.steps.length : Math.min(stepIdx, lesson.steps.length)); i++) {
            drawn[i].forEach((d) => rc.draw(d));
            if (lesson.steps[i].text) text(lesson.steps[i].text!);
        }
        if (!done) {
            const shading = lesson.steps[stepIdx].shade;
            const dotting = lesson.steps[stepIdx].stipple;
            if (dotting) {
                rc.draw(guides[stepIdx][0]);
                // the child's dots: small, grey and a little see-through, like real graphite
                ctx.fillStyle = "rgba(71,85,105,0.85)";
                for (const l of lines.current) {
                    if (l.length > 1 && Math.hypot(l[l.length - 1][0] - l[0][0], l[l.length - 1][1] - l[0][1]) > DAB) {
                        ctx.strokeStyle = "rgba(71,85,105,0.5)";
                        ctx.lineWidth = 1.6;
                        ctx.beginPath();
                        l.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
                        ctx.stroke();
                        continue;
                    }
                    const cx = l.reduce((n, p) => n + p[0], 0) / l.length;
                    const cy = l.reduce((n, p) => n + p[1], 0) / l.length;
                    ctx.beginPath();
                    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
            if (shading) {
                rc.draw(guides[stepIdx][0]);
                // the child's pencil lines: thin, grey and a little see-through, like real graphite
                ctx.strokeStyle = "rgba(71,85,105,0.85)";
                ctx.lineWidth = 1.6;
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                for (const l of [...lines.current, stroke.current]) {
                    if (l.length < 2) continue;
                    ctx.beginPath();
                    l.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
                    ctx.stroke();
                }
            }
            lesson.steps[stepIdx].shapes.forEach((sh, j) => {
                if (matched[j]) {
                    rc.draw(drawn[stepIdx][j]);
                    // a mirror step: the reflection appears as soon as the shape is traced
                    if (lesson.steps[stepIdx].mirror !== undefined) rc.draw(drawn[stepIdx][lesson.steps[stepIdx].shapes.length + j]);
                }
                else {
                    rc.draw(guides[stepIdx][j]);
                    const [x, y] = outline(sh)[0];
                    ctx.fillStyle = "#f97316";
                    ctx.beginPath();
                    ctx.arc(x, y, 7, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = "#fff";
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
            });
            if (stroke.current.length > 1 && !shading && !dotting) {
                ctx.strokeStyle = "#0f172a";
                ctx.lineWidth = 4;
                ctx.lineCap = "round";
                ctx.lineJoin = "round";
                ctx.beginPath();
                stroke.current.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
                ctx.stroke();
            }
        } else if (caption !== null && lesson.story) {
            const m = layoutMeme(lesson.story.captions[caption], W - 40, (t, size) => {
                ctx.font = `900 ${size}px Impact, "Arial Black", sans-serif`;
                return ctx.measureText(t).width;
            });
            ctx.font = `900 ${m.size}px Impact, "Arial Black", sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "alphabetic";
            ctx.lineJoin = "round";
            ctx.lineWidth = m.size / 5;
            const line = (t: string, y: number) => {
                ctx.strokeStyle = "#0f172a";
                ctx.strokeText(t, W / 2, y);
                ctx.fillStyle = "#fff";
                ctx.fillText(t, W / 2, y);
            };
            m.top.forEach((t, i) => line(t, 12 + m.size * (i + 1)));
            m.bottom.forEach((t, i) => line(t, H - 14 - m.size * (m.bottom.length - 1 - i)));
        }
    }, [stepIdx, matched, done, caption, lesson, drawn, guides, rev]);

    useEffect(() => paint(), [paint]);

    // ---------- moving on ----------
    function finishShapes(next: boolean[]) {
        lines.current = [];
        setShadeResult(null);
        setDotResult(null);
        if (!next.every(Boolean)) {
            setMatched(next);
            return;
        }
        if (stepIdx + 1 >= lesson.steps.length) {
            setMatched(next);
            setDone(true);
            setMessage("");
            tone([523, 659, 784, 1047]);
            onDone(starsFor(helps));
        } else {
            setStepIdx(stepIdx + 1);
            setMatched(lesson.steps[stepIdx + 1].shapes.map(() => false));
        }
    }

    function magic() {
        if (done) return;
        setHelps((n) => n + 1);
        setMessage("✨ Magic! Now watch the next step.");
        tone([392, 523]);
        finishShapes(step.shapes.map(() => true));
    }

    // ---------- the pen ----------
    const point = (e: React.PointerEvent): Pt => {
        const r = e.currentTarget.getBoundingClientRect();
        return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height];
    };
    function down(e: React.PointerEvent<HTMLCanvasElement>) {
        if (done) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        stroke.current = [point(e)];
        paint();
    }
    function move(e: React.PointerEvent<HTMLCanvasElement>) {
        if (!drawing.current) return;
        const p = point(e);
        const last = stroke.current[stroke.current.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 2) return;
        stroke.current.push(p);
        paint();
    }
    function up() {
        if (!drawing.current) return;
        drawing.current = false;
        const pts = stroke.current;
        stroke.current = [];
        if (step.stipple) {
            // a tap (or a very short dab) is a dot. Longer strokes are kept, so the game can say they are lines.
            lines.current = [...lines.current, pts];
            const r = stippleProgress(step.stipple.region, step.stipple.density, lines.current);
            setDotResult(r);
            if (r.passed) {
                setCheer((c) => c + 1);
                setMessage(`${CHEERS[cheer % CHEERS.length]} That is real stippling.`);
                tone([660, 880]);
                finishShapes([]);
            } else {
                setMessage(r.lines || lines.current.length >= r.need ? r.why : "");
                setRev((n) => n + 1);
            }
            return;
        }
        if (step.shade) {
            if (pts.length > 3) lines.current = [...lines.current, pts];
            const r = shadeProgress(step.shade.region, step.shade.layers, lines.current);
            if (r.passed) {
                setCheer((c) => c + 1);
                setMessage(`${CHEERS[cheer % CHEERS.length]} That is real shading.`);
                tone([660, 880]);
                finishShapes([]);
            } else {
                setShadeResult(r);
                setMessage(r.why);
                setRev((n) => n + 1);
            }
            return;
        }
        const res = matchStroke(step.shapes, matched, pts, levelFor(step.fine));
        if (res.index < 0) {
            setMessage(res.trace.why);
            tone([260]);
            paint();
            return;
        }
        setCheer((c) => c + 1);
        setMessage(CHEERS[cheer % CHEERS.length]);
        tone([660, 880]);
        const next = matched.map((m, i) => m || i === res.index);
        finishShapes(next);
    }

    function erase() {
        lines.current = [];
        setShadeResult(null);
        setDotResult(null);
        setMessage("Erased. Start again, lightly.");
        setRev((n) => n + 1);
    }

    function download() {
        canvas.current?.toBlob((blob) => {
            if (!blob) return;
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = `${lesson.id}.png`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        });
    }

    const left = step.shapes.filter((_, i) => !matched[i]).length;
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onExit} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All lessons
                </button>
                <p className="font-bold">
                    {lesson.icon} {lesson.title}
                </p>
                <p className="ml-auto text-sm font-semibold text-muted-foreground">{done ? "Finished!" : `Step ${stepIdx + 1} of ${lesson.steps.length}`}</p>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div className="h-full bg-[#22c55e] transition-all" style={{ width: `${((done ? lesson.steps.length : stepIdx) / lesson.steps.length) * 100}%` }} />
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <canvas
                    ref={canvas}
                    width={W * SCALE}
                    height={H * SCALE}
                    onPointerDown={down}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={up}
                    role="img"
                    aria-label={done ? `The finished picture: ${lesson.title}` : `Drawing area. ${step.say}`}
                    className="w-full cursor-crosshair touch-none rounded-3xl border-4 border-[#1e293b] bg-[#fffbeb] shadow-lg"
                    style={{ aspectRatio: `${W} / ${H}` }}
                />
                <aside className="flex flex-col gap-3">
                    {!done ? (
                        <section aria-live="polite" className="card-pop p-4">
                            <p className="text-lg font-bold">{step.say}</p>
                            {step.shade && (
                                <div className="mt-2 flex flex-col gap-1.5">
                                    <p className="text-sm text-muted-foreground">Shade inside the dashed shape with short, parallel pencil lines. Go back and forth.</p>
                                    {step.shade.layers.map((l, k) => {
                                        const have = shadeResult?.layers[k]?.cover ?? 0;
                                        return (
                                            <div key={k} className="text-xs">
                                                <div className="flex justify-between font-semibold">
                                                    <span>{DIRECTION_WORD(l.angle)}</span>
                                                    <span>
                                                        {Math.round(have * 100)}% of {Math.round(l.cover * 100)}%
                                                    </span>
                                                </div>
                                                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={DIRECTION_WORD(l.angle)} aria-valuenow={Math.round(Math.min(1, have / l.cover) * 100)} aria-valuemin={0} aria-valuemax={100}>
                                                    <div className="h-full bg-[#475569] transition-all" style={{ width: `${Math.min(1, have / l.cover) * 100}%` }} />
                                                </div>
                                            </div>
                                        );
                                    })}
                                    <button type="button" onClick={erase} className="mt-1 self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                        ↶ Erase my shading
                                    </button>
                                </div>
                            )}
                            {step.stipple && (
                                <div className="mt-2 flex flex-col gap-1.5">
                                    <p className="text-sm text-muted-foreground">Tap little dots inside the dashed shape. Closer dots look darker. Spread them out evenly.</p>
                                    <div className="text-xs">
                                        <div className="flex justify-between font-semibold">
                                            <span>Dots</span>
                                            <span>
                                                {dotResult?.dots ?? 0} of {dotResult?.need ?? dotsNeeded(step.stipple.region, step.stipple.density)}
                                            </span>
                                        </div>
                                        <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Dots tapped" aria-valuenow={Math.round(Math.min(1, (dotResult?.dots ?? 0) / (dotResult?.need ?? dotsNeeded(step.stipple.region, step.stipple.density))) * 100)} aria-valuemin={0} aria-valuemax={100}>
                                            <div className="h-full bg-[#475569] transition-all" style={{ width: `${Math.min(1, (dotResult?.dots ?? 0) / (dotResult?.need ?? dotsNeeded(step.stipple.region, step.stipple.density))) * 100}%` }} />
                                        </div>
                                    </div>
                                    <button type="button" onClick={erase} className="mt-1 self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                        ↶ Erase my dots
                                    </button>
                                </div>
                            )}
                            {step.mirror !== undefined && <p className="mt-1 text-sm text-muted-foreground">🪞 The mirror line copies what you draw to the other side.</p>}
                            {step.shapes.length > 1 && <p className="mt-1 text-sm text-muted-foreground">{left} more to draw in this step. Start at each orange dot.</p>}
                            {step.shapes.length === 1 && <p className="mt-1 text-sm text-muted-foreground">Start at the orange dot and follow the dashes.</p>}
                            {message && <p className="mt-2 font-semibold text-[#b45309]">{message}</p>}
                            <button type="button" onClick={magic} className="mt-3 rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                ✨ Draw this step for me
                            </button>
                        </section>
                    ) : (
                        <section className="card-pop flex flex-col gap-3 p-4">
                            <h2 className="text-xl font-extrabold">🎉 You drew it! {"⭐".repeat(starsFor(helps))}</h2>
                            <p className="text-sm">
                                <strong>Skill:</strong> {lesson.skill}
                            </p>
                            <p className="text-sm">💡 {lesson.tip}</p>
                            {lesson.story && (
                                <div>
                                    <p className="mb-1 text-sm font-bold">Pick a funny caption:</p>
                                    <div className="flex flex-col gap-1">
                                        {lesson.story.captions.map((c, i) => (
                                            <button key={i} type="button" aria-pressed={caption === i} onClick={() => setCaption(caption === i ? null : i)} className={`rounded-xl border-2 px-2 py-1 text-left text-xs font-semibold ${caption === i ? "border-[#f97316] bg-[#fff7ed]" : "border-border bg-card hover:bg-accent"}`}>
                                                {c[0]} / {c[1]}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={download} className="btn-chunky btn-chunky-primary">
                                    ⬇ Save picture
                                </button>
                                {onNext && (
                                    <button type="button" onClick={onNext} className="btn-chunky btn-chunky-sunny">
                                        Next lesson →
                                    </button>
                                )}
                            </div>
                        </section>
                    )}
                    <p className="text-xs text-muted-foreground">Draw with a finger, a pen or the mouse. If it is hard to draw, press “Draw this step for me” and watch.</p>
                </aside>
            </div>
        </div>
    );
}

export default function DoodleStudio() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [lessonId, setLessonId] = useState<string | null>(null);
    const [maker, setMaker] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ ...EMPTY, ...s });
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

    if (maker) return <PoseMaker onExit={() => setMaker(false)} />;
    const lesson = LESSONS.find((l) => l.id === lessonId);
    if (lesson) {
        const idx = LESSONS.indexOf(lesson);
        const next = LESSONS[idx + 1];
        return <Play key={lesson.id} lesson={lesson} sound={progress.sound} onExit={() => setLessonId(null)} onDone={(stars) => setProgress((p) => ({ ...p, stars: { ...p.stars, [lesson.id]: Math.max(p.stars[lesson.id] ?? 0, stars) } }))} onNext={next ? () => setLessonId(next.id) : undefined} />;
    }

    const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <h1 className="text-3xl font-extrabold">🎨 Doodle Studio</h1>
                    <p className="text-muted-foreground">Trace the dashes and watch your lines turn into a hand-drawn picture.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LESSONS.length * 3}
                </p>
                <button type="button" aria-pressed={progress.sound} onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    {progress.sound ? "🔔 Sounds on" : "🔕 Sounds off"}
                </button>
            </header>
            {WORLDS.map((w, wi) => (
                <section key={w.title}>
                    <h2 className="text-xl font-extrabold">
                        {w.icon} {w.title}
                    </h2>
                    <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {lessonsOf(wi).filter((l) => !l.group).map((l) => {
                            const s = progress.stars[l.id] ?? 0;
                            return (
                                <button key={l.id} type="button" onClick={() => setLessonId(l.id)} className="card-pop flex flex-col gap-2 p-3 text-left transition hover:-translate-y-0.5">
                                    <Thumb lesson={l} colour={s > 0} />
                                    <span className="flex items-center gap-2">
                                        <span className="flex-1 font-bold">
                                            {l.icon} {l.title}
                                        </span>
                                        <span aria-label={`${s} of 3 stars`}>
                                            {"⭐".repeat(s)}
                                            <span className="opacity-25">{"⭐".repeat(3 - s)}</span>
                                        </span>
                                    </span>
                                    <span className="text-xs text-muted-foreground">{l.skill}</span>
                                </button>
                            );
                        })}
                    </div>
                    {w.title === POSE_WORLD.title && <PoseWorld lessons={lessonsOf(wi)} stars={progress.stars} onOpen={setLessonId} onMaker={() => setMaker(true)} />}
                </section>
            ))}
        </div>
    );
}
