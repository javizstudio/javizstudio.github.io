"use client";

import { estimateScore, interviewScore, type Clarify, type Estimate } from "../../system-design-lab/estimate";

export function EstimatePanel({ est, guesses, onGuess, checked, onCheck, revealed, onReveal }: { est: Estimate; guesses: string[]; onGuess: (i: number, v: string) => void; checked: boolean; onCheck: () => void; revealed: boolean; onReveal: () => void }) {
    const sc = estimateScore(est, guesses);
    return (
        <section className="card-pop p-3" aria-label="Back of the envelope">
            <p className="font-bold">📐 Back of the envelope</p>
            <p className="mb-2 text-sm">{est.prompt}</p>
            <ul className="space-y-2">
                {est.items.map((it, i) => (
                    <li key={it.label} className="text-sm">
                        <label className="flex flex-wrap items-center gap-2 font-semibold">
                            <span className="min-w-0 flex-1">{it.label}</span>
                            <input
                                inputMode="decimal"
                                value={guesses[i] ?? ""}
                                onChange={(e) => onGuess(i, e.target.value)}
                                placeholder="a number"
                                className="w-28 rounded-lg border-2 border-border bg-card px-2 py-0.5 text-right font-mono"
                                aria-label={`${it.label} in ${it.unit}`}
                            />
                            <span className="w-24 text-xs font-normal text-muted-foreground">{it.unit}</span>
                            {(checked || revealed) && <span aria-hidden="true">{sc.right[i] ? "✅" : revealed ? "💡" : "❌"}</span>}
                        </label>
                        {(revealed || (checked && sc.right[i])) && <p className="text-xs text-muted-foreground">{it.how}</p>}
                    </li>
                ))}
            </ul>
            <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={onCheck} className="rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
                    Check my numbers
                </button>
                {!revealed && (
                    <button type="button" onClick={onReveal} className="text-sm font-semibold text-primary hover:underline">
                        Show the answers
                    </button>
                )}
                <span className="text-xs text-muted-foreground">Within {Math.round(est.tol * 100)}% counts as right. You can type 3.9k or 1.5M.</span>
            </div>
            {checked && !revealed && <p className="mt-1 text-sm font-semibold">{sc.count === est.items.length ? "✅ All close enough." : `${sc.count} of ${est.items.length} are close. Try again or look at the answers.`}</p>}
        </section>
    );
}

export type InterviewStep = "clarify" | "estimate" | "build" | "score";

