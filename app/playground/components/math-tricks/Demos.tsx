"use client";

import { useState } from "react";
import { CARD_COUNT, GOLDEN_ANGLE_DEG, birthdayExact, birthdaySim, cardNumbers, doomsday, fib, hostOpens, kaprekarPath, kaprekarStep, longDivision7, montyGame, recoverFromCards, trick1089, valid1089, validKaprekar } from "../../math-tricks/magic";
import { DAYS, MONTHS, makeRng, type Demo } from "../../math-tricks/util";
import { BinaryCardsSvg, BirthdayChart, Sunflower } from "./Visuals";

const panel = "rounded-2xl border border-[#334155] bg-[#1e293b] p-4";
const btn = "rounded-xl bg-[#7c3aed] px-4 py-2 text-base font-bold text-white hover:bg-[#6d28d9] active:scale-95 transition";
const btn2 = "rounded-xl border border-[#475569] bg-[#0f172a] px-3 py-2 text-base font-semibold text-[#e2e8f0] hover:bg-[#334155]";
const input = "w-32 rounded-xl border border-[#475569] bg-[#0f172a] px-3 py-2 text-center text-2xl font-bold tracking-widest text-white outline-none focus:border-[#a78bfa]";
const seedNow = () => makeRng(Date.now() % 2147483647);

// ---------- 1089 ----------
function Demo1089() {
    const [text, setText] = useState("724");
    const n = Number(text);
    const ok = /^\d{3}$/.test(text) && valid1089(n);
    const t = ok ? trick1089(n) : null;
    return (
        <div className={panel}>
            <p className="mb-2 text-[#cbd5e1]">Pick any 3-digit number. The first and last digits must differ by 2 or more.</p>
            <div className="flex flex-wrap items-center gap-3">
                <input aria-label="Your 3-digit number" inputMode="numeric" maxLength={3} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ""))} className={input} />
                <button type="button" className={btn2} onClick={() => {
                    const r = seedNow();
                    let x: number;
                    do x = 100 + Math.floor(r() * 900);
                    while (!valid1089(x));
                    setText(String(x));
                }}>
                    🎲 Random
                </button>
            </div>
            {t ? (
                <ol className="mt-4 space-y-2 text-lg text-[#e2e8f0]">
                    <li>1. Reverse it: <b>{t.n}</b> → <b>{t.rev}</b></li>
                    <li>2. Big minus small: <b>{t.big} − {t.small} = {t.diff}</b></li>
                    <li>3. Reverse that: <b>{t.diff}</b> → <b>{t.diffRev}</b></li>
                    <li>4. Add them: <b>{t.diff} + {t.diffRev} = <span className="text-[#fbbf24]">{t.total}</span></b> ✨</li>
                </ol>
            ) : (
                <p className="mt-4 text-[#fda4af]">Type three digits. The first and last must differ by 2 or more (like 724, not 121).</p>
            )}
        </div>
    );
}

// ---------- Kaprekar ----------
function DemoKaprekar() {
    const [text, setText] = useState("3524");
    const ok = /^\d{4}$/.test(text) && validKaprekar(Number(text));
    const path = ok ? kaprekarPath(Number(text)) : null;
    const repdigit = /^(\d)\1{3}$/.test(text);
    return (
        <div className={panel}>
            <p className="mb-2 text-[#cbd5e1]">Type four digits that are not all the same.</p>
            <div className="flex flex-wrap items-center gap-3">
                <input aria-label="Your 4-digit number" inputMode="numeric" maxLength={4} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ""))} className={input} />
                <button type="button" className={btn2} onClick={() => {
                    const r = seedNow();
                    let x: number;
                    do x = Math.floor(r() * 10000);
                    while (!validKaprekar(x));
                    setText(String(x).padStart(4, "0"));
                }}>
                    🎲 Random
                </button>
            </div>
            {path ? (
                <div className="mt-4">
                    <ul className="space-y-1 font-mono text-lg text-[#e2e8f0]">
                        {path.slice(0, -1).map((x, i) => {
                            const s = kaprekarStep(x);
                            return (
                                <li key={i}>
                                    {s.big} − {String(s.small).padStart(4, "0")} = <b className={s.next === 6174 ? "text-[#fbbf24]" : ""}>{String(s.next).padStart(4, "0")}</b>
                                </li>
                            );
                        })}
                    </ul>
                    <p className="mt-3 text-lg font-bold text-[#2dd4bf]">{path.length - 1 === 0 ? "You started on 6174!" : `Reached 6174 in ${path.length - 1} step${path.length - 1 === 1 ? "" : "s"}.`}</p>
                </div>
            ) : (
                <p className="mt-4 text-[#fda4af]">{repdigit ? "All four digits are the same. That ends at 0000, so it does not work." : "Type four digits."}</p>
            )}
        </div>
    );
}

