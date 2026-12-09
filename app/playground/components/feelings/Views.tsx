"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
    BREATH_CYCLES, CHEER, LINES, CORNER_ITEMS, CORNER_NEED, COUNT_FIVE_STEPS, DIARY_STICKERS, FEELINGS, FEELING_BY_ID, SOFT_AGAIN, SQUEEZE_STEPS, THERMO_LEVELS, THERMO_NOTE, UI, WORDS,
    type Activity, type FaceShape, type FeelingId, type QuizItem, type Spot,
} from "../../feelings-friends/data";
import { BREATH_IN_SECONDS } from "../../feelings-friends/data";
import { breathAt, TOTAL_SECONDS } from "../../feelings-friends/breathing";
import { dayKey, type DiaryEntry } from "../../feelings-friends/diary";
import { NEUTRAL_FACE, classify } from "../../feelings-friends/face";
import { makeRounds, nameFeedback, orderOptions } from "../../feelings-friends/engine";
import { breathStart, breathStop, breathTone, chime, happyChime, pop, softNote } from "./audio";
import { Buddy, FeelingBuddy, SceneView } from "./Buddy";

export type Ctx = {
    sound: boolean;
    canSpeak: boolean;
    /** Reads text when the child taps "Read to me". */
    say: (text: string) => void;
    /** Reads text on its own, only if the voice toggle is on. */
    auto: (text: string) => void;
};

type ViewProps<K extends Activity["kind"]> = { activity: Extract<Activity, { kind: K }>; ctx: Ctx; onDone: () => void };

const BTN = "min-h-14 rounded-2xl px-5 py-3 text-lg font-bold transition active:scale-95 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#6366f1]";
const PRIMARY = `${BTN} bg-[#6366f1] text-white hover:bg-[#4f46e5]`;
const CHOICE = `${BTN} border-4 border-[#e2e8f0] bg-white text-[#1e293b] hover:border-[#a5b4fc]`;

export function ReadButton({ text, ctx }: { text: string; ctx: Ctx }) {
    if (!ctx.canSpeak) return null;
    return (
        <button type="button" onClick={() => ctx.say(text)} aria-label={`${UI.readToMe}: ${text}`} className="min-h-12 rounded-full bg-[#e0e7ff] px-4 text-base font-bold text-[#3730a3] hover:bg-[#c7d2fe]">
            🔊 {UI.readToMe}
        </button>
    );
}

