"use client";

import { useState } from "react";
import { averageCrackSeconds, bitsChars, bitsWords, formatBits, formatDuration, poolSize, RATES, SETS, type SetId } from "../../security-lab/entropy";
import type { GenAnswer, GenTask } from "../../security-lab/types";

const ALL: SetId[] = ["lower", "upper", "digits", "symbols"];
const SYMBOLS = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
const CHARS: Record<SetId, string> = { lower: "abcdefghijklmnopqrstuvwxyz", upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", digits: "0123456789", symbols: SYMBOLS };

/** An example password for the chosen settings. Uses the browser's secure random numbers, only when you press the button. */
function sample(length: number, sets: SetId[]): string {
    const pool = sets.map((s) => CHARS[s]).join("");
    if (!pool) return "";
    const buf = new Uint32Array(length);
    crypto.getRandomValues(buf);
    return Array.from(buf, (n) => pool[n % pool.length]).join("");
}

export function GenPanel({ task, answer, onChange }: { task: GenTask; answer: GenAnswer; onChange: (a: GenAnswer) => void }) {
    const [example, setExample] = useState("");
    const bits = answer.mode === "chars" ? bitsChars(answer.length, answer.sets) : bitsWords(answer.words);
    const pct = Math.min(100, Math.round((bits / Math.max(task.minBits, 1)) * 100));
    const enough = bits >= task.minBits;
    const compare = bitsChars(8, ALL);
    return (
        <div className="flex flex-col gap-4">
            {task.modes.length > 1 && (
                <div className="flex gap-2" role="group" aria-label="Kind of password">
                    {task.modes.map((m) => (
                        <button key={m} type="button" aria-pressed={answer.mode === m} onClick={() => onChange({ ...answer, mode: m })} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${answer.mode === m ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}>
                            {m === "chars" ? "🔤 Random characters" : "🗣 Random words"}
                        </button>
                    ))}
                </div>
            )}
            {answer.mode === "chars" ? (
                <>
                    <label className="block text-sm font-semibold">
                        Length: <span className="font-mono text-base">{answer.length}</span> characters
                        <input type="range" min={1} max={30} value={answer.length} onChange={(e) => onChange({ ...answer, length: Number(e.target.value) })} className="mt-1 block w-full" />
                    </label>
                    <fieldset>
                        <legend className="mb-1 text-sm font-semibold">Characters used</legend>
                        <div className="flex flex-wrap gap-2">
                            {ALL.map((s) => {
                                const allowed = task.sets.includes(s);
                                const on = answer.sets.includes(s);
                                return (
                                    <label key={s} className={`flex items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-sm font-semibold ${allowed ? "cursor-pointer border-border bg-card hover:bg-accent" : "cursor-not-allowed border-dashed border-border opacity-50"}`} title={allowed ? undefined : "This site does not allow these characters"}>
                                        <input type="checkbox" disabled={!allowed} checked={on} onChange={() => onChange({ ...answer, sets: on ? answer.sets.filter((x) => x !== s) : [...answer.sets, s] })} />
                                        <span>{SETS[s].label}</span>
                                        <span className="font-mono text-xs text-muted-foreground">+{SETS[s].size}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>
                    <p className="text-sm">
                        Pool: <strong>{poolSize(answer.sets)}</strong> possible characters per place. Total: <strong className="font-mono">{answer.length}</strong> x log2({poolSize(answer.sets)}) ={" "}
                        <strong className="font-mono">{formatBits(bits)}</strong>
                    </p>
                </>
            ) : (
                <>
                    <label className="block text-sm font-semibold">
                        Words: <span className="font-mono text-base">{answer.words}</span>
                        <input type="range" min={1} max={10} value={answer.words} onChange={(e) => onChange({ ...answer, words: Number(e.target.value) })} className="mt-1 block w-full" />
                    </label>
                    <p className="text-sm">
                        Each word is picked at random (by dice) from a list of 7,776 words: log2(7,776) = 12.9 bits a word. Total: <strong className="font-mono">{formatBits(bits)}</strong>
                    </p>
                </>
            )}

            <div>
                <div className="mb-1 flex justify-between text-sm font-semibold">
                    <span>Strength: {formatBits(bits)}</span>
                    <span>Goal: {task.minBits} bits</span>
                </div>
                <div className="h-4 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={task.minBits} aria-valuenow={Math.min(bits, task.minBits)} aria-label="Strength toward the goal">
                    <div className={`h-full ${enough ? "bg-mint" : "bg-sunny"}`} style={{ width: `${pct}%` }} />
                </div>
            </div>

            <div className="rounded-2xl border-2 border-border bg-background p-3 text-sm">
                <p className="mb-1 font-bold">⏱ Average time to guess (an estimate)</p>
                <ul className="space-y-0.5">
                    {RATES.map((r) => (
                        <li key={r.id} className="flex flex-wrap justify-between gap-x-3">
                            <span className="text-muted-foreground">
                                {r.label} (about {r.perSecond.toLocaleString("en-US")} a second)
                            </span>
                            <strong>{formatDuration(averageCrackSeconds(bits, r.perSecond))}</strong>
                        </li>
                    ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">Illustrative rates, not measurements. The attacker finds it on average after trying half of all the possibilities. This maths only holds for a password chosen at random.</p>
            </div>

            <p className="text-xs text-muted-foreground">For comparison: 8 random characters from all four sets is {formatBits(compare)}. 12 random lowercase letters is {formatBits(bitsChars(12, ["lower"]))}.</p>

            {answer.mode === "chars" && (
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setExample(sample(answer.length, answer.sets))} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        🎲 Show an example
                    </button>
                    {example && <code className="break-all rounded-lg bg-[#0f172a] px-2 py-1 font-mono text-sm text-[#e2e8f0]">{example}</code>}
                    {example && <span className="text-xs text-muted-foreground">Made here and now. Never reuse an example.</span>}
                </div>
            )}
        </div>
    );
}