// ---------- 142857 ----------
function Demo142857() {
    const [k, setK] = useState(2);
    const digits = k <= 6 ? longDivision7(k).join("") : String(142857 * k);
    return (
        <div className={panel}>
            <p className="mb-2 text-[#cbd5e1]">Pick a number to multiply 142857 by.</p>
            <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((x) => (
                    <button key={x} type="button" aria-pressed={k === x} onClick={() => setK(x)} className={`${btn2} ${k === x ? "!border-[#a78bfa] !bg-[#4c1d95]" : ""}`}>
                        × {x}
                    </button>
                ))}
            </div>
            <p className="mt-4 font-mono text-3xl font-bold tracking-widest text-white">
                142857 × {k} = <span className="text-[#fbbf24]">{digits}</span>
            </p>
            <p className="mt-2 text-[#cbd5e1]">
                {k <= 6 ? <>Same six digits, starting somewhere else. It is also the start of {k}/7 = 0.{longDivision7(k).join("")}…</> : k === 7 ? <>Every digit becomes 9.</> : <>A 1 jumps to the front and the last digit drops by 1: 142857 × 8 = 1142856.</>}
            </p>
        </div>
    );
}

// ---------- binary cards ----------
function DemoBinary() {
    const [on, setOn] = useState<boolean[]>(Array(CARD_COUNT).fill(false));
    const cards = on.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    const n = recoverFromCards(cards);
    return (
        <div className={panel}>
            <p className="mb-3 text-[#cbd5e1]">Think of a number from 1 to 63. Tap every card that has your number on it. Then read the magic.</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {Array.from({ length: CARD_COUNT }, (_, i) => (
                    <button key={i} type="button" aria-pressed={on[i]} onClick={() => setOn(on.map((v, j) => (j === i ? !v : v)))} className={`rounded-xl border-2 p-2 text-left transition ${on[i] ? "border-[#a78bfa] bg-[#4c1d95]" : "border-[#475569] bg-[#0f172a]"}`}>
                        <span className="mb-1 block text-xs font-bold text-[#cbd5e1]">Card {i + 1} {on[i] ? "✓ has my number" : ""}</span>
                        <span className="grid grid-cols-8 gap-px text-center font-mono text-[10px] leading-4 text-[#e2e8f0] sm:text-xs">
                            {cardNumbers(i).map((x) => (
                                <span key={x}>{x}</span>
                            ))}
                        </span>
                    </button>
                ))}
            </div>
            <div className="mt-4">
                <p className="text-xl font-bold text-white">{n === 0 ? "Tap the cards that have your number." : <>Your number is <span className="text-[#fbbf24]">{n}</span> ✨</>}</p>
                <BinaryCardsSvg n={n} />
            </div>
        </div>
    );
}

// ---------- Doomsday ----------
function DemoDoomsday() {
    const [value, setValue] = useState("1969-07-20");
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const y = m ? Number(m[1]) : 0;
    const mo = m ? Number(m[2]) : 0;
    const d = m ? Number(m[3]) : 0;
    const ok = !!m && y >= 1800 && y <= 2200;
    const t = ok ? doomsday(y, mo, d) : null;
    return (
        <div className={panel}>
            <p className="mb-2 text-[#cbd5e1]">Pick any date from 1800 to 2200.</p>
            <input type="date" aria-label="A date" min="1800-01-01" max="2200-12-31" value={value} onChange={(e) => setValue(e.target.value)} className="rounded-xl border border-[#475569] bg-[#0f172a] px-3 py-2 text-xl text-white outline-none focus:border-[#a78bfa]" />
            {t ? (
                <ol className="mt-4 space-y-2 text-lg text-[#e2e8f0]">
                    <li>1. Century anchor for the {Math.floor(y / 100)}00s: <b>{DAYS[t.anchor]}</b></li>
                    <li>2. Last two digits {y % 100}: {t.a} twelves + {t.b} left over + {t.k} fours = {t.a + t.b + t.k}</li>
                    <li>3. Year Doomsday: {DAYS[t.anchor]} + {t.a + t.b + t.k} days = <b>{DAYS[t.yearDoom]}</b></li>
                    <li>4. In {MONTHS[mo - 1]} the Doomsday date is the <b>{t.monthDoom}</b>, a {DAYS[t.yearDoom]}.</li>
                    <li>5. {d} is {d - t.monthDoom >= 0 ? `${d - t.monthDoom} after` : `${t.monthDoom - d} before`} that, so it is a <b className="text-[#fbbf24]">{DAYS[t.weekday]}</b> ✨</li>
                    <li className="text-sm text-[#94a3b8]">The real calendar says {DAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]}.</li>
                </ol>
            ) : (
                <p className="mt-4 text-[#fda4af]">Choose a full date between 1800 and 2200.</p>
            )}
        </div>
    );
}

