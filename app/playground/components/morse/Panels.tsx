"use client";

import { useState } from "react";
import { CODE, DIGITS, LETTERS, PROSIGNS, PUNCTUATION, decodeMorse, encodeText, schedule, timing, unitMs, unsupported } from "../../morse-code/morse";
import Lamp from "./Lamp";
import MorseTree from "./MorseTree";
import TapKey from "./TapKey";
import { useMorsePlayer } from "./usePlayer";

export type Speed = { wpm: number; eff: number; sound: boolean };

const SIGNS = (m: string) => m.replace(/\./g, "·").replace(/-/g, "−");
const goBtn = "rounded-xl bg-[#f59e0b] px-4 py-2 font-extrabold text-[#1c1917] hover:brightness-110 disabled:opacity-50";

// ---------- chart and tree ----------

export function ChartPanel({ speed }: { speed: Speed }) {
    const [pick, setPick] = useState("");
    const { lit, play } = useMorsePlayer(speed.sound);
    const tm = timing(speed.wpm, speed.eff);
    const hear = (ch: string) => {
        setPick(ch);
        play(ch, tm);
    };
    const cell = (ch: string) => (
        <button key={ch} type="button" onClick={() => hear(ch)} className={`flex flex-col items-center rounded-xl border-2 px-1 py-1.5 hover:bg-accent ${pick === ch ? "border-[#f59e0b] bg-[#f59e0b]/20" : "border-border bg-card"}`} aria-label={`${ch}: ${CODE[ch].split("").map((c) => (c === "." ? "dot" : "dash")).join(" ")}`}>
            <span className="text-lg font-extrabold">{ch}</span>
            <span className="font-mono text-sm text-[#b45309]">{SIGNS(CODE[ch])}</span>
        </button>
    );
    return (
        <div className="flex flex-col gap-4">
            <section className="card-pop p-4">
                <div className="flex items-center gap-3">
                    <h2 className="flex-1 text-xl font-extrabold">Letters, digits and punctuation</h2>
                    <Lamp lit={lit} size={48} />
                </div>
                <p className="mb-3 text-sm text-muted-foreground">Tap a sign to hear it. This is the international code (ITU-R M.1677-1).</p>
                <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7 md:grid-cols-9">{[...LETTERS].map(cell)}</div>
                <h3 className="mt-3 font-bold">Digits</h3>
                <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7 md:grid-cols-9">{[...DIGITS].map(cell)}</div>
                <h3 className="mt-3 font-bold">Punctuation</h3>
                <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-7 md:grid-cols-9">{[...PUNCTUATION].map(cell)}</div>
            </section>
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">Prosigns</h2>
                <p className="mb-2 text-sm text-muted-foreground">A prosign is sent as one run, with no letter gap inside.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(PROSIGNS).map(([name, p]) => (
                        <button key={name} type="button" onClick={() => play(`<${name}>`, tm)} className="flex items-center gap-3 rounded-xl border-2 border-border bg-card px-3 py-2 text-left hover:bg-accent">
                            <span className="text-lg font-extrabold">{name}</span>
                            <span className="font-mono text-[#b45309]">{SIGNS(p.code)}</span>
                            <span className="flex-1 text-xs text-muted-foreground">{p.meaning}</span>
                        </button>
                    ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">AR looks the same as + and BT looks the same as =. The meaning depends on how it is used.</p>
            </section>
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">The alphabet as a tree</h2>
                <p className="mb-2 text-sm text-muted-foreground">Start at the top. Each dot goes left and each dash goes right. Tap a letter to see its path{pick && CODE[pick] && /[A-Z]/.test(pick) ? `: ${pick} is ${SIGNS(CODE[pick])}` : ""}.</p>
                <MorseTree path={/[A-Z]/.test(pick) ? CODE[pick] : ""} onPick={hear} />
                <p className="mt-1 text-xs text-muted-foreground">Digits and punctuation need five or six signs, so they are not drawn.</p>
            </section>
        </div>
    );
}

// ---------- timing ----------

function TimingDiagram() {
    // R, E, then a word gap and T, drawn to scale: 1 unit = 26 px
    const segs = schedule("RE T", { unit: 1, letterGap: 3, wordGap: 7 });
    const U = 26;
    let x = 14;
    const bars: React.ReactNode[] = [];
    const marks: React.ReactNode[] = [];
    segs.forEach((s, k) => {
        const w = s.ms * U;
        if (s.on) bars.push(<rect key={k} x={x} y={30} width={w} height={26} rx={5} fill="#f59e0b" />);
        else {
            const kind = s.ms === 1 ? "1" : s.ms === 3 ? "3" : "7";
            const color = kind === "1" ? "#38bdf8" : kind === "3" ? "#a78bfa" : "#f472b6";
            marks.push(<rect key={k} x={x + 1} y={62} width={w - 2} height={6} rx={3} fill={color} />);
            marks.push(
                <text key={`t${k}`} x={x + w / 2} y={86} textAnchor="middle" fontSize={13} fontWeight={700} fill={color} fontFamily="ui-sans-serif, system-ui, sans-serif">
                    {kind}
                </text>,
            );
        }
        x += w;
    });
    const total = x + 14;
    const label = (lx: number, t: string) => (
        <text x={lx} y={20} fontSize={14} fontWeight={800} fill="#e2e8f0" textAnchor="middle" fontFamily="ui-sans-serif, system-ui, sans-serif">
            {t}
        </text>
    );
    return (
        <svg viewBox={`0 0 ${total} 112`} className="w-full rounded-2xl border-2 border-[#1e293b] bg-[#0f172a]" role="img" aria-label="Timing diagram for R, E and T. Orange bars are signals. Coloured bars show the gaps in units.">
            {bars}
            {marks}
            {label(14 + 2.5 * U, "R")}
            {label(14 + (7 + 3 + 0.5) * U, "E")}
            {label(14 + (7 + 3 + 1 + 7 + 1.5) * U, "T")}
            <text x={14} y={106} fontSize={12} fill="#94a3b8" fontFamily="ui-sans-serif, system-ui, sans-serif">
                gap numbers are units: 1 inside a letter, 3 between letters, 7 between words
            </text>
        </svg>
    );
}

export function TimingPanel({ speed, setSpeed }: { speed: Speed; setSpeed: (s: Speed) => void }) {
    const { lit, playing, play, stop } = useMorsePlayer(speed.sound);
    const t = timing(speed.wpm, speed.eff);
    const farns = speed.eff < speed.wpm;
    const rules: [string, string][] = [
        ["Dot", "1 unit"],
        ["Dash", "3 units"],
        ["Gap inside a letter", "1 unit"],
        ["Gap between letters", "3 units"],
        ["Gap between words", "7 units"],
    ];
    return (
        <div className="flex flex-col gap-4">
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">Timing rules</h2>
                <p className="mb-2 text-sm text-muted-foreground">Everything is a multiple of one unit, the length of a dot.</p>
                <TimingDiagram />
                <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
                    {rules.map(([a, b]) => (
                        <li key={a} className="flex justify-between rounded-lg border-2 border-border bg-card px-3 py-1.5">
                            <span>{a}</span>
                            <b>{b}</b>
                        </li>
                    ))}
                </ul>
            </section>
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">Speed: words per minute</h2>
                <p className="text-sm text-muted-foreground">
                    The test word is PARIS. It takes exactly 50 units, so one unit lasts <b>1200 ÷ wpm</b> milliseconds.
                </p>
                <div className="my-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-bold">
                        Letter speed: {speed.wpm} wpm
                        <input type="range" min={5} max={30} value={speed.wpm} onChange={(e) => setSpeed({ ...speed, wpm: Number(e.target.value), eff: Math.min(speed.eff, Number(e.target.value)) })} className="mt-1 w-full accent-[#f59e0b]" />
                    </label>
                    <label className="block text-sm font-bold">
                        Overall speed: {speed.eff} wpm
                        <input type="range" min={3} max={speed.wpm} value={speed.eff} onChange={(e) => setSpeed({ ...speed, eff: Number(e.target.value) })} className="mt-1 w-full accent-[#f59e0b]" />
                    </label>
                </div>
                <p className="rounded-xl bg-[#0f172a] p-3 font-mono text-sm text-[#e2e8f0]">
                    1 unit = 1200 ÷ {speed.wpm} = {Math.round(unitMs(speed.wpm) * 10) / 10} ms · dash = {Math.round(3 * t.unit)} ms
                    <br />
                    letter gap = {Math.round(t.letterGap)} ms · word gap = {Math.round(t.wordGap)} ms
                </p>
                <div className="mt-3 flex items-center gap-3">
                    <Lamp lit={lit} size={56} />
                    <button type="button" className={goBtn} onClick={() => (playing ? stop() : play("PARIS", t))}>
                        {playing ? "■ Stop" : "▶ Play PARIS"}
                    </button>
                </div>
            </section>
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">Farnsworth timing</h2>
                <p className="text-sm">
                    Beginners often hear the letters too slowly to recognise them as a sound shape. Farnsworth timing sends each <b>letter at full speed</b> and adds extra time only in the <b>gaps</b> between letters and words. You get time to think, but you learn the real rhythm.
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                    {farns ? `Now: letters at ${speed.wpm} wpm, the whole text at ${speed.eff} wpm. The letter gap grows from ${Math.round(3 * t.unit)} ms to ${Math.round(t.letterGap)} ms.` : "Move the overall speed below the letter speed to hear it. Try 18 and 10."}
                </p>
            </section>
        </div>
    );
}

// ---------- translate ----------

export function TranslatePanel({ speed }: { speed: Speed }) {
    const [text, setText] = useState("SOS");
    const [morse, setMorse] = useState("... --- ...");
    const [sound, setSoundOn] = useState(true);
    const { lit, playing, play, stop } = useMorsePlayer(speed.sound && sound);
    const t = timing(speed.wpm, speed.eff);
    const bad = unsupported(text);
    return (
        <div className="flex flex-col gap-4">
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">Text to Morse</h2>
                <p className="mb-2 text-sm text-muted-foreground">Write a message. Use &lt;AR&gt;, &lt;SK&gt;, &lt;BT&gt; or &lt;SOS&gt; for prosigns.</p>
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Your message" className="w-full rounded-xl border-2 border-border bg-background p-2 text-lg font-bold" />
                {bad.length > 0 && <p className="text-sm text-[#b45309]">Morse has no sign for: {bad.join(" ")}. These are skipped.</p>}
                <p className="my-2 break-words rounded-xl bg-[#0f172a] p-3 font-mono text-xl tracking-widest text-[#fde68a]">{SIGNS(encodeText(text)) || "…"}</p>
                <div className="flex flex-wrap items-center gap-3">
                    <Lamp lit={lit} size={56} />
                    <button type="button" className={goBtn} disabled={!encodeText(text)} onClick={() => (playing ? stop() : play(text, t))}>
                        {playing ? "■ Stop" : speed.sound && sound ? "▶ Play sound and light" : "▶ Flash the light"}
                    </button>
                    <label className="flex items-center gap-1 text-sm font-semibold">
                        <input type="checkbox" checked={sound} onChange={(e) => setSoundOn(e.target.checked)} /> use sound if it is on
                    </label>
                </div>
            </section>
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">Morse to text</h2>
                <p className="mb-2 text-sm text-muted-foreground">Type dots and dashes. Put a space between letters and / between words.</p>
                <textarea value={morse} onChange={(e) => setMorse(e.target.value)} rows={2} aria-label="Dots and dashes" className="w-full rounded-xl border-2 border-border bg-background p-2 font-mono text-lg" />
                <p className="mt-2 rounded-xl bg-[#0f172a] p-3 text-xl font-bold text-[#e2e8f0]">{decodeMorse(morse) || "…"}</p>
            </section>
        </div>
    );
}

// ---------- free sender ----------

export function SenderPanel({ speed }: { speed: Speed }) {
    return (
        <div className="flex flex-col gap-4">
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">Tap key</h2>
                <p className="mb-3 text-sm text-muted-foreground">
                    Press and hold the big button, or hold the space bar. A short press is a dot and a long press is a dash. Wait a little to end a letter, longer to end a word. The decoder learns your speed. It starts at {speed.wpm} wpm.
                </p>
                <TapKey startWpm={speed.wpm} sound={speed.sound} />
            </section>
            <section className="card-pop p-4 text-sm">
                <h3 className="font-bold">Try these</h3>
                <ul className="ml-5 list-disc">
                    <li>E is one tap. T is one long press.</li>
                    <li>SOS is three short, three long, three short.</li>
                    <li>If the guess is wrong, send a few E and T first. The decoder adapts.</li>
                </ul>
            </section>
        </div>
    );
}

// ---------- story ----------

export function StoryPanel({ speed }: { speed: Speed }) {
    const { lit, playing, play, stop } = useMorsePlayer(false);
    const t = timing(Math.min(speed.wpm, 10));
    const facts: [string, string][] = [
        ["Before 1840", "Letters went by horse, ship and train. Sending news over wires was a new idea."],
        ["1830s to 1840s", "Samuel Morse and Alfred Vail built a telegraph and a code of dots and dashes for it. Vail helped to shape the code."],
        ["1844", "On 24 May the first long-distance line, from Washington to Baltimore, sent the message “What hath God wrought”."],
        ["1848 to 1865", "Friedrich Gerke in Germany simplified the code. Europe adopted a version of it in 1851 and the 1865 Paris conference made it the international code."],
        ["1906 and 1912", "Radio conferences in Berlin (1906) and London (1912) chose SOS as the distress signal. It was picked because it is easy to send and hear. It does not stand for words."],
        ["Today", "Ships stopped using Morse for distress calls in 1999. Many radio amateurs still use it, and it works when a voice would be lost in noise."],
    ];
    return (
        <div className="flex flex-col gap-4">
            <section className="card-pop p-4">
                <h2 className="text-xl font-extrabold">A short history</h2>
                <ol className="mt-2 flex flex-col gap-2">
                    {facts.map(([when, what]) => (
                        <li key={when} className="rounded-xl border-2 border-border bg-card p-3">
                            <b className="text-[#b45309]">{when}</b>
                            <p className="text-sm">{what}</p>
                        </li>
                    ))}
                </ol>
                <p className="mt-2 text-xs text-muted-foreground">This is a short summary. The real story has many more people in it.</p>
            </section>
            <section className="card-pop flex flex-col items-center gap-3 p-4 text-center">
                <h2 className="text-xl font-extrabold">SOS with a torch</h2>
                <p className="max-w-md text-sm text-muted-foreground">
                    If you need help and you have a torch, flash three short, three long, three short. Then wait and repeat. Everybody can read a light, even without radio.
                </p>
                <div className="rounded-3xl bg-[#020617] p-4">
                    <Lamp lit={lit} size={140} label="Torch" />
                </div>
                <p className="font-mono text-lg tracking-widest">{SIGNS("...---...")}</p>
                <button type="button" className={goBtn} onClick={() => (playing ? stop() : play("<SOS>", t))}>
                    {playing ? "■ Stop" : "🔦 Flash SOS"}
                </button>
                <p className="text-xs text-muted-foreground">Real SOS is sent as one run, with no extra gap between the three letters.</p>
            </section>
        </div>
    );
}
