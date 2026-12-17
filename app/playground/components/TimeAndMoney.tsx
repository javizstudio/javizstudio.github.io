"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { digital, mod, parseTyped, splitTotal, typedTimeText } from "../time-and-money/clock";
import { LEVELS, WORLDS, makeRound, starsFor, type Level } from "../time-and-money/levels";
import { CURRENCIES, currencyById, formatMoney, tillValue, type Counts, type CurrencyId } from "../time-and-money/money";
import { check, solutionResponse, startResponse, type Question, type Response } from "../time-and-money/model";
import ClockFace from "./timemoney/Clock";
import { KeyPad, MoneyPicker, OrderInput, PicnicInput } from "./timemoney/Inputs";
import { MoneyArt, Pile } from "./timemoney/MoneyArt";
import { CalendarView, ShopScene, TimeLine } from "./timemoney/Scenes";
import { sfx, type Sfx } from "./timemoney/sound";

type Progress = { stars: Record<string, number>; sound: boolean; currency: CurrencyId | null };
type Status = "asking" | "again" | "right" | "revealed";
type Round = { level: Level; questions: Question[]; index: number; firstTry: number; status: Status; note: string; wrong: number[] };
type Input = { resp: Response; typed: string };

const SAVE_KEY = "time-and-money-v1";
const EMPTY: Progress = { stars: {}, sound: true, currency: null };
const CHEERS = ["Great job!", "Well done!", "Super!", "You got it!", "Awesome!", "Brilliant!"];
const isCurrency = (v: unknown): v is CurrencyId => CURRENCIES.some((c) => c.id === v);