// ---------- Birthday ----------
function DemoBirthday() {
    const [n, setN] = useState(23);
    const [dots, setDots] = useState<{ n: number; p: number }[]>([]);
    const [last, setLast] = useState<{ n: number; p: number; trials: number } | null>(null);
    const runOne = () => {
        const trials = 2000;
        const p = birthdaySim(n, trials, seedNow());
        setLast({ n, p, trials });
        setDots((ds) => [...ds.filter((d) => d.n !== n), { n, p }]);
    };
    const runAll = () => {
        const r = seedNow();
        setDots([5, 10, 15, 20, 23, 25, 30, 35, 40, 45, 50, 55, 60].map((k) => ({ n: k, p: birthdaySim(k, 1500, r) })));
    };
    return (
        <div className={panel}>
            <label className="block text-[#cbd5e1]">
                People in the room: <b className="text-xl text-white">{n}</b>
                <input type="range" min={2} max={60} value={n} onChange={(e) => setN(Number(e.target.value))} className="mt-1 block w-full accent-[#a78bfa]" />
            </label>
            <p className="mt-2 text-lg text-[#e2e8f0]">
                Formula says: <b className="text-[#fbbf24]">{(birthdayExact(n) * 100).toFixed(1)}%</b> chance of a shared birthday. There are {(n * (n - 1)) / 2} pairs.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={runOne}>
                    🏠 Try 2000 rooms of {n}
                </button>
                <button type="button" className={btn2} onClick={runAll}>
                    📈 Plot many sizes
                </button>
                <button type="button" className={btn2} onClick={() => { setDots([]); setLast(null); }}>
                    Clear
                </button>
            </div>
            {last && (
                <p className="mt-2 text-[#2dd4bf]">
                    In {last.trials} pretend rooms of {last.n}, {Math.round(last.p * last.trials)} had a shared birthday ({(last.p * 100).toFixed(1)}%).
                </p>
            )}
            <div className="mt-3">
                <BirthdayChart dots={dots} marker={n} />
            </div>
        </div>
    );
}

// ---------- Monty Hall ----------
type Game = { car: number; pick: number | null; open: number | null; done: boolean; won: boolean };
function DemoMonty() {
    const [game, setGame] = useState<Game | null>(null);
    const [score, setScore] = useState({ stay: [0, 0], swap: [0, 0] });
    const [sim, setSim] = useState<{ doors: number; stay: number; swap: number; games: number } | null>(null);
    const [doors, setDoors] = useState(3);
    const newGame = () => setGame({ car: Math.floor(seedNow()() * 3), pick: null, open: null, done: false, won: false });
    const pickDoor = (d: number) => {
        if (!game || game.pick !== null) return;
        setGame({ ...game, pick: d, open: hostOpens(game.car, d, seedNow()) });
    };
    const decide = (swap: boolean) => {
        if (!game || game.pick === null || game.open === null) return;
        const final = swap ? [0, 1, 2].find((d) => d !== game.pick && d !== game.open)! : game.pick;
        const won = final === game.car;
        setGame({ ...game, pick: final, done: true, won });
        setScore((s) => {
            const key = swap ? "swap" : "stay";
            return { ...s, [key]: [s[key][0] + (won ? 1 : 0), s[key][1] + 1] };
        });
    };
    const runSim = () => {
        const r = seedNow();
        const games = 3000;
        let a = 0;
        let b = 0;
        for (let i = 0; i < games; i++) {
            if (montyGame(r, doors, false)) a++;
            if (montyGame(r, doors, true)) b++;
        }
        setSim({ doors, stay: a / games, swap: b / games, games });
    };
    const stage = game && game.pick !== null && game.open !== null ? (game.done ? "done" : "choose") : "pick";
    return (
        <div className={panel}>
            <p className="mb-3 text-[#cbd5e1]">Play it. One door hides a car. The other two hide goats.</p>
            {!game ? (
                <button type="button" className={btn} onClick={newGame}>🚪 Start a game</button>
            ) : (
                <div>
                    <div className="grid grid-cols-3 gap-3">
                        {[0, 1, 2].map((d) => {
                            const revealed = game.done || game.open === d;
                            return (
                                <button key={d} type="button" disabled={stage !== "pick"} onClick={() => pickDoor(d)} aria-label={`Door ${d + 1}`} className={`h-28 rounded-xl border-4 text-4xl transition sm:h-36 ${game.pick === d ? "border-[#fbbf24]" : "border-[#475569]"} ${revealed ? "bg-[#0f172a]" : "bg-[#92400e]"}`}>
                                    {revealed ? (game.car === d ? "🚗" : "🐐") : <span className="text-2xl font-bold text-[#fde68a]">{d + 1}</span>}
                                </button>
                            );
                        })}
                    </div>
                    <p className="mt-3 text-lg font-semibold text-white" aria-live="polite">
                        {stage === "pick" && "Pick a door."}
                        {stage === "choose" && `The host opened door ${game.open! + 1}. A goat! Stay with door ${game.pick! + 1}, or switch?`}
                        {stage === "done" && (game.won ? "🎉 You won the car!" : "🐐 A goat. Better luck next time.")}
                    </p>
                    {stage === "choose" && (
                        <div className="mt-2 flex gap-2">
                            <button type="button" className={btn2} onClick={() => decide(false)}>Stay</button>
                            <button type="button" className={btn} onClick={() => decide(true)}>Switch</button>
                        </div>
                    )}
                    {stage === "done" && <button type="button" className={`${btn} mt-2`} onClick={newGame}>Play again</button>}
                </div>
            )}
            <p className="mt-3 text-sm text-[#94a3b8]">
                Your games: staying won {score.stay[0]} of {score.stay[1]}. Switching won {score.swap[0]} of {score.swap[1]}.
            </p>
            <hr className="my-4 border-[#334155]" />
            <p className="mb-2 text-[#cbd5e1]">Now let the computer play 3000 games of each plan.</p>
            <div className="flex flex-wrap items-center gap-2">
                {[3, 10, 100].map((x) => (
                    <button key={x} type="button" aria-pressed={doors === x} onClick={() => setDoors(x)} className={`${btn2} ${doors === x ? "!border-[#a78bfa] !bg-[#4c1d95]" : ""}`}>
                        {x} doors
                    </button>
                ))}
                <button type="button" className={btn} onClick={runSim}>▶ Simulate</button>
            </div>
            {sim && (
                <p className="mt-3 text-lg text-[#e2e8f0]" aria-live="polite">
                    With {sim.doors} doors: staying won <b>{(sim.stay * 100).toFixed(1)}%</b>, switching won <b className="text-[#fbbf24]">{(sim.swap * 100).toFixed(1)}%</b>.
                </p>
            )}
        </div>
    );
}