export function InterviewPanel({
    prompt,
    clarify,
    clarified,
    onClarify,
    est,
    guesses,
    onGuess,
    step,
    onStep,
    goalsMet,
    goalsTotal,
    costOk,
    onExit,
}: {
    prompt: string;
    clarify: Clarify[];
    clarified: (number | null)[];
    onClarify: (q: number, o: number) => void;
    est: Estimate;
    guesses: string[];
    onGuess: (i: number, v: string) => void;
    step: InterviewStep;
    onStep: (s: InterviewStep) => void;
    goalsMet: number;
    goalsTotal: number;
    costOk: boolean;
    onExit: () => void;
}) {
    const answered = clarified.every((c) => c !== null);
    const score = step === "score" ? interviewScore({ clarified, clarify, estimate: est, guesses, goalsMet, goalsTotal, costOk }) : null;
    const steps: [InterviewStep, string][] = [["clarify", "1 Ask"], ["estimate", "2 Estimate"], ["build", "3 Build"], ["score", "4 Score"]];
    return (
        <section className="card-pop space-y-3 p-3" aria-label="Interview">
            <div className="flex items-center gap-2">
                <p className="font-bold">🎤 Interview: {prompt}</p>
                <button type="button" onClick={onExit} className="ml-auto rounded-full border-2 border-border px-2 py-0.5 text-xs font-semibold hover:bg-accent">
                    Leave interview
                </button>
            </div>
            <ol className="flex gap-1 text-xs font-semibold">
                {steps.map(([s, label]) => (
                    <li key={s} className={`flex-1 rounded-full px-2 py-0.5 text-center ${s === step ? "bg-sunny" : "bg-muted"}`}>
                        {label}
                    </li>
                ))}
            </ol>
            {step === "clarify" && (
                <div className="space-y-3">
                    <p className="text-sm">The interviewer gives you one line. A strong candidate asks before building. Pick what you would ask.</p>
                    {clarify.map((c, qi) => (
                        <fieldset key={c.q} className="text-sm">
                            <legend className="font-semibold">{c.q}</legend>
                            <div className="mt-1 grid gap-1">
                                {c.options.map((o, oi) => {
                                    const chosen = clarified[qi] === oi;
                                    const show = clarified[qi] !== null;
                                    return (
                                        <button key={o} type="button" disabled={show} onClick={() => onClarify(qi, oi)} className={`rounded-xl border-2 px-2 py-1 text-left ${show && oi === c.best ? "border-mint bg-mint/30" : chosen ? "border-coral bg-coral/25" : "border-border bg-card hover:bg-accent"}`}>
                                            {show && oi === c.best ? "✅ " : chosen ? "❌ " : ""}
                                            {o}
                                        </button>
                                    );
                                })}
                            </div>
                            {clarified[qi] !== null && <p className="mt-1 text-xs text-muted-foreground">{c.why}</p>}
                        </fieldset>
                    ))}
                    <button type="button" disabled={!answered} onClick={() => onStep("estimate")} className="btn-chunky btn-chunky-primary w-full disabled:opacity-40">
                        Next: estimate →
                    </button>
                </div>
            )}
            {step === "estimate" && (
                <div className="space-y-2">
                    <p className="text-sm">{est.prompt}</p>
                    <ul className="space-y-2">
                        {est.items.map((it, i) => (
                            <li key={it.label}>
                                <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                                    <span className="min-w-0 flex-1">{it.label}</span>
                                    <input inputMode="decimal" value={guesses[i] ?? ""} onChange={(e) => onGuess(i, e.target.value)} className="w-28 rounded-lg border-2 border-border bg-card px-2 py-0.5 text-right font-mono" aria-label={`${it.label} in ${it.unit}`} />
                                    <span className="w-24 text-xs font-normal text-muted-foreground">{it.unit}</span>
                                </label>
                            </li>
                        ))}
                    </ul>
                    <button type="button" onClick={() => onStep("build")} className="btn-chunky btn-chunky-primary w-full">
                        Next: build it →
                    </button>
                </div>
            )}
            {step === "build" && (
                <div className="space-y-2 text-sm">
                    <p>Now draw the design on the board. The goals below must all be met. No hints in an interview.</p>
                    <p className="font-semibold">
                        Goals met: {goalsMet} of {goalsTotal}
                    </p>
                    <button type="button" onClick={() => onStep("score")} className="btn-chunky btn-chunky-primary w-full">
                        Submit to the interviewer
                    </button>
                </div>
            )}
            {score && (
                <div className="space-y-2 text-sm">
                    <p className="text-2xl font-bold">
                        {score.total}/100 · {score.grade}
                    </p>
                    <ul className="space-y-0.5">
                        <li>Questions: {score.parts.questions.toFixed(0)}/20</li>
                        <li>Estimate: {score.parts.estimate.toFixed(0)}/20</li>
                        <li>
                            Design ({goalsMet}/{goalsTotal} goals): {score.parts.design.toFixed(0)}/50
                        </li>
                        <li>Cost under the budget: {score.parts.cost}/10</li>
                    </ul>
                    <button type="button" onClick={() => onStep("build")} className="rounded-full border-2 border-border px-3 py-1 font-semibold hover:bg-accent">
                        ← Back to the board
                    </button>
                </div>
            )}
        </section>
    );
}