export default function TimeAndMoney() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [round, setRound] = useState<Round | null>(null);
    const [input, setInput] = useState<Input>({ resp: { k: "choice", index: -1 }, typed: "" });
    const [result, setResult] = useState<{ level: Level; right: number; stars: number; first: boolean } | null>(null);
    const [askCurrency, setAskCurrency] = useState(false);
    const soundOn = useRef(true);

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ stars: s.stars ?? {}, sound: s.sound !== false, currency: isCurrency(s.currency) ? s.currency : null });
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
    useEffect(() => {
        soundOn.current = progress.sound;
    }, [progress.sound]);
    const play = (name: Sfx) => sfx(name, soundOn.current);

    // ---------- a round ----------
    function begin(level: Level, index: number, questions: Question[], firstTry: number) {
        setRound({ level, questions, index, firstTry, status: "asking", note: "", wrong: [] });
        setInput({ resp: startResponse(questions[index]), typed: "" });
    }
    function start(level: Level) {
        const currency = progress.currency ?? "usd";
        if (level.world === "money" && !progress.currency) return;
        setResult(null);
        begin(level, 0, makeRound(level, Math.floor(Math.random() * 2 ** 31), currency), 0);
    }

    function submit(resp: Response) {
        if (!round || round.status === "right" || round.status === "revealed") return;
        const q = round.questions[round.index];
        const v = check(q, resp);
        const first = round.status === "asking";
        if (v.ok) {
            play(round.level.world === "money" ? "ding" : "chime");
            setRound({ ...round, status: "right", firstTry: round.firstTry + (first ? 1 : 0), note: "" });
        } else if (first) {
            play("oops");
            setRound({ ...round, status: "again", note: v.note ?? "", wrong: resp.k === "choice" ? [...round.wrong, resp.index] : round.wrong });
        } else {
            play("oops");
            setRound({ ...round, status: "revealed", note: v.note ?? "" });
            setInput({ resp: solutionResponse(q), typed: "" });
        }
    }

    function next() {
        if (!round || (round.status !== "right" && round.status !== "revealed")) return;
        const index = round.index + 1;
        if (index >= round.questions.length) {
            const stars = starsFor(round.firstTry, round.level.length);
            const first = (progress.stars[round.level.id] ?? 0) === 0 && stars > 0;
            setProgress((p) => ({ ...p, stars: { ...p.stars, [round.level.id]: Math.max(p.stars[round.level.id] ?? 0, stars) } }));
            setResult({ level: round.level, right: round.firstTry, stars, first });
            setRound(null);
            if (stars > 0) play("chime");
            return;
        }
        begin(round.level, index, round.questions, round.firstTry);
    }

    // ---------- keyboard for the keypad ----------
    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (!round || e.ctrlKey || e.metaKey || e.altKey) return;
        const q = round.questions[round.index];
        const done = round.status === "right" || round.status === "revealed";
        if (e.key === "Enter") {
            const t = (e.target as HTMLElement | null)?.tagName;
            if (t === "BUTTON") return;
            e.preventDefault();
            if (done) next();
            else if (q.answer.k === "time" || q.answer.k === "count" || q.answer.k === "till") submitTyped(q);
            return;
        }
        if (done || !(q.answer.k === "time" || q.answer.k === "count" || q.answer.k === "till")) return;
        if (/^\d$/.test(e.key)) typeDigit(q, e.key);
        else if (e.key === "Backspace") setInput((s) => ({ ...s, typed: s.typed.slice(0, -1) }));
    });
    useEffect(() => {
        const h = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", h);
        return () => window.removeEventListener("keydown", h);
    }, []);

    const maxDigits = (q: Question) => (q.answer.k === "time" ? 4 : q.answer.k === "count" ? 3 : 7);
    function typeDigit(q: Question, d: string) {
        setInput((s) => (s.typed.length < maxDigits(q) ? { ...s, typed: s.typed + d } : s));
    }
    function typedResponse(q: Question, typed: string): Response | null {
        const a = q.answer;
        if (a.k === "time") {
            const t = parseTyped(typed, a.mode);
            return t ? { k: "time", h: t.h, m: t.m } : null;
        }
        if (a.k === "count") return typed ? { k: "count", value: Number(typed) } : null;
        if (a.k === "till") return typed ? { k: "till", value: tillValue(typed) } : null;
        return null;
    }
    function submitTyped(q: Question) {
        const r = typedResponse(q, input.typed);
        if (r) submit(r);
    }

    const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    const stickers = LEVELS.filter((l) => (progress.stars[l.id] ?? 0) > 0);
    const soundButton = (
        <button type="button" aria-pressed={progress.sound} onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
            {progress.sound ? "🔊 Sounds on" : "🔇 Sounds off"}
        </button>
    );

    // ---------- results ----------
    if (result) {
        const { level, right, stars, first } = result;
        const flat = LEVELS.findIndex((l) => l.id === level.id);
        const nextLevel = LEVELS[flat + 1];
        const canNext = nextLevel && (nextLevel.world === "time" || progress.currency);
        return (
            <div className="flex-1 px-4 py-10 sm:px-6">
                <div className="mx-auto max-w-xl text-center">
                    <p aria-hidden="true" className="mb-2 animate-float text-8xl">
                        {stars === 3 ? "🏆" : stars > 0 ? "🎉" : "💪"}
                    </p>
                    <h1 className="text-4xl font-extrabold">{stars === 3 ? "Perfect!" : stars > 0 ? "Well done!" : "Good try!"}</h1>
                    <p className="mt-2 text-5xl" aria-label={`${stars} of 3 stars`}>
                        {"⭐".repeat(stars)}
                        {"☆".repeat(3 - stars)}
                    </p>
                    <p className="mt-3 text-xl text-muted-foreground">
                        You got {right} out of {level.length} right the first time.
                    </p>
                    {stars === 0 && <p className="mt-2 text-lg">Practise a little more. You can do it! 🦉</p>}
                    {first && (
                        <div className="card-pop mx-auto mt-5 w-fit p-4">
                            <p className="text-lg font-bold">New sticker!</p>
                            <p className="text-7xl">{level.sticker}</p>
                        </div>
                    )}
                    <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                        <button type="button" onClick={() => start(level)} className="btn-chunky btn-chunky-primary text-xl">
                            🔁 Again
                        </button>
                        {stars > 0 && canNext && (
                            <button type="button" onClick={() => start(nextLevel)} className="btn-chunky btn-chunky-primary text-xl">
                                Next: {nextLevel.title} ➜
                            </button>
                        )}
                        <button type="button" onClick={() => setResult(null)} className="btn-chunky btn-chunky-sunny text-xl">
                            🏠 Home
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // ---------- a question ----------
    if (round) {
        const q = round.questions[round.index];
        const cur = q.currency;
        const done = round.status === "right" || round.status === "revealed";
        const a = q.answer;
        const resp = input.resp;
        const lock = done;
        const setResp = (r: Response) => setInput((s) => ({ ...s, resp: r }));

        const scene = (() => {
            const s = q.scene;
            if (!s) return null;
            if (s.t === "clock") return a.k === "clock" ? null : <ClockFace total={s.total} />;
            if (s.t === "timeline") return <TimeLine start={s.start} dur={s.dur} end={s.end} show={s.show} />;
            if (s.t === "calendar")
                return <CalendarView year={s.year} month={s.month} onPick={a.k === "date" && !lock ? (day) => { setResp({ k: "date", day }); submit({ k: "date", day }); } : undefined} picked={resp.k === "date" ? resp.day : undefined} right={done && a.k === "date" ? a.correct : undefined} />;
            if (s.t === "shop") return <ShopScene items={s.items} cur={cur} paid={s.paid} change={s.change} changeText={s.changeText} />;
            if (s.t === "pile") return <Pile counts={s.counts} cur={cur} label="Money to count" />;
            if (s.t === "coin") return <MoneyArt value={s.value} cur={cur} px={currencyById(cur).denoms.find((d) => d.value === s.value)?.kind === "coin" ? 130 : 220} />;
            return <p className="text-6xl font-extrabold tabular-nums">{s.text}</p>;
        })();

        const typedShown = (() => {
            if (a.k === "time") {
                if (done) return a.mode === "24" ? `${String(a.h).padStart(2, "0")}:${String(a.m).padStart(2, "0")}` : digital(a.h, a.m);
                return input.typed ? typedTimeText(input.typed) : <span className="text-muted-foreground">?:??</span>;
            }
            if (a.k === "count") return done ? String(a.value) : input.typed || <span className="text-muted-foreground">?</span>;
            if (a.k === "till") return formatMoney(done ? a.value : tillValue(input.typed), cur);
            return null;
        })();

        const body = (() => {
            if (a.k === "choice")
                return (
                    <div className={`grid gap-3 ${a.choices.length === 2 ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-3"}`} role="group" aria-label="Answers">
                        {a.choices.map((c, i) => {
                            const isRight = done && i === a.correct;
                            const isWrong = round.wrong.includes(i);
                            return (
                                <button
                                    key={i}
                                    type="button"
                                    disabled={done || isWrong}
                                    aria-label={c.text}
                                    onClick={() => submit({ k: "choice", index: i })}
                                    className={`grid min-h-20 place-items-center rounded-3xl border-4 px-3 py-3 text-2xl font-extrabold transition-transform active:scale-95 touch-manipulation ${isRight ? "border-mint bg-mint/40" : isWrong ? "border-coral bg-coral/25 opacity-60" : "border-border bg-card hover:bg-accent"}`}
                                >
                                    {c.coin !== undefined ? <MoneyArt value={c.coin} cur={cur} /> : c.text}
                                </button>
                            );
                        })}
                    </div>
                );
            if (a.k === "clock") {
                const total = resp.k === "clock" ? resp.total : a.start;
                const { h, m } = splitTotal(total);
                const nudge = (d: number) => setResp({ k: "clock", total: mod(total + d, 720) });
                const btn = "min-h-14 min-w-14 rounded-2xl border-4 border-border bg-card px-3 text-xl font-extrabold hover:bg-accent active:scale-95 disabled:opacity-50 touch-manipulation";
                return (
                    <div className="mx-auto w-full max-w-sm">
                        <ClockFace total={total} minuteSnap={a.minuteSnap} onChange={lock ? undefined : (t) => setResp({ k: "clock", total: t })} onSound={(kind) => play(kind)} />
                        <p className="mt-2 text-center text-5xl font-extrabold tabular-nums" aria-live="polite">
                            {digital(h, m)}
                        </p>
                        <p className="mt-1 text-center text-sm text-muted-foreground">Drag near the edge for the long hand. Drag in the middle for the short hand.</p>
                        <div className="mt-3 grid grid-cols-4 gap-2">
                            <button type="button" disabled={lock} className={btn} onClick={() => nudge(-60)} aria-label="One hour back">
                                −1 h
                            </button>
                            <button type="button" disabled={lock} className={btn} onClick={() => nudge(60)} aria-label="One hour forward">
                                +1 h
                            </button>
                            <button type="button" disabled={lock} className={btn} onClick={() => nudge(-a.minuteSnap)} aria-label={`${a.minuteSnap} minutes back`}>
                                −{a.minuteSnap} m
                            </button>
                            <button type="button" disabled={lock} className={btn} onClick={() => nudge(a.minuteSnap)} aria-label={`${a.minuteSnap} minutes forward`}>
                                +{a.minuteSnap} m
                            </button>
                        </div>
                        <button type="button" disabled={lock} onClick={() => submit({ k: "clock", total })} className="btn-chunky btn-chunky-primary mt-3 w-full text-xl">
                            ✔ Check
                        </button>
                    </div>
                );
            }
            if (a.k === "time" || a.k === "count" || a.k === "till")
                return (
                    <>
                        <KeyPad shown={a.k === "count" && a.unit && done ? `${a.value} ${a.unit}` : typedShown} disabled={lock} onDigit={(d) => typeDigit(q, d)} onBack={() => setInput((s) => ({ ...s, typed: s.typed.slice(0, -1) }))} onSubmit={() => submitTyped(q)} canSubmit={typedResponse(q, input.typed) !== null} />
                        {a.k === "till" && !done && <p className="mt-2 text-center text-sm text-muted-foreground">Type like a till. The digits slide in from the right: 1, 4, 5 makes {formatMoney(145, cur)}.</p>}
                        {a.k === "time" && !done && <p className="mt-2 text-center text-sm text-muted-foreground">{a.mode === "24" ? "Type four digits, like 1430." : "Type the digits, like 345 for 3:45."}</p>}
                        {a.k === "count" && a.unit && !done && <p className="mt-2 text-center text-sm text-muted-foreground">Type the number of {a.unit}.</p>}
                    </>
                );
            if (a.k === "build") {
                const counts: Counts = resp.k === "build" ? resp.counts : {};
                return (
                    <div className="mx-auto w-full max-w-2xl">
                        <MoneyPicker cur={cur} allowed={a.allowed} counts={counts} where={a.where} disabled={lock} showTotal={round.level.id !== "count"} onChange={(c) => setResp({ k: "build", counts: c })} onClink={() => play("clink")} />
                        <button type="button" disabled={lock} onClick={() => submit({ k: "build", counts })} className="btn-chunky btn-chunky-primary mt-4 w-full text-xl">
                            ✔ Check
                        </button>
                    </div>
                );
            }
            if (a.k === "order") {
                const ids = resp.k === "order" ? resp.ids : [];
                return (
                    <div>
                        <OrderInput items={a.items} ids={ids} disabled={lock} onChange={(next) => setResp({ k: "order", ids: next })} />
                        <button type="button" disabled={lock || ids.length < a.items.length} onClick={() => submit({ k: "order", ids })} className="btn-chunky btn-chunky-primary mx-auto mt-4 flex w-full max-w-xl text-xl">
                            ✔ Check
                        </button>
                    </div>
                );
            }
            if (a.k === "picnic") {
                const ids = resp.k === "picnic" ? resp.ids : [];
                return (
                    <div className="mx-auto w-full max-w-xl">
                        <PicnicInput groups={a.groups} budget={a.budget} cur={cur} ids={ids} disabled={lock} onChange={(next) => setResp({ k: "picnic", ids: next })} />
                        <button type="button" disabled={lock || ids.length < a.groups.length} onClick={() => submit({ k: "picnic", ids })} className="btn-chunky btn-chunky-primary mt-4 w-full text-xl">
                            ✔ Check
                        </button>
                    </div>
                );
            }
            return <p className="text-center text-lg font-bold">Tap the right date on the calendar.</p>;
        })();

        return (
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setRound(null)} className="text-lg font-bold text-primary hover:underline">
                        🏠 Home
                    </button>
                    <ol className="flex min-w-32 flex-1 gap-1" aria-label={`Question ${round.index + 1} of ${round.questions.length}`}>
                        {round.questions.map((_, i) => (
                            <li key={i} className={`h-3 flex-1 rounded-full ${i < round.index ? "bg-primary" : i === round.index ? "bg-sunny" : "bg-muted"}`} />
                        ))}
                    </ol>
                    <span className="text-lg font-bold" title="Right the first time">
                        ✅ {round.firstTry}
                    </span>
                    {soundButton}
                </div>

                <section className="card-pop p-4 text-center" aria-live="polite">
                    <p className="text-2xl font-extrabold leading-snug sm:text-3xl">{q.prompt}</p>
                    {scene && <div className="mt-4 flex flex-col items-center">{scene}</div>}
                </section>

                {body}

                {round.status === "again" && (
                    <p className="rounded-2xl bg-sunny/40 px-4 py-3 text-center text-xl font-bold" role="status">
                        {round.note || "Not quite. Try again! 🦉"}
                    </p>
                )}
                {done && (
                    <div className={`rounded-2xl border-4 p-4 ${round.status === "right" ? "border-mint bg-mint/20" : "border-sunny bg-sunny/20"}`} role="status">
                        <p className="text-2xl font-extrabold">{round.status === "right" ? `🎉 ${CHEERS[(round.index + round.firstTry) % CHEERS.length]}` : "Let's look at the answer 🦉"}</p>
                        {round.status === "revealed" && <p className="mt-1 text-lg">{q.explain}</p>}
                        <button type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-3 w-full text-xl">
                            {round.index + 1 >= round.questions.length ? "🏁 Finish" : "Next ➜"}
                        </button>
                    </div>
                )}
            </div>
        );
    }

    // ---------- home ----------
    const chosen = progress.currency ? currencyById(progress.currency) : null;
    const showPicker = askCurrency || (loaded && !progress.currency);
    return (
        <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <div className="ml-auto">{soundButton}</div>
            </div>

            <div className="mt-4 flex items-center gap-4">
                <span aria-hidden="true" className="animate-float text-7xl">
                    🦉
                </span>
                <div>
                    <h1 className="text-4xl font-extrabold">Time and Money</h1>
                    <p className="text-lg text-muted-foreground">Hi! I am Owl. Let&apos;s learn clocks, calendars and coins. Win stars ⭐ and stickers!</p>
                    <p className="mt-1 font-bold">⭐ {totalStars} stars</p>
                </div>
            </div>

            <section className="card-pop mt-5 p-4" aria-label="Your money">
                {showPicker ? (
                    <>
                        <h2 className="text-xl font-extrabold">Which money do you use?</h2>
                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                            {CURRENCIES.map((c) => (
                                <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => {
                                        setProgress((p) => ({ ...p, currency: c.id }));
                                        setAskCurrency(false);
                                    }}
                                    aria-pressed={progress.currency === c.id}
                                    className={`grid min-h-24 place-items-center rounded-2xl border-4 px-2 py-2 text-center font-bold touch-manipulation active:scale-95 ${progress.currency === c.id ? "border-mint bg-mint/30" : "border-border bg-card hover:bg-accent"}`}
                                >
                                    <span className="text-4xl" aria-hidden="true">
                                        {c.flag}
                                    </span>
                                    <span>{c.name}</span>
                                </button>
                            ))}
                        </div>
                    </>
                ) : (
                    chosen && (
                        <div>
                            <div className="flex flex-wrap items-center gap-3">
                                <h2 className="text-xl font-extrabold">
                                    <span aria-hidden="true">{chosen.flag}</span> Your money: {chosen.name}
                                </h2>
                                <button type="button" onClick={() => setAskCurrency(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                    Change
                                </button>
                            </div>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                {chosen.denoms.map((d) => (
                                    <MoneyArt key={d.value} value={d.value} cur={chosen.id} px={d.kind === "coin" ? Math.max(34, d.mm * 1.8) : 70} />
                                ))}
                            </div>
                        </div>
                    )
                )}
            </section>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {WORLDS.map((w) => (
                    <section key={w.id} className="card-pop p-4" style={{ borderColor: w.color }}>
                        <h2 className="flex items-center gap-2 text-xl font-extrabold">
                            <span aria-hidden="true" className="text-3xl">
                                {w.icon}
                            </span>
                            {w.title}
                        </h2>
                        <p className="text-sm text-muted-foreground">{w.blurb}</p>
                        <ul className="mt-3 space-y-2">
                            {w.levels.map((l) => {
                                const s = progress.stars[l.id] ?? 0;
                                const locked = l.world === "money" && !progress.currency;
                                return (
                                    <li key={l.id}>
                                        <button type="button" disabled={locked} title={locked ? "Pick your money first" : l.blurb} onClick={() => start(l)} className="flex w-full items-center gap-3 rounded-2xl border-4 border-border bg-card px-3 py-2 text-left hover:bg-accent disabled:opacity-50 touch-manipulation">
                                            <span aria-hidden="true" className="w-9 text-center text-3xl">
                                                {s > 0 ? l.sticker : "▶"}
                                            </span>
                                            <span className="flex-1">
                                                <span className="block text-lg font-bold leading-tight">{l.title}</span>
                                                <span className="block text-xs text-muted-foreground">{l.blurb}</span>
                                            </span>
                                            <span aria-label={`${s} of 3 stars`} className="text-lg">
                                                {"⭐".repeat(s)}
                                                {"☆".repeat(3 - s)}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </div>

            <section className="card-pop mt-6 p-4">
                <h2 className="text-xl font-extrabold">My stickers</h2>
                <p className="mt-1 flex flex-wrap gap-2 text-5xl" aria-label={`${stickers.length} stickers`}>
                    {stickers.length === 0 ? <span className="text-base text-muted-foreground">Finish a game to win your first sticker!</span> : stickers.map((l) => <span key={l.id} title={l.title}>{l.sticker}</span>)}
                </p>
            </section>

            <p className="mt-4 text-xs text-muted-foreground">Coins and notes are simple drawings, not real designs. Sizes are only a rough guide. Progress is saved in this browser.</p>
        </div>
    );
}