// ---------- Sunflower ----------
function DemoSunflower() {
    const [count, setCount] = useState(250);
    const [angle, setAngle] = useState(GOLDEN_ANGLE_DEG);
    return (
        <div className={panel}>
            <div className="flex flex-wrap gap-2">
                {[
                    ["Golden angle", GOLDEN_ANGLE_DEG],
                    ["137°", 137],
                    ["120°", 120],
                    ["90°", 90],
                    ["180°", 180],
                ].map(([label, a]) => (
                    <button key={String(label)} type="button" aria-pressed={Math.abs(angle - Number(a)) < 0.001} onClick={() => setAngle(Number(a))} className={`${btn2} ${Math.abs(angle - Number(a)) < 0.001 ? "!border-[#a78bfa] !bg-[#4c1d95]" : ""}`}>
                        {label}
                    </button>
                ))}
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div className="flex justify-center">
                    <Sunflower count={count} angle={angle} />
                </div>
                <div className="space-y-3 text-[#cbd5e1]">
                    <label className="block">
                        Turn per seed: <b className="text-white">{angle.toFixed(1)}°</b>
                        <input type="range" min={0} max={360} step={0.1} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="block w-full accent-[#a78bfa]" />
                    </label>
                    <label className="block">
                        Seeds: <b className="text-white">{count}</b>
                        <input type="range" min={10} max={400} value={count} onChange={(e) => setCount(Number(e.target.value))} className="block w-full accent-[#a78bfa]" />
                    </label>
                    <p>Only the golden angle fills the flower evenly. Simple turns like 90° or 120° leave gaps and make straight arms.</p>
                    <p className="font-mono text-sm">
                        {Array.from({ length: 10 }, (_, i) => fib(i + 1)).join(", ")}… <br />
                        13/8 = {(13 / 8).toFixed(3)}, 21/13 = {(21 / 13).toFixed(3)}, 34/21 = {(34 / 21).toFixed(3)}, golden ratio 1.618
                    </p>
                </div>
            </div>
        </div>
    );
}

export function DemoView({ demo }: { demo: Demo }) {
    switch (demo) {
        case "1089":
            return <Demo1089 />;
        case "kaprekar":
            return <DemoKaprekar />;
        case "142857":
            return <Demo142857 />;
        case "binary":
            return <DemoBinary />;
        case "doomsday":
            return <DemoDoomsday />;
        case "birthday":
            return <DemoBirthday />;
        case "monty":
            return <DemoMonty />;
        case "sunflower":
            return <DemoSunflower />;
    }
}