function Prompt({ text, ctx }: { text: string; ctx: Ctx }) {
    return (
        <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-extrabold leading-snug text-[#1e293b]">{text}</h2>
            <ReadButton text={text} ctx={ctx} />
        </div>
    );
}

function Dots({ total, at }: { total: number; at: number }) {
    return (
        <div className="flex gap-2" aria-label={`Step ${at + 1} of ${total}`}>
            {Array.from({ length: total }, (_, i) => (
                <span key={i} className={`h-3 w-3 rounded-full ${i < at ? "bg-[#6366f1]" : i === at ? "bg-[#a5b4fc]" : "bg-[#e2e8f0]"}`} />
            ))}
        </div>
    );
}

function Note({ tone, children }: { tone: "good" | "soft"; children: React.ReactNode }) {
    return (
        <div role="status" aria-live="polite" className={`rounded-2xl p-4 text-lg font-semibold leading-snug ${tone === "good" ? "bg-[#dcfce7] text-[#14532d]" : "bg-[#fef3c7] text-[#78350f]"}`}>
            {children}
        </div>
    );
}

// ---------- name the face / find the face ----------

export function NameView({ activity, ctx, onDone }: { activity: Extract<Activity, { kind: "name" | "pick" }>; ctx: Ctx; onDone: () => void }) {
    const rounds = useMemo(() => makeRounds(activity.feelings, activity.rounds, activity.id), [activity]);
    const [at, setAt] = useState(0);
    const [tried, setTried] = useState<FeelingId[]>([]);
    const [solved, setSolved] = useState(false);
    const round = rounds[at];
    const answer = FEELING_BY_ID[round.answer];
    const pick = activity.kind === "pick";
    const prompt = pick ? `${UI.whichFace} ${answer.word}?` : UI.whichFeeling;
    const [message, setMessage] = useState("");

    const choose = (id: FeelingId) => {
        if (solved || tried.includes(id)) return;
        const fb = nameFeedback(id, round.answer);
        if (fb.ok) {
            happyChime(ctx.sound);
            setSolved(true);
            const text = `${CHEER[at % CHEER.length]} ${fb.text}`;
            setMessage(text);
            ctx.auto(text);
        } else {
            softNote(ctx.sound);
            setTried((t) => [...t, id]);
            const text = `${SOFT_AGAIN} You picked ${FEELING_BY_ID[id].word.toLowerCase()}. ${FEELING_BY_ID[id].clue}`;
            setMessage(text);
            ctx.auto(text);
        }
    };
    const next = () => {
        if (at + 1 >= rounds.length) return onDone();
        setAt(at + 1);
        setTried([]);
        setSolved(false);
        setMessage("");
    };

    return (
        <div className="flex flex-col gap-5">
            <Dots total={rounds.length} at={at} />
            <Prompt text={prompt} ctx={ctx} />
            {!pick && (
                <div className="mx-auto w-full max-w-[16rem]">
                    <FeelingBuddy id={round.answer} />
                </div>
            )}
            <div className={`grid gap-3 ${pick ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
                {round.options.map((id) => {
                    const f = FEELING_BY_ID[id];
                    const used = tried.includes(id);
                    const isAnswer = solved && id === round.answer;
                    return (
                        <button
                            key={id}
                            type="button"
                            onClick={() => choose(id)}
                            disabled={solved && !isAnswer}
                            aria-label={pick ? `${f.word} face` : f.word}
                            className={`${CHOICE} ${used ? "opacity-50" : ""} ${isAnswer ? "!border-[#22c55e] !bg-[#f0fdf4]" : ""} ${pick ? "flex flex-col items-center gap-1 p-2" : ""}`}
                        >
                            {pick ? <FeelingBuddy id={id} className="w-28" /> : f.word}
                        </button>
                    );
                })}
            </div>
            {message && <Note tone={solved ? "good" : "soft"}>{message}</Note>}
            {solved && (
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={next} className={PRIMARY}>
                        {at + 1 >= rounds.length ? UI.done : UI.next}
                    </button>
                    <span className="text-base text-[#475569]">{answer.when}</span>
                </div>
            )}
        </div>
    );
}

// ---------- face maker ----------

const SLIDERS: { key: keyof FaceShape; label: string; min: number; max: number; step: number }[] = [
    { key: "tilt", label: UI.sliderTilt, min: -1, max: 1, step: 0.05 },
    { key: "brow", label: UI.sliderBrow, min: -1, max: 1, step: 0.05 },
    { key: "eye", label: UI.sliderEye, min: 0, max: 1, step: 0.05 },
    { key: "smile", label: UI.sliderSmile, min: -1, max: 1, step: 0.05 },
    { key: "open", label: UI.sliderOpen, min: 0, max: 1, step: 0.05 },
];

export function MakerView({ activity, ctx, onDone }: ViewProps<"maker">) {
    const free = activity.targets.length === 0;
    const [face, setFace] = useState<FaceShape>(NEUTRAL_FACE);
    const [at, setAt] = useState(0);
    const [solved, setSolved] = useState(false);
    const [seen, setSeen] = useState<FeelingId[]>([]);
    const match = classify(face);
    const f = FEELING_BY_ID[match.id];
    const target = free ? null : FEELING_BY_ID[activity.targets[at]];
    const close = match.distance < 0.5;

    const update = (next: FaceShape) => {
        setFace(next);
        const m = classify(next);
        if (free) {
            if (m.distance < 0.5 && !seen.includes(m.id)) {
                const s = [...seen, m.id];
                setSeen(s);
                happyChime(ctx.sound);
                if (s.length === 3) {
                    setSolved(true);
                    onDone();
                }
            }
        } else if (target && !solved && m.id === target.id) {
            setSolved(true);
            happyChime(ctx.sound);
            ctx.auto(`${CHEER[0]} ${target.clue}`);
        }
    };
    const next = () => {
        if (at + 1 >= activity.targets.length) return onDone();
        setAt(at + 1);
        setSolved(false);
        setFace(NEUTRAL_FACE);
    };
    const prompt = free ? UI.freePlay : `${UI.makeFace} ${target?.word}.`;

    return (
        <div className="flex flex-col gap-5">
            {!free && <Dots total={activity.targets.length} at={at} />}
            <Prompt text={prompt} ctx={ctx} />
            <div className="grid items-center gap-5 sm:grid-cols-2">
                <div className="mx-auto w-full max-w-[18rem]">
                    <Buddy face={face} extra={close ? f.extra : undefined} color={close ? f.color : "#fde68a"} label="Your face" />
                    <p className="mt-2 text-center text-xl font-extrabold text-[#1e293b]" aria-live="polite">
                        {close ? `${UI.looksLike} ${f.word}` : `${UI.closest} ${f.word}`}
                    </p>
                    {free && (
                        <p className="mt-1 text-center text-base text-[#475569]">
                            {seen.length} of 3 found{seen.length > 0 ? `: ${seen.map((s) => FEELING_BY_ID[s].word).join(", ")}` : ""}
                        </p>
                    )}
                </div>
                <div className="flex flex-col gap-3">
                    {SLIDERS.map((s) => (
                        <label key={s.key} className="flex flex-col gap-1 text-lg font-bold text-[#1e293b]">
                            {s.label}
                            <input
                                type="range"
                                min={s.min}
                                max={s.max}
                                step={s.step}
                                value={face[s.key]}
                                onChange={(e) => update({ ...face, [s.key]: Number(e.target.value) })}
                                className="h-10 w-full cursor-pointer accent-[#6366f1]"
                            />
                        </label>
                    ))}
                    <div className="flex flex-wrap gap-3">
                        {target && !solved && (
                            <button type="button" onClick={() => update(target.face)} className={CHOICE}>
                                {LINES.showMe}
                            </button>
                        )}
                        <button type="button" onClick={() => setFace(NEUTRAL_FACE)} className={CHOICE}>
                            {LINES.startAgain}
                        </button>
                    </div>
                </div>
            </div>
            {solved && target && (
                <>
                    <Note tone="good">
                        {CHEER[0]} {target.clue}
                    </Note>
                    <button type="button" onClick={next} className={PRIMARY}>
                        {at + 1 >= activity.targets.length ? UI.done : UI.next}
                    </button>
                </>
            )}
        </div>
    );
}

// ---------- quizzes: body, tools, stories, friends ----------

export function QuizView({ activity, ctx, onDone }: ViewProps<"quiz">) {
    const [at, setAt] = useState(0);
    const [picked, setPicked] = useState<number[]>([]);
    const [solved, setSolved] = useState(false);
    const [spot, setSpot] = useState<Spot | undefined>(undefined);
    const item: QuizItem = activity.items[at];
    const options = useMemo(() => orderOptions(item), [item]);
    const last = options.find((_, i) => picked[picked.length - 1] === i);

    const choose = (i: number) => {
        if (solved) return;
        const o = options[i];
        setPicked((p) => [...p.filter((x) => x !== i), i]);
        if (o.spot) setSpot(o.spot);
        if (o.good) {
            setSolved(true);
            happyChime(ctx.sound);
            ctx.auto(`${CHEER[(at + i) % CHEER.length]} ${o.why}`);
        } else {
            softNote(ctx.sound);
            ctx.auto(`${SOFT_AGAIN} ${o.why}`);
        }
    };
    const next = () => {
        if (at + 1 >= activity.items.length) return onDone();
        setAt(at + 1);
        setPicked([]);
        setSolved(false);
        setSpot(undefined);
    };

    return (
        <div className="flex flex-col gap-5">
            <Dots total={activity.items.length} at={at} />
            <div className="mx-auto w-full max-w-md">
                {activity.showBody ? (
                    <div className="mx-auto w-44">
                        <FeelingBuddy id={item.scene.a} view="body" spot={spot} />
                    </div>
                ) : (
                    <SceneView scene={item.scene} />
                )}
            </div>
            <Prompt text={item.prompt} ctx={ctx} />
            <div className="flex flex-col gap-3">
                {options.map((o, i) => {
                    const tried = picked.includes(i);
                    return (
                        <button
                            key={o.text}
                            type="button"
                            onClick={() => choose(i)}
                            disabled={solved}
                            className={`${CHOICE} text-left ${tried && !o.good ? "!border-[#fcd34d] !bg-[#fffbeb]" : ""} ${tried && o.good ? "!border-[#22c55e] !bg-[#f0fdf4]" : ""}`}
                        >
                            {o.text}
                        </button>
                    );
                })}
            </div>
            {last && (
                <Note tone={last.good ? "good" : "soft"}>
                    {last.good ? CHEER[(at + picked.length) % CHEER.length] : SOFT_AGAIN} {last.why}
                </Note>
            )}
            {solved && (
                <div className="flex flex-col gap-3 rounded-2xl bg-[#f1f5f9] p-4">
                    <p className="text-base font-bold text-[#334155]">{LINES.whyEach}</p>
                    <ul className="flex flex-col gap-2 text-base text-[#334155]">
                        {options.map((o) => (
                            <li key={o.text}>
                                <span className="font-bold">{o.good ? "💚" : "🤔"} {o.text}.</span> {o.why}
                            </li>
                        ))}
                    </ul>
                    <button type="button" onClick={next} className={`${PRIMARY} self-start`}>
                        {at + 1 >= activity.items.length ? UI.done : UI.next}
                    </button>
                </div>
            )}
        </div>
    );
}

// ---------- thermometer ----------

export function Thermometer({ level }: { level: number }) {
    const l = THERMO_LEVELS[level];
    const h = 32 + level * 32;
    return (
        <svg viewBox="0 0 110 230" className="h-56 w-auto" role="img" aria-label={`Feelings thermometer: ${l.name}`}>
            <rect x="38" y="10" width="34" height="170" rx="17" fill="#f1f5f9" stroke="#1e293b" strokeWidth="3" />
            <rect x="46" y={180 - h} width="18" height={h} rx="9" fill={l.color} />
            <circle cx="55" cy="193" r="26" fill={l.color} stroke="#1e293b" strokeWidth="3" />
            {THERMO_LEVELS.map((t, i) => (
                <line key={t.name} x1="76" x2="90" y1={180 - (32 + i * 32)} y2={180 - (32 + i * 32)} stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
            ))}
        </svg>
    );
}

export function ThermoView({ activity, ctx, onDone }: ViewProps<"thermo">) {
    const [at, setAt] = useState(0);
    const [level, setLevel] = useState(1);
    const [shown, setShown] = useState(false);
    const item = activity.items[at];
    const l = THERMO_LEVELS[level];
    const show = () => {
        setShown(true);
        chime(ctx.sound);
        ctx.auto(l.tip);
    };
    const next = () => {
        if (at + 1 >= activity.items.length) return onDone();
        setAt(at + 1);
        setLevel(1);
        setShown(false);
    };
    return (
        <div className="flex flex-col gap-5">
            <Dots total={activity.items.length} at={at} />
            <div className="mx-auto w-full max-w-md">
                <SceneView scene={item.scene} />
            </div>
            <Prompt text={item.text} ctx={ctx} />
            <p className="text-xl font-bold text-[#334155]">{UI.thermoPrompt}</p>
            <div className="flex items-center gap-6">
                <Thermometer level={level} />
                <div className="flex flex-1 flex-col gap-3">
                    <input
                        type="range"
                        min={0}
                        max={4}
                        step={1}
                        value={level}
                        onChange={(e) => {
                            setLevel(Number(e.target.value));
                            setShown(false);
                        }}
                        aria-label="Feeling size"
                        aria-valuetext={l.name}
                        className="h-10 w-full cursor-pointer accent-[#6366f1]"
                    />
                    <p className="text-2xl font-extrabold" style={{ color: "#1e293b" }}>
                        {l.name}
                    </p>
                    {!shown && (
                        <button type="button" onClick={show} className={`${PRIMARY} self-start`}>
                            {UI.thermoShow}
                        </button>
                    )}
                </div>
            </div>
            {shown && (
                <>
                    <Note tone="good">
                        {l.tip} {THERMO_NOTE}
                    </Note>
                    <button type="button" onClick={next} className={`${PRIMARY} self-start`}>
                        {at + 1 >= activity.items.length ? UI.done : UI.next}
                    </button>
                </>
            )}
        </div>
    );
}

// ---------- breathing guide ----------

export function BreathScene({ size, phase, flower }: { size: number; phase: "in" | "out" | "done" | "idle"; flower: boolean }) {
    const r = 55 + size * 80;
    return (
        <svg viewBox="0 0 300 300" className="mx-auto w-full max-w-xs" role="img" aria-label="A shape that grows when you breathe in and shrinks when you breathe out">
            <circle cx="150" cy="150" r={r + 16} fill="#ccfbf1" opacity="0.6" />
            <circle cx="150" cy="150" r={r} fill="#5eead4" stroke="#0f766e" strokeWidth="4" />
            {flower ? (
                <text x="150" y="150" textAnchor="middle" dominantBaseline="central" fontSize={50 + size * 60}>
                    {phase === "out" ? "🕯️" : "🌸"}
                </text>
            ) : (
                <ellipse cx={120} cy={110} rx={r * 0.25} ry={r * 0.14} fill="#fff" opacity="0.5" transform={`rotate(-30 120 110)`} />
            )}
        </svg>
    );
}

export function BreathView({ activity, ctx, onDone }: ViewProps<"breath">) {
    const [running, setRunning] = useState(false);
    const [finished, setFinished] = useState(false);
    const [ms, setMs] = useState(0);
    const startAt = useRef(0);
    const finish = useEffectEvent(() => onDone());

    useEffect(() => {
        if (!running) return;
        let raf = 0;
        const tick = (now: number) => {
            const e = now - startAt.current;
            const st = breathAt(e);
            setMs(e);
            breathTone(st.size);
            if (st.phase === "done") {
                breathStop();
                setRunning(false);
                setFinished(true);
                finish();
                return;
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(raf);
            breathStop();
        };
    }, [running]);

    const start = () => {
        startAt.current = performance.now();
        setMs(0);
        setFinished(false);
        setRunning(true);
        breathStart(ctx.sound);
    };
    const st = breathAt(ms);
    const phase = running ? st.phase : "idle";
    const word =
        phase === "in" ? (activity.flower ? WORDS.breathFlowerIn : WORDS.breathIn) : phase === "out" ? (activity.flower ? WORDS.breathCandleOut : WORDS.breathOut) : "";
    const intro = activity.flower ? LINES.breathFlower : LINES.breathBubble;
    return (
        <div className="flex flex-col gap-4">
            <Prompt text={intro} ctx={ctx} />
            <BreathScene size={running ? st.size : finished ? 0 : 0.15} phase={phase} flower={activity.flower} />
            <div className="min-h-24 text-center" aria-live="polite">
                {running ? (
                    <>
                        <p className="text-3xl font-extrabold text-[#0f766e]">{word}</p>
                        <p className="text-5xl font-extrabold text-[#134e4a]">{st.count}</p>
                        <p className="text-base text-[#475569]">
                            Breath {Math.min(BREATH_CYCLES, st.cycle + 1)} of {BREATH_CYCLES}. {BREATH_IN_SECONDS} slow counts in, {BREATH_IN_SECONDS} slow counts out.
                        </p>
                    </>
                ) : finished ? (
                    <Note tone="good">{LINES.breathDone}</Note>
                ) : (
                    <p className="text-base text-[#475569]">
                        {BREATH_CYCLES} breaths, about {TOTAL_SECONDS} seconds. {LINES.breathGentle}
                    </p>
                )}
            </div>
            {!running && (
                <button type="button" onClick={start} className={`${PRIMARY} self-center`}>
                    {finished ? UI.breatheAgain : UI.startBreath}
                </button>
            )}
        </div>
    );
}

// ---------- count to five ----------

export function CountView({ ctx, onDone }: ViewProps<"count5">) {
    const [n, setN] = useState(0);
    const done = n >= COUNT_FIVE_STEPS.length;
    const tap = () => {
        if (done) return;
        const next = n + 1;
        setN(next);
        if (next >= COUNT_FIVE_STEPS.length) {
            happyChime(ctx.sound);
            onDone();
        } else chime(ctx.sound);
        ctx.auto(COUNT_FIVE_STEPS[n]);
    };
    const intro = LINES.countIntro;
    return (
        <div className="flex flex-col items-center gap-5">
            <Prompt text={intro} ctx={ctx} />
            <button
                type="button"
                onClick={tap}
                disabled={done}
                aria-label={done ? "All five counted" : `Count ${n + 1}`}
                className="flex h-44 w-44 items-center justify-center rounded-full bg-[#a5b4fc] text-8xl font-extrabold text-[#1e1b4b] shadow-lg transition active:scale-95 disabled:bg-[#bbf7d0]"
            >
                {done ? "✓" : n + 1}
            </button>
            <p className="min-h-14 text-center text-xl font-bold text-[#334155]" aria-live="polite">
                {n === 0 ? UI.countTap : COUNT_FIVE_STEPS[Math.min(n, COUNT_FIVE_STEPS.length) - 1]}
            </p>
            <Dots total={COUNT_FIVE_STEPS.length} at={Math.min(n, COUNT_FIVE_STEPS.length - 1)} />
        </div>
    );
}

// ---------- squeeze and relax ----------

const SQUEEZE_TOTAL = SQUEEZE_STEPS.reduce((n, s) => n + s.seconds, 0);

function squeezeAt(tick: number) {
    let t = tick;
    for (let i = 0; i < SQUEEZE_STEPS.length; i++) {
        if (t < SQUEEZE_STEPS[i].seconds) return { index: i, left: SQUEEZE_STEPS[i].seconds - t };
        t -= SQUEEZE_STEPS[i].seconds;
    }
    return { index: SQUEEZE_STEPS.length - 1, left: 0 };
}

export function SqueezeView({ ctx, onDone }: ViewProps<"squeeze">) {
    const [running, setRunning] = useState(false);
    const [finished, setFinished] = useState(false);
    const [tick, setTick] = useState(0);
    const sound = ctx.sound;
    const finish = useEffectEvent(() => onDone());
    const beep = useEffectEvent((on: boolean) => chime(on));

    useEffect(() => {
        if (!running) return;
        let n = 0;
        const id = setInterval(() => {
            n++;
            setTick(n);
            if (n >= SQUEEZE_TOTAL) {
                clearInterval(id);
                setRunning(false);
                setFinished(true);
                finish();
            } else if (SQUEEZE_STEPS.some((_, i) => SQUEEZE_STEPS.slice(0, i).reduce((a, s) => a + s.seconds, 0) === n)) beep(sound);
        }, 1000);
        return () => clearInterval(id);
    }, [running, sound]);

    const start = () => {
        setTick(0);
        setFinished(false);
        setRunning(true);
        chime(sound);
    };
    const { index, left } = squeezeAt(tick);
    const step = SQUEEZE_STEPS[index];
    const intro = LINES.squeezeIntro;
    return (
        <div className="flex flex-col items-center gap-5">
            <Prompt text={intro} ctx={ctx} />
            <svg viewBox="0 0 200 160" className="w-full max-w-xs" role="img" aria-label={running && step.squeeze ? "Tight fists" : "Soft open hands"}>
                {[62, 138].map((cx) =>
                    running && step.squeeze ? (
                        <g key={cx}>
                            <rect x={cx - 26} y="50" width="52" height="56" rx="20" fill="#fdba74" stroke="#9a3412" strokeWidth="4" />
                            {[-14, -5, 5, 14].map((o) => (
                                <line key={o} x1={cx + o} y1="58" x2={cx + o} y2="76" stroke="#9a3412" strokeWidth="3" strokeLinecap="round" />
                            ))}
                        </g>
                    ) : (
                        <g key={cx}>
                            <rect x={cx - 26} y="78" width="52" height="46" rx="18" fill="#fed7aa" stroke="#9a3412" strokeWidth="4" />
                            {[-20, -7, 7, 20].map((o) => (
                                <rect key={o} x={cx + o - 6} y="30" width="12" height="52" rx="6" fill="#fed7aa" stroke="#9a3412" strokeWidth="3" />
                            ))}
                        </g>
                    ),
                )}
            </svg>
            <div className="min-h-20 text-center" aria-live="polite">
                {running ? (
                    <>
                        <p className="text-2xl font-extrabold text-[#9a3412]">{step.text}</p>
                        <p className="text-4xl font-extrabold text-[#1e293b]">{left}</p>
                    </>
                ) : finished ? (
                    <Note tone="good">{LINES.squeezeDone}</Note>
                ) : (
                    <p className="text-base text-[#475569]">{LINES.squeezeInfo}</p>
                )}
            </div>
            {!running && (
                <button type="button" onClick={start} className={PRIMARY}>
                    {finished ? UI.breatheAgain : UI.squeezeStart}
                </button>
            )}
        </div>
    );
}

// ---------- calm corner ----------

const SLOTS = [
    [70, 150],
    [150, 160],
    [230, 150],
    [310, 160],
    [110, 112],
    [270, 112],
];

export function CornerView({ ctx, onDone }: ViewProps<"corner">) {
    const [chosen, setChosen] = useState<string[]>([]);
    const [last, setLast] = useState<string | null>(null);
    const calmCount = chosen.filter((id) => CORNER_ITEMS.find((c) => c.id === id)?.calm).length;
    const complete = calmCount >= CORNER_NEED;
    const toggle = (id: string) => {
        const has = chosen.includes(id);
        const next = has ? chosen.filter((x) => x !== id) : [...chosen, id];
        setChosen(next);
        setLast(has ? null : id);
        const item = CORNER_ITEMS.find((c) => c.id === id);
        if (!has && item) {
            chime(ctx.sound);
            ctx.auto(item.why);
        }
        const nowCalm = next.filter((x) => CORNER_ITEMS.find((c) => c.id === x)?.calm).length;
        if (!has && nowCalm === CORNER_NEED) {
            happyChime(ctx.sound);
            onDone();
        }
    };
    const lastItem = CORNER_ITEMS.find((c) => c.id === last);
    return (
        <div className="flex flex-col gap-5">
            <Prompt text={UI.cornerPrompt} ctx={ctx} />
            <svg viewBox="0 0 380 200" className="mx-auto w-full max-w-md" role="img" aria-label="A cosy calm corner">
                <rect width="380" height="200" rx="22" fill="#fef3c7" />
                <rect x="0" y="130" width="380" height="70" fill="#fcd9a5" />
                <path d="M0 130 L380 130" stroke="#e8b878" strokeWidth="3" />
                <ellipse cx="190" cy="168" rx="150" ry="22" fill="#a5b4fc" opacity="0.55" />
                <rect x="150" y="20" width="80" height="70" rx="12" fill="#bfdbfe" stroke="#64748b" strokeWidth="4" />
                <path d="M190 20 V90 M150 55 H230" stroke="#64748b" strokeWidth="3" />
                <circle cx="212" cy="40" r="9" fill="#fef9c3" />
                {chosen.map((id, i) => {
                    const item = CORNER_ITEMS.find((c) => c.id === id);
                    const [x, y] = SLOTS[i % SLOTS.length];
                    return item ? (
                        <text key={id} x={x} y={y} textAnchor="middle" fontSize="44">
                            {item.icon}
                        </text>
                    ) : null;
                })}
            </svg>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {CORNER_ITEMS.map((c) => (
                    <button
                        key={c.id}
                        type="button"
                        onClick={() => toggle(c.id)}
                        aria-pressed={chosen.includes(c.id)}
                        className={`${CHOICE} flex flex-col items-center gap-1 ${chosen.includes(c.id) ? "!border-[#6366f1] !bg-[#eef2ff]" : ""}`}
                    >
                        <span className="text-4xl">{c.icon}</span>
                        <span className="text-base">{c.text}</span>
                    </button>
                ))}
            </div>
            {lastItem && <Note tone={lastItem.calm ? "good" : "soft"}>{lastItem.why}</Note>}
            {complete && <Note tone="good">{UI.cornerDone}</Note>}
        </div>
    );
}

// ---------- diary ----------

export function DiaryView({ ctx, entries, onSave, onDelete, onDone }: { ctx: Ctx; entries: DiaryEntry[]; onSave: (e: DiaryEntry) => void; onDelete: () => void; onDone: () => void }) {
    const [feeling, setFeeling] = useState<FeelingId | null>(null);
    const [sticker, setSticker] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);
    const [sure, setSure] = useState(false);
    const save = () => {
        if (!feeling || !sticker) return;
        onSave({ date: dayKey(new Date()), feeling, sticker });
        setSaved(true);
        pop(ctx.sound);
        onDone();
    };
    const recent = entries.slice(-14).reverse();
    return (
        <div className="flex flex-col gap-5">
            <Prompt text={UI.diaryPrompt} ctx={ctx} />
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {FEELINGS.map((f) => (
                    <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                            setFeeling(f.id);
                            setSaved(false);
                            chime(ctx.sound);
                        }}
                        aria-pressed={feeling === f.id}
                        className={`${CHOICE} flex flex-col items-center gap-1 !px-2 !py-2 ${feeling === f.id ? "!border-[#6366f1] !bg-[#eef2ff]" : ""}`}
                    >
                        <FeelingBuddy id={f.id} className="w-16" />
                        <span className="text-base">{f.word}</span>
                    </button>
                ))}
            </div>
            <p className="text-xl font-bold text-[#334155]">{UI.diaryStickerPrompt}</p>
            <div className="flex flex-wrap gap-2">
                {DIARY_STICKERS.map((s) => (
                    <button
                        key={s}
                        type="button"
                        onClick={() => {
                            setSticker(s);
                            setSaved(false);
                            pop(ctx.sound);
                        }}
                        aria-pressed={sticker === s}
                        aria-label={`Sticker ${s}`}
                        className={`${CHOICE} !px-3 text-4xl ${sticker === s ? "!border-[#6366f1] !bg-[#eef2ff]" : ""}`}
                    >
                        {s}
                    </button>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={save} disabled={!feeling || !sticker} className={`${PRIMARY} disabled:opacity-40`}>
                    {UI.diarySave}
                </button>
                {saved && <span className="text-lg font-bold text-[#166534]">{UI.diarySaved}</span>}
            </div>
            <p className="text-base text-[#475569]">🔒 {UI.diaryLocal}</p>
            <div className="rounded-2xl bg-[#f5f3ff] p-4">
                {recent.length === 0 ? (
                    <p className="text-base text-[#475569]">{UI.diaryEmpty}</p>
                ) : (
                    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {recent.map((e) => (
                            <li key={e.date} className="flex items-center gap-2 rounded-xl bg-white p-2">
                                <FeelingBuddy id={e.feeling} className="w-10" />
                                <span className="text-2xl">{e.sticker}</span>
                                <span className="text-xs text-[#475569]">{e.date.slice(5)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            {entries.length > 0 &&
                (sure ? (
                    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#fef2f2] p-4">
                        <span className="text-lg font-bold text-[#7f1d1d]">{UI.diarySure}</span>
                        <button
                            type="button"
                            onClick={() => {
                                onDelete();
                                setSure(false);
                                setFeeling(null);
                                setSticker(null);
                                setSaved(false);
                            }}
                            className={`${BTN} bg-[#dc2626] text-white`}
                        >
                            {UI.diaryYes}
                        </button>
                        <button type="button" onClick={() => setSure(false)} className={CHOICE}>
                            {UI.diaryNo}
                        </button>
                    </div>
                ) : (
                    <button type="button" onClick={() => setSure(true)} className={`${CHOICE} self-start !border-[#fecaca] text-[#991b1b]`}>
                        🗑️ {UI.diaryDelete}
                    </button>
                ))}
        </div>
    );
}
