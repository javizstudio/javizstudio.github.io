"use client";

import type { Choice } from "../../shape-builder/levels";
import FigureView from "./Figure";

/** A picture, a question and three answer buttons. Wrong answers turn red and stay off. */
export default function ChoiceCard({ choice, wrongPicks, rightPick, onPick, showFigure = true }: { choice: Choice; wrongPicks: number[]; rightPick: boolean; onPick: (i: number) => void; showFigure?: boolean }) {
    return (
        <div className="flex flex-col items-center gap-3">
            {showFigure && choice.figure && <FigureView key={JSON.stringify(choice.figure)} figure={choice.figure} />}
            <p className="text-center text-lg font-extrabold">{choice.prompt}</p>
            <div className="flex w-full max-w-md flex-col gap-2">
                {choice.options.map((o, i) => {
                    const wrong = wrongPicks.includes(i);
                    const right = rightPick && i === choice.answer;
                    return (
                        <button
                            key={o}
                            type="button"
                            disabled={wrong || rightPick}
                            onClick={() => onPick(i)}
                            className={`rounded-2xl border-4 px-4 py-3 text-left text-lg font-bold transition ${right ? "border-[#16a34a] bg-[#dcfce7]" : wrong ? "border-[#ef4444] bg-[#fee2e2] line-through opacity-70" : "border-border bg-card hover:bg-accent"}`}
                        >
                            <span className="mr-2 inline-block w-6 text-muted-foreground">{"ABC"[i]}</span>
                            {o}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
